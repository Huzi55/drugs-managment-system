# MedCore Pharmacy POS

Offline-first pharmacy management, FEFO batch inventory, DRAP Controlled Drug Register, and POS billing built with Next.js, SQLite (`better-sqlite3` + Drizzle ORM), and optional Windows Electron desktop packaging.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. All data is stored locally in `data/pharmacy.db` (override with `DATA_DIR` or `DATABASE_URL`).

## Verification & Build

```bash
npx tsc --noEmit
npm run lint
npm run build
npx --no-install tsx --test src/lib/step6-rules.test.ts src/lib/phase2-part2.test.ts src/lib/step7-hardware-scale.test.ts
```

## Thermal Printer & RJ11 Cash Drawer Setup

Configure printing under **Settings → Receipt Hardware & Bilingual Defaults**:

- **Browser Print (Fallback)**: Uses the standard thermal receipt preview modal (`window.print()`). Works on every OS.
- **ESC/POS LAN (TCP)**: Sends raw 58mm (32-col) / 80mm (48-col) ESC/POS bytes and the RJ11 cash drawer pulse (`ESC p 0 25 250`) directly to a network thermal printer (default TCP port `9100`, 3s timeout).
- **ESC/POS Windows Share**: Sends raw bytes to a shared Windows thermal printer name (alphanumeric, spaces, `_`, `.`, `-` only).
- **Electron Desktop Bridge**: Returns raw base64 ESC/POS payloads to the sandboxed `window.medcoreDesktop` IPC bridge inside the Windows desktop app.

If a hardware printer is offline or unreachable, `POST /api/pos/print` returns `fallbackToBrowser: true` so billing never stalls.

## Windows Desktop Installer (Electron)

Electron dependencies are intentionally isolated inside `electron/` so web and Docker installs stay fast and avoid native Linux builds.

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
4. At runtime, Electron stores `pharmacy.db`, `.secrets.json`, and encrypted backups inside `%APPDATA%\MedCore Pharmacy POS\data` so app updates never overwrite pharmacy records.
