"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Printer,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import { formatPKR } from "@/lib/currency";
import type { ReportTypeKey } from "@/db/store";

interface ReportTabDef {
  key: ReportTypeKey;
  labelEn: string;
  labelUr: string;
  visible: (
    canFn: (key: "reports.profit_cost" | "pos.controlled_drug_sale" | "purchases.manage") => boolean,
    opts?: { moduleFbrEnabled?: boolean; moduleCreditEnabled?: boolean }
  ) => boolean;
}

const REPORT_TABS: ReportTabDef[] = [
  {
    key: "daily_sales_cash",
    labelEn: "Daily Sales & Cash",
    labelUr: "روزانہ فروخت اور کیش",
    visible: () => true,
  },
  {
    key: "profit_margin",
    labelEn: "Profit & Margin",
    labelUr: "منافع اور مارجن",
    visible: (canFn) => canFn("reports.profit_cost"),
  },
  {
    key: "expiry_loss",
    labelEn: "Expiry Loss",
    labelUr: "ایکسپائری نقصان",
    visible: () => true,
  },
  {
    key: "near_expiry_suppliers",
    labelEn: "Near-Expiry Suppliers",
    labelUr: "قریب ایکسپائری سپلائرز",
    visible: () => true,
  },
  {
    key: "stock_valuation",
    labelEn: "Stock Valuation",
    labelUr: "اسٹاک مالیت",
    visible: () => true,
  },
  {
    key: "controlled_register",
    labelEn: "DRAP Controlled Register",
    labelUr: "ڈریپ کنٹرولڈ رجسٹر",
    visible: (canFn) => canFn("pos.controlled_drug_sale"),
  },
  {
    key: "supplier_ledger",
    labelEn: "Supplier Ledger & Dues",
    labelUr: "سپلائر کھاتہ اور واجبات",
    visible: (canFn) => canFn("purchases.manage"),
  },
  {
    key: "discount_return_void",
    labelEn: "Discounts, Returns & Voids",
    labelUr: "ڈسکاؤنٹ، واپسی اور وائیڈ",
    visible: () => true,
  },
  {
    key: "dead_stock",
    labelEn: "Dead Stock (P1)",
    labelUr: "ڈیڈ اسٹاک",
    visible: () => true,
  },
  {
    key: "top_slow_moving",
    labelEn: "Top & Slow Moving (P1)",
    labelUr: "تیز اور سست فروخت",
    visible: () => true,
  },
  {
    key: "supplier_purchases",
    labelEn: "Supplier Purchases (P1)",
    labelUr: "سپلائر خریداری",
    visible: (canFn) => canFn("purchases.manage"),
  },
  {
    key: "stock_variance",
    labelEn: "Stock Variance (P1)",
    labelUr: "اسٹاک فرق",
    visible: () => true,
  },
  {
    key: "gst_fbr_tax",
    labelEn: "GST / FBR Tax (P2)",
    labelUr: "جی ایس ٹی / ایف بی آر ٹیکس",
    visible: (_canFn, opts) => Boolean(opts?.moduleFbrEnabled),
  },
  {
    key: "customer_credit",
    labelEn: "Customer Credit / Udhaar (P2)",
    labelUr: "کسٹمر ادھار کھاتہ",
    visible: (_canFn, opts) => Boolean(opts?.moduleCreditEnabled),
  },
];

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getDaysAgoIso(days: number): string {
  const d = new Date(Date.now() - days * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

function getMonthStartIso(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

export function ReportsView() {
  const { user, settings, apiFetch, language, t, can } = useAppSession();
  const [activeReport, setActiveReport] = useState<ReportTypeKey>("daily_sales_cash");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [deadStockDays, setDeadStockDays] = useState<number>(settings?.deadStockDays || 60);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [reportData, setReportData] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (settings?.deadStockDays) {
      setDeadStockDays(settings.deadStockDays);
    }
  }, [settings?.deadStockDays]);

  const isOwner = can("reports.profit_cost");
  const canFullExport = can("system.admin");

  const visibleTabs = useMemo(
    () =>
      REPORT_TABS.filter((tab) =>
        tab.visible(can, {
          moduleFbrEnabled: settings?.moduleFbrEnabled,
          moduleCreditEnabled: settings?.moduleCreditEnabled,
        })
      ),
    [can, settings?.moduleCreditEnabled, settings?.moduleFbrEnabled]
  );

  useEffect(() => {
    if (!visibleTabs.some((tab) => tab.key === activeReport) && visibleTabs.length > 0) {
      setActiveReport(visibleTabs[0].key);
    }
  }, [activeReport, visibleTabs]);

  const buildQuery = useCallback(
    (typeParam: string, format?: "xlsx" | "pdf" | "csv") => {
      const params = new URLSearchParams();
      params.set("type", typeParam);
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);
      if (typeParam === "dead_stock") {
        params.set("deadStockDays", String(Math.max(1, Math.floor(deadStockDays || 60))));
      }
      if (format) params.set("format", format);
      return params.toString();
    },
    [deadStockDays, fromDate, toDate]
  );

  const loadReport = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const qs = buildQuery(activeReport);
      const res = await apiFetch(`/api/reports?${qs}`);
      const json = await res.json();
      if (!res.ok) {
        setReportData(null);
        setError(json.error || "Failed to generate report.");
      } else {
        setReportData(json);
      }
    } catch {
      setReportData(null);
      setError("Network error while loading report.");
    } finally {
      setLoading(false);
    }
  }, [activeReport, apiFetch, buildQuery, user]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  async function downloadReportFile(
    typeParam: string,
    filenamePrefix: string,
    format: "xlsx" | "pdf" | "csv"
  ) {
    setExporting(true);
    setError(null);
    try {
      const qs = buildQuery(typeParam, format);
      const res = await apiFetch(`/api/reports?${qs}`);
      if (!res.ok) {
        const json = await res.json();
        setError(json.error || `${format.toUpperCase()} export failed.`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${filenamePrefix}-${getTodayIso()}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError(`Network error during ${format.toUpperCase()} export.`);
    } finally {
      setExporting(false);
    }
  }

  if (!user) return null;

  const activeTabMeta = visibleTabs.find((tab) => tab.key === activeReport) || visibleTabs[0];
  const pkr = (val: number | null | undefined) =>
    val === null || val === undefined
      ? "—"
      : formatPKR(val, { locale: language });

  function renderReportBody() {
    if (loading) {
      return (
        <div className="py-12 text-center text-xs text-slate-500">
          Generating report...
        </div>
      );
    }
    if (!reportData) {
      return (
        <div className="py-12 text-center text-xs text-slate-500">
          No report data available.
        </div>
      );
    }

    const summary = reportData.summary || {};

    if (activeReport === "daily_sales_cash") {
      const pm = summary.paymentTotals || {};
      const dailyRows = (reportData.dailyRows || []) as Array<Record<string, unknown>>;
      const shiftRows = (reportData.shiftRows || []) as Array<Record<string, unknown>>;
      return (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            <SummaryCard label="Completed Bills" value={String(summary.totalBills ?? 0)} />
            <SummaryCard label="Voided Bills" value={String(summary.voidedBills ?? 0)} />
            <SummaryCard label="Gross Sales" value={pkr(summary.grossSales)} />
            <SummaryCard label="Discounts" value={pkr(summary.totalDiscounts)} />
            <SummaryCard label="Returns" value={pkr(summary.returnsTotal)} />
            <SummaryCard label="Net After Returns" value={pkr(summary.netAfterReturns)} highlight />
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-5">
            <MiniStat label="Cash" value={pkr(pm.cash)} />
            <MiniStat label="Card" value={pkr(pm.card)} />
            <MiniStat label="JazzCash" value={pkr(pm.jazzcash)} />
            <MiniStat label="Easypaisa" value={pkr(pm.easypaisa)} />
            <MiniStat label="Bank / Raast" value={pkr(pm.bank_raast)} />
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Daily Sales Breakdown
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-xs">
                <thead>
                  <tr className="border-b border-slate-300 text-slate-600">
                    <th className="py-2 pe-3 text-start">Date</th>
                    <th className="py-2 px-3 text-end">Bills</th>
                    <th className="py-2 px-3 text-end">Voided</th>
                    <th className="py-2 px-3 text-end">Gross</th>
                    <th className="py-2 px-3 text-end">Discounts</th>
                    <th className="py-2 px-3 text-end">Net Sales</th>
                    <th className="py-2 px-3 text-end">Returns</th>
                    <th className="py-2 ps-3 text-end">Net After Returns</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dailyRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-500">
                        No sales in selected date range.
                      </td>
                    </tr>
                  ) : (
                    dailyRows.map((row) => (
                      <tr key={String(row.date)} className="hover:bg-slate-50">
                        <td className="py-2 pe-3 font-mono tabular-nums">{String(row.date)}</td>
                        <td className="py-2 px-3 text-end font-mono tabular-nums">{String(row.billsCount)}</td>
                        <td className="py-2 px-3 text-end font-mono tabular-nums text-red-700">{String(row.voidedCount)}</td>
                        <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(row.grossSales))}</td>
                        <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(row.discounts))}</td>
                        <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(row.netSales))}</td>
                        <td className="py-2 px-3 text-end font-mono tabular-nums text-amber-700">{pkr(Number(row.returnsAmount))}</td>
                        <td className="py-2 ps-3 text-end font-mono font-bold tabular-nums text-teal-800">
                          {pkr(Number(row.netAfterReturns))}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Shift Cash Reconciliation
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-xs">
                <thead>
                  <tr className="border-b border-slate-300 text-slate-600">
                    <th className="py-2 pe-3 text-start">Opened By</th>
                    <th className="py-2 px-3 text-start">Status</th>
                    <th className="py-2 px-3 text-end">Opening</th>
                    <th className="py-2 px-3 text-end">Cash Sales</th>
                    <th className="py-2 px-3 text-end">Cash In/Out</th>
                    <th className="py-2 px-3 text-end">Expected</th>
                    <th className="py-2 px-3 text-end">Counted</th>
                    <th className="py-2 ps-3 text-end">Variance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shiftRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-500">
                        No shifts in selected date range.
                      </td>
                    </tr>
                  ) : (
                    shiftRows.map((sh) => {
                      const diff =
                        sh.cashDifference !== null && sh.cashDifference !== undefined
                          ? Number(sh.cashDifference)
                          : null;
                      return (
                        <tr key={String(sh.shiftId)} className="hover:bg-slate-50">
                          <td className="py-2 pe-3">
                            <div className="font-medium text-slate-900">{String(sh.openedByName)}</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {String(sh.openedAt).slice(0, 16).replace("T", " ")}
                            </div>
                          </td>
                          <td className="py-2 px-3 uppercase font-mono text-[11px]">{String(sh.status)}</td>
                          <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(sh.openingCash))}</td>
                          <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(sh.cashSales))}</td>
                          <td className="py-2 px-3 text-end font-mono tabular-nums">
                            +{Number(sh.cashIn)} / -{Number(sh.cashOut)}
                          </td>
                          <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(sh.expectedCash))}</td>
                          <td className="py-2 px-3 text-end font-mono tabular-nums">
                            {sh.countedCash !== null && sh.countedCash !== undefined
                              ? pkr(Number(sh.countedCash))
                              : "—"}
                          </td>
                          <td
                            className={`py-2 ps-3 text-end font-mono font-semibold tabular-nums ${
                              diff === null
                                ? "text-slate-400"
                                : diff === 0
                                ? "text-emerald-700"
                                : "text-red-700"
                            }`}
                          >
                            {diff === null ? "Open" : pkr(diff)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      );
    }

    if (activeReport === "profit_margin") {
      if (!isOwner) {
        return (
          <div className="py-10 text-center text-xs text-red-700">
            <Lock className="mx-auto mb-2 h-6 w-6" />
            Profit &amp; Margin data is strictly restricted to the Owner role.
          </div>
        );
      }
      const rows = (reportData.rows || []) as Array<Record<string, unknown>>;
      return (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SummaryCard label="Total Revenue" value={pkr(summary.totalRevenue)} />
            <SummaryCard label="Bonus-Adj Cost" value={pkr(summary.totalCost)} />
            <SummaryCard label="Gross Profit" value={pkr(summary.totalProfit)} highlight />
            <SummaryCard
              label="Margin %"
              value={`${Number(summary.overallMarginPct ?? 0).toFixed(2)}%`}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-slate-600">
                  <th className="py-2 pe-3 text-start">Bill No.</th>
                  <th className="py-2 px-3 text-start">Date</th>
                  <th className="py-2 px-3 text-start">Medicine &amp; Batch</th>
                  <th className="py-2 px-3 text-end">Net Units</th>
                  <th className="py-2 px-3 text-end">Revenue</th>
                  <th className="py-2 px-3 text-end">Bonus Cost</th>
                  <th className="py-2 px-3 text-end">Gross Profit</th>
                  <th className="py-2 ps-3 text-end">Margin %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-500">
                      No completed sales items in selected date range.
                    </td>
                  </tr>
                ) : (
                  rows.map((r, idx) => (
                    <tr key={`${r.billNo}-${r.batchNo}-${idx}`} className="hover:bg-slate-50">
                      <td className="py-2 pe-3 font-mono">{String(r.billNo)}</td>
                      <td className="py-2 px-3 font-mono text-slate-600">{String(r.date)}</td>
                      <td className="py-2 px-3">
                        <div className="font-medium text-slate-900">{String(r.productName)}</div>
                        <div className="font-mono text-[11px] text-slate-500">B: {String(r.batchNo)}</div>
                      </td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{String(r.qtySmallestNet)}</td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.revenue))}</td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.cost))}</td>
                      <td className="py-2 px-3 text-end font-mono font-semibold text-emerald-700 tabular-nums">
                        {pkr(Number(r.grossProfit))}
                      </td>
                      <td className="py-2 ps-3 text-end font-mono tabular-nums">
                        {Number(r.marginPct).toFixed(2)}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (activeReport === "expiry_loss") {
      const rows = (reportData.rows || []) as Array<Record<string, unknown>>;
      return (
        <div className="space-y-5">
          <div className={`grid grid-cols-2 gap-3 ${isOwner ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
            <SummaryCard label="Affected Entries" value={String(summary.rowsCount ?? 0)} />
            <SummaryCard label="Units Lost / Locked" value={String(summary.totalUnitsLost ?? 0)} />
            <SummaryCard label="MRP Value Lost" value={pkr(summary.totalMrpValue)} highlight />
            {isOwner && (
              <SummaryCard label="Cost Loss (Owner)" value={pkr(summary.totalCostLoss)} />
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-slate-600">
                  <th className="py-2 pe-3 text-start">Source</th>
                  <th className="py-2 px-3 text-start">Medicine &amp; Batch</th>
                  <th className="py-2 px-3 text-start">Expiry</th>
                  <th className="py-2 px-3 text-start">Supplier</th>
                  <th className="py-2 px-3 text-end">Units</th>
                  <th className="py-2 px-3 text-end">MRP Value</th>
                  {isOwner && <th className="py-2 px-3 text-end">Cost Loss</th>}
                  <th className="py-2 ps-3 text-start">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={isOwner ? 8 : 7} className="py-6 text-center text-slate-500">
                      No expiry or non-sellable stock losses recorded.
                    </td>
                  </tr>
                ) : (
                  rows.map((r, idx) => (
                    <tr key={`${r.batchNo}-${idx}`} className="hover:bg-slate-50">
                      <td className="py-2 pe-3 font-medium text-red-700">{String(r.source)}</td>
                      <td className="py-2 px-3">
                        <div className="font-medium text-slate-900">{String(r.productName)}</div>
                        <div className="font-mono text-[11px] text-slate-500">B: {String(r.batchNo)}</div>
                      </td>
                      <td className="py-2 px-3 font-mono">{String(r.expiryDate)}</td>
                      <td className="py-2 px-3">{String(r.supplierName)}</td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{String(r.unitsLost)}</td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.mrpValue))}</td>
                      {isOwner && (
                        <td className="py-2 px-3 text-end font-mono font-semibold text-red-700 tabular-nums">
                          {pkr(r.costLoss as number | null)}
                        </td>
                      )}
                      <td className="py-2 ps-3 text-slate-600">{String(r.notes)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (activeReport === "near_expiry_suppliers") {
      const rows = (reportData.rows || []) as Array<Record<string, unknown>>;
      return (
        <div className="space-y-5">
          <div className={`grid grid-cols-2 gap-3 ${isOwner ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
            <SummaryCard label="At-Risk Batches" value={String(summary.batchesCount ?? 0)} />
            <SummaryCard label="Units at Risk" value={String(summary.totalUnitsAtRisk ?? 0)} />
            <SummaryCard label="MRP at Risk" value={pkr(summary.totalMrpAtRisk)} highlight />
            {isOwner && (
              <SummaryCard label="Cost at Risk (Owner)" value={pkr(summary.totalCostAtRisk)} />
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-slate-600">
                  <th className="py-2 pe-3 text-start">Supplier</th>
                  <th className="py-2 px-3 text-start">Medicine &amp; Batch</th>
                  <th className="py-2 px-3 text-start">Window / Days</th>
                  <th className="py-2 px-3 text-start">Stock</th>
                  <th className="py-2 px-3 text-end">MRP Value</th>
                  {isOwner && <th className="py-2 px-3 text-end">Cost Value</th>}
                  <th className="py-2 px-3 text-start">Return Eligible</th>
                  <th className="py-2 ps-3 text-start">Suggested Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={isOwner ? 8 : 7} className="py-6 text-center text-slate-500">
                      No near-expiry batches within {settings?.primaryExpiryAlertDays ?? 90} days.
                    </td>
                  </tr>
                ) : (
                  rows.map((r, idx) => (
                    <tr key={`${r.batchNo}-${idx}`} className="hover:bg-slate-50">
                      <td className="py-2 pe-3">
                        <div className="font-medium text-slate-900">{String(r.supplierName)}</div>
                        <div className="font-mono text-[11px] text-slate-500">{String(r.supplierPhone)}</div>
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-medium text-slate-900">{String(r.productName)}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          B: {String(r.batchNo)} · Exp {String(r.expiryDate)}
                        </div>
                      </td>
                      <td className="py-2 px-3 font-mono">
                        <span
                          className={
                            String(r.alertWindow).toLowerCase().includes("urgent")
                              ? "font-semibold text-red-700"
                              : "font-semibold text-amber-700"
                          }
                        >
                          {String(r.alertWindow)} ({String(r.daysRemaining)}d)
                        </span>
                      </td>
                      <td className="py-2 px-3">{String(r.packBreakdown)}</td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.mrpValue))}</td>
                      {isOwner && (
                        <td className="py-2 px-3 text-end font-mono tabular-nums">
                          {pkr(r.costValue as number | null)}
                        </td>
                      )}
                      <td className="py-2 px-3 font-semibold">
                        {r.returnEligible ? (
                          <span className="text-emerald-700">Yes (&ge;{String(r.expiryReturnDays)}d)</span>
                        ) : (
                          <span className="text-slate-500">No</span>
                        )}
                      </td>
                      <td className="py-2 ps-3 font-medium text-teal-800">{String(r.suggestedAction)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (activeReport === "stock_valuation") {
      const rows = (reportData.rows || []) as Array<Record<string, unknown>>;
      return (
        <div className="space-y-5">
          <div className={`grid grid-cols-2 gap-3 ${isOwner ? "sm:grid-cols-5" : "sm:grid-cols-3"}`}>
            <SummaryCard label="Active SKUs" value={String(summary.activeSkus ?? 0)} />
            <SummaryCard label="Sellable Units" value={String(summary.totalSellableUnits ?? 0)} />
            <SummaryCard label="MRP Valuation" value={pkr(summary.totalMrpValuation)} highlight />
            {isOwner && (
              <>
                <SummaryCard label="Cost Valuation" value={pkr(summary.totalCostValuation)} />
                <SummaryCard label="Potential Profit" value={pkr(summary.totalPotentialProfit)} />
              </>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-slate-600">
                  <th className="py-2 pe-3 text-start">Medicine</th>
                  <th className="py-2 px-3 text-start">Category</th>
                  <th className="py-2 px-3 text-start">Sellable Pack Breakdown</th>
                  <th className="py-2 px-3 text-end">MRP Valuation</th>
                  {isOwner && <th className="py-2 px-3 text-end">Cost Valuation</th>}
                  {isOwner && <th className="py-2 ps-3 text-end">Potential Profit</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={String(r.productId)} className="hover:bg-slate-50">
                    <td className="py-2 pe-3">
                      <div className="font-medium text-slate-900">{String(r.brandName)}</div>
                      <div className="text-[11px] text-slate-500">{String(r.genericFormula)}</div>
                    </td>
                    <td className="py-2 px-3">{String(r.category)}</td>
                    <td className="py-2 px-3 font-mono text-[11px]">{String(r.packBreakdown)}</td>
                    <td className="py-2 px-3 text-end font-mono font-semibold tabular-nums">
                      {pkr(Number(r.mrpValuation))}
                    </td>
                    {isOwner && (
                      <td className="py-2 px-3 text-end font-mono tabular-nums">
                        {pkr(r.costValuation as number | null)}
                      </td>
                    )}
                    {isOwner && (
                      <td className="py-2 ps-3 text-end font-mono font-semibold text-emerald-700 tabular-nums">
                        {pkr(r.potentialProfit as number | null)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (activeReport === "controlled_register") {
      const rows = (reportData.rows || []) as Array<Record<string, unknown>>;
      return (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SummaryCard label="Register Entries" value={String(summary.entriesCount ?? 0)} />
            <SummaryCard label="Total In (+)" value={String(summary.totalIn ?? 0)} />
            <SummaryCard label="Total Out (-)" value={String(summary.totalOut ?? 0)} />
            <SummaryCard
              label="Balance Verified"
              value={`${summary.integrityValidCount ?? 0}/${summary.entriesCount ?? 0}`}
              highlight
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-slate-600">
                  <th className="py-2 pe-3 text-start">Date &amp; Type</th>
                  <th className="py-2 px-3 text-start">Ref No.</th>
                  <th className="py-2 px-3 text-start">Medicine &amp; Batch</th>
                  <th className="py-2 px-3 text-start">Patient / Doctor / Rx</th>
                  <th className="py-2 px-3 text-end">Open</th>
                  <th className="py-2 px-3 text-end">In</th>
                  <th className="py-2 px-3 text-end">Out</th>
                  <th className="py-2 ps-3 text-end">Close</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-500">
                      No controlled drug register entries in selected date range.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={String(r.id)} className="hover:bg-slate-50">
                      <td className="py-2 pe-3 font-mono text-[11px]">
                        <div>{String(r.entryDate)}</div>
                        <div className="uppercase text-slate-500">{String(r.entryType)}</div>
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px]">{String(r.refNo)}</td>
                      <td className="py-2 px-3">
                        <div className="font-medium text-slate-900">
                          {String(r.productBrandName)} {String(r.productStrength)}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">B: {String(r.batchNo)}</div>
                      </td>
                      <td className="py-2 px-3 text-[11px]">
                        {r.patientName ? (
                          <div>
                            {String(r.patientName)} · Dr. {String(r.doctorName || "—")} · Rx:{" "}
                            {String(r.prescriptionRef || "—")}
                          </div>
                        ) : (
                          <span className="text-slate-400">Stock Receipt (GRN)</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{String(r.openingQty)}</td>
                      <td className="py-2 px-3 text-end font-mono text-emerald-700 tabular-nums">
                        +{String(r.inQty)}
                      </td>
                      <td className="py-2 px-3 text-end font-mono text-red-700 tabular-nums">
                        -{String(r.outQty)}
                      </td>
                      <td className="py-2 ps-3 text-end font-mono font-bold tabular-nums">
                        {String(r.closingQty)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (activeReport === "supplier_ledger") {
      const rows = (reportData.rows || []) as Array<Record<string, unknown>>;
      return (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SummaryCard label="Total Payable" value={pkr(summary.totalPayable)} highlight />
            <SummaryCard label="Overdue Amount" value={pkr(summary.totalOverdue)} />
            <SummaryCard label="Due <= 3 Days" value={pkr(summary.totalDueSoon)} />
            <SummaryCard label="Active Reminders" value={String(summary.remindersCount ?? 0)} />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-slate-600">
                  <th className="py-2 pe-3 text-start">Supplier</th>
                  <th className="py-2 px-3 text-end">Purchases</th>
                  <th className="py-2 px-3 text-end">Payments</th>
                  <th className="py-2 px-3 text-end">Returns</th>
                  <th className="py-2 px-3 text-end">Current Balance</th>
                  <th className="py-2 px-3 text-end">Overdue</th>
                  <th className="py-2 ps-3 text-end">Due &le; 3d</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={String(r.supplierId)} className="hover:bg-slate-50">
                    <td className="py-2 pe-3">
                      <div className="font-medium text-slate-900">{String(r.name)}</div>
                      <div className="font-mono text-[11px] text-slate-500">{String(r.phone)}</div>
                    </td>
                    <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.purchasesTotal))}</td>
                    <td className="py-2 px-3 text-end font-mono text-emerald-700 tabular-nums">
                      {pkr(Number(r.paymentsTotal))}
                    </td>
                    <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.returnsTotal))}</td>
                    <td className="py-2 px-3 text-end font-mono font-bold tabular-nums">
                      {pkr(Number(r.currentBalance))}
                    </td>
                    <td className="py-2 px-3 text-end font-mono font-semibold text-red-700 tabular-nums">
                      {pkr(Number(r.overdueAmount))}
                    </td>
                    <td className="py-2 ps-3 text-end font-mono font-semibold text-amber-700 tabular-nums">
                      {pkr(Number(r.dueSoonAmount))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (activeReport === "discount_return_void") {
      const rows = (reportData.rows || []) as Array<Record<string, unknown>>;
      return (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <SummaryCard label="Total Discounts" value={pkr(summary.totalDiscounts)} />
            <SummaryCard label="PIN Overrides" value={String(summary.totalOverrides ?? 0)} />
            <SummaryCard label="Voided Bills" value={String(summary.totalVoidedBills ?? 0)} />
            <SummaryCard label="Voided Value" value={pkr(summary.totalVoidedAmount)} />
            <SummaryCard label="Returns Count" value={String(summary.totalReturnsCount ?? 0)} />
            <SummaryCard label="Returns Value" value={pkr(summary.totalReturnsAmount)} highlight />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-slate-600">
                  <th className="py-2 pe-3 text-start">Staff Member</th>
                  <th className="py-2 px-3 text-end">Bills</th>
                  <th className="py-2 px-3 text-end">Gross Sales</th>
                  <th className="py-2 px-3 text-end">Item Disc.</th>
                  <th className="py-2 px-3 text-end">Bill Disc.</th>
                  <th className="py-2 px-3 text-end">Total Disc.</th>
                  <th className="py-2 px-3 text-end">Overrides</th>
                  <th className="py-2 px-3 text-end">Voided</th>
                  <th className="py-2 ps-3 text-end">Returns</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-6 text-center text-slate-500">
                      No staff activity recorded in selected date range.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={String(r.userId)} className="hover:bg-slate-50">
                      <td className="py-2 pe-3">
                        <div className="font-medium text-slate-900">{String(r.name)}</div>
                        <div className="font-mono text-[11px] uppercase text-slate-500">{String(r.role)}</div>
                      </td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{String(r.completedBills)}</td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.grossSales))}</td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.itemDiscounts))}</td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.billDiscounts))}</td>
                      <td className="py-2 px-3 text-end font-mono font-semibold tabular-nums">
                        {pkr(Number(r.totalDiscounts))}
                      </td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">
                        {String(r.discountOverridesCount)}
                      </td>
                      <td className="py-2 px-3 text-end font-mono text-red-700 tabular-nums">
                        {String(r.voidedBillsCount)} ({pkr(Number(r.voidedAmount))})
                      </td>
                      <td className="py-2 ps-3 text-end font-mono text-amber-700 tabular-nums">
                        {String(r.returnsProcessedCount)} ({pkr(Number(r.returnsAmount))})
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (activeReport === "dead_stock") {
      const rows = (reportData.rows || []) as Array<Record<string, unknown>>;
      return (
        <div className="space-y-5">
          <div className={`grid grid-cols-2 gap-3 ${isOwner ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
            <SummaryCard
              label={`Idle SKUs (${String(reportData.deadStockDays ?? deadStockDays)}d+)`}
              value={`${String(summary.skusCount ?? 0)} (${String(summary.neverSoldCount ?? 0)} never sold)`}
            />
            <SummaryCard label="Total Idle Units" value={String(summary.totalUnits ?? 0)} />
            <SummaryCard label="MRP Value Tied Up" value={pkr(summary.totalMrpValue)} highlight />
            {isOwner && (
              <SummaryCard label="Cost Value (Owner)" value={pkr(summary.totalCostValue)} />
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-slate-600">
                  <th className="py-2 pe-3 text-start">Medicine &amp; Generic</th>
                  <th className="py-2 px-3 text-start">Rack</th>
                  <th className="py-2 px-3 text-start">Sellable Stock</th>
                  <th className="py-2 px-3 text-start">Last Sold</th>
                  <th className="py-2 px-3 text-end">Days Idle</th>
                  <th className="py-2 px-3 text-start">Nearest Expiry</th>
                  <th className="py-2 px-3 text-end">MRP Value</th>
                  {isOwner && <th className="py-2 ps-3 text-end">Cost Value</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={isOwner ? 8 : 7} className="py-6 text-center text-slate-500">
                      No dead stock SKUs exceeding {String(reportData.deadStockDays ?? deadStockDays)} days.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={String(r.productId)} className="hover:bg-slate-50">
                      <td className="py-2 pe-3">
                        <div className="font-medium text-slate-900">{String(r.brandName)}</div>
                        <div className="text-[11px] text-slate-500">{String(r.genericFormula)}</div>
                      </td>
                      <td className="py-2 px-3 font-mono">{String(r.rackLocation)}</td>
                      <td className="py-2 px-3 font-mono text-[11px]">{String(r.packBreakdown)}</td>
                      <td className="py-2 px-3 font-mono">{String(r.lastSoldDate)}</td>
                      <td className="py-2 px-3 text-end font-mono font-bold text-red-700 tabular-nums">
                        {String(r.daysIdle)}d
                      </td>
                      <td className="py-2 px-3 font-mono">{String(r.nearestExpiryDate)}</td>
                      <td className="py-2 px-3 text-end font-mono font-semibold tabular-nums">
                        {pkr(Number(r.mrpValue))}
                      </td>
                      {isOwner && (
                        <td className="py-2 ps-3 text-end font-mono tabular-nums">
                          {pkr(r.costValue as number | null)}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (activeReport === "top_slow_moving") {
      const topRows = (reportData.topRows || []) as Array<Record<string, unknown>>;
      const slowRows = (reportData.slowRows || []) as Array<Record<string, unknown>>;
      return (
        <div className="space-y-6">
          <div className={`grid grid-cols-2 gap-3 ${isOwner ? "sm:grid-cols-5" : "sm:grid-cols-4"}`}>
            <SummaryCard label="Active SKUs" value={String(summary.activeSkus ?? 0)} />
            <SummaryCard label="Selling SKUs" value={String(summary.sellingSkusCount ?? 0)} />
            <SummaryCard label="Zero Moving SKUs" value={String(summary.zeroMovingCount ?? 0)} />
            <SummaryCard label="Revenue" value={pkr(summary.totalRevenue)} highlight />
            {isOwner && (
              <SummaryCard label="Gross Profit (Owner)" value={pkr(summary.totalProfit)} />
            )}
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Top Selling Medicines (Top 25)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-xs">
                <thead>
                  <tr className="border-b border-slate-300 text-slate-600">
                    <th className="py-2 pe-3 text-start">Medicine</th>
                    <th className="py-2 px-3 text-start">Rack</th>
                    <th className="py-2 px-3 text-end">Units Sold</th>
                    <th className="py-2 px-3 text-end">Bills</th>
                    <th className="py-2 px-3 text-end">Revenue</th>
                    {isOwner && <th className="py-2 px-3 text-end">Profit</th>}
                    <th className="py-2 ps-3 text-end">Stock Left</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {topRows.length === 0 ? (
                    <tr>
                      <td colSpan={isOwner ? 7 : 6} className="py-6 text-center text-slate-500">
                        No completed sales in selected date range.
                      </td>
                    </tr>
                  ) : (
                    topRows.map((r) => (
                      <tr key={String(r.productId)} className="hover:bg-slate-50">
                        <td className="py-2 pe-3">
                          <div className="font-medium text-slate-900">{String(r.brandName)}</div>
                          <div className="text-[11px] text-slate-500">{String(r.genericFormula)}</div>
                        </td>
                        <td className="py-2 px-3 font-mono">{String(r.rackLocation)}</td>
                        <td className="py-2 px-3 text-end font-mono font-bold text-teal-800 tabular-nums">
                          {String(r.unitsSold)}
                        </td>
                        <td className="py-2 px-3 text-end font-mono tabular-nums">{String(r.billsCount)}</td>
                        <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.revenue))}</td>
                        {isOwner && (
                          <td className="py-2 px-3 text-end font-mono font-semibold text-emerald-700 tabular-nums">
                            {pkr(r.profit as number | null)}
                          </td>
                        )}
                        <td className="py-2 ps-3 text-end font-mono tabular-nums">{String(r.currentStock)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Slow &amp; Zero Moving Medicines (Bottom 25)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-xs">
                <thead>
                  <tr className="border-b border-slate-300 text-slate-600">
                    <th className="py-2 pe-3 text-start">Medicine</th>
                    <th className="py-2 px-3 text-start">Band</th>
                    <th className="py-2 px-3 text-end">Units Sold</th>
                    <th className="py-2 px-3 text-end">Revenue</th>
                    {isOwner && <th className="py-2 px-3 text-end">Profit</th>}
                    <th className="py-2 ps-3 text-end">On-Hand Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {slowRows.map((r) => (
                    <tr key={`slow-${String(r.productId)}`} className="hover:bg-slate-50">
                      <td className="py-2 pe-3">
                        <div className="font-medium text-slate-900">{String(r.brandName)}</div>
                        <div className="text-[11px] text-slate-500">{String(r.genericFormula)}</div>
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            String(r.movementBand) === "Zero Sale"
                              ? "bg-red-50 text-red-700"
                              : "bg-amber-50 text-amber-800"
                          }`}
                        >
                          {String(r.movementBand)}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{String(r.unitsSold)}</td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.revenue))}</td>
                      {isOwner && (
                        <td className="py-2 px-3 text-end font-mono tabular-nums">
                          {pkr(r.profit as number | null)}
                        </td>
                      )}
                      <td className="py-2 ps-3 text-end font-mono font-semibold tabular-nums">
                        {String(r.currentStock)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      );
    }

    if (activeReport === "supplier_purchases") {
      const rows = (reportData.rows || []) as Array<Record<string, unknown>>;
      return (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <SummaryCard label="GRNs Posted" value={String(summary.totalGrns ?? 0)} />
            <SummaryCard label="Net Purchased" value={pkr(summary.totalNetPurchased)} highlight />
            <SummaryCard label="Trade Discounts" value={pkr(summary.totalTradeDiscount)} />
            <SummaryCard label="Returns Credit" value={pkr(summary.totalReturnsCredit)} />
            <SummaryCard label="Payable Balance" value={pkr(summary.totalPayableBalance)} />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-slate-600">
                  <th className="py-2 pe-3 text-start">Supplier</th>
                  <th className="py-2 px-3 text-end">GRNs</th>
                  <th className="py-2 px-3 text-end">Subtotal</th>
                  <th className="py-2 px-3 text-end">Trade Disc.</th>
                  <th className="py-2 px-3 text-end">Taxes</th>
                  <th className="py-2 px-3 text-end">Net Purchased</th>
                  <th className="py-2 px-3 text-end">Paid on GRNs</th>
                  <th className="py-2 px-3 text-end">Returns Credit</th>
                  <th className="py-2 ps-3 text-end">Current Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={String(r.supplierId)} className="hover:bg-slate-50">
                    <td className="py-2 pe-3">
                      <div className="font-medium text-slate-900">{String(r.supplierName)}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {String(r.phone)} · {String(r.creditDays)}d
                      </div>
                    </td>
                    <td className="py-2 px-3 text-end font-mono tabular-nums">{String(r.grnsCount)}</td>
                    <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.subtotal))}</td>
                    <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.tradeDiscount))}</td>
                    <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.taxesTotal))}</td>
                    <td className="py-2 px-3 text-end font-mono font-semibold tabular-nums">
                      {pkr(Number(r.netPurchased))}
                    </td>
                    <td className="py-2 px-3 text-end font-mono text-emerald-700 tabular-nums">
                      {pkr(Number(r.paidOnGrns))}
                    </td>
                    <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.returnsCredit))}</td>
                    <td className="py-2 ps-3 text-end font-mono font-bold tabular-nums">
                      {pkr(Number(r.currentBalance))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (activeReport === "gst_fbr_tax") {
      const rows = (reportData.rows || []) as Array<Record<string, unknown>>;
      return (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SummaryCard label="Taxed Invoices" value={String(summary.invoicesCount ?? 0)} />
            <SummaryCard label="Taxable Sales" value={pkr(summary.taxableTotal)} />
            <SummaryCard label="Total GST" value={pkr(summary.gstTotal)} highlight />
            <SummaryCard label="Gross w/ Tax" value={pkr(summary.grossWithTaxTotal)} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-slate-600">
                  <th className="py-2 pe-3 text-start">Date</th>
                  <th className="py-2 px-3 text-start">Bill No.</th>
                  <th className="py-2 px-3 text-start">FBR Invoice No.</th>
                  <th className="py-2 px-3 text-start">Customer</th>
                  <th className="py-2 px-3 text-end">Taxable</th>
                  <th className="py-2 px-3 text-end">GST</th>
                  <th className="py-2 ps-3 text-end">Net Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-500">
                      No FBR/GST taxed invoices in the selected period.
                    </td>
                  </tr>
                ) : (
                  rows.map((r, idx) => (
                    <tr key={`${String(r.billNo)}-${idx}`} className="hover:bg-slate-50">
                      <td className="py-2 pe-3 font-mono text-[11px]">{String(r.date)}</td>
                      <td className="py-2 px-3 font-mono text-[11px] font-semibold">{String(r.billNo)}</td>
                      <td className="py-2 px-3 font-mono text-[11px]">{String(r.fbrInvoiceNo)}</td>
                      <td className="py-2 px-3">{String(r.customerName)}</td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.taxableAmount ?? 0))}</td>
                      <td className="py-2 px-3 text-end font-mono font-semibold text-teal-800 tabular-nums">
                        {pkr(Number(r.gstAmount ?? 0))}
                      </td>
                      <td className="py-2 ps-3 text-end font-mono font-semibold tabular-nums">
                        {pkr(Number(r.netTotal ?? 0))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (activeReport === "customer_credit") {
      const rows = (reportData.rows || []) as Array<Record<string, unknown>>;
      return (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <SummaryCard label="Customers" value={String(summary.customersCount ?? 0)} />
            <SummaryCard label="Total Sales" value={pkr(summary.totalSales)} />
            <SummaryCard label="Credit Billed" value={pkr(summary.totalCreditBilled)} />
            <SummaryCard label="Payments Recv" value={pkr(summary.totalPaymentsReceived)} />
            <SummaryCard label="Receivable Bal" value={pkr(summary.totalReceivableBalance)} highlight />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-slate-600">
                  <th className="py-2 pe-3 text-start">Customer</th>
                  <th className="py-2 px-3 text-start">Phone</th>
                  <th className="py-2 px-3 text-end">Visits</th>
                  <th className="py-2 px-3 text-end">Sales</th>
                  <th className="py-2 px-3 text-end">Credit Billed</th>
                  <th className="py-2 px-3 text-end">Repaid</th>
                  <th className="py-2 px-3 text-end">Limit</th>
                  <th className="py-2 ps-3 text-end">Udhaar Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-500">
                      No registered customer records found.
                    </td>
                  </tr>
                ) : (
                  rows.map((r, idx) => (
                    <tr key={`${String(r.customerId)}-${idx}`} className="hover:bg-slate-50">
                      <td className="py-2 pe-3 font-semibold text-slate-900">{String(r.name)}</td>
                      <td className="py-2 px-3 font-mono text-[11px]">{String(r.phone)}</td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{String(r.visitsCount)}</td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.totalSales ?? 0))}</td>
                      <td className="py-2 px-3 text-end font-mono text-amber-800 tabular-nums">
                        {pkr(Number(r.creditBilled ?? 0))}
                      </td>
                      <td className="py-2 px-3 text-end font-mono text-emerald-700 tabular-nums">
                        {pkr(Number(r.paymentsReceived ?? 0))}
                      </td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{pkr(Number(r.creditLimit ?? 0))}</td>
                      <td className="py-2 ps-3 text-end font-mono font-bold text-slate-900 tabular-nums">
                        {pkr(Number(r.creditBalance ?? 0))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // stock_variance
    const rows = (reportData.rows || []) as Array<Record<string, unknown>>;
    return (
      <div className="space-y-5">
        <div className={`grid grid-cols-2 gap-3 ${isOwner ? "sm:grid-cols-5" : "sm:grid-cols-4"}`}>
          <SummaryCard label="Variance Entries" value={String(summary.entriesCount ?? 0)} />
          <SummaryCard label="From Stocktakes" value={String(summary.stocktakeEntriesCount ?? 0)} />
          <SummaryCard label="Manual Adjustments" value={String(summary.manualEntriesCount ?? 0)} />
          <SummaryCard label="Net Variance Units" value={String(summary.netVarianceUnits ?? 0)} highlight />
          {isOwner && (
            <SummaryCard label="Net Cost Impact (Owner)" value={pkr(summary.netCostImpact)} />
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-start text-xs">
            <thead>
              <tr className="border-b border-slate-300 text-slate-600">
                <th className="py-2 pe-3 text-start">Date &amp; Source</th>
                <th className="py-2 px-3 text-start">Reference</th>
                <th className="py-2 px-3 text-start">Medicine &amp; Batch</th>
                <th className="py-2 px-3 text-end">Old</th>
                <th className="py-2 px-3 text-end">New</th>
                <th className="py-2 px-3 text-end">Variance</th>
                {isOwner && <th className="py-2 px-3 text-end">Cost Impact</th>}
                <th className="py-2 px-3 text-start">Actor / Approver</th>
                <th className="py-2 ps-3 text-start">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={isOwner ? 9 : 8} className="py-6 text-center text-slate-500">
                    No stocktake or manual variance adjustments in selected date range.
                  </td>
                </tr>
              ) : (
                rows.map((r, idx) => {
                  const v = Number(r.varianceQty ?? 0);
                  return (
                    <tr key={`${String(r.reference)}-${String(r.batchNo)}-${idx}`} className="hover:bg-slate-50">
                      <td className="py-2 pe-3 font-mono text-[11px]">
                        <div>{String(r.date)}</div>
                        <div className="text-slate-500">{String(r.source)}</div>
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px]">{String(r.reference)}</td>
                      <td className="py-2 px-3">
                        <div className="font-medium text-slate-900">{String(r.productName)}</div>
                        <div className="font-mono text-[11px] text-slate-500">B: {String(r.batchNo)}</div>
                      </td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{String(r.oldQty)}</td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{String(r.newQty)}</td>
                      <td
                        className={`py-2 px-3 text-end font-mono font-bold tabular-nums ${
                          v > 0 ? "text-emerald-700" : v < 0 ? "text-red-700" : "text-slate-500"
                        }`}
                      >
                        {v > 0 ? `+${v}` : v}
                      </td>
                      {isOwner && (
                        <td className="py-2 px-3 text-end font-mono tabular-nums">
                          {pkr(r.costImpact as number | null)}
                        </td>
                      )}
                      <td className="py-2 px-3 text-[11px]">
                        <div>{String(r.actorName)}</div>
                        <div className="text-slate-500">App: {String(r.approvedByName)}</div>
                      </td>
                      <td className="py-2 ps-3 text-slate-600">{String(r.reason)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.reportsCenter.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{t.reportsCenter.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void downloadReportFile(activeReport, `medcore-${activeReport}`, "pdf")}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap disabled:opacity-50"
          >
            <FileText className="h-3.5 w-3.5 text-teal-700" />
            <span>{t.reportsCenter.exportPdf}</span>
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={() => void downloadReportFile(activeReport, `medcore-${activeReport}`, "csv")}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-teal-700" />
            <span>{t.reportsCenter.exportCsv}</span>
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={() => void downloadReportFile(activeReport, `medcore-${activeReport}`, "xlsx")}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-teal-700" />
            <span>{t.reportsCenter.exportXlsx}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>{t.reportsCenter.printReport}</span>
          </button>

          {canFullExport && (
            <button
              type="button"
              disabled={exporting}
              title="Exports 12 sheets: Products, Batches, Suppliers, Customers, Purchases, Sales, Sale_Items, Sale_Returns, Supplier_Ledger, Customer_Ledger, Controlled_Register, Audit_Logs"
              onClick={() =>
                void downloadReportFile("full_data_export", "medcore-full-data-export", "xlsx")
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-teal-700 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 whitespace-nowrap disabled:opacity-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>{t.reportsCenter.fullDataExportBtn}</span>
            </button>
          )}
        </div>
      </div>

      {!isOwner && (
        <div className="no-print flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{t.reportsCenter.ownerOnlyNotice}</span>
        </div>
      )}

      {/* Report Selector Tabs */}
      <div className="no-print flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {visibleTabs.map((tab) => {
          const active = activeReport === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveReport(tab.key)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                active
                  ? "bg-teal-700 text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              {language === "ur" ? tab.labelUr : tab.labelEn}
            </button>
          );
        })}
      </div>

      {/* Date Filters & Presets */}
      <div className="no-print flex flex-wrap items-end justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500">
              {t.reportsCenter.fromLabel}
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="mt-1 rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs focus:border-teal-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500">
              {t.reportsCenter.toLabel}
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="mt-1 rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs focus:border-teal-700 focus:outline-none"
            />
          </div>
          {activeReport === "dead_stock" && (
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-500">
                  Idle Days
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={deadStockDays}
                  onChange={(e) => setDeadStockDays(Number(e.target.value) || 60)}
                  className="mt-1 w-20 rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs focus:border-teal-700 focus:outline-none"
                />
              </div>
              {[30, 60, 90].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDeadStockDays(d)}
                  className={`rounded border px-2.5 py-1.5 text-xs font-semibold ${
                    deadStockDays === d
                      ? "border-teal-700 bg-teal-700 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const today = getTodayIso();
              setFromDate(today);
              setToDate(today);
            }}
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
          >
            {t.reportsCenter.presetToday}
          </button>
          <button
            type="button"
            onClick={() => {
              setFromDate(getDaysAgoIso(7));
              setToDate(getTodayIso());
            }}
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
          >
            {t.reportsCenter.preset7d}
          </button>
          <button
            type="button"
            onClick={() => {
              setFromDate(getMonthStartIso());
              setToDate(getTodayIso());
            }}
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
          >
            {t.reportsCenter.presetMonth}
          </button>
          <button
            type="button"
            onClick={() => {
              setFromDate("");
              setToDate("");
            }}
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
          >
            {t.reportsCenter.presetAll}
          </button>
          <button
            type="button"
            onClick={() => void loadReport()}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {error && (
        <div className="no-print rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Printable A4 Report Surface */}
      <div className="rounded-lg border border-slate-200 bg-white p-6 print:border-0 print:p-0">
        <div className="mb-5 border-b border-slate-200 pb-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {settings?.shopName || "Pharmacy"} —{" "}
                {language === "ur" ? activeTabMeta?.labelUr : activeTabMeta?.labelEn}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                {settings?.address} · DSL: {settings?.drugSaleLicenseNo}
              </p>
            </div>
            <div className="text-end font-mono text-xs text-slate-600 tabular-nums">
              <div>
                Period: {fromDate || "All"} to {toDate || "Present"}
              </div>
              <div>Generated: {getTodayIso()}</div>
            </div>
          </div>
        </div>

        {renderReportBody()}
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
      <div className="text-[11px] font-medium text-slate-500">{label}</div>
      <div
        className={`mt-1 font-mono text-base font-bold tabular-nums ${
          highlight ? "text-teal-800" : "text-slate-900"
        }`}
      >
        {value}
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className="mt-0.5 font-mono text-xs font-bold text-slate-900 tabular-nums">{value}</div>
    </div>
  );
}
