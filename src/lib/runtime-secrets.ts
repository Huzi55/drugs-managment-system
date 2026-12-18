import fs from "fs";
import path from "path";
import crypto from "crypto";

export type RuntimeSecretKey = "sessionSecret" | "backupSecret";

interface PersistedSecretsFile {
  sessionSecret?: string;
  backupSecret?: string;
  updatedAt?: string;
}

const globalForRuntimeSecrets = globalThis as unknown as {
  __medcoreSecretsCache?: Record<string, PersistedSecretsFile>;
};

function getCacheMap(): Record<string, PersistedSecretsFile> {
  if (!globalForRuntimeSecrets.__medcoreSecretsCache) {
    globalForRuntimeSecrets.__medcoreSecretsCache = {};
  }
  return globalForRuntimeSecrets.__medcoreSecretsCache;
}

export function clearRuntimeSecretCache(): void {
  globalForRuntimeSecrets.__medcoreSecretsCache = {};
}

export function getDataDir(): string {
  return path.resolve(process.cwd(), process.env.DATA_DIR || "data");
}

export function isWithinDataDir(targetPath: string): boolean {
  const dataDir = getDataDir();
  const resolved = path.resolve(targetPath);
  return resolved === dataDir || resolved.startsWith(dataDir + path.sep);
}

export function getBackupsDir(): string {
  return path.resolve(getDataDir(), "backups");
}

export function isWithinBackupsDir(targetPath: string): boolean {
  const backupsDir = getBackupsDir();
  const resolved = path.resolve(targetPath);
  return resolved.startsWith(backupsDir + path.sep);
}

export function getOrCreateRuntimeSecret(key: RuntimeSecretKey): string {
  const dataDir = getDataDir();
  const cacheMap = getCacheMap();
  const cached = cacheMap[dataDir];
  if (cached && typeof cached[key] === "string" && cached[key].length >= 32) {
    return cached[key];
  }

  const secretsPath = path.resolve(dataDir, ".secrets.json");
  let existing: PersistedSecretsFile = {};

  if (isWithinDataDir(secretsPath) && fs.existsSync(secretsPath)) {
    try {
      const raw = fs.readFileSync(secretsPath, "utf8");
      const parsed = JSON.parse(raw) as Partial<PersistedSecretsFile>;
      if (parsed && typeof parsed === "object") {
        existing = {
          sessionSecret:
            typeof parsed.sessionSecret === "string" ? parsed.sessionSecret : undefined,
          backupSecret:
            typeof parsed.backupSecret === "string" ? parsed.backupSecret : undefined,
          updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : undefined,
        };
      }
    } catch {
      existing = {};
    }
  }

  if (typeof existing[key] === "string" && existing[key].length >= 32) {
    cacheMap[dataDir] = existing;
    return existing[key];
  }

  const nextSecrets: PersistedSecretsFile = {
    sessionSecret:
      existing.sessionSecret && existing.sessionSecret.length >= 32
        ? existing.sessionSecret
        : crypto.randomBytes(32).toString("hex"),
    backupSecret:
      existing.backupSecret && existing.backupSecret.length >= 32
        ? existing.backupSecret
        : crypto.randomBytes(32).toString("hex"),
    updatedAt: new Date().toISOString(),
  };

  cacheMap[dataDir] = nextSecrets;

  try {
    if (isWithinDataDir(secretsPath)) {
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
      }
      const tmpPath = path.resolve(dataDir, `.secrets.${process.pid}.tmp`);
      fs.writeFileSync(tmpPath, JSON.stringify(nextSecrets, null, 2), {
        encoding: "utf8",
        mode: 0o600,
      });
      fs.renameSync(tmpPath, secretsPath);
      try {
        fs.chmodSync(secretsPath, 0o600);
      } catch {
        // Ignore on filesystems without POSIX chmod
      }
    }
  } catch {
    // In-memory cache remains active if filesystem is read-only
  }

  return nextSecrets[key]!;
}
