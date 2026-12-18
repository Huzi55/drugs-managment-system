import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { NextRequest } from "next/server";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pharmacy-r3-"));
process.env.DATA_DIR = tmpDir;
delete process.env.DATABASE_URL;

import * as store from "@/db/store";
import { signSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { translations } from "@/lib/i18n";
import { PATCH as settingsPatch } from "@/app/api/settings/route";
import { POST as supplierPaymentPost } from "@/app/api/suppliers/payments/route";

test.after(() => {
  store.closeSqliteConnection();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function makeAuthedRequest(
  url: string,
  username: string,
  init?: ConstructorParameters<typeof NextRequest>[1]
): NextRequest {
  const user = store.findUserByUsername(username);
  assert.ok(user, `Missing seeded user ${username}`);
  const { token } = signSessionToken(store.toPublicUser(user));
  const headers = new Headers(init?.headers);
  headers.set("cookie", `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`);
  if (init?.method && init.method !== "GET" && init.method !== "HEAD") {
    const parsedUrl = new URL(url);
    headers.set("origin", parsedUrl.origin);
    headers.set("host", parsedUrl.host);
  }
  return new NextRequest(url, { ...init, headers });
}

function collectKeyPaths(obj: Record<string, unknown>, prefix = ""): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const keyPath = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      out.push(...collectKeyPaths(v as Record<string, unknown>, keyPath));
    } else {
      out.push(keyPath);
    }
  }
  return out.sort();
}

function getAtPath(obj: Record<string, unknown>, keyPath: string): unknown {
  return keyPath.split(".").reduce<unknown>((acc, part) => {
    if (acc && typeof acc === "object") {
      return (acc as Record<string, unknown>)[part];
    }
    return undefined;
  }, obj);
}

test("1. importSuppliersMigration records opening balances as debit (positive payable) for new and existing suppliers", () => {
  const owner = store.findUserByUsername("owner");
  assert.ok(owner);

  const refSupplier = store.createSupplierRecord({
    name: "Reference Pharma R3",
    phone: "03001112233",
    address: "Lahore",
    creditDays: 30,
    expiryReturnDays: 60,
    openingBalance: 10000,
  });

  const firstImport = store.importSuppliersMigration(
    [
      {
        name: "Migrated Distro R3",
        phone: "03002223344",
        address: "Karachi",
        creditDays: 30,
        expiryReturnDays: 60,
        openingBalance: 5000,
      },
    ],
    owner.id
  );
  assert.equal(firstImport.createdCount, 1);

  const secondImport = store.importSuppliersMigration(
    [
      {
        name: "Migrated Distro R3",
        phone: "03002223344",
        address: "Karachi",
        creditDays: 45,
        expiryReturnDays: 60,
        openingBalance: 2500,
      },
    ],
    owner.id
  );
  assert.equal(secondImport.updatedCount, 1);

  const migrated = store.listSuppliers().find((s) => s.name === "Migrated Distro R3");
  assert.ok(migrated);
  assert.equal(migrated.currentBalance, 7500);
  assert.equal(migrated.openingBalance, 7500);

  const refLedger = store.getSupplierLedgerAndReminders(refSupplier.id);
  assert.equal(refLedger.ledger.length, 1);
  assert.equal(refLedger.ledger[0].debit, 10000);
  assert.equal(refLedger.ledger[0].credit, 0);
  assert.equal(refLedger.ledger[0].runningBalance, 10000);

  const migLedger = store.getSupplierLedgerAndReminders(migrated.id);
  assert.equal(migLedger.ledger.length, 2);
  for (const entry of migLedger.ledger) {
    assert.ok(entry.debit > 0, "Expected opening migration entry debit > 0");
    assert.equal(entry.credit, 0, "Expected opening migration entry credit === 0");
    assert.ok(entry.runningBalance > 0, "Expected positive running balance in supplier ledger");
  }
  // getSupplierLedgerAndReminders returns entries newest-first
  assert.equal(migLedger.ledger[0].runningBalance, 7500);
});

test("2. recordSupplierPayment and POST /api/suppliers/payments reject zero-balance and overpayments", async () => {
  const zeroSup = store.createSupplierRecord({
    name: "Zero Balance Supplier R3",
    phone: "03004445566",
    creditDays: 15,
    expiryReturnDays: 30,
    openingBalance: 0,
  });

  assert.throws(
    () =>
      store.recordSupplierPayment({
        supplierId: zeroSup.id,
        amount: 100,
        paymentMethod: "cash",
        paymentDate: "2026-12-18",
      }),
    /SUPPLIER_NO_PAYABLE_BALANCE/
  );

  const zeroRes = await supplierPaymentPost(
    makeAuthedRequest("http://localhost:3000/api/suppliers/payments", "owner", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        supplierId: zeroSup.id,
        amount: 100,
        paymentMethod: "cash",
        paymentDate: "2026-12-18",
      }),
    })
  );
  assert.equal(zeroRes.status, 400);

  const owedSup = store.createSupplierRecord({
    name: "Owed Supplier R3",
    phone: "03005556677",
    creditDays: 30,
    expiryReturnDays: 60,
    openingBalance: 1000,
  });

  assert.throws(
    () =>
      store.recordSupplierPayment({
        supplierId: owedSup.id,
        amount: 1000.01,
        paymentMethod: "bank",
        paymentDate: "2026-12-18",
      }),
    /PAYMENT_EXCEEDS_BALANCE/
  );

  const overRes = await supplierPaymentPost(
    makeAuthedRequest("http://localhost:3000/api/suppliers/payments", "owner", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        supplierId: owedSup.id,
        amount: 1500,
        paymentMethod: "cash",
        paymentDate: "2026-12-18",
      }),
    })
  );
  assert.equal(overRes.status, 400);

  const afterReject = store.listSuppliers().find((s) => s.id === owedSup.id);
  assert.equal(afterReject?.currentBalance, 1000);

  const exactResult = store.recordSupplierPayment({
    supplierId: owedSup.id,
    amount: 1000,
    paymentMethod: "cash",
    paymentDate: "2026-12-18",
  });
  assert.equal(exactResult.newSupplierBalance, 0);
});

