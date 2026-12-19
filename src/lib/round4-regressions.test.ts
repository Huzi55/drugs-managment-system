import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ExcelJS from "exceljs";
import { NextRequest } from "next/server";

import { closeSqliteConnection } from "../db/sqlite";
import {
  findUserByUsername,
  getFullDataExportSheets,
  getFullStoreSnapshot,
  importProductsMigration,
  listBackupsState,
  listProducts,
  toPublicUser,
} from "../db/store";
import { signSessionToken } from "./auth";
import {
  decryptStoreBackup,
  encryptStoreBackup,
  getServerBackupSecret,
} from "./backup-crypto";
import { validateStrongPassword } from "./password-policy";
import { buildFullDataExportWorkbook } from "./reports-excel";
import { clearRuntimeSecretCache } from "./runtime-secrets";
import { POST as backupsPost } from "../app/api/backups/route";

function withTempDataDir<T>(fn: (dir: string) => T | Promise<T>): Promise<T> {
  const prevDataDir = process.env.DATA_DIR;
  const prevDatabaseUrl = process.env.DATABASE_URL;
  const prevBackupKey = process.env.BACKUP_ENCRYPTION_KEY;
  const prevSessionSecret = process.env.SESSION_SECRET;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "medcore-round4-"));

  const cleanup = () => {
    closeSqliteConnection();
    clearRuntimeSecretCache();
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    if (prevDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDatabaseUrl;
    if (prevBackupKey === undefined) delete process.env.BACKUP_ENCRYPTION_KEY;
    else process.env.BACKUP_ENCRYPTION_KEY = prevBackupKey;
    if (prevSessionSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSessionSecret;
    fs.rmSync(tempDir, { recursive: true, force: true });
  };

  process.env.DATA_DIR = tempDir;
  delete process.env.DATABASE_URL;
  delete process.env.BACKUP_ENCRYPTION_KEY;
  delete process.env.SESSION_SECRET;
  closeSqliteConnection();
  clearRuntimeSecretCache();

  return Promise.resolve()
    .then(() => fn(tempDir))
    .finally(cleanup);
}

test("Round 4.1: decryptStoreBackup decrypts a server-mode backup using explicit recoveryKey on a fresh PC", async () => {
  await withTempDataDir(() => {
    // Original PC creates a server-mode encrypted backup (like ensureDailyAutoBackup)
    const originalRecoveryKey = getServerBackupSecret();
    assert.ok(originalRecoveryKey.length >= 32);

    const snapshot = getFullStoreSnapshot();
    const { bundle, serialized } = encryptStoreBackup(snapshot);
    assert.equal(bundle.keyMode, "server");

    // Simulate a brand-new PC with a completely different DATA_DIR / .secrets.json
    const newPcDir = fs.mkdtempSync(path.join(os.tmpdir(), "medcore-round4-newpc-"));
    const oldDataDir = process.env.DATA_DIR;
    try {
      process.env.DATA_DIR = newPcDir;
      clearRuntimeSecretCache();
      const newPcSecret = getServerBackupSecret();
      assert.notEqual(newPcSecret, originalRecoveryKey);

      // Without recoveryKey, new PC cannot decrypt the original server-mode backup
      assert.throws(() => decryptStoreBackup(serialized), /DECRYPTION_FAILED/);

      // With the exported recoveryKey, new PC decrypts and verifies checksum cleanly
      const decrypted = decryptStoreBackup(serialized, undefined, originalRecoveryKey);
      assert.equal(decrypted.counts.users, snapshot.users.length);
      assert.equal(decrypted.counts.products, snapshot.products.length);
    } finally {
      process.env.DATA_DIR = oldDataDir;
      clearRuntimeSecretCache();
      fs.rmSync(newPcDir, { recursive: true, force: true });
    }
  });
});

test("Round 4.2: full data export includes Customers, Supplier_Ledger, Customer_Ledger, Sale_Items, Sale_Returns and masks CostSnapshot for non-owners", async () => {
  await withTempDataDir(async () => {
    const ownerSheets = getFullDataExportSheets("owner");
    const adminSheets = getFullDataExportSheets("admin", {
      "system.admin": true,
      "reports.profit_cost": false,
    });

    for (const key of [
      "products",
      "batches",
      "suppliers",
      "customers",
      "purchases",
      "sales",
      "saleItems",
      "saleReturns",
      "supplierLedger",
      "customerLedger",
      "controlledRegister",
      "auditLogs",
    ] as const) {
      assert.ok(Array.isArray(ownerSheets[key]), `Missing sheet array: ${key}`);
    }

    if (ownerSheets.saleItems.length > 0) {
      assert.ok("CostSnapshot" in ownerSheets.saleItems[0]);
      assert.equal("CostSnapshot" in adminSheets.saleItems[0], false);
    }

    // Verify formula injection risk gets sanitized when built into xlsx
    const injectedSheets = {
      ...ownerSheets,
      customers: [
        {
          ID: "cust-test",
          Name: "=SUM(1,2)",
          Phone: "03001234567",
        },
      ],
    };
    const buffer = await buildFullDataExportWorkbook(injectedSheets);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);

    const expectedNames = [
      "Products",
      "Batches",
      "Suppliers",
      "Customers",
      "Purchases",
      "Sales",
      "Sale_Items",
      "Sale_Returns",
      "Supplier_Ledger",
      "Customer_Ledger",
      "Controlled_Register",
      "Audit_Logs",
    ];
    assert.deepEqual(
      wb.worksheets.map((ws) => ws.name),
      expectedNames
    );

    const custSheet = wb.getWorksheet("Customers");
    assert.ok(custSheet);
    assert.equal(custSheet.getRow(2).getCell(2).value, "'=SUM(1,2)");
  });
});

