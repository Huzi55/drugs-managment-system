import { NextRequest, NextResponse } from "next/server";
import type { PaymentMethod } from "@/db/schema";
import { appendAuditLog, recordCustomerCreditPayment } from "@/db/store";
import { requirePermission } from "@/lib/auth";

const ALLOWED_METHODS: PaymentMethod[] = [
  "cash",
  "card",
  "jazzcash",
  "easypaisa",
  "bank_raast",
];

export async function POST(req: NextRequest) {
  const guard = requirePermission(req, "pos.billing");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const customerId = typeof body.customerId === "string" ? body.customerId.trim() : "";
  const amount = Number(body.amount ?? 0);
  const paymentMethod: PaymentMethod = ALLOWED_METHODS.includes(
    body.paymentMethod as PaymentMethod
  )
    ? (body.paymentMethod as PaymentMethod)
    : "cash";
  const notes = typeof body.notes === "string" ? body.notes.trim() : null;

  if (!customerId) {
    return NextResponse.json({ error: "customerId is required." }, { status: 400 });
  }

  try {
    const result = recordCustomerCreditPayment({
      customerId,
      amount,
      paymentMethod,
      notes,
      actorUserId: guard.ctx.user.id,
    });

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "CUSTOMER_CREDIT_PAYMENT",
      entityType: "customer",
      entityId: customerId,
      newValue: {
        amount: result.entry.credit,
        paymentMethod,
        shiftId: result.shiftId,
        remainingBalance: result.customer.creditBalance,
      },
      reason: notes || `Recorded credit repayment via ${paymentMethod}`,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "PAYMENT_FAILED";
    if (msg === "CREDIT_MODULE_DISABLED") {
      return NextResponse.json(
        { error: "Customer Credit / Udhaar module is disabled in Settings." },
        { status: 403 }
      );
    }
    if (msg === "CREDIT_CUSTOMER_REQUIRED") {
      return NextResponse.json(
        { error: "Credit repayments cannot be posted against Walk-in Customer." },
        { status: 400 }
      );
    }
    if (msg === "CUSTOMER_NOT_FOUND") {
      return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    }
    if (msg === "INVALID_PAYMENT_AMOUNT") {
      return NextResponse.json(
        { error: "Repayment amount must be greater than zero." },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
