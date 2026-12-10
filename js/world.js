'use strict';
// ---------- networked remote player (rendered from snapshots) ----------
class Remote {
  constructor(id, name, color) {
    this.id = id; this.name = name; this.color = color; this.local = false;
    this.pts = REST.map((r, i) => ({ x: r[0], y: r[1] - 400, r: RADII[i], px: r[0], py: r[1] - 400 }));
    this.snaps = []; this.hp = MAX_HP; this.fl = 0; this.f = 1; this.cp = 0; this.has = false; this.lost = 0;
  }
  get down() { return !!(this.fl & 1); }
  get finished() { return !!(this.fl & 2); }
  get noGrab() { return !!(this.fl & 4); }
  push(m) {
    const S = this.snaps;
    if (S.length && m.ts < S[S.length - 1].ts - 0.5) S.length = 0;
    S.push(m);
    if (S.length > 40) S.shift();
    this.hp = m.hp; this.fl = m.fl; this.f = m.f; this.cp = m.cp; this.w = m.w || 0; this.aa = m.aa || 0; this.pw = m.pw || 0; this.ar = m.ar || 0; this.ak = m.ak || 0; this.lost = m.lo || 0;
  }
  update(rt, level) {
    const S = this.snaps; if (!S.length) return;
    let a = null, b = null;
    for (let i = S.length - 1; i >= 0; i--) if (S[i].ts <= rt) { a = S[i]; b = S[i + 1] || null; break; }
    if (!a) { a = S[0]; b = null; }
    let k = 0;
    if (b) {
      k = clamp((rt - a.ts) / ((b.ts - a.ts) || 1), 0, 1);
      if (Math.abs(a.p[4] - b.p[4]) + Math.abs(a.p[5] - b.p[5]) > 300) { b = null; }
    }
    for (let i = 0; i < 11; i++) {
      const p = this.pts[i];
      p.px = p.x; p.py = p.y;
      p.x = b ? lerp(a.p[i * 2], b.p[i * 2], k) : a.p[i * 2];
      p.y = b ? lerp(a.p[i * 2 + 1], b.p[i * 2 + 1], k) : a.p[i * 2 + 1];
    }
    // riding a raft: stick to where the raft is on this screen
    if (a.rd && level.rafts[a.rd[0]]) {
      const rel = b && b.rd ? lerp(a.rd[1], b.rd[1], k) : a.rd[1];
      const sh = level.rafts[a.rd[0]].s.x + rel - this.pts[PELV].x;
      if (Math.abs(sh) < 150) for (const p of this.pts) { p.x += sh; p.px += sh; }
    }
    this.has = true;
  }
}

