'use strict';
// ---------- the long road: the race sections after Eagle Peak ----------
// Each section is built onto the end of the one before it. Inside a section, (0, 0) is the right-hand
// edge of its starting platform. Everything that moves is a pure function of the shared clock, so every
// player sees the same thing without any extra messages.
Object.assign(SHAKE, { worm: [24, 24, 9], kong: [28, 17, 10] });
BITERS.add('worm');

const cyc = (t, p) => ((t % p) + p) % p;             // time into the current cycle
const hash = (a, b = 0) => mulberry32(a * 7919 + b * 104729 + 5)(); // the same "random" number for everyone
const ease = k => k * k * (3 - 2 * k);

function extendRace(L, K) {
  const { SPIKE, METAL } = K;
  const ICE = { kind: 'ice', grip: false, fric: 0.01 };
  const LAVA = { kind: 'lava', kill: true, grip: false, name: 'Lava', fric: 0.9 };
  let X = 18900, Y = -1480, N = L.checkpoints.length;

  // ----- parts, all placed relative to the section being built -----
  const B = (x1, y1, x2, y2, o) => K.B(X + x1, Y + y1, X + x2, Y + y2, o);
  const posed = (s, f) => { const x0 = X, y0 = Y; s.hx = X + 900; s.pose = t => { const q = f(t); return { x: x0 + q.x, y: y0 + q.y, a: q.a || 0 }; }; Object.assign(s, s.pose(0)); return L.add(s); };
  const box = (hw, hh, o) => new Solid(Object.assign({ type: 'box', hw, hh, kind: 'mover', fric: 0.7 }, o));
  const ball = (r, o) => new Solid(Object.assign({ type: 'circle', r, kind: 'saw', grip: false, fric: 0.5 }, o));
  // a block that moves: f(t) returns [dx, dy, angle]
  const slide = (x1, y1, x2, y2, f, o) => posed(box((x2 - x1) / 2, (y2 - y1) / 2, o), t => { const [dx, dy, a] = f(t); return { x: (x1 + x2) / 2 + dx, y: (y1 + y2) / 2 + dy, a }; });
  const mover = (x, y, hw, ax, ay, period, phase = 0, o) => posed(box(hw, 10, o), t => { const k = Math.sin(TAU * t / period + phase); return { x: x + ax * k, y: y + ay * k }; });
  const orbit = (cx, cy, r, hw, w, phase) => posed(box(hw, 9, { fric: 0.8 }), t => ({ x: cx + Math.cos(w * t + phase) * r, y: cy + Math.sin(w * t + phase) * r }));
  const cross = (cx, cy, arm, f) => { for (let k = 0; k < 2; k++) posed(box(arm, 11, { fric: 0.9 }), t => ({ x: cx, y: cy, a: f(t) + k * Math.PI / 2 })); };
  const saw = (x, y, ax, ay, w, phase = 0, r = 30) => K.saw(X + x, Y + y, ax, ay, w, phase, r);
  const mace = (x, y, len, amp, period, phase = 0) => K.mace(X + x, Y + y, len, amp, period, phase);
  const axe = (x, y, len, amp, period, phase = 0) => K.pendulum(X + x, Y + y, len, amp, period, phase);
  const windmill = (x, y, arm, w, dmg) => K.windmill(X + x, Y + y, arm, w, dmg);
  const crusher = (x, yUp, yDown, period, off) => K.crusher(X + x, Y + yUp, Y + yDown, period, off);
  const spikes = (x1, x2, y) => { B(x1, y, x2, y + 20, SPIKE); B(x1, y + 20, x2, y + 520); };
  const hangSpikes = (x1, x2, y) => B(x1, y, x2, y + 20, Object.assign({ a: Math.PI }, SPIKE)); // pointing down
  const lava = (x1, x2, y) => B(x1, y, x2, y + 600, LAVA);
  const tile = (x1, y, x2) => B(x1, y, x2, y + 24, { kind: 'crumble', crumble: true });
  const blink = (x1, y, x2, off) => { const s = B(x1, y, x2, y + 24, { kind: 'blink' }); s.blink = { period: 3.2, on: 1.85, off }; L.blinks.push(s); };
  const slope = (x1, y1, x2, y2, o) => {
    const a = Math.atan2(y2 - y1, x2 - x1), hh = 14;
    return L.add(new Solid(Object.assign({ type: 'box', x: X + (x1 + x2) / 2 - Math.sin(a) * hh, y: Y + (y1 + y2) / 2 + Math.cos(a) * hh, hw: Math.hypot(x2 - x1, y2 - y1) / 2, hh, a, kind: 'stone', fric: 0.6 }, o)));
  };
  const sign = (x, y, text, big) => L.signs.push({ x: X + x, y: Y + y, text, big });
  // moving dangers: f(t, add) lists whatever is there at time t
  const gen = (x1, x2, f) => L.gens.push({ x1: X + x1, x2: X + x2, f });
  const fauna = (x1, x2, f) => L.faunas.push({ x1: X + x1, x2: X + x2, f });
  // something that travels along a path over and over. Each node after the first is [x, y, speed],
  // [x, y, 'fall'] or [x, y, 'hop']; vary(k) scales the speed of the k-th one
  const roller = (nodes, period, off, o, vary) => {
    const x0 = X, y0 = Y, legs = []; let T = 0, D = 0;
    for (let i = 1; i < nodes.length; i++) {
      const [ax, ay] = nodes[i - 1], [bx, by, how] = nodes[i], d = Math.hypot(bx - ax, by - ay);
      const time = how === 'fall' ? Math.sqrt(2 * (by - ay) / 1800) : how === 'hop' ? d / 460 : d / how;
      legs.push({ ax, ay, bx, by, how, t0: T, time, d0: D, d }); T += time; D += d;
    }
    const at = tau => {
      const q = legs.find(q => tau < q.t0 + q.time); if (!q || tau < 0) return null;
      const k = (tau - q.t0) / q.time;
      return { x: lerp(q.ax, q.bx, k), y: q.how === 'fall' ? q.ay + (q.by - q.ay) * k * k : lerp(q.ay, q.by, k) - (q.how === 'hop' ? Math.sin(k * Math.PI) * 70 : 0), vx: (q.bx - q.ax) / q.time, vy: (q.by - q.ay) / q.time, spin: (q.d0 + q.d * k) / o.r * (q.bx < q.ax ? -1 : 1) };
    };
    const xs = nodes.map(n => n[0]), slow = vary ? 0.75 : 1;
    gen(Math.min(...xs), Math.max(...xs), (t, add) => {
      const n = Math.floor((t - off) / period);
      for (let j = 0; j <= Math.ceil(T / slow / period); j++) {
        const k = vary ? vary(n - j) : 1, q = at((t - (n - j) * period - off) * k);
        if (q) add(new Solid(Object.assign({ type: 'circle', grip: false, fric: 0.3 }, o, { x: x0 + q.x, y: y0 + q.y, vx: q.vx * k, vy: q.vy * k, spin: q.spin })));
      }
    });
  };

  // ----- a section: a platform with a flag and a sign, then whatever build() makes; it returns [width, rise] -----
  const section = (name, hint, build) => {
    B(0, 0, 320, 900, { kind: 'rock' });
    L.checkpoints.push({ x: X + 110, y: Y, name });
    X += 320;
    sign(-150, -250, `${++N - 1}  ${name.toUpperCase()}`, true);
    if (hint) sign(-150, -220, hint);
    if (N % 2) L.rockPiles.push({ x: X - 110, y: Y });
    const zone = { X, Y, x1: X - 320, name };
    const [w, dy] = build(zone);
    X += w; Y += dy;
    zone.x2 = X;
    L.zones.push(zone);
    if (odd[name]) odd[name]();
  };
  // the sections from level3.js are dotted about among these, each one straight after the section named here
  const AFTER = { 'Echo': 'Piranha River', 'Mirror Lake': 'Blink Blocks', 'Topsy Turvy': 'Runaway Train', 'Bad Signal': 'Portal Panic', 'Memory Lane': 'Gravity Flip', 'The Watcher': 'Hurricane', 'Shadow World': 'Wrecking Yard' };
  const odd = {};
  strangeRace(L, { B, posed, ball, slide, mover, saw, mace, crusher, spikes, lava, METAL, ICE, SPIKE, section: (name, hint, build) => { odd[AFTER[name]] = () => section(name, hint, build); } });

  // ===== 10: PENGUIN SLIDE =====
  section('Penguin Slide', 'Jump the spikes. The penguins will not stop', z => {
    const ice = Object.assign({ slick: true }, ICE), runs = [[0, 0, 700, 260], [860, 330, 1500, 570], [1680, 640, 2300, 870]];
    for (const [x1, y1, x2, y2] of runs) {
      slope(x1, y1, x2, y2, ice);
      L.decos.push({ poly: [[X + x1, Y + y1 + 24], [X + x2, Y + y2 + 24], [X + x2, Y + 1500], [X + x1, Y + 1500]] });
    }
    for (const [i, x] of [[0, 430], [1, 1200], [2, 2050]]) { // spikes standing on the ice
      const [x1, y1, x2, y2] = runs[i], a = Math.atan2(y2 - y1, x2 - x1), y = y1 + (y2 - y1) * (x - x1) / (x2 - x1);
      L.add(new Solid(Object.assign({ type: 'box', x: X + x + Math.sin(a) * 4, y: Y + y - Math.cos(a) * 4, hw: 16, hh: 8, a }, SPIKE)));
    }
    B(600, 300, 700, 1000); B(860, 396, 960, 1000); spikes(700, 860, 480);
    B(1400, 580, 1500, 1200); B(1680, 706, 1780, 1200); spikes(1500, 1680, 790);
    roller([[-10, -20], [700, 240, 420], [862, 308, 'hop'], [1500, 548, 420], [1682, 618, 'hop'], [2300, 848, 420]], 2.1, 0,
      { r: 16, kind: 'penguin', dmg: 7, kb: 480, name: 'a Penguin' }, k => 0.8 + hash(k) * 0.7);
    return [2300, 870];
  });

  // ===== 11: PIRANHA RIVER =====
  section('Piranha River', 'Run on the logs as they spin', z => {
    const W = 1470, x0 = X, y0 = Y;
    L.waters.push({ x1: X, y1: Y + 70, x2: X + W, y2: Y + 420 });
    B(0, 420, W, 900, { kind: 'sand' });
    for (let i = 0; i < 8; i++) {
      const w = (i % 2 ? -1 : 1) * (1.5 + (i % 3) * 0.6), deep = i % 3 === 2 ? 46 : 10;
      posed(ball(44, { kind: 'log', grip: true, fric: 0.7 }), t => ({ x: 120 + 175 * i, y: 42 + deep * Math.sin(t * 1.3 + i), a: w * t }));
    }
    fauna(0, W, (t, out) => {
      for (let i = 0; i < 7; i++) { // jumping out between the logs
        const u = cyc(t + i * 0.83, 2.5) / 0.95;
        if (u < 1) out.push({ x: x0 + 207 + 175 * i, y: y0 + 100 - 290 * 4 * u * (1 - u), r: 11, dmg: 9, kb: 380, name: 'Piranhas', kind: 'fish', up: u < 0.5 });
      }
      for (let i = 0; i < 12; i++) { // and waiting underneath
        const a = t * 0.55 + i * 0.09 + (i % 3) * 2.1;
        out.push({ x: x0 + W / 2 + Math.sin(a) * (W / 2 - 40), y: y0 + 130 + (i * 53) % 200 + Math.sin(t * 5 + i) * 8, r: 9, dmg: 7, kb: 200, name: 'Piranhas', kind: 'piranha', dir: Math.cos(a) > 0 ? 1 : -1 });
      }
    });
    z.bot = c => {
      if (!c.b.inWater) return false;
      c.inp.right = c.inp.up = 1; if (c.ai.jt <= 0) { c.inp.jumpP = 1; c.ai.jt = 0.5; }
      if (c.x > W - 120) { c.inp.grabL = c.inp.grabR = 1; c.inp.ax = 0.7; c.inp.ay = -0.7; }
      return true;
    };
    return [W, 0];
  });

  // ===== 12: HUMAN CANNONS =====
  section('Human Cannons', 'Jump in a cannon.  SPACE: fire', z => {
    const W = 1760, x0 = X, y0 = Y, first = L.guns.length;
    lava(0, W, 420);
    const gun = (x, y, a0, amp, w, ph, bob = 0) => L.guns.push({ speed: 1180, pos: t => ({ x: x0 + x, y: y0 + y + bob * Math.sin(t * 1.4) }), ang: t => a0 + amp * Math.sin(t * w + ph) });
    gun(95, -125, -0.85, 0.5, 1.9, 0);
    gun(640, -140, -0.8, 0.55, 2.3, 1);
    gun(1180, -170, -0.85, 0.5, 2.0, 2, 70);
    saw(900, -420, 0, 120, 1.5, 0, 34);
    z.front = r => { for (let i = first; i < first + 3; i++) r.drawGun(L.guns[i]); };
    z.bot = c => {
      const { b, inp, ai, t } = c;
      if (b.gun != null) {
        const n = b.gun - first, q = n < 2 ? tt => L.guns[b.gun + 1].pos(tt) : null;
        if ((ai.aim = (ai.aim || 0) + c.dt) > 0.03) { ai.aim = 0; if (gunHits(L.guns[b.gun], t, q, x0 + W + 170, y0)) inp.jumpP = 1; }
        ai.stuck = Math.min(ai.stuck, 6);
        return true;
      }
      inp.right = 1; if (c.grounded && c.x > -70 && c.x < 0 && ai.jt <= 0) { inp.jumpP = 1; ai.jt = 0.5; }
      return true;
    };
    return [W, 0];
  });

  // ===== 13: BOULDER RUN =====
  section('Boulder Run', 'Outrun it, or hide in a trench', z => {
    const W = 2100;
    B(140, -340, W - 160, -205, { kind: 'rock', grip: false });
    const cut = [[420, 540, 0], [660, 745, 1], [900, 1020, 0], [1180, 1265, 1], [1400, 1520, 0], [1690, 1780, 1]];
    let x = 0;
    for (const [a, b, deadly] of cut) { // trenches to hide in, and pits with spikes in
      B(x, 0, a, 700, { kind: 'stone' }); x = b;
      if (deadly) spikes(a, b, 170); else B(a, 112, b, 700, { kind: 'stone' });
    }
    B(x, 0, W - 130, 700, { kind: 'stone' }); spikes(W - 130, W, 420);
    roller([[60, -900], [60, -72, 'fall'], [W - 128, -72, 430], [W - 66, 330, 'fall']], 4.6, 0, { r: 72, kind: 'boulder', dmg: 45, kb: 900, name: 'a Giant Boulder' });
    return [W, 0];
  });

  // ===== 14: BLINK BLOCKS =====
  section('Blink Blocks', 'They come and go in turn', z => {
    const ys = [-10, -30, -70, -30, -80, -130, -80, -120, -110];
    ys.forEach((y, i) => { const x = 55 + i * 165; if (i === 4) B(x, y, x + 110, y + 24, METAL); else blink(x, y, x + 110, i % 2 ? 1.6 : 0); });
    saw(55 + 4 * 165 + 55, -230, 70, 0, 2.4, 0, 24);
    lava(0, 1540, 330);
    return [1540, -110];
  });

  // ===== 15: KONG TOWER =====
  section('Kong Tower', 'Climb. Mind the barrels', z => {
    const W = 960, x0 = X, y0 = Y, throwAt = 2.7;
    B(0, 0, W, 700, { kind: 'stone' });
    B(880, -90, W, 0, METAL);
    slope(140, -235, 800, -180); slope(170, -405, W, -450);
    B(20, -320, 95, -300, METAL);
    B(800, -650, 930, -630, METAL);
    roller([[785, -690], [785, -457, 'fall'], [165, -422, 235], [148, -251, 'fall'], [806, -197, 235], [832, -17, 'fall'], [-40, -17, 235]], throwAt, 0, { r: 17, kind: 'barrel', dmg: 16, kb: 520, name: 'a Barrel' });
    fauna(0, W, (t, out) => out.push({ x: x0 + 868, y: y0 - 690, r: 34, dmg: 10, kb: 600, name: 'Kong', kind: 'kong', idx: 0, u: cyc(t, throwAt) }));
    z.bot = c => follow(c, [[905, -127], [770, -220], [165, -272], [58, -357], [195, -443], [920, -487], [1010, -487]]);
    return [W, -450];
  });

  // ===== 16: PINBALL =====
  section('Pinball', 'You are the ball', z => {
    const W = 900, H = 700;
    B(W, -460, W + 40, 500, Object.assign({ fric: 0.2 }, METAL, { grip: false }));
    B(0, H, W, H + 700, { kind: 'stone' });
    B(240, H - 8, 320, H + 12, SPIKE); B(570, H - 8, 650, H + 12, SPIKE);
    for (const [x, y] of [[170, 110], [450, 90], [720, 130], [310, 250], [590, 250], [160, 400], [450, 400], [740, 380], [300, 540], [610, 540]]) L.add(ball(36, { x: X + x, y: Y + y, kind: 'bumper', bump: 700, fric: 0 }));
    // flippers on both walls
    const flip = (px, py, dir, off) => posed(box(72, 9, { fric: 0.4, grip: false }), t => {
      const u = cyc(t + off, 1.7), k = u < 0.1 ? u / 0.1 : u < 0.4 ? 1 : u < 0.7 ? 1 - (u - 0.4) / 0.3 : 0, a = dir * (0.45 - 1.0 * k);
      return { x: px + dir * Math.cos(a * dir) * 72, y: py + Math.sin(a * dir) * 72, a };
    });
    flip(4, 600, 1, 0); flip(W - 4, 440, -1, 0.8);
    z.bot = c => { if ((c.ai.pin = (c.ai.pin || 0) + c.dt) < 22) c.ai.stuck = Math.min(c.ai.stuck, 5); return false; };
    return [W, H];
  });

  // ===== 17: RUNAWAY TRAIN =====
  section('Runaway Train', 'Hop on.  S: duck under the beams', z => {
    const W = 2700, loop = W + 300;
    for (const d of [0, 255, 510, 1500, 1755, 2010]) posed(box(115, 30, { kind: 'train', fric: 0.9 }), t => ({ x: -150 + cyc(t * 380 - d, loop), y: 36 }));
    B(-320, 0, 0, 400, { kind: 'rock' }); // hides the trains inside the tunnel
    for (const x of [520, 1330, 2130]) B(x, -260, x + 40, -62, { kind: 'branch', fric: 0.2, grip: false });
    mace(930, -460, 400, 0.9, 2.2); mace(1730, -460, 400, 0.9, 2.2, 2);
    saw(2420, -120, 0, 75, 2.6);
    spikes(0, W, 300);
    z.draw = r => { r.seg(X0, z.Y + 70, X0 + W, z.Y + 70, '#333', 4); for (let x = 60; x < W; x += 240) r.seg(X0 + x, z.Y + 70, X0 + x, z.Y + 300, '#222', 8); };
    const X0 = X;
    z.bot = c => {
      const { b, inp, x } = c, on = c.grounded && b.groundSolid && b.groundSolid.kind === 'train';
      if (on) {
        const dx = b.pts[PELV].x - b.groundSolid.x;
        if (dx < -10) inp.right = 1; else if (dx > 25) inp.left = 1;
        if (L.solids.some(s => s.kind === 'branch' && s.x > c.wx - 40 && s.x < c.wx + 170)) inp.down = 1;
        if (x > W - 130) { inp.right = 1; inp.down = 0; if (c.ai.jt <= 0) { inp.jumpP = 1; c.ai.jt = 0.5; } }
        return true;
      }
      if (x < 0 && x > -130) { // wait at the edge for one to come out
        c.ai.stuck = Math.min(c.ai.stuck, 4);
        const s = L.kin.find(s => s.kind === 'train' && s.x - X0 > -60 && s.x - X0 < 60);
        if (s || x < -30) inp.right = 1;
        return true;
      }
      return false;
    };
    return [W, 0];
  });

  // ===== 18: SANDWORMS =====
  section('Sandworms', 'Watch the sand. Keep off the bumps', z => {
    const W = 1750, x0 = X, y0 = Y, period = 3.3;
    B(0, 0, W, 900, { kind: 'sand' });
    for (const x of [470, 900, 1330]) B(x, -46, x + 24, 0, { kind: 'cactus', dmg: 10, kb: 300, grip: false, name: 'a Cactus', fric: 0.4 });
    // each worm has its own stretch of sand and comes up somewhere new every time
    const worm = (i, t) => {
      const s = t + i * 1.31, k = Math.floor(s / period), u = s - k * period;
      const ramp = (a, b) => ease(clamp((u - a) / (b - a), 0, 1));
      const h = ramp(0.9, 1.15) - ramp(2.75, 3.1), st = ramp(1.5, 1.72) - ramp(2.4, 2.75), dir = hash(k, i + 20) < 0.65 ? -1 : 1, x = x0 + 150 + i * 255 + hash(k, i) * 190;
      return { i, u, x, h, hx: x + dir * 135 * st + Math.sin(t * 5 + i) * 14 * h, hy: y0 - 215 * h * (1 - st) - 34 * st };
    };
    fauna(0, W, (t, out) => {
      for (let i = 0; i < 6; i++) {
        const w = worm(i, t); if (w.h <= 0.05) continue;
        for (let k = 7; k >= 0; k--) { // a curve from the sand up over to the head
          const q = 1 - k / 7, p = 1 - q, head = k === 0, cy = y0 - 300 * w.h;
          out.push({ x: p * p * w.x + 2 * p * q * w.x + q * q * w.hx, y: p * p * y0 + 2 * p * q * cy + q * q * w.hy, r: head ? 26 : 23 - k, dmg: 12, kb: 480, name: 'a Sandworm', kind: 'worm', idx: head ? i : undefined, head });
        }
      }
    });
    z.draw = (r, t) => {
      for (let i = 0; i < 6; i++) { // the sand bulges where one is about to come up
        const w = worm(i, t); if (w.u > 3.1) continue;
        const q = w.u < 0.9 ? 4 + w.u * 16 : 14, j = w.u < 0.9 ? Math.sin(t * 60) * 2 : 0;
        r.poly([[w.x - 44, y0 + 1], [w.x - 18 + j, y0 - q], [w.x + 18 + j, y0 - q], [w.x + 44, y0 + 1]], w.u < 0.9 && Math.sin(t * 24) > 0 ? C.danger : C.solid);
      }
    };
    z.bot = c => { // stay off a bulge
      for (let i = 0; i < 6; i++) { const w = worm(i, c.t), d = w.x - c.wx; if (d > 20 && d < 85 && w.u > 0.5 && w.u < 1.4) { if (d < 60) c.inp.left = 1; return true; } }
      return false;
    };
    return [W, 0];
  });

  // ===== 19: POPCORN =====
  section('Popcorn', 'The floor punches back. Ride one over the wall', z => {
    const W = 1240, period = 2.2, fires = (k, i) => i > 10 || hash(k, i + 40) < 0.6;
    for (let i = 0; i < 13; i++) {
      const off = i * 0.57, x = 48 + i * 92, high = i > 10;
      const s = posed(box(45, 150, { kind: 'piston', fric: 0.8, grip: false }), t => {
        const k = Math.floor((t + off) / period), u = t + off - k * period;
        if (!fires(k, i)) return { x, y: 150 };
        const j = u < 0.5 ? Math.sin(u * 90) * 1.5 : 0, up = u < 0.5 ? 0 : u < 0.62 ? (u - 0.5) / 0.12 : u < 0.85 ? 1 : u < 1.4 ? 1 - (u - 0.85) / 0.55 : 0;
        return { x, y: 150 + j - (high ? 175 : 130) * up };
      });
      s.hot = t => { const k = Math.floor((t + off) / period), u = t + off - k * period; return fires(k, i) && u < 0.6; };
    }
    B(290, -380, 830, -330, { kind: 'rock' }); hangSpikes(300, 820, -330);
    B(W - 12, -240, W, 0, ICE);
    B(0, 302, W, 800);
    z.bot = c => { c.inp.right = 1; return c.x > 0; };
    return [W, -260];
  });

  // ===== 20: PORTAL PANIC =====
  section('Portal Panic', 'Only the white one is the way out', z => {
    const W = 940, x0 = X, y0 = Y, swap = 5;
    B(0, 0, W, 700, { kind: 'stone' }); B(0, -840, W, -800, Object.assign({}, METAL, { grip: false }));
    B(900, -800, W, 0, ICE);
    for (const [x1, x2, y] of [[120, 240, -95], [330, 450, -190], [540, 660, -285], [735, 850, -130]]) B(x1, y, x2, y + 22, METAL);
    for (const x of [270, 620]) B(x, -8, x + 70, 12, SPIKE);
    saw(680, -210, 0, 120, 1.9, 0, 24);
    const spots = [[180, -155], [390, -250], [600, -345], [793, -190]], good = t => Math.floor(hash(Math.floor(t / swap), 9) * 4);
    spots.forEach(([x, y], i) => L.warps.push({
      x: x0 + x, y: y0 + y, r: 36,
      to: t => good(t) === i ? { x: x0 + W + 60, y: y0 - 80, good: true } : { x: x0 + 100 + hash(Math.floor(t * 3), i) * 720, y: y0 - 720 }
    }));
    z.draw = (r, t) => spots.forEach(([x, y], i) => r.drawWarp(x0 + x, y0 + y, 36, good(t) === i, cyc(t, swap) > swap - 1));
    z.bot = c => {
      const routes = [[[180, -155]], [[180, -130], [390, -250]], [[180, -130], [390, -225], [600, -345]], [[180, -130], [390, -225], [600, -320], [793, -190]]];
      return follow(c, routes[good(c.t)], 'p' + Math.floor(c.t / swap));
    };
    return [W, 0];
  });

  // ===== 21: HORNET HIVE =====
  section('Hornet Hive', 'Swing from rope to rope', z => {
    const W = 1180, x0 = X, y0 = Y;
    B(50, -530, 1100, -490, METAL);
    for (let i = 0; i < 5; i++) L.ropes.push(new Rope(X + 130 + 220 * i, Y - 490, 22, 20));
    tile(540, 0, 620); spikes(0, W, 260);
    const swarm = [[240, -230], [680, -260], [1000, -200]];
    fauna(0, W, (t, out) => swarm.forEach(([sx, sy], n) => {
      for (let j = 0; j < 7; j++) {
        const a = t * (1.5 + n * 0.2) + j * 0.35 + n;
        out.push({ x: x0 + sx + Math.sin(a) * 130 + Math.sin(t * 9 + j * 2) * 12, y: y0 + sy + Math.sin(a * 2) * 70 + Math.cos(t * 8 + j) * 12, r: 8, dmg: 5, kb: 220, name: 'Hornets', kind: 'hornet' });
      }
    }));
    z.draw = r => { for (const x of [240, 680]) for (let k = 0; k < 4; k++) r.circle(x0 + x, y0 - 478 + k * 15, [16, 24, 24, 15][k], k % 2 ? '#3a3a3a' : C.solid); };
    z.bot = c => ropeBot(c, W);
    return [W, 0];
  });

  // ===== 22: EARTHQUAKE =====
  section('Earthquake', 'Nothing here stays put', z => {
    const W = 1520;
    for (let i = 0; i < 19; i++) if (i % 6 < 4) posed(box(39, 190, { kind: 'mover', fric: 0.8, grip: true }), t => ({ x: 40 + i * 80, y: 195 + 88 * Math.sin(t * 2.3 - i * 0.7) }));
    lava(0, W, 330);
    for (let i = 0; i < 5; i++) L.rockLanes.push({ x1: X + 80 + i * 290, x2: X + 330 + i * 290, y0: Y - 950, period: 1.6 + i * 0.13, off: i * 0.5 });
    z.shake = 2;
    return [W, 0];
  });

  // ===== 23: GRAVITY FLIP =====
  section('Gravity Flip', 'Wait for it', z => {
    const W = 1850, x0 = X, y0 = Y, period = 5.4;
    B(0, -470, W, -400, { kind: 'stone', grip: false, fric: 0.1 });
    for (const [a, b] of [[0, 260], [640, 920], [1290, 1520]]) B(a, 0, b, 700, { kind: 'stone' });
    for (const [a, b] of [[260, 640], [920, 1290], [1520, W]]) lava(a, b, 240);
    hangSpikes(770, 860, -400); hangSpikes(1440, 1510, -400);
    const up = t => cyc(t, period) > 3.2;
    L.gravs.push({ x1: x0 + 10, x2: x0 + W - 5, y1: y0 - 480, y2: y0 + 500, at: t => up(t) ? -0.8 : 1 });
    z.draw = (r, t) => {
      const u = cyc(t, period), f = up(t), warn = u > 2.5 && !f;
      for (let i = 0; i < 34; i++) {
        const x = x0 + 30 + i * 54, y = y0 - 380 + cyc((f ? -260 : 60) * t + i * 137, 370), d = f ? -1 : 1, col = warn ? (Math.sin(t * 30) > 0 ? C.danger : '#333') : f ? '#777' : '#2a2a2a';
        r.seg(x - 6, y - 6 * d, x, y, col, 2); r.seg(x + 6, y - 6 * d, x, y, col, 2);
      }
    };
    z.bot = c => {
      const u = cyc(c.t, period), { inp, x } = c, edge = [260, 920, 1520].find(e => x > e - 160 && x < e + 5);
      c.ai.stuck = Math.min(c.ai.stuck, 7);
      if (edge == null || u > 3.15 && u < 3.8) { // float across to the next island, but not past it
        const stop = !c.grounded && [[640, 730], [1290, 1375]].find(q => x > q[0] - 60 && x < q[1] + 90);
        if (!stop || x < stop[1] - 50) inp.right = 1; else if (x > stop[1] - 20) inp.left = 1;
        return x > 0;
      }
      if (x < edge - 75) inp.right = 1; else if (x > edge - 45) inp.left = 1;
      return true;
    };
    return [W, 0];
  });

  // ===== 24: SAWMILL =====
  section('Sawmill', 'The belts go the wrong way', z => {
    const W = 1560;
    for (let i = 0; i < 3; i++) {
      const a = i * 540, b = a + 420;
      B(a, 0, b, 40, { kind: 'belt', belt: -150 }); B(a, 40, b, 700, METAL);
      if (i < 2) spikes(b, b + 120, 190);
      roller([[b - 20, -8], [a + 10, -8, 175]], 1.75 + i * 0.2, i * 0.6, { r: 25, kind: 'sawd', dmg: 28, kb: 520, name: 'a Saw Blade' });
    }
    crusher(230, -240, -34, 2.4, 0); crusher(740, -240, -34, 2.4, 0.8); crusher(1240, -240, -34, 2.2, 0); crusher(1390, -240, -34, 2.2, 1.1);
    B(1500, 0, W, 700, METAL);
    return [W, 0];
  });

  // ===== 25: CLOCKWORK =====
  section('Clockwork', 'Ride the wheels up', z => {
    const W = 1430, spin = 1.7; // how fast the wheels go round
    for (let i = 0; i < 6; i++) { orbit(285, -50, 190, 44, spin, i / 6 * TAU); orbit(765, -140, 190, 44, -spin, i / 6 * TAU); }
    cross(1205, -210, 195, t => 1.1 * t);
    spikes(0, W, 330);
    const x0 = X, y0 = Y;
    z.draw = (r, t) => {
      for (const [cx, cy, w] of [[285, -50, spin], [765, -140, -spin]]) {
        r.ring(x0 + cx, y0 + cy, 190, '#2c2c2c', 6); r.circle(x0 + cx, y0 + cy, 26, '#2c2c2c');
        for (let i = 0; i < 3; i++) { const a = w * t + i * TAU / 6, dx = Math.cos(a) * 190, dy = Math.sin(a) * 190; r.seg(x0 + cx - dx, y0 + cy - dy, x0 + cx + dx, y0 + cy + dy, '#2c2c2c', 5); }
      }
    };
    return [W, -250];
  });

  // ===== 26: HURRICANE =====
  section('Hurricane', 'Hide behind a wall when it blows', z => {
    const W = 1760, x0 = X, y0 = Y, period = 4.6, gust = t => { const u = cyc(t, period); return u < 2.3 ? 0 : u < 2.8 ? (u - 2.3) / 0.5 : u < 4.2 ? 1 : 1 - (u - 4.2) / 0.4; };
    const pits = [[320, 440], [700, 830], [1080, 1210], [1440, 1570]]; let x = 0;
    for (const [a, b] of pits) { B(x, 0, a, 700, { kind: 'stone' }); lava(a, b, 260); x = b; }
    B(x, 0, W, 700, { kind: 'stone' });
    const walls = [560, 950, 1330], calm = walls.map(w => ({ x1: X + w - 75, x2: X + w + 2, y1: Y - 95 }));
    for (const w of walls) B(w, -72, w + 26, 0, METAL);
    L.winds.push({ x1: X - 60, x2: X + W, y1: Y - 900, y2: Y + 300, fade: 1, fx: -2500, fy: 0, at: gust, calm });
    gen(0, W, (t, add) => { // rubbish in the wind
      for (let j = 0; j < 5; j++) {
        const s = t + j * 0.55, k = Math.floor(s / period), tau = s - k * period - 2.5; if (tau < 0) continue;
        const px = W + 60 - 640 * tau; if (px < -300) continue;
        add(new Solid({ type: 'circle', r: 14, x: x0 + px, y: y0 - 24 - hash(k, j) * 190 + Math.sin(tau * 6 + j) * 14, vx: -640, kind: 'crate', dmg: 12, kb: 450, grip: false, name: 'a Flying Crate', fric: 0.3, spin: tau * 7 }));
      }
    });
    z.draw = (r, t) => {
      const g = gust(t), u = cyc(t, period); if (u < 1.7) return;
      const col = g > 0 ? `rgba(150,150,150,${0.15 + g * 0.3})` : C.dim;
      for (let i = 0; i < 46; i++) { const px = x0 + W - cyc(t * 1100 * (0.8 + (i % 5) * 0.1) + i * 211, W + 100), py = y0 - 20 - (i * 89) % 420; r.seg(px, py, px + 40 + g * 60, py, col, 1.5); }
    };
    z.bot = c => {
      const u = cyc(c.t, period), hide = calm.find(q => c.wx > q.x1 - 140 && c.wx < q.x2);
      if (u > 2.0 && u < 4.3 && hide) { if (c.wx < q0(hide) - 6) c.inp.right = 1; return true; }
      return false;
    };
    const q0 = q => q.x2 - 22;
    return [W, 0];
  });

  // ===== 27: LASER DISCO =====
  section('Laser Disco', 'Follow a beam across the dance floor', z => {
    const W = 1400, x0 = X, y0 = Y, bx = X + 700, by = Y - 330;
    B(0, 0, W, 700, { kind: 'stone' });
    for (let i = 0; i < 3; i++) L.lasers.push({ x1: 0, y1: 0, x2: 0, y2: 0, period: 5, off: 0, always: true, beam: true, move: t => { const a = -1.15 * t + i * TAU / 3; return [bx, by, bx + Math.cos(a) * 390, by + Math.sin(a) * 390]; } });
    for (const [x, off] of [[190, 0], [330, 1.1], [1080, 0.5], [1230, 1.6]]) L.lasers.push({ x1: X + x, y1: Y - 420, x2: X + x, y2: Y, period: 2.2, off, sweep: t => x0 + x + 55 * Math.sin(t * 1.3 + x) });
    z.draw = (r, t) => {
      for (let i = 0; i < W / 70; i++) if (hash(Math.floor(t * 3), i) > 0.6) { r.ctx.fillStyle = '#5c5c5c'; r.ctx.fillRect(x0 + i * 70, y0, 68, 10); }
      r.seg(bx, by - 420, bx, by, C.dim, 2);
    };
    z.front = (r, t) => {
      r.circle(bx, by, 34, '#999');
      for (let i = -2; i <= 2; i++) { r.seg(bx - 34 * Math.cos(i * 0.5), by + 34 * Math.sin(i * 0.5), bx + 34 * Math.cos(i * 0.5), by + 34 * Math.sin(i * 0.5), '#333', 1.5); const k = Math.sin(cyc(t * 0.7 + i * 0.4, 2) / 2 * Math.PI - Math.PI / 2) * 34; r.ctx.strokeStyle = '#333'; r.ctx.beginPath(); r.ctx.ellipse(bx, by, Math.abs(k), 34, 0, 0, TAU); r.ctx.stroke(); }
    };
    return [W, 0];
  });

  // ===== 28: THE FLOOR IS LAVA =====
  section('The Floor Is Lava', 'Go when it drops. Do not stop', z => {
    const W = 560, cycle = 14;
    B(0, 0, 190, 160, { kind: 'stone' });
    B(0, -1080, 24, -150, ICE); B(W - 12, -880, W, 160, ICE);
    const rungs = [[235, 345, -70], [400, 510, -150], [235, 345, -232], [70, 180, -316], [225, 335, -400], [390, 500, -484], [225, 335, -566], [70, 180, -650], [225, 335, -734], [400, 520, -815]];
    rungs.forEach(([x1, x2, y], i) => { // you can jump up through these
      if (i === 2 || i === 6) slide(x1, y, x2, y + 20, t => [45 * Math.sin(t * 1.6 + i), 0], { oneWay: true });
      else if (i === 4 || i === 8) tile(x1, y, x2).oneWay = true;
      else B(x1, y, x2, y + 20, { kind: 'metal', oneWay: true });
    });
    const level = t => { const u = cyc(t, cycle); return u < 3.4 ? 130 : u < 11.2 ? 130 - 1090 * (u - 3.4) / 7.8 : u < 12.2 ? -960 : -960 + 1090 * ease((u - 12.2) / 1.8); };
    const s = posed(new Solid(Object.assign({ type: 'box', hw: 262, hh: 620 }, LAVA)), t => ({ x: 286, y: level(t) + 620 }));
    s.tide = true;
    z.bot = c => {
      const u = cyc(c.t, cycle);
      if (c.x < 0 && c.y > -120 && (u > 1 && u < 13.8)) { c.ai.stuck = Math.min(c.ai.stuck, 3); if (c.x < -60) c.inp.right = 1; return true; }
      return follow(c, rungs.map(([x1, x2, y]) => [(x1 + x2) / 2, y - 37]).concat([[620, -937]]));
    };
    return [W, -900];
  });

  // ===== 29: WRECKING YARD =====
  section('Wrecking Yard', 'Keep moving', z => {
    const W = 2000;
    for (let i = 0; i < 6; i++) tile(15 + i * 105, 0, 112 + i * 105);
    for (let i = 0; i < 5; i++) { tile(790 + i * 105, 0, 887 + i * 105); tile(1465 + i * 105, 0, 1562 + i * 105); }
    B(655, 0, 770, 600, { kind: 'rock' }); B(1330, 0, 1445, 600, { kind: 'rock' });
    for (const [x, ph] of [[340, 0], [1050, 2], [1730, 4]]) {
      const s = ball(62, { kind: 'wreck', dmg: 30, kb: 1000, name: 'a Wrecking Ball' }), len = 470;
      s.pivot = { x: X + x, y: Y - 545 }; s.len = len;
      posed(s, t => { const th = 0.95 * Math.sin(TAU * t / 3.1 + ph); return { x: x + Math.sin(th) * len, y: -545 + Math.cos(th) * len }; });
    }
    spikes(0, W, 300);
    return [W, 0];
  });

  // ===== 30: MOON JUMP =====
  section('Moon Jump', 'Low gravity. Long jumps', z => {
    const W = 3000, x0 = X, y0 = Y;
    L.gravs.push({ x1: X - 60, x2: X + W + 20, y1: Y - 1200, y2: Y + 1400, at: () => 0.34 });
    const rock = (x, y, r, ax, ay, w) => posed(ball(r, { kind: 'asteroid', grip: true, fric: 0.9 }), t => ({ x: x + ax * Math.sin(t * w), y: y + ay * Math.cos(t * w), a: t * 0.25 * (x % 2 ? 1 : -1) }));
    rock(380, 20, 62, 0, 0, 1); rock(831, -60, 56, 0, 70, 0.9); rock(1280, 60, 66, 80, 0, 0.8); rock(1731, -40, 54, 60, 60, 0.9); rock(2180, 90, 64, 0, 110, 0.7); rock(2621, 160, 58, 70, 0, 1);
    B(0, 900, W, 960, { kind: 'void', kill: true, grip: false, name: 'Outer Space' });
    gen(0, W, (t, add) => { // comets
      for (let j = 0; j < 4; j++) {
        const s = t + j * 1.4, k = Math.floor(s / 5.6), tau = s - k * 5.6;
        add(new Solid({ type: 'circle', r: 15, x: x0 + W + 200 - tau * 600, y: y0 - 330 + hash(k, j + 70) * 420 + tau * 18, vx: -600, vy: 18, kind: 'comet', dmg: 14, kb: 520, grip: false, name: 'a Comet', fric: 0.3 }));
      }
    });
    z.draw = r => { for (let i = 0; i < 90; i++) { const px = x0 + hash(i, 1) * W, py = y0 - 800 + hash(i, 2) * 1500; r.ctx.fillStyle = i % 4 ? '#444' : '#888'; r.ctx.fillRect(px, py, 2, 2); } };
    z.hop = true; // bots leap for the next rock
    return [W, 300];
  });

  // ===== 31: NO MAN'S LAND =====
  section('No Man\'s Land', 'Trenches are your friends', z => {
    const W = 1800, x0 = X, y0 = Y; let x = 0;
    for (const a of [280, 660, 1040, 1420]) { B(x, 0, a, 700, { kind: 'stone' }); B(a, 64, a + 110, 700, { kind: 'stone' }); B(a - 34, -26, a, 0, { kind: 'sand' }); x = a + 110; }
    B(x, 0, W, 700, { kind: 'stone' });
    B(1730, -165, W, 0, METAL);
    const fire = (y, period, off, speed) => L.cannons.push({ x: X + 1728, y: Y + y, dir: -1, period, off, speed, life: 1700 / speed, race: true });
    fire(-28, 2.1, 0, 470); fire(-84, 2.7, 0.9, 520); fire(-150, 1.9, 0.4, 430);
    for (let i = 0; i < 6; i++) L.rockLanes.push({ x1: X + 60 + i * 270, x2: X + 320 + i * 270, y0: Y - 1000, period: 1.5 + i * 0.17, off: i * 0.43 });
    fauna(0, W, (t, out) => { for (const px of [520, 900, 1290]) out.push({ x: x0 + px, y: y0 - 9, r: 10, dmg: 22, kb: 800, name: 'a Land Mine', kind: 'mine' }); });
    return [W, 0];
  });

  // ===== 32: THE GAUNTLET =====
  section('The Gauntlet', 'Everything at once', z => {
    const W = 1300;
    B(0, 0, 560, 700, { kind: 'stone' });
    windmill(170, -118, 108, 1.7, 8); windmill(420, -118, 108, -1.7, 8);
    lava(560, 1060, 280);
    mover(680, 0, 52, 0, 70, 2.8); mover(850, -20, 52, 60, 0, 3.0); mover(985, -10, 40, 0, 60, 2.4, 2);
    axe(765, -430, 400, 0.9, 2.3); mace(920, -430, 390, 0.9, 2.1, 1.5);
    B(1060, 0, 1300, 700, { kind: 'stone' });
    return [W, 0];
  });

  // ===== THE LAST LEAP: the final exam, with the dark coming up behind you =====
  section('The Last Leap', 'Do not stop. The dark is right behind you', z => {
    const W = 3300, x0 = X, y0 = Y;
    lava(0, W, 340);
    // blinking stones under swinging maces
    [[60, 0], [235, -35], [410, -75], [585, -40]].forEach(([x, y], i) => blink(x, y, x + 88, i % 2 ? 1.6 : 0));
    mace(330, -480, 360, 1, 1.9); mace(505, -480, 340, 1, 1.9, 1.6);
    // a beam with crushers above and saws along it
    B(760, -60, 1480, -36, METAL);
    crusher(890, -300, -94, 1.8, 0); crusher(1060, -300, -94, 1.8, 0.6); crusher(1230, -300, -94, 1.8, 1.2);
    roller([[1470, -68], [770, -68, 300]], 1.7, 0, { r: 22, kind: 'sawd', dmg: 28, kb: 520, name: 'a Saw Blade' });
    // a fast wheel, then two tiny lifts past an axe
    for (let i = 0; i < 4; i++) orbit(1730, -110, 150, 34, 1.6, i / 4 * TAU);
    mover(2030, -150, 38, 0, 80, 1.9); mover(2190, -190, 38, 55, 0, 1.7); axe(2110, -650, 430, 0.95, 2.0);
    // and the leap
    B(2300, -230, 2480, -206, METAL); B(2400, -242, 2480, -230, { kind: 'pad', launch: 1420, grip: false, fric: 0.6 });
    B(2590, -520, 2680, -498, METAL); blink(2780, -560, 2870, 0); tile(2970, -540, 3050);
    mace(3150, -900, 330, 1.1, 2.1);
    const DARK = 140;
    z.each = (p, dt, g) => {
      const x = p.pts[PELV].x;
      if (x < x0 + 10 || x > x0 + W || p.finished) { p.darkX = null; return; }
      p.darkX = (p.darkX == null ? x0 - 480 : p.darkX) + DARK * dt;
      if (x < p.darkX) { p.darkX = null; p.knockOut(g, 'the Dark'); }
    };
    z.front = (r, t) => {
      const me = r.g.me; if (!me || me.darkX == null || me.ko > 0 || me.finished) return;
      const x = me.darkX, pts = [[x - 1400, r.vy1]];
      for (let y = r.vy1, i = 0; y < r.vy2 + 40; y += 40, i++) pts.push([x + (i % 2 ? 14 : -22) + Math.sin(t * 7 + i * 1.7) * 14, y]);
      pts.push([x - 1400, r.vy2]); r.poly(pts.map(([a, b], i) => [a + (i && i < pts.length - 1 ? 5 : 0), b]), C.danger); r.poly(pts, '#0a0a0a');
      for (let i = 0; i < 5; i++) { const ex = x - 50 - hash(i, 3) * 60, ey = me.pts[PELV].y - 170 + i * 80 + Math.sin(t * 2 + i) * 14; if (Math.sin(t * 1.7 + i * 2) > -0.8) for (const d of [-9, 9]) r.circle(ex + d, ey, 4, '#fff'); }
    };
    return [W, -300];
  });
  // ===== the finish =====
  B(0, 0, 900, 900, { kind: 'rock' });
  B(900, -600, 960, 900, METAL);
  L.finish = { x1: X + 520, x2: X + 700, y1: Y - 420, y2: Y, flagX: X + 610 };
  L.endX = X + 610;
}

