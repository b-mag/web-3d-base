@echo off
setlocal
rem Type check, unit tests and end-to-end tests. Stops at the first failing stage.
cd /d "%~dp0..\.."
if not exist node_modules (
  call "%~dp0install.bat" || exit /b 1
)

echo === Type check ===
call npm run typecheck || goto :failed
echo === Unit tests ===
call npm run test || goto :failed
echo === End-to-end tests ===
call npm run test:e2e || goto :failed

echo.
echo All tests passed.
exit /b 0

:failed
echo.
echo Tests failed. For end-to-end failures open playwright-report\index.html for screenshots and traces.
exit /b 1
