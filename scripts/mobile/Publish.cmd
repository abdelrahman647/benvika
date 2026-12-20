@echo off
cd /d "%~dp0"
node --version >nul 2>&1 || (echo Install Node.js 22 or 24 first. & pause & exit /b 1)
node publish.mjs
pause
