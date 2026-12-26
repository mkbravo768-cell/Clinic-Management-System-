@echo off
setlocal EnableExtensions EnableDelayedExpansion
title PakSoft Advanced Clinic Management System - Installer ^& Launcher
cd /d "%~dp0"

echo ====================================================================
echo   PakSoft Advanced Clinic Management System (PakSoft Computers)
echo   Plug-and-Play Windows PC + Mobile Wi-Fi Installer ^& Launcher
echo ====================================================================
echo.

:: 1. Ensure Node.js 22 LTS or newer is available (required for built-in SQLite)
set "PATH=%ProgramFiles%\nodejs;%PATH%"
set "NEED_NODE=1"
where node >nul 2>&1
if %errorlevel%==0 (
    for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node.split('.')[0]" 2^>nul') do (
        if %%v GEQ 22 set "NEED_NODE=0"
    )
)

if "%NEED_NODE%"=="1" (
    echo [1/6] Node.js 22 LTS not found or older version detected.
    echo       Downloading and installing Node.js 22 LTS automatically...
    echo       Please accept the Windows permission prompt if asked.
    echo.

    where winget >nul 2>&1
    if !errorlevel!==0 (
        winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
    )

    :: Re-check after winget
    set "PATH=%ProgramFiles%\nodejs;%PATH%"
    for /f "usebackq tokens=*" %%p in (`powershell -NoProfile -Command "[System.Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path','User')" 2^>nul`) do (
        set "PATH=%%p;%ProgramFiles%\nodejs"
    )

    where node >nul 2>&1
    if !errorlevel!==0 (
        for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node.split('.')[0]" 2^>nul') do (
            if %%v GEQ 22 set "NEED_NODE=0"
        )
    )
)

if "%NEED_NODE%"=="1" (
    echo       Trying direct official Node.js v22 LTS installer from nodejs.org...
    powershell -NoProfile -ExecutionPolicy Bypass -Command ^
        "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; " ^
        "$releases = Invoke-RestMethod -Uri 'https://nodejs.org/dist/index.json'; " ^
        "$rel = $releases | Where-Object { $_.version -like 'v22.*' -and $_.lts -ne $false } | Select-Object -First 1; " ^
        "if (-not $rel) { throw 'Could not find Node.js 22 LTS release.' }; " ^
        "$arch = if ([Environment]::Is64BitOperatingSystem) { 'x64' } else { 'x86' }; " ^
        "$url = \"https://nodejs.org/dist/$($rel.version)/node-$($rel.version)-$arch.msi\"; " ^
        "$out = Join-Path $env:TEMP \"node-$($rel.version)-$arch.msi\"; " ^
        "Write-Host \"Downloading $url ...\"; " ^
        "Invoke-WebRequest -Uri $url -OutFile $out -UseBasicParsing; " ^
        "$proc = Start-Process msiexec.exe -ArgumentList \"/i `\"$out`\" /passive /norestart\" -Wait -PassThru; " ^
        "Remove-Item $out -Force -ErrorAction SilentlyContinue; " ^
        "if ($proc.ExitCode -ne 0 -and $proc.ExitCode -ne 3010) { exit $proc.ExitCode }"

    set "PATH=%ProgramFiles%\nodejs;%PATH%"
    for /f "usebackq tokens=*" %%p in (`powershell -NoProfile -Command "[System.Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path','User')" 2^>nul`) do (
        set "PATH=%%p;%ProgramFiles%\nodejs"
    )

    where node >nul 2>&1
    if !errorlevel!==0 (
        for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node.split('.')[0]" 2^>nul') do (
            if %%v GEQ 22 set "NEED_NODE=0"
        )
    )
)

