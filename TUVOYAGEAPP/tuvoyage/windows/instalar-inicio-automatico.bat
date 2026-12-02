@echo off
chcp 65001 >nul
rem Liga o tuvoyage + ngrok sozinhos (escondidos) quando voce entrar no Windows.
set "VBS=%~dp0iniciar-tudo.vbs"
set "DEST=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\tuvoyage.vbs"
> "%DEST%" echo CreateObject("WScript.Shell").Run "wscript.exe ""%VBS%""", 0, False
echo Pronto! Servidor + ngrok vao iniciar sozinhos quando voce ligar o PC.
echo Para desfazer, apague: %DEST%
pause
