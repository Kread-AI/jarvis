"""Settings for "talk to Jarvis from anywhere": the hold-to-talk key, the double clap and the morning rundown.

Plain rules only; ear.py does the listening and jarvis.py keeps the file. Nothing here touches the microphone.
"""
import re
from datetime import datetime, timedelta

# id -> (label, Windows virtual-key code). Caps Lock is left out because pressing it changes typing.
KEYS = {
    "rctrl": ("Right Ctrl", 0xA3),
    "f8": ("F8", 0x77),
    "pause": ("Pause", 0x13),
    "scroll": ("Scroll Lock", 0x91),
    "mouse4": ("Mouse side button (back)", 0x05),
    "mouse5": ("Mouse side button (forward)", 0x06),
}
MODIFIERS = {"rctrl"}  # a key that is also held for shortcuts, so a chord must not count as talking
WINDOW_HOURS = 3  # a rundown missed because the PC was asleep is still given for this long


def empty():
    return {"hold": True, "key": "rctrl", "clap": False, "rundown": False, "rundown_time": "08:00",
            "rundown_last": "", "voice": "kokoro:bm_george", "selection": False}


def clean(body, old):
    """The saved settings with whatever the page sent applied. Raises ValueError for a plain reason."""
    new = {**empty(), **old}
    for flag in ("hold", "clap", "rundown", "selection"):
        if flag in body:
            new[flag] = bool(body[flag])
    if "key" in body:
        if body["key"] not in KEYS:
            raise ValueError("Pick one of the listed keys.")
        new["key"] = body["key"]
    if "rundown_time" in body:
        if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", str(body["rundown_time"])):
            raise ValueError("Pick a time for the rundown.")
        new["rundown_time"] = body["rundown_time"]
    if "ran" in body:  # the helper says it gave today's rundown
        new["rundown_last"] = re.sub(r"[^0-9-]", "", str(body["ran"]))[:10]
    return new


# Highlighted text is only read when the spoken words point at it ("make this shorter"), never on every question.
POINTS = re.compile(r"\b(this|that|these|those|selected|selection|highlighted|it)\b", re.I)
EDITS = re.compile(r"^\W*(?:(?:please|can you|could you|jarvis)\W+)*(?:make|rewrite|shorten|lengthen|fix|translate|improve|"
                   r"rephrase|reword|proofread|summari[sz]e|simplify|polish|clean up|reply|respond|turn)\b", re.I)
# Programs where Ctrl+C means "stop", not "copy": the helper never sends it there.
NO_COPY = ("consolewindowclass", "cascadia_hosting_window_class", "mintty", "virtualconsoleclass", "putty")


def wants_selection(text):
    return bool(POINTS.search(text))


def is_edit(text):
    return bool(EDITS.search(text))


def copy_is_safe(window_class):
    return str(window_class).lower() not in NO_COPY


def wanted(config):
    return bool(config["hold"] or config["clap"] or config["rundown"])


def rundown_due(config, now):
    """Whether this is the moment for the morning rundown: after the chosen time, once a day."""
    if not config["rundown"] or config["rundown_last"] == now.date().isoformat():
        return False
    hour, minute = map(int, config["rundown_time"].split(":"))
    start = datetime.combine(now.date(), datetime.min.time()).replace(hour=hour, minute=minute)
    return start <= now < start + timedelta(hours=WINDOW_HOURS)


def view(config, running):
    return {**config, "running": running, "keys": [{"id": k, "label": v[0]} for k, v in KEYS.items()]}
