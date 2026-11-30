@echo off
chcp 65001 >nul
title App quan ly Spa
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Chua cai Node.js tren may nay.
  echo  Vao https://nodejs.org , tai ban "LTS", cai dat xong roi bam dup lai file nay.
  echo.
  pause
  exit /b
)
start "" cmd /c "timeout /t 2 >nul & start http://localhost:3000"
:chay
node --disable-warning=ExperimentalWarning server\index.js
rem Ma thoat 3 = khoi dong lai sau khi khoi phuc du lieu tu Google Drive
if %errorlevel%==3 goto chay
pause
