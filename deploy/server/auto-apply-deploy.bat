@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

set "READY_FILE=deploy.ready"
set "LOCK_FILE=deploy.applying"
set "DONE_FILE=deploy.done"
set "LOG_FILE=deploy-auto.log"

if exist "%LOCK_FILE%" exit /b 0

for /L %%w in (1,1,11) do (
    if exist "%READY_FILE%" goto :APPLY
    if %%w LSS 11 timeout /t 5 /nobreak > nul
)
exit /b 0

:APPLY
move /Y "%READY_FILE%" "%LOCK_FILE%" > nul 2>&1
if errorlevel 1 exit /b 0

echo [%date% %time%] === Auto-deploy triggered ===>> "%LOG_FILE%"

if not exist "movies-api-service.exe" (
    echo [%date% %time%] [ERROR] movies-api-service.exe not found.>> "%LOG_FILE%"
    echo ERROR: movies-api-service.exe not found> "%DONE_FILE%"
    del /F /Q "%LOCK_FILE%" > nul 2>&1
    exit /b 1
)

echo [%date% %time%] Stopping MoviesApiService ...>> "%LOG_FILE%"
movies-api-service.exe stop >> "%LOG_FILE%" 2>&1

if exist "backend-api.new.jar" (
    set "REPLACED=0"
    for /L %%i in (1,1,10) do (
        if "!REPLACED!"=="0" (
            timeout /t 2 /nobreak > nul
            move /Y "backend-api.new.jar" "backend-api.jar" > nul 2>&1
            if not errorlevel 1 (
                set "REPLACED=1"
                echo [%date% %time%] Replaced backend-api.jar successfully.>> "%LOG_FILE%"
            ) else (
                echo [%date% %time%] Waiting for JAR lock release ^(attempt %%i/10^) ...>> "%LOG_FILE%"
            )
        )
    )
    if "!REPLACED!"=="0" (
        echo [%date% %time%] [ERROR] Failed to replace backend-api.jar.>> "%LOG_FILE%"
        movies-api-service.exe start >> "%LOG_FILE%" 2>&1
        echo ERROR: Failed to replace backend-api.jar> "%DONE_FILE%"
        del /F /Q "%LOCK_FILE%" > nul 2>&1
        exit /b 1
    )
)

echo [%date% %time%] Starting MoviesApiService ...>> "%LOG_FILE%"
movies-api-service.exe start >> "%LOG_FILE%" 2>&1
if errorlevel 1 (
    echo [%date% %time%] [ERROR] Failed to start MoviesApiService.>> "%LOG_FILE%"
    echo ERROR: Failed to start MoviesApiService> "%DONE_FILE%"
    del /F /Q "%LOCK_FILE%" > nul 2>&1
    exit /b 1
)

echo [%date% %time%] Auto-deploy finished successfully.>> "%LOG_FILE%"
echo OK %date% %time%> "%DONE_FILE%"
del /F /Q "%LOCK_FILE%" > nul 2>&1
exit /b 0
