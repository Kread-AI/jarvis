/* Quick helpers page: ready-made messages and small answers, no AI. Load as a deferred classic script after app.js. */
(() => {
  "use strict";

  const page = $("helpers");
  if (!page) return;
  let current = null;

  function pick(helper) {
    current = helper;
    $("helperTitle").textContent = helper.title;
    $("helperOut").value = "";
    $("helperMsg").textContent = "";
    const fields = helper.fields.map((f) => {
      const box = f.key === "tasks" ? element("textarea", { rows: 4, maxLength: 1500 }) : element("input", { type: "text", maxLength: 200, autocomplete: "off" });
      box.placeholder = f.hint; box.dataset.key = f.key;
      box.addEventListener("input", make);
      return element("label", {}, f.label, box);
    });
    $("helperFields").replaceChildren(...fields);
    $("helperForm").hidden = false;
    $("helperForm").scrollIntoView({ behavior: "smooth", block: "start" });
    fields[0].querySelector("input,textarea").focus();
    make();
  }

  let timer = 0;
  function make() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (!current) return;
      const values = {};
      for (const box of $("helperFields").querySelectorAll("[data-key]")) values[box.dataset.key] = box.value;
      try {
        const r = await api("/api/presets", { id: current.id, fields: values });
        $("helperOut").value = r.text; $("helperMsg").textContent = "";
        localStorage.setItem("jarvisHelperUsed", "1");
      } catch (e) { $("helperOut").value = ""; $("helperMsg").textContent = e.message; }
    }, 150);
  }

  $("helperCopy").addEventListener("click", async () => {
    const text = $("helperOut").value;
    if (!text) { $("helperMsg").textContent = "Fill in the blanks first."; return; }
    try { await navigator.clipboard.writeText(text); $("helperMsg").textContent = "Copied. Paste it where you want it, and read it before you send."; }
    catch { $("helperOut").select(); $("helperMsg").textContent = "Press Ctrl+C to copy."; }
  });

  async function load() {
    try {
      const r = await api("/api/presets");
      $("helperGroups").replaceChildren(...r.groups.map((g) => element("section", { className: "glass helper-panel" },
        element("h2", { textContent: g.group }),
        element("div", { className: "helper-list" }, ...g.helpers.map((h) => {
          const b = element("button", { type: "button", className: "helper-button", textContent: h.title });
          b.addEventListener("click", () => pick(h));
          return b;
        })))));
    } catch { $("helperGroups").textContent = "Couldn’t load the helpers."; }
  }
  document.addEventListener("jarvis:page", (e) => { if (e.detail === "helpers" && !$("helperGroups").children.length) load(); });
  if (currentPage === "helpers") load();
})();
