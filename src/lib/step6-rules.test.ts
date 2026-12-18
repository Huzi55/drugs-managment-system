import fs from "fs";
import os from "os";
import path from "path";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { formatMedicineLabel } from "./utils";

const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "medcore-step6-test-"));
process.env.DATA_DIR = tempDataDir;

after(async () => {
  try {
    const { closeSqliteConnection } = await import("../db/sqlite");
    closeSqliteConnection();
  } catch {
    // Ignore if connection not opened
  }
  fs.rmSync(tempDataDir, { recursive: true, force: true });
});

async function loadTestStore() {
  return import("../db/store");
}

test("formatMedicineLabel avoids duplicate strength suffixes", () => {
  assert.equal(formatMedicineLabel("Panadol 500mg", "500mg"), "Panadol 500mg");
  assert.equal(
    formatMedicineLabel("Brufen Suspension 120ml", "100mg/5ml"),
    "Brufen Suspension 120ml 100mg/5ml"
  );
  assert.equal(formatMedicineLabel("Risek", ""), "Risek");
});

test("Stocktake approval enforces Owner PIN for Pharmacist, prevents negative stock, and adjusts batch qty", async () => {
  const {
    approveStocktakeSession,
    listBatches,
    saveStocktakeSession,
  } = await loadTestStore();

  const batchesRes = listBatches();
  const targetBatch = batchesRes.batches.find((b) => b.batchNo === "PAN-26A");
  assert.ok(targetBatch, "Seeded PAN-26A batch must exist");

  const originalQty = targetBatch.qtySmallestUnit;
  const session = saveStocktakeSession({
    status: "pending_approval",
    notes: "Unit test stocktake recount",
    items: [
      {
        batchId: targetBatch.id,
        countedQty: originalQty - 5,
        reason: "5 tablets missing in recount",
      },
    ],
    actorUserId: "usr-pharma-01",
  });

  // Pharmacist cannot approve without Owner PIN override user ID
  assert.throws(
    () =>
      approveStocktakeSession({
        stocktakeId: session.id,
        actorUserId: "usr-pharma-01",
        actorRole: "pharmacist",
      }),
    /OWNER_PIN_REQUIRED/
  );

  // Negative count is blocked
  assert.throws(
    () =>
      saveStocktakeSession({
        items: [{ batchId: targetBatch.id, countedQty: -1 }],
        actorUserId: "usr-owner-01",
      }),
    /NEGATIVE_STOCK_BLOCKED/
  );

  // Approval with Owner PIN override succeeds and updates batch qty
  const approved = approveStocktakeSession({
    stocktakeId: session.id,
    actorUserId: "usr-pharma-01",
    actorRole: "pharmacist",
    overrideByUserId: "usr-owner-01",
  });
  assert.equal(approved.session.status, "approved");
  assert.equal(approved.adjustments.length, 1);
  assert.equal(approved.adjustments[0].newQty, originalQty - 5);

  const refreshed = listBatches().batches.find((b) => b.id === targetBatch.id);
  assert.equal(refreshed?.qtySmallestUnit, originalQty - 5);
});

test("Expiry Return Claim credit_received posts ledger credit & reduces supplier balance", async () => {
  const { listSuppliers, updateExpiryReturnClaim } = await loadTestStore();
  const beforeSuppliers = listSuppliers();
  const mpBefore = beforeSuppliers.find((s) => s.id === "sup-mp-01");
  assert.ok(mpBefore);

  const settled = updateExpiryReturnClaim({
    id: "erc-seed-001",
    status: "credit_received",
    creditNoteNo: "CN-MP-2026-99",
    creditAmountReceived: 22.5,
  });

  assert.equal(settled.claim.status, "credit_received");
  assert.equal(settled.ledgerPosted, true);
  assert.equal(settled.newSupplierBalance, Math.round((mpBefore.currentBalance - 22.5) * 100) / 100);
});

