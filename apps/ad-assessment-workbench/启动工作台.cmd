@echo off
cd /d "%~dp0"
echo Open http://127.0.0.1:8765/ in Chrome or Edge.
python -B server.py --demo
if errorlevel 1 pause
