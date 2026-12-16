"""Road to $10K: the owner's goal of earning $10,000 with Jarvis by the end of 2027, and the ways to get there.

Pure functions. jarvis.py reads the entries and saves the settings. What counts toward the goal is only money the owner
has logged themselves: revenue in the Revenue ledger, and income in My Money (the tip jar and anything else logged as
income). Jarvis never moves or holds money.

The idea cards are written from research done on 2026-12-11. The numbers on them are public figures with their source
named, and every card says plainly what is not known. Nothing here promises an income.
"""
from datetime import date, timedelta

GOAL_CENTS = 1_000_000
START = "2026-12-11"
DEADLINE = "2027-12-31"
MILESTONES = (10_000, 50_000, 100_000, 250_000, 500_000, 750_000, 1_000_000)
STATUSES = ("idea", "started", "earning", "dropped")

# Best first. "reality" is the honest number; "first" is the smallest real step.
IDEAS = [
    {"id": "repurpose", "name": "Clips for other creators",
     "why": "Jarvis already cuts long recordings into 25 to 30 second vertical clips with titles. Podcasters, streamers and coaches "
            "pay for exactly that and rarely have time to do it. It is the quickest route to real money because it sells a "
            "skill you already have, not an audience you have to build first.",
     "reality": "Clipping retainers are advertised at about $500 to $2,000 a month per client, and freelance podcast production "
                "at $500 to $2,500 a month. Those prices come from agencies selling the service, so they are asking prices, "
                "not what people earn. Test it: offer 3 free clips, then a monthly price.",
     "first": "Pick 5 small creators whose long videos have no clips, cut 3 clips from each, and send them. Ask for a monthly price after.",
     "ten_k": "For example 5 clients at $500 a month for 4 months."},
    {"id": "kit", "name": "A Roblox story-short kit",
     "why": "You hold a tested method for the narrated Roblox 'In this town' shorts: what goes viral, how to build the scenes, "
            "voice, captions, and the fixes for the problems. A fillable kit or swipe file of prompts, templates and checklists "
            "is the kind of low-price digital product that 2026 guides say sells better than a long e-book.",
     "reality": "Honest odds are low. One modelled dataset puts the typical Gumroad creator near $72 a month, and Etsy estimates "
                "run from about $1,800 to $10,000 a year for a typical shop. Both are heavily skewed to a few sellers and none "
                "are audited. It needs an audience: your Roblox videos are where it gets found.",
     "first": "Turn the skill into a 10 page PDF kit and a $15 listing. Put the link in the bio of the Roblox videos.",
     "ten_k": "About 670 sales at $15."},
    {"id": "setup", "name": "Set up a personal AI dashboard for someone",
     "why": "Jarvis itself is the proof. Friends, small business owners and students pay for someone to set up their mail, calendar, "
            "money tracking and a voice helper once, the way people pay for a custom PC build. You do it once, charge once, "
            "and they keep it running.",
     "reality": "Pure service work, paid by your time. Small-business automation is advertised at $500 to $1,500 a month, but one "
                "beginner review worked out about $15.73 an hour after tools and taxes. Start with friends at a low price. The "
                "friends edition in the notes is the product version of this.",
     "first": "Offer one friend a free setup in exchange for a written review. Time how long it takes.",
     "ten_k": "20 setups at $500."},
    {"id": "bridge", "name": "Your own Roblox game",
     "why": "Each video you make for the game is also an ad for it. Roblox pays creators in Robux, which turns into dollars at "
            "$0.0038 each, or $0.0054 on spending by US players over 18 in games that use R15 avatars (as of 2026).",
     "reality": "$10,000 is about 2.6 million Robux at the standard rate. One report puts the median creator at only about "
                "$1,500 a year, with the top few taking most of the money. A good side stream, a poor main plan.",
     "first": "Check the game's page for Robux earned last month. That number decides if it is worth more of your time.",
     "ten_k": "About 2.6 million Robux earned in total."},
    {"id": "rewards", "name": "TikTok Creator Rewards",
     "why": "Once an account has 10,000 followers and 100,000 views in 30 days, videos over a minute long pay per view.",
     "reality": "Reported pay is $0.40 to $1.00 per 1,000 qualified views, so 100,000 views is about $40 to $100. Your account is "
                "at 427 followers. A bonus later, not a way to reach $10,000.",
     "first": "Nothing yet. Keep posting. Your best post (291,600 views) shows one hit can come from any video.",
     "ten_k": "Not realistic alone."},
]


# Patterns the FTC's "Operation AI Comply" cases keep finding. Shown on the Road page so none of it gets bought by accident.
AVOID = [
    "Any course or program that promises income, or passive income on autopilot.",
    "Paying a fee before there is any revenue, especially for a done-for-you store or AI business.",
    "Testimonials with big screenshots and no way to check them.",
    "Anything that needs your card, bank or Social Security number to start earning.",
]


def earned(funds_entries, money_entries):
    """Every dated sum of money earned, as (date, cents, source)."""
    out = []
    for e in funds_entries or []:
        if e.get("kind") == "revenue" and e.get("amount_cents", 0) > 0:
            out.append((e["date"], e["amount_cents"], "missions"))
    for e in money_entries or []:
        if e.get("kind") == "income" and e.get("amount_cents", 0) > 0:
            out.append((e["date"], e["amount_cents"], "income"))
    return sorted(out)


