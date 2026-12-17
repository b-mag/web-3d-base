@echo off
setlocal
rem Builds the wizard and starts the generator at http://127.0.0.1:4300
cd /d "%~dp0..\.."
if not exist node_modules (
  echo Packages are not installed yet. Running install first...
  call "%~dp0install.bat" || exit /b 1
)
start "" http://127.0.0.1:4300
call npm run start
