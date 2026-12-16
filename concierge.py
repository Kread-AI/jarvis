"""The Concierge: a short "while you were away" note, made only from what the town already recorded.

No AI. It reads the autopilot log (what each building did and when), the counts of things waiting for the owner, and says
what changed since the owner last looked. Pure functions; jarvis.py supplies the log, the counts and the clock.
"""
from datetime import datetime, timedelta

LOOK_BACK = timedelta(hours=18)      # when the owner has never looked, or looked long ago
KINDS = {"brain": "The Thinker", "gazette": "The Gazette", "town": "The Idea scout", "backup": "The backup",
         "prospect": "The Prospector", "kit": "The Story press", "sentry": "The Sentry", "reminder": "A reminder",
         "sample": "The sample factory"}


def since(seen, now):
    """When to start counting: the last time the owner looked, but never more than a day and a half back."""
    try:
        last = datetime.fromisoformat(seen)
    except (TypeError, ValueError):
        return now - LOOK_BACK
    return max(last, now - timedelta(hours=36))


def digest(log, seen, now, waiting):
    """{'lines': [...], 'since': iso, 'quiet': bool}.

    log: the autopilot log, newest first. waiting: ready-made phrases for what needs the owner, empty ones left out."""
    start = since(seen, now)
    lines = []
    for item in reversed(log if isinstance(log, list) else []):          # oldest first, so it reads in order
        try:
            at = datetime.fromisoformat(str(item.get("at")))
        except (AttributeError, ValueError):
            continue
        if at < start or item.get("kind") in ("control",):
            continue
        who = KINDS.get(item.get("kind"), "The town")
        text = str(item.get("text", "")).rstrip(".")
        line = f"{at.strftime('%H:%M')}  {who}: {text}."
        if line not in lines:
            lines.append(line)
    asks = [w for w in waiting if w]
    return {"lines": lines[-12:], "waiting": asks, "since": start.isoformat(timespec="minutes"),
            "quiet": not lines and not asks}
