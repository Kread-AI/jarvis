// Fewer buttons, same pages. Related pages share one button in the rail and show a row of tabs at the top of each.
// Add or change a group here: nothing else needs to know. Load after every page script (and palette.js).
(() => {
  "use strict";

  // id, label, icon, then [page id, tab label] in tab order. The first page is the one the button opens.
  const GROUPS = [
    { id: "money", label: "Money", icon: "i-coin", pages: [["money", "My money"], ["road", "Road to $10K"], ["services", "Services"], ["pitch", "Pitch desk"], ["clients", "Clients"], ["trading", "Trading check"], ["gazette", "Gazette"], ["funds", "Revenue"], ["donate", "Donate"]] },
    { id: "videos", label: "Videos", icon: "i-clips", pages: [["clips", "Clips"], ["haul", "Highlights"], ["covers", "Covers"], ["social", "Accounts"]] },
    { id: "town", label: "Agent town", icon: "i-agent-team", pages: [["agents", "Town"], ["brain", "Brain"], ["crew", "Crew"], ["missions", "Missions"], ["research", "Research"], ["board", "Board"], ["pilot", "Autopilot"], ["roadmap", "Roadmap"]] },
    { id: "you", label: "You", icon: "i-person", pages: [["me", "About me"], ["library", "Library"], ["connect", "Connections"], ["alerts", "Phone alerts"]] },
  ];

  const last = new Map();                 // group id -> the tab you were on
  const buttons = [];                     // the new group buttons
  const home = (id) => GROUPS.find((g) => g.pages.some(([page]) => page === id));

  function regroup(container) {
    for (const group of GROUPS) {
      const found = group.pages.map(([id]) => container.querySelector(`button[data-tab="${id}"]`)).filter(Boolean);
      if (!found.length) continue;
      const button = found[0].cloneNode(true);       // a copy, so the old click handler is not carried over
      button.dataset.group = group.id;
      button.setAttribute("aria-label", group.label);
      button.title = group.label;
      button.querySelector("span").textContent = group.label;
      button.querySelector("use")?.setAttribute("href", `#${group.icon}`);
      button.removeAttribute("aria-controls");
      button.classList.remove("on");
      button.addEventListener("click", () => openPage(last.get(group.id) || group.pages[0][0]));
      found[0].replaceWith(button);
      for (const old of found.slice(1)) old.remove();
      buttons.push(button);
    }
  }
  regroup(document.querySelector('nav[aria-label="Main navigation"]'));
  const sheet = document.querySelector(".tabbar .more-sheet");
  if (sheet) regroup(sheet);
  // The rail had a group of its own for Phone alerts; drop it when it is now empty.
  for (const holder of document.querySelectorAll(".rail-group")) if (!holder.children.length) holder.remove();

  // A row of tabs at the top of every page in a group.
  const strips = [];
  for (const group of GROUPS) {
    for (const [id] of group.pages) {
      const section = document.getElementById(id);
      if (!section) continue;
      const strip = document.createElement("nav");
      strip.className = "group-tabs";
      strip.setAttribute("aria-label", `${group.label} sections`);
      for (const [target, label] of group.pages) {
        const tab = document.createElement("button");
        tab.type = "button";
        tab.textContent = label;
        tab.dataset.page = target;
        tab.addEventListener("click", () => openPage(target));
        strip.append(tab);
      }
      section.prepend(strip);
      strips.push({ strip, group });
    }
  }

  function sync(id) {
    const group = home(id);
    if (group) last.set(group.id, id);
    for (const button of buttons) {
      const on = group && button.dataset.group === group.id;
      button.classList.toggle("on", Boolean(on));
      if (on) button.setAttribute("aria-current", "page"); else button.removeAttribute("aria-current");
    }
    for (const { strip } of strips) {
      for (const tab of strip.children) {
        if (tab.dataset.page === id) tab.setAttribute("aria-current", "page"); else tab.removeAttribute("aria-current");
      }
    }
    const more = document.querySelector(".tabbar .more");
    if (more) more.classList.toggle("has-current", Boolean(more.querySelector("button.on")));
  }
  // For extensions: put one more page into a group, with a tab on every page of that group.
  function strip(group, id) {
    const section = document.getElementById(id);
    if (!section) return null;
    const nav = document.createElement("nav");
    nav.className = "group-tabs";
    nav.setAttribute("aria-label", `${group.label} sections`);
    for (const [target, label] of group.pages) {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.textContent = label;
      tab.dataset.page = target;
      tab.addEventListener("click", () => openPage(target));
      nav.append(tab);
    }
    section.prepend(nav);
    strips.push({ strip: nav, group });
    return nav;
  }
  window.jarvisGroups = {
    all: () => GROUPS.flatMap((g) => g.pages.map(([id, label]) => ({ id, label }))),
    add(groupId, id, label) {
      const group = GROUPS.find((g) => g.id === groupId) || GROUPS[GROUPS.length - 1];
      group.pages.push([id, label]);
      for (const entry of strips.filter((s) => s.group === group)) {
        const tab = document.createElement("button");
        tab.type = "button";
        tab.textContent = label;
        tab.dataset.page = id;
        tab.addEventListener("click", () => openPage(id));
        entry.strip.append(tab);
      }
      strip(group, id);
      sync(currentPage);
    },
  };
  document.addEventListener("jarvis:page", (event) => sync(event.detail));
  sync(currentPage);
})();