test("Smart Reorder uses 30d fallback when <30d sales history exists and deducts pending PO qty", async () => {
  const {
    createPurchaseGrn,
    createPurchaseOrder,
    getSmartReorderSuggestions,
    listPurchaseOrders,
  } = await loadTestStore();

  const before = getSmartReorderSuggestions();
  assert.equal(before.meta.periodDays, 30);
  assert.equal(before.meta.hasSufficientHistory, false);

  const atorvaBefore = before.allItems.find((i) => i.productId === "prd-atorva-20");
  assert.ok(atorvaBefore, "Atorva should be in Smart Reorder fallback list");
  assert.equal(atorvaBefore.calculationSource, "Reorder Level Fallback");

  // Creating a PO for Atorva should reduce/clear its pending suggestion and mark PO received on GRN
  const po = createPurchaseOrder({
    supplierId: atorvaBefore.supplierId,
    status: "sent",
    generatedFromSmartReorder: true,
    items: [
      {
        productId: "prd-atorva-20",
        orderedQtyPacks: atorvaBefore.suggestedBoxes,
        unitLevel: "box",
        estimatedRate: atorvaBefore.estimatedBoxRate,
      },
    ],
    actorUserId: "usr-owner-01",
  });

  const afterPo = getSmartReorderSuggestions();
  const atorvaAfterPo = afterPo.allItems.find((i) => i.productId === "prd-atorva-20");
  assert.equal(atorvaAfterPo, undefined, "Open PO should satisfy Atorva reorder suggestion");

  const futureExpiry = new Date(Date.now() + 365 * 86400 * 1000).toISOString().slice(0, 10);
  const grn = createPurchaseGrn({
    supplierId: po.supplierId,
    invoiceNo: "INV-PO-TEST-001",
    invoiceDate: new Date().toISOString().slice(0, 10),
    salesTax: 0,
    advanceTax: 0,
    items: [
      {
        productId: "prd-atorva-20",
        batchNo: "ATO-NEW-1",
        expiryDate: futureExpiry,
        unitLevel: "box",
        paidQty: atorvaBefore.suggestedBoxes,
        bonusQty: 0,
        rate: atorvaBefore.estimatedBoxRate,
        tradeDiscountPct: 0,
        mrp: 380,
      },
    ],
    userId: "usr-owner-01",
    canSyncMrp: false,
    purchaseOrderId: po.id,
  });

  const updatedPo = listPurchaseOrders().find((p) => p.id === po.id);
  assert.equal(updatedPo?.status, "received");
  assert.equal(updatedPo?.receivedGrnId, grn.purchase.id);
});

test("P1 Reports enforce Owner-only cost/profit isolation for non-Owner roles", async () => {
  const { generateReportData } = await loadTestStore();
  const deadOwner = generateReportData("dead_stock", { deadStockDays: 60 }, "owner");
  const deadPharma = generateReportData("dead_stock", { deadStockDays: 60 }, "pharmacist");
  assert.equal(deadOwner.isOwner, true);
  assert.notEqual((deadOwner.summary as { totalCostValue: number | null }).totalCostValue, null);
  assert.equal(deadPharma.isOwner, false);
  assert.equal((deadPharma.summary as { totalCostValue: number | null }).totalCostValue, null);

  const topPharma = generateReportData("top_slow_moving", {}, "pharmacist");
  for (const row of topPharma.topRows as Array<{ profit: unknown; cost: unknown }>) {
    assert.equal(row.profit, null);
    assert.equal(row.cost, null);
  }
});

test("ensureProductBarcodeLabel auto-generates and persists PHM- barcode when product has none", async () => {
  const {
    createProductRecord,
    ensureProductBarcodeLabel,
    listProducts,
  } = await loadTestStore();

  const created = createProductRecord({
    brandName: "Calpol Syrup",
    genericFormula: "Paracetamol",
    strength: "120mg/5ml",
    dosageForm: "Syrup",
    manufacturer: "GSK",
    category: "Analgesic & Antipyretic",
    baseUnit: "bottle",
    stripSize: 1,
    boxSize: 1,
    mrp: 150,
    boxPrice: 150,
    stripPrice: 150,
    looseAllowed: false,
    isControlled: false,
    rxRequired: false,
    reorderLevel: 10,
    reorderQty: 20,
    barcodes: [],
  });

  const first = ensureProductBarcodeLabel({
    productId: created.id,
    canGenerate: true,
  });
  assert.equal(first.generatedNew, true);
  assert.ok(first.barcode.startsWith("PHM-"));

  // Second call reuses persisted barcode and does not duplicate
  const second = ensureProductBarcodeLabel({
    productId: created.id,
    canGenerate: false,
  });
  assert.equal(second.generatedNew, false);
  assert.equal(second.barcode, first.barcode);

  // Product list/POS search now contains persisted barcode
  const found = listProducts({ search: first.barcode }).find((p) => p.id === created.id);
  assert.ok(found, "Generated PHM- barcode must be searchable in POS/Products");
});

