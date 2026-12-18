import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, createPurchaseReturn } from "@/db/store";
import { requirePermission } from "@/lib/auth";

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
  const purchaseId = typeof body.purchaseId === "string" ? body.purchaseId : null;
  const batchId = typeof body.batchId === "string" ? body.batchId : "";
  const reasonRaw = typeof body.reason === "string" ? body.reason : "";
  const sourceRaw = typeof body.returnSource === "string" ? body.returnSource : "sellable";
  const qtySmallestUnit = Number(body.qtySmallestUnit);
  const rawCredit =
    body.creditAmount !== undefined && body.creditAmount !== null && body.creditAmount !== ""
      ? Number(body.creditAmount)
      : undefined;
  const creditAmount =
    rawCredit !== undefined && Number.isFinite(rawCredit) && rawCredit >= 0
      ? rawCredit
      : undefined;
  const notes = typeof body.notes === "string" ? body.notes.trim() : null;

  if (!supplierId || !batchId) {
    return NextResponse.json({ error: "Supplier and batch are required." }, { status: 400 });
  }
  if (reasonRaw !== "expiry" && reasonRaw !== "damage" && reasonRaw !== "wrong_item") {
    return NextResponse.json({ error: "Invalid return reason." }, { status: 400 });
  }
  if (sourceRaw !== "sellable" && sourceRaw !== "non_sellable") {
    return NextResponse.json({ error: "Invalid return source pool." }, { status: 400 });
  }
  if (!Number.isInteger(qtySmallestUnit) || qtySmallestUnit <= 0) {
    return NextResponse.json({ error: "Return quantity must be a positive integer." }, { status: 400 });
  }

  try {
    const result = createPurchaseReturn({
      supplierId,
      purchaseId,
      batchId,
      reason: reasonRaw,
      returnSource: sourceRaw,
      qtySmallestUnit,
      creditAmount,
      notes,
      userId: guard.ctx.user.id,
    });

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "PURCHASE_RETURN_CREATED",
      entityType: "purchase_return",
      entityId: result.purchaseReturn.id,
      newValue: {
        supplierId: result.purchaseReturn.supplierId,
        batchId: result.purchaseReturn.batchId,
        reason: result.purchaseReturn.reason,
        returnSource: result.purchaseReturn.returnSource,
        qtySmallestUnit: result.purchaseReturn.qtySmallestUnit,
        creditAmount: result.purchaseReturn.creditAmount,
      },
      reason: notes || `Purchase return (${reasonRaw})`,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "RETURN_FAILED";
    if (msg === "SUPPLIER_NOT_FOUND" || msg === "BATCH_NOT_FOUND" || msg === "PRODUCT_NOT_FOUND") {
      return NextResponse.json({ error: "Supplier or batch not found." }, { status: 404 });
    }
    if (msg === "NEGATIVE_STOCK_BLOCKED") {
      return NextResponse.json(
        { error: "Rule 1 violation: Return quantity exceeds available stock in the selected pool." },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
