@echo off
title PakSoft Clinic - TV/LED Token Display
set "DISPLAY_URL=http://localhost:3000/display"

echo Opening PakSoft Token Display in full-screen mode...
echo URL: %DISPLAY_URL%

:: Prefer Microsoft Edge or Google Chrome kiosk/app window
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
    start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app=%DISPLAY_URL% --start-fullscreen
    exit /b 0
)
if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
    start "" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" --app=%DISPLAY_URL% --start-fullscreen
    exit /b 0
)
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
    start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app=%DISPLAY_URL% --start-fullscreen
    exit /b 0
)
if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" (
    start "" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" --app=%DISPLAY_URL% --start-fullscreen
    exit /b 0
)

:: Fallback to default browser
start "" "%DISPLAY_URL%"
exit /b 0
