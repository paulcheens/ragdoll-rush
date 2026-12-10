'use strict';
// ---------- losing arms and legs (added on to Player, Remote and Game) ----------
// limb 0 left arm, 1 right arm, 2 left leg, 3 right leg. `lost` has bit (1 << limb) set for each one that is gone.
// A lost arm stops at the elbow. A lost leg leaves a short stump. They grow back when you respawn.
const LIMB_NAMES = ['left arm', 'right arm', 'left leg', 'right leg'];
const LIMB_PTS = [[LE, LH], [RE, RH], [LK, LF], [RK, RF]];
const LIMB_GONE = [1 << LH, 1 << RH, 1 << LK | 1 << LF, 1 << RK | 1 << RF]; // body points that go with it
const LIMB_HP = 40;                                         // damage one limb takes before it comes off
const SHARP = new Set(['axe', 'saw', 'sweeper', 'mace']);   // these cut a limb off in one hit
const BITERS = new Set(['gator', 'shark', 'spider']);       // tearing free of these costs you a limb
const LEG_RUN = [0, 0.48, 1], LEG_JUMP = [0.42, 0.82, 1], ARM_CRAWL = [0.24, 0.45, 0.65]; // by how many are left

for (const c of [Player, Remote]) Object.defineProperties(c.prototype, {
  arms: { get() { return 2 - (this.lost & 1) - (this.lost >> 1 & 1); } },
  legs: { get() { return 2 - (this.lost >> 2 & 1) - (this.lost >> 3 & 1); } },
  // bit mask of missing body points
  gone: { get() { let g = 0; for (let k = 0; k < 4; k++) if (this.lost >> k & 1) g |= LIMB_GONE[k]; return g; } },
  // the hand that holds weapons, or -1 with no arms left
  wepHand: { get() { return !(this.lost & 2) ? RH : !(this.lost & 1) ? LH : -1; } }
});

Object.assign(Player.prototype, {
  // a hit landed on body point pt
  hurtLimb(g, pt, dmg) {
    const k = LIMB_PTS.findIndex(l => l.includes(pt));
    if (k < 0 || this.lost >> k & 1) return;
    if ((this.limbHp[k] -= dmg) <= 0) this.loseLimb(g, k);
  },
  loseRandomLimb(g) {
    const left = [0, 1, 2, 3].filter(k => !(this.lost >> k & 1));
    if (left.length) this.loseLimb(g, left[Math.random() * left.length | 0]);
  },
  loseLimb(g, k) {
    if (this.lost >> k & 1 || this.finished) return;
    g.broadcast({ t: 'bc', k: 'limb', id: this.id, l: k });
    const hand = this.wepHand;
    this.lost |= 1 << k;
    if (k < 2) {
      this.release(k, g);
      if (this.wep && hand === (k ? RH : LH)) { g.throwWeapon(this, 0); this.wep = null; }
      if (!this.arms) { this.rock = false; this.shoveT = 0; }
    }
    // anyone holding you by it is left holding nothing
    for (const gb of this.grabbedBy.slice()) if (LIMB_PTS[k].includes(gb.pt)) {
      g.sendEv(gb.id, { k: 'free', from: this.id });
      this.grabbedBy = this.grabbedBy.filter(o => o.id !== gb.id);
    }
    this.anchor = null;
    if (g.isMe(this) && this.hp > 0) g.toast(`Lost your ${LIMB_NAMES[k]}${g.level.arena ? '' : ' (R: respawn with it back)'}`);
  },
  // one arm left: both grab buttons use it, unless it is holding a weapon
  fixGrips() {
    if (this.arms === 2) return;
    const i = this.input, any = (i.grabL || i.grabR) && !this.wep ? 1 : 0;
    i.grabL = this.lost & 1 ? 0 : any; i.grabR = this.lost & 2 ? 0 : any;
  },
  // the missing points follow the stump they came off
  pinLost() {
    if (!this.lost) return;
    const pts = this.pts, P = pts[PELV], N = pts[NECK];
    const dx = P.x - N.x, dy = P.y - N.y, d = Math.hypot(dx, dy) || 1;
    for (let k = 0; k < 4; k++) {
      if (!(this.lost >> k & 1)) continue;
      const leg = k > 1, from = leg ? P : pts[k ? RE : LE], s = k === 2 ? -1 : 1;
      const ox = leg ? (dx / d * 8 - dy / d * 4 * s) : 0, oy = leg ? (dy / d * 8 + dx / d * 4 * s) : 0;
      for (const i of leg ? LIMB_PTS[k] : [LIMB_PTS[k][1]]) {
        const p = pts[i];
        p.x = from.x + ox; p.y = from.y + oy; p.px = from.px + ox; p.py = from.py + oy; p.cn = null; p.hs = 0; p.im = p.baseIm;
      }
    }
  },
  // one leg: every step is a hop
  hop(dt, mx, m) {
    if (this.legs !== 1 || this.sinceGround > 0.02 || !mx || m < 0.5 || this.jumpCd > 0 || (this.hopT -= dt) > 0) return;
    this.hopT = 0.06;
    for (const p of this.pts) p.py = p.y - (Math.min(p.y - p.py, 0) - 260 * dt);
  },
  // no arms: throw your head forward
  headbutt(ax, ay) {
    const P = this.pts[PELV], lie = !this.legs;
    nudge(this.pts[NECK], P.x + ax * (lie ? 28 : 21), P.y - (lie ? 10 : 22) + ay * 8, 0.4, 0.4);
    nudge(this.pts[HEAD], P.x + ax * (lie ? 42 : 35), P.y - (lie ? 18 : 28) + ay * 16, 0.5, 0.4);
  },
  // no legs: lie on your belly and drag yourself along
  crawlPose(dt, m, mx, f, grounded) {
    const pts = this.pts, P = pts[PELV], N = pts[NECK], H = pts[HEAD], gy = this.groundY;
    this.anchor = null;
    const d = this.crawlF = mx || this.crawlF || f;
    if (mx) this.phase += dt * 9;
    if (grounded) {
      nudge(N, P.x + d * 27, gy - 14, 0.16 * m, 0.4);
      nudge(H, N.x + d * 11, gy - 24, 0.2 * m, 0.4);
    } else {
      nudge(N, P.x + d * 25, P.y - 10, 0.05 * m, 0.5);
      nudge(H, N.x + d * 10, N.y - 9, 0.15 * m, 0.5);
    }
    const gs = grounded ? this.groundSolid : null, gvx = gs ? gs.vx - gs.va * (gy - gs.y) : 0;
    // lurch forward with every pull of the arms
    const want = mx * RUN * this.runK * ARM_CRAWL[this.arms] * (0.35 + 1.3 * Math.max(0, Math.sin(this.phase))) + gvx;
    for (const p of grounded ? pts : [P, N, H]) {
      const cur = p.x - p.px, tgt = want * dt;
      if (grounded) p.px = p.x - (cur + (tgt - cur) * (mx ? 0.5 : 0.4) * Math.max(m, 0.25));
      else if (mx && (tgt - cur) * mx > 0) p.px = p.x - (cur + (tgt - cur) * 0.05);
    }
  }
});

