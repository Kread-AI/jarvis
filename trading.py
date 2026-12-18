"""Trading check: test a trading bot's claim on paper before anyone risks money.

A friend says his AI day-trading bot is about 85% accurate. A win rate is not a profit: a bot can win 85% of its trades and still
lose money if the few losses are bigger than the many wins, or if fees eat the gains. This page keeps a claim, a red-flag
checklist, and a paper-trade log, then works out what matters: profit after fees, profit factor, and the win rate needed just
to break even.

Hard rules, kept on purpose: this never connects to a broker or exchange, never places a trade, and never moves money. It is a
notebook and a calculator, not financial advice. Pure functions; jarvis.py loads and saves data/trading.json. Money is whole cents.
"""
from datetime import date

MIN_TRADES = 30      # below this, a win rate is mostly luck
GOOD_TRADES = 100    # about where a result starts to mean something

FLAGS = [
    ("guaranteed", "They promise or imply guaranteed or very high returns (about 85% accurate, never loses)"),
    ("secret", "The strategy is a secret, or they will not show the trades one by one"),
    ("screenshots", "The only proof is screenshots or videos, not broker statements you can check"),
    ("deposit", "They want you to deposit money, or to let them trade your account"),
    ("pay", "You have to pay for the bot, a course, a signal group or a membership"),
    ("pressure", "There is pressure: hurry, limited spots, or a bonus for referring friends"),
    ("backtest", "The result comes from a backtest only, not from live trades with real money"),
    ("nolosses", "They never show a losing week, or the bad trades are left out"),
]
FLAG_IDS = [f for f, _ in FLAGS]

# Sourced context shown on the page. Plain facts with where they came from.
FACTS = [
    ("Most day traders lose money.",
     "A study of US day traders in the Financial Analysts Journal (2003) found 64.2% lost money after commissions and about 20% "
     "were more than marginally profitable. A study of 360,000 Taiwanese day traders is often quoted as 84.3% losing "
     "(secondary report, not checked against the paper). Another study found the average day trader about breaks even."),
    ("A win rate is not a profit.",
     "Break-even win rate = 1 / (1 + average win / average loss). If wins are the same size as losses you need above 50%. A bot "
     "that wins 85% but loses 6 times as much on each loss is at break-even before fees."),
    ("Backtests flatter. Live trades tell the truth.",
     "Try enough settings on old data and one will look great by luck. One write-up reports a 78% backtest win rate falling to "
     "about 45% live. Win rates above 90% over hundreds of trades are a warning sign, not a feature."),
    ("The US regulators warn about exactly this claim.",
     "The CFTC advisory 'AI Won't Turn Trading Bots into Money Machines' (January 2024) says claims of high or guaranteed returns "
     "from bots and AI are red flags of fraud, and that AI cannot predict sudden market changes. The SEC, NASAA and FINRA "
     "issued a similar alert on AI and investment fraud."),
]
SOURCES = [
    ("CFTC: AI Won't Turn Trading Bots into Money Machines", "https://www.cftc.gov/LearnandProtect/AdvisoriesAndArticles/AITradingBots.html"),
    ("Investor.gov: Artificial Intelligence Fraud", "https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-alerts/Artificial-Intelligence-Fraud"),
    ("Financial Analysts Journal 2003: The Profitability of Day Traders", "https://rpc.cfainstitute.org/research/financial-analysts-journal/2003/the-profitability-of-day-traders"),
]


def empty():
    return {"claim": {"who": "", "pct": 0, "note": ""}, "flags": [], "trades": [], "seq": 0}


def _clip(text, n):
    return " ".join(str(text or "").split())[:n]


def _cents(value):
    """Dollars typed by a person ('12.50', '-3') to whole cents. Raises ValueError on rubbish."""
    try:
        cents = round(float(str(value).replace("$", "").replace(",", "").strip()) * 100)
    except (TypeError, ValueError):
        raise ValueError("Type the amount in dollars, like 12.50 or -3.")
    if abs(cents) > 100_000_000:
        raise ValueError("That amount is too large.")
    return cents


def settings(raw):
    raw = raw if isinstance(raw, dict) else {}
    out = empty()
    claim = raw.get("claim") if isinstance(raw.get("claim"), dict) else {}
    try:
        pct = max(0, min(100, int(float(claim.get("pct") or 0))))
    except (TypeError, ValueError):
        pct = 0
    out["claim"] = {"who": _clip(claim.get("who"), 60), "pct": pct, "note": _clip(claim.get("note"), 300)}
    out["flags"] = sorted(f for f in (raw.get("flags") if isinstance(raw.get("flags"), list) else []) if f in FLAG_IDS)
    for t in raw.get("trades") if isinstance(raw.get("trades"), list) else []:
        if not isinstance(t, dict):
            continue
        try:
            out["trades"].append({"id": str(t["id"]), "date": date.fromisoformat(str(t["date"])).isoformat(),
                                  "symbol": _clip(t.get("symbol"), 12).upper(), "pnl": int(t["pnl"]), "fees": max(0, int(t.get("fees", 0)))})
        except (KeyError, TypeError, ValueError):
            continue
    try:
        out["seq"] = max(int(raw.get("seq") or 0), len(out["trades"]))
    except (TypeError, ValueError):
        out["seq"] = len(out["trades"])
    return out


