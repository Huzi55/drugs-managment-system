import type { BatchRecord, PaymentMethod, ProductRecord } from "@/db/schema";

export type HeldCartUnitLevel = "box" | "strip" | "tablet";

export interface HeldCartLineInput {
  productId: string;
  brandName: string;
  genericFormula?: string;
  strength?: string;
  baseUnit?: string;
  unitLevel: HeldCartUnitLevel;
  qty: number;
  unitPrice: number;
  itemDiscount: number;
  stripSize: number;
  boxSize: number;
  isControlled?: boolean;
  rxRequired?: boolean;
  preferredBatchId?: string | null;
}

export interface HeldBillValidationResult {
  items: HeldCartLineInput[];
  warnings: string[];
  droppedCount: number;
}

export interface OwnerDailySummaryData {
  date: string;
  shopName: string;
  salesCount: number;
  grossSales: number;
  discountTotal: number;
  netSales: number;
  costOfGoodsSold: number;
  grossProfit: number;
  grossMarginPct: number;
  paymentBreakdown: Record<PaymentMethod, number>;
  returnsCount: number;
  returnsTotal: number;
  voidsCount: number;
  voidsTotal: number;
  shiftCashDifference: number | null;
  shiftsCount: number;
  nearExpiryCount: number;
  expiredBatchCount: number;
  lowStockCount: number;
  overduePayablesTotal: number;
  overduePayablesCount: number;
  duePayablesTotal: number;
  duePayablesCount: number;
  whatsappStatus: {
    enabled: boolean;
    ownerNumber: string | null;
    reportTime: string;
    lastStatus: "pending" | "sent" | "failed" | "none";
    lastSentAt: string | null;
    lastError: string | null;
    attempts: number;
  };
}

export const WALKIN_CUSTOMER_ID = "cus-walkin-01";
export const WHATSAPP_RETRY_COOLDOWN_MS = 20 * 60 * 1000;

export function normalizePhoneNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("0092") && digits.length >= 13) {
    return "0" + digits.slice(4);
  }
  if (digits.startsWith("92") && digits.length >= 12) {
    return "0" + digits.slice(2);
  }
  return digits;
}

export function matchesPhoneQuery(phone: string, query: string): boolean {
  const qNorm = normalizePhoneNumber(query);
  if (!qNorm) return false;
  const pNorm = normalizePhoneNumber(phone);
  return pNorm.includes(qNorm) || qNorm.includes(pNorm);
}

export function isValidWhatsappRecipient(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const cleaned = raw.trim().replace(/[\s\-()]/g, "");
  return /^\+?\d{10,15}$/.test(cleaned);
}

export function normalizeWhatsappRecipient(raw: string): string {
  const cleaned = raw.trim().replace(/[\s\-()]/g, "");
  const digits = cleaned.replace(/^\+/, "");
  if (digits.startsWith("0") && digits.length === 11) {
    return `92${digits.slice(1)}`;
  }
  return digits;
}

export function calculateLoyaltyPointsEarned(
  netTotal: number,
  pointsPer100Pkr: number,
  isWalkIn: boolean
): number {
  if (isWalkIn) return 0;
  if (!Number.isFinite(netTotal) || netTotal <= 0) return 0;
  if (!Number.isFinite(pointsPer100Pkr) || pointsPer100Pkr <= 0) return 0;
  return Math.floor(netTotal / 100) * Math.floor(pointsPer100Pkr);
}

export function calculateLoyaltyPointsReversed(
  refundAmount: number,
  originalNetTotal: number,
  pointsPer100Pkr: number,
  isWalkIn: boolean
): number {
  if (isWalkIn) return 0;
  if (!Number.isFinite(refundAmount) || refundAmount <= 0) return 0;
  if (!Number.isFinite(originalNetTotal) || originalNetTotal <= 0) return 0;
  const originalEarned = calculateLoyaltyPointsEarned(originalNetTotal, pointsPer100Pkr, false);
  if (originalEarned <= 0) return 0;
  const ratio = Math.min(1, refundAmount / originalNetTotal);
  return Math.round(originalEarned * ratio);
}

export function computeSmallestUnits(
  qty: number,
  unitLevel: HeldCartUnitLevel,
  stripSize: number,
  boxSize: number
): number {
  const safeQty = Math.max(0, Math.floor(qty));
  if (unitLevel === "box") return safeQty * Math.max(1, boxSize);
  if (unitLevel === "strip") return safeQty * Math.max(1, stripSize);
  return safeQty;
}

