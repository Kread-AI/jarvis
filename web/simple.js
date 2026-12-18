/* Simple view: a Start page with six big buttons, and a rail that shows only what a new person needs.
   The advanced pages are still there ("All features"). In the open edition this is the default; in the owner's own copy it is off.
   Load as a deferred classic script after app.js and groups.js. */
(() => {
  "use strict";
  const start = $("start");
  if (!start) return;
  const KEY = "jarvisView";
  let edition = "private";

  const service = document.body.dataset.edition === "service";
  const PERSONAL_CARDS = [
    { id: "ask", title: "Ask Jarvis", icon: "i-send", text: "Type or talk. Get help writing, planning or deciding.", go: () => { openPage("talk"); $("commandInput")?.focus(); } },
    { id: "todo", title: "My to-dos", icon: "i-check", text: "Things that need a yes, a no or a look from you.", page: "needs" },
    { id: "money", title: "My money", icon: "i-coin", text: "See what came in and went out, and work toward a goal.", page: "money" },
    { id: "mail", title: "My email", icon: "i-mail", text: "Read the day's mail in a few lines and draft replies.", page: "inbox" },
    { id: "videos", title: "Make short videos", icon: "i-clips", text: "Turn a long video into short clips for TikTok, Shorts and Reels.", page: "clips" },
    { id: "helpers", title: "Quick helpers", icon: "i-bolt", text: "Ready-made emails, captions and plans. No AI needed.", page: "helpers" },
  ];

  const SERVICE_CARDS = [
    { id: "ask", title: "Talk to Jarvis", icon: "i-send", text: "Type or talk. Ask for help with a customer, a message or a price.", go: () => { openPage("talk"); $("commandInput")?.focus(); } },
    { id: "services", title: "My services", icon: "i-bolt", text: "What you can sell, how to deliver it, and the terms to send.", page: "services" },
  ];
  const CARDS = service ? SERVICE_CARDS : PERSONAL_CARDS;

  const open = (card) => (card.go ? card.go() : openPage(card.page));

  function status(card, s) {
    const waiting = s.needs?.needs?.length || 0;
    if (card.id === "todo") return waiting ? `${waiting} waiting for you` : "Nothing waiting";
    if (card.id === "helpers") return "Works without an AI";
    if (card.id === "services") return "Two services ready to sell";
    if (card.id === "mail") return s.emails.length ? `${s.emails.length} account${s.emails.length > 1 ? "s" : ""} connected` : "Connect your email first";
    return "";
  }

  function render(s) {
    $("startCards").replaceChildren(...CARDS.map((card) => {
      const note = status(card, s);
      const button = element("button", { type: "button", className: "glass start-card" },
        element("span", { className: "start-icon", "aria-hidden": "true" }),
        element("strong", { textContent: card.title }),
        element("span", { className: "start-text", textContent: card.text }),
        note ? element("span", { className: "start-note", textContent: note }) : "");
      button.querySelector(".start-icon").innerHTML = `<svg class="icon" aria-hidden="true"><use href="#${card.icon}"></use></svg>`;
      button.addEventListener("click", () => open(card));
      return button;
    }));
    const steps = [
      ...(service ? [
      { text: "Connect an AI so Jarvis can talk", done: s.providers.some((p) => p.connected), page: "connect", label: "Connect" },
      { text: "Look over your services and pick your prices", done: localStorage.getItem("jarvisServicesSeen") === "1", page: "services", label: "Open" },
      { text: "Ask Jarvis for help with your first customer", done: (s.history || []).length > 0, go: CARDS[0].go, label: "Ask now" },
    ] : [
    { text: "Try a quick helper (no AI needed)", done: localStorage.getItem("jarvisHelperUsed") === "1", page: "helpers", label: "Try one" },
      { text: "Tell Jarvis a little about you", done: (s.profile || "").trim().length > 40, page: "me", label: "Tell Jarvis" },
      { text: "Connect an AI for free-form answers (optional)", done: s.providers.some((p) => p.connected), page: "connect", label: "Connect" },
    ])];
    $("startSteps").replaceChildren(...steps.map((step) => {
      const act = element("button", { type: "button", className: "start-step-go", textContent: step.done ? "Done" : step.label, disabled: step.done });
      act.addEventListener("click", () => (step.go ? step.go() : openPage(step.page)));
      return element("li", { className: step.done ? "done" : "" }, element("span", { textContent: step.text }), act);
    }));
  }

  async function load() {
    try { const s = await api("/api/state"); edition = s.edition; render(s); } catch { $("startCards").textContent = "Couldn’t load. Try again in a moment."; }
  }

  // Extra buttons for the simple rail, made from the Home button so they look the same.
  const rail = document.querySelector('nav[aria-label="Main navigation"]');
  const bar = document.querySelector(".tabbar");
  const homes = [rail, bar].map((c) => c?.querySelector('button[data-tab="talk"]'));
  function extra(after, tab, label, icon) {
    if (!homes[0] || !after) return;
    const button = homes[0].cloneNode(true);
    button.dataset.tab = tab;
    button.setAttribute("aria-controls", tab);
    button.setAttribute("aria-label", label);
    button.title = label;
    button.classList.remove("on");
    button.classList.add("simple-only");
    button.querySelector("span").textContent = label;
    button.querySelector("use")?.setAttribute("href", `#${icon}`);
    button.addEventListener("click", () => openPage(tab));
    after.after(button);
    return button;
  }
  if (service) {   // Home, Ask Jarvis, Services, Set up: that is the whole app
    for (const home of homes) {
      const ask = extra(home, "talk", "Ask Jarvis", "i-send");
      extra(extra(ask, "services", "Services", "i-bolt"), "connect", "Set up", "i-plug");
    }
    for (const old of document.querySelectorAll('button[data-tab="connect"]:not(.simple-only)')) old.remove();   // "Set up" replaces it
  } else {
    extra(homes[0], "talk", "Ask Jarvis", "i-send");
    extra(homes[1], "talk", "Ask Jarvis", "i-send");
    extra(rail?.querySelector('button[data-tab="money"]'), "connect", "Set up", "i-plug");
    extra(bar?.querySelector(".more-sheet button"), "connect", "Set up", "i-plug");
  }
  // The page's own highlighting does not know about the extra buttons, so keep them in step.
  const mark = (page) => {
    for (const b of document.querySelectorAll("button.simple-only")) {
      const on = b.dataset.tab === page;
      b.classList.toggle("on", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    }
  };
  document.addEventListener("jarvis:page", (e) => mark(e.detail));
  mark(currentPage);
  function apply(simple) {
    document.body.classList.toggle("simple", simple);
    for (const home of homes) if (home) { home.dataset.tab = simple ? "start" : "talk"; home.setAttribute("aria-controls", home.dataset.tab); }
    $("viewMode").querySelector("span").textContent = simple ? "All features" : "Simple view";
    for (const button of document.querySelectorAll("nav button[data-tab]")) button.classList.toggle("on", button.dataset.tab === currentPage);
  }
  const choose = (simple) => { localStorage.setItem(KEY, simple ? "simple" : "full"); apply(simple); if (simple) openPage("start"); else if (currentPage === "start") openPage("talk"); };
  $("viewMode").addEventListener("click", () => choose(!document.body.classList.contains("simple")));
  $("startAll").addEventListener("click", () => choose(false));

  document.addEventListener("jarvis:page", (e) => { if (e.detail === "services") localStorage.setItem("jarvisServicesSeen", "1"); if (e.detail === "start") load(); });
  (async () => {
    let s;
    try { s = await api("/api/state"); } catch { return; }
    edition = s.edition;
    const saved = localStorage.getItem(KEY);
    const simple = service || (saved ? saved === "simple" : edition !== "private");
    apply(simple);
    if (simple && (currentPage === "talk" && (!location.hash || location.hash === "#talk"))) openPage("start", { navigate: false, focus: false });
    if (currentPage === "start") render(s);
  })();
})();
