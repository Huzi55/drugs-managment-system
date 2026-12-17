import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  closeShiftRecord,
  getShiftsState,
  openShiftRecord,
} from "@/db/store";
import { requirePermission } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const guard = requirePermission(req, "pos.billing");
  if (!guard.ok) return guard.response;

  return NextResponse.json(getShiftsState());
}

export async function POST(req: NextRequest) {
  const guard = requirePermission(req, "pos.billing");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action : "";

  if (action === "open") {
    const openingCash = Number(body.openingCash ?? 0);
    if (!Number.isFinite(openingCash) || openingCash < 0) {
      return NextResponse.json(
        { error: "Opening cash must be 0 or greater." },
        { status: 400 }
      );
    }

    try {
      const shift = openShiftRecord({
        userId: guard.ctx.user.id,
        openingCash,
      });

      appendAuditLog({
        userId: guard.ctx.user.id,
        username: guard.ctx.user.username,
        role: guard.ctx.user.role,
        action: "SHIFT_OPENED",
        entityType: "shift",
        entityId: shift.id,
        newValue: {
          openingCash: shift.openingCash,
          openedAt: shift.openedAt,
        },
        reason: "Opened POS counter shift",
      });

      return NextResponse.json({ shift }, { status: 201 });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "OPEN_FAILED";
      if (msg === "SHIFT_ALREADY_OPEN") {
        return NextResponse.json(
          { error: "A counter shift is already open. Close the active shift before opening another." },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  if (action === "close") {
    const shiftId = typeof body.shiftId === "string" ? body.shiftId : undefined;
    const countedCash = Number(body.countedCash);
    if (!Number.isFinite(countedCash) || countedCash < 0) {
      return NextResponse.json(
        { error: "Counted cash must be a non-negative number." },
        { status: 400 }
      );
    }

    try {
      const shift = closeShiftRecord({
        shiftId,
        countedCash,
        userId: guard.ctx.user.id,
      });

      appendAuditLog({
        userId: guard.ctx.user.id,
        username: guard.ctx.user.username,
        role: guard.ctx.user.role,
        action: "SHIFT_CLOSED",
        entityType: "shift",
        entityId: shift.id,
        newValue: {
          expectedCash: shift.expectedCash,
          countedCash: shift.countedCash,
          cashDifference: shift.cashDifference,
          paymentTotals: shift.paymentTotals,
          grossSalesTotal: shift.grossSalesTotal,
          billsCount: shift.billsCount,
        },
        reason: `Closed shift (variance PKR ${shift.cashDifference ?? 0})`,
      });

      return NextResponse.json({ shift });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "CLOSE_FAILED";
      if (msg === "NO_OPEN_SHIFT") {
        return NextResponse.json({ error: "No active open shift found to close." }, { status: 404 });
      }
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  return NextResponse.json(
    { error: "Unsupported action. Use 'open' or 'close'." },
    { status: 400 }
  );
}
