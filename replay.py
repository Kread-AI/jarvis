"""A day in the town: the Autopilot log for one day as a short sequence of scenes (which building, what happened).

Pure functions. The page plays the scenes over the town in about 20 seconds.
"""
KIND_HOME = {"brain": "brain", "pitch": "pitch", "clips": "clips", "autosend": "clips", "studio": "studio", "ideas": "studio",
             "research": "research", "learn": "research", "backup": "hall", "report": "hall", "roadmap": "brain",
             "reminder": "library", "control": "library", "gazette": "hall", "samples": "pitch", "scores": "scores"}
MAX_SCENES = 24


def scenes(log, day):
    """Oldest first. `log` is pilot_log (newest first); entries from other days are left out."""
    todays = [e for e in log if isinstance(e, dict) and str(e.get("at", ""))[:10] == day]
    out = []
    for e in reversed(todays):
        out.append({"time": str(e["at"])[11:16], "home": KIND_HOME.get(str(e.get("kind")), "library"),
                    "text": str(e.get("text", ""))[:120]})
    if len(out) > MAX_SCENES:  # keep the first and last, thin out the middle evenly
        step = (len(out) - 1) / (MAX_SCENES - 1)
        out = [out[round(i * step)] for i in range(MAX_SCENES)]
    return out
