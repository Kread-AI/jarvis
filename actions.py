"""What Jarvis may do, and how careful it is about each thing. Pure: no network, no files, no devices.

Three levels, by what a mistake would cost:
  now    harmless and easy to undo (volume, play, opening an app, locking, searching the web). Done at
         once, and only from the owner's own words, so nothing in an email or web page can set it off.
  ask    reaches other people or interrupts work (email, calendar, sleep and shutdown). Jarvis prepares a
         card and nothing happens until the owner taps it.
  never  money, passwords and codes, deleting files, running commands. There is no code for these.
"""
import json
import re
import uuid
from datetime import date, datetime, timedelta

KEEP = 30           # cards remembered
WAIT_DAYS = 7       # a card nobody answers goes stale
MAX_PROPOSED = 3    # cards from one reply
EMAILS_PER_DAY = 25

ADDRESS = re.compile(r"[\w.+'-]+@[\w-]+(?:\.[\w-]+)+")
PROPOSAL = re.compile(r"<action>\s*(.*?)\s*</action>", re.S)
UNFINISHED = re.compile(r"<action>(?:(?!</action>).)*$", re.S)

# A reply may only prepare a card when the owner was asking for something to be done.
ASKED = re.compile(r"\b(?:send|e-?mail|mail|reply|respond|forward|write back|add|schedule|book|put|create|"
                   r"set up|move|reschedule|push|change|cancel|delete|remove|calendar|remind)\b", re.I)

_LEAD = r"^\W*(?:(?:hey|okay|ok|jarvis|jarvis|please|now|can you|could you|would you)\W+)*"
_TAIL = r"(?:\W+(?:please|now|for me|sir|jarvis))*\W*$"
_PC = r"(?:(?:my|the|this) )?(?:pc|computer|laptop|screen|machine)"
COMMANDS = (
    ("volume_up", r"(?:turn (?:the )?(?:volume |sound |it )?up|(?:turn up|raise) (?:the )?(?:volume|sound)|volume up|louder)"),
    ("volume_down", r"(?:turn (?:the )?(?:volume |sound |it )?down|(?:turn down|lower) (?:the )?(?:volume|sound)|volume down|quieter)"),
    ("mute", r"(?:un-?mute|mute)(?: (?:the )?(?:volume|sound|pc|computer|music))?"),
    ("play_pause", r"(?:pause|resume|play)(?: (?:the |my )?(?:music|song|video|spotify|it))?"),
    ("next", r"(?:(?:play )?(?:the )?next (?:song|track)|skip (?:this |the )?(?:song|track))"),
    ("previous", r"(?:(?:play )?(?:the )?(?:previous|last) (?:song|track)|go back a (?:song|track))"),
    ("lock", r"lock " + _PC),
    ("cancel_shutdown", r"(?:cancel|stop|abort) (?:the )?(?:shut ?down|restart|reboot)"),
    ("shutdown", r"(?:shut ?down|power off|turn off)(?: " + _PC + r")?"),
    ("restart", r"(?:restart|reboot)(?: " + _PC + r")?"),
    ("sleep", r"(?:sleep " + _PC + r"|put " + _PC + r" to sleep)"),
)
OPEN = re.compile(_LEAD + r"(?:open|launch|start|pull up)(?: up)? (?:(?:my|the) )?([\w .+&'-]{2,40}?)(?: app)?" + _TAIL, re.I)
# Shutting down always waits for a tap, and "shut down" alone must mean the PC.
ASK_FIRST = {"shutdown", "restart", "sleep"}

# Asking for something from outside: an explicit search, or news and prices that are not about the owner.
SEARCH = re.compile(r"\b(?:search(?: (?:the web|online|up))?(?! (?:my|in my))|look (?:it |this |that )?up|google (?!drive|calendar|docs?\b)|"
                    r"browse|on the (?:web|internet)|online)\b", re.I)
