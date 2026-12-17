import { NextRequest, NextResponse } from "next/server";
import { adjustBatchStock, appendAuditLog, verifyAnyOwnerPin } from "@/db/store";
import { requireAuth } from "@/lib/auth";
import { hasPermission, isPermissionLocked } from "@/lib/permissions";

const VALID_REASON_TYPES = ["damage", "breakage", "theft", "count_error"] as const;

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { user, permissions } = auth.ctx;
  const adjustLock = isPermissionLocked(user.role, "inventory.adjust_stock");
  if (adjustLock.locked && !adjustLock.enforcedValue) {
    return NextResponse.json(
      { error: "Access denied: Cashiers and System Admins cannot adjust inventory stock." },
      { status: 403 }
    );
  }

  const canManageProducts = hasPermission(user.role, "inventory.manage_products", permissions);
  const canAdjustDirectly =
    user.role === "owner" || hasPermission(user.role, "inventory.adjust_stock", permissions);

  if (!canManageProducts && !canAdjustDirectly) {
    return NextResponse.json(
      { error: "Permission denied: requires inventory.manage_products or inventory.adjust_stock." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const batchId = typeof body.batchId === "string" ? body.batchId : "";
  const reasonType = typeof body.reasonType === "string" ? body.reasonType : "";
  const reasonNote = typeof body.reasonNote === "string" ? body.reasonNote.trim() : "";
  const deltaSellable = Number(body.deltaSellable);
  const moveToNonSellable = Boolean(body.moveToNonSellable);
  const ownerPin = typeof body.ownerPin === "string" ? body.ownerPin.trim() : "";

  if (!batchId) {
    return NextResponse.json({ error: "Batch id is required." }, { status: 400 });
  }
  if (!VALID_REASON_TYPES.includes(reasonType as (typeof VALID_REASON_TYPES)[number])) {
    return NextResponse.json({ error: "Invalid adjustment reason type." }, { status: 400 });
  }
  if (!reasonNote || reasonNote.length < 3) {
    return NextResponse.json(
      { error: "A clear adjustment reason note (min 3 chars) is required." },
      { status: 400 }
    );
  }
  if (!Number.isInteger(deltaSellable) || deltaSellable === 0) {
    return NextResponse.json(
      { error: "Quantity change must be a non-zero integer." },
      { status: 400 }
    );
  }

  let overrideOwner: { id: string; name: string } | null = null;
  if (!canAdjustDirectly) {
    if (!ownerPin) {
      return NextResponse.json(
        { error: "OWNER_PIN_REQUIRED", message: "Stock adjustments require Owner PIN authorization." },
        { status: 403 }
      );
    }
    const verifiedOwner = verifyAnyOwnerPin(ownerPin);
    if (!verifiedOwner) {
      appendAuditLog({
        userId: user.id,
        username: user.username,
        role: user.role,
        action: "STOCK_ADJUSTMENT_PIN_FAILED",
        entityType: "batch",
        entityId: batchId,
        newValue: { reasonType, deltaSellable },
        reason: reasonNote,
      });
      return NextResponse.json({ error: "INVALID_PIN" }, { status: 403 });
    }
    overrideOwner = { id: verifiedOwner.id, name: verifiedOwner.name };
  }

  try {
    const result = adjustBatchStock({
      batchId,
      deltaSellable,
      moveToNonSellable,
    });

    const auditEntry = appendAuditLog({
      userId: user.id,
      username: user.username,
      role: user.role,
      action: "STOCK_ADJUSTMENT",
      entityType: "batch",
      entityId: result.batch.id,
      oldValue: {
        brandName: result.product.brandName,
        batchNo: result.batch.batchNo,
        qtySmallestUnit: result.oldQty,
        nonSellableQty: result.oldNonSellable,
      },
      newValue: {
        qtySmallestUnit: result.newQty,
        nonSellableQty: result.newNonSellable,
        reasonType,
      },
      overrideByUserId: overrideOwner?.id || null,
      overrideByName: overrideOwner?.name || null,
      reason: `${reasonType}: ${reasonNote}`,
    });

    return NextResponse.json({
      batch: result.batch,
      auditLogId: auditEntry.id,
    });
  } catch (err) {
    if (err instanceof Error && err.message === "NEGATIVE_STOCK_BLOCKED") {
      return NextResponse.json(
        { error: "Rule 1 violation: Adjustment blocked because sellable stock cannot go negative." },
        { status: 400 }
      );
    }
    if (err instanceof Error && err.message === "BATCH_NOT_FOUND") {
      return NextResponse.json({ error: "Batch not found." }, { status: 404 });
    }
    return NextResponse.json({ error: "Failed to adjust stock." }, { status: 500 });
  }
}
