'use strict';
// ---------- game orchestration: loop, entities, rounds, networking glue ----------
class Game {
  constructor() {
    this.cv = document.getElementById('c');
    this.level = this.raceLevel = buildLevel();
    this.mode = 'race'; this.fight = null; this.fightTo = 5; this.bullets = []; this.items = []; this.gibs = []; this.beasts = []; this.beastSnaps = []; this.beastT = 0;
    this.ents = new Map(); this.entList = []; this.locals = []; this.me = null;
    this.roster = []; this.isHost = true; this.online = false; this.net = null; this.myPeer = 'local'; this.code = '';
    this.phase = 'menu'; this.roundStart = 0; this.startCp = 0; this.fins = {};
    this.lag = 0.12; this.lastNow = 0; this.slowLost = 0; this.slow = null; this.kill = null; this.lastKill = null; this.fightDead = new Set(); this.slowN = 0; this.stepFrom = null; // see slowmo.js
    this.clockOffset = 0; this.clockSynced = false; this.time = this.now();
    this.shark = new Shark(this.level.sharkRegion); this.sharkSnaps = [];
    // the shark as everyone sees it; treated as animal number -1
    this.sharkDisp = {
      kind: 'shark', name: 'the Shark', x: this.shark.x, y: this.shark.y, a: 0, st: 0, jaw: 0, tail: 0, who: null,
      mouth() { return { x: this.x + Math.cos(this.a) * 68, y: this.y + Math.sin(this.a) * 68 }; },
      back() { return { x: this.x - Math.cos(this.a) * 8, y: this.y - 28 }; }
    };
    this.rocks = []; this.rockN = 0;
    this.events = []; this.hazards = [];
    this.particles = []; this.feedList = []; this.toastList = [];
    this.evQueue = []; this.acc = 0; this.lastFrame = performance.now() / 1000;
    this.netT = 0; this.worldT = 0; this.pingT = 0; this.wevT = 6; this.sevT = 9; this.endT = 0; this.evId = 1; this.botN = 0;
    this.shake = 0;
    this.mouse = { x: innerWidth / 2, y: innerHeight / 2, l: false, r: false }; this.keys = {};
    this.renderer = new Renderer(this);
    this.ui = new UI(this);
    this.setupInput();
    requestAnimationFrame(() => this.frame());
  }
  gateOpen() { return this.phase === 'race' && this.time >= this.roundStart; }
  raceTime() { return this.phase === 'race' ? Math.max(0, this.time - this.roundStart) : 0; }
  entity(id) { return this.ents.get(id); }
  others(self) { return this.entList.filter(e => e !== self && (e.local || e.has)); }
  isMe(p) { return p === this.me; }
  nameOf(id) { const e = this.ents.get(id); if (e) return e.name; const r = this.roster.find(r => r.id === id); return r ? r.name : 'someone'; }
  rebuildEntList() { this.entList = [...this.ents.values()]; }

