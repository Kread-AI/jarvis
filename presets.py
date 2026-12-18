"""Quick helpers: ready-made messages and small answers that need no AI and no internet.

Pick a helper, fill in a few blanks, copy the result. Everything here is a fixed template or a few lines of arithmetic, so it
works the day Jarvis is installed, costs nothing and never sends your words anywhere. Connecting an AI later adds free-form
answers; these stay as the fast, private path. Pure functions.
"""
import re

GROUPS = ("Messages", "Money", "Videos", "Planning")


def _t(text, **fields):
    return text.format(**{k: (str(v).strip() or "…") for k, v in fields.items()})


def _hashtags(topic, extra=()):
    words = [re.sub(r"[^a-z0-9]", "", w.lower()) for w in str(topic).split()]
    tags = [w for w in words if len(w) >= 4][:3] + list(extra)
    return " ".join("#" + t for t in dict.fromkeys(tags))


def _titles(f):
    topic, n = f["topic"].strip() or "this", f["number"].strip() or "3"
    return "\n".join([
        f"{n} things nobody tells you about {topic}",
        f"I tried {topic} so you do not have to",
        f"Stop doing {topic} the hard way",
        f"The {topic} mistake I made for years",
        f"{topic}: what I would do if I started today",
        f"{n} quick tips for {topic}",
        f"Why {topic} is easier than you think",
    ])


def _caption(f):
    topic, ask = f["topic"].strip() or "this", f["ask"].strip() or "Follow for more"
    return f"{topic[:1].upper() + topic[1:]}, in under a minute.\n\n{ask}.\n\n{_hashtags(topic, ('shorts', 'fyp'))}"


def _afford(f):
    try:
        income, bills, price, saved = (float(f[k].replace("$", "").replace(",", "") or 0) for k in ("income", "bills", "price", "saved"))
    except ValueError:
        raise ValueError("Type the amounts as numbers, like 1200 or 49.99.")
    spare = income - bills
    if price <= 0:
        raise ValueError("Type what it costs.")
    if saved >= price and spare >= 0:
        verdict = f"Yes. You could pay ${price:,.2f} from savings and still have ${spare:,.2f} spare each month."
    elif spare > 0:
        months = -(-price // spare)
        verdict = (f"Not from savings yet. At ${spare:,.2f} spare a month it would take about {int(months)} "
                   f"month{'s' if months != 1 else ''} to save ${price:,.2f}" + (f" (you already have ${saved:,.2f})." if saved else "."))
    else:
        verdict = f"Not right now: your bills (${bills:,.2f}) are as much as your income (${income:,.2f}). Fix that first."
    return verdict + "\n\nThis is simple arithmetic on the numbers you typed, not financial advice."


def _week(f):
    days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]
    tasks = [t.strip(" -•\t") for t in re.split(r"[\n;,]+", f["tasks"]) if t.strip(" -•\t")]
    if not tasks:
        raise ValueError("List a few things you want to get done.")
    plan = {d: [] for d in days}
    for i, task in enumerate(tasks[:20]):
        plan[days[i % 5]].append(task)
    return "\n".join(f"{d}: {', '.join(v) if v else 'rest, or catch up'}" for d, v in plan.items())


