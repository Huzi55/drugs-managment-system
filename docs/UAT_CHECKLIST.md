# Sherwani Drugs House — Go-Live UAT Checklist & Runbook

This checklist covers all 17 MVP Acceptance Criteria (PDF v1.2 Section 14), the 5-step Data Migration & Parallel Run workflow (Section 11), Provincial DRAP compliance confirmation (Section 10), and pre-sign-off questions (Section 13).

> **Sign-Off Record**
> - Pharmacy Name: `___________________________`
> - Branch / City / Province: `___________________________`
> - Test PC / OS / Printer Model: `___________________________`
> - Reviewer (Owner / Qualified Pharmacist): `___________________________`
> - Date: `____-__-__`

---

## 1. Pre-Go-Live Security & Production Hardening Gate

- [ ] **Production Mode Enabled**: Confirm `APP_ENV=production` and `SHOW_DEMO_CREDENTIALS=false` (or unset). Open the login screen and verify **no** seeded usernames, passwords, PINs, or `Fill` buttons appear.
- [ ] **Default Credentials Updated**: Sign in as `owner` or `admin`. Confirm the amber **Security Notice** banner lists any active account still on a seeded password or default Owner PIN `1234`. Update all passwords and the Owner override PIN under **Users & Permissions**, refresh, and verify the banner clears completely.
- [ ] **Unique `SESSION_SECRET`**: Verify a strong random `SESSION_SECRET` (minimum 32 characters) is set in `.env` or runtime environment.
- [ ] **Backup Encryption Key Stored Off-Site**: Verify `BACKUP_ENCRYPTION_KEY` is configured and a copy is stored safely outside the POS PC (required for second-PC restore).
- [ ] **Optional P2 Flags Reviewed**: Confirm **FBR/GST**, **Prescription Attachments**, and **Customer Credit (Udhaar)** remain **OFF** unless explicitly requested for this branch.

---

## 2. All 17 MVP Acceptance Criteria Test Cases (Section 14)

Record **Pass / Fail**, initials, and evidence/notes for each test case.

