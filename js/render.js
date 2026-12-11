'use strict';
// ---------- drawing: flat shapes on black ----------
// grey = solid or an animal, light grey = moves, hollow outline = can't be gripped, red = hurts
const C = {
  bg: '#000', solid: '#484848', move: '#8c8c8c', hollow: '#161616', line: '#8c8c8c', dim: '#333',
  text: '#ddd', mute: '#888', danger: '#b54242', water: '#10161d', surface: '#465563', gripDot: '#fff', animal: '#a3a3a3', lurk: '#4a4a4a', rock: '#ccc'
};
const FONT = 'Consolas, Menlo, "DejaVu Sans Mono", monospace';
const HURTS = new Set(['axe', 'sweeper', 'spike', 'lava', 'press', 'cactus']);
const HOLLOW = new Set(['ice', 'slime', 'gate']);

class Renderer {
  constructor(g) {
    this.g = g; this.cv = g.cv; this.ctx = this.cv.getContext('2d');
    this.cam = { x: 0, y: -200, z: 1 }; this.t = 0; this.camInit = false;
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = innerWidth; this.H = innerHeight;
    this.cv.width = this.W * this.dpr; this.cv.height = this.H * this.dpr;
  }
  screenToWorld(sx, sy) {
    const z = this.cam.z, dx = (sx - this.W / 2) / z, dy = (sy - this.H / 2) / z, a = -(this.roll || 0), c = Math.cos(a), s = Math.sin(a);
    return { x: this.cam.x + dx * c - dy * s, y: this.cam.y + dx * s + dy * c };
  }
  updateCamera(dt) {
    const g = this.g; let tx, ty;
    if (g.level.arena) { // the whole arena fits on screen
      this.cam.x = 0; this.cam.y = 0; this.cam.z = clamp(Math.min(this.W / ARENA_W, this.H / ARENA_H), 0.3, 1.6);
      this.killCam(dt);
      return;
    }
    this.roll = this.close = 0;
    if (g.me) {
      const P = g.me.pts[PELV];
      const vx = (P.x - P.px) / DT;
      tx = P.x + clamp(vx * 0.25, -140, 140) + g.me.f * 40; ty = P.y - 70;
      const q = this.zone;
      if (q) { ty += (q.camY || 0) * this.zoneK; if (q.roll) { const a = q.roll(g.time) + Math.PI; this.roll = (a - Math.floor(a / TAU) * TAU - Math.PI) * this.zoneK; } }
    } else { tx = (this.t * 140) % 18900; ty = -380 + Math.sin(this.t * 0.2) * 80; }
    if (!this.camInit || Math.abs(tx - this.cam.x) > 1600) { this.cam.x = tx; this.cam.y = ty; this.camInit = true; }
    const k = 1 - Math.exp(-dt * 5);
    this.cam.x = lerp(this.cam.x, tx, k); this.cam.y = lerp(this.cam.y, ty, k);
    this.cam.z = clamp(this.H / 760, 0.5, 1.6);
  }
  visible(x, y, r) { return x + r > this.vx1 && x - r < this.vx2 && y + r > this.vy1 && y - r < this.vy2; }

  // ---------- shape helpers ----------
  circle(x, y, r, col) { const c = this.ctx; c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
  ring(x, y, r, col, w = 1.5) { const c = this.ctx; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); }
  seg(x1, y1, x2, y2, col, w) { const c = this.ctx; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
  poly(pts, col) { const c = this.ctx; c.fillStyle = col; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.fill(); }
  box(x, y, w, h, fill = C.bg, line = C.line) { const c = this.ctx; c.fillStyle = fill; c.fillRect(x, y, w, h); c.strokeStyle = line; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); }
  text(str, x, y, size, col = C.text, align = 'left') {
    const c = this.ctx; c.font = `${size}px ${FONT}`; c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(str, x, y);
  }
  // text inside a box, centred on x
  label(str, x, y, size, col = C.text) {
    const c = this.ctx; c.font = `${size}px ${FONT}`;
    const w = Math.round(c.measureText(str).width + size * 1.6), h = Math.round(size * 2);
    this.box(Math.round(x - w / 2), Math.round(y - h / 2), w, h);
    this.text(str, x, y, size, col, 'center');
    return h;
  }

  // dt is slowed down in slow motion, real is not
  draw(dt, real = dt) {
    const g = this.g, c = this.ctx;
    this.findZone();
    if (this.drawFrozen(real)) return;
    this.t += dt;
    this.updateCamera(real);
    const z = this.cam.z, dpr = this.dpr;
    let sx = 0, sy = 0;
    if (g.shake > 0.2) { sx = rand(-1, 1) * g.shake; sy = rand(-1, 1) * g.shake; }
    g.shake *= Math.pow(0.004, real);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = C.bg; c.fillRect(0, 0, this.W, this.H);
    const s = z * dpr;
    c.setTransform(s, 0, 0, s, dpr * (this.W / 2 + sx) - this.cam.x * s, dpr * (this.H / 2 + sy) - this.cam.y * s);
    if (this.roll) { c.translate(this.cam.x, this.cam.y); c.rotate(this.roll); c.translate(-this.cam.x, -this.cam.y); }
    const far = this.roll ? Math.hypot(this.W, this.H) : 0, hw = (far || this.W) / 2 / z + 60, hh = (far || this.H) / 2 / z + 60; // turned round, the corners reach further
    this.vx1 = this.cam.x - hw; this.vx2 = this.cam.x + hw; this.vy1 = this.cam.y - hh; this.vy2 = this.cam.y + hh;
    c.lineCap = 'butt'; c.lineJoin = 'round';

    c.save();
    this.clipDark();
    this.drawWater();
    this.drawSigns();
    this.drawCheckpoints();
    if (!g.level.arena) this.drawZones('draw');
    this.drawArms();
    this.drawRopes();
    this.drawSolids();
    this.drawDyn();
    this.drawCannons();
    this.drawFans();
    this.drawWarnings();
    this.drawHazards();
    this.drawShark();
    this.drawCritters();
    if (g.level.arena) this.drawBeasts();
    this.drawGibs();
    if (g.level.arena) this.drawItems();
    if (!g.level.arena || g.phase !== 'fight' || g.time > g.fight.rs - 0.85) this.drawPlayers();
    this.drawRocks();
    if (g.level.arena) this.drawFight(); else this.drawZones('front');
    this.drawLasers();
    this.drawParticles();
    if (g.level.arena) this.drawSnow(dt);
    c.restore();
    this.drawEyes();
    if (this.zone && this.zone.over) this.zone.over(this, g.time, this.zoneK);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawHUD();
    if (this.zone && this.zone.invert && this.zoneK > 0.3) { c.save(); c.globalCompositeOperation = 'difference'; c.fillStyle = '#fff'; c.fillRect(0, 0, this.W, this.H); c.restore(); }
  }

