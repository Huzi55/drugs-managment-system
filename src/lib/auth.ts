import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  findUserById,
  getRolePermissionsMap,
  toPublicUser,
  type PublicUser,
} from "@/db/store";
import { hasPermission, type PermissionKey } from "@/lib/permissions";
import { getOrCreateRuntimeSecret } from "@/lib/runtime-secrets";

export const SESSION_COOKIE_NAME = "medcore_session";

interface SessionPayload {
  sub: string;
  role: PublicUser["role"];
  iat: number;
  exp: number;
}

function getSigningSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  return getOrCreateRuntimeSecret("sessionSecret");
}

export function getSessionTtlMs(): number {
  const minutes = Number(process.env.SESSION_TTL_MINUTES || 480);
  const safeMinutes = Number.isFinite(minutes) && minutes >= 5 ? minutes : 480;
  return safeMinutes * 60 * 1000;
}

export function getIdleTimeoutMinutes(): number {
  const raw = process.env.IDLE_TIMEOUT_MINUTES?.trim();
  if (raw === "0") return 0;
  if (!raw) return 30;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 5) return 30;
  return Math.floor(parsed);
}

export function signSessionToken(user: PublicUser): { token: string; expiresAt: number } {
  const now = Date.now();
  const expiresAt = now + getSessionTtlMs();
  const payload: SessionPayload = {
    sub: user.id,
    role: user.role,
    iat: now,
    exp: expiresAt,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encodedPayload)
    .digest("base64url");
  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt,
  };
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [encodedPayload, providedSig] = parts;
    const expectedSig = crypto
      .createHmac("sha256", getSigningSecret())
      .update(encodedPayload)
      .digest("base64url");

    const sigBuf = Buffer.from(providedSig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as SessionPayload;
    if (!payload.sub || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function extractTokenFromRequest(req: NextRequest): string | null {
  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  return cookieToken || null;
}

export function verifyCsrfProtection(req: NextRequest): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }
  if (req.headers.get("x-requested-with") === "XMLHttpRequest") {
    return true;
  }
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

export interface AuthenticatedContext {
  user: PublicUser;
  permissions: Record<string, boolean>;
  expiresAt: number;
}

export function getAuthenticatedContext(req: NextRequest): AuthenticatedContext | null {
  const token = extractTokenFromRequest(req);
  if (!token) return null;
  const payload = verifySessionToken(token);
  if (!payload) return null;
  const record = findUserById(payload.sub);
  if (!record || !record.isActive) return null;
  const publicUser = toPublicUser(record);
  const permissions = getRolePermissionsMap(publicUser.role);
  return {
    user: publicUser,
    permissions,
    expiresAt: payload.exp,
  };
}

export function requireAuth(
  req: NextRequest
): { ok: true; ctx: AuthenticatedContext } | { ok: false; response: NextResponse } {
  if (!verifyCsrfProtection(req)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "CSRF validation failed." }, { status: 403 }),
    };
  }
  const ctx = getAuthenticatedContext(req);
  if (!ctx) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Authentication required or session expired." }, { status: 401 }),
    };
  }
  return { ok: true, ctx };
}

export function requirePermission(
  req: NextRequest,
  permissionKey: PermissionKey
): { ok: true; ctx: AuthenticatedContext } | { ok: false; response: NextResponse } {
  const auth = requireAuth(req);
  if (!auth.ok) return auth;
  if (!hasPermission(auth.ctx.user.role, permissionKey, auth.ctx.permissions)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: `Permission denied: requires ${permissionKey}` },
        { status: 403 }
      ),
    };
  }
  return auth;
}

export function attachSessionCookie(res: NextResponse, req: NextRequest, token: string, expiresAt: number): void {
  const isHttps =
    req.headers.get("x-forwarded-proto") === "https" ||
    req.url.startsWith("https://") ||
    process.env.NODE_ENV === "production";

  const maxAgeSeconds = Math.max(60, Math.floor((expiresAt - Date.now()) / 1000));
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.headers.append("Set-Cookie", parts.join("; "));
}

export function clearSessionCookie(res: NextResponse, req: NextRequest): void {
  const isHttps =
    req.headers.get("x-forwarded-proto") === "https" ||
    req.url.startsWith("https://") ||
    process.env.NODE_ENV === "production";

  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "Max-Age=0",
  ];
  if (isHttps) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.headers.append("Set-Cookie", parts.join("; "));
}
