import fs from "fs";
import path from "path";
import type Database from "better-sqlite3";
import { desc, eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import type { UserRole } from "@/db/schema";
import {
  getSqliteConnection,
  isDbPathInitialized,
  markDbPathInitialized,
  type DrizzleSqliteDb,
  type SqliteConnectionState,
  type SqliteExecutor,
  type SqliteTx,
} from "@/db/sqlite";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSION_KEYS } from "@/lib/permissions";
import { getDataDir, isWithinDataDir } from "@/lib/runtime-secrets";
import type { StoreState } from "@/db/store";

const INSERT_CHUNK_SIZE = 25;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function insertChunked(tx: SqliteTx, table: any, rows: any[]): void {
  if (!Array.isArray(rows) || rows.length === 0) return;
  for (let i = 0; i < rows.length; i += INSERT_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + INSERT_CHUNK_SIZE);
    tx.insert(table).values(chunk).run();
  }
}

export function readFullStoreStateFromTx(executor: SqliteExecutor): StoreState {
  const users = executor.select().from(schema.users).all();
  const rolePermissions = executor.select().from(schema.rolePermissions).all();
  const settingsRow = executor.select().from(schema.settings).limit(1).get();
  if (!settingsRow) {
    throw new Error("SETTINGS_NOT_INITIALIZED");
  }
  const auditLogs = executor
    .select()
    .from(schema.auditLogs)
    .orderBy(desc(schema.auditLogs.createdAt))
    .all();
  const suppliers = executor.select().from(schema.suppliers).all();
  const products = executor.select().from(schema.products).all();
  const productBarcodes = executor.select().from(schema.productBarcodes).all();
  const batches = executor.select().from(schema.batches).all();
  const priceHistory = executor
    .select()
    .from(schema.priceHistory)
    .orderBy(desc(schema.priceHistory.createdAt))
    .all();
  const purchases = executor.select().from(schema.purchases).all();
  const purchaseItems = executor.select().from(schema.purchaseItems).all();
  const purchaseReturns = executor.select().from(schema.purchaseReturns).all();
  const supplierLedger = executor.select().from(schema.supplierLedger).all();
  const controlledDrugRegister = executor.select().from(schema.controlledDrugRegister).all();
  const shifts = executor.select().from(schema.shifts).all();
  const cashMovements = executor.select().from(schema.cashMovements).all();
  const customers = executor.select().from(schema.customers).all();
  const sales = executor.select().from(schema.sales).all();
  const saleItems = executor.select().from(schema.saleItems).all();
  const payments = executor.select().from(schema.payments).all();
  const saleReturns = executor.select().from(schema.saleReturns).all();
  const saleReturnItems = executor.select().from(schema.saleReturnItems).all();
  const backups = executor
    .select()
    .from(schema.backups)
    .orderBy(desc(schema.backups.createdAt))
    .all();
  const stocktakes = executor.select().from(schema.stocktakes).all();
  const stocktakeItems = executor.select().from(schema.stocktakeItems).all();
  const expiryReturnClaims = executor.select().from(schema.expiryReturnClaims).all();
  const purchaseOrders = executor.select().from(schema.purchaseOrders).all();
  const purchaseOrderItems = executor.select().from(schema.purchaseOrderItems).all();
  const heldBills = executor
    .select()
    .from(schema.heldBills)
    .orderBy(desc(schema.heldBills.createdAt))
    .all();
  const whatsappReportLogs = executor
    .select()
    .from(schema.whatsappReportLogs)
    .orderBy(desc(schema.whatsappReportLogs.createdAt))
    .all();
  const customerCreditLedger = executor
    .select()
    .from(schema.customerCreditLedger)
    .orderBy(desc(schema.customerCreditLedger.createdAt))
    .all();

  return {
    users,
    rolePermissions,
    settings: settingsRow,
    auditLogs,
    suppliers,
    products,
    productBarcodes,
    batches,
    priceHistory,
    purchases,
    purchaseItems,
    purchaseReturns,
    supplierLedger,
    controlledDrugRegister,
    shifts,
    cashMovements,
    customers,
    sales,
    saleItems,
    payments,
    saleReturns,
    saleReturnItems,
    backups,
    stocktakes,
    stocktakeItems,
    expiryReturnClaims,
    purchaseOrders,
    purchaseOrderItems,
    heldBills,
    whatsappReportLogs,
    customerCreditLedger,
  };
}

function orderControlledEntriesParentsFirst(
  rows: StoreState["controlledDrugRegister"]
): StoreState["controlledDrugRegister"] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const visited = new Set<string>();
  const ordered: StoreState["controlledDrugRegister"] = [];

  const visit = (row: StoreState["controlledDrugRegister"][number], stack: Set<string>) => {
    if (visited.has(row.id)) return;
    if (stack.has(row.id)) return;
    stack.add(row.id);

    let parentId = row.parentEntryId;
    if (parentId && (!byId.has(parentId) || stack.has(parentId))) {
      parentId = null;
    } else if (parentId) {
      visit(byId.get(parentId)!, stack);
    }

    stack.delete(row.id);
    if (!visited.has(row.id)) {
      visited.add(row.id);
      ordered.push({
        ...row,
        parentEntryId: parentId,
      });
    }
  };

  for (const row of rows) {
    visit(row, new Set());
  }
  return ordered;
}

