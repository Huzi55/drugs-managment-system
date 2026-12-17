import fs from "fs";
import path from "path";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import type {
  AuditLogRecord,
  BatchRecord,
  ControlledDrugRegisterRecord,
  ExpiryPlanAction,
  PriceHistoryRecord,
  ProductBarcodeRecord,
  ProductRecord,
  PurchaseItemRecord,
  PurchaseRecord,
  PurchaseReturnRecord,
  RolePermissionRecord,
  SettingsRecord,
  SupplierLedgerRecord,
  SupplierRecord,
  UserRecord,
  UserRole,
} from "@/db/schema";
import { createStep2SeedData, createStep3SeedData } from "@/db/seed";
import { calculateLooseUnitPrice } from "@/lib/currency";
import {
  formatPackBreakdown,
  getDaysUntilExpiry,
  getExpiryStatus,
  getFefoBatches,
  isDosageFormLooseLocked,
  suggestExpiryPlanAction,
  type ExpiryStatus,
} from "@/lib/inventory";
import {
  DEFAULT_ROLE_PERMISSIONS,
  isPermissionLocked,
  PERMISSION_KEYS,
  type PermissionKey,
} from "@/lib/permissions";
import {
  calculateBonusAdjustedLine,
  calculateDueDate,
  classifyInvoiceDueStatus,
  type DueReminderStatus,
  type PurchaseUnitLevel,
} from "@/lib/purchases";

export interface StoreState {
  users: UserRecord[];
  rolePermissions: RolePermissionRecord[];
  settings: SettingsRecord;
  auditLogs: AuditLogRecord[];
  suppliers: SupplierRecord[];
  products: ProductRecord[];
  productBarcodes: ProductBarcodeRecord[];
  batches: BatchRecord[];
  priceHistory: PriceHistoryRecord[];
  purchases: PurchaseRecord[];
  purchaseItems: PurchaseItemRecord[];
  purchaseReturns: PurchaseReturnRecord[];
  supplierLedger: SupplierLedgerRecord[];
  controlledDrugRegister: ControlledDrugRegisterRecord[];
}

export type PublicUser = Omit<UserRecord, "passwordHash" | "pinHash"> & {
  hasPinConfigured: boolean;
};

export interface SubstituteSummary {
  id: string;
  brandName: string;
  genericFormula: string;
  strength: string;
  manufacturer: string;
  mrp: number;
  boxPrice: number;
  stripPrice: number;
  looseUnitPrice: number;
  sellableStock: number;
}

export interface EnrichedProduct extends ProductRecord {
  barcodes: string[];
  sellableStock: number;
  nonSellableStock: number;
  expiredStock: number;
  looseUnitPrice: number;
  isLowStock: boolean;
  packBreakdown: string;
  batchesCount: number;
  substitutes: SubstituteSummary[];
}

export interface EnrichedBatch extends BatchRecord {
  productBrandName: string;
  productGeneric: string;
  productStrength: string;
  productDosageForm: string;
  productReorderLevel: number;
  isControlled: boolean;
  supplierName: string;
  supplierExpiryReturnDays: number;
  daysRemaining: number;
  expiryStatus: ExpiryStatus;
  packBreakdown: string;
  costValue: number;
  suggestedAction: ExpiryPlanAction;
  effectiveAction: ExpiryPlanAction;
}

const DATA_DIR = path.resolve(process.cwd(), process.env.DATA_DIR || "data");
const STORE_FILE = path.resolve(DATA_DIR, "pharmacy-store.json");

function isWithinDataDir(targetPath: string): boolean {
  const resolved = path.resolve(targetPath);
  return resolved === DATA_DIR || resolved.startsWith(DATA_DIR + path.sep);
}

function nowIso(): string {
  return new Date().toISOString();
}

function createInitialState(): StoreState {
  const createdAt = nowIso();
  const ownerPasswordHash = bcrypt.hashSync("Owner@123", 10);
  const pharmacistPasswordHash = bcrypt.hashSync("Pharma@123", 10);
  const cashierPasswordHash = bcrypt.hashSync("Cashier@123", 10);
  const adminPasswordHash = bcrypt.hashSync("Admin@123", 10);
  const defaultOwnerPinHash = bcrypt.hashSync("1234", 10);

  const seededUsers: UserRecord[] = [
    {
      id: "usr-owner-01",
      name: "Dr. Tariq Mahmood",
      username: "owner",
      passwordHash: ownerPasswordHash,
      role: "owner",
      pharmacistLicenseNo: "PH-PB-10421",
      pinHash: defaultOwnerPinHash,
      isActive: true,
      createdAt,
    },
    {
      id: "usr-pharma-01",
      name: "Ayesha Siddiqui",
      username: "pharmacist",
      passwordHash: pharmacistPasswordHash,
      role: "pharmacist",
      pharmacistLicenseNo: "PH-PB-22819",
      pinHash: null,
      isActive: true,
      createdAt,
    },
    {
      id: "usr-cashier-01",
      name: "Bilal Ahmed",
      username: "cashier",
      passwordHash: cashierPasswordHash,
      role: "cashier",
      pharmacistLicenseNo: null,
      pinHash: null,
      isActive: true,
      createdAt,
    },
    {
      id: "usr-admin-01",
      name: "Hamza Raza",
      username: "sysadmin",
      passwordHash: adminPasswordHash,
      role: "admin",
      pharmacistLicenseNo: null,
      pinHash: null,
      isActive: true,
      createdAt,
    },
  ];

  const seededPermissions: RolePermissionRecord[] = [];
  const roles: UserRole[] = ["owner", "pharmacist", "cashier", "admin"];
  for (const role of roles) {
    for (const key of PERMISSION_KEYS) {
      seededPermissions.push({
        id: `perm-${role}-${key}`,
        role,
        permissionKey: key,
        allowed: DEFAULT_ROLE_PERMISSIONS[role][key],
        updatedAt: createdAt,
      });
    }
  }

  const seededSettings: SettingsRecord = {
    id: "default",
    shopName: "Al-Shifa Medicos & Pharmacy",
    address: "Shop 14, Ground Floor, Gulberg III, Lahore",
    phone: "+92 42 35761234",
    drugSaleLicenseNo: "DSL-LHR-2026-0842",
    ntn: "42101-8892341-7",
    currency: "PKR",
    primaryExpiryAlertDays: 15,
    followupExpiryAlertDays: 7,
    returnPolicyDays: 7,
    maxCashierDiscountPct: 5,
    maxPharmacistDiscountPct: 10,
    loosePriceRounding: "nearest_1",
    receiptSize: "80mm",
    defaultLanguage: "en",
    moduleFbrEnabled: false,
    modulePrescriptionEnabled: false,
    moduleCreditEnabled: false,
    updatedAt: createdAt,
  };

  const seededAuditLogs: AuditLogRecord[] = [
    {
      id: "aud-init-001",
      userId: "usr-owner-01",
      username: "owner",
      role: "owner",
      action: "SYSTEM_INITIALIZED",
      entityType: "system",
      entityId: "default",
      oldValue: null,
      newValue: JSON.stringify({
        currency: "PKR",
        primaryExpiryAlertDays: 15,
        followupExpiryAlertDays: 7,
        drapCompliance: "enforced",
      }),
      overrideByUserId: null,
      overrideByName: null,
      reason: "Initial pharmacy schema, DRAP defaults, and role accounts seeded.",
      createdAt,
    },
  ];

  const step2Seed = createStep2SeedData(createdAt);
  const step3Seed = createStep3SeedData(createdAt);
  const suppliersWithBalances = step2Seed.suppliers.map((s) => ({
    ...s,
    currentBalance: step3Seed.supplierBalances[s.id] ?? s.currentBalance,
  }));

  return {
    users: seededUsers,
    rolePermissions: seededPermissions,
    settings: seededSettings,
    auditLogs: seededAuditLogs,
    ...step2Seed,
    suppliers: suppliersWithBalances,
    purchases: step3Seed.purchases,
    purchaseItems: step3Seed.purchaseItems,
    purchaseReturns: step3Seed.purchaseReturns,
    supplierLedger: step3Seed.supplierLedger,
    controlledDrugRegister: step3Seed.controlledDrugRegister,
  };
}

let memoryStore: StoreState | null = null;

