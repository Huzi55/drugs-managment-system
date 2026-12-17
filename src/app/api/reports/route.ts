import { NextRequest, NextResponse } from "next/server";
import {
  generateReportData,
  getFullDataExportSheets,
  listControlledDrugRegister,
  type ReportTypeKey,
} from "@/db/store";
import { requireAuth } from "@/lib/auth";
import {
  buildControlledRegisterWorkbook,
  buildFullDataExportWorkbook,
  buildReportWorkbook,
} from "@/lib/reports-excel";

const VALID_REPORT_TYPES: ReportTypeKey[] = [
  "daily_sales_cash",
  "profit_margin",
  "expiry_loss",
  "near_expiry_suppliers",
  "stock_valuation",
  "controlled_register",
  "supplier_ledger",
  "discount_return_void",
  "dead_stock",
  "top_slow_moving",
  "supplier_purchases",
  "stock_variance",
];

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { role } = auth.ctx.user;
  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") || "daily_sales_cash";
  const from = searchParams.get("from") || undefined;
  const to = searchParams.get("to") || undefined;
  const deadStockDaysParam = searchParams.get("deadStockDays");
  const deadStockDays = deadStockDaysParam ? Number(deadStockDaysParam) : undefined;
  const format = searchParams.get("format") || "json";

  if (type === "full_data_export") {
    if (role !== "owner" && role !== "admin") {
      return NextResponse.json(
        { error: "Full data ownership export is restricted to Owner and System Admin." },
        { status: 403 }
      );
    }
    const sheets = getFullDataExportSheets(role);
    if (format === "xlsx") {
      const buffer = await buildFullDataExportWorkbook(sheets);
      const filename = `medcore-full-data-export-${new Date().toISOString().slice(0, 10)}.xlsx`;
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }
    return NextResponse.json({ type, sheets });
  }

  if (!VALID_REPORT_TYPES.includes(type as ReportTypeKey)) {
    return NextResponse.json({ error: "Unsupported report type." }, { status: 400 });
  }

  const reportType = type as ReportTypeKey;

  if (reportType === "profit_margin" && role !== "owner") {
    return NextResponse.json(
      { error: "Profit & Margin report is strictly restricted to the Owner role." },
      { status: 403 }
    );
  }
  if (reportType === "controlled_register" && role !== "owner" && role !== "pharmacist") {
    return NextResponse.json(
      { error: "Controlled Drug Register report is restricted to Owner and Pharmacist." },
      { status: 403 }
    );
  }
  if (
    (reportType === "supplier_ledger" || reportType === "supplier_purchases") &&
    role !== "owner" &&
    role !== "pharmacist"
  ) {
    return NextResponse.json(
      { error: "Supplier reports are restricted to Owner and Pharmacist." },
      { status: 403 }
    );
  }

  try {
    const data = generateReportData(reportType, { from, to, deadStockDays }, role);

    if (format === "xlsx") {
      const buffer =
        reportType === "controlled_register"
          ? await buildControlledRegisterWorkbook(listControlledDrugRegister({ from, to }))
          : await buildReportWorkbook(reportType, data);
      const filename = `medcore-${reportType}-${new Date().toISOString().slice(0, 10)}.xlsx`;
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }

    return NextResponse.json(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "REPORT_FAILED";
    if (msg === "FORBIDDEN_PROFIT_REPORT") {
      return NextResponse.json(
        { error: "Profit & Margin report is strictly restricted to the Owner role." },
        { status: 403 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
