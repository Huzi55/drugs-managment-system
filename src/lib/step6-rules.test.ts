import fs from "fs";
import os from "os";
import path from "path";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { formatMedicineLabel } from "./utils";

const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "medcore-step6-test-"));
process.env.DATA_DIR = tempDataDir;

after(() => {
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

