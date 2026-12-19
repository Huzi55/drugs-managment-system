"use client";

import React, { useState } from "react";
import { KeyRound, ShieldAlert, X } from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";

interface OwnerPinModalProps {
  open: boolean;
  actionName: string;
  entityType?: string;
  entityId?: string;
  onClose: () => void;
  onApproved?: (result: {
    overrideBy: { id: string; name: string; username: string };
    auditLogId: string;
    reason: string;
  }) => void;
  onVerifyWithPin?: (pin: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
}

export function OwnerPinModal({
  open,
  actionName,
  entityType = "override",
  entityId,
  onClose,
  onApproved,
  onVerifyWithPin,
}: OwnerPinModalProps) {
  const { apiFetch, t } = useAppSession();
  const [pin, setPin] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (reason.trim().length < 3) {
      setError(t.pinModal.reasonRequired);
      return;
    }

    setSubmitting(true);
    try {
      if (onVerifyWithPin) {
        const customResult = await onVerifyWithPin(pin.trim(), reason.trim());
        if (!customResult.ok) {
          setError(customResult.error || t.pinModal.invalidPin);
          setSubmitting(false);
          return;
        }
        setPin("");
        setReason("");
        setSubmitting(false);
        return;
      }

      const res = await apiFetch("/api/auth/verify-pin", {
        method: "POST",
        body: JSON.stringify({
          pin: pin.trim(),
          action: actionName,
          reason: reason.trim(),
          entityType,
          entityId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error === "REASON_REQUIRED" ? t.pinModal.reasonRequired : t.pinModal.invalidPin);
        setSubmitting(false);
        return;
      }

      const cleanReason = reason.trim();
      setPin("");
      setReason("");
      setSubmitting(false);
      onApproved?.({
        overrideBy: data.overrideBy,
        auditLogId: data.auditLogId,
        reason: cleanReason,
      });
    } catch {
      setError(t.pinModal.invalidPin);
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="owner-pin-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-400">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="owner-pin-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {t.pinModal.title}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {t.pinModal.subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.pinModal.cancel}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800/70">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.pinModal.actionLabel}
            </div>
            <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {actionName}
            </div>
          </div>

          <div>
            <label
              htmlFor="owner-pin-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {t.pinModal.pinLabel}
            </label>
            <div className="relative mt-1.5">
              <KeyRound className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                id="owner-pin-input"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                required
                minLength={4}
                maxLength={12}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="••••"
                className="app-input w-full ps-11 pe-3.5 font-mono tracking-widest tabular-nums"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="owner-pin-reason"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {t.pinModal.reasonLabel}
            </label>
            <textarea
              id="owner-pin-reason"
              rows={2}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t.pinModal.reasonPlaceholder}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary text-xs min-h-[38px] px-4 py-2 whitespace-nowrap shrink-0"
            >
              {t.pinModal.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary text-xs min-h-[38px] px-4 py-2 whitespace-nowrap shrink-0"
            >
              {submitting ? t.pinModal.verifying : t.pinModal.verifyButton}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
