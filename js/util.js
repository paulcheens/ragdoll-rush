'use strict';
// ---------- math helpers ----------
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function segClosest(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
  const cx = ax + dx * t, cy = ay + dy * t;
  return { x: cx, y: cy, d: Math.hypot(px - cx, py - cy) };
}
function angDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
function shade(hex, amt) {
  let c = hex.replace('#', '');
  if (c.length === 3) c = c.split('').map(ch => ch + ch).join('');
  const n = parseInt(c, 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (amt < 0) { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
  else { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
function fmtTime(s) {
  if (s < 0) s = 0;
  const m = Math.floor(s / 60), sec = s - m * 60;
  return m + ':' + (sec < 10 ? '0' : '') + sec.toFixed(2);
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const COLORS = ['#d8d8d8', '#6f8fb8', '#c2b06a', '#7aa37a', '#9a86b5', '#c0895e', '#6fa5a3', '#b98aa0'];
const BOT_NAMES = ['Wobbles', 'Noodle', 'Flopsy', 'Jellybean', 'Sir Tumble', 'Spaghetti', 'Gumby', 'Bonk', 'Floppington', 'Squish'];

// ---------- tiny synth sound effects ----------
const Sfx = {
  ctx: null, master: null, noiseBuf: null, muted: false, slow: false,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { this.ctx = null; }
  },
  tone(freq, dur, type = 'sine', vol = 0.3, slide = 0, delay = 0) {
    if (!this.ctx || this.muted) return;
    if (this.slow) { freq *= 0.5; slide *= 0.5; dur *= 1.8; } // slow motion
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur, vol = 0.3, freq = 1000, ftype = 'lowpass', delay = 0) {
    if (!this.ctx || this.muted) return;
    if (this.slow) { freq *= 0.45; dur *= 1.8; }
    const t = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = ftype; f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  },
  play(name, v = 1) {
    if (!this.ctx || v <= 0.02) return;
    switch (name) {
      case 'punch': this.noise(0.08, 0.5 * v, 1800); this.tone(140, 0.12, 'sine', 0.5 * v, -80); break;
      case 'shot': this.noise(0.1, 0.45 * v, 3200); this.tone(320, 0.09, 'square', 0.14 * v, -240); break;
      case 'shotbig': this.noise(0.28, 0.75 * v, 1500); this.tone(130, 0.25, 'sine', 0.5 * v, -90); break;
      case 'blip': this.tone(520, 0.16, 'triangle', 0.25 * v, -260); break;
      case 'whoosh': this.noise(0.12, 0.12 * v, 2500, 'bandpass'); break;
      case 'hurt': this.tone(320, 0.18, 'square', 0.12 * v, -180); break;
      case 'jump': this.tone(260, 0.14, 'sine', 0.18 * v, 260); break;
      case 'land': this.noise(0.06, 0.15 * v, 500); break;
      case 'grab': this.tone(900, 0.05, 'triangle', 0.15 * v); break;
      case 'slam': this.noise(0.35, 0.7 * v, 600); this.tone(90, 0.4, 'sine', 0.7 * v, -50); break;
      case 'splash': this.noise(0.45, 0.35 * v, 1400, 'bandpass'); break;
      case 'bite': this.tone(180, 0.25, 'sawtooth', 0.35 * v, -120); this.noise(0.15, 0.4 * v, 3000); break;
      case 'final': // the last kill: a deep hit, then a heartbeat
        this.noise(1.2, 0.8 * v, 260); this.tone(95, 1.5, 'sine', 0.9 * v, -70);
        for (const d of [0.65, 1.35]) { this.tone(58, 0.16, 'sine', 0.8 * v, -20, d); this.tone(50, 0.2, 'sine', 0.6 * v, -18, d + 0.2); }
        break;
      case 'ko': this.tone(500, 0.5, 'triangle', 0.25 * v, -400); break;
      case 'boom': this.noise(0.7, 0.8 * v, 400); this.tone(60, 0.6, 'sine', 0.6 * v, -30); break;
      case 'zap': this.tone(1200, 0.2, 'sawtooth', 0.15 * v, -900); this.noise(0.15, 0.2 * v, 5000, 'highpass'); break;
      case 'clang': this.tone(700, 0.3, 'square', 0.12 * v, -100); this.tone(1050, 0.25, 'triangle', 0.1 * v); break;
      case 'boing': this.tone(200, 0.3, 'sine', 0.3 * v, 500); break;
      case 'crumble': this.noise(0.5, 0.3 * v, 300); break;
      case 'beep': this.tone(660, 0.15, 'square', 0.15 * v); break;
      case 'go': this.tone(990, 0.35, 'square', 0.18 * v); break;
      case 'checkpoint': [523, 659, 784].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.2 * v, 0, i * 0.08)); break;
      case 'finish': [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, 0.25, 'square', 0.13 * v, 0, i * 0.11)); break;
      case 'gasp': this.noise(0.3, 0.2 * v, 900, 'bandpass'); break;
      case 'warn': this.tone(440, 0.12, 'square', 0.1 * v); this.tone(440, 0.12, 'square', 0.1 * v, 0, 0.18); break;
    }
  }
};
