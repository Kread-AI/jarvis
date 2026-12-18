"""The Prospector: finds small creators who might want clips, so the Pitch desk never starts empty.

It only reads public search results and channel pages (through yt-dlp, run by jarvis.py). It never contacts anyone and
never adds anyone to the Pitch desk by itself: every find waits for the owner to press Add or Not a fit.
Pure functions over plain data; the network calls live in jarvis.py so these can be tested without a network.
"""
import math
from datetime import date

QUERIES = (
    "ep 12 podcast full episode", "small streamer vod full stream", "new podcast episode 2026", "podcast full episode",
    "gaming podcast episode", "streamer full stream vod", "interview full episode", "commentary podcast episode",
    "live stream highlights full", "coaching class full session", "roblox podcast full episode",
    "rainbow six siege podcast episode", "valorant podcast full episode", "minecraft streamer full vod",
    "fortnite coaching full session", "true crime podcast full episode", "tech news podcast weekly episode",
    "business podcast interview full episode", "fitness coach podcast episode", "finance podcast full episode",
    "sports talk show full episode", "horror stories podcast full episode", "anime podcast full episode",
    "real estate podcast episode", "mental health podcast full episode", "comedy podcast full episode",
    "church sermon full service", "lecture full class university", "speedrun marathon vod", "esports analyst desk full show",
    # coaches, consultants, speakers and small businesses: one new client pays for a year of clips, so they can afford it
    "webinar replay full", "business coach workshop full session", "consultant masterclass full length", "keynote speech full talk",
    "sales training full session", "marketing podcast episode interview", "entrepreneur podcast full episode",
    "leadership talk full length", "startup founder interview full episode", "career coach podcast episode",
    "life coach live q&a full", "financial advisor podcast episode", "real estate agent q&a livestream",
    "personal trainer podcast episode", "nutrition coach podcast full episode", "therapist podcast full episode",
    "faith podcast full episode", "pastor sermon full message", "history podcast full episode", "book review podcast episode",
    "parenting podcast full episode", "education teacher podcast episode", "local news interview full",
    "small business owner podcast episode", "ecommerce podcast full episode", "creator economy podcast episode",
    "woodworking build full video", "diy home repair long video", "chess lesson full stream", "music producer podcast episode")
SEARCH_DEPTH = 40                  # results read per search
MIN_SECONDS, MAX_SECONDS = 20 * 60, 3 * 3600
FOLLOWERS = (1_000, 150_000)       # small to mid: big channels have editors
FRESH_DAYS = 60
THIN_SHORTS = 3                    # this many Shorts or fewer in the latest ten counts as thin
KEEP_FOUND, KEEP_SEEN = 40, 400
PER_RUN = 24                       # channels looked at closely per run
MAX_VIEWS = 100_000                # a video this popular is almost never from a small channel
TYPICAL_VIEWS = 8_000              # search results are ranked by closeness to this, so small channels come first


def empty():
    return {"found": [], "seen": [], "blocked": [], "passed": {}, "q": 0, "last_run": "", "runs": 0, "error": ""}


def settings(raw):
    raw = raw if isinstance(raw, dict) else {}
    out = {**empty(), **raw}
    out["passed"] = out["passed"] if isinstance(out.get("passed"), dict) else {}
    for key in ("found", "seen", "blocked"):
        out[key] = [x for x in out[key] if (isinstance(x, dict) if key == "found" else isinstance(x, str))]
    out["q"] = out["q"] if isinstance(out["q"], int) and out["q"] >= 0 else 0
    return out


def next_queries(state, count=3):
    """The next searches, in turn, so each run looks somewhere new."""
    start = state["q"] % len(QUERIES)
    return [QUERIES[(start + i) % len(QUERIES)] for i in range(count)]


def key_of(url, name=""):
    """One way to compare channels: the last part of the channel address, lowercase."""
    url = str(url or "").strip().rstrip("/").lower()
    return url.rsplit("/", 1)[-1] if url else str(name).strip().lower()