// ---------- the shark (simulated by the host, streamed to everyone) ----------
class Shark {
  constructor(reg) {
    this.reg = reg;
    this.x = (reg.x1 + reg.x2) / 2; this.y = 300; this.a = 0;
    this.st = 0; this.timer = 0; this.lungeCd = 0; this.mouth = 0; this.tail = 0;
    this.wx = this.x; this.wy = this.y; this.who = null; this.hits = 0; this.baseA = 0;
  }
  update(dt, targets) {
    const R = this.reg;
    this.lungeCd -= dt; this.timer -= dt;
    if (this.st === 4 || this.st === 6) {
      if (this.timer <= 0) { this.calm(1.3); return; }
      let sp = 40;
      if (this.st === 4) this.a = this.baseA + Math.sin(this.timer * 22) * 0.45; // thrashing someone
      else { sp = 310; this.a += clamp(angDiff(this.a, Math.sin(this.timer * 2.6) * 0.8), -3 * dt, 3 * dt); } // someone on its fin
      const h = this.st === 4 ? this.baseA : this.a;
      this.x = clamp(this.x + Math.cos(h) * sp * dt, R.x1 + 20, R.x2 - 20);
      this.y = clamp(this.y + Math.sin(h) * sp * dt, R.y1 + 15, R.y2 - 15);
      this.mouth = this.st === 4 ? 0.3 : 0.6;
      return;
    }
    let best = null, bd = 470;
    for (const t of targets) {
      if (t.x < R.x1 - 30 || t.x > R.x2 + 30 || t.y < R.y1 - 30 || t.y > R.y2 + 30) continue;
      const d = Math.hypot(t.x - this.x, t.y - this.y);
      if (d < bd) { bd = d; best = t; }
    }
    let desired = this.a, speed = 110, turn = 1.6;
    if (this.st === 2) {
      speed = 560; turn = 0.25;
      if (this.timer <= 0) { this.st = 3; this.timer = 1.1; }
    } else if (this.st === 3) {
      speed = 60; turn = 1.2;
      if (best) desired = Math.atan2(best.y - this.y, best.x - this.x);
      if (this.timer <= 0) this.st = 0;
    } else if (best) {
      this.st = 1;
      desired = Math.atan2(best.y + best.vy * 0.3 - this.y, best.x + best.vx * 0.3 - this.x);
      speed = 218; turn = 2.3;
      if (bd < 210 && Math.abs(angDiff(this.a, desired)) < 0.35 && this.lungeCd <= 0) { this.st = 2; this.timer = 0.45; this.lungeCd = 2.2; }
    } else {
      this.st = 0;
      if (Math.hypot(this.wx - this.x, this.wy - this.y) < 70 || this.timer <= 0) {
        this.wx = rand(R.x1 + 120, R.x2 - 120); this.wy = rand(R.y1 + 120, R.y2 - 120); this.timer = 6;
      }
      desired = Math.atan2(this.wy - this.y, this.wx - this.x);
    }
    // stay inside the lagoon
    const m = 100, cx = (R.x1 + R.x2) / 2, cy = (R.y1 + R.y2) / 2;
    const hx = Math.cos(this.a), hy = Math.sin(this.a);
    if ((this.x < R.x1 + m && hx < 0) || (this.x > R.x2 - m && hx > 0) || (this.y < R.y1 + m && hy < 0) || (this.y > R.y2 - m && hy > 0)) {
      if (this.st !== 2) { desired = Math.atan2(cy - this.y, cx - this.x); turn = Math.max(turn, 2.6); }
    }
    this.a += clamp(angDiff(this.a, desired), -turn * dt, turn * dt);
    this.x = clamp(this.x + Math.cos(this.a) * speed * dt, R.x1 + 20, R.x2 - 20);
    this.y = clamp(this.y + Math.sin(this.a) * speed * dt, R.y1 + 15, R.y2 - 15);
    this.mouth = lerp(this.mouth, this.st === 2 ? 1 : this.st === 1 ? 0.35 : 0.08, 0.15);
    this.tail += dt * (2 + speed / 40);
    // host-side bite detection makes the shark back off after a bite
    if (this.st === 1 || this.st === 2) {
      const mx = this.x + Math.cos(this.a) * 68, my = this.y + Math.sin(this.a) * 68;
      for (const t of targets) if (Math.hypot(t.x - mx, t.y - my) < 18) { this.st = 3; this.timer = 1.3; break; }
    }
  }
  calm(time) { this.st = 3; this.timer = time; this.who = null; this.hits = 0; }
  onMsg(m) {
    if (m.k === 'bite') { if (this.st >= 1 && this.st <= 3) { this.st = 4; this.timer = 1.8; this.who = m.id; this.hits = 0; this.baseA = this.a; } }
    else if (m.k === 'free') { if (this.who === m.id) { this.calm(1.8); this.lungeCd = 2.5; } }
    else if (m.k === 'ride') { if (this.st < 3) { this.st = 6; this.timer = 4.5; this.who = m.id; } }
    else if (m.k === 'unride') { if (this.st === 6 && this.who === m.id) this.calm(1.5); }
    else if (m.k === 'hit' && (this.st !== 4 || (this.hits += m.n || 1) >= 2)) { this.calm(2.5); this.lungeCd = 3; }
  }
  pack(ts) { return { t: 'w', ts, s: [Math.round(this.x), Math.round(this.y), +this.a.toFixed(3), this.st, +this.mouth.toFixed(2), this.who || 0] }; }
}

// ---------- random world events (deterministic from seed + start time) ----------
const EVENT_LIFE = { jelly: 15, mines: 22, piranha: 4.2, eel: 3.6, tentacle: 4.6, meteor: 4.5 };
const EVENT_WARN = { jelly: 0.5, mines: 0.5, piranha: 1.3, eel: 0.9, tentacle: 1.4, meteor: 0 };

function buildEvent(ev, level) {
  const r = mulberry32(ev.seed);
  const lag = level.lagoon, tun = level.tunnel;
  ev.dead = ev.dead || new Set();
  ev.items = [];
  switch (ev.k) {
    case 'jelly':
      for (let i = 0; i < 8; i++) ev.items.push({ x: lag.x1 + 60 + r() * (lag.x2 - lag.x1 - 120), y0: lag.y2 + 20 + r() * 120, sp: 55 + r() * 45, ph: r() * 6, amp: 15 + r() * 30 });
      break;
    case 'mines':
      for (let i = 0; i < 6; i++) ev.items.push({ x0: lag.x2 + 30 + r() * 200, y: lag.y1 + 120 + r() * 520, sp: 38 + r() * 30, ph: r() * 6 });
      break;
    case 'piranha': {
      ev.dir = r() < 0.5 ? 1 : -1; ev.yc = lag.y1 + 80 + r() * 560;
      for (let i = 0; i < 12; i++) ev.items.push({ ox: -r() * 160, oy: (r() - 0.5) * 90, ph: r() * 6 });
      break;
    }
    case 'eel':
      for (let i = 0; i < 4; i++) {
        let x = tun.x1 + 40 + r() * (tun.x2 - tun.x1 - 80);
        if (x > 7560 && x < 7700) x += 160;
        ev.items.push({ x, d: i * 0.55 });
      }
      break;
    case 'tentacle':
      ev.bx = lag.x1 + 180 + r() * (lag.x2 - lag.x1 - 360); ev.dir = r() < 0.5 ? 1 : -1;
      break;
    case 'meteor': {
      for (let i = 0; i < 6; i++) {
        const x = ev.x0 + (r() - 0.5) * 820;
        const gy = level.raycastDown(x, -2600, 1500);
        ev.items.push({ x, gy: gy == null ? 1500 : gy, ts: ev.t0 + i * 0.32, fell: false });
      }
      break;
    }
  }
}

