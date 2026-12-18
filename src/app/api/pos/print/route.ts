import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, findEnrichedSaleById, getSettings } from "@/db/store";
import { requirePermission } from "@/lib/auth";
import {
  buildDrawerKickBuffer,
  buildEscPosReceiptBuffer,
  isValidPrinterHost,
  isValidWindowsPrinterName,
  sendEscPosOverNetwork,
  sendEscPosToWindowsShare,
} from "@/lib/escpos";

export async function POST(req: NextRequest) {
  const guard = requirePermission(req, "pos.billing");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const action = body.action;
  if (action !== "print_receipt" && action !== "open_drawer") {
    return NextResponse.json(
      { error: "Invalid action. Must be 'print_receipt' or 'open_drawer'." },
      { status: 400 }
    );
  }

  const settings = getSettings();
  const mode = settings.printerMode ?? "browser";
  const paperSize: "58mm" | "80mm" =
    body.paperSize === "58mm" || body.paperSize === "80mm"
      ? body.paperSize
      : settings.receiptSize === "58mm"
        ? "58mm"
        : "80mm";

  let payload: Buffer;
  let drawerTriggered = false;
  let entityId = "cash_drawer";

  if (action === "open_drawer") {
    payload = buildDrawerKickBuffer();
    drawerTriggered = true;
  } else {
    const saleId = typeof body.saleId === "string" ? body.saleId.trim() : "";
    if (!saleId) {
      return NextResponse.json(
        { error: "saleId is required for print_receipt action." },
        { status: 400 }
      );
    }
    const sale = findEnrichedSaleById(saleId);
    if (!sale) {
      return NextResponse.json({ error: "Sale record not found." }, { status: 404 });
    }
    entityId = sale.billNo;
    const usedCash = sale.payments.some((p) => p.method === "cash" && p.amount > 0);
    const shouldKickDrawer =
      body.openDrawer === true ||
      (body.openDrawer !== false && Boolean(settings.autoOpenCashDrawer) && usedCash);
    drawerTriggered = shouldKickDrawer;

    payload = buildEscPosReceiptBuffer(
      {
        shopName: settings.shopName,
        address: settings.address,
        phone: settings.phone,
        drugSaleLicenseNo: settings.drugSaleLicenseNo,
        ntn: settings.ntn,
        pharmacistLicenseNo: sale.cashierLicenseNo,
        billNo: sale.billNo,
        createdAt: sale.createdAt,
        cashierName: sale.cashierName,
        status: sale.status,
        voidReason: sale.voidReason,
        patientName: sale.patientName,
        doctorName: sale.doctorName,
        prescriptionRef: sale.prescriptionRef,
        items: sale.items.map((item) => ({
          brandName: item.productBrandName,
          strength: item.productStrength,
          qtySold: item.qtySold,
          unitLevel: item.unitLevel,
          unitPrice: item.unitPrice,
          itemDiscount: item.itemDiscount,
          batchNo: item.batchNo,
          expiryDate: item.expiryDate,
        })),
        subtotal: sale.subtotal,
        discountTotal: sale.discountTotal,
        gstAmount: sale.gstAmount,
        netTotal: sale.netTotal,
        fbrInvoiceNo: sale.fbrInvoiceNo,
        isCredit: sale.isCredit,
        payments: sale.payments.map((p) => ({
          method: p.method,
          amount: p.amount,
          tenderedAmount: p.tenderedAmount,
          changeAmount: p.changeAmount,
        })),
        returnPolicyDays: settings.returnPolicyDays,
        openDrawer: shouldKickDrawer,
      },
      paperSize
    );
  }

  const escposBase64 = payload.toString("base64");

  // Browser or Electron IPC modes return ESC/POS payload for client/desktop handling
  if (mode === "browser") {
    return NextResponse.json({
      ok: true,
      mode,
      fallbackToBrowser: true,
      drawerTriggered,
      escposBase64,
      message:
        action === "open_drawer"
          ? "Browser mode active: RJ11 kick pulse requires ESC/POS or Electron Desktop mode."
          : "Browser mode active: use thermal print dialog.",
    });
  }

  if (mode === "electron_ipc") {
    return NextResponse.json({
      ok: true,
      mode,
      fallbackToBrowser: false,
      drawerTriggered,
      printerHost: settings.printerHost || null,
      printerPort: settings.printerPort || 9100,
      escposBase64,
      message: "ESC/POS payload prepared for Electron desktop print bridge.",
    });
  }

  // Hardware direct dispatch (server-side TCP or Windows shared printer)
  const host = (settings.printerHost || "").trim();
  if (!host) {
    return NextResponse.json({
      ok: false,
      mode,
      fallbackToBrowser: true,
      drawerTriggered: false,
      escposBase64,
      error: "Printer host/name is not configured in Settings.",
    });
  }

  let dispatchResult: { ok: boolean; error?: string };
  if (mode === "escpos_network") {
    if (!isValidPrinterHost(host)) {
      return NextResponse.json(
        {
          ok: false,
          mode,
          fallbackToBrowser: true,
          drawerTriggered: false,
          error: "Configured LAN printer host/IP is invalid.",
        },
        { status: 400 }
      );
    }
    dispatchResult = await sendEscPosOverNetwork(host, settings.printerPort || 9100, payload, 3000);
  } else {
    if (!isValidWindowsPrinterName(host)) {
      return NextResponse.json(
        {
          ok: false,
          mode,
          fallbackToBrowser: true,
          drawerTriggered: false,
          error: "Configured Windows printer share name is invalid.",
        },
        { status: 400 }
      );
    }
    dispatchResult = await sendEscPosToWindowsShare(host, payload);
  }

  if (!dispatchResult.ok) {
    return NextResponse.json({
      ok: false,
      mode,
      fallbackToBrowser: true,
      drawerTriggered: false,
      escposBase64,
      error: dispatchResult.error || "Hardware printer unavailable; falling back to browser print.",
    });
  }

  if (action === "open_drawer") {
    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "CASH_DRAWER_OPENED",
      entityType: "hardware",
      entityId,
      newValue: { mode, host },
      reason: "RJ11 cash drawer pulse sent",
    });
  }

  return NextResponse.json({
    ok: true,
    mode,
    fallbackToBrowser: false,
    drawerTriggered,
    message:
      action === "open_drawer"
        ? "RJ11 cash drawer kick pulse sent."
        : "Receipt sent to ESC/POS thermal printer.",
  });
}
