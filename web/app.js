const $ = (id) => document.getElementById(id);
const DEBRIEF_QUESTION = "Write a full debrief about me for a new personal assistant. Include everything you know from our chats: my name, work, goals, projects, routines, important people, preferences and how I like to be spoken to. Leave out passwords and financial or ID numbers. Plain text only.";

let state = null;
let loaded = { profile: "", memory: "" }; // what the About me boxes showed when filled
let inCall = false;
let busy = false;
let current = null; // id of the reply being written, so it can be stopped
let turn = 0; // bumps whenever the current listening or speaking is cancelled
let mic = null; // the open microphone during a call
let listening = false;
let heard = ""; // what the owner has said so far in this turn
let turnName = "";
let unsent = []; // microphone audio waiting to go to Jarvis
let sending = false;
let finishNow = false; // the owner tapped to say they are done
const speech = new Set(); // sentences queued or being spoken
let waiting = []; // to call once Jarvis stops talking
let ownVoices = []; // voices Jarvis makes itself (this PC, or ElevenLabs)
let player = null; // plays those voices
let playAt = 0; // when the next sentence should start
let making = Promise.resolve(); // sentences are made one at a time, ahead of playback
let queued = Promise.resolve(); // and lined up in order
let lastSaid = "";
const PAGE = crypto.randomUUID();
const CUT_OFF = "[Your owner cut you off here.]"; // matches jarvis.py

// The service edition has no personal features, and the server refuses them. Say so here, quietly, instead of asking.
const OFF_IN_SERVICE = /^\/api\/(money|needs|inbox|clips|social|library|alerts|home|deck|cards|actions|autopost|phone|briefing|rundown|presets|ears?|ext)\b/;
const SERVICE = document.body.dataset.edition === "service";

async function request(path, body, signal) {
  if (SERVICE && OFF_IN_SERVICE.test(path)) return new Response(JSON.stringify({ error: "" }), { status: 404 });
  const audio = body instanceof Blob;
  return fetch(path, {
    method: body === undefined ? "GET" : "POST",
    signal,
    headers: { "X-Jarvis": "1", "Content-Type": audio ? "application/octet-stream" : "application/json" },
    body: body === undefined || audio ? body : JSON.stringify(body),
  }).catch(() => { throw new Error("Jarvis is not running. Open “Start Jarvis” again."); });
}

async function api(path, body) {
  const response = await request(path, body);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

// A reply arrives as one line of JSON per sentence, then one with the finished result.
async function readReply(path, body, onEvent) {
  const response = await request(path, body);
  if (!response.ok) throw new Error((await response.json()).error);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    const lines = (rest + value).split("\n");
    rest = lines.pop();
    lines.forEach((line) => onEvent(JSON.parse(line)));
  }
}

function notice(text) {
  $("notice").textContent = text || "";
  $("notice").hidden = !text;
}

function setStatus(text, mood = "") {
  if (text === "Ready." && standby?.live) text = "Ready. Listening for “Jarvis, wake up”.";
  $("status").textContent = text;
  $("status").scrollTop = $("status").scrollHeight; // keep the newest words in view
  $("orb").className = mood;
}

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function addLine(role, text, { animate = true } = {}) {
  const line = element("div", { className: role, textContent: text.replace(CUT_OFF, "(stopped)") });
  $("log").append(line);
  line.scrollIntoView({ block: "nearest" });
  if (animate) document.dispatchEvent(new CustomEvent("jarvis:chat-line", { detail: line }));
  return line;
}

// ---------------------------------------------------------------- drawing

// `forms` says which typed fields to reload, so a save never wipes unsaved text elsewhere.
function render(next, { forms = ["me", "sources"] } = {}) {
  state = next;
  $("provider").replaceChildren(...state.providers.map((p) =>
    element("option", { value: p.id, textContent: p.label.split(" (")[0] + (p.connected ? " ✓" : "") })));
  $("provider").value = state.provider;
  window.jarvisDashboard?.setBrain(state.provider);
  window.jarvisDashboard?.setReadiness({ memory: true, voice: true });

  $("emails").replaceChildren(...state.emails.map((address) => {
    const why = state.email_status?.[address];
    return element("li", {}, address + " ",
      why ? element("span", { className: "tag", textContent: "can't connect" }) : "",
      why ? element("span", { className: "small", textContent: " " + why + " " }) : "",
      element("button", { type: "button", className: "link conn-remove", textContent: "Remove", ariaLabel: "Remove " + address,
        onclick: () => save("/api/settings", { remove_email: address }) }));
  }));
  $("forgetEleven").hidden = !state.elevenlabs_saved;
  $("autoLearn").checked = state.auto_learn;
  $("claudeSync").checked = state.claude_sync;
  showMemory(state.memory_stats, state.recent_memories);
  showVitals(state.memory_stats, state.activity);
  showDebriefTime(state.briefing_time);
  if (forms.includes("me")) {
    $("profile").value = state.profile;
    $("memory").value = state.memory;
    $("vaultPath").value = state.vault_path;
    loaded = { profile: state.profile, memory: state.memory };
  }
  // Only the fields just saved are refilled, so unsaved typing in another card stays.
  for (const [key, id] of [["city", "city"], ["priority", "priority"], ["briefing_time", "time"], ["digest_from", "digest"]]) {
    if (forms.includes("sources") || forms.includes(key)) $(id).value = state[key];
  }
  document.dispatchEvent(new CustomEvent("jarvis:state"));
}

