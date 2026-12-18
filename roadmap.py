"""Jarvis's roadmap: four main tracks, the steps in each, and a weekly check-in on how they are going.

The steps are what the owner and Jarvis agreed to build, including the ideas saved from earlier rounds. Their status is
kept in data/roadmap.json; the wording lives here so a new step can be added in one place. Pure functions.
"""
from datetime import date, timedelta

STATUSES = ("todo", "doing", "done", "parked")
CHECK_DAYS = 7

TRACKS = [
    {"id": "brain", "name": "Jarvis's own brain", "goal": "Jarvis notices, learns and acts on its own, and only asks when it must.",
     "steps": [
         ("loop", "The brain loop: notices things every hour, thinks once a day, keeps a journal", "doing"),
         ("gaps", "It finds what it does not know about you and asks one question at a time", "doing"),
         ("harvest", "It spots repeated jobs and drafts a skill for you to approve", "todo"),
         ("score", "It checks which of its own suggestions you used, and learns from that", "todo"),
         ("autonomy", "Raise its freedom step by step: watch, assist, then run", "todo"),
     ]},
    {"id": "money", "name": "Make the $10,000", "goal": "Earn $10,000 with Jarvis by the end of 2027. Only money you log counts.",
     "steps": [
         ("road", "The Road to $10K page with researched ideas", "done"),
         ("pitch", "Pitch desk: a pitch writer and a client list that tracks replies and follow-ups", "done"),
         ("friday", "Friday money review: one summary of the week against the $10K line", "done"),
         ("kit", "Roblox story-short kit: package the method into a sellable PDF", "todo"),
         ("first", "Land the first paying client and log it in Revenue", "todo"),
     ]},
    {"id": "sell", "name": "Sell services with Jarvis", "goal": "People can find Jarvis, hire you for clips or a setup, and pay you. You deliver with a checklist.",
     "steps": [
         ("share", "Share the open edition so people can find and try Jarvis", "done"),
         ("offers", "A Services page with two offers: clips first, then a personal Jarvis setup", "done"),
         ("terms", "Plain terms and a delivery checklist for each offer", "done"),
         ("donate", "A Donate tab that opens the link you choose", "done"),
         ("pitch5", "Send the first 5 pitches from the Pitch desk and log the replies", "todo"),
         ("friend", "Do one free setup for a friend, time it and get a written review", "todo"),
         ("paylink", "A way to get paid (an invoice or payment link), with each payment logged in Revenue", "todo"),
     ]},
    {"id": "town", "name": "The town runs itself", "goal": "The agents and skills do the routine work. You only approve.",
     "steps": [
         ("levels", "Town levels (Gentle, Balanced, Busy) and a plan ceiling", "done"),
         ("ideas", "The Idea scout writes film ideas on its own", "done"),
         ("homes", "New buildings: the Pitch office and the Brain tower, with their own agents", "done"),
         ("crew", "Four more agents with skills: Prospector, Kit writer, Sentry, Concierge", "done"),
        ("scripts", "Approved ideas get a script and shot list without a button press", "todo"),
         ("arcade", "Build the Roblox arcade game and let its agents play and improve it", "todo"),
         ("skills", "A growing skill library that the agents pick from", "todo"),
     ]},
    {"id": "simple", "name": "Simple and beautiful", "goal": "Fewer buttons, clear words, a design that is a pleasure to use.",
     "steps": [
         ("groups", "Tabs grouped into Money, Videos, Agent town and You", "done"),
         ("wizard", "First-run wizard and a simple mode that hides the advanced pages", "todo"),
         ("design", "A design pass: motion, empty states and one consistent look", "todo"),
         ("make-yours", "'Make it yours' page for colors, names and what shows on Home", "todo"),
         ("others", "Parked for later: an edition for other people, with an extension gallery", "parked"),
     ]},
]


LABELS = {
    "loop": "Brain loop", "gaps": "Ask gaps", "harvest": "Skill harvest", "score": "Self-score", "autonomy": "Autonomy",
    "share": "Share it", "offers": "Services page", "terms": "Terms", "donate": "Donate tab", "pitch5": "First 5 pitches",
    "friend": "Friend setup", "paylink": "Get paid",
    "road": "Road page", "pitch": "Pitch desk", "friday": "Friday review", "kit": "Story kit", "first": "First client",
    "levels": "Town levels", "ideas": "Idea scout", "homes": "New buildings", "scripts": "Auto scripts", "arcade": "Arcade", "skills": "Skill library",
    "groups": "Grouped tabs", "wizard": "Wizard", "design": "Design pass", "make-yours": "Make it yours", "others": "Other users",
}


def empty():
    return {"steps": {}, "checkins": {}}


def _steps(track):
    return [{"id": f"{track['id']}.{sid}", "text": text, "default": status} for sid, text, status in track["steps"]]


def all_ids():
    return {s["id"] for t in TRACKS for s in _steps(t)}


def view(state, today):
    state = {**empty(), **(state if isinstance(state, dict) else {})}
    tracks = []
    for t in TRACKS:
        steps = []
        for s in _steps(t):
            saved = state["steps"].get(s["id"], {})
            steps.append({"id": s["id"], "label": LABELS.get(s["id"].split(".", 1)[1], s["text"][:14]), "text": s["text"], "status": saved.get("status", s["default"]),
                          "at": saved.get("at", "")})
        done = sum(s["status"] == "done" for s in steps)
        live = [s for s in steps if s["status"] != "parked"]
        nxt = next((s for s in steps if s["status"] == "doing"), None) or next((s for s in steps if s["status"] == "todo"), None)
        check = state["checkins"].get(t["id"], {})
        last = check.get("date", "")
        due = not last or (today - date.fromisoformat(last)).days >= CHECK_DAYS
        tracks.append({"id": t["id"], "name": t["name"], "goal": t["goal"], "steps": steps,
                       "percent": round(100 * done / len(live)) if live else 0, "next": nxt["text"] if nxt else "",
                       "checked": last, "note": check.get("note", ""), "due": due})
    every = [s for t in tracks for s in t["steps"] if s["status"] != "parked"]
    overall = round(100 * sum(s["status"] == "done" for s in every) / len(every)) if every else 0
    return {"tracks": tracks, "overall": overall, "due": [t["name"] for t in tracks if t["due"]]}


def mark(state, step_id, status, today):
    if step_id not in all_ids():
        raise ValueError("That step is not on the roadmap.")
    if status not in STATUSES:
        raise ValueError("Choose todo, doing, done or parked.")
    state = {**empty(), **state}
    state["steps"][step_id] = {"status": status, "at": today.isoformat()}
    return state


def checkin(state, track_id, note, today):
    if track_id not in {t["id"] for t in TRACKS}:
        raise ValueError("That track is not on the roadmap.")
    state = {**empty(), **state}
    state["checkins"][track_id] = {"date": today.isoformat(), "note": " ".join(str(note).split())[:300]}
    return state


def weekly_text(view_):
    """One line for Needs you when check-ins are due, or ''."""
    if not view_["due"]:
        return ""
    return "Roadmap check-in: " + ", ".join(view_["due"]) + ". Open the Roadmap page and say how each is going."
