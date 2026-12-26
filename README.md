# PakSoft Advanced Clinic Management System

Offline-first, full-stack Healthcare ERP built by **PakSoft Computers** (Owner: **MD Muhammad Kamran**).

## Quick Start (Windows PC + Android Mobile)

1. Extract this ZIP file to a folder (e.g., `C:\PakSoftClinic`).
2. Double-click **`INSTALL-AND-RUN.bat`**.
   - Auto-installs Node.js 22 LTS if missing.
   - Generates local `.env` configuration and installs npm packages.
   - Uses the pre-built `dist/` bundle for fast launch.
   - Creates a Desktop shortcut and opens `http://localhost:3000`.
3. For Android phones on the same Wi-Fi:
   - Run `desktop\ALLOW-MOBILE-WIFI-FIREWALL.bat` once as Administrator if blocked by Windows Firewall.
   - Open **Settings → Network** inside the app and scan the QR code with your Android camera, then tap **Install App**.

See **`READ-ME-FIRST-URDU-ENGLISH.txt`** for full step-by-step Urdu and English instructions.

## Key Folders

- `desktop/` — Windows launchers, TV display kiosk script, firewall helper, database backup script, and shortcut tools.
- `server/` & `server.ts` — Express API, built-in `node:sqlite` database (28 tables), WebSocket real-time LAN sync (`/ws`).
- `src/` — React 19 + Vite + Tailwind CSS v4 interface (English LTR & Urdu RTL, dark/light modes, female voice announcements).
- `dist/` — Pre-built production web bundle for fast PC startup.
- `database/schema.sql` — Reference SQL schema.
- `docs/` — Architecture, installation guide, and user manual.