test("Expiry Return Claim prevents double-crediting when linked to Purchase Return", async () => {
  const {
    createExpiryReturnClaim,
    createPurchaseReturn,
    listSuppliers,
    updateExpiryReturnClaim,
  } = await loadTestStore();

  const supBefore = listSuppliers().find((s) => s.id === "sup-mp-01");
  assert.ok(supBefore);

  const pr = createPurchaseReturn({
    supplierId: "sup-mp-01",
    batchId: "bat-bru-exp",
    reason: "expiry",
    returnSource: "non_sellable",
    qtySmallestUnit: 2,
    creditAmount: 50,
    userId: "usr-owner-01",
  });

  const claim = createExpiryReturnClaim({
    supplierId: "sup-mp-01",
    batchId: "bat-bru-exp",
    qtyReturned: 2,
    sentDate: new Date().toISOString().slice(0, 10),
    costValue: 50,
    purchaseReturnId: pr.purchaseReturn.id,
    actorUserId: "usr-owner-01",
  });

  assert.equal(claim.ledgerCredited, true);
  const balanceBeforeSettle = listSuppliers().find((s) => s.id === "sup-mp-01")!.currentBalance;

  // Settling at exact same amount must NOT double-credit supplier ledger
  const settledSame = updateExpiryReturnClaim({
    id: claim.id,
    status: "credit_received",
    creditNoteNo: "CN-LINKED-01",
    creditAmountReceived: 50,
  });
  assert.equal(settledSame.ledgerPosted, false);
  assert.equal(
    listSuppliers().find((s) => s.id === "sup-mp-01")!.currentBalance,
    balanceBeforeSettle
  );
});

test("Expiry Purchase Return with creditAmount 0 creates pending_credit claim without 0 PKR ledger credit", async () => {
  const {
    createPurchaseReturn,
    listExpiryReturnClaims,
    listSuppliers,
    updateExpiryReturnClaim,
  } = await loadTestStore();

  const supBefore = listSuppliers().find((s) => s.id === "sup-mp-01");
  assert.ok(supBefore);

  const pr = createPurchaseReturn({
    supplierId: "sup-mp-01",
    batchId: "bat-bru-exp",
    reason: "expiry",
    returnSource: "non_sellable",
    qtySmallestUnit: 1,
    creditAmount: 0,
    userId: "usr-owner-01",
  });

  assert.equal(pr.newSupplierBalance, supBefore.currentBalance);
  const { claims } = listExpiryReturnClaims();
  const deferredClaim = claims.find((c) => c.purchaseReturnId === pr.purchaseReturn.id);
  assert.ok(deferredClaim, "Deferred claim should be created");
  assert.equal(deferredClaim.status, "pending_credit");
  assert.equal(deferredClaim.creditNoteNo, null);
  assert.equal(deferredClaim.creditAmountReceived, 0);
  assert.equal(deferredClaim.ledgerCredited, false);

  const settled = updateExpiryReturnClaim({
    id: deferredClaim.id,
    status: "credit_received",
    creditNoteNo: "CN-DEFERRED-01",
    creditAmountReceived: 75,
  });
  assert.equal(settled.claim.status, "credit_received");
  assert.equal(settled.claim.ledgerCredited, true);
  assert.equal(settled.ledgerPosted, true);
  assert.equal(
    listSuppliers().find((s) => s.id === "sup-mp-01")!.currentBalance,
    Math.round((supBefore.currentBalance - 75) * 100) / 100
  );
});