if "%NEED_NODE%"=="1" (
    echo.
    echo [ERROR] Automatic Node.js 22 LTS installation could not finish.
    echo         Please install Node.js 22 LTS manually from:
    echo         https://nodejs.org/
    echo         Then run INSTALL-AND-RUN.bat again.
    echo.
    pause
    exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do echo [1/6] Node.js ready: %%v

:: 2. Create .env file from .env.example if missing
if not exist ".env" (
    if exist ".env.example" (
        copy /y ".env.example" ".env" >nul
        echo [2/6] Created .env configuration file.
    ) else (
        echo PORT=3000> ".env"
        echo [2/6] Created default .env file.
    )
) else (
    echo [2/6] Environment file (.env) ready.
)

:: 3. Install npm dependencies if missing
if not exist "node_modules\express" (
    echo [3/6] Installing required packages (first time only, please wait)...
    call npm install --no-audit --no-fund
    if !errorlevel! NEQ 0 (
        echo       Retrying with legacy peer dependencies...
        call npm install --legacy-peer-deps --no-audit --no-fund
    )
    if !errorlevel! NEQ 0 (
        echo.
        echo [ERROR] Package installation failed. Check internet connection and try again.
        pause
        exit /b 1
    )
    echo [3/6] Packages installed successfully.
) else (
    if not exist "node_modules\tsx" (
        echo [3/6] Finishing required package installation...
        call npm install --no-audit --no-fund
    ) else (
        echo [3/6] Packages already installed.
    )
)

:: 4. Ensure session secret exists in .env (generated locally, never hardcoded)
node -e "const fs=require('fs'),c=require('crypto');let t=fs.existsSync('.env')?fs.readFileSync('.env','utf8'):'';if(!/^SESSION_SECRET=.+/m.test(t)){t=(t.trimEnd()+'\nSESSION_SECRET='+c.randomBytes(32).toString('hex')+'\n').replace(/^\n/,'');fs.writeFileSync('.env',t,'utf8');}" >nul 2>&1

:: 5. Build frontend only if pre-built dist\index.html is missing
if not exist "dist\index.html" (
    echo [4/6] Building clinic interface (first time only)...
    call npm run build
    if !errorlevel! NEQ 0 (
        echo [WARNING] Build returned an error. Starting in development mode instead...
        set "USE_DEV_MODE=1"
    )
) else (
    echo [4/6] Pre-built clinic interface found (fast startup).
)

:: 6. Create Desktop shortcut if not created yet
if exist "desktop\Create-Desktop-Shortcut.bat" (
    if not exist "%USERPROFILE%\Desktop\PakSoft Clinic Management.lnk" (
        call "desktop\Create-Desktop-Shortcut.bat" --silent >nul 2>&1
    )
)
echo [5/6] Desktop shortcut ready.

:: Display local PC & Mobile Wi-Fi URLs
echo [6/6] Starting PakSoft Clinic Server...
echo.
echo ====================================================================
echo   OPEN ON THIS PC:
echo     Clinic App : http://localhost:3000
echo     TV Display : http://localhost:3000/display
echo.
echo   OPEN ON ANDROID / MOBILE / OTHER PC (SAME WI-FI):
node -e "const os=require('os'),nets=os.networkInterfaces();let found=0;for(const name of Object.keys(nets)){for(const n of nets[name]||[]){if(n.family==='IPv4'&&!n.internal){console.log('     Mobile App : http://'+n.address+':3000');console.log('     TV Display : http://'+n.address+':3000/display');found++;}}}if(!found){console.log('     (Connect this PC to Wi-Fi/LAN to see mobile address)');}"
echo.
echo   Tip: Open Settings -> Network to scan the QR code with Android.
echo   Tip: If mobile cannot open the link, run once as Administrator:
echo        desktop\ALLOW-MOBILE-WIFI-FIREWALL.bat
echo.
echo   Keep this window minimized while using the clinic system.
echo ====================================================================
echo.

:: Open browser automatically after 3 seconds
start "" /b cmd /c "timeout /t 3 /nobreak >nul & start "" http://localhost:3000"

:: Launch server in production mode when dist exists
if not "%USE_DEV_MODE%"=="1" (
    set "NODE_ENV=production"
)
if exist "node_modules\.bin\tsx.cmd" (
    call "node_modules\.bin\tsx.cmd" server.ts
) else (
    call npx tsx server.ts
)

echo.
echo Server stopped.
pause