  // ================= main loop =================
  frame() {
    requestAnimationFrame(() => this.frame());
    const nowR = performance.now() / 1000;
    let dt = nowR - this.lastFrame; this.lastFrame = nowR;
    if (dt > 0.1) dt = 0.1;
    const tNow = this.now(), sp = this.slowSpeed(); // sp drops below 1 in slow motion
    // other players are drawn slightly in the past; less so in slow motion, or the hit would show up late
    this.lag = lerp(this.lag, 0.12 * clamp(sp, 0.33, 1), 1 - Math.exp(-dt * 8));
    const rt = tNow - this.lag;
    for (const e of this.entList) if (!e.local) e.update(rt, this.level);
    this.updateSharkDisplay(rt);
    this.updateBeasts(rt);
    this.updateInput();
    this.acc += clamp(tNow - this.lastNow, 0, 0.1); this.lastNow = tNow; this.stepFrom = sp < 0.95 ? this.stepFrom : null;
    let base = tNow - this.acc, steps = 0;
    while (this.acc >= DT && steps < 10) {
      base += DT; this.time = base;
      if (sp < 0.95) this.snapStep();
      this.fixedStep(DT);
      this.acc -= DT; steps++;
    }
    if (steps >= 10) this.acc = 0;
    if (!steps) this.time = tNow - this.acc;
    this.netTick(dt);
    this.visualTick(dt * sp);
    this.ui.tick(dt);
    Sfx.slow = sp < 0.5;
    this.drawBetween(dt * sp, dt);
  }
  fixedStep(dt) {
    const L = this.level;
    if (!L.arena) L.focus = this.locals.map(p => p.pts[PELV].x);
    L.update(this.time, this.gateOpen());
    for (const r of L.ropes) if (L.arena || L.near(r.ax, r.ax)) r.step(dt);
    if (L.arena) this.fightStep(dt);
    else if (this.isHost) {
      this.shark.update(dt, this.sharkTargets());
      const s = this.shark, d = this.sharkDisp;
      d.x = s.x; d.y = s.y; d.a = s.a; d.st = s.st; d.jaw = s.mouth; d.who = s.who;
      for (const c of L.critters) c.update(dt, this);
      L.rafts.forEach((r, i) => {
        const riders = [];
        for (const e of this.entList) {
          if (e.local) { if (e.raftIdx(this) === i) riders.push(e.pts[PELV].x - r.s.x); }
          else { const m = e.snaps[e.snaps.length - 1]; if (m && m.rd && m.rd[0] === i) riders.push(m.rd[1]); }
        }
        const needed = this.entList.some(e => (e.local || e.has) && !e.down && Math.abs(e.pts[PELV].x - r.s.x) < 450 && L.inWater(e.pts[PELV].x, e.pts[PELV].y + 30));
        // rafts are listed front to back and can't pass each other
        const ahead = L.rafts[i - 1], behind = L.rafts[i + 1];
        r.update(dt, this.time, riders, behind ? behind.s.x + 206 : -1e9, ahead ? ahead.s.x - 206 : 1e9, needed);
      });
    } else this.followRafts(dt);
    const sd = this.sharkDisp;
    sd.tail += dt * (sd.st === 2 ? 16 : sd.st === 1 ? 7 : 3);
    if (!L.arena) for (const k of [-38, 8, 50]) {
      L.dyn.push(new Solid({ type: 'circle', r: k === 50 ? 16 : 22, x: sd.x + Math.cos(sd.a) * k, y: sd.y + Math.sin(sd.a) * k, kind: 'sharkbody', grip: false, fric: 0.2 }));
    }
    // world events
    this.hazards.length = 0;
    for (let i = this.events.length - 1; i >= 0; i--) {
      const ev = this.events[i];
      if (this.time > ev.t0 + EVENT_LIFE[ev.k]) { this.events.splice(i, 1); continue; }
      eventHazards(ev, this.time, this.hazards);
      if (ev.k === 'meteor') for (const it of ev.items) {
        if (!it.fell && this.time >= it.ts + 1.1) {
          it.fell = true;
          this.spawnFx('boom', it.x, it.gy - 10);
          this.sound('boom', it.x, it.gy, 0.8);
          this.shakeAt(it.x, it.gy, 10);
        }
      }
    }
    L.fauna(this.time, this.hazards);
    this.stepRocks();
    this.stepGibs(dt);
    // deliver queued events to local players
    while (this.evQueue.length) {
      const ev = this.evQueue.shift();
      const e = this.ents.get(ev.to);
      if (e && e.local) e.handleEvent(ev, this);
    }
    for (const p of this.locals) {
      if (p.bot) (L.arena ? fightThink : botThink)(p, this, dt);
      // starting from a later section has no gate, so hold everyone until the countdown ends
      if ((this.phase === 'race' && this.startCp && !this.gateOpen()) || (this.phase === 'fight' && !this.fightOn())) Object.assign(p.input, { left: 0, right: 0, jump: 0, jumpP: 0, diveP: 0, punchP: 0, shoveP: 0, grabL: 0, grabR: 0 });
      p.step(dt, this);
      const i = p.input; i.jumpP = i.punchP = i.shoveP = i.slamP = i.diveP = i.respawnP = i.blockP = 0;
    }
    if (this.isHost) this.hostWorld(dt);
  }
  visualTick(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      p.vy += (p.g || 0) * dt; p.vx *= p.drag || 1; p.vy *= p.drag || 1;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.kind === 'bubble' && !this.level.inWater(p.x, p.y)) p.life = 0;
    }
    if (this.particles.length > 900) this.particles.splice(0, this.particles.length - 900);
    for (const f of this.feedList) f.t -= dt;
    this.feedList = this.feedList.filter(f => f.t > 0);
    for (const t of this.toastList) t.t -= dt;
    this.toastList = this.toastList.filter(t => t.t > 0);
    // the ground shakes just before a herd comes through
    const st = this.level.stampede;
    if (this.me && st && Math.abs(this.me.pts[PELV].x - (st.x1 + st.x2) / 2) < 900) {
      const k = Math.floor(this.time / st.period), u = this.time - k * st.period;
      if (u < st.warn) { this.shake = Math.max(this.shake, 2); if (this.herdK !== k) { this.herdK = k; Sfx.play('warn', 0.6); } }
    }
    if (this.me && !this.level.arena) for (const z of this.level.zones) if (z.shake && Math.abs(this.me.pts[PELV].x - (z.x1 + z.x2) / 2) < (z.x2 - z.x1) / 2) this.shake = Math.max(this.shake, z.shake);
    // bubbles from submerged heads
    for (const e of this.entList) {
      const h = e.pts[HEAD];
      if ((e.local || e.has) && Math.random() < dt * 3 && this.level.inWater(h.x, h.y)) this.spawnFx('bubbles', h.x, h.y - 6, 1);
    }
  }
  sharkTargets() {
    const out = [];
    for (const e of this.entList) {
      if (!(e.local || e.has) || e.down) continue;
      const P = e.pts[PELV];
      if (!this.level.inWater(P.x, P.y)) continue;
      out.push({ x: P.x, y: P.y, vx: e.local ? (P.x - P.px) / DT : 0, vy: e.local ? (P.y - P.py) / DT : 0 });
    }
    return out;
  }
  updateSharkDisplay(rt) {
    if (this.isHost || this.level.arena) return;
    const S = this.sharkSnaps; if (!S.length) return;
    let a = null, b = null;
    for (let i = S.length - 1; i >= 0; i--) if (S[i].ts <= rt) { a = S[i]; b = S[i + 1] || null; break; }
    if (!a) a = S[0];
    const d = this.sharkDisp;
    this.level.critters.forEach((c, i) => {
      const p = a.c[i], q = b ? b.c[i] : p, k = b ? clamp((rt - a.ts) / ((b.ts - a.ts) || 1), 0, 1) : 0;
      c.x = lerp(p[0], q[0], k); c.y = lerp(p[1], q[1], k); c.a = p[2] + angDiff(p[2], q[2]) * k; c.st = p[3]; c.who = p[4] || null;
    });
    if (b) {
      const k = clamp((rt - a.ts) / ((b.ts - a.ts) || 1), 0, 1);
      d.x = lerp(a.s[0], b.s[0], k); d.y = lerp(a.s[1], b.s[1], k);
      d.a = a.s[2] + angDiff(a.s[2], b.s[2]) * k; d.jaw = lerp(a.s[4], b.s[4], k);
    } else { d.x = a.s[0]; d.y = a.s[1]; d.a = a.s[2]; d.jaw = a.s[4]; }
    d.st = a.s[3]; d.who = a.s[5] || null;
  }
  // client: rafts follow the host's, stepped with physics so riders are carried smoothly
  followRafts(dt) {
    const S = this.sharkSnaps, rt = this.time - 0.12; if (!S.length) return;
    let i = S.length - 1; while (i > 0 && S[i].ts > rt) i--;
    const a = S[i], b = S[i + 1], k = b ? clamp((rt - a.ts) / ((b.ts - a.ts) || 1), 0, 1) : 0;
    this.level.rafts.forEach((r, n) => {
      const p = a.r[n], q = b ? b.r[n] : p, s = r.s;
      const x = lerp(p[0], q[0], k), y = lerp(p[1], q[1], k), an = lerp(p[2], q[2], k);
      const jump = Math.abs(x - s.x) > 60;
      s.vx = jump ? 0 : (x - s.x) / dt; s.vy = jump ? 0 : (y - s.y) / dt; s.va = jump ? 0 : (an - s.a) / dt;
      s.x = x; s.y = y; s.a = an;
    });
  }
  animal(i) { return i < 0 ? this.sharkDisp : this.level.critters[i]; }
  // ---- thrown rocks: everyone flies the same arc, and each player decides if they got hit ----
  throwRock(p) {
    const N = p.pts[NECK], ax = p.input.ax, ay = p.input.ay;
    this.sound('whoosh', N.x, N.y);
    this.broadcast({ t: 'bc', k: 'rock', n: p.id + ':' + (++this.rockN), from: p.id, x: Math.round(N.x + ax * 22), y: Math.round(N.y + ay * 22), vx: Math.round(ax * 950), vy: Math.round(ay * 950 - 120), at: +this.time.toFixed(3) });
  }
  stepRocks() {
    const hit = (r, x, y) => { r.gone = true; this.broadcast({ t: 'bc', k: 'rockhit', n: r.n, x: Math.round(x), y: Math.round(y) }); };
    for (const r of this.rocks.slice()) {
      const age = this.time - r.at;
      if (age > 3) { r.gone = true; continue; }
      if (age < 0) continue;
      const x = r.x + r.vx * age, y = r.y + r.vy * age + 600 * age * age, vy = r.vy + 1200 * age, sp = Math.hypot(r.vx, vy) || 1;
      r.cx = x; r.cy = y;
      for (const p of this.locals) {
        if (r.gone || p.id === r.from || p.ko > 0 || p.snatched) continue;
        const j = p.pts.findIndex(q => Math.hypot(q.x - x, q.y - y) < 8 + q.r);
        if (j < 0) continue;
        p.takeDamage(this, j === HEAD ? 20 : 14, r.from, null, r.vx / sp * 420, vy / sp * 420 - 80, j);
        p.stun = Math.max(p.stun, 0.4);
        hit(r, x, y);
      }
      if (this.isHost && !r.gone) for (let i = -1; i < this.level.critters.length; i++) {
        const c = this.animal(i), q = c.mouth();
        if (c.st === 5 || Math.min(Math.hypot(q.x - x, q.y - y), Math.hypot(c.x - x, c.y - y)) > 38) continue;
        this.critterMsg({ t: 'cr', k: 'hit', i, n: 2 });
        hit(r, x, y); break;
      }
      if (!r.gone) { const s = this.level.solidAt(x, y, 4); if (s && s.kind !== 'sharkbody') { r.gone = true; this.spawnFx('hit', x, y); this.sound('land', x, y, 0.5); } }
    }
    this.rocks = this.rocks.filter(r => !r.gone);
  }
  raftOf(e) {
    if (e.local) return e.raftIdx(this);
    const m = e.snaps[e.snaps.length - 1];
    return m && m.rd ? m.rd[0] : -1;
  }
  critterMsg(m) {
    if (this.isHost) { const c = m.i < 0 ? this.shark : this.level.critters[m.i]; if (c) c.onMsg(m); }
    else if (this.online) this.net.sendHost(m);
  }
  hostWorld(dt) {
    if (this.level.arena) { this.fightHost(dt); return; }
    this.wevT -= dt; this.sevT -= dt;
    if (this.gateOpen()) {
      if (this.wevT <= 0) {
        this.wevT = rand(4.5, 7.5);
        const anyNear = this.entList.some(e => (e.local || e.has) && e.pts[PELV].x > 5800 && e.pts[PELV].x < 8400);
        if (anyNear) {
          const k = ['jelly', 'mines', 'piranha', 'eel', 'tentacle', 'piranha', 'eel'][Math.random() * 7 | 0];
          this.spawnEvent({ k, t0: this.time + EVENT_WARN[k], seed: Math.random() * 1e9 | 0 });
        }
      }
      if (this.sevT <= 0) {
        this.sevT = rand(7, 12);
        const cands = this.entList.filter(e => (e.local || e.has) && !e.down && !e.finished && (e.pts[PELV].x < 5900 || e.pts[PELV].x > 8400) && e.pts[PELV].x > 700 && (e.pts[PELV].x < 11500 || e.pts[PELV].x > 19200));
        if (cands.length) {
          const e = cands[Math.random() * cands.length | 0];
          this.spawnEvent({ k: 'meteor', t0: this.time + 0.2, seed: Math.random() * 1e9 | 0, x0: Math.round(e.pts[PELV].x + rand(-50, 350)) });
        }
      }
    }
    this.endT -= dt;
    if (this.endT <= 0) { this.endT = 0.5; this.checkEnd(); }
  }
  spawnEvent(ev) {
    ev.id = this.evId++;
    this.addEvent(ev);
    if (this.online) this.net.sendAll({ t: 'wev', ev: { id: ev.id, k: ev.k, t0: ev.t0, seed: ev.seed, x0: ev.x0 } });
  }
  addEvent(ev) {
    if (this.events.some(e => e.id === ev.id)) return;
    buildEvent(ev, this.level);
    this.events.push(ev);
    if (this.me) {
      const P = this.me.pts[PELV];
      if (ev.k === 'meteor') { if (Math.abs(ev.x0 - P.x) < 900) { this.toast('Meteor shower'); this.sound('warn', P.x, P.y); } }
      else if (P.x > 6000 && P.x < 8300) {
        const names = { jelly: 'Jellyfish rising', mines: 'Sea mines', piranha: 'Piranhas', eel: 'Eels in the tunnel', tentacle: 'Something is below you' };
        this.toast(names[ev.k]); this.sound('warn', P.x, P.y);
        if (ev.k === 'tentacle') this.shake = Math.max(this.shake, 6);
      }
    }
  }
  worldHazards(p, dt) {
    // animals that grab you, unless you're the one holding on to them
    const bites = (i, st) => {
      const c = this.animal(i);
      if (!st.includes(c.st) || p.hands.some(h => h && h.type === 'animal' && h.i === i)) return;
      const q = c.mouth();
      if (p.pts.some(o => Math.hypot(o.x - q.x, o.y - q.y) < 21 + o.r)) p.snatchBy(this, { i }, i < 0 ? 18 : 10, c.name);
    };
    bites(-1, [1, 2]);
    this.level.critters.forEach((c, i) => bites(i, [3]));
    if (!p.hitKeys) p.hitKeys = new Set();
    for (const h of this.hazards) {
      for (const q of p.pts) {
        if (Math.hypot(q.x - h.x, q.y - h.y) >= h.r + q.r) continue;
        if (h.idx != null) { // spiders and tentacles grab instead of hitting
          if (p.hazCd <= 0) p.snatchBy(this, { kind: h.kind, idx: h.idx, until: this.time + 1.8 }, 10, h.name);
          break;
        }
        if (h.once) { if (p.hitKeys.has(h.key)) break; p.hitKeys.add(h.key); }
        else if (p.hazCd > 0) break;
        const cx = h.cx != null ? h.cx : h.x, cy = h.cy != null ? h.cy : h.y;
        let nx = q.x - cx, ny = q.y - cy; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
        p.takeDamage(this, h.dmg, null, h.name, nx * h.kb, ny * h.kb - 120, p.pts.indexOf(q));
        if (h.stun) p.stun = Math.max(p.stun, h.stun);
        if (!h.once) p.hazCd = h.kind === 'piranha' ? 0.3 : 0.7;
        if (h.mine) this.broadcast({ t: 'bc', k: 'mine', id: h.mine.ev, i: h.mine.i, x: Math.round(h.x), y: Math.round(h.y) });
        else if (h.kind === 'eel' || h.kind === 'jelly') { this.fx('zap', q.x, q.y); this.sound('zap', q.x, q.y); }
        else { this.fx('hit', q.x, q.y); this.sound(h.kind === 'piranha' || h.kind === 'spider' ? 'bite' : 'punch', q.x, q.y, 0.7); }
        break;
      }
    }
  }
  checkProgress(p) {
    if (this.level.arena) return;
    const P = p.pts[PELV], cps = this.level.checkpoints;
    for (let i = p.cp + 1; i < cps.length; i++) {
      const c = cps[i];
      if (P.x > c.x - 10 && P.y < c.y + 40 && P.y > c.y - 450) {
        p.cp = i;
        if (this.isMe(p)) { this.toast(`Checkpoint: ${c.name}`); Sfx.play('checkpoint'); }
      }
    }
    if (!p.finished && this.gateOpen() && p.ko <= 0) {
      const F = this.level.finish;
      if (P.x > F.x1 && P.x < F.x2 && P.y > F.y1 && P.y < F.y2) {
        p.finished = true; p.finishTime = this.raceTime();
        p.releaseAll(this);
        this.reportFinish(p.id, +p.finishTime.toFixed(2));
        this.fx('confetti', P.x, P.y - 60);
        if (this.isMe(p)) Sfx.play('finish');
      }
    }
  }
  spawnPoint(p) {
    if (this.level.arena) return this.fightSpawn(p);
    const c = this.level.checkpoints[p.cp] || this.level.checkpoints[0];
    if (p.cp === 0) return { x: -400 + (p.slot % 12) * 78, y: 0 };
    return { x: c.x + rand(-10, 60), y: c.y };
  }

  // ================= events / effects =================
  sendEv(to, ev) {
    ev.t = 'ev'; ev.to = to;
    if (this.level.arena && (ev.k === 'hit' || ev.k === 'shot')) this.boostHit(ev);
    const e = this.ents.get(to);
    if (e && e.local) { this.evQueue.push(ev); return; }
    if (!this.online) return;
    if (this.isHost) { const r = this.roster.find(r => r.id === to); if (r) this.net.send(r.owner, ev); }
    else this.net.sendHost(ev);
  }
  broadcast(m) {
    this.applyBc(m);
    this.sendOthers(m);
  }
  sendOthers(m) {
    if (!this.online) return;
    if (this.isHost) this.net.sendAll(m); else this.net.sendHost(m);
  }
  applyBc(m) {
    switch (m.k) {
      case 'fx': this.spawnFx(m.kind, m.x, m.y, m.e); break;
      case 'feed': this.feedList.unshift({ text: m.text, t: 6 }); if (this.feedList.length > 6) this.feedList.length = 6; if (m.v) this.noteKill(m); break;
      case 'slow': this.startSlow(m); break;
      case 'crumble': {
        const s = this.level.crumbles[m.i];
        if (s && this.time - s.cr > 4.3) { s.cr = m.at; this.sound('crumble', s.x, s.y, 0.7); }
        break;
      }
      case 'limb': this.dropLimb(m); break;
      case 'rock': this.rocks.push(Object.assign({}, m)); if (this.rocks.length > 40) this.rocks.shift(); break;
      case 'rockhit': this.rocks = this.rocks.filter(r => r.n !== m.n); this.spawnFx('hit', m.x, m.y); this.sound('punch', m.x, m.y); break;
      case 'mine': {
        const ev = this.events.find(e => e.id === m.id);
        if (ev) ev.dead.add(m.i);
        this.spawnFx('boom', m.x, m.y); this.sound('boom', m.x, m.y); this.shakeAt(m.x, m.y, 10);
        break;
      }
      default: this.applyFight(m);
    }
  }
  fx(kind, x, y, e) {
    this.spawnFx(kind, x, y, e);
    if (this.online && kind !== 'bubbles') this.sendOthers({ t: 'bc', k: 'fx', kind, x: Math.round(x), y: Math.round(y), e });
  }
  // v, by: who was knocked out, and by whom
  feed(text, v, by) { this.broadcast({ t: 'bc', k: 'feed', text, v, by, rn: v && this.fight ? this.fight.n : 0 }); }
  triggerCrumble(s) {
    const i = this.level.crumbles.indexOf(s);
    if (i >= 0) this.broadcast({ t: 'bc', k: 'crumble', i, at: +this.time.toFixed(3) });
  }
  toast(text) { this.toastList = this.toastList.filter(t => t.text !== text); this.toastList.push({ text, t: 2.2 }); if (this.toastList.length > 3) this.toastList.shift(); }
  sound(name, x, y, vol = 1) {
    const cam = this.renderer.cam;
    const d = Math.hypot(x - cam.x, y - cam.y);
    Sfx.play(name, vol * clamp(1.25 - d / 900, 0, 1));
  }
  shakeAt(x, y, amt) {
    const cam = this.renderer.cam;
    const d = Math.hypot(x - cam.x, y - cam.y);
    if (d < 800) this.shake = Math.max(this.shake, amt * (1 - d / 800));
  }
  onHurt(p, dmg) {
    if (this.isMe(p)) { this.shake = Math.max(this.shake, 3 + dmg * 0.3); Sfx.play('hurt', 0.8); }
  }
  spawnFx(kind, x, y, e) {
    const P = this.particles;
    const add = o => P.push(Object.assign({ x, y, vx: 0, vy: 0, life: 0.5, max: 0.5, size: 3, color: '#fff', g: 0, drag: 1, kind: 'dot' }, o));
    switch (kind) {
      case 'hit':
        add({ kind: 'ring', size: 26, life: 0.2, max: 0.2 });
        break;
      case 'splash':
        for (let i = 0; i < 8 * (e || 1); i++) add({ vx: rand(-160, 160), vy: rand(-520, -150) * (e || 1) * 0.8, g: 1500, life: 0.8, max: 0.8, size: rand(2, 4), color: '#7f93a6' });
        this.sound('splash', x, y, 0.4 * (e || 1));
        break;
      case 'bubbles':
        for (let i = 0; i < (e || 1); i++) add({ kind: 'bubble', x: x + rand(-6, 6), vx: rand(-15, 15), vy: rand(-90, -50), life: 2.5, max: 2.5, size: rand(2, 4), color: '#7f93a6' });
        break;
      case 'slam':
        for (let i = 0; i < 8; i++) add({ vx: rand(-280, 280), vy: rand(-90, -10), life: 0.5, max: 0.5, size: rand(3, 6), color: '#999', drag: 0.93 });
        add({ kind: 'ring', size: 90, life: 0.35, max: 0.35, flat: true });
        break;
      case 'zap':
        for (let i = 0; i < 6; i++) { const a = rand(0, TAU), s = rand(100, 360); add({ vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.25, max: 0.25 }); }
        break;
      case 'blood':
        for (let i = 0; i < 10; i++) add({ vx: rand(-200, 200), vy: rand(-200, 120), life: 0.9, max: 0.9, size: rand(3, 5), color: '#b54242', drag: 0.94 });
        break;
      case 'debris':
        for (let i = 0; i < (e || 8); i++) add({ x: x + rand(-20, 20), y: y + rand(-20, 20), vx: rand(-260, 260), vy: rand(-340, 40), g: 1300, life: 0.9, max: 0.9, size: rand(4, 10), color: i % 2 ? '#777' : '#999' });
        break;
      case 'case': add({ vx: rand(-120, 120), vy: rand(-300, -180), g: 1400, life: 0.6, max: 0.6, size: 3.5, color: '#ccc' }); break;
      case 'flash': add({ kind: 'flash', size: 24, a: e, life: 0.06, max: 0.06 }); break;
      case 'power': add({ kind: 'ring', size: 46, life: 0.3, max: 0.3 }); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; add({ vx: Math.cos(a) * 190, vy: Math.sin(a) * 190, life: 0.3, max: 0.3 }); } break;
      case 'heal': for (let i = 0; i < 4; i++) add({ x: x + rand(-14, 14), vy: rand(-110, -50), life: 0.5, max: 0.5, color: '#b54242' }); break;
      case 'freeze': add({ kind: 'ring', size: FREEZE_R, life: 0.45, max: 0.45, color: '#b9d3de' }); add({ kind: 'ring', size: FREEZE_R * 0.7, life: 0.45, max: 0.45, color: '#b9d3de' }); break;
      case 'boom':
        for (let i = 0; i < 14; i++) { const a = rand(0, TAU), s = rand(80, 500); add({ vx: Math.cos(a) * s, vy: Math.sin(a) * s - 100, g: 600, life: 0.7, max: 0.7, size: rand(3, 6), color: '#999', drag: 0.95 }); }
        add({ kind: 'ring', size: 110, life: 0.35, max: 0.35 });
        break;
      case 'confetti':
        add({ kind: 'ring', size: 120, life: 0.5, max: 0.5 });
        break;
    }
  }

  // ================= sessions / rounds =================
  addLocal(p) { this.ents.set(p.id, p); this.locals.push(p); this.rebuildEntList(); }
  removeEnt(id) {
    this.ents.delete(id);
    this.locals = this.locals.filter(p => p.id !== id);
    for (const p of this.locals) {
      for (let h = 0; h < 2; h++) if (p.hands[h] && p.hands[h].type === 'player' && p.hands[h].id === id) p.hands[h] = null;
      p.grabbedBy = p.grabbedBy.filter(gb => gb.id !== id);
    }
    this.rebuildEntList();
  }
  assignSlots() { this.roster.forEach((r, i) => { const e = this.ents.get(r.id); if (e) e.slot = i; }); }
  setupHostWorld(name, color) {
    this.isHost = true; this.clockOffset = 0; this.clockSynced = true; this.slowLost = 0; this.slow = null; this.time = this.now();
    this.me = new Player(this.myPeer, name, color);
    this.roster = [{ id: this.myPeer, name, color, owner: this.myPeer }];
    this.addLocal(this.me); this.assignSlots();
    this.phase = 'lobby';
    this.me.respawn(this); this.me.invuln = 0;
    this.ui.refresh();
  }
  startSolo(name, color, bots) {
    this.online = false; this.myPeer = 'local';
    this.setupHostWorld(name, color);
    for (let i = 0; i < bots; i++) this.addBot();
  }
  startHost(name, color) {
    if (this.net) this.net.close();
    this.net = new Net(this);
    this.ui.menuMsg('Creating room...');
    this.net.host((id, code) => {
      this.online = true; this.myPeer = id; this.code = code;
      this.setupHostWorld(name, color);
    }, err => this.ui.menuMsg(err, true));
  }
  joinGame(code, name, color) {
    if (!code || code.length < 4) { this.ui.menuMsg('Enter the 5-letter room code from your friend.', true); return; }
    if (this.net) this.net.close();
    this.net = new Net(this);
    this.ui.menuMsg('Connecting...');
    this.net.join(code, id => {
      this.online = true; this.isHost = false; this.myPeer = id; this.code = code.toUpperCase();
      this.me = new Player(id, name, color);
      this.addLocal(this.me);
      this.net.sendHost({ t: 'hello', name, color });
      this.ui.menuMsg('Joined. Waiting for host...');
    }, err => this.ui.menuMsg(err, true));
  }
  addBot() {
    if (!this.isHost || this.roster.length >= 12) return;
    this.botN++;
    const id = this.myPeer + ':bot' + this.botN;
    const used = new Set(this.roster.map(r => r.name));
    const name = BOT_NAMES.find(n => !used.has(n)) || 'Bot ' + this.botN;
    const usedC = new Set(this.roster.map(r => r.color));
    const color = COLORS.find(c => !usedC.has(c)) || COLORS[this.botN % COLORS.length];
    const b = new Player(id, name, color, true);
    this.roster.push({ id, name, color, owner: this.myPeer, bot: true });
    this.addLocal(b); this.assignSlots();
    if (this.phase === 'race' && this.gateOpen()) { b.cp = this.startCp; }
    b.respawn(this);
    this.broadcastRoster();
  }
  removeBot() {
    const r = [...this.roster].reverse().find(r => r.bot);
    if (!r) return;
    this.roster = this.roster.filter(x => x !== r);
    this.removeEnt(r.id);
    this.broadcastRoster();
  }
  broadcastRoster() {
    this.assignSlots();
    if (this.online) this.net.sendAll({ t: 'roster', roster: this.roster });
    this.ui.refresh();
  }
  applyRoster(list) {
    this.roster = list;
    const ids = new Set(list.map(r => r.id));
    for (const r of list) {
      let e = this.ents.get(r.id);
      if (!e) {
        if (r.owner === this.myPeer) continue;
        e = new Remote(r.id, r.name, r.color); this.ents.set(r.id, e);
      }
      e.name = r.name; e.color = r.color;
    }
    for (const id of [...this.ents.keys()]) if (!ids.has(id) && !(this.me && id === this.me.id)) this.removeEnt(id);
    this.rebuildEntList(); this.assignSlots();
    this.ui.refresh();
  }
  startRace() {
    if (!this.isHost) return;
    this.useLevel(this.raceLevel);
    this.phase = 'race'; this.roundStart = +(this.time + 4).toFixed(3); this.fins = {};
    this.events = []; this.wevT = 6; this.sevT = 9;
    this.sendRound();
    this.onRoundStart();
  }
  sendRound() {
    if (this.online) this.net.sendAll(Object.assign({ t: 'round' }, this.roundInfo()));
    this.ui.refresh();
  }
  roundInfo() { return { phase: this.phase, rs: this.roundStart, fins: this.fins, sc: this.startCp, mode: this.mode, f: this.fight, to: this.fightTo }; }
  onRoundStart() {
    this.events = []; this.rocks = []; this.gibs = [];
    if (this.isHost) { for (const r of this.level.rafts) r.reset(); for (const c of this.level.critters) c.reset(); }
    for (const p of this.locals) {
      p.cp = this.startCp; p.finished = false; p.finishTime = 0; if (p.hitKeys) p.hitKeys.clear();
      if (p.ai) p.ai = null;
      p.respawn(this); p.invuln = 0;
    }
    for (const s of this.level.crumbles) s.cr = -99;
    this.ui.refresh();
  }
  reportFinish(id, rt) {
    if (this.isHost) {
      if (this.fins[id] != null || this.phase !== 'race') return;
      this.fins[id] = rt;
      const place = Object.keys(this.fins).length;
      this.feed(`${this.nameOf(id)} finished ${ordinal(place)} (${fmtTime(rt)})`);
      this.sendRound();
    } else this.net.sendHost({ t: 'fin', id, rt });
  }
  checkEnd() {
    if (!this.gateOpen()) return;
    const ids = this.roster.map(r => r.id);
    if (!ids.length) return;
    const nf = ids.filter(id => this.fins[id] != null).length, rt = this.raceTime();
    // only people count: nobody waits for the bots, and bots finishing does not rush anyone
    const ppl = this.roster.filter(r => !r.bot), people = ppl.map(r => this.fins[r.id]).filter(f => f != null);
    const over = people.length && (people.length === ppl.length ? rt - Math.max(...people) > 10 : rt - Math.min(...people) > 180);
    if (nf === ids.length || over || rt > 3600) { this.phase = 'results'; this.sendRound(); }
  }
  standings() {
    return this.roster.map(r => {
      const e = this.ents.get(r.id);
      return { id: r.id, name: r.name, color: r.color, bot: r.bot, fin: this.fins[r.id], x: e ? e.pts[PELV].x : -1e9, wins: this.fight && this.fight.wins[r.id] || 0 };
    }).sort((a, b) => {
      if (this.level.arena) return b.wins - a.wins;
      if (a.fin != null && b.fin != null) return a.fin - b.fin;
      if (a.fin != null) return -1;
      if (b.fin != null) return 1;
      return b.x - a.x;
    });
  }

  // ================= network handlers =================
  netTick(dt) {
    if (!this.online) return;
    this.netT -= dt;
    if (this.netT <= 0) {
      this.netT = 0.05;
      for (const p of this.locals) {
        const m = p.serialize(this);
        if (this.isHost) this.net.sendAll(m); else this.net.sendHost(m);
      }
    }
    if (this.isHost) {
      if (this.level.arena && (this.beastT -= dt) <= 0) {
        this.beastT = 0.06;
        if (this.beasts.length || this.beastsSent) this.net.sendAll(this.packBeasts());
        this.beastsSent = this.beasts.length > 0;
      }
      this.worldT -= dt;
      if (this.worldT <= 0 && this.level.arena) { this.worldT = 0.2; this.net.sendAll(this.packItems()); }
      else if (this.worldT <= 0) { this.worldT = 0.066; this.net.sendAll(Object.assign(this.shark.pack(+this.time.toFixed(3)), { c: this.level.critters.map(c => c.pack()), r: this.level.rafts.map(r => [+r.s.x.toFixed(1), +r.s.y.toFixed(1), +r.s.a.toFixed(3)]) })); }
    } else {
      this.pingT -= dt;
      if (this.pingT <= 0) { this.pingT = this.clockSynced ? 2 : 0.25; this.net.sendHost({ t: 'ping', c: performance.now() / 1000 }); }
    }
  }
  onHostMsg(m, from) {
    switch (m.t) {
      case 'hello': {
        if (this.roster.some(r => r.id === from)) return;
        const name = String(m.name || 'Player').slice(0, 14);
        let color = /^#[0-9a-fA-F]{6}$/.test(m.color) ? m.color : COLORS[this.roster.length % COLORS.length];
        this.roster.push({ id: from, name, color, owner: from });
        const e = new Remote(from, name, color); this.ents.set(from, e); this.rebuildEntList();
        this.net.send(from, {
          ...this.roundInfo(), t: 'welcome', you: from, roster: this.roster, hostTime: this.rawNow(), sl: this.slowLost, sm: this.slow,
          evs: this.events.map(ev => ({ id: ev.id, k: ev.k, t0: ev.t0, seed: ev.seed, x0: ev.x0, dead: [...ev.dead] }))
        });
        this.broadcastRoster();
        this.feed(`${name} joined the game`);
        break;
      }
      case 'st': {
        const e = this.ents.get(m.id);
        if (e && !e.local) e.push(m);
        this.net.sendAllExcept(from, m);
        break;
      }
      case 'ev': {
        const e = this.ents.get(m.to);
        if (e && e.local) this.evQueue.push(m);
        else { const r = this.roster.find(r => r.id === m.to); if (r && r.owner !== from) this.net.send(r.owner, m); }
        break;
      }
      case 'bc': this.applyBc(m); this.net.sendAllExcept(from, m); break;
      case 'fin': this.reportFinish(m.id, m.rt); break;
      case 'cr': this.critterMsg(m); break;
      case 'pick': this.givePick(m.id, m.by); break;
      case 'bm': this.onBeastMsg(m); break;
      case 'ping': this.net.send(from, { t: 'pong', c: m.c, h: this.rawNow() }); break;
    }
  }
  onClientMsg(m) {
    switch (m.t) {
      case 'welcome':
        this.clockOffset = m.hostTime - performance.now() / 1000; this.slowLost = m.sl || 0; this.slow = m.sm || null; this.time = this.now();
        this.phase = m.phase; this.roundStart = m.rs; this.fins = m.fins || {}; this.startCp = m.sc || 0;
        this.mode = m.mode || 'race'; this.fight = m.f; this.fightTo = m.to;
        if (this.phase === 'race') this.me.cp = this.startCp;
        if (this.mode === 'fight' && this.fight && this.phase !== 'lobby') this.useLevel(buildArena(this.fight.map, this.fight.rs));
        this.applyRoster(m.roster);
        for (const ev of m.evs || []) { ev.dead = new Set(ev.dead); this.addEvent(ev); }
        this.me.respawn(this); this.me.invuln = 0;
        if (this.level.arena) this.sitOut();
        this.ui.refresh();
        break;
      case 'roster': this.applyRoster(m.roster); break;
      case 'round': {
        const newRound = m.phase === 'race' && m.rs !== this.roundStart;
        const old = this.fight, won = m.f && m.f.win != null && (!old || old.win == null);
        this.phase = m.phase; this.roundStart = m.rs; this.fins = m.fins || {}; this.startCp = m.sc || 0;
        this.mode = m.mode || 'race'; this.fight = m.f; this.fightTo = m.to;
        if (this.phase === 'fight') {
          if (!this.level.arena || !old || old.n !== m.f.n) this.onFightRound();
          else if (won) this.fightWinFx();
        } else if (this.phase === 'lobby' && this.level.arena) this.enterLobby();
        else if (this.phase === 'race') this.useLevel(this.raceLevel);
        if (newRound) this.onRoundStart();
        this.ui.refresh();
        break;
      }
      case 'st': { const e = this.ents.get(m.id); if (e && !e.local) e.push(m); break; }
      case 'ev': this.evQueue.push(m); break;
      case 'bc': this.applyBc(m); break;
      case 'aw': if (this.level.arena) this.applyItems(m); break;
      case 'bs': if (this.level.arena && this.fight && m.rn === this.fight.n) { this.beastSnaps.push(m); if (this.beastSnaps.length > 30) this.beastSnaps.shift(); } break;
      case 'w': if (this.level.arena) break;
        this.sharkSnaps.push(m); if (this.sharkSnaps.length > 30) this.sharkSnaps.shift(); break;
      case 'wev': this.addEvent(m.ev); break;
      case 'pong': {
        const nowL = performance.now() / 1000, rtt = nowL - m.c, off = m.h + rtt / 2 - nowL;
        if (!this.clockSynced) { this.clockOffset = off; this.clockSynced = true; }
        else this.clockOffset = lerp(this.clockOffset, off, 0.15);
        this.ping = rtt;
        break;
      }
    }
  }
  onPeerLeft(peer) {
    const gone = this.roster.filter(r => r.owner === peer);
    if (!gone.length) return;
    this.roster = this.roster.filter(r => r.owner !== peer);
    for (const r of gone) { this.removeEnt(r.id); this.feed(`${r.name} left the game`); }
    this.broadcastRoster();
  }
  onHostLost() {
    if (this.lostShown) return;
    this.lostShown = true;
    this.ui.dialog('Lost connection to the host.', () => location.reload());
  }

  // ================= input =================
  setupInput() {
    addEventListener('keydown', e => {
      if (this.ui.typing(e)) return;
      const c = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(c)) e.preventDefault();
      this.keys[c] = true;
      if (e.repeat) return;
      Sfx.init();
      if (c === 'KeyH') this.ui.toggleHelp();
      if (c === 'KeyM') { Sfx.muted = !Sfx.muted; this.toast(Sfx.muted ? 'Sound off' : 'Sound on'); }
      if (c === 'Escape' && this.phase !== 'menu') { if (confirm('Leave this game?')) location.reload(); }
      const inp = this.me && this.me.input;
      if (!inp) return;
      if (c === 'KeyL' && this.isHost && this.phase === 'fight') { if (confirm('End this match?')) this.toLobby(); }
      if (c === 'Space' || (this.level.arena && (c === 'KeyW' || c === 'ArrowUp'))) inp.jumpP = 1;
      if (c === 'ShiftLeft' || c === 'ShiftRight') inp.diveP = 1;
      if (c === 'KeyF') inp.slamP = 1;
      if (c === 'KeyC') inp.shoveP = 1;
      if (c === 'KeyR') inp.respawnP = 1;
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = {}; this.mouse.l = this.mouse.r = false; });
    this.cv.addEventListener('mousedown', e => {
      Sfx.init();
      if (e.button === 0) { this.mouse.l = true; if (this.me) this.me.input.punchP = 1; }
      if (e.button === 2) { this.mouse.r = true; if (this.me) this.me.input.blockP = 1; }
    });
    addEventListener('mouseup', e => { if (e.button === 0) this.mouse.l = false; if (e.button === 2) this.mouse.r = false; });
    addEventListener('mousemove', e => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; });
    this.cv.addEventListener('contextmenu', e => e.preventDefault());
  }
  updateInput() {
    if (!this.me) return;
    const inp = this.me.input, k = this.keys;
    inp.left = k.KeyA || k.ArrowLeft; inp.right = k.KeyD || k.ArrowRight;
    inp.up = k.KeyW || k.ArrowUp; inp.down = k.KeyS || k.ArrowDown; inp.jump = k.Space;
    if (this.level.arena) { inp.grabL = k.KeyQ || k.KeyE; inp.grabR = !this.me.wep && inp.grabL; inp.fire = this.mouse.l; } // right click blocks
    else { inp.grabL = k.KeyQ || this.mouse.r; inp.grabR = k.KeyE || this.mouse.r; }
    const w = this.renderer.screenToWorld(this.mouse.x, this.mouse.y), N = this.me.pts[NECK];
    const dx = w.x - N.x, dy = w.y - N.y, l = Math.hypot(dx, dy) || 1;
    inp.ax = dx / l; inp.ay = dy / l;
  }
}
