@echo off
chcp 65001 >nul
cd /d "%~dp0.."
python backend\run.py
pause
