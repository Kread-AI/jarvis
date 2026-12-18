"""The Pitch desk: a short list of creators you might clip for, where each one is in the process, and a pitch writer.

Nothing here sends anything. A pitch is a draft you copy and send yourself. Money only counts when you log it in Funds.
Pure functions; jarvis.py keeps the file (data/pitch.json) and makes the one small AI call.
"""
from datetime import date, timedelta

STAGES = ("found", "pitched", "replied", "trial", "client", "passed")
LABELS = {"found": "Found", "pitched": "Pitched", "replied": "Replied", "trial": "Trial", "client": "Client", "passed": "Passed"}
FOLLOW_DAYS = 4          # days after a pitch before a nudge is due
MAX_FOLLOWS = 2          # after two nudges, let it go
MAX_LEADS = 60
SAMPLES = 3

DEFAULT_OFFER = ("I turn long videos into short vertical clips for TikTok, Shorts and Reels. "
                 "I make 3 free sample clips from your own content first. If you like them, we talk about a monthly plan.")

PITCH_SYSTEM = (
    "You write a short first message from a small clipping service to a creator. 70 to 110 words. Plain, warm, specific. "
    "Mention one real detail from the notes about their content so it is clearly not a mass message. "
    "Offer 3 free sample clips from their own videos, no strings. Do not promise views, followers or money. "
    "Do not say 'guaranteed', 'viral' or 'passive income'. Do not use hype, emoji or exclamation marks. "
    "Do not invent facts about the creator that are not in the notes. End with one easy question. "
    "Reply with the message only, no title and no notes."
)
FOLLOW_SYSTEM = (
    "You write a very short follow-up (30 to 50 words) to a message a creator has not answered. Friendly, no pressure, "
    "no guilt, no hype, no promises about results. Offer to send one sample clip so they can judge it. "
    "Reply with the message only."
)
DAILY_GOAL = 10                    # a plain target: about 100 pitches earn the first client
BANNED = ("guarantee", "guaranteed", "viral", "passive income", "get rich", "make money", "100%", "!!")


def empty():
    return {"leads": [], "offer": DEFAULT_OFFER, "price": "", "plans": ["", ""], "seq": 0, "daily": DAILY_GOAL}


def settings(raw):
    raw = raw if isinstance(raw, dict) else {}
    out = {**empty(), **raw}
    out["leads"] = [lead for lead in out["leads"] if isinstance(lead, dict) and lead.get("stage") in STAGES]
    out["offer"] = " ".join(str(out.get("offer") or DEFAULT_OFFER).split())[:600]
    out["price"] = " ".join(str(out.get("price") or "").split())[:80]
    plans = out.get("plans") if isinstance(out.get("plans"), list) else []
    out["plans"] = [" ".join(str(p or "").split())[:140] for p in (plans + ["", ""])[:2]]
    out["daily"] = out["daily"] if isinstance(out.get("daily"), int) and not isinstance(out["daily"], bool) and 1 <= out["daily"] <= 50 else DAILY_GOAL
    return out


def _clip(text, n):
    return " ".join(str(text or "").split())[:n]


def add(state, name, where, link, note, today):
    name = _clip(name, 80)
    if not name:
        raise ValueError("Give the creator a name.")
    if len(state["leads"]) >= MAX_LEADS:
        raise ValueError(f"That is {MAX_LEADS} creators. Pass on a few before adding more.")
    if any(l["name"].lower() == name.lower() for l in state["leads"]):
        raise ValueError(f"{name} is already on the list.")
    link = _clip(link, 200)
    if link and not link.lower().startswith(("http://", "https://")):
        raise ValueError("The link should start with http:// or https://")
    state = {**state, "seq": state["seq"] + 1}
    lead = {"id": f"c{state['seq']}", "name": name, "where": _clip(where, 40), "link": link, "note": _clip(note, 400),
            "stage": "found", "added": today.isoformat(), "pitched": "", "follow_up": "", "follows": 0,
            "samples": 0, "draft": "", "sample": {}, "log": []}
    state["leads"] = state["leads"] + [lead]
    return state


def _find(state, lead_id):
    for lead in state["leads"]:
        if lead["id"] == lead_id:
            return lead
    raise ValueError("That creator is not on the list.")


def _log(lead, text, today):
    lead["log"] = ([{"date": today.isoformat(), "text": text}] + lead.get("log", []))[:12]


def move(state, lead_id, stage, today):
    if stage not in STAGES:
        raise ValueError("Unknown stage.")
    state = {**state, "leads": [dict(l) for l in state["leads"]]}
    lead = _find(state, lead_id)
    if lead["stage"] == stage:
        return state
    lead["stage"] = stage
    if stage == "pitched":
        lead["pitched"] = today.isoformat()
        lead["follow_up"] = (today + timedelta(days=FOLLOW_DAYS)).isoformat()
    else:
        lead["follow_up"] = ""
    _log(lead, f"Moved to {LABELS[stage]}.", today)
    return state


def nudged(state, lead_id, today):
    """You sent a follow-up: push the next one out, or stop after MAX_FOLLOWS."""
    state = {**state, "leads": [dict(l) for l in state["leads"]]}
    lead = _find(state, lead_id)
    lead["follows"] = lead.get("follows", 0) + 1
    lead["follow_up"] = (today + timedelta(days=FOLLOW_DAYS)).isoformat() if lead["follows"] < MAX_FOLLOWS else ""
    _log(lead, f"Sent follow-up {lead['follows']}.", today)
    return state


