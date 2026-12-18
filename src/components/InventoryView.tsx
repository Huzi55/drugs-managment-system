"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Download,
  FileCheck2,
  Lock,
  PackageX,
  Plus,
  Printer,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import { OwnerPinModal } from "@/components/OwnerPinModal";
import type { ExpiryPlanAction, SupplierRecord } from "@/db/schema";
import type {
  EnrichedBatch,
  EnrichedExpiryClaim,
  EnrichedProduct,
  EnrichedStocktakeSession,
} from "@/db/store";
import { formatPKR } from "@/lib/currency";
import { formatMedicineLabel } from "@/lib/utils";

export type InventoryTab =
  | "all"
  | "alerts"
  | "low_stock"
  | "expiry_plan"
  | "stocktakes"
  | "expiry_claims"
  | "dead_stock";

interface ExpiryPlanState {
  items: EnrichedBatch[];
  totalCostAtRisk: number | null;
  counts: { expired: number; urgent_7d: number; near_15d: number };
}

interface ExpiryClaimsSummary {
  totalCount: number;
  pendingCreditCount: number;
  pendingCreditValue: number;
  creditReceivedCount: number;
  totalCreditReceived: number;
  rejectedCount: number;
}

interface DeadStockRow {
  productId: string;
  brandName: string;
  genericFormula: string;
  category: string;
  rackLocation: string;
  sellableStock: number;
  packBreakdown: string;
  lastSoldDate: string;
  daysIdle: number;
  neverSold: boolean;
  nearestBatchId: string | null;
  nearestExpiryDate: string;
  mrpValue: number;
  costValue: number | null;
}

interface DeadStockReportState {
  deadStockDays: number;
  isOwner: boolean;
  summary: {
    skusCount: number;
    neverSoldCount: number;
    totalUnits: number;
    totalMrpValue: number;
    totalCostValue: number | null;
  };
  rows: DeadStockRow[];
}

interface DraftStocktakeLine {
  batchId: string;
  productBrandName: string;
  productStrength: string;
  rackLocation: string;
  batchNo: string;
  expiryDate: string;
  baseUnit: string;
  systemQty: number;
  countedQty: number;
  unitCost: number;
  reason: string;
}

