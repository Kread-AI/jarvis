"""Collect today's facts: unread email, calendar events and weather. Read-only."""
import email
import imaplib
import json
import re
import urllib.parse
import urllib.request
from datetime import date, datetime, time, timedelta, timezone
from email.header import decode_header, make_header

try:
    from zoneinfo import ZoneInfo
except ImportError:  # pragma: no cover
    ZoneInfo = None

WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"]


# ---------------------------------------------------------------- email

def _decode(value):
    try:
        text = str(make_header(decode_header(value or "")))
    except (LookupError, ValueError):
        text = value or ""
    return " ".join(text.split())[:200]


def fetch_unread(account, priority_terms, limit=15):
    """Newest unread mail. Opens the inbox read-only, so nothing is marked as read."""
    box = imaplib.IMAP4_SSL(account.get("host") or "imap.gmail.com", timeout=25)
    try:
        box.login(account["address"], account["password"].replace(" ", ""))
        box.select("INBOX", readonly=True)
        _, found = box.uid("search", None, "UNSEEN")
        ids = found[0].split()
        messages = []
        newest = ids[-60:]
        if newest:
            _, rows = box.uid("fetch", b",".join(newest),
                              "(BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE)])")
            for row in rows:
                if not isinstance(row, tuple):
                    continue
                head = email.message_from_bytes(row[1])
                item = {"from": _decode(head.get("From")), "subject": _decode(head.get("Subject")),
                        "date": _decode(head.get("Date"))}
                haystack = f"{item['from']} {item['subject']}".lower()
                item["priority"] = any(t in haystack for t in priority_terms)
                messages.append(item)
        messages.reverse()  # newest first
        messages.sort(key=lambda m: not m["priority"])  # stable: priority on top
        return {"unread_total": len(ids), "messages": messages[:limit]}
    finally:
        try:
            box.logout()
        except (OSError, imaplib.IMAP4.error):
            pass


# ---------------------------------------------------------------- calendar

def _local(naive_or_aware):
    return naive_or_aware.astimezone()


def _parse_when(value, params):
    """Return a date (all-day) or an aware datetime in its own time zone."""
    value = value.strip()
    if len(value) == 8:
        return datetime.strptime(value, "%Y%m%d").date()
    moment = datetime.strptime(value.rstrip("Z"), "%Y%m%dT%H%M%S")
    if value.endswith("Z"):
        return moment.replace(tzinfo=timezone.utc)
    zone = params.get("TZID")
    if zone and ZoneInfo:
        try:
            return moment.replace(tzinfo=ZoneInfo(zone))
        except (KeyError, ValueError):
            pass
    return _local(moment)


def _events(text):
    lines = re.sub(r"\r?\n[ \t]", "", text).splitlines()
    event, depth = None, 0
    for line in lines:
        if line == "BEGIN:VEVENT":
            event, depth = {"exdates": []}, 0
        elif event is None:
            continue
        elif line == "END:VEVENT":
            yield event
            event = None
        elif line.startswith("BEGIN:"):
            depth += 1
        elif line.startswith("END:"):
            depth -= 1
        elif depth == 0 and ":" in line:
            head, value = line.split(":", 1)
            name, *raw = head.split(";")
            params = dict(p.split("=", 1) for p in raw if "=" in p)
            try:
                if name in ("DTSTART", "DTEND", "RECURRENCE-ID"):
                    event[name] = _parse_when(value, params)
                elif name == "EXDATE":
                    event["exdates"] += [_parse_when(v, params) for v in value.split(",")]
                elif name in ("SUMMARY", "LOCATION"):
                    event[name] = value.replace("\\n", " ").replace("\\,", ",").replace("\\;", ";")
                elif name in ("RRULE", "UID", "STATUS"):
                    event[name] = value
            except ValueError:
                continue


def _nth_weekday(day, code):
    """Does `day` match a BYDAY entry such as TU, 2TU or -1FR within its month?"""
    match = re.fullmatch(r"([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)", code)
    if not match or WEEKDAYS[day.weekday()] != match[2]:
        return False
    if not match[1]:
        return True
    n = int(match[1])
    if n > 0:
        return (day.day - 1) // 7 + 1 == n
    next_month = (day.replace(day=28) + timedelta(days=4)).replace(day=1)
    return ((next_month - day).days - 1) // 7 + 1 == -n  # counted from month end


