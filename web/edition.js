/* Runs before the page scripts (it is not deferred). Each edition of Jarvis shows only its own pages:
   personal: the whole personal assistant (no Services page).
   service:  Home (talk to Jarvis), Services and Set up. Nothing else exists on the page, so nothing else can be reached. */
(() => {
  "use strict";
  const edition = document.body.dataset.edition || "personal";
  const keep = edition === "service" ? new Set(["start", "talk", "services", "connect"]) : null;
  const hide = (id) => keep ? !keep.has(id) : id === "services";
  // The pages stay in the document (the scripts expect their elements) but are switched off: hidden, with no button and no way to open them.
  for (const section of document.querySelectorAll("main > section")) if (hide(section.id)) { section.hidden = true; section.dataset.off = ""; }
  for (const button of document.querySelectorAll("button[data-tab]")) if (hide(button.dataset.tab)) button.remove();
  if (keep) for (const group of document.querySelectorAll(".tabbar .more, .tabbar .more-sheet")) group.remove();
})();
