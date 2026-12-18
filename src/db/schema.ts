import {
  sqliteTable,
  text,
  integer,
  real,
  AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

export type UserRole = "owner" | "pharmacist" | "cashier" | "admin";

// ============================================================================
// 1. USERS, ROLES & IMMUTABLE AUDIT LOG
// ============================================================================

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").$type<UserRole>().notNull(),
  pharmacistLicenseNo: text("pharmacist_license_no"),
  pinHash: text("pin_hash"),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
});

export const rolePermissions = sqliteTable("role_permissions", {
  id: text("id").primaryKey(),
  role: text("role").$type<UserRole>().notNull(),
  permissionKey: text("permission_key").notNull(),
  allowed: integer("allowed", { mode: "boolean" }).notNull().default(false),
  updatedAt: text("updated_at").notNull(),
});

export const auditLogs = sqliteTable("audit_logs", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  username: text("username").notNull(),
  role: text("role").$type<UserRole>().notNull(),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  oldValue: text("old_value"),
  newValue: text("new_value"),
  overrideByUserId: text("override_by_user_id"),
  overrideByName: text("override_by_name"),
  reason: text("reason"),
  createdAt: text("created_at").notNull(),
});

// ============================================================================
// 2. SYSTEM SETTINGS (P0 + P2 MODULE HOOKS)
// ============================================================================

export const settings = sqliteTable("settings", {
  id: text("id").primaryKey(),
  shopName: text("shop_name").notNull(),
  address: text("address").notNull(),
  phone: text("phone").notNull(),
  drugSaleLicenseNo: text("drug_sale_license_no").notNull(),
  ntn: text("ntn"),
  currency: text("currency").notNull().default("PKR"),
  primaryExpiryAlertDays: integer("primary_expiry_alert_days").notNull().default(90),
  followupExpiryAlertDays: integer("followup_expiry_alert_days").notNull().default(30),
  returnPolicyDays: integer("return_policy_days").notNull().default(7),
  maxCashierDiscountPct: real("max_cashier_discount_pct").notNull().default(5),
  maxPharmacistDiscountPct: real("max_pharmacist_discount_pct").notNull().default(10),
  loosePriceRounding: text("loose_price_rounding")
    .$type<"exact" | "nearest_1" | "ceil_1" | "nearest_5">()
    .notNull()
    .default("nearest_1"),
  receiptSize: text("receipt_size").$type<"58mm" | "80mm">().notNull().default("80mm"),
  defaultLanguage: text("default_language").$type<"en" | "ur">().notNull().default("en"),
  moduleFbrEnabled: integer("module_fbr_enabled", { mode: "boolean" }).notNull().default(false),
  modulePrescriptionEnabled: integer("module_prescription_enabled", { mode: "boolean" })
    .notNull()
    .default(false),
  moduleCreditEnabled: integer("module_credit_enabled", { mode: "boolean" }).notNull().default(false),
  reorderSalesPeriodDays: integer("reorder_sales_period_days").notNull().default(30),
  reorderTargetStockDays: integer("reorder_target_stock_days").notNull().default(15),
  deadStockDays: integer("dead_stock_days").notNull().default(60),
  whatsappEnabled: integer("whatsapp_enabled", { mode: "boolean" }).notNull().default(false),
  whatsappOwnerNumber: text("whatsapp_owner_number"),
  whatsappReportTime: text("whatsapp_report_time").notNull().default("23:00"),
  loyaltyPointsPer100Pkr: integer("loyalty_points_per_100_pkr").notNull().default(1),
  printerMode: text("printer_mode")
    .$type<"browser" | "escpos_network" | "escpos_windows_share" | "electron_ipc">()
    .notNull()
    .default("browser"),
  printerHost: text("printer_host"),
  printerPort: integer("printer_port").notNull().default(9100),
  autoOpenCashDrawer: integer("auto_open_cash_drawer", { mode: "boolean" }).notNull().default(true),
  fbrPosId: text("fbr_pos_id"),
  fbrGstRatePct: real("fbr_gst_rate_pct").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
});

// ============================================================================
// 3. PRODUCTS, BARCODES, PRICE HISTORY & BATCHES
// ============================================================================

