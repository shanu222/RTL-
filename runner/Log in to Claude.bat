@echo off
title Log in to Claude
echo Installing Claude Code (one time)...
call npm install -g @anthropic-ai/claude-code
echo.
echo A browser will open. Sign in with the SAME Claude account you use now (your plan).
call claude auth login
if errorlevel 1 (
  echo.
  echo If no browser opened: Claude Code will start now. Type  /login  and press Enter, sign in, then type  /exit
  call claude
)
echo.
echo Done. Close the runner window and start "Start RTL Runner.bat" again.
pause
