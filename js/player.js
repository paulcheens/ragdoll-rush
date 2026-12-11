'use strict';
// ---------- active ragdoll stickman ----------
const HEAD = 0, NECK = 1, PELV = 2, LE = 3, LH = 4, RE = 5, RH = 6, LK = 7, LF = 8, RK = 9, RF = 10;
const REST = [[0, -41], [0, -28], [0, 0], [-4, -15], [-6, -3], [4, -15], [6, -3], [-4, 17], [-5, 34], [4, 17], [5, 34]];
const RADII = [9, 5, 6, 4, 5, 4, 5, 4, 5, 4, 5];
const MASSES = [1.4, 2, 3, 1, 1, 1, 1, 1.3, 1.3, 1.3, 1.3];
const BONES = [[HEAD, NECK, 13], [NECK, PELV, 28], [NECK, LE, 15], [LE, LH, 15], [NECK, RE, 15], [RE, RH, 15], [PELV, LK, 18], [LK, LF, 18], [PELV, RK, 18], [RK, RF, 18]];
const SOFT = [[HEAD, PELV, 36, 1], [LH, NECK, 11, 1], [RH, NECK, 11, 1], [LF, PELV, 15, 1], [RF, PELV, 15, 1], [LK, RK, 5, 1]];
const MAX_HP = 125, RUN = 270, JUMP = 650, SWIM = 215, STAND = 37;

function newInput() {
  return { left: 0, right: 0, up: 0, down: 0, jump: 0, grabL: 0, grabR: 0, ax: 1, ay: 0, jumpP: 0, punchP: 0, shoveP: 0, slamP: 0, diveP: 0, respawnP: 0, fire: 0, blockP: 0 };
}
// two-bone IK: joint position between a and b (lengths l1, l2), bent to side s (+1/-1)
function ik(ax, ay, bx, by, l1, l2, s) {
  const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 0.001;
  const dd = Math.min(d, l1 + l2 - 0.01);
  const a = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const ux = dx / d, uy = dy / d, mx = ax + ux * a, my = ay + uy * a;
  return [mx - uy * h * s, my + ux * h * s];
}
function nudge(p, tx, ty, k, vi) {
  const dx = (tx - p.x) * k, dy = (ty - p.y) * k;
  p.x += dx; p.y += dy;
  p.px += dx * (1 - vi); p.py += dy * (1 - vi);
}

// how hard each animal shakes whoever it grabs: [distance, speed, damage per second]
const SHAKE = { gator: [26, 24, 10], shark: [32, 22, 14], eagle: [20, 20, 0], spider: [9, 38, 6], tentacle: [26, 15, 8] };

class Player {
  constructor(id, name, color, bot = false) {
    this.id = id; this.name = name; this.color = color; this.bot = bot; this.local = true;
    this.pts = REST.map((r, i) => new Pt(r[0], r[1], RADII[i], MASSES[i]));
    this.input = newInput();
    this.hands = [null, null];
    this.grabbedBy = [];
    this.cp = 0; this.slot = 0; this.finished = false; this.finishTime = 0;
    this.pushCd = new Map();
    this.hitSet = new Set();
    this.reset();
  }
  get down() { return this.ko > 0; }
  get noGrab() { return this.invuln > 0; }
  reset() {
    Object.assign(this, {
      hp: MAX_HP, stam: 100, oxy: 100, ko: 0, stun: 0, invuln: 0, f: 1, phase: 0, sinceGround: 1, groundY: 0, groundSolid: null,
      jumpCd: 0, punchT: 0, punchCd: 0, punchHand: 0, punchHandCur: 0, shoveT: 0, shoveCd: 0, diveT: 0, diveCd: 0,
      slamT: 0, slamHand: -1, slamSent: false, slamFall: 0, slammedBy: null, hazCd: 0, gripLock: 0, sinceHurt: 99,
      lastHitBy: null, lastHitT: -99, flash: 0, struggle: 0, wasInWater: false, inWater: false, headUnder: false,
      sharkCd: 0, airT: 0, snatched: null, snatchCd: 0, mantleT: 0, mantleS: null, rock: false, reviveT: 0,
      wep: null, wepCd: 0, blockT: 0, blockCd: 0, swingT: 0, wallT: 9, wallDir: 0, pow: null, armor: null, frozen: 0, portT: 0, runK: 1, lost: 0, limbHp: [LIMB_HP, LIMB_HP, LIMB_HP, LIMB_HP], hopT: 0, crawlF: 0, gun: null
    });
    this.swimDir = { x: 1, y: 0 };
    this.hitSet.clear();
  }
  placeAt(x, groundY) {
    this.pts.forEach((p, i) => { p.setPos(x + REST[i][0], groundY - STAND - 1 + REST[i][1]); p.im = p.baseIm; p.cn = null; });
    this.sinceGround = 1; this.anchor = null; this.hands = [null, null];
  }
  riding() { return this.hands.some(h => h && h.type === 'animal'); }
  isHanging() {
    const h = this.hands;
    return ((h[0] && h[0].type !== 'player') || (h[1] && h[1].type !== 'player')) && this.sinceGround > 0.08;
  }
  // if a hand grips the top face of a solid, return the horizontal direction toward that ledge (else 0)
  ledgeDir() {
    for (let h = 0; h < 2; h++) {
      const a = this.hands[h];
      if (a && a.type === 'solid' && a.s.type === 'box' && a.ly < -a.s.hh + 2 && Math.abs(a.s.a) < 0.3) {
        this.ledgeS = a.s;
        const dx = this.pts[h ? RH : LH].x - this.pts[PELV].x;
        return dx >= 0 ? 1 : -1;
      }
    }
    return 0;
  }
  // before pulling up: move anything tucked under the ledge out beside it
  clearLedge(s, dir) {
    this.mantleT = 0.35; this.mantleS = s;
    for (const p of this.pts) {
      if (p.y < s.y - s.hh) continue;
      const edge = s.x - dir * (s.hw + p.r + 1), over = (p.x - edge) * dir;
      if (over > 0 && over < 40) { p.x -= dir * over; p.px -= dir * over; }
    }
  }
  linkedTo(id) {
    for (const h of this.hands) if (h && h.type === 'player' && h.id === id) return true;
    for (const gb of this.grabbedBy) if (gb.id === id) return true;
    return false;
  }
  release(h, g) {
    const att = this.hands[h];
    if (!att) return;
    if (att.type === 'player') g.sendEv(att.id, { k: 'release', from: this.id, hand: h });
    this.pts[h ? RH : LH].im = this.pts[h ? RH : LH].baseIm;
    this.hands[h] = null;
    if (att.type === 'animal' && !this.riding()) g.critterMsg({ t: 'cr', k: 'unride', i: att.i, id: this.id });
  }
  releaseAll(g) { this.release(0, g); this.release(1, g); }
  releaseClimb(g) {
    for (let h = 0; h < 2; h++) if (this.hands[h] && this.hands[h].type !== 'player') this.release(h, g);
  }