TEMPLATES = [
    {"id": "yes", "group": "Messages", "title": "Say yes", "fields": [("name", "Their name", "Sam"), ("what", "What you are saying yes to", "the meeting on Friday")],
     "text": "Hi {name},\n\nYes, {what} works for me. Thank you for thinking of me.\n\nBest,"},
    {"id": "no", "group": "Messages", "title": "Politely say no", "fields": [("name", "Their name", "Sam"), ("what", "What you are turning down", "the extra project")],
     "text": "Hi {name},\n\nThank you for asking about {what}. I have to say no this time, because my plate is full right now. I hope it goes well, and please ask me again another time.\n\nBest,"},
    {"id": "later", "group": "Messages", "title": "Ask for more time", "fields": [("name", "Their name", "Sam"), ("what", "What it is about", "the report"), ("when", "New date", "next Wednesday")],
     "text": "Hi {name},\n\nI need a little more time on {what}. Could I get it to you by {when}? Thank you for your patience.\n\nBest,"},
    {"id": "followup", "group": "Messages", "title": "Follow up (no reply yet)", "fields": [("name", "Their name", "Sam"), ("what", "What you wrote about", "the quote")],
     "text": "Hi {name},\n\nJust checking in on {what}. No rush, and if now is not a good time, tell me and I will leave it. Thanks.\n\nBest,"},
    {"id": "thanks", "group": "Messages", "title": "Say thank you", "fields": [("name", "Their name", "Sam"), ("what", "What they did", "helping me move")],
     "text": "Hi {name},\n\nThank you so much for {what}. It made a real difference, and I appreciate it.\n\nBest,"},
    {"id": "review", "group": "Messages", "title": "Ask for a review", "fields": [("name", "Their name", "Sam"), ("what", "What you did for them", "set up their new laptop")],
     "text": "Hi {name},\n\nI hope you are happy with how {what} went. If you were, would you write one or two sentences I could share as a review? If something was not right, tell me and I will fix it.\n\nThank you,"},
    {"id": "invoice", "group": "Money", "title": "Friendly payment reminder", "fields": [("name", "Their name", "Sam"), ("amount", "Amount", "$120"), ("when", "Due date", "December 1")],
     "text": "Hi {name},\n\nA quick reminder that the {amount} for my work was due on {when}. If you have already paid, thank you, and please ignore this. If not, could you send it this week?\n\nThanks,"},
    {"id": "afford", "group": "Money", "title": "Can I afford it?", "fields": [("income", "Money in each month", "2400"), ("bills", "Bills each month", "1900"), ("price", "What it costs", "600"), ("saved", "Savings you could use", "200")],
     "make": _afford},
    {"id": "titles", "group": "Videos", "title": "Video title ideas", "fields": [("topic", "What the video is about", "budget meal prep"), ("number", "A number for the list titles", "3")],
     "make": _titles},
    {"id": "caption", "group": "Videos", "title": "Caption and hashtags", "fields": [("topic", "What the video is about", "budget meal prep"), ("ask", "What viewers should do", "Follow for a new recipe each week")],
     "make": _caption},
    {"id": "week", "group": "Planning", "title": "Plan my week", "fields": [("tasks", "Things to get done (one per line)", "Pay the electric bill\nCall the dentist\nFinish the report")],
     "make": _week},
    {"id": "agenda", "group": "Planning", "title": "Meeting agenda", "fields": [("topic", "What the meeting is for", "Planning the launch"), ("minutes", "How long (minutes)", "30")],
     "text": "Meeting: {topic} ({minutes} minutes)\n\n1. Why we are here (2 min)\n2. Where things stand\n3. What is blocking us\n4. Decisions we need today\n5. Who does what, and by when\n\nEnd by reading the list in step 5 out loud."},
]
BY_ID = {t["id"]: t for t in TEMPLATES}


def listing():
    return [{"group": g, "helpers": [{"id": t["id"], "title": t["title"],
                                      "fields": [{"key": k, "label": label, "hint": hint} for k, label, hint in t["fields"]]}
                                     for t in TEMPLATES if t["group"] == g]} for g in GROUPS]


def render(helper_id, fields):
    """The finished text for one helper. Raises ValueError for an unknown helper or bad numbers."""
    template = BY_ID.get(helper_id)
    if not template:
        raise ValueError("That helper is not on the list.")
    fields = fields if isinstance(fields, dict) else {}
    clean = {k: " ".join(str(fields.get(k, "")).split()) if k != "tasks" else str(fields.get(k, ""))[:1500]
             for k, _, _ in template["fields"]}
    clean = {k: v[:200] if k != "tasks" else v for k, v in clean.items()}
    if "make" in template:
        return template["make"](clean)
    return _t(template["text"], **clean)
