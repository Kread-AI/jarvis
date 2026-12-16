"""Missions: a manager agent with sub-agents working toward one of the owner's goals.

Only the Short films mission is live. Agents here are prompts to the owner's chosen AI; nothing is posted,
spent or sent. Everything an agent makes waits on the owner's Approve / Revise / Discard.
Pure functions over plain data, so jarvis.py decides where things are stored and which AI answers.
"""
import re
import time
import uuid

TONES = ("funny", "scary", "story", "cinematic")
MAX_IDEAS = 9        # ideas waiting at once
KEEP_TITLES = 60     # finished titles remembered so ideas are not repeated

MISSIONS = {
    "films": {
        "name": "Short films", "live": True, "folder": "Missions/Short Films",
        "goal": "A steady stream of short films for YouTube Shorts, Reels and TikTok.",
        "agents": [
            {"id": "showrunner", "name": "Showrunner", "role": "Plans the week", "active": True, "tier": "strong"},
            {"id": "scout", "name": "Idea scout", "role": "Hooks and ideas", "active": True, "tier": "small"},
            {"id": "writer", "name": "Writer", "role": "30-60 second script", "active": True, "tier": "standard"},
            {"id": "storyboarder", "name": "Storyboarder", "role": "Shot list", "active": True, "tier": "standard"},
            {"id": "visuals", "name": "Visuals", "role": "Images and clips", "active": False, "tier": "standard"},
            {"id": "sound", "name": "Sound", "role": "Voice and music", "active": False, "tier": "small"},
            {"id": "editor", "name": "Editor", "role": "Cut and captions", "active": False, "tier": "standard"},
            {"id": "publisher", "name": "Publisher", "role": "Titles and queue", "active": False, "tier": "small"},
        ]},
    "roblox": {"name": "Roblox games", "live": False, "folder": "Missions/Roblox",
               "goal": "Ship small, finished Roblox games and improve them from player numbers.",
               "agents": [
                   {"id": "designer", "name": "Designer", "role": "Game and level ideas", "active": False, "tier": "standard"},
                   {"id": "scripter", "name": "Scripter", "role": "Luau code drafts", "active": False, "tier": "strong"},
                   {"id": "tester", "name": "Tester", "role": "Playtest notes", "active": False, "tier": "small"}]},
    "fba": {"name": "Amazon FBA", "live": False, "folder": "Missions/Amazon FBA",
            "goal": "Find a product that clears the numbers. Research only until a budget is set.",
            "agents": [
                {"id": "researcher", "name": "Researcher", "role": "Product and fee research", "active": False, "tier": "standard"},
                {"id": "listing", "name": "Listing writer", "role": "Titles and bullets", "active": False, "tier": "standard"},
                {"id": "analyst", "name": "Analyst", "role": "Margins and numbers", "active": False, "tier": "small"}]},
}

# Helpers that belong to the whole workspace rather than one mission. Not built yet.
WORKSPACE_AGENTS = [
    {"id": "developer", "name": "Developer", "role": "Builds and fixes Jarvis", "active": False, "tier": "strong"},
    {"id": "support", "name": "Support", "role": "Answers 'how do I...'", "active": False, "tier": "small"},
]

# Who must be working (not paused) for each thing the owner can ask for.
NEEDS_AGENTS = {"run": ("showrunner", "scout"), "write": ("writer", "storyboarder")}

RULES_NOTE = """# Short films: rules
Keywords: short films shorts reels tiktok mission showrunner
- Nothing is posted, spent or sent without the owner's tap.
- Vertical 9:16, 30 to 60 seconds, a hook in the first two seconds.
- No real people, brands or copyrighted characters. Nothing harmful or hateful.
- Never put passwords, login codes or card numbers in any note.
- Scripts are drafts. The owner decides what gets made.
"""

GOAL_NOTE = """# Short films: goal
Keywords: short films shorts reels tiktok mission
A steady stream of short films for YouTube Shorts, Instagram Reels and TikTok, one cut tuned for each.
Agents: Showrunner, Idea scout, Writer, Storyboarder (working now); Visuals, Sound, Editor, Publisher (coming).
Approved scripts are saved under Scripts/. Style and niche notes are in Style.
"""

