import { NextRequest, NextResponse } from "next/server";
import {
  buildOwnerDailySummary,
  triggerScheduledWhatsappCheckInBackground,
} from "@/db/store";
import { requireAuth } from "@/lib/auth";
import { isWhatsAppCloudConfigured } from "@/lib/whatsapp-cloud";

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  if (auth.ctx.user.role !== "owner") {
    return NextResponse.json(
      { error: "Owner role required to access day-end summary and profit figures." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const dateParam = searchParams.get("date")?.trim() || undefined;
  if (dateParam && !/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
    return NextResponse.json(
      { error: "Invalid date format. Use YYYY-MM-DD." },
      { status: 400 }
    );
  }

  const summary = buildOwnerDailySummary(dateParam);
  triggerScheduledWhatsappCheckInBackground();

  return NextResponse.json({
    summary,
    whatsappConfigured: isWhatsAppCloudConfigured(),
  });
}
