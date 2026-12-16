"""Turn what the owner says about money into changes on My Money. Pure: jarvis.py does the AI call and files.

Safety: the AI that reads a message for changes is given only the owner's own words and the names already
on My Money. No email, calendar or web text reaches it, so nothing anyone else wrote can change the books.
It only proposes; every change goes through money.act, the same checks the My Money page uses, and the
last one can be undone.
"""
import copy
import json
import re
from datetime import date

import money

# Cheap first look, so ordinary chat never costs an extra AI call.
MONEY = re.compile(
    r"\$\s?\d|\b\d[\d,.]*\s*(?:bucks?|dollars?|usd)\b|\b(?:bucks|dollars|paycheck|budgets?)\b|"
    r"\b(?:made|earned|got|spent|paid|bought|deposit(?:ed)?|withdr[ae]wn?|received|saved?|cost|"
    r"owe[sd]?|tips?|balance|account|checking|savings|cash|wallet|goal|bill)\b[^?]*\d|"
    r"\bpaid (?:off )?(?:my|the)\b", re.I)
# Only meaningful just after a change: "undo", "make that 40", "put it in savings".
FOLLOW_UP = re.compile(r"\b(?:undo|that|it|actually|instead|wrong|scratch|take (?:it|that) back|meant)\b", re.I)
CORE = ("accounts", "entries", "budgets", "goals", "bills", "goal_log")  # what an undo puts back
MOST = 8  # changes from one message

SYSTEM = """You read one message from the owner of a personal money app and say what to write in their
books. Reply with one JSON object and nothing else: {"actions": [...], "more": false}

Act only on what the owner states has happened, or directly asks you to change. Questions, plans, wishes,
guesses and "what if" are not changes: use an empty list. Never invent an amount.

Actions (leave out any key you were not told):
{"do":"income","amount":50,"type":"job|tips|self|payout|gift|other","note":"","account":"","date":"YYYY-MM-DD"}
{"do":"spending","amount":12.5,"category":"one of the categories","note":"","account":"","date":""}
{"do":"budget","category":"","limit":200}   set a monthly budget, new or existing
{"do":"budget","category":"","change":25}   raise (or, negative, lower) an existing budget
{"do":"remove_budget","category":""}
{"do":"add_account","name":"","type":"checking|savings|cash|investment|other|card|loan","balance":0}
{"do":"set_balance","account":"","balance":0}   "my checking has 300 in it"
{"do":"add_goal","name":"","target":0,"saved":0}
{"do":"save_to_goal","goal":"","amount":20}   negative takes money out of the goal
{"do":"add_bill","name":"","amount":0,"due_day":1,"subscription":false}
{"do":"pay_bill","bill":""}
{"do":"fix_last","amount":0,"category":"","type":"","account":"","date":"","note":""}   correct the entry just made
{"do":"undo"}   take back the last change

"account" only when the owner names one. "more" is true when the message also asks a question or wants
something besides recording, so it still needs an answer."""


def worth_reading(message, just_changed=False):
    return bool(MONEY.search(message) or (just_changed and FOLLOW_UP.search(message)))


def _cash(cents):
    return f"{'-' if cents < 0 else ''}${abs(cents) / 100:,.2f}"


def question(data, message, today, earlier="", last=""):
    """What the reader is given: the owner's words, today, and the names already in the books."""
    data = {**money.empty(), **data}
    lines = [f"Today is {today.isoformat()} ({today.strftime('%A')}).",
             f"Categories: {', '.join(money.CATEGORIES)}",
             "Accounts: " + (", ".join(f"{a['name']} ({a['type']})" for a in data["accounts"]) or "none"),
             "Budgets: " + (", ".join(f"{b['category']} {_cash(b['limit_cents'])}" for b in data["budgets"]) or "none"),
             "Goals: " + (", ".join(g["name"] for g in data["goals"]) or "none"),
             "Bills: " + (", ".join(b["name"] for b in data["bills"]) or "none")]
    if last:
        lines.append(f"The last change made: {last}")
    if earlier:
        lines.append(f"The owner's message before this one (already handled): {earlier[:300]}")
    lines.append(f"The owner just said: {message[:1500]}")
    return "\n".join(lines)


def parse(reply):
    """(actions, whether the message still needs an answer)."""
    try:
        found = json.loads(reply[reply.index("{"):reply.rindex("}") + 1])
        actions = [a for a in found.get("actions", []) if isinstance(a, dict) and a.get("do")]
    except (ValueError, AttributeError, TypeError):
        return [], True
    return actions[:MOST], bool(found.get("more"))