function showDebriefTime(time) {
  const [hour, minute] = (time || "").split(":").map(Number);
  $("deckDebriefTime").textContent = time
    ? new Date(2000, 0, 1, hour, minute).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "—";
  $("deckDebriefNote").textContent = time ? "While this page is open." : "Set a time in Connections.";
}

async function save(path, body, message = "Saved.") {
  try {
    const forms = path === "/api/profile" ? ["me"] : Object.keys(body);
    render(await api(path, body), { forms });
    notice(message);
    window.jarvisUiSound?.play("success");
    return true;
  } catch (e) {
    notice(e.message);
    return false;
  }
}

// ---------------------------------------------------------------- deck panels

function showMemory({ notes, facts, journal_days: days }, recent) {
  $("memoryStats").textContent = `Holding ${notes} note(s), ${facts} learned fact(s) and ${days} journal day(s).`;
  $("deckFacts").textContent = facts;
  $("deckDays").textContent = days;
  $("foldVitals").textContent = `${facts} facts · ${days} journal days`;
  $("foldRecent").textContent = recent.length ? `${recent.length} new` : "";
  $("deckRecent").replaceChildren(recent.length
    ? element("ul", { className: "recent-list" }, ...recent.map((text) => element("li", { textContent: text })))
    : element("p", { className: "small", textContent: "Nothing yet. Tell Jarvis about yourself." }));
  window.jarvisCosmos?.setMemories(facts + days);
}

// Real counts for the vitals rail. A trend line only appears once there are two or more days of readings.
function showVitals({ jobs }, activity) {
  window.jarvisDashboard?.setVitals({
    jobs_saved: jobs,
    messages_today: activity.messages_today,
    history: { messages_today: activity.messages_history },
  });
}

// ---------------------------------------------------------------- needs you
// Done and Later only change this list on screen (and in data/needs.json). Nothing is ever sent.
// "Google security 1 2 3" when there is one address per signed-in account, otherwise a single named link.
function needLinks(links) {
  const link = (url, text, name) => element("a", {
    href: url, textContent: text, ariaLabel: name, target: "_blank", rel: "noopener noreferrer",
  });
  return element("div", { className: "need-links" }, ...links.map(({ label, urls }) => urls.length === 1
    ? link(urls[0], `${label} \u2197`, label)
    : element("span", { className: "need-link-set" }, element("span", { textContent: label }),
      ...urls.map((url, i) => link(url, String(i + 1), `${label}, Google account ${i + 1}`)))));
}

function needRow({ id, text, source, links = [] }) {
  const textId = `need-${id}`;
  const make = (action, label) => {
    const b = element("button", { type: "button", textContent: label });
    b.dataset.needsAction = action;
    b.setAttribute("aria-describedby", textId);
    return b;
  };
  const row = element("li", { className: "need" },
    element("div", { className: "need-copy" },
      element("p", { className: "need-text", id: textId, textContent: text }),
      element("span", { className: "need-source", textContent: source })),
    element("div", { className: "need-actions" }, make("done", "Done"), make("later", "Later")),
    element("span", { className: "need-result", hidden: true }),
    needLinks(links));
  row.dataset.id = id;
  row.querySelector(".need-result").setAttribute("aria-hidden", "true");
  return row;
}

function showNeedsSummary(items) {
  const list = $("needsSummaryList");
  if (!list) return;
  $("needsSummaryCount").textContent = `${items.length} open`;
  list.replaceChildren(...items.slice(0, 2).map((text) => element("li", { textContent: text })));
  list.hidden = items.length === 0;
  $("needsSummaryEmpty").hidden = items.length > 0;
}

function showNeeds({ needs, later }) {
  $("needsList").replaceChildren(...needs.map(needRow));
  showNeedsSummary(needs.map(({ text }) => text));
  $("needsCount").textContent = `${needs.length} open`;
  $("needsEmpty").hidden = needs.length > 0;
  $("needsDeferredCount").textContent = later;
  $("needsDeferred").hidden = !later;
}

async function loadNeeds() {
  try { showNeeds(await api("/api/needs")); } catch (e) { notice(e.message); }
}

$("needsList").addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-needs-action]");
  const row = button?.closest(".need");
  if (!row || row.matches(".is-done, .is-later")) return;
  const action = button.dataset.needsAction;
  const later = action === "later";
  const label = later ? "Back tomorrow" : "Done";
  const open = [...$("needsList").querySelectorAll(".need:not(.is-done, .is-later)")];
  if (row.contains(document.activeElement)) {
    const next = open[open.indexOf(row) + 1] ?? open[open.indexOf(row) - 1];
    (next?.querySelector(`button[data-needs-action="${action}"]`) ?? $("needsHeading")).focus();
  }
  row.querySelector(".need-actions").hidden = true;
  const result = row.querySelector(".need-result");
  result.textContent = label;
  result.hidden = false;
  row.classList.add(later ? "is-later" : "is-done");
  $("needsCount").textContent = `${open.length - 1} open`;
  showNeedsSummary(open.filter((item) => item !== row).map((item) => item.querySelector(".need-text").textContent));
  $("needsStatus").textContent = `${label}: ${row.querySelector(".need-text").textContent.trim()}. ${open.length - 1} open.`;
  const saved = api("/api/needs", { id: row.dataset.id, action }).catch((e) => { notice(e.message); return null; });
  const [exit] = row.getAnimations();
  if (exit) await exit.finished.catch(() => {});
  const view = await saved;
  if (view) showNeeds(view); else loadNeeds(); // a failed save puts the item back
});

