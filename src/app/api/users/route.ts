import { NextRequest, NextResponse } from "next/server";
import type { UserRole } from "@/db/schema";
import {
  appendAuditLog,
  createUserRecord,
  getUserById,
  listUsers,
  updateOwnerPin,
  updateUserPassword,
  updateUserRole,
  updateUserStatus,
} from "@/db/store";
import { requirePermission } from "@/lib/auth";

const ALLOWED_ROLES: UserRole[] = ["owner", "pharmacist", "cashier", "admin"];

export async function GET(req: NextRequest) {
  const guard = requirePermission(req, "system.admin");
  if (!guard.ok) return guard.response;

  return NextResponse.json({ users: listUsers() });
}

export async function POST(req: NextRequest) {
  const guard = requirePermission(req, "system.admin");
  if (!guard.ok) return guard.response;

  let body: {
    name?: unknown;
    username?: unknown;
    password?: unknown;
    role?: unknown;
    pharmacistLicenseNo?: unknown;
    pin?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const role = typeof body.role === "string" ? (body.role as UserRole) : null;
  const pharmacistLicenseNo =
    typeof body.pharmacistLicenseNo === "string" ? body.pharmacistLicenseNo.trim() : null;
  const pin = typeof body.pin === "string" ? body.pin.trim() : null;

  if (!name || name.length < 2) {
    return NextResponse.json({ error: "Full name is required (min 2 chars)." }, { status: 400 });
  }
  if (!username || !/^[a-z0-9_.-]{3,32}$/.test(username)) {
    return NextResponse.json(
      { error: "Username must be 3-32 characters (letters, numbers, _, ., -)." },
      { status: 400 }
    );
  }
  if (!password || password.length < 6) {
    return NextResponse.json({ error: "Password must be at least 6 characters." }, { status: 400 });
  }
  if (!role || !ALLOWED_ROLES.includes(role)) {
    return NextResponse.json({ error: "Invalid role." }, { status: 400 });
  }
  if (role === "owner" && guard.ctx.user.role !== "owner") {
    return NextResponse.json({ error: "Only an Owner can create another Owner account." }, { status: 403 });
  }
  if (role === "pharmacist" && !pharmacistLicenseNo) {
    return NextResponse.json(
      { error: "Pharmacist License No. is required for Pharmacist accounts (DRAP compliance)." },
      { status: 400 }
    );
  }
  if (pin && !/^\d{4,8}$/.test(pin)) {
    return NextResponse.json({ error: "Owner PIN must be 4 to 8 digits." }, { status: 400 });
  }

  try {
    const created = createUserRecord({
      name,
      username,
      password,
      role,
      pharmacistLicenseNo,
      pin,
    });

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "USER_CREATED",
      entityType: "user",
      entityId: created.id,
      newValue: { username: created.username, role: created.role, isActive: created.isActive },
      reason: `Created ${created.role} account`,
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "USERNAME_EXISTS") {
      return NextResponse.json({ error: "Username already exists." }, { status: 409 });
    }
    return NextResponse.json({ error: "Failed to create user." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const guard = requirePermission(req, "system.admin");
  if (!guard.ok) return guard.response;

  let body: {
    userId?: unknown;
    action?: unknown;
    isActive?: unknown;
    role?: unknown;
    pharmacistLicenseNo?: unknown;
    newPin?: unknown;
    newPassword?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action : "";
  const userId = typeof body.userId === "string" ? body.userId : "";

  if (action === "update_owner_pin") {
    if (guard.ctx.user.role !== "owner") {
      return NextResponse.json({ error: "Only the Owner can set or change the Owner PIN." }, { status: 403 });
    }
    const newPin = typeof body.newPin === "string" ? body.newPin.trim() : "";
    if (!/^\d{4,8}$/.test(newPin)) {
      return NextResponse.json({ error: "Owner PIN must be 4 to 8 numeric digits." }, { status: 400 });
    }
    const targetOwnerId = userId || guard.ctx.user.id;
    try {
      const updated = updateOwnerPin(targetOwnerId, newPin);
      appendAuditLog({
        userId: guard.ctx.user.id,
        username: guard.ctx.user.username,
        role: guard.ctx.user.role,
        action: "OWNER_PIN_UPDATED",
        entityType: "user",
        entityId: updated.id,
        oldValue: { pinConfigured: true },
        newValue: { pinConfigured: true },
        reason: "Owner override PIN updated",
      });
      return NextResponse.json({ user: updated });
    } catch {
      return NextResponse.json({ error: "Owner account not found." }, { status: 404 });
    }
  }

  if (!userId) {
    return NextResponse.json({ error: "userId is required." }, { status: 400 });
  }

  const targetUser = getUserById(userId);
  if (!targetUser) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  if (targetUser.role === "owner" && guard.ctx.user.role !== "owner") {
    return NextResponse.json(
      { error: "Only an Owner can modify an Owner account." },
      { status: 403 }
    );
  }

  if (action === "toggle_active") {
    if (userId === guard.ctx.user.id && body.isActive === false) {
      return NextResponse.json({ error: "You cannot deactivate your own active session account." }, { status: 400 });
    }
    const isActive = Boolean(body.isActive);
    try {
      const { previous, updated } = updateUserStatus(userId, isActive);
      appendAuditLog({
        userId: guard.ctx.user.id,
        username: guard.ctx.user.username,
        role: guard.ctx.user.role,
        action: isActive ? "USER_ACTIVATED" : "USER_DEACTIVATED",
        entityType: "user",
        entityId: updated.id,
        oldValue: { isActive: previous.isActive },
        newValue: { isActive: updated.isActive },
        reason: `Account ${isActive ? "activated" : "deactivated"} by ${guard.ctx.user.username}`,
      });
      return NextResponse.json({ user: updated });
    } catch {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }
  }

  if (action === "update_role") {
    const role = typeof body.role === "string" ? (body.role as UserRole) : null;
    if (!role || !ALLOWED_ROLES.includes(role)) {
      return NextResponse.json({ error: "Invalid role." }, { status: 400 });
    }
    if (role === "owner" && guard.ctx.user.role !== "owner") {
      return NextResponse.json({ error: "Only an Owner can assign the Owner role." }, { status: 403 });
    }
    if (userId === guard.ctx.user.id && role !== targetUser.role) {
      return NextResponse.json({ error: "You cannot change your own active session role." }, { status: 400 });
    }
    const license =
      typeof body.pharmacistLicenseNo === "string" ? body.pharmacistLicenseNo.trim() : undefined;
    const effectiveLicense = license !== undefined ? license : targetUser.pharmacistLicenseNo || "";
    if (role === "pharmacist" && !effectiveLicense) {
      return NextResponse.json(
        { error: "Pharmacist License No. is required for Pharmacist accounts (DRAP compliance)." },
        { status: 400 }
      );
    }
    try {
      const { previous, updated } = updateUserRole(userId, role, license);
      appendAuditLog({
        userId: guard.ctx.user.id,
        username: guard.ctx.user.username,
        role: guard.ctx.user.role,
        action: "USER_ROLE_UPDATED",
        entityType: "user",
        entityId: updated.id,
        oldValue: { role: previous.role, license: previous.pharmacistLicenseNo },
        newValue: { role: updated.role, license: updated.pharmacistLicenseNo },
        reason: "User role updated",
      });
      return NextResponse.json({ user: updated });
    } catch {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }
  }

  if (action === "reset_password") {
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters and include both letters and numbers." },
        { status: 400 }
      );
    }
    try {
      const updated = updateUserPassword(userId, newPassword);
      appendAuditLog({
        userId: guard.ctx.user.id,
        username: guard.ctx.user.username,
        role: guard.ctx.user.role,
        action: "USER_PASSWORD_RESET",
        entityType: "user",
        entityId: updated.id,
        newValue: { username: updated.username, passwordReset: true },
        reason: `Password reset by ${guard.ctx.user.username}`,
      });
      return NextResponse.json({ user: updated });
    } catch {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
