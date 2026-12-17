@echo off
setlocal
rem Type checks, unit tests and end-to-end tests. Stops at the first failing stage.
cd /d "%~dp0..\.."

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
echo Tests failed. For e2e failures, open playwright-report\index.html for screenshots and traces.
exit /b 1
