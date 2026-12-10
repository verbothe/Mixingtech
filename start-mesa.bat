@echo off
REM Inicia a PONTE ligada a uma mesa X-Air real.
REM Troque o IP abaixo pelo IP da sua mesa (veja no app X AIR Edit ou no roteador).
cd /d "%~dp0"
set MIXER_IP=192.168.0.10
echo Iniciando Mix Monitor ligado a mesa em %MIXER_IP% ...
echo Abra http://localhost:8080 no PC, ou http://IP-DO-PC:8080 no celular.
node bridge\bridge.js --mixer %MIXER_IP% --port 8080
pause