SCOUT_SYSTEM = (
    "You are the Idea scout on a short film team. Pitch ideas for vertical short films (30-60 seconds) for "
    "YouTube Shorts, Reels and TikTok. Every idea needs a hook that works in the first two seconds, "
    "and must be makeable by one person with AI tools. Never use real people, brands or copyrighted characters. "
    "Reply with exactly the number of lines asked for, one idea per line, in this format and nothing else:\n"
    "tone | Title (under 8 words) | Hook line (under 20 words)\n"
    "tone is one of: funny, scary, story, cinematic.")

WRITER_SYSTEM = (
    "You are the Writer and Storyboarder on a short film team. Turn the approved idea into a film of "
    "30-60 seconds, vertical 9:16. Write it exactly in this shape:\n"
    "SCRIPT:\n(narration and dialogue with timing marks like [0:00], plain text)\n"
    "SHOTS:\n1. (shot: what is on screen, camera, about how long)\n2. ...\n"
    "The first two seconds must hook. 6 to 12 shots. No real people, brands or copyrighted characters. "
    "No passwords, codes or card numbers. If a revision note is given, follow it.")


def _key(text):
    return re.sub(r"[^a-z0-9 ]", "", str(text).lower()).strip()


def idea_prompt(style, items, count=3, research=()):
    """What the Idea scout is asked. Past titles are listed so nothing repeats."""
    seen = [i["title"] for i in items][-KEEP_TITLES:]
    lines = [f"Give me {count} ideas."]
    if style.strip():
        lines.append(f"The owner's style and niche:\n{style.strip()[:1500]}")
    else:
        lines.append("No style is chosen yet, so make each idea a different tone, to help the owner choose.")
    if research:
        lines.append("Recent research suggests (use where it fits):\n" + "\n".join(f"- {t}" for t in research))
    if seen:
        lines.append("Do not repeat or closely copy these earlier titles:\n" + "\n".join(f"- {t}" for t in seen))
    return "\n\n".join(lines)


def parse_ideas(reply):
    """Lines like `funny | Title | Hook`."""
    found = []
    for line in str(reply).splitlines():
        parts = [p.strip(" *-•\t") for p in line.split("|")]
        if len(parts) < 3 or not parts[1] or not parts[2]:
            continue
        tone = parts[0].lower().strip(" *-•")
        tone = tone if tone in TONES else "story"
        if _key(parts[1]) not in {_key(f["title"]) for f in found}:
            found.append({"tone": tone, "title": parts[1][:80], "hook": parts[2][:200]})
    return found[:6]


def script_prompt(item, rules="", style=""):
    text = f"Idea: {item['title']}\nTone: {item['tone']}\nHook: {item['hook']}"
    if style.strip():
        text += f"\n\nOwner's style and niche:\n{style.strip()[:1500]}"
    if rules.strip():
        text += f"\n\nTeam rules:\n{rules.strip()[:1500]}"
    if item.get("note") and item.get("script"):
        text += f"\n\nEarlier script:\n{item['script'][:3000]}\n\nRevision note from the owner: {item['note']}"
    return text


def parse_script(reply):
    """(script, shots) from the Writer's reply. Raises ValueError when it is not usable."""
    text = str(reply).strip()
    match = re.search(r"^\s*SHOTS?\s*:?\s*$", text, re.I | re.M)
    if not match:
        raise ValueError("The Writer did not return a shot list.")
    script = re.sub(r"^\s*SCRIPT\s*:?\s*", "", text[:match.start()], flags=re.I).strip()
    shots = text[match.end():].strip()
    if len(script) < 20 or len(shots) < 10:
        raise ValueError("The Writer's answer was too short.")
    return script[:4000], shots[:3000]


def add_ideas(items, ideas, today=None):
    """New ideas, skipping titles already on the board, up to MAX_IDEAS waiting."""
    today = today or time.strftime("%Y-%m-%d")
    known = {_key(i["title"]) for i in items}
    waiting = sum(1 for i in items if i["stage"] == "idea")
    for idea in ideas:
        if waiting >= MAX_IDEAS:
            break
        if _key(idea["title"]) in known:
            continue
        known.add(_key(idea["title"]))
        items.append({"id": uuid.uuid4().hex[:8], "title": idea["title"], "hook": idea["hook"], "tone": idea["tone"],
                      "stage": "idea", "script": "", "shots": "", "note": "", "created": today})
        waiting += 1
    return items


