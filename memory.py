"""The memory bank: a folder of Markdown notes that Obsidian can open as a vault.

About Me.md            your debrief
Memory/Remembered.md   things you said "remember that ..." about
Memory/Rules.md        how you told Jarvis to behave (always read)
Memory/Priorities.md   what matters most to you right now (always read)
Memory/<Topic>.md     facts Jarvis learned from what you said
Memory/Archive.md      facts that were replaced (kept, not used)
Journal/<date>.md      what you and Jarvis talked about
Drafts/<title>.md      work Jarvis wrote for you, waiting for your review
Logs/Budget, Plans     what you ran through the shortcut buttons (newest at the bottom)
App/<page>.md          what is saved in the app right now, rewritten after every change (always read)
Jobs/<job>.md          one note per repeat task: its steps, what to read first, what was learned
Any other note in the vault is searched when it is relevant. A "Keywords:" line near the top of a
note helps Jarvis find it.
"""
import json
import os
import re
import threading
from datetime import datetime
from pathlib import Path

ABOUT = "About Me.md"
REMEMBERED = "Memory/Remembered.md"
ARCHIVE = "Memory/Archive.md"
GUIDE = "Start Here.md"
RULES = "Memory/Rules.md"
PRIORITIES = "Memory/Priorities.md"
STANDING = (RULES, PRIORITIES)  # read every time, however much else there is
TOPICS = ["Rules", "Priorities", "About Me", "People", "Preferences", "Goals and Projects",
          "Routines", "Other"]
JOBS = "Jobs"
LEARNED = "## What I learned"
LOCK = threading.RLock()

GUIDE_TEXT = """# Jarvis memory bank

Jarvis reads and writes the notes in this folder. Open the folder in Obsidian to see them.

- **About Me**: your debrief. Write whatever Jarvis should always know.
- **Memory**: facts you asked it to remember and facts it learned. Edit or delete any line.
  **Rules** (how to behave) and **Priorities** (what matters most) are read every time.
- **Journal**: your conversations, one note per day.
- **Jobs**: one note per repeat task (debrief, budget check, study plan). Each lists its steps and the
  notes to read first. When you correct how a job went, Jarvis adds a dated line under "What I learned".
- Add your own notes anywhere here. Jarvis looks them up when they are relevant.

Never put passwords or card numbers in this folder.
"""

# Things that should never be written down automatically.
SENSITIVE = re.compile(r"password|passcode|\bpin\b|api[ _-]?key|\bssn\b|social security|"
                       r"(?:\d[ -]?){9,}", re.I)

STOP_WORDS = set("about after again also and are been but can could did does for from had has have "
                 "how into just like me my not now our out please should some tell than that the "
                 "their them then there these they thing this was what when where which who why "
                 "will with would you your jarvis jarvis".split())


def default_path():
    return Path(os.environ.get("JARVIS_VAULT") or Path.home() / "JARVIS Memory")


def ensure(vault):
    for folder in ("Memory", "Journal"):
        (vault / folder).mkdir(parents=True, exist_ok=True)
    seed_jobs(vault)
    guide = vault / GUIDE
    if not guide.exists():
        guide.write_text(GUIDE_TEXT, encoding="utf-8")


def read(vault, name):
    try:
        return (vault / name).read_text(encoding="utf-8-sig", errors="replace")
    except OSError:
        return ""


def write(vault, name, text):
    with LOCK:
        path = vault / name
        path.parent.mkdir(parents=True, exist_ok=True)
        temp = path.with_name(path.name + ".tmp")
        temp.write_text(text, encoding="utf-8")
        os.replace(temp, path)


def append(vault, name, text):
    with LOCK:
        path = vault / name
        path.parent.mkdir(parents=True, exist_ok=True)
        old = read(vault, name)
        with path.open("a", encoding="utf-8") as f:
            f.write(("\n" if old and not old.endswith("\n") else "") + text)


# Taken out of anything written down word for word, so a secret said or typed in a message is not kept.
HIDDEN = (
    (re.compile(r"\b(?:\d[ -]?){12,18}\d\b"), "[number left out]"),  # card numbers; phone numbers stay
    (re.compile(r"\b\d{3}-\d{2}-\d{4}\b"), "[number left out]"),  # Social Security
    (re.compile(r"\b((?:account|routing)(?: number)?\s*(?:is|:|=|#)?\s*)\d{6,}", re.I), r"\1[left out]"),
    (re.compile(r"\b(password|passcode|pin|login code|verification code|security code)"
                r"(\s*(?:is|:|=)\s*)\S+", re.I), r"\1\2[left out]"),
    (re.compile(r"\b(?:sk-[\w-]{16,}|xi-[\w-]{16,}|(?:0x)?[0-9a-fA-F]{64})\b"), "[key left out]"),
)