  // ================= main physics step =================
  step(dt, g) {
    const pts = this.pts, P = pts[PELV], H = pts[HEAD], L = g.level, inp = this.input;
    this.punchT -= dt; this.punchCd -= dt; this.shoveT -= dt; this.shoveCd -= dt; this.diveT -= dt; this.diveCd -= dt;
    this.jumpCd -= dt; this.invuln -= dt; this.stun -= dt; this.hazCd -= dt; this.gripLock -= dt; this.sinceGround += dt;
    this.sinceHurt += dt; this.flash -= dt; this.slamFall -= dt; this.sharkCd -= dt; this.snatchCd -= dt; this.mantleT -= dt;
    if (this.slamT > 0) { this.slamT -= dt; if (this.slamT <= 0) this.slamHand = -1; }

    if (this.ko > 0 && P.y > 1500 && L.arena) return; // fell out of the arena
    if (this.ko > 0) {
      // a friend holding on to you brings you back on the spot
      if (this.canRevive && this.grabbedBy.length) {
        if ((this.reviveT += dt) > 1.2) this.revive(g);
      } else {
        this.reviveT = 0; this.ko -= dt;
        if (this.ko <= 0) { this.respawn(g); return; }
      }
    } else if (inp.respawnP && !this.finished && !L.arena) {
      this.knockOut(g, 'giving up', null, 0.6);
    }

    // water state + splashes
    const inW = L.inWater(P.x, P.y);
    if (inW !== this.wasInWater) {
      const sp = Math.abs(P.y - P.py) / dt;
      const w = L.waterAt(P.x);
      if (w && sp > 120 && Math.abs(P.y - w.y1) < 60) g.fx('splash', P.x, w.y1, sp > 500 ? 2 : 1);
      this.wasInWater = inW;
    }
    this.inWater = inW;
    this.headUnder = L.inWater(H.x, H.y - 3);

    // integrate
    const grav = GRAV * (L.grav || 1) * (L.gravs.length ? L.gravAt(P.x, P.y) : 1) * (L.arena && powerOf(this) === 'Feather' ? 0.5 : 1);
    for (let i = 0; i < 11; i++) {
      const p = pts[i];
      const wet = L.inWater(p.x, p.y); p.wet = wet;
      let ax = 0, ay = grav;
      if (wet) {
        ay = GRAV * (i <= PELV ? -0.1 : 0.06);
        // near the surface the head/neck get lifted so you bob with your face out of the water
        if (i <= NECK && !inp.down && this.ko <= 0) {
          const w = L.waterAt(p.x), depth = w ? p.y - w.y1 : 99;
          if (depth < 45) ay -= GRAV * 1.7 * (1 - depth / 45);
        }
      }
      if (L.winds.length) { const w = L.windAt(p.x, p.y); ax += w[0]; ay += w[1]; }
      const damp = wet ? 0.982 : 0.999;
      let vx = (p.x - p.px) * damp, vy = (p.y - p.py) * damp;
      const sp = vx * vx + vy * vy;
      if (sp > 400) { const k = 20 / Math.sqrt(sp); vx *= k; vy *= k; }
      p.px = p.x; p.py = p.y;
      p.x += vx + ax * dt * dt; p.y += vy + ay * dt * dt;
      p.cn = null; p.hs = 0;
    }

    if (this.ko <= 0) { this.fixGrips(); this.control(dt, g); }
    const gone = this.gone; // body points that are missing

    for (let it = 0; it < 6; it++) {
      for (const b of BONES) if (!((gone >> b[0] | gone >> b[1]) & 1)) solveStick(pts[b[0]], pts[b[1]], b[2], 0, 1);
      for (const s of SOFT) if (!((gone >> s[0] | gone >> s[1]) & 1)) solveStick(pts[s[0]], pts[s[1]], s[2], s[3], 0.5);
      this.solveHands(g, it);
      this.solveGrabbedBy(g);
      if (this.snatched) this.solveSnatch(g);
      if (it === 2 || it === 5) this.collide(L, dt);
    }
    this.pinLost();
    if (pts.some(p => !isFinite(p.x + p.y))) { this.respawn(g); return; } // safety net
    this.collideOthers(g, dt);
    this.post(dt, g);
  }

  solveHands(g, it) {
    for (let h = 0; h < 2; h++) {
      const att = this.hands[h]; if (!att) continue;
      const hand = this.pts[h ? RH : LH];
      if (att.type === 'solid') {
        if (!att.s.active) { this.release(h, g); continue; }
        const [wx, wy] = att.s.toWorld(att.lx, att.ly);
        hand.x = wx; hand.y = wy;
        if (it === 0) { hand.px = wx - att.s.vx * DT; hand.py = wy - att.s.vy * DT; }
      } else if (att.type === 'animal') {
        const c = g.animal(att.i), q = c.back();
        // it bucks you off when it's had enough (the grace period covers network delay)
        if (g.time - att.t > 0.8 && (c.st !== 6 || c.who !== this.id)) {
          this.releaseAll(g); this.gripLock = 0.7;
          for (const p of this.pts) p.addVel(120, -380, DT);
          break;
        }
        if (Math.hypot(q.x - hand.x, q.y - hand.y) > 140) { this.release(h, g); continue; }
        hand.x = q.x; hand.y = q.y;
        if (it === 0) { hand.px = att.qx == null ? q.x : att.qx; hand.py = att.qy == null ? q.y : att.qy; att.qx = q.x; att.qy = q.y; }
      } else if (att.type === 'rope') {
        const rp = att.rope.pts[att.i];
        solveStick(hand, rp, 0, 0, 1);
        if (it % 2 === 0) att.rope.solve();
      } else if (att.type === 'player') {
        const e = g.entity(att.id);
        if (!e) { this.hands[h] = null; continue; }
        const q = e.pts[att.pt];
        hand.x += (q.x - hand.x) * 0.12; hand.y += (q.y - hand.y) * 0.12;
      }
    }
  }
  solveGrabbedBy(g) {
    for (let i = this.grabbedBy.length - 1; i >= 0; i--) {
      const gb = this.grabbedBy[i], e = g.entity(gb.id);
      if (!e) { this.grabbedBy.splice(i, 1); continue; }
      const hp = e.pts[gb.hand ? RH : LH], p = this.pts[gb.pt];
      p.x += (hp.x - p.x) * 0.45; p.y += (hp.y - p.y) * 0.45;
    }
  }
  // ---- caught by an animal: dragged along with it and shaken about ----
  // src: { i } for the host-run animals (-1 = shark), { kind, idx, until } for spiders and tentacles
  snatchBy(g, src, dmg, name) {
    if (this.snatched || this.snatchCd > 0 || this.invuln > 0 || this.finished || this.ko > 0) return;
    this.takeDamage(g, dmg, src.from || null, name, 0, 0, null);
    if (this.ko > 0) return;
    this.releaseAll(g);
    this.snatched = Object.assign({ t: g.time, n: 0, fx: 0.3, name }, src);
    const P = this.pts[PELV];
    g.fx('blood', P.x, P.y); g.sound('bite', P.x, P.y);
    if (src.i != null) g.critterMsg({ t: 'cr', k: 'bite', i: src.i, id: this.id });
    else if (src.b) g.beastMsg({ k: 'bite', id: src.b, by: this.id });
  }
  snatchKind(g) { return this.snatched.i != null ? g.animal(this.snatched.i).kind : this.snatched.kind; }
  snatchPoint(g) {
    const s = this.snatched;
    if (s.i != null) return g.animal(s.i).mouth();
    if (s.b) { const b = g.beast(s.b); return b && b.mouth(); }
    let q = null;
    for (const h of g.hazards) if (h.kind === s.kind) { q = h; if (h.idx === s.idx) break; }
    return q && { x: q.x, y: q.y + (s.kind === 'spider' ? 30 : 0) };
  }
  solveSnatch(g) {
    const q = this.snatchPoint(g); if (!q) return;
    const [amp, w] = SHAKE[this.snatchKind(g)], sx = Math.sin(g.time * w) * amp, sy = Math.cos(g.time * w * 0.7) * amp * 0.4;
    // only the body is held, so the arms, legs and head whip around
    for (const i of [PELV, NECK]) {
      const p = this.pts[i], dx = (q.x + sx - p.x) * 0.35, dy = (q.y + sy + (i === NECK ? -18 : 0) - p.y) * 0.35;
      p.x += dx; p.y += dy; p.px += dx * 0.9; p.py += dy * 0.9;
    }
  }
  updateSnatch(dt, g) {
    const s = this.snatched, kind = this.snatchKind(g), P = this.pts[PELV];
    if (s.b) {
      const b = g.beast(s.b);
      if (g.time - s.t > 0.8 && (!b || b.st !== 4 || b.who !== this.id)) { this.snatched = null; this.snatchCd = 2; return; }
    } else if (s.i != null) {
      const c = g.animal(s.i);
      // the host decides who is held; the grace period covers network delay
      if (g.time - s.t > 0.8 && (c.st !== 4 || c.who !== this.id)) { this.snatched = null; this.snatchCd = 2; return; }
    } else if (g.time > s.until || !this.snatchPoint(g)) {
      if (kind === 'tentacle' || kind === 'kong') { const d = Math.random() < 0.5 ? -1 : 1; for (const p of this.pts) p.addVel(d * 550, -500, dt); } // hurled away
      this.snatched = null; this.snatchCd = 2; return;
    }
    if (g.isMe(this)) g.shake = Math.max(g.shake, kind === 'eagle' ? 4 : 7);
    if ((s.fx -= dt) <= 0) { s.fx = 0.35; g.fx(this.inWater ? 'bubbles' : 'hit', P.x, P.y, 5); if (kind !== 'eagle') g.sound('bite', P.x, P.y, 0.5); }
    const dps = SHAKE[kind][2];
    if (dps) {
      this.hp -= g.level.arena ? g.armorHit(this, dps * dt, true) : dps * dt; this.sinceHurt = 0;
      if (this.hp <= 0) this.knockOut(g, s.name);
    }
  }
  endSnatch(g) {
    if (!this.snatched) return;
    if (this.snatched.i != null) g.critterMsg({ t: 'cr', k: 'free', i: this.snatched.i, id: this.id });
    else if (this.snatched.b) g.beastMsg({ k: 'free', id: this.snatched.b, by: this.id });
    this.snatched = null; this.snatchCd = 1.5;
  }
  collide(L, dt) {
    const gone = this.gone, P = this.pts[PELV], close = s => { const R = s.bound + 220, dx = s.x - P.x, dy = s.y - P.y; return dx < R && dx > -R && dy < R && dy > -R; };
    const S = L.solids.filter(close), D = L.dyn.filter(close);
    for (let i = 0; i < 11; i++) {
      const p = this.pts[i];
      if (p.im === 0 || gone >> i & 1) continue;
      const skip = this.mantleT > 0 && i >= LK ? this.mantleS : null; // legs don't snag mid pull-up
      for (let j = 0; j < S.length; j++) if (S[j].active && S[j] !== skip && !(this.snatched && S[j].kind === 'raft')) collidePt(p, S[j], dt);
      for (let j = 0; j < D.length; j++) collidePt(p, D[j], dt);
    }
  }
  collideOthers(g, dt) {
    const P = this.pts[PELV];
    for (const e of g.others(this)) {
      if (this.linkedTo(e.id)) continue;
      const q0 = e.pts[PELV];
      if (Math.abs(q0.x - P.x) > 110 || Math.abs(q0.y - P.y) > 110) continue;
      let touched = false;
      for (const p of this.pts) {
        if (p.im === 0) continue;
        for (const q of e.pts) {
          const dx = p.x - q.x, dy = p.y - q.y, rr = p.r + q.r, d2 = dx * dx + dy * dy;
          if (d2 < rr * rr && d2 > 0.01) {
            const d = Math.sqrt(d2), pen = (rr - d) * 0.5;
            p.x += dx / d * pen; p.y += dy / d * pen; touched = true;
          }
        }
      }
      if (touched && !e.down) {
        const vx = (P.x - P.px) / dt, vy = (P.y - P.py) / dt;
        let nx = q0.x - P.x, ny = q0.y - P.y; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
        const toward = vx * nx + vy * ny;
        const cd = this.pushCd.get(e.id) || 0;
        if (g.time > cd && toward > 140) {
          const tackle = this.diveT > 0;
          const pw = tackle ? 1.0 : 0.6;
          g.sendEv(e.id, { k: 'push', from: this.id, vx: vx * pw, vy: vy * pw - (tackle ? 200 : 60), dmg: tackle ? 6 : 0 });
          this.pushCd.set(e.id, g.time + (tackle ? 0.5 : 0.25));
          if (tackle) { g.fx('hit', (P.x + q0.x) / 2, (P.y + q0.y) / 2); g.sound('punch', P.x, P.y); }
        }
      }
    }
  }

