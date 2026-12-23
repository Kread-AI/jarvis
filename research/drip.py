"""Slow, polite transcript collector: one video every 3 to 5 minutes, anonymous, no cookies, no sign-in.

YouTube pushes back on fast collecting ("confirm you're not a bot", then "429 too many requests"). So this asks
for as little as it can: the video's details, then one English caption track, and nothing more for videos too old
to use. When YouTube says no it waits 3 hours, longer each time it says no again. It never uses cookies, an account
or anything meant to get around that limit.

Queue: videos already found by harvest.py (search.json) for films and roblox (fba is paused), new uploads and
newest-looking titles first. Every tenth video it also runs one "newest uploads" search, so the queue keeps up with
what is being posted. Saves transcripts to <topic>/transcripts (same format harvest.py makes) and notes every video in
<topic>/drip_state.json so nothing is fetched twice.

Run:  python drip.py [--max-per-day 150]
Stop: close it, or end the "JARVIS Research Drip" task.
"""
import argparse
import json
import random
import re
import subprocess
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import harvest  # noqa: E402

DATA = harvest.DATA
TOPICS = [t for t in ("films", "fba", "roblox") if t not in harvest.PAUSED]
REFRESH_EVERY = 10     # videos between searches for new uploads
FRESH_DAYS = 14        # how long a newly found video goes to the front of the queue
FRESH_VIEWS = 500      # a new upload needs some audience before it is worth reading
MAX_AGE_DAYS = 400
PAUSE = (180, 300)  # seconds between videos
PER_DAY = 150
BLOCK_HOURS = (3, 6, 12, 24)  # longer each time YouTube says no again


def log(*parts):
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + " ".join(str(p) for p in parts)
    print(line, flush=True)
    with open(DATA / "drip.log", "a", encoding="utf-8") as f:
        f.write(line + "\n")


def queue(topic, state):
    search = harvest.read_json(DATA / topic / "search.json", {"videos": {}})["videos"]
    rows = [v for v in search.values() if v["id"] not in state and harvest.in_pool(v, v["pool"])
            and (v["pool"] == "long" and 300 <= v["duration"] <= 3000 or v["pool"] == "short")]
    recent = (datetime.now() - timedelta(days=FRESH_DAYS)).strftime("%Y-%m-%d")
    rows.sort(key=lambda v: (v.get("found", "") < recent, v["pool"] == "short",
                             not re.search(r"2026|2027", v["title"]), -v["views"]))
    return rows


def refresh():
    """One search for the newest uploads, moving through the search words a step at a time."""
    jobs = [(topic, pool, query) for topic in TOPICS
            for pool, queries in harvest.TOPICS[topic].items() for query in queries]
    state_path = DATA / "refresh.json"
    step = harvest.read_json(state_path, {}).get("next", 0) % len(jobs)
    topic, pool, query = jobs[step]
    search_path = DATA / topic / "search.json"
    search = harvest.read_json(search_path, {"done": [], "videos": {}})
    added = 0
    for video in harvest.search_one(query, newest=True):
        if video["id"] not in search["videos"] and video["views"] >= FRESH_VIEWS:
            search["videos"][video["id"]] = {**video, "pool": pool, "found": time.strftime("%Y-%m-%d")}
            added += 1
    if added:
        harvest.write_json(search_path, search)
    harvest.write_json(state_path, {"next": step + 1})
    log(topic, "search", "found", added, "new")


def caption_track(info):
    """The one English caption track worth asking for: a person's, else what was spoken. Never a machine
    translation, which YouTube limits hardest. Returns (language, automatic) or None."""
    manual = [k for k in info.get("subtitles") or {} if k == "en" or k.startswith("en-")]
    if manual:
        return ("en" if "en" in manual else sorted(manual)[0]), False
    auto = info.get("automatic_captions") or {}
    if "en-orig" in auto:
        return "en-orig", True
    if "en" in auto and not any(k.endswith("-orig") for k in auto):
        return "en", True
    return None


def refused(said):
    return "HTTP Error 429" in said or "confirm you" in said


