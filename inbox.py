"""Which unread mail is important, and why. Pure: no network and no files.

The owner's own choices come first (senders marked always important or not important, then the
priority words). Otherwise it goes by what the mail is: the kind the Claude sync gave it, or, for
mail read with an app password, a few careful clues in the sender and subject.
"""
import re
from email.utils import parseaddr

# Personal mail providers: someone writing from one of these is almost always a person.
PERSONAL = {"gmail.com", "outlook.com", "hotmail.com", "live.com", "icloud.com", "me.com",
            "yahoo.com", "aol.com", "proton.me", "protonmail.com"}
AUTOMATED = re.compile(r"no-?reply|do-?not-?reply|newsletter|notifications?@|notify|marketing|"
                       r"promo|offers?@|deals?@|news@|updates?@|mailer", re.I)
PROMO = re.compile(r"\b(?:sale|deals?|coupon|discount|newsletter|unsubscribe|limited time|"
                   r"free shipping)\b|\d+% off", re.I)
MONEY = re.compile(r"\b(?:invoice|payments?|paycheck|payroll|bill|overdue|past due|due|refund|"
                   r"statement|overdraft|declined|tuition|rent)\b", re.I)
URGENT = re.compile(r"\b(?:urgent|action (?:required|needed)|deadline|interview|exam|"
                    r"security alert|suspicious|expir(?:es|ing))\b", re.I)
KINDS = {"person": "From a person", "money": "Money", "school": "School", "work": "Work",
         "security": "Security"}


def sender_key(sender):
    """The part of a From line that stays the same between messages."""
    name, address = parseaddr(str(sender or ""))
    if "@" in address:
        return address.lower()
    return " ".join(str(sender or "").split()).lower()


def judge(message, priority=(), important=(), muted=()):
    """(is it important, the reason to show)."""
    key = sender_key(message.get("from"))
    if key in muted:
        return False, "You marked this sender not important"
    if key in important:
        return True, "Sender you marked important"
    text = f"{message.get('from', '')} {message.get('subject', '')}".lower()
    word = next((t for t in priority if t in text), None)
    if word:
        return True, f"Your priority word: {word}"
    kind = message.get("kind", "")
    if kind in KINDS:
        return True, KINDS[kind]
    if kind in ("promo", "social"):
        return False, ""
    subject = str(message.get("subject", ""))
    if PROMO.search(subject):
        return False, ""
    if URGENT.search(subject):
        return True, "Needs action"
    if MONEY.search(subject):
        return True, "Money"
    if not kind and not AUTOMATED.search(key) and key.rpartition("@")[2] in PERSONAL:
        return True, "From a person"
    return False, ""


def mark(accounts, priority=(), important=(), muted=()):
    """Set `priority`, `why` and `sender` on every message of every account, in place."""
    for account in accounts or []:
        for message in account["messages"]:
            message["priority"], message["why"] = judge(message, priority, important, muted)
            message["sender"] = sender_key(message.get("from"))
            message["rule"] = ("muted" if message["sender"] in muted else
                               "important" if message["sender"] in important else "auto")
    return accounts


def split(accounts):
    """(important, the rest) across accounts, each in the order the accounts gave them.
    The same mail read twice (app password and Claude sync) is listed once."""
    seen, important, rest = {}, [], []
    for number, account in enumerate(accounts or []):
        name = account.get("account", "")
        for message in account["messages"]:
            key = (name.lower(), message.get("sender"), message.get("subject"))
            if seen.setdefault(key, number) != number:
                continue
            (important if message.get("priority") else rest).append(
                {**message, "account": name, "webmail": account.get("webmail", "gmail")})  # synced mail is Gmail
    return important, rest
