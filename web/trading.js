/* Trading check page. Load as a deferred classic script after app.js. */
(() => {
  "use strict";

  const page = $("trading");
  if (!page) return;
  const money = (cents) => (cents < 0 ? "-" : "") + "$" + (Math.abs(cents) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dayText = (iso) => new Date(iso + "T00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });

  async function act(body) {
    try { show(await api("/api/trading", body)); $("trMsg").textContent = ""; } catch (e) { $("trMsg").textContent = e.message; }
  }

  function stat(label, value) {
    return element("div", {}, element("dt", { textContent: label }), element("dd", { textContent: value }));
  }

  function show(v) {
    const s = v.stats;
    const verdict = $("trVerdict");
    verdict.textContent = v.verdict.text;
    verdict.dataset.tone = v.verdict.tone;
    const pct = (n) => (n == null ? "n/a" : n + "%");
    const claimed = v.claim.pct ? v.claim.pct + "%" : "not set";
    $("trStats").replaceChildren(
      stat("Claimed win rate", claimed), stat("Win rate in your log", pct(s.win_rate)),
      stat("Trades logged", String(s.count)), stat("Profit after fees", money(s.net)),
      stat("Fees paid", money(s.fees)), stat("Win rate needed to break even", pct(s.breakeven_rate)),
      stat("Average win", s.avg_win ? money(s.avg_win) : "n/a"), stat("Average loss", s.avg_loss ? money(-s.avg_loss) : "n/a"),
      stat("Profit factor", s.profit_factor == null ? "n/a" : String(s.profit_factor)));

    if (document.activeElement?.closest("#trClaim") == null) {
      $("trWho").value = v.claim.who; $("trPct").value = v.claim.pct || ""; $("trNote").value = v.claim.note;
    }
    $("trFlagCount").textContent = `(${v.flag_count} of ${v.flags.length} ticked, risk: ${v.flag_risk})`;
    $("trFlags").replaceChildren(...v.flags.map((f) => {
      const box = element("input", { type: "checkbox", checked: f.on });
      box.addEventListener("change", () => act({ action: "flag", flag: f.id, on: box.checked }));
      return element("li", {}, element("label", {}, box, " ", f.text));
    }));
    $("trTrades").replaceChildren(...(v.trades.length ? v.trades.map((t) => {
      const del = element("button", { type: "button", className: "tr-link", textContent: "Remove" });
      del.setAttribute("aria-label", `Remove the ${t.symbol} trade from ${dayText(t.date)}`);
      del.addEventListener("click", () => act({ action: "remove", id: t.id }));
      return element("li", { className: t.net > 0 ? "win" : "loss" },
        element("span", { textContent: `${dayText(t.date)} · ${t.symbol} · ${money(t.pnl)} less ${money(t.fees)} fees = ` }),
        element("strong", { textContent: money(t.net) }), " ", del);
    }) : [element("li", { className: "tr-dim", textContent: "No paper trades yet." })]));
    $("trFacts").replaceChildren(...v.facts.map((f) => element("p", {}, element("strong", { textContent: f.title + " " }), f.text)));
    $("trSources").replaceChildren(...v.sources.map((x) => element("li", {}, element("a", { href: x.url, target: "_blank", rel: "noopener noreferrer", textContent: x.name }))));
  }

  $("trClaim").addEventListener("submit", (e) => { e.preventDefault(); act({ action: "claim", who: $("trWho").value, pct: $("trPct").value, note: $("trNote").value }); });
  $("trAdd").addEventListener("submit", async (e) => {
    e.preventDefault();
    await act({ action: "trade", date: $("trDate").value, symbol: $("trSymbol").value, pnl: $("trPnl").value, fees: $("trFees").value });
    if (!$("trMsg").textContent) { $("trSymbol").value = ""; $("trPnl").value = ""; $("trFees").value = ""; $("trSymbol").focus(); }
  });
  const load = async () => { try { show(await api("/api/trading")); } catch { $("trMsg").textContent = "Couldn’t load the Trading check."; } };
  document.addEventListener("jarvis:page", (e) => { if (e.detail === "trading") load(); });
  if (currentPage === "trading") load();
})();
