#!/bin/bash
# Start Jarvis on a Mac. Double-click this file (first time: right-click > Open).
# Keep this window open. Close it to stop Jarvis.
cd "$(dirname "$0")" || exit 1
export JARVIS_EDITION=service   # the service edition: Home, Ask Jarvis, Services and Set up
PY="$(command -v python3.13 || command -v python3.12 || command -v python3)"
if [ -z "$PY" ]; then
  echo "Python 3 was not found. Install it from python.org or with: brew install python"
  read -r -p "Press Return to close"; exit 1
fi
[ -d .venv ] || "$PY" -m venv .venv
if ! .venv/bin/python -c "import tzdata, faster_whisper, kokoro_onnx" >/dev/null 2>&1; then
  echo "Setting up Jarvis. The first time takes a few minutes."
  .venv/bin/python -m pip install --quiet --disable-pip-version-check -r requirements.txt
fi
.venv/bin/python jarvis.py || read -r -p "Press Return to close"