// index of the body point closest to (x, y) that is within reach of it, or -1
function nearestPt(pts, reach, dist) {
  let best = -1, bd = reach;
  pts.forEach((q, i) => { const d = dist(q) - q.r; if (d < bd) { bd = d; best = i; } });
  return best;
}

Object.assign(Game.prototype, {
  // a limb comes off: everyone drops the loose piece where that player is on their screen
  dropLimb(m) {
    const e = this.ents.get(m.id); if (!e || !(e.local || e.has)) return;
    const p = e.pts, at = i => [p[i].x, p[i].y], leg = m.l > 1, [a, b] = LIMB_PTS[m.l];
    const spots = leg ? [[lerp(p[PELV].x, p[a].x, 0.45), lerp(p[PELV].y, p[a].y, 0.45)], at(a), at(b)] : [at(a), at(b)];
    const vx = rand(-160, 160), vy = rand(-420, -220);
    const pts = spots.map(([x, y], i) => { const q = new Pt(x, y, 4, 1); q.addVel(vx + rand(-120, 120) * i, vy, DT); return q; });
    this.gibs.push({ pts, len: leg ? [10, 18] : [15], color: e.color, life: 9 });
    if (this.gibs.length > 24) this.gibs.shift();
    this.spawnFx('blood', spots[0][0], spots[0][1]);
    this.sound('bite', spots[0][0], spots[0][1]);
  },
  stepGibs(dt) {
    if (!this.gibs.length) return;
    const L = this.level;
    for (const o of this.gibs) {
      o.life -= dt;
      for (const p of o.pts) {
        const wet = L.inWater(p.x, p.y), k = wet ? 0.97 : 0.999, vx = (p.x - p.px) * k, vy = (p.y - p.py) * k;
        p.px = p.x; p.py = p.y; p.x += vx; p.y += vy + GRAV * (L.grav || 1) * (wet ? 0.08 : 1) * dt * dt; p.hs = 0;
      }
      for (let i = 0; i < 3; i++) o.len.forEach((n, j) => solveStick(o.pts[j], o.pts[j + 1], n, 0, 1));
      for (const p of o.pts) for (const s of L.solids) if (s.active) collidePt(p, s, dt);
    }
    this.gibs = this.gibs.filter(o => o.life > 0 && o.pts[0].y < 1600);
  }
});
