import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  importControlledOpeningMigration,
  importCustomersMigration,
  importSuppliersMigration,
  listProducts,
} from "@/db/store";
import { requireAuth, requirePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { normalizePhoneNumber } from "@/lib/phase2-helpers";
import { sanitizeCsvCell } from "@/lib/reports-pdf";

type MigrationType = "suppliers" | "controlled_opening" | "customers";

const VALID_TYPES = new Set<MigrationType>(["suppliers", "controlled_opening", "customers"]);

const TEMPLATE_SPECS: Record<
  MigrationType,
  {
    sheetName: string;
    fileNamePrefix: string;
    columns: string[];
    sampleRow: Record<string, string | number>;
  }
> = {
  suppliers: {
    sheetName: "Suppliers_Opening",
    fileNamePrefix: "medcore-template-suppliers",
    columns: [
      "name",
      "phone",
      "address",
      "credit_days",
      "expiry_return_days",
      "opening_balance",
    ],
    sampleRow: {
      name: "Premier Pharma Distributors",
      phone: "03001234567",
      address: "Circular Road, Lahore",
      credit_days: 30,
      expiry_return_days: 90,
      opening_balance: 25000,
    },
  },
  controlled_opening: {
    sheetName: "Controlled_Opening",
    fileNamePrefix: "medcore-template-controlled-opening",
    columns: [
      "product_id",
      "brand_name",
      "barcode",
      "batch_no",
      "expiry_date",
      "opening_qty_smallest",
      "purchase_rate",
      "mrp",
      "notes",
    ],
    sampleRow: {
      product_id: "",
      brand_name: "Alp 0.5mg",
      barcode: "",
      batch_no: "ALP-OPEN-26",
      expiry_date: "2027-12-31",
      opening_qty_smallest: 100,
      purchase_rate: 8.5,
      mrp: 11,
      notes: "Physical count verified at go-live",
    },
  },
  customers: {
    sheetName: "Customers_Import",
    fileNamePrefix: "medcore-template-customers",
    columns: ["name", "phone", "credit_limit", "regular_meds_notes"],
    sampleRow: {
      name: "Muhammad Usman",
      phone: "03219876543",
      credit_limit: 5000,
      regular_meds_notes: "Blood pressure & diabetes monthly refill",
    },
  },
};

function parseCsvText(csvText: string): Record<string, string>[] {
  const cleaned = csvText.replace(/^\uFEFF/, "");
  const lines: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && next === "\n") i++;
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) {
        lines.push(row);
      }
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((v) => v.length > 0)) lines.push(row);
  }

  if (lines.length < 2) return [];
  const headers = lines[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  return lines.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((header, idx) => {
      obj[header] = cols[idx] ?? "";
    });
    return obj;
  });
}

function cellToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === "object" && "text" in val) return String(val.text ?? "");
  return String(val).trim();
}

function isValidIsoDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const parsed = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === val;
}

function buildErrorCsv(errors: Array<{ row: number; field: string; message: string }>): string {
  if (errors.length === 0) return "";
  const lines = ["row,field,error"];
  for (const err of errors) {
    lines.push(
      [sanitizeCsvCell(err.row), sanitizeCsvCell(err.field), sanitizeCsvCell(err.message)].join(",")
    );
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(req.url);
  const typeParam = searchParams.get("type") || "";
  if (!VALID_TYPES.has(typeParam as MigrationType)) {
    return NextResponse.json(
      { error: "Unsupported migration template type. Use suppliers, controlled_opening, or customers." },
      { status: 400 }
    );
  }
  const type = typeParam as MigrationType;
  const format = searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const spec = TEMPLATE_SPECS[type];

  if (format === "csv") {
    const header = spec.columns.join(",");
    const sample = spec.columns.map((col) => sanitizeCsvCell(spec.sampleRow[col] ?? "")).join(",");
    const csv = `\uFEFF${header}\r\n${sample}\r\n`;
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${spec.fileNamePrefix}.csv"`,
      },
    });
  }

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(spec.sheetName);
  const headerRow = ws.addRow(spec.columns);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0F766E" },
  };
  ws.addRow(spec.columns.map((col) => spec.sampleRow[col] ?? ""));
  ws.columns.forEach((col) => {
    col.width = 22;
  });

  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${spec.fileNamePrefix}.xlsx"`,
    },
  });
}