def find(items, item_id, *stages):
    for item in items:
        if item["id"] == item_id and item["stage"] in stages:
            return item
    raise ValueError("That card is not on the board any more.")


def prune(items):
    """Keep every open card, and only the newest finished titles."""
    done = [i for i in items if i["stage"] in ("approved", "discarded")]
    drop = {i["id"] for i in done[:-KEEP_TITLES]} if len(done) > KEEP_TITLES else set()
    return [i for i in items if i["id"] not in drop]


def view(items, working=(), today=None):
    """The board: ideas, scripts to review, approved. Discarded cards are hidden.

    A card still marked "writing" that no agent is working on (the app restarted) goes back to Ideas."""
    cards = {"ideas": [], "scripts": [], "approved": []}
    for i in items:
        stage = i["stage"]
        if stage == "writing" and i["id"] not in working and not i.get("script"):
            stage = "idea"
        elif stage == "writing" and i["id"] not in working:
            stage = "script"
        if stage == "discarded":
            continue
        card = {"id": i["id"], "title": i["title"], "hook": i["hook"], "tone": i["tone"], "working": i["id"] in working}
        if stage in ("script", "approved", "writing") and i.get("script"):
            card.update(script=i["script"], shots=i["shots"])
        if stage == "approved":
            card["saved"] = i.get("saved", "")
            cards["approved"].append(card)
        elif stage in ("script", "writing") and (i.get("script") or i["id"] in working):
            cards["scripts"].append(card)
        else:
            cards["ideas"].append(card)
    return cards


def script_note(item, today):
    """The vault note for an approved script."""
    return (f"# {item['title']}\nKeywords: short films {item['tone']} script\nApproved: {today}\n"
            f"Tone: {item['tone']}\nHook: {item['hook']}\n\n## Script\n{item['script']}\n\n## Shots\n{item['shots']}\n")


def paused_among(paused, needed):
    """The names of paused agents among `needed`, in roster order. Empty when all can work."""
    names = {a["id"]: a["name"] for a in MISSIONS["films"]["agents"]}
    return [names[i] for i in needed if i in paused]


def describe(agent_id, board, last_run=""):
    """(last action, waiting on) for one working agent, worked out from the board. Plain words."""
    ideas, scripts, approved = len(board["ideas"]), len(board["scripts"]), len(board["approved"])
    plural = lambda n, word: f"{n} {word}" + ("" if n == 1 else "s")
    if agent_id == "showrunner":
        last = f"Asked the Idea scout for ideas on {last_run}." if last_run else "No pass yet."
        if scripts:
            return last, f"Your OK on {plural(scripts, 'script')}."
        return last, (f"Your pick from {plural(ideas, 'idea')}." if ideas else "A new pass from you.")
    if agent_id == "scout":
        return (f"Pitched ideas on {last_run}." if last_run else "Nothing pitched yet."), (
            f"Your pick from {plural(ideas, 'idea')}." if ideas else "A pass to start.")
    if agent_id in ("writer", "storyboarder"):
        titled = board["scripts"] or board["approved"]
        verb = "Wrote" if agent_id == "writer" else "Listed shots for"
        last = f"{verb} \"{titled[-1]['title']}\"." if titled else "Nothing written yet."
        if scripts:
            return last, f"Your OK on {plural(scripts, 'script')}."
        return last, "An idea you approve." if ideas else "A new idea to write."
    return "Not started.", "Setup."


def agent_cards(agents, board, last_run, paused, running, writing):
    """The roster with live state: working / idle / paused / coming, plus last action and waiting on."""
    cards = []
    for agent in agents:
        card = dict(agent)
        if not agent["active"]:
            card.update(state="coming", paused=False, last_action="Not started yet.", waiting_on="Setup.")
        else:
            card["paused"] = agent["id"] in paused
            busy = (agent["id"] in ("showrunner", "scout") and running) or (agent["id"] in ("writer", "storyboarder") and writing)
            card["state"] = "paused" if card["paused"] else "working" if busy else "idle"
            card["last_action"], card["waiting_on"] = describe(agent["id"], board, last_run)
        cards.append(card)
    return cards
