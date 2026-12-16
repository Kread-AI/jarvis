/* Board screen and the phone panel on Connections. Load as a deferred classic script after app.js. */
(() => {
  "use strict";

  const screen = $("board");
  if (!screen) return;

  let writing = false;
  let latest;
  const onPage = (id) => location.hash === `#${id}` && !document.hidden;

  const day = (raw, options = { month: "short", day: "numeric" }) => {
    const when = new Date(raw + "T00:00");
    return Number.isNaN(when.getTime()) ? String(raw) : when.toLocaleDateString(undefined, options);
  };

  function button(label, onClick, className = "board-button") {
    const node = element("button", { type: "button", className, textContent: label });
    node.addEventListener("click", onClick);
    return node;
  }

  async function act(body, form) {
    try {
      render(await api("/api/board", body));
      form?.reset();
    } catch (error) {
      notice(error.message || "That did not work.");
    }
  }

  /* ---------- the meeting ---------- */

  function renderMeeting(meeting) {
    latest = meeting.reports[0];
    $("boardDate").textContent = latest ? day(latest.date, { weekday: "long", month: "long", day: "numeric" }) : "";
    $("boardText").textContent = latest ? latest.text
      : "No report yet. Jarvis writes one every Sunday, or you can hold one now.";
    $("boardPlay").hidden = $("boardStop").hidden = !latest;
    $("boardNext").textContent = `Next one: ${day(meeting.next, { weekday: "long", month: "short", day: "numeric" })}`;
    writing = meeting.writing;
    $("boardHold").disabled = writing;
    $("boardHold").textContent = writing ? "Writing it…" : "Hold one now";
    $("boardOld").replaceChildren(...meeting.reports.slice(1).map((report) => element("li", {},
      element("h4", { textContent: day(report.date) }), element("p", { textContent: report.text }))));
    $("boardOldFold").hidden = meeting.reports.length < 2;
  }

  $("boardPlay").addEventListener("click", () => {
    if (!latest) return;
    stopVoice();
    for (const sentence of latest.text.match(/[^.!?]+[.!?]*/g) || []) say(sentence);
    void act({ action: "heard", date: latest.date });
  });
  $("boardStop").addEventListener("click", () => { stopVoice(); setStatus("Ready."); });
  $("boardHold").addEventListener("click", () => {
    $("boardHold").disabled = true;
    $("boardHold").textContent = "Writing it…";
    void act({ action: "hold" }).finally(() => { $("boardHold").disabled = false; $("boardHold").textContent = "Hold one now"; });
  });

  /* ---------- the game ---------- */

  function changeCard(change) {
    const verdict = element("p", { className: "board-verdict", textContent: change.verdict + (change.so_far ? " so far" : "") });
    verdict.dataset.verdict = change.verdict;
    const card = element("li", { className: "board-change" },
      element("div", { className: "board-change-head" },
        element("div", {}, element("h4", { textContent: change.text }),
          element("p", { className: "board-meta", textContent: day(change.day) })),
        verdict));
    for (const row of change.rows) {
      card.append(element("p", { className: "board-meta", textContent: `${row.label}: ${row.before} → ${row.after}` }));
    }
    card.append(button("Remove", () => act({ action: "remove_change", id: change.id }), "board-button board-quiet"));
    return card;
  }

  function renderGame(game) {
    const added = Boolean(game.place);
    $("gameAdd").hidden = added;
    $("gameBody").hidden = !added;
    if (!added) return;
    $("gameStatus").textContent = game.status === "public"
      ? `${game.name || "Your game"}: Roblox’s public numbers are added each day.`
      : "Roblox shows nothing for this game while it is private. Type numbers in from Creator Hub; public ones are added by themselves once it opens.";
    $("gameChanges").replaceChildren(...game.changes.map(changeCard));
    $("gameNoChanges").hidden = game.changes.length > 0;
    $("gameDays").replaceChildren(...game.days.map((row) => element("li", {},
      element("strong", { textContent: day(row.day) }),
      element("span", { textContent: Object.entries(game.metrics)
        .filter(([key]) => row[key] !== undefined)
        .map(([key, label]) => `${label}: ${row[key]}`).join(" · ") || "No numbers" }))));
    $("gameDaysFold").hidden = game.days.length === 0;
  }

  const submit = (id, make) => $(id).addEventListener("submit", (event) => {
    event.preventDefault();
    void act(make(), event.target);
  });
  submit("gameAdd", () => ({ action: "place", place: $("gamePlace").value }));
  submit("gameChangeForm", () => ({ action: "change", text: $("gameChange").value, day: $("gameChangeDay").value }));
  submit("gameNumbers", () => ({ action: "numbers", day: $("gameDay").value, visits: $("gameVisits").value,
    minutes: $("gameMinutes").value, returned: $("gameReturned").value }));
  $("gameRefresh").addEventListener("click", () => act({ action: "look" }));
  $("gameRemove").addEventListener("click", () => {
    if (confirm("Remove this game and the numbers saved for it?")) void act({ action: "place", place: "" });
  });

  function render(data) {
    renderMeeting(data.meeting);
    renderGame(data.game);
  }

  async function refresh() {
    if (!onPage("board")) return;
    try {
      render(await api("/api/board"));
      $("boardError").hidden = true;
    } catch {
      $("boardError").hidden = false;
    }
  }

  /* ---------- the phone ---------- */

  function renderPhone(phone) {
    const tail = phone.tailscale;
    const steps = [];
    if (!tail.installed) steps.push("Install Tailscale on this PC (tailscale.com/download) and sign in.");
    else if (!tail.signed_in) steps.push("Open Tailscale on this PC and sign in.");
    if (!phone.has_code) steps.push("Set a passcode below.");
    if (!phone.on) steps.push("Install the Tailscale app on your iPhone and sign in with the same account.", "Press Turn on.");
    $("phoneSteps").replaceChildren(...steps.map((text) => element("li", { textContent: text })));
    $("phoneState").textContent = phone.on
      ? `On. In Safari on your iPhone open https://${phone.host} and enter your passcode. ${phone.phones} signed in.`
      : "Off. Only this PC can open Jarvis.";
    $("phoneOn").hidden = phone.on;
    $("phoneOn").disabled = !(tail.host && phone.has_code);
    $("phoneOff").hidden = !phone.on;
    $("phoneSignOut").hidden = !phone.phones;
    $("phoneCodeLabel").textContent = phone.has_code ? "New passcode" : "Passcode";
  }

  async function phoneAct(body) {
    try {
      renderPhone(await api("/api/phone", body));
      return true;
    } catch (error) {
      notice(error.message || "That did not work.");
      return false;
    }
  }

  async function refreshPhone() {
    const panel = $("phonePanel");
    if (!onPage("connect")) return;
    try {
      renderPhone(await api("/api/phone"));
      panel.hidden = false;
    } catch {
      panel.hidden = true; // opened from the phone itself: its settings stay on the PC
    }
  }

  $("phoneCodeForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (await phoneAct({ action: "code", code: $("phoneCode").value })) {
      event.target.reset();
      notice("Passcode saved.");
    }
  });
  $("phoneOn").addEventListener("click", () => phoneAct({ action: "on" }));
  $("phoneOff").addEventListener("click", () => phoneAct({ action: "off" }));
  $("phoneSignOut").addEventListener("click", () => phoneAct({ action: "sign_out" }));

  function shown() {
    void refresh();
    void refreshPhone();
  }
  document.addEventListener("jarvis:page", () => setTimeout(shown, 0));
  document.addEventListener("visibilitychange", shown);
  setInterval(() => { if (writing) void refresh(); }, 4000);
  shown();
})();
