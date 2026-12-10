'use strict';
// ---------- fight mode: weapons, rounds and fighting bots (added on to Game) ----------
// cd: seconds between attacks, sp: bullet speed, kb: knockback, rec: recoil, rare: how often it drops (1 = normal)
// what they look like is in models.js
const WEAPONS = [
  { name: 'Pistol', ammo: 9, cd: 0.24, dmg: 17, sp: 1700, kb: 420, rec: 70, rare: 1 },
  { name: 'Rapid', ammo: 28, cd: 0.085, dmg: 8, sp: 1600, kb: 190, rec: 45, spread: 0.07, auto: true, rare: 1 },
  { name: 'Shotgun', ammo: 4, cd: 0.75, n: 7, dmg: 8, sp: 1500, kb: 300, rec: 430, spread: 0.2, life: 0.3, two: true, rare: 1 },
  { name: 'Sniper', ammo: 3, cd: 1.1, dmg: 75, sp: 3600, kb: 1100, rec: 380, two: true, rare: 0.6 },
  { name: 'Rocket', ammo: 3, cd: 1, dmg: 75, sp: 780, kb: 1150, rec: 240, r: 6, boom: 130, two: true, rare: 0.6 },
  { name: 'Minigun', ammo: 80, cd: 0.05, dmg: 5, sp: 1500, kb: 130, rec: 145, spread: 0.13, auto: true, two: true, rare: 0.6 },
  { name: 'Bouncer', ammo: 8, cd: 0.3, dmg: 24, sp: 950, kb: 480, rec: 90, r: 5, bounce: 6, e: 1, life: 2.6, rare: 0.8 },
  { name: 'Bats', ammo: 4, cd: 0.7, n: 2, dmg: 18, sp: 400, kb: 380, rec: 120, spread: 0.4, r: 10, bounce: 9, e: 1, home: true, life: 4, two: true, rare: 0.7 },
  { name: 'Grenades', ammo: 3, cd: 0.6, dmg: 70, sp: 820, kb: 1050, rec: 0, r: 7, boom: 125, fuse: true, grav: 1300, bounce: 99, e: 0.5, life: 1.4, rare: 0.8 },
  { name: 'Magnet', ammo: 2, cd: 1, dmg: 40, sp: 270, kb: 700, rec: 160, r: 12, boom: 105, fuse: true, ghost: true, pull: 380, life: 2.4, two: true, rare: 0.5 },
  { name: 'Sword', melee: true, cd: 0.4, dmg: 26, kb: 620, reach: 64, thr: 40, rare: 1 },
  { name: 'Spear', melee: true, thrust: true, cd: 0.5, dmg: 24, kb: 520, reach: 84, thr: 65, rare: 0.9 },
  { name: 'Hammer', melee: true, cd: 0.8, dmg: 28, kb: 1700, reach: 58, thr: 35, two: true, rare: 0.9 },
  // never dropped: used by powers and barrels
  { name: 'Meteor', dmg: 45, sp: 1150, kb: 900, r: 14, boom: 105, life: 3, rare: 0 },
  { name: 'Bull', dmg: 20, sp: 660, kb: 1000, r: 30, ghost: true, pierce: true, life: 3, rare: 0 },
  { name: 'Barrel', dmg: 60, kb: 1100, boom: 125, rare: 0 },
  { name: 'Animal Gun', beast: true, ammo: 2, cd: 1, dmg: 0, sp: 800, kb: 0, rec: 300, two: true, rare: 1.2 } // see beasts.js
];
const W_METEOR = 13, W_BULL = 14, W_BARREL = 15;
const SWING = 0.2, BLOCK = 0.35, FIGHT_LAVA_AT = 40;

// which way the weapon points right now (swings sweep through the aim)
function weaponAngle(p) {
  const i = p.input, a = Math.atan2(i.ay, i.ax), W = p.wep && WEAPONS[p.wep.w];
  if (!W || !W.melee || W.thrust) return a;
  const s = Math.cos(a) < 0 ? -1 : 1;
  return a + s * (p.swingT > 0 ? lerp(-1.5, 0.9, 1 - p.swingT / SWING) : -0.7);
}
// first safe floor below a point, or null for nothing / something deadly
function floorBelow(L, x, y, depth) {
  for (let k = 0; k <= depth; k += 15) {
    const s = L.solids.find(s => s.active && s.contains(x, y + k));
    if (s) return s.kill || (s.dmg && s.fell == null) ? null : y + k;
  }
  return null;
}
// the same, but water doesn't count as safe
function dryFloor(L, x, y, depth) {
  for (let k = 0; k <= depth; k += 15) if (L.inWater(x, y + k)) { depth = k - 15; break; }
  return depth < 0 ? null : floorBelow(L, x, y, depth);
}
function clearShot(L, x1, y1, x2, y2) {
  const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 18);
  for (let i = 1; i < n; i++) if (L.solidAt(lerp(x1, x2, i / n), lerp(y1, y2, i / n))) return false;
  return true;
}

