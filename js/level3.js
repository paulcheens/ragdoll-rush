'use strict';
// ---------- race sections that play tricks on your eyes (AFTER in level2.js says where each one goes) ----------
// A zone can have: roll(t) turns the picture, freeze(t) stops it, over(r, t, k) draws on top of everything,
// invert swaps black and white, camY moves the view down, each(p, dt, g) runs for every player on this computer.
function strangeRace(L, K) {
  const { B, posed, ball, slide, mover, saw, mace, crusher, spikes, lava, section, METAL, ICE, SPIKE } = K;
  const STONE = { kind: 'stone' }, UNSEEN = { unseen: true };

  // ===== ECHO: pitch black, but sound shows you what is there =====
  section('Echo', 'Punch or land to make a noise. Noise lets you see', z => {
    const W = 1500;
    B(0, 0, 240, 700, STONE); spikes(240, 370, 180);
    B(370, -40, 620, 700, STONE); B(480, -48, 520, -28, SPIKE); spikes(620, 1010, 180);
    B(760, -90, 900, -66, METAL);
    B(1010, -40, 1250, 700, STONE); crusher(1130, -290, -74, 2.6, 0);
    spikes(1250, 1360, 180); B(1360, 0, W, 700, STONE);
    z.over = (r, t, k) => r.drawEcho(t, k);
    return [W, 0];
  });

  // ===== MIRROR LAKE: the way across can only be seen in the water =====
  section('Mirror Lake', 'You can only see the way in the reflection', z => {
    const W = 1620, deep = 95, WL = Y0(z) + deep, ghosts = [];
    const G = (x1, x2, y) => ghosts.push(B(x1, y, x2, y + 22, Object.assign({ kind: 'mover' }, UNSEEN)));
    G(40, 190, 0); G(300, 420, -20); G(760, 900, -20); G(1010, 1120, -70); G(1450, 1560, 0);
    ghosts.push(slide(540, -60, 640, -38, t => [45 * Math.sin(t * 1.3), 0], UNSEEN), slide(1240, -30, 1340, -8, t => [0, 30 * Math.sin(t * 1.5)], UNSEEN));
    ghosts.push(B(820, -28, 856, -8, Object.assign({}, SPIKE, UNSEEN)));
    ghosts.push(posed(ball(24, { kind: 'saw', dmg: 20, kb: 420, name: 'a Saw', unseen: true }), t => ({ x: 1065, y: -175 + 70 * Math.sin(t * 2) })));
    B(0, deep, W, deep + 600, { kind: 'lake', kill: true, grip: false, name: 'the Lake', fric: 0.9, unseen: true });
    const x0 = z.X;
    z.camY = 75;
    z.draw = (r, t) => {
      const c = r.ctx, wob = y => Math.sin(y * 0.06 + t * 2.2) * 3;
      c.fillStyle = '#10161d'; c.fillRect(x0, WL, W, 600); r.seg(x0, WL, x0 + W, WL, C.surface, 2);
      c.save(); c.beginPath(); c.rect(x0, WL, W, 600); c.clip(); c.globalAlpha = 0.75;
      for (const s of ghosts) {
        const y = 2 * WL - s.y, dx = wob(y), hh = s.hh || 0;
        if (s.type === 'circle') r.circle(s.x + dx, y, s.r, C.danger);
        else if (s.kind === 'spike') for (let x = -s.hw; x < s.hw - 1; x += 12) r.poly([[s.x + x + dx, y], [s.x + x + 6 + dx, y + 24], [s.x + x + 12 + dx, y]], C.danger);
        else { c.fillStyle = '#8c98a3'; c.fillRect(s.x - s.hw + dx, y - hh, s.hw * 2, hh * 2); r.seg(s.x - s.hw + dx, y + hh, s.x + s.hw + dx, y + hh, '#d5e2e8', 2); }
      }
      for (const e of r.g.entList) { // everybody has a reflection too
        if (!(e.local || e.has) || e.pts[PELV].x < x0 - 60 || e.pts[PELV].x > x0 + W + 60) continue;
        c.strokeStyle = e.color; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath();
        for (const [a, b] of BONES) { const p = e.pts[a], q = e.pts[b], y1 = 2 * WL - p.y, y2 = 2 * WL - q.y; c.moveTo(p.x + wob(y1), y1); c.lineTo(q.x + wob(y2), y2); }
        c.stroke(); const h = e.pts[HEAD], y = 2 * WL - h.y; r.circle(h.x + wob(y), y, 9, e.color);
      }
      c.restore(); c.lineCap = 'butt';
      for (let i = 0; i < 26; i++) { const x = x0 + cyc(i * 197 + t * 14, W - 60), y = WL + 18 + (i * 71) % 300; r.seg(x, y, x + 30 + (i % 4) * 12, y, '#1c2732', 2); }
      for (const p of r.g.locals) if (p.sinceGround < 0.1 && ghosts.includes(p.groundSolid)) { const s = p.groundSolid; c.strokeStyle = '#3a3a3a'; c.lineWidth = 2; c.strokeRect(s.x - s.hw, s.y - s.hh, s.hw * 2, s.hh * 2); }
    };
    return [W, 0];
  });

  // ===== TOPSY TURVY: the picture turns, the ground does not =====
  section('Topsy Turvy', 'The world turns. Your keys do not', z => {
    const W = 1700, turn = 4.2;
    B(0, 0, 300, 700, STONE); spikes(300, 420, 200);
    B(420, -30, 700, 700, STONE); mace(560, -440, 330, 0.85, 2.5);
    lava(700, 980, 220); mover(840, -30, 58, 50, 0, 3.2);
    B(980, -50, 1180, 700, STONE); B(1180, -130, 1250, 700, METAL); B(1250, -90, 1420, 700, STONE);
    spikes(1420, 1540, 180); B(1540, 0, W, 700, STONE);
    z.roll = t => (Math.floor(t / turn) + ease(clamp(cyc(t, turn) / 0.9, 0, 1))) * Math.PI / 2;
    return [W, 0];
  });

  // ===== BAD SIGNAL: the picture keeps freezing, but the game goes on =====
  section('Bad Signal', 'The picture freezes. The game does not', z => {
    const W = 1560; let x = 0;
    for (const [a, b] of [[300, 410], [690, 810], [1100, 1210]]) { B(x, 0, a, 700, STONE); spikes(a, b, 170); x = b; }
    B(x, 0, W, 700, STONE);
    crusher(520, -240, -34, 2.3, 0); crusher(950, -240, -34, 2.3, 1);
    saw(1390, -30, 90, 0, 1.9, 0, 26);
    z.freeze = t => cyc(t, 3.6) > 2.5;
    return [W, 0];
  });

  // ===== MEMORY LANE: half the blocks are not really there =====
  section('Memory Lane', 'Half the blocks are fake. Remember which ones turn white', z => {
    const W = 1560, period = 14, tiles = [], rest = 4;
    const real = (t, i) => hash(Math.floor(t / period), i + 300) < 0.5 ? 0 : 1; // which row is real in column i
    for (let i = 0; i < 9; i++) {
      const x = 70 + i * 165;
      if (i === rest) { B(x, -30, x + 105, -8, METAL); continue; }
      [10, -75].forEach((y, row) => {
        const s = B(x, y, x + 105, y + 22, { kind: 'memo', oneWay: true, unseen: true });
        s.blink = { f: t => cyc(t, period) < 1.8 || real(t, i) === row }; L.blinks.push(s); tiles.push({ s, i, row });
      });
    }
    lava(0, W, 260);
    z.draw = (r, t) => {
      const u = cyc(t, period), show = u < 1.8 || (u > 7 && u < 8.2), c = r.ctx;
      for (const { s, i, row } of tiles) {
        const stood = r.g.locals.some(p => p.sinceGround < 0.1 && p.groundSolid === s);
        c.fillStyle = (show || stood) && real(t, i) === row ? '#fff' : '#6a6a6a'; c.fillRect(s.x - s.hw, s.y - s.hh, s.hw * 2, s.hh * 2);
        r.text('?', s.x, s.y + 1, 15, '#222', 'center');
      }
    };
    z.bot = c => { // wait for the blocks to settle before setting off
      if (c.grounded && c.x > -70 && c.x < 0 && cyc(c.t, period) < 2) { c.ai.stuck = Math.min(c.ai.stuck, 4); return true; }
      return false;
    };
    return [W, 0];
  });

  // ===== THE WATCHER: do not let it see you move =====
  section('The Watcher', 'Do not move while the eye is open', z => {
    const W = 1700, x0 = z.X, y0 = z.Y, period = 4.6, open = t => cyc(t, period) > 3.2;
    B(0, 0, 360, 700, STONE); lava(360, 480, 240);
    B(480, 0, 820, 700, Object.assign({ slick: true }, ICE)); lava(820, 940, 240);
    B(940, 0, 1240, 700, STONE); B(1090, -8, 1140, 12, SPIKE); lava(1240, 1360, 240);
    B(1360, 0, W, 700, STONE); saw(1530, -28, 90, 0, 1.5, 0, 26);
    z.each = (p, dt, g) => {
      const P = p.pts[PELV], sp = Math.hypot(P.x - P.px, P.y - P.py) / dt;
      const seen = open(g.time) && p.invuln <= 0 && P.x > x0 - 20 && P.x < x0 + W && sp > 130;
      p.seenT = seen ? (p.seenT || 0) + dt : Math.min(p.seenT || 0, 0) + (p.seenT < 0 ? dt : 0);
      if (p.seenT > 0.14) {
        p.seenT = -1.2; p.takeDamage(g, 30, null, 'the Watcher', -260, -240);
        g.fx('zap', P.x, P.y); g.sound('zap', P.x, P.y);
        if (g.isMe(p)) g.toast('It saw you move');
      }
    };
    z.draw = (r, t) => {
      const u = cyc(t, period), me = r.g.me, k = u < 2.5 ? 0.04 : u < 3.2 ? 0.04 + 0.5 * ease((u - 2.5) / 0.7) : 1 - 0.9 * clamp((u - 4.4) / 0.2, 0, 1), c = r.ctx;
      const ex = clamp(r.cam.x, x0 + 60, x0 + W - 60), ey = y0 - 270, hot = open(t), w = 150, h = 82 * k;
      c.save(); c.beginPath(); c.ellipse(ex, ey, w, Math.max(2, h), 0, 0, TAU); c.fillStyle = hot ? '#e8e8e8' : '#555'; c.fill(); c.clip();
      const dx = me ? me.pts[PELV].x - ex : 0, dy = me ? me.pts[PELV].y - ey : 1, d = Math.hypot(dx, dy) || 1;
      r.circle(ex + dx / d * 46, ey + dy / d * 26, 44, hot ? C.danger : '#333'); r.circle(ex + dx / d * 52, ey + dy / d * 30, 20, '#000');
      c.restore(); c.strokeStyle = hot ? C.danger : C.line; c.lineWidth = 4; c.beginPath(); c.ellipse(ex, ey, w, Math.max(2, h), 0, 0, TAU); c.stroke();
      for (let i = -3; i <= 3; i++) { const q = -Math.PI / 2 + i * 0.32; r.seg(ex + Math.cos(q) * w, ey + Math.sin(q) * Math.max(6, h), ex + Math.cos(q) * (w + 18), ey + Math.sin(q) * (Math.max(6, h) + 22), C.line, 3); }
      if (hot) r.text("DON'T MOVE", ex, ey + 112, 22, C.danger, 'center');
    };
    z.bot = c => { // freeze in good time
      if (c.x < -30) return false;
      c.ai.stuck = Math.min(c.ai.stuck, 7);
      const u = cyc(c.t, period);
      return u > (c.x > 440 && c.x < 830 ? 1.4 : 1.9) && c.grounded && !(u < 2.5 && spikesAhead(L, c.wx, c.wy, 1));
    };
    return [W, 0];
  });

  // ===== SHADOW WORLD: black and white swap, and your shadow hunts you =====
  section('Shadow World', 'Five shadows are after you. Keep moving', z => {
    const W = 1500, x0 = z.X, y0 = z.Y, LATE = [110, 230], FAST = 600; // how many steps behind you the first two are; how fast the hunters fly
    B(0, 0, W, 700, STONE);
    B(380, -8, 430, 12, SPIKE); B(620, -8, 670, 12, SPIKE);
    B(1180, -400, 1240, 0, ICE);
    for (const [x1, x2, y] of [[1060, 1180, -85], [820, 960, -170], [560, 740, -255], [820, 1010, -340], [1060, 1180, -400]]) B(x1, y, x2, y + 24, METAL);
    B(1330, -8, 1400, 12, SPIKE);
    z.invert = true;
    // Two follow in your footsteps. The third copies you back to front, half a second late, so it comes at you head on.
    // The last two are hunters: much faster than you, flying through everything, but they overshoot when you dodge. Each is [its pose (x, y of every body point), shift, flip]
    const shadows = p => {
      const tr = p.trail, n = tr ? tr.length : 0, out = [];
      for (const k of LATE) if (n > k) out.push(tr[n - 1 - k]);
      if (n > 60) out.push(tr[n - 61].map((v, i) => i % 2 ? v : 2 * x0 + W - v));
      if (p.hunters && n > 30) for (const h of p.hunters) out.push(REST.flatMap(([a, b], i) => [h.x + a - b * h.vx * 0.0012, h.y + b + (i > 6 ? Math.sin(n * 0.3 + i) * 5 : 0)]));
      return out;
    };
    const home = (h, i) => Object.assign(h, { x: x0 + W - 120 + i * 60, y: y0 - 330 - i * 260, vx: 0, vy: 0 });
    z.each = (p, dt, g) => {
      const P = p.pts[PELV], tr = p.trail || (p.trail = []), last = tr[tr.length - 1];
      p.shadowCd = (p.shadowCd || 0) - dt;
      if (P.x < x0 + 30 || P.x > x0 + W || (last && Math.hypot(last[4] - P.x, last[5] - P.y) > 150)) { tr.length = 0; p.hunters = null; return; }
      tr.push(p.pts.flatMap(q => [q.x, q.y])); if (tr.length > 360) tr.shift();
      if (!p.hunters) p.hunters = [home({}, 0), home({}, 1)];
      for (const h of p.hunters) {
        const dx = P.x - h.x, dy = P.y - h.y, d = Math.hypot(dx, dy) || 1;
        h.vx += dx / d * 2200 * dt; h.vy += dy / d * 2200 * dt;
        const v = Math.hypot(h.vx, h.vy), k = v > FAST ? FAST / v : 1;
        h.vx *= k; h.vy *= k; h.x += h.vx * dt; h.y += h.vy * dt;
      }
      if (p.invuln > 0 || p.shadowCd > 0) return;
      const s = shadows(p).find(s => Math.hypot(s[4] - P.x, s[5] - P.y) < 30);
      if (s) {
        p.shadowCd = 0.9; p.takeDamage(g, 24, null, 'their own shadow', (P.x >= s[4] ? 1 : -1) * 420, -300);
        g.fx('hit', P.x, P.y); g.sound('punch', P.x, P.y);
        p.hunters.forEach((h, i) => { if (Math.hypot(P.x - h.x, P.y - h.y) < 34) home(h, i); }); // a hunter goes home after a hit
      }
    };
    z.front = r => {
      const me = r.g.me; if (!me || !me.trail || me.ko > 0) return;
      const c = r.ctx;
      for (const s of shadows(me)) {
        const at = i => [s[i * 2], s[i * 2 + 1]];
        c.strokeStyle = '#fff'; c.lineWidth = 7; c.lineCap = 'round'; c.beginPath();
        for (const [a, b] of BONES) { c.moveTo(...at(a)); c.lineTo(...at(b)); }
        c.stroke(); c.lineCap = 'butt'; const [hx, hy] = at(HEAD);
        r.circle(hx, hy, 11, '#fff'); for (const d of [-4, 4]) r.circle(hx + d, hy - 1, 2.6, '#4abdbd'); // red, once the colours are swapped
      }
    };
    z.bot = c => c.x < 1250 && follow(c, [[1015, -37], [1110, -122], [890, -207], [655, -292], [900, -377], [1110, -437], [1290, -37]]);
    return [W, 0];
  });
  function Y0(z) { return z.Y; }
}

