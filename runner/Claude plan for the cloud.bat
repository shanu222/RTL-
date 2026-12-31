@echo off
title Claude plan for the cloud server
echo This makes a token so the cloud server can use your own Claude plan.
call npm install -g @anthropic-ai/claude-code
echo.
echo A browser opens. Sign in with your Claude account and allow it.
echo Then copy the token that starts with sk-ant-oat and paste it in the
echo RTL app: Settings, Claude, Claude plan token, Save. Don't share it with anyone.
echo.
call claude setup-token
echo.
pause
