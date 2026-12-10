'use strict';
// ---------- fight mode: power orbs, moving and breaking arena parts (added on to Game) ----------
// t: lasts this many seconds. uses: press R to use it.
const POWERS = [
  { name: 'Speed', t: 9, tip: 'run and jump faster' },
  { name: 'Rage', t: 9, tip: 'hit twice as hard' },
  { name: 'Shield', t: 15, tip: 'soaks up 70 damage' },
  { name: 'Feather', t: 10, tip: 'float, and jump in mid-air' },
  { name: 'Vampire', t: 12, tip: 'hurting others heals you' },
  { name: 'Ghost', t: 8, tip: 'nobody can see you' },
  { name: 'Blink', uses: 3, tip: 'press R to teleport where you aim' },
  { name: 'Freeze', uses: 1, tip: 'press R to freeze everyone nearby' },
  { name: 'Skyfall', uses: 1, tip: 'press R to drop meteors on everyone' },
  { name: 'Bulls', uses: 1, tip: 'press R to send a stampede' }
];
const FREEZE_R = 420, FREEZE_T = 1.9;

// which power someone has (works for friends' players too), or ''
function powerOf(e) {
  const k = e.local ? (e.pow ? e.pow.k : -1) : (e.pw || 0) - 1;
  return k >= 0 && POWERS[k] ? POWERS[k].name : '';
}

