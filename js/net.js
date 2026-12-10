'use strict';
// ---------- peer-to-peer networking (WebRTC, host relays to everyone) ----------
// Players find each other through PeerJS's free server, or through the backup in signal.js if that one can't be reached.
const PEER_PREFIX = 'ragdollrush-v1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

class Net {
  constructor(game) {
    this.g = game; this.peer = null; this.conns = new Map(); this.hostConn = null; this.isHost = false; this.code = '';
    this.board = null; this.dead = false; this.timers = [];
  }
  static available() { return typeof Peer !== 'undefined'; }
  later(fn, s) { this.timers.push(setTimeout(() => { if (!this.dead) fn(); }, s * 1000)); }
  stopTimers() { this.timers.forEach(clearTimeout); this.timers = []; }
  // give up on this attempt
  close() {
    this.dead = true; this.stopTimers();
    if (this.board) this.board.close();
    if (this.direct) this.direct.close();
    if (this.peer) try { this.peer.destroy(); } catch (e) { }
  }
  newPeer(id) {
    const peer = this.peer = new Peer(id, { debug: 1, config: { iceServers: ICE.concat({ urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }), sdpSemantics: 'unified-plan' } });
    return peer;
  }

  // ---- host ----
  host(onReady, onErr, tries = 0) {
    this.isHost = true;
    const code = this.code = Array.from({ length: 5 }, () => CODE_CHARS[Math.random() * CODE_CHARS.length | 0]).join('');
    let ready = false;
    const go = () => { if (!ready && !this.dead) { ready = true; onReady(PEER_PREFIX + code, code); } };
    const backup = () => { if (!this.board && !this.dead && Board.available()) this.hostBoard(code, go); };
    this.later(backup, 5);
    this.later(() => { if (!ready) { this.close(); onErr('Could not reach the connection service. This network may be blocking it.'); } }, 15);
    if (!Net.available()) { backup(); return; }
    const peer = this.newPeer(PEER_PREFIX + code);
    peer.on('open', () => { go(); backup(); });
    peer.on('connection', conn => this.addConn(conn));
    peer.on('error', e => {
      if (this.dead || peer !== this.peer) return;
      if (e.type === 'unavailable-id' && !ready && tries < 4) { this.stopTimers(); peer.destroy(); if (this.board) this.board.close(); this.board = null; this.host(onReady, onErr, tries + 1); return; }
      console.warn('peer error', e.type || e);
      if (!ready) backup();
    });
    peer.on('disconnected', () => setTimeout(() => { try { if (!peer.destroyed && peer.disconnected && !this.dead) peer.reconnect(); } catch (e) { } }, 2000));
  }
  addConn(conn) {
    conn.on('open', () => { this.conns.set(conn.peer, conn); });
    conn.on('data', d => { if (d && typeof d === 'object') this.g.onHostMsg(d, conn.peer); });
    const gone = () => { if (this.conns.get(conn.peer) === conn) { this.conns.delete(conn.peer); this.g.onPeerLeft(conn.peer); } };
    conn.on('close', gone);
    conn.on('error', gone);
  }
  // answer anyone who turns up on the backup
  hostBoard(code, onOpen) {
    const asked = new Set();
    const board = this.board = new Board(code, async m => {
      if (m.k !== 'offer' || asked.has(m.id) || this.conns.size > 14) return;
      asked.add(m.id);
      const c = new Direct('rrb-' + m.from);
      this.addConn(c);
      setTimeout(() => { if (!c.open) c.close(); }, 25000);
      try { const sdp = await c.answer(m.sdp); board.send({ k: 'answer', to: m.from, id: m.id, sdp }); } catch (e) { c.close(); }
    }, onOpen);
  }

  // ---- join ----
  join(code, onReady, onErr) {
    this.isHost = false;
    code = code.toUpperCase().trim();
    let done = false, reached = false, missing = false, answered = false;
    const win = (conn, id, viaPeer) => {
      if (done || this.dead) { conn.close(); return; }
      done = true; this.stopTimers(); this.hostConn = conn;
      if (viaPeer) { if (this.board) this.board.close(); if (this.direct) this.direct.close(); }
      else { this.board.close(); if (this.peer) try { this.peer.destroy(); } catch (e) { } }
      onReady(id);
    };
    const attach = (conn, id, viaPeer) => {
      conn.on('open', () => win(conn, id, viaPeer));
      conn.on('data', d => { if (this.hostConn === conn && d && typeof d === 'object') this.g.onClientMsg(d); });
      const lost = () => { if (this.hostConn === conn && !this.dead) { this.dead = true; this.g.onHostLost(); } };
      conn.on('close', lost); conn.on('error', lost);
    };
    const fail = () => {
      if (done || this.dead) return;
      this.close();
      onErr(answered || (reached && !missing && this.peerOpen) ? 'Found the game, but this network won\'t let your computers connect to each other. Try different wifi or a phone hotspot.'
        : reached ? `No game found with code "${code}".`
        : 'Could not reach the connection service. This network may be blocking it.');
    };
    let backupOn = false;
    const backup = () => {
      if (backupOn || done || this.dead) return;
      backupOn = true;
      if (!Board.available()) { this.later(fail, missing ? 0 : 12); return; }
      this.joinBoard(code, attach, () => { reached = true; if (missing) this.later(() => { if (!answered) fail(); }, 7); }, () => { answered = true; });
    };
    this.later(backup, 2.5);
    this.later(fail, 22);
    if (!Net.available()) { backup(); return; }
    // our own id: asking PeerJS's server to make one up is an extra step that some networks block
    const id = 'rrp-' + randomId(), peer = this.newPeer(id);
    peer.on('open', () => { if (done || this.dead) return; reached = this.peerOpen = true; attach(peer.connect(PEER_PREFIX + code, { reliable: true, serialization: 'json' }), id, true); });
    peer.on('error', e => {
      if (done || this.dead) { console.warn('peer error', e.type || e); return; }
      if (e.type === 'peer-unavailable') {
        missing = true;
        if (backupOn) this.later(() => { if (!answered) fail(); }, 5);
      }
      backup();
    });
  }
  joinBoard(code, attach, onOpen, onAnswer) {
    const c = this.direct = new Direct(PEER_PREFIX + code), id = randomId();
    const offer = c.offer(); offer.catch(() => { });
    let sent = false;
    const board = this.board = new Board(code, m => {
      if (m.k !== 'answer' || m.to !== board.me || m.id !== id || c.pc.signalingState !== 'have-local-offer') return;
      onAnswer();
      c.accept(m.sdp).catch(() => { });
    }, async () => {
      onOpen();
      if (sent) return; sent = true;
      try { const sdp = await offer; if (!this.dead) board.send({ k: 'offer', id, sdp }, true); } catch (e) { }
    });
    attach(c, 'rrb-' + board.me, false);
  }

  send(peerId, m) { const c = this.conns.get(peerId); if (c && c.open) c.send(m); }
  sendAll(m) { for (const c of this.conns.values()) if (c.open) c.send(m); }
  sendAllExcept(id, m) { for (const [k, c] of this.conns) if (k !== id && c.open) c.send(m); }
  sendHost(m) { if (this.hostConn && this.hostConn.open) this.hostConn.send(m); }
}