export function getUnitMultiplier(
  unitLevel: HeldCartUnitLevel,
  stripSize: number,
  boxSize: number
): number {
  if (unitLevel === "box") return Math.max(1, boxSize);
  if (unitLevel === "strip") return Math.max(1, stripSize);
  return 1;
}

export function validateHeldBillCartItems(
  cartLines: HeldCartLineInput[],
  products: Array<
    Pick<ProductRecord, "id" | "brandName" | "isActive" | "stripSize" | "boxSize"> & {
      looseAllowed?: boolean;
    }
  >,
  batches: Pick<BatchRecord, "id" | "productId" | "qtySmallestUnit" | "expiryDate">[],
  todayIsoDate: string
): HeldBillValidationResult {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const warnings: string[] = [];
  const validItems: HeldCartLineInput[] = [];
  let droppedCount = 0;

  // Track already-allocated smallest units per product across multiple cart lines
  const allocatedByProduct = new Map<string, number>();

  for (const line of cartLines) {
    const product = productMap.get(line.productId);
    if (!product || !product.isActive) {
      droppedCount += 1;
      warnings.push(`${line.brandName || "Unknown item"} is no longer active and was removed.`);
      continue;
    }

    const sellableBatches = batches
      .filter(
        (b) =>
          b.productId === line.productId &&
          b.qtySmallestUnit > 0 &&
          b.expiryDate >= todayIsoDate
      )
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

    const totalSellableSmallest = sellableBatches.reduce((sum, b) => sum + b.qtySmallestUnit, 0);
    const alreadyAllocated = allocatedByProduct.get(line.productId) ?? 0;
    const availableSmallest = Math.max(0, totalSellableSmallest - alreadyAllocated);

    const hasExpiredOnly =
      totalSellableSmallest === 0 &&
      batches.some(
        (b) =>
          b.productId === line.productId &&
          b.qtySmallestUnit > 0 &&
          b.expiryDate < todayIsoDate
      );

    if (availableSmallest <= 0) {
      droppedCount += 1;
      warnings.push(
        hasExpiredOnly
          ? `${product.brandName} has only expired stock remaining and was removed.`
          : `${product.brandName} is out of sellable stock and was removed.`
      );
      continue;
    }

    const stripSize = Math.max(1, product.stripSize || line.stripSize || 10);
    const boxSize = Math.max(1, product.boxSize || line.boxSize || 100);
    const multiplier = getUnitMultiplier(line.unitLevel, stripSize, boxSize);
    const requestedQty = Math.max(1, Math.floor(line.qty || 1));
    const requestedSmallest = requestedQty * multiplier;

    const preferredSellable = line.preferredBatchId
      ? sellableBatches.find((b) => b.id === line.preferredBatchId)
      : undefined;

    let resolvedPreferredBatchId: string | null = sellableBatches[0]?.id ?? null;
    if (line.preferredBatchId) {
      if (preferredSellable) {
        resolvedPreferredBatchId = preferredSellable.id;
      } else {
        const preferredAny = batches.find(
          (b) => b.id === line.preferredBatchId && b.productId === line.productId
        );
        if (preferredAny && preferredAny.expiryDate < todayIsoDate) {
          warnings.push(
            `${product.brandName}: previously selected batch expired; switched to FEFO batch.`
          );
        } else {
          warnings.push(
            `${product.brandName}: previously selected batch is unavailable or empty; switched to FEFO batch.`
          );
        }
      }
    }

    if (requestedSmallest <= availableSmallest) {
      allocatedByProduct.set(line.productId, alreadyAllocated + requestedSmallest);
      if (preferredSellable && preferredSellable.qtySmallestUnit < requestedSmallest) {
        warnings.push(
          `${product.brandName}: selected batch has ${preferredSellable.qtySmallestUnit} unit(s); remaining will split across FEFO batches.`
        );
      }
      validItems.push({
        ...line,
        stripSize,
        boxSize,
        qty: requestedQty,
        preferredBatchId: resolvedPreferredBatchId,
      });
    } else {
      const maxUnitsAtLevel = Math.floor(availableSmallest / multiplier);
      if (maxUnitsAtLevel >= 1) {
        allocatedByProduct.set(line.productId, alreadyAllocated + maxUnitsAtLevel * multiplier);
        warnings.push(
          `${product.brandName} quantity reduced from ${requestedQty} to ${maxUnitsAtLevel} ${line.unitLevel}(s) due to live stock.`
        );
        validItems.push({
          ...line,
          stripSize,
          boxSize,
          qty: maxUnitsAtLevel,
          itemDiscount:
            requestedQty > 0
              ? Number(((line.itemDiscount * maxUnitsAtLevel) / requestedQty).toFixed(2))
              : 0,
          preferredBatchId: resolvedPreferredBatchId,
        });
      } else if (product.looseAllowed === false) {
        droppedCount += 1;
        warnings.push(
          `${product.brandName} has only ${availableSmallest} unit(s) left and loose sales are not allowed; removed from cart.`
        );
      } else {
        // Fallback to smallest unit (tablet) when loose sales are permitted
        allocatedByProduct.set(line.productId, alreadyAllocated + availableSmallest);
        warnings.push(
          `${product.brandName} switched to ${availableSmallest} loose unit(s) due to low live stock.`
        );
        validItems.push({
          ...line,
          unitLevel: "tablet",
          stripSize,
          boxSize,
          qty: availableSmallest,
          itemDiscount: 0,
          preferredBatchId: resolvedPreferredBatchId,
        });
      }
    }
  }

  return { items: validItems, warnings, droppedCount };
}

