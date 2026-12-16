"""What the Research page shows, read from the files the free research scripts leave behind.

Reads only, never raises: a missing or odd file just shows as nothing yet.
"""
import re
from datetime import datetime, timedelta
from pathlib import Path

TOPICS = [("films", "AI Short Films"), ("fba", "Amazon FBA"), ("roblox", "Roblox Games")]
KINDS = [("Verification - ", "checked"), ("Synthesis - ", "summary"), ("Trends - ", "trends"), ("", "findings")]
LOG_LINE = re.compile(r"(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) (.*)")


def _read(path, limit=200_000, tail=False):
    try:
        with open(path, "rb") as f:
            if tail:
                f.seek(max(0, path.stat().st_size - limit))
            return f.read(limit).decode("utf-8", "replace").replace("\r\n", "\n")
    except OSError:
        return ""


def collector(data_dir, now):
    """The slow transcript collector, from its log."""
    found = {"state": "never", "last": "", "retry_at": "",
             "today": {"saved": 0, "skipped": 0, "errors": 0, "blocked": 0}}
    last = None
    for line in _read(Path(data_dir) / "drip.log", tail=True).splitlines():
        match = LOG_LINE.match(line)
        if not match:
            continue
        stamp, said = datetime.strptime(match[1], "%Y-%m-%d %H:%M:%S"), match[2]
        words = said.split()
        outcome = "blocked" if "blocked by" in said else words[1] if len(words) > 1 else ""
        last = (stamp, said)
        key = {"ok": "saved", "old": "skipped", "no": "skipped", "error": "errors", "blocked": "blocked"}.get(outcome)
        if key and stamp.date() == now.date():
            found["today"][key] += 1
    if not last:
        return found
    stamp, said = last
    found["last"] = stamp.isoformat(timespec="minutes")
    slept = re.search(r"sleeping (\d+) hours", said)  # drip.py waits longer each time it is refused
    retry = stamp + timedelta(hours=int(slept[1]) if slept else 3)
    if "blocked by" in said and now < retry:
        found.update(state="waiting", retry_at=retry.isoformat(timespec="minutes"))
    elif "daily limit reached" in said and now < datetime.combine(stamp.date(), datetime.min.time()) + timedelta(days=1, minutes=35):
        found["state"] = "done"  # it sleeps half an hour at a time, so it can be that late to start the new day
    elif "queue empty" in said and now - stamp < timedelta(hours=7):
        found["state"] = "idle"
    else:
        found["state"] = "running" if now - stamp < timedelta(minutes=15) else "stopped"
    return found


def reviews(log_text, limit=20):
    """Rule pages that changed and nobody has added an "Impact:" line to yet. Newest first."""
    found, last_run = [], ""
    for block in re.split(r"(?m)^(?=## 20\d\d-)", log_text):
        header = re.match(r"## (\d{4}-\d\d-\d\d \d\d:\d\d)", block)
        if not header:
            continue
        last_run = last_run or header[1]
        for entry in re.split(r"(?m)^(?=- )", block):
            first = re.match(r"- \*\*NEEDS REVIEW\*\* \[(\w+)\] (.+?) changed \((https?://[^)\s]+)\)", entry)
            if first and "Impact:" not in entry and len(found) < limit:
                changes = [line.strip()[:240] for line in entry.splitlines()[1:] if line.strip()[:1] in "+-"]
                found.append({"when": header[1], "topic": first[1], "name": first[2], "url": first[3],
                              "changes": changes[:8]})
    return {"last_run": last_run, "review": found}


def _summary(text):
    """The verdict if the note has one, else its first real paragraph."""
    verdict = re.search(r"(?ms)^## (?:Verdict|Bottom line|Summary)\s*\n(.*?)(?=^## |\Z)", text)
    body = verdict[1] if verdict else text
    for part in body.split("\n\n"):
        part = part.strip()
        if part and not part.startswith(("#", "|", "Keywords:", "Date:", "Status:")):
            return re.sub(r"[*`\[\]]", "", " ".join(part.split()))[:400]
    return ""


def topics(data_dir, notes_dir):
    found = []
    for key, name in TOPICS:
        folder = Path(data_dir) / key
        count = sum(len(list((folder / sub).glob("*.txt"))) for sub in ("transcripts", "transcripts_shorts")
                    if (folder / sub).is_dir())
        scanned = re.search(r"Date: (\d{4}-\d\d-\d\d)", _read(folder / "tiktok_summary.md", 500))
        notes = []
        for prefix, kind in KINDS:
            path = Path(notes_dir) / f"{prefix}{name}.md"
            text = _read(path, 40_000)
            if text:
                dated = re.search(r"(?m)^Date: (\d{4}-\d\d-\d\d)", text)
                notes.append({"kind": kind, "title": path.stem, "summary": _summary(text),
                              "date": dated[1] if dated else
                              datetime.fromtimestamp(path.stat().st_mtime).date().isoformat()})
        found.append({"id": key, "name": name, "transcripts": count,
                      "creators_scanned": scanned[1] if scanned else "", "notes": notes})
    return found


def view(data_dir, notes_dir, now=None):
    now = now or datetime.now()
    return {"collector": collector(data_dir, now), "topics": topics(data_dir, notes_dir),
            "watch": reviews(_read(Path(notes_dir) / "Watch Log.md"))}
