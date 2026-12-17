@echo off
setlocal
rem Hot-reload mode for working on the generator itself: wizard at http://127.0.0.1:5173
cd /d "%~dp0..\.."
if not exist node_modules (
  call "%~dp0install.bat" || exit /b 1
)
start "" http://127.0.0.1:5173
call npm run dev
