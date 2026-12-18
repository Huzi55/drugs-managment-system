import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  createSaleBill,
  listSales,
  verifyAnyOwnerPin,
  type CreateSaleLineInput,
  type CreateSalePaymentInput,
} from "@/db/store";
import { requireAuth, requirePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import type { PaymentMethod } from "@/db/schema";
import type { SaleUnitLevel } from "@/lib/pos";

function stripSaleCost<T extends { items: Array<Record<string, unknown>> }>(sale: T): T {
  return {
    ...sale,
    items: sale.items.map(({ costSnapshot: _cs, ...itemRest }) => {
      void _cs;
      return itemRest;
    }),
  };
}

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const canViewCost = hasPermission(
    auth.ctx.user.role,
    "reports.profit_cost",
    auth.ctx.permissions
  );

  const { searchParams } = new URL(req.url);
  const billNo = searchParams.get("bill_no") || searchParams.get("billNo") || undefined;
  const status = searchParams.get("status") || "all";
  const shiftId = searchParams.get("shiftId") || undefined;
  const limit = Number(searchParams.get("limit") || 100);

  return NextResponse.json({
    sales: listSales({ billNo, status, shiftId, limit, includeCost: canViewCost }),
  });
}

export async function POST(req: NextRequest) {
  const guard = requirePermission(req, "pos.billing");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const rawItems = Array.isArray(body.items) ? body.items : [];
  const rawPayments = Array.isArray(body.payments) ? body.payments : [];
  const billDiscount = Number(body.billDiscount ?? 0);
  const patientName = typeof body.patientName === "string" ? body.patientName : null;
  const patientCnicOrPhone =
    typeof body.patientCnicOrPhone === "string" ? body.patientCnicOrPhone : null;
  const doctorName = typeof body.doctorName === "string" ? body.doctorName : null;
  const prescriptionRef = typeof body.prescriptionRef === "string" ? body.prescriptionRef : null;
  const customerId = typeof body.customerId === "string" ? body.customerId : null;
  const isCredit = body.isCredit === true;
  const prescriptionImageUrl =
    typeof body.prescriptionImageUrl === "string" ? body.prescriptionImageUrl.trim() || null : null;
  const ownerPin = typeof body.ownerPin === "string" ? body.ownerPin.trim() : "";
  const overrideReason =
    typeof body.overrideReason === "string" ? body.overrideReason.trim() : "";

  if (rawItems.length === 0) {
    return NextResponse.json({ error: "Cart is empty." }, { status: 400 });
  }

  const parsedItems: CreateSaleLineInput[] = rawItems.map((raw) => {
    const r = raw as Record<string, unknown>;
    const uRaw = String(r.unitLevel || "strip");
    const unitLevel: SaleUnitLevel =
      uRaw === "box" || uRaw === "tablet" ? uRaw : "strip";
    return {
      productId: String(r.productId || ""),
      unitLevel,
      qtySold: Number(r.qtySold ?? 0),
      unitPrice: r.unitPrice !== undefined ? Number(r.unitPrice) : undefined,
      itemDiscount: r.itemDiscount !== undefined ? Number(r.itemDiscount) : 0,
      preferredBatchId: typeof r.preferredBatchId === "string" ? r.preferredBatchId : null,
    };
  });

  const allowedMethods: PaymentMethod[] = [
    "cash",
    "card",
    "jazzcash",
    "easypaisa",
    "bank_raast",
  ];
  const parsedPayments: CreateSalePaymentInput[] = rawPayments.map((raw) => {
    const r = raw as Record<string, unknown>;
    const method = allowedMethods.includes(r.method as PaymentMethod)
      ? (r.method as PaymentMethod)
      : "cash";
    return {
      method,
      amount: Number(r.amount ?? 0),
      tenderedAmount: r.tenderedAmount !== undefined ? Number(r.tenderedAmount) : undefined,
    };
  });

  let overrideOwner: { id: string; name: string } | null = null;
  if (ownerPin) {
    if (overrideReason.length < 3) {
      return NextResponse.json(
        { error: "Override reason is required with Owner PIN." },
        { status: 400 }
      );
    }
    const owner = verifyAnyOwnerPin(ownerPin);
    if (!owner) {
      appendAuditLog({
        userId: guard.ctx.user.id,
        username: guard.ctx.user.username,
        role: guard.ctx.user.role,
        action: "POS_DISCOUNT_OVERRIDE_FAILED",
        entityType: "sale",
        entityId: "NEW_BILL",
        reason: `Invalid Owner PIN attempted: ${overrideReason}`,
      });
      return NextResponse.json({ error: "Invalid Owner PIN." }, { status: 403 });
    }
    overrideOwner = { id: owner.id, name: owner.name };
  }

  try {
    const result = createSaleBill({
      cashierId: guard.ctx.user.id,
      cashierRole: guard.ctx.user.role,
      permissions: guard.ctx.permissions,
      items: parsedItems,
      billDiscount,
      payments: parsedPayments,
      patientName,
      patientCnicOrPhone,
      doctorName,
      prescriptionRef,
      customerId,
      isCredit,
      prescriptionImageUrl,
      hasDiscountPinOverride: Boolean(overrideOwner),
      hasCreditPinOverride: Boolean(overrideOwner),
    });

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: overrideOwner ? "SALE_COMPLETED_WITH_OVERRIDE" : "SALE_COMPLETED",
      entityType: "sale",
      entityId: result.sale.id,
      newValue: {
        billNo: result.sale.billNo,
        netTotal: result.sale.netTotal,
        gstAmount: result.sale.gstAmount,
        fbrInvoiceNo: result.sale.fbrInvoiceNo,
        isCredit: result.sale.isCredit,
        creditAmount: result.creditAmount,
        discountTotal: result.sale.discountTotal,
        effectiveDiscountPct: result.effectiveDiscountPct,
        controlledEntries: result.controlledEntries.length,
        customerId: result.sale.customerId,
        loyaltyPointsEarned: result.loyaltyPointsEarned,
      },
      overrideByUserId: overrideOwner?.id ?? null,
      overrideByName: overrideOwner?.name ?? null,
      reason: overrideOwner
        ? `Manager override (${result.effectiveDiscountPct}% disc / credit): ${overrideReason}`
        : `Completed bill ${result.sale.billNo}`,
    });

    const canViewCost = hasPermission(
      guard.ctx.user.role,
      "reports.profit_cost",
      guard.ctx.permissions
    );
    const responsePayload = canViewCost
      ? result
      : {
          ...result,
          sale: stripSaleCost(
            result.sale as unknown as { items: Array<Record<string, unknown>> }
          ),
        };

    return NextResponse.json(responsePayload, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "SALE_FAILED";
    if (msg === "NO_OPEN_SHIFT") {
      return NextResponse.json(
        { error: "Rule 11: Billing requires an open shift. Please open a counter shift first." },
        { status: 400 }
      );
    }
    if (msg === "CONTROLLED_CASHIER_BLOCKED") {
      return NextResponse.json(
        { error: "Rule 5: Controlled drug billing requires the pos.controlled_drug_sale permission." },
        { status: 403 }
      );
    }
    if (msg === "CONTROLLED_PATIENT_DETAILS_REQUIRED") {
      return NextResponse.json(
        { error: "Rule 5: Patient Name, Doctor Name, and Prescription Reference are mandatory for controlled drugs." },
        { status: 400 }
      );
    }
    if (msg === "EXPIRED_BATCH_BLOCKED") {
      return NextResponse.json(
        { error: "Rule 3: Expired stock is automatically blocked across all roles." },
        { status: 400 }
      );
    }
    if (msg === "INSUFFICIENT_STOCK") {
      return NextResponse.json(
        { error: "Rule 1: Negative stock blocked — insufficient non-expired sellable quantity." },
        { status: 400 }
      );
    }
    if (msg === "DISCOUNT_OVERRIDE_REQUIRED") {
      return NextResponse.json(
        {
          error: "Rule 8: Discount requires discount permission or Owner PIN authorization.",
          code: "OWNER_PIN_REQUIRED",
        },
        { status: 403 }
      );
    }
    if (msg.startsWith("LOOSE_NOT_ALLOWED:")) {
      return NextResponse.json(
        { error: `Loose unit selling is disabled for ${msg.split(":")[1]}.` },
        { status: 400 }
      );
    }
    if (msg.startsWith("INVALID_QUANTITY:")) {
      return NextResponse.json(
        { error: `Rule 1: Quantity sold must be a positive whole integer for ${msg.split(":")[1]}.` },
        { status: 400 }
      );
    }
    if (msg.startsWith("PRICE_EXCEEDS_MRP:")) {
      return NextResponse.json(
        { error: `Rule 6: Selling price cannot exceed MRP for ${msg.split(":")[1]}.` },
        { status: 400 }
      );
    }
    if (msg === "INSUFFICIENT_PAYMENT") {
      return NextResponse.json(
        { error: "Payment total must cover the net bill amount." },
        { status: 400 }
      );
    }
    if (msg === "CREDIT_MODULE_DISABLED") {
      return NextResponse.json(
        { error: "Customer Credit / Udhaar module is disabled in Settings." },
        { status: 403 }
      );
    }
    if (msg === "CREDIT_CUSTOMER_REQUIRED") {
      return NextResponse.json(
        { error: "Please select a registered customer (not Walk-in) for Credit / Udhaar sales." },
        { status: 400 }
      );
    }
    if (msg === "CREDIT_LIMIT_EXCEEDED") {
      return NextResponse.json(
        {
          error: "Customer credit limit exceeded. Owner PIN override is required.",
          code: "OWNER_PIN_REQUIRED",
        },
        { status: 403 }
      );
    }
    if (msg === "INVALID_PRESCRIPTION_IMAGE") {
      return NextResponse.json(
        { error: "Invalid prescription image reference." },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
