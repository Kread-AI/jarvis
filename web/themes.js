/* The colorway picker. Runs in <head> so the page never flashes the wrong colors. The choice stays in this browser. */
(function () {
  "use strict";
  const KEY = "jarvis.deck.theme";
  const GROUPS = {
    Dark: [["hologram", "Hologram"], ["violet-haze", "Violet Haze"], ["solar-flare", "Solar Flare"], ["aurora", "Aurora"],
      ["monolith", "Monolith"], ["crimson-noir", "Crimson Noir"], ["cobalt-pulse", "Cobalt Pulse"], ["rose-quartz", "Rose Quartz"]],
    Light: [["frost", "Frost"], ["coral-dusk", "Coral Dusk"], ["amber-gold", "Amber Gold"], ["solar-flare-light", "Solar Flare Light"],
      ["aurora-light", "Aurora Light"], ["monolith-light", "Monolith Light"], ["crimson-noir-light", "Crimson Noir Light"],
      ["cobalt-pulse-light", "Cobalt Pulse Light"], ["rose-quartz-light", "Rose Quartz Light"]]
  };
  const dark = new Set(GROUPS.Dark.map(([id]) => id));
  const known = new Set(Object.values(GROUPS).flat().map(([id]) => id));
  const root = document.documentElement;

  function apply(theme) {
    root.dataset.theme = theme;
    root.dataset.scheme = dark.has(theme) ? "dark" : "light";
  }

  let saved = null;
  try { saved = window.localStorage.getItem(KEY); } catch { /* storage can be blocked */ }
  apply(known.has(saved) ? saved : "hologram");

  document.addEventListener("DOMContentLoaded", () => {
    const select = document.getElementById("themeSelect");
    if (!select) return;
    for (const [label, themes] of Object.entries(GROUPS)) {
      const group = document.createElement("optgroup");
      group.label = label;
      for (const [id, name] of themes) group.append(new Option(name, id));
      select.append(group);
    }
    select.value = root.dataset.theme;
    select.addEventListener("change", () => {
      apply(select.value);
      try { window.localStorage.setItem(KEY, select.value); } catch { /* still applies to this page */ }
    });
  });
}());