  // the cave is black except around you and its lamps
  clipDark() {
    const v = this.g.level.cave, c = this.ctx, me = this.g.me;
    if (!v || this.vx2 < v.x1 || this.vx1 > v.x2) return;
    const x1 = this.vx1 - 100, x2 = this.vx2 + 100, y1 = this.vy1 - 100, y2 = this.vy2 + 100;
    const part = (ax, ay, bx, by) => { if (bx > ax && by > ay) c.rect(ax, ay, bx - ax, by - ay); };
    const spot = (x, y, r) => { c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU); };
    c.beginPath();
    part(x1, y1, v.x1, y2); part(v.x2, y1, x2, y2); part(v.x1, y1, v.x2, v.y1); part(v.x1, v.y2, v.x2, y2);
    for (const [x, y] of v.lamps) spot(x, y, 80);
    if (me) spot(me.pts[NECK].x, me.pts[NECK].y, 160);
    c.clip();
  }
  // animal eyes still show in the dark
  drawEyes() {
    for (const h of this.g.hazards) {
      if (h.kind !== 'bat' && h.kind !== 'spider') continue;
      for (const d of [-3, 3]) this.circle(h.x + d, h.y - 2, 1.8, '#fff');
    }
  }

  // ---------- world ----------
  drawWater() {
    const c = this.ctx, L = this.g.level;
    for (const w of L.waters) {
      if (!this.visible((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2, 1400)) continue;
      if (w.fall) for (let i = 0; i < 7; i++) { // over the edge it goes
        const y = w.y1 + 8 + ((this.t * 500 + i * 83) % 420); this.seg(w.x2 + i * 5, w.y1 + i * 2, w.x2 + 6 + i * 6, 640, C.water, 7); this.seg(w.x2 + 4 + i * 6, y, w.x2 + 5 + i * 6, y + 50, C.surface, 1.5);
      }
      c.fillStyle = w.col || C.water; c.beginPath(); c.rect(w.x1, w.y1, w.x2 - w.x1, w.y2 - w.y1);
      for (const a of L.airs) c.rect(a.x1, a.y1, a.x2 - a.x1, a.y2 - a.y1);
      c.fill('evenodd');
      this.seg(w.x1, w.y1, w.x2, w.y1, C.surface, 2);
      for (const a of L.airs) this.seg(a.x1, a.y2, a.x2, a.y2, C.surface, 2);
      if (w.flow) for (let i = 0; i < 16; i++) { const x = w.x1 + (i * 173 + this.t * w.flow * 0.8) % (w.x2 - w.x1 - 60), y = w.y1 + 14 + i * 37 % (w.y2 - w.y1 - 24); this.seg(x, y, x + 46, y, "#26323e", 2); }
    }
  }
  drawSigns() {
    for (const s of this.g.level.signs) {
      if (!this.visible(s.x, s.y, 500)) continue;
      this.text(s.text, s.x, s.y, s.big ? 20 : 13, s.big ? C.text : C.mute, 'center');
    }
  }
  drawCheckpoints() {
    const c = this.ctx, g = this.g, L = g.level;
    if (L.arena) return;
    L.checkpoints.forEach((cp, i) => {
      if (i === 0 || !this.visible(cp.x, cp.y, 120)) return;
      const got = g.me && g.me.cp >= i;
      this.seg(cp.x, cp.y, cp.x, cp.y - 90, C.line, 2);
      this.box(cp.x, cp.y - 90, 24, 16, got ? C.text : C.bg);
    });
    const F = L.finish;
    if (this.visible(F.flagX, F.y2, 400)) {
      c.strokeStyle = C.text; c.lineWidth = 2; c.strokeRect(F.x1, F.y2 - 200, F.x2 - F.x1, 200);
      this.text('FINISH', (F.x1 + F.x2) / 2, F.y2 - 216, 20, C.text, 'center');
    }
  }
  drawArms() {
    for (const s of this.g.level.kin) {
      if (!s.pivot || s.fell != null || !this.visible(s.pivot.x, s.pivot.y + s.len / 2, s.len)) continue;
      this.seg(s.pivot.x, s.pivot.y, s.x, s.y, C.line, 3);
      this.circle(s.pivot.x, s.pivot.y, 5, C.line);
    }
  }
  drawRopes() {
    const c = this.ctx;
    for (const r of this.g.level.ropes) {
      if (!this.visible(r.ax, r.ay + 200, 450)) continue;
      c.strokeStyle = '#aaa'; c.lineWidth = 3;
      c.beginPath(); r.pts.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.stroke();
    }
  }
  drawSolids() {
    const c = this.ctx, L = this.g.level, t = this.t;
    let num = 0;
    for (const o of L.portals || []) this.drawPortal(o);
    c.save(); c.translate(0, L.arena ? this.rise(3) : 0); for (const d of L.decos) this.poly(d.poly, C.solid); c.restore();
    for (const s of L.solids) {
      if (s.blink && !s.unseen && !s.active && this.visible(s.x, s.y, s.bound)) { // where it will come back
        c.setLineDash([4, 8]); c.strokeStyle = '#4a4a4a'; c.lineWidth = 1.5; c.strokeRect(s.x - s.hw, s.y - s.hh, s.hw * 2, s.hh * 2); c.setLineDash([]);
      }
      if (!s.active || s.unseen || s.kind === 'void' || !this.visible(s.x, s.y, s.bound)) continue;
      if (s.type === 'circle') { this.drawCircleSolid(s); continue; }
      const hw = s.hw, hh = s.hh;
      c.save();
      c.translate(s.x + (s.shaking || this.g.time - s.hurtT < 0.12 ? rand(-2, 2) : 0), s.y + (L.arena ? this.rise(num++) : 0)); if (s.a) c.rotate(s.a);
      if (HOLLOW.has(s.kind)) {
        c.fillStyle = C.hollow; c.fillRect(-hw, -hh, hw * 2, hh * 2);
        c.strokeStyle = C.line; c.lineWidth = 2; c.strokeRect(-hw + 1, -hh + 1, hw * 2 - 2, hh * 2 - 2);
      } else if (s.kind === 'spike') {
        c.fillStyle = C.danger; c.beginPath();
        for (let x = -hw; x < hw - 0.1; x += 16) { const x2 = Math.min(hw, x + 16); c.moveTo(x, -hh + 10); c.lineTo((x + x2) / 2, -hh - 14); c.lineTo(x2, -hh + 10); }
        c.fill();
        c.fillStyle = C.solid; c.fillRect(-hw - 0.5, -hh + 9, hw * 2 + 1, hh * 2 - 8);
      } else if (s.kind === 'block') {
        c.fillStyle = '#6a6a6a'; c.fillRect(-hw, -hh, hw * 2, hh * 2);
        c.strokeStyle = '#9a9a9a'; c.lineWidth = 2; c.strokeRect(-hw + 2, -hh + 2, hw * 2 - 4, hh * 2 - 4);
        c.strokeStyle = '#000'; c.lineWidth = 1.5; c.beginPath();
        if (s.hp < s.hp0 * 0.8) { c.moveTo(-hw * 0.7, -hh); c.lineTo(-hw * 0.1, -hh * 0.2); c.lineTo(-hw * 0.3, hh); }
        if (s.hp < s.hp0 * 0.45) { c.moveTo(hw, -hh * 0.5); c.lineTo(hw * 0.2, 0); c.lineTo(hw * 0.5, hh); c.moveTo(-hw * 0.1, -hh * 0.2); c.lineTo(hw * 0.2, 0); }
        c.stroke();
      } else if (s.kind === 'floe') {
        c.fillStyle = '#2a3940'; c.fillRect(-hw, -hh, hw * 2, hh * 2); c.fillStyle = '#d5e2e8'; c.fillRect(-hw, -hh, hw * 2, 5);
        c.strokeStyle = '#8fa6b0'; c.lineWidth = 2; c.strokeRect(-hw + 1, -hh + 1, hw * 2 - 2, hh * 2 - 2);
        c.strokeStyle = '#d5e2e8'; c.lineWidth = 1.5; c.beginPath();
        if (s.hp < s.hp0) { c.moveTo(-hw * 0.5, -hh); c.lineTo(-hw * 0.3, 0); c.lineTo(-hw * 0.45, hh); }
        if (s.hp < s.hp0 * 0.6) { c.moveTo(hw * 0.4, -hh); c.lineTo(hw * 0.15, 2); c.lineTo(hw * 0.5, hh); c.moveTo(-hw * 0.3, 0); c.lineTo(hw * 0.15, 2); }
        c.stroke();
      } else if (s.kind === 'icicle') {
        this.poly([[-hw - 2, -hh], [hw + 2, -hh], [3, hh - 8], [-3, hh - 8]], '#cfdde3'); this.poly([[-hw - 2, -hh], [-2, -hh], [-2, hh - 8], [-3, hh - 8]], '#f2f2f2'); this.poly([[-5, hh - 20], [5, hh - 20], [0, hh]], C.danger);
      } else if (s.kind === 'barrel') {
        c.fillStyle = '#8c8c8c'; c.fillRect(-hw, -hh, hw * 2, hh * 2);
        c.fillStyle = C.danger; c.fillRect(-hw, -7, hw * 2, 14);
        c.fillStyle = '#5a5a5a'; for (const y of [-hh, -hh + 9, hh - 12, hh - 3]) c.fillRect(-hw - 1.5, y, hw * 2 + 3, 3);
        c.fillStyle = '#ccc'; c.fillRect(-hw + 4, -hh + 4, 3, hh * 2 - 8);
      } else if (s.kind === 'weight') {
        c.fillStyle = C.move; c.fillRect(-hw, -hh, hw * 2, hh * 2 - 10);
        c.fillStyle = '#b5b5b5'; c.fillRect(-hw, -hh, hw * 2, 5);
        c.fillStyle = C.danger; c.beginPath();
        for (let x = -hw; x < hw - 1; x += 15) { const x2 = Math.min(hw, x + 15); c.moveTo(x, hh - 10); c.lineTo((x + x2) / 2, hh + 4); c.lineTo(x2, hh - 10); }
        c.fill();
      } else if (s.kind === 'plank') {
        c.fillStyle = C.move; c.fillRect(-hw, -hh, hw * 2, hh * 2);
        c.fillStyle = C.line; c.fillRect(-hw, -hh, hw * 2, 3);
        if (s.react === 'tilt') { c.rotate(-s.a); this.poly([[0, 2], [14, 30], [-14, 30]], C.text); }
        else for (const x of [-hw * 0.6, 0, hw * 0.6]) this.poly([[x - 7, -4], [x + 7, -4], [x, 5]], '#222');
      } else if (s.kind === 'pad') {
        c.fillStyle = '#fff'; c.fillRect(-hw, -hh, hw * 2, hh * 2);
      } else {
        // the half-pixel overlap hides seams between neighbouring blocks
        const e = s.pose || s.crumble || s.kind === 'raft' ? 0 : 0.5;
        c.fillStyle = HURTS.has(s.kind) ? C.danger : s.pose || s.kind === 'raft' ? C.move : C.solid;
        c.fillRect(-hw - e, -hh, hw * 2 + e * 2, hh * 2 + e);
        if (L.snow && s.kind === 'rock' && !s.pose && !s.buried) { // snow on top
          c.fillStyle = s.slick ? '#b9d3de' : '#dcdcdc'; c.fillRect(-hw - e, -hh, hw * 2 + e * 2, s.slick ? 5 : 8);
          if (!s.slick) for (let x = -hw + 4, i = 0; x < hw - 14; x += 24, i++) c.fillRect(x, -hh + 7, 12, 2 + i * 7 % 4);
        }
        if (s.kind === 'raft') { c.fillStyle = '#000'; for (let x = -hw + 38; x < hw - 5; x += 38) c.fillRect(x, -hh, 2, hh * 2); }
        else if (s.kind === 'blink') { c.fillStyle = '#e8e8e8'; c.fillRect(-hw, -hh, hw * 2, hh * 2); }
        else if (s.kind === 'piston') { c.fillStyle = s.hot(this.g.time) ? C.danger : '#ccc'; c.fillRect(-hw, -hh, hw * 2, 8); c.fillStyle = '#000'; c.fillRect(-hw, -hh + 26, hw * 2, 2); }
        else if (s.kind === 'train') {
          c.fillStyle = '#000'; c.fillRect(-hw + 8, -hh + 8, hw * 2 - 16, 3); for (let x = -hw + 30; x < hw; x += 56) c.fillRect(x, -hh + 18, 26, 16);
          for (const x of [-hw + 30, -hw + 64, hw - 64, hw - 30]) { this.circle(x, hh, 13, '#222'); this.ring(x, hh, 12, C.line, 2); }
        } else if (s.kind === 'cactus') { c.fillStyle = '#000'; for (let y = -hh + 6; y < hh - 4; y += 10) c.fillRect(-4, y, 8, 2); }
        else if (s.kind === 'crusher') { c.fillStyle = C.danger; c.fillRect(-hw, hh - 8, hw * 2, 8); }
        else if (s.kind === 'crumble') { c.strokeStyle = '#ccc'; c.lineWidth = 1.5; c.setLineDash([6, 5]); c.strokeRect(-hw + 1, -hh + 1, hw * 2 - 2, hh * 2 - 2); }
        else if (s.kind === 'belt') {
          c.fillStyle = '#aaa';
          const off = ((t * s.belt) % 30 + 30) % 30;
          for (let x = -hw + off; x < hw - 10; x += 30) c.fillRect(x, -hh, 10, 4);
        }
      }
      c.restore();
    }
  }
  drawCircleSolid(s) {
    if (this.drawRaceCircle(s)) return;
    const c = this.ctx;
    const n = s.kind === 'saw' ? 12 : 8, out = s.kind === 'saw' ? s.r * 1.12 : s.r + 10, inn = s.kind === 'saw' ? s.r * 0.85 : s.r * 0.8;
    const a0 = s.kind === 'saw' ? s.a || 0 : 0;
    const pts = [];
    for (let i = 0; i < n * 2; i++) { const a = a0 + i / (n * 2) * TAU, r = i % 2 ? inn : out; pts.push([s.x + Math.cos(a) * r, s.y + Math.sin(a) * r]); }
    this.poly(pts, C.danger);
  }
  drawDyn() {
    const st = this.g.level.stampede;
    if (st) {
      // burrows the herd comes out of and runs into
      const warn = this.g.time - Math.floor(this.g.time / st.period) * st.period < st.warn;
      this.ctx.fillStyle = '#000';
      this.ctx.fillRect(st.x1 - 90, st.y - 84, 80, 84); this.ctx.fillRect(st.x2 + 10, st.y - 84, 80, 84);
      if (warn && Math.sin(this.t * 25) > 0) this.text('!', st.x2 + 50, st.y - 40, 40, C.danger, 'center');
    }
    for (const d of this.g.level.dyn) {
      if (!this.visible(d.x, d.y, d.r + 20) || d.kind === 'sharkbody') continue;
      if (d.kind === 'bull') {
        const k = Math.sin(d.x * 0.06) * 10, x = d.x, y = d.y;
        for (const [ox, s] of [[-18, 1], [-10, -1], [18, 1], [26, -1]]) this.seg(x + ox, y + 8, x + ox + k * s, y + 30, C.animal, 5);
        this.poly([[x + 36, y - 14], [x - 8, y - 24], [x - 30, y - 12], [x - 46, y + 2], [x - 38, y + 14], [x - 18, y + 12], [x + 34, y + 12]], C.animal);
        this.seg(x - 34, y - 8, x - 52, y - 20, '#fff', 3); this.circle(x - 33, y - 3, 2, '#000');
        continue;
      }
      if (d.kind === 'snowball') {
        this.circle(d.x, d.y, d.r, '#e6e6e6');
        for (let i = 0; i < 3; i++) { const a = d.spin + i * 2.1; this.circle(d.x + Math.cos(a) * d.r * 0.5, d.y + Math.sin(a) * d.r * 0.5, d.r * 0.18, '#bdbdbd'); }
        continue;
      }
      if (this.drawRaceDyn(d)) continue;
      this.circle(d.x, d.y, d.r, C.danger);
      if (d.kind !== 'ball') { const a = d.spin || 0; this.seg(d.x, d.y, d.x + Math.cos(a) * d.r, d.y + Math.sin(a) * d.r, '#000', 2); }
    }
  }
  drawCannons() {
    for (const cn of this.g.level.cannons) {
      if (!this.visible(cn.x, cn.y, 80)) continue;
      this.ctx.fillStyle = C.move; this.ctx.fillRect(cn.dir < 0 ? cn.x - 36 : cn.x, cn.y - 13, 36, 26);
    }
  }
  drawFans() {
    for (const f of this.g.level.fans) {
      if (!this.visible((f.x1 + f.x2) / 2, f.y - 300, 500)) continue;
      for (let i = 0; i < 8; i++) {
        const x = f.x1 + 10 + (i * 37) % (f.x2 - f.x1 - 20);
        const y = f.y - 40 - ((this.t * 400 + i * 113) % 760);
        this.seg(x, y, x, y + 30, '#444', 1.5);
      }
      this.seg(f.x1 + 10, f.y, f.x2 - 10, f.y, '#aaa', 3);
    }
  }
  drawLasers() {
    const c = this.ctx, g = this.g, L = g.level;
    for (const l of L.lasers) {
      if (!this.visible(l.x1, (l.y1 + l.y2) / 2, 400)) continue;
      const st = L.laserState(l, g.time);
      if (!l.beam) { c.fillStyle = C.move; c.fillRect(l.x1 - 12, l.y1 - 16, 24, 16); }
      if (st === 2) this.seg(l.x1, l.y1, l.x2, l.y2, '#e04848', 6);
      else if (st === 1) { c.setLineDash([6, 8]); this.seg(l.x1, l.y1, l.x2, l.y2, C.danger, 1.5); c.setLineDash([]); }
    }
  }
  drawWarnings() {
    const c = this.ctx, g = this.g, t = g.time;
    const blink = Math.sin(t * 20) > 0;
    for (const ev of g.events) {
      const age = t - ev.t0;
      if (ev.k === 'meteor') {
        for (const it of ev.items) {
          const u = (t - it.ts) / 1.1;
          if (u < -0.2 || u > 1 || !this.visible(it.x, it.gy, 120)) continue;
          const r = 80 * (1 - Math.max(0, u) * 0.4);
          this.seg(it.x - r, it.gy - 2, it.x + r, it.gy - 2, C.danger, blink ? 4 : 2);
        }
      } else if (age < 0 && age > -EVENT_WARN[ev.k] - 0.1) {
        if (ev.k === 'eel') {
          for (const it of ev.items) if (this.visible(it.x, 400, 60)) this.ring(it.x, 412, 10, blink ? C.danger : C.dim, 2);
        } else if (ev.k === 'tentacle') {
          if (this.visible(ev.bx, 650, 200)) { c.setLineDash([6, 6]); this.ring(ev.bx, 660, 50, blink ? C.danger : C.dim, 2); c.setLineDash([]); }
        } else if (ev.k === 'piranha') {
          const x = ev.dir > 0 ? 6490 : 7270;
          if (this.visible(x, ev.yc, 120)) this.text('!', x, ev.yc, 30, blink ? C.danger : C.dim, 'center');
        }
      }
    }
  }
  drawHazards() {
    const c = this.ctx;
    for (const h of this.g.hazards) {
      if (!this.visible(h.x, h.y, h.r + 30)) continue;
      switch (h.kind) {
        case 'jelly':
          c.fillStyle = C.animal; c.beginPath(); c.arc(h.x, h.y, h.r, Math.PI, 0); c.fill();
          for (let i = -1; i <= 1; i++) this.seg(h.x + i * h.r * 0.6, h.y, h.x + i * h.r * 0.6, h.y + 22, C.animal, 1.5);
          break;
        case 'mine':
          for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI, dx = Math.cos(a) * (h.r + 6), dy = Math.sin(a) * (h.r + 6); this.seg(h.x - dx, h.y - dy, h.x + dx, h.y + dy, C.danger, 2); }
          this.circle(h.x, h.y, h.r, C.danger);
          break;
        case 'piranha': {
          const d = h.dir || 1;
          this.poly([[h.x + 13 * d, h.y], [h.x, h.y - 8], [h.x - 9 * d, h.y], [h.x - 18 * d, h.y - 7], [h.x - 18 * d, h.y + 7], [h.x - 9 * d, h.y], [h.x, h.y + 8]], C.animal);
          break;
        }
        case 'bat': {
          const w = Math.sin(this.t * 22 + h.x * 0.1) * 10;
          this.poly([[h.x - 20, h.y - w], [h.x - 6, h.y - 4], [h.x + 6, h.y - 4], [h.x + 20, h.y - w], [h.x + 5, h.y + 7], [h.x - 5, h.y + 7]], C.animal);
          break;
        }
        case 'spider':
          this.seg(h.x, h.top, h.x, h.y, '#777', 1);
          for (const d of [-1, 1]) for (let i = 0; i < 4; i++) {
            c.strokeStyle = C.animal; c.lineWidth = 3; c.beginPath(); c.moveTo(h.x, h.y); c.lineTo(h.x + d * 26, h.y - 22 + i * 10); c.lineTo(h.x + d * 34, h.y + i * 10); c.stroke();
          }
          this.circle(h.x, h.y, 17, C.animal);
          break;
        case 'meteor':
          this.seg(h.x, h.y, h.x + 50, h.y - 170, C.dim, 3);
          this.circle(h.x, h.y, h.r, C.danger);
          break;
        default:
          if (!this.drawRaceHazard(h)) this.circle(h.x, h.y, h.r, h.kind === 'blast' ? C.danger : C.animal);
      }
    }
  }
  drawShark() {
    const s = this.g.sharkDisp, c = this.ctx;
    if (!this.visible(s.x, s.y, 140)) return;
    c.save(); c.translate(s.x, s.y); c.rotate(s.a);
    if (Math.cos(s.a) < 0) c.scale(1, -1);
    this.sharkShape(s.tail, s.jaw);
    c.restore();
  }
  sharkShape(tail, jaw) {
    const c = this.ctx, col = C.animal;
    c.save(); c.translate(-58, 0); c.rotate(Math.sin(tail) * 0.35);
    this.poly([[4, 0], [-40, -32], [-30, 0], [-40, 26]], col);
    c.restore();
    this.poly([[80, 2], [40, -20], [10, -24], [-10, -54], [-24, -20], [-64, -4], [-64, 4], [-10, 18], [40, 18]], col);
    this.poly([[81, 4], [44, 8], [72, 6 + jaw * 20]], C.water);
    this.circle(50, -6, 3, '#000');
  }
  gatorShape(col, m, wag) {
    this.poly([[-30, -10], [-92, wag], [-30, 10]], col);
    this.poly([[-34, -10], [-10, -14], [14, -13], [22, -8], [22, 8], [-10, 13], [-34, 10]], col);
    this.poly([[16, -10], [22, -14], [28, -10], [64, -6 - m * 16], [64, -1 - m * 14], [18, 2]], col);
    this.poly([[18, 1], [62, 3 + m * 12], [60, 7 + m * 12], [18, 10]], col);
    if (m) for (let t = 0; t < 4; t++) { const x = 32 + t * 9, y = -m * 14 * (x - 18) / 46; this.poly([[x - 3, y], [x + 3, y], [x, y + 6]], '#ddd'); }
    this.circle(22, -13, 3, '#fff');
  }
  drawRocks() {
    const g = this.g;
    for (const p of g.level.rockPiles) if (this.visible(p.x, p.y, 40)) for (const [dx, dy] of [[-9, 6], [9, 6], [0, 17]]) { this.circle(p.x + dx, p.y - dy, 8, '#000'); this.circle(p.x + dx, p.y - dy, 7, C.rock); }
    for (const r of g.rocks) if (r.cx != null) this.circle(r.cx, r.cy, 7, C.rock);
  }
  // ---------- fight mode ----------
  // when a round starts, the arena's pieces fly up into place one after another
  rise(i) {
    const g = this.g; if (g.phase !== 'fight' || !g.fight) return 0;
    const k = clamp((g.fight.rs - g.time - 0.8 - (i % 7) * 0.06) / 0.6, 0, 1);
    return 1000 * k * k;
  }
  // a weapon drawn from the hand outwards, pointing along angle a; kick is 1 just after a shot, then fades to 0
  weapon(w, x, y, a, kick = 0, size = 0.68) {
    const c = this.ctx, W = WEAPONS[w]; if (!W) return;
    c.save(); c.translate(x, y); c.rotate(a); if (Math.cos(a) < 0) c.scale(1, -1);
    c.translate(-kick * 7, 0); c.rotate(-kick * 0.22); c.scale(size, size);
    c.drawImage(weaponSprite(W.name), -70, -42, 190, 80);
    if (kick > 0 && W.name === 'Minigun') { c.fillStyle = '#fff'; c.fillRect(8, -11 + (this.t * 90 % 14), 40, 1.6); }
    c.restore();
  }
  icon(name, x, y, size, col, w = 2) {
    const c = this.ctx; if (!POWER_ICONS[name]) return;
    c.save(); c.translate(x, y); c.scale(size, size); c.lineCap = c.lineJoin = 'round'; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); POWER_ICONS[name](c); c.stroke(); c.restore();
  }
  drawPortal(o) {
    const c = this.ctx;
    if (o.oneWay) {
      c.setLineDash([10, 10]); c.lineDashOffset = -this.t * 40;
      this.seg(o.a.x - o.r, o.a.y - 60, o.a.x + o.r, o.a.y - 60, '#fff', 2); this.seg(o.b.x - o.r, o.b.y, o.b.x + o.r, o.b.y, '#fff', 2);
      c.setLineDash([]); c.lineDashOffset = 0; return;
    }
    for (const q of [o.a, o.b]) {
      this.circle(q.x, q.y, o.r, '#1c1c1c');
      c.setLineDash([16, 9]); c.lineDashOffset = -this.t * 50; this.ring(q.x, q.y, o.r, '#fff', 3);
      c.lineDashOffset = this.t * 40; this.ring(q.x, q.y, o.r * 0.6, C.line, 2); c.setLineDash([]); c.lineDashOffset = 0;
    }
  }
  drawItems() {
    const g = this.g;
    for (const it of g.items) {
      const p = it.p, W = WEAPONS[it.w];
      if (it.pw != null) { // power orb
        const y = p.y - 10 + Math.sin(this.t * 3) * 3, r = 13 + Math.sin(this.t * 5);
        this.circle(p.x, y, r + 2, '#000'); this.circle(p.x, y, r, '#fff'); this.ring(p.x, y, r + 4, '#777', 1);
        this.icon(POWERS[it.pw].name, p.x, y, 0.95, '#000', 2.4);
        continue;
      }
      if (it.age > 13 && Math.sin(this.t * 20) > 0) continue; // about to vanish
      if (it.ar != null) this.armorItem(it);
      else if (it.am <= 0 && !W.melee) this.ctx.globalAlpha = 0.4;
      if (W) this.weapon(it.w, p.x - (it.live ? 0 : 8), p.y, it.live ? (W.thrust ? Math.atan2(p.y - p.py, p.x - p.px) : it.age * 14) : 0);
      this.ctx.globalAlpha = 1;
      if (!it.by && !p.cn) { const y = p.y - (it.ar != null ? 22 : 0); this.seg(p.x - 12, y - 26, p.x, y - 6, C.mute, 1); this.seg(p.x + 12, y - 26, p.x, y - 6, C.mute, 1); this.seg(p.x - 16, y - 26, p.x + 16, y - 26, C.text, 2); }
    }
  }
  drawFight() {
    const g = this.g, c = this.ctx, L = g.level;
    for (const b of g.bullets) {
      const W = WEAPONS[b.w], early = b.t - g.time;
      if (early > 0.02) { // on its way: warn where it will come in
        if (b.w === W_METEOR) { c.setLineDash([8, 8]); this.seg(b.x, -600, b.x, 600, C.danger, 1.5); c.setLineDash([]); }
        else if (Math.sin(this.t * 25) > 0) this.text('!', b.x < 0 ? this.vx1 + 110 : this.vx2 - 110, b.y - 10, 34, C.danger, 'center');
        continue;
      }
      if (b.w === W_BULL) {
        const s = b.vx > 0 ? -1 : 1, k = Math.sin(b.x * 0.06) * 10, x = b.x, y = b.y, at = v => v.map(([px, py]) => [x + px * s, y + py]);
        for (const [ox, q] of [[-18, 1], [-10, -1], [18, 1], [26, -1]]) this.seg(x + ox * s, y + 8, x + ox * s + k * q, y + 32, C.animal, 5);
        this.poly(at([[36, -14], [-8, -24], [-30, -12], [-46, 2], [-38, 14], [-18, 12], [34, 12]]), C.animal);
        this.seg(x - 34 * s, y - 8, x - 52 * s, y - 20, '#fff', 3); this.circle(x - 33 * s, y - 3, 2, '#000');
      } else if (b.w === W_METEOR) {
        this.seg(b.x, b.y, b.x, b.y - 120, '#555', 12); this.seg(b.x, b.y, b.x, b.y - 70, C.move, 18);
        this.circle(b.x, b.y, 16, '#000'); this.circle(b.x, b.y, 14, C.danger); this.circle(b.x - 4, b.y - 3, 4, '#7d2c2c');
      } else if (W.name === 'Rocket') {
        c.save(); c.translate(b.x, b.y); c.rotate(Math.atan2(b.vy, b.vx)); c.scale(1.2, 1.2);
        this.poly([[-14, -4], [-26 - rand(0, 12), 0], [-14, 4]], C.danger);
        this.poly([[-15, -10], [-4, -4], [-4, 4], [-15, 10]], C.move); this.poly([[-14, -4], [8, -4], [8, 4], [-14, 4]], '#ddd'); this.poly([[8, -4], [17, 0], [8, 4]], C.danger);
        c.restore();
      } else if (W.name === 'Grenades') {
        this.weapon(b.w, b.x, b.y, this.t * 9 + b.life * 3, 0, 0.8);
        if (b.life < 0.5 && Math.sin(this.t * 40) > 0) this.ring(b.x, b.y, 15, C.danger, 2);
      } else if (W.home) {
        const w = Math.sin(this.t * 24 + b.x * 0.05) * 9;
        this.poly([[b.x - 17, b.y - w], [b.x - 5, b.y - 4], [b.x + 5, b.y - 4], [b.x + 17, b.y - w], [b.x + 4, b.y + 6], [b.x - 4, b.y + 6]], C.animal);
        for (const d of [-2.5, 2.5]) this.circle(b.x + d, b.y - 1, 1.5, '#000');
      } else if (W.pull) {
        this.circle(b.x, b.y, 12, '#000'); this.ring(b.x, b.y, 12, '#fff', 2);
        this.ring(b.x, b.y, 12 + W.pull * 0.5 * (1 - (this.t * 1.4) % 1), '#555', 1);
      } else if (W.boom) {
        this.circle(b.x, b.y, W.r, W.fuse && b.life < 0.5 && Math.sin(this.t * 40) > 0 ? C.danger : '#ddd');
        if (!W.fuse) this.seg(b.x, b.y, b.x - b.vx * 0.03, b.y - b.vy * 0.03, '#888', 4);
      } else if (W.bounce) this.circle(b.x, b.y, W.r, '#fff');
      else this.seg(b.x, b.y, b.x - b.vx * 0.012, b.y - b.vy * 0.012, '#fff', 3);
    }
    if (L.killY < ARENA_KILL - 1) { c.fillStyle = C.danger; c.fillRect(-1600, L.killY - 10, 3200, 2000); }
    // arrows for anyone off the screen
    for (const e of g.entList) {
      const P = e.pts[PELV];
      if (e.down || !(e.local || e.has)) continue;
      const x1 = this.vx1 + 80, x2 = this.vx2 - 80, y1 = this.vy1 + 130, y2 = this.vy2 - 80;
      if (P.x > x1 - 20 && P.x < x2 + 20 && P.y > y1 - 70 && P.y < y2 + 20) continue;
      const x = clamp(P.x, x1, x2), y = clamp(P.y, y1, y2), a = Math.atan2(P.y - y, P.x - x), at = (r, d) => [x + Math.cos(a + d) * r, y + Math.sin(a + d) * r];
      this.poly([at(14, 0), at(12, 2.4), at(12, -2.4)], e.color);
    }
  }
  drawFightHUD() {
    const g = this.g, c = this.ctx, W = this.W, H = this.H, me = g.me, f = g.fight, mid = Math.round(W / 2);
    const n = g.roster.length, bw = Math.min(130, Math.floor((W - 32) / n) - 6), x0 = Math.round(mid - (n * (bw + 6) - 6) / 2);
    g.roster.forEach((r, i) => {
      const x = x0 + i * (bw + 6), e = g.ents.get(r.id), out = !e || e.down, wins = String(f.wins[r.id] || 0);
      this.box(x, 12, bw, 26, C.bg, f.win === r.id ? '#fff' : C.line);
      c.globalAlpha = out ? 0.35 : 1;
      c.fillStyle = r.color; c.fillRect(x + 8, 21, 8, 8);
      c.save(); c.beginPath(); c.rect(x + 20, 12, bw - 42, 26); c.clip(); this.text(r.name, x + 23, 25, 12, r.id === me.id ? '#fff' : '#aaa'); c.restore();
      this.text(wins, x + bw - 8, 25, 14, '#fff', 'right');
      c.globalAlpha = 1;
    });
    this.text(`Round ${f.rd || 1}  ${g.level.name}  First to ${g.fightTo}`, mid, 54, 12, C.mute, 'center');
    this.drawFeed(58);
    const rows = [['Health', me.hp / MAX_HP * 100, 25], ['Grip', me.stam, 25]];
    if (me.armor) rows.splice(1, 0, ['Armor', me.armor.hp / ARMORS[me.armor.k].max * 100, 0, '#7f9bb0']);
    if (me.inWater || me.oxy < 100) rows.push(['Air', me.oxy, 30]);
    const byy = this.drawBars(rows);
    const w = me.wep && WEAPONS[me.wep.w];
    this.text(w ? w.name + (w.melee ? '' : '  ' + me.wep.am) : 'Fists', 16, byy - 14, 14, '#fff');
    if (w) c.drawImage(weaponSprite(w.name), 120, byy - 38, 100, 42);
    if (me.pow) {
      const q = POWERS[me.pow.k], y = byy - 60;
      this.box(16, y - 15, 220, 30); this.icon(q.name, 34, y, 1, '#fff');
      this.text(q.name + (q.uses ? '  R x' + me.pow.uses : ''), 54, y - (q.t ? 4 : 0), 13, '#fff');
      if (q.t) { c.fillStyle = '#bbb'; c.fillRect(54, y + 6, 170 * clamp(q.name === 'Shield' ? me.pow.hp / 70 : me.pow.t / q.t, 0, 1), 4); }
    }

    if (g.online && g.code) this.text(`Room ${g.code}`, 16, 24, 12, C.mute);
    this.text(g.isHost ? 'L: end match   H: controls' : 'H: controls', W - 16, H - 22, 12, C.text, 'right');
    if (g.phase === 'fight') {
      const u = g.time - f.rs;
      if (f.win != null) this.label(f.win === 'draw' ? 'Draw' : f.win === me.id ? 'You win' : `${g.nameOf(f.win)} wins`, mid, H * 0.24, 28, '#fff');
      else if (u < 0) this.label('Ready', mid, H * 0.24, 28, '#fff');
      else if (u < 0.6) this.label('Fight', mid, H * 0.24, 28, '#fff');
      else if (me.ko > 0) this.label('You\'re out', mid, H * 0.24, 16, '#e07070');
    }
    if (me.ko <= 0 && me.grabbedBy.length) this.label(`Grabbed - mash SPACE (${7 - me.struggle})`, mid, H * 0.8, 14, '#fff');
    if (me.ko <= 0 && me.snatched) this.label(`Snatched - mash SPACE (${6 - me.snatched.n})`, mid, H * 0.8, 14, '#fff');
    this.drawToasts();
  }
  drawCritters() {
    const c = this.ctx, g = this.g;
    g.level.critters.forEach((q, i) => {
      if (!this.visible(q.x, q.y, 140)) return;
      const hunting = q.st >= 2 && q.st <= 4;
      // marks where a gator is about to come up
      if (q.kind === 'gator' && q.st === 2) { c.setLineDash([6, 6]); this.seg(q.x, q.zone.y1, q.x, q.zone.y1 - 130, C.danger, 2); c.setLineDash([]); }
      if (q.kind === 'eagle' && q.st === 2) this.text('!', q.x, q.y - 40, 26, C.danger, 'center');
      c.save(); c.translate(q.x, q.y);
      if (q.kind === 'gator') {
        // lurking: barely visible except for the eyes
        const col = hunting || q.st === 6 ? C.animal : C.lurk, m = q.st === 3 ? 1 : q.st === 4 ? 0.25 : 0;
        c.rotate(q.a); if (Math.cos(q.a) < 0) c.scale(1, -1);
        this.gatorShape(col, m, Math.sin(this.t * (hunting ? 14 : 4) + i) * 8);
      } else {
        const col = C.animal, w = q.st === 3 ? -34 : Math.sin(this.t * (q.st === 2 ? 20 : 9)) * 26, d = Math.cos(q.a) < 0 ? -1 : 1;
        this.poly([[-4, -2], [-34, w * 0.7], [-74, w], [-40, 10], [-4, 10]], col);
        this.poly([[4, -2], [34, w * 0.7], [74, w], [40, 10], [4, 10]], col);
        this.poly([[-26 * d, 4], [-12 * d, -6], [14 * d, -8], [24 * d, -12], [38 * d, -4], [24 * d, 0], [12 * d, 10], [-12 * d, 10], [-30 * d, 14]], col);
        for (const x of [-5, 5]) this.seg(x, 8, x, 20, '#ddd', 2.5);
        this.circle(26 * d, -7, 1.8, '#fff');
      }
      c.restore();
    });
  }
  // arms and legs that came off
  drawGibs() {
    const c = this.ctx;
    for (const o of this.g.gibs) {
      const a = o.pts[0]; if (!this.visible(a.x, a.y, 60)) continue;
      c.save(); c.globalAlpha = clamp(o.life, 0, 1); c.lineCap = "round";
      for (const [col, w] of [["#000", 8], [shade(o.color, -0.2), 5]]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); for (const p of o.pts) c.lineTo(p.x, p.y); c.stroke(); }
      this.circle(a.x, a.y, 3, C.danger);
      c.restore();
    }
  }
  drawPlayers() {
    const g = this.g;
    for (const e of g.entList) if (e !== g.me) this.drawStick(e);
    if (g.me) this.drawStick(g.me);
  }
  drawStick(e) {
    const c = this.ctx, p = e.pts, g = this.g;
    if (!this.visible(p[PELV].x, p[PELV].y, 120)) return;
    if (!e.local && !e.has) return;
    const unseen = g.level.arena && powerOf(e) === 'Ghost' && !e.down, rage = g.level.arena && powerOf(e) === 'Rage' && !e.down;
    if (unseen && e !== g.me) return;
    const f = e.f || 1;
    const flash = !(this.close > 0.5) && (e.local ? e.flash > 0 : !!(e.fl & 32)), ghost = e.local ? e.invuln > 0 : !!(e.fl & 4);
    // missing limbs end in a stump
    const off = k => e.lost >> k & 1, limb = (k, a, b, d) => off(k) ? [a, b] : [a, b, d];
    const left = [limb(0, NECK, LE, LH), limb(2, PELV, LK, LF)], right = [limb(1, NECK, RE, RH), limb(3, PELV, RK, RF)];
    const far = f > 0 ? left : right, near = f > 0 ? right : left;
    const body = flash ? '#fff' : e.color, dark = flash ? '#fff' : shade(e.color, -0.35);
    c.save();
    if (ghost) c.globalAlpha = 0.5;
    if (unseen) c.globalAlpha = 0.25;
    c.lineCap = 'round';
    // a thin black edge keeps overlapping limbs and players readable
    const lines = (chains, col, w) => {
      c.strokeStyle = col; c.lineWidth = w; c.beginPath();
      for (const ch of chains) ch.forEach((i, n) => n ? c.lineTo(p[i].x, p[i].y) : c.moveTo(p[i].x, p[i].y));
      c.stroke();
    };
    const front = [[NECK, PELV], ...near], H = p[HEAD];
    if (rage) { lines([...far, ...front], C.danger, 13); this.circle(H.x, H.y, 13.5, C.danger); }
    lines(far, '#000', 8); lines(far, dark, 5);
    lines(front, '#000', 8); this.circle(H.x, H.y, 11, '#000');
    lines(front, body, 5); this.circle(H.x, H.y, 9.5, body);
    if (g.level.arena && armorOf(e)) { // the closer arm goes over the top
      this.drawArmor(e);
      lines([near[0]], '#000', 8); lines([near[0]], body, 5);
    }
    if (e.lost) [LE, RE, LK, RK].forEach((i, k) => { if (off(k)) this.circle(p[i].x, p[i].y, 3, C.danger); });
    if (g.level.arena) {
      const w = e.local ? e.wep && e.wep.w + 1 : e.w;
      if (w && !e.down && e.wepHand >= 0) {
        const wh = p[e.wepHand];
        this.weapon(w - 1, wh.x, wh.y, e.local ? weaponAngle(e) : e.aa, clamp(1 - (g.time - (e.kickT || -9)) / 0.13, 0, 1));
        this.circle(wh.x, wh.y, 4.5, '#000'); this.circle(wh.x, wh.y, 3.4, body); // fingers around the grip
      }
      const pow = e.down ? '' : powerOf(e);
      if (pow === 'Shield') { c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); for (let i = 0; i <= 6; i++) { const a = i / 6 * TAU + this.t * 0.6; c.lineTo(p[PELV].x + Math.cos(a) * 52, p[PELV].y - 6 + Math.sin(a) * 52); } c.stroke(); }
      if (pow === 'Feather') for (const s of [-1, 1]) { const w = Math.sin(this.t * 10) * 6; this.poly([[p[NECK].x, p[NECK].y + 4], [p[NECK].x + s * 26, p[NECK].y - 14 - w], [p[NECK].x + s * 30, p[NECK].y + 2 - w], [p[NECK].x + s * 14, p[NECK].y + 14]], '#ddd'); }
      if (pow === 'Speed') for (let i = 0; i < 3; i++) { const q = p[[NECK, PELV, LK][i]], vx = q.x - q.px; if (Math.abs(vx) > 1) this.seg(q.x - Math.sign(vx) * 16, q.y, q.x - Math.sign(vx) * (30 + i * 6), q.y, '#999', 2); }
      if (pow) { this.circle(H.x + 17, H.y - 8, 8, '#000'); this.icon(pow, H.x + 17, H.y - 8, 0.65, '#fff', 2.2); }
      if (!e.down && (e.local ? e.frozen > 0 : e.fl & 256)) {
        const P = p[PELV]; c.fillStyle = 'rgba(185,211,222,0.35)'; c.fillRect(P.x - 26, P.y - 56, 52, 98);
        c.strokeStyle = '#b9d3de'; c.lineWidth = 2; c.strokeRect(P.x - 26, P.y - 56, 52, 98); this.seg(P.x - 16, P.y - 40, P.x - 2, P.y - 48, '#fff', 2);
      }

      if ((e.local ? e.blockT > 0 : e.fl & 128) && !e.down) this.ring(p[NECK].x, p[NECK].y + 12, 44, '#fff', 3);
      // whoever is ahead wears a crown
      const wins = g.fight.wins[e.id] || 0;
      if (wins && !e.down && wins === Math.max(...Object.values(g.fight.wins))) { const x = H.x, y = H.y - 10; this.poly([[x - 8, y], [x - 8, y - 9], [x - 4, y - 4], [x, y - 10], [x + 4, y - 4], [x + 8, y - 9], [x + 8, y]], '#fff'); }
    }
    if (e.local ? e.rock : e.fl & 64) if (e.arms) { const q = p[e.wepHand]; this.circle(q.x, q.y, 8, '#000'); this.circle(q.x, q.y, 7, C.rock); }
    const held = e.local ? [e.hands[0], e.hands[1]] : [e.fl & 8, e.fl & 16];
    [LH, RH].forEach((hi, k) => { if (held[k]) this.circle(p[hi].x, p[hi].y, 4, C.gripDot); });
    c.restore();
    const isMe = e === this.g.me, hp = clamp(e.hp / MAX_HP * 100, 0, 100), ny = H.y - 28 - (g.level.arena ? 4 : 0);
    if (g.level.arena && e.down) return;
    this.text(e.down ? `${e.name} (KO)` : e.name, H.x, ny, 11, isMe ? '#fff' : '#ccc', 'center');
    if (!isMe || hp < 100) {
      c.fillStyle = '#000'; c.fillRect(H.x - 17, ny + 8, 34, 4);
      c.fillStyle = hp > 25 ? '#ccc' : C.danger; c.fillRect(H.x - 16, ny + 9, 32 * hp / 100, 2);
    }
    const arm = g.level.arena && armorOf(e);
    if (arm) { c.fillStyle = '#000'; c.fillRect(H.x - 17, ny + 13, 34, 4); c.fillStyle = '#7f9bb0'; c.fillRect(H.x - 16, ny + 14, 32 * clamp(arm.hp / ARMORS[arm.k].max, 0, 1), 2); }
  }
  drawParticles() {
    const c = this.ctx;
    for (const p of this.g.particles) {
      if (!this.visible(p.x, p.y, 60)) continue;
      const a = clamp(p.life / p.max, 0, 1);
      c.globalAlpha = a;
      if (p.kind === 'ring') {
        c.strokeStyle = p.color; c.lineWidth = 2;
        const r = p.size * (1 - a) + 5;
        c.beginPath(); c.ellipse(p.x, p.y, r, r * (p.flat ? 0.3 : 1), 0, 0, TAU); c.stroke();
      } else if (p.kind === 'flash') {
        const k = p.size, at = (r, d) => [p.x + Math.cos(p.a + d) * r, p.y + Math.sin(p.a + d) * r];
        this.poly([at(4, 2.5), at(k * 0.6, 0.7), at(k * 0.5, 0.3), at(k * 1.5, 0), at(k * 0.5, -0.3), at(k * 0.6, -0.7), at(4, -2.5)], '#fff');
      } else if (p.kind === 'bubble') this.ring(p.x, p.y, p.size, p.color, 1);
      else { c.fillStyle = p.color; c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
    }
    c.globalAlpha = 1;
  }

  // ---------- HUD ----------
  drawHUD() {
    const g = this.g, c = this.ctx, W = this.W, H = this.H;
    if (g.phase === 'menu' || !g.me) return;
    if (g.level.arena) { if (!(this.close > 0.15)) this.drawFightHUD(); this.drawCine(); return; }
    const me = g.me, L = g.level, mid = Math.round(W / 2);
    const st = g.standings();
    let fy = 24;
    if (g.phase !== 'lobby') {
      // progress line
      const bx = Math.round(W * 0.25), bw = Math.round(W * 0.5), by = 18;
      const at = x => Math.round(bx + bw * clamp((x - L.startX) / (L.endX - L.startX), 0, 1));
      this.seg(bx, by, bx + bw, by, C.mute, 1);
      L.checkpoints.forEach(cp => this.seg(at(cp.x), by - 4, at(cp.x), by + 4, C.mute, 1));
      this.seg(bx + bw, by - 8, bx + bw, by + 8, C.text, 2);
      for (const e of [...g.entList].sort((a, b) => (a === me) - (b === me))) {
        if (!e.local && !e.has) continue;
        const r = e === me ? 5 : 3;
        this.box(at(e.pts[PELV].x) - r, by - r, r * 2, r * 2, e.color, '#000');
      }
      // timer + place
      let tt = g.phase === 'results' ? 'Results' : fmtTime(me.finished ? me.finishTime : g.raceTime());
      if (g.phase === 'race' && st.length > 1) tt += `  ${ordinal(st.findIndex(s => s.id === me.id) + 1)}/${st.length}`;
      this.label(tt, mid, 50, 15);
      this.text(`${me.cp ? me.cp + '. ' : ''}${L.checkpoints[me.cp].name}`, mid, 78, 12, C.mute, 'center');
      // standings
      const pw = 180, px = W - pw - 16, ph = 12 + st.length * 18;
      this.box(px, 16, pw, ph);
      st.forEach((s, i) => {
        const y = 31 + i * 18;
        c.fillStyle = s.color; c.fillRect(px + 8, y - 4, 8, 8);
        this.text(`${i + 1} ${s.name}`, px + 24, y, 12, s.id === me.id ? '#fff' : '#aaa');
        if (s.fin != null) this.text(fmtTime(s.fin), W - 24, y, 12, C.text, 'right');
      });
      fy = 16 + ph + 16;
    }
    this.drawFeed(fy);
    const rows = [['Health', me.hp / MAX_HP * 100, 25], ['Grip', me.stam, 25]];
    if (me.inWater || me.oxy < 100) rows.push(['Air', me.oxy, 30]);
    const byy = this.drawBars(rows);
    if (g.online && g.code) this.text(`Room ${g.code}`, 16, byy - 14, 12);
    this.text('H: controls', W - 16, H - 22, 12, C.text, 'right');
    // centre messages
    if (g.phase === 'race' && g.time < g.roundStart) {
      const n = Math.ceil(g.roundStart - g.time);
      this.label(n > 3 ? 'Get ready' : String(n), mid, H * 0.35, 32, '#fff');
    } else if (g.phase === 'race' && g.time - g.roundStart < 0.9) this.label('Go', mid, H * 0.35, 32, '#fff');
    if (me.ko > 0) this.label(me.reviveT > 0 ? 'Being revived' : 'Knocked out', mid, H * 0.3, 20, '#e07070');
    if (me.finished && g.phase === 'race') {
      const place = g.fins[me.id] != null ? Object.values(g.fins).filter(v => v <= g.fins[me.id]).length : 0;
      this.label(place ? `Finished ${ordinal(place)}` : 'Finished', mid, H * 0.2, 20, '#fff');
    }
    if (me.grabbedBy.length && me.ko <= 0) this.label(`Grabbed - mash SPACE (${7 - me.struggle})`, mid, H * 0.72, 14, '#fff');
    if (me.snatched && me.ko <= 0) this.label(`Snatched - mash SPACE (${6 - me.snatched.n})`, mid, H * 0.72, 14, '#fff');
    this.drawToasts();
  }
  drawFeed(fy) {
    const g = this.g, c = this.ctx;
    for (const f of g.feedList) {
      c.globalAlpha = clamp(f.t, 0, 1);
      this.text(f.text, this.W - 16, fy, 12, '#ccc', 'right');
      fy += 16;
    }
    c.globalAlpha = 1;
  }
  // meters in the bottom left; returns the y of their top edge
  drawBars(rows) {
    const c = this.ctx, bh = 12 + rows.length * 20, byy = this.H - 16 - bh;
    this.box(16, byy, 220, bh);
    rows.forEach(([name, v, low, col], i) => {
      const y = byy + 16 + i * 20;
      this.text(name, 26, y, 12, C.text);
      this.box(82, y - 5, 144, 10, C.bg, '#555');
      c.fillStyle = v < low ? C.danger : col || '#bbb'; c.fillRect(83, y - 4, 142 * clamp(v, 0, 100) / 100, 8);
    });
    return byy;
  }
  drawToasts() {
    const g = this.g, c = this.ctx, mid = Math.round(this.W / 2);
    let ty = this.g.level.arena ? 92 : 104;
    for (const t of g.toastList) {
      c.globalAlpha = clamp(t.t * 2, 0, 1);
      ty += this.label(t.text, mid, ty, 13) + 6;
    }
    c.globalAlpha = 1;
  }
}
