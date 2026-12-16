"""Phone alerts: Jarvis tells the owner when something big happens, by a push notification, a text, or a call.

Pure functions plus three small senders. jarvis.py decides where the settings live and when this runs.

  * Level 1 (normal): a push notification.   Level 2 (major): push and text.   Level 3 (urgent): push, text and call.
  * A text or a call only goes out if that channel has been switched on and set up with the owner's own accounts.
  * Quiet hours hold level 1 and 2 until morning. Level 3 is never held. A daily cap stops a runaway loop.
  * The default wording is "short": it says what kind of thing happened, never an amount or a name, because a push
    service or a text provider carries the words. "full" is a choice the owner makes.
"""
import base64
import hashlib
import html
import json
import re
import secrets
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta

KINDS = {
    "money": "Money in, and bills due",
    "ready": "Videos ready for your check-off",
    "needs": "New things that need you",
    "findings": "New things Jarvis learned",
}
LEVEL_NAMES = {1: "normal", 2: "major", 3: "urgent"}
NTFY_PRIORITY = {1: "default", 2: "high", 3: "urgent"}
URGENT = re.compile(r"passkey|password|security|sign.?in|suspicious|unusual|verify|fraud|overdue|locked|declined", re.I)
MAX_LOG = 40
MAX_PENDING = 30
RECENT_DAYS = 3      # an income entry older than this is history, not news
SERVER = "https://ntfy.sh"


def empty():
    return {"push": {"on": False, "server": SERVER},
            "text": {"on": False, "sid": "", "from": "", "to": ""},
            "call": {"on": False},
            "kinds": {key: True for key in KINDS},
            "detail": "short",
            "quiet": {"on": True, "from": "22:00", "to": "08:00"},
            "cap": 12,
            "paycheck_cents": 5000}


def empty_keys():
    return {"topic": "", "token": ""}


def new_topic():
    return "jarvis-" + secrets.token_urlsafe(18).replace("_", "x").replace("-", "y")


def _time(text, name):
    if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", str(text or "")):
        raise ValueError(f"{name} should look like 22:00.")
    return str(text)


def _phone(text, name):
    text = re.sub(r"[ ()-]", "", str(text or ""))
    if re.fullmatch(r"\d{10}", text):
        text = "+1" + text
    if not re.fullmatch(r"\+[1-9]\d{9,14}", text):
        raise ValueError(f"{name} should be a phone number such as +15551234567.")
    return text


def clean(body, config, keys):
    """Settings from the page, checked. Returns new (config, keys); the old ones are not changed."""
    config = json.loads(json.dumps({**empty(), **config}))
    keys = {**empty_keys(), **keys}
    push, text, call = body.get("push") or {}, body.get("text") or {}, body.get("call") or {}
    if "on" in push:
        config["push"]["on"] = bool(push["on"])
    if push.get("server"):
        server = str(push["server"]).strip().rstrip("/")
        if not re.fullmatch(r"https://[\w.-]+(:\d+)?", server):
            raise ValueError("The push server should start with https://")
        config["push"]["server"] = server
    if push.get("new_topic") or (config["push"]["on"] and not keys["topic"]):
        keys["topic"] = new_topic()
    if "on" in text:
        config["text"]["on"] = bool(text["on"])
    for field, name in (("from", "The Twilio number"), ("to", "Your number")):
        if text.get(field):
            config["text"][field] = _phone(text[field], name)
    if text.get("sid"):
        sid = str(text["sid"]).strip()
        if not re.fullmatch(r"AC[0-9a-fA-F]{32}", sid):
            raise ValueError("The Twilio account SID starts with AC and has 34 characters.")
        config["text"]["sid"] = sid
    if text.get("token"):
        token = str(text["token"]).strip()
        if not re.fullmatch(r"[0-9a-zA-Z]{20,64}", token):
            raise ValueError("Copy the Twilio auth token exactly as it is shown.")
        keys["token"] = token
    if "on" in call:
        config["call"]["on"] = bool(call["on"])
    if "text" in body and config["text"]["on"] and not (
            config["text"]["sid"] and keys["token"] and config["text"]["from"] and config["text"]["to"]):
        raise ValueError("Texts and calls need the Twilio account SID, auth token, Twilio number and your number.")
    if config["call"]["on"] and not config["text"]["on"]:
        raise ValueError("Calls use the same Twilio setup: switch texts on and fill it in first.")
    for key in KINDS:
        if key in (body.get("kinds") or {}):
            config["kinds"][key] = bool(body["kinds"][key])
    if body.get("detail") in ("short", "full"):
        config["detail"] = body["detail"]
    quiet = body.get("quiet") or {}
    if "on" in quiet:
        config["quiet"]["on"] = bool(quiet["on"])
    for field in ("from", "to"):
        if quiet.get(field):
            config["quiet"][field] = _time(quiet[field], "Quiet hours")
    if "cap" in body:
        config["cap"] = max(1, min(60, int(body["cap"])))
    if "paycheck" in body:
        try:
            config["paycheck_cents"] = max(0, min(10_000_000, round(float(body["paycheck"]) * 100)))
        except (TypeError, ValueError):
            raise ValueError("Type the smallest amount that counts as a paycheck, such as 50.")
    return config, keys


