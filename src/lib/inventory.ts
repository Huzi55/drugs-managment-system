import type { BatchRecord, ExpiryPlanAction, ProductRecord, SettingsRecord } from "@/db/schema";

export type ExpiryStatus = "expired" | "urgent_7d" | "near_15d" | "ok";

export const NON_LOOSE_DOSAGE_FORMS = ["syrup", "suspension", "inhaler", "injection", "drops", "cream", "ointment"] as const;

export function isDosageFormLooseLocked(dosageForm: string): boolean {
  const normalized = dosageForm.trim().toLowerCase();
  return NON_LOOSE_DOSAGE_FORMS.some((f) => normalized.includes(f));
}

export function getDaysUntilExpiry(expiryDateStr: string, now = new Date()): number {
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const parsed = new Date(`${expiryDateStr.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return -999;
  const expUtc = Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
  return Math.floor((expUtc - todayUtc) / 86400000);
}

export function getExpiryStatus(
  expiryDateStr: string,
  settings: Pick<SettingsRecord, "primaryExpiryAlertDays" | "followupExpiryAlertDays">,
  now = new Date()
): ExpiryStatus {
  const days = getDaysUntilExpiry(expiryDateStr, now);
  if (days <= 0) return "expired";
  if (days <= settings.followupExpiryAlertDays) return "urgent_7d";
  if (days <= settings.primaryExpiryAlertDays) return "near_15d";
  return "ok";
}

export function formatPackBreakdown(
  qtySmallestUnit: number,
  product: Pick<ProductRecord, "boxSize" | "stripSize" | "baseUnit" | "dosageForm">
): string {
  const qty = Math.max(0, Math.floor(qtySmallestUnit));
  const boxSize = Math.max(1, product.boxSize || 1);
  const stripSize = Math.max(1, product.stripSize || 1);

  if (boxSize <= 1 && stripSize <= 1) {
    return `${qty} ${product.baseUnit}${qty === 1 ? "" : "s"}`;
  }

  const boxes = Math.floor(qty / boxSize);
  const remAfterBox = qty % boxSize;
  const strips = stripSize > 1 ? Math.floor(remAfterBox / stripSize) : 0;
  const loose = stripSize > 1 ? remAfterBox % stripSize : remAfterBox;

  const parts: string[] = [];
  if (boxes > 0) parts.push(`${boxes}B`);
  if (strips > 0) parts.push(`${strips}S`);
  if (loose > 0 || parts.length === 0) parts.push(`${loose}U`);
  return parts.join(" · ");
}

/**
 * Rule 2 & Rule 3: FEFO batch selection helper (First Expiry, First Out).
 * Automatically excludes expired batches and batches with zero sellable stock.
 */
export function getFefoBatches(
  batches: BatchRecord[],
  productId: string,
  now = new Date()
): BatchRecord[] {
  return batches
    .filter((b) => {
      if (b.productId !== productId) return false;
      if (b.qtySmallestUnit <= 0) return false;
      return getDaysUntilExpiry(b.expiryDate, now) > 0;
    })
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
}

export function suggestExpiryPlanAction(
  daysRemaining: number,
  supplierExpiryReturnDays: number | null | undefined
): ExpiryPlanAction {
  const returnWindow = supplierExpiryReturnDays ?? 30;
  if (daysRemaining > 0 && daysRemaining >= Math.min(returnWindow, 10)) {
    return "return_to_supplier";
  }
  if (daysRemaining > 0 && daysRemaining <= 7) {
    return "discount_sale";
  }
  if (daysRemaining <= 0) {
    return "return_to_supplier";
  }
  return "counter_front";
}
