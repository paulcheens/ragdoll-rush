'use strict';
// ---------- the last kill of a fight round: slow motion and a close-up (added on to Game and Renderer) ----------
// Slow motion slows the game clock that all players share. The host says when it starts (in real time), and everyone
// works out the same slowed time from that, so nobody drifts apart.
const SLOW_STOP = 0.1, SLOW_RAMP = 0.6, SLOW_R0 = 0.03, SLOW_R1 = 0.16; // a near freeze, then slow, then back up to speed

// u real seconds after the kill: how fast the game runs, and how much game time has gone by
function slowRate(u, hold) {
  return u < 0 ? 1 : u < SLOW_STOP ? SLOW_R0 : u < hold ? SLOW_R1 : lerp(SLOW_R1, 1, clamp((u - hold) / SLOW_RAMP, 0, 1));
}
function slowElapsed(u, hold) {
  const v = clamp(u - hold, 0, SLOW_RAMP);
  return Math.min(u, SLOW_STOP) * SLOW_R0 + clamp(u - SLOW_STOP, 0, hold - SLOW_STOP) * SLOW_R1 + SLOW_R1 * v + (1 - SLOW_R1) / (2 * SLOW_RAMP) * v * v + Math.max(0, u - hold - SLOW_RAMP);
}

Object.assign(Game.prototype, {
  // real time, the same for everyone in the room
  rawNow() { return performance.now() / 1000 + this.clockOffset; },
  // game time, which falls behind real time a little with every slow motion
  now() {
    const r = this.rawNow(), s = this.slow;
    if (!s) return r - this.slowLost;
    const u = r - s.at, len = s.hold + SLOW_RAMP;
    if (u >= len) this.endSlow();
    return r - this.slowLost - (u > 0 && u < len ? u - slowElapsed(u, s.hold) : 0);
  },
  endSlow() {
    const s = this.slow; if (!s) return;
    const len = s.hold + SLOW_RAMP;
    this.slowLost += len - slowElapsed(len, s.hold); this.slow = null;
  },
  slowSpeed() { return this.slow ? slowRate(this.rawNow() - this.slow.at, this.slow.hold) : 1; },

  // somebody got knocked out
  noteKill(m) {
    if (!this.level.arena || !this.fight || m.rn !== this.fight.n) return;
    this.lastKill = { v: m.v, by: m.by, text: m.text, rn: m.rn, at: this.rawNow() };
    this.fightDead.add(m.v);
  },
  // host: only one player is left, so that knockout was the last one
  finalKill(winner) {
    const q = this.lastKill, f = this.fight;
    if (this.slowN === f.n || !q || q.rn !== f.n || !this.ents.has(q.v) || this.rawNow() - q.at > 0.6) return;
    this.slowN = f.n;
    this.broadcast({ t: 'bc', k: 'slow', at: +this.rawNow().toFixed(3), hold: winner && (f.wins[winner] || 0) + 1 >= this.fightTo ? 2.6 : 1.7, rn: f.n, v: q.v, by: q.by, text: q.text });
  },
  startSlow(m) {
    this.endSlow();
    this.slow = { at: m.at, hold: m.hold };
    const e = this.ents.get(m.v);
    if (!this.fight || m.rn !== this.fight.n || !this.level.arena || !e) return;
    const P = e.pts[PELV], o = this.ents.get(m.by);
    this.kill = { at: m.at, hold: m.hold, v: m.v, by: m.by, text: m.text, x: P.x, y: P.y, z: 1.6, roll: o && o.pts[PELV].x > P.x ? -1 : 1 };
    this.spawnFx('power', P.x, P.y); this.shake = 12;
    Sfx.slow = false; Sfx.play('final');
  },

  // ---- smooth drawing: in slow motion there are few physics steps, so draw things part way between two of them ----
  snapStep() {
    const S = this.stepFrom = new Map(), L = this.level, add = o => S.set(o, [o.x, o.y, o.a]);
    for (const p of this.locals) p.pts.forEach(add);
    for (const o of this.gibs) o.pts.forEach(add);
    for (const r of L.ropes) r.pts.forEach(add);
    for (const it of this.items) add(it.p);
    if (this.isHost) for (const b of this.beasts) add(b.p);
    this.bullets.forEach(add); L.kin.forEach(add);
    if (L.react) L.react.forEach(add);
  },
  drawBetween(dt, real) {
    const back = [], k = clamp(this.acc / DT, 0, 1);
    if (this.stepFrom) for (const [o, [x, y, a]] of this.stepFrom) {
      if (Math.abs(o.x - x) + Math.abs(o.y - y) > 60) continue; // it teleported
      back.push([o, o.x, o.y, o.a]);
      o.x = lerp(x, o.x, k); o.y = lerp(y, o.y, k); if (a != null) o.a = lerp(a, o.a, k);
    }
    this.renderer.draw(dt, real);
    for (const [o, x, y, a] of back) { o.x = x; o.y = y; if (a != null) o.a = a; }
  }
});

