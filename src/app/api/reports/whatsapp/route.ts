import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  dispatchOwnerDailyWhatsappReport,
  getSettings,
  listWhatsappReportLogs,
} from "@/db/store";
import { requireAuth } from "@/lib/auth";
import { isWhatsAppCloudConfigured } from "@/lib/whatsapp-cloud";

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  if (auth.ctx.user.role !== "owner") {
    return NextResponse.json(
      { error: "Owner role required to view WhatsApp report logs." },
      { status: 403 }
    );
  }

  const settingsRow = getSettings();
  return NextResponse.json({
    configured: isWhatsAppCloudConfigured(),
    enabled: Boolean(settingsRow.whatsappEnabled),
    ownerNumber: settingsRow.whatsappOwnerNumber ?? null,
    reportTime: settingsRow.whatsappReportTime || "23:00",
    logs: listWhatsappReportLogs(30),
  });
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  if (auth.ctx.user.role !== "owner") {
    return NextResponse.json(
      { error: "Owner role required to send WhatsApp daily reports." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const date =
    typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date.trim())
      ? body.date.trim()
      : undefined;
  const recipientOverride =
    typeof body.recipientNumber === "string" && body.recipientNumber.trim()
      ? body.recipientNumber.trim()
      : null;

  try {
    const result = await dispatchOwnerDailyWhatsappReport({
      date,
      recipientOverride,
      isScheduledAuto: false,
    });

    appendAuditLog({
      userId: auth.ctx.user.id,
      username: auth.ctx.user.username,
      role: auth.ctx.user.role,
      action: result.ok ? "WHATSAPP_REPORT_SENT" : "WHATSAPP_REPORT_FAILED",
      entityType: "whatsapp_report",
      entityId: result.log.id,
      newValue: {
        reportDate: result.log.reportDate,
        recipientNumber: result.log.recipientNumber,
        status: result.log.status,
        configured: result.configured,
      },
      reason: result.ok
        ? `Sent WhatsApp daily report for ${result.log.reportDate}`
        : result.error || "WhatsApp daily report send failed",
    });

    return NextResponse.json(
      {
        ...result,
        logs: listWhatsappReportLogs(30),
      },
      { status: result.ok ? 200 : result.configured ? 502 : 400 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "WHATSAPP_SEND_FAILED";
    if (msg === "INVALID_WHATSAPP_NUMBER") {
      return NextResponse.json(
        { error: "Please set a valid Owner WhatsApp number (e.g. +923001234567)." },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
