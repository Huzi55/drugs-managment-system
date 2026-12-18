import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

// Isolate all SQLite state into a dedicated temporary directory before importing store
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "medcore-step8-test-"));
process.env.DATA_DIR = tmpDir;
process.env.DATABASE_URL = path.join(tmpDir, "pharmacy.db");

import {
  createCustomerRecord,
  createSaleBill,
  generateReportData,
  getShiftsState,
  getCustomerDetail,
  getFullStoreSnapshot,
  getSettings,
  importControlledOpeningMigration,
  importCustomersMigration,
  importSuppliersMigration,
  listControlledDrugRegister,
  listProducts,
  listSuppliers,
  openShiftRecord,
  recordCustomerCreditPayment,
  restoreFullStoreSnapshot,
  updateCustomerRecord,
  updateSettingsRecord,
} from "@/db/store";
import { closeSqliteConnection } from "@/db/sqlite";
import {
  buildFbrInvoiceNo,
  buildFbrQrPayload,
  buildSafeWaMeUrl,
  computeFbrGst,
  isSafePrescriptionImageUrl,
} from "@/lib/p2-helpers";
import {
  detectImageMimeFromMagicBytes,
  getPrescriptionsDir,
  isSafePrescriptionFileName,
  isWithinPrescriptionsDir,
} from "@/lib/prescriptions";
import { buildReportWorkbook } from "@/lib/reports-excel";
import { buildReportCsv, buildReportPdf } from "@/lib/reports-pdf";

test.after(() => {
  try {
    closeSqliteConnection();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup
  }
});

test("Step 8.1: Section 11 migrations (Suppliers, Controlled Opening, Customers)", () => {
  const supRes = importSuppliersMigration(
    [
      {
        name: "Alpha GoLive Pharma",
        phone: "03001112233",
        address: "Lahore",
        creditDays: 30,
        expiryReturnDays: 90,
        openingBalance: 12500,
      },
    ],
    "usr-owner-01"
  );
  assert.equal(supRes.importedCount, 1);
  assert.equal(supRes.createdCount, 1);
  const alpha = listSuppliers().find((s) => s.name === "Alpha GoLive Pharma");
  assert.ok(alpha);
  assert.equal(alpha.currentBalance, 12500);

  // Controlled drug opening import rejects non-controlled products
  const products = listProducts();
  const nonControlled = products.find((p) => !p.isControlled);
  const controlled = products.find((p) => p.isControlled);
  assert.ok(nonControlled && controlled);

  assert.throws(
    () =>
      importControlledOpeningMigration(
        [
          {
            productId: nonControlled.id,
            batchNo: "BAD-NC-01",
            expiryDate: "2028-12-31",
            openingQtySmallest: 10,
            purchaseRate: 5,
          },
        ],
        { id: "usr-owner-01", pharmacistLicenseNo: "PH-TEST-01" }
      ),
    /NOT_CONTROLLED_PRODUCT/
  );

  const openCtrl = importControlledOpeningMigration(
    [
      {
        productId: controlled.id,
        batchNo: "OPEN-CTRL-99",
        expiryDate: "2028-12-31",
        openingQtySmallest: 50,
        purchaseRate: 8,
        notes: "Go-live vault count",
      },
    ],
    { id: "usr-owner-01", pharmacistLicenseNo: "PH-TEST-01" }
  );
  assert.equal(openCtrl.importedCount, 1);
  const reg = listControlledDrugRegister({ productId: controlled.id, entryType: "opening" });
  assert.ok(reg.entries.some((e) => e.batchNo === "OPEN-CTRL-99" && e.entryType === "opening" && e.inQty === 50));

  // Customers import deduplicates normalized phones
  const custRes1 = importCustomersMigration([
    { name: "Ali Khan", phone: "0321-5550001", creditLimit: 3000, regularMedsNotes: "BP" },
    { name: "Ali Duplicate", phone: "+92 321 5550001", creditLimit: 9000 },
  ]);
  assert.equal(custRes1.importedCount, 1);
});

test("Step 8.2: Strict P2 defaults & gating when modules are disabled", () => {
  const s = getSettings();
  assert.equal(s.moduleFbrEnabled, false);
  assert.equal(s.modulePrescriptionEnabled, false);
  assert.equal(s.moduleCreditEnabled, false);

  const shift = getShiftsState().activeShift ?? openShiftRecord({ userId: "usr-owner-01", openingCash: 1000 });
  assert.ok(shift);

  const nonCtrl = listProducts().find((p) => !p.isControlled && p.sellableStock > 0);
  assert.ok(nonCtrl);
  const customer = createCustomerRecord({ name: "Gating Test", phone: "03009998877" });

  assert.throws(
    () =>
      createSaleBill({
        cashierId: "usr-owner-01",
        cashierRole: "owner",
        items: [{ productId: nonCtrl.id, unitLevel: "strip", qtySold: 1 }],
        billDiscount: 0,
        payments: [],
        customerId: customer.id,
        isCredit: true,
        hasDiscountPinOverride: false,
      }),
    /CREDIT_MODULE_DISABLED/
  );
});

