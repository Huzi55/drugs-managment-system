import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import Database from "better-sqlite3";
import { NextRequest } from "next/server";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pharmacy-r1-"));
process.env.DATA_DIR = tmpDir;
delete process.env.DATABASE_URL;

import * as store from "@/db/store";
import { signSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { calculateLooseUnitPrice } from "@/lib/currency";
import { getScaledMrpForSaleUnit } from "@/lib/pos";
import { hasPermission, isPermissionLocked } from "@/lib/permissions";
import { GET as batchesGet } from "@/app/api/batches/route";
import { GET as salesGet } from "@/app/api/sales/route";
import { GET as returnsGet } from "@/app/api/sales/returns/route";
import { GET as expiryPlanGet } from "@/app/api/inventory/expiry-plan/route";

test.after(() => {
  store.closeSqliteConnection();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function makeAuthedRequest(url: string, username: string): NextRequest {
  const user = store.findUserByUsername(username);
  assert.ok(user, `Missing seeded user ${username}`);
  const { token } = signSessionToken(store.toPublicUser(user));
  return new NextRequest(url, {
    headers: {
      cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    },
  });
}

test("1. pos.billing is locked false for admin and cannot be enabled", () => {
  const lock = isPermissionLocked("admin", "pos.billing");
  assert.equal(lock.locked, true);
  assert.equal(lock.enforcedValue, false);
  assert.equal(hasPermission("admin", "pos.billing", { "pos.billing": true }), false);
  assert.throws(
    () => store.setRolePermission("admin", "pos.billing", true),
    /PERMISSION_LOCKED_BY_COMPLIANCE/
  );
  // Owner, pharmacist, cashier remain allowed by default
  assert.equal(hasPermission("owner", "pos.billing", { "pos.billing": true }), true);
  assert.equal(hasPermission("pharmacist", "pos.billing", { "pos.billing": true }), true);
  assert.equal(hasPermission("cashier", "pos.billing", { "pos.billing": true }), true);
});

test("2. Rule 5 Math.floor repeating-decimal cap and fractional qtySold rejection", () => {
  // 20 / 3 -> 6.6666 (never 6.6667 because 3 * 6.6667 = 20.0001 > 20)
  const loosePrice = calculateLooseUnitPrice(20, 3, "exact");
  assert.ok(loosePrice <= 6.6666, `Expected <= 6.6666, got ${loosePrice}`);
  assert.ok(loosePrice * 3 <= 20, `3 * ${loosePrice} must not exceed 20`);

  const scaledTablet = getScaledMrpForSaleUnit(
    { mrp: 20, boxSize: 3, stripSize: 3 },
    "tablet"
  );
  assert.equal(scaledTablet, 6.6666);
  assert.ok(scaledTablet * 3 <= 20);

  // 200 / 3 -> 66.66 (never 66.67)
  const scaledStrip = getScaledMrpForSaleUnit(
    { mrp: 200, boxSize: 30, stripSize: 10 },
    "strip"
  );
  assert.equal(scaledStrip, 66.66);
  assert.ok(scaledStrip * 3 <= 200);

  // Fractional, zero, and negative qtySold must be explicitly rejected
  const owner = store.findUserByUsername("owner")!;
  if (!store.getShiftsState().activeShift) {
    store.openShiftRecord({ userId: owner.id, openingCash: 5000 });
  }
  const products = store.listProducts({ limit: 10 });
  const target = products.find((p) => !p.isControlled && p.sellableStock >= 10);
  assert.ok(target, "Need non-controlled product with stock >= 10");

  for (const badQty of [1.5, 0.25, 0, -2, Number.NaN]) {
    assert.throws(
      () =>
        store.createSaleBill({
          cashierId: owner.id,
          cashierRole: "owner",
          items: [{ productId: target.id, unitLevel: "tablet", qtySold: badQty }],
          billDiscount: 0,
          payments: [{ method: "cash", amount: 500 }],
          hasDiscountPinOverride: false,
        }),
      /INVALID_QUANTITY/
    );
  }
});

test("3. voidSaleBill reverses customer.creditBalance and writes customerCreditLedger adjustment", () => {
  const owner = store.findUserByUsername("owner")!;
  if (!store.getShiftsState().activeShift) {
    store.openShiftRecord({ userId: owner.id, openingCash: 5000 });
  }
  store.updateSettingsRecord({ moduleCreditEnabled: true });

  const customer = store.createCustomerRecord({
    name: "Credit Void Test Patient",
    phone: "03009876543",
  });
  store.updateCustomerRecord({ id: customer.id, creditLimit: 10000 });

  const products = store.listProducts({ limit: 20 });
  const target = products.find((p) => !p.isControlled && p.sellableStock >= 20 && p.boxPrice > 0);
  assert.ok(target, "Need product with sellableStock >= 20");

  const saleRes = store.createSaleBill({
    cashierId: owner.id,
    cashierRole: "owner",
    items: [{ productId: target.id, unitLevel: "strip", qtySold: 1 }],
    billDiscount: 0,
    payments: [{ method: "cash", amount: 10 }],
    customerId: customer.id,
    isCredit: true,
    hasDiscountPinOverride: false,
  });

  assert.ok(saleRes.creditAmount > 0, "Expected positive creditAmount");
  const afterSaleDetail = store.getCustomerDetail(customer.id);
  assert.equal(afterSaleDetail.customer.creditBalance, saleRes.creditAmount);

  const voidRes = store.voidSaleBill({
    saleId: saleRes.sale.id,
    reason: "Customer cancelled credit order",
    voidedByUserId: owner.id,
    approvedByUserId: owner.id,
  });

  assert.equal(voidRes.creditReversed, saleRes.creditAmount);
  const afterVoidDetail = store.getCustomerDetail(customer.id);
  assert.equal(afterVoidDetail.customer.creditBalance, 0);

  const reversalRow = afterVoidDetail.creditLedger.find(
    (entry) =>
      entry.refId === saleRes.sale.billNo &&
      entry.entryType === "adjustment" &&
      entry.credit === saleRes.creditAmount
  );
  assert.ok(reversalRow, "Expected adjustment credit reversal row in customerCreditLedger");
});

test("4. GET /api/batches, /api/sales, /api/sales/returns, /api/inventory/expiry-plan mask cost fields for non-owners", async () => {
  const owner = store.findUserByUsername("owner")!;
  if (!store.getShiftsState().activeShift) {
    store.openShiftRecord({ userId: owner.id, openingCash: 5000 });
  }
  const products = store.listProducts({ limit: 10 });
  const target = products.find((p) => !p.isControlled && p.sellableStock >= 5);
  assert.ok(target);
  const createdSale = store.createSaleBill({
    cashierId: owner.id,
    cashierRole: "owner",
    items: [{ productId: target.id, unitLevel: "tablet", qtySold: 1 }],
    billDiscount: 0,
    payments: [{ method: "cash", amount: 1000 }],
    hasDiscountPinOverride: false,
  });

  for (const roleUser of ["cashier", "sysadmin", "pharmacist"]) {
    const bRes = await batchesGet(makeAuthedRequest("http://localhost:3000/api/batches", roleUser));
    assert.equal(bRes.status, 200);
    const bData = (await bRes.json()) as { batches: Array<Record<string, unknown>> };
    assert.ok(bData.batches.length > 0);
    for (const b of bData.batches) {
      assert.equal("purchaseRate" in b, false, `${roleUser} must not see purchaseRate`);
      assert.equal("bonusAdjustedCost" in b, false, `${roleUser} must not see bonusAdjustedCost`);
      assert.equal("costValue" in b, false, `${roleUser} must not see costValue`);
    }

    const sRes = await salesGet(makeAuthedRequest("http://localhost:3000/api/sales", roleUser));
    assert.equal(sRes.status, 200);
    const sData = (await sRes.json()) as { sales: Array<{ items: Array<Record<string, unknown>> }> };
    assert.ok(sData.sales.length > 0);
    for (const s of sData.sales) {
      for (const item of s.items) {
        assert.equal("costSnapshot" in item, false, `${roleUser} must not see costSnapshot on /api/sales`);
      }
    }

    const rRes = await returnsGet(
      makeAuthedRequest(
        `http://localhost:3000/api/sales/returns?bill_no=${encodeURIComponent(createdSale.sale.billNo)}`,
        roleUser
      )
    );
    assert.equal(rRes.status, 200);
    const rData = (await rRes.json()) as { sale: { items: Array<Record<string, unknown>> } };
    for (const item of rData.sale.items) {
      assert.equal("costSnapshot" in item, false, `${roleUser} must not see costSnapshot on /api/sales/returns`);
    }

    const eRes = await expiryPlanGet(
      makeAuthedRequest("http://localhost:3000/api/inventory/expiry-plan", roleUser)
    );
    assert.equal(eRes.status, 200);
    const eData = (await eRes.json()) as {
      totalCostAtRisk: number | null;
      items: Array<Record<string, unknown>>;
    };
    assert.equal(eData.totalCostAtRisk, null, `${roleUser} must not see totalCostAtRisk`);
    for (const item of eData.items) {
      assert.equal("costValue" in item, false, `${roleUser} must not see expiry plan costValue`);
    }
  }

  // Owner DOES see cost fields
  const ownerBatchesRes = await batchesGet(
    makeAuthedRequest("http://localhost:3000/api/batches", "owner")
  );
  const ownerBatches = (await ownerBatchesRes.json()) as {
    batches: Array<Record<string, unknown>>;
  };
  assert.equal(typeof ownerBatches.batches[0].bonusAdjustedCost, "number");
  assert.equal(typeof ownerBatches.batches[0].costValue, "number");

  const ownerSalesRes = await salesGet(makeAuthedRequest("http://localhost:3000/api/sales", "owner"));
  const ownerSales = (await ownerSalesRes.json()) as {
    sales: Array<{ items: Array<Record<string, unknown>> }>;
  };
  assert.equal(typeof ownerSales.sales[0].items[0].costSnapshot, "number");
});

test("5. Targeted SQLite hot-path performance at 50,000-bill scale", () => {
  const owner = store.findUserByUsername("owner")!;
  const openShift = store.getShiftsState().activeShift || store.openShiftRecord({ userId: owner.id, openingCash: 5000 });
  const products = store.listProducts({ limit: 20 });
  const target = products.find((p) => !p.isControlled && p.sellableStock >= 10);
  assert.ok(target);
  const batch = store.listBatches({ productId: target.id }).batches[0];
  assert.ok(batch);

  // Seed 50,000 historical bills directly via SQLite prepared insert
  const dbPath = path.resolve(tmpDir, "pharmacy.db");
  const sqlite = new Database(dbPath);
  const insertSale = sqlite.prepare(
    `INSERT INTO sales (id, bill_no, shift_id, cashier_id, subtotal, item_discount_total, bill_discount_total, discount_total, net_total, status, created_at)
     VALUES (?, ?, ?, ?, 100, 0, 0, 0, 100, 'completed', ?)`
  );
  const insertItem = sqlite.prepare(
    `INSERT INTO sale_items (id, sale_id, product_id, batch_id, unit_level, qty_sold, qty_smallest_unit, unit_price, item_discount, cost_snapshot, returned_smallest_qty)
     VALUES (?, ?, ?, ?, 'tablet', 1, 1, 100, 0, 50, 0)`
  );
  const year = new Date().getUTCFullYear();
  sqlite.exec("BEGIN");
  for (let i = 1000; i < 51000; i++) {
    const id = `sal-perf-${i}`;
    const billNo = `BILL-${year}-${String(i).padStart(5, "0")}`;
    insertSale.run(id, billNo, openShift.id, owner.id, "2025-01-01T00:00:00.000Z");
    insertItem.run(`si-perf-${i}`, id, target.id, batch.id);
  }
  sqlite.exec("COMMIT");
  sqlite.close();

  const t0 = performance.now();
  const created = store.createSaleBill({
    cashierId: owner.id,
    cashierRole: "owner",
    items: [{ productId: target.id, unitLevel: "tablet", qtySold: 1 }],
    billDiscount: 0,
    payments: [{ method: "cash", amount: 1000 }],
    hasDiscountPinOverride: false,
  });
  const createMs = performance.now() - t0;

  assert.equal(created.sale.billNo, `BILL-${year}-51000`);
  assert.ok(createMs < 1500, `createSaleBill took ${createMs.toFixed(1)}ms on 50k bills`);

  const t1 = performance.now();
  const found = store.findSaleForReturn(created.sale.billNo, { includeCost: false });
  const findMs = performance.now() - t1;
  assert.ok(found);
  assert.equal("costSnapshot" in found.sale.items[0], false);
  assert.ok(findMs < 500, `findSaleForReturn took ${findMs.toFixed(1)}ms on 50k bills`);

  const t2 = performance.now();
  const recent = store.listSales({ limit: 20, includeCost: false });
  const listMs = performance.now() - t2;
  assert.equal(recent.length, 20);
  assert.ok(listMs < 500, `listSales took ${listMs.toFixed(1)}ms on 50k bills`);
});
