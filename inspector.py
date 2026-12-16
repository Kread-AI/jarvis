"""The inspector: reads a video's title and caption before the owner checks it off, and flags what could go wrong.

Plain checks, no AI and no cost. It never blocks anything; it only shows flags beside the video.

  stop  = something private could be shown to the world (an email, a phone number, a card number, a word from the
          owner's own "private words" note).
  warn  = something that can get a post removed or break a rule the owner set (income promises, cheat talk,
          hashtag stuffing, an opening greeting when the rules say never, and so on).
  note  = worth a second look.
"""
import re

import memory

PRIVATE_NOTE = "Memory/Private words.md"   # one word or phrase per line; the owner writes it
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
PHONE = re.compile(r"(?<!\d)(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\d)")
MONEY_CLAIM = re.compile(
    r"get rich|guaranteed|passive income|make \$?\d|earn \$?\d|\$\s?\d[\d,]*\s*(?:/|a|per)\s*(?:day|week|month|hour)|"
    r"financial freedom|quit your job|risk.?free|100% (?:win|profit)", re.I)
CHEAT = re.compile(r"\b(?:cheat(?:s|ing|er|ers)?|aim.?bot|wall.?hack|esp hack|hacks?|hacker|dma card|spoofer|"
                   r"unlock all|free skins?)\b", re.I)
GREETING = re.compile(r"^\W*(?:hey|hi|hello|yo|what'?s up|sup|welcome|good (?:morning|evening|afternoon))\b", re.I)
EMOJI = re.compile("[☀-➿\U0001f300-\U0001faff]")
HASHTAG = re.compile(r"(?<!\w)#\w+")
MAX_TITLE = 100        # a YouTube title
MAX_TAGS = 15          # YouTube ignores all of a post's hashtags past this
SHOUT = .7             # share of capital letters in a title that reads as shouting


def context(vault):
    """What the owner's own notes add: private words, and the rules that can be checked by reading text."""
    private = {line.strip(" -*\t").lower() for line in memory.read(vault, PRIVATE_NOTE).splitlines()
               if line.strip() and not line.startswith("#")}
    for name in (memory.ABOUT, "Profile/Contact.md"):
        text = memory.read(vault, name)
        private |= {m.lower() for m in EMAIL.findall(text)} | {re.sub(r"\D", "", m) for m in PHONE.findall(text)}
    rules = " ".join(line for line in memory.read(vault, memory.RULES).splitlines() if line.startswith("- ")).lower()
    return {"private": sorted(p for p in private if len(p) >= 3), "rules": rules}


def _says(rules, *words):
    """Whether a rule forbids the thing: the rules mention it next to "no", "never" or "without"."""
    return any(re.search(rf"(?:no|never|without|don'?t|avoid)\b[^.\n]{{0,40}}\b{word}", rules) for word in words)


def check(draft, ctx):
    title, caption = str(draft.get("title", "")), str(draft.get("caption", ""))
    text = f"{title}\n{caption}"
    flags = []

    def add(level, text):
        flags.append({"level": level, "text": text})

    if EMAIL.search(text):
        add("stop", "Shows an email address.")
    digits = re.sub(r"\D", "", text)
    if PHONE.search(text):
        add("stop", "Shows what looks like a phone number.")
    for pattern, said in memory.HIDDEN:
        if pattern.search(text):
            add("stop", "Shows what looks like a card number, a password or a key.")
            break
    lowered = text.lower()
    for word in ctx.get("private", []):
        if word.isdigit():
            if word in digits:
                add("stop", "Shows one of your private numbers.")
        elif re.search(rf"(?<!\w){re.escape(word)}(?!\w)", lowered):
            add("stop", f"Mentions “{word}”, which is on your private list.")
    if MONEY_CLAIM.search(text):
        add("warn", "Promises or brags about income. Platforms and the FTC want proof for money claims.")
    if CHEAT.search(text):
        add("warn", "Mentions cheats or hacks. It can read as promoting cheating and get the post removed.")
    if len(title) > MAX_TITLE:
        add("warn", f"The title is {len(title)} characters. YouTube cuts it at {MAX_TITLE}.")
    tags = HASHTAG.findall(text)
    if len(tags) > MAX_TAGS:
        add("warn", f"{len(tags)} hashtags. YouTube ignores them all past {MAX_TAGS}.")
    letters = [c for c in title if c.isalpha()]
    if len(letters) >= 8 and sum(c.isupper() for c in letters) / len(letters) > SHOUT:
        add("note", "The title is mostly capital letters.")
    rules = ctx.get("rules", "")
    if GREETING.search(caption) or GREETING.search(title):
        if _says(rules, "greeting", "greet", "hello", "hey", "intro"):
            add("warn", "Opens with a greeting, and a rule says not to.")
    if EMOJI.search(text) and _says(rules, "emoji"):
        add("warn", "Has an emoji, and a rule says not to.")
    if tags and _says(rules, "hashtag"):
        add("warn", "Has hashtags, and a rule says not to.")
    if not caption.strip():
        add("note", "There is no caption.")
    order = {"stop": 0, "warn": 1, "note": 2}
    seen, unique = set(), []
    for flag in sorted(flags, key=lambda f: order[f["level"]]):
        if flag["text"] not in seen:
            seen.add(flag["text"])
            unique.append(flag)
    return unique
