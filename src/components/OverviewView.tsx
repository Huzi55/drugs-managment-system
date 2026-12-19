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
  Plus,
  Receipt,
  RotateCcw,
  ShieldAlert,
  Truck,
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
    section:
      | "products"
      | "inventory"
      | "purchases"
      | "suppliers"
      | "shifts"
      | "pos"
      | "returns"
      | "backups",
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

  const canPos = can("pos.billing");
  const canPurchases = can("purchases.manage");

  return (
    <div className="space-y-6">
      {/* Greeting Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t.overview.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {user.name} · {t.roles[user.role]} — {t.overview.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setPinModalOpen(true)}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-amber-300/80 bg-amber-50 px-4 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-900/50 whitespace-nowrap shrink-0"
        >
          <KeyRound className="h-4 w-4" />
          <span>{t.overview.openPinTest}</span>
        </button>
      </div>

      {/* Quick Actions Row (strictly RBAC-gated) */}
      <div className="flex flex-wrap items-center gap-2.5">
        {canPos && (
          <button
            type="button"
            onClick={() => onNavigate?.("pos")}
            className="btn-primary whitespace-nowrap shrink-0"
          >
            <Receipt className="h-4 w-4" />
            <span>{t.overview.actionNewBill}</span>
          </button>
        )}
        {canPurchases && (
          <button
            type="button"
            onClick={() => onNavigate?.("purchases")}
            className="btn-secondary whitespace-nowrap shrink-0"
          >
            <Truck className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <span>{t.overview.actionAddStock}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onNavigate?.("inventory", "expiry_plan")}
          className="btn-secondary whitespace-nowrap shrink-0"
        >
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <span>{t.overview.actionExpiryPlan}</span>
        </button>
        {canPos && (
          <button
            type="button"
            onClick={() => onNavigate?.("shifts")}
            className="btn-secondary whitespace-nowrap shrink-0"
          >
            <Clock className="h-4 w-4 text-slate-600 dark:text-slate-300" />
            <span>{t.overview.actionManageShift}</span>
          </button>
        )}
      </div>

      {lastOverrideNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-200">
          {lastOverrideNotice}
        </div>
      )}

      {can("system.admin") && metrics?.backupAlertActive && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300/80 bg-red-50 px-4 py-3.5 text-sm text-red-900 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-200">
          <div className="flex items-start gap-2.5">
            <span className="status-dot mt-1.5 bg-red-600 dark:bg-red-400" aria-hidden="true" />
            <div>
              <div className="font-semibold">{t.overviewCounts.backupAlertTitle}</div>
              <div className="mt-0.5 text-xs text-red-800 dark:text-red-300">
                {metrics.backupAlertReason || "Latest backup check failed or overdue (> 24h)."}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate?.("backups")}
            className="btn-danger px-3 py-1.5 text-xs min-h-[36px] whitespace-nowrap"
          >
            {t.overviewCounts.backupAlertOpen}
          </button>
        </div>
      )}

      {/* Primary Operational Strip: Sales, Shift, Returns */}
      {canPos && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate?.("pos")}
            className="app-card p-5 text-start transition-colors hover:border-teal-600 dark:hover:border-teal-500"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.overviewCounts.todaySales}
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-400">
                <Banknote className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {metrics ? formatPKR(metrics.todayNetSales, { locale: language }) : "—"}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {metrics ? `${metrics.todayBillsCount} completed bills` : "—"}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate?.("shifts")}
            className="app-card p-5 text-start transition-colors hover:border-teal-600 dark:hover:border-teal-500"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.overviewCounts.shiftStatus}
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <Clock className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {metrics ? (
                <>
                  <span
                    className={`status-dot ${
                      metrics.activeShiftOpen ? "bg-emerald-500" : "bg-amber-500"
                    }`}
                    aria-hidden="true"
                  />
                  <span>
                    {metrics.activeShiftOpen
                      ? t.overviewCounts.shiftOpen
                      : t.overviewCounts.shiftClosed}
                  </span>
                </>
              ) : (
                "—"
              )}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {metrics?.activeShiftOpen
                ? `${metrics.activeShiftOpenedBy} · Float ${formatPKR(
                    metrics.activeShiftOpeningCash,
                    { locale: language }
                  )}`
                : t.overview.actionManageShift}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate?.("returns")}
            className="app-card p-5 text-start transition-colors hover:border-teal-600 dark:hover:border-teal-500"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.overviewCounts.todayReturns}
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400">
                <RotateCcw className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {metrics ? formatPKR(metrics.todayReturnsTotal, { locale: language }) : "—"}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {metrics ? `${metrics.todayReturnsCount} returns processed` : "—"}
            </div>
          </button>
        </div>
      )}

      {/* Inventory, Expiry & Supplier Payable KPI Strip */}
      <div
        className={`grid grid-cols-2 gap-4 ${
          canPurchases ? "md:grid-cols-3 xl:grid-cols-6" : "md:grid-cols-5"
        }`}
      >
        <button
          type="button"
          onClick={() => onNavigate?.("products")}
          className="app-card p-4 text-start transition-colors hover:border-teal-600 dark:hover:border-teal-500"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="truncate">{t.overviewCounts.activeSkus}</span>
            <Package className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {metrics ? metrics.totalActiveSkus : "—"}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.("inventory", "low_stock")}
          className="app-card p-4 text-start transition-colors hover:border-amber-400 dark:hover:border-amber-500/70"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="truncate">{t.overviewCounts.lowStock}</span>
            <span className="status-dot bg-amber-500" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {metrics ? metrics.lowStockCount : "—"}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.("inventory", "alerts")}
          className="app-card p-4 text-start transition-colors hover:border-amber-400 dark:hover:border-amber-500/70"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="truncate">
              {t.overviewCounts.nearExpiry15} ({settings.primaryExpiryAlertDays}d)
            </span>
            <span className="status-dot bg-amber-500" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {metrics ? metrics.near15dCount : "—"}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.("inventory", "expiry_plan")}
          className="app-card p-4 text-start transition-colors hover:border-red-400 dark:hover:border-red-500/70"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="truncate">
              {t.overviewCounts.urgentExpiry7} ({settings.followupExpiryAlertDays}d)
            </span>
            <span className="status-dot bg-red-500" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {metrics ? metrics.urgent7dCount : "—"}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.("inventory", "alerts")}
          className="app-card p-4 text-start transition-colors hover:border-red-400 dark:hover:border-red-500/70"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="truncate">{t.overviewCounts.expiredBlocked}</span>
            <Lock className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {metrics ? metrics.expiredCount : "—"}
          </div>
        </button>

        {canPurchases && (
          <button
            type="button"
            onClick={() => onNavigate?.("suppliers")}
            className="app-card p-4 text-start transition-colors hover:border-teal-600 dark:hover:border-teal-500"
          >
            <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
              <span className="truncate">{t.overviewCounts.supplierPayable}</span>
              <Building2 className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
            </div>
            <div className="mt-2 text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {metrics ? formatPKR(metrics.totalSupplierPayable, { locale: language }) : "—"}
            </div>
            {metrics && (metrics.overduePaymentsCount > 0 || metrics.dueSoonPaymentsCount > 0) && (
              <div className="mt-1 text-xs font-medium text-red-700 dark:text-red-400 tabular-nums">
                {metrics.overduePaymentsCount} overdue · {metrics.dueSoonPaymentsCount} due &le;3d
              </div>
            )}
          </button>
        )}
      </div>

      {/* Calm 2-column summary surface */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="app-card p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.overview.pharmacyProfile}
          </h2>
          <dl className="mt-4 divide-y divide-slate-100 text-sm dark:divide-slate-800">
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-500 dark:text-slate-400">{t.settings.shopName}</dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">{settings.shopName}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-500 dark:text-slate-400">{t.overview.licenseNo}</dt>
              <dd className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                {settings.drugSaleLicenseNo}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-500 dark:text-slate-400">{t.settings.phone}</dt>
              <dd className="font-mono text-xs text-slate-800 dark:text-slate-200 tabular-nums">
                {settings.phone}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-500 dark:text-slate-400">{t.overview.currency}</dt>
              <dd className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400">
                {settings.currency} ({formatPKR(1000, { locale: language })})
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-500 dark:text-slate-400">{t.overview.receiptFormat}</dt>
              <dd className="font-mono text-xs text-slate-800 dark:text-slate-200">
                {settings.receiptSize}
              </dd>
            </div>
          </dl>
        </div>

        <div className="app-card p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.overview.complianceRules}
          </h2>
          <dl className="mt-4 divide-y divide-slate-100 text-sm dark:divide-slate-800">
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-500 dark:text-slate-400">{t.overview.expiryWindows}</dt>
              <dd className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                {settings.primaryExpiryAlertDays} {t.overview.daysUnit} /{" "}
                {settings.followupExpiryAlertDays} {t.overview.daysUnit}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-500 dark:text-slate-400">{t.overview.returnWindow}</dt>
              <dd className="font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums">
                {settings.returnPolicyDays} {t.overview.daysUnit}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-500 dark:text-slate-400">{t.overview.discountCaps}</dt>
              <dd className="font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums">
                {t.roles.cashier}: {settings.maxCashierDiscountPct}% · {t.roles.pharmacist}:{" "}
                {settings.maxPharmacistDiscountPct}%
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-500 dark:text-slate-400">{t.overview.p2Hooks}</dt>
              <dd className="text-xs text-slate-700 dark:text-slate-300">
                FBR: {settings.moduleFbrEnabled ? t.overview.enabled : t.overview.disabled} · Rx:{" "}
                {settings.modulePrescriptionEnabled ? t.overview.enabled : t.overview.disabled} ·
                Credit: {settings.moduleCreditEnabled ? t.overview.enabled : t.overview.disabled}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Active Role Permission Snapshot */}
      <div className="app-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.overview.yourPermissions}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {user.name} · {t.roles[user.role]}
              {user.pharmacistLicenseNo ? ` · ${user.pharmacistLicenseNo}` : ""}
            </p>
          </div>
          {canPos && (
            <button
              type="button"
              onClick={() => onNavigate?.("pos")}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t.overview.actionNewBill}</span>
            </button>
          )}
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-start text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 pe-4 text-start">{t.users.permissionsTitle}</th>
                <th className="py-2.5 px-4 text-start">{t.users.status}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {PERMISSION_MATRIX_DEFINITIONS.map((perm) => {
                const allowed = can(perm.key);
                return (
                  <tr
                    key={perm.key}
                    className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td className="py-3 pe-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {language === "ur" ? perm.labelUr : perm.labelEn}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {perm.descriptionEn}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {allowed ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          <Check className="h-3.5 w-3.5" />
                          <span>{t.overview.allowed}</span>
                        </span>
                      ) : perm.requiresOwnerPinForNonOwner ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          <span>{t.overview.pinOverrideRequired}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400">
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
