"use client";

import React, { useEffect, useState } from "react";
import { FileImage, MessageCircle, Printer, X } from "lucide-react";
import QRCode from "qrcode";
import { useAppSession } from "@/components/AppSessionProvider";
import { formatPKR } from "@/lib/currency";
import { isSafePrescriptionImageUrl } from "@/lib/p2-helpers";
import type { PaymentMethod } from "@/db/schema";

export interface SaleItemClient {
  id: string;
  saleId: string;
  productId: string;
  batchId: string;
  unitLevel: "box" | "strip" | "tablet";
  qtySold: number;
  qtySmallestUnit: number;
  unitPrice: number;
  itemDiscount: number;
  costSnapshot?: number;
  returnedSmallestQty: number;
  productBrandName: string;
  productGeneric: string;
  productStrength: string;
  baseUnit: string;
  stripSize: number;
  boxSize: number;
  isControlled: boolean;
  batchNo: string;
  expiryDate: string;
  isExpiredBatch: boolean;
  returnableSmallestQty: number;
}

export interface PaymentClient {
  id: string;
  saleId: string;
  method: PaymentMethod;
  amount: number;
  tenderedAmount: number;
  changeAmount: number;
}

export interface EnrichedSaleClient {
  id: string;
  billNo: string;
  shiftId: string;
  cashierId: string;
  cashierName: string;
  cashierLicenseNo: string | null;
  subtotal: number;
  itemDiscountTotal: number;
  billDiscountTotal: number;
  discountTotal: number;
  netTotal: number;
  status: "completed" | "voided";
  voidReason: string | null;
  voidedBy: string | null;
  voidedByName: string | null;
  voidApprovedBy: string | null;
  voidApprovedByName: string | null;
  patientName: string | null;
  patientCnicOrPhone: string | null;
  doctorName: string | null;
  prescriptionRef: string | null;
  prescriptionImageUrl?: string | null;
  customerId?: string | null;
  fbrInvoiceNo?: string | null;
  fbrQr?: string | null;
  gstAmount?: number;
  isCredit?: boolean;
  createdAt: string;
  items: SaleItemClient[];
  payments: PaymentClient[];
  hasControlledItem: boolean;
  totalReturnedAmount: number;
}

const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  cash: "Cash",
  card: "Card",
  jazzcash: "JazzCash",
  easypaisa: "Easypaisa",
  bank_raast: "Bank / Raast",
};

interface ThermalReceiptModalProps {
  sale: EnrichedSaleClient | null;
  onClose: () => void;
}

