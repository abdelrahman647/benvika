@echo off
setlocal
set "REPO=D:\Benvika"
if not exist "%REPO%\.git" set /p "REPO=Enter the full path to your Benvika Git checkout without quotes: "
cd /d "%REPO%" || (pause & exit /b 1)
node "%~dp0sync.mjs"
pause