function quiet(text) {
  return element("p", { className: "small", textContent: text });
}

function rows(items, className, empty) {
  if (!items.length) return quiet(empty);
  return element("ul", { className }, ...items.map(([strong, detail]) => element("li", {},
    element("b", { textContent: strong }), " ", element("span", { textContent: detail }))));
}

async function loadDeck() {
  try {
    const deck = await api("/api/deck");
    const missing = (what) => quiet(state?.claude_sync ? `Run a debrief to load ${what}` : "Not connected");
    $("deckCalendar").replaceChildren(deck.calendar === null ? missing("Calendar")
      : rows(deck.calendar.slice(0, 4).map((e) => [e.time, `${e.title} · ${e.day.split(" ")[0]}`]),
        "calendar-list", "Nothing today or tomorrow"));
    window.jarvisInbox?.load();
    const w = deck.weather;
    $("deckWeather").replaceChildren(!w ? quiet(state?.city ? "Weather unavailable" : "Add your city under Connections")
      : element("div", { className: "weather-reading" },
        element("strong", { textContent: `${Math.round(w.now_f)}°` }),
        element("span", { textContent: ` ${w.place} · high ${Math.round(w.high_f)}°, low ${Math.round(w.low_f)}°` })));
  } catch (e) { notice(e.message); }
}

// Percentages only. A service that reports nothing gets words, never an empty bar.
const USAGE_CARDS = { claude: "usageClaude", openai: "usageChatGPT", meta: "usageMuse", elevenlabs: "usageElevenLabs" };

