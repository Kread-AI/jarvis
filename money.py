"""My Money: the owner's own accounts, income, spending, budgets, goals, bills and a rough tax estimate.

Everything is typed in (or imported from a CSV the owner exported) and kept in data/money.json on this
PC. Nothing here talks to a bank or moves money. appnotes.py writes a summary into the memory bank so
Jarvis can answer questions about it. Amounts are whole cents. Linked crypto wallets are watch-only;
wallets.py reads their balances.
These functions only change the dictionary they are given; jarvis.py reads and writes the file.
"""
import calendar
import csv
import io
import re
import uuid
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

import wallets

ACCOUNT_TYPES = ("checking", "savings", "cash", "investment", "other", "card", "loan")
DEBTS = ("card", "loan")  # the balance of these is money owed
INCOME_TYPES = ("job", "tips", "self", "payout", "gift", "other")
CATEGORIES = ("Food", "Transport", "Housing", "Household", "Subscriptions", "School", "Health",
              "Fun", "Clothing", "Business", "Savings", "Other")
KINDS = {"account": "accounts", "entry": "entries", "budget": "budgets", "goal": "goals", "bill": "bills",
         "wallet": "wallets"}
MAX_CENTS = 100_000_000_00
LIMIT = 20_000  # entries kept
SECRET = re.compile(r"(?:\d[ -]?){9,}")  # card, account and Social Security numbers


def empty():
    return {"accounts": [], "entries": [], "budgets": [], "goals": [], "bills": [],
            "notes": {}, "history": {}, "tax": {}, "wallets": [], "goal_log": []}


# ---------------------------------------------------------------- reading what was typed