  // ================= controls / muscles =================
  control(dt, g) {
    const pts = this.pts, P = pts[PELV], N = pts[NECK], H = pts[HEAD], inp = this.input, L = g.level, t = g.time;
    let m = 1;
    if (this.frozen > 0) { // stuck in ice
      this.frozen -= dt;
      Object.assign(inp, { left: 0, right: 0, up: 0, down: 0, jump: 0, grabL: 0, grabR: 0, fire: 0, jumpP: 0, punchP: 0, shoveP: 0, slamP: 0, diveP: 0, blockP: 0, respawnP: 0 });
      for (const p of pts) p.px = lerp(p.px, p.x, 0.08);
    }
    if (this.stun > 0) m = 0.12;
    if (this.grabbedBy.length || this.snatched) m = Math.min(m, 0.3);
    const mx = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    const grounded = this.sinceGround < 0.1;
    const hanging = this.isHanging();
    const ax = inp.ax, ay = inp.ay;
    const aiming = inp.grabL || inp.grabR || this.punchT > 0 || this.shoveT > 0 || this.slamT > 0 || this.hands[0] || this.hands[1] || this.wep;
    if (aiming && Math.abs(ax) > 0.15) this.f = ax > 0 ? 1 : -1; else if (mx) this.f = mx;
    const f = this.f;
    const vx = (P.x - P.px) / dt;

    // struggle out of someone's grip
    if (this.grabbedBy.length && inp.jumpP) {
      this.struggle++;
      for (const p of pts) p.addVel(rand(-140, 140), rand(-180, 40), dt);
      if (this.struggle >= 7) {
        for (const gb of this.grabbedBy) g.sendEv(gb.id, { k: 'free', from: this.id });
        this.grabbedBy = []; this.struggle = 0; this.invuln = 0.7;
        g.sound('grab', P.x, P.y);
      }
      inp.jumpP = 0;
    }

    // mash out of an animal's grip
    if (this.snatched && inp.jumpP) {
      inp.jumpP = 0;
      for (const p of pts) p.addVel(rand(-120, 120), rand(-160, 20), dt);
      if (++this.snatched.n >= 6) {
        if (BITERS.has(this.snatchKind(g)) && !g.armorSaves(this)) this.loseRandomLimb(g);
        this.endSnatch(g); this.invuln = 0.7;
        for (const p of pts) p.addVel(0, -300, dt);
        g.sound('grab', P.x, P.y);
      }
    }

    // ---- actions ----
    if (L.arena) g.fightControl(this, dt, m);
    if (inp.punchP && this.rock && m > 0.2) {
      inp.punchP = 0; this.rock = false; this.punchCd = 0.3; this.punchT = 0.16; this.punchHandCur = 1; this.hitSet.clear();
      g.throwRock(this);
    }
    if (inp.punchP && this.punchCd <= 0 && m > 0.2) {
      let h = this.punchHand;
      if (this.hands[h] || this.lost >> h & 1) h = 1 - h;
      const butt = !this.arms;
      if (butt || !(this.hands[h] || this.lost >> h & 1)) {
        this.punchHandCur = butt ? 2 : h; this.punchHand = 1 - h; this.punchT = 0.16; this.punchCd = 0.3; this.hitSet.clear();
        g.sound('whoosh', P.x, P.y);
        P.addVel(ax * 60, 0, dt);
        if (butt) { for (const p of pts) p.addVel(ax * 200, ay * 120, dt); }
      }
    }
    if (inp.shoveP && this.shoveCd <= 0 && m > 0.2 && this.arms && !this.hands[0] && !this.hands[1]) {
      this.shoveT = 0.2; this.shoveCd = 0.9; this.hitSet.clear();
      g.sound('whoosh', P.x, P.y);
    }
    if (inp.slamP && this.slamT <= 0) {
      const h = this.hands[0] && this.hands[0].type === 'player' ? 0 : this.hands[1] && this.hands[1].type === 'player' ? 1 : -1;
      if (h >= 0) { this.slamT = 0.5; this.slamHand = h; this.slamSent = false; }
    }
    if (inp.diveP && this.diveCd <= 0 && !hanging && m > 0.2) {
      if (this.inWater) {
        let dx = mx, dy = (inp.down ? 1 : 0) - ((inp.up || inp.jump) ? 1 : 0);
        if (!dx && !dy) { dx = this.swimDir.x; dy = this.swimDir.y; }
        const l = Math.hypot(dx, dy) || 1;
        for (const p of pts) p.addVel(dx / l * 470, dy / l * 470, dt);
        this.diveCd = 1.0;
        g.fx('bubbles', P.x, P.y, 8);
      } else {
        this.diveT = 0.6; this.diveCd = 1.2;
        for (const p of pts) {
          p.px = p.x - f * 475 * LEG_JUMP[this.legs] * dt;
          const d = p.y - p.py; p.py = p.y - (Math.min(d, 0) - 200 * dt);
        }
        g.sound('whoosh', P.x, P.y);
      }
    }
    // fight mode: slide down walls and jump off them
    const wall = L.arena && !grounded && !hanging && this.wallT < 0.1 ? this.wallDir : 0;
    if (wall && mx === wall) for (const p of pts) if (p.y - p.py > 150 * dt) p.py = p.y - 150 * dt;
    if (inp.jumpP) {
      // a push upwards; pushes in quick succession do not add up to a rocket launch
      const heave = (p, v) => { const d = p.y - p.py; p.py = p.y - Math.min(d, Math.max(Math.min(d, 0) - v * dt, -(v + 130) * dt)); };
      const climbing = (this.hands[0] && this.hands[0].type !== 'player') || (this.hands[1] && this.hands[1].type !== 'player');
      if (climbing && this.jumpCd <= 0) {
        const ledge = this.ledgeDir();
        this.releaseClimb(g);
        if (ledge) {
          // mantle: vault up and over the edge we're holding
          this.clearLedge(this.ledgeS, ledge);
          for (const p of pts) { p.px = p.x - ledge * 260 * dt; heave(p, 760); }
          this.gripLock = 0.45;
        } else {
          for (const p of pts) { p.addVel(mx * 240, 0, dt); heave(p, 680); }
          this.gripLock = 0.2;
        }
        this.jumpCd = 0.22; this.sinceGround = 1;
        g.sound('jump', P.x, P.y);
      } else if (this.hookT < 0.12 && this.sinceGround > 0.1 && this.jumpCd <= 0 && m > 0.25) {
        // arm/elbow draped over a ledge: haul yourself up and over
        this.clearLedge(this.hookS, this.hookDir);
        for (const p of pts) { p.px = p.x - this.hookDir * 240 * dt; heave(p, 720); }
        this.jumpCd = 0.3; this.sinceGround = 1; this.hookT = 1; this.gripLock = 0.35;
        g.sound('jump', P.x, P.y);
      } else if (wall && this.legs && this.jumpCd <= 0 && m > 0.25) {
        for (const p of pts) { p.px = p.x + wall * 300 * dt; const d = p.y - p.py; p.py = p.y - (Math.min(d, 0) * 0.3 - 640 * dt); }
        this.jumpCd = 0.25; this.sinceGround = 1; this.wallT = 9;
        g.sound('jump', P.x, P.y);
      } else if (this.inWater) {
        const w = L.waterAt(P.x);
        if (w && !this.headUnder && this.jumpCd <= 0 && P.y < w.y1 + 45) {
          // mud holds you down unless there is something to climb on to
          const reach = !w.mud || P.x < w.x1 + 130 || P.x > w.x2 - 130 || L.rafts.some(r => Math.abs(r.s.x - P.x) < r.s.hw + 60);
          for (const p of pts) heave(p, reach ? 680 : 330);
          this.jumpCd = 0.45; g.fx('splash', P.x, w.y1, 1);
        }
      } else if (this.sinceGround < 0.12 && this.jumpCd <= 0 && m > 0.25) {
        for (const p of pts) { const d = p.y - p.py; p.py = p.y - (Math.min(d, 0) - (L.arena ? 910 * (this.runK > 1 ? 1.12 : 1) : JUMP) * LEG_JUMP[this.legs] * dt); }
        this.jumpCd = 0.3; this.sinceGround = 1;
        g.sound('jump', P.x, P.y);
      } else if (L.arena && powerOf(this) === 'Feather' && P.y > -220 && this.jumpCd <= 0 && m > 0.25) {
        for (const p of pts) { const d = p.y - p.py; p.py = p.y - (Math.min(d, 0) * 0.3 - 560 * dt); }
        this.jumpCd = 0.25; g.sound('jump', P.x, P.y);
      }
    }

    // ---- body pose ----
    // bobbing along the top of mud is no faster than swimming through it
    const mw = !grounded && !hanging ? L.waterAt(P.x) : null;
    if (mw && mw.mud && P.y > mw.y1 - 35) for (const p of pts) p.px += (p.x - p.px) * 0.035;
    if (this.diveT > 0 && !this.inWater && !hanging) this.divePose(m, f);
    else if (this.inWater && !hanging) this.swimPose(dt, m, mx, t, g);
    else if (hanging) this.hangPose(dt, m, mx, f);
    else this.landPose(dt, m, mx, f, grounded, vx, t, L.arena && !grounded && !mx);

    if (this.punchT > 0 && this.punchHandCur === 2) this.headbutt(ax, ay);
    // in fights, holding a weapon up must not push the rest of you along
    const still = L.arena && !hanging && !this.hands[0] && !this.hands[1] && this.com();
    this.armControl(dt, g, m, f, grounded, vx, t);
    if (still) this.keepStill(still, 0, true);
  }
  // undo any push the muscles gave the body as a whole since `from` (a com()), apart from `imp`
  keepStill(from, imp = 0, upToo) {
    const c = this.com(), dx = c[0] - from[0], dp = c[1] - from[1] - imp / c[2], dy = upToo ? c[3] - from[3] : 0, dq = upToo ? c[4] - from[4] : 0;
    for (const p of this.pts) { p.x -= dx; p.px -= dp; p.y -= dy; p.py -= dq; }
  }

