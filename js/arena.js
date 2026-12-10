'use strict';
// ---------- fight mode arenas: one screen each, about 1400 x 800, centred on (0, 0) ----------
const ARENA_W = 1440, ARENA_H = 860, ARENA_KILL = 620;

// 0 at the start, up to 1 and back to 0 every period
const wave = (T, period) => 0.5 - 0.5 * Math.cos(TAU * T / period);

// small kit of parts for building an arena
// Anything that moves is either a pure function of the shared clock, or (planks and sinkers) springs back
// to the same resting place, so every player's computer agrees without extra messages.
function arenaKit(L) {
  const B = (x1, y1, x2, y2, o = {}) => L.add(new Solid(Object.assign({ type: 'box', x: (x1 + x2) / 2, y: (y1 + y2) / 2, hw: (x2 - x1) / 2, hh: (y2 - y1) / 2 }, o)));
  const posed = (s, f) => { s.pose = f; L.add(s); const q = f(L.t0); s.x = q.x; s.y = q.y; s.a = q.a || 0; return s; };
  // a block that moves: f(seconds since the round began) returns [dx, dy, angle]
  const slide = (x1, y1, x2, y2, f, o = {}) => {
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
    return posed(new Solid(Object.assign({ type: 'box', hw: (x2 - x1) / 2, hh: (y2 - y1) / 2, kind: 'mover', fric: 0.7 }, o)),
      t => { const [dx, dy, a] = f(Math.max(0, t - L.t0)); return { x: cx + dx, y: cy + dy, a: a || 0 }; });
  };
  const LAVA = { kind: 'lava', kill: true, grip: false, name: 'Lava', fric: 0.9 };
  return {
    L, B, slide,
    // the same thing on both sides
    B2: (x1, y1, x2, y2, o) => { B(x1, y1, x2, y2, o); B(-x2, y1, -x1, y2, o); },
    slide2: (x1, y1, x2, y2, f, o) => { slide(x1, y1, x2, y2, f, o); slide(-x2, y1, -x1, y2, T => { const [dx, dy, a] = f(T); return [-dx, dy, -(a || 0)]; }, o); },
    tile: (x1, y, x2) => B(x1, y, x2, y + 24, { kind: 'crumble', crumble: true }),
    spikes: (x1, y, x2) => B(x1, y, x2, y + 20, { kind: 'spike', kill: true, grip: false, name: 'Spikes', fric: 0.8 }),
    // lava whose surface rises by `tide` and falls again
    lava: (y, tide = 0, period = 10) => slide(-760, y, 760, y + 600, T => [0, -tide * wave(T, period)], LAVA),
    pad: (x, y, launch) => B(x - 32, y - 12, x + 32, y, { kind: 'pad', launch, grip: false, fric: 0.6 }),
    // breakable: shoot, hit or blow it up
    block: (x1, y1, x2, y2, hp = 60) => B(x1, y1, x2, y2, { kind: 'block', hp, hp0: hp }),
    barrel: (x, y) => B(x - 14, y - 38, x + 14, y, { kind: 'barrel', hp: 12, hp0: 12 }),
    // tips under whoever stands on it
    plank: (x, y, hw, max = 0.3, o = {}) => { const s = B(x - hw, y, x + hw, y + 18, Object.assign({ kind: 'plank', fric: 0.8 }, o)); s.react = 'tilt'; s.max = max; L.react.push(s); },
    // sinks under whoever stands on it
    sinker: (x, y, hw, depth) => { const s = B(x - hw, y, x + hw, y + 24, { kind: 'plank', fric: 0.8 }); s.react = 'sink'; s.y0 = s.y; s.depth = depth; L.react.push(s); },
    // hangs from a chain until the chain is shot, or until `dropAt` seconds into the round
    weight: (x, y, hw, dropAt) => {
      const s = new Solid({ type: 'box', hw, hh: 28, x, y, kind: 'weight', dmg: 70, kb: 300, grip: false, name: 'a Weight', fric: 0.6, crushing: true, hp: 15, hp0: 15 });
      s.pivot = { x, y: -480 }; s.len = y + 480;
      posed(s, t => {
        if (s.fell == null && t >= L.t0 + dropAt) s.fell = L.t0 + dropAt;
        if (s.fell == null) return { x, y };
        if (s.land == null) s.land = weightLanding(L, s);
        const k = Math.max(0, t - s.fell);
        return { x, y: Math.min(y + 1100 * k * k, s.land) };
      });
    },
    swing: (px, py, len, amp, period, hw) => {
      const s = new Solid({ type: 'box', hw, hh: 9, kind: 'mover', fric: 0.8 });
      s.pivot = { x: px, y: py }; s.len = len;
      posed(s, t => { const th = amp * Math.sin(TAU * (t - L.t0) / period); return { x: px + Math.sin(th) * len, y: py + Math.cos(th) * len, a: -th * 0.5 }; });
    },
    orbit: (cx, cy, rx, ry, hw, w, phase = 0) => posed(new Solid({ type: 'box', hw, hh: 9, kind: 'mover', fric: 0.8 }),
      t => { const a = w * (t - L.t0) + phase; return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry }; }),
    mover: (cx, cy, hw, ax, ay, period, phase = 0) => posed(new Solid({ type: 'box', hw, hh: 10, kind: 'mover', fric: 0.7 }),
      t => { const k = Math.sin(TAU * t / period + phase); return { x: cx + ax * k, y: cy + ay * k }; }),
    axe: (px, py, len, amp, period, phase) => {
      const s = new Solid({ type: 'box', hw: 46, hh: 15, kind: 'axe', dmg: 30, kb: 900, grip: false, name: 'an Axe', fric: 0.3 });
      s.pivot = { x: px, y: py }; s.len = len;
      posed(s, t => { const th = amp * Math.sin(TAU * t / period + phase); return { x: px + Math.sin(th) * len, y: py + Math.cos(th) * len, a: -th }; });
    },
    saw: (cx, cy, ax, ay, w, r = 32) => posed(new Solid({ type: 'circle', r, kind: 'saw', dmg: 35, kb: 600, grip: false, name: 'a Saw Blade', fric: 0.6 }),
      t => ({ x: cx + ax * Math.sin(t * w), y: cy + ay * Math.sin(t * w), a: t * 10 })),
    // a spinning cross; f(seconds) is its angle
    wheel: (cx, cy, arm, f) => { for (let k = 0; k < 2; k++) slide(cx - arm, cy - 11, cx + arm, cy + 11, T => [0, 0, f(T) + k * Math.PI / 2], { fric: 0.8 }); },
    laser: (x, y1, y2, period, off, sweep) => L.lasers.push({ x1: x, y1, x2: x, y2, period, off, sweep: sweep && (t => x + sweep(t)) }),
    portal: (ax, ay, bx, by, r = 34, oneWay = false) => L.portals.push({ a: { x: ax, y: ay }, b: { x: bx, y: by }, r, oneWay }),
    // water; o.tide(seconds) moves its surface, o.cold drains health, o.col is its colour
    water: (x1, y1, x2, y2, o = {}) => { const w = Object.assign({ x1, y1, x2, y2 }, o); L.waters.push(w); return w; },
    // an animal that lives here, in `zone` (some water) or on land, showing up `at` seconds into the round
    wild: (kind, x, y, zone = null, at = 0) => L.wild.push({ kind, x, y, zone, at, out: false }),
    vine: (x, len) => L.ropes.push(new Rope(x, -440, Math.round(len / 26), 26)),
    // a ramp whose top runs from one point to another
    slope: (x1, y1, x2, y2) => {
      const a = Math.atan2(y2 - y1, x2 - x1), hh = 14;
      L.add(new Solid({ type: 'box', x: (x1 + x2) / 2 - Math.sin(a) * hh, y: (y1 + y2) / 2 + Math.cos(a) * hh, hw: Math.hypot(x2 - x1, y2 - y1) / 2, hh, a }));
    },
    // a sheet of ice that can be shot to pieces
    floe: (x1, y, x2, hp = 40) => B(x1, y, x2, y + 22, { kind: 'floe', hp, hp0: hp, grip: false, fric: 0.05, slick: true }),
    // hangs from `top`, falls every `period` seconds and grows back
    icicle: (x, top, period, off) => {
      const s = new Solid({ type: 'box', x, y: top + 42, hw: 12, hh: 42, kind: 'icicle', dmg: 30, kb: 240, grip: false, crushing: true, name: 'an Icicle', fric: 0.6 }), y0 = s.y;
      s.cycle = t => t < L.t0 + off ? 1 : (t - L.t0 - off + 1) % period;
      posed(s, t => {
        const u = s.cycle(t), k = u - (period - 1.6);
        if (k <= 0) return { x: x + (k > -0.8 ? Math.sin(u * 70) * 1.5 : 0), y: y0 };
        if (s.land == null) { const y = s.y; s.y = y0; s.land = weightLanding(L, s); s.y = y; }
        return { x, y: Math.min(y0 + 1000 * k * k, s.land) };
      });
      L.icicles.push(s);
    }
  };
}
// where a falling weight comes to rest
function weightLanding(L, w) {
  for (let y = w.y + w.hh + 4; y < 700; y += 4) for (const s of L.solids) {
    if (s === w || s.pose || s.hp > 0 || s.crumble || !s.active) continue;
    if ([-w.hw + 4, 0, w.hw - 4].some(d => s.contains(w.x + d, y))) return y - w.hh;
  }
  return 1400;
}

