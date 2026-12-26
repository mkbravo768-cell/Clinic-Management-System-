@echo off
setlocal
title PakSoft Clinic - Database Backup
cd /d "%~dp0\.."

set "DB_FILE=data\paksoft-clinic.sqlite"
if not exist "%DB_FILE%" (
    echo [INFO] No clinic database found yet at %DB_FILE%.
    echo        Start the app first to create the database.
    pause
    exit /b 0
)

if not exist "backups" mkdir "backups"

for /f "tokens=*" %%t in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HH-mm-ss"') do set "STAMP=%%t"
set "TARGET=backups\paksoft-clinic-%STAMP%.sqlite"

:: Use SQLite online backup via Node if available, else copy files safely
set "PS_DB=data/paksoft-clinic.sqlite"
set "PS_OUT=backups/paksoft-clinic-%STAMP%.sqlite"
where node >nul 2>&1
if %errorlevel%==0 (
    node -e "const fs=require('fs');const {DatabaseSync}=require('node:sqlite');const src=process.env.PS_DB,dst=process.env.PS_OUT;try{const db=new DatabaseSync(src);db.exec('PRAGMA wal_checkpoint(TRUNCATE);');db.close();}catch(e){}fs.copyFileSync(src,dst);"
) else (
    copy /y "%DB_FILE%" "%TARGET%" >nul
)

if exist "%TARGET%" (
    echo ====================================================================
    echo   [SUCCESS] Backup saved successfully!
    echo   File: %CD%\%TARGET%
    echo.
    echo   Tip: Copy this file to a USB drive or external disk for safety.
    echo ====================================================================
) else (
    echo [ERROR] Backup failed. Please make sure disk space is available.
)

echo.
pause