def _match(items, name, key="name"):
    wanted = " ".join(str(name or "").lower().split())
    if not wanted:
        return None
    exact = [i for i in items if i[key].lower() == wanted]
    near = exact or [i for i in items if wanted in i[key].lower() or i[key].lower() in wanted]
    return near[0] if near else None


def _account(data, name, today, done):
    """The account named; otherwise cash, then checking. Makes a Cash account if there is none."""
    if name:
        found = _match(data["accounts"], name) or next(
            (a for a in data["accounts"] if a["type"] == str(name).lower()), None)
        if not found:
            raise ValueError(f"There is no account called {str(name)[:40]}.")
        return found
    owned = [a for a in data["accounts"] if a["type"] not in money.DEBTS]
    for kind in ("cash", "checking"):
        for account in owned:
            if account["type"] == kind:
                return account
    if owned:
        return owned[0]
    money.act(data, {"action": "add", "kind": "account", "item": {"name": "Cash", "type": "cash"}}, today)
    done.append("I made a Cash account for it.")
    return data["accounts"][-1]


def _category(name, default=None):
    found = next((c for c in money.CATEGORIES if c.lower() == str(name or "").lower()), default)
    if not found:
        raise ValueError(f"Pick a category: {', '.join(money.CATEGORIES)}.")
    return found


def _entry_line(data, entry, today):
    """What an entry did, with the balance and budget it moved."""
    account = next((a for a in data["accounts"] if a["id"] == entry.get("account_id")), None)
    amount, when = _cash(entry["amount_cents"]), "" if entry["date"] == today.isoformat() else f" on {entry['date']}"
    if entry["kind"] == "income":
        text = f"{amount} {'' if entry['type'] == 'other' else entry['type'] + ' '}income{when}"
        text += f" into {account['name']}" if account else ""
    else:
        text = f"{amount} spent on {entry['category']}{when}"
        text += f" from {account['name']}" if account else ""
    if account:
        owed = "owed" if account["type"] in money.DEBTS else "now"
        text += f". {account['name']} is {owed} {_cash(account['balance_cents'])}"
    budget = next((b for b in data["budgets"] if entry["kind"] == "spending" and b["category"] == entry["category"]), None)
    if budget:
        used = sum(e["amount_cents"] for e in data["entries"] if e["kind"] == "spending"
                   and e["category"] == budget["category"] and e["date"][:7] == entry["date"][:7])
        text += f". {budget['category']} budget: {_cash(used)} of {_cash(budget['limit_cents'])} used"
    return text + "."


