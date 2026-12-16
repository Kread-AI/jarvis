"""The cover studio: three cover ideas for a story short, and a monthly credit cap for the image model.

The prompts are written from a fixed recipe (no AI call). The images are made in OpenArt, which charges credits, so this
page keeps a log and a cap so a generous afternoon cannot empty the balance. Pure functions.
"""
import re
from datetime import date

CAP_DEFAULT = 100        # credits a month
COSTS = {"gpt-image-2-5-flare": 10, "gpt-image-2-6-flare": 32}
STYLES = (
    ("night street", "a cartoon blocky Roblox-style street at night, one glowing streetlight, a lone blocky character looking back over their shoulder, cinematic lighting"),
    ("close up", "a close-up of a worried blocky Roblox character's face lit by a single warm window, dark town behind them, shallow depth of field"),
    ("big reveal", "a wide shot of a blocky Roblox town where every window is dark except one that glows red, tiny blocky character in the foreground, dramatic sky"),
)


def title_ok(title):
    title = " ".join(str(title or "").split())
    if len(title) < 3:
        raise ValueError("Write the story's title first.")
    return title[:60]


def prompts(title):
    title = title_ok(title)
    big = re.sub(r"[^\w' ?!.,-]", "", title).upper()
    return [{"style": name, "prompt": f"Vertical 9:16 thumbnail for a Roblox story short. {scene}. "
                                      f"Bold readable title text at the top that says exactly: {big}"}
            for name, scene in STYLES]


def settings(raw):
    raw = raw if isinstance(raw, dict) else {}
    cap = raw.get("cap")
    return {"cap": cap if isinstance(cap, int) and 0 <= cap <= 100000 else CAP_DEFAULT,
            "log": [e for e in raw.get("log", []) if isinstance(e, dict) and isinstance(e.get("credits"), int)][-200:]}


def spent(state, today):
    month = today.strftime("%Y-%m")
    return sum(e["credits"] for e in state["log"] if str(e.get("date", ""))[:7] == month)


def add_spend(state, credits, note, today):
    if not isinstance(credits, int) or not 0 < credits <= 5000:
        raise ValueError("Credits should be a whole number, such as 10.")
    state = {**state, "log": [*state["log"], {"date": today.isoformat(), "credits": credits, "note": " ".join(str(note).split())[:80]}][-200:]}
    return state


def view(state, today, files):
    used = spent(state, today)
    return {"cap": state["cap"], "used": used, "left": max(0, state["cap"] - used), "costs": COSTS,
            "log": list(reversed(state["log"]))[:8], "files": files}
