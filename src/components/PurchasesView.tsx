"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  FilePlus2,
  Lock,
  Plus,
  RotateCcw,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import { OwnerPinModal } from "@/components/OwnerPinModal";
import type {
  EnrichedBatch,
  EnrichedProduct,
  EnrichedPurchase,
  EnrichedPurchaseReturn,
  EnrichedSupplier,
} from "@/db/store";
import { formatPKR } from "@/lib/currency";
import {
  calculateBonusAdjustedLine,
  calculateDueDate,
  type PurchaseUnitLevel,
} from "@/lib/purchases";

export type PurchasesTab = "new_grn" | "history" | "returns";

interface DraftGrnLine {
  key: string;
  productId: string;
  batchNo: string;
  expiryDate: string;
  unitLevel: PurchaseUnitLevel;
  paidQty: number;
  bonusQty: number;
  rate: number;
  tradeDiscountPct: number;
  mrp: number;
  syncMasterMrp: boolean;
}

function defaultFutureDate(days = 365): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function PurchasesView() {
  const { user, can, apiFetch, t, language } = useAppSession();
  const [activeTab, setActiveTab] = useState<PurchasesTab>("new_grn");
  const [suppliers, setSuppliers] = useState<EnrichedSupplier[]>([]);
  const [products, setProducts] = useState<EnrichedProduct[]>([]);
  const [batches, setBatches] = useState<EnrichedBatch[]>([]);
  const [purchases, setPurchases] = useState<EnrichedPurchase[]>([]);
  const [returns, setReturns] = useState<EnrichedPurchaseReturn[]>([]);
  const [expandedGrnId, setExpandedGrnId] = useState<string | null>(null);
  const [historySupplierFilter, setHistorySupplierFilter] = useState<string>("all");
  const [historyPaymentFilter, setHistoryPaymentFilter] = useState<string>("all");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // GRN Form State
  const [supplierId, setSupplierId] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState("");
  const [salesTax, setSalesTax] = useState(0);
  const [advanceTax, setAdvanceTax] = useState(0);
  const [lines, setLines] = useState<DraftGrnLine[]>([]);
  const [submittingGrn, setSubmittingGrn] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);

  // Purchase Return Modal
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [retSupplierId, setRetSupplierId] = useState("");
  const [retPurchaseId, setRetPurchaseId] = useState("");
  const [retBatchId, setRetBatchId] = useState("");
  const [retSource, setRetSource] = useState<"sellable" | "non_sellable">("sellable");
  const [retReason, setRetReason] = useState<"expiry" | "damage" | "wrong_item">("expiry");
  const [retQty, setRetQty] = useState(1);
  const [retCreditAmount, setRetCreditAmount] = useState(0);
  const [retNotes, setRetNotes] = useState("");
  const [savingReturn, setSavingReturn] = useState(false);

  const canManagePurchases = can("purchases.manage");
  const isOwner = user?.role === "owner";

  const createEmptyLine = useCallback(
    (prodList: EnrichedProduct[]): DraftGrnLine => {
      const first = prodList[0];
      return {
        key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        productId: first?.id || "",
        batchNo: "",
        expiryDate: defaultFutureDate(365),
        unitLevel: "box",
        paidQty: 1,
        bonusQty: 0,
        rate: first ? Math.round(first.mrp * 0.85 * 100) / 100 : 0,
        tradeDiscountPct: 0,
        mrp: first?.mrp ?? 0,
        syncMasterMrp: false,
      };
    },
    []
  );

  const loadData = useCallback(async () => {
    if (!canManagePurchases) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [supRes, prodRes, batchRes, purRes] = await Promise.all([
        apiFetch("/api/suppliers"),
        apiFetch("/api/products"),
        apiFetch("/api/batches"),
        apiFetch("/api/purchases"),
      ]);

      if (!supRes.ok || !prodRes.ok || !batchRes.ok || !purRes.ok) {
        setError("Failed to load purchases workspace.");
        setLoading(false);
        return;
      }

      const supData = await supRes.json();
      const prodData = await prodRes.json();
      const batchData = await batchRes.json();
      const purData = await purRes.json();

      const supList: EnrichedSupplier[] = supData.suppliers || [];
      const prodList: EnrichedProduct[] = prodData.products || [];

      setSuppliers(supList);
      setProducts(prodList);
      setBatches(batchData.batches || []);
      setPurchases(purData.purchases || []);
      setReturns(purData.returns || []);

      if (supList.length > 0 && !supplierId) {
        setSupplierId(supList[0].id);
        setDueDate(calculateDueDate(invoiceDate, supList[0].creditDays));
      }
      if (prodList.length > 0 && lines.length === 0) {
        setLines([createEmptyLine(prodList)]);
      }
    } catch {
      setError("Network error loading purchases data.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, canManagePurchases, createEmptyLine, invoiceDate, lines.length, supplierId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function handleSupplierOrDateChange(nextSupId: string, nextInvDate: string) {
    setSupplierId(nextSupId);
    setInvoiceDate(nextInvDate);
    const sup = suppliers.find((s) => s.id === nextSupId);
    if (sup && /^\d{4}-\d{2}-\d{2}$/.test(nextInvDate)) {
      setDueDate(calculateDueDate(nextInvDate, sup.creditDays));
    }
  }

  function updateLine(key: string, patch: Partial<DraftGrnLine>) {
    setLines((prev) =>
      prev.map((line) => {
        if (line.key !== key) return line;
        const next = { ...line, ...patch };
        if (patch.productId && patch.productId !== line.productId) {
          const prod = products.find((p) => p.id === patch.productId);
          if (prod) {
            next.mrp = prod.mrp;
            next.rate =
              next.unitLevel === "box"
                ? Math.round(prod.mrp * 0.85 * 100) / 100
                : next.unitLevel === "strip"
                ? Math.round(prod.stripPrice * 0.85 * 100) / 100
                : Math.round((prod.mrp / Math.max(1, prod.boxSize)) * 0.85 * 100) / 100;
            next.syncMasterMrp = false;
          }
        }
        return next;
      })
    );
  }

  function removeLine(key: string) {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));
  }

  const lineCalculations = lines.map((line) => {
    const product = products.find((p) => p.id === line.productId);
    if (!product) {
      return {
        line,
        product: null,
        paidQtySmallest: 0,
        bonusQtySmallest: 0,
        totalUnitsSmallest: 0,
        grossAmount: 0,
        discountAmount: 0,
        netLineAmount: 0,
        bonusAdjustedCost: 0,
        mrpChanged: false,
      };
    }
    const calc = calculateBonusAdjustedLine({
      paidQty: line.paidQty,
      bonusQty: line.bonusQty,
      unitLevel: line.unitLevel,
      rate: line.rate,
      tradeDiscountPct: line.tradeDiscountPct,
      product,
    });
    const mrpChanged = Math.abs(line.mrp - product.mrp) > 0.01;
    return {
      line,
      product,
      ...calc,
      mrpChanged,
    };
  });

  const subtotal =
    Math.round(lineCalculations.reduce((sum, c) => sum + c.grossAmount, 0) * 100) / 100;
  const tradeDiscountTotal =
    Math.round(lineCalculations.reduce((sum, c) => sum + c.discountAmount, 0) * 100) / 100;
  const netTotal =
    Math.round((subtotal - tradeDiscountTotal + Number(salesTax || 0) + Number(advanceTax || 0)) * 100) /
    100;

  const hasControlledItem = lineCalculations.some((c) => c.product?.isControlled);
  const needsPharmacistPin =
    !isOwner && lineCalculations.some((c) => c.mrpChanged && c.line.syncMasterMrp);

  async function submitGrn(ownerPin?: string, overrideReason?: string): Promise<{ ok: boolean; error?: string }> {
    setSubmittingGrn(true);
    setError(null);
    setNotice(null);

    try {
      const res = await apiFetch("/api/purchases", {
        method: "POST",
        body: JSON.stringify({
          supplierId,
          invoiceNo,
          invoiceDate,
          dueDate,
          salesTax: Number(salesTax || 0),
          advanceTax: Number(advanceTax || 0),
          items: lines.map((l) => ({
            productId: l.productId,
            batchNo: l.batchNo,
            expiryDate: l.expiryDate,
            unitLevel: l.unitLevel,
            paidQty: Number(l.paidQty),
            bonusQty: Number(l.bonusQty),
            rate: Number(l.rate),
            tradeDiscountPct: Number(l.tradeDiscountPct),
            mrp: Number(l.mrp),
            syncMasterMrp: Boolean(l.syncMasterMrp),
          })),
          ownerPin: ownerPin || undefined,
          overrideReason: overrideReason || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to post GRN.";
        setError(msg);
        setSubmittingGrn(false);
        return { ok: false, error: msg };
      }

      const mrpMsg =
        data.mrpAlerts?.length > 0
          ? ` (${data.mrpAlerts.length} MRP change${data.mrpAlerts.length > 1 ? "s" : ""} flagged)`
          : "";
      const cdrMsg =
        data.controlledEntries?.length > 0
          ? ` · ${data.controlledEntries.length} Controlled Register IN entry logged`
          : "";

      setNotice(
        `Posted ${data.purchase.grnNo} (${formatPKR(data.purchase.netTotal, { locale: language })})${mrpMsg}${cdrMsg}.`
      );
      setInvoiceNo("");
      setSalesTax(0);
      setAdvanceTax(0);
      setLines([createEmptyLine(products)]);
      setActiveTab("history");
      await loadData();
      return { ok: true };
    } catch {
      const msg = "Network error while posting GRN.";
      setError(msg);
      return { ok: false, error: msg };
    } finally {
      setSubmittingGrn(false);
    }
  }

  function handleGrnFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (needsPharmacistPin) {
      setPinModalOpen(true);
      return;
    }
    void submitGrn();
  }

  function openReturnModal(opts?: {
    supplierId?: string;
    purchaseId?: string;
    batchId?: string;
  }) {
    const supId = opts?.supplierId || suppliers[0]?.id || "";
    setRetSupplierId(supId);
    setRetPurchaseId(opts?.purchaseId || "");

    const candidateBatch =
      (opts?.batchId ? batches.find((b) => b.id === opts.batchId) : undefined) ||
      batches.find((b) => b.supplierId === supId && (b.qtySmallestUnit > 0 || b.nonSellableQty > 0)) ||
      batches.find((b) => b.qtySmallestUnit > 0 || b.nonSellableQty > 0);

    if (candidateBatch) {
      setRetBatchId(candidateBatch.id);
      const source = candidateBatch.qtySmallestUnit > 0 ? "sellable" : "non_sellable";
      setRetSource(source);
      setRetQty(1);
      setRetCreditAmount(Math.round(candidateBatch.bonusAdjustedCost * 100) / 100);
    } else {
      setRetBatchId("");
      setRetQty(1);
      setRetCreditAmount(0);
    }
    setRetReason("expiry");
    setRetNotes("");
    setReturnModalOpen(true);
  }

  async function handleSaveReturn(e: React.FormEvent) {
    e.preventDefault();
    setSavingReturn(true);
    setError(null);
    setNotice(null);

    try {
      const res = await apiFetch("/api/purchases/return", {
        method: "POST",
        body: JSON.stringify({
          supplierId: retSupplierId,
          purchaseId: retPurchaseId || null,
          batchId: retBatchId,
          reason: retReason,
          returnSource: retSource,
          qtySmallestUnit: Number(retQty),
          creditAmount: Number(retCreditAmount),
          notes: retNotes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to record purchase return.");
        setSavingReturn(false);
        return;
      }

      setReturnModalOpen(false);
      setNotice(
        `Purchase return recorded. Credit: ${formatPKR(data.purchaseReturn.creditAmount, { locale: language })}${
          data.controlledEntry ? " · Controlled Drug Register correction logged." : ""
        }`
      );
      setActiveTab("returns");
      await loadData();
    } catch {
      setError("Network error recording purchase return.");
    } finally {
      setSavingReturn(false);
    }
  }

  if (!canManagePurchases) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <Lock className="mx-auto h-7 w-7 text-slate-400" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">{t.purchases.title}</h2>
        <p className="mt-1 text-sm text-slate-600">{t.purchases.accessBlockedNotice}</p>
      </div>
    );
  }

  const filteredPurchases = purchases.filter((p) => {
    if (historySupplierFilter !== "all" && p.supplierId !== historySupplierFilter) return false;
    if (historyPaymentFilter !== "all" && p.paymentStatus !== historyPaymentFilter) return false;
    return true;
  });

  const selectedReturnBatch = batches.find((b) => b.id === retBatchId);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.purchases.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{t.purchases.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => openReturnModal()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
        >
          <RotateCcw className="h-4 w-4 text-amber-700" />
          <span>{t.purchases.recordReturn}</span>
        </button>
      </div>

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

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab("new_grn")}
          className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === "new_grn"
              ? "border-teal-700 text-teal-800"
              : "border-transparent text-slate-600 hover:text-slate-900"
          }`}
        >
          {t.purchases.tabNewGrn}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("history")}
          className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === "history"
              ? "border-teal-700 text-teal-800"
              : "border-transparent text-slate-600 hover:text-slate-900"
          }`}
        >
          {t.purchases.tabHistory} ({purchases.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("returns")}
          className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === "returns"
              ? "border-teal-700 text-teal-800"
              : "border-transparent text-slate-600 hover:text-slate-900"
          }`}
        >
          {t.purchases.tabReturns} ({returns.length})
        </button>
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading purchases workspace...
        </div>
      ) : activeTab === "new_grn" ? (
        <form onSubmit={handleGrnFormSubmit} className="space-y-5">
          {/* Invoice Header Card */}
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.purchases.supplier} *
                </label>
                <select
                  required
                  value={supplierId}
                  onChange={(e) => handleSupplierOrDateChange(e.target.value, invoiceDate)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.creditDays}d)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.purchases.invoiceNo} *
                </label>
                <input
                  type="text"
                  required
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                  placeholder="e.g., MP-INV-9024"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.purchases.invoiceDate} *
                </label>
                <input
                  type="date"
                  required
                  value={invoiceDate}
                  onChange={(e) => handleSupplierOrDateChange(supplierId, e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.purchases.dueDate} *
                </label>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>
            </div>

            {hasControlledItem && (
              <div className="mt-4 flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700" />
                <span>{t.purchases.controlledGrnNotice}</span>
              </div>
            )}
          </div>

          {/* Line Items */}
          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">
                GRN Line Items (Rule 7 Bonus-Adjusted Costing)
              </h2>
              <button
                type="button"
                onClick={() => setLines((prev) => [...prev, createEmptyLine(products)])}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t.purchases.addLine}</span>
              </button>
            </div>

            <div className="divide-y divide-slate-200">
              {lineCalculations.map((calc, idx) => {
                const { line, product } = calc;
                return (
                  <div key={line.key} className="space-y-3 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-500">
                        LINE #{idx + 1}
                        {product?.isControlled ? " · CONTROLLED (DRAP)" : ""}
                      </span>
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeLine(line.key)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-600">
                          Medicine *
                        </label>
                        <select
                          required
                          value={line.productId}
                          onChange={(e) =>
                            updateLine(line.key, { productId: e.target.value })
                          }
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                        >
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.brandName} ({p.genericFormula} {p.strength}) · MRP{" "}
                              {p.mrp}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600">
                          Batch No. *
                        </label>
                        <input
                          type="text"
                          required
                          value={line.batchNo}
                          onChange={(e) =>
                            updateLine(line.key, { batchNo: e.target.value })
                          }
                          placeholder="e.g., PAN-26X"
                          className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600">
                          Expiry Date *
                        </label>
                        <input
                          type="date"
                          required
                          value={line.expiryDate}
                          onChange={(e) =>
                            updateLine(line.key, { expiryDate: e.target.value })
                          }
                          className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600">
                          {t.purchases.unitLevel}
                        </label>
                        <select
                          value={line.unitLevel}
                          onChange={(e) =>
                            updateLine(line.key, {
                              unitLevel: e.target.value as PurchaseUnitLevel,
                            })
                          }
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                        >
                          <option value="box">
                            Box ({product?.boxSize ?? 1} {product?.baseUnit || "u"})
                          </option>
                          <option value="strip">
                            Strip ({product?.stripSize ?? 1} {product?.baseUnit || "u"})
                          </option>
                          <option value="tablet">
                            Base Unit ({product?.baseUnit || "tablet"})
                          </option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600">
                          Invoice Box MRP *
                        </label>
                        <input
                          type="number"
                          required
                          min={0.01}
                          step="0.01"
                          value={line.mrp}
                          onChange={(e) =>
                            updateLine(line.key, { mrp: Number(e.target.value) })
                          }
                          className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                      <div>
                        <label className="block text-xs font-medium text-slate-600">
                          {t.purchases.paidQty} *
                        </label>
                        <input
                          type="number"
                          required
                          min={1}
                          value={line.paidQty}
                          onChange={(e) =>
                            updateLine(line.key, { paidQty: Number(e.target.value) })
                          }
                          className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600">
                          {t.purchases.bonusQty}
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={line.bonusQty}
                          onChange={(e) =>
                            updateLine(line.key, { bonusQty: Number(e.target.value) })
                          }
                          className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600">
                          {t.purchases.rate} *
                        </label>
                        <input
                          type="number"
                          required
                          min={0}
                          step="0.01"
                          value={line.rate}
                          onChange={(e) =>
                            updateLine(line.key, { rate: Number(e.target.value) })
                          }
                          className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600">
                          {t.purchases.tradeDiscPct}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.1"
                          value={line.tradeDiscountPct}
                          onChange={(e) =>
                            updateLine(line.key, {
                              tradeDiscountPct: Number(e.target.value),
                            })
                          }
                          className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900"
                        />
                      </div>

                      <div className="rounded-md bg-slate-50 px-3 py-1.5">
                        <div className="text-[11px] text-slate-500">Total Stock Added</div>
                        <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {calc.totalUnitsSmallest} {product?.baseUnit || "u"}
                        </div>
                      </div>

                      <div className="rounded-md bg-teal-50 px-3 py-1.5">
                        <div className="text-[11px] text-teal-800">{t.purchases.bonusCost}</div>
                        <div className="font-mono text-xs font-bold text-teal-900 tabular-nums">
                          PKR {calc.bonusAdjustedCost.toFixed(4)}
                        </div>
                      </div>
                    </div>

                    {calc.mrpChanged && product && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
                        <div className="flex items-center gap-2 font-medium">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                          <span>
                            {t.purchases.mrpChangedWarning}: Master{" "}
                            <span className="font-mono font-semibold">
                              {formatPKR(product.mrp, { locale: language })}
                            </span>{" "}
                            → Invoice{" "}
                            <span className="font-mono font-semibold">
                              {formatPKR(line.mrp, { locale: language })}
                            </span>
                          </span>
                        </div>

                        <label className="inline-flex items-center gap-2 font-semibold text-amber-950">
                          <input
                            type="checkbox"
                            checked={line.syncMasterMrp}
                            onChange={(e) =>
                              updateLine(line.key, { syncMasterMrp: e.target.checked })
                            }
                            className="h-4 w-4 rounded border-amber-400 text-teal-700"
                          />
                          <span>
                            {isOwner ? t.purchases.syncMrpOwner : t.purchases.syncMrpPin}
                          </span>
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Totals & Submit */}
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.purchases.salesTax}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={salesTax}
                  onChange={(e) => setSalesTax(Number(e.target.value))}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.purchases.advanceTax}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={advanceTax}
                  onChange={(e) => setAdvanceTax(Number(e.target.value))}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>

              <div className="rounded-md bg-slate-50 px-4 py-2.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {formatPKR(subtotal, { locale: language })}
                  </span>
                </div>
                <div className="mt-1 flex justify-between text-slate-600">
                  <span>Trade Discount</span>
                  <span className="font-mono tabular-nums">
                    -{formatPKR(tradeDiscountTotal, { locale: language })}
                  </span>
                </div>
                <div className="mt-1.5 flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
                  <span>Net Payable</span>
                  <span className="font-mono tabular-nums">
                    {formatPKR(netTotal, { locale: language })}
                  </span>
                </div>
              </div>

              <div className="flex items-end justify-end">
                <button
                  type="submit"
                  disabled={submittingGrn}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50"
                >
                  <FilePlus2 className="h-4 w-4" />
                  <span>{submittingGrn ? "Posting GRN..." : t.purchases.postGrn}</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      ) : activeTab === "history" ? (
        <div className="space-y-4">
          <div className="rounded-md border border-slate-200 bg-slate-100 px-4 py-2.5 text-xs font-medium text-slate-700">
            {t.purchases.immutableNotice}
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-4">
            <select
              value={historySupplierFilter}
              onChange={(e) => setHistorySupplierFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
            >
              <option value="all">All Suppliers</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              value={historyPaymentFilter}
              onChange={(e) => setHistoryPaymentFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
            >
              <option value="all">All Payment Statuses</option>
              <option value="unpaid">Unpaid</option>
              <option value="partial">Partial</option>
              <option value="paid">Paid</option>
            </select>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white">
            {filteredPurchases.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                {t.purchases.noPurchases}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-start text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="px-4 py-3 text-start">GRN & Invoice</th>
                      <th className="px-4 py-3 text-start">Supplier</th>
                      <th className="px-4 py-3 text-start">Invoice / Due Date</th>
                      <th className="px-4 py-3 text-end">Net Total</th>
                      <th className="px-4 py-3 text-end">Paid</th>
                      <th className="px-4 py-3 text-end">Outstanding</th>
                      <th className="px-4 py-3 text-start">Status</th>
                      <th className="px-4 py-3 text-end">Items</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPurchases.map((pur) => {
                      const expanded = expandedGrnId === pur.id;
                      return (
                        <React.Fragment key={pur.id}>
                          <tr className="hover:bg-slate-50">
                            <td className="px-4 py-3 font-mono text-xs">
                              <div className="font-bold text-slate-900">{pur.grnNo}</div>
                              <div className="text-slate-500">{pur.invoiceNo}</div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-medium text-slate-900">{pur.supplierName}</div>
                              <div className="text-xs text-slate-500">By {pur.createdByName}</div>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs tabular-nums">
                              <div className="text-slate-700">{pur.invoiceDate}</div>
                              <div
                                className={
                                  pur.dueStatus === "overdue"
                                    ? "font-semibold text-red-700"
                                    : pur.dueStatus === "due_today" || pur.dueStatus === "due_soon"
                                    ? "font-semibold text-amber-700"
                                    : "text-slate-500"
                                }
                              >
                                Due {pur.dueDate}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-end font-mono text-xs font-semibold text-slate-900 tabular-nums">
                              {formatPKR(pur.netTotal, { locale: language })}
                            </td>
                            <td className="px-4 py-3 text-end font-mono text-xs text-emerald-700 tabular-nums">
                              {formatPKR(pur.paidAmount, { locale: language })}
                            </td>
                            <td className="px-4 py-3 text-end font-mono text-xs font-bold text-slate-900 tabular-nums">
                              {formatPKR(pur.outstandingAmount, { locale: language })}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <span
                                className={
                                  pur.paymentStatus === "paid"
                                    ? "font-semibold text-emerald-700"
                                    : pur.paymentStatus === "partial"
                                    ? "font-semibold text-amber-700"
                                    : "font-semibold text-red-700"
                                }
                              >
                                {pur.paymentStatus.toUpperCase()}
                              </span>
                              <span className="ms-1.5 text-slate-500">
                                · {pur.status.replace("_", " ")}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-end whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setExpandedGrnId(expanded ? null : pur.id)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <span>{pur.items.length}</span>
                                {expanded ? (
                                  <ChevronUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </td>
                          </tr>

                          {expanded && (
                            <tr className="bg-slate-50">
                              <td colSpan={8} className="px-6 py-4">
                                <table className="w-full border-collapse text-xs">
                                  <thead>
                                    <tr className="border-b border-slate-200 text-slate-500">
                                      <th className="py-1.5 text-start">Medicine</th>
                                      <th className="py-1.5 text-start">Batch / Expiry</th>
                                      <th className="py-1.5 text-start">Paid + Bonus</th>
                                      <th className="py-1.5 text-end">Rate / Disc</th>
                                      <th className="py-1.5 text-end">Bonus-Adj Cost</th>
                                      <th className="py-1.5 text-end">MRP</th>
                                      <th className="py-1.5 text-end">Return</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-200">
                                    {pur.items.map((item) => {
                                      const matchingBatch = batches.find(
                                        (b) =>
                                          b.productId === item.productId &&
                                          b.batchNo === item.batchNo
                                      );
                                      return (
                                        <tr key={item.id}>
                                          <td className="py-2 font-medium text-slate-900">
                                            {item.productBrandName}
                                            {item.isControlled && (
                                              <span className="ms-1.5 font-semibold text-amber-700">
                                                · DRAP Controlled
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2 font-mono text-slate-700 tabular-nums">
                                            {item.batchNo} · Exp {item.expiryDate}
                                          </td>
                                          <td className="py-2 font-mono text-slate-700 tabular-nums">
                                            {item.paidQty}+{item.bonusQty} {item.unitLevel} (
                                            {item.paidQtySmallest + item.bonusQtySmallest}{" "}
                                            {item.baseUnit})
                                          </td>
                                          <td className="py-2 text-end font-mono text-slate-700 tabular-nums">
                                            {formatPKR(item.rate, { locale: language })} ·{" "}
                                            {item.tradeDiscountPct}%
                                          </td>
                                          <td className="py-2 text-end font-mono font-semibold text-teal-800 tabular-nums">
                                            PKR {item.bonusAdjustedCost.toFixed(4)}
                                          </td>
                                          <td className="py-2 text-end font-mono text-slate-800 tabular-nums">
                                            {formatPKR(item.mrp, { locale: language })}
                                            {item.mrpChangedFlag && (
                                              <span className="ms-1 font-semibold text-amber-700">
                                                (Changed)
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2 text-end">
                                            {matchingBatch && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  openReturnModal({
                                                    supplierId: pur.supplierId,
                                                    purchaseId: pur.id,
                                                    batchId: matchingBatch.id,
                                                  })
                                                }
                                                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                                              >
                                                <RotateCcw className="h-3 w-3" />
                                                <span>Return</span>
                                              </button>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Purchase Returns Tab */
        <div className="rounded-lg border border-slate-200 bg-white">
          {returns.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {t.purchases.noReturns}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3 text-start">Date</th>
                    <th className="px-4 py-3 text-start">Supplier</th>
                    <th className="px-4 py-3 text-start">Medicine & Batch</th>
                    <th className="px-4 py-3 text-start">Pool & Reason</th>
                    <th className="px-4 py-3 text-end">Qty (Base)</th>
                    <th className="px-4 py-3 text-end">Credit Note (PKR)</th>
                    <th className="px-4 py-3 text-start">Recorded By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {returns.map((ret) => (
                    <tr key={ret.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                        {ret.createdAt.slice(0, 10)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{ret.supplierName}</div>
                        <div className="font-mono text-xs text-slate-500">
                          {ret.grnNo || "Unlinked"}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{ret.productBrandName}</div>
                        <div className="font-mono text-xs text-slate-500">{ret.batchNo}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <span className="font-semibold uppercase">{ret.reason.replace("_", " ")}</span>
                        {" · "}
                        <span>{ret.returnSource === "non_sellable" ? "Non-Sellable" : "Sellable"}</span>
                        {ret.notes && <div className="text-slate-500">{ret.notes}</div>}
                      </td>
                      <td className="px-4 py-3 text-end font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {ret.qtySmallestUnit}
                      </td>
                      <td className="px-4 py-3 text-end font-mono text-xs font-bold text-emerald-700 tabular-nums">
                        {formatPKR(ret.creditAmount, { locale: language })}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">{ret.createdByName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Purchase Return Modal */}
      {returnModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {t.purchases.recordReturn}
              </h2>
              <button
                type="button"
                onClick={() => setReturnModalOpen(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveReturn} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.purchases.supplier} *
                </label>
                <select
                  required
                  value={retSupplierId}
                  onChange={(e) => setRetSupplierId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Batch *
                </label>
                <select
                  required
                  value={retBatchId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setRetBatchId(id);
                    const b = batches.find((x) => x.id === id);
                    if (b) {
                      setRetCreditAmount(Math.round(retQty * b.bonusAdjustedCost * 100) / 100);
                    }
                  }}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Select batch...</option>
                  {batches
                    .filter((b) => b.qtySmallestUnit > 0 || b.nonSellableQty > 0)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.productBrandName} · Batch {b.batchNo} · Exp {b.expiryDate} (Sell:{" "}
                        {b.qtySmallestUnit}, Non-Sell: {b.nonSellableQty})
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Stock Pool *
                  </label>
                  <select
                    value={retSource}
                    onChange={(e) =>
                      setRetSource(e.target.value as "sellable" | "non_sellable")
                    }
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="sellable">
                      Sellable ({selectedReturnBatch?.qtySmallestUnit ?? 0} avail)
                    </option>
                    <option value="non_sellable">
                      Non-Sellable ({selectedReturnBatch?.nonSellableQty ?? 0} avail)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Return Reason *
                  </label>
                  <select
                    value={retReason}
                    onChange={(e) =>
                      setRetReason(e.target.value as "expiry" | "damage" | "wrong_item")
                    }
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="expiry">Near-Expiry / Expired</option>
                    <option value="damage">Damaged / Breakage</option>
                    <option value="wrong_item">Wrong Item Supplied</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Qty (Smallest Units) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={retQty}
                    onChange={(e) => {
                      const q = Number(e.target.value);
                      setRetQty(q);
                      if (selectedReturnBatch) {
                        setRetCreditAmount(
                          Math.round(q * selectedReturnBatch.bonusAdjustedCost * 100) / 100
                        );
                      }
                    }}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Supplier Credit (PKR) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="0.01"
                    value={retCreditAmount}
                    onChange={(e) => setRetCreditAmount(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Notes</label>
                <input
                  type="text"
                  value={retNotes}
                  onChange={(e) => setRetNotes(e.target.value)}
                  placeholder="Optional debit/credit note reference"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setReturnModalOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {t.users.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingReturn}
                  className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {savingReturn ? "Saving..." : t.purchases.recordReturn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner PIN Modal for Pharmacist MRP Sync from GRN */}
      <OwnerPinModal
        open={pinModalOpen}
        actionName="GRN_MASTER_MRP_SYNC"
        entityType="purchase"
        entityId={invoiceNo || "NEW_GRN"}
        onClose={() => setPinModalOpen(false)}
        onVerifyWithPin={async (pin, reason) => {
          const result = await submitGrn(pin, reason);
          if (result.ok) {
            setPinModalOpen(false);
          }
          return result;
        }}
      />
    </div>
  );
}
