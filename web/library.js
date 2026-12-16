// Library: search what Jarvis knows, read any note, and add new notes. All plain records from the server;
// nothing on this page uses AI.
(() => {
  "use strict";

  let folder = "";
  let busy = 0;
  let openName = "";

  const when = (seconds) => {
    if (!seconds) return "";
    const days = Math.floor((Date.now() / 1000 - seconds) / 86400);
    if (days <= 0) return "today";
    if (days === 1) return "yesterday";
    return days < 30 ? `${days} days ago` : new Date(seconds * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  };

  const say = (text) => { $("libraryStatus").textContent = text || ""; };

  function stat(value, label) {
    return element("div", { className: "lib-stat glass" },
      element("b", { textContent: String(value) }), element("span", { className: "micro", textContent: label }));
  }

  function paintOverview(data) {
    $("libStats").replaceChildren(
      stat(data.total, "notes"), stat(data.skills.length, "skills"),
      stat(data.stats.facts, "remembered facts"), stat(data.rules, "rules"));
    $("libFolders").replaceChildren(
      element("button", { type: "button", className: folder ? "" : "on", textContent: "All", onclick: () => pick("") }),
      ...data.folders.map((f) => element("button", {
        type: "button", className: folder === f.name ? "on" : "", textContent: `${f.name} · ${f.count}`,
        onclick: () => pick(f.name),
      })));
    $("libSkills").replaceChildren(...(data.skills.length ? data.skills.map((s) => element("li", {},
      element("b", { textContent: s.name }), element("span", { textContent: s.about }))) :
      [element("li", {}, element("span", { textContent: "No skills found on this PC." }))]));
    $("libRecent").replaceChildren(...data.recent.map((n) => element("li", {},
      element("button", { type: "button", className: "link", textContent: n.title, onclick: () => openNote(n.name) }),
      element("span", { textContent: `${n.folder} · ${when(n.at)}` }))));
  }

  function row(item) {
    return element("article", { className: "lib-hit glass" },
      element("p", { className: "micro", textContent: `${item.folder}${item.at ? " · " + when(item.at) : ""}` }),
      element("h3", {}, element("button", { type: "button", className: "link", textContent: item.title, onclick: () => openNote(item.name) })),
      element("p", { className: "lib-about", textContent: item.about }));
  }

  async function search() {
    const query = $("libQuery").value.trim();
    const token = ++busy;
    try {
      const { results } = await api(`/api/library?q=${encodeURIComponent(query)}&folder=${encodeURIComponent(folder)}`);
      if (token !== busy) return;
      $("libResults").replaceChildren(...(results.length ? results.map(row) : [
        element("p", { className: "lib-empty", textContent: query ? "Nothing in the library matches that yet." : "This folder is empty." })]));
    } catch (error) { say(error.message); }
  }

  function pick(name) {
    folder = name;
    refresh().then(search);
  }

  async function openNote(name) {
    try {
      const note = await api(`/api/library?note=${encodeURIComponent(name)}`);
      openName = note.name;
      $("libNoteFolder").textContent = `${note.folder} · ${when(note.at)}`;
      $("libNoteTitle").textContent = note.title;
      $("libNoteText").textContent = note.text + (note.cut ? "\n\n… (shortened)" : "");
      $("libNote").hidden = false;
      $("libNote").scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      $("libNoteTitle").focus({ preventScroll: true });
    } catch (error) { say(error.message); }
  }

  async function refresh() {
    try { paintOverview(await api("/api/library")); say(""); } catch (error) { say(error.message); }
  }

  // ---------------------------------------------------------------- make a skill
  let wait = false;

  async function draft(source, extra = {}) {
    if (wait) return;
    wait = true;
    say("Drafting the skill… this can take half a minute.");
    try {
      const { draft: made } = await api("/api/library", { action: "skill_draft", source, ...extra });
      $("libSkillName").value = made.name;
      $("libSkillAbout").value = made.description;
      $("libSkillBody").value = made.body;
      $("libSkillFlags").replaceChildren(...made.flags.map((text) => element("li", { className: "warn" },
        element("b", { textContent: "Check" }), document.createTextNode(" " + text))));
      $("libSkillDraft").hidden = false;
      $("libSkillName").focus();
      say("Here is the draft. Read it, change what you like, then save.");
    } catch (error) { say(error.message); } finally { wait = false; }
  }

  async function saveSkill(install) {
    const risky = $("libSkillFlags").children.length > 0;
    if (install && !confirm(risky ? "This draft has links or commands in it. Have you read every line, and do you want it installed for Claude Code?"
      : "Install this skill for Claude Code too?")) return;
    try {
      const data = await api("/api/library", {
        action: "skill_save", name: $("libSkillName").value, description: $("libSkillAbout").value,
        body: $("libSkillBody").value, install, sure: install && risky });
      paintOverview(data);
      $("libSkillDraft").hidden = true;
      $("libSkillText").value = "";
      say(`Saved as ${data.saved}` + (data.installed ? " and installed for Claude Code." : "."));
      search();
    } catch (error) { say(error.message); }
  }

  $("libSkillFromText").addEventListener("click", () => draft("paste", { text: $("libSkillText").value }));
  $("libSkillFromChat").addEventListener("click", () => draft("chat"));
  $("libNoteSkill").addEventListener("click", () => draft("note", { note: openName }));
  $("libSkillDraft").addEventListener("submit", (event) => { event.preventDefault(); saveSkill(false); });
  $("libSkillInstall").addEventListener("click", () => saveSkill(true));

  $("libSearch").addEventListener("submit", (event) => { event.preventDefault(); search(); });
  $("libNoteClose").addEventListener("click", () => { $("libNote").hidden = true; $("libQuery").focus(); });
  $("libAdd").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.submitter ?? event.target.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      const data = await api("/api/library", {
        action: "add", title: $("libTitle").value, text: $("libText").value, source: $("libSource").value });
      $("libTitle").value = $("libText").value = $("libSource").value = "";
      paintOverview(data);
      say(`Added “${data.saved.replace(/^.*\//, "").replace(/\.md$/, "")}”. Jarvis will use it when it fits.`);
      search();
    } catch (error) { say(error.message); } finally { button.disabled = false; }
  });

  const show = () => refresh().then(search);
  document.addEventListener("jarvis:page", (event) => { if (event.detail === "library") show(); });
  if (currentPage === "library") show();  // the page can already be open when this script loads
})();
