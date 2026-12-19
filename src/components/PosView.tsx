"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  Banknote,
  FileImage,
  FolderClock,
  KeyRound,
  Lock,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import { OwnerPinModal } from "@/components/OwnerPinModal";
import type { PosQuickReorderPayload } from "@/components/CustomersView";
import type { EnrichedCustomerSummary, EnrichedHeldBill } from "@/db/store";
import {
  ThermalReceiptModal,
  type EnrichedSaleClient,
} from "@/components/ThermalReceipt";
import { formatPKR } from "@/lib/currency";
import { computeFbrGst, isSafePrescriptionImageUrl } from "@/lib/p2-helpers";
import { formatMedicineLabel } from "@/lib/utils";
import {
  computeEffectiveDiscountPct,
  computeSellingUnitPrice,
  getSaleUnitMultiplier,
  resolveBatchEffectiveProduct,
  type SaleUnitLevel,
} from "@/lib/pos";
import type { PaymentMethod } from "@/db/schema";

interface PosSubstitute {
  id: string;
  brandName: string;
  genericFormula: string;
  strength: string;
  manufacturer: string;
  mrp: number;
  boxPrice: number;
  stripPrice: number;
  looseUnitPrice: number;
  sellableStock: number;
}

interface PosProduct {
  id: string;
  brandName: string;
  genericFormula: string;
  strength: string;
  dosageForm: string;
  manufacturer: string;
  category: string;
  baseUnit: string;
  stripSize: number;
  boxSize: number;
  mrp: number;
  stripPrice: number;
  boxPrice: number;
  looseAllowed: boolean;
  isControlled: boolean;
  rxRequired: boolean;
  rackLocation: string | null;
  searchAliases: string | null;
  barcodes: string[];
  sellableStock: number;
  expiredStock: number;
  looseUnitPrice: number;
  packBreakdown: string;
  isActive: boolean;
  substitutes: PosSubstitute[];
}

interface PosBatch {
  id: string;
  productId: string;
  batchNo: string;
  expiryDate: string;
  qtySmallestUnit: number;
  mrp: number;
  daysRemaining: number;
  expiryStatus: "ok" | "near_15d" | "urgent_7d" | "expired";
  bonusAdjustedCost?: number;
}

interface CartLine {
  uid: string;
  productId: string;
  unitLevel: SaleUnitLevel;
  qtySold: number;
  itemDiscount: number;
  preferredBatchId: string | null;
}

interface PaymentRow {
  uid: string;
  method: PaymentMethod;
  amount: string;
  tendered: string;
}

interface PosViewProps {
  onNavigateShifts?: () => void;
  pendingReorder?: PosQuickReorderPayload | null;
  onConsumePendingReorder?: () => void;
}

