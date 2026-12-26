@echo off
title PakSoft Clinic - Allow Mobile Wi-Fi Access (Firewall)

:: Request Administrator privileges if not elevated
net session >nul 2>&1
if %errorlevel% NEQ 0 (
    echo Requesting Administrator permission to configure Windows Firewall...
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b 0
)

echo ====================================================================
echo   PakSoft Clinic ERP - Windows Firewall Setup for Mobile Wi-Fi
echo ====================================================================
echo.
echo Adding inbound TCP rule for Port 3000 (Private/Local network)...

netsh advfirewall firewall delete rule name="PakSoft Clinic ERP LAN" >nul 2>&1
netsh advfirewall firewall add rule name="PakSoft Clinic ERP LAN" dir=in action=allow protocol=TCP localport=3000 profile=private,domain

if %errorlevel%==0 (
    echo.
    echo [SUCCESS] Port 3000 is now open on your local Wi-Fi network.
    echo           Android phones and other PCs on the same Wi-Fi can now
    echo           open the Clinic App and TV Display by scanning the QR code
    echo           in Settings -^> Network.
) else (
    echo.
    echo [ERROR] Could not update Windows Firewall rule.
)

echo.
pause
