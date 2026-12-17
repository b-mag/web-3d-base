@echo off
setlocal
rem Generates the RTS-SILICON models with Meshy (text to 3D), about 30 credits per model.
rem Needs your key in the MESHY_API_KEY environment variable:  setx MESHY_API_KEY "your-key"  (then open a new window)
rem Options are passed through, for example:
rem   generate-models.bat --dry-run           show what it would do and cost, send nothing
rem   generate-models.bat --only=harvester    just one model
rem   generate-models.bat --force=harvester   regenerate a model you already have
cd /d "%~dp0..\.."
if "%MESHY_API_KEY%"=="" (
  echo MESHY_API_KEY is not set. Run:  setx MESHY_API_KEY "your-key"
  echo then open a new Command Prompt and run this again.
  exit /b 1
)
call npm run models -- %* || exit /b 1
