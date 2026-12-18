import type { UserRole } from "@/db/schema";

export interface DemoAccountDescriptor {
  role: UserRole;
  username: string;
  password: string;
  noteEn: string;
  noteUr: string;
}

export interface DefaultCredentialsWarning {
  hasDefaultPassword: boolean;
  hasDefaultOwnerPin: boolean;
  flaggedUsernames: string[];
  hasAnyWarning: boolean;
}

/**
 * Server-only list of seeded default credentials used exclusively when
 * demoMode is enabled or to detect unchanged default passwords before Go-Live.
 * Never import this file from client components.
 */
export const SEEDED_DEFAULT_ACCOUNTS: ReadonlyArray<DemoAccountDescriptor> = [
  {
    role: "owner",
    username: "owner",
    password: "Owner@123",
    noteEn: "Full access · Override PIN: 1234",
    noteUr: "مکمل رسائی · اونر پن: 1234",
  },
  {
    role: "pharmacist",
    username: "pharmacist",
    password: "Pharma@123",
    noteEn: "POS, Controlled Drugs, Stock & GRN",
    noteUr: "پوس، کنٹرولڈ ادویات اور اسٹاک",
  },
  {
    role: "cashier",
    username: "cashier",
    password: "Cashier@123",
    noteEn: "Standard POS only (No controlled drugs)",
    noteUr: "صرف معیاری بلنگ (کنٹرولڈ ممنوع)",
  },
  {
    role: "admin",
    username: "sysadmin",
    password: "Admin@123",
    noteEn: "Users, Permissions, Settings & Audit Log",
    noteUr: "صارفین، سیٹنگز اور آڈٹ لاگ",
  },
];

export const DEFAULT_OWNER_PIN = "1234";

/**
 * Returns true only in non-production environments unless explicitly overridden
 * via SHOW_DEMO_CREDENTIALS=true.
 */
export function isDemoModeEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  if (env.SHOW_DEMO_CREDENTIALS === "true") {
    return true;
  }
  return env.APP_ENV !== "production" && env.NODE_ENV !== "production";
}

/**
 * Returns seeded demo account descriptors for the login screen ONLY when
 * demoMode is enabled; otherwise returns an empty array so credentials are
 * never leaked in production responses or client bundles.
 */
export function getDemoAccountsForClient(
  env: Record<string, string | undefined> = process.env
): DemoAccountDescriptor[] {
  if (!isDemoModeEnabled(env)) {
    return [];
  }
  return SEEDED_DEFAULT_ACCOUNTS.map((account) => ({ ...account }));
}
