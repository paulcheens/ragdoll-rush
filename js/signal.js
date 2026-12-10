'use strict';
// ---------- backup way for two browsers to find each other, for when PeerJS's server can't be reached ----------
// Browsers need to swap one message each way ("offer" and "answer") before they can talk directly (WebRTC).
// Here those go through free public message services. They are scrambled with a key made from the room code, so
// nobody else using those services can read them. Once connected, the game itself runs straight between the players.
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const bytes = s => Uint8Array.from(s, c => c.charCodeAt(0));
const text64 = a => { let s = ''; for (const b of a) s += String.fromCharCode(b); return btoa(s); };
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => b.toString(16).padStart(2, '0')).join('');

// ntfy.sh: plain web requests
class NtfyChannel {
  constructor(topic, ch) { this.topic = topic; this.ch = ch; this.open = false; this.connect(); }
  connect() {
    const ws = this.ws = new WebSocket(`wss://ntfy.sh/${this.topic}/ws`);
    ws.onmessage = e => {
      let d; try { d = JSON.parse(e.data); } catch (err) { return; }
      if (d.event === 'open') { this.open = true; this.ch.onOpen(this); }
      else if (d.event === 'message' && d.message) this.ch.onRaw(d.message);
    };
    ws.onclose = () => { this.open = false; this.ch.retry(() => this.connect()); };
  }
  send(s) { if (s.length < 4000) fetch('https://ntfy.sh/' + this.topic, { method: 'POST', body: s, headers: { Cache: 'no' } }).catch(() => { }); }
  close() { this.ws.close(); }
}

// public MQTT brokers (just enough of MQTT 3.1.1 to subscribe and publish)
class MqttChannel {
  constructor(url, login, topic, ch) { Object.assign(this, { url, login, topic, ch, open: false }); this.connect(); }
  connect() {
    const ws = this.ws = new WebSocket(this.url, 'mqtt'), str = s => [s.length >> 8, s.length & 255, ...bytes(s)];
    ws.binaryType = 'arraybuffer';
    let buf = [];
    ws.onopen = () => this.packet(0x10, [...str('MQTT'), 4, this.login ? 0xC2 : 2, 0, 60, ...str('rr' + randomId()), ...(this.login ? [...str(this.login), ...str(this.login)] : [])]);
    ws.onmessage = e => {
      buf.push(...new Uint8Array(e.data));
      for (;;) {
        let len = 0, k = 1, more = true;
        while (more && k < buf.length && k < 5) { len += (buf[k] & 127) * 128 ** (k - 1); more = buf[k] > 127; k++; }
        if (more || buf.length < k + len) return;
        const type = buf[0] >> 4, body = buf.slice(k, k + len); buf = buf.slice(k + len);
        if (type === 2 && body[1] === 0) this.packet(0x82, [0, 1, ...str(this.topic), 0]); // let in: subscribe
        else if (type === 9) { this.open = true; this.ch.onOpen(this); }
        else if (type === 3) this.ch.onRaw(String.fromCharCode(...body.slice(2 + (body[0] << 8 | body[1]))));
      }
    };
    clearInterval(this.beat); this.beat = setInterval(() => this.packet(0xC0, []), 25000);
    ws.onclose = () => { clearInterval(this.beat); this.open = false; this.ch.retry(() => this.connect()); };
    this.str = str;
  }
  packet(head, body) {
    if (this.ws.readyState !== 1) return;
    const len = []; let n = body.length;
    do { len.push((n & 127) | (n > 127 ? 128 : 0)); n >>= 7; } while (n);
    this.ws.send(new Uint8Array([head, ...len, ...body]));
  }
  send(s) { this.packet(0x30, [...this.str(this.topic), ...bytes(s)]); }
  close() { clearInterval(this.beat); this.ws.close(); }
}