// "Resets 1:20 PM" today or overnight, with the day or date when it is further off.
function resetText(when) {
  if (!when) return "";
  const date = new Date(when * 1000);
  const hours = (date - Date.now()) / 3600000;
  const options = hours < 20 ? { hour: "numeric", minute: "2-digit" }
    : hours < 24 * 6 ? { weekday: "short", hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" };
  return `Resets ${date.toLocaleString("en-US", options)}`;
}

function usageMeter({ label, used_percent: percent, resets_at: resetsAt }) {
  const meter = $("usageWindowTemplate").content.firstElementChild.cloneNode(true);
  const warning = percent >= 90 ? "Nearly out" : percent >= 75 ? "Getting close" : "";
  meter.dataset.usageLevel = percent >= 90 ? "critical" : warning ? "close" : "normal";
  meter.querySelector("[data-usage-label]").textContent = label;
  meter.querySelector("[data-usage-percent]").textContent = `${percent}% used`;
  const bar = meter.querySelector("[data-usage-progress]");
  bar.value = percent;
  bar.setAttribute("aria-label", `${label} used`);
  const reset = meter.querySelector("[data-usage-reset]");
  if (reset) {
    reset.textContent = resetText(resetsAt);
    reset.hidden = !reset.textContent;
  }
  const status = meter.querySelector("[data-usage-status]");
  status.textContent = warning;
  status.hidden = !warning;
  return meter;
}

async function loadUsage() {
  let usage;
  try {
    usage = await api("/api/usage");
  } catch { return; /* the next refresh will catch up */ }
  const guardNote = $("usageGuard");
  guardNote.textContent = usage.guard || "";
  guardNote.hidden = !usage.guard;
  for (const [name, id] of Object.entries(USAGE_CARDS)) {
    const { windows, old } = usage[name];
    const card = $(id);
    card.dataset.usageState = old ? "stale" : "fresh";
    card.querySelector("[data-usage-freshness]").hidden = !old;
    const empty = card.querySelector("[data-usage-empty]");
    empty.textContent = "Can’t be read";
    empty.hidden = windows.length > 0;
    card.querySelector("[data-usage-windows]").replaceChildren(...windows.map(usageMeter));
  }
  showSpent(usage.spent);
}

// Which of Jarvis's jobs used the plan, as shares of its own use over the last week.
function showSpent(spent) {
  if (!spent) return;
  $("usageSpentNote").textContent = spent.rows.length
    ? `The last ${spent.days} days, ${spent.runs} request${spent.runs === 1 ? "" : "s"}. Shares are of Jarvis's own use, not of your whole plan.`
    : "Counting starts with the next thing Jarvis asks Claude.";
  $("usageSpentList").replaceChildren(...spent.rows.map((row) => {
    const bar = element("span", { className: "usage-spent-bar" });
    bar.style.setProperty("--share", `${Math.max(row.percent, 1)}%`);
    return element("li", {},
      element("span", { textContent: row.job }),
      element("strong", { textContent: `${row.percent}%` }),
      element("small", { textContent: `${row.runs} request${row.runs === 1 ? "" : "s"}` }),
      bar);
  }));
}

async function refreshMemory() {
  try {
    const data = await api("/api/state");
    showMemory(data.memory_stats, data.recent_memories);
    showVitals(data.memory_stats, data.activity);
  } catch { /* the next refresh will catch up */ }
}

// ---------------------------------------------------------------- voice
// Hearing happens on this PC: the page sends microphone audio to Jarvis, which decides when the
// owner has finished and turns it into text.

function showStop() {
  $("stop").hidden = !(current || speech.size);
}

function release() {
  waiting.splice(0).forEach((resolve) => resolve());
  showStop();
}

// Stops listening and speaking.
function stopVoice() {
  turn++;
  listening = false;
  finishNow = false;
  heard = "";
  unsent = [];
  speechSynthesis.cancel();
  speech.forEach((item) => {
    item.cancel?.abort();
    item.source?.stop();
  });
  speech.clear();
  playAt = 0;
  making = queued = Promise.resolve();
  lastSaid = "";
  release();
}

// The Stop button: stop talking now, and stop writing the rest of the reply.
function cutOff() {
  if (current) api("/api/stop", { request: current }).catch(() => {});
  stopVoice();
  setStatus(busy ? "Stopping…" : "Ready.");
}

function listen() {
  if (!inCall || busy || !mic?.ready) return;
  stopVoice();
  turnName = `${PAGE}-${turn}`;
  listening = true;
  setStatus("Listening…", "listening");
}

// One piece of audio is on its way at a time, so they arrive in order.
async function pump() {
  if (sending || !listening || !(unsent.length || finishNow)) return;
  sending = true;
  const mine = turn;
  const done = finishNow ? "&done=1" : "";
  finishNow = false;
  const audio = new Blob(unsent);
  unsent = [];
  try {
    const result = await api(`/api/hear?turn=${turnName}&pause=${$("pause").value}${done}`, audio);
    if (mine === turn) {
      heard = result.text;
      if (result.final) finish();
      else if (heard) setStatus(`${heard}  (tap the atlas to send now)`, "listening");
    }
  } catch (e) {
    if (mine === turn) {
      endCall();
      notice(e.message);
      setStatus("I couldn't hear that.", "error");
    }
  }
  sending = false;
  pump();
}

function finish() {
  const said = heard.trim();
  if (!said) return;
  heard = "";
  listening = false;
  if (/^(goodbye|good bye|bye|hang up|end (the )?call)([ ,]+jarvis)?[.!]?$/i.test(said)) return endCall();
  send(said);
}

function finished(item) {
  if (speech.delete(item) && !speech.size) release();
}

function sayInBrowser(text, name) {
  const utterance = new SpeechSynthesisUtterance(text);
  const voice = speechSynthesis.getVoices().find((v) => v.name === name);
  if (voice) utterance.voice = voice;
  utterance.rate = 1.04; // a touch brisk and low, for a composed butler delivery
  utterance.pitch = 0.95;
  utterance.onend = utterance.onerror = () => finished(utterance);
  speech.add(utterance); // also keeps a reference so the end event always fires
  speechSynthesis.speak(utterance);
}

async function makeAudio(body, signal) {
  const response = await request("/api/speak", body, signal);
  if (!response.ok) throw new Error((await response.json()).error);
  const note = response.headers.get("X-Jarvis-Note");
  if (note) notice(decodeURIComponent(note));
  return response.arrayBuffer();
}

// Each sentence is made while the one before it plays, then starts exactly where that one ends.
function sayWithJarvis(text, voice) {
  player = player || new AudioContext();
  player.resume();
  const clip = { cancel: new AbortController(), source: null };
  speech.add(clip);
  const body = { voice, text, previous: lastSaid };
  lastSaid = text;
  const audio = making.then(() => makeAudio(body, clip.cancel.signal));
  making = audio.catch(() => {});
  queued = queued.then(async () => {
    try {
      const sound = await player.decodeAudioData(await audio);
      if (!speech.has(clip)) return; // cut off while it was being made
      clip.source = new AudioBufferSourceNode(player, { buffer: sound });
      clip.source.connect(player.destination);
      clip.source.onended = () => finished(clip);
      playAt = Math.max(playAt, player.currentTime + 0.05);
      clip.source.start(playAt);
      playAt += sound.duration;
    } catch (e) {
      if (!speech.has(clip)) return;
      notice(`Jarvis could not speak: ${e.message}`);
      finished(clip);
    }
  });
}

function say(text) {
  const clean = text.replace(/[*_#`>]/g, "").trim();
  if (!clean) return;
  const voice = $("voice").value;
  if (/^(kokoro|eleven):/.test(voice)) sayWithJarvis(clean, voice);
  else sayInBrowser(clean, voice);
  setStatus(inCall ? "Speaking. Tap the atlas to interrupt." : "Speaking.", "speaking");
  showStop();
}

function spoken() {
  return new Promise((resolve) => (speech.size ? waiting.push(resolve) : resolve()));
}

function fillVoices() {
  const all = [...ownVoices,
    ...speechSynthesis.getVoices().map((v) => ({ id: v.name, name: v.name }))];
  if (!all.length) return;
  $("voice").replaceChildren(...all.map((v) => element("option", { value: v.id, textContent: v.name })));
  const saved = localStorage.getItem("voiceChoice");
  $("voice").value = (all.find((v) => v.id === saved) || all[0]).id;
}

async function loadVoices() {
  try {
    const data = await api("/api/voices");
    ownVoices = data.voices;
    if (data.problem) notice(data.problem);
  } catch { /* the browser's voices still work */ }
  fillVoices();
}

// Picking a voice plays a line in it.
async function tryVoice() {
  localStorage.setItem("voiceChoice", $("voice").value);
  if (busy) return;
  stopVoice();
  say("Good evening. This is how I sound.");
  await spoken();
  if (busy || speech.size) return;
  setStatus("Ready.");
  if (inCall) listen();
}

async function saveElevenKey(key) {
  if (!(await save("/api/settings", { keys: { elevenlabs: key } }, key ? "Key saved." : "Key removed."))) return;
  $("elevenKey").value = "";
  localStorage.removeItem("voiceChoice"); // so a newly connected ElevenLabs voice is picked
  await loadVoices();
}

async function startCall(greet = "") {
  if (inCall) return;
  closeStandby();
  inCall = true;
  window.jarvisUiSound?.setVoiceSuppressed(true); // no clicks while the microphone is open
  const call = { ready: false };
  mic = call;
  $("call").textContent = "End call";
  notice("");
  if (!busy) setStatus("Warming up my ears…", "thinking");
  try {
    call.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    if (mic !== call) return closeMic(call); // hung up while the permission box was open
    call.context = new AudioContext({ sampleRate: 16000 });
    await call.context.audioWorklet.addModule("/mic.js");
    const node = new AudioWorkletNode(call.context, "mic", { numberOfOutputs: 0 });
    node.port.onmessage = ({ data }) => {
      if (!listening) return; // not while Jarvis is thinking or talking
      unsent.push(data);
      pump();
    };
    call.context.createMediaStreamSource(call.stream).connect(node);
    await call.context.resume();
    await api("/api/ears", {});
    if (mic !== call) return closeMic(call);
    call.ready = true;
    if (greet) {
      say(greet);
      // If the browser has not allowed sound yet, do not wait for a greeting that will never play.
      await Promise.race([spoken(), new Promise((resolve) => setTimeout(resolve, 8000))]);
      if (mic !== call || busy) return;
      setStatus("Ready.");
    }
    listen();
  } catch (e) {
    if (mic !== call) return closeMic(call);
    endCall();
    setStatus("The microphone isn't working.", "error");
    notice(e.name === "NotAllowedError" ? "The microphone is blocked. Allow it from the icon in the address bar."
      : e.name === "NotFoundError" ? "No microphone was found." : e.message);
  }
}

function closeMic(call) {
  call?.stream?.getTracks().forEach((track) => track.stop());
  if (call?.context && call.context.state !== "closed") call.context.close();
}

function endCall() {
  inCall = false;
  stopVoice();
  closeMic(mic);
  mic = null;
  window.jarvisUiSound?.setVoiceSuppressed(false);
  $("call").textContent = "Start voice call";
  setStatus(busy ? "Thinking…" : "Call ended.", busy ? "thinking" : "");
  startStandby();
}

// ---------------------------------------------------------------- wake word
// Optional. While this page is open and "Wake word" is on, the microphone feeds Jarvis on this PC, which
// turns speech into text and throws it away unless it is "Jarvis, wake up". Nothing is saved or sent anywhere.

// The speech model usually writes "Jarvis" as "Gert", and for some voices as "Good".
const WAKE = /\b(?:g(?:e|i|u|ue)r[td]|[ck]urt)\b[^.?!]{0,20}\bwake\b|\bwake\b[^.?!]{0,20}\b(?:g(?:e|i|u|ue)r[td]|[ck]urt)\b|\bgood\W{0,3}wake up\b/i;
const LOUD = 0.008; // how strong the sound must be to count as someone speaking
let standby = null;
let introRun = Promise.resolve();

function wakeName() {
  return `${PAGE}-wake-${Date.now()}`;
}

async function startStandby() {
  if (standby || inCall || localStorage.getItem("wakeWord") !== "1") return;
  const mine = { recent: [], pending: [], sending: false, sent: false, loud: 0, name: wakeName() };
  standby = mine;
  try {
    mine.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    if (standby !== mine) return closeMic(mine);
    mine.context = new AudioContext({ sampleRate: 16000 });
    await mine.context.audioWorklet.addModule("/mic.js");
    const node = new AudioWorkletNode(mine.context, "mic", { numberOfOutputs: 0 });
    node.port.onmessage = ({ data }) => wakeChunk(mine, data);
    mine.context.createMediaStreamSource(mine.stream).connect(node);
    mine.context.resume(); // browsers may wait for the first click or key press
    await api("/api/ears", {});
    if (standby !== mine) return;
    mine.live = true;
    if (!inCall && !busy && !speech.size && $("status").textContent === "Ready.") setStatus("Ready.");
  } catch (e) {
    if (standby !== mine) return;
    standby = null;
    closeMic(mine);
    $("wakeWord").checked = false;
    localStorage.setItem("wakeWord", "0");
    notice(e.name === "NotAllowedError" ? "The wake word needs the microphone. Allow it from the icon in the address bar, then tick Wake word again."
      : e.name === "NotFoundError" ? "No microphone was found for the wake word." : e.message);
  }
}

function closeStandby() {
  const old = standby;
  standby = null;
  closeMic(old);
  if (old && $("status").textContent.startsWith("Ready. ")) $("status").textContent = "Ready.";
}

// Only sound that is loud enough, plus a moment either side, is sent. Quiet room = nothing sent at all.
function wakeChunk(s, data) {
  if (standby !== s || busy || speech.size) { s.recent = []; s.pending = []; s.sent = false; return; }
  const pcm = new Int16Array(data);
  let sum = 0;
  for (let i = 0; i < pcm.length; i += 8) sum += pcm[i] * pcm[i];
  const now = performance.now();
  if (Math.sqrt(sum / (pcm.length / 8)) / 32768 > LOUD) s.loud = now;
  if (now - s.loud < 1500) {
    s.pending.push(...s.recent, data);
    s.recent = [];
    s.sent = true;
    wakeSend(s, false);
  } else {
    s.recent = [...s.recent, data].slice(-3);
    if (s.sent) { s.sent = false; wakeSend(s, true); }
  }
}

async function wakeSend(s, done) {
  if (s.sending || (!s.pending.length && !done)) return;
  s.sending = true;
  const audio = new Blob(s.pending);
  s.pending = [];
  try {
    const result = await api(`/api/hear?turn=${s.name}&pause=700${done ? "&done=1" : ""}`, audio);
    if (result.final) s.name = wakeName();
    if (standby === s && WAKE.test(result.text)) wake();
    else if (standby === s && result.final && result.text && !inCall && !busy && !speech.size) {
      // Shown only on this screen, so you can see whether it hears you. Nothing is kept.
      $("status").textContent = `Heard “${result.text.slice(0, 60)}”. Not the wake phrase.`;
      clearTimeout(s.hint);
      s.hint = setTimeout(() => standby === s && !inCall && !busy && !speech.size && setStatus("Ready."), 4000);
    }
  } catch { /* the next piece will try again */ }
  s.sending = false;
}

function wake() {
  closeStandby();
  if (window.jarvisIntro?.voiceWake()) {
    // The intro was waiting at its wake screen: let the opening play, then start listening.
    introRun.then(async () => {
      await Promise.race([spoken(), new Promise((resolve) => setTimeout(resolve, 12000))]);
      startCall();
    });
    return;
  }
  window.jarvisIntro?.skip();
  startCall("At your service.");
}

// Browsers keep sound paused until the page has had a click or key press.
["pointerdown", "keydown"].forEach((kind) => document.addEventListener(kind, () => standby?.context?.resume()));

// ---------------------------------------------------------------- shortcuts

const TOTALS = "Use the newest totals in my budget log, or my money notes if the log is empty. "
  + "End with one line: Totals now: savings, trip lodging, trip spending money.";
const SHORTCUTS = {
  paycheck: { ask: "How much was the paycheck, in dollars?", money: true, log: "Budget", job: "Budget check",
    say: (x) => `I got a paycheck of $${x}. Split it by my budget rules and show the math. ${TOTALS}` },
  tips: { ask: "How much did you make in tips, in dollars?", money: true, log: "Budget", job: "Budget check",
    say: (x) => `I made $${x} in tips. Apply my tip rules, counting what already went in this week. ${TOTALS}` },
  trip: { job: "Trip check", say: () => "Trip check: money saved, what is still needed, lodging status, days left, and my next move." },
  week: { log: "Plans", job: "Week plan",
    say: () => "What is on my plate this week? Deadlines, plans and money moves, most urgent first. Pick the one to do now." },
  plan: { ask: "What is the plan? Include the day if you know it.", log: "Plans", job: "Add a plan",
    say: (x) => `Add this to my plans: ${x}. Confirm it in one line and flag any clash you can see.` },
  study: { ask: "What are you studying for, and when is it?", job: "Study plan",
    say: (x) => `Make me a study plan for ${x}.` },
};

function runShortcut({ ask, say, log, money, job }) {
  if (busy) return;
  let value = ask ? (window.prompt(ask) || "").trim() : "";
  if (ask && !value) return;
  if (money) {
    value = value.replace(/[$,\s]/g, "");
    if (!/^\d+(\.\d{1,2})?$/.test(value)) return notice("Enter just the amount, like 215 or 62.50.");
  }
  openPage("talk", { focus: false });
  $("conversationTitle").focus();
  send(say(value), { log, job });
}

// ---------------------------------------------------------------- talking

async function send(message, { briefing = false, log, job } = {}) {
  if (busy) return;
  // Moving round the town and the app happens here on the screen, so nothing is sent to the AI.
  const town = !briefing && !log && !job && (window.jarvisTown?.command(message) || window.jarvisNav?.command(message));
  if (town) {
    stopVoice();
    addLine("user", message);
    addLine("assistant", town.reply);
    if (inCall) {
      say(town.reply);
      await spoken();
    }
    await town.go();
    if (inCall && !busy) listen();
    else if (!speech.size) setStatus("Ready.");
    return;
  }
  busy = true;
  stopVoice();
  const mine = turn; // changes if the owner cuts in or hangs up
  const aloud = inCall || briefing; // read replies aloud during a call and for debriefs
  current = crypto.randomUUID();
  showStop();
  $("brief").disabled = true;
  notice("");
  addLine("user", briefing ? "Give me my debrief." : message);
  setStatus(briefing ? "Gathering your updates…" : "Thinking…", "thinking");
  let line = null;
  let result = null;
  let failed = false;
  try {
    await readReply(briefing ? "/api/briefing" : "/api/chat", { message, log, job, request: current }, (event) => {
      if (event.type === "error") throw new Error(event.error);
      if (event.type === "done") {
        result = event;
        return;
      }
      line = line || addLine("assistant", "");
      line.textContent = `${line.textContent} ${event.text}`.trim();
      line.scrollIntoView({ block: "nearest" });
      if (aloud && mine === turn) say(event.text);
    });
    if (!result) throw new Error("The answer broke off. Is Jarvis still running?");
    // A reply that is only a draft has no sentences of its own to read.
    if (!line && aloud && !result.stopped && mine === turn) say(result.reply);
    line = line || addLine("assistant", "");
    line.textContent = result.reply.replace(CUT_OFF, "(stopped)");
    window.jarvisApprovals?.attach(line, result.actions);
    // Drafts are shown for review but not read aloud.
    result.drafts.forEach((d) => addLine("assistant", `DRAFT for your review (${d.name})\n\n${d.text}`));
    if (result.problems.length) notice(result.problems.join("  "));
    if (result.money_changed && currentPage === "money") { // reload the figures on screen
      document.dispatchEvent(new CustomEvent("jarvis:page", { detail: "money" }));
    }
  } catch (e) {
    failed = true;
    notice(e.message);
  }
  current = null;
  busy = false;
  showStop();
  $("brief").disabled = false;
  refreshMemory();
  loadDeck(); // a debrief may have synced new mail and events
  setTimeout(loadNeeds, 6000); // the to-do pick runs in the background just after the debrief
  loadUsage();
  setTimeout(refreshMemory, 9000); // new facts are noted a few seconds after the reply
  await spoken();
  if (busy) return; // something newer has started
  if (failed) {
    if (inCall) endCall();
    return setStatus("That didn't work. See the message above.", "error");
  }
  setStatus("Ready.");
  if (inCall) listen();
}

// ---------------------------------------------------------------- wiring

const pageButtons = [...document.querySelectorAll("nav button[data-tab]")];
const pages = new Map([...document.querySelectorAll("main > section:not([data-off])")].map((page) => [page.id, page]));
let currentPage;

function focusPageHeading() {
  const heading = pages.get(currentPage).querySelector("h1");
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function openPage(id, { navigate = true, focus = true } = {}) {
  if (!pages.has(id)) id = "talk";
  if (navigate && location.hash !== `#${id}`) history.pushState(null, "", `#${id}`);
  if (currentPage === id) return;
  window.jarvisMotion?.capture(pages.get(currentPage));
  currentPage = id;
  for (const [name, page] of pages) page.hidden = name !== id;
  for (const button of pageButtons) button.classList.toggle("on", button.dataset.tab === id);
  notice("");
  if (focus) focusPageHeading();
  if (id === "me" && state) refreshMe();
  document.dispatchEvent(new CustomEvent("jarvis:page", { detail: id }));
}

for (const button of document.querySelectorAll("button[data-tab]")) {
  button.addEventListener("click", () => openPage(button.dataset.tab));
}
document.querySelector(".skip-link")?.addEventListener("click", (event) => {
  event.preventDefault();
  $("main").focus();
});
function draftIdFromHash() {
  const id = location.hash.match(/^#needs\/draft\/([^/]+)$/)?.[1];
  try { return id ? decodeURIComponent(id) : undefined; } catch { return undefined; }
}
const syncPage = () => {
  const previous = currentPage;
  const draft = draftIdFromHash();
  openPage(draft ? "needs" : location.hash.slice(1), { navigate: false, focus: false });
  if (currentPage === previous || draft) return;
  const destination = currentPage;
  requestAnimationFrame(() => {
    if (currentPage === destination) focusPageHeading();
  });
};
window.addEventListener("popstate", syncPage);
window.addEventListener("hashchange", syncPage);
if (!location.hash) history.replaceState(null, "", "#talk");
openPage(draftIdFromHash() ? "needs" : location.hash.slice(1), { navigate: false, focus: false });

// Pick up changes made in Obsidian or learned by Jarvis, unless there is unsaved typing.
async function refreshMe() {
  const clean = $("profile").value === loaded.profile.replace(/\r/g, "")
    && $("memory").value === loaded.memory.replace(/\r/g, "");
  try {
    render(await api("/api/state"), { forms: clean ? ["me"] : [] });
  } catch (e) { notice(e.message); }
}
$("saveVault").onclick = async () => {
  if (await save("/api/settings", { vault_path: $("vaultPath").value }, "Memory bank folder set.")) {
    render(await api("/api/state"), { forms: ["me"] });
  }
};
$("autoLearn").onchange = () => save("/api/settings", { auto_learn: $("autoLearn").checked });
$("claudeSync").onchange = () => save("/api/settings", { claude_sync: $("claudeSync").checked });

$("provider").onchange = async () => {
  if (await save("/api/settings", { provider: $("provider").value }, "")) return;
  $("provider").value = state.provider; // the save failed, so show the brain actually in use
  window.jarvisDashboard?.setBrain(state.provider);
};
$("voice").onchange = tryVoice;
$("saveEleven").onclick = () => $("elevenKey").value.trim() && saveElevenKey($("elevenKey").value.trim());
$("forgetEleven").onclick = () => saveElevenKey("");
$("pause").value = localStorage.getItem("pause") || "2500";
$("pause").onchange = () => localStorage.setItem("pause", $("pause").value);
$("call").onclick = () => (inCall ? endCall() : startCall());
$("wakeWord").checked = localStorage.getItem("wakeWord") === "1";
$("wakeWord").onchange = () => {
  localStorage.setItem("wakeWord", $("wakeWord").checked ? "1" : "0");
  if ($("wakeWord").checked) startStandby(); else closeStandby();
};
$("orb").onclick = (event) => {
  if (!inCall) window.jarvisCosmos?.signal(event); // a ripple where the Atlas was tapped
  if (current || speech.size) return cutOff();
  if (!inCall) return startCall();
  if (!listening) return listen();
  finishNow = true; // done talking: send without waiting
  pump();
};
$("stop").onclick = cutOff;
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && (current || speech.size)) cutOff();
});
$("brief").onclick = () => send("", { briefing: true });
document.querySelectorAll("[data-shortcut]").forEach((button) => {
  button.onclick = () => runShortcut(SHORTCUTS[button.dataset.shortcut]);
});
$("composer").onsubmit = (event) => {
  event.preventDefault();
  const message = $("text").value.trim();
  if (!message || busy) return;
  $("text").value = "";
  send(message);
};
$("clear").onclick = async () => {
  if (!confirm("Clear the whole conversation? Your debrief and memory stay.")) return;
  endCall();
  if (await save("/api/clear", {}, "Conversation cleared.")) $("log").replaceChildren();
};
$("copy").onclick = () => navigator.clipboard.writeText(DEBRIEF_QUESTION)
  .then(() => notice("Copied. Paste it into your other AI, then bring the answer back here."));
$("file").onchange = async () => {
  const file = $("file").files[0];
  if (!file) return;
  $("profile").value = [$("profile").value.trim(), await file.text()].filter(Boolean).join("\n\n");
  notice("File added to your debrief. Press Save.");
};
$("saveMe").onclick = () => save("/api/profile",
  { profile: $("profile").value, memory: $("memory").value, was: loaded });
$("addEmail").onsubmit = async (event) => {
  event.preventDefault();
  const form = event.target;
  if (await save("/api/settings", { add_email: Object.fromEntries(new FormData(form)) },
    "Account added. Press “Test connections” to check it.")) form.reset();
};
$("check").onclick = async () => {
  $("checkResult").hidden = false;
  $("checkResult").textContent = "Checking…";
  try {
    const result = await api("/api/check", {});
    const lines = [];
    (result.email || []).forEach((a) => lines.push(`✓ ${a.account}: ${a.unread_total} unread`));
    if (result.calendar_today_and_tomorrow) lines.push(`✓ Calendar: ${result.calendar_today_and_tomorrow.length} events today and tomorrow`);
    if (result.weather) lines.push(`✓ Weather for ${result.weather.place}: ${result.weather.now_f}°F`);
    result.problems.forEach((p) => lines.push("✗ " + p));
    result.not_connected.forEach((n) => lines.push(`– ${n} not set up`));
    $("checkResult").textContent = lines.join("\n");
    render(await api("/api/state"), { forms: [] }); // a login that failed or recovered shows on its card
    document.dispatchEvent(new CustomEvent("jarvis:checked", { detail: result }));
  } catch (e) {
    $("checkResult").textContent = e.message;
  }
};

// Remind once a day at the chosen time. Browsers need a click before speaking.
setInterval(() => {
  if (!state?.briefing_time) return;
  const now = new Date();
  const today = now.toDateString();
  if (now.toTimeString().slice(0, 5) < state.briefing_time || localStorage.getItem("briefed") === today) return;
  localStorage.setItem("briefed", today);
  notice("Your daily debrief is ready. Press “Brief me”.");
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification("Jarvis", { body: "Your daily debrief is ready." }).onclick = () => window.focus();
  }
}, 30000);

setInterval(loadDeck, 5 * 60 * 1000);
// Only while the page is in view: reading Claude's figure can cost a tiny request.
setInterval(() => document.hidden || loadUsage(), 5 * 60 * 1000);
document.addEventListener("visibilitychange", () => document.hidden || loadUsage());
loadUsage();
speechSynthesis.onvoiceschanged = fillVoices;
loadVoices();
// The startup intro: once per browser session. It waits for a click, because browsers block sound before one.
function greeting() {
  const hour = new Date().getHours();
  const part = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  return `Good ${part}. Memory is loaded and I'm ready when you are.`;
}

api("/api/state").then((data) => {
  render(data);
  // The first click (the intro's "wake" screen) unlocks sound, so Jarvis can say the greeting out loud.
  introRun = window.jarvisIntro?.play({ greeting: greeting(), sound: true, onGreeting: (text) => say(text) }) ?? Promise.resolve();
  startStandby();
  loadDeck(); // after the settings are known, so empty cards say the right thing
  loadNeeds();
  data.history.forEach((m) => addLine(m.role, m.content, { animate: false }));
  if (!data.providers.some((p) => p.connected)) notice("Welcome. Start on the Connections tab by adding one API key.");
}).catch((e) => notice(e.message));
