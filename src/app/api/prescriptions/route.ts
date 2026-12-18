import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, getSettings } from "@/db/store";
import { requireAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import {
  MAX_PRESCRIPTION_BYTES,
  detectImageMimeFromMagicBytes,
  getPrescriptionsDir,
  isWithinPrescriptionsDir,
  mimeToExtension,
} from "@/lib/prescriptions";

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { user, permissions } = auth.ctx;
  const canAttach =
    hasPermission(user.role, "pos.billing", permissions) ||
    hasPermission(user.role, "pos.controlled_drug_sale", permissions);
  if (!canAttach) {
    return NextResponse.json(
      { error: "Uploading prescriptions requires billing or controlled drug permission." },
      { status: 403 }
    );
  }

  const settings = getSettings();
  if (!settings.modulePrescriptionEnabled) {
    return NextResponse.json(
      { error: "Prescription image attachments are disabled in Settings." },
      { status: 403 }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data upload." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Please attach a prescription image file." }, { status: 400 });
  }

  if (file.size > MAX_PRESCRIPTION_BYTES) {
    return NextResponse.json(
      { error: "Prescription image must be 5 MB or smaller." },
      { status: 413 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const detectedMime = detectImageMimeFromMagicBytes(buffer);
  if (!detectedMime) {
    return NextResponse.json(
      {
        error:
          "Only genuine JPEG, PNG, or WebP prescription images are allowed. SVG, HTML, and disguised files are blocked.",
      },
      { status: 415 }
    );
  }

  const ext = mimeToExtension(detectedMime);
  const fileName = `${crypto.randomUUID()}.${ext}`;
  const dir = getPrescriptionsDir();
  fs.mkdirSync(dir, { recursive: true });
  const targetPath = path.resolve(dir, fileName);

  if (!isWithinPrescriptionsDir(targetPath)) {
    return NextResponse.json({ error: "Invalid prescription storage path." }, { status: 400 });
  }

  fs.writeFileSync(targetPath, buffer);
  const url = `/api/prescriptions/${fileName}`;

  appendAuditLog({
    userId: user.id,
    username: user.username,
    role: user.role,
    action: "PRESCRIPTION_UPLOADED",
    entityType: "prescription",
    entityId: fileName,
    newValue: { mimeType: detectedMime, sizeBytes: buffer.length },
  });

  return NextResponse.json(
    {
      url,
      fileName,
      mimeType: detectedMime,
      sizeBytes: buffer.length,
    },
    { status: 201 }
  );
}
