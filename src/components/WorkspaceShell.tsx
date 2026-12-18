"use client";

import React, { useEffect, useState } from "react";
import {
  Building2,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  HardDrive,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Pill,
  Receipt,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Truck,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import { OverviewView } from "@/components/OverviewView";
import { ProductsView } from "@/components/ProductsView";
import { InventoryView, type InventoryTab } from "@/components/InventoryView";
import { SuppliersView } from "@/components/SuppliersView";
import { PurchasesView } from "@/components/PurchasesView";
import { PosView } from "@/components/PosView";
import { ReturnsView } from "@/components/ReturnsView";
import { ShiftsView } from "@/components/ShiftsView";
import { ControlledRegisterView } from "@/components/ControlledRegisterView";
import { ReportsView } from "@/components/ReportsView";
import { BackupsView } from "@/components/BackupsView";
import { UsersPermissionsView } from "@/components/UsersPermissionsView";
import { SettingsView } from "@/components/SettingsView";
import { AuditLogView } from "@/components/AuditLogView";
import { CustomersView, type PosQuickReorderPayload } from "@/components/CustomersView";
import { OwnerSummaryView } from "@/components/OwnerSummaryView";

export type NavSectionKey =
  | "overview"
  | "pos"
  | "customers"
  | "returns"
  | "shifts"
  | "products"
  | "inventory"
  | "suppliers"
  | "purchases"
  | "controlled"
  | "reports"
  | "ownerSummary"
  | "backups"
  | "users"
  | "settings"
  | "auditLog";

export function WorkspaceShell() {
  const { user, settings, can, t, language, toggleLanguage, logout, expiresAt, securityWarning } =
    useAppSession();
  const [activeNav, setActiveNav] = useState<NavSectionKey>("overview");
  const [inventoryTab, setInventoryTab] = useState<InventoryTab>("all");
  const [pendingReorder, setPendingReorder] = useState<PosQuickReorderPayload | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [minutesLeft, setMinutesLeft] = useState<number | null>(null);
  const [securityBannerDismissed, setSecurityBannerDismissed] = useState(false);

  useEffect(() => {
    if (!expiresAt) {
      setMinutesLeft(null);
      return;
    }
    const update = () => {
      setMinutesLeft(Math.max(0, Math.floor((expiresAt - Date.now()) / 60000)));
    };
    update();
    const id = window.setInterval(update, 30000);
    return () => window.clearInterval(id);
  }, [expiresAt]);

  if (!user) return null;

  const isAdmin = can("system.admin");
  const canPurchases = can("purchases.manage");
  const canPos = can("pos.billing");
  const canControlled = user.role === "owner" || user.role === "pharmacist";
  const canBackups = user.role === "owner" || user.role === "admin";
  const isOwner = user.role === "owner";

  const coreNavItems: Array<{
    key: NavSectionKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    { key: "overview", label: t.nav.overview, icon: LayoutDashboard, visible: true },
    { key: "pos", label: t.nav.pos, icon: Receipt, visible: canPos },
    { key: "customers", label: t.nav.customers, icon: UserCheck, visible: canPos },
    { key: "returns", label: t.nav.returns, icon: RotateCcw, visible: canPos },
    { key: "shifts", label: t.nav.shifts, icon: Clock, visible: canPos },
    { key: "products", label: t.nav.products, icon: Pill, visible: true },
    { key: "inventory", label: t.nav.inventory, icon: Package, visible: true },
    { key: "suppliers", label: t.nav.suppliers, icon: Building2, visible: canPurchases },
    { key: "purchases", label: t.nav.purchases, icon: Truck, visible: canPurchases },
    { key: "controlled", label: t.nav.controlled, icon: ShieldAlert, visible: canControlled },
    { key: "reports", label: t.nav.reports, icon: FileSpreadsheet, visible: true },
    { key: "ownerSummary", label: t.nav.ownerSummary, icon: Smartphone, visible: isOwner },
    { key: "backups", label: t.nav.backups, icon: HardDrive, visible: canBackups },
    { key: "users", label: t.nav.users, icon: Users, visible: isAdmin },
    { key: "settings", label: t.nav.settings, icon: Settings, visible: isAdmin },
    { key: "auditLog", label: t.nav.auditLog, icon: ClipboardList, visible: isAdmin },
  ];

  const activeLabel =
    coreNavItems.find((i) => i.key === activeNav)?.label || t.nav.overview;

  function renderContent() {
    switch (activeNav) {
      case "overview":
        return (
          <OverviewView
            onNavigate={(section, tab) => {
              if (tab) setInventoryTab(tab);
              setActiveNav(section);
            }}
          />
        );
      case "pos":
        return (
          <PosView
            onNavigateShifts={() => setActiveNav("shifts")}
            pendingReorder={pendingReorder}
            onConsumePendingReorder={() => setPendingReorder(null)}
          />
        );
      case "customers":
        return (
          <CustomersView
            onSendToPos={(payload) => {
              setPendingReorder(payload);
              setActiveNav("pos");
            }}
          />
        );
      case "returns":
        return <ReturnsView />;
      case "shifts":
        return <ShiftsView />;
      case "products":
        return <ProductsView />;
      case "inventory":
        return <InventoryView initialTab={inventoryTab} />;
      case "suppliers":
        return <SuppliersView />;
      case "purchases":
        return <PurchasesView />;
      case "controlled":
        return <ControlledRegisterView />;
      case "reports":
        return <ReportsView />;
      case "ownerSummary":
        return <OwnerSummaryView />;
      case "backups":
        return <BackupsView />;
      case "users":
        return <UsersPermissionsView />;
      case "settings":
        return <SettingsView />;
      case "auditLog":
        return <AuditLogView />;
    }
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 start-0 z-40 w-64 border-e border-slate-200 bg-white transition-transform lg:static lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full rtl:translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-teal-700 text-white">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <span className="truncate text-sm font-bold text-slate-900">
              {settings?.shopName || t.appTitle}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex flex-col gap-6 p-4">
          <div className="space-y-1">
            {coreNavItems
              .filter((item) => item.visible)
              .map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveNav(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-start text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? "bg-teal-50 text-teal-800"
                        : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
          </div>
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex h-16 items-center justify-between gap-6 border-b border-slate-200 bg-white px-4 md:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0 truncate">
              <span className="hidden sm:inline font-medium text-slate-700 whitespace-nowrap">
                {t.appTitle}
              </span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap">
              <span className="font-semibold text-slate-900">{user.name}</span>
              <span aria-hidden="true">·</span>
              <span>{t.roles[user.role]}</span>
              {minutesLeft !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {minutesLeft}m
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={toggleLanguage}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <Languages className="h-3.5 w-3.5 text-teal-700" />
              <span>{t.header.languageToggle}</span>
            </button>

            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-red-300 hover:text-red-700 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t.header.signOut}</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-8">
          {(user.role === "owner" || user.role === "admin") &&
            securityWarning?.hasAnyWarning &&
            !securityBannerDismissed && (
              <div
                role="alert"
                className="no-print mb-6 flex flex-col gap-3 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div className="space-y-0.5 leading-relaxed">
                    <p className="font-semibold">
                      {language === "ur"
                        ? "سیکیورٹی تنبیہ: لائیو استعمال سے پہلے ڈیفالٹ پاس ورڈ / پن تبدیل کریں"
                        : "Security Notice: Update default credentials before Go-Live"}
                    </p>
                    <p className="text-amber-800">
                      {language === "ur"
                        ? [
                            securityWarning.hasDefaultPassword
                              ? `ڈیفالٹ پاس ورڈ استعمال کرنے والے اکاؤنٹس: ${securityWarning.flaggedUsernames.join("، ")}`
                              : "",
                            securityWarning.hasDefaultOwnerPin
                              ? "ڈیفالٹ اونر اوور رائیڈ پن ابھی فعال ہے۔"
                              : "",
                          ]
                            .filter(Boolean)
                            .join(" · ")
                        : [
                            securityWarning.hasDefaultPassword
                              ? `Active accounts still using default passwords: ${securityWarning.flaggedUsernames.join(", ")}.`
                              : "",
                            securityWarning.hasDefaultOwnerPin
                              ? "Default Owner override PIN is still active."
                              : "",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setActiveNav("users")}
                      className="rounded-md border border-amber-400 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100 whitespace-nowrap"
                    >
                      {language === "ur" ? "صارفین اور اجازتیں" : "Users & Permissions"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSecurityBannerDismissed(true)}
                    className="rounded-md p-1 text-amber-700 transition-colors hover:bg-amber-100"
                    aria-label={language === "ur" ? "تنبیہ بند کریں" : "Dismiss security notice"}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          {renderContent()}
        </main>
      </div>
    </div>
  );
}