test("Step 8.3: Credit/Udhaar limits, PIN override, and shift cash drawer accuracy", () => {
  updateSettingsRecord({ moduleCreditEnabled: true });

  const shiftBefore = getShiftsState().activeShift ?? openShiftRecord({ userId: "usr-owner-01", openingCash: 2000 });
  const baselineExpectedCash = shiftBefore.computedExpectedCash;

  const nonCtrl = listProducts().find((p) => !p.isControlled && p.sellableStock >= 50 && p.stripPrice >= 30);
  assert.ok(nonCtrl);

  const customer = createCustomerRecord({ name: "Udhaar Customer", phone: "03331234567" });
  updateCustomerRecord({ id: customer.id, creditLimit: 5000 });

  // Walk-in blocked for credit
  assert.throws(
    () =>
      createSaleBill({
        cashierId: "usr-owner-01",
        cashierRole: "owner",
        items: [{ productId: nonCtrl.id, unitLevel: "strip", qtySold: 1 }],
        billDiscount: 0,
        payments: [],
        customerId: "cus-walkin-01",
        isCredit: true,
        hasDiscountPinOverride: false,
      }),
    /CREDIT_CUSTOMER_REQUIRED/
  );

  // Partial cash (20 PKR) + remaining credit sale
  const partialCash = 20;
  const saleRes = createSaleBill({
    cashierId: "usr-owner-01",
    cashierRole: "owner",
    items: [{ productId: nonCtrl.id, unitLevel: "strip", qtySold: 2 }],
    billDiscount: 0,
    payments: [{ method: "cash", amount: partialCash, tenderedAmount: partialCash }],
    customerId: customer.id,
    isCredit: true,
    hasDiscountPinOverride: false,
  });

  const expectedCredit = Math.max(0, Math.round((saleRes.sale.netTotal - partialCash) * 100) / 100);
  assert.ok(expectedCredit > 0, `Expected unpaid credit > 0, got netTotal=${saleRes.sale.netTotal}`);
  assert.equal(saleRes.creditAmount, expectedCredit);
  assert.equal(saleRes.sale.isCredit, true);

  // Unpaid credit portion MUST NOT inflate shift drawer expectedCash
  const shiftAfterCredit = getShiftsState().activeShift!;
  assert.equal(
    Math.round((shiftAfterCredit.computedExpectedCash - baselineExpectedCash) * 100) / 100,
    partialCash
  );

  // Exceeding credit limit blocked without Owner PIN override
  updateCustomerRecord({ id: customer.id, creditLimit: 1 });
  assert.throws(
    () =>
      createSaleBill({
        cashierId: "usr-owner-01",
        cashierRole: "owner",
        items: [{ productId: nonCtrl.id, unitLevel: "strip", qtySold: 1 }],
        billDiscount: 0,
        payments: [],
        customerId: customer.id,
        isCredit: true,
        hasDiscountPinOverride: false,
      }),
    /CREDIT_LIMIT_EXCEEDED/
  );

  // Cash repayment increases shift expectedCash; JazzCash repayment does NOT
  const cashRepay = Math.min(20, expectedCredit);
  recordCustomerCreditPayment({
    customerId: customer.id,
    amount: cashRepay,
    paymentMethod: "cash",
    notes: "Partial cash repayment",
    actorUserId: "usr-owner-01",
  });
  const shiftAfterCashRepay = getShiftsState().activeShift!;
  assert.equal(
    Math.round((shiftAfterCashRepay.computedExpectedCash - baselineExpectedCash) * 100) / 100,
    Math.round((partialCash + cashRepay) * 100) / 100
  );

  const digitalRepay = 10;
  recordCustomerCreditPayment({
    customerId: customer.id,
    amount: digitalRepay,
    paymentMethod: "jazzcash",
    notes: "JazzCash repayment",
    actorUserId: "usr-owner-01",
  });
  const shiftAfterDigitalRepay = getShiftsState().activeShift!;
  assert.equal(
    shiftAfterDigitalRepay.computedExpectedCash,
    shiftAfterCashRepay.computedExpectedCash
  );

  const detail = getCustomerDetail(customer.id);
  assert.equal(detail.creditLedger.length >= 3, true);
});