| # | Test Case | Steps to Verify | Expected Result | Status | Initials / Notes |
|---|---|---|---|---|---|
| 1 | **Offline First Operation (`NFR-1`)** | Disconnect Ethernet/Wi-Fi. Open POS, search products, add items, complete a cash sale, view shift summary, and print a receipt. | All core POS, inventory, report, and receipt workflows succeed with zero internet dependency and no hanging requests. | [ ] Pass / [ ] Fail | |
| 2 | **FEFO Batch Auto-Selection (`FR-2.3`)** | Create/import 2 active batches of the same product with different expiry dates (e.g., 60 days vs. 240 days). Add the product to a POS cart. | Earliest-expiring valid batch is selected automatically; stock deducts from that batch first on checkout. | [ ] Pass / [ ] Fail | |
| 3 | **Expired & Near-Expiry Sale Blocking (`FR-2.4`)** | Attempt to sell an expired batch (expiry date in the past). Verify near-expiry warning thresholds (90d primary / 30d follow-up). | Expired batch is strictly blocked from checkout. Near-expiry batches display warning badges before completing sale. | [ ] Pass / [ ] Fail | |
| 4 | **MRP Maximum Retail Price Cap (`FR-4.3`)** | Attempt to override a selling price above the batch/product MRP in POS. | System blocks pricing above MRP unless explicitly authorized under policy; receipt prints accurate MRP and net line total. | [ ] Pass / [ ] Fail | |
| 5 | **Pack vs. Loose Strip/Tablet Conversion (`FR-1.3`, `FR-4.2`)** | Configure a medicine with pack size (e.g., 10 strips × 10 tablets). Sell 3 tablets loose and 1 full pack across separate bills. | Stock quantities decrement accurately in base units and display correct remaining packs + loose units. | [ ] Pass / [ ] Fail | |
| 6 | **Controlled Drug Role Block (`FR-6.1`, `FR-6.2`)** | Sign in as `cashier`. Attempt to bill a controlled/narcotic medicine via POS. Repeat via direct UI search and verify API rejection. | Cashier is strictly blocked from selling controlled drugs. Only `pharmacist` or `owner` can complete the sale. | [ ] Pass / [ ] Fail | |
| 7 | **DRAP Controlled Drug Register (`FR-6.3`)** | Complete a controlled drug sale as `pharmacist` with Patient Name, CNIC/Phone, Doctor Name, and Prescription Reference. | Register entry is created automatically (immutable/append-only) linking invoice, batch, quantity, pharmacist license, and patient details. Export register CSV/PDF cleanly. | [ ] Pass / [ ] Fail | |
| 8 | **Discount & Void Owner PIN Override (`FR-4.6`, `FR-4.8`)** | As `cashier`, apply a bill/line discount exceeding the threshold or attempt to void/return a completed invoice. Enter wrong PIN first, then valid Owner PIN. | Wrong PIN is denied. Valid Owner PIN approves the override and records an audit log entry with actor, authorizer, and reason. | [ ] Pass / [ ] Fail | |
| 9 | **Hold / Resume Bill Without Stock Lock (`FR-4.13`)** | Add items to cart, click **Hold Bill** with a patient/counter note. Confirm stock is unchanged. Resume the held bill and complete checkout. | Held cart persists in SQLite without deducting batch stock until final checkout; badge count updates accurately. | [ ] Pass / [ ] Fail | |
| 10 | **GRN Bonus Units & Effective Unit Cost (`FR-3.2`)** | Receive a supplier GRN with purchased qty (e.g., 10) + bonus/free qty (e.g., 2) at a known trade price. | Total stock increases by 12 units while effective weighted unit cost reflects bonus-adjusted cost (`totalCost / (paidQty + bonusQty)`). | [ ] Pass / [ ] Fail | |
| 11 | **Shift Opening Float & Cash Reconciliation (`FR-5.1`–`FR-5.3`)** | Open a shift with opening cash float (e.g., PKR 5,000). Complete cash sales, card sales, and one cash payout/expense. Close shift with counted cash. | Expected drawer cash equals `Opening + Cash Sales - Cash Refunds + Cash In - Cash Out` (card and unpaid credit excluded). Variance displays accurately. | [ ] Pass / [ ] Fail | |
| 12 | **Owner-Only Profit & Cost Isolation (`FR-8.1`, `NFR-12`)** | Sign in as `cashier` and `pharmacist`. Inspect Overview, Inventory, Sales, and Reports (plus API JSON responses). Repeat as `owner`. | Cost prices, purchase rates, margins, and profit totals are hidden/omitted for non-owner roles and visible only to `owner`. | [ ] Pass / [ ] Fail | |
| 13 | **Bilingual EN/UR & RTL Switching (`FR-11.1`)** | Toggle language between English and Urdu on Login, POS, Inventory, Controlled Register, and Reports. | All labels switch cleanly; RTL layout flips navigation/alignment properly without overlapping controls or clipping receipts. | [ ] Pass / [ ] Fail | |
| 14 | **Thermal ESC/POS Receipt & RJ11 Cash Drawer (`FR-4.5`, `FR-4.12`, `NFR-5`)** | Configure 58mm or 80mm thermal printer under **Settings → Receipt Hardware**. Print a test receipt, run a real sale, and trigger drawer kick. Also test with printer disconnected. | Connected printer outputs crisp receipt and pops RJ11 cash drawer (`ESC p 0 25 250`). Disconnected printer triggers safe browser fallback (`fallbackToBrowser: true`) without stalling billing. | [ ] Pass / [ ] Fail | |
| 15 | **Power-Cut Draft Recovery (`NFR-8`)** | Build a POS cart with 3+ items (and/or hold a bill). Simulate sudden browser kill / server restart without clicking Checkout. Re-open app and sign in. | SQLite WAL database recovers cleanly with zero corruption (`PRAGMA integrity_check = ok`). Held bills persist and completed prior sales remain intact. | [ ] Pass / [ ] Fail | |
| 16 | **Second-PC Encrypted Backup Restore `< 30 min` (`FR-9.1`–`FR-9.3`, `NFR-9`)** | Export an encrypted `.enc.json` backup from PC #1. Copy to a clean PC #2 (fresh `DATA_DIR`), start app with the same `BACKUP_ENCRYPTION_KEY`, and restore via **Backups**. Measure elapsed time. | Restore completes in under 30 minutes. Product counts, batch stock, customer history, sales totals, settings, and controlled register entries match PC #1 exactly. | [ ] Pass / [ ] Fail | |
| 17 | **Scale & Query Speed (`NFR-2`, `NFR-3`)** | On a dataset with 10,000 products / 50,000 bills (or seeded load test), run barcode/name search in POS and generate daily sales / expiry reports. | POS barcode/name search completes in `< 300 ms`. Standard daily summary / report views complete in `< 1 s`. | [ ] Pass / [ ] Fail | |