def view(config, keys, log):
    config = {**empty(), **config}
    return {**config, "topic": keys.get("topic", ""), "token_set": bool(keys.get("token")),
            "kinds_list": [{"id": key, "name": name} for key, name in KINDS.items()],
            "ready": {"push": config["push"]["on"] and bool(keys.get("topic")),
                      "text": config["text"]["on"], "call": config["call"]["on"]},
            "log": log[:MAX_LOG]}


# ---------------------------------------------------------------- what is new

def _tag(text):
    return hashlib.sha1(text.encode()).hexdigest()[:10]


def scan(snapshot, seen, today):
    """New events since last time, as alerts. The first look only records what is already there."""
    seen = {"primed": False, "income": [], "bills": [], "waiting": 0, "needs": [], "findings": [], **seen}
    first = not seen["primed"]
    found = []
    marks = {"income": list(seen["income"]), "bills": list(seen["bills"]), "needs": list(seen["needs"]),
             "findings": list(seen["findings"])}

    for entry in snapshot.get("income", []):
        key = entry.get("id") or _tag(json.dumps(entry, sort_keys=True))
        if key in marks["income"]:
            continue
        marks["income"].append(key)
        try:
            recent = (today - date.fromisoformat(entry["date"])).days <= RECENT_DAYS
        except (KeyError, ValueError):
            recent = False
        if not first and recent:
            found.append({"kind": "money", "level": 2, "key": "in:" + key, "amount_cents": entry["amount_cents"],
                          "short": "Money came in.",
                          "full": f"{_dollars(entry['amount_cents'])} came in" + (f": {entry['label']}." if entry.get("label") else ".")})
    for bill in snapshot.get("bills", []):
        if bill.get("paid"):
            continue
        key = f"{bill['id']}:{bill['due']}"
        if key in marks["bills"]:
            continue
        if bill["days"] <= 1:
            marks["bills"].append(key)
            if not first:
                when = "is overdue" if bill["days"] < 0 else "is due today" if bill["days"] == 0 else "is due tomorrow"
                found.append({"kind": "money", "level": 2, "key": "bill:" + key, "short": f"A bill {when}.",
                              "full": f"{bill.get('name', 'A bill')} ({_dollars(bill.get('amount_cents', 0))}) {when}."})
    waiting = int(snapshot.get("waiting", 0))
    if not first and waiting > seen["waiting"]:
        more = waiting - seen["waiting"]
        found.append({"kind": "ready", "level": 1, "key": f"ready:{waiting}:{today.isoformat()}",
                      "short": "Videos are ready for your check-off.",
                      "full": f"{more} new video{'s are' if more != 1 else ' is'} ready for your check-off ({waiting} waiting)."})
    for item in snapshot.get("needs", []):
        key = item.get("id") or _tag(item["text"])
        if key in marks["needs"]:
            continue
        marks["needs"].append(key)
        if not first:
            urgent = bool(URGENT.search(item["text"]))
            found.append({"kind": "needs", "level": 3 if urgent else 1, "key": "need:" + key,
                          "short": "Something urgent needs you." if urgent else "Something new needs you.",
                          "full": item["text"][:140]})
    fresh = []
    for text in snapshot.get("findings", []):
        key = _tag(text)
        if key not in marks["findings"]:
            marks["findings"].append(key)
            fresh.append(text)
    if fresh and not first:
        found.append({"kind": "findings", "level": 1, "key": "found:" + _tag("".join(fresh)),
                      "short": "Jarvis learned something new.",
                      "full": f"Jarvis learned {len(fresh)} new thing{'s' if len(fresh) != 1 else ''}: {fresh[0][:100]}"})
    seen = {**seen, **marks, "primed": True, "waiting": waiting}
    for field in ("income", "bills", "needs", "findings"):
        seen[field] = seen[field][-300:]
    return found, seen


def _dollars(cents):
    return "$" + f"{cents / 100:,.2f}".removesuffix(".00")


def text_of(alert, detail):
    return alert["full"] if detail == "full" else alert["short"]


# ---------------------------------------------------------------- when and where

def _minutes(text):
    return int(text[:2]) * 60 + int(text[3:])


