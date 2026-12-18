/* Services page. Load as a deferred classic script after app.js. */
(() => {
  "use strict";

  const page = $("services");
  if (!page) return;

  async function act(body, msg) {
    try { show(await api("/api/services", body)); } catch (e) { (msg || $("servicesMsg")).textContent = e.message; }
  }

  function card(o, statuses) {
    const msg = element("p", { className: "svc-dim", role: "status" });
    const status = element("select", {}, ...statuses.map((s) => element("option", { value: s.id, textContent: s.label })));
    status.value = o.status;
    status.setAttribute("aria-label", `Status of ${o.name}`);
    status.addEventListener("change", () => act({ action: "status", offer: o.id, status: status.value }, msg));

    let price;
    if (o.price_from_pitch) {
      const link = element("a", { href: "#pitch", textContent: "Change it in the Pitch desk (Your offer)." });
      link.addEventListener("click", (e) => { e.preventDefault(); openPage("pitch"); });
      price = element("p", { className: "svc-price" }, element("strong", { textContent: "Price: " }), o.price || "not set yet. ", link);
    } else {
      const input = element("input", { type: "text", maxLength: 80, value: o.price, placeholder: "Leave empty until you decide" });
      input.setAttribute("aria-label", `Price for ${o.name}`);
      input.addEventListener("change", () => act({ action: "price", offer: o.id, price: input.value }, msg));
      price = element("label", { className: "svc-price" }, "Price ", input);
    }
    const hint = element("p", { className: "svc-dim" }, element("strong", { textContent: "Start low: " }), o.suggested, " ");
    if (!o.price_from_pitch && !o.price) {
      const use = element("button", { type: "button", className: "svc-button", textContent: "Use " + o.suggested_price });
      use.addEventListener("click", () => act({ action: "price", offer: o.id, price: o.suggested_price }, msg));
      hint.append(use);
    }

    const steps = o.steps.map((s) => {
      const box = element("input", { type: "checkbox", checked: s.done });
      box.addEventListener("change", () => act({ action: "tick", offer: o.id, step: s.id, on: box.checked }, msg));
      return element("li", {}, element("label", {}, box, " ", s.text));
    });

    const terms = element("textarea", { rows: 12, readOnly: true, value: o.terms, className: "svc-terms" });
    terms.setAttribute("aria-label", `Terms for ${o.name}`);
    const copy = element("button", { type: "button", className: "svc-button", textContent: "Copy terms" });
    copy.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(o.terms); msg.textContent = "Copied. Read it, edit it, and send it yourself."; } catch { terms.select(); msg.textContent = "Press Ctrl+C to copy."; }
    });

    return element("article", { className: "glass svc-card" },
      element("div", { className: "svc-head" }, element("h2", { textContent: o.name }), status),
      element("p", { textContent: o.line }),
      element("ul", { className: "svc-includes" }, ...o.includes.map((t) => element("li", { textContent: t }))),
      price, hint,
      element("p", { className: "svc-next" }, element("strong", { textContent: `Next (${o.done} of ${o.total} done): ` }), o.next),
      element("ol", { className: "svc-steps", "aria-label": `Delivery checklist for ${o.name}` }, ...steps),
      element("details", {}, element("summary", { textContent: "Terms to send" }), terms, copy),
      element("p", { className: "svc-dim" }, element("strong", { textContent: "Honest numbers: " }), o.reality),
      element("p", { className: "svc-dim" }, element("strong", { textContent: "Smallest first step: " }), o.first),
      msg);
  }

  function show(v) {
    $("servicesMsg").textContent = "";
    $("servicesList").replaceChildren(...v.offers.map((o) => card(o, v.statuses)));
  }

  page.querySelector("[data-tab-link]")?.addEventListener("click", (e) => { e.preventDefault(); openPage("funds"); });
  const load = async () => { try { show(await api("/api/services")); } catch { $("servicesMsg").textContent = "Couldn’t load Services."; } };
  document.addEventListener("jarvis:page", (e) => { if (e.detail === "services") load(); });
  if (currentPage === "services") load();
})();
