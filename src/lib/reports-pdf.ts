import pdfmake from "pdfmake";
import type { Content, TableCell, TDocumentDefinitions } from "pdfmake/interfaces";
import type { ReportTypeKey } from "@/db/store";

let pdfmakeConfigured = false;

const ALLOWED_STANDARD_FONTS = new Set([
  "Helvetica",
  "Helvetica-Bold",
  "Helvetica-Oblique",
  "Helvetica-BoldOblique",
  "Courier",
  "Courier-Bold",
  "Courier-Oblique",
  "Courier-BoldOblique",
]);

function ensurePdfMakeConfigured(): void {
  if (pdfmakeConfigured) return;
  pdfmake.setFonts({
    Helvetica: {
      normal: "Helvetica",
      bold: "Helvetica-Bold",
      italics: "Helvetica-Oblique",
      bolditalics: "Helvetica-BoldOblique",
    },
    Courier: {
      normal: "Courier",
      bold: "Courier-Bold",
      italics: "Courier-Oblique",
      bolditalics: "Courier-BoldOblique",
    },
  });
  pdfmake.setUrlAccessPolicy(() => false);
  pdfmake.setLocalAccessPolicy((fontOrPath) => ALLOWED_STANDARD_FONTS.has(fontOrPath));
  pdfmakeConfigured = true;
}

export interface PdfShopHeader {
  shopName: string;
  address: string;
  phone: string;
  drugSaleLicenseNo: string;
  ntn?: string | null;
}

export const REPORT_TITLES_EN: Record<ReportTypeKey, string> = {
  daily_sales_cash: "Daily Sales & Shift Cash Reconciliation",
  profit_margin: "Profit & Margin Report (Owner Only)",
  expiry_loss: "Expiry & Damage Loss Report",
  near_expiry_suppliers: "Near-Expiry & Supplier Return Plan",
  stock_valuation: "Stock Valuation Report",
  controlled_register: "DRAP Controlled Drug Register",
  supplier_ledger: "Supplier Ledger & Payables Aging",
  discount_return_void: "Discounts, Returns & Voids Audit",
  dead_stock: "Dead Stock (Idle Inventory) Report",
  top_slow_moving: "Top Selling & Slow/Zero Moving Products",
  supplier_purchases: "Supplier-Wise Purchases Summary",
  stock_variance: "Stocktake & Manual Variance Audit",
  gst_fbr_tax: "GST / FBR Sales Tax Report",
  customer_credit: "Customer-Wise Sales & Credit Report",
};

/**
 * Standard PDF Type1 fonts (Helvetica/Courier) only support Latin/ASCII characters.
 * Normalize common punctuation and strip non-ASCII glyphs (e.g. Urdu Arabic block)
 * so offline PDF rendering never emits missing-glyph boxes or crashes.
 */
