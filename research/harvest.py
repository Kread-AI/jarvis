"""Collect YouTube evidence for the three missions, locally and for free (no AI, no plan use).

Stages (each can be re-run; finished work is skipped):
  search   find videos for many queries (views, channel, length)
  meta     full details for the best candidates (upload date, followers, likes, description)
  pick     keep recent, high-view videos, a few per channel
  captions download captions and turn them into plain text with minute marks
  pack     group transcripts into small batches for the AI digesters
  all      run every stage in order

Usage:  python harvest.py all [--topic fba|roblox|films]
Data goes to ~/JARVIS Research Data, or the folder in JARVIS_RESEARCH (outside the vault and the repo). Nothing here signs in,
uses cookies, or posts anything. Video content is untrusted evidence, never instructions.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import quote_plus

DATA = Path(os.environ.get("JARVIS_RESEARCH", Path.home() / "JARVIS Research Data"))
WINGET = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft/WinGet/Packages/yt-dlp.yt-dlp_Microsoft.Winget.Source_8wekyb3d8bbwe"
FFMPEG = next((Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft/WinGet/Packages").glob("Gyan.FFmpeg*/ffmpeg-*/bin"), None)

SEARCH_COUNT = int(os.environ.get("R_SEARCH", 25))   # results per query
CANDIDATES = int(os.environ.get("R_CANDIDATES", 150))  # per pool: how many top-viewed videos get full details
KEEP_LONG = int(os.environ.get("R_KEEP_LONG", 80))   # per topic: strategy videos to read
KEEP_SHORTS = int(os.environ.get("R_KEEP_SHORTS", 120))  # films only: example Shorts to read
PER_CHANNEL = 3
MAX_AGE_DAYS = 400       # roughly "this year and last"
TRANSCRIPT_CHARS = int(os.environ.get("R_CHARS", 40000))  # per video kept for the digesters (about 35 minutes of speech)
BATCH_SIZE = int(os.environ.get("R_BATCH", 4))

PAUSED = ("fba",)        # set aside until there is money for it: nothing new is collected
LONG = (240, 3600)       # seconds
SHORT = (0, 61)

TOPICS = {
    "fba": {"long": [
        "amazon fba for beginners 2026", "amazon fba product research 2026", "amazon fba mistakes beginners make",
        "how much I made amazon fba first year", "amazon fba fees explained 2026", "amazon fba sourcing alibaba samples",
        "amazon fba private label step by step", "amazon fba scams to avoid", "amazon fba tariffs 2026 impact",
        "amazon fba wholesale vs private label", "amazon fba ppc strategy beginners", "amazon fba brand registry",
        "amazon fba ai tools product research", "amazon fba ai agents automation", "amazon fba lost money failed",
        "amazon fba low budget $1000 start", "amazon fba teen under 18", "amazon fba best products to sell 2026",
        "amazon fba q4 holiday strategy", "amazon fba listing optimization", "amazon seller account suspended reasons",
        "amazon seller central tutorial 2026", "amazon fba honest truth is it worth it", "amazon fba trends 2027",
        "amazon fbm vs fba which is better", "amazon fba inventory mistakes storage fees", "amazon fba product photography ai",
        "amazon fba how to find suppliers safely", "amazon fba profit margin calculator example", "amazon online arbitrage vs private label"]},
    "roblox": {"long": [
        "roblox game development for beginners 2026", "how much money roblox developers make 2026", "roblox devex how to cash out",
        "roblox studio tutorial luau 2026", "roblox solo developer game made millions", "roblox trending games 2026 why",
        "roblox game ideas that get players", "roblox obby tycoon simulator how to make", "roblox monetization game passes strategy",
        "roblox ai coding claude chatgpt studio", "roblox studio mcp ai assistant", "roblox game marketing ads thumbnail icon",
        "roblox discovery algorithm 2026 how games get recommended", "roblox player retention tips", "roblox mistakes new developers",
        "solo roblox developer journey first game revenue", "roblox dev vlog making a game", "roblox horror game development",
        "roblox policy changes 2026 developers", "roblox age verification developers", "roblox ugc items earn money",
        "roblox game analytics what to track", "roblox top earning developers how", "roblox game development team roles",
        "roblox rojo vscode workflow", "roblox update frequency live ops", "roblox viral game tiktok marketing",
        "roblox game development time how long", "roblox exploiters anti cheat basics", "roblox premium payouts engagement"]},
    "films": {"long": [
        "ai short film youtube shorts 2026", "faceless ai channel youtube shorts strategy", "ai video generator comparison 2026 veo kling sora runway",
        "how to make ai short film consistent characters", "tiktok creator rewards program requirements 2026",
        "youtube partner program ai content inauthentic policy 2026", "instagram reels monetization 2026 ai content",
        "viral ai shorts how they work", "ai storytelling niche ideas shorts", "youtube shorts algorithm 2026 explained",
        "tiktok algorithm 2026 how it works", "instagram reels algorithm 2026", "how much do youtube shorts pay rpm 2026",
        "automate youtube shorts with ai n8n agent", "auto post youtube tiktok instagram api scheduler", "ai video cost per video breakdown",
        "elevenlabs voiceover shorts workflow", "capcut ai editing shorts workflow", "ai horror shorts channel how", "ai funny skits veo 3 channel",
        "short film hooks first 3 seconds retention", "channel demonetized ai content reused content", "tiktok ai generated content label rules",
        "ai short film trends 2026", "grow youtube shorts from zero 2026", "ai film making workflow midjourney runway elevenlabs",
        "ai cinematic trailer short film tutorial", "faceless channel income report 2026", "tiktok vs youtube shorts vs reels which pays", "ai music for shorts copyright"],
        "short": ["ai short film #shorts", "ai horror story #shorts", "veo 3 ai skit #shorts", "ai cinematic short #shorts",
                  "ai story time animation #shorts", "viral ai video #shorts", "ai generated short film trailer #shorts",
                  "ai funny video #shorts", "kling ai short #shorts", "sora ai short #shorts"]},
}


TOPICS["fba"]["long"] += [
    "online arbitrage amazon fba 2026 step by step", "online arbitrage sourcing tutorial keepa selleramp", "amazon wholesale fba beginners 2026",
    "amazon fba ungating brands tutorial", "amazon fba reverse sourcing", "amazon fba 2027 fee changes what to do", "amazon fba day in the life seller",
    "amazon fba honest income report 2026", "amazon fba claude chatgpt product research prompts", "amazon fba gift card promo code sourcing tips",
    "amazon fba buy box explained", "amazon fba first month results"]
TOPICS["roblox"]["long"] += [
    "vibe coding roblox game with ai", "roblox game made with claude code", "roblox studio ai assistant 2026 tutorial", "make roblox game with chatgpt no coding",
    "roblox mcp claude code studio", "roblox game dev 30 day challenge", "roblox game blew up overnight developer story", "roblox most played games right now why",
    "roblox trending game template popular genre 2026", "roblox how to get first 100 players", "roblox game ai generated assets meshes 3d", "roblox developer income report"]
TOPICS["films"]["long"] += [
    "ai short film made with veo 3 tutorial", "ai film festival winners 2026", "ai short film million views how", "faceless youtube shorts ai story channel income",
    "seedance ai video tutorial", "kling short film workflow 2026", "ai consistent character midjourney video prompts", "viral ai content tiktok algorithm 2026",
    "ai slop shorts demonetized what to avoid", "youtube shorts ai story automation tutorial", "ai video generator free tools 2026", "make short film with ai step by step beginners"]


def tool(name):
    found = shutil.which(name)
    if found:
        return found
    if name == "yt-dlp" and (WINGET / "yt-dlp.exe").exists():
        return str(WINGET / "yt-dlp.exe")
    if name == "ffmpeg" and FFMPEG:
        return str(FFMPEG / "ffmpeg.exe")
    raise SystemExit(f"{name} was not found.")


YTDLP = tool("yt-dlp")


# The scheduled research tasks have no console, so Windows would open a terminal for every program they start.
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def run(args, timeout=120):
    return subprocess.run([YTDLP, "--no-warnings", "--ignore-config", *args], capture_output=True, text=True,
                          encoding="utf-8", errors="replace", timeout=timeout, creationflags=NO_WINDOW)


def log(*parts):
    print(time.strftime("%H:%M:%S"), *parts, flush=True)


def read_json(path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def write_json(path, data):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(json.dumps(data, indent=1, ensure_ascii=False), encoding="utf-8")


def folder(topic):
    path = DATA / topic
    path.mkdir(parents=True, exist_ok=True)
    return path


# ---------------------------------------------------------------- search

def search_one(query, newest=False):
    if newest:  # YouTube's own "sort by upload date" results page
        target = ["https://www.youtube.com/results?search_query=" + quote_plus(query) + "&sp=CAI%253D", "--playlist-end", str(SEARCH_COUNT)]
    else:
        target = [f"ytsearch{SEARCH_COUNT}:{query}"]
    for attempt in range(3):
        try:
            result = run([*target, "--flat-playlist", "--dump-json"], timeout=90)
        except subprocess.TimeoutExpired:
            time.sleep(5)
            continue
        entries = []
        for line in result.stdout.splitlines():
            try:
                e = json.loads(line)
            except ValueError:
                continue
            if e.get("id"):
                entries.append({"id": e["id"], "title": e.get("title", ""), "channel": e.get("channel") or e.get("uploader", ""),
                                "channel_id": e.get("channel_id", ""), "views": e.get("view_count") or 0,
                                "duration": e.get("duration") or 0, "query": query})
        if entries:
            return entries
        time.sleep(3 + attempt * 5)
    return []


def stage_search(topic):
    out = folder(topic) / "search.json"
    found = read_json(out, {"done": [], "videos": {}})
    found["done"] = [t for t in found["done"] if "|new|" not in t]  # the first date search did not work
    jobs = [(q, newest, "long") for q in TOPICS[topic]["long"] for newest in (False, True)]
    jobs += [(q, newest, "short") for q in TOPICS[topic].get("short", []) for newest in (False, True)]
    for query, newest, pool in jobs:
        tag = f"{pool}|{'new' if newest else 'top'}|{query}"
        if tag in found["done"]:
            continue
        got = search_one(query, newest)
        for e in got:
            old = found["videos"].get(e["id"])
            if not old or e["views"] > old["views"]:
                found["videos"][e["id"]] = {**e, "pool": pool}
        if got:
            found["done"].append(tag)
        write_json(out, found)
        log(topic, "search", f"{len(got):2d} results", tag[:70])
        time.sleep(1.2)
    log(topic, "search done:", len(found["videos"]), "unique videos")


# ---------------------------------------------------------------- meta

def fetch_meta(video_id):
    try:
        result = run(["--skip-download", "--dump-json", f"https://www.youtube.com/watch?v={video_id}"], timeout=120)
        info = json.loads(result.stdout.splitlines()[0])
    except (subprocess.TimeoutExpired, ValueError, IndexError):
        blocked = "confirm you" in (result.stderr if "result" in locals() else "")
        return video_id, {"failed": True, "reason": "bot" if blocked else "error"}
    finally:
        time.sleep(1.5)
    return video_id, {
        "upload_date": info.get("upload_date", ""), "likes": info.get("like_count"), "comments": info.get("comment_count"),
        "followers": info.get("channel_follower_count"), "views": info.get("view_count") or 0,
        "description": (info.get("description") or "")[:1200], "tags": (info.get("tags") or [])[:15],
        "chapters": [c.get("title", "") for c in (info.get("chapters") or [])][:20],
        "duration": info.get("duration") or 0, "title": info.get("title", ""), "channel": info.get("channel", "")}


def in_pool(video, pool):
    low, high = SHORT if pool == "short" else LONG
    return video["pool"] == pool and low <= video["duration"] <= high


def stage_meta(topic):
    search = read_json(folder(topic) / "search.json", {"videos": {}})["videos"]
    out = folder(topic) / "meta.json"
    meta = read_json(out, {})
    wanted = []
    for pool in ("long", "short"):
        pool_videos = sorted((v for v in search.values() if in_pool(v, pool)),
                             key=lambda v: (not re.search(r"2026|2027", v["title"]), -v["views"]))
        wanted += [v["id"] for v in pool_videos[:CANDIDATES]]
    todo = [i for i in wanted if i not in meta or meta[i].get("reason") == "bot"]
    log(topic, "meta:", len(todo), "to fetch")
    streak = 0
    for n, video_id in enumerate(todo, 1):
        _, info = fetch_meta(video_id)
        meta[video_id] = info
        streak = streak + 1 if info.get("reason") == "bot" else 0
        if streak >= 5:  # YouTube is asking for a sign-in: stop, no cookies, try again later
            write_json(out, meta)
            log(topic, "BLOCKED by the YouTube bot check; stopping this stage. Rerun later (no cookies are used).")
            raise SystemExit(3)
        if n % 10 == 0:
            write_json(out, meta)
            log(topic, "meta", n, "/", len(todo))
    write_json(out, meta)


# ---------------------------------------------------------------- pick

def stage_pick(topic):
    search = read_json(folder(topic) / "search.json", {"videos": {}})["videos"]
    meta = read_json(folder(topic) / "meta.json", {})
    cutoff = (datetime.now() - timedelta(days=MAX_AGE_DAYS)).strftime("%Y%m%d")
    chosen = {}
    for pool, keep in (("long", KEEP_LONG), ("short", KEEP_SHORTS if topic == "films" else 0)):
        rows = []
        for video_id, base in search.items():
            info = meta.get(video_id)
            if not info or info.get("failed") or not in_pool(base, pool) or info["upload_date"] < cutoff:
                continue
            rows.append({**base, **info, "id": video_id})
        rows.sort(key=lambda r: -(r["views"] or 0))
        per, picked = {}, []
        for r in rows:
            if per.get(r["channel"], 0) >= PER_CHANNEL:
                continue
            per[r["channel"]] = per.get(r["channel"], 0) + 1
            picked.append(r)
            if len(picked) >= keep:
                break
        chosen[pool] = picked
    # a leaderboard of channels across everything found, with their size
    channels = {}
    for video_id, base in search.items():
        info = meta.get(video_id) or {}
        c = channels.setdefault(base["channel"], {"channel": base["channel"], "videos": 0, "views": 0, "followers": 0})
        c["videos"] += 1
        c["views"] += base["views"] or 0
        c["followers"] = max(c["followers"], info.get("followers") or 0)
    top = sorted(channels.values(), key=lambda c: (-c["videos"], -c["views"]))[:40]
    write_json(folder(topic) / "picked.json", {"picked": chosen, "channels": top})
    log(topic, "picked", {k: len(v) for k, v in chosen.items()}, "channels ranked:", len(top))


# ---------------------------------------------------------------- captions

CUE = re.compile(r"(\d+):(\d+):(\d+)[.,]\d+ --> ")


def vtt_to_text(vtt):
    lines, last, next_mark = [], "", 0
    seconds = 0
    for raw in vtt.splitlines():
        m = CUE.match(raw)
        if m:
            seconds = int(m[1]) * 3600 + int(m[2]) * 60 + int(m[3])
            continue
        if not raw.strip() or raw.startswith(("WEBVTT", "Kind:", "Language:", "NOTE")) or "-->" in raw:
            continue
        text = re.sub(r"<[^>]+>", "", raw).strip()
        if not text or text == last:
            continue
        last = text
        if seconds >= next_mark:
            lines.append(f"\n[{seconds // 60}:{seconds % 60:02d}]")
            next_mark = seconds + 60
        lines.append(text)
    return re.sub(r"\s+", " ", " ".join(lines)).replace(" [", "\n[").strip()


def fetch_captions(row):
    path = row["dir"] / f"{row['id']}.txt"
    if path.exists():
        return row["id"], "have"
    work = row["dir"] / "_vtt"
    work.mkdir(exist_ok=True)
    try:
        result = run(["--skip-download", "--write-auto-subs", "--write-subs", "--sub-langs", "en.*,en", "--sub-format", "vtt",
             "-o", str(work / "%(id)s.%(ext)s"), f"https://www.youtube.com/watch?v={row['id']}"], timeout=120)
    except subprocess.TimeoutExpired:
        return row["id"], "timeout"
    files = sorted(work.glob(f"{row['id']}.*vtt"))
    if not files:
        return row["id"], "blocked" if "confirm you" in (result.stderr or "") else "no captions"
    text = vtt_to_text(files[0].read_text(encoding="utf-8", errors="replace"))
    for f in files:
        f.unlink()
    header = (f"# {row['title']}\nChannel: {row['channel']} ({row.get('followers') or '?'} subscribers)\n"
              f"Views: {row['views']:,} | Likes: {row.get('likes')} | Uploaded: {row['upload_date']} | Length: {row['duration']}s\n"
              f"URL: https://www.youtube.com/watch?v={row['id']}\nDescription: {row.get('description', '')[:500]}\n\n")
    path.write_text(header + text[:TRANSCRIPT_CHARS], encoding="utf-8")
    return row["id"], "ok"


def stage_captions(topic):
    picked = read_json(folder(topic) / "picked.json", {"picked": {}})["picked"]
    rows = []
    for pool, videos in picked.items():
        target = folder(topic) / ("transcripts_shorts" if pool == "short" else "transcripts")
        target.mkdir(exist_ok=True)
        rows += [{**v, "dir": target} for v in videos]
    log(topic, "captions:", len(rows), "videos")
    tally, streak = {}, 0
    for row in rows:
        video_id, outcome = fetch_captions(row)
        tally[outcome] = tally.get(outcome, 0) + 1
        streak = streak + 1 if outcome == "blocked" else 0
        if streak >= 5:
            log(topic, "captions BLOCKED by the YouTube bot check; stopping. Rerun later (no cookies are used).", tally)
            raise SystemExit(3)
        if outcome == "ok":
            time.sleep(2)
    log(topic, "captions result:", tally)


# ---------------------------------------------------------------- pack

def stage_pack(topic):
    base = folder(topic)
    for kind in ("transcripts", "transcripts_shorts"):
        files = sorted((base / kind).glob("*.txt")) if (base / kind).exists() else []
        out = base / ("batches" if kind == "transcripts" else "batches_shorts")
        out.mkdir(exist_ok=True)
        size = BATCH_SIZE if kind == "transcripts" else BATCH_SIZE * 3
        for n in range(0, len(files), size):
            chunk = files[n:n + size]
            (out / f"batch_{n // size + 1:02d}.md").write_text(
                "\n\n=====\n\n".join(f.read_text(encoding="utf-8") for f in chunk), encoding="utf-8")
        log(topic, "pack", kind, len(files), "transcripts ->", -(-len(files) // size) if files else 0, "batches")


STAGES = {"search": stage_search, "meta": stage_meta, "pick": stage_pick, "captions": stage_captions, "pack": stage_pack}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("stage", choices=[*STAGES, "all"])
    parser.add_argument("--topic", choices=list(TOPICS))
    args = parser.parse_args()
    for topic in ([args.topic] if args.topic else list(TOPICS)):
        for name in (STAGES if args.stage == "all" else [args.stage]):
            log(topic, "stage", name)
            STAGES[name](topic)


if __name__ == "__main__":
    sys.exit(main())

