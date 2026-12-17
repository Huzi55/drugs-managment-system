import type { ProductRecord } from "@/db/schema";

export type PurchaseUnitLevel = "box" | "strip" | "tablet";

export function getUnitMultiplier(
  product: Pick<ProductRecord, "boxSize" | "stripSize">,
  unitLevel: PurchaseUnitLevel
): number {
  if (unitLevel === "box") return Math.max(1, product.boxSize || 1);
  if (unitLevel === "strip") return Math.max(1, product.stripSize || 1);
  return 1;
}

/**
 * Business Rule #7:
 * bonus_adjusted_cost = (Total Paid - Trade Discount) / (Paid Qty + Bonus Qty)
 * Calculated per smallest unit (tablet/capsule/pack/bottle).
 */
export function calculateBonusAdjustedLine(input: {
  paidQty: number;
  bonusQty: number;
  unitLevel: PurchaseUnitLevel;
  rate: number;
  tradeDiscountPct: number;
  product: Pick<ProductRecord, "boxSize" | "stripSize">;
}): {
  paidQtySmallest: number;
  bonusQtySmallest: number;
  totalUnitsSmallest: number;
  grossAmount: number;
  discountAmount: number;
  netLineAmount: number;
  bonusAdjustedCost: number;
} {
  const multiplier = getUnitMultiplier(input.product, input.unitLevel);
  const paidQty = Math.max(0, Math.floor(input.paidQty));
  const bonusQty = Math.max(0, Math.floor(input.bonusQty));
  const rate = Math.max(0, input.rate);
  const discPct = Math.min(Math.max(0, input.tradeDiscountPct), 100);

  const paidQtySmallest = paidQty * multiplier;
  const bonusQtySmallest = bonusQty * multiplier;
  const totalUnitsSmallest = paidQtySmallest + bonusQtySmallest;

  const grossAmount = Math.round(paidQty * rate * 100) / 100;
  const discountAmount = Math.round(grossAmount * (discPct / 100) * 100) / 100;
  const netLineAmount = Math.round((grossAmount - discountAmount) * 100) / 100;

  const bonusAdjustedCost =
    totalUnitsSmallest > 0
      ? Math.round((netLineAmount / totalUnitsSmallest) * 10000) / 10000
      : 0;

  return {
    paidQtySmallest,
    bonusQtySmallest,
    totalUnitsSmallest,
    grossAmount,
    discountAmount,
    netLineAmount,
    bonusAdjustedCost,
  };
}

export function calculateDueDate(invoiceDate: string, creditDays: number): string {
  const base = new Date(`${invoiceDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) {
    const fallback = new Date();
    fallback.setUTCDate(fallback.getUTCDate() + Math.max(0, Math.floor(creditDays)));
    return fallback.toISOString().slice(0, 10);
  }
  base.setUTCDate(base.getUTCDate() + Math.max(0, Math.floor(creditDays)));
  return base.toISOString().slice(0, 10);
}

export type DueReminderStatus = "overdue" | "due_today" | "due_soon" | "upcoming" | "paid";

export function classifyInvoiceDueStatus(
  dueDateStr: string,
  outstandingAmount: number,
  now = new Date()
): { status: DueReminderStatus; daysDelta: number } {
  if (outstandingAmount <= 0.01) {
    return { status: "paid", daysDelta: 0 };
  }
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const parsed = new Date(`${dueDateStr.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return { status: "upcoming", daysDelta: 999 };
  }
  const dueUtc = Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
  const daysDelta = Math.floor((dueUtc - todayUtc) / 86400000);

  if (daysDelta < 0) return { status: "overdue", daysDelta };
  if (daysDelta === 0) return { status: "due_today", daysDelta };
  if (daysDelta <= 3) return { status: "due_soon", daysDelta };
  return { status: "upcoming", daysDelta };
}
