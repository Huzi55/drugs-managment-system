import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  createPurchaseGrn,
  listPurchaseReturns,
  listPurchases,
  verifyAnyOwnerPin,
  type CreatePurchaseGrnItemInput,
} from "@/db/store";
import { requirePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import type { PurchaseUnitLevel } from "@/lib/purchases";

// Business Rule #10: No DELETE or hard-edit endpoints exist on posted purchases.

export async function GET(req: NextRequest) {
  const guard = requirePermission(req, "purchases.manage");
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const supplierId = searchParams.get("supplierId") || undefined;
  const paymentStatus = searchParams.get("paymentStatus") || undefined;

  return NextResponse.json({
    purchases: listPurchases({ supplierId, paymentStatus }),
    returns: listPurchaseReturns(),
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
  const invoiceNo = typeof body.invoiceNo === "string" ? body.invoiceNo.trim() : "";
  const invoiceDate = typeof body.invoiceDate === "string" ? body.invoiceDate.trim() : "";
  const dueDate = typeof body.dueDate === "string" ? body.dueDate.trim() : undefined;
  const salesTax = Number(body.salesTax ?? 0);
  const advanceTax = Number(body.advanceTax ?? 0);
  const purchaseOrderId =
    typeof body.purchaseOrderId === "string" && body.purchaseOrderId.trim()
      ? body.purchaseOrderId.trim()
      : null;
  const rawItems = Array.isArray(body.items) ? body.items : [];

  if (!supplierId) {
    return NextResponse.json({ error: "Supplier is required." }, { status: 400 });
  }
  if (!invoiceNo) {
    return NextResponse.json({ error: "Supplier invoice number is required." }, { status: 400 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate)) {
    return NextResponse.json({ error: "Valid invoice date (YYYY-MM-DD) is required." }, { status: 400 });
  }
  if (rawItems.length === 0) {
    return NextResponse.json({ error: "At least one purchase item is required." }, { status: 400 });
  }

  const parsedItems: CreatePurchaseGrnItemInput[] = rawItems.map((raw) => {
    const row = raw as Record<string, unknown>;
    const unitRaw = String(row.unitLevel || "box");
    const unitLevel: PurchaseUnitLevel =
      unitRaw === "strip" || unitRaw === "tablet" ? unitRaw : "box";
    return {
      productId: String(row.productId || ""),
      batchNo: String(row.batchNo || "").trim(),
      expiryDate: String(row.expiryDate || "").trim(),
      unitLevel,
      paidQty: Number(row.paidQty ?? 0),
      bonusQty: Number(row.bonusQty ?? 0),
      rate: Number(row.rate ?? 0),
      tradeDiscountPct: Number(row.tradeDiscountPct ?? 0),
      mrp: Number(row.mrp ?? 0),
      syncMasterMrp: Boolean(row.syncMasterMrp),
    };
  });

  const wantsSyncMrp = parsedItems.some((item) => item.syncMasterMrp);
  let canSyncMrp = false;
  let overrideOwner: { id: string; name: string } | null = null;
  let overrideReason: string | null = null;

  if (wantsSyncMrp) {
    if (hasPermission(guard.ctx.user.role, "inventory.change_price_mrp", guard.ctx.permissions)) {
      canSyncMrp = true;
    } else {
      const ownerPin = typeof body.ownerPin === "string" ? body.ownerPin.trim() : "";
      const reason = typeof body.overrideReason === "string" ? body.overrideReason.trim() : "";
      if (!ownerPin) {
        return NextResponse.json(
          {
            error: "Rule 12: Updating master product MRP from GRN requires Owner PIN authorization.",
            code: "OWNER_PIN_REQUIRED",
          },
          { status: 403 }
        );
      }
      if (!reason) {
        return NextResponse.json(
          { error: "Override reason is required to sync master MRP." },
          { status: 400 }
        );
      }
      const owner = verifyAnyOwnerPin(ownerPin);
      if (!owner) {
        appendAuditLog({
          userId: guard.ctx.user.id,
          username: guard.ctx.user.username,
          role: guard.ctx.user.role,
          action: "GRN_MRP_OVERRIDE_FAILED",
          entityType: "purchase",
          entityId: invoiceNo,
          reason: `Failed Owner PIN for master MRP update: ${reason}`,
        });
        return NextResponse.json({ error: "Invalid Owner PIN." }, { status: 403 });
      }
      canSyncMrp = true;
      overrideOwner = { id: owner.id, name: owner.name };
      overrideReason = reason;
    }
  }

  try {
    const result = createPurchaseGrn({
      supplierId,
      invoiceNo,
      invoiceDate,
      dueDate,
      salesTax,
      advanceTax,
      items: parsedItems,
      userId: guard.ctx.user.id,
      canSyncMrp,
      purchaseOrderId,
    });

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "PURCHASE_GRN_CREATED",
      entityType: "purchase",
      entityId: result.purchase.id,
      newValue: {
        grnNo: result.purchase.grnNo,
        invoiceNo: result.purchase.invoiceNo,
        supplierId: result.purchase.supplierId,
        netTotal: result.purchase.netTotal,
        itemsCount: result.items.length,
        controlledEntries: result.controlledEntries.length,
        purchaseOrderId,
      },
      overrideByUserId: overrideOwner?.id ?? null,
      overrideByName: overrideOwner?.name ?? null,
      reason: overrideReason || `Posted GRN ${result.purchase.grnNo}`,
    });

    for (const alert of result.mrpAlerts.filter((a) => a.masterUpdated)) {
      appendAuditLog({
        userId: guard.ctx.user.id,
        username: guard.ctx.user.username,
        role: guard.ctx.user.role,
        action: "PRICE_UPDATED_FROM_GRN",
        entityType: "product",
        entityId: alert.productId,
        oldValue: { mrp: alert.oldMrp },
        newValue: { mrp: alert.newMrp, grnNo: result.purchase.grnNo },
        overrideByUserId: overrideOwner?.id ?? null,
        overrideByName: overrideOwner?.name ?? null,
        reason: overrideReason || `Master MRP synced from ${result.purchase.grnNo}`,
      });
    }

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "PURCHASE_FAILED";
    if (msg === "SUPPLIER_NOT_FOUND") {
      return NextResponse.json({ error: "Selected supplier was not found." }, { status: 404 });
    }
    if (msg === "PRODUCT_NOT_FOUND") {
      return NextResponse.json({ error: "One or more selected products were not found." }, { status: 404 });
    }
    if (msg.startsWith("EXPIRED_OR_INVALID_DATE:")) {
      return NextResponse.json(
        { error: `Rule 3 violation: ${msg.split(":")[1]} expiry date must be in the future.` },
        { status: 400 }
      );
    }
    if (msg.startsWith("INVALID_")) {
      return NextResponse.json({ error: `Invalid line item values (${msg}).` }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
