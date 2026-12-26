# PakSoft Advanced Clinic Management System — Feature Checklist

**Brand:** PakSoft Computers · **Owner:** MD Muhammad Kamran (`paksoft497@gmail.com`)

| # | Module | Status | Notes |
|---|--------|--------|-------|
| 1 | Clinic Dashboard (live SQLite KPIs) | Complete | Total/today patients, waiting, completed/pending consultations, today's & upcoming appointments, revenue, pending payments, pharmacy sales, lab tests, recent patients, today's schedule, live token queue, 7-day charts, low-stock & expiry alerts |
| 2 | Patient Registration & Management | Complete | Auto ID, CNIC, DOB auto-age, blood group, allergies, diseases, medications, patient type, notes, photo, duplicate detection (`409`), optimistic concurrency lock (`version` + `409`), linked-record delete safeguard (`409` + explicit force confirm), full profile history & printable QR ID card |
| 3 | Doctor Management | Complete | Name (EN + UR), qualification, PMDC registration number, optional photo upload, specialization, fee, commission %, room assignment, token prefix, schedule, status, linked doctor user login |
| 4 | Appointment Management | Complete | Schedule/reschedule/cancel/status updates, conflict double-booking prevention (`409` same doctor/date/time), reminder flags, direct token conversion |
| 5 | Token Queue & TV Display | Complete | Doctor-wise/department-wise series, daily reset, priority/emergency tokens, waiting/current/next/skip/recall/cancel/complete, WebSocket live sync to `/display` |
| 6 | Bilingual Female Voice Announcement | Complete | Urdu + English female TTS selection, rate/volume/repeat/chime controls, customizable templates announcing token number + patient name + zero-padded room number (`01`) + doctor name |
| 7 | Consultations & EMR | Complete | BP, temp, pulse, SpO2, respiratory rate (`RR`), weight, height, auto BMI, complaints, symptoms, exam, diagnosis, treatment plan, advice, follow-up date, printable summary |
| 8 | Digital Prescriptions (Rx) | Complete | Brand + generic medicine name, strength, dosage, frequency, duration, food instructions, qty, templates, mandatory clinician approval checkbox, Edit flow (`PUT`), print/PDF layout |
| 9 | Pharmacy Inventory & Sales | Complete | Brand, generic, manufacturer, category, batch, expiry, barcode, supplier, cost/sale prices, reorder alert, Edit Medicine modal, atomic stock deduction (`400` on insufficient stock), returns, optional patient linking on sales, automatic cash invoice posting |
| 10 | Laboratory Management | Complete | Reference test catalog, orders, sample collection tracking, abnormal flagging, clinician/tech approval, printable reports |
| 11 | Billing, Cashbook & Finance | Complete | Dynamic multi-line invoices, discount/subtotal/total/balance live preview, partial payments, refunds, daily cash closing, expenses, doctor commissions, monthly net profit (P&L) |
| 12 | Staff, HR & Payroll | Complete | Staff directory, attendance, leave requests, payroll calculation & tracking |
| 13 | Departments & Rooms | Complete | 12 default departments & room assignments with live CRUD |
| 14 | WhatsApp & SMS Alerts | Complete | Urdu & English templates (appointment confirm/reminder/change, follow-up, lab ready, receipt, token call, custom), mandatory patient consent checkbox, honest delivery logs (`sent` / `manual_shared` / `failed`), `wa.me` share link when API not configured, masked server-side API tokens, HTTPS + SSRF guard on SMS gateway URL |
| 15 | Reports & Exports (16 Reports) | Complete | Patients, Tokens, Consultations, Prescriptions, Appointments, Doctors, Revenue, Daily Income, Profit & Loss, Expenses, Outstanding, Pharmacy Stock, Pharmacy Sales, Medicine Expiry, Lab Tests, Staff & Payroll — with Excel (`.xls`), formula-safe UTF-8 CSV, and Print/PDF |
| 16 | Backups, Restore & Verification | Complete | Manual SQLite snapshots, integrity verification (`PRAGMA integrity_check`), `.sqlite`/`.db` upload import with magic header + integrity check, pre-restore snapshot safety, downloadable backup files |
| 17 | Security, Auth & RBAC | Complete | `scrypt` password hashing, in-memory Bearer session tokens, 9 system roles, account lockout on repeated failures, parameterized SQL, security headers, audit logs |
| 18 | Windows Launchers & Android PWA | Complete | Root `INSTALL-AND-RUN.bat`, silent VBS launcher, desktop shortcut creator, TV kiosk launcher, Windows Firewall helper, backup script, offline-first PWA manifest/service worker/icons, Wi-Fi QR pairing |
