@echo off
title RTL Command Center - Runner (main PC)
cd /d "%~dp0"
echo Making this PC the active runner (any other PC will stand by) ...
node runner.mjs --takeover
pause
