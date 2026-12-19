"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  Building2,
  Check,
  Clock,
  KeyRound,
  Lock,
  Package,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import { OwnerPinModal } from "@/components/OwnerPinModal";
import type { InventoryTab } from "@/components/InventoryView";
import { PERMISSION_MATRIX_DEFINITIONS } from "@/lib/permissions";
import { formatPKR } from "@/lib/currency";

interface OverviewMetrics {
  totalActiveSkus: number;
  lowStockCount: number;
  near15dCount: number;
  urgent7dCount: number;
  expiredCount: number;
  overduePaymentsCount: number;
  dueSoonPaymentsCount: number;
  totalSupplierPayable: number;
  activeShiftOpen: boolean;
  activeShiftOpenedBy: string | null;
  activeShiftOpeningCash: number;
  todayNetSales: number;
  todayBillsCount: number;
  todayReturnsTotal: number;
  todayReturnsCount: number;
  backupAlertActive?: boolean;
  backupAlertReason?: string | null;
  lastSuccessfulBackupAt?: string | null;
}

interface OverviewViewProps {
  onNavigate?: (
    section: "products" | "inventory" | "suppliers" | "shifts" | "pos" | "returns" | "backups",
    inventoryTab?: InventoryTab
  ) => void;
}

export function OverviewView({ onNavigate }: OverviewViewProps) {
  const { user, settings, can, apiFetch, language, t } = useAppSession();
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [lastOverrideNotice, setLastOverrideNotice] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<OverviewMetrics | null>(null);

  useEffect(() => {
    let active = true;
    async function loadMetrics() {
      try {
        const res = await apiFetch("/api/batches?includeOverview=1");
        if (res.ok && active) {
          const data = await res.json();
          setMetrics(data.overviewMetrics || null);
        }
      } catch {
        // Non-blocking overview metrics fetch
      }
    }
    if (user) {
      void loadMetrics();
    }
    return () => {
      active = false;
    };
  }, [apiFetch, user]);

  if (!user || !settings) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t.overview.title}</h1>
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

      {can("system.admin") && metrics?.backupAlertActive && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
            <div>
              <div className="font-semibold">{t.overviewCounts.backupAlertTitle}</div>
              <div className="mt-0.5 text-xs text-red-800">
                {metrics.backupAlertReason || "Latest backup check failed or overdue (> 24h)."}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate?.("backups")}
            className="rounded-md bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
          >
            {t.overviewCounts.backupAlertOpen}
          </button>
        </div>
      )}

      {/* Live Inventory, Expiry & Supplier Payable KPI Strip */}
      <div
        className={`grid grid-cols-2 gap-4 ${
          can("purchases.manage") ? "md:grid-cols-3 lg:grid-cols-6" : "md:grid-cols-5"
        }`}
      >
        <button
          type="button"
          onClick={() => onNavigate?.("products")}
          className="rounded-lg border border-slate-200 bg-white p-4 text-start transition-colors hover:border-teal-700"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t.overviewCounts.activeSkus}</span>
            <Package className="h-4 w-4 text-teal-700" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {metrics ? metrics.totalActiveSkus : "—"}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.("inventory", "low_stock")}
          className="rounded-lg border border-slate-200 bg-white p-4 text-start transition-colors hover:border-amber-400"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t.overviewCounts.lowStock}</span>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {metrics ? metrics.lowStockCount : "—"}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.("inventory", "alerts")}
          className="rounded-lg border border-slate-200 bg-white p-4 text-start transition-colors hover:border-amber-400"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              {t.overviewCounts.nearExpiry15} ({settings.primaryExpiryAlertDays}d)
            </span>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {metrics ? metrics.near15dCount : "—"}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.("inventory", "expiry_plan")}
          className="rounded-lg border border-slate-200 bg-white p-4 text-start transition-colors hover:border-red-400"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              {t.overviewCounts.urgentExpiry7} ({settings.followupExpiryAlertDays}d)
            </span>
            <ShieldAlert className="h-4 w-4 text-red-600" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-red-700 tabular-nums">
            {metrics ? metrics.urgent7dCount : "—"}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.("inventory", "alerts")}
          className="rounded-lg border border-slate-200 bg-white p-4 text-start transition-colors hover:border-red-400"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t.overviewCounts.expiredBlocked}</span>
            <Lock className="h-4 w-4 text-red-600" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-red-700 tabular-nums">
            {metrics ? metrics.expiredCount : "—"}
          </div>
        </button>

        {can("purchases.manage") && (
          <button
            type="button"
            onClick={() => onNavigate?.("suppliers")}
            className="rounded-lg border border-slate-200 bg-white p-4 text-start transition-colors hover:border-teal-700"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{t.overviewCounts.supplierPayable}</span>
              <Building2 className="h-4 w-4 text-teal-700" />
            </div>
            <div className="mt-2 font-mono text-base font-bold text-slate-900 tabular-nums">
              {metrics ? formatPKR(metrics.totalSupplierPayable, { locale: language }) : "—"}
            </div>
            {metrics && (metrics.overduePaymentsCount > 0 || metrics.dueSoonPaymentsCount > 0) && (
              <div className="mt-1 font-mono text-xs font-semibold text-red-700 tabular-nums">
                {metrics.overduePaymentsCount} overdue · {metrics.dueSoonPaymentsCount} due &le;3d
              </div>
            )}
          </button>
        )}
      </div>

      {/* Live Counter Shift & Today's POS Sales Strip */}
      {can("pos.billing") && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate?.("shifts")}
            className="rounded-lg border border-slate-200 bg-white p-4 text-start transition-colors hover:border-teal-700"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{t.overviewCounts.shiftStatus}</span>
              <Clock className="h-4 w-4 text-teal-700" />
            </div>
            <div
              className={`mt-2 text-lg font-bold ${
                metrics?.activeShiftOpen ? "text-emerald-700" : "text-amber-700"
              }`}
            >
              {metrics
                ? metrics.activeShiftOpen
                  ? t.overviewCounts.shiftOpen
                  : t.overviewCounts.shiftClosed
                : "—"}
            </div>
            {metrics?.activeShiftOpen && (
              <div className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                {metrics.activeShiftOpenedBy} · Float{" "}
                {formatPKR(metrics.activeShiftOpeningCash, { locale: language })}
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => onNavigate?.("pos")}
            className="rounded-lg border border-slate-200 bg-white p-4 text-start transition-colors hover:border-teal-700"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{t.overviewCounts.todaySales}</span>
              <Banknote className="h-4 w-4 text-teal-700" />
            </div>
            <div className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
              {metrics ? formatPKR(metrics.todayNetSales, { locale: language }) : "—"}
            </div>
            {metrics && (
              <div className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                {metrics.todayBillsCount} completed bills
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => onNavigate?.("returns")}
            className="rounded-lg border border-slate-200 bg-white p-4 text-start transition-colors hover:border-teal-700"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{t.overviewCounts.todayReturns}</span>
              <RotateCcw className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
              {metrics ? formatPKR(metrics.todayReturnsTotal, { locale: language }) : "—"}
            </div>
            {metrics && (
              <div className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                {metrics.todayReturnsCount} returns processed
              </div>
            )}
          </button>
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
              <dd className="font-mono text-xs font-medium text-slate-900">
                {settings.drugSaleLicenseNo}
              </dd>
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
                {settings.primaryExpiryAlertDays} {t.overview.daysUnit} /{" "}
                {settings.followupExpiryAlertDays} {t.overview.daysUnit}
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
                {settings.modulePrescriptionEnabled ? t.overview.enabled : t.overview.disabled} ·
                Credit: {settings.moduleCreditEnabled ? t.overview.enabled : t.overview.disabled}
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
