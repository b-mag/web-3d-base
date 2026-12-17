@echo off
setlocal
rem Starts the web app with hot reload at http://127.0.0.1:5173
cd /d "%~dp0..\.."
if not exist node_modules (
  call "%~dp0install.bat" || exit /b 1
)
start "" http://127.0.0.1:5173
call npm run dev
