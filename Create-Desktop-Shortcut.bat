@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
for %%I in ("%SCRIPT_DIR%..") do set "ROOT_DIR=%%~fI"
set "TARGET=%ROOT_DIR%\INSTALL-AND-RUN.bat"
set "SHORTCUT=%USERPROFILE%\Desktop\PakSoft Clinic Management.lnk"

powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $sc = $ws.CreateShortcut('%SHORTCUT%'); $sc.TargetPath = '%TARGET%'; $sc.WorkingDirectory = '%ROOT_DIR%'; $sc.Description = 'PakSoft Advanced Clinic Management System'; $sc.Save()"

if /I not "%~1"=="--silent" (
    echo Desktop shortcut created: "PakSoft Clinic Management"
    pause
)