test("3. updateSettingsRecord and PATCH /api/settings enforce followupExpiryAlertDays < primaryExpiryAlertDays", async () => {
  const original = store.getSettings();

  assert.throws(
    () =>
      store.updateSettingsRecord({
        primaryExpiryAlertDays: 30,
        followupExpiryAlertDays: 60,
      }),
    /INVALID_EXPIRY_ALERT_ORDER/
  );
  assert.throws(
    () =>
      store.updateSettingsRecord({
        primaryExpiryAlertDays: 45,
        followupExpiryAlertDays: 45,
      }),
    /INVALID_EXPIRY_ALERT_ORDER/
  );

  const resBoth = await settingsPatch(
    makeAuthedRequest("http://localhost:3000/api/settings", "owner", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        primaryExpiryAlertDays: 30,
        followupExpiryAlertDays: 60,
      }),
    })
  );
  assert.equal(resBoth.status, 400);

  const resValid = await settingsPatch(
    makeAuthedRequest("http://localhost:3000/api/settings", "owner", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        primaryExpiryAlertDays: 60,
        followupExpiryAlertDays: 20,
      }),
    })
  );
  assert.equal(resValid.status, 200);

  const resSingle = await settingsPatch(
    makeAuthedRequest("http://localhost:3000/api/settings", "owner", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        followupExpiryAlertDays: 60,
      }),
    })
  );
  assert.equal(resSingle.status, 400);

  store.updateSettingsRecord({
    primaryExpiryAlertDays: original.primaryExpiryAlertDays,
    followupExpiryAlertDays: original.followupExpiryAlertDays,
  });
});

test("4. i18n EN and UR dictionaries maintain exact key-set parity and non-empty strings", () => {
  const enKeys = collectKeyPaths(translations.en as unknown as Record<string, unknown>);
  const urKeys = collectKeyPaths(translations.ur as unknown as Record<string, unknown>);
  assert.deepEqual(enKeys, urKeys, "EN and UR translation key trees must match identically");

  for (const keyPath of enKeys) {
    const enVal = getAtPath(translations.en as unknown as Record<string, unknown>, keyPath);
    const urVal = getAtPath(translations.ur as unknown as Record<string, unknown>, keyPath);
    assert.equal(typeof enVal, "string", `EN key ${keyPath} must be a string`);
    assert.equal(typeof urVal, "string", `UR key ${keyPath} must be a string`);
    assert.ok((enVal as string).trim().length > 0, `EN key ${keyPath} must be non-empty`);
    assert.ok((urVal as string).trim().length > 0, `UR key ${keyPath} must be non-empty`);
  }
});

test("5. ThermalReceipt, ShiftsView, and client permission guards match Round 3 requirements", () => {
  const root = process.cwd();
  const receiptSrc = fs.readFileSync(
    path.join(root, "src/components/ThermalReceipt.tsx"),
    "utf8"
  );
  assert.equal(
    receiptSrc.includes('language === "ur" || true'),
    false,
    "ThermalReceipt must not force Urdu footer with || true"
  );

  const shiftsSrc = fs.readFileSync(path.join(root, "src/components/ShiftsView.tsx"), "utf8");
  assert.ok(
    shiftsSrc.includes("creditRepaymentsCashTotal"),
    "ShiftsView must display creditRepaymentsCashTotal"
  );

  const workspaceSrc = fs.readFileSync(
    path.join(root, "src/components/WorkspaceShell.tsx"),
    "utf8"
  );
  assert.ok(workspaceSrc.includes('can("pos.controlled_drug_sale")'));
  assert.ok(workspaceSrc.includes('can("system.admin")'));
  assert.equal(workspaceSrc.includes('user.role === "owner" || user.role === "admin"'), false);

  const returnsSrc = fs.readFileSync(
    path.join(root, "src/components/ReturnsView.tsx"),
    "utf8"
  );
  assert.ok(returnsSrc.includes('can("pos.billing")'));
  assert.ok(returnsSrc.includes('can("pos.process_return")'));
  assert.equal(returnsSrc.includes('user.role === "cashier"'), false);

  const invSrc = fs.readFileSync(
    path.join(root, "src/components/InventoryView.tsx"),
    "utf8"
  );
  assert.ok(invSrc.includes('can("inventory.adjust_stock")'));
  assert.ok(invSrc.includes('can("purchases.manage")'));
  assert.equal(invSrc.includes('user?.role === "pharmacist"'), false);

  const posSrc = fs.readFileSync(path.join(root, "src/components/PosView.tsx"), "utf8");
  assert.ok(posSrc.includes('can("pos.controlled_drug_sale")'));
  assert.ok(posSrc.includes('can("pos.discount_within_limit")'));
  assert.ok(posSrc.includes('can("pos.discount_over_limit")'));
  assert.ok(posSrc.includes('can("pos.void_bill")'));
  assert.equal(posSrc.includes('user?.role === "cashier"'), false);
  assert.equal(posSrc.includes('user.role === "cashier"'), false);
});
