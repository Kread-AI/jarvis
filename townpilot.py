"""How busy the agent town works on its own, and how much of the owner's Claude plan it may use.

Three levels. Each one sets how often the extra study rounds run, how full the plan may be before the town stops
starting new work, and when the Idea scout writes new film ideas by itself. The plan reading comes from guard.py, which
already moves background work to the small model at 70% and holds it at 90%, so the ceilings here sit below that.
Nothing the town makes is posted or spent: ideas and scripts still wait for the owner's check-off.
Pure functions; jarvis.py supplies the clock and the plan reading.
"""
import time

DEFAULT = "balanced"
LEVELS = {
    "gentle": {"label": "Gentle", "catch_up_every": 180 * 60, "catch_up_below": 35, "ideas_below": 3,
               "ideas_every": 24 * 3600, "ceiling": 50,
               "blurb": "The daily study and one batch of film ideas a day. Starts nothing once the plan is half used."},
    "balanced": {"label": "Balanced", "catch_up_every": 60 * 60, "catch_up_below": 60, "ideas_below": 5,
                 "ideas_every": 12 * 3600, "ceiling": 65,
                 "blurb": "Extra reading rounds every hour, and film ideas twice a day when fewer than 5 are waiting. Stops at about two thirds of the plan."},
    "busy": {"label": "Busy", "catch_up_every": 30 * 60, "catch_up_below": 75, "ideas_below": 7,
             "ideas_every": 6 * 3600, "ceiling": 80,
             "blurb": "Learns the most: extra rounds every 30 minutes and ideas every 6 hours. Can use most of the plan, so check Claude usage."},
}


def settings(raw):
    raw = raw if isinstance(raw, dict) else {}
    level = raw.get("level") if raw.get("level") in LEVELS else DEFAULT
    return {"level": level, "ideas": raw.get("ideas", True) is not False}


def rules(cfg):
    return LEVELS[settings(cfg)["level"]]


def catch_up_ok(cfg, last_try, now, used_percent, backlog):
    """May an extra reading round start now?"""
    r = rules(cfg)
    return bool(backlog) and now - last_try >= r["catch_up_every"] and used_percent < r["catch_up_below"]


def ideas_due(cfg, waiting, last_run, now, used_percent):
    """May the Idea scout write new film ideas now? last_run is 'YYYY-MM-DD HH:MM' or ''."""
    cfg = settings(cfg)
    r = LEVELS[cfg["level"]]
    if not cfg["ideas"] or waiting >= r["ideas_below"] or used_percent >= r["ceiling"]:
        return False
    try:
        since = now - time.mktime(time.strptime(str(last_run), "%Y-%m-%d %H:%M"))
    except ValueError:
        return True
    return since >= r["ideas_every"]


def schedule(cfg):
    """What runs by itself, for the page."""
    cfg = settings(cfg)
    r = LEVELS[cfg["level"]]
    return [
        {"home": "Observatory", "what": "Studies videos and checks what it reads", "when": "Every day, plus an extra round about every "
         f"{_span(r['catch_up_every'])} while there is more to read"},
        {"home": "Score tower", "what": "Guesses how videos will do and grades itself", "when": "Every day, with the study"},
        {"home": "Clip workshop", "what": "Cuts new recordings into clips", "when": "As soon as a recording appears"},
        {"home": "Board hall", "what": "Writes the Sunday report", "when": "Every Sunday"},
        {"home": "Film studio", "what": "Writes new film ideas", "when": (f"About every {_span(r['ideas_every'])} when fewer than {r['ideas_below']} are waiting"
                                                                          if cfg["ideas"] else "Off. Press Run in Missions")},
        {"home": "Pitch office", "what": "Drafts a pitch or follow-up for a creator", "when": "When you press Write pitch. It reminds you of follow-ups by itself"},
        {"home": "Brain tower", "what": "Notices things, thinks, writes the journal", "when": "Looks every hour, thinks once a day"},
        {"home": "Prospector's lodge", "what": "Searches for small creators who could use clips", "when": "Once a day between 8 am and 10 pm, and when you press Look now. No Claude use"},
        {"home": "Story press", "what": "Drafts one chapter of the Roblox story kit", "when": "Once a day from 9 am until all 8 are written, while the plan has room"},
        {"home": "Watchtower", "what": "Checks the downloader, vault, data files and the hourly loop", "when": "Every hour. Tells you once a day about a problem"},
        {"home": "Concierge desk", "what": "Writes what happened while you were away", "when": "Whenever you open the Crew page"},
        {"home": "Roblox arcade", "what": "Game ideas and code", "when": "Not built yet"},
    ]


def _span(seconds):
    hours = seconds / 3600
    return f"{round(seconds / 60)} minutes" if hours < 1 else f"{hours:g} hour{'s' if hours != 1 else ''}"
