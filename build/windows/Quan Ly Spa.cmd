@echo off
chcp 65001 >nul
title Quan ly Spa - giu cua so nay mo trong luc dung app
cd /d "%~dp0"
rem Du lieu luu rieng, khong mat khi cai lai / cap nhat app
set "SPA_DATA_DIR=%APPDATA%\QuanLySpa\data"
if not exist "%SPA_DATA_DIR%" mkdir "%SPA_DATA_DIR%"
start "" cmd /c "timeout /t 2 >nul & start http://localhost:3000"
:chay
rem "an" = chay an (mo tu bieu tuong): ghi thong bao vao nhat-ky.txt thay vi hien cua so den
if /i "%~1"=="an" (
  "%~dp0node.exe" --disable-warning=ExperimentalWarning server\index.js >> "%SPA_DATA_DIR%\nhat-ky.txt" 2>&1
) else (
  "%~dp0node.exe" --disable-warning=ExperimentalWarning server\index.js
)
rem Ma thoat 3 = khoi dong lai sau khi khoi phuc du lieu tu Google Drive
if %errorlevel%==3 goto chay