export const products = sqliteTable("products", {
  id: text("id").primaryKey(),
  brandName: text("brand_name").notNull(),
  genericFormula: text("generic_formula").notNull(),
  strength: text("strength").notNull(),
  dosageForm: text("dosage_form").notNull(),
  manufacturer: text("manufacturer").notNull(),
  category: text("category").notNull(),
  baseUnit: text("base_unit").notNull().default("tablet"),
  stripSize: integer("strip_size").notNull().default(10),
  boxSize: integer("box_size").notNull().default(100),
  mrp: real("mrp").notNull().default(0),
  stripPrice: real("strip_price").notNull().default(0),
  boxPrice: real("box_price").notNull().default(0),
  looseAllowed: integer("loose_allowed", { mode: "boolean" }).notNull().default(true),
  isControlled: integer("is_controlled", { mode: "boolean" }).notNull().default(false),
  drapSchedule: text("drap_schedule"),
  rxRequired: integer("rx_required", { mode: "boolean" }).notNull().default(false),
  reorderLevel: integer("reorder_level").notNull().default(20),
  reorderQty: integer("reorder_qty").notNull().default(100),
  rackLocation: text("rack_location"), // P1 hook
  searchAliases: text("search_aliases"),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
});

export const productBarcodes = sqliteTable("product_barcodes", {
  id: text("id").primaryKey(),
  productId: text("product_id")
    .notNull()
    .references(() => products.id),
  barcode: text("barcode").notNull().unique(),
  isPrimary: integer("is_primary", { mode: "boolean" }).notNull().default(false),
});

export const priceHistory = sqliteTable("price_history", {
  id: text("id").primaryKey(),
  productId: text("product_id")
    .notNull()
    .references(() => products.id),
  oldMrp: real("old_mrp").notNull(),
  newMrp: real("new_mrp").notNull(),
  oldSellingPrice: real("old_selling_price").notNull(),
  newSellingPrice: real("new_selling_price").notNull(),
  changedByUserId: text("changed_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
});

export const suppliers = sqliteTable("suppliers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  address: text("address"),
  creditDays: integer("credit_days").notNull().default(15),
  expiryReturnDays: integer("expiry_return_days").notNull().default(30),
  openingBalance: real("opening_balance").notNull().default(0),
  currentBalance: real("current_balance").notNull().default(0),
  createdAt: text("created_at").notNull(),
});

export type ExpiryPlanAction = "return_to_supplier" | "discount_sale" | "counter_front";

export const batches = sqliteTable("batches", {
  id: text("id").primaryKey(),
  productId: text("product_id")
    .notNull()
    .references(() => products.id),
  batchNo: text("batch_no").notNull(),
  expiryDate: text("expiry_date").notNull(),
  purchaseRate: real("purchase_rate").notNull(),
  bonusAdjustedCost: real("bonus_adjusted_cost").notNull(),
  mrp: real("mrp").notNull(),
  qtySmallestUnit: integer("qty_smallest_unit").notNull().default(0),
  nonSellableQty: integer("non_sellable_qty").notNull().default(0),
  supplierId: text("supplier_id").references(() => suppliers.id),
  expiryPlanAction: text("expiry_plan_action").$type<ExpiryPlanAction>(),
  expiryPlanUpdatedAt: text("expiry_plan_updated_at"),
  createdAt: text("created_at").notNull(),
});

// ============================================================================
// 4. PURCHASES & SUPPLIER LEDGER
// ============================================================================

export const purchases = sqliteTable("purchases", {
  id: text("id").primaryKey(),
  grnNo: text("grn_no").notNull().unique(),
  supplierId: text("supplier_id")
    .notNull()
    .references(() => suppliers.id),
  invoiceNo: text("invoice_no").notNull(),
  invoiceDate: text("invoice_date").notNull(),
  dueDate: text("due_date").notNull(),
  subtotal: real("subtotal").notNull(),
  tradeDiscount: real("trade_discount").notNull().default(0),
  salesTax: real("sales_tax").notNull().default(0),
  advanceTax: real("advance_tax").notNull().default(0),
  netTotal: real("net_total").notNull(),
  paidAmount: real("paid_amount").notNull().default(0),
  paymentStatus: text("payment_status")
    .$type<"unpaid" | "partial" | "paid">()
    .notNull()
    .default("unpaid"),
  status: text("status")
    .$type<"received" | "partial_return" | "returned">()
    .notNull()
    .default("received"),
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
});

