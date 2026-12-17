"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Barcode,
  Download,
  Edit3,
  FileSpreadsheet,
  History,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Upload,
  X,
} from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import { BarcodeLabelModal } from "@/components/BarcodeLabelModal";
import type { PriceHistoryRecord, SupplierRecord } from "@/db/schema";
import type { EnrichedProduct } from "@/db/store";
import { calculateLooseUnitPrice, formatPKR } from "@/lib/currency";
import { isDosageFormLooseLocked } from "@/lib/inventory";

type PriceHistoryItem = PriceHistoryRecord & {
  productBrandName: string;
  changedByName: string;
};

interface ImportValidationResponse {
  mode: "preview" | "import";
  totalRows: number;
  validCount: number;
  errorCount: number;
  importedCount?: number;
  errors: Array<{ row: number; field: string; message: string }>;
  errorCsv: string;
  previewRows?: Array<{
    rowNumber: number;
    brandName: string;
    genericFormula: string;
    strength: string;
    mrp: number;
    qtySmallestUnit: number;
  }>;
}

const DOSAGE_FORMS = [
  "Tablet",
  "Capsule",
  "Syrup",
  "Suspension",
  "Inhaler",
  "Injection",
  "Drops",
  "Cream",
  "Sachet",
];

export function ProductsView() {
  const { user, settings, can, apiFetch, t, language } = useAppSession();
  const [products, setProducts] = useState<EnrichedProduct[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [rackFilter, setRackFilter] = useState("all");
  const [controlledOnly, setControlledOnly] = useState(false);
  const [rxOnly, setRxOnly] = useState(false);
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Modals
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<EnrichedProduct | null>(null);
  const [substitutesFor, setSubstitutesFor] = useState<EnrichedProduct | null>(null);
  const [historyFor, setHistoryFor] = useState<EnrichedProduct | null>(null);
  const [labelProduct, setLabelProduct] = useState<EnrichedProduct | null>(null);
  const [priceHistoryRows, setPriceHistoryRows] = useState<PriceHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Bulk import modal
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importReport, setImportReport] = useState<ImportValidationResponse | null>(null);
  const [importing, setImporting] = useState(false);

  // Form fields
  const [brandName, setBrandName] = useState("");
  const [genericFormula, setGenericFormula] = useState("");
  const [strength, setStrength] = useState("");
  const [dosageForm, setDosageForm] = useState("Tablet");
  const [manufacturer, setManufacturer] = useState("");
  const [category, setCategory] = useState("Analgesic & Antipyretic");
  const [baseUnit, setBaseUnit] = useState("tablet");
  const [stripSize, setStripSize] = useState(10);
  const [boxSize, setBoxSize] = useState(100);
  const [mrp, setMrp] = useState(300);
  const [boxPrice, setBoxPrice] = useState(300);
  const [stripPrice, setStripPrice] = useState(30);
  const [looseAllowed, setLooseAllowed] = useState(true);
  const [isControlled, setIsControlled] = useState(false);
  const [drapSchedule, setDrapSchedule] = useState("DRAP Controlled");
  const [rxRequired, setRxRequired] = useState(false);
  const [reorderLevel, setReorderLevel] = useState(20);
  const [reorderQty, setReorderQty] = useState(100);
  const [rackLocation, setRackLocation] = useState("");
  const [searchAliases, setSearchAliases] = useState("");
  const [barcodesText, setBarcodesText] = useState("");
  const [openingBatchNo, setOpeningBatchNo] = useState("");
  const [openingExpiryDate, setOpeningExpiryDate] = useState("");
  const [openingQty, setOpeningQty] = useState(0);
  const [openingPurchaseRate, setOpeningPurchaseRate] = useState(0);
  const [openingSupplierId, setOpeningSupplierId] = useState("");
  const [savingProduct, setSavingProduct] = useState(false);

  const canManage = can("inventory.manage_products");
  const isOwner = user?.role === "owner";

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (categoryFilter !== "all") params.set("category", categoryFilter);
      if (controlledOnly) params.set("controlledOnly", "true");
      if (rxOnly) params.set("rxOnly", "true");
      if (lowStockOnly) params.set("lowStockOnly", "true");

      const res = await apiFetch(`/api/products?${params.toString()}`);
      if (!res.ok) {
        setError("Failed to load products.");
        setLoading(false);
        return;
      }
      const data = await res.json();
      setProducts(data.products || []);
      setCategories(data.categories || []);
      setSuppliers(data.suppliers || []);
    } catch {
      setError("Network error while loading products.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, search, categoryFilter, controlledOnly, rxOnly, lowStockOnly]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const looseLockedByForm = useMemo(() => isDosageFormLooseLocked(dosageForm), [dosageForm]);

  const previewLoosePrice = useMemo(() => {
    if (looseLockedByForm || !looseAllowed) return 0;
    return calculateLooseUnitPrice(mrp, boxSize, settings?.loosePriceRounding || "nearest_1");
  }, [looseLockedByForm, looseAllowed, mrp, boxSize, settings?.loosePriceRounding]);

  const priceValidationError = useMemo(() => {
    if (mrp <= 0 || boxPrice <= 0 || stripPrice <= 0) {
      return "MRP, box price, and strip price must be positive.";
    }
    if (boxPrice > mrp + 0.001) {
      return "Rule 6: Box selling price cannot exceed MRP.";
    }
    const stripsPerBox = Math.max(1, boxSize / Math.max(1, stripSize));
    const maxStrip = mrp / stripsPerBox;
    if (stripPrice > maxStrip + 0.05) {
      return `Rule 6: Strip price cannot exceed MRP per strip (${formatPKR(maxStrip)}).`;
    }
    return null;
  }, [mrp, boxPrice, stripPrice, boxSize, stripSize]);

  function openCreateModal() {
    setEditingProduct(null);
    setBrandName("");
    setGenericFormula("");
    setStrength("");
    setDosageForm("Tablet");
    setManufacturer("");
    setCategory("Analgesic & Antipyretic");
    setBaseUnit("tablet");
    setStripSize(10);
    setBoxSize(100);
    setMrp(300);
    setBoxPrice(300);
    setStripPrice(30);
    setLooseAllowed(true);
    setIsControlled(false);
    setDrapSchedule("DRAP Controlled");
    setRxRequired(false);
    setReorderLevel(20);
    setReorderQty(100);
    setRackLocation("");
    setSearchAliases("");
    setBarcodesText("");
    setOpeningBatchNo("");
    setOpeningExpiryDate("");
    setOpeningQty(0);
    setOpeningPurchaseRate(0);
    setOpeningSupplierId(suppliers[0]?.id || "");
    setError(null);
    setEditorOpen(true);
  }

  function openEditModal(product: EnrichedProduct) {
    setEditingProduct(product);
    setBrandName(product.brandName);
    setGenericFormula(product.genericFormula);
    setStrength(product.strength);
    setDosageForm(product.dosageForm);
    setManufacturer(product.manufacturer);
    setCategory(product.category);
    setBaseUnit(product.baseUnit);
    setStripSize(product.stripSize);
    setBoxSize(product.boxSize);
    setMrp(product.mrp);
    setBoxPrice(product.boxPrice);
    setStripPrice(product.stripPrice);
    setLooseAllowed(product.looseAllowed);
    setIsControlled(product.isControlled);
    setDrapSchedule(product.drapSchedule || "DRAP Controlled");
    setRxRequired(product.rxRequired);
    setReorderLevel(product.reorderLevel);
    setReorderQty(product.reorderQty);
    setRackLocation(product.rackLocation || "");
    setSearchAliases(product.searchAliases || "");
    setBarcodesText(product.barcodes.join(", "));
    setError(null);
    setEditorOpen(true);
  }

  async function openPriceHistory(product: EnrichedProduct) {
    setHistoryFor(product);
    setLoadingHistory(true);
    try {
      const res = await apiFetch(
        `/api/batches?productId=${encodeURIComponent(product.id)}&includePriceHistory=1`
      );
      if (res.ok) {
        const data = await res.json();
        setPriceHistoryRows(data.priceHistory || []);
      }
    } finally {
      setLoadingHistory(false);
    }
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (priceValidationError) {
      setError(priceValidationError);
      return;
    }
    setSavingProduct(true);
    setError(null);
    setNotice(null);

    const barcodes = barcodesText
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const payload: Record<string, unknown> = {
        brandName,
        genericFormula,
        strength,
        dosageForm,
        manufacturer,
        category,
        baseUnit,
        stripSize: Number(stripSize),
        boxSize: Number(boxSize),
        looseAllowed: looseLockedByForm ? false : looseAllowed,
        isControlled,
        drapSchedule: isControlled ? drapSchedule : null,
        rxRequired: isControlled || rxRequired,
        reorderLevel: Number(reorderLevel),
        reorderQty: Number(reorderQty),
        rackLocation: rackLocation || null,
        searchAliases: searchAliases || null,
        barcodes,
      };

      if (!editingProduct || isOwner) {
        payload.mrp = Number(mrp);
        payload.boxPrice = Number(boxPrice);
        payload.stripPrice = Number(stripPrice);
      }

      if (!editingProduct && openingBatchNo.trim() && openingQty > 0) {
        payload.openingBatchNo = openingBatchNo.trim();
        payload.openingExpiryDate = openingExpiryDate;
        payload.openingQty = Number(openingQty);
        payload.openingPurchaseRate = Number(openingPurchaseRate);
        payload.openingSupplierId = openingSupplierId || null;
      }

      if (editingProduct) {
        payload.id = editingProduct.id;
      }

      const res = await apiFetch("/api/products", {
        method: editingProduct ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save product.");
        setSavingProduct(false);
        return;
      }

      setEditorOpen(false);
      setNotice(
        editingProduct
          ? `Updated ${data.product.brandName}.`
          : `Added ${data.product.brandName} to Product Master.`
      );
      await loadProducts();
    } catch {
      setError("Network error while saving product.");
    } finally {
      setSavingProduct(false);
    }
  }

  async function downloadTemplate(format: "xlsx" | "csv") {
    const res = await apiFetch(`/api/products/import?format=${format}`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pharmacy-products-template.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function runBulkImport(mode: "preview" | "import") {
    if (!importFile) return;
    setImporting(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", importFile);
      fd.append("mode", mode);

      const res = await apiFetch("/api/products/import", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Import failed.");
        setImporting(false);
        return;
      }
      setImportReport(data);
      if (mode === "import" && data.importedCount > 0) {
        setNotice(`Imported ${data.importedCount} products successfully.`);
        await loadProducts();
      }
    } catch {
      setError("Network error during spreadsheet import.");
    } finally {
      setImporting(false);
    }
  }

  function downloadErrorCsvReport(csvText: string) {
    const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "product-import-errors.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const availableRacks = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.rackLocation && p.rackLocation.trim()) set.add(p.rackLocation.trim());
    }
    return Array.from(set).sort();
  }, [products]);

  const visibleProducts = useMemo(() => {
    if (rackFilter === "all") return products;
    return products.filter((p) => (p.rackLocation || "").trim() === rackFilter);
  }, [products, rackFilter]);

  return (
    <div className="space-y-6">
      <div className={labelProduct ? "no-print space-y-6" : "space-y-6"}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.products.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{t.products.subtitle}</p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setImportFile(null);
                setImportReport(null);
                setImportOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-4 w-4 text-teal-700" />
              <span>{t.products.bulkImport}</span>
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>{t.products.addProduct}</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {/* Search & Filters */}
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="grid grid-cols-1 gap-3 border-b border-slate-200 pb-4 lg:grid-cols-12">
          <div className="relative lg:col-span-4">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.products.searchPlaceholder}
              className="w-full rounded-md border border-slate-300 bg-white py-2 ps-9 pe-3 text-sm focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
            >
              <option value="all">{t.products.allCategories}</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={rackFilter}
              onChange={(e) => setRackFilter(e.target.value)}
              aria-label="Filter by Rack"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs focus:border-teal-700 focus:outline-none"
            >
              <option value="all">{t.products.rackFilterAll}</option>
              {availableRacks.map((rk) => (
                <option key={rk} value={rk}>
                  Rack {rk}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:col-span-4 lg:justify-end">
            <button
              type="button"
              onClick={() => setControlledOnly((v) => !v)}
              className={`rounded-md border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                controlledOnly
                  ? "border-red-300 bg-red-50 text-red-800"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {t.products.controlledFilter}
            </button>
            <button
              type="button"
              onClick={() => setRxOnly((v) => !v)}
              className={`rounded-md border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                rxOnly
                  ? "border-amber-300 bg-amber-50 text-amber-800"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {t.products.rxFilter}
            </button>
            <button
              type="button"
              onClick={() => setLowStockOnly((v) => !v)}
              className={`rounded-md border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                lowStockOnly
                  ? "border-teal-700 bg-teal-50 text-teal-800"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {t.products.lowStockFilter}
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-start text-xs">
            <thead>
              <tr className="border-b border-slate-200 font-semibold text-slate-500">
                <th className="py-2.5 pe-3 text-start">{t.products.brandCol}</th>
                <th className="py-2.5 px-3 text-start">{t.products.categoryCol}</th>
                <th className="py-2.5 px-3 text-start">{t.products.unitsCol}</th>
                <th className="py-2.5 px-3 text-end">{t.products.pricingCol}</th>
                <th className="py-2.5 px-3 text-end">{t.products.stockCol}</th>
                <th className="py-2.5 px-3 text-start">{t.products.flagsCol}</th>
                <th className="py-2.5 ps-3 text-end">{t.products.actionsCol}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Loading products...
                  </td>
                </tr>
              ) : visibleProducts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    {t.products.noProducts}
                  </td>
                </tr>
              ) : (
                visibleProducts.map((p) => (
                  <tr key={p.id} className="align-top hover:bg-slate-50">
                    <td className="py-3 pe-3">
                      <div className="font-semibold text-sm text-slate-900">{p.brandName}</div>
                      <div className="mt-0.5 text-slate-600">
                        {p.genericFormula} · {p.strength} · {p.dosageForm}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {p.manufacturer}
                        {p.barcodes[0] ? ` · ${p.barcodes[0]}` : ""}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-800">{p.category}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-teal-800 font-medium">
                        {p.rackLocation ? `Rack ${p.rackLocation}` : "No rack assigned"}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-700 tabular-nums">
                      <div>1 Box = {p.boxSize} {p.baseUnit}s</div>
                      <div className="text-slate-500">
                        1 Strip = {p.stripSize} · {p.looseAllowed ? "Loose OK" : "Full Pack Only"}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-end font-mono text-[11px] tabular-nums">
                      <div className="font-semibold text-slate-900">
                        MRP {formatPKR(p.mrp, { locale: language })}
                      </div>
                      <div className="text-slate-600">
                        Box {formatPKR(p.boxPrice)} · Strip {formatPKR(p.stripPrice)}
                      </div>
                      {p.looseAllowed && (
                        <div className="text-teal-800">
                          Unit {formatPKR(p.looseUnitPrice)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-end font-mono tabular-nums">
                      <div
                        className={`text-sm font-semibold ${
                          p.isLowStock ? "text-amber-700" : "text-slate-900"
                        }`}
                      >
                        {p.sellableStock} {p.baseUnit}s
                      </div>
                      <div className="text-[11px] text-slate-500">{p.packBreakdown}</div>
                      {p.isLowStock && (
                        <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                          <AlertTriangle className="h-3 w-3" />
                          <span>Reorder ≤ {p.reorderLevel}</span>
                        </div>
                      )}
                      {p.expiredStock > 0 && (
                        <div className="mt-0.5 text-[11px] font-semibold text-red-700">
                          +{p.expiredStock} expired (blocked)
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <div className="space-y-1 text-[11px]">
                        {p.isControlled && (
                          <div className="inline-flex items-center gap-1 font-semibold text-red-700">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            <span>{p.drapSchedule || "Controlled"}</span>
                          </div>
                        )}
                        {p.rxRequired && !p.isControlled && (
                          <div className="font-medium text-amber-700">Rx Required</div>
                        )}
                        {!p.rxRequired && !p.isControlled && (
                          <div className="text-slate-500">OTC / Standard</div>
                        )}
                      </div>
                    </td>
                    <td className="py-3 ps-3 text-end whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setLabelProduct(p)}
                          title={t.products.printLabelsBtn}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-700 hover:text-teal-800"
                        >
                          <Barcode className="h-3 w-3" />
                          <span>{t.products.printLabelsBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubstitutesFor(p)}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          {t.products.substitutesBtn} ({p.substitutes.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => void openPriceHistory(p)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <History className="h-3 w-3" />
                          <span>{t.products.priceHistoryBtn}</span>
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-700 hover:text-teal-800"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>{t.products.editBtn}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="my-8 w-full max-w-3xl rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <h2 className="text-base font-semibold text-slate-900">
                {editingProduct ? `${t.products.editBtn}: ${editingProduct.brandName}` : t.products.addProduct}
              </h2>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editingProduct && !isOwner && (
              <div className="mt-4 flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                <Lock className="h-4 w-4 shrink-0" />
                <span>{t.products.ownerOnlyPriceLock}</span>
              </div>
            )}

            <form onSubmit={handleSaveProduct} className="mt-4 space-y-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Brand Name</label>
                  <input
                    type="text"
                    required
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Generic / Formula</label>
                  <input
                    type="text"
                    required
                    value={genericFormula}
                    onChange={(e) => setGenericFormula(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Strength</label>
                  <input
                    type="text"
                    required
                    value={strength}
                    onChange={(e) => setStrength(e.target.value)}
                    placeholder="500mg"
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Dosage Form</label>
                  <select
                    value={dosageForm}
                    onChange={(e) => setDosageForm(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {DOSAGE_FORMS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Manufacturer</label>
                  <input
                    type="text"
                    required
                    value={manufacturer}
                    onChange={(e) => setManufacturer(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Category</label>
                  <input
                    type="text"
                    required
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Unit Conversions & MRP Pricing */}
              <div className="border-t border-slate-200 pt-4">
                <div className="text-xs font-semibold text-slate-700">
                  Pack Conversion & MRP Pricing (PKR)
                </div>
                <div className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-6">
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Base Unit</label>
                    <input
                      type="text"
                      value={baseUnit}
                      onChange={(e) => setBaseUnit(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Tabs / Strip</label>
                    <input
                      type="number"
                      min={1}
                      value={stripSize}
                      onChange={(e) => setStripSize(Number(e.target.value))}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Units / Box</label>
                    <input
                      type="number"
                      min={1}
                      value={boxSize}
                      onChange={(e) => setBoxSize(Number(e.target.value))}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">MRP (Box)</label>
                    <input
                      type="number"
                      step={0.01}
                      min={1}
                      disabled={Boolean(editingProduct && !isOwner)}
                      value={mrp}
                      onChange={(e) => setMrp(Number(e.target.value))}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs tabular-nums disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Box Price</label>
                    <input
                      type="number"
                      step={0.01}
                      min={1}
                      disabled={Boolean(editingProduct && !isOwner)}
                      value={boxPrice}
                      onChange={(e) => setBoxPrice(Number(e.target.value))}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs tabular-nums disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Strip Price</label>
                    <input
                      type="number"
                      step={0.01}
                      min={1}
                      disabled={Boolean(editingProduct && !isOwner)}
                      value={stripPrice}
                      onChange={(e) => setStripPrice(Number(e.target.value))}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs tabular-nums disabled:bg-slate-100"
                    />
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                  <span className="font-mono text-slate-700 tabular-nums">
                    Derived Loose Unit Price:{" "}
                    <strong>
                      {looseLockedByForm || !looseAllowed
                        ? "Disabled (Full pack only)"
                        : formatPKR(previewLoosePrice)}
                    </strong>
                  </span>
                  {priceValidationError && (
                    <span className="font-semibold text-red-700">{priceValidationError}</span>
                  )}
                </div>
              </div>

              {/* Compliance, Barcodes & Aliases */}
              <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Barcodes (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={barcodesText}
                    onChange={(e) => setBarcodesText(e.target.value)}
                    placeholder="8964000105001, 8964000105002"
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Urdu / Roman Search Aliases
                  </label>
                  <input
                    type="text"
                    value={searchAliases}
                    onChange={(e) => setSearchAliases(e.target.value)}
                    placeholder="bukhar, dard, بخار"
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Reorder Level</label>
                    <input
                      type="number"
                      min={0}
                      value={reorderLevel}
                      onChange={(e) => setReorderLevel(Number(e.target.value))}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Reorder Qty</label>
                    <input
                      type="number"
                      min={1}
                      value={reorderQty}
                      onChange={(e) => setReorderQty(Number(e.target.value))}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Rack Location</label>
                    <input
                      type="text"
                      value={rackLocation}
                      onChange={(e) => setRackLocation(e.target.value)}
                      placeholder={t.products.rackPlaceholder}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-5 text-xs">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      disabled={looseLockedByForm}
                      checked={looseLockedByForm ? false : looseAllowed}
                      onChange={(e) => setLooseAllowed(e.target.checked)}
                      className="accent-teal-700"
                    />
                    <span>Loose Selling Allowed</span>
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={rxRequired || isControlled}
                      disabled={isControlled}
                      onChange={(e) => setRxRequired(e.target.checked)}
                      className="accent-teal-700"
                    />
                    <span>Rx Required</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-semibold text-red-700">
                    <input
                      type="checkbox"
                      checked={isControlled}
                      onChange={(e) => setIsControlled(e.target.checked)}
                      className="accent-red-700"
                    />
                    <span>Controlled Drug (DRAP)</span>
                  </label>
                </div>
              </div>

              {isControlled && (
                <div>
                  <label className="block text-xs font-medium text-slate-700">DRAP Schedule</label>
                  <input
                    type="text"
                    value={drapSchedule}
                    onChange={(e) => setDrapSchedule(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              )}

              {!editingProduct && (
                <div className="border-t border-slate-200 pt-4">
                  <div className="text-xs font-semibold text-slate-700">
                    Optional Opening Stock Batch
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-5">
                    <input
                      type="text"
                      placeholder="Batch No."
                      value={openingBatchNo}
                      onChange={(e) => setOpeningBatchNo(e.target.value)}
                      className="rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs"
                    />
                    <input
                      type="date"
                      value={openingExpiryDate}
                      onChange={(e) => setOpeningExpiryDate(e.target.value)}
                      className="rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder="Units Qty"
                      value={openingQty || ""}
                      onChange={(e) => setOpeningQty(Number(e.target.value))}
                      className="rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      min={0}
                      step={0.01}
                      placeholder="Unit Cost PKR"
                      value={openingPurchaseRate || ""}
                      onChange={(e) => setOpeningPurchaseRate(Number(e.target.value))}
                      className="rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs tabular-nums"
                    />
                    <select
                      value={openingSupplierId}
                      onChange={(e) => setOpeningSupplierId(e.target.value)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs"
                    >
                      <option value="">Select Supplier</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {t.users.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingProduct || Boolean(priceValidationError)}
                  className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {savingProduct ? "Saving..." : "Save Product"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Substitutes Modal */}
      {substitutesFor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {t.products.substitutesTitle}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  {substitutesFor.brandName} · {substitutesFor.genericFormula}{" "}
                  {substitutesFor.strength}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubstitutesFor(null)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4">
              {substitutesFor.substitutes.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  {t.products.noSubstitutes}
                </p>
              ) : (
                <table className="w-full border-collapse text-start text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 font-semibold text-slate-500">
                      <th className="py-2 pe-3 text-start">Brand & Manufacturer</th>
                      <th className="py-2 px-3 text-end">Box Price</th>
                      <th className="py-2 px-3 text-end">Strip Price</th>
                      <th className="py-2 ps-3 text-end">Sellable Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {substitutesFor.substitutes.map((sub) => (
                      <tr key={sub.id}>
                        <td className="py-2.5 pe-3">
                          <div className="font-semibold text-slate-900">{sub.brandName}</div>
                          <div className="text-slate-500">{sub.manufacturer}</div>
                        </td>
                        <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                          {formatPKR(sub.boxPrice)}
                        </td>
                        <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                          {formatPKR(sub.stripPrice)}
                        </td>
                        <td className="py-2.5 ps-3 text-end font-mono font-semibold text-teal-800 tabular-nums">
                          {sub.sellableStock} units
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Price History Modal */}
      {historyFor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {t.products.priceHistoryTitle}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">{historyFor.brandName}</p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryFor(null)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4">
              {loadingHistory ? (
                <p className="py-6 text-center text-xs text-slate-500">Loading...</p>
              ) : priceHistoryRows.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  {t.products.noPriceHistory}
                </p>
              ) : (
                <table className="w-full border-collapse text-start text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 font-semibold text-slate-500">
                      <th className="py-2 pe-3 text-start">Date</th>
                      <th className="py-2 px-3 text-end">Old → New MRP</th>
                      <th className="py-2 px-3 text-end">Old → New Selling</th>
                      <th className="py-2 ps-3 text-start">Changed By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {priceHistoryRows.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2.5 pe-3 font-mono text-[11px] text-slate-600 tabular-nums">
                          {new Date(row.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                          {formatPKR(row.oldMrp)} → <strong>{formatPKR(row.newMrp)}</strong>
                        </td>
                        <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                          {formatPKR(row.oldSellingPrice)} →{" "}
                          <strong>{formatPKR(row.newSellingPrice)}</strong>
                        </td>
                        <td className="py-2.5 ps-3 text-slate-800">{row.changedByName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bulk Import Modal */}
      {importOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="my-8 w-full max-w-3xl rounded-lg border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <h2 className="text-base font-semibold text-slate-900">{t.products.importTitle}</h2>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void downloadTemplate("xlsx")}
                className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5 text-teal-700" />
                <span>{t.products.downloadXlsx}</span>
              </button>
              <button
                type="button"
                onClick={() => void downloadTemplate("csv")}
                className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5 text-teal-700" />
                <span>{t.products.downloadCsv}</span>
              </button>
            </div>

            <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-4">
              <label className="block text-xs font-medium text-slate-700">
                {t.products.uploadLabel}
              </label>
              <input
                type="file"
                accept=".xlsx,.csv"
                onChange={(e) => {
                  setImportFile(e.target.files?.[0] || null);
                  setImportReport(null);
                }}
                className="mt-2 block w-full text-xs text-slate-700"
              />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!importFile || importing}
                  onClick={() => void runBulkImport("preview")}
                  className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{t.products.validateFile}</span>
                </button>
                <button
                  type="button"
                  disabled={!importFile || importing || (importReport !== null && importReport.validCount === 0)}
                  onClick={() => void runBulkImport("import")}
                  className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{t.products.confirmImport}</span>
                </button>
              </div>
            </div>

            {importReport && (
              <div className="space-y-3 border-t border-slate-200 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                  <span>
                    Total: <strong>{importReport.totalRows}</strong> · Valid:{" "}
                    <strong className="text-emerald-700">{importReport.validCount}</strong> · Errors:{" "}
                    <strong className="text-red-700">{importReport.errorCount}</strong>
                    {importReport.importedCount !== undefined && (
                      <>
                        {" "}
                        · Imported:{" "}
                        <strong className="text-teal-800">{importReport.importedCount}</strong>
                      </>
                    )}
                  </span>
                  {importReport.errorCsv && (
                    <button
                      type="button"
                      onClick={() => downloadErrorCsvReport(importReport.errorCsv)}
                      className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      <Download className="h-3 w-3" />
                      <span>{t.products.downloadErrorCsv}</span>
                    </button>
                  )}
                </div>

                {importReport.errors.length > 0 && (
                  <div className="max-h-48 overflow-y-auto rounded-md border border-red-200 bg-red-50/50 p-3 text-xs">
                    {importReport.errors.map((err, i) => (
                      <div key={i} className="py-1 text-red-800">
                        <span className="font-mono font-semibold">Row {err.row}</span> ({err.field}):{" "}
                        {err.message}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      </div>

      <BarcodeLabelModal
        product={labelProduct}
        shopName={settings?.shopName || "MedCore Pharmacy"}
        onClose={() => setLabelProduct(null)}
        onBarcodePersisted={() => void loadProducts()}
      />
    </div>
  );
}
