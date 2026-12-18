"""Clients: the people paying for your services, what each one is owed, and when they renew. Pure functions.

jarvis.py loads and saves data/clients.json and logs a payment in the Revenue ledger when you press "Mark paid".
Nothing here contacts anyone or takes a payment. An invoice is a plain HTML page you read and send yourself; it only holds
the payment link the owner typed in.
"""
import calendar
import html
import uuid
from datetime import date

import donate
import services
from money import cents, day, pick, words

STATUSES = ("trial", "active", "paused", "ended")
BILLING = ("monthly", "once")
TESTIMONIALS = ("none", "asked", "received")
LABELS = {"trial": "Free trial", "active": "Paying", "paused": "Paused", "ended": "Ended"}
OFFER_NAMES = {o["id"]: o["name"] for o in services.OFFERS}
MAX = 200
RENEW_SOON = 7


def empty():
    return {"clients": [], "pay_link": ""}


def add_months(day_, months=1):
    month = day_.month - 1 + months
    year, month = day_.year + month // 12, month % 12 + 1
    return date(year, month, min(day_.day, calendar.monthrange(year, month)[1]))


def _clip(text, n):
    return " ".join(str(text or "").split())[:n]


def _clean(raw):
    """One client from a saved file, or None if it is damaged."""
    if not isinstance(raw, dict) or not raw.get("id") or raw.get("offer") not in OFFER_NAMES:
        return None
    out = {"id": str(raw["id"])[:20], "name": _clip(raw.get("name"), 80), "offer": raw["offer"], "plan": _clip(raw.get("plan"), 60),
           "amount_cents": raw.get("amount_cents") if isinstance(raw.get("amount_cents"), int) and 0 <= raw["amount_cents"] <= 100_000_00 else 0,
           "billing": raw.get("billing") if raw.get("billing") in BILLING else "monthly",
           "status": raw.get("status") if raw.get("status") in STATUSES else "trial",
           "owed": raw.get("owed") if isinstance(raw.get("owed"), int) and 0 <= raw["owed"] <= 500 else 0,
           "delivered": raw.get("delivered") if isinstance(raw.get("delivered"), int) and 0 <= raw["delivered"] <= 5000 else 0,
           "testimonial": raw.get("testimonial") if raw.get("testimonial") in TESTIMONIALS else "none",
           "notes": _clip(raw.get("notes"), 400), "paid_on": "", "start": "", "renews": ""}
    for key in ("paid_on", "start", "renews"):
        try:
            out[key] = date.fromisoformat(str(raw.get(key) or "")).isoformat() if raw.get(key) else ""
        except ValueError:
            out[key] = ""
    return out if out["name"] else None


def settings(raw):
    raw = raw if isinstance(raw, dict) else {}
    clients = [c for c in (_clean(x) for x in raw.get("clients", []) if isinstance(x, dict)) if c][:MAX]
    try:
        link = donate.clean_link(raw.get("pay_link", ""))
    except ValueError:
        link = ""
    return {"clients": clients, "pay_link": link}


def _find(state, client_id):
    for c in state["clients"]:
        if c["id"] == client_id:
            return c
    raise ValueError("That client is no longer there.")


def add(state, name, offer, plan, amount, billing, start, today, owed=0):
    state = settings(state)
    if len(state["clients"]) >= MAX:
        raise ValueError("That is as many clients as this page holds.")
    name = words(name, "The client's name", 80)
    if any(c["name"].lower() == name.lower() for c in state["clients"]):
        raise ValueError(f"{name} is already on the list.")
    offer, billing = pick(offer, OFFER_NAMES, "service"), pick(billing, BILLING, "billing")
    amount_cents = cents(amount, "The price", zero=True)       # 0 is a free trial
    start = day(start or today.isoformat())
    owed = int(owed or 0)
    if not 0 <= owed <= 500:
        raise ValueError("Clips a month needs to be a number from 0 to 500.")
    renews = add_months(date.fromisoformat(start)).isoformat() if billing == "monthly" else ""
    state["clients"].append({"id": uuid.uuid4().hex[:10], "name": name, "offer": offer, "plan": _clip(plan, 60), "amount_cents": amount_cents,
                             "billing": billing, "status": "trial" if amount_cents == 0 else "active", "owed": owed, "delivered": 0,
                             "testimonial": "none", "notes": "", "paid_on": "", "start": start, "renews": renews})
    return state


def update(state, client_id, **fields):
    state = settings(state)
    client = _find(state, client_id)
    if "status" in fields:
        client["status"] = pick(fields["status"], STATUSES, "status")
    if "testimonial" in fields:
        client["testimonial"] = pick(fields["testimonial"], TESTIMONIALS, "choice")
    if "notes" in fields:
        client["notes"] = words(fields["notes"], "Notes", 400, required=False)
    if "plan" in fields:
        client["plan"] = words(fields["plan"], "Plan", 60, required=False)
    if "owed" in fields:
        owed = int(fields["owed"])
        if not 0 <= owed <= 500:
            raise ValueError("Clips a month needs to be a number from 0 to 500.")
        client["owed"] = owed
    if "amount" in fields:
        client["amount_cents"] = cents(fields["amount"], "The price", zero=True)
    return state


def deliver(state, client_id, count=1):
    state = settings(state)
    client = _find(state, client_id)
    client["delivered"] = max(0, min(5000, client["delivered"] + int(count)))
    return state


