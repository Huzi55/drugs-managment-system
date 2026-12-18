import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  createBatchRecord,
  createProductRecord,
  findProductById,
  listProductCategories,
  listProducts,
  listSuppliers,
  updateProductRecord,
  validateProductPrices,
} from "@/db/store";
import { requireAuth, requirePermission } from "@/lib/auth";
import { getDaysUntilExpiry } from "@/lib/inventory";
import { hasPermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(req.url);
  const search = searchParams.get("search") || "";
  const category = searchParams.get("category") || "all";
  const controlledOnly = searchParams.get("controlledOnly") === "true";
  const rxOnly = searchParams.get("rxOnly") === "true";
  const lowStockOnly = searchParams.get("lowStockOnly") === "true";
  const limitParam = searchParams.get("limit");
  const parsedLimit = limitParam ? Number(limitParam) : undefined;
  const limit =
    parsedLimit !== undefined && Number.isFinite(parsedLimit) && parsedLimit > 0
      ? Math.min(Math.floor(parsedLimit), 5000)
      : undefined;

  const categories = listProductCategories();
  const products = listProducts({ search, category, controlledOnly, rxOnly, lowStockOnly, limit });

  return NextResponse.json({
    products,
    categories,
    suppliers: listSuppliers(),
  });
}

export async function POST(req: NextRequest) {
  const guard = requirePermission(req, "inventory.manage_products");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const brandName = typeof body.brandName === "string" ? body.brandName.trim() : "";
  const genericFormula = typeof body.genericFormula === "string" ? body.genericFormula.trim() : "";
  const strength = typeof body.strength === "string" ? body.strength.trim() : "";
  const dosageForm = typeof body.dosageForm === "string" ? body.dosageForm.trim() : "";
  const manufacturer = typeof body.manufacturer === "string" ? body.manufacturer.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim() : "";
  const baseUnit = typeof body.baseUnit === "string" ? body.baseUnit.trim() : "tablet";

  const stripSize = Number(body.stripSize || 1);
  const boxSize = Number(body.boxSize || 1);
  const mrp = Number(body.mrp);
  const boxPrice = Number(body.boxPrice);
  const stripPrice = Number(body.stripPrice);
  const reorderLevel = Number(body.reorderLevel ?? 20);
  const reorderQty = Number(body.reorderQty ?? 100);

  if (!brandName || !genericFormula || !strength || !dosageForm || !manufacturer || !category) {
    return NextResponse.json(
      { error: "Brand, generic formula, strength, dosage form, manufacturer, and category are required." },
      { status: 400 }
    );
  }

  if (!Number.isInteger(stripSize) || stripSize < 1 || !Number.isInteger(boxSize) || boxSize < 1) {
    return NextResponse.json({ error: "Strip size and box size must be positive integers." }, { status: 400 });
  }

  const priceErr = validateProductPrices({ mrp, boxPrice, stripPrice, boxSize, stripSize });
  if (priceErr) {
    return NextResponse.json({ error: priceErr }, { status: 400 });
  }

  const barcodes = Array.isArray(body.barcodes)
    ? body.barcodes.filter((b): b is string => typeof b === "string" && b.trim().length > 0)
    : [];

  // Optional opening batch fields
  const openingBatchNo = typeof body.openingBatchNo === "string" ? body.openingBatchNo.trim() : "";
  const openingExpiryDate =
    typeof body.openingExpiryDate === "string" ? body.openingExpiryDate.trim() : "";
  const openingQty = body.openingQty !== undefined ? Number(body.openingQty) : 0;
  const openingRate = body.openingPurchaseRate !== undefined ? Number(body.openingPurchaseRate) : 0;
  const openingSupplierId =
    typeof body.openingSupplierId === "string" ? body.openingSupplierId.trim() : null;

  if (openingBatchNo && openingQty > 0) {
    if (!openingExpiryDate || getDaysUntilExpiry(openingExpiryDate) <= 0) {
      return NextResponse.json(
        { error: "Opening batch expiry date must be a valid future date." },
        { status: 400 }
      );
    }
  }

  try {
    const created = createProductRecord({
      brandName,
      genericFormula,
      strength,
      dosageForm,
      manufacturer,
      category,
      baseUnit,
      stripSize,
      boxSize,
      mrp,
      boxPrice,
      stripPrice,
      looseAllowed: Boolean(body.looseAllowed),
      isControlled: Boolean(body.isControlled),
      drapSchedule: typeof body.drapSchedule === "string" ? body.drapSchedule : null,
      rxRequired: Boolean(body.rxRequired),
      reorderLevel: Number.isFinite(reorderLevel) ? reorderLevel : 20,
      reorderQty: Number.isFinite(reorderQty) ? reorderQty : 100,
      rackLocation: typeof body.rackLocation === "string" ? body.rackLocation : null,
      searchAliases: typeof body.searchAliases === "string" ? body.searchAliases : null,
      barcodes,
    });

    if (openingBatchNo && openingQty > 0 && openingExpiryDate) {
      createBatchRecord({
        productId: created.id,
        batchNo: openingBatchNo,
        expiryDate: openingExpiryDate,
        purchaseRate: Number.isFinite(openingRate) && openingRate >= 0 ? openingRate : 0,
        mrp,
        qtySmallestUnit: Math.floor(openingQty),
        supplierId: openingSupplierId,
      });
    }

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: "PRODUCT_CREATED",
      entityType: "product",
      entityId: created.id,
      newValue: {
        brandName: created.brandName,
        mrp: created.mrp,
        boxPrice: created.boxPrice,
        isControlled: created.isControlled,
      },
      reason: "Created product in Product Master",
    });

    return NextResponse.json({ product: created }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("PRICE_VALIDATION:")) {
      return NextResponse.json(
        { error: err.message.replace("PRICE_VALIDATION:", "") },
        { status: 400 }
      );
    }
    if (err instanceof Error && err.message.startsWith("BARCODE_EXISTS:")) {
      const bc = err.message.split(":")[1];
      return NextResponse.json({ error: `Barcode already assigned: ${bc}` }, { status: 409 });
    }
    return NextResponse.json({ error: "Failed to create product." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const guard = requirePermission(req, "inventory.manage_products");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const productId = typeof body.id === "string" ? body.id : "";
  if (!productId) {
    return NextResponse.json({ error: "Product id is required." }, { status: 400 });
  }

  const existing = findProductById(productId);
  if (!existing) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  // Rule 12 / Business Rule #11: Only Owner can change MRP or selling prices
  const requestedMrp = body.mrp !== undefined ? Number(body.mrp) : existing.mrp;
  const requestedBoxPrice = body.boxPrice !== undefined ? Number(body.boxPrice) : existing.boxPrice;
  const requestedStripPrice =
    body.stripPrice !== undefined ? Number(body.stripPrice) : existing.stripPrice;

  const attemptsPriceChange =
    requestedMrp !== existing.mrp ||
    requestedBoxPrice !== existing.boxPrice ||
    requestedStripPrice !== existing.stripPrice;

  const canChangePrice = hasPermission(
    guard.ctx.user.role,
    "inventory.change_price_mrp",
    guard.ctx.permissions
  );

  if (attemptsPriceChange && !canChangePrice) {
    return NextResponse.json(
      { error: "Rule 12 violation: Only roles with inventory.change_price_mrp can modify MRP or selling prices." },
      { status: 403 }
    );
  }

  const patch: Parameters<typeof updateProductRecord>[1] = {};
  if (typeof body.brandName === "string") patch.brandName = body.brandName;
  if (typeof body.genericFormula === "string") patch.genericFormula = body.genericFormula;
  if (typeof body.strength === "string") patch.strength = body.strength;
  if (typeof body.dosageForm === "string") patch.dosageForm = body.dosageForm;
  if (typeof body.manufacturer === "string") patch.manufacturer = body.manufacturer;
  if (typeof body.category === "string") patch.category = body.category;
  if (typeof body.baseUnit === "string") patch.baseUnit = body.baseUnit;
  if (body.stripSize !== undefined) patch.stripSize = Number(body.stripSize);
  if (body.boxSize !== undefined) patch.boxSize = Number(body.boxSize);
  if (canChangePrice) {
    if (body.mrp !== undefined) patch.mrp = requestedMrp;
    if (body.boxPrice !== undefined) patch.boxPrice = requestedBoxPrice;
    if (body.stripPrice !== undefined) patch.stripPrice = requestedStripPrice;
  }
  if (typeof body.looseAllowed === "boolean") patch.looseAllowed = body.looseAllowed;
  if (typeof body.isControlled === "boolean") patch.isControlled = body.isControlled;
  if (typeof body.drapSchedule === "string" || body.drapSchedule === null) {
    patch.drapSchedule = body.drapSchedule;
  }
  if (typeof body.rxRequired === "boolean") patch.rxRequired = body.rxRequired;
  if (body.reorderLevel !== undefined) patch.reorderLevel = Number(body.reorderLevel);
  if (body.reorderQty !== undefined) patch.reorderQty = Number(body.reorderQty);
  if (typeof body.rackLocation === "string" || body.rackLocation === null) {
    patch.rackLocation = body.rackLocation;
  }
  if (typeof body.searchAliases === "string" || body.searchAliases === null) {
    patch.searchAliases = body.searchAliases;
  }
  if (typeof body.isActive === "boolean") patch.isActive = body.isActive;
  if (Array.isArray(body.barcodes)) {
    patch.barcodes = body.barcodes.filter((b): b is string => typeof b === "string");
  }

  try {
    const { previous, updated, priceChanged } = updateProductRecord(
      productId,
      patch,
      guard.ctx.user.id
    );

    appendAuditLog({
      userId: guard.ctx.user.id,
      username: guard.ctx.user.username,
      role: guard.ctx.user.role,
      action: priceChanged ? "PRODUCT_PRICE_UPDATED" : "PRODUCT_UPDATED",
      entityType: "product",
      entityId: updated.id,
      oldValue: priceChanged
        ? { mrp: previous.mrp, boxPrice: previous.boxPrice, stripPrice: previous.stripPrice }
        : { brandName: previous.brandName, reorderLevel: previous.reorderLevel },
      newValue: priceChanged
        ? { mrp: updated.mrp, boxPrice: updated.boxPrice, stripPrice: updated.stripPrice }
        : { brandName: updated.brandName, reorderLevel: updated.reorderLevel },
      reason: priceChanged
        ? "Owner updated MRP / selling price (history preserved)"
        : "Updated product master details",
    });

    return NextResponse.json({ product: updated });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("PRICE_VALIDATION:")) {
      return NextResponse.json({ error: err.message.replace("PRICE_VALIDATION:", "") }, { status: 400 });
    }
    if (err instanceof Error && err.message.startsWith("BARCODE_EXISTS:")) {
      return NextResponse.json(
        { error: `Barcode already assigned: ${err.message.split(":")[1]}` },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: "Failed to update product." }, { status: 500 });
  }
}
