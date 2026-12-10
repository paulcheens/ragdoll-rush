'use strict';
// ---------- fight mode animals: fired from the Animal Gun, or living in an arena (added on to Game and Renderer) ----------
// The host moves them and sends where they are. Each player's own computer decides when they got bitten.
// sp: speed, dash: attack speed, see: how close before it attacks, wind: warning before it does, rest: pause after,
// hold: seconds it keeps hold of you, (mx, my): where the mouth is, br: how wide it bites, only: just hurts while attacking
const BEASTS = [
  { kind: 'shark', name: 'Shark', a: 'a Shark', fly: true, hp: 75, r: 20, sp: 270, dash: 660, see: 230, wind: 0.32, rest: 1, dmg: 14, hold: 1.7, mx: 50, my: 0, br: 18 },
  { kind: 'rhino', name: 'Rhino', a: 'a Rhino', ram: true, only: true, hp: 130, r: 30, sp: 190, dash: 640, see: 460, wind: 0.5, rest: 0.8, dmg: 28, kb: 1150, mx: 50, my: 0, br: 30 },
  { kind: 'snake', name: 'Snake', a: 'a Snake', hp: 40, r: 9, sp: 330, dash: 620, see: 150, wind: 0.2, rest: 0.9, dmg: 8, hold: 2, mx: 8, my: -4, br: 15 },
  { kind: 'wolf', name: 'Wolf', a: 'a Wolf', hp: 60, r: 18, sp: 340, dash: 620, see: 190, wind: 0.25, rest: 0.9, dmg: 10, hold: 1.5, mx: 36, my: -12, br: 17 },
  { kind: 'bear', name: 'Polar Bear', a: 'a Polar Bear', only: true, hp: 140, r: 28, sp: 230, dash: 420, see: 140, wind: 0.35, rest: 0.7, dmg: 28, kb: 950, mx: 44, my: -14, br: 30 },
  { kind: 'gator', name: 'Alligator', a: 'an Alligator', hp: 90, r: 14, sp: 240, dash: 580, see: 180, wind: 0.25, rest: 1, dmg: 12, hold: 1.9, mx: 46, my: -2, br: 18 },
  { kind: 'piranha', name: 'Piranhas', a: 'Piranhas', swarm: true, hp: 60, r: 18, sp: 235, dmg: 5, mx: 0, my: 0, br: 34 }
];
const BEAST_IX = {}; BEASTS.forEach((b, i) => { BEAST_IX[b.kind] = i; });
const GUN_BEASTS = 6, PET_LIFE = 15, PET_MAX = 6;
Object.assign(SHAKE, { wolf: [16, 26, 11], snake: [6, 34, 13] });
BITERS.add('wolf');

