"""The Watchtower's Sentry: checks that the things the town depends on still work, and says so in plain words.

It only looks. It never changes anything, and it tells the owner at most once a day about each problem.
Pure functions; jarvis.py supplies the facts (what is installed, how old, what the log says).
"""
import re
from datetime import date

OLD_TOOL_DAYS = 75           # yt-dlp breaks when a site changes, so an old copy is a real risk
LOOP_MINUTES = 150           # the hourly loop should have run within this many minutes
VERSION = re.compile(r"^(\d{4})\.(\d{2})\.(\d{2})")


def tool_age(version, today):
    """Days since a yt-dlp style version (2026.12.06), or None."""
    m = VERSION.match(str(version or "").strip())
    if not m:
        return None
    try:
        return (today - date(int(m[1]), int(m[2]), int(m[3]))).days
    except ValueError:
        return None


def checks(facts, today):
    """The rows the Watchtower shows: {label, ok, detail, fix}. facts come from jarvis.py."""
    rows = []

    def row(label, ok, detail, fix=""):
        rows.append({"label": label, "ok": bool(ok), "detail": detail, "fix": "" if ok else fix})

    age = tool_age(facts.get("ytdlp"), today)
    if not facts.get("ytdlp"):
        row("Video downloader (yt-dlp)", False, "not found", "Clips from links and the Prospector need yt-dlp. Install it.")
    else:
        row("Video downloader (yt-dlp)", age is None or age <= OLD_TOOL_DAYS,
            f"version {facts['ytdlp']}" + (f", {age} days old" if age is not None else ""),
            "It is getting old and sites change often. Update it (winget upgrade yt-dlp).")
    row("Memory vault", facts.get("vault_ok", True), "found" if facts.get("vault_ok", True) else "missing",
        "The vault folder cannot be reached, so notes cannot be saved.")
    minutes = facts.get("loop_minutes")
    row("Hourly loop", minutes is None or minutes <= LOOP_MINUTES,
        "no pass yet" if minutes is None else f"last ran {minutes} minutes ago",
        "The hourly background loop has stopped, so nothing runs by itself. Restart Jarvis.")
    row("Data files", facts.get("data_ok", True), "readable" if facts.get("data_ok", True) else "a data file is damaged",
        "A saved file could not be read. The backups folder has copies from earlier days.")
    return rows


def problems(rows):
    return [r for r in rows if not r["ok"]]


def to_tell(rows, told, today):
    """Problems the owner has not been told about today. told: {label: 'YYYY-MM-DD'}."""
    return [r for r in problems(rows) if told.get(r["label"]) != today.isoformat()]


def view(rows, checked):
    bad = problems(rows)
    return {"rows": rows, "checked": checked, "ok": not bad,
            "summary": "Everything the town depends on is working." if not bad else f"{len(bad)} thing{'s' if len(bad) != 1 else ''} to look at."}
