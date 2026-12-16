"""The lock for using Jarvis from a phone.

Jarvis only ever listens on this PC. A phone reaches it through Tailscale, a private network between the owner's own
devices, and then still needs the passcode set here. The passcode and sign-ins are stored only as hashes.
"""
import hashlib
import hmac
import re
import secrets

DAYS = 30            # a phone stays signed in this long
TRIES, WAIT = 5, 15 * 60
GIVE_UP = 20         # this many wrong tries since the last right one turns phone access off
KEEP = 5             # signed-in devices


def empty():
    return {"on": False, "host": "", "salt": "", "code": "", "sessions": {}, "wrong": 0, "wait_until": 0}


def _hash(code, salt):
    return hashlib.pbkdf2_hmac("sha256", code.encode("utf-8"), bytes.fromhex(salt), 200_000).hex()


def set_code(state, code):
    code = str(code)
    if not 6 <= len(code) <= 64:
        raise ValueError("Use a passcode of at least 6 characters.")
    if len(set(code)) < 3 or code in "01234567890123456789" or code in "98765432109876543210":
        raise ValueError("That is too easy to guess.")
    salt = secrets.token_hex(16)
    state.update(salt=salt, code=_hash(code, salt), sessions={}, wrong=0, wait_until=0)


def host_name(text):
    """Only a Tailscale name is accepted, so Jarvis can never answer to a public address."""
    text = str(text).strip().rstrip(".").lower()
    return text if re.fullmatch(r"(?:[a-z0-9-]+\.)+ts\.net", text) else ""


def _key(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def unlock(state, code, now):
    """A new sign-in for the right passcode. Wrong ones slow down and then switch phone access off."""
    if not state["on"] or not state["code"]:
        raise ValueError("Phone access is off. Turn it on at your PC.")
    if now < state["wait_until"]:
        raise ValueError(f"Too many wrong tries. Wait {int((state['wait_until'] - now) // 60) + 1} minutes.")
    if not hmac.compare_digest(_hash(str(code)[:64], state["salt"]), state["code"]):
        state["wrong"] += 1
        if state["wrong"] >= GIVE_UP:
            state.update(on=False, sessions={})
        elif state["wrong"] % TRIES == 0:
            state["wait_until"] = now + WAIT
        return None
    token = secrets.token_urlsafe(32)
    live = sorted(((k, until) for k, until in state["sessions"].items() if until > now), key=lambda s: -s[1])
    state.update(sessions={**dict(live[:KEEP - 1]), _key(token): int(now + DAYS * 86400)}, wrong=0, wait_until=0)
    return token


def signed_in(state, token, now):
    return bool(state["on"] and token and state["sessions"].get(_key(token), 0) > now)
