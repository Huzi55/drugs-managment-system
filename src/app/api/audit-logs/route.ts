import { NextRequest, NextResponse } from "next/server";
import { listAuditLogs } from "@/db/store";
import { requirePermission } from "@/lib/auth";

// Immutable Audit Log endpoint: strictly read-only (GET only). No edit or delete endpoints exist.
export async function GET(req: NextRequest) {
  const guard = requirePermission(req, "system.admin");
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const role = searchParams.get("role") || "all";
  const action = searchParams.get("action") || "all";
  const search = searchParams.get("search") || "";
  const limitParam = Number(searchParams.get("limit") || 200);

  const logs = listAuditLogs({
    role,
    action,
    search,
    limit: Number.isFinite(limitParam) ? limitParam : 200,
  });

  return NextResponse.json({ logs });
}