def scrub(text):
    for pattern, put in HIDDEN:
        text = pattern.sub(put, text)
    return text


def remember(vault, note):
    append(vault, REMEMBERED, f"- {scrub(' '.join(note.split()))}\n")


def journal(vault, said, reply):
    now = datetime.now()
    name = f"Journal/{now:%Y-%m-%d}.md"
    heading = "" if (vault / name).exists() else f"# {now:%A, %B %d %Y}\n"
    append(vault, name, f"{heading}\n## {now:%I:%M %p}\n**Me:** {scrub(said)}\n\n**Jarvis:** {scrub(reply)}\n")


def save_draft(vault, title, text):
    """Keep written work as its own note. Never overwrites an earlier draft."""
    safe = " ".join(re.sub(r"[^\w \-]", " ", title).split())[:60] or "Draft"
    with LOCK:
        name, number = f"Drafts/{safe}.md", 1
        while (vault / name).exists():
            number += 1
            name = f"Drafts/{safe} {number}.md"
        write(vault, name, f"Status: waiting for your review ({datetime.now():%Y-%m-%d})\n\n"
                           f"# {safe}\n\n{text}\n")
    return name


LOG_KEYWORDS = {
    "Budget": "money budget paycheck pay tips savings spending bills Trip totals saved",
    "Plans": "plans plan week todo deadline deadlines schedule plate upcoming",
}


def log(vault, kind, said, reply):
    """A running record, so the next budget or plan question starts from the newest numbers."""
    name = f"Logs/{kind}.md"
    heading = "" if (vault / name).exists() else f"# {kind} log\nKeywords: {LOG_KEYWORDS[kind]}\n"
    append(vault, name, f"{heading}\n## {datetime.now():%Y-%m-%d %I:%M %p}\n**Me:** {scrub(said)}\n\n"
                        f"**Jarvis:** {scrub(reply)}\n")


# ---------------------------------------------------------------- jobs

def _job(title, keywords, used, reads, steps):
    links = "\n".join(f"- [[{name}]]" for name in reads)
    numbered = "\n".join(f"{i}. {step}" for i, step in enumerate(steps, 1))
    return (f"# Job: {title}\nKeywords: {keywords}\nUsed when: {used}\n\n"
            "Follow the steps. Open only the notes listed here. Never make anything up: if something is "
            "missing, say so, or write None.\n\n"
            f"## Read first\n{links}\n\n## Steps\n{numbered}\n\n{LEARNED}\n")


DEFAULT_JOBS = {
    "Debrief": _job(
        "Debrief", "debrief briefing brief", "I press Brief me or ask for my debrief.",
        ["Account Alerts", "School"],
        ["Start with anything urgent or tied to my priorities.",
         "Then my schedule for today and tomorrow, then email, then social messages, then weather.",
         "Leave out promotions. Never read out codes, passwords or card numbers.",
         "Keep it under a minute when spoken. End with the one or two things to do first, then ask "
         "what I want to do next.",
         "If a source is not connected or could not be read, say so in one short line. Do not fill it in."]),
    "Budget check": _job(
        "Budget check", "budget paycheck tips split savings",
        "I report a paycheck or tips, or ask where my money stands.", ["Money", "Budget"],
        ["Use the newest totals in the Budget log. If there is no log yet, use the Money note.",
         "Apply the budget system in the Money note unless I say I am changing it. Show the math in "
         "plain words.",
         "Never guess an amount. If a number is missing, ask for it or write [CHECK].",
         "End with one line: Totals now: savings, trip lodging, trip spending money."]),
    "Trip check": _job(
        "Trip check", "trip check lodging", "I ask how the Trip trip is going.",
        ["Trip", "Money", "Budget"],
        ["Cover money saved, what is still needed, lodging status, days left, and my next move.",
         "Prices and availability change: say when one needs rechecking. Say whether a price is per "
         "person or total.",
         "Never book or buy anything. I give the go-ahead myself."]),
    "Week plan": _job(
        "Week plan", "week plate deadlines schedule", "I ask what is on my plate this week.",
        ["Plans", "School", "Money"],
        ["List deadlines, plans and money moves, most urgent first.",
         "Pick the one thing to do now.",
         "Leave out anything I already told you to leave alone."]),
    "Add a plan": _job(
        "Add a plan", "add note", "I tell you a plan to remember.", ["Plans"],
        ["Note the plan with its day if I gave one, and confirm it in one line.",
         "Flag any clash you can see with what is already in my plans.",
         "You cannot change my calendar. Say it is noted in my plans only."]),
    "Study plan": _job(
        "Study plan", "study studying exam final quiz", "I ask for help studying.",
        ["School", "Priorities"],
        ["If I did not say what I am studying for or when it is due, ask.",
         "Work back from the date in short blocks, and say what to do first.",
         "This is a plan only. Do not write my schoolwork unless I ask, and anything you write goes in "
         "a draft for me to review."]),
    "Schoolwork draft": _job(
        "Schoolwork draft", "draft essay paper homework assignment write",
        "I ask you to write or edit schoolwork.", ["School"],
        ["Put the whole piece in a draft and ask me to review it. Nothing is final or submitted until I "
         "approve it.",
         "Never invent sources, quotes or numbers. Write [CHECK] where one needs confirming.",
         "For school documents I prefer to type by hand rather than paste."]),
}