def _matches(day, first, rule):
    if day < first:
        return False
    freq = rule.get("FREQ")
    every = int(rule.get("INTERVAL", 1))
    bydays = rule.get("BYDAY", "").split(",") if rule.get("BYDAY") else []
    monthdays = [int(x) for x in rule.get("BYMONTHDAY", "").split(",") if x]
    if freq == "DAILY":
        return (day - first).days % every == 0 and (not bydays or WEEKDAYS[day.weekday()] in bydays)
    if freq == "WEEKLY":
        weeks = ((day - timedelta(day.weekday())) - (first - timedelta(first.weekday()))).days // 7
        return weeks % every == 0 and WEEKDAYS[day.weekday()] in (bydays or [WEEKDAYS[first.weekday()]])
    if freq == "MONTHLY":
        if ((day.year - first.year) * 12 + day.month - first.month) % every:
            return False
    elif freq == "YEARLY":
        months = [int(x) for x in rule.get("BYMONTH", "").split(",") if x] or [first.month]
        if (day.year - first.year) % every or day.month not in months:
            return False
    else:
        return False
    if bydays:
        return any(_nth_weekday(day, c) for c in bydays)
    return day.day in (monthdays or [first.day])


def _occurrences(event, window_start, window_end):
    """Yield start values of this event that overlap [window_start, window_end)."""
    start = event["DTSTART"]
    all_day = not isinstance(start, datetime)
    end = event.get("DTEND", start + timedelta(days=1) if all_day else start)
    length = end - start
    as_local = (lambda s: _local(datetime.combine(s, time()))) if all_day else _local

    def overlaps(s):
        begin = as_local(s)
        finish = as_local(s + length)
        return begin < window_end and (finish > window_start or begin >= window_start)

    if "RRULE" not in event:
        if overlaps(start):
            yield start
        return

    rule = dict(p.split("=", 1) for p in event["RRULE"].split(";") if "=" in p)
    first = start if all_day else start.date()
    last = window_end.date() + timedelta(days=1)
    if "UNTIL" in rule:
        until = _parse_when(rule["UNTIL"], {})
        if isinstance(until, datetime):
            until = until.date() if all_day else until.astimezone(start.tzinfo).date()
        last = min(last, until)
    count = int(rule.get("COUNT", 0))
    day = first if count else max(first, window_start.date() - timedelta(days=1) - length)
    seen = 0
    while day <= last:
        if _matches(day, first, rule):
            seen += 1
            if count and seen > count:
                return
            occurrence = day if all_day else datetime.combine(day, start.timetz())
            if overlaps(occurrence) and occurrence not in event["exdates"]:
                yield occurrence
        day += timedelta(days=1)


def parse_calendar(text, now=None, days=2):
    """Events for today and tomorrow, in local time, sorted."""
    now = now or datetime.now().astimezone()
    window_start = _local(datetime.combine(now.date(), time()))
    window_end = _local(datetime.combine(now.date() + timedelta(days=days), time()))
    events = list(_events(text))
    moved = {(e.get("UID"), e["RECURRENCE-ID"]) for e in events if "RECURRENCE-ID" in e}
    found = []
    for event in events:
        if "DTSTART" not in event or event.get("STATUS") == "CANCELLED":
            continue
        for start in _occurrences(event, window_start, window_end):
            if "RRULE" in event and (event.get("UID"), start) in moved:
                continue
            if isinstance(start, datetime):
                local = _local(start)
                day, clock = local.date(), local.strftime("%I:%M %p").lstrip("0")
                order = local
            else:
                day, clock = max(start, window_start.date()), "all day"
                order = _local(datetime.combine(day, time()))
            found.append((order, {"day": day.strftime("%A %b %d"), "time": clock,
                                  "title": event.get("SUMMARY", "(no title)")[:200],
                                  "location": event.get("LOCATION", "")[:200]}))
    return [item for _, item in sorted(found, key=lambda pair: pair[0])]


