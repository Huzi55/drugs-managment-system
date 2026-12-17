import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, verifyAnyOwnerPin } from "@/db/store";
import { requireAuth } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  let body: { pin?: unknown; action?: unknown; reason?: unknown; entityType?: unknown; entityId?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const pin = typeof body.pin === "string" ? body.pin.trim() : "";
  const action = typeof body.action === "string" ? body.action.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  const entityType = typeof body.entityType === "string" ? body.entityType.trim() : "override";
  const entityId = typeof body.entityId === "string" ? body.entityId.trim() : auth.ctx.user.id;

  if (!pin || pin.length < 4 || pin.length > 12) {
    return NextResponse.json({ error: "INVALID_PIN" }, { status: 400 });
  }
  if (!action) {
    return NextResponse.json({ error: "Protected action identifier is required." }, { status: 400 });
  }
  if (!reason || reason.length < 3) {
    return NextResponse.json({ error: "REASON_REQUIRED" }, { status: 400 });
  }

  const owner = verifyAnyOwnerPin(pin);
  if (!owner) {
    appendAuditLog({
      userId: auth.ctx.user.id,
      username: auth.ctx.user.username,
      role: auth.ctx.user.role,
      action: "OWNER_PIN_FAILED",
      entityType,
      entityId,
      newValue: { attemptedAction: action },
      reason,
    });
    return NextResponse.json({ error: "INVALID_PIN" }, { status: 403 });
  }

  const auditEntry = appendAuditLog({
    userId: auth.ctx.user.id,
    username: auth.ctx.user.username,
    role: auth.ctx.user.role,
    action: "OWNER_PIN_OVERRIDE",
    entityType,
    entityId,
    newValue: { approvedAction: action },
    overrideByUserId: owner.id,
    overrideByName: owner.name,
    reason,
  });

  return NextResponse.json({
    approved: true,
    overrideBy: { id: owner.id, name: owner.name, username: owner.username },
    auditLogId: auditEntry.id,
    approvedAt: auditEntry.createdAt,
  });
}
