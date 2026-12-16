"""The owner's social accounts: followers, posts and how they change from day to day.

Three ways to track an account (this file only reads; sending a checked-off video is in publish.py):
  public     YouTube and TikTok by @handle: what anyone can see, no sign-in
  signed_in  YouTube and TikTok after the owner signs in on the platform's own page (OAuth)
  typed      any other platform, with follower counts the owner types in
`data` is social.json. `secrets_data` is social_keys.json (app keys and tokens), which never leaves this PC.
Network calls take `http` and `ytdlp` so tests can fake them. jarvis.py does the file reading and writing.
"""
import base64
import hashlib
import html
import json
import os
import re
import secrets as random
import shutil
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path

NAMES = {"youtube": "YouTube", "tiktok": "TikTok"}
KEEP_DAYS = 400
STALE_SECONDS = 6 * 3600
HANDLE = re.compile(r"[A-Za-z0-9._-]{1,60}")
AGENT = "Jarvis/1.0 (personal stats reader)"
STATS = ("followers", "following", "likes", "views", "videos")


class SocialError(ValueError):
    """Something the owner can read and act on. Never carries a key or token."""


def empty():
    return {"accounts": [], "drafts": []}


def empty_secrets():
    return {"keys": {}, "tokens": {}}


def _number(value):
    try:
        return max(0, int(str(value).replace(",", "").strip()))
    except (TypeError, ValueError):
        raise SocialError("Type a whole number.") from None


def add_draft(data, body, today):
    title = str(body.get("title", "")).strip()[:100]
    file = Path(str(body.get("file", "")).strip().strip('"'))
    if not title:
        raise SocialError("Give the video a title.")
    if file.suffix.lower() not in (".mp4", ".mov", ".webm") or not file.is_file():
        raise SocialError("Give the full path of an MP4, MOV or WebM file on this PC.")
    platforms = [p for p in body.get("platforms") or list(NAMES) if p in NAMES]
    draft = {"id": random.token_hex(5), "title": title, "caption": str(body.get("caption", ""))[:2000],
             "platforms": platforms or list(NAMES), "file": str(file), "added": today.isoformat(), "status": "", "sends": {}}
    for key in ("category", "group", "note"):  # how the waiting videos are sorted, and anything to know first
        value = " ".join(str(body.get(key, "")).split())[:120]
        if value:
            draft[key] = value
    data["drafts"].append(draft)
    return draft


def find_draft(data, draft_id):
    for draft in data["drafts"]:
        if draft["id"] == draft_id:
            return draft
    raise SocialError("That draft is no longer here.")


def waiting(draft):
    """Not checked off yet."""
    return draft.get("status") != "posted" and not draft.get("sends")


def poster(data, secrets_data, platform, account_id=""):
    """The signed-in account a video would go to. Never guesses between two."""
    able = [a for a in data["accounts"] if a["platform"] == platform and a["source"] == "signed_in"
            and can_post(platform, secrets_data["tokens"].get(a["id"]))]
    if account_id:
        able = [a for a in able if a["id"] == account_id]
    if not able:
        raise SocialError(f"Sign in to {NAMES[platform]} with posting turned on first.")
    if len(able) > 1:
        raise SocialError(f"Choose which {NAMES[platform]} account it goes to.")
    return able[0]


def draft_view(draft):
    return {"id": draft["id"], "title": draft["title"], "caption": draft.get("caption", ""),
            "platforms": draft["platforms"], "added": draft["added"], "status": draft.get("status", ""),
            "file": draft["file"], "video": f"/media/draft/{draft['id']}" if Path(draft["file"]).is_file() else "",
            "waiting": waiting(draft), "category": draft.get("category", "Other"),
            "group": draft.get("group", ""), "note": draft.get("note", ""),
            "sends": {p: {k: s.get(k, "") for k in ("state", "at", "url", "error", "account", "publish_at")}
                      for p, s in draft.get("sends", {}).items()}}


def find(data, account_id):
    for account in data["accounts"]:
        if account["id"] == account_id:
            return account
    raise SocialError("That account is no longer here.")


