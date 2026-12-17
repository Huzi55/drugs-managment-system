import fs from "fs";
import path from "path";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import type {
  AuditLogRecord,
  RolePermissionRecord,
  SettingsRecord,
  UserRecord,
  UserRole,
} from "@/db/schema";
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
}

export type PublicUser = Omit<UserRecord, "passwordHash" | "pinHash"> & {
  hasPinConfigured: boolean;
};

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

  return {
    users: seededUsers,
    rolePermissions: seededPermissions,
    settings: seededSettings,
    auditLogs: seededAuditLogs,
  };
}

let memoryStore: StoreState | null = null;

function loadStore(): StoreState {
  if (memoryStore) return memoryStore;

  try {
    if (isWithinDataDir(STORE_FILE) && fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, "utf8");
      const parsed = JSON.parse(raw) as StoreState;
      if (parsed && Array.isArray(parsed.users) && parsed.settings && Array.isArray(parsed.auditLogs)) {
        memoryStore = parsed;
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
