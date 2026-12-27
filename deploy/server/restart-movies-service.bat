@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

if not exist "movies-api-service.exe" (
    echo [ERROR] movies-api-service.exe not found in %CD%
    echo Download WinSW-x64.exe from https://github.com/winsw/winsw/releases and rename it to movies-api-service.exe
    pause
    exit /b 1
)

echo [INFO] Stopping MoviesApiService ...
movies-api-service.exe stop

if exist "backend-api.new.jar" (
    echo [INFO] Waiting for java.exe to release backend-api.jar ...
    set "REPLACED=0"
    for /L %%i in (1,1,6) do (
        if "!REPLACED!"=="0" (
            timeout /t 2 /nobreak > nul
            move /Y "backend-api.new.jar" "backend-api.jar" > nul 2>&1
            if not errorlevel 1 (
                set "REPLACED=1"
                echo [INFO] Replaced backend-api.jar successfully.
            ) else (
                echo [WARN] File still locked ^(attempt %%i/6^), retrying ...
            )
        )
    )
    if "!REPLACED!"=="0" (
        echo [ERROR] Failed to replace backend-api.jar after retries.
        echo Check Task Manager for another java.exe process locking backend-api.jar.
        pause
        exit /b 1
    )
)

echo [INFO] Starting MoviesApiService ...
movies-api-service.exe start
if errorlevel 1 (
    echo [ERROR] Failed to start service. Run this bat as Administrator.
    pause
    exit /b 1
)

echo [INFO] Current status:
movies-api-service.exe status
pause
