import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  createHeldBill,
  discardHeldBill,
  listHeldBills,
  resumeHeldBill,
} from "@/db/store";
import { requirePermission } from "@/lib/auth";
import type { HeldCartLineInput } from "@/lib/phase2-helpers";

export async function GET(req: NextRequest) {
  const guard = requirePermission(req, "pos.billing");
  if (!guard.ok) return guard.response;

  return NextResponse.json({
    heldBills: listHeldBills(),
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

  // Resume action: re-validates live FEFO stock & removes held record
  if (body.action === "resume") {
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) {
      return NextResponse.json({ error: "Held bill ID is required." }, { status: 400 });
    }
    try {
      const resumed = resumeHeldBill(id);
      appendAuditLog({
        userId: guard.ctx.user.id,
        username: guard.ctx.user.username,
        role: guard.ctx.user.role,
        action: "POS_BILL_RESUMED",
        entityType: "held_bill",
        entityId: resumed.heldBill.id,
        newValue: {
          holdNo: resumed.heldBill.holdNo,
          label: resumed.heldBill.label,
          validatedItemsCount: resumed.validatedItems.length,
          droppedCount: resumed.droppedCount,
          warningsCount: resumed.warnings.length,
        },
        reason: `Resumed held bill ${resumed.heldBill.holdNo}`,
      });
      return NextResponse.json({
        ...resumed,
        heldBills: listHeldBills(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "RESUME_FAILED";
      if (msg === "HELD_BILL_NOT_FOUND") {
        return NextResponse.json({ error: "Held bill not found." }, { status: 404 });
      }
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  // Hold action: save cart without deducting stock
  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    return NextResponse.json({ error: "Cannot hold an empty cart." }, { status: 400 });
  }

  try {
    const heldBill = createHeldBill({
      label: typeof body.label === "string" ? body.label : null,
      customerId: typeof body.customerId === "string" ? body.customerId : null,
      items: rawItems as HeldCartLineInput[],
      billDiscount: Number(body.billDiscount ?? 0),
      patientName: typeof body.patientName === "string" ? body.patientName : null,
      patientCnicOrPhone:
        typeof body.patientCnicOrPhone === "string" ? body.patientCnicOrPhone : null,
      doctorName: typeof body.doctorName === "string" ? body.doctorName : null,
      prescriptionRef: typeof body.prescriptionRef === "string" ? body.prescriptionRef : null,
      prescriptionImageUrl:
        typeof body.prescriptionImageUrl === "string" ? body.prescriptionImageUrl : null,
      isCredit: Boolean(body.isCredit),
      heldByUserId: guard.ctx.user.id,
    });

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "POS_BILL_HELD",
      entityType: "held_bill",
      entityId: heldBill.id,
      newValue: {
        holdNo: heldBill.holdNo,
        label: heldBill.label,
        itemsCount: heldBill.itemsCount,
        estimatedTotal: heldBill.estimatedTotal,
      },
      reason: `Held bill ${heldBill.holdNo} (${heldBill.label})`,
    });

    return NextResponse.json(
      {
        heldBill,
        heldBills: listHeldBills(),
      },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "HOLD_FAILED";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const guard = requirePermission(req, "pos.billing");
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  let id = searchParams.get("id")?.trim() || "";
  if (!id) {
    try {
      const body = (await req.json()) as Record<string, unknown>;
      id = typeof body.id === "string" ? body.id.trim() : "";
    } catch {
      // Ignore empty body
    }
  }

  if (!id) {
    return NextResponse.json({ error: "Held bill ID is required." }, { status: 400 });
  }

  try {
    const discarded = discardHeldBill(id);
    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "POS_BILL_HELD_DISCARDED",
      entityType: "held_bill",
      entityId: discarded.id,
      oldValue: {
        holdNo: discarded.holdNo,
        label: discarded.label,
        itemsCount: discarded.itemsCount,
        estimatedTotal: discarded.estimatedTotal,
      },
      reason: `Discarded held bill ${discarded.holdNo}`,
    });

    return NextResponse.json({
      discarded,
      heldBills: listHeldBills(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "DISCARD_FAILED";
    if (msg === "HELD_BILL_NOT_FOUND") {
      return NextResponse.json({ error: "Held bill not found." }, { status: 404 });
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
