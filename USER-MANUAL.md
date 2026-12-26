# PakSoft Advanced Clinic Management System — User & Admin Manual

## First-Time Workflow
1. **Claim Super Admin Account:** Enter clinic name, owner name, username (`admin`), and a strong password (minimum 8 characters).
2. **Add Doctors (`Doctors` module):** Configure each doctor's room, department, fee, commission %, and unique token prefix (e.g., `A`, `B`, `C`). Include Urdu name for natural Urdu voice token announcements.
3. **Register Patients (`Patients` module):** Generates automatic `PS-YYYY-XXXX` IDs, warns on duplicates, stores full medical history, and prints QR-coded patient ID cards.
4. **Issue & Call Tokens (`Token Queue` module):**
   - Click **Call Next** or **Call** beside any token.
   - The system rings a gentle medical bell chime and speaks the announcement in English, Urdu, or both using a natural female voice.
   - Every connected `/display` TV screen updates live over WebSocket.
5. **Consultations & Prescriptions:** Record vitals (BP, temperature, pulse, SpO2, weight, height with automatic BMI), diagnosis, and printable clinician-approved prescriptions (with reusable templates).
6. **Pharmacy & Laboratory:** Track stock, batch numbers, expiry dates, suppliers, atomic sales deductions, lab sample status, abnormal flags, authorized approvals, and printable lab reports.
7. **Billing, HR & Reports:** Issue invoices, collect partial payments or refunds, track daily cashbook/expenses, doctor commissions, staff attendance, payroll, and export 10 live reports to CSV/Excel or Print/PDF.

## Backups & Restore
- Open **Settings → Backups** to verify SQLite integrity (`OK`) and create manual snapshots.
- Download `.sqlite` snapshots to a USB drive or upload manually to Google Drive whenever internet is available.
- Super Administrators can restore directly from any stored snapshot (the system creates a pre-restore safety snapshot automatically).

## Security Safeguards
- Salted `scrypt` password hashing stored locally in SQLite.
- Role-Based Access Control (9 clinic roles) enforced on all backend API endpoints.
- Bearer session tokens held in memory only (never stored in browser `localStorage`).
- Parameterized SQL queries across all database operations.
- Path-confined backup downloads and restores.
- Full activity audit logs available to Super Administrators under **Settings → Audit**.
