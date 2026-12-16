// Home: the trip fund, the tip jar, the posting streak and one thing to do next. Everything shown here is
// plain records from the server; nothing on this page uses AI.
(() => {
  "use strict";

  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let view = null, at = 0, shown = 0, said = "", undo = false;

  const cash = (cents) => "$" + (cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });

  // The big number rolls up to its value, like the dashboards this look comes from.
  function roll(node, to) {
    const from = shown;
    shown = to;
    if (reduce.matches || from === to || document.hidden) { node.textContent = cash(to); return; }
    const start = performance.now();
    const step = (now) => {
      const progress = Math.min(1, (now - start) / 700);
      node.textContent = cash(Math.round(from + (to - from) * (1 - (1 - progress) ** 3)));
      if (progress < 1 && shown === to) requestAnimationFrame(step); else node.textContent = cash(shown);
    };
    requestAnimationFrame(step);
  }

  function paintGoal() {
    const { goal, tips, quick, into } = view;
    $("homeGoalName").textContent = goal ? goal.name : "Savings goal";
    if (goal) {
      roll($("homeSaved"), goal.saved_cents);
      const left = Math.max(0, goal.target_cents - goal.saved_cents);
      $("homeOf").textContent = `of ${cash(goal.target_cents)} · ${left ? cash(left) + " to go" : "you are there"}`;
      $("homeBar").value = goal.percent;
    } else {
      $("homeSaved").textContent = "—";
      $("homeOf").textContent = "Add a savings goal in My Money.";
      $("homeBar").value = 0;
    }
    $("homeQuick").replaceChildren(...quick.map((dollars) => element("button", {
      type: "button", textContent: "+$" + dollars, onclick: () => act({ action: "tip", amount: String(dollars) }),
      title: `Log a $${dollars} tip` + (into ? ` into ${into}` : ""),
    })));
    $("homeTipNote").textContent = tips.week_cents
      ? `${cash(tips.week_cents)} in tips this week`
        + (tips.moved_cents ? ` · ${cash(tips.moved_cents)} put toward ${goal?.name ?? "the goal"}` : "")
      : "No tips logged this week.";
  }

  function paintNext() {
    const list = view.steps;
    const step = list[at % Math.max(1, list.length)];
    $("nextTitle").textContent = step ? step.title : "You are all caught up, sir.";
    $("nextWhy").textContent = step ? step.why : "Nothing needs you right now.";
    $("nextGo").hidden = !step;
    if (step) $("nextGo").textContent = step.button;
    $("nextSkip").hidden = list.length < 2;
    $("nextSkip").textContent = `Not now · ${at % Math.max(1, list.length) + 1} of ${list.length}`;
  }

  function paintStreak() {
    const { days, today, week } = view.streak;
    $("streakDays").textContent = days;
    $("streakWords").textContent = (days === 1 ? "day posting streak" : "day posting streak")
      + (days && !today ? " · post today to keep it" : "");
    $("streakDots").replaceChildren(...week.map(({ day, posted }) => element("li", {
      textContent: day, className: posted ? "on" : "" })));
  }

  // The planets on the atlas are shortcuts to the pages, each with one live fact.
  function paintPlanets() {
    const goal = view.goal;
    window.jarvisCosmos?.setPlaces({
      Mercury: { label: "Needs you", page: "needs", note: $("needsSummaryCount").textContent },
      Venus: { label: "My Money", page: "money", note: goal ? `${cash(goal.saved_cents)} of ${cash(goal.target_cents)} for ${goal.name}` : "" },
      Earth: { label: "About me", page: "me", note: $("deckFacts").textContent + " things remembered" },
      Mars: { label: "Clips", page: "clips", note: "Your highlight cards" },
      Jupiter: { label: "Missions", page: "missions", note: "Your agent teams" },
      Saturn: { label: "Research", page: "research", note: "What Jarvis is studying" },
      Uranus: { label: "Board", page: "board", note: "The weekly board" },
      Neptune: { label: "Social accounts", page: "social", note: view.videos ? `${view.videos} videos waiting` : "Accounts and posts" },
    });
  }

  function paint() {
    paintPlanets();
    paintGoal();
    paintNext();
    paintStreak();
    $("homeSaid").textContent = said;
    $("homeUndo").hidden = !undo;
  }

  async function load() {
    try {
      view = await api("/api/home");
      paint();
    } catch { /* the page keeps what it showed */ }
  }

  async function act(body) {
    try {
      const result = await api("/api/home", body);
      view = result;
      said = result.said;
      undo = result.undo;
      // After a tip, the next thing to do is putting it toward the goal.
      at = body.action === "tip" ? Math.max(0, result.steps.findIndex((step) => step.kind === "move")) : 0;
      paint();
      window.jarvisUiSound?.play("success");
      document.dispatchEvent(new CustomEvent("jarvis:money"));
    } catch (error) { notice(error.message); }
  }

  $("homeTipForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const amount = $("homeTipAmount").value.trim();
    if (!amount) return;
    await act({ action: "tip", amount });
    $("homeTipAmount").value = "";
  });
  $("homeUndo").addEventListener("click", () => act({ action: "undo" }));
  $("nextSkip").addEventListener("click", () => { at += 1; paintNext(); });
  $("nextGo").addEventListener("click", () => {
    const step = view.steps[at % view.steps.length];
    if (!step) return;
    if (step.kind === "move") act({ action: "move" });
    else if (step.kind === "post") window.jarvisReview?.open();
    else openPage(step.page);
  });

  document.addEventListener("jarvis:page", (event) => { if (event.detail === "talk") load(); });
  document.addEventListener("jarvis:state", () => { if (currentPage === "talk") load(); });
  setInterval(() => { if (!document.hidden && currentPage === "talk") load(); }, 60000);
  load();
})();
