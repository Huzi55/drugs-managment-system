import { NextRequest, NextResponse } from "next/server";
import type { UserRole } from "@/db/schema";
import {
  appendAuditLog,
  getAllRolePermissions,
  setRolePermission,
} from "@/db/store";
import { requireAuth, requirePermission } from "@/lib/auth";
import { PERMISSION_KEYS, type PermissionKey } from "@/lib/permissions";

const ALLOWED_ROLES: UserRole[] = ["owner", "pharmacist", "cashier", "admin"];

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  return NextResponse.json({ permissionsByRole: getAllRolePermissions() });
}

export async function PATCH(req: NextRequest) {
  const guard = requirePermission(req, "system.admin");
  if (!guard.ok) return guard.response;

  let body: { role?: unknown; permissionKey?: unknown; allowed?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const role = typeof body.role === "string" ? (body.role as UserRole) : null;
  const permissionKey =
    typeof body.permissionKey === "string" ? (body.permissionKey as PermissionKey) : null;

  if (!role || !ALLOWED_ROLES.includes(role)) {
    return NextResponse.json({ error: "Invalid role." }, { status: 400 });
  }
  if (!permissionKey || !PERMISSION_KEYS.includes(permissionKey)) {
    return NextResponse.json({ error: "Invalid permission key." }, { status: 400 });
  }
  if (typeof body.allowed !== "boolean") {
    return NextResponse.json({ error: "allowed must be boolean." }, { status: 400 });
  }

  try {
    const { oldAllowed, newAllowed } = setRolePermission(role, permissionKey, body.allowed);

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "PERMISSION_UPDATED",
      entityType: "role_permission",
      entityId: `${role}:${permissionKey}`,
      oldValue: { allowed: oldAllowed },
      newValue: { allowed: newAllowed },
      reason: `Updated ${role} permission for ${permissionKey}`,
    });

    return NextResponse.json({
      permissionsByRole: getAllRolePermissions(),
    });
  } catch (err) {
    if (err instanceof Error && err.message === "PERMISSION_LOCKED_BY_COMPLIANCE") {
      return NextResponse.json(
        { error: "This permission is locked by DRAP / pharmacy compliance rules." },
        { status: 403 }
      );
    }
    return NextResponse.json({ error: "Failed to update permission." }, { status: 500 });
  }
}
