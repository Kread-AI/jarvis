// The Crew page: what the Prospector, Kit writer, Sentry and Concierge did. Load as a deferred classic script after app.js.
(() => {
  "use strict";
  const page = $("crew");
  if (!page) return;

  let timer = 0;
  const say = (t) => { $("crewMsg").textContent = t; };
  const button = (label, onclick, disabled = false) => {
    const b = element("button", { type: "button", className: "pitch-button", textContent: label });
    b.disabled = disabled;
    b.addEventListener("click", onclick);
    return b;
  };
  const dim = (text) => element("p", { className: "pitch-dim", textContent: text });
  const dayText = (iso) => iso ? new Date(iso + "T00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";

  async function act(body, done) {
    try { show(await api("/api/crew", body)); if (done) say(done); } catch (e) { say(e.message); }
  }

  function showDesk(d) {
    const rows = [];
    if (d.quiet) rows.push(dim("Nothing happened since you last looked, and nothing is waiting."));
    if (d.lines.length) rows.push(element("ul", { className: "crew-lines" }, ...d.lines.map((t) => element("li", { textContent: t }))));
    if (d.waiting.length) rows.push(element("p", {}, element("strong", { textContent: "Waiting for you: " }), d.waiting.join(", ") + "."));
    rows.push(element("div", { className: "crew-row" }, button("Mark as read", () => act({ action: "seen" }, "Marked as read."))));
    $("crewDesk").replaceChildren(...rows);
  }

  function showProspects(p) {
    const head = element("div", { className: "crew-row" },
      button(p.working ? "Looking…" : "Look now", () => { say("The Prospector is out looking. This takes a minute or two."); act({ action: "prospect_run" }); }, p.working),
      element("span", { className: "pitch-dim", textContent: p.last_run ? `Last looked ${dayText(p.last_run)}. Next searches: ${p.next.join(" and ")}.` : `Has not looked yet. First searches: ${p.next.join(" and ")}.` }));
    const finds = p.found.map((f) => element("article", { className: "crew-find" },
      element("strong", { textContent: f.name }),
      element("p", { className: "pitch-dim", textContent: f.why }),
      element("p", { textContent: f.title }),
      element("div", { className: "crew-row" },
        button("Add to Pitch desk", () => act({ action: "prospect_add", id: f.id }, `${f.name} is on the Pitch desk.`)),
        button("Not a fit", () => act({ action: "prospect_dismiss", id: f.id })),
        element("a", { href: f.link, target: "_blank", rel: "noopener noreferrer", textContent: "Open channel" }))));
    $("crewProspects").replaceChildren(head, p.error ? element("p", { className: "crew-bad", textContent: "The last search did not work: " + p.error }) : "",
      ...(finds.length ? finds : [dim("No finds waiting. Numbers come from public pages and can be out of date, so open the channel before you pitch.")]),
      Object.keys(p.passed).length ? dim("Last round it passed on: " + Object.entries(p.passed).map(([why, n]) => `${n} ${why}`).join(", ") + ".") : "");
    clearTimeout(timer);
    if (p.working) timer = setTimeout(() => { if (!page.hidden) load(); }, 4000);
  }

  function showKit(k) {
    const reader = element("div", { className: "crew-text", hidden: true, tabIndex: 0, "aria-label": "Chapter text" });
    const chapters = k.chapters.map((c) => element("div", { className: "crew-chapter" },
      element("span", { className: "crew-grow", textContent: `${c.index}. ${c.title}` }),
      c.done ? element("span", { className: c.read ? "pitch-dim" : "crew-ok", textContent: c.read ? "Read" : "New" }) : element("span", { className: "pitch-dim", textContent: "Not written" }),
      c.done ? button("Read", async () => {
        try { const v = await api("/api/crew", { action: "kit_read", slug: c.slug }); reader.textContent = v.text; reader.hidden = false; reader.focus(); show(v); }
        catch (e) { say(e.message); }
      }) : ""));
    $("crewKit").replaceChildren(
      element("p", {}, `${k.written} of ${k.total} chapters drafted. One new chapter a day. They are drafts saved in your vault under Kit; read and edit them before you use them.`),
      element("div", { className: "crew-row" }, button(k.working ? "Writing…" : k.next ? `Write next: ${k.next}` : "Kit complete", () => { say("The Story press is writing. This takes a minute."); act({ action: "kit_write" }); }, k.working || !k.next)),
      k.error ? element("p", { className: "crew-bad", textContent: k.error }) : "", ...chapters, reader);
    if (k.working) { clearTimeout(timer); timer = setTimeout(() => { if (!page.hidden) load(); }, 4000); }
  }

  function showSentry(s) {
    $("crewSentry").replaceChildren(
      element("p", { className: s.ok ? "crew-ok" : "crew-bad", textContent: s.checked ? s.summary : "Has not checked yet." }),
      ...s.rows.map((r) => element("p", {}, element("strong", { textContent: r.label + ": " }),
        element("span", { className: r.ok ? "crew-ok" : "crew-bad", textContent: r.detail }), r.ok ? "" : " " + r.fix)),
      element("div", { className: "crew-row" }, button("Check now", () => act({ action: "sentry_check" }, "Checked."))));
  }

  function showAgents(list) {
    $("crewAgents").replaceChildren(...list.map((c) => element("article", { className: "crew-agent" },
      element("h3", { textContent: c.agent }), element("p", { textContent: c.does }),
      element("span", { className: "crew-skill", textContent: c.has_skill ? `Skill in your Library: ${c.skill}` : `Skill ${c.skill} is added on the next hourly round.` }))));
  }

  function show(v) { showDesk(v.desk); showProspects(v.prospects); showKit(v.kit); showSentry(v.sentry); showAgents(v.crew); }
  async function load() { try { show(await api("/api/crew")); } catch { say("Couldn’t load the Crew page."); } }

  document.addEventListener("jarvis:page", (e) => { if (e.detail === "crew") load(); });
  if (currentPage === "crew") load();
})();
