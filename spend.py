"""Which of Jarvis's jobs used the Claude plan. Only counts are kept, never any words.

Claude Code reports each run's size and what it would have cost on a paid key. The plan is not billed that way, so the
figure is only used to compare one job with another.
"""
import json
import threading
from contextlib import contextmanager
from datetime import date, timedelta
from functools import wraps
from pathlib import Path

KEEP_DAYS = 30
SHOWN_DAYS = 7
OTHER = "Other jobs"

LOCK = threading.Lock()
_NOW = threading.local()


@contextmanager
def job(name):
    """Whatever asks Claude inside this block is counted under `name`."""
    before = getattr(_NOW, "name", "")
    _NOW.name = name
    try:
        yield
    finally:
        _NOW.name = before


def labelled(name):
    """The same, for a whole function."""
    def wrap(function):
        @wraps(function)
        def run(*args, **kwargs):
            with job(name):
                return function(*args, **kwargs)
        return run
    return wrap


def current():
    return getattr(_NOW, "name", "") or OTHER


def weight(event):
    """How heavy one finished run was, from its "result" event."""
    cost = event.get("total_cost_usd")
    if isinstance(cost, (int, float)) and cost > 0:
        return float(cost)
    used = event.get("usage") or {}
    return sum(used.get(k) or 0 for k in ("input_tokens", "output_tokens", "cache_creation_input_tokens")) / 1e6


def add(record, name, amount, today):
    """The record with one more run in it. Days older than a month are dropped."""
    oldest = (today - timedelta(days=KEEP_DAYS - 1)).isoformat()
    days = {day: jobs for day, jobs in (record.get("days") or {}).items() if day >= oldest}
    jobs = dict(days.get(today.isoformat(), {}))
    held = jobs.get(name, {"runs": 0, "weight": 0.0})
    jobs[name] = {"runs": held["runs"] + 1, "weight": round(held["weight"] + amount, 6)}
    days[today.isoformat()] = jobs
    return {"days": days}


def view(record, today):
    """Each job's share of the last week, heaviest first."""
    since = (today - timedelta(days=SHOWN_DAYS - 1)).isoformat()
    total = {}
    for day, jobs in (record.get("days") or {}).items():
        if day < since:
            continue
        for name, part in jobs.items():
            held = total.setdefault(name, [0, 0.0])
            held[0] += part.get("runs", 0)
            held[1] += part.get("weight", 0.0)
    whole = sum(w for _, w in total.values()) or 1
    rows = [{"job": name, "runs": runs, "percent": round(100 * w / whole)}
            for name, (runs, w) in sorted(total.items(), key=lambda item: item[1][1], reverse=True)]
    return {"rows": rows, "runs": sum(r["runs"] for r in rows), "days": SHOWN_DAYS}


def read(folder):
    try:
        record = json.loads(Path(folder, "spend.json").read_text(encoding="utf-8"))
        return record if isinstance(record, dict) else {}
    except (OSError, ValueError):
        return {}


def note(folder, event, today=None):
    """Count one finished run. A count that cannot be written must never spoil the answer it came with."""
    try:
        with LOCK:
            record = add(read(folder), current(), weight(event), today or date.today())
            Path(folder).mkdir(parents=True, exist_ok=True)
            Path(folder, "spend.json").write_text(json.dumps(record, indent=1), encoding="utf-8")
    except (OSError, TypeError, KeyError, AttributeError) as e:
        print("Could not count that Claude run:", e)
