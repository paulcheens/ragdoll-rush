'use strict';
// ---------- peer-to-peer networking (PeerJS / WebRTC, host relays to everyone) ----------
const PEER_PREFIX = 'ragdollrush-v1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

class Net {
  constructor(game) {
    this.g = game; this.peer = null; this.conns = new Map(); this.hostConn = null; this.isHost = false; this.code = '';
  }
  static available() { return typeof Peer !== 'undefined'; }
  host(onReady, onErr, tries = 0) {
    if (!Net.available()) { onErr('Could not load the networking library (are you offline?)'); return; }
    this.isHost = true;
    this.code = Array.from({ length: 5 }, () => CODE_CHARS[Math.random() * CODE_CHARS.length | 0]).join('');
    const peer = this.peer = new Peer(PEER_PREFIX + this.code, { debug: 1 });
    let opened = false;
    peer.on('open', id => { opened = true; onReady(id, this.code); });
    peer.on('connection', conn => {
      conn.on('open', () => { this.conns.set(conn.peer, conn); });
      conn.on('data', d => { if (d && typeof d === 'object') this.g.onHostMsg(d, conn.peer); });
      const gone = () => { if (this.conns.has(conn.peer)) { this.conns.delete(conn.peer); this.g.onPeerLeft(conn.peer); } };
      conn.on('close', gone);
      conn.on('error', gone);
    });
    peer.on('error', e => {
      if (e.type === 'unavailable-id' && tries < 4) { peer.destroy(); this.host(onReady, onErr, tries + 1); return; }
      if (!opened) onErr('Network error: ' + (e.type || e));
      else console.warn('peer error', e);
    });
    peer.on('disconnected', () => { try { if (!peer.destroyed) peer.reconnect(); } catch (e) { } });
  }
  join(code, onReady, onErr) {
    if (!Net.available()) { onErr('Could not load the networking library (are you offline?)'); return; }
    this.isHost = false;
    const peer = this.peer = new Peer(undefined, { debug: 1 });
    let done = false;
    const fail = msg => { if (!done) { done = true; onErr(msg); try { peer.destroy(); } catch (e) { } } };
    const timer = setTimeout(() => fail('Timed out connecting. Check the code and try again.'), 15000);
    peer.on('open', id => {
      const conn = peer.connect(PEER_PREFIX + code.toUpperCase().trim(), { reliable: true, serialization: 'json' });
      this.hostConn = conn;
      conn.on('open', () => { if (done) return; done = true; clearTimeout(timer); onReady(id); });
      conn.on('data', d => { if (d && typeof d === 'object') this.g.onClientMsg(d); });
      conn.on('close', () => { if (done) this.g.onHostLost(); });
      conn.on('error', () => { if (done) this.g.onHostLost(); });
    });
    peer.on('error', e => {
      clearTimeout(timer);
      if (e.type === 'peer-unavailable') fail('No game found with code "' + code.toUpperCase() + '".');
      else if (!done) fail('Network error: ' + (e.type || e));
      else console.warn('peer error', e);
    });
  }
  send(peerId, m) { const c = this.conns.get(peerId); if (c && c.open) c.send(m); }
  sendAll(m) { for (const c of this.conns.values()) if (c.open) c.send(m); }
  sendAllExcept(id, m) { for (const [k, c] of this.conns) if (k !== id && c.open) c.send(m); }
  sendHost(m) { if (this.hostConn && this.hostConn.open) this.hostConn.send(m); }
}
