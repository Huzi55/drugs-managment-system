import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "@/db/schema";
import { getDataDir } from "@/lib/runtime-secrets";

export type DrizzleSqliteDb = BetterSQLite3Database<typeof schema>;
export type SqliteTx = Parameters<Parameters<DrizzleSqliteDb["transaction"]>[0]>[0];
export type SqliteExecutor = DrizzleSqliteDb | SqliteTx;

export interface SqliteConnectionState {
  dbPath: string;
  sqlite: Database.Database;
  db: DrizzleSqliteDb;
}

const globalForSqlite = globalThis as unknown as {
  __medcoreSqliteConn?: SqliteConnectionState | null;
  __medcoreInitializedDbPaths?: Set<string>;
};

export function resolveSqliteDbPath(): string {
  const envUrl = process.env.DATABASE_URL?.trim();
  if (envUrl) {
    if (envUrl === ":memory:") return envUrl;
    const stripped = envUrl.startsWith("file:") ? envUrl.slice(5) : envUrl;
    return path.resolve(process.cwd(), stripped);
  }
  return path.resolve(getDataDir(), "pharmacy.db");
}

function getInitializedSet(): Set<string> {
  if (!globalForSqlite.__medcoreInitializedDbPaths) {
    globalForSqlite.__medcoreInitializedDbPaths = new Set();
  }
  return globalForSqlite.__medcoreInitializedDbPaths;
}

export function isDbPathInitialized(dbPath: string): boolean {
  return getInitializedSet().has(dbPath);
}

export function markDbPathInitialized(dbPath: string): void {
  getInitializedSet().add(dbPath);
}

export function unmarkDbPathInitialized(dbPath: string): void {
  getInitializedSet().delete(dbPath);
}

const DDL_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  pharmacist_license_no TEXT,
  pin_hash TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
  id TEXT PRIMARY KEY NOT NULL,
  role TEXT NOT NULL,
  permission_key TEXT NOT NULL,
  allowed INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_role_permissions_role_key ON role_permissions(role, permission_key);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  override_by_user_id TEXT,
  override_by_name TEXT,
  reason TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);

CREATE TABLE IF NOT EXISTS settings (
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
  printer_mode TEXT NOT NULL DEFAULT 'browser',
  printer_host TEXT,
  printer_port INTEGER NOT NULL DEFAULT 9100,
  auto_open_cash_drawer INTEGER NOT NULL DEFAULT 1,
  fbr_pos_id TEXT,
  fbr_gst_rate_pct REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY NOT NULL,
  brand_name TEXT NOT NULL,
  generic_formula TEXT NOT NULL,
  strength TEXT NOT NULL,
  dosage_form TEXT NOT NULL,
  manufacturer TEXT NOT NULL,
  category TEXT NOT NULL,
  base_unit TEXT NOT NULL DEFAULT 'tablet',
  strip_size INTEGER NOT NULL DEFAULT 10,
  box_size INTEGER NOT NULL DEFAULT 100,
  mrp REAL NOT NULL DEFAULT 0,
  strip_price REAL NOT NULL DEFAULT 0,
  box_price REAL NOT NULL DEFAULT 0,
  loose_allowed INTEGER NOT NULL DEFAULT 1,
  is_controlled INTEGER NOT NULL DEFAULT 0,
  drap_schedule TEXT,
  rx_required INTEGER NOT NULL DEFAULT 0,
  reorder_level INTEGER NOT NULL DEFAULT 20,
  reorder_qty INTEGER NOT NULL DEFAULT 100,
  rack_location TEXT,
  search_aliases TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_products_active ON products(is_active);
CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand_name);
CREATE INDEX IF NOT EXISTS idx_products_generic ON products(generic_formula);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);

CREATE TABLE IF NOT EXISTS product_barcodes (
  id TEXT PRIMARY KEY NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id),
  barcode TEXT NOT NULL UNIQUE,
  is_primary INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_product_barcodes_product_id ON product_barcodes(product_id);

CREATE TABLE IF NOT EXISTS price_history (
  id TEXT PRIMARY KEY NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id),
  old_mrp REAL NOT NULL,
  new_mrp REAL NOT NULL,
  old_selling_price REAL NOT NULL,
  new_selling_price REAL NOT NULL,
  changed_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_price_history_product_id ON price_history(product_id);

CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT,
  credit_days INTEGER NOT NULL DEFAULT 15,
  expiry_return_days INTEGER NOT NULL DEFAULT 30,
  opening_balance REAL NOT NULL DEFAULT 0,
  current_balance REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id),
  batch_no TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  purchase_rate REAL NOT NULL,
  bonus_adjusted_cost REAL NOT NULL,
  mrp REAL NOT NULL,
  qty_smallest_unit INTEGER NOT NULL DEFAULT 0,
  non_sellable_qty INTEGER NOT NULL DEFAULT 0,
  supplier_id TEXT REFERENCES suppliers(id),
  expiry_plan_action TEXT,
  expiry_plan_updated_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_batches_product_id ON batches(product_id);
CREATE INDEX IF NOT EXISTS idx_batches_expiry_date ON batches(expiry_date);
CREATE INDEX IF NOT EXISTS idx_batches_supplier_id ON batches(supplier_id);
CREATE INDEX IF NOT EXISTS idx_batches_fefo_composite ON batches(product_id, expiry_date, qty_smallest_unit);

CREATE TABLE IF NOT EXISTS purchases (
  id TEXT PRIMARY KEY NOT NULL,
  grn_no TEXT NOT NULL UNIQUE,
  supplier_id TEXT NOT NULL REFERENCES suppliers(id),
  invoice_no TEXT NOT NULL,
  invoice_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  subtotal REAL NOT NULL,
  trade_discount REAL NOT NULL DEFAULT 0,
  sales_tax REAL NOT NULL DEFAULT 0,
  advance_tax REAL NOT NULL DEFAULT 0,
  net_total REAL NOT NULL,
  paid_amount REAL NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  status TEXT NOT NULL DEFAULT 'received',
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_purchases_supplier_id ON purchases(supplier_id);

CREATE TABLE IF NOT EXISTS purchase_items (
  id TEXT PRIMARY KEY NOT NULL,
  purchase_id TEXT NOT NULL REFERENCES purchases(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  batch_no TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  unit_level TEXT NOT NULL DEFAULT 'box',
  paid_qty INTEGER NOT NULL,
  bonus_qty INTEGER NOT NULL DEFAULT 0,
  paid_qty_smallest INTEGER NOT NULL DEFAULT 0,
  bonus_qty_smallest INTEGER NOT NULL DEFAULT 0,
  rate REAL NOT NULL,
  trade_discount_pct REAL NOT NULL DEFAULT 0,
  bonus_adjusted_cost REAL NOT NULL,
  mrp REAL NOT NULL,
  mrp_changed_flag INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase_id ON purchase_items(purchase_id);

CREATE TABLE IF NOT EXISTS purchase_returns (
  id TEXT PRIMARY KEY NOT NULL,
  supplier_id TEXT NOT NULL REFERENCES suppliers(id),
  purchase_id TEXT REFERENCES purchases(id),
  batch_id TEXT NOT NULL REFERENCES batches(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  reason TEXT NOT NULL,
  return_source TEXT NOT NULL,
  qty_smallest_unit INTEGER NOT NULL,
  credit_amount REAL NOT NULL,
  notes TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS supplier_ledger (
  id TEXT PRIMARY KEY NOT NULL,
  supplier_id TEXT NOT NULL REFERENCES suppliers(id),
  entry_date TEXT NOT NULL,
  entry_type TEXT NOT NULL,
  ref_id TEXT,
  reference_no TEXT,
  debit REAL NOT NULL DEFAULT 0,
  credit REAL NOT NULL DEFAULT 0,
  payment_method TEXT,
  notes TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_supplier_ledger_supplier_id ON supplier_ledger(supplier_id);

CREATE TABLE IF NOT EXISTS shifts (
  id TEXT PRIMARY KEY NOT NULL,
  opened_by_user_id TEXT NOT NULL REFERENCES users(id),
  opened_at TEXT NOT NULL,
  opening_cash REAL NOT NULL DEFAULT 0,
  closed_by_user_id TEXT REFERENCES users(id),
  closed_at TEXT,
  expected_cash REAL,
  counted_cash REAL,
  cash_difference REAL,
  status TEXT NOT NULL DEFAULT 'open'
);
CREATE INDEX IF NOT EXISTS idx_shifts_status ON shifts(status);

CREATE TABLE IF NOT EXISTS cash_movements (
  id TEXT PRIMARY KEY NOT NULL,
  shift_id TEXT NOT NULL REFERENCES shifts(id),
  type TEXT NOT NULL,
  amount REAL NOT NULL,
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cash_movements_shift_id ON cash_movements(shift_id);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  credit_limit REAL NOT NULL DEFAULT 0,
  credit_balance REAL NOT NULL DEFAULT 0,
  loyalty_points INTEGER NOT NULL DEFAULT 0,
  regular_meds_notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY NOT NULL,
  bill_no TEXT NOT NULL UNIQUE,
  shift_id TEXT NOT NULL REFERENCES shifts(id),
  cashier_id TEXT NOT NULL REFERENCES users(id),
  subtotal REAL NOT NULL,
  item_discount_total REAL NOT NULL DEFAULT 0,
  bill_discount_total REAL NOT NULL DEFAULT 0,
  discount_total REAL NOT NULL DEFAULT 0,
  net_total REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed',
  void_reason TEXT,
  voided_by TEXT REFERENCES users(id),
  void_approved_by TEXT REFERENCES users(id),
  patient_name TEXT,
  patient_cnic_or_phone TEXT,
  doctor_name TEXT,
  prescription_ref TEXT,
  customer_id TEXT REFERENCES customers(id),
  fbr_invoice_no TEXT,
  fbr_qr TEXT,
  gst_amount REAL NOT NULL DEFAULT 0,
  is_credit INTEGER NOT NULL DEFAULT 0,
  prescription_image_url TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sales_shift_id ON sales(shift_id);
CREATE INDEX IF NOT EXISTS idx_sales_created_at ON sales(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_customer_id ON sales(customer_id);

CREATE TABLE IF NOT EXISTS sale_items (
  id TEXT PRIMARY KEY NOT NULL,
  sale_id TEXT NOT NULL REFERENCES sales(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  batch_id TEXT NOT NULL REFERENCES batches(id),
  unit_level TEXT NOT NULL,
  qty_sold REAL NOT NULL,
  qty_smallest_unit INTEGER NOT NULL,
  unit_price REAL NOT NULL,
  item_discount REAL NOT NULL DEFAULT 0,
  cost_snapshot REAL NOT NULL,
  returned_smallest_qty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_product_id ON sale_items(product_id);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY NOT NULL,
  sale_id TEXT NOT NULL REFERENCES sales(id),
  method TEXT NOT NULL,
  amount REAL NOT NULL,
  tendered_amount REAL NOT NULL DEFAULT 0,
  change_amount REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_payments_sale_id ON payments(sale_id);

CREATE TABLE IF NOT EXISTS sale_returns (
  id TEXT PRIMARY KEY NOT NULL,
  original_sale_id TEXT NOT NULL REFERENCES sales(id),
  shift_id TEXT REFERENCES shifts(id),
  refund_method TEXT NOT NULL,
  refund_amount REAL NOT NULL,
  approved_by_user_id TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sale_returns_sale_id ON sale_returns(original_sale_id);

CREATE TABLE IF NOT EXISTS sale_return_items (
  id TEXT PRIMARY KEY NOT NULL,
  sale_return_id TEXT NOT NULL REFERENCES sale_returns(id),
  sale_item_id TEXT NOT NULL REFERENCES sale_items(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  batch_id TEXT NOT NULL REFERENCES batches(id),
  qty_returned_smallest INTEGER NOT NULL,
  condition TEXT NOT NULL,
  refund_amount REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS controlled_drug_register (
  id TEXT PRIMARY KEY NOT NULL,
  entry_date TEXT NOT NULL,
  entry_type TEXT NOT NULL,
  ref_no TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id),
  batch_no TEXT NOT NULL,
  patient_name TEXT,
  patient_cnic_or_phone TEXT,
  doctor_name TEXT,
  prescription_ref TEXT,
  pharmacist_license_no TEXT,
  opening_qty INTEGER NOT NULL,
  in_qty INTEGER NOT NULL DEFAULT 0,
  out_qty INTEGER NOT NULL DEFAULT 0,
  closing_qty INTEGER NOT NULL,
  parent_entry_id TEXT REFERENCES controlled_drug_register(id),
  correction_reason TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_controlled_product_id ON controlled_drug_register(product_id);
CREATE INDEX IF NOT EXISTS idx_controlled_created_at ON controlled_drug_register(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_controlled_entry_date_product ON controlled_drug_register(entry_date, product_id);

CREATE TABLE IF NOT EXISTS backups (
  id TEXT PRIMARY KEY NOT NULL,
  backup_type TEXT NOT NULL,
  file_name TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  checksum TEXT NOT NULL,
  encrypted INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'success',
  error_message TEXT,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_backups_created_at ON backups(created_at DESC);

CREATE TABLE IF NOT EXISTS stocktakes (
  id TEXT PRIMARY KEY NOT NULL,
  session_no TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'draft',
  created_by TEXT NOT NULL REFERENCES users(id),
  approved_by TEXT REFERENCES users(id),
  override_by_user_id TEXT REFERENCES users(id),
  notes TEXT,
  created_at TEXT NOT NULL,
  approved_at TEXT
);

CREATE TABLE IF NOT EXISTS stocktake_items (
  id TEXT PRIMARY KEY NOT NULL,
  stocktake_id TEXT NOT NULL REFERENCES stocktakes(id),
  batch_id TEXT NOT NULL REFERENCES batches(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  system_qty INTEGER NOT NULL,
  counted_qty INTEGER NOT NULL,
  variance_qty INTEGER NOT NULL,
  reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_stocktake_items_stocktake_id ON stocktake_items(stocktake_id);

CREATE TABLE IF NOT EXISTS expiry_return_claims (
  id TEXT PRIMARY KEY NOT NULL,
  supplier_id TEXT NOT NULL REFERENCES suppliers(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  batch_id TEXT NOT NULL REFERENCES batches(id),
  batch_no TEXT NOT NULL,
  qty_returned INTEGER NOT NULL,
  cost_value REAL NOT NULL,
  sent_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_credit',
  credit_note_no TEXT,
  credit_amount_received REAL NOT NULL DEFAULT 0,
  purchase_return_id TEXT,
  ledger_credited INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id TEXT PRIMARY KEY NOT NULL,
  po_no TEXT NOT NULL UNIQUE,
  supplier_id TEXT NOT NULL REFERENCES suppliers(id),
  status TEXT NOT NULL DEFAULT 'draft',
  generated_from_smart_reorder INTEGER NOT NULL DEFAULT 0,
  expected_total REAL NOT NULL DEFAULT 0,
  notes TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  sent_at TEXT,
  received_grn_id TEXT
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id TEXT PRIMARY KEY NOT NULL,
  purchase_order_id TEXT NOT NULL REFERENCES purchase_orders(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  ordered_qty_packs INTEGER NOT NULL,
  unit_level TEXT NOT NULL DEFAULT 'box',
  ordered_qty_smallest INTEGER NOT NULL DEFAULT 0,
  estimated_rate REAL NOT NULL DEFAULT 0,
  avg_daily_sale_snapshot REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_po_items_po_id ON purchase_order_items(purchase_order_id);

CREATE TABLE IF NOT EXISTS held_bills (
  id TEXT PRIMARY KEY NOT NULL,
  hold_no TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  customer_id TEXT REFERENCES customers(id),
  cart_json TEXT NOT NULL,
  bill_discount REAL NOT NULL DEFAULT 0,
  patient_name TEXT,
  patient_cnic_or_phone TEXT,
  doctor_name TEXT,
  prescription_ref TEXT,
  held_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_held_bills_created_at ON held_bills(created_at DESC);

CREATE TABLE IF NOT EXISTS whatsapp_report_logs (
  id TEXT PRIMARY KEY NOT NULL,
  report_date TEXT NOT NULL,
  recipient_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  payload_summary TEXT NOT NULL,
  provider_message_id TEXT,
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  sent_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_report_date ON whatsapp_report_logs(report_date DESC);
CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_created_at ON whatsapp_report_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS customer_credit_ledger (
  id TEXT PRIMARY KEY NOT NULL,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  entry_date TEXT NOT NULL,
  entry_type TEXT NOT NULL,
  ref_id TEXT,
  debit REAL NOT NULL DEFAULT 0,
  credit REAL NOT NULL DEFAULT 0,
  payment_method TEXT,
  shift_id TEXT REFERENCES shifts(id),
  notes TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_customer_credit_customer_id ON customer_credit_ledger(customer_id);
CREATE INDEX IF NOT EXISTS idx_customer_credit_shift_id ON customer_credit_ledger(shift_id);
CREATE INDEX IF NOT EXISTS idx_customer_credit_created_at ON customer_credit_ledger(created_at DESC);
`;

function ensureAdditiveColumns(sqlite: Database.Database): void {
  const settingsCols = new Set(
    (sqlite.pragma("table_info(settings)") as Array<{ name: string }>).map((c) => c.name)
  );
  const settingsMigrations: Array<{ col: string; sql: string }> = [
    {
      col: "whatsapp_enabled",
      sql: "ALTER TABLE settings ADD COLUMN whatsapp_enabled INTEGER NOT NULL DEFAULT 0",
    },
    {
      col: "whatsapp_owner_number",
      sql: "ALTER TABLE settings ADD COLUMN whatsapp_owner_number TEXT",
    },
    {
      col: "whatsapp_report_time",
      sql: "ALTER TABLE settings ADD COLUMN whatsapp_report_time TEXT NOT NULL DEFAULT '23:00'",
    },
    {
      col: "loyalty_points_per_100_pkr",
      sql: "ALTER TABLE settings ADD COLUMN loyalty_points_per_100_pkr INTEGER NOT NULL DEFAULT 1",
    },
    {
      col: "printer_mode",
      sql: "ALTER TABLE settings ADD COLUMN printer_mode TEXT NOT NULL DEFAULT 'browser'",
    },
    {
      col: "printer_host",
      sql: "ALTER TABLE settings ADD COLUMN printer_host TEXT",
    },
    {
      col: "printer_port",
      sql: "ALTER TABLE settings ADD COLUMN printer_port INTEGER NOT NULL DEFAULT 9100",
    },
    {
      col: "auto_open_cash_drawer",
      sql: "ALTER TABLE settings ADD COLUMN auto_open_cash_drawer INTEGER NOT NULL DEFAULT 1",
    },
    {
      col: "fbr_pos_id",
      sql: "ALTER TABLE settings ADD COLUMN fbr_pos_id TEXT",
    },
    {
      col: "fbr_gst_rate_pct",
      sql: "ALTER TABLE settings ADD COLUMN fbr_gst_rate_pct REAL NOT NULL DEFAULT 0",
    },
  ];
  for (const m of settingsMigrations) {
    if (!settingsCols.has(m.col)) {
      sqlite.exec(m.sql);
    }
  }

  const customerCols = new Set(
    (sqlite.pragma("table_info(customers)") as Array<{ name: string }>).map((c) => c.name)
  );
  const customerMigrations: Array<{ col: string; sql: string }> = [
    {
      col: "loyalty_points",
      sql: "ALTER TABLE customers ADD COLUMN loyalty_points INTEGER NOT NULL DEFAULT 0",
    },
    {
      col: "regular_meds_notes",
      sql: "ALTER TABLE customers ADD COLUMN regular_meds_notes TEXT",
    },
    {
      col: "updated_at",
      sql: "ALTER TABLE customers ADD COLUMN updated_at TEXT",
    },
  ];
  for (const m of customerMigrations) {
    if (!customerCols.has(m.col)) {
      sqlite.exec(m.sql);
    }
  }
}

function ensureSchemaCreated(sqlite: Database.Database): void {
  sqlite.exec(DDL_SQL);
  ensureAdditiveColumns(sqlite);
}

export function closeSqliteConnection(): void {
  const existing = globalForSqlite.__medcoreSqliteConn;
  if (existing) {
    try {
      existing.sqlite.pragma("wal_checkpoint(TRUNCATE)");
    } catch {
      // Ignore checkpoint errors on close
    }
    try {
      existing.sqlite.close();
    } catch {
      // Ignore already-closed handle
    }
    unmarkDbPathInitialized(existing.dbPath);
    globalForSqlite.__medcoreSqliteConn = null;
  }
}

export function getSqliteConnection(): SqliteConnectionState {
  const targetDbPath = resolveSqliteDbPath();
  const existing = globalForSqlite.__medcoreSqliteConn;
  if (existing && existing.dbPath === targetDbPath && existing.sqlite.open) {
    return existing;
  }

  if (existing) {
    closeSqliteConnection();
  }

  if (targetDbPath !== ":memory:") {
    const parentDir = path.dirname(targetDbPath);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }
  }

  const sqlite = new Database(targetDbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("synchronous = NORMAL");

  ensureSchemaCreated(sqlite);

  const db = drizzle(sqlite, { schema });
  const conn: SqliteConnectionState = {
    dbPath: targetDbPath,
    sqlite,
    db,
  };
  globalForSqlite.__medcoreSqliteConn = conn;
  return conn;
}
