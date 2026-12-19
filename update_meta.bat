@echo off
chcp 65001 >nul
echo ===================================================
echo   TFT Meta Lab - 一鍵抓取並更新最新 Meta 數據庫
echo ===================================================
cd /d "%~dp0"
python scripts/update_all.py
echo.
pause
