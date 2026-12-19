# MedCore Pharmacy POS

Offline-first pharmacy management, FEFO batch inventory, DRAP Controlled Drug Register, Go-Live Data Migration Center, and POS billing built with Next.js, SQLite (`better-sqlite3` + Drizzle ORM), optional Docker deployment, and optional Windows Electron desktop packaging.

## Quick Start (Local Development)

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. All pharmacy records are stored locally in `data/pharmacy.db` (override with `DATA_DIR` or `DATABASE_URL`).

In non-production development mode (`APP_ENV !== "production"` and `NODE_ENV !== "production"`), the login screen displays seeded testing accounts for all four roles (`owner`, `pharmacist`, `cashier`, `admin`). In production builds, demo credentials are hidden completely unless explicitly enabled with `SHOW_DEMO_CREDENTIALS=true`.

## Verification & Automated Tests

```bash
npx tsc --noEmit
npm run lint
npm run build
npx --no-install tsx --test src/lib/step6-rules.test.ts src/lib/phase2-part2.test.ts src/lib/step7-hardware-scale.test.ts src/lib/step8-p2-migration.test.ts src/lib/step9-hardening.test.ts
```

## Production Deployment

### Option A: Docker Compose (Standalone SQLite — Recommended)

1. Copy `.env.example` to `.env` and set required values (at minimum a strong random `SESSION_SECRET` and `BACKUP_ENCRYPTION_KEY`):
   ```bash
   cp .env.example .env
   ```
2. Start the standalone app container with persistent `/app/data` storage:
   ```bash
   docker compose up -d --build
   ```
3. To also start the optional PostgreSQL companion database service (not required for core offline SQLite operation):
   ```bash
   docker compose --profile companion up -d
   ```

The container runs with `APP_ENV=production`, `NODE_ENV=production`, and `SHOW_DEMO_CREDENTIALS=false` by default, keeping the login screen free of demo passwords and persisting `pharmacy.db`, runtime secrets, prescription attachments, and local backups inside the `pharmacy_local_data` Docker volume (`/app/data`).

### Option B: Windows Desktop Installer (Electron)

Electron dependencies (including optional `electron-updater`) are intentionally isolated inside `electron/` so web and Docker installs stay fast and avoid native Linux builds.

1. Build the Next.js standalone bundle from the project root:
   ```bash
   npm run build
   ```
2. On a Windows build machine (or CI runner), install and package inside `electron/`:
   ```bash
   cd electron
   npm install
   npm run dist:win
   ```
3. The NSIS installer is written to `dist-electron/MedCore-Pharmacy-POS-Setup-1.2.0.exe`.
4. At runtime, Electron stores `pharmacy.db`, `.secrets.json`, prescriptions, and encrypted backups inside `%APPDATA%\MedCore Pharmacy POS\data` so app upgrades never overwrite pharmacy records.
5. **Optional Auto-Updater**: Packaged Windows builds support non-blocking background update checks via `electron-updater` when configured with a valid HTTPS release feed (`MEDCORE_UPDATE_FEED_URL` or the `publish` block in `electron/electron-builder.yml`). If offline or unconfigured, update checks are skipped silently so counter billing never stalls.

