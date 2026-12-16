"""Passive research watcher: free, local, no AI, no sign-ins.

Every run it
  1. fetches a short list of public rule/fee/news pages that decide the three missions,
  2. compares each with its last saved copy and logs what changed,
  3. once a day refreshes the TikTok creator stats (tiktok.py).
Changes go to the vault note Research/Watch Log.md (newest first) marked "needs review", so an AI
only has to think about the pages that actually changed.

Run:  python watch.py [--force-tiktok]        (the Windows task "JARVIS Research Watch" runs it every 6 hours)
"""
import argparse
import difflib
import hashlib
import html
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

DATA = Path(os.environ.get("JARVIS_RESEARCH", Path.home() / "JARVIS Research Data"))
STATE = DATA / "watch"
LOG = Path(os.environ.get("JARVIS_VAULT") or Path.home() / "JARVIS Memory") / "Research" / "Watch Log.md"
HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
import harvest  # noqa: E402
MAX_ENTRIES = 80

PAGES = [
    ("YouTube monetization policy", "films", "https://support.google.com/youtube/answer/1311392?hl=en"),
    ("YouTube Partner Program eligibility", "films", "https://support.google.com/youtube/answer/72851?hl=en"),
    ("YouTube altered or synthetic content label", "films", "https://support.google.com/youtube/answer/14328491?hl=en"),
    ("TikTok newsroom", "films", "https://newsroom.tiktok.com/en-us"),
    ("TikTok Creator Rewards program", "films", "https://www.tiktok.com/creator-academy/en/article/creator-rewards-program"),
    ("Instagram creators blog", "films", "https://creators.instagram.com/blog"),
    ("Roblox newsroom", "roblox", "https://about.roblox.com/newsroom"),
    ("Roblox Developer Exchange docs", "roblox", "https://create.roblox.com/docs/production/monetization/developer-exchange"),
    ("Roblox Creator Hub release notes", "roblox", "https://create.roblox.com/docs/release-notes"),
    ("Amazon FBA pricing", "fba", "https://sell.amazon.com/pricing"),
    ("Amazon FBA overview", "fba", "https://sell.amazon.com/fulfillment-by-amazon"),
    ("Amazon seller news", "fba", "https://sell.amazon.com/blog"),
]


def fetch_text(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; personal research watcher)"})
    with urllib.request.urlopen(request, timeout=30) as r:
        raw = r.read(3_000_000).decode("utf-8", errors="replace")
    raw = re.sub(r"(?is)<(script|style|noscript|svg)[^>]*>.*?</\1>", " ", raw)
    raw = re.sub(r"(?s)<!--.*?-->", " ", raw)
    raw = re.sub(r"(?i)<(br|/p|/div|/li|/h\d|/tr)[^>]*>", "\n", raw)
    text = html.unescape(re.sub(r"<[^>]+>", " ", raw))
    lines = [re.sub(r"\s+", " ", l).strip() for l in text.splitlines()]
    return "\n".join(l for l in lines if len(l) > 3)


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def check(name, topic, url):
    STATE.mkdir(parents=True, exist_ok=True)
    path = STATE / f"{slug(name)}.txt"
    try:
        new = fetch_text(url)
    except (urllib.error.URLError, OSError, TimeoutError) as e:
        return f"- [{topic}] {name}: could not fetch ({type(e).__name__})."
    if len(new) < 400:
        return f"- [{topic}] {name}: page came back nearly empty (needs a browser or sign-in); not tracked."
    if not path.exists():
        path.write_text(new, encoding="utf-8")
        return f"- [{topic}] {name}: first copy saved ({len(new):,} characters)."
    old = path.read_text(encoding="utf-8")
    if hashlib.sha256(old.encode()).digest() == hashlib.sha256(new.encode()).digest():
        return None
    diff = [l for l in difflib.unified_diff(old.splitlines(), new.splitlines(), lineterm="", n=0)
            if l[:1] in "+-" and not l.startswith(("+++", "---"))]
    path.write_text(new, encoding="utf-8")
    if len(diff) < 3:  # a stray counter or date, not a real change
        return None
    shown = "\n".join(f"  {l[:240]}" for l in diff[:30])
    more = f"\n  (+{len(diff) - 30} more changed lines)" if len(diff) > 30 else ""
    return f"- **NEEDS REVIEW** [{topic}] {name} changed ({url}):\n{shown}{more}"


def write_log(entries):
    head = ("# Research watch log\nKeywords: research watch log policy changes monetization fees roblox amazon youtube tiktok\n"
            "Written by research/watch.py (free, no AI). Entries marked NEEDS REVIEW have not been assessed yet; "
            "when a Claude session is open it reads them and adds an Impact line. Newest first.\n\n")
    old = LOG.read_text(encoding="utf-8") if LOG.exists() else ""
    blocks = re.split(r"(?m)^(?=## 20\d\d-)", old.split("\n\n", 2)[-1] if old else "")
    blocks = [b for b in blocks if b.strip().startswith("## 20")]
    stamp = time.strftime("%Y-%m-%d %H:%M")
    new_block = f"## {stamp}\n" + "\n".join(entries) + "\n\n"
    LOG.parent.mkdir(parents=True, exist_ok=True)
    LOG.write_text(head + new_block + "".join(blocks[:MAX_ENTRIES - 1]), encoding="utf-8")


def tiktok_due(force):
    marker = DATA / "watch" / "tiktok_last_run.txt"
    if force or not marker.exists() or time.time() - marker.stat().st_mtime > 22 * 3600:
        return marker
    return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--force-tiktok", action="store_true")
    args = parser.parse_args()
    entries = []
    for name, topic, url in PAGES:
        if topic in harvest.PAUSED:
            continue
        result = check(name, topic, url)
        if result:
            entries.append(result)
        time.sleep(2)
    marker = tiktok_due(args.force_tiktok)
    if marker:
        STATE.mkdir(parents=True, exist_ok=True)
        done = subprocess.run([sys.executable, str(HERE / "tiktok.py")], capture_output=True, text=True, timeout=3600,
                              creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        marker.write_text(time.strftime("%Y-%m-%d %H:%M"), encoding="utf-8")
        summaries = [l for l in done.stdout.splitlines() if "summary written" in l]
        entries.append("- TikTok creator stats refreshed: " + "; ".join(summaries) if summaries else "- TikTok refresh ran with no summary.")
    if entries:
        write_log(entries)
    print(time.strftime("%H:%M:%S"), f"{len(entries)} entries")


if __name__ == "__main__":
    main()
