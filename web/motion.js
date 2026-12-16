/* Jarvis's navigation owns visibility, focus, and scrolling. Motion follows the page event. */
(() => {
  "use strict";

  const root = document.documentElement;
  const main = document.querySelector(".stage > main");
  if (!main) return;

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const tabbar = document.querySelector(".shell > .tabbar");
  const easing = "cubic-bezier(.25, .65, .25, 1)";
  const splitPanels = [
    ".inbox-group", ".inbox-other", "#needsCard", ".money-panel", ".social-drafts",
    ".mission-column", ".mission-team", ".usage-panel", ".quick-panel", ".money-wallet-detail", ".funds-mission"
  ].join(", ");
  const rows = [
    ".inbox-row", ".money-row", ".money-meter-row", "#needsList > .need:not(.is-done, .is-later)",
    ".mission-card", ".mission-agent-card", ".social-draft", ".post-queue-list > *"
  ].join(", ");
  const surfaces = [
    ".glass:not(.hud-vitals)", ".hud-readiness", ".holo-stage", ".money-wallet-detail",
    ".money-tabs", ".money-privacy", ".funds-mission", ".conn-summary", ".conn-group > h2",
    ".post-queue-head", ".mission-status", ".usage-service", ".shortcuts > button"
  ].join(", ");
  const parts = `${surfaces}, ${rows}`;

  const running = new Set();
  let page = main.querySelector(":scope > section:not([hidden])");
  // The page being left stays on screen, pinned where it was, while it slides out.
  let leaving = null;
  let departed = null;

  const markers = [...document.querySelectorAll(".shell > :is(.rail, .tabbar)")].map((nav) => {
    const rail = nav.classList.contains("rail");
    const marker = document.createElement("span");
    marker.className = "jarvis-nav-marker";
    marker.setAttribute("aria-hidden", "true");
    marker.hidden = true;
    nav.append(marker);
    return { nav, rail, marker, animation: null, item: null };
  });

  function canAnimate() {
    return !document.hidden && !reduced.matches && typeof Element.prototype.animate === "function";
  }

  function release() {
    if (!leaving) return;
    const { section } = leaving;
    leaving = null;
    section.classList.remove("jarvis-leaving");
    section.removeAttribute("aria-hidden");
    section.inert = false;
    section.style.cssText = "";
    // openPage already decided which page shows; only re-hide the one we kept up.
    if (section !== page) section.hidden = true;
  }

  function stop() {
    for (const animation of running) animation.cancel();
    running.clear();
    release();
  }

  // Called by openPage while the old page is still laid out.
  function capture(section) {
    stop();
    departed = null;
    if (!section || !canAnimate()) return;
    const rect = section.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const tabs = tabbar?.getBoundingClientRect();
    departed = {
      section,
      rect,
      bottom: tabs?.height ? tabs.top : window.innerHeight
    };
  }

  const order = [...document.querySelectorAll(".shell > .rail button[data-tab]")].map((button) => button.dataset.tab);

  function depart(direction) {
    const old = departed;
    departed = null;
    if (!old || old.section === page) return;
    const { section, rect } = old;
    leaving = old;
    section.hidden = false;
    section.inert = true;
    section.setAttribute("aria-hidden", "true");
    section.classList.add("jarvis-leaving");
    // Measured now, after any jump back to the top, so the old page never covers the top bar.
    const top = Math.max(0, main.getBoundingClientRect().top);
    Object.assign(section.style, {
      top: `${rect.top}px`,
      left: `${rect.left}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      clipPath: `inset(${Math.max(0, top - rect.top)}px 0 ${Math.max(0, rect.bottom - old.bottom)}px 0)`
    });
    const animation = play(section, [
      { opacity: 1, transform: "none" },
      { opacity: 0, transform: `translateX(${direction * -26}px)` }
    ], { duration: 350, fill: "both" });
    const done = () => { if (leaving === old) release(); };
    animation.finished.then(done, () => {});
  }

  function placeMarkers(slide = false) {
    for (const state of markers) {
      const { nav, rail, marker } = state;
      const item = nav.querySelector(rail ? "button[data-tab].on" :
        ":scope > button[data-tab].on, :scope > .more:has(.on) > summary");
      if (!canAnimate() || !item || !nav.getClientRects().length) {
        state.animation?.cancel();
        state.animation = null;
        state.item = null;
        marker.hidden = true;
        continue;
      }
      if (slide && item === state.item) continue;

      const itemRect = item.getBoundingClientRect();
      const navRect = nav.getBoundingClientRect();
      const center = rail ?
        itemRect.top + itemRect.height / 2 - navRect.top - nav.clientTop :
        itemRect.left + itemRect.width / 2 - navRect.left - nav.clientLeft;
      const to = rail ? `translateY(${center - 9}px)` : `translateX(${center - 9}px)`;
      const from = slide && !marker.hidden ? getComputedStyle(marker).transform : to;

      state.animation?.cancel();
      state.animation = null;
      marker.style.transform = to;
      marker.hidden = false;
      state.item = item;
      if (from !== to && from !== "none") {
        state.animation = marker.animate([{ transform: from }, { transform: to }], { duration: 280, easing });
      }
    }
  }

  function syncMotion() {
    root.toggleAttribute("data-jarvis-motion-visible", !document.hidden);
    if (document.hidden || reduced.matches) stop();
    placeMarkers();
  }

  function play(element, keyframes, { duration, delay = 0, fill = "backwards" }) {
    const animation = element.animate(keyframes, { duration, delay, easing, fill });
    running.add(animation);
    const forget = () => running.delete(animation);
    // A finished "both" animation has to stay cancellable until its page is released.
    animation.finished.then(fill === "both" ? () => {} : forget, forget);
    return animation;
  }

  function entranceTargets(section) {
    const visible = new Map();
    const panelsWithItems = new Set();
    // History navigation resets document scroll on its next frame.
    const scrollTop = window.scrollY;
    const tabs = tabbar?.getBoundingClientRect();
    const viewportBottom = tabs?.height ? tabs.top : window.innerHeight;

    function measure(element) {
      const rect = element.getBoundingClientRect();
      const top = rect.top + scrollTop;
      if (!rect.width || !rect.height || top >= viewportBottom || top + rect.height <= 0) return null;
      return { element, top, left: rect.left, row: element.matches(rows) };
    }

    for (const element of section.querySelectorAll(parts)) {
      if (element.closest("dialog, [hidden], [aria-hidden='true']") ||
          element.parentElement.closest("details:not([open])")) continue;
      const target = measure(element);
      if (!target) continue;
      visible.set(element, target);
      const panel = element.parentElement.closest(splitPanels);
      if (panel) panelsWithItems.add(panel);
    }

    // Keep glass steady where its contents are staggered. Single-piece panels enter together.
    for (const panel of panelsWithItems) {
      visible.delete(panel);
      const lead = panel.querySelector(":scope > :is(header, h2, summary, .panel-heading, .money-panel-head)");
      const target = lead && measure(lead);
      if (target) visible.set(lead, target);
    }

    return [...visible.values()].filter(({ element }) => {
      for (let parent = element.parentElement; parent !== section; parent = parent.parentElement) {
        if (visible.has(parent)) return false;
      }
      return true;
    }).sort((a, b) => a.top - b.top || a.left - b.left);
  }

  document.addEventListener("jarvis:page", ({ detail }) => {
    const next = typeof detail === "string" ? document.getElementById(detail) : null;
    if (!next || next.parentElement !== main || next.hidden || next === page) return;
    // Later pages in the rail arrive from the right, earlier ones from the left.
    const direction = order.indexOf(next.id) < order.indexOf(page?.id) ? -1 : 1;
    page = next;
    for (const animation of running) animation.cancel();
    running.clear();
    if (!canAnimate()) return;

    placeMarkers(true);
    const targets = entranceTargets(next);
    const slide = (element, distance, duration, delay = 0) => play(element, [
      { transform: `translateX(${direction * distance}px)` },
      { transform: "none" }
    ], { duration, delay });
    slide(next, 19, 680);
    const heading = next.querySelector(".page-heading") || next.querySelector("h1");
    if (heading) slide(heading, 9, 520);
    targets.forEach(({ element }, index) => slide(element, 9, 560, 48 + Math.min(index, 2) * 34));
    depart(direction);
  });

  document.addEventListener("jarvis:chat-line", ({ detail: line }) => {
    if (page?.id !== "talk" || !canAnimate() || !line?.matches?.("#log > :is(.user, .assistant)")) return;
    play(line, [
      { opacity: .9, transform: "translateY(3px)" },
      { opacity: 1, transform: "none" }
    ], { duration: 145 });
  });

  // One small diagram per page: [mount point, drawing, dots].
  const traces = [
    ["#talk .hud-readiness", "M4 29h24l9-11 15 24 13-36 12 37 8-14h23", [[28, 29], [65, 6], [85, 29]]],
    ["#inbox .inbox-group-head", "M5 40h26V29h24V19h25V10h26", [[31, 29], [55, 19], [80, 10]]],
    ["#needs > .page-heading", "M4 25h104M17 36l5 5 10-11m18 6 5 5 10-11m19 6 5 5 10-11", [[24, 25], [56, 25], [89, 25]]],
    ["#money > .page-heading", "M4 42 24 35 38 40 56 23 67 27 85 15 108 11M4 48h104", [[24, 35], [56, 23], [85, 15]]],
    ["#missions > .page-heading", "M5 43h20V31h31V22h30V9h21m-82 11v22m31-33v22M86 3v19", [[25, 31], [56, 22], [86, 9]]],
    ["#research > .page-heading", "M6 14h19l24 14h17l21-15h19M6 42h19l24-14m17 0 21 15h19", [[25, 14], [49, 28], [66, 28], [87, 43]]],
    ["#agents > .page-heading", "M15 28h19l6-13 8 27 8-37 8 37 8-27 6 13h19", [[15, 28], [56, 5], [97, 28]]],
    ["#funds > .page-heading", "M4 43h104M16 43V32m17 11V23m17 20V29m17 14V17m17 26V12m17 31V6", [[33, 23], [67, 17], [101, 6]]],
    ["#social > .page-heading", "M4 37c17 0 18-23 34-23s16 23 31 23 19-23 39-23", [[14, 34], [38, 14], [69, 37], [98, 16]]],
    ["#me > .page-heading", "M14 45c0-11 10-18 23-18h38c13 0 23 7 23 18M56 5a10 10 0 1 1 0 20a10 10 0 0 1 0-20", [[14, 45], [56, 5], [98, 45]]],
    ["#connect .conn-summary", "M7 10l27 18h44l27-18M7 46l27-18m44 0 27 18m-49-7v-22", [[7, 10], [34, 28], [56, 28], [78, 28], [105, 46]]],
    ["#quick-actions .quick-panel", "M7 28h31l15-17h52M38 28h67M38 28l15 17h52", [[38, 28], [76, 11], [76, 28], [76, 45]]],
    ["#ai-usage .usage-panel", "M15 46a41 41 0 0 1 82 0M23 46a33 33 0 0 1 66 0m-33 0 22-19", [[15, 46], [56, 5], [97, 46]]],
    ["#voice-settings > .page-heading", "M8 22v12m12-20v28m12-21v14m12-25v36m12-43v50m12-42v34m12-26v18m12-22v26m12-17v8", [[20, 14], [56, 3], [92, 15]]]
  ];
  for (const [mount, path, dots] of traces) {
    const home = document.querySelector(mount);
    if (!home) continue;
    const trace = document.createElement("span");
    trace.className = "jarvis-trace";
    trace.setAttribute("aria-hidden", "true");
    trace.innerHTML = `<svg viewBox="0 0 112 56"><path d="${path}"/>${dots.map(([x, y]) =>
      `<circle cx="${x}" cy="${y}" r="2.5"/>`).join("")}</svg>`;
    // The page's security policy refuses style attributes, so the stagger is set from script.
    trace.querySelectorAll("circle").forEach((dot, index) => { dot.style.animationDelay = `${index * -.62}s`; });
    // Headings and list heads keep it in line; panels get it as their first row.
    if (home.matches(".quick-panel, .usage-panel")) home.prepend(trace);
    else if (home.matches(".page-heading")) home.insertBefore(trace, home.children[1] || null);
    else home.append(trace);
  }

  window.jarvisMotion = { capture };

  reduced.addEventListener("change", syncMotion);
  document.addEventListener("visibilitychange", syncMotion);
  window.addEventListener("resize", () => placeMarkers());
  syncMotion();
})();
