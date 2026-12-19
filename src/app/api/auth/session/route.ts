import { NextRequest, NextResponse } from "next/server";
import { detectDefaultCredentials, getSettings } from "@/db/store";
import { getAuthenticatedContext, getIdleTimeoutMinutes } from "@/lib/auth";
import { getDemoAccountsForClient, isDemoModeEnabled } from "@/lib/security-config";

export async function GET(req: NextRequest) {
  const demoMode = isDemoModeEnabled();
  const demoAccounts = getDemoAccountsForClient();
  const ctx = getAuthenticatedContext(req);

  if (!ctx) {
    return NextResponse.json({
      authenticated: false,
      demoMode,
      demoAccounts,
    });
  }

  const canSeeSecurityWarning = ctx.user.role === "owner" || ctx.user.role === "admin";

  return NextResponse.json({
    authenticated: true,
    user: ctx.user,
    permissions: ctx.permissions,
    expiresAt: ctx.expiresAt,
    idleTimeoutMinutes: getIdleTimeoutMinutes(),
    settings: getSettings(),
    demoMode,
    demoAccounts,
    securityWarning: canSeeSecurityWarning ? detectDefaultCredentials() : null,
  });
}
