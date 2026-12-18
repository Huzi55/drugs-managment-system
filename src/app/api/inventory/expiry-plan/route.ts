import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import type { ExpiryPlanAction } from "@/db/schema";
import {
  appendAuditLog,
  getExpiryPlanItems,
  getSettings,
  setBatchExpiryPlanAction,
} from "@/db/store";
import { requireAuth, requirePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";

const VALID_ACTIONS: ExpiryPlanAction[] = [
  "return_to_supplier",
  "discount_sale",
  "counter_front",
];

function formatActionLabel(action: ExpiryPlanAction): string {
  switch (action) {
    case "return_to_supplier":
      return "Return to Supplier";
    case "discount_sale":
      return "Sell on Discount";
    case "counter_front":
      return "Move to Counter Front";
  }
}

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const canViewCost = hasPermission(
    auth.ctx.user.role,
    "reports.profit_cost",
    auth.ctx.permissions
  );

  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format");
  const plan = getExpiryPlanItems();
  const settings = getSettings();

  if (format === "xlsx") {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Expiry_Plan");
    sheet.columns = [
      { header: "Product", key: "product", width: 28 },
      { header: "Batch No", key: "batchNo", width: 14 },
      { header: "Expiry Date", key: "expiryDate", width: 14 },
      { header: "Days Remaining", key: "daysRemaining", width: 16 },
      { header: "Alert Stage", key: "stage", width: 18 },
      { header: "Supplier", key: "supplier", width: 28 },
      { header: "Sellable Qty", key: "qty", width: 14 },
      ...(canViewCost ? [{ header: "Cost Value (PKR)", key: "costValue", width: 18 }] : []),
      { header: "Action Plan", key: "action", width: 24 },
    ];

    for (const item of plan.items) {
      sheet.addRow({
        product: `${item.productBrandName} (${item.productStrength})`,
        batchNo: item.batchNo,
        expiryDate: item.expiryDate,
        daysRemaining: item.daysRemaining,
        stage:
          item.expiryStatus === "expired"
            ? "Expired (Blocked)"
            : item.expiryStatus === "urgent_7d"
            ? `${settings.followupExpiryAlertDays}-Day Follow-up`
            : `${settings.primaryExpiryAlertDays}-Day Alert`,
        supplier: item.supplierName,
        qty: item.qtySmallestUnit,
        ...(canViewCost ? { costValue: item.costValue } : {}),
        action: formatActionLabel(item.effectiveAction),
      });
    }
    sheet.getRow(1).font = { bold: true };

    const buffer = await workbook.xlsx.writeBuffer();
    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="pharmacy-expiry-plan.xlsx"',
      },
    });
  }

  if (!canViewCost) {
    return NextResponse.json({
      ...plan,
      totalCostAtRisk: null,
      items: plan.items.map(
        ({ purchaseRate: _pr, bonusAdjustedCost: _bac, costValue: _cv, ...rest }) => {
          void _pr;
          void _bac;
          void _cv;
          return rest;
        }
      ),
    });
  }

  return NextResponse.json(plan);
}

export async function PATCH(req: NextRequest) {
  const guard = requirePermission(req, "inventory.manage_products");
  if (!guard.ok) return guard.response;

  let body: { batchId?: unknown; action?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const batchId = typeof body.batchId === "string" ? body.batchId : "";
  const action = typeof body.action === "string" ? (body.action as ExpiryPlanAction) : null;

  if (!batchId || !action || !VALID_ACTIONS.includes(action)) {
    return NextResponse.json({ error: "Valid batchId and expiry plan action are required." }, { status: 400 });
  }

  try {
    const { previousAction, batch } = setBatchExpiryPlanAction(batchId, action);
    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "EXPIRY_PLAN_UPDATED",
      entityType: "batch",
      entityId: batch.id,
      oldValue: { expiryPlanAction: previousAction },
      newValue: { expiryPlanAction: action, batchNo: batch.batchNo },
      reason: `Assigned expiry action: ${formatActionLabel(action)}`,
    });

    return NextResponse.json({ batch, plan: getExpiryPlanItems() });
  } catch {
    return NextResponse.json({ error: "Batch not found." }, { status: 404 });
  }
}
