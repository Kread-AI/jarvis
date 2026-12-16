(() => {
  "use strict";

  const SEEN = "jarvis.intro.seen";
  const MUTE = "jarvis.intro.muted";
  const TAU = Math.PI * 2;
  const TIME = Object.freeze({
    flecks: Object.freeze([153, 299, 486, 695, 912]),
    vortex: 650, fold: 2830, boot: 3570, vacuum: 4720, ignition: 4940,
    memory: 6130, ring: 7330, voice: 7840, greeting: 8460, dissolve: 9580, end: 10280,
  });
  const QUIET_FADE = 1090;
  const QUIET_END = 1500;
  const PAINT_INTERVAL = 1000 / 60;
  const DEFAULT_STATUS = ["Systems booting up…", "Memory connected", "Voice ready"];
  const COLORS = ["white", "orange", "pink", "magenta", "cool", "mist"];
  const BRUSH_COUNT = 264;
  const BRUSH_POINTS = 11;
  const RAYS_PER_BAND = 45;
  const PARTICLE_COUNT = 1584;
  const WAVE_POINTS = 126;

  const clamp = (value) => Math.min(1, Math.max(0, value));
  const lerp = (from, to, fraction) => from + (to - from) * fraction;
  function ease(from, to, value) {
    const x = clamp((value - from) / (to - from));
    return x * x * (3 - 2 * x);
  }

  let active;
  let seenInMemory = false;
  let mutedInMemory = false;

  function readFlag(storage, key, fallback) {
    try { return window[storage].getItem(key) === "1"; }
    catch { return fallback; }
  }

  function writeFlag(storage, key, value) {
    try { window[storage].setItem(key, value ? "1" : "0"); }
    catch { /* Storage can be disabled on a file origin or by browser settings. */ }
  }

  function notify(callback, value) {
    if (typeof callback !== "function") return;
    try {
      Promise.resolve(callback(value)).catch((error) => console.error("Jarvis intro hook", error));
    } catch (error) {
      console.error("Jarvis intro hook", error);
    }
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function speakerButton() {
    const button = element("button", "jarvis-intro__speaker");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    button.type = "button";
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    for (const [shape, name] of [
      ["M3 9h4l5-4v14l-5-4H3z", ""],
      ["M15.5 8.5a5 5 0 0 1 0 7m2.8-9.8a9 9 0 0 1 0 12.6", "ji-speaker-wave"],
      ["m16 10 4 4m0-4-4 4", "ji-speaker-cross"],
    ]) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", shape);
      if (name) path.setAttribute("class", name);
      svg.append(path);
    }
    button.append(svg);
    return button;
  }

  function randomSource() {
    let seed = 28931;
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function prepareBrush(random) {
    const stride = BRUSH_POINTS * 4;
    const outlines = new Float32Array(BRUSH_COUNT * stride);
    const delays = new Float32Array(BRUSH_COUNT);
    const centers = new Float32Array(BRUSH_POINTS * 2);

    for (let i = 0; i < BRUSH_COUNT; i++) {
      const arm = Math.floor(i / 3) % 3;
      const angle = arm * TAU / 3 + (random() - .5) * (i % 7 === 0 ? 1.85 : .65);
      const inner = .026 + random() ** .86 * 1.11;
      const length = .045 + random() ** 1.5 * .54;
      const twist = 1.53 + random() * .51;
      const flatten = .88 + random() * .13;
      const body = (.00031 + random() ** 2 * .00172) * (i % 5 === 0 ? 1.58 : 1);
      delays[i] = random();
      for (let j = 0; j < BRUSH_POINTS; j++) {
        const step = j / (BRUSH_POINTS - 1);
        const radius = inner + length * step;
        const phi = angle + twist * Math.log(.14 + radius) + Math.sin(step * Math.PI + angle) * .014;
        centers[j * 2] = Math.cos(phi) * radius;
        centers[j * 2 + 1] = Math.sin(phi) * radius * flatten;
      }
      for (let j = 0; j < BRUSH_POINTS; j++) {
        const head = Math.min(BRUSH_POINTS - 1, j + 1) * 2;
        const tail = Math.max(0, j - 1) * 2;
        const dx = centers[head] - centers[tail];
        const dy = centers[head + 1] - centers[tail + 1];
        const t = j / (BRUSH_POINTS - 1);
        const taper = Math.sin(t * Math.PI) ** 1.22 * (1.24 - t * .65);
        const width = body * taper / Math.hypot(dx, dy);
        const x = centers[j * 2], y = centers[j * 2 + 1];
        const first = i * stride + j * 2;
        const second = i * stride + stride - j * 2 - 2;
        outlines[first] = x - dy * width;
        outlines[first + 1] = y + dx * width;
        outlines[second] = x + dy * width;
        outlines[second + 1] = y - dx * width;
      }
    }
    return { outlines, delays, stride };
  }

  function createArtwork(ctx, overlay) {
    const random = randomSource();
    const styles = getComputedStyle(overlay);
    const colors = COLORS.map((key) => styles.getPropertyValue("--ji-" + key).trim());
    const ink = styles.getPropertyValue("--ji-highlight").trim();
    const brain = styles.getPropertyValue("--ji-brain").trim();
    const brush = prepareBrush(random);
    const rays = new Float32Array(COLORS.length * RAYS_PER_BAND * 5);
    const particles = new Float32Array(PARTICLE_COUNT * 8);
    const wave = new Float32Array(WAVE_POINTS * 3);

    for (let i = 0; i < rays.length; i += 5) {
      const sector = i / 5 % RAYS_PER_BAND;
      const angle = (sector + random()) * TAU / RAYS_PER_BAND;
      const cluster = .50 + .50 * Math.abs(Math.sin(angle * 11 + .4) * Math.cos(angle * 6 - .7));
      rays[i] = Math.cos(angle);
      rays[i + 1] = Math.sin(angle);
      rays[i + 2] = (.15 + random() ** 2.9 * .85) * cluster;
      rays[i + 3] = random();
      rays[i + 4] = angle * WAVE_POINTS / TAU;
    }
    for (let i = 0; i < particles.length; i += 8) {
      const angle = random() * TAU;
      const depth = random();
      particles[i] = Math.cos(angle);
      particles[i + 1] = Math.sin(angle);
      particles[i + 2] = depth ** .66;
      particles[i + 3] = depth ** 1.38 * .119 + Math.max(0, depth - .91) * 3.6;
      particles[i + 4] = .42 + random() ** 3 * 1.45;
      particles[i + 5] = random() * TAU;
      particles[i + 6] = random();
      particles[i + 7] = angle;
    }
    for (let i = 0; i < WAVE_POINTS; i++) {
      wave[i * 3] = Math.cos(i * TAU / WAVE_POINTS);
      wave[i * 3 + 1] = Math.sin(i * TAU / WAVE_POINTS);
    }

    let width, height, unit, field, brushScale, count, extent;
    let core, haze, halo, spectrum;
    let initial = true;

    function glow(radius, keys) {
      const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
      for (const [at, color] of keys) gradient.addColorStop(at, color);
      return gradient;
    }

    function resize(w, h) {
      width = w;
      height = h;
      unit = Math.min(w, h);
      field = Math.min(unit * .47, 515);
      brushScale = Math.hypot(w, h) * .49;
      extent = field * 1.28;
      count = w <= 800 ? 792 : PARTICLE_COUNT;
      initial = true;

      core = glow(field * .37, [[0, colors[0]], [.05, colors[0]], [.14, colors[1]],
        [.34, "rgba(250,112,59,.27)"], [.66, "rgba(185,49,103,.07)"], [1, "transparent"]]);
      haze = glow(field * .86, [[0, "rgba(255,239,224,.6)"], [.14, "rgba(247,146,87,.23)"],
        [.41, "rgba(180,60,116,.08)"], [.7, "rgba(82,76,185,.044)"], [1, "transparent"]]);
      halo = glow(field, [[0, "transparent"], [.32, "transparent"], [.46, "rgba(122,92,213,.085)"],
        [.50, "rgba(255,137,151,.16)"], [.55, "rgba(120,118,253,.14)"],
        [.68, "rgba(85,96,213,.071)"], [.90, "transparent"], [1, "transparent"]]);
      spectrum = ctx.createLinearGradient(-field * .49, field * .32, field * .43, -field * .47);
      spectrum.addColorStop(0, colors[4]);
      spectrum.addColorStop(.26, colors[3]);
      spectrum.addColorStop(.52, colors[2]);
      spectrum.addColorStop(.77, colors[1]);
      spectrum.addColorStop(1, brain);
    }

    function drawFlecks(time, exposure) {
      for (let i = 0; i < TIME.flecks.length; i++) {
        const dt = time - TIME.flecks[i];
        const light = ease(-29, 13, dt) * (1 - ease(14, 104, dt));
        if (light <= 0) continue;
        const direction = i % 2 === 0 ? -1 : 1;
        const x = direction * (width * .464 - i * 6);
        const y = i % 3 ? -height * .398 + i * 8 : height * .50 - i * 3;
        ctx.globalAlpha = light * .36 * exposure;
        ctx.fillStyle = colors[2];
        ctx.fillRect(x - 5, y, 8 + i * 2, 1.15);
        ctx.fillStyle = colors[4];
        ctx.fillRect(x - 2, y + 2, 13 + i, 1);
        ctx.fillStyle = colors[0];
        ctx.fillRect(x + direction * 18, y - 3, 2, 2);
      }
    }

    function drawPoint(time, alpha, exposure) {
      const pulse = .5 + .5 * Math.sin(time * .008);
      ctx.globalAlpha = alpha * .28 * exposure;
      ctx.strokeStyle = ink;
      ctx.lineWidth = .7;
      ctx.beginPath();
      ctx.arc(0, 0, 6 + pulse * 2.5, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = alpha * (.62 + pulse * .29) * exposure;
      ctx.fillStyle = colors[0];
      ctx.beginPath();
      ctx.arc(0, 0, 1.5 + pulse * .63, 0, TAU);
      ctx.fill();
    }

    function drawBrush(time, exposure) {
      const rise = ease(TIME.vortex, 2220, time);
      const fold = ease(TIME.fold, 3770, time);
      const alpha = rise * (1 - ease(3250, 3760, time));
      const push = 1 + .088 * ease(1000, TIME.fold, time);
      const rotation = -1.58 + time * .00053 + fold * 1.64;
      const visible = width <= 800 ? 183 : BRUSH_COUNT;
      ctx.save();
      ctx.rotate(rotation);
      for (let band = 0; band < 3; band++) {
        ctx.fillStyle = band === 0 ? "#a4a9c3" : band === 1 ? "#e8e8f6" : "#fff9f3";
        ctx.globalAlpha = alpha * (.44 + band * .205) * exposure;
        ctx.beginPath();
        for (let i = band; i < visible; i += 3) {
          const lag = brush.delays[i];
          const arrival = ease(675 + lag * 370, 2160 + lag * 280, time);
          const scale = brushScale * lerp(1.63, .67, arrival) * push * (1 - .955 * fold);
          const from = i * brush.stride;
          const end = from + brush.stride;
          const points = brush.outlines;
          ctx.moveTo(points[from] * scale, points[from + 1] * scale);
          for (let p = from + 2; p < end; p += 2) {
            ctx.lineTo(points[p] * scale, points[p + 1] * scale);
          }
          ctx.closePath();
        }
        ctx.fill();
      }
      ctx.restore();
    }

    function glowFill(gradient, radius, alpha, scale = 1) {
      ctx.save();
      ctx.scale(scale, scale);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = gradient;
      ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
      ctx.restore();
    }

    function updateContour(time, energy) {
      for (let i = 0; i < WAVE_POINTS; i++) {
        const angle = i * TAU / WAVE_POINTS;
        const primary = Math.sin(angle * 11 + time * .0028) * Math.cos(angle * 7 - time * .0018);
        const harmonics = .28 * Math.sin(angle * 19 - time * .004) + .18 * Math.sin(angle * 5 + time * .002);
        wave[i * 3 + 2] = (primary + harmonics) * (.012 + energy * .024) * field;
      }
    }

    function contour(radius, gain, width, alpha, color) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = width;
      ctx.beginPath();
      let last = (WAVE_POINTS - 1) * 3;
      let rr = radius + wave[last + 2] * gain;
      let oldX = wave[last] * rr, oldY = wave[last + 1] * rr;
      rr = radius + wave[2] * gain;
      ctx.moveTo((oldX + wave[0] * rr) * .5, (oldY + wave[1] * rr) * .5);
      for (let i = 0; i < WAVE_POINTS; i++) {
        const p = i * 3;
        const q = (i + 1) % WAVE_POINTS * 3;
        const a = radius + wave[p + 2] * gain;
        const b = radius + wave[q + 2] * gain;
        const x = wave[p] * a, y = wave[p + 1] * a;
        ctx.quadraticCurveTo(x, y, (x + wave[q] * b) * .5, (y + wave[q + 1] * b) * .5);
      }
      ctx.closePath();
      ctx.stroke();
    }

    function drawEnergy(time, level, exposure) {
      const since = time - TIME.ignition;
      const ignition = ease(-35, 92, since);
      const travel = 1 - Math.exp(-Math.max(0, since + 30) / 555);
      const opening = ease(TIME.ring - 610, TIME.ring + 670, time);
      const settle = ease(TIME.greeting - 105, TIME.end, time);
      const energy = level * (1 - settle * .63);
      const breathing = 1 + .017 * Math.sin(time * .0047);
      const openingRadius = field * (.452 + energy * .036) * breathing;
      const burstRadius = field * lerp(.038, 1, travel);
      const coreLight = ignition * (1 - opening);
      const rayAlpha = ignition * exposure;
      const weight = Math.min(1.25, Math.max(.63, unit / 890));
      const flash = ease(-28, 47, since) * (1 - ease(50, 247, since));
      const shock = ease(14, 94, since) * (1 - ease(107, 700, since));
      const frameTime = time * .001;
      ctx.lineCap = "round";
      ctx.save();
      const shrink = 1 - .095 * ease(TIME.dissolve, TIME.end, time);
      ctx.scale(shrink, shrink);

      if (coreLight > .001) {
        glowFill(haze, field * .86, (coreLight * .45 + flash * .56) * exposure, 1 + flash * .34);
        glowFill(core, field * .37, (coreLight * .88 + flash * .28) * exposure, breathing * (1 + flash * .38));
      }
      if (opening > .001) {
        glowFill(halo, field, opening * (.66 + energy * .29) * exposure, openingRadius / (field * .452));
        updateContour(time, energy);
      }

      if (shock > 0) {
        const radius = field * (.04 + .91 * (1 - Math.exp(-Math.max(0, since) / 285)));
        ctx.strokeStyle = colors[1];
        ctx.globalAlpha = shock * .11 * exposure;
        ctx.lineWidth = field * .039;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = colors[0];
        ctx.globalAlpha = shock * .48 * exposure;
        ctx.lineWidth = weight * 1.32;
        ctx.stroke();
      }

      for (let band = 0; band < COLORS.length; band++) {
        ctx.strokeStyle = colors[band];
        ctx.globalAlpha = rayAlpha * ((.54 - band * .04) + flash * .16);
        ctx.lineWidth = weight * (band < 2 ? .99 : .73);
        ctx.beginPath();
        const start = band * RAYS_PER_BAND * 5;
        const end = start + RAYS_PER_BAND * 5;
        for (let i = start; i < end; i += 5) {
          const x = rays[i], y = rays[i + 1];
          const length = rays[i + 2], vary = rays[i + 3];
          const sample = rays[i + 4];
          const step = sample | 0;
          const contourAt = lerp(wave[step * 3 + 2], wave[((step + 1) % WAVE_POINTS) * 3 + 2], sample - step);
          const rim = openingRadius + field * (band - 1) * .018 + contourAt;
          const from = lerp(burstRadius * (.012 + vary * .066 + band * .053), rim, opening);
          const spark = .92 + .085 * Math.sin(frameTime * 4.1 + vary * TAU);
          const amplitude = length * (spark + energy * .78) + Math.abs(contourAt / field) * (1.2 + energy);
          const to = lerp(burstRadius * (.095 + band * .066 + length * .70), rim + field * (.014 + amplitude * (.195 + band * .033)), opening);
          ctx.moveTo(x * from, y * from);
          ctx.lineTo(x * to - y * length * 3, y * to + x * length * 3);
        }
        ctx.stroke();
      }

      if (opening > .001) {
        const inkAlpha = opening * exposure;
        contour(openingRadius, .88, weight * 13, inkAlpha * .056, spectrum);
        contour(openingRadius + field * .016, .95, weight * 5, inkAlpha * .12, spectrum);
        contour(openingRadius, 1, weight * 1.45, inkAlpha * .70, spectrum);
        contour(openingRadius - field * .014, .69, weight * .62, inkAlpha * .37, colors[0]);
        contour(openingRadius + field * .030, 1.12, weight * .71, inkAlpha * .44, colors[4]);
      }

      for (let band = 0; band < COLORS.length; band++) {
        ctx.fillStyle = colors[band];
        ctx.globalAlpha = rayAlpha * (.66 - band * .049);
        ctx.beginPath();
        for (let i = band * 8; i < count * 8; i += COLORS.length * 8) {
          const jitter = Math.sin(frameTime * (1.65 + particles[i + 6] * 2.5) + particles[i + 5]);
          const burst = burstRadius * (.04 + band * .049 + particles[i + 2] * (.45 + band * .1));
          const flare = .016 * Math.sin(particles[i + 7] * 11 + frameTime * 2.8) * (1 + energy * 2.2);
          const ring = openingRadius + field * ((band - 1) * .016 + particles[i + 3] + flare + jitter * .006);
          const distance = lerp(burst, ring, opening);
          const slip = jitter * (1 + distance * .006) * particles[i + 6];
          const x = particles[i] * distance - particles[i + 1] * slip;
          const y = particles[i + 1] * distance + particles[i] * slip;
          const size = particles[i + 4] * weight;
          ctx.rect(x, y, size, size * .77);
        }
        ctx.fill();
      }
      ctx.restore();
    }

    function draw(time, level, delta) {
      ctx.save();
      ctx.translate(width / 2, height * .44);
      const keep = Math.exp(-Math.max(delta, 1) / 20);
      const exposure = Math.min(1.3, (1 - keep) / .565);
      const wide = time < 4040;
      if (initial || delta > 120) {
        ctx.clearRect(-width / 2, -height * .44, width, height);
        initial = false;
      } else {
        ctx.globalCompositeOperation = "destination-out";
        ctx.globalAlpha = 1 - keep;
        ctx.fillStyle = "#000";
        if (wide) ctx.fillRect(-width / 2, -height * .44, width, height);
        else ctx.fillRect(-extent, -extent, extent * 2, extent * 2);
      }

      ctx.globalCompositeOperation = "lighter";
      if (time < 1050) drawFlecks(time, exposure);
      if (time >= TIME.vortex && time <= 3770) drawBrush(time, exposure);

      if (time < 1330 || (time >= 3180 && time < TIME.ignition + 95)) {
        const glow = time < 1330
          ? ease(17, 260, time) * (1 - ease(735, 1330, time))
          : ease(3180, 3650, time) * (1 - ease(TIME.vacuum - 145, TIME.vacuum + 24, time))
            + ease(TIME.ignition - 40, TIME.ignition + 18, time) * (1 - ease(TIME.ignition + 21, TIME.ignition + 95, time));
        drawPoint(time, glow, exposure);
      }
      if (time >= TIME.ignition - 34) drawEnergy(time, level, exposure);
      ctx.restore();
    }

    return { draw, resize };
  }

  function play(options = {}) {
    if (active) return active.promise;
    if (!options.force && (seenInMemory || readFlag("sessionStorage", SEEN, false))) {
      notify(options.onDone, "seen");
      return Promise.resolve("seen");
    }
    seenInMemory = true;
    writeFlag("sessionStorage", SEEN, true);

    const overlay = element("div", "jarvis-intro");
    if (options.theme === "coral" || options.theme === "hologram") overlay.dataset.theme = options.theme;
    if (!overlay.dataset.theme || overlay.dataset.theme === (document.documentElement.matches('[data-theme="hologram"], [data-scheme="dark"]') ? "hologram" : "coral")) {
      overlay.dataset.useDeckTheme = "";
    }

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canvas = reduced ? null : element("canvas", "jarvis-intro__canvas");
    const ctx = canvas?.getContext("2d");
    const quiet = !ctx;
    const soundRequested = options.sound === true;
    let gated = soundRequested && !quiet;
    let muted = readFlag("localStorage", MUTE, mutedInMemory);
    const skip = element("button", "jarvis-intro__skip", "Skip");
    const wake = gated ? element("button", "jarvis-intro__wake") : null;
    const speaker = soundRequested ? speakerButton() : null;
    const copy = element("div", "jarvis-intro__copy");
    const announcement = element("div", "jarvis-intro__announcement");
    const message = typeof options.greeting === "string" ? options.greeting : "";
    const suppliedStatus = typeof options.status === "string" ? [options.status] : options.status;
    const statuses = DEFAULT_STATUS.map((fallback, index) => {
      const line = element("p", "jarvis-intro__status",
        typeof suppliedStatus?.[index] === "string" ? suppliedStatus[index] : fallback);
      line.dataset.line = ["boot", "memory", "voice"][index];
      return line;
    });
    const greeting = element("p", "jarvis-intro__greeting");
    const typed = element("span", "jarvis-intro__typed", quiet ? message : "");
    const caret = element("span", "jarvis-intro__caret");
    const characters = typeof Intl.Segmenter === "function"
      ? Array.from(new Intl.Segmenter().segment(message), ({ segment }) => segment)
      : Array.from(message);
    const textSteps = [""];
    for (const character of characters) textSteps.push(textSteps[textSteps.length - 1] + character);

    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Jarvis startup");
    copy.setAttribute("aria-hidden", "true");
    announcement.setAttribute("role", "status");
    announcement.setAttribute("aria-live", "polite");
    announcement.setAttribute("aria-atomic", "true");
    skip.type = "button";
    if (ctx) {
      canvas.setAttribute("aria-hidden", "true");
      overlay.append(canvas);
    } else {
      overlay.dataset.reduced = "";
    }
    if (wake) {
      overlay.dataset.gate = "";
      wake.type = "button";
      const dot = element("span", "jarvis-intro__wake-dot");
      dot.setAttribute("aria-hidden", "true");
      const touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches; // a phone has no Esc key
      wake.append(dot, element("span", "jarvis-intro__wake-label", touch ? "Tap to wake Jarvis" : "Click to wake Jarvis"),
        element("span", "jarvis-intro__wake-hint", touch ? "Tap Skip to go in" : "Press Esc to skip"));
      overlay.append(wake);
    }
    greeting.append(typed, caret);
    copy.append(...statuses, greeting);
    overlay.append(copy, announcement, skip);
    if (speaker) overlay.append(speaker);

    const previousFocus = document.activeElement;
    document.body.append(overlay);
    (wake || skip).focus({ preventScroll: true });
    const artwork = ctx && createArtwork(ctx, overlay);

    let elapsed = 0;
    let lastFrame = null;
    let lastPaint = null;
    let paintAt = 0;
    let artworkTime = 0;
    let frameId = 0;
    let fadeTimer = 0;
    let result;
    let resolve;
    let beat;
    let textIndex = -1;
    let currentLevel = 0;
    let springTarget = 0;
    let ownLevel = null;
    let analyser = null;
    let samples = null;
    let sound = null;
    let soundWait = 0;
    let borrowed = false;
    let suspended = false;
    let gesture = !soundRequested && Boolean(navigator.userActivation?.hasBeenActive);
    let greetingReady = false;
    let greetingSent = false;
    let fading = false;
    const promise = new Promise((done) => { resolve = done; });
    active = { promise, exit, setLevel, context, voiceWake };
    setLevel(options.analyser);
    updateSpeaker();

    function context() {
      if (sound?.context.state !== "running" || result) return null;
      borrowed = true;
      return sound.context;
    }

    function setLevel(source) {
      ownLevel = typeof source === "number" && Number.isFinite(source) ? clamp(source) : null;
      if (source === analyser && samples?.length === source?.fftSize) return;
      analyser = typeof source?.getFloatTimeDomainData === "function" && source.fftSize > 0 ? source : null;
      samples = analyser ? new Float32Array(analyser.fftSize) : null;
    }

    function smoothLevel(time, delta) {
      let target = ownLevel;
      if (analyser) {
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
        target = clamp(Math.sqrt(sum / samples.length) * 3.2);
      }
      if (target === null) target = .26 + .083 * Math.sin(time * .0045) + .052 * Math.sin(time * .0077);
      // The analytical critically damped response stays stable even after a long frame.
      const decay = Math.exp(-delta / 56);
      const displacement = springTarget - target;
      currentLevel = target + (currentLevel - target + displacement * delta / 56) * decay;
      springTarget = target + displacement * decay;
      return currentLevel;
    }

    function resize() {
      if (!ctx) return;
      const width = Math.max(1, overlay.clientWidth);
      const height = Math.max(1, overlay.clientHeight);
      const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1300000 / (width * height)));
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      artwork.resize(width, height);
      if (!document.hidden && !gated) artwork.draw(elapsed, currentLevel, 16.667);
    }

    function updateSpeaker() {
      if (!speaker) return;
      speaker.setAttribute("aria-pressed", String(muted));
      speaker.setAttribute("aria-label", muted ? "Unmute intro sound"
        : quiet && !gesture ? "Play intro sound" : "Mute intro sound");
    }

    function deliverGreeting() {
      if (greetingReady && gesture && !greetingSent && message) {
        greetingSent = true;
        notify(options.onGreeting, message);
      }
    }

    function setBeat(next, line) {
      if (beat === next) return;
      beat = next;
      overlay.dataset.beat = next;
      if (next === "greeting" || next === "quiet") {
        greetingReady = true;
        announcement.textContent = next === "quiet" && message ? statuses[0].textContent + " " + message : message || statuses[0].textContent;
        deliverGreeting();
      } else if (line) {
        announcement.textContent = line.textContent;
      }
    }

    function updateCopy(time) {
      if (quiet) {
        if (time >= 210) setBeat("quiet");
      } else if (time >= TIME.greeting && message) {
        setBeat("greeting");
        const typing = clamp((time - TIME.greeting) / 855);
        const index = Math.min(characters.length, Math.ceil((1 - (1 - typing) ** 1.29) * characters.length));
        if (index !== textIndex) {
          typed.textContent = textSteps[index];
          textIndex = index;
          if (typing >= 1 || index === characters.length) overlay.dataset.typed = "";
        }
      } else if (time >= TIME.voice) {
        setBeat("voice", statuses[2]);
      } else if (time >= TIME.memory) {
        setBeat("memory", statuses[1]);
      } else if (time >= TIME.vacuum - 170) {
        setBeat("blank");
      } else if (time >= TIME.boot) {
        setBeat("boot", statuses[0]);
      }
    }

    function timeStep(delta) {
      if (!sound || quiet) return elapsed + delta;
      if (suspended) return elapsed;
      const running = sound.context.state === "running";
      const audioTime = (sound.context.currentTime - sound.origin) * 1000;
      if (running && audioTime > elapsed) {
        soundWait = 0;
        return audioTime;
      }
      soundWait += delta;
      if ((running || !elapsed) && soundWait < 270) return elapsed;
      sound.stop({ skip: true, borrowed: false });
      sound = null;
      return elapsed + delta;
    }

    function frame(now) {
      frameId = 0;
      if (result || gated || document.hidden) return;
      const delta = lastFrame === null ? 0 : now - lastFrame;
      lastFrame = now;
      elapsed = timeStep(delta);
      const paint = artwork && elapsed > artworkTime && now >= paintAt - 1.2;
      const measure = paint && lastPaint !== null && typeof options.onFrame === "function";
      const cpuStart = measure ? performance.now() : 0;
      const end = quiet ? QUIET_END : TIME.end;
      const fade = quiet ? QUIET_FADE : TIME.dissolve;

      if (elapsed >= 1000 && !overlay.hasAttribute("data-skip")) overlay.dataset.skip = "";
      if (paint) {
        const motionDelta = elapsed - artworkTime;
        const level = elapsed >= TIME.ring - 640 ? smoothLevel(elapsed, motionDelta) : 0;
        artwork.draw(elapsed, level, motionDelta);
        if (sound && elapsed >= TIME.ring - 640) sound.update(elapsed, level);
        artworkTime = elapsed;
      }
      updateCopy(elapsed);
      if (!reduced && elapsed >= fade && !fading) {
        fading = true;
        overlay.dataset.leaving = "";
      }
      if (paint) {
        if (measure) options.onFrame(now - lastPaint, performance.now() - cpuStart, elapsed);
        paintAt = lastPaint === null ? now + PAINT_INTERVAL : Math.max(paintAt + PAINT_INTERVAL, now + PAINT_INTERVAL / 2);
        lastPaint = now;
      }
      if (result) return;
      if (elapsed >= end) exit("finished");
      else frameId = requestAnimationFrame(frame);
    }

    function visibility() {
      cancelAnimationFrame(frameId);
      frameId = 0;
      lastFrame = null;
      lastPaint = null;
      paintAt = 0;
      if (result || gated) return;
      if (document.hidden) {
        if (sound?.context.state === "running" && !borrowed) {
          suspended = true;
          sound.context.suspend().catch(() => { suspended = false; });
        }
      } else {
        if (suspended && sound) sound.context.resume().then(
          () => { suspended = false; }, () => { suspended = false; });
        frameId = requestAnimationFrame(frame);
      }
    }

    function startSound() {
      if (sound) return;
      try {
        sound = window.jarvisIntroSound?.open(TIME, { quiet, muted }) || null;
        const attempted = sound;
        attempted?.ready.catch(() => {
          attempted.stop({ skip: true, borrowed: false });
          if (sound === attempted) sound = null;
        });
      } catch (error) {
        console.warn("Jarvis intro audio is unavailable", error);
      }
    }

    // Saying the wake phrase does what a click on the wake screen does.
    function voiceWake() {
      if (!gated || result) return false;
      activate({ isTrusted: true });
      return true;
    }

    function activate(event) {
      if (!event.isTrusted) return;
      gesture = true;
      startSound();
      updateSpeaker();
      if (gated) {
        gated = false;
        overlay.removeAttribute("data-gate");
        wake.disabled = true;
        skip.focus({ preventScroll: true });
        visibility();
      }
      deliverGreeting();
    }

    function silenceEvent(event) {
      event.preventDefault();
      event.stopPropagation();
    }

    function click(event) {
      silenceEvent(event);
      if (result) return;
      if (skip.contains(event.target)) {
        exit("skipped");
      } else if (gated) {
        activate(event);
      } else if (speaker?.contains(event.target)) {
        if (quiet && !gesture && !muted && !fading) {
          activate(event);
        } else {
          muted = !muted;
          mutedInMemory = muted;
          writeFlag("localStorage", MUTE, muted);
          if (quiet && !gesture && !muted && !fading) activate(event);
          sound?.setMute(muted);
          updateSpeaker();
        }
      } else if (quiet && soundRequested && !gesture && !fading) {
        activate(event);
      } else {
        exit("skipped");
      }
    }

    function key(event) {
      const focused = document.activeElement;
      if (!gated && (focused === speaker || focused === skip) && (event.key === "Enter" || event.key === " ")) return;
      silenceEvent(event);
      if (event.repeat || result) return;
      if (event.key === "Escape") exit("skipped");
      else if (gated) activate(event);
      else if (event.key === "Tab") (speaker && focused === skip ? speaker : skip).focus({ preventScroll: true });
      else exit("skipped");
    }

    function exit(reason) {
      if (result) return promise;
      result = reason;
      cancelAnimationFrame(frameId);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("resize", resize);
      sound?.stop({ skip: reason === "skipped", fade: reason === "skipped" || quiet, borrowed });
      if (reason === "finished" || gated || reduced) {
        cleanup();
      } else {
        overlay.dataset.leaving = "";
        overlay.addEventListener("transitionend", onTransitionEnd);
        fadeTimer = window.setTimeout(cleanup, (quiet ? 410 : 700) + 50);
      }
      return promise;
    }

    function onTransitionEnd(event) {
      if (event.target === overlay && event.propertyName === "opacity") cleanup();
    }

    function cleanup() {
      window.clearTimeout(fadeTimer);
      window.removeEventListener("keydown", key, true);
      overlay.removeEventListener("click", click);
      overlay.removeEventListener("transitionend", onTransitionEnd);
      const restoreFocus = overlay.contains(document.activeElement);
      overlay.remove();
      if (canvas) canvas.width = canvas.height = 0;
      if (restoreFocus && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
      active = null;
      resolve(result);
      notify(options.onDone, result);
    }

    if (ctx) {
      window.addEventListener("resize", resize);
      resize();
    }
    overlay.addEventListener("click", click);
    window.addEventListener("keydown", key, true);
    document.addEventListener("visibilitychange", visibility);
    visibility();
    return promise;
  }

  window.jarvisIntro = {
    play,
    gate(options) { return play({ ...options, sound: true }); },
    skip() { return active?.exit("skipped"); },
    voiceWake() { return active?.voiceWake() || false; },
    setLevel(source) { active?.setLevel(source); },
    audioContext() { return active?.context() || null; },
    timeline: TIME,
  };
})();
