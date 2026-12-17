import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, recordShiftCashMovement } from "@/db/store";
import { requirePermission } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const guard = requirePermission(req, "pos.billing");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const shiftId = typeof body.shiftId === "string" ? body.shiftId : undefined;
  const typeRaw = typeof body.type === "string" ? body.type : "";
  const amount = Number(body.amount);
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";

  if (typeRaw !== "in" && typeRaw !== "out") {
    return NextResponse.json({ error: "Movement type must be 'in' or 'out'." }, { status: 400 });
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: "Amount must be greater than 0." }, { status: 400 });
  }
  if (reason.length < 2) {
    return NextResponse.json({ error: "A clear reason is required for cash movements." }, { status: 400 });
  }

  try {
    const result = recordShiftCashMovement({
      shiftId,
      type: typeRaw,
      amount,
      reason,
      userId: guard.ctx.user.id,
    });

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "SHIFT_CASH_MOVEMENT",
      entityType: "shift",
      entityId: result.shift.id,
      newValue: {
        movementId: result.movement.id,
        type: result.movement.type,
        amount: result.movement.amount,
      },
      reason,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "MOVEMENT_FAILED";
    if (msg === "NO_OPEN_SHIFT") {
      return NextResponse.json({ error: "An open shift is required to record cash movements." }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
