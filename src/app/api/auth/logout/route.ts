import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog } from "@/db/store";
import { clearSessionCookie, getAuthenticatedContext, verifyCsrfProtection } from "@/lib/auth";

export async function POST(req: NextRequest) {
  if (!verifyCsrfProtection(req)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const ctx = getAuthenticatedContext(req);
  if (ctx) {
    appendAuditLog({
      userId: ctx.user.id,
      username: ctx.user.username,
      role: ctx.user.role,
      action: "USER_LOGOUT",
      entityType: "session",
      entityId: ctx.user.id,
      reason: "User signed out",
    });
  }

  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res, req);
  return res;
}
