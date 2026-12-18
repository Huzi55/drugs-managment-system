import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { NextRequest } from "next/server";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pharmacy-r2-"));
process.env.DATA_DIR = tmpDir;
delete process.env.DATABASE_URL;

import * as store from "@/db/store";
import { signSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { validateHeldBillCartItems } from "@/lib/phase2-helpers";
import { sanitizeCsvCell } from "@/lib/reports-pdf";
import { sanitizeExcelCell } from "@/lib/reports-excel";
import { POST as productsImportPost } from "@/app/api/products/import/route";
import { GET as reportsGet } from "@/app/api/reports/route";
import { POST as customerWhatsappPost } from "@/app/api/customers/whatsapp/route";

const require = createRequire(import.meta.url);
const electronMain = require("../../electron/main.js") as {
  dispatchEscPosPayload: (
    options: { mode?: string; host?: string; port?: number; base64?: string },
    deps?: {
      sendRawNetwork?: (host: string, port: number, payload: Buffer) => Promise<{ ok: boolean; target: string }>;
      sendRawWindowsShare?: (printerName: string, payload: Buffer) => Promise<{ ok: boolean; target: string }>;
    }
  ) => Promise<{ ok: boolean; target?: string; error?: string }>;
};

test.after(() => {
  store.closeSqliteConnection();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function makeAuthedRequest(
  url: string,
  username: string,
  init?: ConstructorParameters<typeof NextRequest>[1]
): NextRequest {
  const user = store.findUserByUsername(username);
  assert.ok(user, `Missing seeded user ${username}`);
  const { token } = signSessionToken(store.toPublicUser(user));
  const headers = new Headers(init?.headers);
  headers.set("cookie", `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`);
  if (init?.method && init.method !== "GET" && init.method !== "HEAD") {
    const parsedUrl = new URL(url);
    headers.set("origin", parsedUrl.origin);
    headers.set("host", parsedUrl.host);
  }
  return new NextRequest(url, { ...init, headers });
}

test("1. validateHeldBillCartItems preserves valid preferredBatchId, falls back when expired/empty, and respects looseAllowed", () => {
  const products = [
    { id: "p1", brandName: "Augmentin", isActive: true, stripSize: 10, boxSize: 100, looseAllowed: true },
    { id: "p2", brandName: "Calpol Syrup", isActive: true, stripSize: 10, boxSize: 100, looseAllowed: false },
  ];
  const batches = [
    { id: "b-fefo", productId: "p1", qtySmallestUnit: 50, expiryDate: "2027-02-01" },
    { id: "b-pref", productId: "p1", qtySmallestUnit: 30, expiryDate: "2027-08-01" },
    { id: "b-exp", productId: "p1", qtySmallestUnit: 20, expiryDate: "2024-01-01" },
    { id: "b-empty", productId: "p1", qtySmallestUnit: 0, expiryDate: "2028-01-01" },
    { id: "b-syrup", productId: "p2", qtySmallestUnit: 4, expiryDate: "2027-09-01" },
  ];

  // Valid non-expired preferred batch preserved
  const kept = validateHeldBillCartItems(
    [
      {
        productId: "p1",
        brandName: "Augmentin",
        unitLevel: "strip",
        qty: 2,
        unitPrice: 100,
        itemDiscount: 0,
        stripSize: 10,
        boxSize: 100,
        preferredBatchId: "b-pref",
      },
    ],
    products,
    batches,
    "2026-12-18"
  );
  assert.equal(kept.items.length, 1);
  assert.equal(kept.items[0].preferredBatchId, "b-pref");
  assert.equal(kept.droppedCount, 0);
  assert.equal(kept.warnings.length, 0);

  // Preferred batch with less stock than requested still kept with split warning
  const split = validateHeldBillCartItems(
    [
      {
        productId: "p1",
        brandName: "Augmentin",
        unitLevel: "strip",
        qty: 4,
        unitPrice: 100,
        itemDiscount: 0,
        stripSize: 10,
        boxSize: 100,
        preferredBatchId: "b-pref",
      },
    ],
    products,
    batches,
    "2026-12-18"
  );
  assert.equal(split.items[0].preferredBatchId, "b-pref");
  assert.ok(split.warnings.some((w) => w.includes("split across FEFO")));

  // Expired or empty preferred batch falls back to FEFO with warning
  const expiredFallback = validateHeldBillCartItems(
    [
      {
        productId: "p1",
        brandName: "Augmentin",
        unitLevel: "strip",
        qty: 1,
        unitPrice: 100,
        itemDiscount: 0,
        stripSize: 10,
        boxSize: 100,
        preferredBatchId: "b-exp",
      },
      {
        productId: "p1",
        brandName: "Augmentin",
        unitLevel: "strip",
        qty: 1,
        unitPrice: 100,
        itemDiscount: 0,
        stripSize: 10,
        boxSize: 100,
        preferredBatchId: "b-empty",
      },
    ],
    products,
    batches,
    "2026-12-18"
  );
  assert.equal(expiredFallback.items[0].preferredBatchId, "b-fefo");
  assert.equal(expiredFallback.items[1].preferredBatchId, "b-fefo");
  assert.ok(expiredFallback.warnings.some((w) => w.includes("expired")));
  assert.ok(expiredFallback.warnings.some((w) => w.includes("unavailable or empty")));

  // Non-loose item dropped when remaining stock is below 1 pack multiplier
  const nonLoose = validateHeldBillCartItems(
    [
      {
        productId: "p2",
        brandName: "Calpol Syrup",
        unitLevel: "strip",
        qty: 1,
        unitPrice: 135,
        itemDiscount: 0,
        stripSize: 10,
        boxSize: 100,
      },
    ],
    products,
    batches,
    "2026-12-18"
  );
  assert.equal(nonLoose.items.length, 0);
  assert.equal(nonLoose.droppedCount, 1);
  assert.ok(nonLoose.warnings.some((w) => w.includes("loose sales are not allowed")));
});

test("2. sanitizeCsvCell and sanitizeExcelCell block leading whitespace/control formula bypasses while preserving clean numbers", () => {
  assert.equal(sanitizeCsvCell("\t+123"), "'\t+123");
  assert.equal(sanitizeCsvCell("\r=1+1"), "\"'\r=1+1\"");
  assert.equal(sanitizeCsvCell(" +123"), "' +123");
  assert.equal(sanitizeCsvCell(" \t=1+1"), "' \t=1+1");
  assert.equal(sanitizeCsvCell("=CMD()"), "'=CMD()");
  assert.equal(sanitizeCsvCell("-42.5"), "-42.5");
  assert.equal(sanitizeCsvCell("+42.5"), "+42.5");
  assert.equal(sanitizeCsvCell(100), "100");
  assert.equal(sanitizeCsvCell(-42.5), "-42.5");

  assert.equal(sanitizeExcelCell("\t+123"), "'\t+123");
  assert.equal(sanitizeExcelCell("\r=1+1"), "'\r=1+1");
  assert.equal(sanitizeExcelCell(" +123"), "' +123");
  assert.equal(sanitizeExcelCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(sanitizeExcelCell("-42.5"), "-42.5");
  assert.equal(sanitizeExcelCell(100), 100);
});

test("3. /api/products/import preview makes zero DB changes, import commits atomically, and rolls back on failure", async () => {
  const beforeCount = store.listProducts().length;
  const csvHeaders =
    "brand_name,generic_formula,strength,dosage_form,manufacturer,category,strip_size,box_size,mrp,box_price,strip_price,loose_allowed,is_controlled,drap_schedule,rx_required,barcodes,reorder_level,batch_no,expiry_date,qty_smallest_unit,purchase_rate,supplier_name";
  const goodRow =
    "R2TestMed A,Paracetamol,500mg,Tablet,TestLab,Analgesic,10,100,200,200,20,true,false,,false,8964999900011,10,R2-B1,2028-06-30,100,150,R2 Supplier";
  const badFormulaRow =
    "=CMD('calc'),Paracetamol,500mg,Tablet,TestLab,Analgesic,10,100,-5,200,20,true,false,,false,8964999900012,10,R2-B2,2028-06-30,50,100,R2 Supplier";

  const makeUploadReq = (csv: string, mode?: "preview" | "import", dryRun?: string) => {
    const fd = new FormData();
    fd.append("file", new File([csv], "products.csv", { type: "text/csv" }));
    if (mode) fd.append("mode", mode);
    if (dryRun !== undefined) fd.append("dryRun", dryRun);
    return makeAuthedRequest("http://localhost:3000/api/products/import", "owner", {
      method: "POST",
      body: fd,
    });
  };

  // Preview leaves DB unchanged and returns formula-safe errorCsv
  const previewRes = await productsImportPost(
    makeUploadReq(`${csvHeaders}\n${goodRow}\n${badFormulaRow}\n`, "preview")
  );
  assert.equal(previewRes.status, 200);
  const previewData = (await previewRes.json()) as {
    mode: string;
    validCount: number;
    errorCount: number;
    errorCsv: string;
  };
  assert.equal(previewData.mode, "preview");
  assert.equal(previewData.validCount, 1);
  assert.equal(previewData.errorCount, 1);
  assert.ok(previewData.errorCsv.includes("row,field,error"));
  assert.equal(store.listProducts().length, beforeCount);

  // Import commits valid row
  const importRes = await productsImportPost(makeUploadReq(`${csvHeaders}\n${goodRow}\n`, "import"));
  assert.equal(importRes.status, 200);
  const importData = (await importRes.json()) as { mode: string; importedCount: number };
  assert.equal(importData.mode, "import");
  assert.equal(importData.importedCount, 1);
  assert.equal(store.listProducts().length, beforeCount + 1);

  // Verify rollback on atomic transaction failure (second row violates unique barcode within tx)
  const countBeforeRollback = store.listProducts().length;
  assert.throws(
    () =>
      store.importProductsMigration([
        {
          brandName: "RollbackFirst",
          genericFormula: "Test",
          strength: "10mg",
          dosageForm: "Tablet",
          manufacturer: "TestLab",
          category: "Test",
          stripSize: 10,
          boxSize: 100,
          mrp: 100,
          boxPrice: 100,
          stripPrice: 10,
          looseAllowed: true,
          isControlled: false,
          drapSchedule: null,
          rxRequired: false,
          barcodes: ["8964999900099"],
          reorderLevel: 5,
          batchNo: "RB-1",
          expiryDate: "2028-06-30",
          qtySmallestUnit: 50,
          purchaseRate: 80,
          supplierName: "Rollback Sup",
        },
        {
          brandName: "RollbackSecond",
          genericFormula: "Test",
          strength: "10mg",
          dosageForm: "Tablet",
          manufacturer: "TestLab",
          category: "Test",
          stripSize: 10,
          boxSize: 100,
          mrp: 100,
          boxPrice: 100,
          stripPrice: 10,
          looseAllowed: true,
          isControlled: false,
          drapSchedule: null,
          rxRequired: false,
          barcodes: ["8964999900099"], // collides with first row inside same tx
          reorderLevel: 5,
          batchNo: "RB-2",
          expiryDate: "2028-06-30",
          qtySmallestUnit: 50,
          purchaseRate: 80,
          supplierName: "Rollback Sup",
        },
      ]),
    /BARCODE_EXISTS/
  );
  assert.equal(store.listProducts().length, countBeforeRollback);
});

test("4. /api/reports gates disabled P2 reports with 403 across formats and /api/customers/whatsapp is decoupled from whatsappEnabled", async () => {
  store.updateSettingsRecord({
    moduleFbrEnabled: false,
    moduleCreditEnabled: false,
    modulePrescriptionEnabled: false,
    whatsappEnabled: true,
  });

  for (const format of ["json", "csv", "pdf", "xlsx"]) {
    const fbrRes = await reportsGet(
      makeAuthedRequest(`http://localhost:3000/api/reports?type=gst_fbr_tax&format=${format}`, "owner")
    );
    assert.equal(fbrRes.status, 403, `Expected 403 for gst_fbr_tax (${format})`);

    const credRes = await reportsGet(
      makeAuthedRequest(`http://localhost:3000/api/reports?type=customer_credit&format=${format}`, "owner")
    );
    assert.equal(credRes.status, 403, `Expected 403 for customer_credit (${format})`);
  }

  // Even with Owner Day-End whatsappEnabled=true, Customer WhatsApp must return 403 when modulePrescriptionEnabled=false
  const waBlocked = await customerWhatsappPost(
    makeAuthedRequest("http://localhost:3000/api/customers/whatsapp", "owner", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "refill_reminder", customerId: "cus-walkin-01", phone: "03001234567" }),
    })
  );
  assert.equal(waBlocked.status, 403);
  const waBody = (await waBlocked.json()) as { error?: string };
  assert.match(waBody.error || "", /Prescription|Customer Messaging/i);
});

test("5. dispatchEscPosPayload routes escpos_windows_share and escpos_network correctly", async () => {
  const b64 = Buffer.from("HELLO").toString("base64");
  const calls: string[] = [];
  const deps = {
    sendRawNetwork: async (host: string, port: number) => {
      calls.push(`net:${host}:${port}`);
      return { ok: true, target: `net:${host}:${port}` };
    },
    sendRawWindowsShare: async (printerName: string) => {
      calls.push(`win:${printerName}`);
      return { ok: true, target: `win:${printerName}` };
    },
  };

  const winExplicit = await electronMain.dispatchEscPosPayload(
    { mode: "escpos_windows_share", host: "POS80-Printer", port: 9100, base64: b64 },
    deps
  );
  assert.equal(winExplicit.target, "win:POS80-Printer");

  const netExplicit = await electronMain.dispatchEscPosPayload(
    { mode: "escpos_network", host: "192.168.1.50", port: 9100, base64: b64 },
    deps
  );
  assert.equal(netExplicit.target, "net:192.168.1.50:9100");

  // Bare Windows share name without mode must NOT misroute to TCP 9100
  const winInferred = await electronMain.dispatchEscPosPayload(
    { host: "POS80-Printer", port: 9100, base64: b64 },
    deps
  );
  assert.equal(winInferred.target, "win:POS80-Printer");

  // IPv4 without mode routes to network
  const netInferred = await electronMain.dispatchEscPosPayload(
    { host: "192.168.1.100", port: 9100, base64: b64 },
    deps
  );
  assert.equal(netInferred.target, "net:192.168.1.100:9100");
});

test("6. Held bills preserve isCredit and prescriptionImageUrl metadata across hold/resume", () => {
  const owner = store.findUserByUsername("owner")!;
  const customer = store.createCustomerRecord({
    name: "Held Meta Customer",
    phone: "03112223344",
  });
  const product = store.listProducts().find((p) => !p.isControlled && p.sellableStock >= 5);
  assert.ok(product);

  const held = store.createHeldBill({
    customerId: customer.id,
    isCredit: true,
    prescriptionImageUrl: "/api/prescriptions/rx-test.png",
    heldByUserId: owner.id,
    items: [
      {
        productId: product.id,
        brandName: product.brandName,
        unitLevel: "tablet",
        qty: 1,
        unitPrice: 10,
        itemDiscount: 0,
        stripSize: product.stripSize,
        boxSize: product.boxSize,
      },
    ],
  });
  assert.equal(held.isCredit, true);
  assert.equal(held.prescriptionImageUrl, "/api/prescriptions/rx-test.png");

  const resumed = store.resumeHeldBill(held.id);
  assert.equal(resumed.heldBill.isCredit, true);
  assert.equal(resumed.heldBill.prescriptionImageUrl, "/api/prescriptions/rx-test.png");
});
