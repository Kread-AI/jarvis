(() => {
  "use strict";

  const SILENT = .0001;
  const seconds = (value) => value / 1000;
  const limit = (value) => Math.min(1, Math.max(0, value));

  function noiseBuffer(context) {
    const length = context.sampleRate * 4;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const samples = buffer.getChannelData(0);
    let seed = 517893;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      samples[i] = seed / 2147483648 - 1;
    }
    return buffer;
  }

  function build(context, timing, origin, { quiet = false, muted = false } = {}) {
    const at = (time) => origin + seconds(time);
    const bus = context.createGain();
    const output = context.createGain();
    const highpass = context.createBiquadFilter();
    const limiter = context.createDynamicsCompressor();
    highpass.type = "highpass";
    highpass.frequency.value = 24;
    highpass.Q.value = .55;
    limiter.threshold.value = -7;
    limiter.knee.value = 5;
    limiter.ratio.value = 16;
    limiter.attack.value = .003;
    limiter.release.value = .18;
    output.gain.value = muted ? 0 : .3162;
    bus.connect(highpass).connect(limiter).connect(output).connect(context.destination);
    const noise = quiet ? null : noiseBuffer(context);

    // Two unequal, damped feedback taps give the bright cues a short stereo tail.
    const space = context.createGain();
    const room = context.createGain();
    space.gain.value = .36;
    room.gain.value = .27;
    room.connect(bus);
    const taps = [room];
    for (const [length, pan, tone] of [[.041, -.72, 2800], [.067, .72, 2150]]) {
      const delay = context.createDelay(.15);
      const low = context.createBiquadFilter();
      const feedback = context.createGain();
      const stereo = context.createStereoPanner();
      delay.delayTime.value = length;
      low.type = "lowpass";
      low.frequency.value = tone;
      low.Q.value = .32;
      stereo.pan.value = pan;
      feedback.gain.value = .24;
      space.connect(delay).connect(low).connect(stereo).connect(room);
      low.connect(feedback).connect(delay);
      taps.push(delay, low, stereo, feedback);
    }

    function envelope(param, start, attack, hold, end, peak) {
      param.setValueAtTime(SILENT, at(start));
      param.linearRampToValueAtTime(peak, at(start + attack));
      param.setValueAtTime(peak, at(start + attack + hold));
      param.exponentialRampToValueAtTime(SILENT, at(end));
    }

    function route(node, pan, wet, target) {
      const position = context.createStereoPanner();
      position.pan.value = pan;
      node.connect(position).connect(target);
      if (wet) position.connect(space);
    }

    function tone({
      start, end, from, to = from, peak, attack = 22, hold = 0, type = "sine",
      pan = 0, vibrato = 0, detune = 0, wet = false, target = bus,
    }) {
      const oscillator = context.createOscillator();
      const volume = context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(from, at(start));
      oscillator.frequency.exponentialRampToValueAtTime(to, at(end));
      oscillator.detune.value = detune;
      envelope(volume.gain, start, attack, hold, end, peak);
      oscillator.connect(volume);
      route(volume, pan, wet, target);
      if (vibrato) {
        const lfo = context.createOscillator();
        const depth = context.createGain();
        lfo.frequency.value = 2.1 + (pan + 1) * .31;
        depth.gain.value = vibrato;
        lfo.connect(depth).connect(oscillator.detune);
        lfo.start(at(start));
        lfo.stop(at(end));
      }
      oscillator.start(at(start));
      oscillator.stop(at(end) + .002);
    }

    function air({
      start, end, from, to, peak, attack, hold = 0, pan = 0, wet = false,
      type = "bandpass", resonance = .85, offset = 0,
    }) {
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const volume = context.createGain();
      source.buffer = noise;
      source.loop = true;
      filter.type = type;
      filter.Q.value = resonance;
      filter.frequency.setValueAtTime(from, at(start));
      filter.frequency.exponentialRampToValueAtTime(to, at(end));
      envelope(volume.gain, start, attack, hold, end, peak);
      source.connect(filter).connect(volume);
      route(volume, pan, wet, bus);
      source.start(at(start), offset);
      source.stop(at(end) + .002);
    }

    function blip(time, base, peak) {
      tone({ start: time, end: time + 110, from: base, to: base * 1.008, peak, attack: 9, pan: -.15, wet: true });
      tone({ start: time + 74, end: time + 218, from: base * 1.5, peak: peak * .68, attack: 12, pan: .15, wet: true });
    }

    let ringGain;
    let ringFilter;
    if (quiet) {
      tone({ start: 22, end: 840, from: 174.61, peak: .095, attack: 110, pan: -.19, wet: true });
      tone({ start: 135, end: 950, from: 261.63, peak: .054, attack: 160, pan: .19, wet: true });
      tone({ start: 220, end: 960, from: 349.23, peak: .025, attack: 142, wet: true });
    } else {
      // Air and mains hum are deliberately faint under the directional flecks.
      air({ start: 0, end: timing.vacuum + 10, from: 300, to: 185, peak: .061, attack: 390, hold: 3920, type: "lowpass" });
      tone({ start: 0, end: timing.vacuum + 10, from: 47, to: 54, peak: .123, attack: 550, hold: 3460 });
      tone({ start: 180, end: timing.vacuum, from: 82, to: 72, peak: .043, attack: 660, hold: 3060, pan: .18 });
      for (let i = 0; i < timing.flecks.length; i++) {
        const tick = timing.flecks[i];
        air({ start: tick, end: tick + 27 + i * 3, from: 1900 + i * 470, to: 1120 + i * 430,
          peak: .16 + i % 2 * .045, attack: 3, pan: i % 2 ? .77 : -.76, resonance: 1.75, offset: i * .21 });
        tone({ start: tick + 2, end: tick + 31, from: 420 + i * 86, to: 280 + i * 48,
          peak: .042, attack: 4, pan: i % 2 ? .64 : -.66 });
      }

      const wind = timing.vortex;
      const inhale = timing.vacuum - 35;
      air({ start: wind, end: inhale, from: 185, to: 2650, peak: .34, attack: 2080,
        hold: 1140, pan: -.43, resonance: .67, offset: .9, wet: true });
      air({ start: wind + 118, end: inhale, from: 255, to: 1490, peak: .28, attack: 2140,
        hold: 1000, pan: .47, resonance: .74, offset: 1.58, wet: true });
      const padFilter = context.createBiquadFilter();
      padFilter.type = "lowpass";
      padFilter.Q.value = .56;
      padFilter.frequency.setValueAtTime(180, at(wind));
      padFilter.frequency.exponentialRampToValueAtTime(1020, at(timing.fold));
      padFilter.frequency.exponentialRampToValueAtTime(215, at(inhale));
      padFilter.connect(bus);
      tone({ start: wind + 162, end: inhale, from: 51, to: 146, peak: .175, attack: 2340,
        hold: 650, pan: -.24, vibrato: 15, target: padFilter });
      tone({ start: wind + 296, end: inhale, from: 66, to: 198, peak: .083, attack: 2420,
        hold: 420, type: "sawtooth", pan: .43, vibrato: 13, target: padFilter });
      tone({ start: timing.fold - 325, end: timing.vacuum + 21, from: 39, to: 54, peak: .35, attack: 1210, hold: 780 });
      blip(timing.boot + 80, 271, .048);

      const impact = timing.ignition;
      const boom = context.createOscillator();
      const boomGain = context.createGain();
      boom.frequency.setValueAtTime(91, at(impact));
      boom.frequency.exponentialRampToValueAtTime(36, at(impact + 260));
      boom.frequency.exponentialRampToValueAtTime(33, at(impact + 1490));
      envelope(boomGain.gain, impact, 8, 54, impact + 1620, .79);
      boom.connect(boomGain).connect(bus);
      boom.start(at(impact));
      boom.stop(at(impact + 1625));
      air({ start: impact, end: impact + 890, from: 4900, to: 370, peak: .63, attack: 11, hold: 56,
        type: "lowpass", resonance: .58, offset: 1.92, wet: true });
      air({ start: impact + 31, end: impact + 695, from: 7200, to: 770, peak: .265, attack: 37,
        pan: .44, resonance: .73, offset: .41, wet: true });
      air({ start: impact + 77, end: impact + 573, from: 5100, to: 560, peak: .225, attack: 49,
        pan: -.53, resonance: 1.03, offset: 2.45, wet: true });
      for (let i = 0; i < 8; i++) {
        const partial = 320 * (1 + i * .615) * (1 + (i % 3 - 1) * .027);
        tone({ start: impact + 14 + i * 9, end: impact + 620 + (8 - i) * 91,
          from: partial, to: partial * (1 - .016 * (i % 3 + 1)), peak: .146 / (1 + i * .56),
          attack: 13 + i * 3, pan: (i % 2 ? 1 : -1) * (.18 + i * .061), wet: true });
      }

      // The opening acquires a pitched center as the bloom turns into a ring.
      ringFilter = context.createBiquadFilter();
      ringFilter.type = "lowpass";
      ringFilter.Q.value = .48;
      ringGain = context.createGain();
      ringFilter.frequency.value = 840;
      ringGain.gain.value = .64;
      ringFilter.connect(ringGain).connect(bus);
      ringGain.connect(space);
      const resonance = timing.ring - 1030;
      for (let i = 0; i < 5; i++) {
        const pitch = [130.81, 196, 261.63, 329.63, 392][i];
        tone({ start: resonance + i * 68, end: timing.end - 75, from: pitch,
          peak: .205 / (1 + i * .61), attack: 550 + i * 57, hold: 1425,
          type: i >= 2 ? "triangle" : "sine", pan: (i - 2) * .29, vibrato: 7 + i * 1.3,
          detune: i % 2 ? 5 : -3, target: ringFilter });
      }
      blip(timing.memory, 392, .077);
      blip(timing.voice, 493.88, .067);
      for (let i = 0; i < 4; i++) {
        tone({ start: timing.greeting + i * 52, end: timing.end - 72, from: [130.81, 261.63, 329.63, 523.25][i],
          peak: .15 / (1 + i * .53), attack: 100 + i * 34, hold: 540, pan: (i - 1.5) * .25, wet: true });
      }
    }

    const tail = quiet ? 1030 : timing.end;
    bus.gain.setValueAtTime(1, at(quiet ? 710 : timing.dissolve));
    bus.gain.linearRampToValueAtTime(0, at(tail - 12));
    return { output, bus, space, taps, ringFilter, ringGain };
  }

  function open(timing, options) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return null;
    let context;
    try {
      context = new Audio({ latencyHint: "interactive" });
      // Request playback synchronously in the trusted handler before building the graph.
      const ready = context.resume();
      const origin = context.currentTime + .055;
      const graph = build(context, timing, origin, options);
      let stopped = false;
      let lastModulation = 0;
      return {
        context, ready, origin,
        setMute(muted) {
          if (stopped) return;
          graph.output.gain.setTargetAtTime(muted ? 0 : .3162, context.currentTime, .025);
        },
        update(time, level) {
          if (stopped || !graph.ringGain || context.currentTime - lastModulation < .038) return;
          const now = context.currentTime;
          lastModulation = now;
          const energy = limit(level);
          graph.ringGain.gain.setTargetAtTime(.52 + .66 * energy, now, .09);
          graph.ringFilter.frequency.setTargetAtTime(760 + 2050 * energy + 170 * Math.sin(time * .002), now, .11);
        },
        stop({ skip, borrowed, fade = skip }) {
          if (stopped) return;
          stopped = true;
          const disconnect = () => {
            graph.output.disconnect();
            graph.bus.disconnect();
            graph.space.disconnect();
            for (const node of graph.taps) node.disconnect();
            if ((skip || !borrowed) && context.state !== "closed") context.close().catch(() => {});
          };
          if (!fade || context.state !== "running") {
            disconnect();
            return;
          }
          const now = context.currentTime;
          const gain = graph.output.gain;
          if (typeof gain.cancelAndHoldAtTime === "function") gain.cancelAndHoldAtTime(now);
          else {
            const value = gain.value;
            gain.cancelScheduledValues(now);
            gain.setValueAtTime(value, now);
          }
          gain.linearRampToValueAtTime(0, now + .15);
          window.setTimeout(disconnect, 155);
        },
      };
    } catch (error) {
      if (context && context.state !== "closed") context.close().catch(() => {});
      throw error;
    }
  }

  async function render(timing, { quiet = false, sampleRate = 48000 } = {}) {
    const duration = quiet ? 1.08 : seconds(timing.end) + .09;
    const context = new OfflineAudioContext(2, Math.ceil(duration * sampleRate), sampleRate);
    const origin = .035;
    const graph = build(context, timing, origin, { quiet });
    if (graph.ringGain) {
      // Match the unassisted level animation when there is no live voice stream.
      for (let t = timing.ring - 1030; t < timing.end; t += 45) {
        const level = .26 + .083 * Math.sin(t * .0045) + .052 * Math.sin(t * .0077);
        graph.ringGain.gain.setTargetAtTime(.52 + .66 * level, origin + seconds(t), .09);
        graph.ringFilter.frequency.setTargetAtTime(760 + 2050 * level + 170 * Math.sin(t * .002), origin + seconds(t), .11);
      }
    }
    return context.startRendering();
  }

  window.jarvisIntroSound = { open, render };
})();
