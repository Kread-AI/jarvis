"""What is in the app right now, written as notes in the memory bank so Jarvis can read it.

App/<page>.md is rewritten from the saved data after every change, so these notes are never edited by hand.
No passwords, keys, sign-in links or wallet addresses go into them. Pure functions: jarvis.py supplies the data.
"""
import money

FOLDER = "App"


def _cash(cents):
    return f"{'-' if cents < 0 else ''}${abs(cents) / 100:,.2f}"


def _section(title, lines):
    return [f"\n## {title}", *(lines or ["- none"])]


def _note(title, keywords, *sections):
    top = [f"# {title}", f"Keywords: {keywords}", "Written by the app from what is saved in it. Changes typed here are overwritten."]
    return "\n".join([*top, *(line for section in sections for line in section)]) + "\n"


def my_money(data, today):
    view = money.view(data, today)
    wallet, totals = view["wallet"], view["totals"]
    names = {a["id"]: a["name"] for a in view["accounts"]}
    entries = sorted(data.get("entries", []), key=lambda e: e["date"], reverse=True)

    def entry(e):
        money_in = e["kind"] == "income"
        what = e.get("type") if money_in else e.get("category")
        extra = [e.get("label"), names.get(e.get("account_id")), "business expense" if e.get("business") else ""]
        return (f"- {e['date']}: {'received' if money_in else 'spent'} {_cash(e['amount_cents'])} ({what})"
                + "".join(f", {x}" for x in extra if x))

    tax = view["tax"]
    estimate = tax["estimate"]
    return _note(
        "My Money", "money balance wallet account cash spend income budget savings goal bill subscription crypto tax net worth",
        _section("Totals", [
            f"- Total balance: {_cash(wallet['balance'])} (includes {_cash(wallet['crypto'])} in crypto)",
            f"- Free to spend: {_cash(wallet['free'])} (checking and cash minus this month's unpaid bills)",
            f"- Owed on cards and loans: {_cash(wallet['owed'])}",
            f"- Net worth: {_cash(wallet['worth'])}",
            f"- This month ({view['month']}): {_cash(totals['income'])} in, {_cash(totals['spending'])} out"]),
        _section("Accounts", [f"- {a['name']} ({a['type']}): {_cash(a['balance_cents'])}" for a in view["accounts"]]),
        _section("Crypto wallets (watch only)", [
            f"- {w['name']}: {w['amount']} {w['chain'].upper()}, worth {_cash(w['value_cents'])} when checked {w.get('checked', '')[:10]}"
            if "value_cents" in w else f"- {w['name']}: balance not read yet" for w in view["wallets"]]),
        _section("Savings goals", [
            f"- {g['name']}: {_cash(g['saved_cents'])} saved of {_cash(g['target_cents'])}, "
            f"{_cash(max(0, g['target_cents'] - g['saved_cents']))} to go" for g in view["goals"]]),
        _section("Budgets this month", [
            f"- {b['category']}: {_cash(b['spent_cents'])} spent of {_cash(b['limit_cents'])}" for b in view["budgets"]]),
        _section("Bills this month", [
            f"- {b['name']}: {_cash(b['amount_cents'])} due {b['due']}, {'paid' if b['paid'] else 'not paid'}"
            + (" (subscription)" if b.get("subscription") else "") for b in view["bills"]]),
        _section("Money in and out, newest first", [entry(e) for e in entries[:60]]),
        _section("Month notes", [f"- {month}: {text}" for month, text in sorted(data.get("notes", {}).items())[-6:] if text]),
        _section("Taxes (rough federal estimate)", [
            f"- Tax year {tax['year']}, filing status: {tax['filing_status'] or 'not chosen'}, can be claimed as a dependent: "
            f"{tax['dependent'] or 'not answered'}"
        ] + ([f"- Estimated total tax {_cash(estimate['total'])}, withheld {_cash(estimate['withheld'])}. {estimate['filing']}"]
             if estimate else [])))


