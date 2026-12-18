#!/bin/bash
# Jarvis demo on a Mac or Linux: made-up data, no AI, nothing leaves this computer. Needs only Python 3.
cd "$(dirname "$0")" || exit 1
export JARVIS_EDITION=service   # the service edition: Home, Ask Jarvis, Services and Set up
PY="$(command -v python3.13 || command -v python3)"
[ -z "$PY" ] && { echo "Python 3 was not found."; read -r -p "Press Return to close"; exit 1; }
"$PY" demo.py || read -r -p "Press Return to close"
