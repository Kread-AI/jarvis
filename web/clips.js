/* Clips screen. Load as a deferred classic script after app.js. */
(() => {
  "use strict";

  const screen = $("clips");
  if (!screen) return;

  const path = "/api/clips";
  const rendered = new Map();
  const shown = () => !screen.hidden && !document.hidden;
  let snapshot;
  let poll;
  let version = 0;
  let busyAction = false;

  const day = (raw) => {
    const when = new Date(String(raw).length > 10 ? raw : raw + "T00:00");
    return Number.isNaN(when.getTime()) ? String(raw) : when.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  };

  // Redraw a list only when it changed, so a playing video is not restarted by polling.
  function draw(id, model, make) {
    const signature = JSON.stringify(model);
    if (rendered.get(id) === signature) return;
    $(id).replaceChildren(...make(model));
    rendered.set(id, signature);
  }

  function button(label, onClick, className = "clips-button") {
    const node = element("button", { type: "button", className, textContent: label });
    node.addEventListener("click", onClick);
    return node;
  }

  function clipCard(clip) {
    const card = element("li", { className: "clips-clip" });
    if (clip.video) {
      card.append(element("video", { src: clip.video, controls: true, preload: "metadata", playsInline: true }));
    } else {
      card.append(element("p", { className: "clips-gone clips-meta", textContent: "The video file has moved." }));
    }
    const state = clip.posted ? "Posted" : clip.waiting ? "Waiting for your check-off" : "Removed from the queue";
    card.append(
      element("h4", { textContent: clip.title || "Clip" }),
      element("p", { className: "clips-meta", textContent: [clip.seconds ? clip.seconds + " seconds" : "", state].filter(Boolean).join(" · ") })
    );
    if (clip.why) card.append(element("p", { className: "clips-why", textContent: clip.why }));
    if (clip.caption) card.append(element("p", { className: "clips-caption clips-meta", textContent: clip.caption }));
    if (clip.waiting) card.append(button("Check it off", () => { location.hash = "#needs"; }));
    return card;
  }

  function jobCard(job) {
    const status = { queued: "Waiting its turn", working: job.step || "Working", done: "Done", failed: "Could not finish" }[job.status] || job.status;
    const head = element("header", { className: "clips-job-head" },
      element("div", {},
        element("h3", { textContent: job.name }),
        element("p", { className: "clips-meta", textContent: [job.game, day(job.added)].filter(Boolean).join(" · ") })),
      element("p", { className: "clips-state", textContent: status }));
    head.lastChild.dataset.status = job.status;
    const card = element("article", { className: "clips-job" }, head);
    if (job.error) card.append(element("p", { className: "clips-meta", textContent: job.error }));
    if (job.clips.length) card.append(element("ul", { className: "clips-grid" }, ...job.clips.map(clipCard)));
    if (job.status !== "working") {
      card.append(button("Take off this list", () => act({ action: "remove", id: job.id }), "clips-button clips-quiet"));
    }
    return card;
  }

  function recordingRow(item) {
    const size = item.megabytes >= 1000 ? (item.megabytes / 1000).toFixed(1) + " GB" : item.megabytes + " MB";
    const make = button(item.done ? "Make again" : "Make clips", () => act({ action: "make", id: item.id }));
    return element("li", { className: "clips-recording" },
      element("div", {},
        element("p", { className: "clips-name", textContent: item.name }),
        element("p", { className: "clips-meta", textContent: [item.game, day(item.date), size].filter(Boolean).join(" · ") })),
      make);
  }

  function render(data) {
    $("clipsDrop").textContent = data.drop;
    const gamer = $("clipsGamertag");
    if (document.activeElement !== gamer) gamer.value = data.gamertag || "";
    const testing = data.testing;
    $("clipsTestText").textContent = testing ? testing.text : data.waiting_for || "Nothing is being tried yet.";
    $("clipsTestMeta").hidden = !testing;
    if (testing) $("clipsTestMeta").textContent = `${testing.counted} of ${testing.needed} videos counted since ${day(testing.since)}`;

    const reel = data.reel;
    $("clipsReelNote").textContent = reel.running ? "Joining your best clips\u2026"
      : reel.error || (reel.made ? `${reel.made} is ready. Check it off in Needs you.`
        : reel.clips ? `${reel.clips} of your best clips from the last 7 days, about ${reel.seconds} seconds. It waits for your check-off.`
          : "Needs at least 2 highlight clips from the last 7 days.");
    $("clipsReelMake").disabled = reel.running || reel.clips < 2;
    draw("clipsJobs", data.jobs, (jobs) => jobs.map(jobCard));
    $("clipsEmpty").hidden = data.jobs.length > 0;
    draw("clipsRecordings", data.recordings.slice(0, 8), (items) => items.map(recordingRow));
    draw("clipsOlder", data.recordings.slice(8), (items) => items.map(recordingRow));
    $("clipsOlderFold").hidden = data.recordings.length <= 8;
    $("clipsNoRecordings").hidden = data.recordings.length > 0;
  }

  function schedule() {
    clearTimeout(poll);
    const working = snapshot?.busy || snapshot?.reel?.running || snapshot?.jobs.some((job) => job.status === "queued" || job.status === "working");
    if (shown()) poll = setTimeout(refresh, working ? 3000 : 30000);
  }

  async function refresh() {
    clearTimeout(poll);
    if (!shown()) return;
    const mine = ++version;
    try {
      const data = await api(path);
      if (mine !== version) return;
      snapshot = data;
      render(data);
      $("clipsError").hidden = true;
    } catch {
      if (mine !== version) return;
      $("clipsError").hidden = false;
    }
    schedule();
  }

  async function act(body) {
    if (busyAction) return;
    busyAction = true;
    version += 1;
    try {
      const data = await api(path, body);
      snapshot = data;
      render(data);
    } catch (error) {
      notice(error.message || "That did not work.");
    } finally {
      busyAction = false;
      schedule();
    }
  }

  $("clipsNameForm").addEventListener("submit", (event) => {
    event.preventDefault();
    $("clipsGamertag").blur();
    void act({ action: "name", name: $("clipsGamertag").value });
  });
  $("clipsOpenDrop").addEventListener("click", () => act({ action: "open", which: "drop" }));
  $("clipsOpenReady").addEventListener("click", () => act({ action: "open", which: "ready" }));
  $("clipsReelMake").addEventListener("click", () => act({ action: "reel" }));

  document.addEventListener("jarvis:page", ({ detail }) => {
    if (detail === "clips") void refresh();
    else clearTimeout(poll);
  });
  document.addEventListener("visibilitychange", () => void refresh());
  // app.js can open #clips before this deferred script has registered.
  void refresh();
})();
