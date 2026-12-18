"""Mission revenue and spending (the Funds ledger), kept apart from the owner's own money.

Entries are typed by the owner and kept in data/funds.json on this PC. Approving a spending request
only records the owner's OK: Jarvis never pays, moves or holds money.
These functions only change the dictionary they are given; jarvis.py reads and writes the file.
"""
import csv
import io
import re
import uuid
from datetime import date, timedelta

import missions
from money import cents, day, pick, words

MISSIONS = {**{mid: mission["name"] for mid, mission in missions.MISSIONS.items()}, "services": "Services (clips and setup)"}
KINDS = ("revenue", "expense")
LIMIT = 20_000


def empty():
    return {"entries": [], "caps": {}, "requests": []}


def _find(items, item_id):
    for item in items:
        if item["id"] == item_id:
            return item
    raise ValueError("That item is no longer there.")


def _entry(raw, old):
    def value(key, default=None):
        return raw[key] if key in raw else old.get(key, default)

    item = dict(old)
    item["kind"] = pick(value("kind"), KINDS, "type")
    item["mission"] = pick(value("mission"), MISSIONS, "mission")
    item["date"] = day(value("date"))
    if "amount" in raw or not old:
        item["amount_cents"] = cents(raw.get("amount"))
    item["note"] = words(value("note", ""), "Description", 80)
    item.setdefault("moved", "")
    return item


def request_spend(data, mission, what, amount, why):
    """An agent may only ask. The request waits for the owner."""
    for key, default in empty().items():
        data.setdefault(key, default)
    item = {"id": uuid.uuid4().hex[:12], "mission": pick(mission, MISSIONS, "mission"),
            "what": words(what, "What it is", 80), "why": words(why, "Why", 160),
            "amount_cents": cents(amount), "status": "waiting", "back": ""}
    data["requests"].append(item)
    return item


def act(data, body, today):
    """Make one change asked for by the page. Raises ValueError with a plain reason."""
    for key, default in empty().items():
        data.setdefault(key, default)
    action, item_id = str(body.get("action", "")), str(body.get("id", ""))
    raw = body.get("item") if isinstance(body.get("item"), dict) else {}
    if action == "add":
        if len(data["entries"]) >= LIMIT:
            raise ValueError("The ledger is full.")
        item = _entry(raw, {})
        item["id"] = uuid.uuid4().hex[:12]
        data["entries"].append(item)
    elif action in ("update", "delete"):
        old = _find(data["entries"], item_id)
        if action == "delete":
            data["entries"].remove(old)
        else:
            data["entries"][data["entries"].index(old)] = _entry(raw, old)
    elif action == "set_cap":
        mission = pick(body.get("mission"), MISSIONS, "mission")
        if str(body.get("amount") or "").strip():
            data["caps"][mission] = cents(body["amount"], "Cap", zero=True)
        else:
            data["caps"].pop(mission, None)
    elif action == "decide":
        asked = _find(data["requests"], item_id)
        if pick(body.get("decision"), ("approve", "not_now"), "choice") == "approve":
            asked.update(status="approved", back="", decided=today.isoformat())
        else:
            asked.update(status="not_now", back=(today + timedelta(days=1)).isoformat())
    else:
        raise ValueError("Unknown request.")


def export_csv(data):
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(["date", "type", "mission", "amount", "description"])
    for e in sorted(data.get("entries", []), key=lambda e: e["date"]):
        note = e["note"]
        if note.startswith(("=", "+", "-", "@")):
            note = "'" + note  # a spreadsheet must not run it as a formula
        writer.writerow([e["date"], e["kind"], MISSIONS.get(e["mission"], e["mission"]),
                         f"{e['amount_cents'] // 100}.{e['amount_cents'] % 100:02d}", note])
    return out.getvalue()


def _totals(entries):
    revenue = sum(e["amount_cents"] for e in entries if e["kind"] == "revenue")
    expense = sum(e["amount_cents"] for e in entries if e["kind"] == "expense")
    return {"revenue": revenue, "expense": expense, "net": revenue - expense}


def view(data, today, month=""):
    data = {**empty(), **data}
    now = today.isoformat()[:7]
    month = month if re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month or "") else now
    entries = sorted(data["entries"], key=lambda e: e["date"], reverse=True)
    shown = [e for e in entries if e["date"].startswith(month)]
    months = [now]  # the last six calendar months, so quiet months show as zero
    first = date(today.year, today.month, 1)
    for _ in range(5):
        first = (first - timedelta(days=1)).replace(day=1)
        months.append(first.isoformat()[:7])
    by_mission = []
    for mid, name in MISSIONS.items():
        rows = [e for e in shown if e["mission"] == mid]
        by_mission.append({"id": mid, "name": name, **_totals(rows),
                           "all_time": _totals([e for e in entries if e["mission"] == mid]),
                           "cap_cents": data["caps"].get(mid)})
    return {
        "today": today.isoformat(), "month": month,
        "months": sorted({e["date"][:7] for e in entries} | {now}, reverse=True)[:36],
        "missions": by_mission,
        "totals": _totals(shown),
        "all_time": _totals(entries),
        "history": [{"month": m, **_totals([e for e in entries if e["date"].startswith(m)])}
                    for m in reversed(months)],
        "entries": shown,
        "requests": [r for r in data["requests"] if r["status"] == "waiting"
                     or (r["status"] == "not_now" and r["back"] <= today.isoformat())],
    }
