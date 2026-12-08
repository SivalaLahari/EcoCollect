@echo off
REM Double-click to start EcoCollect on your Windows laptop (needs Python from python.org).
echo Starting EcoCollect at http://localhost:5500  (close this window to stop)
start "" http://localhost:5500
python -m http.server 5500
if errorlevel 1 py -m http.server 5500
pause
