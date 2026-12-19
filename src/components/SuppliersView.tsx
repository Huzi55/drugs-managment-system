"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  BookOpen,
  Building2,
  CheckCircle2,
  Clock,
  Lock,
  Pencil,
  Plus,
  X,
} from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import type {
  EnrichedLedgerEntry,
  EnrichedPurchase,
  EnrichedSupplier,
  PaymentReminderItem,
} from "@/db/store";
import { formatPKR } from "@/lib/currency";

export type SuppliersTab = "reminders" | "directory" | "ledger";

export function SuppliersView({ initialTab = "reminders" }: { initialTab?: SuppliersTab }) {
  const { can, apiFetch, t, language } = useAppSession();
  const [activeTab, setActiveTab] = useState<SuppliersTab>(initialTab);
  const [suppliers, setSuppliers] = useState<EnrichedSupplier[]>([]);
  const [reminders, setReminders] = useState<PaymentReminderItem[]>([]);
  const [ledger, setLedger] = useState<EnrichedLedgerEntry[]>([]);
  const [openPurchases, setOpenPurchases] = useState<EnrichedPurchase[]>([]);
  const [ledgerSupplierFilter, setLedgerSupplierFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add/Edit Supplier Modal
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<EnrichedSupplier | null>(null);
  const [supName, setSupName] = useState("");
  const [supPhone, setSupPhone] = useState("");
  const [supAddress, setSupAddress] = useState("");
  const [supCreditDays, setSupCreditDays] = useState(15);
  const [supExpiryReturnDays, setSupExpiryReturnDays] = useState(30);
  const [supOpeningBalance, setSupOpeningBalance] = useState(0);
  const [savingSupplier, setSavingSupplier] = useState(false);

  // Record Payment Modal
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paySupplierId, setPaySupplierId] = useState("");
  const [payPurchaseId, setPayPurchaseId] = useState("");
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMethod, setPayMethod] = useState<"cash" | "bank" | "cheque">("cash");
  const [payReferenceNo, setPayReferenceNo] = useState("");
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payNotes, setPayNotes] = useState("");
  const [savingPayment, setSavingPayment] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const canManagePurchases = can("purchases.manage");

  const loadData = useCallback(async () => {
    if (!canManagePurchases) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const ledgerUrl =
        ledgerSupplierFilter !== "all"
          ? `/api/suppliers/payments?supplierId=${encodeURIComponent(ledgerSupplierFilter)}`
          : "/api/suppliers/payments";

      const [payRes, purRes] = await Promise.all([
        apiFetch(ledgerUrl),
        apiFetch("/api/purchases"),
      ]);

      if (!payRes.ok || !purRes.ok) {
        setError("Failed to load supplier & ledger records.");
        setLoading(false);
        return;
      }

      const payData = await payRes.json();
      const purData = await purRes.json();

      setSuppliers(payData.suppliers || []);
      setReminders(payData.reminders || []);
      setLedger(payData.ledger || []);
      const allPurs: EnrichedPurchase[] = purData.purchases || [];
      setOpenPurchases(allPurs.filter((p) => p.outstandingAmount > 0.01));
    } catch {
      setError("Network error loading suppliers data.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, canManagePurchases, ledgerSupplierFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function openNewSupplierModal() {
    setEditingSupplier(null);
    setSupName("");
    setSupPhone("");
    setSupAddress("");
    setSupCreditDays(15);
    setSupExpiryReturnDays(30);
    setSupOpeningBalance(0);
    setSupplierModalOpen(true);
  }

  function openEditSupplierModal(sup: EnrichedSupplier) {
    setEditingSupplier(sup);
    setSupName(sup.name);
    setSupPhone(sup.phone);
    setSupAddress(sup.address || "");
    setSupCreditDays(sup.creditDays);
    setSupExpiryReturnDays(sup.expiryReturnDays);
    setSupOpeningBalance(sup.openingBalance);
    setSupplierModalOpen(true);
  }

  function openPaymentModal(opts?: {
    supplierId?: string;
    purchaseId?: string;
    suggestedAmount?: number;
  }) {
    const defaultSupId = opts?.supplierId || suppliers[0]?.id || "";
    setPaySupplierId(defaultSupId);
    setPayPurchaseId(opts?.purchaseId || "");
    if (opts?.suggestedAmount !== undefined) {
      setPayAmount(opts.suggestedAmount);
    } else {
      const sup = suppliers.find((s) => s.id === defaultSupId);
      setPayAmount(sup && sup.currentBalance > 0 ? sup.currentBalance : 0);
    }
    setPayMethod("cash");
    setPayReferenceNo("");
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayNotes("");
    setPaymentModalOpen(true);
  }

  async function handleSaveSupplier(e: React.FormEvent) {
    e.preventDefault();
    setSavingSupplier(true);
    setError(null);
    setNotice(null);

    try {
      const isEdit = Boolean(editingSupplier);
      const res = await apiFetch("/api/suppliers", {
        method: isEdit ? "PATCH" : "POST",
        body: JSON.stringify({
          supplierId: editingSupplier?.id,
          name: supName,
          phone: supPhone,
          address: supAddress || null,
          creditDays: Number(supCreditDays),
          expiryReturnDays: Number(supExpiryReturnDays),
          openingBalance: Number(supOpeningBalance),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save supplier.");
        setSavingSupplier(false);
        return;
      }

      setSupplierModalOpen(false);
      setNotice(
        isEdit
          ? `Updated supplier ${data.supplier.name}.`
          : `Added supplier ${data.supplier.name}.`
      );
      await loadData();
    } catch {
      setError("Network error saving supplier.");
    } finally {
      setSavingSupplier(false);
    }
  }

  async function handleSavePayment(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const selectedSupplier = suppliers.find((s) => s.id === paySupplierId);
    const amountNum = Number(payAmount);
    if (!selectedSupplier) {
      setError("Please select a supplier.");
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setError("Payment amount must be greater than 0.");
      return;
    }
    if (selectedSupplier.currentBalance <= 0) {
      setError("This supplier has no outstanding payable balance to pay.");
      return;
    }
    if (amountNum > Math.round(selectedSupplier.currentBalance * 100) / 100) {
      setError(
        `Payment amount cannot exceed payable balance (${formatPKR(selectedSupplier.currentBalance, { locale: language })}).`
      );
      return;
    }

    setSavingPayment(true);

    try {
      const res = await apiFetch("/api/suppliers/payments", {
        method: "POST",
        body: JSON.stringify({
          supplierId: paySupplierId,
          purchaseId: payPurchaseId || null,
          amount: Number(payAmount),
          paymentMethod: payMethod,
          referenceNo: payReferenceNo || null,
          paymentDate: payDate,
          notes: payNotes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to record supplier payment.");
        setSavingPayment(false);
        return;
      }

      setPaymentModalOpen(false);
      setNotice(
        `Recorded ${formatPKR(Number(payAmount), { locale: language })} payment. Updated balance: ${formatPKR(data.newSupplierBalance, { locale: language })}.`
      );
      await loadData();
    } catch {
      setError("Network error recording payment.");
    } finally {
      setSavingPayment(false);
    }
  }

  if (!canManagePurchases) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <Lock className="mx-auto h-7 w-7 text-slate-400" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">{t.suppliers.title}</h2>
        <p className="mt-1 text-sm text-slate-600">{t.suppliers.accessBlockedNotice}</p>
      </div>
    );
  }

  const overdueReminders = reminders.filter((r) => r.status === "overdue");
  const dueSoonReminders = reminders.filter(
    (r) => r.status === "due_today" || r.status === "due_soon"
  );
  const totalPayable = suppliers.reduce((sum, s) => sum + Math.max(0, s.currentBalance), 0);

  const supplierOpenInvoices = openPurchases.filter((p) => p.supplierId === paySupplierId);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t.suppliers.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{t.suppliers.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => openPaymentModal()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <Banknote className="h-4 w-4 text-teal-700" />
            <span>{t.suppliers.recordPayment}</span>
          </button>

          <button
            type="button"
            onClick={openNewSupplierModal}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>{t.suppliers.addSupplier}</span>
          </button>
        </div>
      </div>

      {/* Feedback */}
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {/* Flat Summary Bar */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">{t.suppliers.currentBalance}</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatPKR(totalPayable, { locale: language })}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t.suppliers.overdueLabel}</span>
            <AlertTriangle className="h-4 w-4 text-red-600" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-red-700 tabular-nums">
            {overdueReminders.length} ·{" "}
            {formatPKR(
              overdueReminders.reduce((s, r) => s + r.outstandingAmount, 0),
              { locale: language }
            )}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t.suppliers.dueSoonLabel}</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {dueSoonReminders.length} ·{" "}
            {formatPKR(
              dueSoonReminders.reduce((s, r) => s + r.outstandingAmount, 0),
              { locale: language }
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab("reminders")}
          className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === "reminders"
              ? "border-teal-700 text-teal-800"
              : "border-transparent text-slate-600 hover:text-slate-900"
          }`}
        >
          {t.suppliers.tabReminders} ({reminders.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("directory")}
          className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === "directory"
              ? "border-teal-700 text-teal-800"
              : "border-transparent text-slate-600 hover:text-slate-900"
          }`}
        >
          {t.suppliers.tabDirectory} ({suppliers.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("ledger")}
          className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === "ledger"
              ? "border-teal-700 text-teal-800"
              : "border-transparent text-slate-600 hover:text-slate-900"
          }`}
        >
          {t.suppliers.tabLedger}
        </button>
      </div>

      {/* Tab Content */}
      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading suppliers & ledger...
        </div>
      ) : activeTab === "reminders" ? (
        <div className="rounded-lg border border-slate-200 bg-white">
          {reminders.length === 0 ? (
            <div className="p-8 text-center">
              <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-600" />
              <p className="mt-2 text-sm text-slate-600">{t.suppliers.noReminders}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3 text-start">Due Status</th>
                    <th className="px-4 py-3 text-start">{t.suppliers.name}</th>
                    <th className="px-4 py-3 text-start">GRN / Invoice</th>
                    <th className="px-4 py-3 text-start">Due Date</th>
                    <th className="px-4 py-3 text-end">Invoice Net</th>
                    <th className="px-4 py-3 text-end">Outstanding</th>
                    <th className="px-4 py-3 text-end">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reminders.map((rem) => (
                    <tr key={rem.purchaseId} className="hover:bg-slate-50">
                      <td className="px-4 py-3 whitespace-nowrap">
                        {rem.status === "overdue" ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            <span>
                              {t.suppliers.overdueLabel} ({Math.abs(rem.daysDelta)}d)
                            </span>
                          </span>
                        ) : rem.status === "due_today" ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                            <Clock className="h-3.5 w-3.5" />
                            <span>{t.suppliers.dueTodayLabel}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                            <Clock className="h-3.5 w-3.5" />
                            <span>Due in {rem.daysDelta}d</span>
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{rem.supplierName}</div>
                        <div className="font-mono text-xs text-slate-500 tabular-nums">
                          {rem.supplierPhone}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-800">
                        <div>{rem.grnNo}</div>
                        <div className="text-slate-500">{rem.invoiceNo}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                        {rem.dueDate}
                      </td>
                      <td className="px-4 py-3 text-end font-mono text-xs text-slate-700 tabular-nums">
                        {formatPKR(rem.netTotal, { locale: language })}
                      </td>
                      <td className="px-4 py-3 text-end font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {formatPKR(rem.outstandingAmount, { locale: language })}
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            openPaymentModal({
                              supplierId: rem.supplierId,
                              purchaseId: rem.purchaseId,
                              suggestedAmount: rem.outstandingAmount,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-teal-700 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100"
                        >
                          <Banknote className="h-3.5 w-3.5" />
                          <span>Pay Now</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : activeTab === "directory" ? (
        <div className="rounded-lg border border-slate-200 bg-white">
          {suppliers.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {t.suppliers.noSuppliers}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3 text-start">{t.suppliers.name}</th>
                    <th className="px-4 py-3 text-start">Terms</th>
                    <th className="px-4 py-3 text-start">Reminders</th>
                    <th className="px-4 py-3 text-end">{t.suppliers.currentBalance}</th>
                    <th className="px-4 py-3 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {suppliers.map((sup) => (
                    <tr key={sup.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2 font-semibold text-slate-900">
                          <Building2 className="h-4 w-4 text-slate-400 shrink-0" />
                          <span>{sup.name}</span>
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          <span className="font-mono tabular-nums">{sup.phone}</span>
                          {sup.address ? ` · ${sup.address}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                        Credit {sup.creditDays}d · Expiry Return {sup.expiryReturnDays}d
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {sup.overdueCount > 0 ? (
                          <span className="font-semibold text-red-700">
                            {sup.overdueCount} overdue (
                            {formatPKR(sup.overdueAmount, { locale: language })})
                          </span>
                        ) : sup.dueSoonCount > 0 ? (
                          <span className="font-semibold text-amber-700">
                            {sup.dueSoonCount} due soon (
                            {formatPKR(sup.dueSoonAmount, { locale: language })})
                          </span>
                        ) : (
                          <span className="text-slate-500">
                            {sup.unpaidInvoicesCount} open invoice(s)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-end font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {formatPKR(sup.currentBalance, { locale: language })}
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setLedgerSupplierFilter(sup.id);
                              setActiveTab("ledger");
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <BookOpen className="h-3.5 w-3.5" />
                            <span>Ledger</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openPaymentModal({ supplierId: sup.id })}
                            className="inline-flex items-center gap-1 rounded-md border border-teal-700 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                          >
                            <Banknote className="h-3.5 w-3.5" />
                            <span>Pay</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditSupplierModal(sup)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Supplier Ledger Tab */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold text-slate-700">
                {t.suppliers.name}:
              </label>
              <select
                value={ledgerSupplierFilter}
                onChange={(e) => setLedgerSupplierFilter(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
              >
                <option value="all">All Suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({formatPKR(s.currentBalance, { locale: language })})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() =>
                openPaymentModal({
                  supplierId:
                    ledgerSupplierFilter !== "all" ? ledgerSupplierFilter : undefined,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Banknote className="h-3.5 w-3.5" />
              <span>{t.suppliers.recordPayment}</span>
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white">
            {ledger.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                {t.suppliers.noLedger}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-start text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="px-4 py-3 text-start">Date</th>
                      <th className="px-4 py-3 text-start">{t.suppliers.name}</th>
                      <th className="px-4 py-3 text-start">Type & Reference</th>
                      <th className="px-4 py-3 text-start">Notes</th>
                      <th className="px-4 py-3 text-end">Debit (Payable +)</th>
                      <th className="px-4 py-3 text-end">Credit (Paid / Ret -)</th>
                      <th className="px-4 py-3 text-end">Running Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ledger.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {row.entryDate}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {row.supplierName}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span className="font-semibold uppercase text-slate-800">
                            {row.entryType.replace("_", " ")}
                          </span>
                          {row.referenceNo && (
                            <span className="ms-1.5 font-mono text-slate-500">
                              · {row.referenceNo}
                            </span>
                          )}
                          {row.paymentMethod && (
                            <span className="ms-1.5 text-teal-800">
                              · {row.paymentMethod}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">{row.notes || "—"}</td>
                        <td className="px-4 py-3 text-end font-mono text-xs text-slate-800 tabular-nums">
                          {row.debit > 0 ? formatPKR(row.debit, { locale: language }) : "—"}
                        </td>
                        <td className="px-4 py-3 text-end font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                          {row.credit > 0 ? formatPKR(row.credit, { locale: language }) : "—"}
                        </td>
                        <td className="px-4 py-3 text-end font-mono text-xs font-bold text-slate-900 tabular-nums">
                          {formatPKR(row.runningBalance, { locale: language })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add/Edit Supplier Modal */}
      {supplierModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingSupplier ? t.suppliers.editSupplier : t.suppliers.addSupplier}
              </h2>
              <button
                type="button"
                onClick={() => setSupplierModalOpen(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSupplier} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.suppliers.name} *
                </label>
                <input
                  type="text"
                  required
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  placeholder="e.g., Muller & Phipps Distributors"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.suppliers.phone} *
                  </label>
                  <input
                    type="text"
                    required
                    value={supPhone}
                    onChange={(e) => setSupPhone(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
                    placeholder="+92 42 35880100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.suppliers.openingBalance}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={supOpeningBalance}
                    onChange={(e) => setSupOpeningBalance(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.suppliers.address}
                </label>
                <input
                  type="text"
                  value={supAddress}
                  onChange={(e) => setSupAddress(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.suppliers.creditDays}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={supCreditDays}
                    onChange={(e) => setSupCreditDays(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.suppliers.expiryReturnDays}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={supExpiryReturnDays}
                    onChange={(e) => setSupExpiryReturnDays(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setSupplierModalOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {t.users.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingSupplier}
                  className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {savingSupplier ? "Saving..." : "Save Supplier"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Supplier Payment Modal */}
      {paymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {t.suppliers.recordPayment}
              </h2>
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSavePayment} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.suppliers.name} *
                </label>
                <select
                  required
                  value={paySupplierId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setPaySupplierId(nextId);
                    setPayPurchaseId("");
                    const found = suppliers.find((s) => s.id === nextId);
                    setPayAmount(found && found.currentBalance > 0 ? found.currentBalance : 0);
                  }}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Select supplier...</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (Payable: {formatPKR(s.currentBalance, { locale: language })})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Apply to Invoice (Optional — FIFO if blank)
                </label>
                <select
                  value={payPurchaseId}
                  onChange={(e) => {
                    const purId = e.target.value;
                    setPayPurchaseId(purId);
                    const inv = supplierOpenInvoices.find((p) => p.id === purId);
                    if (inv) setPayAmount(inv.outstandingAmount);
                  }}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Auto-allocate FIFO across open GRNs</option>
                  {supplierOpenInvoices.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.grnNo} ({p.invoiceNo}) · Due {p.dueDate} · Outstanding{" "}
                      {formatPKR(p.outstandingAmount, { locale: language })}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Amount (PKR) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0.01}
                    max={
                      (() => {
                        const bal = suppliers.find((s) => s.id === paySupplierId)?.currentBalance ?? 0;
                        return bal > 0 ? Math.round(bal * 100) / 100 : undefined;
                      })()
                    }
                    step="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                  {(() => {
                    const sel = suppliers.find((s) => s.id === paySupplierId);
                    if (!sel) return null;
                    if (sel.currentBalance <= 0) {
                      return (
                        <p className="mt-1 text-xs font-medium text-red-700">
                          This supplier has no outstanding payable balance to pay.
                        </p>
                      );
                    }
                    if (Number(payAmount) > Math.round(sel.currentBalance * 100) / 100) {
                      return (
                        <p className="mt-1 text-xs font-medium text-red-700">
                          Exceeds payable balance of {formatPKR(sel.currentBalance, { locale: language })}.
                        </p>
                      );
                    }
                    return (
                      <p className="mt-1 text-xs text-slate-500">
                        Max payable: {formatPKR(sel.currentBalance, { locale: language })}
                      </p>
                    );
                  })()}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Payment Method *
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) =>
                      setPayMethod(e.target.value as "cash" | "bank" | "cheque")
                    }
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="cash">{t.suppliers.paymentMethodCash}</option>
                    <option value="bank">{t.suppliers.paymentMethodBank}</option>
                    <option value="cheque">{t.suppliers.paymentMethodCheque}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Reference / Cheque No.
                  </label>
                  <input
                    type="text"
                    value={payReferenceNo}
                    onChange={(e) => setPayReferenceNo(e.target.value)}
                    placeholder="e.g., CHQ-88210 or RAAST-TXN"
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Payment Date
                  </label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Notes</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setPaymentModalOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {t.users.cancel}
                </button>
                <button
                  type="submit"
                  disabled={
                    savingPayment ||
                    (() => {
                      const sel = suppliers.find((s) => s.id === paySupplierId);
                      if (!sel) return false;
                      return (
                        sel.currentBalance <= 0 ||
                        Number(payAmount) > Math.round(sel.currentBalance * 100) / 100
                      );
                    })()
                  }
                  className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {savingPayment ? "Recording..." : t.suppliers.recordPayment}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
