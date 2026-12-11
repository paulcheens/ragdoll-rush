'use strict';
// ---------- DOM menus / lobby / results ----------
class UI {
  constructor(g) {
    this.g = g;
    const $ = id => document.getElementById(id);
    this.$ = $;
    this.name = localStorage.getItem('rr_name') || 'Player' + (Math.random() * 900 + 100 | 0);
    this.color = localStorage.getItem('rr_color');
    if (!COLORS.includes(this.color)) this.color = COLORS[Math.random() * COLORS.length | 0];
    $('nameIn').value = this.name;
    const box = $('colors');
    COLORS.forEach(c => {
      const b = document.createElement('button');
      b.className = 'swatch'; b.style.background = c; b.dataset.c = c;
      b.onclick = () => { this.color = c; this.paintSwatches(); };
      box.appendChild(b);
    });
    this.paintSwatches();
    g.mode = localStorage.getItem('rr_mode') === 'fight' ? 'fight' : 'race';
    for (const b of document.querySelectorAll('.seg button')) b.onclick = () => { b.blur(); this.setMode(b.dataset.m); };
    $('toSel').onchange = () => { g.fightTo = +$('toSel').value; $('toSel').blur(); };
    const params = new URLSearchParams(location.search);
    if (params.get('join')) $('codeIn').value = params.get('join').toUpperCase();
    const go = fn => () => { Sfx.init(); this.saveProfile(); fn(); };
    $('btnHost').onclick = go(() => g.startHost(this.name, this.color));
    $('btnJoin').onclick = go(() => g.joinGame($('codeIn').value.trim(), this.name, this.color));
    $('codeIn').addEventListener('keydown', e => { if (e.key === 'Enter') $('btnJoin').click(); });
    $('btnSolo').onclick = go(() => g.startSolo(this.name, this.color, 3));
    $('btnAddBot').onclick = () => g.addBot();
    $('btnRmBot').onclick = () => g.removeBot();
    $('btnStart').onclick = () => { Sfx.init(); g.startGame(); };
    const sel = $('startSel');
    g.level.checkpoints.forEach((c, i) => { const o = document.createElement('option'); o.value = i; o.textContent = i ? `${i}. ${c.name}` : c.name; sel.appendChild(o); });
    sel.onchange = () => { g.startCp = +sel.value; sel.blur(); };
    $('btnAgain').onclick = () => { g.startGame(); };
    $('btnLobby').onclick = () => g.toLobby();
    $('btnCopy').onclick = () => {
      const done = () => { $('btnCopy').textContent = 'Copied'; setTimeout(() => $('btnCopy').textContent = 'Copy link', 1200); };
      const link = `${location.origin}${location.pathname}?join=${g.code}`;
      if (navigator.clipboard) { navigator.clipboard.writeText(link).then(done); return; }
      // browsers only offer the clipboard on secure pages, so over wifi do it the old way
      const t = document.createElement('textarea'); t.value = link; document.body.appendChild(t); t.select();
      if (document.execCommand('copy')) done();
      t.remove();
    };
    $('helpClose').onclick = () => this.toggleHelp();
    $('dlgBtn').onclick = () => { $('dialog').classList.add('hidden'); if (this.dlgCb) this.dlgCb(); };
    this.refresh();
  }
  setMode(m) {
    const g = this.g;
    g.mode = m; localStorage.setItem('rr_mode', m);
    if (g.phase === 'lobby') g.sendRound(); else this.refresh();
  }
  paintSwatches() {
    for (const b of this.$('colors').children) b.classList.toggle('sel', b.dataset.c === this.color);
  }
  saveProfile() {
    this.name = (this.$('nameIn').value.trim() || 'Player').slice(0, 14);
    localStorage.setItem('rr_name', this.name); localStorage.setItem('rr_color', this.color);
  }
  typing(e) { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA'); }
  menuMsg(text, err) { const el = this.$('menuMsg'); el.textContent = text; el.className = err ? 'err' : ''; }
  toggleHelp() { this.$('help').classList.toggle('hidden'); }
  dialog(text, cb) { this.$('dlgText').textContent = text; this.dlgCb = cb; this.$('dialog').classList.remove('hidden'); }
  refresh() {
    const g = this.g, $ = this.$;
    $('menu').classList.toggle('hidden', g.phase !== 'menu');
    $('lobby').classList.toggle('hidden', g.phase !== 'lobby');
    $('results').classList.toggle('hidden', g.phase !== 'results');
    $('hostCtl').classList.toggle('hidden', !g.isHost);
    $('waitMsg').classList.toggle('hidden', g.isHost);
    $('roomLine').classList.toggle('hidden', !g.online);
    $('soloLine').classList.toggle('hidden', g.online);
    $('roomCode').textContent = g.code;
    // where friends should go, unless only this computer can open it
    $('siteLine').textContent = /^(localhost|127\.)/.test(location.hostname) ? '' : `Friends go to ${location.host}${location.pathname.replace(/(index\.html)?$/, '').replace(/\/$/, '')}`;
    $('siteLine').classList.toggle('hidden', !g.online || !$('siteLine').textContent);
    const fight = g.mode === 'fight';
    for (const b of document.querySelectorAll('.seg button')) b.classList.toggle('sel', b.dataset.m === g.mode);
    for (const el of document.querySelectorAll('.modeHint')) el.textContent = fight ? 'Last one standing wins the round' : 'First to the finish wins';
    for (const el of document.querySelectorAll('.onlyRace')) el.classList.toggle('hidden', fight);
    for (const el of document.querySelectorAll('.onlyFight')) el.classList.toggle('hidden', !fight);
    $('waitMsg').textContent = `Waiting for the host to start (${fight ? 'fight' : 'race'})`;
    $('btnAgain').textContent = fight ? 'Fight again' : 'Race again';
    $('plist').innerHTML = g.roster.map(r => `<div class="pl"><span class="dot" style="background:${r.color}"></span>${escapeHtml(r.name)}${r.bot ? ' <i>bot</i>' : ''}${g.me && r.id === g.me.id ? ' <i>(you)</i>' : ''}</div>`).join('');
    if (g.phase === 'results') {
      const st = g.standings();
      $('resList').innerHTML = st.map((s, i) => `<li><span class="dot" style="background:${s.color}"></span><b>${escapeHtml(s.name)}</b>${s.bot ? ' <i>bot</i>' : ''}<span class="rt">${fight ? s.wins + (s.wins === 1 ? ' win' : ' wins') : s.fin != null ? fmtTime(s.fin) : 'DNF'}</span></li>`).join('');
      $('resHost').classList.toggle('hidden', !g.isHost);
      $('resWait').classList.toggle('hidden', g.isHost);
    }
  }
  tick() { }
}
