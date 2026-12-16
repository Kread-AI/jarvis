// Review videos one at a time, and open pages by asking. Nothing here sends a video anywhere: checking one off for
// posting stays on the Needs you page.
(() => {
  "use strict";

  const SWIPE = 60;  // pixels sideways before a drag counts as "next"
  let drafts = [], at = 0, armed = "", startX = null;

  const words = (tag, text, className = "") => element(tag, { textContent: text, className });
  const tap = (text, onclick, className = "") => element("button", { type: "button", textContent: text, onclick, className });

  const head = words("strong", "", "review-count");
  const stage = element("div", { className: "review-stage" });
  const status = words("p", "", "review-status");
  status.setAttribute("role", "status");
  const dialog = element("dialog", { className: "review-deck" },
    element("div", { className: "review-top" }, head, tap("Close", () => dialog.close(), "review-close")), stage, status);
  dialog.setAttribute("aria-label", "Review videos");
  document.body.append(dialog);

  const waiting = (data) => data.drafts.filter((draft) => draft.waiting);

  function label(count) {
    const button = $("reviewStart");
    button.textContent = `Review ${count} video${count === 1 ? "" : "s"} one at a time`;
    button.hidden = !count;
  }

  async function count() {
    try { label(waiting(await api("/api/social")).length); } catch { /* the next visit will catch up */ }
  }

  function move(step) {
    if (!drafts.length) return;
    at = (at + step + drafts.length) % drafts.length;
    paint();
  }

  // A second tap is asked for, because neither of these can be taken back.
  function sure(button, key, text, act) {
    if (armed === key) return act();
    armed = key;
    button.textContent = text;
    status.textContent = "Tap again to confirm.";
  }

  async function settle(action, draft, said) {
    try {
      const data = await api("/api/social", { action, id: draft.id });
      drafts = drafts.filter((one) => one.id !== draft.id);
      label(waiting(data).length);
      at = drafts.length ? at % drafts.length : 0;
      paint(said);
      document.dispatchEvent(new CustomEvent("jarvis:page", { detail: currentPage }));
    } catch (error) { status.textContent = error.message; }
  }

  // What the inspector found in the title and caption. It only shows; posting is still the owner's call.
  function inspected(draft) {
    const flags = draft.inspector || [];
    if (!flags.length) return words("p", "Inspector: nothing to flag.", "inspector ok");
    return element("ul", { className: "inspector", ariaLabel: "Inspector" },
      ...flags.map((flag) => element("li", { className: flag.level },
        words("b", { stop: "Private", warn: "Check", note: "Note" }[flag.level]), document.createTextNode(" " + flag.text))));
  }

  function paint(said = "") {
    armed = "";
    status.textContent = said;
    if (!drafts.length) {
      head.textContent = "All done";
      stage.replaceChildren(words("p", "Nothing is waiting for you, sir.", "review-done"));
      return;
    }
    const draft = drafts[at];
    head.textContent = `${at + 1} of ${drafts.length}`;
    const video = draft.video
      ? element("video", { src: draft.video, controls: true, playsInline: true, loop: true, preload: "auto" })
      : words("p", "The video file is missing.", "review-done");
    if (draft.video) video.setAttribute("aria-label", draft.title);

    const copy = tap("Copy caption", async () => {
      try {
        await navigator.clipboard.writeText(draft.caption);
        status.textContent = "Caption copied.";
      } catch { status.textContent = "Copy it from the text above."; }
    });
    const show = tap("Show file", async () => {
      try {
        await api("/api/social", { action: "show_draft", id: draft.id });
        status.textContent = "Showing the file on your PC.";
      } catch (error) { status.textContent = error.message; }
    });
    // Post night: the caption is on the clipboard, TikTok's upload page opens, and the file is shown to pick.
    const night = tap("Post night: TikTok", async () => {
      try { await navigator.clipboard.writeText(draft.caption || draft.title); } catch { /* it is shown above */ }
      window.open("https://www.tiktok.com/upload", "_blank", "noopener");
      api("/api/social", { action: "show_draft", id: draft.id }).catch(() => { /* a phone has no file to show */ });
      status.textContent = "Caption copied. Pick the file in TikTok, paste, post, then tap I posted it.";
    });
    const posted = tap("I posted it", () => sure(posted, "posted", "Tap again: posted",
      () => settle("posted_draft", draft, "Marked as posted. Streak counted.")), "primary");
    const remove = tap("Remove", () => sure(remove, "remove", "Tap again to remove",
      () => settle("remove_draft", draft, "Removed from the list. The file is still on your PC.")));

    stage.replaceChildren(video,
      element("div", { className: "review-info" },
        words("h2", draft.title),
        words("small", [draft.category, (draft.platforms || []).join(" and ")].filter(Boolean).join(" · ")),
        words("p", draft.caption || "No caption.", "review-caption"),
        inspected(draft),
        element("div", { className: "review-actions" }, night, ...(draft.caption ? [copy] : []), show, posted, remove,
          tap("Check off and post…", () => {
            dialog.close();
            location.hash = `#needs/draft/${encodeURIComponent(draft.id)}`;
          })),
        element("div", { className: "review-moves" }, tap("‹ Back", () => move(-1)), tap("Next ›", () => move(1)))));
    video.play?.().catch(() => { /* the browser wants a tap first; the controls are there */ });
  }

  async function open() {
    stopVoice();
    try {
      drafts = waiting(await api("/api/social"));
    } catch (error) { return notice(error.message); }
    at = 0;
    paint();
    if (!dialog.open) dialog.showModal();
  }

  dialog.addEventListener("close", () => stage.replaceChildren());  // stops the video
  dialog.addEventListener("keydown", (event) => {
    if (event.target.tagName === "VIDEO") return;  // arrows seek there
    if (event.key === "ArrowRight") move(1);
    if (event.key === "ArrowLeft") move(-1);
  });
  stage.addEventListener("pointerdown", (event) => {
    startX = event.target.closest("video, button") ? null : event.clientX;
  });
  stage.addEventListener("pointerup", (event) => {
    if (startX !== null && Math.abs(event.clientX - startX) > SWIPE) move(event.clientX < startX ? 1 : -1);
    startX = null;
  });

  $("reviewStart").addEventListener("click", open);
  document.addEventListener("jarvis:page", (event) => { if (["needs", "talk"].includes(event.detail)) count(); });
  count();

  // ---------------------------------------------------------------- opening things by asking
  const PAGES = [
    ["talk", "home", /^home$/], ["inbox", "your inbox", /^inbox|mail$/], ["needs", "Needs you", /^(?:needs(?: you)?|to ?do(?: list)?)$/],
    ["money", "My Money", /^(?:my )?money|wallet$/], ["missions", "Missions", /^missions$/], ["clips", "Clips", /^clips$/],
    ["board", "the Board", /^board$/], ["research", "Research", /^research$/], ["social", "Social accounts", /^social(?: accounts)?$/],
    ["ai-usage", "AI usage", /^(?:ai )?usage$/], ["connect", "Connections", /^connections$/],
    ["voice-settings", "Voice settings", /^voice(?: settings)?$/], ["me", "About me", /^about me$/],
  ];

  function command(message) {
    const said = String(message).toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()
      .replace(/^(?:(?:hey|ok|okay) )?jarvis /, "").replace(/(?: please| sir| jarvis)+$/, "");
    if (/^(?:review|check|go through|show me) (?:my |the )?(?:videos|clips to post)$|^review mode$/.test(said)) {
      return { reply: "Opening your videos, sir.", go: open };
    }
    const asked = said.match(/^(?:open|show(?: me)?|go to|take me to|pull up) (?:my |the )?(.+?)(?: page| tab)?$/)?.[1];
    const page = asked && PAGES.find(([, , pattern]) => pattern.test(asked));
    if (!page) return null;
    return { reply: `Opening ${page[1]}.`, go: async () => openPage(page[0]) };
  }

  window.jarvisNav = { command };
  window.jarvisReview = { open };
})();
