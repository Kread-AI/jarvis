// The agent town on the Agents page: a small 3D world drawn on a canvas, from real data in /api/town.
// Each building is a team of agents and the library in the middle is what they all know. The owner can walk
// round it, talk to the agents and start their jobs from the buildings.
(() => {
  "use strict";

  const section = $("agents");
  const canvas = $("townCanvas");
  if (!section || !canvas) return;
  const brush = canvas.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  const LOOK = {
    library: { rgb: [150, 232, 255], tall: 160 },
    research: { rgb: [183, 156, 255], build: "observatory", tall: 108 },
    studio: { rgb: [255, 127, 220], build: "studio", tall: 108 },
    clips: { rgb: [255, 210, 125], build: "workshop", tall: 118 },
    scores: { rgb: [127, 190, 255], build: "tower", tall: 150 },
    hall: { rgb: [217, 230, 247], build: "hall", tall: 96 },
    pitch: { rgb: [130, 226, 160], build: "office", tall: 104 },
    brain: { rgb: [110, 224, 214], build: "cortex", tall: 142 },
    scout: { rgb: [255, 186, 110], build: "lodge", tall: 112 },
    press: { rgb: [196, 168, 255], build: "press", tall: 118 },
    watch: { rgb: [120, 214, 255], build: "beacon", tall: 150 },
    desk: { rgb: [255, 226, 150], build: "kiosk", tall: 96 },
    arcade: { rgb: [255, 150, 156], build: "site", tall: 104 },
    tower: { rgb: [255, 170, 214], build: "savings", tall: 160 },
    trophy: { rgb: [255, 214, 120], build: "trophies", tall: 104 },
    boss: { rgb: [255, 118, 118], build: "foe", tall: 84 },
  };
  // The three places that grow from the owner's own progress, and where they stand between the buildings.
  // They stand in the gaps between the buildings, as near as they can get to these angles.
  const LANDMARKS = [["tower", -Math.PI / 3], ["trophy", Math.PI], ["boss", Math.PI / 3]];
  let SITE_AT = 244;
  // What a place may be called out loud.
  const SAID = {
    library: "library", observatory: "research", "film studio": "studio", studio: "studio",
    "clip workshop": "clips", workshop: "clips", "score tower": "scores", "board hall": "hall", hall: "hall",
    "roblox arcade": "arcade", arcade: "arcade", "pitch office": "pitch", pitch: "pitch", "pitch desk": "pitch",
    "brain tower": "brain", brain: "brain", "prospector's lodge": "scout", lodge: "scout", prospector: "scout",
    "story press": "press", press: "press", watchtower: "watch", sentry: "watch", "concierge desk": "desk", concierge: "desk", "trip tower": "tower", "savings tower": "tower",
    "trophy room": "trophy", "boss arena": "boss", boss: "boss", arena: "boss",
  };
  const READS = new Set(["studio", "clips", "scores", "hall", "pitch", "brain", "scout", "press", "watch", "desk"]);  // they go to the library before a job
  let FAR = 188;                                                 // from the library to each building
  let EDGE = 286;                                                // where the ground ends
  // The ring grows with the number of buildings so they never crowd each other.
  const layout = (count) => { FAR = 188 + Math.max(0, count - 8) * 13; SITE_AT = FAR + 56; EDGE = SITE_AT + 42; };
  const YOU = [140, 255, 255];

  // What each building lets the owner do. `send` starts a real job; `page` opens where its work is.
  const JOBS = {
    research: [{ label: "Study now", send: ["/api/research", { action: "learn" }], said: "The researcher is off to study." },
      { label: "See what it found", page: "research" }],
    studio: [{ label: "Pitch new film ideas", send: ["/api/missions", { mission: "films", action: "run" }], said: "The Idea scout is thinking up ideas." },
      { label: "Open Missions", page: "missions" }],
    clips: [{ label: "Open Clips", page: "clips" }, { label: "See your highlight haul", page: "haul" }],
    scores: [{ label: "See the guesses", page: "research" }],
    hall: [{ label: "Write this week's report", send: ["/api/board", { action: "hold" }], said: "The report is written. Open the Board to hear it." },
      { label: "Open the Board", page: "board" }],
    pitch: [{ label: "Open the Pitch desk", page: "pitch" }],
    brain: [{ label: "Think now", send: ["/api/brain", { action: "think" }], said: "The brain is thinking. Its thought is in the Brain page." },
      { label: "Open the Brain", page: "brain" }],
    scout: [{ label: "Look for creators now", send: ["/api/crew", { action: "prospect_run" }], said: "The Prospector is out looking. This takes a minute or two." },
      { label: "See what it found", page: "crew" }],
    press: [{ label: "Write the next chapter", send: ["/api/crew", { action: "kit_write" }], said: "The Story press is writing the next chapter." },
      { label: "Read the kit", page: "crew" }],
    watch: [{ label: "Check now", send: ["/api/crew", { action: "sentry_check" }], said: "The Sentry has looked again." },
      { label: "Open the Crew page", page: "crew" }],
    desk: [{ label: "What happened while I was away", page: "crew" }],
    arcade: [],
  };

  let town, chosen = "library", frame = 0, last = 0, timer = 0;
  let wide = 600, tall = 440, base = 1;
  // The camera: where it is now, and where it is gliding to.
  const view = { turn: .26, tilt: .52, zoom: 1, x: 0, y: 0 };
  const aim = { turn: .26, tilt: .52, zoom: 1, x: 0, y: 0 };
  let cos = 1, sin = 0, up = .854, k = 1, angle = .26, sway = 1, touched = -1e9, now = 0;
  const you = { x: 30, y: 120, to: null, path: [], long: 0, walking: false, step: 0 };
  const held = new Set(), fingers = new Map(), clocks = new Map(), seen = new Map();
  let drag = null, hover = null, talking = null, people = [], bursts = [], following = false;
  let run = 0, touring = false;  // the morning walk; a new run number cancels the one before

  const rgba = ([r, g, b], a = 1) => `rgba(${r},${g},${b},${a})`;
  const shade = (rgb, much) => rgb.map((part, i) => Math.round([9, 14, 30][i] + (part - [9, 14, 30][i]) * much));
  const limit = (value, low, high) => Math.max(low, Math.min(high, value));
  const point = (x, y, z = 0) => {
    const dx = x - view.x, dy = y - view.y;
    return [wide / 2 + (dx * cos - dy * sin) * k, tall * .58 + ((dx * sin + dy * cos) * view.tilt - z * up) * k];
  };
  // The spot on the ground under a place on the screen.
  const ground = (sx, sy) => {
    const across = (sx - wide / 2) / k, away = (sy - tall * .58) / (k * view.tilt);
    return [view.x + across * cos + away * sin, view.y - across * sin + away * cos];
  };
  const depth = (x, y) => x * sin + y * cos;
  const spot = (index) => {
    const turn = -Math.PI / 2 + index * Math.PI * 2 / town.homes.length;
    return [Math.cos(turn) * FAR, Math.sin(turn) * FAR];
  };
  // The gap between two buildings that is nearest to an angle.
  const gap = (angle) => {
    const n = town.homes.length, slot = Math.round(((angle + Math.PI / 2) / (Math.PI * 2)) * n - .5);
    return -Math.PI / 2 + (slot + .5) * Math.PI * 2 / n;
  };
  const places = () => [{ id: "library", x: 0, y: 0, size: 68 },
    ...town.homes.map((home, i) => ({ id: home.id, x: spot(i)[0], y: spot(i)[1], size: 50 })),
    ...LANDMARKS.map(([id, turn]) => ({ id, x: Math.cos(gap(turn)) * SITE_AT, y: Math.sin(gap(turn)) * SITE_AT, size: 36 }))];
  const placeOf = (id) => places().find((one) => one.id === id);
  const nameOf = (id) => id === "library" ? "Library" : id === "trophy" ? "Trophy room" : id === "boss" ? "Boss arena"
    : id === "tower" ? `${town.tower?.name ?? "Savings"} tower` : town.homes.find((home) => home.id === id).name;

  function path(points) {
    brush.beginPath();
    points.forEach(([x, y], i) => (i ? brush.lineTo(x, y) : brush.moveTo(x, y)));
    brush.closePath();
  }

  function line(from, to, colour, width = 1) {
    brush.beginPath();
    brush.moveTo(...from);
    brush.lineTo(...to);
    brush.strokeStyle = colour;
    brush.lineWidth = width;
    brush.stroke();
  }

  function glow([x, y], radius, rgb, strength = .8) {
    const light = brush.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, rgba(rgb, strength));
    light.addColorStop(1, rgba(rgb, 0));
    brush.fillStyle = light;
    brush.beginPath();
    brush.arc(x, y, radius, 0, 7);
    brush.fill();
  }

  function circle(x, y, radius, z, colour, width = 1, dash = []) {
    brush.beginPath();
    for (let i = 0; i <= 40; i++) {
      const at = point(x + Math.cos(i / 40 * Math.PI * 2) * radius, y + Math.sin(i / 40 * Math.PI * 2) * radius, z);
      i ? brush.lineTo(...at) : brush.moveTo(...at);
    }
    brush.setLineDash(dash);
    brush.strokeStyle = colour;
    brush.lineWidth = width;
    brush.stroke();
    brush.setLineDash([]);
  }

  // One solid with `sides` walls: a box (4), a drum (16), a roof (top radius 0), a column.
  function solid(x, y, z0, z1, r0, r1, sides, rgb, { spin = Math.PI / 4, lit = 0, edge = .55 } = {}) {
    const corner = (i, radius, z) => {
      const turn = spin + i / sides * Math.PI * 2;
      return point(x + Math.cos(turn) * radius, y + Math.sin(turn) * radius, z);
    };
    const walls = [];
    for (let i = 0; i < sides; i++) {
      const middle = spin + (i + .5) / sides * Math.PI * 2;
      walls.push({ i, near: depth(Math.cos(middle), Math.sin(middle)), side: Math.cos(middle) * cos - Math.sin(middle) * sin });
    }
    walls.sort((a, b) => a.near - b.near);
    for (const wall of walls) {
      path([corner(wall.i, r0, z0), corner(wall.i + 1, r0, z0), corner(wall.i + 1, r1, z1), corner(wall.i, r1, z1)]);
      brush.fillStyle = rgba(shade(rgb, .16 + .2 * (wall.side + 1) / 2 + lit), .96);
      brush.fill();
      brush.strokeStyle = rgba(rgb, edge);
      brush.lineWidth = 1;
      brush.stroke();
    }
    if (r1 > 0) {
      path(Array.from({ length: sides }, (_, i) => corner(i, r1, z1)));
      brush.fillStyle = rgba(shade(rgb, .48 + lit), .96);
      brush.fill();
      brush.strokeStyle = rgba(rgb, .9);
      brush.stroke();
    }
  }

  // Lit windows on the walls that face the camera.
  function windows(x, y, z0, z1, radius, sides, rgb, time, busy, spin = Math.PI / 4) {
    for (let i = 0; i < sides; i++) {
      const a = spin + i / sides * Math.PI * 2, b = spin + (i + 1) / sides * Math.PI * 2;
      const middle = (a + b) / 2;
      if (depth(Math.cos(middle), Math.sin(middle)) < .12) continue;
      const on = (u, z) => point(x + radius * (Math.cos(a) + (Math.cos(b) - Math.cos(a)) * u),
        y + radius * (Math.sin(a) + (Math.sin(b) - Math.sin(a)) * u), z);
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 2; col++) {
          const u = .2 + col * .38, z = z0 + (z1 - z0) * (.2 + row * .4);
          const flicker = busy ? .55 + .45 * Math.sin(time * 5 + i * 3 + row * 5 + col * 7) : .75;
          path([on(u, z), on(u + .22, z), on(u + .22, z + (z1 - z0) * .2), on(u, z + (z1 - z0) * .2)]);
          brush.fillStyle = rgba(rgb, flicker * .85);
          brush.fill();
        }
      }
    }
  }

  const BUILDINGS = {
    observatory(x, y, rgb, time, busy) {
      solid(x, y, 0, 40, 32, 32, 14, rgb);
      windows(x, y, 6, 36, 32.5, 14, rgb, time, busy);
      [[40, 52, 30, 26], [52, 63, 26, 18], [63, 70, 18, 7]].forEach(([z0, z1, r0, r1]) => solid(x, y, z0, z1, r0, r1, 14, rgb, { lit: .1 }));
      const swing = busy ? time * .8 : .7;
      const tip = point(x + Math.cos(swing) * 36, y + Math.sin(swing) * 36, 90);
      line(point(x, y, 64), tip, rgba(rgb), 5 * k);
      glow(tip, 9 * k, rgb);
    },
    studio(x, y, rgb, time, busy) {
      solid(x, y, 0, 48, 44, 44, 4, rgb);
      windows(x, y, 6, 42, 44.5, 4, rgb, time, busy);
      const half = 28, board = [point(x - half, y, 56), point(x + half, y, 56), point(x + half, y, 92), point(x - half, y, 92)];
      line(point(x - 18, y, 48), point(x - 18, y, 56), rgba(rgb), 2);
      line(point(x + 18, y, 48), point(x + 18, y, 56), rgba(rgb), 2);
      path(board);
      brush.fillStyle = rgba(shade(rgb, .55 + (busy ? .2 * Math.sin(time * 6) : 0)), .92);
      brush.fill();
      brush.strokeStyle = rgba(rgb);
      brush.stroke();
      path([point(x - 7, y, 65), point(x + 10, y, 74), point(x - 7, y, 83)]);
      brush.fillStyle = "#fff";
      brush.fill();
    },
    workshop(x, y, rgb, time, busy) {
      solid(x, y, 0, 34, 42, 42, 6, rgb, { spin: 0 });
      windows(x, y, 4, 31, 42.4, 6, rgb, time, busy, 0);
      solid(x, y, 34, 58, 27, 27, 6, rgb, { spin: 0, lit: .06 });
      solid(x, y, 58, 66, 27, 8, 6, rgb, { spin: 0 });
      line(point(x, y, 66), point(x, y, 100), rgba(rgb), 2);
      const beat = busy ? (time * 1.4) % 1 : .35;
      circle(x, y, 5 + beat * 22, 100, rgba(rgb, 1 - beat), 1.4);
      glow(point(x, y, 100), 7 * k, rgb);
    },
    tower(x, y, rgb, time, busy) {
      solid(x, y, 0, 12, 34, 34, 4, rgb);
      solid(x, y, 12, 100, 22, 18, 4, rgb);
      windows(x, y, 16, 54, 21, 4, rgb, time, busy);
      windows(x, y, 56, 94, 19, 4, rgb, time, busy);
      [-12, 0, 12].map((shift, i) => [x + shift, y, 100 + 12 + i * 9 + (busy ? 4 * Math.sin(time * 4 + i) : 0)])
        .sort((a, b) => depth(a[0], a[1]) - depth(b[0], b[1]))
        .forEach(([bx, by, top]) => solid(bx, by, 100, top, 5, 5, 4, rgb, { lit: .35 }));
    },
    hall(x, y, rgb, time, busy) {
      solid(x, y, 0, 8, 52, 50, 4, rgb);
      const columns = [];
      for (const dx of [-24, 0, 24]) for (const dy of [-24, 24]) columns.push([x + dx, y + dy]);
      columns.sort((a, b) => depth(...a) - depth(...b)).forEach(([cx, cy]) =>
        solid(cx, cy, 8, 44, 4.5, 4.5, 8, rgb, { lit: .22 }));
      solid(x, y, 44, 52, 46, 46, 4, rgb);
      solid(x, y, 52, 78, 46, 0, 4, rgb, { lit: busy ? .15 * (1 + Math.sin(time * 5)) : 0 });
    },
    // A low office with an awning. A letter floats over the roof and rises while the closer writes.
    office(x, y, rgb, time, busy) {
      solid(x, y, 0, 42, 46, 46, 4, rgb);
      windows(x, y, 6, 38, 46.5, 4, rgb, time, busy);
      solid(x, y, 42, 50, 54, 54, 4, rgb, { lit: .1 });
      line(point(x + 34, y - 34, 50), point(x + 34, y - 34, 92), rgba(rgb), 2);
      const lift = busy ? 8 * Math.sin(time * 4) : 0, top = 96 + lift;
      const [lx, ly] = point(x + 34, y - 34, top);
      const w = 17 * k, h = 11 * k;
      brush.fillStyle = "#f4f9ff";
      brush.fillRect(lx - w / 2, ly - h / 2, w, h);
      brush.strokeStyle = rgba(rgb);
      brush.lineWidth = 1;
      brush.strokeRect(lx - w / 2, ly - h / 2, w, h);
      brush.beginPath();
      brush.moveTo(lx - w / 2, ly - h / 2);
      brush.lineTo(lx, ly + h * .1);
      brush.lineTo(lx + w / 2, ly - h / 2);
      brush.stroke();
      if (busy) glow([lx, ly], 16 * k, rgb, .6);
    },
    // Two lobes on a stem, with sparks that cross between them while it thinks.
    cortex(x, y, rgb, time, busy) {
      solid(x, y, 0, 26, 30, 26, 8, rgb);
      solid(x, y, 26, 54, 13, 13, 8, rgb, { lit: .1 });
      [[-15, 0], [15, 0]].sort((a, b) => depth(x + a[0], y + a[1]) - depth(x + b[0], y + b[1])).forEach(([dx, dy]) => {
        solid(x + dx, y + dy, 54, 90, 22, 22, 12, rgb, { lit: .06 });
        solid(x + dx, y + dy, 90, 104, 22, 0, 12, rgb, { lit: .16 });
      });
      windows(x, y, 6, 22, 28, 8, rgb, time, busy);
      const speed = busy ? 1.6 : .35;
      for (let n = 0; n < 3; n++) {
        const along = (time * speed + n / 3) % 1;
        glow(point(x + (along - .5) * 40, y + Math.sin(along * 6.28 + n) * 10, 72 + Math.sin(along * 3.14) * 22), 6 * k, rgb, busy ? 1 : .6);
      }
    },
    // A lookout with a sweeping dish: the Prospector scanning for creators.
    lodge(x, y, rgb, time, busy) {
      solid(x, y, 0, 36, 38, 38, 6, rgb, { spin: 0 });
      windows(x, y, 5, 32, 38.4, 6, rgb, time, busy, 0);
      solid(x, y, 36, 62, 22, 16, 6, rgb, { spin: 0, lit: .08 });
      line(point(x, y, 62), point(x, y, 78), rgba(rgb), 2.5);
      const swing = busy ? time * 1.6 : .9;
      const tip = point(x + Math.cos(swing) * 26, y + Math.sin(swing) * 26, 84);
      line(point(x, y, 78), tip, rgba(rgb), 4 * k);
      glow(tip, 8 * k, rgb, busy ? 1 : .7);
      if (busy) circle(x, y, 20 + ((time * 30) % 60), 40, rgba(rgb, .35), 1.2);
    },
    // A long hall with a sawtooth roof, a chimney and a sheet of paper sliding out: the Story press.
    press(x, y, rgb, time, busy) {
      solid(x, y, 0, 34, 52, 46, 4, rgb);
      windows(x, y, 6, 30, 52.4, 4, rgb, time, busy);
      [-24, 0, 24].forEach((dx) => solid(x + dx, y, 34, 52, 15, 0, 4, rgb, { lit: .1 }));
      solid(x - 30, y + 30, 34, 90, 7, 6, 8, rgb, { lit: .2 });
      const puff = busy ? (time * .5) % 1 : .3;
      glow(point(x - 30, y + 30, 96 + puff * 30), (6 + puff * 8) * k, rgb, .55 * (1 - puff));
      const slide = busy ? (time * .9) % 1 : .5;
      const [px, py] = point(x + 40 + slide * 18, y - 30, 10 + slide * 4);
      brush.fillStyle = "#f4f9ff";
      brush.fillRect(px - 8 * k, py - 5 * k, 16 * k, 10 * k);
      brush.strokeStyle = rgba(rgb);
      brush.lineWidth = 1;
      brush.strokeRect(px - 8 * k, py - 5 * k, 16 * k, 10 * k);
    },
    // A slim tower with a lamp room and a beam that sweeps round: the Sentry.
    beacon(x, y, rgb, time, busy) {
      solid(x, y, 0, 14, 30, 26, 8, rgb);
      solid(x, y, 14, 104, 15, 11, 8, rgb);
      windows(x, y, 24, 90, 14, 8, rgb, time, false);
      solid(x, y, 104, 120, 19, 19, 8, rgb, { lit: .3 });
      solid(x, y, 120, 138, 21, 0, 8, rgb, { lit: .1 });
      const turn = time * (busy ? 1.4 : .6);
      const top = point(x, y, 112);
      const tip = point(x + Math.cos(turn) * 90, y + Math.sin(turn) * 90, 108);
      const beam = brush.createLinearGradient(top[0], top[1], tip[0], tip[1]);
      beam.addColorStop(0, rgba(rgb, .7));
      beam.addColorStop(1, rgba(rgb, 0));
      line(top, tip, beam, 6 * k);
      glow(top, 12 * k, rgb, .9);
    },
    // A round kiosk with an awning and a bell that swings when something is waiting: the Concierge.
    kiosk(x, y, rgb, time, busy) {
      solid(x, y, 0, 28, 34, 34, 16, rgb);
      windows(x, y, 5, 24, 34.4, 16, rgb, time, busy, 0);
      solid(x, y, 28, 36, 46, 40, 16, rgb, { lit: .12 });
      solid(x, y, 36, 52, 12, 0, 8, rgb, { lit: .2 });
      const swing = (busy ? 1 : .35) * Math.sin(time * 3);
      const bell = point(x + swing * 7, y, 44);
      glow(bell, 7 * k, [255, 238, 170], .9);
    },
    site(x, y, rgb, time) {
      const ring = (z) => Array.from({ length: 4 }, (_, i) =>
        point(x + Math.cos(Math.PI / 4 + i * Math.PI / 2) * 40, y + Math.sin(Math.PI / 4 + i * Math.PI / 2) * 40, z));
      brush.setLineDash([4, 5]);
      for (const z of [0, 46]) { path(ring(z)); brush.strokeStyle = rgba(rgb, .55); brush.lineWidth = 1.2; brush.stroke(); }
      ring(0).forEach((foot, i) => line(foot, ring(46)[i], rgba(rgb, .55), 1.2));
      brush.setLineDash([]);
      line(point(x - 30, y, 0), point(x - 30, y, 86), rgba(rgb), 2.5);
      const swing = .5 * Math.sin(time * .5);
      const end = point(x - 30 + Math.cos(swing) * 56, y + Math.sin(swing) * 56, 86);
      line(point(x - 30, y, 86), end, rgba(rgb), 2);
      line(end, [end[0], end[1] + 24 * k], rgba(rgb, .6));
      solid(x + 6, y + 6, 0, 16, 14, 14, 4, rgb, { edge: .8 });
    },
    // One floor for every tenth of the goal. The floors still to save for are only outlines.
    savings(x, y, rgb, time) {
      const built = town.tower;
      solid(x, y, 0, 8, 34, 32, 4, rgb);
      for (let floor = 0; floor < (built?.of ?? 10); floor++) {
        const z = 8 + floor * 13;
        if (floor < (built?.floors ?? 0)) {
          solid(x, y, z, z + 11, 21, 21, 4, rgb, { lit: .12 + floor * .02 });
          windows(x, y, z + 1, z + 10, 21.4, 4, rgb, time, false);
        } else {
          circle(x, y, 21, z + 11, rgba(rgb, .35), 1, [3, 5]);
        }
      }
      if (built && built.floors >= built.of) {
        line(point(x, y, 138), point(x, y, 162), rgba(rgb), 2);
        path([point(x, y, 162), point(x + 22, y, 155), point(x, y, 148)]);
        brush.fillStyle = rgba(rgb);
        brush.fill();
        glow(point(x, y, 162), 14 * k, rgb);
      }
    },
    // A statue for each of the most watched videos; the more views, the taller. The best stands in the middle.
    trophies(x, y, rgb, time) {
      solid(x, y, 0, 8, 38, 36, 12, rgb);
      const best = town.trophies.best.slice(0, 5);
      if (!best.length) return solid(x, y, 8, 22, 9, 9, 4, rgb, { lit: .15 });
      const most = Math.max(1, best[0].views);
      const stand = [[0, 0], [-23, -6], [23, -6], [-13, 22], [13, 22]];
      best.map((post, i) => ({ px: x + stand[i][0], py: y + stand[i][1], tall: 14 + 46 * Math.sqrt(post.views / most), i }))
        .sort((a, b) => depth(a.px, a.py) - depth(b.px, b.py))
        .forEach(({ px, py, tall: high, i }) => {
          solid(px, py, 8, 16, 8, 8, 4, rgb);
          solid(px, py, 16, 16 + high, 4.5, 2.5, 8, rgb, { lit: .3 });
          const head = point(px, py, 22 + high);
          if (!i) glow(head, (14 + 2 * Math.sin(time * 3)) * k, rgb);
          brush.beginPath();
          brush.arc(head[0], head[1], (i ? 4.5 : 6) * k, 0, 7);
          brush.fillStyle = rgba(i ? shade(rgb, .8) : [255, 244, 214]);
          brush.fill();
        });
    },
    // The week's boss: a floating crystal with eyes that shrinks as work gets finished.
    foe(x, y, rgb, time) {
      const { health, max } = town.boss;
      circle(x, y, 34, 2, rgba(rgb, .6), 1.5, [5, 4]);
      if (!health) {  // beaten: pieces on the floor under a gold light
        [[-14, 4, 9], [10, -8, 12], [6, 15, 7]].forEach(([dx, dy, size]) => solid(x + dx, y + dy, 0, size, size, 0, 4, rgb));
        glow(point(x, y, 28), 26 * k, [255, 214, 120], .8);
        return;
      }
      const size = 15 + 19 * health / max, lift = size + 9 + 5 * Math.sin(time * 1.7);
      const spin = still.matches ? .6 : time * .5;
      glow(point(x, y, lift), (size + 26) * k, rgb, .35);
      solid(x, y, lift - size, lift, 0, size, 6, rgb, { spin, lit: .05, edge: .9 });
      solid(x, y, lift, lift + size * .9, size, 0, 6, rgb, { spin, lit: .1, edge: .9 });
      const [cx, cy] = point(x, y, lift + 2), gap = size * .34 * k;
      for (const side of [-1, 1]) {
        line([cx + side * gap * 1.7, cy - gap * 1.25], [cx + side * gap * .4, cy - gap * .55], "#fff", 2 * k);
        brush.beginPath();
        brush.arc(cx + side * gap, cy, 2.6 * k, 0, 7);
        brush.fillStyle = "#fff";
        brush.fill();
      }
    },
  };

  function library(time) {
    const rgb = LOOK.library.rgb;
    [[0, 8, 66], [8, 16, 55], [16, 22, 45]].forEach(([z0, z1, r]) => solid(0, 0, z0, z1, r, r, 20, rgb));
    solid(0, 0, 22, 62, 31, 31, 12, rgb, { lit: .12 });
    windows(0, 0, 26, 56, 31.5, 12, rgb, time, true);
    solid(0, 0, 62, 68, 38, 38, 12, rgb);
    const lift = 106 + Math.sin(time * 1.3) * 5;
    glow(point(0, 0, lift), 62 * k, rgb, hover === "library" ? .85 : .5);
    circle(0, 0, 34, lift - 8 + Math.sin(time * .9) * 6, rgba(rgb, .75), 1.5);
    circle(0, 0, 46, lift + Math.cos(time * .7) * 8, rgba(rgb, .4), 1);
    solid(0, 0, lift - 24, lift, 0, 17, 4, rgb, { spin: time * .7, lit: .5, edge: 1 });
    solid(0, 0, lift, lift + 26, 17, 0, 4, rgb, { spin: time * .7, lit: .6, edge: 1 });
  }

  // A walking figure. The light overhead is what it is carrying.
  function figure(x, y, rgb, step, carrying = false, big = 1) {
    const size = k * big;
    const foot = point(x, y, 0), neck = point(x, y, (15 + Math.abs(Math.sin(step)) * 2) * big);
    brush.lineCap = "round";
    const swing = Math.sin(step) * 3 * size;
    line([neck[0], neck[1] + 7 * size], [foot[0] - swing, foot[1] + 2 * size], rgba(rgb), 3 * size);
    line([neck[0], neck[1] + 7 * size], [foot[0] + swing, foot[1] + 2 * size], rgba(rgb), 3 * size);
    line([neck[0], neck[1] + 8 * size], neck, rgba(rgb), 7.5 * size);
    brush.lineCap = "butt";
    brush.beginPath();
    brush.arc(neck[0], neck[1] - 6 * size, 5 * size, 0, 7);
    brush.fillStyle = "#f4f9ff";
    brush.fill();
    brush.beginPath();  // hair
    brush.arc(neck[0], neck[1] - 7 * size, 5.4 * size, Math.PI, Math.PI * 2);
    brush.fillStyle = rgba(rgb);
    brush.fill();
    if (carrying) glow([neck[0], neck[1] - 19 * size], 8 * size, rgb, 1);
    return [neck[0], neck[1]];
  }

  function floor(time) {
    const rgb = LOOK.library.rgb;
    glow(point(0, 0), 330 * k, [60, 110, 190], .22);
    for (let step = -280; step <= 280; step += 56) {
      const reach = Math.sqrt(290 * 290 - step * step);
      line(point(step, -reach), point(step, reach), rgba(rgb, .07));
      line(point(-reach, step), point(reach, step), rgba(rgb, .07));
    }
    circle(0, 0, 292, 0, rgba(rgb, .28), 1.5);
    circle(0, 0, FAR, 0, rgba(rgb, .16), 7 * k);
    circle(0, 0, 100, 0, rgba(rgb, .22), 1, [3, 6]);
    town.homes.forEach((home, i) => {
      const [x, y] = spot(i), colour = LOOK[home.id].rgb, built = home.state !== "coming";
      const door = (much) => point(x * much, y * much);
      const picked = chosen === home.id, under = hover === home.id;
      line(door(.33), door(.74), rgba(colour, built ? .16 : .06), 13 * k);
      line(door(.33), door(.74), rgba(colour, built ? .55 : .2), 1.2);
      circle(x, y, 60, 0, rgba(colour, picked || under ? .95 : .3), picked ? 2.5 : under ? 2 : 1);
      if (picked || under) glow(point(x, y), 80 * k, colour, picked ? .22 : .16);
      if (!built || home.state === "paused") return;
      const speed = home.state === "working" ? .55 : .16;
      const dot = (way, tint) => {
        for (let n = 0; n < 3; n++) {
          const along = (time * speed + n / 3 + i * .13) % 1;
          const [px, py] = door(way > 0 ? .74 - along * .41 : .33 + along * .41);
          glow([px + way * 3 * k, py], 6.5 * k, tint, .95);
        }
      };
      if (home.gave) dot(1, colour);                     // into the library
      if (READS.has(home.id)) dot(-1, [255, 255, 255]);  // out of it
    });
    for (const { id, x, y } of places().slice(1 + town.homes.length)) {
      const picked = chosen === id, under = hover === id;
      circle(x, y, 46, 0, rgba(LOOK[id].rgb, picked || under ? .95 : .3), picked ? 2.5 : under ? 2 : 1);
      if (picked || under) glow(point(x, y), 64 * k, LOOK[id].rgb, .18);
    }
    if (you.to) circle(you.to[0], you.to[1], 10 + 3 * Math.sin(time * 6), 0, rgba(YOU, .9), 1.5);
    circle(you.x, you.y, 13, 0, rgba(YOU, .9), 1.5);
  }

  const font = (weight, size) => `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;

  function label(at, text, rgb, strong) {
    // A building that is out of view keeps its name to itself, unless it is the one picked.
    if (!strong && (at[0] < 0 || at[0] > wide || at[1] < 0 || at[1] > tall)) return;
    brush.font = font(strong ? 700 : 600, wide < 420 ? 10 : 12);
    const width = brush.measureText(text).width + 16;
    const x = limit(at[0], width / 2 + 2, wide - width / 2 - 2), y = Math.max(13, at[1]);
    brush.beginPath();
    brush.roundRect(x - width / 2, y - 10, width, 20, 10);
    brush.fillStyle = "rgba(6,10,22,.82)";
    brush.fill();
    brush.strokeStyle = rgba(rgb, strong ? 1 : .6);
    brush.lineWidth = 1;
    brush.stroke();
    brush.fillStyle = "#f2f8ff";
    brush.textAlign = "center";
    brush.textBaseline = "middle";
    brush.fillText(text, x, y + .5);
  }

  // A small sign over a building: ? it needs you, ! it is stuck, a tick it finished something today.
  function sign([x, y], kind) {
    const colour = { ask: [255, 190, 80], stuck: [255, 110, 110], done: [110, 220, 160] }[kind] || [255, 255, 255];
    brush.beginPath();
    brush.arc(x, y, 9 * Math.min(1.2, Math.max(.8, k)), 0, 7);
    brush.fillStyle = rgba(colour);
    brush.fill();
    brush.fillStyle = "#08101f";
    brush.font = font(800, 12);
    brush.textAlign = "center";
    brush.textBaseline = "middle";
    brush.fillText({ ask: "?", stuck: "!", done: "✓" }[kind] || "", x, y + .5);
  }

  // A power lamp: how much of last week's Claude use this building took.
  function lamp([x, y], percent) {
    const wideBar = 34, fill = Math.min(1, percent / 60) * wideBar;
    const colour = percent >= 60 ? [255, 110, 110] : percent >= 35 ? [255, 190, 80] : [110, 220, 160];
    brush.fillStyle = "rgba(255,255,255,.18)";
    brush.fillRect(x - wideBar / 2, y, wideBar, 4);
    brush.fillStyle = rgba(colour);
    brush.fillRect(x - wideBar / 2, y, fill, 4);
  }

  function bubble([x, y], title, text, rgb) {
    const most = Math.min(210, wide - 24);
    brush.font = font(500, 11);
    const lines = [""];
    for (const word of String(text).split(" ")) {
      const next = (lines.at(-1) + " " + word).trim();
      if (brush.measureText(next).width <= most - 16 || !lines.at(-1)) lines[lines.length - 1] = next;
      else lines.push(word);
    }
    if (lines.length > 4) lines.splice(3, lines.length, lines[3] + "…");
    brush.font = font(700, 11);
    const inner = Math.max(brush.measureText(title).width, ...lines.map((one) => { brush.font = font(500, 11); return brush.measureText(one).width; }));
    const width = Math.min(most, inner + 18), height = 24 + lines.length * 14;
    const left = limit(x - width / 2, 4, wide - width - 4), top = Math.max(4, y - height - 14);
    path([[x - 6, top + height - 1], [x + 6, top + height - 1], [x, top + height + 8]]);
    brush.fillStyle = "rgba(10,18,38,.96)";
    brush.fill();
    brush.beginPath();
    brush.roundRect(left, top, width, height, 9);
    brush.fill();
    brush.strokeStyle = rgba(rgb);
    brush.lineWidth = 1.2;
    brush.stroke();
    brush.textAlign = "left";
    brush.textBaseline = "middle";
    brush.font = font(700, 11);
    brush.fillStyle = rgba(rgb);
    brush.fillText(title, left + 9, top + 12);
    brush.font = font(500, 11);
    brush.fillStyle = "#f2f8ff";
    lines.forEach((one, i) => brush.fillText(one, left + 9, top + 27 + i * 14));
  }

  // Lights thrown between the library and a building when something really happens.
  function burst(home, towards = true) {
    const place = placeOf(home);
    if (!place || still.matches) return;
    const library = [0, 0, 120], there = [place.x, place.y, 70];
    for (let n = 0; n < 7; n++) {
      bursts.push({ from: towards ? library : there, to: towards ? there : library,
        start: now + n * .08, rgb: towards ? LOOK.library.rgb : LOOK[home].rgb });
    }
    wake();
  }

  function sparks() {
    bursts = bursts.filter((one) => now - one.start < 1.4);
    for (const one of bursts) {
      const t = (now - one.start) / 1.4;
      if (t < 0) continue;
      const at = one.from.map((value, i) => value + (one.to[i] - value) * t);
      glow(point(at[0], at[1], at[2] + Math.sin(t * Math.PI) * 90), 10 * k, one.rgb, 1);
    }
  }

  function draw() {
    if (!town) return;
    cos = Math.cos(angle);
    sin = Math.sin(angle);
    up = Math.sqrt(1 - view.tilt * view.tilt);
    k = base * view.zoom;
    brush.clearRect(0, 0, wide, tall);
    floor(now);
    people = [];
    const things = [{ near: 0, paint: () => library(now) }];
    town.homes.forEach((home, i) => {
      const [x, y] = spot(i), look = LOOK[home.id];
      things.push({ near: depth(x, y), paint: () => {
        brush.globalAlpha = home.state === "paused" ? .45 : 1;
        BUILDINGS[look.build](x, y, look.rgb, now, home.state === "working");
        brush.globalAlpha = 1;
      } });
      home.residents.forEach((resident, n) => {
        if (resident.state === "coming") return;
        const key = home.id + ":" + n, beat = clocks.get(key) ?? n * .29 + i * .17;
        const inward = (beat % 1) < .5, travel = 1 - Math.abs((beat % 1) * 2 - 1);  // there and back
        const much = .7 - travel * .36, side = (n - (home.residents.length - 1) / 2) * 13;
        const length = Math.hypot(x, y), px = x * much - y / length * side, py = y * much + x / length * side;
        const person = { key, home, resident, x: px, y: py };
        people.push(person);
        things.push({ near: depth(px, py), paint: () => {
          const resting = resident.state === "paused" || talking === key || Math.hypot(px - you.x, py - you.y) < 38;
          person.head = figure(px, py, look.rgb, resting ? 0 : beat * 60, inward && resident.state !== "paused");
          person.resting = resting;
        } });
      });
    });
    for (const { id, x, y } of places().slice(1 + town.homes.length)) {
      things.push({ near: depth(x, y), paint: () => BUILDINGS[LOOK[id].build](x, y, LOOK[id].rgb, now) });
    }
    let head;
    things.push({ near: depth(you.x, you.y), paint: () => { head = figure(you.x, you.y, YOU, you.walking ? you.step : 0, false, 1.25); } });
    things.sort((a, b) => a.near - b.near).forEach((thing) => thing.paint());
    sparks();
    town.homes.forEach((home, i) => {
      const [x, y] = spot(i);
      const at = point(x, y, LOOK[home.id].tall + (hover === home.id ? 6 : 0));
      label(at, home.state === "working" ? "● " + home.name : home.name, LOOK[home.id].rgb, chosen === home.id || hover === home.id);
      if (home.sign) sign([at[0], at[1] - 24], home.sign.kind);
      if (home.power) lamp([at[0], at[1] + 14], home.power);
    });
    for (const { id, x, y } of places().slice(1 + town.homes.length)) {
      const strong = chosen === id || hover === id;
      const text = id === "tower" ? (town.tower ? `${town.tower.name} · ${town.tower.percent}%` : "Savings tower")
        : id === "trophy" ? `Trophies · ${town.trophies.count}`
          : town.boss.health ? `Boss · ${town.boss.health}/${town.boss.max}` : "Boss beaten";
      label(point(x, y, LOOK[id].tall), text, LOOK[id].rgb, strong);
    }
    label(point(0, 0, 160), `Library · ${town.library.held + town.library.notes.length}`, LOOK.library.rgb, chosen === "library");
    label([head[0], head[1] - 24 * k], "You", YOU, true);
    // Whoever was tapped speaks; otherwise whoever you have walked up to.
    const speaker = !touring && (people.find((one) => one.key === talking)
      || people.find((one) => Math.hypot(one.x - you.x, one.y - you.y) < 38));
    if (speaker?.head) {
      const { resident, home } = speaker;
      bubble([speaker.head[0], speaker.head[1] - 12 * k], `${resident.name} · ${resident.state}`,
        resident.did || home.news || home.does, LOOK[home.id].rgb);
    }
  }

  // ------------------------------------------------------------ moving

  const shown = () => !section.hidden && !document.hidden;
  const stirred = () => { touched = now; };

  // Walls are round: step into one and you slide round it.
  function bump() {
    for (const place of places()) {
      const dx = you.x - place.x, dy = you.y - place.y, apart = Math.hypot(dx, dy) || .1;
      if (apart >= place.size) continue;
      you.x = place.x + dx / apart * place.size - dy / apart * 2;
      you.y = place.y + dy / apart * place.size + dx / apart * 2;
    }
    const out = Math.hypot(you.x, you.y);
    if (out > EDGE) { you.x *= EDGE / out; you.y *= EDGE / out; }
  }

  function move(seconds) {
    let dx = 0, dy = 0;
    const across = (held.has("right") ? 1 : 0) - (held.has("left") ? 1 : 0);
    const away = (held.has("down") ? 1 : 0) - (held.has("up") ? 1 : 0);
    if (across || away) {
      you.to = null;
      you.path = [];
      dx = across * cos + away * sin;
      dy = -across * sin + away * cos;
    } else if (you.to) {
      dx = you.to[0] - you.x;
      dy = you.to[1] - you.y;
      you.long += seconds;
      if (Math.hypot(dx, dy) < 6 || you.long > 5) { you.to = you.path.shift() ?? null; you.long = 0; dx = dy = 0; }
    }
    const length = Math.hypot(dx, dy);
    you.walking = length > 0;
    if (!length) return;
    const stride = Math.min(120 * seconds, you.to ? length : Infinity);
    you.x += dx / length * stride;
    you.y += dy / length * stride;
    you.step += seconds * 14;
    bump();
    if (view.zoom > 1.15 && following) { aim.x = you.x; aim.y = you.y; }
    // Walking up to a door opens that building.
    if (across || away) {
      const near = places().find((place) => Math.hypot(you.x - place.x, you.y - place.y) < place.size + 26);
      if (near && near.id !== chosen) choose(near.id, false);
    }
  }

  function tick(seconds) {
    move(seconds);
    for (const person of people) {
      if (person.resting) continue;
      const speed = person.resident.state === "working" ? .22 : .06;
      clocks.set(person.key, (clocks.get(person.key) ?? Number(person.key.split(":")[1]) * .29
        + town.homes.indexOf(person.home) * .17) + seconds * (still.matches ? 0 : speed));
    }
    const ease = still.matches ? 1 : 1 - Math.exp(-seconds * 7);
    for (const key of Object.keys(view)) view[key] += (aim[key] - view[key]) * ease;
    // The town turns gently by itself only when nobody is playing with it.
    const idle = !still.matches && now - touched > 8 && view.zoom < 1.05 && !drag && !you.walking;
    sway += ((idle ? 1 : 0) - sway) * ease * .4;
    angle = view.turn + Math.sin(now * .11) * .2 * sway;
  }

  // With reduced motion, frames are only drawn while the owner is doing something.
  const moving = () => !still.matches || held.size || you.to || bursts.length
    || Object.keys(view).some((key) => Math.abs(aim[key] - view[key]) > .002);

  function loop(stamp) {
    frame = 0;
    if (!shown() || !town) return;
    if (stamp - last >= 30) {
      now = stamp / 1000;
      tick(Math.min(.1, (stamp - last) / 1000));
      last = stamp;
      draw();
    }
    if (moving()) frame = requestAnimationFrame(loop);
  }

  function wake() {
    if (!frame && shown()) frame = requestAnimationFrame(loop);
  }

  function redraw() {
    tick(0);
    draw();
    wake();
  }

  function size() {
    const box = canvas.getBoundingClientRect();
    if (!box.width) return;
    const sharp = Math.min(devicePixelRatio || 1, 2);
    wide = box.width;
    tall = box.height;
    canvas.width = Math.round(wide * sharp);
    canvas.height = Math.round(tall * sharp);
    brush.setTransform(sharp, 0, 0, sharp, 0, 0);
    base = Math.min(wide / (EDGE * 2 + 8), tall / (EDGE * 1.4));
    redraw();
  }

  // ------------------------------------------------------------ the camera and the owner

  function look(id) {
    const place = places().find((one) => one.id === id);
    following = false;
    Object.assign(aim, id && place && id !== "library" ? { zoom: 1.75, x: place.x, y: place.y } : { zoom: 1.35, x: 0, y: 0 });
    stirred();
  }

  function overview() {
    following = false;
    talking = null;
    Object.assign(aim, { zoom: 1, tilt: .52, x: 0, y: 0 });
    stirred();
    redraw();
  }

  function zoom(by) {
    aim.zoom = limit(aim.zoom * by, 1, 3);
    following = aim.zoom > 1.15;
    Object.assign(aim, following ? { x: you.x, y: you.y } : { x: 0, y: 0 });
    stirred();
    redraw();
  }

  // The way to a spot, going round the library when the straight line would run through it.
  function route(x, y) {
    const dx = x - you.x, dy = y - you.y;
    const along = limit(-(you.x * dx + you.y * dy) / (dx * dx + dy * dy || 1), 0, 1);
    if (Math.hypot(you.x + dx * along, you.y + dy * along) >= 84) return [[x, y]];
    const from = Math.atan2(you.y, you.x);
    let turn = Math.atan2(y, x) - from;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    const steps = Math.max(2, Math.ceil(Math.abs(turn) / .7));
    return [...Array.from({ length: steps + 1 }, (_, i) =>
      [Math.cos(from + turn * i / steps) * 112, Math.sin(from + turn * i / steps) * 112]), [x, y]];
  }

  function walk(x, y) {
    you.path = route(x, y);
    you.to = you.path.shift();
    you.long = 0;
    following = aim.zoom > 1.15;
    if (still.matches) { you.x = x; you.y = y; you.to = null; you.path = []; bump(); }
    wake();
  }

  const doorOf = (place) => {
    const out = Math.hypot(place.x, place.y);
    if (!out) return [30, 90];
    const much = 1 - (place.size + 12) / out;
    return [place.x * much, place.y * much];
  };

  // Walk to a place's door while the camera stays on the place itself.
  function visit(id) {
    look(id);
    walk(...doorOf(placeOf(id)));
    following = false;
    if (id !== "library") aim.zoom = 1.55;  // far enough back for the tallest one
  }

  // The owner picked a building: show it, walk to its door and, if asked, fly the camera there.
  function choose(id, fly = true) {
    chosen = id;
    talking = null;
    panel();
    if (fly) visit(id);
    redraw();
  }

  // ------------------------------------------------------------ the morning walk

  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function endWalk() {
    run++;
    if (!touring) return;
    touring = false;
    you.path = [];
    you.to = null;
    $("townSays").hidden = true;
    $("townWalk").textContent = "Morning walk";
    $("townWalk").setAttribute("aria-pressed", "false");
    if (!busy && !speech.size) setStatus("Ready.");
  }

  // Stopping on purpose also cuts off whatever is being said.
  function stopWalk() {
    if (!touring) return;
    stopVoice();
    endWalk();
  }

  async function morningWalk() {
    if (touring || !town) return;
    if (busy) { $("townStatus").textContent = "Jarvis is busy answering. Try again in a moment."; return; }
    stopVoice();
    const mine = ++run, voice = turn, stops = town.walk;
    // Anything that cuts the voice off, such as Stop or a new question, ends the walk too.
    const over = () => run !== mine || turn !== voice || section.hidden;
    touring = true;
    talking = null;
    $("townStatus").textContent = "";
    $("townWalk").textContent = "Stop walk";
    $("townWalk").setAttribute("aria-pressed", "true");
    canvas.scrollIntoView({ block: "nearest" });
    for (const stop of stops) {
      chosen = stop.at;
      panel();
      $("townSays").hidden = false;
      $("townSays").textContent = stop.say;
      visit(stop.at);
      redraw();
      for (let waited = 0; you.to && waited < 80 && !over(); waited++) await pause(100);
      if (over()) break;
      say(stop.say);
      await Promise.race([spoken(), pause(5000 + stop.say.length * 90)]);
      if (over()) break;
      await pause(500);
      if (over()) break;
    }
    if (run !== mine) return;
    endWalk();
    if (!section.hidden) overview();
  }

  // Typed or spoken: "morning walk", "go to the trophy room", "stop the walk".
  window.jarvisTown = {
    command(message) {
      const said = String(message).trim().toLowerCase().replace(/[.!?]+$/, "")
        .replace(/^(?:(?:hey|okay|ok)[, ]+)?(?:jarvis[, ]+)?(?:(?:can|could) you )?(?:please )?/, "")
        .replace(/[, ]+(?:please|sir|jarvis)$/, "");
      const show = async () => {
        openPage("agents", { focus: false });
        await load();
      };
      if (/^(?:(?:start|do|take me on) (?:the |my |a )?)?morning walk$|^(?:walk|take) me (?:a)?round (?:the )?town$|^(?:give me )?(?:a |the )?town tour$/.test(said)) {
        return { reply: "Right this way, sir.", go: () => show().then(morningWalk) };
      }
      if (touring && /^stop(?: (?:the )?(?:walk|tour))?$/.test(said)) return { reply: "Stopping the walk.", go: async () => stopWalk() };
      const id = SAID[said.match(/^(?:go|walk|head|take me)(?: over| back)? to (?:the |my )?(.+)$/)?.[1]];
      if (!id) return null;
      const named = Object.keys(SAID).find((name) => SAID[name] === id);
      return { reply: `Heading to the ${named}.`, go: () => show().then(() => { stopWalk(); choose(id); }) };
    },
  };

  // What is under the pointer: an agent, a building, or just ground.
  function under(x, y) {
    const person = people.filter((one) => one.head && Math.abs(x - one.head[0]) < 12 + 4 * k
      && y > one.head[1] - 18 - 6 * k && y < one.head[1] + 14 + 12 * k)
      .sort((a, b) => depth(b.x, b.y) - depth(a.x, a.y))[0];
    if (person) return { person };
    const place = places().filter((one) => {
      const foot = point(one.x, one.y), top = point(one.x, one.y, LOOK[one.id].tall);
      return Math.abs(x - foot[0]) < (one.size - 4) * k && y > top[1] - 12 && y < foot[1] + 24 * k * view.tilt;
    }).sort((a, b) => depth(b.x, b.y) - depth(a.x, a.y))[0];
    return place ? { place } : {};
  }

  const where = (event) => {
    const box = canvas.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };

  canvas.addEventListener("pointerdown", (event) => {
    stopWalk();
    fingers.set(event.pointerId, where(event));
    canvas.setPointerCapture(event.pointerId);
    // Keep the town where the eye sees it when the gentle turning stops.
    view.turn = aim.turn = angle;
    sway = 0;
    stirred();
    if (fingers.size === 2) drag = { pinch: spread(), zoom: aim.zoom };
    else drag = { at: where(event), turn: aim.turn, tilt: aim.tilt, moved: false };
  });

  canvas.addEventListener("pointermove", (event) => {
    const at = where(event);
    if (fingers.has(event.pointerId)) fingers.set(event.pointerId, at);
    if (!drag) {
      const found = town ? under(...at) : {};
      const next = found.place?.id ?? null;
      canvas.style.cursor = found.person || found.place ? "pointer" : "grab";
      if (next !== hover) { hover = next; redraw(); }
      return;
    }
    stirred();
    if (drag.pinch) {
      if (fingers.size === 2) {
        aim.zoom = view.zoom = limit(drag.zoom * spread() / drag.pinch, 1, 3);
        following = aim.zoom > 1.15;
        if (!following) Object.assign(aim, { x: 0, y: 0 });
        redraw();
      }
      return;
    }
    const dx = at[0] - drag.at[0], dy = at[1] - drag.at[1];
    if (Math.hypot(dx, dy) > 6) drag.moved = true;
    if (!drag.moved) return;
    canvas.style.cursor = "grabbing";
    view.turn = aim.turn = drag.turn + dx * .007;
    if (event.pointerType === "mouse") view.tilt = aim.tilt = limit(drag.tilt + dy * .003, .34, .82);
    redraw();
  });

  canvas.addEventListener("pointerup", (event) => {
    const tap = drag && !drag.pinch && !drag.moved;
    fingers.delete(event.pointerId);
    drag = null;
    if (!tap || !town) return;
    const at = where(event), found = under(...at);
    if (found.person) {
      talking = talking === found.person.key ? null : found.person.key;
      chosen = found.person.home.id;
      panel();
      redraw();
    } else if (found.place) {
      choose(found.place.id);
    } else {
      talking = null;
      const [x, y] = ground(...at);
      if (Math.hypot(x, y) <= EDGE) walk(x, y);
      redraw();
    }
  });
  canvas.addEventListener("pointercancel", (event) => { fingers.delete(event.pointerId); drag = null; });
  canvas.addEventListener("pointerleave", () => { if (hover && !drag) { hover = null; redraw(); } });
  // A trackpad pinch, or Ctrl and the wheel. A plain wheel still scrolls the page.
  canvas.addEventListener("wheel", (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    zoom(Math.exp(-event.deltaY * .004));
  }, { passive: false });

  const KEYS = { arrowup: "up", w: "up", arrowdown: "down", s: "down", arrowleft: "left", a: "left", arrowright: "right", d: "right" };
  canvas.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (KEYS[key] || key === "0") stopWalk();
    if (KEYS[key]) { held.add(KEYS[key]); following = aim.zoom > 1.15; stirred(); wake(); }
    else if (key === "+" || key === "=") zoom(1.25);
    else if (key === "-") zoom(.8);
    else if (key === "q") { aim.turn -= .4; stirred(); redraw(); }
    else if (key === "e") { aim.turn += .4; stirred(); redraw(); }
    else if (key === "0") overview();
    else return;
    event.preventDefault();
  });
  canvas.addEventListener("keyup", (event) => { held.delete(KEYS[event.key.toLowerCase()]); });
  canvas.addEventListener("blur", () => held.clear());
  $("townIn").addEventListener("click", () => zoom(1.35));
  $("townOut").addEventListener("click", () => zoom(1 / 1.35));
  $("townWhole").addEventListener("click", () => { stopWalk(); overview(); });
  $("townWalk").addEventListener("click", () => (touring ? stopWalk() : morningWalk()));

  // ------------------------------------------------------------ the side panel

  const when = (stamp) => new Date(stamp).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const words = (tag, text, className = "") => element(tag, { textContent: text, className });
  const list = (rows) => element("ul", { className: "town-list" }, ...rows.map((row) => words("li", row)));
  const count = (n, one) => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;
  const act = (text, onclick, primary = false) => element("button", { type: "button", textContent: text, onclick, className: primary ? "primary" : "" });

  function libraryPanel() {
    const { notes, works, backed, held: kept, unsure } = town.library;
    const yours = element("ul", { className: "town-list" }, ...notes.map((note) => {
      const drop = act("Remove", () => send(["/api/town", { action: "forget", id: note.id }], "Removed from the library."));
      drop.setAttribute("aria-label", "Remove " + note.text);
      return element("li", {}, words("span", (note.kind === "change" ? "Change you asked for: " : "") + note.text), drop);
    }));
    return [
      words("h3", "The library"),
      words("p", `${count(kept, "lesson")} backed or proven, ${unsure} not sure yet. Every agent reads it before a job.`, "town-note"),
      words("h4", "From you"),
      notes.length ? yours : words("p", "Nothing yet. Add a lesson below and every agent gets it.", "town-note"),
      works.length ? words("h4", "Proven on your videos") : "", works.length ? list(works.slice(0, 4)) : "",
      words("h4", "Backed by research"),
      backed.length ? list(backed.slice(0, 5)) : words("p", "Nothing has passed a check yet.", "town-note"),
    ];
  }

  function resident(home, one, n) {
    const talk = act(one.name, () => {
      talking = home.id + ":" + n;
      look(home.id);
      Object.assign(aim, { x: aim.x * .75, y: aim.y * .75, zoom: 1.6 });  // the agents walk in front of the door
      redraw();
    });
    talk.className = "town-who";
    const row = element("li", {}, one.state === "coming" ? words("span", one.name) : talk, words("small", one.state));
    row.dataset.state = one.state;
    if (home.id === "studio" && one.id && one.state !== "coming") {
      const paused = one.state === "paused";
      row.append(act(paused ? "Wake up" : "Pause", () => send(
        ["/api/missions", { mission: "films", action: paused ? "resume" : "pause", agent: one.id }],
        `${one.name} ${paused ? "is back at work" : "is paused"}.`)));
    }
    return row;
  }

  function homePanel(home) {
    const visit = home.visit;
    const jobs = (JOBS[home.id] || []).map((job) => job.page
      ? act(job.label, () => goTo(job.page, job.tab))
      : act(home.state === "working" ? "Working…" : job.label, async () => {
        $("townStatus").textContent = "Starting…";
        if (await send(job.send, job.said)) burst(home.id);
      }, true));
    for (const button of jobs) if (button.textContent === "Working…") button.disabled = true;
    return [
      words("h3", home.name),
      words("p", home.does, "town-note"),
      jobs.length ? element("div", { className: "town-jobs" }, ...jobs) : "",
      element("ul", { className: "town-people" }, ...home.residents.map((one, n) => resident(home, one, n))),
      home.news ? words("p", home.news) : "",
      home.sign ? element("p", { className: "town-sign town-sign-" + home.sign.kind }, home.sign.text + " ", act("Open", () => goTo(home.sign.page))) : "",
      home.power ? words("p", `Used about ${home.power}% of last week's Claude use.`, "town-note") : "",
      home.state === "coming" ? "" : words("p", visit
        ? `Last at the library ${when(visit.at)}${visit.took ? ", took " + count(visit.took, "lesson") : ""}.`
        : READS.has(home.id) ? "Has not been to the library since the town opened." : "Fills the library; it does not borrow.", "town-note"),
      home.gave ? words("h4", `Added to the library: ${home.gave}`) : "",
      home.gave ? list(home.samples) : "",
    ];
  }

  const goTo = (page, tab) => {
    location.hash = "#" + page;
    if (tab) document.dispatchEvent(new CustomEvent("jarvis:money-tab", { detail: tab }));
  };
  const dollars = (cents) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  const buttons = (...made) => element("div", { className: "town-jobs" }, ...made);

  function towerPanel() {
    const built = town.tower;
    if (!built) {
      return [words("h3", "Savings tower"), words("p", "Add a savings goal in My Money and the tower starts going up."),
        buttons(act("Open savings goals", () => goTo("money", "savings"), true))];
    }
    const meter = element("progress", { max: built.target_cents, value: Math.min(built.saved_cents, built.target_cents) });
    meter.setAttribute("aria-label", built.name + " savings");
    return [
      words("h3", `${built.name} tower`),
      words("p", `${dollars(built.saved_cents)} of ${dollars(built.target_cents)} saved · ${built.percent}%`),
      meter,
      words("p", `${built.floors} of ${built.of} floors built, one for each tenth. It counts what the goal says is saved, not your account balances.`, "town-note"),
      buttons(act("Open savings goals", () => goTo("money", "savings"), true)),
    ];
  }

  function trophyPanel() {
    const { count: videos, views, best } = town.trophies;
    const rows = element("ul", { className: "town-list" }, ...best.map((post) => element("li", {},
      post.url ? element("a", { href: post.url, textContent: post.title, target: "_blank", rel: "noreferrer" })
        : words("span", post.title),
      words("small", count(post.views, "view")))));
    return [
      words("h3", "Trophy room"),
      words("p", videos ? `${count(videos, "video")} · ${count(views, "view")} between them. The most watched get statues.`
        : "No posted videos yet. Your first one gets the first statue.", "town-note"),
      videos ? rows : "",
      buttons(act("Open Social accounts", () => goTo("social"))),
    ];
  }

  function bossPanel() {
    const foe = town.boss;
    const meter = element("progress", { max: foe.max, value: foe.health });
    meter.setAttribute("aria-label", foe.name + " health");
    return [
      words("h3", foe.health ? foe.name : `${foe.name}: beaten`),
      words("p", foe.health ? `${foe.health} of ${foe.max} health · a new boss comes on Monday`
        : "Beaten for this week. A new boss comes on Monday."),
      meter,
      words("h4", "This week's hits"),
      list(foe.hits.map((hit) => `${hit.what} × ${hit.n} = ${hit.damage} damage (${hit.each} each)`)),
      words("p", `Bosses beaten so far: ${foe.beaten}`, "town-note"),
      buttons(act("Open Needs you", () => goTo("needs"), true), act("Open Clips", () => goTo("clips"))),
    ];
  }

  function panel() {
    const home = town.homes.find((one) => one.id === chosen);
    const landmark = { tower: towerPanel, trophy: trophyPanel, boss: bossPanel }[chosen];
    $("townPlace").replaceChildren(...(home ? homePanel(home) : (landmark || libraryPanel)()));
    for (const button of $("townPlaces").children) button.setAttribute("aria-pressed", String(button.dataset.place === chosen));
  }

  // ------------------------------------------------------------ the data

  function paint(next) {
    town = next;
    layout(town.homes.length);
    document.dispatchEvent(new CustomEvent("jarvis:town", { detail: next }));
    // Something really happened since the last look: show it travelling.
    for (const home of town.homes) {
      const before = seen.get(home.id), at = home.visit?.at ?? "";
      if (before && before.at !== at) burst(home.id);
      if (before && home.gave > before.gave) burst(home.id, false);
      seen.set(home.id, { at, gave: home.gave });
    }
    const marks = { tower: town.tower?.floors ?? 0, trophy: town.trophies.count, boss: -town.boss.health };
    for (const [id, value] of Object.entries(marks)) {
      if (seen.has(id) && value > seen.get(id)) burst(id);  // a floor, a statue or a hit
      seen.set(id, value);
    }
    if (!$("townPlaces").children.length) {
      for (const { id } of places()) {
        const name = nameOf(id);
        const button = element("button", { type: "button", textContent: name, onclick: () => choose(id) });
        button.dataset.place = id;
        $("townPlaces").append(button);
      }
    }
    // Leave the panel alone while the owner is on one of its buttons.
    if (!$("townPlace").contains(document.activeElement)) panel();
    size();
    schedule();
  }

  // Look often while somebody is working, rarely otherwise.
  function schedule() {
    clearTimeout(timer);
    if (section.hidden) return;
    const working = town?.homes.some((home) => home.state === "working");
    timer = setTimeout(() => (shown() ? load() : schedule()), working ? 3000 : 15000);
  }

  async function load() {
    try {
      paint(await api("/api/town"));
    } catch (error) {
      $("townStatus").textContent = error.message;
      schedule();
    }
  }

  // Every button that changes something: do it, then read the town again.
  async function send([url, body], done) {
    try {
      await api(url, body);
      document.activeElement?.blur();
      await load();
      $("townStatus").textContent = done;
      return true;
    } catch (error) {
      $("townStatus").textContent = error.message;
      return false;
    }
  }

  $("townTeach").addEventListener("submit", async (event) => {
    event.preventDefault();
    const box = $("townLesson");
    if (!box.value.trim()) return box.focus();
    if (await send(["/api/town", { action: "teach", text: box.value }], "Added. Every agent gets it on its next job.")) {
      box.value = "";
      choose("library", false);
      overview();
      for (const home of READS) burst(home);
    }
  });

  new ResizeObserver(size).observe(canvas);
  document.addEventListener("visibilitychange", () => { held.clear(); wake(); });

  function open() {
    clearTimeout(timer);
    if (section.hidden) return stopWalk();
    $("townStatus").textContent = "";
    load();
  }
  document.addEventListener("jarvis:page", open);
  // app.js can open #agents before this deferred script has registered.
  open();
})();
