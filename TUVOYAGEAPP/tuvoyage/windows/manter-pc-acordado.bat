@echo off
chcp 65001 >nul
rem Impede o PC de suspender enquanto estiver na tomada (rode uma vez).
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
echo Pronto: o PC nao vai mais dormir quando estiver na tomada.
pause