Object.assign(Renderer.prototype, {
  // how far into the close-up we are, 0 to 1; also aims the camera
  killCam(dt) {
    const g = this.g, K = g.kill;
    this.roll = 0; this.close = 0;
    if (!K) return;
    const u = g.rawNow() - K.at, end = K.hold + SLOW_RAMP + 0.5;
    if (u > end || (g.phase !== 'fight' && g.phase !== 'results')) { g.kill = null; return; }
    const i = clamp(u / 0.35, 0, 1), o = clamp((u - K.hold) / (end - K.hold), 0, 1), k = (1 - (1 - i) ** 3) * (1 - o * o * (3 - 2 * o));
    const e = g.ents.get(K.v), by = K.by !== K.v ? g.ents.get(K.by) : null, z0 = this.cam.z;
    let x = K.x, y = K.y, z = 2.5;
    if (e) { const P = e.pts[PELV], N = e.pts[NECK]; x = (P.x + N.x) / 2; y = Math.min((P.y + N.y) / 2, 1000); }
    // get whoever did it in the picture too, if they are close by
    if (by && !by.down && (by.local || by.has)) {
      const q = by.pts[NECK], dx = Math.abs(q.x - x), dy = Math.abs(q.y - y);
      if (dx < 430 && dy < 260) { z = Math.min(z, 0.62 * this.W / z0 / (dx + 160), 0.5 * this.H / z0 / (dy + 150)); x = lerp(x, q.x, 0.4); y = lerp(y, q.y, 0.4); }
    }
    const f = 1 - Math.exp(-dt * 8);
    K.x = lerp(K.x, x, f); K.y = lerp(K.y, y, f); K.z = lerp(K.z, z, f);
    this.cam.x = K.x * k; this.cam.y = K.y * k; this.cam.z = z0 * lerp(1, K.z * (1 + 0.14 * u / end), k);
    this.roll = K.roll * 0.05 * k; this.close = k; this.killU = u;
  },
  // black bars, dark edges, a flash and who did it
  drawCine() {
    const k = this.close; if (!(k > 0.01)) return;
    const c = this.ctx, W = this.W, H = this.H, K = this.g.kill, bar = Math.round(H * 0.12 * k);
    const v = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.22, W / 2, H / 2, Math.hypot(W, H) * 0.52);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${(0.85 * k).toFixed(3)})`);
    c.fillStyle = v; c.fillRect(0, 0, W, H);
    if (this.killU < 0.14) { c.fillStyle = `rgba(255,255,255,${(0.5 * (1 - this.killU / 0.14)).toFixed(3)})`; c.fillRect(0, 0, W, H); }
    c.fillStyle = '#000'; c.fillRect(0, 0, W, bar); c.fillRect(0, H - bar, W, bar);
    if (K) { c.globalAlpha = clamp((k - 0.6) / 0.4, 0, 1); this.text(K.text, W / 2, H - bar / 2, 17, '#fff', 'center'); c.globalAlpha = 1; }
  }
});
