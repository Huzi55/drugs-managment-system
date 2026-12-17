"use client";

import React, { useEffect, useState } from "react";
import {
  Building2,
  ClipboardList,
  Clock,
  FileSpreadsheet,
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
  Truck,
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
import { UsersPermissionsView } from "@/components/UsersPermissionsView";
import { SettingsView } from "@/components/SettingsView";
import { AuditLogView } from "@/components/AuditLogView";
import { UpcomingModuleView } from "@/components/UpcomingModuleView";

export type NavSectionKey =
  | "overview"
  | "pos"
  | "returns"
  | "shifts"
  | "products"
  | "inventory"
  | "suppliers"
  | "purchases"
  | "users"
  | "settings"
  | "auditLog"
  | "controlled"
  | "reports";

const UPCOMING_TABLES: Record<"controlled" | "reports", string[]> = {
  controlled: ["controlled_drug_register", "products", "users"],
  reports: ["sales", "purchases", "batches", "controlled_drug_register", "audit_logs"],
};

export function WorkspaceShell() {
  const { user, settings, can, t, toggleLanguage, logout, expiresAt } = useAppSession();
  const [activeNav, setActiveNav] = useState<NavSectionKey>("overview");
  const [inventoryTab, setInventoryTab] = useState<InventoryTab>("all");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [minutesLeft, setMinutesLeft] = useState<number | null>(null);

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

  const coreNavItems: Array<{
    key: NavSectionKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    { key: "overview", label: t.nav.overview, icon: LayoutDashboard, visible: true },
    { key: "pos", label: t.nav.pos, icon: Receipt, visible: canPos },
    { key: "returns", label: t.nav.returns, icon: RotateCcw, visible: canPos },
    { key: "shifts", label: t.nav.shifts, icon: Clock, visible: canPos },
    { key: "products", label: t.nav.products, icon: Pill, visible: true },
    { key: "inventory", label: t.nav.inventory, icon: Package, visible: true },
    { key: "suppliers", label: t.nav.suppliers, icon: Building2, visible: canPurchases },
    { key: "purchases", label: t.nav.purchases, icon: Truck, visible: canPurchases },
    { key: "users", label: t.nav.users, icon: Users, visible: isAdmin },
    { key: "settings", label: t.nav.settings, icon: Settings, visible: isAdmin },
    { key: "auditLog", label: t.nav.auditLog, icon: ClipboardList, visible: isAdmin },
  ];

  const upcomingNavItems: Array<{
    key: "controlled" | "reports";
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: "controlled", label: t.nav.controlled, icon: ShieldAlert },
    { key: "reports", label: t.nav.reports, icon: FileSpreadsheet },
  ];

  const activeLabel =
    coreNavItems.find((i) => i.key === activeNav)?.label ||
    upcomingNavItems.find((i) => i.key === activeNav)?.label ||
    t.nav.overview;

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
        return <PosView onNavigateShifts={() => setActiveNav("shifts")} />;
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
      case "users":
        return <UsersPermissionsView />;
      case "settings":
        return <SettingsView />;
      case "auditLog":
        return <AuditLogView />;
      default:
        return (
          <UpcomingModuleView
            moduleName={activeLabel}
            tables={UPCOMING_TABLES[activeNav]}
          />
        );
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

          <div className="border-t border-slate-200 pt-4">
            <div className="px-3 pb-2 text-xs font-semibold text-slate-400">
              {t.nav.upcomingGroup}
            </div>
            <div className="space-y-1">
              {upcomingNavItems.map((item) => {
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
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-start text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? "bg-slate-100 text-slate-900"
                        : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span className="text-[11px] text-slate-400">{t.nav.plannedLabel}</span>
                  </button>
                );
              })}
            </div>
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
              <span className="font-medium text-slate-700 whitespace-nowrap">{t.appTitle}</span>
              <span aria-hidden="true">/</span>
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

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-8">{renderContent()}</main>
      </div>
    </div>
  );
}
