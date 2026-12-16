/* Road to $10K page. Load as a deferred classic script after app.js. */
(() => {
  "use strict";

  const page = $("road");
  if (!page) return;
  const NS = "http://www.w3.org/2000/svg";
  const svg = (tag, attrs = {}, ...kids) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    node.append(...kids);
    return node;
  };
  const dollars = (cents) => "$" + Math.round(cents / 100).toLocaleString();
  const short = (cents) => (cents >= 100000 ? "$" + cents / 100000 + "K" : dollars(cents));
  const dayText = (iso) => new Date(iso + "T00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

  function ring(v) {
    const R = 92, C = 2 * Math.PI * R, cx = 110, cy = 110;
    const turn = (fraction) => [cx + R * Math.sin(fraction * 2 * Math.PI), cy - R * Math.cos(fraction * 2 * Math.PI)];
    const ticks = v.milestones.map((m) => {
      const f = m.cents / v.goal, [x1, y1] = turn(f);
      const x2 = cx + (R + 12) * Math.sin(f * 2 * Math.PI), y2 = cy - (R + 12) * Math.cos(f * 2 * Math.PI);
      return svg("line", { x1, y1, x2, y2, class: "road-tick" + (m.reached ? " done" : "") });
    });
    const fill = svg("circle", { cx, cy, r: R, class: "road-arc", "stroke-dasharray": `${(v.percent / 100) * C} ${C}`, transform: `rotate(-90 ${cx} ${cy})` });
    const center = svg("text", { x: cx, y: cy - 2, class: "road-ring-pct", "text-anchor": "middle" }, `${v.percent}%`);
    const sub = svg("text", { x: cx, y: cy + 22, class: "road-ring-sub", "text-anchor": "middle" }, `of ${dollars(v.goal)}`);
    $("roadRing").replaceChildren(svg("svg", { viewBox: "-8 -8 236 236", "aria-hidden": "true" },
      svg("circle", { cx, cy, r: R, class: "road-track" }), fill, ...ticks, center, sub));
    $("roadRing").setAttribute("aria-label", `${v.percent} percent of ${dollars(v.goal)}`);
  }

  function chart(v) {
    const W = 640, H = 230, L = 44, B = 28, T = 12, Rr = 12;
    const start = new Date(v.start + "T00:00").getTime(), end = new Date(v.deadline + "T00:00").getTime();
    const x = (iso) => L + ((new Date(iso + "T00:00").getTime() - start) / (end - start)) * (W - L - Rr);
    const y = (cents) => H - B - Math.min(1, cents / v.goal) * (H - B - T);
    const points = v.series.map((p) => `${x(p.date).toFixed(1)},${y(p.cents).toFixed(1)}`);
    const last = v.series[v.series.length - 1];
    const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => svg("g", {},
      svg("line", { x1: L, x2: W - Rr, y1: y(v.goal * f), y2: y(v.goal * f), class: "road-grid" }),
      svg("text", { x: L - 6, y: y(v.goal * f) + 4, class: "road-axis", "text-anchor": "end" }, short(v.goal * f))));
    const area = points.length ? svg("polygon", { class: "road-area", points: `${x(v.start)},${y(0)} ${points.join(" ")} ${x(last.date)},${y(0)}` }) : "";
    $("roadChart").replaceChildren(svg("svg", { viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" },
      ...grid,
      svg("line", { x1: x(v.start), y1: y(0), x2: x(v.deadline), y2: y(v.goal), class: "road-goal-line" }),
      area,
      svg("polyline", { class: "road-line-actual", points: points.join(" ") }),
      svg("circle", { cx: x(last.date), cy: y(last.cents), r: 5, class: "road-dot" }),
      svg("text", { x: L, y: H - 8, class: "road-axis" }, dayText(v.start)),
      svg("text", { x: W - Rr, y: H - 8, class: "road-axis", "text-anchor": "end" }, dayText(v.deadline))));
  }

  const STATUS = { idea: "Not started", started: "Started", earning: "Earning", dropped: "Dropped" };
  function idea(item) {
    const card = element("article", { className: "glass road-idea status-" + item.status });
    const picker = element("select", {}, ...Object.entries(STATUS).map(([k, label]) => element("option", { value: k, textContent: label })));
    picker.value = item.status;
    picker.setAttribute("aria-label", `Status of ${item.name}`);
    picker.addEventListener("change", async () => {
      try { show(await api("/api/road", { idea: item.id, status: picker.value })); } catch (e) { $("roadMove").textContent = e.message; }
    });
    card.append(
      element("header", {}, element("h3", { textContent: item.name }), picker),
      element("p", { textContent: item.why }),
      element("p", { className: "road-reality" }, element("strong", { textContent: "The honest part: " }), item.reality),
      element("p", { className: "road-first" }, element("strong", { textContent: "First step: " }), item.first),
      element("p", { className: "road-dim" }, element("strong", { textContent: "What $10,000 would take: " }), item.ten_k));
    return card;
  }

  function show(v) {
    ring(v);
    $("roadTotal").textContent = dollars(v.total);
    $("roadStatus").textContent = v.total === 0
      ? `Nothing logged yet. A straight line would have you at ${dollars(v.on_track)} today.`
      : v.status === "on" ? `Ahead of a straight line by ${dollars(v.gap)}.` : `${dollars(v.gap)} behind a straight line.`;
    $("roadNeed").textContent = `${v.days_left} days left. About ${dollars(v.per_month_needed)} a month from here reaches the goal.`
      + (v.projected !== null && v.total ? ` At your pace so far you would end near ${dollars(v.projected)}.` : "");
    $("roadSources").textContent = `Counted: ${dollars(v.sources.missions)} from Revenue entries and ${dollars(v.sources.income)} from income and tips you logged.`;
    $("roadMove").textContent = v.move;
    chart(v);
    $("roadSteps").replaceChildren(...v.milestones.map((m) => element("li", {
      className: m.reached ? "done" : m.cents === v.next_mark ? "next" : "",
      textContent: `${short(m.cents)}${m.reached ? ` · ${dayText(m.reached)}` : m.cents === v.next_mark ? " · next" : ""}`,
    })));
    $("roadIdeas").replaceChildren(...v.ideas.map(idea));
    $("roadAvoid").replaceChildren(...v.avoid.map((t) => element("li", { textContent: t })));
  }

  async function load() {
    try { show(await api("/api/road")); } catch (e) { $("roadMove").textContent = "Couldn’t load your road."; }
  }
  page.querySelector("[data-tab-link]").addEventListener("click", (e) => { e.preventDefault(); openPage("funds"); });
  document.addEventListener("jarvis:page", (e) => { if (e.detail === "road") load(); });
  if (currentPage === "road") load();
})();
