"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import { Printer, X } from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import type { EnrichedProduct } from "@/db/store";
import { formatPKR } from "@/lib/currency";
import { formatMedicineLabel } from "@/lib/utils";

interface BarcodeLabelModalProps {
  product: EnrichedProduct | null;
  shopName: string;
  onClose: () => void;
  onBarcodePersisted?: () => void;
}

function BarcodeSvg({ value }: { value: string }) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const el = svgRef.current;
    if (!el || !value) return;
    try {
      JsBarcode(el, value, {
        format: "CODE128",
        width: 1.4,
        height: 34,
        displayValue: true,
        fontSize: 10,
        margin: 2,
        background: "#ffffff",
        lineColor: "#0f172a",
      });
    } catch {
      try {
        JsBarcode(el, value.replace(/[^\x20-\x7E]/g, "") || "000000", {
          format: "CODE128",
          width: 1.4,
          height: 34,
          displayValue: true,
          fontSize: 10,
          margin: 2,
        });
      } catch {
        // ignore
      }
    }
  }, [value]);

  return <svg ref={svgRef} className="mx-auto max-w-full" />;
}

export function BarcodeLabelModal({
  product,
  shopName,
  onClose,
  onBarcodePersisted,
}: BarcodeLabelModalProps) {
  const { apiFetch } = useAppSession();
  const [persistedBarcodes, setPersistedBarcodes] = useState<string[]>([]);
  const [generatedNotice, setGeneratedNotice] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const availableBarcodes = useMemo(() => {
    if (!product) return [];
    if (persistedBarcodes.length > 0) return persistedBarcodes;
    if (product.barcodes.length > 0) return product.barcodes;
    return [product.id.toUpperCase().replace(/[^A-Z0-9-]/g, "")];
  }, [product, persistedBarcodes]);

  const [selectedBarcode, setSelectedBarcode] = useState("");
  const [labelCount, setLabelCount] = useState(8);
  const [priceMode, setPriceMode] = useState<"strip" | "box" | "loose">("strip");
  const [showShopName, setShowShopName] = useState(true);
  const [showRack, setShowRack] = useState(true);

  useEffect(() => {
    if (!product) {
      setPersistedBarcodes([]);
      setGeneratedNotice(null);
      setSyncError(null);
      return;
    }

    let cancelled = false;
    setPersistedBarcodes(product.barcodes);
    setSelectedBarcode(
      product.barcodes[0] || product.id.toUpperCase().replace(/[^A-Z0-9-]/g, "")
    );
    setLabelCount(8);
    setPriceMode(product.stripSize > 1 ? "strip" : "box");
    setGeneratedNotice(null);
    setSyncError(null);

    void (async () => {
      try {
        const res = await apiFetch("/api/products/barcode-label", {
          method: "POST",
          body: JSON.stringify({ productId: product.id }),
        });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setSyncError(data.error || "Could not sync barcode payload.");
          return;
        }
        if (Array.isArray(data.barcodes) && data.barcodes.length > 0) {
          setPersistedBarcodes(data.barcodes);
          setSelectedBarcode(data.barcode || data.barcodes[0]);
        }
        if (data.generatedNew && data.barcode) {
          setGeneratedNotice(
            `Generated & saved internal store barcode (${data.barcode}) so printed labels scan immediately in POS.`
          );
          onBarcodePersisted?.();
        }
      } catch {
        // Keep local preview working on transient network error
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [product, apiFetch, onBarcodePersisted]);

  if (!product) return null;

  const activePrice =
    priceMode === "box"
      ? product.boxPrice
      : priceMode === "loose" && product.looseAllowed
      ? product.looseUnitPrice
      : product.stripPrice;

  const priceUnitLabel =
    priceMode === "box"
      ? "Box"
      : priceMode === "loose" && product.looseAllowed
      ? product.baseUnit
      : "Strip";

  const clampedCount = Math.min(Math.max(1, Math.floor(labelCount || 1)), 60);
  const labels = Array.from({ length: clampedCount }, (_, idx) => idx);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto print:static print:inset-auto print:block print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
    >
      <div className="my-6 w-full max-w-4xl rounded-lg border border-slate-200 bg-white p-6 print:my-0 print:max-w-none print:border-0 print:p-0">
        {/* Controls (hidden on print) */}
        <div className="no-print space-y-4 border-b border-slate-200 pb-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Print Barcode Sticker Labels —{" "}
                {formatMedicineLabel(product.brandName, product.strength)}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Code-128 scannable pharmacy shelf &amp; pack labels
                {product.rackLocation ? ` · Rack ${product.rackLocation}` : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close barcode label modal"
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {generatedNotice && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              {generatedNotice}
            </div>
          )}

          {syncError && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
              {syncError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">Barcode Value</label>
              <select
                value={selectedBarcode}
                onChange={(e) => setSelectedBarcode(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs focus:border-teal-700 focus:outline-none"
              >
                {availableBarcodes.map((bc) => (
                  <option key={bc} value={bc}>
                    {bc}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Label Price Unit
              </label>
              <select
                value={priceMode}
                onChange={(e) => setPriceMode(e.target.value as "strip" | "box" | "loose")}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs focus:border-teal-700 focus:outline-none"
              >
                <option value="strip">Strip ({formatPKR(product.stripPrice)})</option>
                <option value="box">Box ({formatPKR(product.boxPrice)})</option>
                {product.looseAllowed && (
                  <option value="loose">
                    Loose {product.baseUnit} ({formatPKR(product.looseUnitPrice)})
                  </option>
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Sticker Count (1–60)
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={labelCount}
                onChange={(e) => setLabelCount(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div className="flex flex-col justify-end gap-1.5 text-xs">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={showShopName}
                  onChange={(e) => setShowShopName(e.target.checked)}
                  className="accent-teal-700"
                />
                <span>Print Pharmacy Name</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={showRack}
                  onChange={(e) => setShowRack(e.target.checked)}
                  className="accent-teal-700"
                />
                <span>Print Rack Code</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print {clampedCount} Labels</span>
            </button>
          </div>
        </div>

        {/* Printable Sticker Grid */}
        <div className="mt-4 max-h-[60vh] overflow-y-auto print:mt-0 print:max-h-none print:overflow-visible">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 print:grid-cols-3 print:gap-2">
            {labels.map((idx) => (
              <div
                key={idx}
                className="flex flex-col items-center justify-between rounded border border-dashed border-slate-300 bg-white px-2.5 py-2 text-center print:border-slate-400"
              >
                {showShopName && (
                  <div className="w-full truncate text-[9px] font-bold uppercase tracking-wide text-slate-700">
                    {shopName}
                  </div>
                )}
                <div className="mt-0.5 w-full truncate text-[11px] font-bold text-slate-900">
                  {formatMedicineLabel(product.brandName, product.strength)}
                </div>
                <div className="my-0.5 w-full">
                  <BarcodeSvg value={selectedBarcode} />
                </div>
                <div className="flex w-full items-center justify-between font-mono text-[10px] font-semibold text-slate-900 tabular-nums">
                  <span>
                    {formatPKR(activePrice)}/{priceUnitLabel}
                  </span>
                  {showRack && product.rackLocation && (
                    <span className="text-[9px] text-slate-600">{product.rackLocation}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