export function InventoryView({ initialTab = "all" }: { initialTab?: InventoryTab }) {
  const { user, settings, can, apiFetch, t, language } = useAppSession();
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

  // Stocktaking state (FR-2.7)
  const [stocktakes, setStocktakes] = useState<EnrichedStocktakeSession[]>([]);
  const [expandedStocktakeId, setExpandedStocktakeId] = useState<string | null>(null);
  const [stocktakeEditorOpen, setStocktakeEditorOpen] = useState(false);
  const [editingStocktakeId, setEditingStocktakeId] = useState<string | null>(null);
  const [editingStocktakeNo, setEditingStocktakeNo] = useState<string | null>(null);
  const [stocktakeLines, setStocktakeLines] = useState<DraftStocktakeLine[]>([]);
  const [stocktakeNotes, setStocktakeNotes] = useState("");
  const [stocktakeSearch, setStocktakeSearch] = useState("");
  const [stocktakeOnlyVariance, setStocktakeOnlyVariance] = useState(false);
  const [savingStocktake, setSavingStocktake] = useState(false);
  const [stocktakePinModalOpen, setStocktakePinModalOpen] = useState(false);
  const [pendingApproveSessionId, setPendingApproveSessionId] = useState<string | null>(null);

  // Expiry Return Claims state (FR-2.8)
  const [claims, setClaims] = useState<EnrichedExpiryClaim[]>([]);
  const [claimsSummary, setClaimsSummary] = useState<ExpiryClaimsSummary>({
    totalCount: 0,
    pendingCreditCount: 0,
    pendingCreditValue: 0,
    creditReceivedCount: 0,
    totalCreditReceived: 0,
    rejectedCount: 0,
  });
  const [claimStatusFilter, setClaimStatusFilter] = useState<string>("all");
  const [claimSupplierFilter, setClaimSupplierFilter] = useState<string>("all");
  const [createClaimOpen, setCreateClaimOpen] = useState(false);
  const [claimSupplierId, setClaimSupplierId] = useState("");
  const [claimBatchId, setClaimBatchId] = useState("");
  const [claimQtyReturned, setClaimQtyReturned] = useState(1);
  const [claimSentDate, setClaimSentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [claimCostValue, setClaimCostValue] = useState(0);
  const [claimDeductFrom, setClaimDeductFrom] = useState<"none" | "sellable" | "non_sellable">(
    "none"
  );
  const [claimNotes, setClaimNotes] = useState("");
  const [savingClaim, setSavingClaim] = useState(false);

  const [settleClaimTarget, setSettleClaimTarget] = useState<EnrichedExpiryClaim | null>(null);
  const [settleStatus, setSettleStatus] = useState<"credit_received" | "rejected">(
    "credit_received"
  );
  const [settleCreditNoteNo, setSettleCreditNoteNo] = useState("");
  const [settleCreditAmount, setSettleCreditAmount] = useState(0);
  const [settleNotes, setSettleNotes] = useState("");
  const [settlingClaim, setSettlingClaim] = useState(false);

  // Dead Stock state (FR-2.9)
  const [deadStockDays, setDeadStockDays] = useState<number>(settings?.deadStockDays || 60);
  const [deadStockReport, setDeadStockReport] = useState<DeadStockReportState | null>(null);
  const [deadStockLoading, setDeadStockLoading] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (settings?.deadStockDays) {
      setDeadStockDays(settings.deadStockDays);
    }
  }, [settings?.deadStockDays]);

  const canManage = can("inventory.manage_products");
  const canAdjustDirectly = can("inventory.adjust_stock");
  const canAdjustRole = canAdjustDirectly || canManage;
  const canClaimsView = canManage || can("purchases.manage");
  const isOwner = user?.role === "owner";

  const loadDeadStock = useCallback(
    async (daysValue: number) => {
      const safeDays = Math.min(365, Math.max(1, Math.floor(daysValue || 60)));
      setDeadStockLoading(true);
      try {
        const res = await apiFetch(`/api/reports?type=dead_stock&deadStockDays=${safeDays}`);
        if (res.ok) {
          const data = await res.json();
          setDeadStockReport(data);
        }
      } catch {
        // Handled cleanly in view state
      } finally {
        setDeadStockLoading(false);
      }
    },
    [apiFetch]
  );

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const requests: Array<Promise<Response>> = [
        apiFetch("/api/batches"),
        apiFetch("/api/products"),
        apiFetch("/api/inventory/expiry-plan"),
      ];
      if (canAdjustRole) {
        requests.push(apiFetch("/api/stocktakes"));
      }
      if (canClaimsView) {
        requests.push(apiFetch("/api/inventory/expiry-returns"));
      }

      const responses = await Promise.all(requests);
      const [batchesRes, prodRes, planRes] = responses;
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

      let nextIdx = 3;
      if (canAdjustRole) {
        const stkRes = responses[nextIdx++];
        if (stkRes && stkRes.ok) {
          const stkData = await stkRes.json();
          setStocktakes(stkData.sessions || []);
        }
      }
      if (canClaimsView) {
        const clRes = responses[nextIdx++];
        if (clRes && clRes.ok) {
          const clData = await clRes.json();
          setClaims(clData.claims || []);
          if (clData.summary) setClaimsSummary(clData.summary);
        }
      }
    } catch {
      setError("Network error while loading inventory.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, canAdjustRole, canClaimsView]);

  useEffect(() => {
    void loadInventory();
  }, [loadInventory]);

  useEffect(() => {
    void loadDeadStock(deadStockDays);
  }, [deadStockDays, loadDeadStock]);

  function openNewStocktakeEditor(existing?: EnrichedStocktakeSession) {
    const productMap = new Map(allProducts.map((p) => [p.id, p]));
    if (existing) {
      setEditingStocktakeId(existing.id);
      setEditingStocktakeNo(existing.sessionNo);
      setStocktakeNotes(existing.notes || "");
      const existingByBatch = new Map(existing.items.map((i) => [i.batchId, i]));
      const lines: DraftStocktakeLine[] = batches.map((b) => {
        const prod = productMap.get(b.productId);
        const match = existingByBatch.get(b.id);
        return {
          batchId: b.id,
          productBrandName: b.productBrandName,
          productStrength: b.productStrength,
          rackLocation: prod?.rackLocation || "—",
          batchNo: b.batchNo,
          expiryDate: b.expiryDate,
          baseUnit: prod?.baseUnit || "unit",
          systemQty: b.qtySmallestUnit,
          countedQty: match ? match.countedQty : b.qtySmallestUnit,
          unitCost: Number.isFinite(b.bonusAdjustedCost) ? b.bonusAdjustedCost : 0,
          reason: match?.reason || "",
        };
      });
      setStocktakeLines(lines);
    } else {
      setEditingStocktakeId(null);
      setEditingStocktakeNo(null);
      setStocktakeNotes("");
      const lines: DraftStocktakeLine[] = batches.map((b) => {
        const prod = productMap.get(b.productId);
        return {
          batchId: b.id,
          productBrandName: b.productBrandName,
          productStrength: b.productStrength,
          rackLocation: prod?.rackLocation || "—",
          batchNo: b.batchNo,
          expiryDate: b.expiryDate,
          baseUnit: prod?.baseUnit || "unit",
          systemQty: b.qtySmallestUnit,
          countedQty: b.qtySmallestUnit,
          unitCost: Number.isFinite(b.bonusAdjustedCost) ? b.bonusAdjustedCost : 0,
          reason: "",
        };
      });
      setStocktakeLines(lines);
    }
    setStocktakeSearch("");
    setStocktakeOnlyVariance(false);
    setStocktakeEditorOpen(true);
    setError(null);
  }

  async function saveStocktakeDraft(status: "draft" | "pending_approval") {
    setSavingStocktake(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch("/api/stocktakes", {
        method: "POST",
        body: JSON.stringify({
          action: "save",
          stocktakeId: editingStocktakeId,
          status,
          notes: stocktakeNotes || null,
          items: stocktakeLines.map((l) => ({
            batchId: l.batchId,
            countedQty: Math.max(0, Math.trunc(l.countedQty)),
            reason: l.reason || null,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save stocktake session.");
        setSavingStocktake(false);
        return;
      }
      setStocktakeEditorOpen(false);
      setNotice(
        `Stocktake ${data.session.sessionNo} saved (${status.replace("_", " ")}).`
      );
      await loadInventory();
    } catch {
      setError("Network error while saving stocktake.");
    } finally {
      setSavingStocktake(false);
    }
  }

  async function approveStocktakeAction(opts: {
    stocktakeId?: string | null;
    fromEditor?: boolean;
    ownerPin?: string;
    overrideReason?: string;
  }): Promise<{ ok: boolean; error?: string }> {
    setSavingStocktake(true);
    setError(null);
    setNotice(null);
    try {
      const payload: Record<string, unknown> = {
        action: "approve",
        stocktakeId: opts.stocktakeId || undefined,
        ownerPin: opts.ownerPin || undefined,
        overrideReason: opts.overrideReason || undefined,
      };
      if (opts.fromEditor) {
        payload.notes = opts.overrideReason || stocktakeNotes || null;
        payload.items = stocktakeLines.map((l) => ({
          batchId: l.batchId,
          countedQty: Math.max(0, Math.trunc(l.countedQty)),
          reason: l.reason || null,
        }));
      }

      const res = await apiFetch("/api/stocktakes", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg =
          data.error === "Invalid Owner PIN." ? t.pinModal.invalidPin : data.error || "Approval failed.";
        if (!opts.ownerPin) setError(msg);
        setSavingStocktake(false);
        return { ok: false, error: msg };
      }

      setStocktakeEditorOpen(false);
      setStocktakePinModalOpen(false);
      setPendingApproveSessionId(null);
      setNotice(
        `Stocktake ${data.session.sessionNo} approved — ${data.adjustments.length} batch variance adjustment(s) posted.`
      );
      await loadInventory();
      await loadDeadStock(deadStockDays);
      return { ok: true };
    } catch {
      const msg = "Network error approving stocktake.";
      if (!opts.ownerPin) setError(msg);
      return { ok: false, error: msg };
    } finally {
      setSavingStocktake(false);
    }
  }

  function requestApproveStocktake(opts: { stocktakeId?: string | null; fromEditor: boolean }) {
    if (isOwner) {
      void approveStocktakeAction({
        stocktakeId: opts.stocktakeId,
        fromEditor: opts.fromEditor,
      });
      return;
    }
    setPendingApproveSessionId(opts.fromEditor ? "EDITOR" : opts.stocktakeId || null);
    setStocktakePinModalOpen(true);
  }

  function openCreateClaimModal() {
    const firstNear = expiryPlan.items[0] || batches[0];
    const supId = firstNear?.supplierId || suppliers[0]?.id || "";
    setClaimSupplierId(supId);
    setClaimBatchId(firstNear?.id || "");
    const qty = firstNear ? Math.max(1, Math.min(10, firstNear.qtySmallestUnit || 1)) : 1;
    setClaimQtyReturned(qty);
    setClaimSentDate(new Date().toISOString().slice(0, 10));
    setClaimCostValue(
      firstNear && Number.isFinite(firstNear.bonusAdjustedCost)
        ? Math.round(qty * firstNear.bonusAdjustedCost * 100) / 100
        : 0
    );
    setClaimDeductFrom("none");
    setClaimNotes("");
    setCreateClaimOpen(true);
    setError(null);
  }

  async function handleCreateClaim(e: React.FormEvent) {
    e.preventDefault();
    setSavingClaim(true);
    setError(null);
    setNotice(null);
    try {
      const canViewCost = can("reports.profit_cost");
      const res = await apiFetch("/api/inventory/expiry-returns", {
        method: "POST",
        body: JSON.stringify({
          supplierId: claimSupplierId,
          batchId: claimBatchId,
          qtyReturned: Number(claimQtyReturned),
          sentDate: claimSentDate,
          ...(canViewCost ? { costValue: Number(claimCostValue) } : {}),
          deductFrom: claimDeductFrom,
          notes: claimNotes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to log expiry return claim.");
        setSavingClaim(false);
        return;
      }
      setCreateClaimOpen(false);
      setNotice(`Logged expiry return claim for batch ${data.claim.batchNo}.`);
      await loadInventory();
    } catch {
      setError("Network error creating expiry claim.");
    } finally {
      setSavingClaim(false);
    }
  }

  async function handleSettleClaim(e: React.FormEvent) {
    e.preventDefault();
    if (!settleClaimTarget) return;
    setSettlingClaim(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch("/api/inventory/expiry-returns", {
        method: "PATCH",
        body: JSON.stringify({
          id: settleClaimTarget.id,
          status: settleStatus,
          creditNoteNo: settleCreditNoteNo || null,
          creditAmountReceived:
            settleStatus === "credit_received" ? Number(settleCreditAmount) : 0,
          notes: settleNotes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update claim status.");
        setSettlingClaim(false);
        return;
      }
      setSettleClaimTarget(null);
      setNotice(
        data.ledgerPosted
          ? `Claim ${data.claim.batchNo} settled (${formatPKR(data.claim.creditAmountReceived, {
              locale: language,
            })}) and credited to Supplier Ledger.`
          : `Claim ${data.claim.batchNo} marked ${data.claim.status.replace("_", " ")}.`
      );
      await loadInventory();
    } catch {
      setError("Network error updating expiry claim.");
    } finally {
      setSettlingClaim(false);
    }
  }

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
              {settings?.followupExpiryAlertDays ?? 30}d {t.inventory.statusUrgent7d} (
              {batch.daysRemaining}d)
            </span>
          </span>
        );
      case "near_15d":
        return (
          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>
              {settings?.primaryExpiryAlertDays ?? 90}d {t.inventory.statusNear15d} (
              {batch.daysRemaining}d)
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
    if (!canAdjustDirectly) {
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
            { key: "all", label: `${t.inventory.tabAllBatches} (${batches.length})`, visible: true },
            {
              key: "alerts",
              label: `${t.inventory.tabExpiryAlerts} (${expiryPlan.items.length})`,
              visible: true,
            },
            {
              key: "low_stock",
              label: `${t.inventory.tabLowStock} (${lowStockProducts.length})`,
              visible: true,
            },
            {
              key: "expiry_plan",
              label: t.inventory.tabExpiryPlan,
              visible: true,
            },
            {
              key: "stocktakes",
              label: `${t.inventory.tabStocktakes} (${stocktakes.length})`,
              visible: canAdjustRole,
            },
            {
              key: "expiry_claims",
              label: `${t.inventory.tabExpiryClaims} (${claimsSummary.pendingCreditCount})`,
              visible: canClaimsView,
            },
            {
              key: "dead_stock",
              label: `${t.inventory.tabDeadStock}${
                deadStockReport ? ` (${deadStockReport.summary.skusCount})` : ""
              }`,
              visible: true,
            },
          ] as Array<{ key: InventoryTab; label: string; visible: boolean }>
        )
          .filter((tab) => tab.visible)
          .map((tab) => (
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
                  {expiryPlan.totalCostAtRisk !== null && Number.isFinite(expiryPlan.totalCostAtRisk)
                    ? formatPKR(expiryPlan.totalCostAtRisk, { locale: language })
                    : "Restricted"}
                </div>
              </div>
              <div className="text-xs font-mono text-slate-600 tabular-nums">
                Expired: <strong className="text-red-700">{expiryPlan.counts.expired}</strong> ·{" "}
                {settings?.followupExpiryAlertDays ?? 30}-Day:{" "}
                <strong className="text-red-700">{expiryPlan.counts.urgent_7d}</strong> ·{" "}
                {settings?.primaryExpiryAlertDays ?? 90}-Day:{" "}
                <strong className="text-amber-700">{expiryPlan.counts.near_15d}</strong>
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
                        No batches currently within the {settings?.primaryExpiryAlertDays ?? 90}-day /{" "}
                        {settings?.followupExpiryAlertDays ?? 30}-day expiry alert window.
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
                          {Number.isFinite(item.costValue) ? formatPKR(item.costValue) : "Restricted"}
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

      {/* Physical Stocktaking Tab (FR-2.7) */}
      {activeTab === "stocktakes" && canAdjustRole && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Physical Stocktaking &amp; Variance Approval (FR-2.7)
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Count shelf batches against system quantities. Approved variances update batch stock, audit logs, and DRAP Controlled Register entries automatically.
                {!isOwner && " Pharmacist approvals require Owner PIN verification."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => openNewStocktakeEditor()}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
            >
              <ClipboardCheck className="h-4 w-4" />
              <span>New Stocktake Session</span>
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white">
            {stocktakes.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No physical stocktake sessions recorded yet. Start a new count above.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-start text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3 text-start">Session &amp; Date</th>
                      <th className="px-4 py-3 text-start">Status</th>
                      <th className="px-4 py-3 text-start">Counted By</th>
                      <th className="px-4 py-3 text-end">Batches / Discrepancies</th>
                      <th className="px-4 py-3 text-end">Net Variance</th>
                      {isOwner && <th className="px-4 py-3 text-end">Cost Impact</th>}
                      <th className="px-4 py-3 text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stocktakes.map((st) => {
                      const expanded = expandedStocktakeId === st.id;
                      return (
                        <React.Fragment key={st.id}>
                          <tr className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <div className="font-mono font-bold text-slate-900">
                                {st.sessionNo}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500">
                                {st.createdAt.slice(0, 16).replace("T", " ")}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded px-2 py-0.5 font-mono text-[11px] font-semibold uppercase ${
                                  st.status === "approved"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : st.status === "pending_approval"
                                    ? "bg-amber-50 text-amber-800"
                                    : "bg-slate-100 text-slate-700"
                                }`}
                              >
                                {st.status.replace("_", " ")}
                              </span>
                              {st.overrideByName && (
                                <div className="mt-0.5 text-[11px] text-slate-500">
                                  PIN: {st.overrideByName}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-slate-700">
                              <div>{st.createdByName}</div>
                              {st.approvedByName && (
                                <div className="text-[11px] text-slate-500">
                                  Approved: {st.approvedByName}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-end font-mono tabular-nums">
                              {st.itemsCount} /{" "}
                              <span
                                className={
                                  st.varianceLinesCount > 0
                                    ? "font-semibold text-amber-700"
                                    : "text-slate-500"
                                }
                              >
                                {st.varianceLinesCount} var
                              </span>
                            </td>
                            <td
                              className={`px-4 py-3 text-end font-mono font-semibold tabular-nums ${
                                st.netVarianceUnits === 0
                                  ? "text-slate-500"
                                  : st.netVarianceUnits > 0
                                  ? "text-emerald-700"
                                  : "text-red-700"
                              }`}
                            >
                              {st.netVarianceUnits > 0 ? `+${st.netVarianceUnits}` : st.netVarianceUnits}
                            </td>
                            {isOwner && (
                              <td
                                className={`px-4 py-3 text-end font-mono font-semibold tabular-nums ${
                                  (st.totalCostImpact ?? 0) < 0
                                    ? "text-red-700"
                                    : (st.totalCostImpact ?? 0) > 0
                                    ? "text-emerald-700"
                                    : "text-slate-500"
                                }`}
                              >
                                {st.totalCostImpact !== null
                                  ? formatPKR(st.totalCostImpact, { locale: language })
                                  : "—"}
                              </td>
                            )}
                            <td className="px-4 py-3 text-end whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {st.status !== "approved" && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openNewStocktakeEditor(st)}
                                      className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                                    >
                                      Edit Count
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        requestApproveStocktake({
                                          stocktakeId: st.id,
                                          fromEditor: false,
                                        })
                                      }
                                      className="rounded bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
                                    >
                                      {isOwner ? "Approve" : "PIN & Approve"}
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedStocktakeId(expanded ? null : st.id)
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                                >
                                  <span>Details</span>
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
                              <td colSpan={isOwner ? 7 : 6} className="px-6 py-4">
                                {st.notes && (
                                  <div className="mb-3 text-xs text-slate-700">
                                    <strong>Notes:</strong> {st.notes}
                                  </div>
                                )}
                                <table className="w-full border-collapse text-xs">
                                  <thead>
                                    <tr className="border-b border-slate-200 text-slate-500">
                                      <th className="py-1.5 text-start">Medicine &amp; Batch</th>
                                      <th className="py-1.5 text-end">System</th>
                                      <th className="py-1.5 text-end">Counted</th>
                                      <th className="py-1.5 text-end">Variance</th>
                                      {isOwner && <th className="py-1.5 text-end">Cost Impact</th>}
                                      <th className="py-1.5 ps-3 text-start">Reason</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-200">
                                    {st.items.map((item) => (
                                      <tr key={item.id}>
                                        <td className="py-1.5">
                                          <span className="font-medium text-slate-900">
                                            {formatMedicineLabel(
                                              item.productBrandName,
                                              item.productStrength
                                            )}
                                          </span>{" "}
                                          <span className="font-mono text-[11px] text-slate-500">
                                            · {item.batchNo}
                                          </span>
                                        </td>
                                        <td className="py-1.5 text-end font-mono tabular-nums">
                                          {item.systemQty}
                                        </td>
                                        <td className="py-1.5 text-end font-mono font-semibold tabular-nums">
                                          {item.countedQty}
                                        </td>
                                        <td
                                          className={`py-1.5 text-end font-mono font-bold tabular-nums ${
                                            item.varianceQty === 0
                                              ? "text-slate-400"
                                              : item.varianceQty > 0
                                              ? "text-emerald-700"
                                              : "text-red-700"
                                          }`}
                                        >
                                          {item.varianceQty > 0
                                            ? `+${item.varianceQty}`
                                            : item.varianceQty}
                                        </td>
                                        {isOwner && (
                                          <td className="py-1.5 text-end font-mono tabular-nums">
                                            {item.costImpact !== null
                                              ? formatPKR(item.costImpact, { locale: language })
                                              : "—"}
                                          </td>
                                        )}
                                        <td className="py-1.5 ps-3 text-slate-600">
                                          {item.reason || "—"}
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
      )}

      {/* Expiry Return Claims Tracking Tab (FR-2.8) */}
      {activeTab === "expiry_claims" && canClaimsView && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Pending Claims</div>
              <div className="mt-1 font-mono text-lg font-bold text-amber-700 tabular-nums">
                {claimsSummary.pendingCreditCount}
              </div>
              <div className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums">
                {formatPKR(claimsSummary.pendingCreditValue, { locale: language })}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Credit Notes Settled</div>
              <div className="mt-1 font-mono text-lg font-bold text-emerald-700 tabular-nums">
                {claimsSummary.creditReceivedCount}
              </div>
              <div className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums">
                {formatPKR(claimsSummary.totalCreditReceived, { locale: language })}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Rejected Claims</div>
              <div className="mt-1 font-mono text-lg font-bold text-red-700 tabular-nums">
                {claimsSummary.rejectedCount}
              </div>
            </div>
            <div className="flex items-center justify-end rounded-lg border border-slate-200 bg-white p-4">
              {canAdjustRole ? (
                <button
                  type="button"
                  onClick={openCreateClaimModal}
                  className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
                >
                  <FileCheck2 className="h-4 w-4" />
                  <span>Log Return Claim</span>
                </button>
              ) : (
                <span className="text-xs text-slate-400">Read-only view</span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-4">
            <select
              value={claimStatusFilter}
              onChange={(e) => setClaimStatusFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
            >
              <option value="all">All Claim Statuses</option>
              <option value="pending_credit">Pending Credit</option>
              <option value="credit_received">Credit Received</option>
              <option value="rejected">Rejected</option>
            </select>
            <select
              value={claimSupplierFilter}
              onChange={(e) => setClaimSupplierFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
            >
              <option value="all">All Suppliers</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="px-4 py-3 text-start">Sent Date</th>
                    <th className="px-4 py-3 text-start">Supplier</th>
                    <th className="px-4 py-3 text-start">Medicine &amp; Batch</th>
                    <th className="px-4 py-3 text-end">Qty Returned</th>
                    <th className="px-4 py-3 text-end">Claim Value</th>
                    <th className="px-4 py-3 text-start">Status &amp; Credit Note</th>
                    <th className="px-4 py-3 text-end">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {claims
                    .filter((c) => {
                      if (claimStatusFilter !== "all" && c.status !== claimStatusFilter)
                        return false;
                      if (claimSupplierFilter !== "all" && c.supplierId !== claimSupplierFilter)
                        return false;
                      return true;
                    })
                    .map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono text-slate-700 tabular-nums">
                          {c.sentDate}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {c.supplierName}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">
                            {formatMedicineLabel(c.productBrandName, c.productStrength)}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            Batch {c.batchNo} · Exp {c.expiryDate}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-end font-mono font-semibold tabular-nums">
                          {c.qtyReturned} {c.baseUnit}
                        </td>
                        <td className="px-4 py-3 text-end font-mono tabular-nums">
                          <div>{formatPKR(c.costValue, { locale: language })}</div>
                          {c.status === "credit_received" && (
                            <div className="text-[11px] font-bold text-emerald-700">
                              Recd: {formatPKR(c.creditAmountReceived, { locale: language })}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded px-2 py-0.5 font-mono text-[11px] font-semibold uppercase ${
                              c.status === "credit_received"
                                ? "bg-emerald-50 text-emerald-700"
                                : c.status === "rejected"
                                ? "bg-red-50 text-red-700"
                                : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {c.status.replace("_", " ")}
                          </span>
                          {c.creditNoteNo && (
                            <div className="mt-0.5 font-mono text-[11px] text-slate-600">
                              CN: {c.creditNoteNo}
                            </div>
                          )}
                          {c.purchaseReturnId && (
                            <div
                              className={`mt-0.5 font-mono text-[10px] ${
                                c.ledgerCredited ? "text-teal-700" : "text-amber-700"
                              }`}
                            >
                              Linked Return: {c.purchaseReturnId}{" "}
                              {c.ledgerCredited
                                ? "(Ledger Credited)"
                                : "(Pending Credit — Ledger Not Credited)"}
                            </div>
                          )}
                          {!c.purchaseReturnId && c.ledgerCredited && (
                            <div className="mt-0.5 font-mono text-[10px] text-emerald-700">
                              Supplier Ledger Credited
                            </div>
                          )}
                          {c.notes && (
                            <div className="mt-0.5 text-[11px] text-slate-500">{c.notes}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-end whitespace-nowrap">
                          {c.status === "pending_credit" && canAdjustRole ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSettleClaimTarget(c);
                                setSettleStatus("credit_received");
                                setSettleCreditNoteNo("");
                                setSettleCreditAmount(c.costValue);
                                setSettleNotes(c.notes || "");
                              }}
                              className="rounded border border-teal-700 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                            >
                              Settle / Update
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              {c.status === "pending_credit" ? "Pending" : "Closed"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  {claims.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        No supplier expiry return claims recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Dead Stock Report Tab (FR-2.9) */}
      {activeTab === "dead_stock" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-700">
                No Sale In Last:
              </span>
              {[30, 60, 90].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDeadStockDays(d)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    deadStockDays === d
                      ? "bg-teal-700 text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {d} Days
                </button>
              ))}
              <div className="flex items-center gap-1.5 ms-2">
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={deadStockDays}
                  onChange={(e) => setDeadStockDays(Number(e.target.value) || 60)}
                  className="w-20 rounded-md border border-slate-300 px-2.5 py-1 font-mono text-xs tabular-nums"
                />
                <span className="text-xs text-slate-500">days</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void loadDeadStock(deadStockDays)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          <div
            className={`grid grid-cols-2 gap-3 ${isOwner ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}
          >
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Idle SKUs ({deadStockDays}d+)</div>
              <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums">
                {deadStockReport?.summary.skusCount ?? 0}
              </div>
              <div className="text-[11px] text-slate-500">
                {deadStockReport?.summary.neverSoldCount ?? 0} never sold
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Total Idle Units</div>
              <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums">
                {deadStockReport?.summary.totalUnits ?? 0}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Tied-up MRP Value</div>
              <div className="mt-1 font-mono text-lg font-bold text-amber-700 tabular-nums">
                {formatPKR(deadStockReport?.summary.totalMrpValue ?? 0, { locale: language })}
              </div>
            </div>
            {isOwner && (
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <div className="text-xs text-slate-500">Tied-up Cost Value (Owner)</div>
                <div className="mt-1 font-mono text-lg font-bold text-red-700 tabular-nums">
                  {deadStockReport?.summary.totalCostValue !== null &&
                  deadStockReport?.summary.totalCostValue !== undefined
                    ? formatPKR(deadStockReport.summary.totalCostValue, { locale: language })
                    : "—"}
                </div>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="px-4 py-3 text-start">Medicine &amp; Generic</th>
                    <th className="px-4 py-3 text-start">Rack</th>
                    <th className="px-4 py-3 text-start">Sellable Stock</th>
                    <th className="px-4 py-3 text-start">Last Sold</th>
                    <th className="px-4 py-3 text-end">Days Idle</th>
                    <th className="px-4 py-3 text-start">Nearest Expiry</th>
                    <th className="px-4 py-3 text-end">MRP Value</th>
                    {isOwner && <th className="px-4 py-3 text-end">Cost Value</th>}
                    <th className="px-4 py-3 text-end">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {deadStockLoading ? (
                    <tr>
                      <td colSpan={isOwner ? 9 : 8} className="py-8 text-center text-slate-500">
                        Calculating idle stock...
                      </td>
                    </tr>
                  ) : !deadStockReport || deadStockReport.rows.length === 0 ? (
                    <tr>
                      <td colSpan={isOwner ? 9 : 8} className="py-8 text-center text-slate-500">
                        <PackageX className="mx-auto mb-1.5 h-5 w-5 text-slate-400" />
                        No dead stock items exceeding {deadStockDays} idle days.
                      </td>
                    </tr>
                  ) : (
                    deadStockReport.rows.map((row) => (
                      <tr key={row.productId} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{row.brandName}</div>
                          <div className="text-[11px] text-slate-500">{row.genericFormula}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700">{row.rackLocation}</td>
                        <td className="px-4 py-3 font-mono text-slate-800">{row.packBreakdown}</td>
                        <td className="px-4 py-3 font-mono">
                          {row.neverSold ? (
                            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                              Never Sold
                            </span>
                          ) : (
                            row.lastSoldDate
                          )}
                        </td>
                        <td className="px-4 py-3 text-end font-mono font-bold text-red-700 tabular-nums">
                          {row.daysIdle}d
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700">
                          {row.nearestExpiryDate}
                        </td>
                        <td className="px-4 py-3 text-end font-mono font-semibold tabular-nums">
                          {formatPKR(row.mrpValue, { locale: language })}
                        </td>
                        {isOwner && (
                          <td className="px-4 py-3 text-end font-mono tabular-nums text-slate-700">
                            {row.costValue !== null
                              ? formatPKR(row.costValue, { locale: language })
                              : "—"}
                          </td>
                        )}
                        <td className="px-4 py-3 text-end whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab("expiry_plan");
                              setNotice(
                                `Reviewing Expiry & Clearance actions for ${row.brandName} (nearest expiry ${row.nearestExpiryDate}).`
                              );
                            }}
                            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-teal-700 hover:text-teal-800"
                          >
                            Send to Expiry Plan
                          </button>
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

            {!canAdjustDirectly && (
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
                  {!canAdjustDirectly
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

      {/* Stocktake Editor Modal (FR-2.7) */}
      {stocktakeEditorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {editingStocktakeNo
                    ? `Edit Stocktake ${editingStocktakeNo}`
                    : "New Physical Stocktake Session"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Enter physical unit counts per batch. Negative counts are blocked (Rule 1).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStocktakeEditorOpen(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-3">
              <input
                type="text"
                value={stocktakeSearch}
                onChange={(e) => setStocktakeSearch(e.target.value)}
                placeholder="Filter by medicine, batch, or rack..."
                className="w-64 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={stocktakeOnlyVariance}
                  onChange={(e) => setStocktakeOnlyVariance(e.target.checked)}
                  className="accent-teal-700"
                />
                <span>Show Variance Lines Only</span>
              </label>
              <div className="font-mono text-xs text-slate-600">
                Variance Lines:{" "}
                <strong className="text-amber-700">
                  {stocktakeLines.filter((l) => l.countedQty !== l.systemQty).length}
                </strong>
                {isOwner && (
                  <>
                    {" · Net Cost Impact: "}
                    <strong className="text-slate-900">
                      {formatPKR(
                        stocktakeLines.reduce(
                          (sum, l) => sum + (l.countedQty - l.systemQty) * l.unitCost,
                          0
                        ),
                        { locale: language }
                      )}
                    </strong>
                  </>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4">
              <table className="w-full border-collapse text-start text-xs">
                <thead>
                  <tr className="border-b border-slate-200 font-semibold text-slate-500">
                    <th className="py-2 pe-3 text-start">Medicine &amp; Batch</th>
                    <th className="py-2 px-3 text-start">Rack</th>
                    <th className="py-2 px-3 text-end">System Qty</th>
                    <th className="py-2 px-3 text-end">Physical Count</th>
                    <th className="py-2 px-3 text-end">Variance</th>
                    <th className="py-2 ps-3 text-start">Variance Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stocktakeLines
                    .filter((line) => {
                      const variance = line.countedQty - line.systemQty;
                      if (stocktakeOnlyVariance && variance === 0) return false;
                      if (!stocktakeSearch.trim()) return true;
                      const q = stocktakeSearch.trim().toLowerCase();
                      return (
                        line.productBrandName.toLowerCase().includes(q) ||
                        line.batchNo.toLowerCase().includes(q) ||
                        line.rackLocation.toLowerCase().includes(q)
                      );
                    })
                    .map((line) => {
                      const variance = line.countedQty - line.systemQty;
                      return (
                        <tr key={line.batchId} className="hover:bg-slate-50">
                          <td className="py-2 pe-3">
                            <div className="font-semibold text-slate-900">
                              {formatMedicineLabel(line.productBrandName, line.productStrength)}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {line.batchNo} · Exp {line.expiryDate}
                            </div>
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-600">
                            {line.rackLocation}
                          </td>
                          <td className="py-2 px-3 text-end font-mono tabular-nums">
                            {line.systemQty} {line.baseUnit}
                          </td>
                          <td className="py-2 px-3 text-end">
                            <input
                              type="number"
                              min={0}
                              value={line.countedQty}
                              onChange={(e) => {
                                const val = Math.max(0, Math.trunc(Number(e.target.value) || 0));
                                setStocktakeLines((prev) =>
                                  prev.map((row) =>
                                    row.batchId === line.batchId
                                      ? { ...row, countedQty: val }
                                      : row
                                  )
                                );
                              }}
                              className="w-24 rounded border border-slate-300 px-2 py-1 text-end font-mono text-xs tabular-nums"
                            />
                          </td>
                          <td
                            className={`py-2 px-3 text-end font-mono font-bold tabular-nums ${
                              variance === 0
                                ? "text-slate-400"
                                : variance > 0
                                ? "text-emerald-700"
                                : "text-red-700"
                            }`}
                          >
                            {variance > 0 ? `+${variance}` : variance}
                          </td>
                          <td className="py-2 ps-3">
                            <input
                              type="text"
                              value={line.reason}
                              onChange={(e) =>
                                setStocktakeLines((prev) =>
                                  prev.map((row) =>
                                    row.batchId === line.batchId
                                      ? { ...row, reason: e.target.value }
                                      : row
                                  )
                                )
                              }
                              placeholder={variance !== 0 ? "Optional reason..." : ""}
                              className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                            />
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            <div className="border-t border-slate-200 bg-slate-50 px-6 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  value={stocktakeNotes}
                  onChange={(e) => setStocktakeNotes(e.target.value)}
                  placeholder="Session notes (e.g., Monthly Rack A-D recount)..."
                  className="min-w-[260px] flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={savingStocktake}
                    onClick={() => void saveStocktakeDraft("draft")}
                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={savingStocktake}
                    onClick={() => void saveStocktakeDraft("pending_approval")}
                    className="rounded-md border border-amber-400 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                  >
                    Submit for Approval
                  </button>
                  <button
                    type="button"
                    disabled={savingStocktake}
                    onClick={() =>
                      requestApproveStocktake({
                        stocktakeId: editingStocktakeId,
                        fromEditor: true,
                      })
                    }
                    className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    {isOwner ? "Approve & Post Stock" : "Verify Owner PIN & Post"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Log Expiry Return Claim Modal (FR-2.8) */}
      {createClaimOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <h2 className="text-base font-bold text-slate-900">
                Log Expiry Return Claim (FR-2.8)
              </h2>
              <button
                type="button"
                onClick={() => setCreateClaimOpen(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateClaim} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Supplier *</label>
                <select
                  required
                  value={claimSupplierId}
                  onChange={(e) => setClaimSupplierId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.expiryReturnDays}d return window)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Batch *</label>
                <select
                  required
                  value={claimBatchId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setClaimBatchId(id);
                    const b = batches.find((x) => x.id === id);
                    if (b) {
                      if (b.supplierId) setClaimSupplierId(b.supplierId);
                      setClaimCostValue(
                        Number.isFinite(b.bonusAdjustedCost)
                          ? Math.round(claimQtyReturned * b.bonusAdjustedCost * 100) / 100
                          : 0
                      );
                    }
                  }}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.productBrandName} · {b.batchNo} · Exp {b.expiryDate} (Sellable:{" "}
                      {b.qtySmallestUnit}, Quarantined: {b.nonSellableQty})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Qty Returned *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={claimQtyReturned}
                    onChange={(e) => {
                      const q = Number(e.target.value);
                      setClaimQtyReturned(q);
                      const b = batches.find((x) => x.id === claimBatchId);
                      if (b) {
                        setClaimCostValue(
                          Number.isFinite(b.bonusAdjustedCost)
                            ? Math.round(q * b.bonusAdjustedCost * 100) / 100
                            : 0
                        );
                      }
                    }}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Claim Value (PKR) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="0.01"
                    value={claimCostValue}
                    onChange={(e) => setClaimCostValue(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Sent Date *</label>
                  <input
                    type="date"
                    required
                    value={claimSentDate}
                    onChange={(e) => setClaimSentDate(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Stock Deduction Option
                </label>
                <select
                  value={claimDeductFrom}
                  onChange={(e) =>
                    setClaimDeductFrom(
                      e.target.value as "none" | "sellable" | "non_sellable"
                    )
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="none">Tracking Only (Already deducted / off-shelf)</option>
                  <option value="sellable">Deduct from Sellable Batch Stock</option>
                  <option value="non_sellable">Deduct from Non-Sellable Quarantine</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Notes</label>
                <input
                  type="text"
                  value={claimNotes}
                  onChange={(e) => setClaimNotes(e.target.value)}
                  placeholder="e.g., Handed over to distributor salesman with return slip"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateClaimOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
                >
                  {t.users.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingClaim}
                  className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {savingClaim ? "Saving..." : "Log Return Claim"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Settle / Update Expiry Return Claim Modal (FR-2.8) */}
      {settleClaimTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Settle Expiry Claim</h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  {settleClaimTarget.productBrandName} · Batch {settleClaimTarget.batchNo} (
                  {settleClaimTarget.supplierName})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettleClaimTarget(null)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSettleClaim} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Outcome *</label>
                <select
                  value={settleStatus}
                  onChange={(e) =>
                    setSettleStatus(e.target.value as "credit_received" | "rejected")
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="credit_received">
                    Credit Note Received (Auto-credit Supplier Ledger)
                  </option>
                  <option value="rejected">Claim Rejected by Supplier</option>
                </select>
              </div>

              {settleStatus === "credit_received" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Credit Note No.
                    </label>
                    <input
                      type="text"
                      value={settleCreditNoteNo}
                      onChange={(e) => setSettleCreditNoteNo(e.target.value)}
                      placeholder="e.g., CN-4421"
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Credit Amount (PKR) *
                    </label>
                    <input
                      type="number"
                      required
                      min={0.01}
                      step="0.01"
                      value={settleCreditAmount}
                      onChange={(e) => setSettleCreditAmount(Number(e.target.value))}
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700">Notes</label>
                <input
                  type="text"
                  value={settleNotes}
                  onChange={(e) => setSettleNotes(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSettleClaimTarget(null)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
                >
                  {t.users.cancel}
                </button>
                <button
                  type="submit"
                  disabled={settlingClaim}
                  className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {settlingClaim ? "Updating..." : "Confirm Settlement"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner PIN Modal for Pharmacist Stocktake Approval */}
      <OwnerPinModal
        open={stocktakePinModalOpen}
        actionName="STOCKTAKE_APPROVED"
        entityType="stocktake"
        entityId={
          pendingApproveSessionId === "EDITOR"
            ? editingStocktakeNo || "NEW_STOCKTAKE"
            : pendingApproveSessionId || "STOCKTAKE"
        }
        onClose={() => {
          setStocktakePinModalOpen(false);
          setPendingApproveSessionId(null);
        }}
        onVerifyWithPin={(pin, reason) =>
          approveStocktakeAction({
            stocktakeId:
              pendingApproveSessionId === "EDITOR"
                ? editingStocktakeId
                : pendingApproveSessionId,
            fromEditor: pendingApproveSessionId === "EDITOR",
            ownerPin: pin,
            overrideReason: reason,
          })
        }
      />
    </div>
  );
}
