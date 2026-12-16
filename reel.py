"""The weekly highlight reel: the best clip cards from the last week, joined into one vertical video.

Picking is plain sorting by the cards' own scores. The joining is ffmpeg on this PC. The finished reel is added to
Needs you like any other video and waits for the owner's check-off; nothing is posted from here.
"""
import re
from datetime import date, timedelta
from pathlib import Path

import clips

DAYS = 7
LONGEST = 90  # seconds
MOST = 6
FEWEST = 2
SIZE = "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p"


def pick(cards, drafts, today):
    """The best clips of the last week that still have their video, best first, short enough to watch.

    `cards` are the saved highlight cards; `drafts` maps a draft id to its record, which holds the video file.
    """
    since = (today - timedelta(days=DAYS)).isoformat()
    ranked = sorted((c for c in cards if c.get("date", "") >= since and c.get("draft") in drafts
                     and Path(drafts[c["draft"]]["file"]).is_file()),
                    key=lambda c: (c.get("score", 0), c.get("date", "")), reverse=True)
    chosen, total = [], 0
    for card in ranked:
        seconds = float(card.get("seconds") or 0) or 28
        if len(chosen) < MOST and total + seconds <= LONGEST:
            chosen.append({"title": card["title"], "file": drafts[card["draft"]]["file"], "seconds": seconds,
                           "score": card.get("score", 0), "caption": drafts[card["draft"]].get("caption", "")})
            total += seconds
    return chosen


def words(items, today):
    """A title and a post caption for the reel. Only hashtags the clips already used are carried over."""
    tags = []
    for item in items:
        for tag in re.findall(r"#\w+", item["caption"]):
            if tag.lower() not in [t.lower() for t in tags]:
                tags.append(tag)
    return f"Best of the week, {today.strftime('%b')} {today.day}", " ".join(["My best clips this week.", *tags[:5]])


def build(items, out):
    """Join the clips, best first, into one file. Raises ValueError with a plain reason."""
    if len(items) < FEWEST:
        raise ValueError(f"A reel needs at least {FEWEST} highlight clips from the last {DAYS} days. "
                         f"You have {len(items)}.")
    inputs = [part for item in items for part in ("-i", item["file"])]
    graph = "".join(f"[{i}:v:0]{SIZE}[v{i}];[{i}:a:0]aresample=48000,aformat=channel_layouts=stereo[a{i}];"
                    for i in range(len(items)))
    graph += "".join(f"[v{i}][a{i}]" for i in range(len(items))) + f"concat=n={len(items)}:v=1:a=1[v][a]"
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    done = None
    for encoder in clips.ENCODERS:
        done = clips._run([clips._tool("ffmpeg"), "-v", "error", *inputs, "-filter_complex", graph, "-map", "[v]",
                           "-map", "[a]", *encoder, "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-y",
                           str(out)], 900)
        if done.returncode == 0 and out.is_file() and out.stat().st_size > 10_000:
            return out
    raise ValueError("ffmpeg could not join the clips: " + done.stderr.decode(errors="replace")[-200:])
