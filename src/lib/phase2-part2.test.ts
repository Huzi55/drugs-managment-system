import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import {
  calculateLoyaltyPointsEarned,
  calculateLoyaltyPointsReversed,
  formatOwnerDailySummaryWhatsAppText,
  isPastScheduledReportTime,
  matchesPhoneQuery,
  normalizePhoneNumber,
  validateHeldBillCartItems,
  WALKIN_CUSTOMER_ID,
} from "./phase2-helpers";

function withTempDataDir<T>(fn: (dir: string) => T | Promise<T>): Promise<T> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "medcore-p2p2-"));
  const prevDataDir = process.env.DATA_DIR;
  const prevDbUrl = process.env.DATABASE_URL;
  process.env.DATA_DIR = dir;
  delete process.env.DATABASE_URL;

  return Promise.resolve(fn(dir)).finally(async () => {
    const { closeSqliteConnection } = await import("@/db/sqlite");
    closeSqliteConnection();
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDbUrl;
    fs.rmSync(dir, { recursive: true, force: true });
  });
}

test("phone normalization and matching handles Pakistani formats", () => {
  assert.equal(normalizePhoneNumber("+92 300-1234567"), "03001234567");
  assert.equal(normalizePhoneNumber("00923001234567"), "03001234567");
  assert.equal(normalizePhoneNumber("0300 123 4567"), "03001234567");
  assert.equal(matchesPhoneQuery("0300-1234567", "+923001234567"), true);
  assert.equal(matchesPhoneQuery("+92 321 9876543", "03219876543"), true);
  assert.equal(matchesPhoneQuery("0300-1234567", "03330001111"), false);
});

test("loyalty calculation excludes walk-in and reverses proportionally", () => {
  assert.equal(calculateLoyaltyPointsEarned(550, 1, false), 5);
  assert.equal(calculateLoyaltyPointsEarned(550, 2, false), 10);
  assert.equal(calculateLoyaltyPointsEarned(550, 2, true), 0);
  assert.equal(calculateLoyaltyPointsReversed(275, 550, 2, false), 5);
  assert.equal(calculateLoyaltyPointsReversed(550, 550, 2, false), 10);
  assert.equal(calculateLoyaltyPointsReversed(550, 550, 2, true), 0);
});

test("held bill live FEFO validation warns and adjusts or drops expired/short stock", () => {
  const products = [
    { id: "p1", brandName: "Panadol", isActive: true, stripSize: 10, boxSize: 100 },
    { id: "p2", brandName: "ExpiredDrug", isActive: true, stripSize: 10, boxSize: 100 },
    { id: "p3", brandName: "InactiveDrug", isActive: false, stripSize: 10, boxSize: 100 },
  ];
  const batches = [
    { id: "b1", productId: "p1", qtySmallestUnit: 25, expiryDate: "2028-01-01" },
    { id: "b2", productId: "p2", qtySmallestUnit: 50, expiryDate: "2020-01-01" },
  ];

  const res = validateHeldBillCartItems(
    [
      {
        productId: "p1",
        brandName: "Panadol",
        unitLevel: "strip",
        qty: 4,
        unitPrice: 30,
        itemDiscount: 0,
        stripSize: 10,
        boxSize: 100,
      },
      {
        productId: "p2",
        brandName: "ExpiredDrug",
        unitLevel: "strip",
        qty: 1,
        unitPrice: 50,
        itemDiscount: 0,
        stripSize: 10,
        boxSize: 100,
      },
      {
        productId: "p3",
        brandName: "InactiveDrug",
        unitLevel: "strip",
        qty: 1,
        unitPrice: 20,
        itemDiscount: 0,
        stripSize: 10,
        boxSize: 100,
      },
    ],
    products,
    batches,
    "2026-12-18"
  );

  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].productId, "p1");
  assert.equal(res.items[0].qty, 2); // reduced from 4 strips to 2 strips (25 units available)
  assert.equal(res.droppedCount, 2);
  assert.equal(res.warnings.length, 3);
});