def revenue(view, data):
    names = {m["id"]: m["name"] for m in view["missions"]}
    entries = sorted(data.get("entries", []), key=lambda e: e["date"], reverse=True)
    return _note(
        "Revenue", "revenue payout earnings mission film roblox fba expense cap profit",
        _section("Totals", [
            f"- All time: {_cash(view['all_time']['revenue'])} earned, {_cash(view['all_time']['expense'])} spent, "
            f"{_cash(view['all_time']['net'])} net"]),
        _section("By mission", [
            f"- {m['name']}: {_cash(m['all_time']['revenue'])} earned, {_cash(m['all_time']['expense'])} spent"
            + (f", monthly spending cap {_cash(m['cap_cents'])}" if m["cap_cents"] is not None else "")
            for m in view["missions"]]),
        _section("Entries, newest first", [
            f"- {e['date']}: {e['kind']} {_cash(e['amount_cents'])}, {names.get(e['mission'], e['mission'])}, {e['note']}"
            for e in entries[:60]]))


def needs_you(items, cards=()):
    def listed(status):
        return [f"- {i['text']}" for i in items if i.get("status") == status]

    return _note("Needs You", "needs todo task action open done later reminder",
                 _section("Waiting for the owner's okay (nothing has happened yet)",
                          [f"- {c['summary']}" for c in cards if c.get("status") == "waiting"]),
                 _section("Open", listed("open")), _section("Back tomorrow", listed("later")),
                 _section("Marked done in the last week", listed("done")))


def mission_board(view):
    lines = []
    for card in view["missions"]:
        board = card.get("board")
        if not board:
            continue
        lines += _section(card["name"], [f"- {stage[:-1] if stage != 'approved' else 'approved script'}: {i['title']}"
                                          for stage in ("ideas", "scripts", "approved") for i in board[stage]])
        paused = [a["name"] for a in card["agents"] if a.get("paused")]
        if paused:
            lines.append(f"- Paused agents: {', '.join(paused)}")
    return _note("Missions", "mission idea script agent short film roblox fba", lines or _section("Boards", []))


def app_settings(s):
    return _note("App Settings", "city priority debrief briefing time calendar email connected brain setting",
                 _section("What was entered on the Connections page", [
                     f"- City for weather: {s.get('city') or 'not set'}",
                     f"- Put first in the debrief: {s.get('priority') or 'not set'}",
                     f"- Daily debrief time: {s.get('briefing_time') or 'not set'}",
                     f"- Calendar link added: {'yes' if s.get('calendar_url') else 'no'}",
                     f"- Email accounts added with an app password: {len(s.get('emails', []))}",
                     f"- Reading Gmail and Calendar through the Claude sign-in: {'on' if s.get('claude_sync') else 'off'}"]))


def social_accounts(view):
    lines = []
    for a in view["accounts"]:
        week = a["new"]["week"]
        followers = a["stats"]["followers"]
        facts = [f"- Followers: {followers:,}" if followers is not None else "- Followers: not read yet"]
        if week:
            facts.append(f"- Follower change since {week['since']}: {week['change']:+,}")
        if a["stats"]["views"] is not None:
            facts.append(f"- Views ({a['views_scope']}): {a['stats']['views']:,}")
        facts += [f"- Post {p['date'] or '(date unknown)'}: {p['title']}, {p['views']:,} views" for p in a["posts"][:5]]
        site = {"youtube": "YouTube", "tiktok": "TikTok"}.get(a["platform"], a["name"])
        lines += _section(f"{site} {a['handle']}".strip(), facts)
    lines += _section("Videos waiting for the owner's check-off before anything is posted",
                      [f"- {d['title']}" for d in view["drafts"] if d["waiting"]])
    lines += _section("Videos already checked off", [
        f"- {d['title']}: " + ", ".join(f"{p} {s['state'].replace('_', ' ')}" for p, s in d["sends"].items())
        for d in view["drafts"] if d["sends"]][-10:])
    return _note("Social Accounts", "social media youtube tiktok instagram followers subscribers views analytics draft post",
                 lines)


def research_status(view):
    collector = view["collector"]
    return _note(
        "Research Status", "research collector transcripts watch rule changes findings status",
        _section("Collector", [f"- {collector['state']}, last activity {collector['last'] or 'never'}"]),
        _section("Collected", [f"- {t['name']}: {t['transcripts']} video transcripts" for t in view["topics"]]),
        _section("Rule pages that changed and need a look",
                 [f"- {r['when']} {r['name']}: {r['url']}" for r in view["watch"]["review"]]))