def seed_jobs(vault):
    """Start a new Jobs folder with the usual jobs. An existing folder is never touched."""
    folder = vault / JOBS
    if folder.exists():
        return
    for title, text in DEFAULT_JOBS.items():
        write(vault, f"{JOBS}/{title}.md", text)


def _resolve(vault, link):
    target = link.split("|")[0].split("#")[0].strip().removesuffix(".md").lower()
    for name in _notes(vault):
        stem = name.removesuffix(".md").lower()
        if not name.startswith("Journal/") and target in (stem, stem.rsplit("/", 1)[-1]):
            return name


def job(vault, name="", text=""):
    """The job note for this request: named outright (a shortcut button), or the one whose title and
    Keywords fit best. Two or more matching words are needed, and a tie picks nothing."""
    titles = {n: n[len(JOBS) + 1:-3] for n in _notes(vault) if n.startswith(JOBS + "/")}
    if name:
        note = next((n for n, t in titles.items() if t.lower() == name.strip().lower()), None)
    else:
        wanted, scored = _words(text), []
        for n, title in titles.items():
            line = re.search(r"^Keywords:(.*)$", read(vault, n)[:600], re.M)
            scored.append((5 * len(wanted & _words(title)) + 5 * len(wanted & _words(line[1] if line else "")), n))
        scored.sort(reverse=True)
        note = scored[0][1] if scored and scored[0][0] >= 10 and (
            len(scored) == 1 or scored[0][0] > scored[1][0]) else None
    if not note:
        return None
    body = read(vault, note)
    section = re.search(r"^## Read first\s*$(.*?)(?=^## |\Z)", body, re.M | re.S)
    reads = [found for link in re.findall(r"\[\[([^\]]+)\]\]", section[1] if section else "")
             if (found := _resolve(vault, link))]
    return {"note": note, "title": titles[note], "reads": reads}


def add_lesson(vault, note, lesson, replaces=""):
    """Add a dated line under "What I learned", unless it is already there."""
    with LOCK:
        lines = read(vault, note).splitlines()
        if LEARNED not in lines:
            lines += ["", LEARNED]
        start = lines.index(LEARNED) + 1
        end = next((i for i in range(start, len(lines)) if lines[i].startswith("## ")), len(lines))
        section = lines[start:end]
        if replaces:
            gone = [l for l in section if l.startswith("- ") and _strip_date(l) == _strip_date(replaces)]
            for line in gone:
                append(vault, ARCHIVE, f"{line} [replaced {datetime.now():%Y-%m-%d}, in {note}]\n")
                section.remove(line)
        if _strip_date(lesson).lower() in {_strip_date(l).lower() for l in section if l.startswith("- ")}:
            return False
        while section and not section[-1].strip():
            section.pop()
        section += [f"- {lesson} ({datetime.now():%Y-%m-%d})"]
        lines[start:end] = section + ([""] if end < len(lines) else [])
        write(vault, note, "\n".join(lines) + "\n")
        return True


# ---------------------------------------------------------------- recall

def _notes(vault):
    for path in sorted(vault.rglob("*.md")):
        parts = path.relative_to(vault).parts
        if not any(p.startswith(".") for p in parts):
            yield "/".join(parts)


