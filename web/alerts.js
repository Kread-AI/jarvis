// Phone alerts: choose how Jarvis reaches you (push, text, call) and what it tells you about.
// The secret values stay on the server: the page is told only whether a token is set.
(() => {
  "use strict";

  let view = null;

  const say = (text) => { $("alertsStatus").textContent = text || ""; };
  const when = (iso) => new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

  function paint(next) {
    view = next;
    $("alPush").checked = view.push.on;
    $("alTopic").value = view.topic || "Made when you switch push on";
    $("alServer").value = view.push.server;
    $("alText").checked = view.text.on;
    $("alCall").checked = view.call.on;
    $("alSid").value = view.text.sid;
    $("alToken").value = "";
    $("alTokenNote").textContent = view.token_set ? "(saved; leave blank to keep it)" : "";
    $("alFrom").value = view.text.from;
    $("alTo").value = view.text.to;
    $("alDetail").value = view.detail;
    $("alQuiet").checked = view.quiet.on;
    $("alQuietFrom").value = view.quiet.from;
    $("alQuietTo").value = view.quiet.to;
    $("alPaycheck").value = (view.paycheck_cents / 100).toString();
    $("alCap").value = String(view.cap);
    $("alKinds").replaceChildren(...view.kinds_list.map((kind) => {
      const box = element("input", { type: "checkbox", checked: view.kinds[kind.id] });
      box.dataset.kind = kind.id;
      return element("label", { className: "alerts-switch" }, box, element("span", { textContent: kind.name }));
    }));
    $("alLog").replaceChildren(...(view.log.length ? view.log.map((entry) => element("li", {},
      element("b", { textContent: entry.text }),
      element("span", { textContent: `${when(entry.at)} · ${entry.sent.length ? "sent by " + entry.sent.join(", ") : "not sent"}`
        + (entry.failed.length ? " · " + entry.failed.join("; ") : "") }))) :
      [element("li", {}, element("span", { textContent: "Nothing sent yet." }))]));
  }

  function body() {
    const kinds = {};
    document.querySelectorAll("#alKinds input").forEach((box) => { kinds[box.dataset.kind] = box.checked; });
    const text = { on: $("alText").checked, sid: $("alSid").value.trim(), from: $("alFrom").value.trim(), to: $("alTo").value.trim() };
    if ($("alToken").value.trim()) text.token = $("alToken").value.trim();
    return {
      action: "save", push: { on: $("alPush").checked, server: $("alServer").value.trim() }, text, call: { on: $("alCall").checked },
      kinds, detail: $("alDetail").value, quiet: { on: $("alQuiet").checked, from: $("alQuietFrom").value, to: $("alQuietTo").value },
      cap: $("alCap").value, paycheck: $("alPaycheck").value,
    };
  }

  async function save(extra = {}) {
    try {
      const next = await api("/api/alerts", { ...body(), ...extra });
      paint(next);
      say("Saved.");
      return true;
    } catch (error) { say(error.message); return false; }
  }

  async function load() {
    try { paint(await api("/api/alerts")); say(""); } catch (error) { say(error.message); }
  }

  $("alertsForm").addEventListener("submit", (event) => { event.preventDefault(); save(); });
  $("alNewTopic").addEventListener("click", () => {
    if (confirm("Make a new private name? You will need to subscribe to it again on your phone.")) save({ push: { ...body().push, new_topic: true } });
  });
  $("alCopy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(view.topic); say("Copied."); } catch { say("Select the name and copy it."); }
  });
  $("alTest").addEventListener("click", async () => {
    if (!(await save())) return;
    try {
      const { tested, ...next } = await api("/api/alerts", { action: "test" });
      paint(next);
      say(tested.sent.length ? `Test sent by ${tested.sent.join(" and ")}. Check your phone.`
        : tested.failed.length ? `The test did not go out: ${tested.failed.join("; ")}` : "Nothing is switched on yet.");
    } catch (error) { say(error.message); }
  });

  document.addEventListener("jarvis:page", (event) => { if (event.detail === "alerts") load(); });
  if (currentPage === "alerts") load();
})();
