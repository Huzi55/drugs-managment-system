import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  createSupplierRecord,
  listSuppliersWithReminders,
  updateSupplierRecord,
} from "@/db/store";
import { requirePermission } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const guard = requirePermission(req, "purchases.manage");
  if (!guard.ok) return guard.response;

  const data = listSuppliersWithReminders();
  return NextResponse.json(data);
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

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const address = typeof body.address === "string" ? body.address.trim() : null;
  const creditDays = Number(body.creditDays ?? 15);
  const expiryReturnDays = Number(body.expiryReturnDays ?? 30);
  const openingBalance = Number(body.openingBalance ?? 0);

  if (!name) {
    return NextResponse.json({ error: "Supplier name is required." }, { status: 400 });
  }
  if (!Number.isFinite(creditDays) || creditDays < 0) {
    return NextResponse.json({ error: "Credit days must be 0 or greater." }, { status: 400 });
  }
  if (!Number.isFinite(expiryReturnDays) || expiryReturnDays < 0) {
    return NextResponse.json({ error: "Expiry return days must be 0 or greater." }, { status: 400 });
  }
  if (!Number.isFinite(openingBalance) || openingBalance < 0) {
    return NextResponse.json({ error: "Opening balance must be 0 or greater." }, { status: 400 });
  }

  try {
    const supplier = createSupplierRecord({
      name,
      phone,
      address,
      creditDays,
      expiryReturnDays,
      openingBalance,
    });

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "SUPPLIER_CREATED",
      entityType: "supplier",
      entityId: supplier.id,
      newValue: {
        name: supplier.name,
        creditDays: supplier.creditDays,
        expiryReturnDays: supplier.expiryReturnDays,
        openingBalance: supplier.openingBalance,
      },
      reason: "Supplier added to directory",
    });

    return NextResponse.json({ supplier }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "CREATE_FAILED";
    if (msg === "SUPPLIER_EXISTS") {
      return NextResponse.json({ error: "A supplier with this name already exists." }, { status: 409 });
    }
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

  const supplierId = typeof body.supplierId === "string" ? body.supplierId : "";
  if (!supplierId) {
    return NextResponse.json({ error: "supplierId is required." }, { status: 400 });
  }

  try {
    const { previous, updated } = updateSupplierRecord(supplierId, {
      name: typeof body.name === "string" ? body.name : undefined,
      phone: typeof body.phone === "string" ? body.phone : undefined,
      address: body.address !== undefined ? (typeof body.address === "string" ? body.address : null) : undefined,
      creditDays: body.creditDays !== undefined ? Number(body.creditDays) : undefined,
      expiryReturnDays:
        body.expiryReturnDays !== undefined ? Number(body.expiryReturnDays) : undefined,
      openingBalance:
        body.openingBalance !== undefined ? Number(body.openingBalance) : undefined,
    });

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "SUPPLIER_UPDATED",
      entityType: "supplier",
      entityId: updated.id,
      oldValue: {
        name: previous.name,
        creditDays: previous.creditDays,
        expiryReturnDays: previous.expiryReturnDays,
        openingBalance: previous.openingBalance,
      },
      newValue: {
        name: updated.name,
        creditDays: updated.creditDays,
        expiryReturnDays: updated.expiryReturnDays,
        openingBalance: updated.openingBalance,
      },
      reason: "Supplier profile updated",
    });

    return NextResponse.json({ supplier: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UPDATE_FAILED";
    if (msg === "SUPPLIER_NOT_FOUND") {
      return NextResponse.json({ error: "Supplier not found." }, { status: 404 });
    }
    if (msg === "SUPPLIER_EXISTS") {
      return NextResponse.json({ error: "A supplier with this name already exists." }, { status: 409 });
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
