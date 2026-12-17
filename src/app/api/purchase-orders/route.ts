import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  createPurchaseOrder,
  listPurchaseOrders,
  updatePurchaseOrderStatus,
} from "@/db/store";
import { requirePermission } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const guard = requirePermission(req, "purchases.manage");
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || undefined;
  const supplierId = searchParams.get("supplierId") || undefined;

  return NextResponse.json({
    orders: listPurchaseOrders({ status, supplierId }),
  });
}

export async function POST(req: NextRequest) {
  const guard = requirePermission(req, "purchases.manage");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const supplierId = typeof body.supplierId === "string" ? body.supplierId : "";
  const status = body.status === "sent" ? "sent" : "draft";
  const generatedFromSmartReorder = Boolean(body.generatedFromSmartReorder);
  const notes = typeof body.notes === "string" ? body.notes : null;
  const rawItems = Array.isArray(body.items) ? body.items : [];

  if (!supplierId || rawItems.length === 0) {
    return NextResponse.json(
      { error: "Supplier and at least one order line are required." },
      { status: 400 }
    );
  }

  try {
    const order = createPurchaseOrder({
      supplierId,
      status,
      generatedFromSmartReorder,
      notes,
      items: rawItems.map((r) => {
        const row = r as Record<string, unknown>;
        const unitRaw = String(row.unitLevel || "box");
        const unitLevel =
          unitRaw === "strip" || unitRaw === "tablet" ? unitRaw : "box";
        return {
          productId: String(row.productId || ""),
          orderedQtyPacks: Number(row.orderedQtyPacks ?? 0),
          unitLevel,
          estimatedRate:
            row.estimatedRate !== undefined ? Number(row.estimatedRate) : undefined,
          avgDailySaleSnapshot:
            row.avgDailySaleSnapshot !== undefined
              ? Number(row.avgDailySaleSnapshot)
              : undefined,
        };
      }),
      actorUserId: guard.ctx.user.id,
    });

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "PO_CREATED",
      entityType: "purchase_order",
      entityId: order.id,
      newValue: {
        poNo: order.poNo,
        supplierId: order.supplierId,
        expectedTotal: order.expectedTotal,
        itemsCount: order.items.length,
        generatedFromSmartReorder,
      },
      reason: notes || `Created Purchase Order ${order.poNo}`,
    });

    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "PO_CREATE_FAILED";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  const guard = requirePermission(req, "purchases.manage");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id : "";
  const rawStatus = String(body.status || "");
  if (rawStatus !== "draft" && rawStatus !== "sent" && rawStatus !== "cancelled") {
    return NextResponse.json(
      { error: "PO status can only transition manually to draft, sent, or cancelled." },
      { status: 400 }
    );
  }

  try {
    const order = updatePurchaseOrderStatus({
      id,
      status: rawStatus,
      notes: typeof body.notes === "string" ? body.notes : undefined,
    });

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "PO_STATUS_UPDATED",
      entityType: "purchase_order",
      entityId: order.id,
      newValue: { poNo: order.poNo, status: order.status },
      reason: `PO ${order.poNo} updated to ${order.status}`,
    });

    return NextResponse.json({ order });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "PO_UPDATE_FAILED";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
