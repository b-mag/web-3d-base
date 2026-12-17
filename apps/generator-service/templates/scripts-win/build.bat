@echo off
setlocal
rem Production build into apps\web\dist, then serves it at __SERVE_URL__ to try it.
cd /d "%~dp0..\.."
if not exist node_modules (
  call "%~dp0install.bat" || exit /b 1
)
call npm run build || exit /b 1
start "" __SERVE_URL__
call npm run serve