## Environment Variable Reference

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `APP_ENV` | No | `development` | Set to `production` to enforce production login hardening. |
| `SESSION_SECRET` | Yes (prod) | Auto-generated locally | HMAC signing secret for auth sessions (use 32+ random chars). |
| `SESSION_TTL_MINUTES` | No | `480` | Absolute session timeout duration in minutes. |
| `IDLE_TIMEOUT_MINUTES` | No | `30` | Client inactivity auto-logout timeout in minutes (`0` disables). |
| `SHOW_DEMO_CREDENTIALS` | No | `false` | Explicitly set `true` only on staging/demo environments to show seeded login credentials. |
| `DATA_DIR` | No | `./data` | Directory holding `pharmacy.db`, `.secrets.json`, `prescriptions/`, and local backups. |
| `DATABASE_URL` | No | `<DATA_DIR>/pharmacy.db` | Explicit SQLite database file path. |
| `PHARMACY_TIMEZONE` | No | `Asia/Karachi` | Timezone used for daily sales windows and scheduled summaries. |
| `BACKUP_ENCRYPTION_KEY` | Recommended | Local runtime secret | AES-256 encryption key used for `.enc.json` backups (store a copy off-site or export the Recovery Key from **Backups** for second-PC restores). |
| `BACKUP_CLOUD_ENDPOINT` | Optional | — | Authenticated HTTP collector endpoint (e.g., Cloudflare R2 / Backblaze B2 / AWS S3 proxy worker accepting `POST` JSON + optional `Bearer` token). Manual cloud backups require this variable to be set. |
| `BACKUP_CLOUD_TOKEN` | Optional | — | Bearer token sent in `Authorization` header to `BACKUP_CLOUD_ENDPOINT`. |
| `WHATSAPP_CLOUD_TOKEN` | Optional | — | Meta WhatsApp Cloud API access token for automated daily owner summaries and receipts. |
| `WHATSAPP_PHONE_NUMBER_ID` | Optional | — | Meta WhatsApp Cloud API sender phone number ID. |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` / `CLOUD_DATABASE_URL` | Optional | — | Reserved for optional future cloud-VPS one-way SQLite → PostgreSQL sync (`companion` Docker Compose profile). Not active in the standalone offline SQLite build. |

## Security Hardening Before Go-Live

1. **Change All Default Credentials**: When signed in as `owner` or `admin`, an amber security notice banner appears inside the workspace whenever any active user still uses a seeded default password or the default Owner override PIN (`1234`). Update every password and the Owner PIN under **Users & Permissions**.
2. **Verify Production Login Screen**: Confirm `APP_ENV=production` and `SHOW_DEMO_CREDENTIALS=false` so no test accounts or passwords appear on the sign-in screen.
3. **Complete the UAT Checklist**: Walk through all 17 acceptance criteria, data migration steps, and provincial DRAP checks in [`docs/UAT_CHECKLIST.md`](docs/UAT_CHECKLIST.md).

## Encrypted Backup & Disaster Recovery

1. Open **Backups** (available to `owner` and `admin`) and export an encrypted `.enc.json` snapshot daily.
2. Copy the encrypted file to an external USB drive or configure `BACKUP_CLOUD_ENDPOINT`.
3. **Second-PC Restore (`< 30 minutes`)**:
   - Install MedCore Pharmacy POS on the replacement PC.
   - Sign in, open **Backups → Restore Backup**, and upload the `.enc.json` file.
   - If the backup used a custom passphrase, enter the passphrase. If it is a server-mode/auto backup, paste the exported **Recovery Key** (or configure the original `BACKUP_ENCRYPTION_KEY` env var).
   - Confirm record counts (products, active batches, controlled register, shifts, and sales totals) before committing the restore.

## Thermal Printer & RJ11 Cash Drawer Setup

Configure printing under **Settings → Receipt Hardware & Bilingual Defaults**:

- **Browser Print (Fallback)**: Uses the standard thermal receipt preview modal (`window.print()`). Works on every OS.
- **ESC/POS LAN (TCP)**: Sends raw 58mm (32-col) / 80mm (48-col) ESC/POS bytes and the RJ11 cash drawer pulse (`ESC p 0 25 250`) directly to a network thermal printer (default TCP port `9100`, 3s timeout).
- **ESC/POS Windows Share**: Sends raw bytes to a shared Windows thermal printer name (alphanumeric, spaces, `_`, `.`, `-` only).
- **Electron Desktop Bridge**: Returns raw base64 ESC/POS payloads to the sandboxed `window.medcoreDesktop` IPC bridge inside the Windows desktop app.

If a hardware printer is offline or unreachable, `POST /api/pos/print` returns `fallbackToBrowser: true` so billing never stalls.
