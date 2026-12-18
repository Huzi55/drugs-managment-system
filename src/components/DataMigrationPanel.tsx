"use client";

import React, { useState } from "react";
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";

type MigrationEntity = "products" | "suppliers" | "controlled_opening" | "customers";

interface MigrationErrorItem {
  row: number;
  field: string;
  message: string;
}

interface MigrationResult {
  ok: boolean;
  mode: "preview" | "import";
  totalRows: number;
  validCount: number;
  importedCount: number;
  errorCount: number;
  errors: MigrationErrorItem[];
  errorCsv: string;
  error?: string;
}

const MIGRATION_CARDS: Array<{
  key: MigrationEntity;
  title: string;
  description: string;
  templateUrl: (format: "xlsx" | "csv") => string;
  importUrl: string;
  requiresNote?: string;
}> = [
  {
    key: "products",
    title: "Products + Opening Stock",
    description: "Bulk import catalog items, barcodes, prices, and initial batch stock.",
    templateUrl: (fmt) => `/api/products/import?format=${fmt}`,
    importUrl: "/api/products/import",
  },
  {
    key: "suppliers",
    title: "Suppliers + Opening Balance",
    description: "Import distributor profiles, credit terms, and opening payable balances.",
    templateUrl: (fmt) => `/api/migration/import?type=suppliers&format=${fmt}`,
    importUrl: "/api/migration/import",
  },
  {
    key: "controlled_opening",
    title: "Controlled Drugs Opening Balance",
    description: "Writes opening entries directly to the immutable DRAP Controlled Register.",
    templateUrl: (fmt) => `/api/migration/import?type=controlled_opening&format=${fmt}`,
    importUrl: "/api/migration/import",
    requiresNote: "Owner or licensed Pharmacist required",
  },
  {
    key: "customers",
    title: "Customers (Optional)",
    description: "Import regular patient contacts, credit limits, and refill notes.",
    templateUrl: (fmt) => `/api/migration/import?type=customers&format=${fmt}`,
    importUrl: "/api/migration/import",
  },
];

