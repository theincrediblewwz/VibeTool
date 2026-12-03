@echo off
setlocal
set "ELECTRON_RUN_AS_NODE=1"
"%~dp0VibeTool.exe" "%~dp0resources\app\bin\vibetool.js" %*
exit /b %errorlevel%
