"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileImage,
  FileText,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import { OwnerPinModal } from "@/components/OwnerPinModal";
import { isSafePrescriptionImageUrl } from "@/lib/p2-helpers";

interface ControlledEntryRow {
  id: string;
  entryDate: string;
  entryType: "sale" | "purchase" | "correction" | "opening";
  refNo: string;
  productId: string;
  productBrandName: string;
  productGeneric: string;
  productStrength: string;
  drapSchedule: string | null;
  batchNo: string;
  patientName: string | null;
  patientCnicOrPhone: string | null;
  doctorName: string | null;
  prescriptionRef: string | null;
  pharmacistLicenseNo: string | null;
  openingQty: number;
  inQty: number;
  outQty: number;
  closingQty: number;
  parentEntryId: string | null;
  parentRefNo: string | null;
  correctionReason: string | null;
  createdByName: string;
  createdAt: string;
  balanceValid: boolean;
  prescriptionImageUrl?: string | null;
}

interface ControlledProductSummary {
  id: string;
  brandName: string;
  genericFormula: string;
  strength: string;
  drapSchedule: string | null;
  currentStock: number;
}

interface RegisterResponse {
  shop: {
    shopName: string;
    address: string;
    phone: string;
    drugSaleLicenseNo: string;
    ntn: string | null;
  };
  products: ControlledProductSummary[];
  entries: ControlledEntryRow[];
  totals: {
    entriesCount: number;
    totalIn: number;
    totalOut: number;
    integrityValidCount: number;
  };
}