async function parseUploadRows(file: File): Promise<Record<string, string>[]> {
  const lowerName = (file.name || "").toLowerCase();
  if (lowerName.endsWith(".csv")) {
    const text = await file.text();
    return parseCsvText(text);
  }
  const arrayBuffer = await file.arrayBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(arrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws || ws.rowCount < 2) return [];

  const headerRow = ws.getRow(1);
  const headers: string[] = [];
  for (let c = 1; c <= headerRow.cellCount; c++) {
    headers.push(cellToString(headerRow.getCell(c).value).toLowerCase().replace(/\s+/g, "_"));
  }

  const out: Record<string, string>[] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const excelRow = ws.getRow(r);
    const obj: Record<string, string> = {};
    let hasValue = false;
    headers.forEach((h, idx) => {
      if (!h) return;
      const val = cellToString(excelRow.getCell(idx + 1).value);
      if (val) hasValue = true;
      obj[h] = val;
    });
    if (hasValue) out.push(obj);
  }
  return out;
}

export async function POST(req: NextRequest) {
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data upload." }, { status: 400 });
  }

  const typeParam = String(formData.get("type") || "").trim();
  const mode = String(formData.get("mode") || "preview").trim() === "import" ? "import" : "preview";
  const file = formData.get("file");

  if (!VALID_TYPES.has(typeParam as MigrationType)) {
    return NextResponse.json({ error: "Invalid migration type." }, { status: 400 });
  }
  const type = typeParam as MigrationType;

  // Enforce role/permission guard strictly per Section 11 import type
  let authCtx: ReturnType<typeof requirePermission>;
  if (type === "suppliers") {
    authCtx = requirePermission(req, "purchases.manage");
  } else if (type === "controlled_opening") {
    authCtx = requirePermission(req, "pos.controlled_drug_sale");
    if (authCtx.ok) {
      const { role, pharmacistLicenseNo } = authCtx.ctx.user;
      const allowed =
        role === "owner" || (role === "pharmacist" && Boolean(pharmacistLicenseNo?.trim()));
      if (!allowed || !hasPermission(role, "pos.controlled_drug_sale", authCtx.ctx.permissions)) {
        return NextResponse.json(
          {
            error:
              "Controlled drugs opening balance import requires Owner role or a licensed Pharmacist.",
          },
          { status: 403 }
        );
      }
    }
  } else {
    authCtx = requirePermission(req, "pos.billing");
  }
  if (!authCtx.ok) return authCtx.response;

  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Please upload a non-empty .xlsx or .csv file." }, { status: 400 });
  }
  if (file.size > 10 * 1024 * 1024) {
    return NextResponse.json({ error: "Import file must be 10 MB or smaller." }, { status: 400 });
  }

  let rawRows: Record<string, string>[];
  try {
    rawRows = await parseUploadRows(file);
  } catch {
    return NextResponse.json(
      { error: "Unable to parse uploaded file. Ensure it is a valid .xlsx or .csv workbook." },
      { status: 400 }
    );
  }

  if (rawRows.length === 0) {
    return NextResponse.json(
      { error: "No data rows found in the uploaded file." },
      { status: 400 }
    );
  }

  const errors: Array<{ row: number; field: string; message: string }> = [];
  const previewRows: Array<Record<string, unknown>> = [];

  if (type === "suppliers") {
    const validRows: Array<{
      name: string;
      phone: string;
      address?: string | null;
      creditDays: number;
      expiryReturnDays: number;
      openingBalance: number;
    }> = [];

    rawRows.forEach((r, idx) => {
      const rowNum = idx + 2;
      const name = (r.name || r.supplier_name || "").trim();
      const phone = (r.phone || "").trim();
      const address = (r.address || "").trim() || null;
      const creditDays = r.credit_days === "" || r.credit_days === undefined ? 30 : Number(r.credit_days);
      const expiryReturnDays =
        r.expiry_return_days === "" || r.expiry_return_days === undefined
          ? 90
          : Number(r.expiry_return_days);
      const openingBalance =
        r.opening_balance === "" || r.opening_balance === undefined ? 0 : Number(r.opening_balance);

      let rowBad = false;
      if (name.length < 2) {
        errors.push({ row: rowNum, field: "name", message: "Supplier name is required (min 2 chars)." });
        rowBad = true;
      }
      if (normalizePhoneNumber(phone).length < 7) {
        errors.push({ row: rowNum, field: "phone", message: "Valid phone number is required." });
        rowBad = true;
      }
      if (!Number.isInteger(creditDays) || creditDays < 0 || creditDays > 365) {
        errors.push({ row: rowNum, field: "credit_days", message: "Credit days must be 0–365." });
        rowBad = true;
      }
      if (!Number.isInteger(expiryReturnDays) || expiryReturnDays < 0 || expiryReturnDays > 365) {
        errors.push({
          row: rowNum,
          field: "expiry_return_days",
          message: "Expiry return days must be 0–365.",
        });
        rowBad = true;
      }
      if (!Number.isFinite(openingBalance) || openingBalance < 0) {
        errors.push({
          row: rowNum,
          field: "opening_balance",
          message: "Opening balance must be a non-negative number.",
        });
        rowBad = true;
      }

      if (!rowBad) {
        validRows.push({ name, phone, address, creditDays, expiryReturnDays, openingBalance });
      }
      if (previewRows.length < 50) {
        previewRows.push({ row: rowNum, name, phone, creditDays, openingBalance, status: rowBad ? "error" : "valid" });
      }
    });

    if (mode === "import") {
      if (errors.length > 0) {
        return NextResponse.json(
          {
            ok: false,
            mode,
            type,
            totalRows: rawRows.length,
            validCount: validRows.length,
            importedCount: 0,
            errorCount: errors.length,
            errors,
            errorCsv: buildErrorCsv(errors),
            previewRows,
            error: "Import aborted — fix row errors before committing atomic import.",
          },
          { status: 400 }
        );
      }

      const result = importSuppliersMigration(validRows, authCtx.ctx.user.id);
      appendAuditLog({
        userId: authCtx.ctx.user.id,
        username: authCtx.ctx.user.username,
        role: authCtx.ctx.user.role,
        action: "MIGRATION_SUPPLIERS_IMPORTED",
        entityType: "migration",
        entityId: "suppliers",
        newValue: result,
        reason: `Imported ${result.importedCount} supplier opening balance row(s)`,
      });

      return NextResponse.json({
        ok: true,
        mode,
        type,
        totalRows: rawRows.length,
        validCount: validRows.length,
        importedCount: result.importedCount,
        createdCount: result.createdCount,
        updatedCount: result.updatedCount,
        errorCount: 0,
        errors: [],
        errorCsv: "",
        previewRows,
      });
    }

    return NextResponse.json({
      ok: errors.length === 0,
      mode,
      type,
      totalRows: rawRows.length,
      validCount: validRows.length,
      importedCount: 0,
      errorCount: errors.length,
      errors,
      errorCsv: buildErrorCsv(errors),
      previewRows,
    });
  }

  if (type === "controlled_opening") {
    const allProducts = listProducts();
    const today = new Date().toISOString().slice(0, 10);
    const validRows: Array<{
      productId: string;
      batchNo: string;
      expiryDate: string;
      openingQtySmallest: number;
      purchaseRate: number;
      mrp?: number;
      notes?: string | null;
    }> = [];

    rawRows.forEach((r, idx) => {
      const rowNum = idx + 2;
      const productIdRaw = (r.product_id || "").trim();
      const brandNameRaw = (r.brand_name || "").trim().toLowerCase();
      const barcodeRaw = (r.barcode || "").trim();
      const batchNo = (r.batch_no || "").trim();
      const expiryDate = (r.expiry_date || "").trim();
      const openingQty = Number(r.opening_qty_smallest ?? 0);
      const purchaseRate = Number(r.purchase_rate ?? 0);
      const mrp = r.mrp !== undefined && r.mrp !== "" ? Number(r.mrp) : undefined;
      const notes = (r.notes || "").trim() || null;

      const product = allProducts.find(
        (p) =>
          (productIdRaw && p.id === productIdRaw) ||
          (barcodeRaw && p.barcodes.includes(barcodeRaw)) ||
          (brandNameRaw && p.brandName.trim().toLowerCase() === brandNameRaw)
      );

      let rowBad = false;
      if (!product) {
        errors.push({
          row: rowNum,
          field: "product_id",
          message: "Medicine not found by product_id, barcode, or brand_name.",
        });
        rowBad = true;
      } else if (!product.isControlled) {
        errors.push({
          row: rowNum,
          field: "product_id",
          message: `"${product.brandName}" is not flagged as a DRAP controlled drug.`,
        });
        rowBad = true;
      }
      if (!batchNo) {
        errors.push({ row: rowNum, field: "batch_no", message: "Batch number is required." });
        rowBad = true;
      }
      if (!isValidIsoDate(expiryDate)) {
        errors.push({
          row: rowNum,
          field: "expiry_date",
          message: "Expiry date must be YYYY-MM-DD format.",
        });
        rowBad = true;
      } else if (expiryDate < today) {
        errors.push({
          row: rowNum,
          field: "expiry_date",
          message: "Opening controlled drug batch cannot already be expired.",
        });
        rowBad = true;
      }
      if (!Number.isInteger(openingQty) || openingQty <= 0) {
        errors.push({
          row: rowNum,
          field: "opening_qty_smallest",
          message: "Opening quantity must be a positive integer.",
        });
        rowBad = true;
      }
      if (!Number.isFinite(purchaseRate) || purchaseRate < 0) {
        errors.push({
          row: rowNum,
          field: "purchase_rate",
          message: "Purchase rate must be non-negative.",
        });
        rowBad = true;
      }
      if (mrp !== undefined && (!Number.isFinite(mrp) || mrp < 0)) {
        errors.push({ row: rowNum, field: "mrp", message: "MRP must be non-negative." });
        rowBad = true;
      }

      if (!rowBad && product) {
        validRows.push({
          productId: product.id,
          batchNo,
          expiryDate,
          openingQtySmallest: openingQty,
          purchaseRate,
          mrp,
          notes,
        });
      }
      if (previewRows.length < 50) {
        previewRows.push({
          row: rowNum,
          product: product?.brandName || brandNameRaw || productIdRaw,
          batchNo,
          expiryDate,
          openingQtySmallest: openingQty,
          status: rowBad ? "error" : "valid",
        });
      }
    });

    if (mode === "import") {
      if (errors.length > 0) {
        return NextResponse.json(
          {
            ok: false,
            mode,
            type,
            totalRows: rawRows.length,
            validCount: validRows.length,
            importedCount: 0,
            errorCount: errors.length,
            errors,
            errorCsv: buildErrorCsv(errors),
            previewRows,
            error: "Import aborted — fix controlled drug row errors before committing.",
          },
          { status: 400 }
        );
      }

      const result = importControlledOpeningMigration(validRows, {
        id: authCtx.ctx.user.id,
        pharmacistLicenseNo: authCtx.ctx.user.pharmacistLicenseNo,
      });

      appendAuditLog({
        userId: authCtx.ctx.user.id,
        username: authCtx.ctx.user.username,
        role: authCtx.ctx.user.role,
        action: "MIGRATION_CONTROLLED_OPENING_IMPORTED",
        entityType: "controlled_drug_register",
        entityId: "opening_import",
        newValue: result,
        reason: `Recorded ${result.importedCount} controlled drug opening balance entry(ies)`,
      });

      return NextResponse.json({
        ok: true,
        mode,
        type,
        totalRows: rawRows.length,
        validCount: validRows.length,
        importedCount: result.importedCount,
        errorCount: 0,
        errors: [],
        errorCsv: "",
        previewRows,
      });
    }

    return NextResponse.json({
      ok: errors.length === 0,
      mode,
      type,
      totalRows: rawRows.length,
      validCount: validRows.length,
      importedCount: 0,
      errorCount: errors.length,
      errors,
      errorCsv: buildErrorCsv(errors),
      previewRows,
    });
  }

  // Customers import
  const validRows: Array<{
    name: string;
    phone: string;
    creditLimit: number;
    regularMedsNotes?: string | null;
  }> = [];
  const seenFilePhones = new Set<string>();

  rawRows.forEach((r, idx) => {
    const rowNum = idx + 2;
    const name = (r.name || r.customer_name || "").trim();
    const phone = (r.phone || "").trim();
    const creditLimit =
      r.credit_limit === "" || r.credit_limit === undefined ? 0 : Number(r.credit_limit);
    const regularMedsNotes = (r.regular_meds_notes || r.notes || "").trim() || null;

    let rowBad = false;
    if (name.length < 2) {
      errors.push({ row: rowNum, field: "name", message: "Customer name is required (min 2 chars)." });
      rowBad = true;
    }
    const normPhone = normalizePhoneNumber(phone);
    if (normPhone.length < 7) {
      errors.push({ row: rowNum, field: "phone", message: "Valid phone number is required." });
      rowBad = true;
    } else if (seenFilePhones.has(normPhone)) {
      errors.push({
        row: rowNum,
        field: "phone",
        message: "Duplicate phone number within the same import file.",
      });
      rowBad = true;
    } else {
      seenFilePhones.add(normPhone);
    }
    if (!Number.isFinite(creditLimit) || creditLimit < 0) {
      errors.push({
        row: rowNum,
        field: "credit_limit",
        message: "Credit limit must be a non-negative number.",
      });
      rowBad = true;
    }

    if (!rowBad) {
      validRows.push({ name, phone, creditLimit, regularMedsNotes });
    }
    if (previewRows.length < 50) {
      previewRows.push({
        row: rowNum,
        name,
        phone,
        creditLimit,
        status: rowBad ? "error" : "valid",
      });
    }
  });

  if (mode === "import") {
    if (errors.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          mode,
          type,
          totalRows: rawRows.length,
          validCount: validRows.length,
          importedCount: 0,
          errorCount: errors.length,
          errors,
          errorCsv: buildErrorCsv(errors),
          previewRows,
          error: "Import aborted — fix customer row errors before committing.",
        },
        { status: 400 }
      );
    }

    const result = importCustomersMigration(validRows);
    appendAuditLog({
      userId: authCtx.ctx.user.id,
      username: authCtx.ctx.user.username,
      role: authCtx.ctx.user.role,
      action: "MIGRATION_CUSTOMERS_IMPORTED",
      entityType: "migration",
      entityId: "customers",
      newValue: result,
      reason: `Imported ${result.importedCount} customer record(s) (duplicates skipped)`,
    });

    return NextResponse.json({
      ok: true,
      mode,
      type,
      totalRows: rawRows.length,
      validCount: validRows.length,
      importedCount: result.importedCount,
      errorCount: 0,
      errors: [],
      errorCsv: "",
      previewRows,
    });
  }

  return NextResponse.json({
    ok: errors.length === 0,
    mode,
    type,
    totalRows: rawRows.length,
    validCount: validRows.length,
    importedCount: 0,
    errorCount: errors.length,
    errors,
    errorCsv: buildErrorCsv(errors),
    previewRows,
  });
}
