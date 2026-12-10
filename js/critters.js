'use strict';
// ---------- raft: steered by where its riders stand (simulated by the host) ----------
class Raft {
  constructor(s, water, home) {
    this.s = s; this.w = water; this.home = home;
    this.min = water.x1 + s.hw + 8; this.max = water.x2 - s.hw - 8;
    this.vx = 0; this.va = 0; this.idle = 0; this.y0 = s.y;
  }
  reset() { this.vx = this.va = this.idle = 0; this.s.x = this.home; this.s.a = 0; this.s.vx = this.s.va = 0; }
  // riders: x offsets of everyone standing on it; lo/hi: limits set by the other raft
  update(dt, t, riders, lo, hi, needed) {
    const s = this.s, n = riders.length;
    let want = 0, sum = 0;
    if (n) {
      this.idle = 0;
      for (const dx of riders) sum += clamp(dx / s.hw, -1, 1);
      const lean = sum / n;
      want = Math.abs(lean) < 0.15 ? 0 : lean * 270;
    } else if (needed) this.idle = 0; // someone is swimming back to it
    else if ((this.idle += dt) > 2.5 && s.x > this.home) want = -170; // nobody aboard: drift back
    this.vx += (want - this.vx) * 1.6 * dt;
    const ta = clamp(sum * 0.13, -0.28, 0.28);
    this.va += ((ta - s.a) * 22 - this.va * 5) * dt;
    const free = s.x + this.vx * dt;
    const x = clamp(free, Math.max(this.min, lo), Math.max(this.min, Math.min(this.max, hi)));
    if (x !== free) this.vx = 0;
    const y = lerp(s.y, this.y0 + Math.sin(t * 1.7 + this.home) * 3 + Math.min(n, 4) * 2.5, 0.05);
    s.vx = (x - s.x) / dt; s.vy = (y - s.y) / dt; s.va = this.va;
    s.x = x; s.y = y; s.a += this.va * dt;
  }
}

