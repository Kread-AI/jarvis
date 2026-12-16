"""A one-page proposal for a creator: what they get, the plans, and the free samples. Plain HTML you can send or print.

Prices are never filled in for you: a plan with no price says "price to be agreed". Nothing here promises views,
followers or money.
"""
import html
from datetime import date


def _plan(text):
    text = " ".join(str(text or "").split())
    return text[:140]


def render(lead, offer, plans, today):
    e = lambda t: html.escape(str(t), quote=True)  # noqa: E731
    cards = ""
    for letter, raw in zip("AB", plans):
        line = _plan(raw)
        body = e(line) if line else "Tell me what you need and I will suggest a plan."
        cards += f'<div class="plan"><h3>Plan {letter}</h3><p>{body}</p></div>'
    samples = int(lead.get("samples") or 0)
    sample_line = (f"{samples} sample clip{'s' if samples != 1 else ''} made from your own videos, free."
                   if samples else "3 free sample clips from your own videos, so you can judge the work first.")
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Clips for {e(lead['name'])}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{{font:16px/1.55 system-ui,Segoe UI,sans-serif;color:#1c2330;max-width:680px;margin:32px auto;padding:0 18px}}
h1{{font-size:1.7rem;margin:0 0 4px}} h2{{font-size:1.1rem;margin:26px 0 6px}} p{{margin:6px 0}}
.muted{{color:#5b6677;font-size:.9rem}} .plans{{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}}
.plan{{border:1px solid #d5dbe6;border-radius:12px;padding:12px 16px}} .plan h3{{margin:0 0 4px;font-size:1rem}}
.free{{background:#eef6ff;border-radius:12px;padding:12px 16px}}
</style></head><body>
<h1>Short clips for {e(lead['name'])}</h1>
<p class="muted">Prepared {e(today.strftime('%B %d, %Y').replace(' 0', ' '))}</p>
<h2>What I do</h2><p>{e(offer)}</p>
<h2>Start free</h2><div class="free"><p>{e(sample_line)} No obligation, and the clips are yours to keep.</p></div>
<h2>If you like them</h2><div class="plans">{cards}</div>
<h2>How it works</h2>
<p>You send me a link to a long video. I pick the moments worth sharing and cut them into vertical clips with a title on screen. You approve every clip before it goes anywhere.</p>
<p class="muted">I cannot promise views or followers. What I can promise is clean, on-time clips that you approve.</p>
</body></html>"""
