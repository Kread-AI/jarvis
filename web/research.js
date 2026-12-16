/* Research screen. Load as a deferred classic script after app.js. */
(() => {
  "use strict";

  const screen = $("research");
  if (!screen) return;

  const path = "/api/research";
  const pollDelay = 4000;
  const daily = $("researchDaily");
  const run = $("researchNow");
  const reload = $("researchReload");
  const entryTemplate = $("researchEntry");
  const number = new Intl.NumberFormat();
  const topicLabels = new Map([
    ["films", "AI Short Films"], ["roblox", "Roblox Games"], ["fba", "Amazon FBA"]
  ]);
  const noteLabels = new Map([
    ["summary", "Summary"], ["trends", "Trends"], ["checked", "Checked"], ["findings", "Findings"]
  ]);
  const collectorStates = new Map([
    ["running", ["Collecting transcripts", "active"]],
    ["waiting", ["Waiting on YouTube", "wait"]],
    ["done", ["Done for today", "ok"]],
    ["idle", ["No videos queued", "quiet"]],
    ["stopped", ["Collecting has stopped", "wait"]],
    ["never", ["Waiting for the first collection", "quiet"]]
  ]);
  const renderedLists = new Map();
  const renderedDates = new Map();
  const openVideos = new Set();
  let snapshot;
  let pendingAction;
  let poll;
  let requestVersion = 0;
  let loadFailed = false;

  const visible = () => !screen.hidden && !document.hidden;
  const list = (value) => Array.isArray(value) ? value : [];
  const count = (value) => Number.isFinite(value) ? number.format(value) : "—";

  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  function status(node, label, tone = "quiet") {
    setText(node, label);
    node.dataset.tone = tone;
  }

  function timestamp(raw) {
    const validShape = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})?)?$/;
    if (!validShape.test(raw)) return element("span", { textContent: raw });
    const withTime = raw.length > 10;
    const iso = raw.replace(" ", "T");
    const parsed = new Date(withTime ? iso : iso + "T00:00");
    if (Number.isNaN(parsed.getTime())) return element("span", { textContent: raw });
    const format = { month: "short", day: "numeric" };
    if (parsed.getFullYear() !== new Date().getFullYear()) format.year = "numeric";
    if (withTime) Object.assign(format, { hour: "numeric", minute: "2-digit" });
    return element("time", { dateTime: iso, textContent: parsed.toLocaleString(undefined, format) });
  }

  function dateLine(id, label, value) {
    const line = $(id);
    line.hidden = !value;
    if (renderedDates.get(id) === value) return;
    if (value) line.replaceChildren(label + " ", timestamp(value));
    else line.replaceChildren();
    renderedDates.set(id, value);
  }

  function message(id, text) {
    const node = $(id);
    setText(node, text || "");
    node.hidden = !text;
  }

  function countLabel(value, singular, plural) {
    return count(value) + " " + (value === 1 ? singular : plural);
  }

  // Leave unchanged lists in place so polling preserves focus and open disclosures.
  function renderList(id, model, makeNodes) {
    const signature = JSON.stringify(model);
    if (renderedLists.get(id) === signature) return;
    $(id).replaceChildren(...makeNodes(model));
    renderedLists.set(id, signature);
  }

  function link(title, rawUrl) {
    const label = typeof title === "string" && title ? title : rawUrl || "Source";
    let url;
    try {
      url = new URL(rawUrl);
    } catch {
      return element("span", { textContent: label });
    }
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) {
      return element("span", { textContent: label });
    }
    const ns = "http://www.w3.org/2000/svg";
    const icon = document.createElementNS(ns, "svg");
    icon.classList.add("icon");
    icon.setAttribute("aria-hidden", "true");
    const use = document.createElementNS(ns, "use");
    use.setAttribute("href", "#i-research-external");
    icon.append(use);
    return element("a", {
      className: "research-link", href: url.href, target: "_blank", rel: "noopener noreferrer"
    }, element("span", { textContent: label }), icon);
  }

  function findingRow(finding) {
    const row = element("li", {}, element("p", { className: "research-copy", textContent: finding.text }));
    const sources = list(finding.sources);
    if (sources.length) {
      row.append(element("p", { className: "research-source-label", textContent: "Sources" }),
        element("ul", { className: "research-sources" }, ...sources.map((source) =>
          element("li", {}, link(source.title, source.url)))));
    }
    return row;
  }

  function beliefRow({ belief, topicName }) {
    const kind = belief.kind === "video" ? "Video idea" : belief.kind === "fact" ? "Fact" : "";
    const labels = [topicName, kind].filter(Boolean);
    const meta = element("p", { className: "research-meta", textContent: labels.join(" · ") });
    if (belief.checked) {
      meta.append(meta.hasChildNodes() ? " · Checked " : "Checked ", timestamp(belief.checked));
    }

    const row = element("li", {}, element("p", { className: "research-brain-belief-text", textContent: belief.text }));
    if (belief.score) row.append(element("p", { className: "research-brain-score", textContent: belief.score }));
    if (belief.why) row.append(element("p", { className: "research-copy", textContent: belief.why }));
    if (meta.hasChildNodes()) row.append(meta);

    const sources = list(belief.sources);
    if (sources.length) {
      row.append(element("ul", { className: "research-sources" }, ...sources.map((source) =>
        element("li", {}, link(source.title, source.url)))));
    }

    return row;
  }

  function renderBrain(brain, nameOf) {
    $("researchBrain").hidden = !brain;
    if (!brain) return;

    const test = brain.testing;
    const hasProgress = Boolean(test && Number.isFinite(test.counted) && Number.isFinite(test.needed) && test.needed > 0);
    $("researchBrainProgress").hidden = !test || !(hasProgress || test.since);
    $("researchBrainMeter").hidden = !hasProgress;
    if (hasProgress) {
      const meter = $("researchBrainMeter");
      meter.max = test.needed;
      meter.value = test.counted;
    }
    message("researchBrainCounted", hasProgress ? count(test.counted) + " of " + count(test.needed) + " videos counted" : "");
    dateLine("researchBrainSince", "Started", test?.since);
    message("researchBrainTestText", test?.text);
    message("researchBrainWaiting", test ? "" : brain.waiting_for || "Jarvis has no video test running.");

    const works = list(brain.works);
    const backed = list(brain.backed);
    const unsure = list(brain.unsure);
    const dropped = list(brain.dropped);
    $("researchBrainWorksEmpty").hidden = Boolean(works.length);
    $("researchBrainSpotlight").hidden = !works.length;
    $("researchBrainWorks").hidden = !works.length;
    message("researchBrainWorksText", works[0]?.text);
    message("researchBrainWorksScore", works[0]?.score);
    message("researchBrainUnchecked", brain.unchecked > 0
      ? countLabel(brain.unchecked, "finding", "findings") + " awaiting Jarvis’s check" : "");
    $("researchBrainBeliefs").hidden = !(backed.length || unsure.length || dropped.length);

    const groups = [["Works", works], ["Backed", backed], ["Unsure", unsure], ["Dropped", dropped]];
    for (const [label, beliefs] of groups) {
      const id = "researchBrain" + label;
      setText($(id + "Count"), count(beliefs.length));
      const rows = beliefs.map((belief) => ({ belief, topicName: belief.topic ? nameOf(belief.topic) : "" }));
      renderList(id + "List", rows, (entries) => entries.map(beliefRow));
    }
  }

  function entryCard({ name, entry }, featured) {
    const card = entryTemplate.content.firstElementChild.cloneNode(true);
    if (featured) card.classList.add("glass");
    card.querySelector("[data-research-topic]").textContent = name;
    if (entry.date) card.querySelector("[data-research-date]").append(timestamp(entry.date));
    const idea = card.querySelector("[data-research-try]");
    if (entry.try) {
      idea.hidden = false;
      idea.querySelector("p").textContent = entry.try;
    }
    card.querySelector("[data-research-findings]").append(...list(entry.findings).map(findingRow));
    return card;
  }

  function videoPart(title, value, ordered = false) {
    const rows = list(value);
    if (!rows.length && typeof value !== "string") return null;
    if (value === "") return null;
    const content = typeof value === "string" ? element("p", { textContent: value })
      : element(ordered ? "ol" : "ul", {}, ...rows.map((text) => element("li", { textContent: text })));
    return element("div", { className: "research-video-part" }, element("h4", { textContent: title }), content);
  }

  function videoCard(video, featured) {
    const heading = element("h3", {}, link(video.title, video.url));
    const kinds = { ai: "AI-made Roblox", roblox: "Roblox" };
    const kind = Object.hasOwn(kinds, video.kind) ? kinds[video.kind] : video.kind;
    const views = Number.isFinite(video.views) ? countLabel(video.views, "view", "views") : "";
    const meta = element("p", { className: "research-meta", textContent: [kind, video.creator, views].filter(Boolean).join(" · ") });
    const card = element("article", { className: "research-panel research-video" }, heading, meta);
    if (featured) card.classList.add("glass");

    const why = list(video.why)[0];
    if (why) {
      card.append(element("p", { className: "research-video-why research-meta" },
        element("strong", { textContent: "Why it works" }), element("span", { textContent: why })));
    }
    if (video.idea) {
      card.append(element("div", { className: "research-video-idea" },
        element("h4", { textContent: "Original idea" }), element("p", { textContent: video.idea })));
    }

    const parts = [
      videoPart("Hook", video.hook),
      videoPart("What happens", video.beats, true),
      videoPart("Why it works", video.why),
      videoPart("Make your own", video.make, true)
    ].filter(Boolean);
    const length = Number.isFinite(video.seconds) ? countLabel(video.seconds, "second", "seconds") : "";
    const age = Number.isFinite(video.days_old) ? countLabel(video.days_old, "day old", "days old") + " when reviewed" : "";
    const timing = element("p", { className: "research-meta" });
    if (video.date) timing.append("Reviewed ", timestamp(video.date));
    for (const label of [length, age].filter(Boolean)) {
      if (timing.hasChildNodes()) timing.append(" · ");
      timing.append(element("span", { textContent: label }));
    }
    if (timing.hasChildNodes()) parts.push(timing);

    if (parts.length) {
      const key = JSON.stringify([video.url, video.date, video.kind, video.title]);
      const summary = element("summary", { textContent: "See breakdown" });
      const details = element("details", { className: "research-fold research-in-panel", open: openVideos.has(key) },
        summary, element("div", { className: "research-video-parts" }, ...parts));
      details.addEventListener("toggle", () => {
        if (details.open) openVideos.add(key);
        else openVideos.delete(key);
      });
      card.append(details);
    }
    return card;
  }

  function renderVideos(data) {
    const videos = list(data.breakdowns);
    const latest = videos.slice(0, 2);
    const earlier = videos.slice(2);
    renderList("researchVideos", latest, (rows) => rows.map((row) => videoCard(row, true)));
    renderList("researchVideoHistoryList", earlier, (rows) => rows.map((row) => videoCard(row, false)));
    $("researchVideoHistory").hidden = !earlier.length;
    setText($("researchVideoCount"), count(earlier.length));
    let empty = "Jarvis will share what stands out in trending Roblox videos after a research run.";
    if (data.learning?.running) empty = "Jarvis is looking at trending Roblox videos.";
    else if (data.guard) empty = "Video breakdowns will appear after research resumes.";
    message("researchVideoEmpty", latest.length ? "" : empty);

    const recipe = data.recipe || {};
    const hasRecipe = list(recipe.patterns).length || list(recipe.checklist).length;
    $("researchRecipe").hidden = !hasRecipe;
    renderList("researchRecipeContent", recipe, ({ date, patterns, checklist }) => {
      const parts = [
        videoPart("Patterns", patterns),
        videoPart("Try in your next video", checklist, true)
      ].filter(Boolean);
      if (date) parts.unshift(element("p", { className: "research-meta" }, "Updated ", timestamp(date)));
      return parts;
    });
  }

  function renderLearning(learning, guard, nameOf, paused) {
    const featured = [];
    const earlier = [];
    const shown = new Set();
    for (const entry of list(learning?.entries)) {
      const model = { name: nameOf(entry.topic), entry };
      if (shown.has(entry.topic) || paused.has(entry.topic)) earlier.push(model);
      else {
        featured.push(model);
        shown.add(entry.topic);
      }
    }
    renderList("researchLatest", featured, (rows) => rows.map((row) => entryCard(row, true)));
    renderList("researchHistoryList", earlier, (rows) => rows.map((row) => entryCard(row, false)));
    $("researchHistory").hidden = !earlier.length;
    setText($("researchHistoryCount"), count(earlier.length));

    const firstRun = learning
      ? ["No findings yet", learning.on ? "Jarvis will share what it finds after its first daily run."
        : "Run research when you’re ready to see the first findings."]
      : ["Findings are unavailable", "You can still see the transcript and rule checks below."];
    const [title, copy] = learning?.running
      ? ["Jarvis is reading the latest transcripts", "Findings and an idea to try will show up here when the run finishes."]
      : earlier.length ? ["No findings for active topics yet", "You can still read earlier research below."]
      : firstRun;
    setText($("researchEmptyTitle"), title);
    setText($("researchEmptyCopy"), guard && learning && !earlier.length && !learning.running
      ? "The first findings will appear after research resumes." : copy);
    $("researchEmpty").hidden = Boolean(featured.length);
  }

  function renderCollector(collector) {
    const [label, tone] = collectorStates.get(collector.state) || ["Collection status unavailable", "quiet"];
    status($("researchCollectorState"), label, tone);
    dateLine("researchCollectorLast", "Last activity", collector.last);
    dateLine("researchCollectorRetry", "Will try again", collector.state === "waiting" ? collector.retry_at : "");
    const names = [["saved", "Saved today"], ["skipped", "Skipped"], ["errors", "Errors"], ["blocked", "Blocked"]];
    const metrics = names.map(([key, name]) => [name, collector.today?.[key]]);
    renderList("researchCollectorCounts", metrics, (rows) => rows.map(([name, value]) =>
      element("div", {}, element("dt", { textContent: name }), element("dd", { textContent: count(value) }))));
  }

  function ruleRow({ name, review }) {
    const meta = element("p", { className: "research-meta", textContent: name });
    if (review.when) meta.append(" · ", timestamp(review.when));
    const row = element("article", {}, element("h4", {}, link(review.name, review.url)), meta);
    const changes = list(review.changes);
    if (changes.length) {
      row.append(element("ul", { className: "research-diff" }, ...changes.map((change) => {
        const line = element("li", { textContent: change });
        if (change.startsWith("+")) line.dataset.kind = "added";
        if (change.startsWith("-")) line.dataset.kind = "removed";
        return line;
      })));
    }
    return row;
  }

  function renderWatch(watch, nameOf) {
    const reviews = list(watch.review);
    const label = reviews.length ? countLabel(reviews.length, "change for Jarvis to read", "changes for Jarvis to read")
      : watch.last_run ? "No rule changes for Jarvis to read" : "Waiting for the first check";
    status($("researchWatchState"), label, reviews.length ? "wait" : watch.last_run ? "ok" : "quiet");
    dateLine("researchWatchLast", "Last checked", watch.last_run);
    $("researchWatchDetails").hidden = !reviews.length;
    renderList("researchWatchList", reviews.map((review) => ({ review, name: nameOf(review.topic) })),
      (rows) => rows.map(ruleRow));
  }

  function topicRow({ name, topic }) {
    const meta = element("div", { className: "research-topic-meta research-meta" });
    if (topic.paused) meta.append(element("strong", { textContent: "Paused" }));
    if (Number.isFinite(topic.transcripts)) {
      meta.append(element("span", { textContent: countLabel(topic.transcripts, "transcript", "transcripts") }));
    }
    if (Number.isFinite(topic.unread)) meta.append(element("span", { textContent: count(topic.unread) + " for Jarvis to read" }));
    if (topic.creators_scanned) {
      meta.append(element("span", {}, "Creators last checked ", timestamp(topic.creators_scanned)));
    }
    const row = element("article", { className: "research-topic-row" }, element("h3", { textContent: name }), meta);
    row.toggleAttribute("data-paused", Boolean(topic.paused));
    return row;
  }

  function noteRow({ name, note }) {
    const meta = element("p", { className: "research-meta", textContent: name });
    if (note.kind) meta.append(element("span", { textContent: " · " + (noteLabels.get(note.kind) || note.kind) }));
    if (note.date) meta.append(" · ", timestamp(note.date));
    const row = element("article", {}, element("h3", { textContent: note.title }), meta);
    if (note.summary) row.append(element("p", { className: "research-copy", textContent: note.summary }));
    return row;
  }

  function renderTopics(topics, nameOf) {
    const ordered = [...topics].sort((a, b) => Number(Boolean(a.paused)) - Number(Boolean(b.paused)));
    renderList("researchTopics", ordered.map((topic) => ({ topic, name: nameOf(topic.id) })),
      (rows) => rows.map(topicRow));
    const notes = ordered.flatMap((topic) => list(topic.notes).map((note) => ({ note, name: nameOf(topic.id) })));
    $("researchNotes").hidden = !notes.length;
    setText($("researchNotesCount"), count(notes.length));
    renderList("researchNotesList", notes, (rows) => rows.map(noteRow));
  }

  function renderRun() {
    const learning = snapshot?.learning;
    const starting = pendingAction?.action === "learn";
    const step = learning?.running && learning.step;
    let state;
    if (!snapshot) state = loadFailed ? ["Research is unavailable", "quiet"] : ["Loading research…", "quiet"];
    else if (learning?.running || starting) state = [step || "Jarvis is researching…", "active"];
    else if (snapshot.guard) state = ["Research is on hold", "wait"];
    else if (learning?.error) state = ["The last run couldn’t finish", "error"];
    else if (!learning) state = ["Daily research is unavailable", "quiet"];
    else if (!learning.on) state = ["Daily run is off", "quiet"];
    else state = learning.last_run ? ["Ready for the next run", "ok"] : ["Waiting for the first run", "quiet"];
    status($("researchRunState"), ...state);

    daily.checked = pendingAction?.action === "auto" ? pendingAction.on : Boolean(learning?.on);
    daily.disabled = !learning;
    daily.setAttribute("aria-disabled", String(!learning || Boolean(pendingAction)));
    run.setAttribute("aria-disabled", String(!learning || Boolean(pendingAction || learning.running || snapshot.guard)));
    setText(run, starting || learning?.running ? "Researching…" : "Research now");
    dateLine("researchLastRun", "Last run", learning?.last_run);
    message("researchRunError", learning?.error);
    message("researchGuard", snapshot?.guard);
  }

  function hitRow(hit) {
    const row = element("li", {},
      element("p", { className: "research-copy" }, link(hit.title || "Your video", hit.url)),
      element("p", { className: "research-meta", textContent: `${count(hit.views)} views, against about ${count(hit.usual)} usually` }));
    for (const why of list(hit.why)) row.append(element("p", { className: "research-copy", textContent: why }));
    if (list(hit.ideas).length) {
      row.append(element("p", { className: "research-source-label", textContent: "To try again" }),
        element("ul", {}, ...hit.ideas.map((idea) => element("li", { textContent: idea }))));
    }
    return row;
  }

  function betRow(bet) {
    const result = Number.isFinite(bet.actual) ? `Got ${count(bet.actual)}` : "Waiting for the numbers";
    return element("li", {},
      element("p", { className: "research-copy", textContent: bet.title || "A video" }),
      element("p", { className: "research-meta", textContent: `Guessed ${count(bet.guess)} · Usual ${count(bet.usual)} · ${result}` }),
      element("p", { className: "research-meta", textContent: bet.why || "" }));
  }

  function wishRow(wish) {
    return element("li", {},
      element("p", { className: "research-copy", textContent: wish.text }),
      element("p", { className: "research-meta", textContent: `Asked ${countLabel(wish.count, "time", "times")}` }));
  }

  function renderGrowth(growth, running) {
    $("researchGrowth").hidden = !growth;
    if (!growth) return;
    const hits = list(growth.hits);
    const bets = list(growth.bets);
    const wishes = list(growth.wishes);
    renderList("researchHitsList", hits, (rows) => rows.map(hitRow));
    renderList("researchBetsList", bets, (rows) => rows.map(betRow));
    renderList("researchWishesList", wishes, (rows) => rows.map(wishRow));
    setText($("researchHitsCount"), count(hits.length));
    setText($("researchBetsCount"), count(bets.length));
    setText($("researchWishesCount"), count(wishes.length));
    const score = growth.score || {};
    setText($("researchBetsScore"), score.graded
      ? `${count(score.graded)} checked. Jarvis beat “just guess your usual” ${count(score.beat_usual)} times, and is typically off by ${score.off_by}×.`
      : "Jarvis guesses each video’s views before the numbers are in, then checks itself three days later.");
    $("researchStudy").disabled = Boolean(running);
  }

  function renderData(data) {
    const topics = list(data.topics);
    const names = new Map(topics.map(({ id, name }) => [id, name]));
    const nameOf = (id) => names.get(id) || topicLabels.get(id) || id || "Research";
    const paused = new Set(topics.filter((topic) => topic.paused).map((topic) => topic.id));
    renderBrain(data.brain, nameOf);
    renderGrowth(data.growth, data.learning?.running);
    renderVideos(data);
    renderLearning(data.learning, data.guard, nameOf, paused);
    renderCollector(data.collector || {});
    renderWatch(data.watch || {}, nameOf);
    renderTopics(topics, nameOf);
    $("researchContent").hidden = false;
  }

  function schedulePoll() {
    clearTimeout(poll);
    if (visible() && !pendingAction && (snapshot?.learning?.running || snapshot?.collector?.state === "running")) {
      poll = setTimeout(refresh, pollDelay);
    }
  }

  async function refresh() {
    clearTimeout(poll);
    if (!visible()) return;
    const version = ++requestVersion;
    reload.disabled = true;
    try {
      const data = await api(path);
      if (version !== requestVersion) return;
      renderData(data);
      snapshot = data;
      loadFailed = false;
      $("researchLoadError").hidden = true;
    } catch {
      if (version !== requestVersion) return;
      loadFailed = true;
      setText($("researchLoadMessage"), snapshot
        ? "Couldn’t refresh research. These are the last details Jarvis loaded."
        : "Couldn’t load research.");
      $("researchLoadError").hidden = false;
    } finally {
      if (version === requestVersion) {
        reload.disabled = false;
        renderRun();
        schedulePoll();
      }
    }
  }

  async function change(body) {
    if (pendingAction || !snapshot?.learning) return;
    pendingAction = body;
    requestVersion += 1;
    clearTimeout(poll);
    renderRun();
    try {
      await api(path, body);
      if (visible() && body.action === "auto") notice(body.on ? "Daily research is on." : "Daily research is off.");
    } catch (error) {
      if (visible()) notice(error.message || "Couldn’t update research.");
    } finally {
      reload.disabled = false;
      await refresh();
      pendingAction = undefined;
      renderRun();
      schedulePoll();
    }
  }

  run.addEventListener("click", () => {
    if (run.getAttribute("aria-disabled") !== "true") void change({ action: "learn" });
  });
  daily.addEventListener("click", (event) => {
    if (daily.getAttribute("aria-disabled") === "true") event.preventDefault();
  });
  daily.addEventListener("change", () => void change({ action: "auto", on: daily.checked }));
  reload.addEventListener("click", () => { if (!pendingAction) void refresh(); });
  $("researchStudy").addEventListener("click", () => void change({ action: "hits" }));

  function syncPage() {
    clearTimeout(poll);
    if (visible() && !pendingAction) void refresh();
  }

  document.addEventListener("jarvis:page", ({ detail }) => {
    if (detail === "research") syncPage();
    else clearTimeout(poll);
  });
  document.addEventListener("visibilitychange", syncPage);
  // app.js can open #research before this deferred script has registered.
  syncPage();
})();
