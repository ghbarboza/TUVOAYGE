@echo off
chcp 65001 >nul
rem Cria o atalho "tuvoyage" com a logo na Area de Trabalho.
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\tuvoyage.lnk'); $s.TargetPath=(Join-Path '%~dp0' 'abrir-tuvoyage.vbs'); $s.WorkingDirectory='%~dp0'; $s.IconLocation=(Join-Path '%~dp0' 'tuvoyage.ico'); $s.Save()"
echo Atalho criado na Area de Trabalho.
pause