function loadStore(): StoreState {
  if (memoryStore) return memoryStore;

  try {
    if (isWithinDataDir(STORE_FILE) && fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, "utf8");
      const parsed = JSON.parse(raw) as Partial<StoreState>;
      if (parsed && Array.isArray(parsed.users) && parsed.settings && Array.isArray(parsed.auditLogs)) {
        const needsStep2Backfill =
          !Array.isArray(parsed.products) ||
          !Array.isArray(parsed.batches) ||
          !Array.isArray(parsed.suppliers);
        const needsStep3Backfill =
          !Array.isArray(parsed.purchases) ||
          !Array.isArray(parsed.purchaseItems) ||
          !Array.isArray(parsed.purchaseReturns) ||
          !Array.isArray(parsed.supplierLedger) ||
          !Array.isArray(parsed.controlledDrugRegister);

        if (needsStep2Backfill || needsStep3Backfill) {
          const ts = nowIso();
          const step2Seed = createStep2SeedData(ts);
          const step3Seed = createStep3SeedData(ts);
          const baseSuppliers = parsed.suppliers || step2Seed.suppliers;
          const suppliers = !Array.isArray(parsed.purchases)
            ? baseSuppliers.map((s) => ({
                ...s,
                currentBalance:
                  s.currentBalance === 0 && step3Seed.supplierBalances[s.id] !== undefined
                    ? step3Seed.supplierBalances[s.id]
                    : s.currentBalance,
              }))
            : baseSuppliers;

          const upgraded: StoreState = {
            users: parsed.users,
            rolePermissions: parsed.rolePermissions || [],
            settings: parsed.settings,
            auditLogs: parsed.auditLogs,
            suppliers,
            products: parsed.products || step2Seed.products,
            productBarcodes: parsed.productBarcodes || step2Seed.productBarcodes,
            batches: parsed.batches || step2Seed.batches,
            priceHistory: parsed.priceHistory || step2Seed.priceHistory,
            purchases: parsed.purchases || step3Seed.purchases,
            purchaseItems: parsed.purchaseItems || step3Seed.purchaseItems,
            purchaseReturns: parsed.purchaseReturns || step3Seed.purchaseReturns,
            supplierLedger: parsed.supplierLedger || step3Seed.supplierLedger,
            controlledDrugRegister: parsed.controlledDrugRegister || step3Seed.controlledDrugRegister,
          };
          memoryStore = upgraded;
          persistStore(upgraded);
          return memoryStore;
        }

        memoryStore = parsed as StoreState;
        return memoryStore;
      }
    }
  } catch {
    // Fall back to fresh seeded state if store file cannot be read
  }

  const initial = createInitialState();
  memoryStore = initial;
  persistStore(initial);
  return memoryStore;
}

function persistStore(state: StoreState): void {
  memoryStore = state;
  try {
    if (!isWithinDataDir(STORE_FILE)) return;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = path.resolve(DATA_DIR, `pharmacy-store.${process.pid}.tmp`);
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), "utf8");
    fs.renameSync(tmpPath, STORE_FILE);
  } catch {
    // In read-only preview containers, in-memory persistence remains active
  }
}

export function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    role: user.role,
    pharmacistLicenseNo: user.pharmacistLicenseNo,
    isActive: user.isActive,
    createdAt: user.createdAt,
    hasPinConfigured: Boolean(user.pinHash),
  };
}

export function findUserByUsername(username: string): UserRecord | undefined {
  const normalized = username.trim().toLowerCase();
  return loadStore().users.find((u) => u.username.toLowerCase() === normalized);
}

export function findUserById(id: string): UserRecord | undefined {
  return loadStore().users.find((u) => u.id === id);
}

export function listUsers(): PublicUser[] {
  return loadStore().users.map(toPublicUser);
}

export function createUserRecord(input: {
  name: string;
  username: string;
  password: string;
  role: UserRole;
  pharmacistLicenseNo?: string | null;
  pin?: string | null;
}): PublicUser {
  const store = loadStore();
  const normalizedUsername = input.username.trim().toLowerCase();
  if (store.users.some((u) => u.username.toLowerCase() === normalizedUsername)) {
    throw new Error("USERNAME_EXISTS");
  }

  const newUser: UserRecord = {
    id: `usr-${crypto.randomUUID().slice(0, 8)}`,
    name: input.name.trim(),
    username: normalizedUsername,
    passwordHash: bcrypt.hashSync(input.password, 10),
    role: input.role,
    pharmacistLicenseNo: input.pharmacistLicenseNo?.trim() || null,
    pinHash: input.role === "owner" && input.pin ? bcrypt.hashSync(input.pin, 10) : null,
    isActive: true,
    createdAt: nowIso(),
  };

  store.users.push(newUser);
  persistStore(store);
  return toPublicUser(newUser);
}

export function updateUserStatus(userId: string, isActive: boolean): { previous: PublicUser; updated: PublicUser } {
  const store = loadStore();
  const idx = store.users.findIndex((u) => u.id === userId);
  if (idx === -1) throw new Error("USER_NOT_FOUND");
  const previous = toPublicUser(store.users[idx]);
  store.users[idx] = { ...store.users[idx], isActive };
  persistStore(store);
  return { previous, updated: toPublicUser(store.users[idx]) };
}

export function updateUserRole(
  userId: string,
  role: UserRole,
  pharmacistLicenseNo?: string | null
): { previous: PublicUser; updated: PublicUser } {
  const store = loadStore();
  const idx = store.users.findIndex((u) => u.id === userId);
  if (idx === -1) throw new Error("USER_NOT_FOUND");
  const previous = toPublicUser(store.users[idx]);
  store.users[idx] = {
    ...store.users[idx],
    role,
    pharmacistLicenseNo:
      pharmacistLicenseNo !== undefined ? pharmacistLicenseNo?.trim() || null : store.users[idx].pharmacistLicenseNo,
  };
  persistStore(store);
  return { previous, updated: toPublicUser(store.users[idx]) };
}

export function updateOwnerPin(ownerUserId: string, newPin: string): PublicUser {
  const store = loadStore();
  const idx = store.users.findIndex((u) => u.id === ownerUserId && u.role === "owner");
  if (idx === -1) throw new Error("OWNER_NOT_FOUND");
  store.users[idx] = {
    ...store.users[idx],
    pinHash: bcrypt.hashSync(newPin, 10),
  };
  persistStore(store);
  return toPublicUser(store.users[idx]);
}

export function verifyAnyOwnerPin(pin: string): UserRecord | null {
  const owners = loadStore().users.filter((u) => u.role === "owner" && u.isActive && u.pinHash);
  for (const owner of owners) {
    if (owner.pinHash && bcrypt.compareSync(pin, owner.pinHash)) {
      return owner;
    }
  }
  return null;
}

export function getRolePermissionsMap(role: UserRole): Record<string, boolean> {
  const store = loadStore();
  const map: Record<string, boolean> = {};
  for (const key of PERMISSION_KEYS) {
    const lock = isPermissionLocked(role, key);
    if (lock.locked) {
      map[key] = Boolean(lock.enforcedValue);
      continue;
    }
    const found = store.rolePermissions.find((rp) => rp.role === role && rp.permissionKey === key);
    map[key] = found ? found.allowed : DEFAULT_ROLE_PERMISSIONS[role][key];
  }
  return map;
}

export function getAllRolePermissions(): Record<UserRole, Record<string, boolean>> {
  return {
    owner: getRolePermissionsMap("owner"),
    pharmacist: getRolePermissionsMap("pharmacist"),
    cashier: getRolePermissionsMap("cashier"),
    admin: getRolePermissionsMap("admin"),
  };
}

export function setRolePermission(
  role: UserRole,
  permissionKey: PermissionKey,
  allowed: boolean
): { oldAllowed: boolean; newAllowed: boolean } {
  const lock = isPermissionLocked(role, permissionKey);
  if (lock.locked) {
    throw new Error("PERMISSION_LOCKED_BY_COMPLIANCE");
  }

  const store = loadStore();
  const idx = store.rolePermissions.findIndex(
    (rp) => rp.role === role && rp.permissionKey === permissionKey
  );
  const oldAllowed =
    idx >= 0 ? store.rolePermissions[idx].allowed : DEFAULT_ROLE_PERMISSIONS[role][permissionKey];

  const updatedAt = nowIso();
  if (idx >= 0) {
    store.rolePermissions[idx] = {
      ...store.rolePermissions[idx],
      allowed,
      updatedAt,
    };
  } else {
    store.rolePermissions.push({
      id: `perm-${role}-${permissionKey}`,
      role,
      permissionKey,
      allowed,
      updatedAt,
    });
  }

  persistStore(store);
  return { oldAllowed, newAllowed: allowed };
}

export function getSettings(): SettingsRecord {
  return { ...loadStore().settings };
}

export function updateSettingsRecord(
  patch: Partial<Omit<SettingsRecord, "id" | "updatedAt">>
): { previous: SettingsRecord; updated: SettingsRecord } {
  const store = loadStore();
  const previous = { ...store.settings };
  const updated: SettingsRecord = {
    ...store.settings,
    ...patch,
    id: "default",
    updatedAt: nowIso(),
  };
  store.settings = updated;
  persistStore(store);
  return { previous, updated: { ...updated } };
}

/**
 * Append-only immutable audit log writer. No update or delete methods exist.
 */
export function appendAuditLog(entry: {
  userId: string;
  username: string;
  role: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  oldValue?: unknown;
  newValue?: unknown;
  overrideByUserId?: string | null;
  overrideByName?: string | null;
  reason?: string | null;
}): AuditLogRecord {
  const store = loadStore();
  const record: AuditLogRecord = {
    id: `aud-${crypto.randomUUID().slice(0, 12)}`,
    userId: entry.userId,
    username: entry.username,
    role: entry.role,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    oldValue: entry.oldValue !== undefined && entry.oldValue !== null ? JSON.stringify(entry.oldValue) : null,
    newValue: entry.newValue !== undefined && entry.newValue !== null ? JSON.stringify(entry.newValue) : null,
    overrideByUserId: entry.overrideByUserId || null,
    overrideByName: entry.overrideByName || null,
    reason: entry.reason || null,
    createdAt: nowIso(),
  };

  store.auditLogs.unshift(record);
  persistStore(store);
  return record;
}

