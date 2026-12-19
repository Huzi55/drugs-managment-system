import fs from "fs";
import path from "path";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { DEFAULT_OWNER_PIN, SEEDED_DEFAULT_ACCOUNTS } from "@/lib/security-config";
import type {
  AuditLogRecord,
  BackupRecord,
  BatchRecord,
  CashMovementRecord,
  ControlledDrugRegisterRecord,
  CustomerCreditLedgerRecord,
  CustomerRecord,
  ExpiryPlanAction,
  ExpiryReturnClaimRecord,
  HeldBillRecord,
  PaymentMethod,
  PaymentRecord,
  PriceHistoryRecord,
  ProductBarcodeRecord,
  ProductRecord,
  PurchaseItemRecord,
  PurchaseOrderItemRecord,
  PurchaseOrderRecord,
  PurchaseRecord,
  PurchaseReturnRecord,
  RolePermissionRecord,
  SaleItemRecord,
  SaleRecord,
  SaleReturnItemRecord,
  SaleReturnRecord,
  SettingsRecord,
  ShiftRecord,
  StocktakeItemRecord,
  StocktakeRecord,
  SupplierLedgerRecord,
  SupplierRecord,
  UserRecord,
  UserRole,
  WhatsappReportLogRecord,
} from "@/db/schema";
import {
  type SqliteExecutor,
  type SqliteTx,
} from "@/db/sqlite";
import {
  getInitializedDb,
  readFullStoreStateFromTx,
  replaceAllTablesInTx,
  withInitializedSqliteTx,
} from "@/db/sqlite-persistence";
import {
  createStep2SeedData,
  createStep3SeedData,
  createStep4SeedData,
  createStep5SeedData,
  createStep6SeedData,
} from "@/db/seed";
import { calculateLooseUnitPrice } from "@/lib/currency";
import {
  buildFbrInvoiceNo,
  buildFbrQrPayload,
  computeFbrGst,
} from "@/lib/p2-helpers";
import { isSafePrescriptionImageUrl } from "@/lib/prescriptions";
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
  hasPermission,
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
import {
  allocateFefoBatchesForQty,
  computeEffectiveDiscountPct,
  computeSellingUnitPrice,
  getSaleUnitMultiplier,
  getScaledMrpForSaleUnit,
  resolveBatchEffectiveProduct,
  type SaleUnitLevel,
} from "@/lib/pos";
import { encryptStoreBackup } from "@/lib/backup-crypto";
import {
  getBackupsDir,
  getDataDir,
  isWithinBackupsDir,
} from "@/lib/runtime-secrets";
import {
  calculateLoyaltyPointsEarned,
  calculateLoyaltyPointsReversed,
  formatOwnerDailySummaryWhatsAppText,
  getPharmacyDateParts,
  isPastScheduledReportTime,
  isValidWhatsappRecipient,
  matchesPhoneQuery,
  normalizePhoneNumber,
  validateHeldBillCartItems,
  WALKIN_CUSTOMER_ID,
  WHATSAPP_RETRY_COOLDOWN_MS,
  type HeldCartLineInput,
  type OwnerDailySummaryData,
} from "@/lib/phase2-helpers";
import {
  isWhatsAppCloudConfigured,
  sendWhatsAppCloudText,
} from "@/lib/whatsapp-cloud";
import { formatMedicineLabel } from "@/lib/utils";

export { closeSqliteConnection } from "@/db/sqlite";
export { getBackupsDir, getDataDir } from "@/lib/runtime-secrets";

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
  shifts: ShiftRecord[];
  cashMovements: CashMovementRecord[];
  customers: CustomerRecord[];
  sales: SaleRecord[];
  saleItems: SaleItemRecord[];
  payments: PaymentRecord[];
  saleReturns: SaleReturnRecord[];
  saleReturnItems: SaleReturnItemRecord[];
  backups: BackupRecord[];
  stocktakes: StocktakeRecord[];
  stocktakeItems: StocktakeItemRecord[];
  expiryReturnClaims: ExpiryReturnClaimRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  purchaseOrderItems: PurchaseOrderItemRecord[];
  heldBills: HeldBillRecord[];
  whatsappReportLogs: WhatsappReportLogRecord[];
  customerCreditLedger: CustomerCreditLedgerRecord[];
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
    shopName: "Sherwani Drugs House",
    address: "Shop 14, Ground Floor, Gulberg III, Lahore",
    phone: "+92 42 35761234",
    drugSaleLicenseNo: "DSL-LHR-2026-0842",
    ntn: "42101-8892341-7",
    currency: "PKR",
    primaryExpiryAlertDays: 90,
    followupExpiryAlertDays: 30,
    returnPolicyDays: 7,
    maxCashierDiscountPct: 5,
    maxPharmacistDiscountPct: 10,
    loosePriceRounding: "nearest_1",
    receiptSize: "80mm",
    defaultLanguage: "en",
    moduleFbrEnabled: false,
    modulePrescriptionEnabled: false,
    moduleCreditEnabled: false,
    reorderSalesPeriodDays: 30,
    reorderTargetStockDays: 15,
    deadStockDays: 60,
    whatsappEnabled: false,
    whatsappOwnerNumber: null,
    whatsappReportTime: "23:00",
    loyaltyPointsPer100Pkr: 1,
    printerMode: "browser",
    printerHost: null,
    printerPort: 9100,
    autoOpenCashDrawer: true,
    fbrPosId: null,
    fbrGstRatePct: 0,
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
        primaryExpiryAlertDays: 90,
        followupExpiryAlertDays: 30,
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
  const step4Seed = createStep4SeedData(createdAt);
  const step5Seed = createStep5SeedData();
  const step6Seed = createStep6SeedData(createdAt);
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
    ...step4Seed,
    backups: step5Seed.backups,
    ...step6Seed,
    heldBills: [],
    whatsappReportLogs: [],
    customerCreditLedger: [],
  };
}

function normalizeLegacyStoreState(parsed: Partial<StoreState>): StoreState {
  const ts = nowIso();
  const base = createInitialState();
  const step2Seed = createStep2SeedData(ts);
  const step3Seed = createStep3SeedData(ts);
  const step4Seed = createStep4SeedData(ts);
  const step5Seed = createStep5SeedData();
  const step6Seed = createStep6SeedData(ts);

  const rawSettings = parsed.settings ?? base.settings;
  const upgradedSettings: SettingsRecord = {
    ...base.settings,
    ...rawSettings,
    id: "default",
    primaryExpiryAlertDays:
      rawSettings.primaryExpiryAlertDays === 15 &&
      rawSettings.followupExpiryAlertDays === 7
        ? 90
        : rawSettings.primaryExpiryAlertDays,
    followupExpiryAlertDays:
      rawSettings.primaryExpiryAlertDays === 15 &&
      rawSettings.followupExpiryAlertDays === 7
        ? 30
        : rawSettings.followupExpiryAlertDays,
    reorderSalesPeriodDays: rawSettings.reorderSalesPeriodDays ?? 30,
    reorderTargetStockDays: rawSettings.reorderTargetStockDays ?? 15,
    deadStockDays: rawSettings.deadStockDays ?? 60,
    whatsappEnabled: Boolean(rawSettings.whatsappEnabled),
    whatsappOwnerNumber: rawSettings.whatsappOwnerNumber ?? null,
    whatsappReportTime: rawSettings.whatsappReportTime || "23:00",
    loyaltyPointsPer100Pkr:
      typeof rawSettings.loyaltyPointsPer100Pkr === "number" &&
      Number.isFinite(rawSettings.loyaltyPointsPer100Pkr)
        ? Math.max(0, Math.floor(rawSettings.loyaltyPointsPer100Pkr))
        : 1,
    printerMode:
      rawSettings.printerMode === "escpos_network" ||
      rawSettings.printerMode === "escpos_windows_share" ||
      rawSettings.printerMode === "electron_ipc"
        ? rawSettings.printerMode
        : "browser",
    printerHost:
      typeof rawSettings.printerHost === "string" && rawSettings.printerHost.trim()
        ? rawSettings.printerHost.trim()
        : null,
    printerPort:
      typeof rawSettings.printerPort === "number" &&
      Number.isInteger(rawSettings.printerPort) &&
      rawSettings.printerPort >= 1 &&
      rawSettings.printerPort <= 65535
        ? rawSettings.printerPort
        : 9100,
    autoOpenCashDrawer:
      typeof rawSettings.autoOpenCashDrawer === "boolean"
        ? rawSettings.autoOpenCashDrawer
        : true,
    fbrPosId:
      typeof rawSettings.fbrPosId === "string" && rawSettings.fbrPosId.trim()
        ? rawSettings.fbrPosId.trim()
        : null,
    fbrGstRatePct:
      typeof rawSettings.fbrGstRatePct === "number" &&
      Number.isFinite(rawSettings.fbrGstRatePct)
        ? Math.min(25, Math.max(0, rawSettings.fbrGstRatePct))
        : 0,
  };

  const baseSuppliers = Array.isArray(parsed.suppliers) ? parsed.suppliers : step2Seed.suppliers;
  const suppliers = !Array.isArray(parsed.purchases)
    ? baseSuppliers.map((s) => ({
        ...s,
        currentBalance:
          s.currentBalance === 0 && step3Seed.supplierBalances[s.id] !== undefined
            ? step3Seed.supplierBalances[s.id]
            : s.currentBalance,
      }))
    : baseSuppliers;

  const existingPerms = Array.isArray(parsed.rolePermissions) ? parsed.rolePermissions : [];
  const permKeys = new Set(existingPerms.map((p) => `${p.role}:${p.permissionKey}`));
  const rolePermissions = [...existingPerms];
  const roles: UserRole[] = ["owner", "pharmacist", "cashier", "admin"];
  for (const role of roles) {
    for (const key of PERMISSION_KEYS) {
      if (!permKeys.has(`${role}:${key}`)) {
        rolePermissions.push({
          id: `perm-${role}-${key}`,
          role,
          permissionKey: key,
          allowed: DEFAULT_ROLE_PERMISSIONS[role][key],
          updatedAt: ts,
        });
      }
    }
  }

  return {
    users: Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : base.users,
    rolePermissions,
    settings: upgradedSettings,
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : base.auditLogs,
    suppliers,
    products: Array.isArray(parsed.products) ? parsed.products : step2Seed.products,
    productBarcodes: Array.isArray(parsed.productBarcodes)
      ? parsed.productBarcodes
      : step2Seed.productBarcodes,
    batches: Array.isArray(parsed.batches) ? parsed.batches : step2Seed.batches,
    priceHistory: Array.isArray(parsed.priceHistory) ? parsed.priceHistory : step2Seed.priceHistory,
    purchases: Array.isArray(parsed.purchases) ? parsed.purchases : step3Seed.purchases,
    purchaseItems: Array.isArray(parsed.purchaseItems)
      ? parsed.purchaseItems
      : step3Seed.purchaseItems,
    purchaseReturns: Array.isArray(parsed.purchaseReturns)
      ? parsed.purchaseReturns
      : step3Seed.purchaseReturns,
    supplierLedger: Array.isArray(parsed.supplierLedger)
      ? parsed.supplierLedger
      : step3Seed.supplierLedger,
    controlledDrugRegister: Array.isArray(parsed.controlledDrugRegister)
      ? parsed.controlledDrugRegister
      : step3Seed.controlledDrugRegister,
    shifts: Array.isArray(parsed.shifts) ? parsed.shifts : step4Seed.shifts,
    cashMovements: Array.isArray(parsed.cashMovements)
      ? parsed.cashMovements
      : step4Seed.cashMovements,
    customers: (Array.isArray(parsed.customers)
      ? parsed.customers
      : step4Seed.customers
    ).map((c) => ({
      ...c,
      loyaltyPoints:
        typeof c.loyaltyPoints === "number" && Number.isFinite(c.loyaltyPoints)
          ? Math.max(0, Math.floor(c.loyaltyPoints))
          : 0,
      regularMedsNotes: c.regularMedsNotes ?? null,
      updatedAt: c.updatedAt ?? c.createdAt,
    })),
    sales: Array.isArray(parsed.sales) ? parsed.sales : step4Seed.sales,
    saleItems: Array.isArray(parsed.saleItems) ? parsed.saleItems : step4Seed.saleItems,
    payments: Array.isArray(parsed.payments) ? parsed.payments : step4Seed.payments,
    saleReturns: Array.isArray(parsed.saleReturns) ? parsed.saleReturns : step4Seed.saleReturns,
    saleReturnItems: Array.isArray(parsed.saleReturnItems)
      ? parsed.saleReturnItems
      : step4Seed.saleReturnItems,
    backups: Array.isArray(parsed.backups) ? parsed.backups : step5Seed.backups,
    stocktakes: Array.isArray(parsed.stocktakes) ? parsed.stocktakes : step6Seed.stocktakes,
    stocktakeItems: Array.isArray(parsed.stocktakeItems)
      ? parsed.stocktakeItems
      : step6Seed.stocktakeItems,
    expiryReturnClaims: (Array.isArray(parsed.expiryReturnClaims)
      ? parsed.expiryReturnClaims
      : step6Seed.expiryReturnClaims
    ).map((c) => ({
      ...c,
      ledgerCredited: Boolean(c.ledgerCredited),
    })),
    purchaseOrders: Array.isArray(parsed.purchaseOrders)
      ? parsed.purchaseOrders
      : step6Seed.purchaseOrders,
    purchaseOrderItems: (Array.isArray(parsed.purchaseOrderItems)
      ? parsed.purchaseOrderItems
      : step6Seed.purchaseOrderItems
    ).map((item) => ({
      ...item,
      orderedQtySmallest: typeof item.orderedQtySmallest === "number" ? item.orderedQtySmallest : 0,
    })),
    heldBills: Array.isArray(parsed.heldBills) ? parsed.heldBills : [],
    whatsappReportLogs: Array.isArray(parsed.whatsappReportLogs) ? parsed.whatsappReportLogs : [],
    customerCreditLedger: Array.isArray(parsed.customerCreditLedger)
      ? parsed.customerCreditLedger
      : [],
  };
}

function getDb() {
  return getInitializedDb(createInitialState, normalizeLegacyStoreState);
}

function withTx<T>(fn: (tx: SqliteTx, sqlite: Parameters<Parameters<typeof withInitializedSqliteTx>[2]>[1]) => T): T {
  return withInitializedSqliteTx(createInitialState, normalizeLegacyStoreState, fn);
}

function loadStore(executor?: SqliteExecutor): StoreState {
  return readFullStoreStateFromTx(executor ?? getDb());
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
  return getDb()
    .select()
    .from(schema.users)
    .where(sql`lower(${schema.users.username}) = ${normalized}`)
    .get();
}

export function findUserById(id: string): UserRecord | undefined {
  return getDb().select().from(schema.users).where(eq(schema.users.id, id)).get();
}

export function listUsers(): PublicUser[] {
  return getDb().select().from(schema.users).all().map(toPublicUser);
}

export function createUserRecord(input: {
  name: string;
  username: string;
  password: string;
  role: UserRole;
  pharmacistLicenseNo?: string | null;
  pin?: string | null;
}): PublicUser {
  return withTx((tx) => {
    const normalizedUsername = input.username.trim().toLowerCase();
    const existing = tx
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(sql`lower(${schema.users.username}) = ${normalizedUsername}`)
      .get();
    if (existing) {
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

    tx.insert(schema.users).values(newUser).run();
    return toPublicUser(newUser);
  });
}

export function updateUserStatus(
  userId: string,
  isActive: boolean
): { previous: PublicUser; updated: PublicUser } {
  return withTx((tx) => {
    const existing = tx.select().from(schema.users).where(eq(schema.users.id, userId)).get();
    if (!existing) throw new Error("USER_NOT_FOUND");
    const previous = toPublicUser(existing);
    tx.update(schema.users).set({ isActive }).where(eq(schema.users.id, userId)).run();
    const updatedUser = { ...existing, isActive };
    return { previous, updated: toPublicUser(updatedUser) };
  });
}

export function getUserById(userId: string): PublicUser | null {
  const user = findUserById(userId);
  return user ? toPublicUser(user) : null;
}

export function updateUserPassword(userId: string, newPassword: string): PublicUser {
  return withTx((tx) => {
    const existing = tx.select().from(schema.users).where(eq(schema.users.id, userId)).get();
    if (!existing) throw new Error("USER_NOT_FOUND");
    const passwordHash = bcrypt.hashSync(newPassword, 10);
    tx.update(schema.users).set({ passwordHash }).where(eq(schema.users.id, userId)).run();
    return toPublicUser({ ...existing, passwordHash });
  });
}

export function updateUserRole(
  userId: string,
  role: UserRole,
  pharmacistLicenseNo?: string | null
): { previous: PublicUser; updated: PublicUser } {
  return withTx((tx) => {
    const existing = tx.select().from(schema.users).where(eq(schema.users.id, userId)).get();
    if (!existing) throw new Error("USER_NOT_FOUND");
    const previous = toPublicUser(existing);
    const nextLicense =
      pharmacistLicenseNo !== undefined
        ? pharmacistLicenseNo?.trim() || null
        : existing.pharmacistLicenseNo;
    tx.update(schema.users)
      .set({ role, pharmacistLicenseNo: nextLicense })
      .where(eq(schema.users.id, userId))
      .run();
    return {
      previous,
      updated: toPublicUser({ ...existing, role, pharmacistLicenseNo: nextLicense }),
    };
  });
}

export function updateOwnerPin(ownerUserId: string, newPin: string): PublicUser {
  return withTx((tx) => {
    const existing = tx
      .select()
      .from(schema.users)
      .where(and(eq(schema.users.id, ownerUserId), eq(schema.users.role, "owner")))
      .get();
    if (!existing) throw new Error("OWNER_NOT_FOUND");
    const pinHash = bcrypt.hashSync(newPin, 10);
    tx.update(schema.users).set({ pinHash }).where(eq(schema.users.id, ownerUserId)).run();
    return toPublicUser({ ...existing, pinHash });
  });
}

export function verifyAnyOwnerPin(pin: string): UserRecord | null {
  const owners = getDb()
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.role, "owner"), eq(schema.users.isActive, true)))
    .all();
  for (const owner of owners) {
    if (owner.pinHash && bcrypt.compareSync(pin, owner.pinHash)) {
      return owner;
    }
  }
  return null;
}

export function detectDefaultCredentials(): {
  hasDefaultPassword: boolean;
  hasDefaultOwnerPin: boolean;
  flaggedUsernames: string[];
  hasAnyWarning: boolean;
} {
  const activeUsers = getDb()
    .select()
    .from(schema.users)
    .where(eq(schema.users.isActive, true))
    .all();

  const defaultPassByUsername = new Map(
    SEEDED_DEFAULT_ACCOUNTS.map((acc) => [acc.username, acc.password])
  );

  const flaggedUsernames: string[] = [];
  let hasDefaultOwnerPin = false;

  for (const user of activeUsers) {
    const defaultPassword = defaultPassByUsername.get(user.username);
    if (defaultPassword && bcrypt.compareSync(defaultPassword, user.passwordHash)) {
      flaggedUsernames.push(user.username);
    }
    if (
      user.role === "owner" &&
      user.pinHash &&
      bcrypt.compareSync(DEFAULT_OWNER_PIN, user.pinHash)
    ) {
      hasDefaultOwnerPin = true;
    }
  }

  const hasDefaultPassword = flaggedUsernames.length > 0;
  return {
    hasDefaultPassword,
    hasDefaultOwnerPin,
    flaggedUsernames,
    hasAnyWarning: hasDefaultPassword || hasDefaultOwnerPin,
  };
}