test("Round 4.3: importProductsMigration preserves searchAliases and defaults to null when omitted", async () => {
  await withTempDataDir(() => {
    const result = importProductsMigration([
      {
        brandName: "Round4 Alias Med",
        genericFormula: "Paracetamol",
        strength: "500mg",
        dosageForm: "Tablet",
        manufacturer: "Test Pharma",
        category: "Analgesic",
        stripSize: 10,
        boxSize: 10,
        mrp: 100,
        boxPrice: 100,
        stripPrice: 100,
        looseAllowed: true,
        isControlled: false,
        drapSchedule: null,
        rxRequired: false,
        barcodes: ["8964004400011"],
        reorderLevel: 10,
        batchNo: "R4-A1",
        expiryDate: "2028-12-31",
        qtySmallestUnit: 50,
        purchaseRate: 70,
        supplierName: "Test Supplier",
        searchAliases: "bukhar, dard, بخار",
      },
      {
        brandName: "Round4 NoAlias Med",
        genericFormula: "Ibuprofen",
        strength: "400mg",
        dosageForm: "Tablet",
        manufacturer: "Test Pharma",
        category: "Analgesic",
        stripSize: 10,
        boxSize: 10,
        mrp: 120,
        boxPrice: 120,
        stripPrice: 120,
        looseAllowed: true,
        isControlled: false,
        drapSchedule: null,
        rxRequired: false,
        barcodes: ["8964004400022"],
        reorderLevel: 10,
        batchNo: "",
        expiryDate: "",
        qtySmallestUnit: 0,
        purchaseRate: 0,
        supplierName: "",
      },
    ]);

    assert.equal(result.importedCount, 2);

    const byAlias = listProducts({ search: "بخار" });
    assert.ok(byAlias.some((p) => p.brandName === "Round4 Alias Med"));

    const omitted = listProducts({ search: "Round4 NoAlias Med" });
    assert.equal(omitted.length, 1);
    assert.equal(omitted[0].searchAliases, null);

    const routeSource = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/products/import/route.ts"),
      "utf8"
    );
    assert.ok(routeSource.includes('"search_aliases"'));
  });
});

test("Round 4.4: shared validateStrongPassword enforces 8+ chars with letters and numbers", () => {
  assert.equal(validateStrongPassword("MedCore1"), null);
  assert.equal(validateStrongPassword("Str0ng!Pass#2026"), null);

  assert.ok(validateStrongPassword("Ab1"));
  assert.ok(validateStrongPassword("Short7a"));
  assert.ok(validateStrongPassword("OnlyLettersHere"));
  assert.ok(validateStrongPassword("1234567890"));
  assert.ok(validateStrongPassword(""));
  assert.ok(validateStrongPassword(null));

  const usersRouteSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/users/route.ts"),
    "utf8"
  );
  assert.ok(usersRouteSrc.includes("validateStrongPassword(password)"));
  assert.ok(usersRouteSrc.includes("validateStrongPassword(newPassword)"));
});

test("Round 4.5: POST /api/backups refuses manual cloud backup with HTTP 400 when BACKUP_CLOUD_ENDPOINT is unset", async () => {
  await withTempDataDir(async () => {
    const prevEndpoint = process.env.BACKUP_CLOUD_ENDPOINT;
    delete process.env.BACKUP_CLOUD_ENDPOINT;
    try {
      const owner = findUserByUsername("owner");
      assert.ok(owner);
      const { token } = signSessionToken(toPublicUser(owner));

      const beforeCloudCount = listBackupsState().backups.filter(
        (b) => b.backupType === "cloud" && b.status === "success"
      ).length;

      const req = new NextRequest("http://localhost:3000/api/backups", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: "create", backupType: "cloud" }),
      });

      const res = await backupsPost(req);
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.cloudConfigured, false);
      assert.match(String(data.error || ""), /BACKUP_CLOUD_ENDPOINT/);

      const afterCloudCount = listBackupsState().backups.filter(
        (b) => b.backupType === "cloud" && b.status === "success"
      ).length;
      assert.equal(
        afterCloudCount,
        beforeCloudCount,
        "Unconfigured cloud backup must never log a fake success record"
      );
    } finally {
      if (prevEndpoint !== undefined) {
        process.env.BACKUP_CLOUD_ENDPOINT = prevEndpoint;
      }
    }
  });
});