export function toAsciiPdfText(value: unknown, fallback = "-"): string {
  if (value === null || value === undefined) return fallback;
  const raw = String(value)
    .replace(/[\u2014\u2013]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00B7|\u2022/g, "|")
    .replace(/\u20A8/g, "Rs.");
  const ascii = raw
    .replace(/[^\x20-\x7E\r\n\t]/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
  return ascii.length > 0 ? ascii : fallback;
}

function fmtPkrAscii(val: unknown): string {
  const num = Number(val);
  if (!Number.isFinite(num)) return "-";
  return `PKR ${num.toLocaleString("en-PK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtNumAscii(val: unknown): string {
  const num = Number(val);
  if (!Number.isFinite(num)) return "-";
  return num.toLocaleString("en-PK");
}

function humanizeKey(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const REPORT_TABLE_LAYOUT = {
  hLineWidth: (i: number, node: { table: { body: TableCell[][] } }) =>
    i === 0 || i === 1 || i === node.table.body.length ? 0.8 : 0.4,
  vLineWidth: () => 0,
  hLineColor: (i: number) => (i <= 1 ? "#0F766E" : "#E2E8F0"),
  paddingLeft: () => 4,
  paddingRight: () => 4,
  paddingTop: () => 4,
  paddingBottom: () => 4,
  fillColor: (rowIndex: number) => (rowIndex === 0 ? "#0F766E" : rowIndex % 2 === 1 ? null : "#F8FAFC"),
};

interface TableColumnSpec {
  key: string;
  label: string;
  align?: "left" | "right";
  width?: number | "*";
  format?: (val: unknown, row: Record<string, unknown>) => string;
}

function filterVisibleColumns(
  columns: TableColumnSpec[],
  rows: Array<Record<string, unknown>>,
  isOwner: boolean
): TableColumnSpec[] {
  return columns.filter((col) => {
    if (
      !isOwner &&
      (col.key === "cost" ||
        col.key === "costValue" ||
        col.key === "costLoss" ||
        col.key === "costValuation" ||
        col.key === "potentialProfit" ||
        col.key === "profit" ||
        col.key === "costImpact")
    ) {
      return false;
    }
    if (rows.length === 0) return true;
    return rows.some((r) => r[col.key] !== null && r[col.key] !== undefined);
  });
}

function buildHeaderBlock(
  title: string,
  shop: PdfShopHeader,
  periodText: string
): Content[] {
  const generatedAt = new Date().toISOString().slice(0, 19).replace("T", " ");
  return [
    {
      columns: [
        {
          width: "*",
          stack: [
            { text: toAsciiPdfText(shop.shopName, "Sherwani Drugs House"), style: "shopTitle" },
            {
              text: `${toAsciiPdfText(shop.address, "")} | Tel: ${toAsciiPdfText(shop.phone, "-")} | DSL: ${toAsciiPdfText(shop.drugSaleLicenseNo, "-")}${
                shop.ntn ? ` | NTN: ${toAsciiPdfText(shop.ntn)}` : ""
              }`,
              style: "shopMeta",
            },
          ],
        },
        {
          width: "auto",
          alignment: "right",
          stack: [
            { text: toAsciiPdfText(title), style: "docTitle" },
            { text: toAsciiPdfText(`Period: ${periodText}`), style: "docMeta" },
            { text: `Generated: ${generatedAt} UTC`, style: "docMeta" },
          ],
        },
      ],
    },
    {
      canvas: [
        {
          type: "line",
          x1: 0,
          y1: 4,
          x2: 760,
          y2: 4,
          lineWidth: 1,
          lineColor: "#0F766E",
        },
      ],
      margin: [0, 2, 0, 8],
    },
  ];
}

function buildSummaryStrip(pairs: Array<{ label: string; value: string }>): Content {
  if (pairs.length === 0) return { text: "" };
  const cells: TableCell[] = pairs.map((item) => ({
    stack: [
      { text: toAsciiPdfText(item.label), fontSize: 7, color: "#475569", bold: true },
      { text: toAsciiPdfText(item.value), fontSize: 9, color: "#0F172A", bold: true, margin: [0, 2, 0, 0] },
    ],
    fillColor: "#F8FAFC",
    margin: [6, 5, 6, 5],
  }));

  return {
    table: {
      widths: pairs.map(() => "*"),
      body: [cells],
    },
    layout: {
      hLineWidth: () => 0.6,
      vLineWidth: () => 0.6,
      hLineColor: () => "#CBD5E1",
      vLineColor: () => "#CBD5E1",
    },
    margin: [0, 0, 0, 10],
  };
}

function buildDataTable(
  columns: TableColumnSpec[],
  rows: Array<Record<string, unknown>>,
  emptyLabel = "No records matched the selected filters."
): Content {
  if (rows.length === 0) {
    return {
      text: toAsciiPdfText(emptyLabel),
      fontSize: 9,
      italics: true,
      color: "#64748B",
      margin: [0, 4, 0, 8],
    };
  }

  const headerCells: TableCell[] = columns.map((col) => ({
    text: toAsciiPdfText(col.label),
    style: "tableHeader",
    alignment: col.align || "left",
  }));

  const bodyRows: TableCell[][] = rows.map((row) =>
    columns.map((col) => {
      const raw = row[col.key];
      const formatted = col.format
        ? col.format(raw, row)
        : raw === null || raw === undefined
        ? "-"
        : toAsciiPdfText(raw);
      return {
        text: toAsciiPdfText(formatted),
        style: col.align === "right" ? "tableCellMono" : "tableCell",
        alignment: col.align || "left",
      };
    })
  );

  return {
    table: {
      headerRows: 1,
      dontBreakRows: true,
      widths: columns.map((c) => c.width ?? "*"),
      body: [headerCells, ...bodyRows],
    },
    layout: REPORT_TABLE_LAYOUT,
    margin: [0, 0, 0, 10],
  };
}

function getColumnsForReport(
  type: ReportTypeKey,
  rows: Array<Record<string, unknown>>,
  isOwner: boolean
): TableColumnSpec[] {
  switch (type) {
    case "daily_sales_cash":
      return [
        { key: "date", label: "Date", width: 64 },
        { key: "billsCount", label: "Bills", align: "right", width: 42, format: fmtNumAscii },
        { key: "voidedCount", label: "Voided", align: "right", width: 42, format: fmtNumAscii },
        { key: "grossSales", label: "Gross Sales", align: "right", format: fmtPkrAscii },
        { key: "discounts", label: "Discounts", align: "right", format: fmtPkrAscii },
        { key: "netSales", label: "Net Sales", align: "right", format: fmtPkrAscii },
        { key: "returnsAmount", label: "Returns", align: "right", format: fmtPkrAscii },
        { key: "netAfterReturns", label: "Net After Returns", align: "right", format: fmtPkrAscii },
      ];
    case "profit_margin":
      return [
        { key: "billNo", label: "Bill No", width: 72 },
        { key: "date", label: "Date", width: 58 },
        { key: "productName", label: "Product" },
        { key: "batchNo", label: "Batch", width: 62 },
        { key: "qtySmallestNet", label: "Qty", align: "right", width: 38, format: fmtNumAscii },
        { key: "revenue", label: "Revenue", align: "right", format: fmtPkrAscii },
        { key: "cost", label: "Cost", align: "right", format: fmtPkrAscii },
        { key: "grossProfit", label: "Profit", align: "right", format: fmtPkrAscii },
        { key: "marginPct", label: "Margin %", align: "right", width: 48, format: (v) => `${Number(v || 0).toFixed(1)}%` },
      ];
    case "expiry_loss":
      return filterVisibleColumns(
        [
          { key: "source", label: "Source" },
          { key: "productName", label: "Medicine" },
          { key: "batchNo", label: "Batch", width: 64 },
          { key: "expiryDate", label: "Expiry", width: 60 },
          { key: "supplierName", label: "Supplier" },
          { key: "unitsLost", label: "Units", align: "right", width: 42, format: fmtNumAscii },
          { key: "mrpValue", label: "MRP Value", align: "right", format: fmtPkrAscii },
          { key: "costLoss", label: "Cost Loss", align: "right", format: fmtPkrAscii },
        ],
        rows,
        isOwner
      );
    case "near_expiry_suppliers":
      return filterVisibleColumns(
        [
          { key: "supplierName", label: "Supplier" },
          { key: "productName", label: "Medicine" },
          { key: "batchNo", label: "Batch", width: 60 },
          { key: "expiryDate", label: "Expiry", width: 58 },
          { key: "daysRemaining", label: "Days", align: "right", width: 34, format: fmtNumAscii },
          { key: "alertWindow", label: "Window", width: 64 },
          { key: "packBreakdown", label: "Stock" },
          { key: "mrpValue", label: "MRP Value", align: "right", format: fmtPkrAscii },
          { key: "costValue", label: "Cost", align: "right", format: fmtPkrAscii },
          { key: "returnEligible", label: "Returnable", width: 54, format: (v) => (v ? "Yes" : "No") },
        ],
        rows,
        isOwner
      );
    case "stock_valuation":
      return filterVisibleColumns(
        [
          { key: "brandName", label: "Medicine" },
          { key: "genericFormula", label: "Generic Formula" },
          { key: "category", label: "Category", width: 70 },
          { key: "packBreakdown", label: "Available Stock" },
          { key: "sellableUnits", label: "Units", align: "right", width: 44, format: fmtNumAscii },
          { key: "mrpValuation", label: "MRP Valuation", align: "right", format: fmtPkrAscii },
          { key: "costValuation", label: "Cost Valuation", align: "right", format: fmtPkrAscii },
          { key: "potentialProfit", label: "Est. Margin", align: "right", format: fmtPkrAscii },
        ],
        rows,
        isOwner
      );
    case "supplier_ledger":
      return [
        { key: "name", label: "Supplier" },
        { key: "phone", label: "Phone", width: 74 },
        { key: "creditDays", label: "Terms (d)", align: "right", width: 48, format: fmtNumAscii },
        { key: "purchasesTotal", label: "Purchases", align: "right", format: fmtPkrAscii },
        { key: "paymentsTotal", label: "Payments", align: "right", format: fmtPkrAscii },
        { key: "returnsTotal", label: "Returns", align: "right", format: fmtPkrAscii },
        { key: "currentBalance", label: "Balance", align: "right", format: fmtPkrAscii },
        { key: "overdueAmount", label: "Overdue", align: "right", format: fmtPkrAscii },
      ];
    case "discount_return_void":
      return [
        { key: "name", label: "Staff" },
        { key: "role", label: "Role", width: 58 },
        { key: "completedBills", label: "Bills", align: "right", width: 38, format: fmtNumAscii },
        { key: "grossSales", label: "Gross Sales", align: "right", format: fmtPkrAscii },
        { key: "totalDiscounts", label: "Discounts", align: "right", format: fmtPkrAscii },
        { key: "discountOverridesCount", label: "Overrides", align: "right", width: 48, format: fmtNumAscii },
        { key: "voidedBillsCount", label: "Voids", align: "right", width: 38, format: fmtNumAscii },
        { key: "voidedAmount", label: "Void Amt", align: "right", format: fmtPkrAscii },
        { key: "returnsAmount", label: "Returns Amt", align: "right", format: fmtPkrAscii },
      ];
    case "dead_stock":
      return filterVisibleColumns(
        [
          { key: "brandName", label: "Medicine" },
          { key: "genericFormula", label: "Generic" },
          { key: "rackLocation", label: "Rack", width: 48 },
          { key: "packBreakdown", label: "Stock" },
          { key: "lastSoldDate", label: "Last Sale", width: 62 },
          { key: "daysIdle", label: "Idle Days", align: "right", width: 46, format: fmtNumAscii },
          { key: "nearestExpiryDate", label: "Nearest Exp", width: 60 },
          { key: "mrpValue", label: "MRP Value", align: "right", format: fmtPkrAscii },
          { key: "costValue", label: "Cost Value", align: "right", format: fmtPkrAscii },
        ],
        rows,
        isOwner
      );
    case "top_slow_moving":
      return filterVisibleColumns(
        [
          { key: "brandName", label: "Medicine" },
          { key: "category", label: "Category", width: 70 },
          { key: "movementBand", label: "Band", width: 64 },
          { key: "unitsSold", label: "Units Sold", align: "right", width: 52, format: fmtNumAscii },
          { key: "billsCount", label: "Bills", align: "right", width: 40, format: fmtNumAscii },
          { key: "revenue", label: "Revenue", align: "right", format: fmtPkrAscii },
          { key: "cost", label: "Cost", align: "right", format: fmtPkrAscii },
          { key: "profit", label: "Profit", align: "right", format: fmtPkrAscii },
          { key: "currentStock", label: "In Stock", align: "right", width: 48, format: fmtNumAscii },
        ],
        rows,
        isOwner
      );
    case "supplier_purchases":
      return [
        { key: "supplierName", label: "Supplier" },
        { key: "grnsCount", label: "GRNs", align: "right", width: 38, format: fmtNumAscii },
        { key: "subtotal", label: "Subtotal", align: "right", format: fmtPkrAscii },
        { key: "tradeDiscount", label: "Trade Disc", align: "right", format: fmtPkrAscii },
        { key: "taxesTotal", label: "Taxes", align: "right", format: fmtPkrAscii },
        { key: "netPurchased", label: "Net Purchased", align: "right", format: fmtPkrAscii },
        { key: "paidOnGrns", label: "Paid", align: "right", format: fmtPkrAscii },
        { key: "returnsCredit", label: "Returns", align: "right", format: fmtPkrAscii },
        { key: "currentBalance", label: "Payable Bal", align: "right", format: fmtPkrAscii },
      ];
    case "stock_variance":
      return filterVisibleColumns(
        [
          { key: "date", label: "Date", width: 58 },
          { key: "source", label: "Source", width: 68 },
          { key: "reference", label: "Ref", width: 66 },
          { key: "productName", label: "Medicine" },
          { key: "batchNo", label: "Batch", width: 58 },
          { key: "oldQty", label: "Old", align: "right", width: 34, format: fmtNumAscii },
          { key: "newQty", label: "New", align: "right", width: 34, format: fmtNumAscii },
          { key: "varianceQty", label: "Var", align: "right", width: 34, format: fmtNumAscii },
          { key: "costImpact", label: "Cost Impact", align: "right", format: fmtPkrAscii },
          { key: "actorName", label: "By", width: 62 },
        ],
        rows,
        isOwner
      );
    case "gst_fbr_tax":
      return [
        { key: "date", label: "Date", width: 58 },
        { key: "billNo", label: "Bill No", width: 70 },
        { key: "fbrInvoiceNo", label: "FBR Invoice", width: 88 },
        { key: "customerName", label: "Customer" },
        { key: "taxableAmount", label: "Taxable", align: "right", format: fmtPkrAscii },
        { key: "gstAmount", label: "GST", align: "right", format: fmtPkrAscii },
        { key: "netTotal", label: "Net Total", align: "right", format: fmtPkrAscii },
      ];
    case "customer_credit":
      return [
        { key: "name", label: "Customer" },
        { key: "phone", label: "Phone", width: 68 },
        { key: "visitsCount", label: "Visits", align: "right", width: 32, format: fmtNumAscii },
        { key: "totalSales", label: "Sales", align: "right", format: fmtPkrAscii },
        { key: "creditBilled", label: "Credit", align: "right", format: fmtPkrAscii },
        { key: "paymentsReceived", label: "Repaid", align: "right", format: fmtPkrAscii },
        { key: "creditLimit", label: "Limit", align: "right", format: fmtPkrAscii },
        { key: "creditBalance", label: "Udhaar Bal", align: "right", format: fmtPkrAscii },
      ];
    default: {
      if (rows.length === 0) return [];
      const keys = Object.keys(rows[0]).filter((k) =>
        rows.some((r) => r[k] !== null && r[k] !== undefined)
      );
      return keys.map((k) => ({ key: k, label: humanizeKey(k) }));
    }
  }
}

function buildSummaryPairs(
  type: ReportTypeKey,
  reportData: Record<string, unknown>,
  isOwner: boolean
): Array<{ label: string; value: string }> {
  const s = (reportData.summary || {}) as Record<string, unknown>;
  switch (type) {
    case "daily_sales_cash":
      return [
        { label: "Completed Bills", value: fmtNumAscii(s.totalBills) },
        { label: "Voided Bills", value: fmtNumAscii(s.voidedBills) },
        { label: "Net Sales", value: fmtPkrAscii(s.netSales) },
        { label: "Returns", value: fmtPkrAscii(s.returnsTotal) },
        { label: "Net After Returns", value: fmtPkrAscii(s.netAfterReturns) },
      ];
    case "profit_margin":
      return [
        { label: "Line Items", value: fmtNumAscii(s.itemsCount) },
        { label: "Revenue", value: fmtPkrAscii(s.totalRevenue) },
        { label: "Cost", value: fmtPkrAscii(s.totalCost) },
        { label: "Gross Profit", value: fmtPkrAscii(s.totalProfit) },
        { label: "Margin %", value: `${Number(s.overallMarginPct || 0).toFixed(1)}%` },
      ];
    case "expiry_loss":
      return [
        { label: "Records", value: fmtNumAscii(s.rowsCount) },
        { label: "Units Lost", value: fmtNumAscii(s.totalUnitsLost) },
        { label: "MRP Value", value: fmtPkrAscii(s.totalMrpValue) },
        ...(isOwner ? [{ label: "Cost Loss", value: fmtPkrAscii(s.totalCostLoss) }] : []),
      ];
    case "near_expiry_suppliers":
      return [
        { label: "Batches at Risk", value: fmtNumAscii(s.batchesCount) },
        { label: "Units at Risk", value: fmtNumAscii(s.totalUnitsAtRisk) },
        { label: "MRP at Risk", value: fmtPkrAscii(s.totalMrpAtRisk) },
        ...(isOwner ? [{ label: "Cost at Risk", value: fmtPkrAscii(s.totalCostAtRisk) }] : []),
      ];
    case "stock_valuation":
      return [
        { label: "Active SKUs", value: fmtNumAscii(s.activeSkus) },
        { label: "Sellable Units", value: fmtNumAscii(s.totalSellableUnits) },
        { label: "MRP Valuation", value: fmtPkrAscii(s.totalMrpValuation) },
        ...(isOwner
          ? [
              { label: "Cost Valuation", value: fmtPkrAscii(s.totalCostValuation) },
              { label: "Est. Profit", value: fmtPkrAscii(s.totalPotentialProfit) },
            ]
          : []),
      ];
    case "supplier_ledger":
      return [
        { label: "Suppliers", value: fmtNumAscii(s.suppliersCount) },
        { label: "Total Payable", value: fmtPkrAscii(s.totalPayable) },
        { label: "Overdue", value: fmtPkrAscii(s.totalOverdue) },
        { label: "Due Soon", value: fmtPkrAscii(s.totalDueSoon) },
      ];
    case "discount_return_void":
      return [
        { label: "Discounts", value: fmtPkrAscii(s.totalDiscounts) },
        { label: "PIN Overrides", value: fmtNumAscii(s.totalOverrides) },
        { label: "Voided Bills", value: fmtNumAscii(s.totalVoidedBills) },
        { label: "Returns", value: fmtPkrAscii(s.totalReturnsAmount) },
      ];
    case "dead_stock":
      return [
        { label: "Idle SKUs", value: fmtNumAscii(s.skusCount) },
        { label: "Never Sold", value: fmtNumAscii(s.neverSoldCount) },
        { label: "Total Units", value: fmtNumAscii(s.totalUnits) },
        { label: "MRP Value", value: fmtPkrAscii(s.totalMrpValue) },
        ...(isOwner ? [{ label: "Cost Value", value: fmtPkrAscii(s.totalCostValue) }] : []),
      ];
    case "top_slow_moving":
      return [
        { label: "Active SKUs", value: fmtNumAscii(s.activeSkus) },
        { label: "Selling SKUs", value: fmtNumAscii(s.sellingSkusCount) },
        { label: "Zero Moving", value: fmtNumAscii(s.zeroMovingCount) },
        { label: "Units Sold", value: fmtNumAscii(s.totalUnitsSold) },
        { label: "Revenue", value: fmtPkrAscii(s.totalRevenue) },
        ...(isOwner ? [{ label: "Profit", value: fmtPkrAscii(s.totalProfit) }] : []),
      ];
    case "supplier_purchases":
      return [
        { label: "Suppliers", value: fmtNumAscii(s.suppliersCount) },
        { label: "Total GRNs", value: fmtNumAscii(s.totalGrns) },
        { label: "Net Purchased", value: fmtPkrAscii(s.totalNetPurchased) },
        { label: "Returns Credit", value: fmtPkrAscii(s.totalReturnsCredit) },
        { label: "Payable Bal", value: fmtPkrAscii(s.totalPayableBalance) },
      ];
    case "stock_variance": {
      const rows = (reportData.rows as Array<Record<string, unknown>>) || [];
      const netVar = rows.reduce((sum, r) => sum + Number(r.varianceQty || 0), 0);
      return [
        { label: "Adjustments", value: fmtNumAscii(rows.length) },
        { label: "Net Unit Variance", value: fmtNumAscii(netVar) },
        ...(isOwner
          ? [
              {
                label: "Net Cost Impact",
                value: fmtPkrAscii(rows.reduce((sum, r) => sum + Number(r.costImpact || 0), 0)),
              },
            ]
          : []),
      ];
    }
    case "gst_fbr_tax":
      return [
        { label: "Taxed Invoices", value: fmtNumAscii(s.invoicesCount) },
        { label: "Taxable Sales", value: fmtPkrAscii(s.taxableTotal) },
        { label: "Total GST", value: fmtPkrAscii(s.gstTotal) },
        { label: "Gross w/ Tax", value: fmtPkrAscii(s.grossWithTaxTotal) },
      ];
    case "customer_credit":
      return [
        { label: "Customers", value: fmtNumAscii(s.customersCount) },
        { label: "Total Sales", value: fmtPkrAscii(s.totalSales) },
        { label: "Credit Billed", value: fmtPkrAscii(s.totalCreditBilled) },
        { label: "Payments Recv", value: fmtPkrAscii(s.totalPaymentsReceived) },
        { label: "Receivable Bal", value: fmtPkrAscii(s.totalReceivableBalance) },
      ];
    default:
      return [];
  }
}

async function renderPdfBuffer(docDef: TDocumentDefinitions): Promise<Buffer> {
  ensurePdfMakeConfigured();
  const created = pdfmake.createPdf(docDef);
  const buffer = await created.getBuffer();
  return Buffer.from(buffer);
}

export async function buildControlledRegisterPdf(data: {
  shop: PdfShopHeader;
  totals?: { entries?: number; entriesCount?: number; totalIn: number; totalOut: number };
  entries: Array<{
    entryDate: string;
    entryType: string;
    refNo: string;
    productBrandName: string;
    productStrength: string;
    batchNo: string;
    patientName: string | null;
    patientCnicOrPhone: string | null;
    doctorName: string | null;
    prescriptionRef: string | null;
    pharmacistLicenseNo: string | null;
    openingQty: number;
    inQty: number;
    outQty: number;
    closingQty: number;
    correctionReason: string | null;
    createdByName: string;
  }>;
}): Promise<Buffer> {
  const rows = data.entries.map((e) => ({
    entryDate: e.entryDate,
    entryType: e.entryType.toUpperCase(),
    refNo: e.refNo,
    medicine: `${e.productBrandName} ${e.productStrength}`.trim(),
    batchNo: e.batchNo,
    patient: e.patientName || "-",
    patientId: e.patientCnicOrPhone || "-",
    doctor: e.doctorName || "-",
    rxRef: e.prescriptionRef || "-",
    license: e.pharmacistLicenseNo || "-",
    openingQty: e.openingQty,
    inQty: e.inQty,
    outQty: e.outQty,
    closingQty: e.closingQty,
    byAndNotes: e.correctionReason ? `${e.createdByName} (${e.correctionReason})` : e.createdByName,
  }));

  const columns: TableColumnSpec[] = [
    { key: "entryDate", label: "Date", width: 52 },
    { key: "entryType", label: "Type", width: 46 },
    { key: "refNo", label: "Ref No", width: 58 },
    { key: "medicine", label: "Medicine" },
    { key: "batchNo", label: "Batch", width: 50 },
    { key: "patient", label: "Patient" },
    { key: "patientId", label: "CNIC / Tel", width: 58 },
    { key: "doctor", label: "Doctor" },
    { key: "rxRef", label: "Rx Ref", width: 46 },
    { key: "license", label: "Ph. Lic", width: 50 },
    { key: "openingQty", label: "Open", align: "right", width: 28, format: fmtNumAscii },
    { key: "inQty", label: "In", align: "right", width: 24, format: fmtNumAscii },
    { key: "outQty", label: "Out", align: "right", width: 26, format: fmtNumAscii },
    { key: "closingQty", label: "Close", align: "right", width: 28, format: fmtNumAscii },
    { key: "byAndNotes", label: "Recorded By / Notes" },
  ];

  const totalIn =
    data.totals?.totalIn ?? data.entries.reduce((sum, e) => sum + e.inQty, 0);
  const totalOut =
    data.totals?.totalOut ?? data.entries.reduce((sum, e) => sum + e.outQty, 0);

  const content: Content[] = [
    ...buildHeaderBlock(
      "DRAP Controlled Drugs Register",
      data.shop,
      `${data.entries.length} Entries`
    ),
    buildSummaryStrip([
      { label: "Total Entries", value: fmtNumAscii(data.entries.length) },
      { label: "Total In (+)", value: fmtNumAscii(totalIn) },
      { label: "Total Out (-)", value: fmtNumAscii(totalOut) },
    ]),
    buildDataTable(columns, rows, "No controlled drug register entries matched your filters."),
  ];

  const docDef: TDocumentDefinitions = {
    pageSize: "A4",
    pageOrientation: "landscape",
    pageMargins: [24, 24, 24, 28],
    defaultStyle: { font: "Helvetica", fontSize: 7.5, color: "#0F172A" },
    styles: {
      shopTitle: { fontSize: 13, bold: true, color: "#0F172A" },
      shopMeta: { fontSize: 7.5, color: "#475569", margin: [0, 2, 0, 0] },
      docTitle: { fontSize: 10.5, bold: true, color: "#0F766E" },
      docMeta: { fontSize: 7.5, color: "#475569", margin: [0, 1, 0, 0] },
      tableHeader: { fontSize: 7, bold: true, color: "#FFFFFF" },
      tableCell: { fontSize: 7, color: "#1E293B" },
      tableCellMono: { font: "Courier", fontSize: 7, color: "#0F172A" },
    },
    footer: (currentPage, pageCount) => ({
      text: `DRAP Controlled Drug Compliance Register | Page ${currentPage} of ${pageCount}`,
      alignment: "right",
      fontSize: 7,
      color: "#64748B",
      margin: [24, 4, 24, 0],
    }),
    content,
  };

  return renderPdfBuffer(docDef);
}

export async function buildReportPdf(
  type: ReportTypeKey,
  reportData: Record<string, unknown>,
  shop: PdfShopHeader
): Promise<Buffer> {
  if (type === "controlled_register") {
    const entries = (reportData.rows as Array<{
      entryDate: string;
      entryType: string;
      refNo: string;
      productBrandName: string;
      productStrength: string;
      batchNo: string;
      patientName: string | null;
      patientCnicOrPhone: string | null;
      doctorName: string | null;
      prescriptionRef: string | null;
      pharmacistLicenseNo: string | null;
      openingQty: number;
      inQty: number;
      outQty: number;
      closingQty: number;
      correctionReason: string | null;
      createdByName: string;
    }>) || [];
    const regShop = (reportData.shop as PdfShopHeader | undefined) || shop;
    return buildControlledRegisterPdf({ shop: regShop, entries });
  }

  const isOwner = reportData.isOwner !== false;
  const from = reportData.from ? String(reportData.from) : "All";
  const to = reportData.to ? String(reportData.to) : "Present";
  const title = REPORT_TITLES_EN[type] || humanizeKey(type);

  const content: Content[] = [
    ...buildHeaderBlock(title, shop, `${from} to ${to}`),
    buildSummaryStrip(buildSummaryPairs(type, reportData, isOwner)),
  ];

  let isLandscape = false;

  if (type === "daily_sales_cash") {
    const dailyRows = (reportData.dailyRows as Array<Record<string, unknown>>) || [];
    const shiftRows = (reportData.shiftRows as Array<Record<string, unknown>>) || [];
    const dailyCols = getColumnsForReport(type, dailyRows, isOwner);
    const shiftCols: TableColumnSpec[] = [
      { key: "openedByName", label: "Cashier" },
      { key: "openedAt", label: "Opened", width: 82, format: (v) => String(v || "").slice(0, 16).replace("T", " ") },
      { key: "status", label: "Status", width: 42 },
      { key: "billsCount", label: "Bills", align: "right", width: 34, format: fmtNumAscii },
      { key: "openingCash", label: "Opening", align: "right", format: fmtPkrAscii },
      { key: "cashSales", label: "Cash Sales", align: "right", format: fmtPkrAscii },
      { key: "cashRefunds", label: "Refunds", align: "right", format: fmtPkrAscii },
      { key: "expectedCash", label: "Expected", align: "right", format: fmtPkrAscii },
      { key: "countedCash", label: "Counted", align: "right", format: (v) => (v === null || v === undefined ? "-" : fmtPkrAscii(v)) },
      { key: "cashDifference", label: "Variance", align: "right", format: (v) => (v === null || v === undefined ? "-" : fmtPkrAscii(v)) },
    ];
    isLandscape = true;
    content.push(
      { text: "Daily Breakdown", style: "sectionTitle" },
      buildDataTable(dailyCols, dailyRows),
      { text: "Shift Reconciliation", style: "sectionTitle" },
      buildDataTable(shiftCols, shiftRows)
    );
  } else if (type === "top_slow_moving") {
    const topRows = (reportData.topRows as Array<Record<string, unknown>>) || [];
    const slowRows = (reportData.slowRows as Array<Record<string, unknown>>) || [];
    const topCols = getColumnsForReport(type, topRows, isOwner);
    const slowCols = getColumnsForReport(type, slowRows, isOwner);
    isLandscape = topCols.length >= 7 || slowCols.length >= 7;
    content.push(
      { text: "Top Moving Products", style: "sectionTitle" },
      buildDataTable(topCols, topRows),
      { text: "Slow & Zero Moving Products", style: "sectionTitle" },
      buildDataTable(slowCols, slowRows)
    );
  } else {
    const rows = (reportData.rows as Array<Record<string, unknown>>) || [];
    const cols = getColumnsForReport(type, rows, isOwner);
    isLandscape = cols.length >= 7;
    content.push(buildDataTable(cols, rows));
  }

  // Adjust top divider line width dynamically to match A4 portrait (535pt) vs landscape (782pt)
  const lineBlock = content[1] as { canvas?: Array<{ x2: number }> };
  if (lineBlock?.canvas?.[0]) {
    lineBlock.canvas[0].x2 = isLandscape ? 782 : 535;
  }

  const docDef: TDocumentDefinitions = {
    pageSize: "A4",
    pageOrientation: isLandscape ? "landscape" : "portrait",
    pageMargins: [28, 26, 28, 30],
    defaultStyle: { font: "Helvetica", fontSize: 8, color: "#0F172A" },
    styles: {
      shopTitle: { fontSize: 13, bold: true, color: "#0F172A" },
      shopMeta: { fontSize: 7.5, color: "#475569", margin: [0, 2, 0, 0] },
      docTitle: { fontSize: 10.5, bold: true, color: "#0F766E" },
      docMeta: { fontSize: 7.5, color: "#475569", margin: [0, 1, 0, 0] },
      sectionTitle: { fontSize: 9.5, bold: true, color: "#0F766E", margin: [0, 6, 0, 4] },
      tableHeader: { fontSize: 7.5, bold: true, color: "#FFFFFF" },
      tableCell: { fontSize: 7.5, color: "#1E293B" },
      tableCellMono: { font: "Courier", fontSize: 7.5, color: "#0F172A" },
    },
    footer: (currentPage, pageCount) => ({
      text: `${toAsciiPdfText(shop.shopName, "Sherwani Drugs House")} | ${toAsciiPdfText(title)} | Page ${currentPage} of ${pageCount}`,
      alignment: "right",
      fontSize: 7,
      color: "#64748B",
      margin: [28, 4, 28, 0],
    }),
    content,
  };

  return renderPdfBuffer(docDef);
}

/**
 * Formula-injection safe RFC-4180 CSV cell encoding.
 * Clean signed numeric scalars (e.g. -150, +25.50) remain raw numbers;
 * strings starting with =, +, -, @, \t, \r (or leading whitespace/control chars
 * followed by those characters) are neutralized with a leading apostrophe.
 */
export function isFormulaInjectionRisk(text: string): boolean {
  const startsDangerous = /^[\t\r=+\-@]|^[\s\u0000-\u001F]+[=+\-@\t\r]/.test(text);
  if (!startsDangerous) return false;
  const isPlainSignedNumber = /^[+-]?\d+(\.\d+)?$/.test(text);
  return !isPlainSignedNumber;
}

export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }

  let text = String(value);
  if (isFormulaInjectionRisk(text)) {
    text = `'${text}`;
  }

  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function toCsvLine(values: unknown[]): string {
  return values.map((v) => sanitizeCsvCell(v)).join(",");
}

function appendObjectRowsCsv(
  lines: string[],
  rows: Array<Record<string, unknown>>,
  sectionHeading?: string
): void {
  if (sectionHeading) {
    lines.push(toCsvLine([sectionHeading]));
  }
  if (rows.length === 0) {
    lines.push(toCsvLine(["No records matched the selected period."]));
    return;
  }
  const keys = Object.keys(rows[0]).filter((k) =>
    rows.some((r) => r[k] !== null && r[k] !== undefined)
  );
  lines.push(toCsvLine(keys));
  for (const row of rows) {
    lines.push(toCsvLine(keys.map((k) => row[k] ?? "")));
  }
}

export function buildControlledRegisterCsv(data: {
  shop: PdfShopHeader;
  entries: Array<{
    entryDate: string;
    entryType: string;
    refNo: string;
    productBrandName: string;
    productStrength: string;
    batchNo: string;
    patientName: string | null;
    patientCnicOrPhone: string | null;
    doctorName: string | null;
    prescriptionRef: string | null;
    pharmacistLicenseNo: string | null;
    openingQty: number;
    inQty: number;
    outQty: number;
    closingQty: number;
    correctionReason: string | null;
    createdByName: string;
  }>;
}): string {
  const lines: string[] = [];
  lines.push(toCsvLine([`${data.shop.shopName} - DRAP Controlled Drug Register`]));
  lines.push(
    toCsvLine([
      `Address: ${data.shop.address}`,
      `Tel: ${data.shop.phone}`,
      `Drug Sale License: ${data.shop.drugSaleLicenseNo}`,
    ])
  );
  lines.push("");
  lines.push(
    toCsvLine([
      "Date",
      "Entry Type",
      "Ref / Bill / GRN No.",
      "Medicine",
      "Batch No.",
      "Patient Name",
      "Patient CNIC / Phone",
      "Doctor Name",
      "Rx Reference",
      "Pharmacist License",
      "Opening",
      "In (+)",
      "Out (-)",
      "Closing",
      "Recorded By",
      "Correction / Notes",
    ])
  );

  for (const e of data.entries) {
    lines.push(
      toCsvLine([
        e.entryDate,
        e.entryType.toUpperCase(),
        e.refNo,
        `${e.productBrandName} ${e.productStrength}`.trim(),
        e.batchNo,
        e.patientName || "-",
        e.patientCnicOrPhone || "-",
        e.doctorName || "-",
        e.prescriptionRef || "-",
        e.pharmacistLicenseNo || "-",
        e.openingQty,
        e.inQty,
        e.outQty,
        e.closingQty,
        e.createdByName,
        e.correctionReason || "",
      ])
    );
  }

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function buildReportCsv(
  type: ReportTypeKey,
  reportData: Record<string, unknown>,
  shop?: PdfShopHeader
): string {
  if (type === "controlled_register") {
    const entries = (reportData.rows as Array<{
      entryDate: string;
      entryType: string;
      refNo: string;
      productBrandName: string;
      productStrength: string;
      batchNo: string;
      patientName: string | null;
      patientCnicOrPhone: string | null;
      doctorName: string | null;
      prescriptionRef: string | null;
      pharmacistLicenseNo: string | null;
      openingQty: number;
      inQty: number;
      outQty: number;
      closingQty: number;
      correctionReason: string | null;
      createdByName: string;
    }>) || [];
    const regShop = (reportData.shop as PdfShopHeader | undefined) ||
      shop || {
        shopName: "Sherwani Drugs House",
        address: "",
        phone: "",
        drugSaleLicenseNo: "",
      };
    return buildControlledRegisterCsv({ shop: regShop, entries });
  }

  const lines: string[] = [];
  lines.push(
    toCsvLine([
      `${shop?.shopName || "Sherwani Drugs House"} — ${REPORT_TITLES_EN[type] || type}`,
    ])
  );
  lines.push(
    toCsvLine([
      `Generated: ${new Date().toISOString().slice(0, 19).replace("T", " ")}`,
      `Period: ${String(reportData.from || "All")} to ${String(reportData.to || "Present")}`,
    ])
  );
  lines.push("");

  if (type === "daily_sales_cash") {
    const dailyRows = (reportData.dailyRows as Array<Record<string, unknown>>) || [];
    const shiftRows = (reportData.shiftRows as Array<Record<string, unknown>>) || [];
    appendObjectRowsCsv(lines, dailyRows, "Daily Sales Summary");
    lines.push("");
    appendObjectRowsCsv(lines, shiftRows, "Shift Reconciliation");
  } else if (type === "top_slow_moving") {
    const topRows = (reportData.topRows as Array<Record<string, unknown>>) || [];
    const slowRows = (reportData.slowRows as Array<Record<string, unknown>>) || [];
    appendObjectRowsCsv(lines, topRows, "Top Moving Products");
    lines.push("");
    appendObjectRowsCsv(lines, slowRows, "Slow & Zero Moving Products");
  } else {
    const rows = (reportData.rows as Array<Record<string, unknown>>) || [];
    appendObjectRowsCsv(lines, rows);
  }

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
