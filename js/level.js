'use strict';
// ---------- the obstacle course ----------
class Level {
  constructor() {
    this.solids = []; this.kin = []; this.crumbles = []; this.ropes = [];
    this.waters = []; this.airs = []; this.winds = []; this.lasers = [];
    this.cannons = []; this.rockLanes = []; this.dyn = []; this.checkpoints = [];
    this.signs = []; this.decos = []; this.fans = [];
    this.rafts = []; this.critters = []; this.rockPiles = []; this.spiders = []; this.swamp = null; this.stampede = null; this.cave = null; this.finish = null; this.gate = null; this.killY = 1600; this.boulder = null;
    this.gens = []; this.faunas = []; this.blinks = []; this.guns = []; this.warps = []; this.gravs = []; this.zones = []; this.focus = null; this.t = 0; // see level2.js
  }
  add(s) {
    this.solids.push(s);
    if (s.pose) this.kin.push(s);
    if (s.crumble) { s.cr = -99; this.crumbles.push(s); }
    return s;
  }
  inWater(x, y) {
    for (const w of this.waters) {
      if (x > w.x1 && x < w.x2 && y > w.y1 && y < w.y2) {
        for (const a of this.airs) if (x > a.x1 && x < a.x2 && y > a.y1 && y < a.y2) return false;
        return true;
      }
    }
    return false;
  }
  waterAt(x) {
    for (const w of this.waters) if (x > w.x1 && x < w.x2) return w;
    return null;
  }
  windAt(x, y) {
    let fx = 0, fy = 0;
    for (const w of this.winds) {
      if (x > w.x1 && x < w.x2 && y > w.y1 && y < w.y2) {
        if (w.calm && w.calm.some(c => x > c.x1 && x < c.x2 && y > c.y1)) continue;
        const k = clamp((y - w.y1) / w.fade, 0, 1) * (w.at ? w.at(this.t) : 1);
        fx += w.fx * k; fy += w.fy * k;
      }
    }
    return [fx, fy];
  }
  // how strong gravity is here (1 = normal)
  gravAt(x, y) {
    for (const z of this.gravs) if (x > z.x1 && x < z.x2 && y > z.y1 && y < z.y2) return z.at(this.t);
    return 1;
  }
  // is anyone simulated on this computer anywhere near?
  near(x1, x2, pad = 2400) { return !this.focus || this.focus.some(f => f > x1 - pad && f < x2 + pad); }
  // first solid surface below (x, y0); returns y or null
  raycastDown(x, y0, maxY = 1500) {
    for (let y = y0; y < maxY; y += 6) {
      for (const s of this.solids) {
        if (s.pose || s.kind === 'gate' || s.kind === 'raft') continue;
        if (s.contains(x, y)) return y;
      }
    }
    return null;
  }
  solidAt(x, y, pad = 0) {
    for (const s of this.solids) if (s.active && s.contains(x, y, pad)) return s;
    for (const s of this.dyn) if (s.contains(x, y, pad)) return s;
    return null;
  }
  update(t, gateOpen) {
    this.t = t;
    for (const s of this.kin) {
      if (s.hx != null && !this.near(s.hx, s.hx, 4500)) continue;
      const q = s.pose(t), q1 = s.pose(t + 0.008), q0 = s.pose(t - 0.008);
      s.x = q.x; s.y = q.y; s.a = q.a || 0;
      s.vx = (q1.x - q0.x) / 0.016; s.vy = (q1.y - q0.y) / 0.016;
      s.va = ((q1.a || 0) - (q0.a || 0)) / 0.016;
    }
    for (const l of this.lasers) if (l.sweep) l.x1 = l.x2 = l.sweep(t); else if (l.move) [l.x1, l.y1, l.x2, l.y2] = l.move(t);
    for (const s of this.blinks) {
      const b = s.blink; if (b.f) { s.active = b.f(t); continue; }
      const u = cyc(t + b.off, b.period);
      s.active = u < b.on; s.shaking = s.active && u > b.on - 0.45;
    }
    if (this.gate) this.gate.active = !gateOpen;
    for (const s of this.crumbles) {
      const u = t - s.cr;
      s.active = !(u > 0.55 && u < 4.2);
      s.shaking = u >= 0 && u <= 0.55;
    }
    // dynamic hazards (deterministic functions of the shared clock)
    const dyn = this.dyn; dyn.length = 0;
    for (const q of this.gens) if (this.near(q.x1, q.x2)) q.f(t, s => dyn.push(s));
    for (const c of this.cannons) {
      if (c.race && !this.near(c.x - 1700, c.x)) continue;
      const base = Math.floor((t - c.off) / c.period);
      for (let j = 0; j <= Math.ceil(c.life / c.period); j++) {
        const tf = (base - j) * c.period + c.off, age = t - tf;
        if (age >= 0 && age < c.life) {
          dyn.push(new Solid({ type: 'circle', r: 15, x: c.x + c.dir * c.speed * age, y: c.y, vx: c.dir * c.speed, kind: 'ball', dmg: 22, kb: 500, grip: false, name: 'a Cannonball', fric: 0.2 }));
        }
      }
    }
    for (let li = 0; li < this.rockLanes.length; li++) {
      const r = this.rockLanes[li];
      if (!this.near(r.x1, r.x2)) continue;
      const k = Math.floor((t - r.off) / r.period), age = t - (k * r.period + r.off);
      if (age < 1.25) {
        const rx = r.x1 + mulberry32(k * 13 + li * 7919)() * (r.x2 - r.x1);
        dyn.push(new Solid({ type: 'circle', r: 13, x: rx, y: r.y0 + 0.5 * 1400 * age * age, vy: 1400 * age, kind: 'rock', dmg: 18, kb: 350, grip: false, name: 'a Falling Rock', fric: 0.3, spin: age * 9 }));
      }
    }
    const st = this.stampede;
    if (st) {
      const k = Math.floor(t / st.period);
      for (let j = k - 1; j <= k; j++) {
        const h = this.herd(j), run = t - j * st.period - st.warn;
        if (run < 0) continue;
        for (let i = 0; i < h.n; i++) {
          const x = st.x2 - h.sp * run + i * 95;
          if (x < st.x1 || x > st.x2) continue;
          dyn.push(new Solid({ type: 'circle', r: 32, x, y: st.y - 32 - Math.abs(Math.sin(x * 0.03)) * 8, vx: -h.sp, kind: 'bull', dmg: 26, kb: 800, grip: false, name: 'a Stampede', fric: 0.3 }));
        }
      }
    }
    const b = this.boulder;
    if (b) {
      const base = Math.floor((t - b.off) / b.period);
      for (let j = 0; j < 3; j++) {
        const tau = t - ((base - j) * b.period + b.off);
        if (tau < 0) continue;
        const p = b.posAt(tau);
        if (p) dyn.push(new Solid({ type: 'circle', r: b.r, x: p.x, y: p.y, vx: p.vx, vy: p.vy, kind: 'boulder', dmg: 28, kb: 650, grip: false, name: 'a Boulder', fric: 0.3, spin: p.spin }));
      }
    }
  }
  // the stampede: herds of different size and speed, one per period (same on every client)
  herd(k) {
    const r = mulberry32(k * 101 + 7);
    return { n: 2 + (r() * 4 | 0), sp: 540 + r() * 200 };
  }
  // animals that are pure functions of the shared clock: bats and spiders
  fauna(t, out) {
    for (const q of this.faunas) if (this.near(q.x1, q.x2)) q.f(t, out);
    const v = this.cave, k = v ? Math.floor(t / v.batPeriod) : 0;
    if (v) for (let j = k - 1; j <= k; j++) {
      const age = t - j * v.batPeriod, r = mulberry32(j * 53 + 11), n = 3 + (r() * 3 | 0), y0 = -1030 + r() * 110;
      for (let i = 0; i < n; i++) {
        const x = v.x2 - 330 * age + i * 46;
        if (x > v.x1 && x < v.x2) out.push({ x, y: y0 + Math.sin(age * 6 + i) * 24, r: 9, dmg: 8, kb: 420, name: 'Bats', kind: 'bat' });
      }
    }
    for (const [idx, s] of this.spiders.entries()) {
      const u = (((t + s.off) % s.period) + s.period) % s.period / s.period;
      const e = u < 0.4 ? 0 : u < 0.48 ? (u - 0.4) / 0.08 : u < 0.62 ? 1 : 1 - (u - 0.62) / 0.38;
      out.push({ x: s.x, y: s.y0 + (s.y1 - s.y0) * e, r: 24, dmg: 22, kb: 500, stun: 0.4, name: 'a Spider', kind: 'spider', idx, top: s.y0 - 40 });
    }
  }
  laserState(l, t) {
    if (l.always) return 2;
    const u = (((t + l.off) % l.period) + l.period) % l.period / l.period;
    return u < 0.42 ? 0 : u < 0.58 ? 1 : 2; // 0 off, 1 warning, 2 on
  }
}