Object.assign(Game.prototype, {
  // ================= powers =================
  dropPower() {
    const L = this.level; let x = 0;
    for (let i = 0; i < 12; i++) { x = rand(-520, 520); if (floorBelow(L, x, -260, 900) != null) break; }
    this.fightBc({ k: 'item', id: 'p' + this.fight.n + '.' + (++this.dropN), pw: Math.random() * POWERS.length | 0, x: Math.round(x), y: -470, vx: 0, vy: 0 });
  },
  givePower(p, k) {
    const W = POWERS[k]; if (!W) return;
    p.pow = { k, t: W.t || 0, uses: W.uses || 0, hp: 70 };
    this.fx('power', p.pts[PELV].x, p.pts[PELV].y);
    if (this.isMe(p)) { this.toast(`${W.name}: ${W.tip}`); Sfx.play('checkpoint'); }
  },
  stepPower(p, dt) {
    p.runK = (powerOf(p) === 'Speed' ? 1.6 : 1) * (p.armor ? ARMORS[p.armor.k].run : 1);
    if (!p.pow) return;
    if (p.input.respawnP && p.pow.uses > 0) { this.usePower(p); if (p.pow && --p.pow.uses <= 0) p.pow = null; return; }
    if (p.pow.t && (p.pow.t -= dt) <= 0) p.pow = null;
  },
  usePower(p) {
    const P = p.pts[PELV], N = p.pts[NECK], x = Math.round(P.x), y = Math.round(P.y), id = p.id + ':p' + (++this.rockN), now = +this.time.toFixed(3);
    switch (powerOf(p)) {
      case 'Blink': {
        // as far along the aim as there is room for
        const { ax, ay } = p.input; let d = 0;
        for (let k = 12; k <= 250; k += 12) if (![[0, -38], [0, -10], [0, 23]].some(([ox, oy]) => this.level.solidAt(P.x + ax * k + ox, P.y + ay * k + oy, 8))) d = k;
        this.fx('power', N.x, N.y);
        p.releaseAll(this);
        for (const q of p.pts) { const vx = q.x - q.px; q.x += ax * d; q.y += ay * d; q.px = q.x - vx; q.py = q.y; }
        this.fx('power', P.x, P.y); this.sound('zap', P.x, P.y);
        break;
      }
      case 'Freeze': this.fightBc({ k: 'freeze', x, y, from: p.id }); break;
      case 'Skyfall': {
        const foes = this.others(p).filter(e => !e.down), n = 6;
        for (let i = 0; i < n; i++) {
          const fx = foes.length ? foes[i % foes.length].pts[PELV].x + (i < foes.length ? 0 : rand(-130, 130)) : rand(-400, 400);
          this.fightBc({ k: 'shot', n: id + '.' + i, w: W_METEOR, from: p.id, x: Math.round(fx), y: -580, as: [Math.PI / 2], at: now + 0.8 + i * 0.22 });
        }
        break;
      }
      case 'Bulls': {
        const s = p.input.ax < 0 ? -1 : 1, fl = floorBelow(this.level, P.x, P.y, 400), by = Math.round((fl == null ? P.y + 36 : fl) - 32); // along the ground
        for (let i = 0; i < 4; i++) this.fightBc({ k: 'shot', n: id + '.' + i, w: W_BULL, from: p.id, x: -s * 800, y: by, as: [s > 0 ? 0 : 3.1416], at: now + 0.6 + i * 0.22 });
        break;
      }
    }
  },
  freezeAll(m) {
    this.spawnFx('freeze', m.x, m.y); this.sound('zap', m.x, m.y);
    if (this.isHost) for (const b of this.beasts) if (b.from !== m.from && Math.hypot(b.x - m.x, b.y - m.y) < FREEZE_R) { b.air = false; b.set(6, FREEZE_T); }
    for (const p of this.locals) {
      const P = p.pts[PELV];
      if (p.ko > 0 || p.id === m.from || p.blockT > 0 || Math.hypot(P.x - m.x, P.y - m.y) > FREEZE_R) continue;
      p.frozen = FREEZE_T; p.releaseAll(this);
    }
  },
  // someone here is about to hurt somebody: rage hits harder, vampires heal
  boostHit(ev) {
    const p = this.ents.get(ev.from); if (!p || !p.local) return;
    const k = powerOf(p);
    if (k === 'Rage') { ev.dmg *= 1.9; ev.vx *= 1.3; ev.vy *= 1.3; }
    else if (k === 'Vampire' && p.ko <= 0) { p.hp = Math.min(MAX_HP, p.hp + ev.dmg * 0.7); this.fx('heal', p.pts[NECK].x, p.pts[NECK].y); }
  },
  // a shield takes the hit; returns the damage that gets through
  shieldHit(p, dmg) {
    if (powerOf(p) !== 'Shield') return dmg;
    const P = p.pts[NECK];
    p.pow.hp -= dmg; this.fx('zap', P.x, P.y); this.sound('clang', P.x, P.y);
    if (p.pow.hp > 0) return 0;
    const left = -p.pow.hp; p.pow = null; this.sound('crumble', P.x, P.y);
    return left;
  },

  // ================= breakable things =================
  // only the attacker's computer calls this; everyone applies the damage
  crack(s, d, from) {
    if (!s.active || !(s.hp > 0)) return;
    this.fightBc({ k: 'crack', i: this.level.solids.indexOf(s), d: Math.round(d), from, at: +this.time.toFixed(3) });
  },
  hitBlocks(p, spots, d) {
    this.level.solids.forEach((s, i) => {
      if (!(s.hp > 0) || !s.active || p.hitSet.has('b' + i)) return;
      if (!spots.some(q => s.contains(q.x, q.y, 9))) return;
      p.hitSet.add('b' + i); this.crack(s, d, p.id);
    });
  },
  applyCrack(m) {
    const s = this.level.solids[m.i]; if (!s || !s.active || !(s.hp > 0)) return;
    s.hp -= m.d; s.hurtT = this.time;
    if (s.hp > 0) { this.sound('land', s.x, s.y, 0.8); return; }
    if (s.kind === 'weight') { if (s.fell == null) s.fell = m.at; this.sound('clang', s.x, s.y); return; }
    s.active = false;
    this.spawnFx('debris', s.x, s.y, Math.min(16, 4 + s.hw * s.hh / 120)); this.sound('crumble', s.x, s.y);
    if (s.kind !== 'barrel') return;
    const o = this.ents.get(m.from);
    if (o ? o.local : this.isHost) this.fightBc({ k: 'boom', n: '', w: W_BARREL, from: m.from, x: Math.round(s.x), y: Math.round(s.y) });
  },

  // ================= arena parts that react to players =================
  stepArena(dt) {
    const L = this.level;
    for (const s of L.react) {
      let push = 0, n = 0;
      for (const e of this.entList) {
        if (e.down || !(e.local || e.has)) continue;
        const P = e.pts[PELV], [lx, ly] = s.toLocal(P.x, P.y);
        if (Math.abs(lx) < s.hw && ly < -s.hh && ly > -s.hh - 52) { push += lx / s.hw; n++; }
      }
      if (s.react === 'tilt') {
        s.va += (clamp(push, -2, 2) * 1.6 - s.a * 6 - s.va * 2.4) * dt;
        s.a += s.va * dt;
        if (Math.abs(s.a) > s.max) { s.a = Math.sign(s.a) * s.max; s.va = 0; }
      } else {
        const want = s.y0 + Math.min(s.depth, n * s.depth * 0.6);
        s.vy = clamp((want - s.y) * 1.2, -110, 75); s.y += s.vy * dt;
      }
    }
    // a falling weight smashes whatever it lands on
    if (this.isHost) for (const w of L.kin) if (w.kind === 'weight' && w.fell != null && !w.hit) for (const s of L.solids) {
      if (s.hp > 0 && s.active && s.kind !== 'weight' && Math.abs(s.x - w.x) < s.hw + w.hw && Math.abs(s.y - w.y) < s.hh + w.hh) this.crack(s, 999, '');
    }
    for (const s of L.kin) if (s.kind === 'weight' && s.fell != null && !s.hit && this.time > s.fell + 0.05 && s.y >= s.land - 1) { s.hit = true; this.spawnFx('slam', s.x, s.y + s.hh); this.sound('slam', s.x, s.y); this.shakeAt(s.x, s.y, 12); }
    for (const p of this.locals) {
      if (p.ko > 0 || this.time < p.portT) continue;
      const P = p.pts[PELV];
      for (const o of L.portals) {
        const go = this.portalFrom(o, P.x, P.y); if (!go) continue;
        p.releaseAll(this);
        for (const q of p.pts) { q.x += go.x; q.px += go.x; q.y += go.y; q.py += go.y; if (o.oneWay) q.py = lerp(q.y, q.py, 0.4); }
        p.portT = this.time + 0.7; this.fx('zap', P.x, P.y); this.sound('blip', P.x, P.y);
        break;
      }
    }
  },
  // how far to move something that just touched a portal, or null
  portalFrom(o, x, y) {
    if (Math.hypot(x - o.a.x, y - o.a.y) < o.r) return { x: o.b.x - o.a.x, y: o.b.y - o.a.y };
    if (!o.oneWay && Math.hypot(x - o.b.x, y - o.b.y) < o.r) return { x: o.a.x - o.b.x, y: o.a.y - o.b.y };
    return null;
  }
});