// ---------- animals that snatch you (simulated by the host, streamed to everyone) ----------
// state: 0 roam, 1 stalk, 2 wind up, 3 strike, 4 carrying someone, 5 back off, 6 being ridden
class Critter {
  constructor(kind, zone, x1, x2) {
    Object.assign(this, { kind, zone, x1, x2 });
    this.name = kind === 'gator' ? 'an Alligator' : 'an Eagle';
    this.reset();
  }
  reset() {
    Object.assign(this, {
      x: (this.x1 + this.x2) / 2, y: this.kind === 'gator' ? this.zone.y1 + 14 : -1780,
      a: 0, st: 0, timer: 0, cd: 1, who: null, tgt: null, vx: 60, vy: 0, dir: 1, air: false, hits: 0
    });
  }
  // where it bites (gator) or grabs (eagle talons)
  mouth() { return this.kind === 'gator' ? { x: this.x + Math.cos(this.a) * 46, y: this.y + Math.sin(this.a) * 46 } : { x: this.x, y: this.y + 18 }; }
  // where a rider holds on
  back() { return this.kind === 'gator' ? { x: this.x - Math.cos(this.a) * 14, y: this.y - 14 } : { x: this.x, y: this.y + 24 }; }
  go(tx, ty, speed, dt) {
    const dx = tx - this.x, dy = ty - this.y, d = Math.hypot(dx, dy) || 1, m = Math.min(d, speed * dt);
    this.x += dx / d * m; this.y += dy / d * m;
    if (Math.abs(dx) > 4) this.vx = Math.sign(dx);
    return d;
  }
  set(st, timer) {
    this.st = st; this.timer = timer;
    if (st !== 4 && st !== 6) { this.who = null; this.hits = 0; }
    if (st === 5) this.dir = this.vx > 0 ? -1 : 1; // swim off the way it came
  }
  pickVictim(g) {
    const Z = this.zone, gator = this.kind === 'gator';
    let best = null, bd = gator ? 400 : 1300;
    for (const e of g.entList) {
      if (!(e.local || e.has) || e.down || e.finished || e.noGrab || (e.local && e.riding())) continue;
      const P = e.pts[PELV];
      if (P.x < Z.x1 - 20 || P.x > Z.x2 + 20 || P.y > Z.y2 || P.y < (gator ? Z.y1 - 170 : Z.y1)) continue;
      // one animal per victim
      if (g.level.critters.some(c => c !== this && (c.who === e.id || (c.tgt === e.id && c.st > 0 && c.st < 4)))) continue;
      const d = gator ? Math.abs(P.x - this.x) : Math.hypot(P.x - this.x, P.y - this.y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  update(dt, g) {
    this.timer -= dt; this.cd -= dt;
    const Z = this.zone, gator = this.kind === 'gator';
    if (this.st === 4) {
      const e = g.entity(this.who);
      if (!e || e.down || this.timer <= 0) { this.set(5, 2.2); this.cd = 4; }
      else if (gator) { this.y += (Z.y2 - 70 - this.y) * 0.9 * dt; this.a = (this.vx < 0 ? Math.PI : 0) + Math.sin(this.timer * 22) * 0.5; }
      else { this.x -= 250 * dt; this.y -= 130 * dt; this.vx = -1; if (this.x < Z.x1 + 40) this.timer = 0; }
      return;
    }
    if (this.st === 6) {
      // bucks and bolts forward with someone on its back
      const e = g.entity(this.who);
      if (!e || e.down || this.timer <= 0 || this.x >= Z.x2 - 60) { this.set(5, 2); this.cd = 4; return; }
      this.vx = 1;
      this.x += (gator ? 190 : 240) * dt;
      if (gator) { this.y += (Z.y1 + 14 + Math.sin(this.timer * 9) * 8 - this.y) * 4 * dt; this.a = Math.sin(this.timer * 14) * 0.22; }
      else { this.y = Math.max(this.y - 130 * dt, -1720); this.a = 0; }
      return;
    }
    if (this.st === 3) {
      if (this.air) this.vy += 1400 * dt;
      this.x = clamp(this.x + this.vx * dt, Z.x1 + 40, Z.x2 - 40);
      this.y = Math.min(this.y + this.vy * dt, Z.y2 - 30);
      if (gator) this.a = Math.atan2(this.vy, this.vx);
      if (this.timer <= 0 || (this.air && this.vy > 0 && this.y > Z.y1 + 40)) { this.set(5, gator ? 1.6 : 2.4); this.cd = gator ? (this.air ? 4 : 1.5) : 4; }
      return;
    }
    const best = this.cd <= 0 && this.st !== 5 ? this.pickVictim(g) : null;
    if (this.st === 5) {
      if (gator) this.go(this.x + this.dir * 60, Z.y1 + 170, 150, dt); else this.go(this.x + this.dir * 60, -1780, 420, dt);
      if (this.timer <= 0) this.set(0, 0);
    } else if (!best) {
      this.set(0, 0); this.tgt = null;
      if (gator) {
        if (this.x > this.x2) this.dir = -1; else if (this.x < this.x1) this.dir = 1;
        this.go(this.x + this.dir * 40, Z.y1 + 14, 75, dt);
      } else this.go((this.x1 + this.x2) / 2 + Math.sin(g.time * 0.5) * 420, -1780 + Math.cos(g.time) * 40, 260, dt);
    } else {
      const P = best.pts[PELV], wet = g.level.inWater(P.x, P.y);
      this.tgt = best.id;
      if (this.st === 0) this.st = 1;
      if (this.st === 1) {
        let near;
        if (gator) {
          this.go(P.x, wet ? P.y : Z.y1 + 60, wet ? 310 : 215, dt);
          near = wet ? Math.hypot(P.x - this.x, P.y - this.y) < 150 : Math.abs(P.x - this.x) < 25;
        } else near = this.go(P.x + 60, P.y - 330, 340, dt) < 90;
        if (near) {
          this.set(2, gator ? (wet ? 0.35 : 0.8) : 0.85);
          // rider on a raft: lock on to that spot of the raft and come up through it
          this.air = gator && !wet;
          this.raft = this.air ? g.level.rafts[g.raftOf(best)] : null;
          if (this.raft) this.off = this.x - this.raft.s.x;
        }
      } else {
        if (!gator) this.go(P.x + 40, P.y - 320, 120, dt);
        else if (this.raft) this.x = this.raft.s.x + this.off;
        if (Math.abs(P.x - this.x) > 4) this.vx = Math.sign(P.x - this.x);
        if (this.timer <= 0) this.strike(g, P);
      }
      if (this.st === 3) return;
    }
    if (gator) { this.y = clamp(this.y, Z.y1 + 10, Z.y2 - 30); this.x = clamp(this.x, Z.x1 + 50, Z.x2 - 50); }
    this.a = this.vx < 0 ? Math.PI : 0;
  }
  // swimmers and the eagle's prey get struck where they are right now; on a raft, get off the marked spot
  strike(g, P) {
    const gator = this.kind === 'gator', dx = P.x - this.x, dy = P.y - this.y, d = Math.hypot(dx, dy) || 1;
    if (this.air) { this.vx = this.raft ? this.raft.vx : 0; this.vy = -660; }
    else { const sp = gator ? 640 : 820; this.vx = dx / d * sp; this.vy = dy / d * sp; }
    if (gator) this.a = Math.atan2(this.vy, this.vx);
    this.set(3, this.air ? 1.3 : gator ? 0.5 : 0.6);
    if (this.air) g.fx('splash', this.x, this.zone.y1, 2);
  }
  // messages from players: it bit me / I broke free / I grabbed or let go of its back / I hit it
  onMsg(m) {
    if (m.k === 'bite') { if (this.st === 3 || this.st === 5) { this.set(4, this.kind === 'gator' ? 4.5 : 2.2); this.who = m.id; } }
    else if (m.k === 'free') { if (this.who === m.id) { this.set(5, 2); this.cd = this.kind === 'gator' ? 2.5 : 4; } }
    else if (m.k === 'ride') { if (this.st < 4) { this.set(6, this.kind === 'gator' ? 5 : 1.6); this.who = m.id; } }
    else if (m.k === 'unride') { if (this.st === 6 && this.who === m.id) { this.set(5, 2); this.cd = 3; } }
    else if (m.k === 'hit' && (this.st !== 4 || (this.hits += m.n || 1) >= 2)) { this.set(5, 1.6); this.cd = Math.max(this.cd, 3); }
  }
  pack() { return [Math.round(this.x), Math.round(this.y), +this.a.toFixed(2), this.st, this.who || 0]; }
}
