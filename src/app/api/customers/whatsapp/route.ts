import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  appendWhatsAppReportLog,
  findEnrichedSaleById,
  getCustomerDetail,
  getSettings,
} from "@/db/store";
import { requirePermission } from "@/lib/auth";
import {
  buildCustomerReceiptMessage,
  buildCustomerRefillMessage,
  buildSafeWaMeUrl,
} from "@/lib/p2-helpers";
import { isValidWhatsappRecipient } from "@/lib/phase2-helpers";
import { isWhatsAppCloudConfigured, sendWhatsAppCloudText } from "@/lib/whatsapp-cloud";

export async function POST(req: NextRequest) {
  const guard = requirePermission(req, "pos.billing");
  if (!guard.ok) return guard.response;

  const settings = getSettings();
  if (!settings.modulePrescriptionEnabled && !settings.whatsappEnabled) {
    return NextResponse.json(
      { error: "WhatsApp customer messaging requires Prescription or WhatsApp module enabled in Settings." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const kind = body.kind === "receipt" ? "receipt" : "refill_reminder";
  let recipientPhone = typeof body.phone === "string" ? body.phone.trim() : "";
  let message = "";
  let refLabel = "";

  if (kind === "receipt") {
    const saleId = typeof body.saleId === "string" ? body.saleId.trim() : "";
    if (!saleId) {
      return NextResponse.json({ error: "saleId is required for receipt messages." }, { status: 400 });
    }
    const sale = findEnrichedSaleById(saleId);
    if (!sale) {
      return NextResponse.json({ error: "Sale record not found." }, { status: 404 });
    }
    if (!recipientPhone && sale.customerId) {
      try {
        recipientPhone = getCustomerDetail(sale.customerId).customer.phone;
      } catch {
        // Fallback below
      }
    }
    if (!recipientPhone && sale.patientCnicOrPhone) {
      recipientPhone = sale.patientCnicOrPhone;
    }
    message = buildCustomerReceiptMessage({
      shopName: settings.shopName,
      billNo: sale.billNo,
      createdAt: sale.createdAt,
      netTotal: sale.netTotal,
      fbrInvoiceNo: sale.fbrInvoiceNo,
      gstAmount: sale.gstAmount,
      isCredit: sale.isCredit,
      items: sale.items.map((i) => ({
        brandName: `${i.productBrandName} ${i.productStrength}`.trim(),
        qtySold: i.qtySold,
        unitLevel: i.unitLevel,
        amount: Math.max(0, i.qtySold * i.unitPrice - i.itemDiscount),
      })),
      returnPolicyDays: settings.returnPolicyDays,
    });
    refLabel = sale.billNo;
  } else {
    const customerId = typeof body.customerId === "string" ? body.customerId.trim() : "";
    if (!customerId) {
      return NextResponse.json({ error: "customerId is required for refill reminders." }, { status: 400 });
    }
    let detail: ReturnType<typeof getCustomerDetail>;
    try {
      detail = getCustomerDetail(customerId);
    } catch {
      return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    }
    recipientPhone = recipientPhone || detail.customer.phone;
    const medNames = detail.regularMeds
      .slice(0, 8)
      .map((m) => `${m.brandName} ${m.strength}`.trim());
    if (medNames.length === 0 && detail.customer.regularMedsNotes) {
      medNames.push(detail.customer.regularMedsNotes);
    }
    message = buildCustomerRefillMessage({
      shopName: settings.shopName,
      customerName: detail.customer.name,
      meds: medNames,
      shopPhone: settings.phone,
    });
    refLabel = detail.customer.name;
  }

  if (!recipientPhone || !isValidWhatsappRecipient(recipientPhone)) {
    return NextResponse.json(
      { error: "Valid WhatsApp phone number (10–15 digits) is required." },
      { status: 400 }
    );
  }

  const reportDate = new Date().toISOString().slice(0, 10);

  if (isWhatsAppCloudConfigured()) {
    const sent = await sendWhatsAppCloudText({ to: recipientPhone, body: message });
    const log = appendWhatsAppReportLog({
      reportDate,
      recipientNumber: recipientPhone,
      status: sent.ok ? "sent" : "failed",
      providerMessageId: sent.messageId || null,
      errorMessage: sent.ok ? null : sent.error || "WhatsApp Cloud API failed",
      payloadSummary: `[${kind}] ${refLabel}: ${message.slice(0, 220)}`,
    });

    if (!sent.ok) {
      const waMeUrl = buildSafeWaMeUrl(recipientPhone, message);
      return NextResponse.json(
        {
          ok: false,
          mode: "cloud_failed_fallback",
          error: sent.error || "Cloud API delivery failed.",
          waMeUrl,
          message,
          log,
        },
        { status: 502 }
      );
    }

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: kind === "receipt" ? "WHATSAPP_RECEIPT_SENT" : "WHATSAPP_REFILL_SENT",
      entityType: "whatsapp",
      entityId: log.id,
      newValue: { recipient: recipientPhone, refLabel },
    });

    return NextResponse.json({ ok: true, mode: "cloud_api", message, log });
  }

  const waMeUrl = buildSafeWaMeUrl(recipientPhone, message);
  if (!waMeUrl) {
    return NextResponse.json(
      { error: "Could not construct a safe WhatsApp link for this phone number." },
      { status: 400 }
    );
  }

  appendWhatsAppReportLog({
    reportDate,
    recipientNumber: recipientPhone,
    status: "pending",
    providerMessageId: null,
    errorMessage: "Cloud API credentials not configured — generated wa.me link",
    payloadSummary: `[${kind}] ${refLabel}: ${message.slice(0, 220)}`,
  });

  return NextResponse.json({
    ok: true,
    mode: "wa_me_fallback",
    waMeUrl,
    message,
  });
}
