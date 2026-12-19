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
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Pill,
  Receipt,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sun,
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

interface NavItemDef {
  key: NavSectionKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  visible: boolean;
}

interface NavGroupDef {
  id: string;
  label: string;
  items: NavItemDef[];
}

export function WorkspaceShell() {
  const {
    user,
    settings,
    can,
    apiFetch,
    t,
    language,
    theme,
    toggleLanguage,
    toggleTheme,
    logout,
    expiresAt,
    securityWarning,
  } = useAppSession();
  const [activeNav, setActiveNav] = useState<NavSectionKey>("overview");
  const [inventoryTab, setInventoryTab] = useState<InventoryTab>("all");
  const [pendingReorder, setPendingReorder] = useState<PosQuickReorderPayload | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [minutesLeft, setMinutesLeft] = useState<number | null>(null);
  const [securityBannerDismissed, setSecurityBannerDismissed] = useState(false);
  const [activeShiftOpen, setActiveShiftOpen] = useState<boolean | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("sdh_sidebar_collapsed");
      if (saved === "1") setSidebarCollapsed(true);
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  function handleToggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("sdh_sidebar_collapsed", next ? "1" : "0");
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  }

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

  const canPos = user ? can("pos.billing") : false;

  useEffect(() => {
    if (!user || !canPos) {
      setActiveShiftOpen(null);
      return;
    }
    let active = true;
    const checkShift = async () => {
      try {
        const res = await apiFetch("/api/batches?includeOverview=1");
        if (res.ok && active) {
          const data = await res.json();
          if (typeof data?.overviewMetrics?.activeShiftOpen === "boolean") {
            setActiveShiftOpen(data.overviewMetrics.activeShiftOpen);
          }
        }
      } catch {
        // Non-blocking shift indicator refresh
      }
    };
    void checkShift();
    const id = window.setInterval(() => void checkShift(), 60_000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [apiFetch, user, canPos, activeNav]);

  if (!user) return null;

  const isAdmin = can("system.admin");
  const canPurchases = can("purchases.manage");
  const canControlled = can("pos.controlled_drug_sale");
  const canBackups = can("system.admin");
  const isOwner = user.role === "owner";

  const navGroups: NavGroupDef[] = [
    {
      id: "counter",
      label: t.navGroups.counter,
      items: [
        { key: "overview", label: t.nav.overview, icon: LayoutDashboard, visible: true },
        { key: "pos", label: t.nav.pos, icon: Receipt, visible: canPos },
        { key: "returns", label: t.nav.returns, icon: RotateCcw, visible: canPos },
      ],
    },
    {
      id: "stockAndBuying",
      label: t.navGroups.stockAndBuying,
      items: [
        { key: "products", label: t.nav.products, icon: Pill, visible: true },
        { key: "inventory", label: t.nav.inventory, icon: Package, visible: true },
        { key: "purchases", label: t.nav.purchases, icon: Truck, visible: canPurchases },
        { key: "suppliers", label: t.nav.suppliers, icon: Building2, visible: canPurchases },
      ],
    },
    {
      id: "recordsAndPeople",
      label: t.navGroups.recordsAndPeople,
      items: [
        { key: "controlled", label: t.nav.controlled, icon: ShieldAlert, visible: canControlled },
        { key: "customers", label: t.nav.customers, icon: UserCheck, visible: canPos },
        { key: "shifts", label: t.nav.shifts, icon: Clock, visible: canPos },
        { key: "reports", label: t.nav.reports, icon: FileSpreadsheet, visible: true },
        { key: "ownerSummary", label: t.nav.ownerSummary, icon: Smartphone, visible: isOwner },
      ],
    },
    {
      id: "admin",
      label: t.navGroups.admin,
      items: [
        { key: "users", label: t.nav.users, icon: Users, visible: isAdmin },
        { key: "backups", label: t.nav.backups, icon: HardDrive, visible: canBackups },
        { key: "settings", label: t.nav.settings, icon: Settings, visible: isAdmin },
        { key: "auditLog", label: t.nav.auditLog, icon: ClipboardList, visible: isAdmin },
      ],
    },
  ];

  const visibleGroups = navGroups
    .map((group) => ({ ...group, items: group.items.filter((i) => i.visible) }))
    .filter((group) => group.items.length > 0);

  const allItems = visibleGroups.flatMap((g) => g.items);
  const activeLabel = allItems.find((i) => i.key === activeNav)?.label || t.nav.overview;
  const shopDisplayName = settings?.shopName || t.appTitle;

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
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-30 bg-slate-950/40 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 start-0 z-40 flex flex-col border-e border-slate-200 bg-white transition-all duration-200 dark:border-slate-800 dark:bg-slate-900 lg:static lg:translate-x-0 ${
          sidebarCollapsed ? "lg:w-[72px]" : "lg:w-60"
        } w-64 ${mobileMenuOpen ? "translate-x-0" : "-translate-x-full rtl:translate-x-full"}`}
      >
        <div
          className={`flex h-16 shrink-0 items-center border-b border-slate-200 dark:border-slate-800 ${
            sidebarCollapsed ? "lg:justify-center lg:px-2 px-5 justify-between" : "justify-between px-5"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              title={shopDisplayName}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm dark:bg-teal-600"
            >
              <ShieldCheck className="h-5 w-5" />
            </div>
            <span
              className={`truncate text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100 ${
                sidebarCollapsed ? "lg:hidden" : ""
              }`}
            >
              {shopDisplayName}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          <div className="space-y-5">
            {visibleGroups.map((group) => (
              <div key={group.id} className="space-y-1">
                <div
                  className={`px-3 pb-1 text-xs font-medium text-slate-500 dark:text-slate-400 ${
                    sidebarCollapsed ? "lg:hidden" : ""
                  }`}
                >
                  {group.label}
                </div>
                {sidebarCollapsed && (
                  <div className="hidden lg:block mx-2 my-2 border-t border-slate-100 dark:border-slate-800 first:hidden" />
                )}
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      title={sidebarCollapsed ? item.label : undefined}
                      onClick={() => {
                        setActiveNav(item.key);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex w-full items-center rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                        sidebarCollapsed
                          ? "lg:justify-center lg:px-0 lg:py-2.5 gap-2.5 px-3 py-2 text-start"
                          : "gap-2.5 px-3 py-2 text-start"
                      } ${
                        active
                          ? "bg-teal-50 text-teal-800 dark:bg-teal-500/15 dark:text-teal-300"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-slate-100"
                      }`}
                    >
                      <Icon
                        className={`h-[18px] w-[18px] shrink-0 ${
                          active ? "text-teal-700 dark:text-teal-400" : ""
                        }`}
                      />
                      <span className={`truncate ${sidebarCollapsed ? "lg:hidden" : ""}`}>
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95 md:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={handleToggleSidebar}
              title={sidebarCollapsed ? t.header.expandSidebar : t.header.collapseSidebar}
              aria-label={sidebarCollapsed ? t.header.expandSidebar : t.header.collapseSidebar}
              className="hidden rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 lg:inline-flex"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 min-w-0 truncate">
              <span className="hidden md:inline font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                {shopDisplayName}
              </span>
              <span className="hidden md:inline text-slate-300 dark:text-slate-600" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {canPos && activeShiftOpen !== null && (
              <button
                type="button"
                onClick={() => setActiveNav("shifts")}
                className="hidden sm:inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <span
                  className={`status-dot ${
                    activeShiftOpen ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                  aria-hidden="true"
                />
                <span>{activeShiftOpen ? t.header.shiftOpen : t.header.shiftClosed}</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              title={theme === "dark" ? t.header.lightMode : t.header.darkMode}
              aria-label={theme === "dark" ? t.header.lightMode : t.header.darkMode}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-slate-600" />
              )}
              <span className="hidden md:inline">
                {theme === "dark" ? t.header.lightMode : t.header.darkMode}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleLanguage}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Languages className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <span>{t.header.languageToggle}</span>
            </button>

            <div className="hidden xl:flex items-center gap-2 border-s border-slate-200 ps-3 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300 whitespace-nowrap">
              <span className="font-semibold text-slate-900 dark:text-slate-100">{user.name}</span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span>{t.roles[user.role]}</span>
              {minutesLeft !== null && (
                <>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {minutesLeft}m
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:border-red-300 hover:text-red-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-red-500/60 dark:hover:text-red-300 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">{t.header.signOut}</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 md:p-6 lg:p-8">
          {isAdmin && securityWarning?.hasAnyWarning && !securityBannerDismissed && (
            <div
              role="alert"
              className="no-print mb-6 flex flex-col gap-3 rounded-xl border border-amber-300/80 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                <div className="space-y-0.5 leading-relaxed">
                  <p className="font-semibold">
                    {language === "ur"
                      ? "سیکیورٹی تنبیہ: لائیو استعمال سے پہلے ڈیفالٹ پاس ورڈ / پن تبدیل کریں"
                      : "Security Notice: Update default credentials before Go-Live"}
                  </p>
                  <p className="text-amber-800 dark:text-amber-300/90">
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
                <button
                  type="button"
                  onClick={() => setActiveNav("users")}
                  className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-500/50 dark:bg-amber-900/50 dark:text-amber-100 dark:hover:bg-amber-900 whitespace-nowrap"
                >
                  {language === "ur" ? "صارفین اور اجازتیں" : "Users & Permissions"}
                </button>
                <button
                  type="button"
                  onClick={() => setSecurityBannerDismissed(true)}
                  className="rounded-lg p-1 text-amber-700 transition-colors hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/60"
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