def fetch(video, topic):
    """The details, then one caption track. Returns 'ok', 'old', 'no captions', 'blocked' or 'error'."""
    work = DATA / topic / "_drip"
    work.mkdir(parents=True, exist_ok=True)
    info_file = work / f"{video['id']}.info.json"
    try:
        details = harvest.run(["--skip-download", "-J", f"https://www.youtube.com/watch?v={video['id']}"], timeout=180)
        if refused(details.stderr or ""):
            return "blocked"
        try:
            info = json.loads(details.stdout)
        except ValueError:
            return "error"
        if not isinstance(info, dict):  # YouTube says "null" for a video it will not show
            return "error"
        cutoff = (datetime.now() - timedelta(days=MAX_AGE_DAYS)).strftime("%Y%m%d")
        if (info.get("upload_date") or "") < cutoff:
            return "old"
        track = caption_track(info)
        if not track:
            return "no captions"
        language, automatic = track
        info_file.write_text(details.stdout, encoding="utf-8")
        captions = harvest.run(["--load-info-json", str(info_file), "--skip-download",
                                "--write-auto-subs" if automatic else "--write-subs", "--sub-langs", language,
                                "--sub-format", "vtt", "-o", str(work / "%(id)s.%(ext)s")], timeout=180)
        vtts = sorted(work.glob(f"{video['id']}.*vtt"))
        if not vtts:  # asked for a track that exists and got nothing: not the video's fault
            return "blocked" if refused(captions.stderr or "") else "error"
        text = harvest.vtt_to_text(vtts[0].read_text(encoding="utf-8", errors="replace"))
        out = DATA / topic / ("transcripts_shorts" if video["pool"] == "short" else "transcripts")
        out.mkdir(parents=True, exist_ok=True)
        header = (f"# {info.get('title', video['title'])}\nChannel: {info.get('channel', video['channel'])} "
                  f"({info.get('channel_follower_count') or '?'} subscribers)\n"
                  f"Views: {info.get('view_count') or 0:,} | Likes: {info.get('like_count')} | Uploaded: {info.get('upload_date')} "
                  f"| Length: {info.get('duration')}s\nURL: https://www.youtube.com/watch?v={video['id']}\n"
                  f"Description: {(info.get('description') or '')[:500]}\n\n")
        (out / f"{video['id']}.txt").write_text(header + text[:harvest.TRANSCRIPT_CHARS], encoding="utf-8")
        return "ok"
    except subprocess.TimeoutExpired:
        return "error"
    finally:
        for f in work.glob(f"{video['id']}.*"):
            f.unlink(missing_ok=True)


def done_on(day):
    """Videos already handled that day, so a restart does not start the allowance over."""
    try:
        lines = (DATA / "drip.log").read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return 0
    return sum(1 for line in lines if line.startswith(day)
               and len(line.split()) > 3 and line.split()[3] in ("ok", "old", "no", "error"))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--max-per-day", type=int, default=PER_DAY)
    args = parser.parse_args()
    today = time.strftime("%Y-%m-%d")
    done_today, turn, refusals, said_full = done_on(today), 0, 0, False
    log("drip started")
    since_search = REFRESH_EVERY  # look for new uploads straight away
    while True:
        if time.strftime("%Y-%m-%d") != today:
            today, done_today, said_full = time.strftime("%Y-%m-%d"), 0, False
        if done_today >= args.max_per_day:
            if not said_full:
                log("daily limit reached; carries on after midnight")
                said_full = True
            time.sleep(1800)
            continue
        if since_search >= REFRESH_EVERY:
            since_search = 0
            try:
                refresh()
            except (OSError, subprocess.SubprocessError) as e:
                log("search failed", type(e).__name__)
        worked = False
        turn += 1
        first = turn % len(TOPICS)
        for topic in TOPICS[first:] + TOPICS[:first]:  # take turns so every topic fills up
            state_path = DATA / topic / "drip_state.json"
            state = harvest.read_json(state_path, {})
            todo = queue(topic, state)
            if not todo:
                continue
            video = todo[0]
            try:
                outcome = fetch(video, topic)
            except Exception as e:  # one odd video must not stop the collector
                log(topic, "failed on", video["id"], repr(e)[:200])
                outcome = "error"
            if outcome == "blocked":
                hours = BLOCK_HOURS[min(refusals, len(BLOCK_HOURS) - 1)]
                refusals += 1
                log(topic, "blocked by YouTube (bot check or too many requests); sleeping", hours, "hours (no cookies are used)")
                time.sleep(hours * 3600)
                worked = True
                break
            refusals = 0
            state[video["id"]] = outcome
            harvest.write_json(state_path, state)
            done_today += 1
            since_search += 1
            log(topic, outcome, video["id"], video["title"][:60])
            worked = True
            time.sleep(random.uniform(*PAUSE))
            break
        if not worked:
            log("queue empty for all topics; checking again in 6 hours")
            time.sleep(6 * 3600)


if __name__ == "__main__":
    main()
