@echo off
setlocal
set "TASK_NAME=MoviesApiAutoDeploy"

echo [INFO] Removing scheduled task "%TASK_NAME%" ...
schtasks /Delete /TN "%TASK_NAME%" /F
if errorlevel 1 (
    echo [WARN] Task not found or permission denied. Run as Administrator if needed.
    pause
    exit /b 1
)

echo [OK] Removed "%TASK_NAME%".
pause
