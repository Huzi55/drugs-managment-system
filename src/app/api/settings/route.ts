import { NextRequest, NextResponse } from "next/server";
import type { SettingsRecord } from "@/db/schema";
import { appendAuditLog, getSettings, updateSettingsRecord } from "@/db/store";
import { requireAuth, requirePermission } from "@/lib/auth";
import { isValidHHMM, isValidWhatsappRecipient } from "@/lib/phase2-helpers";
import {
  isValidPrinterHost,
  isValidPrinterMode,
  isValidPrinterPort,
  isValidWindowsPrinterName,
} from "@/lib/escpos";
import { isWhatsAppCloudConfigured } from "@/lib/whatsapp-cloud";

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  return NextResponse.json({
    settings: getSettings(),
    whatsappConfigured: isWhatsAppCloudConfigured(),
  });
}

export async function PATCH(req: NextRequest) {
  const guard = requirePermission(req, "system.admin");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const patch: Partial<Omit<SettingsRecord, "id" | "updatedAt">> = {};

  if (typeof body.shopName === "string") {
    const val = body.shopName.trim();
    if (!val) return NextResponse.json({ error: "Shop name cannot be empty." }, { status: 400 });
    patch.shopName = val;
  }
  if (typeof body.address === "string") patch.address = body.address.trim();
  if (typeof body.phone === "string") patch.phone = body.phone.trim();
  if (typeof body.drugSaleLicenseNo === "string") {
    const val = body.drugSaleLicenseNo.trim();
    if (!val) {
      return NextResponse.json({ error: "Drug Sale License No. is mandatory." }, { status: 400 });
    }
    patch.drugSaleLicenseNo = val;
  }
  if (typeof body.ntn === "string" || body.ntn === null) {
    patch.ntn = typeof body.ntn === "string" ? body.ntn.trim() || null : null;
  }

  // Currency stays PKR per operating constraints
  patch.currency = "PKR";

  if (body.primaryExpiryAlertDays !== undefined) {
    const n = Number(body.primaryExpiryAlertDays);
    if (!Number.isInteger(n) || n < 1 || n > 180) {
      return NextResponse.json({ error: "Primary expiry alert days must be 1–180." }, { status: 400 });
    }
    patch.primaryExpiryAlertDays = n;
  }

  if (body.followupExpiryAlertDays !== undefined) {
    const n = Number(body.followupExpiryAlertDays);
    if (!Number.isInteger(n) || n < 1 || n > 90) {
      return NextResponse.json({ error: "Follow-up expiry alert days must be 1–90." }, { status: 400 });
    }
    patch.followupExpiryAlertDays = n;
  }

  const currentSettings = getSettings();
  const nextPrimaryExpiry =
    patch.primaryExpiryAlertDays ?? currentSettings.primaryExpiryAlertDays;
  const nextFollowupExpiry =
    patch.followupExpiryAlertDays ?? currentSettings.followupExpiryAlertDays;
  if (nextFollowupExpiry >= nextPrimaryExpiry) {
    return NextResponse.json(
      {
        error:
          "Follow-up expiry alert days must be strictly less than primary expiry alert days.",
      },
      { status: 400 }
    );
  }

  if (body.returnPolicyDays !== undefined) {
    const n = Number(body.returnPolicyDays);
    if (!Number.isInteger(n) || n < 0 || n > 90) {
      return NextResponse.json({ error: "Return policy days must be 0–90." }, { status: 400 });
    }
    patch.returnPolicyDays = n;
  }

  if (body.maxCashierDiscountPct !== undefined) {
    const n = Number(body.maxCashierDiscountPct);
    if (!Number.isFinite(n) || n < 0 || n > 50) {
      return NextResponse.json({ error: "Max cashier discount must be 0–50%." }, { status: 400 });
    }
    patch.maxCashierDiscountPct = n;
  }

  if (body.maxPharmacistDiscountPct !== undefined) {
    const n = Number(body.maxPharmacistDiscountPct);
    if (!Number.isFinite(n) || n < 0 || n > 50) {
      return NextResponse.json({ error: "Max pharmacist discount must be 0–50%." }, { status: 400 });
    }
    patch.maxPharmacistDiscountPct = n;
  }

  if (
    body.loosePriceRounding === "exact" ||
    body.loosePriceRounding === "nearest_1" ||
    body.loosePriceRounding === "ceil_1" ||
    body.loosePriceRounding === "nearest_5"
  ) {
    patch.loosePriceRounding = body.loosePriceRounding;
  }

  if (body.receiptSize === "58mm" || body.receiptSize === "80mm") {
    patch.receiptSize = body.receiptSize;
  }

  if (body.defaultLanguage === "en" || body.defaultLanguage === "ur") {
    patch.defaultLanguage = body.defaultLanguage;
  }

  if (typeof body.moduleFbrEnabled === "boolean") {
    patch.moduleFbrEnabled = body.moduleFbrEnabled;
  }
  if (typeof body.modulePrescriptionEnabled === "boolean") {
    patch.modulePrescriptionEnabled = body.modulePrescriptionEnabled;
  }
  if (typeof body.moduleCreditEnabled === "boolean") {
    patch.moduleCreditEnabled = body.moduleCreditEnabled;
  }

  if (typeof body.fbrPosId === "string" || body.fbrPosId === null) {
    const rawPosId = typeof body.fbrPosId === "string" ? body.fbrPosId.trim() : "";
    if (rawPosId.length > 32) {
      return NextResponse.json(
        { error: "FBR POS ID must be 32 characters or fewer." },
        { status: 400 }
      );
    }
    patch.fbrPosId = rawPosId || null;
  }

  if (body.fbrGstRatePct !== undefined) {
    const n = Number(body.fbrGstRatePct);
    if (!Number.isFinite(n) || n < 0 || n > 25) {
      return NextResponse.json(
        { error: "FBR GST rate must be between 0% and 25%." },
        { status: 400 }
      );
    }
    patch.fbrGstRatePct = Math.round(n * 100) / 100;
  }

  if (body.reorderSalesPeriodDays !== undefined) {
    const n = Number(body.reorderSalesPeriodDays);
    if (n !== 30 && n !== 60) {
      return NextResponse.json(
        { error: "Reorder sales velocity period must be 30 or 60 days." },
        { status: 400 }
      );
    }
    patch.reorderSalesPeriodDays = n;
  }

  if (body.reorderTargetStockDays !== undefined) {
    const n = Number(body.reorderTargetStockDays);
    if (!Number.isInteger(n) || n < 3 || n > 90) {
      return NextResponse.json(
        { error: "Reorder target stock days must be 3–90." },
        { status: 400 }
      );
    }
    patch.reorderTargetStockDays = n;
  }

  if (body.deadStockDays !== undefined) {
    const n = Number(body.deadStockDays);
    if (!Number.isInteger(n) || n < 15 || n > 365) {
      return NextResponse.json(
        { error: "Dead stock threshold must be 15–365 days." },
        { status: 400 }
      );
    }
    patch.deadStockDays = n;
  }

  if (typeof body.whatsappEnabled === "boolean") {
    patch.whatsappEnabled = body.whatsappEnabled;
  }
  if (typeof body.whatsappOwnerNumber === "string" || body.whatsappOwnerNumber === null) {
    const rawNum =
      typeof body.whatsappOwnerNumber === "string" ? body.whatsappOwnerNumber.trim() : "";
    if (rawNum && !isValidWhatsappRecipient(rawNum)) {
      return NextResponse.json(
        { error: "Owner WhatsApp number must be 10–15 digits (e.g. +923001234567)." },
        { status: 400 }
      );
    }
    patch.whatsappOwnerNumber = rawNum || null;
  }
  if (typeof body.whatsappReportTime === "string") {
    const t = body.whatsappReportTime.trim();
    if (!isValidHHMM(t)) {
      return NextResponse.json(
        { error: "WhatsApp report time must be in HH:MM 24-hour format (e.g. 23:00)." },
        { status: 400 }
      );
    }
    patch.whatsappReportTime = t;
  }
  if (body.loyaltyPointsPer100Pkr !== undefined) {
    const n = Number(body.loyaltyPointsPer100Pkr);
    if (!Number.isInteger(n) || n < 0 || n > 20) {
      return NextResponse.json(
        { error: "Loyalty points per 100 PKR must be an integer between 0 and 20." },
        { status: 400 }
      );
    }
    patch.loyaltyPointsPer100Pkr = n;
  }

  if (body.printerMode !== undefined) {
    if (!isValidPrinterMode(body.printerMode)) {
      return NextResponse.json(
        {
          error:
            "Printer mode must be browser, escpos_network, escpos_windows_share, or electron_ipc.",
        },
        { status: 400 }
      );
    }
    patch.printerMode = body.printerMode;
  }
  if (typeof body.printerHost === "string" || body.printerHost === null) {
    const rawHost = typeof body.printerHost === "string" ? body.printerHost.trim() : "";
    const effectiveMode =
      patch.printerMode ?? (isValidPrinterMode(body.printerMode) ? body.printerMode : undefined);
    if (rawHost) {
      if (effectiveMode === "escpos_windows_share") {
        if (!isValidWindowsPrinterName(rawHost)) {
          return NextResponse.json(
            {
              error:
                "Windows printer name may only contain letters, numbers, spaces, _, ., and -.",
            },
            { status: 400 }
          );
        }
      } else if (effectiveMode === "escpos_network") {
        if (!isValidPrinterHost(rawHost)) {
          return NextResponse.json(
            { error: "Printer host must be a valid IPv4 address or hostname." },
            { status: 400 }
          );
        }
      } else if (!isValidWindowsPrinterName(rawHost) && !isValidPrinterHost(rawHost)) {
        return NextResponse.json(
          { error: "Invalid printer host or share name." },
          { status: 400 }
        );
      }
    }
    patch.printerHost = rawHost || null;
  }
  if (body.printerPort !== undefined) {
    const p = Number(body.printerPort);
    if (!isValidPrinterPort(p)) {
      return NextResponse.json(
        { error: "Printer port must be an integer between 1 and 65535." },
        { status: 400 }
      );
    }
    patch.printerPort = p;
  }
  if (typeof body.autoOpenCashDrawer === "boolean") {
    patch.autoOpenCashDrawer = body.autoOpenCashDrawer;
  }

  let settingsUpdate: { previous: SettingsRecord; updated: SettingsRecord };
  try {
    settingsUpdate = updateSettingsRecord(patch);
  } catch (err) {
    if (err instanceof Error && err.message === "INVALID_EXPIRY_ALERT_ORDER") {
      return NextResponse.json(
        {
          error:
            "Follow-up expiry alert days must be strictly less than primary expiry alert days.",
        },
        { status: 400 }
      );
    }
    throw err;
  }
  const { previous, updated } = settingsUpdate;

  // Build diff of changed keys only for clean audit readability
  const changedOld: Record<string, unknown> = {};
  const changedNew: Record<string, unknown> = {};
  for (const key of Object.keys(patch) as (keyof typeof patch)[]) {
    if (previous[key] !== updated[key]) {
      changedOld[key] = previous[key];
      changedNew[key] = updated[key];
    }
  }

  if (Object.keys(changedNew).length > 0) {
    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "SETTINGS_UPDATED",
      entityType: "settings",
      entityId: "default",
      oldValue: changedOld,
      newValue: changedNew,
      reason: "Branch settings updated",
    });
  }

  return NextResponse.json({ settings: updated });
}
