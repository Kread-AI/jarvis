"""The "Needs you" list: short things that want the owner's attention.

Ticking one only changes this list on screen. Nothing is ever sent, paid or booked.
Pure functions over a list of dicts, so jarvis.py decides where the list is stored.
"""
import re
import time
import uuid
from urllib.parse import quote

MAX_OPEN = 6        # what the card shows at once
KEEP_DONE_DAYS = 7  # a ticked item is remembered this long, so it is not suggested again
MAX_TEXT = 140

EXTRACT_SYSTEM = (
    "You pick out action items from a spoken daily debrief given to its owner. "
    "List only things the OWNER still has to do or decide (reply to someone, hand something in, "
    "pay or book something, confirm a plan). Skip news, weather, greetings and anything Jarvis can do itself. "
    "Never include passwords, login codes or card numbers. "
    f"Reply with at most {MAX_OPEN} lines, one short action per line (under 12 words), starting with '- '. "
    "If there is nothing, reply with exactly: NONE")

# Quick links come only from this table, never from the AI or an email, so a scam message cannot put its
# own address on the list. Each row: what to look for, the link's name, its address(es) and the words
# that find the matching email. Several addresses mean one per signed-in Google account.
def _google(page):
    return [f"https://myaccount.google.com/u/{n}/{page}" for n in range(3)]


SITES = (
    (r"google.*(security|sign.?in)|(security|sign.?in).*google", "Google security", _google("notifications"),
     "security alert"),
    (r"google.*(data.?sharing|shared|connection|access)", "Google sharing", _google("connections"), ""),
    (r"openai|chatgpt", "ChatGPT security", ["https://chatgpt.com/#settings/Security"], "OpenAI"),
    (r"elevenlabs", "ElevenLabs", ["https://elevenlabs.io/app/home"], "ElevenLabs"),
    (r"\btd bank\b", "TD online banking", ["https://www.td.com/us/en/personal-banking/online-banking"], "TD Bank"),
    (r"barclays|jetblue.*card", "Barclays card", ["https://cards.barclaycardus.com/"], "Barclays"),
    (r"\bvenmo\b", "Venmo", ["https://account.venmo.com/"], "Venmo"),
    (r"brightspace|essay|assignment|homework|\bexam\b|\bclass\b|\benglish\b", "Brightspace",
     ["https://sunysuffolk.edu/mylearning"], "essay OR assignment OR Brightspace"),
)
PLAIN_WORDS = set("a an the and or to of on in is for with your you my new all three today tomorrow check review "
                  "confirm verify reply send pay book submit submitted call email read finish get make".split())


def links(text):
    """Places to go for one item: the matching site(s), then a Gmail search for the message behind it."""
    found, query = [], ""
    for pattern, label, urls, search in SITES:
        if re.search(pattern, text, re.I):
            found.append({"label": label, "urls": urls})
            query = query or search
    if not query:
        words = [w for w in re.findall(r"[A-Za-z][A-Za-z']+", text) if w.lower() not in PLAIN_WORDS]
        query = " ".join(([w for w in words if w[0].isupper()] or words)[:2])
    if query:
        found.append({"label": "Find the email",
                      "urls": [f"https://mail.google.com/mail/u/{n}/#search/{quote(query)}" for n in range(3)]})
    return found


def _day(offset, today):
    """The date `offset` days from `today` (noon avoids clock-change slips)."""
    noon = time.mktime(time.strptime(today, "%Y-%m-%d")) + 12 * 3600
    return time.strftime("%Y-%m-%d", time.localtime(noon + offset * 86400))


def _key(text):
    return re.sub(r"[^a-z0-9 ]", "", text.lower()).strip()


def parse(reply):
    """Action lines from the extraction reply."""
    found = []
    for line in str(reply).splitlines():
        line = line.strip()
        if not line.startswith(("-", "*", "•")):
            continue
        text = re.sub(r"\s+", " ", line.lstrip("-*• ").strip())[:MAX_TEXT]
        if len(text) >= 4 and _key(text) not in {_key(t) for t in found}:
            found.append(text)
    return found[:MAX_OPEN]


def tidy(items, today=None):
    """Wake up items set aside for later, and forget old ticked ones."""
    today = today or time.strftime("%Y-%m-%d")
    cutoff = _day(-KEEP_DONE_DAYS, today)
    kept = []
    for item in items:
        if item.get("status") == "later" and item.get("until", "") <= today:
            item = {**item, "status": "open", "until": ""}
        if item.get("status") == "done" and item.get("done_on", today) < cutoff:
            continue
        kept.append(item)
    return kept


def view(items, today=None):
    """What the card shows: open items, newest last, and how many are waiting for tomorrow."""
    items = tidy(items, today)
    shown = [i for i in items if i["status"] == "open"][:MAX_OPEN]
    return {"needs": [{"id": i["id"], "text": i["text"], "source": i.get("source", ""), "links": links(i["text"])}
                      for i in shown],
            "later": sum(1 for i in items if i["status"] == "later")}


def add(items, texts, source="", today=None):
    """Add new items, skipping anything already listed or recently ticked off."""
    today = today or time.strftime("%Y-%m-%d")
    items = tidy(items, today)
    known = {_key(i["text"]) for i in items}
    room = MAX_OPEN - sum(1 for i in items if i["status"] == "open")
    for text in texts:
        if room <= 0:
            break
        text = re.sub(r"\s+", " ", str(text)).strip()[:MAX_TEXT]
        if len(text) < 4 or _key(text) in known:
            continue
        known.add(_key(text))
        items.append({"id": uuid.uuid4().hex[:8], "text": text, "source": source, "status": "open",
                      "added": today, "until": "", "done_on": ""})
        room -= 1
    return items


def mark(items, need_id, action, today=None):
    """"done" ticks it off; "later" brings it back tomorrow."""
    if action not in ("done", "later"):
        raise ValueError("Choose done or later.")
    today = today or time.strftime("%Y-%m-%d")
    items = tidy(items, today)
    for item in items:
        if item["id"] == need_id and item["status"] == "open":
            if action == "done":
                item.update(status="done", done_on=today)
            else:
                item.update(status="later", until=_day(1, today))
            return items
    raise ValueError("That item is not on the list.")
