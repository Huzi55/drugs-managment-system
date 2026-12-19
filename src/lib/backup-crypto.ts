import crypto from "crypto";
import type { StoreState } from "@/db/store";
import { getOrCreateRuntimeSecret } from "@/lib/runtime-secrets";

export interface EncryptedBackupBundle {
  format: "medcore-pharmacy-backup-v1";
  encrypted: true;
  algorithm: "aes-256-gcm";
  keyMode: "server" | "passphrase";
  salt: string;
  iv: string;
  authTag: string;
  sha256: string;
  ciphertext: string;
  createdAt: string;
}

export type BackupSecretSource = "env_backup_key" | "env_session_secret" | "local_file";

export function getBackupSecretSource(): BackupSecretSource {
  const fromBackupEnv = process.env.BACKUP_ENCRYPTION_KEY?.trim();
  if (fromBackupEnv && fromBackupEnv.length >= 12) return "env_backup_key";
  const fromSessionEnv = process.env.SESSION_SECRET?.trim();
  if (fromSessionEnv && fromSessionEnv.length >= 12) return "env_session_secret";
  return "local_file";
}

export function getServerBackupSecret(): string {
  const fromBackupEnv = process.env.BACKUP_ENCRYPTION_KEY?.trim();
  if (fromBackupEnv && fromBackupEnv.length >= 12) return fromBackupEnv;
  const fromSessionEnv = process.env.SESSION_SECRET?.trim();
  if (fromSessionEnv && fromSessionEnv.length >= 12) return fromSessionEnv;

  return getOrCreateRuntimeSecret("backupSecret");
}

export function encryptStoreBackup(
  state: StoreState,
  passphrase?: string
): {
  bundle: EncryptedBackupBundle;
  serialized: string;
  sizeBytes: number;
  checksum: string;
} {
  const plaintext = JSON.stringify(state);
  const sha256 = crypto.createHash("sha256").update(plaintext, "utf8").digest("hex");

  const cleanPass = passphrase?.trim() || "";
  const keyMode: "server" | "passphrase" = cleanPass.length > 0 ? "passphrase" : "server";
  const secretMaterial = cleanPass.length > 0 ? cleanPass : getServerBackupSecret();

  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(secretMaterial, salt, 32);

  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encryptedBuf = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const bundle: EncryptedBackupBundle = {
    format: "medcore-pharmacy-backup-v1",
    encrypted: true,
    algorithm: "aes-256-gcm",
    keyMode,
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    sha256,
    ciphertext: encryptedBuf.toString("base64"),
    createdAt: new Date().toISOString(),
  };

  const serialized = JSON.stringify(bundle, null, 2);
  return {
    bundle,
    serialized,
    sizeBytes: Buffer.byteLength(serialized, "utf8"),
    checksum: sha256,
  };
}

export interface DecryptedBackupSummary {
  state: StoreState;
  checksum: string;
  createdAt: string;
  counts: {
    users: number;
    products: number;
    batches: number;
    suppliers: number;
    purchases: number;
    sales: number;
    controlledEntries: number;
    auditLogs: number;
  };
}

export function decryptAndVerifyBackup(
  rawJson: string,
  passphrase?: string,
  recoveryKey?: string
): DecryptedBackupSummary {
  let parsed: Partial<EncryptedBackupBundle>;
  try {
    parsed = JSON.parse(rawJson) as Partial<EncryptedBackupBundle>;
  } catch {
    throw new Error("INVALID_JSON_FILE");
  }

  if (
    parsed.format !== "medcore-pharmacy-backup-v1" ||
    parsed.algorithm !== "aes-256-gcm" ||
    !parsed.salt ||
    !parsed.iv ||
    !parsed.authTag ||
    !parsed.ciphertext ||
    !parsed.sha256
  ) {
    throw new Error("UNSUPPORTED_BACKUP_FORMAT");
  }

  const cleanPass = passphrase?.trim() || "";
  const cleanRecoveryKey = recoveryKey?.trim() || "";
  if (parsed.keyMode === "passphrase" && !cleanPass) {
    throw new Error("PASSPHRASE_REQUIRED");
  }

  const secretMaterial =
    parsed.keyMode === "passphrase"
      ? cleanPass
      : cleanRecoveryKey.length > 0
      ? cleanRecoveryKey
      : cleanPass.length > 0
      ? cleanPass
      : getServerBackupSecret();

  let plaintext: string;
  try {
    const salt = Buffer.from(parsed.salt, "base64");
    const iv = Buffer.from(parsed.iv, "base64");
    const authTag = Buffer.from(parsed.authTag, "base64");
    const ciphertext = Buffer.from(parsed.ciphertext, "base64");
    const key = crypto.scryptSync(secretMaterial, salt, 32);

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    plaintext = decrypted.toString("utf8");
  } catch {
    throw new Error("DECRYPTION_FAILED");
  }

  const actualSha = crypto.createHash("sha256").update(plaintext, "utf8").digest("hex");
  if (actualSha !== parsed.sha256) {
    throw new Error("CHECKSUM_MISMATCH");
  }

  let state: StoreState;
  try {
    state = JSON.parse(plaintext) as StoreState;
  } catch {
    throw new Error("CORRUPT_STATE_JSON");
  }

  if (
    !state ||
    !Array.isArray(state.users) ||
    !state.settings ||
    !Array.isArray(state.products) ||
    !Array.isArray(state.batches) ||
    !Array.isArray(state.suppliers) ||
    !Array.isArray(state.sales) ||
    !Array.isArray(state.auditLogs) ||
    !Array.isArray(state.controlledDrugRegister)
  ) {
    throw new Error("INVALID_BACKUP_SCHEMA");
  }

  return {
    state,
    checksum: actualSha,
    createdAt: parsed.createdAt || new Date().toISOString(),
    counts: {
      users: state.users.length,
      products: state.products.length,
      batches: state.batches.length,
      suppliers: state.suppliers.length,
      purchases: Array.isArray(state.purchases) ? state.purchases.length : 0,
      sales: state.sales.length,
      controlledEntries: state.controlledDrugRegister.length,
      auditLogs: state.auditLogs.length,
    },
  };
}

export const decryptStoreBackup = decryptAndVerifyBackup;