---

## 3. Section 11 — 5-Step Data Migration & Parallel Run Workflow

Perform these steps in order using **Settings → Data Migration Center**:

1. **Download Official Excel Templates**:
   - Export templates for **Suppliers**, **Products + Opening Stock**, **Controlled Opening Balances**, and **Customers**.
2. **Prepare & Clean Source Data**:
   - Remove duplicate barcodes, standardize phone numbers (`03xx...`), verify MRP >= trade price, confirm expiry dates (`YYYY-MM-DD`), and separate controlled drugs from standard stock.
3. **Dry-Run Preview & Fix Row-Level Errors**:
   - Upload each workbook in Preview mode first. Download the row-level error CSV for any rejected rows, correct them in Excel, and re-preview until error count is `0`.
4. **Atomic Go-Live Import**:
   - Import in dependency order: **Suppliers → Products & Opening Stock → Controlled Opening Balances → Customers**. Verify counts against physical opening stocktake sheet and sign the opening balance sheet.
5. **7-Day Parallel Run & Cutover Sign-Off**:
   - Run Sherwani Drugs House alongside the legacy register/notebook for 3–7 business days.
   - At end of each day, reconcile: total bill count, gross sales, cash drawer closing, controlled drug closing balances, and credit ledger totals (if enabled).
   - Once variances are zero for 3 consecutive shifts, retire the legacy register and record final cutover date.

---

## 4. Section 10 — Provincial DRAP Compliance Confirmation Checklist

Verify local provincial rules before signing off Go-Live (Punjab / Sindh / KP / Balochistan / ICT):

- [ ] Qualified Pharmacist license number recorded in user profile and printed on pharmacy header/register where required.
- [ ] Pharmacy Drug Sale License (DSL) number, business address, and contact phone accurately entered in **Settings**.
- [ ] Controlled/Narcotic drug list matches current provincial schedule and DRAP notifications (e.g., Form-9 / Schedule G/H requirements).
- [ ] Mandatory patient fields enforced for controlled sales: Patient Name, CNIC or Phone, Prescribing Doctor Name, and Prescription Reference.
- [ ] Immutable Controlled Drug Register retention policy confirmed (printed/exported backup archived per provincial inspection period, typically 2–5 years).
- [ ] Prescription image attachment policy confirmed if **Prescription Attachments** module is enabled (access restricted strictly to authorized roles).
- [ ] Expired/near-expiry stock quarantine workflow and supplier return claims confirmed for inspectors.

---

## 5. Section 13 — Pre-Sign-Off Questions

Answer and archive before closing UAT:

1. **Multi-PC LAN or Single Counter?** Will this branch run on one Windows counter PC or multiple counters over local LAN?
2. **Hardware Inventory Confirmed?** Are barcode scanner (USB HID), thermal printer width (`58mm` vs `80mm`), connection mode (`LAN TCP` / `Windows Share` / `Electron Bridge`), and RJ11 drawer cable tested on-site?
3. **Off-Site Backup Destination?** Where will daily encrypted `.enc.json` backups be copied (USB drive rotation, external HDD, or cloud endpoint `BACKUP_CLOUD_ENDPOINT`)?
4. **Who Holds the Recovery Key?** Confirm two trusted stakeholders have secure access to `BACKUP_ENCRYPTION_KEY` and the Owner override PIN.
5. **Optional P2 Modules Approved?** Confirm explicit yes/no for enabling:
   - [ ] FBR / GST Invoicing & QR Codes
   - [ ] Prescription Image Attachments
   - [ ] Customer Credit / Udhaar Ledger
6. **WhatsApp Daily Summary / Receipts?** Confirm whether Official Meta WhatsApp Cloud API credentials are configured or whether `wa.me` manual share fallback is used.
7. **Support & Escalation Contact:** Record IT support phone/WhatsApp and update schedule window outside peak pharmacy hours.

---

## 6. Final Acceptance Sign-Off

| Role | Name | Signature | Date |
|---|---|---|---|
| Pharmacy Owner | | | |
| Qualified Pharmacist | | | |
| Deployment / IT Lead | | | |
