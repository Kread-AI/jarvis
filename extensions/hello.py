"""A tiny example extension: remembers a note you type. Copy this to start your own."""
import json

DATA = None  # Jarvis sets this to a folder you may save files in


def _file():
    DATA.mkdir(parents=True, exist_ok=True)
    return DATA / "note.json"


def get(query):
    try:
        return json.loads(_file().read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {"note": ""}


def post(body):
    note = str(body.get("note", ""))[:500]
    _file().write_text(json.dumps({"note": note}), encoding="utf-8")
    return {"note": note}
