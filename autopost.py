"""Rainbow Six Siege clips that send themselves to the owner's TikTok inbox.

The owner asked for this: Jarvis cuts the clips and puts a few a day in the TikTok inbox on its own. TikTok does not let
a personal tool post for you, so every clip still waits there for the owner's own tap, where they pick the sound and
press Post. Nothing here can make a video public. Only clips cut from Siege recordings are sent; anything the inspector
says could show something private is held back.
"""
from datetime import datetime, timedelta

DEFAULT = {"on": False, "per_day": 3, "gap_hours": 2.5, "from_hour": 9, "to_hour": 22}
INBOX_CAP = 5       # TikTok: drafts waiting in one account's inbox over 24 hours
LIVE = ("approved", "sending", "in_inbox", "posted", "scheduled")


def settings(raw):
    cfg = {**DEFAULT, **(raw if isinstance(raw, dict) else {})}
    cfg["on"] = cfg["on"] is True
    for key, low, high in (("per_day", 1, 5), ("from_hour", 0, 23), ("to_hour", 1, 24)):
        try:
            cfg[key] = max(low, min(high, int(cfg[key])))
        except (TypeError, ValueError):
            cfg[key] = DEFAULT[key]
    try:
        cfg["gap_hours"] = max(0.0, min(12.0, float(cfg["gap_hours"])))
    except (TypeError, ValueError):
        cfg["gap_hours"] = DEFAULT["gap_hours"]
    return {k: cfg[k] for k in DEFAULT}


def siege_ids(jobs):
    """Drafts that came from a Rainbow Six Siege recording, in the order they were cut."""
    return [c["draft"] for job in jobs if "rainbow six" in str(job.get("game", "")).lower()
            for c in job.get("clips", []) if c.get("draft")]


def tiktok_sends(drafts):
    """When each video was put (or is being put) in a TikTok inbox."""
    found = []
    for draft in drafts:
        send = draft.get("sends", {}).get("tiktok")
        if send and send.get("state") in LIVE:
            try:
                found.append(datetime.fromisoformat(send.get("at", "")))
            except ValueError:
                pass
    return found


def choose(drafts, jobs, held, cfg, now):
    """The id of the one clip to send now, or None. One at a time, spaced out over the day."""
    if not cfg["on"] or not cfg["from_hour"] <= now.hour < cfg["to_hour"]:
        return None
    sent = tiktok_sends(drafts)
    if sum(t.date() == now.date() for t in sent) >= cfg["per_day"]:
        return None
    if sum(now - t < timedelta(hours=24) for t in sent) >= INBOX_CAP:
        return None
    if sent and now - max(sent) < timedelta(hours=cfg["gap_hours"]):
        return None
    wanted = set(siege_ids(jobs))
    for draft in drafts:  # drafts are kept oldest first
        if draft["id"] in wanted and draft["id"] not in held and not draft.get("sends") \
                and draft.get("status") != "posted" and "tiktok" in draft.get("platforms", []):
            return draft["id"]
    return None
