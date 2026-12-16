"""How much of each AI plan has been used, as percentages only.

Claude Code reports it on every run. ChatGPT plan numbers come from the logs the Codex app keeps on
this PC (only the numbers are taken from them). ElevenLabs has a subscription lookup. Muse reports
nothing. A percentage is given only when a service really reported it.
"""
import json
import os
import threading
import time
import urllib.request
from datetime import datetime
from pathlib import Path

import providers
import spend

OLD_AFTER = 60 * 60  # seconds before a reading is called old
ASK_CLAUDE_EVERY = 20 * 60  # a tiny request on the plan, only while the dashboard is open
ASK_ELEVEN_EVERY = 10 * 60
CODEX_LOGS = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex") / "sessions"
ELEVEN_URL = "https://api.elevenlabs.io/v1/user/subscription"

LOCK = threading.Lock()
ASKED = {"claude": 0.0}
ELEVEN = {"windows": [], "at": 0.0, "asked": 0.0, "key": ""}


def _window(label, percent, resets_at, now):
    """One meter, or None once its period has started over (the old figure no longer holds)."""
    if not isinstance(percent, (int, float)) or (resets_at and resets_at <= now):
        return None
    # Rounded down, so a warning never appears beside a figure that looks below its line.
    meter = {"label": label, "used_percent": min(max(int(round(percent, 6)), 0), 100)}
    if resets_at:
        meter["resets_at"] = resets_at
    return meter


def _service(windows=(), at=0.0, now=0.0):
    windows = [w for w in windows if w]
    return {"windows": windows, "old": bool(windows) and now - at >= OLD_AFTER}


def _ask_claude():
    try:
        with spend.job("Reading your plan's meters"):
            providers.chat("claude", None, "haiku", "Reply with the single word ok.",
                           [{"role": "user", "content": "ok"}])
    except providers.ProviderError as e:
        print("Could not read Claude usage:", e)


def claude(now):
    if not providers.claude_path():
        return _service()
    stale = now - providers.LIMITS.get("at", 0) >= ASK_CLAUDE_EVERY
    if stale and now - ASKED["claude"] >= ASK_CLAUDE_EVERY:
        ASKED["claude"] = now
        _ask_claude()
    return _service(meters(now), providers.LIMITS.get("at", 0), now)


def meters(now):
    """The last reading Claude Code gave, without asking for a new one."""
    found = providers.LIMITS.get("windows", {})
    windows = []
    for name, label in (("five_hour", "Right now"), ("seven_day", "This week")):
        part = found.get(name) or {}
        used = part.get("utilization")
        windows.append(_window(label, used * 100 if isinstance(used, (int, float)) else None,
                               part.get("resetsAt"), now))
    return windows


def _codex_reading(line):
    """(when, limits) from one log line, or None."""
    if b'"rate_limits"' not in line:
        return None
    try:
        row = json.loads(line)
        limits = row["payload"]["rate_limits"]
        when = datetime.fromisoformat(row["timestamp"]).timestamp()
        if not (limits.get("primary") or limits.get("secondary")):
            return None
    except (ValueError, KeyError, TypeError, AttributeError):
        return None
    return when, limits


def _newest_codex():
    best = None
    try:
        logs = sorted(((p.stat().st_mtime, p) for p in CODEX_LOGS.rglob("*.jsonl")), reverse=True)
        for changed, log in logs[:40]:
            if best and changed < best[0]:
                break  # nothing in this file or the rest can be newer
            with log.open("rb") as file:
                file.seek(max(0, log.stat().st_size - 2_000_000))
                for line in reversed(file.read().splitlines()):
                    found = _codex_reading(line)
                    if found:
                        if not best or found[0] > best[0]:
                            best = found
                        break
    except OSError as e:
        print("Could not read ChatGPT usage:", e)
    return best


def chatgpt(now):
    found = _newest_codex()
    if not found:
        return _service()
    when, limits = found
    windows = []
    for part in (limits.get("primary"), limits.get("secondary")):
        if part:
            minutes = part.get("window_minutes") or 0
            label = "Right now" if minutes < 1440 else "This week" if minutes <= 10080 else "This month"
            windows.append(_window(label, part.get("used_percent"), part.get("resets_at"), now))
    return _service(windows, when, now)


def elevenlabs(key, now):
    if not key:
        return _service()
    if key != ELEVEN["key"]:
        ELEVEN.update(windows=[], at=0.0, asked=0.0, key=key)
    if now - ELEVEN["asked"] >= ASK_ELEVEN_EVERY:
        ELEVEN["asked"] = now
        try:
            request = urllib.request.Request(ELEVEN_URL, headers={"xi-api-key": key})
            with urllib.request.urlopen(request, timeout=20) as response:
                data = json.load(response)
            used = 100 * data["character_count"] / data["character_limit"]
            ELEVEN.update(at=now, windows=[_window(
                "This month", used, data.get("next_character_count_reset_unix"), now)])
        except (OSError, ValueError, KeyError, TypeError, ZeroDivisionError) as e:
            print("Could not read ElevenLabs usage:", type(e).__name__)
    return _service(ELEVEN["windows"], ELEVEN["at"], now)


def read(eleven_key, now=None):
    """Every AI service, ready for the page."""
    now = now or time.time()
    with LOCK:  # two page loads at once must not ask twice
        return {"claude": claude(now), "openai": chatgpt(now), "meta": _service(),
                "elevenlabs": elevenlabs(eleven_key, now)}