// spawns are ground positions; players are dealt out to them in a different order every round
const ARENAS = [
  { name: 'Crates', spawns: [[-390, 170], [390, 170], [-235, 60], [235, 60], [-210, 170], [210, 170], [0, 50]], build({ B, B2, block, barrel, plank }) {
    B(-450, 170, 450, 900); B2(170, 60, 300, 80); plank(0, -50, 100);
    block(-30, 50, 30, 110); block(-90, 110, -30, 170); block(-30, 110, 30, 170); block(30, 110, 90, 170);
    barrel(-320, 170); barrel(320, 170); barrel(-190, 60);
  } },
  { name: 'Bridge', spawns: [[-560, 110], [560, 110], [-350, 110], [350, 110], [-230, 110], [230, 110], [-390, 0], [390, 0]], build({ B2, tile, swing, barrel }) {
    B2(170, 110, 640, 900); B2(330, 0, 450, 20);
    for (let i = 0; i < 4; i++) tile(-170 + 85 * i, 110, -90 + 85 * i);
    swing(0, -420, 370, 0.6, 3.6, 62); barrel(-450, 110); barrel(450, 110);
  } },
  { name: 'Lava', spawns: [[-535, 110], [535, 110], [-30, 80], [30, 80], [-570, 110], [570, 110]], build({ B, B2, lava, mover }) {
    B2(470, 110, 600, 900); B2(250, 190, 360, 900); B(-70, 80, 70, 900);
    mover(-180, 40, 45, 0, 70, 3.2); mover(180, 40, 45, 0, 70, 3.2, Math.PI);
    lava(345, 170, 11);
  } },
  { name: 'Lifts', spawns: [[-580, 60], [580, 60], [-70, 160], [70, 160], [-510, 60], [510, 60]], build({ B, B2, mover, orbit }) {
    B2(460, 60, 640, 900); B(-120, 160, 120, 900);
    for (const p of [0, Math.PI]) { orbit(-290, 50, 75, 130, 55, 1, p); orbit(290, 50, 75, 130, 55, -1, p); }
    mover(0, -60, 65, 180, 0, 5);
  } },
  { name: 'Split', spawns: [[-340, 90], [340, 90], [-30, 0], [30, 0], [-450, 200], [450, 200]], build({ B, B2, slide2, saw }) {
    slide2(0, 200, 500, 900, T => [100 * wave(T, 8), 0], { kind: 'rock' });
    B2(250, 90, 430, 110); B(-100, 0, 100, 20); saw(0, 200, 400, 0, 1.1); saw(0, 320, 0, 50, 2.5, 40);
  } },
  { name: 'Tilt', spawns: [[-380, 170], [380, 170], [-200, 170], [200, 170], [-270, 20], [270, 20], [0, 170]], build({ B, B2, plank }) {
    B(-26, 190, 26, 900); B2(210, 20, 330, 40); B(-60, -80, 60, -60);
    plank(0, 170, 480, 0.2, { kind: 'ice', grip: false, fric: 0.09 });
  } },
  { name: 'Lasers', spawns: [[-500, 170], [500, 170], [-50, 170], [50, 170], [0, 60], [-420, 60], [420, 60]], build({ B, B2, laser, block }) {
    B(-560, 170, 560, 900); B(-95, 60, 95, 80); B2(350, 60, 490, 80);
    laser(-250, -410, 170, 3.2, 0, t => 130 * Math.sin(t * 0.7)); laser(250, -410, 170, 3.2, 1.6, t => 130 * Math.sin(t * 0.7));
    block(-180, 110, -130, 170); block(130, 110, 180, 170);
  } },
  { name: 'Axes', spawns: [[-420, 190], [420, 190], [-20, 80], [20, 80], [-370, 190], [370, 190]], build({ B, B2, axe, block }) {
    B2(270, 190, 480, 900); B(-70, 80, 70, 100);
    for (let i = 0; i < 9; i++) block(-270 + 60 * i, 190, -210 + 60 * i, 226, 75);
    axe(-210, -230, 390, 0.9, 2.6, 0); axe(210, -230, 390, 0.9, 2.6, Math.PI);
  } },
  { name: 'Pads', spawns: [[-400, 150], [400, 150], [-110, 200], [110, 200], [-240, -30], [240, -30]], build({ B, B2, pad, sinker }) {
    B2(340, 150, 600, 190); sinker(0, 200, 160, 260); B2(180, -30, 300, -10); B(-50, -150, 50, -130);
    pad(-540, 150, 1200); pad(540, 150, 1200);
  } },
  { name: 'Shaft', spawns: [[-230, 200], [230, 200], [-430, 40], [430, 40], [-235, 60], [235, 60]], build({ B, slide2, spikes, weight }) {
    const squeeze = T => [-110 * wave(T, 10), 0];
    B(-350, 200, 350, 900); spikes(-70, 194, 70); B(-70, -50, 70, -30);
    slide2(290, -280, 340, 196, squeeze); slide2(190, 60, 290, 80, squeeze); slide2(340, 40, 520, 80, squeeze);
    weight(0, -330, 50, 13);
  } },
  { name: 'Tiles', spawns: [[-540, 120], [540, 120], [0, 150], [-500, 120], [500, 120], [-25, 150], [25, 150]], build({ B, B2, tile, barrel, swing }) {
    B2(475, 120, 600, 900); B(-55, 150, 55, 900);
    for (let i = 0; i < 4; i++) { tile(65 + 100 * i, 150, 160 + 100 * i); tile(-160 - 100 * i, 150, -65 - 100 * i); }
    for (let i = -2; i <= 2; i++) tile(i * 105 - 48, 30, i * 105 + 48);
    swing(0, -440, 340, 0.8, 4, 55); barrel(-580, 120); barrel(580, 120);
  } },
  { name: 'Wheel', spawns: [[-580, 60], [580, 60], [-440, 60], [440, 60], [-150, 380], [150, 380]], build({ B, B2, wheel }) {
    B2(370, 60, 640, 900); B(-200, 380, 200, 900); wheel(0, 50, 305, T => 0.4 * T + 0.9 * Math.sin(T * 0.5));
  } },
  { name: 'Cannons', spawns: [[-420, 180], [420, 180], [-230, 60], [230, 60], [0, 180], [-320, 180], [320, 180]], build({ L, B, B2, block, mover }) {
    B(-480, 180, 480, 900); B2(160, 60, 300, 80); mover(0, -60, 60, 120, 0, 4.5);
    block(-110, 120, -60, 180); block(60, 120, 110, 180); block(-110, 60, -60, 120); block(60, 60, 110, 120);
    for (const [x, y, dir, off] of [[-690, 130, 1, 0], [690, 15, -1, 1.2], [690, 130, -1, 2.4], [-690, -110, 1, 3.6]]) L.cannons.push({ x, y, dir, period: 4.8, off, speed: 430, life: 3.3 });
  } },
  { name: 'Stampede', spawns: [[-350, 85], [350, 85], [0, 85], [-180, -30], [180, -30], [-40, 85], [40, 85]], build({ L, B, B2, swing, weight }) {
    B(-640, 200, 640, 900); B2(280, 85, 420, 105); B(-80, 85, 80, 105); B2(120, -30, 240, -10);
    L.stampede = { x1: -630, x2: 630, y: 200, period: 5.6, warn: 1 };
    swing(0, -440, 300, 0.7, 3.6, 50); weight(-520, -300, 45, 12); weight(520, -300, 45, 16);
  } },
  { name: 'Spiders', spawns: [[-460, 190], [460, 190], [-130, 80], [130, 80], [-380, 190], [380, 190]], build({ L, B, block }) {
    B(-520, 190, 520, 900);
    L.decos.push({ poly: [[-420, -345], [420, -345], [420, -325], [-420, -325]] }); // not solid, or weapons would land on it
    for (const s of [-1, 1]) { block(s * 135 - 45, 80, s * 135 + 45, 104); block(s * 390 - 50, 80, s * 390 + 50, 104); }
    for (const [x, off] of [[-265, 0], [0, 1.5], [265, 3]]) L.spiders.push({ x, y0: -290, y1: 120, period: 4.5, off });
  } },
  { name: 'Moon', spawns: [[-620, 120], [620, 120], [-40, -10], [40, -10], [-90, 240], [90, 240], [0, 240]], build({ L, B, B2, orbit }) {
    L.grav = 0.4;
    B2(560, 120, 690, 900); B(-120, 240, 120, 900); B(-75, -10, 75, 10);
    for (let i = 0; i < 6; i++) orbit(0, 20, 400, 250, 52, 0.3, i / 6 * TAU);
  } },
  { name: 'Portals', spawns: [[-400, 220], [400, 220], [-240, 220], [240, 220], [-490, 20], [490, 20], [-60, -40], [60, -40]], build({ B, B2, portal }) {
    B2(160, 220, 520, 900); B(-150, -40, 150, -18); B2(430, 20, 560, 40);
    portal(-480, 165, 110, -95); portal(480, 165, -110, -95); portal(0, 540, 0, -390, 130, true); // falling down the middle drops you back in from the sky
  } },
  { name: 'Press', spawns: [[-420, 200], [420, 200], [-240, -60], [240, -60], [-40, 70], [40, 70], [0, 200]], build({ B, B2, slide2 }) {
    B(-620, 200, 620, 900); B(-80, 70, 80, 90); B2(180, -60, 300, -40);
    slide2(590, 0, 650, 198, T => [-430 * wave(Math.max(0, T - 3), 10), 0], { kind: 'press', kill: true, grip: false, name: 'the Press' });
  } },
  { name: 'Demolition', spawns: [[-400, 140], [400, 140], [-220, 140], [220, 140], [-40, 140], [40, 140], [-260, 20], [260, 20]], build({ B2, block, barrel }) {
    for (let i = 0; i < 10; i++) for (let j = 0; j < 2; j++) block(-450 + 90 * i, 140 + 50 * j, -360 + 90 * i, 190 + 50 * j, 45);
    B2(200, 20, 320, 40);
    for (const x of [-310, -130, 130, 310]) barrel(x, 140);
  } },
  { name: 'Weights', spawns: [[-400, 180], [400, 180], [-240, 180], [240, 180], [-80, 180], [80, 180], [0, 60]], build({ B, B2, block, weight }) {
    B(-470, 180, 470, 900); block(-60, 60, 60, 84); B2(190, 70, 290, 90);
    [[-360, 7], [125, 11], [-125, 15], [360, 19], [0, 23]].forEach(([x, at]) => weight(x, -300, 46, at));
  } },
  // ----- water -----
  { name: 'Shark Bay', nature: true, spawns: [[-560, 170], [560, 170], [-30, 165], [30, 165], [-500, 170], [500, 170], [-265, 20], [265, 20]], build({ B, B2, water, wild, sinker, swing }) {
    B(-800, 415, 800, 900); B2(470, 170, 640, 415); B(-75, 165, 75, 415); B2(205, 20, 325, 40);
    sinker(-270, 212, 72, 75); sinker(270, 212, 72, 75); swing(0, -420, 350, 0.6, 3.8, 58);
    const w = water(-800, 235, 800, 415); wild('shark', -280, 330, w); wild('shark', 280, 330, w);
  } },
  { name: 'Swamp', nature: true, spawns: [[-640, 130], [640, 130], [-30, 185], [30, 185], [-600, 130], [600, 130], [-250, 60], [250, 60]], build({ B, B2, water, wild, mover, vine }) {
    B(-800, 415, 800, 900); B2(560, 130, 720, 415); B(-65, 185, 65, 415); B2(190, 60, 310, 80); B(-70, -70, 70, -50);
    mover(-235, 238, 72, 150, 0, 9); mover(235, 238, 72, 150, 0, 9, Math.PI); vine(-420, 440); vine(420, 440);
    const w = water(-800, 245, 800, 415, { col: '#141a12' }); for (const x of [-430, 0, 430]) wild('gator', x, 330, w);
  } },
  { name: 'Rapids', nature: true, spawns: [[-640, 140], [630, 140], [-230, 195], [90, 195], [-240, -10], [200, -10], [-590, 140], [350, 195]], build({ L, B, tile, water, wild }) {
    B(-800, 415, 470, 900); B(-720, 140, -560, 415); B(560, 140, 720, 900);
    for (const x of [-230, 90, 350]) B(x - 32, 195, x + 32, 415);
    for (let i = 0; i < 9; i++) tile(-545 + 110 * i, 90, -450 + 110 * i);
    B(-300, -20, -180, 0); B(140, -20, 260, 0);
    const w = water(-800, 245, 470, 415, { flow: 300, fall: true }); L.winds.push({ x1: -800, x2: 470, y1: 245, y2: 415, fade: 1, fx: 300, fy: 0 });
    wild('piranha', -350, 330, w); wild('piranha', 220, 330, w);
  } },
  { name: 'High Tide', nature: true, spawns: [[-420, 300], [420, 300], [-250, 165], [250, 165], [-380, 25], [380, 25], [0, 300], [0, -40]], build({ B, B2, water, wild, barrel }) {
    B(-800, 415, 800, 900); B(-70, 300, 70, 415); B2(150, 300, 500, 324); B2(180, 165, 320, 185); B2(320, 25, 440, 45); B(-95, -40, 95, -20);
    barrel(-60, -40);
    const w = water(-800, 345, 800, 415, { tide: T => 345 - 235 * wave(Math.max(0, T - 3), 17) });
    wild('shark', -600, 380, w); wild('piranha', 600, 380, w);
  } },
  { name: 'Deep', nature: true, spawns: [[-330, -190], [330, -190], [-300, 330], [300, 330], [-280, -190], [280, -190], [-40, 130], [40, 130]], build({ L, B, B2, water, wild, block }) {
    L.deep = true;
    B(-800, 400, 800, 900); B2(220, -190, 400, -168); B2(240, 330, 360, 400);
    // diving bells full of air
    for (const [x, y] of [[0, 20], [-520, 170], [520, 170]]) { B(x - 100, y, x + 100, y + 18); B(x - 100, y + 18, x - 84, y + 88); B(x + 84, y + 18, x + 100, y + 88); L.airs.push({ x1: x - 84, y1: y + 18, x2: x + 84, y2: y + 92 }); }
    B(-60, 130, 60, 148); block(-40, 360, 40, 400);
    const w = water(-800, -160, 800, 400); wild('shark', 0, 300, w, 2); wild('piranha', -500, 320, w, 4);
  } },
  // ----- snow -----
  { name: 'Thin Ice', nature: true, snow: true, spawns: [[-640, 150], [640, 150], [-310, 50], [310, 50], [-200, 200], [200, 200], [0, -50], [0, 200]], build({ B, B2, water, wild, floe }) {
    B(-800, 415, 800, 900, { buried: true }); B2(570, 150, 720, 415); B2(250, 50, 370, 72); B(-80, -50, 80, -28);
    for (let i = -5; i <= 5; i++) floe(i * 103 - 51, 200, i * 103 + 51);
    const w = water(-800, 228, 800, 415, { cold: true, col: '#101b24' }); wild('shark', -300, 340, w, 2); wild('shark', 300, 340, w, 8);
  } },
  { name: 'Avalanche', nature: true, snow: true, spawns: [[-560, 200], [560, 200], [-480, 200], [480, 200], [-365, -30], [365, -30], [-25, 0], [25, 0]], build({ L, B, B2, slope }) {
    L.decos.push({ poly: [[-60, 4], [60, 4], [430, 204], [430, 900], [-430, 900], [-430, 204]] });
    B(-61, 0, 61, 60); slope(60, 0, 430, 200); slope(-430, 200, -60, 0);
    B(-160, 70, 160, 900, { buried: true }); B2(160, 140, 300, 900, { buried: true }); B2(300, 206, 430, 900, { buried: true }); B2(428, 200, 650, 900);
    B2(310, -30, 420, -10); B2(150, -180, 260, -160);
    // snowballs land on the peak, then roll down one side and off the edge, growing as they go
    for (const side of [-1, 1]) L.balls.push({ period: 5.2, off: side < 0 ? 2 : 4.6, at: t => {
      const top = x => x < 60 ? 0 : x < 430 ? (x - 60) * 200 / 370 : 200, u = t - 0.75, v = 120 + 300 * u;
      if (t < 0) return null;
      if (u < 0) return { x: side * 40, y: -480 + 464 * (t / 0.75) ** 2, r: 16, vx: 0, vy: 1200 * t / 0.75, spin: 0 };
      const d = 120 * u + 150 * u * u, x = 40 + d, r = Math.min(38, 16 + d * 0.05);
      if (x < 650) { const on = x > 60 && x < 430; return { x: side * x, y: top(x) - r * (on ? 1.13 : 1), r, vx: side * v, vy: on ? v * 0.54 : 0, spin: side * d / 25 }; }
      const e = u - 1.656, y = 162 + 800 * e * e;
      return y > 700 ? null : { x: side * (650 + 617 * e), y, r: 38, vx: side * 617, vy: 1600 * e, spin: side * d / 25 };
    } });
  } },
  { name: 'Icicles', nature: true, snow: true, spawns: [[-400, 190], [400, 190], [-230, 60], [230, 60], [-300, 190], [300, 190], [-30, 190], [30, 190]], build({ L, B, B2, icicle, wild, block }) {
    B(-540, 190, 540, 900, { slick: true, fric: 0.08 }); B2(170, 60, 290, 82); B(-60, -40, 60, -18); block(-30, 130, 30, 190);
    L.decos.push({ poly: [[-520, -350], [520, -350], [500, -322], [-500, -322]] });
    [-430, -345, -115, 0, 115, 345, 430].forEach((x, i) => icicle(x, -324, 7, 2 + i * 3 % 7 * 0.9));
    wild('bear', -480, 150, null, 6);
  } },
  { name: 'Blizzard', nature: true, snow: true, spawns: [[-560, 150], [560, 150], [-40, 190], [40, 190], [-480, 150], [480, 150], [-245, 50], [245, 50]], build({ L, B, B2, wild, barrel }) {
    B2(400, 150, 640, 900); B(-200, 190, 200, 900, { slick: true, fric: 0.06 }); B2(185, 50, 305, 72); B(-70, -60, 70, -38); barrel(-610, 150); barrel(610, 150);
    L.gust = T => 850 * Math.sin(T * 0.75) * Math.abs(Math.sin(T * 0.75)); L.winds.push({ x1: -3000, x2: 3000, y1: -3000, y2: 3000, fade: 1, fx: 0, fy: 0 });
    wild('wolf', -600, 100, null, 5); wild('wolf', 600, 100, null, 12);
  } }
];

// t0: when the round starts, which the moving parts count from
function buildArena(i, t0 = 0) {
  const L = new Level(), A = ARENAS[i] || ARENAS[0];
  Object.assign(L, { arena: true, name: A.name, spawns: A.spawns, killY: ARENA_KILL, startX: -700, endX: 700, t0, react: [], portals: [], grav: 1, wild: [], icicles: [], balls: [], gust: null, snow: !!A.snow, deep: false });
  A.build(arenaKit(L));
  return L;
}