// returns hazard circles for an event at time t
function eventHazards(ev, t, out) {
  const age = t - ev.t0;
  if (age < 0) return;
  switch (ev.k) {
    case 'jelly':
      ev.items.forEach((it, i) => {
        const y = it.y0 - it.sp * age;
        if (y < -185) return;
        out.push({ x: it.x + Math.sin(age * 1.3 + it.ph) * it.amp, y, r: 15, dmg: 12, kb: 300, stun: 0.6, name: 'a Jellyfish', kind: 'jelly' });
      });
      break;
    case 'mines':
      ev.items.forEach((it, i) => {
        if (ev.dead.has(i)) return;
        const x = it.x0 - it.sp * age;
        if (x < 6470) return;
        out.push({ x, y: it.y + Math.sin(age * 1.5 + it.ph) * 18, r: 17, dmg: 30, kb: 800, stun: 0.8, name: 'a Sea Mine', kind: 'mine', once: true, key: ev.id + ':' + i, mine: { ev: ev.id, i } });
      });
      break;
    case 'piranha': {
      const lag = { x1: 6470, x2: 7290 };
      const sx = ev.dir > 0 ? lag.x1 - 150 : lag.x2 + 150;
      ev.items.forEach(it => {
        const x = sx + ev.dir * (it.ox + 400 * age), y = ev.yc + it.oy + Math.sin(age * 9 + it.ph) * 6;
        if (x < lag.x1 - 10 || x > lag.x2 + 10) return;
        out.push({ x, y, r: 9, dmg: 7, kb: 200, name: 'Piranhas', kind: 'piranha', dir: ev.dir });
      });
      break;
    }
    case 'eel':
      ev.items.forEach(it => {
        const u = age - it.d;
        if (u < 0 || u > 1.0) return;
        const ext = u < 0.15 ? u / 0.15 : u < 0.75 ? 1 : 1 - (u - 0.75) / 0.25;
        const len = 290 * ext;
        for (let s = 10; s < len; s += 22) out.push({ x: it.x + Math.sin(s * 0.05 + age * 12) * 6, y: 400 + s, r: 10, dmg: 22, kb: 400, stun: 0.9, name: 'an Electric Eel', kind: 'eel' });
      });
      break;
    case 'tentacle': {
      const u = clamp(age / 3.0, 0, 1);
      if (age > 3.6) return;
      const rise = clamp(age / 0.5, 0, 1) * (age > 3.1 ? clamp(1 - (age - 3.1) / 0.5, 0, 1) : 1);
      const ang = -Math.PI / 2 + ev.dir * (-1.15 + 2.3 * u);
      const L = 540 * rise;
      for (let s = 20, i = 0; s < L; s += 32, i++) {
        const k = s / 540, w = Math.sin(s * 0.012 + age * 4) * 40 * k;
        const x = ev.bx + Math.cos(ang) * s - Math.sin(ang) * w, y = 700 + Math.sin(ang) * s + Math.cos(ang) * w;
        out.push({ x, y, r: 26 - 15 * k, dmg: 25, kb: 650, stun: 0.6, name: 'the Kraken', kind: 'tentacle', idx: i, cx: ev.bx, cy: 700 });
      }
      break;
    }
    case 'meteor':
      ev.items.forEach((it, i) => {
        const u = (t - it.ts) / 1.1;
        if (u < 0) return;
        if (u < 1) out.push({ x: lerp(it.x + 300, it.x, u), y: lerp(it.gy - 1100, it.gy - 10, u), r: 16, dmg: 25, kb: 600, name: 'a Meteor', kind: 'meteor', once: true, key: ev.id + ':f' + i });
        else if (u < 1.14) out.push({ x: it.x, y: it.gy - 10, r: 80, dmg: 30, kb: 900, stun: 0.7, name: 'a Meteor', kind: 'blast', once: true, key: ev.id + ':b' + i });
      });
      break;
  }
}
