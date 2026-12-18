@echo off
title Jarvis Service demo
cd /d "%~dp0"
rem The service edition: Home, Ask Jarvis, Services and Set up. Nothing personal.
set "JARVIS_EDITION=service"
rem The demo needs only Python 3.13 (no setup, no packages). Made-up data, no AI, nothing leaves this PC.
where python >nul 2>&1 && (python demo.py) || (py -3 demo.py)
if errorlevel 1 pause
