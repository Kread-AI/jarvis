(() => {
  "use strict";

  const missions = document.getElementById("missions");
  const agents = document.getElementById("agents");
  if (!missions || !agents) return;

  const stages = [...missions.querySelectorAll("[data-stage]")];
  const runButton = missions.querySelector("[data-run-pass]");
  const styleForm = missions.querySelector("[data-film-style-form]");
  const styleBox = styleForm.elements.style;
  const listRecords = new WeakMap();
  const filmId = "films";
  const pollInterval = 3000;
  let state;
  let savedStyle;
  let pending;
  let reading;
  let pollTimer;

  function element(tag, className = "", text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function write(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  function button(label, action, className = "") {
    const node = element("button", className, label);
    node.type = "button";
    node.dataset.focusAction = action;
    return node;
  }

  function setStatus(page, text = "", kind = "") {
    const note = page.querySelector("[data-mission-status]");
    write(note, text);
    note.hidden = !text;
    note.dataset.kind = kind;
    note.toggleAttribute("data-error", kind === "request-error" || kind === "load-error");
    page.querySelector("[data-mission-retry]").hidden = kind !== "load-error";
  }

  function renderList(container, items, create) {
    const previous = listRecords.get(container) || new Map();
    const next = new Map();
    for (const [index, item] of items.entries()) {
      const record = previous.get(item.id);
      const signature = JSON.stringify(item);
      const node = record?.signature === signature ? record.node : create(item, record?.node);
      if (record && node !== record.node) record.node.replaceWith(node);
      const atIndex = container.children[index];
      if (atIndex !== node) container.insertBefore(node, atIndex || null);
      next.set(item.id, { node, signature });
    }
    for (const [key, record] of previous) {
      if (!next.has(key)) record.node.remove();
    }
    listRecords.set(container, next);
  }

  function renderScript(card, previous) {
    const details = element("details", "mission-fold");
    details.open = previous?.querySelector(".mission-fold")?.open ?? true;
    const summary = element("summary", "", "Script and shots");
    summary.dataset.focusAction = "script";
    const body = element("div", "mission-script-body");
    body.append(element("h5", "", "Script"), element("p", "", card.script || "The script is being written."),
      element("h5", "", "Shot list"));

    const shots = Array.isArray(card.shots) ? card.shots : (card.shots || "").split(/\r?\n/).filter(line => line.trim());
    const numbered = Array.isArray(card.shots) || shots.every(line => /^\s*\d+[.)]\s+.+/.test(line));
    if (shots.length && numbered) {
      const list = element("ol");
      for (const shot of shots) list.append(element("li", "", shot.replace(/^\s*\d+[.)]\s+/, "")));
      body.append(list);
    } else {
      body.append(element("p", "", shots.join("\n") || "The shot list is being prepared."));
    }
    details.append(summary, body);
    return details;
  }

  function renderBoardCard(card, stage, previous) {
    const article = element("article", "mission-card mission-" + stage);
    article.dataset.cardId = card.id;
    const head = element("header", "mission-card-head");
    const title = element("h4", "", card.title);
    title.tabIndex = -1;
    head.append(title, element("span", "mission-chip", card.tone || "Story"));
    article.append(head);
    if (card.hook) article.append(element("p", "small", card.hook));
    if (stage === "approved") {
      article.append(element("p", "mission-vault-path", card.saved ? "Saved to " + card.saved : "Saved to your vault."));
      return article;
    }

    if (stage === "scripts" && (card.script || !card.working)) article.append(renderScript(card, previous));
    if (card.working) {
      article.append(element("p", "small", "The Writer and Storyboarder are working on this."));
      return article;
    }

    const actions = element("div", "mission-actions");
    const approve = button(stage === "ideas" ? "Approve idea" : "Approve and save", "approve", "primary");
    const discard = button("Discard", "discard", "link");
    const details = { mission: filmId, id: card.id };
    for (const control of [approve, discard]) {
      control.setAttribute("aria-label", control.textContent + ": " + card.title);
      control.addEventListener("click", () => act(missions, control, { ...details, action: control.dataset.focusAction },
        control === discard ? "Card discarded." : stage === "ideas" ? "Idea approved." : "Script approved and saved to the vault."));
    }
    actions.append(approve);
    if (stage === "scripts") addRevision(article, actions, card, previous);
    actions.append(discard);
    article.insertBefore(actions, article.querySelector(".mission-revision-form"));
    return article;
  }

  function addRevision(article, actions, card, previous) {
    const prior = previous?.querySelector(".mission-revision-form");
    const form = element("form", "mission-revision-form");
    form.hidden = prior?.hidden ?? true;
    const label = element("label", "", "What should change?");
    const note = element("textarea");
    note.id = "mission-revision-" + card.id;
    label.htmlFor = note.id;
    note.rows = 2;
    note.maxLength = 500;
    note.required = true;
    note.dataset.focusAction = "note";
    note.value = prior?.querySelector("textarea").value || "";
    const revise = button("Revise", "revise");
    const cancel = button("Cancel", "cancel", "link");
    const submit = button("Request revision", "request", "primary");
    submit.type = "submit";
    form.id = "mission-revision-form-" + card.id;
    revise.setAttribute("aria-label", "Revise " + card.title);
    revise.setAttribute("aria-expanded", String(!form.hidden));
    revise.setAttribute("aria-controls", form.id);

    function toggle(open) {
      form.hidden = !open;
      revise.setAttribute("aria-expanded", String(open));
      (open ? note : revise).focus();
    }

    revise.addEventListener("click", () => toggle(form.hidden));
    cancel.addEventListener("click", () => toggle(false));
    form.addEventListener("submit", event => {
      event.preventDefault();
      const instruction = note.value.trim();
      if (!instruction) {
        setStatus(missions, "Say what to change first.", "request-error");
        note.focus();
        return;
      }
      act(missions, submit, { mission: filmId, action: "revise", id: card.id, note: instruction }, "Revision requested.",
        () => {
          form.hidden = true;
          note.value = "";
          revise.setAttribute("aria-expanded", "false");
        });
    });
    const controls = element("div", "mission-actions");
    controls.append(submit, cancel);
    form.append(label, note, controls);
    actions.append(revise);
    article.append(form);
  }

  function renderAgent(agent, missionId) {
    const card = element("li", "mission-agent-card");
    card.dataset.agent = agent.id;
    card.dataset.state = agent.state;
    const head = element("div", "mission-agent-head");
    const heading = element("div");
    heading.append(element("h4", "", agent.name), element("p", "small mission-agent-role", agent.role));
    const labels = { working: "Working", idle: "Idle", paused: "Paused", coming: "Coming" };
    head.append(heading, element("span", "mission-agent-state", labels[agent.state] || "Unknown"));
    const details = element("dl", "mission-agent-details");
    for (const [label, value] of [["Last action", agent.last_action], ["Waiting on", agent.waiting_on]]) {
      const row = element("div");
      row.append(element("dt", "", label), element("dd", "", value || "No update yet."));
      details.append(row);
    }

    const controls = element("div", "mission-agent-controls");
    const toggle = button("", "pause", "mission-switch");
    toggle.setAttribute("role", "switch");
    toggle.setAttribute("aria-label", "Pause or resume " + agent.name);
    toggle.setAttribute("aria-checked", String(Boolean(agent.paused)));
    toggle.disabled = agent.state === "coming" || !agent.active || !missionId;
    const track = element("span", "mission-switch-track");
    track.setAttribute("aria-hidden", "true");
    toggle.append(track, element("span", "", agent.paused ? "Resume" : "Pause"));
    toggle.addEventListener("click", () => act(agents, toggle, {
      mission: missionId, action: agent.paused ? "resume" : "pause", agent: agent.id
    }, agent.name + (agent.paused ? " resumed." : " paused.")));
    const tier = element("span", "mission-chip", agent.tier ? agent.tier + " model" : "Model tier unset");
    controls.append(tier, toggle);
    card.append(head, details, controls);
    return card;
  }

  function renderTeam(group, existing) {
    const article = existing || element("article", "mission-team glass");
    if (!existing) {
      const title = element("h3", "", group.name);
      const header = element("header", "panel-heading");
      const list = element("ul", "mission-agent-list");
      list.setAttribute("role", "list");
      header.append(title);
      article.append(header, list);
    }
    write(article.querySelector("h3"), group.name);
    renderList(article.querySelector("ul"), group.agents, agent => renderAgent(agent, group.live ? group.id : null));
    return article;
  }

  function filmFrom(data) {
    return data?.missions.find(mission => mission.id === filmId);
  }

  function activeWork(data) {
    return data?.missions.some(mission => mission.running ||
      (mission.board && Object.values(mission.board).some(cards => cards.some(card => card.working))));
  }

  function renderFilms(film) {
    if (!film?.board) return;
    write(missions.querySelector("[data-film-name]"), film.name);
    write(missions.querySelector("[data-film-goal]"), film.goal);
    write(missions.querySelector("[data-last-run]"), film.last_run ? "Last run " + film.last_run : "No pass run yet");
    updateRun(film);
    const style = film.style || "";
    if (savedStyle === undefined || styleBox.value === savedStyle) styleBox.value = style;
    savedStyle = style;

    for (const column of stages) {
      const stage = column.dataset.stage;
      const cards = film.board[stage];
      write(column.querySelector("[data-stage-count]"), String(cards.length));
      column.querySelector("[data-stage-empty]").hidden = cards.length > 0;
      renderList(column.querySelector("[data-stage-cards]"), cards, (card, previous) => renderBoardCard(card, stage, previous));
    }

    const approved = film.board.approved.length;
    const total = approved + film.board.scripts.filter(card => !card.working || card.script).length;
    const percent = total ? Math.round(100 * approved / total) : 0;
    const meter = missions.querySelector("[data-review-meter]");
    if (total) {
      meter.setAttribute("role", "progressbar");
      meter.setAttribute("aria-valuenow", String(percent));
      meter.setAttribute("aria-valuetext", approved + " of " + total + " scripts saved");
    } else {
      for (const attribute of ["role", "aria-valuenow", "aria-valuetext"]) meter.removeAttribute(attribute);
    }
    meter.style.setProperty("--mission-progress", percent + "%");
    write(missions.querySelector("[data-review-percent]"), total ? percent + "%" : "");
    write(missions.querySelector("[data-review-caption]"), total ? approved + " of " + total + " scripts saved." : "No finished scripts yet.");
  }

  function updateRun(film) {
    const running = Boolean(film?.running);
    runButton.disabled = running || pending === runButton;
    write(runButton, running ? "Showrunner is working..." : "Run a pass");
  }

  function render(data) {
    const focused = document.activeElement;
    const card = focused?.closest("[data-card-id], [data-agent]");
    const column = card?.closest("[data-stage]");
    const film = filmFrom(data);
    state = data;

    for (const page of [missions, agents]) {
      const guard = page.querySelector("[data-mission-guard]");
      write(guard, data.guard || "");
      guard.hidden = !data.guard;
      const error = page.querySelector("[data-mission-job-error]");
      write(error, film?.error || "");
      error.hidden = !film?.error;
      page.querySelector("[data-mission-content]").hidden = page === missions && !film?.board;
      const note = page.querySelector("[data-mission-status]");
      if (["loading", "load-error"].includes(note.dataset.kind)) setStatus(page);
    }
    if (!film?.board) setStatus(missions, "The films board is not available yet.", "load-error");

    renderFilms(film);
    renderList(missions.querySelector("[data-mission-upcoming]"), data.missions.filter(mission => !mission.live), mission => {
      const card = element("article", "mission-placeholder glass");
      const header = element("header", "panel-heading");
      header.append(element("h3", "", mission.name), element("span", "mission-chip", "Not started yet"));
      card.append(header, element("p", "small", mission.goal));
      return card;
    });

    const groups = [...data.missions, { id: "workspace", name: "Workspace", agents: data.workspace }];
    const counts = { working: 0, paused: 0, coming: 0 };
    for (const group of groups) {
      for (const agent of group.agents) {
        if (Object.hasOwn(counts, agent.state)) counts[agent.state]++;
      }
    }
    write(agents.querySelector("[data-agent-summary]"), counts.working + " working \u00b7 " + counts.paused + " paused \u00b7 " + counts.coming + " coming");
    renderList(agents.querySelector("[data-agent-groups]"), groups, renderTeam);

    if (!card || focused.isConnected) return;
    const page = column ? missions : agents;
    if (page.hidden || document.hidden) return;
    const replacement = [...page.querySelectorAll("[data-card-id], [data-agent]")]
      .find(node => column ? node.dataset.cardId === card.dataset.cardId : node.dataset.agent === card.dataset.agent);
    const newControl = [...(replacement?.querySelectorAll("[data-focus-action]") || [])]
      .find(node => node.dataset.focusAction === focused.dataset.focusAction && !node.closest("[hidden]") && !node.disabled);
    const fallback = replacement?.querySelector("h4") || column?.querySelector("h3");
    (newControl || fallback)?.focus({ preventScroll: true });
  }

  async function request(body, signal) {
    const headers = { "X-Jarvis": "1" };
    const options = { headers, cache: "no-store", signal };
    if (body) {
      headers["Content-Type"] = "application/json";
      options.method = "POST";
      options.body = JSON.stringify(body);
    }

    const response = await fetch("/api/missions", options);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "That action did not finish. Please try again.");
    if (!Array.isArray(data.missions) || !Array.isArray(data.workspace)) throw new Error("The mission data is not ready yet.");
    return data;
  }

  function visiblePage() {
    if (document.hidden) return null;
    if (!missions.hidden) return missions;
    if (!agents.hidden) return agents;
    return null;
  }

  function planPoll() {
    clearTimeout(pollTimer);
    if (visiblePage() && !pending && activeWork(state)) pollTimer = setTimeout(refresh, pollInterval);
  }

  function stopReading() {
    clearTimeout(pollTimer);
    reading?.abort();
    reading = undefined;
  }

  async function refresh() {
    const page = visiblePage();
    if (!page || pending || reading) return;
    clearTimeout(pollTimer);
    const controller = new AbortController();
    reading = controller;
    if (!state) setStatus(page, "Loading " + page.id + "...", "loading");
    try {
      const data = await request(null, controller.signal);
      if (reading === controller && visiblePage()) render(data);
    } catch (error) {
      if (reading === controller && visiblePage()) {
        const message = error instanceof TypeError || error instanceof SyntaxError
          ? "Couldn't reach the mission board. Try refreshing." : error.message;
        setStatus(visiblePage(), message, "load-error");
      }
    } finally {
      if (reading === controller) {
        reading = undefined;
        planPoll();
      }
    }
  }

  async function act(page, control, body, success, onSaved) {
    if (pending) return;
    stopReading();
    page.querySelector(".mission-action-note")?.remove();
    pending = control;
    control.setAttribute("aria-disabled", "true");
    setStatus(page, "Working on it...", "pending");
    updateRun(filmFrom(state));
    try {
      const data = await request(body);
      onSaved?.(data);
      render(data);
      setStatus(page, success, "success");
    } catch (error) {
      const message = error instanceof TypeError || error instanceof SyntaxError
        ? "Couldn't reach Jarvis. Refresh to check whether the change went through." : error.message;
      const owner = control.closest(".mission-card, .mission-agent-card, .mission-style, .mission-run");
      if (owner?.isConnected) {
        setStatus(page);
        const note = element("p", "mission-action-note");
        note.setAttribute("role", "status");
        owner.append(note);
        write(note, message);
      } else {
        setStatus(page, message, "request-error");
      }
    } finally {
      control.removeAttribute("aria-disabled");
      pending = undefined;
      updateRun(filmFrom(state));
      planPoll();
    }
  }

  runButton.addEventListener("click", () => act(missions, runButton, { mission: filmId, action: "run" }, "Pass requested."));
  styleForm.addEventListener("submit", event => {
    event.preventDefault();
    const style = styleBox.value;
    act(missions, styleForm.querySelector("button"), { mission: filmId, action: "style", style }, "Style saved.",
      data => { if (styleBox.value === style) styleBox.value = filmFrom(data)?.style || ""; });
  });
  for (const page of [missions, agents]) page.querySelector("[data-mission-retry]").addEventListener("click", refresh);
  function syncVisibility() {
    if (visiblePage()) refresh();
    else stopReading();
  }
  const observer = new MutationObserver(syncVisibility);
  for (const page of [missions, agents]) observer.observe(page, { attributes: true, attributeFilter: ["hidden"] });
  document.addEventListener("visibilitychange", syncVisibility);
  syncVisibility();
})();
