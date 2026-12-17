export type AppLanguage = "en" | "ur";

export function getDirection(lang: AppLanguage): "ltr" | "rtl" {
  return lang === "ur" ? "rtl" : "ltr";
}

export interface TranslationDictionary {
  appTitle: string;
  appSubtitle: string;
  nav: {
    overview: string;
    users: string;
    settings: string;
    auditLog: string;
    upcomingGroup: string;
    products: string;
    inventory: string;
    suppliers: string;
    purchases: string;
    pos: string;
    controlled: string;
    shifts: string;
    reports: string;
    plannedLabel: string;
  };
  header: {
    signOut: string;
    testOwnerPin: string;
    sessionExpiresIn: string;
    languageToggle: string;
  };
  roles: {
    owner: string;
    pharmacist: string;
    cashier: string;
    admin: string;
  };
  auth: {
    heading: string;
    subheading: string;
    username: string;
    password: string;
    signIn: string;
    signingIn: string;
    invalidCredentials: string;
    accountInactive: string;
    sessionExpired: string;
    demoAccountsTitle: string;
    demoAccountsHint: string;
    fillCredentials: string;
    roleCol: string;
    usernameCol: string;
    passwordCol: string;
    actionCol: string;
  };
  overview: {
    title: string;
    subtitle: string;
    pharmacyProfile: string;
    complianceRules: string;
    yourPermissions: string;
    licenseNo: string;
    currency: string;
    expiryWindows: string;
    returnWindow: string;
    discountCaps: string;
    receiptFormat: string;
    p2Hooks: string;
    enabled: string;
    disabled: string;
    daysUnit: string;
    allowed: string;
    restricted: string;
    pinOverrideRequired: string;
    testPinModalTitle: string;
    testPinModalDesc: string;
    openPinTest: string;
  };
  users: {
    title: string;
    subtitle: string;
    createUser: string;
    updateOwnerPin: string;
    name: string;
    username: string;
    password: string;
    role: string;
    licenseNo: string;
    status: string;
    active: string;
    inactive: string;
    actions: string;
    activate: string;
    deactivate: string;
    saveUser: string;
    cancel: string;
    newOwnerPin: string;
    confirmPin: string;
    savePin: string;
    pinSaved: string;
    permissionsTitle: string;
    permissionsSubtitle: string;
    complianceLocked: string;
    accessDeniedTitle: string;
    accessDeniedDesc: string;
  };
  settings: {
    title: string;
    subtitle: string;
    saveSettings: string;
    saving: string;
    savedMessage: string;
    sectionIdentity: string;
    sectionCompliance: string;
    sectionHardware: string;
    sectionP2Modules: string;
    shopName: string;
    address: string;
    phone: string;
    drugSaleLicenseNo: string;
    ntn: string;
    currency: string;
    primaryExpiryAlertDays: string;
    followupExpiryAlertDays: string;
    returnPolicyDays: string;
    maxCashierDiscountPct: string;
    maxPharmacistDiscountPct: string;
    loosePriceRounding: string;
    receiptSize: string;
    defaultLanguage: string;
    moduleFbr: string;
    modulePrescription: string;
    moduleCredit: string;
    roundingExact: string;
    roundingNearest1: string;
    roundingCeil1: string;
    roundingNearest5: string;
  };
  audit: {
    title: string;
    subtitle: string;
    immutableNotice: string;
    searchPlaceholder: string;
    allRoles: string;
    allActions: string;
    timestamp: string;
    actor: string;
    action: string;
    entity: string;
    changeDiff: string;
    overrideBy: string;
    reason: string;
    noEntries: string;
    refresh: string;
  };
  pinModal: {
    title: string;
    subtitle: string;
    actionLabel: string;
    pinLabel: string;
    reasonLabel: string;
    reasonPlaceholder: string;
    verifyButton: string;
    verifying: string;
    cancel: string;
    invalidPin: string;
    reasonRequired: string;
  };
  upcoming: {
    title: string;
    description: string;
    schemaReady: string;
  };
  overviewCounts: {
    activeSkus: string;
    lowStock: string;
    nearExpiry15: string;
    urgentExpiry7: string;
    expiredBlocked: string;
    supplierPayable: string;
    viewInventory: string;
  };
  products: {
    title: string;
    subtitle: string;
    addProduct: string;
    bulkImport: string;
    searchPlaceholder: string;
    allCategories: string;
    controlledFilter: string;
    rxFilter: string;
    lowStockFilter: string;
    brandCol: string;
    categoryCol: string;
    unitsCol: string;
    pricingCol: string;
    stockCol: string;
    flagsCol: string;
    actionsCol: string;
    substitutesBtn: string;
    editBtn: string;
    priceHistoryBtn: string;
    ownerOnlyPriceLock: string;
    noProducts: string;
    substitutesTitle: string;
    noSubstitutes: string;
    priceHistoryTitle: string;
    noPriceHistory: string;
    importTitle: string;
    downloadXlsx: string;
    downloadCsv: string;
    uploadLabel: string;
    validateFile: string;
    confirmImport: string;
    downloadErrorCsv: string;
  };
  inventory: {
    title: string;
    subtitle: string;
    tabAllBatches: string;
    tabExpiryAlerts: string;
    tabLowStock: string;
    tabExpiryPlan: string;
    addOpeningBatch: string;
    adjustStock: string;
    exportXlsx: string;
    printPlan: string;
    costAtRisk: string;
    statusExpired: string;
    statusUrgent7d: string;
    statusNear15d: string;
    statusHealthy: string;
    actionReturnSupplier: string;
    actionDiscountSale: string;
    actionCounterFront: string;
    adjustModalTitle: string;
    pharmacistPinNotice: string;
    cashierBlockedNotice: string;
  };
  suppliers: {
    title: string;
    subtitle: string;
    tabDirectory: string;
    tabReminders: string;
    tabLedger: string;
    addSupplier: string;
    editSupplier: string;
    recordPayment: string;
    name: string;
    phone: string;
    address: string;
    creditDays: string;
    expiryReturnDays: string;
    openingBalance: string;
    currentBalance: string;
    overdueLabel: string;
    dueTodayLabel: string;
    dueSoonLabel: string;
    noReminders: string;
    noSuppliers: string;
    noLedger: string;
    accessBlockedNotice: string;
    paymentMethodCash: string;
    paymentMethodBank: string;
    paymentMethodCheque: string;
  };
  purchases: {
    title: string;
    subtitle: string;
    tabNewGrn: string;
    tabHistory: string;
    tabReturns: string;
    postGrn: string;
    addLine: string;
    recordReturn: string;
    supplier: string;
    invoiceNo: string;
    invoiceDate: string;
    dueDate: string;
    salesTax: string;
    advanceTax: string;
    paidQty: string;
    bonusQty: string;
    unitLevel: string;
    rate: string;
    tradeDiscPct: string;
    bonusCost: string;
    mrpChangedWarning: string;
    syncMrpOwner: string;
    syncMrpPin: string;
    controlledGrnNotice: string;
    immutableNotice: string;
    noPurchases: string;
    noReturns: string;
    accessBlockedNotice: string;
  };
}