def quiet_now(config, now):
    quiet = {**empty()["quiet"], **config.get("quiet", {})}
    if not quiet["on"]:
        return False
    start, end, here = _minutes(quiet["from"]), _minutes(quiet["to"]), now.hour * 60 + now.minute
    return start <= here < end if start < end else here >= start or here < end


def plan(alerts, config, now, sent_today):
    """Which alerts go out now: (send, hold). Switched-off kinds are dropped; quiet hours hold; the cap stops."""
    config = {**empty(), **config}
    send, hold = [], []
    for alert in alerts:
        if not config["kinds"].get(alert["kind"], True):
            continue
        if alert["level"] < 3 and quiet_now(config, now):
            hold.append(alert)
        elif alert["level"] < 3 and sent_today + len(send) >= config["cap"]:
            continue
        else:
            send.append(alert)
    return send, hold[:MAX_PENDING]


def channels(alert, config):
    config = {**empty(), **config}
    found = []
    if config["push"]["on"]:
        found.append("push")
    if config["text"]["on"] and alert["level"] >= 2:
        found.append("text")
    if config["call"]["on"] and config["text"]["on"] and alert["level"] >= 3:
        found.append("call")
    return found


# ---------------------------------------------------------------- the senders

def http_post(url, data, headers, timeout=15):
    request = urllib.request.Request(url, data=data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status
    except urllib.error.HTTPError as e:
        return e.code


def _ascii(text):
    return text.encode("ascii", "replace").decode()


def send_push(config, keys, text, level, post=http_post):
    if not keys.get("topic"):
        raise ValueError("Push is not set up yet.")
    headers = {"Title": "Jarvis", "Priority": NTFY_PRIORITY[level], "Tags": "robot" if level < 3 else "rotating_light"}
    url = str(config["push"].get("open_url") or "")
    if url.startswith("https://") and re.fullmatch(r"https://[\w.-]+(:\d+)?/#?[\w-]*", url):
        headers["Click"] = url  # tapping the notification opens Jarvis on the phone (over Tailscale)
        headers["Actions"] = f"view, Open Jarvis, {url}"
    status = post(f"{config['push']['server']}/{keys['topic']}", text.encode("utf-8"), headers)
    if status >= 300:
        raise ValueError(f"The push service said no ({status}).")


def _twilio(config, keys, path, fields, post):
    sid, token = config["text"]["sid"], keys.get("token", "")
    if not (sid and token):
        raise ValueError("Twilio is not set up yet.")
    auth = base64.b64encode(f"{sid}:{token}".encode()).decode()
    status = post(f"https://api.twilio.com/2010-04-01/Accounts/{sid}/{path}.json",
                  urllib.parse.urlencode(fields).encode(),
                  {"Authorization": "Basic " + auth, "Content-Type": "application/x-www-form-urlencoded"})
    if status >= 300:
        raise ValueError(f"Twilio said no ({status}). Check the account SID, token and numbers.")


def send_text(config, keys, text, post=http_post):
    _twilio(config, keys, "Messages", {"To": config["text"]["to"], "From": config["text"]["from"],
                                       "Body": "Jarvis: " + text}, post)


def send_call(config, keys, text, post=http_post):
    said = html.escape(f"This is Jarvis. {text}", quote=False)
    _twilio(config, keys, "Calls", {"To": config["text"]["to"], "From": config["text"]["from"],
                                    "Twiml": f"<Response><Say voice=\"alice\">{said}</Say></Response>"}, post)


def deliver(alert, config, keys, now, post=http_post):
    """Send one alert on its channels. Returns a log entry; a channel that fails is noted, never raised."""
    config = {**empty(), **config}
    text = text_of(alert, config["detail"])
    done, failed = [], []
    for name in channels(alert, config):
        try:
            if name == "push":
                send_push(config, keys, text, alert["level"], post)
            elif name == "text":
                send_text(config, keys, text, post)
            else:
                send_call(config, keys, text, post)
            done.append(name)
        except (ValueError, OSError) as e:
            failed.append(f"{name}: {e}")
    return {"at": now.isoformat(timespec="seconds"), "kind": alert["kind"], "level": alert["level"],
            "text": text, "sent": done, "failed": failed}


def test(config, keys, now, post=http_post):
    """A harmless message on every channel that is switched on, so the owner can see it arrive."""
    config = {**empty(), **config}
    alert = {"kind": "money", "level": 3 if (config["call"]["on"]) else 2 if config["text"]["on"] else 1,
             "short": "This is a test from Jarvis. Nothing has happened.",
             "full": "This is a test from Jarvis. Nothing has happened."}
    return deliver(alert, config, keys, now, post)


def sent_on(log, day):
    return sum(1 for entry in log if entry["sent"] and entry["at"][:10] == day.isoformat() and entry["level"] < 3)
