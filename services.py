"""Services: the paid things Jarvis helps you sell, what each one includes, how you deliver it, and the terms.

Two offers, clips first. Each price is saved here (a caller may pass the clips price in instead, as the maker's own copy does). Pure functions: jarvis.py loads and saves data/services.json.

The numbers on the cards are asking prices from public pages and one beginner's review (see road.py for the sources). They
are not what people earn. The terms are a plain-language starting point, not legal advice.
"""

STATUSES = ("idea", "ready", "selling")
STATUS_LABELS = {"idea": "Idea", "ready": "Ready to sell", "selling": "Selling"}

OFFERS = [
    {"id": "clips", "name": "Clips for creators",
     "line": "Cut a creator's long videos into short vertical clips with titles, ready for TikTok, Shorts and Reels.",
     "includes": ["Unlimited clips: as many as you want from the videos you send, 25 to 30 seconds each, with a title and caption",
                  "Three free sample clips first, so they can judge before paying",
                  "One round of changes per clip",
                  "Fair use: your own videos only, worked through in the order you send them, usually within 2 business days each"],
     "checklist": [("samples", "Make 3 free sample clips from their latest video"),
                   ("proposal", "Send the proposal page with two plans and a price"),
                   ("agree", "Get a yes in writing (a reply is enough) and send the terms below"),
                   ("first", "Deliver the first month's clips and ask for changes"),
                   ("paid", "Get paid and write the payment down"),
                   ("renew", "A week before the month ends, ask to continue")],
     "reality": "Clipping retainers are advertised at about $500 to $2,000 a month per client. Those are asking prices from "
                "agencies, not what people earn. Test it: three free clips, then a monthly price.",
     "first": "Pick 5 small creators whose long videos have no clips, cut 3 clips from each, and send them.",
     "suggested": "$199 a month, unlimited clips. A flat price with no counting is easy to say yes to. Raise it after 3 happy clients.",
     "suggested_price": "$199 a month, unlimited clips"},
    {"id": "setup", "name": "Personal Jarvis setup",
     "line": "Install Jarvis for someone, connect what they use, and show them how to run it.",
     "includes": ["Install and first run on their PC, in one sitting",
                  "Connect their accounts themselves (you never take their passwords)",
                  "A short walk-through and one written page of how to use it",
                  "Two weeks of questions answered"],
     "checklist": [("call", "A 15 minute call: what they want it to do, and what they must not let it do"),
                   ("agree", "Agree the price and the terms below before you start"),
                   ("install", "Install together on their PC (screen share or in person)"),
                   ("connect", "They sign in to each account themselves; you never see a password"),
                   ("tour", "Walk through the parts they will use, with their own data"),
                   ("paid", "Get paid and write the payment down"),
                   ("review", "Ask for a written review and time how long it took")],
     "reality": "Small-business automation is advertised at $500 to $1,500 a month, but one beginner review worked out to about "
                "$15.73 an hour after tools and taxes. Start with a friend at a low price and time the job.",
     "first": "Offer one friend a free setup in exchange for a written review.",
     "suggested": "$79 once. It is low on purpose: the free Jarvis is on GitHub, so you are selling the setup, not the software. "
                  "Add a $29 a month support plan later.",
     "suggested_price": "$79 once"},
]
IDS = [o["id"] for o in OFFERS]


def empty():
    return {"offers": {}}


def _clip(text, n):
    return " ".join(str(text or "").split())[:n]


def settings(raw):
    raw = raw if isinstance(raw, dict) else {}
    out = {}
    for oid, saved in (raw.get("offers") if isinstance(raw.get("offers"), dict) else {}).items():
        if oid not in IDS or not isinstance(saved, dict):
            continue
        steps = {s for s, _ in next(o for o in OFFERS if o["id"] == oid)["checklist"]}
        out[oid] = {"price": _clip(saved.get("price"), 80),
                    "status": saved.get("status") if saved.get("status") in STATUSES else "idea",
                    "done": sorted(s for s in (saved.get("done") if isinstance(saved.get("done"), list) else []) if s in steps)}
    return {"offers": out}


def _entry(state, oid):
    if oid not in IDS:
        raise ValueError("That service is not on the list.")
    return {"price": "", "status": "idea", "done": [], **settings(state)["offers"].get(oid, {})}


def _put(state, oid, entry):
    state = settings(state)
    state["offers"][oid] = entry
    return state


def set_price(state, oid, price):
    return _put(state, oid, {**_entry(state, oid), "price": _clip(price, 80)})


def set_status(state, oid, status):
    if status not in STATUSES:
        raise ValueError("Choose idea, ready or selling.")
    return _put(state, oid, {**_entry(state, oid), "status": status})


def tick(state, oid, step, on):
    entry = _entry(state, oid)
    if step not in {s for s, _ in next(o for o in OFFERS if o["id"] == oid)["checklist"]}:
        raise ValueError("That step is not on the checklist.")
    done = set(entry["done"])
    if on:
        done.add(step)
    else:
        done.discard(step)
    return _put(state, oid, {**entry, "done": sorted(done)})


def terms(oid, price):
    """A short plain-language agreement to paste into a message. Not legal advice."""
    offer = next((o for o in OFFERS if o["id"] == oid), None)
    if not offer:
        raise ValueError("That service is not on the list.")
    cost = price.strip() if price and price.strip() else "[price: fill this in]"
    lines = [f"Terms for: {offer['name']}", "",
             "What you get:"] + [f"- {item}" for item in offer["includes"]] + [
             "", f"Price: {cost}", "Payment: before the work starts, or half before and half on delivery. Say which you prefer.",
             "Changes: one round of changes is included. More rounds are priced separately.",
             "Your content stays yours. I use it only to make what you asked for and delete my copies when we finish.",
             "Passwords: I never ask for them. You sign in to your own accounts.",
             "Stopping: either of us can stop at any time. Work already delivered is paid for; unused prepayment is returned.",
             "No results are promised. Views, followers and sales depend on things I do not control.",
             "", "This is a plain-language starting point, not legal advice."]
    return "\n".join(lines)


def view(state, clips_price=None):
    """Everything the page shows. The maker's own copy passes the clips price in; here each price is saved with its service."""
    saved = settings(state)["offers"]
    cards = []
    for offer in OFFERS:
        entry = {"price": "", "status": "idea", "done": [], **saved.get(offer["id"], {})}
        from_pitch = offer["id"] == "clips" and clips_price is not None
        price = _clip(clips_price, 80) if from_pitch else entry["price"]
        steps = [{"id": s, "text": t, "done": s in entry["done"]} for s, t in offer["checklist"]]
        nxt = next((s for s in steps if not s["done"]), None)
        cards.append({"id": offer["id"], "name": offer["name"], "line": offer["line"], "includes": offer["includes"],
                      "reality": offer["reality"], "first": offer["first"], "suggested": offer["suggested"],
                      "suggested_price": offer["suggested_price"], "price": price, "price_from_pitch": from_pitch,
                      "status": entry["status"], "steps": steps, "next": nxt["text"] if nxt else "All steps done.",
                      "done": len(entry["done"]), "total": len(steps), "terms": terms(offer["id"], price)})
    return {"offers": cards, "statuses": [{"id": s, "label": STATUS_LABELS[s]} for s in STATUSES]}
