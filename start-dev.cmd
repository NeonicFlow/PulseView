@echo off
setlocal
set "ELECTRON_RUN_AS_NODE="
set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
cd /d "%~dp0"
echo Запуск PulseView в режиме разработки (electron-vite dev)...
call npm.cmd run dev
endlocal
