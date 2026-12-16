"""Keeps Jarvis's own background Claude work from eating the plan.

It uses the numbers Claude Code already reports (providers.LIMITS), so it asks for nothing extra.
Your own questions are never held back. Only the background jobs are: learning from chats,
pulling to-dos out of a debrief and the Missions scout.

  careful (70% or more of either window): background jobs use the small, cheap model.
  low     (90% or more):                   background jobs wait until the window resets.
"""
import time
from datetime import datetime

import providers

CAREFUL = 70
LOW = 90


def status(now=None):
    """{"level": ok|careful|low, "percent": int, "label": str, "resets_at": number or 0}"""
    now = now or time.time()
    found = providers.LIMITS.get("windows", {})
    worst = {"level": "ok", "percent": 0, "label": "", "resets_at": 0}
    for name, label in (("five_hour", "Right now"), ("seven_day", "This week")):
        part = found.get(name) or {}
        used = part.get("utilization")
        resets = part.get("resetsAt") or 0
        if not isinstance(used, (int, float)) or (resets and resets <= now):
            continue  # no reading, or that period has already started over
        percent = int(used * 100)
        if percent >= worst["percent"]:
            worst.update(percent=percent, label=label, resets_at=resets)
    worst["level"] = "low" if worst["percent"] >= LOW else "careful" if worst["percent"] >= CAREFUL else "ok"
    return worst


def _clock(when):
    return datetime.fromtimestamp(when).strftime("%I:%M %p").lstrip("0") if when else "later"


def message(now=None):
    """One plain sentence for the page, or '' when all is fine."""
    s = status(now)
    if s["level"] == "ok":
        return ""
    if s["level"] == "careful":
        return (f"Claude is {s['percent']}% used ({s['label'].lower()}). Background jobs are using "
                "the small model to save your plan.")
    return (f"Claude is {s['percent']}% used ({s['label'].lower()}). Background jobs are on hold "
            f"until about {_clock(s['resets_at'])}. Your own questions still go through.")


def model_for(provider, model, now=None):
    """The model a background job should use right now."""
    if provider == "claude" and status(now)["level"] != "ok":
        return "haiku"
    return model


def hold_reason(provider, now=None):
    """Why a background job should wait, or '' when it can go ahead."""
    if provider == "claude" and status(now)["level"] == "low":
        return message(now)
    return ""
