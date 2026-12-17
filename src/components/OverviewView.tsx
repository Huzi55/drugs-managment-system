"use client";

import React, { useState } from "react";
import { Check, KeyRound, Lock, ShieldAlert } from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import { OwnerPinModal } from "@/components/OwnerPinModal";
import { PERMISSION_MATRIX_DEFINITIONS } from "@/lib/permissions";
import { formatPKR } from "@/lib/currency";

export function OverviewView() {
  const { user, settings, can, language, t } = useAppSession();
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [lastOverrideNotice, setLastOverrideNotice] = useState<string | null>(null);

  if (!user || !settings) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.overview.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{t.overview.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => setPinModalOpen(true)}
          className="inline-flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 whitespace-nowrap shrink-0"
        >
          <KeyRound className="h-4 w-4" />
          <span>{t.overview.openPinTest}</span>
        </button>
      </div>

      {lastOverrideNotice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {lastOverrideNotice}
        </div>
      )}

      {/* Flat 2-column summary surface */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <h2 className="text-sm font-semibold text-slate-900">{t.overview.pharmacyProfile}</h2>
          <dl className="mt-4 divide-y divide-slate-100 text-sm">
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-slate-500">{t.settings.shopName}</dt>
              <dd className="font-medium text-slate-900">{settings.shopName}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-slate-500">{t.overview.licenseNo}</dt>
              <dd className="font-mono text-xs font-medium text-slate-900">{settings.drugSaleLicenseNo}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-slate-500">{t.settings.phone}</dt>
              <dd className="font-mono text-xs text-slate-800 tabular-nums">{settings.phone}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-slate-500">{t.overview.currency}</dt>
              <dd className="font-mono text-xs font-semibold text-teal-800">
                {settings.currency} ({formatPKR(1000, { locale: language })})
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-slate-500">{t.overview.receiptFormat}</dt>
              <dd className="font-mono text-xs text-slate-800">{settings.receiptSize}</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <h2 className="text-sm font-semibold text-slate-900">{t.overview.complianceRules}</h2>
          <dl className="mt-4 divide-y divide-slate-100 text-sm">
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-slate-500">{t.overview.expiryWindows}</dt>
              <dd className="font-mono text-xs font-medium text-slate-900 tabular-nums">
                {settings.primaryExpiryAlertDays} {t.overview.daysUnit} / {settings.followupExpiryAlertDays}{" "}
                {t.overview.daysUnit}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-slate-500">{t.overview.returnWindow}</dt>
              <dd className="font-mono text-xs text-slate-900 tabular-nums">
                {settings.returnPolicyDays} {t.overview.daysUnit}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-slate-500">{t.overview.discountCaps}</dt>
              <dd className="font-mono text-xs text-slate-900 tabular-nums">
                {t.roles.cashier}: {settings.maxCashierDiscountPct}% · {t.roles.pharmacist}:{" "}
                {settings.maxPharmacistDiscountPct}%
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-slate-500">{t.overview.p2Hooks}</dt>
              <dd className="text-xs text-slate-700">
                FBR: {settings.moduleFbrEnabled ? t.overview.enabled : t.overview.disabled} · Rx:{" "}
                {settings.modulePrescriptionEnabled ? t.overview.enabled : t.overview.disabled} · Credit:{" "}
                {settings.moduleCreditEnabled ? t.overview.enabled : t.overview.disabled}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Active Role Permission Snapshot */}
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{t.overview.yourPermissions}</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {user.name} · {t.roles[user.role]}
              {user.pharmacistLicenseNo ? ` · ${user.pharmacistLicenseNo}` : ""}
            </p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-start text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                <th className="py-2.5 pe-4 text-start">{t.users.permissionsTitle}</th>
                <th className="py-2.5 px-4 text-start">{t.users.status}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {PERMISSION_MATRIX_DEFINITIONS.map((perm) => {
                const allowed = can(perm.key);
                return (
                  <tr key={perm.key} className="hover:bg-slate-50">
                    <td className="py-2.5 pe-4">
                      <div className="font-medium text-slate-900">
                        {language === "ur" ? perm.labelUr : perm.labelEn}
                      </div>
                      <div className="text-xs text-slate-500">{perm.descriptionEn}</div>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {allowed ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                          <Check className="h-3.5 w-3.5" />
                          <span>{t.overview.allowed}</span>
                        </span>
                      ) : perm.requiresOwnerPinForNonOwner ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          <span>{t.overview.pinOverrideRequired}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                          <Lock className="h-3.5 w-3.5" />
                          <span>{t.overview.restricted}</span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <OwnerPinModal
        open={pinModalOpen}
        actionName="OWNER_PIN_VERIFICATION_CHECK"
        entityType="security_check"
        entityId={user.id}
        onClose={() => setPinModalOpen(false)}
        onApproved={(res) => {
          setPinModalOpen(false);
          setLastOverrideNotice(
            `Override authorized by ${res.overrideBy.name} · Audit ID ${res.auditLogId} · Reason: ${res.reason}`
          );
        }}
      />
    </div>
  );
}