export function listAuditLogs(filters?: {
  role?: string;
  action?: string;
  search?: string;
  limit?: number;
}): AuditLogRecord[] {
  let rows = [...loadStore().auditLogs];
  if (filters?.role && filters.role !== "all") {
    rows = rows.filter((r) => r.role === filters.role);
  }
  if (filters?.action && filters.action !== "all") {
    rows = rows.filter((r) => r.action === filters.action);
  }
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    rows = rows.filter((r) =>
      [r.username, r.action, r.entityType, r.entityId, r.oldValue, r.newValue, r.overrideByName, r.reason]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }
  const limit = Math.min(Math.max(filters?.limit ?? 200, 1), 500);
  return rows.slice(0, limit);
}

// ============================================================================
// STEP 2: PRODUCT MASTER, BARCODES, SUPPLIERS, BATCHES & EXPIRY PLAN
// ============================================================================

export function listSuppliers(): SupplierRecord[] {
  return [...loadStore().suppliers];
}

export function findOrCreateSupplierByName(name: string): SupplierRecord {
  const store = loadStore();
  const clean = name.trim();
  const existing = store.suppliers.find((s) => s.name.toLowerCase() === clean.toLowerCase());
  if (existing) return existing;

  const created: SupplierRecord = {
    id: `sup-${crypto.randomUUID().slice(0, 8)}`,
    name: clean,
    phone: "—",
    address: null,
    creditDays: 15,
    expiryReturnDays: 30,
    openingBalance: 0,
    currentBalance: 0,
    createdAt: nowIso(),
  };
  store.suppliers.push(created);
  persistStore(store);
  return created;
}

function computeProductEnrichment(store: StoreState): EnrichedProduct[] {
  const now = new Date();
  const rounding = store.settings.loosePriceRounding;

  const baseEnriched = store.products.map((p) => {
    const barcodes = store.productBarcodes
      .filter((b) => b.productId === p.id)
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
      .map((b) => b.barcode);

    const productBatches = store.batches.filter((b) => b.productId === p.id);
    let sellableStock = 0;
    let nonSellableStock = 0;
    let expiredStock = 0;

    for (const batch of productBatches) {
      nonSellableStock += batch.nonSellableQty;
      if (getDaysUntilExpiry(batch.expiryDate, now) > 0) {
        sellableStock += batch.qtySmallestUnit;
      } else {
        expiredStock += batch.qtySmallestUnit;
      }
    }

    const looseUnitPrice = p.looseAllowed
      ? calculateLooseUnitPrice(p.mrp, p.boxSize, rounding)
      : 0;

    return {
      ...p,
      barcodes,
      sellableStock,
      nonSellableStock,
      expiredStock,
      looseUnitPrice,
      isLowStock: p.isActive && sellableStock <= p.reorderLevel,
      packBreakdown: formatPackBreakdown(sellableStock, p),
      batchesCount: productBatches.length,
    };
  });

  return baseEnriched.map((item) => {
    const substitutes: SubstituteSummary[] = baseEnriched
      .filter(
        (other) =>
          other.id !== item.id &&
          other.isActive &&
          other.genericFormula.trim().toLowerCase() === item.genericFormula.trim().toLowerCase() &&
          other.strength.trim().toLowerCase() === item.strength.trim().toLowerCase()
      )
      .map((other) => ({
        id: other.id,
        brandName: other.brandName,
        genericFormula: other.genericFormula,
        strength: other.strength,
        manufacturer: other.manufacturer,
        mrp: other.mrp,
        boxPrice: other.boxPrice,
        stripPrice: other.stripPrice,
        looseUnitPrice: other.looseUnitPrice,
        sellableStock: other.sellableStock,
      }));

    return {
      ...item,
      substitutes,
    };
  });
}

export function listProducts(filters?: {
  search?: string;
  category?: string;
  controlledOnly?: boolean;
  rxOnly?: boolean;
  lowStockOnly?: boolean;
}): EnrichedProduct[] {
  const store = loadStore();
  let items = computeProductEnrichment(store);

  if (filters?.category && filters.category !== "all") {
    items = items.filter((p) => p.category === filters.category);
  }
  if (filters?.controlledOnly) {
    items = items.filter((p) => p.isControlled);
  }
  if (filters?.rxOnly) {
    items = items.filter((p) => p.rxRequired);
  }
  if (filters?.lowStockOnly) {
    items = items.filter((p) => p.isLowStock);
  }
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    items = items.filter((p) => {
      const textMatch = [
        p.brandName,
        p.genericFormula,
        p.strength,
        p.manufacturer,
        p.category,
        p.searchAliases,
        p.rackLocation,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
      const barcodeMatch = p.barcodes.some((bc) => bc.toLowerCase().includes(q));
      return textMatch || barcodeMatch;
    });
  }

  return items;
}

export function findProductById(id: string): ProductRecord | undefined {
  return loadStore().products.find((p) => p.id === id);
}

export function isBarcodeTaken(barcode: string, excludeProductId?: string): boolean {
  const clean = barcode.trim();
  if (!clean) return false;
  return loadStore().productBarcodes.some(
    (b) => b.barcode === clean && b.productId !== excludeProductId
  );
}

export function validateProductPrices(input: {
  mrp: number;
  boxPrice: number;
  stripPrice: number;
  boxSize: number;
  stripSize: number;
}): string | null {
  if (!Number.isFinite(input.mrp) || input.mrp <= 0) {
    return "MRP must be greater than 0.";
  }
  if (!Number.isFinite(input.boxPrice) || input.boxPrice <= 0) {
    return "Box/Pack selling price must be greater than 0.";
  }
  if (!Number.isFinite(input.stripPrice) || input.stripPrice <= 0) {
    return "Strip selling price must be greater than 0.";
  }
  if (input.boxPrice > input.mrp + 0.001) {
    return "Rule 6 violation: Selling box price cannot exceed MRP.";
  }
  const stripsPerBox = Math.max(1, input.boxSize / Math.max(1, input.stripSize));
  const maxStripMrp = input.mrp / stripsPerBox;
  if (input.stripPrice > maxStripMrp + 0.05) {
    return `Rule 6 violation: Strip price (${input.stripPrice}) cannot exceed MRP per strip (${maxStripMrp.toFixed(2)}).`;
  }
  return null;
}