// state: 0 roam, 1 hunt, 2 about to attack, 3 attack, 4 holding someone, 5 resting, 6 stunned, 7 just fired, 8 about to leap out of the water
class Beast {
  constructor(id, ki, x, y, o = {}) {
    this.id = id; this.ki = ki; this.K = BEASTS[ki]; this.p = new Pt(x, y, this.K.r, 1); this.hp = this.K.hp;
    Object.assign(this, {
      from: null, zone: null, wild: null, vx: 0, vy: 0, a: 0, f: 1, st: 0, timer: 0, cd: 0.6, who: null, age: 0, base: 0,
      floor: 1, leapCd: 0, hazT: 0, portT: 0, ghost: 0, stuck: 0, hurtN: 0, wall: 0, air: false, dead: false, fs: null, trail: [], wx: x, wy: y
    }, o);
  }
  get x() { return this.p.x; }
  get y() { return this.p.y; }
  get biting() { return this.K.swarm ? this.st === 1 : this.st === 3 || this.st === 7 || (this.st === 1 && !this.K.only); }
  mouth() {
    const c = Math.cos(this.a), s = Math.sin(this.a), mx = this.K.mx * this.f, my = this.K.my;
    return { x: this.p.x + c * mx - s * my, y: this.p.y + s * mx + c * my };
  }
  set(st, t) { this.st = st; this.timer = t; }
  rest(t) { this.set(5, t); this.cd = Math.max(this.cd, t + 0.3); }
  // ----- host only from here on -----
  // it keeps after its prey, but goes for anyone who comes a lot closer. It never turns on whoever fired it.
  pick(g) {
    this.who = this.st === 7 || this.st === 2 ? this.who : this.choose(g);
    const e = this.who != null && g.entity(this.who);
    return e && !e.down && g.fightOn() ? e : null;
  }
  choose(g) {
    let best = null, bd = 1e9;
    for (const e of g.entList) {
      if (!(e.local || e.has) || e.down || e.id === this.from || !g.fightOn()) continue;
      const P = e.pts[PELV]; let d = Math.hypot(P.x - this.p.x, P.y - this.p.y);
      if (P.y > g.level.killY + 60 || Math.abs(P.x) > 1000 || (powerOf(e) === 'Ghost' && d > 150)) continue;
      if (e.id === this.who) d *= 0.45;
      if (d < bd) { bd = d; best = e.id; }
    }
    return best;
  }
  hurt(dmg, vx = 0, vy = 0) {
    this.hp -= dmg;
    const k = this.K.r > 25 ? 0.35 : 0.7;
    this.vx += vx * k; this.vy += vy * k;
    if (this.st === 4 && (this.hurtN += dmg) >= 22) this.rest(1.2); // makes it let go
    if (this.hp <= 0) this.dead = true;
  }
  onMsg(m) {
    switch (m.k) {
      case 'hit': this.hurt(m.dmg || 0, m.vx, m.vy); break;
      case 'bite': if (this.st !== 4 && this.st !== 6 && this.K.hold) { this.set(4, this.K.hold); this.who = m.by; this.hurtN = 0; this.base = this.a; } break;
      case 'free': if (this.st === 4 && this.who === m.by) this.rest(1.4); break;
      case 'bit': if (!this.K.swarm && this.st !== 4) this.rest(this.K.rest); break;
    }
  }
  update(dt, g) {
    this.timer -= dt; this.cd -= dt; this.leapCd -= dt; this.hazT -= dt; this.ghost -= dt; this.age += dt;
    if (this.st === 4) { const e = g.entity(this.who); if (!e || e.down || this.timer <= 0) this.rest(1.2); }
    else if ((this.st === 5 || this.st === 6) && this.timer <= 0) this.set(1, 0);
    if (this.zone) this.swim(dt, g); else if (this.K.fly) this.fly(dt, g); else this.walk(dt, g);
    const p = this.p;
    if (g.time > this.portT) for (const o of g.level.portals) {
      const go = g.portalFrom(o, p.x, p.y);
      if (go) { p.x += go.x; p.y += go.y; this.portT = g.time + 0.8; break; }
    }
    if (p.y > g.level.killY + (this.zone ? 0 : 40) || Math.abs(p.x) > 1100 || !isFinite(p.x + p.y)) this.dead = true;
    if (this.from && this.age > PET_LIFE && this.st !== 4) this.dead = true;
  }
  // move, bumping into things unless it is passing through them
  move(dt, g, ghost) {
    const p = this.p, sp = Math.hypot(this.vx, this.vy);
    if (sp > 1500) { this.vx *= 1500 / sp; this.vy *= 1500 / sp; }
    p.px = p.x; p.py = p.y; p.x += this.vx * dt; p.y += this.vy * dt; p.cn = null; this.fs = null; this.wall = 0;
    if (ghost) return;
    for (const s of g.level.solids) {
      if (!s.active || !collidePt(p, s, dt)) continue;
      if (s.kill) { this.dead = true; return; }
      if (s.dmg && !s.crushing && this.hazT <= 0) { this.hazT = 0.7; this.hurt(s.dmg, p.cnx * 700, -400); }
      if (p.cny < -0.55) {
        this.floor = 0; this.fs = s; if (this.vy > 0) this.vy = 0;
        if (s.crumble && g.time - s.cr > 4.3) g.triggerCrumble(s);
        if (s.launch) { this.vy = -s.launch; this.floor = 1; }
      } else if (p.cny > 0.55) { if (this.vy < 0) this.vy = 0; } else if (this.vx * p.cnx < 0) { if (this.K.ram && this.st === 3 && s.hp > 0) g.crack(s, 80, this.from || ''); this.wall = Math.abs(this.vx); this.vx = 0; }
    }
    if (this.fs) p.x += this.fs.vx * dt;
  }
  // jump so as to land on something (dx, dy) away
  leap(dx, dy, G) {
    const T = clamp(Math.abs(dx) / 560, 0.55, 1);
    this.vx = dx / T; this.vy = Math.max(-1300, (dy - 20) / T - 0.5 * G * T); this.leapCd = 1.1; this.floor = 1;
  }
  // ---- on foot: rhino, snake, wolf, bear, alligator ----
  walk(dt, g) {
    const K = this.K, p = this.p, L = g.level, wet = L.inWater(p.x, p.y), G = GRAV * 0.8 * (L.grav || 1);
    this.floor += dt;
    const onF = this.floor < 0.06, e = this.st === 4 || this.st === 6 ? null : this.pick(g), P = e && e.pts[PELV];
    const dx = P ? P.x - p.x : 0, dy = P ? P.y - p.y : 0, d = Math.hypot(dx, dy) || 1;
    let want = 0; // speed along the ground; null leaves it alone
    if (this.st === 7) { want = null; if ((onF && this.age > 0.15) || wet || this.timer <= 0) this.set(1, 0); }
    else if (this.st === 2) {
      if (P) this.f = dx < 0 ? -1 : 1;
      want = K.ram ? -this.f * 60 : 0;
      if (this.timer <= 0) {
        if (K.ram) this.set(3, 0.95);
        else {
          this.set(3, 0.5);
          if (wet) { this.vx = dx / d * K.dash; this.vy = dy / d * K.dash; }
          else { this.vx = clamp(dx / 0.38, -K.dash, K.dash); this.vy = clamp(dy / 0.38 - 0.19 * G, -760, -130); this.floor = 1; }
          want = null;
        }
      }
    } else if (this.st === 3) {
      want = K.ram ? this.f * K.dash : null;
      if (K.ram && this.wall > 260) { this.set(6, 0.9); this.cd = 2.2; g.fx('slam', p.x + this.f * 30, p.y + 20); g.sound('slam', p.x, p.y, 0.7); g.shakeAt(p.x, p.y, 7); want = 0; } // ran into a wall
      else if (this.timer <= 0) this.rest(K.rest);
    } else if (this.st <= 1) {
      if (P) {
        this.st = 1; if (Math.abs(dx) > 6) this.f = dx < 0 ? -1 : 1;
        want = this.f * K.sp;
        this.stuck += dt; // can't get there: leap straight through whatever is in the way
        if (this.stuck > 2 && onF && d < 900) { this.stuck = 0; this.leap(dx, dy, G); this.ghost = clamp(Math.abs(dx) / 560, 0.55, 1) * 0.9; want = null; }
        else if (d < K.see && Math.abs(dy) < (K.ram ? 70 : 110) && this.cd <= 0 && (onF || wet)) { this.set(2, K.wind); this.stuck = 0; }
        else if (onF) want = this.path(L, dx, dy, G, want);
      } else {
        this.st = 0; want = this.f * K.sp * 0.3;
        if (onF && (L.solidAt(p.x + this.f * (K.r + 12), p.y - 6) || floorBelow(L, p.x + this.f * (K.r + 20), p.y, 80) == null)) { this.f *= -1; want = 0; }
      }
    }
    if (wet && this.st !== 3) {
      const go = P && this.st <= 1;
      this.vx += ((go ? dx / d * K.sp * 0.8 : 0) - this.vx) * 3 * dt; this.vy += ((go ? dy / d * K.sp * 0.8 : -80) - this.vy) * 3 * dt;
      if (go && dy < -40 && this.leapCd <= 0 && !L.inWater(p.x, p.y - K.r - 14)) this.leap(dx, dy, G);
    } else {
      if (want != null) this.vx += (want - this.vx) * (onF ? 0.14 : 0.012);
      if (!wet) this.vy += G * dt;
    }
    this.move(dt, g, this.ghost > 0);
  }
  // hop over walls, leap across gaps and up to higher ground; stop at the edge of anything too wide
  path(L, dx, dy, G, want) {
    const p = this.p, r = this.K.r, f = this.f, gap = floorBelow(L, p.x + f * (r + 26), p.y, 260) == null;
    if (this.leapCd <= 0) {
      if (L.solidAt(p.x + f * (r + 12), p.y - 6)) { this.vy = -740; this.leapCd = 0.5; this.floor = 1; return want; }
      if (((dy < -95 && Math.abs(dx) < 340) || (gap && Math.abs(dx) > r + 20)) && Math.abs(dx) < 700) { this.leap(dx, dy, G); return null; }
    }
    return gap ? 0 : want;
  }
  // ---- the shark swims through the air ----
  fly(dt, g) {
    const K = this.K, p = this.p, e = this.st === 4 || this.st === 6 ? null : this.pick(g), P = e && e.pts[NECK];
    const dx = P ? P.x - p.x : 0, dy = P ? P.y - p.y : 0, to = Math.atan2(dy, dx);
    let sp = K.sp, turn = 3.2, des = P ? to : this.a + 1;
    switch (this.st) {
      case 7: sp = 800; turn = 0; if (this.timer <= 0) this.set(1, 0); break;
      case 4: sp = 45; turn = 0; this.a = this.base + Math.sin(this.timer * 22) * 0.4; break;
      case 2: sp = 30; turn = 6; if (this.timer <= 0) this.set(3, 0.5); break;
      case 3: sp = K.dash; turn = 0.5; if (this.timer <= 0) this.rest(K.rest); break;
      case 5: sp = 130; turn = 1.5; des = this.a + 1; break;
      case 6: sp = 0; turn = 0; break;
      default:
        this.st = P ? 1 : 0; if (!P) { sp = 120; turn = 1; }
        else if (this.cd <= 0 && Math.hypot(dx, dy) < K.see && Math.abs(angDiff(this.a, to)) < 0.6) this.set(2, K.wind);
    }
    this.a += clamp(angDiff(this.a, des), -turn * dt, turn * dt);
    this.vx += (Math.cos(this.a) * sp - this.vx) * 7 * dt; this.vy += (Math.sin(this.a) * sp - this.vy) * 7 * dt;
    const ox = p.x, oy = p.y;
    this.move(dt, g, this.ghost > 0);
    // stuck behind something for a while: slip through it
    if (this.st === 1 && Math.hypot(p.x - ox, p.y - oy) < sp * dt * 0.35) { if ((this.stuck += dt) > 0.5) { this.stuck = 0; this.ghost = 0.9; } } else this.stuck = Math.max(0, this.stuck - dt);
    p.y = clamp(p.y, -420, Math.min(420, g.level.killY - 50)); p.x = clamp(p.x, -720, 720);
  }
  // ---- lives in the water: shark, alligator, piranhas ----
  prey(g) {
    const w = this.zone, p = this.p, K = this.K, L = g.level; let best = null, bd = 720;
    if (g.fightOn()) for (const e of g.entList) {
      if (!(e.local || e.has) || e.down) continue;
      const P = e.pts[PELV]; if (P.x < w.x1 - 20 || P.x > w.x2 + 20) continue;
      const wet = L.inWater(P.x, P.y + 8);
      // dry land: only worth a leap if they are just above the surface
      if (!wet && (this.K.swarm || this.cd > 0 || P.y > w.y1 || P.y < w.y1 - 190)) continue;
      // where to come up: right under them, or close beside them
      let lx = P.x;
      if (!wet) { const o = [0, 70, -70, 105, -105].find(o => !L.solids.some(s => s.active && s.kind === 'rock' && !s.pose && s.contains(P.x + o, w.y1 + 46, K.r + 10))); if (o == null) continue; lx += o; }
      const d = wet ? Math.hypot(P.x - p.x, P.y - p.y) : Math.abs(lx - p.x) * 1.4 + 120;
      if (d < bd) { bd = d; best = { P, wet, id: e.id, lx }; }
    }
    if (this.st !== 4) this.who = best ? best.id : null;
    return best;
  }
  swim(dt, g) {
    const K = this.K, p = this.p, w = this.zone;
    let tx = 0, ty = 0, ghost = false, steer = 4;
    if (this.air || p.y < w.y1 + 4) { // out of the water
      ghost = true; steer = 0; this.vy += 1500 * dt; this.vx *= 0.995;
      if (this.air && this.vy < 0) for (const s of g.level.solids) if (s.kind === 'floe' && s.active && s.contains(this.mouth().x, this.mouth().y, 14)) g.crack(s, 999, '');
      if (this.air && this.vy > 0 && p.y > w.y1 + 30) { this.air = false; g.fx('splash', p.x, w.y1, 2); if (this.st !== 4) this.rest(1.2); this.cd = rand(2.6, 4.2); }
    } else if (this.st === 4) { tx = Math.cos(this.base) * 40; ty = 55; }
    else if (this.st === 8) {
      const e = g.entity(this.who);
      ty = (w.y1 + 46 - p.y) * 4;
      if (this.timer <= 0) {
        const up = e ? p.y - e.pts[PELV].y : 120;
        this.air = true; this.set(3, 3); this.vy = -Math.min(960, Math.sqrt(3000 * Math.max(70, up + 45))); this.vx = e ? clamp((e.pts[PELV].x - p.x) * 1.6, -190, 190) : 0;
        g.fx('splash', p.x, w.y1, 2); g.sound('bite', p.x, p.y);
        steer = 0;
      }
    } else if (this.st === 3) { steer = 0; if (this.timer <= 0) this.rest(K.rest); }
    else {
      const q = this.prey(g);
      if (this.st === 5 || this.st === 6) { tx = this.st === 5 ? -Math.cos(this.a) * 60 : 0; ty = this.st === 5 ? 40 : 0; }
      else if (q) {
        const dx = q.P.x - p.x, dy = q.P.y - p.y, d = Math.hypot(dx, dy) || 1;
        if (q.wet) {
          if (this.st === 2) { if (this.timer <= 0) { this.set(3, 0.4); this.vx = dx / d * K.dash; this.vy = dy / d * K.dash; steer = 0; } }
          else {
            this.st = 1; tx = dx / d * K.sp * 0.9; ty = dy / d * K.sp * 0.9;
            if (!K.swarm && d < 170 && this.cd <= 0) this.set(2, 0.28);
          }
        } else {
          const dx = q.lx - p.x; this.st = 1; tx = clamp(dx * 4, -K.sp, K.sp); ty = (w.y1 + 46 - p.y) * 4;
          if (Math.abs(dx) < 28 && Math.abs(w.y1 + 46 - p.y) < 40) this.set(8, 0.8);
        }
      } else {
        this.st = 0;
        if (Math.hypot(this.wx - p.x, this.wy - p.y) < 50 || this.timer <= 0) { this.wx = rand(w.x1 + 80, w.x2 - 80); this.wy = rand(w.y1 + 40, w.y2 - 40); this.timer = 5; }
        const d = Math.hypot(this.wx - p.x, this.wy - p.y) || 1; tx = (this.wx - p.x) / d * 90; ty = (this.wy - p.y) / d * 70;
      }
    }
    if (steer) { this.vx += (tx - this.vx) * steer * dt; this.vy += (ty - this.vy) * steer * dt; }
    if (this.st === 4) this.a = this.base + Math.sin(this.timer * 22) * 0.45;
    else if (this.st === 8) this.a += angDiff(this.a, -Math.PI / 2) * 0.06;
    else if (this.st !== 5 && Math.hypot(this.vx, this.vy) > 25) this.a += angDiff(this.a, Math.atan2(this.vy, this.vx)) * 0.1;
    this.move(dt, g, ghost);
    p.x = clamp(p.x, w.x1 + 30, w.x2 - 30);
    if (!ghost) p.y = clamp(p.y, w.y1 + 5, w.y2 - K.r);
  }
  pack() { return [this.id, this.ki, Math.round(this.p.x), Math.round(this.p.y), +this.a.toFixed(2), this.f, this.st, this.who || 0, this.from || 0, Math.round(this.hp)]; }
}

