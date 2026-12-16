"""Autopilot: the things that keep Jarvis's automatic work safe, visible and pointed at the owner's goals.

Pure functions. jarvis.py decides where the files live and when these run. What it is built from, and why:

  * A pause switch and a plain activity log. Agent-safety guidance keeps asking for the same two things: a stop control
    that sits outside the automation itself, and a record of every action it took that the owner can read.
  * A health list and a nightly backup, so a full disk, a lost sign-in or a bad write is noticed before it costs a day.
  * A streak, a follower pace and a weekly review, taken from the owner's own numbers, because posting every day is the
    most consistent growth signal in the gaming-clip guides, and a goal that is visible gets kept.
  * "What is working" is read from the owner's own posts, with the sample size said out loud, since the public advice
    on hashtags and posting times disagrees with itself and the owner's own results are the one trustworthy source.
"""
import re
import shutil
import statistics
from datetime import date, datetime, timedelta
from pathlib import Path

MAX_LOG = 200
KEEP_BACKUPS = 7
MILESTONES = (500, 1000, 2500, 5000, 10000, 25000, 50000, 100000)
LOW_DISK_GB = 15
NUDGE_HOURS = 4          # a clip in the TikTok inbox this long gets a reminder
SKIP_WORDS = ("key", "secret", "token", "backup")   # never copied into a backup


# ---------------------------------------------------------------- pause and log
def paused(raw):
    return bool(isinstance(raw, dict) and raw.get("paused") is True)


def log_add(log, kind, text, now=None):
    now = now or datetime.now()
    entry = {"at": now.isoformat(timespec="seconds"), "kind": str(kind)[:20], "text": " ".join(str(text).split())[:200]}
    return [entry, *(log if isinstance(log, list) else [])][:MAX_LOG]


def log_view(log, limit=30):
    out = []
    for item in (log if isinstance(log, list) else [])[:limit]:
        if isinstance(item, dict) and item.get("at") and item.get("text"):
            out.append({"at": item["at"], "kind": item.get("kind", ""), "text": item["text"]})
    return out


# ---------------------------------------------------------------- the streak and the goal
def day_counts(times):
    counts = {}
    for t in times:
        counts[t.date()] = counts.get(t.date(), 0) + 1
    return counts


def streak(counts, goal, today):
    """Days in a row that reached the goal, now and best ever. Today does not break it until the day is over."""
    day, now = today, 0
    if counts.get(day, 0) < goal:
        day -= timedelta(days=1)
    while counts.get(day, 0) >= goal:
        now += 1
        day -= timedelta(days=1)
    best = run = 0
    last = None
    for d in sorted(k for k, v in counts.items() if v >= goal):
        run = run + 1 if last is not None and d - last == timedelta(days=1) else 1
        best = max(best, run)
        last = d
    return {"now": now, "best": best}


def week_bars(counts, goal, today):
    """The last seven days, oldest first, for a small bar row."""
    return [{"day": (today - timedelta(days=i)).strftime("%a"), "count": counts.get(today - timedelta(days=i), 0),
             "hit": counts.get(today - timedelta(days=i), 0) >= goal} for i in range(6, -1, -1)]


