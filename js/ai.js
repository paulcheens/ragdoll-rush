'use strict';
// ---------- simple bot brains (bots are simulated by the host) ----------
const WATER_WP = [[6250, 120], [6420, 300], [6560, 200], [6900, 120], [7220, 560], [7420, 580], [7630, 335], [7640, 330], [7820, 580], [7960, 450], [8120, 0], [8260, -215]];

function botThink(b, g, dt) {
  const inp = b.input, P = b.pts[PELV], L = g.level;
  const ai = b.ai || (b.ai = { stuck: 0, best: -1e9, jt: 0, wi: 0, hangT: 0, wander: 0, wdir: 1, breathe: 0, lastCp: -1 });
  inp.left = inp.right = inp.up = inp.down = inp.jump = inp.grabL = inp.grabR = 0;
  inp.ax = b.f; inp.ay = 0;
  if (b.ko > 0) return;
  ai.jt -= dt;
  if (b.snatched) { if (Math.random() < dt * 4) inp.jumpP = 1; return; }
  const x = P.x, y = P.y;
  const racing = g.gateOpen() && !b.finished;

  // pick fights with anyone close
  let near = null, nd = 75;
  for (const e of g.others(b)) {
    if (e.down) continue;
    const q = e.pts[PELV], d = Math.hypot(q.x - x, q.y - y);
    if (d < nd) { nd = d; near = e; }
  }
  if (near) {
    const q = near.pts[NECK], dx = q.x - b.pts[NECK].x, dy = q.y - b.pts[NECK].y, l = Math.hypot(dx, dy) || 1;
    if (Math.random() < dt * (racing ? 1.4 : 1.0)) { inp.ax = dx / l; inp.ay = dy / l; inp.punchP = 1; }
  }

  if (!racing) {
    ai.wander -= dt;
    if (ai.wander <= 0) { ai.wander = rand(0.5, 2); ai.wdir = Math.random() < 0.5 ? -1 : 1; if (Math.random() < 0.3) ai.wdir = 0; }
    if (ai.wdir > 0 && x < 560) inp.right = 1; else if (ai.wdir < 0 && x > -420) inp.left = 1;
    if (Math.random() < dt * 0.4 && b.sinceGround < 0.05) inp.jumpP = 1;
    return;
  }

  if (ai.lastCp !== b.cp) { ai.lastCp = b.cp; ai.wi = 0; ai.best = -1e9; ai.stuck = 0; }
  if (x > ai.best + 25) { ai.best = x; ai.stuck = 0; } else ai.stuck += dt;
  if (ai.stuck > (x > 11700 && x < 14000 ? 22 : 10) && b.cp < L.checkpoints.length - 1) {
    b.cp++;
    b.respawn(g);
    g.feed(`${b.name} took a bot shortcut`);
    return;
  }

  // too torn up to carry on: start again from the checkpoint
  if (b.lost && (!b.legs || !b.arms) && (ai.limp = (ai.limp || 0) + dt) > 3) { ai.limp = 0; inp.respawnP = 1; return; }

  const grounded = b.sinceGround < 0.06;
  const climbing = (b.hands[0] && b.hands[0].type !== 'player') || (b.hands[1] && b.hands[1].type !== 'player');

  // ---- gator swamp: take the raft ----
  if (x > 11740 && x < 13910 && y > -1000) {
    const Z = L.swamp, ri = b.raftIdx(g);
    if (ri >= 0) {
      const r = L.rafts[ri], dx = x - r.s.x;
      if (r.s.x > r.max - 6) { inp.right = 1; if (dx > 50 && ai.jt <= 0) { inp.jumpP = 1; ai.jt = 0.6; } }
      else if (dx < 52) inp.right = 1; else if (dx > 72) inp.left = 1;
      if (L.solids.some(s => s.kind === 'branch' && s.x > x - 40 && s.x < x + 110)) inp.down = 1;
    } else if (b.inWater) {
      const r = L.rafts.find(r => Math.abs(r.s.x - x) < 220);
      if (!r) inp.right = 1; else if (Math.abs(r.s.x - x) > 60) inp[r.s.x > x ? 'right' : 'left'] = 1;
      inp.up = 1;
      if (ai.jt <= 0) { inp.jumpP = 1; ai.jt = 0.5; }
      inp.grabL = inp.grabR = 1; inp.ax = 0.6; inp.ay = -0.6;
    } else if (x < Z.x1) {
      ai.wait = (ai.wait || 0) + dt;
      if (ai.wait > 12 || x < Z.x1 - 70 || L.rafts.some(r => r.s.x - r.s.hw < Z.x1 + 70)) inp.right = 1;
      if (grounded && x > Z.x1 - 30 && ai.jt <= 0) { inp.jumpP = 1; ai.jt = 0.5; }
    } else {
      inp.right = 1;
      if (x > 13850) { inp.grabL = inp.grabR = 1; inp.ax = 0.6; inp.ay = -0.6; }
      if (climbing && ai.jt <= 0) { inp.jumpP = 1; ai.jt = 0.4; }
    }
    return;
  }

  if (x > 18900) { raceBot(b, g, dt, ai, inp, grounded, climbing); return; } // see level2.js

  // ---- swimming ----
  if (b.inWater || (x > 6000 && x < 8290 && y > -230)) {
    while (ai.wi < WATER_WP.length - 1 && (Math.hypot(WATER_WP[ai.wi][0] - x, WATER_WP[ai.wi][1] - y) < 55 || WATER_WP[ai.wi][0] < x - 160)) ai.wi++;
    let [wx, wy] = WATER_WP[ai.wi];
    if (ai.wi === 7 && b.oxy < 95) { wx = 7630; wy = 320; ai.wi = 6; }
    const dx = wx - x, dy = wy - y;
    if (dx > 15) inp.right = 1; else if (dx < -15) inp.left = 1;
    if (dy > 15) inp.down = 1; else if (dy < -15) inp.up = 1;
    const sd = g.sharkDisp;
    if (Math.hypot(sd.x - x, sd.y - y) < 200 && Math.random() < dt * 3) inp.diveP = 1;
    if (ai.wi === WATER_WP.length - 1 && !b.headUnder) {
      inp.right = 1;
      if (ai.jt <= 0) { inp.jumpP = 1; ai.jt = 0.6; }
      inp.grabL = inp.grabR = 1; inp.ax = 0.7; inp.ay = -0.7;
    }
    return;
  }

  inp.right = 1;
  // ---- the wall ----
  if (x > 2380 && x < 2600 && y > -640 && b.cp >= 1) {
    inp.grabL = inp.grabR = 1; inp.ax = 0.42; inp.ay = -0.9;
    if (climbing) {
      ai.hangT += dt;
      if (ai.hangT > 0.3 && ai.jt <= 0) { inp.jumpP = 1; ai.jt = 0.35; ai.hangT = 0; }
    } else if (grounded && x > 2490 && ai.jt <= 0) { inp.jumpP = 1; ai.jt = 0.5; }
    return;
  }
  // ---- rope pit ----
  if ((x > 2980 && x < 3880 && y < -420) || (x > 17860 && x < 18110 && y < -950)) {
    const onRope = (b.hands[0] && b.hands[0].type === 'rope') || (b.hands[1] && b.hands[1].type === 'rope');
    inp.ax = 0.5; inp.ay = -0.86;
    if (onRope) {
      const r = (b.hands[0] && b.hands[0].rope) || b.hands[1].rope;
      const vx = (P.x - P.px) / DT;
      if (P.x > r.ax + 70 && vx > 120) { ai.release = 0.35; }
      else { inp.grabL = inp.grabR = 1; }
    } else {
      ai.release = (ai.release || 0) - dt;
      if (ai.release <= 0) inp.grabL = inp.grabR = 1;
      if (grounded && x > 3060 && (x < 4000 || x > 17885) && ai.jt <= 0) { inp.jumpP = 1; ai.jt = 0.6; }
    }
    return;
  }

  // ---- generic running ----
  const wallAhead = L.solidAt(x + 28, y - 4) || L.solidAt(x + 28, y + 18);
  let groundAhead = false;
  for (let k = 40; k <= 140; k += 25) if (L.solidAt(x + 50, y + k)) { groundAhead = true; break; }
  if (grounded && ai.jt <= 0 && (wallAhead || !groundAhead)) { inp.jumpP = 1; ai.jt = 0.45; }
  if (wallAhead && !grounded) { inp.grabL = inp.grabR = 1; inp.ax = 0.5; inp.ay = -0.85; }
  if (climbing && ai.jt <= 0) { inp.jumpP = 1; ai.jt = 0.4; }
  // dodge cannonballs / boulders
  for (const d of L.dyn) {
    if (d.kind !== 'ball' && d.kind !== 'boulder' && d.kind !== 'bull') continue;
    const dx = d.x - x;
    if (dx > -20 && dx < 170 && Math.abs(d.y - y) < 90) {
      if (d.kind === 'ball' && d.y < y - 40) { inp.down = 1; inp.right = 0; }
      else if (grounded && ai.jt <= 0 && dx < (d.kind === 'bull' ? 170 : 110)) { inp.jumpP = 1; ai.jt = 0.4; }
    }
  }
}