export function createProductRecord(input: {
  brandName: string;
  genericFormula: string;
  strength: string;
  dosageForm: string;
  manufacturer: string;
  category: string;
  baseUnit?: string;
  stripSize: number;
  boxSize: number;
  mrp: number;
  stripPrice: number;
  boxPrice: number;
  looseAllowed: boolean;
  isControlled: boolean;
  drapSchedule?: string | null;
  rxRequired: boolean;
  reorderLevel: number;
  reorderQty: number;
  rackLocation?: string | null;
  searchAliases?: string | null;
  barcodes?: string[];
}): EnrichedProduct {
  const store = loadStore();
  const cleanBarcodes = Array.from(
    new Set((input.barcodes || []).map((b) => b.trim()).filter(Boolean))
  );

  for (const bc of cleanBarcodes) {
    if (isBarcodeTaken(bc)) {
      throw new Error(`BARCODE_EXISTS:${bc}`);
    }
  }

  const looseAllowed = isDosageFormLooseLocked(input.dosageForm) ? false : Boolean(input.looseAllowed);

  const product: ProductRecord = {
    id: `prd-${crypto.randomUUID().slice(0, 8)}`,
    brandName: input.brandName.trim(),
    genericFormula: input.genericFormula.trim(),
    strength: input.strength.trim(),
    dosageForm: input.dosageForm.trim(),
    manufacturer: input.manufacturer.trim(),
    category: input.category.trim(),
    baseUnit: (input.baseUnit || "tablet").trim(),
    stripSize: Math.max(1, Math.floor(input.stripSize)),
    boxSize: Math.max(1, Math.floor(input.boxSize)),
    mrp: input.mrp,
    stripPrice: input.stripPrice,
    boxPrice: input.boxPrice,
    looseAllowed,
    isControlled: Boolean(input.isControlled),
    drapSchedule: input.isControlled ? input.drapSchedule?.trim() || "Schedule G" : null,
    rxRequired: Boolean(input.rxRequired || input.isControlled),
    reorderLevel: Math.max(0, Math.floor(input.reorderLevel)),
    reorderQty: Math.max(1, Math.floor(input.reorderQty)),
    rackLocation: input.rackLocation?.trim() || null,
    searchAliases: input.searchAliases?.trim() || null,
    isActive: true,
    createdAt: nowIso(),
  };

  store.products.unshift(product);
  cleanBarcodes.forEach((barcode, index) => {
    store.productBarcodes.push({
      id: `bc-${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      barcode,
      isPrimary: index === 0,
    });
  });

  persistStore(store);
  const enriched = computeProductEnrichment(store).find((p) => p.id === product.id);
  if (!enriched) throw new Error("PRODUCT_NOT_FOUND");
  return enriched;
}

export function updateProductRecord(
  productId: string,
  patch: Partial<{
    brandName: string;
    genericFormula: string;
    strength: string;
    dosageForm: string;
    manufacturer: string;
    category: string;
    baseUnit: string;
    stripSize: number;
    boxSize: number;
    mrp: number;
    stripPrice: number;
    boxPrice: number;
    looseAllowed: boolean;
    isControlled: boolean;
    drapSchedule: string | null;
    rxRequired: boolean;
    reorderLevel: number;
    reorderQty: number;
    rackLocation: string | null;
    searchAliases: string | null;
    isActive: boolean;
    barcodes: string[];
  }>,
  changedByUserId: string
): { previous: ProductRecord; updated: EnrichedProduct; priceChanged: boolean } {
  const store = loadStore();
  const idx = store.products.findIndex((p) => p.id === productId);
  if (idx === -1) throw new Error("PRODUCT_NOT_FOUND");

  const previous = { ...store.products[idx] };
  const nextDosageForm = patch.dosageForm !== undefined ? patch.dosageForm.trim() : previous.dosageForm;
  const nextLoose = isDosageFormLooseLocked(nextDosageForm)
    ? false
    : patch.looseAllowed !== undefined
    ? Boolean(patch.looseAllowed)
    : previous.looseAllowed;

  const nextControlled =
    patch.isControlled !== undefined ? Boolean(patch.isControlled) : previous.isControlled;

  const nextMrp = patch.mrp !== undefined ? patch.mrp : previous.mrp;
  const nextBoxPrice = patch.boxPrice !== undefined ? patch.boxPrice : previous.boxPrice;
  const nextStripPrice = patch.stripPrice !== undefined ? patch.stripPrice : previous.stripPrice;
  const nextBoxSize =
    patch.boxSize !== undefined ? Math.max(1, Math.floor(patch.boxSize)) : previous.boxSize;
  const nextStripSize =
    patch.stripSize !== undefined ? Math.max(1, Math.floor(patch.stripSize)) : previous.stripSize;

  const priceErr = validateProductPrices({
    mrp: nextMrp,
    boxPrice: nextBoxPrice,
    stripPrice: nextStripPrice,
    boxSize: nextBoxSize,
    stripSize: nextStripSize,
  });
  if (priceErr) {
    throw new Error(`PRICE_VALIDATION:${priceErr}`);
  }

  if (patch.barcodes !== undefined) {
    const cleanBarcodes = Array.from(new Set(patch.barcodes.map((b) => b.trim()).filter(Boolean)));
    for (const bc of cleanBarcodes) {
      if (isBarcodeTaken(bc, productId)) {
        throw new Error(`BARCODE_EXISTS:${bc}`);
      }
    }
    store.productBarcodes = store.productBarcodes.filter((b) => b.productId !== productId);
    cleanBarcodes.forEach((barcode, index) => {
      store.productBarcodes.push({
        id: `bc-${crypto.randomUUID().slice(0, 8)}`,
        productId,
        barcode,
        isPrimary: index === 0,
      });
    });
  }

  const priceChanged =
    nextMrp !== previous.mrp ||
    nextBoxPrice !== previous.boxPrice ||
    nextStripPrice !== previous.stripPrice;

  const updatedProduct: ProductRecord = {
    ...previous,
    brandName: patch.brandName !== undefined ? patch.brandName.trim() : previous.brandName,
    genericFormula:
      patch.genericFormula !== undefined ? patch.genericFormula.trim() : previous.genericFormula,
    strength: patch.strength !== undefined ? patch.strength.trim() : previous.strength,
    dosageForm: nextDosageForm,
    manufacturer:
      patch.manufacturer !== undefined ? patch.manufacturer.trim() : previous.manufacturer,
    category: patch.category !== undefined ? patch.category.trim() : previous.category,
    baseUnit: patch.baseUnit !== undefined ? patch.baseUnit.trim() : previous.baseUnit,
    stripSize: nextStripSize,
    boxSize: nextBoxSize,
    mrp: nextMrp,
    stripPrice: nextStripPrice,
    boxPrice: nextBoxPrice,
    looseAllowed: nextLoose,
    isControlled: nextControlled,
    drapSchedule: nextControlled
      ? patch.drapSchedule !== undefined
        ? patch.drapSchedule?.trim() || "Schedule G"
        : previous.drapSchedule || "Schedule G"
      : null,
    rxRequired:
      nextControlled || (patch.rxRequired !== undefined ? Boolean(patch.rxRequired) : previous.rxRequired),
    reorderLevel:
      patch.reorderLevel !== undefined
        ? Math.max(0, Math.floor(patch.reorderLevel))
        : previous.reorderLevel,
    reorderQty:
      patch.reorderQty !== undefined
        ? Math.max(1, Math.floor(patch.reorderQty))
        : previous.reorderQty,
    rackLocation:
      patch.rackLocation !== undefined ? patch.rackLocation?.trim() || null : previous.rackLocation,
    searchAliases:
      patch.searchAliases !== undefined
        ? patch.searchAliases?.trim() || null
        : previous.searchAliases,
    isActive: patch.isActive !== undefined ? Boolean(patch.isActive) : previous.isActive,
  };

  store.products[idx] = updatedProduct;

  if (priceChanged) {
    store.priceHistory.unshift({
      id: `ph-${crypto.randomUUID().slice(0, 8)}`,
      productId,
      oldMrp: previous.mrp,
      newMrp: nextMrp,
      oldSellingPrice: previous.boxPrice,
      newSellingPrice: nextBoxPrice,
      changedByUserId,
      createdAt: nowIso(),
    });
  }

  persistStore(store);
  const enriched = computeProductEnrichment(store).find((p) => p.id === productId);
  if (!enriched) throw new Error("PRODUCT_NOT_FOUND");
  return { previous, updated: enriched, priceChanged };
}

export function listPriceHistory(productId?: string): Array<
  PriceHistoryRecord & { productBrandName: string; changedByName: string }
> {
  const store = loadStore();
  let rows = [...store.priceHistory];
  if (productId) {
    rows = rows.filter((r) => r.productId === productId);
  }
  return rows.map((r) => {
    const prod = store.products.find((p) => p.id === r.productId);
    const usr = store.users.find((u) => u.id === r.changedByUserId);
    return {
      ...r,
      productBrandName: prod?.brandName || r.productId,
      changedByName: usr?.name || r.changedByUserId,
    };
  });
}

export function listBatches(filters?: { productId?: string; status?: string }): {
  batches: EnrichedBatch[];
  fefoBatchIdsByProduct: Record<string, string[]>;
} {
  const store = loadStore();
  const now = new Date();
  let rows: EnrichedBatch[] = store.batches.map((b) => {
    const product = store.products.find((p) => p.id === b.productId);
    const supplier = store.suppliers.find((s) => s.id === b.supplierId);
    const daysRemaining = getDaysUntilExpiry(b.expiryDate, now);
    const expiryStatus = getExpiryStatus(b.expiryDate, store.settings, now);
    const suggestedAction = suggestExpiryPlanAction(daysRemaining, supplier?.expiryReturnDays);
    return {
      ...b,
      productBrandName: product?.brandName || b.productId,
      productGeneric: product?.genericFormula || "",
      productStrength: product?.strength || "",
      productDosageForm: product?.dosageForm || "",
      productReorderLevel: product?.reorderLevel ?? 0,
      isControlled: Boolean(product?.isControlled),
      supplierName: supplier?.name || "Unassigned Supplier",
      supplierExpiryReturnDays: supplier?.expiryReturnDays ?? 30,
      daysRemaining,
      expiryStatus,
      packBreakdown: product
        ? formatPackBreakdown(b.qtySmallestUnit, product)
        : `${b.qtySmallestUnit}U`,
      costValue: Math.round(b.qtySmallestUnit * b.bonusAdjustedCost * 100) / 100,
      suggestedAction,
      effectiveAction: b.expiryPlanAction || suggestedAction,
    };
  });

  if (filters?.productId) {
    rows = rows.filter((r) => r.productId === filters.productId);
  }
  if (filters?.status && filters.status !== "all") {
    if (filters.status === "alerts") {
      rows = rows.filter((r) => r.expiryStatus !== "ok");
    } else {
      rows = rows.filter((r) => r.expiryStatus === filters.status);
    }
  }

  rows.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  const fefoBatchIdsByProduct: Record<string, string[]> = {};
  for (const p of store.products) {
    fefoBatchIdsByProduct[p.id] = getFefoBatches(store.batches, p.id, now).map((b) => b.id);
  }

  return { batches: rows, fefoBatchIdsByProduct };
}

export function createBatchRecord(input: {
  productId: string;
  batchNo: string;
  expiryDate: string;
  purchaseRate: number;
  bonusAdjustedCost?: number;
  mrp: number;
  qtySmallestUnit: number;
  supplierId?: string | null;
}): BatchRecord {
  const store = loadStore();
  const product = store.products.find((p) => p.id === input.productId);
  if (!product) throw new Error("PRODUCT_NOT_FOUND");
  if (!Number.isInteger(input.qtySmallestUnit) || input.qtySmallestUnit < 0) {
    throw new Error("INVALID_QTY");
  }

  const batch: BatchRecord = {
    id: `bat-${crypto.randomUUID().slice(0, 8)}`,
    productId: input.productId,
    batchNo: input.batchNo.trim(),
    expiryDate: input.expiryDate.slice(0, 10),
    purchaseRate: input.purchaseRate,
    bonusAdjustedCost: input.bonusAdjustedCost ?? input.purchaseRate,
    mrp: input.mrp || product.mrp,
    qtySmallestUnit: input.qtySmallestUnit,
    nonSellableQty: 0,
    supplierId: input.supplierId || null,
    expiryPlanAction: null,
    expiryPlanUpdatedAt: null,
    createdAt: nowIso(),
  };

  store.batches.push(batch);
  persistStore(store);
  return batch;
}

export function adjustBatchStock(input: {
  batchId: string;
  deltaSellable: number;
  moveToNonSellable: boolean;
}): {
  batch: BatchRecord;
  product: ProductRecord;
  oldQty: number;
  newQty: number;
  oldNonSellable: number;
  newNonSellable: number;
} {
  const store = loadStore();
  const idx = store.batches.findIndex((b) => b.id === input.batchId);
  if (idx === -1) throw new Error("BATCH_NOT_FOUND");

  const batch = store.batches[idx];
  const product = store.products.find((p) => p.id === batch.productId);
  if (!product) throw new Error("PRODUCT_NOT_FOUND");

  const oldQty = batch.qtySmallestUnit;
  const oldNonSellable = batch.nonSellableQty;
  const newQty = oldQty + input.deltaSellable;

  // Rule 1: Negative stock block
  if (newQty < 0) {
    throw new Error("NEGATIVE_STOCK_BLOCKED");
  }

  const deducted = input.deltaSellable < 0 ? Math.abs(input.deltaSellable) : 0;
  const newNonSellable =
    input.moveToNonSellable && deducted > 0 ? oldNonSellable + deducted : oldNonSellable;

  const updated: BatchRecord = {
    ...batch,
    qtySmallestUnit: newQty,
    nonSellableQty: newNonSellable,
  };
  store.batches[idx] = updated;
  persistStore(store);

  return { batch: updated, product, oldQty, newQty, oldNonSellable, newNonSellable };
}

export function getExpiryPlanItems(): {
  items: EnrichedBatch[];
  totalCostAtRisk: number;
  counts: { expired: number; urgent_7d: number; near_15d: number };
} {
  const { batches } = listBatches({ status: "alerts" });
  const activeAlertItems = batches.filter((b) => b.qtySmallestUnit > 0 || b.nonSellableQty > 0);
  const totalCostAtRisk =
    Math.round(activeAlertItems.reduce((acc, item) => acc + item.costValue, 0) * 100) / 100;

  return {
    items: activeAlertItems,
    totalCostAtRisk,
    counts: {
      expired: activeAlertItems.filter((b) => b.expiryStatus === "expired").length,
      urgent_7d: activeAlertItems.filter((b) => b.expiryStatus === "urgent_7d").length,
      near_15d: activeAlertItems.filter((b) => b.expiryStatus === "near_15d").length,
    },
  };
}

export function setBatchExpiryPlanAction(
  batchId: string,
  action: ExpiryPlanAction
): { previousAction: ExpiryPlanAction | null; batch: BatchRecord } {
  const store = loadStore();
  const idx = store.batches.findIndex((b) => b.id === batchId);
  if (idx === -1) throw new Error("BATCH_NOT_FOUND");
  const previousAction = store.batches[idx].expiryPlanAction ?? null;
  store.batches[idx] = {
    ...store.batches[idx],
    expiryPlanAction: action,
    expiryPlanUpdatedAt: nowIso(),
  };
  persistStore(store);
  return { previousAction, batch: store.batches[idx] };
}

export function getOverviewMetrics(): {
  totalActiveSkus: number;
  lowStockCount: number;
  near15dCount: number;
  urgent7dCount: number;
  expiredCount: number;
  overduePaymentsCount: number;
  dueSoonPaymentsCount: number;
  totalSupplierPayable: number;
} {
  const store = loadStore();
  const products = computeProductEnrichment(store);
  const totalActiveSkus = products.filter((p) => p.isActive).length;
  const lowStockCount = products.filter((p) => p.isLowStock).length;

  const { counts } = getExpiryPlanItems();
  const { reminders, suppliers } = listSuppliersWithReminders();
  const overduePaymentsCount = reminders.filter((r) => r.status === "overdue").length;
  const dueSoonPaymentsCount = reminders.filter(
    (r) => r.status === "due_today" || r.status === "due_soon"
  ).length;
  const totalSupplierPayable = Math.round(
    suppliers.reduce((sum, s) => sum + Math.max(0, s.currentBalance), 0) * 100
  ) / 100;

  return {
    totalActiveSkus,
    lowStockCount,
    near15dCount: counts.near_15d,
    urgent7dCount: counts.urgent_7d,
    expiredCount: counts.expired,
    overduePaymentsCount,
    dueSoonPaymentsCount,
    totalSupplierPayable,
  };
}

// ============================================================================
// STEP 3: SUPPLIERS, PURCHASES / GRN (BONUS COST), RETURNS & LEDGER
// ============================================================================

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface PaymentReminderItem {
  purchaseId: string;
  grnNo: string;
  invoiceNo: string;
  supplierId: string;
  supplierName: string;
  supplierPhone: string;
  invoiceDate: string;
  dueDate: string;
  netTotal: number;
  paidAmount: number;
  outstandingAmount: number;
  status: DueReminderStatus;
  daysDelta: number;
}

export interface EnrichedSupplier extends SupplierRecord {
  unpaidInvoicesCount: number;
  overdueCount: number;
  overdueAmount: number;
  dueSoonCount: number;
  dueSoonAmount: number;
}

export function listSuppliersWithReminders(): {
  suppliers: EnrichedSupplier[];
  reminders: PaymentReminderItem[];
} {
  const store = loadStore();
  const now = new Date();
  const reminders: PaymentReminderItem[] = [];

  for (const pur of store.purchases) {
    const outstanding = round2(pur.netTotal - pur.paidAmount);
    if (outstanding <= 0.01) continue;
    const { status, daysDelta } = classifyInvoiceDueStatus(pur.dueDate, outstanding, now);
    if (status === "overdue" || status === "due_today" || status === "due_soon") {
      const sup = store.suppliers.find((s) => s.id === pur.supplierId);
      reminders.push({
        purchaseId: pur.id,
        grnNo: pur.grnNo,
        invoiceNo: pur.invoiceNo,
        supplierId: pur.supplierId,
        supplierName: sup?.name || pur.supplierId,
        supplierPhone: sup?.phone || "—",
        invoiceDate: pur.invoiceDate,
        dueDate: pur.dueDate,
        netTotal: pur.netTotal,
        paidAmount: pur.paidAmount,
        outstandingAmount: outstanding,
        status,
        daysDelta,
      });
    }
  }

  reminders.sort((a, b) => a.daysDelta - b.daysDelta);

  const suppliers: EnrichedSupplier[] = store.suppliers.map((sup) => {
    const supPurchases = store.purchases.filter(
      (p) => p.supplierId === sup.id && round2(p.netTotal - p.paidAmount) > 0.01
    );
    let overdueCount = 0;
    let overdueAmount = 0;
    let dueSoonCount = 0;
    let dueSoonAmount = 0;

    for (const p of supPurchases) {
      const out = round2(p.netTotal - p.paidAmount);
      const { status } = classifyInvoiceDueStatus(p.dueDate, out, now);
      if (status === "overdue") {
        overdueCount += 1;
        overdueAmount += out;
      } else if (status === "due_today" || status === "due_soon") {
        dueSoonCount += 1;
        dueSoonAmount += out;
      }
    }

    return {
      ...sup,
      unpaidInvoicesCount: supPurchases.length,
      overdueCount,
      overdueAmount: round2(overdueAmount),
      dueSoonCount,
      dueSoonAmount: round2(dueSoonAmount),
    };
  });

  return { suppliers, reminders };
}

export function createSupplierRecord(input: {
  name: string;
  phone: string;
  address?: string | null;
  creditDays: number;
  expiryReturnDays: number;
  openingBalance: number;
}): SupplierRecord {
  const store = loadStore();
  const cleanName = input.name.trim();
  if (!cleanName) throw new Error("SUPPLIER_NAME_REQUIRED");
  if (store.suppliers.some((s) => s.name.toLowerCase() === cleanName.toLowerCase())) {
    throw new Error("SUPPLIER_EXISTS");
  }

  const opening = Math.max(0, round2(input.openingBalance));
  const createdAt = nowIso();
  const supplier: SupplierRecord = {
    id: `sup-${crypto.randomUUID().slice(0, 8)}`,
    name: cleanName,
    phone: input.phone.trim() || "—",
    address: input.address?.trim() || null,
    creditDays: Math.max(0, Math.floor(input.creditDays)),
    expiryReturnDays: Math.max(0, Math.floor(input.expiryReturnDays)),
    openingBalance: opening,
    currentBalance: opening,
    createdAt,
  };

  store.suppliers.push(supplier);

  if (opening > 0) {
    store.supplierLedger.push({
      id: `led-${crypto.randomUUID().slice(0, 8)}`,
      supplierId: supplier.id,
      entryDate: createdAt.slice(0, 10),
      entryType: "opening",
      refId: supplier.id,
      referenceNo: "OPENING-BAL",
      debit: opening,
      credit: 0,
      paymentMethod: null,
      notes: "Opening supplier payable balance",
      createdAt,
    });
  }

  persistStore(store);
  return supplier;
}

export function updateSupplierRecord(
  supplierId: string,
  patch: Partial<{
    name: string;
    phone: string;
    address: string | null;
    creditDays: number;
    expiryReturnDays: number;
    openingBalance: number;
  }>
): { previous: SupplierRecord; updated: SupplierRecord } {
  const store = loadStore();
  const idx = store.suppliers.findIndex((s) => s.id === supplierId);
  if (idx === -1) throw new Error("SUPPLIER_NOT_FOUND");

  const previous = { ...store.suppliers[idx] };
  const nextName = patch.name !== undefined ? patch.name.trim() : previous.name;
  if (!nextName) throw new Error("SUPPLIER_NAME_REQUIRED");
  if (
    store.suppliers.some(
      (s) => s.id !== supplierId && s.name.toLowerCase() === nextName.toLowerCase()
    )
  ) {
    throw new Error("SUPPLIER_EXISTS");
  }

  const nextOpening =
    patch.openingBalance !== undefined
      ? Math.max(0, round2(patch.openingBalance))
      : previous.openingBalance;
  const openingDelta = round2(nextOpening - previous.openingBalance);

  const updated: SupplierRecord = {
    ...previous,
    name: nextName,
    phone: patch.phone !== undefined ? patch.phone.trim() || "—" : previous.phone,
    address: patch.address !== undefined ? patch.address?.trim() || null : previous.address,
    creditDays:
      patch.creditDays !== undefined
        ? Math.max(0, Math.floor(patch.creditDays))
        : previous.creditDays,
    expiryReturnDays:
      patch.expiryReturnDays !== undefined
        ? Math.max(0, Math.floor(patch.expiryReturnDays))
        : previous.expiryReturnDays,
    openingBalance: nextOpening,
    currentBalance: round2(previous.currentBalance + openingDelta),
  };

  store.suppliers[idx] = updated;

  if (Math.abs(openingDelta) > 0.001) {
    store.supplierLedger.push({
      id: `led-${crypto.randomUUID().slice(0, 8)}`,
      supplierId: updated.id,
      entryDate: nowIso().slice(0, 10),
      entryType: "opening",
      refId: updated.id,
      referenceNo: "OPENING-ADJ",
      debit: openingDelta > 0 ? openingDelta : 0,
      credit: openingDelta < 0 ? Math.abs(openingDelta) : 0,
      paymentMethod: null,
      notes: "Opening balance adjustment",
      createdAt: nowIso(),
    });
  }

  persistStore(store);
  return { previous, updated };
}

export interface EnrichedPurchaseItem extends PurchaseItemRecord {
  productBrandName: string;
  productGeneric: string;
  productStrength: string;
  baseUnit: string;
  stripSize: number;
  boxSize: number;
  isControlled: boolean;
}

export interface EnrichedPurchase extends PurchaseRecord {
  supplierName: string;
  createdByName: string;
  outstandingAmount: number;
  dueStatus: DueReminderStatus;
  daysDelta: number;
  items: EnrichedPurchaseItem[];
}

export function listPurchases(filters?: {
  supplierId?: string;
  paymentStatus?: string;
}): EnrichedPurchase[] {
  const store = loadStore();
  const now = new Date();

  let rows = store.purchases.map((pur) => {
    const sup = store.suppliers.find((s) => s.id === pur.supplierId);
    const creator = store.users.find((u) => u.id === pur.createdBy);
    const outstandingAmount = round2(Math.max(0, pur.netTotal - pur.paidAmount));
    const { status: dueStatus, daysDelta } = classifyInvoiceDueStatus(
      pur.dueDate,
      outstandingAmount,
      now
    );

    const items: EnrichedPurchaseItem[] = store.purchaseItems
      .filter((pi) => pi.purchaseId === pur.id)
      .map((pi) => {
        const prod = store.products.find((p) => p.id === pi.productId);
        return {
          ...pi,
          productBrandName: prod?.brandName || pi.productId,
          productGeneric: prod?.genericFormula || "",
          productStrength: prod?.strength || "",
          baseUnit: prod?.baseUnit || "tablet",
          stripSize: prod?.stripSize || 1,
          boxSize: prod?.boxSize || 1,
          isControlled: Boolean(prod?.isControlled),
        };
      });

    return {
      ...pur,
      supplierName: sup?.name || pur.supplierId,
      createdByName: creator?.name || pur.createdBy,
      outstandingAmount,
      dueStatus,
      daysDelta,
      items,
    };
  });

  if (filters?.supplierId && filters.supplierId !== "all") {
    rows = rows.filter((r) => r.supplierId === filters.supplierId);
  }
  if (filters?.paymentStatus && filters.paymentStatus !== "all") {
    rows = rows.filter((r) => r.paymentStatus === filters.paymentStatus);
  }

  rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return rows;
}

export interface EnrichedPurchaseReturn extends PurchaseReturnRecord {
  supplierName: string;
  productBrandName: string;
  batchNo: string;
  grnNo: string | null;
  createdByName: string;
}

export function listPurchaseReturns(): EnrichedPurchaseReturn[] {
  const store = loadStore();
  return [...store.purchaseReturns]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((ret) => {
      const sup = store.suppliers.find((s) => s.id === ret.supplierId);
      const prod = store.products.find((p) => p.id === ret.productId);
      const batch = store.batches.find((b) => b.id === ret.batchId);
      const pur = ret.purchaseId ? store.purchases.find((p) => p.id === ret.purchaseId) : undefined;
      const usr = store.users.find((u) => u.id === ret.createdBy);
      return {
        ...ret,
        supplierName: sup?.name || ret.supplierId,
        productBrandName: prod?.brandName || ret.productId,
        batchNo: batch?.batchNo || ret.batchId,
        grnNo: pur?.grnNo || null,
        createdByName: usr?.name || ret.createdBy,
      };
    });
}

function generateNextGrnNo(existing: PurchaseRecord[]): string {
  const year = new Date().getUTCFullYear();
  let maxSeq = 0;
  for (const pur of existing) {
    const match = pur.grnNo.match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `GRN-${year}-${String(maxSeq + 1).padStart(4, "0")}`;
}

export interface CreatePurchaseGrnItemInput {
  productId: string;
  batchNo: string;
  expiryDate: string;
  unitLevel: PurchaseUnitLevel;
  paidQty: number;
  bonusQty: number;
  rate: number;
  tradeDiscountPct: number;
  mrp: number;
  syncMasterMrp?: boolean;
}

export function createPurchaseGrn(input: {
  supplierId: string;
  invoiceNo: string;
  invoiceDate: string;
  dueDate?: string;
  salesTax: number;
  advanceTax: number;
  items: CreatePurchaseGrnItemInput[];
  userId: string;
  canSyncMrp: boolean;
}): {
  purchase: PurchaseRecord;
  items: PurchaseItemRecord[];
  mrpAlerts: Array<{
    productId: string;
    brandName: string;
    oldMrp: number;
    newMrp: number;
    masterUpdated: boolean;
  }>;
  controlledEntries: ControlledDrugRegisterRecord[];
} {
  const store = loadStore();
  const supIdx = store.suppliers.findIndex((s) => s.id === input.supplierId);
  if (supIdx === -1) throw new Error("SUPPLIER_NOT_FOUND");
  const supplier = store.suppliers[supIdx];

  if (!input.invoiceNo.trim()) throw new Error("INVOICE_NO_REQUIRED");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.invoiceDate)) {
    throw new Error("INVALID_INVOICE_DATE");
  }
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error("ITEMS_REQUIRED");
  }

  const actor = store.users.find((u) => u.id === input.userId);
  const createdAt = nowIso();
  const grnNo = generateNextGrnNo(store.purchases);
  const dueDate =
    input.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate)
      ? input.dueDate
      : calculateDueDate(input.invoiceDate, supplier.creditDays);

  let subtotal = 0;
  let tradeDiscountTotal = 0;
  const createdItems: PurchaseItemRecord[] = [];
  const mrpAlerts: Array<{
    productId: string;
    brandName: string;
    oldMrp: number;
    newMrp: number;
    masterUpdated: boolean;
  }> = [];
  const controlledEntries: ControlledDrugRegisterRecord[] = [];

  const purchaseId = `pur-${crypto.randomUUID().slice(0, 8)}`;

  for (const rawItem of input.items) {
    const prodIdx = store.products.findIndex((p) => p.id === rawItem.productId);
    if (prodIdx === -1) throw new Error("PRODUCT_NOT_FOUND");
    const product = store.products[prodIdx];

    const batchNo = rawItem.batchNo.trim();
    if (!batchNo) throw new Error("BATCH_NO_REQUIRED");
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(rawItem.expiryDate) ||
      getDaysUntilExpiry(rawItem.expiryDate) <= 0
    ) {
      throw new Error(`EXPIRED_OR_INVALID_DATE:${product.brandName}`);
    }
    if (!Number.isInteger(rawItem.paidQty) || rawItem.paidQty <= 0) {
      throw new Error(`INVALID_PAID_QTY:${product.brandName}`);
    }
    if (!Number.isInteger(rawItem.bonusQty) || rawItem.bonusQty < 0) {
      throw new Error(`INVALID_BONUS_QTY:${product.brandName}`);
    }
    if (!Number.isFinite(rawItem.rate) || rawItem.rate < 0) {
      throw new Error(`INVALID_RATE:${product.brandName}`);
    }
    if (!Number.isFinite(rawItem.mrp) || rawItem.mrp <= 0) {
      throw new Error(`INVALID_MRP:${product.brandName}`);
    }

    const calc = calculateBonusAdjustedLine({
      paidQty: rawItem.paidQty,
      bonusQty: rawItem.bonusQty,
      unitLevel: rawItem.unitLevel,
      rate: rawItem.rate,
      tradeDiscountPct: rawItem.tradeDiscountPct,
      product,
    });

    subtotal += calc.grossAmount;
    tradeDiscountTotal += calc.discountAmount;

    const mrpChangedFlag = Math.abs(rawItem.mrp - product.mrp) > 0.01;
    let masterUpdated = false;
    if (mrpChangedFlag) {
      if (rawItem.syncMasterMrp && input.canSyncMrp) {
        const oldMrp = product.mrp;
        const oldBoxPrice = product.boxPrice;
        const stripsPerBox = Math.max(1, product.boxSize / Math.max(1, product.stripSize));
        const nextBoxPrice =
          Math.abs(oldBoxPrice - oldMrp) < 0.05 ? rawItem.mrp : Math.min(oldBoxPrice, rawItem.mrp);
        const nextStripPrice = round2(nextBoxPrice / stripsPerBox);

        store.products[prodIdx] = {
          ...product,
          mrp: rawItem.mrp,
          boxPrice: nextBoxPrice,
          stripPrice: nextStripPrice,
        };
        store.priceHistory.unshift({
          id: `ph-${crypto.randomUUID().slice(0, 8)}`,
          productId: product.id,
          oldMrp,
          newMrp: rawItem.mrp,
          oldSellingPrice: oldBoxPrice,
          newSellingPrice: nextBoxPrice,
          changedByUserId: input.userId,
          createdAt,
        });
        masterUpdated = true;
      }
      mrpAlerts.push({
        productId: product.id,
        brandName: product.brandName,
        oldMrp: product.mrp,
        newMrp: rawItem.mrp,
        masterUpdated,
      });
    }

    // Opening qty for controlled drug register BEFORE adding batch stock
    const openingControlledQty = product.isControlled
      ? store.batches
          .filter((b) => b.productId === product.id)
          .reduce((sum, b) => sum + b.qtySmallestUnit, 0)
      : 0;

    // Upsert or create batch
    const existingBatchIdx = store.batches.findIndex(
      (b) =>
        b.productId === product.id &&
        b.batchNo.toLowerCase() === batchNo.toLowerCase() &&
        b.expiryDate === rawItem.expiryDate &&
        b.supplierId === supplier.id
    );

    const perUnitRate =
      calc.paidQtySmallest > 0
        ? Math.round((calc.grossAmount / calc.paidQtySmallest) * 10000) / 10000
        : rawItem.rate;

    if (existingBatchIdx >= 0) {
      const prev = store.batches[existingBatchIdx];
      const prevValue = prev.qtySmallestUnit * prev.bonusAdjustedCost;
      const newValue = calc.totalUnitsSmallest * calc.bonusAdjustedCost;
      const combinedQty = prev.qtySmallestUnit + calc.totalUnitsSmallest;
      const weightedCost =
        combinedQty > 0
          ? Math.round(((prevValue + newValue) / combinedQty) * 10000) / 10000
          : calc.bonusAdjustedCost;

      store.batches[existingBatchIdx] = {
        ...prev,
        qtySmallestUnit: combinedQty,
        purchaseRate: perUnitRate,
        bonusAdjustedCost: weightedCost,
        mrp: rawItem.mrp,
      };
    } else {
      store.batches.push({
        id: `bat-${crypto.randomUUID().slice(0, 8)}`,
        productId: product.id,
        batchNo,
        expiryDate: rawItem.expiryDate,
        purchaseRate: perUnitRate,
        bonusAdjustedCost: calc.bonusAdjustedCost,
        mrp: rawItem.mrp,
        qtySmallestUnit: calc.totalUnitsSmallest,
        nonSellableQty: 0,
        supplierId: supplier.id,
        expiryPlanAction: null,
        expiryPlanUpdatedAt: null,
        createdAt,
      });
    }

    if (product.isControlled) {
      const cdrEntry: ControlledDrugRegisterRecord = {
        id: `cdr-${crypto.randomUUID().slice(0, 8)}`,
        entryDate: input.invoiceDate,
        entryType: "purchase",
        refNo: grnNo,
        productId: product.id,
        batchNo,
        patientName: null,
        patientCnicOrPhone: null,
        doctorName: null,
        prescriptionRef: null,
        pharmacistLicenseNo: actor?.pharmacistLicenseNo || null,
        openingQty: openingControlledQty,
        inQty: calc.totalUnitsSmallest,
        outQty: 0,
        closingQty: openingControlledQty + calc.totalUnitsSmallest,
        parentEntryId: null,
        correctionReason: null,
        createdBy: input.userId,
        createdAt,
      };
      store.controlledDrugRegister.push(cdrEntry);
      controlledEntries.push(cdrEntry);
    }

    createdItems.push({
      id: `pi-${crypto.randomUUID().slice(0, 8)}`,
      purchaseId,
      productId: product.id,
      batchNo,
      expiryDate: rawItem.expiryDate,
      unitLevel: rawItem.unitLevel,
      paidQty: rawItem.paidQty,
      bonusQty: rawItem.bonusQty,
      paidQtySmallest: calc.paidQtySmallest,
      bonusQtySmallest: calc.bonusQtySmallest,
      rate: rawItem.rate,
      tradeDiscountPct: rawItem.tradeDiscountPct,
      bonusAdjustedCost: calc.bonusAdjustedCost,
      mrp: rawItem.mrp,
      mrpChangedFlag,
    });
  }

  subtotal = round2(subtotal);
  tradeDiscountTotal = round2(tradeDiscountTotal);
  const salesTax = Math.max(0, round2(input.salesTax));
  const advanceTax = Math.max(0, round2(input.advanceTax));
  const netTotal = round2(subtotal - tradeDiscountTotal + salesTax + advanceTax);

  const purchase: PurchaseRecord = {
    id: purchaseId,
    grnNo,
    supplierId: supplier.id,
    invoiceNo: input.invoiceNo.trim(),
    invoiceDate: input.invoiceDate,
    dueDate,
    subtotal,
    tradeDiscount: tradeDiscountTotal,
    salesTax,
    advanceTax,
    netTotal,
    paidAmount: 0,
    paymentStatus: netTotal <= 0 ? "paid" : "unpaid",
    status: "received",
    createdBy: input.userId,
    createdAt,
  };

  store.purchases.push(purchase);
  store.purchaseItems.push(...createdItems);

  store.supplierLedger.push({
    id: `led-${crypto.randomUUID().slice(0, 8)}`,
    supplierId: supplier.id,
    entryDate: input.invoiceDate,
    entryType: "purchase",
    refId: purchase.id,
    referenceNo: `${grnNo} / ${purchase.invoiceNo}`,
    debit: netTotal,
    credit: 0,
    paymentMethod: null,
    notes: `GRN received (${createdItems.length} line${createdItems.length > 1 ? "s" : ""})`,
    createdAt,
  });

  store.suppliers[supIdx] = {
    ...supplier,
    currentBalance: round2(supplier.currentBalance + netTotal),
  };

  persistStore(store);
  return { purchase, items: createdItems, mrpAlerts, controlledEntries };
}

export function createPurchaseReturn(input: {
  supplierId: string;
  purchaseId?: string | null;
  batchId: string;
  reason: "expiry" | "damage" | "wrong_item";
  returnSource: "sellable" | "non_sellable";
  qtySmallestUnit: number;
  creditAmount?: number;
  notes?: string | null;
  userId: string;
}): {
  purchaseReturn: PurchaseReturnRecord;
  controlledEntry: ControlledDrugRegisterRecord | null;
  newSupplierBalance: number;
} {
  const store = loadStore();
  const supIdx = store.suppliers.findIndex((s) => s.id === input.supplierId);
  if (supIdx === -1) throw new Error("SUPPLIER_NOT_FOUND");
  const supplier = store.suppliers[supIdx];

  const batchIdx = store.batches.findIndex((b) => b.id === input.batchId);
  if (batchIdx === -1) throw new Error("BATCH_NOT_FOUND");
  const batch = store.batches[batchIdx];

  const product = store.products.find((p) => p.id === batch.productId);
  if (!product) throw new Error("PRODUCT_NOT_FOUND");

  if (!Number.isInteger(input.qtySmallestUnit) || input.qtySmallestUnit <= 0) {
    throw new Error("INVALID_QTY");
  }

  // Rule 1: Negative stock block on both sellable and non-sellable pools
  if (input.returnSource === "sellable") {
    if (batch.qtySmallestUnit < input.qtySmallestUnit) {
      throw new Error("NEGATIVE_STOCK_BLOCKED");
    }
  } else {
    if (batch.nonSellableQty < input.qtySmallestUnit) {
      throw new Error("NEGATIVE_STOCK_BLOCKED");
    }
  }

  const openingControlledQty =
    product.isControlled && input.returnSource === "sellable"
      ? store.batches
          .filter((b) => b.productId === product.id)
          .reduce((sum, b) => sum + b.qtySmallestUnit, 0)
      : 0;

  store.batches[batchIdx] = {
    ...batch,
    qtySmallestUnit:
      input.returnSource === "sellable"
        ? batch.qtySmallestUnit - input.qtySmallestUnit
        : batch.qtySmallestUnit,
    nonSellableQty:
      input.returnSource === "non_sellable"
        ? batch.nonSellableQty - input.qtySmallestUnit
        : batch.nonSellableQty,
  };

  const creditAmount =
    input.creditAmount !== undefined && Number.isFinite(input.creditAmount) && input.creditAmount >= 0
      ? round2(input.creditAmount)
      : round2(input.qtySmallestUnit * batch.bonusAdjustedCost);

  const createdAt = nowIso();
  const returnRecord: PurchaseReturnRecord = {
    id: `pret-${crypto.randomUUID().slice(0, 8)}`,
    supplierId: supplier.id,
    purchaseId: input.purchaseId || null,
    batchId: batch.id,
    productId: product.id,
    reason: input.reason,
    returnSource: input.returnSource,
    qtySmallestUnit: input.qtySmallestUnit,
    creditAmount,
    notes: input.notes?.trim() || null,
    createdBy: input.userId,
    createdAt,
  };

  store.purchaseReturns.push(returnRecord);

  if (input.purchaseId) {
    const pIdx = store.purchases.findIndex(
      (p) => p.id === input.purchaseId && p.supplierId === supplier.id
    );
    if (pIdx >= 0) {
      store.purchases[pIdx] = {
        ...store.purchases[pIdx],
        status: "partial_return",
      };
    }
  }

  store.supplierLedger.push({
    id: `led-${crypto.randomUUID().slice(0, 8)}`,
    supplierId: supplier.id,
    entryDate: createdAt.slice(0, 10),
    entryType: "purchase_return",
    refId: returnRecord.id,
    referenceNo: `${batch.batchNo} (${input.reason})`,
    debit: 0,
    credit: creditAmount,
    paymentMethod: null,
    notes:
      input.notes?.trim() ||
      `Purchase return: ${product.brandName} · ${input.qtySmallestUnit} ${product.baseUnit} (${input.returnSource})`,
    createdAt,
  });

  const newBalance = round2(supplier.currentBalance - creditAmount);
  store.suppliers[supIdx] = {
    ...supplier,
    currentBalance: newBalance,
  };

  let controlledEntry: ControlledDrugRegisterRecord | null = null;
  if (product.isControlled && input.returnSource === "sellable") {
    const actor = store.users.find((u) => u.id === input.userId);
    controlledEntry = {
      id: `cdr-${crypto.randomUUID().slice(0, 8)}`,
      entryDate: createdAt.slice(0, 10),
      entryType: "correction",
      refNo: returnRecord.id,
      productId: product.id,
      batchNo: batch.batchNo,
      patientName: null,
      patientCnicOrPhone: null,
      doctorName: null,
      prescriptionRef: null,
      pharmacistLicenseNo: actor?.pharmacistLicenseNo || null,
      openingQty: openingControlledQty,
      inQty: 0,
      outQty: input.qtySmallestUnit,
      closingQty: openingControlledQty - input.qtySmallestUnit,
      parentEntryId: null,
      correctionReason: `Supplier purchase return (${input.reason})`,
      createdBy: input.userId,
      createdAt,
    };
    store.controlledDrugRegister.push(controlledEntry);
  }

  persistStore(store);
  return { purchaseReturn: returnRecord, controlledEntry, newSupplierBalance: newBalance };
}

export interface EnrichedLedgerEntry extends SupplierLedgerRecord {
  supplierName: string;
  runningBalance: number;
}

export function getSupplierLedgerAndReminders(supplierId?: string): {
  ledger: EnrichedLedgerEntry[];
  suppliers: EnrichedSupplier[];
  reminders: PaymentReminderItem[];
} {
  const store = loadStore();
  const { suppliers, reminders } = listSuppliersWithReminders();

  const sorted = [...store.supplierLedger].sort((a, b) => {
    const dateCmp = a.entryDate.localeCompare(b.entryDate);
    return dateCmp !== 0 ? dateCmp : a.createdAt.localeCompare(b.createdAt);
  });

  const runningBySupplier = new Map<string, number>();
  const enriched: EnrichedLedgerEntry[] = [];

  for (const entry of sorted) {
    const prev = runningBySupplier.get(entry.supplierId) ?? 0;
    const next = round2(prev + entry.debit - entry.credit);
    runningBySupplier.set(entry.supplierId, next);
    const sup = store.suppliers.find((s) => s.id === entry.supplierId);
    enriched.push({
      ...entry,
      supplierName: sup?.name || entry.supplierId,
      runningBalance: next,
    });
  }

  const filtered =
    supplierId && supplierId !== "all"
      ? enriched.filter((e) => e.supplierId === supplierId)
      : enriched;

  return {
    ledger: filtered.reverse(),
    suppliers,
    reminders:
      supplierId && supplierId !== "all"
        ? reminders.filter((r) => r.supplierId === supplierId)
        : reminders,
  };
}

export function recordSupplierPayment(input: {
  supplierId: string;
  purchaseId?: string | null;
  amount: number;
  paymentMethod: "cash" | "bank" | "cheque";
  referenceNo?: string | null;
  paymentDate: string;
  notes?: string | null;
}): {
  ledgerEntry: SupplierLedgerRecord;
  newSupplierBalance: number;
  updatedPurchaseIds: string[];
} {
  const store = loadStore();
  const supIdx = store.suppliers.findIndex((s) => s.id === input.supplierId);
  if (supIdx === -1) throw new Error("SUPPLIER_NOT_FOUND");
  const supplier = store.suppliers[supIdx];

  const amount = round2(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("INVALID_PAYMENT_AMOUNT");
  }

  const createdAt = nowIso();
  const paymentDate = /^\d{4}-\d{2}-\d{2}$/.test(input.paymentDate)
    ? input.paymentDate
    : createdAt.slice(0, 10);

  let remainingToAllocate = amount;
  const updatedPurchaseIds: string[] = [];

  const applyToPurchase = (pIdx: number) => {
    if (remainingToAllocate <= 0.001) return;
    const pur = store.purchases[pIdx];
    const outstanding = round2(pur.netTotal - pur.paidAmount);
    if (outstanding <= 0.01) return;
    const applied = Math.min(outstanding, remainingToAllocate);
    const nextPaid = round2(pur.paidAmount + applied);
    store.purchases[pIdx] = {
      ...pur,
      paidAmount: nextPaid,
      paymentStatus: nextPaid >= pur.netTotal - 0.01 ? "paid" : "partial",
    };
    remainingToAllocate = round2(remainingToAllocate - applied);
    updatedPurchaseIds.push(pur.id);
  };

  if (input.purchaseId) {
    const targetIdx = store.purchases.findIndex(
      (p) => p.id === input.purchaseId && p.supplierId === supplier.id
    );
    if (targetIdx >= 0) {
      applyToPurchase(targetIdx);
    }
  }

  // FIFO allocate any remaining payment across open invoices for this supplier
  if (remainingToAllocate > 0.001) {
    const openIndices = store.purchases
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p.supplierId === supplier.id && p.netTotal - p.paidAmount > 0.01)
      .sort((a, b) => a.p.dueDate.localeCompare(b.p.dueDate));

    for (const { i } of openIndices) {
      applyToPurchase(i);
    }
  }

  const ledgerEntry: SupplierLedgerRecord = {
    id: `led-${crypto.randomUUID().slice(0, 8)}`,
    supplierId: supplier.id,
    entryDate: paymentDate,
    entryType: "payment",
    refId: input.purchaseId || updatedPurchaseIds[0] || null,
    referenceNo: input.referenceNo?.trim() || `${input.paymentMethod.toUpperCase()}-PMT`,
    debit: 0,
    credit: amount,
    paymentMethod: input.paymentMethod,
    notes: input.notes?.trim() || `Supplier payment (${input.paymentMethod})`,
    createdAt,
  };

  store.supplierLedger.push(ledgerEntry);
  const newBalance = round2(supplier.currentBalance - amount);
  store.suppliers[supIdx] = {
    ...supplier,
    currentBalance: newBalance,
  };

  persistStore(store);
  return { ledgerEntry, newSupplierBalance: newBalance, updatedPurchaseIds };
}