def paid(state, client_id, today):
    """You were paid. Returns (state, what to write in the Revenue ledger). A monthly client starts a new month."""
    state = settings(state)
    client = _find(state, client_id)
    if client["amount_cents"] <= 0:
        raise ValueError("This client has no price yet. Set one first.")
    first = not client["paid_on"]
    if client["status"] == "trial":
        client["status"] = "active"
    if client["billing"] == "monthly":
        if not client["renews"]:                        # a free trial turns into a paying month starting today
            client["renews"], client["delivered"] = add_months(today).isoformat(), 0
        elif not first:                                 # the first payment covers the month already running
            client["renews"] = add_months(max(date.fromisoformat(client["renews"]), today)).isoformat()
            client["delivered"] = 0
    client["paid_on"] = today.isoformat()
    return state, {"amount": f"{client['amount_cents'] / 100:.2f}", "note": f"{client['name']}: {client['plan'] or OFFER_NAMES[client['offer']]}"[:80]}


def remove(state, client_id):
    state = settings(state)
    state["clients"].remove(_find(state, client_id))
    return state


def set_pay_link(state, link):
    return {**settings(state), "pay_link": donate.clean_link(link)}


def view(state, today):
    state = settings(state)
    order = {s: i for i, s in enumerate(("active", "trial", "paused", "ended"))}
    rows, mrr, soon = [], 0, []
    for c in sorted(state["clients"], key=lambda c: (order[c["status"]], c["name"].lower())):
        left = (date.fromisoformat(c["renews"]) - today).days if c["renews"] and c["status"] in ("active", "trial") else None
        if c["status"] == "active" and c["billing"] == "monthly":
            mrr += c["amount_cents"]
        if left is not None and left <= RENEW_SOON and c["status"] == "active":
            soon.append(c["name"])
        rows.append({**c, "offer_name": OFFER_NAMES[c["offer"]], "status_label": LABELS[c["status"]], "renews_in": left,
                     "late": left is not None and left < 0, "price_text": _price(c)})
    active = sum(1 for c in state["clients"] if c["status"] == "active")
    return {"clients": rows, "pay_link": state["pay_link"], "statuses": [{"id": s, "label": LABELS[s]} for s in STATUSES],
            "offers": [{"id": k, "name": v} for k, v in OFFER_NAMES.items()],
            "totals": {"active": active, "trials": sum(1 for c in state["clients"] if c["status"] == "trial"),
                       "mrr_cents": mrr, "renewing_soon": soon},
            "next": _next(state, rows, soon)}


def _price(c):
    if not c["amount_cents"]:
        return "Free"
    return f"${c['amount_cents'] / 100:,.2f}".replace(".00", "") + (" a month" if c["billing"] == "monthly" else " once")


def _next(state, rows, soon):
    if not rows:
        return "No clients yet. When someone says yes, add them here and the page keeps track of what you owe them."
    if soon:
        return f"{soon[0]} renews within {RENEW_SOON} days. Ask to continue and send an invoice."
    short = next((r for r in rows if r["status"] in ("active", "trial") and r["owed"] and r["delivered"] < r["owed"]), None)
    if short:
        return f"{short['name']}: {short['delivered']} of {short['owed']} clips delivered this month."
    ask = next((r for r in rows if r["status"] == "active" and r["testimonial"] == "none"), None)
    if ask:
        return f"Ask {ask['name']} for an honest review. A real one only, and say if it came with a discount."
    return "Everyone is up to date."


def invoice(client, pay_link, sender, today):
    """One page to read and send yourself. It holds the owner's own payment link and nothing else about how to pay."""
    e = lambda t: html.escape(str(t), quote=True)  # noqa: E731
    number = f"{today.strftime('%Y%m')}-{client['id'][:4].upper()}"
    amount = f"${client['amount_cents'] / 100:,.2f}"
    what = f"{OFFER_NAMES[client['offer']]}" + (f" ({client['plan']})" if client["plan"] else "")
    period = " (monthly)" if client["billing"] == "monthly" else ""
    pay = (f'<p><a class="pay" href="{e(pay_link)}">Pay {e(amount)} online</a></p><p class="small">Or reply to this message and we will work out another way.</p>'
           if pay_link else '<p>Reply to this message and we will agree how to pay.</p>')
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Invoice {e(number)}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{{font:16px/1.55 system-ui,Segoe UI,sans-serif;color:#1c2330;max-width:640px;margin:32px auto;padding:0 18px}}
h1{{font-size:1.6rem;margin:0 0 4px}} table{{width:100%;border-collapse:collapse;margin:18px 0}}
td,th{{text-align:left;padding:10px 6px;border-bottom:1px solid #d9dee6}} td:last-child,th:last-child{{text-align:right}}
.pay{{display:inline-block;background:#1c5fd6;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px}}
.small{{color:#5b6573;font-size:.9rem}}
</style></head><body>
<h1>Invoice {e(number)}</h1>
<p class="small">{e(today.isoformat())}{(' &middot; From ' + e(sender)) if sender else ''}</p>
<p>Bill to: <strong>{e(client['name'])}</strong></p>
<table><tr><th>Description</th><th>Amount</th></tr>
<tr><td>{e(what)}{e(period)}</td><td>{e(amount)}</td></tr>
<tr><th>Total due</th><th>{e(amount)}</th></tr></table>
{pay}
<p class="small">Thank you. No results are promised: views and followers depend on things outside anyone's control.</p>
</body></html>"""
