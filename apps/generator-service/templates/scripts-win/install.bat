@echo off
setlocal
rem Installs npm packages and the Playwright browser used by the end-to-end tests.
cd /d "%~dp0..\.."

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node.js 22 LTS or newer from https://nodejs.org and run this again.
  exit /b 1
)
for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node"') do set NODE_MAJOR=%%v
if %NODE_MAJOR% LSS 22 (
  echo Node.js 22 or newer is required. You have:
  node -v
  exit /b 1
)

echo Installing npm packages...
call npm install || exit /b 1

echo Installing the Playwright Chromium browser for end-to-end tests...
call npx playwright install chromium || exit /b 1

echo.
echo Done. Run scripts\win\start-web.bat to start the application.
