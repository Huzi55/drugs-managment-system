import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  getSupplierLedgerAndReminders,
  recordSupplierPayment,
} from "@/db/store";
import { requirePermission } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const guard = requirePermission(req, "purchases.manage");
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const supplierId = searchParams.get("supplierId") || undefined;

  return NextResponse.json(getSupplierLedgerAndReminders(supplierId));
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
  const purchaseId = typeof body.purchaseId === "string" ? body.purchaseId : null;
  const amount = Number(body.amount);
  const methodRaw = typeof body.paymentMethod === "string" ? body.paymentMethod : "cash";
  const referenceNo = typeof body.referenceNo === "string" ? body.referenceNo.trim() : null;
  const paymentDate =
    typeof body.paymentDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.paymentDate)
      ? body.paymentDate
      : new Date().toISOString().slice(0, 10);
  const notes = typeof body.notes === "string" ? body.notes.trim() : null;

  if (!supplierId) {
    return NextResponse.json({ error: "Supplier is required." }, { status: 400 });
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: "Payment amount must be greater than 0." }, { status: 400 });
  }
  if (methodRaw !== "cash" && methodRaw !== "bank" && methodRaw !== "cheque") {
    return NextResponse.json({ error: "Payment method must be cash, bank, or cheque." }, { status: 400 });
  }

  try {
    const result = recordSupplierPayment({
      supplierId,
      purchaseId,
      amount,
      paymentMethod: methodRaw,
      referenceNo,
      paymentDate,
      notes,
    });

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "SUPPLIER_PAYMENT_RECORDED",
      entityType: "supplier_ledger",
      entityId: result.ledgerEntry.id,
      newValue: {
        supplierId,
        purchaseId,
        amount,
        paymentMethod: methodRaw,
        referenceNo,
        newSupplierBalance: result.newSupplierBalance,
      },
      reason: notes || `Supplier payment (${methodRaw})`,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "PAYMENT_FAILED";
    if (msg === "SUPPLIER_NOT_FOUND") {
      return NextResponse.json({ error: "Supplier not found." }, { status: 404 });
    }
    if (msg === "SUPPLIER_NO_PAYABLE_BALANCE") {
      return NextResponse.json(
        { error: "This supplier has no outstanding payable balance to pay." },
        { status: 400 }
      );
    }
    if (msg === "PAYMENT_EXCEEDS_BALANCE") {
      return NextResponse.json(
        { error: "Payment amount cannot exceed the supplier's current payable balance." },
        { status: 400 }
      );
    }
    if (msg === "INVALID_PAYMENT_AMOUNT") {
      return NextResponse.json(
        { error: "Payment amount must be greater than 0." },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