def fetch_calendar(url):
    url = url.replace("webcal://", "https://", 1)
    if not url.startswith("https://"):
        raise ValueError("The calendar link must start with https://")
    with urllib.request.urlopen(url, timeout=25) as r:
        return parse_calendar(r.read(8_000_000).decode("utf-8", errors="replace"))


# ---------------------------------------------------------------- weather

def _get_json(url, query):
    with urllib.request.urlopen(f"{url}?{urllib.parse.urlencode(query)}", timeout=20) as r:
        return json.load(r)


def fetch_weather(city):
    places = _get_json("https://geocoding-api.open-meteo.com/v1/search",
                       {"name": city.split(",")[0].strip(), "count": 1}).get("results")
    if not places:
        raise ValueError(f"No place called '{city}' was found.")
    place = places[0]
    data = _get_json("https://api.open-meteo.com/v1/forecast", {
        "latitude": place["latitude"], "longitude": place["longitude"], "timezone": "auto",
        "temperature_unit": "fahrenheit", "forecast_days": 1,
        "current": "temperature_2m",
        "daily": "temperature_2m_max,temperature_2m_min,precipitation_probability_max"})
    daily = data["daily"]
    return {"place": f"{place['name']}, {place.get('admin1', place.get('country', ''))}",
            "now_f": data["current"]["temperature_2m"],
            "high_f": daily["temperature_2m_max"][0], "low_f": daily["temperature_2m_min"][0],
            "rain_chance_percent": daily["precipitation_probability_max"][0]}


# ---------------------------------------------------------------- all together

LAST_EMAIL = {}  # address -> plain-words reason it could not be read (empty when it worked)


def explain_email_error(address, host, error):
    """Say in plain words why a mailbox would not open, and what to do about it."""
    text = str(error)
    gmail = (host or "imap.gmail.com").endswith("gmail.com")
    if "Application-specific password" in text:
        return "Google wants an app password here, not your normal password."
    if "AUTHENTICATIONFAILED" in text or "Invalid credentials" in text or "LOGIN failed" in text:
        if gmail:
            return ("Google turned the app password down. Make a new one, or remove this login "
                    "if Claude sync already reads this account.")
        return "The password was turned down. School and work accounts often switch this off."
    if isinstance(error, (OSError, TimeoutError)):
        return f"Could not reach {host or 'imap.gmail.com'}. Check the internet and the host name."
    return text[:120]


def collect(settings, mail_limit=15):
    """Gather every connected source. One broken source never blocks the others."""
    result = {"collected_at": datetime.now().strftime("%A, %B %d %Y, %I:%M %p"),
              "not_connected": [], "problems": []}
    terms = [t.strip().lower() for t in re.split(r"[\n,]", settings.get("priority", "")) if t.strip()]

    accounts = settings.get("emails", [])
    if accounts:
        result["email"] = []
        status = {}
        for account in accounts:
            try:
                result["email"].append({"account": account["address"],
                                        **fetch_unread(account, terms, mail_limit)})
                status[account["address"]] = ""
            except Exception as e:  # report it in the briefing and keep going
                why = explain_email_error(account["address"], account.get("host"), e)
                status[account["address"]] = why
                if not settings.get("claude_sync"):  # with Claude sync on, Connections shows it instead
                    result["problems"].append(f"Email {account['address']}: {why}")
        LAST_EMAIL.clear()
        LAST_EMAIL.update(status)
    else:
        result["not_connected"].append("email")

    if settings.get("calendar_url"):
        try:
            result["calendar_today_and_tomorrow"] = fetch_calendar(settings["calendar_url"])
        except Exception as e:
            # The link itself is private, so only the kind of error is reported.
            result["problems"].append(f"Calendar could not be read ({type(e).__name__}).")
    else:
        result["not_connected"].append("calendar")

    if settings.get("city"):
        try:
            result["weather"] = fetch_weather(settings["city"])
        except Exception as e:
            result["problems"].append(f"Weather: {str(e)[:160]}")
    else:
        result["not_connected"].append("weather")
    return result
