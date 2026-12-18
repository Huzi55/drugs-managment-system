"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Award,
  Banknote,
  ClipboardList,
  Lock,
  MessageCircle,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShoppingCart,
  UserPlus,
  Users,
} from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import { formatPKR } from "@/lib/currency";
import { formatMedicineLabel } from "@/lib/utils";
import type {
  CustomerDetailPayload,
  CustomerRegularMed,
  EnrichedCustomerSummary,
} from "@/db/store";

export interface PosQuickReorderPayload {
  customerId: string;
  customerName: string;
  customerPhone: string;
  items: Array<{
    productId: string;
    unitLevel: "box" | "strip" | "tablet";
    qtySold: number;
  }>;
}

interface CustomersViewProps {
  onSendToPos?: (payload: PosQuickReorderPayload) => void;
}

export function CustomersView({ onSendToPos }: CustomersViewProps) {
  const { user, settings, can, apiFetch, language, t } = useAppSession();
  const hasAccess = can("pos.billing");
  const isOwner = user?.role === "owner";
  const creditEnabled = Boolean(settings?.moduleCreditEnabled);
  const waCustomerEnabled = Boolean(settings?.modulePrescriptionEnabled);

  const [customers, setCustomers] = useState<EnrichedCustomerSummary[]>([]);
  const [loyaltyRate, setLoyaltyRate] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CustomerDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newNotes, setNewNotes] = useState("");

  const [editNotes, setEditNotes] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [submittingNew, setSubmittingNew] = useState(false);

  const [editCreditLimit, setEditCreditLimit] = useState("0");
  const [savingCreditLimit, setSavingCreditLimit] = useState(false);
  const [repayAmount, setRepayAmount] = useState("");
  const [repayMethod, setRepayMethod] = useState<"cash" | "card" | "jazzcash" | "easypaisa" | "bank_raast">("cash");
  const [repayNotes, setRepayNotes] = useState("");
  const [recordingRepay, setRecordingRepay] = useState(false);
  const [sendingRefillWa, setSendingRefillWa] = useState(false);
  const [waRefillUrl, setWaRefillUrl] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadCustomers = useCallback(
    async (query?: string) => {
      if (!hasAccess) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const q = (query ?? searchQuery).trim();
        const url = q ? `/api/customers?search=${encodeURIComponent(q)}` : "/api/customers";
        const res = await apiFetch(url);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setError(data.error || "Failed to load customers.");
          return;
        }
        const data = await res.json();
        const list = Array.isArray(data.customers) ? data.customers : [];
        setCustomers(list);
        if (typeof data.loyaltyPointsPer100Pkr === "number") {
          setLoyaltyRate(data.loyaltyPointsPer100Pkr);
        }
        setSelectedId((prev) => {
          if (prev && list.some((c: EnrichedCustomerSummary) => c.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      } catch {
        setError("Network error while loading customers.");
      } finally {
        setLoading(false);
      }
    },
    [apiFetch, hasAccess, searchQuery]
  );

  const loadDetail = useCallback(
    async (id: string) => {
      setDetailLoading(true);
      try {
        const res = await apiFetch(`/api/customers?id=${encodeURIComponent(id)}`);
        if (!res.ok) return;
        const data = (await res.json()) as CustomerDetailPayload;
        setDetail(data);
        setEditNotes(data.customer.regularMedsNotes || "");
        setEditCreditLimit(String(data.customer.creditLimit ?? 0));
        setWaRefillUrl(null);
      } finally {
        setDetailLoading(false);
      }
    },
    [apiFetch]
  );

  useEffect(() => {
    void loadCustomers("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasAccess]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (hasAccess) void loadCustomers(searchQuery);
    }, 180);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  useEffect(() => {
    if (selectedId) void loadDetail(selectedId);
    else setDetail(null);
  }, [selectedId, loadDetail]);

  if (!hasAccess) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <Lock className="mx-auto h-8 w-8 text-slate-400" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">{t.customers.title}</h2>
        <p className="mt-1 text-sm text-slate-600">{t.pos.accessBlockedNotice}</p>
      </div>
    );
  }

  async function handleCreateCustomer(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmittingNew(true);
    try {
      const res = await apiFetch("/api/customers", {
        method: "POST",
        body: JSON.stringify({
          name: newName.trim(),
          phone: newPhone.trim(),
          regularMedsNotes: newNotes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create customer.");
        return;
      }
      setNotice(`Registered ${data.customer.name} (${data.customer.phone}).`);
      setNewName("");
      setNewPhone("");
      setNewNotes("");
      setShowAddForm(false);
      await loadCustomers(searchQuery);
      setSelectedId(data.customer.id);
    } catch {
      setError("Network error while creating customer.");
    } finally {
      setSubmittingNew(false);
    }
  }

  async function handleSaveNotes() {
    if (!detail) return;
    setError(null);
    setNotice(null);
    setSavingNotes(true);
    try {
      const res = await apiFetch("/api/customers", {
        method: "PATCH",
        body: JSON.stringify({
          id: detail.customer.id,
          regularMedsNotes: editNotes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update notes.");
        return;
      }
      setNotice("Regular medicines notes saved.");
      await loadDetail(detail.customer.id);
      await loadCustomers(searchQuery);
    } catch {
      setError("Network error while saving notes.");
    } finally {
      setSavingNotes(false);
    }
  }

  async function handleSaveCreditLimit() {
    if (!detail) return;
    setError(null);
    setNotice(null);
    setSavingCreditLimit(true);
    try {
      const res = await apiFetch("/api/customers", {
        method: "PATCH",
        body: JSON.stringify({
          id: detail.customer.id,
          creditLimit: Math.max(0, Number(editCreditLimit) || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update credit limit.");
        return;
      }
      setNotice(`Credit limit updated to ${formatPKR(data.customer.creditLimit)}.`);
      await loadDetail(detail.customer.id);
      await loadCustomers(searchQuery);
    } catch {
      setError("Network error while updating credit limit.");
    } finally {
      setSavingCreditLimit(false);
    }
  }

  async function handleRecordRepayment(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    const amt = Number(repayAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError("Enter a valid positive repayment amount.");
      return;
    }
    setError(null);
    setNotice(null);
    setRecordingRepay(true);
    try {
      const res = await apiFetch("/api/customers/payments", {
        method: "POST",
        body: JSON.stringify({
          customerId: detail.customer.id,
          amount: amt,
          paymentMethod: repayMethod,
          notes: repayNotes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not record credit repayment.");
        return;
      }
      setNotice(
        `Recorded ${formatPKR(amt)} repayment via ${repayMethod}. Remaining Udhaar: ${formatPKR(
          data.customer.creditBalance
        )}.`
      );
      setRepayAmount("");
      setRepayNotes("");
      await loadDetail(detail.customer.id);
      await loadCustomers(searchQuery);
    } catch {
      setError("Network error recording repayment.");
    } finally {
      setRecordingRepay(false);
    }
  }

  async function handleSendRefillWhatsApp() {
    if (!detail) return;
    setError(null);
    setNotice(null);
    setWaRefillUrl(null);
    setSendingRefillWa(true);
    try {
      const res = await apiFetch("/api/customers/whatsapp", {
        method: "POST",
        body: JSON.stringify({
          kind: "refill_reminder",
          customerId: detail.customer.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to send WhatsApp refill reminder.");
        if (data.waMeUrl) setWaRefillUrl(data.waMeUrl);
        return;
      }
      if (data.mode === "cloud_api") {
        setNotice(`WhatsApp refill reminder sent to ${detail.customer.name}.`);
      } else if (data.waMeUrl) {
        setWaRefillUrl(data.waMeUrl);
        setNotice("WhatsApp Cloud API not configured — open the validated link below.");
      }
    } catch {
      setError("Network error sending WhatsApp refill reminder.");
    } finally {
      setSendingRefillWa(false);
    }
  }

  function handleQuickReorder(meds: CustomerRegularMed[]) {
    if (!onSendToPos || !detail) return;
    const inStock = meds.filter((m) => m.sellableStock > 0);
    if (inStock.length === 0) {
      setError("None of the selected regular medicines are currently in sellable stock.");
      return;
    }
    onSendToPos({
      customerId: detail.customer.id,
      customerName: detail.customer.name,
      customerPhone: detail.customer.phone,
      items: inStock.map((m) => ({
        productId: m.productId,
        unitLevel: m.lastUnitLevel,
        qtySold: Math.max(1, m.lastQty),
      })),
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.customers.title}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {t.customers.subtitle}{" "}
            <span className="font-mono text-xs text-teal-800">
              ({loyaltyRate} pt / PKR 100)
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadCustomers(searchQuery)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            aria-label="Refresh customers"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
          >
            <UserPlus className="h-4 w-4" />
            <span>{t.customers.addBtn}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <span>{notice}</span>
          {waRefillUrl && waRefillUrl.startsWith("https://wa.me/") && (
            <a
              href={waRefillUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded bg-emerald-700 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Open WhatsApp Reminder
            </a>
          )}
        </div>
      )}

      {showAddForm && (
        <form
          onSubmit={handleCreateCustomer}
          className="rounded-lg border border-teal-200 bg-teal-50/50 p-5"
        >
          <h2 className="text-sm font-semibold text-slate-900">{t.customers.addBtn}</h2>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.customers.nameLabel}
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Muhammad Akram"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.customers.phoneLabel}
              </label>
              <input
                type="text"
                required
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="0300-1234567"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.customers.notesLabel}
              </label>
              <input
                type="text"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="e.g. BP: Concor 5mg daily, Sugar: Glucophage"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {t.customers.cancelBtn}
            </button>
            <button
              type="submit"
              disabled={submittingNew}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{t.customers.saveBtn}</span>
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Customer Directory */}
        <div className="lg:col-span-5 rounded-lg border border-slate-200 bg-white p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.customers.searchPlaceholder}
              className="w-full rounded-md border border-slate-300 bg-white py-2 ps-9 pe-3 text-xs focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="mt-3 max-h-[540px] divide-y divide-slate-100 overflow-y-auto">
            {loading ? (
              <div className="py-10 text-center text-xs text-slate-500">{t.customers.loading}</div>
            ) : customers.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No matching customers found.
              </div>
            ) : (
              customers.map((c) => {
                const active = selectedId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`flex w-full items-start justify-between gap-3 px-2 py-3 text-start transition-colors ${
                      active ? "bg-teal-50/80" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {c.name}
                        </span>
                        {c.isWalkIn && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            {t.customers.walkInBadge}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xs text-slate-500">
                        <Phone className="h-3 w-3 shrink-0" />
                        <span>{c.phone}</span>
                      </div>
                    </div>
                    <div className="text-end shrink-0">
                      <div className="font-mono text-xs font-semibold text-teal-800 tabular-nums">
                        {c.loyaltyPoints} pts
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {c.visitsCount} {t.customers.visits}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Customer Detail */}
        <div className="lg:col-span-7 space-y-4">
          {!detail ? (
            <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              <Users className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2">{t.customers.selectCustomerPrompt}</p>
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">{detail.customer.name}</h2>
                    <div className="mt-0.5 font-mono text-xs text-slate-600">
                      {detail.customer.phone}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs">
                    <div className="rounded-md border border-teal-200 bg-teal-50 px-3 py-2">
                      <div className="flex items-center gap-1 text-[11px] font-medium text-teal-700">
                        <Award className="h-3.5 w-3.5" />
                        <span>{t.customers.loyaltyPoints}</span>
                      </div>
                      <div className="mt-0.5 font-mono text-base font-bold text-teal-900 tabular-nums">
                        {detail.customer.loyaltyPoints}
                      </div>
                    </div>
                    <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                      <div className="text-[11px] font-medium text-slate-500">
                        {t.customers.visits}
                      </div>
                      <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums">
                        {detail.customer.visitsCount}
                      </div>
                    </div>
                    <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                      <div className="text-[11px] font-medium text-slate-500">
                        {t.customers.totalSpent}
                      </div>
                      <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums">
                        {formatPKR(detail.customer.totalSpent, { locale: language })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Editable Regular Meds Notes */}
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.customers.editNotesTitle}
                  </label>
                  <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                    <textarea
                      rows={2}
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      placeholder="BP / Sugar / chronic regimen reminders..."
                      className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-xs focus:border-teal-700 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={savingNotes || detailLoading}
                      onClick={() => void handleSaveNotes()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap sm:self-end"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>{t.customers.saveNotesBtn}</span>
                    </button>
                  </div>
                </div>

                {waCustomerEnabled && !detail.customer.isWalkIn && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      disabled={sendingRefillWa}
                      onClick={() => void handleSendRefillWhatsApp()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-emerald-600 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>{sendingRefillWa ? "Sending..." : "Send Refill Reminder (WhatsApp)"}</span>
                    </button>
                  </div>
                )}
              </div>

              {creditEnabled && !detail.customer.isWalkIn && (
                <div className="rounded-lg border border-amber-200 bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <Banknote className="h-4 w-4 text-amber-700" />
                      <span>{t.customers.creditLedgerTitle}</span>
                    </h3>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="font-mono text-slate-600">
                        Limit: <strong>{formatPKR(detail.customer.creditLimit || 0, { locale: language })}</strong>
                      </span>
                      <span className="rounded bg-amber-50 px-2.5 py-1 font-mono font-bold text-amber-900">
                        Due: {formatPKR(detail.customer.creditBalance || 0, { locale: language })}
                      </span>
                    </div>
                  </div>

                  {isOwner && (
                    <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600">
                          Credit Limit (PKR)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step={100}
                          value={editCreditLimit}
                          onChange={(e) => setEditCreditLimit(e.target.value)}
                          className="mt-1 w-36 rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={savingCreditLimit}
                        onClick={() => void handleSaveCreditLimit()}
                        className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {savingCreditLimit ? "Saving..." : "Update Limit"}
                      </button>
                    </div>
                  )}

                  <form
                    onSubmit={handleRecordRepayment}
                    className="mt-3 grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-4"
                  >
                    <input
                      type="number"
                      min={1}
                      step="0.01"
                      required
                      value={repayAmount}
                      onChange={(e) => setRepayAmount(e.target.value)}
                      placeholder="Amount (PKR)"
                      className="rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs focus:border-teal-700 focus:outline-none"
                    />
                    <select
                      value={repayMethod}
                      onChange={(e) =>
                        setRepayMethod(
                          e.target.value as "cash" | "card" | "jazzcash" | "easypaisa" | "bank_raast"
                        )
                      }
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-teal-700 focus:outline-none"
                    >
                      <option value="cash">{t.customers.cashShiftDrawerOption}</option>
                      <option value="jazzcash">{t.shifts.jazzcashMethod}</option>
                      <option value="easypaisa">{t.shifts.easypaisaMethod}</option>
                      <option value="bank_raast">{t.shifts.bankMethod}</option>
                      <option value="card">{t.shifts.cardMethod}</option>
                    </select>
                    <input
                      type="text"
                      value={repayNotes}
                      onChange={(e) => setRepayNotes(e.target.value)}
                      placeholder="Receipt / notes"
                      className="rounded border border-slate-300 px-2.5 py-1.5 text-xs focus:border-teal-700 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={recordingRepay}
                      className="rounded bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
                    >
                      {recordingRepay ? "Saving..." : "Record Repayment"}
                    </button>
                  </form>

                  <div className="mt-3 max-h-48 overflow-auto">
                    {(!detail.creditLedger || detail.creditLedger.length === 0) ? (
                      <p className="py-2 text-xs text-slate-500">{t.customers.noCreditTx}</p>
                    ) : (
                      <table className="w-full border-collapse text-start text-[11px]">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-1.5 pe-2 text-start">{t.customers.dateCol}</th>
                            <th className="py-1.5 px-2 text-start">{t.customers.typeNotesCol}</th>
                            <th className="py-1.5 px-2 text-end">Debit (+)</th>
                            <th className="py-1.5 ps-2 text-end">{t.customers.paidCol}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {detail.creditLedger.map((entry) => (
                            <tr key={entry.id}>
                              <td className="py-1.5 pe-2 font-mono text-slate-600 whitespace-nowrap">
                                {entry.entryDate}
                              </td>
                              <td className="py-1.5 px-2 text-slate-800">
                                <span className="font-semibold uppercase text-[10px] text-slate-500">
                                  {entry.entryType.replace("_", " ")}
                                </span>{" "}
                                {entry.notes || entry.refId || ""}
                              </td>
                              <td className="py-1.5 px-2 text-end font-mono text-amber-800 tabular-nums">
                                {entry.debit > 0 ? formatPKR(entry.debit, { locale: language }) : "—"}
                              </td>
                              <td className="py-1.5 ps-2 text-end font-mono text-emerald-700 tabular-nums">
                                {entry.credit > 0 ? formatPKR(entry.credit, { locale: language }) : "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              )}

              {/* Regular & Repeat Medicines */}
              <div className="rounded-lg border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <ClipboardList className="h-4 w-4 text-teal-700" />
                    <span>{t.customers.regularMedsTitle}</span>
                  </h3>
                  {onSendToPos && detail.regularMeds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleQuickReorder(detail.regularMeds)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-teal-700 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-50"
                    >
                      <ShoppingCart className="h-3.5 w-3.5" />
                      <span>{t.customers.sendToPos} (All)</span>
                    </button>
                  )}
                </div>

                {detail.regularMeds.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">{t.customers.noRegularMeds}</p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100">
                    {detail.regularMeds.map((med) => (
                      <div
                        key={med.productId}
                        className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-slate-900">
                              {formatMedicineLabel(med.brandName, med.strength)}
                            </span>
                            {med.isChronicHint && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                                {t.customers.chronicBadge}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {med.genericFormula} · Bought {med.purchaseCount}× · Last:{" "}
                            {med.lastQty} {med.lastUnitLevel}
                          </div>
                        </div>
                        {onSendToPos && (
                          <button
                            type="button"
                            disabled={med.sellableStock <= 0}
                            onClick={() => handleQuickReorder([med])}
                            className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap"
                          >
                            <Plus className="h-3 w-3" />
                            <span>{t.customers.sendToPos}</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Purchase History */}
              <div className="rounded-lg border border-slate-200 bg-white p-5">
                <h3 className="text-sm font-semibold text-slate-900">
                  {t.customers.historyTitle}
                </h3>
                {detail.purchaseHistory.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">{t.customers.noHistory}</p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full border-collapse text-start text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pe-2 text-start font-semibold">Bill #</th>
                          <th className="py-2 px-2 text-start font-semibold">{t.customers.dateCol}</th>
                          <th className="py-2 px-2 text-start font-semibold">{t.customers.itemsCol}</th>
                          <th className="py-2 ps-2 text-end font-semibold">{t.customers.totalCol}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {detail.purchaseHistory.map((h) => (
                          <tr key={h.saleId} className={h.status === "voided" ? "opacity-60" : ""}>
                            <td className="py-2 pe-2 font-mono font-semibold text-slate-900 whitespace-nowrap">
                              {h.billNo}
                              {h.status === "voided" && (
                                <span className="ms-1 text-[10px] text-red-700">(VOID)</span>
                              )}
                            </td>
                            <td className="py-2 px-2 font-mono text-slate-600 whitespace-nowrap">
                              {h.createdAt.slice(0, 10)}
                            </td>
                            <td className="py-2 px-2 text-slate-700">
                              {h.items
                                .map((i) => `${i.brandName} ×${i.qtySold}`)
                                .join(", ")}
                            </td>
                            <td className="py-2 ps-2 text-end font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                              {formatPKR(h.netTotal, { locale: language })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
