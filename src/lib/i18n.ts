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
  navGroups: {
    counter: string;
    stockAndBuying: string;
    recordsAndPeople: string;
    admin: string;
  };
  header: {
    signOut: string;
    testOwnerPin: string;
    sessionExpiresIn: string;
    languageToggle: string;
    lightMode: string;
    darkMode: string;
    shiftOpen: string;
    shiftClosed: string;
    collapseSidebar: string;
    expandSidebar: string;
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
    quickActionsTitle: string;
    actionNewBill: string;
    actionAddStock: string;
    actionExpiryPlan: string;
    actionManageShift: string;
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
    appTitle: "Sherwani Drugs House",
    appSubtitle: "Counter Billing, Stock & DRAP Register",
    nav: {
      overview: "Home Dashboard",
      users: "Staff & Permissions",
      settings: "Shop Settings",
      auditLog: "Activity History",
      upcomingGroup: "Planned Modules",
      products: "Medicines",
      inventory: "Stock & Expiry",
      suppliers: "Suppliers",
      purchases: "Purchases (GRN)",
      pos: "Counter Billing",
      customers: "Customers",
      returns: "Returns",
      controlled: "Controlled Register",
      shifts: "Shifts & Cash",
      reports: "Reports",
      ownerSummary: "Owner Summary",
      backups: "Backups",
      plannedLabel: "Upcoming",
    },
    navGroups: {
      counter: "Counter",
      stockAndBuying: "Stock & Buying",
      recordsAndPeople: "Records & People",
      admin: "Admin",
    },
    header: {
      signOut: "Sign Out",
      testOwnerPin: "Owner PIN Check",
      sessionExpiresIn: "Session",
      languageToggle: "اردو",
      lightMode: "Light",
      darkMode: "Dark",
      shiftOpen: "Shift Open",
      shiftClosed: "No Shift Open",
      collapseSidebar: "Collapse sidebar",
      expandSidebar: "Expand sidebar",
    },
    roles: {
      owner: "Owner",
      pharmacist: "Pharmacist",
      cashier: "Cashier",
      admin: "Admin",
    },
    auth: {
      heading: "Sign In",
      subheading: "Enter your username and password to open the shop counter.",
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
      title: "Dashboard",
      subtitle: "Daily sales, stock alerts, active shift, and quick access for your role.",
      pharmacyProfile: "Shop Details",
      complianceRules: "Store Rules & Alerts",
      yourPermissions: "What Your Account Can Do",
      licenseNo: "Drug Sale License",
      currency: "Currency",
      expiryWindows: "Expiry Alerts",
      returnWindow: "Return Limit",
      discountCaps: "Discount Limits",
      receiptFormat: "Receipt Size",
      p2Hooks: "Extra Features",
      enabled: "On",
      disabled: "Off",
      daysUnit: "days",
      allowed: "Allowed",
      restricted: "Blocked",
      pinOverrideRequired: "Owner PIN Required",
      testPinModalTitle: "Check Owner PIN",
      testPinModalDesc: "Test the Owner PIN approval window. Every approval is saved in Activity History.",
      openPinTest: "Check Owner PIN",
      quickActionsTitle: "Quick Actions",
      actionNewBill: "New Bill",
      actionAddStock: "Add Stock / Purchase",
      actionExpiryPlan: "Expiry Plan",
      actionManageShift: "Close / Manage Shift",
    },
    users: {
      title: "Staff & Permissions",
      subtitle: "Manage staff logins, pharmacist license numbers, the Owner PIN, and who can do what.",
      createUser: "Add Staff Member",
      updateOwnerPin: "Change Owner PIN",
      name: "Full Name",
      username: "Username",
      password: "Password",
      role: "Role",
      licenseNo: "Pharmacist License No.",
      status: "Status",
      active: "Active",
      inactive: "Disabled",
      actions: "Actions",
      activate: "Enable",
      deactivate: "Disable",
      editRole: "Change Role",
      saveRole: "Save Role",
      resetPassword: "Reset Password",
      newPassword: "New Password",
      confirmPassword: "Confirm Password",
      savePassword: "Save Password",
      passwordHint: "At least 8 characters with letters and numbers",
      passwordMismatch: "Both passwords do not match.",
      passwordResetDone: "Password updated and saved in Activity History.",
      roleUpdated: "Role updated and saved in Activity History.",
      saveUser: "Add Staff Member",
      cancel: "Cancel",
      newOwnerPin: "New Owner PIN (4–8 digits)",
      confirmPin: "Confirm PIN",
      savePin: "Save PIN",
      pinSaved: "Owner PIN updated and saved in Activity History.",
      permissionsTitle: "Role Permissions",
      permissionsSubtitle: "Safety rules stay locked: only the Owner can change MRP/prices, and cashiers cannot sell controlled medicines.",
      complianceLocked: "Locked",
      accessDeniedTitle: "Restricted Area",
      accessDeniedDesc: "Only the Owner or Admin can manage staff accounts and shop settings.",
    },
    settings: {
      title: "Shop Settings",
      subtitle: "Set shop name, license details, expiry alerts, discount limits, printer setup, and optional features.",
      saveSettings: "Save Settings",
      saving: "Saving...",
      savedMessage: "Settings saved.",
      sectionIdentity: "Shop Name & License",
      sectionCompliance: "Safety Rules, Alerts & Pricing",
      sectionHardware: "Receipt Printer & Language",
      sectionP2Modules: "Optional Extra Features",
      shopName: "Shop Name",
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
      moduleFbr: "FBR Tax / GST Billing",
      modulePrescription: "Prescription Photo Uploads",
      moduleCredit: "Customer Credit (Udhaar) Account",
      roundingExact: "Exact (2 decimals)",
      roundingNearest1: "Nearest Rs. 1",
      roundingCeil1: "Round up to Rs. 1",
      roundingNearest5: "Nearest Rs. 5",
      sectionReorderDeadStock: "Reorder & Slow-Moving Stock Alerts",
      reorderSalesPeriodDays: "Past Sales Window (Days)",
      reorderTargetStockDays: "Stock Needed to Cover (Days)",
      deadStockDays: "Slow-Moving Alert After (Idle Days)",
      expiryOrderError: "Follow-up expiry alert days must be less than first expiry alert days.",
      whatsappLoyaltyHeading: "Daily WhatsApp Summary & Loyalty Points",
      sendTestNow: "Send Test Message",
      autoDailySend: "Send Automatically Every Day",
      ownerWhatsappNumber: "Owner WhatsApp Number",
      reportTimeLabel: "Send Time (24h HH:MM)",
      loyaltyPtsLabel: "Loyalty Points per Rs. 100",
      fbrPosIdLabel: "FBR POS ID",
      fbrGstRateLabel: "GST Rate (%) — 0 to 25",
    },
    audit: {
      title: "Activity History",
      subtitle: "Permanent record of sign-ins, settings edits, role changes, and Owner PIN approvals.",
      immutableNotice: "Protected History — entries cannot be edited or deleted.",
      searchPlaceholder: "Search user, action, reason, or details...",
      allRoles: "All Roles",
      allActions: "All Actions",
      timestamp: "Date & Time",
      actor: "User & Role",
      action: "Action",
      entity: "Record",
      changeDiff: "Before → After",
      overrideBy: "Approved By",
      reason: "Reason",
      noEntries: "No matching history entries found.",
      refresh: "Refresh",
    },
    pinModal: {
      title: "Owner PIN Required",
      subtitle: "Enter the Owner PIN and a short reason. This approval will be saved in Activity History.",
      actionLabel: "Action",
      pinLabel: "Owner PIN",
      reasonLabel: "Reason",
      reasonPlaceholder: "e.g., Extra discount approved for regular customer",
      verifyButton: "Approve & Continue",
      verifying: "Checking...",
      cancel: "Cancel",
      invalidPin: "Incorrect Owner PIN. Please try again.",
      reasonRequired: "Please enter a short reason first.",
    },
    upcoming: {
      title: "Coming Soon",
      description: "This feature is planned for a future update.",
      schemaReady: "Ready for future update",
    },
    overviewCounts: {
      activeSkus: "Active Medicines",
      lowStock: "Low Stock",
      nearExpiry15: "Expiring Soon",
      urgentExpiry7: "Urgent Expiry",
      expiredBlocked: "Expired (Blocked)",
      supplierPayable: "Supplier Due",
      viewInventory: "View Stock",
      shiftStatus: "Counter Shift",
      shiftOpen: "Open",
      shiftClosed: "Closed",
      todaySales: "Today's Sales",
      todayReturns: "Today's Returns",
      backupAlertTitle: "Backup Needs Attention",
      backupAlertOpen: "Open Backups",
    },
    products: {
      title: "Medicines & Alternatives",
      subtitle: "Add medicines, barcodes, pack sizes, MRP prices, shelf racks, and Urdu/Roman search words.",
      addProduct: "Add Medicine",
      bulkImport: "Import Excel / CSV",
      searchPlaceholder: "Search brand, formula, barcode, or Urdu/Roman (e.g. bukhar, بخار)...",
      allCategories: "All Categories",
      controlledFilter: "Controlled",
      rxFilter: "Prescription Only",
      lowStockFilter: "Low Stock",
      brandCol: "Medicine & Formula",
      categoryCol: "Category & Rack",
      unitsCol: "Pack Size",
      pricingCol: "MRP & Price (Rs.)",
      stockCol: "In Stock",
      flagsCol: "Rules",
      actionsCol: "Actions",
      substitutesBtn: "Alternatives",
      editBtn: "Edit",
      priceHistoryBtn: "Price History",
      ownerOnlyPriceLock: "Only the Owner can change MRP and selling prices.",
      noProducts: "No medicines matched your search.",
      substitutesTitle: "Same Formula Alternatives",
      noSubstitutes: "No other medicines found with the same formula and strength.",
      priceHistoryTitle: "Price Change History",
      noPriceHistory: "No price changes recorded yet.",
      importTitle: "Import Medicines & Opening Stock",
      downloadXlsx: "Download Excel Template",
      downloadCsv: "Download CSV Template",
      uploadLabel: "Upload .xlsx or .csv file",
      validateFile: "Check File",
      confirmImport: "Import Valid Rows",
      downloadErrorCsv: "Download Error List (.csv)",
      printLabelsBtn: "Print Labels",
      rackFilterAll: "All Racks",
      rackPlaceholder: "e.g., A-01, B-03",
    },
    inventory: {
      title: "Stock & Expiry",
      subtitle: "Track batches, block expired stock automatically, run stock counts, and manage supplier expiry returns.",
      tabAllBatches: "All Batches",
      tabExpiryAlerts: "Near Expiry & Expired",
      tabLowStock: "Low Stock",
      tabExpiryPlan: "Expiry Action Plan",
      tabStocktakes: "Stock Count",
      tabExpiryClaims: "Expiry Claims",
      tabDeadStock: "Slow-Moving Stock",
      addOpeningBatch: "Add Stock",
      adjustStock: "Adjust Stock",
      exportXlsx: "Export Excel",
      printPlan: "Print Plan",
      costAtRisk: "Stock Value at Risk",
      statusExpired: "Expired · Blocked",
      statusUrgent7d: "Urgent Expiry",
      statusNear15d: "Expiring Soon",
      statusHealthy: "Good",
      actionReturnSupplier: "Return to Supplier",
      actionDiscountSale: "Sell at Discount",
      actionCounterFront: "Sell First at Counter",
      adjustModalTitle: "Adjust Stock",
      pharmacistPinNotice: "Pharmacist stock adjustments need Owner PIN approval and are saved in Activity History.",
      cashierBlockedNotice: "Only the Owner and Pharmacist can adjust stock.",
    },
    suppliers: {
      title: "Suppliers & Payments",
      subtitle: "Manage distributor contacts, credit terms, due-date reminders, balances, and payment history.",
      tabDirectory: "All Suppliers",
      tabReminders: "Payment Due Soon",
      tabLedger: "Account History",
      addSupplier: "Add Supplier",
      editSupplier: "Edit Supplier",
      recordPayment: "Record Payment",
      name: "Supplier Name",
      phone: "Phone",
      address: "Address",
      creditDays: "Credit Days",
      expiryReturnDays: "Expiry Return Days",
      openingBalance: "Opening Balance (Rs.)",
      currentBalance: "Amount Due (Rs.)",
      overdueLabel: "Overdue",
      dueTodayLabel: "Due Today",
      dueSoonLabel: "Due in 3 Days",
      noReminders: "No supplier payments are due in the next 3 days.",
      noSuppliers: "No suppliers added yet.",
      noLedger: "No payments or bills recorded yet.",
      accessBlockedNotice: "Only the Owner and Pharmacist can view suppliers and payments.",
      paymentMethodCash: "Cash",
      paymentMethodBank: "Bank / Raast",
      paymentMethodCheque: "Cheque",
    },
    purchases: {
      title: "Purchases (GRN) & Returns",
      subtitle: "Enter supplier bills with bonus pieces, check MRP changes, update stock, and handle supplier returns.",
      tabNewGrn: "New Purchase Bill (GRN)",
      tabHistory: "Saved Bills",
      tabReturns: "Supplier Returns",
      tabSmartReorder: "Suggested Orders",
      tabPurchaseOrders: "Purchase Orders",
      postGrn: "Save Bill & Add Stock",
      addLine: "Add Medicine",
      recordReturn: "Record Return",
      supplier: "Supplier",
      invoiceNo: "Supplier Bill No.",
      invoiceDate: "Bill Date",
      dueDate: "Payment Due Date",
      salesTax: "Sales Tax (Rs.)",
      advanceTax: "Advance Tax (Rs.)",
      paidQty: "Paid Qty",
      bonusQty: "Bonus (Free) Qty",
      unitLevel: "Unit",
      rate: "Rate (Rs.)",
      tradeDiscPct: "Trade Disc %",
      bonusCost: "Actual cost per piece (after bonus)",
      mrpChangedWarning: "MRP is different from saved medicine price",
      syncMrpOwner: "Update saved MRP",
      syncMrpPin: "Update MRP (Owner PIN)",
      controlledGrnNotice: "Controlled medicines are automatically added to the Controlled Medicine Register.",
      immutableNotice: "Saved purchase bills cannot be edited or deleted. Use Supplier Returns to correct stock.",
      noPurchases: "No purchase bills saved yet.",
      noReturns: "No supplier returns recorded yet.",
      accessBlockedNotice: "Only the Owner and Pharmacist can enter purchases and supplier returns.",
    },
    shifts: {
      title: "Shifts & Cash",
      subtitle: "Start a counter shift, record cash in/out, see payment totals, and count closing cash.",
      openShiftTitle: "Start Counter Shift",
      openingCash: "Starting Drawer Cash (Rs.)",
      openShiftBtn: "Start Shift",
      openingBtn: "Starting...",
      activeShiftTitle: "Current Open Shift",
      openedBy: "Started By",
      openedAt: "Started At",
      expectedCash: "Expected Cash in Drawer",
      cashInTotal: "Cash In",
      cashOutTotal: "Cash Out",
      cashRefundsTotal: "Cash Refunds",
      creditRepaymentsCashTotal: "Credit Payments (Cash)",
      cashSalesLabel: "Cash Sales",
      paymentBreakdown: "Sales by Payment Method",
      cashMethod: "Cash",
      cardMethod: "Card",
      jazzcashMethod: "JazzCash",
      easypaisaMethod: "Easypaisa",
      bankMethod: "Bank / Raast",
      recordMovement: "Add Cash In / Out",
      movementTypeIn: "Cash In (+)",
      movementTypeOut: "Cash Out (-)",
      movementAmount: "Amount (Rs.)",
      movementReason: "Reason",
      saveMovement: "Save Cash Entry",
      closeShiftTitle: "Close Shift & Count Cash",
      countedCash: "Counted Cash (Rs.)",
      cashDifference: "Cash difference",
      varianceMatched: "Balanced",
      varianceOver: "Extra",
      varianceShort: "Short",
      closeShiftBtn: "Close Shift",
      printSummary: "Print Summary",
      historyTitle: "Closed Shifts",
      noHistory: "No closed shifts yet.",
      accessBlockedNotice: "Shifts and cash closing are available to Owner, Pharmacist, and Cashier accounts.",
    },
    pos: {
      title: "Counter Billing",
      subtitle: "Fast barcode billing with automatic oldest-expiry batch selection, loose tablet sales, and split payments.",
      tabTerminal: "New Bill",
      tabBills: "Recent Bills",
      noOpenShiftWarning: "Please start a shift before making bills.",
      goToShifts: "Go to Shifts",
      quickOpenShift: "Quick Start Shift",
      searchPlaceholder: "Scan barcode or search medicine, formula, Urdu/Roman (F2)...",
      shortcutHints:
        "F2 Search · ↑/↓ Move · F4 Unit · +/− Qty · F6 Hold · F7 Held · F8 Discount · Alt+P Payment · Alt+S Split · F9 Save Bill · Esc Clear",
      addBtn: "Add",
      outOfStock: "Out of stock",
      substitutesHeading: "Same Formula Alternatives",
      addSubstitute: "Add Alternative",
      cartTitle: "Current Bill",
      emptyCart: "Scan a barcode or search a medicine to start a bill.",
      clearCart: "Clear Bill",
      draftRecovered: "Your unfinished bill was recovered after reload or power cut.",
      unitCol: "Unit",
      batchCol: "Batch (Expiry)",
      qtyCol: "Qty",
      priceCol: "Price (Rs.)",
      discCol: "Disc (Rs.)",
      netCol: "Total (Rs.)",
      looseDisabledHint: "Loose piece sale is turned off for this medicine",
      autoFefoLabel: "Auto-pick oldest expiry",
      fefoSplitHint: "Quantity spans more than one batch — oldest expiry batches will be used first.",
      controlledPanelTitle: "Controlled Medicine Details (Required)",
      controlledCashierBlocked: "Cashiers cannot sell controlled medicines. Ask a Pharmacist or Owner.",
      patientName: "Patient Name *",
      patientCnicOrPhone: "CNIC or Phone",
      doctorName: "Doctor Name *",
      prescriptionRef: "Prescription No. *",
      subtotal: "Subtotal",
      itemDiscounts: "Item Discounts",
      billDiscount: "Extra Bill Discount (Rs.)",
      effectiveDiscPct: "Total Discount",
      roleLimitPct: "Your Limit",
      pinOverrideNeeded: "Above your limit — Owner PIN needed to finish bill",
      netPayable: "Amount to Pay",
      paymentSection: "Payment",
      splitPayment: "Split Payment",
      addPaymentRow: "Add Method",
      cashTendered: "Cash Received (Rs.)",
      changeDue: "Change to Return",
      completeSaleBtn: "Create Bill & Print (F9)",
      processingSale: "Saving...",
      drawerOpenedNotice: "Cash drawer opened.",
      recentBillsPlaceholder: "Search bill number or patient name...",
      reprintBtn: "Receipt",
      voidBtn: "Cancel Bill",
      continueWithOwnerPin: "Approve with Owner PIN",
      voidReasonPrompt: "Reason for cancelling this bill (at least 3 characters):",
      voidedBadge: "CANCELLED",
      receiptTitle: "Receipt Preview",
      printReceipt: "Print Receipt (F10)",
      accessBlockedNotice: "Counter billing is available to Owner, Pharmacist, and Cashier accounts.",
    },
    returns: {
      title: "Customer Returns",
      subtitle: "Find a bill, return full packs or loose pieces, mark item condition, and refund or exchange.",
      lookupPlaceholder: "Enter bill number (e.g. BILL-2026-0002)...",
      lookupBtn: "Find Bill",
      recentCompletedTitle: "Recent Bills",
      billSummary: "Original Bill",
      daysSinceSale: "Days Since Sale",
      withinPolicy: "Inside Return Window",
      outsidePolicy: "Past Return Window (Owner PIN Needed)",
      ownerApprovalBanner: "Owner PIN approval will be asked when you process this return.",
      returnQtyLabel: "Return Qty (Loose units)",
      conditionLabel: "Item Condition",
      conditionSellable: "Good (Return to Stock)",
      conditionNonSellable: "Damaged / Not for Sale Stock",
      refundMethodLabel: "Refund Method",
      refundCash: "Cash Refund (Open Shift)",
      refundExchange: "Exchange Medicine",
      reasonLabel: "Reason for Return",
      reasonPlaceholder: "e.g., Doctor changed medicine / extra strips",
      estimatedRefund: "Refund Amount",
      processReturnBtn: "Process Return",
      noShiftForCashWarning: "Start a shift first for a cash refund, or choose Exchange.",
      previousReturnsTitle: "Earlier Returns on This Bill",
      accessBlockedNotice: "Returns are available to Owner, Pharmacist, and Cashier accounts.",
    },
    controlled: {
      title: "Controlled Medicine Register",
      subtitle: "Printable DRAP register with running stock balances and linked correction entries.",
      immutableBanner: "Old entries cannot be edited or deleted. Use Add Correction to fix any stock difference.",
      searchPlaceholder: "Search bill, patient, doctor, or batch...",
      allProducts: "All Controlled Medicines",
      allTypes: "All Entries",
      typeSale: "Sale",
      typePurchase: "Purchase Bill (GRN)",
      typeCorrection: "Correction",
      exportXlsx: "Export Excel",
      exportPdf: "Export PDF",
      exportCsv: "Export CSV",
      printRegister: "Print Register",
      addCorrectionBtn: "Add Correction",
      correctionModalTitle: "Controlled Medicine Register — Add Correction",
      deltaQtyLabel: "Change (+/- Loose unit)",
      reasonLabel: "Reason (Required)",
      saveCorrection: "Save Correction",
      pharmacistPinNotice: "Pharmacist corrections need Owner PIN approval and are saved permanently.",
      noEntries: "No register entries matched your search.",
      accessBlockedNotice: "Only the Owner and Pharmacist can open the Controlled Medicine Register.",
    },
    reportsCenter: {
      title: "Reports",
      subtitle: "Daily sales, stock, expiry, supplier, and tax reports with Excel, PDF, and CSV downloads.",
      fromLabel: "From",
      toLabel: "To",
      presetToday: "Today",
      preset7d: "Last 7 Days",
      presetMonth: "This Month",
      presetAll: "All Time",
      exportXlsx: "Export Excel",
      exportPdf: "Export PDF",
      exportCsv: "Export CSV",
      printReport: "Print / PDF",
      fullDataExportBtn: "Export All Shop Data (.xlsx)",
      ownerOnlyNotice: "Cost and profit reports are visible only to the Owner.",
    },
    backups: {
      title: "Backups",
      subtitle: "Protected daily backups, download copies, 30-day history, and safe restore.",
      healthTitle: "Backup Status",
      healthHealthy: "Protected — Recent backup saved",
      healthAlert: "Action Needed — Backup alert is active",
      lastLocal: "Last Local Backup",
      lastCloud: "Last Cloud Backup",
      retentionNote: "Keeps the latest 30 days of backup history",
      createLocalBtn: "Download Backup",
      createCloudBtn: "Upload Cloud Backup",
      simulateFailBtn: "Test Alert",
      passphraseLabel: "Optional Backup Password",
      passphrasePlaceholder: "Leave blank to use the shop recovery key",
      restoreTitle: "Restore Backup (.enc.json)",
      uploadFileLabel: "Choose backup file (.enc.json)",
      verifyPreviewBtn: "Check Backup File",
      confirmRestoreBtn: "Restore Backup",
      historyTitle: "Recent Backups (30 Days)",
      noHistory: "No backups saved in the last 30 days.",
      downloadFile: "Download",
      accessBlockedNotice: "Only the Owner or Admin can manage backups and restore data.",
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
      title: "Import Existing Data",
      subtitle: "Download an Excel or CSV template, check for errors, and import your shop records safely.",
      cardProductsTitle: "Medicines + Opening Stock",
      cardProductsDesc: "Import medicine names, barcodes, prices, search words, and starting batch stock.",
      cardSuppliersTitle: "Suppliers + Opening Balance",
      cardSuppliersDesc: "Import distributor details, credit days, and starting balances due.",
      cardControlledTitle: "Controlled Medicines Opening Stock",
      cardControlledDesc: "Adds starting entries directly to the Controlled Medicine Register.",
      cardControlledNote: "Owner or licensed Pharmacist required",
      cardCustomersTitle: "Customers (Optional)",
      cardCustomersDesc: "Import regular customer contacts, credit limits, and refill notes.",
      excelBtn: "Excel (.xlsx)",
      csvBtn: "CSV",
      uploadLabel: "Upload file for:",
      checkingBtn: "Checking...",
      validatePreviewBtn: "Check File",
      importingBtn: "Importing...",
      commitImportBtn: "Import Data",
      rowsLabel: "Rows:",
      validLabel: "Ready:",
      errorsLabel: "Issues:",
      importedLabel: "Imported:",
      downloadErrorCsv: "Download Error List (.csv)",
      colRow: "Row",
      colField: "Column",
      colError: "Issue",
      selectFileError: "Please choose an .xlsx or .csv file first.",
      templateDownloadError: "Could not download the template.",
      templateNetworkError: "Connection error while downloading the template.",
      importNetworkError: "Connection error while importing data.",
      productsImportFailed: "Could not import medicines.",
      validationFailed: "Please fix the row issues shown below.",
      previewCompletePrefix: "File checked:",
      validRowsSuffix: "row(s) ready to import.",
      importedPrefix: "Imported",
      rowsSuffix: "row(s).",
    },
  },
  ur: {
    appTitle: "شیروانی ڈرگز ہاؤس",
    appSubtitle: "کاؤنٹر بلنگ، اسٹاک اور ڈریپ رجسٹر",
    nav: {
      overview: "ڈیش بورڈ",
      users: "عملہ اور اختیارات",
      settings: "دکان سیٹنگز",
      auditLog: "سرگرمی کی تاریخ",
      upcomingGroup: "آئندہ ماڈیولز",
      products: "ادویات",
      inventory: "اسٹاک اور ایکسپائری",
      suppliers: "سپلائرز",
      purchases: "خریداری بل (GRN)",
      pos: "کاؤنٹر بلنگ",
      customers: "کسٹمرز",
      returns: "واپسی",
      controlled: "کنٹرولڈ رجسٹر",
      shifts: "شفٹ اور کیش",
      reports: "رپورٹس",
      ownerSummary: "مالک کا خلاصہ",
      backups: "بیک اپ",
      plannedLabel: "آئندہ",
    },
    navGroups: {
      counter: "کاؤنٹر",
      stockAndBuying: "اسٹاک اور خریداری",
      recordsAndPeople: "ریکارڈ اور افراد",
      admin: "انتظامیہ",
    },
    header: {
      signOut: "لاگ آؤٹ",
      testOwnerPin: "اونر پن چیک",
      sessionExpiresIn: "سیشن",
      languageToggle: "English",
      lightMode: "روشن",
      darkMode: "تاریک",
      shiftOpen: "شفٹ کھلی ہے",
      shiftClosed: "شفٹ بند ہے",
      collapseSidebar: "سائیڈ بار چھوٹا کریں",
      expandSidebar: "سائیڈ بار کھولیں",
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
      quickActionsTitle: "فوری اعمال",
      actionNewBill: "نیا بل بنائیں",
      actionAddStock: "اسٹاک / خریداری",
      actionExpiryPlan: "ایکسپائری پلان",
      actionManageShift: "شفٹ بند / منظم کریں",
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
      subtitle: "فارمیسی کی معلومات، ایکسپائری الرٹ دن، ڈسکاؤنٹ حدود، پرنٹر سائز اور اضافی فیچرز ترتیب دیں۔",
      saveSettings: "سیٹنگز محفوظ کریں",
      saving: "محفوظ ہو رہا ہے...",
      savedMessage: "سیٹنگز محفوظ ہو گئیں اور آڈٹ لاگ میں درج ہو گئیں۔",
      sectionIdentity: "فارمیسی شناخت اور لائسنس",
      sectionCompliance: "ڈریپ کمپلائنس، الرٹس اور قیمتیں",
      sectionHardware: "رسید پرنٹر اور زبان",
      sectionP2Modules: "اختیاری اضافی فیچرز",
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
      backupAlertTitle: "بیک اپ پر توجہ درکار ہے",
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
      ownerOnlyPriceLock: "قیمت اور ایم آر پی صرف مالک تبدیل کر سکتا ہے۔",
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
      subtitle: "پرانی ایکسپائری پہلے ترتیب، ایکسپائرڈ اسٹاک آٹو بلاک، اسٹاک گنتی، سپلائر کلیمز اور ڈیڈ اسٹاک۔",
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
      bonusCost: "اصل یونٹ لاگت",
      mrpChangedWarning: "ایم آر پی پروڈکٹ ماسٹر سے مختلف ہے",
      syncMrpOwner: "ماسٹر ایم آر پی اپڈیٹ کریں (مالک)",
      syncMrpPin: "ماسٹر ایم آر پی اپڈیٹ (اونر پن)",
      controlledGrnNotice: "کنٹرولڈ ادویات کا اندراج خودکار طور پر ڈریپ کنٹرولڈ رجسٹر میں شامل ہو جاتا ہے۔",
      immutableNotice: "پوسٹ شدہ جی آر این حذف یا تبدیل نہیں ہو سکتا۔ تصحیح کے لیے خریداری واپسی استعمال کریں۔",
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
      subtitle: "بارکوڈ تلاش، قریبی ایکسپائری بیچ، کھلی گولی کی قیمت، اسپلٹ ادائیگی اور ڈریپ کنٹرولڈ دوا کی تصدیق۔",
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
      batchCol: "بیچ",
      qtyCol: "تعداد",
      priceCol: "ریٹ (PKR)",
      discCol: "ڈسکاؤنٹ",
      netCol: "کل (PKR)",
      looseDisabledHint: "اس دوا کے لیے کھلی فروخت بند ہے",
      autoFefoLabel: "پرانی ایکسپائری پہلے",
      fefoSplitHint: "مقدار ایک بیچ سے زیادہ ہونے پر پرانی ایکسپائری والے بیچ پہلے استعمال ہوں گے۔",
      controlledPanelTitle: "ڈریپ کنٹرولڈ دوا (شیڈول جی) کی لازمی معلومات",
      controlledCashierBlocked: "کیشیئر کنٹرولڈ ادویات فروخت نہیں کر سکتا۔",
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
      title: "بیک اپ",
      subtitle: "محفوظ روزانہ بیک اپ، ڈاؤن لوڈ کاپیاں، 30 دن کی تاریخ اور محفوظ بحالی۔",
      healthTitle: "بیک اپ کی صورتحال",
      healthHealthy: "محفوظ — حالیہ بیک اپ موجود ہے",
      healthAlert: "توجہ درکار — بیک اپ الرٹ فعال ہے",
      lastLocal: "آخری مقامی بیک اپ",
      lastCloud: "آخری کلاؤڈ بیک اپ",
      retentionNote: "گزشتہ 30 دن کی تاریخ محفوظ رہتی ہے",
      createLocalBtn: "بیک اپ ڈاؤن لوڈ کریں",
      createCloudBtn: "کلاؤڈ بیک اپ اپلوڈ کریں",
      simulateFailBtn: "الرٹ ٹیسٹ کریں",
      passphraseLabel: "اختیاری بیک اپ پاس ورڈ",
      passphrasePlaceholder: "خالی چھوڑیں تو دکان کی ریکوری کلید استعمال ہوگی",
      restoreTitle: "بیک اپ بحال کریں (.enc.json)",
      uploadFileLabel: "بیک اپ فائل منتخب کریں (.enc.json)",
      verifyPreviewBtn: "بیک اپ فائل چیک کریں",
      confirmRestoreBtn: "بیک اپ بحال کریں",
      historyTitle: "حالیہ بیک اپ (30 دن)",
      noHistory: "گزشتہ 30 دن میں کوئی بیک اپ محفوظ نہیں ہے۔",
      downloadFile: "ڈاؤن لوڈ",
      accessBlockedNotice: "بیک اپ اور بحالی صرف مالک اور ایڈمن کے لیے ہے۔",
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
      title: "موجودہ ڈیٹا امپورٹ کریں",
      subtitle: "ایکسل یا CSV ٹیمپلیٹ ڈاؤن لوڈ کریں، غلطیاں چیک کریں اور دکان کا ڈیٹا محفوظ طریقے سے امپورٹ کریں۔",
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
