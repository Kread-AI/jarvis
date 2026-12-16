/* The glass layout's own controls: top command bar, phone "More" sheet, Needs you badge, wake screen replay.
   Everything goes through the app's existing elements, so there is one way to send a message or open a tab. */
(() => {
  "use strict";

  const byId = (id) => document.getElementById(id);

  // A copy on any other port is a test copy with throwaway data. Say so where it cannot be missed.
  // The public demo says what it is instead: made-up data, no AI, nothing leaves this PC.
  const banner = (text, title) => {
    const warning = document.createElement("p");
    warning.className = "test-copy";
    warning.setAttribute("role", "alert");
    warning.textContent = text;
    document.body.append(warning);
    document.title = title;
  };
  fetch("/api/state", { headers: { "X-Jarvis": "1" } }).then((r) => r.json()).then((state) => {
    if (state.demo) banner("DEMO. Made-up data, no AI connected, nothing is sent anywhere.", "Demo · Jarvis");
    else if (location.port && location.port !== "8765") banner("TEST COPY. Nothing typed here is kept. Your real Jarvis is at 127.0.0.1:8765.", "TEST COPY · Jarvis");
  }).catch(() => {});

  // The command bar hands its text to the conversation box. If Jarvis is busy, the text waits there.
  byId("commandForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = byId("commandInput");
    const text = input.value.trim();
    if (!text) return;
    document.querySelector('nav [data-tab="talk"]').click();
    byId("text").value = text;
    byId("composer").requestSubmit();
    input.value = "";
    byId("conversationTitle").scrollIntoView({ block: "nearest" });
  });

  const more = document.querySelector(".tabbar .more");
  const summary = more.querySelector("summary");
  more.querySelector(".more-sheet").addEventListener("click", (event) => {
    if (event.target.closest("button, a")) more.open = false;
  });
  document.addEventListener("pointerdown", (event) => {
    if (more.open && !more.contains(event.target)) more.open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !more.open) return;
    more.open = false;
    summary.focus();
  });
  // "More" stays lit while one of its screens is open.
  const hidden = [...more.querySelectorAll("button[data-tab]")];
  const syncMore = () => {
    more.classList.toggle("has-current", hidden.some((tab) => tab.classList.contains("on")));
    for (const tab of document.querySelectorAll("nav button[data-tab]")) {
      if (tab.classList.contains("on")) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
  };
  document.addEventListener("jarvis:page", syncMore);
  syncMore();

  const count = byId("needsCount");
  const badges = [...document.querySelectorAll("[data-needs-badge]")];
  let waitingVideos = 0;
  let waitingActions = 0;
  const syncBadges = () => {
    const open = (parseInt(count.textContent, 10) || 0) + waitingVideos + waitingActions;
    for (const badge of badges) {
      badge.hidden = open === 0;
      badge.textContent = open;
      badge.closest("button").setAttribute("aria-label", open ? `Needs you, ${open} open` : "Needs you");
    }
  };
  document.addEventListener("jarvis:waiting-videos", ({ detail }) => {
    waitingVideos = detail;
    syncBadges();
  });
  document.addEventListener("jarvis:waiting-actions", ({ detail }) => {
    waitingActions = detail;
    syncBadges();
  });
  new MutationObserver(syncBadges).observe(count, { childList: true });
  syncBadges();

  // greeting() and say() are the app's own, from app.js.
  byId("replayWake").addEventListener("click", () => {
    window.jarvisIntro?.play({ greeting: greeting(), sound: true, force: true, onGreeting: (text) => say(text) });
  });
})();
