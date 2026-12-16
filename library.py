"""The Library: look through everything Jarvis knows, read any note, and add new knowledge by hand.

All of it is plain files in the memory vault and the skills folder. Nothing here uses AI, so it costs nothing."""
import re
import time
from collections import Counter
from pathlib import Path

import memory

ADD_FOLDER = "Notes"          # notes added by hand go here, where Jarvis's recall already looks
SKIP = (memory.ARCHIVE, memory.GUIDE)
RESULTS = 24
SHOW = 24_000                 # characters of one note sent to the page
TITLE_MAX = 80
TEXT_MAX = 20_000


def _visible(vault):
    return [name for name in memory._notes(vault) if name not in SKIP]


def folder_of(name):
    return name.split("/", 1)[0] if "/" in name else "Top level"


def _stamp(vault, name):
    try:
        return (vault / name).stat().st_mtime
    except OSError:
        return 0.0


def _front(text):
    """First useful lines of a note: the Keywords line is skipped, a Source line is kept short."""
    heading = ""
    for line in text.splitlines():
        line = line.strip()
        if not line or line.lower().startswith(("keywords:", "source:", "watched:", "added:", "description:", "---")):
            continue
        if line.startswith("#"):
            heading = heading or line.lstrip("#").strip()
            continue
        return line[:160]
    return heading[:160]


def _title(name):
    return name.rsplit("/", 1)[-1].removesuffix(".md")


def skills(home):
    """Skills Claude can use on this PC: folder name and the one-line description from its SKILL.md."""
    found = []
    root = Path(home) / ".claude" / "skills"
    try:
        folders = sorted(p for p in root.iterdir() if (p / "SKILL.md").is_file())
    except OSError:
        return found
    for folder in folders:
        try:
            head = (folder / "SKILL.md").read_text(encoding="utf-8-sig", errors="replace")[:1500]
        except OSError:
            continue
        said = re.search(r"^description:\s*(.+)$", head, re.M)
        found.append({"name": folder.name, "about": (said[1].strip(" \"'>|") if said else "")[:200]})
    return found


def overview(vault, home):
    names = _visible(vault)
    folders = Counter(folder_of(n) for n in names)
    newest = sorted(names, key=lambda n: -_stamp(vault, n))[:8]
    rules = [line for line in memory.read(vault, memory.RULES).splitlines() if line.startswith("- ")]
    return {
        "total": len(names),
        "folders": [{"name": name, "count": count} for name, count in
                    sorted(folders.items(), key=lambda item: (-item[1], item[0]))],
        "recent": [{"name": n, "title": _title(n), "folder": folder_of(n), "at": _stamp(vault, n),
                    "about": _front(memory.read(vault, n))} for n in newest],
        "skills": skills(home),
        "rules": len(rules),
        "stats": memory.stats(vault),
    }


def _snippet(text, wanted):
    """A short stretch of the note around the first word that matched, or its opening line."""
    text = "\n".join(line for line in text.splitlines()
                     if not line.lower().startswith(("keywords:", "source:", "watched:", "added:", "# ")))
    lowered = text.lower()
    best = -1
    for word in sorted(wanted, key=len, reverse=True):
        at = lowered.find(word)
        if at != -1 and (best == -1 or at < best):
            best = at
    if best == -1:
        return _front(text)
    start = max(0, best - 60)
    piece = " ".join(text[start:best + 140].split())
    return ("…" if start else "") + piece + "…"


def search(vault, query, folder=""):
    """Notes ranked by the same scoring Jarvis uses to recall, so what shows here is what Jarvis would find."""
    query = " ".join(str(query).split())[:200]
    wanted = memory._words(query)
    out = []
    for name in _visible(vault):
        if folder and folder_of(name) != folder:
            continue
        text = memory.read(vault, name)
        if not text.strip():
            continue
        if wanted:
            score = memory._score(wanted, name, text)
            if query.lower() in text.lower() or query.lower() in name.lower():
                score += 3
            if not score:
                continue
        else:
            score = 0
        out.append((score, _stamp(vault, name), name, text))
    out.sort(key=lambda item: (-item[0], -item[1], item[2]))
    return [{"name": name, "title": _title(name), "folder": folder_of(name), "at": stamp, "score": score,
             "about": _snippet(text, wanted)} for score, stamp, name, text in out[:RESULTS]]


def note(vault, name):
    """One note's text, only if it is really a note inside the vault."""
    name = str(name)
    parts = name.split("/")
    if (not name.endswith(".md") or name.startswith("/") or "\\" in name or ":" in name
            or any(p in ("", ".", "..") or p.startswith(".") for p in parts)):
        raise ValueError("That is not a note in the library.")
    path = (vault / name).resolve()
    if vault.resolve() not in path.parents or not path.is_file():
        raise ValueError("That note was not found.")
    text = memory.read(vault, name)
    return {"name": name, "title": _title(name), "folder": folder_of(name), "at": _stamp(vault, name),
            "text": text[:SHOW], "cut": len(text) > SHOW}


def _keywords(text, count=8):
    words = Counter(w for w in re.findall(r"[^\W_]{4,}", text.lower()) if w not in memory.STOP_WORDS)
    return [w for w, _ in words.most_common(count)]


def add(vault, title, text, source=""):
    """Save something the owner wants Jarvis to know as a new note. Secrets are taken out first."""
    title = re.sub(r"[\\/:*?\"<>|#\x00-\x1f]+", " ", str(title))
    title = " ".join(title.split()).strip(".")[:TITLE_MAX].strip()
    text = memory.scrub(str(text).strip())[:TEXT_MAX]
    source = memory.scrub(" ".join(str(source).split()))[:300]
    if not title:
        raise ValueError("Give the note a title.")
    if len(text) < 10:
        raise ValueError("Write a little more for Jarvis to remember.")
    name = f"{ADD_FOLDER}/{title}.md"
    if (vault / name).exists():
        raise ValueError("A note with that title already exists. Choose another title.")
    lines = [f"# {title}", "", f"Keywords: {', '.join(_keywords(title + ' ' + text))}",
             f"Added: {time.strftime('%Y-%m-%d')}"]
    if source:
        lines.append(f"Source: {source}")
    memory.write(vault, name, "\n".join(lines) + "\n\n" + text + "\n")
    return name
