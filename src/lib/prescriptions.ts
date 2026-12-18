import path from "path";
import { getDataDir } from "@/lib/runtime-secrets";

export const MAX_PRESCRIPTION_BYTES = 5 * 1024 * 1024; // 5 MB

export type AllowedPrescriptionMime = "image/jpeg" | "image/png" | "image/webp";

const PRESCRIPTION_FILENAME_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i;

const PRESCRIPTION_URL_REGEX =
  /^\/api\/prescriptions\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i;

export function getPrescriptionsDir(): string {
  return path.resolve(getDataDir(), "prescriptions");
}

export function isWithinPrescriptionsDir(targetPath: string): boolean {
  const dir = getPrescriptionsDir();
  const resolved = path.resolve(targetPath);
  return resolved.startsWith(dir + path.sep);
}

export function isSafePrescriptionFileName(fileName: string): boolean {
  return PRESCRIPTION_FILENAME_REGEX.test(fileName.trim());
}

export function isSafePrescriptionImageUrl(url: string): boolean {
  return PRESCRIPTION_URL_REGEX.test(url.trim());
}

export function mimeToExtension(mime: AllowedPrescriptionMime): "jpg" | "png" | "webp" {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

export function extensionToMime(fileName: string): AllowedPrescriptionMime | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return null;
}

/**
 * Validates actual image magic bytes to prevent spoofed Content-Type uploads
 * (strictly blocking SVG, HTML, XML, PDF, and executable payloads).
 */
export function detectImageMimeFromMagicBytes(buf: Buffer): AllowedPrescriptionMime | null {
  if (!buf || buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: "RIFF" ???? "WEBP"
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}