export const purchaseItems = sqliteTable("purchase_items", {
  id: text("id").primaryKey(),
  purchaseId: text("purchase_id")
    .notNull()
    .references(() => purchases.id),
  productId: text("product_id")
    .notNull()
    .references(() => products.id),
  batchNo: text("batch_no").notNull(),
  expiryDate: text("expiry_date").notNull(),
  unitLevel: text("unit_level").$type<"box" | "strip" | "tablet">().notNull().default("box"),
  paidQty: integer("paid_qty").notNull(),
  bonusQty: integer("bonus_qty").notNull().default(0),
  paidQtySmallest: integer("paid_qty_smallest").notNull().default(0),
  bonusQtySmallest: integer("bonus_qty_smallest").notNull().default(0),
  rate: real("rate").notNull(),
  tradeDiscountPct: real("trade_discount_pct").notNull().default(0),
  bonusAdjustedCost: real("bonus_adjusted_cost").notNull(),
  mrp: real("mrp").notNull(),
  mrpChangedFlag: integer("mrp_changed_flag", { mode: "boolean" }).notNull().default(false),
});

export const purchaseReturns = sqliteTable("purchase_returns", {
  id: text("id").primaryKey(),
  supplierId: text("supplier_id")
    .notNull()
    .references(() => suppliers.id),
  purchaseId: text("purchase_id").references(() => purchases.id),
  batchId: text("batch_id")
    .notNull()
    .references(() => batches.id),
  productId: text("product_id")
    .notNull()
    .references(() => products.id),
  reason: text("reason").$type<"expiry" | "damage" | "wrong_item">().notNull(),
  returnSource: text("return_source").$type<"sellable" | "non_sellable">().notNull(),
  qtySmallestUnit: integer("qty_smallest_unit").notNull(),
  creditAmount: real("credit_amount").notNull(),
  notes: text("notes"),
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
});

export const supplierLedger = sqliteTable("supplier_ledger", {
  id: text("id").primaryKey(),
  supplierId: text("supplier_id")
    .notNull()
    .references(() => suppliers.id),
  entryDate: text("entry_date").notNull(),
  entryType: text("entry_type").$type<"purchase" | "payment" | "purchase_return" | "expiry_claim_credit" | "opening">().notNull(),
  refId: text("ref_id"),
  referenceNo: text("reference_no"),
  debit: real("debit").notNull().default(0),
  credit: real("credit").notNull().default(0),
  paymentMethod: text("payment_method"),
  notes: text("notes"),
  createdAt: text("created_at").notNull(),
});

// ============================================================================
// 5. SHIFTS, POS SALES, PAYMENTS, RETURNS & DRAP REGISTER
// ============================================================================

export const shifts = sqliteTable("shifts", {
  id: text("id").primaryKey(),
  openedByUserId: text("opened_by_user_id")
    .notNull()
    .references(() => users.id),
  openedAt: text("opened_at").notNull(),
  openingCash: real("opening_cash").notNull().default(0),
  closedByUserId: text("closed_by_user_id").references(() => users.id),
  closedAt: text("closed_at"),
  expectedCash: real("expected_cash"),
  countedCash: real("counted_cash"),
  cashDifference: real("cash_difference"),
  status: text("status").$type<"open" | "closed">().notNull().default("open"),
});

export const cashMovements = sqliteTable("cash_movements", {
  id: text("id").primaryKey(),
  shiftId: text("shift_id")
    .notNull()
    .references(() => shifts.id),
  type: text("type").$type<"in" | "out">().notNull(),
  amount: real("amount").notNull(),
  reason: text("reason").notNull(),
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
});

export const customers = sqliteTable("customers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  creditLimit: real("credit_limit").notNull().default(0), // P2 hook
  creditBalance: real("credit_balance").notNull().default(0), // P2 hook
  loyaltyPoints: integer("loyalty_points").notNull().default(0),
  regularMedsNotes: text("regular_meds_notes"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at"),
});

