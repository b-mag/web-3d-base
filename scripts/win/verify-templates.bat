@echo off
setlocal
rem Generates sample projects into .generated\ and runs install, type check and unit tests in each.
rem Add --e2e to also run every generated project's end-to-end tests (slower).
cd /d "%~dp0..\.."
call npm run verify:templates -- %*
