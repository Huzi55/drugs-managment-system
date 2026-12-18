import fs from "fs";
import net from "net";
import os from "os";
import path from "path";
import { execFile } from "child_process";

export const PRINTER_MODES = [
  "browser",
  "escpos_network",
  "escpos_windows_share",
  "electron_ipc",
] as const;

export type PrinterMode = (typeof PRINTER_MODES)[number];

export interface EscPosReceiptItem {
  brandName: string;
  strength?: string | null;
  qtySold: number;
  unitLevel: string;
  unitPrice: number;
  itemDiscount?: number;
  batchNo: string;
  expiryDate: string;
}

export interface EscPosReceiptPayment {
  method: string;
  amount: number;
  tenderedAmount?: number;
  changeAmount?: number;
}

export interface EscPosReceiptInput {
  shopName: string;
  address: string;
  phone: string;
  drugSaleLicenseNo: string;
  ntn?: string | null;
  pharmacistLicenseNo?: string | null;
  billNo: string;
  createdAt: string;
  cashierName: string;
  status?: "completed" | "voided";
  voidReason?: string | null;
  patientName?: string | null;
  doctorName?: string | null;
  prescriptionRef?: string | null;
  items: EscPosReceiptItem[];
  subtotal: number;
  discountTotal: number;
  netTotal: number;
  payments: EscPosReceiptPayment[];
  returnPolicyDays: number;
  openDrawer?: boolean;
  fbrInvoiceNo?: string | null;
  gstAmount?: number;
  isCredit?: boolean;
}

// Standard ESC/POS command sequences
export const ESC_POS_INIT = Buffer.from([0x1b, 0x40]); // ESC @
export const ESC_POS_ALIGN_LEFT = Buffer.from([0x1b, 0x61, 0x00]); // ESC a 0
export const ESC_POS_ALIGN_CENTER = Buffer.from([0x1b, 0x61, 0x01]); // ESC a 1
export const ESC_POS_BOLD_ON = Buffer.from([0x1b, 0x45, 0x01]); // ESC E 1
export const ESC_POS_BOLD_OFF = Buffer.from([0x1b, 0x45, 0x00]); // ESC E 0
export const ESC_POS_PARTIAL_CUT = Buffer.from([0x1d, 0x56, 0x42, 0x00]); // GS V B 0
// Standard RJ11 Cash Drawer kick pulse: ESC p m t1 t2 (pin 2, 50ms ON, 500ms OFF)
export const RJ11_DRAWER_KICK_PULSE = Buffer.from([0x1b, 0x70, 0x00, 0x19, 0xfa]);

const WINDOWS_PRINTER_NAME_REGEX = /^[a-zA-Z0-9 _.-]{1,128}$/;
const NETWORK_HOST_REGEX = /^[a-zA-Z0-9.-]{1,253}$/;

export function isValidPrinterMode(value: unknown): value is PrinterMode {
  return typeof value === "string" && (PRINTER_MODES as readonly string[]).includes(value);
}

export function isValidPrinterPort(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 65535;
}

export function isValidWindowsPrinterName(name: string): boolean {
  const trimmed = name.trim();
  return WINDOWS_PRINTER_NAME_REGEX.test(trimmed) && !trimmed.includes("..");
}

export function isValidPrinterHost(host: string): boolean {
  const trimmed = host.trim();
  if (!trimmed || trimmed.includes("..")) return false;
  return NETWORK_HOST_REGEX.test(trimmed);
}