def clean_handle(platform, text):
    """Take a handle, @handle or profile link."""
    text = str(text or "").strip()
    link = re.search(r"(?:youtube|tiktok)\.com/(?:@|c/|user/)?([^/?#\s]+)", text)
    handle = (link.group(1) if link else text).lstrip("@")
    if not HANDLE.fullmatch(handle):
        raise SocialError(f"That does not look like a {NAMES.get(platform, '')} handle. Use the part after the @.")
    return handle


def _account(platform, name, handle, today):
    return {"id": random.token_hex(5), "platform": platform, "name": name, "handle": handle, "added": today.isoformat(),
            "source": "typed", "stats": {}, "posts": [], "analytics": None, "history": {}, "updated": "", "error": ""}


def add(data, body, today):
    platform = str(body.get("platform", ""))
    if platform in NAMES:
        handle = clean_handle(platform, body.get("handle"))
        if any(a["platform"] == platform and a["handle"].lower() == handle.lower() for a in data["accounts"]):
            raise SocialError("That account is already being tracked.")
        account = _account(platform, "@" + handle, handle, today)
        account["source"] = "public"
    elif platform == "other":
        name = str(body.get("name", "")).strip()[:40]
        if not name:
            raise SocialError("Name the platform, for example Instagram.")
        account = _account("other", name, str(body.get("handle", "")).strip().lstrip("@")[:60], today)
        typed_count(account, body.get("followers"), today)
    else:
        raise SocialError("Pick a platform.")
    data["accounts"].append(account)
    return account


def new_signed_account(data, platform, today):
    account = _account(platform, NAMES[platform], "", today)
    data["accounts"].append(account)
    return account


def absorb(data, account):
    """Signing in from the Add box can make a second card for an account Jarvis already had. The signed-in one
    takes over its follower history and drafts. Returns the ids that went away."""
    if account["source"] != "signed_in" or not account["handle"]:
        return []
    older = data["accounts"][:data["accounts"].index(account)]
    twins = [a for a in data["accounts"] if a is not account and a["platform"] == account["platform"]
             and a["handle"].lower() == account["handle"].lower() and (a["source"] != "signed_in" or a in older)]
    for twin in twins:
        account["history"] = {**twin["history"], **account["history"]}
        data["accounts"].remove(twin)
    gone = [a["id"] for a in twins]
    for draft in data["drafts"]:
        for send in draft.get("sends", {}).values():
            if send.get("account") in gone:
                send["account"] = account["id"]
    return gone


def typed_count(account, followers, today):
    account["stats"]["followers"] = _number(followers)
    account["updated"] = datetime.now().isoformat(timespec="seconds")
    snapshot(account, today)


def snapshot(account, today):
    """One row a day; later readings that day replace it. This is where "new followers" comes from."""
    row = {key: account["stats"][key] for key in ("followers", "views", "likes", "videos")
           if account["stats"].get(key) is not None}
    if row:
        account["history"][today.isoformat()] = row
        for old in sorted(account["history"])[:-KEEP_DAYS]:
            del account["history"][old]


# ---------------------------------------------------------------- network

def http(method, url, form=None, body=None, token=None):
    headers = {"User-Agent": AGENT, "Accept": "application/json"}
    data = None
    if form is not None:
        data, headers["Content-Type"] = urllib.parse.urlencode(form).encode(), "application/x-www-form-urlencoded"
    elif body is not None:
        data, headers["Content-Type"] = json.dumps(body).encode(), "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data, headers, method=method), timeout=30) as reply:
            return reply.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        text = e.read().decode("utf-8", "replace")[:2000]
        if text.lstrip().startswith("{"):
            return text  # the platforms explain their errors in the body
        raise SocialError(f"The site answered with error {e.code}. Try again later.") from None
    except (urllib.error.URLError, TimeoutError, OSError):
        raise SocialError("Could not reach the site. Check the internet connection.") from None


def _json(text):
    try:
        found = json.loads(text or "{}")
    except ValueError:
        raise SocialError("The site sent something unreadable. Try again later.") from None
    error = found.get("error")
    if isinstance(error, dict) and str(error.get("code", "ok")) not in ("ok", "0"):
        raise SocialError(f"The site said: {str(error.get('message') or error.get('code'))[:200]}")
    if isinstance(error, str) and error:
        raise SocialError(f"Sign-in problem: {str(found.get('error_description') or error)[:200]}")
    return found


