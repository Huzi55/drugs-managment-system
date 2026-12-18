import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  createExpiryReturnClaim,
  listExpiryReturnClaims,
  updateExpiryReturnClaim,
} from "@/db/store";
import { requireAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { user, permissions } = auth.ctx;
  const canAccessExpiryReturns =
    hasPermission(user.role, "inventory.manage_products", permissions) ||
    hasPermission(user.role, "purchases.manage", permissions);

  if (!canAccessExpiryReturns) {
    return NextResponse.json(
      { error: "Permission denied: requires inventory.manage_products or purchases.manage." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || undefined;
  const supplierId = searchParams.get("supplierId") || undefined;

  return NextResponse.json(listExpiryReturnClaims({ status, supplierId }));
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { user, permissions } = auth.ctx;
  const canManageExpiryReturns =
    hasPermission(user.role, "inventory.manage_products", permissions) ||
    hasPermission(user.role, "purchases.manage", permissions);

  if (!canManageExpiryReturns) {
    return NextResponse.json(
      { error: "Permission denied: requires inventory.manage_products or purchases.manage." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const supplierId = typeof body.supplierId === "string" ? body.supplierId : "";
  const batchId = typeof body.batchId === "string" ? body.batchId : "";
  const qtyReturned = Number(body.qtyReturned ?? 0);
  const sentDate = typeof body.sentDate === "string" ? body.sentDate : "";
  const canViewCost = hasPermission(user.role, "reports.profit_cost", permissions);
  const rawCostValue =
    canViewCost && body.costValue !== undefined && body.costValue !== null && body.costValue !== ""
      ? Number(body.costValue)
      : undefined;
  const costValue =
    rawCostValue !== undefined && Number.isFinite(rawCostValue) && rawCostValue >= 0
      ? rawCostValue
      : undefined;
  const deductFromRaw = String(body.deductFrom || "none");
  const deductFrom =
    deductFromRaw === "sellable" || deductFromRaw === "non_sellable"
      ? deductFromRaw
      : "none";
  const notes = typeof body.notes === "string" ? body.notes : null;
  const purchaseReturnId =
    typeof body.purchaseReturnId === "string" && body.purchaseReturnId.trim()
      ? body.purchaseReturnId.trim()
      : null;

  try {
    const claim = createExpiryReturnClaim({
      supplierId,
      batchId,
      qtyReturned,
      sentDate,
      costValue,
      deductFrom,
      purchaseReturnId,
      notes,
      actorUserId: user.id,
    });

    appendAuditLog({
      userId: user.id,
      username: user.username,
      role: user.role,
      action: "EXPIRY_CLAIM_CREATED",
      entityType: "expiry_return_claim",
      entityId: claim.id,
      newValue: {
        supplierId: claim.supplierId,
        batchNo: claim.batchNo,
        qtyReturned: claim.qtyReturned,
        costValue: claim.costValue,
        deductFrom,
      },
      reason: notes || `Logged expiry return claim for batch ${claim.batchNo}`,
    });

    return NextResponse.json({ claim }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "EXPIRY_CLAIM_CREATE_FAILED";
    if (msg === "NEGATIVE_STOCK_BLOCKED") {
      return NextResponse.json(
        { error: "Rule 1 violation: Returned quantity exceeds available batch stock." },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { user, permissions } = auth.ctx;
  const canManageExpiryReturns =
    hasPermission(user.role, "inventory.manage_products", permissions) ||
    hasPermission(user.role, "purchases.manage", permissions);

  if (!canManageExpiryReturns) {
    return NextResponse.json(
      { error: "Permission denied: requires inventory.manage_products or purchases.manage." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id : "";
  const rawStatus = String(body.status || "");
  if (
    rawStatus !== "pending_credit" &&
    rawStatus !== "credit_received" &&
    rawStatus !== "rejected"
  ) {
    return NextResponse.json({ error: "Invalid claim status." }, { status: 400 });
  }

  try {
    const result = updateExpiryReturnClaim({
      id,
      status: rawStatus,
      creditNoteNo: typeof body.creditNoteNo === "string" ? body.creditNoteNo : undefined,
      creditAmountReceived:
        body.creditAmountReceived !== undefined
          ? Number(body.creditAmountReceived)
          : undefined,
      notes: typeof body.notes === "string" ? body.notes : undefined,
    });

    appendAuditLog({
      userId: user.id,
      username: user.username,
      role: user.role,
      action: "EXPIRY_CLAIM_UPDATED",
      entityType: "expiry_return_claim",
      entityId: result.claim.id,
      newValue: {
        status: result.claim.status,
        creditNoteNo: result.claim.creditNoteNo,
        creditAmountReceived: result.claim.creditAmountReceived,
        ledgerPosted: result.ledgerPosted,
      },
      reason:
        result.claim.notes ||
        `Expiry claim ${result.claim.batchNo} marked ${result.claim.status}`,
    });

    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "EXPIRY_CLAIM_UPDATE_FAILED";
    if (msg === "CREDIT_AMOUNT_REQUIRED") {
      return NextResponse.json(
        { error: "Credit amount received (> 0 PKR) is required when settling a claim." },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
