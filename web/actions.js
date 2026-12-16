(() => {
  "use strict";

  const group = $("approvalQueue");
  const list = $("approvalList");
  const cards = new Map();
  const inline = new Map();
  const drafts = new Map();
  const pending = new Set();
  const errors = new Map();
  let accounts = [];
  let queueIds = [];
  let queue = Promise.resolve();
  let timer;
  const titles = { email: "Email", calendar: "Calendar", power: "PC power" };
  const icons = { email: "mail", calendar: "calendar", power: "bolt" };
  const labels = {
    email: "Send email", add: "Add to calendar", move: "Move event", cancel: "Cancel event",
    shutdown: "Shut down", restart: "Restart", sleep: "Sleep",
  };
  const statuses = { waiting: "Waiting", doing: "In progress", done: "Done", failed: "Failed", dismissed: "Dismissed" };

  function mark(kind) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const use = document.createElementNS(svg.namespaceURI, "use");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    use.setAttribute("href", "#i-" + icons[kind]);
    svg.append(use);
    return element("span", { className: "tile-icon" }, svg);
  }

  function emailDetails(card, editable) {
    const fields = editable ? { ...card.fields, ...drafts.get(card.id) } : card.fields;
    const details = element("div", { className: "approval-fields" });
    for (const [key, label] of [["to", "To"], ["from", "From"], ["subject", "Subject"], ["body", "Message"]]) {
      const value = fields[key] || "";
      const field = element("label", { className: "approval-field approval-" + key },
        element("span", { textContent: label }));
      if (!editable || (key === "from" && accounts.length < 2)) {
        const readOnly = element("div", { className: field.className }, field.firstChild,
          element("p", { textContent: value }));
        details.append(readOnly);
        continue;
      }
      let control;
      if (key === "from") {
        control = element("select");
        control.setAttribute("aria-label", label);
        for (const address of new Set([value, ...accounts])) {
          control.append(element("option", {
            textContent: address, disabled: !accounts.includes(address),
          }));
        }
      } else if (key === "body") {
        control = element("textarea", { rows: 4 });
      } else {
        control = element("input", { type: "text", spellcheck: key !== "to" });
        if (key === "to") control.inputMode = "email";
      }
      control.value = value;
      control.dataset.approvalField = key;
      control.addEventListener("input", () => {
        drafts.set(card.id, { ...drafts.get(card.id), [key]: control.value });
        const copies = [list, ...inline.keys()];
        for (const copy of copies) {
          for (const view of copy.children) {
            if (view.dataset.approvalId !== card.id) continue;
            const other = view.querySelector(`[data-approval-field="${key}"]`);
            if (other && other !== control) other.value = control.value;
          }
        }
      });
      field.append(control);
      details.append(field);
    }
    return details;
  }

  function paint(node, card) {
    const busy = pending.has(card.id);
    const editable = card.status === "waiting";
    const error = errors.get(card.id) || card.error;
    const signature = JSON.stringify([card, busy, error, card.kind === "email" && accounts]);
    if (node.signature === signature) return;
    node.signature = signature;
    const focused = node.contains(document.activeElement) ? document.activeElement : null;
    const status = element("span", {
      className: "approval-state", textContent: busy && editable ? "Submitting…" : statuses[card.status],
    });
    const header = element("header", { className: "approval-head" }, mark(card.kind),
      element("h3", { textContent: titles[card.kind] }), status);
    node.dataset.status = card.status;
    node.replaceChildren(header);
    if (card.kind === "email") node.append(emailDetails(card, editable));
    else node.append(element("p", { className: "approval-summary", textContent: card.summary }));

    if (card.kind === "power" && editable) {
      const note = card.fields.op === "sleep" ? "The PC goes to sleep as soon as you tap."
        : "Starts one minute after you tap. Say ‘cancel the shutdown’ to stop it.";
      node.append(element("p", { className: "approval-note", textContent: note }));
    }
    if (card.warning) node.append(element("p", { className: "approval-warning", textContent: card.warning }));
    if (error) node.append(element("p", { className: "approval-warning", textContent: error }));
    if (editable) {
      const buttons = element("div", { className: "approval-buttons" });
      for (const [action, label] of [
        ["approve", labels[card.kind === "email" ? "email" : card.fields.op]],
        ["dismiss", "No thanks"],
      ]) {
        const button = element("button", {
          type: "button", className: action === "approve" ? "primary" : "", textContent: label,
        });
        button.dataset.approvalButton = action;
        if (busy) button.setAttribute("aria-disabled", "true");
        button.addEventListener("click", () => submit(card.id, action));
        buttons.append(button);
      }
      node.append(buttons);
    }
    if (focused) {
      const key = focused.dataset.approvalField;
      const action = focused.dataset.approvalButton;
      const target = key ? node.querySelector(`[data-approval-field="${key}"]`)
        : node.querySelector(`[data-approval-button="${action}"]`);
      (target || node).focus({ preventScroll: true });
    }
  }

  function show(container, items) {
    const existing = new Map(Array.from(container.children, (node) => [node.dataset.approvalId, node]));
    let next = container.firstChild;
    for (const card of items) {
      const node = existing.get(card.id) || element("article", {
        className: "glass approval-card", tabIndex: -1,
      });
      node.dataset.approvalId = card.id;
      paint(node, card);
      if (node !== next) {
        const focused = node.contains(document.activeElement) ? document.activeElement : null;
        container.insertBefore(node, next);
        focused?.focus({ preventScroll: true });
      }
      next = node.nextSibling;
      existing.delete(card.id);
    }
    for (const node of existing.values()) {
      if (node.contains(document.activeElement)) $("needsHeading").focus({ preventScroll: true });
      node.remove();
    }
  }

  function render() {
    for (const container of inline.keys()) {
      if (!container.isConnected) inline.delete(container);
    }
    const items = [...cards.values()];
    const visible = queueIds.map((id) => cards.get(id));
    show(list, visible);
    for (const [container, ids] of inline) {
      show(container, ids.map((id) => cards.get(id)).filter(Boolean));
    }
    group.hidden = !visible.length;
    document.dispatchEvent(new CustomEvent("jarvis:waiting-actions", {
      detail: items.filter((card) => card.status === "waiting").length,
    }));
  }

  function update(data) {
    accounts = data.accounts;
    queueIds = data.actions.map((card) => card.id);
    const ids = new Set(queueIds);
    const attached = new Set([...inline.values()].flat());
    // Keep resolved cards attached to their replies after they leave the recent queue.
    const previous = [...cards.values()];
    cards.clear();
    for (const card of data.actions) {
      cards.set(card.id, card);
      if (card.status !== "waiting") {
        drafts.delete(card.id);
        errors.delete(card.id);
      }
    }
    for (const card of previous) {
      if (ids.has(card.id)) continue;
      drafts.delete(card.id);
      errors.delete(card.id);
      if (attached.has(card.id)) {
        if (card.status === "waiting" || card.status === "doing") {
          cards.set(card.id, { ...card, status: "dismissed" });
        } else {
          cards.set(card.id, card);
        }
      }
    }
    render();
  }

  function enqueue(task) {
    queue = queue.then(async () => {
      clearTimeout(timer);
      await task();
      if ([...cards.values()].some((card) => card.status === "doing")) {
        timer = setTimeout(refresh, 2500);
      }
    });
  }

  function refresh() {
    enqueue(async () => {
      try { update(await api("/api/actions")); }
      catch (error) { $("approvalAnnouncement").textContent = error.message; }
    });
  }

  function submit(id, action) {
    if (pending.has(id) || cards.get(id)?.status !== "waiting") return;
    const kind = cards.get(id).kind;
    const body = { id, action };
    const edited = drafts.get(id);
    if (action === "approve" && edited && kind === "email") body.fields = { ...edited };
    pending.add(id);
    errors.delete(id);
    render();
    enqueue(async () => {
      try {
        const data = await api("/api/actions", body);
        pending.delete(id);
        update(data);
        const result = cards.get(id) || { kind, status: "dismissed" };
        $("approvalAnnouncement").textContent = `${titles[result.kind]} · ${statuses[result.status]}`;
      } catch (error) {
        pending.delete(id);
        errors.set(id, error.message);
        $("approvalAnnouncement").textContent = error.message;
        render();
        refresh();
      }
    });
  }

  window.jarvisApprovals = {
    attach(reply, items) {
      if (!items?.length) return;
      const container = element("section", { className: "approval-inline approval-list" });
      container.setAttribute("aria-label", "Actions from this reply");
      reply.after(container);
      inline.set(container, items.map((card) => card.id));
      for (const card of items) {
        if (!cards.has(card.id)) {
          cards.set(card.id, card);
          queueIds.unshift(card.id);
        }
      }
      render();
      container.firstElementChild?.scrollIntoView({ block: "start" });
      refresh();
    },
  };
  document.addEventListener("jarvis:page", ({ detail }) => {
    if (detail === "needs" || detail === "talk") refresh();
  });
  window.addEventListener("focus", refresh);
  refresh();
})();
