@echo off
setlocal
cd /d "%~dp0"

echo [1/2] Compiling Vlc.java ...
javac -encoding UTF-8 Vlc.java
if errorlevel 1 (
    echo [ERROR] javac failed.
    pause
    exit /b 1
)

echo [2/2] Copying files to C:\kidou ...
if not exist "C:\kidou" mkdir "C:\kidou"
copy /Y "Vlc*.class" "C:\kidou\" >nul
copy /Y "kidou.bat" "C:\kidou\kidou.bat" >nul
copy /Y "tile-vlc.ps1" "C:\kidou\tile-vlc.ps1" >nul

echo [OK] Deployed to C:\kidou successfully.
endlocal
