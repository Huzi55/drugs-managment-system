import type { UserRole } from "@/db/schema";

export const PERMISSION_KEYS = [
  "pos.billing",
  "pos.controlled_drug_sale",
  "pos.discount_within_limit",
  "pos.discount_over_limit",
  "pos.void_bill",
  "pos.process_return",
  "inventory.manage_products",
  "inventory.adjust_stock",
  "inventory.change_price_mrp",
  "purchases.manage",
  "reports.profit_cost",
  "system.admin",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export interface PermissionDefinition {
  key: PermissionKey;
  labelEn: string;
  labelUr: string;
  descriptionEn: string;
  requiresOwnerPinForNonOwner: boolean;
  /** Hard DRAP / business rule lock that cannot be enabled for specific roles */
  lockedRoles?: Partial<Record<UserRole, boolean>>;
}

export const PERMISSION_MATRIX_DEFINITIONS: PermissionDefinition[] = [
  {
    key: "pos.billing",
    labelEn: "Standard POS Billing",
    labelUr: "معیاری پوس بلنگ",
    descriptionEn: "Create standard bills during an open shift (System Admin blocked).",
    requiresOwnerPinForNonOwner: false,
    lockedRoles: { admin: false },
  },
  {
    key: "pos.controlled_drug_sale",
    labelEn: "Controlled Drugs Billing (DRAP)",
    labelUr: "کنٹرولڈ ادویات کی فروخت",
    descriptionEn: "Sell schedule/controlled medicines with patient & doctor reference (Cashier blocked).",
    requiresOwnerPinForNonOwner: false,
    lockedRoles: { cashier: false, admin: false },
  },
  {
    key: "pos.discount_within_limit",
    labelEn: "Discount Within Role Limit",
    labelUr: "کردار کی حد کے اندر ڈسکاؤنٹ",
    descriptionEn: "Apply item or bill discounts up to the configured role limit.",
    requiresOwnerPinForNonOwner: false,
  },
  {
    key: "pos.discount_over_limit",
    labelEn: "Over-Limit Discount Override",
    labelUr: "حد سے زائد ڈسکاؤنٹ اوور رائیڈ",
    descriptionEn: "Apply discounts above role limit (requires Owner PIN).",
    requiresOwnerPinForNonOwner: true,
  },
  {
    key: "pos.void_bill",
    labelEn: "Void Completed Bill",
    labelUr: "مکمل بل منسوخ کریں",
    descriptionEn: "Void a bill with audit reason (Pharmacist needs Owner PIN; Cashier blocked).",
    requiresOwnerPinForNonOwner: true,
    lockedRoles: { cashier: false, admin: false },
  },
  {
    key: "pos.process_return",
    labelEn: "Process Sales Return",
    labelUr: "سیلز ریٹرن پروسیس کریں",
    descriptionEn: "Accept returns against original bill within return policy days.",
    requiresOwnerPinForNonOwner: true,
    lockedRoles: { admin: false },
  },
  {
    key: "inventory.manage_products",
    labelEn: "Product Master & Stock View",
    labelUr: "پروڈکٹ ماسٹر اور اسٹاک",
    descriptionEn: "Create/edit products, barcodes, and manage batch stock.",
    requiresOwnerPinForNonOwner: false,
    lockedRoles: { cashier: false, admin: false },
  },
  {
    key: "inventory.adjust_stock",
    labelEn: "Stock Adjustment / Write-off",
    labelUr: "اسٹاک ایڈجسٹمنٹ",
    descriptionEn: "Adjust physical stock or mark damaged/expired items (Owner PIN required).",
    requiresOwnerPinForNonOwner: true,
    lockedRoles: { cashier: false, admin: false },
  },
  {
    key: "inventory.change_price_mrp",
    labelEn: "Change Selling Price / MRP",
    labelUr: "قیمت یا ایم آر پی تبدیل کریں",
    descriptionEn: "Update MRP or selling price and preserve price history (Owner only — Rule 12).",
    requiresOwnerPinForNonOwner: false,
    lockedRoles: { owner: true, pharmacist: false, cashier: false, admin: false },
  },
  {
    key: "purchases.manage",
    labelEn: "Purchases / GRN & Suppliers",
    labelUr: "خریداری اور سپلائرز",
    descriptionEn: "Record supplier invoices, bonus units, and purchase returns.",
    requiresOwnerPinForNonOwner: false,
    lockedRoles: { cashier: false, admin: false },
  },
  {
    key: "reports.profit_cost",
    labelEn: "Profit, Cost & Margin Reports",
    labelUr: "منافع اور لاگت رپورٹس",
    descriptionEn: "View purchase rates, bonus-adjusted costs, and margins (Owner only).",
    requiresOwnerPinForNonOwner: false,
    lockedRoles: { owner: true, pharmacist: false, cashier: false, admin: false },
  },
  {
    key: "system.admin",
    labelEn: "Users, Settings & Audit Log",
    labelUr: "صارفین، سیٹنگز اور آڈٹ لاگ",
    descriptionEn: "Manage staff accounts, role permissions, branch settings, and view immutable audit logs.",
    requiresOwnerPinForNonOwner: false,
    lockedRoles: { owner: true, pharmacist: false, cashier: false },
  },
];

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, Record<PermissionKey, boolean>> = {
  owner: {
    "pos.billing": true,
    "pos.controlled_drug_sale": true,
    "pos.discount_within_limit": true,
    "pos.discount_over_limit": true,
    "pos.void_bill": true,
    "pos.process_return": true,
    "inventory.manage_products": true,
    "inventory.adjust_stock": true,
    "inventory.change_price_mrp": true,
    "purchases.manage": true,
    "reports.profit_cost": true,
    "system.admin": true,
  },
  pharmacist: {
    "pos.billing": true,
    "pos.controlled_drug_sale": true,
    "pos.discount_within_limit": true,
    "pos.discount_over_limit": false, // Needs Owner PIN
    "pos.void_bill": false, // Needs Owner PIN
    "pos.process_return": true,
    "inventory.manage_products": true,
    "inventory.adjust_stock": false, // Needs Owner PIN
    "inventory.change_price_mrp": false, // Owner only
    "purchases.manage": true,
    "reports.profit_cost": false, // Owner only
    "system.admin": false,
  },
  cashier: {
    "pos.billing": true,
    "pos.controlled_drug_sale": false, // Rule 5: Cashier cannot sell controlled drugs
    "pos.discount_within_limit": true,
    "pos.discount_over_limit": false, // Needs Owner PIN
    "pos.void_bill": false, // Blocked
    "pos.process_return": false, // Needs Owner PIN
    "inventory.manage_products": false,
    "inventory.adjust_stock": false,
    "inventory.change_price_mrp": false,
    "purchases.manage": false,
    "reports.profit_cost": false,
    "system.admin": false,
  },
  admin: {
    "pos.billing": false,
    "pos.controlled_drug_sale": false,
    "pos.discount_within_limit": false,
    "pos.discount_over_limit": false,
    "pos.void_bill": false,
    "pos.process_return": false,
    "inventory.manage_products": false,
    "inventory.adjust_stock": false,
    "inventory.change_price_mrp": false,
    "purchases.manage": false,
    "reports.profit_cost": false,
    "system.admin": true,
  },
};

export function isPermissionLocked(role: UserRole, key: PermissionKey): { locked: boolean; enforcedValue?: boolean } {
  const def = PERMISSION_MATRIX_DEFINITIONS.find((item) => item.key === key);
  if (!def?.lockedRoles) return { locked: false };
  if (Object.prototype.hasOwnProperty.call(def.lockedRoles, role)) {
    return { locked: true, enforcedValue: def.lockedRoles[role] };
  }
  return { locked: false };
}

export function hasPermission(
  role: UserRole,
  key: PermissionKey,
  permissionsMap: Record<string, boolean>
): boolean {
  const lock = isPermissionLocked(role, key);
  if (lock.locked) {
    return Boolean(lock.enforcedValue);
  }
  return Boolean(permissionsMap[key]);
}
