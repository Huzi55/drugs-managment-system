import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, restoreFullStoreSnapshot } from "@/db/store";
import { requireAuth } from "@/lib/auth";
import { decryptAndVerifyBackup } from "@/lib/backup-crypto";

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { user } = auth.ctx;
  if (user.role !== "owner" && user.role !== "admin") {
    return NextResponse.json(
      { error: "Backup restore is restricted to Owner and System Admin." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const bundleJson = typeof body.bundleJson === "string" ? body.bundleJson : "";
  const passphrase =
    typeof body.passphrase === "string" ? body.passphrase.trim() : undefined;
  const previewOnly = Boolean(body.previewOnly);

  if (!bundleJson.trim()) {
    return NextResponse.json({ error: "Backup file content is required." }, { status: 400 });
  }

  try {
    const verified = decryptAndVerifyBackup(bundleJson, passphrase);

    if (previewOnly) {
      return NextResponse.json({
        ok: true,
        previewOnly: true,
        checksum: verified.checksum,
        createdAt: verified.createdAt,
        counts: verified.counts,
      });
    }

    const restoredCounts = restoreFullStoreSnapshot(verified.state);

    appendAuditLog({
      userId: user.id,
      username: user.username,
      role: user.role,
      action: "BACKUP_RESTORED",
      entityType: "backup",
      entityId: verified.checksum.slice(0, 12),
      newValue: {
        checksum: verified.checksum,
        backupCreatedAt: verified.createdAt,
        ...restoredCounts,
      },
      reason: "Restored pharmacy database from verified AES-256-GCM backup",
    });

    return NextResponse.json({
      ok: true,
      previewOnly: false,
      checksum: verified.checksum,
      counts: restoredCounts,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "RESTORE_FAILED";
    if (msg === "PASSPHRASE_REQUIRED") {
      return NextResponse.json(
        { error: "This backup was encrypted with a custom passphrase. Enter the passphrase to verify." },
        { status: 400 }
      );
    }
    if (msg === "DECRYPTION_FAILED") {
      return NextResponse.json(
        { error: "Decryption failed — incorrect passphrase or tampered backup key." },
        { status: 400 }
      );
    }
    if (msg === "CHECKSUM_MISMATCH") {
      return NextResponse.json(
        { error: "SHA-256 checksum mismatch — backup file may be corrupted." },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: `Invalid or incompatible backup file (${msg}).` },
      { status: 400 }
    );
  }
}