test("voidSaleBill blocks voiding a bill that already has processed sale returns", async () => {
  const {
    createSaleBill,
    createSaleReturn,
    getShiftsState,
    openShiftRecord,
    voidSaleBill,
  } = await loadTestStore();

  if (!getShiftsState().activeShift) {
    openShiftRecord({ userId: "usr-owner-01", openingCash: 5000 });
  }

  const created = createSaleBill({
    cashierId: "usr-owner-01",
    cashierRole: "owner",
    items: [{ productId: "prd-panadol-500", unitLevel: "strip", qtySold: 2, itemDiscount: 0 }],
    billDiscount: 0,
    payments: [{ method: "cash", amount: 70, tenderedAmount: 70 }],
    hasDiscountPinOverride: false,
  });

  const firstItem = created.sale.items[0];
  assert.ok(firstItem);

  createSaleReturn({
    originalSaleId: created.sale.id,
    items: [
      {
        saleItemId: firstItem.id,
        qtyReturnedSmallest: 1,
        condition: "sellable",
      },
    ],
    refundMethod: "cash",
    reason: "Partial unit return",
    actorUserId: "usr-owner-01",
    actorRole: "owner",
  });

  assert.throws(
    () =>
      voidSaleBill({
        saleId: created.sale.id,
        reason: "Attempted void after return",
        voidedByUserId: "usr-owner-01",
        approvedByUserId: "usr-owner-01",
      }),
    /CANNOT_VOID_BILL_WITH_RETURNS/
  );
});

test("Smart Reorder 60-day mode divides by actual salesHistorySpanDays when between 30 and 59 days", async () => {
  const {
    getShiftsState,
    getSmartReorderSuggestions,
    listBatches,
    listProducts,
    openShiftRecord,
    updateSettingsRecord,
  } = await loadTestStore();
  const { getSqliteConnection } = await import("../db/sqlite");
  const schema = await import("../db/schema");

  updateSettingsRecord({ reorderSalesPeriodDays: 60, reorderTargetStockDays: 15 });

  try {
    const panadol = listProducts().find((p) => p.id === "prd-panadol-500");
    assert.ok(panadol);
    const panBatch = listBatches({ productId: panadol.id }).batches[0];
    assert.ok(panBatch, "Seeded Panadol batch must exist");
    const shiftId =
      getShiftsState().activeShift?.id ||
      getShiftsState().history[0]?.id ||
      openShiftRecord({ userId: "usr-owner-01", openingCash: 5000 }).id;

    const { db } = getSqliteConnection();
    const sale35dAgo = new Date(Date.now() - 35 * 86400000 - 3600000).toISOString();
    const saleId = "sal-hist-35d";

    db.insert(schema.sales)
      .values({
        id: saleId,
        billNo: "BILL-HIST-35D",
        shiftId,
        cashierId: "usr-owner-01",
        subtotal: 35000,
        itemDiscountTotal: 0,
        billDiscountTotal: 0,
        discountTotal: 0,
        netTotal: 35000,
        patientName: null,
        patientCnicOrPhone: null,
        doctorName: null,
        prescriptionRef: null,
        customerId: null,
        fbrInvoiceNo: null,
        fbrQr: null,
        gstAmount: 0,
        isCredit: false,
        prescriptionImageUrl: null,
        status: "completed",
        voidReason: null,
        voidedBy: null,
        voidApprovedBy: null,
        createdAt: sale35dAgo,
      })
      .run();

    db.insert(schema.saleItems)
      .values({
        id: "si-hist-35d",
        saleId,
        productId: panadol.id,
        batchId: panBatch.id,
        unitLevel: "tablet",
        qtySold: 7000,
        qtySmallestUnit: 7000,
        returnedSmallestQty: 0,
        unitPrice: 5,
        itemDiscount: 0,
        costSnapshot: 3,
      })
      .run();

    const reorder = getSmartReorderSuggestions();
    assert.equal(reorder.meta.periodDays, 60);
    assert.equal(reorder.meta.salesHistorySpanDays, 35);
    assert.equal(reorder.meta.hasSufficientHistory, true);
    assert.equal(reorder.meta.effectiveVelocityDays, 35);

    const panRow = reorder.allItems.find((i: { productId: string }) => i.productId === "prd-panadol-500");
    assert.ok(panRow, "Panadol should appear in 60d partial-history velocity suggestions");
    assert.equal(panRow.calculationSource, "Sales Velocity");
    assert.equal(
      panRow.avgDailySale,
      Math.round((panRow.soldInPeriod / 35) * 1000) / 1000,
      "60d period with 35d history must divide by 35, not 60"
    );
  } finally {
    updateSettingsRecord({ reorderSalesPeriodDays: 30, reorderTargetStockDays: 15 });
  }
});