Object.assign(Game.prototype, {
  beast(id) { return this.beasts.find(b => b.id === id); },
  // tell the host something happened to an animal
  beastMsg(m) { m.t = 'bm'; m.rn = this.fight.n; if (this.isHost) this.onBeastMsg(m); else this.net.sendHost(m); },
  onBeastMsg(m) { const b = this.fight && m.rn === this.fight.n && this.beast(m.id); if (b) b.onMsg(m); },
  // bc messages about animals
  applyBeast(m) {
    const K = BEASTS[m.ki]; if (!K) return;
    if (m.k === 'beastout') { this.spawnFx('blood', m.x, m.y); this.spawnFx('slam', m.x, m.y); this.sound('ko', m.x, m.y); return; }
    if (m.k !== 'beast') return;
    const o = this.ents.get(m.from); if (o) o.kickT = this.time;
    this.spawnFx('flash', m.x, m.y, m.a); this.sound('shotbig', m.x, m.y); this.sound('bite', m.x, m.y);
    this.toast(`${this.nameOf(m.from)} let a ${K.name} loose`);
    if (!this.isHost) return;
    const c = Math.cos(m.a), s = Math.sin(m.a), b = new Beast(m.id, m.ki, m.x, m.y, { from: m.from, st: 7, timer: K.fly ? 0.3 : 0.9, f: c < 0 ? -1 : 1, vx: c * 820, vy: s * 820 - (K.fly ? 0 : 120) });
    if (K.fly) { b.f = 1; b.a = m.a; }
    // whoever the gun was pointing at is the prey
    let bd = 1e9;
    for (const e of this.entList) {
      if (e.id === m.from || e.down || !(e.local || e.has)) continue;
      const P = e.pts[PELV], dx = P.x - m.x, dy = P.y - m.y, d = Math.abs(angDiff(m.a, Math.atan2(dy, dx))) * 600 + Math.hypot(dx, dy) * 0.4;
      if (d < bd) { bd = d; b.who = e.id; }
    }
    this.beasts.push(b);
    const pets = this.beasts.filter(q => q.from); if (pets.length > PET_MAX) pets[0].dead = true;
  },
  fireBeast(p, x, y, a) { this.fightBc({ k: 'beast', id: p.id + ':b' + (++this.rockN), ki: Math.random() * GUN_BEASTS | 0, from: p.id, x: Math.round(x), y: Math.round(y), a: +a.toFixed(3) }); },

  // ================= every physics step =================
  stepBeasts(dt) {
    const L = this.level, T = this.time - this.fight.rs;
    if (this.isHost) {
      for (const w of L.wild) if (!w.out && T >= w.at) {
        w.out = true;
        this.beasts.push(new Beast('w' + this.fight.n + '.' + (++this.rockN), BEAST_IX[w.kind], w.x, w.y, { zone: w.zone || null, wild: w, cd: 1.5, f: !w.zone && w.x > 0 ? -1 : 1, a: w.zone && w.x > 0 ? Math.PI : 0 }));
      }
      for (const b of this.beasts) {
        b.update(dt, this);
        if (!b.dead) continue;
        if (Math.abs(b.y) < 700) this.fightBc({ k: 'beastout', ki: b.ki, x: Math.round(b.x), y: Math.round(b.y) });
        if (b.wild && L.killY === ARENA_KILL) { b.wild.out = false; b.wild.at = T + 9; } // another one turns up later
      }
      if (this.beasts.some(b => b.dead)) this.beasts = this.beasts.filter(b => !b.dead);
    }
    for (const b of this.beasts) if (b.K.kind === 'snake') {
      const t = b.trail, q = t[0];
      if (!q || Math.hypot(q[0] - b.x, q[1] - b.y) > 5) { t.unshift([b.x, b.y]); if (t.length > 20) t.length = 20; }
    }
    for (const p of this.locals) {
      if (p.ko > 0) continue;
      const w = p.inWater && L.waterAt(p.pts[PELV].x);
      if (w && w.cold && this.fightOn()) { p.hp -= 7 * dt; p.sinceHurt = 0; if (p.hp <= 0) { p.knockOut(this, 'the Cold'); continue; } }
      if (this.beasts.length && this.fightOn()) this.beastTouch(p);
    }
  },
  // did an animal get one of our players?
  beastTouch(p) {
    const P = p.pts[PELV], bitT = p.bitT || (p.bitT = new Map());
    for (const b of this.beasts) {
      if (p.ko > 0 || p.invuln > 0) return;
      if (b.from === p.id || !b.biting || (bitT.get(b.id) || 0) > this.time) continue;
      const K = b.K, m = b.mouth();
      if (Math.abs(m.x - P.x) > 120 || Math.abs(m.y - P.y) > 120) continue;
      const j = nearestPt(p.pts, K.br, q => Math.hypot(q.x - m.x, q.y - m.y));
      if (j < 0 || p.snatched) continue;
      bitT.set(b.id, this.time + (K.swarm ? 0.3 : 1));
      const s = P.x < b.x ? -1 : 1, kb = K.kb || 320, cause = b.from ? `'s ${K.name}` : K.a;
      if (p.blockT > 0 && !K.swarm) { // blocking throws it back
        const N = p.pts[NECK];
        this.fightBc({ k: 'block', x: Math.round(N.x + p.input.ax * 34), y: Math.round(N.y + p.input.ay * 34) });
        p.blockCd = Math.min(p.blockCd, 0.2);
        this.beastMsg({ k: 'bit', id: b.id }); this.beastMsg({ k: 'hit', id: b.id, dmg: 10, vx: -s * 900, vy: -300 });
      } else if (K.hold && p.snatchCd <= 0 && powerOf(p) !== 'Shield') p.snatchBy(this, { b: b.id, kind: K.kind, from: b.from }, K.dmg, cause);
      else {
        p.takeDamage(this, K.dmg, b.from || null, cause, K.swarm ? 0 : s * kb, K.swarm ? 0 : -kb * 0.4, j, K.swarm ? 1.6 : 1);
        this.fx(K.swarm ? 'blood' : 'hit', m.x, m.y); this.sound(K.ram ? 'slam' : 'bite', m.x, m.y, K.swarm ? 0.5 : 1);
        if (!K.swarm) this.beastMsg({ k: 'bit', id: b.id, by: p.id });
      }
    }
  },
  // ---- players hitting animals ----
  // first animal (that isn't one of `from`'s own) within reach; dist(b) is the distance to its middle
  beastNear(from, pad, dist) { return this.beasts.find(b => (!b.from || b.from !== from) && dist(b) < b.K.r * 1.2 + pad); },
  strikeBeast(p, pad, dist, dmg, kb) {
    for (const b of this.beasts) {
      if ((b.from && b.from === p.id) || p.hitSet.has('B' + b.id) || dist(b) > b.K.r * 1.2 + pad) continue;
      p.hitSet.add('B' + b.id);
      this.beastMsg({ k: 'hit', id: b.id, dmg, vx: Math.round(p.input.ax * kb), vy: Math.round(p.input.ay * kb - 120) });
      this.fx('hit', b.x, b.y); this.sound('punch', b.x, b.y);
    }
  },
  bulletBeast(b, W, r) {
    const q = this.beastNear(b.from, r, o => b.hits && b.hits.has(o.id) ? 1e9 : Math.min(Math.hypot(o.x - b.x, o.y - b.y), Math.hypot(o.mouth().x - b.x, o.mouth().y - b.y) + 8));
    if (!q) return false;
    if (W.boom) { this.bulletEnd(b, W, true); return true; }
    if (W.pierce) (b.hits || (b.hits = new Set())).add(q.id); else b.gone = true;
    const sp = Math.hypot(b.vx, b.vy) || 1;
    this.fightBc({ k: 'bhit', n: W.pierce ? '' : b.n, x: Math.round(b.x), y: Math.round(b.y) });
    this.beastMsg({ k: 'hit', id: q.id, dmg: W.dmg, vx: Math.round(b.vx / sp * W.kb * 0.6), vy: Math.round(b.vy / sp * W.kb * 0.6) });
    return true;
  },
  boomBeasts(m, W) {
    for (const b of this.beasts.slice()) {
      const d = Math.max(0, Math.hypot(b.x - m.x, b.y - m.y) - b.K.r);
      if (d > W.boom || (b.from && b.from === m.from)) continue;
      this.beastMsg({ k: 'hit', id: b.id, dmg: Math.round(W.dmg * (1 - d / W.boom * 0.6)), vx: Math.sign(b.x - m.x) * 600, vy: -350 });
    }
  },

  // ================= network =================
  packBeasts() { return { t: 'bs', rn: this.fight.n, ts: +this.time.toFixed(3), b: this.beasts.map(b => b.pack()) }; },
  // friends' screens: animals are drawn a moment in the past, between two updates from the host
  updateBeasts(rt) {
    if (this.isHost || !this.level.arena) return;
    const S = this.beastSnaps; if (!S.length) return;
    let i = S.length - 1; while (i > 0 && S[i].ts > rt) i--;
    const a = S[i], n = S[i + 1], k = n ? clamp((rt - a.ts) / ((n.ts - a.ts) || 1), 0, 1) : 0;
    this.beasts = a.b.map(v => {
      const b = this.beast(v[0]) || new Beast(v[0], v[1], v[2], v[3]), u = n && n.b.find(o => o[0] === v[0]) || v, far = Math.hypot(u[2] - v[2], u[3] - v[3]) > 220;
      b.p.setPos(far ? v[2] : lerp(v[2], u[2], k), far ? v[3] : lerp(v[3], u[3], k));
      b.a = v[4] + angDiff(v[4], u[4]) * k; b.f = v[5]; b.st = v[6]; b.who = v[7] || null; b.from = v[8] || null; b.hp = v[9];
      return b;
    });
  },

  // ================= weather, tides and falling ice: the same on every screen =================
  stepNature() {
    const L = this.level, T = Math.max(0, this.time - L.t0);
    for (const w of L.waters) if (w.tide) w.y1 = w.tide(T);
    if (L.gust) L.winds[0].fx = L.gust(T);
    for (const s of L.icicles) {
      const u = s.cycle(this.time), was = s.active;
      s.active = u > 0.5 && !(s.y >= s.land - 1);
      if (was && !s.active && s.y >= s.land - 1) { this.spawnFx('debris', s.x, s.y + 30, 7); this.sound('crumble', s.x, s.y, 0.7); }
    }
    for (const o of L.balls) {
      const n = Math.floor((this.time - L.t0 - o.off) / o.period);
      for (let j = Math.max(0, n - 2); j <= n; j++) {
        const q = o.at(this.time - L.t0 - o.off - j * o.period);
        if (q) L.dyn.push(new Solid({ type: 'circle', r: q.r, x: q.x, y: q.y, vx: q.vx, vy: q.vy || 0, kind: 'snowball', dmg: 22, kb: 800, grip: false, name: 'a Snowball', fric: 0.3, spin: q.spin }));
      }
    }
  }
});