CURRENT = re.compile(r"\b(?:latest|news|who won|score of|release date|price of|how much (?:is|are|does) an?)\b", re.I)
MINE = re.compile(r"\b(?:my|me|i|i'm|i've|our)\b", re.I)


def device_command(message):
    """("volume_up", ""), ("open", "spotify") and so on, only when the whole message is that command."""
    text = " ".join(str(message).split())
    if not text or len(text) > 80:
        return None
    for name, pattern in COMMANDS:
        if re.match(_LEAD + pattern + _TAIL, text, re.I):
            return name, ""
    found = OPEN.match(text)
    return ("open", found[1].strip()) if found else None


def wants_web(message):
    text = str(message)
    return bool(SEARCH.search(text) or (CURRENT.search(text) and not MINE.search(text)))


def take(reply):
    """(the reply without its action blocks, what the blocks asked for)."""
    proposals = []
    for block in PROPOSAL.findall(reply):
        try:
            found = json.loads(block[block.index("{"):block.rindex("}") + 1])
            if isinstance(found, dict):
                proposals.append(found)
        except ValueError:
            continue
    return UNFINISHED.sub("", PROPOSAL.sub("", reply)).strip(), proposals[:MAX_PROPOSED]


def _line(value, limit):
    return " ".join(str(value or "").split())[:limit]


def _date(value):
    try:
        return date.fromisoformat(str(value).strip()).isoformat()
    except ValueError:
        raise ValueError("The date was not clear. Say which day.") from None


def _clock(value):
    value = str(value or "").strip()
    if not value:
        return ""
    found = re.fullmatch(r"(\d{1,2}):(\d\d)", value)
    if not found or int(found[1]) > 23 or int(found[2]) > 59:
        raise ValueError("The time was not clear. Say what time.")
    return f"{int(found[1]):02d}:{found[2]}"


def _later(start, minutes=60):
    moment = datetime.strptime(start, "%H:%M") + timedelta(minutes=minutes)
    return "23:59" if moment.day != 1 else moment.strftime("%H:%M")


def email(fields, accounts):
    """An email exactly as it will be sent, or a plain reason it cannot be."""
    to = fields.get("to")
    to = ", ".join(map(str, to)) if isinstance(to, list) else str(to or "")
    people = [p.strip() for p in re.split(r"[,;]", to) if p.strip()]
    if not people or not all(ADDRESS.fullmatch(p) for p in people):
        raise ValueError("I need the full email address to send to.")
    if len(people) > 5:
        raise ValueError("One email can go to five people at most.")
    subject = _line(fields.get("subject"), 200)
    body = str(fields.get("body") or "").replace("\r\n", "\n").strip()[:20_000]
    if not subject or not body:
        raise ValueError("An email needs a subject and something to say.")
    if not accounts:
        raise ValueError("Add an email account with an app password on the Connections page, then I can send.")
    wanted = str(fields.get("from") or "").strip().lower()
    sender = next((a for a in accounts if a.lower() == wanted), accounts[0])
    return {"from": sender, "to": ", ".join(people), "subject": subject, "body": body}


def calendar(fields):
    op = str(fields.get("op", "")).lower()
    if op not in ("add", "move", "cancel"):
        raise ValueError("I can add, move or cancel calendar events.")
    title = _line(fields.get("title"), 140)
    if not title:
        raise ValueError("Which event? I need its name.")
    start = _clock(fields.get("start"))
    result = {"op": op, "title": title, "date": _date(fields.get("date")), "start": start}
    if op == "add":
        end = _clock(fields.get("end"))
        if start and (not end or end <= start):
            end = _later(start)
        result["end"] = end if start else ""
    if op == "move":
        new_start = _clock(fields.get("new_start"))
        new_date = fields.get("new_date")
        if not new_date and not new_start:
            raise ValueError("Move it to when?")
        result.update(new_date=_date(new_date or result["date"]), new_start=new_start,
                      new_end=_clock(fields.get("new_end")))
    return result


