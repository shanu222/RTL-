@echo off
title RTL Runner - install
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Install it from https://nodejs.org then run this again. & pause & exit /b 1)
echo Installing the runner (one time)...
call npm install --no-audit --no-fund
echo.
echo Installing the browser it uses for Play Console and other websites...
call npx -y playwright install chromium
echo.
echo Done. Now double-click "Start RTL Runner.bat".
pause