// ---------- drawing ----------
Object.assign(Renderer.prototype, {
  // a leg from (x, y) down to the ground, swinging as it walks
  leg(x, y, gy, w, k) { this.seg(x, y, x + k, gy, C.animal, w); },
  drawBeasts() {
    const g = this.g, c = this.ctx, marked = new Set();
    if (g.phase === 'fight' && g.time < g.fight.rs - 0.85) return;
    for (const b of g.beasts) {
      const K = b.K;
      if (b.st === 8 && b.zoneY(g) != null) { const y = b.zoneY(g); c.setLineDash([6, 6]); this.seg(b.x, y, b.x, y - 150, C.danger, 2); c.setLineDash([]); }
      c.save();
      if (K.kind === 'snake') this.drawSnake(b);
      else {
        c.translate(b.x, b.y); c.rotate(b.a + (b.st === 7 && !K.fly ? this.t * 9 : 0));
        if (Math.cos(b.a) < 0) c.scale(1, -1);
        c.scale(b.f, 1);
        this['draw_' + K.kind](b, b.x * 0.07, b.st === 3 || b.st === 4 || b.st === 7 ? 1 : 0);
      }
      c.restore();
      // who sent it, how hurt it is, and who it is after
      const top = b.y - K.r - 26, o = b.from && g.ents.get(b.from);
      if (o) { this.circle(b.x, top - 8, 5, '#000'); this.circle(b.x, top - 8, 4, o.color); }
      if (b.hp < K.hp) { c.fillStyle = '#000'; c.fillRect(b.x - 21, top, 42, 5); c.fillStyle = '#ccc'; c.fillRect(b.x - 20, top + 1, 40 * clamp(b.hp / K.hp, 0, 1), 3); }
      if (b.from && b.who && b.st !== 4) marked.add(b.who);
    }
    for (const id of marked) { const e = g.ents.get(id); if (!e || e.down) continue; const H = e.pts[HEAD], y = H.y - 50 + Math.sin(this.t * 8) * 3; this.poly([[H.x - 8, y - 9], [H.x + 8, y - 9], [H.x, y + 2]], C.danger); }
  },
  draw_shark(b, k, open) { this.ctx.scale(0.74, 0.74); this.sharkShape(this.t * (b.st === 3 ? 18 : 9), b.st === 4 ? 0.3 : open); },
  draw_gator(b, k, open) { this.ctx.scale(0.9, 0.9); if (!b.a) for (const x of [-22, 10]) this.seg(x, 4, x + Math.sin(k * 2 + x) * 6, 16, C.animal, 5); this.gatorShape(C.animal, b.st === 4 ? 0.25 : open, Math.sin(this.t * 10) * 8); },
  draw_rhino(b, k, open) {
    const A = C.animal, w = b.st === 3 ? 13 : 8, dip = b.st === 2 ? 5 : open ? 7 : 0;
    this.leg(-36, 8, 30, 12, Math.sin(k) * w); this.leg(24, 8, 30, 12, -Math.sin(k) * w); this.leg(-24, 8, 30, 12, -Math.sin(k) * w); this.leg(36, 8, 30, 12, Math.sin(k) * w);
    this.seg(-50, -8, -62, 8, A, 3);
    this.poly([[-54, -4], [-46, -24], [-22, -31], [8, -32], [28, -25], [44, -22 + dip], [60, -12 + dip], [70, -2 + dip], [69, 9 + dip], [56, 13 + dip], [38, 12], [20, 18], [-32, 18], [-50, 10]], A);
    this.poly([[30, -24], [28, -39], [40, -24 + dip]], A);
    this.poly([[58, -11 + dip], [84, -38 + dip * 2], [71, -1 + dip]], '#fff'); this.poly([[46, -19 + dip], [55, -33 + dip], [57, -13 + dip]], '#fff');
    this.circle(50, -8 + dip, 2.2, b.st >= 2 && b.st <= 3 ? C.danger : '#000'); this.seg(22, -20, 18, 8, '#777', 2);
  },
  draw_wolf(b, k, open) {
    const A = C.animal, w = 9;
    for (const [x, s] of [[-19, 1], [-13, -1], [12, -1], [18, 1]]) this.leg(x, -2, 18, 4.5, Math.sin(k * 1.6) * w * s);
    this.poly([[-22, -10], [-40, -18], [-46, -10], [-24, -2]], A);
    this.poly([[-27, -9], [-4, -13], [18, -17], [25, -5], [18, 7], [2, 2], [-22, 5]], A);
    this.poly([[12, -14], [20, -26], [23, -36], [29, -25], [45, -17], [45, -12], [28, -8], [18, -2]], A);
    this.poly([[26, -9], [43, -10 + open * 6], [40, -6 + open * 6], [24, -3]], A);
    if (open) for (const x of [32, 37, 42]) this.poly([[x - 2, -13], [x + 2, -13], [x, -8]], '#fff');
    this.circle(29, -20, 1.8, b.st >= 1 && b.st <= 4 ? C.danger : '#000');
  },
  draw_bear(b, k, open) {
    const A = '#c4c4c4', w = 9, L = (x, s) => this.seg(x, 4, x + Math.sin(k) * w * s, 28, A, 14);
    L(-28, 1); L(20, -1); L(-16, -1); if (!open) L(32, 1);
    this.poly([[-45, 0], [-38, -24], [-12, -35], [18, -32], [34, -22], [36, 8], [10, 16], [-36, 14]], A);
    this.circle(32, -42, 6, A); this.circle(43, -41, 5, A);
    this.poly([[18, -32], [32, -42], [46, -40], [63, -28], [63, -19], [46, -13], [24, -10]], A);
    this.circle(62, -24, 3.4, '#000'); this.circle(46, -31, 2, b.st >= 1 && b.st <= 3 ? C.danger : '#000');
    if (open) { this.seg(26, -12, 50, -30, A, 14); for (const y of [-38, -31, -24]) this.seg(54, y + 2, 63, y, '#fff', 2.5); }
    this.poly([[46, -17], [60, -17 + open * 6], [56, -12 + open * 6], [42, -11]], A);
  },
  draw_piranha(b) {
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + this.t * (b.st === 1 ? 5 : 1.6), r = 10 + i % 3 * 10, x = Math.cos(a) * r, y = Math.sin(a * 1.3) * r * 0.8, d = b.st === 1 ? 1 : -Math.sin(a) < 0 ? -1 : 1;
      this.poly([[x + 12 * d, y], [x, y - 7], [x - 8 * d, y], [x - 16 * d, y - 6], [x - 16 * d, y + 6], [x - 8 * d, y], [x, y + 7]], C.animal); this.circle(x + 6 * d, y - 2, 1.4, b.st === 1 ? C.danger : '#000');
    }
  },
  drawSnake(b) {
    const c = this.ctx, A = C.animal; c.lineCap = c.lineJoin = 'round';
    if (b.st === 4) { // wrapped around its victim
      const e = this.g.ents.get(b.who), q = e ? e.pts[PELV] : b;
      for (let i = 0; i < 4; i++) { c.strokeStyle = '#000'; c.lineWidth = 10; c.beginPath(); c.ellipse(q.x, q.y + 12 - i * 13, 17 - i, 6, 0.2, 0, TAU); c.stroke(); c.strokeStyle = i % 2 ? '#8c8c8c' : A; c.lineWidth = 7; c.stroke(); }
      this.snakeHead(q.x + 16, q.y - 34, 1); return;
    }
    const t = [[b.x, b.y], ...b.trail];
    if (t.length < 4) for (let i = 0; i < 6; i++) t.push([b.x - b.f * i * 9, b.y + Math.sin(i) * 4]);
    for (const [col, w] of [['#000', 14], [A, 11]]) {
      c.strokeStyle = col; c.lineWidth = w; c.beginPath();
      t.forEach(([x, y], i) => c.lineTo(x, y + (i > 1 ? Math.sin(i * 0.9 + this.t * 9) * 3 : 0))); c.stroke();
    }
    c.strokeStyle = '#6a6a6a'; c.lineWidth = 11; c.setLineDash([4, 12]); c.beginPath(); t.forEach(([x, y], i) => c.lineTo(x, y + (i > 1 ? Math.sin(i * 0.9 + this.t * 9) * 3 : 0))); c.stroke(); c.setLineDash([]);
    this.snakeHead(b.x, b.y - 5, b.f);
  },
  snakeHead(x, y, f) {
    this.poly([[x - 8 * f, y - 7], [x + 8 * f, y - 7], [x + 18 * f, y - 1], [x + 8 * f, y + 6], [x - 8 * f, y + 6]], C.animal);
    if (Math.sin(this.t * 14) > 0) { this.seg(x + 17 * f, y, x + 25 * f, y - 2, C.danger, 1.5); this.seg(x + 17 * f, y, x + 25 * f, y + 3, C.danger, 1.5); }
    this.circle(x + 7 * f, y - 4, 1.8, '#000');
  },
  // snow falling across the whole arena, blown by the wind
  drawSnow(dt) {
    const L = this.g.level; if (!L.snow) return;
    const c = this.ctx, w = L.gust ? L.gust(Math.max(0, this.g.time - L.t0)) : 0;
    this.snowX = (this.snowX || 0) + (w * 0.9 + 25) * dt;
    c.fillStyle = '#cfcfcf';
    for (let i = 0; i < 90; i++) {
      const sp = 55 + i % 5 * 22, wrap = (v, n) => ((v % n) + n) % n;
      const x = wrap(i * 197.3 + this.snowX * (0.6 + i % 4 * 0.2) + Math.sin(this.t + i) * 14, 1600) - 800, y = wrap(i * 131.7 + this.t * sp, 920) - 460, s = 1.5 + i % 3;
      c.fillRect(x, y, s + Math.abs(w) * 0.012, s);
    }
  }
});
// the surface above an animal that is about to leap
Beast.prototype.zoneY = function (g) { const w = this.zone || g.level.waterAt(this.x); return w ? w.y1 : null; };