// would firing this cannon now land in q(time) (the next cannon), or past x = farX if there is none?
function gunHits(gun, t, q, farX, floorY) {
  const p = gun.pos(t), a = gun.ang(t); let x = p.x + Math.cos(a) * 50, y = p.y + Math.sin(a) * 50, vx = Math.cos(a) * gun.speed, vy = Math.sin(a) * gun.speed;
  for (let n = 1; n < 160; n++) {
    vx = vx * 0.999 + 285 * DT; vy = vy * 0.999 + 1660 * DT; x += /* flailing arms carry you a bit further than a cannonball */ vx * DT; y += vy * DT;
    if (q) { const k = q(t + n * DT); if (Math.hypot(k.x - x, k.y - y) < 42) return true; }
    else if (x > farX && x < farX + 220 && y > floorY - 60 && y < floorY - 20) return true;
  }
  return false;
}

// ---------- things that only happen to racers: bumpers, portals, cannons you climb into ----------
Player.prototype.raceBits = function (dt, g) {
  const L = g.level, pts = this.pts, P = pts[PELV], t = g.time;
  this.bumpCd = (this.bumpCd || 0) - dt; this.warpCd = (this.warpCd || 0) - dt; this.gunCd = (this.gunCd || 0) - dt;
  if (this.bumpCd <= 0) for (const p of pts) {
    const s = p.cn; if (!s || !s.bump) continue;
    for (const q of pts) { const vn = (q.x - q.px) * p.cnx + (q.y - q.py) * p.cny, d = s.bump * dt - vn; q.px -= p.cnx * d; q.py -= p.cny * d; }
    this.bumpCd = 0.1; s.hitT = t; this.sinceGround = 1; this.jumpCd = Math.max(this.jumpCd, 0.2);
    g.fx('hit', p.x, p.y); g.sound('boing', p.x, p.y, 0.7);
    break;
  }
  if (this.warpCd <= 0 && !this.snatched) for (const w of L.warps) {
    if (Math.hypot(P.x - w.x, P.y - w.y) > w.r) continue;
    const q = w.to(t), dx = q.x - P.x, dy = q.y - P.y;
    this.releaseAll(g); g.fx('zap', P.x, P.y);
    for (const p of pts) { p.x += dx; p.y += dy; p.px = p.x; p.py = p.y; }
    this.warpCd = 0.8; g.fx('zap', q.x, q.y); g.sound('blip', q.x, q.y);
    if (g.isMe(this)) { g.renderer.camInit = false; if (!q.good) g.toast('Wrong portal'); }
    break;
  }
  for (const z of L.zones) if (z.each && P.x > z.x1 && P.x < z.x2 + 60) z.each(this, dt, g);
  // human cannons
  if (this.gun == null && !this.snatched) {
    const i = L.guns.findIndex((c, n) => { if (n === this.gunLast && this.gunCd > 0) return false; const q = c.pos(t); return Math.hypot(P.x - q.x, P.y - q.y) < 62; });
    if (i >= 0) { this.gun = i; this.gunT = 0; this.releaseAll(g); g.sound('grab', P.x, P.y); if (g.isMe(this)) g.toast('SPACE: fire'); }
  }
  if (this.gun != null) {
    const c = L.guns[this.gun], q = c.pos(t), a = c.ang(t), cx = Math.cos(a), cy = Math.sin(a), out = this.gunT > 0.15 && this.input.jumpP || this.gunT > 8;
    this.gunT += dt; this.invuln = Math.max(this.invuln, 0.05); this.sinceGround = 1; this.diveT = 0;
    pts.forEach((p, i) => {
      const tx = q.x + REST[i][0] * 0.4, ty = q.y + (REST[i][1] + 10) * 0.4;
      p.x += (tx - p.x) * 0.5; p.y += (ty - p.y) * 0.5;
      if (out) { p.x = q.x + REST[i][0] + cx * 50; p.y = q.y + REST[i][1] + cy * 50; }
      p.px = p.x - (out ? cx * c.speed * dt : 0); p.py = p.y - (out ? cy * c.speed * dt : 0);
    });
    if (out) { this.gunLast = this.gun; this.gun = null; this.gunCd = 0.6; c.firedT = t; g.fx('slam', q.x + cx * 60, q.y + cy * 60); g.sound('shotbig', q.x, q.y); if (g.isMe(this)) g.shake = Math.max(g.shake, 8); }
  }
};

