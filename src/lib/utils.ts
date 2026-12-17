import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatMedicineLabel(
  brandName: string,
  strength?: string | null
): string {
  const brand = (brandName || "").trim();
  const str = (strength || "").trim();
  if (!str) return brand;
  if (!brand) return str;
  if (brand.toLowerCase().includes(str.toLowerCase())) {
    return brand;
  }
  return `${brand} ${str}`;
}
