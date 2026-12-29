@echo off
setlocal
echo ============================================
echo   Aura Live AI Agent - Windows EXE Builder
echo ============================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Node.js is not installed. Download Node 20+ from https://nodejs.org
  pause
  exit /b 1
)

echo [1/4] Installing dependencies...
call npm install
if %errorlevel% neq 0 goto :error

echo [2/4] Generating Aura creature icons...
call npm run generate-icons
if %errorlevel% neq 0 goto :error

echo [3/4] Running checks and unit tests...
call npm run check && call npm test
if %errorlevel% neq 0 goto :error

echo [4/4] Building Windows EXE installer and portable EXE...
call npm run build:win
if %errorlevel% neq 0 goto :error

echo.
echo [SUCCESS] Your Windows executables are ready in the "dist" folder:
dir /b dist\*.exe
echo.
pause
exit /b 0

:error
echo.
echo [FAILED] Build stopped due to an error above.
pause
exit /b 1