export const sales = sqliteTable("sales", {
  id: text("id").primaryKey(),
  billNo: text("bill_no").notNull().unique(),
  shiftId: text("shift_id")
    .notNull()
    .references(() => shifts.id),
  cashierId: text("cashier_id")
    .notNull()
    .references(() => users.id),
  subtotal: real("subtotal").notNull(),
  itemDiscountTotal: real("item_discount_total").notNull().default(0),
  billDiscountTotal: real("bill_discount_total").notNull().default(0),
  discountTotal: real("discount_total").notNull().default(0),
  netTotal: real("net_total").notNull(),
  status: text("status").$type<"completed" | "voided">().notNull().default("completed"),
  voidReason: text("void_reason"),
  voidedBy: text("voided_by").references(() => users.id),
  voidApprovedBy: text("void_approved_by").references(() => users.id),
  patientName: text("patient_name"),
  patientCnicOrPhone: text("patient_cnic_or_phone"),
  doctorName: text("doctor_name"),
  prescriptionRef: text("prescription_ref"),
  customerId: text("customer_id").references(() => customers.id), // P1/P2 hook
  fbrInvoiceNo: text("fbr_invoice_no"), // P2 hook
  fbrQr: text("fbr_qr"), // P2 hook
  gstAmount: real("gst_amount").notNull().default(0), // P2 hook
  isCredit: integer("is_credit", { mode: "boolean" }).notNull().default(false), // P2 hook
  prescriptionImageUrl: text("prescription_image_url"), // P2 hook
  createdAt: text("created_at").notNull(),
});

export const saleItems = sqliteTable("sale_items", {
  id: text("id").primaryKey(),
  saleId: text("sale_id")
    .notNull()
    .references(() => sales.id),
  productId: text("product_id")
    .notNull()
    .references(() => products.id),
  batchId: text("batch_id")
    .notNull()
    .references(() => batches.id),
  unitLevel: text("unit_level").$type<"box" | "strip" | "tablet">().notNull(),
  qtySold: real("qty_sold").notNull(),
  qtySmallestUnit: integer("qty_smallest_unit").notNull(),
  unitPrice: real("unit_price").notNull(),
  itemDiscount: real("item_discount").notNull().default(0),
  costSnapshot: real("cost_snapshot").notNull(),
  returnedSmallestQty: integer("returned_smallest_qty").notNull().default(0),
});

export type PaymentMethod = "cash" | "card" | "jazzcash" | "easypaisa" | "bank_raast";

export const payments = sqliteTable("payments", {
  id: text("id").primaryKey(),
  saleId: text("sale_id")
    .notNull()
    .references(() => sales.id),
  method: text("method").$type<PaymentMethod>().notNull(),
  amount: real("amount").notNull(),
  tenderedAmount: real("tendered_amount").notNull().default(0),
  changeAmount: real("change_amount").notNull().default(0),
});

export const saleReturns = sqliteTable("sale_returns", {
  id: text("id").primaryKey(),
  originalSaleId: text("original_sale_id")
    .notNull()
    .references(() => sales.id),
  shiftId: text("shift_id").references(() => shifts.id),
  refundMethod: text("refund_method").$type<"cash" | "exchange">().notNull(),
  refundAmount: real("refund_amount").notNull(),
  approvedByUserId: text("approved_by_user_id")
    .notNull()
    .references(() => users.id),
  reason: text("reason").notNull(),
  createdAt: text("created_at").notNull(),
});

export const saleReturnItems = sqliteTable("sale_return_items", {
  id: text("id").primaryKey(),
  saleReturnId: text("sale_return_id")
    .notNull()
    .references(() => saleReturns.id),
  saleItemId: text("sale_item_id")
    .notNull()
    .references(() => saleItems.id),
  productId: text("product_id")
    .notNull()
    .references(() => products.id),
  batchId: text("batch_id")
    .notNull()
    .references(() => batches.id),
  qtyReturnedSmallest: integer("qty_returned_smallest").notNull(),
  condition: text("condition").$type<"sellable" | "non_sellable">().notNull(),
  refundAmount: real("refund_amount").notNull(),
});

export const controlledDrugRegister = sqliteTable("controlled_drug_register", {
  id: text("id").primaryKey(),
  entryDate: text("entry_date").notNull(),
  entryType: text("entry_type").$type<"sale" | "purchase" | "correction" | "opening">().notNull(),
  refNo: text("ref_no").notNull(),
  productId: text("product_id")
    .notNull()
    .references(() => products.id),
  batchNo: text("batch_no").notNull(),
  patientName: text("patient_name"),
  patientCnicOrPhone: text("patient_cnic_or_phone"),
  doctorName: text("doctor_name"),
  prescriptionRef: text("prescription_ref"),
  pharmacistLicenseNo: text("pharmacist_license_no"),
  openingQty: integer("opening_qty").notNull(),
  inQty: integer("in_qty").notNull().default(0),
  outQty: integer("out_qty").notNull().default(0),
  closingQty: integer("closing_qty").notNull(),
  parentEntryId: text("parent_entry_id").references((): AnySQLiteColumn => controlledDrugRegister.id),
  correctionReason: text("correction_reason"),
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
});