export function replaceAllTablesInTx(
  tx: SqliteTx,
  sqlite: Database.Database,
  state: StoreState
): void {
  sqlite.pragma("defer_foreign_keys = ON");

  // Delete in child-before-parent order
  tx.delete(schema.purchaseOrderItems).run();
  tx.delete(schema.purchaseOrders).run();
  tx.delete(schema.expiryReturnClaims).run();
  tx.delete(schema.stocktakeItems).run();
  tx.delete(schema.stocktakes).run();
  tx.delete(schema.backups).run();
  tx.update(schema.controlledDrugRegister).set({ parentEntryId: null }).run();
  tx.delete(schema.controlledDrugRegister).run();
  tx.delete(schema.saleReturnItems).run();
  tx.delete(schema.saleReturns).run();
  tx.delete(schema.payments).run();
  tx.delete(schema.saleItems).run();
  tx.delete(schema.whatsappReportLogs).run();
  tx.delete(schema.customerCreditLedger).run();
  tx.delete(schema.heldBills).run();
  tx.delete(schema.sales).run();
  tx.delete(schema.customers).run();
  tx.delete(schema.cashMovements).run();
  tx.delete(schema.shifts).run();
  tx.delete(schema.supplierLedger).run();
  tx.delete(schema.purchaseReturns).run();
  tx.delete(schema.purchaseItems).run();
  tx.delete(schema.purchases).run();
  tx.delete(schema.batches).run();
  tx.delete(schema.priceHistory).run();
  tx.delete(schema.productBarcodes).run();
  tx.delete(schema.products).run();
  tx.delete(schema.suppliers).run();
  tx.delete(schema.settings).run();
  tx.delete(schema.auditLogs).run();
  tx.delete(schema.rolePermissions).run();
  tx.delete(schema.users).run();

  const validUserIds = new Set(state.users.map((u) => u.id));
  const validSupplierIds = new Set(state.suppliers.map((s) => s.id));

  const normalizedBatches = state.batches.map((b) => ({
    ...b,
    supplierId: b.supplierId && validSupplierIds.has(b.supplierId) ? b.supplierId : null,
  }));

  const normalizedBackups = state.backups.map((b) => ({
    ...b,
    createdBy:
      b.createdBy &&
      b.createdBy !== "system-auto" &&
      b.createdBy !== "system" &&
      validUserIds.has(b.createdBy)
        ? b.createdBy
        : null,
  }));

  const orderedCdr = orderControlledEntriesParentsFirst(state.controlledDrugRegister);

  // Insert in strict parent-before-child order
  insertChunked(tx, schema.users, state.users);
  insertChunked(tx, schema.rolePermissions, state.rolePermissions);
  insertChunked(tx, schema.auditLogs, state.auditLogs);
  insertChunked(tx, schema.settings, [{ ...state.settings, id: state.settings.id || "default" }]);
  insertChunked(tx, schema.suppliers, state.suppliers);
  insertChunked(tx, schema.products, state.products);
  insertChunked(tx, schema.productBarcodes, state.productBarcodes);
  insertChunked(tx, schema.priceHistory, state.priceHistory);
  insertChunked(tx, schema.batches, normalizedBatches);
  insertChunked(tx, schema.purchases, state.purchases);
  insertChunked(tx, schema.purchaseItems, state.purchaseItems);
  insertChunked(tx, schema.purchaseReturns, state.purchaseReturns);
  insertChunked(tx, schema.supplierLedger, state.supplierLedger);
  insertChunked(tx, schema.shifts, state.shifts);
  insertChunked(tx, schema.cashMovements, state.cashMovements);
  insertChunked(tx, schema.customers, state.customers);
  insertChunked(tx, schema.sales, state.sales);
  insertChunked(tx, schema.saleItems, state.saleItems);
  insertChunked(tx, schema.payments, state.payments);
  insertChunked(tx, schema.saleReturns, state.saleReturns);
  insertChunked(tx, schema.saleReturnItems, state.saleReturnItems);
  insertChunked(tx, schema.controlledDrugRegister, orderedCdr);
  insertChunked(tx, schema.backups, normalizedBackups);
  insertChunked(tx, schema.stocktakes, state.stocktakes);
  insertChunked(tx, schema.stocktakeItems, state.stocktakeItems);
  insertChunked(tx, schema.expiryReturnClaims, state.expiryReturnClaims);
  const validCustomerIds = new Set(state.customers.map((c) => c.id));
  const normalizedHeldBills = (state.heldBills ?? []).map((hb) => ({
    ...hb,
    customerId:
      hb.customerId && validCustomerIds.has(hb.customerId) ? hb.customerId : null,
  }));

  const validShiftIds = new Set(state.shifts.map((s) => s.id));
  const normalizedCreditLedger = (state.customerCreditLedger ?? []).filter(
    (entry) => validCustomerIds.has(entry.customerId) && validUserIds.has(entry.createdBy)
  ).map((entry) => ({
    ...entry,
    shiftId: entry.shiftId && validShiftIds.has(entry.shiftId) ? entry.shiftId : null,
  }));

  insertChunked(tx, schema.purchaseOrders, state.purchaseOrders);
  insertChunked(tx, schema.purchaseOrderItems, state.purchaseOrderItems);
  insertChunked(tx, schema.heldBills, normalizedHeldBills);
  insertChunked(tx, schema.whatsappReportLogs, state.whatsappReportLogs ?? []);
  insertChunked(tx, schema.customerCreditLedger, normalizedCreditLedger);

  const fkIssues = sqlite.pragma("foreign_key_check") as unknown[];
  if (Array.isArray(fkIssues) && fkIssues.length > 0) {
    throw new Error(`FOREIGN_KEY_VIOLATION:${JSON.stringify(fkIssues[0])}`);
  }
}

