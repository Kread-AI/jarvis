"""Skill packs: bundle some of your skills into one file to share or sell, and read a pack back in.

A pack is plain JSON: a title, a short note and the skills (name, description, steps). Everything in it is scrubbed for
anything that looks private before it is written, and an imported pack is checked the same way as a skill you write.
"""
import json
import re
from datetime import date

import memory
import skillmaker

FORMAT = "jarvis-skill-pack"
MAX_SKILLS = 20


def build(title, note, skills, today):
    """skills: [(name, description, body)] already read from the library."""
    title = " ".join(str(title or "").split())[:80]
    if not title:
        raise ValueError("Give the pack a title.")
    if not skills:
        raise ValueError("Pick at least one skill.")
    if len(skills) > MAX_SKILLS:
        raise ValueError(f"A pack holds up to {MAX_SKILLS} skills.")
    out = []
    for name, description, body in skills:
        for part in (name, description, body):
            if memory.SENSITIVE.search(str(part)):
                raise ValueError(f"The skill '{name}' looks like it holds a private number or password. Clean it first.")
        out.append({"name": name, "description": description, "body": body})
    return {"format": FORMAT, "version": 1, "title": title, "note": " ".join(str(note or "").split())[:400],
            "made": today.isoformat(), "skills": out}


def parse(text):
    try:
        data = json.loads(text)
    except (TypeError, ValueError):
        raise ValueError("That file is not a Jarvis skill pack.") from None
    if not isinstance(data, dict) or data.get("format") != FORMAT or not isinstance(data.get("skills"), list):
        raise ValueError("That file is not a Jarvis skill pack.")
    clean = []
    for item in data["skills"][:MAX_SKILLS]:
        if not isinstance(item, dict):
            continue
        name, description, body = skillmaker.clean(item.get("name", ""), item.get("description", ""), item.get("body", ""))
        clean.append({"name": name, "description": description, "body": body, "flags": skillmaker.flags(description, body)})
    if not clean:
        raise ValueError("That pack has no usable skills.")
    return {"title": " ".join(str(data.get("title", "Skill pack")).split())[:80], "note": str(data.get("note", ""))[:400],
            "skills": clean}


def file_name(title):
    return re.sub(r"[^\w-]+", "-", title.lower()).strip("-")[:50] + ".jarvispack.json"


def read_note(text):
    """(description, body) from a skill note as skillmaker.note_text wrote it."""
    about = re.search(r"^Description: (.*)$", text, re.M)
    parts = text.split("\n\n", 1)
    return (about[1].strip() if about else ""), (parts[1].strip() if len(parts) > 1 else "")
