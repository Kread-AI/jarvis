"""The agent town: one library every agent reads before it works, and the buildings the agents live in.

Research, hit studies and bets already keep what they learn in their own files; the town only gathers them.
What is new here is kept in town.json: lessons the owner teaches everyone, the changes the owner asked for on
earlier work, and when each building last read the library. Pure functions over plain data.
"""
import learning
import memory

KEEP = 60                # notes held
READ = 8                 # newest notes of each sort an agent is given

# id, name, what happens there. The order is the order they stand round the library.
HOMES = (
    ("research", "Observatory", "Studies popular videos and checks what it reads before believing it."),
    ("studio", "Film studio", "The short film team: ideas, scripts and shot lists."),
    ("clips", "Clip workshop", "Cuts your gameplay recordings into short videos."),
    ("pitch", "Pitch office", "Drafts pitches for creators you could clip for and tracks who replied. You send every message."),
    ("scores", "Score tower", "Guesses how a video will do, grades itself, and studies your hits."),
    ("hall", "Board hall", "Writes the Sunday report."),
    ("brain", "Brain tower", "Notices things every hour, thinks once a day and keeps the journal."),
    ("scout", "Prospector's lodge", "Looks for small creators with long videos and few Shorts. You decide who goes on the Pitch desk."),
    ("press", "Story press", "Drafts the Roblox story-short kit, one chapter a day, for you to read and edit."),
    ("watch", "Watchtower", "Checks every hour that the tools the town depends on still work."),
    ("desk", "Concierge desk", "Tells you what happened while you were away and what is waiting for you."),
    ("arcade", "Roblox arcade", "Game ideas, code and playtests. Not built yet."),
)


def empty():
    return {"notes": [], "visits": {}, "next": 1}


def teach(state, text, today, kind="lesson", lane="all"):
    """Put a note in the library. The same words twice only move to the top."""
    text = learning._clean(text, 200)
    if len(text) < 4:
        raise ValueError("Write the lesson first.")
    if memory.SENSITIVE.search(text):
        raise ValueError("That looks like a password or a private number, so I did not save it.")
    rest = [n for n in state["notes"] if n["text"].lower() != text.lower()]
    note = {"id": f"n{state['next']}", "text": text, "kind": kind, "lane": lane, "date": today}
    state["next"] += 1
    state["notes"] = [note, *rest][:KEEP]
    return note


def forget(state, note_id):
    rest = [n for n in state["notes"] if n["id"] != note_id]
    if len(rest) == len(state["notes"]):
        raise ValueError("That note is not in the library any more.")
    state["notes"] = rest


def lessons(state, lane, kind="lesson"):
    return [n["text"] for n in state["notes"] if n["kind"] == kind and n["lane"] in (lane, "all")][:READ]


def brief(state, lane):
    """The part of a prompt that carries the owner's own words. Empty when there are none."""
    parts = []
    told, changed = lessons(state, lane), lessons(state, lane, "change")
    if told:
        parts.append("The owner told every agent this. Follow it:\n" + "\n".join(f"- {t}" for t in told))
    if changed:
        parts.append("Changes the owner asked for on earlier work. Learn their taste from these; they were about "
                     "other pieces, so do not copy the details:\n" + "\n".join(f"- {t}" for t in changed))
    return "".join("\n\n" + part for part in parts)


def visit(state, home, took, now):
    """An agent from this building has just read the library."""
    before = state["visits"].get(home, {})
    state["visits"][home] = {"at": now, "took": took, "times": before.get("times", 0) + 1}


# Which spend labels (jobs that asked Claude) belong to which building.
SPEND_HOME = {"Clips": "clips", "Guessing video views": "scores", "Research and learning": "research", "Weekly report": "hall",
              "Missions": "studio", "Pitches": "pitch", "Brain": "brain", "Sample clips": "pitch", "Story kit": "press"}


def usage(rows):
    """{home: percent of the last week's Claude use}, from spend.view rows."""
    out = {}
    for row in rows:
        home = SPEND_HOME.get(row["job"])
        if home:
            out[home] = out.get(home, 0) + row["percent"]
    return out


def badges(f):
    """One small sign over a building when it needs something: ask (needs you), stuck, or done (finished today).

    f: plain facts from jarvis.py. A building with nothing to say gets no entry."""
    out = {}

    def put(home, kind, text, page):
        out.setdefault(home, {"kind": kind, "text": text, "page": page})

    if f.get("clip_failed"):
        put("clips", "stuck", f"{f['clip_failed']} recording{'s' if f['clip_failed'] != 1 else ''} failed. Open Clips to retry.", "clips")
    if f.get("clips_waiting"):
        put("clips", "ask", f"{f['clips_waiting']} clip{'s' if f['clips_waiting'] != 1 else ''} waiting for your check-off.", "clips")
    if f.get("ideas_waiting"):
        put("studio", "ask", f"{f['ideas_waiting']} film idea{'s' if f['ideas_waiting'] != 1 else ''} to approve or drop.", "missions")
    if f.get("pitch_replied"):
        put("pitch", "ask", f"{f['pitch_replied']} reply waiting. Make the sample clips.", "pitch")
    if f.get("pitch_due"):
        put("pitch", "ask", f"{f['pitch_due']} follow-up due today.", "pitch")
    if f.get("sample_failed"):
        put("pitch", "stuck", "A sample job failed. Open the Pitch desk.", "pitch")
    if f.get("watch_problems"):
        put("watch", "stuck", f"{f['watch_problems']} thing{'s' if f['watch_problems'] != 1 else ''} to look at.", "crew")
    if f.get("prospects"):
        put("scout", "ask", f"{f['prospects']} creator{'s' if f['prospects'] != 1 else ''} waiting for a look.", "crew")
    if f.get("kit_unread"):
        put("press", "ask", f"{f['kit_unread']} kit chapter{'s' if f['kit_unread'] != 1 else ''} to read.", "crew")
    if f.get("away"):
        put("desk", "ask", f"{f['away']} thing{'s' if f['away'] != 1 else ''} happened while you were away.", "crew")
    if f.get("report_unheard"):
        put("hall", "ask", "This week's report has not been read.", "board")
    if f.get("question"):
        put("brain", "ask", "The brain has a question for you.", "needs")
    if f.get("thought_today"):
        put("brain", "done", "Wrote today's thought.", "brain")
    if f.get("studied_today"):
        put("research", "done", "Studied today.", "research")
    return out


def homes(state, gave, status, signs=None, power=None):
    """The buildings as the page shows them.

    gave: {home: (how many things it has added, [a few of them])}. status: {home: (state, [residents], news)},
    where state is working, ready, paused or coming. signs: badges(). power: usage()."""
    signs, power = signs or {}, power or {}
    out = []
    for home, name, does in HOMES:
        mood, residents, news = status.get(home, ("coming", [], ""))
        count, samples = gave.get(home, (0, []))
        out.append({"id": home, "name": name, "does": does, "state": mood, "residents": residents, "news": news,
                    "gave": count, "samples": samples[:3], "visit": state["visits"].get(home),
                    "sign": signs.get(home), "power": power.get(home, 0)})
    return out