test("Offline PDF (pdfmake) renders %PDF- buffers with ASCII font safety & Owner-only isolation", async () => {
  const { generateReportData, listControlledDrugRegister, getSettings } = await loadTestStore();
  const {
    buildReportPdf,
    buildControlledRegisterPdf,
    toAsciiPdfText,
  } = await import("./reports-pdf");

  assert.equal(toAsciiPdfText("صحت میڈیکور 500mg — ٹیسٹ"), "500mg -");
  assert.equal(toAsciiPdfText("صرف اردو"), "-");

  const settings = getSettings();
  const shop = {
    shopName: settings.shopName,
    address: settings.address,
    phone: settings.phone,
    drugSaleLicenseNo: settings.drugSaleLicenseNo,
    ntn: settings.ntn,
  };

  const dailyData = generateReportData("daily_sales_cash", {}, "owner");
  const dailyPdf = await buildReportPdf("daily_sales_cash", dailyData, shop);
  assert.equal(dailyPdf.subarray(0, 5).toString("ascii"), "%PDF-");

  const valPharma = generateReportData("stock_valuation", {}, "pharmacist");
  const valPdf = await buildReportPdf("stock_valuation", valPharma, shop);
  assert.equal(valPdf.subarray(0, 5).toString("ascii"), "%PDF-");

  const controlled = listControlledDrugRegister({});
  const controlledPdf = await buildControlledRegisterPdf(controlled);
  assert.equal(controlledPdf.subarray(0, 5).toString("ascii"), "%PDF-");
});

test("CSV export includes UTF-8 BOM and neutralizes dangerous formula prefixes while keeping signed numbers", async () => {
  const { generateReportData, getSettings } = await loadTestStore();
  const { buildReportCsv, sanitizeCsvCell } = await import("./reports-pdf");

  assert.equal(sanitizeCsvCell("=CMD('calc')"), "'=CMD('calc')");
  assert.equal(sanitizeCsvCell("+1+1"), "'+1+1");
  assert.equal(sanitizeCsvCell("-A1+2"), "'-A1+2");
  assert.equal(sanitizeCsvCell("@SUM"), "'@SUM");
  assert.equal(sanitizeCsvCell("@SUM(1,2)"), "\"'@SUM(1,2)\"");
  assert.equal(sanitizeCsvCell(-150.25), "-150.25");
  assert.equal(sanitizeCsvCell("-150"), "-150");
  assert.equal(sanitizeCsvCell("+42.5"), "+42.5");
  assert.equal(sanitizeCsvCell("پیناڈول 500mg"), "پیناڈول 500mg");

  const settings = getSettings();
  const data = generateReportData("dead_stock", { deadStockDays: 60 }, "pharmacist");
  const csv = buildReportCsv("dead_stock", data, settings);
  assert.ok(csv.startsWith("\uFEFF"), "CSV must start with UTF-8 BOM");
  assert.ok(!csv.includes("costValue"), "Non-owner CSV must omit Owner-only cost columns");
});

test("Runtime secrets persist to 0600 .secrets.json so backups and sessions survive cache reset", async () => {
  const { getFullStoreSnapshot, findUserById, toPublicUser } = await loadTestStore();
  const { encryptStoreBackup, decryptAndVerifyBackup } = await import("./backup-crypto");
  const { signSessionToken, verifySessionToken } = await import("./auth");
  const { clearRuntimeSecretCache } = await import("./runtime-secrets");

  const prevSessionSecret = process.env.SESSION_SECRET;
  const prevBackupSecret = process.env.BACKUP_ENCRYPTION_KEY;
  delete process.env.SESSION_SECRET;
  delete process.env.BACKUP_ENCRYPTION_KEY;

  try {
    const owner = findUserById("usr-owner-01");
    assert.ok(owner);
    const { token } = signSessionToken(toPublicUser(owner));
    const { serialized } = encryptStoreBackup(getFullStoreSnapshot());

    const secretsFile = path.join(tempDataDir, ".secrets.json");
    assert.ok(fs.existsSync(secretsFile), ".secrets.json should be created in DATA_DIR");
    const mode = fs.statSync(secretsFile).mode & 0o777;
    assert.equal(mode, 0o600, ".secrets.json file mode must be 0600");

    // Simulate process restart by clearing in-memory runtime secret cache
    clearRuntimeSecretCache();

    const verifiedPayload = verifySessionToken(token);
    assert.ok(verifiedPayload && verifiedPayload.sub === owner.id);
    const decrypted = decryptAndVerifyBackup(serialized);
    assert.equal(decrypted.counts.users >= 4, true);
  } finally {
    if (prevSessionSecret !== undefined) process.env.SESSION_SECRET = prevSessionSecret;
    if (prevBackupSecret !== undefined) process.env.BACKUP_ENCRYPTION_KEY = prevBackupSecret;
  }
});

