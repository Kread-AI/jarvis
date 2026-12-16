@echo off
title Jarvis
cd /d "%~dp0"
set "PY=%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
if not exist "%PY%" set "PY=python"
set "VPY=.venv\Scripts\python.exe"
if not exist "%VPY%" "%PY%" -m venv .venv
"%VPY%" -c "import tzdata, faster_whisper, kokoro_onnx" >nul 2>&1
if errorlevel 1 (
  echo Setting up Jarvis. The first time takes a few minutes.
  "%VPY%" -m pip install --quiet --disable-pip-version-check -r requirements.txt
)
"%VPY%" jarvis.py
if errorlevel 1 pause