def _one(data, action, today, last_entry, done):
    """Make one change. Returns the id of an income or spending entry it wrote or fixed."""
    do = action.get("do")
    given = {k: v for k, v in action.items() if k != "do" and v not in (None, "")}

    def act(name, **body):
        money.act(data, {"action": name, **body}, today)

    if do in ("income", "spending"):
        if "amount" not in given:
            raise ValueError("I did not catch the amount.")
        account = _account(data, given.get("account"), today, done)
        item = {"kind": do, "amount": given["amount"], "date": given.get("date") or today.isoformat(),
                "label": given.get("note", ""), "account_id": account["id"]}
        if do == "income":
            item["type"] = given.get("type") if given.get("type") in money.INCOME_TYPES else "other"
        else:
            item["category"] = _category(given.get("category"), "Other")
        act("add", kind="entry", item=item)
        entry = data["entries"][-1]
        done.append("Recorded " + _entry_line(data, entry, today))
        return entry["id"]
    if do == "fix_last":
        entry = next((e for e in data["entries"] if e["id"] == last_entry), None)
        if not entry:
            raise ValueError("I have no recent entry to correct. Change it on My Money.")
        item = {key: given[key] for key in ("amount", "date") if key in given}
        if "note" in given:
            item["label"] = given["note"]
        if "account" in given:
            item["account_id"] = _account(data, given["account"], today, done)["id"]
        if "category" in given and entry["kind"] == "spending":
            item["category"] = _category(given["category"])
        if "type" in given and entry["kind"] == "income" and given["type"] in money.INCOME_TYPES:
            item["type"] = given["type"]
        if not item:
            raise ValueError("Tell me what to change about it.")
        act("update", kind="entry", id=entry["id"], item=item)
        done.append("Changed it to " + _entry_line(data, next(e for e in data["entries"] if e["id"] == entry["id"]), today))
        return entry["id"]
    if do in ("budget", "remove_budget"):
        category = _category(given.get("category"))
        budget = next((b for b in data["budgets"] if b["category"] == category), None)
        if do == "remove_budget":
            if not budget:
                raise ValueError(f"There is no {category} budget.")
            act("delete", kind="budget", id=budget["id"])
            done.append(f"Removed the {category} budget.")
            return None
        if "limit" in given:
            limit = money.cents(given["limit"], "Monthly limit")
        elif "change" in given and budget:
            limit = budget["limit_cents"] + money.cents(given["change"], "Change", negative=True)
        else:
            raise ValueError(f"How much should the {category} budget be?")
        item = {"category": category, "limit": limit / 100}
        if budget:
            act("update", kind="budget", id=budget["id"], item=item)
        else:
            act("add", kind="budget", item=item)
        done.append(f"The {category} budget is {_cash(limit)} a month.")
    elif do == "add_account":
        if _match(data["accounts"], given.get("name")):
            raise ValueError("There is already an account with that name.")
        act("add", kind="account", item={"name": given.get("name"), "type": given.get("type", "other"),
                                          "balance": given.get("balance", 0)})
        added = data["accounts"][-1]
        done.append(f"Added the account {added['name']} with {_cash(added['balance_cents'])}.")
    elif do == "set_balance":
        if "balance" not in given:
            raise ValueError("I did not catch the balance.")
        account = _account(data, given.get("account"), today, done)
        act("update", kind="account", id=account["id"], item={"balance": given["balance"]})
        done.append(f"{account['name']} is now {_cash(money.cents(given['balance'], 'Balance', zero=True, negative=True))}.")
    elif do == "add_goal":
        act("add", kind="goal", item={"name": given.get("name"), "target": given.get("target"),
                                       "saved": given.get("saved", 0)})
        done.append(f"Added the goal {data['goals'][-1]['name']}, target {_cash(data['goals'][-1]['target_cents'])}.")
    elif do == "save_to_goal":
        goal = _match(data["goals"], given.get("goal")) or (data["goals"][0] if len(data["goals"]) == 1 else None)
        if not goal:
            raise ValueError("Which savings goal?")
        act("save_to_goal", id=goal["id"], amount=given.get("amount"))
        goal = next(g for g in data["goals"] if g["id"] == goal["id"])
        done.append(f"{goal['name']} has {_cash(goal['saved_cents'])} of {_cash(goal['target_cents'])} saved.")
    elif do == "add_bill":
        act("add", kind="bill", item={"name": given.get("name"), "amount": given.get("amount"),
                                       "due_day": given.get("due_day"), "subscription": given.get("subscription", False)})
        bill = data["bills"][-1]
        done.append(f"Added the bill {bill['name']}, {_cash(bill['amount_cents'])} due on day {bill['due_day']}.")
    elif do == "pay_bill":
        bill = _match(data["bills"], given.get("bill"))
        if not bill:
            raise ValueError("I could not find that bill.")
        act("pay_bill", id=bill["id"])
        done.append(f"Marked {bill['name']} paid for this month. No money was taken from an account.")
    else:
        raise ValueError("I can't make that change. Use the My Money page for it.")
    return None


def _core(data):
    return {key: data.get(key, []) for key in CORE}


def apply(data, actions, today, record=None):
    """Make the changes on `data`. Returns (data, what was done, problems, what an undo needs).

    A change that fails is reported and the others still happen. `record` is what the previous call
    returned, for "undo" and "fix that".
    """
    done, problems = [], []
    data = {**money.empty(), **data}
    if any(a.get("do") == "undo" for a in actions):
        if not record or not record.get("before"):
            return data, [], ["There is nothing of mine to undo."], record
        if _core(data) != record["after"]:  # never roll back over something changed since
            return data, [], ["My Money changed since then, so fix it on the My Money page."], record
        was = {a["id"]: a["balance_cents"] for a in data["accounts"]}
        data.update(copy.deepcopy(record["before"]))
        data["history"].pop(today.isoformat()[:7], None)
        money._snapshot(data, today)
        # The first sentence says what it was; the balances in the rest are out of date now.
        done = [f"Undone: {re.split(r'(?<=[.]) (?=[A-Z])', record['summary'])[0]}"]
        done += [f"{a['name']} is back to {_cash(a['balance_cents'])}." for a in data["accounts"]
                 if was.get(a["id"]) != a["balance_cents"]]
        return data, done, [], None
    before, last_entry = copy.deepcopy(_core(data)), (record or {}).get("entry")
    for action in actions:
        kept = copy.deepcopy(data)
        said = []
        try:
            entry = _one(data, action, today, last_entry, said)
        except (ValueError, TypeError, KeyError) as e:
            data = kept  # leave nothing half done, such as a new Cash account for a refused entry
            problems.append(str(e) if isinstance(e, ValueError) else "I could not make one of those changes.")
            continue
        last_entry = entry or last_entry
        done += said
    if done:
        record = {"before": before, "after": copy.deepcopy(_core(data)), "summary": " ".join(done), "entry": last_entry}
    return data, done, problems, record
