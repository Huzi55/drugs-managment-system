import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  findUserByUsername,
  getRolePermissionsMap,
  getSettings,
  toPublicUser,
} from "@/db/store";
import {
  attachSessionCookie,
  signSessionToken,
  verifyCsrfProtection,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  if (!verifyCsrfProtection(req)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let body: { username?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!username || !password) {
    return NextResponse.json({ error: "Username and password are required." }, { status: 400 });
  }

  const user = findUserByUsername(username);
  if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
    return NextResponse.json({ error: "INVALID_CREDENTIALS" }, { status: 401 });
  }

  if (!user.isActive) {
    return NextResponse.json({ error: "ACCOUNT_INACTIVE" }, { status: 403 });
  }

  const publicUser = toPublicUser(user);
  const permissions = getRolePermissionsMap(publicUser.role);
  const { token, expiresAt } = signSessionToken(publicUser);
  const settings = getSettings();

  appendAuditLog({
    userId: publicUser.id,
    username: publicUser.username,
    role: publicUser.role,
    action: "USER_LOGIN",
    entityType: "session",
    entityId: publicUser.id,
    newValue: { role: publicUser.role },
    reason: "Counter workspace sign-in",
  });

  const res = NextResponse.json({
    user: publicUser,
    permissions,
    expiresAt,
    token,
    settings,
  });
  attachSessionCookie(res, req, token, expiresAt);
  return res;
}
