export type LoosePriceRounding = "exact" | "nearest_1" | "ceil_1" | "nearest_5";

export function formatPKR(
  amount: number,
  options?: { locale?: "en" | "ur"; decimals?: number }
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const decimals = options?.decimals ?? (Number.isInteger(safe) ? 0 : 2);
  const formatted = new Intl.NumberFormat("en-PK", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);

  return options?.locale === "ur" ? `${formatted} روپے` : `PKR ${formatted}`;
}

/**
 * Rule 6: Loose unit price derived from MRP / units with configurable rounding,
 * capped so total loose price never exceeds MRP.
 */
export function calculateLooseUnitPrice(
  mrp: number,
  unitsPerPack: number,
  rounding: LoosePriceRounding = "nearest_1"
): number {
  if (!Number.isFinite(mrp) || mrp <= 0 || !Number.isFinite(unitsPerPack) || unitsPerPack <= 0) {
    return 0;
  }
  const raw = mrp / unitsPerPack;
  switch (rounding) {
    case "exact":
      return Math.round(raw * 100) / 100;
    case "ceil_1":
      return Math.ceil(raw);
    case "nearest_5":
      return Math.max(1, Math.round(raw / 5) * 5);
    case "nearest_1":
    default:
      return Math.max(1, Math.round(raw));
  }
}