// one room's message board, over all of the services at once
class Board {
  // the scrambling needs a secure page (https or localhost)
  static available() { return !!(window.crypto && crypto.subtle && window.RTCPeerConnection); }
  // onMsg(m): a message from someone else. onOpen(): one of the services is ready
  constructor(code, onMsg, onOpen) {
    Object.assign(this, { onMsg, opened: onOpen, me: randomId(), seen: new Set(), chans: [], dead: false, tries: 0 });
    this.begin(code).catch(() => { });
  }
  async begin(code) {
    const base = await crypto.subtle.importKey('raw', bytes(code), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes('ragdollrush-v1'), iterations: 150000 }, base, 384));
    this.key = await crypto.subtle.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']);
    const topic = 'rr' + Array.from(bits.slice(0, 16), b => b.toString(16).padStart(2, '0')).join('');
    if (this.dead) return;
    for (const make of [() => new NtfyChannel(topic, this), () => new MqttChannel('wss://public.cloud.shiftr.io', 'public', topic, this), () => new MqttChannel('wss://broker.emqx.io:8084/mqtt', '', topic, this)]) {
      try { this.chans.push(make()); } catch (e) { }
    }
  }
  onOpen(c) { if (this.dead) return; this.opened(); if (this.last) c.send(this.last); }
  async onRaw(s) {
    let m;
    try {
      const a = bytes(atob(s)), d = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: a.slice(0, 12) }, this.key, a.slice(12));
      m = JSON.parse(new TextDecoder().decode(d));
    } catch (e) { return; }
    if (this.dead || m.from === this.me || this.seen.has(m.n)) return; // the same message comes in over every service
    this.seen.add(m.n);
    this.onMsg(m);
  }
  // keep: also send it to any service that only becomes ready later
  async send(m, keep) {
    const iv = crypto.getRandomValues(new Uint8Array(12)), n = randomId();
    const d = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, new TextEncoder().encode(JSON.stringify(Object.assign({ from: this.me, n }, m)))));
    const s = text64([...iv, ...d]);
    if (keep) this.last = s;
    for (const c of this.chans) if (c.open) c.send(s);
  }
  retry(fn) { if (!this.dead) setTimeout(() => { if (!this.dead) fn(); }, Math.min(30000, 3000 * ++this.tries)); }
  close() { this.dead = true; for (const c of this.chans) try { c.close(); } catch (e) { } }
}

// a direct browser-to-browser connection; used the same way as a PeerJS one
class Direct {
  constructor(peer) {
    this.peer = peer; this.open = false; this.ended = false; this.fns = {};
    const pc = this.pc = new RTCPeerConnection({ iceServers: ICE });
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.end(); };
  }
  on(k, fn) { this.fns[k] = fn; }
  fire(k, a) { if (this.fns[k]) this.fns[k](a); }
  use(dc) {
    this.dc = dc;
    dc.onopen = () => { this.open = true; this.fire('open'); };
    dc.onmessage = e => { let d; try { d = JSON.parse(e.data); } catch (err) { return; } this.fire('data', d); };
    dc.onclose = () => this.end();
  }
  send(m) { if (this.dc && this.dc.readyState === 'open') this.dc.send(JSON.stringify(m)); }
  end() { if (this.ended) return; this.ended = true; this.open = false; this.close(); this.fire('close'); }
  close() { try { this.pc.close(); } catch (e) { } }
  // our description, once the browser has worked out which addresses it can be reached at
  async describe(d) {
    const pc = this.pc;
    await pc.setLocalDescription(d);
    if (pc.iceGatheringState !== 'complete') await new Promise(r => { pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') r(); }; setTimeout(r, 2500); });
    return pc.localDescription.sdp;
  }
  async offer() { this.use(this.pc.createDataChannel('game')); return this.describe(await this.pc.createOffer()); }
  async answer(sdp) {
    this.pc.ondatachannel = e => this.use(e.channel);
    await this.pc.setRemoteDescription({ type: 'offer', sdp });
    return this.describe(await this.pc.createAnswer());
  }
  accept(sdp) { return this.pc.setRemoteDescription({ type: 'answer', sdp }); }
}
