/* Friday Gazette, Cover studio, Skill packs, and the town's belt and replay. Load as a deferred classic script after app.js. */
(() => {
  "use strict";

  const dollars = (cents) => "$" + (cents / 100).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const dayText = (iso) => new Date(iso + "T00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const download = (name, text, type) => {
    const link = element("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    document.body.append(link); link.click(); link.remove();
  };
  const onPage = (id, fn) => {
    document.addEventListener("jarvis:page", (e) => { if (e.detail === id) fn(); });
    if (currentPage === id) fn();
  };

  // ------------------------------------------------------------ Friday Gazette
  if ($("gazette")) {
    const issue = (g, open) => element("details", { className: "glass more-panel", open },
      element("summary", {}, element("strong", { textContent: g.title })),
      element("p", { className: "more-move" }, element("strong", { textContent: "Do this next: " }), g.one_move),
      ...g.sections.flatMap((s) => [element("h3", { textContent: s.title }), element("ul", {}, ...s.lines.map((t) => element("li", { textContent: t })))]));
    const show = (v) => {
      $("gazetteBody").replaceChildren(...(v.issues.length ? v.issues.map((g, i) => issue(g, i === 0))
        : [element("p", { className: "pitch-dim", textContent: `No issue yet. ${v.next}` })]));
    };
    const load = async () => { try { show(await api("/api/gazette")); } catch { $("gazetteMsg").textContent = "Couldn’t load the Gazette."; } };
    $("gazetteMake").addEventListener("click", async () => {
      try { show(await api("/api/gazette", { action: "make" })); $("gazetteMsg").textContent = "Written. It is also saved in your vault under Gazette."; } catch (e) { $("gazetteMsg").textContent = e.message; }
    });
    onPage("gazette", load);
  }

  // ------------------------------------------------------------ Cover studio
  if ($("covers")) {
    const urls = [];
    async function picture(name) {
      const res = await fetch("/api/covers?file=" + encodeURIComponent(name), { headers: { "X-Jarvis": "1" } });
      if (!res.ok) throw new Error("missing");
      const url = URL.createObjectURL(await res.blob());
      urls.push(url);
      return url;
    }
    function show(v) {
      $("coversBudget").textContent = `${v.used} of ${v.cap} credits used this month. ${v.left} left. GPT Image 2.5 costs about ${v.costs["gpt-image-2-5-flare"]} credits a picture; 2.6 costs ${v.costs["gpt-image-2-6-flare"]}.`;
      $("coversMeter").firstElementChild.style.width = `${v.cap ? Math.min(100, Math.round(100 * v.used / v.cap)) : 100}%`;
      $("coversMeter").setAttribute("aria-label", `${v.used} of ${v.cap} credits used`);
      if (document.activeElement !== $("coversCap")) $("coversCap").value = v.cap;
      urls.splice(0).forEach(URL.revokeObjectURL);
      $("coversShelf").replaceChildren(...(v.files.length ? v.files.map((name) => {
        const img = element("img", { alt: name, loading: "lazy" });
        picture(name).then((u) => { img.src = u; }).catch(() => { img.alt = "Could not load " + name; });
        return img;
      }) : [element("p", { className: "pitch-dim", textContent: "No covers saved yet." })]));
    }
    const act = async (body) => { try { const v = await api("/api/covers", body); show(v); return v; } catch (e) { $("coversMsg").textContent = e.message; } };
    $("coversSpend").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (await act({ action: "spend", credits: Number($("coversCredits").value), note: $("coversNote").value })) { e.target.reset(); $("coversMsg").textContent = "Logged."; }
    });
    $("coversCapForm").addEventListener("submit", async (e) => { e.preventDefault(); if (await act({ action: "cap", cap: Number($("coversCap").value) })) $("coversMsg").textContent = "Cap saved."; });
    $("coversOpen").addEventListener("click", () => act({ action: "open" }));
    $("coversForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = await act({ action: "prompts", title: $("coversTitle").value });
      if (!v) return;
      $("coversMsg").textContent = "";
      $("coversPrompts").replaceChildren(...v.prompts.map((p) => {
        const copy = element("button", { type: "button", className: "pitch-button", textContent: "Copy" });
        copy.addEventListener("click", async () => { try { await navigator.clipboard.writeText(p.prompt); copy.textContent = "Copied"; } catch { copy.textContent = "Select and copy"; } });
        return element("article", { className: "more-card" }, element("h3", { textContent: p.style }), element("p", { textContent: p.prompt }), copy);
      }));
    });
    onPage("covers", async () => { try { show(await api("/api/covers")); } catch { $("coversMsg").textContent = "Couldn’t load the cover studio."; } });
  }

  // ------------------------------------------------------------ Skill packs (on the Library page)
  const library = $("library");
  if (library) {
    const msg = element("p", { className: "pitch-dim", role: "status" });
    const make = element("div", { className: "more-stack" });
    const use = element("div", { className: "more-stack" });
    const panel = element("section", { className: "glass more-panel", id: "packsPanel" },
      element("h2", { textContent: "Skill packs" }),
      element("p", { className: "pitch-dim", textContent: "Bundle some of your skills into one file to share or sell, or add a pack someone gave you. Anything that looks private is refused, and a pack's skills are checked like ones you write." }),
      make, use, msg);
    (library.querySelector("[data-library-content]") || library).append(panel);

    async function drawMake() {
      let skills = [];
      try { skills = (await api("/api/library", { action: "pack_list" })).skills; } catch { /* shown below */ }
      const boxes = skills.map((s) => {
        const box = element("input", { type: "checkbox", value: s.name });
        return { box, row: element("label", { className: "more-check" }, box, element("span", {}, element("strong", { textContent: s.name }), " ", s.description)) };
      });
      const title = element("input", { type: "text", maxLength: 80, placeholder: "Pack title, e.g. Roblox story starter" });
      title.setAttribute("aria-label", "Pack title");
      const note = element("input", { type: "text", maxLength: 400, placeholder: "One line about what it is for" });
      note.setAttribute("aria-label", "Pack note");
      const go = element("button", { type: "button", className: "pitch-button", textContent: "Download the pack" });
      go.addEventListener("click", async () => {
        try {
          const r = await api("/api/library", { action: "pack_build", names: boxes.filter((b) => b.box.checked).map((b) => b.box.value), title: title.value, note: note.value });
          download(r.file, r.text, "application/json");
          msg.textContent = `Saved ${r.file}. Read it before you share it.`;
        } catch (e) { msg.textContent = e.message; }
      });
      make.replaceChildren(element("h3", { textContent: "Make a pack" }),
        ...(boxes.length ? boxes.map((b) => b.row) : [element("p", { className: "pitch-dim", textContent: "You have no skills yet. Make one above first." })]),
        title, note, go);
    }

    function drawUse() {
      const pick = element("input", { type: "file", accept: ".json,application/json" });
      pick.setAttribute("aria-label", "Choose a skill pack file");
      const out = element("div", { className: "more-stack" });
      pick.addEventListener("change", async () => {
        const file = pick.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          const { pack } = await api("/api/library", { action: "pack_read", text });
          const rows = pack.skills.map((s) => {
            const box = element("input", { type: "checkbox", value: s.name, checked: !s.flags.length });
            return { box, row: element("label", { className: "more-check" }, box, element("span", {}, element("strong", { textContent: s.name }), " " + s.description,
              s.flags.length ? element("em", { className: "pitch-due", textContent: " Read this one first: " + s.flags[0] }) : "")) };
          });
          const add = element("button", { type: "button", className: "pitch-button", textContent: "Add the ticked skills" });
          add.addEventListener("click", async () => {
            const r = await api("/api/library", { action: "pack_install", text, names: rows.filter((x) => x.box.checked).map((x) => x.box.value) });
            msg.textContent = `Added ${r.added.length}.${r.skipped.length ? " Skipped: " + r.skipped.join("; ") : ""}`;
            drawMake();
          });
          out.replaceChildren(element("p", {}, element("strong", { textContent: pack.title }), pack.note ? " · " + pack.note : ""), ...rows.map((x) => x.row), add);
        } catch (e) { msg.textContent = e.message; }
      });
      use.replaceChildren(element("h3", { textContent: "Use a pack" }), pick, out);
    }
    drawUse();
    onPage("library", drawMake);
  }

  // ------------------------------------------------------------ Road: what your time earns
  if ($("roadTimeForm")) {
    async function load() {
      try {
        const v = await api("/api/road");
        if (!$("roadTimeIdea").children.length) $("roadTimeIdea").replaceChildren(...v.ideas.map((i) => element("option", { value: i.id, textContent: i.name })));
        const t = v.time, hours = Math.round(t.minutes / 6) / 10;
        $("roadTimeSays").textContent = t.per_hour_cents === null
          ? "Log the time you spend on each idea. After an hour is logged, this shows what the last 30 days earned for each hour."
          : `${hours} hours logged in the last ${t.days} days and ${dollars(t.cents)} earned: about ${dollars(t.per_hour_cents)} an hour.`;
      } catch { $("roadTimeSays").textContent = "Couldn’t load the time log."; }
    }
    $("roadTimeForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try { await api("/api/road", { action: "time", idea: $("roadTimeIdea").value, minutes: Number($("roadTimeMinutes").value) }); e.target.reset(); $("roadTimeMsg").textContent = "Logged."; load(); } catch (err) { $("roadTimeMsg").textContent = err.message; }
    });
    onPage("road", load);
  }

  // ------------------------------------------------------------ Town: the belt and the replay
  const agents = $("agents");
  if (agents && agents.querySelector("article")) {
    const NS = "http://www.w3.org/2000/svg";
    const belt = element("ol", { className: "more-belt", "aria-label": "Where work is waiting" });
    const stage = document.createElementNS(NS, "svg");
    stage.setAttribute("viewBox", "0 0 260 200");
    stage.setAttribute("role", "img");
    stage.setAttribute("aria-label", "The town ring for the replay");
    stage.classList.add("more-ring");
    const caption = element("p", { className: "more-caption", role: "status" });
    const scrub = element("input", { type: "range", min: 0, max: 0, value: 0, disabled: true });
    scrub.setAttribute("aria-label", "Scrub through the day");
    const play = element("button", { type: "button", className: "pitch-button", textContent: "Replay today" });
    const panel = element("section", { className: "glass more-panel more-town" },
      element("h2", { textContent: "Where work is waiting" }), belt,
      element("h2", { textContent: "A day in the town" }),
      element("div", { className: "more-replay" }, stage, element("div", {}, caption, scrub, play)));
    agents.querySelector("article").after(panel);

    let town = null, scenes = [], at = 0, timer = 0;
    const nodes = new Map();
    function drawRing() {
      stage.replaceChildren();
      nodes.clear();
      const homes = town ? town.homes : [];
      const put = (id, x, y, name) => {
        const g = document.createElementNS(NS, "g");
        const c = document.createElementNS(NS, "circle");
        c.setAttribute("cx", x); c.setAttribute("cy", y); c.setAttribute("r", id === "library" ? 13 : 9);
        const t = document.createElementNS(NS, "text");
        t.setAttribute("x", x); t.setAttribute("y", y + (id === "library" ? 26 : 21)); t.setAttribute("text-anchor", "middle");
        t.textContent = name;
        g.append(c, t);
        stage.append(g);
        nodes.set(id, g);
      };
      put("library", 130, 100, "Library");
      homes.forEach((h, i) => {
        const a = -Math.PI / 2 + i * 2 * Math.PI / homes.length;
        put(h.id, 130 + Math.cos(a) * 84, 100 + Math.sin(a) * 70, h.name.split(" ")[0]);
      });
    }
    function scene(n) {
      at = n;
      scrub.value = n;
      nodes.forEach((g) => g.classList.remove("on"));
      const s = scenes[n];
      if (!s) { caption.textContent = "Nothing happened in the town yet today."; return; }
      (nodes.get(s.home) || nodes.get("library"))?.classList.add("on");
      caption.textContent = `${s.time} · ${s.text}`;
    }
    function stop() { clearInterval(timer); timer = 0; play.textContent = "Replay today"; }
    play.addEventListener("click", async () => {
      if (timer) return stop();
      try { scenes = (await api("/api/replay")).scenes; } catch { caption.textContent = "Couldn’t load today’s log."; return; }
      drawRing();
      scrub.max = Math.max(0, scenes.length - 1);
      scrub.disabled = !scenes.length;
      scene(0);
      if (scenes.length < 2) return;
      play.textContent = "Pause";
      const every = Math.max(450, Math.min(1500, 20000 / scenes.length));
      timer = setInterval(() => { if (at + 1 >= scenes.length) return stop(); scene(at + 1); }, every);
    });
    scrub.addEventListener("input", () => { stop(); scene(Number(scrub.value)); });

    document.addEventListener("jarvis:town", (e) => {
      town = e.detail;
      if (!nodes.size) drawRing();
      belt.replaceChildren(...(town.belt || []).map((b, i) => element("li", { className: b.count && b.you ? "waits" : b.count ? "has" : "" },
        element("strong", { textContent: b.count }), element("span", { textContent: b.label }),
        b.count && b.you ? element("small", { textContent: b.you }) : "")));
    });
  }
})();
