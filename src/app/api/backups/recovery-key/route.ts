import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog } from "@/db/store";
import { requirePermission } from "@/lib/auth";
import { getBackupSecretSource, getServerBackupSecret } from "@/lib/backup-crypto";

export async function GET(req: NextRequest) {
  const guard = requirePermission(req, "system.admin");
  if (!guard.ok) return guard.response;

  const source = getBackupSecretSource();
  return NextResponse.json(
    {
      source,
      envConfigured: source === "env_backup_key",
    },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
      },
    }
  );
}

export async function POST(req: NextRequest) {
  const guard = requirePermission(req, "system.admin");
  if (!guard.ok) return guard.response;

  const { user } = guard.ctx;
  const source = getBackupSecretSource();
  const recoveryKey = getServerBackupSecret();

  // Audit the export event WITHOUT recording the secret value itself
  appendAuditLog({
    userId: user.id,
    username: user.username,
    role: user.role,
    action: "BACKUP_RECOVERY_KEY_EXPORTED",
    entityType: "backup",
    entityId: "recovery-key",
    newValue: { source, envConfigured: source === "env_backup_key" },
    reason: "Exported active backup recovery key for offline cross-PC disaster recovery",
  });

  return NextResponse.json(
    {
      recoveryKey,
      source,
      envConfigured: source === "env_backup_key",
      exportedAt: new Date().toISOString(),
    },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
      },
    }
  );
}
