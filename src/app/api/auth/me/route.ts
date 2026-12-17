import { NextRequest, NextResponse } from "next/server";
import { getSettings } from "@/db/store";
import { getAuthenticatedContext } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const ctx = getAuthenticatedContext(req);
  if (!ctx) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  return NextResponse.json({
    user: ctx.user,
    permissions: ctx.permissions,
    expiresAt: ctx.expiresAt,
    settings: getSettings(),
  });
}
