@echo off
setlocal
set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
cd /d "%~dp0"
echo Генерация иконок...
call npm.cmd run build:icon
if errorlevel 1 pause & exit /b 1
echo Сборка NSIS-установщика Windows x64...
call npm.cmd run build:win
if errorlevel 1 pause & exit /b 1
echo Готово! Установщик находится в папке dist\
pause
endlocal
