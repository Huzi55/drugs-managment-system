import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  approveStocktakeSession,
  listStocktakes,
  saveStocktakeSession,
  verifyAnyOwnerPin,
} from "@/db/store";
import { requireAuth } from "@/lib/auth";
import { hasPermission, isPermissionLocked } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { user, permissions } = auth.ctx;
  const canViewStocktakes =
    hasPermission(user.role, "inventory.manage_products", permissions) ||
    hasPermission(user.role, "inventory.adjust_stock", permissions);

  if (!canViewStocktakes) {
    return NextResponse.json(
      { error: "Permission denied: requires inventory.manage_products or inventory.adjust_stock." },
      { status: 403 }
    );
  }

  return NextResponse.json(listStocktakes(user.role, permissions));
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { user, permissions } = auth.ctx;
  const canSaveStocktake =
    hasPermission(user.role, "inventory.manage_products", permissions) ||
    hasPermission(user.role, "inventory.adjust_stock", permissions);

  if (!canSaveStocktake) {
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

  const action = body.action === "approve" ? "approve" : "save";
  const stocktakeId =
    typeof body.stocktakeId === "string" && body.stocktakeId.trim()
      ? body.stocktakeId.trim()
      : null;
  const notes = typeof body.notes === "string" ? body.notes : null;
  const rawItems = Array.isArray(body.items) ? body.items : null;

  const parsedItems = rawItems
    ? rawItems.map((r) => {
        const row = r as Record<string, unknown>;
        return {
          batchId: String(row.batchId || ""),
          countedQty: Number(row.countedQty ?? 0),
          reason: typeof row.reason === "string" ? row.reason : null,
        };
      })
    : null;

  if (action === "save") {
    if (!parsedItems || parsedItems.length === 0) {
      return NextResponse.json(
        { error: "At least one counted batch item is required." },
        { status: 400 }
      );
    }

    try {
      const status = body.status === "draft" ? "draft" : "pending_approval";
      const session = saveStocktakeSession({
        stocktakeId,
        status,
        notes,
        items: parsedItems,
        actorUserId: user.id,
      });

      appendAuditLog({
        userId: user.id,
        username: user.username,
        role: user.role,
        action: "STOCKTAKE_SAVED",
        entityType: "stocktake",
        entityId: session.id,
        newValue: {
          sessionNo: session.sessionNo,
          status: session.status,
          itemsCount: parsedItems.length,
        },
        reason: notes || `Saved stocktake session ${session.sessionNo}`,
      });

      return NextResponse.json({ session }, { status: 201 });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "STOCKTAKE_SAVE_FAILED";
      if (msg === "NEGATIVE_STOCK_BLOCKED") {
        return NextResponse.json(
          { error: "Rule 1 violation: Counted quantity cannot be negative." },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  // action === "approve"
  const adjustLock = isPermissionLocked(user.role, "inventory.adjust_stock");
  if (adjustLock.locked && !adjustLock.enforcedValue) {
    return NextResponse.json(
      { error: "Access denied: this role is locked from approving stock adjustments." },
      { status: 403 }
    );
  }

  let overrideOwnerId: string | null = null;
  let overrideOwnerName: string | null = null;
  const overrideReason =
    typeof body.overrideReason === "string" ? body.overrideReason.trim() : "";

  const canApproveDirectly =
    user.role === "owner" || hasPermission(user.role, "inventory.adjust_stock", permissions);

  if (!canApproveDirectly) {
    const ownerPin = typeof body.ownerPin === "string" ? body.ownerPin.trim() : "";
    if (!ownerPin) {
      return NextResponse.json(
        {
          error: "Approving a stocktake requires Owner PIN authorization.",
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
        action: "STOCKTAKE_APPROVAL_FAILED",
        entityType: "stocktake",
        entityId: stocktakeId || "new",
        reason: `Invalid Owner PIN during stocktake approval${overrideReason ? `: ${overrideReason}` : ""}`,
      });
      return NextResponse.json({ error: "Invalid Owner PIN." }, { status: 403 });
    }
    overrideOwnerId = owner.id;
    overrideOwnerName = owner.name;
  }

  try {
    let targetId = stocktakeId;
    if (parsedItems && parsedItems.length > 0) {
      const saved = saveStocktakeSession({
        stocktakeId: targetId,
        status: "pending_approval",
        notes,
        items: parsedItems,
        actorUserId: user.id,
      });
      targetId = saved.id;
    }

    if (!targetId) {
      return NextResponse.json(
        { error: "Stocktake session ID or counted items are required." },
        { status: 400 }
      );
    }

    const result = approveStocktakeSession({
      stocktakeId: targetId,
      actorUserId: user.id,
      actorRole: user.role,
      permissions,
      overrideByUserId: overrideOwnerId,
      notes: overrideReason || notes,
    });

    appendAuditLog({
      userId: user.id,
      username: user.username,
      role: user.role,
      action: "STOCKTAKE_APPROVED",
      entityType: "stocktake",
      entityId: result.session.id,
      newValue: {
        sessionNo: result.session.sessionNo,
        adjustedBatchesCount: result.adjustments.length,
      },
      overrideByUserId: overrideOwnerId,
      overrideByName: overrideOwnerName,
      reason:
        overrideReason ||
        notes ||
        `Approved stocktake ${result.session.sessionNo} (${result.adjustments.length} variance adjustments)`,
    });

    for (const adj of result.adjustments) {
      appendAuditLog({
        userId: user.id,
        username: user.username,
        role: user.role,
        action: "STOCKTAKE_VARIANCE_ADJUSTMENT",
        entityType: "batch",
        entityId: adj.batchId,
        oldValue: { qtySmallestUnit: adj.oldQty, batchNo: adj.batchNo },
        newValue: {
          qtySmallestUnit: adj.newQty,
          varianceQty: adj.varianceQty,
          sessionNo: result.session.sessionNo,
          brandName: adj.productBrandName,
        },
        overrideByUserId: overrideOwnerId,
        overrideByName: overrideOwnerName,
        reason:
          adj.reason ||
          overrideReason ||
          `Stocktake ${result.session.sessionNo} variance (${adj.varianceQty > 0 ? "+" : ""}${adj.varianceQty})`,
      });
    }

    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "STOCKTAKE_APPROVAL_FAILED";
    if (msg === "NEGATIVE_STOCK_BLOCKED") {
      return NextResponse.json(
        { error: "Rule 1 violation: Stocktake cannot set negative stock." },
        { status: 400 }
      );
    }
    if (msg === "STOCKTAKE_ALREADY_APPROVED") {
      return NextResponse.json(
        { error: "This stocktake session is already approved." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