# ---------------------------------------------------------------- followers
def next_milestone(followers):
    for m in MILESTONES:
        if followers < m:
            return m
    return (followers // 100000 + 1) * 100000


def pace(history, today):
    """Followers now, followers a day, and when the next round number lands at that pace."""
    rows = []
    for key, row in (history.items() if isinstance(history, dict) else []):
        try:
            rows.append((date.fromisoformat(key), int(row.get("followers"))))
        except (TypeError, ValueError):
            continue
    rows.sort()
    if not rows:
        return None
    now = rows[-1][1]
    goal = next_milestone(now)
    out = {"followers": now, "goal": goal, "per_day": None, "eta": "", "days": None}
    recent = [r for r in rows if (rows[-1][0] - r[0]).days <= 14]
    span = (recent[-1][0] - recent[0][0]).days
    if span >= 1:
        per_day = (recent[-1][1] - recent[0][1]) / span
        out["per_day"] = round(per_day, 1)
        if per_day > 0:
            days = int((goal - now) / per_day) + 1
            out["days"] = days
            out["eta"] = (today + timedelta(days=days)).isoformat()
    return out


# ---------------------------------------------------------------- the week
def week(drafts, sends, accounts, today):
    """What happened in the last seven days, in counts."""
    start = today - timedelta(days=6)
    made = 0
    for d in drafts:
        try:
            made += date.fromisoformat(d.get("added", "")) >= start
        except ValueError:
            pass
    sent = sum(start <= t.date() <= today for t in sends)
    gained = views = 0
    for a in accounts:
        rows = a.get("history") or {}
        have = sorted(k for k in rows if k >= start.isoformat())
        before = sorted(k for k in rows if k < start.isoformat())
        if not have:
            continue
        base = rows[before[-1]] if before else rows[have[0]]
        gained += (rows[have[-1]].get("followers") or 0) - (base.get("followers") or 0)
        views += (rows[have[-1]].get("views") or 0) - (base.get("views") or 0)
    return {"made": made, "sent": sent, "followers": gained, "views": views}


# ---------------------------------------------------------------- what is working
def tags(title):
    return {t.lower() for t in re.findall(r"#(\w+)", title or "")}


def working(posts):
    """Plain findings from the owner's own posts. Uses medians, so one huge post cannot skew a finding, and says how few
    posts it is based on."""
    posts = [p for p in posts if isinstance(p.get("views"), int)]
    if len(posts) < 5:
        return {"n": len(posts), "lines": ["Not enough posts yet to say what works. Jarvis needs at least 5."], "top": []}
    typical = statistics.median(p["views"] for p in posts)
    ranked = sorted(posts, key=lambda p: -p["views"])
    mid = lambda group: round(statistics.median(group))  # noqa: E731
    lines = []
    by_tag = {}
    for p in posts:
        for t in tags(p.get("title", "")):
            by_tag.setdefault(t, []).append(p["views"])
    common = {t: v for t, v in by_tag.items() if len(v) >= 3 and t not in ("fyp", "foryou", "foryoupage", "viral")}
    if common:
        best = max(common, key=lambda t: statistics.median(common[t]))
        lines.append(f"Posts tagged #{best} get a median of {mid(common[best]):,} views over {len(common[best])} posts, "
                     f"against {round(typical):,} for all your posts.")
    asking = [p["views"] for p in posts if "?" in p.get("title", "")]
    if len(asking) >= 3 and len(asking) < len(posts) - 2:
        rest = [p["views"] for p in posts if "?" not in p.get("title", "")]
        lines.append(f"Titles that ask a question: median {mid(asking):,} views. Others: {mid(rest):,}.")
    bare = lambda p: len(re.sub(r"#\w+", "", p.get("title", "")).strip())  # noqa: E731
    short = [p["views"] for p in posts if bare(p) <= 25]
    long_ = [p["views"] for p in posts if bare(p) > 25]
    if len(short) >= 3 and len(long_) >= 3:
        lines.append(f"Short titles (25 letters or fewer): median {mid(short):,} views. Longer ones: {mid(long_):,}.")
    top = ranked[0]
    if typical:
        lines.append(f"Your best post got {round(top['views'] / typical):,} times a typical post's views, so one hit can "
                     "hide how the rest do.")
    lines.append(f"Based on {len(posts)} posts. A small sample, so treat it as a hint, not a rule.")
    return {"n": len(posts), "lines": lines,
            "top": [{"title": p.get("title", "")[:80], "views": p["views"], "likes": p.get("likes", 0), "url": p.get("url", "")}
                    for p in ranked[:3]]}


# ---------------------------------------------------------------- health
def health(free_gb, has_ffmpeg, signed_in, last_backup, autopost_error, paused_now, now=None):
    now = now or datetime.now()
    items = []

    def row(label, ok, detail, fix=""):
        items.append({"label": label, "ok": ok, "detail": detail, "fix": fix})

    row("Disk space", free_gb is None or free_gb >= LOW_DISK_GB,
        "unknown" if free_gb is None else f"{free_gb:.0f} GB free",
        f"Under {LOW_DISK_GB} GB left. Clear some space before clips stop rendering.")
    row("Video tool (ffmpeg)", has_ffmpeg, "found" if has_ffmpeg else "missing", "Clips cannot be cut without ffmpeg.")
    row("TikTok sign-in", signed_in, "signed in" if signed_in else "not signed in", "Connect TikTok on the Social page.")
    if last_backup:
        age = (now - last_backup).days
        row("Backup", age <= 2, f"{age} day{'s' if age != 1 else ''} old" if age else "today", "Press Back up now.")
    else:
        row("Backup", False, "none yet", "Press Back up now.")
    row("Auto-send", not autopost_error, "no errors" if not autopost_error else autopost_error[:120], "")
    row("Automation", not paused_now, "running" if not paused_now else "paused by you", "Press Resume when you are ready.")
    return items


# ---------------------------------------------------------------- backup
def backup(data_dir, today, keep=KEEP_BACKUPS):
    """Copy the data files into backups/<day>/ and drop the old ones. Secrets are left out. Returns the file count."""
    data_dir = Path(data_dir)
    target = data_dir / "backups" / today.isoformat()
    target.mkdir(parents=True, exist_ok=True)
    count = 0
    for f in data_dir.glob("*.json"):
        if any(w in f.name.lower() for w in SKIP_WORDS):
            continue
        shutil.copy2(f, target / f.name)
        count += 1
    days = sorted(p for p in (data_dir / "backups").iterdir() if p.is_dir())
    for old in days[:-keep] if keep else []:
        shutil.rmtree(old, ignore_errors=True)
    return count


def last_backup(data_dir):
    root = Path(data_dir) / "backups"
    try:
        days = sorted(p.name for p in root.iterdir() if p.is_dir())
    except OSError:
        return None
    for name in reversed(days):
        try:
            return datetime.fromisoformat(name)
        except ValueError:
            continue
    return None


# ---------------------------------------------------------------- the inbox reminder
def stale_inbox(drafts, now, hours=NUDGE_HOURS):
    """Clips that have sat in the TikTok inbox for hours without a post."""
    count = 0
    for d in drafts:
        send = d.get("sends", {}).get("tiktok") or {}
        if send.get("state") == "in_inbox" and d.get("status") != "posted":
            try:
                count += now - datetime.fromisoformat(send.get("at", "")) >= timedelta(hours=hours)
            except ValueError:
                pass
    return count
