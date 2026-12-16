"""Jarvis as a PC app: run by pythonw, so there is no black terminal window.

Starts the server quietly if it is not already running, then opens it in its own window (no tabs or
address bar). Closing the window leaves the small server running, so the next open is instant.
"""
import ctypes
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PORT = int(os.environ.get("JARVIS_PORT", 8765))


def running():
    with socket.socket() as probe:
        probe.settimeout(0.5)
        return probe.connect_ex(("127.0.0.1", PORT)) == 0


def start_server():
    """Start jarvis.py in the background and wait for it. False if it never answered."""
    python = ROOT / ".venv" / "Scripts" / "python.exe"
    if not python.exists():  # first run on this PC: the .bat does the setup where it can be seen
        os.startfile(ROOT / "Start Jarvis.bat")
        sys.exit()
    log = Path(os.environ.get("JARVIS_DATA", ROOT / "data")) / "jarvis.log"
    log.parent.mkdir(parents=True, exist_ok=True)
    with log.open("w", encoding="utf-8") as out:
        # A hidden console, which the programs Jarvis runs share, so none of them flashes a window.
        subprocess.Popen([str(python), "-u", "jarvis.py"], cwd=ROOT, stdin=subprocess.DEVNULL, stdout=out,
                         stderr=subprocess.STDOUT, env={**os.environ, "JARVIS_NO_BROWSER": "1"},
                         creationflags=subprocess.CREATE_NO_WINDOW)
    for _ in range(150):
        if running():
            return True
        time.sleep(0.2)
    return False


def main():
    if not running() and not start_server():
        ctypes.windll.user32.MessageBoxW(None, "Jarvis did not start. Details are in data\\jarvis.log in the "
                                         "project folder.", "Jarvis", 0x10)
        return
    sys.path.insert(0, str(ROOT))
    import jarvis
    jarvis.open_app(f"http://localhost:{PORT}")


if __name__ == "__main__":
    main()
