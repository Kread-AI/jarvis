/* Autopilot page. Load as a deferred classic script after app.js. */
(() => {
  "use strict";

  const page = $("pilot");
  if (!page) return;
  let timer;

  const fill = (id, items, make) => $(id).replaceChildren(...items.map(make));
  const line = (text, className = "") => element("li", { textContent: text, className });
  const num = (n) => Number(n).toLocaleString();
  const when = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
  };

  // Anything Jarvis did since the owner last pressed "Got it".
  const SEEN = "jarvis.pilot.seen";
  const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
  function welcome(log) {
    const since = localStorage.getItem(SEEN) || "";
    const news = since ? log.filter((e) => e.at > since) : [];
    $("pilotBack").hidden = !news.length;
    fill("pilotBackList", news.slice(0, 12), (e) => line(`${when(e.at)}  ${e.text}`));
    if (!since) localStorage.setItem(SEEN, stamp());
  }
  $("pilotBackOk").addEventListener("click", () => {
    localStorage.setItem(SEEN, stamp());
    $("pilotBack").hidden = true;
  });

  function show(v) {
    welcome(v.log);
    $("pilotSwitchText").textContent = v.paused
      ? "Paused. Jarvis is not cutting clips or sending anything to TikTok until you resume."
      : "Running. Jarvis cuts clips and sends them to your TikTok inbox. Nothing goes public without your tap.";
    const toggle = $("pilotToggle");
    toggle.textContent = v.paused ? "Resume" : "Pause everything";
    toggle.classList.toggle("is-paused", v.paused);
    toggle.dataset.action = v.paused ? "resume" : "pause";

    fill("pilotLevels", v.town.levels, (l) => {
      const choice = element("label", { className: "pilot-level" + (v.town.level === l.id ? " on" : "") });
      const radio = element("input", { type: "radio", name: "pilotLevel", value: l.id, checked: v.town.level === l.id });
      radio.addEventListener("change", () => act("town", { level: l.id }));
      choice.append(radio, element("strong", { textContent: l.label }), element("span", { textContent: l.blurb }));
      return choice;
    });
    $("pilotIdeas").checked = v.town.ideas;
    $("pilotPlanFill").style.width = `${Math.min(100, v.town.plan.percent)}%`;
    $("pilotPlan").textContent = v.town.plan.label
      ? `Claude plan: ${v.town.plan.percent}% used (${v.town.plan.label.toLowerCase()}). Background work moves to the small model at 70% and waits at 90%.`
      : "Claude plan: no reading yet. It appears after your next Claude chat.";
    fill("pilotSchedule", v.town.schedule, (s) => line(`${s.home}: ${s.what}. ${s.when}.`));

    $("pilotGoal").textContent = `${v.today} of ${v.goal} clips`;
    fill("pilotBars", v.bars, (b) => {
      const bar = element("div", { className: "pilot-bar" + (b.hit ? " hit" : "") });
      bar.style.setProperty("--h", `${Math.min(100, (b.count / Math.max(1, v.goal)) * 100)}%`);
      bar.append(element("span", { textContent: b.day }));
      return bar;
    });
    $("pilotStreak").textContent = v.streak.now
      ? `${v.streak.now} day${v.streak.now === 1 ? "" : "s"} in a row at your goal. Best: ${v.streak.best}.`
      : `No streak yet. Best so far: ${v.streak.best} day${v.streak.best === 1 ? "" : "s"}.`;

    const p = v.pace;
    if (p) {
      $("pilotPace").textContent = `${num(p.followers)} of ${num(p.goal)}`;
      $("pilotTrack").style.width = `${Math.min(100, (p.followers / p.goal) * 100)}%`;
      $("pilotPaceText").textContent = p.per_day === null ? `${v.pace_name}: Jarvis needs a second day of numbers to work out your pace.`
        : p.per_day > 0 ? `${v.pace_name}: about ${p.per_day} new followers a day. At that pace, ${num(p.goal)} lands around ${new Date(p.eta + "T00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })}.`
          : `${v.pace_name}: followers are flat lately, so there is no date to guess.`;
    } else {
      $("pilotPace").textContent = "No account yet";
      $("pilotPaceText").textContent = "Add your TikTok on the Social page.";
    }

    const w = v.week;
    fill("pilotWeek", [`${w.made} clips cut`, `${w.sent} sent to TikTok`, `${w.followers >= 0 ? "+" : ""}${w.followers} followers`, `${num(w.views)} new views`], (t) => line(t));

    fill("pilotWork", v.working.lines, (t) => line(t));
    fill("pilotTop", v.working.top, (t) => {
      const item = element("li", {});
      item.append(element("a", { href: t.url || "#", target: "_blank", rel: "noopener", textContent: t.title }),
        element("span", { className: "pilot-meta", textContent: ` ${num(t.views)} views, ${num(t.likes)} likes` }));
      return item;
    });

    fill("pilotHealth", v.health, (h) => {
      const item = line(`${h.ok ? "OK" : "Check"}: ${h.label}, ${h.detail}.${!h.ok && h.fix ? " " + h.fix : ""}`, h.ok ? "pilot-ok" : "pilot-bad");
      return item;
    });

    fill("pilotLog", v.log.length ? v.log : [{ at: "", text: "Nothing yet. Things Jarvis does on its own will be listed here." }],
      (e) => line(e.at ? `${when(e.at)}  ${e.text}` : e.text));
  }

  async function load() {
    try { show(await api("/api/pilot")); } catch (e) { $("pilotSwitchText").textContent = "Couldn’t load Autopilot."; }
  }

  async function act(action, extra = {}) {
    try { show(await api("/api/pilot", { action, ...extra })); } catch (e) { $("pilotSwitchText").textContent = e.message; }
  }

  $("pilotToggle").addEventListener("click", (e) => act(e.currentTarget.dataset.action || "pause"));
  $("pilotIdeas").addEventListener("change", (e) => act("town", { ideas: e.target.checked }));
  $("pilotBackup").addEventListener("click", () => act("backup"));
  const start = () => { load(); clearInterval(timer); timer = setInterval(() => { if (!document.hidden) load(); }, 30000); };
  document.addEventListener("jarvis:page", (e) => { if (e.detail === "pilot") start(); else clearInterval(timer); });
  if (currentPage === "pilot") start();
})();
