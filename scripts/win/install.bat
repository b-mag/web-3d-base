@echo off
setlocal
rem Installs everything web-3d-base needs: npm packages and the Playwright browser for e2e tests.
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
call npm install
if errorlevel 1 exit /b 1

echo Installing the Playwright Chromium browser for end-to-end tests...
call npx playwright install chromium
if errorlevel 1 exit /b 1

echo.
echo Done. Run scripts\win\start-generator.bat to open the wizard.