def set_claim(state, who, pct, note):
    state = settings(state)
    try:
        pct = int(float(pct or 0))
    except (TypeError, ValueError):
        raise ValueError("Type the claimed accuracy as a number, like 85.")
    if not 0 <= pct <= 100:
        raise ValueError("Accuracy is a percentage from 0 to 100.")
    return {**state, "claim": {"who": _clip(who, 60), "pct": pct, "note": _clip(note, 300)}}


def tick_flag(state, flag, on):
    if flag not in FLAG_IDS:
        raise ValueError("That red flag is not on the list.")
    state = settings(state)
    flags = set(state["flags"])
    flags.add(flag) if on else flags.discard(flag)
    return {**state, "flags": sorted(flags)}


def add_trade(state, when, symbol, pnl, fees, today):
    """One paper trade: profit or loss before fees (negative for a loss), and the fees it would have cost."""
    state = settings(state)
    try:
        day = date.fromisoformat(str(when or today.isoformat()))
    except ValueError:
        raise ValueError("Use a date like 2026-12-18.")
    if day > today:
        raise ValueError("A trade cannot be in the future.")
    symbol = _clip(symbol, 12).upper()
    if not symbol:
        raise ValueError("Type what was traded, like AAPL or BTC.")
    state["seq"] += 1
    trade = {"id": str(state["seq"]), "date": day.isoformat(), "symbol": symbol, "pnl": _cents(pnl),
             "fees": abs(_cents(fees or 0))}
    return {**state, "trades": state["trades"] + [trade]}


def remove_trade(state, tid):
    state = settings(state)
    return {**state, "trades": [t for t in state["trades"] if t["id"] != str(tid)]}


def stats(trades):
    """What the paper trades really say. Win = made money after fees."""
    nets = [t["pnl"] - t["fees"] for t in trades]
    wins = [n for n in nets if n > 0]
    losses = [-n for n in nets if n <= 0]
    n = len(nets)
    gross_win, gross_loss = sum(wins), sum(losses)
    avg_win = gross_win / len(wins) if wins else 0
    avg_loss = gross_loss / len(losses) if losses else 0
    breakeven = None
    if avg_win and avg_loss:
        breakeven = round(100 * avg_loss / (avg_loss + avg_win))   # wins needed to break even: 1 / (1 + win/loss)
    return {"count": n, "wins": len(wins), "win_rate": round(100 * len(wins) / n) if n else None,
            "gross": sum(t["pnl"] for t in trades), "fees": sum(t["fees"] for t in trades), "net": sum(nets),
            "avg_win": round(avg_win), "avg_loss": round(avg_loss), "breakeven_rate": breakeven,
            "profit_factor": round(gross_win / gross_loss, 2) if gross_loss else None}


def verdict(state, s):
    """A plain sentence about what the log shows so far. Never says to invest."""
    claim = state["claim"]["pct"]
    if s["count"] < MIN_TRADES:
        left = MIN_TRADES - s["count"]
        return ("bad" if len(state["flags"]) >= 3 else "wait",
                f"Too early to say. Log {left} more paper trade{'s' if left != 1 else ''} before the win rate means anything.")
    if s["net"] <= 0:
        rate = f" Even with {s['win_rate']}% wins," if s["win_rate"] and s["win_rate"] >= 50 else ""
        return "bad", f"Losing money after fees so far.{rate} the log is below zero. Do not put real money behind this."
    gap = ""
    if claim and s["win_rate"] is not None and claim - s["win_rate"] >= 10:
        gap = f" The claim was {claim}% but the log shows {s['win_rate']}%."
    more = "" if s["count"] >= GOOD_TRADES else f" Keep logging: about {GOOD_TRADES} trades is where it starts to mean something."
    return "ok", f"Ahead after fees so far.{gap}{more} This is a notebook result, not a promise and not advice."


def view(state, today=None):
    state = settings(state)
    s = stats(state["trades"])
    tone, text = verdict(state, s)
    flagged = len(state["flags"])
    risk = "high" if flagged >= 3 else "medium" if flagged else "none ticked"
    return {"claim": state["claim"], "flags": [{"id": f, "text": t, "on": f in state["flags"]} for f, t in FLAGS],
            "flag_count": flagged, "flag_risk": risk,
            "trades": [{**t, "net": t["pnl"] - t["fees"]} for t in reversed(state["trades"])],
            "stats": s, "verdict": {"tone": tone, "text": text}, "facts": [{"title": a, "text": b} for a, b in FACTS],
            "sources": [{"name": n, "url": u} for n, u in SOURCES], "min_trades": MIN_TRADES, "good_trades": GOOD_TRADES}
