"""Sending a checked-off video: YouTube (published or scheduled) and TikTok (into the owner's inbox).

Nothing here runs unless the owner approves that video in the app. TikTok does not let a personal tool post by
itself, so its videos wait in the TikTok inbox for the owner's own tap. `http` takes
(method, url, headers, data) and returns (status, headers, text), so tests can fake the platforms.
Also here: sealing the sign-in file with Windows' own protection.
"""
import base64
import ctypes
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from social import AGENT, SocialError

VIDEO_TYPES = {".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm"}
MEGABYTE = 1_000_000
CHUNK = 10 * MEGABYTE  # TikTok: 5 to 64 MB a piece, and the last one takes the remainder
SINGLE = 60 * MEGABYTE
PRIVACY = ("public", "unlisted", "private")
TRIES = 4


def http(method, url, headers, data=None, timeout=600):
    request = urllib.request.Request(url, data, {"User-Agent": AGENT, **headers}, method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as reply:
            return reply.status, {k.lower(): v for k, v in reply.headers.items()}, reply.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, {k.lower(): v for k, v in (e.headers or {}).items()}, e.read().decode("utf-8", "replace")[:3000]
    except (urllib.error.URLError, TimeoutError, OSError):
        return 0, {}, ""  # the connection dropped


def video(path):
    path = Path(path)
    if path.suffix.lower() not in VIDEO_TYPES:
        raise SocialError("The video has to be an MP4, MOV or WebM file.")
    if not path.is_file() or not path.stat().st_size:
        raise SocialError("That video file has been moved or deleted.")
    return path, path.stat().st_size, VIDEO_TYPES[path.suffix.lower()]


def _why(text, status):
    """The platform's own explanation, if it gave one."""
    try:
        error = json.loads(text)["error"]
        return str(error.get("message") or error.get("code"))[:200]
    except (ValueError, KeyError, TypeError, AttributeError):
        return f"error {status}" if status else "the connection dropped"


# ---------------------------------------------------------------- YouTube

def youtube_options(body, now=None):
    """What the owner chose in the app, checked. "Made for kids" is a legal statement, so it is never assumed."""
    title = re.sub(r"[<>]", "", str(body.get("title", ""))).strip()[:100]
    if not title:
        raise SocialError("Give the video a title.")
    if not isinstance(body.get("made_for_kids"), bool):
        raise SocialError("Say whether this video is made for kids. YouTube requires an answer.")
    privacy = body.get("privacy") or "public"
    if privacy not in PRIVACY:
        raise SocialError("Pick public, unlisted or private.")
    publish_at = str(body.get("publish_at") or "").strip()
    if publish_at:
        try:
            when = datetime.fromisoformat(publish_at.replace("Z", "+00:00"))
        except ValueError:
            raise SocialError("That date and time did not make sense.") from None
        when = when.astimezone(timezone.utc)  # a time without a zone means this PC's own time
        if when <= (now or datetime.now(timezone.utc)):
            raise SocialError("Pick a time that has not passed yet.")
        if privacy != "public":
            raise SocialError("A scheduled video goes public at that time, so choose public.")
        publish_at = when.strftime("%Y-%m-%dT%H:%M:%SZ")
    return {"title": title, "description": re.sub(r"[<>]", "", str(body.get("description", "")))[:4900],
            "privacy": privacy, "publish_at": publish_at, "made_for_kids": body["made_for_kids"],
            "ai_label": body.get("ai_label") is not False}


def youtube_upload(access, path, options, http=http, pause=time.sleep):
    """Upload with YouTube's resumable protocol. Returns the new video's id."""
    path, size, kind = video(path)
    status = {"privacyStatus": "private" if options["publish_at"] else options["privacy"],
              "selfDeclaredMadeForKids": options["made_for_kids"], "containsSyntheticMedia": options["ai_label"]}
    if options["publish_at"]:
        status["publishAt"] = options["publish_at"]
    auth = {"Authorization": f"Bearer {access}"}
    code, headers, text = http(
        "POST", "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
        {**auth, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": str(size),
         "X-Upload-Content-Type": kind},
        json.dumps({"snippet": {"title": options["title"], "description": options["description"]},
                    "status": status}).encode())
    session = headers.get("location", "")
    if code != 200 or not session.startswith("https://"):
        raise SocialError(f"YouTube would not start the upload: {_why(text, code)}.")
    data, sent = path.read_bytes(), 0
    for attempt in range(TRIES):
        code, headers, text = http("PUT", session, {**auth, "Content-Type": kind, "Content-Length": str(size - sent),
                                                    "Content-Range": f"bytes {sent}-{size - 1}/{size}"}, data[sent:])
        if code in (200, 201):
            try:
                return json.loads(text)["id"]
            except (ValueError, KeyError):
                raise SocialError("YouTube took the file but did not say where it is. Check your channel "
                                  "before trying again.") from None
        if code not in (0, 308, 500, 502, 503, 504):
            raise SocialError(f"YouTube refused the upload: {_why(text, code)}.")
        pause(2 ** attempt * 3)
        code, headers, text = http("PUT", session, {**auth, "Content-Length": "0", "Content-Range": f"bytes */{size}"}, b"")
        if code in (200, 201):  # it had arrived after all
            return json.loads(text).get("id", "")
        reached = re.search(r"bytes=0-(\d+)", headers.get("range", ""))
        sent = int(reached[1]) + 1 if reached else 0
    raise SocialError("The upload kept dropping. Check your channel, then try again.")


# ---------------------------------------------------------------- TikTok

def chunks(size):
    """(chunk_size, [(first, last), ...]) the way TikTok wants a file cut."""
    if size <= SINGLE:
        return size, [(0, size - 1)]
    count = size // CHUNK
    return CHUNK, [(i * CHUNK, size - 1 if i == count - 1 else (i + 1) * CHUNK - 1) for i in range(count)]


def _tiktok(http, access, path, body):
    code, _, text = http("POST", "https://open.tiktokapis.com/v2/post/publish/" + path,
                         {"Authorization": f"Bearer {access}", "Content-Type": "application/json; charset=UTF-8"},
                         json.dumps(body).encode())
    try:
        found = json.loads(text)
    except ValueError:
        found = {}
    if code != 200 or found.get("error", {}).get("code", "ok") != "ok":
        if "too_many_pending" in text:
            raise SocialError("TikTok already has 5 drafts waiting from the last day. Post those first.")
        raise SocialError(f"TikTok would not take it: {_why(text, code)}.")
    return found.get("data", {})


def tiktok_send(access, path, http=http, pause=time.sleep):
    """Put the video in the owner's TikTok inbox. Returns TikTok's id for following what happens to it."""
    path, size, kind = video(path)
    chunk, parts = chunks(size)
    start = _tiktok(http, access, "inbox/video/init/", {"source_info": {
        "source": "FILE_UPLOAD", "video_size": size, "chunk_size": chunk, "total_chunk_count": len(parts)}})
    url = start.get("upload_url", "")
    if not url.startswith("https://"):
        raise SocialError("TikTok did not give an upload address.")
    with path.open("rb") as f:
        for first, last in parts:
            f.seek(first)
            data = f.read(last - first + 1)
            for attempt in range(TRIES):
                code, _, text = http("PUT", url, {"Content-Type": kind, "Content-Length": str(len(data)),
                                                  "Content-Range": f"bytes {first}-{last}/{size}"}, data)
                if code in (200, 201, 206):
                    break
                if code and code < 500 or attempt == TRIES - 1:
                    raise SocialError(f"TikTok refused the upload: {_why(text, code)}.")
                pause(2 ** attempt * 3)
    return start.get("publish_id", "")


def tiktok_status(access, publish_id, http=http):
    """("in_inbox" | "posted" | "failed" | "sending", reason)."""
    found = _tiktok(http, access, "status/fetch/", {"publish_id": publish_id})
    state = {"SEND_TO_USER_INBOX": "in_inbox", "PUBLISH_COMPLETE": "posted", "FAILED": "failed"}.get(
        found.get("status"), "sending")
    return state, str(found.get("fail_reason", ""))[:100]


# ---------------------------------------------------------------- the sign-in file

class _Blob(ctypes.Structure):
    _fields_ = [("size", ctypes.c_uint32), ("data", ctypes.POINTER(ctypes.c_char))]


def _dpapi(function, data):
    """Windows encrypts to this user account: another account or PC cannot read it."""
    buffer = ctypes.create_string_buffer(data, len(data))
    source = _Blob(len(data), ctypes.cast(buffer, ctypes.POINTER(ctypes.c_char)))
    result = _Blob()
    call = getattr(ctypes.windll.crypt32, function)
    if not call(ctypes.byref(source), None, None, None, None, 0x1, ctypes.byref(result)):
        raise OSError(f"{function} failed")
    try:
        return ctypes.string_at(result.data, result.size)
    finally:
        ctypes.windll.kernel32.LocalFree(result.data)


def seal(secrets_data):
    text = json.dumps(secrets_data)
    if sys.platform != "win32":
        return text
    return json.dumps({"sealed": base64.b64encode(_dpapi("CryptProtectData", text.encode())).decode()})


def unseal(text):
    """{} if there is nothing, or it was sealed on another PC: the owner just signs in again."""
    try:
        found = json.loads(text) if text else {}
        if "sealed" in found:
            return json.loads(_dpapi("CryptUnprotectData", base64.b64decode(found["sealed"])))
        return found
    except (ValueError, OSError, AttributeError):
        return {}
