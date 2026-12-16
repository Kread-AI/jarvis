(function () {
  "use strict";

  const WIDTH = 720;
  const HEIGHT = 380;
  const TAU = Math.PI * 2;
  const HOLE = { x: 376, y: -64 };
  const MILESTONES = [
    { min: 0, name: "Solar system", x: 0, y: 0, zoom: 1 },
    { min: 15, name: "Outer reaches", x: 8, y: -3, zoom: .875 },
    { min: 40, name: "Neighboring systems", x: 18, y: -5, zoom: .75 },
    { min: 100, name: "Nebulae and star clusters", x: 27, y: -12, zoom: .64 },
    { min: 250, name: "Black hole", x: 131, y: -23, zoom: .555 },
    { min: 500, name: "Galaxy", x: 337, y: -52, zoom: .36 },
    { min: 1000, name: "Cosmic web", x: 840, y: -24, zoom: .18 }
  ];
  const VOICES = {
    idle: "Standby",
    listening: "Listening",
    thinking: "Thinking",
    speaking: "Speaking",
    error: "Error"
  };

  const CORAL_SUN = { name: "Sun", colors: [[231,87,55],[255,246,209]] };

  const PALETTES = {
    frost: {
      field: "#1c1522",
      sky: ["#422334", "#2f1b2d", "#241725", "#1c1522"],
      stars: ["#ffd8c9", "#f4a993", "#eed0ec", "#c3c1e9", "#ffd7a7"],
      orbit: "rgba(245,181,163,.42)", moonOrbit: "#ddb4ab6e",
      guide: "#fbc1c332", tick: "#fec5bd6b",
      sun: "255,147,101", flare: "255,214,170", sunEdge: "#ffe6bec9",
      sunBody: CORAL_SUN,
      memory: "255,156,131", memoryCore: "#ffdfc9",
      voice: { idle: "242,186,176", listening: "167,230,207", thinking: "222,209,255", speaking: "255,203,172" },
      galaxy: [[172,78,133], [255,197,156]], galaxyDust: ["#ffceb4", "#e7a6d3", "#fbb4ac", "#fff0d6"]
    },
    hologram: {
      field: "#101b29",
      sky: ["#142a3d", "#111f30", "#0e1b2a", "#101b29"],
      stars: ["#d3ebff", "#9cbbd9", "#bad1ed", "#93cce0", "#aabdee"],
      orbit: "rgba(161,204,237,.42)", moonOrbit: "#a6c8df53",
      guide: "#94c9f129", tick: "#95cafa59",
      sun: "112,199,255", flare: "179,225,255", sunEdge: "#e7faffc9",
      memory: "103,203,255", memoryCore: "#e0f6ff",
      voice: { idle: "127,180,222", listening: "161,220,255", thinking: "173,193,255", speaking: "146,239,255" },
      galaxy: [[99,128,214], [191,229,255]], galaxyDust: ["#d3ebff", "#95c7f2", "#afbcff", "#e8fbff"]
    }
  };
  const PLANETS = [
    { name: "Mercury", orbit: 51, size: 4.1, phase: 2.72, speed: .175, colors: [[51,39,38],[173,138,112]] },
    { name: "Venus", orbit: 83, size: 8.4, phase: 4.14, speed: .135, colors: [[118,67,44],[236,189,121]], bands: 13 },
    { name: "Earth", orbit: 121, size: 10.1, phase: 1.11, speed: .105, colors: [[14,47,99],[43,154,188]] },
    { name: "Mars", orbit: 155, size: 6.8, phase: 3.48, speed: .085, colors: [[87,33,32],[222,111,73]] },
    { name: "Jupiter", orbit: 214, size: 25, phase: .57, speed: .06, colors: [[100,55,50],[245,197,145]], bands: 26 },
    { name: "Saturn", orbit: 255, size: 20, phase: 2.33, speed: .045, colors: [[102,65,47],[239,201,136]], bands: 19 },
    { name: "Uranus", orbit: 288, size: 13.5, phase: 4.43, speed: .03, colors: [[31,80,86],[155,217,209]], bands: 11 },
    { name: "Neptune", orbit: 326, size: 12, phase: 5.72, speed: .02, colors: [[24,39,104],[91,147,223]], bands: 12 }
  ];
  const SUN = { name: "Sun", colors: [[121,185,229],[255,255,255]] };
  const MOON = { name: "Moon", colors: [[58,49,49],[204,192,170]] };
  const DWARF = { name: "Dwarf", colors: [[72,41,49],[205,152,142]] };

  const dustColors = ["#8ba0b6", "#6688ac", "#9fabc6", "#729bb3", "#b7d4e8"];
  const tauStep = Math.PI * (3 - Math.sqrt(5));
  const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
  const mix = (a, b, weight) => a + (b - a) * weight;
  const smooth = value => value * value * (3 - 2 * value);
  const rgb = (color, alpha) => "rgba(" + color + "," + clamp(alpha) + ")";

  function random(seed) {
    return function () {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function separateNoise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const dx = smooth(x - ix);
    const dy = smooth(y - iy);
    const hash = (a, b) => {
      const value = Math.imul(a, 374761393) + Math.imul(b, 668265263);
      return ((Math.imul(value ^ (value >>> 13), 1274126177) >>> 9) & 8191) / 8191;
    };
    return mix(mix(hash(ix, iy), hash(ix + 1, iy), dx),
      mix(hash(ix, iy + 1), hash(ix + 1, iy + 1), dx), dy);
  }

  function terrain(x, y) {
    return .58 * separateNoise(x, y) + .28 * separateNoise(x * 2.2 + 9, y * 2.2)
      + .14 * separateNoise(x * 5.1, y * 5.1 + 14);
  }

  function surface(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext("2d");
  }

  function ellipse(ctx, x, y, rx, ry, angle = 0, start = 0, end = TAU) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, angle, start, end);
  }

  function line(ctx, x1, y1, x2, y2) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function glow(ctx, x, y, size, color, intensity = 1, inner = 0) {
    const gradient = ctx.createRadialGradient(x, y, inner, x, y, size);
    gradient.addColorStop(0, rgb(color, intensity));
    gradient.addColorStop(.29, rgb(color, intensity * .36));
    gradient.addColorStop(.67, rgb(color, intensity * .065));
    gradient.addColorStop(1, rgb(color, 0));
    ctx.fillStyle = gradient;
    ctx.fillRect(x - size, y - size, size * 2, size * 2);
  }

  function sparkle(ctx, x, y, size, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size * .16, y - size * .15);
    ctx.lineTo(x + size * .72, y);
    ctx.lineTo(x + size * .16, y + size * .15);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - size * .16, y + size * .15);
    ctx.lineTo(x - size * .72, y);
    ctx.lineTo(x - size * .16, y - size * .15);
    ctx.closePath();
    ctx.fill();
  }

  const sprites = new Map();

  function makeSphere(body) {
    const isSun = body.name === "Sun";
    const size = isSun ? 152 : 104;
    const ctx = surface(size, size);
    const frame = ctx.createImageData(size, size);
    const half = size / 2;
    const [low, high] = body.colors;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x + .5 - half) / (half - 1);
        const v = (y + .5 - half) / (half - 1);
        const square = u * u + v * v;
        if (square > 1) continue;

        const z = Math.sqrt(1 - square);
        const longitude = Math.atan2(u, z);
        const latitude = Math.asin(v);
        const grain = terrain(longitude * 8 + 27, latitude * 8 + 16);
        const detail = separateNoise(x * .76, y * .76);
        let tint = clamp(grain * 1.48 - .18);
        let light = .18 + .95 * clamp(-.57 * u - .42 * v + .72 * z);
        let darkColor = low;
        let brightColor = high;

        if (body.bands) {
          const flow = .48 * Math.sin(latitude * body.bands + grain * 4.4 + u * u * v * 4)
            + .15 * Math.sin(latitude * body.bands * 2.4 + grain * 3.9 + longitude);
          tint = clamp(.46 + flow + (grain - .5) * .39);
          if (body.name === "Jupiter") {
            const storm = Math.hypot((u - .41) / .26, (v - .28) / .105);
            if (storm < 1) {
              darkColor = [114, 60, 50];
              brightColor = [249, 152, 114];
              tint = .72 - .33 * Math.sin(storm * 12);
            }
          }
        }

        if (body.name === "Earth") {
          const land = terrain(longitude * 3.1 + 53, latitude * 3.4 + 6);
          if (land > .53) {
            darkColor = [41, 68, 47];
            brightColor = [153, 150, 85];
            tint = clamp(grain * 1.5);
          }
          const cloud = clamp((terrain(longitude * 4.5 + latitude * 2.2 + 5, latitude * 7 + 21) - .53) * 4);
          brightColor = brightColor.map((channel, i) => mix(channel, [234, 232, 218][i], cloud));
          tint = mix(tint, .85, cloud * .7);
        }

        if (isSun) {
          const cells = separateNoise(longitude * 49 + 20, latitude * 43 + 14);
          tint = clamp(.59 + (.5 - grain) * .54 + (cells - .5) * .37);
          light = .72 + .35 * z;
        }

        const rim = (1 - z) ** 3 * clamp(.73 - u * .33 - v * .31);
        const index = (y * size + x) * 4;
        for (let channel = 0; channel < 3; channel++) {
          const atmosphere = body.name === "Earth" ? [64, 142, 203][channel] : high[channel] * .42;
          frame.data[index + channel] = mix(darkColor[channel], brightColor[channel], tint)
            * light * (.94 + detail * .12) + atmosphere * rim;
        }
        frame.data[index + 3] = clamp((1 - Math.sqrt(square)) * half) * 255;
      }
    }
    ctx.putImageData(frame, 0, 0);
    return ctx.canvas;
  }

  function sphere(ctx, body, x, y, radius, rotation = 0) {
    if (!sprites.has(body)) sprites.set(body, makeSphere(body));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.drawImage(sprites.get(body), -radius, -radius, radius * 2, radius * 2);
    ctx.restore();
  }

  const backdropRandom = random(92057);
  const backgroundStars = Array.from({ length: 245 }, (_, index) => ({
    x: backdropRandom() * WIDTH,
    y: backdropRandom() * HEIGHT,
    size: .28 + backdropRandom() ** 2.7 * 1.18,
    alpha: .13 + backdropRandom() * .47,
    colorIndex: index % dustColors.length
  }));

  const STAR_LIMIT = 1000;
  function memoryStar(index) {
    const angle = (index * .3819660112501051 % 1) * TAU;
    const radius = .18 + .80 * Math.sqrt((index * .754877666) % 1);
    return {
      x: WIDTH / 2 + Math.cos(angle) * radius * 338,
      y: HEIGHT / 2 + Math.sin(angle) * radius * 160,
      size: .43 + (index % 7 === 0 ? .45 : 0),
      colorIndex: index % dustColors.length
    };
  }


  const BRAIN_TINTS = {
    claude: [255, 149, 105],
    openai: [83, 239, 184],
    meta: [196, 144, 255]
  };
  const tintedPalettes = new Map();

  function paletteFor(theme, brain) {
    const base = PALETTES[theme];
    if (!Object.hasOwn(BRAIN_TINTS, brain)) return base;
    const key = theme + "/" + brain;
    if (!tintedPalettes.has(key)) {
      const tint = BRAIN_TINTS[brain];
      const tone = (source, amount) => source.split(",").map((value, index) =>
        Math.round(mix(Number(value), tint[index], amount))).join(",");
      tintedPalettes.set(key, {
        ...base,
        sun: tone(base.sun, .76),
        flare: tone(base.flare, .54),
        floor: tone(base.sun, .78),
        guide: rgb(tone(base.sun, .52), .20),
        tick: rgb(tone(base.flare, .50), .44),
        voice: { ...base.voice, idle: tone(base.voice.idle, .66) }
      });
    }
    return tintedPalettes.get(key);
  }

  function paintFloor(ctx, color, strength) {
    const horizon = 239;
    const bottom = HEIGHT;
    const center = WIDTH / 2;
    const depth = bottom - horizon;
    const fade = ctx.createLinearGradient(0, horizon, 0, bottom);
    fade.addColorStop(0, rgb(color, 0));
    fade.addColorStop(.63, rgb(color, strength));
    fade.addColorStop(1, rgb(color, strength * .48));

    ctx.save();
    ctx.strokeStyle = fade;
    ctx.lineWidth = .72;
    ctx.beginPath();
    for (let rail = -13; rail <= 13; rail++) {
      ctx.moveTo(center + rail * 8, horizon);
      ctx.lineTo(center + rail * 56, bottom);
    }
    for (const position of [.08, .16, .26, .39, .54, .73, .96]) {
      const y = horizon + position * depth;
      ctx.moveTo(0, y);
      ctx.lineTo(WIDTH, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function paintBackdrop(ctx, count, palette, gridStrength) {
    const haze = ctx.createRadialGradient(360, 178, 15, 360, 178, 400);
    palette.sky.forEach((color, index) => haze.addColorStop([0, .48, .78, 1][index], color));
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    if (palette.sunBody) {
      ctx.save();
      ctx.translate(WIDTH / 2, HEIGHT / 2);
      ctx.rotate(-.32);
      ctx.scale(1, .32);
      glow(ctx, -100, -47, 342, "205,93,91", .26);
      glow(ctx, 132, 54, 303, "159,79,123", .35);
      glow(ctx, 72, 19, 190, "224,112,101", .12);
      ctx.restore();
    }

    // Blend the cached sky into the well where the contained view leaves spare space.
    for (const [width, height] of [[WIDTH, 0], [0, HEIGHT]]) {
      const edges = ctx.createLinearGradient(0, 0, width, height);
      edges.addColorStop(0, palette.field);
      edges.addColorStop(.18, palette.field + "00");
      edges.addColorStop(.82, palette.field + "00");
      edges.addColorStop(1, palette.field);
      ctx.fillStyle = edges;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    paintFloor(ctx, palette.floor || palette.sun, gridStrength);

    for (const star of backgroundStars) {
      ctx.globalAlpha = star.alpha;
      ctx.fillStyle = palette.stars[star.colorIndex];
      ctx.fillRect(star.x, star.y, star.size, star.size);
    }
    ctx.globalAlpha = 1;

    const first = Math.max(1, count - STAR_LIMIT + 1);
    for (let index = first; index <= count; index++) {
      const star = memoryStar(index);
      ctx.globalAlpha = index % 7 === 0 ? .77 : .44;
      ctx.fillStyle = palette.stars[star.colorIndex];
      ctx.fillRect(star.x, star.y, star.size, star.size);
    }
    ctx.globalAlpha = 1;
  }

  function paintNewestStar(ctx, count, age, reduced, palette) {
    if (!count) return;
    const star = memoryStar(count);
    const flash = reduced ? 0 : Math.max(0, 1 - age / 1.35);
    glow(ctx, star.x, star.y, 11 + flash * 15, palette.memory, .6 + flash * .4);
    sparkle(ctx, star.x, star.y, 3.5 + flash * 5, palette.memoryCore);
    ctx.strokeStyle = rgb(palette.memory, .57);
    ellipse(ctx, star.x, star.y, 5.8 + flash * 9, 5.8 + flash * 9);
    ctx.lineWidth = .7;
    ctx.stroke();
  }

  const orbitTilt = -.135;
  const orbitFlat = .505;

  function orbitPoint(radius, angle) {
    const x = radius * Math.cos(angle);
    const y = radius * orbitFlat * Math.sin(angle);
    return {
      x: x * Math.cos(orbitTilt) - y * Math.sin(orbitTilt),
      y: x * Math.sin(orbitTilt) + y * Math.cos(orbitTilt)
    };
  }

  function makeBelt(count, radius, spread, seed, icy = false) {
    const shift = random(seed);
    return Array.from({ length: count }, (_, index) => {
      const thickness = (shift() + shift() - 1) * spread;
      const p = orbitPoint(radius + thickness, index * tauStep + shift() * .09);
      return { ...p, size: .65 + shift() ** 3 * 2.2, alpha: .18 + shift() * .66,
        color: icy ? (index % 3 === 0 ? "#d5d6e5" : "#a2bac8") : dustColors[index % 3] };
    });
  }

  const asteroidBelt = bakeBelt(380, 181, 12, 9179);
  const iceBelt = bakeBelt(530, 369, 22, 3827, true);

  function bakeBelt(count, radius, spread, seed, icy) {
    const ctx = surface(820, 440);
    ctx.translate(410, 220);
    for (const rock of makeBelt(count, radius, spread, seed, icy)) {
      ctx.globalAlpha = rock.alpha;
      ctx.fillStyle = rock.color;
      ctx.fillRect(rock.x, rock.y, rock.size, rock.size * .76);
    }
    return ctx.canvas;
  }

  function paintSun(ctx, time, palette) {
    glow(ctx, 0, 0, 118, palette.sun, .30);
    glow(ctx, 0, 0, 70, palette.sun, .68, 11);
    glow(ctx, 0, 0, 47, palette.sun, .79, 22);

    const rng = random(192);
    ctx.lineWidth = .62;
    for (let index = 0; index < 28; index++) {
      const angle = index * tauStep + time * .025;
      const width = .07 + rng() * .22;
      const radius = 29.5 + rng() * 5.5;
      const height = 5 + rng() * 11;
      ctx.strokeStyle = rgb(palette.flare, .26 + rng() * .43);
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle - width) * 28, Math.sin(angle - width) * 28);
      ctx.quadraticCurveTo(Math.cos(angle) * (radius + height), Math.sin(angle) * (radius + height),
        Math.cos(angle + width) * 29, Math.sin(angle + width) * 29);
      ctx.stroke();
    }
    sphere(ctx, palette.sunBody || SUN, 0, 0, 30, time * .013);
    ctx.strokeStyle = palette.sunEdge;
    ctx.lineWidth = .85;
    ellipse(ctx, 0, 0, 29.5, 29.5);
    ctx.stroke();
  }

  function saturnRings(ctx, x, y, radius, front) {
    const rings = [
      [1.34, 1.49, "#e4ad6a75"],
      [1.51, 1.7, "#c59a708c"],
      [1.73, 1.91, "#efd1a1b8"],
      [1.96, 2.03, "#ffd68b6f"]
    ];
    for (const [inner, outer, color] of rings) {
      const middle = (inner + outer) / 2;
      ctx.strokeStyle = color;
      ctx.lineWidth = radius * (outer - inner) * .66;
      ellipse(ctx, x, y, radius * middle, radius * middle * .31, -.34,
        front ? 0 : Math.PI, front ? Math.PI : TAU);
      ctx.stroke();
    }
  }

  function paintPlanet(ctx, planet, p, t, detail, outer, palette) {
    const { name, size } = planet;
    if (name === "Saturn") saturnRings(ctx, p.x, p.y, size, false);
    if (detail > .4 && size > 8) glow(ctx, p.x, p.y, size * 1.65, planet.colors[1].join(","), .12, size * .71);
    const roll = planet.bands ? (name === "Saturn" ? -.34 : -.16) : Math.atan2(p.y, p.x) - .58;
    sphere(ctx, planet, p.x, p.y, size, roll);
    if (name === "Saturn") saturnRings(ctx, p.x, p.y, size, true);

    const moonCount = { Earth: 1, Jupiter: 4, Saturn: 2, Neptune: 1 }[name];
    if (!moonCount || outer <= 0) return;
    ctx.save();
    ctx.globalAlpha *= outer;
    for (let index = 0; index < moonCount; index++) {
      const radius = size * (1.55 + index * .31) + 3;
      const angle = (index + 1) * 1.78 + t * (.13 - index * .02);
      const mx = p.x + Math.cos(angle) * radius;
      const my = p.y + Math.sin(angle) * radius * .49;
      if (Math.hypot(mx - p.x, my - p.y) < size && Math.sin(angle) < 0) continue;
      ctx.lineWidth = .65;
      ctx.strokeStyle = palette.moonOrbit;
      ellipse(ctx, p.x, p.y, radius, radius * .49);
      ctx.stroke();
      sphere(ctx, MOON, mx, my, index === 0 ? 2.9 : 1.8, .2);
    }
    ctx.restore();
  }

  function comet(ctx, x, y, size, angle, color, time) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    const shimmer = .8 + Math.sin(time * 1.1) * .2;
    const tail = ctx.createLinearGradient(-size, 0, 0, 0);
    tail.addColorStop(0, rgb(color, 0));
    tail.addColorStop(.65, rgb(color, .18));
    tail.addColorStop(1, rgb(color, .84 * shimmer));
    ctx.fillStyle = tail;
    ctx.beginPath();
    ctx.moveTo(-size, -size * .2);
    ctx.bezierCurveTo(-size * .54, -size * .015, 1, -size * .06, 0, 0);
    ctx.bezierCurveTo(1, size * .06, -size * .51, size * .08, -size, -size * .2);
    ctx.fill();
    glow(ctx, 0, 0, size * .14, color, .65);
    sparkle(ctx, 0, 0, Math.max(2.3, size * .034), "#daf6ff");
    ctx.restore();
  }

  function paintSolar(ctx, time, zoom, outer, palette, trails) {
    for (const planet of PLANETS) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = palette.orbit;
      ellipse(ctx, 0, 0, planet.orbit, planet.orbit * orbitFlat, orbitTilt);
      ctx.stroke();
      if (!trails) continue;
      const angle = planet.phase + time * planet.speed;
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.strokeStyle = rgb(palette.flare, .43);
      ellipse(ctx, 0, 0, planet.orbit, planet.orbit * orbitFlat, orbitTilt, angle - .16, angle - .02);
      ctx.stroke();
    }
    ctx.drawImage(asteroidBelt, -410, -220);
    if (outer > 0) {
      ctx.save();
      ctx.globalAlpha *= outer;
      ctx.drawImage(iceBelt, -410, -220);
      ctx.lineWidth = .85;
      ctx.strokeStyle = palette.orbit;
      ellipse(ctx, 0, 0, 382, 382 * orbitFlat, orbitTilt);
      ctx.stroke();
      const pluto = orbitPoint(379, 2.91 + time * .002);
      const eris = orbitPoint(397, .78 + time * .0015);
      sphere(ctx, DWARF, pluto.x, pluto.y, 5, -1);
      sphere(ctx, MOON, pluto.x - 8, pluto.y - 3, 2.15, -1);
      sphere(ctx, DWARF, eris.x, eris.y, 3.6, 1);
      comet(ctx, 193 + Math.sin(time * .053) * 27, -110 + Math.sin(time * .05) * 9,
        132, 2.74, "151,209,229", time);
      comet(ctx, -284, -90 + Math.sin(time * .06) * 8, 72, -.73, "91,155,199", time);
      ctx.restore();
    }

    const placements = PLANETS.map(planet => {
      const angle = planet.phase + time * planet.speed;
      return { planet, position: orbitPoint(planet.orbit, angle), depth: Math.sin(angle) };
    }).sort((first, second) => first.depth - second.depth);

    for (const item of placements.filter(item => item.depth < 0)) {
      paintPlanet(ctx, item.planet, item.position, time * 2, zoom, outer, palette);
    }
    paintSun(ctx, time * 2.6, palette);
    for (const item of placements.filter(item => item.depth >= 0)) {
      paintPlanet(ctx, item.planet, item.position, time * 2, zoom, outer, palette);
    }
  }

  const neighbors = [
    { x: -341, y: -150, rgb: "142,182,242", size: 11, tilt: -.29 },
    { x: 408, y: 92, rgb: "89,167,190", size: 11, tilt: .22 },
    { x: -410, y: 118, rgb: "152,155,219", size: 8, tilt: -.49 },
    { x: 314, y: -174, rgb: "113,166,193", size: 7, tilt: -.14 }
  ];

  function paintNeighbors(ctx, time) {
    const alpha = ctx.globalAlpha;
    ctx.save();
    neighbors.forEach((star, index) => {
      ctx.save();
      ctx.translate(star.x, star.y);
      ctx.rotate(star.tilt);
      for (let orbit = 1; orbit < 4; orbit++) {
        const radius = star.size * (1.3 + orbit * 1.4);
        const angle = orbit * 1.6 + index * 2 + time * (.07 / orbit);
        ellipse(ctx, 0, 0, radius, radius * .41);
        ctx.lineWidth = 1.05;
        ctx.strokeStyle = rgb(star.rgb, .39);
        ctx.stroke();
        ellipse(ctx, Math.cos(angle) * radius, Math.sin(angle) * radius * .41, 2.45, 2.45);
        ctx.fillStyle = rgb(star.rgb, .91);
        ctx.fill();
      }
      ctx.globalAlpha = alpha;
      glow(ctx, 0, 0, star.size * 5.7, star.rgb, .5);
      glow(ctx, 0, 0, star.size * 1.7, star.rgb, .9);
      sparkle(ctx, 0, 0, star.size * 1.26, "#e0f2ff");
      ctx.restore();
    });
    ctx.restore();
  }

  function makeNebula(seed, turquoise) {
    const width = 470;
    const height = 214;
    const ctx = surface(width, height);
    const picture = ctx.createImageData(width, height);
    const low = turquoise ? [35, 99, 128] : [70, 68, 131];
    const high = turquoise ? [128, 216, 229] : [151, 165, 232];
    const rng = random(seed);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const u = x / width * 2 - 1;
        const v = y / height * 2 - 1;
        const noise = terrain(u * 4.5 + seed, v * 4.5 + seed);
        const wrinkle = terrain(u * 12 + 10, v * 8 + seed);
        const lane = v + Math.sin(u * 4.1) * .22 + (noise - .5) * .95;
        const border = clamp(1 - (u * u + v * v) ** 1.55);
        const bright = Math.exp(-Math.abs(lane - .26) * 7) * (.35 + wrinkle * .65);
        const vapor = clamp((noise - .21) * 1.82) * Math.exp(-lane * lane * 2.2);
        const fold = Math.exp(-Math.abs(lane + .02) * 11) * .74;
        const intensity = clamp((vapor + bright * .7) * (1 - fold) * border);
        const offset = (y * width + x) * 4;
        for (let channel = 0; channel < 3; channel++) {
          picture.data[offset + channel] = mix(low[channel], high[channel], clamp(bright + noise - .3));
        }
        picture.data[offset + 3] = intensity ** 1.6 * 208;
      }
    }
    ctx.putImageData(picture, 0, 0);

    for (let index = 0; index < 350; index++) {
      const x = rng() * width;
      const y = height * .5 + (rng() + rng() - 1) * height * .44;
      if (!picture.data[(Math.floor(y) * width + Math.floor(x)) * 4 + 3]) continue;
      ctx.fillStyle = rgb(turquoise ? "173,235,246" : "191,199,254", .14 + rng() * .45);
      const size = .45 + rng() ** 4 * 1.8;
      ctx.fillRect(x, y, size, size);
    }
    return ctx.canvas;
  }

  function cloud(ctx, canvas, x, y, width, height, tilt) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.drawImage(canvas, -width / 2, -height / 2, width, height);
    ctx.restore();
  }

  function paintCluster(ctx, x, y, radius, seed, tint) {
    const rng = random(seed);
    glow(ctx, x, y, radius * 1.3, tint, .49);
    for (let index = 0; index < 57; index++) {
      const angle = rng() * TAU;
      const distance = rng() ** 1.8 * radius;
      const sx = x + Math.cos(angle) * distance;
      const sy = y + Math.sin(angle) * distance * .62;
      const size = .6 + rng() ** 6 * 3.4;
      ctx.fillStyle = rgb(tint, .27 + rng() * .68);
      ctx.fillRect(sx, sy, size, size);
      if (index % 17 === 0) sparkle(ctx, sx, sy, size * 2.8 + 1, "#def4ff");
    }
  }

  let nebulae;
  function paintDeepSpace(ctx) {
    if (!nebulae) {
      nebulae = surface(1110, 625);
      nebulae.translate(555, 312);
      cloud(nebulae, makeNebula(41, true), 300, -169, 545, 239, -.41);
      cloud(nebulae, makeNebula(78, false), -296, 158, 492, 206, .36);
      cloud(nebulae, makeNebula(61, true), 333, 166, 357, 126, .48);
      paintCluster(nebulae, 43, -166, 57, 183, "56,130,180");
      paintCluster(nebulae, 406, 133, 43, 134, "75,150,184");
      paintCluster(nebulae, -355, 149, 49, 592, "137,159,233");
    }
    ctx.drawImage(nebulae.canvas, -555, -312);
  }

  function paintBlackHole(ctx, time) {
    ctx.save();
    ctx.translate(HOLE.x, HOLE.y);
    ctx.rotate(-.255);
    glow(ctx, 0, 0, 187, "72,127,201", .55, 13);
    glow(ctx, 0, 11, 134, "92,181,219", .45);

    // Light from behind the horizon bends over it before the near disk crosses the foreground.
    for (let index = 14; index >= 0; index--) {
      const radius = 56 + index * 2.6;
      const alphas = [.91, .68, .57, .49, .36, .30, .18, .14];
      ctx.strokeStyle = rgb(index < 4 ? "189,229,255" : "75,136,193", alphas[index] ?? .08);
      ctx.lineWidth = index < 4 ? 2.2 : 3.3;
      ellipse(ctx, 0, 4, radius, radius * 1.03, 0, Math.PI * 1.03, Math.PI * 1.97);
      ctx.stroke();
    }
    const disk = ctx.createLinearGradient(-157, 0, 157, 0);
    disk.addColorStop(0, "#3074ac00");
    disk.addColorStop(.22, "#397db6");
    disk.addColorStop(.43, "#addefa");
    disk.addColorStop(.59, "#ddf5ff");
    disk.addColorStop(.79, "#4288bb");
    disk.addColorStop(1, "#3074ac00");
    ctx.save();
    ctx.globalAlpha *= .48;
    for (let index = 20; index >= 0; index--) {
      const radius = 65 + index * 4;
      ctx.strokeStyle = disk;
      ctx.lineWidth = index < 7 ? 2.5 : 1.1;
      ellipse(ctx, 0, 3, radius, 14 + index * .72, 0, Math.PI, TAU);
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = "#0c182a";
    ellipse(ctx, 0, 0, 58, 53);
    ctx.fill();
    const edge = ctx.createLinearGradient(0, -58, 0, 58);
    edge.addColorStop(0, "#d4f4ff");
    edge.addColorStop(.55, "#73b7e6");
    edge.addColorStop(1, "#35547b");
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1.95;
    ctx.stroke();

    const spin = .80 + Math.sin(time * .66) * .20;
    for (let index = 23; index >= 0; index--) {
      const radius = 65 + index * 4.0;
      ctx.save();
      ctx.globalAlpha *= (.66 - index * .025) * (index % 3 === 0 ? spin : 1);
      ctx.strokeStyle = disk;
      ctx.lineWidth = index < 6 ? 2.4 : 1.55;
      ellipse(ctx, 0, 3, radius, 14 + index * .72, 0, 0, Math.PI);
      ctx.stroke();
      ctx.restore();
    }

    const rng = random(8393);
    for (let index = 0; index < 78; index++) {
      const orbit = 68 + rng() ** .7 * 86;
      const phase = rng() * Math.PI + time * (.32 - orbit * .0011);
      const y = 2 + Math.sin(phase) * orbit * .23;
      const opacity = .27 + rng() * .52;
      const length = 1 + rng() * 2.5;
      if (y < 2) continue;
      ctx.fillStyle = rgb("170,220,252", opacity);
      ctx.fillRect(Math.cos(phase) * orbit, y, length, .9);
    }
    ctx.restore();
  }

  function galaxyPosition(radius, angle) {
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius * .57 };
  }

  function makeGalaxy(palette) {
    const width = 960;
    const height = 556;
    const ctx = surface(width, height);
    const frame = ctx.createImageData(width, height);
    const maxR = width * .49;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const u = (x - width / 2) / maxR;
        const v = (y - height / 2) / (maxR * .57);
        const r = Math.hypot(u, v);
        if (r > 1) continue;

        const angle = Math.atan2(v, u);
        const noise = terrain(u * 10.5 + 41, v * 10.5 + 58);
        const spiral = angle - r * 7.1 + (noise - .49) * .69;
        const arm = (.5 + .5 * Math.cos(spiral * 2)) ** 9;
        const threads = (.5 + .5 * Math.cos(spiral * 4 + 1.2)) ** 13;
        const taper = clamp(1 - r) ** .84;
        const lane = clamp(.5 + Math.sin(spiral * 2 + .8) * .45);
        const core = Math.exp(-r * 14);
        const density = (arm * .91 + threads * .14 + .10) * (noise * 1.13 + .01) * taper + core;
        const temperature = clamp(core * 2.5 + lane * .43);
        const offset = (y * width + x) * 4;
        const [low, high] = palette.galaxy;
        for (let channel = 0; channel < 3; channel++) {
          frame.data[offset + channel] = mix(low[channel], high[channel], temperature);
        }
        frame.data[offset + 3] = clamp(density * .94) * 255;
      }
    }
    ctx.putImageData(frame, 0, 0);

    const rng = random(31942);
    for (let index = 0; index < 4200; index++) {
      const radius = (.045 + rng() ** .84 * .94) * maxR;
      const spread = (rng() + rng() - 1) * .79;
      const angle = radius / maxR * 7.1 + (index % 2) * Math.PI + spread;
      const point = galaxyPosition(radius, angle);
      const x = width / 2 + point.x;
      const y = height / 2 + point.y;
      const size = .45 + rng() ** 5 * 2.1;
      ctx.globalAlpha = (.31 + rng() * .59) * (1.05 - radius / maxR * .71);
      ctx.fillStyle = palette.galaxyDust[index % palette.galaxyDust.length];
      ctx.fillRect(x, y, size, size);
      if (index % 460 === 0) sparkle(ctx, x, y, 2.1 + rng() * 3.4, palette.memoryCore);
    }
    ctx.globalAlpha = 1;
    return ctx.canvas;
  }

  const galaxies = new Map();
  function cachedGalaxy(palette) {
    if (!galaxies.has(palette)) galaxies.set(palette, makeGalaxy(palette));
    return galaxies.get(palette);
  }

  function paintGalaxy(ctx, time, palette) {
    cloud(ctx, cachedGalaxy(palette), HOLE.x, HOLE.y, 1700, 983, -.28);
  }

  const distantGalaxies = [
    [1286, -564, 611, -.41, .83], [2046, -151, 492, .51, .65],
    [1775, 493, 703, -.42, .89], [530, 641, 340, .4, .47],
    [-579, -518, 394, .31, .59], [2424, 558, 277, -.8, .54],
    [944, -744, 342, .85, .56], [2425, -538, 280, -.54, .62],
    [1099, 378, 307, .72, .48], [-767, 382, 328, -.13, .52],
    [2577, -68, 329, .39, .54], [2161, -682, 315, -.48, .63]
  ];
  const webNodes = [[-1060, 210], [-579, -518], [376, -64], [1286, -564],
    [2046, -151], [1775, 493], [1099, 378], [530, 641], [2424, 558],
    [2425, -538], [2687, 17], [-767, 382], [944, -744], [2161, -682]];
  const webLinks = [[0,1], [0,11], [1,2], [1,12], [2,3], [2,6], [2,11], [3,4], [3,12],
    [3,13], [4,5], [4,9], [4,10], [4,13], [5,6], [5,8], [6,7], [6,3], [7,11], [8,10], [9,10], [9,13]];

  const webs = new Map();
  function paintCosmicWeb(ctx, time, palette) {
    if (!webs.has(palette)) {
      const galaxy = cachedGalaxy(palette);
      const web = surface(1220, 592);
      web.scale(.30, .30);
      web.translate(1140, 1000);
      const rng = random(57210);
      for (const [start, end] of webLinks) {
        const [ax, ay] = webNodes[start];
        const [bx, by] = webNodes[end];
        const bend = (rng() - .5) * 353;
        for (let index = 0; index < 235; index++) {
          const p = rng();
          const scatter = (rng() + rng() - 1) * (59 + Math.sin(p * Math.PI) * 162);
          const x = mix(ax, bx, p) + scatter * .47;
          const y = mix(ay, by, p) + Math.sin(p * Math.PI) * bend + scatter;
          const size = 1.6 + rng() ** 4 * 12;
          web.fillStyle = rgb(index % 2 ? "96,159,192" : "112,125,175", .19 + rng() * .34);
          web.fillRect(x, y, size, size * .83);
          if (index % 8 === 0) glow(web, x, y, 94, index % 2 ? "90,167,196" : "117,130,219", .11);
        }
      }
      for (const [x, y, width, tilt, alpha] of distantGalaxies) {
        web.globalAlpha = alpha;
        cloud(web, galaxy, x, y, width, width * .62, tilt);
        glow(web, x, y, width * .41, "93,169,214", .31);
        sparkle(web, x, y, width * .017, "#a5daf0");
      }
      web.globalAlpha = 1;
      webs.set(palette, web.canvas);
    }
    ctx.drawImage(webs.get(palette), -1140, -1000, 1220 / .30, 592 / .30);
  }

  function paintGuide(ctx, palette) {
    ctx.save();
    ctx.translate(WIDTH / 2, HEIGHT / 2);
    ctx.lineWidth = .8;
    ctx.strokeStyle = palette.guide;

    // Calibrated arcs stay fixed while the memory atlas pulls back.
    for (const radius of [145, 160, 174]) {
      ellipse(ctx, 0, 0, radius, radius, 0, -.81, .59);
      ctx.stroke();
      ellipse(ctx, 0, 0, radius, radius, 0, Math.PI - .81, Math.PI + .59);
      ctx.stroke();
    }
    ellipse(ctx, 0, 0, 281, 161, -.135, 3.96, 5.39);
    ctx.stroke();
    ellipse(ctx, 0, 0, 281, 161, -.135, .82, 2.25);
    ctx.stroke();
    line(ctx, -328, 0, -190, 0);
    line(ctx, 190, 0, 328, 0);

    ctx.strokeStyle = palette.tick;
    for (const start of [-.77, Math.PI - .77]) {
      for (let index = 0; index < 17; index++) {
        const angle = start + index * .077;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const reach = index % 4 === 0 ? 184 : 178;
        line(ctx, cos * 174, sin * 174, cos * reach, sin * reach);
      }
    }
    for (const x of [-320, -298, 298, 320]) line(ctx, x, -3, x, 3);
    ctx.restore();
  }

  function paintVoice(ctx, state, time, motion, palette) {
    const mid = HEIGHT / 2;
    if (state === "error") return;
    const signal = palette.voice[state];
    ctx.save();
    ctx.strokeStyle = rgb(signal, 1);
    ctx.lineCap = "round";
    if (state === "idle") {
      ctx.globalAlpha = .25 + .11 * Math.sin(time * .9);
      for (const x of [24, WIDTH - 24]) {
        line(ctx, x, mid - 12, x, mid + 12);
        line(ctx, x - 4, mid, x + 4, mid);
      }
    }
    if (state === "listening") {
      const reach = 4 * Math.sin(time * 2.2);
      for (const x of [20, WIDTH - 20]) {
        for (let index = 0; index < 3; index++) {
          const radius = 13 + index * 8 + reach;
          ctx.lineWidth = 1.3;
          ctx.globalAlpha = .76 - index * .20;
          const direction = x < WIDTH / 2 ? 0 : Math.PI;
          ellipse(ctx, x, mid, radius, radius * 1.25, 0, direction - .83, direction + .83);
          ctx.stroke();
        }
      }
    }
    if (state === "thinking") {
      ctx.setLineDash([2, 7]);
      ctx.lineDashOffset = -time * 32;
      ctx.globalAlpha = .64;
      ctx.lineWidth = 1.55;
      for (const x of [35, WIDTH - 35]) line(ctx, x, mid - 38, x, mid + 38);
      ctx.setLineDash([]);
      const y = mid + 34 * Math.sin(time * 3.2);
      glow(ctx, 35, y, 16, signal, .62);
      glow(ctx, WIDTH - 35, 2 * mid - y, 16, signal, .62);
      sparkle(ctx, 35, y, 4.5, rgb(signal, 1));
      sparkle(ctx, WIDTH - 35, 2 * mid - y, 4.5, rgb(signal, 1));
    }
    if (state === "speaking") {
      for (let side = 0; side < 2; side++) {
        const x = side ? WIDTH - 26 : 26;
        glow(ctx, x, mid, 75, signal, .53);
        for (let index = -3; index <= 3; index++) {
          const phase = index * 1.51;
          const amplitude = (4 - Math.abs(index)) * (motion ? 3 + Math.abs(Math.sin(time * 9 + phase)) * 5.5 : 8);
          ctx.lineWidth = 1.65;
          ctx.globalAlpha = .89 - Math.abs(index) * .15;
          line(ctx, x + index * 4, mid - amplitude, x + index * 4, mid + amplitude);
        }
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
  }

  function scene(ctx, sky, camera, layers, count, state, time, age, motion, palette) {
    ctx.drawImage(sky, 0, 0);
    paintGuide(ctx, palette);
    ctx.save();
    ctx.translate(WIDTH / 2, HEIGHT / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    const drawLayer = (index, draw) => {
      if (layers[index] <= 0) return;
      ctx.globalAlpha = layers[index];
      draw(ctx, time, palette);
      ctx.globalAlpha = 1;
    };

    drawLayer(6, paintCosmicWeb);
    drawLayer(5, paintGalaxy);
    drawLayer(3, paintDeepSpace);
    drawLayer(2, paintNeighbors);
    paintSolar(ctx, time, camera.zoom, layers[1], palette, motion);
    drawLayer(4, paintBlackHole);
    ctx.restore();

    paintNewestStar(ctx, count, age, !motion, palette);
    paintVoice(ctx, state, time, motion, palette);
  }

  function createCosmos(host, { motion = true, stageLabel = null } = {}) {
    const root = document.createElement("span");
    root.className = "jarvis-cosmos";
    root.setAttribute("role", "img");
    const canvas = document.createElement("canvas");
    canvas.width = 0;
    canvas.height = 0;
    canvas.setAttribute("aria-hidden", "true");
    root.append(canvas);
    host.append(root);
    const ctx = canvas.getContext("2d");

    let count = 0;
    let stage = 0;
    let voice = "idle";
    let time = 0;
    let memoryTime = -2;
    let frameId = null;
    let lastFrame = null;
    let disposed = false;
    let onscreen = true;
    let zoomMove = null;
    let reaction = null;
    // Planets that are shortcuts: { Venus: { label, page, note } }. Only the main atlas is given any.
    let places = {};
    let hot = null;
    let slow = 1;
    let hotTimer = 0;
    let camera = { ...MILESTONES[0] };
    let layers = MILESTONES.map((_, index) => Number(index === 0));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sky = surface(WIDTH, HEIGHT);
    const themeRoot = document.documentElement;
    const currentPalette = () => paletteFor(
      themeRoot.dataset.theme === "frost" ? "frost" : "hologram", themeRoot.dataset.brain
    );
    const gridStrength = host.closest(".design-hud") ? .30 : host.closest(".design-calm") ? .095 : .17;
    let palette = currentPalette();

    function motionAllowed() {
      return motion && !reduce.matches;
    }

    function canAnimate() {
      return !disposed && ctx && onscreen && !document.hidden && motionAllowed();
    }

    function syncLabel() {
      root.dataset.stage = String(stage);
      root.dataset.voice = voice;
      if (stageLabel) stageLabel.textContent = MILESTONES[stage].name;
      root.setAttribute("aria-label", MILESTONES[stage].name + ", "
        + count.toLocaleString() + (count === 1 ? " memory, " : " memories, ") + VOICES[voice]);
    }

    function paint() {
      if (disposed || !ctx || !canvas.width || !canvas.height) return;
      if (zoomMove) {
        const progress = clamp((time - zoomMove.start) / .88);
        const ease = smooth(progress);
        const target = MILESTONES[stage];
        camera.x = mix(zoomMove.camera.x, target.x, ease);
        camera.y = mix(zoomMove.camera.y, target.y, ease);
        camera.zoom = mix(zoomMove.camera.zoom, target.zoom, ease);
        layers = zoomMove.layers.map((opacity, index) => mix(opacity, Number(index <= stage), ease));
        if (progress === 1) zoomMove = null;
      }
      const scale = Math.min(canvas.width / WIDTH, canvas.height / HEIGHT);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(scale, 0, 0, scale, (canvas.width - WIDTH * scale) / 2,
        (canvas.height - HEIGHT * scale) / 2);
      scene(ctx, sky.canvas, camera, layers, count, voice, time, time - memoryTime, motionAllowed(), palette);
      paintMeteor();
      if (hot) paintHot(scale);
      if (reaction && motionAllowed()) {
        const progress = clamp((time - reaction.start) / .85);
        const radius = mix(16, 104, smooth(progress));
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = rgb(palette.flare, (1 - progress) * .85);
        ellipse(ctx, reaction.x, reaction.y, radius, radius * .55);
        ctx.stroke();
        if (progress === 1) reaction = null;
      }
    }

    // A streak across the sky now and then.
    function paintMeteor() {
      if (!motionAllowed()) return;
      const period = 11;
      const slot = Math.floor(time / period);
      const progress = (time - slot * period) / 1.1;
      if (progress >= 1) return;
      const rng = random(slot * 97 + 13);
      const x0 = rng() * WIDTH * .65;
      const y0 = rng() * HEIGHT * .4;
      const dx = 150 + rng() * 120;
      const dy = 55 + rng() * 60;
      const x = x0 + dx * progress;
      const y = y0 + dy * progress;
      const fade = Math.sin(progress * Math.PI);
      const trail = ctx.createLinearGradient(x - dx * .22, y - dy * .22, x, y);
      trail.addColorStop(0, rgb("190,225,255", 0));
      trail.addColorStop(1, rgb("225,243,255", .85 * fade));
      ctx.strokeStyle = trail;
      ctx.lineWidth = 1.4;
      line(ctx, x - dx * .22, y - dy * .22, x, y);
      glow(ctx, x, y, 5, "200,230,255", .5 * fade);
    }

    function planetNow(planet) {
      return orbitPoint(planet.orbit, planet.phase + time * planet.speed);
    }

    // The planet (that is a shortcut) under a pointer, if any.
    function pick(event) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const scale = Math.min(rect.width / WIDTH, rect.height / HEIGHT);
      const lx = (event.clientX - rect.left - rect.width / 2) / scale + WIDTH / 2;
      const ly = (event.clientY - rect.top - rect.height / 2) / scale + HEIGHT / 2;
      const wx = (lx - WIDTH / 2) / camera.zoom + camera.x;
      const wy = (ly - HEIGHT / 2) / camera.zoom + camera.y;
      const slack = (event.pointerType === "touch" ? 14 : 5) / (scale * camera.zoom);
      let best = null;
      let nearest = Infinity;
      for (const planet of PLANETS) {
        if (!places[planet.name]) continue;
        const at = planetNow(planet);
        const gap = Math.hypot(at.x - wx, at.y - wy) - (planet.size + 3 + slack);
        if (gap < 0 && gap < nearest) { best = planet.name; nearest = gap; }
      }
      return best;
    }

    function paintHot(scale) {
      const planet = PLANETS.find(item => item.name === hot);
      const place = places[hot];
      if (!planet || !place) return;
      const at = planetNow(planet);
      ctx.save();
      ctx.translate(WIDTH / 2, HEIGHT / 2);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.translate(-camera.x, -camera.y);
      ctx.lineWidth = 1.5 / camera.zoom;
      ctx.strokeStyle = rgb(palette.flare, .6);
      ellipse(ctx, 0, 0, planet.orbit, planet.orbit * orbitFlat, orbitTilt);
      ctx.stroke();
      ctx.setLineDash([3, 3]);
      ellipse(ctx, at.x, at.y, planet.size + 6, planet.size + 6);
      ctx.stroke();
      ctx.restore();

      const sx = (at.x - camera.x) * camera.zoom + WIDTH / 2;
      const sy = (at.y - camera.y) * camera.zoom + HEIGHT / 2;
      const px = clamp(11 / scale, 10, 22);
      const title = hot.toUpperCase() + "  \u00b7  " + place.label;
      const note = place.note || "Tap to open";
      ctx.font = "600 " + px + "px ui-monospace, Consolas, monospace";
      const titleWidth = ctx.measureText(title).width;
      ctx.font = "500 " + px * .9 + "px ui-monospace, Consolas, monospace";
      const noteWidth = ctx.measureText(note).width;
      const pad = px * .7;
      const boxWidth = Math.max(titleWidth, noteWidth) + pad * 2;
      const boxHeight = px * 2.7 + pad;
      const reach = (planet.size + 8) * camera.zoom;
      let x = sx + reach;
      if (x + boxWidth > WIDTH - 6) x = sx - reach - boxWidth;
      x = clamp(x, 6, WIDTH - boxWidth - 6);
      const y = clamp(sy - boxHeight / 2, 6, HEIGHT - boxHeight - 6);
      ctx.fillStyle = "rgba(8,14,26,.86)";
      ctx.strokeStyle = rgb(palette.flare, .7);
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, boxWidth, boxHeight, px * .6); else ctx.rect(x, y, boxWidth, boxHeight);
      ctx.fill();
      ctx.stroke();
      ctx.textBaseline = "top";
      ctx.fillStyle = "#eaf4ff";
      ctx.font = "600 " + px + "px ui-monospace, Consolas, monospace";
      ctx.fillText(title, x + pad, y + pad * .8);
      ctx.fillStyle = "#9fb6d6";
      ctx.font = "500 " + px * .9 + "px ui-monospace, Consolas, monospace";
      ctx.fillText(note, x + pad, y + pad * .8 + px * 1.45);
    }

    function setHot(name) {
      if (name === hot) return;
      hot = name;
      root.classList.toggle("is-hot", Boolean(name));
      if (!document.hidden) paint();
      syncLoop();
    }

    // A ripple at the tapped point, or at the sun for a keyboard press.
    function signal(event) {
      if (!canAnimate()) return;
      let x = WIDTH / 2;
      let y = HEIGHT / 2;
      if (event?.detail) {
        const rect = canvas.getBoundingClientRect();
        const scale = Math.min(rect.width / WIDTH, rect.height / HEIGHT);
        x = clamp((event.clientX - rect.left - rect.width / 2) / scale + x, 8, WIDTH - 8);
        y = clamp((event.clientY - rect.top - rect.height / 2) / scale + y, 8, HEIGHT - 8);
      }
      reaction = { x, y, start: time };
    }

    function resize() {
      if (disposed) return;
      const ratio = Math.min(1.5, window.devicePixelRatio || 1, 1100 / Math.max(1, root.clientWidth));
      const width = Math.round(root.clientWidth * ratio);
      const height = Math.round(root.clientHeight * ratio);
      if (width === canvas.width && height === canvas.height) return;
      canvas.width = width;
      canvas.height = height;
      if (!document.hidden) paint();
    }

    function tick(now) {
      frameId = null;
      if (!canAnimate()) return;
      const elapsed = lastFrame === null ? 0 : now - lastFrame;
      // Smooth while the planets are near; slower once the view has pulled far back and all is quiet.
      const interval = stage >= 3 && !reaction && !hot && (voice === "idle" || voice === "error") && !zoomMove
        && time - memoryTime > 1.35 ? 80 : 32;
      if (lastFrame === null || elapsed >= interval) {
        slow += ((hot ? .1 : 1) - slow) * .18;  // the planets drift slowly while one is being looked at
        time += Math.min(100, elapsed) / 1000 * slow;
        lastFrame = now;
        paint();
      }
      frameId = requestAnimationFrame(tick);
    }

    function syncLoop() {
      if (canAnimate()) {
        if (frameId === null) frameId = requestAnimationFrame(tick);
      } else {
        if (frameId !== null) cancelAnimationFrame(frameId);
        frameId = null;
        lastFrame = null;
      }
    }

    function syncMotion() {
      if (reduce.matches) {
        zoomMove = null;
        camera = { ...MILESTONES[stage] };
        layers = layers.map((_, index) => Number(index <= stage));
      }
      if (!document.hidden) paint();
      syncLoop();
    }

    const themeObserver = new MutationObserver(() => {
      palette = currentPalette();
      paintBackdrop(sky, count, palette, gridStrength);
      if (!document.hidden) paint();
    });
    themeObserver.observe(themeRoot, { attributes: true, attributeFilter: ["data-theme", "data-brain"] });

    root.addEventListener("pointermove", event => {
      if (event.pointerType !== "touch" && Object.keys(places).length) setHot(pick(event));
    });
    root.addEventListener("pointerleave", event => {
      if (event.pointerType !== "touch") setHot(null);
    });
    // A planet is a shortcut. With a finger the first tap names it and the second opens it. This runs before
    // the Atlas button's own click, so tapping empty space still starts or ends a call.
    root.addEventListener("click", event => {
      if (!event.detail || !Object.keys(places).length) return;
      const name = pick(event);
      if (!name) { setHot(null); return; }
      event.stopPropagation();
      event.preventDefault();
      if (event.pointerType === "touch" && hot !== name) {
        setHot(name);
        clearTimeout(hotTimer);
        hotTimer = setTimeout(() => setHot(null), 5000);
        return;
      }
      setHot(null);
      window.openPage?.(places[name].page);
    }, true);

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(root);
    const intersection = motion && typeof IntersectionObserver === "function" ?
      new IntersectionObserver(([entry]) => {
        onscreen = entry.isIntersecting;
        syncLoop();
      }) : null;
    intersection?.observe(root);
    document.addEventListener("visibilitychange", syncMotion);
    reduce.addEventListener("change", syncMotion);

    paintBackdrop(sky, count, palette, gridStrength);
    syncLabel();
    resize();
    syncLoop();

    return {
      signal,
      setPlaces(next) {
        places = next && typeof next === "object" ? next : {};
        if (hot && !places[hot]) setHot(null);
        else if (hot && !document.hidden) paint();
      },
      setMemories(total) {
        if (disposed || !Number.isFinite(total)) return;
        const next = clamp(Math.floor(total), 0, Number.MAX_SAFE_INTEGER);
        if (next === count) return;
        memoryTime = next > count ? time : -2;
        count = next;
        const nextStage = MILESTONES.findLastIndex(milestone => count >= milestone.min);
        if (nextStage !== stage) {
          if (canAnimate()) {
            zoomMove = { start: time, camera: { ...camera }, layers: [...layers] };
          } else {
            camera = { ...MILESTONES[nextStage] };
            layers = layers.map((_, index) => Number(index <= nextStage));
            zoomMove = null;
          }
          stage = nextStage;
        }
        // The accumulated field changes only when the count does.
        paintBackdrop(sky, count, palette, gridStrength);
        syncLabel();
        if (!document.hidden) paint();
      },
      setState(state) {
        if (disposed || !Object.hasOwn(VOICES, state) || state === voice) return;
        voice = state;
        syncLabel();
        if (!document.hidden) paint();
      },
      destroy() {
        if (disposed) return;
        disposed = true;
        syncLoop();
        intersection?.disconnect();
        resizeObserver.disconnect();
        themeObserver.disconnect();
        reduce.removeEventListener("change", syncMotion);
        document.removeEventListener("visibilitychange", syncMotion);
        root.remove();
      }
    };
  }

  function bindDeckTheme(toggle, { persist = false } = {}) {
    if (!toggle) return; // the app itself picks colorways in themes.js
    const themeRoot = document.documentElement;
    const preferenceKey = "jarvis.deck.theme";

    function syncToggle() {
      toggle.setAttribute("aria-pressed", String(themeRoot.dataset.theme === "hologram"));
    }

    function applyTheme(theme) {
      themeRoot.dataset.theme = theme;
      syncToggle();
    }

    if (persist) {
      try {
        const preference = window.localStorage.getItem(preferenceKey);
        if (Object.hasOwn(PALETTES, preference)) applyTheme(preference);
      } catch {
        // The theme still works for the current page when storage is unavailable.
      }
    }

    syncToggle();
    new MutationObserver(syncToggle).observe(themeRoot, { attributes: true, attributeFilter: ["data-theme"] });
    toggle.addEventListener("click", () => {
      const next = themeRoot.dataset.theme === "hologram" ? "frost" : "hologram";
      applyTheme(next);
      if (persist) {
        try {
          window.localStorage.setItem(preferenceKey, next);
        } catch {
          // Keep the current theme even when storage is unavailable.
        }
      }
    });
  }

  window.createCosmos = createCosmos;
  window.bindDeckTheme = bindDeckTheme;

  const deck = document.querySelector("[data-jarvis-deck]");
  if (deck) {
    const orb = deck.querySelector("#orb");
    bindDeckTheme(deck.querySelector("#themeToggle"), { persist: true });
    const cosmos = createCosmos(deck.querySelector("#cosmos"), {
      stageLabel: deck.querySelector("[data-cosmos-stage]")
    });
    const syncVoice = () => cosmos.setState(
      ["error", "speaking", "thinking", "listening"].find(state => orb.classList.contains(state)) || "idle"
    );
    new MutationObserver(syncVoice).observe(orb, { attributes: true, attributeFilter: ["class"] });
    syncVoice();
    window.jarvisCosmos = cosmos;
  }
}());
