import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import {
  DEFAULT_OWNER_PIN,
  getDemoAccountsForClient,
  isDemoModeEnabled,
} from "./security-config";
import {
  detectDefaultCredentials,
  findUserByUsername,
  updateOwnerPin,
  updateUserPassword,
} from "../db/store";
import { closeSqliteConnection } from "../db/sqlite";

function withTempDataDir(fn: (dir: string) => void): void {
  const prevDataDir = process.env.DATA_DIR;
  const prevDatabaseUrl = process.env.DATABASE_URL;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "medcore-step9-"));

  try {
    process.env.DATA_DIR = tempDir;
    delete process.env.DATABASE_URL;
    closeSqliteConnection();
    fn(tempDir);
  } finally {
    closeSqliteConnection();
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    if (prevDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDatabaseUrl;
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

test("isDemoModeEnabled hides demo mode in production unless explicitly overridden", () => {
  assert.equal(isDemoModeEnabled({ NODE_ENV: "production", APP_ENV: "production" }), false);
  assert.equal(isDemoModeEnabled({ NODE_ENV: "production", APP_ENV: "development" }), false);
  assert.equal(isDemoModeEnabled({ NODE_ENV: "development", APP_ENV: "production" }), false);
  assert.equal(isDemoModeEnabled({ NODE_ENV: "development", APP_ENV: "development" }), true);
  assert.equal(isDemoModeEnabled({}), true);
  assert.equal(
    isDemoModeEnabled({
      NODE_ENV: "production",
      APP_ENV: "production",
      SHOW_DEMO_CREDENTIALS: "true",
    }),
    true
  );
  assert.equal(
    isDemoModeEnabled({
      NODE_ENV: "production",
      APP_ENV: "production",
      SHOW_DEMO_CREDENTIALS: "false",
    }),
    false
  );
});

test("getDemoAccountsForClient returns empty list in production and accounts in demo mode", () => {
  assert.deepEqual(
    getDemoAccountsForClient({ NODE_ENV: "production", APP_ENV: "production" }),
    []
  );
  const demo = getDemoAccountsForClient({ NODE_ENV: "development", APP_ENV: "development" });
  assert.equal(demo.length, 4);
  assert.ok(demo.some((a) => a.username === "owner"));
  assert.ok(demo.some((a) => a.username === "pharmacist"));
  assert.ok(demo.some((a) => a.username === "cashier"));
  assert.ok(demo.some((a) => a.username === "sysadmin"));
});

test("detectDefaultCredentials flags seeded defaults and clears after password/PIN updates", () => {
  withTempDataDir(() => {
    const initial = detectDefaultCredentials();
    assert.equal(initial.hasAnyWarning, true);
    assert.equal(initial.hasDefaultPassword, true);
    assert.equal(initial.hasDefaultOwnerPin, true);
    assert.deepEqual(
      [...initial.flaggedUsernames].sort(),
      ["cashier", "owner", "pharmacist", "sysadmin"]
    );

    // Ensure returned object contains no password/PIN values
    const serialized = JSON.stringify(initial);
    assert.ok(!serialized.includes("Owner@123"));
    assert.ok(!serialized.includes("Pharma@123"));
    assert.ok(!serialized.includes("Cashier@123"));
    assert.ok(!serialized.includes("Admin@123"));
    assert.ok(!serialized.includes(DEFAULT_OWNER_PIN));

    for (const username of ["owner", "pharmacist", "cashier", "sysadmin"]) {
      const user = findUserByUsername(username);
      assert.ok(user, `Expected seeded user ${username}`);
      updateUserPassword(user.id, `Str0ng!${username}#2026`);
    }

    const afterPasswords = detectDefaultCredentials();
    assert.equal(afterPasswords.hasDefaultPassword, false);
    assert.deepEqual(afterPasswords.flaggedUsernames, []);
    assert.equal(afterPasswords.hasDefaultOwnerPin, true);
    assert.equal(afterPasswords.hasAnyWarning, true);

    const owner = findUserByUsername("owner");
    assert.ok(owner);
    updateOwnerPin(owner.id, "9876");

    const afterPin = detectDefaultCredentials();
    assert.equal(afterPin.hasDefaultPassword, false);
    assert.equal(afterPin.hasDefaultOwnerPin, false);
    assert.equal(afterPin.hasAnyWarning, false);
  });
});

test("LoginView client bundle source does not embed hardcoded demo passwords", () => {
  const loginSource = fs.readFileSync(path.join(process.cwd(), "src/components/LoginView.tsx"), "utf8");
  assert.ok(!loginSource.includes("Owner@123"));
  assert.ok(!loginSource.includes("Pharma@123"));
  assert.ok(!loginSource.includes("Cashier@123"));
  assert.ok(!loginSource.includes("Admin@123"));
  assert.ok(!loginSource.includes("SEEDED_TEST_ACCOUNTS"));
  assert.ok(!loginSource.includes("Override PIN: 1234"));
});

test("Docker Compose, .env.example, Electron config, and root package.json are production-aligned", () => {
  const compose = fs.readFileSync(path.join(process.cwd(), "docker-compose.yml"), "utf8");
  assert.ok(compose.includes('profiles: ["companion"]'));
  assert.ok(!compose.includes("depends_on:"));
  assert.ok(compose.includes("pharmacy_local_data:/app/data"));
  for (const key of [
    "BACKUP_ENCRYPTION_KEY",
    "BACKUP_CLOUD_ENDPOINT",
    "BACKUP_CLOUD_TOKEN",
    "WHATSAPP_CLOUD_TOKEN",
    "WHATSAPP_PHONE_NUMBER_ID",
    "SHOW_DEMO_CREDENTIALS",
  ]) {
    assert.ok(compose.includes(key), `docker-compose.yml missing ${key}`);
  }

  const envExample = fs.readFileSync(path.join(process.cwd(), ".env.example"), "utf8");
  assert.ok(envExample.includes("SHOW_DEMO_CREDENTIALS="));

  const rootPkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8"));
  assert.equal(rootPkg.dependencies?.electron, undefined);
  assert.equal(rootPkg.devDependencies?.electron, undefined);
  assert.equal(rootPkg.dependencies?.["electron-updater"], undefined);
  assert.equal(rootPkg.devDependencies?.["electron-updater"], undefined);

  const electronPkg = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "electron/package.json"), "utf8")
  );
  assert.ok(electronPkg.optionalDependencies?.["electron-updater"]);

  const uatDoc = fs.readFileSync(path.join(process.cwd(), "docs/UAT_CHECKLIST.md"), "utf8");
  assert.ok(uatDoc.includes("Power-Cut Draft Recovery"));
  assert.ok(uatDoc.includes("Second-PC Encrypted Backup Restore"));
  assert.ok(uatDoc.includes("Section 11"));
  assert.ok(uatDoc.includes("Section 10"));
  assert.ok(uatDoc.includes("Section 13"));

  // Syntax check electron/main.js with node --check
  execFileSync(process.execPath, ["--check", path.join(process.cwd(), "electron/main.js")]);
});
