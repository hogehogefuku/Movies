@echo off
setlocal
cd /d "%~dp0"

set "JAVA_EXE=C:\app\java21\bin\java.exe"

if not exist "%JAVA_EXE%" (
    echo [ERROR] Java 21 not found: %JAVA_EXE%
    echo Check that C:\app\java21\bin\java.exe exists, or edit JAVA_EXE in this bat file.
    pause
    exit /b 1
)

if not exist "application-prod.yml" (
    echo [ERROR] application-prod.yml not found in %CD%
    echo Copy application-prod.yml.example to application-prod.yml and set DB password.
    pause
    exit /b 1
)

if exist "backend-api.new.jar" (
    echo [INFO] Applying backend-api.new.jar ...
    move /Y "backend-api.new.jar" "backend-api.jar" > nul
)

if not exist "backend-api.jar" (
    echo [ERROR] backend-api.jar not found in %CD%
    pause
    exit /b 1
)

echo [INFO] Starting Movies Manager API on port 8081 ...
"%JAVA_EXE%" -Xms256m -Xmx1024m -jar "backend-api.jar" --spring.profiles.active=prod
set "EXIT_CODE=%ERRORLEVEL%"
echo.
echo [ERROR] Process exited with code %EXIT_CODE%.
pause
exit /b %EXIT_CODE%