def _ytdlp_path():
    packaged = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft/WinGet/Packages"
    found = packaged / "yt-dlp.yt-dlp_Microsoft.Winget.Source_8wekyb3d8bbwe/yt-dlp.exe"
    return str(found) if found.exists() else shutil.which("yt-dlp")


def ytdlp(url):
    """The public list of a profile's latest posts, as yt-dlp reads it."""
    program = _ytdlp_path()
    if not program:
        raise SocialError("Public tracking needs the free yt-dlp program, which was not found on this PC.")
    try:
        result = subprocess.run(
            [program, "--flat-playlist", "-J", "--playlist-end", "20", "--extractor-args", "youtubetab:approximate_date",
             "--", url], capture_output=True, encoding="utf-8", errors="replace", timeout=120,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        return json.loads(result.stdout)
    except (subprocess.TimeoutExpired, ValueError, OSError):
        return None


def _day(stamp):
    return date.fromtimestamp(stamp).isoformat() if stamp else ""


def _post(title, url, day, views, likes=None, comments=None, shares=None):
    return {"title": str(title or "Untitled").strip()[:140], "url": url or "", "date": day,
            "views": views or 0, "likes": likes, "comments": comments, "shares": shares}


def _youtube_feed(channel, posts, http):
    """YouTube's own public feed of a channel's newest uploads. The Shorts list has no dates or view counts; this
    has both. Returns False if it could not be read."""
    if not http or not re.fullmatch(r"UC[\w-]{22}", channel or ""):
        return False
    try:
        feed = http("GET", f"https://www.youtube.com/feeds/videos.xml?channel_id={channel}")
    except SocialError:
        return False
    found = False
    for entry in feed.split("<entry>")[1:]:
        video = re.search(r"<yt:videoId>([\w-]+)<", entry)
        day = re.search(r"<published>(\d{4}-\d\d-\d\d)", entry)
        views = re.search(r'<media:statistics views="(\d+)"', entry)
        if not (video and day and views):
            continue
        title = re.search(r"<title>([^<]*)</title>", entry)
        likes = re.search(r'<media:starRating count="(\d+)"', entry)
        post = posts.setdefault(video[1], _post(html.unescape(title[1]) if title else "",
                                                f"https://www.youtube.com/watch?v={video[1]}", "", 0))
        post.update(date=day[1], views=int(views[1]), likes=int(likes[1]) if likes else None)
        found = True
    return found


def public_youtube(handle, ytdlp, http=None):
    posts, name, followers, channel = {}, "", None, ""
    base = f"https://www.youtube.com/channel/{handle}" if re.fullmatch(r"UC[\w-]{22}", handle) \
        else f"https://www.youtube.com/@{handle}"
    read = False
    for tab in ("videos", "shorts"):  # a channel may have only one of the two
        found = ytdlp(f"{base}/{tab}")
        if not found:
            continue
        read = True
        name = name or found.get("channel") or ""
        channel = channel or found.get("channel_id") or ""
        followers = found.get("channel_follower_count") if followers is None else followers
        for e in found.get("entries") or []:
            posts[e.get("id")] = _post(e.get("title"), e.get("url"), _day(e.get("timestamp")), e.get("view_count"))
    if not read:
        raise SocialError("Could not find that YouTube channel, or it has no videos yet.")
    if _youtube_feed(channel, posts, http):  # older ones with no date or count would drag the averages to zero
        posts = {key: post for key, post in posts.items() if post["date"]}
    listed = sorted(posts.values(), key=lambda p: p["date"], reverse=True)[:20]
    return {"name": name, "posts": listed,
            "stats": {"followers": followers, "views": sum(p["views"] for p in listed), "videos": None}}


def public_tiktok(handle, http, ytdlp):
    page = http("GET", f"https://www.tiktok.com/@{handle}")
    counts = {}
    for key, label in (("followerCount", "followers"), ("followingCount", "following"),
                       ("heartCount", "likes"), ("videoCount", "videos")):
        match = re.search(rf'"{key}":(\d+)', page)
        counts[label] = int(match.group(1)) if match else None
    if counts["followers"] is None:
        raise SocialError("Could not read that TikTok profile. Check the handle, or try again later.")
    posts = []
    if counts["videos"]:
        found = ytdlp(f"https://www.tiktok.com/@{handle}") or {}
        posts = [_post(e.get("title") or e.get("description"), e.get("url"), _day(e.get("timestamp")),
                       e.get("view_count"), e.get("like_count"), e.get("comment_count"), e.get("repost_count"))
                 for e in found.get("entries") or []]
    name = re.search(r'"nickname":"([^"\\]{1,80})"', page)
    counts["views"] = sum(p["views"] for p in posts) if posts else None
    return {"name": name.group(1) if name else "", "posts": posts, "stats": counts}


# ---------------------------------------------------------------- sign-in (OAuth with PKCE)

YOUTUBE_SCOPES = ("https://www.googleapis.com/auth/youtube.readonly "
                  "https://www.googleapis.com/auth/yt-analytics.readonly")
TIKTOK_SCOPES = "user.info.basic,user.info.stats,video.list"
POST_SCOPE = {"youtube": "https://www.googleapis.com/auth/youtube.upload", "tiktok": "video.upload"}  # only if asked for
TOKEN_URL = {"youtube": "https://oauth2.googleapis.com/token", "tiktok": "https://open.tiktokapis.com/v2/oauth/token/"}
ID_FIELD = {"youtube": "client_id", "tiktok": "client_key"}


def redirect_uri(platform, port):
    return f"http://127.0.0.1:{port}/oauth/{platform}" + ("/" if platform == "tiktok" else "")


def save_keys(secrets_data, platform, client_id, client_secret):
    if platform not in NAMES:
        raise SocialError("Pick YouTube or TikTok.")
    client_id, client_secret = str(client_id or "").strip(), str(client_secret or "").strip()
    if not re.fullmatch(r"[\w.-]{6,200}", client_id) or not re.fullmatch(r"[\w.-]{6,200}", client_secret):
        raise SocialError("Copy both values exactly as the developer page shows them.")
    secrets_data["keys"][platform] = {ID_FIELD[platform]: client_id, "client_secret": client_secret}


def can_post(platform, token):
    return bool(token) and POST_SCOPE.get(platform, "-") in re.split(r"[ ,]+", token.get("scope", ""))


def start_sign_in(secrets_data, platform, port, posting=False):
    """The platform's own sign-in page, and what is needed to finish when it sends the owner back."""
    keys = secrets_data["keys"].get(platform)
    if not keys:
        raise SocialError(f"Add your {NAMES.get(platform, '')} app keys first (one-time setup).")
    state, verifier = random.token_urlsafe(24), random.token_urlsafe(48)
    digest = hashlib.sha256(verifier.encode()).digest()
    query = {"response_type": "code", "redirect_uri": redirect_uri(platform, port), "state": state,
             "code_challenge_method": "S256"}
    if platform == "youtube":
        scopes = YOUTUBE_SCOPES + (" " + POST_SCOPE[platform] if posting else "")
        query.update(client_id=keys["client_id"], scope=scopes, access_type="offline", prompt="consent",
                     code_challenge=base64.urlsafe_b64encode(digest).decode().rstrip("="))
        url = "https://accounts.google.com/o/oauth2/v2/auth?"
    else:
        scopes = TIKTOK_SCOPES + ("," + POST_SCOPE[platform] if posting else "")
        query.update(client_key=keys["client_key"], scope=scopes, code_challenge=digest.hex())  # TikTok wants hex
        url = "https://www.tiktok.com/v2/auth/authorize/?"
    return url + urllib.parse.urlencode(query), state, verifier


def _token(found, old=None):
    if not found.get("access_token"):
        raise SocialError("The sign-in did not give back a pass. Try signing in again.")
    return {"access_token": found["access_token"],
            "refresh_token": found.get("refresh_token") or (old or {}).get("refresh_token", ""),
            "expires_at": time.time() + int(found.get("expires_in", 3600)),
            "scope": found.get("scope") or (old or {}).get("scope", "")}


def finish_sign_in(platform, keys, code, verifier, port, http):
    form = {**keys, "code": code, "grant_type": "authorization_code", "code_verifier": verifier,
            "redirect_uri": redirect_uri(platform, port)}
    return _token(_json(http("POST", TOKEN_URL[platform], form=form)))


def fresh_token(platform, keys, token, save_token, http):
    if token["expires_at"] > time.time() + 90:
        return token["access_token"]
    if not keys or not token.get("refresh_token"):
        raise SocialError("The sign-in ran out. Sign in again.")
    form = {**keys, "grant_type": "refresh_token", "refresh_token": token["refresh_token"]}
    new = _token(_json(http("POST", TOKEN_URL[platform], form=form)), token)
    save_token(new)  # at once: TikTok replaces the refresh token every time
    return new["access_token"]


def revoke(platform, keys, token, http):
    """Best effort: forgetting the token here is what matters."""
    try:
        if platform == "youtube":
            http("POST", "https://oauth2.googleapis.com/revoke", form={"token": token.get("refresh_token") or token["access_token"]})
        else:
            http("POST", "https://open.tiktokapis.com/v2/oauth/revoke/", form={**keys, "token": token["access_token"]})
    except (SocialError, KeyError):
        pass


def signed_youtube(access, http, today):
    def get(url, **query):
        return _json(http("GET", url + "?" + urllib.parse.urlencode(query), token=access))

    api = "https://www.googleapis.com/youtube/v3/"
    channels = get(api + "channels", part="snippet,statistics,contentDetails", mine="true").get("items") or []
    if not channels:
        raise SocialError("That Google account has no YouTube channel yet.")
    channel = channels[0]
    totals = channel.get("statistics", {})
    uploads = channel.get("contentDetails", {}).get("relatedPlaylists", {}).get("uploads")
    posts = []
    if uploads and int(totals.get("videoCount", 0)):
        ids = [i["contentDetails"]["videoId"] for i in
               get(api + "playlistItems", part="contentDetails", playlistId=uploads, maxResults=20).get("items", [])]
        if ids:
            for v in get(api + "videos", part="snippet,statistics", id=",".join(ids)).get("items", []):
                s = v.get("statistics", {})
                posts.append(_post(v["snippet"].get("title"), f"https://youtu.be/{v['id']}",
                                   v["snippet"].get("publishedAt", "")[:10], int(s.get("viewCount", 0)),
                                   int(s.get("likeCount", 0)), int(s.get("commentCount", 0))))
    analytics = None
    try:
        report = get("https://youtubeanalytics.googleapis.com/v2/reports", ids="channel==MINE",
                     startDate=(today - timedelta(days=28)).isoformat(), endDate=today.isoformat(),
                     metrics="views,estimatedMinutesWatched,averageViewDuration,subscribersGained,subscribersLost,likes")
        if report.get("rows"):
            values = dict(zip([c["name"] for c in report["columnHeaders"]], report["rows"][0]))
            analytics = {"views": values.get("views"), "minutes_watched": values.get("estimatedMinutesWatched"),
                         "avg_view_seconds": values.get("averageViewDuration"), "likes": values.get("likes"),
                         "followers_gained": values.get("subscribersGained"),
                         "followers_lost": values.get("subscribersLost")}
    except SocialError:
        pass  # the channel numbers still count if the analytics service says no
    return {"name": channel.get("snippet", {}).get("title", ""), "posts": posts, "analytics": analytics,
            "handle": channel.get("snippet", {}).get("customUrl", "").lstrip("@"),
            "stats": {"followers": int(totals.get("subscriberCount", 0)), "views": int(totals.get("viewCount", 0)),
                      "videos": int(totals.get("videoCount", 0))}}


def signed_tiktok(access, http):
    api = "https://open.tiktokapis.com/v2/"
    user = _json(http("GET", api + "user/info/?fields=display_name,follower_count,following_count,likes_count,video_count",
                      token=access)).get("data", {}).get("user", {})
    listed = _json(http("POST", api + "video/list/?fields=id,title,video_description,create_time,view_count,"
                        "like_count,comment_count,share_count,share_url", body={"max_count": 20}, token=access))
    posts = [_post(v.get("title") or v.get("video_description"), v.get("share_url"), _day(v.get("create_time")),
                   v.get("view_count"), v.get("like_count"), v.get("comment_count"), v.get("share_count"))
             for v in listed.get("data", {}).get("videos", [])]
    return {"name": user.get("display_name", ""), "posts": posts,
            "stats": {"followers": user.get("follower_count"), "following": user.get("following_count"),
                      "likes": user.get("likes_count"), "videos": user.get("video_count"),
                      "views": sum(p["views"] for p in posts) if posts else None}}


# ---------------------------------------------------------------- refresh

def fetch(account, keys, token, save_token, today, http=http, ytdlp=ytdlp):
    platform = account["platform"]
    if platform not in NAMES:
        raise SocialError("Type the new follower count for this one.")
    if account["source"] != "signed_in":
        return public_youtube(account["handle"], ytdlp, http) if platform == "youtube" \
            else public_tiktok(account["handle"], http, ytdlp)
    if not token:
        raise SocialError("Sign in again.")
    access = fresh_token(platform, keys, token, save_token, http)
    return signed_youtube(access, http, today) if platform == "youtube" else signed_tiktok(access, http)


def apply(account, found, today):
    account["name"] = found.get("name") or account["name"]
    account["handle"] = found.get("handle") or account["handle"]
    account["posts"] = found["posts"]
    account["analytics"] = found.get("analytics")
    account["stats"] = {k: v for k, v in found["stats"].items() if v is not None}
    account["updated"] = datetime.now().isoformat(timespec="seconds")
    account["error"] = ""
    snapshot(account, today)


def stale(account, now=None):
    if account["platform"] not in NAMES:
        return False
    if not account["updated"]:
        return True
    return ((now or datetime.now()) - datetime.fromisoformat(account["updated"])).total_seconds() > STALE_SECONDS


# ---------------------------------------------------------------- what the page shows

def change(history, today, days):
    """Followers gained over the last `days`, from the daily rows. None until there are two days of them."""
    rows = sorted((day, row["followers"]) for day, row in history.items() if "followers" in row)
    if len(rows) < 2:
        return None
    start = (today - timedelta(days=days)).isoformat()
    since, before = next((r for r in reversed(rows) if r[0] <= start), rows[0])
    return {"change": rows[-1][1] - before, "since": since}


def insights(posts, today):
    if not posts:
        return None
    month = (today - timedelta(days=28)).isoformat()
    views = sum(p["views"] for p in posts)
    reacted = [p for p in posts if p["likes"] is not None]
    seen = sum(p["views"] for p in reacted)
    return {"avg_views": round(views / len(posts)), "best": max(posts, key=lambda p: p["views"]),
            "posts_28d": sum(1 for p in posts if p["date"] >= month) if any(p["date"] for p in posts) else None,
            "engagement_pct": round(sum(p["likes"] + (p["comments"] or 0) for p in reacted) / seen * 100, 1)
            if seen else None}


def url_of(account):
    handle = account["handle"]
    if not handle:
        return ""
    if account["platform"] == "tiktok":
        return f"https://www.tiktok.com/@{handle}"
    if account["platform"] == "youtube":
        return f"https://www.youtube.com/{'channel/' if handle.startswith('UC') and len(handle) == 24 else '@'}{handle}"
    return ""


def view(data, secrets_data, today, port, refreshing=()):
    """Safe for the browser: no key or token is in here."""
    accounts = []
    for a in data["accounts"]:
        accounts.append({
            "id": a["id"], "platform": a["platform"], "name": a["name"], "handle": a["handle"], "url": url_of(a),
            "source": a["source"], "stats": {k: a["stats"].get(k) for k in STATS},
            "can_post": a["source"] == "signed_in" and can_post(a["platform"], secrets_data["tokens"].get(a["id"])),
            "views_scope": "all time" if a["source"] == "signed_in" and a["platform"] == "youtube" else "latest posts",
            "new": {name: change(a["history"], today, days) for name, days in (("day", 1), ("week", 7), ("month", 28))},
            "history": [{"date": day, "followers": row.get("followers"), "views": row.get("views")}
                        for day, row in sorted(a["history"].items())[-60:]],
            "posts": a["posts"], "insights": insights(a["posts"], today), "analytics": a["analytics"],
            "updated": a["updated"], "error": a["error"], "refreshing": a["id"] in refreshing})
    weekly = [x["new"]["week"]["change"] for x in accounts if x["new"]["week"]]
    return {
        "platforms": {p: {"name": n, "keys_saved": p in secrets_data["keys"], "redirect": redirect_uri(p, port)}
                      for p, n in NAMES.items()},
        "totals": {"accounts": len(accounts), "followers": sum(x["stats"]["followers"] or 0 for x in accounts),
                   "new_week": sum(weekly) if weekly else None},
        "accounts": accounts, "drafts": [draft_view(d) for d in data["drafts"]],
        "waiting": sum(1 for d in data["drafts"] if waiting(d))}