def set_samples(state, lead_id, count, today):
    state = {**state, "leads": [dict(l) for l in state["leads"]]}
    lead = _find(state, lead_id)
    count = max(0, min(SAMPLES, int(count)))
    if count != lead.get("samples", 0):
        lead["samples"] = count
        _log(lead, f"{count} of {SAMPLES} sample clips made.", today)
    return state


def set_draft(state, lead_id, text):
    state = {**state, "leads": [dict(l) for l in state["leads"]]}
    _find(state, lead_id)["draft"] = str(text or "")[:1200]
    return state


def remove(state, lead_id):
    _find(state, lead_id)
    return {**state, "leads": [l for l in state["leads"] if l["id"] != lead_id]}


def set_offer(state, offer, price, plans=None):
    plans = [_clip(p, 140) for p in ((plans or state.get("plans") or []) + ["", ""])[:2]]
    return {**state, "offer": _clip(offer, 600) or DEFAULT_OFFER, "price": _clip(price, 80), "plans": plans}


def set_sample(state, lead_id, **fields):
    """Progress of the sample factory for one creator. When clips come out, the sample dots fill in by themselves."""
    state = {**state, "leads": [dict(l) for l in state["leads"]]}
    lead = _find(state, lead_id)
    sample = {**lead.get("sample", {}), **fields}
    lead["sample"] = sample
    if sample.get("status") == "done" and sample.get("files"):
        lead["samples"] = max(lead.get("samples", 0), min(SAMPLES, len(sample["files"])))
    return state


def due(state, today):
    """Creators to nudge today (pitched, no reply, follow-up date reached)."""
    return [l for l in state["leads"] if l["stage"] == "pitched" and l.get("follow_up")
            and l["follow_up"] <= today.isoformat()]


def stats(state):
    counts = {s: sum(l["stage"] == s for l in state["leads"]) for s in STAGES}
    sent = sum(counts[s] for s in ("pitched", "replied", "trial", "client")) + sum(
        1 for l in state["leads"] if l["stage"] == "passed" and l.get("pitched"))
    answered = counts["replied"] + counts["trial"] + counts["client"]
    return {"counts": counts, "sent": sent, "answered": answered,
            "reply_rate": round(100 * answered / sent) if sent else None, "clients": counts["client"]}


def next_move(state, today):
    """One plain sentence: the single most useful thing to do next."""
    leads = state["leads"]
    if not leads:
        return "Add your first creator. Pick someone with long videos and few Shorts."
    owed = due(state, today)
    if owed:
        return f"Nudge {owed[0]['name']}. It has been {FOLLOW_DAYS}+ days since the pitch."
    for stage, text in (("replied", "{n} replied. Make the 3 sample clips."), ("trial", "{n} is on a trial. Send the samples and ask for feedback.")):
        hit = next((l for l in leads if l["stage"] == stage), None)
        if hit:
            return text.format(n=hit["name"])
    found = next((l for l in leads if l["stage"] == "found"), None)
    if found:
        return f"Write the pitch for {found['name']} and send it yourself."
    if len(leads) < 10:
        return "Everyone is pitched. Add a few more creators; most pitches get no reply."
    return "Wait for replies. Nothing is due."


def prompt(lead, offer, price, follow=False):
    parts = [f"Creator: {lead['name']}", f"Where: {lead.get('where') or 'unknown'}", f"Notes about their content: {lead.get('note') or 'none given'}",
             f"My offer: {offer}"]
    if price:
        parts.append(f"Price after the free samples: {price}")
    if follow:
        parts.append(f"Earlier message (do not repeat it):\n{lead.get('draft', '')[:600]}")
    return "\n".join(parts)


def clean(text):
    """The pitch must be usable as written: no banned wording, a sensible length."""
    text = str(text or "").strip().strip('"').strip()
    if not text:
        raise ValueError("The writer sent nothing. Try again.")
    low = text.lower()
    for word in BANNED:
        if word in low:
            raise ValueError(f"The draft used a word that overpromises ({word.strip()}). Try again.")
    if len(text) > 900:
        text = text[:900].rsplit(" ", 1)[0] + "…"
    return text


def set_goal(state, goal):
    try:
        goal = int(goal)
    except (TypeError, ValueError):
        raise ValueError("Use a whole number from 1 to 50.")
    if not 1 <= goal <= 50:
        raise ValueError("Use a whole number from 1 to 50.")
    return {**settings(state), "daily": goal}


def quota(state, today):
    """Pitches the owner marked as sent today against the daily target."""
    state = settings(state)
    sent = sum(1 for l in state["leads"] if l.get("pitched") == today.isoformat())
    goal = state["daily"]
    ready = sum(1 for l in state["leads"] if l["stage"] == "found" and l.get("draft"))
    return {"goal": goal, "sent": sent, "left": max(0, goal - sent), "ready": ready,
            "text": f"Today: {sent} of {goal} pitches sent." if sent < goal else f"Today: {sent} of {goal} sent. Target reached."}


def view(state, today):
    state = settings(state)
    order = {s: i for i, s in enumerate(("replied", "trial", "pitched", "found", "client", "passed"))}
    leads = sorted(state["leads"], key=lambda l: (order[l["stage"]], l["added"]))
    owed = {l["id"] for l in due(state, today)}
    return {"leads": [{**l, "due": l["id"] in owed} for l in leads], "stages": [{"id": s, "label": LABELS[s]} for s in STAGES],
            "stats": stats(state), "offer": state["offer"], "price": state["price"], "plans": state["plans"], "samples": SAMPLES,
            "quota": quota(state, today), "next": next_move(state, today), "due": [l["name"] for l in due(state, today)]}