IDEA_IDS = {i["id"] for i in IDEAS}
TIME_DAYS = 30


def add_time(cfg, idea_id, minutes, day, today):
    """Log time spent on one idea. Minutes, not hours, so 'I spent 45 minutes' is exact."""
    if idea_id not in IDEA_IDS:
        raise ValueError("Choose which idea the time went on.")
    if not isinstance(minutes, int) or not 1 <= minutes <= 1440:
        raise ValueError("Minutes should be a whole number from 1 to 1440.")
    day = day or today.isoformat()
    try:
        if date.fromisoformat(day) > today:
            raise ValueError("That day has not happened yet.")
    except TypeError:
        raise ValueError("That is not a date.") from None
    cfg = settings(cfg)
    cfg["hours"] = [*cfg["hours"], {"date": day, "idea": idea_id, "minutes": minutes}][-400:]
    return cfg


def per_hour(sums, cfg, today, days=TIME_DAYS):
    """What the last `days` days earned for the time put in. None until at least one hour is logged."""
    since = (today - timedelta(days=days - 1)).isoformat()
    minutes = sum(h["minutes"] for h in settings(cfg)["hours"] if h["date"] >= since)
    cents = sum(c for d, c, _ in sums if d >= since)
    return {"minutes": minutes, "cents": cents, "per_hour_cents": round(cents * 60 / minutes) if minutes >= 60 else None,
            "days": days}


def settings(raw):
    raw = raw if isinstance(raw, dict) else {}
    try:
        goal = max(10_000, int(raw.get("goal_cents", GOAL_CENTS)))
    except (TypeError, ValueError):
        goal = GOAL_CENTS
    ideas = {k: v for k, v in (raw.get("ideas") or {}).items() if v in STATUSES}
    hours = [h for h in (raw.get("hours") or []) if isinstance(h, dict) and isinstance(h.get("minutes"), int) and h.get("idea") in IDEA_IDS]
    return {"goal_cents": goal, "start": raw.get("start", START), "deadline": raw.get("deadline", DEADLINE), "ideas": ideas,
            "hours": hours[-400:]}


def _d(text, fallback):
    try:
        return date.fromisoformat(text)
    except (TypeError, ValueError):
        return date.fromisoformat(fallback)


def view(sums, cfg, today):
    cfg = settings(cfg)
    start, deadline = _d(cfg["start"], START), _d(cfg["deadline"], DEADLINE)
    goal = cfg["goal_cents"]
    total = sum(c for _, c, _ in sums)
    by_source = {"missions": 0, "income": 0}
    for _, c, s in sums:
        by_source[s] += c
    days_total = max(1, (deadline - start).days)
    days_left = max(0, (deadline - today).days)
    elapsed = min(days_total, max(0, (today - start).days))
    on_track = goal * elapsed // days_total            # where a straight line would be today
    remaining = max(0, goal - total)
    per_month_needed = round(remaining / max(1, days_left) * 30.4) if days_left else remaining
    # Pace over the whole stretch so far, not just the best week.
    per_day = total / max(1, elapsed) if elapsed else 0
    # Too early to guess from a few days of money: one tip on day one would promise a fortune.
    projected = round(total + per_day * days_left) if elapsed >= 14 else None

    running, series, dates = 0, [], {}
    for d, c, _ in sums:
        running += c
        dates[d] = running
    day = start
    last = 0
    while day <= min(today, deadline):
        last = dates.get(day.isoformat(), last)
        series.append({"date": day.isoformat(), "cents": last})
        day += timedelta(days=1)
    if len(series) > 120:  # thin a long run for the chart
        step = len(series) // 120 + 1
        series = series[::step] + ([series[-1]] if series[-1] not in series[::step] else [])

    running = 0
    reached = {}
    for d, c, _ in sums:
        running += c
        for m in MILESTONES:
            if m not in reached and running >= m:
                reached[m] = d
    marks = [{"cents": m, "reached": reached.get(m, "")} for m in MILESTONES if m <= goal]
    next_mark = next((m["cents"] for m in marks if not m["reached"]), goal)

    statuses = cfg["ideas"]
    ideas = [{**i, "status": statuses.get(i["id"], "idea")} for i in IDEAS]
    focus = next((i for i in ideas if i["status"] in ("idea", "started")), None)
    if focus and focus["status"] == "idea":
        move = f"This week: {focus['first']}"
    elif focus:
        move = f"Keep going on “{focus['name']}”. Log what it earns in Revenue so it shows here."
    else:
        move = "Every idea is earning or dropped. Pick the next thing to try."
    status = "on" if total >= on_track else "behind"
    return {"goal": goal, "total": total, "percent": min(100, round(total * 100 / goal, 1)), "sources": by_source,
            "days_left": days_left, "on_track": on_track, "gap": abs(total - on_track), "status": status,
            "per_month_needed": per_month_needed, "projected": projected, "series": series,
            "start": start.isoformat(), "deadline": deadline.isoformat(), "milestones": marks, "next_mark": next_mark,
            "ideas": ideas, "move": move, "count": len(sums), "avoid": AVOID,
            "time": per_hour(sums, cfg, today)}


def set_status(cfg, idea_id, status):
    if idea_id not in {i["id"] for i in IDEAS}:
        raise ValueError("Unknown idea.")
    if status not in STATUSES:
        raise ValueError("Choose idea, started, earning or dropped.")
    cfg = settings(cfg)
    cfg["ideas"][idea_id] = status
    return cfg
