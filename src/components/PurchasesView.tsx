"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Copy,
  FilePlus2,
  Lock,
  MessageCircle,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import { OwnerPinModal } from "@/components/OwnerPinModal";
import { formatMedicineLabel } from "@/lib/utils";
import type {
  EnrichedBatch,
  EnrichedProduct,
  EnrichedPurchase,
  EnrichedPurchaseOrder,
  EnrichedPurchaseReturn,
  EnrichedSupplier,
  SmartReorderSupplierGroup,
} from "@/db/store";
import { formatPKR } from "@/lib/currency";
import {
  calculateBonusAdjustedLine,
  calculateDueDate,
  type PurchaseUnitLevel,
} from "@/lib/purchases";

export type PurchasesTab =
  | "new_grn"
  | "smart_reorder"
  | "purchase_orders"
  | "history"
  | "returns";

interface SmartReorderResponse {
  meta: {
    periodDays: 30 | 60;
    targetDays: number;
    salesHistorySpanDays: number;
    hasSufficientHistory: boolean;
    totalSuggestedSkus: number;
  };
  supplierGroups: SmartReorderSupplierGroup[];
}

interface DraftManualPoLine {
  key: string;
  productId: string;
  orderedQtyPacks: number;
  unitLevel: PurchaseUnitLevel;
  estimatedRate: number;
}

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
  const { user, settings, can, apiFetch, t, language } = useAppSession();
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
  const [activePoId, setActivePoId] = useState<string | null>(null);
  const [activePoNo, setActivePoNo] = useState<string | null>(null);

  // Smart Reorder & Purchase Orders state (FR-3.9, FR-3.10)
  const [reorderData, setReorderData] = useState<SmartReorderResponse | null>(null);
  const [reorderQtyDrafts, setReorderQtyDrafts] = useState<Record<string, number>>({});
  const [creatingPoSupplierId, setCreatingPoSupplierId] = useState<string | null>(null);
  const [purchaseOrders, setPurchaseOrders] = useState<EnrichedPurchaseOrder[]>([]);
  const [poStatusFilter, setPoStatusFilter] = useState<string>("all");
  const [poSupplierFilter, setPoSupplierFilter] = useState<string>("all");
  const [expandedPoId, setExpandedPoId] = useState<string | null>(null);
  const [printPoTarget, setPrintPoTarget] = useState<EnrichedPurchaseOrder | null>(null);
  const [whatsappPoTarget, setWhatsappPoTarget] = useState<EnrichedPurchaseOrder | null>(null);
  const [copiedWa, setCopiedWa] = useState(false);

  // Manual PO Modal state
  const [manualPoModalOpen, setManualPoModalOpen] = useState(false);
  const [manualPoSupplierId, setManualPoSupplierId] = useState("");
  const [manualPoStatus, setManualPoStatus] = useState<"draft" | "sent">("draft");
  const [manualPoNotes, setManualPoNotes] = useState("");
  const [manualPoLines, setManualPoLines] = useState<DraftManualPoLine[]>([]);
  const [savingManualPo, setSavingManualPo] = useState(false);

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
      const [supRes, prodRes, batchRes, purRes, reoRes, poRes] = await Promise.all([
        apiFetch("/api/suppliers"),
        apiFetch("/api/products"),
        apiFetch("/api/batches"),
        apiFetch("/api/purchases"),
        apiFetch("/api/reorder/suggestions"),
        apiFetch("/api/purchase-orders"),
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

      if (reoRes.ok) {
        const reoJson: SmartReorderResponse = await reoRes.json();
        setReorderData(reoJson);
        const drafts: Record<string, number> = {};
        for (const grp of reoJson.supplierGroups || []) {
          for (const item of grp.items) {
            drafts[`${grp.supplierId}:${item.productId}`] = item.suggestedBoxes;
          }
        }
        setReorderQtyDrafts(drafts);
      }

      if (poRes.ok) {
        const poJson = await poRes.json();
        setPurchaseOrders(poJson.orders || []);
      }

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
          purchaseOrderId: activePoId || undefined,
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
      const poMsg = activePoNo ? ` · Linked PO ${activePoNo} marked Received` : "";

      setNotice(
        `Posted ${data.purchase.grnNo} (${formatPKR(data.purchase.netTotal, { locale: language })})${mrpMsg}${cdrMsg}${poMsg}.`
      );
      setInvoiceNo("");
      setSalesTax(0);
      setAdvanceTax(0);
      setActivePoId(null);
      setActivePoNo(null);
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
      setRetCreditAmount(
        Number.isFinite(candidateBatch.bonusAdjustedCost)
          ? Math.round(candidateBatch.bonusAdjustedCost * 100) / 100
          : 0
      );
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
          ...(can("reports.profit_cost") || Number(retCreditAmount) > 0
            ? { creditAmount: Number(retCreditAmount) }
            : {}),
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

  async function handleCreatePoFromGroup(
    group: SmartReorderSupplierGroup,
    status: "draft" | "sent"
  ) {
    setCreatingPoSupplierId(group.supplierId);
    setError(null);
    setNotice(null);
    try {
      const payloadItems = group.items
        .map((item) => {
          const key = `${group.supplierId}:${item.productId}`;
          const packs = Math.max(0, Math.trunc(reorderQtyDrafts[key] ?? item.suggestedBoxes));
          return {
            productId: item.productId,
            orderedQtyPacks: packs,
            unitLevel: "box" as const,
            estimatedRate: item.estimatedBoxRate,
            avgDailySaleSnapshot: item.avgDailySale,
          };
        })
        .filter((i) => i.orderedQtyPacks > 0);

      if (payloadItems.length === 0) {
        setError("Specify at least 1 box quantity to create a Purchase Order.");
        setCreatingPoSupplierId(null);
        return;
      }

      const res = await apiFetch("/api/purchase-orders", {
        method: "POST",
        body: JSON.stringify({
          supplierId: group.supplierId,
          status,
          generatedFromSmartReorder: true,
          notes: `Smart Reorder (${reorderData?.meta.periodDays || 30}d lookback, ${
            reorderData?.meta.targetDays || 15
          }d cover)`,
          items: payloadItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create Purchase Order.");
        setCreatingPoSupplierId(null);
        return;
      }
      setNotice(
        `Created Purchase Order ${data.order.poNo} (${status.toUpperCase()}) for ${group.supplierName}.`
      );
      setActiveTab("purchase_orders");
      await loadData();
    } catch {
      setError("Network error creating Purchase Order.");
    } finally {
      setCreatingPoSupplierId(null);
    }
  }

  function openManualPoModal() {
    const supId = suppliers[0]?.id || "";
    const firstProd = products[0];
    setManualPoSupplierId(supId);
    setManualPoStatus("draft");
    setManualPoNotes("");
    setManualPoLines([
      {
        key: `${Date.now()}`,
        productId: firstProd?.id || "",
        orderedQtyPacks: 2,
        unitLevel: "box",
        estimatedRate: firstProd ? Math.round(firstProd.mrp * 0.85 * 100) / 100 : 0,
      },
    ]);
    setManualPoModalOpen(true);
    setError(null);
  }

  async function handleSaveManualPo(e: React.FormEvent) {
    e.preventDefault();
    setSavingManualPo(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch("/api/purchase-orders", {
        method: "POST",
        body: JSON.stringify({
          supplierId: manualPoSupplierId,
          status: manualPoStatus,
          generatedFromSmartReorder: false,
          notes: manualPoNotes || null,
          items: manualPoLines.map((l) => ({
            productId: l.productId,
            orderedQtyPacks: Number(l.orderedQtyPacks),
            unitLevel: l.unitLevel,
            estimatedRate: Number(l.estimatedRate),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save Purchase Order.");
        setSavingManualPo(false);
        return;
      }
      setManualPoModalOpen(false);
      setNotice(`Created manual Purchase Order ${data.order.poNo}.`);
      setActiveTab("purchase_orders");
      await loadData();
    } catch {
      setError("Network error saving Purchase Order.");
    } finally {
      setSavingManualPo(false);
    }
  }

  async function handlePoStatusUpdate(poId: string, status: "draft" | "sent" | "cancelled") {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch("/api/purchase-orders", {
        method: "PATCH",
        body: JSON.stringify({ id: poId, status }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update PO status.");
        return;
      }
      setNotice(`Purchase Order ${data.order.poNo} marked ${status.toUpperCase()}.`);
      await loadData();
    } catch {
      setError("Network error updating PO status.");
    }
  }

  function startReceivePoAsGrn(po: EnrichedPurchaseOrder) {
    const today = new Date().toISOString().slice(0, 10);
    setActivePoId(po.id);
    setActivePoNo(po.poNo);
    handleSupplierOrDateChange(po.supplierId, today);
    const mapped: DraftGrnLine[] = po.items.map((item, idx) => ({
      key: `po-${po.id}-${idx}-${Date.now()}`,
      productId: item.productId,
      batchNo: "",
      expiryDate: defaultFutureDate(365),
      unitLevel: item.unitLevel,
      paidQty: item.orderedQtyPacks,
      bonusQty: 0,
      rate: item.estimatedRate,
      tradeDiscountPct: 0,
      mrp: item.mrp,
      syncMasterMrp: false,
    }));
    setLines(mapped.length > 0 ? mapped : [createEmptyLine(products)]);
    setActiveTab("new_grn");
    setNotice(
      `Pre-filled GRN from ${po.poNo}. Enter batch numbers and expiry dates before posting.`
    );
  }

  function buildWhatsappPoMessage(po: EnrichedPurchaseOrder): string {
    const shop = settings?.shopName || "MedCore Pharmacy";
    const linesText = po.items
      .map(
        (it, idx) =>
          `${idx + 1}. ${formatMedicineLabel(it.productBrandName, it.productStrength)} — ${it.orderedQtyPacks} ${it.unitLevel}(s) @ PKR ${it.estimatedRate.toFixed(2)}`
      )
      .join("\n");
    return [
      `Assalam-o-Alaikum ${po.supplierName},`,
      `Purchase Order: *${po.poNo}*`,
      `From: ${shop}${settings?.phone ? ` (${settings.phone})` : ""}`,
      `Date: ${po.createdAt.slice(0, 10)}`,
      "",
      linesText,
      "",
      `Est. Order Total: PKR ${po.expectedTotal.toLocaleString("en-PK")}`,
      po.notes ? `Notes: ${po.notes}` : "",
      "Please confirm availability and dispatch. JazakAllah!",
    ]
      .filter(Boolean)
      .join("\n");
  }

  function formatWhatsAppPhone(phone: string): string {
    const digits = phone.replace(/[^\d]/g, "");
    if (!digits) return "";
    if (digits.startsWith("03") && digits.length === 11) {
      return `92${digits.slice(1)}`;
    }
    if (digits.startsWith("92")) return digits;
    return digits;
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

  const filteredPurchaseOrders = purchaseOrders.filter((po) => {
    if (poStatusFilter !== "all" && po.status !== poStatusFilter) return false;
    if (poSupplierFilter !== "all" && po.supplierId !== poSupplierFilter) return false;
    return true;
  });

  const selectedReturnBatch = batches.find((b) => b.id === retBatchId);

  return (
    <>
    <div className={printPoTarget ? "no-print space-y-6" : "space-y-6"}>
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
          onClick={() => setActiveTab("smart_reorder")}
          className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === "smart_reorder"
              ? "border-teal-700 text-teal-800"
              : "border-transparent text-slate-600 hover:text-slate-900"
          }`}
        >
          {t.purchases.tabSmartReorder} ({reorderData?.meta.totalSuggestedSkus ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("purchase_orders")}
          className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === "purchase_orders"
              ? "border-teal-700 text-teal-800"
              : "border-transparent text-slate-600 hover:text-slate-900"
          }`}
        >
          {t.purchases.tabPurchaseOrders} ({purchaseOrders.length})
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
          {activePoNo && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-teal-300 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">
              <div className="flex items-center gap-2 font-semibold">
                <Truck className="h-4 w-4 text-teal-700" />
                <span>
                  Receiving Purchase Order <span className="font-mono">{activePoNo}</span> — posting
                  this GRN will automatically mark {activePoNo} as Received.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActivePoId(null);
                  setActivePoNo(null);
                }}
                className="rounded border border-teal-300 bg-white px-2.5 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-100"
              >
                Unlink PO
              </button>
            </div>
          )}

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
      ) : activeTab === "smart_reorder" ? (
        /* Smart Reorder Tab (FR-3.10) */
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-5">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="h-4 w-4 text-teal-700" />
                <h2 className="text-sm font-bold text-slate-900">
                  Smart Reorder Suggestions (FR-3.10)
                </h2>
                <span
                  className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                    reorderData?.meta.hasSufficientHistory
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-800"
                  }`}
                >
                  {reorderData?.meta.hasSufficientHistory
                    ? "Sales Velocity Mode"
                    : "Reorder Level Fallback (< 30d history)"}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Lookback: <strong>{reorderData?.meta.periodDays ?? 30}d</strong> · Target Stock
                Cover: <strong>{reorderData?.meta.targetDays ?? 15}d</strong> · Sales History
                Span: <strong>{reorderData?.meta.salesHistorySpanDays ?? 0}d</strong> · Subtracts
                sellable stock &amp; open PO quantities.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Recalculate</span>
            </button>
          </div>

          {!reorderData || reorderData.supplierGroups.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              All active medicines currently meet target stock levels (after counting open POs).
            </div>
          ) : (
            reorderData.supplierGroups.map((group) => {
              const groupDraftTotal = group.items.reduce((sum, item) => {
                const boxes =
                  reorderQtyDrafts[`${group.supplierId}:${item.productId}`] ??
                  item.suggestedBoxes;
                return sum + Math.max(0, boxes) * item.estimatedBoxRate;
              }, 0);
              const busy = creatingPoSupplierId === group.supplierId;

              return (
                <div
                  key={group.supplierId}
                  className="rounded-lg border border-slate-200 bg-white"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900">
                          {group.supplierName}
                        </h3>
                        <span className="font-mono text-xs text-slate-500">
                          {group.supplierPhone} · {group.creditDays}d credit
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-600">
                        {group.itemsCount} SKU(s) · Est. Order:{" "}
                        <strong className="font-mono text-slate-900">
                          {formatPKR(groupDraftTotal, { locale: language })}
                        </strong>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleCreatePoFromGroup(group, "draft")}
                        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                      >
                        Create Draft PO
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleCreatePoFromGroup(group, "sent")}
                        className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                      >
                        {busy ? "Creating..." : "Create & Mark Sent PO"}
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-start text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="px-4 py-2.5 text-start">Medicine &amp; Rack</th>
                          <th className="px-3 py-2.5 text-end">Sellable Stock</th>
                          <th className="px-3 py-2.5 text-end">Pending PO</th>
                          <th className="px-3 py-2.5 text-end">Avg Daily Sale</th>
                          <th className="px-3 py-2.5 text-start">Basis</th>
                          <th className="px-3 py-2.5 text-end">Order Boxes</th>
                          <th className="px-3 py-2.5 text-end">Est. Box Rate</th>
                          <th className="px-4 py-2.5 text-end">Est. Line Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {group.items.map((item) => {
                          const draftKey = `${group.supplierId}:${item.productId}`;
                          const boxes = reorderQtyDrafts[draftKey] ?? item.suggestedBoxes;
                          const lineTotal = Math.max(0, boxes) * item.estimatedBoxRate;
                          return (
                            <tr key={item.productId} className="hover:bg-slate-50">
                              <td className="px-4 py-2.5">
                                <div className="font-semibold text-slate-900">
                                  {formatMedicineLabel(item.brandName, item.strength)}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {item.genericFormula} · Rack {item.rackLocation || "—"} ·{" "}
                                  {item.boxSize} {item.baseUnit}/box
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-end font-mono font-semibold text-amber-700 tabular-nums">
                                {item.currentSellableStock}
                              </td>
                              <td className="px-3 py-2.5 text-end font-mono text-slate-600 tabular-nums">
                                {item.pendingPoQty}
                              </td>
                              <td className="px-3 py-2.5 text-end font-mono tabular-nums">
                                {item.avgDailySale.toFixed(2)}/d
                              </td>
                              <td className="px-3 py-2.5">
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                    item.calculationSource === "Sales Velocity"
                                      ? "bg-emerald-50 text-emerald-700"
                                      : "bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  {item.calculationSource}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-end">
                                <input
                                  type="number"
                                  min={0}
                                  value={boxes}
                                  onChange={(e) => {
                                    const val = Math.max(0, Math.trunc(Number(e.target.value) || 0));
                                    setReorderQtyDrafts((prev) => ({
                                      ...prev,
                                      [draftKey]: val,
                                    }));
                                  }}
                                  className="w-20 rounded border border-slate-300 px-2 py-1 text-end font-mono text-xs tabular-nums"
                                />
                              </td>
                              <td className="px-3 py-2.5 text-end font-mono tabular-nums">
                                {formatPKR(item.estimatedBoxRate, { locale: language })}
                              </td>
                              <td className="px-4 py-2.5 text-end font-mono font-bold text-slate-900 tabular-nums">
                                {formatPKR(lineTotal, { locale: language })}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : activeTab === "purchase_orders" ? (
        /* Purchase Orders Tab (FR-3.9) */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={poStatusFilter}
                onChange={(e) => setPoStatusFilter(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
              >
                <option value="all">All PO Statuses</option>
                <option value="draft">Draft</option>
                <option value="sent">Sent</option>
                <option value="received">Received</option>
                <option value="cancelled">Cancelled</option>
              </select>

              <select
                value={poSupplierFilter}
                onChange={(e) => setPoSupplierFilter(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
              >
                <option value="all">All Suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={openManualPoModal}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
            >
              <ClipboardList className="h-4 w-4" />
              <span>New Manual PO</span>
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white">
            {filteredPurchaseOrders.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No Purchase Orders match your filters. Create one manually or from Smart Reorder.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-start text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3 text-start">PO No. &amp; Date</th>
                      <th className="px-4 py-3 text-start">Supplier</th>
                      <th className="px-4 py-3 text-start">Source</th>
                      <th className="px-4 py-3 text-end">Est. Total</th>
                      <th className="px-4 py-3 text-start">Status</th>
                      <th className="px-4 py-3 text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPurchaseOrders.map((po) => {
                      const expanded = expandedPoId === po.id;
                      return (
                        <React.Fragment key={po.id}>
                          <tr className="hover:bg-slate-50">
                            <td className="px-4 py-3 font-mono">
                              <div className="font-bold text-slate-900">{po.poNo}</div>
                              <div className="text-[11px] text-slate-500">
                                {po.createdAt.slice(0, 10)}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-medium text-slate-900">{po.supplierName}</div>
                              <div className="text-[11px] text-slate-500">
                                {po.items.length} line(s) · By {po.createdByName}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                                {po.generatedFromSmartReorder ? "Smart Reorder" : "Manual"}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-end font-mono font-bold tabular-nums">
                              {formatPKR(po.expectedTotal, { locale: language })}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded px-2 py-0.5 font-mono text-[11px] font-semibold uppercase ${
                                  po.status === "received"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : po.status === "sent"
                                    ? "bg-teal-50 text-teal-800"
                                    : po.status === "cancelled"
                                    ? "bg-red-50 text-red-700"
                                    : "bg-amber-50 text-amber-800"
                                }`}
                              >
                                {po.status}
                              </span>
                              {po.receivedGrnNo && (
                                <div className="mt-0.5 font-mono text-[11px] text-emerald-700">
                                  GRN: {po.receivedGrnNo}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-end whitespace-nowrap">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                {po.status === "draft" && (
                                  <button
                                    type="button"
                                    onClick={() => void handlePoStatusUpdate(po.id, "sent")}
                                    className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                                  >
                                    Mark Sent
                                  </button>
                                )}
                                {(po.status === "draft" || po.status === "sent") && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => startReceivePoAsGrn(po)}
                                      className="rounded bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
                                    >
                                      Receive as GRN
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handlePoStatusUpdate(po.id, "cancelled")}
                                      className="rounded border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setPrintPoTarget(po)}
                                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                                >
                                  <Printer className="h-3 w-3" />
                                  <span>Print</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCopiedWa(false);
                                    setWhatsappPoTarget(po);
                                  }}
                                  className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                                >
                                  <MessageCircle className="h-3 w-3" />
                                  <span>WhatsApp</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setExpandedPoId(expanded ? null : po.id)}
                                  aria-label={`Toggle order lines (${po.items.length})`}
                                  title="View order lines"
                                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                                >
                                  <span>{po.items.length}</span>
                                  {expanded ? (
                                    <ChevronUp className="h-3 w-3" />
                                  ) : (
                                    <ChevronDown className="h-3 w-3" />
                                  )}
                                </button>
                              </div>
                            </td>
                          </tr>
                          {expanded && (
                            <tr className="bg-slate-50">
                              <td colSpan={6} className="px-6 py-4">
                                {po.notes && (
                                  <div className="mb-2 text-xs text-slate-600">
                                    <strong>Notes:</strong> {po.notes}
                                  </div>
                                )}
                                <table className="w-full border-collapse text-xs">
                                  <thead>
                                    <tr className="border-b border-slate-200 text-slate-500">
                                      <th className="py-1.5 text-start">Medicine</th>
                                      <th className="py-1.5 text-end">Ordered Qty</th>
                                      <th className="py-1.5 text-end">Avg Daily Sale</th>
                                      <th className="py-1.5 text-end">Est. Rate</th>
                                      <th className="py-1.5 text-end">Line Total</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-200">
                                    {po.items.map((item) => (
                                      <tr key={item.id}>
                                        <td className="py-1.5 font-medium text-slate-900">
                                          {formatMedicineLabel(
                                            item.productBrandName,
                                            item.productStrength
                                          )}{" "}
                                          <span className="text-[11px] text-slate-500">
                                            ({item.productGeneric})
                                          </span>
                                        </td>
                                        <td className="py-1.5 text-end font-mono tabular-nums">
                                          {item.orderedQtyPacks} {item.unitLevel}
                                        </td>
                                        <td className="py-1.5 text-end font-mono text-slate-500 tabular-nums">
                                          {item.avgDailySaleSnapshot.toFixed(2)}/d
                                        </td>
                                        <td className="py-1.5 text-end font-mono tabular-nums">
                                          {formatPKR(item.estimatedRate, { locale: language })}
                                        </td>
                                        <td className="py-1.5 text-end font-mono font-semibold tabular-nums">
                                          {formatPKR(item.lineTotal, { locale: language })}
                                        </td>
                                      </tr>
                                    ))}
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
                                            {Number.isFinite(item.bonusAdjustedCost)
                                              ? `PKR ${item.bonusAdjustedCost.toFixed(4)}`
                                              : "Restricted"}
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
                      setRetCreditAmount(
                        Number.isFinite(b.bonusAdjustedCost)
                          ? Math.round(retQty * b.bonusAdjustedCost * 100) / 100
                          : 0
                      );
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
                          Number.isFinite(selectedReturnBatch.bonusAdjustedCost)
                            ? Math.round(q * selectedReturnBatch.bonusAdjustedCost * 100) / 100
                            : 0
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

      {/* New Manual Purchase Order Modal (FR-3.9) */}
      {manualPoModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-bold text-slate-900">Create Manual Purchase Order</h2>
              <button
                type="button"
                onClick={() => setManualPoModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveManualPo} className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Supplier *</label>
                  <select
                    required
                    value={manualPoSupplierId}
                    onChange={(e) => setManualPoSupplierId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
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
                    Initial Status
                  </label>
                  <select
                    value={manualPoStatus}
                    onChange={(e) => setManualPoStatus(e.target.value as "draft" | "sent")}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="draft">Draft</option>
                    <option value="sent">Mark Sent Immediately</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Order Items</span>
                  <button
                    type="button"
                    onClick={() => {
                      const first = products[0];
                      setManualPoLines((prev) => [
                        ...prev,
                        {
                          key: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                          productId: first?.id || "",
                          orderedQtyPacks: 1,
                          unitLevel: "box",
                          estimatedRate: first
                            ? Math.round(first.mrp * 0.85 * 100) / 100
                            : 0,
                        },
                      ]);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Item</span>
                  </button>
                </div>

                {manualPoLines.map((line) => (
                  <div
                    key={line.key}
                    className="grid grid-cols-1 gap-2 rounded-md border border-slate-200 p-3 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-5">
                      <select
                        required
                        value={line.productId}
                        onChange={(e) => {
                          const pid = e.target.value;
                          const prod = products.find((p) => p.id === pid);
                          setManualPoLines((prev) =>
                            prev.map((row) =>
                              row.key === line.key
                                ? {
                                    ...row,
                                    productId: pid,
                                    estimatedRate: prod
                                      ? Math.round(prod.mrp * 0.85 * 100) / 100
                                      : row.estimatedRate,
                                  }
                                : row
                            )
                          );
                        }}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.brandName} {p.strength}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <select
                        value={line.unitLevel}
                        onChange={(e) =>
                          setManualPoLines((prev) =>
                            prev.map((row) =>
                              row.key === line.key
                                ? { ...row, unitLevel: e.target.value as PurchaseUnitLevel }
                                : row
                            )
                          )
                        }
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                      >
                        <option value="box">Box</option>
                        <option value="strip">Strip</option>
                        <option value="tablet">Unit</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        min={1}
                        required
                        value={line.orderedQtyPacks}
                        onChange={(e) =>
                          setManualPoLines((prev) =>
                            prev.map((row) =>
                              row.key === line.key
                                ? { ...row, orderedQtyPacks: Number(e.target.value) }
                                : row
                            )
                          )
                        }
                        className="w-full rounded border border-slate-300 px-2 py-1.5 font-mono text-xs tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        required
                        value={line.estimatedRate}
                        onChange={(e) =>
                          setManualPoLines((prev) =>
                            prev.map((row) =>
                              row.key === line.key
                                ? { ...row, estimatedRate: Number(e.target.value) }
                                : row
                            )
                          )
                        }
                        className="w-full rounded border border-slate-300 px-2 py-1.5 font-mono text-xs tabular-nums"
                      />
                    </div>
                    <div className="flex items-center justify-end sm:col-span-1">
                      {manualPoLines.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setManualPoLines((prev) => prev.filter((r) => r.key !== line.key))
                          }
                          className="text-red-700 hover:text-red-800"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Notes</label>
                <input
                  type="text"
                  value={manualPoNotes}
                  onChange={(e) => setManualPoNotes(e.target.value)}
                  placeholder="Optional delivery instructions..."
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-4">
                <div className="font-mono text-xs font-bold text-slate-900">
                  Est. Total:{" "}
                  {formatPKR(
                    manualPoLines.reduce(
                      (s, l) => s + l.orderedQtyPacks * l.estimatedRate,
                      0
                    ),
                    { locale: language }
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setManualPoModalOpen(false)}
                    className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
                  >
                    {t.users.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={savingManualPo}
                    className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    {savingManualPo ? "Creating..." : "Create Purchase Order"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* WhatsApp PO Message Preview Modal (uses wa.me anchor, no window.open) */}
      {whatsappPoTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Share {whatsappPoTarget.poNo} on WhatsApp
                </h2>
                <p className="text-xs text-slate-500">
                  To: {whatsappPoTarget.supplierName} ({whatsappPoTarget.supplierPhone || "No phone"})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWhatsappPoTarget(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <pre className="mt-4 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-3 font-sans text-xs text-slate-800">
              {buildWhatsappPoMessage(whatsappPoTarget)}
            </pre>

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const msg = buildWhatsappPoMessage(whatsappPoTarget);
                  if (navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(msg);
                    setCopiedWa(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {copiedWa ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedWa ? "Copied" : "Copy Message"}</span>
              </button>
              <a
                href={`https://wa.me/${formatWhatsAppPhone(
                  whatsappPoTarget.supplierPhone
                )}?text=${encodeURIComponent(buildWhatsappPoMessage(whatsappPoTarget))}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>Open in WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>

    {/* Printable A4 Purchase Order Modal (FR-3.9) */}
    {printPoTarget && (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:static print:inset-auto print:block print:bg-white print:p-0"
        role="dialog"
        aria-modal="true"
      >
        <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-8 print:max-h-none print:border-0 print:p-0">
          <div className="no-print mb-6 flex items-center justify-between border-b border-slate-200 pb-3">
            <span className="text-sm font-bold text-slate-900">
              Purchase Order Print Preview — {printPoTarget.poNo}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print / Save PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintPoTarget(null)}
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>

          <div className="space-y-6 text-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-300 pb-4">
              <div>
                <h1 className="text-lg font-bold">{settings?.shopName || "Pharmacy"}</h1>
                <p className="text-xs text-slate-600">{settings?.address}</p>
                <p className="text-xs text-slate-600">
                  Phone: {settings?.phone} · DSL: {settings?.drugSaleLicenseNo}
                </p>
              </div>
              <div className="text-end">
                <div className="text-base font-bold uppercase tracking-wide text-teal-800">
                  Purchase Order
                </div>
                <div className="font-mono text-sm font-bold">{printPoTarget.poNo}</div>
                <div className="font-mono text-xs text-slate-600">
                  Date: {printPoTarget.createdAt.slice(0, 10)} · Status:{" "}
                  {printPoTarget.status.toUpperCase()}
                </div>
              </div>
            </div>

            <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="font-semibold text-slate-700">To Supplier / Distributor:</div>
              <div className="mt-1 text-sm font-bold">{printPoTarget.supplierName}</div>
              <div className="font-mono text-slate-600">
                Phone: {printPoTarget.supplierPhone || "—"} · Terms:{" "}
                {printPoTarget.supplierCreditDays} days credit
              </div>
            </div>

            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b-2 border-slate-300 text-slate-700">
                  <th className="py-2 pe-2 text-start">#</th>
                  <th className="py-2 px-2 text-start">Medicine &amp; Generic</th>
                  <th className="py-2 px-2 text-end">Qty Ordered</th>
                  <th className="py-2 px-2 text-end">Est. Unit Rate</th>
                  <th className="py-2 ps-2 text-end">Est. Amount (PKR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {printPoTarget.items.map((item, idx) => (
                  <tr key={item.id}>
                    <td className="py-2 pe-2 font-mono">{idx + 1}</td>
                    <td className="py-2 px-2">
                      <div className="font-semibold">
                        {formatMedicineLabel(item.productBrandName, item.productStrength)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {item.productGeneric} ({item.boxSize} {item.baseUnit}/box)
                      </div>
                    </td>
                    <td className="py-2 px-2 text-end font-mono font-semibold tabular-nums">
                      {item.orderedQtyPacks} {item.unitLevel}
                    </td>
                    <td className="py-2 px-2 text-end font-mono tabular-nums">
                      {formatPKR(item.estimatedRate, { locale: language })}
                    </td>
                    <td className="py-2 ps-2 text-end font-mono font-semibold tabular-nums">
                      {formatPKR(item.lineTotal, { locale: language })}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 font-bold">
                  <td colSpan={4} className="py-3 text-end">
                    Estimated Order Total:
                  </td>
                  <td className="py-3 ps-2 text-end font-mono text-sm tabular-nums">
                    {formatPKR(printPoTarget.expectedTotal, { locale: language })}
                  </td>
                </tr>
              </tfoot>
            </table>

            {printPoTarget.notes && (
              <div className="rounded border border-slate-200 p-3 text-xs text-slate-700">
                <strong>Notes:</strong> {printPoTarget.notes}
              </div>
            )}

            <div className="flex justify-between pt-8 text-xs text-slate-600">
              <div>Prepared By: {printPoTarget.createdByName}</div>
              <div>Authorized Signature: ______________________</div>
            </div>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
