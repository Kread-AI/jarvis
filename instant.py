"""Questions Jarvis can answer from its own records, at once and without using any AI.

Only a whole sentence that is exactly one of these counts, so a real question that merely mentions money or videos
still goes to the AI.
"""
import re

_PART = {
    "rundown": r"(?:give me |what s |whats )?(?:the |a |my )?(?:quick )?run ?down(?: for today)?|catch me up|quick brief(?:ing)?",
    "needs": r"what (?:needs me|needs my attention|is on my list|s on my list|do i (?:need|have) to do)(?: today)?",
    "videos": r"(?:how many|what) videos (?:are )?(?:waiting|left|to (?:review|check off))(?: for me)?",
    "savings": r"how much (?:have i saved|is in (?:the |my )?trip (?:fund|savings))(?: for trip)?|"
               r"how close am i(?: to trip)?|how s (?:the |my )?trip (?:fund|tower|savings)(?: doing)?",
    "boss": r"how (?:is|s) the boss(?: doing)?|boss (?:health|status)",
    "views": r"how are my videos doing|how many views (?:do i have|have i got)",
    "usage": r"how much (?:of my )?(?:ai|claude|plan)(?: usage| use)?(?: have i used| is left)?|(?:ai|claude) usage",
}
ASKS = {name: re.compile(pattern) for name, pattern in _PART.items()}


def which(message):
    """The question being asked, or None."""
    said = " ".join(re.sub(r"[^a-z0-9 ]+", " ", str(message).lower()).split())
    said = re.sub(r"^(?:(?:hey|ok|okay|yo) )?(?:jarvis )?|(?: please| sir| jarvis)+$", "", said).strip()
    said = re.sub(r"^please ", "", said)
    return next((name for name, pattern in ASKS.items() if pattern.fullmatch(said)), None)


def _n(count, one):
    return f"{count:,} {one}{'' if count == 1 else 's'}"


def _money(cents):
    return f"${cents / 100:,.0f}" if cents % 100 == 0 else f"${cents / 100:,.2f}"


def say(name, facts):
    """The answer, in plain sentences. `facts` holds only what this question needs."""
    if name == "needs":
        needs = facts["needs"]
        if not needs:
            return "Nothing is on your list, sir."
        top = "; ".join(str(n).rstrip(" .") for n in needs[:3])
        more = f" And {len(needs) - 3} more." if len(needs) > 3 else ""
        return f"{_n(len(needs), 'thing')} on your list. First: {top}.{more}"
    if name == "videos":
        count = facts["videos"]
        return (f"{_n(count, 'video')} waiting for your check-off. Say review my videos to go through them."
                if count else "No videos are waiting for you.")
    if name == "savings":
        goal = facts["tower"]
        if not goal:
            return "You have no savings goal yet. Add one in My Money."
        left = max(0, goal["target_cents"] - goal["saved_cents"])
        return (f"{_money(goal['saved_cents'])} of {_money(goal['target_cents'])} for {goal['name']}, "
                f"{goal['percent']} percent. " + (f"{_money(left)} to go." if left else "You are there."))
    if name == "boss":
        foe = facts["boss"]
        return (f"{foe['name']} has {foe['health']} of {foe['max']} health left. A posted video takes 40."
                if foe["health"] else f"{foe['name']} is beaten for this week.")
    if name == "views":
        won = facts["trophies"]
        if not won["count"]:
            return "No videos are tracked yet. Add an account on the Social accounts page."
        return (f"{_n(won['count'], 'video')} with {_n(won['views'], 'view')} between them. "
                f"The best one has {_n(won['best'][0]['views'], 'view')}.")
    if name == "usage":
        meters = facts["usage"]
        if not meters:
            return "I have no Claude reading yet."
        return "Claude: " + ", ".join(f"{m['used_percent']} percent used {m['label'].lower()}" for m in meters) + "."
    if name == "rundown":
        parts = [say(each, facts) for each in ("needs", "videos", "savings", "boss")]
        return " ".join(p.replace(" Say review my videos to go through them.", "") for p in parts)
    raise ValueError("Unknown question.")


# Which records each question reads.
NEEDS_FACTS = {"needs": ("needs",), "videos": ("videos",), "savings": ("tower",), "boss": ("boss",),
               "views": ("trophies",), "usage": ("usage",), "rundown": ("needs", "videos", "tower", "boss")}
