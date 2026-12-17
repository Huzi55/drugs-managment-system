import fs from "fs";
import path from "path";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import type {
  AuditLogRecord,
  BatchRecord,
  ExpiryPlanAction,
  PriceHistoryRecord,
  ProductBarcodeRecord,
  ProductRecord,
  RolePermissionRecord,
  SettingsRecord,
  SupplierRecord,
  UserRecord,
  UserRole,
} from "@/db/schema";
import { createStep2SeedData } from "@/db/seed";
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

  return {
    users: seededUsers,
    rolePermissions: seededPermissions,
    settings: seededSettings,
    auditLogs: seededAuditLogs,
    ...step2Seed,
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

        if (needsStep2Backfill) {
          const step2Seed = createStep2SeedData(nowIso());
          const upgraded: StoreState = {
            users: parsed.users,
            rolePermissions: parsed.rolePermissions || [],
            settings: parsed.settings,
            auditLogs: parsed.auditLogs,
            suppliers: parsed.suppliers || step2Seed.suppliers,
            products: parsed.products || step2Seed.products,
            productBarcodes: parsed.productBarcodes || step2Seed.productBarcodes,
            batches: parsed.batches || step2Seed.batches,
            priceHistory: parsed.priceHistory || step2Seed.priceHistory,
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
} {
  const store = loadStore();
  const products = computeProductEnrichment(store);
  const totalActiveSkus = products.filter((p) => p.isActive).length;
  const lowStockCount = products.filter((p) => p.isLowStock).length;

  const { counts } = getExpiryPlanItems();
  return {
    totalActiveSkus,
    lowStockCount,
    near15dCount: counts.near_15d,
    urgent7dCount: counts.urgent_7d,
    expiredCount: counts.expired,
  };
}
