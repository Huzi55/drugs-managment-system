"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Lock,
  Plus,
  Printer,
  ShieldAlert,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import { OwnerPinModal } from "@/components/OwnerPinModal";
import type { ExpiryPlanAction, SupplierRecord } from "@/db/schema";
import type { EnrichedBatch, EnrichedProduct } from "@/db/store";
import { formatPKR } from "@/lib/currency";

export type InventoryTab = "all" | "alerts" | "low_stock" | "expiry_plan";

interface ExpiryPlanState {
  items: EnrichedBatch[];
  totalCostAtRisk: number;
  counts: { expired: number; urgent_7d: number; near_15d: number };
}

export function InventoryView({ initialTab = "all" }: { initialTab?: InventoryTab }) {
  const { user, can, apiFetch, t, language } = useAppSession();
  const [activeTab, setActiveTab] = useState<InventoryTab>(initialTab);
  const [batches, setBatches] = useState<EnrichedBatch[]>([]);
  const [fefoMap, setFefoMap] = useState<Record<string, string[]>>({});
  const [lowStockProducts, setLowStockProducts] = useState<EnrichedProduct[]>([]);
  const [allProducts, setAllProducts] = useState<EnrichedProduct[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [expiryPlan, setExpiryPlan] = useState<ExpiryPlanState>({
    items: [],
    totalCostAtRisk: 0,
    counts: { expired: 0, urgent_7d: 0, near_15d: 0 },
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Opening batch modal
  const [openingModalOpen, setOpeningModalOpen] = useState(false);
  const [newBatchProductId, setNewBatchProductId] = useState("");
  const [newBatchNo, setNewBatchNo] = useState("");
  const [newBatchExpiry, setNewBatchExpiry] = useState("");
  const [newBatchQty, setNewBatchQty] = useState(100);
  const [newBatchRate, setNewBatchRate] = useState(0);
  const [newBatchSupplierId, setNewBatchSupplierId] = useState("");
  const [savingBatch, setSavingBatch] = useState(false);

  // Stock adjustment modal
  const [adjustTarget, setAdjustTarget] = useState<EnrichedBatch | null>(null);
  const [adjustReasonType, setAdjustReasonType] = useState<
    "damage" | "breakage" | "theft" | "count_error"
  >("damage");
  const [adjustDelta, setAdjustDelta] = useState(-1);
  const [adjustMoveNonSellable, setAdjustMoveNonSellable] = useState(true);
  const [adjustReasonNote, setAdjustReasonNote] = useState("");
  const [adjusting, setAdjusting] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const canManage = can("inventory.manage_products");
  const canAdjustRole = user?.role === "owner" || user?.role === "pharmacist";

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [batchesRes, prodRes, planRes] = await Promise.all([
        apiFetch("/api/batches"),
        apiFetch("/api/products"),
        apiFetch("/api/inventory/expiry-plan"),
      ]);
      if (!batchesRes.ok || !prodRes.ok || !planRes.ok) {
        setError("Failed to load inventory data.");
        setLoading(false);
        return;
      }
      const batchesData = await batchesRes.json();
      const prodData = await prodRes.json();
      const planData = await planRes.json();

      setBatches(batchesData.batches || []);
      setFefoMap(batchesData.fefoBatchIdsByProduct || {});
      setSuppliers(batchesData.suppliers || []);
      const prods: EnrichedProduct[] = prodData.products || [];
      setAllProducts(prods);
      setLowStockProducts(prods.filter((p) => p.isLowStock));
      setExpiryPlan(planData);
    } catch {
      setError("Network error while loading inventory.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadInventory();
  }, [loadInventory]);

  function renderStatusLabel(batch: EnrichedBatch) {
    switch (batch.expiryStatus) {
      case "expired":
        return (
          <span className="inline-flex items-center gap-1 font-semibold text-red-700">
            <Lock className="h-3.5 w-3.5" />
            <span>{t.inventory.statusExpired}</span>
          </span>
        );
      case "urgent_7d":
        return (
          <span className="inline-flex items-center gap-1 font-semibold text-red-700">
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>
              {t.inventory.statusUrgent7d} ({batch.daysRemaining}d)
            </span>
          </span>
        );
      case "near_15d":
        return (
          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>
              {t.inventory.statusNear15d} ({batch.daysRemaining}d)
            </span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>
              {t.inventory.statusHealthy} ({batch.daysRemaining}d)
            </span>
          </span>
        );
    }
  }

  async function handleCreateOpeningBatch(e: React.FormEvent) {
    e.preventDefault();
    setSavingBatch(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch("/api/batches", {
        method: "POST",
        body: JSON.stringify({
          productId: newBatchProductId,
          batchNo: newBatchNo,
          expiryDate: newBatchExpiry,
          qtySmallestUnit: Number(newBatchQty),
          purchaseRate: Number(newBatchRate),
          supplierId: newBatchSupplierId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to add batch.");
        setSavingBatch(false);
        return;
      }
      setOpeningModalOpen(false);
      setNewBatchNo("");
      setNewBatchExpiry("");
      setNotice(`Added opening batch ${data.batch.batchNo}.`);
      await loadInventory();
    } catch {
      setError("Network error adding opening batch.");
    } finally {
      setSavingBatch(false);
    }
  }

  async function submitAdjustment(ownerPin?: string, overrideReason?: string) {
    if (!adjustTarget) return { ok: false, error: "No batch selected." };
    setAdjusting(true);
    setError(null);
    setNotice(null);

    const effectiveReason = overrideReason?.trim() || adjustReasonNote.trim();
    try {
      const res = await apiFetch("/api/inventory/adjust", {
        method: "POST",
        body: JSON.stringify({
          batchId: adjustTarget.id,
          reasonType: adjustReasonType,
          reasonNote: effectiveReason,
          deltaSellable: Number(adjustDelta),
          moveToNonSellable: adjustDelta < 0 ? adjustMoveNonSellable : false,
          ownerPin: ownerPin || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg =
          data.error === "INVALID_PIN"
            ? t.pinModal.invalidPin
            : data.error || "Failed to adjust stock.";
        setAdjusting(false);
        if (!ownerPin) setError(msg);
        return { ok: false, error: msg };
      }

      setAdjustTarget(null);
      setPinModalOpen(false);
      setAdjustReasonNote("");
      setAdjusting(false);
      setNotice(`Stock adjusted for batch ${adjustTarget.batchNo} (Audit ${data.auditLogId}).`);
      await loadInventory();
      return { ok: true };
    } catch {
      setAdjusting(false);
      return { ok: false, error: "Network error adjusting stock." };
    }
  }

  function handleAdjustmentFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustTarget) return;
    if (adjustReasonNote.trim().length < 3) {
      setError("Please enter an adjustment reason note (min 3 characters).");
      return;
    }
    if (user?.role === "pharmacist") {
      setPinModalOpen(true);
      return;
    }
    void submitAdjustment();
  }

  async function handleExpiryActionChange(batchId: string, action: ExpiryPlanAction) {
    setError(null);
    setNotice(null);
    const res = await apiFetch("/api/inventory/expiry-plan", {
      method: "PATCH",
      body: JSON.stringify({ batchId, action }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to update expiry plan action.");
      return;
    }
    setExpiryPlan(data.plan);
    setNotice(`Updated Expiry Plan action for batch ${data.batch.batchNo}.`);
  }

  async function handleExportExpiryExcel() {
    const res = await apiFetch("/api/inventory/expiry-plan?format=xlsx");
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pharmacy-expiry-plan.xlsx";
    a.click();
    URL.revokeObjectURL(url);
  }

  const displayedBatches =
    activeTab === "alerts"
      ? batches.filter((b) => b.expiryStatus !== "ok")
      : batches;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.inventory.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{t.inventory.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <button
              type="button"
              onClick={() => {
                setNewBatchProductId(allProducts[0]?.id || "");
                setNewBatchSupplierId(suppliers[0]?.id || "");
                setOpeningModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>{t.inventory.addOpeningBatch}</span>
            </button>
          )}
        </div>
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

      {/* Segmented Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1.5 w-fit">
        {(
          [
            { key: "all", label: `${t.inventory.tabAllBatches} (${batches.length})` },
            {
              key: "alerts",
              label: `${t.inventory.tabExpiryAlerts} (${expiryPlan.items.length})`,
            },
            {
              key: "low_stock",
              label: `${t.inventory.tabLowStock} (${lowStockProducts.length})`,
            },
            {
              key: "expiry_plan",
              label: t.inventory.tabExpiryPlan,
            },
          ] as Array<{ key: InventoryTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab.key
                ? "bg-teal-700 text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* All Batches & Expiry Alerts Table */}
      {(activeTab === "all" || activeTab === "alerts") && (
        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-200 font-semibold text-slate-500">
                  <th className="py-2.5 pe-3 text-start">Medicine & Batch</th>
                  <th className="py-2.5 px-3 text-start">Expiry & FEFO</th>
                  <th className="py-2.5 px-3 text-start">Alert Status</th>
                  <th className="py-2.5 px-3 text-end">Sellable Qty</th>
                  <th className="py-2.5 px-3 text-end">Non-Sellable</th>
                  <th className="py-2.5 px-3 text-start">Supplier</th>
                  <th className="py-2.5 ps-3 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Loading batches...
                    </td>
                  </tr>
                ) : displayedBatches.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No batches in this view.
                    </td>
                  </tr>
                ) : (
                  displayedBatches.map((b) => {
                    const fefoList = fefoMap[b.productId] || [];
                    const isNextFefo = fefoList[0] === b.id;
                    return (
                      <tr key={b.id} className="align-top hover:bg-slate-50">
                        <td className="py-3 pe-3">
                          <div className="font-semibold text-sm text-slate-900">
                            {b.productBrandName}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-600">
                            Batch: {b.batchNo} · {b.productGeneric} {b.productStrength}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] tabular-nums">
                          <div className="font-semibold text-slate-900">{b.expiryDate}</div>
                          {isNextFefo && (
                            <div className="mt-0.5 font-semibold text-teal-800">
                              #1 FEFO Priority
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">{renderStatusLabel(b)}</td>
                        <td className="py-3 px-3 text-end font-mono tabular-nums">
                          <div className="font-semibold text-slate-900">
                            {b.qtySmallestUnit}
                          </div>
                          <div className="text-[11px] text-slate-500">{b.packBreakdown}</div>
                        </td>
                        <td className="py-3 px-3 text-end font-mono text-slate-600 tabular-nums">
                          {b.nonSellableQty}
                        </td>
                        <td className="py-3 px-3 text-slate-700">{b.supplierName}</td>
                        <td className="py-3 ps-3 text-end whitespace-nowrap">
                          {canAdjustRole ? (
                            <button
                              type="button"
                              onClick={() => {
                                setAdjustTarget(b);
                                setAdjustDelta(-1);
                                setAdjustReasonType("damage");
                                setAdjustMoveNonSellable(true);
                                setAdjustReasonNote("");
                                setError(null);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-700 hover:text-teal-800"
                            >
                              <SlidersHorizontal className="h-3 w-3" />
                              <span>{t.inventory.adjustStock}</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">View Only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Low Stock Alerts Tab */}
      {activeTab === "low_stock" && (
        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-200 font-semibold text-slate-500">
                  <th className="py-2.5 pe-3 text-start">Medicine</th>
                  <th className="py-2.5 px-3 text-start">Category & Rack</th>
                  <th className="py-2.5 px-3 text-end">Sellable Stock</th>
                  <th className="py-2.5 px-3 text-end">Reorder Level</th>
                  <th className="py-2.5 ps-3 text-end">Suggested Reorder Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lowStockProducts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      All active SKUs are above their reorder threshold.
                    </td>
                  </tr>
                ) : (
                  lowStockProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-3 pe-3">
                        <div className="font-semibold text-sm text-slate-900">{p.brandName}</div>
                        <div className="text-slate-500">
                          {p.genericFormula} · {p.strength}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700">
                        {p.category} · {p.rackLocation || "—"}
                      </td>
                      <td className="py-3 px-3 text-end font-mono font-semibold text-amber-700 tabular-nums">
                        {p.sellableStock} ({p.packBreakdown})
                      </td>
                      <td className="py-3 px-3 text-end font-mono text-slate-700 tabular-nums">
                        {p.reorderLevel}
                      </td>
                      <td className="py-3 ps-3 text-end font-mono font-semibold text-teal-800 tabular-nums">
                        +{p.reorderQty} {p.baseUnit}s
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Expiry Plan Automation Tab */}
      {activeTab === "expiry_plan" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center gap-6 text-sm">
              <div>
                <div className="text-xs text-slate-500">{t.inventory.costAtRisk}</div>
                <div className="mt-0.5 font-mono text-lg font-bold text-red-700 tabular-nums">
                  {formatPKR(expiryPlan.totalCostAtRisk, { locale: language })}
                </div>
              </div>
              <div className="text-xs font-mono text-slate-600 tabular-nums">
                Expired: <strong className="text-red-700">{expiryPlan.counts.expired}</strong> ·
                7-Day: <strong className="text-red-700">{expiryPlan.counts.urgent_7d}</strong> ·
                15-Day: <strong className="text-amber-700">{expiryPlan.counts.near_15d}</strong>
              </div>
            </div>

            <div className="flex items-center gap-2 print:hidden">
              <button
                type="button"
                onClick={() => void handleExportExpiryExcel()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 text-teal-700" />
                <span>{t.inventory.exportXlsx}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{t.inventory.printPlan}</span>
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-6">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-xs">
                <thead>
                  <tr className="border-b border-slate-200 font-semibold text-slate-500">
                    <th className="py-2.5 pe-3 text-start">Medicine & Batch</th>
                    <th className="py-2.5 px-3 text-start">Expiry & Stage</th>
                    <th className="py-2.5 px-3 text-start">Supplier (Return Window)</th>
                    <th className="py-2.5 px-3 text-end">Sellable Qty</th>
                    <th className="py-2.5 px-3 text-end">Cost Value (PKR)</th>
                    <th className="py-2.5 ps-3 text-start">Action Plan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {expiryPlan.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        No batches currently within the 15-day / 7-day expiry alert window.
                      </td>
                    </tr>
                  ) : (
                    expiryPlan.items.map((item) => (
                      <tr key={item.id} className="align-top hover:bg-slate-50">
                        <td className="py-3 pe-3">
                          <div className="font-semibold text-sm text-slate-900">
                            {item.productBrandName}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            Batch {item.batchNo}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-mono text-[11px] font-semibold text-slate-900">
                            {item.expiryDate}
                          </div>
                          <div className="mt-0.5">{renderStatusLabel(item)}</div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-800">{item.supplierName}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            Window: {item.supplierExpiryReturnDays}d
                          </div>
                        </td>
                        <td className="py-3 px-3 text-end font-mono tabular-nums">
                          {item.qtySmallestUnit}
                        </td>
                        <td className="py-3 px-3 text-end font-mono font-semibold text-slate-900 tabular-nums">
                          {formatPKR(item.costValue)}
                        </td>
                        <td className="py-3 ps-3">
                          <select
                            disabled={!canManage}
                            value={item.effectiveAction}
                            onChange={(e) =>
                              void handleExpiryActionChange(
                                item.id,
                                e.target.value as ExpiryPlanAction
                              )
                            }
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 disabled:bg-slate-100"
                          >
                            <option value="return_to_supplier">
                              {t.inventory.actionReturnSupplier}
                            </option>
                            <option value="discount_sale">
                              {t.inventory.actionDiscountSale}
                            </option>
                            <option value="counter_front">
                              {t.inventory.actionCounterFront}
                            </option>
                          </select>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Opening Batch Modal */}
      {openingModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <h2 className="text-base font-semibold text-slate-900">
                {t.inventory.addOpeningBatch}
              </h2>
              <button
                type="button"
                onClick={() => setOpeningModalOpen(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateOpeningBatch} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Medicine</label>
                <select
                  required
                  value={newBatchProductId}
                  onChange={(e) => setNewBatchProductId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {allProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.brandName} ({p.strength})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Batch No.</label>
                  <input
                    type="text"
                    required
                    value={newBatchNo}
                    onChange={(e) => setNewBatchNo(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Expiry Date</label>
                  <input
                    type="date"
                    required
                    value={newBatchExpiry}
                    onChange={(e) => setNewBatchExpiry(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Qty (Smallest Unit)
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={newBatchQty}
                    onChange={(e) => setNewBatchQty(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Unit Cost (PKR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    required
                    value={newBatchRate}
                    onChange={(e) => setNewBatchRate(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Supplier</label>
                <select
                  value={newBatchSupplierId}
                  onChange={(e) => setNewBatchSupplierId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Unassigned</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpeningModalOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
                >
                  {t.users.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingBatch}
                  className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {savingBatch ? "Saving..." : "Save Batch"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {adjustTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {t.inventory.adjustModalTitle}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  {adjustTarget.productBrandName} · Batch {adjustTarget.batchNo} (Current:{" "}
                  {adjustTarget.qtySmallestUnit})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {user?.role === "pharmacist" && (
              <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                {t.inventory.pharmacistPinNotice}
              </div>
            )}

            <form onSubmit={handleAdjustmentFormSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Reason Type</label>
                <select
                  value={adjustReasonType}
                  onChange={(e) =>
                    setAdjustReasonType(
                      e.target.value as "damage" | "breakage" | "theft" | "count_error"
                    )
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="damage">Damage</option>
                  <option value="breakage">Breakage</option>
                  <option value="theft">Theft / Shrinkage</option>
                  <option value="count_error">Count Error</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Sellable Quantity Change (negative to deduct, positive to add)
                </label>
                <input
                  type="number"
                  required
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(Number(e.target.value))}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums"
                />
              </div>

              {adjustDelta < 0 && (
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={adjustMoveNonSellable}
                    onChange={(e) => setAdjustMoveNonSellable(e.target.checked)}
                    className="accent-teal-700"
                  />
                  <span>Move deducted units to Non-Sellable Quarantine</span>
                </label>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Detailed Note (Audit Log)
                </label>
                <textarea
                  rows={2}
                  required
                  value={adjustReasonNote}
                  onChange={(e) => setAdjustReasonNote(e.target.value)}
                  placeholder="e.g., 2 strips damaged during shelf restocking"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
                >
                  {t.users.cancel}
                </button>
                <button
                  type="submit"
                  disabled={adjusting || adjustDelta === 0}
                  className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {user?.role === "pharmacist"
                    ? "Verify Owner PIN & Adjust"
                    : adjusting
                    ? "Adjusting..."
                    : "Confirm Adjustment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <OwnerPinModal
        open={pinModalOpen}
        actionName={`STOCK_ADJUSTMENT (${adjustTarget?.productBrandName || ""} · ${adjustDelta})`}
        entityType="batch"
        entityId={adjustTarget?.id}
        onClose={() => setPinModalOpen(false)}
        onVerifyWithPin={(pin, reason) =>
          submitAdjustment(pin, `${adjustReasonNote.trim()} [${reason}]`)
        }
      />
    </div>
  );
}
