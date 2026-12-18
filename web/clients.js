/* Clients page. Load as a deferred classic script after app.js. */
(() => {
  "use strict";

  const page = $("clients");
  if (!page) return;
  const dollars = (cents) => "$" + (cents / 100).toLocaleString(undefined, { maximumFractionDigits: 0 });
  const dayText = (iso) => new Date(iso + "T00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });
  let view = null;

  async function act(body, msg) {
    try {
      const v = await api("/api/clients", body);
      show(v);
      if (v.invoice) {  // a page to read and send yourself
        const link = element("a", { href: URL.createObjectURL(new Blob([v.invoice.html], { type: "text/html" })), download: v.invoice.name });
        document.body.append(link); link.click(); link.remove();
        (msg || $("clMsg")).textContent = `Saved ${v.invoice.name}. Open it, check it, and send it yourself.`;
      }
    } catch (e) { (msg || $("clMsg")).textContent = e.message; }
  }

  function card(c) {
    const msg = element("p", { className: "cl-dim", role: "status" });
    const status = element("select", {}, ...view.statuses.map((s) => element("option", { value: s.id, textContent: s.label })));
    status.value = c.status;
    status.setAttribute("aria-label", `Status of ${c.name}`);
    status.addEventListener("change", () => act({ action: "update", id: c.id, status: status.value }, msg));

    const buttons = [];
    if (c.owed) {
      const plus = element("button", { type: "button", className: "cl-button", textContent: "I delivered a clip" });
      plus.addEventListener("click", () => act({ action: "deliver", id: c.id, count: 1 }, msg));
      buttons.push(plus);
    }
    const paid = element("button", { type: "button", className: "cl-button primary", textContent: "Mark paid" });
    paid.addEventListener("click", () => { if (confirm(`Has ${c.name} paid ${c.price_text}? This adds it to Revenue.`)) act({ action: "paid", id: c.id }, msg); });
    const invoice = element("button", { type: "button", className: "cl-button", textContent: "Make invoice" });
    invoice.addEventListener("click", () => act({ action: "invoice", id: c.id }, msg));
    buttons.push(paid, invoice);

    const review = element("select", {}, element("option", { value: "none", textContent: "Review: not asked" }),
      element("option", { value: "asked", textContent: "Review: asked" }), element("option", { value: "received", textContent: "Review: received" }));
    review.value = c.testimonial;
    review.setAttribute("aria-label", `Review from ${c.name}`);
    review.addEventListener("change", () => act({ action: "update", id: c.id, testimonial: review.value }, msg));

    const notes = element("textarea", { rows: 2, maxLength: 400, value: c.notes, placeholder: "Notes: what they like, what to avoid" });
    notes.setAttribute("aria-label", `Notes about ${c.name}`);
    notes.addEventListener("change", () => act({ action: "update", id: c.id, notes: notes.value }, msg));

    const remove = element("button", { type: "button", className: "cl-link", textContent: "Remove" });
    remove.addEventListener("click", () => { if (confirm(`Remove ${c.name}? Payments already in Revenue stay.`)) act({ action: "remove", id: c.id }, msg); });

    const renew = c.renews_in === null ? "" : c.late ? `Renewal was due ${dayText(c.renews)}.` : c.renews_in === 0 ? "Renews today." : `Renews ${dayText(c.renews)} (in ${c.renews_in} days).`;
    const delivery = c.owed ? `${c.delivered} of ${c.owed} clips delivered this month.` : "";
    return element("article", { className: "glass cl-card" + (c.late ? " late" : "") },
      element("div", { className: "cl-head" }, element("div", {}, element("h3", { textContent: c.name }),
        element("p", { className: "cl-dim", textContent: [c.offer_name, c.plan, c.price_text].filter(Boolean).join(" · ") })), status),
      element("p", { textContent: [delivery, renew, c.paid_on ? `Last paid ${dayText(c.paid_on)}.` : ""].filter(Boolean).join(" ") }),
      element("div", { className: "cl-row" }, ...buttons, review), notes,
      element("div", { className: "cl-foot-row" }, remove), msg);
  }

  function show(v) {
    view = v;
    $("clNext").textContent = v.next;
    const t = v.totals;
    $("clTotals").replaceChildren(...[["Paying clients", t.active], ["On a free trial", t.trials], ["Monthly income", dollars(t.mrr_cents)],
      ["Renewing soon", t.renewing_soon.length]].map(([k, val]) => element("div", {}, element("dt", { textContent: k }), element("dd", { textContent: String(val) }))));
    if (!$("clOffer").options.length) $("clOffer").replaceChildren(...v.offers.map((o) => element("option", { value: o.id, textContent: o.name })));
    if (!$("clPayForm").contains(document.activeElement)) $("clPayLink").value = v.pay_link;
    $("clList").replaceChildren(...(v.clients.length ? v.clients.map(card) : [element("p", { className: "cl-dim", textContent: "No clients yet." })]));
  }

  $("clAdd").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("clMsg").textContent = "";
    const body = { action: "add", name: $("clName").value, offer: $("clOffer").value, plan: $("clPlan").value, amount: $("clAmount").value || "0",
      billing: $("clBilling").value, owed: $("clOwed").value || 0 };
    try { show(await api("/api/clients", body)); e.target.reset(); $("clMsg").textContent = "Added."; } catch (err) { $("clMsg").textContent = err.message; }
  });
  $("clPayForm").addEventListener("submit", (e) => { e.preventDefault(); act({ action: "paylink", link: $("clPayLink").value }); });
  page.querySelector("[data-tab-link]").addEventListener("click", (e) => { e.preventDefault(); openPage("funds"); });

  const load = async () => { try { show(await api("/api/clients")); } catch { $("clNext").textContent = "Couldn’t load Clients."; } };
  document.addEventListener("jarvis:page", (e) => { if (e.detail === "clients") load(); });
  if (currentPage === "clients") load();
})();
