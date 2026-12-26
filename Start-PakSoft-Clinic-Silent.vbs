Set WshShell = CreateObject("WScript.Shell")
WshShell.Run chr(34) & CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName) & "\Start-PakSoft-Clinic.bat" & Chr(34), 0
Set WshShell = Nothing
