@echo off
title Sign in to websites (RTL Runner browser)
cd /d "%~dp0"
echo Close the RTL Runner window first if a job is running (both use the same browser profile).
call npm install --no-audit --no-fund >nul 2>&1
call npx playwright install chromium >nul 2>&1
node signin.mjs
echo Saved. You can start the runner again.
pause