test("time helper compares 24h HH:MM schedule properly", () => {
  assert.equal(isPastScheduledReportTime("23:05", "23:00"), true);
  assert.equal(isPastScheduledReportTime("22:59", "23:00"), false);
  assert.equal(isPastScheduledReportTime("23:00", "23:00"), true);
});

test("additive SQLite migration upgrades pre-Part-2 pharmacy.db safely", async () => {
  await withTempDataDir(async (dir) => {
    const dbFile = path.join(dir, "pharmacy.db");
    const rawDb = new Database(dbFile);
    // Simulate a legacy DB missing new columns on settings/customers and missing held_bills/whatsapp_report_logs
    rawDb.exec(`
      CREATE TABLE settings (
        id TEXT PRIMARY KEY NOT NULL,
        shop_name TEXT NOT NULL,
        address TEXT NOT NULL,
        phone TEXT NOT NULL,
        drug_sale_license_no TEXT NOT NULL,
        ntn TEXT,
        currency TEXT NOT NULL DEFAULT 'PKR',
        primary_expiry_alert_days INTEGER NOT NULL DEFAULT 90,
        followup_expiry_alert_days INTEGER NOT NULL DEFAULT 30,
        return_policy_days INTEGER NOT NULL DEFAULT 7,
        max_cashier_discount_pct REAL NOT NULL DEFAULT 5,
        max_pharmacist_discount_pct REAL NOT NULL DEFAULT 10,
        loose_price_rounding TEXT NOT NULL DEFAULT 'nearest_1',
        receipt_size TEXT NOT NULL DEFAULT '80mm',
        default_language TEXT NOT NULL DEFAULT 'en',
        module_fbr_enabled INTEGER NOT NULL DEFAULT 0,
        module_prescription_enabled INTEGER NOT NULL DEFAULT 0,
        module_credit_enabled INTEGER NOT NULL DEFAULT 0,
        reorder_sales_period_days INTEGER NOT NULL DEFAULT 30,
        reorder_target_stock_days INTEGER NOT NULL DEFAULT 15,
        dead_stock_days INTEGER NOT NULL DEFAULT 60,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE customers (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        phone TEXT NOT NULL,
        credit_limit REAL NOT NULL DEFAULT 0,
        credit_balance REAL NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      INSERT INTO settings (id, shop_name, address, phone, drug_sale_license_no, updated_at)
        VALUES ('default', 'Legacy Shop', 'Addr', '0300', 'DSL-1', '2026-01-01T00:00:00Z');
      INSERT INTO customers (id, name, phone, created_at)
        VALUES ('cus-legacy-1', 'Tariq Legacy', '0300-5555555', '2026-01-01T00:00:00Z');
    `);
    rawDb.close();

    const { getSqliteConnection } = await import("@/db/sqlite");
    const conn = getSqliteConnection();

    const settingsCols = new Set(
      (conn.sqlite.pragma("table_info(settings)") as Array<{ name: string }>).map((c) => c.name)
    );
    assert.ok(settingsCols.has("whatsapp_enabled"));
    assert.ok(settingsCols.has("whatsapp_owner_number"));
    assert.ok(settingsCols.has("whatsapp_report_time"));
    assert.ok(settingsCols.has("loyalty_points_per_100_pkr"));

    const customerCols = new Set(
      (conn.sqlite.pragma("table_info(customers)") as Array<{ name: string }>).map((c) => c.name)
    );
    assert.ok(customerCols.has("loyalty_points"));
    assert.ok(customerCols.has("regular_meds_notes"));
    assert.ok(customerCols.has("updated_at"));

    const tables = new Set(
      (conn.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>).map((r) => r.name)
    );
    assert.ok(tables.has("held_bills"));
    assert.ok(tables.has("whatsapp_report_logs"));

    // Verify existing legacy row survived
    const row = conn.sqlite.prepare("SELECT name, loyalty_points FROM customers WHERE id='cus-legacy-1'").get() as {
      name: string;
      loyalty_points: number;
    };
    assert.equal(row.name, "Tariq Legacy");
    assert.equal(row.loyalty_points, 0);
  });
});

