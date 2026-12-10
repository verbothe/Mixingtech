@echo off
REM Inicia o MODO OFFLINE (demo, sem mesa). Abra http://localhost:8080 no navegador.
cd /d "%~dp0"
echo Iniciando Mix Monitor em MODO OFFLINE...
node bridge\bridge.js --offline --port 8080
pause
