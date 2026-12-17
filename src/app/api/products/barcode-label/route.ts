import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, ensureProductBarcodeLabel } from "@/db/store";
import { requireAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const productId = typeof body.productId === "string" ? body.productId.trim() : "";
  if (!productId) {
    return NextResponse.json({ error: "Product ID is required." }, { status: 400 });
  }

  const { user, permissions } = auth.ctx;
  const canGenerate = hasPermission(user.role, "inventory.manage_products", permissions);

  try {
    const result = ensureProductBarcodeLabel({
      productId,
      canGenerate,
    });

    if (result.generatedNew) {
      appendAuditLog({
        userId: user.id,
        username: user.username,
        role: user.role,
        action: "PRODUCT_BARCODE_AUTO_GENERATED",
        entityType: "product",
        entityId: productId,
        newValue: {
          barcode: result.barcode,
          brandName: result.labelPayload.brandName,
        },
        reason: "Auto-generated internal store barcode for printable shelf/pack label (FR-1.5)",
      });
    }

    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "BARCODE_LABEL_FAILED";
    if (msg === "PRODUCT_NOT_FOUND") {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }
    if (msg === "BARCODE_GENERATE_FORBIDDEN") {
      return NextResponse.json(
        {
          error:
            "Permission denied: product has no barcode and requires inventory.manage_products to auto-generate one.",
        },
        { status: 403 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
