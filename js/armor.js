'use strict';
// ---------- fight mode: body armor (added on to Game and Renderer) ----------
// hp: damage it takes before it breaks. run, kb: how fast you run and how far hits throw you while wearing it.
// Armor takes most of every hit, so arms and legs last longer too. It also tears off in place of a limb
// when you pull free of an animal.
const ARMORS = [
  { name: 'Body armor', hp: 60, run: 1, kb: 1, rare: 3, tip: 'takes most of the damage until it breaks' },
  { name: 'Heavy armor', hp: 110, run: 0.87, kb: 0.6, rare: 1, tip: 'very tough, but slows you down' }
];
const ARMOR_SOAK = 0.75, ARMOR_LIMB = 40; // share of each hit it takes, and what saving a limb costs it
for (const A of ARMORS) A.max = A.hp;

// what someone is wearing (works for friends' players too): { k, hp }, or null
function armorOf(e) {
  if (e.local) return e.armor;
  return e.ar > 0 ? { k: e.ak || 0, hp: e.ar } : null;
}

Object.assign(Game.prototype, {
  // host: armor lies around now and then
  stepArmorDrops(dt) {
    if ((this.armT -= dt) > 0) return;
    this.armT = rand(9, 14);
    if (this.items.filter(it => it.ar != null).length >= (this.roster.length > 4 ? 2 : 1)) return;
    const L = this.level; let x = 0;
    for (let i = 0; i < 12; i++) { x = rand(-520, 520); if (floorBelow(L, x, -260, 900) != null) break; }
    let r = Math.random() * ARMORS.reduce((s, a) => s + a.rare, 0), ar = 0;
    while ((r -= ARMORS[ar].rare) > 0) ar++;
    this.fightBc({ k: 'item', id: 'a' + this.fight.n + '.' + (++this.dropN), ar, x: Math.round(x), y: -470, vx: 0, vy: 0 });
  },
  // no use to someone already wearing something just as good
  wantsArmor(p, k) { return ARMORS[k] && !(p.armor && p.armor.hp >= ARMORS[k].hp); },
  giveArmor(p, k) {
    const A = ARMORS[k]; if (!A || !this.wantsArmor(p, k)) return;
    p.armor = { k, hp: A.hp };
    this.fx('power', p.pts[NECK].x, p.pts[NECK].y);
    if (this.isMe(p)) { this.toast(`${A.name}: ${A.tip}`); Sfx.play('checkpoint'); }
  },
  // armor takes its share; returns the damage that gets through. quiet: for damage that goes on and on
  armorHit(p, dmg, quiet) {
    const a = p.armor; if (!a || !(dmg > 0)) return dmg;
    const took = Math.min(a.hp, dmg * ARMOR_SOAK), N = p.pts[NECK];
    a.hp -= took;
    if (a.hp < 0.5) this.breakArmor(p);
    else if (!quiet) this.sound('clang', N.x, N.y, 0.7);
    return dmg - took;
  },
  // pulling free of an animal: the armor gives instead of an arm or leg
  armorSaves(p) {
    if (!p.armor || !this.level.arena) return false;
    p.armor.hp -= ARMOR_LIMB;
    if (p.armor.hp < 0.5) this.breakArmor(p);
    if (this.isMe(p)) this.toast('Your armor saved your limbs');
    return true;
  },
  breakArmor(p) {
    const N = p.pts[NECK];
    p.armor = null;
    this.fx('debris', N.x, N.y + 12, 9); this.sound('crumble', N.x, N.y);
    if (this.isMe(p) && p.hp > 0) this.toast('Your armor broke');
  }
});

Object.assign(Renderer.prototype, {
  // the armor itself, around (0, 0) in the middle of the chest, neck up. left: how much of it is left, 0 to 1
  armorShape(k, left) {
    const c = this.ctx, heavy = k === 1, main = heavy ? '#a9b1b8' : '#5d656c', lite = heavy ? '#d5dade' : '#878f96', dark = heavy ? '#747c83' : '#3d4349';
    c.lineJoin = c.lineCap = 'round';
    const body = heavy
      ? [[-11, -15], [-4, -16], [0, -12], [4, -16], [11, -15], [11, -2], [9, 13], [0, 16], [-9, 13], [-11, -2]]
      : [[-9, -15], [-4, -16], [0, -11], [4, -16], [9, -15], [8, -5], [10, 0], [9, 13], [-9, 13], [-10, 0], [-8, -5]];
    c.strokeStyle = '#000'; c.lineWidth = 3; c.beginPath(); body.forEach(([x, y]) => c.lineTo(x, y)); c.closePath(); c.stroke();
    this.poly(body, main);
    if (heavy) {
      this.poly([[-8, -12], [-1, -9], [-1, 1], [-8, -1]], lite); this.poly([[8, -12], [1, -9], [1, 1], [8, -1]], lite);
      for (const y of [4, 8]) this.seg(-8, y, 8, y, dark, 1.6);
      for (const s of [-1, 1]) { this.circle(s * 11, -12, 6.5, '#000'); this.circle(s * 11, -12, 5, lite); this.circle(s * 11, -12, 1.4, dark); }
    } else {
      this.poly([[-6, -9], [6, -9], [6, 0], [-6, 0]], lite);
      this.seg(-9, 3, 9, 3, dark, 2);
      for (const x of [-7, -2, 3]) { c.fillStyle = dark; c.fillRect(x, 6, 4, 5); }
    }
    if (left < 0.66) { c.strokeStyle = '#000'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-5, -12); c.lineTo(-1, -5); c.lineTo(-5, 0); c.lineTo(-2, 6); c.stroke(); }
    if (left < 0.33) { c.strokeStyle = '#000'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(8, -9); c.lineTo(3, -3); c.lineTo(6, 3); c.lineTo(1, 9); c.stroke(); }
  },
  // on somebody's body
  drawArmor(e) {
    const a = armorOf(e); if (!a || !ARMORS[a.k]) return;
    const c = this.ctx, N = e.pts[NECK], P = e.pts[PELV], H = e.pts[HEAD];
    c.save(); c.translate((N.x + P.x) / 2, (N.y + P.y) / 2); c.rotate(Math.atan2(P.y - N.y, P.x - N.x) - Math.PI / 2); c.scale(1, 0.85);
    this.armorShape(a.k, a.hp / ARMORS[a.k].max);
    c.restore();
    if (a.k !== 1) return;
    // a helmet goes with the heavy one
    c.save(); c.translate(H.x, H.y); c.rotate(Math.atan2(N.y - H.y, N.x - H.x) - Math.PI / 2);
    c.fillStyle = '#000'; c.beginPath(); c.arc(0, 0, 12, Math.PI, TAU); c.lineTo(12, 3); c.lineTo(-12, 3); c.fill();
    c.fillStyle = '#a9b1b8'; c.beginPath(); c.arc(0, 0, 10.6, Math.PI, TAU); c.lineTo(10.6, 1.5); c.lineTo(-10.6, 1.5); c.fill();
    this.seg(0, -10, 0, 1, '#d5dade', 2);
    c.restore();
  },
  // lying on the ground
  armorItem(it) {
    const c = this.ctx, p = it.p;
    c.save(); c.translate(p.x, p.y - 10); this.armorShape(it.ar, 1); c.restore();
  }
});