function toAscii(text: string): string {
  return String(text ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^\x20-\x7e]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wrapText(text: string, width: number): string[] {
  const clean = toAscii(text);
  if (!clean) return [];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (word.length > width) {
      if (current) {
        lines.push(current);
        current = "";
      }
      for (let i = 0; i < word.length; i += width) {
        lines.push(word.slice(i, i + width));
      }
      continue;
    }
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= width) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function formatPair(left: string, right: string, width: number): string {
  const l = toAscii(left);
  const r = toAscii(right);
  if (r.length >= width) return r.slice(0, width);
  const maxLeft = Math.max(0, width - r.length - 1);
  const trimmedLeft = l.length > maxLeft ? l.slice(0, maxLeft) : l;
  const spaces = Math.max(1, width - trimmedLeft.length - r.length);
  return `${trimmedLeft}${" ".repeat(spaces)}${r}`;
}

function fmtAmount(amount: number): string {
  const n = Number.isFinite(amount) ? amount : 0;
  return `Rs ${n.toFixed(2)}`;
}

function lineBuf(text: string): Buffer {
  return Buffer.from(`${text}\n`, "ascii");
}

function formatPaymentLabel(method: string): string {
  const labels: Record<string, string> = {
    cash: "Cash",
    card: "Card",
    jazzcash: "JazzCash",
    easypaisa: "Easypaisa",
    bank_raast: "Bank/Raast",
  };
  return labels[method] || toAscii(method);
}

/**
 * Generates standard ESC/POS binary bytes for 58mm (32-col) or 80mm (48-col)
 * thermal receipt printers. Includes ASCII-safe text only so hardware codepages
 * never output garbled glyphs.
 */
export function buildEscPosReceiptBuffer(
  input: EscPosReceiptInput,
  paperSize: "58mm" | "80mm" = "80mm"
): Buffer {
  const width = paperSize === "58mm" ? 32 : 48;
  const sep = "-".repeat(width);
  const chunks: Buffer[] = [];

  chunks.push(ESC_POS_INIT);

  // Header
  chunks.push(ESC_POS_ALIGN_CENTER);
  chunks.push(ESC_POS_BOLD_ON);
  for (const l of wrapText(input.shopName.toUpperCase(), width)) {
    chunks.push(lineBuf(l));
  }
  chunks.push(ESC_POS_BOLD_OFF);
  for (const l of wrapText(input.address, width)) {
    chunks.push(lineBuf(l));
  }
  chunks.push(lineBuf(toAscii(`Tel: ${input.phone}`)));
  const licenseLine = input.ntn
    ? `DSL: ${input.drugSaleLicenseNo} | NTN: ${input.ntn}`
    : `DSL: ${input.drugSaleLicenseNo}`;
  for (const l of wrapText(licenseLine, width)) {
    chunks.push(lineBuf(l));
  }
  if (input.pharmacistLicenseNo) {
    chunks.push(lineBuf(toAscii(`Pharmacist Lic: ${input.pharmacistLicenseNo}`)));
  }

  if (input.status === "voided") {
    chunks.push(lineBuf(sep));
    chunks.push(ESC_POS_BOLD_ON);
    chunks.push(lineBuf("*** BILL VOIDED / CANCELLED ***"));
    chunks.push(ESC_POS_BOLD_OFF);
    if (input.voidReason) {
      for (const l of wrapText(input.voidReason, width)) {
        chunks.push(lineBuf(l));
      }
    }
  }

  // Metadata
  chunks.push(ESC_POS_ALIGN_LEFT);
  chunks.push(lineBuf(sep));
  chunks.push(lineBuf(formatPair("Bill No:", input.billNo, width)));
  const dt = new Date(input.createdAt);
  const dateStr = Number.isNaN(dt.getTime())
    ? toAscii(input.createdAt)
    : `${dt.toISOString().slice(0, 10)} ${dt.toISOString().slice(11, 16)}`;
  chunks.push(lineBuf(formatPair("Date:", dateStr, width)));
  chunks.push(lineBuf(formatPair("Cashier:", input.cashierName, width)));
  if (input.patientName) {
    chunks.push(lineBuf(formatPair("Patient:", input.patientName, width)));
  }
  if (input.doctorName) {
    chunks.push(lineBuf(formatPair("Doctor:", input.doctorName, width)));
  }
  if (input.prescriptionRef) {
    chunks.push(lineBuf(formatPair("Rx Ref:", input.prescriptionRef, width)));
  }

  // Line items
  chunks.push(lineBuf(sep));
  chunks.push(ESC_POS_BOLD_ON);
  chunks.push(lineBuf(formatPair("Item / Batch", "Amount", width)));
  chunks.push(ESC_POS_BOLD_OFF);
  chunks.push(lineBuf(sep));

  for (const item of input.items) {
    const gross = item.qtySold * item.unitPrice;
    const disc = item.itemDiscount ?? 0;
    const net = Math.max(0, gross - disc);
    const title = `${item.brandName}${item.strength ? ` ${item.strength}` : ""}`;
    chunks.push(lineBuf(formatPair(title, fmtAmount(net), width)));
    const detailLeft = `${item.qtySold} ${item.unitLevel} x ${item.unitPrice.toFixed(2)} B:${item.batchNo}`;
    const detailRight = `Exp:${item.expiryDate}`;
    chunks.push(lineBuf(formatPair(detailLeft, detailRight, width)));
    if (disc > 0) {
      chunks.push(lineBuf(formatPair("  Line Disc:", `-${fmtAmount(disc)}`, width)));
    }
  }

  // Totals
  chunks.push(lineBuf(sep));
  chunks.push(lineBuf(formatPair("Subtotal:", fmtAmount(input.subtotal), width)));
  if (input.discountTotal > 0) {
    chunks.push(lineBuf(formatPair("Total Discount:", `-${fmtAmount(input.discountTotal)}`, width)));
  }
  if (input.gstAmount && input.gstAmount > 0) {
    chunks.push(lineBuf(formatPair("GST Included:", fmtAmount(input.gstAmount), width)));
  }
  chunks.push(ESC_POS_BOLD_ON);
  chunks.push(lineBuf(formatPair("NET TOTAL:", fmtAmount(input.netTotal), width)));
  chunks.push(ESC_POS_BOLD_OFF);
  if (input.isCredit) {
    chunks.push(lineBuf(formatPair("Bill Type:", "CREDIT / UDHAAR", width)));
  }
  if (input.fbrInvoiceNo) {
    chunks.push(lineBuf(formatPair("FBR Inv:", input.fbrInvoiceNo, width)));
  }

  // Payments
  chunks.push(lineBuf(sep));
  let totalTendered = 0;
  let totalChange = 0;
  for (const p of input.payments) {
    totalTendered += p.tenderedAmount ?? 0;
    totalChange += p.changeAmount ?? 0;
    chunks.push(
      lineBuf(formatPair(`Paid (${formatPaymentLabel(p.method)}):`, fmtAmount(p.amount), width))
    );
  }
  if (totalTendered > 0) {
    chunks.push(lineBuf(formatPair("Tendered:", fmtAmount(totalTendered), width)));
  }
  if (totalChange > 0) {
    chunks.push(ESC_POS_BOLD_ON);
    chunks.push(lineBuf(formatPair("Change Due:", fmtAmount(totalChange), width)));
    chunks.push(ESC_POS_BOLD_OFF);
  }

  // Footer
  chunks.push(lineBuf(sep));
  chunks.push(ESC_POS_ALIGN_CENTER);
  for (const l of wrapText(
    `Return allowed within ${input.returnPolicyDays} days with original receipt.`,
    width
  )) {
    chunks.push(lineBuf(l));
  }
  for (const l of wrapText("DRAP Compliant. Store in a cool, dry place.", width)) {
    chunks.push(lineBuf(l));
  }
  chunks.push(Buffer.from("\n\n\n", "ascii"));
  chunks.push(ESC_POS_PARTIAL_CUT);

  if (input.openDrawer) {
    chunks.push(RJ11_DRAWER_KICK_PULSE);
  }

  return Buffer.concat(chunks);
}

export function buildDrawerKickBuffer(): Buffer {
  return Buffer.concat([ESC_POS_INIT, RJ11_DRAWER_KICK_PULSE]);
}

export async function sendEscPosOverNetwork(
  host: string,
  port: number,
  payload: Buffer,
  timeoutMs = 3000
): Promise<{ ok: boolean; error?: string }> {
  const cleanHost = host.trim();
  if (!isValidPrinterHost(cleanHost)) {
    return { ok: false, error: "Invalid printer host or IP address." };
  }
  if (!isValidPrinterPort(port)) {
    return { ok: false, error: "Printer port must be between 1 and 65535." };
  }

  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (result: { ok: boolean; error?: string }) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(timeoutMs);
    socket.once("timeout", () => {
      finish({ ok: false, error: `Printer connection timed out (${cleanHost}:${port}).` });
    });
    socket.once("error", (err) => {
      finish({ ok: false, error: err.message || "Network printer connection failed." });
    });

    socket.connect(port, cleanHost, () => {
      socket.write(payload, (writeErr) => {
        if (writeErr) {
          finish({ ok: false, error: writeErr.message || "Failed to write to printer socket." });
          return;
        }
        socket.end(() => {
          finish({ ok: true });
        });
      });
    });
  });
}

export async function sendEscPosToWindowsShare(
  printerName: string,
  payload: Buffer
): Promise<{ ok: boolean; error?: string }> {
  const cleanName = printerName.trim();
  if (!isValidWindowsPrinterName(cleanName)) {
    return {
      ok: false,
      error: "Invalid Windows printer name (allowed: letters, numbers, space, _, ., -).",
    };
  }
  if (process.platform !== "win32") {
    return {
      ok: false,
      error: "Windows shared printer dispatch is only available on Windows hosts.",
    };
  }

  const tmpFile = path.join(os.tmpdir(), `medcore-escpos-${Date.now()}-${process.pid}.bin`);
  try {
    fs.writeFileSync(tmpFile, payload);
    const uncTarget = `\\\\127.0.0.1\\${cleanName}`;
    await new Promise<void>((resolve, reject) => {
      execFile(
        "cmd.exe",
        ["/c", "copy", "/b", tmpFile, uncTarget],
        { timeout: 5000, windowsHide: true },
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to spool raw ESC/POS bytes on Windows.",
    };
  } finally {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // Ignore temp file cleanup errors
    }
  }
}