// ---------- drawing ----------
Renderer.prototype.drawZones = function (when) {
  for (const z of this.g.level.zones) if (z[when] && z.x2 > this.vx1 && z.x1 < this.vx2) z[when](this, this.g.time);
};
Renderer.prototype.drawGun = function (o) {
  const c = this.ctx, t = this.g.time, q = o.pos(t), kick = clamp(1 - (t - (o.firedT || -9)) / 0.25, 0, 1);
  c.save(); c.translate(q.x, q.y); c.rotate(o.ang(t)); c.translate(-kick * 14, 0);
  c.fillStyle = '#5a5a5a'; c.strokeStyle = C.line; c.lineWidth = 2;
  c.beginPath(); c.arc(-14, 0, 32, Math.PI / 2, -Math.PI / 2); c.lineTo(46, -28); c.lineTo(46, 28); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = C.move; c.fillRect(40, -32, 14, 64); c.fillRect(0, -31, 8, 62);
  c.setLineDash([5, 9]); this.seg(60, 0, 190, 0, '#666', 1.5); c.setLineDash([]);
  c.restore();
};
Renderer.prototype.drawWarp = function (x, y, r, good, soon) {
  const c = this.ctx, t = this.t;
  this.circle(x, y, r, good && !(soon && Math.sin(t * 24) > 0) ? '#dcdcdc' : '#1c1c1c');
  c.setLineDash([16, 9]); c.lineDashOffset = -t * 50; this.ring(x, y, r, good ? '#fff' : C.line, 3);
  c.lineDashOffset = t * 40; this.ring(x, y, r * 0.6, good ? '#777' : '#555', 2); c.setLineDash([]); c.lineDashOffset = 0;
};
// hazards from the new sections; returns false for anything it does not know
Renderer.prototype.drawRaceHazard = function (h) {
  const c = this.ctx, t = this.t, x = h.x, y = h.y;
  if (h.kind === 'hornet') {
    const w = Math.sin(t * 60 + x) * 4;
    this.poly([[x - 2, y - 3], [x - 10, y - 12 - w], [x + 1, y - 5]], '#ddd'); this.poly([[x + 2, y - 3], [x + 10, y - 12 + w], [x, y - 5]], '#ddd');
    c.fillStyle = C.animal; c.beginPath(); c.ellipse(x, y, 10, 6, 0, 0, TAU); c.fill();
    for (const d of [-3, 2]) this.seg(x + d, y - 5, x + d, y + 5, '#000', 2);
  } else if (h.kind === 'fish') {
    const d = h.up ? -1 : 1;
    this.poly([[x, y + 14 * d], [x - 8, y], [x, y - 10 * d], [x - 7, y - 20 * d], [x + 7, y - 20 * d], [x, y - 10 * d], [x + 8, y]], C.animal); this.circle(x + 3, y + 5 * d, 1.6, '#000');
  } else if (h.kind === 'worm') {
    this.circle(x, y, h.r + 2, '#000'); this.circle(x, y, h.r, C.animal); this.ring(x, y, h.r * 0.8, '#777', 2);
    if (h.head) { this.circle(x, y - 6, 14, '#000'); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + t; this.poly([[x + Math.cos(a - 0.2) * 15, y - 6 + Math.sin(a - 0.2) * 15], [x + Math.cos(a + 0.2) * 15, y - 6 + Math.sin(a + 0.2) * 15], [x + Math.cos(a) * 6, y - 6 + Math.sin(a) * 6]], '#ddd'); } }
  } else if (h.kind === 'kong') {
    const k = h.u < 0.25 ? h.u / 0.25 : h.u > 2.2 ? (h.u - 2.7) / 0.5 + 0 : 0, up = h.u > 2.1 ? -1 : h.u < 0.3 ? 0.6 : 0.2; // arm goes up, then throws
    this.seg(x - 12, y + 20, x - 18, y + 40, C.animal, 15); this.seg(x + 12, y + 20, x + 18, y + 40, C.animal, 15);
    this.seg(x + 26, y - 14, x + 38, y + 24, C.animal, 14);
    this.seg(x - 26, y - 14, x - 52, y - 14 + up * 36, C.animal, 14);
    this.poly([[x - 34, y - 24], [x + 34, y - 24], [x + 26, y + 28], [x - 26, y + 28]], C.animal);
    this.circle(x, y - 34, 18, C.animal); this.circle(x - 2, y - 29, 11, '#777');
    for (const d of [-7, 5]) this.circle(x + d, y - 38, 2.2, '#fff');
    if (h.u > 2.1) { this.circle(x - 56, y - 58, 16, '#777'); }
  } else return false;
  return true;
};
// rolling, sliding and flying things; returns false for anything it does not know
Renderer.prototype.drawRaceDyn = function (d) {
  const c = this.ctx, x = d.x, y = d.y, r = d.r;
  if (d.kind === 'penguin') { // on its belly
    c.save(); c.translate(x, y + 4); c.rotate(Math.atan2(d.vy, d.vx));
    c.fillStyle = C.lurk; c.beginPath(); c.ellipse(0, 0, 24, 13, 0, 0, TAU); c.fill();
    c.fillStyle = '#ddd'; c.beginPath(); c.ellipse(2, 5, 19, 7, 0, 0, TAU); c.fill();
    c.fillStyle = C.animal; c.beginPath(); c.arc(21, -5, 9, 0, TAU); c.fill();
    this.poly([[28, -7], [38, -4], [28, -1]], '#777'); this.circle(23, -8, 1.8, '#000');
    this.poly([[-4, -8], [-18, -20], [-12, -6]], C.lurk); this.poly([[-22, -3], [-32, -6], [-32, 5]], '#777');
    c.restore();
  } else if (d.kind === 'barrel') {
    this.circle(x, y, r, C.danger); this.ring(x, y, r - 4, '#000', 2);
    const a = d.spin || 0; for (const k of [0, Math.PI / 2]) this.seg(x - Math.cos(a + k) * (r - 4), y - Math.sin(a + k) * (r - 4), x + Math.cos(a + k) * (r - 4), y + Math.sin(a + k) * (r - 4), '#000', 2);
  } else if (d.kind === 'crate') {
    c.save(); c.translate(x, y); c.rotate(d.spin || 0); c.fillStyle = C.danger; c.fillRect(-r, -r, r * 2, r * 2); c.strokeStyle = '#000'; c.lineWidth = 2; c.strokeRect(-r + 4, -r + 4, r * 2 - 8, r * 2 - 8); c.restore();
  } else if (d.kind === 'comet') {
    this.poly([[x, y - r], [x + 90, y - 4], [x + 60, y], [x + 100, y + 6], [x, y + r]], '#4a2222'); this.circle(x, y, r, C.danger);
  } else if (d.kind === 'sawd') this.drawCircleSolid({ kind: 'saw', x, y, r, a: d.spin * 2 });
  else return false;
  return true;
};
// round solids from the new sections
Renderer.prototype.drawRaceCircle = function (s) {
  const x = s.x, y = s.y, r = s.r, a = s.a || 0;
  if (s.kind === 'log') {
    this.circle(x, y, r, C.move); this.ring(x, y, r * 0.66, '#5a5a5a', 2); this.ring(x, y, r * 0.33, '#5a5a5a', 2);
    for (let i = 0; i < 4; i++) { const q = a + i * TAU / 4; this.seg(x + Math.cos(q) * r * 0.75, y + Math.sin(q) * r * 0.75, x + Math.cos(q) * r, y + Math.sin(q) * r, '#222', 4); }
  } else if (s.kind === 'bumper') {
    const hot = this.g.time - (s.hitT || -9) < 0.15;
    this.circle(x, y, r + (hot ? 5 : 0), hot ? '#fff' : '#ddd'); this.circle(x, y, r * 0.72, '#000'); this.circle(x, y, r * 0.4, hot ? '#fff' : C.move);
  } else if (s.kind === 'asteroid') {
    const p = []; for (let i = 0; i < 11; i++) { const q = a + i / 11 * TAU, k = r * (i % 2 ? 1.02 : 0.95); p.push([x + Math.cos(q) * k, y + Math.sin(q) * k]); }
    this.poly(p, C.move); for (const [q, k, m] of [[0.5, 0.5, 0.2], [2.6, 0.55, 0.15], [4.4, 0.35, 0.24]]) this.circle(x + Math.cos(a + q) * r * k, y + Math.sin(a + q) * r * k, r * m, '#6a6a6a');
  } else if (s.kind === 'wreck') { this.circle(x, y, r, C.danger); this.circle(x - r * 0.3, y - r * 0.3, r * 0.22, '#d06a6a'); this.circle(x, y - r + 4, 9, '#333'); }
  else return false;
  return true;
};

