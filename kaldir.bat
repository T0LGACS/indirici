@echo off
rem Indirici kaldirma: cift tikla. Ayrintilar kaldir.ps1 icinde.
cd /d "%TEMP%"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0kaldir.ps1"
pause
