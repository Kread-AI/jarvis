/* Soft synthesized clicks. No audio files, nothing before a click, and silent while the microphone is open. */
(() => {
  "use strict";

  // [frequency, seconds, delay]
  const CUES = {
    click: [[520, .042]],
    page: [[392, .075], [523, .095, .045]],
    toggle: [[494, .060]],
    success: [[523, .090], [659, .115, .045]]
  };

  const button = document.getElementById("uiSound");
  let enabled = true;
  try { enabled = localStorage.getItem("uiSound") !== "0"; } catch { /* stays on for this visit */ }
  let suppressed = false;
  let audio = null;
  let bus = null;
  let version = 0;
  let lastCue = -1000;
  const voices = new Set();

  function stop() {
    version++;
    for (const voice of voices) voice.stop();
    voices.clear();
  }

  async function play(key) {
    // Browsers only allow sound after the owner has clicked or pressed a key.
    if (!enabled || suppressed || document.hidden || !navigator.userActivation?.hasBeenActive) return;
    lastCue = performance.now();
    try {
      if (!audio) {
        audio = new AudioContext();
        bus = audio.createGain();
        bus.gain.value = .042;
        bus.connect(audio.destination);
      }
      stop();
      const mine = version;
      if (audio.state !== "running") await audio.resume();
      if (!enabled || suppressed || document.hidden || mine !== version) return;
      const now = audio.currentTime + .005;
      for (const [frequency, seconds, delay = 0] of CUES[key]) {
        const start = now + delay;
        const oscillator = audio.createOscillator();
        const envelope = audio.createGain();
        oscillator.frequency.setValueAtTime(frequency, start);
        envelope.gain.setValueAtTime(.0001, start);
        envelope.gain.exponentialRampToValueAtTime(.4, start + .009);
        envelope.gain.exponentialRampToValueAtTime(.0001, start + seconds);
        oscillator.connect(envelope).connect(bus);
        voices.add(oscillator);
        oscillator.onended = () => {
          voices.delete(oscillator);
          envelope.disconnect();
        };
        oscillator.start(start);
        oscillator.stop(start + seconds + .006);
      }
    } catch {
      // The app works the same if the browser blocks audio.
    }
  }

  function show() {
    if (!button) return;
    button.setAttribute("aria-pressed", String(enabled));
    button.title = enabled ? "Turn click sounds off" : "Turn click sounds on";
    button.querySelector("span").textContent = enabled ? "Sound on" : "Sound off";
    button.querySelector("use").setAttribute("href", enabled ? "#i-sound" : "#i-sound-off");
  }

  button?.addEventListener("click", () => {
    enabled = !enabled;
    try { localStorage.setItem("uiSound", enabled ? "1" : "0"); } catch { /* not remembered */ }
    show();
    if (enabled) play("toggle");
    else stop();
  });

  let page = null;
  document.addEventListener("jarvis:page", ({ detail }) => {
    const changed = page !== null && detail !== page;
    page = detail;
    if (changed && navigator.userActivation?.isActive) play("page");
  });

  // Runs after the page's own handlers, so a click that already made a sound is not doubled.
  window.addEventListener("click", (event) => {
    if (performance.now() - lastCue < 60) return;
    const control = event.target.closest?.("button, a[href], summary");
    // The call and Atlas controls start the microphone, so they stay quiet.
    if (!control || control.matches(":disabled, [aria-disabled='true'], #orb, #call, #stop, #brief")
      || control.closest(".jarvis-intro")) return;
    play(control.matches("summary, [aria-pressed]") ? "toggle" : "click");
  });
  document.addEventListener("change", (event) => {
    if (event.isTrusted && event.target.matches?.("select, input[type='checkbox'], input[type='radio']")) play("toggle");
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });

  show();
  window.jarvisUiSound = {
    play,
    setVoiceSuppressed(value) {
      suppressed = value;
      if (value) stop();
    }
  };
})();
