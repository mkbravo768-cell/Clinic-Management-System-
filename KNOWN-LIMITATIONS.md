# Known Limitations & Honest Disclosure

**PakSoft Advanced Clinic Management System** — PakSoft Computers (MD Muhammad Kamran)

Please review these genuine technical boundaries before deploying in production:

1. **No Native Compiled `.exe` or `.apk` Binaries Included**
   - This package is built and audited inside a Linux web container where Windows NSIS/Inno Setup installers (`.exe`) and signed Android APKs (`.apk`) cannot be natively compiled or code-signed.
   - Instead, this ZIP delivers:
     - **Windows PC:** Automated one-click setup and launcher scripts (`INSTALL-AND-RUN.bat`, `desktop\Start-PakSoft-Clinic-Silent.vbs`, `desktop\Create-Desktop-Shortcut.bat`, `desktop\START-TV-DISPLAY.bat`, `desktop\ALLOW-MOBILE-WIFI-FIREWALL.bat`, `desktop\BACKUP-DATABASE.bat`) plus pre-built production `dist/` files.
     - **Android / Tablet:** An installable offline-first **Progressive Web App (PWA)** paired instantly via local Wi-Fi QR code in **Settings → Network**. Open in Chrome on Android and tap **Install App** (or Add to Home Screen).

2. **Automatic WhatsApp & SMS Delivery Requires Clinic API Credentials**
   - Out of the box, the server does not bundle paid WhatsApp or SMS API keys.
   - In default mode, WhatsApp alerts generate a normalized `https://wa.me/92...` share link and log the entry honestly as **`manual_shared`** (delivery is *not* claimed as confirmed).
   - Automatic HTTP delivery (`sent`) activates only after the clinic configures its own Meta WhatsApp Business Cloud API token or HTTPS SMS gateway URL/key inside **WhatsApp & SMS → Gateways**.

3. **Urdu Female Voice Announcements Depend on Operating System / Browser Voices**
   - Voice calling uses the browser's built-in Web Speech API (`speechSynthesis`) — completely offline and free with no paid cloud TTS keys.
   - Availability of a natural **female Urdu voice** varies by OS and browser (Windows 10/11 Edge/Chrome, Android Chrome, and installed language packs). Install the Urdu language pack in Windows Settings if Urdu voice playback sounds unavailable or falls back to another voice.

4. **LAN HTTP & Mobile Camera / PWA Install Behavior**
   - Over plain local Wi-Fi (`http://192.168.x.x:3000`), modern mobile browsers restrict certain privileged features (such as automatic Service Worker registration or direct `getUserMedia` camera capture) outside `localhost` or `https://`.
   - File upload inputs work over LAN HTTP for photos. For full install-prompt PWA UX on remote Android devices, use a local HTTPS reverse proxy (e.g., Caddy with local CA) or Chrome's "Add to Home Screen" shortcut.

5. **Single-Server Local SQLite Architecture**
   - Data is stored locally on the main clinic PC in `data/paksoft-clinic.sqlite` (WAL mode) with zero compulsory cloud lock-in.
   - Concurrent multi-device editing over Wi-Fi is protected with optimistic version locking on patient records (HTTP `409` conflict prompt) and atomic transactions for pharmacy stock and invoice payments.
   - **Important:** Always keep regular backups on a USB flash drive or external storage using **Settings → Backups** or `desktop\BACKUP-DATABASE.bat`.

6. **Clinical Safety & Clean Database**
   - The downloadable ZIP intentionally excludes live clinic databases (`data/`), `.env`, and `node_modules/`.
   - No fake patient records, sample doctors, or fabricated financial transactions are preloaded. On first run, the clinic owner creates the Super Administrator account through the First-Run Setup screen.