test("held bills, customer loyalty lifecycle, WhatsApp offline retry, and legacy restore work end-to-end", async () => {
  await withTempDataDir(async () => {
    const store = await import("@/db/store");

    // 1. Hold bill does NOT deduct stock
    const product = store.listProducts().find((p) => !p.isControlled && p.sellableStock >= 50);
    assert.ok(product, "Need an active non-controlled product with stock >= 50");
    const stockBeforeHold = product.sellableStock;

    const held = store.createHeldBill({
      label: "Counter Patient A",
      heldByUserId: "usr-owner-01",
      items: [
        {
          productId: product.id,
          brandName: product.brandName,
          unitLevel: "strip",
          qty: 2,
          unitPrice: product.stripPrice,
          itemDiscount: 0,
          stripSize: product.stripSize,
          boxSize: product.boxSize,
        },
      ],
    });
    const stockAfterHold = store.listProducts().find((p) => p.id === product.id)!.sellableStock;
    assert.equal(stockAfterHold, stockBeforeHold, "Hold must not deduct stock");
    assert.equal(store.listHeldBills().length, 1);

    // Resume removes held record and validates live FEFO
    const resumed = store.resumeHeldBill(held.id);
    assert.equal(resumed.validatedItems.length, 1);
    assert.equal(store.listHeldBills().length, 0);

    // 2. Customer loyalty accrual, void reversal, return reversal & walk-in exclusion
    const customer = store.createCustomerRecord({
      name: "Usman Tariq",
      phone: "+92 300-7778899",
      regularMedsNotes: "Sugar patient",
    });
    assert.equal(store.listCustomers("03007778899").some((c) => c.id === customer.id), true);

    store.updateSettingsRecord({ loyaltyPointsPer100Pkr: 2 });

    // Ensure open shift
    if (!store.getShiftsState().activeShift) {
      store.openShiftRecord({ userId: "usr-owner-01", openingCash: 1000 });
    }

    const sale1 = store.createSaleBill({
      cashierId: "usr-owner-01",
      cashierRole: "owner",
      customerId: customer.id,
      items: [{ productId: product.id, unitLevel: "box", qtySold: 1 }],
      billDiscount: 0,
      payments: [{ method: "cash", amount: product.boxPrice, tenderedAmount: product.boxPrice }],
      hasDiscountPinOverride: false,
    });
    const expectedPts = Math.floor(sale1.sale.netTotal / 100) * 2;
    assert.equal(sale1.loyaltyPointsEarned, expectedPts);
    assert.equal(store.getCustomerDetail(customer.id).customer.loyaltyPoints, expectedPts);

    // Void reverses points
    const voided = store.voidSaleBill({
      saleId: sale1.sale.id,
      reason: "Test void loyalty reversal",
      voidedByUserId: "usr-owner-01",
      approvedByUserId: "usr-owner-01",
    });
    assert.equal(voided.loyaltyPointsReversed, expectedPts);
    assert.equal(store.getCustomerDetail(customer.id).customer.loyaltyPoints, 0);

    // Second sale + partial return reverses proportionally
    const sale2 = store.createSaleBill({
      cashierId: "usr-owner-01",
      cashierRole: "owner",
      customerId: customer.id,
      items: [{ productId: product.id, unitLevel: "box", qtySold: 1 }],
      billDiscount: 0,
      payments: [{ method: "cash", amount: product.boxPrice, tenderedAmount: product.boxPrice }],
      hasDiscountPinOverride: false,
    });
    const halfQty = Math.max(1, Math.floor(sale2.sale.items[0].qtySmallestUnit / 2));
    const ret = store.createSaleReturn({
      originalSaleId: sale2.sale.id,
      items: [
        {
          saleItemId: sale2.sale.items[0].id,
          qtyReturnedSmallest: halfQty,
          condition: "sellable",
        },
      ],
      refundMethod: "cash",
      reason: "Partial return test",
      actorUserId: "usr-owner-01",
      actorRole: "owner",
    });
    assert.ok(ret.loyaltyPointsReversed > 0);
    assert.equal(
      store.getCustomerDetail(customer.id).customer.loyaltyPoints,
      Math.max(0, sale2.loyaltyPointsEarned - ret.loyaltyPointsReversed)
    );

    // Walk-in gets 0 loyalty points
    const walkInSale = store.createSaleBill({
      cashierId: "usr-owner-01",
      cashierRole: "owner",
      customerId: WALKIN_CUSTOMER_ID,
      items: [{ productId: product.id, unitLevel: "strip", qtySold: 1 }],
      billDiscount: 0,
      payments: [{ method: "cash", amount: product.stripPrice, tenderedAmount: product.stripPrice }],
      hasDiscountPinOverride: false,
    });
    assert.equal(walkInSale.loyaltyPointsEarned, 0);

    // 3. WhatsApp daily summary formatting & mocked offline/retry flow
    const summary = store.buildOwnerDailySummary();
    assert.ok(summary.netSales > 0);
    const text = formatOwnerDailySummaryWhatsAppText(summary);
    assert.ok(text.includes("Day-End Report"));
    assert.ok(text.includes("PKR"));

    store.updateSettingsRecord({
      whatsappEnabled: true,
      whatsappOwnerNumber: "+923001112233",
      whatsappReportTime: "00:00",
    });

    const prevToken = process.env.WHATSAPP_CLOUD_TOKEN;
    const prevPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    process.env.WHATSAPP_CLOUD_TOKEN = "test-token";
    process.env.WHATSAPP_PHONE_NUMBER_ID = "1234567890";

    try {
      const failFetch: typeof fetch = async () => {
        throw new Error("Offline simulated");
      };
      const firstRun = await store.ensureScheduledWhatsappDailyReport(failFetch);
      assert.equal(firstRun, "failed");
      const logsAfterFail = store.listWhatsappReportLogs(10);
      assert.equal(logsAfterFail.length, 1);
      assert.equal(logsAfterFail[0].status, "failed");

      // Immediate retry hits cooldown without spamming new rows
      const cooldownRun = await store.ensureScheduledWhatsappDailyReport(failFetch);
      assert.equal(cooldownRun, "cooldown");
      assert.equal(store.listWhatsappReportLogs(10).length, 1);

      // Manual send with mocked success updates log
      const okFetch: typeof fetch = async () =>
        new Response(JSON.stringify({ messages: [{ id: "wamid.test123" }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      const manualOk = await store.dispatchOwnerDailyWhatsappReport({
        recipientOverride: "+923001112233",
        fetchImpl: okFetch,
      });
      assert.equal(manualOk.ok, true);
      assert.equal(manualOk.log.providerMessageId, "wamid.test123");
    } finally {
      if (prevToken === undefined) delete process.env.WHATSAPP_CLOUD_TOKEN;
      else process.env.WHATSAPP_CLOUD_TOKEN = prevToken;
      if (prevPhoneId === undefined) delete process.env.WHATSAPP_PHONE_NUMBER_ID;
      else process.env.WHATSAPP_PHONE_NUMBER_ID = prevPhoneId;
    }

    // 4. Backward-compatible snapshot restore missing heldBills/whatsappReportLogs
    const snap = store.getFullStoreSnapshot() as unknown as Record<string, unknown>;
    delete snap.heldBills;
    delete snap.whatsappReportLogs;
    const restored = store.restoreFullStoreSnapshot(snap as unknown as typeof store extends { getFullStoreSnapshot: () => infer R } ? R : never);
    assert.ok(restored.users >= 4);
    assert.equal(store.listHeldBills().length, 0);
    assert.equal(store.listWhatsappReportLogs().length, 0);
  });
});