  landPose(dt, m, mx, f, grounded, vx, t, still) {
    if (!this.legs) { this.crawlPose(dt, m, mx, f, grounded); return; }
    this.hop(dt, mx, m);
    const one = this.legs === 1; // hopping on one leg
    const pts = this.pts, P = pts[PELV], N = pts[NECK], H = pts[HEAD], com0 = this.com();
    const crouch = this.input.down && grounded;
    const standH = crouch ? 20 : STAND;
    if (grounded) {
      const ty = this.groundY - standH;
      if (P.y > ty - 3) {
        const d = (ty - P.y) * 0.25 * m;
        P.y += d; P.py += d * 0.6; N.y += d; N.py += d * 0.6;
      }
    }
    const lean = (mx ? clamp((vx - (grounded && this.groundSolid ? this.groundSolid.vx : 0)) / RUN, -1.2, 1.2) * 7 : 0) + (crouch ? f * 9 : 0);
    const dx = (P.x + lean - N.x) * 0.2 * m;
    N.x += dx; N.px += dx * 0.5; P.x -= dx * 0.35; P.px -= dx * 0.35 * 0.5;
    nudge(N, N.x, P.y - (crouch ? 24 : 28), 0.12 * m, 0.5);
    nudge(H, N.x + f * 0.5, N.y - 13, 0.25 * m, 0.5);

    // on a moving platform, run and brake relative to it
    const gs = grounded ? this.groundSolid : null, gvx = gs ? gs.vx - gs.va * (this.groundY - gs.y) : 0;
    const want = mx * RUN * this.runK * LEG_RUN[this.legs] * (crouch ? 0.35 : 1) + gvx;
    const slick = grounded && this.groundSolid && this.groundSolid.slick; // ice
    const ctrl = slick ? 0.035 : grounded ? 0.18 : 0.05;
    const mm = Math.max(m, 0.25);
    let imp = 0; // how hard the feet pushed off
    const drive = grounded && mx === 0 ? pts : [pts[PELV], pts[NECK], pts[HEAD]];
    for (const p of drive) {
      const cur = p.x - p.px, tgt = want * dt;
      let nv = cur;
      if (grounded) nv = cur + (tgt - cur) * (mx === 0 ? (slick ? 0.012 : 0.4) : ctrl) * mm;
      else if (mx !== 0 && ((mx > 0 && cur < tgt) || (mx < 0 && cur > tgt))) nv = cur + (tgt - cur) * ctrl * mm;
      else if (mx !== 0 && one && (cur - tgt) * mx > 0) nv = cur + (tgt - cur) * 0.05; // a hop does not carry you faster
      imp += (p.x - nv - p.px) * p.m; p.px = p.x - nv;
    }

    if (grounded) {
      const sp = Math.abs(vx - gvx), stride = clamp(sp / RUN, 0, 1);
      this.phase += sp * dt * 0.05;
      // standing still: keep feet planted and balance the hips over them (no sliding)
      const fc = one ? pts[this.lost & 4 ? RF : LF].x : (pts[LF].x + pts[RF].x) / 2;
      const planted = mx === 0 && sp < 40 && Math.abs(fc - P.x) < 14 && (one || Math.abs(pts[LF].x - pts[RF].x) < 26);
      this.planted = planted;
      if (planted) {
        const d = (fc - P.x) * 0.08 * m; P.x += d; P.px += d;
        const gx = this.groundSolid ? this.groundSolid.x : 0;
        if (!this.anchor || this.anchor[2] !== this.groundSolid) this.anchor = [pts[LF].x - gx, pts[RF].x - gx, this.groundSolid];
        this.anchorX = gx;
      } else this.anchor = null;
      for (let k = 0; k < 2; k++) {
        const ph = this.phase + (k ? Math.PI : 0), side = k ? 1 : -1;
        const fx = planted ? this.anchor[k] + this.anchorX : one ? P.x + f * 3 : P.x + f * Math.sin(ph) * 16 * stride + side * 5 * (1 - stride);
        const fy = this.groundY - 3 - (one ? 0 : Math.max(0, Math.cos(ph)) * 13 * stride);
        const lvi = planted ? 0 : 0.4;
        nudge(pts[k ? RF : LF], fx, fy, 0.2 * m, lvi);
        const [kx, ky] = ik(P.x, P.y, fx, fy, 18, 18, -f);
        nudge(pts[k ? RK : LK], kx, ky, 0.15 * m, lvi);
      }
    } else {
      this.anchor = null;
      const tt = t * 13;
      for (let k = 0; k < 2; k++) {
        const side = k ? 1 : -1;
        const fx = P.x + side * 7 + f * Math.sin(tt + k * 3) * 7, fy = P.y + 30;
        nudge(pts[k ? RF : LF], fx, fy, 0.07 * m, 0.4);
        const [kx, ky] = ik(P.x, P.y, fx, fy, 18, 18, -f);
        nudge(pts[k ? RK : LK], kx, ky, 0.07 * m, 0.4);
      }
    }
    // on ice, balancing must not push you along
    if (slick || still) this.keepStill(com0, imp);
  }
  // centre of mass: [x now, x last step, total mass, y now, y last step]
  com() { let x = 0, px = 0, y = 0, py = 0, m = 0; for (const p of this.pts) { x += p.x * p.m; px += p.px * p.m; y += p.y * p.m; py += p.py * p.m; m += p.m; } return [x / m, px / m, m, y / m, py / m]; }
  divePose(m, f) {
    this.anchor = null;
    const pts = this.pts, P = pts[PELV], N = pts[NECK], H = pts[HEAD];
    nudge(N, P.x + f * 28, P.y - 4, 0.25, 0.5);
    nudge(H, N.x + f * 12, N.y - 4, 0.25, 0.5);
    nudge(pts[LF], P.x - f * 33, P.y + 4, 0.12, 0.4);
    nudge(pts[RF], P.x - f * 32, P.y + 8, 0.12, 0.4);
    nudge(pts[LK], P.x - f * 17, P.y + 3, 0.1, 0.4);
    nudge(pts[RK], P.x - f * 16, P.y + 5, 0.1, 0.4);
  }
  swimPose(dt, m, mx, t, g) {
    const pts = this.pts, P = pts[PELV], N = pts[NECK], H = pts[HEAD], inp = this.input;
    const sx = mx, sy = (inp.down ? 1 : 0) - ((inp.up || inp.jump) ? 1 : 0);
    const moving = sx || sy;
    if (moving) {
      const l = Math.hypot(sx, sy), dx = sx / l, dy = sy / l;
      const d = this.swimDir, w = g.level.waterAt(P.x), speed = SWIM * (w && w.mud || 1) * (0.4 + 0.15 * (this.arms + this.legs));
      d.x = lerp(d.x, dx, 0.08); d.y = lerp(d.y, dy, 0.08);
      const dl = Math.hypot(d.x, d.y) || 1; d.x /= dl; d.y /= dl;
      for (const i of [PELV, NECK, HEAD, LK, RK, LF, RF]) {
        const p = pts[i];
        const cx = p.x - p.px, cy = p.y - p.py;
        const k = 0.045 * Math.max(m, 0.3);
        p.px = p.x - (cx + (dx * speed * dt - cx) * k);
        p.py = p.y - (cy + (dy * speed * dt - cy) * k);
      }
      if (Math.abs(dx) > 0.2 && !(this.input.grabL || this.input.grabR)) this.f = dx > 0 ? 1 : -1;
    }
    const d = this.swimDir;
    if (moving) {
      nudge(N, P.x + d.x * 28, P.y + d.y * 28, 0.15 * m, 0.5);
      nudge(H, N.x + d.x * 13, N.y + d.y * 13, 0.2 * m, 0.5);
      const kick = Math.sin(t * 15) * 7, px = -d.y, py = d.x;
      nudge(pts[LF], P.x - d.x * 33 + px * kick, P.y - d.y * 33 + py * kick, 0.12 * m, 0.5);
      nudge(pts[RF], P.x - d.x * 33 - px * kick, P.y - d.y * 33 - py * kick, 0.12 * m, 0.5);
      nudge(pts[LK], P.x - d.x * 17 + px * kick * 0.5, P.y - d.y * 17 + py * kick * 0.5, 0.1 * m, 0.5);
      nudge(pts[RK], P.x - d.x * 17 - px * kick * 0.5, P.y - d.y * 17 - py * kick * 0.5, 0.1 * m, 0.5);
    } else {
      nudge(N, P.x, P.y - 28, 0.08 * m, 0.5);
      nudge(H, N.x + this.f * 2, N.y - 13, 0.15 * m, 0.5);
      const s = Math.sin(t * 6) * 4;
      nudge(pts[LF], P.x - 6 + s, P.y + 32, 0.06 * m, 0.5);
      nudge(pts[RF], P.x + 6 - s, P.y + 32, 0.06 * m, 0.5);
    }
  }
  hangPose(dt, m, mx, f) {
    const pts = this.pts, P = pts[PELV], N = pts[NECK], H = pts[HEAD];
    let ax = 0, ay = 0, n = 0;
    for (let h = 0; h < 2; h++) if (this.hands[h] && this.hands[h].type !== 'player') { const q = pts[h ? RH : LH]; ax += q.x; ay += q.y; n++; }
    if (!n) return; // let go this very step
    ax /= n; ay /= n;
    const onRope = (this.hands[0] && this.hands[0].type === 'rope') || (this.hands[1] && this.hands[1].type === 'rope');
    if (mx) {
      const vx = (P.x - P.px) / dt;
      // on ropes, pushing in the direction you're already swinging pumps the swing higher
      const pump = onRope ? (Math.sign(vx) === mx || Math.abs(vx) < 40 ? 1500 : 0) : 950;
      if (pump) for (const i of [PELV, NECK, LK, RK, LF, RF]) pts[i].addVel(mx * pump * dt, 0, dt);
    }
    if (this.input.up && this.stam > 0) {
      nudge(N, ax, ay + 4, 0.045, 0.6);
      nudge(P, ax + f * 4, ay + 30, 0.045, 0.6);
    }
    nudge(H, N.x + f * 2, N.y - 13, 0.15 * m, 0.5);
    for (let k = 0; k < 2; k++) {
      const side = k ? 1 : -1;
      nudge(pts[k ? RF : LF], P.x + side * 5, P.y + 34, 0.04 * m, 0.4);
      nudge(pts[k ? RK : LK], P.x + side * 4 + f * 3, P.y + 17, 0.04 * m, 0.4);
    }
  }
  armControl(dt, g, m, f, grounded, vx, t) {
    const pts = this.pts, N = pts[NECK], inp = this.input, ax = inp.ax, ay = inp.ay;
    const stride = clamp(Math.abs(vx) / RUN, 0, 1);
    for (let h = 0; h < 2; h++) {
      const hand = pts[h ? RH : LH], elbow = pts[h ? RE : LE], side = h ? 1 : -1;
      if (this.lost >> h & 1) continue;
      const held = h ? inp.grabR : inp.grabL, main = this.wepHand === (h ? RH : LH);
      const slamming = this.slamT > 0 && this.slamHand === h;
      if (this.hands[h] && !held && !slamming) this.release(h, g);
      const att = this.hands[h];
      const W = this.wep && WEAPONS[this.wep.w];
      let tx = 0, ty = 0, k = 0, vi = 0.6, armed = false;
      if (slamming) {
        if (this.slamT > 0.2) { tx = N.x - f * 4; ty = N.y - 46; k = 0.35; }
        else {
          tx = N.x + ax * 40; ty = N.y + Math.max(ay, 0.3) * 40; k = 0.6;
          if (!this.slamSent) this.doSlam(g, h);
        }
      } else if (att) {
        if (att.type === 'player') { tx = N.x + ax * 30; ty = N.y + ay * 30; k = 0.25; }
      } else if (W && (main || W.two)) {
        // hold the weapon out along the aim (melee swings sweep through it)
        const a = weaponAngle(this), poke = W.thrust && this.swingT > 0 ? Math.sin(Math.PI * this.swingT / SWING) * 24 : 0, r = (main ? 22 : 13) + poke;
        // raised weapons go past the face, not through it
        tx = N.x + Math.cos(a) * r + f * 15 * Math.max(0, -Math.sin(a)); ty = N.y + 4 + Math.sin(a) * r; k = 0.45; armed = true;
      } else if (this.punchT > 0 && this.punchHandCur === h) { tx = N.x + ax * 48; ty = N.y + ay * 48; k = 0.55; }
      else if (this.shoveT > 0) { tx = N.x + ax * 44 - ay * side * 6; ty = N.y + ay * 44 + ax * side * 6; k = 0.5; }
      else if (held) { tx = N.x + ax * 31; ty = N.y + ay * 31; k = 0.3; }
      else if (this.diveT > 0 && !this.inWater) { tx = N.x + f * 30; ty = N.y + 2 + side * 3; k = 0.15; }
      else if (this.inWater) {
        const d = this.swimDir;
        if (inp.left || inp.right || inp.up || inp.down || inp.jump) {
          const ang = Math.atan2(d.y, d.x) + side * (0.6 + 0.7 * Math.sin(t * 7));
          tx = N.x + Math.cos(ang) * 28; ty = N.y + Math.sin(ang) * 28; k = 0.12;
        } else { tx = N.x + side * 20; ty = N.y + 6 + Math.sin(t * 6 + h * 2) * 7; k = 0.06; }
      } else if (grounded && !this.legs) {
        const s = Math.sin(this.phase + h * Math.PI); // drag yourself along
        tx = N.x + (this.crawlF || f) * (14 + 13 * s); ty = this.groundY - 5 - Math.max(0, Math.cos(this.phase + h * Math.PI)) * 9; k = 0.22;
      } else if (grounded) {
        const sw = Math.sin(this.phase) * side * 12 * stride;
        tx = N.x + sw + f * 3; ty = N.y + 27 - Math.abs(sw) * 0.3; k = 0.05;
      } else { tx = N.x + side * 17 + f * 4; ty = N.y - 14 + Math.sin(t * 18 + h * 2) * 7; k = 0.09; }
      if (k > 0) {
        const kk = (slamming || this.punchT > 0) ? k : k * Math.max(m, 0.2);
        // reaction on the torso so arm swings can't propel the body (momentum conserving)
        const hx = hand.x, hy = hand.y;
        nudge(hand, tx, ty, kk, vi);
        const q = armed ? 0 : 0.5, rx = (hand.x - hx) * q, ry = (hand.y - hy) * q, P = pts[PELV];
        N.x -= rx * 0.3; N.y -= ry * 0.3; P.x -= rx * 0.2; P.y -= ry * 0.2;
        N.px -= rx * 0.3 * (1 - vi); N.py -= ry * 0.3 * (1 - vi); P.px -= rx * 0.2 * (1 - vi); P.py -= ry * 0.2 * (1 - vi);
        const [ex, ey] = ik(N.x, N.y, tx, ty, 15, 15, f);
        nudge(elbow, ex, ey, kk * 0.4, vi);
      }
    }
  }
  doSlam(g, h) {
    this.slamSent = true;
    const att = this.hands[h];
    if (!att || att.type !== 'player') return;
    const ax = this.input.ax, ay = this.input.ay;
    let vx, vy;
    if (ay > -0.25) { vx = ax * 550; vy = Math.max(ay, 0.5) * 1500 + 250; }
    else { vx = ax * 1350; vy = ay * 1350; }
    g.sendEv(att.id, { k: 'slam', from: this.id, vx, vy });
    this.hands[h] = null;
    g.sound('whoosh', this.pts[PELV].x, this.pts[PELV].y);
  }
  tryAttach(h, g) {
    const hand = this.pts[h ? RH : LH];
    for (const e of g.others(this)) {
      if (e.noGrab) continue;
      for (let j = 0; j < 11; j++) {
        const q = e.pts[j];
        if (Math.hypot(q.x - hand.x, q.y - hand.y) < q.r + hand.r + 6) {
          this.hands[h] = { type: 'player', id: e.id, pt: j };
          g.sendEv(e.id, { k: 'grab', from: this.id, hand: h, pt: j });
          g.sound('grab', hand.x, hand.y);
          return;
        }
      }
    }
    for (let i = -1; i < g.level.critters.length; i++) {
      const c = g.animal(i); if (c.st === 4 || c.st === 5 || (i < 0 && c.st === 3)) continue;
      const q = c.back();
      if (Math.hypot(q.x - hand.x, q.y - hand.y) > 36) continue;
      const fresh = !this.riding();
      this.hands[h] = { type: 'animal', i, t: g.time }; hand.im = 0;
      g.sound('grab', hand.x, hand.y);
      if (fresh) g.critterMsg({ t: 'cr', k: 'ride', i, id: this.id });
      return;
    }
    for (const r of g.level.ropes) {
      const i = r.nearest(hand.x, hand.y, 15);
      if (i >= 0) { this.hands[h] = { type: 'rope', rope: r, i }; g.sound('grab', hand.x, hand.y, 0.5); return; }
    }
    let s = hand.cn && hand.cn.grip && hand.cn.active ? hand.cn : null;
    if (!s) for (const o of g.level.solids) if (o.grip && o.active && o.contains(hand.x, hand.y, hand.r + 4)) { s = o; break; }
    if (s && !g.level.solids.some(o => o.active && o.kind === 'ice' && o.contains(hand.x, hand.y, hand.r + 3))) {
      const [lx, ly] = s.toLocal(hand.x, hand.y);
      this.hands[h] = { type: 'solid', s, lx, ly };
      hand.im = 0;
      g.sound('grab', hand.x, hand.y, 0.5);
    }
  }

