@echo off
chcp 65001 >nul
title tuvoyage (nao feche esta janela)
cd /d "%~dp0.."
echo Iniciando o tuvoyage... acesse http://localhost:3000
node --disable-warning=ExperimentalWarning server\index.js
echo.
echo O servidor parou. Veja a mensagem acima.
pause