def cents(value, name="Amount", zero=False, negative=False):
    text = str(value if value is not None else "").replace("$", "").replace(",", "").strip()
    try:
        amount = Decimal(text)
        found = int((amount * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    except (InvalidOperation, ValueError, OverflowError):
        raise ValueError(f"{name} needs to be a number, like 62.50.") from None
    if abs(found) > MAX_CENTS:
        raise ValueError(f"{name} is too large.")
    if (found < 0 and not negative) or (found == 0 and not zero and not negative):
        raise ValueError(f"{name} needs to be more than zero.")
    return found


def words(value, name="Name", limit=60, required=True):
    text = " ".join(str(value or "").split())[:limit]
    if required and not text:
        raise ValueError(f"{name} is needed.")
    if SECRET.search(text):
        raise ValueError("Leave out card, account and Social Security numbers.")
    return text


def day(value):
    try:
        return date.fromisoformat(str(value)).isoformat()
    except ValueError:
        raise ValueError("Pick a date.") from None


def pick(value, choices, name):
    if value not in choices:
        raise ValueError(f"Pick a {name}.")
    return value


def _find(data, kind, item_id):
    for item in data[KINDS[kind]]:
        if item["id"] == item_id:
            return item
    raise ValueError("That item is no longer there.")


def _build(data, kind, raw, old):
    """A checked item made from what the page sent, keeping what it did not send."""
    def value(key, default=None):
        return raw[key] if key in raw else default

    item = dict(old)
    if kind == "account":
        item["name"] = words(value("name", old.get("name")))
        item["type"] = pick(value("type", old.get("type")), ACCOUNT_TYPES, "account type")
        if "balance" in raw or not old:
            item["balance_cents"] = cents(value("balance", 0), "Balance", zero=True, negative=True)
    elif kind == "entry":
        item["kind"] = pick(value("kind", old.get("kind")), ("income", "spending"), "type")
        item["date"] = day(value("date", old.get("date")))
        if "amount" in raw or not old:
            item["amount_cents"] = cents(value("amount"))
        item["label"] = words(value("label", old.get("label", "")), "Note", 80, required=False)
        account = value("account_id", old.get("account_id", "")) or ""
        if account:
            _find(data, "account", account)
        item["account_id"] = account
        if item["kind"] == "income":
            item["type"] = pick(value("type", old.get("type", "job")), INCOME_TYPES, "kind of income")
            for field, name in (("gross", "Pay before taxes"), ("withheld", "Federal tax withheld")):
                if field in raw:
                    typed = str(raw[field] or "").strip()
                    item.pop(field + "_cents", None)
                    if typed:
                        item[field + "_cents"] = cents(typed, name, zero=True)
        else:
            item["category"] = pick(value("category", old.get("category", "Other")), CATEGORIES, "category")
            item["business"] = bool(value("business", old.get("business", item["category"] == "Business")))
    elif kind == "budget":
        item["category"] = pick(value("category", old.get("category")), CATEGORIES, "category")
        item["limit_cents"] = (cents(value("limit"), "Monthly limit") if "limit" in raw or not old
                               else old["limit_cents"])
        if any(b["category"] == item["category"] and b.get("id") != old.get("id") for b in data["budgets"]):
            raise ValueError("That category already has a budget.")
    elif kind == "goal":
        item["name"] = words(value("name", old.get("name")))
        if "target" in raw or not old:
            item["target_cents"] = cents(value("target"), "Target")
        if "saved" in raw or not old:
            item["saved_cents"] = cents(value("saved", 0) or 0, "Saved so far", zero=True)
    elif kind == "wallet":
        item["name"] = words(value("name", old.get("name")))
        chain = value("chain", old.get("chain"))
        address = wallets.check_address(chain, value("address", old.get("address")))
        if any(w["address"] == address and w["chain"] == chain and w.get("id") != old.get("id")
               for w in data["wallets"]):
            raise ValueError("That wallet is already linked.")
        if (chain, address) != (old.get("chain"), old.get("address")):  # an old balance must not follow along
            for key in ("amount", "price", "value_cents", "checked", "error"):
                item.pop(key, None)
        item["chain"], item["address"] = chain, address
    elif kind == "bill":
        item["name"] = words(value("name", old.get("name")))
        if "amount" in raw or not old:
            item["amount_cents"] = cents(value("amount"))
        try:
            due = int(value("due_day", old.get("due_day")))
        except (TypeError, ValueError):
            due = 0
        if not 1 <= due <= 31:
            raise ValueError("Pick a due day from 1 to 31.")
        item["due_day"] = due
        item["subscription"] = bool(value("subscription", old.get("subscription", False)))
        item.setdefault("paid_month", "")
    return item


def _apply(data, entry, sign):
    """Move an account balance for one entry (sign -1 undoes it)."""
    if not entry.get("account_id"):
        return
    for account in data["accounts"]:
        if account["id"] == entry["account_id"]:
            change = entry["amount_cents"] if entry["kind"] == "income" else -entry["amount_cents"]
            if account["type"] in DEBTS:
                change = -change  # spending adds to what is owed, a payment lowers it
            account["balance_cents"] += sign * change


# ---------------------------------------------------------------- changes

def act(data, body, today):
    """Make one change asked for by the page. Raises ValueError with a plain reason."""
    for key, value in empty().items():
        data.setdefault(key, value)
    action = str(body.get("action", ""))
    if action in ("add", "update", "delete"):
        kind = pick(str(body.get("kind", "")), KINDS, "kind of item")
        items = data[KINDS[kind]]
        raw = body.get("item") if isinstance(body.get("item"), dict) else {}
        if action == "add":
            if len(items) >= (LIMIT if kind == "entry" else 200):
                raise ValueError("That list is full. Remove some old items first.")
            item = _build(data, kind, raw, {})
            item["id"] = uuid.uuid4().hex[:12]
            items.append(item)
            if kind == "entry":
                _apply(data, item, 1)
        else:
            old = _find(data, kind, str(body.get("id", "")))
            if action == "update":
                item = _build(data, kind, raw, old)
                if kind == "entry":
                    _apply(data, old, -1)
                    _apply(data, item, 1)
                items[items.index(old)] = item
            else:
                if kind == "entry":
                    _apply(data, old, -1)
                items.remove(old)
                if kind == "account":  # its entries stay in the books, just unattached
                    for entry in data["entries"]:
                        if entry.get("account_id") == old["id"]:
                            entry["account_id"] = ""
    elif action == "pay_bill":
        bill = _find(data, "bill", str(body.get("id", "")))
        bill["paid_month"] = today.isoformat()[:7] if body.get("paid", True) else ""
    elif action == "save_to_goal":
        goal = _find(data, "goal", str(body.get("id", "")))
        change = cents(body.get("amount"), negative=True)
        before = goal["saved_cents"]
        goal["saved_cents"] = max(0, before + change)
        if goal["saved_cents"] != before:  # when it moved, and whether it was tip money, so Home can keep the weekly rule
            data["goal_log"] = [*data["goal_log"], {"date": today.isoformat(), "goal_id": goal["id"],
                                                    "cents": goal["saved_cents"] - before,
                                                    "from": str(body.get("from", ""))[:20]}][-500:]
    elif action == "note":
        month = str(body.get("month", ""))
        if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month):
            raise ValueError("Pick a month.")
        text = str(body.get("text", "")).strip()[:2000]
        if SECRET.search(text):
            raise ValueError("Leave out card, account and Social Security numbers.")
        data["notes"][month] = text
    elif action == "tax":
        _set_tax(data, body.get("settings") if isinstance(body.get("settings"), dict) else {})
    elif action == "import":
        added, skipped = import_csv(data, str(body.get("csv", "")))
        _snapshot(data, today)
        return {"added": added, "skipped": skipped}
    else:
        raise ValueError("Unknown request.")
    _snapshot(data, today)
    return {}


def import_csv(data, text):
    """Add entries from a CSV with date, type, amount and optionally category and note.

    Duplicates are skipped and account balances are left alone, since these are past records.
    """
    if len(text) > 500_000:
        raise ValueError("That file is too large.")
    rows = list(csv.DictReader(io.StringIO(text.lstrip("﻿"))))
    if not rows:
        raise ValueError("That file has no rows.")
    names = {(name or "").strip().lower(): name for name in rows[0]}
    if not {"date", "type", "amount"} <= set(names):
        raise ValueError("The first line needs date, type and amount columns.")

    def key(e):
        return (e["date"], e["kind"], e["amount_cents"], e.get("category", e.get("type")), e.get("label", ""))

    seen = {key(e) for e in data["entries"]}
    found, skipped = [], 0
    for number, row in enumerate(rows, start=2):
        def cell(name):
            return (row.get(names.get(name, ""), "") or "").strip()
        try:
            kind = cell("type").lower()
            raw = {"kind": kind, "date": cell("date"), "amount": cell("amount").lstrip("-"),
                   "label": cell("note") or cell("label")}
            category = cell("category")
            if kind == "income":
                raw["type"] = category.lower() if category.lower() in INCOME_TYPES else "other"
            else:
                raw["category"] = next((c for c in CATEGORIES if c.lower() == category.lower()), "Other")
            item = _build(data, "entry", raw, {})
        except ValueError as e:
            raise ValueError(f"Line {number}: {e}") from None
        if key(item) in seen:
            skipped += 1
            continue
        seen.add(key(item))
        item["id"] = uuid.uuid4().hex[:12]
        item["source"] = "csv"  # the Connections page shows whether a statement was ever imported
        found.append(item)
    if len(data["entries"]) + len(found) > LIMIT:
        raise ValueError("That would be more entries than can be kept.")
    data["entries"].extend(found)
    return len(found), skipped


def set_wallet_balances(data, found, checked, today):
    """Store what wallets.look_up returned, by wallet id. A failed lookup keeps the last good balance."""
    for wallet in data.get("wallets", []):
        if wallet["id"] not in found:
            continue
        result = found[wallet["id"]]
        wallet.pop("error", None)
        wallet.update(result)
        if "error" not in result:
            wallet["checked"] = checked
    _snapshot(data, today)


def _crypto(data):
    return sum(w.get("value_cents", 0) for w in data.get("wallets", []))


def _worth(data):
    owned = _crypto(data) + sum(a["balance_cents"] for a in data["accounts"] if a["type"] not in DEBTS)
    owed = sum(a["balance_cents"] for a in data["accounts"] if a["type"] in DEBTS)
    return owned, owed


def _snapshot(data, today):
    """Keep this month's net worth, so there is a real history to draw."""
    if data["accounts"] or _crypto(data):
        owned, owed = _worth(data)
        data["history"][today.isoformat()[:7]] = owned - owed


# ---------------------------------------------------------------- taxes

TAX_YEAR = 2026  # figures from IRS Rev. Proc. 2025-32, Form 1040-ES and irs.gov
STANDARD = {"single": 16_100_00, "married_joint": 32_200_00, "married_separate": 16_100_00, "head": 24_150_00}
_SINGLE = (12_400, 50_400, 105_700, 201_775, 256_225, 640_600)
BRACKETS = {"single": _SINGLE, "married_joint": (24_800, 100_800, 211_400, 403_550, 512_450, 768_700),
            "married_separate": (12_400, 50_400, 105_700, 201_775, 256_225, 384_350),
            "head": (17_700, 67_450, 105_700, 201_750, 256_200, 640_600)}
RATES = (10, 12, 22, 24, 32, 35, 37)
WAGE_BASE = 184_500_00
TIPS_CAP = 25_000_00
TIPS_PHASE_OUT = {"single": 150_000_00, "head": 150_000_00, "married_joint": 300_000_00}
TAX_FIELDS = ("wages", "tips", "self", "other", "withheld", "expenses")


def _set_tax(data, raw):
    tax = data["tax"]
    if "filing_status" in raw:
        tax["filing_status"] = raw["filing_status"] and pick(raw["filing_status"], STANDARD, "filing status")
    if "dependent" in raw:
        tax["dependent"] = raw["dependent"] and pick(raw["dependent"], ("yes", "no"), "yes or no")
    if "tipped_job" in raw:
        tax["tipped_job"] = bool(raw["tipped_job"])
    if "state" in raw:
        tax["state"] = words(raw["state"], "State", 30, required=False)
    if isinstance(raw.get("overrides"), dict):
        kept = tax.setdefault("overrides", {})
        for field in TAX_FIELDS:
            if field in raw["overrides"]:
                typed = str(raw["overrides"][field] if raw["overrides"][field] is not None else "").strip()
                kept.pop(field, None)
                if typed:
                    kept[field] = cents(typed, field.title(), zero=True)
    if "docs" in raw and isinstance(raw["docs"], list):
        tax["docs"] = [str(d)[:30] for d in raw["docs"]][:20]


def _percent(amount, rate_per_thousand):
    return (amount * rate_per_thousand + 500) // 1000


def income_tax(taxable, status):
    total, low = 0, 0
    for rate, top in zip(RATES, [t * 100 for t in BRACKETS[status]] + [None]):
        part = taxable - low if top is None else min(taxable, top) - low
        if part <= 0:
            break
        total += part * rate
        low = top
    return (total + 50) // 100


def tax_view(data):
    """A rough federal estimate for TAX_YEAR from the records (or the figures typed over them)."""
    tax = data["tax"]
    year = str(TAX_YEAR)
    mine = [e for e in data["entries"] if e["date"].startswith(year)]

    def total(kinds, field="amount_cents"):
        return sum(e.get(field, e["amount_cents"]) for e in mine
                   if e["kind"] == "income" and e["type"] in kinds)

    recorded = {
        "wages": total(("job",), "gross_cents"), "tips": total(("tips",), "gross_cents"),
        "self": total(("self", "payout"), "gross_cents"), "other": total(("other",), "gross_cents"),
        "withheld": sum(e.get("withheld_cents", 0) for e in mine if e["kind"] == "income"),
        "expenses": sum(e["amount_cents"] for e in mine if e["kind"] == "spending" and e.get("business")),
    }
    typed = tax.get("overrides", {})
    used = {field: typed.get(field, recorded[field]) for field in TAX_FIELDS}
    status, dependent = tax.get("filing_status", ""), tax.get("dependent", "")
    view = {"year": TAX_YEAR, "filing_status": status, "dependent": dependent,
            "tipped_job": bool(tax.get("tipped_job")), "state": tax.get("state", ""),
            "recorded": recorded, "overrides": typed, "used": used, "docs": tax.get("docs", []),
            "estimate": None}
    if not status or not dependent:
        return view

    profit = max(0, used["self"] - used["expenses"])
    se_base = (profit * 9235 + 5000) // 10000
    se_tax = 0
    if se_base >= 400_00:
        social = min(se_base, max(0, WAGE_BASE - used["wages"] - used["tips"]))
        se_tax = _percent(social, 124) + _percent(se_base, 29)
    half = se_tax // 2
    earned = used["wages"] + used["tips"] + max(0, profit - half)
    income = earned + used["other"]
    deduction = STANDARD[status]
    if dependent == "yes":
        deduction = min(deduction, max(1_350_00, earned + 450_00))
    tips_off = 0
    limit = TIPS_PHASE_OUT.get(status)  # married filing separately cannot take it
    if view["tipped_job"] and limit and income <= limit:
        tips_off = min(used["tips"], TIPS_CAP)
    taxable = max(0, income - deduction - tips_off)
    federal = income_tax(taxable, status)

    if se_base >= 400_00:
        filing = "You need to file: self-employment earnings are $400 or more."
    elif earned > STANDARD[status] or (dependent == "yes" and used["other"] > 1_350_00):
        filing = "You likely need to file on these numbers."
    elif used["withheld"]:
        filing = "You may not have to file, but filing is how you get withheld tax back."
    else:
        filing = "On these numbers you may not have to file."
    view["estimate"] = {"income": income, "standard_deduction": deduction, "tips_deduction": tips_off,
                        "taxable": taxable, "income_tax": federal, "self_employment_tax": se_tax,
                        "total": federal + se_tax, "withheld": used["withheld"],
                        "balance": federal + se_tax - used["withheld"], "filing": filing}
    return view


# ---------------------------------------------------------------- what the page shows

def _bill(bill, today):
    month = today.isoformat()[:7]
    paid = bill.get("paid_month") == month
    last = calendar.monthrange(today.year, today.month)[1]
    due = date(today.year, today.month, min(bill["due_day"], last))
    return {**bill, "paid": paid, "due": due.isoformat(), "days": (due - today).days}


def view(data, today, month=""):
    data = {**empty(), **data}
    month = month if re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month or "") else today.isoformat()[:7]
    entries = sorted(data["entries"], key=lambda e: e["date"], reverse=True)

    def totals(which):
        rows = [e for e in entries if e["date"].startswith(which)]
        income = sum(e["amount_cents"] for e in rows if e["kind"] == "income")
        spending = sum(e["amount_cents"] for e in rows if e["kind"] == "spending")
        return {"income": income, "spending": spending, "net": income - spending, "count": len(rows)}

    spent = {}
    for e in entries:
        if e["kind"] == "spending" and e["date"].startswith(month):
            spent[e["category"]] = spent.get(e["category"], 0) + e["amount_cents"]
    budgets = [{**b, "spent_cents": spent.get(b["category"], 0)} for b in data["budgets"]]
    bills = sorted((_bill(b, today) for b in data["bills"]), key=lambda b: (b["paid"], b["due_day"]))
    due = sum(b["amount_cents"] for b in bills if not b["paid"])
    owned, owed = _worth(data)
    saved = sum(g["saved_cents"] for g in data["goals"])
    year, number = int(month[:4]), int(month[5:])
    previous = f"{year - (number == 1)}-{12 if number == 1 else number - 1:02d}"
    months = sorted({e["date"][:7] for e in entries} | {today.isoformat()[:7]}, reverse=True)
    return {
        "today": today.isoformat(), "month": month, "months": months[:36],
        "categories": list(CATEGORIES), "account_types": list(ACCOUNT_TYPES), "income_types": list(INCOME_TYPES),
        "accounts": data["accounts"],
        "wallets": data["wallets"],
        "coins": [{"id": key, "name": name, "symbol": symbol} for key, (name, symbol) in wallets.COINS.items()],
        "entries": [e for e in entries if e["date"].startswith(month)],
        "budgets": budgets,
        "goals": data["goals"],
        "bills": bills,
        "totals": totals(month),
        "wallet": {"crypto": _crypto(data), "balance": owned, "owed": owed, "worth": owned - owed, "bills_due": due, "saved": saved,
                   "set_aside": saved + due,
                   "free": sum(a["balance_cents"] for a in data["accounts"] if a["type"] in ("checking", "cash")) - due},
        "history": [{"month": m, "worth": data["history"][m]} for m in sorted(data["history"])[-12:]],
        "review": {"month": month, "totals": totals(month), "previous": totals(previous),
                   "top": sorted(({"category": c, "spent_cents": v} for c, v in spent.items()),
                                 key=lambda row: -row["spent_cents"])[:3],
                   "over_budget": [b for b in budgets if b["spent_cents"] > b["limit_cents"]],
                   "note": data["notes"].get(month, "")},
        "tax": tax_view(data),
    }