def clean(kind, fields, accounts=()):
    if kind == "email":
        return email(fields, list(accounts))
    if kind == "calendar":
        return calendar(fields)
    if kind == "power" and fields.get("op") in ASK_FIRST:
        return {"op": fields["op"]}
    raise ValueError("That is not something I can do.")


def _when(day, start):
    text = date.fromisoformat(day).strftime("%a %b %d").replace(" 0", " ")
    if start:
        text += " at " + datetime.strptime(start, "%H:%M").strftime("%I:%M %p").lstrip("0")
    return text


def summary(kind, fields):
    if kind == "email":
        return f"Email {fields['to']}: {fields['subject']}"
    if kind == "power":
        return {"shutdown": "Shut down this PC", "restart": "Restart this PC", "sleep": "Put this PC to sleep"}[fields["op"]]
    when = _when(fields["date"], fields["start"])
    if fields["op"] == "add":
        return f"Add to calendar: {fields['title']}, {when}"
    if fields["op"] == "cancel":
        return f"Cancel from calendar: {fields['title']}, {when}"
    new = _when(fields["new_date"], fields["new_start"] or fields["start"])
    return f"Move {fields['title']} from {when} to {new}"


def warning(kind, fields, said):
    """Something to check before tapping. `said` is the owner's own words."""
    if kind == "email":
        unsaid = [p for p in fields["to"].split(", ") if p.lower() not in said.lower()]
        if unsaid:
            return f"Check the address: you did not type {', '.join(unsaid)} just now."
    return ""


def item(kind, fields, said="", now=None):
    now = now or datetime.now()
    return {"id": uuid.uuid4().hex[:8], "kind": kind, "fields": fields, "summary": summary(kind, fields),
            "warning": warning(kind, fields, said), "status": "waiting", "error": "",
            "created": now.isoformat(timespec="seconds"), "done": ""}


def tidy(items, now=None):
    """Old unanswered cards expire; only the newest are kept."""
    now = now or datetime.now()
    cutoff = (now - timedelta(days=WAIT_DAYS)).isoformat(timespec="seconds")
    kept = [{**i, "status": "dismissed"} if i["status"] == "waiting" and i["created"] < cutoff else i for i in items]
    live = [i for i in kept if i["status"] in ("waiting", "doing")]
    old = [i for i in kept if i["status"] not in ("waiting", "doing")]
    return old[-max(0, KEEP - len(live)):] + live if len(live) < KEEP else live


def add(items, new):
    """Add a card, unless the very same one is already waiting. Returns (items, the card)."""
    items = tidy(items)
    for old in items:
        if old["status"] == "waiting" and old["kind"] == new["kind"] and old["fields"] == new["fields"]:
            old["warning"] = new["warning"]  # the owner may have typed the address this time
            return items, old
    return [*items, new], new


def find(items, action_id):
    for found in items:
        if found["id"] == action_id:
            return found
    raise ValueError("That card is no longer there.")


def sent_today(items, today=None):
    today = today or date.today().isoformat()
    return sum(1 for i in items if i["kind"] == "email" and i["status"] in ("done", "doing")
               and (i["done"] or i["created"]).startswith(today))


def view(items):
    """Newest first: everything waiting, then the last few answered."""
    items = tidy(items)[::-1]
    open_ones = [i for i in items if i["status"] in ("waiting", "doing")]
    done = [i for i in items if i["status"] in ("done", "failed")][:5]
    return {"actions": open_ones + done, "waiting": sum(1 for i in open_ones if i["status"] == "waiting")}


def recent_for_ai(items):
    """What the assistant is told, so it never claims something happened before it did."""
    words = {"waiting": "waiting for the owner's okay, not done yet", "doing": "being done now",
             "done": "done", "failed": "failed", "dismissed": "the owner said no"}
    return [f"- {i['summary']}: {words[i['status']]}" + (f" ({i['error']})" if i["error"] else "")
            for i in tidy(items)[-6:]]
