@echo off
setlocal
set "ELECTRON_RUN_AS_NODE="
set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
cd /d "%~dp0"
if not exist "out\main\index.js" (
  echo Сборка приложения PulseView...
  call npm.cmd run build
  if errorlevel 1 pause & exit /b 1
)
echo Запуск PulseView...
call npx.cmd electron .
endlocal