test("Step 8.4: FBR GST billing, QR payload, FR-11.12 & FR-11.13 exports", async () => {
  updateSettingsRecord({
    moduleFbrEnabled: true,
    fbrPosId: "POS99",
    fbrGstRatePct: 18,
  });

  const gstCalc = computeFbrGst({ netBeforeTax: 100, gstRatePct: 18 });
  assert.equal(gstCalc.gstAmount, 18);
  assert.equal(gstCalc.totalWithGst, 118);

  const invNo = buildFbrInvoiceNo({
    posId: "POS99",
    billNo: "BILL-001",
    createdAt: "2026-12-18T10:00:00Z",
  });
  assert.ok(invNo.startsWith("FBR-POS99-"));
  const qr = buildFbrQrPayload({
    fbrInvoiceNo: invNo,
    posId: "POS99",
    shopNtn: "1234567-8",
    netTotal: 118,
    gstAmount: 18,
    createdAt: "2026-12-18T10:00:00Z",
  });
  assert.equal(JSON.parse(qr).gst, 18);

  const nonCtrl = listProducts().find((p) => !p.isControlled && p.sellableStock >= 1);
  assert.ok(nonCtrl);
  const fbrSale = createSaleBill({
    cashierId: "usr-owner-01",
    cashierRole: "owner",
    items: [{ productId: nonCtrl.id, unitLevel: "strip", qtySold: 1 }],
    billDiscount: 0,
    payments: [{ method: "card", amount: 99999 }],
    hasDiscountPinOverride: false,
  });
  assert.ok(fbrSale.sale.fbrInvoiceNo);
  assert.ok(fbrSale.sale.fbrQr);
  assert.ok(fbrSale.sale.gstAmount > 0);

  const shop = {
    shopName: "Test Pharmacy",
    address: "Lahore",
    phone: "03001234567",
    drugSaleLicenseNo: "DSL-1",
    ntn: "1234567-8",
  };

  for (const rType of ["gst_fbr_tax", "customer_credit"] as const) {
    const data = generateReportData(rType, {}, "owner");
    const xlsx = await buildReportWorkbook(rType, data);
    assert.ok(xlsx.length > 500);
    const pdf = await buildReportPdf(rType, data, shop);
    assert.equal(pdf.subarray(0, 4).toString("ascii"), "%PDF");
    const csv = buildReportCsv(rType, data, shop);
    assert.ok(csv.startsWith("\uFEFF"));
  }
});

test("Step 8.5: Prescription magic-byte, traversal & wa.me security + legacy restore", () => {
  // Magic bytes accept real JPEG/PNG/WebP
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const webp = Buffer.from("RIFF1234WEBPxxxx");
  assert.equal(detectImageMimeFromMagicBytes(jpeg), "image/jpeg");
  assert.equal(detectImageMimeFromMagicBytes(png), "image/png");
  assert.equal(detectImageMimeFromMagicBytes(webp), "image/webp");

  // Magic bytes strictly block SVG/HTML/XSS payloads
  const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");
  const html = Buffer.from("<!doctype html><html><script>alert(1)</script></html>");
  assert.equal(detectImageMimeFromMagicBytes(svg), null);
  assert.equal(detectImageMimeFromMagicBytes(html), null);

  // Path traversal & URL allowlist
  const validUuidFile = "123e4567-e89b-12d3-a456-426614174000.png";
  assert.equal(isSafePrescriptionFileName(validUuidFile), true);
  assert.equal(isSafePrescriptionFileName("../secrets.png"), false);
  assert.equal(isSafePrescriptionFileName("bad.svg"), false);
  assert.equal(isSafePrescriptionImageUrl(`/api/prescriptions/${validUuidFile}`), true);
  assert.equal(isSafePrescriptionImageUrl("javascript:alert(1)"), false);
  assert.equal(isSafePrescriptionImageUrl("/api/prescriptions/evil.svg"), false);

  const rxDir = getPrescriptionsDir();
  assert.equal(isWithinPrescriptionsDir(path.join(rxDir, validUuidFile)), true);
  assert.equal(isWithinPrescriptionsDir(path.join(rxDir + "-evil", validUuidFile)), false);
  assert.equal(isWithinPrescriptionsDir(path.join(rxDir, "..", "pharmacy.db")), false);

  // Safe wa.me URL builder
  const safeWa = buildSafeWaMeUrl("0300-1234567", "Hello receipt");
  assert.ok(safeWa && safeWa.startsWith("https://wa.me/923001234567?text="));
  assert.equal(buildSafeWaMeUrl("not-a-phone", "Hello"), null);

  // Backward-compatible restore omitting Step 8 fields
  const snap = getFullStoreSnapshot();
  const legacySnap = JSON.parse(JSON.stringify(snap));
  delete legacySnap.customerCreditLedger;
  delete legacySnap.settings.fbrPosId;
  delete legacySnap.settings.fbrGstRatePct;
  const restored = restoreFullStoreSnapshot(legacySnap);
  assert.ok(restored.products >= 1);
  assert.ok(restored.users >= 1);
});
