@echo off
title PakSoft Clinic - Remove Desktop Shortcut

set "SHORTCUT=%USERPROFILE%\Desktop\PakSoft Clinic Management.lnk"
if exist "%SHORTCUT%" (
    del /f /q "%SHORTCUT%"
    echo [SUCCESS] Desktop shortcut removed.
) else (
    echo [INFO] No desktop shortcut found.
)

echo.
echo Note: Your clinic database (data\paksoft-clinic.sqlite) and backups
echo       were NOT deleted so no patient records are lost.
echo.
pause
