"""The Home page: the trip fund, the tip jar, the posting streak and the one thing to do next.

Plain sums over records Jarvis already keeps. No AI is used, and nothing here moves real money: "putting it
toward Trip" earmarks it on the savings goal in My Money.
"""
import re
from datetime import date, timedelta

import quest

TIP_CAP = 100_00  # the owner's own rule: the first $100 of tips each week goes to the trip
QUICK_TIPS = (5, 10, 20, 50)
URGENT = re.compile(r"passkey|password|security|sign.?in|suspicious|unusual|verify", re.I)
BILL_SOON = 3  # days


def week_start(day):
    return day - timedelta(days=day.weekday())


def _cash(cents):
    return f"${cents / 100:,.0f}" if cents % 100 == 0 else f"${cents / 100:,.2f}"


def cash_account(data):
    """Where a cash tip lands: the account called Cash, or the only cash account."""
    accounts = data.get("accounts", [])
    named = [a for a in accounts if a.get("name", "").strip().lower() == "cash"]
    only = [a for a in accounts if a.get("type") == "cash"]
    found = named or (only if len(only) == 1 else [])
    return found[0] if found else None


def goal_of(data):
    return next((g for g in data.get("goals", []) if "trip" in str(g.get("name", "")).lower()),
                (data.get("goals") or [None])[0])


def tips(data, today):
    """This week's tips, and how much of the weekly $100 has still to go toward the goal."""
    since, now = week_start(today).isoformat(), today.isoformat()
    rows = [e for e in data.get("entries", [])
            if e.get("kind") == "income" and e.get("type") == "tips" and since <= e.get("date", "") <= now]
    week = sum(e["amount_cents"] for e in rows)
    goal = goal_of(data)
    moved = max(0, sum(m["cents"] for m in data.get("goal_log", [])
                       if goal and m.get("goal_id") == goal["id"] and m.get("from") == "tips"
                       and since <= m.get("date", "") <= now))
    left = max(0, goal["target_cents"] - goal["saved_cents"]) if goal else 0
    return {"today_cents": sum(e["amount_cents"] for e in rows if e["date"] == now), "week_cents": week,
            "moved_cents": moved, "cap_cents": TIP_CAP, "move_cents": max(0, min(week, TIP_CAP, moved + left) - moved)}


def streak(days, today):
    """Days in a row with a post. Today not being done yet does not break it."""
    have = {str(d)[:10] for d in days if d}
    posted_today = today.isoformat() in have
    at = today if posted_today else today - timedelta(days=1)
    count = 0
    while at.isoformat() in have:
        count, at = count + 1, at - timedelta(days=1)
    week = [{"day": (today - timedelta(days=back)).strftime("%a")[0],
             "posted": (today - timedelta(days=back)).isoformat() in have} for back in range(6, -1, -1)]
    return {"days": count, "today": posted_today, "week": week}


def post_days(drafts, accounts):
    """Every date something went out: videos checked off here, and posts seen on the tracked accounts."""
    days = [d.get("posted_on") for d in drafts]
    days += [s.get("at") for d in drafts for s in d.get("sends", {}).values() if s.get("state") == "posted"]
    days += [p.get("date") for a in accounts for p in a.get("posts", [])]
    return [d for d in days if d]


def steps(needs, bills, videos, move_cents, goal_name, today):
    """Everything worth doing, most pressing first. The page shows one at a time."""
    found = []
    seen = set()

    def need(item):
        seen.add(item["id"])
        source = str(item.get("source") or "your list")
        found.append({"kind": "need", "title": item["text"], "why": source[:1].upper() + source[1:] + ".",
                      "button": "Open the list", "page": "needs"})

    for item in needs:
        if URGENT.search(item["text"]):
            need(item)
    owed = [b for b in bills if not b.get("paid") and b.get("due_day", 32) - today.day <= BILL_SOON]  # as money.view() gives them
    if owed:
        names = ", ".join(f"{b['name']} {_cash(b['amount_cents'])}" for b in owed[:3]) + (f" and {len(owed) - 3} more" if len(owed) > 3 else "")
        found.append({"kind": "bill", "title": f"{len(owed)} bill{'' if len(owed) == 1 else 's'} to pay",
                      "why": names + ".", "button": "Open My Money", "page": "money"})
    if videos:
        found.append({"kind": "post", "title": "Post night",
                      "why": f"{videos} video{' is' if videos == 1 else 's are'} waiting. One gets your streak going.",
                      "button": "Pick one to post"})
    if move_cents:
        found.append({"kind": "move", "title": f"Put {_cash(move_cents)} of tips toward {goal_name}",
                      "why": "Your rule: the first $100 each week goes there.",
                      "button": f"Put {_cash(move_cents)} in", "cents": move_cents})
    for item in needs:
        # The videos already have their own step, so the list's line about them is not said twice.
        if item["id"] not in seen and not (videos and re.search(r"\bvideos?\b", item["text"], re.I)):
            need(item)
    return found[:6]


def view(money_data, bills, needs, videos, drafts, accounts, today):
    goal = goal_of(money_data)
    found = tips(money_data, today)
    cash = cash_account(money_data)
    return {
        "goal": quest.tower([goal] if goal else []),
        "tips": found,
        "quick": list(QUICK_TIPS),
        "into": cash["name"] if cash else "",
        "streak": streak(post_days(drafts, accounts), today),
        "videos": videos,
        "steps": steps(needs, bills, videos, found["move_cents"], goal["name"] if goal else "", today),
    }
