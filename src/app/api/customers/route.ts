import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  createCustomerRecord,
  getCustomerDetail,
  getSettings,
  listCustomers,
  updateCustomerRecord,
} from "@/db/store";
import { requirePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  const guard = requirePermission(req, "pos.billing");
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id")?.trim();
  if (id) {
    try {
      const detail = getCustomerDetail(id);
      return NextResponse.json(detail);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "CUSTOMER_NOT_FOUND";
      return NextResponse.json({ error: msg }, { status: 404 });
    }
  }

  const search = searchParams.get("search") || searchParams.get("phone") || undefined;
  const settingsRow = getSettings();
  return NextResponse.json({
    customers: listCustomers(search),
    loyaltyPointsPer100Pkr: settingsRow.loyaltyPointsPer100Pkr ?? 1,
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

  const name = typeof body.name === "string" ? body.name : "";
  const phone = typeof body.phone === "string" ? body.phone : "";
  const regularMedsNotes =
    typeof body.regularMedsNotes === "string" ? body.regularMedsNotes : null;

  try {
    const customer = createCustomerRecord({ name, phone, regularMedsNotes });
    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "CUSTOMER_CREATED",
      entityType: "customer",
      entityId: customer.id,
      newValue: {
        name: customer.name,
        phone: customer.phone,
      },
      reason: `Registered customer ${customer.name}`,
    });
    return NextResponse.json({ customer }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "CUSTOMER_CREATE_FAILED";
    if (msg === "CUSTOMER_NAME_REQUIRED") {
      return NextResponse.json({ error: "Customer name must be at least 2 characters." }, { status: 400 });
    }
    if (msg === "CUSTOMER_PHONE_INVALID") {
      return NextResponse.json({ error: "Enter a valid phone number (at least 7 digits)." }, { status: 400 });
    }
    if (msg === "CUSTOMER_PHONE_EXISTS") {
      return NextResponse.json({ error: "A customer with this phone number already exists." }, { status: 409 });
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  const guard = requirePermission(req, "pos.billing");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) {
    return NextResponse.json({ error: "Customer ID is required." }, { status: 400 });
  }

  let creditLimit: number | undefined;
  if (body.creditLimit !== undefined) {
    if (!hasPermission(guard.ctx.user.role, "reports.profit_cost", guard.ctx.permissions)) {
      return NextResponse.json(
        { error: "Only the Owner (reports.profit_cost) can modify customer credit limits." },
        { status: 403 }
      );
    }
    const parsedLimit = Number(body.creditLimit);
    if (!Number.isFinite(parsedLimit) || parsedLimit < 0) {
      return NextResponse.json(
        { error: "Credit limit must be a non-negative number." },
        { status: 400 }
      );
    }
    creditLimit = parsedLimit;
  }

  try {
    const { previous, updated } = updateCustomerRecord({
      id,
      name: typeof body.name === "string" ? body.name : undefined,
      phone: typeof body.phone === "string" ? body.phone : undefined,
      creditLimit,
      regularMedsNotes:
        typeof body.regularMedsNotes === "string" || body.regularMedsNotes === null
          ? body.regularMedsNotes
          : undefined,
    });

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "CUSTOMER_UPDATED",
      entityType: "customer",
      entityId: updated.id,
      oldValue: {
        name: previous.name,
        phone: previous.phone,
        creditLimit: previous.creditLimit,
        regularMedsNotes: previous.regularMedsNotes,
      },
      newValue: {
        name: updated.name,
        phone: updated.phone,
        creditLimit: updated.creditLimit,
        regularMedsNotes: updated.regularMedsNotes,
      },
      reason: `Updated customer ${updated.name}`,
    });

    return NextResponse.json({ customer: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "CUSTOMER_UPDATE_FAILED";
    if (msg === "CUSTOMER_NOT_FOUND") {
      return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    }
    if (msg === "CUSTOMER_PHONE_EXISTS") {
      return NextResponse.json({ error: "Another customer already uses this phone number." }, { status: 409 });
    }
    if (msg === "CANNOT_MODIFY_WALKIN_PHONE") {
      return NextResponse.json({ error: "Walk-in patient phone cannot be modified." }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