test("ensureDailyAutoBackup persists .enc.json once per day and throttles same-day offline cloud retries", async () => {
  const {
    ensureDailyAutoBackup,
    getBackupsDir,
    listBackupsState,
    readLocalBackupFileById,
  } = await loadTestStore();

  const firstRun = await ensureDailyAutoBackup();
  assert.equal(firstRun.localCreated, true);
  assert.equal(firstRun.cloudStatus, "skipped");

  const secondRun = await ensureDailyAutoBackup();
  assert.equal(secondRun.localCreated, false);

  const stateAfterLocal = listBackupsState();
  const autoLocal = stateAfterLocal.backups.find(
    (b) => (!b.createdBy || b.createdBy === "system-auto") && b.backupType === "local" && b.status === "success"
  );
  assert.ok(autoLocal, "Auto local backup log entry should exist");
  assert.equal(autoLocal.createdByName, "Auto Scheduler");
  assert.equal(autoLocal.fileAvailable, true);
  assert.ok(fs.existsSync(path.join(getBackupsDir(), autoLocal.fileName)));
  const download = readLocalBackupFileById(autoLocal.id);
  assert.ok(download && download.content.includes("medcore-pharmacy-backup-v1"));

  // Simulate unreachable cloud endpoint & test deduplication + 20-min cooldown
  const prevEndpoint = process.env.BACKUP_CLOUD_ENDPOINT;
  process.env.BACKUP_CLOUD_ENDPOINT = "http://127.0.0.1:59999/backup";
  try {
    const cloudFail1 = await ensureDailyAutoBackup();
    assert.equal(cloudFail1.cloudStatus, "failed");

    const cloudCooldown = await ensureDailyAutoBackup();
    assert.equal(cloudCooldown.cloudStatus, "cooldown");

    const cloudFail2 = await ensureDailyAutoBackup({ forceCloudRetry: true });
    assert.equal(cloudFail2.cloudStatus, "failed");

    const cloudFailures = listBackupsState().backups.filter(
      (b) => (!b.createdBy || b.createdBy === "system-auto") && b.backupType === "cloud" && b.status === "failed"
    );
    assert.equal(
      cloudFailures.length,
      1,
      "Same-day auto-cloud retries must update existing failure record in-place instead of spamming history"
    );
  } finally {
    if (prevEndpoint === undefined) {
      delete process.env.BACKUP_CLOUD_ENDPOINT;
    } else {
      process.env.BACKUP_CLOUD_ENDPOINT = prevEndpoint;
    }
  }
});

test("SQLite WAL mode, foreign keys, and persistence survive connection close & reopen", async () => {
  const {
    closeSqliteConnection,
    createBatchRecord,
    createProductRecord,
    findProductById,
    listBatches,
  } = await loadTestStore();
  const { getSqliteConnection } = await import("../db/sqlite");

  const dbPath = path.join(tempDataDir, "pharmacy.db");
  assert.ok(fs.existsSync(dbPath), "pharmacy.db should be created in DATA_DIR");

  const { sqlite } = getSqliteConnection();
  const journalMode = sqlite.pragma("journal_mode", { simple: true });
  const fkMode = sqlite.pragma("foreign_keys", { simple: true });
  assert.equal(String(journalMode).toLowerCase(), "wal");
  assert.equal(fkMode, 1);

  const prod = createProductRecord({
    brandName: "SQLite Persisted Tab",
    genericFormula: "TestFormula",
    strength: "100mg",
    dosageForm: "Tablet",
    manufacturer: "MedCore Labs",
    category: "Analgesic & Antipyretic",
    baseUnit: "tablet",
    stripSize: 10,
    boxSize: 100,
    mrp: 500,
    boxPrice: 500,
    stripPrice: 50,
    looseAllowed: true,
    isControlled: false,
    rxRequired: false,
    reorderLevel: 10,
    reorderQty: 50,
    barcodes: ["8969999000012"],
  });

  const batch = createBatchRecord({
    productId: prod.id,
    batchNo: "SQL-B01",
    expiryDate: new Date(Date.now() + 240 * 86400000).toISOString().slice(0, 10),
    purchaseRate: 4,
    mrp: 500,
    qtySmallestUnit: 120,
    supplierId: "sup-mp-01",
  });

  // Close connection completely and reopen from disk
  closeSqliteConnection();

  const reloadedProd = findProductById(prod.id);
  assert.ok(reloadedProd, "Product must persist in SQLite across connection close/reopen");
  assert.equal(reloadedProd.brandName, "SQLite Persisted Tab");
  const reloadedBatch = listBatches({ productId: prod.id }).batches.find((b) => b.id === batch.id);
  assert.ok(reloadedBatch, "Batch must persist in SQLite across connection close/reopen");
  assert.equal(reloadedBatch.qtySmallestUnit, 120);
});

