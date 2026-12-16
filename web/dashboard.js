(() => {
  "use strict";

  const deck = document.querySelector("[data-jarvis-deck]");
  if (!deck) return;

  // Older mockups had a collapsing sidebar; the app now has a fixed rail.
  const toggle = document.getElementById("sidebarToggle");
  if (toggle) {
    const compactWidth = matchMedia("(max-width: 940px)");
    const setSidebar = (compact) => {
      deck.dataset.sidebar = compact ? "compact" : "expanded";
      toggle.setAttribute("aria-expanded", String(!compact));
      toggle.setAttribute("aria-label", compact ? "Expand sidebar labels" : "Collapse sidebar labels");
    };
    setSidebar(compactWidth.matches);
    toggle.hidden = false;
    toggle.addEventListener("click", () => setSidebar(deck.dataset.sidebar !== "compact"));
    compactWidth.addEventListener("change", () => setSidebar(compactWidth.matches));
  }

  const home = document.querySelector('[data-tab="talk"]');
  const tabs = [...document.querySelectorAll("nav [data-tab]")];

  function syncNavigation() {
    for (const tab of tabs) {
      if (tab.classList.contains("on")) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
  }

  const navObserver = new MutationObserver(syncNavigation);
  for (const tab of tabs) navObserver.observe(tab, { attributes: true, attributeFilter: ["class"] });

  const jumpLinks = [...deck.querySelectorAll("[data-talk-jump]")];
  const disclosureTriggers = new WeakMap();

  function setDisclosure(disclosure, open) {
    disclosure.hidden = !open;
    for (const link of jumpLinks) {
      if (link.getAttribute("aria-controls") === disclosure.id) link.setAttribute("aria-expanded", String(open));
    }
  }

  for (const button of deck.querySelectorAll("[data-close-disclosure]")) {
    button.addEventListener("click", () => {
      const disclosure = button.closest("[data-deck-disclosure]");
      setDisclosure(disclosure, false);
      disclosureTriggers.get(disclosure)?.focus();
    });
  }

  for (const link of jumpLinks) {
    link.addEventListener("click", (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = document.getElementById(link.hash.slice(1));
      if (!target) return;
      if (document.getElementById("talk").hidden) home.click();
      event.preventDefault();
      const disclosure = target.closest("[data-deck-disclosure]");
      if (disclosure) {
        disclosureTriggers.set(disclosure, link);
        setDisclosure(disclosure, true);
      }
      target.focus();
      target.scrollIntoView({ block: "nearest" });
    });
  }


  const brainNames = { claude: "Claude", openai: "ChatGPT", meta: "Muse" };
  const provider = deck.querySelector("#provider");
  const orb = deck.querySelector("#orb");
  const brainStatus = deck.querySelector("[data-atlas-brain]");
  const memoryStatus = deck.querySelector("[data-atlas-memory]");
  const voiceStatus = deck.querySelector("[data-atlas-voice]");
  const stateChips = [...deck.querySelectorAll("[data-atlas-state]")];
  const brainSegments = deck.querySelector("[data-brain-segments]");
  const brainButtons = [...deck.querySelectorAll("[data-brain-choice]")];
  const vitalNames = {
    facts: "Learned facts",
    journal_days: "Journal days",
    jobs_saved: "Jobs saved",
    messages_today: "Messages today"
  };
  const vitalNumbers = {
    jobs_saved: deck.querySelector("#deckJobs"),
    messages_today: deck.querySelector("#deckMessagesToday")
  };
  const numberFormat = new Intl.NumberFormat();

  function syncVoiceChips() {
    const state = ["error", "speaking", "thinking", "listening"]
      .find(name => orb.classList.contains(name)) || "idle";
    for (const chip of stateChips) {
      if (chip.dataset.atlasState === state) chip.setAttribute("aria-current", "true");
      else chip.removeAttribute("aria-current");
    }
  }

  new MutationObserver(syncVoiceChips).observe(orb, { attributes: true, attributeFilter: ["class"] });
  syncVoiceChips();

  function syncBrainButtons(selected) {
    for (const button of brainButtons) {
      const id = button.dataset.brainChoice;
      button.disabled = provider.disabled || ![...provider.options].some(option => option.value === id && !option.disabled);
      button.setAttribute("aria-pressed", String(id === selected));
    }
  }

  if (brainSegments) {
    for (const button of brainButtons) {
      button.addEventListener("click", () => {
        if (provider.value === button.dataset.brainChoice && button.getAttribute("aria-pressed") === "true") return;
        provider.value = button.dataset.brainChoice;
        provider.dispatchEvent(new Event("change", { bubbles: true }));
      });
    }
    syncBrainButtons(provider.value);
    deck.querySelector("[data-brain-native]").hidden = true;
    brainSegments.hidden = false;
  }

  function setBrain(id) {
    if (Object.hasOwn(brainNames, id)) {
      document.documentElement.dataset.brain = id;
      brainStatus.textContent = brainNames[id];
      syncBrainButtons(id);
    } else {
      delete document.documentElement.dataset.brain;
      brainStatus.textContent = "Brain pending";
      syncBrainButtons(null);
    }
  }

  function setConnection(node, value, words) {
    const state = value === true ? "ready" : value === false ? "unavailable" : "pending";
    node.dataset.readiness = state;
    node.textContent = words[state];
  }

  function setReadiness({ memory, voice } = {}) {
    if (memory !== undefined) setConnection(memoryStatus, memory, {
      ready: "Memory connected",
      unavailable: "Memory unavailable",
      pending: "Checking memory"
    });
    if (voice !== undefined) setConnection(voiceStatus, voice, {
      ready: "Voice ready",
      unavailable: "Voice unavailable",
      pending: "Checking voice"
    });
  }

  function paintTrend(canvas, source) {
    const values = Array.isArray(source) ? source.slice(-32) : [];
    if (values.length < 2 || !values.every(value => Number.isSafeInteger(value) && value >= 0)) {
      canvas.hidden = true;
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const low = Math.min(...values);
    const high = Math.max(...values);
    const height = canvas.height;
    const width = canvas.width;
    const y = value => low === high ? height / 2 : height - 6 - (value - low) / (high - low) * (height - 12);
    const color = getComputedStyle(canvas).color;
    const end = values.at(-1);

    ctx.clearRect(0, 0, width, height);
    ctx.beginPath();
    values.forEach((value, index) => {
      const x = 4 + index / (values.length - 1) * (width - 8);
      if (index === 0) ctx.moveTo(x, y(value));
      else ctx.lineTo(x, y(value));
    });
    ctx.strokeStyle = color;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(width - 4, y(end), 3.3, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();

    const direction = end > values[0] ? "increased" : end < values[0] ? "decreased" : "ended where it started";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", vitalNames[canvas.dataset.vitalHistory] + " " + direction + " over this history.");
    canvas.hidden = false;
  }

  let historyByVital = {};
  function renderTrends() {
    for (const canvas of deck.querySelectorAll("[data-vital-history]")) {
      paintTrend(canvas, historyByVital[canvas.dataset.vitalHistory]);
    }
  }

  function setVitals({ jobs_saved, messages_today, history = {} } = {}) {
    for (const [key, value] of Object.entries({ jobs_saved, messages_today })) {
      vitalNumbers[key].textContent = Number.isSafeInteger(value) && value >= 0 ? numberFormat.format(value) : "?";
    }
    historyByVital = history ?? {};
    renderTrends();
  }

  new MutationObserver(renderTrends).observe(document.documentElement, {
    attributes: true, attributeFilter: ["data-theme", "data-brain"]
  });
  window.jarvisDashboard = { setBrain, setReadiness, setVitals };

  const date = document.getElementById("deckDate");
  const week = document.getElementById("deckWeek");
  const heading = document.getElementById("topGreeting") || document.getElementById("deckTitle");
  const headingDates = [document.getElementById("topDate"), document.getElementById("deckKicker")];
  const longDay = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" });
  const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
  const shortWeekday = new Intl.DateTimeFormat("en-US", { weekday: "short" });
  const fullDate = new Intl.DateTimeFormat("en-US", { dateStyle: "full" });
  let lastDay = "";

  function localDay(value) {
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return `${value.getFullYear()}-${month}-${day}`;
  }

  function renderLocalTime() {
    const now = new Date();
    const hour = now.getHours();
    const greeting = hour < 5 || hour >= 17 ? "Good evening" : hour < 12 ? "Good morning" : "Good afternoon";
    const line = `${greeting}, sir.`;
    if (heading.textContent !== line) heading.textContent = line;

    const today = localDay(now);
    if (lastDay === today) return;
    lastDay = today;
    for (const node of headingDates.filter(Boolean)) node.textContent = longDay.format(now);
    date.dateTime = today;
    date.textContent = monthDay.format(now);
    date.setAttribute("aria-label", fullDate.format(now));

    const monday = now.getDate() - (now.getDay() + 6) % 7;
    const days = [];
    for (let index = 0; index < 7; index++) {
      const day = new Date(now.getFullYear(), now.getMonth(), monday + index, 12);
      const item = document.createElement("li");
      const time = document.createElement("time");
      const number = document.createElement("b");
      time.dateTime = localDay(day);
      time.setAttribute("aria-label", fullDate.format(day));
      if (time.dateTime === today) time.setAttribute("aria-current", "date");
      number.textContent = day.getDate();
      time.append(shortWeekday.format(day), number);
      item.append(time);
      days.push(item);
    }
    week.replaceChildren(...days);
  }

  renderLocalTime();
  setInterval(renderLocalTime, 60000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) renderLocalTime();
  });
})();

