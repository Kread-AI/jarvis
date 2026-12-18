"""The Donate tab: one link the owner chooses, shown as a button. Pure functions.

Nothing here knows a payment account. The owner pastes the page they already have (GitHub Sponsors, Ko-fi, Buy Me a
Coffee, a payment link) and Jarvis only opens it. Money goes straight to that page; Jarvis never holds or moves it.
"""
from urllib.parse import urlparse

MAX = 300


def clean_link(text):
    """'' to clear the link, or a plain https address. Anything else is refused with a sentence the owner can act on."""
    text = str(text or "").strip()
    if not text:
        return ""
    if len(text) > MAX or any(c.isspace() for c in text):
        raise ValueError("That does not look like one web address. Paste just the link, starting with https://.")
    parts = urlparse(text)
    if parts.scheme != "https" or not parts.hostname or "." not in parts.hostname or parts.username or parts.password:
        raise ValueError("Use a link that starts with https:// (a donate page you already have).")
    return text


def settings(raw):
    raw = raw if isinstance(raw, dict) else {}
    try:
        return {"link": clean_link(raw.get("link", ""))}
    except ValueError:
        return {"link": ""}


def set_link(state, link):
    return {**settings(state), "link": clean_link(link)}


def view(state):
    link = settings(state)["link"]
    return {"link": link, "host": urlparse(link).hostname if link else "", "set": bool(link)}