export function DataMigrationPanel() {
  const { apiFetch, t } = useAppSession();
  const [selectedType, setSelectedType] = useState<MigrationEntity>("suppliers");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<MigrationResult | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cards = [
    {
      ...MIGRATION_CARDS[0],
      title: t.migration.cardProductsTitle,
      description: t.migration.cardProductsDesc,
    },
    {
      ...MIGRATION_CARDS[1],
      title: t.migration.cardSuppliersTitle,
      description: t.migration.cardSuppliersDesc,
    },
    {
      ...MIGRATION_CARDS[2],
      title: t.migration.cardControlledTitle,
      description: t.migration.cardControlledDesc,
      requiresNote: t.migration.cardControlledNote,
    },
    {
      ...MIGRATION_CARDS[3],
      title: t.migration.cardCustomersTitle,
      description: t.migration.cardCustomersDesc,
    },
  ];

  const activeCard = cards.find((c) => c.key === selectedType) ?? cards[1];

  async function handleDownloadTemplate(entity: MigrationEntity, format: "xlsx" | "csv") {
    const card = cards.find((c) => c.key === entity);
    if (!card) return;
    setErrorMsg(null);
    try {
      const res = await apiFetch(card.templateUrl(format));
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setErrorMsg(d.error || t.migration.templateDownloadError);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `medcore-template-${entity}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setErrorMsg(t.migration.templateNetworkError);
    }
  }

  function handleDownloadErrorCsv(csvText: string) {
    const blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `medcore-import-errors-${selectedType}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleRun(mode: "preview" | "import") {
    if (!selectedFile) {
      setErrorMsg(t.migration.selectFileError);
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setResult(null);

    try {
      const fd = new FormData();
      fd.append("file", selectedFile);
      fd.append("mode", mode);
      if (selectedType !== "products") {
        fd.append("type", selectedType);
      }

      const res = await apiFetch(activeCard.importUrl, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();

      if (selectedType === "products") {
        const errs = Array.isArray(data.errors)
          ? data.errors.map((e: { row?: number; field?: string; message?: string } | string, idx: number) =>
              typeof e === "string"
                ? { row: idx + 2, field: "row", message: e }
                : { row: e.row ?? idx + 2, field: e.field ?? "row", message: e.message ?? "Invalid" }
            )
          : [];
        const errorCsv = typeof data.errorCsv === "string" ? data.errorCsv : "";
        if (!res.ok) {
          if (errs.length > 0 || errorCsv) {
            setResult({
              ok: false,
              mode,
              totalRows: Number(data.totalRows ?? 0),
              validCount: Number(data.validCount ?? 0),
              importedCount: 0,
              errorCount: errs.length,
              errors: errs,
              errorCsv,
              error: data.error,
            });
          }
          setErrorMsg(data.error || t.migration.productsImportFailed);
          return;
        }
        setResult({
          ok: errs.length === 0,
          mode,
          totalRows: Number(data.totalRows ?? data.previewRows?.length ?? 0),
          validCount: Number(data.validCount ?? data.importedCount ?? 0),
          importedCount: Number(data.importedCount ?? 0),
          errorCount: errs.length,
          errors: errs,
          errorCsv,
        });
        if (mode === "import" && res.ok) {
          setStatusMsg(
            `${t.migration.importedPrefix} ${Number(data.importedCount ?? 0)} ${t.migration.rowsSuffix}`
          );
        } else {
          setStatusMsg(
            `${t.migration.previewCompletePrefix} ${Number(data.validCount ?? 0)} ${t.migration.validRowsSuffix}`
          );
        }
        return;
      }

      setResult({
        ok: Boolean(data.ok),
        mode,
        totalRows: Number(data.totalRows ?? 0),
        validCount: Number(data.validCount ?? 0),
        importedCount: Number(data.importedCount ?? 0),
        errorCount: Number(data.errorCount ?? 0),
        errors: Array.isArray(data.errors) ? data.errors : [],
        errorCsv: typeof data.errorCsv === "string" ? data.errorCsv : "",
        error: data.error,
      });

      if (!res.ok) {
        setErrorMsg(data.error || t.migration.validationFailed);
      } else if (mode === "import") {
        setStatusMsg(
          `${t.migration.importedPrefix} ${Number(data.importedCount ?? 0)} ${selectedType.replace("_", " ")} ${t.migration.rowsSuffix}`
        );
      } else {
        setStatusMsg(
          `${t.migration.previewCompletePrefix} ${Number(data.validCount ?? 0)} ${t.migration.validRowsSuffix}`
        );
      }
    } catch {
      setErrorMsg(t.migration.importNetworkError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <FileSpreadsheet className="h-4 w-4 text-teal-700" />
            <span>{t.migration.title}</span>
          </h2>
          <p className="mt-1 text-xs text-slate-600">{t.migration.subtitle}</p>
        </div>
      </div>

      {/* Template Cards */}
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        {cards.map((card) => {
          const active = selectedType === card.key;
          return (
            <div
              key={card.key}
              className={`rounded-md border p-3.5 transition-colors ${
                active ? "border-teal-700 bg-teal-50/40" : "border-slate-200 bg-white"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedType(card.key);
                    setResult(null);
                    setErrorMsg(null);
                    setStatusMsg(null);
                  }}
                  className="text-start"
                >
                  <div className="text-xs font-semibold text-slate-900">{card.title}</div>
                  <p className="mt-0.5 text-[11px] text-slate-600">{card.description}</p>
                  {card.requiresNote && (
                    <div className="mt-1 text-[10px] font-medium text-amber-800">
                      {card.requiresNote}
                    </div>
                  )}
                </button>
              </div>
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownloadTemplate(card.key, "xlsx")}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3 w-3 text-teal-700" />
                  <span>{t.migration.excelBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadTemplate(card.key, "csv")}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3 w-3 text-teal-700" />
                  <span>{t.migration.csvBtn}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Upload & Run */}
      <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-[240px] flex-1">
            <label className="block text-xs font-semibold text-slate-800">
              {t.migration.uploadLabel} {activeCard.title}
            </label>
            <input
              type="file"
              accept=".xlsx,.csv"
              onChange={(e) => {
                setSelectedFile(e.target.files?.[0] ?? null);
                setResult(null);
                setErrorMsg(null);
                setStatusMsg(null);
              }}
              className="mt-1.5 block w-full text-xs text-slate-700 file:me-3 file:rounded file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-100"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy || !selectedFile}
              onClick={() => void handleRun("preview")}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <span>{busy ? t.migration.checkingBtn : t.migration.validatePreviewBtn}</span>
            </button>
            <button
              type="button"
              disabled={busy || !selectedFile}
              onClick={() => void handleRun("import")}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{busy ? t.migration.importingBtn : t.migration.commitImportBtn}</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-3 flex items-center gap-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {statusMsg && (
          <div className="mt-3 flex items-center gap-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {result && (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
              <span>
                {t.migration.rowsLabel} <strong className="font-mono">{result.totalRows}</strong> ·{" "}
                {t.migration.validLabel}{" "}
                <strong className="font-mono text-emerald-700">{result.validCount}</strong> ·{" "}
                {t.migration.errorsLabel}{" "}
                <strong className="font-mono text-red-700">{result.errorCount}</strong>
                {result.mode === "import" && result.importedCount > 0 && (
                  <>
                    {" "}
                    · {t.migration.importedLabel}{" "}
                    <strong className="font-mono text-teal-800">{result.importedCount}</strong>
                  </>
                )}
              </span>
              {result.errorCsv && (
                <button
                  type="button"
                  onClick={() => handleDownloadErrorCsv(result.errorCsv)}
                  className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                >
                  <Download className="h-3 w-3" />
                  <span>{t.migration.downloadErrorCsv}</span>
                </button>
              )}
            </div>

            {result.errors.length > 0 && (
              <div className="max-h-48 overflow-y-auto rounded border border-red-200 bg-white">
                <table className="w-full text-start text-[11px]">
                  <thead className="bg-red-50 text-red-900">
                    <tr>
                      <th className="px-2.5 py-1.5 text-start">{t.migration.colRow}</th>
                      <th className="px-2.5 py-1.5 text-start">{t.migration.colField}</th>
                      <th className="px-2.5 py-1.5 text-start">{t.migration.colError}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-red-100">
                    {result.errors.slice(0, 100).map((err, i) => (
                      <tr key={`${err.row}-${err.field}-${i}`}>
                        <td className="px-2.5 py-1 font-mono">{err.row}</td>
                        <td className="px-2.5 py-1 font-mono text-slate-600">{err.field}</td>
                        <td className="px-2.5 py-1 text-red-800">{err.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
