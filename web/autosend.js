/* Auto-send Siege clips to the TikTok inbox. Load as a deferred classic script after app.js. */
(() => {
  "use strict";

  const panel = $("autoPanel");
  if (!panel) return;
  const on = $("autoOn");
  const perDay = $("autoPerDay");
  const status = $("autoStatus");
  const todo = $("autoTodo");
  let timer;

  function show(view) {
    on.checked = view.on;
    if (document.activeElement !== perDay) perDay.value = view.per_day;
    const bits = [`${view.waiting} Siege clip${view.waiting === 1 ? "" : "s"} waiting`, `${view.sent_today} sent today (up to ${view.per_day})`];
    if (!view.signed_in) bits.push("TikTok is not signed in. Connect it on the Social page first");
    if (view.error) bits.push(`Last try failed: ${view.error}`);
    if (view.on) bits.push(`Sending between ${view.from_hour}:00 and ${view.to_hour}:00, about ${view.gap_hours} hours apart`);
    status.textContent = bits.join(". ") + ".";
    todo.hidden = !view.inbox.length;
    todo.textContent = view.inbox.length
      ? `In your TikTok inbox now: ${view.inbox.length}. Open TikTok, tap the inbox, pick the sound and press Post.`
      : "";
  }

  async function load() {
    try { show(await api("/api/autopost")); } catch (e) { status.textContent = "Couldn’t load the auto-send settings."; }
  }

  async function save() {
    try { show(await api("/api/autopost", { on: on.checked, per_day: Number(perDay.value) || 3 })); }
    catch (e) { status.textContent = e.message; }
  }

  on.addEventListener("change", save);
  perDay.addEventListener("change", save);
  const start = () => { load(); clearInterval(timer); timer = setInterval(() => { if (!document.hidden) load(); }, 30000); };
  document.addEventListener("jarvis:page", (e) => {
    if (e.detail === "clips") start(); else clearInterval(timer);
  });
  if (currentPage === "clips") start();
})();
