@echo off
title Put Campus360 online
color 1F
powershell -ExecutionPolicy Bypass -File "%~dp0deploy.ps1"
echo.
echo If you see an error above, take a picture of this window and send it to Claude.
pause
