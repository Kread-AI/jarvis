/* The Connections page and the Inbox. Uses app.js's own $, state, api, render, element and openPage. */
(() => {
  "use strict";

  const LABELS = { connected: "Connected", attention: "Needs attention", off: "Not connected" };
  const cards = [...document.querySelectorAll("#connect .conn-card")];
  const search = $("connectionSearch");
  const failed = {}; // problems seen since the app opened, by card
  let category = "all";
  let onlyAttention = false;

  const cardOf = (id) => $("source-" + id);
  const provider = (id) => state.providers.find((p) => p.id === id);

  function say(card, message) {
    const out = card.querySelector(".conn-feedback");
    if (!out) return notice(message);
    out.textContent = message;
    out.hidden = !message;
  }

  // ---------------------------------------------------------------- Connections

  function statuses() {
    const counts = state.connected_counts;
    const of = (set, id) => (!set ? ["off"] : failed[id] ? ["attention", failed[id]] : ["connected"]);
    const mail = Object.entries(state.email_status || {})
      .filter(([address, why]) => why && state.emails.includes(address));
    return {
      claude: of(provider("claude").connected, "claude"),
      openai: of(provider("openai").connected, "openai"),
      meta: of(provider("meta").connected, "meta"),
      elevenlabs: of(state.elevenlabs, "elevenlabs"),
      google: of(state.claude_sync, "google"),
      email: mail.length ? ["attention", mail.map(([address, why]) => `${address}: ${why}`).join(" ")]
        : of(state.emails.length, "email"),
      ical: of(state.calendar_connected, "ical"),
      manual: of(counts.money_accounts, "manual"),
      csv: of(counts.imported, "csv"),
      wallet: counts.wallet_errors ? ["attention", "A wallet balance could not be read. Open wallets to retry."]
        : of(counts.wallets, "wallet"),
      weather: of(state.city, "weather"),
      youtube: of(counts.youtube, "youtube"),
      tiktok: of(counts.tiktok, "tiktok"),
      digest: of(state.digest_from, "digest"),
      memory: ["connected"],
    };
  }

  function paint() {
    if (!state) return;
    const all = statuses();
    for (const card of cards) {
      const [status, problem] = all[card.dataset.source] || [];
      const tag = card.querySelector(".conn-status");
      if (status) {
        card.dataset.state = tag.dataset.state = status;
        tag.textContent = LABELS[status];
        const caption = card.querySelector("summary > span");
        if (caption) caption.textContent = status === "attention" ? "Fix connection" : status === "connected" ? "Manage" : "Set up";
        for (const button of card.querySelectorAll("[data-clear], [data-remove-key]")) button.hidden = status === "off";
      }
      const issue = card.querySelector(".conn-issue");
      issue.textContent = problem || "";
      issue.hidden = !problem;
    }
    for (const id of ["openai", "meta"]) {
      const form = cardOf(id).querySelector("form");
      const model = form.elements.model;
      if (model.value === (model.dataset.saved ?? "")) model.value = provider(id).model;
      model.dataset.saved = provider(id).model;
      form.elements.key.placeholder = provider(id).connected ? "Saved. Paste a new one to replace it." : "Paste API key";
    }
    $("elevenKey").placeholder = state.elevenlabs ? "Saved. Paste a new one to replace it." : "Paste API key";
    $("calendar").placeholder = state.calendar_connected ? "Saved. Paste a new one to replace it." : "Paste the secret address";
    paintLinks();
    filter();
  }

  function paintLinks() {
    $("quickLinks").hidden = !state.links.length;
    $("quickLinks").replaceChildren(...state.links.map(({ name, url }) => element("li", {},
      element("a", { className: "source-link", href: url, target: "_blank", rel: "noopener noreferrer", textContent: name }),
      element("button", { type: "button", className: "link conn-remove", textContent: "Remove", ariaLabel: "Remove " + name,
        onclick: async () => {
          if (await apply(cardOf("links"), { remove_link: url }, "Link removed.")) search.focus();
        } }))));
  }

  function filter() {
    const query = search.value.trim().toLowerCase();
    let shown = 0;
    for (const group of document.querySelectorAll("#connect .conn-group")) {
      const title = group.querySelector("h2").textContent;
      let any = false;
      for (const card of group.querySelectorAll(".conn-card")) {
        const kind = card.dataset.group;
        const inCategory = category === "all" || kind === category || (category === "email" && kind === "preferences");
        const text = [title, card.dataset.terms, card.querySelector("h3").textContent,
          card.querySelector(".conn-copy").textContent, card.querySelector(".conn-inline-list")?.textContent].join(" ");
        card.hidden = !(inCategory && (!onlyAttention || card.dataset.state === "attention")
          && text.toLowerCase().includes(query));
        if (!card.hidden) { any = true; shown += 1; }
      }
      group.hidden = !any;
    }
    $("connectionEmpty").hidden = shown !== 0;
    $("connectionResults").textContent = `${shown} ${shown === 1 ? "item" : "items"}${onlyAttention ? " · Needs attention" : ""}`;
    const counted = cards.filter((card) => card.dataset.state);
    const wrong = counted.filter((card) => card.dataset.state === "attention");
    $("connectedCount").textContent = counted.filter((card) => card.dataset.state === "connected").length;
    $("attentionCount").textContent = wrong.length;
    $("attentionTitle").textContent = wrong.length ? "Check your connections" : "No issues to fix";
    $("attentionDescription").textContent = wrong.map((card) => card.querySelector("h3").textContent).join(" · ");
    $("reviewAttention").hidden = !wrong.length && !onlyAttention;
    $("reviewAttention").setAttribute("aria-pressed", String(onlyAttention));
  }

  function show(value, attention = false) {
    category = value;
    onlyAttention = attention;
    for (const chip of document.querySelectorAll(".conn-chip")) {
      chip.setAttribute("aria-pressed", String(chip.dataset.category === value));
    }
    filter();
  }

  async function apply(card, change, message) {
    try {
      delete failed[card.dataset.source];
      render(await api("/api/settings", change), { forms: Object.keys(change) });
      say(card, message);
      return true;
    } catch (e) {
      say(card, e.message);
      return false;
    }
  }

  async function test(card, id) {
    say(card, "Checking…");
    try {
      const { models } = await api("/api/models", { provider: id });
      delete failed[id];
      card.querySelector("datalist")?.replaceChildren(...models.map((value) => element("option", { value })));
      say(card, id === "claude" ? "Claude is signed in on this PC."
        : `It works. ${models.length} models available; clear the model box to see them.`);
    } catch (e) {
      failed[id] = e.message;
      say(card, "");
    }
    paint();
  }

  for (const id of ["openai", "meta"]) {
    const card = cardOf(id);
    const form = card.querySelector("form");
    form.onsubmit = async (event) => {
      event.preventDefault();
      const key = form.elements.key.value.trim();
      const change = { models: { [id]: form.elements.model.value } };
      if (key) change.keys = { [id]: key };
      // Switch to a newly connected service if the selected one has no key yet.
      if (key && !provider(state.provider).connected) change.provider = id;
      if (await apply(card, change, "Saved.")) form.elements.key.value = "";
    };
    card.querySelector("[data-test]").onclick = () => test(card, id);
    card.querySelector("[data-remove-key]").onclick = async () => {
      if (!confirm(`Remove the saved ${provider(id).label} key?`)) return;
      if (await apply(card, { keys: { [id]: "" } }, "Key removed.")) form.querySelector('[type="submit"]').focus();
    };
  }
  $("checkClaude").onclick = () => test(cardOf("claude"), "claude");
  $("elevenForm").onsubmit = (event) => { event.preventDefault(); $("saveEleven").click(); };

  // Calendar, city and the digest sender: one setting each.
  for (const form of document.querySelectorAll("#connect form[data-save]")) {
    const card = form.closest(".conn-card");
    const key = form.dataset.save;
    const input = form.querySelector("input");
    const store = async (value, message) => {
      if (!(await apply(card, { [key]: value }, message))) return false;
      if (key === "calendar_url") input.value = "";
      loadDeck();
      return true;
    };
    form.onsubmit = (event) => { event.preventDefault(); store(input.value.trim(), "Saved."); };
    form.querySelector("[data-clear]").onclick = async () => {
      if (!confirm("Remove this from Jarvis?")) return;
      if (await store("", "Removed.")) { input.value = ""; input.focus(); }
    };
  }

  $("preferences").onsubmit = async (event) => {
    event.preventDefault();
    const change = { priority: $("priority").value, briefing_time: $("time").value };
    if (!(await apply(cardOf("preferences"), change, "Saved."))) return;
    loadDeck();
    if (change.briefing_time && "Notification" in window) Notification.requestPermission();
  };

  $("addLink").onsubmit = async (event) => {
    event.preventDefault();
    const form = event.target;
    if (await apply(cardOf("links"), { add_link: Object.fromEntries(new FormData(form)) }, "Link added.")) form.reset();
  };

  // ---------------------------------------------------------------- buttons that lead to another page

  // The other pages load their data after opening, so wait for the control to appear.
  function whenReady(find, use, tries = 40) {
    const node = find();
    if (node) return use(node);
    if (tries) setTimeout(() => whenReady(find, use, tries - 1), 100);
  }
  const visible = (selector) => [...document.querySelectorAll(selector)].find((node) => node.getClientRects().length);
  const moneyShortcut = (selector, use) => {
    openPage("money");
    // While the ledger loads, its panes are inert and a new paint would replace what we focus.
    const loaded = () => !$("moneyTools").hidden && !$("moneyPanes").inert;
    whenReady(() => loaded() && $("moneyTabs").querySelector('[role="tab"]'), (overview) => {
      if (selector) overview.click();
      whenReady(() => (selector ? visible(selector) : $("moneyImport")), use);
    });
  };
  const destinations = {
    manual: () => moneyShortcut('#money [data-money-focus="add-account"]', (node) => node.focus()),
    csv: () => moneyShortcut("", (node) => node.click()),
    wallet: () => moneyShortcut('#money [data-money-focus="add-wallet"]', (node) => node.focus()),
    youtube: () => openPage("social"),
    tiktok: () => openPage("social"),
    memory: () => { openPage("me"); $("vaultPath").focus(); },
  };
  for (const button of document.querySelectorAll("#connect [data-open]")) {
    button.onclick = destinations[button.dataset.open];
  }

  search.addEventListener("input", filter);
  for (const chip of document.querySelectorAll(".conn-chip")) chip.onclick = () => show(chip.dataset.category, onlyAttention);
  $("reviewAttention").onclick = () => { search.value = ""; show("all", !onlyAttention); };
  $("clearConnections").onclick = () => { search.value = ""; show("all"); search.focus(); };
  for (const button of document.querySelectorAll("[data-email-setup]")) {
    button.addEventListener("click", () => { search.value = ""; show("email"); openPage("connect"); });
  }

  document.addEventListener("jarvis:checked", ({ detail }) => {
    failed.ical = detail.problems.find((p) => p.startsWith("Calendar"));
    failed.weather = detail.problems.find((p) => p.startsWith("Weather"));
    paint();
  });

  // ---------------------------------------------------------------- Inbox and the Home card

  let view = null; // the last unread mail the server sent
  let failure = "";
  let reading = false;
  let refreshing = false;
  let latest = 0; // so a slow old answer never replaces a newer one
  let settingsSeen = "";

  async function loadInbox({ refresh = false } = {}) {
    if (refreshing) return;
    const mine = ++latest;
    reading = true;
    refreshing = refresh;
    if (refresh) $("inboxFeedback").textContent = "";
    drawInbox();
    try {
      const next = await api("/api/inbox", refresh ? {} : undefined);
      if (mine !== latest) return;
      view = next;
      failure = "";
      if (refresh) {
        const google = next.problems.filter((p) => !state.emails.some((address) => p.startsWith(address + ":")));
        failed.google = google.join(" ");
        $("inboxFeedback").textContent = next.problems.length ? "" : "Inbox refreshed.";
        render(await api("/api/state"), { forms: [] });
      }
    } catch (e) {
      if (mine === latest) failure = e.message;
    } finally {
      if (mine === latest) {
        reading = refreshing = false;
        drawInbox();
      }
    }
  }

  function when(text) {
    const date = new Date(text);
    if (!text || Number.isNaN(date.getTime())) return { label: text || "", stamp: "" };
    const today = date.toDateString() === new Date().toDateString();
    return { stamp: date.toISOString(), label: today
      ? date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      : date.toLocaleDateString([], { month: "short", day: "numeric" }) };
  }

  const newestFirst = (list) => [...list].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
  const senderName = (m) => m.from.replace(/<[^>]*>/g, "").replace(/"/g, "").trim() || m.sender;
  const rowKey = (m) => [m.account, m.sender, m.subject].join("|");

  // Where "open" leads. Jarvis has no message ID, so Gmail gets a search and other mail its inbox.
  function mailLink(m) {
    if (m.webmail === "outlook") return ["Open Outlook inbox", "https://outlook.live.com/mail/"];
    if (m.webmail === "office") return ["Open Outlook inbox", "https://outlook.office.com/mail/"];
    if (m.webmail === "yahoo") return ["Open Yahoo inbox", "https://mail.yahoo.com/"];
    if (m.webmail !== "gmail") return null;
    const base = "https://mail.google.com/mail/" + (m.account.includes("@") ? `?authuser=${encodeURIComponent(m.account)}` : "");
    const words = m.subject.replace(/[(){}"]/g, " ").trim();
    if (!words || m.subject.startsWith("(security message")) return ["Open Gmail inbox", base];
    return ["Find in Gmail", `${base}#search/${encodeURIComponent(`subject:(${words})`)}`];
  }

  async function setRule(message, rule) {
    try {
      render(await api("/api/settings", { sender_rule: { sender: message.sender, rule: rule === "auto" ? "clear" : rule } }),
        { forms: [] });
      view = await api("/api/inbox");
      drawInbox();
      const row = [...document.querySelectorAll("#inbox .inbox-row")].find((node) => node.dataset.key === rowKey(message));
      if (row) {
        if (row.closest("#otherGroup")) $("otherGroup").open = true;
        row.querySelector("select").focus();
      }
      $("inboxFeedback").textContent = `Sender priority updated for ${senderName(message)}.`;
      loadDeck();
    } catch (e) {
      $("inboxFeedback").textContent = e.message;
      drawInbox();
    }
  }

  function messageRow(m) {
    const row = $("messageRow").content.firstElementChild.cloneNode(true);
    const part = (selector) => row.querySelector(selector);
    row.dataset.key = rowKey(m);
    part(".inbox-sender").textContent = senderName(m);
    part(".inbox-subject").textContent = m.subject || "(no subject)";
    part(".inbox-excerpt").textContent = m.gist || "";
    part(".inbox-excerpt").hidden = !m.gist;
    part(".inbox-reason").textContent = m.why
      || ({ promo: "Promotion", social: "Social alert" })[m.kind] || "Not flagged as important";
    const { label, stamp } = when(m.date);
    part("time").textContent = label;
    if (stamp) part("time").dateTime = stamp;
    part(".inbox-meta span").textContent = m.account;
    const select = part("select");
    select.value = m.rule;
    select.setAttribute("aria-label", "Sender priority for " + senderName(m));
    select.onchange = () => setRule(m, select.value);
    const link = part("a");
    const target = mailLink(m);
    link.hidden = !target;
    if (target) {
      link.textContent = target[0];
      link.href = target[1];
    }
    return row;
  }

  function drawInbox() {
    const connected = view ? view.connected : true;
    const rows = Boolean(view?.connected && view.loaded);
    const important = rows ? newestFirst(view.important) : [];
    const rest = rows ? newestFirst(view.rest) : [];
    const problems = failure || view?.problems.join(" ") || "";
    let kind = "ready";
    if (refreshing || (!view && reading)) kind = "loading";
    else if (!connected) kind = "disconnected";
    else if (problems) kind = "error";
    else if (view?.needs_refresh) kind = "never";
    else if (view && !important.length && !rest.length) kind = "empty";

    const messages = {
      loading: ["Reading unread mail", "This may take a while."],
      disconnected: ["Connect an email account", "Turn on Google sync through Claude or add another email account."],
      error: ["Couldn’t read all your mail", problems + (rows ? " Showing what was read last." : "")],
      never: ["Gmail hasn’t been read yet", "Press Refresh to include your Google mail. A debrief reads it too."],
      empty: ["No unread messages", "You’re caught up across your connected inboxes."],
    };
    $("inboxState").hidden = kind === "ready";
    $("inboxState").dataset.state = kind;
    [$("inboxStateTitle").textContent, $("inboxStateMessage").textContent] = messages[kind] || ["", ""];
    $("inboxSetupActions").hidden = kind !== "disconnected";

    const button = $("inboxRefresh");
    button.querySelector("span").textContent = kind === "loading" ? "Refreshing…" : kind === "error" ? "Retry refresh" : "Refresh";
    button.setAttribute("aria-disabled", String(kind === "loading" || kind === "disconnected"));

    const synced = rows && view.synced_at;
    $("inboxLastSync").hidden = !synced;
    $("inboxNever").hidden = Boolean(synced);
    $("inboxSynced").textContent = synced || "";

    const focused = document.activeElement?.closest?.("#inbox .inbox-row");
    const keep = focused && [focused.dataset.key, document.activeElement.tagName.toLowerCase()];
    $("inboxContent").hidden = !rows;
    $("inboxContent").setAttribute("aria-busy", String(kind === "loading"));
    $("importantRows").replaceChildren(...important.map(messageRow));
    $("otherRows").replaceChildren(...rest.map(messageRow));
    if (keep) {
      [...document.querySelectorAll("#inbox .inbox-row")].find((node) => node.dataset.key === keep[0])
        ?.querySelector(keep[1])?.focus({ preventScroll: true });
    }
    $("importantCount").textContent = `${important.length} unread`;
    $("otherCount").textContent = `${rest.length} unread`;
    $("noneImportant").hidden = important.length > 0;
    $("noneOther").hidden = rest.length > 0;
    const listed = important.length + rest.length;
    $("inboxShown").hidden = !rows || view.unread_total <= listed;
    $("inboxShown").textContent = rows ? `Showing ${listed} of ${view.unread_total} unread. The rest are in your mail app.` : "";
    drawGlance(rows, important, rest);
  }

  function drawGlance(rows, important, rest) {
    let message = "";
    if (!view) message = failure || "Unread messages will appear here when available.";
    else if (!view.connected) message = "Not connected. Add your email under Connections.";
    else if (!view.loaded) message = view.needs_refresh ? "Open Inbox and press Refresh, or run a debrief." : "Inbox could not be read.";
    else if (!important.length) message = rest.length ? "No important unread messages." : "No unread email";
    $("glanceCount").hidden = !rows;
    $("glanceCount").textContent = `${important.length} important`;
    $("glanceOther").textContent = rows && rest.length ? `${rest.length} other unread` : "";
    $("deckInbox").replaceChildren(message ? quiet(message)
      : element("ol", { className: "inbox-glance-list" }, ...important.slice(0, 3).map((m) => element("li", {},
        element("strong", { textContent: m.subject || "(no subject)" }),
        element("span", { className: "small", textContent: senderName(m) })))));
  }

  $("inboxRefresh").onclick = () => {
    if ($("inboxRefresh").getAttribute("aria-disabled") !== "true") loadInbox({ refresh: true });
  };

  function changed() {
    paint();
    const settings = JSON.stringify([state.emails, state.claude_sync, state.priority]);
    if (settings === settingsSeen) return;
    settingsSeen = settings;
    loadInbox();
  }

  document.addEventListener("jarvis:state", changed);
  document.addEventListener("jarvis:page", async ({ detail }) => {
    if (detail === "inbox") loadInbox();
    if (detail === "connect") {
      try { render(await api("/api/state"), { forms: [] }); } catch (e) { notice(e.message); }
    }
  });
  window.jarvisInbox = { load: () => loadInbox() };
  if (state) changed();
})();
