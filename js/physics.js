'use strict';
// ---------- Verlet physics core ----------
const GRAV = 2000;      // px/s^2
const DT = 1 / 120;     // fixed physics step

class Pt {
  constructor(x, y, r, m) {
    this.x = x; this.y = y; this.px = x; this.py = y;
    this.r = r; this.m = m; this.im = 1 / m; this.baseIm = 1 / m;
    this.cn = null; this.cnx = 0; this.cny = 0; this.hs = 0; this.wet = false;
  }
  setPos(x, y) { this.x = this.px = x; this.y = this.py = y; }
  addVel(vx, vy, dt) { this.px -= vx * dt; this.py -= vy * dt; }
}

// mode: 0 = exact length, 1 = minimum length, 2 = maximum length
function solveStick(a, b, len, mode, stiff) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 0.0001;
  if (mode === 1 && d >= len) return;
  if (mode === 2 && d <= len) return;
  const w = a.im + b.im;
  if (w === 0) return;
  const k = (d - len) / d / w * stiff;
  a.x += dx * k * a.im; a.y += dy * k * a.im;
  b.x -= dx * k * b.im; b.y -= dy * k * b.im;
}

class Solid {
  constructor(o) {
    Object.assign(this, {
      type: 'box', x: 0, y: 0, hw: 10, hh: 10, r: 10, a: 0, vx: 0, vy: 0, va: 0,
      fric: 0.5, grip: true, bounce: 0, kind: 'rock', active: true,
      dmg: 0, kb: 0, kill: false, belt: 0, launch: 0, name: ''
    }, o);
    this.bound = this.type === 'box' ? Math.hypot(this.hw, this.hh) : this.r;
  }
  toLocal(wx, wy) {
    const c = Math.cos(this.a), s = Math.sin(this.a);
    const dx = wx - this.x, dy = wy - this.y;
    return [dx * c + dy * s, -dx * s + dy * c];
  }
  toWorld(lx, ly) {
    const c = Math.cos(this.a), s = Math.sin(this.a);
    return [this.x + lx * c - ly * s, this.y + lx * s + ly * c];
  }
  contains(x, y, pad = 0) {
    const R = this.bound + pad * 1.5, dx = x - this.x, dy = y - this.y;
    if (dx > R || dx < -R || dy > R || dy < -R) return false;
    if (this.type === 'circle') return Math.hypot(dx, dy) < this.r + pad;
    const [lx, ly] = this.toLocal(x, y);
    return Math.abs(lx) < this.hw + pad && Math.abs(ly) < this.hh + pad;
  }
}

// push particle out of a solid and apply friction / moving-surface velocity
function collidePt(p, s, dt) {
  if (!s.active) return false;
  const bx = p.x - s.x, by = p.y - s.y, R = s.bound + p.r;
  if (bx > R || bx < -R || by > R || by < -R) return false;
  let nx, ny, pen;
  if (s.type === 'circle') {
    const d = Math.sqrt(bx * bx + by * by), rr = s.r + p.r;
    if (d >= rr) return false;
    if (d < 1e-4) { nx = 0; ny = -1; } else { nx = bx / d; ny = by / d; }
    pen = rr - d;
  } else {
    const c = Math.cos(s.a), sn = Math.sin(s.a);
    const lx = bx * c + by * sn, ly = -bx * sn + by * c;
    const ex = s.hw + p.r, ey = s.hh + p.r;
    if (lx <= -ex || lx >= ex || ly <= -ey || ly >= ey) return false;
    const qx = p.px - s.x, qy = p.py - s.y;
    const plx = qx * c + qy * sn, ply = -qx * sn + qy * c;
    if (s.oneWay && ply > 4 - ey) return false; // solid from above only
    const penX = ex - Math.abs(lx), penY = ey - Math.abs(ly);
    const wasOutY = Math.abs(ply) >= ey - 0.5, wasOutX = Math.abs(plx) >= ex - 0.5;
    let nlx = 0, nly = 0;
    if (wasOutY && !wasOutX) { nly = ly < 0 ? -1 : 1; pen = penY; }
    else if (wasOutX && !wasOutY) { nlx = lx < 0 ? -1 : 1; pen = penX; }
    else if (penX < penY) { nlx = lx < 0 ? -1 : 1; pen = penX; }
    else { nly = ly < 0 ? -1 : 1; pen = penY; }
    nx = nlx * c - nly * sn; ny = nlx * sn + nly * c;
  }
  p.x += nx * pen; p.y += ny * pen;
  let svx = 0, svy = 0;
  if (s.vx || s.vy || s.va) { svx = (s.vx - s.va * (p.y - s.y)) * dt; svy = (s.vy + s.va * (p.x - s.x)) * dt; }
  if (s.belt && ny < -0.5) svx += s.belt * dt;
  let vx = p.x - p.px - svx, vy = p.y - p.py - svy;
  const vn = vx * nx + vy * ny;
  if (vn < 0) {
    vx -= nx * vn * (1 + s.bounce); vy -= ny * vn * (1 + s.bounce);
    const hs = -vn / dt; if (hs > p.hs) p.hs = hs;
  }
  const vn2 = vx * nx + vy * ny;
  const tx = vx - nx * vn2, ty = vy - ny * vn2;
  const fr = ny > -0.5 ? s.fric * 0.12 : s.fric; // walls and ceilings are slippery, floors grip
  vx -= tx * fr; vy -= ty * fr;
  p.px = p.x - vx - svx; p.py = p.y - vy - svy;
  p.cn = s; p.cnx = nx; p.cny = ny;
  return true;
}

// ---------- verlet rope ----------
class Rope {
  constructor(x, y, n, seg) {
    this.ax = x; this.ay = y; this.seg = seg; this.pts = [];
    for (let i = 0; i < n; i++) this.pts.push(new Pt(x, y + i * seg, 4, 2));
    this.pts[0].im = 0;
  }
  step(dt) {
    const p0 = this.pts[0]; p0.x = p0.px = this.ax; p0.y = p0.py = this.ay;
    for (let i = 1; i < this.pts.length; i++) {
      const p = this.pts[i];
      const vx = (p.x - p.px) * 0.996, vy = (p.y - p.py) * 0.996;
      p.px = p.x; p.py = p.y;
      p.x += vx; p.y += vy + GRAV * dt * dt;
    }
    for (let k = 0; k < 4; k++) this.solve();
  }
  solve() {
    const P = this.pts, s = this.seg;
    for (let i = 0; i < P.length - 1; i++) solveStick(P[i], P[i + 1], s, 0, 1);
    // long range attachment: no point may be further than its rest length from the anchor
    const a = P[0];
    for (let i = 2; i < P.length; i++) {
      const p = P[i], dx = p.x - a.x, dy = p.y - a.y, d = Math.hypot(dx, dy), L = i * s;
      if (d > L) { p.x = a.x + dx / d * L; p.y = a.y + dy / d * L; }
    }
  }
  nearest(x, y, maxD) {
    let best = -1, bd = maxD;
    for (let i = 2; i < this.pts.length; i++) {
      const d = Math.hypot(this.pts[i].x - x, this.pts[i].y - y);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
}
