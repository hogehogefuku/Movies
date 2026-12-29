@echo off
setlocal
cd /d "%~dp0"

set "TASK_NAME=MoviesApiAutoDeploy"
set "SCRIPT_PATH=%~dp0auto-apply-deploy.bat"

if not exist "%SCRIPT_PATH%" (
    echo [ERROR] auto-apply-deploy.bat not found in %~dp0
    pause
    exit /b 1
)

echo [INFO] Registering scheduled task "%TASK_NAME%" (SYSTEM, every 1 minute) ...
schtasks /Create /TN "%TASK_NAME%" /SC MINUTE /MO 1 /RU SYSTEM /RL HIGHEST /F /TR "cmd.exe /c \"%SCRIPT_PATH%\""
if errorlevel 1 (
    echo [ERROR] Failed to register task. Please right-click and "Run as Administrator".
    pause
    exit /b 1
)

echo [INFO] Starting task immediately ...
schtasks /Run /TN "%TASK_NAME%" > nul 2>&1

echo.
echo [OK] Auto-deploy task "%TASK_NAME%" is now active!
echo      From now on, running deploy-all.bat on your dev PC will automatically restart MoviesApiService.
pause
