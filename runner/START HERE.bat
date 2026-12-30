@echo off
title RTL Command Center - Setup and Start
cd /d "%~dp0"
echo ============================================
echo   RTL Command Center - one-click setup
echo   (safe to run again any time)
echo ============================================
echo.
where node >nul 2>&1
if errorlevel 1 (
  echo [1/4] Installing Node.js ...
  winget install -e --id OpenJS.NodeJS.LTS --silent --accept-package-agreements --accept-source-agreements
  set "PATH=%PATH%;C:\Program Files\nodejs;%APPDATA%\npm"
  where node >nul 2>&1
  if errorlevel 1 (
    echo.
    echo Node.js could not be installed automatically.
    echo Install it from https://nodejs.org ^(LTS^), then run START HERE again.
    pause
    exit /b 1
  )
) else (
  echo [1/4] Node.js is installed.
)
echo [2/4] Getting the runner ready ...
call npm install --no-audit --no-fund >nul 2>&1
call npx playwright install chromium >nul 2>&1
echo [3/4] Claude login ...
if exist "%USERPROFILE%\.claude\.credentials.json" (
  echo       Already logged in to Claude on this PC.
) else (
  call npm install -g @anthropic-ai/claude-code >nul 2>&1
  echo       A browser will open - sign in with your Claude account.
  call claude auth login
  if errorlevel 1 (
    echo       If no browser opened: type  /login  then Enter, sign in, then type  /exit
    call claude
  )
)
echo [4/4] Starting the runner ...
echo.
echo First time on this PC it asks your Record Book username and secret code - once.
echo After that it starts by itself when Windows starts.
echo Website sign-ins: do them from the phone app (Access - Sign in from phone).
echo.
node runner.mjs
pause