test("SQLite atomic transactions roll back all partial writes on mid-operation failure", async () => {
  const {
    adjustBatchStock,
    createSaleBill,
    getShiftsState,
    listBatches,
    listProducts,
    listSales,
    openShiftRecord,
  } = await loadTestStore();
  const { getSqliteConnection } = await import("../db/sqlite");

  if (!getShiftsState().activeShift) {
    openShiftRecord({ userId: "usr-owner-01", openingCash: 5000 });
  }

  const panBatchBefore = listBatches({ productId: "prd-panadol-500" }).batches.find(
    (b) => b.qtySmallestUnit >= 10
  );
  assert.ok(panBatchBefore);
  const secondProduct = listProducts().find((p) => p.id !== "prd-panadol-500" && p.isActive);
  assert.ok(secondProduct);
  const { sqlite } = getSqliteConnection();
  const countTable = (tbl: string) =>
    (sqlite.prepare(`SELECT COUNT(*) AS cnt FROM ${tbl}`).get() as { cnt: number }).cnt;

  const salesCountBefore = countTable("sales");
  const saleItemsCountBefore = countTable("sale_items");
  const paymentsCountBefore = countTable("payments");

  // Multi-item sale where line 1 mutates stock and line 2 asks for an impossible quantity -> must roll back completely
  assert.throws(
    () =>
      createSaleBill({
        cashierId: "usr-owner-01",
        cashierRole: "owner",
        items: [
          { productId: "prd-panadol-500", unitLevel: "strip", qtySold: 1, itemDiscount: 0 },
          { productId: secondProduct.id, unitLevel: "box", qtySold: 999999, itemDiscount: 0 },
        ],
        billDiscount: 0,
        payments: [{ method: "cash", amount: 1000, tenderedAmount: 1000 }],
        hasDiscountPinOverride: false,
      }),
    /INSUFFICIENT_STOCK/
  );

  const panBatchAfter = listBatches({ productId: "prd-panadol-500" }).batches.find(
    (b) => b.id === panBatchBefore.id
  );
  assert.equal(panBatchAfter?.qtySmallestUnit, panBatchBefore.qtySmallestUnit);
  assert.equal(countTable("sales"), salesCountBefore);
  assert.equal(countTable("sale_items"), saleItemsCountBefore);
  assert.equal(countTable("payments"), paymentsCountBefore);

  assert.throws(
    () =>
      adjustBatchStock({
        batchId: panBatchBefore.id,
        deltaSellable: -999999,
        moveToNonSellable: false,
      }),
    /NEGATIVE_STOCK_BLOCKED/
  );
  assert.equal(
    listBatches({ productId: "prd-panadol-500" }).batches.find((b) => b.id === panBatchBefore.id)
      ?.qtySmallestUnit,
    panBatchBefore.qtySmallestUnit
  );
  void listSales;
});

