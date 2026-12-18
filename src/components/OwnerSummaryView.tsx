"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Lock,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import { formatPKR } from "@/lib/currency";
import type { OwnerDailySummaryData } from "@/lib/phase2-helpers";

export function OwnerSummaryView() {
  const { user, apiFetch, language, t } = useAppSession();
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Karachi",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  });
  const [summary, setSummary] = useState<OwnerDailySummaryData | null>(null);
  const [whatsappConfigured, setWhatsappConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadSummary = useCallback(
    async (dateStr: string) => {
      if (user?.role !== "owner") {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch(
          `/api/reports/owner-summary?date=${encodeURIComponent(dateStr)}`
        );
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Failed to load day-end summary.");
          return;
        }
        setSummary(data.summary);
        setWhatsappConfigured(Boolean(data.whatsappConfigured));
      } catch {
        setError("Network error while loading owner summary.");
      } finally {
        setLoading(false);
      }
    },
    [apiFetch, user?.role]
  );

  useEffect(() => {
    void loadSummary(selectedDate);
  }, [loadSummary, selectedDate]);

  if (user?.role !== "owner") {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-8 text-center">
        <Lock className="mx-auto h-8 w-8 text-red-700" />
        <h2 className="mt-3 text-base font-semibold text-red-900">{t.ownerSummary.title}</h2>
        <p className="mt-1 text-sm text-red-800">{t.ownerSummary.accessDenied}</p>
      </div>
    );
  }

  async function handleSendWhatsapp() {
    setError(null);
    setNotice(null);
    setSending(true);
    try {
      const res = await apiFetch("/api/reports/whatsapp", {
        method: "POST",
        body: JSON.stringify({ date: selectedDate }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "WhatsApp report send failed.");
      } else {
        setNotice(`WhatsApp report sent to ${data.log?.recipientNumber || "Owner"}.`);
      }
      await loadSummary(selectedDate);
    } catch {
      setError("Network error sending WhatsApp report.");
    } finally {
      setSending(false);
    }
  }

  const paymentRows: Array<{ label: string; value: number }> = summary
    ? [
        { label: t.shifts.cashMethod, value: summary.paymentBreakdown.cash },
        { label: t.shifts.cardMethod, value: summary.paymentBreakdown.card },
        { label: t.shifts.jazzcashMethod, value: summary.paymentBreakdown.jazzcash },
        { label: t.shifts.easypaisaMethod, value: summary.paymentBreakdown.easypaisa },
        { label: t.shifts.bankMethod, value: summary.paymentBreakdown.bank_raast },
      ]
    : [];

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{t.ownerSummary.readOnlyBadge}</span>
          </div>
          <h1 className="mt-1.5 text-xl font-bold text-slate-900">{t.ownerSummary.title}</h1>
          <p className="mt-0.5 text-xs text-slate-600">{t.ownerSummary.subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:flex-none">
            <Calendar className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white py-1.5 ps-8 pe-2 font-mono text-xs focus:border-teal-700 focus:outline-none"
              aria-label={t.ownerSummary.summaryDateAria}
            />
          </div>
          <button
            type="button"
            onClick={() => void loadSummary(selectedDate)}
            className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50"
            aria-label={t.ownerSummary.refreshSummaryAria}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {!summary && loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          {t.ownerSummary.loadingSummary}
        </div>
      ) : summary ? (
        <>
          {/* Primary KPIs */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-teal-200 bg-teal-700 p-4 text-white">
              <div className="text-[11px] font-medium text-teal-100">
                {t.ownerSummary.netSales}
              </div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums sm:text-xl">
                {formatPKR(summary.netSales, { locale: language })}
              </div>
              <div className="mt-1 text-[11px] text-teal-100 tabular-nums">
                {summary.salesCount} {t.ownerSummary.bills} · {t.ownerSummary.discounts}{" "}
                {formatPKR(summary.discountTotal, { locale: language })}
              </div>
            </div>

            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-800">
                <TrendingUp className="h-3.5 w-3.5" />
                <span>{t.ownerSummary.grossProfit}</span>
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-emerald-950 tabular-nums sm:text-xl">
                {formatPKR(summary.grossProfit, { locale: language })}
              </div>
              <div className="mt-1 font-mono text-[11px] font-medium text-emerald-800 tabular-nums">
                {summary.grossMarginPct.toFixed(1)}% {t.ownerSummary.margin}
              </div>
            </div>
          </div>

          {/* Payment Breakdown */}
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900">
              {t.ownerSummary.paymentsTitle}
            </h2>
            <div className="mt-3 divide-y divide-slate-100">
              {paymentRows.map((row) => (
                <div key={row.label} className="flex items-center justify-between py-2 text-xs">
                  <span className="text-slate-600">{row.label}</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatPKR(row.value, { locale: language })}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3 text-xs">
              <span className="font-medium text-slate-700">{t.ownerSummary.cashVariance}</span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  summary.shiftCashDifference === null
                    ? "text-slate-500"
                    : summary.shiftCashDifference < 0
                    ? "text-red-700"
                    : "text-emerald-700"
                }`}
              >
                {summary.shiftCashDifference === null
                  ? "—"
                  : `${summary.shiftCashDifference >= 0 ? "+" : ""}${formatPKR(
                      summary.shiftCashDifference,
                      { locale: language }
                    )}`}
              </span>
            </div>
          </div>

          {/* Returns & Voids */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-[11px] font-medium text-slate-500">
                {t.ownerSummary.returns}
              </div>
              <div className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums">
                {formatPKR(summary.returnsTotal, { locale: language })}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {summary.returnsCount} {t.ownerSummary.returnsUnitLabel}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-[11px] font-medium text-slate-500">
                {t.ownerSummary.voids}
              </div>
              <div className="mt-1 font-mono text-base font-bold text-red-700 tabular-nums">
                {formatPKR(summary.voidsTotal, { locale: language })}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {summary.voidsCount} {t.ownerSummary.voidsUnitLabel}
              </div>
            </div>
          </div>

          {/* Stock & Payables Alerts */}
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <span>{t.ownerSummary.alertsTitle}</span>
            </h2>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-md bg-amber-50 p-2.5">
                <div className="font-mono text-base font-bold text-amber-900 tabular-nums">
                  {summary.nearExpiryCount}
                </div>
                <div className="text-[10px] font-medium text-amber-800">
                  {t.ownerSummary.nearExpiry}
                </div>
              </div>
              <div className="rounded-md bg-red-50 p-2.5">
                <div className="font-mono text-base font-bold text-red-800 tabular-nums">
                  {summary.expiredBatchCount}
                </div>
                <div className="text-[10px] font-medium text-red-700">
                  {t.ownerSummary.expired}
                </div>
              </div>
              <div className="rounded-md bg-slate-100 p-2.5">
                <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                  {summary.lowStockCount}
                </div>
                <div className="text-[10px] font-medium text-slate-600">
                  {t.ownerSummary.lowStock}
                </div>
              </div>
            </div>

            <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">
                  {t.ownerSummary.overduePayables} ({summary.overduePayablesCount})
                </span>
                <span className="font-mono font-bold text-red-700 tabular-nums">
                  {formatPKR(summary.overduePayablesTotal, { locale: language })}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">
                  {t.ownerSummary.duePayables} ({summary.duePayablesCount})
                </span>
                <span className="font-mono font-semibold text-amber-800 tabular-nums">
                  {formatPKR(summary.duePayablesTotal, { locale: language })}
                </span>
              </div>
            </div>
          </div>

          {/* WhatsApp Delivery Status */}
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <MessageSquare className="h-4 w-4 text-emerald-700" />
                  <span>{t.ownerSummary.whatsappTitle}</span>
                </h2>
                <p className="mt-1 text-[11px] text-slate-500">
                  {whatsappConfigured
                    ? t.ownerSummary.configuredNote
                    : t.ownerSummary.notConfiguredNote}
                </p>
              </div>
              <button
                type="button"
                disabled={sending || !summary.whatsappStatus.ownerNumber}
                onClick={() => void handleSendWhatsapp()}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{sending ? t.ownerSummary.sendingBtn : t.ownerSummary.sendNowBtn}</span>
              </button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs sm:grid-cols-3">
              <div>
                <div className="text-[10px] text-slate-500">{t.ownerSummary.recipientLabel}</div>
                <div className="font-mono font-medium text-slate-900">
                  {summary.whatsappStatus.ownerNumber || t.ownerSummary.notSetLabel}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">{t.ownerSummary.scheduleLabel}</div>
                <div className="font-mono font-medium text-slate-900">
                  {summary.whatsappStatus.reportTime}{" "}
                  {summary.whatsappStatus.enabled ? t.ownerSummary.onLabel : t.ownerSummary.offLabel}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">{t.ownerSummary.deliveryStatusLabel}</div>
                <div
                  className={`font-semibold capitalize ${
                    summary.whatsappStatus.lastStatus === "sent"
                      ? "text-emerald-700"
                      : summary.whatsappStatus.lastStatus === "failed"
                      ? "text-red-700"
                      : "text-slate-600"
                  }`}
                >
                  {summary.whatsappStatus.lastStatus}
                </div>
              </div>
            </div>
            {summary.whatsappStatus.lastError && (
              <div className="mt-2 rounded bg-red-50 px-3 py-2 text-[11px] text-red-700">
                {t.ownerSummary.lastErrorLabel} {summary.whatsappStatus.lastError}
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
