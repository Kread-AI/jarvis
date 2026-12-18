/* Pitch desk page. Load as a deferred classic script after app.js. */
(() => {
  "use strict";

  const page = $("pitch");
  if (!page) return;
  const dayText = (iso) => new Date(iso + "T00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });
  let view = null, openDraft = "";

  let poll = 0;
  async function act(body, where) {
    try {
      const v = await api("/api/pitch", body);
      show(v);
      if (v.proposal) {  // a ready-to-send page: save it as a file
        const link = element("a", { href: URL.createObjectURL(new Blob([v.proposal.html], { type: "text/html" })), download: v.proposal.name });
        document.body.append(link); link.click(); link.remove();
        (where || $("pitchAddMsg")).textContent = `Saved ${v.proposal.name}. Open it, check it, and send it yourself.`;
      }
    } catch (e) { (where || $("pitchAddMsg")).textContent = e.message; }
  }

  function lead(l) {
    const stage = element("select", {}, ...view.stages.map((s) => element("option", { value: s.id, textContent: s.label })));
    stage.value = l.stage;
    stage.setAttribute("aria-label", `Stage for ${l.name}`);
    stage.addEventListener("change", () => act({ action: "move", id: l.id, stage: stage.value }));

    const msg = element("p", { className: "pitch-dim", role: "status" });
    const text = element("textarea", { rows: 6, maxLength: 1200, value: l.draft, placeholder: "No pitch yet. Press Write pitch.", className: "pitch-draft" });
    text.setAttribute("aria-label", `Pitch for ${l.name}`);
    text.addEventListener("change", () => act({ action: "draft", id: l.id, text: text.value }, msg));

    const write = element("button", { type: "button", className: "pitch-button", textContent: l.draft ? "Rewrite pitch" : "Write pitch" });
    write.addEventListener("click", async () => {
      write.disabled = true; msg.textContent = "Writing…";
      await act({ action: "write", id: l.id }, msg);
    });
    const buttons = [write];
    if (l.draft) {
      const copy = element("button", { type: "button", className: "pitch-button", textContent: "Copy" });
      copy.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(text.value); msg.textContent = "Copied. Paste it where you send messages."; } catch { text.select(); msg.textContent = "Press Ctrl+C to copy."; }
      });
      buttons.push(copy);
    }
    if (l.stage === "found" && l.draft) {
      const sent = element("button", { type: "button", className: "pitch-button primary", textContent: "I sent it" });
      sent.addEventListener("click", () => act({ action: "move", id: l.id, stage: "pitched" }, msg));
      buttons.push(sent);
    }
    if (l.stage === "pitched") {
      const follow = element("button", { type: "button", className: "pitch-button", textContent: "Write follow-up" });
      follow.addEventListener("click", async () => { follow.disabled = true; msg.textContent = "Writing…"; await act({ action: "write", id: l.id, follow: true }, msg); });
      const nudged = element("button", { type: "button", className: "pitch-button", textContent: "I sent a follow-up" });
      nudged.addEventListener("click", () => act({ action: "nudged", id: l.id }, msg));
      buttons.push(follow, nudged);
    }

    const dots = element("div", { className: "pitch-samples", role: "group" }, element("span", { textContent: "Sample clips" }));
    dots.setAttribute("aria-label", `Sample clips made for ${l.name}`);
    for (let n = 1; n <= view.samples; n++) {
      const dot = element("button", { type: "button", className: "pitch-dot" + (n <= l.samples ? " on" : ""), textContent: n });
      dot.setAttribute("aria-pressed", String(n <= l.samples));
      dot.setAttribute("aria-label", `${n} of ${view.samples} made`);
      dot.addEventListener("click", () => act({ action: "samples", id: l.id, count: n === l.samples ? n - 1 : n }, msg));
      dots.append(dot);
    }

    const sample = l.sample || {}, files = sample.files || [];
    const url = element("input", { type: "url", maxLength: 300, placeholder: "Paste one of their video links (YouTube, Twitch, Vimeo)", className: "pitch-url", value: sample.url || "" });
    url.setAttribute("aria-label", `A video link from ${l.name}`);
    const make = element("button", { type: "button", className: "pitch-button", textContent: sample.status === "working" ? "Working…" : "Make 3 samples" });
    make.disabled = sample.status === "working";
    make.addEventListener("click", () => { make.disabled = true; msg.textContent = "Starting…"; act({ action: "samples_make", id: l.id, url: url.value }, msg); });
    const sampleRow = [url, make];
    if (files.length) {
      const folder = element("button", { type: "button", className: "pitch-button", textContent: "Open the clips" });
      folder.addEventListener("click", () => act({ action: "samples_open", id: l.id }, msg));
      sampleRow.push(folder);
    }
    const sampleNote = sample.status === "working" ? `${sample.step || "Working"}… this takes a few minutes.`
      : sample.status === "failed" ? sample.error
        : sample.status === "done" ? (files.length ? `${files.length} sample clip${files.length === 1 ? "" : "s"} made. They are only for ${l.name} and are never posted.` : sample.error) : "";
    const proposal = element("button", { type: "button", className: "pitch-button", textContent: "Make a proposal page" });
    proposal.addEventListener("click", () => act({ action: "proposal", id: l.id }, msg));
    const remove = element("button", { type: "button", className: "pitch-link", textContent: "Remove" });
    remove.addEventListener("click", () => { if (confirm(`Remove ${l.name} from the list?`)) act({ action: "remove", id: l.id }, msg); });
    const link = l.link ? element("a", { href: l.link, target: "_blank", rel: "noopener noreferrer", textContent: "Open channel" }) : "";
    const last = l.log[0] ? `${dayText(l.log[0].date)}: ${l.log[0].text}` : `Added ${dayText(l.added)}.`;

    return element("article", { className: `glass pitch-lead stage-${l.stage}${l.due ? " due" : ""}` },
      element("header", {}, element("div", {}, element("h3", { textContent: l.name }),
        element("p", { className: "pitch-dim", textContent: [l.where, l.pitched && l.stage === "pitched" ? `pitched ${dayText(l.pitched)}` : ""].filter(Boolean).join(" · ") })), stage),
      l.due ? element("p", { className: "pitch-due", textContent: "Follow-up due today." }) : "",
      l.note ? element("p", { textContent: l.note }) : "",
      text, element("div", { className: "pitch-row" }, ...buttons), dots,
      element("div", { className: "pitch-row pitch-sample" }, ...sampleRow),
      sampleNote ? element("p", { className: sample.status === "failed" ? "pitch-due" : "pitch-dim", textContent: sampleNote }) : "",
      element("div", { className: "pitch-row" }, proposal), msg,
      element("footer", {}, element("span", { className: "pitch-dim", textContent: last }), link, remove));
  }

  function show(v) {
    view = v;
    $("pitchNext").textContent = v.next;
    $("pitchFunnel").replaceChildren(...v.stages.filter((s) => s.id !== "passed").map((s) =>
      element("li", { className: v.stats.counts[s.id] ? "has" : "" }, element("strong", { textContent: v.stats.counts[s.id] }), element("span", { textContent: s.label }))));
    $("pitchRate").textContent = v.stats.sent
      ? `${v.stats.sent} pitched, ${v.stats.answered} answered (${v.stats.reply_rate}%). Replies of 5 to 20% are normal for a cold message.`
      : "Nothing pitched yet.";
    if (!$("pitchOffer").contains(document.activeElement)) { $("pitchOfferText").value = v.offer; $("pitchPrice").value = v.price; $("pitchPlanA").value = v.plans[0]; $("pitchPlanB").value = v.plans[1]; }
    $("pitchQuotaBar").max = v.quota.goal; $("pitchQuotaBar").value = Math.min(v.quota.sent, v.quota.goal);
    $("pitchQuotaText").textContent = v.quota.text + (v.quota.ready ? ` ${v.quota.ready} written and ready to send.` : "");
    if (document.activeElement !== $("pitchGoal")) $("pitchGoal").value = v.quota.goal;
    clearTimeout(poll);
    if (v.leads.some((l) => l.sample && l.sample.status === "working")) poll = setTimeout(() => { if (!page.hidden) load(); }, 4000);
    $("pitchLeads").replaceChildren(...(v.leads.length ? v.leads.map(lead) : [element("p", { className: "pitch-dim", textContent: "No creators yet." })]));
  }

  $("pitchAdd").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("pitchAddMsg").textContent = "";
    const body = { action: "add", name: $("pitchName").value, where: $("pitchWhere").value, link: $("pitchLink").value, note: $("pitchNote").value };
    try { show(await api("/api/pitch", body)); e.target.reset(); $("pitchAddMsg").textContent = "Added."; } catch (err) { $("pitchAddMsg").textContent = err.message; }
  });
  $("pitchOffer").addEventListener("submit", async (e) => {
    e.preventDefault();
    await act({ action: "offer", offer: $("pitchOfferText").value, price: $("pitchPrice").value, plans: [$("pitchPlanA").value, $("pitchPlanB").value] }, $("pitchAddMsg"));
    $("pitchAddMsg").textContent = "Offer saved.";
  });
  $("pitchGoal").addEventListener("change", () => act({ action: "goal", goal: $("pitchGoal").value }, $("pitchAddMsg")));
  page.querySelector("[data-tab-link]").addEventListener("click", (e) => { e.preventDefault(); openPage("funds"); });

  const load = async () => { try { show(await api("/api/pitch")); } catch { $("pitchNext").textContent = "Couldn’t load the Pitch desk."; } };
  document.addEventListener("jarvis:page", (e) => { if (e.detail === "pitch") load(); });
  if (currentPage === "pitch") load();
})();