Object.assign(Game.prototype, {
  // ================= match flow (host) =================
  startGame() { if (this.mode === 'fight') this.startFight(); else this.startRace(); },
  startFight() {
    if (!this.isHost) return;
    if (this.roster.length < 2) this.addBot();
    this.mapBag = []; this.fightRd = 0; this.fight = { wins: {} };
    this.nextFightRound();
  },
  nextFightRound() {
    if (!this.mapBag.length) {
      this.mapBag = ARENAS.map((_, i) => i).filter(i => i !== this.fight.map);
      for (let i = this.mapBag.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [this.mapBag[i], this.mapBag[j]] = [this.mapBag[j], this.mapBag[i]]; }
      // every other map is a water or snow one, until they run out
      const wild = this.mapBag.filter(i => ARENAS[i].nature), rest = this.mapBag.filter(i => !ARENAS[i].nature), mix = [];
      while (wild.length || rest.length) { if (wild.length) mix.push(wild.pop()); if (rest.length) mix.push(rest.pop()); }
      this.mapBag = mix.reverse();
      if (!this.fightRd) { this.mapBag = this.mapBag.filter(i => i !== 0); this.mapBag.push(0); } // ease in with the plain one
    }
    this.fightN = (this.fightN || 0) + 1;
    this.fight = { n: this.fightN, rd: ++this.fightRd, map: this.mapBag.pop(), rs: +(this.time + 1.9).toFixed(3), ids: this.roster.map(r => r.id), wins: this.fight.wins, win: null };
    this.phase = 'fight'; this.fightLow = 0; this.dropT = 0.2; this.dropN = 0; this.powT = 0.3; this.armT = rand(2, 6);
    this.sendRound();
    this.onFightRound();
  },
  // everyone: set up the arena for a new round
  onFightRound() {
    const f = this.fight;
    this.fightDead.clear(); this.lastKill = null;
    this.useLevel(buildArena(f.map, f.rs));
    for (const p of this.locals) {
      p.cp = 0; p.finished = false; p.ai = null;
      p.respawn(this); p.invuln = 0; p.f = p.pts[PELV].x > 0 ? -1 : 1;
    }
    this.ui.refresh();
  },
  fightSpawn(p) {
    const S = this.level.spawns, i = Math.max(0, p.slot) + this.fight.n, [x, y] = S[i % S.length];
    return { x: p.slot >= S.length ? x + 28 : x, y };
  },
  // joined in the middle of a round: wait for the next one
  sitOut() { const p = this.me; p.reset(); p.placeAt(0, 3000); p.hp = 0; p.ko = 1e9; },
  fightOn() { return this.phase === 'fight' && this.time >= this.fight.rs; },
  fightAlive(id) {
    const e = this.ents.get(id); if (!e) return false;
    if (e.local) return e.ko <= 0;
    const s = e.snaps[e.snaps.length - 1];
    return !s || s.rn !== this.fight.n || !(s.fl & 1); // ignore snapshots from before this round
  },
  useLevel(l) {
    if (this.level === l) return false;
    for (const p of this.locals) { p.endSnatch(this); p.releaseAll(this); }
    this.level = l; this.kill = null; this.stepFrom = null;
    this.events = []; this.hazards.length = 0; this.rocks = []; this.sharkSnaps = []; this.bullets = []; this.items = []; this.gibs = []; this.beasts = []; this.beastSnaps = [];
    if (l.arena) { this.sharkDisp.x = 1e6; this.sharkDisp.st = 0; }
    this.renderer.camInit = false;
    return true;
  },
  toLobby() {
    if (!this.isHost) return;
    this.phase = 'lobby'; this.sendRound(); this.enterLobby();
  },
  enterLobby() {
    this.useLevel(this.raceLevel);
    for (const p of this.locals) { p.cp = 0; p.finished = false; p.ai = null; p.respawn(this); }
  },
  fightHost(dt) {
    const f = this.fight;
    if (this.phase !== 'fight') return;
    if (f.win == null) {
      // the first few weapons are already on their way down when the fight starts
      if (this.time > f.rs - 1.1 && (this.dropT -= dt) <= 0) { this.dropT = ++this.dropN < 4 ? 0.35 : rand(1.6, 3);
        if (this.items.filter(it => it.w != null).length < 7) this.dropWeapon();
      }
      if (this.time < f.rs) return;
      if ((this.powT -= dt) <= 0) { this.powT = rand(3.5, 6); if (this.items.filter(it => it.pw != null).length < 2) this.dropPower(); }
      this.stepArmorDrops(dt);
      const alive = f.ids.filter(id => !this.fightDead.has(id) && this.fightAlive(id));
      if (alive.length <= 1) this.finalKill(alive[0]);
      this.fightLow = alive.length <= 1 ? this.fightLow + dt : 0;
      if (this.fightLow > 0.3) {
        f.win = alive[0] || 'draw';
        if (alive[0]) f.wins[alive[0]] = (f.wins[alive[0]] || 0) + 1;
        this.fightEnd = 2.2;
        this.sendRound(); this.fightWinFx();
      }
    } else if ((this.fightEnd -= dt) <= 0) {
      if ((f.wins[f.win] || 0) >= this.fightTo) { this.phase = 'results'; this.sendRound(); }
      else if (this.roster.length < 2) this.toLobby();
      else this.nextFightRound();
    }
  },
  fightWinFx() { if (this.me && this.fight.win === this.me.id) Sfx.play('finish'); },
  dropWeapon() {
    const L = this.level;
    let x = 0;
    for (let i = 0; i < 12; i++) { x = rand(-560, 560); if (floorBelow(L, x, -300, 900) != null) break; }
    let r = Math.random() * WEAPONS.reduce((s, w) => s + w.rare, 0), w = 0;
    while ((r -= WEAPONS[w].rare) > 0) w++;
    this.fightBc({ k: 'item', id: 'd' + this.fight.n + '.' + this.dropN, w, am: WEAPONS[w].ammo || 0, x: Math.round(x), y: -470, vx: 0, vy: 0 });
  },

  // ================= everyone, every physics step =================
  fightStep(dt) {
    const L = this.level, f = this.fight;
    if (!f) return;
    // sudden death: lava rises until someone wins
    const over = this.time - f.rs - FIGHT_LAVA_AT;
    if (over > 0 && this.phase === 'fight') {
      if (L.killY === ARENA_KILL) { this.toast('Lava is rising'); Sfx.play('warn'); }
      L.killY = Math.max(-500, 470 - over * 28);
    }
    this.stepNature();
    this.stepArena(dt);
    this.stepBeasts(dt);
    this.stepItems(dt);
    this.stepBullets();
  },
  fightBc(m) { m.t = 'bc'; m.rn = this.fight.n; this.broadcast(m); },
  applyFight(m) {
    if (!this.fight || m.rn !== this.fight.n || !this.level.arena) return; // left over from an earlier round
    switch (m.k) {
      case 'shot': {
        const W = WEAPONS[m.w]; if (!W) return;
        m.as.forEach((a, i) => this.bullets.push({ n: m.n + '.' + i, w: m.w, from: m.from, x: m.x, y: m.y, vx: Math.cos(a) * W.sp, vy: Math.sin(a) * W.sp, t: m.at, life: W.life || 1.5, bn: 0 }));
        if (this.bullets.length > 250) this.bullets.splice(0, this.bullets.length - 250);
        const o = this.ents.get(m.from);
        if (m.w >= W_METEOR) { this.sound('warn', 0, 0); break; }
        if (o) o.kickT = this.time;
        if (!W.fuse) { this.spawnFx('flash', m.x, m.y, m.as[0]); if (!W.home && !W.boom) this.spawnFx('case', m.x - Math.cos(m.as[0]) * 22, m.y - Math.sin(m.as[0]) * 22); }
        this.sound(W.n > 2 || W.dmg > 60 ? 'shotbig' : W.home || W.pull ? 'blip' : W.fuse ? 'whoosh' : 'shot', m.x, m.y);
        break;
      }
      case 'bhit': { const b = this.bullets.find(b => b.n === m.n); if (b) b.gone = true; this.spawnFx('hit', m.x, m.y); this.sound('punch', m.x, m.y, 0.6); break; }
      case 'block': this.spawnFx('zap', m.x, m.y); this.sound('clang', m.x, m.y); break;
      case 'boom': this.explode(m); break;
      case 'crack': this.applyCrack(m); break;
      case 'freeze': this.freezeAll(m); break;
      case 'item': {
        const p = new Pt(m.x, m.y, 8, 1); p.px -= m.vx * DT; p.py -= m.vy * DT;
        this.items.push({ id: m.id, w: m.w, am: m.am, pw: m.pw, ar: m.ar, by: m.by || null, p, age: 0, live: !!m.by && Math.hypot(m.vx, m.vy) > 350 });
        break;
      }
      case 'got': {
        this.items = this.items.filter(it => it.id !== m.id);
        const e = this.ents.get(m.by);
        if (e && e.local && e.ko <= 0 && m.pw != null) this.givePower(e, m.pw);
        else if (e && e.local && e.ko <= 0 && m.ar != null) this.giveArmor(e, m.ar);
        else if (e && e.local && e.ko <= 0) { e.wep = { w: m.w, am: m.am }; e.wepCd = 0.15; e.release(e.wepHand === LH ? 0 : 1, this); }
        this.sound('grab', m.x, m.y);
        break;
      }
      default: this.applyBeast(m);
    }
  },
  explode(m) {
    const b = this.bullets.find(b => b.n === m.n); if (b) b.gone = true;
    this.spawnFx('boom', m.x, m.y); this.sound('boom', m.x, m.y); this.shakeAt(m.x, m.y, 12);
    const W = WEAPONS[m.w], o = this.ents.get(m.from), mine = o ? o.local : this.isHost, rage = m.rg ? 1.6 : 1;
    if (mine) this.boomBeasts(m, W);
    if (mine) for (const s of this.level.solids) {
      if (!(s.hp > 0) || !s.active) continue;
      const [lx, ly] = s.toLocal(m.x, m.y);
      if (Math.hypot(Math.max(0, Math.abs(lx) - s.hw), Math.max(0, Math.abs(ly) - s.hh)) < W.boom * 0.8) this.crack(s, W.dmg, m.from);
    }
    for (const p of this.locals) {
      if (p.ko > 0) continue;
      let best = null, bd = W.boom;
      for (const q of p.pts) { const d = Math.hypot(q.x - m.x, q.y - m.y); if (d < bd) { bd = d; best = q; } }
      if (!best) continue;
      const k = (1 - bd / W.boom * 0.7) * (p.blockT > 0 ? 0.35 : 1), P = p.pts[PELV], dx = P.x - m.x, dy = P.y - m.y, l = Math.hypot(dx, dy) || 1;
      const self = p.id === m.from;
      p.takeDamage(this, Math.round(W.dmg * k * rage * (self ? 0.6 : 1)), self ? null : m.from, self ? 'their own blast' : null, dx / l * W.kb * k, dy / l * W.kb * k - 260, p.pts.indexOf(best));
    }
  },

  // ================= bullets =================
  stepBullets() {
    for (const b of this.bullets) {
      const W = WEAPONS[b.w], o = this.ents.get(b.from), own = o && o.local;
      let guard = 0;
      while (!b.gone && b.t < this.time - 1e-6 && guard++ < 60) {
        b.t += DT; b.life -= DT;
        if (b.life <= 0) { this.bulletEnd(b, W, own); break; }
        if (W.grav) b.vy += W.grav * DT;
        if (W.home) this.bulletHome(b, W);
        if (W.pull) this.bulletPull(b, W);
        const n = Math.max(1, Math.ceil(Math.hypot(b.vx, b.vy) * DT / 11));
        for (let k = 0; k < n && !b.gone; k++) {
          const ox = b.x, oy = b.y, r = W.r || 2;
          b.x += b.vx * DT / n; b.y += b.vy * DT / n;
          if (this.level.portals.length && this.time > (b.portT || 0)) for (const o of this.level.portals) {
            const go = this.portalFrom(o, b.x, b.y);
            if (go) { b.x += go.x; b.y += go.y; b.portT = this.time + 0.4; break; }
          }
          const wall = W.ghost ? null : this.level.solidAt(b.x, b.y, r);
          if (wall) {
            if (own && !W.boom) this.crack(wall, W.dmg, b.from);
            if (W.bounce && b.bn < W.bounce) {
              b.bn++;
              const hx = this.level.solidAt(b.x, oy, r), hy = this.level.solidAt(ox, b.y, r);
              if (hx || !hy) b.vx *= -W.e;
              if (hy || !hx) b.vy *= -W.e;
              b.x = ox; b.y = oy;
              if (!W.fuse) this.sound('land', ox, oy, 0.4);
            } else this.bulletEnd(b, W, own);
            break;
          }
          if (own && !W.fuse) this.bulletHit(b, W, r);
        }
      }
    }
    this.bullets = this.bullets.filter(b => !b.gone && Math.abs(b.x) < 1200 && Math.abs(b.y) < 1000);
  },
  bulletHome(b, W) {
    let best = null, bd = 600;
    for (const e of this.entList) {
      if (e.id === b.from || e.down || !(e.local || e.has)) continue;
      const N = e.pts[NECK], d = Math.hypot(N.x - b.x, N.y - b.y);
      if (d < bd) { bd = d; best = N; }
    }
    let a = Math.atan2(b.vy, b.vx);
    if (best) a += clamp(angDiff(a, Math.atan2(best.y - b.y, best.x - b.x)), -4 * DT, 4 * DT);
    b.vx = Math.cos(a) * W.sp; b.vy = Math.sin(a) * W.sp;
  },
  bulletPull(b, W) {
    for (const p of this.locals) {
      if (p.ko > 0 || p.id === b.from) continue;
      const P = p.pts[PELV], dx = b.x - P.x, dy = b.y - P.y, d = Math.hypot(dx, dy) || 1;
      if (d < W.pull && d > 12) for (const q of p.pts) q.addVel(dx / d * 3600 * DT, dy / d * 3600 * DT, DT);
    }
  },
  bulletEnd(b, W, own) {
    b.gone = true;
    if (!W.boom) this.spawnFx('hit', b.x, b.y);
    else if (own) this.fightBc({ k: 'boom', n: b.n, w: b.w, from: b.from, x: Math.round(b.x), y: Math.round(b.y), rg: powerOf(this.ents.get(b.from)) === 'Rage' ? 1 : 0 });
  },
  // the shooter's computer decides what its bullets hit
  bulletHit(b, W, r) {
    if (this.beasts.length && this.bulletBeast(b, W, r)) return;
    for (const e of this.entList) {
      if (e.down || !(e.local || e.has) || (e.id === b.from && !b.bn) || (b.hits && b.hits.has(e.id))) continue;
      const P = e.pts[PELV];
      if (Math.abs(P.x - b.x) > 75 || Math.abs(P.y - b.y) > 75) continue;
      const j = nearestPt(e.pts, r + 3, q => Math.hypot(q.x - b.x, q.y - b.y));
      if (j < 0) continue;
      if (W.boom) { this.bulletEnd(b, W, true); return; }
      if (W.pierce) (b.hits || (b.hits = new Set())).add(e.id); else b.gone = true;
      const sp = Math.hypot(b.vx, b.vy) || 1, x = Math.round(b.x), y = Math.round(b.y);
      this.fightBc({ k: 'bhit', n: W.pierce ? '' : b.n, x, y });
      this.sendEv(e.id, { k: 'shot', from: b.from, w: b.w, dmg: W.dmg * (j === HEAD ? 1.3 : 1), vx: Math.round(b.vx / sp * W.kb), vy: Math.round(b.vy / sp * W.kb - 60), pt: j });
      return;
    }
  },

  // ================= weapons lying around =================
  stepItems(dt) {
    const L = this.level;
    for (const it of this.items) {
      const p = it.p; it.age += dt;
      let vx = (p.x - p.px) * 0.998, vy = p.y - p.py;
      if (!it.by) vy = Math.min(vy, 380 * dt); // drops drift down
      const wet = L.inWater(p.x, p.y - 4); // things float
      if (wet) { vx = vx * 0.97 + L.windAt(p.x, p.y)[0] * 0.5 * dt * dt; vy = vy * 0.94 - 900 * dt * dt; }
      p.px = p.x; p.py = p.y; p.x += vx; p.y += vy + (wet ? 0 : 1500 * dt * dt); p.cn = null; p.hs = 0;
      for (const s of L.solids) if (collidePt(p, s, dt) && s.kill) it.gone = true;
      const empty = it.w != null && it.am <= 0 && !WEAPONS[it.w].melee; // nothing left to pick up
      if (p.y > L.killY + 60 || it.age > (empty ? 1.5 : 22)) it.gone = true;
      const sp = Math.hypot(p.x - p.px, p.y - p.py) / dt;
      if (p.cn || sp < 300) it.live = false;
      if (it.live) this.thrownHit(it, sp, dt);
      if (empty || this.time < (it.ask || 0)) continue;
      for (const q of this.locals) {
        if ((it.w != null && (q.wep || !q.arms)) || (it.ar != null && !this.wantsArmor(q, it.ar)) || q.ko > 0 || it.gone || (it.by === q.id && it.age < 0.5)) continue;
        if (![NECK, PELV, LH, RH, LF, RF].some(i => Math.hypot(q.pts[i].x - p.x, q.pts[i].y - p.y) < 24)) continue;
        it.ask = this.time + 0.4;
        if (this.isHost) this.givePick(it.id, q.id); else this.net.sendHost({ t: 'pick', id: it.id, by: q.id });
        break;
      }
    }
    this.items = this.items.filter(it => !it.gone);
  },
  // the host decides who got to a weapon first
  givePick(id, by) {
    const it = this.items.find(i => i.id === id);
    if (it && this.ents.has(by)) this.fightBc({ k: 'got', id, by, w: it.w, am: it.am, pw: it.pw, ar: it.ar, x: Math.round(it.p.x), y: Math.round(it.p.y) });
  },
  thrownHit(it, sp, dt) {
    const o = this.ents.get(it.by); if (!o || !o.local) return;
    const p = it.p, q = this.beastNear(it.by, 10, b => Math.hypot(b.x - p.x, b.y - p.y));
    if (q) { it.live = false; this.beastMsg({ k: 'hit', id: q.id, dmg: WEAPONS[it.w].thr || 20, vx: Math.round((p.x - p.px) / dt * 0.5), vy: -200 }); this.fx('hit', p.x, p.y); this.sound('punch', p.x, p.y); return; }
    for (const e of this.entList) {
      if (e.id === it.by || e.down || !(e.local || e.has)) continue;
      const j = e.pts.findIndex(q => Math.hypot(q.x - p.x, q.y - p.y) < q.r + 12);
      if (j < 0) continue;
      const vx = (p.x - p.px) / dt, vy = (p.y - p.py) / dt;
      it.live = false;
      this.sendEv(e.id, { k: 'hit', raw: 1, from: it.by, dmg: WEAPONS[it.w].thr || 20, vx: Math.round(vx / sp * 520), vy: Math.round(vy / sp * 400 - 140), pt: j });
      this.fx('hit', p.x, p.y); this.sound('punch', p.x, p.y);
      p.px = p.x + vx * 0.25 * dt; p.py = p.y + 120 * dt;
      return;
    }
  },
  packItems() { return { t: 'aw', rn: this.fight.n, i: this.items.map(it => [it.id, Math.round(it.p.x), Math.round(it.p.y)]) }; },
  applyItems(m) {
    if (!this.fight || m.rn !== this.fight.n) return;
    const pos = new Map(m.i.map(a => [a[0], a]));
    this.items = this.items.filter(it => pos.has(it.id) || it.age < 1.5);
    for (const it of this.items) {
      const a = pos.get(it.id), p = it.p;
      if (a && Math.hypot(a[1] - p.x, a[2] - p.y) > 45) { const dx = p.x - p.px, dy = p.y - p.py; p.x = a[1]; p.y = a[2]; p.px = p.x - dx; p.py = p.y - dy; }
    }
  },

  // ================= one player's weapon =================
  fightControl(p, dt, m) {
    const inp = p.input;
    this.stepPower(p, dt);
    p.wepCd -= dt; p.blockT -= dt; p.blockCd -= dt; p.swingT -= dt;
    if (!this.fightOn()) { inp.punchP = inp.blockP = 0; return; }
    if (inp.blockP && p.blockCd <= 0 && m > 0.2) { p.blockT = BLOCK; p.blockCd = 0.95; this.sound('whoosh', p.pts[NECK].x, p.pts[NECK].y); }
    if (!p.wep) return;
    const W = WEAPONS[p.wep.w], pressed = inp.punchP;
    inp.punchP = 0;
    if (inp.slamP && !p.hands.some(h => h && h.type === 'player')) { this.throwWeapon(p, 950); return; }
    if (p.wepCd <= 0 && m > 0.2 && (pressed || (W.auto && inp.fire))) {
      if (W.melee) { p.swingT = SWING; p.wepCd = W.cd; p.hitSet.clear(); this.sound('whoosh', p.pts[NECK].x, p.pts[NECK].y); }
      else if (p.wep.am > 0) this.fireWeapon(p, W);
      else if (pressed) { this.throwWeapon(p, 950); return; }
    }
    if (p.wep && W.melee && p.swingT > 0) this.meleeHits(p, W);
  },
  fireWeapon(p, W) {
    const inp = p.input, N = p.pts[NECK], a = Math.atan2(inp.ay, inp.ax), as = [];
    for (let i = 0; i < (W.n || 1); i++) as.push(+(a + (W.spread ? rand(-W.spread, W.spread) : 0)).toFixed(3));
    const reach = this.level.solidAt(N.x + inp.ax * 20, N.y + inp.ay * 20) || this.level.solidAt(N.x + inp.ax * 38, N.y + inp.ay * 38, 3) ? 0 : 38;
    if (W.beast) this.fireBeast(p, N.x + inp.ax * reach, N.y + inp.ay * reach, a);
    else this.fightBc({ k: 'shot', n: p.id + ':' + (++this.rockN), w: p.wep.w, from: p.id, x: Math.round(N.x + inp.ax * reach), y: Math.round(N.y + inp.ay * reach), as, at: +this.time.toFixed(3) });
    for (const q of p.pts) q.addVel(-inp.ax * W.rec, -inp.ay * W.rec, DT);
    p.wepCd = W.cd; p.wep.am--;
    if (this.isMe(p)) this.shake = Math.max(this.shake, Math.min(6, W.rec / 50));
    if (W.fuse && !W.pull && p.wep.am <= 0) p.wep = null; // last grenade
  },
  throwWeapon(p, speed) {
    const w = p.wep, N = p.pts[NECK], inp = p.input; if (!w) return;
    p.wep = null; p.punchCd = 0.25;
    const W = WEAPONS[w.w];
    if (speed) this.sound('whoosh', N.x, N.y);
    if (!W.melee && w.am <= 0 && !speed) return;
    this.fightBc({ k: 'item', id: p.id + ':t' + (++this.rockN), w: w.w, am: w.am, by: p.id, x: Math.round(N.x + inp.ax * 16), y: Math.round(N.y + inp.ay * 16), vx: Math.round(inp.ax * speed), vy: Math.round(inp.ay * speed - (speed ? 120 : 200)) });
  },
  meleeHits(p, W) {
    const H = p.pts[p.wepHand], a = weaponAngle(p), x2 = H.x + Math.cos(a) * W.reach, y2 = H.y + Math.sin(a) * W.reach;
    this.hitBlocks(p, [0.3, 0.65, 1].map(k => ({ x: lerp(H.x, x2, k), y: lerp(H.y, y2, k) })), W.dmg);
    this.strikeBeast(p, 8, b => segClosest(b.x, b.y, H.x, H.y, x2, y2).d, W.dmg, W.kb * 0.7);
    for (const e of this.others(p)) {
      if (e.down || p.hitSet.has(e.id)) continue;
      const j = nearestPt(e.pts, 6, q => segClosest(q.x, q.y, H.x, H.y, x2, y2).d);
      if (j < 0) continue;
      p.hitSet.add(e.id);
      const q = e.pts[j];
      this.sendEv(e.id, { k: 'hit', raw: 1, from: p.id, dmg: W.dmg, vx: Math.round(p.input.ax * W.kb), vy: Math.round(p.input.ay * W.kb * 0.7 - 260), pt: j });
      this.fx('hit', q.x, q.y); this.sound('punch', q.x, q.y);
    }
  },
  // someone's attack on p (ev) landed while p was blocking; returns true if it was stopped
  tryBlock(p, ev) {
    if (!(p.blockT > 0)) return false;
    const N = p.pts[NECK], x = Math.round(N.x + p.input.ax * 34), y = Math.round(N.y + p.input.ay * 34);
    this.fightBc({ k: 'block', x, y });
    p.blockCd = Math.min(p.blockCd, 0.2); // a good block lets you block again soon
    if (ev.k === 'shot') this.fightBc({ k: 'shot', n: p.id + ':' + (++this.rockN), w: ev.w, from: p.id, x, y, as: [+Math.atan2(p.input.ay, p.input.ax).toFixed(3)], at: +this.time.toFixed(3) });
    else if (ev.k === 'hit') this.sendEv(ev.from, { k: 'push', from: p.id, vx: -ev.vx * 1.1, vy: -260, dmg: 0 });
    return true;
  }
});

