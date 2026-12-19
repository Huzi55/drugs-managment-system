import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  getFullStoreSnapshot,
  listBackupsState,
  readLocalBackupFileById,
  recordBackupLog,
  writeLocalBackupFile,
} from "@/db/store";
import { requirePermission } from "@/lib/auth";
import { encryptStoreBackup, getBackupSecretSource } from "@/lib/backup-crypto";

export async function GET(req: NextRequest) {
  const guard = requirePermission(req, "system.admin");
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const downloadId = searchParams.get("download");
  if (downloadId) {
    const file = readLocalBackupFileById(downloadId);
    if (!file) {
      return NextResponse.json(
        { error: "Backup file is not available on server disk." },
        { status: 404 }
      );
    }
    return new NextResponse(file.content, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${file.fileName}"`,
      },
    });
  }

  const state = listBackupsState();
  const recoveryKeySource = getBackupSecretSource();
  return NextResponse.json({
    ...state,
    cloudConfigured: Boolean(process.env.BACKUP_CLOUD_ENDPOINT?.trim()),
    recoveryKeySource,
    backupEnvKeyConfigured: recoveryKeySource === "env_backup_key",
  });
}

export async function POST(req: NextRequest) {
  const guard = requirePermission(req, "system.admin");
  if (!guard.ok) return guard.response;

  const { user } = guard.ctx;

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const action = typeof body.action === "string" ? body.action : "create";
  const backupType: "local" | "cloud" =
    body.backupType === "cloud" ? "cloud" : "local";
  const passphrase =
    typeof body.passphrase === "string" ? body.passphrase.trim() : undefined;

  if (action === "simulate_failure") {
    const fileName = `medcore-${backupType}-${new Date().toISOString().slice(0, 10)}.enc.json`;
    const result = recordBackupLog({
      backupType,
      fileName,
      sizeBytes: 0,
      checksum: "failed",
      encrypted: true,
      status: "failed",
      errorMessage: "Simulated backup failure (FR-10.2 UAT alert check).",
      createdBy: user.id,
    });

    appendAuditLog({
      userId: user.id,
      username: user.username,
      role: user.role,
      action: "BACKUP_FAILURE_RECORDED",
      entityType: "backup",
      entityId: result.record.id,
      newValue: { backupType, status: "failed" },
      reason: "Simulated backup failure alert for verification",
    });

    return NextResponse.json(result, { status: 201 });
  }

  const cloudEndpoint = process.env.BACKUP_CLOUD_ENDPOINT?.trim();
  if (backupType === "cloud" && !cloudEndpoint) {
    return NextResponse.json(
      {
        error:
          "Cloud backup endpoint (BACKUP_CLOUD_ENDPOINT) is not configured. Use Local encrypted backup or configure an authenticated HTTP collector endpoint first.",
        cloudConfigured: false,
      },
      { status: 400 }
    );
  }

  const snapshot = getFullStoreSnapshot();
  const { serialized, sizeBytes, checksum } = encryptStoreBackup(snapshot, passphrase);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const fileName = `medcore-${backupType}-${stamp}.enc.json`;

  if (backupType === "local") {
    writeLocalBackupFile(fileName, serialized);
  }

  // Configured off-site cloud upload hook (authenticated HTTP collector)
  if (backupType === "cloud" && cloudEndpoint) {
    try {
      const parsedUrl = new URL(cloudEndpoint);
      if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
        throw new Error("Invalid cloud backup protocol.");
      }
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (process.env.BACKUP_CLOUD_TOKEN?.trim()) {
        headers["Authorization"] = `Bearer ${process.env.BACKUP_CLOUD_TOKEN.trim()}`;
      }
      const uploadRes = await fetch(parsedUrl.toString(), {
        method: "POST",
        headers,
        body: serialized,
        signal: AbortSignal.timeout(5000),
      });
      if (!uploadRes.ok) {
        throw new Error(`Cloud endpoint responded with HTTP ${uploadRes.status}`);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Cloud upload failed.";
      const failed = recordBackupLog({
        backupType: "cloud",
        fileName,
        sizeBytes,
        checksum,
        encrypted: true,
        status: "failed",
        errorMessage: errMsg,
        createdBy: user.id,
      });
      return NextResponse.json({ error: errMsg, ...failed }, { status: 502 });
    }
  }

  const logged = recordBackupLog({
    backupType,
    fileName,
    sizeBytes,
    checksum,
    encrypted: true,
    status: "success",
    createdBy: user.id,
  });

  appendAuditLog({
    userId: user.id,
    username: user.username,
    role: user.role,
    action: "BACKUP_CREATED",
    entityType: "backup",
    entityId: logged.record.id,
    newValue: {
      backupType,
      fileName,
      sizeBytes,
      checksum,
      encrypted: true,
    },
    reason: `Created AES-256-GCM encrypted ${backupType} backup`,
  });

  return NextResponse.json(
    {
      ...logged,
      fileName,
      bundleJson: serialized,
    },
    { status: 201 }
  );
}
