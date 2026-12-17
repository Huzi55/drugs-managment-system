import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  createBatchRecord,
  createProductRecord,
  findOrCreateSupplierByName,
  isBarcodeTaken,
  validateProductPrices,
} from "@/db/store";
import { requireAuth, requirePermission } from "@/lib/auth";
import { getDaysUntilExpiry } from "@/lib/inventory";

const TEMPLATE_COLUMNS = [
  "brand_name",
  "generic_formula",
  "strength",
  "dosage_form",
  "manufacturer",
  "category",
  "strip_size",
  "box_size",
  "mrp",
  "box_price",
  "strip_price",
  "loose_allowed",
  "is_controlled",
  "drap_schedule",
  "rx_required",
  "barcodes",
  "reorder_level",
  "batch_no",
  "expiry_date",
  "qty_smallest_unit",
  "purchase_rate",
  "supplier_name",
] as const;

const SAMPLE_ROW = {
  brand_name: "Calpol 120mg/5ml",
  generic_formula: "Paracetamol",
  strength: "120mg/5ml",
  dosage_form: "Syrup",
  manufacturer: "GSK Pakistan",
  category: "Pediatric Analgesic",
  strip_size: 1,
  box_size: 1,
  mrp: 135,
  box_price: 135,
  strip_price: 135,
  loose_allowed: "false",
  is_controlled: "false",
  drap_schedule: "",
  rx_required: "false",
  barcodes: "8964009900011",
  reorder_level: 10,
  batch_no: "CAL-26A",
  expiry_date: "2027-09-30",
  qty_smallest_unit: 24,
  purchase_rate: 112,
  supplier_name: "Muller & Phipps (M&P) Distributors",
};

function parseCsvText(csvText: string): Record<string, string>[] {
  const lines: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];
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
  const headers = lines[0].map((h) => h.trim().toLowerCase());
  return lines.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((header, idx) => {
      obj[header] = cols[idx] ?? "";
    });
    return obj;
  });
}

function toBool(val: unknown, fallback = false): boolean {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const clean = val.trim().toLowerCase();
    if (["true", "1", "yes", "y"].includes(clean)) return true;
    if (["false", "0", "no", "n"].includes(clean)) return false;
  }
  if (typeof val === "number") return val !== 0;
  return fallback;
}

function cellToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === "object" && "text" in val) return String(val.text ?? "");
  return String(val).trim();
}

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format") === "csv" ? "csv" : "xlsx";

  if (format === "csv") {
    const headerLine = TEMPLATE_COLUMNS.join(",");
    const sampleLine = TEMPLATE_COLUMNS.map((k) => {
      const v = String(SAMPLE_ROW[k]);
      return v.includes(",") ? `"${v}"` : v;
    }).join(",");
    const csv = `${headerLine}\n${sampleLine}\n`;
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="pharmacy-products-template.csv"',
      },
    });
  }

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Products_Template");
  sheet.columns = TEMPLATE_COLUMNS.map((col) => ({
    header: col,
    key: col,
    width: Math.max(15, col.length + 4),
  }));
  sheet.addRow(SAMPLE_ROW);
  sheet.getRow(1).font = { bold: true };

  const buffer = await workbook.xlsx.writeBuffer();
  return new NextResponse(Buffer.from(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="pharmacy-products-template.xlsx"',
    },
  });
}

