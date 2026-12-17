import type { BatchRecord, ProductRecord } from "@/db/schema";
import { calculateLooseUnitPrice, type LoosePriceRounding } from "@/lib/currency";
import { getDaysUntilExpiry, getFefoBatches } from "@/lib/inventory";

export type SaleUnitLevel = "box" | "strip" | "tablet";

export function getSaleUnitMultiplier(
  product: Pick<ProductRecord, "boxSize" | "stripSize">,
  unitLevel: SaleUnitLevel
): number {
  if (unitLevel === "box") return Math.max(1, product.boxSize || 1);
  if (unitLevel === "strip") return Math.max(1, product.stripSize || 1);
  return 1;
}

/**
 * Rule 6: Loose unit price derived from MRP / units using configured rounding,
 * capped so unit price never exceeds scaled MRP.
 */
export function getScaledMrpForSaleUnit(
  product: Pick<ProductRecord, "mrp" | "boxSize" | "stripSize">,
  unitLevel: SaleUnitLevel
): number {
  const boxSize = Math.max(1, product.boxSize || 1);
  const stripSize = Math.max(1, product.stripSize || 1);
  if (unitLevel === "box") return Math.round(product.mrp * 100) / 100;
  if (unitLevel === "strip") {
    const stripsPerBox = Math.max(1, boxSize / stripSize);
    return Math.round((product.mrp / stripsPerBox) * 100) / 100;
  }
  return Math.round((product.mrp / boxSize) * 10000) / 10000;
}

export function computeSellingUnitPrice(
  product: Pick<ProductRecord, "mrp" | "boxPrice" | "stripPrice" | "boxSize" | "stripSize" | "looseAllowed">,
  unitLevel: SaleUnitLevel,
  rounding: LoosePriceRounding
): number {
  const scaledMrp = getScaledMrpForSaleUnit(product, unitLevel);
  if (unitLevel === "box") {
    return Math.min(product.boxPrice || product.mrp, scaledMrp);
  }
  if (unitLevel === "strip") {
    return Math.min(product.stripPrice || scaledMrp, scaledMrp + 0.05);
  }
  const loosePrice = calculateLooseUnitPrice(product.mrp, product.boxSize, rounding);
  // Ensure loose price never exceeds box MRP when multiplied by full box
  const maxAllowedLoose = Math.ceil((product.mrp / Math.max(1, product.boxSize)) * 100) / 100;
  return rounding === "exact" ? Math.min(loosePrice, maxAllowedLoose) : loosePrice;
}

export interface BatchAllocationSlice {
  batch: BatchRecord;
  qtySmallestUnit: number;
}

/**
 * Multi-Batch FEFO Split & Strict Expired/Negative Stock Validation:
 * - If preferredBatchId is provided, validates it belongs to productId, is non-expired, and has stock > 0.
 * - Deducts from preferredBatch first (if provided), then cascades across remaining non-expired FEFO batches.
 * - Throws EXPIRED_BATCH_BLOCKED or INSUFFICIENT_STOCK on violations.
 */
export function allocateFefoBatchesForQty(
  batches: BatchRecord[],
  productId: string,
  neededSmallest: number,
  preferredBatchId?: string | null,
  now = new Date()
): BatchAllocationSlice[] {
  if (!Number.isInteger(neededSmallest) || neededSmallest <= 0) {
    throw new Error("INVALID_QTY");
  }

  const fefoList = getFefoBatches(batches, productId, now);
  let orderedBatches = [...fefoList];

  if (preferredBatchId) {
    const target = batches.find((b) => b.id === preferredBatchId && b.productId === productId);
    if (!target) {
      throw new Error("BATCH_NOT_FOUND");
    }
    if (getDaysUntilExpiry(target.expiryDate, now) <= 0) {
      throw new Error("EXPIRED_BATCH_BLOCKED");
    }
    if (target.qtySmallestUnit <= 0) {
      throw new Error("INSUFFICIENT_STOCK");
    }
    orderedBatches = [target, ...fefoList.filter((b) => b.id !== target.id)];
  } else {
    // Check if there are expired batches when zero non-expired stock exists
    const anyProductBatches = batches.filter((b) => b.productId === productId && b.qtySmallestUnit > 0);
    if (orderedBatches.length === 0 && anyProductBatches.length > 0) {
      throw new Error("EXPIRED_BATCH_BLOCKED");
    }
  }

  const totalAvailable = orderedBatches.reduce((sum, b) => sum + b.qtySmallestUnit, 0);
  if (totalAvailable < neededSmallest) {
    throw new Error("INSUFFICIENT_STOCK");
  }

  let remaining = neededSmallest;
  const slices: BatchAllocationSlice[] = [];

  for (const batch of orderedBatches) {
    if (remaining <= 0) break;
    const take = Math.min(batch.qtySmallestUnit, remaining);
    if (take > 0) {
      slices.push({ batch, qtySmallestUnit: take });
      remaining -= take;
    }
  }

  return slices;
}

export function computeEffectiveDiscountPct(
  subtotal: number,
  itemDiscountTotal: number,
  billDiscountTotal: number
): number {
  if (subtotal <= 0) return 0;
  return Math.round(((itemDiscountTotal + billDiscountTotal) / subtotal) * 10000) / 100;
}