export function ensureDatabaseInitialized(
  seedFactory: () => StoreState,
  legacyNormalizer: (raw: Partial<StoreState>) => StoreState
): SqliteConnectionState {
  const conn = getSqliteConnection();
  if (isDbPathInitialized(conn.dbPath)) {
    return conn;
  }

  conn.db.transaction((tx) => {
    const countRow = conn.sqlite
      .prepare("SELECT COUNT(*) AS cnt FROM users")
      .get() as { cnt: number };

    if (!countRow || countRow.cnt === 0) {
      let importedLegacy: StoreState | null = null;
      const legacyFile = path.resolve(getDataDir(), "pharmacy-store.json");
      try {
        if (isWithinDataDir(legacyFile) && fs.existsSync(legacyFile)) {
          const raw = fs.readFileSync(legacyFile, "utf8");
          const parsed = JSON.parse(raw) as Partial<StoreState>;
          if (
            parsed &&
            Array.isArray(parsed.users) &&
            parsed.users.length > 0 &&
            parsed.settings &&
            Array.isArray(parsed.auditLogs)
          ) {
            importedLegacy = legacyNormalizer(parsed);
          }
        }
      } catch {
        importedLegacy = null;
      }

      const initialState = importedLegacy ?? seedFactory();
      replaceAllTablesInTx(tx, conn.sqlite, initialState);
    } else {
      const settingsRow = tx.select().from(schema.settings).limit(1).get();
      if (!settingsRow) {
        tx.insert(schema.settings).values(seedFactory().settings).run();
      } else if (
        settingsRow.primaryExpiryAlertDays === 15 &&
        settingsRow.followupExpiryAlertDays === 7
      ) {
        tx.update(schema.settings)
          .set({
            primaryExpiryAlertDays: 90,
            followupExpiryAlertDays: 30,
          })
          .where(eq(schema.settings.id, settingsRow.id))
          .run();
      }

      // Ensure any missing permission keys exist cleanly
      const existingPerms = tx.select().from(schema.rolePermissions).all();
      const existingSet = new Set(existingPerms.map((p) => `${p.role}:${p.permissionKey}`));
      const now = new Date().toISOString();
      const roles: UserRole[] = ["owner", "pharmacist", "cashier", "admin"];
      const missingPerms: Array<typeof schema.rolePermissions.$inferInsert> = [];
      for (const role of roles) {
        for (const key of PERMISSION_KEYS) {
          if (!existingSet.has(`${role}:${key}`)) {
            missingPerms.push({
              id: `perm-${role}-${key}`,
              role,
              permissionKey: key,
              allowed: DEFAULT_ROLE_PERMISSIONS[role][key],
              updatedAt: now,
            });
          }
        }
      }
      if (missingPerms.length > 0) {
        insertChunked(tx, schema.rolePermissions, missingPerms);
      }
    }
  });

  markDbPathInitialized(conn.dbPath);
  return conn;
}

export function getInitializedDb(
  seedFactory: () => StoreState,
  legacyNormalizer: (raw: Partial<StoreState>) => StoreState
): DrizzleSqliteDb {
  return ensureDatabaseInitialized(seedFactory, legacyNormalizer).db;
}

export function withInitializedSqliteTx<T>(
  seedFactory: () => StoreState,
  legacyNormalizer: (raw: Partial<StoreState>) => StoreState,
  fn: (tx: SqliteTx, sqlite: Database.Database) => T
): T {
  const conn = ensureDatabaseInitialized(seedFactory, legacyNormalizer);
  return conn.db.transaction((tx) => fn(tx, conn.sqlite));
}
