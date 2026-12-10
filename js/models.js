'use strict';
// ---------- weapon models ----------
// Each weapon is drawn once into a small picture. x points along the aim and (0, 0) is where the hand grips it.
const TONE = { k: '#333', d: '#5e5e5e', m: '#8e8e8e', l: '#bdbdbd', w: '#f2f2f2', b: '#7b6d60', r: '#b54242' };

// pen calls: r box, p polygon, c circle, l line, a arc. First pass strokes a black outline, second pass fills.
function modelPen(c, outline) {
  const done = (tone, lw) => {
    c.lineJoin = c.lineCap = 'round';
    if (outline) { c.strokeStyle = '#000'; c.lineWidth = (lw || 0) + 3; c.stroke(); }
    else if (lw) { c.strokeStyle = TONE[tone]; c.lineWidth = lw; c.stroke(); }
    else { c.fillStyle = TONE[tone]; c.fill(); }
  };
  return {
    r(tone, x, y, w, h) { c.beginPath(); c.rect(x, y, w, h); done(tone); },
    p(tone, ...v) { c.beginPath(); for (let i = 0; i < v.length; i += 2) c.lineTo(v[i], v[i + 1]); c.closePath(); done(tone); },
    c(tone, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TAU); done(tone); },
    l(tone, w, ...v) { c.beginPath(); for (let i = 0; i < v.length; i += 2) c.lineTo(v[i], v[i + 1]); done(tone, w); },
    a(tone, w, x, y, r, a0 = 0, a1 = TAU) { c.beginPath(); c.arc(x, y, r, a0, a1); done(tone, w); }
  };
}
const MODELS = {
  Pistol(m) {
    m.a('d', 1.6, 9, 2, 4.5, 0, Math.PI); m.l('d', 1.5, 8, 0, 9, 3);
    m.p('d', -5, -2, 5, -2, 2, 13, -8, 13); m.l('k', 1, -3, 4, 2.5, 5); m.l('k', 1, -4.5, 8, 1.5, 9);
    m.r('m', -5, -4, 25, 4.5);
    m.r('l', -7, -10, 31, 7); m.r('w', -7, -10, 31, 2);
    for (const x of [-5, -2.8, -0.6]) m.l('d', 1, x, -8, x, -4);
    m.r('k', 9, -8.5, 7, 3); m.r('d', 20, -12, 2.5, 2); m.r('d', -6, -12, 2.5, 2); m.r('k', 24, -8.5, 2, 3.5);
  },
  Rapid(m) {
    m.l('m', 2.4, -8, -7, -24, -7, -24, 5, -8, -1);
    m.p('d', 11, 0, 18, 0, 22, 18, 15, 19); m.l('k', 1, 13.5, 7, 19, 6.5); m.l('k', 1, 14.5, 12, 20, 11.5);
    m.p('d', -4, -1, 4, -1, 1, 12, -7, 12);
    m.r('l', -9, -10, 31, 10); m.r('w', -9, -10, 31, 2.4); m.r('m', -9, -2.5, 31, 2.5);
    m.r('k', 5, -7, 9, 3); m.l('k', 1.4, 8, 1, 9, 4);
    m.r('d', 22, -9, 12, 8); for (const x of [24.5, 27.5, 30.5]) m.l('k', 1.4, x, -7, x, -3);
    m.r('m', 34, -7, 8, 3.6); m.r('d', 41, -8.2, 5, 6);
    m.r('d', -3, -14, 8, 4); m.r('d', 29, -13, 2.5, 4);
  },
  Shotgun(m) {
    m.p('b', -32, -3, -8, -8, -4, 0, -12, 3, -30, 10); m.l('k', 1, -27, 4, -12, -1); m.r('k', -33, -3.4, 3, 13);
    m.a('d', 1.6, 4, 1, 4.5, 0, Math.PI);
    m.p('m', -9, -10, 13, -10, 14, -1, -4, 2); m.p('l', -9, -10, 13, -10, 13, -7, -8, -7); m.r('k', 0, -7, 8, 3);
    m.r('m', 13, -5, 34, 4); m.r('l', 13, -10, 40, 5); m.r('w', 13, -10, 40, 1.6);
    m.r('b', 22, -6.5, 17, 8); for (const x of [25, 28.5, 32, 35.5]) m.l('k', 1.2, x, -5, x, 0);
    m.r('k', 52, -9.5, 2, 4); m.c('w', 49, -11, 1.5);
  },
  Sniper(m) {
    m.p('b', -38, -5, -14, -8, -4, -5, -2, 4, -14, 4, -20, 2, -38, 10); m.r('k', -39, -5, 3, 15);
    m.p('d', -3, 0, 4, 0, 2, 11, -5, 11); m.p('d', 8, 0, 17, 0, 16, 9, 9, 9);
    m.l('d', 2.2, 40, -4, 33, 11); m.l('d', 2.2, 42, -4, 49, 11);
    m.r('m', -12, -8, 34, 8); m.r('l', -12, -8, 34, 2.6); m.r('l', 22, -7, 40, 4); m.r('w', 22, -7, 40, 1.4);
    m.r('d', 60, -9, 9, 8); m.l('k', 1.3, 63, -7, 63, -3); m.l('k', 1.3, 66, -7, 66, -3);
    m.r('d', -3, -12, 4, 4); m.r('d', 15, -12, 4, 4); m.r('d', -8, -18, 32, 6); m.p('k', -13, -19, -7, -18, -7, -12, -13, -11); m.p('k', 23, -18, 31, -20, 31, -10, 23, -12); m.r('w', 30, -18.5, 1.8, 7);
    m.l('w', 2, -2, -4, -8, 2); m.c('w', -8.5, 2.5, 1.8);
  },
  Rocket(m) {
    m.p('d', -2, 3, 7, 3, 4, 16, -5, 16); m.p('d', 17, 3, 23, 3, 22, 13, 16, 13);
    m.p('r', 36, -9, 42, -8, 50, -3.5, 42, 1, 36, 2);
    m.p('d', -26, -11, -38, -17, -38, 10, -26, 4); m.p('k', -36, -15, -39, -17, -39, 10, -36, 8);
    m.r('m', -27, -11, 62, 15); m.r('l', -27, -11, 62, 5); m.r('w', -27, -11, 62, 1.6);
    for (const x of [-14, 12]) m.r('d', x, -12, 4, 17);
    m.r('d', 32, -13, 6, 19); m.r('k', 1, -20, 13, 7); m.r('w', 12, -18.5, 1.6, 4);
  },
  Minigun(m) {
    m.r('d', -16, 8, 18, 15); m.r('m', -16, 8, 18, 3); m.l('k', 1.2, -12, 14, -2, 14); m.l('k', 1.2, -12, 18, -2, 18);
    m.l('d', 3, -12, -12, -12, -20, 6, -20, 6, -12);
    m.p('d', -18, -4, -28, -2, -28, 12, -22, 12, -18, 4);
    [['m', -11], ['w', -7.6], ['l', -4], ['m', -0.4], ['d', 3.2]].forEach(([t, y]) => m.r(t, 6, y, 44, 3));
    m.r('m', -18, -13, 25, 21); m.r('l', -18, -13, 25, 6); m.r('w', -18, -13, 25, 2); m.c('k', -6, 0, 4.5); m.c('l', -6, 0, 1.8);
    m.r('d', 20, -13, 5, 21); m.r('d', 42, -13, 6, 21);
  },
  Bouncer(m) {
    m.p('b', -5, 0, 5, 0, 1, 14, -9, 14); m.a('d', 1.6, 8, 3, 4.5, 0, Math.PI);
    m.r('m', -8, -11, 24, 11); m.r('l', -8, -11, 24, 4);
    m.c('m', 10, -4, 11); m.c('l', 10, -5, 8.5);
    for (let i = 0; i < 6; i++) m.c('k', 10 + Math.cos(i * 1.047) * 5.4, -5 + Math.sin(i * 1.047) * 5.4, 1.9);
    m.r('l', 20, -11, 17, 11); m.r('w', 20, -11, 17, 3); m.r('d', 35, -13, 6, 15); m.c('w', 41, -5.5, 4);
  },
  Bats(m) {
    m.p('b', -6, 4, 4, 4, 1, 17, -9, 17);
    m.r('k', -14, -13, 34, 17); m.p('m', -8, -7, -2, -4, 3, -6, 8, -4, 14, -7, 9, 1, 3, -1, -3, 1); m.c('w', 1.5, -4, 1.1); m.c('w', 4.5, -4, 1.1);
    for (const x of [-9, -3, 9, 15]) m.l('m', 1.6, x, -13, x, 4);
    m.r('d', -16, -16, 38, 4); m.r('d', -16, 3, 38, 4); m.r('d', -17, -16, 4, 23);
    m.p('l', 20, -10, 40, -19, 40, 10, 20, 2); m.p('w', 20, -10, 40, -19, 40, -14, 20, -7); m.p('k', 38, -18, 43, -20, 43, 11, 38, 9);
  },
  Grenades(m) {
    m.c('m', 5, -1, 10); m.p('l', -2, -8, 5, -10.5, 11, -8, 8, -4, 0, -4);
    m.l('k', 1.2, -4, -1, 14, -1); m.l('k', 1.2, 1, -9, 0, 8); m.l('k', 1.2, 9, -9, 10, 8); m.l('k', 1.2, -2, 5, 12, 5);
    m.r('d', 1, -16, 8, 6); m.p('l', 8, -16, 16, -12, 18, 2, 15, 2, 13, -9, 7, -12); m.a('w', 1.8, -2, -15, 4);
  },
  Magnet(m) {
    m.p('b', -8, 2, 2, 2, -1, 15, -11, 15);
    m.r('m', -18, -10, 24, 13); m.r('l', -18, -10, 24, 4); for (const x of [-14, -10, -6, -2]) m.l('b', 2, x, -9, x, 2);
    m.p('r', 4, -13, 12, -19, 26, -19, 26, -11, 15, -11, 12, -8, 12, 1, 15, 4, 26, 4, 26, 12, 12, 12, 4, 6);
    m.r('w', 25, -19, 10, 8); m.r('w', 25, 4, 10, 8); m.l('l', 1.5, 31, -8, 29, -5, 33, -3, 30, 1);
  },
  Sword(m) {
    m.p('m', 8, -4.5, 56, -4, 68, 0, 56, 4, 8, 4.5); m.p('l', 8, -4.5, 56, -4, 68, 0, 8, 0); m.l('w', 1.4, 10, -2.6, 55, -2.2); m.l('d', 1, 10, 0.4, 60, 0.2);
    m.p('d', 4, -12, 9, -10, 9, 10, 4, 12); m.c('m', 6.5, -11, 2.4); m.c('m', 6.5, 11, 2.4);
    m.r('b', -13, -3, 17, 6); for (const x of [-11, -7.5, -4, -0.5]) m.l('k', 1.2, x, -2.4, x + 2, 2.4);
    m.c('l', -15, 0, 4);
  },
  Spear(m) {
    m.r('b', -44, -2.2, 106, 4.4); m.l('l', 1, -42, -1, 58, -1); for (const x of [-8, -4.5, -1, 2.5, 6]) m.l('k', 1.4, x, -2, x + 1.5, 2);
    m.p('m', 60, -5, 66, -8, 88, 0, 66, 8, 60, 5); m.p('l', 60, -5, 66, -8, 88, 0, 60, 0); m.l('w', 1.2, 64, -4, 80, -1);
    m.r('d', 53, -4, 8, 8); m.l('r', 2, 54, 4, 49, 11); m.l('r', 2, 57, 4, 55, 13); m.r('d', -46, -3, 5, 6);
  },
  Hammer(m) {
    m.r('b', -18, -3, 62, 6); m.l('l', 1, 2, -1.4, 34, -1.4); for (const x of [-15, -11, -7, -3, 1]) m.l('k', 1.4, x, -2.4, x + 2, 2.4); m.c('m', -19, 0, 4);
    m.p('m', 34, -19, 54, -19, 58, -15, 58, 15, 54, 19, 34, 19, 31, 15, 31, -15); m.p('l', 34, -19, 54, -19, 58, -15, 58, -6, 31, -6, 31, -15);
    m.r('l', 29, -25, 31, 7); m.r('w', 29, -25, 31, 2.4); m.r('m', 29, 18, 31, 7); m.l('k', 1.2, 31, -17.4, 58, -17.4); m.l('k', 1.2, 31, 17.4, 58, 17.4);
    m.c('d', 44, 0, 5.5); m.c('w', 43, -1, 1.8);
  },
  'Animal Gun'(m) {
    m.p('d', -20, -10, -34, -9, -34, 8, -20, 2); m.p('b', -8, 2, 3, 2, 0, 15, -10, 15);
    m.p('m', 14, -11, 34, -20, 34, 13, 14, 3); m.p('l', 14, -11, 34, -20, 34, -12, 14, -7);
    m.r('m', -22, -15, 38, 19); m.r('l', -22, -15, 38, 5); m.r('w', -22, -15, 38, 1.8);
    m.r('k', -17, -9, 24, 10); m.c('w', -8, -4.5, 2.2); m.c('w', -1, -4.5, 2.2); m.c('k', -7.4, -4.2, 0.9); m.c('k', -0.4, -4.2, 0.9);
    for (const x of [-13, -4.5, 4]) m.l('l', 1.5, x, -9, x, 1);
    m.r('k', 33, -20, 6, 33); for (const y of [-19, -11.5, -4, 3.5]) m.p('w', 38, y, 46, y + 3.5, 38, y + 7);
    m.l('d', 3, -10, -15, -10, -20, 6, -20, 6, -15);
  }
};
// picture of a weapon: 190 x 80 units, hand at (70, 42), drawn at 3x for sharpness
const modelCache = {};
function weaponSprite(name) {
  if (modelCache[name]) return modelCache[name];
  const cv = document.createElement('canvas'); cv.width = 570; cv.height = 240;
  const c = cv.getContext('2d'); c.scale(3, 3); c.translate(70, 42);
  if (MODELS[name]) for (const outline of [true, false]) MODELS[name](modelPen(c, outline));
  return modelCache[name] = cv;
}

