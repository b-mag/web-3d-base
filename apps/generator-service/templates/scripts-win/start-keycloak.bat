@echo off
setlocal
rem Starts the local Keycloak sign-in server in Docker (http://localhost:8080).
rem Test users (username / password): viewer / viewer, operator / operator, admin / admin
rem Admin console: http://localhost:8080/admin  (admin / admin)
cd /d "%~dp0..\.."
where docker >nul 2>nul
if errorlevel 1 (
  echo Docker was not found. Install Docker Desktop and start it, then run this again.
  exit /b 1
)
docker compose -f infra\keycloak\docker-compose.yml up -d || exit /b 1
echo.
echo Keycloak is starting. The first start takes about a minute.
echo When http://localhost:8080/realms/app opens in a browser, sign-in is ready.
