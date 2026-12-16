"""The sample factory: a creator's link goes in, 3 sample clips for that creator come out.

The video is downloaded to a temporary folder with yt-dlp, cut by the same clip pipeline as your own recordings, and
deleted again. The samples are for the creator only: they are never added to the posting queue and never posted.
Pure helpers here; jarvis.py runs the job.
"""
import re
from pathlib import Path
from urllib.parse import urlparse

MAX_MINUTES = 120
MAX_MB = 1500
HOSTS = ("youtube.com", "youtu.be", "twitch.tv", "vimeo.com", "tiktok.com", "rumble.com")


def check_url(url):
    """The cleaned link, or a plain reason why it cannot be used. Only well-known video sites are accepted."""
    url = str(url or "").strip()
    parts = urlparse(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ValueError("Paste the video's link, starting with https://")
    host = parts.hostname.lower()
    if not any(host == name or host.endswith("." + name) for name in HOSTS):
        raise ValueError("That site is not supported. Use a YouTube, Twitch, Vimeo, TikTok or Rumble link.")
    if parts.username or parts.password:
        raise ValueError("The link should not contain a login.")
    return url[:300]


def slug(text):
    return re.sub(r"[^\w-]+", "-", str(text).lower()).strip("-")[:40] or "creator"


def folder_for(base, name):
    return Path(base) / "Samples" / slug(name)


def download_args(exe, url, folder):
    """The yt-dlp command: one video, at most 720p, size and length limited, never a playlist."""
    return [exe, "--no-warnings", "--ignore-config", "--no-playlist", "--max-filesize", f"{MAX_MB}M",
            "--match-filter", f"duration<={MAX_MINUTES * 60}", "-f", "bv*[height<=720]+ba/b[height<=720]/b",
            "--merge-output-format", "mp4", "-o", str(Path(folder) / "source.%(ext)s"), "--", url]


def found_video(folder):
    for path in sorted(Path(folder).glob("source.*")):
        if path.suffix.lower() in (".mp4", ".mkv", ".webm", ".mov") and path.stat().st_size > 10_000:
            return path
    return None


def summary(files):
    n = len(files)
    return "No sample clips came out of that video." if not n else f"{n} sample clip{'s' if n != 1 else ''} ready in the folder."