test("Cold-start auto-imports legacy pharmacy-store.json into SQLite cleanly", async () => {
  const {
    closeSqliteConnection,
    findProductById,
    getFullStoreSnapshot,
    getSettings,
    listBackupsState,
  } = await loadTestStore();
  const { getSqliteConnection } = await import("../db/sqlite");

  const snapshot = getFullStoreSnapshot();
  const legacySnapshot = {
    ...snapshot,
    settings: {
      ...snapshot.settings,
      primaryExpiryAlertDays: 15,
      followupExpiryAlertDays: 7,
    },
    products: [
      ...snapshot.products,
      {
        ...snapshot.products[0],
        id: "prd-legacy-import",
        brandName: "Legacy Migrated Syrup",
        createdAt: new Date().toISOString(),
      },
    ],
    backups: [
      {
        id: "bak-legacy-sys-01",
        backupType: "local" as const,
        fileName: "medcore-auto-local-legacy.enc.json",
        sizeBytes: 1024,
        checksum: "abc123",
        encrypted: true,
        status: "success" as const,
        errorMessage: null,
        createdBy: "system",
        createdAt: new Date().toISOString(),
      },
    ],
  };

  const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), "medcore-legacy-import-"));
  const prevDataDir = process.env.DATA_DIR;
  try {
    fs.writeFileSync(
      path.join(legacyDir, "pharmacy-store.json"),
      JSON.stringify(legacySnapshot, null, 2),
      "utf8"
    );
    closeSqliteConnection();
    process.env.DATA_DIR = legacyDir;

    const importedProd = findProductById("prd-legacy-import");
    assert.ok(importedProd, "Legacy product should auto-import into SQLite on cold start");
    assert.equal(importedProd.brandName, "Legacy Migrated Syrup");

    const importedSettings = getSettings();
    assert.equal(importedSettings.primaryExpiryAlertDays, 90);
    assert.equal(importedSettings.followupExpiryAlertDays, 30);

    const backupsState = listBackupsState();
    const migratedBackup = backupsState.backups.find((b) => b.id === "bak-legacy-sys-01");
    assert.ok(migratedBackup);
    assert.equal(migratedBackup.createdBy, null);
    assert.equal(migratedBackup.createdByName, "Auto Scheduler");

    const fkIssues = getSqliteConnection().sqlite.pragma("foreign_key_check") as unknown[];
    assert.equal(fkIssues.length, 0, "Imported SQLite DB must pass PRAGMA foreign_key_check");
  } finally {
    closeSqliteConnection();
    process.env.DATA_DIR = prevDataDir ?? tempDataDir;
    fs.rmSync(legacyDir, { recursive: true, force: true });
  }
});

test("Encrypted snapshot backup & restore replaces all SQLite tables atomically", async () => {
  const {
    createSaleBill,
    getFullStoreSnapshot,
    getShiftsState,
    listBatches,
    listSales,
    openShiftRecord,
    restoreFullStoreSnapshot,
  } = await loadTestStore();
  const { encryptStoreBackup, decryptAndVerifyBackup } = await import("./backup-crypto");
  const { getSqliteConnection } = await import("../db/sqlite");

  if (!getShiftsState().activeShift) {
    openShiftRecord({ userId: "usr-owner-01", openingCash: 5000 });
  }

  const preSnapshot = getFullStoreSnapshot();
  const preSaleCount = listSales().length;
  const panBatch = listBatches({ productId: "prd-panadol-500" }).batches.find(
    (b) => b.qtySmallestUnit >= 10
  )!;
  assert.ok(panBatch);
  const prePanQty = panBatch.qtySmallestUnit;

  const { serialized } = encryptStoreBackup(preSnapshot);

  // Mutate live SQLite database with a new sale
  createSaleBill({
    cashierId: "usr-owner-01",
    cashierRole: "owner",
    items: [{ productId: "prd-panadol-500", unitLevel: "strip", qtySold: 1, itemDiscount: 0 }],
    billDiscount: 0,
    payments: [{ method: "cash", amount: 35, tenderedAmount: 35 }],
    hasDiscountPinOverride: false,
  });
  assert.equal(listSales().length, preSaleCount + 1);
  assert.ok(
    listBatches({ productId: "prd-panadol-500" }).batches.find((b) => b.id === panBatch.id)!
      .qtySmallestUnit < prePanQty
  );

  // Decrypt and restore snapshot back to pre-sale state
  const verified = decryptAndVerifyBackup(serialized);
  const counts = restoreFullStoreSnapshot(verified.state as typeof preSnapshot);
  assert.equal(counts.sales, preSaleCount);
  assert.equal(listSales().length, preSaleCount);
  assert.equal(
    listBatches({ productId: "prd-panadol-500" }).batches.find((b) => b.id === panBatch.id)!
      .qtySmallestUnit,
    prePanQty
  );

  const fkIssues = getSqliteConnection().sqlite.pragma("foreign_key_check") as unknown[];
  assert.equal(fkIssues.length, 0, "Restored SQLite DB must pass PRAGMA foreign_key_check");
});