def _words(text):
    """Words worth matching, with a plural's "s" dropped so "car" finds the Cars note."""
    return {w[:-1] if len(w) > 3 and w.endswith("s") and not w.endswith("ss") else w
            for w in re.findall(r"[^\W_]{3,}", text.lower()) if w not in STOP_WORDS}


def _score(wanted, name, text):
    """Matches in the note's title or Keywords line count far more than passing mentions."""
    keywords = re.search(r"^Keywords:.*$", text[:600], re.M)
    heading = _words(f"{name} {keywords[0] if keywords else ''}")
    return 5 * len(wanted & heading) + len(wanted & _words(text))


def standing(vault, about_limit=12_000, memory_limit=20_000):
    """Notes shown on every ask, always in the same order, so the prompt only changes when a note does."""
    found = []
    about = read(vault, ABOUT).strip()
    if about:
        found.append((ABOUT, about[:about_limit]))
    for name in STANDING:
        text = read(vault, name).strip()
        if text:
            found.append((name, text[-6000:]))
    app = [n for n in _notes(vault) if n.startswith("App/")]
    for name in app:
        found.append((name, read(vault, name).strip()[:6000]))
    shown = {ABOUT, *STANDING, *app}
    left = memory_limit
    for name in sorted(n for n in _notes(vault) if n.startswith("Memory/") and n not in (ARCHIVE, GUIDE, *shown)):
        text = read(vault, name).strip()
        if not text or left <= 0:
            continue
        piece = text[-min(left, 8000):]  # memories grow downward, so the newest lines are kept
        found.append((name, piece))
        left -= len(piece)
    return found


def extras(vault, question, shown, include=(), other_limit=12_000):
    """Notes that depend on this question: a job note and what it reads, then other related notes."""
    shown = set(shown)
    found = []
    for name in include:
        text = read(vault, name).strip() if name not in shown else ""
        if text:
            shown.add(name)
            found.append((name, text[:6000]))
    wanted = _words(question)
    others = []
    for name in _notes(vault):
        if name in (ARCHIVE, GUIDE, *shown) or name.startswith("Memory/"):
            continue
        text = read(vault, name).strip()
        score = _score(wanted, name, text) if text else 0
        if score:
            others.append((score, name, text))
    others.sort(key=lambda item: (-item[0], item[1]))
    for _, name, text in others:
        if other_limit <= 0:
            break
        size = min(other_limit, 8000)
        grows = name.startswith(("Journal/", "Logs/"))
        piece = text[-size:] if grows else text[:size]
        found.append((name, piece))
        other_limit -= len(piece)
    return found


def recall(vault, question, include=()):
    """Everything to show the AI: the standing notes, then those that fit this question."""
    always = standing(vault)
    return always + extras(vault, question, {name for name, _ in always}, include)


def index(vault, given, limit=80):
    """Titles of the notes left out this time, so Jarvis knows what else there is."""
    skip = {ARCHIVE, GUIDE, *(name for name, _ in given)}
    return [name.removesuffix(".md") for name in _notes(vault)
            if name not in skip and not name.startswith("Journal/")][:limit]


def stats(vault):
    names = list(_notes(vault))
    facts = sum(line.startswith("- ") for n in names if n.startswith("Memory/") and n != ARCHIVE
                for line in read(vault, n).splitlines())
    days = sum(n.startswith("Journal/") for n in names)
    jobs = sum(n.startswith(JOBS + "/") for n in names)
    return {"facts": facts, "journal_days": days, "jobs": jobs,
            "notes": sum(not n.startswith("Journal/") and n not in (GUIDE, ARCHIVE) for n in names)}


# ---------------------------------------------------------------- learning