export const backups = sqliteTable("backups", {
  id: text("id").primaryKey(),
  backupType: text("backup_type").$type<"local" | "cloud">().notNull(),
  fileName: text("file_name").notNull(),
  sizeBytes: integer("size_bytes").notNull().default(0),
  checksum: text("checksum").notNull(),
  encrypted: integer("encrypted", { mode: "boolean" }).notNull().default(true),
  status: text("status").$type<"success" | "failed">().notNull().default("success"),
  errorMessage: text("error_message"),
  createdBy: text("created_by").references(() => users.id),
  createdAt: text("created_at").notNull(),
});

// ============================================================================
// 6. PHASE 2 (STEP 6): STOCKTAKES, EXPIRY RETURN CLAIMS & PURCHASE ORDERS
// ============================================================================

export const stocktakes = sqliteTable("stocktakes", {
  id: text("id").primaryKey(),
  sessionNo: text("session_no").notNull().unique(),
  status: text("status")
    .$type<"draft" | "pending_approval" | "approved">()
    .notNull()
    .default("draft"),
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id),
  approvedBy: text("approved_by").references(() => users.id),
  overrideByUserId: text("override_by_user_id").references(() => users.id),
  notes: text("notes"),
  createdAt: text("created_at").notNull(),
  approvedAt: text("approved_at"),
});

export const stocktakeItems = sqliteTable("stocktake_items", {
  id: text("id").primaryKey(),
  stocktakeId: text("stocktake_id")
    .notNull()
    .references(() => stocktakes.id),
  batchId: text("batch_id")
    .notNull()
    .references(() => batches.id),
  productId: text("product_id")
    .notNull()
    .references(() => products.id),
  systemQty: integer("system_qty").notNull(),
  countedQty: integer("counted_qty").notNull(),
  varianceQty: integer("variance_qty").notNull(),
  reason: text("reason"),
});

