"""The four newest agents of the town and the skill each one works from.

Each skill is a note in the library (vault folder Skills) so the owner can read it, edit it and bundle it in a pack.
The Story press really reads its skill when it writes; the other three follow the same steps in code, and the note says
so. A skill that already exists is never overwritten, so the owner's edits stay.
"""
import skillmaker

CREW = (
    {"home": "scout", "agent": "Prospector", "skill": "find-creators-to-clip",
     "does": "Searches public videos once a day for small creators with long videos and few Shorts, and puts them on a list. "
             "You decide who goes on the Pitch desk."},
    {"home": "press", "agent": "Kit writer", "skill": "write-a-kit-chapter",
     "does": "Drafts one chapter a day of the Roblox story-short kit for you to read and edit. Nothing is published or sold."},
    {"home": "watch", "agent": "Sentry", "skill": "check-the-town-health",
     "does": "Looks every hour at what the town depends on (downloader, vault, data files, the hourly loop) and tells you once a day if something is wrong."},
    {"home": "desk", "agent": "Concierge", "skill": "welcome-back-note",
     "does": "Writes a short note of what the town did while you were away, and what is waiting for you."},
)

SKILLS = {
    "find-creators-to-clip": (
        "Use when looking for small creators who could pay for clips of their long videos.",
        "## When to use\nWhen the Pitch desk is short of names, or once a day while the owner is away.\n\n"
        "## Steps\n1. Search public videos for long formats: podcasts, streams, interviews, classes.\n"
        "2. Keep only videos between 20 minutes and 3 hours, then group them by channel.\n"
        "3. Skip anyone already on the Pitch desk, already looked at, or marked Not a fit.\n"
        "4. Look closely at a handful of channels: followers between 2,000 and 100,000, posted in the last 45 days.\n"
        "5. Check the latest ten uploads: three Shorts or fewer means the creator is not clipping their own content.\n"
        "6. Write one plain line saying why each one fits, and put it on the list. Never contact anyone.\n\n"
        "## What to check\nThe numbers come from public pages and can be out of date. Open the channel before pitching.\n\n"
        "## Mistakes to avoid\nBig channels have editors. Channels that stopped posting will not reply. Never add a creator "
        "to the Pitch desk without the owner's yes."),
    "write-a-kit-chapter": (
        "Use when drafting one chapter of the Roblox story-short kit from reference material.",
        "## When to use\nOnce a day until all chapters are written. One chapter per run.\n\n"
        "## Steps\n1. Take the next chapter that is not written yet.\n"
        "2. Read only the reference files that belong to that chapter.\n"
        "3. Rewrite them in plain steps a beginner can follow, in your own words, 350 to 600 words.\n"
        "4. Mark anything unsure with '(check this)'. Add a short 'Check before you move on' list.\n"
        "5. Save it as a draft note in the vault. The owner reads and edits it.\n\n"
        "## What to check\nNo links, commands, keys or promises about views or income. Credit the open-source skill it came from.\n\n"
        "## Mistakes to avoid\nDo not copy long passages. Do not invent steps that are not in the source. Do not publish or sell anything."),
    "check-the-town-health": (
        "Use when checking that the tools and files the town depends on still work.",
        "## When to use\nEvery hour, quietly.\n\n"
        "## Steps\n1. Check that the video downloader exists and is not older than about 75 days.\n"
        "2. Check that the memory vault can be reached and the data files can be read.\n"
        "3. Count recent errors in the app log.\n4. Look for jobs that have run for hours.\n"
        "5. If something is wrong, tell the owner once that day with the one thing to do about it.\n\n"
        "## What to check\nA problem the owner was already told about today is not repeated.\n\n"
        "## Mistakes to avoid\nNever fix things by itself. Never delete files. Never nag."),
    "welcome-back-note": (
        "Use when the owner comes back and wants to know what happened.",
        "## When to use\nWhen the owner opens Jarvis after being away.\n\n"
        "## Steps\n1. Take the autopilot log since the owner last looked, at most a day and a half back.\n"
        "2. Write one short line for each thing, oldest first, with who did it.\n"
        "3. Add what is waiting for the owner: replies, follow-ups, clips, ideas, finds, chapters.\n"
        "4. If nothing happened, say so in one line.\n\n"
        "## What to check\nOnly report what the log says happened. Do not guess.\n\n"
        "## Mistakes to avoid\nDo not make it long. Do not hide a problem to sound cheerful."),
}


def ensure(vault, today):
    """Put the four skills in the library if they are missing. Returns the ones written."""
    written = []
    for name, (description, body) in SKILLS.items():
        path = vault / skillmaker.FOLDER / f"{name}.md"
        if not path.exists():
            try:
                skillmaker.save(vault, name, description, body, today)
                written.append(name)
            except ValueError:
                continue
    return written


def read_body(vault, name):
    """The skill as it is in the library now (the owner may have edited it), without its header lines."""
    path = vault / skillmaker.FOLDER / f"{name}.md"
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return SKILLS[name][1]
    head, _, body = text.partition("\n\n")
    return body.strip() or SKILLS[name][1]