export function getPharmacyDateParts(
  timeZone = process.env.PHARMACY_TIMEZONE || "Asia/Karachi",
  now: Date = new Date()
): { date: string; timeHHMM: string } {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const parts = formatter.formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    const year = get("year");
    const month = get("month");
    const day = get("day");
    const hourRaw = get("hour");
    const hour = hourRaw === "24" ? "00" : hourRaw.padStart(2, "0");
    const minute = get("minute").padStart(2, "0");
    return {
      date: `${year}-${month}-${day}`,
      timeHHMM: `${hour}:${minute}`,
    };
  } catch {
    const iso = now.toISOString();
    return {
      date: iso.slice(0, 10),
      timeHHMM: iso.slice(11, 16),
    };
  }
}

export function isValidHHMM(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim());
}

export function isPastScheduledReportTime(currentHHMM: string, targetHHMM: string): boolean {
  if (!isValidHHMM(currentHHMM) || !isValidHHMM(targetHHMM)) return false;
  return currentHHMM >= targetHHMM;
}

export function formatOwnerDailySummaryWhatsAppText(summary: OwnerDailySummaryData): string {
  const fmt = (n: number) =>
    `PKR ${Math.round(n).toLocaleString("en-PK")}`;

  const cashDiffText =
    summary.shiftCashDifference === null
      ? "No closed/active shift diff"
      : `${summary.shiftCashDifference >= 0 ? "+" : ""}${fmt(summary.shiftCashDifference)}`;

  const lines = [
    `*${summary.shopName} - Day-End Report (${summary.date})*`,
    `Net Sales: ${fmt(summary.netSales)} (${summary.salesCount} bills)`,
    `Gross Profit: ${fmt(summary.grossProfit)} (${summary.grossMarginPct.toFixed(1)}% margin)`,
    `Discounts: ${fmt(summary.discountTotal)}`,
    ``,
    `*Payments*`,
    `Cash: ${fmt(summary.paymentBreakdown.cash)}`,
    `Card: ${fmt(summary.paymentBreakdown.card)}`,
    `JazzCash: ${fmt(summary.paymentBreakdown.jazzcash)}`,
    `Easypaisa: ${fmt(summary.paymentBreakdown.easypaisa)}`,
    `Bank/Raast: ${fmt(summary.paymentBreakdown.bank_raast)}`,
    ``,
    `Shift Cash Variance: ${cashDiffText}`,
    `Returns: ${summary.returnsCount} (${fmt(summary.returnsTotal)}) | Voids: ${summary.voidsCount} (${fmt(summary.voidsTotal)})`,
    `Near-Expiry: ${summary.nearExpiryCount} | Expired: ${summary.expiredBatchCount} | Low Stock: ${summary.lowStockCount}`,
    `Supplier Overdue: ${fmt(summary.overduePayablesTotal)} (${summary.overduePayablesCount}) | Due: ${fmt(summary.duePayablesTotal)} (${summary.duePayablesCount})`,
  ];
  return lines.join("\n");
}