export function getRolePermissionsMap(role: UserRole): Record<string, boolean> {
  const rows = getDb()
    .select()
    .from(schema.rolePermissions)
    .where(eq(schema.rolePermissions.role, role))
    .all();
  const byKey = new Map(rows.map((rp) => [rp.permissionKey, rp.allowed]));
  const map: Record<string, boolean> = {};
  for (const key of PERMISSION_KEYS) {
    const lock = isPermissionLocked(role, key);
    if (lock.locked) {
      map[key] = Boolean(lock.enforcedValue);
      continue;
    }
    const found = byKey.get(key);
    map[key] = found !== undefined ? found : DEFAULT_ROLE_PERMISSIONS[role][key];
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

  return withTx((tx) => {
    const existing = tx
      .select()
      .from(schema.rolePermissions)
      .where(
        and(
          eq(schema.rolePermissions.role, role),
          eq(schema.rolePermissions.permissionKey, permissionKey)
        )
      )
      .get();

    const oldAllowed = existing ? existing.allowed : DEFAULT_ROLE_PERMISSIONS[role][permissionKey];
    const updatedAt = nowIso();
    if (existing) {
      tx.update(schema.rolePermissions)
        .set({ allowed, updatedAt })
        .where(eq(schema.rolePermissions.id, existing.id))
        .run();
    } else {
      tx.insert(schema.rolePermissions)
        .values({
          id: `perm-${role}-${permissionKey}`,
          role,
          permissionKey,
          allowed,
          updatedAt,
        })
        .run();
    }
    return { oldAllowed, newAllowed: allowed };
  });
}

export function getSettings(): SettingsRecord {
  const row = getDb().select().from(schema.settings).limit(1).get();
  if (!row) throw new Error("SETTINGS_NOT_FOUND");
  if (
    row.shopName === "Al-Shifa Medicos & Pharmacy" ||
    row.shopName === "MedCore Pharmacy"
  ) {
    const updatedShopName = "Sherwani Drugs House";
    getDb()
      .update(schema.settings)
      .set({ shopName: updatedShopName })
      .where(eq(schema.settings.id, row.id))
      .run();
    return { ...row, shopName: updatedShopName };
  }
  return { ...row };
}

export function updateSettingsRecord(
  patch: Partial<Omit<SettingsRecord, "id" | "updatedAt">>
): { previous: SettingsRecord; updated: SettingsRecord } {
  return withTx((tx) => {
    const previous = tx.select().from(schema.settings).limit(1).get();
    if (!previous) throw new Error("SETTINGS_NOT_FOUND");
    const updated: SettingsRecord = {
      ...previous,
      ...patch,
      id: "default",
      updatedAt: nowIso(),
    };
    if (updated.followupExpiryAlertDays >= updated.primaryExpiryAlertDays) {
      throw new Error("INVALID_EXPIRY_ALERT_ORDER");
    }
    tx.update(schema.settings).set(updated).where(eq(schema.settings.id, previous.id)).run();
    return { previous: { ...previous }, updated: { ...updated } };
  });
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
  return withTx((tx) => {
    const record: AuditLogRecord = {
      id: `aud-${crypto.randomUUID().slice(0, 12)}`,
      userId: entry.userId,
      username: entry.username,
      role: entry.role,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      oldValue:
        entry.oldValue !== undefined && entry.oldValue !== null
          ? JSON.stringify(entry.oldValue)
          : null,
      newValue:
        entry.newValue !== undefined && entry.newValue !== null
          ? JSON.stringify(entry.newValue)
          : null,
      overrideByUserId: entry.overrideByUserId || null,
      overrideByName: entry.overrideByName || null,
      reason: entry.reason || null,
      createdAt: nowIso(),
    };
    tx.insert(schema.auditLogs).values(record).run();
    return record;
  });
}

export function listAuditLogs(filters?: {
  role?: string;
  action?: string;
  search?: string;
  limit?: number;
}): AuditLogRecord[] {
  let rows = getDb()
    .select()
    .from(schema.auditLogs)
    .orderBy(desc(schema.auditLogs.createdAt))
    .all();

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
  return getDb().select().from(schema.suppliers).all();
}

export function findOrCreateSupplierByName(name: string): SupplierRecord {
  return withTx((tx) => {
    const clean = name.trim();
    const existing = tx
      .select()
      .from(schema.suppliers)
      .where(sql`lower(${schema.suppliers.name}) = ${clean.toLowerCase()}`)
      .get();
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
    tx.insert(schema.suppliers).values(created).run();
    return created;
  });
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

export function listProductCategories(): string[] {
  const rows = getDb()
    .selectDistinct({ category: schema.products.category })
    .from(schema.products)
    .orderBy(schema.products.category)
    .all();
  return rows.map((r) => r.category).filter(Boolean);
}

function enrichSelectedProducts(
  productRows: ProductRecord[],
  rounding: SettingsRecord["loosePriceRounding"]
): EnrichedProduct[] {
  if (productRows.length === 0) return [];
  const db = getDb();
  const now = new Date();
  const productIds = productRows.map((p) => p.id);

  // Chunk inArray parameters to stay well below SQLite's bind parameter limit (999)
  const chunkIds = <T,>(arr: T[], size = 500): T[][] => {
    const out: T[][] = [];
    for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
    return out;
  };

  const barcodesByProduct = new Map<string, ProductBarcodeRecord[]>();
  const batchesByProduct = new Map<string, BatchRecord[]>();

  for (const idChunk of chunkIds(productIds)) {
    const bcRows = db
      .select()
      .from(schema.productBarcodes)
      .where(inArray(schema.productBarcodes.productId, idChunk))
      .all();
    for (const bc of bcRows) {
      const list = barcodesByProduct.get(bc.productId);
      if (list) list.push(bc);
      else barcodesByProduct.set(bc.productId, [bc]);
    }

    const batchRows = db
      .select()
      .from(schema.batches)
      .where(inArray(schema.batches.productId, idChunk))
      .all();
    for (const b of batchRows) {
      const list = batchesByProduct.get(b.productId);
      if (list) list.push(b);
      else batchesByProduct.set(b.productId, [b]);
    }
  }

  // Fetch same-generic substitute candidates only for the matched generic formulas
  const targetGenerics = Array.from(
    new Set(productRows.map((p) => p.genericFormula.trim().toLowerCase()).filter(Boolean))
  );
  const substituteCandidatesByKey = new Map<string, SubstituteSummary[]>();

  if (targetGenerics.length > 0 && targetGenerics.length <= 400) {
    const candidateRows: ProductRecord[] = [];
    for (const gChunk of chunkIds(targetGenerics, 200)) {
      const rows = db
        .select()
        .from(schema.products)
        .where(
          and(
            eq(schema.products.isActive, true),
            inArray(sql`lower(${schema.products.genericFormula})`, gChunk)
          )
        )
        .all();
      candidateRows.push(...rows);
    }

    const candidateStockMap = new Map<string, number>();
    const missingBatchIds = candidateRows
      .map((c) => c.id)
      .filter((id) => !batchesByProduct.has(id));

    for (const idChunk of chunkIds(missingBatchIds)) {
      const rows = db
        .select({
          productId: schema.batches.productId,
          expiryDate: schema.batches.expiryDate,
          qtySmallestUnit: schema.batches.qtySmallestUnit,
        })
        .from(schema.batches)
        .where(inArray(schema.batches.productId, idChunk))
        .all();
      for (const row of rows) {
        if (getDaysUntilExpiry(row.expiryDate, now) > 0) {
          candidateStockMap.set(
            row.productId,
            (candidateStockMap.get(row.productId) ?? 0) + row.qtySmallestUnit
          );
        }
      }
    }

    for (const c of candidateRows) {
      let stock = candidateStockMap.get(c.id);
      if (stock === undefined) {
        const existingBatches = batchesByProduct.get(c.id) ?? [];
        stock = 0;
        for (const b of existingBatches) {
          if (getDaysUntilExpiry(b.expiryDate, now) > 0) {
            stock += b.qtySmallestUnit;
          }
        }
      }
      const key = `${c.genericFormula.trim().toLowerCase()}||${c.strength.trim().toLowerCase()}`;
      const summary: SubstituteSummary = {
        id: c.id,
        brandName: c.brandName,
        genericFormula: c.genericFormula,
        strength: c.strength,
        manufacturer: c.manufacturer,
        mrp: c.mrp,
        boxPrice: c.boxPrice,
        stripPrice: c.stripPrice,
        looseUnitPrice: c.looseAllowed ? calculateLooseUnitPrice(c.mrp, c.boxSize, rounding) : 0,
        sellableStock: stock,
      };
      const list = substituteCandidatesByKey.get(key);
      if (list) list.push(summary);
      else substituteCandidatesByKey.set(key, [summary]);
    }
  } else {
    // Fallback O(N) grouping for large unfiltered scans
    for (const p of productRows) {
      if (!p.isActive) continue;
      const productBatches = batchesByProduct.get(p.id) ?? [];
      let stock = 0;
      for (const b of productBatches) {
        if (getDaysUntilExpiry(b.expiryDate, now) > 0) stock += b.qtySmallestUnit;
      }
      const key = `${p.genericFormula.trim().toLowerCase()}||${p.strength.trim().toLowerCase()}`;
      const summary: SubstituteSummary = {
        id: p.id,
        brandName: p.brandName,
        genericFormula: p.genericFormula,
        strength: p.strength,
        manufacturer: p.manufacturer,
        mrp: p.mrp,
        boxPrice: p.boxPrice,
        stripPrice: p.stripPrice,
        looseUnitPrice: p.looseAllowed ? calculateLooseUnitPrice(p.mrp, p.boxSize, rounding) : 0,
        sellableStock: stock,
      };
      const list = substituteCandidatesByKey.get(key);
      if (list) list.push(summary);
      else substituteCandidatesByKey.set(key, [summary]);
    }
  }

  return productRows.map((p) => {
    const barcodes = (barcodesByProduct.get(p.id) ?? [])
      .slice()
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
      .map((b) => b.barcode);
    const productBatches = batchesByProduct.get(p.id) ?? [];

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
    const key = `${p.genericFormula.trim().toLowerCase()}||${p.strength.trim().toLowerCase()}`;
    const substitutes = (substituteCandidatesByKey.get(key) ?? []).filter(
      (other) => other.id !== p.id
    );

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
  limit?: number;
}): EnrichedProduct[] {
  const db = getDb();
  const settings = getSettings();
  const conditions = [];

  if (filters?.category && filters.category !== "all") {
    conditions.push(eq(schema.products.category, filters.category));
  }
  if (filters?.controlledOnly) {
    conditions.push(eq(schema.products.isControlled, true));
  }
  if (filters?.rxOnly) {
    conditions.push(eq(schema.products.rxRequired, true));
  }

  const rawSearch = filters?.search?.trim() || "";
  if (rawSearch) {
    const qLower = rawSearch.toLowerCase();
    const pattern = `%${qLower}%`;

    // Fast path: check exact barcode match first via UNIQUE index (NFR-3 < 1s)
    const exactBarcodeRow = db
      .select({ productId: schema.productBarcodes.productId })
      .from(schema.productBarcodes)
      .where(eq(schema.productBarcodes.barcode, rawSearch))
      .get();

    const matchedBarcodeIds = exactBarcodeRow
      ? [exactBarcodeRow.productId]
      : db
          .select({ productId: schema.productBarcodes.productId })
          .from(schema.productBarcodes)
          .where(sql`lower(${schema.productBarcodes.barcode}) LIKE ${pattern}`)
          .limit(50)
          .all()
          .map((r) => r.productId);

    if (exactBarcodeRow && matchedBarcodeIds.length === 1 && !filters?.lowStockOnly) {
      const exactCond =
        conditions.length > 0
          ? and(...conditions, eq(schema.products.id, exactBarcodeRow.productId))
          : eq(schema.products.id, exactBarcodeRow.productId);
      const exactRows = db.select().from(schema.products).where(exactCond).limit(1).all();
      if (exactRows.length > 0) {
        return enrichSelectedProducts(exactRows, settings.loosePriceRounding);
      }
    }

    const textSearchCond = sql`(
      lower(${schema.products.brandName}) LIKE ${pattern} OR
      lower(${schema.products.genericFormula}) LIKE ${pattern} OR
      lower(${schema.products.strength}) LIKE ${pattern} OR
      lower(${schema.products.manufacturer}) LIKE ${pattern} OR
      lower(${schema.products.category}) LIKE ${pattern} OR
      lower(COALESCE(${schema.products.searchAliases}, '')) LIKE ${pattern} OR
      lower(COALESCE(${schema.products.rackLocation}, '')) LIKE ${pattern}
    )`;

    if (matchedBarcodeIds.length > 0) {
      conditions.push(
        sql`(${textSearchCond} OR ${inArray(schema.products.id, matchedBarcodeIds)})`
      );
    } else {
      conditions.push(textSearchCond);
    }
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const safeLimit =
    typeof filters?.limit === "number" && Number.isFinite(filters.limit) && filters.limit > 0
      ? Math.min(Math.floor(filters.limit), 5000)
      : undefined;

  let query = db.select().from(schema.products).where(whereClause).$dynamic();
  if (safeLimit !== undefined && !filters?.lowStockOnly) {
    query = query.limit(safeLimit);
  }
  const productRows = query.all();

  let enriched = enrichSelectedProducts(productRows, settings.loosePriceRounding);
  if (filters?.lowStockOnly) {
    enriched = enriched.filter((p) => p.isLowStock);
    if (safeLimit !== undefined) {
      enriched = enriched.slice(0, safeLimit);
    }
  }
  return enriched;
}

export function findProductById(id: string): ProductRecord | undefined {
  return getDb().select().from(schema.products).where(eq(schema.products.id, id)).get();
}

export function isBarcodeTaken(
  barcode: string,
  excludeProductId?: string,
  executor?: SqliteExecutor
): boolean {
  const clean = barcode.trim();
  if (!clean) return false;
  const db = executor ?? getDb();
  const rows = db
    .select({ productId: schema.productBarcodes.productId })
    .from(schema.productBarcodes)
    .where(eq(schema.productBarcodes.barcode, clean))
    .all();
  return rows.some((b) => b.productId !== excludeProductId);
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
  if (input.stripPrice > maxStripMrp + 0.001) {
    return `Rule 5 violation: Strip price (${input.stripPrice}) cannot exceed MRP per strip (${maxStripMrp.toFixed(2)}).`;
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
  return withTx((tx) => {
    const safeStripSize = Math.max(1, Math.floor(input.stripSize));
    const safeBoxSize = Math.max(1, Math.floor(input.boxSize));
    const priceErr = validateProductPrices({
      mrp: input.mrp,
      boxPrice: input.boxPrice,
      stripPrice: input.stripPrice,
      boxSize: safeBoxSize,
      stripSize: safeStripSize,
    });
    if (priceErr) {
      throw new Error(`PRICE_VALIDATION:${priceErr}`);
    }

    const cleanBarcodes = Array.from(
      new Set((input.barcodes || []).map((b) => b.trim()).filter(Boolean))
    );

    for (const bc of cleanBarcodes) {
      if (isBarcodeTaken(bc, undefined, tx)) {
        throw new Error(`BARCODE_EXISTS:${bc}`);
      }
    }

    const looseAllowed = isDosageFormLooseLocked(input.dosageForm)
      ? false
      : Boolean(input.looseAllowed);

    const product: ProductRecord = {
      id: `prd-${crypto.randomUUID().slice(0, 8)}`,
      brandName: input.brandName.trim(),
      genericFormula: input.genericFormula.trim(),
      strength: input.strength.trim(),
      dosageForm: input.dosageForm.trim(),
      manufacturer: input.manufacturer.trim(),
      category: input.category.trim(),
      baseUnit: (input.baseUnit || "tablet").trim(),
      stripSize: safeStripSize,
      boxSize: safeBoxSize,
      mrp: input.mrp,
      stripPrice: input.stripPrice,
      boxPrice: input.boxPrice,
      looseAllowed,
      isControlled: Boolean(input.isControlled),
      drapSchedule: input.isControlled ? input.drapSchedule?.trim() || "DRAP Controlled" : null,
      rxRequired: Boolean(input.rxRequired || input.isControlled),
      reorderLevel: Math.max(0, Math.floor(input.reorderLevel)),
      reorderQty: Math.max(1, Math.floor(input.reorderQty)),
      rackLocation: input.rackLocation?.trim() || null,
      searchAliases: input.searchAliases?.trim() || null,
      isActive: true,
      createdAt: nowIso(),
    };

    tx.insert(schema.products).values(product).run();
    const barcodeRows: ProductBarcodeRecord[] = cleanBarcodes.map((barcode, index) => ({
      id: `bc-${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      barcode,
      isPrimary: index === 0,
    }));
    if (barcodeRows.length > 0) {
      tx.insert(schema.productBarcodes).values(barcodeRows).run();
    }

    const enriched = computeProductEnrichment(loadStore(tx)).find((p) => p.id === product.id);
    if (!enriched) throw new Error("PRODUCT_NOT_FOUND");
    return enriched;
  });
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
  return withTx((tx) => {
    const previous = tx
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, productId))
      .get();
    if (!previous) throw new Error("PRODUCT_NOT_FOUND");

    const nextDosageForm =
      patch.dosageForm !== undefined ? patch.dosageForm.trim() : previous.dosageForm;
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
        if (isBarcodeTaken(bc, productId, tx)) {
          throw new Error(`BARCODE_EXISTS:${bc}`);
        }
      }
      tx.delete(schema.productBarcodes)
        .where(eq(schema.productBarcodes.productId, productId))
        .run();
      if (cleanBarcodes.length > 0) {
        tx.insert(schema.productBarcodes)
          .values(
            cleanBarcodes.map((barcode, index) => ({
              id: `bc-${crypto.randomUUID().slice(0, 8)}`,
              productId,
              barcode,
              isPrimary: index === 0,
            }))
          )
          .run();
      }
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
          ? patch.drapSchedule?.trim() || "DRAP Controlled"
          : previous.drapSchedule || "DRAP Controlled"
        : null,
      rxRequired:
        nextControlled ||
        (patch.rxRequired !== undefined ? Boolean(patch.rxRequired) : previous.rxRequired),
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

    tx.update(schema.products)
      .set(updatedProduct)
      .where(eq(schema.products.id, productId))
      .run();

    if (priceChanged) {
      tx.insert(schema.priceHistory)
        .values({
          id: `ph-${crypto.randomUUID().slice(0, 8)}`,
          productId,
          oldMrp: previous.mrp,
          newMrp: nextMrp,
          oldSellingPrice: previous.boxPrice,
          newSellingPrice: nextBoxPrice,
          changedByUserId,
          createdAt: nowIso(),
        })
        .run();
    }

    const enriched = computeProductEnrichment(loadStore(tx)).find((p) => p.id === productId);
    if (!enriched) throw new Error("PRODUCT_NOT_FOUND");
    return { previous: { ...previous }, updated: enriched, priceChanged };
  });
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
  const db = getDb();
  const now = new Date();
  const settingsRow = db.select().from(schema.settings).limit(1).get();
  if (!settingsRow) throw new Error("SETTINGS_NOT_FOUND");

  const batchRows = filters?.productId
    ? db
        .select()
        .from(schema.batches)
        .where(eq(schema.batches.productId, filters.productId))
        .orderBy(asc(schema.batches.expiryDate))
        .all()
    : db.select().from(schema.batches).orderBy(asc(schema.batches.expiryDate)).all();

  const productRows = filters?.productId
    ? db.select().from(schema.products).where(eq(schema.products.id, filters.productId)).all()
    : db.select().from(schema.products).all();

  const supplierRows = db.select().from(schema.suppliers).all();
  const productsById = new Map(productRows.map((p) => [p.id, p]));
  const suppliersById = new Map(supplierRows.map((s) => [s.id, s]));

  let rows: EnrichedBatch[] = batchRows.map((b) => {
    const product = productsById.get(b.productId);
    const supplier = b.supplierId ? suppliersById.get(b.supplierId) : undefined;
    const daysRemaining = getDaysUntilExpiry(b.expiryDate, now);
    const expiryStatus = getExpiryStatus(b.expiryDate, settingsRow, now);
    const suggestedAction = suggestExpiryPlanAction(
      daysRemaining,
      supplier?.expiryReturnDays,
      settingsRow.followupExpiryAlertDays
    );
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

  if (filters?.status && filters.status !== "all") {
    if (filters.status === "alerts") {
      rows = rows.filter((r) => r.expiryStatus !== "ok");
    } else {
      rows = rows.filter((r) => r.expiryStatus === filters.status);
    }
  }

  const batchesByProduct = new Map<string, BatchRecord[]>();
  for (const b of batchRows) {
    const list = batchesByProduct.get(b.productId);
    if (list) list.push(b);
    else batchesByProduct.set(b.productId, [b]);
  }

  const fefoBatchIdsByProduct: Record<string, string[]> = {};
  for (const p of productRows) {
    const pBatches = batchesByProduct.get(p.id) ?? [];
    fefoBatchIdsByProduct[p.id] = getFefoBatches(pBatches, p.id, now).map((b) => b.id);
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
  return withTx((tx) => {
    const product = tx
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, input.productId))
      .get();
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

    tx.insert(schema.batches).values(batch).run();
    return batch;
  });
}

export interface ProductImportRowInput {
  brandName: string;
  genericFormula: string;
  strength: string;
  dosageForm: string;
  manufacturer: string;
  category: string;
  stripSize: number;
  boxSize: number;
  mrp: number;
  boxPrice: number;
  stripPrice: number;
  looseAllowed: boolean;
  isControlled: boolean;
  drapSchedule: string | null;
  rxRequired: boolean;
  barcodes: string[];
  reorderLevel: number;
  batchNo: string;
  expiryDate: string;
  qtySmallestUnit: number;
  purchaseRate: number;
  supplierName: string;
  searchAliases?: string | null;
}

export function importProductsMigration(
  rows: ProductImportRowInput[],
  audit?: {
    userId: string;
    username: string;
    role: UserRole;
    fileName: string;
    totalRows: number;
    errorCount: number;
  }
): { importedCount: number; productIds: string[] } {
  return withTx((tx) => {
    const productIds: string[] = [];
    const supplierCache = new Map<string, SupplierRecord>();

    for (const row of rows) {
      const safeStripSize = Math.max(1, Math.floor(row.stripSize));
      const safeBoxSize = Math.max(1, Math.floor(row.boxSize));
      const priceErr = validateProductPrices({
        mrp: row.mrp,
        boxPrice: row.boxPrice,
        stripPrice: row.stripPrice,
        boxSize: safeBoxSize,
        stripSize: safeStripSize,
      });
      if (priceErr) {
        throw new Error(`PRICE_VALIDATION:${priceErr}`);
      }

      const cleanBarcodes = Array.from(
        new Set((row.barcodes || []).map((b) => b.trim()).filter(Boolean))
      );
      for (const bc of cleanBarcodes) {
        if (isBarcodeTaken(bc, undefined, tx)) {
          throw new Error(`BARCODE_EXISTS:${bc}`);
        }
      }

      const looseAllowed = isDosageFormLooseLocked(row.dosageForm)
        ? false
        : Boolean(row.looseAllowed);

      const product: ProductRecord = {
        id: `prd-${crypto.randomUUID().slice(0, 8)}`,
        brandName: row.brandName.trim(),
        genericFormula: row.genericFormula.trim(),
        strength: row.strength.trim(),
        dosageForm: row.dosageForm.trim(),
        manufacturer: row.manufacturer.trim(),
        category: row.category.trim(),
        baseUnit: "tablet",
        stripSize: safeStripSize,
        boxSize: safeBoxSize,
        mrp: row.mrp,
        stripPrice: row.stripPrice,
        boxPrice: row.boxPrice,
        looseAllowed,
        isControlled: Boolean(row.isControlled),
        drapSchedule: row.isControlled ? row.drapSchedule?.trim() || "DRAP Controlled" : null,
        rxRequired: Boolean(row.rxRequired || row.isControlled),
        reorderLevel: Math.max(0, Math.floor(row.reorderLevel)),
        reorderQty: Math.max(row.reorderLevel * 2, safeBoxSize, 1),
        rackLocation: null,
        searchAliases: row.searchAliases?.trim() || null,
        isActive: true,
        createdAt: nowIso(),
      };
      tx.insert(schema.products).values(product).run();
      productIds.push(product.id);

      if (cleanBarcodes.length > 0) {
        const barcodeRows: ProductBarcodeRecord[] = cleanBarcodes.map((barcode, index) => ({
          id: `bc-${crypto.randomUUID().slice(0, 8)}`,
          productId: product.id,
          barcode,
          isPrimary: index === 0,
        }));
        tx.insert(schema.productBarcodes).values(barcodeRows).run();
      }

      if (row.batchNo && row.qtySmallestUnit > 0) {
        if (!Number.isInteger(row.qtySmallestUnit) || row.qtySmallestUnit < 0) {
          throw new Error("INVALID_QTY");
        }
        let supplierId: string | null = null;
        const cleanSupplier = row.supplierName.trim();
        if (cleanSupplier) {
          const key = cleanSupplier.toLowerCase();
          let supplier = supplierCache.get(key);
          if (!supplier) {
            const existing = tx
              .select()
              .from(schema.suppliers)
              .where(sql`lower(${schema.suppliers.name}) = ${key}`)
              .get();
            if (existing) {
              supplier = existing;
            } else {
              supplier = {
                id: `sup-${crypto.randomUUID().slice(0, 8)}`,
                name: cleanSupplier,
                phone: "—",
                address: null,
                creditDays: 15,
                expiryReturnDays: 30,
                openingBalance: 0,
                currentBalance: 0,
                createdAt: nowIso(),
              };
              tx.insert(schema.suppliers).values(supplier).run();
            }
            supplierCache.set(key, supplier);
          }
          supplierId = supplier.id;
        }

        const batch: BatchRecord = {
          id: `bat-${crypto.randomUUID().slice(0, 8)}`,
          productId: product.id,
          batchNo: row.batchNo.trim(),
          expiryDate: row.expiryDate.slice(0, 10),
          purchaseRate: row.purchaseRate,
          bonusAdjustedCost: row.purchaseRate,
          mrp: row.mrp,
          qtySmallestUnit: row.qtySmallestUnit,
          nonSellableQty: 0,
          supplierId,
          expiryPlanAction: null,
          expiryPlanUpdatedAt: null,
          createdAt: nowIso(),
        };
        tx.insert(schema.batches).values(batch).run();
      }
    }

    if (audit) {
      tx.insert(schema.auditLogs)
        .values({
          id: `aud-${crypto.randomUUID().slice(0, 12)}`,
          userId: audit.userId,
          username: audit.username,
          role: audit.role,
          action: "PRODUCTS_BULK_IMPORTED",
          entityType: "product",
          entityId: "bulk_import",
          oldValue: null,
          newValue: JSON.stringify({
            fileName: audit.fileName,
            totalRows: audit.totalRows,
            importedCount: productIds.length,
            errorCount: audit.errorCount,
          }),
          overrideByUserId: null,
          overrideByName: null,
          reason: `Bulk imported ${productIds.length} products from ${audit.fileName}`,
          createdAt: nowIso(),
        })
        .run();
    }

    return { importedCount: productIds.length, productIds };
  });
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
  return withTx((tx) => {
    const batch = tx
      .select()
      .from(schema.batches)
      .where(eq(schema.batches.id, input.batchId))
      .get();
    if (!batch) throw new Error("BATCH_NOT_FOUND");

    const product = tx
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, batch.productId))
      .get();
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
    tx.update(schema.batches)
      .set({ qtySmallestUnit: newQty, nonSellableQty: newNonSellable })
      .where(eq(schema.batches.id, batch.id))
      .run();

    return { batch: updated, product, oldQty, newQty, oldNonSellable, newNonSellable };
  });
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
  return withTx((tx) => {
    const existing = tx
      .select()
      .from(schema.batches)
      .where(eq(schema.batches.id, batchId))
      .get();
    if (!existing) throw new Error("BATCH_NOT_FOUND");
    const previousAction = existing.expiryPlanAction ?? null;
    const expiryPlanUpdatedAt = nowIso();
    const updated: BatchRecord = {
      ...existing,
      expiryPlanAction: action,
      expiryPlanUpdatedAt,
    };
    tx.update(schema.batches)
      .set({ expiryPlanAction: action, expiryPlanUpdatedAt })
      .where(eq(schema.batches.id, batchId))
      .run();
    return { previousAction, batch: updated };
  });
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
  activeShiftOpen: boolean;
  activeShiftOpenedBy: string | null;
  activeShiftOpeningCash: number;
  todayNetSales: number;
  todayBillsCount: number;
  todayReturnsTotal: number;
  todayReturnsCount: number;
  backupAlertActive: boolean;
  backupAlertReason: string | null;
  lastSuccessfulBackupAt: string | null;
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

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const openShift = store.shifts.find((s) => s.status === "open") || null;
  const openedByUser = openShift
    ? store.users.find((u) => u.id === openShift.openedByUserId)
    : null;

  const todayCompletedSales = store.sales.filter(
    (s) => s.status === "completed" && s.createdAt.slice(0, 10) === todayPrefix
  );
  const todayNetSales = round2(
    todayCompletedSales.reduce((sum, s) => sum + s.netTotal, 0)
  );
  const todayReturns = store.saleReturns.filter(
    (r) => r.createdAt.slice(0, 10) === todayPrefix
  );
  const todayReturnsTotal = round2(
    todayReturns.reduce((sum, r) => sum + r.refundAmount, 0)
  );

  const backupAlert = evaluateBackupHealth(store.backups);
  scheduleDailyAutoBackupCheck();

  return {
    totalActiveSkus,
    lowStockCount,
    near15dCount: counts.near_15d,
    urgent7dCount: counts.urgent_7d,
    expiredCount: counts.expired,
    overduePaymentsCount,
    dueSoonPaymentsCount,
    totalSupplierPayable,
    activeShiftOpen: Boolean(openShift),
    activeShiftOpenedBy: openedByUser?.name || null,
    activeShiftOpeningCash: openShift?.openingCash ?? 0,
    todayNetSales,
    todayBillsCount: todayCompletedSales.length,
    todayReturnsTotal,
    todayReturnsCount: todayReturns.length,
    backupAlertActive: backupAlert.active,
    backupAlertReason: backupAlert.reason,
    lastSuccessfulBackupAt: backupAlert.lastSuccessAt,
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
  return withTx((tx) => {
    const cleanName = input.name.trim();
    if (!cleanName) throw new Error("SUPPLIER_NAME_REQUIRED");
    const dup = tx
      .select({ id: schema.suppliers.id })
      .from(schema.suppliers)
      .where(sql`lower(${schema.suppliers.name}) = ${cleanName.toLowerCase()}`)
      .get();
    if (dup) {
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

    tx.insert(schema.suppliers).values(supplier).run();

    if (opening > 0) {
      tx.insert(schema.supplierLedger)
        .values({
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
        })
        .run();
    }

    return supplier;
  });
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
  return withTx((tx) => {
    const previous = tx
      .select()
      .from(schema.suppliers)
      .where(eq(schema.suppliers.id, supplierId))
      .get();
    if (!previous) throw new Error("SUPPLIER_NOT_FOUND");

    const nextName = patch.name !== undefined ? patch.name.trim() : previous.name;
    if (!nextName) throw new Error("SUPPLIER_NAME_REQUIRED");
    const existingWithSameName = tx
      .select({ id: schema.suppliers.id })
      .from(schema.suppliers)
      .where(sql`lower(${schema.suppliers.name}) = ${nextName.toLowerCase()}`)
      .all();
    if (existingWithSameName.some((s) => s.id !== supplierId)) {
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

    tx.update(schema.suppliers).set(updated).where(eq(schema.suppliers.id, supplierId)).run();

    if (Math.abs(openingDelta) > 0.001) {
      const ts = nowIso();
      tx.insert(schema.supplierLedger)
        .values({
          id: `led-${crypto.randomUUID().slice(0, 8)}`,
          supplierId: updated.id,
          entryDate: ts.slice(0, 10),
          entryType: "opening",
          refId: updated.id,
          referenceNo: "OPENING-ADJ",
          debit: openingDelta > 0 ? openingDelta : 0,
          credit: openingDelta < 0 ? Math.abs(openingDelta) : 0,
          paymentMethod: null,
          notes: "Opening balance adjustment",
          createdAt: ts,
        })
        .run();
    }

    return { previous: { ...previous }, updated };
  });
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
  purchaseOrderId?: string | null;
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
  return withTx((tx) => {
    const supplier = tx
      .select()
      .from(schema.suppliers)
      .where(eq(schema.suppliers.id, input.supplierId))
      .get();
    if (!supplier) throw new Error("SUPPLIER_NOT_FOUND");

    if (!input.invoiceNo.trim()) throw new Error("INVOICE_NO_REQUIRED");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.invoiceDate)) {
      throw new Error("INVALID_INVOICE_DATE");
    }
    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new Error("ITEMS_REQUIRED");
    }

    const actor = tx.select().from(schema.users).where(eq(schema.users.id, input.userId)).get();
    const createdAt = nowIso();
    const existingPurchases = tx.select().from(schema.purchases).all();
    const grnNo = generateNextGrnNo(existingPurchases);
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
      const product = tx
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, rawItem.productId))
        .get();
      if (!product) throw new Error("PRODUCT_NOT_FOUND");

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
          const nextStripPrice = Math.floor((nextBoxPrice / stripsPerBox) * 100) / 100;

          tx.update(schema.products)
            .set({
              mrp: rawItem.mrp,
              boxPrice: nextBoxPrice,
              stripPrice: nextStripPrice,
            })
            .where(eq(schema.products.id, product.id))
            .run();

          tx.insert(schema.priceHistory)
            .values({
              id: `ph-${crypto.randomUUID().slice(0, 8)}`,
              productId: product.id,
              oldMrp,
              newMrp: rawItem.mrp,
              oldSellingPrice: oldBoxPrice,
              newSellingPrice: nextBoxPrice,
              changedByUserId: input.userId,
              createdAt,
            })
            .run();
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

      const productBatches = tx
        .select()
        .from(schema.batches)
        .where(eq(schema.batches.productId, product.id))
        .all();

      // Opening qty for controlled drug register BEFORE adding batch stock
      const openingControlledQty = product.isControlled
        ? productBatches.reduce((sum, b) => sum + b.qtySmallestUnit, 0)
        : 0;

      // Upsert or create batch
      const prevBatch = productBatches.find(
        (b) =>
          b.batchNo.toLowerCase() === batchNo.toLowerCase() &&
          b.expiryDate === rawItem.expiryDate &&
          b.supplierId === supplier.id
      );

      const perUnitRate =
        calc.paidQtySmallest > 0
          ? Math.round((calc.grossAmount / calc.paidQtySmallest) * 10000) / 10000
          : rawItem.rate;

      if (prevBatch) {
        const prevValue = prevBatch.qtySmallestUnit * prevBatch.bonusAdjustedCost;
        const newValue = calc.totalUnitsSmallest * calc.bonusAdjustedCost;
        const combinedQty = prevBatch.qtySmallestUnit + calc.totalUnitsSmallest;
        const weightedCost =
          combinedQty > 0
            ? Math.round(((prevValue + newValue) / combinedQty) * 10000) / 10000
            : calc.bonusAdjustedCost;

        tx.update(schema.batches)
          .set({
            qtySmallestUnit: combinedQty,
            purchaseRate: perUnitRate,
            bonusAdjustedCost: weightedCost,
            mrp: rawItem.mrp,
          })
          .where(eq(schema.batches.id, prevBatch.id))
          .run();
      } else {
        tx.insert(schema.batches)
          .values({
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
          })
          .run();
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
        tx.insert(schema.controlledDrugRegister).values(cdrEntry).run();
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

    tx.insert(schema.purchases).values(purchase).run();
    if (createdItems.length > 0) {
      tx.insert(schema.purchaseItems).values(createdItems).run();
    }

    tx.insert(schema.supplierLedger)
      .values({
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
      })
      .run();

    tx.update(schema.suppliers)
      .set({ currentBalance: round2(supplier.currentBalance + netTotal) })
      .where(eq(schema.suppliers.id, supplier.id))
      .run();

    if (input.purchaseOrderId) {
      const existingPo = tx
        .select()
        .from(schema.purchaseOrders)
        .where(eq(schema.purchaseOrders.id, input.purchaseOrderId))
        .get();
      if (existingPo && existingPo.status !== "cancelled") {
        tx.update(schema.purchaseOrders)
          .set({ status: "received", receivedGrnId: purchase.id })
          .where(eq(schema.purchaseOrders.id, existingPo.id))
          .run();
      }
    }

    return { purchase, items: createdItems, mrpAlerts, controlledEntries };
  });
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
  return withTx((tx) => {
    const supplier = tx
      .select()
      .from(schema.suppliers)
      .where(eq(schema.suppliers.id, input.supplierId))
      .get();
    if (!supplier) throw new Error("SUPPLIER_NOT_FOUND");

    const batch = tx
      .select()
      .from(schema.batches)
      .where(eq(schema.batches.id, input.batchId))
      .get();
    if (!batch) throw new Error("BATCH_NOT_FOUND");

    const product = tx
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, batch.productId))
      .get();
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
        ? tx
            .select({ qtySmallestUnit: schema.batches.qtySmallestUnit })
            .from(schema.batches)
            .where(eq(schema.batches.productId, product.id))
            .all()
            .reduce((sum, b) => sum + b.qtySmallestUnit, 0)
        : 0;

    tx.update(schema.batches)
      .set({
        qtySmallestUnit:
          input.returnSource === "sellable"
            ? batch.qtySmallestUnit - input.qtySmallestUnit
            : batch.qtySmallestUnit,
        nonSellableQty:
          input.returnSource === "non_sellable"
            ? batch.nonSellableQty - input.qtySmallestUnit
            : batch.nonSellableQty,
      })
      .where(eq(schema.batches.id, batch.id))
      .run();

    const creditAmount =
      input.creditAmount !== undefined &&
      Number.isFinite(input.creditAmount) &&
      input.creditAmount >= 0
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

    tx.insert(schema.purchaseReturns).values(returnRecord).run();

    if (input.purchaseId) {
      const pur = tx
        .select()
        .from(schema.purchases)
        .where(
          and(
            eq(schema.purchases.id, input.purchaseId),
            eq(schema.purchases.supplierId, supplier.id)
          )
        )
        .get();
      if (pur) {
        tx.update(schema.purchases)
          .set({ status: "partial_return" })
          .where(eq(schema.purchases.id, pur.id))
          .run();
      }
    }

    const isDeferredExpiryCredit = input.reason === "expiry" && creditAmount === 0;

    if (!isDeferredExpiryCredit) {
      tx.insert(schema.supplierLedger)
        .values({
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
        })
        .run();
    }

    const newBalance = isDeferredExpiryCredit
      ? supplier.currentBalance
      : round2(supplier.currentBalance - creditAmount);
    if (!isDeferredExpiryCredit) {
      tx.update(schema.suppliers)
        .set({ currentBalance: newBalance })
        .where(eq(schema.suppliers.id, supplier.id))
        .run();
    }

    let controlledEntry: ControlledDrugRegisterRecord | null = null;
    if (product.isControlled && input.returnSource === "sellable") {
      const actor = tx.select().from(schema.users).where(eq(schema.users.id, input.userId)).get();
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
      tx.insert(schema.controlledDrugRegister).values(controlledEntry).run();
    }

    if (input.reason === "expiry") {
      tx.insert(schema.expiryReturnClaims)
        .values({
          id: `erc-${crypto.randomUUID().slice(0, 8)}`,
          supplierId: supplier.id,
          productId: product.id,
          batchId: batch.id,
          batchNo: batch.batchNo,
          qtyReturned: input.qtySmallestUnit,
          costValue: round2(input.qtySmallestUnit * batch.bonusAdjustedCost),
          sentDate: createdAt.slice(0, 10),
          status: isDeferredExpiryCredit ? "pending_credit" : "credit_received",
          creditNoteNo: isDeferredExpiryCredit ? null : returnRecord.id,
          creditAmountReceived: isDeferredExpiryCredit ? 0 : creditAmount,
          purchaseReturnId: returnRecord.id,
          ledgerCredited: !isDeferredExpiryCredit,
          notes:
            input.notes?.trim() ||
            (isDeferredExpiryCredit
              ? `Stock dispatched via expiry purchase return (${returnRecord.id}); awaiting credit note`
              : `Auto-linked from expiry purchase return (${returnRecord.id})`),
          createdBy: input.userId,
          createdAt,
          updatedAt: createdAt,
        })
        .run();
    }

    return { purchaseReturn: returnRecord, controlledEntry, newSupplierBalance: newBalance };
  });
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
  return withTx((tx) => {
    const supplier = tx
      .select()
      .from(schema.suppliers)
      .where(eq(schema.suppliers.id, input.supplierId))
      .get();
    if (!supplier) throw new Error("SUPPLIER_NOT_FOUND");

    const amount = round2(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("INVALID_PAYMENT_AMOUNT");
    }

    const currentBalance = round2(supplier.currentBalance);
    if (currentBalance <= 0) {
      throw new Error("SUPPLIER_NO_PAYABLE_BALANCE");
    }
    if (amount > currentBalance) {
      throw new Error("PAYMENT_EXCEEDS_BALANCE");
    }

    const createdAt = nowIso();
    const paymentDate = /^\d{4}-\d{2}-\d{2}$/.test(input.paymentDate)
      ? input.paymentDate
      : createdAt.slice(0, 10);

    const supplierPurchases = tx
      .select()
      .from(schema.purchases)
      .where(eq(schema.purchases.supplierId, supplier.id))
      .all();

    let remainingToAllocate = amount;
    const updatedPurchaseIds: string[] = [];

    const applyToPurchase = (pur: PurchaseRecord) => {
      if (remainingToAllocate <= 0.001) return;
      const outstanding = round2(pur.netTotal - pur.paidAmount);
      if (outstanding <= 0.01) return;
      const applied = Math.min(outstanding, remainingToAllocate);
      const nextPaid = round2(pur.paidAmount + applied);
      const nextStatus: PurchaseRecord["paymentStatus"] =
        nextPaid >= pur.netTotal - 0.01 ? "paid" : "partial";
      pur.paidAmount = nextPaid;
      pur.paymentStatus = nextStatus;
      tx.update(schema.purchases)
        .set({ paidAmount: nextPaid, paymentStatus: nextStatus })
        .where(eq(schema.purchases.id, pur.id))
        .run();
      remainingToAllocate = round2(remainingToAllocate - applied);
      updatedPurchaseIds.push(pur.id);
    };

    if (input.purchaseId) {
      const target = supplierPurchases.find((p) => p.id === input.purchaseId);
      if (target) {
        applyToPurchase(target);
      }
    }

    // FIFO allocate any remaining payment across open invoices for this supplier
    if (remainingToAllocate > 0.001) {
      const openPurchases = supplierPurchases
        .filter((p) => p.netTotal - p.paidAmount > 0.01)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

      for (const p of openPurchases) {
        applyToPurchase(p);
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

    tx.insert(schema.supplierLedger).values(ledgerEntry).run();
    const newBalance = round2(supplier.currentBalance - amount);
    tx.update(schema.suppliers)
      .set({ currentBalance: newBalance })
      .where(eq(schema.suppliers.id, supplier.id))
      .run();

    return { ledgerEntry, newSupplierBalance: newBalance, updatedPurchaseIds };
  });
}

// ============================================================================
// STEP 4: SHIFTS & CASH CLOSING, POS BILLING, BILL VOID & SALE RETURNS
// ============================================================================

export interface ShiftPaymentBreakdown {
  cash: number;
  card: number;
  jazzcash: number;
  easypaisa: number;
  bank_raast: number;
}

export interface EnrichedCashMovement extends CashMovementRecord {
  createdByName: string;
}

export interface EnrichedShift extends ShiftRecord {
  openedByName: string;
  closedByName: string | null;
  paymentTotals: ShiftPaymentBreakdown;
  grossSalesTotal: number;
  billsCount: number;
  voidedCount: number;
  cashInTotal: number;
  cashOutTotal: number;
  cashRefundsTotal: number;
  creditRepaymentsCashTotal: number;
  computedExpectedCash: number;
  movements: EnrichedCashMovement[];
}

function buildShiftSummary(store: StoreState, shift: ShiftRecord): EnrichedShift {
  const openedBy = store.users.find((u) => u.id === shift.openedByUserId);
  const closedBy = shift.closedByUserId
    ? store.users.find((u) => u.id === shift.closedByUserId)
    : undefined;

  const shiftSales = store.sales.filter((s) => s.shiftId === shift.id);
  const completedSales = shiftSales.filter((s) => s.status === "completed");
  const voidedCount = shiftSales.filter((s) => s.status === "voided").length;
  const completedIds = new Set(completedSales.map((s) => s.id));

  const paymentTotals: ShiftPaymentBreakdown = {
    cash: 0,
    card: 0,
    jazzcash: 0,
    easypaisa: 0,
    bank_raast: 0,
  };

  for (const pmt of store.payments) {
    if (!completedIds.has(pmt.saleId)) continue;
    paymentTotals[pmt.method] = round2((paymentTotals[pmt.method] ?? 0) + pmt.amount);
  }

  const grossSalesTotal = round2(completedSales.reduce((sum, s) => sum + s.netTotal, 0));

  const movements: EnrichedCashMovement[] = store.cashMovements
    .filter((m) => m.shiftId === shift.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((m) => {
      const usr = store.users.find((u) => u.id === m.createdBy);
      return {
        ...m,
        createdByName: usr?.name || m.createdBy,
      };
    });

  const cashInTotal = round2(
    movements.filter((m) => m.type === "in").reduce((sum, m) => sum + m.amount, 0)
  );
  const cashOutTotal = round2(
    movements.filter((m) => m.type === "out").reduce((sum, m) => sum + m.amount, 0)
  );

  const cashRefundsTotal = round2(
    store.saleReturns
      .filter((r) => r.shiftId === shift.id && r.refundMethod === "cash")
      .reduce((sum, r) => sum + r.refundAmount, 0)
  );

  // Only actual cash received at counter (plus cash credit repayments logged to this shift) counts in drawer cash.
  // Unpaid credit portions on isCredit bills NEVER count toward expectedCash.
  const creditRepaymentsCashTotal = round2(
    (store.customerCreditLedger ?? [])
      .filter(
        (entry) =>
          entry.shiftId === shift.id &&
          entry.entryType === "payment" &&
          entry.paymentMethod === "cash"
      )
      .reduce((sum, entry) => sum + entry.credit, 0)
  );

  const computedExpectedCash = round2(
    shift.openingCash +
      paymentTotals.cash +
      creditRepaymentsCashTotal +
      cashInTotal -
      cashOutTotal -
      cashRefundsTotal
  );

  return {
    ...shift,
    openedByName: openedBy?.name || shift.openedByUserId,
    closedByName: closedBy?.name || null,
    paymentTotals,
    grossSalesTotal,
    billsCount: completedSales.length,
    voidedCount,
    cashInTotal,
    cashOutTotal,
    cashRefundsTotal,
    creditRepaymentsCashTotal,
    computedExpectedCash,
    movements,
  };
}

export function getShiftsState(): {
  activeShift: EnrichedShift | null;
  history: EnrichedShift[];
} {
  const store = loadStore();
  const openRaw = store.shifts.find((s) => s.status === "open") || null;
  const closedRaw = store.shifts
    .filter((s) => s.status === "closed")
    .sort((a, b) => (b.closedAt || b.openedAt).localeCompare(a.closedAt || a.openedAt));

  return {
    activeShift: openRaw ? buildShiftSummary(store, openRaw) : null,
    history: closedRaw.map((s) => buildShiftSummary(store, s)),
  };
}

export function openShiftRecord(input: {
  userId: string;
  openingCash: number;
}): EnrichedShift {
  return withTx((tx) => {
    const openExisting = tx
      .select({ id: schema.shifts.id })
      .from(schema.shifts)
      .where(eq(schema.shifts.status, "open"))
      .get();
    if (openExisting) {
      throw new Error("SHIFT_ALREADY_OPEN");
    }
    const openingCash = round2(input.openingCash);
    if (!Number.isFinite(openingCash) || openingCash < 0) {
      throw new Error("INVALID_OPENING_CASH");
    }

    const shift: ShiftRecord = {
      id: `shf-${crypto.randomUUID().slice(0, 8)}`,
      openedByUserId: input.userId,
      openedAt: nowIso(),
      openingCash,
      closedByUserId: null,
      closedAt: null,
      expectedCash: null,
      countedCash: null,
      cashDifference: null,
      status: "open",
    };

    tx.insert(schema.shifts).values(shift).run();
    return buildShiftSummary(loadStore(tx), shift);
  });
}

export function recordShiftCashMovement(input: {
  shiftId?: string;
  type: "in" | "out";
  amount: number;
  reason: string;
  userId: string;
}): { movement: CashMovementRecord; shift: EnrichedShift } {
  return withTx((tx) => {
    const shift = input.shiftId
      ? tx
          .select()
          .from(schema.shifts)
          .where(and(eq(schema.shifts.id, input.shiftId), eq(schema.shifts.status, "open")))
          .get()
      : tx.select().from(schema.shifts).where(eq(schema.shifts.status, "open")).get();
    if (!shift) throw new Error("NO_OPEN_SHIFT");

    const amount = round2(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("INVALID_AMOUNT");
    }
    const cleanReason = input.reason.trim();
    if (cleanReason.length < 2) {
      throw new Error("REASON_REQUIRED");
    }

    const movement: CashMovementRecord = {
      id: `cmv-${crypto.randomUUID().slice(0, 8)}`,
      shiftId: shift.id,
      type: input.type,
      amount,
      reason: cleanReason,
      createdBy: input.userId,
      createdAt: nowIso(),
    };

    tx.insert(schema.cashMovements).values(movement).run();
    return { movement, shift: buildShiftSummary(loadStore(tx), shift) };
  });
}

export function closeShiftRecord(input: {
  shiftId?: string;
  countedCash: number;
  userId: string;
}): EnrichedShift {
  return withTx((tx) => {
    const shift = input.shiftId
      ? tx
          .select()
          .from(schema.shifts)
          .where(and(eq(schema.shifts.id, input.shiftId), eq(schema.shifts.status, "open")))
          .get()
      : tx.select().from(schema.shifts).where(eq(schema.shifts.status, "open")).get();
    if (!shift) throw new Error("NO_OPEN_SHIFT");

    const countedCash = round2(input.countedCash);
    if (!Number.isFinite(countedCash) || countedCash < 0) {
      throw new Error("INVALID_COUNTED_CASH");
    }

    const summary = buildShiftSummary(loadStore(tx), shift);
    const expectedCash = summary.computedExpectedCash;
    const cashDifference = round2(countedCash - expectedCash);

    const closedShift: ShiftRecord = {
      ...shift,
      closedByUserId: input.userId,
      closedAt: nowIso(),
      expectedCash,
      countedCash,
      cashDifference,
      status: "closed",
    };

    tx.update(schema.shifts)
      .set({
        closedByUserId: closedShift.closedByUserId,
        closedAt: closedShift.closedAt,
        expectedCash: closedShift.expectedCash,
        countedCash: closedShift.countedCash,
        cashDifference: closedShift.cashDifference,
        status: "closed",
      })
      .where(eq(schema.shifts.id, shift.id))
      .run();

    return buildShiftSummary(loadStore(tx), closedShift);
  });
}

export interface EnrichedSaleItem extends Omit<SaleItemRecord, "costSnapshot"> {
  costSnapshot?: number;
  productBrandName: string;
  productGeneric: string;
  productStrength: string;
  baseUnit: string;
  stripSize: number;
  boxSize: number;
  isControlled: boolean;
  batchNo: string;
  expiryDate: string;
  isExpiredBatch: boolean;
  returnableSmallestQty: number;
}

export interface EnrichedSale extends SaleRecord {
  cashierName: string;
  cashierLicenseNo: string | null;
  voidedByName: string | null;
  voidApprovedByName: string | null;
  customerName: string | null;
  customerPhone: string | null;
  customerLoyaltyPoints: number | null;
  items: EnrichedSaleItem[];
  payments: PaymentRecord[];
  hasControlledItem: boolean;
  totalReturnedAmount: number;
}

function enrichSalesBatchFromExecutor(
  executor: SqliteExecutor,
  saleRows: SaleRecord[],
  options?: { includeCost?: boolean }
): EnrichedSale[] {
  if (saleRows.length === 0) return [];
  const includeCost = options?.includeCost !== false;
  const now = new Date();
  const saleIds = saleRows.map((s) => s.id);

  const saleItemsRows: SaleItemRecord[] = [];
  const paymentRows: PaymentRecord[] = [];
  const saleReturnRows: SaleReturnRecord[] = [];

  for (let i = 0; i < saleIds.length; i += 400) {
    const chunk = saleIds.slice(i, i + 400);
    saleItemsRows.push(
      ...executor.select().from(schema.saleItems).where(inArray(schema.saleItems.saleId, chunk)).all()
    );
    paymentRows.push(
      ...executor.select().from(schema.payments).where(inArray(schema.payments.saleId, chunk)).all()
    );
    saleReturnRows.push(
      ...executor
        .select()
        .from(schema.saleReturns)
        .where(inArray(schema.saleReturns.originalSaleId, chunk))
        .all()
    );
  }

  const userIds = Array.from(
    new Set(
      saleRows
        .flatMap((s) => [s.cashierId, s.voidedBy, s.voidApprovedBy])
        .filter((v): v is string => Boolean(v))
    )
  );
  const customerIds = Array.from(
    new Set(saleRows.map((s) => s.customerId).filter((v): v is string => Boolean(v)))
  );
  const productIds = Array.from(new Set(saleItemsRows.map((si) => si.productId)));
  const batchIds = Array.from(new Set(saleItemsRows.map((si) => si.batchId)));

  const usersById = new Map<string, UserRecord>();
  for (let i = 0; i < userIds.length; i += 400) {
    const chunk = userIds.slice(i, i + 400);
    for (const u of executor.select().from(schema.users).where(inArray(schema.users.id, chunk)).all()) {
      usersById.set(u.id, u);
    }
  }

  const customersById = new Map<string, CustomerRecord>();
  for (let i = 0; i < customerIds.length; i += 400) {
    const chunk = customerIds.slice(i, i + 400);
    for (const c of executor.select().from(schema.customers).where(inArray(schema.customers.id, chunk)).all()) {
      customersById.set(c.id, c);
    }
  }

  const productsById = new Map<string, ProductRecord>();
  for (let i = 0; i < productIds.length; i += 400) {
    const chunk = productIds.slice(i, i + 400);
    for (const p of executor.select().from(schema.products).where(inArray(schema.products.id, chunk)).all()) {
      productsById.set(p.id, p);
    }
  }

  const batchesById = new Map<string, BatchRecord>();
  for (let i = 0; i < batchIds.length; i += 400) {
    const chunk = batchIds.slice(i, i + 400);
    for (const b of executor.select().from(schema.batches).where(inArray(schema.batches.id, chunk)).all()) {
      batchesById.set(b.id, b);
    }
  }

  const itemsBySale = new Map<string, SaleItemRecord[]>();
  for (const si of saleItemsRows) {
    const list = itemsBySale.get(si.saleId);
    if (list) list.push(si);
    else itemsBySale.set(si.saleId, [si]);
  }

  const paymentsBySale = new Map<string, PaymentRecord[]>();
  for (const p of paymentRows) {
    const list = paymentsBySale.get(p.saleId);
    if (list) list.push(p);
    else paymentsBySale.set(p.saleId, [p]);
  }

  const returnedBySale = new Map<string, number>();
  for (const r of saleReturnRows) {
    returnedBySale.set(r.originalSaleId, round2((returnedBySale.get(r.originalSaleId) ?? 0) + r.refundAmount));
  }

  return saleRows.map((sale) => {
    const cashier = usersById.get(sale.cashierId);
    const voidedByUser = sale.voidedBy ? usersById.get(sale.voidedBy) : undefined;
    const voidApprovedByUser = sale.voidApprovedBy ? usersById.get(sale.voidApprovedBy) : undefined;
    const customer = sale.customerId ? customersById.get(sale.customerId) : undefined;

    const items: EnrichedSaleItem[] = (itemsBySale.get(sale.id) ?? []).map((si) => {
      const product = productsById.get(si.productId);
      const batch = batchesById.get(si.batchId);
      const isExpiredBatch = batch ? getDaysUntilExpiry(batch.expiryDate, now) <= 0 : false;
      const base: EnrichedSaleItem = {
        id: si.id,
        saleId: si.saleId,
        productId: si.productId,
        batchId: si.batchId,
        unitLevel: si.unitLevel,
        qtySold: si.qtySold,
        qtySmallestUnit: si.qtySmallestUnit,
        unitPrice: si.unitPrice,
        itemDiscount: si.itemDiscount,
        returnedSmallestQty: si.returnedSmallestQty,
        productBrandName: product?.brandName || si.productId,
        productGeneric: product?.genericFormula || "",
        productStrength: product?.strength || "",
        baseUnit: product?.baseUnit || "tablet",
        stripSize: product?.stripSize || 1,
        boxSize: product?.boxSize || 1,
        isControlled: Boolean(product?.isControlled),
        batchNo: batch?.batchNo || si.batchId,
        expiryDate: batch?.expiryDate || "",
        isExpiredBatch,
        returnableSmallestQty: Math.max(0, si.qtySmallestUnit - si.returnedSmallestQty),
      };
      if (includeCost) {
        base.costSnapshot = si.costSnapshot;
      }
      return base;
    });

    return {
      ...sale,
      cashierName: cashier?.name || sale.cashierId,
      cashierLicenseNo: cashier?.pharmacistLicenseNo || null,
      voidedByName: voidedByUser?.name || null,
      voidApprovedByName: voidApprovedByUser?.name || null,
      customerName: customer?.name || null,
      customerPhone: customer?.phone || null,
      customerLoyaltyPoints: customer ? customer.loyaltyPoints : null,
      items,
      payments: paymentsBySale.get(sale.id) ?? [],
      hasControlledItem: items.some((i) => i.isControlled),
      totalReturnedAmount: returnedBySale.get(sale.id) ?? 0,
    };
  });
}

export function listSales(filters?: {
  billNo?: string;
  status?: string;
  shiftId?: string;
  limit?: number;
  includeCost?: boolean;
}): EnrichedSale[] {
  const db = getDb();
  const conditions = [];

  if (filters?.status && filters.status !== "all") {
    conditions.push(eq(schema.sales.status, filters.status as "completed" | "voided"));
  }
  if (filters?.shiftId) {
    conditions.push(eq(schema.sales.shiftId, filters.shiftId));
  }
  if (filters?.billNo && filters.billNo.trim()) {
    const q = `%${filters.billNo.trim().toLowerCase()}%`;
    conditions.push(
      sql`(lower(${schema.sales.billNo}) LIKE ${q} OR lower(COALESCE(${schema.sales.patientName}, '')) LIKE ${q})`
    );
  }

  const limit = Math.min(Math.max(filters?.limit ?? 100, 1), 300);
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const rows = db
    .select()
    .from(schema.sales)
    .where(whereClause)
    .orderBy(desc(schema.sales.createdAt))
    .limit(limit)
    .all();

  return enrichSalesBatchFromExecutor(db, rows, { includeCost: filters?.includeCost });
}

export function findEnrichedSaleById(saleId: string): EnrichedSale | null {
  const db = getDb();
  const sale = db
    .select()
    .from(schema.sales)
    .where(eq(schema.sales.id, saleId))
    .get();
  if (!sale) return null;

  const saleItemsRows = db
    .select()
    .from(schema.saleItems)
    .where(eq(schema.saleItems.saleId, sale.id))
    .all();
  const salePaymentRows = db
    .select()
    .from(schema.payments)
    .where(eq(schema.payments.saleId, sale.id))
    .all();
  const saleReturnRows = db
    .select()
    .from(schema.saleReturns)
    .where(eq(schema.saleReturns.originalSaleId, sale.id))
    .all();

  const userIds = Array.from(
    new Set(
      [sale.cashierId, sale.voidedBy, sale.voidApprovedBy].filter((v): v is string => Boolean(v))
    )
  );
  const usersById = new Map<string, UserRecord>();
  if (userIds.length > 0) {
    for (const u of db.select().from(schema.users).where(inArray(schema.users.id, userIds)).all()) {
      usersById.set(u.id, u);
    }
  }

  const productIds = Array.from(new Set(saleItemsRows.map((i) => i.productId)));
  const productsById = new Map<string, ProductRecord>();
  if (productIds.length > 0) {
    for (const p of db
      .select()
      .from(schema.products)
      .where(inArray(schema.products.id, productIds))
      .all()) {
      productsById.set(p.id, p);
    }
  }

  const batchIds = Array.from(new Set(saleItemsRows.map((i) => i.batchId)));
  const batchesById = new Map<string, BatchRecord>();
  if (batchIds.length > 0) {
    for (const b of db
      .select()
      .from(schema.batches)
      .where(inArray(schema.batches.id, batchIds))
      .all()) {
      batchesById.set(b.id, b);
    }
  }

  const now = new Date();
  const cashier = usersById.get(sale.cashierId);
  const voidedByUser = sale.voidedBy ? usersById.get(sale.voidedBy) : undefined;
  const voidApprovedUser = sale.voidApprovedBy ? usersById.get(sale.voidApprovedBy) : undefined;

  const items: EnrichedSaleItem[] = saleItemsRows.map((si) => {
    const prod = productsById.get(si.productId);
    const batch = batchesById.get(si.batchId);
    const expiryDate = batch?.expiryDate || "—";
    const isExpiredBatch = batch ? getDaysUntilExpiry(batch.expiryDate, now) <= 0 : false;
    return {
      ...si,
      productBrandName: prod?.brandName || "Unknown",
      productGeneric: prod?.genericFormula || "",
      productStrength: prod?.strength || "",
      baseUnit: prod?.baseUnit || "tablet",
      stripSize: prod?.stripSize || 1,
      boxSize: prod?.boxSize || 1,
      isControlled: Boolean(prod?.isControlled),
      batchNo: batch?.batchNo || "—",
      expiryDate,
      isExpiredBatch,
      returnableSmallestQty: Math.max(0, si.qtySmallestUnit - si.returnedSmallestQty),
    };
  });

  const customer = sale.customerId
    ? db
        .select()
        .from(schema.customers)
        .where(eq(schema.customers.id, sale.customerId))
        .get()
    : undefined;

  const totalReturnedAmount = round2(
    saleReturnRows.reduce((sum, r) => sum + r.refundAmount, 0)
  );

  return {
    ...sale,
    cashierName: cashier?.name || "Unknown",
    cashierLicenseNo: cashier?.pharmacistLicenseNo || null,
    voidedByName: voidedByUser?.name || null,
    voidApprovedByName: voidApprovedUser?.name || null,
    customerName: customer?.name || null,
    customerPhone: customer?.phone || null,
    customerLoyaltyPoints: customer ? customer.loyaltyPoints : null,
    items,
    payments: salePaymentRows,
    hasControlledItem: items.some((i) => i.isControlled),
    totalReturnedAmount,
  };
}

export function findSaleForReturn(
  billNoOrId: string,
  options?: { includeCost?: boolean }
): {
  sale: EnrichedSale;
  returnPolicyDays: number;
  daysSinceSale: number;
  withinPolicyWindow: boolean;
  returnsHistory: Array<
    SaleReturnRecord & {
      approvedByName: string;
      items: Array<SaleReturnItemRecord & { productBrandName: string; batchNo: string }>;
    }
  >;
} | null {
  const db = getDb();
  const qRaw = billNoOrId.trim();
  const q = qRaw.toLowerCase();

  let found = db
    .select()
    .from(schema.sales)
    .where(or(eq(schema.sales.billNo, qRaw), eq(schema.sales.id, qRaw)))
    .get();
  if (!found) {
    found = db
      .select()
      .from(schema.sales)
      .where(sql`(lower(${schema.sales.billNo}) = ${q} OR lower(${schema.sales.id}) = ${q})`)
      .get();
  }
  if (!found) return null;

  const settingsRow = db.select().from(schema.settings).limit(1).get();
  if (!settingsRow) throw new Error("SETTINGS_NOT_FOUND");

  const saleMs = new Date(found.createdAt).getTime();
  const nowMs = Date.now();
  const daysSinceSale = Number.isFinite(saleMs)
    ? Math.max(0, Math.floor((nowMs - saleMs) / 86400000))
    : 0;
  const returnPolicyDays = settingsRow.returnPolicyDays;

  const returnRows = db
    .select()
    .from(schema.saleReturns)
    .where(eq(schema.saleReturns.originalSaleId, found.id))
    .orderBy(desc(schema.saleReturns.createdAt))
    .all();

  const returnIds = returnRows.map((r) => r.id);
  const allReturnItems =
    returnIds.length > 0
      ? db
          .select()
          .from(schema.saleReturnItems)
          .where(inArray(schema.saleReturnItems.saleReturnId, returnIds))
          .all()
      : [];

  const approverIds = Array.from(new Set(returnRows.map((r) => r.approvedByUserId)));
  const approversById = new Map(
    (approverIds.length > 0
      ? db.select().from(schema.users).where(inArray(schema.users.id, approverIds)).all()
      : []
    ).map((u) => [u.id, u])
  );

  const prodIds = Array.from(new Set(allReturnItems.map((ri) => ri.productId)));
  const prodsById = new Map(
    (prodIds.length > 0
      ? db.select().from(schema.products).where(inArray(schema.products.id, prodIds)).all()
      : []
    ).map((p) => [p.id, p])
  );

  const batIds = Array.from(new Set(allReturnItems.map((ri) => ri.batchId)));
  const batsById = new Map(
    (batIds.length > 0
      ? db.select().from(schema.batches).where(inArray(schema.batches.id, batIds)).all()
      : []
    ).map((b) => [b.id, b])
  );

  const returnsHistory = returnRows.map((r) => {
    const approver = approversById.get(r.approvedByUserId);
    const rItems = allReturnItems
      .filter((ri) => ri.saleReturnId === r.id)
      .map((ri) => ({
        ...ri,
        productBrandName: prodsById.get(ri.productId)?.brandName || ri.productId,
        batchNo: batsById.get(ri.batchId)?.batchNo || ri.batchId,
      }));
    return {
      ...r,
      approvedByName: approver?.name || r.approvedByUserId,
      items: rItems,
    };
  });

  const [enrichedSale] = enrichSalesBatchFromExecutor(db, [found], {
    includeCost: options?.includeCost,
  });

  return {
    sale: enrichedSale,
    returnPolicyDays,
    daysSinceSale,
    withinPolicyWindow: daysSinceSale <= returnPolicyDays,
    returnsHistory,
  };
}

function generateNextBillNoFromTx(tx: SqliteTx): string {
  const year = new Date().getUTCFullYear();
  const prefix = `BILL-${year}-`;
  const row = tx
    .select({
      maxSeq: sql<number | null>`MAX(CAST(substr(${schema.sales.billNo}, ${prefix.length + 1}) AS INTEGER))`,
    })
    .from(schema.sales)
    .where(sql`${schema.sales.billNo} LIKE ${prefix + "%"}`)
    .get();
  const maxSeq = row?.maxSeq && Number.isFinite(row.maxSeq) ? row.maxSeq : 0;
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

export interface CreateSaleLineInput {
  productId: string;
  unitLevel: SaleUnitLevel;
  qtySold: number;
  unitPrice?: number;
  itemDiscount?: number;
  preferredBatchId?: string | null;
}

export interface CreateSalePaymentInput {
  method: PaymentMethod;
  amount: number;
  tenderedAmount?: number;
}

export function createSaleBill(input: {
  cashierId: string;
  cashierRole: UserRole;
  permissions?: Record<string, boolean>;
  items: CreateSaleLineInput[];
  billDiscount: number;
  payments: CreateSalePaymentInput[];
  patientName?: string | null;
  patientCnicOrPhone?: string | null;
  doctorName?: string | null;
  prescriptionRef?: string | null;
  customerId?: string | null;
  hasDiscountPinOverride: boolean;
  isCredit?: boolean;
  prescriptionImageUrl?: string | null;
  hasCreditPinOverride?: boolean;
}): {
  sale: EnrichedSale;
  effectiveDiscountPct: number;
  roleDiscountLimit: number;
  controlledEntries: ControlledDrugRegisterRecord[];
  loyaltyPointsEarned: number;
  creditAmount: number;
} {
  return withTx((tx) => {
    const effectivePermissions = input.permissions || getRolePermissionsMap(input.cashierRole);
    const settingsRow = tx.select().from(schema.settings).limit(1).get();
    if (!settingsRow) {
      throw new Error("SETTINGS_NOT_FOUND");
    }
    const openShift = tx
      .select()
      .from(schema.shifts)
      .where(eq(schema.shifts.status, "open"))
      .limit(1)
      .get();
    if (!openShift) {
      throw new Error("NO_OPEN_SHIFT");
    }
    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new Error("ITEMS_REQUIRED");
    }

    const cashier = tx
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, input.cashierId))
      .get();
    const createdAt = nowIso();
    const billNo = generateNextBillNoFromTx(tx);
    const saleId = `sal-${crypto.randomUUID().slice(0, 8)}`;

    const requestedProductIds = Array.from(
      new Set(input.items.map((l) => l.productId).filter(Boolean))
    );
    const productRows =
      requestedProductIds.length > 0
        ? tx
            .select()
            .from(schema.products)
            .where(inArray(schema.products.id, requestedProductIds))
            .all()
        : [];
    const productsById = new Map(productRows.map((p) => [p.id, p]));

    // Pre-track virtual remaining stock across lines so multi-line bills referencing the same product never over-allocate
    const virtualBatches: BatchRecord[] =
      requestedProductIds.length > 0
        ? tx
            .select()
            .from(schema.batches)
            .where(inArray(schema.batches.productId, requestedProductIds))
            .all()
            .map((b) => ({ ...b }))
        : [];
    const changedBatchIds = new Set<string>();
    const now = new Date();

    let subtotal = 0;
    let itemDiscountTotal = 0;
    let hasControlled = false;

    interface PlannedSlice {
      product: ProductRecord;
      batchId: string;
      batchNo: string;
      unitLevel: SaleUnitLevel;
      qtySold: number;
      qtySmallestUnit: number;
      unitPrice: number;
      itemDiscount: number;
      costSnapshot: number;
      openingControlledQty: number;
    }

    const plannedSlices: PlannedSlice[] = [];

    for (const rawLine of input.items) {
      const candidateProduct = productsById.get(rawLine.productId);
      const product = candidateProduct && candidateProduct.isActive ? candidateProduct : undefined;
      if (!product) throw new Error("PRODUCT_NOT_FOUND");

      if (product.isControlled) {
        hasControlled = true;
        if (!hasPermission(input.cashierRole, "pos.controlled_drug_sale", effectivePermissions)) {
          throw new Error("CONTROLLED_CASHIER_BLOCKED");
        }
      }

      if (rawLine.unitLevel === "tablet" && !product.looseAllowed) {
        throw new Error(`LOOSE_NOT_ALLOWED:${product.brandName}`);
      }

      // Rule 1: Reject fractional, zero, negative, or non-finite quantities explicitly
      if (
        typeof rawLine.qtySold !== "number" ||
        !Number.isFinite(rawLine.qtySold) ||
        !Number.isInteger(rawLine.qtySold) ||
        rawLine.qtySold <= 0
      ) {
        throw new Error(`INVALID_QUANTITY:${product.brandName}`);
      }
      const qtySold = rawLine.qtySold;

      const multiplier = getSaleUnitMultiplier(product, rawLine.unitLevel);
      const neededSmallest = qtySold * multiplier;

      // Rule 2: Manual FEFO batch override is restricted strictly to Pharmacist or Owner
      const canOverrideFefo =
        input.cashierRole === "owner" || input.cashierRole === "pharmacist";
      const preferredBatchId =
        rawLine.preferredBatchId && canOverrideFefo ? rawLine.preferredBatchId : null;

      const slices = allocateFefoBatchesForQty(
        virtualBatches,
        product.id,
        neededSmallest,
        preferredBatchId,
        now
      );

      const hasExplicitPrice =
        rawLine.unitPrice !== undefined && Number.isFinite(rawLine.unitPrice);
      const explicitUnitPrice = hasExplicitPrice ? round2(rawLine.unitPrice!) : 0;
      if (hasExplicitPrice && explicitUnitPrice <= 0) {
        throw new Error(`INVALID_PRICE:${product.brandName}`);
      }

      const sliceInfos = slices.map((slice) => {
        const effectiveProduct = resolveBatchEffectiveProduct(product, slice.batch);
        const sliceScaledMrp = getScaledMrpForSaleUnit(effectiveProduct, rawLine.unitLevel);
        const sliceComputedPrice = computeSellingUnitPrice(
          effectiveProduct,
          rawLine.unitLevel,
          settingsRow.loosePriceRounding
        );
        const sliceQtySold = Math.round((slice.qtySmallestUnit / multiplier) * 1000) / 1000;
        return {
          slice,
          sliceScaledMrp,
          sliceComputedPrice,
          sliceQtySold,
        };
      });

      const distinctScaledMrps = new Set(sliceInfos.map((s) => s.sliceScaledMrp));
      const weightedScaledMrp =
        sliceInfos.reduce((sum, s) => sum + s.sliceQtySold * s.sliceScaledMrp, 0) / qtySold;
      const weightedComputedPrice =
        sliceInfos.reduce((sum, s) => sum + s.sliceQtySold * s.sliceComputedPrice, 0) / qtySold;

      if (hasExplicitPrice) {
        if (distinctScaledMrps.size <= 1) {
          const capMrp =
            sliceInfos[0]?.sliceScaledMrp ??
            getScaledMrpForSaleUnit(product, rawLine.unitLevel);
          if (explicitUnitPrice > capMrp + 0.001) {
            throw new Error(`PRICE_EXCEEDS_MRP:${product.brandName}`);
          }
        } else if (explicitUnitPrice > weightedScaledMrp + 0.001) {
          throw new Error(`PRICE_EXCEEDS_MRP:${product.brandName}`);
        }
      }

      const priceRatio =
        hasExplicitPrice && distinctScaledMrps.size > 1 && weightedComputedPrice > 0
          ? explicitUnitPrice / weightedComputedPrice
          : 1;

      const resolvedSlices = sliceInfos.map((info) => {
        let unitPrice: number;
        if (!hasExplicitPrice) {
          unitPrice = info.sliceComputedPrice;
        } else if (distinctScaledMrps.size <= 1) {
          unitPrice = explicitUnitPrice;
        } else {
          unitPrice = Math.min(
            round2(info.sliceComputedPrice * priceRatio),
            info.sliceScaledMrp
          );
        }

        if (unitPrice <= 0) {
          throw new Error(`INVALID_PRICE:${product.brandName}`);
        }
        if (unitPrice > info.sliceScaledMrp + 0.001) {
          throw new Error(`PRICE_EXCEEDS_MRP:${product.brandName}`);
        }
        return {
          ...info,
          unitPrice,
          sliceGross: round2(info.sliceQtySold * unitPrice),
        };
      });

      const lineGross = round2(resolvedSlices.reduce((sum, s) => sum + s.sliceGross, 0));
      const lineDiscount = Math.max(0, round2(rawLine.itemDiscount ?? 0));
      if (lineDiscount > lineGross + 0.01) {
        throw new Error(`INVALID_DISCOUNT:${product.brandName}`);
      }

      subtotal = round2(subtotal + lineGross);
      itemDiscountTotal = round2(itemDiscountTotal + lineDiscount);

      let remainingDisc = lineDiscount;
      resolvedSlices.forEach((resolved, sliceIdx) => {
        const openingControlledQty = product.isControlled
          ? virtualBatches
              .filter((b) => b.productId === product.id)
              .reduce((sum, b) => sum + b.qtySmallestUnit, 0)
          : 0;

        // Deduct from virtual batch so subsequent lines see exact remaining stock
        const vbIdx = virtualBatches.findIndex((b) => b.id === resolved.slice.batch.id);
        if (vbIdx >= 0) {
          virtualBatches[vbIdx].qtySmallestUnit -= resolved.slice.qtySmallestUnit;
          changedBatchIds.add(virtualBatches[vbIdx].id);
        }

        const isLast = sliceIdx === resolvedSlices.length - 1;
        const sliceDiscount = isLast
          ? round2(remainingDisc)
          : round2((resolved.slice.qtySmallestUnit / neededSmallest) * lineDiscount);
        remainingDisc = round2(remainingDisc - sliceDiscount);

        plannedSlices.push({
          product,
          batchId: resolved.slice.batch.id,
          batchNo: resolved.slice.batch.batchNo,
          unitLevel: rawLine.unitLevel,
          qtySold: resolved.sliceQtySold,
          qtySmallestUnit: resolved.slice.qtySmallestUnit,
          unitPrice: resolved.unitPrice,
          itemDiscount: sliceDiscount,
          costSnapshot: resolved.slice.batch.bonusAdjustedCost,
          openingControlledQty,
        });
      });
    }

    // Rule 5: Controlled drug patient/doctor/prescription enforcement
    if (hasControlled) {
      if (
        !input.patientName?.trim() ||
        !input.doctorName?.trim() ||
        !input.prescriptionRef?.trim()
      ) {
        throw new Error("CONTROLLED_PATIENT_DETAILS_REQUIRED");
      }
    }

    const billDiscountTotal = Math.max(0, round2(input.billDiscount || 0));
    const afterItemDiscounts = round2(subtotal - itemDiscountTotal);
    if (billDiscountTotal > afterItemDiscounts + 0.01) {
      throw new Error("INVALID_BILL_DISCOUNT");
    }

    const netTotal = round2(afterItemDiscounts - billDiscountTotal);
    const discountTotal = round2(itemDiscountTotal + billDiscountTotal);

    const effectiveDiscountPct = computeEffectiveDiscountPct(
      subtotal,
      itemDiscountTotal,
      billDiscountTotal
    );
    const roleDiscountLimit =
      input.cashierRole === "owner"
        ? 100
        : input.cashierRole === "pharmacist"
        ? settingsRow.maxPharmacistDiscountPct
        : settingsRow.maxCashierDiscountPct;

    const canDiscountWithinLimit = hasPermission(
      input.cashierRole,
      "pos.discount_within_limit",
      effectivePermissions
    );
    const canDiscountOverLimit = hasPermission(
      input.cashierRole,
      "pos.discount_over_limit",
      effectivePermissions
    );

    if (discountTotal > 0.001) {
      if (!canDiscountWithinLimit && !canDiscountOverLimit && !input.hasDiscountPinOverride) {
        throw new Error("DISCOUNT_OVERRIDE_REQUIRED");
      }
      if (
        effectiveDiscountPct > roleDiscountLimit + 0.01 &&
        !canDiscountOverLimit &&
        !input.hasDiscountPinOverride
      ) {
        throw new Error("DISCOUNT_OVERRIDE_REQUIRED");
      }
    }

    // FBR / GST (strictly gated by moduleFbrEnabled)
    const fbrEnabled = Boolean(settingsRow.moduleFbrEnabled);
    const gstResult = fbrEnabled
      ? computeFbrGst({
          netBeforeTax: netTotal,
          gstRatePct: settingsRow.fbrGstRatePct ?? 0,
        })
      : { gstAmount: 0, totalWithGst: netTotal };
    const finalNetTotal = gstResult.totalWithGst;
    const gstAmount = gstResult.gstAmount;
    const fbrInvoiceNo = fbrEnabled
      ? buildFbrInvoiceNo({
          posId: settingsRow.fbrPosId,
          billNo,
          createdAt,
        })
      : null;
    const fbrQr =
      fbrEnabled && fbrInvoiceNo
        ? buildFbrQrPayload({
            fbrInvoiceNo,
            posId: settingsRow.fbrPosId,
            shopNtn: settingsRow.ntn,
            netTotal: finalNetTotal,
            gstAmount,
            createdAt,
          })
        : null;

    // Validate credit flag and customer attachment BEFORE checking payments
    const requestedCredit = Boolean(input.isCredit);
    if (requestedCredit && !settingsRow.moduleCreditEnabled) {
      throw new Error("CREDIT_MODULE_DISABLED");
    }

    const requestedCustomerId = input.customerId?.trim() || null;
    const attachedCustomer = requestedCustomerId
      ? tx
          .select()
          .from(schema.customers)
          .where(eq(schema.customers.id, requestedCustomerId))
          .get()
      : undefined;
    if (requestedCustomerId && !attachedCustomer) {
      throw new Error("CUSTOMER_NOT_FOUND");
    }
    if (requestedCredit && (!attachedCustomer || attachedCustomer.id === WALKIN_CUSTOMER_ID)) {
      throw new Error("CREDIT_CUSTOMER_REQUIRED");
    }

    // Validate optional prescription image URL (strictly gated by modulePrescriptionEnabled)
    let validatedPrescriptionUrl: string | null = null;
    if (input.prescriptionImageUrl && input.prescriptionImageUrl.trim()) {
      if (!settingsRow.modulePrescriptionEnabled) {
        validatedPrescriptionUrl = null;
      } else {
        const cleanRxUrl = input.prescriptionImageUrl.trim();
        if (!isSafePrescriptionImageUrl(cleanRxUrl)) {
          throw new Error("INVALID_PRESCRIPTION_IMAGE");
        }
        validatedPrescriptionUrl = cleanRxUrl;
      }
    }

    // Validate payments (allow partial/zero upfront when isCredit === true)
    const rawPayments = Array.isArray(input.payments) ? input.payments : [];
    if (!requestedCredit && rawPayments.length === 0) {
      throw new Error("PAYMENT_REQUIRED");
    }

    const cleanedPayments: PaymentRecord[] = [];
    let paidSum = 0;

    for (const p of rawPayments) {
      const amt = round2(p.amount);
      if (!Number.isFinite(amt) || amt < 0) {
        throw new Error("INVALID_PAYMENT");
      }
      if (amt === 0 && finalNetTotal > 0) continue;

      let tendered = p.tenderedAmount !== undefined ? round2(p.tenderedAmount) : amt;
      if (p.method === "cash" && tendered < amt - 0.01) {
        tendered = amt;
      }
      const change = p.method === "cash" ? Math.max(0, round2(tendered - amt)) : 0;

      paidSum = round2(paidSum + amt);
      cleanedPayments.push({
        id: `pmt-${crypto.randomUUID().slice(0, 8)}`,
        saleId,
        method: p.method,
        amount: amt,
        tenderedAmount: tendered,
        changeAmount: change,
      });
    }

    const creditAmount = requestedCredit
      ? Math.max(0, round2(finalNetTotal - paidSum))
      : 0;

    if (!requestedCredit && paidSum < finalNetTotal - 0.01) {
      throw new Error("INSUFFICIENT_PAYMENT");
    }

    if (requestedCredit && creditAmount > 0 && attachedCustomer) {
      const projectedBalance = round2((attachedCustomer.creditBalance || 0) + creditAmount);
      const limit = round2(attachedCustomer.creditLimit || 0);
      if (projectedBalance > limit + 0.001 && !input.hasCreditPinOverride && !input.hasDiscountPinOverride) {
        throw new Error("CREDIT_LIMIT_EXCEEDED");
      }
    }

    // Commit batch deductions and insert records atomically inside SQLite transaction
    for (const vb of virtualBatches) {
      if (!changedBatchIds.has(vb.id)) continue;
      tx.update(schema.batches)
        .set({ qtySmallestUnit: vb.qtySmallestUnit })
        .where(eq(schema.batches.id, vb.id))
        .run();
    }

    const loyaltyPointsEarned = attachedCustomer
      ? calculateLoyaltyPointsEarned(
          finalNetTotal,
          settingsRow.loyaltyPointsPer100Pkr ?? 1,
          attachedCustomer.id === WALKIN_CUSTOMER_ID
        )
      : 0;

    const saleRecord: SaleRecord = {
      id: saleId,
      billNo,
      shiftId: openShift.id,
      cashierId: input.cashierId,
      subtotal,
      itemDiscountTotal,
      billDiscountTotal,
      discountTotal,
      netTotal: finalNetTotal,
      status: "completed",
      voidReason: null,
      voidedBy: null,
      voidApprovedBy: null,
      patientName: hasControlled ? input.patientName!.trim() : input.patientName?.trim() || null,
      patientCnicOrPhone: input.patientCnicOrPhone?.trim() || null,
      doctorName: hasControlled ? input.doctorName!.trim() : input.doctorName?.trim() || null,
      prescriptionRef: hasControlled
        ? input.prescriptionRef!.trim()
        : input.prescriptionRef?.trim() || null,
      customerId: attachedCustomer?.id || null,
      fbrInvoiceNo,
      fbrQr,
      gstAmount,
      isCredit: requestedCredit && creditAmount > 0,
      prescriptionImageUrl: validatedPrescriptionUrl,
      createdAt,
    };

    const createdSaleItems: SaleItemRecord[] = plannedSlices.map((s) => ({
      id: `si-${crypto.randomUUID().slice(0, 8)}`,
      saleId,
      productId: s.product.id,
      batchId: s.batchId,
      unitLevel: s.unitLevel,
      qtySold: s.qtySold,
      qtySmallestUnit: s.qtySmallestUnit,
      unitPrice: s.unitPrice,
      itemDiscount: s.itemDiscount,
      costSnapshot: s.costSnapshot,
      returnedSmallestQty: 0,
    }));

    const controlledEntries: ControlledDrugRegisterRecord[] = [];
    for (const s of plannedSlices) {
      if (!s.product.isControlled) continue;
      const cdr: ControlledDrugRegisterRecord = {
        id: `cdr-${crypto.randomUUID().slice(0, 8)}`,
        entryDate: createdAt.slice(0, 10),
        entryType: "sale",
        refNo: billNo,
        productId: s.product.id,
        batchNo: s.batchNo,
        patientName: saleRecord.patientName,
        patientCnicOrPhone: saleRecord.patientCnicOrPhone,
        doctorName: saleRecord.doctorName,
        prescriptionRef: saleRecord.prescriptionRef,
        pharmacistLicenseNo: cashier?.pharmacistLicenseNo || null,
        openingQty: s.openingControlledQty,
        inQty: 0,
        outQty: s.qtySmallestUnit,
        closingQty: s.openingControlledQty - s.qtySmallestUnit,
        parentEntryId: null,
        correctionReason: null,
        createdBy: input.cashierId,
        createdAt,
      };
      controlledEntries.push(cdr);
    }

    tx.insert(schema.sales).values(saleRecord).run();
    if (createdSaleItems.length > 0) {
      tx.insert(schema.saleItems).values(createdSaleItems).run();
    }
    if (cleanedPayments.length > 0) {
      tx.insert(schema.payments).values(cleanedPayments).run();
    }
    if (controlledEntries.length > 0) {
      tx.insert(schema.controlledDrugRegister).values(controlledEntries).run();
    }
    if (attachedCustomer && (loyaltyPointsEarned > 0 || (requestedCredit && creditAmount > 0))) {
      tx.update(schema.customers)
        .set({
          loyaltyPoints: Math.max(0, (attachedCustomer.loyaltyPoints || 0) + loyaltyPointsEarned),
          creditBalance: round2((attachedCustomer.creditBalance || 0) + creditAmount),
          updatedAt: createdAt,
        })
        .where(eq(schema.customers.id, attachedCustomer.id))
        .run();
    }

    if (attachedCustomer && requestedCredit && creditAmount > 0) {
      tx.insert(schema.customerCreditLedger)
        .values({
          id: `ccl-${crypto.randomUUID().slice(0, 8)}`,
          customerId: attachedCustomer.id,
          entryDate: createdAt.slice(0, 10),
          entryType: "credit_sale",
          refId: billNo,
          debit: creditAmount,
          credit: 0,
          paymentMethod: null,
          shiftId: openShift.id,
          notes: `Credit sale ${billNo}${paidSum > 0 ? ` (paid upfront PKR ${paidSum.toFixed(2)})` : ""}`,
          createdBy: input.cashierId,
          createdAt,
        })
        .run();
    }

    const [enrichedCreated] = enrichSalesBatchFromExecutor(tx, [saleRecord]);
    return {
      sale: enrichedCreated,
      effectiveDiscountPct,
      roleDiscountLimit,
      controlledEntries,
      loyaltyPointsEarned,
      creditAmount,
    };
  });
}

export function voidSaleBill(input: {
  saleId: string;
  reason: string;
  voidedByUserId: string;
  approvedByUserId: string;
}): {
  sale: EnrichedSale;
  restoredUnits: number;
  controlledCorrections: number;
  loyaltyPointsReversed: number;
  creditReversed: number;
} {
  return withTx((tx) => {
    const sale = tx
      .select()
      .from(schema.sales)
      .where(or(eq(schema.sales.id, input.saleId), eq(schema.sales.billNo, input.saleId)))
      .get();
    if (!sale) throw new Error("SALE_NOT_FOUND");
    if (sale.status === "voided") throw new Error("ALREADY_VOIDED");
    if (!input.reason.trim() || input.reason.trim().length < 3) {
      throw new Error("REASON_REQUIRED");
    }

    const approver = tx
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, input.approvedByUserId))
      .get();
    const items = tx
      .select()
      .from(schema.saleItems)
      .where(eq(schema.saleItems.saleId, sale.id))
      .all();
    const existingReturn = tx
      .select({ id: schema.saleReturns.id })
      .from(schema.saleReturns)
      .where(eq(schema.saleReturns.originalSaleId, sale.id))
      .get();
    const hasReturns = Boolean(existingReturn) || items.some((si) => si.returnedSmallestQty > 0);
    if (hasReturns) {
      throw new Error("CANNOT_VOID_BILL_WITH_RETURNS");
    }
    const createdAt = nowIso();

    let restoredUnits = 0;
    let controlledCorrections = 0;

    for (const si of items) {
      const restoreQty = Math.max(0, si.qtySmallestUnit - si.returnedSmallestQty);
      if (restoreQty <= 0) continue;

      const product = tx
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, si.productId))
        .get();
      const openingControlledQty = product?.isControlled
        ? tx
            .select({ qtySmallestUnit: schema.batches.qtySmallestUnit })
            .from(schema.batches)
            .where(eq(schema.batches.productId, product.id))
            .all()
            .reduce((sum, b) => sum + b.qtySmallestUnit, 0)
        : 0;

      const targetBatch = tx
        .select()
        .from(schema.batches)
        .where(eq(schema.batches.id, si.batchId))
        .get();
      if (targetBatch) {
        tx.update(schema.batches)
          .set({ qtySmallestUnit: targetBatch.qtySmallestUnit + restoreQty })
          .where(eq(schema.batches.id, targetBatch.id))
          .run();
        restoredUnits += restoreQty;

        if (product?.isControlled) {
          tx.insert(schema.controlledDrugRegister)
            .values({
              id: `cdr-${crypto.randomUUID().slice(0, 8)}`,
              entryDate: createdAt.slice(0, 10),
              entryType: "correction",
              refNo: sale.billNo,
              productId: product.id,
              batchNo: targetBatch.batchNo,
              patientName: sale.patientName,
              patientCnicOrPhone: sale.patientCnicOrPhone,
              doctorName: sale.doctorName,
              prescriptionRef: sale.prescriptionRef,
              pharmacistLicenseNo: approver?.pharmacistLicenseNo || null,
              openingQty: openingControlledQty,
              inQty: restoreQty,
              outQty: 0,
              closingQty: openingControlledQty + restoreQty,
              parentEntryId: null,
              correctionReason: `Bill voided: ${input.reason.trim()}`,
              createdBy: input.voidedByUserId,
              createdAt,
            })
            .run();
          controlledCorrections += 1;
        }
      }
    }

    const updatedSale: SaleRecord = {
      ...sale,
      status: "voided",
      voidReason: input.reason.trim(),
      voidedBy: input.voidedByUserId,
      voidApprovedBy: input.approvedByUserId,
    };

    tx.update(schema.sales)
      .set({
        status: "voided",
        voidReason: updatedSale.voidReason,
        voidedBy: updatedSale.voidedBy,
        voidApprovedBy: updatedSale.voidApprovedBy,
      })
      .where(eq(schema.sales.id, sale.id))
      .run();

    let loyaltyPointsReversed = 0;
    let creditReversed = 0;
    if (sale.customerId && sale.customerId !== WALKIN_CUSTOMER_ID) {
      const cust = tx
        .select()
        .from(schema.customers)
        .where(eq(schema.customers.id, sale.customerId))
        .get();
      const settingsRow = tx.select().from(schema.settings).limit(1).get();
      if (cust && settingsRow) {
        loyaltyPointsReversed = calculateLoyaltyPointsEarned(
          sale.netTotal,
          settingsRow.loyaltyPointsPer100Pkr ?? 1,
          false
        );

        let nextCreditBalance = cust.creditBalance || 0;
        if (sale.isCredit) {
          const existingDebitRow = tx
            .select()
            .from(schema.customerCreditLedger)
            .where(
              and(
                eq(schema.customerCreditLedger.customerId, cust.id),
                eq(schema.customerCreditLedger.refId, sale.billNo),
                eq(schema.customerCreditLedger.entryType, "credit_sale")
              )
            )
            .get();

          const unpaidCredit = existingDebitRow
            ? Math.max(0, round2(existingDebitRow.debit))
            : (() => {
                const paidOnSale = tx
                  .select({ amount: schema.payments.amount })
                  .from(schema.payments)
                  .where(eq(schema.payments.saleId, sale.id))
                  .all()
                  .reduce((sum, p) => sum + p.amount, 0);
                return Math.max(0, round2(sale.netTotal - paidOnSale));
              })();

          if (unpaidCredit > 0) {
            creditReversed = unpaidCredit;
            nextCreditBalance = Math.max(0, round2((cust.creditBalance || 0) - unpaidCredit));
            tx.insert(schema.customerCreditLedger)
              .values({
                id: `ccl-${crypto.randomUUID().slice(0, 8)}`,
                customerId: cust.id,
                entryDate: createdAt.slice(0, 10),
                entryType: "adjustment",
                refId: sale.billNo,
                debit: 0,
                credit: unpaidCredit,
                paymentMethod: null,
                shiftId: sale.shiftId,
                notes: `Credit sale void reversal (${sale.billNo}): ${input.reason.trim()}`,
                createdBy: input.voidedByUserId,
                createdAt,
              })
              .run();
          }
        }

        if (loyaltyPointsReversed > 0 || creditReversed > 0) {
          tx.update(schema.customers)
            .set({
              loyaltyPoints: Math.max(0, (cust.loyaltyPoints || 0) - loyaltyPointsReversed),
              creditBalance: nextCreditBalance,
              updatedAt: createdAt,
            })
            .where(eq(schema.customers.id, cust.id))
            .run();
        }
      }
    }

    const [enrichedVoided] = enrichSalesBatchFromExecutor(tx, [updatedSale]);
    return {
      sale: enrichedVoided,
      restoredUnits,
      controlledCorrections,
      loyaltyPointsReversed,
      creditReversed,
    };
  });
}

export interface CreateSaleReturnItemInput {
  saleItemId: string;
  qtyReturnedSmallest: number;
  condition: "sellable" | "non_sellable";
}

export function createSaleReturn(input: {
  originalSaleId: string;
  items: CreateSaleReturnItemInput[];
  refundMethod: "cash" | "exchange";
  reason: string;
  actorUserId: string;
  actorRole: UserRole;
  permissions?: Record<string, boolean>;
  approvedByUserId?: string | null;
}): {
  saleReturn: SaleReturnRecord;
  returnItems: SaleReturnItemRecord[];
  requiresOwnerApproval: boolean;
  controlledCorrections: number;
  loyaltyPointsReversed: number;
} {
  return withTx((tx) => {
    const effectivePermissions = input.permissions || getRolePermissionsMap(input.actorRole);
    const returnLock = isPermissionLocked(input.actorRole, "pos.process_return");
    if (returnLock.locked && !returnLock.enforcedValue) {
      throw new Error("RETURN_FORBIDDEN");
    }
    const canProcessReturnDirectly =
      input.actorRole === "owner" ||
      hasPermission(input.actorRole, "pos.process_return", effectivePermissions);

    const settingsRow = tx.select().from(schema.settings).limit(1).get();
    if (!settingsRow) {
      throw new Error("SETTINGS_NOT_FOUND");
    }

    const sale = tx
      .select()
      .from(schema.sales)
      .where(
        or(
          eq(schema.sales.id, input.originalSaleId),
          eq(schema.sales.billNo, input.originalSaleId)
        )
      )
      .get();
    if (!sale) throw new Error("SALE_NOT_FOUND");
    if (sale.status === "voided") throw new Error("CANNOT_RETURN_VOIDED_BILL");
    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new Error("RETURN_ITEMS_REQUIRED");
    }
    if (!input.reason.trim() || input.reason.trim().length < 3) {
      throw new Error("REASON_REQUIRED");
    }

    const openShift = tx
      .select()
      .from(schema.shifts)
      .where(eq(schema.shifts.status, "open"))
      .limit(1)
      .get() || null;
    if (input.refundMethod === "cash" && !openShift) {
      throw new Error("NO_OPEN_SHIFT_FOR_CASH_REFUND");
    }

    const saleMs = new Date(sale.createdAt).getTime();
    const daysSinceSale = Number.isFinite(saleMs)
      ? Math.max(0, Math.floor((Date.now() - saleMs) / 86400000))
      : 0;
    const outOfPolicyWindow = daysSinceSale > settingsRow.returnPolicyDays;

    const now = new Date();
    let requiresOwnerApproval = !canProcessReturnDirectly || outOfPolicyWindow;

    const createdAt = nowIso();
    const saleReturnId = `sret-${crypto.randomUUID().slice(0, 8)}`;
    const preparedItems: Array<{
      saleItem: SaleItemRecord;
      batch: BatchRecord;
      product: ProductRecord;
      qtyReturnedSmallest: number;
      condition: "sellable" | "non_sellable";
      refundAmount: number;
    }> = [];

    const saleItemsForSale = tx
      .select()
      .from(schema.saleItems)
      .where(eq(schema.saleItems.saleId, sale.id))
      .all();
    const saleItemsById = new Map(saleItemsForSale.map((si) => [si.id, si]));

    const saleDiscountFactor =
      sale.subtotal > 0 ? Math.max(0, sale.netTotal / sale.subtotal) : 1;

    for (const rawItem of input.items) {
      const qty = Math.floor(rawItem.qtyReturnedSmallest);
      if (!Number.isInteger(qty) || qty <= 0) {
        throw new Error("INVALID_RETURN_QTY");
      }
      const saleItem = saleItemsById.get(rawItem.saleItemId);
      if (!saleItem) throw new Error("SALE_ITEM_NOT_FOUND");

      const remainingReturnable = saleItem.qtySmallestUnit - saleItem.returnedSmallestQty;
      if (qty > remainingReturnable) {
        throw new Error("RETURN_QTY_EXCEEDS_SOLD");
      }

      const batch = tx
        .select()
        .from(schema.batches)
        .where(eq(schema.batches.id, saleItem.batchId))
        .get();
      if (!batch) throw new Error("BATCH_NOT_FOUND");

      const product = tx
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, saleItem.productId))
        .get();
      if (!product) throw new Error("PRODUCT_NOT_FOUND");

      const isExpiredBatch = getDaysUntilExpiry(batch.expiryDate, now) <= 0;
      if (isExpiredBatch || product.isControlled) {
        requiresOwnerApproval = true;
      }

      // Calculate net unit price paid on original sale item after item + proportional bill discount
      const itemGross = saleItem.qtySold * saleItem.unitPrice;
      const itemAfterItemDisc = Math.max(0, itemGross - saleItem.itemDiscount);
      const effectiveLineNet =
        sale.subtotal - sale.itemDiscountTotal > 0
          ? itemAfterItemDisc *
            ((sale.subtotal - sale.itemDiscountTotal - sale.billDiscountTotal) /
              (sale.subtotal - sale.itemDiscountTotal))
          : itemAfterItemDisc * saleDiscountFactor;

      const perSmallestPaid =
        saleItem.qtySmallestUnit > 0 ? effectiveLineNet / saleItem.qtySmallestUnit : 0;
      const refundAmount = round2(perSmallestPaid * qty);

      preparedItems.push({
        saleItem,
        batch,
        product,
        qtyReturnedSmallest: qty,
        condition: rawItem.condition,
        refundAmount,
      });
    }

    if (requiresOwnerApproval && input.actorRole !== "owner" && !input.approvedByUserId) {
      throw new Error("OWNER_APPROVAL_REQUIRED");
    }

    const effectiveApproverId = input.approvedByUserId || input.actorUserId;
    const approver = tx
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, effectiveApproverId))
      .get();

    let totalRefundAmount = 0;
    let controlledCorrections = 0;
    const createdReturnItems: SaleReturnItemRecord[] = [];

    for (const prep of preparedItems) {
      const openingControlledQty = prep.product.isControlled
        ? tx
            .select({ qtySmallestUnit: schema.batches.qtySmallestUnit })
            .from(schema.batches)
            .where(eq(schema.batches.productId, prep.product.id))
            .all()
            .reduce((sum, b) => sum + b.qtySmallestUnit, 0)
        : 0;

      const latestSaleItem = tx
        .select()
        .from(schema.saleItems)
        .where(eq(schema.saleItems.id, prep.saleItem.id))
        .get()!;
      tx.update(schema.saleItems)
        .set({
          returnedSmallestQty: latestSaleItem.returnedSmallestQty + prep.qtyReturnedSmallest,
        })
        .where(eq(schema.saleItems.id, prep.saleItem.id))
        .run();

      const currentBatch = tx
        .select()
        .from(schema.batches)
        .where(eq(schema.batches.id, prep.batch.id))
        .get()!;
      tx.update(schema.batches)
        .set({
          qtySmallestUnit:
            prep.condition === "sellable"
              ? currentBatch.qtySmallestUnit + prep.qtyReturnedSmallest
              : currentBatch.qtySmallestUnit,
          nonSellableQty:
            prep.condition === "non_sellable"
              ? currentBatch.nonSellableQty + prep.qtyReturnedSmallest
              : currentBatch.nonSellableQty,
        })
        .where(eq(schema.batches.id, currentBatch.id))
        .run();

      totalRefundAmount = round2(totalRefundAmount + prep.refundAmount);

      createdReturnItems.push({
        id: `sri-${crypto.randomUUID().slice(0, 8)}`,
        saleReturnId,
        saleItemId: prep.saleItem.id,
        productId: prep.product.id,
        batchId: currentBatch.id,
        qtyReturnedSmallest: prep.qtyReturnedSmallest,
        condition: prep.condition,
        refundAmount: prep.refundAmount,
      });

      if (prep.product.isControlled) {
        const inQty = prep.condition === "sellable" ? prep.qtyReturnedSmallest : 0;
        tx.insert(schema.controlledDrugRegister)
          .values({
            id: `cdr-${crypto.randomUUID().slice(0, 8)}`,
            entryDate: createdAt.slice(0, 10),
            entryType: "correction",
            refNo: sale.billNo,
            productId: prep.product.id,
            batchNo: currentBatch.batchNo,
            patientName: sale.patientName,
            patientCnicOrPhone: sale.patientCnicOrPhone,
            doctorName: sale.doctorName,
            prescriptionRef: sale.prescriptionRef,
            pharmacistLicenseNo: approver?.pharmacistLicenseNo || null,
            openingQty: openingControlledQty,
            inQty,
            outQty: 0,
            closingQty: openingControlledQty + inQty,
            parentEntryId: null,
            correctionReason: `Sale return (${prep.condition}): ${input.reason.trim()}`,
            createdBy: input.actorUserId,
            createdAt,
          })
          .run();
        controlledCorrections += 1;
      }
    }

    const saleReturn: SaleReturnRecord = {
      id: saleReturnId,
      originalSaleId: sale.id,
      shiftId: input.refundMethod === "cash" && openShift ? openShift.id : null,
      refundMethod: input.refundMethod,
      refundAmount: totalRefundAmount,
      approvedByUserId: effectiveApproverId,
      reason: input.reason.trim(),
      createdAt,
    };

    tx.insert(schema.saleReturns).values(saleReturn).run();
    if (createdReturnItems.length > 0) {
      tx.insert(schema.saleReturnItems).values(createdReturnItems).run();
    }

    let loyaltyPointsReversed = 0;
    if (sale.customerId && sale.customerId !== WALKIN_CUSTOMER_ID) {
      const cust = tx
        .select()
        .from(schema.customers)
        .where(eq(schema.customers.id, sale.customerId))
        .get();
      if (cust) {
        loyaltyPointsReversed = calculateLoyaltyPointsReversed(
          totalRefundAmount,
          sale.netTotal,
          settingsRow.loyaltyPointsPer100Pkr ?? 1,
          false
        );
        if (loyaltyPointsReversed > 0) {
          tx.update(schema.customers)
            .set({
              loyaltyPoints: Math.max(0, (cust.loyaltyPoints || 0) - loyaltyPointsReversed),
              updatedAt: createdAt,
            })
            .where(eq(schema.customers.id, cust.id))
            .run();
        }
      }
    }

    return {
      saleReturn,
      returnItems: createdReturnItems,
      requiresOwnerApproval,
      controlledCorrections,
      loyaltyPointsReversed,
    };
  });
}

// ============================================================================
// STEP 5: DRAP CONTROLLED REGISTER, 8 P0 REPORTS & ENCRYPTED BACKUP/RESTORE
// ============================================================================

export interface EnrichedControlledEntry extends ControlledDrugRegisterRecord {
  productBrandName: string;
  productGeneric: string;
  productStrength: string;
  drapSchedule: string | null;
  createdByName: string;
  createdByRole: UserRole;
  parentRefNo: string | null;
  balanceValid: boolean;
  prescriptionImageUrl?: string | null;
}

export function listControlledDrugRegister(filters?: {
  from?: string;
  to?: string;
  productId?: string;
  entryType?: string;
  search?: string;
}): {
  shop: {
    shopName: string;
    address: string;
    phone: string;
    drugSaleLicenseNo: string;
    ntn: string | null;
  };
  products: Array<{
    id: string;
    brandName: string;
    genericFormula: string;
    strength: string;
    drapSchedule: string | null;
    currentStock: number;
  }>;
  entries: EnrichedControlledEntry[];
  totals: {
    entriesCount: number;
    totalIn: number;
    totalOut: number;
    integrityValidCount: number;
  };
} {
  const store = loadStore();

  const controlledProducts = store.products
    .filter((p) => p.isControlled)
    .map((p) => ({
      id: p.id,
      brandName: p.brandName,
      genericFormula: p.genericFormula,
      strength: p.strength,
      drapSchedule: p.drapSchedule,
      currentStock: store.batches
        .filter((b) => b.productId === p.id)
        .reduce((sum, b) => sum + b.qtySmallestUnit, 0),
    }));

  let rows: EnrichedControlledEntry[] = [...store.controlledDrugRegister]
    .sort((a, b) => {
      const dateCmp = a.entryDate.localeCompare(b.entryDate);
      if (dateCmp !== 0) return dateCmp;
      return a.createdAt.localeCompare(b.createdAt);
    })
    .map((entry) => {
      const product = store.products.find((p) => p.id === entry.productId);
      const actor = store.users.find((u) => u.id === entry.createdBy);
      const parent = entry.parentEntryId
        ? store.controlledDrugRegister.find((p) => p.id === entry.parentEntryId)
        : undefined;
      const linkedSale =
        entry.entryType === "sale"
          ? store.sales.find((s) => s.billNo === entry.refNo)
          : undefined;
      return {
        ...entry,
        productBrandName: product?.brandName || entry.productId,
        productGeneric: product?.genericFormula || "",
        productStrength: product?.strength || "",
        drapSchedule: product?.drapSchedule || "DRAP Controlled",
        createdByName: actor?.name || entry.createdBy,
        createdByRole: actor?.role || "pharmacist",
        parentRefNo: parent?.refNo || null,
        balanceValid: entry.openingQty + entry.inQty - entry.outQty === entry.closingQty,
        prescriptionImageUrl: linkedSale?.prescriptionImageUrl ?? null,
      };
    });

  if (filters?.from) {
    rows = rows.filter((r) => r.entryDate >= filters.from!);
  }
  if (filters?.to) {
    rows = rows.filter((r) => r.entryDate <= filters.to!);
  }
  if (filters?.productId && filters.productId !== "all") {
    rows = rows.filter((r) => r.productId === filters.productId);
  }
  if (filters?.entryType && filters.entryType !== "all") {
    rows = rows.filter((r) => r.entryType === filters.entryType);
  }
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    rows = rows.filter((r) =>
      [
        r.refNo,
        r.productBrandName,
        r.productGeneric,
        r.batchNo,
        r.patientName,
        r.patientCnicOrPhone,
        r.doctorName,
        r.prescriptionRef,
        r.correctionReason,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }

  return {
    shop: {
      shopName: store.settings.shopName,
      address: store.settings.address,
      phone: store.settings.phone,
      drugSaleLicenseNo: store.settings.drugSaleLicenseNo,
      ntn: store.settings.ntn,
    },
    products: controlledProducts,
    entries: rows,
    totals: {
      entriesCount: rows.length,
      totalIn: rows.reduce((s, r) => s + r.inQty, 0),
      totalOut: rows.reduce((s, r) => s + r.outQty, 0),
      integrityValidCount: rows.filter((r) => r.balanceValid).length,
    },
  };
}

export function createControlledCorrectionEntry(input: {
  parentEntryId: string;
  deltaQty: number;
  reason: string;
  actorUserId: string;
  approverUserId?: string | null;
}): {
  entry: EnrichedControlledEntry;
  newBatchQty: number;
} {
  return withTx((tx) => {
    const parent = tx
      .select()
      .from(schema.controlledDrugRegister)
      .where(eq(schema.controlledDrugRegister.id, input.parentEntryId))
      .get();
    if (!parent) throw new Error("PARENT_ENTRY_NOT_FOUND");

    const delta = Math.trunc(input.deltaQty);
    if (!Number.isInteger(delta) || delta === 0) {
      throw new Error("INVALID_CORRECTION_DELTA");
    }
    const cleanReason = input.reason.trim();
    if (cleanReason.length < 3) {
      throw new Error("REASON_REQUIRED");
    }

    const product = tx
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, parent.productId))
      .get();
    if (!product) throw new Error("PRODUCT_NOT_FOUND");

    const productBatches = tx
      .select()
      .from(schema.batches)
      .where(eq(schema.batches.productId, parent.productId))
      .all();

    // Locate target batch safely without permitting negative stock
    const targetBatch =
      productBatches.find((b) => b.batchNo === parent.batchNo) || productBatches[0];
    if (!targetBatch) throw new Error("BATCH_NOT_FOUND");

    const nextBatchQty = targetBatch.qtySmallestUnit + delta;
    if (nextBatchQty < 0) {
      throw new Error("NEGATIVE_STOCK_BLOCKED");
    }

    const openingQty = productBatches.reduce((sum, b) => sum + b.qtySmallestUnit, 0);

    tx.update(schema.batches)
      .set({ qtySmallestUnit: nextBatchQty })
      .where(eq(schema.batches.id, targetBatch.id))
      .run();

    const actor = tx
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, input.actorUserId))
      .get();
    const approver = input.approverUserId
      ? tx
          .select()
          .from(schema.users)
          .where(eq(schema.users.id, input.approverUserId))
          .get()
      : undefined;
    const createdAt = nowIso();
    const inQty = delta > 0 ? delta : 0;
    const outQty = delta < 0 ? Math.abs(delta) : 0;

    const entry: ControlledDrugRegisterRecord = {
      id: `cdr-${crypto.randomUUID().slice(0, 8)}`,
      entryDate: createdAt.slice(0, 10),
      entryType: "correction",
      refNo: `CORR-${parent.refNo}`,
      productId: parent.productId,
      batchNo: targetBatch.batchNo,
      patientName: parent.patientName,
      patientCnicOrPhone: parent.patientCnicOrPhone,
      doctorName: parent.doctorName,
      prescriptionRef: parent.prescriptionRef,
      pharmacistLicenseNo:
        actor?.pharmacistLicenseNo || approver?.pharmacistLicenseNo || parent.pharmacistLicenseNo,
      openingQty,
      inQty,
      outQty,
      closingQty: openingQty + inQty - outQty,
      parentEntryId: parent.id,
      correctionReason: cleanReason,
      createdBy: input.actorUserId,
      createdAt,
    };

    tx.insert(schema.controlledDrugRegister).values(entry).run();

    return {
      entry: {
        ...entry,
        productBrandName: product.brandName,
        productGeneric: product.genericFormula,
        productStrength: product.strength,
        drapSchedule: product.drapSchedule || "DRAP Controlled",
        createdByName: actor?.name || input.actorUserId,
        createdByRole: actor?.role || "pharmacist",
        parentRefNo: parent.refNo,
        balanceValid: entry.openingQty + entry.inQty - entry.outQty === entry.closingQty,
      },
      newBatchQty: nextBatchQty,
    };
  });
}

export type ReportTypeKey =
  | "daily_sales_cash"
  | "profit_margin"
  | "expiry_loss"
  | "near_expiry_suppliers"
  | "stock_valuation"
  | "controlled_register"
  | "supplier_ledger"
  | "discount_return_void"
  | "dead_stock"
  | "top_slow_moving"
  | "supplier_purchases"
  | "stock_variance"
  | "gst_fbr_tax"
  | "customer_credit";

function isWithinDateRange(isoTimestamp: string, from?: string, to?: string): boolean {
  const datePart = isoTimestamp.slice(0, 10);
  if (from && datePart < from) return false;
  if (to && datePart > to) return false;
  return true;
}

export function generateReportData(
  type: ReportTypeKey,
  filters: { from?: string; to?: string; deadStockDays?: number },
  viewerRole: UserRole,
  permissions?: Record<string, boolean>
): Record<string, unknown> {
  const effectivePermissions = permissions || getRolePermissionsMap(viewerRole);
  const canViewProfitCost = hasPermission(viewerRole, "reports.profit_cost", effectivePermissions);

  if (type === "profit_margin" && !canViewProfitCost) {
    throw new Error("FORBIDDEN_PROFIT_REPORT");
  }
  if (
    (type === "supplier_ledger" || type === "supplier_purchases") &&
    !hasPermission(viewerRole, "purchases.manage", effectivePermissions)
  ) {
    throw new Error("FORBIDDEN_SUPPLIER_REPORT");
  }
  if (
    type === "controlled_register" &&
    !hasPermission(viewerRole, "pos.controlled_drug_sale", effectivePermissions)
  ) {
    throw new Error("FORBIDDEN_CONTROLLED_REPORT");
  }

  const store = loadStore();
  const isOwner = canViewProfitCost;
  const from = filters.from || undefined;
  const to = filters.to || undefined;

  if (type === "gst_fbr_tax") {
    const completedFbrSales = store.sales
      .filter(
        (s) =>
          s.status === "completed" &&
          isWithinDateRange(s.createdAt, from, to) &&
          (s.fbrInvoiceNo || s.gstAmount > 0)
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const rows = completedFbrSales.map((s) => {
      const cust = s.customerId ? store.customers.find((c) => c.id === s.customerId) : undefined;
      const taxableAmount = round2(Math.max(0, s.netTotal - s.gstAmount));
      return {
        date: s.createdAt.slice(0, 10),
        billNo: s.billNo,
        fbrInvoiceNo: s.fbrInvoiceNo || "—",
        customerName: cust?.name || s.patientName || "Walk-in",
        taxableAmount,
        gstAmount: round2(s.gstAmount),
        netTotal: round2(s.netTotal),
        isCredit: Boolean(s.isCredit),
      };
    });

    return {
      type,
      from,
      to,
      moduleEnabled: Boolean(store.settings.moduleFbrEnabled),
      fbrPosId: store.settings.fbrPosId || "POS001",
      gstRatePct: store.settings.fbrGstRatePct ?? 0,
      summary: {
        invoicesCount: rows.length,
        taxableTotal: round2(rows.reduce((sum, r) => sum + r.taxableAmount, 0)),
        gstTotal: round2(rows.reduce((sum, r) => sum + r.gstAmount, 0)),
        grossWithTaxTotal: round2(rows.reduce((sum, r) => sum + r.netTotal, 0)),
      },
      rows,
    };
  }

  if (type === "customer_credit") {
    const salesInRange = store.sales.filter(
      (s) => s.status === "completed" && isWithinDateRange(s.createdAt, from, to)
    );
    const ledgerInRange = (store.customerCreditLedger ?? []).filter((l) =>
      isWithinDateRange(l.createdAt, from, to)
    );

    const rows = store.customers
      .filter((c) => c.id !== WALKIN_CUSTOMER_ID)
      .map((c) => {
        const custSales = salesInRange.filter((s) => s.customerId === c.id);
        const custCreditEntries = ledgerInRange.filter((l) => l.customerId === c.id);
        const totalSales = round2(custSales.reduce((sum, s) => sum + s.netTotal, 0));
        const creditBilled = round2(
          custCreditEntries
            .filter((l) => l.entryType === "credit_sale")
            .reduce((sum, l) => sum + l.debit, 0)
        );
        const paymentsReceived = round2(
          custCreditEntries
            .filter((l) => l.entryType === "payment")
            .reduce((sum, l) => sum + l.credit, 0)
        );
        return {
          customerId: c.id,
          name: c.name,
          phone: c.phone,
          visitsCount: custSales.length,
          totalSales,
          creditBilled,
          paymentsReceived,
          creditLimit: round2(c.creditLimit || 0),
          creditBalance: round2(c.creditBalance || 0),
          loyaltyPoints: c.loyaltyPoints || 0,
        };
      })
      .sort((a, b) => b.creditBalance - a.creditBalance || b.totalSales - a.totalSales);

    return {
      type,
      from,
      to,
      moduleEnabled: Boolean(store.settings.moduleCreditEnabled),
      summary: {
        customersCount: rows.length,
        totalSales: round2(rows.reduce((sum, r) => sum + r.totalSales, 0)),
        totalCreditBilled: round2(rows.reduce((sum, r) => sum + r.creditBilled, 0)),
        totalPaymentsReceived: round2(rows.reduce((sum, r) => sum + r.paymentsReceived, 0)),
        totalReceivableBalance: round2(rows.reduce((sum, r) => sum + r.creditBalance, 0)),
      },
      rows,
    };
  }

  if (type === "daily_sales_cash") {
    const salesInRange = store.sales.filter((s) => isWithinDateRange(s.createdAt, from, to));
    const returnsInRange = store.saleReturns.filter((r) => isWithinDateRange(r.createdAt, from, to));
    const shiftsInRange = store.shifts.filter((sh) => isWithinDateRange(sh.openedAt, from, to));

    const completedSales = salesInRange.filter((s) => s.status === "completed");
    const voidedSales = salesInRange.filter((s) => s.status === "voided");

    const paymentTotals: Record<PaymentMethod, number> = {
      cash: 0,
      card: 0,
      jazzcash: 0,
      easypaisa: 0,
      bank_raast: 0,
    };
    const completedIds = new Set(completedSales.map((s) => s.id));
    for (const p of store.payments) {
      if (completedIds.has(p.saleId)) {
        paymentTotals[p.method] = round2(paymentTotals[p.method] + p.amount);
      }
    }

    const dailyMap = new Map<
      string,
      {
        date: string;
        billsCount: number;
        voidedCount: number;
        grossSales: number;
        discounts: number;
        netSales: number;
        returnsAmount: number;
        netAfterReturns: number;
      }
    >();

    for (const s of salesInRange) {
      const date = s.createdAt.slice(0, 10);
      const cur = dailyMap.get(date) || {
        date,
        billsCount: 0,
        voidedCount: 0,
        grossSales: 0,
        discounts: 0,
        netSales: 0,
        returnsAmount: 0,
        netAfterReturns: 0,
      };
      if (s.status === "completed") {
        cur.billsCount += 1;
        cur.grossSales = round2(cur.grossSales + s.subtotal);
        cur.discounts = round2(cur.discounts + s.discountTotal);
        cur.netSales = round2(cur.netSales + s.netTotal);
      } else {
        cur.voidedCount += 1;
      }
      dailyMap.set(date, cur);
    }

    for (const r of returnsInRange) {
      const date = r.createdAt.slice(0, 10);
      const cur = dailyMap.get(date) || {
        date,
        billsCount: 0,
        voidedCount: 0,
        grossSales: 0,
        discounts: 0,
        netSales: 0,
        returnsAmount: 0,
        netAfterReturns: 0,
      };
      cur.returnsAmount = round2(cur.returnsAmount + r.refundAmount);
      dailyMap.set(date, cur);
    }

    const dailyRows = Array.from(dailyMap.values())
      .map((row) => ({
        ...row,
        netAfterReturns: round2(row.netSales - row.returnsAmount),
      }))
      .sort((a, b) => b.date.localeCompare(a.date));

    const shiftRows = shiftsInRange
      .map((sh) => buildShiftSummary(store, sh))
      .sort((a, b) => b.openedAt.localeCompare(a.openedAt))
      .map((sh) => ({
        shiftId: sh.id,
        openedByName: sh.openedByName,
        openedAt: sh.openedAt,
        closedAt: sh.closedAt,
        status: sh.status,
        billsCount: sh.billsCount,
        openingCash: sh.openingCash,
        cashSales: sh.paymentTotals.cash,
        cashIn: sh.cashInTotal,
        cashOut: sh.cashOutTotal,
        cashRefunds: sh.cashRefundsTotal,
        expectedCash: sh.expectedCash ?? sh.computedExpectedCash,
        countedCash: sh.countedCash,
        cashDifference: sh.cashDifference,
        grossSalesTotal: sh.grossSalesTotal,
      }));

    const grossSales = round2(completedSales.reduce((sum, s) => sum + s.subtotal, 0));
    const totalDiscounts = round2(completedSales.reduce((sum, s) => sum + s.discountTotal, 0));
    const netSales = round2(completedSales.reduce((sum, s) => sum + s.netTotal, 0));
    const returnsTotal = round2(returnsInRange.reduce((sum, r) => sum + r.refundAmount, 0));

    return {
      type,
      from,
      to,
      summary: {
        totalBills: completedSales.length,
        voidedBills: voidedSales.length,
        grossSales,
        totalDiscounts,
        netSales,
        returnsTotal,
        netAfterReturns: round2(netSales - returnsTotal),
        paymentTotals,
      },
      dailyRows,
      shiftRows,
    };
  }

  if (type === "profit_margin") {
    const completedSales = store.sales.filter(
      (s) => s.status === "completed" && isWithinDateRange(s.createdAt, from, to)
    );
    const rows: Array<{
      billNo: string;
      date: string;
      productName: string;
      batchNo: string;
      qtySmallestNet: number;
      revenue: number;
      cost: number;
      grossProfit: number;
      marginPct: number;
    }> = [];

    let totalRevenue = 0;
    let totalCost = 0;

    for (const sale of completedSales) {
      const items = store.saleItems.filter((si) => si.saleId === sale.id);
      const afterItem = Math.max(0, sale.subtotal - sale.itemDiscountTotal);
      const billRatio =
        afterItem > 0 ? Math.max(0, (afterItem - sale.billDiscountTotal) / afterItem) : 1;

      for (const si of items) {
        const effectiveQty = Math.max(0, si.qtySmallestUnit - si.returnedSmallestQty);
        if (effectiveQty <= 0) continue;

        const retainedFraction = si.qtySmallestUnit > 0 ? effectiveQty / si.qtySmallestUnit : 1;
        const itemGross = si.qtySold * si.unitPrice;
        const itemNetAfterItem = Math.max(0, itemGross - si.itemDiscount);
        const revenue = round2(itemNetAfterItem * billRatio * retainedFraction);
        const cost = round2(effectiveQty * si.costSnapshot);
        const grossProfit = round2(revenue - cost);
        const marginPct = revenue > 0 ? round2((grossProfit / revenue) * 100) : 0;

        const product = store.products.find((p) => p.id === si.productId);
        const batch = store.batches.find((b) => b.id === si.batchId);

        totalRevenue = round2(totalRevenue + revenue);
        totalCost = round2(totalCost + cost);

        rows.push({
          billNo: sale.billNo,
          date: sale.createdAt.slice(0, 10),
          productName: product ? `${product.brandName} ${product.strength}` : si.productId,
          batchNo: batch?.batchNo || si.batchId,
          qtySmallestNet: effectiveQty,
          revenue,
          cost,
          grossProfit,
          marginPct,
        });
      }
    }

    const totalProfit = round2(totalRevenue - totalCost);
    const overallMarginPct = totalRevenue > 0 ? round2((totalProfit / totalRevenue) * 100) : 0;

    return {
      type,
      from,
      to,
      summary: {
        itemsCount: rows.length,
        totalRevenue,
        totalCost,
        totalProfit,
        overallMarginPct,
      },
      rows,
    };
  }

  if (type === "expiry_loss") {
    const now = new Date();
    const rows: Array<{
      source: string;
      productName: string;
      batchNo: string;
      expiryDate: string;
      supplierName: string;
      unitsLost: number;
      mrpValue: number;
      costLoss: number | null;
      notes: string;
    }> = [];

    for (const batch of store.batches) {
      const days = getDaysUntilExpiry(batch.expiryDate, now);
      const isExpired = days <= 0;
      const unitsLost = (isExpired ? batch.qtySmallestUnit : 0) + batch.nonSellableQty;
      if (unitsLost <= 0) continue;

      const product = store.products.find((p) => p.id === batch.productId);
      const supplier = store.suppliers.find((s) => s.id === batch.supplierId);
      const unitMrp = product ? batch.mrp / Math.max(1, product.boxSize) : batch.mrp;

      rows.push({
        source: isExpired ? "Expired Batch Stock" : "Damaged / Non-Sellable",
        productName: product ? `${product.brandName} ${product.strength}` : batch.productId,
        batchNo: batch.batchNo,
        expiryDate: batch.expiryDate,
        supplierName: supplier?.name || "Unassigned",
        unitsLost,
        mrpValue: round2(unitsLost * unitMrp),
        costLoss: isOwner ? round2(unitsLost * batch.bonusAdjustedCost) : null,
        notes: isExpired
          ? `Expired ${Math.abs(days)}d ago (${batch.qtySmallestUnit} sellable locked + ${batch.nonSellableQty} non-sellable)`
          : `${batch.nonSellableQty} non-sellable units`,
      });
    }

    for (const ret of store.purchaseReturns) {
      if (!isWithinDateRange(ret.createdAt, from, to)) continue;
      if (ret.reason !== "expiry" && ret.reason !== "damage") continue;
      const product = store.products.find((p) => p.id === ret.productId);
      const batch = store.batches.find((b) => b.id === ret.batchId);
      const supplier = store.suppliers.find((s) => s.id === ret.supplierId);
      rows.push({
        source: `Supplier Return (${ret.reason})`,
        productName: product ? `${product.brandName} ${product.strength}` : ret.productId,
        batchNo: batch?.batchNo || ret.batchId,
        expiryDate: batch?.expiryDate || "—",
        supplierName: supplier?.name || ret.supplierId,
        unitsLost: ret.qtySmallestUnit,
        mrpValue: round2(ret.creditAmount),
        costLoss: isOwner ? round2(ret.creditAmount) : null,
        notes: ret.notes || `Returned (${ret.returnSource})`,
      });
    }

    return {
      type,
      from,
      to,
      isOwner,
      summary: {
        rowsCount: rows.length,
        totalUnitsLost: rows.reduce((s, r) => s + r.unitsLost, 0),
        totalMrpValue: round2(rows.reduce((s, r) => s + r.mrpValue, 0)),
        totalCostLoss: isOwner
          ? round2(rows.reduce((s, r) => s + (r.costLoss ?? 0), 0))
          : null,
      },
      rows,
    };
  }

  if (type === "near_expiry_suppliers") {
    const plan = getExpiryPlanItems();
    const nearItems = plan.items.filter(
      (b) => b.expiryStatus === "urgent_7d" || b.expiryStatus === "near_15d"
    );

    const rows = nearItems.map((b) => {
      const sup = store.suppliers.find((s) => s.id === b.supplierId);
      const prod = store.products.find((p) => p.id === b.productId);
      const unitMrp = prod ? b.mrp / Math.max(1, prod.boxSize) : b.mrp;
      const returnEligible = b.daysRemaining >= (sup?.expiryReturnDays ?? 30);

      return {
        supplierName: sup?.name || b.supplierName,
        supplierPhone: sup?.phone || "—",
        expiryReturnDays: sup?.expiryReturnDays ?? 30,
        productName: `${b.productBrandName} ${b.productStrength}`.trim(),
        batchNo: b.batchNo,
        expiryDate: b.expiryDate,
        daysRemaining: b.daysRemaining,
        alertWindow:
          b.expiryStatus === "urgent_7d"
            ? `${store.settings.followupExpiryAlertDays}-Day Urgent`
            : `${store.settings.primaryExpiryAlertDays}-Day Alert`,
        qtySmallestUnit: b.qtySmallestUnit,
        packBreakdown: b.packBreakdown,
        mrpValue: round2(b.qtySmallestUnit * unitMrp),
        costValue: isOwner ? round2(b.costValue) : null,
        returnEligible,
        suggestedAction: b.effectiveAction,
      };
    });

    return {
      type,
      from,
      to,
      isOwner,
      summary: {
        batchesCount: rows.length,
        totalUnitsAtRisk: rows.reduce((s, r) => s + r.qtySmallestUnit, 0),
        totalMrpAtRisk: round2(rows.reduce((s, r) => s + r.mrpValue, 0)),
        totalCostAtRisk: isOwner
          ? round2(rows.reduce((s, r) => s + (r.costValue ?? 0), 0))
          : null,
      },
      rows,
    };
  }

  if (type === "stock_valuation") {
    const now = new Date();
    const rows = store.products
      .filter((p) => p.isActive)
      .map((p) => {
        const sellableBatches = store.batches.filter(
          (b) =>
            b.productId === p.id &&
            b.qtySmallestUnit > 0 &&
            getDaysUntilExpiry(b.expiryDate, now) > 0
        );
        const sellableUnits = sellableBatches.reduce((s, b) => s + b.qtySmallestUnit, 0);
        const mrpValuation = round2(
          (sellableUnits / Math.max(1, p.boxSize)) * p.mrp
        );
        const costValuation = isOwner
          ? round2(
              sellableBatches.reduce(
                (s, b) => s + b.qtySmallestUnit * b.bonusAdjustedCost,
                0
              )
            )
          : null;
        const potentialProfit =
          isOwner && costValuation !== null ? round2(mrpValuation - costValuation) : null;

        return {
          productId: p.id,
          brandName: formatMedicineLabel(p.brandName, p.strength),
          genericFormula: p.genericFormula,
          category: p.category,
          sellableUnits,
          packBreakdown: formatPackBreakdown(sellableUnits, p),
          mrpValuation,
          costValuation,
          potentialProfit,
        };
      })
      .sort((a, b) => b.mrpValuation - a.mrpValuation);

    return {
      type,
      from,
      to,
      isOwner,
      summary: {
        activeSkus: rows.length,
        totalSellableUnits: rows.reduce((s, r) => s + r.sellableUnits, 0),
        totalMrpValuation: round2(rows.reduce((s, r) => s + r.mrpValuation, 0)),
        totalCostValuation: isOwner
          ? round2(rows.reduce((s, r) => s + (r.costValuation ?? 0), 0))
          : null,
        totalPotentialProfit: isOwner
          ? round2(rows.reduce((s, r) => s + (r.potentialProfit ?? 0), 0))
          : null,
      },
      rows,
    };
  }

  if (type === "controlled_register") {
    const reg = listControlledDrugRegister({ from, to });
    return {
      type,
      from,
      to,
      shop: reg.shop,
      summary: reg.totals,
      rows: reg.entries,
    };
  }

  if (type === "supplier_ledger") {
    const { suppliers, reminders } = listSuppliersWithReminders();
    const rows = suppliers.map((sup) => {
      const ledgerRows = store.supplierLedger.filter(
        (l) => l.supplierId === sup.id && isWithinDateRange(l.createdAt, from, to)
      );
      const purchasesTotal = round2(
        ledgerRows
          .filter((l) => l.entryType === "purchase")
          .reduce((s, l) => s + l.debit, 0)
      );
      const paymentsTotal = round2(
        ledgerRows
          .filter((l) => l.entryType === "payment")
          .reduce((s, l) => s + l.credit, 0)
      );
      const returnsTotal = round2(
        ledgerRows
          .filter((l) => l.entryType === "purchase_return")
          .reduce((s, l) => s + l.credit, 0)
      );
      return {
        supplierId: sup.id,
        name: sup.name,
        phone: sup.phone,
        creditDays: sup.creditDays,
        purchasesTotal,
        paymentsTotal,
        returnsTotal,
        currentBalance: sup.currentBalance,
        overdueCount: sup.overdueCount,
        overdueAmount: sup.overdueAmount,
        dueSoonCount: sup.dueSoonCount,
        dueSoonAmount: sup.dueSoonAmount,
      };
    });

    return {
      type,
      from,
      to,
      summary: {
        suppliersCount: rows.length,
        totalPayable: round2(rows.reduce((s, r) => s + Math.max(0, r.currentBalance), 0)),
        totalOverdue: round2(rows.reduce((s, r) => s + r.overdueAmount, 0)),
        totalDueSoon: round2(rows.reduce((s, r) => s + r.dueSoonAmount, 0)),
        remindersCount: reminders.length,
      },
      rows,
      reminders,
    };
  }

  if (type === "discount_return_void") {
    const salesInRange = store.sales.filter((s) => isWithinDateRange(s.createdAt, from, to));
    const returnsInRange = store.saleReturns.filter((r) => isWithinDateRange(r.createdAt, from, to));
    const overridesInRange = store.auditLogs.filter(
      (a) =>
        isWithinDateRange(a.createdAt, from, to) &&
        (a.action === "SALE_COMPLETED_WITH_OVERRIDE" || Boolean(a.overrideByUserId))
    );

    const userSummaryMap = new Map<
      string,
      {
        userId: string;
        name: string;
        role: UserRole;
        completedBills: number;
        grossSales: number;
        itemDiscounts: number;
        billDiscounts: number;
        totalDiscounts: number;
        discountOverridesCount: number;
        voidedBillsCount: number;
        voidedAmount: number;
        returnsProcessedCount: number;
        returnsAmount: number;
      }
    >();

    const ensureUserRow = (userId: string) => {
      const existing = userSummaryMap.get(userId);
      if (existing) return existing;
      const u = store.users.find((usr) => usr.id === userId);
      const created = {
        userId,
        name: u?.name || userId,
        role: u?.role || ("cashier" as UserRole),
        completedBills: 0,
        grossSales: 0,
        itemDiscounts: 0,
        billDiscounts: 0,
        totalDiscounts: 0,
        discountOverridesCount: 0,
        voidedBillsCount: 0,
        voidedAmount: 0,
        returnsProcessedCount: 0,
        returnsAmount: 0,
      };
      userSummaryMap.set(userId, created);
      return created;
    };

    for (const s of salesInRange) {
      const row = ensureUserRow(s.cashierId);
      if (s.status === "completed") {
        row.completedBills += 1;
        row.grossSales = round2(row.grossSales + s.subtotal);
        row.itemDiscounts = round2(row.itemDiscounts + s.itemDiscountTotal);
        row.billDiscounts = round2(row.billDiscounts + s.billDiscountTotal);
        row.totalDiscounts = round2(row.totalDiscounts + s.discountTotal);
      } else {
        row.voidedBillsCount += 1;
        row.voidedAmount = round2(row.voidedAmount + s.netTotal);
      }
    }

    for (const ov of overridesInRange) {
      if (ov.action === "SALE_COMPLETED_WITH_OVERRIDE") {
        const row = ensureUserRow(ov.userId);
        row.discountOverridesCount += 1;
      }
    }

    for (const r of returnsInRange) {
      const row = ensureUserRow(r.approvedByUserId);
      row.returnsProcessedCount += 1;
      row.returnsAmount = round2(row.returnsAmount + r.refundAmount);
    }

    const rows = Array.from(userSummaryMap.values()).sort(
      (a, b) => b.totalDiscounts - a.totalDiscounts
    );

    return {
      type,
      from,
      to,
      summary: {
        totalDiscounts: round2(rows.reduce((s, r) => s + r.totalDiscounts, 0)),
        totalOverrides: rows.reduce((s, r) => s + r.discountOverridesCount, 0),
        totalVoidedBills: rows.reduce((s, r) => s + r.voidedBillsCount, 0),
        totalVoidedAmount: round2(rows.reduce((s, r) => s + r.voidedAmount, 0)),
        totalReturnsCount: rows.reduce((s, r) => s + r.returnsProcessedCount, 0),
        totalReturnsAmount: round2(rows.reduce((s, r) => s + r.returnsAmount, 0)),
      },
      rows,
    };
  }

  // 9. dead_stock (FR-2.9)
  if (type === "dead_stock") {
    const deadStockDays =
      filters.deadStockDays && Number.isFinite(filters.deadStockDays) && filters.deadStockDays >= 1
        ? Math.floor(filters.deadStockDays)
        : store.settings.deadStockDays || 60;
    const now = new Date();
    const nowMs = now.getTime();
    const windowCutoffMs = nowMs - deadStockDays * 86400 * 1000;

    // Map latest completed sale date per product
    const latestSaleMsByProduct = new Map<string, number>();
    const saleMap = new Map<string, SaleRecord>();
    for (const s of store.sales) {
      if (s.status === "completed") saleMap.set(s.id, s);
    }
    for (const si of store.saleItems) {
      const sale = saleMap.get(si.saleId);
      if (!sale) continue;
      if (si.qtySmallestUnit - si.returnedSmallestQty <= 0) continue;
      const ms = new Date(sale.createdAt).getTime();
      const prev = latestSaleMsByProduct.get(si.productId) ?? 0;
      if (ms > prev) latestSaleMsByProduct.set(si.productId, ms);
    }

    const rows = store.products
      .filter((p) => p.isActive)
      .map((p) => {
        const sellableBatches = store.batches.filter(
          (b) =>
            b.productId === p.id &&
            b.qtySmallestUnit > 0 &&
            getDaysUntilExpiry(b.expiryDate, now) > 0
        );
        const sellableStock = sellableBatches.reduce((sum, b) => sum + b.qtySmallestUnit, 0);
        if (sellableStock <= 0) return null;

        const lastSaleMs = latestSaleMsByProduct.get(p.id) ?? null;
        if (lastSaleMs !== null && lastSaleMs > windowCutoffMs) {
          return null; // Sold within deadStockDays window
        }

        const earliestBatchMs = sellableBatches.reduce((minMs, b) => {
          const t = new Date(b.createdAt).getTime();
          return Number.isFinite(t) && t < minMs ? t : minMs;
        }, new Date(p.createdAt).getTime());

        const daysIdle =
          lastSaleMs !== null
            ? Math.max(0, Math.floor((nowMs - lastSaleMs) / 86400000))
            : Math.max(0, Math.floor((nowMs - earliestBatchMs) / 86400000));

        const mrpValue = round2((sellableStock / Math.max(1, p.boxSize)) * p.mrp);
        const costValue = isOwner
          ? round2(
              sellableBatches.reduce((sum, b) => sum + b.qtySmallestUnit * b.bonusAdjustedCost, 0)
            )
          : null;

        const nearestExpiryBatch = [...sellableBatches].sort((a, b) =>
          a.expiryDate.localeCompare(b.expiryDate)
        )[0];

        return {
          productId: p.id,
          brandName: formatMedicineLabel(p.brandName, p.strength),
          genericFormula: p.genericFormula,
          category: p.category,
          rackLocation: p.rackLocation || "—",
          sellableStock,
          packBreakdown: formatPackBreakdown(sellableStock, p),
          lastSoldDate: lastSaleMs ? new Date(lastSaleMs).toISOString().slice(0, 10) : "Never Sold",
          daysIdle,
          neverSold: lastSaleMs === null,
          nearestBatchId: nearestExpiryBatch?.id || null,
          nearestExpiryDate: nearestExpiryBatch?.expiryDate || "—",
          mrpValue,
          costValue,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .sort((a, b) => b.daysIdle - a.daysIdle || b.mrpValue - a.mrpValue);

    return {
      type,
      from,
      to,
      deadStockDays,
      isOwner,
      summary: {
        skusCount: rows.length,
        neverSoldCount: rows.filter((r) => r.neverSold).length,
        totalUnits: rows.reduce((sum, r) => sum + r.sellableStock, 0),
        totalMrpValue: round2(rows.reduce((sum, r) => sum + r.mrpValue, 0)),
        totalCostValue: isOwner
          ? round2(rows.reduce((sum, r) => sum + (r.costValue ?? 0), 0))
          : null,
      },
      rows,
    };
  }

  // 10. top_slow_moving (FR-11.9)
  if (type === "top_slow_moving") {
    const completedSales = store.sales.filter(
      (s) => s.status === "completed" && isWithinDateRange(s.createdAt, from, to)
    );
    const saleById = new Map(completedSales.map((s) => [s.id, s]));

    const statsByProduct = new Map<
      string,
      {
        unitsSold: number;
        billsCount: number;
        revenue: number;
        cost: number;
      }
    >();

    const billSetsByProduct = new Map<string, Set<string>>();

    for (const si of store.saleItems) {
      const sale = saleById.get(si.saleId);
      if (!sale) continue;
      const effectiveQty = Math.max(0, si.qtySmallestUnit - si.returnedSmallestQty);
      if (effectiveQty <= 0) continue;

      const afterItem = Math.max(0, sale.subtotal - sale.itemDiscountTotal);
      const billRatio =
        afterItem > 0 ? Math.max(0, (afterItem - sale.billDiscountTotal) / afterItem) : 1;
      const retainedFraction = si.qtySmallestUnit > 0 ? effectiveQty / si.qtySmallestUnit : 1;
      const itemNetAfterItem = Math.max(0, si.qtySold * si.unitPrice - si.itemDiscount);
      const revenue = round2(itemNetAfterItem * billRatio * retainedFraction);
      const cost = round2(effectiveQty * si.costSnapshot);

      const cur = statsByProduct.get(si.productId) || {
        unitsSold: 0,
        billsCount: 0,
        revenue: 0,
        cost: 0,
      };
      cur.unitsSold += effectiveQty;
      cur.revenue = round2(cur.revenue + revenue);
      cur.cost = round2(cur.cost + cost);

      const set = billSetsByProduct.get(si.productId) || new Set<string>();
      set.add(sale.id);
      billSetsByProduct.set(si.productId, set);
      cur.billsCount = set.size;

      statsByProduct.set(si.productId, cur);
    }

    const now = new Date();
    const allProductRows = store.products
      .filter((p) => p.isActive)
      .map((p) => {
        const st = statsByProduct.get(p.id) || {
          unitsSold: 0,
          billsCount: 0,
          revenue: 0,
          cost: 0,
        };
        const sellableStock = store.batches
          .filter(
            (b) =>
              b.productId === p.id &&
              b.qtySmallestUnit > 0 &&
              getDaysUntilExpiry(b.expiryDate, now) > 0
          )
          .reduce((sum, b) => sum + b.qtySmallestUnit, 0);
        const profit = isOwner ? round2(st.revenue - st.cost) : null;

        return {
          productId: p.id,
          brandName: formatMedicineLabel(p.brandName, p.strength),
          genericFormula: p.genericFormula,
          category: p.category,
          rackLocation: p.rackLocation || "—",
          unitsSold: st.unitsSold,
          billsCount: st.billsCount,
          revenue: st.revenue,
          cost: isOwner ? st.cost : null,
          profit,
          currentStock: sellableStock,
          movementBand:
            st.unitsSold === 0 ? "Zero Sale" : st.unitsSold >= 20 ? "Fast Moving" : "Slow Moving",
        };
      });

    const topRows = [...allProductRows]
      .filter((r) => r.unitsSold > 0)
      .sort((a, b) => b.unitsSold - a.unitsSold || b.revenue - a.revenue)
      .slice(0, 25);

    const slowRows = [...allProductRows]
      .sort((a, b) => a.unitsSold - b.unitsSold || b.currentStock - a.currentStock)
      .slice(0, 25);

    return {
      type,
      from,
      to,
      isOwner,
      summary: {
        activeSkus: allProductRows.length,
        sellingSkusCount: allProductRows.filter((r) => r.unitsSold > 0).length,
        zeroMovingCount: allProductRows.filter((r) => r.unitsSold === 0).length,
        totalUnitsSold: allProductRows.reduce((s, r) => s + r.unitsSold, 0),
        totalRevenue: round2(allProductRows.reduce((s, r) => s + r.revenue, 0)),
        totalProfit: isOwner
          ? round2(allProductRows.reduce((s, r) => s + (r.profit ?? 0), 0))
          : null,
      },
      topRows,
      slowRows,
      rows: allProductRows.sort((a, b) => b.unitsSold - a.unitsSold),
    };
  }

  // 11. supplier_purchases (FR-11.10)
  if (type === "supplier_purchases") {
    const purchasesInRange = store.purchases.filter((p) =>
      isWithinDateRange(p.invoiceDate, from, to)
    );
    const returnsInRange = store.purchaseReturns.filter((r) =>
      isWithinDateRange(r.createdAt, from, to)
    );

    const rows = store.suppliers
      .map((sup) => {
        const supPurchases = purchasesInRange.filter((p) => p.supplierId === sup.id);
        const supReturns = returnsInRange.filter((r) => r.supplierId === sup.id);

        const grnsCount = supPurchases.length;
        const subtotal = round2(supPurchases.reduce((s, p) => s + p.subtotal, 0));
        const tradeDiscount = round2(supPurchases.reduce((s, p) => s + p.tradeDiscount, 0));
        const taxesTotal = round2(
          supPurchases.reduce((s, p) => s + p.salesTax + p.advanceTax, 0)
        );
        const netPurchased = round2(supPurchases.reduce((s, p) => s + p.netTotal, 0));
        const paidOnGrns = round2(supPurchases.reduce((s, p) => s + p.paidAmount, 0));
        const returnsCredit = round2(supReturns.reduce((s, r) => s + r.creditAmount, 0));

        return {
          supplierId: sup.id,
          supplierName: sup.name,
          phone: sup.phone,
          creditDays: sup.creditDays,
          grnsCount,
          subtotal,
          tradeDiscount,
          taxesTotal,
          netPurchased,
          paidOnGrns,
          returnsCredit,
          currentBalance: sup.currentBalance,
        };
      })
      .sort((a, b) => b.netPurchased - a.netPurchased || b.currentBalance - a.currentBalance);

    return {
      type,
      from,
      to,
      summary: {
        suppliersCount: rows.length,
        totalGrns: rows.reduce((s, r) => s + r.grnsCount, 0),
        totalNetPurchased: round2(rows.reduce((s, r) => s + r.netPurchased, 0)),
        totalTradeDiscount: round2(rows.reduce((s, r) => s + r.tradeDiscount, 0)),
        totalTaxes: round2(rows.reduce((s, r) => s + r.taxesTotal, 0)),
        totalReturnsCredit: round2(rows.reduce((s, r) => s + r.returnsCredit, 0)),
        totalPayableBalance: round2(
          rows.reduce((s, r) => s + Math.max(0, r.currentBalance), 0)
        ),
      },
      rows,
    };
  }

  // 12. stock_variance (FR-11.11)
  const varianceRows: Array<{
    date: string;
    source: "Stocktake" | "Manual Adjustment";
    reference: string;
    productName: string;
    batchNo: string;
    oldQty: number;
    newQty: number;
    varianceQty: number;
    costImpact: number | null;
    reason: string;
    actorName: string;
    approvedByName: string;
  }> = [];

  for (const st of store.stocktakes) {
    if (st.status !== "approved") continue;
    const refDate = st.approvedAt || st.createdAt;
    if (!isWithinDateRange(refDate, from, to)) continue;
    const creator = store.users.find((u) => u.id === st.createdBy);
    const approver = st.overrideByUserId
      ? store.users.find((u) => u.id === st.overrideByUserId)
      : st.approvedBy
      ? store.users.find((u) => u.id === st.approvedBy)
      : undefined;

    const items = store.stocktakeItems.filter(
      (i) => i.stocktakeId === st.id && i.varianceQty !== 0
    );
    for (const item of items) {
      const prod = store.products.find((p) => p.id === item.productId);
      const batch = store.batches.find((b) => b.id === item.batchId);
      const costImpact =
        isOwner && batch ? round2(item.varianceQty * batch.bonusAdjustedCost) : null;

      varianceRows.push({
        date: refDate.slice(0, 10),
        source: "Stocktake",
        reference: st.sessionNo,
        productName: prod ? formatMedicineLabel(prod.brandName, prod.strength) : item.productId,
        batchNo: batch?.batchNo || item.batchId,
        oldQty: item.systemQty,
        newQty: item.countedQty,
        varianceQty: item.varianceQty,
        costImpact,
        reason: item.reason || st.notes || "Physical stocktake recount",
        actorName: creator?.name || st.createdBy,
        approvedByName: approver?.name || st.approvedBy || "—",
      });
    }
  }

  for (const log of store.auditLogs) {
    if (log.action !== "STOCK_ADJUSTMENT") continue;
    if (!isWithinDateRange(log.createdAt, from, to)) continue;

    const oldVal = (log.oldValue || {}) as Record<string, unknown>;
    const newVal = (log.newValue || {}) as Record<string, unknown>;
    const oldQty = Number(oldVal.qtySmallestUnit ?? 0);
    const newQty = Number(newVal.qtySmallestUnit ?? 0);
    const varianceQty = newQty - oldQty;
    const batch = store.batches.find((b) => b.id === log.entityId);
    const prod = batch
      ? store.products.find((p) => p.id === batch.productId)
      : typeof newVal.productId === "string"
      ? store.products.find((p) => p.id === newVal.productId)
      : undefined;

    varianceRows.push({
      date: log.createdAt.slice(0, 10),
      source: "Manual Adjustment",
      reference: log.id,
      productName: prod
        ? formatMedicineLabel(prod.brandName, prod.strength)
        : String(newVal.brandName || log.entityId),
      batchNo: batch?.batchNo || String(newVal.batchNo || log.entityId),
      oldQty,
      newQty,
      varianceQty,
      costImpact:
        isOwner && batch ? round2(varianceQty * batch.bonusAdjustedCost) : null,
      reason: log.reason || String(newVal.reason || "Manual stock adjustment"),
      actorName: log.username,
      approvedByName: log.overrideByName || log.username,
    });
  }

  varianceRows.sort((a, b) => b.date.localeCompare(a.date));

  return {
    type,
    from,
    to,
    isOwner,
    summary: {
      entriesCount: varianceRows.length,
      stocktakeEntriesCount: varianceRows.filter((r) => r.source === "Stocktake").length,
      manualEntriesCount: varianceRows.filter((r) => r.source === "Manual Adjustment").length,
      netVarianceUnits: varianceRows.reduce((s, r) => s + r.varianceQty, 0),
      netCostImpact: isOwner
        ? round2(varianceRows.reduce((s, r) => s + (r.costImpact ?? 0), 0))
        : null,
    },
    rows: varianceRows,
  };
}

export function getFullDataExportSheets(
  viewerRole: UserRole,
  permissions?: Record<string, boolean>
): {
  products: Array<Record<string, unknown>>;
  batches: Array<Record<string, unknown>>;
  suppliers: Array<Record<string, unknown>>;
  customers: Array<Record<string, unknown>>;
  purchases: Array<Record<string, unknown>>;
  sales: Array<Record<string, unknown>>;
  saleItems: Array<Record<string, unknown>>;
  saleReturns: Array<Record<string, unknown>>;
  supplierLedger: Array<Record<string, unknown>>;
  customerLedger: Array<Record<string, unknown>>;
  controlledRegister: Array<Record<string, unknown>>;
  auditLogs: Array<Record<string, unknown>>;
} {
  const store = loadStore();
  const effectivePermissions = permissions || getRolePermissionsMap(viewerRole);
  const isOwner = hasPermission(viewerRole, "reports.profit_cost", effectivePermissions);

  const products = computeProductEnrichment(store).map((p) => ({
    ID: p.id,
    Brand: p.brandName,
    Generic: p.genericFormula,
    Strength: p.strength,
    DosageForm: p.dosageForm,
    Category: p.category,
    BoxSize: p.boxSize,
    StripSize: p.stripSize,
    MRP: p.mrp,
    BoxPrice: p.boxPrice,
    StripPrice: p.stripPrice,
    SellableStock: p.sellableStock,
    Controlled: p.isControlled ? "YES" : "NO",
    Barcodes: p.barcodes.join(", "),
  }));

  const batches = store.batches.map((b) => {
    const prod = store.products.find((p) => p.id === b.productId);
    const sup = store.suppliers.find((s) => s.id === b.supplierId);
    const row: Record<string, unknown> = {
      ID: b.id,
      Product: prod?.brandName || b.productId,
      BatchNo: b.batchNo,
      ExpiryDate: b.expiryDate,
      MRP: b.mrp,
      SellableUnits: b.qtySmallestUnit,
      NonSellableUnits: b.nonSellableQty,
      Supplier: sup?.name || "",
      ExpiryPlanAction: b.expiryPlanAction || "",
    };
    if (isOwner) {
      row.PurchaseRate = b.purchaseRate;
      row.BonusAdjustedCost = b.bonusAdjustedCost;
    }
    return row;
  });

  const suppliers = store.suppliers.map((s) => ({
    ID: s.id,
    Name: s.name,
    Phone: s.phone,
    CreditDays: s.creditDays,
    ExpiryReturnDays: s.expiryReturnDays,
    OpeningBalance: s.openingBalance,
    CurrentBalance: s.currentBalance,
  }));

  const purchases = store.purchases.map((pur) => {
    const sup = store.suppliers.find((s) => s.id === pur.supplierId);
    return {
      GRN: pur.grnNo,
      Supplier: sup?.name || pur.supplierId,
      InvoiceNo: pur.invoiceNo,
      InvoiceDate: pur.invoiceDate,
      DueDate: pur.dueDate,
      NetTotal: pur.netTotal,
      PaidAmount: pur.paidAmount,
      PaymentStatus: pur.paymentStatus,
    };
  });

  const sales = store.sales.map((s) => {
    const cashier = store.users.find((u) => u.id === s.cashierId);
    return {
      BillNo: s.billNo,
      Date: s.createdAt,
      Cashier: cashier?.name || s.cashierId,
      Subtotal: s.subtotal,
      DiscountTotal: s.discountTotal,
      NetTotal: s.netTotal,
      Status: s.status,
      PatientName: s.patientName || "",
      DoctorName: s.doctorName || "",
      PrescriptionRef: s.prescriptionRef || "",
    };
  });

  const controlledRegister = listControlledDrugRegister().entries.map((e) => ({
    Date: e.entryDate,
    Type: e.entryType,
    RefNo: e.refNo,
    Medicine: `${e.productBrandName} ${e.productStrength}`.trim(),
    BatchNo: e.batchNo,
    Patient: e.patientName || "",
    Doctor: e.doctorName || "",
    RxRef: e.prescriptionRef || "",
    PharmacistLicense: e.pharmacistLicenseNo || "",
    Opening: e.openingQty,
    In: e.inQty,
    Out: e.outQty,
    Closing: e.closingQty,
    CorrectionReason: e.correctionReason || "",
  }));

  const auditLogs = store.auditLogs.map((a) => ({
    Timestamp: a.createdAt,
    User: a.username,
    Role: a.role,
    Action: a.action,
    Entity: `${a.entityType}:${a.entityId}`,
    OverrideBy: a.overrideByName || "",
    Reason: a.reason || "",
  }));

  const customers = (store.customers ?? []).map((c) => ({
    ID: c.id,
    Name: c.name,
    Phone: c.phone,
    CreditLimit: c.creditLimit,
    CreditBalance: c.creditBalance,
    LoyaltyPoints: c.loyaltyPoints,
    RegularMedsNotes: c.regularMedsNotes || "",
    CreatedAt: c.createdAt,
  }));

  const saleMap = new Map(store.sales.map((s) => [s.id, s]));
  const productMap = new Map(store.products.map((p) => [p.id, p]));
  const batchMap = new Map(store.batches.map((b) => [b.id, b]));
  const supplierMap = new Map(store.suppliers.map((s) => [s.id, s]));
  const customerMap = new Map((store.customers ?? []).map((c) => [c.id, c]));
  const userMap = new Map(store.users.map((u) => [u.id, u]));

  const saleItems = (store.saleItems ?? []).map((si) => {
    const sale = saleMap.get(si.saleId);
    const prod = productMap.get(si.productId);
    const batch = batchMap.get(si.batchId);
    const row: Record<string, unknown> = {
      BillNo: sale?.billNo || si.saleId,
      Date: sale?.createdAt || "",
      Product: prod ? `${prod.brandName} ${prod.strength}`.trim() : si.productId,
      BatchNo: batch?.batchNo || si.batchId,
      UnitLevel: si.unitLevel,
      QtySold: si.qtySold,
      QtySmallestUnit: si.qtySmallestUnit,
      UnitPrice: si.unitPrice,
      ItemDiscount: si.itemDiscount,
      ReturnedSmallestQty: si.returnedSmallestQty,
    };
    if (isOwner) {
      row.CostSnapshot = si.costSnapshot;
    }
    return row;
  });

  const returnItemsCountByReturn = new Map<string, number>();
  for (const ri of store.saleReturnItems ?? []) {
    returnItemsCountByReturn.set(
      ri.saleReturnId,
      (returnItemsCountByReturn.get(ri.saleReturnId) ?? 0) + 1
    );
  }

  const saleReturns = (store.saleReturns ?? []).map((r) => {
    const sale = saleMap.get(r.originalSaleId);
    const approver = userMap.get(r.approvedByUserId);
    return {
      ID: r.id,
      OriginalBillNo: sale?.billNo || r.originalSaleId,
      Date: r.createdAt,
      RefundMethod: r.refundMethod,
      RefundAmount: r.refundAmount,
      ApprovedBy: approver?.name || r.approvedByUserId,
      Reason: r.reason,
      ItemsCount: returnItemsCountByReturn.get(r.id) ?? 0,
    };
  });

  const supplierLedger = (store.supplierLedger ?? []).map((l) => {
    const sup = supplierMap.get(l.supplierId);
    return {
      Date: l.entryDate,
      Supplier: sup?.name || l.supplierId,
      Type: l.entryType,
      ReferenceNo: l.referenceNo || l.refId || "",
      Debit: l.debit,
      Credit: l.credit,
      PaymentMethod: l.paymentMethod || "",
      Notes: l.notes || "",
    };
  });

  const customerLedger = (store.customerCreditLedger ?? []).map((l) => {
    const cust = customerMap.get(l.customerId);
    return {
      Date: l.entryDate,
      Customer: cust?.name || l.customerId,
      Type: l.entryType,
      RefId: l.refId || "",
      Debit: l.debit,
      Credit: l.credit,
      PaymentMethod: l.paymentMethod || "",
      Notes: l.notes || "",
    };
  });

  return {
    products,
    batches,
    suppliers,
    customers,
    purchases,
    sales,
    saleItems,
    saleReturns,
    supplierLedger,
    customerLedger,
    controlledRegister,
    auditLogs,
  };
}

// ============================================================================
// BACKUP LOGS, HEALTH ALERT & FULL SNAPSHOT RESTORE
// ============================================================================

export function evaluateBackupHealth(backups: BackupRecord[]): {
  active: boolean;
  reason: string | null;
  lastSuccessAt: string | null;
  lastLocalSuccessAt: string | null;
  lastCloudSuccessAt: string | null;
} {
  const sorted = [...backups].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const latest = sorted[0];
  const latestSuccess = sorted.find((b) => b.status === "success");
  const latestLocalSuccess = sorted.find((b) => b.status === "success" && b.backupType === "local");
  const latestCloudSuccess = sorted.find((b) => b.status === "success" && b.backupType === "cloud");

  if (latest && latest.status === "failed") {
    return {
      active: true,
      reason: latest.errorMessage || "Latest scheduled backup failed.",
      lastSuccessAt: latestSuccess?.createdAt || null,
      lastLocalSuccessAt: latestLocalSuccess?.createdAt || null,
      lastCloudSuccessAt: latestCloudSuccess?.createdAt || null,
    };
  }

  if (!latestSuccess) {
    return {
      active: true,
      reason: "No successful backup found yet.",
      lastSuccessAt: null,
      lastLocalSuccessAt: null,
      lastCloudSuccessAt: null,
    };
  }

  const hoursSince = (Date.now() - new Date(latestSuccess.createdAt).getTime()) / 3600000;
  if (hoursSince > 24) {
    return {
      active: true,
      reason: `Last successful backup was ${Math.floor(hoursSince)} hours ago (> 24h).`,
      lastSuccessAt: latestSuccess.createdAt,
      lastLocalSuccessAt: latestLocalSuccess?.createdAt || null,
      lastCloudSuccessAt: latestCloudSuccess?.createdAt || null,
    };
  }

  return {
    active: false,
    reason: null,
    lastSuccessAt: latestSuccess.createdAt,
    lastLocalSuccessAt: latestLocalSuccess?.createdAt || null,
    lastCloudSuccessAt: latestCloudSuccess?.createdAt || null,
  };
}

const BACKUP_RETENTION_DAYS = 30;
const AUTO_CLOUD_RETRY_COOLDOWN_MS = 20 * 60 * 1000;

function sanitizeBackupFileName(fileName: string): string {
  const base = path.basename(String(fileName || "").trim()).replace(/[^A-Za-z0-9._-]/g, "");
  if (!base || base === "." || base === "..") {
    throw new Error("INVALID_BACKUP_FILENAME");
  }
  return base;
}

function resolveSafeBackupPath(fileName: string): string {
  const safeName = sanitizeBackupFileName(fileName);
  const backupsDir = getBackupsDir();
  const targetPath = path.resolve(backupsDir, safeName);
  if (!isWithinBackupsDir(targetPath)) {
    throw new Error("INVALID_BACKUP_PATH");
  }
  return targetPath;
}

export function isLocalBackupFilePresent(fileName: string): boolean {
  try {
    const targetPath = resolveSafeBackupPath(fileName);
    return fs.existsSync(targetPath) && fs.statSync(targetPath).isFile();
  } catch {
    return false;
  }
}

export function writeLocalBackupFile(fileName: string, serialized: string): string | null {
  try {
    const safeName = sanitizeBackupFileName(fileName);
    const backupsDir = getBackupsDir();
    const targetPath = resolveSafeBackupPath(safeName);
    if (!fs.existsSync(backupsDir)) {
      fs.mkdirSync(backupsDir, { recursive: true, mode: 0o700 });
    }
    const tmpPath = path.resolve(backupsDir, `${safeName}.${process.pid}.tmp`);
    if (!isWithinBackupsDir(tmpPath)) {
      throw new Error("INVALID_BACKUP_PATH");
    }
    fs.writeFileSync(tmpPath, serialized, { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmpPath, targetPath);
    return safeName;
  } catch {
    return null;
  }
}

export function readLocalBackupFileById(backupId: string): {
  fileName: string;
  content: string;
} | null {
  const record = getDb()
    .select()
    .from(schema.backups)
    .where(
      and(
        eq(schema.backups.id, backupId),
        eq(schema.backups.backupType, "local"),
        eq(schema.backups.status, "success")
      )
    )
    .get();
  if (!record) return null;

  try {
    const targetPath = resolveSafeBackupPath(record.fileName);
    if (!fs.existsSync(targetPath)) return null;
    const content = fs.readFileSync(targetPath, "utf8");
    return {
      fileName: sanitizeBackupFileName(record.fileName),
      content,
    };
  } catch {
    return null;
  }
}

function removeExpiredBackupFilesOnDisk(expiredLocalFileNames: string[]): void {
  const backupsDir = getBackupsDir();
  if (!fs.existsSync(backupsDir)) return;

  for (const name of expiredLocalFileNames) {
    try {
      const targetPath = resolveSafeBackupPath(name);
      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
    } catch {
      // Ignore unlink issues on read-only containers
    }
  }

  // Also clean any orphaned backup files older than 30 days
  const cutoffMs = Date.now() - BACKUP_RETENTION_DAYS * 86400 * 1000;
  try {
    const entries = fs.readdirSync(backupsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".enc.json")) continue;
      const targetPath = resolveSafeBackupPath(entry.name);
      const stat = fs.statSync(targetPath);
      if (stat.mtimeMs < cutoffMs) {
        fs.unlinkSync(targetPath);
      }
    }
  } catch {
    // Ignore read/unlink errors
  }
}

function pruneBackupsTo30Days(backups: BackupRecord[]): BackupRecord[] {
  const cutoffMs = Date.now() - BACKUP_RETENTION_DAYS * 86400 * 1000;
  const expiredLocalFiles: string[] = [];
  const retained = backups
    .filter((b) => {
      const t = new Date(b.createdAt).getTime();
      const keep = Number.isFinite(t) && t >= cutoffMs;
      if (!keep && b.backupType === "local" && b.fileName) {
        expiredLocalFiles.push(b.fileName);
      }
      return keep;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  if (expiredLocalFiles.length > 0) {
    removeExpiredBackupFilesOnDisk(expiredLocalFiles);
  }
  return retained;
}

export function listBackupsState(): {
  backups: Array<BackupRecord & { createdByName: string; fileAvailable: boolean }>;
  health: ReturnType<typeof evaluateBackupHealth>;
} {
  const result = withTx((tx) => {
    const allBackups = tx
      .select()
      .from(schema.backups)
      .orderBy(desc(schema.backups.createdAt))
      .all();
    const pruned = pruneBackupsTo30Days(allBackups);

    if (pruned.length !== allBackups.length) {
      const retainedIds = new Set(pruned.map((b) => b.id));
      const expiredIds = allBackups
        .filter((b) => !retainedIds.has(b.id))
        .map((b) => b.id);
      if (expiredIds.length > 0) {
        tx.delete(schema.backups).where(inArray(schema.backups.id, expiredIds)).run();
      }
    }

    const users = tx.select().from(schema.users).all();
    const userNameById = new Map(users.map((u) => [u.id, u.name]));

    return {
      backups: pruned.map((b) => ({
        ...b,
        createdByName:
          !b.createdBy || b.createdBy === "system-auto"
            ? "Auto Scheduler"
            : userNameById.get(b.createdBy) || b.createdBy,
        fileAvailable:
          b.backupType === "local" &&
          b.status === "success" &&
          isLocalBackupFilePresent(b.fileName),
      })),
      health: evaluateBackupHealth(pruned),
    };
  });

  scheduleDailyAutoBackupCheck();
  return result;
}

export function recordBackupLog(input: {
  backupType: "local" | "cloud";
  fileName: string;
  sizeBytes: number;
  checksum: string;
  encrypted: boolean;
  status: "success" | "failed";
  errorMessage?: string | null;
  createdBy: string | null;
}): {
  record: BackupRecord;
  health: ReturnType<typeof evaluateBackupHealth>;
} {
  return withTx((tx) => {
    let normalizedCreatedBy: string | null =
      input.createdBy &&
      input.createdBy !== "system-auto" &&
      input.createdBy !== "system"
        ? input.createdBy
        : null;

    if (normalizedCreatedBy) {
      const userExists = tx
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.id, normalizedCreatedBy))
        .get();
      if (!userExists) {
        normalizedCreatedBy = null;
      }
    }

    const record: BackupRecord = {
      id: `bak-${crypto.randomUUID().slice(0, 8)}`,
      backupType: input.backupType,
      fileName: input.fileName,
      sizeBytes: input.sizeBytes,
      checksum: input.checksum,
      encrypted: input.encrypted,
      status: input.status,
      errorMessage: input.errorMessage ?? null,
      createdBy: normalizedCreatedBy,
      createdAt: nowIso(),
    };

    tx.insert(schema.backups).values(record).run();

    const allBackups = tx
      .select()
      .from(schema.backups)
      .orderBy(desc(schema.backups.createdAt))
      .all();
    const pruned = pruneBackupsTo30Days(allBackups);

    if (pruned.length !== allBackups.length) {
      const retainedIds = new Set(pruned.map((b) => b.id));
      const expiredIds = allBackups
        .filter((b) => !retainedIds.has(b.id))
        .map((b) => b.id);
      if (expiredIds.length > 0) {
        tx.delete(schema.backups).where(inArray(schema.backups.id, expiredIds)).run();
      }
    }

    return {
      record,
      health: evaluateBackupHealth(pruned),
    };
  });
}

const globalForAutoBackup = globalThis as unknown as {
  __medcoreAutoBackupLocks?: Map<string, Promise<{ localCreated: boolean; cloudStatus: string }>>;
  __medcoreCloudRetryAt?: Map<string, number>;
  __medcoreAutoBackupTimerStarted?: boolean;
};

function getAutoBackupLocks(): Map<
  string,
  Promise<{ localCreated: boolean; cloudStatus: string }>
> {
  if (!globalForAutoBackup.__medcoreAutoBackupLocks) {
    globalForAutoBackup.__medcoreAutoBackupLocks = new Map();
  }
  return globalForAutoBackup.__medcoreAutoBackupLocks;
}

function getCloudRetryMap(): Map<string, number> {
  if (!globalForAutoBackup.__medcoreCloudRetryAt) {
    globalForAutoBackup.__medcoreCloudRetryAt = new Map();
  }
  return globalForAutoBackup.__medcoreCloudRetryAt;
}

export function scheduleDailyAutoBackupCheck(): void {
  if (
    process.env.NODE_ENV !== "test" &&
    !process.execArgv.includes("--test") &&
    !globalForAutoBackup.__medcoreAutoBackupTimerStarted
  ) {
    globalForAutoBackup.__medcoreAutoBackupTimerStarted = true;
    const timer = setInterval(() => {
      void ensureDailyAutoBackup().catch(() => {});
    }, 6 * 60 * 60 * 1000);
    if (typeof timer.unref === "function") {
      timer.unref();
    }
  }
  void ensureDailyAutoBackup().catch(() => {});
}

export async function ensureDailyAutoBackup(options?: {
  forceCloudRetry?: boolean;
}): Promise<{ localCreated: boolean; cloudStatus: "skipped" | "already_synced" | "cooldown" | "success" | "failed" }> {
  const dataDir = getDataDir();
  const locks = getAutoBackupLocks();
  const existingLock = locks.get(dataDir);
  if (existingLock) {
    const res = await existingLock;
    const needsRetryAfterLock =
      options?.forceCloudRetry ||
      (Boolean(process.env.BACKUP_CLOUD_ENDPOINT?.trim()) && res.cloudStatus === "skipped");
    if (!needsRetryAfterLock) {
      return res as {
        localCreated: boolean;
        cloudStatus: "skipped" | "already_synced" | "cooldown" | "success" | "failed";
      };
    }
  }

  const runPromise = (async (): Promise<{
    localCreated: boolean;
    cloudStatus: "skipped" | "already_synced" | "cooldown" | "success" | "failed";
  }> => {
    const today = new Date().toISOString().slice(0, 10);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const currentBackups = getDb()
      .select()
      .from(schema.backups)
      .orderBy(desc(schema.backups.createdAt))
      .all();

    let localCreated = false;
    let cachedSerialized: string | null = null;
    let cachedSizeBytes = 0;
    let cachedChecksum = "";

    const hasTodayLocal = currentBackups.some(
      (b) =>
        b.backupType === "local" &&
        b.status === "success" &&
        b.createdAt.slice(0, 10) === today &&
        isLocalBackupFilePresent(b.fileName)
    );

    if (!hasTodayLocal) {
      const snapshot = getFullStoreSnapshot();
      const encrypted = encryptStoreBackup(snapshot);
      cachedSerialized = encrypted.serialized;
      cachedSizeBytes = encrypted.sizeBytes;
      cachedChecksum = encrypted.checksum;

      const fileName = `medcore-auto-local-${stamp}.enc.json`;
      const writtenName = writeLocalBackupFile(fileName, encrypted.serialized);
      if (writtenName) {
        const logged = recordBackupLog({
          backupType: "local",
          fileName: writtenName,
          sizeBytes: encrypted.sizeBytes,
          checksum: encrypted.checksum,
          encrypted: true,
          status: "success",
          createdBy: null,
        });
        appendAuditLog({
          userId: "system-auto",
          username: "system-auto",
          role: "admin",
          action: "AUTO_BACKUP_CREATED",
          entityType: "backup",
          entityId: logged.record.id,
          newValue: {
            backupType: "local",
            fileName: writtenName,
            sizeBytes: encrypted.sizeBytes,
            checksum: encrypted.checksum,
          },
          reason: "Automated daily AES-256-GCM encrypted local backup",
        });
        localCreated = true;
      }
    }

    const cloudEndpoint = process.env.BACKUP_CLOUD_ENDPOINT?.trim();
    if (!cloudEndpoint) {
      return { localCreated, cloudStatus: "skipped" };
    }

    const refreshedBackups = getDb()
      .select()
      .from(schema.backups)
      .orderBy(desc(schema.backups.createdAt))
      .all();
    const hasTodayCloudSuccess = refreshedBackups.some(
      (b) =>
        b.backupType === "cloud" &&
        b.status === "success" &&
        b.createdAt.slice(0, 10) === today
    );
    if (hasTodayCloudSuccess) {
      return { localCreated, cloudStatus: "already_synced" };
    }

    const retryMap = getCloudRetryMap();
    const lastMemAttempt = retryMap.get(dataDir) || 0;
    const todayAutoCloudFailure = refreshedBackups.find(
      (b) =>
        b.backupType === "cloud" &&
        b.status === "failed" &&
        (!b.createdBy || b.createdBy === "system-auto" || b.fileName.startsWith("medcore-auto-")) &&
        b.createdAt.slice(0, 10) === today
    );
    const lastStoredFailureMs = todayAutoCloudFailure
      ? new Date(todayAutoCloudFailure.createdAt).getTime()
      : 0;
    const lastAttemptMs = Math.max(
      lastMemAttempt,
      Number.isFinite(lastStoredFailureMs) ? lastStoredFailureMs : 0
    );

    if (
      !options?.forceCloudRetry &&
      lastAttemptMs > 0 &&
      Date.now() - lastAttemptMs < AUTO_CLOUD_RETRY_COOLDOWN_MS
    ) {
      return { localCreated, cloudStatus: "cooldown" };
    }

    retryMap.set(dataDir, Date.now());
    const cloudFileName = `medcore-auto-cloud-${stamp}.enc.json`;
    if (!cachedSerialized) {
      const encrypted = encryptStoreBackup(getFullStoreSnapshot());
      cachedSerialized = encrypted.serialized;
      cachedSizeBytes = encrypted.sizeBytes;
      cachedChecksum = encrypted.checksum;
    }

    try {
      const parsedUrl = new URL(cloudEndpoint);
      if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
        throw new Error("Invalid cloud backup endpoint protocol.");
      }
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (process.env.BACKUP_CLOUD_TOKEN?.trim()) {
        headers["Authorization"] = `Bearer ${process.env.BACKUP_CLOUD_TOKEN.trim()}`;
      }
      const uploadRes = await fetch(parsedUrl.toString(), {
        method: "POST",
        headers,
        body: cachedSerialized,
        signal: AbortSignal.timeout(5000),
      });
      if (!uploadRes.ok) {
        throw new Error(`Cloud endpoint responded with HTTP ${uploadRes.status}`);
      }

      const logged = recordBackupLog({
        backupType: "cloud",
        fileName: cloudFileName,
        sizeBytes: cachedSizeBytes,
        checksum: cachedChecksum,
        encrypted: true,
        status: "success",
        createdBy: null,
      });
      appendAuditLog({
        userId: "system-auto",
        username: "system-auto",
        role: "admin",
        action: "AUTO_CLOUD_BACKUP_SYNCED",
        entityType: "backup",
        entityId: logged.record.id,
        newValue: {
          backupType: "cloud",
          fileName: cloudFileName,
          sizeBytes: cachedSizeBytes,
          checksum: cachedChecksum,
        },
        reason: "Automated daily cloud backup sync succeeded",
      });
      return { localCreated, cloudStatus: "success" };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Automated cloud sync failed.";
      const existingAutoFail = withTx((tx) => {
        const latestBackups = tx
          .select()
          .from(schema.backups)
          .orderBy(desc(schema.backups.createdAt))
          .all();
        const found = latestBackups.find(
          (b) =>
            b.backupType === "cloud" &&
            b.status === "failed" &&
            (!b.createdBy || b.createdBy === "system-auto" || b.fileName.startsWith("medcore-auto-")) &&
            b.createdAt.slice(0, 10) === today
        );
        if (!found) return false;

        tx.update(schema.backups)
          .set({
            errorMessage: errMsg,
            createdAt: nowIso(),
            sizeBytes: cachedSizeBytes,
            checksum: cachedChecksum,
          })
          .where(eq(schema.backups.id, found.id))
          .run();

        const refreshed = tx
          .select()
          .from(schema.backups)
          .orderBy(desc(schema.backups.createdAt))
          .all();
        const pruned = pruneBackupsTo30Days(refreshed);
        if (pruned.length !== refreshed.length) {
          const retainedIds = new Set(pruned.map((b) => b.id));
          const expiredIds = refreshed
            .filter((b) => !retainedIds.has(b.id))
            .map((b) => b.id);
          if (expiredIds.length > 0) {
            tx.delete(schema.backups).where(inArray(schema.backups.id, expiredIds)).run();
          }
        }
        return true;
      });

      if (!existingAutoFail) {
        recordBackupLog({
          backupType: "cloud",
          fileName: cloudFileName,
          sizeBytes: cachedSizeBytes,
          checksum: cachedChecksum,
          encrypted: true,
          status: "failed",
          errorMessage: errMsg,
          createdBy: null,
        });
      }
      return { localCreated, cloudStatus: "failed" };
    }
  })();

  locks.set(dataDir, runPromise);
  try {
    return await runPromise;
  } finally {
    locks.delete(dataDir);
  }
}

export function getFullStoreSnapshot(): StoreState {
  const store = loadStore();
  return JSON.parse(JSON.stringify(store)) as StoreState;
}

export function restoreFullStoreSnapshot(nextState: StoreState): {
  users: number;
  products: number;
  batches: number;
  sales: number;
  controlledEntries: number;
} {
  const sanitized = normalizeLegacyStoreState({
    ...nextState,
    backups: Array.isArray(nextState.backups) ? pruneBackupsTo30Days(nextState.backups) : [],
  });
  withTx((tx, sqlite) => {
    replaceAllTablesInTx(tx, sqlite, sanitized);
  });
  return {
    users: sanitized.users.length,
    products: sanitized.products.length,
    batches: sanitized.batches.length,
    sales: sanitized.sales.length,
    controlledEntries: sanitized.controlledDrugRegister.length,
  };
}

// ============================================================================
// PHASE 2 (STEP 6): STOCKTAKES, EXPIRY RETURN CLAIMS, SMART REORDER & POs
// ============================================================================

export interface EnrichedStocktakeItem extends StocktakeItemRecord {
  productBrandName: string;
  productStrength: string;
  baseUnit: string;
  batchNo: string;
  expiryDate: string;
  costImpact: number | null;
}

export interface EnrichedStocktakeSession extends StocktakeRecord {
  createdByName: string;
  approvedByName: string | null;
  overrideByName: string | null;
  itemsCount: number;
  varianceLinesCount: number;
  totalPositiveVariance: number;
  totalNegativeVariance: number;
  netVarianceUnits: number;
  totalCostImpact: number | null;
  items: EnrichedStocktakeItem[];
}

function generateNextSessionNo(existing: StocktakeRecord[]): string {
  const year = new Date().getUTCFullYear();
  let maxSeq = 0;
  for (const s of existing) {
    const match = s.sessionNo.match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `STK-${year}-${String(maxSeq + 1).padStart(4, "0")}`;
}

export function listStocktakes(
  viewerRole: UserRole,
  permissions?: Record<string, boolean>
): {
  sessions: EnrichedStocktakeSession[];
  activeBatchesCount: number;
} {
  const store = loadStore();
  const effectivePermissions = permissions || getRolePermissionsMap(viewerRole);
  const isOwner = hasPermission(viewerRole, "reports.profit_cost", effectivePermissions);

  const sessions: EnrichedStocktakeSession[] = [...store.stocktakes]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((st) => {
      const creator = store.users.find((u) => u.id === st.createdBy);
      const approver = st.approvedBy
        ? store.users.find((u) => u.id === st.approvedBy)
        : undefined;
      const overrideUser = st.overrideByUserId
        ? store.users.find((u) => u.id === st.overrideByUserId)
        : undefined;

      const rawItems = store.stocktakeItems.filter((i) => i.stocktakeId === st.id);
      const items: EnrichedStocktakeItem[] = rawItems.map((i) => {
        const prod = store.products.find((p) => p.id === i.productId);
        const batch = store.batches.find((b) => b.id === i.batchId);
        return {
          ...i,
          productBrandName: prod?.brandName || i.productId,
          productStrength: prod?.strength || "",
          baseUnit: prod?.baseUnit || "unit",
          batchNo: batch?.batchNo || i.batchId,
          expiryDate: batch?.expiryDate || "",
          costImpact:
            isOwner && batch ? round2(i.varianceQty * batch.bonusAdjustedCost) : null,
        };
      });

      const varianceLines = items.filter((i) => i.varianceQty !== 0);
      const totalPositiveVariance = items
        .filter((i) => i.varianceQty > 0)
        .reduce((s, i) => s + i.varianceQty, 0);
      const totalNegativeVariance = items
        .filter((i) => i.varianceQty < 0)
        .reduce((s, i) => s + Math.abs(i.varianceQty), 0);
      const netVarianceUnits = items.reduce((s, i) => s + i.varianceQty, 0);

      return {
        ...st,
        createdByName: creator?.name || st.createdBy,
        approvedByName: approver?.name || null,
        overrideByName: overrideUser?.name || null,
        itemsCount: items.length,
        varianceLinesCount: varianceLines.length,
        totalPositiveVariance,
        totalNegativeVariance,
        netVarianceUnits,
        totalCostImpact: isOwner
          ? round2(items.reduce((s, i) => s + (i.costImpact ?? 0), 0))
          : null,
        items,
      };
    });

  return {
    sessions,
    activeBatchesCount: store.batches.filter((b) => b.qtySmallestUnit > 0).length,
  };
}

export function saveStocktakeSession(input: {
  stocktakeId?: string | null;
  status?: "draft" | "pending_approval";
  notes?: string | null;
  items: Array<{ batchId: string; countedQty: number; reason?: string | null }>;
  actorUserId: string;
}): StocktakeRecord {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error("STOCKTAKE_ITEMS_REQUIRED");
  }

  return withTx((tx) => {
    const createdAt = nowIso();
    let sessionId = input.stocktakeId?.trim() || "";
    const existingSession = sessionId
      ? tx.select().from(schema.stocktakes).where(eq(schema.stocktakes.id, sessionId)).get()
      : undefined;
    if (existingSession && existingSession.status === "approved") {
      throw new Error("STOCKTAKE_ALREADY_APPROVED");
    }

    const batchIds = Array.from(new Set(input.items.map((item) => item.batchId)));
    const foundBatches =
      batchIds.length > 0
        ? tx.select().from(schema.batches).where(inArray(schema.batches.id, batchIds)).all()
        : [];
    const batchById = new Map(foundBatches.map((b) => [b.id, b]));

    const builtItems: StocktakeItemRecord[] = [];
    for (const raw of input.items) {
      const batch = batchById.get(raw.batchId);
      if (!batch) throw new Error("BATCH_NOT_FOUND");
      const countedQty = Math.trunc(raw.countedQty);
      if (!Number.isInteger(countedQty) || countedQty < 0) {
        throw new Error("NEGATIVE_STOCK_BLOCKED");
      }
      const systemQty = batch.qtySmallestUnit;
      const varianceQty = countedQty - systemQty;
      builtItems.push({
        id: `sti-${crypto.randomUUID().slice(0, 8)}`,
        stocktakeId: sessionId || "temp",
        batchId: batch.id,
        productId: batch.productId,
        systemQty,
        countedQty,
        varianceQty,
        reason: raw.reason?.trim() || null,
      });
    }

    let session: StocktakeRecord;
    if (existingSession) {
      session = {
        ...existingSession,
        status: input.status || "pending_approval",
        notes: input.notes?.trim() ?? existingSession.notes,
      };
      tx.update(schema.stocktakes)
        .set({
          status: session.status,
          notes: session.notes,
        })
        .where(eq(schema.stocktakes.id, session.id))
        .run();
      tx.delete(schema.stocktakeItems)
        .where(eq(schema.stocktakeItems.stocktakeId, session.id))
        .run();
    } else {
      sessionId = `stk-${crypto.randomUUID().slice(0, 8)}`;
      const existingAll = tx.select().from(schema.stocktakes).all();
      session = {
        id: sessionId,
        sessionNo: generateNextSessionNo(existingAll),
        status: input.status || "pending_approval",
        createdBy: input.actorUserId,
        approvedBy: null,
        overrideByUserId: null,
        notes: input.notes?.trim() || null,
        createdAt,
        approvedAt: null,
      };
      tx.insert(schema.stocktakes).values(session).run();
    }

    for (const item of builtItems) {
      tx.insert(schema.stocktakeItems)
        .values({
          ...item,
          stocktakeId: session.id,
        })
        .run();
    }

    return session;
  });
}

export function approveStocktakeSession(input: {
  stocktakeId: string;
  actorUserId: string;
  actorRole: UserRole;
  permissions?: Record<string, boolean>;
  overrideByUserId?: string | null;
  notes?: string | null;
}): {
  session: StocktakeRecord;
  adjustments: Array<{
    productId: string;
    productBrandName: string;
    batchId: string;
    batchNo: string;
    oldQty: number;
    newQty: number;
    varianceQty: number;
    reason: string | null;
  }>;
} {
  return withTx((tx) => {
    const session = tx
      .select()
      .from(schema.stocktakes)
      .where(eq(schema.stocktakes.id, input.stocktakeId))
      .get();
    if (!session) throw new Error("STOCKTAKE_NOT_FOUND");
    if (session.status === "approved") throw new Error("STOCKTAKE_ALREADY_APPROVED");

    const effectivePermissions = input.permissions || getRolePermissionsMap(input.actorRole);
    const canApproveDirectly =
      input.actorRole === "owner" ||
      hasPermission(input.actorRole, "inventory.adjust_stock", effectivePermissions);

    if (!canApproveDirectly && !input.overrideByUserId) {
      throw new Error("OWNER_PIN_REQUIRED");
    }

    const items = tx
      .select()
      .from(schema.stocktakeItems)
      .where(eq(schema.stocktakeItems.stocktakeId, session.id))
      .all();
    if (items.length === 0) throw new Error("STOCKTAKE_ITEMS_REQUIRED");

    const actor = tx
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, input.actorUserId))
      .get();
    const approver = input.overrideByUserId
      ? tx
          .select()
          .from(schema.users)
          .where(eq(schema.users.id, input.overrideByUserId))
          .get()
      : actor;

    const approvedAt = nowIso();
    const adjustments: Array<{
      productId: string;
      productBrandName: string;
      batchId: string;
      batchNo: string;
      oldQty: number;
      newQty: number;
      varianceQty: number;
      reason: string | null;
    }> = [];

    for (const item of items) {
      const batch = tx
        .select()
        .from(schema.batches)
        .where(eq(schema.batches.id, item.batchId))
        .get();
      if (!batch) throw new Error("BATCH_NOT_FOUND");
      const prod = tx
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, item.productId))
        .get();

      if (item.countedQty < 0) {
        throw new Error("NEGATIVE_STOCK_BLOCKED");
      }

      const oldQty = batch.qtySmallestUnit;
      const newQty = item.countedQty;
      const varianceQty = newQty - oldQty;

      // Update stocktake item snapshot to reflect variance against latest batch qty before approval
      tx.update(schema.stocktakeItems)
        .set({
          systemQty: oldQty,
          varianceQty,
        })
        .where(eq(schema.stocktakeItems.id, item.id))
        .run();

      if (varianceQty !== 0) {
        const openingControlledQty = prod?.isControlled
          ? tx
              .select({ qtySmallestUnit: schema.batches.qtySmallestUnit })
              .from(schema.batches)
              .where(eq(schema.batches.productId, prod.id))
              .all()
              .reduce((sum, b) => sum + b.qtySmallestUnit, 0)
          : 0;

        tx.update(schema.batches)
          .set({ qtySmallestUnit: newQty })
          .where(eq(schema.batches.id, batch.id))
          .run();

        if (prod?.isControlled) {
          tx.insert(schema.controlledDrugRegister)
            .values({
              id: `cdr-${crypto.randomUUID().slice(0, 8)}`,
              entryDate: approvedAt.slice(0, 10),
              entryType: "correction",
              refNo: session.sessionNo,
              productId: prod.id,
              batchNo: batch.batchNo,
              patientName: null,
              patientCnicOrPhone: null,
              doctorName: null,
              prescriptionRef: null,
              pharmacistLicenseNo:
                approver?.pharmacistLicenseNo || actor?.pharmacistLicenseNo || null,
              openingQty: openingControlledQty,
              inQty: varianceQty > 0 ? varianceQty : 0,
              outQty: varianceQty < 0 ? Math.abs(varianceQty) : 0,
              closingQty: openingControlledQty + varianceQty,
              parentEntryId: null,
              correctionReason: `Stocktake ${session.sessionNo}: ${item.reason || "Physical recount variance"}`,
              createdBy: input.actorUserId,
              createdAt: approvedAt,
            })
            .run();
        }

        adjustments.push({
          productId: item.productId,
          productBrandName: prod?.brandName || item.productId,
          batchId: batch.id,
          batchNo: batch.batchNo,
          oldQty,
          newQty,
          varianceQty,
          reason: item.reason,
        });
      }
    }

    const updatedSession: StocktakeRecord = {
      ...session,
      status: "approved",
      approvedBy: input.actorUserId,
      overrideByUserId: input.overrideByUserId || null,
      notes: input.notes?.trim() || session.notes,
      approvedAt,
    };
    tx.update(schema.stocktakes)
      .set({
        status: updatedSession.status,
        approvedBy: updatedSession.approvedBy,
        overrideByUserId: updatedSession.overrideByUserId,
        notes: updatedSession.notes,
        approvedAt: updatedSession.approvedAt,
      })
      .where(eq(schema.stocktakes.id, session.id))
      .run();

    return { session: updatedSession, adjustments };
  });
}

export interface EnrichedExpiryClaim extends ExpiryReturnClaimRecord {
  supplierName: string;
  productBrandName: string;
  productStrength: string;
  baseUnit: string;
  expiryDate: string;
  createdByName: string;
}

export function listExpiryReturnClaims(filters?: {
  status?: string;
  supplierId?: string;
}): {
  claims: EnrichedExpiryClaim[];
  summary: {
    totalCount: number;
    pendingCreditCount: number;
    pendingCreditValue: number;
    creditReceivedCount: number;
    totalCreditReceived: number;
    rejectedCount: number;
  };
} {
  const store = loadStore();
  let rows: EnrichedExpiryClaim[] = [...store.expiryReturnClaims]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((c) => {
      const sup = store.suppliers.find((s) => s.id === c.supplierId);
      const prod = store.products.find((p) => p.id === c.productId);
      const batch = store.batches.find((b) => b.id === c.batchId);
      const actor = store.users.find((u) => u.id === c.createdBy);
      return {
        ...c,
        supplierName: sup?.name || c.supplierId,
        productBrandName: prod?.brandName || c.productId,
        productStrength: prod?.strength || "",
        baseUnit: prod?.baseUnit || "unit",
        expiryDate: batch?.expiryDate || "—",
        createdByName: actor?.name || c.createdBy,
      };
    });

  const summary = {
    totalCount: rows.length,
    pendingCreditCount: rows.filter((r) => r.status === "pending_credit").length,
    pendingCreditValue: round2(
      rows
        .filter((r) => r.status === "pending_credit")
        .reduce((s, r) => s + r.costValue, 0)
    ),
    creditReceivedCount: rows.filter((r) => r.status === "credit_received").length,
    totalCreditReceived: round2(
      rows
        .filter((r) => r.status === "credit_received")
        .reduce((s, r) => s + r.creditAmountReceived, 0)
    ),
    rejectedCount: rows.filter((r) => r.status === "rejected").length,
  };

  if (filters?.status && filters.status !== "all") {
    rows = rows.filter((r) => r.status === filters.status);
  }
  if (filters?.supplierId && filters.supplierId !== "all") {
    rows = rows.filter((r) => r.supplierId === filters.supplierId);
  }

  return { claims: rows, summary };
}

export function createExpiryReturnClaim(input: {
  supplierId: string;
  batchId: string;
  qtyReturned: number;
  sentDate: string;
  costValue?: number;
  deductFrom?: "none" | "sellable" | "non_sellable";
  purchaseReturnId?: string | null;
  notes?: string | null;
  actorUserId: string;
}): ExpiryReturnClaimRecord {
  return withTx((tx) => {
    const supplier = tx
      .select()
      .from(schema.suppliers)
      .where(eq(schema.suppliers.id, input.supplierId))
      .get();
    if (!supplier) throw new Error("SUPPLIER_NOT_FOUND");
    const batch = tx
      .select()
      .from(schema.batches)
      .where(eq(schema.batches.id, input.batchId))
      .get();
    if (!batch) throw new Error("BATCH_NOT_FOUND");
    const product = tx
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, batch.productId))
      .get();
    if (!product) throw new Error("PRODUCT_NOT_FOUND");

    const qtyReturned = Math.trunc(input.qtyReturned);
    if (!Number.isInteger(qtyReturned) || qtyReturned <= 0) {
      throw new Error("INVALID_QTY");
    }

    const linkedPurchaseReturn = input.purchaseReturnId
      ? tx
          .select()
          .from(schema.purchaseReturns)
          .where(eq(schema.purchaseReturns.id, input.purchaseReturnId))
          .get()
      : undefined;

    const now = nowIso();
    const deductFrom = input.deductFrom || "none";
    if (deductFrom === "sellable") {
      if (batch.qtySmallestUnit < qtyReturned) throw new Error("NEGATIVE_STOCK_BLOCKED");
      tx.update(schema.batches)
        .set({
          qtySmallestUnit: batch.qtySmallestUnit - qtyReturned,
          expiryPlanAction: "return_to_supplier",
          expiryPlanUpdatedAt: now,
        })
        .where(eq(schema.batches.id, batch.id))
        .run();
    } else if (deductFrom === "non_sellable") {
      if (batch.nonSellableQty < qtyReturned) throw new Error("NEGATIVE_STOCK_BLOCKED");
      tx.update(schema.batches)
        .set({
          nonSellableQty: batch.nonSellableQty - qtyReturned,
          expiryPlanAction: "return_to_supplier",
          expiryPlanUpdatedAt: now,
        })
        .where(eq(schema.batches.id, batch.id))
        .run();
    } else {
      tx.update(schema.batches)
        .set({
          expiryPlanAction: batch.expiryPlanAction || "return_to_supplier",
          expiryPlanUpdatedAt: now,
        })
        .where(eq(schema.batches.id, batch.id))
        .run();
    }

    const sentDate = /^\d{4}-\d{2}-\d{2}$/.test(input.sentDate)
      ? input.sentDate
      : now.slice(0, 10);
    const costValue =
      input.costValue !== undefined && Number.isFinite(input.costValue) && input.costValue >= 0
        ? round2(input.costValue)
        : round2(qtyReturned * batch.bonusAdjustedCost);

    const claim: ExpiryReturnClaimRecord = {
      id: `erc-${crypto.randomUUID().slice(0, 8)}`,
      supplierId: supplier.id,
      productId: product.id,
      batchId: batch.id,
      batchNo: batch.batchNo,
      qtyReturned,
      costValue,
      sentDate,
      status: "pending_credit",
      creditNoteNo: null,
      creditAmountReceived: 0,
      purchaseReturnId: linkedPurchaseReturn?.id || input.purchaseReturnId || null,
      ledgerCredited: Boolean(linkedPurchaseReturn && linkedPurchaseReturn.creditAmount > 0),
      notes: input.notes?.trim() || null,
      createdBy: input.actorUserId,
      createdAt: now,
      updatedAt: now,
    };

    tx.insert(schema.expiryReturnClaims).values(claim).run();
    return claim;
  });
}

export function updateExpiryReturnClaim(input: {
  id: string;
  status: "pending_credit" | "credit_received" | "rejected";
  creditNoteNo?: string | null;
  creditAmountReceived?: number;
  notes?: string | null;
}): {
  claim: ExpiryReturnClaimRecord;
  ledgerPosted: boolean;
  newSupplierBalance: number | null;
} {
  return withTx((tx) => {
    const prev = tx
      .select()
      .from(schema.expiryReturnClaims)
      .where(eq(schema.expiryReturnClaims.id, input.id))
      .get();
    if (!prev) throw new Error("CLAIM_NOT_FOUND");

    const now = nowIso();
    const creditAmt =
      input.creditAmountReceived !== undefined && Number.isFinite(input.creditAmountReceived)
        ? Math.max(0, round2(input.creditAmountReceived))
        : prev.creditAmountReceived;

    if (input.status === "credit_received" && creditAmt <= 0) {
      throw new Error("CREDIT_AMOUNT_REQUIRED");
    }

    let ledgerPosted = false;
    let nextLedgerCredited = Boolean(prev.ledgerCredited);
    let newSupplierBalance: number | null = null;

    if (input.status === "credit_received") {
      const linkedReturn = prev.purchaseReturnId
        ? tx
            .select()
            .from(schema.purchaseReturns)
            .where(eq(schema.purchaseReturns.id, prev.purchaseReturnId))
            .get()
        : undefined;

      if (!prev.ledgerCredited) {
        const sup = tx
          .select()
          .from(schema.suppliers)
          .where(eq(schema.suppliers.id, prev.supplierId))
          .get();
        if (sup) {
          newSupplierBalance = round2(sup.currentBalance - creditAmt);
          tx.update(schema.suppliers)
            .set({ currentBalance: newSupplierBalance })
            .where(eq(schema.suppliers.id, sup.id))
            .run();
          tx.insert(schema.supplierLedger)
            .values({
              id: `led-${crypto.randomUUID().slice(0, 8)}`,
              supplierId: sup.id,
              entryDate: now.slice(0, 10),
              entryType: "expiry_claim_credit",
              refId: prev.id,
              referenceNo: input.creditNoteNo?.trim() || `${prev.batchNo}-CR`,
              debit: 0,
              credit: creditAmt,
              paymentMethod: null,
              notes:
                input.notes?.trim() ||
                `Expiry return credit note settled for batch ${prev.batchNo}`,
              createdAt: now,
            })
            .run();
          ledgerPosted = true;
          nextLedgerCredited = true;
        }
      } else {
        // Already credited via Purchase Return or earlier settlement — adjust ONLY settled difference if non-zero
        const alreadyCredited = linkedReturn
          ? linkedReturn.creditAmount
          : prev.creditAmountReceived;
        const diff = round2(creditAmt - alreadyCredited);
        if (diff !== 0) {
          const sup = tx
            .select()
            .from(schema.suppliers)
            .where(eq(schema.suppliers.id, prev.supplierId))
            .get();
          if (sup) {
            newSupplierBalance = round2(sup.currentBalance - diff);
            tx.update(schema.suppliers)
              .set({ currentBalance: newSupplierBalance })
              .where(eq(schema.suppliers.id, sup.id))
              .run();
            tx.insert(schema.supplierLedger)
              .values({
                id: `led-${crypto.randomUUID().slice(0, 8)}`,
                supplierId: sup.id,
                entryDate: now.slice(0, 10),
                entryType: "expiry_claim_credit",
                refId: prev.id,
                referenceNo: input.creditNoteNo?.trim() || `${prev.batchNo}-CR-ADJ`,
                debit: diff < 0 ? round2(Math.abs(diff)) : 0,
                credit: diff > 0 ? diff : 0,
                paymentMethod: null,
                notes:
                  input.notes?.trim() ||
                  `Expiry claim settlement difference (${diff > 0 ? "+" : ""}${diff} PKR) vs Purchase Return`,
                createdAt: now,
              })
              .run();
            ledgerPosted = true;
          }
        }
        nextLedgerCredited = true;
      }
    }

    const updated: ExpiryReturnClaimRecord = {
      ...prev,
      status: input.status,
      creditNoteNo:
        input.creditNoteNo !== undefined ? input.creditNoteNo?.trim() || null : prev.creditNoteNo,
      creditAmountReceived:
        input.status === "credit_received"
          ? creditAmt
          : input.status === "rejected"
          ? 0
          : creditAmt,
      ledgerCredited: nextLedgerCredited,
      notes: input.notes !== undefined ? input.notes?.trim() || null : prev.notes,
      updatedAt: now,
    };

    tx.update(schema.expiryReturnClaims)
      .set({
        status: updated.status,
        creditNoteNo: updated.creditNoteNo,
        creditAmountReceived: updated.creditAmountReceived,
        ledgerCredited: updated.ledgerCredited,
        notes: updated.notes,
        updatedAt: updated.updatedAt,
      })
      .where(eq(schema.expiryReturnClaims.id, updated.id))
      .run();

    return { claim: updated, ledgerPosted, newSupplierBalance };
  });
}

export interface SmartReorderProductSuggestion {
  productId: string;
  brandName: string;
  genericFormula: string;
  strength: string;
  category: string;
  rackLocation: string | null;
  baseUnit: string;
  boxSize: number;
  stripSize: number;
  currentSellableStock: number;
  pendingPoQty: number;
  soldInPeriod: number;
  avgDailySale: number;
  reorderLevel: number;
  reorderQty: number;
  calculationSource: "Sales Velocity" | "Reorder Level Fallback";
  suggestedUnits: number;
  suggestedBoxes: number;
  estimatedBoxRate: number;
  estimatedLineTotal: number;
  supplierId: string;
  supplierName: string;
}

export interface SmartReorderSupplierGroup {
  supplierId: string;
  supplierName: string;
  supplierPhone: string;
  creditDays: number;
  itemsCount: number;
  estimatedTotal: number;
  items: SmartReorderProductSuggestion[];
}

export function getSmartReorderSuggestions(): {
  meta: {
    periodDays: 30 | 60;
    effectiveVelocityDays: number;
    targetDays: number;
    salesHistorySpanDays: number;
    hasSufficientHistory: boolean;
    totalSuggestedSkus: number;
  };
  supplierGroups: SmartReorderSupplierGroup[];
  allItems: SmartReorderProductSuggestion[];
} {
  const store = loadStore();
  const periodDays: 30 | 60 = store.settings.reorderSalesPeriodDays === 60 ? 60 : 30;
  const targetDays = Math.max(1, store.settings.reorderTargetStockDays || 15);
  const now = new Date();
  const nowMs = now.getTime();
  const cutoffMs = nowMs - periodDays * 86400 * 1000;

  const completedSales = store.sales.filter((s) => s.status === "completed");
  let earliestSaleMs: number | null = null;
  for (const s of completedSales) {
    const ms = new Date(s.createdAt).getTime();
    if (Number.isFinite(ms) && (earliestSaleMs === null || ms < earliestSaleMs)) {
      earliestSaleMs = ms;
    }
  }

  const salesHistorySpanDays =
    earliestSaleMs !== null ? Math.max(0, Math.floor((nowMs - earliestSaleMs) / 86400000)) : 0;
  const hasSufficientHistory = earliestSaleMs !== null && salesHistorySpanDays >= 30;
  const effectiveVelocityDays = hasSufficientHistory
    ? Math.min(periodDays, Math.max(30, salesHistorySpanDays))
    : periodDays;

  const saleMap = new Map(completedSales.map((s) => [s.id, s]));
  const soldInPeriodByProduct = new Map<string, number>();

  for (const si of store.saleItems) {
    const sale = saleMap.get(si.saleId);
    if (!sale) continue;
    const ms = new Date(sale.createdAt).getTime();
    if (!Number.isFinite(ms) || ms < cutoffMs) continue;
    const netQty = Math.max(0, si.qtySmallestUnit - si.returnedSmallestQty);
    soldInPeriodByProduct.set(
      si.productId,
      (soldInPeriodByProduct.get(si.productId) ?? 0) + netQty
    );
  }

  const pendingPoByProduct = new Map<string, number>();
  const openPoIds = new Set(
    store.purchaseOrders
      .filter((po) => po.status === "draft" || po.status === "sent")
      .map((po) => po.id)
  );
  for (const poi of store.purchaseOrderItems) {
    if (!openPoIds.has(poi.purchaseOrderId)) continue;
    const prod = store.products.find((p) => p.id === poi.productId);
    if (!prod) continue;
    const mult = getSaleUnitMultiplier(prod, poi.unitLevel);
    pendingPoByProduct.set(
      poi.productId,
      (pendingPoByProduct.get(poi.productId) ?? 0) + poi.orderedQtyPacks * mult
    );
  }

  const defaultSupplier = store.suppliers[0];
  const suggestions: SmartReorderProductSuggestion[] = [];

  for (const p of store.products) {
    if (!p.isActive) continue;

    const sellableBatches = store.batches.filter(
      (b) =>
        b.productId === p.id &&
        b.qtySmallestUnit > 0 &&
        getDaysUntilExpiry(b.expiryDate, now) > 0
    );
    const currentSellableStock = sellableBatches.reduce((sum, b) => sum + b.qtySmallestUnit, 0);
    const pendingPoQty = pendingPoByProduct.get(p.id) ?? 0;
    const soldInPeriod = soldInPeriodByProduct.get(p.id) ?? 0;
    const avgDailySale = Math.round((soldInPeriod / effectiveVelocityDays) * 1000) / 1000;

    // Resolve preferred supplier & latest box rate
    const latestBatch = [...store.batches]
      .filter((b) => b.productId === p.id && b.supplierId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    const latestPurchaseItem = [...store.purchaseItems]
      .filter((pi) => pi.productId === p.id)
      .reverse()[0];
    const linkedPurchase = latestPurchaseItem
      ? store.purchases.find((pur) => pur.id === latestPurchaseItem.purchaseId)
      : undefined;

    const supplierId =
      linkedPurchase?.supplierId || latestBatch?.supplierId || defaultSupplier?.id || "sup-mp-01";
    const supplier = store.suppliers.find((s) => s.id === supplierId) || defaultSupplier;

    const estimatedBoxRate = latestPurchaseItem
      ? latestPurchaseItem.unitLevel === "box"
        ? round2(latestPurchaseItem.rate)
        : round2(latestPurchaseItem.bonusAdjustedCost * Math.max(1, p.boxSize))
      : latestBatch
      ? round2(latestBatch.purchaseRate * Math.max(1, p.boxSize))
      : round2(p.mrp * 0.85);

    let calculationSource: "Sales Velocity" | "Reorder Level Fallback";
    let suggestedUnits = 0;

    if (hasSufficientHistory && soldInPeriod > 0) {
      calculationSource = "Sales Velocity";
      suggestedUnits = Math.max(
        0,
        Math.ceil(avgDailySale * targetDays - currentSellableStock - pendingPoQty)
      );
    } else {
      calculationSource = "Reorder Level Fallback";
      if (currentSellableStock <= p.reorderLevel) {
        suggestedUnits = Math.max(0, p.reorderQty - pendingPoQty);
      }
    }

    if (suggestedUnits <= 0) continue;

    const suggestedBoxes = Math.max(1, Math.ceil(suggestedUnits / Math.max(1, p.boxSize)));
    const estimatedLineTotal = round2(suggestedBoxes * estimatedBoxRate);

    suggestions.push({
      productId: p.id,
      brandName: p.brandName,
      genericFormula: p.genericFormula,
      strength: p.strength,
      category: p.category,
      rackLocation: p.rackLocation,
      baseUnit: p.baseUnit,
      boxSize: p.boxSize,
      stripSize: p.stripSize,
      currentSellableStock,
      pendingPoQty,
      soldInPeriod,
      avgDailySale,
      reorderLevel: p.reorderLevel,
      reorderQty: p.reorderQty,
      calculationSource,
      suggestedUnits,
      suggestedBoxes,
      estimatedBoxRate,
      estimatedLineTotal,
      supplierId: supplier?.id || supplierId,
      supplierName: supplier?.name || supplierId,
    });
  }

  const groupMap = new Map<string, SmartReorderSupplierGroup>();
  for (const item of suggestions) {
    const sup = store.suppliers.find((s) => s.id === item.supplierId);
    const group = groupMap.get(item.supplierId) || {
      supplierId: item.supplierId,
      supplierName: item.supplierName,
      supplierPhone: sup?.phone || "",
      creditDays: sup?.creditDays ?? 15,
      itemsCount: 0,
      estimatedTotal: 0,
      items: [],
    };
    group.items.push(item);
    group.itemsCount = group.items.length;
    group.estimatedTotal = round2(group.estimatedTotal + item.estimatedLineTotal);
    groupMap.set(item.supplierId, group);
  }

  const supplierGroups = Array.from(groupMap.values()).sort(
    (a, b) => b.estimatedTotal - a.estimatedTotal
  );

  return {
    meta: {
      periodDays,
      effectiveVelocityDays,
      targetDays,
      salesHistorySpanDays,
      hasSufficientHistory,
      totalSuggestedSkus: suggestions.length,
    },
    supplierGroups,
    allItems: suggestions,
  };
}

export interface EnrichedPurchaseOrderItem extends PurchaseOrderItemRecord {
  productBrandName: string;
  productGeneric: string;
  productStrength: string;
  boxSize: number;
  stripSize: number;
  baseUnit: string;
  mrp: number;
  lineTotal: number;
}

export interface EnrichedPurchaseOrder extends PurchaseOrderRecord {
  supplierName: string;
  supplierPhone: string;
  supplierCreditDays: number;
  createdByName: string;
  receivedGrnNo: string | null;
  items: EnrichedPurchaseOrderItem[];
}

function generateNextPoNo(existing: PurchaseOrderRecord[]): string {
  const year = new Date().getUTCFullYear();
  let maxSeq = 0;
  for (const po of existing) {
    const match = po.poNo.match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `PO-${year}-${String(maxSeq + 1).padStart(4, "0")}`;
}

export function listPurchaseOrders(filters?: {
  status?: string;
  supplierId?: string;
}): EnrichedPurchaseOrder[] {
  const store = loadStore();
  let rows = [...store.purchaseOrders];

  if (filters?.status && filters.status !== "all") {
    rows = rows.filter((po) => po.status === filters.status);
  }
  if (filters?.supplierId && filters.supplierId !== "all") {
    rows = rows.filter((po) => po.supplierId === filters.supplierId);
  }

  return rows
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((po) => {
      const sup = store.suppliers.find((s) => s.id === po.supplierId);
      const creator = store.users.find((u) => u.id === po.createdBy);
      const grn = po.receivedGrnId
        ? store.purchases.find((p) => p.id === po.receivedGrnId)
        : undefined;

      const items: EnrichedPurchaseOrderItem[] = store.purchaseOrderItems
        .filter((i) => i.purchaseOrderId === po.id)
        .map((i) => {
          const prod = store.products.find((p) => p.id === i.productId);
          return {
            ...i,
            productBrandName: prod?.brandName || i.productId,
            productGeneric: prod?.genericFormula || "",
            productStrength: prod?.strength || "",
            boxSize: prod?.boxSize || 1,
            stripSize: prod?.stripSize || 1,
            baseUnit: prod?.baseUnit || "unit",
            mrp: prod?.mrp || 0,
            lineTotal: round2(i.orderedQtyPacks * i.estimatedRate),
          };
        });

      return {
        ...po,
        supplierName: sup?.name || po.supplierId,
        supplierPhone: sup?.phone || "",
        supplierCreditDays: sup?.creditDays ?? 15,
        createdByName: creator?.name || po.createdBy,
        receivedGrnNo: grn?.grnNo || null,
        items,
      };
    });
}

export function createPurchaseOrder(input: {
  supplierId: string;
  generatedFromSmartReorder?: boolean;
  status?: "draft" | "sent";
  notes?: string | null;
  items: Array<{
    productId: string;
    orderedQtyPacks: number;
    unitLevel?: "box" | "strip" | "tablet";
    estimatedRate?: number;
    avgDailySaleSnapshot?: number;
  }>;
  actorUserId: string;
}): EnrichedPurchaseOrder {
  const createdId = withTx((tx) => {
    const supplier = tx
      .select()
      .from(schema.suppliers)
      .where(eq(schema.suppliers.id, input.supplierId))
      .get();
    if (!supplier) throw new Error("SUPPLIER_NOT_FOUND");
    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new Error("PO_ITEMS_REQUIRED");
    }

    const productIds = Array.from(new Set(input.items.map((item) => item.productId)));
    const foundProducts =
      productIds.length > 0
        ? tx.select().from(schema.products).where(inArray(schema.products.id, productIds)).all()
        : [];
    const productById = new Map(foundProducts.map((p) => [p.id, p]));

    const now = nowIso();
    const poId = `po-${crypto.randomUUID().slice(0, 8)}`;
    const existingPos = tx.select().from(schema.purchaseOrders).all();
    const poNo = generateNextPoNo(existingPos);
    const status = input.status === "sent" ? "sent" : "draft";

    let expectedTotal = 0;
    const createdItems: PurchaseOrderItemRecord[] = [];

    for (const raw of input.items) {
      const prod = productById.get(raw.productId);
      if (!prod) throw new Error("PRODUCT_NOT_FOUND");
      const packs = Math.trunc(raw.orderedQtyPacks);
      if (!Number.isInteger(packs) || packs <= 0) throw new Error("INVALID_PO_QTY");
      const unitLevel =
        raw.unitLevel === "strip" || raw.unitLevel === "tablet" ? raw.unitLevel : "box";
      const rate =
        raw.estimatedRate !== undefined && Number.isFinite(raw.estimatedRate) && raw.estimatedRate >= 0
          ? round2(raw.estimatedRate)
          : round2(prod.mrp * 0.85);
      expectedTotal = round2(expectedTotal + packs * rate);

      const orderedQtySmallest = packs * getSaleUnitMultiplier(prod, unitLevel);

      createdItems.push({
        id: `poi-${crypto.randomUUID().slice(0, 8)}`,
        purchaseOrderId: poId,
        productId: prod.id,
        orderedQtyPacks: packs,
        unitLevel,
        orderedQtySmallest,
        estimatedRate: rate,
        avgDailySaleSnapshot: round2(raw.avgDailySaleSnapshot ?? 0),
      });
    }

    const po: PurchaseOrderRecord = {
      id: poId,
      poNo,
      supplierId: supplier.id,
      status,
      generatedFromSmartReorder: Boolean(input.generatedFromSmartReorder),
      expectedTotal,
      notes: input.notes?.trim() || null,
      createdBy: input.actorUserId,
      createdAt: now,
      sentAt: status === "sent" ? now : null,
      receivedGrnId: null,
    };

    tx.insert(schema.purchaseOrders).values(po).run();
    for (const item of createdItems) {
      tx.insert(schema.purchaseOrderItems).values(item).run();
    }

    return po.id;
  });

  return listPurchaseOrders().find((p) => p.id === createdId)!;
}

export function updatePurchaseOrderStatus(input: {
  id: string;
  status: "draft" | "sent" | "cancelled";
  notes?: string | null;
}): EnrichedPurchaseOrder {
  const updatedId = withTx((tx) => {
    const prev = tx
      .select()
      .from(schema.purchaseOrders)
      .where(eq(schema.purchaseOrders.id, input.id))
      .get();
    if (!prev) throw new Error("PO_NOT_FOUND");
    if (prev.status === "received") {
      throw new Error("PO_ALREADY_RECEIVED");
    }

    const now = nowIso();
    const nextSentAt = input.status === "sent" ? prev.sentAt || now : prev.sentAt;
    const nextNotes = input.notes !== undefined ? input.notes?.trim() || null : prev.notes;

    tx.update(schema.purchaseOrders)
      .set({
        status: input.status,
        sentAt: nextSentAt,
        notes: nextNotes,
      })
      .where(eq(schema.purchaseOrders.id, prev.id))
      .run();

    return prev.id;
  });

  return listPurchaseOrders().find((p) => p.id === updatedId)!;
}

export function ensureProductBarcodeLabel(input: {
  productId: string;
  canGenerate: boolean;
}): {
  barcode: string;
  barcodes: string[];
  generatedNew: boolean;
  labelPayload: {
    shopName: string;
    productId: string;
    brandName: string;
    genericFormula: string;
    strength: string;
    rackLocation: string | null;
    mrp: number;
    boxPrice: number;
    stripPrice: number;
    looseAllowed: boolean;
    looseUnitPrice: number;
    stripSize: number;
    boxSize: number;
    baseUnit: string;
  };
} {
  return withTx((tx) => {
    const prod = tx
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, input.productId))
      .get();
    if (!prod) throw new Error("PRODUCT_NOT_FOUND");

    const settingsRow = tx.select().from(schema.settings).limit(1).get();
    if (!settingsRow) throw new Error("SETTINGS_NOT_INITIALIZED");

    const existing = tx
      .select()
      .from(schema.productBarcodes)
      .where(eq(schema.productBarcodes.productId, prod.id))
      .all()
      .map((b) => b.barcode);

    let generatedNew = false;
    let barcodes = [...existing];

    if (barcodes.length === 0) {
      if (!input.canGenerate) {
        throw new Error("BARCODE_GENERATE_FORBIDDEN");
      }

      const baseCode = `PHM-${prod.id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 12) || "ITEM"}`;
      let candidate = baseCode;
      let seq = 1;
      const allBarcodes = tx.select({ barcode: schema.productBarcodes.barcode }).from(schema.productBarcodes).all();
      const taken = new Set(allBarcodes.map((b) => b.barcode.toUpperCase()));
      while (taken.has(candidate.toUpperCase())) {
        candidate = `${baseCode}-${seq}`;
        seq += 1;
      }

      tx.insert(schema.productBarcodes)
        .values({
          id: `bc-${crypto.randomUUID().slice(0, 8)}`,
          productId: prod.id,
          barcode: candidate,
          isPrimary: true,
        })
        .run();
      barcodes = [candidate];
      generatedNew = true;
    }

    const looseUnitPrice = prod.looseAllowed
      ? calculateLooseUnitPrice(prod.mrp, prod.boxSize, settingsRow.loosePriceRounding)
      : 0;

    return {
      barcode: barcodes[0],
      barcodes,
      generatedNew,
      labelPayload: {
        shopName: settingsRow.shopName,
        productId: prod.id,
        brandName: prod.brandName,
        genericFormula: prod.genericFormula,
        strength: prod.strength,
        rackLocation: prod.rackLocation,
        mrp: prod.mrp,
        boxPrice: prod.boxPrice,
        stripPrice: prod.stripPrice,
        looseAllowed: prod.looseAllowed,
        looseUnitPrice,
        stripSize: prod.stripSize,
        boxSize: prod.boxSize,
        baseUnit: prod.baseUnit,
      },
    };
  });
}

// ============================================================================
// PHASE 2 (PART 2): HELD BILLS, CUSTOMERS/LOYALTY & OWNER WHATSAPP SUMMARY
// ============================================================================

export interface EnrichedHeldBill extends Omit<HeldBillRecord, "cartJson"> {
  items: HeldCartLineInput[];
  isCredit: boolean;
  prescriptionImageUrl: string | null;
  itemsCount: number;
  estimatedTotal: number;
  heldByName: string;
  customerName: string | null;
  customerPhone: string | null;
}

function generateNextHoldNo(existing: HeldBillRecord[]): string {
  let maxSeq = 0;
  for (const h of existing) {
    const match = h.holdNo.match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `HOLD-${String(maxSeq + 1).padStart(4, "0")}`;
}

interface HeldCartEnvelope {
  items: HeldCartLineInput[];
  isCredit: boolean;
  prescriptionImageUrl: string | null;
}

function parseHeldCartJson(cartJson: string): HeldCartEnvelope {
  try {
    const parsed = JSON.parse(cartJson);
    if (Array.isArray(parsed)) {
      return {
        items: parsed as HeldCartLineInput[],
        isCredit: false,
        prescriptionImageUrl: null,
      };
    }
    if (parsed && typeof parsed === "object" && Array.isArray((parsed as { items?: unknown }).items)) {
      const env = parsed as {
        items: HeldCartLineInput[];
        isCredit?: unknown;
        prescriptionImageUrl?: unknown;
      };
      return {
        items: env.items,
        isCredit: Boolean(env.isCredit),
        prescriptionImageUrl:
          typeof env.prescriptionImageUrl === "string" && env.prescriptionImageUrl.trim()
            ? env.prescriptionImageUrl.trim()
            : null,
      };
    }
    return { items: [], isCredit: false, prescriptionImageUrl: null };
  } catch {
    return { items: [], isCredit: false, prescriptionImageUrl: null };
  }
}

function enrichHeldBill(
  hb: HeldBillRecord,
  users: UserRecord[],
  customers: CustomerRecord[]
): EnrichedHeldBill {
  const { items, isCredit, prescriptionImageUrl } = parseHeldCartJson(hb.cartJson);
  const subtotal = items.reduce(
    (sum, item) => sum + Math.max(0, Number(item.qty || 0) * Number(item.unitPrice || 0) - Number(item.itemDiscount || 0)),
    0
  );
  const estimatedTotal = Math.max(0, round2(subtotal - Number(hb.billDiscount || 0)));
  const heldBy = users.find((u) => u.id === hb.heldByUserId);
  const customer = hb.customerId ? customers.find((c) => c.id === hb.customerId) : undefined;
  return {
    id: hb.id,
    holdNo: hb.holdNo,
    label: hb.label,
    customerId: hb.customerId,
    billDiscount: hb.billDiscount,
    patientName: hb.patientName,
    patientCnicOrPhone: hb.patientCnicOrPhone,
    doctorName: hb.doctorName,
    prescriptionRef: hb.prescriptionRef,
    heldByUserId: hb.heldByUserId,
    createdAt: hb.createdAt,
    items,
    isCredit,
    prescriptionImageUrl,
    itemsCount: items.reduce((sum, i) => sum + Math.max(0, Number(i.qty || 0)), 0),
    estimatedTotal,
    heldByName: heldBy?.name || hb.heldByUserId,
    customerName: customer?.name || null,
    customerPhone: customer?.phone || null,
  };
}

export function listHeldBills(): EnrichedHeldBill[] {
  const db = getDb();
  const rows = db
    .select()
    .from(schema.heldBills)
    .orderBy(desc(schema.heldBills.createdAt))
    .all();
  const users = db.select().from(schema.users).all();
  const customers = db.select().from(schema.customers).all();
  return rows.map((r) => enrichHeldBill(r, users, customers));
}

export function createHeldBill(input: {
  label?: string | null;
  customerId?: string | null;
  items: HeldCartLineInput[];
  billDiscount?: number;
  patientName?: string | null;
  patientCnicOrPhone?: string | null;
  doctorName?: string | null;
  prescriptionRef?: string | null;
  prescriptionImageUrl?: string | null;
  isCredit?: boolean;
  heldByUserId: string;
}): EnrichedHeldBill {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error("ITEMS_REQUIRED");
  }

  return withTx((tx) => {
    const existing = tx.select().from(schema.heldBills).all();
    const holdNo = generateNextHoldNo(existing);
    const customers = tx.select().from(schema.customers).all();
    const validCustomer = input.customerId?.trim()
      ? customers.find((c) => c.id === input.customerId?.trim())
      : undefined;

    const cleanItems: HeldCartLineInput[] = input.items.map((item) => ({
      productId: String(item.productId),
      brandName: String(item.brandName || ""),
      genericFormula: item.genericFormula ? String(item.genericFormula) : undefined,
      strength: item.strength ? String(item.strength) : undefined,
      baseUnit: item.baseUnit ? String(item.baseUnit) : undefined,
      unitLevel:
        item.unitLevel === "box" || item.unitLevel === "strip" || item.unitLevel === "tablet"
          ? item.unitLevel
          : "tablet",
      qty: Math.max(1, Math.floor(Number(item.qty) || 1)),
      unitPrice: Math.max(0, round2(Number(item.unitPrice) || 0)),
      itemDiscount: Math.max(0, round2(Number(item.itemDiscount) || 0)),
      stripSize: Math.max(1, Math.floor(Number(item.stripSize) || 10)),
      boxSize: Math.max(1, Math.floor(Number(item.boxSize) || 100)),
      isControlled: Boolean(item.isControlled),
      rxRequired: Boolean(item.rxRequired),
      preferredBatchId: item.preferredBatchId || null,
    }));

    const label =
      input.label?.trim() ||
      input.patientName?.trim() ||
      validCustomer?.name ||
      `Counter Hold ${holdNo}`;

    const safePrescriptionUrl =
      typeof input.prescriptionImageUrl === "string" && input.prescriptionImageUrl.trim()
        ? input.prescriptionImageUrl.trim()
        : null;
    const isCredit = Boolean(input.isCredit && validCustomer && validCustomer.id !== WALKIN_CUSTOMER_ID);
    const cartPayload =
      isCredit || safePrescriptionUrl
        ? JSON.stringify({
            items: cleanItems,
            isCredit,
            prescriptionImageUrl: safePrescriptionUrl,
          })
        : JSON.stringify(cleanItems);

    const record: HeldBillRecord = {
      id: `hld-${crypto.randomUUID().slice(0, 8)}`,
      holdNo,
      label: label.slice(0, 120),
      customerId: validCustomer?.id || null,
      cartJson: cartPayload,
      billDiscount: Math.max(0, round2(Number(input.billDiscount) || 0)),
      patientName: input.patientName?.trim() || null,
      patientCnicOrPhone: input.patientCnicOrPhone?.trim() || null,
      doctorName: input.doctorName?.trim() || null,
      prescriptionRef: input.prescriptionRef?.trim() || null,
      heldByUserId: input.heldByUserId,
      createdAt: nowIso(),
    };

    tx.insert(schema.heldBills).values(record).run();
    const users = tx.select().from(schema.users).all();
    return enrichHeldBill(record, users, customers);
  });
}

export function resumeHeldBill(id: string): {
  heldBill: EnrichedHeldBill;
  validatedItems: HeldCartLineInput[];
  warnings: string[];
  droppedCount: number;
} {
  return withTx((tx) => {
    const row = tx
      .select()
      .from(schema.heldBills)
      .where(eq(schema.heldBills.id, id))
      .get();
    if (!row) throw new Error("HELD_BILL_NOT_FOUND");

    const users = tx.select().from(schema.users).all();
    const customers = tx.select().from(schema.customers).all();
    const products = tx.select().from(schema.products).all();
    const batches = tx.select().from(schema.batches).all();
    const { date: todayIsoDate } = getPharmacyDateParts();

    const { items: parsedItems } = parseHeldCartJson(row.cartJson);
    const validation = validateHeldBillCartItems(
      parsedItems,
      products,
      batches,
      todayIsoDate
    );

    const enriched = enrichHeldBill(row, users, customers);
    tx.delete(schema.heldBills).where(eq(schema.heldBills.id, id)).run();

    return {
      heldBill: enriched,
      validatedItems: validation.items,
      warnings: validation.warnings,
      droppedCount: validation.droppedCount,
    };
  });
}

export function discardHeldBill(id: string): EnrichedHeldBill {
  return withTx((tx) => {
    const row = tx
      .select()
      .from(schema.heldBills)
      .where(eq(schema.heldBills.id, id))
      .get();
    if (!row) throw new Error("HELD_BILL_NOT_FOUND");

    const users = tx.select().from(schema.users).all();
    const customers = tx.select().from(schema.customers).all();
    const enriched = enrichHeldBill(row, users, customers);
    tx.delete(schema.heldBills).where(eq(schema.heldBills.id, id)).run();
    return enriched;
  });
}

// ============================================================================
// CUSTOMERS, NORMALIZED PHONE SEARCH, REGULAR MEDS & LOYALTY
// ============================================================================

export interface EnrichedCustomerSummary extends CustomerRecord {
  normalizedPhone: string;
  isWalkIn: boolean;
  visitsCount: number;
  totalSpent: number;
  lastVisitAt: string | null;
}

export interface CustomerRegularMed {
  productId: string;
  brandName: string;
  genericFormula: string;
  strength: string;
  category: string;
  purchaseCount: number;
  lastPurchasedAt: string;
  lastUnitLevel: "box" | "strip" | "tablet";
  lastQty: number;
  isChronicHint: boolean;
  unitPrice: number;
  stripPrice: number;
  boxPrice: number;
  looseAllowed: boolean;
  stripSize: number;
  boxSize: number;
  baseUnit: string;
  isControlled: boolean;
  rxRequired: boolean;
  sellableStock: number;
}

export interface CustomerPurchaseHistoryEntry {
  saleId: string;
  billNo: string;
  createdAt: string;
  netTotal: number;
  discountTotal: number;
  status: "completed" | "voided";
  items: Array<{
    productId: string;
    brandName: string;
    strength: string;
    unitLevel: "box" | "strip" | "tablet";
    qtySold: number;
    unitPrice: number;
    itemDiscount: number;
  }>;
}

export interface EnrichedCustomerCreditEntry extends CustomerCreditLedgerRecord {
  createdByName: string;
}

export interface CustomerDetailPayload {
  customer: EnrichedCustomerSummary;
  regularMeds: CustomerRegularMed[];
  purchaseHistory: CustomerPurchaseHistoryEntry[];
  creditLedger: EnrichedCustomerCreditEntry[];
  loyaltyPointsPer100Pkr: number;
}

const CHRONIC_CATEGORY_REGEX = /cardiac|bp|blood pressure|hypertension|diabet|sugar|insulin|thyroid|asthma|copd|cholesterol|lipid|chronic/i;

export function listCustomers(search?: string): EnrichedCustomerSummary[] {
  const store = loadStore();
  const completedSalesByCustomer = new Map<string, SaleRecord[]>();
  for (const s of store.sales) {
    if (!s.customerId || s.status !== "completed") continue;
    const arr = completedSalesByCustomer.get(s.customerId) ?? [];
    arr.push(s);
    completedSalesByCustomer.set(s.customerId, arr);
  }

  const trimmed = search?.trim() || "";
  const lower = trimmed.toLowerCase();

  return store.customers
    .filter((c) => {
      if (!trimmed) return true;
      return (
        c.name.toLowerCase().includes(lower) ||
        c.phone.toLowerCase().includes(lower) ||
        matchesPhoneQuery(c.phone, trimmed) ||
        (c.regularMedsNotes?.toLowerCase().includes(lower) ?? false)
      );
    })
    .map((c) => {
      const custSales = completedSalesByCustomer.get(c.id) ?? [];
      const sortedDates = custSales
        .map((s) => s.createdAt)
        .sort((a, b) => b.localeCompare(a));
      return {
        ...c,
        normalizedPhone: normalizePhoneNumber(c.phone),
        isWalkIn: c.id === WALKIN_CUSTOMER_ID,
        visitsCount: custSales.length,
        totalSpent: round2(custSales.reduce((sum, s) => sum + s.netTotal, 0)),
        lastVisitAt: sortedDates[0] ?? null,
      };
    })
    .sort((a, b) => {
      if (a.isWalkIn !== b.isWalkIn) return a.isWalkIn ? 1 : -1;
      return (b.lastVisitAt || b.createdAt).localeCompare(a.lastVisitAt || a.createdAt);
    });
}

export function createCustomerRecord(input: {
  name: string;
  phone: string;
  regularMedsNotes?: string | null;
}): CustomerRecord {
  const name = input.name.trim();
  const phone = input.phone.trim();
  if (name.length < 2) throw new Error("CUSTOMER_NAME_REQUIRED");
  const normalized = normalizePhoneNumber(phone);
  if (normalized.length < 7) throw new Error("CUSTOMER_PHONE_INVALID");

  return withTx((tx) => {
    const existing = tx.select().from(schema.customers).all();
    const dup = existing.find(
      (c) =>
        c.id !== WALKIN_CUSTOMER_ID &&
        normalizePhoneNumber(c.phone) === normalized
    );
    if (dup) {
      throw new Error("CUSTOMER_PHONE_EXISTS");
    }

    const ts = nowIso();
    const record: CustomerRecord = {
      id: `cus-${crypto.randomUUID().slice(0, 8)}`,
      name: name.slice(0, 120),
      phone: phone.slice(0, 32),
      creditLimit: 0,
      creditBalance: 0,
      loyaltyPoints: 0,
      regularMedsNotes: input.regularMedsNotes?.trim() || null,
      createdAt: ts,
      updatedAt: ts,
    };
    tx.insert(schema.customers).values(record).run();
    return record;
  });
}

export function updateCustomerRecord(input: {
  id: string;
  name?: string;
  phone?: string;
  creditLimit?: number;
  regularMedsNotes?: string | null;
}): { previous: CustomerRecord; updated: CustomerRecord } {
  return withTx((tx) => {
    const existing = tx
      .select()
      .from(schema.customers)
      .where(eq(schema.customers.id, input.id))
      .get();
    if (!existing) throw new Error("CUSTOMER_NOT_FOUND");
    if (existing.id === WALKIN_CUSTOMER_ID && input.phone !== undefined) {
      throw new Error("CANNOT_MODIFY_WALKIN_PHONE");
    }

    const nextName =
      input.name !== undefined ? input.name.trim() : existing.name;
    if (nextName.length < 2) throw new Error("CUSTOMER_NAME_REQUIRED");

    const nextPhone =
      input.phone !== undefined ? input.phone.trim() : existing.phone;
    const normalized = normalizePhoneNumber(nextPhone);
    if (normalized.length < 7) throw new Error("CUSTOMER_PHONE_INVALID");

    if (existing.id !== WALKIN_CUSTOMER_ID && input.phone !== undefined) {
      const others = tx.select().from(schema.customers).all();
      const dup = others.find(
        (c) =>
          c.id !== existing.id &&
          c.id !== WALKIN_CUSTOMER_ID &&
          normalizePhoneNumber(c.phone) === normalized
      );
      if (dup) throw new Error("CUSTOMER_PHONE_EXISTS");
    }

    const updated: CustomerRecord = {
      ...existing,
      name: nextName.slice(0, 120),
      phone: nextPhone.slice(0, 32),
      creditLimit:
        input.creditLimit !== undefined && Number.isFinite(input.creditLimit)
          ? Math.max(0, round2(input.creditLimit))
          : existing.creditLimit,
      regularMedsNotes:
        input.regularMedsNotes !== undefined
          ? input.regularMedsNotes?.trim() || null
          : existing.regularMedsNotes,
      updatedAt: nowIso(),
    };

    tx.update(schema.customers)
      .set({
        name: updated.name,
        phone: updated.phone,
        creditLimit: updated.creditLimit,
        regularMedsNotes: updated.regularMedsNotes,
        updatedAt: updated.updatedAt,
      })
      .where(eq(schema.customers.id, existing.id))
      .run();

    return { previous: existing, updated };
  });
}

export function recordCustomerCreditPayment(input: {
  customerId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  notes?: string | null;
  actorUserId: string;
}): {
  customer: CustomerRecord;
  entry: CustomerCreditLedgerRecord;
  shiftId: string | null;
} {
  return withTx((tx) => {
    const settingsRow = tx.select().from(schema.settings).limit(1).get();
    if (!settingsRow?.moduleCreditEnabled) {
      throw new Error("CREDIT_MODULE_DISABLED");
    }
    if (input.customerId === WALKIN_CUSTOMER_ID) {
      throw new Error("CREDIT_CUSTOMER_REQUIRED");
    }
    const customer = tx
      .select()
      .from(schema.customers)
      .where(eq(schema.customers.id, input.customerId))
      .get();
    if (!customer) throw new Error("CUSTOMER_NOT_FOUND");

    const amount = round2(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("INVALID_PAYMENT_AMOUNT");
    }

    const openShift = tx
      .select()
      .from(schema.shifts)
      .where(eq(schema.shifts.status, "open"))
      .limit(1)
      .get();
    const createdAt = nowIso();
    const nextBalance = Math.max(0, round2((customer.creditBalance || 0) - amount));

    const entry: CustomerCreditLedgerRecord = {
      id: `ccl-${crypto.randomUUID().slice(0, 8)}`,
      customerId: customer.id,
      entryDate: createdAt.slice(0, 10),
      entryType: "payment",
      refId: `PAY-${Date.now().toString().slice(-6)}`,
      debit: 0,
      credit: amount,
      paymentMethod: input.paymentMethod,
      shiftId: openShift?.id ?? null,
      notes: input.notes?.trim() || `Udhaar repayment via ${input.paymentMethod}`,
      createdBy: input.actorUserId,
      createdAt,
    };

    tx.insert(schema.customerCreditLedger).values(entry).run();
    tx.update(schema.customers)
      .set({ creditBalance: nextBalance, updatedAt: createdAt })
      .where(eq(schema.customers.id, customer.id))
      .run();

    return {
      customer: { ...customer, creditBalance: nextBalance, updatedAt: createdAt },
      entry,
      shiftId: openShift?.id ?? null,
    };
  });
}

// ============================================================================
// SECTION 11: DATA MIGRATION ATOMIC IMPORTS (SUPPLIERS, CONTROLLED, CUSTOMERS)
// ============================================================================

export function importSuppliersMigration(
  rows: Array<{
    name: string;
    phone: string;
    address?: string | null;
    creditDays: number;
    expiryReturnDays: number;
    openingBalance: number;
  }>,
  actorUserId: string
): { importedCount: number; createdCount: number; updatedCount: number } {
  return withTx((tx) => {
    let createdCount = 0;
    let updatedCount = 0;
    const ts = nowIso();
    const today = ts.slice(0, 10);

    for (const row of rows) {
      const existing = tx
        .select()
        .from(schema.suppliers)
        .where(sql`lower(${schema.suppliers.name}) = ${row.name.trim().toLowerCase()}`)
        .get();

      if (existing) {
        const nextBalance = round2(Math.max(0, existing.currentBalance + row.openingBalance));
        tx.update(schema.suppliers)
          .set({
            phone: row.phone.trim(),
            address: row.address?.trim() || existing.address,
            creditDays: row.creditDays,
            expiryReturnDays: row.expiryReturnDays,
            openingBalance: round2(existing.openingBalance + row.openingBalance),
            currentBalance: nextBalance,
          })
          .where(eq(schema.suppliers.id, existing.id))
          .run();

        if (row.openingBalance > 0) {
          tx.insert(schema.supplierLedger)
            .values({
              id: `sled-${crypto.randomUUID().slice(0, 8)}`,
              supplierId: existing.id,
              entryDate: today,
              entryType: "opening",
              refId: `MIG-${actorUserId.slice(-4)}`,
              referenceNo: "OPEN-MIG",
              debit: round2(row.openingBalance),
              credit: 0,
              paymentMethod: null,
              notes: "Section 11 Go-Live Opening Balance Import",
              createdAt: ts,
            })
            .run();
        }
        updatedCount++;
      } else {
        const id = `sup-${crypto.randomUUID().slice(0, 8)}`;
        tx.insert(schema.suppliers)
          .values({
            id,
            name: row.name.trim(),
            phone: row.phone.trim(),
            address: row.address?.trim() || null,
            creditDays: row.creditDays,
            expiryReturnDays: row.expiryReturnDays,
            openingBalance: round2(row.openingBalance),
            currentBalance: round2(row.openingBalance),
            createdAt: ts,
          })
          .run();

        if (row.openingBalance > 0) {
          tx.insert(schema.supplierLedger)
            .values({
              id: `sled-${crypto.randomUUID().slice(0, 8)}`,
              supplierId: id,
              entryDate: today,
              entryType: "opening",
              refId: `MIG-${actorUserId.slice(-4)}`,
              referenceNo: "OPEN-MIG",
              debit: round2(row.openingBalance),
              credit: 0,
              paymentMethod: null,
              notes: "Section 11 Go-Live Opening Balance Import",
              createdAt: ts,
            })
            .run();
        }
        createdCount++;
      }
    }

    return {
      importedCount: createdCount + updatedCount,
      createdCount,
      updatedCount,
    };
  });
}

export function importControlledOpeningMigration(
  rows: Array<{
    productId: string;
    batchNo: string;
    expiryDate: string;
    openingQtySmallest: number;
    purchaseRate: number;
    mrp?: number;
    notes?: string | null;
  }>,
  actor: { id: string; pharmacistLicenseNo: string | null }
): { importedCount: number } {
  return withTx((tx) => {
    const ts = nowIso();
    const today = ts.slice(0, 10);
    let importedCount = 0;

    for (const row of rows) {
      const product = tx
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, row.productId))
        .get();
      if (!product || !product.isControlled) {
        throw new Error(`NOT_CONTROLLED_PRODUCT:${row.productId}`);
      }

      const existingBatches = tx
        .select()
        .from(schema.batches)
        .where(eq(schema.batches.productId, product.id))
        .all();
      const openingQty = existingBatches.reduce((sum, b) => sum + b.qtySmallestUnit, 0);
      const matchingBatch = existingBatches.find(
        (b) => b.batchNo.trim().toLowerCase() === row.batchNo.trim().toLowerCase()
      );

      if (matchingBatch) {
        tx.update(schema.batches)
          .set({
            qtySmallestUnit: matchingBatch.qtySmallestUnit + row.openingQtySmallest,
            expiryDate: row.expiryDate,
            purchaseRate: row.purchaseRate,
            bonusAdjustedCost: row.purchaseRate,
          })
          .where(eq(schema.batches.id, matchingBatch.id))
          .run();
      } else {
        tx.insert(schema.batches)
          .values({
            id: `bat-${crypto.randomUUID().slice(0, 8)}`,
            productId: product.id,
            batchNo: row.batchNo.trim(),
            expiryDate: row.expiryDate,
            purchaseRate: row.purchaseRate,
            bonusAdjustedCost: row.purchaseRate,
            mrp: row.mrp && row.mrp > 0 ? row.mrp : product.mrp,
            qtySmallestUnit: row.openingQtySmallest,
            nonSellableQty: 0,
            supplierId: null,
            expiryPlanAction: null,
            expiryPlanUpdatedAt: null,
            createdAt: ts,
          })
          .run();
      }

      tx.insert(schema.controlledDrugRegister)
        .values({
          id: `cdr-${crypto.randomUUID().slice(0, 8)}`,
          entryDate: today,
          entryType: "opening",
          refNo: `OPEN-${row.batchNo.trim().slice(0, 16).toUpperCase()}`,
          productId: product.id,
          batchNo: row.batchNo.trim(),
          patientName: null,
          patientCnicOrPhone: null,
          doctorName: null,
          prescriptionRef: null,
          pharmacistLicenseNo: actor.pharmacistLicenseNo,
          openingQty,
          inQty: row.openingQtySmallest,
          outQty: 0,
          closingQty: openingQty + row.openingQtySmallest,
          parentEntryId: null,
          correctionReason: row.notes?.trim() || "Section 11 Go-Live Opening Balance",
          createdBy: actor.id,
          createdAt: ts,
        })
        .run();

      importedCount++;
    }

    return { importedCount };
  });
}

export function importCustomersMigration(
  rows: Array<{
    name: string;
    phone: string;
    creditLimit: number;
    regularMedsNotes?: string | null;
  }>
): { importedCount: number } {
  return withTx((tx) => {
    const existing = tx.select().from(schema.customers).all();
    const seenPhones = new Set(
      existing
        .filter((c) => c.id !== WALKIN_CUSTOMER_ID)
        .map((c) => normalizePhoneNumber(c.phone))
    );
    const ts = nowIso();
    let importedCount = 0;

    for (const row of rows) {
      const normalized = normalizePhoneNumber(row.phone);
      if (seenPhones.has(normalized)) continue;
      seenPhones.add(normalized);

      tx.insert(schema.customers)
        .values({
          id: `cus-${crypto.randomUUID().slice(0, 8)}`,
          name: row.name.trim().slice(0, 120),
          phone: row.phone.trim().slice(0, 32),
          creditLimit: Math.max(0, round2(row.creditLimit || 0)),
          creditBalance: 0,
          loyaltyPoints: 0,
          regularMedsNotes: row.regularMedsNotes?.trim() || null,
          createdAt: ts,
          updatedAt: ts,
        })
        .run();
      importedCount++;
    }

    return { importedCount };
  });
}

export function getCustomerDetail(customerId: string): CustomerDetailPayload {
  const store = loadStore();
  const customer = store.customers.find((c) => c.id === customerId);
  if (!customer) throw new Error("CUSTOMER_NOT_FOUND");

  const { date: todayIsoDate } = getPharmacyDateParts();
  const productMap = new Map(store.products.map((p) => [p.id, p]));
  const sellableStockByProduct = new Map<string, number>();
  for (const b of store.batches) {
    if (b.qtySmallestUnit > 0 && b.expiryDate >= todayIsoDate) {
      sellableStockByProduct.set(
        b.productId,
        (sellableStockByProduct.get(b.productId) ?? 0) + b.qtySmallestUnit
      );
    }
  }

  const customerSales = store.sales
    .filter((s) => s.customerId === customer.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const completedSales = customerSales.filter((s) => s.status === "completed");
  const summary: EnrichedCustomerSummary = {
    ...customer,
    normalizedPhone: normalizePhoneNumber(customer.phone),
    isWalkIn: customer.id === WALKIN_CUSTOMER_ID,
    visitsCount: completedSales.length,
    totalSpent: round2(completedSales.reduce((sum, s) => sum + s.netTotal, 0)),
    lastVisitAt: completedSales[0]?.createdAt ?? null,
  };

  const saleItemsBySale = new Map<string, SaleItemRecord[]>();
  for (const si of store.saleItems) {
    const arr = saleItemsBySale.get(si.saleId) ?? [];
    arr.push(si);
    saleItemsBySale.set(si.saleId, arr);
  }

  const purchaseHistory: CustomerPurchaseHistoryEntry[] = customerSales
    .slice(0, 50)
    .map((s) => ({
      saleId: s.id,
      billNo: s.billNo,
      createdAt: s.createdAt,
      netTotal: s.netTotal,
      discountTotal: s.discountTotal,
      status: s.status,
      items: (saleItemsBySale.get(s.id) ?? []).map((si) => {
        const p = productMap.get(si.productId);
        return {
          productId: si.productId,
          brandName: p?.brandName || si.productId,
          strength: p?.strength || "",
          unitLevel: si.unitLevel,
          qtySold: si.qtySold,
          unitPrice: si.unitPrice,
          itemDiscount: si.itemDiscount,
        };
      }),
    }));

  // Derive regular meds from completed purchases (repeat orders or chronic category hint)
  const medStats = new Map<
    string,
    {
      saleIds: Set<string>;
      lastPurchasedAt: string;
      lastUnitLevel: "box" | "strip" | "tablet";
      lastQty: number;
    }
  >();

  for (const s of completedSales) {
    for (const si of saleItemsBySale.get(s.id) ?? []) {
      const existing = medStats.get(si.productId);
      if (!existing) {
        medStats.set(si.productId, {
          saleIds: new Set([s.id]),
          lastPurchasedAt: s.createdAt,
          lastUnitLevel: si.unitLevel,
          lastQty: si.qtySold,
        });
      } else {
        existing.saleIds.add(s.id);
        if (s.createdAt > existing.lastPurchasedAt) {
          existing.lastPurchasedAt = s.createdAt;
          existing.lastUnitLevel = si.unitLevel;
          existing.lastQty = si.qtySold;
        }
      }
    }
  }

  const regularMeds: CustomerRegularMed[] = [];
  for (const [productId, stats] of medStats.entries()) {
    const p = productMap.get(productId);
    if (!p || !p.isActive) continue;
    const isChronicHint =
      CHRONIC_CATEGORY_REGEX.test(p.category || "") ||
      CHRONIC_CATEGORY_REGEX.test(p.genericFormula || "");
    const loosePrice = p.looseAllowed
      ? calculateLooseUnitPrice(p.mrp, p.boxSize, store.settings.loosePriceRounding)
      : 0;
    regularMeds.push({
      productId: p.id,
      brandName: p.brandName,
      genericFormula: p.genericFormula,
      strength: p.strength,
      category: p.category,
      purchaseCount: stats.saleIds.size,
      lastPurchasedAt: stats.lastPurchasedAt,
      lastUnitLevel: stats.lastUnitLevel,
      lastQty: Math.max(1, Math.round(stats.lastQty)),
      isChronicHint,
      unitPrice: loosePrice,
      stripPrice: p.stripPrice,
      boxPrice: p.boxPrice,
      looseAllowed: p.looseAllowed,
      stripSize: p.stripSize,
      boxSize: p.boxSize,
      baseUnit: p.baseUnit,
      isControlled: p.isControlled,
      rxRequired: p.rxRequired,
      sellableStock: sellableStockByProduct.get(p.id) ?? 0,
    });
  }

  regularMeds.sort((a, b) => {
    if (a.isChronicHint !== b.isChronicHint) return a.isChronicHint ? -1 : 1;
    if (b.purchaseCount !== a.purchaseCount) return b.purchaseCount - a.purchaseCount;
    return b.lastPurchasedAt.localeCompare(a.lastPurchasedAt);
  });

  const usersById = new Map(store.users.map((u) => [u.id, u]));
  const creditLedger: EnrichedCustomerCreditEntry[] = (store.customerCreditLedger ?? [])
    .filter((entry) => entry.customerId === customer.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((entry) => ({
      ...entry,
      createdByName: usersById.get(entry.createdBy)?.name || entry.createdBy,
    }));

  return {
    customer: summary,
    regularMeds: regularMeds.slice(0, 20),
    purchaseHistory,
    creditLedger,
    loyaltyPointsPer100Pkr: store.settings.loyaltyPointsPer100Pkr ?? 1,
  };
}

// ============================================================================
// OWNER DAY-END SUMMARY & OFFICIAL WHATSAPP CLOUD API REPORT SCHEDULER
// ============================================================================

export function buildOwnerDailySummary(dateOverride?: string): OwnerDailySummaryData {
  const store = loadStore();
  const tz = process.env.PHARMACY_TIMEZONE || "Asia/Karachi";
  const targetDate =
    dateOverride && /^\d{4}-\d{2}-\d{2}$/.test(dateOverride)
      ? dateOverride
      : getPharmacyDateParts(tz).date;

  const isOnTargetDate = (isoTs: string) => {
    if (!isoTs) return false;
    if (isoTs.slice(0, 10) === targetDate) return true;
    return getPharmacyDateParts(tz, new Date(isoTs)).date === targetDate;
  };

  const daySalesAll = store.sales.filter((s) => isOnTargetDate(s.createdAt));
  const completedSales = daySalesAll.filter((s) => s.status === "completed");
  const voidedSales = daySalesAll.filter((s) => s.status === "voided");

  const completedSaleIds = new Set(completedSales.map((s) => s.id));
  const grossSales = round2(completedSales.reduce((sum, s) => sum + s.subtotal, 0));
  const discountTotal = round2(completedSales.reduce((sum, s) => sum + s.discountTotal, 0));
  const netSales = round2(completedSales.reduce((sum, s) => sum + s.netTotal, 0));

  const costOfGoodsSold = round2(
    store.saleItems
      .filter((si) => completedSaleIds.has(si.saleId))
      .reduce((sum, si) => sum + si.costSnapshot * si.qtySmallestUnit, 0)
  );
  const grossProfit = round2(netSales - costOfGoodsSold);
  const grossMarginPct = netSales > 0 ? round2((grossProfit / netSales) * 100) : 0;

  const paymentBreakdown: Record<PaymentMethod, number> = {
    cash: 0,
    card: 0,
    jazzcash: 0,
    easypaisa: 0,
    bank_raast: 0,
  };
  for (const p of store.payments) {
    if (!completedSaleIds.has(p.saleId)) continue;
    if (p.method in paymentBreakdown) {
      paymentBreakdown[p.method] = round2(paymentBreakdown[p.method] + p.amount);
    }
  }

  const dayReturns = store.saleReturns.filter((r) => isOnTargetDate(r.createdAt));
  const returnsTotal = round2(dayReturns.reduce((sum, r) => sum + r.refundAmount, 0));
  const voidsTotal = round2(voidedSales.reduce((sum, s) => sum + s.netTotal, 0));

  const dayShifts = store.shifts.filter(
    (sh) =>
      isOnTargetDate(sh.openedAt) ||
      (sh.closedAt ? isOnTargetDate(sh.closedAt) : false)
  );
  const closedDayShifts = dayShifts.filter(
    (sh) => sh.status === "closed" && typeof sh.cashDifference === "number"
  );
  const shiftCashDifference =
    closedDayShifts.length > 0
      ? round2(
          closedDayShifts.reduce((sum, sh) => sum + (sh.cashDifference || 0), 0)
        )
      : null;

  const now = new Date();
  const primaryDays = store.settings.primaryExpiryAlertDays || 90;
  let nearExpiryCount = 0;
  let expiredBatchCount = 0;
  const sellableStockByProduct = new Map<string, number>();

  for (const b of store.batches) {
    if (b.qtySmallestUnit <= 0) continue;
    const daysLeft = getDaysUntilExpiry(b.expiryDate, now);
    if (daysLeft <= 0) {
      expiredBatchCount += 1;
    } else {
      sellableStockByProduct.set(
        b.productId,
        (sellableStockByProduct.get(b.productId) ?? 0) + b.qtySmallestUnit
      );
      if (daysLeft <= primaryDays) {
        nearExpiryCount += 1;
      }
    }
  }

  const lowStockCount = store.products.filter((p) => {
    if (!p.isActive) return false;
    const stock = sellableStockByProduct.get(p.id) ?? 0;
    return stock <= p.reorderLevel;
  }).length;

  let overduePayablesTotal = 0;
  let overduePayablesCount = 0;
  let duePayablesTotal = 0;
  let duePayablesCount = 0;

  for (const pur of store.purchases) {
    if (pur.status === "returned") continue;
    const balance = round2(pur.netTotal - pur.paidAmount);
    if (balance <= 0.01) continue;
    const dueInfo = classifyInvoiceDueStatus(pur.dueDate, balance, now);
    if (dueInfo.status === "overdue") {
      overduePayablesCount += 1;
      overduePayablesTotal = round2(overduePayablesTotal + balance);
    } else if (dueInfo.status === "due_today" || dueInfo.status === "due_soon") {
      duePayablesCount += 1;
      duePayablesTotal = round2(duePayablesTotal + balance);
    }
  }

  const latestLog = store.whatsappReportLogs
    .filter((l) => l.reportDate === targetDate)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  return {
    date: targetDate,
    shopName: store.settings.shopName,
    salesCount: completedSales.length,
    grossSales,
    discountTotal,
    netSales,
    costOfGoodsSold,
    grossProfit,
    grossMarginPct,
    paymentBreakdown,
    returnsCount: dayReturns.length,
    returnsTotal,
    voidsCount: voidedSales.length,
    voidsTotal,
    shiftCashDifference,
    shiftsCount: dayShifts.length,
    nearExpiryCount,
    expiredBatchCount,
    lowStockCount,
    overduePayablesTotal,
    overduePayablesCount,
    duePayablesTotal,
    duePayablesCount,
    whatsappStatus: {
      enabled: Boolean(store.settings.whatsappEnabled),
      ownerNumber: store.settings.whatsappOwnerNumber ?? null,
      reportTime: store.settings.whatsappReportTime || "23:00",
      lastStatus: latestLog ? latestLog.status : "none",
      lastSentAt: latestLog?.sentAt ?? null,
      lastError: latestLog?.errorMessage ?? null,
      attempts: latestLog?.attempts ?? 0,
    },
  };
}

export function listWhatsappReportLogs(limit = 30): WhatsappReportLogRecord[] {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  return getDb()
    .select()
    .from(schema.whatsappReportLogs)
    .orderBy(desc(schema.whatsappReportLogs.createdAt))
    .limit(safeLimit)
    .all();
}

export async function dispatchOwnerDailyWhatsappReport(options?: {
  date?: string;
  recipientOverride?: string | null;
  fetchImpl?: typeof fetch;
  isScheduledAuto?: boolean;
}): Promise<{
  ok: boolean;
  configured: boolean;
  log: WhatsappReportLogRecord;
  summary: OwnerDailySummaryData;
  error: string | null;
}> {
  const summary = buildOwnerDailySummary(options?.date);
  const settingsRow = getSettings();
  const recipient = (
    options?.recipientOverride?.trim() ||
    settingsRow.whatsappOwnerNumber?.trim() ||
    ""
  ).trim();

  if (!isValidWhatsappRecipient(recipient)) {
    throw new Error("INVALID_WHATSAPP_NUMBER");
  }

  const bodyText = formatOwnerDailySummaryWhatsAppText(summary);
  const payloadSummary = `Sales PKR ${Math.round(summary.netSales)} | Profit PKR ${Math.round(summary.grossProfit)} | Bills ${summary.salesCount}`;
  const sendResult = await sendWhatsAppCloudText({
    to: recipient,
    body: bodyText,
    fetchImpl: options?.fetchImpl,
  });

  const ts = nowIso();
  const log = withTx((tx) => {
    const existingForDate = options?.isScheduledAuto
      ? tx
          .select()
          .from(schema.whatsappReportLogs)
          .where(eq(schema.whatsappReportLogs.reportDate, summary.date))
          .orderBy(desc(schema.whatsappReportLogs.createdAt))
          .all()
          .find((l) => l.status !== "sent")
      : undefined;

    if (existingForDate) {
      const updated: WhatsappReportLogRecord = {
        ...existingForDate,
        recipientNumber: recipient,
        status: sendResult.ok ? "sent" : "failed",
        payloadSummary,
        providerMessageId: sendResult.messageId,
        errorMessage: sendResult.error,
        attempts: (existingForDate.attempts || 1) + 1,
        createdAt: ts,
        sentAt: sendResult.ok ? ts : null,
      };
      tx.update(schema.whatsappReportLogs)
        .set({
          recipientNumber: updated.recipientNumber,
          status: updated.status,
          payloadSummary: updated.payloadSummary,
          providerMessageId: updated.providerMessageId,
          errorMessage: updated.errorMessage,
          attempts: updated.attempts,
          createdAt: updated.createdAt,
          sentAt: updated.sentAt,
        })
        .where(eq(schema.whatsappReportLogs.id, existingForDate.id))
        .run();
      return updated;
    }

    const record: WhatsappReportLogRecord = {
      id: `walog-${crypto.randomUUID().slice(0, 8)}`,
      reportDate: summary.date,
      recipientNumber: recipient,
      status: sendResult.ok ? "sent" : "failed",
      payloadSummary,
      providerMessageId: sendResult.messageId,
      errorMessage: sendResult.error,
      attempts: 1,
      createdAt: ts,
      sentAt: sendResult.ok ? ts : null,
    };
    tx.insert(schema.whatsappReportLogs).values(record).run();
    return record;
  });

  return {
    ok: sendResult.ok,
    configured: sendResult.configured,
    log,
    summary,
    error: sendResult.error,
  };
}

export function appendWhatsAppReportLog(input: {
  reportDate: string;
  recipientNumber: string;
  status: "sent" | "failed" | "pending";
  payloadSummary: string;
  providerMessageId?: string | null;
  errorMessage?: string | null;
}): WhatsappReportLogRecord {
  const ts = nowIso();
  const record: WhatsappReportLogRecord = {
    id: `walog-${crypto.randomUUID().slice(0, 8)}`,
    reportDate: input.reportDate,
    recipientNumber: input.recipientNumber,
    status: input.status,
    payloadSummary: input.payloadSummary.slice(0, 1000),
    providerMessageId: input.providerMessageId ?? null,
    errorMessage: input.errorMessage ?? null,
    attempts: 1,
    createdAt: ts,
    sentAt: input.status === "sent" ? ts : null,
  };
  getDb().insert(schema.whatsappReportLogs).values(record).run();
  return record;
}

const globalForWhatsappScheduler = globalThis as unknown as {
  __medcoreWhatsappLocks?: Map<string, Promise<void>>;
};

function getWhatsappLocks(): Map<string, Promise<void>> {
  if (!globalForWhatsappScheduler.__medcoreWhatsappLocks) {
    globalForWhatsappScheduler.__medcoreWhatsappLocks = new Map();
  }
  return globalForWhatsappScheduler.__medcoreWhatsappLocks;
}

export async function ensureScheduledWhatsappDailyReport(
  fetchImpl?: typeof fetch
): Promise<"skipped" | "sent" | "failed" | "cooldown"> {
  const dataDir = getDataDir();
  const locks = getWhatsappLocks();
  if (locks.has(dataDir)) {
    return "skipped";
  }

  const settingsRow = getSettings();
  if (!settingsRow.whatsappEnabled) return "skipped";
  if (!isValidWhatsappRecipient(settingsRow.whatsappOwnerNumber)) return "skipped";
  if (!isWhatsAppCloudConfigured() && !fetchImpl) return "skipped";

  const { date: today, timeHHMM } = getPharmacyDateParts(
    process.env.PHARMACY_TIMEZONE || "Asia/Karachi"
  );
  if (!isPastScheduledReportTime(timeHHMM, settingsRow.whatsappReportTime || "23:00")) {
    return "skipped";
  }

  const existingLogs = getDb()
    .select()
    .from(schema.whatsappReportLogs)
    .where(eq(schema.whatsappReportLogs.reportDate, today))
    .orderBy(desc(schema.whatsappReportLogs.createdAt))
    .all();

  if (existingLogs.some((l) => l.status === "sent")) {
    return "skipped";
  }

  const latestAttempt = existingLogs[0];
  if (latestAttempt) {
    const elapsedMs = Date.now() - new Date(latestAttempt.createdAt).getTime();
    if (Number.isFinite(elapsedMs) && elapsedMs < WHATSAPP_RETRY_COOLDOWN_MS) {
      return "cooldown";
    }
  }

  let outcome: "sent" | "failed" = "failed";
  const task = (async () => {
    try {
      const res = await dispatchOwnerDailyWhatsappReport({
        date: today,
        recipientOverride: settingsRow.whatsappOwnerNumber,
        fetchImpl,
        isScheduledAuto: true,
      });
      outcome = res.ok ? "sent" : "failed";
    } catch {
      outcome = "failed";
    }
  })();

  locks.set(dataDir, task);
  try {
    await task;
  } finally {
    locks.delete(dataDir);
  }
  return outcome;
}

export function triggerScheduledWhatsappCheckInBackground(): void {
  void ensureScheduledWhatsappDailyReport().catch(() => {
    // Non-blocking background check; never stall API requests when offline
  });
}





