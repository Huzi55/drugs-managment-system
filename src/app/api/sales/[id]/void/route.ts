import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, verifyAnyOwnerPin, voidSaleBill } from "@/db/store";
import { requireAuth } from "@/lib/auth";
import { hasPermission, isPermissionLocked } from "@/lib/permissions";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { user, permissions } = auth.ctx;
  // Rule 10 & Permission Matrix: Roles locked out of pos.void_bill (Cashier and Admin) cannot void bills
  const voidLock = isPermissionLocked(user.role, "pos.void_bill");
  if (voidLock.locked && !voidLock.enforcedValue) {
    return NextResponse.json(
      { error: "Only the Owner or a Pharmacist with Owner PIN can void a completed bill." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  const ownerPin = typeof body.ownerPin === "string" ? body.ownerPin.trim() : "";

  if (reason.length < 3) {
    return NextResponse.json(
      { error: "A clear void reason (min 3 characters) is required." },
      { status: 400 }
    );
  }

  let approver = { id: user.id, name: user.name };
  const canVoidDirectly = hasPermission(user.role, "pos.void_bill", permissions);

  if (!canVoidDirectly) {
    if (!ownerPin) {
      return NextResponse.json(
        {
          error: "Voiding a completed bill requires Owner PIN authorization.",
          code: "OWNER_PIN_REQUIRED",
        },
        { status: 403 }
      );
    }
    const owner = verifyAnyOwnerPin(ownerPin);
    if (!owner) {
      appendAuditLog({
        userId: user.id,
        username: user.username,
        role: user.role,
        action: "SALE_VOID_PIN_FAILED",
        entityType: "sale",
        entityId: id,
        reason,
      });
      return NextResponse.json({ error: "Invalid Owner PIN." }, { status: 403 });
    }
    approver = { id: owner.id, name: owner.name };
  }

  try {
    const result = voidSaleBill({
      saleId: id,
      reason,
      voidedByUserId: user.id,
      approvedByUserId: approver.id,
    });

    appendAuditLog({
      userId: user.id,
      username: user.username,
      role: user.role,
      action: "SALE_VOIDED",
      entityType: "sale",
      entityId: result.sale.id,
      oldValue: { status: "completed", netTotal: result.sale.netTotal },
      newValue: {
        status: "voided",
        billNo: result.sale.billNo,
        restoredUnits: result.restoredUnits,
        controlledCorrections: result.controlledCorrections,
        creditReversed: result.creditReversed,
      },
      overrideByUserId: approver.id !== user.id ? approver.id : null,
      overrideByName: approver.id !== user.id ? approver.name : null,
      reason,
    });

    const canViewCost = hasPermission(user.role, "reports.profit_cost", permissions);
    const responsePayload = canViewCost
      ? result
      : {
          ...result,
          sale: {
            ...result.sale,
            items: result.sale.items.map(({ costSnapshot: _cs, ...rest }) => {
              void _cs;
              return rest;
            }),
          },
        };

    return NextResponse.json(responsePayload);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "VOID_FAILED";
    if (msg === "SALE_NOT_FOUND") {
      return NextResponse.json({ error: "Bill not found." }, { status: 404 });
    }
    if (msg === "ALREADY_VOIDED") {
      return NextResponse.json({ error: "This bill is already voided." }, { status: 400 });
    }
    if (msg === "CANNOT_VOID_BILL_WITH_RETURNS") {
      return NextResponse.json(
        {
          error:
            "Cannot void a bill that already has processed sale returns. Please process any remaining items through Sale Returns instead.",
        },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
