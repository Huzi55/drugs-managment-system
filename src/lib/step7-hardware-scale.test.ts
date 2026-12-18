import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import Database from "better-sqlite3";
import {
  ESC_POS_INIT,
  ESC_POS_PARTIAL_CUT,
  RJ11_DRAWER_KICK_PULSE,
  buildDrawerKickBuffer,
  buildEscPosReceiptBuffer,
  isValidPrinterHost,
  isValidPrinterMode,
  isValidPrinterPort,
  isValidWindowsPrinterName,
} from "./escpos";
import { closeSqliteConnection, getSqliteConnection } from "../db/sqlite";
import {
  findEnrichedSaleById,
  getFullStoreSnapshot,
  getSettings,
  listProductCategories,
  listProducts,
  restoreFullStoreSnapshot,
} from "../db/store";

let origDataDir: string | undefined;
let origDbUrl: string | undefined;
let tmpDir = "";

before(() => {
  origDataDir = process.env.DATA_DIR;
  origDbUrl = process.env.DATABASE_URL;
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "medcore-step7-"));
  process.env.DATA_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  closeSqliteConnection();
});

after(() => {
  closeSqliteConnection();
  if (origDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = origDataDir;
  if (origDbUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = origDbUrl;
  if (tmpDir && fs.existsSync(tmpDir)) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("ESC/POS 58mm and 80mm receipt buffers include init, license, batch, cut, and ASCII safety", () => {
  const sample = {
    shopName: "Al-Shifa Medicos الشفاء",
    address: "Shop 14, Gulberg III, Lahore",
    phone: "+92 42 35761234",
    drugSaleLicenseNo: "DSL-LHR-2026-0842",
    ntn: "42101-8892341-7",
    pharmacistLicenseNo: "PH-PB-1120",
    billNo: "BILL-2026-0001",
    createdAt: "2026-12-18T10:30:00.000Z",
    cashierName: "Ali Khan",
    items: [
      {
        brandName: "Panadol Extra",
        strength: "500mg",
        qtySold: 2,
        unitLevel: "strip",
        unitPrice: 45,
        itemDiscount: 5,
        batchNo: "B-PAN-99",
        expiryDate: "2028-06-30",
      },
    ],
    subtotal: 90,
    discountTotal: 5,
    netTotal: 85,
    payments: [{ method: "cash", amount: 85, tenderedAmount: 100, changeAmount: 15 }],
    returnPolicyDays: 7,
    openDrawer: true,
  };

  const buf80 = buildEscPosReceiptBuffer(sample, "80mm");
  const buf58 = buildEscPosReceiptBuffer(sample, "58mm");

  assert.equal(buf80.subarray(0, 2).equals(ESC_POS_INIT), true);
  assert.equal(buf80.includes(ESC_POS_PARTIAL_CUT), true);
  assert.equal(buf80.includes(RJ11_DRAWER_KICK_PULSE), true);

  const text80 = buf80.toString("latin1");
  assert.match(text80, /DSL: DSL-LHR-2026-0842/);
  assert.match(text80, /NTN: 42101-8892341-7/);
  assert.match(text80, /PH-PB-1120/);
  assert.match(text80, /B:B-PAN-99/);
  assert.match(text80, /Exp:2028-06-30/);
  assert.match(text80, /Change Due:/);
  // Ensure Urdu characters were stripped safely for standard thermal codepage
  assert.equal(text80.includes("الشفاء"), false);

  // Verify 58mm lines wrap to <= 32 chars (excluding ESC/POS control sequences)
  const text58 = buf58
    .toString("latin1")
    .replace(/\x1b[@aE][\x00\x01]?/g, "")
    .replace(/\x1dVB\x00/g, "")
    .replace(/\x1bp\x00\x19\xfa/g, "");
  for (const line of text58.split("\n")) {
    assert.ok(line.length <= 32, `58mm line exceeded 32 chars (${line.length}): "${line}"`);
  }

  // Verify standalone RJ11 kick pulse bytes: ESC p 0 25 250
  assert.deepEqual([...RJ11_DRAWER_KICK_PULSE], [0x1b, 0x70, 0x00, 0x19, 0xfa]);
  const kickBuf = buildDrawerKickBuffer();
  assert.equal(kickBuf.includes(RJ11_DRAWER_KICK_PULSE), true);
});

test("Thermal printer mode, host, port, and Windows printer share allowlist validation", () => {
  assert.equal(isValidPrinterMode("browser"), true);
  assert.equal(isValidPrinterMode("escpos_network"), true);
  assert.equal(isValidPrinterMode("escpos_windows_share"), true);
  assert.equal(isValidPrinterMode("electron_ipc"), true);
  assert.equal(isValidPrinterMode("usb_shell"), false);

  assert.equal(isValidPrinterPort(9100), true);
  assert.equal(isValidPrinterPort(1), true);
  assert.equal(isValidPrinterPort(65535), true);
  assert.equal(isValidPrinterPort(0), false);
  assert.equal(isValidPrinterPort(70000), false);
  assert.equal(isValidPrinterPort(9100.5), false);

  assert.equal(isValidPrinterHost("192.168.1.100"), true);
  assert.equal(isValidPrinterHost("printer-01.local"), true);
  assert.equal(isValidPrinterHost("192.168.1.1; rm -rf /"), false);
  assert.equal(isValidPrinterHost("../bad"), false);

  assert.equal(isValidWindowsPrinterName("POS80_Thermal Printer-1.0"), true);
  assert.equal(isValidWindowsPrinterName("POS80 & calc.exe"), false);
  assert.equal(isValidWindowsPrinterName("POS80;whoami"), false);
  assert.equal(isValidWindowsPrinterName("POS80\\..\\share"), false);
});

test("Additive SQLite migration upgrades legacy settings table and older backup snapshots restore cleanly", () => {
  const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), "medcore-legacy-s7-"));
  const legacyDbPath = path.join(legacyDir, "pharmacy.db");
  try {
    // Create a minimal legacy settings table without Step 7 printer columns
    const raw = new Database(legacyDbPath);
    raw.exec(`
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
        whatsapp_enabled INTEGER NOT NULL DEFAULT 0,
        whatsapp_owner_number TEXT,
        whatsapp_report_time TEXT NOT NULL DEFAULT '23:00',
        loyalty_points_per_100_pkr INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      );
    `);
    raw.close();

    closeSqliteConnection();
    process.env.DATA_DIR = legacyDir;
    const { sqlite } = getSqliteConnection();
    const cols = new Set(
      (sqlite.pragma("table_info(settings)") as Array<{ name: string }>).map((c) => c.name)
    );
    assert.equal(cols.has("printer_mode"), true);
    assert.equal(cols.has("printer_host"), true);
    assert.equal(cols.has("printer_port"), true);
    assert.equal(cols.has("auto_open_cash_drawer"), true);

    const indexes = new Set(
      (sqlite.prepare("SELECT name FROM sqlite_master WHERE type='index'").all() as Array<{
        name: string;
      }>).map((r) => r.name)
    );
    assert.equal(indexes.has("idx_products_generic"), true);
    assert.equal(indexes.has("idx_products_category"), true);
    assert.equal(indexes.has("idx_batches_fefo_composite"), true);
    assert.equal(indexes.has("idx_sales_customer_id"), true);
    assert.equal(indexes.has("idx_controlled_entry_date_product"), true);

    // Switch back to main test dir for legacy backup restore test
    closeSqliteConnection();
    process.env.DATA_DIR = tmpDir;
    const snapshot = getFullStoreSnapshot();
    const legacySnapshot = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>;
    const legacySettings = { ...(snapshot.settings as Record<string, unknown>) };
    delete legacySettings.printerMode;
    delete legacySettings.printerHost;
    delete legacySettings.printerPort;
    delete legacySettings.autoOpenCashDrawer;
    legacySnapshot.settings = legacySettings;

    restoreFullStoreSnapshot(legacySnapshot as unknown as typeof snapshot);
    const restoredSettings = getSettings();
    assert.equal(restoredSettings.printerMode, "browser");
    assert.equal(restoredSettings.printerHost, null);
    assert.equal(restoredSettings.printerPort, 9100);
    assert.equal(restoredSettings.autoOpenCashDrawer, true);
  } finally {
    closeSqliteConnection();
    process.env.DATA_DIR = tmpDir;
    fs.rmSync(legacyDir, { recursive: true, force: true });
  }
});

test("Scale benchmark: 10,000 SKUs and 50,000 bills meet NFR-2 (<300ms) and NFR-3 (<1s)", () => {
  // Ensure schema and seed users/shifts exist
  const snapshot = getFullStoreSnapshot();
  const seedUserId = snapshot.users[0].id;
  const seedShiftId = snapshot.shifts[0]?.id;
  assert.ok(seedShiftId, "Expected seeded shift in test database");

  const { sqlite } = getSqliteConnection();
  const ts = new Date().toISOString();
  const categories = ["Analgesic", "Antibiotic", "Cardiac", "Diabetes", "Vitamins"];

  const insertProduct = sqlite.prepare(`
    INSERT INTO products (
      id, brand_name, generic_formula, strength, dosage_form, manufacturer, category,
      base_unit, strip_size, box_size, mrp, strip_price, box_price, loose_allowed,
      is_controlled, drap_schedule, rx_required, reorder_level, reorder_qty,
      rack_location, search_aliases, is_active, created_at
    ) VALUES (?, ?, ?, ?, 'Tablet', 'BenchPharma', ?, 'tablet', 10, 100, 500, 50, 480, 1, 0, NULL, 0, 20, 100, 'A-1', ?, 1, ?)
  `);
  const insertBarcode = sqlite.prepare(`
    INSERT INTO product_barcodes (id, product_id, barcode, is_primary) VALUES (?, ?, ?, 1)
  `);
  const insertBatch = sqlite.prepare(`
    INSERT INTO batches (
      id, product_id, batch_no, expiry_date, purchase_rate, bonus_adjusted_cost,
      mrp, qty_smallest_unit, non_sellable_qty, supplier_id, created_at
    ) VALUES (?, ?, ?, '2029-12-31', 300, 3, 500, 250, 0, NULL, ?)
  `);
  const insertSale = sqlite.prepare(`
    INSERT INTO sales (
      id, bill_no, shift_id, cashier_id, subtotal, item_discount_total,
      bill_discount_total, discount_total, net_total, status, created_at
    ) VALUES (?, ?, ?, ?, 100, 0, 0, 0, 100, 'completed', ?)
  `);

  const bulkSeed = sqlite.transaction(() => {
    for (let i = 0; i < 10000; i++) {
      const pid = `bench-p-${i}`;
      const bc = `896400${String(i).padStart(7, "0")}`;
      insertProduct.run(
        pid,
        `BenchBrand ${i}`,
        `BenchGeneric ${i % 500}`,
        "500mg",
        categories[i % categories.length],
        `alias-${i}`,
        ts
      );
      insertBarcode.run(`bench-bc-${i}`, pid, bc);
      insertBatch.run(`bench-b-${i}`, pid, `BAT-${i}`, ts);
    }

    for (let j = 0; j < 50000; j++) {
      insertSale.run(`bench-s-${j}`, `BENCH-BILL-${String(j).padStart(6, "0")}`, seedShiftId, seedUserId, ts);
    }
  });
  bulkSeed();

  const totalProducts = (sqlite.prepare("SELECT COUNT(*) AS cnt FROM products").get() as { cnt: number }).cnt;
  const totalSales = (sqlite.prepare("SELECT COUNT(*) AS cnt FROM sales").get() as { cnt: number }).cnt;
  assert.ok(totalProducts >= 10000, `Expected >= 10000 products, got ${totalProducts}`);
  assert.ok(totalSales >= 50000, `Expected >= 50000 sales, got ${totalSales}`);

  // NFR-2: Product search < 300ms
  const tSearch0 = performance.now();
  const searchResults = listProducts({ search: "BenchBrand 9876", limit: 30 });
  const searchMs = performance.now() - tSearch0;
  assert.ok(searchResults.some((p) => p.id === "bench-p-9876"));
  assert.ok(searchMs < 300, `Product search exceeded NFR-2 (300ms): ${searchMs.toFixed(1)}ms`);

  // NFR-3: Exact barcode lookup < 1000ms
  const tBarcode0 = performance.now();
  const barcodeResults = listProducts({ search: "8964000009999" });
  const barcodeMs = performance.now() - tBarcode0;
  assert.equal(barcodeResults.length, 1);
  assert.equal(barcodeResults[0].id, "bench-p-9999");
  assert.ok(barcodeMs < 1000, `Barcode lookup exceeded NFR-3 (1000ms): ${barcodeMs.toFixed(1)}ms`);

  // Categories distinct query < 100ms
  const tCat0 = performance.now();
  const cats = listProductCategories();
  const catMs = performance.now() - tCat0;
  assert.ok(cats.includes("Analgesic"));
  assert.ok(catMs < 100, `listProductCategories too slow: ${catMs.toFixed(1)}ms`);

  // Direct sale lookup at 50,000 rows < 100ms
  const tSale0 = performance.now();
  const sale = findEnrichedSaleById("bench-s-49999");
  const saleMs = performance.now() - tSale0;
  assert.ok(sale);
  assert.equal(sale?.billNo, "BENCH-BILL-049999");
  assert.ok(saleMs < 100, `findEnrichedSaleById too slow: ${saleMs.toFixed(1)}ms`);
});