export const translations: Record<AppLanguage, TranslationDictionary> = {
  en: {
    appTitle: "MedCore Pharmacy",
    appSubtitle: "Single-Branch Retail & DRAP Compliance",
    nav: {
      overview: "System Overview",
      users: "Users & Permissions",
      settings: "System Settings",
      auditLog: "Audit Log",
      upcomingGroup: "Planned Modules",
      products: "Product Master",
      inventory: "Inventory & Expiry",
      suppliers: "Suppliers & Ledger",
      purchases: "Purchases / GRN",
      pos: "POS / Billing",
      controlled: "Controlled Register",
      shifts: "Shifts & Cash",
      reports: "Reports",
      plannedLabel: "Upcoming",
    },
    header: {
      signOut: "Sign Out",
      testOwnerPin: "Owner PIN Check",
      sessionExpiresIn: "Session",
      languageToggle: "اردو",
    },
    roles: {
      owner: "Owner",
      pharmacist: "Pharmacist",
      cashier: "Cashier",
      admin: "System Admin",
    },
    auth: {
      heading: "Pharmacy Counter Sign In",
      subheading: "Authenticate with your branch credentials to open the workspace.",
      username: "Username",
      password: "Password",
      signIn: "Sign In",
      signingIn: "Verifying...",
      invalidCredentials: "Invalid username or password.",
      accountInactive: "This account is deactivated. Contact the Owner or System Admin.",
      sessionExpired: "Your session expired. Please sign in again.",
      demoAccountsTitle: "Seeded Testing Accounts (All 4 Roles)",
      demoAccountsHint: "Click Fill to test role boundaries, Owner PIN overrides, and permissions.",
      fillCredentials: "Fill",
      roleCol: "Role",
      usernameCol: "Username",
      passwordCol: "Password",
      actionCol: "Use",
    },
    overview: {
      title: "Branch Readiness & Compliance Overview",
      subtitle: "Active configuration, DRAP rules baseline, and permission boundaries for your signed-in role.",
      pharmacyProfile: "Pharmacy Profile",
      complianceRules: "Compliance & Alert Thresholds",
      yourPermissions: "Role Permission Matrix (Active Role)",
      licenseNo: "Drug Sale License",
      currency: "Base Currency",
      expiryWindows: "Expiry Alerts",
      returnWindow: "Return Policy",
      discountCaps: "Discount Limits",
      receiptFormat: "Thermal Receipt",
      p2Hooks: "P2 Schema Hooks",
      enabled: "Enabled",
      disabled: "Disabled",
      daysUnit: "days",
      allowed: "Allowed",
      restricted: "Blocked",
      pinOverrideRequired: "Owner PIN Required",
      testPinModalTitle: "Owner PIN Override Verification",
      testPinModalDesc: "Verify the Owner PIN modal and immutable audit logging before building billing/discount flows.",
      openPinTest: "Verify Owner PIN",
    },
    users: {
      title: "Users & Granular Role Permissions",
      subtitle: "Manage counter staff accounts, pharmacist licenses, Owner override PIN, and the 12-action matrix.",
      createUser: "Add Staff User",
      updateOwnerPin: "Set Owner PIN",
      name: "Full Name",
      username: "Username",
      password: "Password",
      role: "Role",
      licenseNo: "Pharmacist License No.",
      status: "Status",
      active: "Active",
      inactive: "Inactive",
      actions: "Actions",
      activate: "Activate",
      deactivate: "Deactivate",
      saveUser: "Create User",
      cancel: "Cancel",
      newOwnerPin: "New Owner PIN (4–8 digits)",
      confirmPin: "Confirm PIN",
      savePin: "Update PIN",
      pinSaved: "Owner PIN updated and logged.",
      permissionsTitle: "12-Action Role Permission Matrix",
      permissionsSubtitle: "Hard DRAP & business rules remain locked (Owner-only price/MRP changes; Cashier blocked from controlled drugs).",
      complianceLocked: "DRAP Locked",
      accessDeniedTitle: "Restricted Area",
      accessDeniedDesc: "Only the Owner or System Admin can manage users, permissions, and system configuration.",
    },
    settings: {
      title: "System Settings & Compliance Rules",
      subtitle: "Configure pharmacy identity, DRAP expiry windows, discount caps, thermal printing, and P2 module hooks.",
      saveSettings: "Save Settings",
      saving: "Saving...",
      savedMessage: "Settings saved and recorded in the audit log.",
      sectionIdentity: "Pharmacy Identity & Licensing",
      sectionCompliance: "DRAP Compliance, Alerts & Pricing",
      sectionHardware: "Receipt Hardware & Bilingual Defaults",
      sectionP2Modules: "Phase 2/3 Optional Module Hooks (Schema Ready)",
      shopName: "Pharmacy Name",
      address: "Branch Address",
      phone: "Phone Number",
      drugSaleLicenseNo: "Drug Sale License No.",
      ntn: "NTN (Optional)",
      currency: "Currency",
      primaryExpiryAlertDays: "Primary Expiry Alert (Days)",
      followupExpiryAlertDays: "Follow-up Expiry Alert (Days)",
      returnPolicyDays: "Return Policy Window (Days)",
      maxCashierDiscountPct: "Max Cashier Discount (%)",
      maxPharmacistDiscountPct: "Max Pharmacist Discount (%)",
      loosePriceRounding: "Loose Unit Price Rounding",
      receiptSize: "Thermal Printer Paper Size",
      defaultLanguage: "Default Interface Language",
      moduleFbr: "FBR POS / GST Integration Hook",
      modulePrescription: "Prescription Image Attachment Hook",
      moduleCredit: "Customer Credit (Udhaar) Ledger Hook",
      roundingExact: "Exact (2 decimals)",
      roundingNearest1: "Nearest PKR 1",
      roundingCeil1: "Round Up PKR 1",
      roundingNearest5: "Nearest PKR 5",
    },
    audit: {
      title: "Immutable Audit Log",
      subtitle: "Append-only record of authentication events, settings changes, permission updates, and Owner PIN overrides.",
      immutableNotice: "Immutable Compliance Record — Edit and delete operations are permanently disabled.",
      searchPlaceholder: "Search actor, entity, reason, or values...",
      allRoles: "All Roles",
      allActions: "All Actions",
      timestamp: "Timestamp",
      actor: "User & Role",
      action: "Action",
      entity: "Entity",
      changeDiff: "Old Value → New Value",
      overrideBy: "Override Approver",
      reason: "Reason",
      noEntries: "No matching audit entries found.",
      refresh: "Refresh",
    },
    pinModal: {
      title: "Owner PIN Authorization Required",
      subtitle: "Enter the Owner's override PIN and a clear reason. Every override is permanently recorded in the audit log.",
      actionLabel: "Protected Action",
      pinLabel: "Owner PIN",
      reasonLabel: "Override Reason",
      reasonPlaceholder: "e.g., Approved staff discount override for regular patient",
      verifyButton: "Authorize & Log",
      verifying: "Verifying...",
      cancel: "Cancel",
      invalidPin: "Incorrect Owner PIN.",
      reasonRequired: "Please provide a brief reason for this override.",
    },
    upcoming: {
      title: "Planned Module — Scheduled Next",
      description: "The database schema and compliance hooks for this module are already provisioned in Step 1. Its UI and workflows will be built in upcoming steps.",
      schemaReady: "Database tables & foreign keys provisioned",
    },
    overviewCounts: {
      activeSkus: "Active SKUs",
      lowStock: "Low Stock Alerts",
      nearExpiry15: "15-Day Expiry Alerts",
      urgentExpiry7: "7-Day Follow-up",
      expiredBlocked: "Expired (Blocked)",
      supplierPayable: "Supplier Payable",
      viewInventory: "Open Inventory",
    },
    products: {
      title: "Product Master & Substitutes",
      subtitle: "Manage brand & generic formulas, box/strip/tablet conversions, MRP caps, barcodes, and Urdu/Roman search.",
      addProduct: "Add Product",
      bulkImport: "Bulk Import (.xlsx/.csv)",
      searchPlaceholder: "Search brand, generic, barcode, or Urdu/Roman (e.g. bukhar, maida, بخار)...",
      allCategories: "All Categories",
      controlledFilter: "Controlled (DRAP)",
      rxFilter: "Rx Only",
      lowStockFilter: "Low Stock",
      brandCol: "Medicine & Generic",
      categoryCol: "Category & Rack",
      unitsCol: "Pack & Conversions",
      pricingCol: "MRP & Selling (PKR)",
      stockCol: "Sellable Stock",
      flagsCol: "DRAP / Rules",
      actionsCol: "Actions",
      substitutesBtn: "Substitutes",
      editBtn: "Edit",
      priceHistoryBtn: "Price History",
      ownerOnlyPriceLock: "Rule 12: MRP & selling prices can only be edited by the Owner.",
      noProducts: "No medicines matched your search filters.",
      substitutesTitle: "Same Generic + Strength Substitutes",
      noSubstitutes: "No alternative brands found with identical generic formula and strength.",
      priceHistoryTitle: "Preserved Price & MRP History",
      noPriceHistory: "No price updates recorded yet for this product.",
      importTitle: "Bulk Import Products & Opening Stock",
      downloadXlsx: "Download .xlsx Template",
      downloadCsv: "Download .csv Template",
      uploadLabel: "Upload .xlsx or .csv file",
      validateFile: "Validate Spreadsheet",
      confirmImport: "Confirm & Import Valid Rows",
      downloadErrorCsv: "Download Error CSV",
    },
    inventory: {
      title: "Batch Inventory, Alerts & Expiry Plan",
      subtitle: "FEFO batch tracking, automatic expired stock blocking, stock adjustments, and supplier expiry automation.",
      tabAllBatches: "All Batches",
      tabExpiryAlerts: "Near-Expiry & Expired",
      tabLowStock: "Low Stock Alerts",
      tabExpiryPlan: "Expiry Plan (Automation)",
      addOpeningBatch: "Add Opening Batch",
      adjustStock: "Adjust Stock",
      exportXlsx: "Export Excel (.xlsx)",
      printPlan: "Print Plan",
      costAtRisk: "Total Cost at Risk",
      statusExpired: "Expired · Blocked",
      statusUrgent7d: "7-Day Urgent Follow-up",
      statusNear15d: "15-Day Expiry Alert",
      statusHealthy: "Healthy",
      actionReturnSupplier: "Return to Supplier",
      actionDiscountSale: "Sell on Discount",
      actionCounterFront: "Move to Counter Front",
      adjustModalTitle: "Stock Adjustment",
      pharmacistPinNotice: "Pharmacist adjustments require Owner PIN verification and are logged permanently.",
      cashierBlockedNotice: "Stock adjustments are restricted to Owner and Pharmacist roles.",
    },
    suppliers: {
      title: "Suppliers, Payment Reminders & Ledger",
      subtitle: "Manage distributor credit terms, due-date reminders, PKR payable balances, and chronological supplier statements.",
      tabDirectory: "Suppliers Directory",
      tabReminders: "Payment Reminders",
      tabLedger: "Supplier Ledger",
      addSupplier: "Add Supplier",
      editSupplier: "Edit Supplier",
      recordPayment: "Record Payment",
      name: "Supplier Name",
      phone: "Phone",
      address: "Address",
      creditDays: "Credit Days",
      expiryReturnDays: "Expiry Return Window (Days)",
      openingBalance: "Opening Balance (PKR)",
      currentBalance: "Current Payable (PKR)",
      overdueLabel: "Overdue",
      dueTodayLabel: "Due Today",
      dueSoonLabel: "Due <= 3 Days",
      noReminders: "No overdue or upcoming supplier payments due within 3 days.",
      noSuppliers: "No suppliers registered yet.",
      noLedger: "No ledger transactions recorded yet.",
      accessBlockedNotice: "Suppliers, purchases, and ledger records are restricted to Owner and Pharmacist roles.",
      paymentMethodCash: "Cash",
      paymentMethodBank: "Bank / Raast",
      paymentMethodCheque: "Cheque",
    },
    purchases: {
      title: "Purchase / GRN & Purchase Returns",
      subtitle: "Receive supplier invoices with 10+1 bonus-adjusted costing, MRP change checks, controlled drug register auto-logging, and batch returns.",
      tabNewGrn: "New Purchase / GRN",
      tabHistory: "Posted GRNs",
      tabReturns: "Purchase Returns",
      postGrn: "Post GRN & Update Stock",
      addLine: "Add Line Item",
      recordReturn: "Record Purchase Return",
      supplier: "Supplier",
      invoiceNo: "Supplier Invoice No.",
      invoiceDate: "Invoice Date",
      dueDate: "Calculated Due Date",
      salesTax: "Sales Tax (PKR)",
      advanceTax: "Advance Tax (PKR)",
      paidQty: "Paid Qty",
      bonusQty: "Bonus Qty",
      unitLevel: "Unit",
      rate: "Rate (PKR)",
      tradeDiscPct: "Trade Disc %",
      bonusCost: "Bonus-Adj Cost / Unit",
      mrpChangedWarning: "MRP differs from Product Master",
      syncMrpOwner: "Sync master MRP (Owner)",
      syncMrpPin: "Sync master MRP (Owner PIN)",
      controlledGrnNotice: "Controlled drug (Schedule G) items automatically append an immutable IN entry to the DRAP Controlled Register.",
      immutableNotice: "Rule 10: Posted GRNs are immutable — hard delete and editing are permanently disabled. Use Purchase Returns for corrections.",
      noPurchases: "No purchase GRNs posted yet.",
      noReturns: "No purchase returns recorded yet.",
      accessBlockedNotice: "Purchase entry and supplier returns are restricted to Owner and Pharmacist roles.",
    },
  },
  ur: {
    appTitle: "میڈ کور فارمیسی",
    appSubtitle: "سنگل برانچ ریٹیل اور ڈریپ کمپلائنس",
    nav: {
      overview: "سسٹم کا جائزہ",
      users: "صارفین اور اختیارات",
      settings: "سسٹم سیٹنگز",
      auditLog: "آڈٹ لاگ",
      upcomingGroup: "آئندہ ماڈیولز",
      products: "پروڈکٹ ماسٹر",
      inventory: "اسٹاک اور ایکسپائری",
      suppliers: "سپلائرز اور کھاتہ",
      purchases: "خریداری / جی آر این",
      pos: "پوس / بلنگ",
      controlled: "کنٹرولڈ ڈرگ رجسٹر",
      shifts: "شفٹ اور کیش",
      reports: "رپورٹس",
      plannedLabel: "آئندہ",
    },
    header: {
      signOut: "لاگ آؤٹ",
      testOwnerPin: "اونر پن چیک",
      sessionExpiresIn: "سیشن",
      languageToggle: "English",
    },
    roles: {
      owner: "مالک (Owner)",
      pharmacist: "فارماسسٹ",
      cashier: "کیشیئر",
      admin: "سسٹم ایڈمن",
    },
    auth: {
      heading: "فارمیسی کاؤنٹر لاگ ان",
      subheading: "ورک اسپیس کھولنے کے لیے اپنا یوزرنیم اور پاس ورڈ درج کریں۔",
      username: "یوزرنیم",
      password: "پاس ورڈ",
      signIn: "لاگ ان کریں",
      signingIn: "تصدیق ہو رہی ہے...",
      invalidCredentials: "یوزرنیم یا پاس ورڈ غلط ہے۔",
      accountInactive: "یہ اکاؤنٹ غیر فعال ہے۔ مالک یا سسٹم ایڈمن سے رابطہ کریں۔",
      sessionExpired: "آپ کا سیشن ختم ہو گیا ہے۔ براہ کرم دوبارہ لاگ ان کریں۔",
      demoAccountsTitle: "ٹیسٹنگ اکاؤنٹس (تمام 4 کردار)",
      demoAccountsHint: "کردار کی حدود اور اونر پن چیک کرنے کے لیے فل بٹن دبائیں۔",
      fillCredentials: "منتخب کریں",
      roleCol: "کردار",
      usernameCol: "یوزرنیم",
      passwordCol: "پاس ورڈ",
      actionCol: "استعمال",
    },
    overview: {
      title: "برانچ تیاری اور کمپلائنس کا جائزہ",
      subtitle: "فعال سیٹنگز، ڈریپ قوانین اور آپ کے کردار کے اختیارات۔",
      pharmacyProfile: "فارمیسی پروفائل",
      complianceRules: "کمپلائنس اور الرٹ حدود",
      yourPermissions: "فعال کردار کے اختیارات",
      licenseNo: "ڈرگ سیل لائسنس",
      currency: "بنیادی کرنسی",
      expiryWindows: "ایکسپائری الرٹس",
      returnWindow: "واپسی کی پالیسی",
      discountCaps: "ڈسکاؤنٹ کی حد",
      receiptFormat: "تھرمل رسید",
      p2Hooks: "فیز 2 اسکیما ہکس",
      enabled: "فعال",
      disabled: "غیر فعال",
      daysUnit: "دن",
      allowed: "اجازت ہے",
      restricted: "ممنوع",
      pinOverrideRequired: "اونر پن ضروری ہے",
      testPinModalTitle: "اونر پن اوور رائیڈ کی تصدیق",
      testPinModalDesc: "بلنگ اور ڈسکاؤنٹ سے پہلے اونر پن اور مستقل آڈٹ لاگ کی تصدیق کریں۔",
      openPinTest: "اونر پن چیک کریں",
    },
    users: {
      title: "صارفین اور تفصیلی اختیارات",
      subtitle: "عملے کے اکاؤنٹس، فارماسسٹ لائسنس، اونر پن اور 12 اختیارات کا میٹرکس منظم کریں۔",
      createUser: "نیا صارف شامل کریں",
      updateOwnerPin: "اونر پن سیٹ کریں",
      name: "مکمل نام",
      username: "یوزرنیم",
      password: "پاس ورڈ",
      role: "کردار",
      licenseNo: "فارماسسٹ لائسنس نمبر",
      status: "حیثیت",
      active: "فعال",
      inactive: "غیر فعال",
      actions: "عمل",
      activate: "فعال کریں",
      deactivate: "غیر فعال کریں",
      saveUser: "صارف بنائیں",
      cancel: "منسوخ",
      newOwnerPin: "نیا اونر پن (4 تا 8 ہندسے)",
      confirmPin: "پن کی تصدیق",
      savePin: "پن اپڈیٹ کریں",
      pinSaved: "اونر پن اپڈیٹ اور آڈٹ لاگ میں محفوظ ہو گیا۔",
      permissionsTitle: "12 نکاتی کردار اختیارات میٹرکس",
      permissionsSubtitle: "سخت ڈریپ قوانین مقفل ہیں (قیمت تبدیلی صرف مالک؛ کیشیئر کنٹرولڈ ادویات نہیں بیچ سکتا)۔",
      complianceLocked: "ڈریپ مقفل",
      accessDeniedTitle: "محدود رسائی",
      accessDeniedDesc: "صرف مالک یا سسٹم ایڈمن صارفین، اختیارات اور سیٹنگز تبدیل کر سکتے ہیں۔",
    },
    settings: {
      title: "سسٹم سیٹنگز اور کمپلائنس قوانین",
      subtitle: "فارمیسی کی معلومات، ایکسپائری الرٹ دن، ڈسکاؤنٹ حدود، پرنٹر سائز اور فیز 2 ہکس ترتیب دیں۔",
      saveSettings: "سیٹنگز محفوظ کریں",
      saving: "محفوظ ہو رہا ہے...",
      savedMessage: "سیٹنگز محفوظ ہو گئیں اور آڈٹ لاگ میں درج ہو گئیں۔",
      sectionIdentity: "فارمیسی شناخت اور لائسنس",
      sectionCompliance: "ڈریپ کمپلائنس، الرٹس اور قیمتیں",
      sectionHardware: "رسید پرنٹر اور زبان",
      sectionP2Modules: "فیز 2/3 اختیاری ماڈیول ہکس",
      shopName: "فارمیسی کا نام",
      address: "برانچ کا پتہ",
      phone: "فون نمبر",
      drugSaleLicenseNo: "ڈرگ سیل لائسنس نمبر",
      ntn: "این ٹی این (اختیاری)",
      currency: "کرنسی",
      primaryExpiryAlertDays: "پہلا ایکسپائری الرٹ (دن)",
      followupExpiryAlertDays: "فالو اپ ایکسپائری الرٹ (دن)",
      returnPolicyDays: "واپسی کی مدت (دن)",
      maxCashierDiscountPct: "کیشیئر زیادہ سے زیادہ ڈسکاؤنٹ (%)",
      maxPharmacistDiscountPct: "فارماسسٹ زیادہ سے زیادہ ڈسکاؤنٹ (%)",
      loosePriceRounding: "کھلی گولی قیمت راؤنڈنگ",
      receiptSize: "تھرمل پرنٹر پیپر سائز",
      defaultLanguage: "بنیادی زبان",
      moduleFbr: "ایف بی آر پوس / جی ایس ٹی ہک",
      modulePrescription: "نسخے کی تصویر منسلک کرنے کا ہک",
      moduleCredit: "گاہک ادھار کھاتہ ہک",
      roundingExact: "بالکل درست (2 اعشاریہ)",
      roundingNearest1: "قریبی 1 روپیہ",
      roundingCeil1: "اوپر 1 روپیہ",
      roundingNearest5: "قریبی 5 روپے",
    },
    audit: {
      title: "مستقل آڈٹ لاگ",
      subtitle: "لاگ ان، سیٹنگز کی تبدیلی، اختیارات اور اونر پن اوور رائیڈ کا ناقابلِ ترمیم ریکارڈ۔",
      immutableNotice: "ناقابلِ ترمیم کمپلائنس ریکارڈ — ترمیم یا حذف کرنا ممکن نہیں ہے۔",
      searchPlaceholder: "صارف، وجہ یا تبدیلی تلاش کریں...",
      allRoles: "تمام کردار",
      allActions: "تمام اعمال",
      timestamp: "وقت",
      actor: "صارف اور کردار",
      action: "عمل",
      entity: "حصہ",
      changeDiff: "پرانی قدر ← نئی قدر",
      overrideBy: "منظور کنندہ",
      reason: "وجہ",
      noEntries: "کوئی آڈٹ ریکارڈ نہیں ملا۔",
      refresh: "تازہ کریں",
    },
    pinModal: {
      title: "اونر پن کی اجازت درکار ہے",
      subtitle: "اونر کا اوور رائیڈ پن اور واضح وجہ درج کریں۔ ہر اوور رائیڈ آڈٹ لاگ میں محفوظ ہوتا ہے۔",
      actionLabel: "محفوظ عمل",
      pinLabel: "اونر پن",
      reasonLabel: "اوور رائیڈ کی وجہ",
      reasonPlaceholder: "مثلاً باقاعدہ مریض کے لیے ڈسکاؤنٹ کی منظوری",
      verifyButton: "تصدیق اور محفوظ کریں",
      verifying: "تصدیق ہو رہی ہے...",
      cancel: "منسوخ",
      invalidPin: "اونر پن غلط ہے۔",
      reasonRequired: "براہ کرم اوور رائیڈ کی مختصر وجہ درج کریں۔",
    },
    upcoming: {
      title: "آئندہ ماڈیول — اگلے مراحل میں",
      description: "اس ماڈیول کا ڈیٹا بیس اسکیما اور کمپلائنس ہکس پہلے مرحلے میں تیار کر دیے گئے ہیں۔ اس کا یوزر انٹرفیس اگلے مرحلے میں بنے گا۔",
      schemaReady: "ڈیٹا بیس ٹیبلز اور لنکس تیار ہیں",
    },
    overviewCounts: {
      activeSkus: "فعال ادویات (SKUs)",
      lowStock: "کم اسٹاک الرٹ",
      nearExpiry15: "15 دن ایکسپائری الرٹ",
      urgentExpiry7: "7 دن فوری فالو اپ",
      expiredBlocked: "ایکسپائرڈ (بلاک)",
      supplierPayable: "سپلائر واجب الادا",
      viewInventory: "اسٹاک دیکھیں",
    },
    products: {
      title: "پروڈکٹ ماسٹر اور متبادل ادویات",
      subtitle: "برانڈ، فارمولا، باکس/اسٹرپ/گولی کی تقسیم، ایم آر پی حد، بارکوڈ اور اردو/رومن تلاش منظم کریں۔",
      addProduct: "نئی دوا شامل کریں",
      bulkImport: "بلک امپورٹ (.xlsx/.csv)",
      searchPlaceholder: "برانڈ، فارمولا، بارکوڈ یا اردو/رومن لکھیں (مثلاً بخار، معدہ، bukhar)...",
      allCategories: "تمام کیٹیگریز",
      controlledFilter: "کنٹرولڈ (ڈریپ)",
      rxFilter: "صرف نسخہ (Rx)",
      lowStockFilter: "کم اسٹاک",
      brandCol: "دوا اور فارمولا",
      categoryCol: "کیٹیگری اور ریک",
      unitsCol: "پیکنگ اور یونٹس",
      pricingCol: "ایم آر پی اور قیمت",
      stockCol: "فروخت کے قابل اسٹاک",
      flagsCol: "ڈریپ قوانین",
      actionsCol: "عمل",
      substitutesBtn: "متبادل",
      editBtn: "ترمیم",
      priceHistoryBtn: "قیمت ہسٹری",
      ownerOnlyPriceLock: "قانون 12: قیمت اور ایم آر پی صرف مالک تبدیل کر سکتا ہے۔",
      noProducts: "تلاش کے مطابق کوئی دوا نہیں ملی۔",
      substitutesTitle: "یکساں فارمولا اور طاقت کے متبادل",
      noSubstitutes: "اس فارمولے اور طاقت کا کوئی متبادل برانڈ موجود نہیں۔",
      priceHistoryTitle: "محفوظ قیمت اور ایم آر پی ہسٹری",
      noPriceHistory: "اس دوا کی قیمت میں ابھی تک کوئی تبدیلی نہیں ہوئی۔",
      importTitle: "بلک پروڈکٹ اور اوپننگ اسٹاک امپورٹ",
      downloadXlsx: "Excel ٹیمپلیٹ ڈاؤن لوڈ",
      downloadCsv: "CSV ٹیمپلیٹ ڈاؤن لوڈ",
      uploadLabel: ".xlsx یا .csv فائل منتخب کریں",
      validateFile: "فائل چیک کریں",
      confirmImport: "درست قطاریں امپورٹ کریں",
      downloadErrorCsv: "غلطیوں کی CSV ڈاؤن لوڈ",
    },
    inventory: {
      title: "بیچ اسٹاک، الرٹس اور ایکسپائری پلان",
      subtitle: "FEFO بیچ ترتیب، ایکسپائرڈ اسٹاک آٹو بلاک، اسٹاک ایڈجسٹمنٹ اور سپلائر ریٹرن پلان۔",
      tabAllBatches: "تمام بیچز",
      tabExpiryAlerts: "قریبِ ایکسپائری اور ایکسپائرڈ",
      tabLowStock: "کم اسٹاک الرٹس",
      tabExpiryPlan: "ایکسپائری پلان (آٹومیشن)",
      addOpeningBatch: "اوپننگ بیچ شامل کریں",
      adjustStock: "اسٹاک ایڈجسٹ",
      exportXlsx: "Excel ایکسپورٹ (.xlsx)",
      printPlan: "پرنٹ پلان",
      costAtRisk: "خطرے میں کل لاگت",
      statusExpired: "ایکسپائرڈ · بلاک",
      statusUrgent7d: "7 دن فوری فالو اپ",
      statusNear15d: "15 دن ایکسپائری الرٹ",
      statusHealthy: "محفوظ",
      actionReturnSupplier: "سپلائر کو واپس",
      actionDiscountSale: "ڈسکاؤنٹ پر فروخت",
      actionCounterFront: "کاؤنٹر فرنٹ پر رکھیں",
      adjustModalTitle: "اسٹاک ایڈجسٹمنٹ",
      pharmacistPinNotice: "فارماسسٹ ایڈجسٹمنٹ کے لیے اونر پن ضروری ہے اور آڈٹ لاگ میں محفوظ ہوتی ہے۔",
      cashierBlockedNotice: "اسٹاک ایڈجسٹمنٹ صرف مالک اور فارماسسٹ کر سکتے ہیں۔",
    },
    suppliers: {
      title: "سپلائرز، ادائیگی یاددہانی اور کھاتہ",
      subtitle: "سپلائرز کی کریڈٹ مدت، واجب الادا بلز کی یاددہانی اور مکمل لیجر تفصیلات۔",
      tabDirectory: "سپلائرز فہرست",
      tabReminders: "ادائیگی یاددہانی",
      tabLedger: "سپلائر کھاتہ",
      addSupplier: "نیا سپلائر شامل کریں",
      editSupplier: "سپلائر ترمیم",
      recordPayment: "ادائیگی درج کریں",
      name: "سپلائر کا نام",
      phone: "فون نمبر",
      address: "پتہ",
      creditDays: "کریڈٹ دن",
      expiryReturnDays: "ایکسپائری واپسی دن",
      openingBalance: "اوپننگ بیلنس (PKR)",
      currentBalance: "موجودہ واجب الادا (PKR)",
      overdueLabel: "مدت گزر چکی",
      dueTodayLabel: "آج واجب الادا",
      dueSoonLabel: "3 دن میں واجب الادا",
      noReminders: "کوئی زائد المیعاد یا 3 دن میں واجب الادا بل موجود نہیں۔",
      noSuppliers: "ابھی کوئی سپلائر درج نہیں ہے۔",
      noLedger: "ابھی کوئی کھاتہ اندراج موجود نہیں ہے۔",
      accessBlockedNotice: "سپلائرز اور کھاتہ صرف مالک اور فارماسسٹ کے لیے مختص ہیں۔",
      paymentMethodCash: "کیش",
      paymentMethodBank: "بینک / راست",
      paymentMethodCheque: "چیک",
    },
    purchases: {
      title: "خریداری / جی آر این اور واپسی",
      subtitle: "بونس یونٹس (10+1) کی لاگت، ایم آر پی تبدیلی کی جانچ، کنٹرولڈ دوا رجسٹر اور بیچ واپسی۔",
      tabNewGrn: "نئی خریداری / جی آر این",
      tabHistory: "پوسٹ شدہ جی آر این",
      tabReturns: "خریداری واپسی",
      postGrn: "جی آر این پوسٹ کریں",
      addLine: "دوا کی لائن شامل کریں",
      recordReturn: "سپلائر واپسی درج کریں",
      supplier: "سپلائر",
      invoiceNo: "سپلائر انوائس نمبر",
      invoiceDate: "انوائس تاریخ",
      dueDate: "واجب الادا تاریخ",
      salesTax: "سیلز ٹیکس (PKR)",
      advanceTax: "ایڈوانس ٹیکس (PKR)",
      paidQty: "ادائیگی مقدار",
      bonusQty: "بونس مقدار",
      unitLevel: "یونٹ",
      rate: "ریٹ (PKR)",
      tradeDiscPct: "ٹریڈ ڈسکاؤنٹ %",
      bonusCost: "بونس ایڈجسٹڈ لاگت",
      mrpChangedWarning: "ایم آر پی پروڈکٹ ماسٹر سے مختلف ہے",
      syncMrpOwner: "ماسٹر ایم آر پی اپڈیٹ کریں (مالک)",
      syncMrpPin: "ماسٹر ایم آر پی اپڈیٹ (اونر پن)",
      controlledGrnNotice: "کنٹرولڈ ادویات کا اندراج خودکار طور پر ڈریپ کنٹرولڈ رجسٹر میں شامل ہو جاتا ہے۔",
      immutableNotice: "قانون 10: پوسٹ شدہ جی آر این حذف یا تبدیل نہیں ہو سکتا۔ تصحیح کے لیے خریداری واپسی استعمال کریں۔",
      noPurchases: "ابھی کوئی جی آر این پوسٹ نہیں ہوا۔",
      noReturns: "ابھی کوئی خریداری واپسی درج نہیں ہوئی۔",
      accessBlockedNotice: "خریداری اور واپسی صرف مالک اور فارماسسٹ کے لیے مختص ہیں۔",
    },
  },
};
