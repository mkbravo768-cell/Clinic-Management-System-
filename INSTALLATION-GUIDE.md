# PakSoft Advanced Clinic Management System — Installation Guide

**Developer:** PakSoft Computers  
**Owner:** MD Muhammad Kamran

## 1. Windows 10 / 11 Desktop Setup (Offline Local Server)

1. Extract `PakSoft-Clinic-ERP-Full-Project.zip` to a permanent folder such as `C:\PakSoftClinic\`.
2. Install **Node.js 22 LTS** (free, open source) from https://nodejs.org.
3. Open the `desktop` folder and double-click **`Create-Desktop-Shortcut.bat`** (optional) to put a shortcut on your Desktop.
4. Double-click **`Start-PakSoft-Clinic.bat`**.
   - On first run, it installs local packages, builds the production interface, initializes the local SQLite database (`data\paksoft-clinic.sqlite`), and opens `http://localhost:3000`.
   - For silent background startup, use **`Start-PakSoft-Clinic-Silent.vbs`**.
5. On the first browser visit, complete the **First-Run Administrator Setup** form to create your Super Administrator account and password.

## 2. Connecting Other Clinic PCs, Laptops & TV/LED Display (Local Wi-Fi / LAN)

1. Ensure the main server PC and all client devices are connected to the same Wi-Fi/LAN router (no internet required).
2. Read the **LAN IP** printed in the server console window OR go to **Settings → Network** inside the app.
3. On Reception / Doctor PCs open: `http://<SERVER-IP>:3000`
4. On the Waiting Room Smart TV / LED screen open: `http://<SERVER-IP>:3000/display` and click the fullscreen button.

## 3. Android Phone & Tablet Installation (Offline-First PWA)

1. Connect the Android phone or tablet to the same clinic Wi-Fi.
2. Open Chrome on Android and navigate to `http://<SERVER-IP>:3000`.
3. Tap the **"Install App"** button in the header (or Chrome menu `⋮` → **Add to Home Screen / Install app**).
4. PakSoft Clinic ERP installs cleanly on the Android home screen with standalone full-screen mobile navigation.

## 4. Packaging Native Windows `.exe` / Android `.apk` (Optional)

This ZIP provides ready-to-run desktop `.bat`/`.vbs` launchers and an installable Android PWA. To compile native binaries on your build machine:
- **Windows `.exe` Installer:** Wrap the built app with Electron (`electron-builder`) or package `node.exe` + project folder using **Inno Setup** targeting `desktop/Start-PakSoft-Clinic.bat`.
- **Android `.apk`:** Use Google **Bubblewrap** (`npx @bubblewrap/cli init --manifest=...`) or **Capacitor** pointing at your clinic LAN server URL (`http://<SERVER-IP>:3000`) to generate a signed APK in Android Studio.
