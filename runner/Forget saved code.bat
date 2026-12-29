@echo off
cd /d "%~dp0"
del /q secret.dat 2>nul
del /q "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\RTL Runner.cmd" 2>nul
echo Saved code removed and auto-start turned off. Next start will ask for the code.
pause
