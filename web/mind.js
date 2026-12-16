/* The Brain and Roadmap pages. Load as a deferred classic script after app.js. */
(() => {
  "use strict";

  const brainPage = $("brain"), roadmapPage = $("roadmap");
  if (!brainPage || !roadmapPage) return;
  const fill = (id, items, make) => $(id).replaceChildren(...items.map(make));
  const line = (text) => element("li", { textContent: text });
  const dayText = (iso) => new Date(iso + "T00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

  // ------------------------------------------------------------ the brain
  function showBrain(v) {
    fill("brainLevels", v.levels, (l) => {
      const choice = element("label", { className: "mind-level" + (v.level === l.id ? " on" : "") });
      const radio = element("input", { type: "radio", name: "brainLevel", value: l.id, checked: v.level === l.id });
      radio.addEventListener("change", () => brainAct({ action: "level", level: l.id }));
      choice.append(radio, element("strong", { textContent: l.label }), element("span", { textContent: l.blurb }));
      return choice;
    });
    const latest = v.thoughts[0];
    $("brainThought").textContent = latest ? latest.journal : "Nothing yet. Jarvis writes its first thought the next time it checks in, or press Think now.";
    $("brainWhen").textContent = latest ? `Written ${dayText(latest.date)}.` : "";
    fill("brainNotice", v.noticing.length ? v.noticing : ["All quiet. Nothing needs your attention."], line);
    const k = v.knows;
    fill("brainKnows", [["facts", "things I know about you"], ["lessons", "lessons the town follows"], ["beliefs", "checked findings"],
      ["skills", "skills made"], ["journal_days", "days of journal"]], ([key, label]) =>
      element("li", {}, element("strong", { textContent: String(k[key]) }), element("span", { textContent: label })));
    $("brainAsk").textContent = v.asking.length ? v.asking[0]
      : v.next ? `Next I would like to ask: “${v.next}” It goes to Needs you when there is room. ${v.left} questions are waiting in all.`
        : "I have asked everything on my list.";
    fill("brainPast", v.thoughts.slice(1), (t) => element("li", {}, element("strong", { textContent: dayText(t.date) + " " }), t.journal));
  }
  async function brainAct(body) {
    $("brainError").textContent = body.action === "think" ? "Thinking…" : "";
    try { showBrain(await api("/api/brain", body)); if (body.action === "think") $("brainError").textContent = ""; }
    catch (e) { $("brainError").textContent = e.message; }
  }
  $("brainThink").addEventListener("click", () => brainAct({ action: "think" }));

  // ------------------------------------------------------------ the roadmap
  const STATUS = { todo: "To do", doing: "Doing", done: "Done", parked: "Parked" };
  function track(t) {
    const note = element("input", { type: "text", maxLength: 300, placeholder: "How is it going? (a few words)", value: t.note, className: "mind-note" });
    note.setAttribute("aria-label", `Check-in note for ${t.name}`);
    const check = element("button", { type: "button", className: "mind-button", textContent: "Check in" });
    check.addEventListener("click", async () => {
      try { showRoadmap(await api("/api/roadmap", { action: "checkin", track: t.id, note: note.value })); } catch (e) { check.textContent = e.message; }
    });
    const bar = element("div", { className: "mind-bar" }, element("div", { className: "mind-fill" }));
    bar.firstChild.style.width = `${t.percent}%`;
    return element("article", { className: "glass mind-track" },
      element("header", {}, element("h2", { textContent: t.name }), element("span", { className: "mind-pct", textContent: `${t.percent}%` })),
      element("p", { className: "mind-dim", textContent: t.goal }), bar,
      element("ul", { className: "mind-steps" }, ...t.steps.map((s) => {
        const pick = element("select", {}, ...Object.entries(STATUS).map(([k, label]) => element("option", { value: k, textContent: label })));
        pick.value = s.status;
        pick.setAttribute("aria-label", `Status: ${s.text}`);
        pick.addEventListener("change", async () => {
          try { showRoadmap(await api("/api/roadmap", { action: "step", id: s.id, status: pick.value })); } catch (e) { pick.value = s.status; }
        });
        return element("li", { className: "step-" + s.status }, pick, element("span", { textContent: s.text }));
      })),
      element("div", { className: "mind-check" }, note, check),
      element("p", { className: "mind-dim", textContent: t.checked ? `Last check-in ${dayText(t.checked)}.${t.due ? " Due again." : ""}` : "No check-in yet." }));
  }
  // The map: a ring per track and a rail of step nodes, so the whole plan reads at a glance.
  const MARK = { done: "✓", doing: "●", todo: "", parked: "–" };
  function ring(p, label) {
    const r = element("div", { className: "map-ring", role: "img" }, element("span", { textContent: `${p}%` }));
    r.setAttribute("aria-label", `${label}: ${p} percent done`);
    r.style.setProperty("--p", `${p}%`);
    return r;
  }
  function lane(t) {
    let marked = false;
    const nodes = t.steps.map((s) => {
      const isNext = !marked && (s.status === "doing" || s.status === "todo") && t.next === s.text;
      if (isNext) marked = true;
      const node = element("li", { className: `map-node n-${s.status}${isNext ? " next" : ""}` },
        element("a", { href: "#", className: "map-dot", textContent: MARK[s.status] }),
        element("span", { className: "map-label", textContent: s.label }));
      const dot = node.firstChild;
      dot.setAttribute("aria-label", `${s.text}. ${STATUS[s.status]}${isNext ? ", next up" : ""}`);
      dot.addEventListener("click", (e) => { e.preventDefault(); const card = document.getElementById("card-" + t.id); if (card) { card.scrollIntoView({ block: "center" }); card.classList.add("flash"); setTimeout(() => card.classList.remove("flash"), 1400); } });
      return node;
    });
    return element("div", { className: "map-lane" },
      ring(t.percent, t.name),
      element("div", { className: "map-body" },
        element("h3", { textContent: t.name }),
        element("ol", { className: "map-rail" }, ...nodes),
        element("p", { className: "mind-dim", textContent: t.next ? `Next: ${t.next}` : "Everything here is done." })));
  }
  function showMap(v) {
    const total = element("div", { className: "map-total" }, ring(v.overall, "Whole roadmap"),
      element("div", {}, element("strong", { textContent: "Whole roadmap" }),
        element("p", { className: "mind-dim", textContent: v.due.length ? `Check-in due: ${v.due.join(", ")}` : "All check-ins are up to date." })),
      element("ul", { className: "map-key", "aria-label": "Key" }, ...[["done", "Done"], ["doing", "Doing"], ["todo", "To do"], ["parked", "Parked"]].map(([k, l]) =>
        element("li", {}, element("i", { className: `key-${k}` }), l))));
    $("roadmapMap").replaceChildren(total, ...v.tracks.map(lane));
  }
  function showRoadmap(v) {
    showMap(v);
    const cards = v.tracks.map(track);
    cards.forEach((c, i) => { c.id = "card-" + v.tracks[i].id; });
    $("roadmapTracks").replaceChildren(...cards);
  }

  const loadBrain = async () => { try { showBrain(await api("/api/brain")); } catch { $("brainThought").textContent = "Couldn’t load the brain."; } };
  const loadRoadmap = async () => { try { showRoadmap(await api("/api/roadmap")); } catch { $("roadmapTracks").textContent = "Couldn’t load the roadmap."; } };
  document.addEventListener("jarvis:page", (e) => { if (e.detail === "brain") loadBrain(); if (e.detail === "roadmap") loadRoadmap(); });
  if (currentPage === "brain") loadBrain();
  if (currentPage === "roadmap") loadRoadmap();
})();