export function PosView({
  onNavigateShifts,
  pendingReorder,
  onConsumePendingReorder,
}: PosViewProps) {
  const { user, settings, can, apiFetch, language, t } = useAppSession();
  const [activeTab, setActiveTab] = useState<"terminal" | "bills">("terminal");

  const [products, setProducts] = useState<PosProduct[]>([]);
  const [batches, setBatches] = useState<PosBatch[]>([]);
  const [fefoByProduct, setFefoByProduct] = useState<Record<string, string[]>>({});
  const [activeShift, setActiveShift] = useState<{ id: string; openedByName: string } | null>(null);
  const [recentSales, setRecentSales] = useState<EnrichedSaleClient[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draftRecoveredBanner, setDraftRecoveredBanner] = useState(false);

  const [quickOpeningCash, setQuickOpeningCash] = useState("5000");
  const [quickOpeningSubmit, setQuickOpeningSubmit] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const billDiscountInputRef = useRef<HTMLInputElement | null>(null);
  const cashTenderedInputRef = useRef<HTMLInputElement | null>(null);
  const splitCheckboxRef = useRef<HTMLInputElement | null>(null);
  const paymentMethodButtonRefs = useRef<Partial<Record<PaymentMethod, HTMLButtonElement | null>>>({});

  const [cart, setCart] = useState<CartLine[]>([]);
  const [activeCartIndex, setActiveCartIndex] = useState<number>(0);
  const [billDiscount, setBillDiscount] = useState<string>("0");
  const [patientName, setPatientName] = useState("");
  const [patientCnicOrPhone, setPatientCnicOrPhone] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [prescriptionRef, setPrescriptionRef] = useState("");

  const [splitMode, setSplitMode] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [cashTendered, setCashTendered] = useState("");
  const [isCredit, setIsCredit] = useState(false);
  const [prescriptionImageUrl, setPrescriptionImageUrl] = useState<string | null>(null);
  const [uploadingRx, setUploadingRx] = useState(false);
  const [splitPayments, setSplitPayments] = useState<PaymentRow[]>([
    { uid: "p1", method: "cash", amount: "", tendered: "" },
    { uid: "p2", method: "jazzcash", amount: "", tendered: "" },
  ]);

  const [submittingSale, setSubmittingSale] = useState(false);
  const [receiptSale, setReceiptSale] = useState<EnrichedSaleClient | null>(null);
  const [billSearch, setBillSearch] = useState("");

  // Owner PIN modals
  const [discountPinModalOpen, setDiscountPinModalOpen] = useState(false);
  const [voidTargetSale, setVoidTargetSale] = useState<EnrichedSaleClient | null>(null);
  const [voidReasonInput, setVoidReasonInput] = useState("");
  const [voidPinModalOpen, setVoidPinModalOpen] = useState(false);

  // Phase 2 (Part 2): Held Bills (FR-4.13) & Customer Attach/Loyalty (FR-7.1/7.2)
  const [heldBills, setHeldBills] = useState<EnrichedHeldBill[]>([]);
  const [holdModalOpen, setHoldModalOpen] = useState(false);
  const [holdLabelInput, setHoldLabelInput] = useState("");
  const [holdingBill, setHoldingBill] = useState(false);
  const [heldDrawerOpen, setHeldDrawerOpen] = useState(false);
  const [resumingBillId, setResumingBillId] = useState<string | null>(null);
  const [discardConfirmId, setDiscardConfirmId] = useState<string | null>(null);
  const [resumeWarnings, setResumeWarnings] = useState<string[]>([]);

  const [customers, setCustomers] = useState<EnrichedCustomerSummary[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [quickCustName, setQuickCustName] = useState("");
  const [quickCustPhone, setQuickCustPhone] = useState("");
  const [creatingQuickCust, setCreatingQuickCust] = useState(false);

  const hasAccess = can("pos.billing");
  const canControlled = can("pos.controlled_drug_sale");
  const canSwitchBatch = user?.role === "owner" || user?.role === "pharmacist";
  const canVoidDirectly = can("pos.void_bill");
  const canVoidBill =
    canVoidDirectly || user?.role === "owner" || user?.role === "pharmacist";
  const draftStorageKey = user ? `medcore_pos_draft_${user.id}` : null;

  const loadPosData = useCallback(async () => {
    if (!hasAccess) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [prodRes, batchRes, shiftRes, salesRes, heldRes, custRes] = await Promise.all([
        apiFetch("/api/products"),
        apiFetch("/api/batches"),
        apiFetch("/api/shifts"),
        apiFetch("/api/sales?limit=50"),
        apiFetch("/api/pos/held-bills"),
        apiFetch("/api/customers"),
      ]);
      if (prodRes.ok) {
        const pd = await prodRes.json();
        setProducts(Array.isArray(pd.products) ? pd.products : []);
      }
      if (batchRes.ok) {
        const bd = await batchRes.json();
        setBatches(Array.isArray(bd.batches) ? bd.batches : []);
        setFefoByProduct(bd.fefoBatchIdsByProduct || {});
      }
      if (shiftRes.ok) {
        const sd = await shiftRes.json();
        setActiveShift(sd.activeShift || null);
      }
      if (salesRes.ok) {
        const sald = await salesRes.json();
        setRecentSales(Array.isArray(sald.sales) ? sald.sales : []);
      }
      if (heldRes.ok) {
        const hd = await heldRes.json();
        setHeldBills(Array.isArray(hd.heldBills) ? hd.heldBills : []);
      }
      if (custRes.ok) {
        const cd = await custRes.json();
        setCustomers(Array.isArray(cd.customers) ? cd.customers : []);
      }
    } catch {
      setError("Failed to refresh POS inventory and shift state.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, hasAccess]);

  useEffect(() => {
    void loadPosData();
  }, [loadPosData]);

  // Accept quick reorder payload sent from CustomersView regular meds
  useEffect(() => {
    if (!pendingReorder || products.length === 0) return;
    setSelectedCustomerId(pendingReorder.customerId);
    setPatientName(pendingReorder.customerName);
    setPatientCnicOrPhone(pendingReorder.customerPhone);
    setCart((prev) => {
      const next = [...prev];
      for (const reqItem of pendingReorder.items) {
        const prod = products.find((p) => p.id === reqItem.productId && p.isActive);
        if (!prod || prod.sellableStock <= 0) continue;
        const unitLevel: SaleUnitLevel =
          reqItem.unitLevel === "tablet" && !prod.looseAllowed ? "strip" : reqItem.unitLevel;
        next.push({
          uid: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          productId: prod.id,
          unitLevel,
          qtySold: Math.max(1, reqItem.qtySold),
          itemDiscount: 0,
          preferredBatchId: fefoByProduct[prod.id]?.[0] ?? null,
        });
      }
      return next;
    });
    setNotice(`Loaded regular medicines for ${pendingReorder.customerName}.`);
    setActiveTab("terminal");
    onConsumePendingReorder?.();
  }, [pendingReorder, products, fefoByProduct, onConsumePendingReorder]);

  // Recover draft cart on power-cut / reload (NFR-6)
  useEffect(() => {
    if (!draftStorageKey) return;
    try {
      const raw = window.localStorage.getItem(draftStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        cart?: CartLine[];
        billDiscount?: string;
        patientName?: string;
        patientCnicOrPhone?: string;
        doctorName?: string;
        prescriptionRef?: string;
        selectedCustomerId?: string | null;
        isCredit?: boolean;
        prescriptionImageUrl?: string | null;
      };
      if (Array.isArray(parsed.cart) && parsed.cart.length > 0) {
        setCart(parsed.cart);
        if (parsed.billDiscount !== undefined) setBillDiscount(parsed.billDiscount);
        if (parsed.patientName) setPatientName(parsed.patientName);
        if (parsed.patientCnicOrPhone) setPatientCnicOrPhone(parsed.patientCnicOrPhone);
        if (parsed.doctorName) setDoctorName(parsed.doctorName);
        if (parsed.prescriptionRef) setPrescriptionRef(parsed.prescriptionRef);
        if (typeof parsed.selectedCustomerId === "string" && parsed.selectedCustomerId) {
          setSelectedCustomerId(parsed.selectedCustomerId);
        }
        if (parsed.isCredit === true) setIsCredit(true);
        if (typeof parsed.prescriptionImageUrl === "string" && parsed.prescriptionImageUrl) {
          setPrescriptionImageUrl(parsed.prescriptionImageUrl);
        }
        setDraftRecoveredBanner(true);
      }
    } catch {
      // ignore corrupted draft
    }
  }, [draftStorageKey]);

  // Persist draft cart continuously
  useEffect(() => {
    if (!draftStorageKey) return;
    try {
      if (cart.length === 0) {
        window.localStorage.removeItem(draftStorageKey);
      } else {
        window.localStorage.setItem(
          draftStorageKey,
          JSON.stringify({
            cart,
            billDiscount,
            patientName,
            patientCnicOrPhone,
            doctorName,
            prescriptionRef,
            selectedCustomerId,
            isCredit,
            prescriptionImageUrl,
          })
        );
      }
    } catch {
      // ignore storage quota errors
    }
  }, [
    draftStorageKey,
    cart,
    billDiscount,
    patientName,
    patientCnicOrPhone,
    doctorName,
    prescriptionRef,
    selectedCustomerId,
    isCredit,
    prescriptionImageUrl,
  ]);

  const productMap = useMemo(() => {
    const map = new Map<string, PosProduct>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const sellableBatchesByProduct = useMemo(() => {
    const map = new Map<string, PosBatch[]>();
    const fefoLookup = fefoByProduct;
    for (const b of batches) {
      if (b.expiryStatus === "expired" || b.qtySmallestUnit <= 0) continue;
      const list = map.get(b.productId) || [];
      list.push(b);
      map.set(b.productId, list);
    }
    for (const [pid, list] of map.entries()) {
      const order = fefoLookup[pid] || [];
      list.sort((a, b) => {
        const ia = order.indexOf(a.id);
        const ib = order.indexOf(b.id);
        if (ia !== -1 && ib !== -1) return ia - ib;
        return a.expiryDate.localeCompare(b.expiryDate);
      });
    }
    return map;
  }, [batches, fefoByProduct]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const activeOnly = products.filter((p) => p.isActive);
    if (!q) return activeOnly.slice(0, 12);
    return activeOnly
      .filter((p) => {
        const textMatch = [
          p.brandName,
          p.genericFormula,
          p.strength,
          p.category,
          p.searchAliases,
          p.rackLocation,
        ]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
        const barcodeMatch = p.barcodes.some((bc) => bc.toLowerCase().includes(q));
        return textMatch || barcodeMatch;
      })
      .slice(0, 20);
  }, [products, searchQuery]);

  const cartSummary = useMemo(() => {
    if (!settings) {
      return {
        subtotal: 0,
        itemDiscountTotal: 0,
        billDiscountTotal: 0,
        gstRatePct: 0,
        gstAmount: 0,
        netTotal: 0,
        effectiveDiscountPct: 0,
        roleDiscountLimit: 0,
        requiresDiscountPin: false,
        hasControlled: false,
        lines: [] as Array<{
          line: CartLine;
          product: PosProduct;
          unitPrice: number;
          lineGross: number;
          lineNet: number;
          neededSmallest: number;
          productBatches: PosBatch[];
          selectedBatch: PosBatch | null;
          needsFefoSplit: boolean;
          hasMixedBatchMrps: boolean;
          exceedsStock: boolean;
        }>,
      };
    }

    let subtotal = 0;
    let itemDiscountTotal = 0;
    let hasControlled = false;

    const lines = cart
      .map((line) => {
        const product = productMap.get(line.productId);
        if (!product) return null;
        if (product.isControlled) hasControlled = true;

        const multiplier = getSaleUnitMultiplier(product, line.unitLevel);
        const neededSmallest = line.qtySold * multiplier;
        const productBatches = sellableBatchesByProduct.get(product.id) || [];
        const selectedBatch =
          (line.preferredBatchId
            ? productBatches.find((b) => b.id === line.preferredBatchId)
            : null) ||
          productBatches[0] ||
          null;

        const orderedBatches =
          selectedBatch && line.preferredBatchId
            ? [selectedBatch, ...productBatches.filter((b) => b.id !== selectedBatch.id)]
            : productBatches;

        let remainingSmallest = neededSmallest;
        const slicePrices: Array<{ qtySoldSlice: number; unitPrice: number; batchMrp: number }> =
          [];

        for (const b of orderedBatches) {
          if (remainingSmallest <= 0) break;
          const take = Math.min(b.qtySmallestUnit, remainingSmallest);
          if (take > 0) {
            const effProduct = resolveBatchEffectiveProduct(product, b);
            const sliceUnitPrice = computeSellingUnitPrice(
              effProduct,
              line.unitLevel,
              settings.loosePriceRounding
            );
            slicePrices.push({
              qtySoldSlice: take / multiplier,
              unitPrice: sliceUnitPrice,
              batchMrp: effProduct.mrp,
            });
            remainingSmallest -= take;
          }
        }

        let unitPrice: number;
        let lineGross: number;
        let hasMixedBatchMrps = false;

        if (slicePrices.length > 0 && remainingSmallest === 0) {
          const distinctUnitPrices = new Set(slicePrices.map((s) => s.unitPrice));
          const distinctBatchMrps = new Set(slicePrices.map((s) => s.batchMrp));
          hasMixedBatchMrps = distinctBatchMrps.size > 1 || distinctUnitPrices.size > 1;
          const exactGross = slicePrices.reduce(
            (sum, s) => sum + s.qtySoldSlice * s.unitPrice,
            0
          );
          lineGross = Math.round(exactGross * 100) / 100;
          unitPrice = hasMixedBatchMrps
            ? Math.round((lineGross / Math.max(1, line.qtySold)) * 100) / 100
            : slicePrices[0].unitPrice;
        } else {
          const effProduct = resolveBatchEffectiveProduct(product, selectedBatch);
          unitPrice = computeSellingUnitPrice(
            effProduct,
            line.unitLevel,
            settings.loosePriceRounding
          );
          lineGross = Math.round(line.qtySold * unitPrice * 100) / 100;
        }

        const safeDisc = Math.min(Math.max(0, line.itemDiscount), lineGross);
        const lineNet = Math.round((lineGross - safeDisc) * 100) / 100;

        subtotal = Math.round((subtotal + lineGross) * 100) / 100;
        itemDiscountTotal = Math.round((itemDiscountTotal + safeDisc) * 100) / 100;

        const needsFefoSplit =
          Boolean(selectedBatch) &&
          neededSmallest > (selectedBatch?.qtySmallestUnit ?? 0) &&
          neededSmallest <= product.sellableStock;

        const exceedsStock = neededSmallest > product.sellableStock;

        return {
          line,
          product,
          unitPrice,
          lineGross,
          lineNet,
          neededSmallest,
          productBatches,
          selectedBatch,
          needsFefoSplit,
          hasMixedBatchMrps,
          exceedsStock,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const parsedBillDisc = Math.max(0, Number(billDiscount) || 0);
    const maxBillDisc = Math.max(0, Math.round((subtotal - itemDiscountTotal) * 100) / 100);
    const billDiscountTotal = Math.min(parsedBillDisc, maxBillDisc);
    const afterDiscountTotal = Math.max(
      0,
      Math.round((subtotal - itemDiscountTotal - billDiscountTotal) * 100) / 100
    );
    const gstRatePct =
      settings.moduleFbrEnabled && Number(settings.fbrGstRatePct || 0) > 0
        ? Number(settings.fbrGstRatePct)
        : 0;
    const gstAmount =
      gstRatePct > 0
        ? computeFbrGst({ netBeforeTax: afterDiscountTotal, gstRatePct }).gstAmount
        : 0;
    const netTotal = Math.max(0, Math.round((afterDiscountTotal + gstAmount) * 100) / 100);

    const effectiveDiscountPct = computeEffectiveDiscountPct(
      subtotal,
      itemDiscountTotal,
      billDiscountTotal
    );

    const canDiscountWithinLimit = can("pos.discount_within_limit");
    const canDiscountOverLimit = can("pos.discount_over_limit");
    const roleDiscountLimit = canDiscountOverLimit
      ? 100
      : !canDiscountWithinLimit
      ? 0
      : user?.role === "owner"
      ? 100
      : user?.role === "pharmacist"
      ? settings.maxPharmacistDiscountPct
      : settings.maxCashierDiscountPct;

    const totalDiscountAmount = itemDiscountTotal + billDiscountTotal;
    const requiresDiscountPin =
      !canDiscountOverLimit &&
      totalDiscountAmount > 0.001 &&
      (!canDiscountWithinLimit || effectiveDiscountPct > roleDiscountLimit + 0.01);

    return {
      subtotal,
      itemDiscountTotal,
      billDiscountTotal,
      gstRatePct,
      gstAmount,
      netTotal,
      effectiveDiscountPct,
      roleDiscountLimit,
      requiresDiscountPin,
      hasControlled,
      lines,
    };
  }, [cart, billDiscount, productMap, sellableBatchesByProduct, settings, user?.role, can]);

  const addProductToCart = useCallback(
    (product: PosProduct) => {
      setError(null);
      if (product.sellableStock <= 0) {
        setError(
          `"${product.brandName}" has no sellable non-expired stock. Pick an available substitute below.`
        );
        return;
      }

      if (product.isControlled && !canControlled) {
        setError(t.pos.controlledCashierBlocked);
        return;
      }

      const defaultUnit: SaleUnitLevel =
        product.sellableStock >= product.stripSize
          ? "strip"
          : product.looseAllowed
          ? "tablet"
          : "box";

      setCart((prev) => {
        const existingIdx = prev.findIndex(
          (l) => l.productId === product.id && l.unitLevel === defaultUnit && !l.preferredBatchId
        );
        if (existingIdx >= 0) {
          const existing = prev[existingIdx];
          const multiplier = getSaleUnitMultiplier(product, existing.unitLevel);
          const nextNeeded = (existing.qtySold + 1) * multiplier;
          if (nextNeeded > product.sellableStock) {
            setError(
              `Not enough sellable stock for ${product.brandName} (${product.packBreakdown} available).`
            );
            return prev;
          }
          setActiveCartIndex(existingIdx);
          const next = [...prev];
          next[existingIdx] = { ...existing, qtySold: existing.qtySold + 1 };
          return next;
        }

        setActiveCartIndex(prev.length);
        return [
          ...prev,
          {
            uid: `cl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            productId: product.id,
            unitLevel: defaultUnit,
            qtySold: 1,
            itemDiscount: 0,
            preferredBatchId: null,
          },
        ];
      });
    },
    [t.pos.controlledCashierBlocked, canControlled]
  );

  const resolvedActiveCartIndex =
    cart.length === 0 ? -1 : Math.min(Math.max(0, activeCartIndex), cart.length - 1);

  const adjustCartLineQty = useCallback(
    (uid: string, delta: number) => {
      setError(null);
      setCart((prev) =>
        prev.map((line) => {
          if (line.uid !== uid) return line;
          const nextQty = Math.max(1, line.qtySold + delta);
          if (delta > 0) {
            const prod = productMap.get(line.productId);
            if (prod) {
              const multiplier = getSaleUnitMultiplier(prod, line.unitLevel);
              if (nextQty * multiplier > prod.sellableStock) {
                setError(
                  `Not enough sellable stock for ${prod.brandName} (${prod.packBreakdown} available).`
                );
                return line;
              }
            }
          }
          return { ...line, qtySold: nextQty };
        })
      );
    },
    [productMap]
  );

  function cycleCartLineUnit(uid: string) {
    setCart((prev) =>
      prev.map((line) => {
        if (line.uid !== uid) return line;
        const prod = productMap.get(line.productId);
        if (!prod) return line;
        const order: SaleUnitLevel[] = prod.looseAllowed
          ? ["box", "strip", "tablet"]
          : ["box", "strip"];
        const idx = order.indexOf(line.unitLevel);
        const nextUnit = order[(idx + 1) % order.length];
        return { ...line, unitLevel: nextUnit };
      })
    );
  }

  function clearCart() {
    setCart([]);
    setActiveCartIndex(0);
    setBillDiscount("0");
    setPatientName("");
    setPatientCnicOrPhone("");
    setDoctorName("");
    setPrescriptionRef("");
    setSelectedCustomerId(null);
    setCustomerSearch("");
    setCashTendered("");
    setIsCredit(false);
    setPrescriptionImageUrl(null);
    setResumeWarnings([]);
    setDraftRecoveredBanner(false);
    if (draftStorageKey) window.localStorage.removeItem(draftStorageKey);
  }

  async function handleHoldCurrentBill() {
    if (cartSummary.lines.length === 0) return;
    setError(null);
    setNotice(null);
    setHoldingBill(true);
    try {
      const res = await apiFetch("/api/pos/held-bills", {
        method: "POST",
        body: JSON.stringify({
          label: holdLabelInput.trim() || undefined,
          customerId: selectedCustomerId || null,
          billDiscount: cartSummary.billDiscountTotal,
          patientName: patientName.trim() || null,
          patientCnicOrPhone: patientCnicOrPhone.trim() || null,
          doctorName: doctorName.trim() || null,
          prescriptionRef: prescriptionRef.trim() || null,
          prescriptionImageUrl: settings?.modulePrescriptionEnabled
            ? prescriptionImageUrl
            : null,
          isCredit: Boolean(isCredit && settings?.moduleCreditEnabled),
          items: cartSummary.lines.map((l) => ({
            productId: l.product.id,
            brandName: l.product.brandName,
            genericFormula: l.product.genericFormula,
            strength: l.product.strength,
            baseUnit: l.product.baseUnit,
            unitLevel: l.line.unitLevel,
            qty: l.line.qtySold,
            unitPrice: l.unitPrice,
            itemDiscount: l.line.itemDiscount,
            stripSize: l.product.stripSize,
            boxSize: l.product.boxSize,
            isControlled: l.product.isControlled,
            rxRequired: l.product.rxRequired,
            preferredBatchId: l.line.preferredBatchId,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not hold bill.");
        return;
      }
      setHeldBills(Array.isArray(data.heldBills) ? data.heldBills : []);
      setHoldModalOpen(false);
      setHoldLabelInput("");
      clearCart();
      setNotice(`${data.heldBill.holdNo}: ${t.heldBills.heldNotice}`);
    } catch {
      setError("Network error while holding bill.");
    } finally {
      setHoldingBill(false);
    }
  }

  async function handleResumeHeldBill(heldId: string) {
    setError(null);
    setNotice(null);
    setResumingBillId(heldId);
    try {
      const res = await apiFetch("/api/pos/held-bills", {
        method: "POST",
        body: JSON.stringify({ action: "resume", id: heldId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not resume held bill.");
        return;
      }
      const hb = data.heldBill as EnrichedHeldBill;
      const validatedItems = Array.isArray(data.validatedItems) ? data.validatedItems : [];
      const warnings = Array.isArray(data.warnings) ? (data.warnings as string[]) : [];

      setCart(
        validatedItems.map(
          (item: {
            productId: string;
            unitLevel: SaleUnitLevel;
            qty: number;
            itemDiscount: number;
            preferredBatchId?: string | null;
          }) => ({
            uid: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            productId: item.productId,
            unitLevel: item.unitLevel,
            qtySold: item.qty,
            itemDiscount: item.itemDiscount || 0,
            preferredBatchId: item.preferredBatchId || null,
          })
        )
      );
      setBillDiscount(String(hb.billDiscount || 0));
      setSelectedCustomerId(hb.customerId || null);
      setPatientName(hb.patientName || "");
      setPatientCnicOrPhone(hb.patientCnicOrPhone || "");
      setDoctorName(hb.doctorName || "");
      setPrescriptionRef(hb.prescriptionRef || "");
      setIsCredit(Boolean(hb.isCredit && settings?.moduleCreditEnabled));
      setPrescriptionImageUrl(
        settings?.modulePrescriptionEnabled && hb.prescriptionImageUrl
          ? hb.prescriptionImageUrl
          : null
      );
      setHeldBills(Array.isArray(data.heldBills) ? data.heldBills : []);
      setResumeWarnings(warnings);
      setHeldDrawerOpen(false);
      setActiveTab("terminal");
      setNotice(
        warnings.length > 0
          ? `Resumed ${hb.holdNo} with ${warnings.length} live stock adjustment notice(s).`
          : `Resumed ${hb.holdNo} (${validatedItems.length} item(s)).`
      );
      await loadPosData();
    } catch {
      setError("Network error while resuming held bill.");
    } finally {
      setResumingBillId(null);
    }
  }

  async function handleDiscardHeldBill(heldId: string) {
    setError(null);
    try {
      const res = await apiFetch(`/api/pos/held-bills?id=${encodeURIComponent(heldId)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not discard held bill.");
        return;
      }
      setHeldBills(Array.isArray(data.heldBills) ? data.heldBills : []);
      setDiscardConfirmId(null);
      setNotice(`Discarded held bill ${data.discarded?.holdNo || ""}.`);
    } catch {
      setError("Network error while discarding held bill.");
    }
  }

  async function handleQuickCreateCustomer(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCreatingQuickCust(true);
    try {
      const res = await apiFetch("/api/customers", {
        method: "POST",
        body: JSON.stringify({
          name: quickCustName.trim(),
          phone: quickCustPhone.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not register customer.");
        return;
      }
      const created = data.customer;
      setCustomers((prev) => [
        {
          ...created,
          normalizedPhone: created.phone.replace(/\D/g, ""),
          isWalkIn: false,
          visitsCount: 0,
          totalSpent: 0,
          lastVisitAt: null,
        },
        ...prev,
      ]);
      setSelectedCustomerId(created.id);
      setPatientName(created.name);
      setPatientCnicOrPhone(created.phone);
      setQuickCustName("");
      setQuickCustPhone("");
      setQuickCustOpen(false);
      setNotice(`Attached new customer ${created.name}.`);
    } catch {
      setError("Network error while creating customer.");
    } finally {
      setCreatingQuickCust(false);
    }
  }

  function buildPaymentPayload(): Array<{
    method: PaymentMethod;
    amount: number;
    tenderedAmount?: number;
  }> {
    if (!splitMode) {
      const tendered =
        paymentMethod === "cash" && Number(cashTendered) > 0
          ? Number(cashTendered)
          : cartSummary.netTotal;
      return [
        {
          method: paymentMethod,
          amount: cartSummary.netTotal,
          tenderedAmount: tendered,
        },
      ];
    }

    return splitPayments
      .filter((r) => Number(r.amount) > 0)
      .map((r) => ({
        method: r.method,
        amount: Number(r.amount),
        tenderedAmount:
          r.method === "cash" && Number(r.tendered) > 0
            ? Number(r.tendered)
            : Number(r.amount),
      }));
  }

  const executeCheckout = useCallback(
    async (ownerPin?: string, overrideReason?: string): Promise<{ ok: boolean; error?: string }> => {
      setError(null);
      setNotice(null);

      if (!activeShift) {
        const msg = t.pos.noOpenShiftWarning;
        setError(msg);
        return { ok: false, error: msg };
      }
      if (cartSummary.lines.length === 0) {
        const msg = "Add at least one medicine to the cart.";
        setError(msg);
        return { ok: false, error: msg };
      }
      if (cartSummary.lines.some((l) => l.exceedsStock)) {
        const msg = "One or more items exceed available non-expired stock.";
        setError(msg);
        return { ok: false, error: msg };
      }
      if (cartSummary.hasControlled && !canControlled) {
        const msg = t.pos.controlledCashierBlocked;
        setError(msg);
        return { ok: false, error: msg };
      }
      if (
        cartSummary.hasControlled &&
        (!patientName.trim() || !doctorName.trim() || !prescriptionRef.trim())
      ) {
        const msg =
          "Patient Name, Doctor Name, and Prescription Reference are required for controlled medicines.";
        setError(msg);
        return { ok: false, error: msg };
      }

      const creditActive = Boolean(isCredit && settings?.moduleCreditEnabled);
      if (creditActive && (!selectedCustomerId || selectedCustomerId === "cus-walkin-01")) {
        const msg = "Select a registered customer (not Walk-in) for Credit / Udhaar billing.";
        setError(msg);
        return { ok: false, error: msg };
      }

      const paymentsPayload = creditActive && !splitMode && (!cashTendered || Number(cashTendered) <= 0)
        ? []
        : creditActive && !splitMode
        ? [
            {
              method: paymentMethod,
              amount: Math.min(cartSummary.netTotal, Math.max(0, Number(cashTendered) || 0)),
              tenderedAmount: Math.max(0, Number(cashTendered) || 0),
            },
          ]
        : buildPaymentPayload();
      const paidSum = paymentsPayload.reduce((sum, p) => sum + p.amount, 0);
      if (!creditActive && paidSum < cartSummary.netTotal - 0.01) {
        const msg = `Payment total (${formatPKR(paidSum)}) is less than Net Payable (${formatPKR(
          cartSummary.netTotal
        )}).`;
        setError(msg);
        return { ok: false, error: msg };
      }

      if (cartSummary.requiresDiscountPin && !ownerPin) {
        setDiscountPinModalOpen(true);
        return { ok: false, error: "PIN_REQUIRED" };
      }

      setSubmittingSale(true);
      try {
        const res = await apiFetch("/api/sales", {
          method: "POST",
          body: JSON.stringify({
            items: cartSummary.lines.map((l) => ({
              productId: l.line.productId,
              unitLevel: l.line.unitLevel,
              qtySold: l.line.qtySold,
              ...(l.hasMixedBatchMrps ? {} : { unitPrice: l.unitPrice }),
              itemDiscount: l.line.itemDiscount,
              preferredBatchId: l.line.preferredBatchId,
            })),
            billDiscount: cartSummary.billDiscountTotal,
            payments: paymentsPayload,
            patientName: patientName.trim() || null,
            patientCnicOrPhone: patientCnicOrPhone.trim() || null,
            doctorName: doctorName.trim() || null,
            prescriptionRef: prescriptionRef.trim() || null,
            prescriptionImageUrl: settings?.modulePrescriptionEnabled
              ? prescriptionImageUrl
              : null,
            customerId: selectedCustomerId || null,
            isCredit: creditActive,
            ownerPin: ownerPin || undefined,
            overrideReason: overrideReason || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (data.code === "OWNER_PIN_REQUIRED") {
            setDiscountPinModalOpen(true);
          }
          setError(data.error || "Checkout failed.");
          return { ok: false, error: data.error || "Checkout failed." };
        }

        const completedSale: EnrichedSaleClient = data.sale;
        const usedCash = completedSale.payments.some((p) => p.method === "cash" && p.amount > 0);
        const ptsEarned = Number(data.loyaltyPointsEarned || 0);
        setNotice(
          `${completedSale.billNo} completed (${formatPKR(completedSale.netTotal, {
            locale: language,
          })}).${ptsEarned > 0 ? ` +${ptsEarned} loyalty pt(s).` : ""}${
            usedCash ? ` ${t.pos.drawerOpenedNotice}` : ""
          }`
        );
        setReceiptSale(completedSale);
        clearCart();
        if (settings?.printerMode && settings.printerMode !== "browser") {
          void apiFetch("/api/pos/print", {
            method: "POST",
            body: JSON.stringify({
              action: "print_receipt",
              saleId: completedSale.id,
              paperSize: settings.receiptSize === "58mm" ? "58mm" : "80mm",
              openDrawer: usedCash && Boolean(settings.autoOpenCashDrawer),
            }),
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((printData) => {
              if (
                printData?.mode === "electron_ipc" &&
                printData.escposBase64 &&
                typeof window !== "undefined" &&
                window.medcoreDesktop?.printEscPos
              ) {
                return window.medcoreDesktop.printEscPos({
                  mode:
                    settings.printerMode === "escpos_network" ||
                    settings.printerMode === "escpos_windows_share"
                      ? settings.printerMode
                      : undefined,
                  host: settings.printerHost || null,
                  port: settings.printerPort || 9100,
                  base64: printData.escposBase64,
                });
              }
              return null;
            })
            .catch(() => {
              // Non-blocking: ThermalReceiptModal stays open for manual fallback print
            });
        }
        await loadPosData();
        return { ok: true };
      } catch {
        const msg = "Network error while completing sale.";
        setError(msg);
        return { ok: false, error: msg };
      } finally {
        setSubmittingSale(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      activeShift,
      apiFetch,
      cartSummary,
      doctorName,
      language,
      loadPosData,
      patientCnicOrPhone,
      patientName,
      paymentMethod,
      prescriptionRef,
      prescriptionImageUrl,
      isCredit,
      settings?.moduleCreditEnabled,
      settings?.modulePrescriptionEnabled,
      selectedCustomerId,
      splitMode,
      splitPayments,
      cashTendered,
      t.pos.controlledCashierBlocked,
      t.pos.drawerOpenedNotice,
      t.pos.noOpenShiftWarning,
      canControlled,
    ]
  );

  // Global keyboard-only POS shortcuts (FR-4.2)
  useEffect(() => {
    if (activeTab !== "terminal" || !hasAccess) return;
    const paymentOrder: PaymentMethod[] = ["cash", "card", "jazzcash", "easypaisa", "bank_raast"];

    function onKeyDown(e: KeyboardEvent) {
      if (receiptSale || discountPinModalOpen || voidTargetSale) return;
      const target = e.target as HTMLElement | null;
      const isTypingTarget = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
      );

      if (e.key === "F2") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && (!isTypingTarget || e.altKey)) {
        if (cart.length === 0) return;
        e.preventDefault();
        setActiveCartIndex((prev) => {
          const cur = Math.min(Math.max(0, prev), cart.length - 1);
          return e.key === "ArrowUp" ? Math.max(0, cur - 1) : Math.min(cart.length - 1, cur + 1);
        });
      } else if (e.key === "F4") {
        e.preventDefault();
        const activeLine =
          resolvedActiveCartIndex >= 0 ? cart[resolvedActiveCartIndex] : cart[cart.length - 1];
        if (activeLine) cycleCartLineUnit(activeLine.uid);
      } else if (e.key === "F6") {
        e.preventDefault();
        if (cart.length > 0 && !holdModalOpen && !heldDrawerOpen) {
          setHoldLabelInput(patientName || "");
          setHoldModalOpen(true);
        }
      } else if (e.key === "F7") {
        e.preventDefault();
        setHeldDrawerOpen((prev) => !prev);
      } else if ((!isTypingTarget || e.altKey) && (e.key === "-" || e.key === "Subtract")) {
        const activeLine =
          resolvedActiveCartIndex >= 0 ? cart[resolvedActiveCartIndex] : cart[cart.length - 1];
        if (!activeLine) return;
        e.preventDefault();
        adjustCartLineQty(activeLine.uid, -1);
      } else if (
        (!isTypingTarget || e.altKey) &&
        (e.key === "+" || e.key === "=" || e.key === "Add")
      ) {
        const activeLine =
          resolvedActiveCartIndex >= 0 ? cart[resolvedActiveCartIndex] : cart[cart.length - 1];
        if (!activeLine) return;
        e.preventDefault();
        adjustCartLineQty(activeLine.uid, 1);
      } else if (e.key === "F8") {
        e.preventDefault();
        billDiscountInputRef.current?.focus();
        billDiscountInputRef.current?.select();
      } else if (e.altKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        setSplitMode(false);
        const curIdx = paymentOrder.indexOf(paymentMethod);
        const nextMethod = paymentOrder[(curIdx + 1) % paymentOrder.length];
        setPaymentMethod(nextMethod);
        window.setTimeout(() => {
          if (nextMethod === "cash" && cashTenderedInputRef.current) {
            cashTenderedInputRef.current.focus();
            cashTenderedInputRef.current.select();
          } else {
            paymentMethodButtonRefs.current[nextMethod]?.focus();
          }
        }, 0);
      } else if (e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        setSplitMode((prev) => {
          const next = !prev;
          if (next && cartSummary.netTotal > 0) {
            setSplitPayments([
              {
                uid: "p1",
                method: "cash",
                amount: String(cartSummary.netTotal),
                tendered: String(cartSummary.netTotal),
              },
              { uid: "p2", method: "jazzcash", amount: "0", tendered: "" },
            ]);
          }
          return next;
        });
        window.setTimeout(() => {
          splitCheckboxRef.current?.focus();
        }, 0);
      } else if (
        e.key === "Delete" &&
        !isTypingTarget &&
        !holdModalOpen &&
        !heldDrawerOpen
      ) {
        const activeLine =
          resolvedActiveCartIndex >= 0 ? cart[resolvedActiveCartIndex] : cart[cart.length - 1];
        if (!activeLine) return;
        e.preventDefault();
        setCart((prev) => {
          const next = prev.filter((c) => c.uid !== activeLine.uid);
          if (next.length === 0) {
            setActiveCartIndex(0);
          } else {
            setActiveCartIndex((idx) => Math.min(idx, next.length - 1));
          }
          return next;
        });
      } else if (e.key === "F9") {
        e.preventDefault();
        if (activeShift && cart.length > 0 && !submittingSale) {
          void executeCheckout();
        }
      } else if (e.key === "Escape") {
        if (holdModalOpen) {
          e.preventDefault();
          setHoldModalOpen(false);
        } else if (heldDrawerOpen) {
          e.preventDefault();
          setHeldDrawerOpen(false);
        } else {
          setSearchQuery("");
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeTab,
    hasAccess,
    receiptSale,
    discountPinModalOpen,
    voidTargetSale,
    cart,
    resolvedActiveCartIndex,
    paymentMethod,
    cartSummary.netTotal,
    activeShift,
    submittingSale,
    adjustCartLineQty,
    executeCheckout,
    holdModalOpen,
    heldDrawerOpen,
    patientName,
  ]);

  if (!user || !settings) return null;

  if (!hasAccess) {
    return (
      <div className="app-card p-10 text-center">
        <Lock className="mx-auto h-8 w-8 text-slate-400 dark:text-slate-500" />
        <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
          {t.pos.title}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {t.pos.accessBlockedNotice}
        </p>
      </div>
    );
  }

  async function handleQuickOpenShift(e: React.FormEvent) {
    e.preventDefault();
    setQuickOpeningSubmit(true);
    setError(null);
    try {
      const res = await apiFetch("/api/shifts", {
        method: "POST",
        body: JSON.stringify({
          action: "open",
          openingCash: Number(quickOpeningCash || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to open shift.");
      } else {
        setActiveShift(data.shift);
        setNotice("Counter shift opened. POS billing is ready.");
      }
    } catch {
      setError("Network error while opening shift.");
    } finally {
      setQuickOpeningSubmit(false);
    }
  }

  async function handleConfirmVoid(sale: EnrichedSaleClient, reason: string, ownerPin?: string) {
    setError(null);
    setNotice(null);
    const res = await apiFetch(`/api/sales/${sale.id}/void`, {
      method: "POST",
      body: JSON.stringify({
        reason: reason.trim(),
        ownerPin,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: data.error || "Failed to void bill." };
    }
    setNotice(
      `Bill ${sale.billNo} voided · ${data.restoredUnits} smallest units restored to inventory.`
    );
    setVoidTargetSale(null);
    setVoidReasonInput("");
    setVoidPinModalOpen(false);
    await loadPosData();
    return { ok: true };
  }

  const cashChangeDue =
    !splitMode && paymentMethod === "cash" && Number(cashTendered) > cartSummary.netTotal
      ? Math.round((Number(cashTendered) - cartSummary.netTotal) * 100) / 100
      : 0;

  const filteredRecentSales = recentSales.filter((s) => {
    const q = billSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.billNo.toLowerCase().includes(q) ||
      (s.patientName && s.patientName.toLowerCase().includes(q)) ||
      s.cashierName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="no-print flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t.pos.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.pos.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-slate-100/80 p-1 text-xs dark:border-slate-700 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setActiveTab("terminal")}
              className={`rounded-lg px-3.5 py-2 font-semibold transition-colors whitespace-nowrap ${
                activeTab === "terminal"
                  ? "bg-white text-teal-800 shadow-sm dark:bg-slate-900 dark:text-teal-300"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              {t.pos.tabTerminal}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("bills")}
              className={`rounded-lg px-3.5 py-2 font-semibold transition-colors whitespace-nowrap ${
                activeTab === "bills"
                  ? "bg-white text-teal-800 shadow-sm dark:bg-slate-900 dark:text-teal-300"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              {t.pos.tabBills} ({recentSales.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => setHeldDrawerOpen(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-amber-300/80 bg-amber-50 px-3.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-900/50 whitespace-nowrap"
          >
            <FolderClock className="h-4 w-4" />
            <span>
              {t.heldBills.heldDrawerBtn}
              {heldBills.length > 0 ? ` (${heldBills.length})` : ""}
            </span>
          </button>
          <button
            type="button"
            onClick={() => void loadPosData()}
            aria-label="Refresh POS"
            className="btn-secondary min-h-[40px] px-3"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Shift Guard Banner */}
      {!loading && !activeShift && (
        <div className="no-print rounded-xl border border-amber-300/80 bg-amber-50 p-4 dark:border-amber-500/40 dark:bg-amber-950/40">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
              <div>
                <div className="text-sm font-semibold text-amber-900 dark:text-amber-100">
                  {t.pos.noOpenShiftWarning}
                </div>
                <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-300">
                  Open a counter shift before creating bills.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <form onSubmit={handleQuickOpenShift} className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={quickOpeningCash}
                  onChange={(e) => setQuickOpeningCash(e.target.value)}
                  className="app-input min-h-[38px] w-28 font-mono text-xs tabular-nums"
                  aria-label={t.shifts.openingCash}
                />
                <button
                  type="submit"
                  disabled={quickOpeningSubmit}
                  className="btn-primary min-h-[38px] px-3.5 text-xs whitespace-nowrap"
                >
                  {quickOpeningSubmit ? "..." : t.pos.quickOpenShift}
                </button>
              </form>
              {onNavigateShifts && (
                <button
                  type="button"
                  onClick={onNavigateShifts}
                  className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-500/50 dark:bg-amber-900/40 dark:text-amber-100 dark:hover:bg-amber-900/70 whitespace-nowrap"
                >
                  {t.pos.goToShifts}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {draftRecoveredBanner && (
        <div className="no-print flex items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-medium text-sky-900 dark:border-sky-500/40 dark:bg-sky-950/40 dark:text-sky-200">
          <span>{t.pos.draftRecovered}</span>
          <button
            type="button"
            onClick={() => setDraftRecoveredBanner(false)}
            className="text-sky-700 underline hover:text-sky-900 dark:text-sky-300"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="no-print rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {resumeWarnings.length > 0 && (
        <div className="no-print rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-center justify-between gap-2 font-semibold">
            <span>{t.heldBills.warningsTitle}</span>
            <button
              type="button"
              onClick={() => setResumeWarnings([])}
              className="text-amber-800 underline dark:text-amber-300"
            >
              Dismiss
            </button>
          </div>
          <ul className="mt-1 list-disc ps-5 space-y-0.5">
            {resumeWarnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {activeTab === "terminal" ? (
        <div className="no-print grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left 8 Columns: Prominent Search + Airy Cart Table */}
          <div className="space-y-5 lg:col-span-8">
            {/* Search Box + Keyboard Hints */}
            <div className="app-card p-4 sm:p-5">
              <div className="relative">
                <Search className="pointer-events-none absolute start-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const q = searchQuery.trim().toLowerCase();
                      if (!q) return;
                      const exactBarcode = products.find(
                        (p) => p.isActive && p.barcodes.some((b) => b.toLowerCase() === q)
                      );
                      const target =
                        exactBarcode ||
                        (filteredProducts.length === 1 ? filteredProducts[0] : null);
                      if (target) {
                        addProductToCart(target);
                        if (target.sellableStock > 0) setSearchQuery("");
                      }
                    }
                  }}
                  placeholder={t.pos.searchPlaceholder}
                  className="app-input min-h-[48px] w-full rounded-xl ps-11 pe-4 text-sm"
                />
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                <span>{t.pos.shortcutHints}</span>
              </div>

              {/* Search Results List */}
              <div className="mt-3 max-h-64 divide-y divide-slate-100 overflow-y-auto border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                {filteredProducts.length === 0 ? (
                  <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    {t.products.noProducts}
                  </p>
                ) : (
                  filteredProducts.map((p) => {
                    const outOfStock = p.sellableStock <= 0;
                    const cashierControlledLock = p.isControlled && !canControlled;
                    return (
                      <div key={p.id} className="py-3">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {formatMedicineLabel(p.brandName, p.strength)}
                              </span>
                              {p.rackLocation && (
                                <span className="font-mono text-xs font-medium text-teal-700 dark:text-teal-400">
                                  · Rack {p.rackLocation}
                                </span>
                              )}
                              {p.isControlled && (
                                <span className="font-mono text-xs font-semibold text-red-700 dark:text-red-400">
                                  · Controlled
                                </span>
                              )}
                              {!p.looseAllowed && (
                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                  · Whole Pack
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {p.genericFormula} · Strip{" "}
                              <span className="font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                                {formatPKR(p.stripPrice, { locale: language })}
                              </span>{" "}
                              · Stock:{" "}
                              <span
                                className={`font-mono font-semibold tabular-nums ${
                                  outOfStock
                                    ? "text-red-700 dark:text-red-400"
                                    : "text-emerald-700 dark:text-emerald-400"
                                }`}
                              >
                                {outOfStock ? t.pos.outOfStock : p.packBreakdown}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={outOfStock || cashierControlledLock}
                            onClick={() => addProductToCart(p)}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-teal-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-500 dark:bg-teal-600 dark:hover:bg-teal-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 whitespace-nowrap shrink-0"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>{cashierControlledLock ? "Blocked" : t.pos.addBtn}</span>
                          </button>
                        </div>

                        {/* Out-of-stock substitutes prompt (FR-4.10) */}
                        {outOfStock && p.substitutes.length > 0 && (
                          <div className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/40 dark:bg-amber-950/30">
                            <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                              {t.pos.substitutesHeading}
                            </div>
                            <div className="mt-2 space-y-1.5">
                              {p.substitutes.map((sub) => {
                                const subFull = productMap.get(sub.id);
                                return (
                                  <div
                                    key={sub.id}
                                    className="flex items-center justify-between gap-2 text-xs"
                                  >
                                    <span className="text-slate-800 dark:text-slate-200">
                                      <strong>{sub.brandName}</strong> ({sub.strength}) · Stock:{" "}
                                      <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                        {sub.sellableStock}
                                      </span>{" "}
                                      · Strip {formatPKR(sub.stripPrice, { locale: language })}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={sub.sellableStock <= 0 || !subFull}
                                      onClick={() => subFull && addProductToCart(subFull)}
                                      className="rounded-md border border-teal-700 bg-white px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-40 dark:border-teal-500 dark:bg-slate-900 dark:text-teal-300 dark:hover:bg-teal-500/15 whitespace-nowrap"
                                    >
                                      {t.pos.addSubstitute}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Active Cart Table */}
            <div className="app-card p-4 sm:p-5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3.5 dark:border-slate-800">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {t.pos.cartTitle}{" "}
                  <span className="font-mono text-sm font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                    ({cartSummary.lines.length})
                  </span>
                </h2>
                {cart.length > 0 && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setHoldLabelInput(patientName || "");
                        setHoldModalOpen(true);
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-900/60"
                    >
                      <PauseCircle className="h-3.5 w-3.5" />
                      <span>{t.heldBills.holdBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={clearCart}
                      className="text-xs font-medium text-red-700 hover:underline dark:text-red-400"
                    >
                      {t.pos.clearCart}
                    </button>
                  </div>
                )}
              </div>

              {cartSummary.lines.length === 0 ? (
                <div className="py-14 text-center text-sm text-slate-500 dark:text-slate-400">
                  {t.pos.emptyCart}
                </div>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full border-collapse text-start text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="py-2.5 pe-3 text-start">Medicine</th>
                        <th className="py-2.5 px-2 text-start">{t.pos.unitCol}</th>
                        <th className="py-2.5 px-2 text-start">{t.pos.batchCol}</th>
                        <th className="py-2.5 px-2 text-center">{t.pos.qtyCol}</th>
                        <th className="py-2.5 px-2 text-end">{t.pos.priceCol}</th>
                        <th className="py-2.5 px-2 text-end">{t.pos.discCol}</th>
                        <th className="py-2.5 px-2 text-end">{t.pos.netCol}</th>
                        <th className="py-2.5 ps-2 text-end"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {cartSummary.lines.map(
                        (
                          {
                            line,
                            product,
                            unitPrice,
                            lineNet,
                            productBatches,
                            selectedBatch,
                            needsFefoSplit,
                            hasMixedBatchMrps,
                            exceedsStock,
                          },
                          idx
                        ) => (
                          <tr
                            key={line.uid}
                            onClick={() => setActiveCartIndex(idx)}
                            onFocus={() => setActiveCartIndex(idx)}
                            className={`align-top transition-colors ${
                              idx === resolvedActiveCartIndex
                                ? "bg-teal-50/70 ring-1 ring-inset ring-teal-500/30 dark:bg-teal-500/10 dark:ring-teal-400/30"
                                : "hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                            }`}
                          >
                            <td className="py-3 pe-3 ps-2">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                {formatMedicineLabel(product.brandName, product.strength)}
                              </div>
                              <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                                Avail: {product.packBreakdown}
                                {selectedBatch &&
                                  selectedBatch.mrp > 0 &&
                                  selectedBatch.mrp !== product.mrp &&
                                  !hasMixedBatchMrps && (
                                    <span className="ms-1 text-teal-700 dark:text-teal-400">
                                      · Batch MRP {selectedBatch.mrp.toFixed(2)}
                                    </span>
                                  )}
                              </div>
                              {!product.looseAllowed && (
                                <div className="text-xs text-slate-400 dark:text-slate-500">
                                  {t.pos.looseDisabledHint}
                                </div>
                              )}
                              {needsFefoSplit && (
                                <div className="mt-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                                  {t.pos.fefoSplitHint}
                                  {hasMixedBatchMrps ? " · Multi-MRP split" : ""}
                                </div>
                              )}
                              {exceedsStock && (
                                <div className="mt-0.5 text-xs font-semibold text-red-700 dark:text-red-400">
                                  Exceeds sellable stock
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-2">
                              <select
                                value={line.unitLevel}
                                onChange={(e) => {
                                  const nextUnit = e.target.value as SaleUnitLevel;
                                  setCart((prev) =>
                                    prev.map((c) =>
                                      c.uid === line.uid ? { ...c, unitLevel: nextUnit } : c
                                    )
                                  );
                                }}
                                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              >
                                <option value="box">Box ({product.boxSize})</option>
                                <option value="strip">Strip ({product.stripSize})</option>
                                {product.looseAllowed && (
                                  <option value="tablet">Loose ({product.baseUnit})</option>
                                )}
                              </select>
                            </td>
                            <td className="py-3 px-2">
                              {canSwitchBatch ? (
                                <select
                                  value={line.preferredBatchId || ""}
                                  onChange={(e) => {
                                    const val = e.target.value || null;
                                    setCart((prev) =>
                                      prev.map((c) =>
                                        c.uid === line.uid ? { ...c, preferredBatchId: val } : c
                                      )
                                    );
                                  }}
                                  className="max-w-[160px] rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                >
                                  <option value="">
                                    {t.pos.autoFefoLabel}
                                    {productBatches[0] ? ` (${productBatches[0].batchNo})` : ""}
                                  </option>
                                  {productBatches.map((b) => (
                                    <option key={b.id} value={b.id}>
                                      {b.batchNo} · {b.expiryDate} ({b.qtySmallestUnit}U
                                      {b.mrp > 0 && b.mrp !== product.mrp
                                        ? ` · MRP ${b.mrp}`
                                        : ""}
                                      )
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="font-mono text-xs text-slate-700 dark:text-slate-300">
                                  {selectedBatch
                                    ? `${selectedBatch.batchNo} (${selectedBatch.expiryDate})`
                                    : t.pos.autoFefoLabel}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-2">
                              <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
                                <button
                                  type="button"
                                  aria-label="Decrease quantity"
                                  onClick={() =>
                                    setCart((prev) =>
                                      prev.map((c) =>
                                        c.uid === line.uid
                                          ? { ...c, qtySold: Math.max(1, c.qtySold - 1) }
                                          : c
                                      )
                                    )
                                  }
                                  className="flex h-8 w-7 items-center justify-center text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 rounded-s-lg"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <input
                                  type="number"
                                  min="1"
                                  step="1"
                                  value={line.qtySold}
                                  onChange={(e) => {
                                    const qty = Math.max(
                                      1,
                                      Math.floor(Number(e.target.value) || 1)
                                    );
                                    setCart((prev) =>
                                      prev.map((c) =>
                                        c.uid === line.uid ? { ...c, qtySold: qty } : c
                                      )
                                    );
                                  }}
                                  className="h-8 w-12 bg-transparent text-center font-mono text-xs font-semibold text-slate-900 tabular-nums focus:outline-none dark:text-slate-100"
                                />
                                <button
                                  type="button"
                                  aria-label="Increase quantity"
                                  onClick={() =>
                                    setCart((prev) =>
                                      prev.map((c) =>
                                        c.uid === line.uid
                                          ? { ...c, qtySold: c.qtySold + 1 }
                                          : c
                                      )
                                    )
                                  }
                                  className="flex h-8 w-7 items-center justify-center text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 rounded-e-lg"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                            <td className="py-3 px-2 text-end font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                              {unitPrice.toFixed(2)}
                            </td>
                            <td className="py-3 px-2 text-end">
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={line.itemDiscount}
                                onChange={(e) => {
                                  const disc = Math.max(0, Number(e.target.value) || 0);
                                  setCart((prev) =>
                                    prev.map((c) =>
                                      c.uid === line.uid ? { ...c, itemDiscount: disc } : c
                                    )
                                  );
                                }}
                                className="h-8 w-16 rounded-lg border border-slate-300 bg-white px-2 text-end font-mono text-xs text-slate-900 tabular-nums focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              />
                            </td>
                            <td className="py-3 px-2 text-end font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                              {lineNet.toFixed(2)}
                            </td>
                            <td className="py-3 ps-1 pe-2 text-end">
                              <button
                                type="button"
                                onClick={() =>
                                  setCart((prev) => prev.filter((c) => c.uid !== line.uid))
                                }
                                aria-label="Remove item"
                                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Right 4 Columns: Sticky Checkout & Summary Panel */}
          <div className="space-y-4 lg:sticky lg:top-20 lg:col-span-4">
            {cartSummary.hasControlled && (
              <div className="rounded-xl border border-red-300 bg-red-50 p-4 dark:border-red-500/40 dark:bg-red-950/40">
                <div className="flex items-center gap-2 text-xs font-semibold text-red-900 dark:text-red-200">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>{t.pos.controlledPanelTitle}</span>
                </div>
                {!canControlled ? (
                  <p className="mt-2 text-xs font-medium text-red-800 dark:text-red-300">
                    {t.pos.controlledCashierBlocked}
                  </p>
                ) : (
                  <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-red-900 dark:text-red-200">
                        {t.pos.patientName}
                      </label>
                      <input
                        type="text"
                        value={patientName}
                        onChange={(e) => setPatientName(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-red-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-red-700 focus:outline-none dark:border-red-500/40 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-red-900 dark:text-red-200">
                        {t.pos.patientCnicOrPhone}
                      </label>
                      <input
                        type="text"
                        value={patientCnicOrPhone}
                        onChange={(e) => setPatientCnicOrPhone(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-red-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 focus:border-red-700 focus:outline-none dark:border-red-500/40 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-red-900 dark:text-red-200">
                        {t.pos.doctorName}
                      </label>
                      <input
                        type="text"
                        value={doctorName}
                        onChange={(e) => setDoctorName(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-red-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-red-700 focus:outline-none dark:border-red-500/40 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-red-900 dark:text-red-200">
                        {t.pos.prescriptionRef}
                      </label>
                      <input
                        type="text"
                        value={prescriptionRef}
                        onChange={(e) => setPrescriptionRef(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-red-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 focus:border-red-700 focus:outline-none dark:border-red-500/40 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Optional Customer Phone Lookup & Loyalty */}
            <div className="app-card p-4">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <Users className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                  <span>{t.customers.attachLabel}</span>
                </label>
                <div className="flex items-center gap-2">
                  {selectedCustomerId && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCustomerId(null);
                        setCustomerSearch("");
                      }}
                      className="text-xs font-medium text-slate-500 hover:text-slate-800 underline dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      {t.customers.clearCustomer}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setQuickCustOpen((prev) => !prev)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <UserPlus className="h-3 w-3" />
                    <span>{t.customers.quickAddBtn}</span>
                  </button>
                </div>
              </div>

              {selectedCustomerId ? (
                (() => {
                  const selected = customers.find((c) => c.id === selectedCustomerId);
                  return selected ? (
                    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs dark:border-teal-500/40 dark:bg-teal-500/10">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-teal-950 dark:text-teal-200">
                          {selected.name}
                        </div>
                        <div className="font-mono text-xs text-teal-800 dark:text-teal-300">
                          {selected.phone}
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 font-mono text-xs font-semibold text-teal-900 dark:bg-slate-900 dark:text-teal-300 shrink-0">
                        <Award className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                        <span>{selected.loyaltyPoints} pts</span>
                      </div>
                    </div>
                  ) : null;
                })()
              ) : (
                <div className="mt-2.5 space-y-1.5">
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Phone or name (Walk-in default)..."
                    className="app-input min-h-[38px] w-full text-xs"
                  />
                  {customerSearch.trim().length > 0 && (
                    <div className="max-h-32 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-800">
                      {customers
                        .filter((c) => {
                          if (c.isWalkIn) return false;
                          const q = customerSearch.trim().toLowerCase();
                          const qDigits = q.replace(/\D/g, "");
                          return (
                            c.name.toLowerCase().includes(q) ||
                            c.phone.toLowerCase().includes(q) ||
                            (qDigits.length >= 3 && c.normalizedPhone.includes(qDigits))
                          );
                        })
                        .slice(0, 6)
                        .map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setSelectedCustomerId(c.id);
                              setPatientName((prev) => prev || c.name);
                              setPatientCnicOrPhone((prev) => prev || c.phone);
                              setCustomerSearch("");
                            }}
                            className="flex w-full items-center justify-between px-3 py-2 text-start text-xs hover:bg-teal-50 dark:hover:bg-teal-500/15"
                          >
                            <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                              {c.name}
                            </span>
                            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                              {c.phone} · {c.loyaltyPoints}pt
                            </span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {quickCustOpen && (
                <form
                  onSubmit={handleQuickCreateCustomer}
                  className="mt-3 grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 dark:border-slate-800 sm:grid-cols-2"
                >
                  <input
                    type="text"
                    required
                    value={quickCustName}
                    onChange={(e) => setQuickCustName(e.target.value)}
                    placeholder="Patient name"
                    className="app-input min-h-[36px] text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={quickCustPhone}
                    onChange={(e) => setQuickCustPhone(e.target.value)}
                    placeholder="0300-1234567"
                    className="app-input min-h-[36px] font-mono text-xs"
                  />
                  <button
                    type="submit"
                    disabled={creatingQuickCust}
                    className="btn-primary sm:col-span-2 min-h-[36px] text-xs"
                  >
                    {creatingQuickCust ? "Saving..." : "Register & Attach"}
                  </button>
                </form>
              )}
            </div>

            {/* Optional Prescription Image Attachment (P2-gated) */}
            {settings?.modulePrescriptionEnabled && (
              <div className="app-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <FileImage className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                    <span>Prescription Photo (JPEG/PNG/WebP, max 5MB)</span>
                  </span>
                  {prescriptionImageUrl && (
                    <button
                      type="button"
                      onClick={() => setPrescriptionImageUrl(null)}
                      className="text-xs font-medium text-red-700 hover:underline dark:text-red-400"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploadingRx}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      setError(null);
                      setUploadingRx(true);
                      try {
                        const fd = new FormData();
                        fd.append("file", file);
                        const res = await apiFetch("/api/prescriptions", {
                          method: "POST",
                          body: fd,
                        });
                        const data = await res.json();
                        if (!res.ok) {
                          setError(data.error || "Failed to upload prescription image.");
                          return;
                        }
                        if (isSafePrescriptionImageUrl(data.url)) {
                          setPrescriptionImageUrl(data.url);
                          setNotice("Prescription image attached securely.");
                        }
                      } catch {
                        setError("Network error uploading prescription image.");
                      } finally {
                        setUploadingRx(false);
                      }
                    }}
                    className="block w-full text-xs text-slate-600 dark:text-slate-300 file:me-2 file:rounded-md file:border file:border-slate-300 file:bg-slate-50 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-slate-700 dark:file:border-slate-700 dark:file:bg-slate-800 dark:file:text-slate-200"
                  />
                  {uploadingRx && (
                    <span className="text-xs text-slate-500 dark:text-slate-400">Uploading...</span>
                  )}
                  {prescriptionImageUrl && isSafePrescriptionImageUrl(prescriptionImageUrl) && (
                    <img
                      src={prescriptionImageUrl}
                      alt="Attached prescription preview"
                      className="h-14 w-14 rounded-lg border border-slate-300 object-cover dark:border-slate-700"
                    />
                  )}
                </div>
              </div>
            )}

            {/* Elevated Checkout & Summary Card */}
            <div className="app-card p-5">
              <div className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">{t.pos.subtotal}</span>
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatPKR(cartSummary.subtotal, { locale: language })}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">{t.pos.itemDiscounts}</span>
                  <span className="font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                    -{formatPKR(cartSummary.itemDiscountTotal, { locale: language })}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor="pos-bill-discount"
                    className="text-slate-600 dark:text-slate-400"
                  >
                    {t.pos.billDiscount}
                  </label>
                  <input
                    id="pos-bill-discount"
                    ref={billDiscountInputRef}
                    type="number"
                    min="0"
                    step="1"
                    value={billDiscount}
                    onChange={(e) => setBillDiscount(e.target.value)}
                    className="app-input min-h-[36px] w-28 text-end font-mono text-xs tabular-nums"
                  />
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">
                    {t.pos.effectiveDiscPct}:{" "}
                    <strong
                      className={`font-mono tabular-nums ${
                        cartSummary.requiresDiscountPin
                          ? "text-amber-700 dark:text-amber-400"
                          : "text-slate-800 dark:text-slate-200"
                      }`}
                    >
                      {cartSummary.effectiveDiscountPct.toFixed(1)}%
                    </strong>
                  </span>
                  <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {t.pos.roleLimitPct}: {cartSummary.roleDiscountLimit}%
                  </span>
                </div>

                {cartSummary.requiresDiscountPin && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs font-medium text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
                    <KeyRound className="h-3.5 w-3.5 shrink-0" />
                    <span>{t.pos.pinOverrideNeeded}</span>
                  </div>
                )}

                {settings?.moduleFbrEnabled && cartSummary.gstAmount > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-400">
                      GST ({cartSummary.gstRatePct}%)
                    </span>
                    <span className="font-mono font-medium text-teal-700 dark:text-teal-400 tabular-nums">
                      +{formatPKR(cartSummary.gstAmount, { locale: language })}
                    </span>
                  </div>
                )}

                <div className="flex items-baseline justify-between border-t border-slate-200 pt-3.5 dark:border-slate-800">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t.pos.netPayable}
                  </span>
                  <span className="font-mono text-3xl font-semibold tracking-tight text-teal-700 dark:text-teal-400 tabular-nums">
                    {formatPKR(cartSummary.netTotal, { locale: language })}
                  </span>
                </div>
              </div>

              {/* Payment Collection */}
              <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {t.pos.paymentSection}
                  </span>
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                    <input
                      ref={splitCheckboxRef}
                      type="checkbox"
                      checked={splitMode}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSplitMode(checked);
                        if (checked && cartSummary.netTotal > 0) {
                          setSplitPayments([
                            {
                              uid: "p1",
                              method: "cash",
                              amount: String(cartSummary.netTotal),
                              tendered: String(cartSummary.netTotal),
                            },
                            { uid: "p2", method: "jazzcash", amount: "0", tendered: "" },
                          ]);
                        }
                      }}
                      className="accent-teal-700"
                    />
                    <span>{t.pos.splitPayment}</span>
                  </label>
                </div>

                {settings?.moduleCreditEnabled && (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs dark:border-amber-500/40 dark:bg-amber-950/30">
                    <label className="flex cursor-pointer items-center justify-between gap-2">
                      <span className="font-semibold text-amber-950 dark:text-amber-200">
                        Credit / Udhaar Bill
                      </span>
                      <input
                        type="checkbox"
                        checked={isCredit}
                        disabled={!selectedCustomerId || selectedCustomerId === "cus-walkin-01"}
                        onChange={(e) => setIsCredit(e.target.checked)}
                        className="h-4 w-4 accent-amber-700"
                      />
                    </label>
                    {!selectedCustomerId || selectedCustomerId === "cus-walkin-01" ? (
                      <div className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                        Attach a registered customer above to enable Udhaar billing.
                      </div>
                    ) : (
                      (() => {
                        const c = customers.find((x) => x.id === selectedCustomerId);
                        const avail = Math.max(0, (c?.creditLimit || 0) - (c?.creditBalance || 0));
                        return (
                          <div className="mt-1 font-mono text-xs text-amber-900 dark:text-amber-200">
                            Due: {formatPKR(c?.creditBalance || 0, { locale: language })} · Avail:{" "}
                            {formatPKR(avail, { locale: language })}
                            {isCredit && " · Enter partial cash paid below (0 for full credit)"}
                          </div>
                        );
                      })()
                    )}
                  </div>
                )}

                {!splitMode ? (
                  <div className="mt-3 space-y-3">
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: "cash", label: "Cash" },
                          { id: "card", label: "Card" },
                          { id: "jazzcash", label: "JazzCash" },
                          { id: "easypaisa", label: "Easypaisa" },
                          { id: "bank_raast", label: "Raast" },
                        ] as const
                      ).map((pm) => (
                        <button
                          key={pm.id}
                          ref={(el) => {
                            paymentMethodButtonRefs.current[pm.id] = el;
                          }}
                          type="button"
                          onClick={() => setPaymentMethod(pm.id)}
                          className={`rounded-lg border px-2 py-2.5 text-xs font-semibold transition-colors ${
                            paymentMethod === pm.id
                              ? "border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-400 dark:bg-teal-500/15 dark:text-teal-300"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-800"
                          }`}
                        >
                          {pm.label}
                        </button>
                      ))}
                    </div>

                    {paymentMethod === "cash" && (
                      <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-800/60">
                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                            {t.pos.cashTendered}
                          </label>
                          <input
                            ref={cashTenderedInputRef}
                            type="number"
                            min="0"
                            step="1"
                            value={cashTendered}
                            onChange={(e) => setCashTendered(e.target.value)}
                            placeholder={String(cartSummary.netTotal)}
                            className="app-input mt-1 min-h-[38px] w-full font-mono text-sm tabular-nums"
                          />
                        </div>
                        <div className="text-end">
                          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            {t.pos.changeDue}
                          </div>
                          <div className="mt-2 font-mono text-lg font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {formatPKR(cashChangeDue, { locale: language })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-3 space-y-2">
                    {splitPayments.map((row) => (
                      <div key={row.uid} className="flex items-center gap-2">
                        <select
                          value={row.method}
                          onChange={(e) =>
                            setSplitPayments((prev) =>
                              prev.map((r) =>
                                r.uid === row.uid
                                  ? { ...r, method: e.target.value as PaymentMethod }
                                  : r
                              )
                            )
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        >
                          <option value="cash">Cash</option>
                          <option value="card">Card</option>
                          <option value="jazzcash">JazzCash</option>
                          <option value="easypaisa">Easypaisa</option>
                          <option value="bank_raast">Bank / Raast</option>
                        </select>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={row.amount}
                          onChange={(e) =>
                            setSplitPayments((prev) =>
                              prev.map((r) =>
                                r.uid === row.uid
                                  ? { ...r, amount: e.target.value, tendered: e.target.value }
                                  : r
                              )
                            )
                          }
                          placeholder="Amount"
                          className="app-input min-h-[36px] w-full font-mono text-xs tabular-nums"
                        />
                        {splitPayments.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSplitPayments((prev) => prev.filter((r) => r.uid !== row.uid))
                            }
                            className="p-1 text-slate-400 hover:text-red-700 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setSplitPayments((prev) => [
                          ...prev,
                          {
                            uid: `p-${Date.now()}`,
                            method: "card",
                            amount: "0",
                            tendered: "",
                          },
                        ])
                      }
                      className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
                    >
                      + {t.pos.addPaymentRow}
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={!activeShift || cartSummary.lines.length === 0 || submittingSale}
                  onClick={() => void executeCheckout()}
                  className="btn-primary mt-5 min-h-[48px] w-full text-sm font-semibold disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
                >
                  <Banknote className="h-4 w-4" />
                  <span>{submittingSale ? t.pos.processingSale : t.pos.completeSaleBtn}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Recent Bills & Void Tab */
        <div className="no-print app-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                type="text"
                value={billSearch}
                onChange={(e) => setBillSearch(e.target.value)}
                placeholder={t.pos.recentBillsPlaceholder}
                className="app-input min-h-[40px] w-full ps-11 pe-3 text-sm"
              />
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Completed bills are permanent and cannot be deleted.
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-start text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 pe-3 text-start">Bill No.</th>
                  <th className="py-2.5 px-3 text-start">Date & Cashier</th>
                  <th className="py-2.5 px-3 text-start">Items / Patient</th>
                  <th className="py-2.5 px-3 text-end">Net Total</th>
                  <th className="py-2.5 px-3 text-start">Status</th>
                  <th className="py-2.5 ps-3 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRecentSales.map((sale) => (
                  <tr
                    key={sale.id}
                    className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="py-3 pe-3 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {sale.billNo}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                        {new Date(sale.createdAt).toLocaleString()}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {sale.cashierName}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="text-slate-800 dark:text-slate-200">
                        {sale.items
                          .map((i) => `${i.productBrandName} (${i.qtySold} ${i.unitLevel})`)
                          .join(", ")}
                      </div>
                      {sale.patientName && (
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          Patient: {sale.patientName} · Rx: {sale.prescriptionRef || "—"}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-end font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatPKR(sale.netTotal, { locale: language })}
                    </td>
                    <td className="py-3 px-3">
                      {sale.status === "voided" ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400">
                          <span className="status-dot bg-red-500" aria-hidden="true" />
                          <span>{t.pos.voidedBadge}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          <span className="status-dot bg-emerald-500" aria-hidden="true" />
                          <span>Completed</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 ps-3 text-end">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setReceiptSale(sale)}
                          className="btn-secondary min-h-[34px] px-3 py-1.5 text-xs"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>{t.pos.reprintBtn}</span>
                        </button>
                        {canVoidBill && sale.status === "completed" && (
                          <button
                            type="button"
                            onClick={() => {
                              setVoidTargetSale(sale);
                              setVoidReasonInput("");
                            }}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-500/40 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>{t.pos.voidBtn}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Discount Owner PIN Override Modal */}
      <OwnerPinModal
        open={discountPinModalOpen}
        actionName="POS_DISCOUNT_LIMIT_OVERRIDE"
        entityType="sale"
        onClose={() => setDiscountPinModalOpen(false)}
        onVerifyWithPin={async (pin, reason) => {
          const result = await executeCheckout(pin, reason);
          if (result.ok) setDiscountPinModalOpen(false);
          return result;
        }}
      />

      {/* Void Bill Reason Dialog (Direct for Owner, PIN modal for Pharmacist) */}
      {voidTargetSale && !voidPinModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <Receipt className="h-4 w-4 text-red-700 dark:text-red-400" />
              <span>
                {t.pos.voidBtn} · {voidTargetSale.billNo}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {t.pos.voidReasonPrompt}
            </p>
            <textarea
              rows={2}
              value={voidReasonInput}
              onChange={(e) => setVoidReasonInput(e.target.value)}
              placeholder="e.g., Wrong dosage dispensed before customer left counter"
              className="mt-3 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVoidTargetSale(null)}
                className="btn-secondary min-h-[38px] px-3.5 text-xs"
              >
                {t.users.cancel}
              </button>
              <button
                type="button"
                disabled={voidReasonInput.trim().length < 3}
                onClick={async () => {
                  if (canVoidDirectly) {
                    const res = await handleConfirmVoid(voidTargetSale, voidReasonInput);
                    if (!res.ok && res.error) setError(res.error);
                  } else {
                    setVoidPinModalOpen(true);
                  }
                }}
                className="btn-danger min-h-[38px] px-4 text-xs disabled:opacity-50"
              >
                {canVoidDirectly ? t.pos.voidBtn : t.pos.continueWithOwnerPin}
              </button>
            </div>
          </div>
        </div>
      )}

      <OwnerPinModal
        open={Boolean(voidTargetSale && voidPinModalOpen)}
        actionName={`VOID_BILL_${voidTargetSale?.billNo || ""}`}
        entityType="sale"
        entityId={voidTargetSale?.id}
        onClose={() => {
          setVoidPinModalOpen(false);
          setVoidTargetSale(null);
        }}
        onVerifyWithPin={async (pin, reason) => {
          if (!voidTargetSale) return { ok: false, error: "No bill selected." };
          const combinedReason = voidReasonInput.trim()
            ? `${voidReasonInput.trim()} (${reason})`
            : reason;
          return handleConfirmVoid(voidTargetSale, combinedReason, pin);
        }}
      />

      {/* Hold Bill Modal (F6) */}
      {holdModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                <PauseCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <span>{t.heldBills.holdBtn}</span>
              </div>
              <button
                type="button"
                onClick={() => setHoldModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Saves {cartSummary.lines.length} line(s) (
              {formatPKR(cartSummary.netTotal, { locale: language })}) without deducting stock.
            </p>
            <input
              type="text"
              autoFocus
              value={holdLabelInput}
              onChange={(e) => setHoldLabelInput(e.target.value)}
              placeholder={t.heldBills.labelPlaceholder}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleHoldCurrentBill();
                }
              }}
              className="app-input mt-3 w-full"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setHoldModalOpen(false)}
                className="btn-secondary min-h-[38px] px-3.5 text-xs"
              >
                {t.users.cancel}
              </button>
              <button
                type="button"
                disabled={holdingBill}
                onClick={() => void handleHoldCurrentBill()}
                className="inline-flex min-h-[38px] items-center justify-center rounded-lg bg-amber-600 px-4 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {holdingBill ? "Saving..." : t.heldBills.confirmHoldBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Held Bills Queue Drawer / Modal (F7) */}
      {heldDrawerOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-xl dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                <FolderClock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <span>
                  {t.heldBills.modalTitle} ({heldBills.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setHeldDrawerOpen(false);
                  setDiscardConfirmId(null);
                }}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                aria-label="Close held bills drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {heldBills.length === 0 ? (
                <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                  {t.heldBills.empty}
                </p>
              ) : (
                heldBills.map((hb) => (
                  <div
                    key={hb.id}
                    className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-800/60"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-teal-700 dark:text-teal-400">
                            {hb.holdNo}
                          </span>
                          <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {hb.label}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {hb.items.length} line(s) · By {hb.heldByName} ·{" "}
                          {hb.createdAt.slice(11, 16)}
                        </div>
                      </div>
                      <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                        {formatPKR(hb.estimatedTotal, { locale: language })}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {hb.items.map((i) => `${i.brandName} ×${i.qty} ${i.unitLevel}`).join(", ")}
                    </div>

                    {discardConfirmId === hb.id ? (
                      <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-200">
                        <p>{t.heldBills.discardConfirm}</p>
                        <div className="mt-2 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setDiscardConfirmId(null)}
                            className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs"
                          >
                            {t.users.cancel}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDiscardHeldBill(hb.id)}
                            className="btn-danger min-h-[32px] px-2.5 py-1 text-xs"
                          >
                            Confirm Discard
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setDiscardConfirmId(hb.id)}
                          className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-500/40 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
                        >
                          {t.heldBills.discardBtn}
                        </button>
                        <button
                          type="button"
                          disabled={resumingBillId === hb.id}
                          onClick={() => void handleResumeHeldBill(hb.id)}
                          className="btn-primary min-h-[32px] px-3 py-1 text-xs"
                        >
                          <PlayCircle className="h-3.5 w-3.5" />
                          <span>
                            {resumingBillId === hb.id ? "Checking..." : t.heldBills.resumeBtn}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Thermal Receipt Modal (stays strictly white paper inside preview) */}
      <ThermalReceiptModal sale={receiptSale} onClose={() => setReceiptSale(null)} />
    </div>
  );
}
