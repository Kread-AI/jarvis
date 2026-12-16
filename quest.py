"""What the owner's real progress builds in the agent town: the savings tower, the trophy room, the weekly boss and
the clip cards, plus what the agents say on the morning walk. Nothing here is made up: every floor, statue and hit
comes from the app's own records. Pure functions over plain data; quest.json keeps the cards and the boss wins.
"""
import hashlib
import re
from datetime import date, timedelta

FLOORS = 10
STATUES = 8
CARDS = 300
BOSS_HEALTH = 200
# What hurts the boss, and by how much.
HITS = {"posted": ("Video posted", 40), "task": ("Task done", 10), "clip": ("Clip made", 5)}
BOSSES = ("The Procrastinator", "Scroll Beast", "Snooze Golem", "The Draft Hoarder", "Lag Wraith", "Later Dragon")
OUT = ("posted", "scheduled", "in_inbox")  # a send that has reached the platform


def empty():
    return {"cards": [], "beaten": []}


def tower(goals):
    """The Trip goal as a building, or whichever goal comes first when there is no Trip one."""
    goal = next((g for g in goals if "trip" in str(g.get("name", "")).lower()), goals[0] if goals else None)
    if not goal:
        return None
    target, saved = max(1, goal.get("target_cents", 0)), max(0, goal.get("saved_cents", 0))
    return {"name": goal["name"], "saved_cents": saved, "target_cents": target,
            "floors": min(FLOORS, saved * FLOORS // target), "of": FLOORS, "percent": min(100, saved * 100 // target)}


def trophies(accounts):
    """Every video on the tracked accounts, most watched first."""
    found = {}
    for account in accounts:
        for post in account.get("posts", []):
            url, day = str(post.get("url", "")), str(post.get("date", ""))[:10]
            # The hashtags are for the platform, not for reading on a statue.
            title = " ".join(re.sub(r"#\S+", "", str(post.get("title") or "")).split())[:100] or "Untitled video"
            found[url or title + day] = {"title": title, "views": int(post.get("views") or 0), "date": day,
                                         "account": str(account.get("name", ""))[:40],
                                         "url": url if url.startswith("https://") else ""}
    ranked = sorted(found.values(), key=lambda p: p["views"], reverse=True)
    return {"count": len(ranked), "views": sum(p["views"] for p in ranked), "best": ranked[:STATUES]}


def week_start(day):
    return day - timedelta(days=day.weekday())


def boss(state, today, needs_items, jobs, drafts, accounts):
    """This week's boss. A new one each Monday; whatever got finished this week is what has hit it."""
    since, until = week_start(today).isoformat(), today.isoformat()

    def this_week(stamp):
        return since <= str(stamp)[:10] <= until

    tasks = sum(n.get("status") == "done" and this_week(n.get("done_on", "")) for n in needs_items)
    made = sum(len(j.get("clips", [])) for j in jobs if this_week(j.get("added", "")))
    sent = sum(any(s.get("state") in OUT and this_week(s.get("at", "")) for s in d.get("sends", {}).values())
               for d in drafts)
    # A video Jarvis sent also shows up among the account's posts, so the larger count is used, not the sum.
    live = trophies([{**a, "posts": [p for p in a.get("posts", []) if this_week(p.get("date", ""))]}
                     for a in accounts])["count"]
    counts = {"posted": max(sent, live), "task": tasks, "clip": made}
    hits = [{"what": label, "n": counts[key], "damage": counts[key] * each, "each": each}
            for key, (label, each) in HITS.items()]
    health = max(0, BOSS_HEALTH - sum(h["damage"] for h in hits))
    if not health and since not in state["beaten"]:
        state["beaten"] = [*state["beaten"], since][-104:]
    return {"name": BOSSES[week_start(today).toordinal() // 7 % len(BOSSES)], "health": health, "max": BOSS_HEALTH,
            "hits": hits, "beaten": len(state["beaten"])}


def rarity(score):
    if score >= 9.5:
        return "legendary"
    if score >= 8.5:
        return "epic"
    return "rare" if score >= 7 else "highlight"


def collect(state, jobs):
    """Every highlight ever made stays in the collection, even after its recording leaves the list.
    Returns how many are new."""
    have = {card["id"] for card in state["cards"]}
    new = []
    for job in reversed(jobs):  # oldest first, so card numbers follow the order they were made
        if job.get("status") != "done":
            continue
        for clip in job.get("clips", []):
            key = hashlib.sha256(str(clip.get("file") or clip.get("draft") or "").encode("utf-8")).hexdigest()[:12]
            if key in have:
                continue
            have.add(key)
            score = float(clip.get("score") or 0)
            new.append({"id": key, "title": str(clip.get("title", ""))[:90], "why": str(clip.get("why", ""))[:200],
                        "seconds": clip.get("seconds", 0), "score": score, "rarity": rarity(score),
                        "game": str(job.get("game", "")).removeprefix("Tom Clancy's "),
                        "date": str(job.get("added", ""))[:10], "draft": clip.get("draft", "")})
    state["cards"] = [*state["cards"], *new][-CARDS:]
    return len(new)


# ---------------------------------------------------------------- the morning walk

def spoken_day(stamp, today):
    try:
        day = date.fromisoformat(str(stamp)[:10])
    except ValueError:
        return ""
    ago = (today - day).days
    if ago in (0, 1):
        return "today" if ago == 0 else "yesterday"
    return f"{day:%B} {day.day}"


def money_words(cents):
    return f"${cents / 100:,.0f}" if cents % 100 == 0 else f"${cents / 100:,.2f}"


def _plain(text):
    """A title as it can be read aloud: no emoji or hashtags."""
    text = re.sub(r"#\S+", "", str(text))
    return " ".join(re.sub(r"[^\w\s'’.,!?$%:&+-]", "", text).split())[:60].rstrip(" .,:")


def _n(count, one, many=""):
    return f"{count:,} {one if count == 1 else many or one + 's'}"


def walk(today, facts):
    """The morning walk: where to stand, and what is said there. Every line comes from `facts`."""
    stops = [{"at": "library", "say": f"Good morning, sir. The library holds {_n(facts['lessons'], 'lesson')}."}]

    def stop(at, say):
        stops.append({"at": at, "say": say})

    studied = spoken_day(facts["studied"], today)
    stop("research", f"The Observatory. Its last study was {studied}." if studied else "The Observatory has not studied yet.")
    stop("studio", f"Film studio. {facts['films']}" if facts["films"] else "Film studio. Nothing new from the team.")
    if facts["recordings"]:
        waiting = facts["waiting"]
        tail = f" {waiting} {'is' if waiting == 1 else 'are'} waiting for your check-off." if waiting else ""
        stop("clips", f"Clip workshop. {_n(facts['clips'], 'clip')} made so far.{tail}")
    else:
        stop("clips", "Clip workshop. No recordings yet.")
    pitch = facts.get("pitch")
    if pitch and pitch["leads"]:
        tail = f" {_n(pitch['due'], 'follow-up')} due." if pitch["due"] else ""
        tail += f" {_n(pitch['replied'], 'reply', 'replies')} waiting for sample clips." if pitch["replied"] else ""
        stop("pitch", f"Pitch office. {_n(pitch['leads'], 'creator')} on the list.{tail}")
    elif pitch is not None:
        stop("pitch", "Pitch office. No creators on the list yet.")
    stop("scores", f"Score tower. {_n(facts['bets'], 'guess', 'guesses')} made and "
                   f"{_n(facts['hits'], 'hit')} studied.")
    reported = spoken_day(facts["report"], today)
    unheard = " You have not heard it yet." if facts["unheard"] else ""
    stop("hall", f"Board hall. The last report was {reported}.{unheard}" if reported else "Board hall. No report yet.")
    if facts.get("brain") is not None:
        stop("brain", f"Brain tower. {facts['brain']}" if facts["brain"] else "Brain tower. It has not written a thought yet.")
    built = facts["tower"]
    if built:
        stop("tower", f"The {built['name']} tower. {money_words(built['saved_cents'])} of "
                      f"{money_words(built['target_cents'])} saved, {built['percent']} percent.")
    won = facts["trophies"]
    if won["count"]:
        top = _plain(won["best"][0]["title"])
        stop("trophy", f"Trophy room. {_n(won['count'], 'video')} posted. The most watched has "
                       f"{_n(won['best'][0]['views'], 'view')}{': ' + top if top else ''}.")
    foe = facts["boss"]
    stop("boss", f"{foe['name']} has {foe['health']} of {foe['max']} health left." if foe["health"]
         else f"{foe['name']} is beaten for this week. Well done, sir.")
    needs_you = facts["needs"]
    stop("library", f"That is the walk. {_n(needs_you, 'thing')} need{'s' if needs_you == 1 else ''} you."
         if needs_you else "That is the walk. Nothing needs you right now.")
    return stops
