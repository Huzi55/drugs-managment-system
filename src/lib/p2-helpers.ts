import { isValidWhatsappRecipient, normalizeWhatsappRecipient } from "@/lib/phase2-helpers";

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

const PRESCRIPTION_URL_REGEX =
  /^\/api\/prescriptions\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i;

export function isSafePrescriptionImageUrl(url: string): boolean {
  return PRESCRIPTION_URL_REGEX.test(url.trim());
}

export function computeFbrGst(params: {
  netBeforeTax: number;
  gstRatePct: number;
}): { gstAmount: number; totalWithGst: number } {
  const safeBase = Math.max(0, Number.isFinite(params.netBeforeTax) ? params.netBeforeTax : 0);
  const safeRate = Math.min(25, Math.max(0, Number.isFinite(params.gstRatePct) ? params.gstRatePct : 0));
  if (safeRate <= 0) {
    return { gstAmount: 0, totalWithGst: round2(safeBase) };
  }
  const gstAmount = round2((safeBase * safeRate) / 100);
  return { gstAmount, totalWithGst: round2(safeBase + gstAmount) };
}

export function buildFbrInvoiceNo(params: {
  posId?: string | null;
  billNo: string;
  createdAt: string;
}): string {
  const cleanPos = (params.posId || "POS001")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .slice(0, 12) || "POS001";
  const dateDigits = params.createdAt.slice(0, 10).replace(/-/g, "");
  const billDigits = params.billNo.replace(/[^0-9A-Z]/gi, "").slice(-8).toUpperCase();
  return `FBR-${cleanPos}-${dateDigits}-${billDigits}`;
}

export function buildFbrQrPayload(params: {
  fbrInvoiceNo: string;
  posId?: string | null;
  shopNtn?: string | null;
  netTotal: number;
  gstAmount: number;
  createdAt: string;
}): string {
  const safePos = (params.posId || "POS001").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 20);
  const safeNtn = (params.shopNtn || "NA").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 24);
  return JSON.stringify({
    fbrInv: params.fbrInvoiceNo,
    posId: safePos,
    ntn: safeNtn,
    ts: params.createdAt,
    gst: round2(params.gstAmount),
    total: round2(params.netTotal),
  });
}

export function buildSafeWaMeUrl(phone: string, message: string): string | null {
  if (!isValidWhatsappRecipient(phone)) return null;
  const digits = normalizeWhatsappRecipient(phone);
  if (!/^\d{10,15}$/.test(digits)) return null;
  const safeText = String(message || "").trim().slice(0, 1500);
  return `https://wa.me/${digits}?text=${encodeURIComponent(safeText)}`;
}

export function buildCustomerReceiptMessage(params: {
  shopName: string;
  billNo: string;
  createdAt: string;
  netTotal: number;
  gstAmount?: number;
  isCredit?: boolean;
  fbrInvoiceNo?: string | null;
  items: Array<{ brandName: string; qtySold: number; unitLevel: string; amount: number }>;
  returnPolicyDays: number;
}): string {
  const dateStr = params.createdAt.slice(0, 10);
  const lines = [
    `${params.shopName} — Digital Receipt`,
    `Bill: ${params.billNo} (${dateStr})`,
  ];
  if (params.fbrInvoiceNo) {
    lines.push(`FBR Inv: ${params.fbrInvoiceNo}`);
  }
  lines.push("");
  for (const item of params.items.slice(0, 12)) {
    lines.push(`- ${item.brandName} (${item.qtySold} ${item.unitLevel}): PKR ${item.amount.toFixed(0)}`);
  }
  if (params.items.length > 12) {
    lines.push(`... and ${params.items.length - 12} more item(s)`);
  }
  lines.push("");
  if (params.gstAmount && params.gstAmount > 0) {
    lines.push(`GST Included: PKR ${params.gstAmount.toFixed(2)}`);
  }
  lines.push(`Total: PKR ${params.netTotal.toFixed(2)}${params.isCredit ? " (Credit / Udhaar)" : ""}`);
  lines.push(`Returns accepted within ${params.returnPolicyDays} days with receipt.`);
  return lines.join("\n");
}

export function buildCustomerRefillMessage(params: {
  shopName: string;
  customerName: string;
  meds: string[];
  shopPhone: string;
}): string {
  const medList = params.meds
    .map((m) => m.trim())
    .filter(Boolean)
    .slice(0, 10);
  const lines = [
    `Assalam-o-Alaikum ${params.customerName},`,
    `This is a friendly medicine refill reminder from ${params.shopName}.`,
  ];
  if (medList.length > 0) {
    lines.push("", "Regular medicines on file:");
    for (const m of medList) lines.push(`- ${m}`);
  }
  lines.push("", `Reply or call ${params.shopPhone} to reserve your refill.`);
  return lines.join("\n");
}