// ---------- bots ----------
// low spikes just ahead on the floor
const spikesAhead = (L, x, y, dir) => [30, 48, 66].some(d => { const s = L.solidAt(x + dir * d, y + 30, 4); return s && s.kind === 'spike'; });
// head for each [x, y] in turn (the pelvis, relative to the section)
function follow(c, way, key = '') {
  const { ai, inp, b } = c;
  if (ai.wayKey !== key || c.x < -40) { ai.wayKey = key; ai.way = 0; }
  if (c.x < -20) return false;
  const i = Math.min(ai.way || 0, way.length - 1), [wx, wy] = way[i], dx = wx - c.x, dy = wy - c.y;
  if (Math.abs(dx) < 26 && Math.abs(dy) < 45 && (c.grounded || i === way.length - 1)) { ai.way = i + 1; ai.stuck = 0; }
  else if (c.grounded) for (let j = way.length - 1; j > i; j--) if (Math.abs(way[j][0] - c.x) < 45 && Math.abs(way[j][1] - c.y) < 45) { ai.way = j + 1; ai.stuck = 0; break; }
  // fell down: go back to the last stop that is still below us
  if (c.grounded && i > 0 && dy < -150) ai.way = i - 1;
  if (dx > 10) inp.right = 1; else if (dx < -10) inp.left = 1;
  const dir = Math.sign(dx), ground = [40, 60, 80].some(k => c.L.solidAt(c.wx + dir * 30, c.wy + k)), wall = c.L.solidAt(c.wx + dir * 28, c.wy + 14);
  if (c.grounded && ai.jt <= 0 && (spikesAhead(c.L, c.wx, c.wy, dir) || (dy < -45 && Math.abs(dx) < 150) || (!ground && dy < 120) || wall)) { inp.jumpP = 1; ai.jt = 0.55; }
  if (!c.grounded && b.hookT < 0.1 && ai.jt <= 0) { inp.jumpP = 1; ai.jt = 0.4; }
  for (const d of c.L.dyn) if (d.dmg && Math.abs(d.x - c.wx) < 85 && Math.abs(d.y - c.wy - 20) < 45 && (d.vx < 0) === (d.x > c.wx) && c.grounded && ai.jt <= 0) { inp.jumpP = 1; ai.jt = 0.5; }
  return true;
}
// swing along a row of ropes
function ropeBot(c, W) {
  const { b, ai, inp } = c, on = b.hands.find(h => h && h.type === 'rope');
  if (c.x < -50 || c.x > W) return false;
  inp.right = 1; inp.ax = 0.5; inp.ay = -0.86;
  if (on) {
    const vx = (b.pts[PELV].x - b.pts[PELV].px) / DT;
    if (c.wx > on.rope.ax + 65 && vx > 130) ai.release = 0.35; else inp.grabL = inp.grabR = 1;
    if (vx < -30) { inp.right = 0; inp.left = 1; }
  } else {
    ai.release = (ai.release || 0) - c.dt;
    if (ai.release <= 0) inp.grabL = inp.grabR = 1;
    if (c.grounded && c.x > -40 && ai.jt <= 0) { inp.jumpP = 1; ai.jt = 0.6; }
  }
  return true;
}
// the new sections: their own tricks first, then run, jump the gaps, and wait where there is nothing to land on
function raceBot(b, g, dt, ai, inp, grounded, climbing) {
  const L = g.level, P = b.pts[PELV], x = P.x, y = P.y, z = L.zones.find(z => x >= z.x1 && x < z.x2), t = g.time;
  if (z && z.bot && z.bot({ b, g, L, ai, inp, dt, t, grounded, climbing, wx: x, wy: y, x: x - z.X, y: y - z.Y })) return;
  inp.right = 1; inp.left = 0;
  const safe = s => s && !s.kill && !s.dmg, under = [25, 45, 65, 85, 120].some(k => safe(L.solidAt(x + 45, y + k)));
  const wall = L.solidAt(x + 28, y - 4) || L.solidAt(x + 28, y + 18);
  if (grounded && ai.jt <= 0) {
    if (spikesAhead(L, x, y, 1)) { inp.jumpP = 1; ai.jt = 0.45; }
    else if (wall && !(wall.dmg && !wall.kill && wall.pose)) { inp.jumpP = 1; ai.jt = 0.45; }
    else if (!under) {
      // is there something to land on?
      const far = z && z.hop ? 460 : 215; let land = false;
      for (let d = 70; d < far && !land; d += 24) for (let k = -90; k <= 170; k += 20) if (safe(L.solidAt(x + d, y + k, 4))) { land = true; break; }
      ai.hold = land ? 0 : (ai.hold || 0) + dt;
      if (land || ai.hold > 4) { inp.jumpP = 1; ai.jt = 0.5; ai.hold = 0; } else { inp.right = 0; inp.left = [25, 45, 65].some(k => safe(L.solidAt(x + 12, y + k))) ? 0 : 1; }
    }
  }
  if (wall && !grounded && wall.grip) { inp.grabL = inp.grabR = 1; inp.ax = 0.5; inp.ay = -0.85; }
  if ((climbing || b.hookT < 0.1) && !grounded && ai.jt <= 0) { inp.jumpP = 1; ai.jt = 0.4; }
  for (const d of L.dyn) {
    if (!d.dmg) continue;
    const dx = d.x - x, closing = (d.vx || 0) < 60 ? dx > -20 && dx < 125 : dx < 20 && dx > -115;
    if (!closing || Math.abs(d.y - y) > 85) continue;
    if (d.y < y - 34) { inp.down = 1; inp.right = 0; } else if (grounded && ai.jt <= 0) { inp.jumpP = 1; ai.jt = 0.4; }
  }
}
