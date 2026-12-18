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
    customers: string;
    returns: string;
    controlled: string;
    shifts: string;
    reports: string;
    ownerSummary: string;
    backups: string;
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
    editRole: string;
    saveRole: string;
    resetPassword: string;
    newPassword: string;
    confirmPassword: string;
    savePassword: string;
    passwordHint: string;
    passwordMismatch: string;
    passwordResetDone: string;
    roleUpdated: string;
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
    printerMode: string;
    printerHost: string;
    printerPort: string;
    autoOpenCashDrawer: string;
    testCashDrawer: string;
    moduleFbr: string;
    modulePrescription: string;
    moduleCredit: string;
    roundingExact: string;
    roundingNearest1: string;
    roundingCeil1: string;
    roundingNearest5: string;
    sectionReorderDeadStock: string;
    reorderSalesPeriodDays: string;
    reorderTargetStockDays: string;
    deadStockDays: string;
    expiryOrderError: string;
    whatsappLoyaltyHeading: string;
    sendTestNow: string;
    autoDailySend: string;
    ownerWhatsappNumber: string;
    reportTimeLabel: string;
    loyaltyPtsLabel: string;
    fbrPosIdLabel: string;
    fbrGstRateLabel: string;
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
    shiftStatus: string;
    shiftOpen: string;
    shiftClosed: string;
    todaySales: string;
    todayReturns: string;
    backupAlertTitle: string;
    backupAlertOpen: string;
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
    printLabelsBtn: string;
    rackFilterAll: string;
    rackPlaceholder: string;
  };
  inventory: {
    title: string;
    subtitle: string;
    tabAllBatches: string;
    tabExpiryAlerts: string;
    tabLowStock: string;
    tabExpiryPlan: string;
    tabStocktakes: string;
    tabExpiryClaims: string;
    tabDeadStock: string;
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
    tabSmartReorder: string;
    tabPurchaseOrders: string;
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
  shifts: {
    title: string;
    subtitle: string;
    openShiftTitle: string;
    openingCash: string;
    openShiftBtn: string;
    openingBtn: string;
    activeShiftTitle: string;
    openedBy: string;
    openedAt: string;
    expectedCash: string;
    cashInTotal: string;
    cashOutTotal: string;
    cashRefundsTotal: string;
    creditRepaymentsCashTotal: string;
    cashSalesLabel: string;
    paymentBreakdown: string;
    cashMethod: string;
    cardMethod: string;
    jazzcashMethod: string;
    easypaisaMethod: string;
    bankMethod: string;
    recordMovement: string;
    movementTypeIn: string;
    movementTypeOut: string;
    movementAmount: string;
    movementReason: string;
    saveMovement: string;
    closeShiftTitle: string;
    countedCash: string;
    cashDifference: string;
    varianceMatched: string;
    varianceOver: string;
    varianceShort: string;
    closeShiftBtn: string;
    printSummary: string;
    historyTitle: string;
    noHistory: string;
    accessBlockedNotice: string;
  };
  pos: {
    title: string;
    subtitle: string;
    tabTerminal: string;
    tabBills: string;
    noOpenShiftWarning: string;
    goToShifts: string;
    quickOpenShift: string;
    searchPlaceholder: string;
    shortcutHints: string;
    addBtn: string;
    outOfStock: string;
    substitutesHeading: string;
    addSubstitute: string;
    cartTitle: string;
    emptyCart: string;
    clearCart: string;
    draftRecovered: string;
    unitCol: string;
    batchCol: string;
    qtyCol: string;
    priceCol: string;
    discCol: string;
    netCol: string;
    looseDisabledHint: string;
    autoFefoLabel: string;
    fefoSplitHint: string;
    controlledPanelTitle: string;
    controlledCashierBlocked: string;
    patientName: string;
    patientCnicOrPhone: string;
    doctorName: string;
    prescriptionRef: string;
    subtotal: string;
    itemDiscounts: string;
    billDiscount: string;
    effectiveDiscPct: string;
    roleLimitPct: string;
    pinOverrideNeeded: string;
    netPayable: string;
    paymentSection: string;
    splitPayment: string;
    addPaymentRow: string;
    cashTendered: string;
    changeDue: string;
    completeSaleBtn: string;
    processingSale: string;
    drawerOpenedNotice: string;
    recentBillsPlaceholder: string;
    reprintBtn: string;
    voidBtn: string;
    continueWithOwnerPin: string;
    voidReasonPrompt: string;
    voidedBadge: string;
    receiptTitle: string;
    printReceipt: string;
    accessBlockedNotice: string;
  };
  returns: {
    title: string;
    subtitle: string;
    lookupPlaceholder: string;
    lookupBtn: string;
    recentCompletedTitle: string;
    billSummary: string;
    daysSinceSale: string;
    withinPolicy: string;
    outsidePolicy: string;
    ownerApprovalBanner: string;
    returnQtyLabel: string;
    conditionLabel: string;
    conditionSellable: string;
    conditionNonSellable: string;
    refundMethodLabel: string;
    refundCash: string;
    refundExchange: string;
    reasonLabel: string;
    reasonPlaceholder: string;
    estimatedRefund: string;
    processReturnBtn: string;
    noShiftForCashWarning: string;
    previousReturnsTitle: string;
    accessBlockedNotice: string;
  };
  controlled: {
    title: string;
    subtitle: string;
    immutableBanner: string;
    searchPlaceholder: string;
    allProducts: string;
    allTypes: string;
    typeSale: string;
    typePurchase: string;
    typeCorrection: string;
    exportXlsx: string;
    exportPdf: string;
    exportCsv: string;
    printRegister: string;
    addCorrectionBtn: string;
    correctionModalTitle: string;
    deltaQtyLabel: string;
    reasonLabel: string;
    saveCorrection: string;
    pharmacistPinNotice: string;
    noEntries: string;
    accessBlockedNotice: string;
  };
  reportsCenter: {
    title: string;
    subtitle: string;
    fromLabel: string;
    toLabel: string;
    presetToday: string;
    preset7d: string;
    presetMonth: string;
    presetAll: string;
    exportXlsx: string;
    exportPdf: string;
    exportCsv: string;
    printReport: string;
    fullDataExportBtn: string;
    ownerOnlyNotice: string;
  };
  backups: {
    title: string;
    subtitle: string;
    healthTitle: string;
    healthHealthy: string;
    healthAlert: string;
    lastLocal: string;
    lastCloud: string;
    retentionNote: string;
    createLocalBtn: string;
    createCloudBtn: string;
    simulateFailBtn: string;
    passphraseLabel: string;
    passphrasePlaceholder: string;
    restoreTitle: string;
    uploadFileLabel: string;
    verifyPreviewBtn: string;
    confirmRestoreBtn: string;
    historyTitle: string;
    noHistory: string;
    downloadFile: string;
    accessBlockedNotice: string;
  };
  heldBills: {
    holdBtn: string;
    heldDrawerBtn: string;
    modalTitle: string;
    empty: string;
    labelPlaceholder: string;
    confirmHoldBtn: string;
    resumeBtn: string;
    discardBtn: string;
    discardConfirm: string;
    warningsTitle: string;
    heldNotice: string;
  };
  customers: {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    addBtn: string;
    nameLabel: string;
    phoneLabel: string;
    notesLabel: string;
    saveBtn: string;
    cancelBtn: string;
    loyaltyPoints: string;
    visits: string;
    totalSpent: string;
    regularMedsTitle: string;
    noRegularMeds: string;
    sendToPos: string;
    historyTitle: string;
    noHistory: string;
    editNotesTitle: string;
    saveNotesBtn: string;
    walkInBadge: string;
    chronicBadge: string;
    attachLabel: string;
    quickAddBtn: string;
    clearCustomer: string;
    loading: string;
    selectCustomerPrompt: string;
    creditLedgerTitle: string;
    cashShiftDrawerOption: string;
    noCreditTx: string;
    dateCol: string;
    typeNotesCol: string;
    paidCol: string;
    itemsCol: string;
    totalCol: string;
  };
  ownerSummary: {
    title: string;
    subtitle: string;
    readOnlyBadge: string;
    netSales: string;
    grossProfit: string;
    margin: string;
    bills: string;
    discounts: string;
    paymentsTitle: string;
    cashVariance: string;
    returnsVoidsTitle: string;
    returns: string;
    voids: string;
    alertsTitle: string;
    nearExpiry: string;
    expired: string;
    lowStock: string;
    overduePayables: string;
    duePayables: string;
    whatsappTitle: string;
    sendNowBtn: string;
    sendingBtn: string;
    configuredNote: string;
    notConfiguredNote: string;
    accessDenied: string;
    summaryDateAria: string;
    refreshSummaryAria: string;
    loadingSummary: string;
    recipientLabel: string;
    scheduleLabel: string;
    deliveryStatusLabel: string;
    notSetLabel: string;
    onLabel: string;
    offLabel: string;
    lastErrorLabel: string;
    returnsUnitLabel: string;
    voidsUnitLabel: string;
  };
  migration: {
    title: string;
    subtitle: string;
    cardProductsTitle: string;
    cardProductsDesc: string;
    cardSuppliersTitle: string;
    cardSuppliersDesc: string;
    cardControlledTitle: string;
    cardControlledDesc: string;
    cardControlledNote: string;
    cardCustomersTitle: string;
    cardCustomersDesc: string;
    excelBtn: string;
    csvBtn: string;
    uploadLabel: string;
    checkingBtn: string;
    validatePreviewBtn: string;
    importingBtn: string;
    commitImportBtn: string;
    rowsLabel: string;
    validLabel: string;
    errorsLabel: string;
    importedLabel: string;
    downloadErrorCsv: string;
    colRow: string;
    colField: string;
    colError: string;
    selectFileError: string;
    templateDownloadError: string;
    templateNetworkError: string;
    importNetworkError: string;
    productsImportFailed: string;
    validationFailed: string;
    previewCompletePrefix: string;
    validRowsSuffix: string;
    importedPrefix: string;
    rowsSuffix: string;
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
      customers: "Customers & Loyalty",
      returns: "Sale Returns",
      controlled: "Controlled Register",
      shifts: "Shifts & Cash",
      reports: "Reports Center",
      ownerSummary: "Owner Day-End",
      backups: "Backup & Restore",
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
      editRole: "Edit Role",
      saveRole: "Save Role",
      resetPassword: "Reset Password",
      newPassword: "New Password",
      confirmPassword: "Confirm Password",
      savePassword: "Save Password",
      passwordHint: "Min 8 chars, include letters & numbers",
      passwordMismatch: "Password confirmation does not match.",
      passwordResetDone: "Staff password reset and logged.",
      roleUpdated: "Staff role updated and logged.",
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
      printerMode: "Thermal Printer Mode",
      printerHost: "Printer IP / Windows Share Name",
      printerPort: "Printer TCP Port",
      autoOpenCashDrawer: "Auto-Open RJ11 Cash Drawer on Cash Sale",
      testCashDrawer: "Test Cash Drawer",
      moduleFbr: "FBR POS / GST Integration Hook",
      modulePrescription: "Prescription Image Attachment Hook",
      moduleCredit: "Customer Credit (Udhaar) Ledger Hook",
      roundingExact: "Exact (2 decimals)",
      roundingNearest1: "Nearest PKR 1",
      roundingCeil1: "Round Up PKR 1",
      roundingNearest5: "Nearest PKR 5",
      sectionReorderDeadStock: "Smart Reorder & Dead Stock Automation (Phase 2)",
      reorderSalesPeriodDays: "Sales Velocity Lookback (Days)",
      reorderTargetStockDays: "Target Stock Cover (Days)",
      deadStockDays: "Dead Stock Threshold (Idle Days)",
      expiryOrderError: "Follow-up expiry alert days must be strictly less than primary expiry alert days.",
      whatsappLoyaltyHeading: "Daily WhatsApp Cloud Report & Loyalty",
      sendTestNow: "Send Test Now",
      autoDailySend: "Auto Daily Send",
      ownerWhatsappNumber: "Owner WhatsApp Number",
      reportTimeLabel: "Report Time (24h HH:MM)",
      loyaltyPtsLabel: "Loyalty Pts / PKR 100",
      fbrPosIdLabel: "FBR POS Registration ID",
      fbrGstRateLabel: "GST Rate (%) — 0 to 25",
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
      nearExpiry15: "Primary Expiry Alerts",
      urgentExpiry7: "Urgent Follow-up",
      expiredBlocked: "Expired (Blocked)",
      supplierPayable: "Supplier Payable",
      viewInventory: "Open Inventory",
      shiftStatus: "Counter Shift",
      shiftOpen: "Open",
      shiftClosed: "Closed",
      todaySales: "Today's Net Sales",
      todayReturns: "Today's Returns",
      backupAlertTitle: "Backup Alert (FR-10.2)",
      backupAlertOpen: "Open Backup & Restore",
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
      printLabelsBtn: "Print Barcode Labels",
      rackFilterAll: "All Racks",
      rackPlaceholder: "e.g., A-01, B-03",
    },
    inventory: {
      title: "Batch Inventory, Stocktaking & Expiry Plan",
      subtitle: "FEFO batch tracking, automatic expired stock blocking, stocktaking sessions, expiry return claims, and dead stock review.",
      tabAllBatches: "All Batches",
      tabExpiryAlerts: "Near-Expiry & Expired",
      tabLowStock: "Low Stock Alerts",
      tabExpiryPlan: "Expiry Plan (Automation)",
      tabStocktakes: "Stocktaking",
      tabExpiryClaims: "Expiry Return Claims",
      tabDeadStock: "Dead Stock",
      addOpeningBatch: "Add Opening Batch",
      adjustStock: "Adjust Stock",
      exportXlsx: "Export Excel (.xlsx)",
      printPlan: "Print Plan",
      costAtRisk: "Total Cost at Risk",
      statusExpired: "Expired · Blocked",
      statusUrgent7d: "Urgent Follow-up",
      statusNear15d: "Near-Expiry Alert",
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
      tabSmartReorder: "Smart Reorder",
      tabPurchaseOrders: "Purchase Orders (PO)",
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
      controlledGrnNotice: "DRAP Controlled Drug items automatically append an immutable IN entry to the DRAP Controlled Register.",
      immutableNotice: "Rule 10: Posted GRNs are immutable — hard delete and editing are permanently disabled. Use Purchase Returns for corrections.",
      noPurchases: "No purchase GRNs posted yet.",
      noReturns: "No purchase returns recorded yet.",
      accessBlockedNotice: "Purchase entry and supplier returns are restricted to Owner and Pharmacist roles.",
    },
    shifts: {
      title: "Shifts & Cash Closing",
      subtitle: "Open counter shifts, log petty cash movements, track payment methods, and reconcile cash drawer variance.",
      openShiftTitle: "Open Counter Shift",
      openingCash: "Opening Cash Drawer (PKR)",
      openShiftBtn: "Open Shift",
      openingBtn: "Opening...",
      activeShiftTitle: "Active Open Shift",
      openedBy: "Opened By",
      openedAt: "Opened At",
      expectedCash: "Expected Drawer Cash",
      cashInTotal: "Cash In",
      cashOutTotal: "Cash Out",
      cashRefundsTotal: "Cash Refunds",
      creditRepaymentsCashTotal: "Credit Repayments (Cash)",
      cashSalesLabel: "Cash Sales",
      paymentBreakdown: "Payment Method Totals",
      cashMethod: "Cash",
      cardMethod: "Card",
      jazzcashMethod: "JazzCash",
      easypaisaMethod: "Easypaisa",
      bankMethod: "Bank / Raast",
      recordMovement: "Record Cash In / Out",
      movementTypeIn: "Cash In (+)",
      movementTypeOut: "Cash Out (-)",
      movementAmount: "Amount (PKR)",
      movementReason: "Reason",
      saveMovement: "Save Cash Movement",
      closeShiftTitle: "Close Shift & Reconcile Cash",
      countedCash: "Counted Cash in Drawer (PKR)",
      cashDifference: "Cash Difference",
      varianceMatched: "Matched",
      varianceOver: "Over",
      varianceShort: "Short",
      closeShiftBtn: "Close Shift",
      printSummary: "Print Shift Summary",
      historyTitle: "Closed Shifts History",
      noHistory: "No closed shifts recorded yet.",
      accessBlockedNotice: "Shifts and counter cash closing are restricted to Owner, Pharmacist, and Cashier roles.",
    },
    pos: {
      title: "POS / Counter Billing",
      subtitle: "Keyboard-first FEFO billing with barcode search, loose-tablet pricing, split payments, and DRAP controlled drug checks.",
      tabTerminal: "Billing Terminal",
      tabBills: "Recent Bills & Void",
      noOpenShiftWarning: "No active counter shift is open. Open a shift before completing POS bills.",
      goToShifts: "Open Shifts View",
      quickOpenShift: "Quick Open Shift",
      searchPlaceholder: "Scan barcode or search brand, generic, Urdu/Roman (F2)...",
      shortcutHints:
        "F2 Search · ↑/↓ Row · F4 Unit · +/− Qty · F6 Hold · F7 Held Bills · F8 Discount · Alt+P Payment · Alt+S Split · F9 Checkout · Esc Clear",
      addBtn: "Add",
      outOfStock: "Out of stock",
      substitutesHeading: "Available Substitutes (Same Generic + Strength)",
      addSubstitute: "Add Substitute",
      cartTitle: "Active Bill Cart",
      emptyCart: "Scan a barcode or search medicines to start billing.",
      clearCart: "Clear Cart",
      draftRecovered: "Recovered unfinished POS cart after reload / power cut.",
      unitCol: "Unit",
      batchCol: "FEFO Batch",
      qtyCol: "Qty",
      priceCol: "Rate (PKR)",
      discCol: "Disc (PKR)",
      netCol: "Net (PKR)",
      looseDisabledHint: "Loose tablet/unit disabled for this dosage form",
      autoFefoLabel: "Auto FEFO",
      fefoSplitHint: "Multi-batch FEFO split will apply across earliest non-expired batches.",
      controlledPanelTitle: "DRAP Controlled Drug Mandatory Details",
      controlledCashierBlocked: "Rule 5: Cashiers cannot sell controlled drugs. Remove the controlled item or ask a Pharmacist/Owner.",
      patientName: "Patient Full Name *",
      patientCnicOrPhone: "Patient CNIC / Phone",
      doctorName: "Prescribing Doctor Name *",
      prescriptionRef: "Prescription Ref / Slip No. *",
      subtotal: "Gross Subtotal",
      itemDiscounts: "Item Discounts",
      billDiscount: "Extra Bill Discount (PKR)",
      effectiveDiscPct: "Effective Discount",
      roleLimitPct: "Your Role Limit",
      pinOverrideNeeded: "Exceeds limit — Owner PIN required on checkout",
      netPayable: "Net Payable",
      paymentSection: "Payment Collection",
      splitPayment: "Split Payment",
      addPaymentRow: "Add Method",
      cashTendered: "Cash Tendered (PKR)",
      changeDue: "Change Due",
      completeSaleBtn: "Complete Sale & Print (F9)",
      processingSale: "Completing...",
      drawerOpenedNotice: "Cash drawer pulse triggered for cash collection.",
      recentBillsPlaceholder: "Search by Bill No. (e.g. BILL-2026-0002) or Patient...",
      reprintBtn: "Receipt",
      voidBtn: "Void Bill",
      continueWithOwnerPin: "Continue with Owner PIN",
      voidReasonPrompt: "Reason for voiding this bill (min 3 chars):",
      voidedBadge: "VOIDED",
      receiptTitle: "Thermal Receipt Preview",
      printReceipt: "Print Receipt (F10)",
      accessBlockedNotice: "POS counter billing is restricted to Owner, Pharmacist, and Cashier roles.",
    },
    returns: {
      title: "Sale Returns & Exchanges",
      subtitle: "Lookup original bills, return full packs or partial strips/loose tablets, classify stock condition, and issue shift-linked refunds.",
      lookupPlaceholder: "Enter Bill No. (e.g. BILL-2026-0002)...",
      lookupBtn: "Find Bill",
      recentCompletedTitle: "Recent Completed Bills",
      billSummary: "Original Bill Summary",
      daysSinceSale: "Days Since Sale",
      withinPolicy: "Within Policy Window",
      outsidePolicy: "Outside Policy Window (Owner PIN Required)",
      ownerApprovalBanner: "Owner PIN authorization will be requested when submitting this return.",
      returnQtyLabel: "Return Qty (Smallest Units)",
      conditionLabel: "Returned Stock Condition",
      conditionSellable: "Sellable (Restore to Batch)",
      conditionNonSellable: "Damaged / Non-Sellable",
      refundMethodLabel: "Settlement Method",
      refundCash: "Cash Refund (From Open Shift)",
      refundExchange: "Medicine Exchange",
      reasonLabel: "Return Reason",
      reasonPlaceholder: "e.g., Doctor changed prescription / excess strips returned",
      estimatedRefund: "Estimated Refund Value",
      processReturnBtn: "Process Sale Return",
      noShiftForCashWarning: "Open a shift first before issuing a Cash Refund, or choose Exchange.",
      previousReturnsTitle: "Prior Returns on This Bill",
      accessBlockedNotice: "Counter sale returns are restricted to Owner, Pharmacist, and Cashier roles.",
    },
    controlled: {
      title: "DRAP Controlled Drugs Register",
      subtitle: "Printable DRAP Controlled Drug compliance register with immutable running balances and linked correction entries.",
      immutableBanner: "DRAP Immutability Rule: Existing entries cannot be edited or deleted. Append a linked Correction entry for any variance.",
      searchPlaceholder: "Search bill/GRN ref, patient, doctor, batch...",
      allProducts: "All Controlled Drugs",
      allTypes: "All Entry Types",
      typeSale: "Sale (Dispensed)",
      typePurchase: "Purchase (GRN)",
      typeCorrection: "Correction",
      exportXlsx: "Export Excel (.xlsx)",
      exportPdf: "Export PDF (.pdf)",
      exportCsv: "Export CSV (.csv)",
      printRegister: "Print DRAP Register",
      addCorrectionBtn: "Add Correction",
      correctionModalTitle: "Append Controlled Drug Correction Entry",
      deltaQtyLabel: "Adjustment Delta (+/- Smallest Units)",
      reasonLabel: "Correction Reason (Mandatory)",
      saveCorrection: "Append Correction Entry",
      pharmacistPinNotice: "Pharmacist correction entries require Owner PIN verification and are logged permanently.",
      noEntries: "No controlled drug register entries matched your filters.",
      accessBlockedNotice: "DRAP Controlled Register is restricted to Owner and Pharmacist roles.",
    },
    reportsCenter: {
      title: "Financial, Inventory & DRAP Reports",
      subtitle: "12 pharmacy operational, compliance, supplier, and P1 analytics reports with offline PDF, CSV, and Excel exports.",
      fromLabel: "From",
      toLabel: "To",
      presetToday: "Today",
      preset7d: "Last 7 Days",
      presetMonth: "This Month",
      presetAll: "All Time",
      exportXlsx: "Export Excel (.xlsx)",
      exportPdf: "Export PDF (.pdf)",
      exportCsv: "Export CSV (.csv)",
      printReport: "Print / PDF",
      fullDataExportBtn: "Full Store Data Export (.xlsx)",
      ownerOnlyNotice: "Bonus-adjusted cost and profit/margin figures are restricted to the Owner role.",
    },
    backups: {
      title: "Encrypted Backup & Restore",
      subtitle: "AES-256-GCM encrypted snapshots, SHA-256 integrity checks, 30-day history, and verified restore.",
      healthTitle: "Backup Health Status",
      healthHealthy: "Healthy — Recent verified backup available",
      healthAlert: "Action Required — Backup Alert Active",
      lastLocal: "Last Local Backup",
      lastCloud: "Last Cloud Sync",
      retentionNote: "Retains latest 30 days of backup logs",
      createLocalBtn: "Create & Download Encrypted Backup",
      createCloudBtn: "Sync Encrypted Cloud Backup",
      simulateFailBtn: "Test Backup Fail Alert",
      passphraseLabel: "Optional Encryption Passphrase",
      passphrasePlaceholder: "Leave empty to use server backup key",
      restoreTitle: "Restore from Encrypted Backup (.enc.json)",
      uploadFileLabel: "Select .enc.json backup file",
      verifyPreviewBtn: "Decrypt & Verify Checksum",
      confirmRestoreBtn: "Confirm Full Restore",
      historyTitle: "30-Day Backup History",
      noHistory: "No backup records logged in the last 30 days.",
      downloadFile: "Download",
      accessBlockedNotice: "Backup and restore controls are restricted to Owner and System Admin roles.",
    },
    heldBills: {
      holdBtn: "Hold Bill (F6)",
      heldDrawerBtn: "Held Bills (F7)",
      modalTitle: "Held Bills Queue",
      empty: "No bills currently on hold.",
      labelPlaceholder: "Patient name or counter note (optional)",
      confirmHoldBtn: "Save & Hold Bill",
      resumeBtn: "Resume",
      discardBtn: "Discard",
      discardConfirm: "Discard this held bill permanently? This will be recorded in the audit log.",
      warningsTitle: "Live stock re-validation notices:",
      heldNotice: "Bill held without deducting stock.",
    },
    customers: {
      title: "Customers & Regular Medicines",
      subtitle: "Normalized phone lookup, chronic refills, purchase history, and loyalty points.",
      searchPlaceholder: "Search by name or phone (e.g. 03001234567 or +92 300...)",
      addBtn: "New Customer",
      nameLabel: "Customer / Patient Name",
      phoneLabel: "Mobile Phone",
      notesLabel: "Regular Meds / Chronic Notes",
      saveBtn: "Save Customer",
      cancelBtn: "Cancel",
      loyaltyPoints: "Loyalty Points",
      visits: "Visits",
      totalSpent: "Total Spent",
      regularMedsTitle: "Regular & Repeat Medicines",
      noRegularMeds: "No repeat medicines yet. Completed bills automatically appear here.",
      sendToPos: "Send to POS",
      historyTitle: "Purchase History",
      noHistory: "No completed bills linked to this customer yet.",
      editNotesTitle: "Editable Regular Meds Notes",
      saveNotesBtn: "Save Notes",
      walkInBadge: "Walk-in",
      chronicBadge: "Regular/Chronic",
      attachLabel: "Customer (optional — Walk-in default)",
      quickAddBtn: "Quick Add",
      clearCustomer: "Use Walk-in",
      loading: "Loading...",
      selectCustomerPrompt: "Select a customer to view regular medicines and history.",
      creditLedgerTitle: "Credit / Udhaar Ledger",
      cashShiftDrawerOption: "Cash (adds to shift drawer)",
      noCreditTx: "No credit transactions recorded yet.",
      dateCol: "Date",
      typeNotesCol: "Type / Notes",
      paidCol: "Paid (-)",
      itemsCol: "Items",
      totalCol: "Total",
    },
    ownerSummary: {
      title: "Owner Day-End Summary",
      subtitle: "Mobile-first read-only snapshot of daily sales, profit, alerts, and WhatsApp delivery.",
      readOnlyBadge: "Owner Read-Only",
      netSales: "Net Sales",
      grossProfit: "Gross Profit",
      margin: "Margin",
      bills: "Bills",
      discounts: "Discounts",
      paymentsTitle: "Payment Breakdown",
      cashVariance: "Shift Cash Variance",
      returnsVoidsTitle: "Returns & Voids",
      returns: "Returns",
      voids: "Voids",
      alertsTitle: "Stock & Payables Alerts",
      nearExpiry: "Near-Expiry Batches",
      expired: "Expired Batches",
      lowStock: "Low Stock Items",
      overduePayables: "Overdue Supplier Payables",
      duePayables: "Due Soon Payables",
      whatsappTitle: "Daily WhatsApp Cloud Report",
      sendNowBtn: "Send Report Now",
      sendingBtn: "Sending...",
      configuredNote: "WhatsApp Cloud API credentials detected on server.",
      notConfiguredNote: "Set WHATSAPP_CLOUD_TOKEN and WHATSAPP_PHONE_NUMBER_ID in server environment to enable live sending.",
      accessDenied: "This day-end profit summary is strictly restricted to the Owner role.",
      summaryDateAria: "Summary date",
      refreshSummaryAria: "Refresh summary",
      loadingSummary: "Loading summary...",
      recipientLabel: "Recipient",
      scheduleLabel: "Schedule",
      deliveryStatusLabel: "Delivery Status",
      notSetLabel: "Not set",
      onLabel: "(ON)",
      offLabel: "(OFF)",
      lastErrorLabel: "Last error:",
      returnsUnitLabel: "return(s)",
      voidsUnitLabel: "void(s)",
    },
    migration: {
      title: "Go-Live Data Migration Center (Section 11)",
      subtitle: "Download official Excel or CSV templates, preview validation errors, and run atomic imports.",
      cardProductsTitle: "Products + Opening Stock",
      cardProductsDesc: "Bulk import catalog items, barcodes, prices, and initial batch stock.",
      cardSuppliersTitle: "Suppliers + Opening Balance",
      cardSuppliersDesc: "Import distributor profiles, credit terms, and opening payable balances.",
      cardControlledTitle: "Controlled Drugs Opening Balance",
      cardControlledDesc: "Writes opening entries directly to the immutable DRAP Controlled Register.",
      cardControlledNote: "Owner or licensed Pharmacist required",
      cardCustomersTitle: "Customers (Optional)",
      cardCustomersDesc: "Import regular patient contacts, credit limits, and refill notes.",
      excelBtn: "Excel (.xlsx)",
      csvBtn: "CSV",
      uploadLabel: "Upload file for:",
      checkingBtn: "Checking...",
      validatePreviewBtn: "Validate Preview",
      importingBtn: "Importing...",
      commitImportBtn: "Commit Atomic Import",
      rowsLabel: "Rows:",
      validLabel: "Valid:",
      errorsLabel: "Errors:",
      importedLabel: "Imported:",
      downloadErrorCsv: "Download Error Report (.csv)",
      colRow: "Row",
      colField: "Field",
      colError: "Error",
      selectFileError: "Select an .xlsx or .csv file first.",
      templateDownloadError: "Could not download template.",
      templateNetworkError: "Network error downloading template.",
      importNetworkError: "Network error running migration import.",
      productsImportFailed: "Product import failed.",
      validationFailed: "Validation failed — check row errors below.",
      previewCompletePrefix: "Preview complete:",
      validRowsSuffix: "valid row(s).",
      importedPrefix: "Successfully imported",
      rowsSuffix: "row(s).",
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
      customers: "کسٹمرز اور لائلٹی",
      returns: "سیلز ریٹرن",
      controlled: "کنٹرولڈ ڈرگ رجسٹر",
      shifts: "شفٹ اور کیش",
      reports: "رپورٹس سینٹر",
      ownerSummary: "مالک کا روزانہ خلاصہ",
      backups: "بیک اپ اور بحالی",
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
      editRole: "کردار تبدیل",
      saveRole: "کردار محفوظ",
      resetPassword: "پاس ورڈ ری سیٹ",
      newPassword: "نیا پاس ورڈ",
      confirmPassword: "پاس ورڈ تصدیق",
      savePassword: "پاس ورڈ محفوظ",
      passwordHint: "کم از کم 8 حروف، حروف اور ہندسے شامل ہوں",
      passwordMismatch: "پاس ورڈ کی تصدیق مماثل نہیں ہے۔",
      passwordResetDone: "صارف کا پاس ورڈ ری سیٹ اور آڈٹ لاگ میں محفوظ ہو گیا۔",
      roleUpdated: "صارف کا کردار اپڈیٹ اور آڈٹ لاگ میں محفوظ ہو گیا۔",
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
      printerMode: "تھرمل پرنٹر موڈ",
      printerHost: "پرنٹر آئی پی / ونڈوز شیئر نام",
      printerPort: "پرنٹر ٹی سی پی پورٹ",
      autoOpenCashDrawer: "نقد فروخت پر کیش ڈراور خودکار کھولیں",
      testCashDrawer: "کیش ڈراور ٹیسٹ کریں",
      moduleFbr: "ایف بی آر پوس / جی ایس ٹی ہک",
      modulePrescription: "نسخے کی تصویر منسلک کرنے کا ہک",
      moduleCredit: "گاہک ادھار کھاتہ ہک",
      roundingExact: "بالکل درست (2 اعشاریہ)",
      roundingNearest1: "قریبی 1 روپیہ",
      roundingCeil1: "اوپر 1 روپیہ",
      roundingNearest5: "قریبی 5 روپے",
      sectionReorderDeadStock: "اسمارٹ ری آرڈر اور ڈیڈ اسٹاک آٹومیشن",
      reorderSalesPeriodDays: "فروخت کی رفتار مدت (دن)",
      reorderTargetStockDays: "ہدف اسٹاک دن",
      deadStockDays: "ڈیڈ اسٹاک حد (بلا فروخت دن)",
      expiryOrderError: "فالو اپ ایکسپائری الرٹ کے دن بنیادی ایکسپائری الرٹ کے دنوں سے کم ہونے چاہئیں۔",
      whatsappLoyaltyHeading: "روزانہ واٹس ایپ رپورٹ اور لائلٹی",
      sendTestNow: "ابھی ٹیسٹ بھیجیں",
      autoDailySend: "روزانہ خودکار بھیجیں",
      ownerWhatsappNumber: "مالک کا واٹس ایپ نمبر",
      reportTimeLabel: "رپورٹ کا وقت (24h HH:MM)",
      loyaltyPtsLabel: "لائلٹی پوائنٹس / 100 روپے",
      fbrPosIdLabel: "ایف بی آر پوس رجسٹریشن آئی ڈی",
      fbrGstRateLabel: "جی ایس ٹی شرح (%) — 0 سے 25",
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
      nearExpiry15: "پہلا ایکسپائری الرٹ",
      urgentExpiry7: "فوری فالو اپ",
      expiredBlocked: "ایکسپائرڈ (بلاک)",
      supplierPayable: "سپلائر واجب الادا",
      viewInventory: "اسٹاک دیکھیں",
      shiftStatus: "کاؤنٹر شفٹ",
      shiftOpen: "کھلی ہے",
      shiftClosed: "بند ہے",
      todaySales: "آج کی کل فروخت",
      todayReturns: "آج کی واپسی",
      backupAlertTitle: "بیک اپ الرٹ (FR-10.2)",
      backupAlertOpen: "بیک اپ کھولیں",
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
      printLabelsBtn: "بارکوڈ لیبل پرنٹ",
      rackFilterAll: "تمام ریک",
      rackPlaceholder: "مثلاً A-01, B-03",
    },
    inventory: {
      title: "بیچ اسٹاک، اسٹاک ٹیکنگ اور ایکسپائری پلان",
      subtitle: "FEFO بیچ ترتیب، ایکسپائرڈ اسٹاک آٹو بلاک، فزیکل اسٹاک ٹیکنگ، سپلائر کلیمز اور ڈیڈ اسٹاک۔",
      tabAllBatches: "تمام بیچز",
      tabExpiryAlerts: "قریبِ ایکسپائری اور ایکسپائرڈ",
      tabLowStock: "کم اسٹاک الرٹس",
      tabExpiryPlan: "ایکسپائری پلان (آٹومیشن)",
      tabStocktakes: "اسٹاک ٹیکنگ (گنتی)",
      tabExpiryClaims: "ایکسپائری واپسی کلیمز",
      tabDeadStock: "ڈیڈ اسٹاک",
      addOpeningBatch: "اوپننگ بیچ شامل کریں",
      adjustStock: "اسٹاک ایڈجسٹ",
      exportXlsx: "Excel ایکسپورٹ (.xlsx)",
      printPlan: "پرنٹ پلان",
      costAtRisk: "خطرے میں کل لاگت",
      statusExpired: "ایکسپائرڈ · بلاک",
      statusUrgent7d: "فوری فالو اپ",
      statusNear15d: "قریبِ ایکسپائری الرٹ",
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
      tabSmartReorder: "اسمارٹ ری آرڈر",
      tabPurchaseOrders: "پرچیز آرڈرز (PO)",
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
    shifts: {
      title: "شفٹ اور کیش کلوزنگ",
      subtitle: "کاؤنٹر شفٹ کھولیں، کیش ان/آؤٹ درج کریں، ادائیگی کے ذرائع دیکھیں اور کیش فرق چیک کریں۔",
      openShiftTitle: "نئی کاؤنٹر شفٹ کھولیں",
      openingCash: "اوپننگ کیش دراز (PKR)",
      openShiftBtn: "شفٹ کھولیں",
      openingBtn: "کھول رہے ہیں...",
      activeShiftTitle: "فعال کھلی شفٹ",
      openedBy: "کھولنے والا",
      openedAt: "کھلنے کا وقت",
      expectedCash: "متوقع دراز کیش",
      cashInTotal: "کیش ان",
      cashOutTotal: "کیش آؤٹ",
      cashRefundsTotal: "کیش واپسی",
      creditRepaymentsCashTotal: "ادھار وصولی (کیش)",
      cashSalesLabel: "نقد فروخت",
      paymentBreakdown: "ادائیگی کے ذرائع کی تفصیل",
      cashMethod: "کیش",
      cardMethod: "کارڈ",
      jazzcashMethod: "جاز کیش",
      easypaisaMethod: "ایزی پیسہ",
      bankMethod: "بینک / راست",
      recordMovement: "کیش ان / آؤٹ درج کریں",
      movementTypeIn: "کیش ان (+)",
      movementTypeOut: "کیش آؤٹ (-)",
      movementAmount: "رقم (PKR)",
      movementReason: "وجہ",
      saveMovement: "اندراج محفوظ کریں",
      closeShiftTitle: "شفٹ بند کریں اور کیش ملائیں",
      countedCash: "گنا ہوا نقد کیش (PKR)",
      cashDifference: "کیش فرق",
      varianceMatched: "بالکل برابر",
      varianceOver: "اضافی",
      varianceShort: "کم",
      closeShiftBtn: "شفٹ بند کریں",
      printSummary: "شفٹ سمری پرنٹ کریں",
      historyTitle: "بند شدہ شفٹس کا ریکارڈ",
      noHistory: "ابھی کوئی شفٹ بند نہیں ہوئی۔",
      accessBlockedNotice: "شفٹ اور کیش کلوزنگ صرف مالک، فارماسسٹ اور کیشیئر کے لیے ہے۔",
    },
    pos: {
      title: "پوس / کاؤنٹر بلنگ",
      subtitle: "بارکوڈ تلاش، FEFO بیچ، کھلی گولی کی قیمت، اسپلٹ ادائیگی اور ڈریپ کنٹرولڈ دوا کی تصدیق۔",
      tabTerminal: "بلنگ ٹرمینل",
      tabBills: "حالیہ بل اور وائیڈ",
      noOpenShiftWarning: "کوئی کاؤنٹر شفٹ کھلی نہیں ہے۔ بل مکمل کرنے سے پہلے شفٹ کھولیں۔",
      goToShifts: "شفٹس کھولیں",
      quickOpenShift: "فوری شفٹ کھولیں",
      searchPlaceholder: "بارکوڈ اسکین کریں یا دوا، فارمولا، اردو/رومن لکھیں (F2)...",
      shortcutHints:
        "F2 تلاش · ↑/↓ قطار · F4 یونٹ · +/− مقدار · F6 ہولڈ · F7 ہولڈ بل · F8 ڈسکاؤنٹ · Alt+P ادائیگی · Alt+S اسپلٹ · F9 بل مکمل · Esc صاف",
      addBtn: "شامل کریں",
      outOfStock: "اسٹاک ختم",
      substitutesHeading: "دستیاب متبادل ادویات (یکساں فارمولا اور طاقت)",
      addSubstitute: "متبادل شامل کریں",
      cartTitle: "موجودہ بل کارٹ",
      emptyCart: "بل شروع کرنے کے لیے بارکوڈ اسکین کریں یا دوا تلاش کریں۔",
      clearCart: "کارٹ صاف کریں",
      draftRecovered: "بجلی بندش / ری لوڈ کے بعد نامکمل بل بحال کر دیا گیا۔",
      unitCol: "یونٹ",
      batchCol: "FEFO بیچ",
      qtyCol: "تعداد",
      priceCol: "ریٹ (PKR)",
      discCol: "ڈسکاؤنٹ",
      netCol: "کل (PKR)",
      looseDisabledHint: "اس دوا کے لیے کھلی فروخت بند ہے",
      autoFefoLabel: "آٹو FEFO",
      fefoSplitHint: "مقدار ایک بیچ سے زیادہ ہونے پر خودکار FEFO تقسیم لاگو ہوگی۔",
      controlledPanelTitle: "ڈریپ کنٹرولڈ دوا (شیڈول جی) کی لازمی معلومات",
      controlledCashierBlocked: "قانون 5: کیشیئر کنٹرولڈ ادویات فروخت نہیں کر سکتا۔",
      patientName: "مریض کا مکمل نام *",
      patientCnicOrPhone: "مریض شناختی کارڈ / فون",
      doctorName: "ڈاکٹر کا نام *",
      prescriptionRef: "نسخہ نمبر / ریفرنس *",
      subtotal: "کل رقم",
      itemDiscounts: "آئٹم ڈسکاؤنٹ",
      billDiscount: "اضافی بل ڈسکاؤنٹ (PKR)",
      effectiveDiscPct: "کل ڈسکاؤنٹ فیصد",
      roleLimitPct: "کردار کی حد",
      pinOverrideNeeded: "حد سے زیادہ — چیک آؤٹ پر اونر پن درکار ہوگا",
      netPayable: "واجب الادا رقم",
      paymentSection: "ادائیگی وصولی",
      splitPayment: "متعدد ذرائع (Split)",
      addPaymentRow: "طریقہ شامل کریں",
      cashTendered: "وصول شدہ کیش (PKR)",
      changeDue: "بقایا واپسی",
      completeSaleBtn: "بل مکمل اور پرنٹ کریں (F9)",
      processingSale: "محفوظ ہو رہا ہے...",
      drawerOpenedNotice: "کیش دراز کھولنے کا سگنل بھیجا گیا۔",
      recentBillsPlaceholder: "بل نمبر یا مریض کے نام سے تلاش کریں...",
      reprintBtn: "رسید",
      voidBtn: "بل وائیڈ",
      continueWithOwnerPin: "اونر پن کے ساتھ جاری رکھیں",
      voidReasonPrompt: "بل وائیڈ کرنے کی وجہ لکھیں:",
      voidedBadge: "وائیڈ شدہ",
      receiptTitle: "تھرمل رسید کا پیش منظر",
      printReceipt: "رسید پرنٹ کریں (F10)",
      accessBlockedNotice: "کاؤنٹر بلنگ صرف مالک، فارماسسٹ اور کیشیئر کے لیے ہے۔",
    },
    returns: {
      title: "سیلز ریٹرن اور تبدیلی",
      subtitle: "اصل بل تلاش کریں، مکمل پیک یا کھلی گولیاں واپس لیں اور شفٹ سے منسلک رقم واپس کریں۔",
      lookupPlaceholder: "بل نمبر درج کریں (مثلاً BILL-2026-0002)...",
      lookupBtn: "بل تلاش کریں",
      recentCompletedTitle: "حالیہ مکمل بل",
      billSummary: "اصل بل کی تفصیل",
      daysSinceSale: "فروخت کے دن",
      withinPolicy: "پالیسی مدت کے اندر",
      outsidePolicy: "پالیسی مدت سے باہر (اونر پن ضروری)",
      ownerApprovalBanner: "یہ ریٹرن جمع کرتے وقت اونر پن کی منظوری طلب کی جائے گی۔",
      returnQtyLabel: "واپسی تعداد (چھوٹے یونٹس)",
      conditionLabel: "واپس دوا کی حالت",
      conditionSellable: "قابلِ فروخت (اسٹاک میں واپس)",
      conditionNonSellable: "خراب / ناقابلِ فروخت",
      refundMethodLabel: "واپسی کا طریقہ",
      refundCash: "نقد واپسی (کھلی شفٹ سے)",
      refundExchange: "دوا تبدیلی",
      reasonLabel: "واپسی کی وجہ",
      reasonPlaceholder: "مثلاً ڈاکٹر نے دوا تبدیل کر دی",
      estimatedRefund: "متوقع واپسی رقم",
      processReturnBtn: "سیلز ریٹرن محفوظ کریں",
      noShiftForCashWarning: "نقد واپسی کے لیے پہلے شفٹ کھولیں یا تبدیلی منتخب کریں۔",
      previousReturnsTitle: "اس بل پر پچھلی واپسیاں",
      accessBlockedNotice: "سیلز ریٹرن صرف مالک، فارماسسٹ اور کیشیئر کے لیے ہے۔",
    },
    controlled: {
      title: "ڈریپ کنٹرولڈ ڈرگ رجسٹر",
      subtitle: "ڈریپ کنٹرولڈ ڈرگ کمپلائنس رجسٹر، مستقل اوپننگ/کلوزنگ بیلنس اور تصحیح اندراجات۔",
      immutableBanner: "ڈریپ قانون: پرانے اندراجات میں ترمیم یا حذف ممنوع ہے۔ فرق کے لیے تصحیح اندراج شامل کریں۔",
      searchPlaceholder: "بل/جی آر این نمبر، مریض، ڈاکٹر یا بیچ تلاش کریں...",
      allProducts: "تمام کنٹرولڈ ادویات",
      allTypes: "تمام اقسام",
      typeSale: "فروخت",
      typePurchase: "خریداری / جی آر این",
      typeCorrection: "تصحیح اندراج",
      exportXlsx: "Excel ایکسپورٹ (.xlsx)",
      exportPdf: "PDF ایکسپورٹ (.pdf)",
      exportCsv: "CSV ایکسپورٹ (.csv)",
      printRegister: "ڈریپ رجسٹر پرنٹ کریں",
      addCorrectionBtn: "تصحیح شامل کریں",
      correctionModalTitle: "کنٹرولڈ دوا تصحیح اندراج شامل کریں",
      deltaQtyLabel: "مقدار تبدیلی (+/- چھوٹے یونٹس)",
      reasonLabel: "تصحیح کی وجہ (لازمی)",
      saveCorrection: "تصحیح اندراج محفوظ کریں",
      pharmacistPinNotice: "فارماسسٹ تصحیح کے لیے اونر پن کی منظوری ضروری ہے۔",
      noEntries: "فلٹرز کے مطابق کوئی کنٹرولڈ رجسٹر اندراج نہیں ملا۔",
      accessBlockedNotice: "کنٹرولڈ رجسٹر صرف مالک اور فارماسسٹ کے لیے ہے۔",
    },
    reportsCenter: {
      title: "مالی، اسٹاک اور ڈریپ رپورٹس",
      subtitle: "12 بنیادی اور فیز 2 رپورٹس آف لائن PDF، CSV، ایکسل ایکسپورٹ اور صاف A4 پرنٹ کے ساتھ۔",
      fromLabel: "از",
      toLabel: "تا",
      presetToday: "آج",
      preset7d: "گزشتہ 7 دن",
      presetMonth: "اس ماہ",
      presetAll: "مکمل ریکارڈ",
      exportXlsx: "Excel ایکسپورٹ (.xlsx)",
      exportPdf: "PDF ایکسپورٹ (.pdf)",
      exportCsv: "CSV ایکسپورٹ (.csv)",
      printReport: "پرنٹ / PDF",
      fullDataExportBtn: "مکمل اسٹور ڈیٹا ایکسپورٹ (.xlsx)",
      ownerOnlyNotice: "بونس لاگت اور منافع کی رپورٹس صرف مالک کے لیے مختص ہیں۔",
    },
    backups: {
      title: "انکرپٹڈ بیک اپ اور بحالی",
      subtitle: "AES-256-GCM انکرپٹڈ بیک اپ، SHA-256 تصدیق، 30 دن کی تاریخ اور محفوظ بحالی۔",
      healthTitle: "بیک اپ صحت کی صورتحال",
      healthHealthy: "محفوظ — حالیہ تصدیق شدہ بیک اپ موجود ہے",
      healthAlert: "توجہ درکار — بیک اپ الرٹ فعال ہے",
      lastLocal: "آخری مقامی بیک اپ",
      lastCloud: "آخری کلاؤڈ بیک اپ",
      retentionNote: "گزشتہ 30 دن کا ریکارڈ محفوظ رہتا ہے",
      createLocalBtn: "انکرپٹڈ بیک اپ بنائیں اور ڈاؤن لوڈ کریں",
      createCloudBtn: "کلاؤڈ انکرپٹڈ بیک اپ",
      simulateFailBtn: "بیک اپ فیل الرٹ ٹیسٹ",
      passphraseLabel: "اختیاری انکرپشن پاس ورڈ",
      passphrasePlaceholder: "خالی چھوڑیں تو سرور کلید استعمال ہوگی",
      restoreTitle: "انکرپٹڈ بیک اپ سے بحالی (.enc.json)",
      uploadFileLabel: ".enc.json بیک اپ فائل منتخب کریں",
      verifyPreviewBtn: "ڈیکرپٹ اور چیک سم تصدیق",
      confirmRestoreBtn: "مکمل ڈیٹا بحال کریں",
      historyTitle: "30 دن کی بیک اپ تاریخ",
      noHistory: "گزشتہ 30 دن میں کوئی بیک اپ ریکارڈ نہیں ہے۔",
      downloadFile: "ڈاؤن لوڈ",
      accessBlockedNotice: "بیک اپ اور بحالی صرف مالک اور سسٹم ایڈمن کے لیے ہے۔",
    },
    heldBills: {
      holdBtn: "بل ہولڈ (F6)",
      heldDrawerBtn: "ہولڈ بل (F7)",
      modalTitle: "ہولڈ شدہ بل",
      empty: "اس وقت کوئی بل ہولڈ نہیں ہے۔",
      labelPlaceholder: "مریض کا نام یا کاؤنٹر نوٹ (اختیاری)",
      confirmHoldBtn: "بل ہولڈ کریں",
      resumeBtn: "بحال کریں",
      discardBtn: "ختم کریں",
      discardConfirm: "کیا یہ ہولڈ شدہ بل مستقل ختم کرنا ہے؟ یہ آڈٹ لاگ میں درج ہوگا۔",
      warningsTitle: "لائیو اسٹاک چیک نوٹس:",
      heldNotice: "بل اسٹاک کٹوتی کے بغیر ہولڈ کر دیا گیا۔",
    },
    customers: {
      title: "کسٹمرز اور مستقل دوائیں",
      subtitle: "فون نمبر سے تلاش، شوگر/بلڈ پریشر کی دوائیں، خریداری تاریخ اور لائلٹی پوائنٹس۔",
      searchPlaceholder: "نام یا فون سے تلاش کریں (مثلاً 03001234567)",
      addBtn: "نیا کسٹمر",
      nameLabel: "کسٹمر / مریض کا نام",
      phoneLabel: "موبائل فون",
      notesLabel: "مستقل دواؤں کے نوٹس",
      saveBtn: "محفوظ کریں",
      cancelBtn: "منسوخ",
      loyaltyPoints: "لائلٹی پوائنٹس",
      visits: "بلز",
      totalSpent: "کل خریداری",
      regularMedsTitle: "مستقل اور بار بار لی گئی دوائیں",
      noRegularMeds: "ابھی کوئی مستقل دوائیں نہیں۔ مکمل بلز خودکار ظاہر ہوں گے۔",
      sendToPos: "پوس میں بھیجیں",
      historyTitle: "خریداری کی تاریخ",
      noHistory: "ابھی کوئی بل منسلک نہیں ہے۔",
      editNotesTitle: "مستقل دواؤں کے نوٹس",
      saveNotesBtn: "نوٹس محفوظ کریں",
      walkInBadge: "واک ان",
      chronicBadge: "مستقل/دائمی",
      attachLabel: "کسٹمر (اختیاری — عام واک ان)",
      quickAddBtn: "نیا شامل",
      clearCustomer: "واک ان",
      loading: "لوڈ ہو رہا ہے...",
      selectCustomerPrompt: "مستقل دوائیں اور خریداری کی تاریخ دیکھنے کے لیے کسٹمر منتخب کریں۔",
      creditLedgerTitle: "ادھار کھاتہ",
      cashShiftDrawerOption: "نقد (شفٹ دراز میں شامل)",
      noCreditTx: "ابھی کوئی ادھار لین دین درج نہیں ہے۔",
      dateCol: "تاریخ",
      typeNotesCol: "قسم / تفصیل",
      paidCol: "وصول (-)",
      itemsCol: "اشیاء",
      totalCol: "کل",
    },
    ownerSummary: {
      title: "مالک کا روزانہ خلاصہ",
      subtitle: "موبائل فرینڈلی ریڈ اونلی رپورٹ: فروخت، منافع، الرٹس اور واٹس ایپ سٹیٹس۔",
      readOnlyBadge: "صرف مالک کے لیے",
      netSales: "خالص فروخت",
      grossProfit: "مجموعی منافع",
      margin: "مارجن",
      bills: "بلز",
      discounts: "ڈسکاؤنٹ",
      paymentsTitle: "ادائیگی کی تفصیل",
      cashVariance: "شفٹ کیش فرق",
      returnsVoidsTitle: "واپسی اور کینسل بل",
      returns: "واپسی",
      voids: "کینسل",
      alertsTitle: "اسٹاک اور سپلائر الرٹس",
      nearExpiry: "قریب ایکسپائر بیچز",
      expired: "ایکسپائر بیچز",
      lowStock: "کم اسٹاک",
      overduePayables: "زائد المیعاد واجبات",
      duePayables: "قریب واجبات",
      whatsappTitle: "روزانہ واٹس ایپ کلاؤڈ رپورٹ",
      sendNowBtn: "ابھی رپورٹ بھیجیں",
      sendingBtn: "بھیجا جا رہا ہے...",
      configuredNote: "سرور پر واٹس ایپ کلاؤڈ اے پی آئی سیٹ اپ موجود ہے۔",
      notConfiguredNote: "لائیو بھیجنے کے لیے سرور میں WHATSAPP_CLOUD_TOKEN اور WHATSAPP_PHONE_NUMBER_ID سیٹ کریں۔",
      accessDenied: "یہ منافع اور روزانہ خلاصہ صرف مالک کے لیے ہے۔",
      summaryDateAria: "خلاصے کی تاریخ",
      refreshSummaryAria: "خلاصہ تازہ کریں",
      loadingSummary: "خلاصہ لوڈ ہو رہا ہے...",
      recipientLabel: "وصول کنندہ",
      scheduleLabel: "شیڈول",
      deliveryStatusLabel: "ترسیل کی حیثیت",
      notSetLabel: "مقرر نہیں",
      onLabel: "(آن)",
      offLabel: "(آف)",
      lastErrorLabel: "آخری خرابی:",
      returnsUnitLabel: "واپسی",
      voidsUnitLabel: "کینسل",
    },
    migration: {
      title: "گو لائیو ڈیٹا مائیگریشن سینٹر (سیکشن 11)",
      subtitle: "آفیشل ایکسل یا سی ایس وی ٹیمپلیٹس ڈاؤن لوڈ کریں، غلطیاں چیک کریں اور محفوظ امپورٹ کریں۔",
      cardProductsTitle: "مصنوعات + ابتدائی اسٹاک",
      cardProductsDesc: "آئٹمز، بارکوڈز، قیمتیں اور ابتدائی بیچ اسٹاک ایک ساتھ امپورٹ کریں۔",
      cardSuppliersTitle: "سپلائرز + ابتدائی بیلنس",
      cardSuppliersDesc: "ڈسٹری بیوٹر پروفائل، ادھار شرائط اور ابتدائی واجبات امپورٹ کریں۔",
      cardControlledTitle: "کنٹرولڈ ادویات کا ابتدائی بیلنس",
      cardControlledDesc: "ڈریپ کنٹرولڈ رجسٹر میں براہ راست ابتدائی اندراجات محفوظ کرتا ہے۔",
      cardControlledNote: "مالک یا لائسنس یافتہ فارماسسٹ درکار",
      cardCustomersTitle: "کسٹمرز (اختیاری)",
      cardCustomersDesc: "باقاعدہ مریضوں کے رابطے، ادھار حد اور نوٹس امپورٹ کریں۔",
      excelBtn: "ایکسل (.xlsx)",
      csvBtn: "CSV",
      uploadLabel: "فائل اپ لوڈ کریں برائے:",
      checkingBtn: "چیک ہو رہا ہے...",
      validatePreviewBtn: "پری ویو چیک کریں",
      importingBtn: "امپورٹ ہو رہا ہے...",
      commitImportBtn: "محفوظ امپورٹ مکمل کریں",
      rowsLabel: "قطاریں:",
      validLabel: "درست:",
      errorsLabel: "غلطیاں:",
      importedLabel: "امپورٹ شدہ:",
      downloadErrorCsv: "غلطیوں کی رپورٹ ڈاؤن لوڈ کریں (.csv)",
      colRow: "قطار",
      colField: "فیلڈ",
      colError: "خرابی",
      selectFileError: "پہلے .xlsx یا .csv فائل منتخب کریں۔",
      templateDownloadError: "ٹیمپلیٹ ڈاؤن لوڈ نہیں ہو سکا۔",
      templateNetworkError: "ٹیمپلیٹ ڈاؤن لوڈ کرنے میں نیٹ ورک خرابی۔",
      importNetworkError: "ڈیٹا امپورٹ کرنے میں نیٹ ورک خرابی۔",
      productsImportFailed: "مصنوعات کا امپورٹ ناکام ہوا۔",
      validationFailed: "تصدیق ناکام ہوئی — نیچے قطار کی غلطیاں دیکھیں۔",
      previewCompletePrefix: "پری ویو مکمل:",
      validRowsSuffix: "درست قطاریں۔",
      importedPrefix: "کامیابی سے امپورٹ ہوئیں",
      rowsSuffix: "قطاریں۔",
    },
  },
};
