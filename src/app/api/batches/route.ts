import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  createBatchRecord,
  findProductById,
  getOverviewMetrics,
  listBatches,
  listPriceHistory,
  listSuppliers,
  triggerScheduledWhatsappCheckInBackground,
} from "@/db/store";
import { requireAuth, requirePermission } from "@/lib/auth";
import { getDaysUntilExpiry } from "@/lib/inventory";
import { hasPermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(req.url);
  const productId = searchParams.get("productId") || undefined;
  const status = searchParams.get("status") || "all";
  const includePriceHistory = searchParams.get("includePriceHistory") === "1";
  const includeOverview = searchParams.get("includeOverview") === "1";

  const canViewCost = hasPermission(
    auth.ctx.user.role,
    "reports.profit_cost",
    auth.ctx.permissions
  );

  const { batches, fefoBatchIdsByProduct } = listBatches({ productId, status });
  const responseBatches = canViewCost
    ? batches
    : batches.map(({ purchaseRate: _pr, bonusAdjustedCost: _bac, costValue: _cv, ...rest }) => {
        void _pr;
        void _bac;
        void _cv;
        return rest;
      });

  if (includeOverview) {
    triggerScheduledWhatsappCheckInBackground();
  }

  return NextResponse.json({
    batches: responseBatches,
    fefoBatchIdsByProduct,
    suppliers: listSuppliers(),
    priceHistory: includePriceHistory ? listPriceHistory(productId) : undefined,
    overviewMetrics: includeOverview ? getOverviewMetrics() : undefined,
  });
}

export async function POST(req: NextRequest) {
  const guard = requirePermission(req, "inventory.manage_products");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const productId = typeof body.productId === "string" ? body.productId : "";
  const batchNo = typeof body.batchNo === "string" ? body.batchNo.trim() : "";
  const expiryDate = typeof body.expiryDate === "string" ? body.expiryDate.trim() : "";
  const purchaseRate = Number(body.purchaseRate ?? 0);
  const qtySmallestUnit = Number(body.qtySmallestUnit);
  const supplierId = typeof body.supplierId === "string" ? body.supplierId : null;

  const product = findProductById(productId);
  if (!product) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }
  if (!batchNo) {
    return NextResponse.json({ error: "Batch number is required." }, { status: 400 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate) || getDaysUntilExpiry(expiryDate) <= 0) {
    return NextResponse.json(
      { error: "Opening stock expiry date must be a valid future date (YYYY-MM-DD)." },
      { status: 400 }
    );
  }
  if (!Number.isInteger(qtySmallestUnit) || qtySmallestUnit <= 0) {
    return NextResponse.json({ error: "Quantity must be a positive integer." }, { status: 400 });
  }
  if (!Number.isFinite(purchaseRate) || purchaseRate < 0) {
    return NextResponse.json({ error: "Purchase rate must be a non-negative number." }, { status: 400 });
  }

  const batch = createBatchRecord({
    productId,
    batchNo,
    expiryDate,
    purchaseRate,
    bonusAdjustedCost: purchaseRate,
    mrp: product.mrp,
    qtySmallestUnit,
    supplierId,
  });

  appendAuditLog({
    userId: guard.ctx.user.id,
    username: guard.ctx.user.username,
    role: guard.ctx.user.role,
    action: "OPENING_BATCH_CREATED",
    entityType: "batch",
    entityId: batch.id,
    newValue: {
      productId: product.id,
      brandName: product.brandName,
      batchNo: batch.batchNo,
      expiryDate: batch.expiryDate,
      qtySmallestUnit: batch.qtySmallestUnit,
    },
    reason: "Opening stock batch added",
  });

  return NextResponse.json({ batch }, { status: 201 });
}
