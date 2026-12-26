# PakSoft Advanced Clinic Management System — Testing Report

**Date:** 2026-12-26 (UTC)  
**Environment:** Linux container · Node.js `v22.24.0` · Built-in `node:sqlite` · Vite 8 · TypeScript 7 (`tsc --noEmit`)  
**Test Database:** Isolated temporary database (`CLINIC_DB_PATH=/tmp/paksoft-qa.sqlite`) — live `data/` was kept clean with zero sample patient/doctor/transaction records.

---

## Build & Static Verification
- `tsc --noEmit` (`lint_applet`): **PASS** (0 errors)
- `vite build --minify false` (`compile_applet`): **PASS** (after fixing Workbox precache limit for unminified assets)

---

## Bugs Found & Repaired During Audit / QA
1. **ZIP Download Crash (`TypeError: archiver is not a function`)** — `archiver` v8 exports `{ ZipArchive }` rather than a default callable function. Updated `server/routes-core.ts` to instantiate `new archiverMod.ZipArchive({ zlib: { level: 6 } })` with fallback compatibility. Re-tested: **HTTP 200**, `PakSoft_Clinic_Management_System_Complete.zip` (89 entries, ~3.69 MB).
2. **Backup Verify & Import Contract Mismatch** — `GET /api/backups/verify/:fileName` returned `tables` while `SettingsPage.tsx` expected `tableCount`, and `POST /api/backups/import` expected `{ fileName, base64Data }` while `SettingsPage.tsx` sent `{ file_name, data_base64 }`. Aligned both endpoints to return `tableCount` and accept both key styles safely.
3. **PWA Workbox Precache Limit on Unminified Build** — Raised `workbox.maximumFileSizeToCacheInBytes` to `5 MiB` in `vite.config.ts` and replaced `__dirname` with `import.meta.dirname`.

---

## Automated End-to-End Test Results (`16 / 16 PASSED`)

| # | Test Case | Result | Verified Outcome |
|---|-----------|--------|------------------|
| 1 | First-run auth status & setup claim | **PASS** | Admin claimed & bearer token issued; subsequent setup locked |
| 2 | RBAC enforcement | **PASS** | Receptionist blocked (`HTTP 403`) from `/api/audit-logs` & `/api/messages/config` |
| 3 | Departments, rooms & doctor PMDC | **PASS** | 12 departments & rooms loaded; doctor `DR-2026-0001` saved with `PMDC 65432-P` |
| 4 | Patient create, duplicate & optimistic lock | **PASS** | `PS-2026-0001` created; duplicate returned `HTTP 409`; stale `version=1` update returned `HTTP 409` (`conflict: true`) |
| 5 | Appointment booking & conflict check | **PASS** | Appointment saved; double-booking same doctor/date/time rejected with `HTTP 409` |
| 6 | Token generation & call workflow | **PASS** | Token `A-001` issued & called |
| 7 | Consultation EMR (vitals & BMI) | **PASS** | Saved with `BMI=22.9`, `respiratory_rate=16`, and `advice` |
| 8 | Prescription approval, generic & edit | **PASS** | Rejected unapproved (`HTTP 400`); saved `RX-2026-0001`; updated via `PUT` with `generic_name` |
| 9 | Pharmacy manufacturer & atomic sale | **PASS** | Manufacturer saved; oversell blocked (`HTTP 400`); stock deducted atomically (`5 -> 3`) |
| 10 | Lab order, result & approval | **PASS** | Order `LAB-2026-0001` created, sample collected, result recorded & approved |
| 11 | Multi-item invoice & delete safeguard | **PASS** | Multi-item invoice (`2400` net) partially paid then settled; patient deletion blocked (`HTTP 409` with `linkedRecords`) |
| 12 | WhatsApp alert, consent & SSRF guard | **PASS** | Blocked without consent (`HTTP 400`); logged honestly as `manual_shared` with `https://wa.me/923001234567`; blocked `https://127.0.0.1/send` & `http://` SMS gateway URLs (`HTTP 400`) |
| 13 | All 16 reports + CSV & Excel `.xls` | **PASS** | All 16 JSON reports returned `200`; `=CMD|calc` neutralized in both CSV (`'=CMD|calc`) and Excel XML (`&apos;=CMD|calc`) |
| 14 | Backup create, verify, import & restore | **PASS** | Verified `PRAGMA integrity_check = ok` (29 tables); invalid non-SQLite upload rejected (`HTTP 400`); restore succeeded |
| 15 | SQLite persistence across reopen | **PASS** | Reopened database retained all patients & message logs |
| 16 | Downloadable ZIP archive verification | **PASS** | `PakSoft_Clinic_Management_System_Complete.zip` (89 entries, 3.69 MB) verified with `dist/`, `desktop/`, `database/schema.sql`, `docs/`, `INSTALL-AND-RUN.bat`, and **0 leaked `data/`, `.env`, or `node_modules/` entries** |

---

## Remaining Manual Checks Recommended on Target Hardware
- Test bilingual female Urdu/English voice output on the target Windows PC / Smart TV browser (depends on installed OS Urdu TTS voice packs).
- Scan the QR code under **Settings → Network** from an Android phone on the same Wi-Fi router (after running `desktop\ALLOW-MOBILE-WIFI-FIREWALL.bat` as Administrator if Windows Firewall prompts).
