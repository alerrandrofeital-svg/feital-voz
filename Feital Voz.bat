@echo off
rem Abre o Feital Voz: liga o servidor (se ainda não estiver ligado) e abre o navegador.
cd /d "%~dp0"
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing http://localhost:3910/api/projetos -TimeoutSec 1 | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 (
  start "Feital Voz (servidor)" /min node server.mjs
  timeout /t 1 /nobreak >nul
)
start "" http://localhost:3910