export async function POST(req: NextRequest) {
  const guard = requirePermission(req, "inventory.manage_products");
  if (!guard.ok) return guard.response;

  const contentType = req.headers.get("content-type") || "";
  if (!contentType.includes("multipart/form-data")) {
    return NextResponse.json({ error: "Expected multipart/form-data upload." }, { status: 400 });
  }

  const formData = await req.formData();
  const file = formData.get("file");
  const mode = formData.get("mode") === "import" ? "import" : "preview";

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Uploaded file is required." }, { status: 400 });
  }

  const fileName = file.name.toLowerCase();
  let rawRows: Record<string, string>[] = [];

  try {
    if (fileName.endsWith(".csv")) {
      const text = await file.text();
      rawRows = parseCsvText(text);
    } else if (fileName.endsWith(".xlsx")) {
      const arrayBuf = await file.arrayBuffer();
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(arrayBuf);
      const sheet = workbook.worksheets[0];
      if (!sheet) {
        return NextResponse.json({ error: "Excel workbook has no worksheets." }, { status: 400 });
      }
      const headers: string[] = [];
      sheet.getRow(1).eachCell((cell, colNumber) => {
        headers[colNumber - 1] = cellToString(cell.value).toLowerCase();
      });
      sheet.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;
        const obj: Record<string, string> = {};
        let hasAny = false;
        headers.forEach((h, idx) => {
          if (!h) return;
          const val = cellToString(row.getCell(idx + 1).value);
          if (val) hasAny = true;
          obj[h] = val;
        });
        if (hasAny) rawRows.push(obj);
      });
    } else {
      return NextResponse.json(
        { error: "Unsupported file format. Please upload .xlsx or .csv." },
        { status: 400 }
      );
    }
  } catch {
    return NextResponse.json({ error: "Failed to parse uploaded spreadsheet." }, { status: 400 });
  }

  if (rawRows.length === 0) {
    return NextResponse.json({ error: "No data rows found in uploaded file." }, { status: 400 });
  }

  const errors: Array<{ row: number; field: string; message: string }> = [];
  const seenBarcodesInFile = new Set<string>();

  interface ValidImportRow {
    rowNumber: number;
    brandName: string;
    genericFormula: string;
    strength: string;
    dosageForm: string;
    manufacturer: string;
    category: string;
    stripSize: number;
    boxSize: number;
    mrp: number;
    boxPrice: number;
    stripPrice: number;
    looseAllowed: boolean;
    isControlled: boolean;
    drapSchedule: string | null;
    rxRequired: boolean;
    barcodes: string[];
    reorderLevel: number;
    batchNo: string;
    expiryDate: string;
    qtySmallestUnit: number;
    purchaseRate: number;
    supplierName: string;
  }

  const validRows: ValidImportRow[] = [];

  rawRows.forEach((r, idx) => {
    const rowNumber = idx + 2; // 1-indexed header + row
    let rowHasError = false;
    const addErr = (field: string, message: string) => {
      rowHasError = true;
      errors.push({ row: rowNumber, field, message });
    };

    const brandName = (r.brand_name || "").trim();
    const genericFormula = (r.generic_formula || "").trim();
    const strength = (r.strength || "").trim();
    const dosageForm = (r.dosage_form || "").trim();
    const manufacturer = (r.manufacturer || "").trim();
    const category = (r.category || "").trim();

    if (!brandName) addErr("brand_name", "Brand name is required.");
    if (!genericFormula) addErr("generic_formula", "Generic formula is required.");
    if (!strength) addErr("strength", "Strength is required.");
    if (!dosageForm) addErr("dosage_form", "Dosage form is required.");
    if (!manufacturer) addErr("manufacturer", "Manufacturer is required.");
    if (!category) addErr("category", "Category is required.");

    const stripSize = Number(r.strip_size || 1);
    const boxSize = Number(r.box_size || 1);
    const mrp = Number(r.mrp);
    const boxPrice = Number(r.box_price || r.mrp);
    const stripPrice = Number(r.strip_price || r.mrp);
    const reorderLevel = Number(r.reorder_level || 20);

    if (!Number.isInteger(stripSize) || stripSize < 1) {
      addErr("strip_size", "Strip size must be a positive integer.");
    }
    if (!Number.isInteger(boxSize) || boxSize < 1) {
      addErr("box_size", "Box size must be a positive integer.");
    }

    const priceError = validateProductPrices({ mrp, boxPrice, stripPrice, boxSize, stripSize });
    if (priceError) {
      addErr("mrp/price", priceError);
    }

    const barcodes = (r.barcodes || "")
      .split(/[;|,]/)
      .map((b) => b.trim())
      .filter(Boolean);

    for (const bc of barcodes) {
      if (isBarcodeTaken(bc)) {
        addErr("barcodes", `Barcode '${bc}' already exists in Product Master.`);
      } else if (seenBarcodesInFile.has(bc)) {
        addErr("barcodes", `Duplicate barcode '${bc}' within uploaded file.`);
      } else {
        seenBarcodesInFile.add(bc);
      }
    }

    const batchNo = (r.batch_no || "").trim();
    const expiryDate = (r.expiry_date || "").trim();
    const qtySmallestUnit = r.qty_smallest_unit ? Number(r.qty_smallest_unit) : 0;
    const purchaseRate = r.purchase_rate ? Number(r.purchase_rate) : 0;
    const supplierName = (r.supplier_name || "").trim();

    if (batchNo || qtySmallestUnit > 0 || expiryDate) {
      if (!batchNo) addErr("batch_no", "Batch No. is required when opening stock is provided.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
        addErr("expiry_date", "Expiry date must use YYYY-MM-DD format.");
      } else if (getDaysUntilExpiry(expiryDate) <= 0) {
        addErr("expiry_date", "Expired batches cannot be imported as opening sellable stock.");
      }
      if (!Number.isInteger(qtySmallestUnit) || qtySmallestUnit < 0) {
        addErr("qty_smallest_unit", "Opening quantity must be a non-negative integer.");
      }
      if (!Number.isFinite(purchaseRate) || purchaseRate < 0) {
        addErr("purchase_rate", "Purchase rate must be a non-negative number.");
      }
    }

    if (!rowHasError) {
      validRows.push({
        rowNumber,
        brandName,
        genericFormula,
        strength,
        dosageForm,
        manufacturer,
        category,
        stripSize,
        boxSize,
        mrp,
        boxPrice,
        stripPrice,
        looseAllowed: toBool(r.loose_allowed, true),
        isControlled: toBool(r.is_controlled, false),
        drapSchedule: (r.drap_schedule || "").trim() || null,
        rxRequired: toBool(r.rx_required, false),
        barcodes,
        reorderLevel: Number.isFinite(reorderLevel) && reorderLevel >= 0 ? Math.floor(reorderLevel) : 20,
        batchNo,
        expiryDate,
        qtySmallestUnit: Number.isFinite(qtySmallestUnit) ? Math.floor(qtySmallestUnit) : 0,
        purchaseRate: Number.isFinite(purchaseRate) ? purchaseRate : 0,
        supplierName,
      });
    }
  });

  const errorCsvLines = [
    "row,field,error",
    ...errors.map((e) => `${e.row},"${e.field}","${e.message.replace(/"/g, '""')}"`),
  ];
  const errorCsv = errors.length > 0 ? errorCsvLines.join("\n") : "";

  if (mode === "preview") {
    return NextResponse.json({
      mode: "preview",
      totalRows: rawRows.length,
      validCount: validRows.length,
      errorCount: errors.length,
      errors,
      errorCsv,
      previewRows: validRows.slice(0, 20),
    });
  }

  // Execute import for valid rows
  let importedCount = 0;
  for (const row of validRows) {
    const product = createProductRecord({
      brandName: row.brandName,
      genericFormula: row.genericFormula,
      strength: row.strength,
      dosageForm: row.dosageForm,
      manufacturer: row.manufacturer,
      category: row.category,
      stripSize: row.stripSize,
      boxSize: row.boxSize,
      mrp: row.mrp,
      boxPrice: row.boxPrice,
      stripPrice: row.stripPrice,
      looseAllowed: row.looseAllowed,
      isControlled: row.isControlled,
      drapSchedule: row.drapSchedule,
      rxRequired: row.rxRequired,
      reorderLevel: row.reorderLevel,
      reorderQty: Math.max(row.reorderLevel * 2, row.boxSize),
      barcodes: row.barcodes,
    });

    if (row.batchNo && row.qtySmallestUnit > 0) {
      const supplier = row.supplierName ? findOrCreateSupplierByName(row.supplierName) : null;
      createBatchRecord({
        productId: product.id,
        batchNo: row.batchNo,
        expiryDate: row.expiryDate,
        purchaseRate: row.purchaseRate,
        bonusAdjustedCost: row.purchaseRate,
        mrp: row.mrp,
        qtySmallestUnit: row.qtySmallestUnit,
        supplierId: supplier?.id || null,
      });
    }
    importedCount++;
  }

  appendAuditLog({
    userId: guard.ctx.user.id,
    username: guard.ctx.user.username,
    role: guard.ctx.user.role,
    action: "PRODUCTS_BULK_IMPORTED",
    entityType: "product",
    entityId: "bulk_import",
    newValue: {
      fileName: file.name,
      totalRows: rawRows.length,
      importedCount,
      errorCount: errors.length,
    },
    reason: `Bulk imported ${importedCount} products from ${file.name}`,
  });

  return NextResponse.json({
    mode: "import",
    totalRows: rawRows.length,
    validCount: validRows.length,
    importedCount,
    errorCount: errors.length,
    errors,
    errorCsv,
  });
}
