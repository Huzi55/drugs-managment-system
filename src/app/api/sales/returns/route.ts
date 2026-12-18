import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  createSaleReturn,
  findSaleForReturn,
  verifyAnyOwnerPin,
  type CreateSaleReturnItemInput,
} from "@/db/store";
import { requireAuth } from "@/lib/auth";
import { hasPermission, isPermissionLocked } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const canViewCost = hasPermission(
    auth.ctx.user.role,
    "reports.profit_cost",
    auth.ctx.permissions
  );

  const { searchParams } = new URL(req.url);
  const billNo = searchParams.get("bill_no") || searchParams.get("billNo") || "";
  if (!billNo.trim()) {
    return NextResponse.json({ error: "bill_no query parameter is required." }, { status: 400 });
  }

  const found = findSaleForReturn(billNo, { includeCost: canViewCost });
  if (!found) {
    return NextResponse.json({ error: "Bill not found." }, { status: 404 });
  }

  return NextResponse.json(found);
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { user, permissions } = auth.ctx;
  const returnLock = isPermissionLocked(user.role, "pos.process_return");
  if (returnLock.locked && !returnLock.enforcedValue) {
    return NextResponse.json(
      { error: "System Admin cannot process counter sale returns." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const originalSaleId =
    typeof body.originalSaleId === "string"
      ? body.originalSaleId
      : typeof body.billNo === "string"
      ? body.billNo
      : "";
  const refundMethodRaw =
    typeof body.refundMethod === "string" ? body.refundMethod : "cash";
  const refundMethod: "cash" | "exchange" =
    refundMethodRaw === "exchange" ? "exchange" : "cash";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  const ownerPin = typeof body.ownerPin === "string" ? body.ownerPin.trim() : "";
  const rawItems = Array.isArray(body.items) ? body.items : [];

  if (!originalSaleId) {
    return NextResponse.json({ error: "Original bill ID or number is required." }, { status: 400 });
  }
  if (rawItems.length === 0) {
    return NextResponse.json({ error: "Select at least one item to return." }, { status: 400 });
  }
  if (reason.length < 3) {
    return NextResponse.json({ error: "Return reason is required." }, { status: 400 });
  }

  const parsedItems: CreateSaleReturnItemInput[] = rawItems.map((raw) => {
    const r = raw as Record<string, unknown>;
    return {
      saleItemId: String(r.saleItemId || ""),
      qtyReturnedSmallest: Number(r.qtyReturnedSmallest ?? 0),
      condition: r.condition === "non_sellable" ? "non_sellable" : "sellable",
    };
  });

  let approvedOwner: { id: string; name: string } | null = null;
  if (ownerPin) {
    const owner = verifyAnyOwnerPin(ownerPin);
    if (!owner) {
      appendAuditLog({
        userId: user.id,
        username: user.username,
        role: user.role,
        action: "SALE_RETURN_PIN_FAILED",
        entityType: "sale_return",
        entityId: originalSaleId,
        reason,
      });
      return NextResponse.json({ error: "Invalid Owner PIN." }, { status: 403 });
    }
    approvedOwner = { id: owner.id, name: owner.name };
  }

  try {
    const result = createSaleReturn({
      originalSaleId,
      items: parsedItems,
      refundMethod,
      reason,
      actorUserId: user.id,
      actorRole: user.role,
      permissions,
      approvedByUserId: approvedOwner?.id ?? null,
    });

    appendAuditLog({
      userId: user.id,
      username: user.username,
      role: user.role,
      action: "SALE_RETURN_PROCESSED",
      entityType: "sale_return",
      entityId: result.saleReturn.id,
      newValue: {
        originalSaleId: result.saleReturn.originalSaleId,
        refundMethod: result.saleReturn.refundMethod,
        refundAmount: result.saleReturn.refundAmount,
        itemsCount: result.returnItems.length,
        controlledCorrections: result.controlledCorrections,
      },
      overrideByUserId: approvedOwner?.id ?? null,
      overrideByName: approvedOwner?.name ?? null,
      reason,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "RETURN_FAILED";
    if (msg === "RETURN_FORBIDDEN") {
      return NextResponse.json(
        { error: "System Admin cannot process counter sale returns." },
        { status: 403 }
      );
    }
    if (msg === "OWNER_APPROVAL_REQUIRED") {
      return NextResponse.json(
        {
          error:
            "Owner PIN approval is required when pos.process_return is disabled or for out-of-policy dates, expired batches, or controlled drugs.",
          code: "OWNER_PIN_REQUIRED",
        },
        { status: 403 }
      );
    }
    if (msg === "NO_OPEN_SHIFT_FOR_CASH_REFUND") {
      return NextResponse.json(
        { error: "An active open shift is required to issue a cash refund." },
        { status: 400 }
      );
    }
    if (msg === "CANNOT_RETURN_VOIDED_BILL") {
      return NextResponse.json({ error: "Cannot process returns on a voided bill." }, { status: 400 });
    }
    if (msg === "RETURN_QTY_EXCEEDS_SOLD") {
      return NextResponse.json(
        { error: "Rule 9: Return quantity exceeds remaining returnable quantity on original bill." },
        { status: 400 }
      );
    }
    if (msg === "SALE_NOT_FOUND") {
      return NextResponse.json({ error: "Original bill not found." }, { status: 404 });
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