// ---------- fighting bots ----------
function fightThink(b, g, dt) {
  const inp = b.input, P = b.pts[PELV], N = b.pts[NECK], L = g.level;
  const ai = b.ai || (b.ai = { jt: 0, rt: rand(0.3, 1), miss: 0, missT: 0, burst: 0, wT: 0, wd: 0 });
  inp.left = inp.right = inp.up = inp.down = inp.jump = inp.grabL = inp.grabR = inp.fire = 0;
  if (b.ko > 0 || !g.fightOn()) return;
  ai.jt -= dt; ai.rt -= dt; ai.missT -= dt; ai.wT -= dt; ai.burst -= dt;
  if (b.snatched || b.grabbedBy.length) { if (Math.random() < dt * 5) inp.jumpP = 1; return; }
  const grounded = b.sinceGround < 0.06, fl = L.waters.length ? dryFloor : floorBelow;
  const jump = () => { if (ai.jt <= 0) { inp.jumpP = 1; ai.jt = 0.35; } };

  // nearest enemy and nearest weapon
  let foe = null, fd = 1e9, item = null, id = 1e9;
  for (const e of g.others(b)) {
    if (e.down || e.pts[PELV].y > 800) continue;
    const q = e.pts[PELV], d = Math.hypot(q.x - P.x, q.y - P.y);
    if (powerOf(e) === 'Ghost' && d > 160) continue;
    if (d < fd) { fd = d; foe = e; }
  }
  const W = b.wep ? WEAPONS[b.wep.w] : null;
  for (const it of g.items) {
    if (((W || !b.arms) && it.w != null) || (it.ar != null && !g.wantsArmor(b, it.ar))) continue;
    const d = Math.hypot(it.p.x - P.x, it.p.y - P.y);
    if (d < id && floorBelow(L, it.p.x, it.p.y, 600) != null) { id = d; item = it.p; }
  }

  // powers that need a key
  const pow = powerOf(b);
  if (foe && ((pow === 'Freeze' && fd < 330) || pow === 'Skyfall' || (pow === 'Bulls' && Math.abs(foe.pts[PELV].y - P.y) < 70)) && Math.random() < dt * 2) inp.respawnP = 1;
  // aim and attack
  let want = 0, goal = null;
  if (foe) {
    const q = foe.pts[NECK], dx = q.x - N.x, dy = q.y + 8 - N.y;
    if (ai.missT <= 0) { ai.missT = rand(0.4, 1); ai.miss = rand(-0.16, 0.16); }
    const gun = W && !W.melee, lift = W && W.grav ? -0.35 : 0;
    const a = Math.atan2(dy + lift * Math.abs(dx), dx) + (gun ? ai.miss : 0);
    inp.ax = Math.cos(a); inp.ay = Math.sin(a);
    if (gun) {
      if (ai.rt <= 0 && fd < 900 && (W.boom ? fd > 170 : true) && clearShot(L, N.x, N.y, q.x, q.y)) { inp.punchP = 1; ai.burst = W.auto ? rand(0.2, 0.6) : 0; ai.rt = W.cd + rand(0.25, 0.8) + ai.burst; }
      if (ai.burst > 0) inp.fire = 1;
      if (b.wep.am <= 0 && fd < 400) inp.slamP = 1;
    } else if (fd < (W ? W.reach + 45 : 62) && ai.rt <= 0) { inp.punchP = 1; ai.rt = rand(0.15, 0.5); }
    else if (W && W.thrust && fd < 450 && fd > 200 && Math.random() < dt * 0.5) inp.slamP = 1;
    if (fd < 80 && Math.random() < dt * 1.2) inp.blockP = 1;
    if (b.blockCd <= 0 && g.bullets.some(k => k.from !== b.id && Math.hypot(k.x - P.x, k.y - P.y) < 110) && Math.random() < dt * 5) inp.blockP = 1;
    goal = foe.pts[PELV];
    if (gun && b.wep.am > 0) { want = fd < 170 ? -Math.sign(dx) : fd > 380 || !clearShot(L, N.x, N.y, q.x, q.y) ? Math.sign(dx) : 0; }
    else want = Math.abs(dx) > 22 ? Math.sign(dx) : 0;
  }
  if (item && (!foe || id < fd * 1.6)) { goal = item; want = Math.abs(item.x - P.x) > 8 ? Math.sign(item.x - P.x) : 0; }
  // an animal is closer than anyone else: fight it off and back away
  let pet = null, pd = Math.min(230, fd);
  for (const q of g.beasts) { const d = Math.hypot(q.x - P.x, q.y - P.y); if (q.from !== b.id && d < pd) { pd = d; pet = q; } }
  if (pet) {
    const dx = pet.x - N.x, dy = pet.y - N.y, l = Math.hypot(dx, dy) || 1;
    inp.ax = dx / l; inp.ay = dy / l; want = dx > 0 ? -1 : 1;
    if (ai.rt <= 0) { inp.punchP = 1; ai.rt = rand(0.2, 0.5); }
    if (pd < 100 && Math.random() < dt * 2) inp.blockP = 1;
    if (pd < 150 && grounded && Math.random() < dt * 3) jump();
  }
  // lava coming: get off the bottom
  if (L.killY < 460) { const top = L.solids.filter(s => s.type === 'box' && !s.kill && !s.dmg && s.y - s.hh < P.y - 40).sort((p, q) => Math.abs(p.x - P.x) - Math.abs(q.x - P.x))[0]; if (top && L.killY - P.y < 250) { goal = { x: top.x, y: top.y }; want = Math.sign(top.x - P.x); } }
  if (ai.wT <= 0) { ai.wT = rand(0.6, 1.8); ai.wd = Math.random() < 0.25 ? (Math.random() < 0.5 ? -1 : 1) : 0; }
  if (!goal || (ai.wd && ai.wT < 0.5)) want = ai.wd;

  // hop over blades, balls and bulls
  for (const s of L.dyn.concat(L.kin)) {
    if ((!s.dmg && s.kind !== 'press') || s.land != null) continue;
    const dx = s.x - P.x, dy = s.y - P.y;
    if (Math.abs(dx) < 130 && Math.abs(dy) < 80 && (s.vx - (P.x - P.px) / DT) * dx < 0) { if (grounded) jump(); if (Math.abs(dx) < 90 && s.kind !== 'bull') want = -Math.sign(dx) || 1; break; }
  }
  if (b.inWater) {
    // get out on to the nearest dry ground, unless this is a fight under water and there is air left
    const w = L.waterAt(P.x), q = foe && foe.pts[PELV];
    if (L.deep && q && w && q.y > w.y1 && b.oxy > 45) { if (q.y > P.y + 20) inp.down = 1; else if (q.y < P.y - 20) inp.up = 1; }
    else {
      if ((ai.sw = (ai.sw || 0) - dt) <= 0) {
        ai.sw = 0.3; ai.sd = 0;
        for (let k = 30; w && k <= 720 && !ai.sd; k += 40) for (const d of [1, -1]) if (dryFloor(L, P.x + d * k, w.y1 - 170, 165) != null) { ai.sd = d; break; }
      }
      inp.up = 1; want = ai.sd || want;
      if (w && P.y < w.y1 + 45) jump();
    }
    if (b.hookT < 0.1) jump();
  } else if (grounded) {
    const safe = d => fl(L, P.x + d * 42, P.y + 10, 300) != null && fl(L, P.x + d * 22, P.y + 10, 300) != null;
    if (want && !safe(want)) {
      let land = false;
      for (let k = 80; k <= 200 && !land; k += 30) land = fl(L, P.x + want * k, P.y - 110, 360) != null;
      if (land && b.legs) jump(); else if (goal && safe(-want) && Math.random() < 0.5) want = 0; else want = 0;
    }
    if (want && (L.solidAt(P.x + want * 26, P.y + 10) || L.solidAt(P.x + want * 26, P.y - 10))) jump();
    if (goal && goal.y < P.y - 70 && Math.abs(goal.x - P.x) < 260 && Math.random() < dt * 4) jump();
    if (Math.random() < dt * 0.35) jump();
  } else if (fl(L, P.x, P.y + 10, 700) == null) {
    // over a drop: head for the closest floor
    const down = -P.y, side = -P.x, dl = Math.hypot(side, down - 120) || 1;
    if (powerOf(b) === 'Blink' && P.y > 120) { inp.ax = side / dl; inp.ay = (down - 120) / dl; inp.respawnP = 1; }
    for (let k = 40; k <= 480; k += 40) {
      const r = fl(L, P.x + k, P.y - 60, 600) != null, l = fl(L, P.x - k, P.y - 60, 600) != null;
      if (r || l) { want = r && l ? (want || 1) : r ? 1 : -1; break; }
    }
    if (b.wallT < 0.08 || b.hookT < 0.1) jump();
  } else if (b.wallT < 0.08 && goal && goal.y < P.y - 30) jump();
  if (want > 0) inp.right = 1; else if (want < 0) inp.left = 1;
}
