"""The Friday Gazette: one page every Friday with the week against the $10K line, who replied, and one thing to do.

Built from Jarvis's own records with no AI, so it costs nothing. The town meeting section is one line from each building.
Pure functions; jarvis.py gathers the facts and saves the issue.
"""
KEEP = 12


def due(last, now):
    """Friday from 3 pm, once. `last` is the date of the newest issue (ISO) or ''."""
    return now.weekday() == 4 and now.hour >= 15 and last != now.date().isoformat()


def _dollars(n):
    return f"${n:,.0f}"


def build(f, today):
    money = [f"{_dollars(f['total'])} logged toward {_dollars(f['goal'])}. {f['days_left']} days left."]
    if f.get("status") == "behind":
        money.append(f"That is {_dollars(f['gap'])} behind a straight line to the goal.")
    elif f.get("status") == "on" and f["total"]:
        money.append(f"That is {_dollars(f['gap'])} ahead of a straight line to the goal.")
    else:
        money.append("Nothing is logged yet, so there is no line to compare with.")
    p = f["pitch"]
    pitch = [f"{p['leads']} creator{'s' if p['leads'] != 1 else ''} on the Pitch desk, {p['pitched']} pitched, {p['replied']} replied."
             if p["leads"] else "No creators on the Pitch desk yet. Add five this week."]
    if p.get("reply_rate") is not None:
        pitch.append(f"Reply rate so far: {p['reply_rate']}%.")
    if p["due"]:
        pitch.append(f"{p['due']} follow-up{'s' if p['due'] != 1 else ''} due.")
    work = [f"{f['clips_week']} clip{'s' if f['clips_week'] != 1 else ''} made this week, {f['clips_waiting']} waiting for your check-off.",
            f"{f['ideas_waiting']} film idea{'s' if f['ideas_waiting'] != 1 else ''} waiting for a yes or no."]
    meeting = [f"{m['home']}: {m['line']}" for m in f.get("meeting", []) if m.get("line")][:6]
    plan = [f"{t['name']}: {t['percent']}% done. Next: {t['next'] or 'nothing'}." for t in f.get("tracks", [])]
    sections = [("Money", money), ("Pitching", pitch), ("The work", work), ("Town meeting", meeting), ("Roadmap", plan)]
    return {"date": today.isoformat(), "title": f"Jarvis Gazette, {today.strftime('%B %d').replace(' 0', ' ')}",
            "one_move": f["one_move"], "sections": [{"title": t, "lines": ls} for t, ls in sections if ls]}


def markdown(g):
    out = [f"# {g['title']}", "Keywords: gazette weekly friday review", "", f"**Do this next:** {g['one_move']}", ""]
    for s in g["sections"]:
        out += [f"## {s['title']}"] + [f"- {line}" for line in s["lines"]] + [""]
    return "\n".join(out)


def keep(issues, issue):
    return [issue, *[i for i in issues if i.get("date") != issue["date"]]][:KEEP]
