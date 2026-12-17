import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  createControlledCorrectionEntry,
  verifyAnyOwnerPin,
} from "@/db/store";
import { requireAuth } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { user } = auth.ctx;
  if (user.role !== "owner" && user.role !== "pharmacist") {
    return NextResponse.json(
      { error: "Only Owner or Pharmacist (with Owner PIN) can append DRAP correction entries." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parentEntryId = typeof body.parentEntryId === "string" ? body.parentEntryId.trim() : "";
  const deltaQty = Number(body.deltaQty);
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  const ownerPin = typeof body.ownerPin === "string" ? body.ownerPin.trim() : "";

  if (!parentEntryId) {
    return NextResponse.json({ error: "parentEntryId is required." }, { status: 400 });
  }
  if (!Number.isInteger(deltaQty) || deltaQty === 0) {
    return NextResponse.json(
      { error: "Correction delta quantity must be a non-zero integer (positive or negative)." },
      { status: 400 }
    );
  }
  if (reason.length < 3) {
    return NextResponse.json(
      { error: "A clear correction reason (minimum 3 characters) is required." },
      { status: 400 }
    );
  }

  let approver: { id: string; name: string } | null = null;
  if (user.role === "pharmacist") {
    if (!ownerPin) {
      return NextResponse.json(
        {
          error: "Pharmacist controlled register corrections require Owner PIN authorization.",
          code: "OWNER_PIN_REQUIRED",
        },
        { status: 403 }
      );
    }
    const verified = verifyAnyOwnerPin(ownerPin);
    if (!verified) {
      appendAuditLog({
        userId: user.id,
        username: user.username,
        role: user.role,
        action: "CONTROLLED_CORRECTION_PIN_FAILED",
        entityType: "controlled_drug_register",
        entityId: parentEntryId,
        reason,
      });
      return NextResponse.json({ error: "Invalid Owner PIN." }, { status: 403 });
    }
    approver = { id: verified.id, name: verified.name };
  }

  try {
    const result = createControlledCorrectionEntry({
      parentEntryId,
      deltaQty,
      reason,
      actorUserId: user.id,
      approverUserId: approver?.id ?? user.id,
    });

    appendAuditLog({
      userId: user.id,
      username: user.username,
      role: user.role,
      action: "CONTROLLED_REGISTER_CORRECTION",
      entityType: "controlled_drug_register",
      entityId: result.entry.id,
      newValue: {
        parentEntryId,
        refNo: result.entry.refNo,
        inQty: result.entry.inQty,
        outQty: result.entry.outQty,
        closingQty: result.entry.closingQty,
        newBatchQty: result.newBatchQty,
      },
      overrideByUserId: approver ? approver.id : null,
      overrideByName: approver ? approver.name : null,
      reason,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "CORRECTION_FAILED";
    if (msg === "NEGATIVE_STOCK_BLOCKED") {
      return NextResponse.json(
        { error: "Rule 1: Correction cannot reduce batch stock below zero." },
        { status: 400 }
      );
    }
    if (msg === "PARENT_ENTRY_NOT_FOUND") {
      return NextResponse.json({ error: "Parent register entry not found." }, { status: 404 });
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