function buildLevel() {
  const L = new Level();
  const B = (x1, y1, x2, y2, o = {}) => L.add(new Solid(Object.assign({ type: 'box', x: (x1 + x2) / 2, y: (y1 + y2) / 2, hw: (x2 - x1) / 2, hh: (y2 - y1) / 2 }, o)));
  const SPIKE = { kind: 'spike', kill: true, grip: false, name: 'Spikes', fric: 0.8 };
  const ICE = { kind: 'ice', grip: false, fric: 0.01 };
  const SLIME = { kind: 'slime', grip: false, fric: 0.04 };
  const METAL = { kind: 'metal' };
  const pendulum = (px, py, len, amp, period, phase, o) => {
    const s = new Solid(Object.assign({ type: 'box', hw: 46, hh: 15, kind: 'axe', dmg: 30, kb: 900, grip: false, name: 'an Axe', fric: 0.3 }, o));
    s.pivot = { x: px, y: py }; s.len = len;
    s.pose = t => { const th = amp * Math.sin(TAU * t / period + phase); return { x: px + Math.sin(th) * len, y: py + Math.cos(th) * len, a: -th }; };
    return L.add(s);
  };
  const mace = (px, py, len, amp, period, phase) => {
    const s = new Solid({ type: 'circle', r: 24, kind: 'mace', dmg: 30, kb: 800, grip: false, name: 'a Spiked Mace', fric: 0.3 });
    s.pivot = { x: px, y: py }; s.len = len;
    s.pose = t => { const th = amp * Math.sin(TAU * t / period + phase); return { x: px + Math.sin(th) * len, y: py + Math.cos(th) * len, a: -th }; };
    return L.add(s);
  };
  const windmill = (cx, cy, arm, w, dmg) => {
    for (let k = 0; k < 2; k++) {
      const s = new Solid({ type: 'box', hw: arm, hh: 9, kind: 'sweeper', dmg, kb: 350, grip: false, name: 'a Windmill', fric: 0.4 });
      s.hub = { x: cx, y: cy };
      s.pose = t => ({ x: cx, y: cy, a: w * t + k * Math.PI / 2 });
      L.add(s);
    }
  };
  const mover = (cx, cy, hw, ax, ay, period, phase, o = {}) => {
    const s = new Solid(Object.assign({ type: 'box', hw, hh: 10, kind: 'mover', fric: 0.7 }, o));
    s.pose = t => { const k = Math.sin(TAU * t / period + phase); return { x: cx + ax * k, y: cy + ay * k, a: 0 }; };
    return L.add(s);
  };
  const crusher = (cx, yUp, yDown, period, off) => {
    const s = new Solid({ type: 'box', hw: 42, hh: 34, kind: 'crusher', dmg: 45, kb: 300, grip: false, name: 'a Crusher', fric: 0.4, crushing: true });
    s.pose = t => {
      const u = (((t + off) % period) + period) % period / period;
      let y;
      if (u < 0.45) y = yUp;
      else if (u < 0.53) { const k = (u - 0.45) / 0.08; y = yUp + (yDown - yUp) * k * k; }
      else if (u < 0.68) y = yDown;
      else y = yDown + (yUp - yDown) * (u - 0.68) / 0.32;
      return { x: cx, y, a: 0 };
    };
    return L.add(s);
  };
  const saw = (cx, cy, ax, ay, w, phase, r = 32) => {
    const s = new Solid({ type: 'circle', r, kind: 'saw', dmg: 35, kb: 500, grip: false, name: 'a Saw Blade', fric: 0.6 });
    s.pose = t => ({ x: cx + ax * Math.sin(t * w + phase), y: cy + ay * Math.sin(t * w + phase), a: t * 10 });
    return L.add(s);
  };

  // ===== A: START =====
  B(-560, -900, -500, 600, METAL);
  B(-500, 0, 640, 600, { kind: 'grass' });
  L.gate = B(600, -420, 640, 0, { kind: 'gate', grip: false, fric: 0.1 });
  B(640, 240, 780, 280, SPIKE); B(640, 280, 780, 600);
  B(780, 0, 1200, 600, { kind: 'grass' });
  L.signs.push({ x: 60, y: -300, text: 'START', big: true });
  L.signs.push({ x: 60, y: -250, text: 'First to the finish wins' });

  // ===== B: HAMMER HALL =====
  B(1300, 0, 1480, 600, { kind: 'stone' });
  B(1580, 0, 1760, 600, { kind: 'stone' });
  B(1860, 0, 2040, 600, { kind: 'stone' });
  B(2140, 0, 2560, 600, { kind: 'stone' });
  B(1200, 240, 2140, 280, SPIKE); B(1200, 280, 2140, 600);
  B(1150, -470, 2090, -430, METAL);
  pendulum(1390, -430, 390, 1.0, 2.4, 0);
  pendulum(1670, -430, 390, 1.0, 2.4, 2.1);
  pendulum(1950, -430, 390, 1.0, 2.4, 4.2);
  windmill(2290, -118, 108, 1.3, 8);
  L.signs.push({ x: 1000, y: -330, text: 'HAMMER HALL', big: true });

  // ===== C: THE WALL + ROPE PIT =====
  B(2560, -560, 3100, 600, { kind: 'rock' });
  B(2560, -205, 2572, -150, ICE);
  B(2560, -440, 2572, -385, ICE);
  L.rockLanes.push({ x1: 2496, x2: 2546, y0: -980, period: 1.9, off: 0 });
  L.rockLanes.push({ x1: 2496, x2: 2546, y0: -980, period: 2.7, off: 0.9 });
  L.signs.push({ x: 2300, y: -420, text: 'THE WALL', big: true });
  L.signs.push({ x: 2300, y: -380, text: 'Right click: hold wall.  Space: climb' });

  B(3100, -120, 3870, -80, SPIKE); B(3100, -80, 3870, 600);
  B(3180, -1090, 3760, -1050, METAL);
  for (const rx of [3240, 3470, 3700]) L.ropes.push(new Rope(rx, -1050, 22, 20));
  B(3555, -500, 3625, -480, { kind: 'crumble', crumble: true });
  B(3870, -540, 4050, 600, { kind: 'rock' });
  L.signs.push({ x: 3300, y: -820, text: 'ROPE PIT', big: true });
  L.signs.push({ x: 3300, y: -780, text: 'Grab a rope.  A/D: swing' });

  // ===== D: FACTORY =====
  B(4050, -540, 4520, -500, { kind: 'belt', belt: -170 });
  B(4050, -500, 4520, 600, METAL);
  crusher(4200, -770, -574, 2.6, 0);
  crusher(4400, -770, -574, 2.6, 1.3);
  B(4520, -260, 5700, -220, SPIKE); B(4520, -220, 5700, 600);
  mover(4620, -520, 55, 0, 80, 3.0, 0);
  mover(4840, -560, 55, 100, 0, 3.6, 0);
  mover(5085, -590, 55, 0, 90, 2.8, 1.5);
  L.lasers.push({ x1: 4735, y1: -930, x2: 4735, y2: -260, period: 2.4, off: 0 });
  L.lasers.push({ x1: 4975, y1: -930, x2: 4975, y2: -260, period: 2.4, off: 1.2 });
  for (const cx of [5280, 5390, 5500, 5610]) B(cx - 30, -560, cx + 30, -532, { kind: 'crumble', crumble: true });
  B(5700, -560, 6000, 760, { kind: 'rock' });
  L.signs.push({ x: 4200, y: -880, text: 'THE FACTORY', big: true });

  // ===== E: SHARK LAGOON =====
  L.waters.push({ x1: 6000, y1: -200, x2: 8300, y2: 700 });
  L.airs.push({ x1: 7580, y1: 290, x2: 7680, y2: 345 });
  B(5900, 700, 8400, 820, { kind: 'sand' });
  B(6380, -720, 6460, 180, SLIME);
  B(7300, -720, 7580, 400, SLIME);
  B(7580, -720, 7680, 290, SLIME);
  B(7680, -720, 7900, 400, SLIME);
  B(8300, -210, 8560, 820, { kind: 'rock' });
  L.sharkRegion = { x1: 6478, x2: 7282, y1: -175, y2: 680 };
  L.lagoon = { x1: 6470, x2: 7290, y1: -200, y2: 700 };
  L.tunnel = { x1: 7310, x2: 7890, y1: 400, y2: 700 };
  L.signs.push({ x: 6150, y: -470, text: 'SHARK LAGOON', big: true });
  L.signs.push({ x: 6150, y: -430, text: 'WASD: swim.  Shift: dash' });

  // ===== F: CANNON CLIFFS =====
  {
    const x1 = 8560, y1 = -210, x2 = 9100, y2 = -500;
    const len = Math.hypot(x2 - x1, y2 - y1), a = Math.atan2(y2 - y1, x2 - x1), th = 20;
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    L.add(new Solid({ type: 'box', x: mx - Math.sin(a) * th, y: my + Math.cos(a) * th, hw: len / 2, hh: th, a, kind: 'rock' }));
    L.decos.push({ poly: [[x1, y1], [x2, y2], [x2, 820], [x1, 820]], kind: 'rock' });
    B(8560, -180, 9100, 820, { kind: 'rock' });
    const dir = { x: (x1 - x2) / len, y: (y1 - y2) / len }, nUp = { x: Math.sin(a), y: -Math.cos(a) };
    const r = 30, v0 = 30, acc = 300, L2 = 260;
    const s = tau => v0 * tau + 0.5 * acc * tau * tau;
    const t2 = (-v0 + Math.sqrt(v0 * v0 + 2 * acc * (len + L2))) / acc;
    const v2 = v0 + acc * t2;
    L.boulder = {
      r, period: 3.6, off: 0.3,
      posAt(tau) {
        const d = s(tau), v = v0 + acc * tau;
        if (d < len) return { x: x2 + dir.x * d + nUp.x * r, y: y2 + dir.y * d + nUp.y * r, vx: dir.x * v, vy: dir.y * v, spin: -d / r };
        if (d < len + L2) return { x: x1 - (d - len), y: y1 - r, vx: -v, vy: 0, spin: -d / r };
        const k = tau - t2, y = y1 - r + 0.5 * GRAV * k * k;
        if (y > 120) return null;
        return { x: 8300 - v2 * k, y, vx: -v2, vy: GRAV * k, spin: -(len + L2 + v2 * k) / r };
      }
    };
  }
  B(9100, -500, 9500, 820, { kind: 'rock' });
  B(9440, -640, 9500, -500, METAL);
  L.cannons.push({ x: 9425, y: -517, dir: -1, period: 2.2, off: 0, speed: 430, life: 2.3 });
  L.cannons.push({ x: 9425, y: -590, dir: -1, period: 2.2, off: 1.1, speed: 430, life: 2.3 });
  B(9500, -160, 10000, -120, SPIKE); B(9500, -120, 10000, 820);
  B(9530, -200, 9690, -160, { kind: 'fan', grip: false });
  B(9790, -200, 9950, -160, { kind: 'fan', grip: false });
  L.fans.push({ x1: 9530, x2: 9690, y: -200 }, { x1: 9790, x2: 9950, y: -200 });
  L.winds.push({ x1: 9530, x2: 9690, y1: -1000, y2: -160, fx: 0, fy: -2900, fade: 300 });
  L.winds.push({ x1: 9790, x2: 9950, y1: -1000, y2: -160, fx: 0, fy: -2900, fade: 300 });
  saw(9610, -640, 0, 150, 1.6, 0);
  saw(9870, -720, 0, 160, 1.4, 2);
  L.signs.push({ x: 8700, y: -650, text: 'CANNON CLIFFS', big: true });
  L.signs.push({ x: 9200, y: -760, text: 'S: duck' });

  // ===== G: LAVA FINALE =====
  B(10000, -760, 10400, 820, { kind: 'rock' });
  B(10400, -300, 11500, 820, { kind: 'lava', kill: true, grip: false, name: 'Lava', fric: 0.9 });
  B(10500, -760, 10580, -722, { kind: 'stone' });
  B(10700, -780, 10780, -742, { kind: 'stone' });
  B(10880, -760, 10980, -722, { kind: 'stone' });
  B(10895, -772, 10965, -760, { kind: 'pad', launch: 1500, grip: false, fric: 0.6 });
  mace(10540, -1180, 360, 0.85, 2.2, 0);
  mace(10740, -1200, 380, 0.85, 2.2, Math.PI);
  B(11000, -1180, 11500, -1120, { kind: 'stone' });
  windmill(11200, -1296, 110, 1.9, 10);
  L.signs.push({ x: 10150, y: -980, text: 'LAVA PIT', big: true });
  L.signs.push({ x: 10150, y: -940, text: 'White pad: bounce' });

  // ===== H: GATOR SWAMP =====
  B(11500, -1180, 11620, 820, { kind: 'rock' });
  B(11620, -1040, 11740, 820, { kind: 'rock' });
  B(11740, -900, 12000, 820, { kind: 'rock' });
  L.swamp = { x1: 12000, y1: -850, x2: 13900, y2: -480, mud: 0.55 };
  L.waters.push(L.swamp);
  B(12000, -480, 13900, 820, { kind: 'sand' });
  B(13900, -900, 14300, 820, { kind: 'rock' });
  // low branches: duck or get swept off the raft
  for (const bx of [12620, 13020, 13460]) B(bx, -1030, bx + 34, -934, { kind: 'branch', fric: 0.2 });
  for (const home of [12330, 12108]) L.rafts.push(new Raft(L.add(new Solid({ type: 'box', x: home, y: -856, hw: 95, hh: 9, kind: 'raft', fric: 0.8, oneWay: true })), L.swamp, home));
  L.critters.push(new Critter('gator', L.swamp, 12700, 13000), new Critter('gator', L.swamp, 12950, 13350), new Critter('gator', L.swamp, 13250, 13780));
  L.signs.push({ x: 11800, y: -1180, text: 'GATOR SWAMP', big: true });
  L.signs.push({ x: 11800, y: -1150, text: 'Stand at the front of the raft to drive.  S: duck' });

  // ===== I: STAMPEDE =====
  B(14300, -760, 15700, 820, { kind: 'stone' });
  for (const bx of [14560, 14840, 15120, 15400]) B(bx - 25, -972, bx + 25, -958, METAL);
  B(15700, -900, 15980, 820, { kind: 'rock' });
  L.stampede = { x1: 14310, x2: 15690, y: -760, period: 5.2, warn: 1.0 };
  L.signs.push({ x: 14150, y: -1110, text: 'STAMPEDE', big: true });
  L.signs.push({ x: 14150, y: -1080, text: 'Jump the herd, or hang from a bar' });

  // ===== J: DARK CAVE =====
  B(15960, -1600, 17240, -1200, { kind: 'rock' });
  B(15980, -660, 17240, -620, SPIKE); B(15980, -620, 17240, 820);
  B(16070, -900, 16180, -860, { kind: 'stone' });
  B(16270, -950, 16370, -910, { kind: 'stone' });
  B(16465, -900, 16560, -860, { kind: 'stone' });
  B(16650, -860, 16730, -832, { kind: 'crumble', crumble: true });
  B(16820, -900, 16980, -860, { kind: 'stone' });
  B(17070, -960, 17150, -932, { kind: 'crumble', crumble: true });
  B(17240, -900, 17500, 820, { kind: 'rock' });
  L.spiders.push({ x: 16320, y0: -1175, y1: -1010, period: 3.0, off: 0 }, { x: 16900, y0: -1175, y1: -960, period: 2.6, off: 1.1 });
  L.cave = { x1: 15990, x2: 17230, y1: -1200, y2: -600, batPeriod: 3.4, lamps: [[16515, -930], [17240, -940]] };
  L.signs.push({ x: 15830, y: -1080, text: 'DARK CAVE', big: true });

  // ===== K: EAGLE PEAK =====
  B(17500, -500, 18330, -460, SPIKE); B(17500, -460, 18330, 820);
  B(17630, -960, 17715, -460, { kind: 'rock' });
  B(17835, -1040, 17910, -460, { kind: 'rock' });
  B(17970, -1530, 18060, -1500, METAL);
  L.ropes.push(new Rope(18015, -1500, 17, 20));
  B(18165, -1120, 18230, -460, { kind: 'rock' });
  B(18330, -1480, 18900, 820, { kind: 'rock' });
  B(18330, -1270, 18342, -1225, ICE);
  B(18330, -1400, 18342, -1350, ICE);
  L.critters.push(new Critter('eagle', { x1: 17510, x2: 18740, y1: -2000, y2: -600 }, 17600, 18700));
  L.signs.push({ x: 17370, y: -1100, text: 'EAGLE PEAK', big: true });
  L.signs.push({ x: 17370, y: -1070, text: 'Move when it dives' });

  // loose rocks to pick up and throw
  for (const [x, y] of [[-150, 0], [420, 0], [2200, 0], [4000, -540], [5850, -560], [8440, -210], [9180, -500], [10200, -760], [11900, -900], [14180, -900], [15880, -900], [17420, -900], [18480, -1480]]) L.rockPiles.push({ x, y });

  L.checkpoints = [
    { x: 60, y: 0, name: 'Start' },
    { x: 2400, y: 0, name: 'The Wall' },
    { x: 3940, y: -540, name: 'Factory' },
    { x: 5790, y: -560, name: 'Shark Lagoon' },
    { x: 8380, y: -210, name: 'Cannon Cliffs' },
    { x: 10080, y: -760, name: 'Lava Pit' },
    { x: 11840, y: -900, name: 'Gator Swamp' },
    { x: 14080, y: -900, name: 'Stampede' },
    { x: 15800, y: -900, name: 'Dark Cave' },
    { x: 17340, y: -900, name: 'Eagle Peak' }
  ];
  L.startX = 0;
  extendRace(L, { B, pendulum, mace, windmill, crusher, saw, SPIKE, METAL }); // 23 more sections, then the finish
  return L;
}
