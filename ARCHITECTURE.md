# Technical Architecture — PakSoft Advanced Clinic Management System

- **Frontend:** React 19 + TypeScript + Tailwind CSS v4 (dual light/dark + English LTR / Urdu RTL) + Vite + `vite-plugin-pwa`
- **Backend:** Express.js (`server.ts`) running Node.js v22+ built-in `node:sqlite` (`DatabaseSync`, WAL mode, foreign keys enforced, zero native C++ build dependencies)
- **Real-Time LAN Sync:** WebSocket server (`ws`) attached on `/ws` pushing `display:refresh` and `token:announce` events to all waiting room TV screens, reception PCs, and Android tablets simultaneously
- **Female Voice Engine:** Browser Web Speech API (`speechSynthesis`) with Web Audio API medical bell chime and bilingual Urdu/English female voice auto-selection
- **QR Identification:** `qrcode` library generating scannable data URLs for printable patient cards
- **Charts & Export:** `recharts` interactive visualizations + dynamic CSV/Excel downloads + `archiver` streaming the full project ZIP (`/api/system/download-zip`)
- **Offline Database Location:** `./data/paksoft-clinic.sqlite` (configurable via `CLINIC_DB_PATH` env variable)