  // ================= after physics: contacts, hazards, meters =================
  post(dt, g) {
    const pts = this.pts, P = pts[PELV], H = pts[HEAD], L = g.level, inp = this.input;
    // ground
    let grounded = false, gy = 1e9, gs = null;
    for (const i of this.legs ? [LF, RF, LK, RK] : [PELV, NECK, LE, RE, LH, RH]) {
      const p = pts[i];
      if (p.cn && p.cny < -0.55) { grounded = true; const sy = p.y + p.r; if (sy < gy) { gy = sy; gs = p.cn; } }
    }
    if (grounded && this.jumpCd > 0.15) grounded = false; // just jumped: ignore the ground we are leaving
    this.hookT = (this.hookT || 0) + dt;
    if (!grounded) for (const i of [LE, RE, LH, RH, NECK, HEAD, PELV]) {
      const p = pts[i];
      if (p.cn && p.cny < -0.55 && p.cn.type === 'box' && p.cn.grip) { this.hookT = 0; this.hookS = p.cn; this.hookDir = i === PELV || i === HEAD ? (p.cn.x >= P.x ? 1 : -1) : p.x >= P.x ? 1 : -1; break; }
    }
    if (grounded) {
      if (this.airT > 0.35 && this.ko <= 0) g.sound('land', P.x, P.y, 0.6);
      this.sinceGround = 0; this.groundY = gy; this.groundSolid = gs; this.airT = 0;
      if (gs.crumble && g.time - gs.cr > 4.3) g.triggerCrumble(gs);
      if (gs.launch && this.jumpCd <= 0) {
        for (const p of pts) { p.py = p.y + gs.launch * dt; }
        this.jumpCd = 0.4; this.sinceGround = 1; g.sound('boing', P.x, P.y);
      }
    } else this.airT += dt;

    // wall contact, for wall jumps
    this.wallT += dt;
    if (L.arena && !grounded) for (const p of pts) if (p.cn && Math.abs(p.cnx) > 0.7 && p.cn.type === 'box' && !p.cn.kill && !p.cn.dmg) { this.wallT = 0; this.wallDir = -Math.sign(p.cnx); break; }

    // grabbing (after collisions so contact info is fresh)
    if (!this.rock && this.arms && this.ko <= 0 && (inp.grabL || inp.grabR) && L.rockPiles.some(r => Math.abs(r.x - P.x) < 45 && Math.abs(r.y - STAND - P.y) < 40)) {
      this.rock = true; g.sound('grab', P.x, P.y);
      if (g.isMe(this)) g.toast('Left click: throw rock');
    }
    if (this.ko <= 0 && !this.snatched && this.grabbedBy.length === 0 && this.gripLock <= 0 && this.stam > 3 && this.slamT <= 0) {
      if (inp.grabL && !this.hands[0]) this.tryAttach(0, g);
      if (inp.grabR && !this.hands[1]) this.tryAttach(1, g);
    }

    if (this.ko <= 0) {
      // landing on a bull's back bounces you off it
      if (pts.some((p, i) => i >= LK && p.cn && p.cn.kind === 'bull' && p.cny < -0.55) && (P.y - P.py) > -1) {
        for (const p of pts) { p.py = p.y + 820 * dt; p.px = p.x - Math.max(p.x - p.px, 120 * dt); }
        this.jumpCd = 0.3; this.sinceGround = 1; this.hazCd = Math.max(this.hazCd, 0.4);
        g.sound('boing', P.x, P.y);
      }
      // touching hazards
      for (const p of pts) {
        const s = p.cn;
        if (!s || !(s.dmg || s.kill)) continue;
        if (s.kill) { this.knockOut(g, s.name); break; }
        if (s.crushing && !(s.vy > 150 && p.cny > 0.5)) continue;
        if (this.hazCd <= 0) {
          this.takeDamage(g, s.dmg, null, s.name, p.cnx * s.kb, p.cny * s.kb - 150, pts.indexOf(p), SHARP.has(s.kind) ? 1.5 : 1);
          this.hazCd = 0.7;
          g.fx('hit', p.x, p.y);
          g.sound(s.kind === 'axe' || s.kind === 'saw' ? 'clang' : 'punch', p.x, p.y);
        }
        break;
      }
      // lasers
      for (const l of L.lasers) {
        if (this.ko > 0 || this.hazCd > 0) break;
        if (L.laserState(l, g.time) !== 2) continue;
        for (const p of pts) {
          if (segClosest(p.x, p.y, l.x1, l.y1, l.x2, l.y2).d < p.r + 4) {
            this.takeDamage(g, 30, null, 'a Laser', (p.x < l.x1 ? -1 : 1) * 500, -250, pts.indexOf(p), 1.5);
            this.hazCd = 0.8; this.stun = Math.max(this.stun, 0.6);
            g.fx('zap', p.x, p.y); g.sound('zap', p.x, p.y);
            break;
          }
        }
      }
      if (!L.arena) this.raceBits(dt, g);
      g.worldHazards(this, dt);
      if (this.snatched) this.updateSnatch(dt, g);
    }

    // slam impact / fall damage
    let maxHs = 0;
    for (const p of pts) if (p.hs > maxHs && !(p.cn && p.cn.dmg)) maxHs = p.hs; // things that hit you do their own damage
    if (this.slamFall > 0 && maxHs > 420 && this.ko <= 0) {
      this.slamFall = 0;
      this.invuln = 0;
      this.takeDamage(g, 26, this.slammedBy, null, 0, 0, null);
      this.stun = Math.max(this.stun, 1.4);
      g.fx('slam', P.x, P.y + 20);
      g.sound('slam', P.x, P.y);
      g.shakeAt(P.x, P.y, 14);
    } else if (maxHs > 1350 && this.ko <= 0 && !this.snatched) {
      this.takeDamage(g, Math.round((maxHs - 1350) / 14), null, 'a hard landing', 0, 0, null);
      g.sound('land', P.x, P.y, 1);
    }

    // oxygen
    if (this.headUnder && this.ko <= 0) {
      this.oxy -= 8 * dt;
      if (this.oxy <= 0) {
        this.oxy = 0; this.hp -= 22 * dt; this.sinceHurt = 0;
        if (this.hp <= 0) this.knockOut(g, 'Drowning');
      }
    } else {
      if (this.oxy < 40 && !this.headUnder && this.ko <= 0 && g.isMe(this)) g.sound('gasp', P.x, P.y, 0.6);
      this.oxy = Math.min(100, this.oxy + 45 * dt);
    }
    if (this.sinceHurt > 5 && this.hp < MAX_HP && this.ko <= 0 && !L.arena) this.hp = Math.min(MAX_HP, this.hp + 3 * dt);

    // grip stamina
    const hangS = (this.hands[0] && this.hands[0].type !== 'player') || (this.hands[1] && this.hands[1].type !== 'player');
    const holdP = (this.hands[0] && this.hands[0].type === 'player') || (this.hands[1] && this.hands[1].type === 'player');
    let drain = 0;
    if (hangS && this.sinceGround > 0.1) drain += 14;
    if (holdP) drain += 6;
    if (drain > 0) {
      this.stam -= drain * dt;
      if (this.stam <= 0) { this.stam = 0; this.releaseAll(g); this.gripLock = 1.2; if (g.isMe(this)) g.toast('Grip exhausted!'); }
    } else if (this.sinceGround < 0.1 || this.inWater) this.stam = Math.min(100, this.stam + 35 * dt);

    // strikes
    if ((this.punchT > 0 || this.shoveT > 0) && this.ko <= 0) this.checkStrikes(g);

    if (P.y > L.killY && this.ko <= 0) this.knockOut(g, 'the Abyss', null, 1.0);
    g.checkProgress(this);
  }
  checkStrikes(g) {
    const ax = this.input.ax, ay = this.input.ay;
    const handIdx = this.shoveT > 0 ? [LH, RH] : [[LH, RH, HEAD][this.punchHandCur]];
    for (const e of g.others(this)) {
      if (this.hitSet.has(e.id) || e.down) continue;
      let hit = false;
      for (const hi of handIdx) {
        const hand = this.pts[hi];
        for (let j = 0; j < 11 && !hit; j++) {
          const q = e.pts[j];
          if (Math.hypot(q.x - hand.x, q.y - hand.y) < q.r + hand.r + 3) {
            hit = true;
            if (this.shoveT > 0) {
              g.sendEv(e.id, { k: 'push', from: this.id, vx: ax * 780, vy: ay * 400 - 260, dmg: 4, pt: j });
            } else {
              const hv = Math.hypot(hand.x - hand.px, hand.y - hand.py) / DT;
              const dmg = Math.round((j === HEAD ? 13 : 8) * (0.75 + Math.min(hv, 900) / 1600));
              g.sendEv(e.id, { k: 'hit', from: this.id, dmg, vx: ax * 430, vy: ay * 430 - 120, pt: j });
            }
            g.fx('hit', q.x, q.y);
            g.sound('punch', q.x, q.y);
          }
        }
        if (hit) break;
      }
      if (hit) this.hitSet.add(e.id);
    }
    if (g.level.arena) {
      g.hitBlocks(this, handIdx.map(h => this.pts[h]), 15);
      g.strikeBeast(this, 12, b => Math.min(...handIdx.map(h => Math.hypot(b.x - this.pts[h].x, b.y - this.pts[h].y))), this.shoveT > 0 ? 4 : 12, 520);
    }
    // hit an animal: scares it off, or makes it drop whoever it is carrying
    for (let i = -1; i < g.level.critters.length; i++) {
      const c = g.animal(i);
      if (c.st === 5 || this.hitSet.has('c' + i)) continue;
      const q = c.mouth();
      for (const hi of handIdx) {
        const hand = this.pts[hi];
        // the shark only feels it on the nose
        if (Math.min(Math.hypot(q.x - hand.x, q.y - hand.y), i < 0 ? 99 : Math.hypot(c.x - hand.x, c.y - hand.y)) > 34) continue;
        this.hitSet.add('c' + i);
        g.critterMsg({ t: 'cr', k: 'hit', i, id: this.id });
        g.fx('hit', hand.x, hand.y); g.sound('punch', hand.x, hand.y);
        break;
      }
    }
  }

