"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Clock,
  Lock,
  Printer,
  RefreshCw,
} from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import { formatPKR } from "@/lib/currency";
import type { CashMovementRecord, PaymentMethod } from "@/db/schema";

export interface ShiftSummaryClient {
  id: string;
  openedByUserId: string;
  openedByName: string;
  openedAt: string;
  openingCash: number;
  closedByUserId: string | null;
  closedByName: string | null;
  closedAt: string | null;
  expectedCash: number | null;
  countedCash: number | null;
  cashDifference: number | null;
  status: "open" | "closed";
  paymentTotals: Record<PaymentMethod, number>;
  grossSalesTotal: number;
  billsCount: number;
  voidedCount: number;
  cashInTotal: number;
  cashOutTotal: number;
  cashRefundsTotal: number;
  creditRepaymentsCashTotal?: number;
  computedExpectedCash: number;
  movements: Array<CashMovementRecord & { createdByName: string }>;
}

export function ShiftsView() {
  const { user, can, apiFetch, language, t } = useAppSession();
  const [activeShift, setActiveShift] = useState<ShiftSummaryClient | null>(null);
  const [history, setHistory] = useState<ShiftSummaryClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [openingCashInput, setOpeningCashInput] = useState("5000");
  const [openingSubmit, setOpeningSubmit] = useState(false);

  const [movementType, setMovementType] = useState<"in" | "out">("out");
  const [movementAmount, setMovementAmount] = useState("");
  const [movementReason, setMovementReason] = useState("");
  const [movementSaving, setMovementSaving] = useState(false);

  const [countedCashInput, setCountedCashInput] = useState("");
  const [closingSubmit, setClosingSubmit] = useState(false);

  const hasAccess = can("pos.billing");

  const loadShifts = useCallback(async () => {
    if (!hasAccess) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/shifts");
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load shifts.");
      } else {
        setActiveShift(data.activeShift || null);
        setHistory(Array.isArray(data.history) ? data.history : []);
        if (data.activeShift && !countedCashInput) {
          setCountedCashInput(String(data.activeShift.computedExpectedCash ?? 0));
        }
      }
    } catch {
      setError("Network error while loading shifts.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, hasAccess, countedCashInput]);

  useEffect(() => {
    void loadShifts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasAccess]);

  if (!user) return null;

  if (!hasAccess) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <Lock className="mx-auto h-8 w-8 text-slate-400" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">{t.shifts.title}</h2>
        <p className="mt-1 text-sm text-slate-600">{t.shifts.accessBlockedNotice}</p>
      </div>
    );
  }

  async function handleOpenShift(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const openingCash = Number(openingCashInput || 0);
    if (!Number.isFinite(openingCash) || openingCash < 0) {
      setError("Opening cash must be 0 or greater.");
      return;
    }
    setOpeningSubmit(true);
    try {
      const res = await apiFetch("/api/shifts", {
        method: "POST",
        body: JSON.stringify({ action: "open", openingCash }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to open shift.");
      } else {
        setActiveShift(data.shift);
        setCountedCashInput(String(data.shift.computedExpectedCash ?? openingCash));
        setNotice(`Shift opened with ${formatPKR(openingCash, { locale: language })}.`);
      }
    } catch {
      setError("Network error while opening shift.");
    } finally {
      setOpeningSubmit(false);
    }
  }

  async function handleRecordMovement(e: React.FormEvent) {
    e.preventDefault();
    if (!activeShift) return;
    setError(null);
    setNotice(null);
    const amount = Number(movementAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Cash movement amount must be greater than 0.");
      return;
    }
    if (movementReason.trim().length < 2) {
      setError("Enter a clear reason for the cash movement.");
      return;
    }
    setMovementSaving(true);
    try {
      const res = await apiFetch("/api/shifts/cash-movement", {
        method: "POST",
        body: JSON.stringify({
          shiftId: activeShift.id,
          type: movementType,
          amount,
          reason: movementReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save cash movement.");
      } else {
        setActiveShift(data.shift);
        setCountedCashInput(String(data.shift.computedExpectedCash));
        setMovementAmount("");
        setMovementReason("");
        setNotice("Cash movement recorded and added to the audit log.");
      }
    } catch {
      setError("Network error while saving cash movement.");
    } finally {
      setMovementSaving(false);
    }
  }

  async function handleCloseShift(e: React.FormEvent) {
    e.preventDefault();
    if (!activeShift) return;
    setError(null);
    setNotice(null);
    const countedCash = Number(countedCashInput);
    if (!Number.isFinite(countedCash) || countedCash < 0) {
      setError("Enter a valid counted cash amount.");
      return;
    }
    setClosingSubmit(true);
    try {
      const res = await apiFetch("/api/shifts", {
        method: "POST",
        body: JSON.stringify({
          action: "close",
          shiftId: activeShift.id,
          countedCash,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to close shift.");
      } else {
        const closed: ShiftSummaryClient = data.shift;
        setActiveShift(null);
        setHistory((prev) => [closed, ...prev]);
        setNotice(
          `Shift closed. Counted ${formatPKR(closed.countedCash ?? 0, {
            locale: language,
          })} vs Expected ${formatPKR(closed.expectedCash ?? 0, {
            locale: language,
          })} (Diff: ${formatPKR(closed.cashDifference ?? 0, { locale: language })}).`
        );
      }
    } catch {
      setError("Network error while closing shift.");
    } finally {
      setClosingSubmit(false);
    }
  }

  const parsedCounted = Number(countedCashInput);
  const liveDiff =
    activeShift && Number.isFinite(parsedCounted)
      ? Math.round((parsedCounted - activeShift.computedExpectedCash) * 100) / 100
      : 0;

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.shifts.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{t.shifts.subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>{t.shifts.printSummary}</span>
          </button>
          <button
            type="button"
            onClick={() => void loadShifts()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{t.audit.refresh}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="no-print rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="no-print rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading shift drawer status...
        </div>
      ) : !activeShift ? (
        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2.5">
            <Clock className="h-5 w-5 text-teal-700" />
            <h2 className="text-base font-semibold text-slate-900">{t.shifts.openShiftTitle}</h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">{t.pos.noOpenShiftWarning}</p>

          <form onSubmit={handleOpenShift} className="mt-4 flex flex-wrap items-end gap-4">
            <div className="w-64">
              <label className="block text-xs font-medium text-slate-700">
                {t.shifts.openingCash}
              </label>
              <input
                type="number"
                min="0"
                step="1"
                required
                value={openingCashInput}
                onChange={(e) => setOpeningCashInput(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={openingSubmit}
              className="rounded-md bg-teal-700 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50"
            >
              {openingSubmit ? t.shifts.openingBtn : t.shifts.openShiftBtn}
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Active Shift Top Summary */}
          <div className="rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                  <h2 className="text-base font-bold text-slate-900">{t.shifts.activeShiftTitle}</h2>
                  <span className="font-mono text-xs text-slate-500">· {activeShift.id}</span>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  {t.shifts.openedBy}: <strong className="text-slate-900">{activeShift.openedByName}</strong>{" "}
                  · {t.shifts.openedAt}:{" "}
                  <span className="font-mono tabular-nums">
                    {new Date(activeShift.openedAt).toLocaleString()}
                  </span>{" "}
                  · Bills: <strong className="font-mono tabular-nums">{activeShift.billsCount}</strong>
                  {activeShift.voidedCount > 0 ? (
                    <span className="text-red-700"> · Voided: {activeShift.voidedCount}</span>
                  ) : null}
                </p>
              </div>
              <div className="text-end">
                <div className="text-xs font-medium text-slate-500">{t.shifts.expectedCash}</div>
                <div className="mt-0.5 font-mono text-2xl font-bold text-teal-800 tabular-nums">
                  {formatPKR(activeShift.computedExpectedCash, { locale: language })}
                </div>
              </div>
            </div>

            {/* Cash Equation Metrics */}
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-6">
              <div>
                <div className="text-xs text-slate-500">{t.shifts.openingCash}</div>
                <div className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {formatPKR(activeShift.openingCash, { locale: language })}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{t.shifts.cashSalesLabel}</div>
                <div className="mt-1 font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                  +{formatPKR(activeShift.paymentTotals.cash, { locale: language })}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{t.shifts.creditRepaymentsCashTotal}</div>
                <div className="mt-1 font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                  +{formatPKR(activeShift.creditRepaymentsCashTotal ?? 0, { locale: language })}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{t.shifts.cashInTotal}</div>
                <div className="mt-1 font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                  +{formatPKR(activeShift.cashInTotal, { locale: language })}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{t.shifts.cashOutTotal}</div>
                <div className="mt-1 font-mono text-sm font-semibold text-amber-700 tabular-nums">
                  -{formatPKR(activeShift.cashOutTotal, { locale: language })}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{t.shifts.cashRefundsTotal}</div>
                <div className="mt-1 font-mono text-sm font-semibold text-red-700 tabular-nums">
                  -{formatPKR(activeShift.cashRefundsTotal, { locale: language })}
                </div>
              </div>
            </div>

            {/* All Payment Methods Breakdown */}
            <div className="mt-5 border-t border-slate-200 pt-4">
              <div className="text-xs font-semibold text-slate-600">{t.shifts.paymentBreakdown}</div>
              <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-6">
                <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[11px] text-slate-500">{t.shifts.cashMethod}</div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-slate-900 tabular-nums">
                    {formatPKR(activeShift.paymentTotals.cash, { locale: language })}
                  </div>
                </div>
                <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[11px] text-slate-500">{t.shifts.cardMethod}</div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-slate-900 tabular-nums">
                    {formatPKR(activeShift.paymentTotals.card, { locale: language })}
                  </div>
                </div>
                <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[11px] text-slate-500">{t.shifts.jazzcashMethod}</div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-slate-900 tabular-nums">
                    {formatPKR(activeShift.paymentTotals.jazzcash, { locale: language })}
                  </div>
                </div>
                <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[11px] text-slate-500">{t.shifts.easypaisaMethod}</div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-slate-900 tabular-nums">
                    {formatPKR(activeShift.paymentTotals.easypaisa, { locale: language })}
                  </div>
                </div>
                <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[11px] text-slate-500">{t.shifts.bankMethod}</div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-slate-900 tabular-nums">
                    {formatPKR(activeShift.paymentTotals.bank_raast, { locale: language })}
                  </div>
                </div>
                <div className="rounded-md border border-teal-200 bg-teal-50 px-3 py-2">
                  <div className="text-[11px] font-medium text-teal-800">Gross Shift Sales</div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-teal-900 tabular-nums">
                    {formatPKR(activeShift.grossSalesTotal, { locale: language })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 2-Column Operations: Cash In/Out + Close Shift */}
          <div className="no-print grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Cash Movement Form */}
            <div className="rounded-lg border border-slate-200 bg-white p-6">
              <h3 className="text-sm font-semibold text-slate-900">{t.shifts.recordMovement}</h3>
              <form onSubmit={handleRecordMovement} className="mt-4 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setMovementType("in")}
                    className={`flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold transition-colors ${
                      movementType === "in"
                        ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <ArrowDownCircle className="h-4 w-4" />
                    <span>{t.shifts.movementTypeIn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMovementType("out")}
                    className={`flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold transition-colors ${
                      movementType === "out"
                        ? "border-amber-600 bg-amber-50 text-amber-800"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <ArrowUpCircle className="h-4 w-4" />
                    <span>{t.shifts.movementTypeOut}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      {t.shifts.movementAmount}
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={movementAmount}
                      onChange={(e) => setMovementAmount(e.target.value)}
                      placeholder="500"
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700">
                      {t.shifts.movementReason}
                    </label>
                    <input
                      type="text"
                      required
                      value={movementReason}
                      onChange={(e) => setMovementReason(e.target.value)}
                      placeholder="e.g., Added change float / Courier cash"
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={movementSaving}
                  className="rounded-md border border-slate-300 bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
                >
                  {movementSaving ? "Saving..." : t.shifts.saveMovement}
                </button>
              </form>

              {activeShift.movements.length > 0 && (
                <div className="mt-5 border-t border-slate-200 pt-4">
                  <div className="space-y-2 text-xs">
                    {activeShift.movements.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5"
                      >
                        <div className="min-w-0">
                          <span
                            className={`font-semibold ${
                              m.type === "in" ? "text-emerald-700" : "text-amber-700"
                            }`}
                          >
                            {m.type === "in" ? "CASH IN" : "CASH OUT"}
                          </span>{" "}
                          <span className="text-slate-700">· {m.reason}</span>
                          <div className="text-[11px] text-slate-400">
                            {m.createdByName} · {new Date(m.createdAt).toLocaleTimeString()}
                          </div>
                        </div>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            m.type === "in" ? "text-emerald-700" : "text-amber-700"
                          }`}
                        >
                          {m.type === "in" ? "+" : "-"}
                          {formatPKR(m.amount, { locale: language })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Close Shift Reconciliation */}
            <div className="rounded-lg border border-slate-200 bg-white p-6">
              <h3 className="text-sm font-semibold text-slate-900">{t.shifts.closeShiftTitle}</h3>
              <form onSubmit={handleCloseShift} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t.shifts.countedCash}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={countedCashInput}
                    onChange={(e) => setCountedCashInput(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-base font-semibold text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
                  />
                </div>

                <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="flex items-center justify-between py-1">
                    <span className="text-slate-600">{t.shifts.expectedCash}</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatPKR(activeShift.computedExpectedCash, { locale: language })}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-200 pt-2">
                    <span className="font-medium text-slate-700">{t.shifts.cashDifference}</span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        Math.abs(liveDiff) < 0.01
                          ? "text-emerald-700"
                          : liveDiff > 0
                          ? "text-teal-700"
                          : "text-red-700"
                      }`}
                    >
                      {Math.abs(liveDiff) < 0.01
                        ? `${t.shifts.varianceMatched} (PKR 0)`
                        : liveDiff > 0
                        ? `${t.shifts.varianceOver} +${formatPKR(liveDiff, { locale: language })}`
                        : `${t.shifts.varianceShort} ${formatPKR(liveDiff, { locale: language })}`}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={closingSubmit}
                  className="w-full rounded-md bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50"
                >
                  {closingSubmit ? "Closing Shift..." : t.shifts.closeShiftBtn}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Closed Shifts History */}
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">{t.shifts.historyTitle}</h2>
        {history.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">{t.shifts.noHistory}</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pe-3 text-start font-semibold">Shift Window</th>
                  <th className="py-2 px-3 text-start font-semibold">Staff</th>
                  <th className="py-2 px-3 text-end font-semibold">Bills</th>
                  <th className="py-2 px-3 text-end font-semibold">Gross Sales</th>
                  <th className="py-2 px-3 text-end font-semibold">Expected Cash</th>
                  <th className="py-2 px-3 text-end font-semibold">Counted Cash</th>
                  <th className="py-2 ps-3 text-end font-semibold">{t.shifts.cashDifference}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((sh) => {
                  const diff = sh.cashDifference ?? 0;
                  return (
                    <tr key={sh.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pe-3 font-mono text-[11px] text-slate-700 tabular-nums">
                        <div>{new Date(sh.openedAt).toLocaleString()}</div>
                        <div className="text-slate-400">
                          → {sh.closedAt ? new Date(sh.closedAt).toLocaleString() : "—"}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-800">
                        <div>{sh.openedByName}</div>
                        {sh.closedByName && sh.closedByName !== sh.openedByName && (
                          <div className="text-[11px] text-slate-500">Closed: {sh.closedByName}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                        {sh.billsCount}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono font-medium text-slate-900 tabular-nums">
                        {formatPKR(sh.grossSalesTotal, { locale: language })}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono text-slate-800 tabular-nums">
                        {formatPKR(sh.expectedCash ?? sh.computedExpectedCash, { locale: language })}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono text-slate-800 tabular-nums">
                        {formatPKR(sh.countedCash ?? 0, { locale: language })}
                      </td>
                      <td
                        className={`py-2.5 ps-3 text-end font-mono font-semibold tabular-nums ${
                          Math.abs(diff) < 0.01
                            ? "text-emerald-700"
                            : diff > 0
                            ? "text-teal-700"
                            : "text-red-700"
                        }`}
                      >
                        {Math.abs(diff) < 0.01
                          ? t.shifts.varianceMatched
                          : `${diff > 0 ? "+" : ""}${formatPKR(diff, { locale: language })}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
