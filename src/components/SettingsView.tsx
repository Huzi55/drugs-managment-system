"use client";

import React, { useEffect, useState } from "react";
import { Lock, MessageSquare, Printer, Save, Send } from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import { DataMigrationPanel } from "@/components/DataMigrationPanel";
import type { SettingsRecord } from "@/db/schema";

export function SettingsView() {
  const { user, settings, can, apiFetch, setSettingsLocal, setLanguage, t } = useAppSession();
  const [form, setForm] = useState<SettingsRecord | null>(settings);
  const [whatsappConfigured, setWhatsappConfigured] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [testingDrawer, setTestingDrawer] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  useEffect(() => {
    let active = true;
    void apiFetch("/api/settings")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && typeof data.whatsappConfigured === "boolean") {
          setWhatsappConfigured(data.whatsappConfigured);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [apiFetch]);

  if (!can("system.admin")) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <Lock className="mx-auto h-8 w-8 text-red-600" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">{t.users.accessDeniedTitle}</h2>
        <p className="mt-1 text-sm text-slate-600">{t.users.accessDeniedDesc}</p>
      </div>
    );
  }

  if (!form) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError(null);
    setSavedNotice(null);
    if (Number(form.followupExpiryAlertDays) >= Number(form.primaryExpiryAlertDays)) {
      setError(t.settings.expiryOrderError);
      return;
    }
    setSaving(true);

    try {
      const res = await apiFetch("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({
          shopName: form.shopName,
          address: form.address,
          phone: form.phone,
          drugSaleLicenseNo: form.drugSaleLicenseNo,
          ntn: form.ntn,
          primaryExpiryAlertDays: Number(form.primaryExpiryAlertDays),
          followupExpiryAlertDays: Number(form.followupExpiryAlertDays),
          returnPolicyDays: Number(form.returnPolicyDays),
          maxCashierDiscountPct: Number(form.maxCashierDiscountPct),
          maxPharmacistDiscountPct: Number(form.maxPharmacistDiscountPct),
          loosePriceRounding: form.loosePriceRounding,
          receiptSize: form.receiptSize,
          defaultLanguage: form.defaultLanguage,
          printerMode: form.printerMode || "browser",
          printerHost: form.printerHost?.trim() || null,
          printerPort: Number(form.printerPort || 9100),
          autoOpenCashDrawer: Boolean(form.autoOpenCashDrawer),
          reorderSalesPeriodDays: Number(form.reorderSalesPeriodDays),
          reorderTargetStockDays: Number(form.reorderTargetStockDays),
          deadStockDays: Number(form.deadStockDays),
          whatsappEnabled: Boolean(form.whatsappEnabled),
          whatsappOwnerNumber: form.whatsappOwnerNumber?.trim() || null,
          whatsappReportTime: form.whatsappReportTime || "23:00",
          loyaltyPointsPer100Pkr: Number(form.loyaltyPointsPer100Pkr ?? 1),
          moduleFbrEnabled: form.moduleFbrEnabled,
          modulePrescriptionEnabled: form.modulePrescriptionEnabled,
          moduleCreditEnabled: form.moduleCreditEnabled,
          fbrPosId: form.fbrPosId?.trim() || null,
          fbrGstRatePct: Number(form.fbrGstRatePct ?? 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update settings.");
        setSaving(false);
        return;
      }
      setSettingsLocal(data.settings);
      setForm(data.settings);
      setLanguage(data.settings.defaultLanguage);
      setSavedNotice(t.settings.savedMessage);
    } catch {
      setError("Network error while saving settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t.settings.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{t.settings.subtitle}</p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Save className="h-4 w-4" />
          <span>{saving ? t.settings.saving : t.settings.saveSettings}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}
      {savedNotice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {savedNotice}
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-200">
        {/* Identity */}
        <div className="p-6">
          <h2 className="text-sm font-semibold text-slate-900">{t.settings.sectionIdentity}</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.shopName}
              </label>
              <input
                type="text"
                required
                value={form.shopName}
                onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.drugSaleLicenseNo}
              </label>
              <input
                type="text"
                required
                value={form.drugSaleLicenseNo}
                onChange={(e) => setForm({ ...form, drugSaleLicenseNo: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">{t.settings.phone}</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">{t.settings.ntn}</label>
              <input
                type="text"
                value={form.ntn || ""}
                onChange={(e) => setForm({ ...form, ntn: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.address}
              </label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Compliance & Thresholds */}
        <div className="p-6">
          <h2 className="text-sm font-semibold text-slate-900">{t.settings.sectionCompliance}</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.currency}
              </label>
              <input
                type="text"
                readOnly
                value={form.currency}
                className="mt-1 w-full rounded-md border border-slate-200 bg-slate-100 px-3 py-2 font-mono text-sm font-semibold text-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.primaryExpiryAlertDays}
              </label>
              <input
                type="number"
                min={1}
                max={180}
                value={form.primaryExpiryAlertDays}
                onChange={(e) =>
                  setForm({ ...form, primaryExpiryAlertDays: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.followupExpiryAlertDays}
              </label>
              <input
                type="number"
                min={1}
                max={90}
                value={form.followupExpiryAlertDays}
                onChange={(e) =>
                  setForm({ ...form, followupExpiryAlertDays: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.returnPolicyDays}
              </label>
              <input
                type="number"
                min={0}
                max={90}
                value={form.returnPolicyDays}
                onChange={(e) => setForm({ ...form, returnPolicyDays: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.maxCashierDiscountPct}
              </label>
              <input
                type="number"
                min={0}
                max={50}
                step={0.5}
                value={form.maxCashierDiscountPct}
                onChange={(e) =>
                  setForm({ ...form, maxCashierDiscountPct: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.maxPharmacistDiscountPct}
              </label>
              <input
                type="number"
                min={0}
                max={50}
                step={0.5}
                value={form.maxPharmacistDiscountPct}
                onChange={(e) =>
                  setForm({ ...form, maxPharmacistDiscountPct: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.loosePriceRounding}
              </label>
              <select
                value={form.loosePriceRounding}
                onChange={(e) =>
                  setForm({
                    ...form,
                    loosePriceRounding: e.target.value as SettingsRecord["loosePriceRounding"],
                  })
                }
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
              >
                <option value="exact">{t.settings.roundingExact}</option>
                <option value="nearest_1">{t.settings.roundingNearest1}</option>
                <option value="ceil_1">{t.settings.roundingCeil1}</option>
                <option value="nearest_5">{t.settings.roundingNearest5}</option>
              </select>
            </div>
          </div>
        </div>

        {/* Hardware & Bilingual */}
        <div className="p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Printer className="h-4 w-4 text-teal-700" />
              <span>{t.settings.sectionHardware}</span>
            </h2>
            {can("pos.billing") && (
              <button
                type="button"
                disabled={testingDrawer}
                onClick={async () => {
                  setError(null);
                  setSavedNotice(null);
                  setTestingDrawer(true);
                  try {
                    const res = await apiFetch("/api/pos/print", {
                      method: "POST",
                      body: JSON.stringify({ action: "open_drawer" }),
                    });
                    const data = await res.json();
                    if (
                      data.mode === "electron_ipc" &&
                      typeof window !== "undefined" &&
                      window.medcoreDesktop?.openCashDrawer
                    ) {
                      const ipcRes = await window.medcoreDesktop.openCashDrawer({
                        mode:
                          form.printerMode === "escpos_network" ||
                          form.printerMode === "escpos_windows_share"
                            ? form.printerMode
                            : undefined,
                        host: form.printerHost || null,
                        port: Number(form.printerPort || 9100),
                      });
                      if (ipcRes.ok) {
                        setSavedNotice("RJ11 cash drawer pulse sent via desktop bridge.");
                      } else {
                        setError(ipcRes.error || "Desktop cash drawer trigger failed.");
                      }
                    } else if (data.ok) {
                      setSavedNotice(data.message || "Cash drawer check completed.");
                    } else {
                      setError(data.error || "Cash drawer trigger failed.");
                    }
                  } catch {
                    setError("Network error while testing cash drawer.");
                  } finally {
                    setTestingDrawer(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{testingDrawer ? "Sending..." : t.settings.testCashDrawer}</span>
              </button>
            )}
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.receiptSize}
              </label>
              <select
                value={form.receiptSize}
                onChange={(e) =>
                  setForm({ ...form, receiptSize: e.target.value as "58mm" | "80mm" })
                }
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm focus:border-teal-700 focus:outline-none"
              >
                <option value="58mm">58mm Thermal</option>
                <option value="80mm">80mm Thermal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.defaultLanguage}
              </label>
              <select
                value={form.defaultLanguage}
                onChange={(e) =>
                  setForm({ ...form, defaultLanguage: e.target.value as "en" | "ur" })
                }
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
              >
                <option value="en">English (LTR)</option>
                <option value="ur">اردو (RTL)</option>
              </select>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.printerMode}
              </label>
              <select
                value={form.printerMode || "browser"}
                onChange={(e) =>
                  setForm({
                    ...form,
                    printerMode: e.target.value as SettingsRecord["printerMode"],
                  })
                }
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
              >
                <option value="browser">Browser Print (Fallback)</option>
                <option value="escpos_network">ESC/POS LAN (TCP)</option>
                <option value="escpos_windows_share">ESC/POS Windows Share</option>
                <option value="electron_ipc">Electron Desktop Bridge</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.printerHost}
              </label>
              <input
                type="text"
                value={form.printerHost || ""}
                onChange={(e) => setForm({ ...form, printerHost: e.target.value })}
                placeholder={
                  form.printerMode === "escpos_windows_share" ? "POS80_Printer" : "192.168.1.100"
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.printerPort}
              </label>
              <input
                type="number"
                min={1}
                max={65535}
                value={form.printerPort ?? 9100}
                onChange={(e) => setForm({ ...form, printerPort: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>
            <label className="flex items-center justify-between gap-3 rounded-md border border-slate-200 px-3.5 py-2.5 text-xs cursor-pointer hover:bg-slate-50 md:self-end">
              <span className="font-medium text-slate-800">{t.settings.autoOpenCashDrawer}</span>
              <input
                type="checkbox"
                checked={Boolean(form.autoOpenCashDrawer)}
                onChange={(e) => setForm({ ...form, autoOpenCashDrawer: e.target.checked })}
                className="h-4 w-4 shrink-0 accent-teal-700"
              />
            </label>
          </div>
        </div>

        {/* Reorder & Dead Stock Automation (Phase 2) */}
        <div className="p-6">
          <h2 className="text-sm font-semibold text-slate-900">
            {t.settings.sectionReorderDeadStock}
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.reorderSalesPeriodDays}
              </label>
              <select
                value={form.reorderSalesPeriodDays}
                onChange={(e) =>
                  setForm({
                    ...form,
                    reorderSalesPeriodDays: Number(e.target.value) === 60 ? 60 : 30,
                  })
                }
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm focus:border-teal-700 focus:outline-none"
              >
                <option value={30}>30 Days</option>
                <option value={60}>60 Days</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.reorderTargetStockDays}
              </label>
              <input
                type="number"
                min={3}
                max={90}
                value={form.reorderTargetStockDays}
                onChange={(e) =>
                  setForm({ ...form, reorderTargetStockDays: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.deadStockDays}
              </label>
              <input
                type="number"
                min={15}
                max={365}
                value={form.deadStockDays}
                onChange={(e) =>
                  setForm({ ...form, deadStockDays: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* WhatsApp Daily Owner Report & Customer Loyalty */}
        <div className="p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <MessageSquare className="h-4 w-4 text-emerald-700" />
                <span>{t.settings.whatsappLoyaltyHeading}</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {whatsappConfigured
                  ? t.ownerSummary.configuredNote
                  : t.ownerSummary.notConfiguredNote}
              </p>
            </div>
            {user?.role === "owner" && (
              <button
                type="button"
                disabled={sendingTest || !form.whatsappOwnerNumber?.trim()}
                onClick={async () => {
                  setError(null);
                  setSavedNotice(null);
                  setSendingTest(true);
                  try {
                    const res = await apiFetch("/api/reports/whatsapp", {
                      method: "POST",
                      body: JSON.stringify({
                        recipientNumber: form.whatsappOwnerNumber?.trim(),
                      }),
                    });
                    const data = await res.json();
                    if (!res.ok) {
                      setError(data.error || "WhatsApp test send failed.");
                    } else {
                      setSavedNotice("WhatsApp daily summary sent.");
                    }
                  } catch {
                    setError("Network error sending WhatsApp report.");
                  } finally {
                    setSendingTest(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-700 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{sendingTest ? t.ownerSummary.sendingBtn : t.settings.sendTestNow}</span>
              </button>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-4">
            <label className="flex items-center justify-between gap-3 rounded-md border border-slate-200 px-4 py-2.5 text-sm cursor-pointer hover:bg-slate-50 md:self-end">
              <span className="font-medium text-slate-800">{t.settings.autoDailySend}</span>
              <input
                type="checkbox"
                checked={Boolean(form.whatsappEnabled)}
                onChange={(e) => setForm({ ...form, whatsappEnabled: e.target.checked })}
                className="h-4 w-4 accent-teal-700"
              />
            </label>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.ownerWhatsappNumber}
              </label>
              <input
                type="text"
                value={form.whatsappOwnerNumber || ""}
                onChange={(e) => setForm({ ...form, whatsappOwnerNumber: e.target.value })}
                placeholder="+923001234567"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.reportTimeLabel}
              </label>
              <input
                type="text"
                value={form.whatsappReportTime || "23:00"}
                onChange={(e) => setForm({ ...form, whatsappReportTime: e.target.value })}
                placeholder="23:00"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.settings.loyaltyPtsLabel}
              </label>
              <input
                type="number"
                min={0}
                max={20}
                value={form.loyaltyPointsPer100Pkr ?? 1}
                onChange={(e) =>
                  setForm({ ...form, loyaltyPointsPer100Pkr: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* P2 Hooks */}
        <div className="p-6">
          <h2 className="text-sm font-semibold text-slate-900">{t.settings.sectionP2Modules}</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="flex items-center justify-between gap-3 rounded-md border border-slate-200 px-4 py-3 text-sm cursor-pointer hover:bg-slate-50">
              <span className="font-medium text-slate-800">{t.settings.moduleFbr}</span>
              <input
                type="checkbox"
                checked={form.moduleFbrEnabled}
                onChange={(e) => setForm({ ...form, moduleFbrEnabled: e.target.checked })}
                className="h-4 w-4 accent-teal-700"
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-md border border-slate-200 px-4 py-3 text-sm cursor-pointer hover:bg-slate-50">
              <span className="font-medium text-slate-800">{t.settings.modulePrescription}</span>
              <input
                type="checkbox"
                checked={form.modulePrescriptionEnabled}
                onChange={(e) =>
                  setForm({ ...form, modulePrescriptionEnabled: e.target.checked })
                }
                className="h-4 w-4 accent-teal-700"
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-md border border-slate-200 px-4 py-3 text-sm cursor-pointer hover:bg-slate-50">
              <span className="font-medium text-slate-800">{t.settings.moduleCredit}</span>
              <input
                type="checkbox"
                checked={form.moduleCreditEnabled}
                onChange={(e) => setForm({ ...form, moduleCreditEnabled: e.target.checked })}
                className="h-4 w-4 accent-teal-700"
              />
            </label>
          </div>

          {form.moduleFbrEnabled && (
            <div className="mt-4 grid grid-cols-1 gap-4 rounded-md border border-teal-200 bg-teal-50/40 p-4 md:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t.settings.fbrPosIdLabel}
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={form.fbrPosId || ""}
                  onChange={(e) => setForm({ ...form, fbrPosId: e.target.value })}
                  placeholder="e.g. POS001"
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm focus:border-teal-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t.settings.fbrGstRateLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  max={25}
                  step={0.5}
                  value={form.fbrGstRatePct ?? 0}
                  onChange={(e) =>
                    setForm({ ...form, fbrGstRatePct: Number(e.target.value || 0) })
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm focus:border-teal-700 focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </form>

    <DataMigrationPanel />
    </div>
  );
}