LEARN_SYSTEM = (
    "You maintain the long-term memory of a personal assistant. From the owner's message, pick out "
    "only facts about the owner worth knowing later: who they are, people in their life, "
    "preferences, goals, projects, routines, and changes in status such as money earned or saved, "
    "deadlines met and decisions made (include the amount or date). Also save two things. Topic "
    "Rules: a lasting instruction or correction about how the assistant should behave, written as "
    "an instruction, such as \"Keep the debrief short.\" or \"Leave promotional email out.\" "
    "A correction of how you just answered is lasting: \"keep it shorter\" sent after \"Give me "
    "my debrief.\" means the rule \"Keep the debrief short.\" A change to one piece of work, such "
    "as making a draft or an email shorter, is not a rule. Topic "
    "Priorities: what the owner says matters most to them right now. Ignore questions, other "
    "commands and small talk. Never record passwords, keys, card, bank or ID numbers. Do not "
    "repeat a known fact. If the message changes a known fact, rule or priority, put its exact "
    "text in \"replaces\". An earlier message, when given, only shows what \"it\" or \"that\" "
    "means: save nothing from it.\n"
    "Answer with JSON only: a list like "
    '[{"topic": "People", "fact": "Their sister is called Ana.", "replaces": ""}]. '
    f"Topics: {', '.join(TOPICS)}. Answer [] when there is nothing to save.")


JOB_LEARN = (
    ' The assistant\'s last answer came from the job note "{job}". If the owner is correcting how that '
    'job should go (what to include or leave out, its order, length or tone), use topic "Job" and write '
    'it as an instruction for that job, such as "Leave out promotional email." Use topic Rules only '
    'for instructions about how to behave everywhere.')


def known_facts(vault, limit=8000):
    lines = [line[2:] for n in _notes(vault) if n.startswith("Memory/") and n != ARCHIVE
             for line in read(vault, n).splitlines() if line.startswith("- ")]
    return "\n".join(lines)[-limit:]


def recent(vault, count=4):
    """The newest learned facts, for the deck. Undated (remembered) lines count as newest."""
    lines = known_facts(vault, 10**7).splitlines()
    lines.sort(key=lambda l: (re.search(r"\((\d{4}-\d{2}-\d{2})\)$", l) or [0, "9999"])[1],
               reverse=True)
    return [_strip_date("- " + line) for line in lines[:count]]


def parse_facts(reply, job=False):
    topics = [*TOPICS, "Job"] if job else TOPICS
    match = re.search(r"\[.*\]", reply, re.S)
    try:
        items = json.loads(match[0]) if match else []
    except ValueError:
        return []
    facts = []
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict) or not isinstance(item.get("fact"), str):
            continue
        fact = " ".join(item["fact"].split())[:300]
        if fact and not SENSITIVE.search(fact):
            topic = item.get("topic") if item.get("topic") in topics else "Other"
            old = " ".join(str(item.get("replaces") or "").split())
            facts.append({"topic": topic, "fact": fact, "replaces": old})
    return facts[:5]


def _strip_date(line):
    return re.sub(r"\s*\(\d{4}-\d{2}-\d{2}\)$", "", line.removeprefix("- ")).strip()


def _retire(vault, old):
    for name in list(_notes(vault)):
        if not name.startswith("Memory/") or name == ARCHIVE:
            continue
        lines = read(vault, name).splitlines()
        for i, line in enumerate(lines):
            if line.startswith("- ") and _strip_date(line) == _strip_date(old):
                append(vault, ARCHIVE, f"{line} [replaced {datetime.now():%Y-%m-%d}]\n")
                del lines[i]
                write(vault, name, "\n".join(lines) + "\n")
                return


def save_facts(vault, facts, job=""):
    with LOCK:
        for item in facts:
            if item["topic"] == "Job":
                found = globals()["job"](vault, job)
                if found:
                    add_lesson(vault, found["note"], item["fact"], item["replaces"])
                continue
            if item["replaces"]:
                _retire(vault, item["replaces"])
            have = {_strip_date(l).lower() for l in known_facts(vault, 10**7).splitlines()}
            if _strip_date(item["fact"]).lower() in have:
                continue
            name = f"Memory/{item['topic']}.md"
            heading = "" if (vault / name).exists() else f"# {item['topic']}\n\n"
            append(vault, name, f"{heading}- {item['fact']} ({datetime.now():%Y-%m-%d})\n")


def learn(vault, ask_ai, message, earlier="", job=""):
    """ask_ai(system, text) -> reply. Sees only the owner's own words, never email or web data.

    `job` is the job note the last answer came from, so a correction can be filed with that job."""
    prompt = f"Known facts:\n{known_facts(vault) or '(none)'}\n\n"
    if earlier:
        prompt += f"Owner's earlier message:\n{earlier[:500]}\n\n"
    prompt += f"Owner's message:\n{message}"
    system = LEARN_SYSTEM + (JOB_LEARN.format(job=job) if job else "")
    facts = parse_facts(ask_ai(system, prompt), job=bool(job))
    save_facts(vault, facts, job)
    return facts