export function ControlledRegisterView() {
  const { user, settings, apiFetch, t, can } = useAppSession();
  const [data, setData] = useState<RegisterResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [productId, setProductId] = useState("all");
  const [entryType, setEntryType] = useState("all");
  const [search, setSearch] = useState("");

  // Correction modal state
  const [correctionTarget, setCorrectionTarget] = useState<ControlledEntryRow | null>(null);
  const [deltaQtyInput, setDeltaQtyInput] = useState("1");
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionPinModalOpen, setCorrectionPinModalOpen] = useState(false);
  const [submittingCorrection, setSubmittingCorrection] = useState(false);
  const [rxPreview, setRxPreview] = useState<{ url: string; refNo: string } | null>(null);

  const hasAccess = Boolean(user && can("pos.controlled_drug_sale"));

  const buildQueryString = useCallback(() => {
    const params = new URLSearchParams();
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    if (productId !== "all") params.set("product_id", productId);
    if (entryType !== "all") params.set("entry_type", entryType);
    if (search.trim()) params.set("search", search.trim());
    return params.toString();
  }, [fromDate, toDate, productId, entryType, search]);

  const loadRegister = useCallback(async () => {
    if (!hasAccess) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const qs = buildQueryString();
      const res = await apiFetch(`/api/controlled-register${qs ? `?${qs}` : ""}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load DRAP controlled register.");
      } else {
        setData(json as RegisterResponse);
      }
    } catch {
      setError("Network error while loading controlled register.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, buildQueryString, hasAccess]);

  useEffect(() => {
    void loadRegister();
  }, [loadRegister]);

  if (!user) return null;

  if (!hasAccess) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <Lock className="mx-auto h-8 w-8 text-slate-400" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">{t.controlled.title}</h2>
        <p className="mt-1 text-sm text-slate-600">{t.controlled.accessBlockedNotice}</p>
      </div>
    );
  }

  async function handleExport(format: "xlsx" | "pdf" | "csv") {
    setError(null);
    try {
      const qs = buildQueryString();
      const res = await apiFetch(
        `/api/controlled-register?format=${format}${qs ? `&${qs}` : ""}`
      );
      if (!res.ok) {
        const json = await res.json();
        setError(json.error || `${format.toUpperCase()} export failed.`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `drap-controlled-register-${new Date().toISOString().slice(0, 10)}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError(`Network error while exporting ${format.toUpperCase()}.`);
    }
  }

  async function submitCorrection(
    ownerPin?: string,
    overrideReason?: string
  ): Promise<{ ok: boolean; error?: string }> {
    if (!correctionTarget) return { ok: false, error: "No entry selected." };
    const delta = Number(deltaQtyInput);
    const reasonText = (overrideReason || correctionReason).trim();
    if (!Number.isInteger(delta) || delta === 0) {
      const msg = "Delta quantity must be a non-zero integer.";
      setError(msg);
      return { ok: false, error: msg };
    }
    if (reasonText.length < 3) {
      const msg = "Correction reason must be at least 3 characters.";
      setError(msg);
      return { ok: false, error: msg };
    }

    if (user?.role === "pharmacist" && !ownerPin) {
      setCorrectionPinModalOpen(true);
      return { ok: false, error: "PIN_REQUIRED" };
    }

    setSubmittingCorrection(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch("/api/controlled-register/correction", {
        method: "POST",
        body: JSON.stringify({
          parentEntryId: correctionTarget.id,
          deltaQty: delta,
          reason: reasonText,
          ownerPin,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json.code === "OWNER_PIN_REQUIRED") setCorrectionPinModalOpen(true);
        setError(json.error || "Failed to append correction entry.");
        return { ok: false, error: json.error || "Failed to append correction entry." };
      }

      setNotice(
        `Appended correction entry ${json.entry.refNo} (new batch qty: ${json.newBatchQty}).`
      );
      setCorrectionTarget(null);
      setCorrectionReason("");
      setCorrectionPinModalOpen(false);
      await loadRegister();
      return { ok: true };
    } catch {
      const msg = "Network error while saving correction.";
      setError(msg);
      return { ok: false, error: msg };
    } finally {
      setSubmittingCorrection(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.controlled.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{t.controlled.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExport("pdf")}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5 text-teal-700" />
            <span>{t.controlled.exportPdf}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExport("csv")}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-teal-700" />
            <span>{t.controlled.exportCsv}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExport("xlsx")}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-teal-700" />
            <span>{t.controlled.exportXlsx}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>{t.controlled.printRegister}</span>
          </button>
          <button
            type="button"
            onClick={() => void loadRegister()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Immutability Notice */}
      <div className="no-print flex items-center gap-2.5 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
        <ShieldAlert className="h-4 w-4 shrink-0" />
        <span>{t.controlled.immutableBanner}</span>
      </div>

      {error && (
        <div className="no-print rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="no-print rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {/* Filters */}
      <div className="no-print grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.controlled.searchPlaceholder}
            className="w-full rounded-md border border-slate-300 py-2 ps-9 pe-3 text-xs focus:border-teal-700 focus:outline-none"
          />
        </div>
        <select
          value={productId}
          onChange={(e) => setProductId(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs focus:border-teal-700 focus:outline-none"
        >
          <option value="all">{t.controlled.allProducts}</option>
          {(data?.products || []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.brandName} ({p.strength}) · {p.currentStock}U
            </option>
          ))}
        </select>
        <select
          value={entryType}
          onChange={(e) => setEntryType(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs focus:border-teal-700 focus:outline-none"
        >
          <option value="all">{t.controlled.allTypes}</option>
          <option value="sale">{t.controlled.typeSale}</option>
          <option value="purchase">{t.controlled.typePurchase}</option>
          <option value="correction">{t.controlled.typeCorrection}</option>
        </select>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="From date"
            className="w-full rounded-md border border-slate-300 px-2 py-2 font-mono text-[11px] focus:border-teal-700 focus:outline-none"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="To date"
            className="w-full rounded-md border border-slate-300 px-2 py-2 font-mono text-[11px] focus:border-teal-700 focus:outline-none"
          />
        </div>
      </div>

      {/* Drug Inspector Printable Header & Register Table */}
      <div className="rounded-lg border border-slate-200 bg-white p-6 print:border-0 print:p-0">
        {data && (
          <div className="border-b border-slate-200 pb-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-bold uppercase text-slate-900">
                  {data.shop.shopName} — DRAP Controlled Drug Register
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  {data.shop.address} · Tel: {data.shop.phone}
                </p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-slate-800">
                  Drug Sale License: {data.shop.drugSaleLicenseNo}
                  {data.shop.ntn ? ` · NTN: ${data.shop.ntn}` : ""}
                  {user.pharmacistLicenseNo ? ` · Pharmacist License: ${user.pharmacistLicenseNo}` : ""}
                </p>
              </div>
              <div className="text-end font-mono text-xs text-slate-600 tabular-nums">
                <div>Entries: {data.totals.entriesCount}</div>
                <div>
                  Total In: <strong className="text-emerald-700">+{data.totals.totalIn}</strong> · Out:{" "}
                  <strong className="text-red-700">-{data.totals.totalOut}</strong>
                </div>
                <div className="inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    Balance Verified ({data.totals.integrityValidCount}/{data.totals.entriesCount})
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <div className="py-10 text-center text-xs text-slate-500">
            Loading controlled drug register...
          </div>
        ) : !data || data.entries.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">{t.controlled.noEntries}</div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-slate-600">
                  <th className="py-2 pe-2 text-start font-semibold">Date & Type</th>
                  <th className="py-2 px-2 text-start font-semibold">Ref No.</th>
                  <th className="py-2 px-2 text-start font-semibold">Medicine & Batch</th>
                  <th className="py-2 px-2 text-start font-semibold">Patient / Doctor / Rx</th>
                  <th className="py-2 px-2 text-start font-semibold">Pharmacist Lic.</th>
                  <th className="py-2 px-2 text-end font-semibold">Open</th>
                  <th className="py-2 px-2 text-end font-semibold">In</th>
                  <th className="py-2 px-2 text-end font-semibold">Out</th>
                  <th className="py-2 px-2 text-end font-semibold">Close</th>
                  <th className="no-print py-2 ps-2 text-end font-semibold">Correction</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.entries.map((entry) => (
                  <tr key={entry.id} className="align-top hover:bg-slate-50">
                    <td className="py-2.5 pe-2 font-mono text-[11px] tabular-nums">
                      <div className="text-slate-900">{entry.entryDate}</div>
                      <div
                        className={`font-semibold uppercase ${
                          entry.entryType === "purchase"
                            ? "text-teal-700"
                            : entry.entryType === "sale"
                            ? "text-slate-700"
                            : "text-amber-700"
                        }`}
                      >
                        {entry.entryType}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-slate-900">
                      <div>{entry.refNo}</div>
                      {entry.parentRefNo && (
                        <div className="text-[10px] text-slate-500">Ref: {entry.parentRefNo}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="font-semibold text-slate-900">
                        {entry.productBrandName} {entry.productStrength}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        Batch {entry.batchNo} · {entry.drapSchedule || "DRAP Controlled"}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-[11px]">
                      {entry.patientName ? (
                        <>
                          <div className="font-medium text-slate-900">
                            {entry.patientName}
                            {entry.patientCnicOrPhone ? ` (${entry.patientCnicOrPhone})` : ""}
                          </div>
                        <div className="text-slate-600">
                            Dr. {entry.doctorName || "—"} · Rx: {entry.prescriptionRef || "—"}
                          </div>
                          {settings?.modulePrescriptionEnabled &&
                            entry.prescriptionImageUrl &&
                            isSafePrescriptionImageUrl(entry.prescriptionImageUrl) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRxPreview({
                                    url: entry.prescriptionImageUrl!,
                                    refNo: entry.refNo,
                                  })
                                }
                                className="no-print mt-1 inline-flex items-center gap-1 rounded border border-teal-300 bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800 hover:bg-teal-100"
                              >
                                <FileImage className="h-3 w-3" />
                                <span>View Rx</span>
                              </button>
                            )}
                        </>
                      ) : entry.entryType === "opening" ? (
                        <span className="text-teal-700 font-medium">Opening Balance Import</span>
                      ) : (
                        <span className="text-slate-400">Stock Receipt (GRN)</span>
                      )}
                      {entry.correctionReason && (
                        <div className="mt-0.5 text-amber-800">Note: {entry.correctionReason}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-slate-700">
                      <div>{entry.pharmacistLicenseNo || "—"}</div>
                      <div className="text-slate-400">{entry.createdByName}</div>
                    </td>
                    <td className="py-2.5 px-2 text-end font-mono text-slate-700 tabular-nums">
                      {entry.openingQty}
                    </td>
                    <td className="py-2.5 px-2 text-end font-mono font-semibold text-emerald-700 tabular-nums">
                      {entry.inQty > 0 ? `+${entry.inQty}` : "0"}
                    </td>
                    <td className="py-2.5 px-2 text-end font-mono font-semibold text-red-700 tabular-nums">
                      {entry.outQty > 0 ? `-${entry.outQty}` : "0"}
                    </td>
                    <td className="py-2.5 px-2 text-end font-mono font-bold text-slate-900 tabular-nums">
                      {entry.closingQty}
                    </td>
                    <td className="no-print py-2.5 ps-2 text-end">
                      <button
                        type="button"
                        onClick={() => {
                          setCorrectionTarget(entry);
                          setDeltaQtyInput("1");
                          setCorrectionReason("");
                        }}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Plus className="h-3 w-3" />
                        <span>{t.controlled.addCorrectionBtn}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Correction Modal (Owner direct / Pharmacist with Owner PIN) */}
      {correctionTarget && !correctionPinModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6">
            <h3 className="text-base font-bold text-slate-900">
              {t.controlled.correctionModalTitle}
            </h3>
            <p className="mt-1 font-mono text-xs text-slate-500">
              Parent: {correctionTarget.refNo} · {correctionTarget.productBrandName} (B:
              {correctionTarget.batchNo})
            </p>
            {user.role === "pharmacist" && (
              <div className="mt-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {t.controlled.pharmacistPinNotice}
              </div>
            )}

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t.controlled.deltaQtyLabel}
                </label>
                <input
                  type="number"
                  step="1"
                  value={deltaQtyInput}
                  onChange={(e) => setDeltaQtyInput(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-700 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Positive adds to stock (+In), negative deducts from stock (-Out).
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t.controlled.reasonLabel}
                </label>
                <textarea
                  rows={2}
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  placeholder="e.g., Physical blister recount adjustment"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-xs focus:border-teal-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCorrectionTarget(null)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {t.users.cancel}
              </button>
              <button
                type="button"
                disabled={submittingCorrection}
                onClick={() => void submitCorrection()}
                className="rounded-md bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {user.role === "owner" ? t.controlled.saveCorrection : "Authorize with Owner PIN"}
              </button>
            </div>
          </div>
        </div>
      )}

      <OwnerPinModal
        open={Boolean(correctionTarget && correctionPinModalOpen)}
        actionName={`CONTROLLED_CORRECTION_${correctionTarget?.refNo || ""}`}
        entityType="controlled_drug_register"
        entityId={correctionTarget?.id}
        onClose={() => {
          setCorrectionPinModalOpen(false);
          setCorrectionTarget(null);
        }}
        onVerifyWithPin={async (pin, pinReason) => {
          const combined = correctionReason.trim()
            ? `${correctionReason.trim()} (${pinReason})`
            : pinReason;
          return submitCorrection(pin, combined);
        }}
      />

      {rxPreview && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] max-w-2xl overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
              <span className="text-xs font-semibold text-slate-900">
                Prescription Image — {rxPreview.refNo}
              </span>
              <button
                type="button"
                onClick={() => setRxPreview(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[80vh] overflow-auto bg-slate-100 p-4">
              <img
                src={rxPreview.url}
                alt={`Prescription ${rxPreview.refNo}`}
                className="mx-auto max-h-[72vh] rounded border border-slate-300 bg-white object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
