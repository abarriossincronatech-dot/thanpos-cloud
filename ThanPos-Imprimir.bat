@echo off
setlocal

rem ============================================================
rem  ThanPos Cloud - acceso directo con impresion sin dialogo
rem  1. Cambia URL por la direccion de tu despliegue en Vercel.
rem  2. Ajusta CHROME si tu navegador esta en otra ruta.
rem ============================================================

set "URL=https://thanpos-cloud.vercel.app"
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"

if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"

if not exist "%CHROME%" (
  echo No se encontro Google Chrome en este equipo.
  echo Abre ThanPos manualmente en tu navegador.
  pause
  exit /b 1
)

start "" "%CHROME%" --kiosk-printing --app="%URL%" --new-window
exit /b 0
