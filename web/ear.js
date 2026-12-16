// Voice settings: the switches for the background listener (hold a key, double clap, morning rundown).
(() => {
  "use strict";

  let loaded = false;

  function show(state) {
    if (!$("earKey").options.length) {
      $("earKey").replaceChildren(...state.keys.map(({ id, label }) => element("option", { value: id, textContent: label })));
    }
    $("earHold").checked = state.hold;
    $("earKey").value = state.key;
    $("earClap").checked = state.clap;
    $("earSelection").checked = state.selection;
    $("earRundown").checked = state.rundown;
    $("earTime").value = state.rundown_time;
    const on = state.hold || state.clap || state.rundown;
    $("earStatus").textContent = !on ? "Everything here is off, so nothing is listening."
      : state.running ? "The helper is running." : "Starting the helper…";
    loaded = true;
  }

  async function load() {
    try { show(await api("/api/ear")); } catch (error) { if (!loaded) $("earStatus").textContent = error.message; }
  }

  async function change(body) {
    try {
      show(await api("/api/ear", body));
      setTimeout(load, 1500);  // the helper takes a moment to appear
    } catch (error) { notice(error.message); load(); }
  }

  $("earHold").addEventListener("change", () => change({ hold: $("earHold").checked }));
  $("earKey").addEventListener("change", () => change({ key: $("earKey").value }));
  $("earClap").addEventListener("change", () => change({ clap: $("earClap").checked }));
  $("earSelection").addEventListener("change", () => change({ selection: $("earSelection").checked }));
  $("earRundown").addEventListener("change", () => change({ rundown: $("earRundown").checked }));
  $("earTime").addEventListener("change", () => { if ($("earTime").value) change({ rundown_time: $("earTime").value }); });
  document.addEventListener("jarvis:page", (event) => { if (event.detail === "voice-settings") load(); });
  load();
})();
