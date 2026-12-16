// Jump anywhere: press Ctrl+K (or "/" when you are not typing) and type a page name.
// The rail only shows icons, so this is the fast way to find a page by name.
(() => {
  "use strict";

  const seen = new Map();
  for (const button of document.querySelectorAll("nav button[data-tab]")) {
    const id = button.dataset.tab;
    if (!seen.has(id)) seen.set(id, button.getAttribute("aria-label") || button.textContent.trim());
  }
  // Every page: the ones with their own rail button, plus those grouped under one (asked for again each time it opens).
  const loadPages = () => {
    const all = new Map([...seen].map(([id, label]) => [id, label]));
    for (const page of window.jarvisGroups?.all() || []) all.set(page.id, page.label);
    return [...all].map(([id, label]) => ({ id, label }));
  };
  let pages = loadPages();
  const dialog = element("dialog", { className: "palette", ariaLabel: "Jump to a page" });
  dialog.setAttribute("aria-label", "Jump to a page");
  const field = element("input", { type: "search", placeholder: "Jump to a page, or ask Jarvis", autocomplete: "off", spellcheck: false });
  field.setAttribute("aria-label", "Jump to a page");
  const list = element("ul", { className: "palette-list", role: "listbox" });
  const hint = element("p", { className: "palette-hint micro", textContent: "Enter to open · Esc to close" });
  dialog.append(field, list, hint);
  document.body.append(dialog);

  let shown = [], at = 0, found = [], lookup;
  const fuzzy = (label, query) => {
    const text = label.toLowerCase();
    if (text.startsWith(query)) return 0;
    if (text.includes(query)) return 1;
    let i = 0;
    for (const ch of text) if (ch === query[i]) i += 1;
    return i === query.length ? 2 : 9;
  };

  function draw() {
    const query = field.value.trim().toLowerCase();
    shown = pages.map((page) => ({ ...page, rank: query ? fuzzy(page.label, query) : 0 }))
      .filter((page) => page.rank < 9).sort((a, b) => a.rank - b.rank);
    shown.push(...found.map((hit) => ({ id: hit.page, label: `${hit.kind}: ${hit.label}` })));
    if (query) shown.push({ id: "", label: `Ask Jarvis: ${field.value.trim()}`, ask: field.value.trim() });
    at = Math.min(at, shown.length - 1);
    list.replaceChildren(...shown.map((page, index) => {
      const item = element("li", { className: index === at ? "on" : "", textContent: page.label, role: "option" });
      item.setAttribute("aria-selected", String(index === at));
      item.onmousedown = (event) => { event.preventDefault(); go(page); };
      return item;
    }));
  }

  function go(page) {
    dialog.close();
    if (!page) return;
    if (page.ask) {
      const box = $("commandInput");
      box.value = page.ask;
      box.focus();
    } else openPage(page.id);
  }

  function open() {
    pages = loadPages();
    field.value = "";
    found = [];
    at = 0;
    draw();
    if (!dialog.open) dialog.showModal();
    field.focus();
  }

  // Videos, notes and open needs, found as you type (after a short pause).
  function search() {
    clearTimeout(lookup);
    const text = field.value.trim();
    if (text.length < 2) { found = []; return; }
    lookup = setTimeout(async () => {
      try {
        const reply = await api(`/api/find?q=${encodeURIComponent(text)}`);
        if (field.value.trim() === text) { found = reply.results; draw(); }
      } catch (e) { /* the pages still work */ }
    }, 200);
  }
  field.addEventListener("input", () => { at = 0; found = []; draw(); search(); });
  field.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      at = (at + (event.key === "ArrowDown" ? 1 : -1) + shown.length) % Math.max(1, shown.length);
      draw();
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(shown[at]);
    }
  });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  document.addEventListener("keydown", (event) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      open();
    } else if (event.key === "/" && !typing && !event.ctrlKey && !event.altKey && !dialog.open) {
      event.preventDefault();
      open();
    }
  });
  window.openPalette = open;
})();
