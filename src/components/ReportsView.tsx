"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  FileSpreadsheet,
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
  visible: (role: string) => boolean;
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
    visible: (role) => role === "owner",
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
    visible: (role) => role === "owner" || role === "pharmacist",
  },
  {
    key: "supplier_ledger",
    labelEn: "Supplier Ledger & Dues",
    labelUr: "سپلائر کھاتہ اور واجبات",
    visible: (role) => role === "owner" || role === "pharmacist",
  },
  {
    key: "discount_return_void",
    labelEn: "Discounts, Returns & Voids",
    labelUr: "ڈسکاؤنٹ، واپسی اور وائیڈ",
    visible: () => true,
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
  const { user, settings, apiFetch, language, t } = useAppSession();
  const [activeReport, setActiveReport] = useState<ReportTypeKey>("daily_sales_cash");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [reportData, setReportData] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const role = user?.role || "cashier";
  const isOwner = role === "owner";
  const canFullExport = role === "owner" || role === "admin";

  const visibleTabs = useMemo(
    () => REPORT_TABS.filter((tab) => tab.visible(role)),
    [role]
  );

  useEffect(() => {
    if (!visibleTabs.some((tab) => tab.key === activeReport) && visibleTabs.length > 0) {
      setActiveReport(visibleTabs[0].key);
    }
  }, [activeReport, visibleTabs]);

  const buildQuery = useCallback(
    (typeParam: string, format?: "xlsx") => {
      const params = new URLSearchParams();
      params.set("type", typeParam);
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);
      if (format) params.set("format", format);
      return params.toString();
    },
    [fromDate, toDate]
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

  async function downloadExcel(typeParam: string, filenamePrefix: string) {
    setExporting(true);
    setError(null);
    try {
      const qs = buildQuery(typeParam, "xlsx");
      const res = await apiFetch(`/api/reports?${qs}`);
      if (!res.ok) {
        const json = await res.json();
        setError(json.error || "Excel export failed.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${filenamePrefix}-${getTodayIso()}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("Network error during Excel export.");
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
                      No near-expiry batches within 15 days.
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
                            String(r.alertWindow).includes("7")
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
                          <span className="text-emerald-700">Yes (&le;{String(r.expiryReturnDays)}d)</span>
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

    // discount_return_void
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
            onClick={() => void downloadExcel(activeReport, `medcore-${activeReport}`)}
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
              onClick={() => void downloadExcel("full_data_export", "medcore-full-data-export")}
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