export const expiryReturnClaims = sqliteTable("expiry_return_claims", {
  id: text("id").primaryKey(),
  supplierId: text("supplier_id")
    .notNull()
    .references(() => suppliers.id),
  productId: text("product_id")
    .notNull()
    .references(() => products.id),
  batchId: text("batch_id")
    .notNull()
    .references(() => batches.id),
  batchNo: text("batch_no").notNull(),
  qtyReturned: integer("qty_returned").notNull(),
  costValue: real("cost_value").notNull(),
  sentDate: text("sent_date").notNull(),
  status: text("status")
    .$type<"pending_credit" | "credit_received" | "rejected">()
    .notNull()
    .default("pending_credit"),
  creditNoteNo: text("credit_note_no"),
  creditAmountReceived: real("credit_amount_received").notNull().default(0),
  purchaseReturnId: text("purchase_return_id"),
  ledgerCredited: integer("ledger_credited", { mode: "boolean" }).notNull().default(false),
  notes: text("notes"),
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const purchaseOrders = sqliteTable("purchase_orders", {
  id: text("id").primaryKey(),
  poNo: text("po_no").notNull().unique(),
  supplierId: text("supplier_id")
    .notNull()
    .references(() => suppliers.id),
  status: text("status")
    .$type<"draft" | "sent" | "received" | "cancelled">()
    .notNull()
    .default("draft"),
  generatedFromSmartReorder: integer("generated_from_smart_reorder", { mode: "boolean" })
    .notNull()
    .default(false),
  expectedTotal: real("expected_total").notNull().default(0),
  notes: text("notes"),
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
  sentAt: text("sent_at"),
  receivedGrnId: text("received_grn_id"),
});

export const purchaseOrderItems = sqliteTable("purchase_order_items", {
  id: text("id").primaryKey(),
  purchaseOrderId: text("purchase_order_id")
    .notNull()
    .references(() => purchaseOrders.id),
  productId: text("product_id")
    .notNull()
    .references(() => products.id),
  orderedQtyPacks: integer("ordered_qty_packs").notNull(),
  unitLevel: text("unit_level").$type<"box" | "strip" | "tablet">().notNull().default("box"),
  orderedQtySmallest: integer("ordered_qty_smallest").notNull().default(0),
  estimatedRate: real("estimated_rate").notNull().default(0),
  avgDailySaleSnapshot: real("avg_daily_sale_snapshot").notNull().default(0),
});

// ============================================================================
// 7. PHASE 2 (PART 2): HELD BILLS & WHATSAPP DAILY REPORT LOGS
// ============================================================================

export const heldBills = sqliteTable("held_bills", {
  id: text("id").primaryKey(),
  holdNo: text("hold_no").notNull().unique(),
  label: text("label").notNull(),
  customerId: text("customer_id").references(() => customers.id),
  cartJson: text("cart_json").notNull(),
  billDiscount: real("bill_discount").notNull().default(0),
  patientName: text("patient_name"),
  patientCnicOrPhone: text("patient_cnic_or_phone"),
  doctorName: text("doctor_name"),
  prescriptionRef: text("prescription_ref"),
  heldByUserId: text("held_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
});

export const whatsappReportLogs = sqliteTable("whatsapp_report_logs", {
  id: text("id").primaryKey(),
  reportDate: text("report_date").notNull(),
  recipientNumber: text("recipient_number").notNull(),
  status: text("status")
    .$type<"pending" | "sent" | "failed">()
    .notNull()
    .default("pending"),
  payloadSummary: text("payload_summary").notNull(),
  providerMessageId: text("provider_message_id"),
  errorMessage: text("error_message"),
  attempts: integer("attempts").notNull().default(1),
  createdAt: text("created_at").notNull(),
  sentAt: text("sent_at"),
});

export const customerCreditLedger = sqliteTable("customer_credit_ledger", {
  id: text("id").primaryKey(),
  customerId: text("customer_id")
    .notNull()
    .references(() => customers.id),
  entryDate: text("entry_date").notNull(),
  entryType: text("entry_type")
    .$type<"credit_sale" | "payment" | "adjustment">()
    .notNull(),
  refId: text("ref_id"),
  debit: real("debit").notNull().default(0),
  credit: real("credit").notNull().default(0),
  paymentMethod: text("payment_method"),
  shiftId: text("shift_id").references(() => shifts.id),
  notes: text("notes"),
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
});

// ============================================================================
// INFERRED TYPES FOR ADAPTERS & SERVICES
// ============================================================================

export type UserRecord = typeof users.$inferSelect;
export type RolePermissionRecord = typeof rolePermissions.$inferSelect;
export type AuditLogRecord = typeof auditLogs.$inferSelect;
export type SettingsRecord = typeof settings.$inferSelect;
export type ProductRecord = typeof products.$inferSelect;
export type ProductBarcodeRecord = typeof productBarcodes.$inferSelect;
export type PriceHistoryRecord = typeof priceHistory.$inferSelect;
export type SupplierRecord = typeof suppliers.$inferSelect;
export type BatchRecord = typeof batches.$inferSelect;
export type PurchaseRecord = typeof purchases.$inferSelect;
export type PurchaseItemRecord = typeof purchaseItems.$inferSelect;
export type PurchaseReturnRecord = typeof purchaseReturns.$inferSelect;
export type SupplierLedgerRecord = typeof supplierLedger.$inferSelect;
export type ShiftRecord = typeof shifts.$inferSelect;
export type CashMovementRecord = typeof cashMovements.$inferSelect;
export type CustomerRecord = typeof customers.$inferSelect;
export type SaleRecord = typeof sales.$inferSelect;
export type SaleItemRecord = typeof saleItems.$inferSelect;
export type PaymentRecord = typeof payments.$inferSelect;
export type SaleReturnRecord = typeof saleReturns.$inferSelect;
export type SaleReturnItemRecord = typeof saleReturnItems.$inferSelect;
export type ControlledDrugRegisterRecord = typeof controlledDrugRegister.$inferSelect;
export type BackupRecord = typeof backups.$inferSelect;
export type StocktakeRecord = typeof stocktakes.$inferSelect;
export type StocktakeItemRecord = typeof stocktakeItems.$inferSelect;
export type ExpiryReturnClaimRecord = typeof expiryReturnClaims.$inferSelect;
export type PurchaseOrderRecord = typeof purchaseOrders.$inferSelect;
export type PurchaseOrderItemRecord = typeof purchaseOrderItems.$inferSelect;
export type HeldBillRecord = typeof heldBills.$inferSelect;
export type WhatsappReportLogRecord = typeof whatsappReportLogs.$inferSelect;
export type CustomerCreditLedgerRecord = typeof customerCreditLedger.$inferSelect;
