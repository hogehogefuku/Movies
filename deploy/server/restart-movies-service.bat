@echo off
setlocal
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
    echo [INFO] Applying backend-api.new.jar ...
    move /Y "backend-api.new.jar" "backend-api.jar" > nul
    if errorlevel 1 (
        echo [ERROR] Failed to replace backend-api.jar. Run this bat as Administrator.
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
