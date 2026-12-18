import { NextRequest, NextResponse } from "next/server";
import {
  generateReportData,
  getFullDataExportSheets,
  getSettings,
  listControlledDrugRegister,
  type ReportTypeKey,
} from "@/db/store";
import { requireAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import {
  buildControlledRegisterWorkbook,
  buildFullDataExportWorkbook,
  buildReportWorkbook,
} from "@/lib/reports-excel";
import { buildReportCsv, buildReportPdf } from "@/lib/reports-pdf";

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
  "gst_fbr_tax",
  "customer_credit",
];

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { user, permissions } = auth.ctx;
  const role = user.role;
  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") || "daily_sales_cash";
  const from = searchParams.get("from") || undefined;
  const to = searchParams.get("to") || undefined;
  const deadStockDaysParam = searchParams.get("deadStockDays");
  const deadStockDays = deadStockDaysParam ? Number(deadStockDaysParam) : undefined;
  const format = searchParams.get("format") || "json";

  if (type === "full_data_export") {
    if (!hasPermission(role, "system.admin", permissions)) {
      return NextResponse.json(
        { error: "Full data ownership export requires the system.admin permission." },
        { status: 403 }
      );
    }
    const sheets = getFullDataExportSheets(role, permissions);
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

  if (reportType === "profit_margin" && !hasPermission(role, "reports.profit_cost", permissions)) {
    return NextResponse.json(
      { error: "Profit & Margin report requires the reports.profit_cost permission." },
      { status: 403 }
    );
  }
  if (
    reportType === "controlled_register" &&
    !hasPermission(role, "pos.controlled_drug_sale", permissions)
  ) {
    return NextResponse.json(
      { error: "Controlled Drug Register report requires the pos.controlled_drug_sale permission." },
      { status: 403 }
    );
  }
  if (
    (reportType === "supplier_ledger" || reportType === "supplier_purchases") &&
    !hasPermission(role, "purchases.manage", permissions)
  ) {
    return NextResponse.json(
      { error: "Supplier reports require the purchases.manage permission." },
      { status: 403 }
    );
  }

  const settingsForGate = getSettings();
  if (reportType === "gst_fbr_tax" && !settingsForGate.moduleFbrEnabled) {
    return NextResponse.json(
      { error: "GST / FBR Tax report requires the FBR / GST module to be enabled in Settings." },
      { status: 403 }
    );
  }
  if (reportType === "customer_credit" && !settingsForGate.moduleCreditEnabled) {
    return NextResponse.json(
      { error: "Customer Credit / Udhaar report requires the Credit / Udhaar module to be enabled in Settings." },
      { status: 403 }
    );
  }

  try {
    const data = generateReportData(reportType, { from, to, deadStockDays }, role, permissions);
    const todayStamp = new Date().toISOString().slice(0, 10);

    if (format === "xlsx") {
      const buffer =
        reportType === "controlled_register"
          ? await buildControlledRegisterWorkbook(listControlledDrugRegister({ from, to }))
          : await buildReportWorkbook(reportType, data);
      const filename = `medcore-${reportType}-${todayStamp}.xlsx`;
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }

    if (format === "pdf") {
      const settings = getSettings();
      const buffer = await buildReportPdf(reportType, data, {
        shopName: settings.shopName,
        address: settings.address,
        phone: settings.phone,
        drugSaleLicenseNo: settings.drugSaleLicenseNo,
        ntn: settings.ntn,
      });
      const filename = `medcore-${reportType}-${todayStamp}.pdf`;
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }

    if (format === "csv") {
      const settings = getSettings();
      const csvText = buildReportCsv(reportType, data, {
        shopName: settings.shopName,
        address: settings.address,
        phone: settings.phone,
        drugSaleLicenseNo: settings.drugSaleLicenseNo,
        ntn: settings.ntn,
      });
      const filename = `medcore-${reportType}-${todayStamp}.csv`;
      return new NextResponse(csvText, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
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
    if (msg === "FORBIDDEN_SUPPLIER_REPORT" || msg === "FORBIDDEN_CONTROLLED_REPORT") {
      return NextResponse.json({ error: "Permission denied for requested report." }, { status: 403 });
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