// ---------- drawing ----------
Object.assign(Renderer.prototype, {
  // which strange section you are in, and how strongly it has hold of you (0 to 1)
  findZone() {
    const g = this.g, me = g.me; this.zone = null; this.zoneK = 0;
    if (!me || g.level.arena) return;
    const x = me.pts[PELV].x, z = g.level.zones.find(z => x > z.X - 60 && x < z.x2 + 30);
    if (z) { this.zone = z; this.zoneK = clamp(Math.min((x - z.X + 60) / 140, (z.x2 + 30 - x) / 70), 0, 1); }
  },
  // while the picture is frozen, keep showing the last one; returns true if it did
  drawFrozen(dt) {
    const g = this.g, c = this.ctx, z = this.zone;
    if (!(z && z.freeze && this.zoneK > 0.8 && g.me.ko <= 0 && z.freeze(g.time))) { this.frozen = false; return false; }
    if (!this.frozen) {
      const p = this.pic || (this.pic = document.createElement('canvas')); p.width = this.cv.width; p.height = this.cv.height;
      p.getContext('2d').drawImage(this.cv, 0, 0); this.frozen = true; Sfx.play('blip');
    }
    this.t += dt;
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.pic, 0, 0);
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (let i = 0; i < 70; i++) { c.fillStyle = `rgba(200,200,200,${rand(0.04, 0.22)})`; c.fillRect(rand(0, this.W), rand(0, this.H), rand(10, 160), rand(1, 3)); }
    const y = cyc(this.t * 260, this.H); c.fillStyle = 'rgba(200,200,200,0.1)'; c.fillRect(0, y, this.W, 46);
    this.label('NO SIGNAL', this.W / 2, this.H / 2, 22);
    return true;
  },
  // Echo: everything is hidden except where a sound is passing
  drawEcho(t, k) {
    const me = this.g.me, N = me.pts[NECK], pings = this.pings || (this.pings = []), last = pings[pings.length - 1], since = last ? t - last.t : 99;
    const land = this.wasUp > 0.25 && me.sinceGround < 0.05; this.wasUp = me.sinceGround;
    if (since < 0 || since > 3 || (since > 0.7 && me.ko <= 0 && (land || me.punchT > 0))) { pings.push({ x: N.x, y: N.y, t }); if (since < 3) Sfx.play('blip'); }
    while (pings.length && (t - pings[0].t > 2.2 || t < pings[0].t)) pings.shift();
    // a small picture of the darkness, with holes in it, stretched over the screen
    const q = 3, m = this.mask || (this.mask = document.createElement('canvas')), w = Math.ceil(this.W / q), h = Math.ceil(this.H / q), z = this.cam.z / q;
    if (m.width !== w || m.height !== h) { m.width = w; m.height = h; }
    const d = m.getContext('2d'), at = p => [(p.x - this.cam.x) * z + w / 2, (p.y - this.cam.y) * z + h / 2];
    d.globalCompositeOperation = 'source-over'; d.clearRect(0, 0, w, h); d.fillStyle = `rgba(0,0,0,${k})`; d.fillRect(0, 0, w, h);
    d.globalCompositeOperation = 'destination-out';
    const hole = (p, stops, r) => { const [x, y] = at(p), g = d.createRadialGradient(x, y, 0, x, y, r * z); for (const [o, a] of stops) g.addColorStop(clamp(o, 0, 1), `rgba(0,0,0,${a})`); d.fillStyle = g; d.beginPath(); d.arc(x, y, r * z, 0, TAU); d.fill(); };
    hole(N, [[0, 0.9], [0.5, 0.75], [1, 0]], 62);
    for (const p of pings) {
      const age = t - p.t, R = 30 + age * 560, a = clamp(1.25 - age / 1.9, 0, 1), from = Math.max(0, R - 430);
      hole(p, [[0, from > 0 ? 0 : a * 0.6], [from / R, from > 0 ? 0 : a * 0.6], [Math.max(from / R, 0.8), a], [0.985, a], [1, 0]], R);
    }
    const c = this.ctx; c.save(); c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.imageSmoothingEnabled = true; c.drawImage(m, 0, 0, this.W, this.H); c.restore();
    for (const p of pings) { const age = t - p.t; c.globalAlpha = clamp(0.5 - age / 4.4, 0, 1); this.ring(p.x, p.y, 30 + age * 560, '#fff', 2); }
    c.globalAlpha = 1;
  }
});
