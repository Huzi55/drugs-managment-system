"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Lock, RotateCcw, Search, ShieldAlert } from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import { OwnerPinModal } from "@/components/OwnerPinModal";
import type { EnrichedSaleClient } from "@/components/ThermalReceipt";
import { formatPKR } from "@/lib/currency";

interface ReturnHistoryRow {
  id: string;
  originalSaleId: string;
  refundMethod: "cash" | "exchange";
  refundAmount: number;
  approvedByName: string;
  reason: string;
  createdAt: string;
  items: Array<{
    id: string;
    productBrandName: string;
    batchNo: string;
    qtyReturnedSmallest: number;
    condition: "sellable" | "non_sellable";
    refundAmount: number;
  }>;
}

interface LookupResult {
  sale: EnrichedSaleClient;
  returnPolicyDays: number;
  daysSinceSale: number;
  withinPolicyWindow: boolean;
  returnsHistory: ReturnHistoryRow[];
}

interface LineReturnDraft {
  qtyReturnedSmallest: number;
  condition: "sellable" | "non_sellable";
}

export function ReturnsView() {
  const { user, apiFetch, language, t } = useAppSession();
  const [billInput, setBillInput] = useState("");
  const [recentCompleted, setRecentCompleted] = useState<EnrichedSaleClient[]>([]);
  const [hasOpenShift, setHasOpenShift] = useState(false);

  const [lookup, setLookup] = useState<LookupResult | null>(null);
  const [drafts, setDrafts] = useState<Record<string, LineReturnDraft>>({});
  const [refundMethod, setRefundMethod] = useState<"cash" | "exchange">("cash");
  const [reason, setReason] = useState("");

  const [searching, setSearching] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const hasAccess = Boolean(user && user.role !== "admin");

  const loadContext = useCallback(async () => {
    if (!hasAccess) return;
    try {
      const [salesRes, shiftsRes] = await Promise.all([
        apiFetch("/api/sales?status=completed&limit=12"),
        apiFetch("/api/shifts"),
      ]);
      if (salesRes.ok) {
        const sd = await salesRes.json();
        setRecentCompleted(Array.isArray(sd.sales) ? sd.sales : []);
      }
      if (shiftsRes.ok) {
        const shd = await shiftsRes.json();
        setHasOpenShift(Boolean(shd.activeShift));
      }
    } catch {
      // ignore initial context error
    }
  }, [apiFetch, hasAccess]);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  const performLookup = useCallback(
    async (billNo: string) => {
      const clean = billNo.trim();
      if (!clean) return;
      setSearching(true);
      setError(null);
      setNotice(null);
      try {
        const res = await apiFetch(`/api/sales/returns?bill_no=${encodeURIComponent(clean)}`);
        const data = await res.json();
        if (!res.ok) {
          setLookup(null);
          setError(data.error || "Bill not found.");
          return;
        }
        const found = data as LookupResult;
        setLookup(found);
        const initialDrafts: Record<string, LineReturnDraft> = {};
        for (const item of found.sale.items) {
          initialDrafts[item.id] = { qtyReturnedSmallest: 0, condition: "sellable" };
        }
        setDrafts(initialDrafts);
      } catch {
        setError("Network error while searching bill.");
      } finally {
        setSearching(false);
      }
    },
    [apiFetch]
  );

  const returnEvaluation = useMemo(() => {
    if (!lookup || !user) {
      return {
        selectedLines: [] as Array<{
          saleItemId: string;
          qtyReturnedSmallest: number;
          condition: "sellable" | "non_sellable";
          estimatedRefund: number;
        }>,
        estimatedTotal: 0,
        requiresOwnerPin: false,
      };
    }

    const sale = lookup.sale;
    const saleAfterItem = Math.max(0, sale.subtotal - sale.itemDiscountTotal);
    const billDiscRatio =
      saleAfterItem > 0 ? Math.max(0, (saleAfterItem - sale.billDiscountTotal) / saleAfterItem) : 1;

    let requiresOwnerPin = user.role === "cashier" || !lookup.withinPolicyWindow;
    let estimatedTotal = 0;

    const selectedLines: Array<{
      saleItemId: string;
      qtyReturnedSmallest: number;
      condition: "sellable" | "non_sellable";
      estimatedRefund: number;
    }> = [];

    for (const item of sale.items) {
      const d = drafts[item.id];
      if (!d || d.qtyReturnedSmallest <= 0) continue;
      if (item.isExpiredBatch || item.isControlled) {
        requiresOwnerPin = true;
      }

      const itemGross = item.qtySold * item.unitPrice;
      const itemNetBeforeBillDisc = Math.max(0, itemGross - item.itemDiscount);
      const effectiveLineNet = itemNetBeforeBillDisc * billDiscRatio;
      const perUnitPaid = item.qtySmallestUnit > 0 ? effectiveLineNet / item.qtySmallestUnit : 0;
      const est = Math.round(perUnitPaid * d.qtyReturnedSmallest * 100) / 100;
      estimatedTotal = Math.round((estimatedTotal + est) * 100) / 100;

      selectedLines.push({
        saleItemId: item.id,
        qtyReturnedSmallest: d.qtyReturnedSmallest,
        condition: d.condition,
        estimatedRefund: est,
      });
    }

    return {
      selectedLines,
      estimatedTotal,
      requiresOwnerPin: user.role !== "owner" && requiresOwnerPin,
    };
  }, [lookup, drafts, user]);

  if (!user) return null;

  if (!hasAccess) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <Lock className="mx-auto h-8 w-8 text-slate-400" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">{t.returns.title}</h2>
        <p className="mt-1 text-sm text-slate-600">{t.returns.accessBlockedNotice}</p>
      </div>
    );
  }

  async function submitReturn(ownerPin?: string): Promise<{ ok: boolean; error?: string }> {
    if (!lookup) return { ok: false, error: "Lookup a bill first." };
    setError(null);
    setNotice(null);

    if (returnEvaluation.selectedLines.length === 0) {
      const msg = "Select a return quantity for at least one item.";
      setError(msg);
      return { ok: false, error: msg };
    }
    if (reason.trim().length < 3) {
      const msg = "Please enter a clear return reason (minimum 3 characters).";
      setError(msg);
      return { ok: false, error: msg };
    }
    if (refundMethod === "cash" && !hasOpenShift) {
      const msg = t.returns.noShiftForCashWarning;
      setError(msg);
      return { ok: false, error: msg };
    }

    if (returnEvaluation.requiresOwnerPin && !ownerPin) {
      setPinModalOpen(true);
      return { ok: false, error: "PIN_REQUIRED" };
    }

    setSubmitting(true);
    try {
      const res = await apiFetch("/api/sales/returns", {
        method: "POST",
        body: JSON.stringify({
          originalSaleId: lookup.sale.id,
          items: returnEvaluation.selectedLines.map((l) => ({
            saleItemId: l.saleItemId,
            qtyReturnedSmallest: l.qtyReturnedSmallest,
            condition: l.condition,
          })),
          refundMethod,
          reason: reason.trim(),
          ownerPin: ownerPin || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "OWNER_PIN_REQUIRED") setPinModalOpen(true);
        setError(data.error || "Failed to process sale return.");
        return { ok: false, error: data.error || "Failed to process sale return." };
      }

      setNotice(
        `Return recorded for ${lookup.sale.billNo} · Refund (${
          refundMethod === "cash" ? "Cash" : "Exchange"
        }): ${formatPKR(data.saleReturn.refundAmount, { locale: language })}.`
      );
      setReason("");
      await Promise.all([performLookup(lookup.sale.billNo), loadContext()]);
      return { ok: true };
    } catch {
      const msg = "Network error while processing return.";
      setError(msg);
      return { ok: false, error: msg };
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{t.returns.title}</h1>
        <p className="mt-1 text-sm text-slate-600">{t.returns.subtitle}</p>
      </div>

      {/* Bill Lookup Bar + Quick Recent Bills */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void performLookup(billInput);
          }}
          className="flex flex-wrap items-center gap-3"
        >
          <div className="relative min-w-[260px] flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={billInput}
              onChange={(e) => setBillInput(e.target.value)}
              placeholder={t.returns.lookupPlaceholder}
              className="w-full rounded-md border border-slate-300 py-2 ps-9 pe-3 font-mono text-xs focus:border-teal-700 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {searching ? "Searching..." : t.returns.lookupBtn}
          </button>
        </form>

        {recentCompleted.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-3">
            <div className="text-[11px] font-semibold text-slate-500">
              {t.returns.recentCompletedTitle}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {recentCompleted.slice(0, 6).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setBillInput(s.billNo);
                    void performLookup(s.billNo);
                  }}
                  className="rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-800 hover:border-teal-700 hover:bg-teal-50"
                >
                  {s.billNo} · {formatPKR(s.netTotal, { locale: language })}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {lookup && (
        <div className="space-y-6">
          {/* Bill Policy Header */}
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-mono text-base font-bold text-slate-900">
                    {lookup.sale.billNo}
                  </h2>
                  {lookup.sale.status === "voided" && (
                    <span className="font-mono text-xs font-bold text-red-700">
                      · {t.pos.voidedBadge}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  Cashier: <strong>{lookup.sale.cashierName}</strong> · Date:{" "}
                  <span className="font-mono tabular-nums">
                    {new Date(lookup.sale.createdAt).toLocaleString()}
                  </span>{" "}
                  · Net Paid:{" "}
                  <strong className="font-mono tabular-nums">
                    {formatPKR(lookup.sale.netTotal, { locale: language })}
                  </strong>
                </p>
              </div>
              <div className="text-end text-xs">
                <div className="font-mono text-slate-600 tabular-nums">
                  {t.returns.daysSinceSale}: {lookup.daysSinceSale} / {lookup.returnPolicyDays}d
                </div>
                <div
                  className={`mt-0.5 font-semibold ${
                    lookup.withinPolicyWindow ? "text-emerald-700" : "text-amber-700"
                  }`}
                >
                  {lookup.withinPolicyWindow ? t.returns.withinPolicy : t.returns.outsidePolicy}
                </div>
              </div>
            </div>

            {returnEvaluation.requiresOwnerPin && (
              <div className="mt-3 flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{t.returns.ownerApprovalBanner}</span>
              </div>
            )}

            {lookup.sale.status === "voided" ? (
              <div className="mt-4 text-xs font-medium text-red-700">
                This bill has been voided and cannot accept further returns.
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-start text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pe-3 text-start font-semibold">Item & Batch</th>
                      <th className="py-2 px-3 text-end font-semibold">Sold (Smallest)</th>
                      <th className="py-2 px-3 text-end font-semibold">Remaining</th>
                      <th className="py-2 px-3 text-start font-semibold">{t.returns.returnQtyLabel}</th>
                      <th className="py-2 ps-3 text-start font-semibold">{t.returns.conditionLabel}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lookup.sale.items.map((item) => {
                      const draft = drafts[item.id] || {
                        qtyReturnedSmallest: 0,
                        condition: "sellable" as const,
                      };
                      const remaining = item.returnableSmallestQty;
                      return (
                        <tr key={item.id} className="align-top">
                          <td className="py-3 pe-3">
                            <div className="font-semibold text-slate-900">
                              {item.productBrandName} {item.productStrength}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              Batch {item.batchNo} · Exp {item.expiryDate}
                              {item.isExpiredBatch ? " (EXPIRED — Owner PIN)" : ""}
                              {item.isControlled ? " · CONTROLLED (Owner PIN)" : ""}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              Sold: {item.qtySold} {item.unitLevel} · 1 strip = {item.stripSize}{" "}
                              {item.baseUnit}s
                            </div>
                          </td>
                          <td className="py-3 px-3 text-end font-mono tabular-nums">
                            {item.qtySmallestUnit} {item.baseUnit}s
                          </td>
                          <td className="py-3 px-3 text-end font-mono font-semibold text-slate-900 tabular-nums">
                            {remaining}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min="0"
                                max={remaining}
                                step="1"
                                disabled={remaining <= 0}
                                value={draft.qtyReturnedSmallest}
                                onChange={(e) => {
                                  const val = Math.min(
                                    remaining,
                                    Math.max(0, Math.floor(Number(e.target.value) || 0))
                                  );
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [item.id]: { ...draft, qtyReturnedSmallest: val },
                                  }));
                                }}
                                className="w-20 rounded border border-slate-300 px-2 py-1 font-mono text-xs tabular-nums focus:border-teal-700 focus:outline-none disabled:bg-slate-100"
                              />
                              {remaining > 0 && item.stripSize > 1 && remaining >= item.stripSize && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDrafts((prev) => ({
                                      ...prev,
                                      [item.id]: {
                                        ...draft,
                                        qtyReturnedSmallest: Math.min(
                                          remaining,
                                          draft.qtyReturnedSmallest + item.stripSize
                                        ),
                                      },
                                    }))
                                  }
                                  className="rounded border border-slate-300 bg-slate-50 px-1.5 py-1 font-mono text-[10px] hover:bg-slate-100"
                                >
                                  +1 Strip
                                </button>
                              )}
                              {remaining > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDrafts((prev) => ({
                                      ...prev,
                                      [item.id]: { ...draft, qtyReturnedSmallest: remaining },
                                    }))
                                  }
                                  className="rounded border border-slate-300 bg-slate-50 px-1.5 py-1 text-[10px] hover:bg-slate-100"
                                >
                                  All
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-3 ps-3">
                            <select
                              disabled={remaining <= 0}
                              value={draft.condition}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [item.id]: {
                                    ...draft,
                                    condition:
                                      e.target.value === "non_sellable"
                                        ? "non_sellable"
                                        : "sellable",
                                  },
                                }))
                              }
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs focus:border-teal-700 focus:outline-none"
                            >
                              <option value="sellable">{t.returns.conditionSellable}</option>
                              <option value="non_sellable">{t.returns.conditionNonSellable}</option>
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Settlement & Submit */}
          {lookup.sale.status !== "voided" && (
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t.returns.refundMethodLabel}
                  </label>
                  <select
                    value={refundMethod}
                    onChange={(e) =>
                      setRefundMethod(e.target.value === "exchange" ? "exchange" : "cash")
                    }
                    className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs focus:border-teal-700 focus:outline-none"
                  >
                    <option value="cash">{t.returns.refundCash}</option>
                    <option value="exchange">{t.returns.refundExchange}</option>
                  </select>
                  {refundMethod === "cash" && !hasOpenShift && (
                    <div className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-amber-700">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>{t.returns.noShiftForCashWarning}</span>
                    </div>
                  )}
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">
                    {t.returns.reasonLabel}
                  </label>
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={t.returns.reasonPlaceholder}
                    className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-xs focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4">
                <div>
                  <span className="text-xs text-slate-500">{t.returns.estimatedRefund}: </span>
                  <span className="font-mono text-lg font-bold text-teal-800 tabular-nums">
                    {formatPKR(returnEvaluation.estimatedTotal, { locale: language })}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={submitting || returnEvaluation.selectedLines.length === 0}
                  onClick={() => void submitReturn()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-500"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{submitting ? "Processing..." : t.returns.processReturnBtn}</span>
                </button>
              </div>
            </div>
          )}

          {/* Prior Returns History on Bill */}
          {lookup.returnsHistory.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold text-slate-900">
                {t.returns.previousReturnsTitle}
              </h3>
              <div className="mt-3 space-y-2 text-xs">
                {lookup.returnsHistory.map((rh) => (
                  <div key={rh.id} className="border-b border-slate-100 pb-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-slate-800">
                        {new Date(rh.createdAt).toLocaleString()} · {rh.refundMethod.toUpperCase()} ·
                        Approved by {rh.approvedByName}
                      </span>
                      <span className="font-mono font-bold text-red-700 tabular-nums">
                        {formatPKR(rh.refundAmount, { locale: language })}
                      </span>
                    </div>
                    <div className="mt-0.5 text-slate-600">Reason: {rh.reason}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                      {rh.items
                        .map(
                          (ri) =>
                            `${ri.productBrandName} (B:${ri.batchNo}) × ${ri.qtyReturnedSmallest} [${ri.condition}]`
                        )
                        .join(" · ")}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <OwnerPinModal
        open={pinModalOpen}
        actionName={`SALE_RETURN_OVERRIDE_${lookup?.sale.billNo || ""}`}
        entityType="sale_return"
        entityId={lookup?.sale.id}
        onClose={() => setPinModalOpen(false)}
        onVerifyWithPin={async (pin) => {
          const res = await submitReturn(pin);
          if (res.ok) setPinModalOpen(false);
          return res;
        }}
      />
    </div>
  );
}
