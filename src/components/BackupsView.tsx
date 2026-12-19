"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Download,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  Upload,
} from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";

interface BackupRow {
  id: string;
  backupType: "local" | "cloud";
  fileName: string;
  sizeBytes: number;
  checksum: string;
  encrypted: boolean;
  status: "success" | "failed";
  errorMessage: string | null;
  createdByName: string;
  createdAt: string;
  fileAvailable?: boolean;
}

interface BackupHealth {
  active: boolean;
  reason: string | null;
  lastSuccessAt: string | null;
  lastLocalSuccessAt: string | null;
  lastCloudSuccessAt: string | null;
}

interface RestorePreview {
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

export function BackupsView() {
  const { user, apiFetch, t, can } = useAppSession();
  const [backups, setBackups] = useState<BackupRow[]>([]);
  const [health, setHealth] = useState<BackupHealth | null>(null);
  const [cloudConfigured, setCloudConfigured] = useState(false);
  const [recoveryKeySource, setRecoveryKeySource] = useState<
    "env_backup_key" | "env_session_secret" | "local_file"
  >("local_file");
  const [exportedRecoveryKey, setExportedRecoveryKey] = useState<string | null>(null);
  const [exportingKey, setExportingKey] = useState(false);

  const [passphrase, setPassphrase] = useState("");
  const [restoreFileText, setRestoreFileText] = useState("");
  const [restoreFileName, setRestoreFileName] = useState("");
  const [restorePassphrase, setRestorePassphrase] = useState("");
  const [restoreRecoveryKey, setRestoreRecoveryKey] = useState("");
  const [preview, setPreview] = useState<RestorePreview | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const hasAccess = Boolean(user && can("system.admin"));

  const loadBackups = useCallback(async () => {
    if (!hasAccess) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/backups");
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load backup history.");
      } else {
        setBackups(Array.isArray(data.backups) ? data.backups : []);
        setHealth(data.health || null);
        setCloudConfigured(Boolean(data.cloudConfigured));
        if (
          data.recoveryKeySource === "env_backup_key" ||
          data.recoveryKeySource === "env_session_secret" ||
          data.recoveryKeySource === "local_file"
        ) {
          setRecoveryKeySource(data.recoveryKeySource);
        }
      }
    } catch {
      setError("Network error while loading backup status.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, hasAccess]);

  useEffect(() => {
    void loadBackups();
  }, [loadBackups]);

  if (!user) return null;

  if (!hasAccess) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <Lock className="mx-auto h-8 w-8 text-slate-400" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">{t.backups.title}</h2>
        <p className="mt-1 text-sm text-slate-600">{t.backups.accessBlockedNotice}</p>
      </div>
    );
  }

  async function handleCreateBackup(backupType: "local" | "cloud") {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch("/api/backups", {
        method: "POST",
        body: JSON.stringify({
          action: "create",
          backupType,
          passphrase: passphrase.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Backup creation failed.");
        await loadBackups();
        return;
      }

      if (data.bundleJson && data.fileName) {
        const blob = new Blob([data.bundleJson], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = data.fileName;
        a.click();
        URL.revokeObjectURL(url);
      }

      setNotice(
        `Encrypted ${backupType} backup created (${data.fileName}) · SHA-256 ${String(
          data.record?.checksum || ""
        ).slice(0, 12)}...`
      );
      await loadBackups();
    } catch {
      setError("Network error while creating encrypted backup.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSimulateFailure() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch("/api/backups", {
        method: "POST",
        body: JSON.stringify({ action: "simulate_failure", backupType: "cloud" }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to simulate failure.");
      } else {
        setNotice("Simulated backup failure logged. Backup Alert is now active across the dashboard.");
        await loadBackups();
      }
    } catch {
      setError("Network error while simulating failure.");
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyRestore(previewOnly: boolean) {
    if (!restoreFileText.trim()) {
      setError("Upload an .enc.json backup file first.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch("/api/backups/restore", {
        method: "POST",
        body: JSON.stringify({
          bundleJson: restoreFileText,
          passphrase: restorePassphrase.trim() || undefined,
          recoveryKey: restoreRecoveryKey.trim() || undefined,
          previewOnly,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPreview(null);
        setError(data.error || "Backup verification failed.");
        return;
      }

      if (previewOnly) {
        setPreview({
          checksum: data.checksum,
          createdAt: data.createdAt,
          counts: data.counts,
        });
        setNotice("Backup decrypted and SHA-256 checksum verified. Review counts below before restoring.");
      } else {
        setPreview(null);
        setRestoreFileText("");
        setRestoreFileName("");
        setRestoreRecoveryKey("");
        setNotice(
          `Database restored cleanly (${data.counts.products} products, ${data.counts.batches} batches, ${data.counts.sales} bills).`
        );
        await loadBackups();
      }
    } catch {
      setError("Network error during backup verification/restore.");
    } finally {
      setBusy(false);
    }
  }

  async function handleExportRecoveryKey(downloadFile: boolean) {
    setExportingKey(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch("/api/backups/recovery-key", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.recoveryKey) {
        setError(data.error || "Failed to export backup recovery key.");
        return;
      }
      const key = String(data.recoveryKey);
      setExportedRecoveryKey(key);
      if (downloadFile) {
        const content = [
          "MedCore Pharmacy POS — Offline Backup Recovery Key",
          `Exported: ${data.exportedAt || new Date().toISOString()}`,
          `Source: ${data.source || recoveryKeySource}`,
          "",
          "KEEP THIS FILE OFFLINE ON A SEPARATE USB / SAFE LOCATION.",
          "Anyone with this key can decrypt server-mode .enc.json backups.",
          "",
          `RECOVERY_KEY=${key}`,
          "",
        ].join("\n");
        const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `medcore-recovery-key-${new Date().toISOString().slice(0, 10)}.txt`;
        a.click();
        URL.revokeObjectURL(url);
        setNotice("Recovery Key downloaded. Store it offline on a separate USB drive from this PC.");
      } else {
        setNotice("Recovery Key revealed below. Copy it to offline safe storage and hide when done.");
      }
    } catch {
      setError("Network error while exporting recovery key.");
    } finally {
      setExportingKey(false);
    }
  }

  async function handleDownloadSavedBackup(backupId: string, fileName: string) {
    setError(null);
    try {
      const res = await apiFetch(`/api/backups?download=${encodeURIComponent(backupId)}`);
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to download saved backup file.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("Network error while downloading saved backup.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.backups.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{t.backups.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => void loadBackups()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>{t.audit.refresh}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {/* Health Status Card */}
      <div
        className={`rounded-lg border p-5 ${
          health?.active
            ? "border-red-300 bg-red-50"
            : "border-emerald-200 bg-white"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            {health?.active ? (
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            )}
            <div>
              <div className="text-sm font-bold text-slate-900">
                {health?.active ? t.backups.healthAlert : t.backups.healthHealthy}
              </div>
              {health?.reason && (
                <p className="mt-0.5 text-xs font-medium text-red-800">{health.reason}</p>
              )}
              <div className="mt-1.5 flex flex-wrap gap-4 font-mono text-[11px] text-slate-600 tabular-nums">
                <span>
                  {t.backups.lastLocal}:{" "}
                  {health?.lastLocalSuccessAt
                    ? new Date(health.lastLocalSuccessAt).toLocaleString()
                    : "—"}
                </span>
                <span>
                  {t.backups.lastCloud}:{" "}
                  {health?.lastCloudSuccessAt
                    ? new Date(health.lastCloudSuccessAt).toLocaleString()
                    : "—"}
                </span>
                <span>· {t.backups.retentionNote}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSimulateFailure()}
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>{t.backups.simulateFailBtn}</span>
          </button>
        </div>
      </div>

      {/* Cross-PC Recovery Key Reminder & Export */}
      <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
            <div>
              <div className="text-xs font-semibold text-amber-950">
                Cross-PC Disaster Recovery Key{" "}
                <span className="font-normal text-amber-800">
                  (Source:{" "}
                  {recoveryKeySource === "env_backup_key"
                    ? "BACKUP_ENCRYPTION_KEY env"
                    : recoveryKeySource === "env_session_secret"
                    ? "SESSION_SECRET env"
                    : "Local data/.secrets.json"}
                  )
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-amber-900">
                Automated daily backups use this key. Save a copy offline (USB/safe) or set{" "}
                <code className="font-mono">BACKUP_ENCRYPTION_KEY</code> so backups remain restorable
                if this PC fails.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={exportingKey}
              onClick={() => void handleExportRecoveryKey(false)}
              className="rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              {exportedRecoveryKey ? "Refresh Key" : "Reveal Key"}
            </button>
            <button
              type="button"
              disabled={exportingKey}
              onClick={() => void handleExportRecoveryKey(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-900 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Recovery Key</span>
            </button>
          </div>
        </div>
        {exportedRecoveryKey && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-white px-3 py-2">
            <code className="break-all font-mono text-[11px] text-slate-900">
              {exportedRecoveryKey}
            </code>
            <button
              type="button"
              onClick={() => setExportedRecoveryKey(null)}
              className="shrink-0 text-[11px] font-semibold text-amber-900 underline"
            >
              Hide
            </button>
          </div>
        )}
      </div>

      {/* Create Backup + Restore 2-Column Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Create & Download */}
        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <h2 className="text-sm font-semibold text-slate-900">Create Encrypted Snapshot</h2>
          <p className="mt-1 text-xs text-slate-600">
            AES-256-GCM encrypted store bundle with embedded SHA-256 integrity hash.
          </p>

          <div className="mt-4">
            <label className="block text-xs font-medium text-slate-700">
              {t.backups.passphraseLabel}
            </label>
            <input
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder={t.backups.passphrasePlaceholder}
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-xs focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCreateBackup("local")}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.backups.createLocalBtn}</span>
            </button>
            <button
              type="button"
              disabled={busy || !cloudConfigured}
              title={
                cloudConfigured
                  ? "Upload encrypted snapshot to configured HTTP collector"
                  : "Set BACKUP_CLOUD_ENDPOINT to enable off-site cloud backup uploads"
              }
              onClick={() => void handleCreateBackup("cloud")}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CloudUpload className="h-3.5 w-3.5 text-teal-700" />
              <span>
                {cloudConfigured
                  ? t.backups.createCloudBtn
                  : `${t.backups.createCloudBtn} (Not Configured)`}
              </span>
            </button>
          </div>
          {!cloudConfigured && (
            <p className="mt-2.5 text-[11px] text-slate-500">
              Off-site cloud upload requires <code className="font-mono">BACKUP_CLOUD_ENDPOINT</code>{" "}
              (an authenticated HTTP collector such as an R2/B2/S3 proxy).
            </p>
          )}
        </div>

        {/* Restore */}
        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <h2 className="text-sm font-semibold text-slate-900">{t.backups.restoreTitle}</h2>
          <div className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.backups.uploadFileLabel}
              </label>
              <input
                type="file"
                accept=".json,.enc.json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setRestoreFileName(file.name);
                  setPreview(null);
                  const reader = new FileReader();
                  reader.onload = () => {
                    setRestoreFileText(typeof reader.result === "string" ? reader.result : "");
                  };
                  reader.readAsText(file);
                }}
                className="mt-1.5 block w-full text-xs text-slate-600 file:me-3 file:rounded-md file:border file:border-slate-300 file:bg-slate-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-100"
              />
              {restoreFileName && (
                <div className="mt-1 font-mono text-[11px] text-slate-500">
                  Loaded: {restoreFileName}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Passphrase (if set during backup)
              </label>
              <input
                type="password"
                value={restorePassphrase}
                onChange={(e) => setRestorePassphrase(e.target.value)}
                placeholder="Optional decryption passphrase"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-xs focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Recovery Key (for server-mode backups from another PC)
              </label>
              <input
                type="password"
                value={restoreRecoveryKey}
                onChange={(e) => setRestoreRecoveryKey(e.target.value)}
                placeholder="Optional original PC recovery key"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={busy || !restoreFileText}
                onClick={() => void handleVerifyRestore(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-teal-700 bg-white px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{t.backups.verifyPreviewBtn}</span>
              </button>

              {preview && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleVerifyRestore(false)}
                  className="rounded-md bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  {t.backups.confirmRestoreBtn}
                </button>
              )}
            </div>

            {preview && (
              <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 font-mono text-[11px] text-emerald-900">
                <div className="font-bold">Checksum Verified: {preview.checksum.slice(0, 16)}...</div>
                <div className="mt-1">
                  Products: {preview.counts.products} · Batches: {preview.counts.batches} · Sales:{" "}
                  {preview.counts.sales} · Controlled: {preview.counts.controlledEntries} · Audit:{" "}
                  {preview.counts.auditLogs}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 30-Day Retention History */}
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">{t.backups.historyTitle}</h2>
        {loading ? (
          <p className="mt-3 text-xs text-slate-500">Loading backup logs...</p>
        ) : backups.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">{t.backups.noHistory}</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pe-3 text-start font-semibold">Timestamp</th>
                  <th className="py-2 px-3 text-start font-semibold">Type</th>
                  <th className="py-2 px-3 text-start font-semibold">File & Checksum</th>
                  <th className="py-2 px-3 text-end font-semibold">Size</th>
                  <th className="py-2 px-3 text-start font-semibold">By</th>
                  <th className="py-2 px-3 text-start font-semibold">Status</th>
                  <th className="py-2 ps-3 text-end font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {backups.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pe-3 font-mono text-[11px] text-slate-700 tabular-nums">
                      {new Date(b.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] uppercase text-slate-800">
                      {b.backupType} · {b.encrypted ? "AES-256" : "PLAIN"}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">
                      <div className="text-slate-900">{b.fileName}</div>
                      <div className="text-[10px] text-slate-400">
                        SHA-256: {b.checksum.slice(0, 20)}...
                      </div>
                      {b.errorMessage && (
                        <div className="text-[11px] text-red-700">{b.errorMessage}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono text-slate-700 tabular-nums">
                      {b.sizeBytes > 0 ? `${(b.sizeBytes / 1024).toFixed(1)} KB` : "—"}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{b.createdByName}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px] font-semibold">
                      <span
                        className={b.status === "success" ? "text-emerald-700" : "text-red-700"}
                      >
                        {b.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-2.5 ps-3 text-end">
                      {b.backupType === "local" && b.status === "success" && b.fileAvailable ? (
                        <button
                          type="button"
                          onClick={() => void handleDownloadSavedBackup(b.id, b.fileName)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3 w-3 text-teal-700" />
                          <span>{t.backups.downloadFile}</span>
                        </button>
                      ) : (
                        <span className="font-mono text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
