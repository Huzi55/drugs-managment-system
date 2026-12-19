import ExcelJS from "exceljs";
import type { ReportTypeKey } from "@/db/store";
import { isFormulaInjectionRisk } from "@/lib/reports-pdf";

export function sanitizeExcelCell(value: unknown): unknown {
  if (typeof value !== "string") return value;
  return isFormulaInjectionRisk(value) ? `'${value}` : value;
}

function sanitizeExcelRow(values: unknown[]): unknown[] {
  return values.map(sanitizeExcelCell);
}

function styleHeaderRow(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0F766E" },
  };
  row.alignment = { vertical: "middle" };
}

function autoFitColumns(sheet: ExcelJS.Worksheet) {
  sheet.columns.forEach((col) => {
    let maxLen = 12;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const len = String(cell.value ?? "").length;
      if (len + 3 > maxLen) maxLen = Math.min(len + 3, 44);
    });
    col.width = maxLen;
  });
}

export async function buildControlledRegisterWorkbook(data: {
  shop: {
    shopName: string;
    address: string;
    phone: string;
    drugSaleLicenseNo: string;
    ntn: string | null;
  };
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
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("DRAP Controlled Register");

  ws.addRow([`${data.shop.shopName} — DRAP Controlled Drug Register`]);
  ws.getRow(1).font = { bold: true, size: 13 };
  ws.addRow([
    `Address: ${data.shop.address} | Tel: ${data.shop.phone} | Drug Sale License: ${data.shop.drugSaleLicenseNo}`,
  ]);
  ws.addRow([]);

  const headerRow = ws.addRow([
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
  ]);
  styleHeaderRow(headerRow);

  for (const e of data.entries) {
    ws.addRow(
      sanitizeExcelRow([
        e.entryDate,
        e.entryType.toUpperCase(),
        e.refNo,
        `${e.productBrandName} ${e.productStrength}`.trim(),
        e.batchNo,
        e.patientName || "—",
        e.patientCnicOrPhone || "—",
        e.doctorName || "—",
        e.prescriptionRef || "—",
        e.pharmacistLicenseNo || "—",
        e.openingQty,
        e.inQty,
        e.outQty,
        e.closingQty,
        e.createdByName,
        e.correctionReason || "",
      ])
    );
  }

  autoFitColumns(ws);
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export async function buildReportWorkbook(
  type: ReportTypeKey,
  reportData: Record<string, unknown>
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(type.slice(0, 31));

  ws.addRow([`Sherwani Drugs House Report: ${type.toUpperCase()}`]);
  ws.getRow(1).font = { bold: true, size: 13 };
  ws.addRow([
    `Generated: ${new Date().toISOString().slice(0, 19).replace("T", " ")} | Period: ${
      String(reportData.from || "All")
    } to ${String(reportData.to || "Present")}`,
  ]);
  ws.addRow([]);

  if (type === "daily_sales_cash") {
    const dailyRows = (reportData.dailyRows as Array<Record<string, unknown>>) || [];
    const shiftRows = (reportData.shiftRows as Array<Record<string, unknown>>) || [];

    const h1 = ws.addRow([
      "Date",
      "Completed Bills",
      "Voided Bills",
      "Gross Sales (PKR)",
      "Discounts (PKR)",
      "Net Sales (PKR)",
      "Returns (PKR)",
      "Net After Returns (PKR)",
    ]);
    styleHeaderRow(h1);
    for (const r of dailyRows) {
      ws.addRow(
        sanitizeExcelRow([
          r.date,
          r.billsCount,
          r.voidedCount,
          r.grossSales,
          r.discounts,
          r.netSales,
          r.returnsAmount,
          r.netAfterReturns,
        ])
      );
    }

    const ws2 = wb.addWorksheet("Shift Reconciliation");
    const h2 = ws2.addRow([
      "Shift ID",
      "Opened By",
      "Opened At",
      "Closed At",
      "Status",
      "Bills",
      "Opening Cash",
      "Cash Sales",
      "Cash In",
      "Cash Out",
      "Cash Refunds",
      "Expected Cash",
      "Counted Cash",
      "Variance",
    ]);
    styleHeaderRow(h2);
    for (const s of shiftRows) {
      ws2.addRow(
        sanitizeExcelRow([
          s.shiftId,
          s.openedByName,
          s.openedAt,
          s.closedAt || "Open",
          s.status,
          s.billsCount,
          s.openingCash,
          s.cashSales,
          s.cashIn,
          s.cashOut,
          s.cashRefunds,
          s.expectedCash,
          s.countedCash ?? "",
          s.cashDifference ?? "",
        ])
      );
    }
    autoFitColumns(ws2);
  } else if (type === "top_slow_moving") {
    const topRows = (reportData.topRows as Array<Record<string, unknown>>) || [];
    const slowRows = (reportData.slowRows as Array<Record<string, unknown>>) || [];
    const writeRowsToSheet = (sheet: ExcelJS.Worksheet, list: Array<Record<string, unknown>>) => {
      if (list.length > 0) {
        const keys = Object.keys(list[0]).filter((k) =>
          list.some((r) => r[k] !== null && r[k] !== undefined)
        );
        const header = sheet.addRow(keys);
        styleHeaderRow(header);
        for (const r of list) {
          sheet.addRow(sanitizeExcelRow(keys.map((k) => r[k] ?? "")));
        }
      } else {
        sheet.addRow(["No records matched the selected period."]);
      }
    };
    writeRowsToSheet(ws, topRows);
    const wsSlow = wb.addWorksheet("Slow & Zero Moving");
    writeRowsToSheet(wsSlow, slowRows);
    autoFitColumns(wsSlow);
  } else if (type === "gst_fbr_tax") {
    const rows = (reportData.rows as Array<Record<string, unknown>>) || [];
    const header = ws.addRow([
      "Date",
      "Bill No.",
      "FBR Invoice No.",
      "Customer",
      "Taxable Subtotal (PKR)",
      "GST Amount (PKR)",
      "Net Total (PKR)",
      "Credit Sale",
    ]);
    styleHeaderRow(header);
    for (const r of rows) {
      ws.addRow(
        sanitizeExcelRow([
          r.date,
          r.billNo,
          r.fbrInvoiceNo || "-",
          r.customerName || "Walk-in",
          r.taxableAmount,
          r.gstAmount,
          r.netTotal,
          r.isCredit ? "Yes" : "No",
        ])
      );
    }
  } else if (type === "customer_credit") {
    const rows = (reportData.rows as Array<Record<string, unknown>>) || [];
    const header = ws.addRow([
      "Customer Name",
      "Phone",
      "Visits",
      "Total Purchases (PKR)",
      "Credit Billed (PKR)",
      "Payments Received (PKR)",
      "Credit Limit (PKR)",
      "Udhaar Balance (PKR)",
      "Loyalty Points",
    ]);
    styleHeaderRow(header);
    for (const r of rows) {
      ws.addRow(
        sanitizeExcelRow([
          r.name,
          r.phone,
          r.visitsCount,
          r.totalSales,
          r.creditBilled,
          r.paymentsReceived,
          r.creditLimit,
          r.creditBalance,
          r.loyaltyPoints,
        ])
      );
    }
  } else {
    const rows = (reportData.rows as Array<Record<string, unknown>>) || [];
    if (rows.length > 0) {
      const keys = Object.keys(rows[0]).filter((k) => rows.some((r) => r[k] !== null && r[k] !== undefined));
      const header = ws.addRow(keys);
      styleHeaderRow(header);
      for (const r of rows) {
        ws.addRow(sanitizeExcelRow(keys.map((k) => r[k] ?? "")));
      }
    } else {
      ws.addRow(["No records matched the selected period."]);
    }
  }

  autoFitColumns(ws);
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export async function buildFullDataExportWorkbook(sheets: {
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
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const entries: Array<[string, Array<Record<string, unknown>>]> = [
    ["Products", sheets.products],
    ["Batches", sheets.batches],
    ["Suppliers", sheets.suppliers],
    ["Customers", sheets.customers],
    ["Purchases", sheets.purchases],
    ["Sales", sheets.sales],
    ["Sale_Items", sheets.saleItems],
    ["Sale_Returns", sheets.saleReturns],
    ["Supplier_Ledger", sheets.supplierLedger],
    ["Customer_Ledger", sheets.customerLedger],
    ["Controlled_Register", sheets.controlledRegister],
    ["Audit_Logs", sheets.auditLogs],
  ];

  for (const [name, rows] of entries) {
    const ws = wb.addWorksheet(name);
    if (rows.length > 0) {
      const keys = Object.keys(rows[0]);
      const header = ws.addRow(keys);
      styleHeaderRow(header);
      for (const r of rows) {
        ws.addRow(sanitizeExcelRow(keys.map((k) => r[k] ?? "")));
      }
    } else {
      ws.addRow(["No records"]);
    }
    autoFitColumns(ws);
  }

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}