// ---------- power icons, drawn about 16 units wide around (0, 0) ----------
const POWER_ICONS = {
  Speed: c => { for (const x of [-6, 0]) { c.moveTo(x, -6); c.lineTo(x + 6, 0); c.lineTo(x, 6); } },
  Rage: c => { c.moveTo(-6, -6); c.lineTo(6, 6); c.moveTo(6, -6); c.lineTo(-6, 6); c.moveTo(-7, 2); c.lineTo(-2, 7); c.moveTo(7, 2); c.lineTo(2, 7); },
  Shield: c => { c.moveTo(-6, -6); c.lineTo(6, -6); c.lineTo(6, 1); c.lineTo(0, 8); c.lineTo(-6, 1); c.closePath(); },
  Feather: c => { c.moveTo(0, 7); c.lineTo(0, -7); c.moveTo(-6, -1); c.lineTo(0, -7); c.lineTo(6, -1); },
  Vampire: c => { c.moveTo(-7, -5); c.lineTo(7, -5); c.moveTo(-5, -5); c.lineTo(-3, 5); c.lineTo(-1, -5); c.moveTo(1, -5); c.lineTo(3, 5); c.lineTo(5, -5); },
  Ghost: c => { c.moveTo(-6, 7); c.lineTo(-6, -1); c.arc(0, -1, 6, Math.PI, 0); c.lineTo(6, 7); c.lineTo(3, 4); c.lineTo(0, 7); c.lineTo(-3, 4); c.closePath(); },
  Blink: c => { c.moveTo(-7, 0); c.lineTo(-4, 0); c.moveTo(-2, 0); c.lineTo(7, 0); c.moveTo(3, -4); c.lineTo(7, 0); c.lineTo(3, 4); },
  Freeze: c => { for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3 + Math.PI / 2; c.moveTo(Math.cos(a) * 7, Math.sin(a) * 7); c.lineTo(-Math.cos(a) * 7, -Math.sin(a) * 7); } },
  Skyfall: c => { c.moveTo(6, -7); c.lineTo(-1, 1); c.moveTo(1, 4); c.arc(-3, 4, 4, 0, TAU); c.moveTo(1, -7); c.lineTo(-4, -2); },
  Bulls: c => { c.moveTo(-7, -6); c.lineTo(-4, -1); c.lineTo(4, -1); c.lineTo(7, -6); c.moveTo(-4, -1); c.lineTo(-2, 7); c.lineTo(2, 7); c.lineTo(4, -1); }
};
