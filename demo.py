"""Jarvis demo: the whole app, running on a made-up person's data.

    python demo.py            # seeds ./demo-data and opens Jarvis at http://localhost:8765

Everything here is invented ("Sam", two pretend accounts, pretend creators). Nothing is read from your PC,
nothing is sent anywhere, no AI is connected, and every outward action is a practice run. The demo data is
rebuilt from scratch on every start, so click anything you like.

The seeder is plain data: `build(data_dir, vault_dir, today)` writes the same files the real app writes.
"""
import json
import os
import shutil
import socket
import sys
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent

SAM = "Sam"
CLIP = ROOT / "assets" / "demo-clip.mp4"  # a 4-second made-up gradient, so the video player has something to play
PITCH = ("Hi {name}, I watched {detail} and the middle five minutes would make a great short. I cut long videos into "
         "vertical clips for TikTok, Shorts and Reels. Happy to make three free samples from your latest upload so you can "
         "judge for yourself. No pressure either way. Thanks, Sam")


def _write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=1, ensure_ascii=False), encoding="utf-8")


def _note(vault, name, text):
    path = vault / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text.strip() + "\n", encoding="utf-8")


def build(data, vault, today=None):
    """Write every data file and vault note for the demo. Safe to call on an empty folder."""
    today = today or date.today()
    ago = lambda n: (today - timedelta(days=n)).isoformat()
    stamp = lambda n, hm="09:30": f"{ago(n)}T{hm}"
    data, vault = Path(data), Path(vault)
    data.mkdir(parents=True, exist_ok=True)

    import crew
    import memory
    memory.ensure(vault)
    crew.ensure(vault, today)

    # ------------------------------------------------------------ the vault (Jarvis's memory notes)
    _note(vault, "Memory/Rules.md", f"""
# Rules
- Keep spoken briefings under a minute.
- Never send an email, post a video or spend money without asking me first.
- Skip promo emails and newsletters in the briefing.
- Say "I am not sure" instead of guessing.
""")
    _note(vault, "Memory/Priorities.md", """
# Priorities
1. Land the first paying clip client (the Pitch desk has three warm leads).
2. Post three Shorts a day on the two accounts, only after I approve each one.
3. Keep the monthly budget under $1,200.
""")
    _note(vault, "About Me.md", f"""
# About {SAM}
{SAM} is a made-up person for the Jarvis demo. Works part time, edits short videos on the side, plays tactical shooters,
and is saving $5,000 for a better PC. Prefers short answers and plain words.
""")
    _note(vault, "Memory/Remembered.md", """
# Remembered
- 2026-12-02 Prefers a morning briefing at 8:30 and a short one at night.
- 2026-12-05 The best posting window for the clip account is 6 to 9 pm.
- 2026-12-09 Never schedule anything on Sunday mornings.
""")
    _note(vault, f"Journal/{ago(1)}.md", "Quiet day. Cut two clips, answered one creator, paid the phone bill.")
    _note(vault, f"Gazette/{ago(1)}.md", "# The Jarvis Gazette (sample)\n\nOne move today: send the three sample clips to the creator who replied.")
    _note(vault, f"Brain/Journal/{ago(1)}.md", "Noticed the clip account grows on posts under 25 seconds. Suggested a test.")
    _note(vault, "Missions/Short Films/Scripts/The Night Shift Cat.md", """
# The Night Shift Cat
Hook: a convenience store clerk realises the cat has been working the register for a week.
[0:00] (Door chime. Clerk, tired.) "In this town, the night shift has a manager."
[0:08] (Cat stamps a receipt.) "Nobody hired him. Nobody dares fire him."
[0:20] (Cat points at a customer's missing item.) "He knows what you forgot."
""")
    kit_titles = ["What makes these shorts work", "Staging the story", "Building the place"]
    for index, title in enumerate(kit_titles):
        _note(vault, f"Kit/{index + 1:02d} - {title}.md", f"""
# {title}
*Demo chapter. In the real app the Story press drafts these one a day from open reference notes.*

You will be able to make a clear, quick story short after this chapter.

## The idea
Open on the problem in the first second. One place, a few people, one clear change. Cut anything that does not
move the story.

## Check before you move on
- Does the first line make someone ask a question?
- Could the story be told with the sound off?
""")

    # ------------------------------------------------------------ money
    ids = lambda p, n: f"{p}{n:02d}"
    entries = []
    for n, (kind, label, cents, category) in enumerate([
        ("income", "Clip edit for a podcast creator", 12000, "self"),
        ("income", "Weekend shift tips", 18250, "tips"),
        ("income", "Thumbnail pack", 4500, "self"),
        ("spending", "Groceries", 6420, "Food"),
        ("spending", "Takeout night", 2380, "Food"),
        ("spending", "Gas", 4100, "Transport"),
        ("spending", "Games subscription", 1499, "Fun"),
        ("spending", "Phone bill", 4500, "Other"),
        ("spending", "Coffee beans", 1650, "Food"),
        ("spending", "Movie night", 2800, "Fun"),
        ("spending", "Bus pass", 3200, "Transport"),
    ]):
        entry = {"kind": kind, "date": ago(n * 2 + 1), "amount_cents": cents, "label": label,
                 "account_id": "acct-main", "id": ids("e", n)}
        if kind == "spending":
            entry.update(category=category, business=False)
        else:
            entry["type"] = category
        entries.append(entry)
    _write(data / "money.json", {
        "accounts": [{"name": "Everyday account", "type": "checking", "balance_cents": 184230, "id": "acct-main"},
                     {"name": "PC fund", "type": "checking", "balance_cents": 92000, "id": "acct-pc"}],
        "entries": entries, "budgets": [],
        "goals": [{"name": "A better PC", "target_cents": 500000, "saved_cents": 92000, "id": "goal-pc"}],
        "bills": [{"name": "Phone", "amount_cents": 4500, "due_day": 18, "subscription": False, "paid_month": "", "id": "bill-phone"},
                  {"name": "Games subscription", "amount_cents": 1499, "due_day": 22, "subscription": True, "paid_month": "", "id": "bill-games"},
                  {"name": "Rent share", "amount_cents": 45000, "due_day": 1, "subscription": False, "paid_month": today.strftime("%Y-%m"), "id": "bill-rent"}],
        "notes": {}, "history": {today.strftime("%Y-%m"): 34660}, "tax": {},
        "wallets": [{"name": "Demo wallet", "chain": "eth", "address": "0x0000000000000000000000000000000000000000",
                     "id": "wallet-demo", "amount": "0.25", "price": "2000", "value_cents": 50000, "checked": stamp(0)}],
        "goal_log": [{"date": ago(4), "goal_id": "goal-pc", "cents": 12000, "from": "Clip edit for a podcast creator"}],
    })

    # ------------------------------------------------------------ social: two pretend accounts
    def account(aid, platform, name, handle, followers, views, posts):
        history = {ago(6 - i): {"followers": followers - (6 - i) * 14, "views": views - (6 - i) * 900,
                                "likes": views // 12, "videos": len(posts)} for i in range(7)}
        return {"id": aid, "platform": platform, "name": name, "handle": handle, "added": ago(30), "source": "public",
                "stats": {"followers": followers, "following": 40, "likes": views // 12, "videos": len(posts), "views": views},
                "analytics": None, "history": history, "updated": stamp(0, "08:00"), "error": "",
                "posts": posts}

    def posts(prefix, titles, base):
        return [{"title": t, "url": f"https://example.com/{prefix}/{i}", "date": ago(i * 2 + 1),
                 "views": int(base * (1.6 if i in (2, 7) else 1) * (1 - i * 0.03)), "likes": int(base * 0.09),
                 "comments": int(base * 0.004), "shares": int(base * 0.006)} for i, t in enumerate(titles)]

    clip_titles = ["Patience beats aim: match point ace", "He never saw the drone", "1v3 clutch with 4 seconds left",
                   "The quietest defuse of the night", "Wall bang from a place nobody checks", "Entry that broke the whole round",
                   "Why you never peek that door", "Overtime, last bullet", "The fake plant that won it"]
    story_titles = ["The night shift cat", "In this town, nobody leaves the diner", "The mayor's secret door",
                    "Famous bodyguard vs the goose", "The bakery that opens at 3 am", "The lost-and-found that finds you"]
    _write(data / "social.json", {
        "accounts": [account("acct-clips", "tiktok", "Sam Clips", "sam.clips", 3140, 182000, posts("clips", clip_titles, 2100)),
                     account("acct-town", "youtube", "Tiny Town Tales", "tinytowntales", 880, 41000, posts("town", story_titles, 900))],
        "drafts": [{"id": f"draft{i}", "title": t, "platforms": ["tiktok", "youtube"],
                    "caption": f"{t} #shorts #gaming", "file": str(CLIP), "added": ago(i), "status": "", "category": "Gameplay"}
                   for i, t in enumerate(["The fake plant that won it", "Defuse with one second left", "Round 12 reads"])],
    })

    # ------------------------------------------------------------ clips (cut from recordings; no media in the demo)
    jobs = []
    for i, (name, game, title, secs) in enumerate([
            ("ranked-night-1.mp4", "Tactical shooter", "Defuse with one second left", 27),
            ("ranked-night-2.mp4", "Tactical shooter", "The fake plant that won it", 25),
            ("scrims-sunday.mp4", "Tactical shooter", "Round 12 reads", 29)]):
        jobs.append({"id": f"job{i}", "path": f"demo/{name}", "name": name, "game": game, "status": "done", "step": "", "error": "",
                     "clips": [{"file": str(CLIP), "title": title, "caption": f"{title} #shorts", "why": "Three kills in eight seconds",
                                "seconds": secs, "score": 0.82 - i * 0.07, "draft": f"draft{i}"}],
                     "tries": 1, "added": stamp(i + 1, "20:10")})
    _write(data / "clips.json", {"jobs": jobs, "seen": [], "gamertag": "SamDemo"})
    _write(data / "quest.json", {"cards": [
        {"id": f"card{i}", "title": t, "why": w, "seconds": s, "score": sc, "rarity": r, "game": "Tactical shooter",
         "date": ago(i), "draft": f"draft{i}"} for i, (t, w, s, sc, r) in enumerate([
            ("Defuse with one second left", "Triple kill then a clutch defuse", 27, 0.82, "epic"),
            ("The fake plant that won it", "Fast read, loud finish", 25, 0.75, "rare"),
            ("Round 12 reads", "Calm prediction chain", 29, 0.68, "rare")])], "beaten": []})
    _write(data / "autopost.json", {"on": False, "per_day": 3, "gap_hours": 2.5, "from_hour": 9, "to_hour": 22})

    # ------------------------------------------------------------ the Pitch desk (pretend creators)
    leads = []
    for n, (name, where, stage, note, samples) in enumerate([
            ("Podcast Pete (pretend)", "YouTube", "replied", "70-minute interviews, latest: Why small shops win", 0),
            ("Garden Gabby (pretend)", "YouTube", "pitched", "25-minute garden walkthroughs, latest: Spring bulbs", 0),
            ("Chess Chloe (pretend)", "YouTube", "found", "40-minute chess lessons, latest: The Italian trap", 0),
            ("Retro Rick (pretend)", "YouTube", "trial", "55-minute retro console reviews", 3),
            ("Budget Bella (pretend)", "YouTube", "client", "30-minute money talks", 3)]):
        leads.append({"id": f"lead{n}", "name": name, "where": where, "link": f"https://example.com/creator/{n}", "note": note,
                      "stage": stage, "added": ago(12 - n), "pitched": ago(8 - n) if stage != "found" else "",
                      "follow_up": ago(-2) if stage == "pitched" else "", "follows": 0, "samples": samples,
                      "draft": PITCH.format(name=name.split(" (")[0], detail=f'"{note.split("latest: ")[-1]}"' if "latest: " in note else "your latest episode") if stage != "found" else "",
                      "sample": {}, "log": []})
    _write(data / "pitch.json", {
        "leads": leads, "offer": "I turn long videos into short vertical clips for TikTok, Shorts and Reels.",
        "price": "$149 a month for 8 clips", "plans": [""], "seq": 5})
    _write(data / "services.json", {"offers": {
        "clips": {"price": "", "status": "selling", "done": ["samples", "proposal"]},
        "setup": {"price": "Example: $150, once", "status": "ready", "done": ["call"]}}})
    _write(data / "clients.json", {"pay_link": "", "clients": [
        {"id": "demo1", "name": "Garden Gabby (pretend)", "offer": "clips", "plan": "Starter: 8 clips a month", "amount_cents": 14900,
         "billing": "monthly", "status": "active", "owed": 8, "delivered": 5, "testimonial": "asked",
         "notes": "Likes short titles. Posts on Tuesdays.", "paid_on": ago(24), "start": ago(24), "renews": ago(-4)},
        {"id": "demo2", "name": "Retro Rick (pretend)", "offer": "clips", "plan": "Free trial: 3 clips", "amount_cents": 0,
         "billing": "monthly", "status": "trial", "owed": 3, "delivered": 3, "testimonial": "none", "notes": "", "paid_on": "",
         "start": ago(3), "renews": ""}]})
    trades = [{"id": str(i + 1), "date": ago(34 - i), "symbol": "DEMO", "pnl": -10000 if i % 7 == 6 else 1200, "fees": 100}
              for i in range(34)]
    _write(data / "trading.json", {"claim": {"who": "A friend (pretend)", "pct": 85, "note": "Says the bot wins 85% of its trades."},
                                   "flags": ["guaranteed", "screenshots"], "trades": trades, "seq": 34})
    _write(data / "prospects.json", {
        "found": [
            {"id": "yt-demo1", "name": "Woodshop Wendy (pretend)", "where": "YouTube", "link": "https://example.com/creator/w",
             "video": "https://example.com/watch/1", "title": "Building a workbench from scraps", "followers": 12400, "minutes": 28,
             "age": 6, "shorts": 1, "why": "12.4K followers, a 28-minute video 6 days ago, almost no Shorts, 9,800 views on it.", "found": ago(0)},
            {"id": "yt-demo2", "name": "Trail Tom (pretend)", "where": "YouTube", "link": "https://example.com/creator/t",
             "video": "https://example.com/watch/2", "title": "Three days on a hard trail", "followers": 5200, "minutes": 41,
             "age": 3, "shorts": 0, "why": "5.2K followers, a 41-minute video 3 days ago, no Shorts, 4,100 views on it.", "found": ago(0)}],
        "seen": [f"seen{i}" for i in range(60)], "blocked": [],
        "passed": {"too small": 9, "too big": 8, "not posting lately": 4, "already posts Shorts": 3},
        "q": 9, "last_run": ago(0), "runs": 5, "error": ""})

    # ------------------------------------------------------------ missions, learning, growth, board
    films = [("The Night Shift Cat", "A convenience store clerk learns the cat has been working the register.", "funny", "approved"),
             ("The Diner Nobody Leaves", "A diner where every customer has stayed for years.", "scary", "idea"),
             ("The Mayor's Secret Door", "A town hall door that only opens at midnight.", "story", "idea"),
             ("The Goose Bodyguard", "A famous bodyguard loses a staring contest.", "funny", "idea")]
    _write(data / "missions.json", {"films": {"items": [
        {"id": f"film{i}", "title": t, "hook": h, "tone": tone, "stage": stage,
         "script": "[0:00] (Hook line.)\n[0:10] (Twist.)\n[0:25] (Last line.)", "shots": "1. Close-up on the problem.\n2. Wide of the place.",
         "note": "", "created": ago(5 - i), "saved": "Missions/Short Films/Scripts/The Night Shift Cat.md" if i == 0 else ""}
        for i, (t, h, tone, stage) in enumerate(films)], "last_run": ago(1), "paused": []}})
    _write(data / "learning.json", {
        "tried_on": ago(1), "read": {"films": [], "roblox": []}, "rules": ["Open on the problem in the first second.",
                                                                         "Keep clips under 30 seconds.", "End on the payoff, never a recap."],
        "entries": [{"topic": "films", "date": ago(2), "findings": [
            {"text": "Short stories that open with the conflict keep viewers longer than ones that set the scene first.",
             "sources": [{"title": "Example article on hooks", "url": "https://example.com/hooks"}]}],
            "try": "Move the hook of the next script into the first sentence."}],
        "last_run": stamp(1), "breakdowns": [
            {"kind": "hit", "url": "https://example.com/watch/hit1", "title": "I lived in a store for 24 hours", "creator": "Pretend Creator",
             "views": 2100000, "days_old": 12, "seconds": 38, "date": ago(3), "hook": "A promise in the first 2 seconds.",
             "look": "Bright, one location, big captions.", "sound": "Fast voice, light music.", "idea": "A time-limited challenge in one place.",
             "beats": ["Promise", "First obstacle", "Escalation", "Twist", "Payoff"], "why": ["Clear promise", "Fast pace"], "make": "Try it with a cat."}],
        "studied": [], "recipe": {"date": ago(2), "patterns": ["Promise in 2 seconds", "One location", "Twist before the end"],
                                  "checklist": ["Hook in first line", "Under 30 seconds", "Captions on", "Payoff in the last 3 seconds"]},
        "tried_at": 0})
    _write(data / "growth.json", {
        "hits": [{"url": "https://example.com/clips/2", "account": "acct-clips", "title": "1v3 clutch with 4 seconds left",
                  "date": ago(4), "views": 6300, "usual": 2100, "why": ["Three times the usual views", "Short", "Ended on the payoff"],
                  "ideas": ["Post two more clutch clips this week."], "studied": ago(3)}],
        "bets": [{"draft": "draft0", "url": "", "account": "acct-clips", "title": "Defuse with one second left", "guess": 2400,
                  "why": "Clutch clips beat the usual by a lot.", "usual": 2100, "made": ago(1), "actual": None}],
        "wishes": []})
    _write(data / "board.json", {"reports": [
        {"date": ago(2), "text": f"Board report (demo). {SAM}'s clip account grew by 98 followers this week. Three new creators were found, one replied. "
                                 "Suggested next step: send the three sample clips to the creator who replied.", "heard": False}]})

    # ------------------------------------------------------------ brain, town, crew
    _write(data / "brain.json", {"beliefs": [
        {"id": f"b{i}", "topic": "films", "kind": "fact", "text": text, "said": [], "sources": [{"title": "Example source", "url": "https://example.com/source"}],
         "status": status, "why": "Checked against two other sources.", "proof": "- Example proof line.", "checks": 2,
         "checked": ago(1), "found": ago(6), "result": "", "score": ""}
        for i, (text, status) in enumerate([
            ("Videos under 30 seconds finish more often than longer ones.", "backed"),
            ("Captions placed in the middle of the screen are read first.", "backed"),
            ("Posting four times a day beats posting once a day for new accounts.", "unsure"),
            ("Reusing the same hook every time keeps viewers engaged.", "wrong")])],
        "test": None, "next": 5, "waiting_for": "", "account": "", "expect": "",
        "notes": ["The clip account grows when posts stay under 25 seconds.", "Story shorts do better when the first line is a question."],
        "clips": {"test": {}, "account": "", "expect": "", "waiting_for": ""}})
    _write(data / "cortex.json", {"level": "run", "asked": [], "thoughts": [
        {"date": ago(1), "journal": "A calm day. The clip account is ahead of its usual pace; one creator replied to the pitch.",
         "noticed": ["Short clips are beating long ones.", "One creator replied on the Pitch desk."],
         "actions": [{"do": "need", "text": "Send the three sample clips to the creator who replied."}],
         "lessons": ["Keep clips near 25 seconds."]}], "last_think": stamp(1, "07:00"), "needs": {}})
    _write(data / "town.json", {
        "notes": [{"id": "n1", "text": "Open every short on the problem, in the first second.", "kind": "lesson", "lane": "all", "date": ago(3)},
                  {"id": "n2", "text": "Never promise a price in a first pitch.", "kind": "lesson", "lane": "pitch", "date": ago(2)}],
        "visits": {h: {"at": stamp(0, "08:15"), "took": 3, "times": 5} for h in ("studio", "pitch", "clips", "press", "scout", "brain", "hall")},
        "next": 3})
    _write(data / "kit.json", {"done": {"what-goes-viral": ago(2), "direct-the-story": ago(1), "build-the-place": ago(0)},
                               "read": ["what-goes-viral"], "last": ago(0), "error": ""})
    _write(data / "sentry.json", {"told": {}, "checked": stamp(0, "08:00"), "rows": [
        {"label": "Video downloader", "ok": True, "detail": "yt-dlp is up to date", "fix": ""},
        {"label": "Video tools", "ok": True, "detail": "ffmpeg found", "fix": ""},
        {"label": "Social numbers", "ok": True, "detail": "both accounts fresh", "fix": ""},
        {"label": "Backups", "ok": True, "detail": "last backup today", "fix": ""}]})
    _write(data / "gazette.json", {"issues": [{"date": ago(0), "title": "Sample Gazette", "one_move": "Send the three sample clips to Podcast Pete.",
        "sections": [{"title": "Money", "lines": ["$342.50 earned this month.", "PC fund: 18% of the goal."]},
                     {"title": "Clips", "lines": ["Three clips are waiting for your check-off.", "The best one runs 27 seconds."]},
                     {"title": "Pitch", "lines": ["One creator replied.", "Two pitches are waiting on a follow-up."]},
                     {"title": "Crew", "lines": ["The Prospector found two new creators.", "The Story press wrote chapter 3."]},
                     {"title": "Next", "lines": ["Approve today's drafts.", "Read the kit chapters."]}]}]})

    # ------------------------------------------------------------ to-dos, activity, spending (plan use), pilot log
    needs = [("Send the three sample clips to Podcast Pete", "open", "from today's debrief"),
             ("Approve today's three drafts", "open", "autopilot"),
             ("Read kit chapter 3", "open", "brain"),
             ("Pay the phone bill", "done", "from today's debrief"),
             ("Cut the Sunday scrim recording", "done", "autopilot")]
    _write(data / "needs.json", [{"id": f"need{i}", "text": t, "source": s, "status": st, "added": ago(i), "until": "",
                                  "done_on": ago(0) if st == "done" else ""} for i, (t, st, s) in enumerate(needs)])
    _write(data / "activity.json", {ago(n): v for n, v in enumerate([9, 14, 6, 21, 17, 3, 12])})
    _write(data / "spend.json", {"days": {ago(n): {"Chat": {"runs": 6 + n, "weight": 0.4},
                                                   "Research and learning": {"runs": 12, "weight": 1.1},
                                                   "Missions": {"runs": 1, "weight": 0.05}} for n in range(5)}})
    kinds = [("pitch", "Drafted a pitch for Garden Gabby."), ("prospect", "Found 2 creators who fit."), ("kit", "Wrote kit chapter 3."),
             ("brain", "Hourly check: nothing needs you."), ("town", "The town read the library."), ("backup", "Backed up the data."),
             ("gazette", "Printed today's Gazette."), ("samples", "Made 3 sample clips for Podcast Pete."),
             ("reminder", "Reminded you about the phone bill.")]
    _write(data / "pilot_log.json", [{"at": stamp(n // 3, f"{8 + (n % 10):02d}:{(n * 7) % 60:02d}"), "kind": k, "text": t}
                                     for n, (k, t) in enumerate(kinds * 2)])
    _write(data / "covers.json", {"cap": 100, "log": []})
    _write(data / "actions.json", [{
        "id": "act1", "kind": "email", "fields": {"from": "sam@example.com", "to": "pete@example.com", "subject": "Three clips from your last episode",
        "body": "Hi Pete, here are three vertical clips I cut from your last episode. Happy to make more if they help."},
        "summary": "Email Podcast Pete the sample clips (practice mode: nothing is sent).", "warning": "", "status": "pending",
        "error": "", "created": stamp(0, "08:40"), "done": ""}])
    _write(data / "game.json", {"place": "", "universe": "", "name": "", "status": "private", "days": {}, "changes": []})
    _write(data / "settings.json", {"provider": "claude", "city": "Springfield", "priority": "Land the first clip client",
                                    "briefing_time": "08:30", "keys": {}, "emails": [], "links": []})
    _write(data / "history.json", [
        {"role": "user", "content": "What is on my plate today?"},
        {"role": "assistant", "content": "Good morning. This is the demo, so I am reading made-up data. "
                                         "Three clips are waiting for your approval, one creator replied to the pitch, and the phone bill is due on the 18th."}])
    return data


LOCAL = {"", "localhost", "127.0.0.1", "::1", "0.0.0.0"}


def block_network():
    """Make "nothing leaves this PC" true by construction: after this, any lookup or connection to a
    machine other than this one fails, whatever code asks for it. Returns a function that undoes it."""
    real_lookup, real_connect = socket.getaddrinfo, socket.create_connection

    def lookup(host, *args, **kwargs):
        if str(host or "").lower() not in LOCAL:
            raise socket.gaierror("The Jarvis demo does not use the network.")
        return real_lookup(host, *args, **kwargs)

    def connect(address, *args, **kwargs):
        if str(address[0] or "").lower() not in LOCAL:
            raise OSError("The Jarvis demo does not use the network.")
        return real_connect(address, *args, **kwargs)

    socket.getaddrinfo, socket.create_connection = lookup, connect

    def restore():
        socket.getaddrinfo, socket.create_connection = real_lookup, real_connect
    return restore


def main():
    keep = os.environ.get("JARVIS_DEMO_DIR")
    base = Path(keep) if keep else ROOT / "demo-data"
    if base.exists():
        shutil.rmtree(base, ignore_errors=True)
    data, vault, research, home = base / "data", base / "vault", base / "research", base / "home"
    for folder in (data, vault, research, home):
        folder.mkdir(parents=True, exist_ok=True)
    # Even the folders Jarvis keeps in a home folder (Videos, Downloads) live inside the demo, so the demo never
    # reads or writes your real ones, and no page shows your real user name.
    os.environ.update(JARVIS_DEMO="1", JARVIS_DATA=str(data), JARVIS_VAULT=str(vault), JARVIS_RESEARCH=str(research),
                      USERPROFILE=str(home), HOME=str(home), LOCALAPPDATA=str(home / "AppData" / "Local"))
    sys.path.insert(0, str(ROOT))
    build(data, vault)
    block_network()
    import jarvis  # after the environment is set, so it reads the demo folders
    jarvis.main()


if __name__ == "__main__":
    main()
