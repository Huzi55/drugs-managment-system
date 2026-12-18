import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import {
  extensionToMime,
  getPrescriptionsDir,
  isSafePrescriptionFileName,
  isWithinPrescriptionsDir,
} from "@/lib/prescriptions";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ file: string }> }
) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { user, permissions } = auth.ctx;
  const canView =
    hasPermission(user.role, "pos.billing", permissions) ||
    hasPermission(user.role, "pos.controlled_drug_sale", permissions);
  if (!canView) {
    return NextResponse.json(
      { error: "Viewing prescriptions requires billing or controlled drug permission." },
      { status: 403 }
    );
  }

  const { file } = await context.params;
  if (!isSafePrescriptionFileName(file)) {
    return NextResponse.json({ error: "Invalid prescription file identifier." }, { status: 400 });
  }

  const targetPath = path.resolve(getPrescriptionsDir(), file);
  if (!isWithinPrescriptionsDir(targetPath)) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  if (!fs.existsSync(targetPath)) {
    return NextResponse.json({ error: "Prescription image not found." }, { status: 404 });
  }

  const ext = path.extname(file).slice(1).toLowerCase();
  const mime = extensionToMime(ext);
  if (!mime) {
    return NextResponse.json({ error: "Unsupported prescription file type." }, { status: 400 });
  }

  const data = fs.readFileSync(targetPath);
  return new NextResponse(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": mime,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Disposition": "inline",
    },
  });
}
