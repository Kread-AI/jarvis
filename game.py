"""The owner's Roblox game: player numbers by day, the changes made to it, and what happened around each change.

Roblox's public pages give totals once a game is public. Until then, or for the better numbers in Creator Hub, the
owner types them in. Only the game's place number is ever sent anywhere, and only to Roblox.
"""
import json
import os
import re
import urllib.error
import urllib.request
from datetime import date, timedelta
from statistics import mean

WINDOW = 7      # days looked at on each side of a change
ENOUGH = 2      # days with a number needed on each side
BIG = 0.10      # a smaller move than this is "about the same"
METRICS = {"visits": "Visits a day", "minutes": "Minutes per visit", "returned": "Came back next day (%)",
           "playing": "Playing at once"}


def empty():
    return {"place": "", "universe": "", "name": "", "status": "", "days": {}, "changes": []}


def set_place(state, text):
    """Accepts a game link or the place number."""
    text = str(text).strip()
    found = re.search(r"roblox\.com/(?:games|places)/(\d{5,20})", text) or re.fullmatch(r"(\d{5,20})", text)
    if text and not found:
        raise ValueError("Paste your game's link from roblox.com, or its place ID.")
    place = found[1] if found else ""
    if place != state["place"]:
        state.update(empty(), place=place)


def _get(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Jarvis"})
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.loads(response.read(1_000_000))


def look(place, universe="", get=_get):
    """What Roblox shows anyone: (universe number, numbers or None when the game is not public)."""
    try:
        universe = universe or str(int(get(f"https://apis.roblox.com/universes/v1/places/{place}/universe")["universeId"]))
        row = get(f"https://games.roblox.com/v1/games?universeIds={universe}")["data"][0]
        if row.get("isContentRestricted") or not row.get("rootPlaceId"):
            return universe, None
        return universe, {"name": str(row.get("name", ""))[:80], "visits_total": int(row.get("visits", 0)),
                          "playing": int(row.get("playing", 0)), "favorites": int(row.get("favoritedCount", 0))}
    except (OSError, ValueError, KeyError, IndexError, TypeError):
        raise ValueError("Roblox did not answer. Try again later.") from None


def record(state, universe, info, today):
    state["universe"] = universe
    if info is None:
        state["status"] = "private"
        return
    state.update(status="public", name=info["name"])
    state["days"].setdefault(today.isoformat(), {}).update(
        {key: info[key] for key in ("visits_total", "playing", "favorites")})


def _day(text, today):
    try:
        day = date.fromisoformat(str(text) or today.isoformat())
    except ValueError:
        raise ValueError("Enter the date as year-month-day.") from None
    if day > today:
        raise ValueError("That date has not happened yet.")
    return day


def add_numbers(state, row, today):
    day = _day(row.get("day", ""), today).isoformat()
    found = {}
    for key, most in (("visits", 10**9), ("minutes", 24 * 60), ("returned", 100)):
        raw = str(row.get(key, "")).strip().replace(",", "").rstrip("%")
        if not raw:
            continue
        try:
            value = float(raw)
        except ValueError:
            raise ValueError("Numbers only, please.") from None
        if not 0 <= value <= most:
            raise ValueError(f"{METRICS[key]} is out of range.")
        found[key] = int(value) if value == int(value) else round(value, 1)
    if not found:
        raise ValueError("Enter at least one number.")
    state["days"].setdefault(day, {}).update(found)


def add_change(state, text, day, today):
    text = " ".join(str(text).split())[:200]
    if not text:
        raise ValueError("Say what you changed.")
    state["changes"] = sorted([{"id": os.urandom(4).hex(), "day": _day(day, today).isoformat(), "text": text},
                               *state["changes"]], key=lambda c: c["day"], reverse=True)[:100]


def remove_change(state, change_id):
    state["changes"] = [c for c in state["changes"] if c["id"] != change_id]


def series(state):
    """Numbers by day. Where only Roblox's running total is known, a day's visits are what it grew by."""
    out = {day: dict(row) for day, row in sorted(state["days"].items())}
    before = None
    for day, row in out.items():
        total = row.get("visits_total")
        if total is None:
            continue
        if before and "visits" not in row:
            gap = (date.fromisoformat(day) - date.fromisoformat(before[0])).days
            if 0 < gap <= WINDOW:
                row["visits"] = round(max(0, total - before[1]) / gap, 1)
        before = (day, total)
    return out


def compare(state, change, today):
    """The week before a change against the week after it. The day of the change is left out."""
    days, at = series(state), date.fromisoformat(change["day"])
    sides = [[days.get((at + timedelta(days=step * sign)).isoformat(), {}) for step in range(1, WINDOW + 1)]
             for sign in (-1, 1)]
    rows = []
    for key, label in METRICS.items():
        before, after = ([d[key] for d in side if key in d] for side in sides)
        if len(before) < ENOUGH or len(after) < ENOUGH:
            continue
        old, new = mean(before), mean(after)
        move = (new - old) / old if old else (1.0 if new else 0.0)
        word = "up" if move > BIG else "down" if move < -BIG else "same"
        rows.append({"label": label, "before": round(old, 1), "after": round(new, 1), "move": word})
    moves = {row["move"] for row in rows}
    if not rows:
        verdict = "Too early" if (today - at).days <= WINDOW else "Not enough numbers"
    elif "up" in moves and "down" in moves:
        verdict = "Mixed"
    elif "up" in moves:
        verdict = "Looks better"
    elif "down" in moves:
        verdict = "Looks worse"
    else:
        verdict = "No clear change"
    return {**change, "verdict": verdict, "so_far": (today - at).days <= WINDOW and bool(rows), "rows": rows}


def view(state, today):
    days = series(state)
    recent = [{"day": day, **days[day]} for day in sorted(days, reverse=True)[:14]]
    return {"place": state["place"], "name": state["name"], "status": state["status"], "metrics": METRICS,
            "days": recent, "changes": [compare(state, c, today) for c in state["changes"][:12]]}


def lines(state, today):
    """For the board meeting: this week's changes and numbers."""
    since = (today - timedelta(days=14)).isoformat()
    out = []
    for change in state["changes"]:
        if change["day"] >= since:
            found = compare(state, change, today)
            moved = ", ".join(f"{r['label']} {r['before']} to {r['after']}" for r in found["rows"])
            out.append(f"Changed '{change['text']}' on {change['day']}: {found['verdict']}"
                       + (f" ({moved})" if moved else "") + (", still early" if found["so_far"] else ""))
    week = [row for day, row in series(state).items() if day > (today - timedelta(days=7)).isoformat()]
    for key, label in METRICS.items():
        values = [row[key] for row in week if key in row]
        if values:
            out.append(f"{label}, average this week: {round(mean(values), 1)}")
    return out