export function ThermalReceiptModal({ sale, onClose }: ThermalReceiptModalProps) {
  const { settings, apiFetch, language, t } = useAppSession();
  const [paperSize, setPaperSize] = useState<"58mm" | "80mm">(
    settings?.receiptSize === "58mm" ? "58mm" : "80mm"
  );
  const [printingDirect, setPrintingDirect] = useState(false);
  const [printStatus, setPrintStatus] = useState<string | null>(null);
  const [fbrQrDataUrl, setFbrQrDataUrl] = useState<string | null>(null);
  const [sendingWa, setSendingWa] = useState(false);
  const [waPreviewUrl, setWaPreviewUrl] = useState<string | null>(null);
  const [rxPreviewOpen, setRxPreviewOpen] = useState(false);

  useEffect(() => {
    if (settings?.receiptSize) {
      setPaperSize(settings.receiptSize);
    }
  }, [settings?.receiptSize]);

  useEffect(() => {
    let active = true;
    if (sale?.fbrQr && settings?.moduleFbrEnabled) {
      QRCode.toDataURL(sale.fbrQr, { width: 120, margin: 1 })
        .then((url) => {
          if (active) setFbrQrDataUrl(url);
        })
        .catch(() => {
          if (active) setFbrQrDataUrl(null);
        });
    } else {
      setFbrQrDataUrl(null);
    }
    return () => {
      active = false;
    };
  }, [sale?.fbrQr, settings?.moduleFbrEnabled]);

  const handlePrint = React.useCallback(async () => {
    if (!sale || !settings) return;
    setPrintStatus(null);
    const mode = settings.printerMode ?? "browser";
    if (mode === "browser") {
      window.print();
      return;
    }

    setPrintingDirect(true);
    try {
      const res = await apiFetch("/api/pos/print", {
        method: "POST",
        body: JSON.stringify({
          action: "print_receipt",
          saleId: sale.id,
          paperSize,
        }),
      });
      const data = await res.json();
      if (
        data.mode === "electron_ipc" &&
        data.escposBase64 &&
        typeof window !== "undefined" &&
        window.medcoreDesktop?.printEscPos
      ) {
        const ipcRes = await window.medcoreDesktop.printEscPos({
          mode:
            mode === "escpos_network" || mode === "escpos_windows_share"
              ? mode
              : undefined,
          host: settings.printerHost || null,
          port: settings.printerPort || 9100,
          base64: data.escposBase64,
        });
        if (ipcRes.ok) {
          setPrintStatus("Printed via desktop ESC/POS bridge.");
          return;
        }
        setPrintStatus(`Desktop printer unavailable (${ipcRes.error || "fallback"}).`);
        window.print();
        return;
      }
      if (data.ok && !data.fallbackToBrowser) {
        setPrintStatus("Sent to ESC/POS thermal printer.");
        return;
      }
      setPrintStatus(data.error || "Direct printer unavailable — opening browser print dialog.");
      window.print();
    } catch {
      setPrintStatus("Network error contacting print service — opening browser print dialog.");
      window.print();
    } finally {
      setPrintingDirect(false);
    }
  }, [apiFetch, paperSize, sale, settings]);

  useEffect(() => {
    if (!sale) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "F10") {
        e.preventDefault();
        void handlePrint();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sale, onClose, handlePrint]);

  if (!sale || !settings) return null;

  const totalTendered = sale.payments.reduce((sum, p) => sum + p.tenderedAmount, 0);
  const totalChange = sale.payments.reduce((sum, p) => sum + p.changeAmount, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 print:static print:block print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label={t.pos.receiptTitle}
    >
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-lg border border-slate-200 bg-white print:max-h-none print:max-w-none print:border-0">
        {/* Non-printing modal toolbar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-bold text-slate-900">{t.pos.receiptTitle}</h2>
            <p className="font-mono text-xs text-slate-500">{sale.billNo}</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-md border border-slate-300 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPaperSize("58mm")}
                className={`rounded px-2.5 py-1 font-mono font-medium transition-colors ${
                  paperSize === "58mm"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                58mm
              </button>
              <button
                type="button"
                onClick={() => setPaperSize("80mm")}
                className={`rounded px-2.5 py-1 font-mono font-medium transition-colors ${
                  paperSize === "80mm"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                80mm
              </button>
            </div>
            <button
              type="button"
              disabled={printingDirect}
              onClick={() => void handlePrint()}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>{printingDirect ? "Printing..." : t.pos.printReceipt}</span>
            </button>
            {settings.modulePrescriptionEnabled && (
              <button
                type="button"
                disabled={sendingWa}
                onClick={async () => {
                  setSendingWa(true);
                  setPrintStatus(null);
                  setWaPreviewUrl(null);
                  try {
                    const res = await apiFetch("/api/customers/whatsapp", {
                      method: "POST",
                      body: JSON.stringify({
                        kind: "receipt",
                        saleId: sale.id,
                        phone: sale.patientCnicOrPhone || undefined,
                      }),
                    });
                    const data = await res.json();
                    if (!res.ok) {
                      setPrintStatus(data.error || "Could not send WhatsApp receipt.");
                      if (data.waMeUrl) setWaPreviewUrl(data.waMeUrl);
                      return;
                    }
                    if (data.mode === "cloud_api") {
                      setPrintStatus("WhatsApp receipt sent via Cloud API.");
                    } else if (data.waMeUrl) {
                      setWaPreviewUrl(data.waMeUrl);
                      setPrintStatus("Cloud API not configured — copy/open safe WhatsApp link below.");
                    }
                  } catch {
                    setPrintStatus("Network error sending WhatsApp receipt.");
                  } finally {
                    setSendingWa(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-600 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 whitespace-nowrap"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>{sendingWa ? "Sending..." : "WhatsApp"}</span>
              </button>
            )}
            {settings.modulePrescriptionEnabled &&
              sale.prescriptionImageUrl &&
              isSafePrescriptionImageUrl(sale.prescriptionImageUrl) && (
                <button
                  type="button"
                  onClick={() => setRxPreviewOpen(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <FileImage className="h-3.5 w-3.5 text-teal-700" />
                  <span>View Rx</span>
                </button>
              )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt preview"
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        {(printStatus || waPreviewUrl) && (
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-2 text-xs font-medium text-slate-700">
            <span>{printStatus}</span>
            {waPreviewUrl && waPreviewUrl.startsWith("https://wa.me/") && (
              <a
                href={waPreviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
              >
                Open WhatsApp Link
              </a>
            )}
          </div>
        )}

        {/* Scrollable receipt paper preview */}
        <div className="overflow-y-auto bg-slate-100 p-5 print:overflow-visible print:bg-white print:p-0">
          <div
            id="thermal-receipt-print"
            dir="ltr"
            style={{ width: paperSize === "58mm" ? "58mm" : "80mm" }}
            className="mx-auto border border-slate-300 bg-white p-3.5 font-mono text-[11px] leading-snug text-slate-950"
          >
            {/* Header */}
            <div className="border-b border-dashed border-slate-400 pb-2 text-center">
              <div className="text-sm font-bold uppercase tracking-tight">{settings.shopName}</div>
              <div className="mt-0.5 text-[10px] text-slate-700">{settings.address}</div>
              <div className="text-[10px] text-slate-700">Tel: {settings.phone}</div>
              <div className="mt-0.5 text-[10px] font-semibold text-slate-800">
                DSL: {settings.drugSaleLicenseNo}
                {settings.ntn ? ` · NTN: ${settings.ntn}` : ""}
              </div>
              {sale.cashierLicenseNo && (
                <div className="text-[10px] text-slate-700">
                  Pharmacist Lic: {sale.cashierLicenseNo}
                </div>
              )}
            </div>

            {sale.status === "voided" && (
              <div className="my-2 border border-slate-900 py-1 text-center text-xs font-bold uppercase">
                *** BILL VOIDED / CANCELLED ***
                {sale.voidReason ? <div className="text-[10px] font-normal">{sale.voidReason}</div> : null}
              </div>
            )}

            {/* Bill Metadata */}
            <div className="space-y-0.5 border-b border-dashed border-slate-400 py-2 text-[10px]">
              <div className="flex justify-between">
                <span>Bill No:</span>
                <span className="font-bold">{sale.billNo}</span>
              </div>
              <div className="flex justify-between">
                <span>Date:</span>
                <span>{new Date(sale.createdAt).toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span>Cashier:</span>
                <span>{sale.cashierName}</span>
              </div>
              {sale.patientName && (
                <div className="flex justify-between">
                  <span>Patient:</span>
                  <span className="font-semibold">{sale.patientName}</span>
                </div>
              )}
              {sale.doctorName && (
                <div className="flex justify-between">
                  <span>Doctor:</span>
                  <span>{sale.doctorName}</span>
                </div>
              )}
              {sale.prescriptionRef && (
                <div className="flex justify-between">
                  <span>Rx Ref:</span>
                  <span>{sale.prescriptionRef}</span>
                </div>
              )}
            </div>

            {/* Line Items */}
            <div className="border-b border-dashed border-slate-400 py-2">
              <div className="mb-1 flex justify-between border-b border-slate-300 pb-0.5 text-[10px] font-bold">
                <span>Item / Batch</span>
                <span>Amount</span>
              </div>
              <div className="space-y-1.5">
                {sale.items.map((item) => {
                  const gross = item.qtySold * item.unitPrice;
                  const net = Math.max(0, gross - item.itemDiscount);
                  return (
                    <div key={item.id}>
                      <div className="flex justify-between gap-2 font-semibold">
                        <span className="truncate">
                          {item.productBrandName} {item.productStrength}
                        </span>
                        <span className="shrink-0 tabular-nums">
                          {formatPKR(net, { locale: "en" })}
                        </span>
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-700">
                        <span>
                          {item.qtySold} {item.unitLevel} × {item.unitPrice.toFixed(2)} · B:{item.batchNo}
                        </span>
                        <span>Exp:{item.expiryDate}</span>
                      </div>
                      {item.itemDiscount > 0 && (
                        <div className="text-[10px] text-slate-600">
                          Line Disc: -{formatPKR(item.itemDiscount, { locale: "en" })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Totals */}
            <div className="space-y-0.5 border-b border-dashed border-slate-400 py-2 text-[10px]">
              <div className="flex justify-between">
                <span>Subtotal:</span>
                <span className="tabular-nums">{formatPKR(sale.subtotal, { locale: "en" })}</span>
              </div>
              {sale.discountTotal > 0 && (
                <div className="flex justify-between">
                  <span>Total Discount:</span>
                  <span className="tabular-nums">
                    -{formatPKR(sale.discountTotal, { locale: "en" })}
                  </span>
                </div>
              )}
              {Boolean(sale.gstAmount && sale.gstAmount > 0) && (
                <div className="flex justify-between">
                  <span>GST / Sales Tax:</span>
                  <span className="tabular-nums">
                    +{formatPKR(sale.gstAmount ?? 0, { locale: "en" })}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-1 text-xs font-bold">
                <span>NET TOTAL:</span>
                <span className="tabular-nums">{formatPKR(sale.netTotal, { locale: "en" })}</span>
              </div>
              {sale.isCredit && (
                <div className="mt-1 border border-slate-900 px-1.5 py-0.5 text-center text-[10px] font-bold uppercase">
                  *** CREDIT / UDHAAR BILL ***
                </div>
              )}
            </div>

            {/* Payments */}
            <div className="space-y-0.5 border-b border-dashed border-slate-400 py-2 text-[10px]">
              {sale.payments.map((p) => (
                <div key={p.id} className="flex justify-between">
                  <span>Paid ({PAYMENT_LABEL[p.method]}):</span>
                  <span className="tabular-nums">{formatPKR(p.amount, { locale: "en" })}</span>
                </div>
              ))}
              {totalTendered > 0 && (
                <div className="flex justify-between">
                  <span>Tendered:</span>
                  <span className="tabular-nums">{formatPKR(totalTendered, { locale: "en" })}</span>
                </div>
              )}
              {totalChange > 0 && (
                <div className="flex justify-between font-bold">
                  <span>Change Due:</span>
                  <span className="tabular-nums">{formatPKR(totalChange, { locale: "en" })}</span>
                </div>
              )}
            </div>

            {settings.moduleFbrEnabled && sale.fbrInvoiceNo && (
              <div className="border-b border-dashed border-slate-400 py-2 text-center text-[10px]">
                <div className="font-bold">FBR Invoice #: {sale.fbrInvoiceNo}</div>
                {fbrQrDataUrl && (
                  <img
                    src={fbrQrDataUrl}
                    alt="FBR Verification QR Code"
                    className="mx-auto mt-1.5 h-24 w-24 border border-slate-200 p-0.5"
                  />
                )}
                <div className="mt-0.5 text-[9px] text-slate-600">
                  Scan QR to verify FBR invoice record
                </div>
              </div>
            )}

            {/* Bilingual Footer */}
            <div className="pt-2 text-center text-[10px]">
              <p className="font-semibold">
                Return allowed within {settings.returnPolicyDays} days with original receipt.
              </p>
              <p className="mt-1" dir="rtl">
                {language === "ur" || true
                  ? `دوا کی واپسی اصل رسید کے ساتھ ${settings.returnPolicyDays} دن کے اندر ممکن ہے۔ آپ کی صحت کا شکریہ!`
                  : ""}
              </p>
              <p className="mt-1 text-[9px] text-slate-600">
                DRAP Compliant · Store medicines in a cool, dry place.
              </p>
            </div>
          </div>
        </div>
      </div>

      {rxPreviewOpen &&
        sale.prescriptionImageUrl &&
        isSafePrescriptionImageUrl(sale.prescriptionImageUrl) && (
          <div
            className="no-print fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/75 p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="max-h-[90vh] max-w-2xl overflow-hidden rounded-lg border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
                <span className="text-xs font-semibold text-slate-900">
                  Attached Prescription — {sale.billNo}
                </span>
                <button
                  type="button"
                  onClick={() => setRxPreviewOpen(false)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-[80vh] overflow-auto bg-slate-100 p-4">
                <img
                  src={sale.prescriptionImageUrl}
                  alt={`Prescription for ${sale.billNo}`}
                  className="mx-auto max-h-[72vh] rounded border border-slate-300 bg-white object-contain"
                />
              </div>
            </div>
          </div>
        )}
    </div>
  );
}