  // ================= damage / events =================
  // pt: which body point was hit. cut: how much harder than usual it is on that arm or leg
  takeDamage(g, dmg, fromId, cause, vx, vy, pt, cut = 1) {
    if (this.ko > 0 || this.finished || this.invuln > 0 || (g.level.arena && !g.fightOn())) return;
    if (g.level.arena) {
      if (this.frozen > 0) { dmg = Math.round(dmg * 1.4); this.frozen = 0; } // hitting someone frozen shatters the ice
      dmg = g.shieldHit(this, dmg);
      if (dmg <= 0) { for (const p of this.pts) p.addVel(vx * 0.15, vy * 0.15, DT); return; }
      if (this.armor) { const k = ARMORS[this.armor.k].kb; vx *= k; vy *= k; dmg = g.armorHit(this, dmg); }
    }
    this.hp -= dmg; this.sinceHurt = 0; this.flash = 0.25;
    if (vx || vy) {
      for (const p of this.pts) p.addVel(vx * 0.5, vy * 0.5, DT);
      if (pt != null && this.pts[pt]) this.pts[pt].addVel(vx * 0.6, vy * 0.6, DT);
    }
    if (dmg >= 18) this.stun = Math.max(this.stun, 0.5);
    if (fromId) { this.lastHitBy = fromId; this.lastHitT = g.time; }
    g.onHurt(this, dmg);
    if (pt != null) this.hurtLimb(g, pt, dmg * cut);
    if (this.hp <= 0) this.knockOut(g, cause, fromId);
  }
  knockOut(g, cause, byId, koTime) {
    if (this.ko > 0) return;
    const arena = g.level.arena; // in a fight you stay down until the next round
    this.hp = 0; this.ko = arena ? 1e9 : koTime || 2.6; this.stun = 0; this.rock = false; this.reviveT = 0; this.canRevive = !koTime && !arena; this.endSnatch(g);
    if (arena) { g.throwWeapon(this, 0); this.wep = this.pow = null; this.frozen = 0; g.fx('blood', this.pts[PELV].x, this.pts[PELV].y); }
    this.releaseAll(g);
    const att = byId || (g.time - this.lastHitT < 5 ? this.lastHitBy : null);
    let text;
    const an = att && att !== this.id ? g.nameOf(att) : null;
    if (cause && cause.startsWith("'s ")) text = `${an || 'Someone'}${cause} got ${this.name}`; // somebody's animal
    else if (an && cause) text = `${an} sent ${this.name} into ${cause}`;
    else if (an) text = `${an} knocked out ${this.name}`;
    else if (cause === 'giving up') text = `${this.name} respawned`;
    else text = `${this.name} was KO'd by ${cause || 'something'}`;
    g.feed(text, this.id, an ? att : null);
    g.sound('ko', this.pts[PELV].x, this.pts[PELV].y);
  }
  revive(g) {
    const who = g.nameOf(this.grabbedBy[0].id);
    Object.assign(this, { ko: 0, hp: 40, invuln: 1.5, reviveT: 0, sinceHurt: 0, oxy: Math.max(this.oxy, 50) });
    g.feed(`${who} revived ${this.name}`);
    g.sound('checkpoint', this.pts[PELV].x, this.pts[PELV].y);
  }
  respawn(g) {
    this.releaseAll(g); this.endSnatch(g);
    for (const gb of this.grabbedBy) g.sendEv(gb.id, { k: 'free', from: this.id });
    this.grabbedBy = [];
    const sp = g.spawnPoint(this);
    this.placeAt(sp.x, sp.y);
    const keep = { cp: this.cp, finished: this.finished, finishTime: this.finishTime, f: 1 };
    this.reset();
    Object.assign(this, keep);
    this.invuln = 1.5;
  }
  handleEvent(ev, g) {
    const pts = this.pts;
    switch (ev.k) {
      case 'hit': {
        if (g.level.arena && g.tryBlock(this, ev)) break;
        const k = g.level.arena && !ev.raw ? 1.25 : 1; // bare fists hit harder in a fight
        this.takeDamage(g, Math.round(ev.dmg * k), ev.from, null, ev.vx * k, ev.vy * k, ev.pt, ev.raw ? 1 : 0.6);
        break;
      }
      case 'shot':
        if (g.level.arena && !g.tryBlock(this, ev)) this.takeDamage(g, Math.round(ev.dmg), ev.from, null, ev.vx, ev.vy, ev.pt);
        break;
      case 'push':
        if (this.ko > 0 || this.finished) { for (const p of pts) p.addVel(ev.vx * 0.5, ev.vy * 0.5, DT); break; }
        for (const p of pts) p.addVel(ev.vx * 0.8, ev.vy * 0.8, DT);
        if (Math.hypot(ev.vx, ev.vy) > 420) this.stun = Math.max(this.stun, 0.35);
        if (ev.dmg) this.takeDamage(g, ev.dmg, ev.from, null, 0, 0, null);
        else { this.lastHitBy = ev.from; this.lastHitT = g.time; }
        break;
      case 'grab':
        if ((this.invuln > 0 || this.blockT > 0) && this.ko <= 0) { g.sendEv(ev.from, { k: 'free', from: this.id }); break; }
        this.grabbedBy = this.grabbedBy.filter(gb => !(gb.id === ev.from && gb.hand === ev.hand));
        this.grabbedBy.push({ id: ev.from, hand: ev.hand, pt: ev.pt });
        this.struggle = 0;
        this.lastHitBy = ev.from; this.lastHitT = g.time;
        break;
      case 'release':
        this.grabbedBy = this.grabbedBy.filter(gb => !(gb.id === ev.from && gb.hand === ev.hand));
        break;
      case 'slam':
        this.grabbedBy = this.grabbedBy.filter(gb => gb.id !== ev.from);
        for (const p of pts) { p.px = p.x - ev.vx * DT; p.py = p.y - ev.vy * DT; }
        this.slamFall = 1.3; this.slammedBy = ev.from; this.stun = Math.max(this.stun, 0.6);
        this.lastHitBy = ev.from; this.lastHitT = g.time;
        break;
      case 'free':
        for (let h = 0; h < 2; h++) {
          const a = this.hands[h];
          if (a && a.type === 'player' && a.id === ev.from) this.hands[h] = null;
        }
        break;
    }
  }
  // which raft we're standing on, or -1
  raftIdx(g) { return this.sinceGround < 0.2 && this.ko <= 0 ? g.level.rafts.findIndex(r => r.s === this.groundSolid) : -1; }
  serialize(g) {
    const a = [];
    for (const p of this.pts) a.push(Math.round(p.x), Math.round(p.y));
    const fl = (this.ko > 0 ? 1 : 0) | (this.finished ? 2 : 0) | (this.invuln > 0 ? 4 : 0) | (this.hands[0] ? 8 : 0) | (this.hands[1] ? 16 : 0) | (this.flash > 0 ? 32 : 0) | (this.rock ? 64 : 0) | (this.blockT > 0 ? 128 : 0) | (this.frozen > 0 ? 256 : 0);
    const m = { t: 'st', id: this.id, p: a, f: this.f, hp: Math.round(this.hp), fl, cp: this.cp, ts: +g.time.toFixed(3) };
    if (g.level.arena) { m.rn = g.fight.n; if (this.wep) { m.w = this.wep.w + 1; m.aa = +weaponAngle(this).toFixed(2); } if (this.pow) m.pw = this.pow.k + 1; if (this.armor) { m.ar = Math.ceil(this.armor.hp); m.ak = this.armor.k; } }
    if (this.lost) m.lo = this.lost;
    const ri = this.raftIdx(g);
    if (ri >= 0) m.rd = [ri, Math.round(this.pts[PELV].x - g.level.rafts[ri].s.x)];
    return m;
  }
}