def candidates(entries, state, known):
    """Channels worth a closer look, from flat search results. known: keys of channels already on the Pitch desk."""
    skip = set(known) | set(state["seen"]) | set(state["blocked"]) | {key_of(f["channel_url"]) for f in state["found"]}
    best = {}
    for e in entries:
        if not isinstance(e, dict):
            continue
        url, seconds = e.get("channel_url") or "", e.get("duration")
        if not url or not isinstance(seconds, (int, float)) or not MIN_SECONDS <= seconds <= MAX_SECONDS:
            continue
        key = key_of(url)
        if key in skip or key_of(e.get("uploader_url") or "") in skip or str(e.get("channel") or "").lower() in skip:
            continue
        views = e.get("view_count") if isinstance(e.get("view_count"), int) else None
        if views is not None and views > MAX_VIEWS:
            continue
        if key not in best or seconds > best[key]["duration"]:
            best[key] = {"views": views, "key": key, "channel": str(e.get("channel") or e.get("uploader") or key)[:80], "channel_url": url,
                         "video": e.get("url") or "", "duration": int(seconds), "title": str(e.get("title") or "")[:120]}
    near = lambda c: abs(math.log10(max(c["views"] or TYPICAL_VIEWS, 1) / TYPICAL_VIEWS))
    return sorted(best.values(), key=near)[:PER_RUN]


def _age(upload_date, today):
    try:
        return (today - date(int(upload_date[:4]), int(upload_date[4:6]), int(upload_date[6:8]))).days
    except (ValueError, TypeError):
        return None


def judge(candidate, info, shorts, today):
    """(find, reason). find is a dict to show the owner, or None with the reason it was passed over."""
    followers = info.get("channel_follower_count")
    if not isinstance(followers, int):
        return None, "followers unknown"
    low, high = FOLLOWERS
    if followers < low:
        return None, "too small"
    if followers > high:
        return None, "too big"
    age = _age(str(info.get("upload_date") or ""), today)
    if age is None or age > FRESH_DAYS:
        return None, "not posting lately"
    thin = shorts is not None and shorts <= THIN_SHORTS
    if shorts is not None and not thin:
        return None, "already posts Shorts"
    minutes = round((info.get("duration") or candidate["duration"]) / 60)
    why = [f"{_followers_text(followers)} followers", f"a {minutes}-minute video {age} day{'s' if age != 1 else ''} ago"]
    if shorts is not None:
        why.append("almost no Shorts" if shorts else "no Shorts")
    views = info.get("view_count")
    if isinstance(views, int):
        why.append(f"{views:,} views on it")
    return {"id": candidate["key"], "name": candidate["channel"], "where": "YouTube", "link": candidate["channel_url"],
            "video": info.get("webpage_url") or candidate["video"], "title": candidate["title"], "followers": followers,
            "minutes": minutes, "age": age, "shorts": shorts, "why": ", ".join(why) + ".", "found": today.isoformat()}, ""


def note_for(find):
    """The one real detail the Pitch desk asks for."""
    return f"{find['minutes']}-minute videos, latest: {find['title']}"[:300]


def record(state, finds, looked, today, error="", passed=None):
    """Keep the finds, remember every channel looked at so it is not checked again, and move the search on."""
    state = {**state}
    have, fresh = {f["id"] for f in state["found"]} | set(state["blocked"]), []
    for f in finds:
        if f["id"] not in have:
            have.add(f["id"])
            fresh.append(f)
    state["found"] = [*fresh, *state["found"]][:KEEP_FOUND]
    state["seen"] = [*[k for k in looked if k not in state["seen"]], *state["seen"]][:KEEP_SEEN]
    state["q"] = state["q"] + 3
    state["last_run"] = today.isoformat()
    state["runs"] = state["runs"] + 1
    state["error"] = error[:160]
    state["passed"] = dict(passed or {})
    return state, len(fresh)


def take(state, find_id):
    """The find with this id, and the state without it (it is added or dismissed)."""
    find = next((f for f in state["found"] if f["id"] == find_id), None)
    if not find:
        raise ValueError("That find is not on the list any more.")
    return find, {**state, "found": [f for f in state["found"] if f["id"] != find_id]}


def dismiss(state, find_id):
    find, rest = take(state, find_id)
    rest["blocked"] = [find_id, *[b for b in rest["blocked"] if b != find_id]][:KEEP_SEEN]
    return rest


def due(state, now_hour, today):
    """Once a day, between 8 am and 10 pm."""
    return state["last_run"] != today.isoformat() and 8 <= now_hour < 22


def view(state):
    return {"found": state["found"], "passed": state["passed"], "last_run": state["last_run"], "runs": state["runs"], "error": state["error"],
            "next": next_queries(state)}


def _followers_text(n):
    return f"{n / 1000:.1f}K".replace(".0K", "K") if n >= 1000 else str(n)
