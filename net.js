/* =========================================================
   Sandglass Coliseum, online: rooms, links between phones, and the clockwork that keeps four screens in one round.
   No server of ours. The public PeerJS broker introduces the phones; after that they talk directly (WebRTC data channels).
   One phone runs the round (the host). The others send what their thumbs do and are told what happened.
   This file knows nothing about nomads or scorpions: arena.js translates the game, lobby.js draws the screens.
   ========================================================= */
(function () {
'use strict';
const TEST = window.__netTest || {};   // only a test page sets this, before anything loads: { broker, shim, ns, slots }. Never read from the address bar
const PROTO = 1, SEATS = 4, SNAP = 3;  // SNAP: a snapshot every 3 ticks of 1/60 s, so 20 a second
const NS = TEST.ns || 'sgc' + PROTO + '-', SLOTS = TEST.slots || 8;
const ALPHA = 'BCDFGHJKMNPQRTVWXY346789';   // room codes: no vowels, so no words; nothing that reads like something else
const PEERJS = { sri: 'sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu', urls: ['https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js', 'https://unpkg.com/peerjs@1.5.5/dist/peerjs.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.5/peerjs.min.js'] };
// How two phones find a way to each other. STUN only tells a phone its own outside address; it is free and carries no game traffic.
// There is no relay here, because PeerJS's own free ones (turn.peerjs.com) no longer exist in DNS. So two strict networks cannot meet: mobile data to mobile data often fails.
// To fix that, add a relay you pay for: { urls: 'turn:...', username, credential }. Read GAME-INTERFACE.md, "Relay", first: a password in a public page is everybody's password.
const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, now = () => performance.now(), sleep = ms => new Promise(r => setTimeout(r, ms));
const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b, ease = u => (u = clamp(u, 0, 1), u * u * (3 - 2 * u));

/* ---------- small helpers ---------- */
function cleanName(v) {   // a name from another phone is only ever text: one short line, no control, invisible or direction-changing characters
  let s = typeof v === 'string' ? v.slice(0, 64) : ''; try { s = s.normalize('NFKC'); } catch (e) {}
  s = s.replace(/[\p{C}\p{Zl}\p{Zp}\u115f\u1160\u3164\uffa0\u2800]/gu, '').replace(/\p{M}{3,}/gu, '').replace(/\s+/g, ' ').trim();
  return [...s].slice(0, 10).join('').trim();
}
// SHA-256, cut to 128 bits. Everyone in a room is told the hash of everyone's token, so that whoever hosts next recognises a returning player.
// It has to be a hash nobody can run backwards: with a weak one, any player could make up a token that fits and take somebody else's seat. (crypto.subtle has one, but not on a plain http page, and not at once.)
const K256 = [], H256 = []; for (let n = 2, i = 0; i < 64; n++) { let p = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; } if (p) { const f = x => (x - Math.floor(x)) * 4294967296 | 0; if (i < 8) H256.push(f(Math.sqrt(n))); K256[i++] = f(Math.cbrt(n)); } }
function hash(text) {
  const t = new TextEncoder().encode(text), n = t.length, b = new Uint8Array((n + 72) >> 6 << 6), v = new DataView(b.buffer), w = new Int32Array(64), h = H256.slice(), rot = (x, k) => x >>> k | x << 32 - k;
  b.set(t); b[n] = 128; v.setUint32(b.length - 4, n * 8);
  for (let o = 0; o < b.length; o += 64) {
    for (let i = 0; i < 64; i++) { if (i < 16) w[i] = v.getInt32(o + i * 4); else { const p = w[i - 15], q = w[i - 2]; w[i] = w[i - 16] + (rot(p, 7) ^ rot(p, 18) ^ p >>> 3) + w[i - 7] + (rot(q, 17) ^ rot(q, 19) ^ q >>> 10) | 0; } }
    let [a, c, d, e, f, g, x, y] = h;
    for (let i = 0; i < 64; i++) { const t1 = y + (rot(f, 6) ^ rot(f, 11) ^ rot(f, 25)) + (f & g ^ ~f & x) + K256[i] + w[i] | 0, t2 = (rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + (a & c ^ a & d ^ c & d) | 0; y = x; x = g; g = f; f = e + t1 | 0; e = d; d = c; c = a; a = t1 + t2 | 0; }
    [a, c, d, e, f, g, x, y].forEach((q, i) => { h[i] = h[i] + q | 0; });
  }
  return h.slice(0, 4).map(q => (q >>> 0).toString(16).padStart(8, '0')).join('');
}
const randomBytes = n => crypto.getRandomValues(new Uint8Array(n));
const newCode = () => [...randomBytes(4)].map(b => ALPHA[b % ALPHA.length]).join('');
function cleanCode(v) { const s = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); return s.length === 4 && [...s].every(c => ALPHA.includes(c)) ? s : ''; }
// A token proves to a host that a returning phone is the same player. Told to hosts only, never to other players, and a new one for every room:
// a host who keeps it can do nothing with it anywhere else, and nobody can follow a player from room to room by it.
const TOKS = 'sandglass.online.toks';
function savedTokens() { try { const l = JSON.parse(localStorage.getItem(TOKS) || '[]'); return Array.isArray(l) ? l.filter(x => Array.isArray(x) && cleanCode(x[0]) && /^[0-9a-f]{32}$/.test(x[1])).slice(0, 6) : []; } catch (e) { return []; } }
function tokenFor(code) { const t = code && savedTokens().find(x => x[0] === code); return t ? t[1] : [...randomBytes(16)].map(b => b.toString(16).padStart(2, '0')).join(''); }
function keepToken(code, tok) { try { localStorage.setItem(TOKS, JSON.stringify([[code, tok], ...savedTokens().filter(x => x[0] !== code)].slice(0, 6))); localStorage.removeItem('sandglass.online.tok'); } catch (e) {} }
// Rooms this browser was removed from. A public table is found by its number, not by its code, and gets a new token each time: without this list QUICK MATCH would sit a removed player down again at the very same table
const OUTS = 'sandglass.online.out';
function outOf() { try { const l = JSON.parse(localStorage.getItem(OUTS) || '[]'); return Array.isArray(l) ? l.filter(c => typeof c === 'string' && cleanCode(c) === c).slice(0, 12) : []; } catch (e) { return []; } }
function keepOut(code) { if (code) try { localStorage.setItem(OUTS, JSON.stringify([code, ...outOf().filter(c => c !== code)].slice(0, 12))); } catch (e) {} }
class Fail extends Error { constructor(why) { super(why); this.why = why; } }

/* ---------- bytes ---------- */
class Writer {
  constructor(n) { this.b = new Uint8Array(n || 16384); this.v = new DataView(this.b.buffer); this.n = 0; }
  u8(x) { this.b[this.n++] = x; }
  vu(x) { x >>>= 0; while (x > 127) { this.b[this.n++] = (x & 127) | 128; x >>>= 7; } this.b[this.n++] = x; }
  vs(x) { this.vu((x << 1) ^ (x >> 31)); }
  f64(x) { this.v.setFloat64(this.n, x, true); this.n += 8; }
  done() { return this.b.slice(0, this.n).buffer; }
  reset() { this.n = 0; return this; }
}
class Reader {   // every read is checked: a short or crooked message throws, and is thrown away
  constructor(buf) { this.b = new Uint8Array(buf); this.v = new DataView(buf); this.n = 0; }
  need(k) { if (this.n + k > this.b.length) throw new Fail('short'); }
  u8() { this.need(1); return this.b[this.n++]; }
  vu() { let r = 0, s = 0, c; do { this.need(1); c = this.b[this.n++]; r |= (c & 127) << s; s += 7; } while (c > 127 && s < 35); return r >>> 0; }
  vs() { const x = this.vu(); return (x >>> 1) ^ -(x & 1); }
  f64() { this.need(8); const x = this.v.getFloat64(this.n, true); this.n += 8; if (!Number.isFinite(x)) throw new Fail('nan'); return x; }
}

/* ---------- snapshots: only what changed since the last one the other side said it has ----------
   snap = { tick, g: ints, e: [Map(id -> ints) per kind], self: Float64Array, ev: [{ tick, k, a }] } */
const SAFE_SNAP = 5, T_SNAP = 1, T_CMD = 2, T_PING = 3, T_PONG = 4;
function putInts(w, cur, base, n) {
  const at = w.n, m = (n + 7) >> 3; for (let i = 0; i < m; i++) w.b[at + i] = 0; w.n += m;
  for (let i = 0; i < n; i++) { const d = cur[i] - (base ? base[i] : 0); if (d) { w.b[at + (i >> 3)] |= 1 << (i & 7); w.vs(d); } }
}
// `lim`: the least and the most each number may be, two per number, from arena.js. The host is only another player's phone: one absurd size or place from it must never reach the drawing code.
function getInts(r, base, n, lim, tick) {
  const m = (n + 7) >> 3; r.need(m); const at = r.n, out = new Array(n); r.n += m;
  for (let i = 0; i < n; i++) {
    let v = base ? base[i] : 0; if (r.b[at + (i >> 3)] & (1 << (i & 7))) { v += r.vs(); if (lim && (v < lim[i * 2] || v > (lim[i * 2 + 1] === TIMER ? tick + 72000 : lim[i * 2 + 1]))) throw new Fail('range'); } out[i] = v;
  }
  return out;
}
const TIMER = 'tick';   // a limit that moves with the round: "runs out at tick N", at most twenty minutes ahead
const same = (a, b, n) => { for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false; return true; };
function putSnap(w, sc, s, base, self, baseSelf, ev) {
  w.vu(s.tick); w.vu(base ? s.tick - base.tick : 0);
  putInts(w, s.g, base && base.g, sc.g);
  sc.kinds.forEach((K, k) => {
    const cur = s.e[k], old = base ? base.e[k] : null, put = [], gone = [];
    for (const [id, v] of cur) { const o = old && old.get(id); if (!o || !same(v, o, K.n)) put.push(id); }
    if (old) for (const id of old.keys()) if (!cur.has(id)) gone.push(id);
    w.vu(put.length); for (const id of put) { w.vu(id); putInts(w, cur.get(id), old && old.get(id), K.n); }
    w.vu(gone.length); for (const id of gone) w.vu(id);
  });
  const n = sc.self, m = (n + 7) >> 3, at = w.n; for (let i = 0; i < m; i++) w.b[at + i] = 0; w.n += m;   // the receiver's own nomad, in full precision: it has to continue from exactly here
  for (let i = 0; i < n; i++) if (self[i] !== (baseSelf ? baseSelf[i] : 0)) { w.b[at + (i >> 3)] |= 1 << (i & 7); w.f64(self[i]); }
  w.vu(ev.length); for (const e of ev) { w.vu(s.tick - e.tick); w.u8(e.k); for (let i = 0; i < sc.events[e.k]; i++) w.vs(e.a[i] | 0); }
}
function getSnap(r, sc, find) {
  const tick = r.vu(), back = r.vu(); if (tick > 1e7) throw new Fail('range'); const base = back ? find(tick - back) : null; if (back && !base) throw new Fail('base');
  const s = { tick, g: getInts(r, base && base.g, sc.g, sc.gLim, tick), e: [], self: null, ev: [] };
  sc.kinds.forEach((K, k) => {
    const map = new Map(base ? base.e[k] : null), old = base ? base.e[k] : null;
    let n = r.vu(); if (n > 400) throw new Fail('many'); while (n--) { const id = r.vu(); map.set(id, getInts(r, old && old.get(id), K.n, K.lim, tick)); }
    n = r.vu(); if (n > 400) throw new Fail('many'); while (n--) map.delete(r.vu());
    if (map.size > 400) throw new Fail('many'); s.e.push(map);
  });
  const n = sc.self, m = (n + 7) >> 3; r.need(m); const at = r.n; r.n += m; s.self = new Float64Array(n);
  for (let i = 0; i < n; i++) s.self[i] = r.b[at + (i >> 3)] & (1 << (i & 7)) ? r.f64() : base ? base.self[i] : 0; if (sc.selfLim) for (let i = 0; i < n; i++) if (Math.abs(s.self[i]) > sc.selfLim[i]) throw new Fail('range');
  let q = r.vu(); if (q > 250) throw new Fail('many');
  while (q--) { const t = tick - r.vu(), k = r.u8(), a = []; if (k >= sc.events.length) throw new Fail('event'); for (let i = 0; i < sc.events[k]; i++) a.push(r.vs()); if (!sc.fine || sc.fine(k, a)) s.ev.push({ tick: t, k, a }); }
  return s;
}

/* ---------- commands: what a thumb did in each tick, repeated for a quarter of a second so a lost message costs nothing ---------- */
// 32 bits a tick: stick (7), the way the nomad faced when it struck (1), what is held (4), five press counters (4 each)
const cmdKey = c => (Math.round(c.mx * 50) + 64) | (c.face > 0 ? 128 : 0) | (c.up ? 256 : 0) | (c.down ? 512 : 0) | (c.hold ? 1024 : 0) | (c.swing ? 2048 : 0) | c.nj << 12 | c.ns << 16 | c.nn << 20 | c.nh << 24 | c.nb << 28;
const keyCmd = k => ({ mx: clamp(((k & 127) - 64) / 50, -1, 1), face: k & 128 ? 1 : -1, up: !!(k & 256), down: !!(k & 512), hold: !!(k & 1024), swing: !!(k & 2048), nj: (k >>> 12) & 15, ns: (k >>> 16) & 15, nn: (k >>> 20) & 15, nh: (k >>> 24) & 15, nb: (k >>> 28) & 15 });
// The game hands over "pressed since the last step"; on the wire a press is a counter that went up, so a message that never arrives cannot swallow it. pads() turns counters back into presses.
const presses = k => k >>> 12;
function pads(before, k) { const c = keyCmd(k), was = before < 0 ? presses(k) : before, up = s => { const d = ((presses(k) >>> s) - (was >>> s)) & 15; return d > 0 && d < 9; }; return { mx: c.mx, face: c.face, up: c.up, down: c.down, hold: c.hold, swing: c.swing, jump: up(0), strike: up(4), net: up(8), shoe: up(12), bomb: up(16) }; }
const REST = { mx: 0, face: 0, up: false, down: false, hold: false, swing: false, jump: false, strike: false, net: false, shoe: false, bomb: false };
function putCmds(w, tick, ack, view, get) {
  w.vu(tick); w.vu(ack); w.u8(clamp(Math.round(view), 0, 255));
  const at = w.n++; let runs = 0, key = null, len = 0; const flush = () => { if (len) { w.u8(len); w.v.setInt32(w.n, key, true); w.n += 4; runs++; } };
  for (let i = 0; i < 15; i++) { const k = get(tick - i); if (k === undefined) break; if (k === key) len++; else { flush(); key = k; len = 1; } }
  flush(); w.b[at] = runs;
}
function getCmds(r) {
  const o = { tick: r.vu(), ack: r.vu(), view: r.u8(), list: [] }; let runs = r.u8(), t = o.tick; if (runs > 15) throw new Fail('many');
  while (runs--) { let n = r.u8(); r.need(4); const k = r.v.getInt32(r.n, true); r.n += 4; if (n > 15) throw new Fail('many'); while (n--) o.list.push([t--, k]); }
  return o;
}

/* ---------- a link to one other phone: a safe lane (ordered, never lost) and a fast lane (late is worse than lost) ---------- */
class Link {
  constructor(conn) {
    this.conn = conn; this.peer = conn.peer; this.up = false; this.shut = false; this.heard = now(); this.rtt = 0; this.jit = 0; this.pings = 0; this.w = new Writer(16);
    this.stat = { outB: 0, inB: 0, outN: 0, inN: 0, lost: 0, since: now(), fast: false }; this.strikes = 0; this.budget = { fast: 90, safe: 60, t: now() }; this.bigOk = false;
    this.onSafe = this.onFast = this.onBig = this.onClose = () => {}; this.fifo = 0; this.line = [];
    this.ready = new Promise((ok, no) => {
      this._no = no;
      conn.on('open', () => { this.up = true; this.openFast(); ok(this); });
      conn.on('error', e => { no(new Fail('blocked')); this.close('blocked'); });
      conn.on('close', () => { no(new Fail('blocked')); this.close('gone'); });
    }); this.ready.catch(() => {});
    conn.on('data', d => this.take('safe', d));
  }
  openFast() {   // PeerJS only offers ordered or unordered; both still resend. This second channel really lets a lost message go
    try {
      const c = this.fast = this.conn.peerConnection.createDataChannel('fast', { negotiated: true, id: 7, ordered: false, maxRetransmits: 0 });
      c.binaryType = 'arraybuffer'; c.onmessage = e => this.take('fast', e.data); c.onopen = () => { this.stat.fast = true; };
    } catch (e) { this.fast = null; }
  }
  take(lane, d) {
    if (this.shut) return; const n = typeof d === 'string' ? d.length : d instanceof ArrayBuffer ? d.byteLength : -1, t = now(), B = this.budget;
    const gap = t - B.t, long = gap > 1500 ? Math.min(gap, 60000) : 0; B.t = t;   // a long silence, then a burst: one of the two phones was asleep, and this is what had queued up
    B.fast = Math.min(Math.max(90 + long * 0.12, B.fast), B.fast + gap * 0.12); B.safe = Math.min(Math.max(60 + long * 0.02, B.safe), B.safe + gap * (this.bigOk ? 0.05 : 0.02));   // otherwise at most 120 fast and 20 safe messages a second, or 50 safe ones from the host, who speaks for everybody
    if (n < 0 || n > (lane === 'fast' ? (this.bigOk ? 16384 : 2048) : this.bigOk ? 65536 : 4096) || --B[lane] < 0) { this.foul(); return; }
    this.heard = t; this.stat.inB += n; this.stat.inN++;
    try {
      if (typeof d === 'string') {
        const m = JSON.parse(d); if (!m || typeof m !== 'object' || typeof m.t !== 'string') { this.foul(); return; }
        this.onSafe(m); return;
      }
      const r = new Reader(d), type = r.u8();
      if (type === T_PING) { const id = r.vu(); this.w.reset().u8(T_PONG); this.w.vu(id); this.sendFast(this.w.done()); }
      else if (type === T_PONG) { const ms = t - (this.sent || {})[r.vu()]; if (ms >= 0 && ms < 5000) { this.rtt = this.rtt ? this.rtt + (ms - this.rtt) * 0.2 : ms; this.jit += (Math.abs(ms - this.rtt) - this.jit) * 0.15; } }
      else if (type === SAFE_SNAP) this.onBig(r); else this.onFast(type, r);
    } catch (e) { if (!(e instanceof Fail && e.why === 'base')) { this.foul(); if (TEST.loud) console.warn('dropped message', lane, e); } }
  }
  foul() { if (++this.strikes > 60) this.close('flood'); }   // a phone that keeps sending nonsense is cut off
  ping() { this.sent = this.sent || {}; const id = this.pings = (this.pings + 1) & 127; this.sent[id] = now(); this.w.reset().u8(T_PING); this.w.vu(id); this.sendFast(this.w.done()); }
  out(lane, d, raw) {   // tests add delay, jitter and loss here. A safe message is never lost, only later, as on a real network
    const s = TEST.shim, n = typeof d === 'string' ? d.length : d.byteLength; this.stat.outB += n; this.stat.outN++;
    if (!s) { raw(d); return; }
    const lost = Math.random() < s.loss; if (lost && lane === 'fast') { this.stat.lost++; return; }
    let at = now() + s.lat + Math.random() * s.jit + (lost ? s.lat * 2 + 60 : 0); if (lane === 'safe') { at = this.fifo = Math.max(this.fifo, at); this.line.push(() => raw(d)); setTimeout(() => this.line.shift()(), at - now()); return; }   // in a line: two timers for the same moment may fire in either order, the safe lane never does
    setTimeout(() => raw(d), at - now());
  }
  sendFast(buf) {
    if (this.shut || !this.up) return; const c = this.fast;
    if (c && c.readyState === 'open') { if (c.bufferedAmount < 24000) this.out('fast', buf, d => { try { c.send(d); } catch (e) {} }); }
    else { const s = this.conn.dataChannel; if (s && s.bufferedAmount < 12000) this.out('fast', buf, d => { try { this.conn.send(d); } catch (e) {} }); }
  }
  send(m) { if (!this.shut && this.up) this.out('safe', JSON.stringify(m), d => { try { this.conn.send(d); } catch (e) {} }); }
  sendBig(buf) { if (!this.shut && this.up) this.out('safe', buf, d => { try { this.conn.send(d); } catch (e) {} }); }
  close(why) { if (this.shut) return; this.shut = true; this.up = false; this._no(new Fail(why)); setTimeout(() => { try { this.conn.close(); } catch (e) {} }, 60); this.onClose(why); }
  async path() {   // how the two phones reached each other: 'host' same network, 'srflx' through the routers, 'relay' through a relay
    try { const st = await this.conn.peerConnection.getStats(); let pair = null; const by = {}; st.forEach(x => { by[x.id] = x; if (x.type === 'transport' && x.selectedCandidatePairId) pair = x.selectedCandidatePairId; });
      let p = by[pair]; if (!p) st.forEach(x => { if (x.type === 'candidate-pair' && x.nominated && x.state === 'succeeded') p = x; });
      return p ? { local: by[p.localCandidateId].candidateType, remote: by[p.remoteCandidateId].candidateType, sent: p.bytesSent, got: p.bytesReceived } : null; } catch (e) { return null; }
  }
}

/* ---------- the broker: introduces phones to each other, and nothing else ---------- */
let loading = null;
function loadPeer() {
  if (window.Peer) return Promise.resolve();
  return loading = loading || PEERJS.urls.reduce((p, url) => p.catch(() => new Promise((ok, no) => {
    const s = document.createElement('script'), t = setTimeout(() => { s.remove(); no(new Fail('offline')); }, 9000);
    s.src = url; s.integrity = PEERJS.sri; s.crossOrigin = 'anonymous'; s.referrerPolicy = 'no-referrer';
    s.onload = () => { clearTimeout(t); ok(); }; s.onerror = () => { clearTimeout(t); s.remove(); no(new Fail('offline')); }; document.head.append(s);
  })), Promise.reject(new Fail('offline'))).catch(e => { loading = null; throw e; });
}
async function openPeer(id, onConn) {   // registers one name at the broker. The broker allows each name once, which is what decides who hosts
  await loadPeer();
  const o = { debug: 0, config: TEST.ice || ICE, ...(TEST.broker || {}) };
  const p = id ? new window.Peer(id, o) : new window.Peer(o); p.dials = new Map(); let tries = 0;
  await new Promise((ok, no) => {
    const t = setTimeout(() => { p.destroy(); no(new Fail('offline')); }, 12000);
    p.once('open', () => { clearTimeout(t); ok(); });
    p.on('error', e => {
      if (e.type === 'peer-unavailable') { for (const [k, f] of p.dials) if (String(e.message).endsWith(k)) f(new Fail('absent')); return; }
      if (!p.lastOpen) { clearTimeout(t); no(new Fail(e.type === 'unavailable-id' ? 'taken' : e.type === 'browser-incompatible' ? 'browser' : 'offline')); }
    });
  });
  p.lastOpen = true;
  p.on('open', () => { tries = 0; });
  p.on('disconnected', () => { if (p.destroyed || p.resting) return; const again = () => { if (!p.destroyed && !p.resting && p.disconnected) { try { p.reconnect(); } catch (e) {} } }; p.wake = again; setTimeout(again, Math.min(15000, 600 * 2 ** tries++)); });   // links already open live on; only new arrivals need the broker
  p.on('connection', c => onConn(new Link(c)));
  return p;
}
async function dial(peer, id, ms) {
  const c = peer.connect(id, { serialization: 'raw', reliable: true, label: 'g' }); if (!c) throw new Fail('offline');
  const l = new Link(c); let bad; const stop = new Promise((_, no) => { bad = no; }), t = setTimeout(() => bad(new Fail(c.peerConnection && c.peerConnection.remoteDescription ? 'blocked' : 'absent')), ms);   // answered but never joined up: a network is in the way
  peer.dials.set(id, bad);
  try { return await Promise.race([l.ready, stop]); } catch (e) { l.close('failed'); throw e; } finally { clearTimeout(t); peer.dials.delete(id); }
}

/* ---------- the round, on the host ---------- */
class HostRound {
  constructor(room, game, tick) { this.room = room; this.game = game; this.tick = tick || 0; this.snaps = []; this.ev = []; this.w = new Writer(); this.done = false; }
  seatIn(s) { s.q = new Map(); s.cmd = null; s.seen = -1; s.dry = 0; s.cmdTick = 0; s.view = 0; s.ack = 0; s.early = 127; s.fed = now(); s.selfs = new Map(); }
  step() {   // called by the game's own clock, once for every 1/60 s
    if (this.done) return; const T = this.tick + 1, R = this.room;
    for (let i = 0; i < SEATS; i++) {
      const s = R.seats[i]; if (s.bot || i === R.seat) continue; if (!s.q) this.seatIn(s);
      let k = s.q.get(T);
      if (k !== undefined) { s.cmd = k; s.cmdTick = T; s.dry = 0; }
      else if (++s.dry > 15 && s.cmd !== null) s.cmd = s.cmd & ~0xf7f | 64;   // nothing heard for a quarter of a second: hands off, so nobody runs on for ever
      s.q.delete(T); this.game.setPad(i, s.cmd === null ? REST : pads(s.seen, s.cmd), s.view); if (s.cmd !== null) s.seen = presses(s.cmd);
    }
    this.game.tick(); this.tick = T;
    for (const e of this.game.heard()) this.ev.push({ tick: T, k: e[0], a: e[1] });
    if (!this.done && T % SNAP === 0) this.broadcast();
  }
  broadcast() {
    const T = this.tick, R = this.room, sc = this.game.schema, s = this.game.capture(T); this.snaps.push(s); if (this.snaps.length > 60) this.snaps.shift();
    this.ev = this.ev.filter(e => T - e.tick < 150);
    for (let i = 0; i < SEATS; i++) {
      const p = R.seats[i]; if (p.bot || !p.link || !p.link.up || i === R.seat) continue; if (!p.q) this.seatIn(p);
      const self = this.game.self(i); self[sc.self - 1] = p.seen; const base = p.ack ? this.snaps.find(x => x.tick === p.ack) : null, bs = base && p.selfs.get(base.tick);
      const w = this.w.reset(); w.u8(T_SNAP); w.u8(R.epoch & 255); w.u8(R.rid & 255); w.u8(clamp(p.early, -100, 127) + 128); p.early = 127;
      putSnap(w, sc, s, bs ? base : null, self, bs, this.ev.filter(e => e.tick > (bs ? base.tick : T - 30)).slice(-250));
      p.selfs.set(T, self); for (const k of p.selfs.keys()) if (k < T - 180) p.selfs.delete(k);
      p.link.sendFast(w.done());
    }
  }
  full(i) { const w = this.w.reset(), s = this.game.capture(this.tick); w.u8(SAFE_SNAP); putSnap(w, this.game.schema, s, null, this.game.self(i), null, []); return w.done(); }   // everything, for a hand-over
  cmds(i, r) {
    const s = this.room.seats[i]; if (r.u8() !== (this.room.epoch & 255) || r.u8() !== (this.room.rid & 255)) return; if (!s.q) this.seatIn(s);
    const m = getCmds(r), T = this.tick; if (m.tick > T + 90) return;
    if (m.ack > s.ack && m.ack <= T) s.ack = m.ack; s.view = m.view; s.fed = now(); s.early = Math.min(s.early, m.tick - T);
    for (const [t, k] of m.list) if (t > T) s.q.set(t, k);   // one command per tick and no more: sending faster cannot make anyone faster
    const top = m.list[0]; if (top && m.tick <= T && m.tick > s.cmdTick) { s.cmd = top[1]; s.cmdTick = m.tick; }   // late is still worth knowing: which presses were made, where the stick is now
  }
}

/* ---------- the round, on every other phone ----------
   Three clocks. `hT`: where the host is by now, as well as we can tell. `cT`: a little ahead of it, where our own nomad lives, so our thumb is answered at once and
   our commands reach the host just in time. `rT`: a little behind it, where everyone else is drawn, smoothly, between two snapshots we already hold. */
class GuestRound {
  constructor(room, game) {
    this.room = room; this.game = game; this.snaps = []; this.off = []; this.simT = 0; this.cT = this.rT = this.hT = 0; this.lead = 0; this.delay = 6; this.hist = new Map(); this.w = new Writer(256); this.sentT = 0; this.evT = 0; this.wait = []; this.was = -1;
    this.err = { x: 0, y: 0 }; this.fd = 1; this.kick = null; this.lastF = now(); this.up = 0; this.dn = now(); this.done = false; this.stat = { snaps: 0, fixes: 0, big: 0, stall: 0, worst: 0, sum: 0, own: 0, ownWorst: 0 };
  }
  get latest() { return this.snaps[this.snaps.length - 1]; }
  host(t) { return this.off.length ? t * 0.06 + this.offMax : 0; }
  snap(r) {
    const R = this.room; if (r.u8() !== (R.epoch & 255) || r.u8() !== (R.rid & 255)) return;
    const early = r.u8() - 128, s = getSnap(r, this.game.schema, t => this.snaps.find(x => x.tick === t)), t = now(); this.stat.snaps++;
    const o = s.tick - t * 0.06; this.off.push([t, o]); while (this.off.length > 1 && t - this.off[0][0] > 2500) this.off.shift();
    this.offMax = -1e18; for (const x of this.off) this.offMax = Math.max(this.offMax, x[1]);
    const lates = this.off.map(x => this.offMax - x[1]).sort((a, b) => a - b), late = lates[(lates.length * 0.93) | 0]; this.want = clamp(SNAP + 1.5 + Math.max(late, 1.5), 5, 16);   // how far behind to draw: enough for one lost snapshot on a normal day, more when the network is rough. Shaving this further was tried: more stumbles, no more scorpions
    this.delay += (this.want - this.delay) * 0.06;
    if (this.latest && s.tick <= this.latest.tick) return;   // an older one, overtaken on the way
    const first = !this.latest; this.snaps.push(s); if (this.snaps.length > 60) this.snaps.shift();
    if (first) { const l = this.lead = clamp((R.link ? R.link.rtt : 100) * 0.06, 1, 24) + 3; this.hT = this.host(t); this.cT = this.hT + l; this.simT = Math.floor(this.cT); this.rT = this.hT - this.delay; this.evT = s.tick; }
    else if (early < 127) {   // are our commands arriving in time? Slip ahead at once when they are late, drift back slowly when they wait
      if (early < 3 && t > this.up) { this.lead = Math.min(40, this.lead + (4 - Math.max(early, -8))); this.up = t + 300 + (R.link ? R.link.rtt : 100); this.dn = t + 2500; }
      else if (early > 6 && t > this.dn) { this.lead = Math.max(1, this.lead - 0.4); this.dn = t + 400; } else if (early <= 6) this.dn = Math.max(this.dn, t + 600);
    }
    for (const e of s.ev) if (e.tick > this.evT) { const m = this.game.when(e); if (m === 'now') this.game.play(e); else if (m === 'then') this.wait.push(e); } this.evT = Math.max(this.evT, s.tick);
    this.settle(s, first);
  }
  settle(s, first) {   // the host's word on our own nomad at tick s.tick; then everything our thumb has done since, again, without a sound
    const g = this.game, a = g.at(), T = s.tick; g.restore(s.self);
    if (T >= this.simT) { this.simT = T; this.cT = Math.max(this.cT, T); g.mark(); }   // the host is ahead of us: nothing to run again, and the place we stood in a step ago no longer counts
    this.was = s.self[s.self.length - 1];   // the presses the host had seen by then
    for (let t = T + 1; t <= this.simT; t++) { if (t === this.simT) g.mark(); g.predict(this.pad(this.hist.has(t) ? this.hist.get(t) : this.lastKey === undefined ? 64 : this.lastKey), t, s.g, true); }
    const b = g.at(), dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy); if (first) return;
    const blow = b.stun > a.stun + 0.05 || d > 90; if (a.cuts !== b.cuts || d > (blow ? 480 : 280)) { this.err.x = this.err.y = 0; this.kick = null; if (d > 60) g.cut(); } else if (d > 6 && blow) {   // bitten or blasted: nobody could have foreseen it. The way from where we stood to where the blow found us becomes part of the throw, instead of a dash across the floor
      const k = this.kick, w = k ? 1 - ease(k.t / k.T) : 0; this.kick = { x: dx + (k ? k.x * w : 0), y: dy + (k ? k.y * w : 0), t: 0, T: clamp(0.14 + d / 450, 0.14, Math.max(clamp(b.stun * 0.9, 0.3, 0.5), d > 180 ? 0.65 : 0)) };
    } else if (d > 0.02) { this.err.x += dx; this.err.y += dy; }
    if (d > 1.5 && !a.hurt && !b.hurt) { this.stat.own++; this.stat.ownWorst = Math.max(this.stat.ownWorst, d); }
    if (d > 1.5) { this.stat.fixes++; this.stat.sum += d; this.stat.worst = Math.max(this.stat.worst, d); if (d > 24) this.stat.big++; }
  }
  pad(k) { const p = pads(this.was, k); this.was = presses(k); return p; }
  frame(t) {
    const dt = clamp((t - this.lastF) / 1000, 0, 0.25), g = this.game; this.lastF = t; if (!this.latest) return; const f = dt * 60;
    this.hT = this.host(t); const run = (v, to) => { const d = to - v; return Math.abs(d) > 20 ? to : v + f * (1 + clamp(d * 0.06, -0.12, 0.2)); };
    this.cT = run(this.cT, this.hT + this.lead);
    // Our own nomad is drawn between its last two steps. If the steps fall just after the frames, every push of the thumb waits one frame more. So the clock slides, a hair at a time, until a step is just done when the screen asks for it
    this.fd += (f - this.fd) * 0.05; const p = this.fd > 0.75 ? 1 : 0.5; if (!TEST.free && Math.abs(this.fd / p - Math.round(this.fd / p)) < 0.08) { let q = 0.88 - (this.cT - Math.floor(this.cT)); q -= p * Math.round(q / p); this.cT += clamp(q * 0.12, -0.05, 0.05); this.lead = clamp(this.lead + clamp(q * 0.02, -0.005, 0.005), 1, 40); }
    this.cT = Math.max(this.cT, this.simT); this.rT = Math.max(this.rT, run(this.rT, this.hT - this.delay));
    if (Math.floor(this.cT) - this.simT > 20) { this.simT = Math.floor(this.cT) - 1; this.hist.clear(); }
    while (this.simT < Math.floor(this.cT)) {
      const c = g.readCmd(Math.floor(this.cT) - this.simT - 1); let k = cmdKey(c); this.simT++; this.hist.delete(this.simT - 120);
      g.mark(); const p = this.pad(k); if (!this.done) g.predict(p, this.simT, this.latest.g, false); if (g.facing() > 0) k |= 128; this.hist.set(this.simT, k); this.lastKey = k;
      if (this.simT - this.sentT >= 2) this.tell();
    }
    const e = Math.exp(-dt / 0.085); this.err.x *= e; this.err.y *= e; const off = { x: this.err.x, y: this.err.y }, K = this.kick;
    if (K) { K.t += dt; const w = 1 - ease(K.t / K.T); if (w <= 0) this.kick = null; else { off.x += K.x * w; off.y += K.y * w; } }
    // the two snapshots around rT
    const S = this.snaps; let i = S.length - 1; while (i > 0 && S[i].tick > this.rT) i--; const A = S[i], B = S[i + 1] || null; if (!B && this.rT - A.tick > 1) this.stat.stall += dt;
    g.show({ A, B, P: S[i - 1] || null, L: this.latest, rT: this.rT, cT: this.cT, hT: this.hT, u: B ? clamp((this.rT - A.tick) / (B.tick - A.tick), 0, 1) : 0, a: this.cT - this.simT, err: off, dt });
    if (this.wait.length) this.wait = this.wait.filter(e => { if (e.tick > this.rT) return true; g.play(e); return false; });
  }
  tell() {
    const R = this.room, w = this.w.reset(); this.sentT = this.simT; w.u8(T_CMD); w.u8(R.epoch & 255); w.u8(R.rid & 255);
    putCmds(w, this.simT, this.latest.tick, this.simT - this.rT, t => this.hist.get(t)); if (R.link) R.link.sendFast(w.done());
  }
}

/* ---------- a room: who is here, who hosts, and what happens when somebody goes ---------- */
class Room {
  constructor(game, ui) { this.game = game; this.ui = ui; this.off(); setInterval(() => this.beat(), 250); }
  off() { this.st = 'off'; this.host = false; this.seat = -1; this.code = ''; this.epoch = 0; this.rid = 0; this.quick = false; this.link = null; this.round = null; this.me = this.door = this.slot = null; this.cd = -1; this.bans = new Set(); this.pend = []; this.seats = this.empty(); this.run = {}; this.cdAt = 0; this.goAt = 0; this.hostId = ''; this.lost = []; this.lookAt = 0; this.looks = 0; this.handed = null; this.map = 0; this.order = null; clearTimeout(this.telling); this.telling = 0; this.toldAt = 0; }
  // map: the arena of the round that is on, and between rounds of the one to come. Only the host decides it; everybody keeps it, because anybody may be the next host. order: who starts where, on a map that deals it
  stage() { if (this.st === 'lobby' || this.st === 'end') this.game.scene(this.map); }   // arena.js waits for the right moment by itself: it is asked again on every beat
  empty() { return Array.from({ length: SEATS }, () => ({ bot: true, name: '', s: 0, w: 0, ready: false, away: false, ping: 0, pid: '', th: '', link: null })); }
  who() { const p = this.ui.profile(); return { name: cleanName(p.name), s: p.s, w: p.w, k: int(p.k, 0, SEATS - 1) ? p.k : 0, tok: this.tok }; }   // k: the nomad, which is the seat, we would like
  humans() { return this.seats.filter(s => !s.bot); }
  say(what, ...a) { this.ui.on(what, ...a); }
  live() { const t = now(); return 1 + this.seats.filter((s, i) => i !== this.seat && s.link && s.link.up && t - s.link.heard < 2000).length; }   // on the host: people who are really here, itself included
  doorName() { return NS + this.code + (this.epoch % 4 ? '-' + this.epoch % 4 : ''); }
  setState(st) { this.st = st; this.say('change'); }
  shutPeers() { for (const p of [this.me, this.door, this.slot]) if (p) { p.resting = true; try { p.destroy(); } catch (e) {} } this.me = this.door = this.slot = null; }

  /* ----- getting in ----- */
  async create() { const run = this.begin('dial'); try { await this.hostNew(run); } catch (e) { this.fail(run, e); } }
  begin(st, code, quick) { if (this.st !== 'off') this.leave(true); this.off(); this.code = code || ''; this.quick = !!quick; this.run = {}; this.tok = tokenFor(this.code); this.setState(st); return this.run; }
  fail(run, e) { if (run !== this.run) return; this.shutPeers(); this.off(); this.say('fail', e && e.why || 'offline'); if (!(e instanceof Fail)) console.error(e); }
  alive(run) { if (run !== this.run) throw new Fail('left'); }
  async hostNew(run, slot) {
    const onConn = l => this.arrive(l); let code, door;
    if (slot) this.slot = slot;
    for (let i = 0; !door; i++) { code = newCode(); try { door = await openPeer(NS + code, onConn); } catch (e) { if (e.why !== 'taken' || i > 5) throw e; } }
    if (run !== this.run) { door.destroy(); throw new Fail('left'); }
    this.door = door; this.code = code; this.host = true; this.quick = !!slot; const w = this.who(); this.seat = w.k;
    keepToken(code, w.tok); this.seats = this.empty(); Object.assign(this.seats[w.k], { bot: false, name: w.name || this.game.nomad(w.k), plain: !w.name, s: w.s, w: w.w, th: hash(w.tok) }); this.lobbyAt = now(); this.setState('lobby');
  }
  async ownPeer(run) { if (!this.me || this.me.destroyed) { const p = await openPeer('', l => this.arrive(l)); if (run !== this.run) { p.destroy(); throw new Fail('left'); } this.me = p; } return this.me; }
  async join(code) {   // the host may be away for a moment (sharing the link in another app): keep knocking for a while
    code = cleanCode(code); const run = this.begin('dial', code);
    try {
      if (!code) throw new Fail('code'); await this.ownPeer(run); const until = now() + (TEST.knock || 40000); let last = 'absent';
      for (let n = 0; ; n++) {
        this.alive(run);
        try { await this.knock(run, NS + code, 9000); return; } catch (e) { if (['absent', 'blocked', 'gone'].indexOf(e.why) < 0) throw e; last = e.why; }
        for (let k = 1; k <= 3; k++) { this.alive(run); try { if (n < 2) { await this.knock(run, NS + code + '-' + k, TEST.broker ? 1700 : 5200); return; } } catch (e) { if (e.why === 'full' || e.why === 'version' || e.why === 'left') throw e; } if (last === 'blocked') break; }   // after its first host left, a room answers at CODE-1, CODE-2...
        if (now() > until || last === 'blocked') throw new Fail(last); this.say('knock'); await sleep(1200);
      }
    } catch (e) { this.fail(run, e); }
  }
  publicName(n) { return NS + 'q' + this.game.rules.slice(0, 8) + '-' + n; }   // the rules are in the name: pages of two versions could not play together, so they never knock at each other's tables
  async quickMatch() {   // each public table has one well-known name at the broker. Whoever registers it first hosts it; the next to come finds it taken, and knocks
    const run = this.begin('dial', '', true);
    try {
      const me = this.ownPeer(run); me.catch(() => {});
      for (let n = 0; n < SLOTS; n++) {
        this.alive(run); let slot = null; try { slot = await openPeer(this.publicName(n), l => this.arrive(l)); } catch (e) { if (e.why !== 'taken') throw e; }
        if (slot) { if (run !== this.run) { slot.destroy(); throw new Fail('left'); } this.slotN = n; await this.hostNew(run, slot); return; }
        await me; try { await this.knock(run, this.publicName(n), 6000); return; } catch (e) { if (e.why === 'version' || e.why === 'left') throw e; }
      }
      throw new Fail('crowded');
    } catch (e) { this.fail(run, e); }
  }
  async seek() {   // alone at a public table: is somebody waiting at one with a lower number? Then go there. Only ever downwards, so two lonely hosts cannot swap places
    if (this.seeking || !this.slotN) return; this.seeking = true; const run = this.run;
    try { await this.ownPeer(run); for (let n = 0; n < this.slotN; n++) { const l = await dial(this.me, this.publicName(n), 4000).catch(() => null); if (!l) continue; if (run !== this.run || this.humans().length > 1 || this.st !== 'lobby') { l.close('no'); break; }
      const me = this.me; this.door.destroy(); this.slot.destroy(); this.door = this.slot = null; this.host = false; this.st = 'dial'; this.code = ''; this.me = me; try { await this.hello(run, l); } catch (e) { if (run === this.run) this.quickMatch(); } break; } } catch (e) {} finally { this.seeking = false; }
  }
  async knock(run, id, ms) { const l = await dial(this.me, id, ms); if (run !== this.run) { l.close('left'); throw new Fail('left'); } await this.hello(run, l); }
  hello(run, l) {   // introduce ourselves, and wait to be seated. "yes" is not a seat yet: until the room or its round has been heard, a link that dies or falls silent is a knock that failed, like any other
    l.bigOk = true; const code = this.code, seat = this.seat; let yes = false, asked = 0, at = code; const table = this.quick && !code;
    return new Promise((ok, no) => {
      const bad = (why, shut) => {
        clearTimeout(t); l.onSafe = l.onFast = l.onBig = l.onClose = () => {}; l.close(shut || why);
        if (yes && this.link === l && run === this.run) { this.link = null; this.code = code; this.seat = seat; } no(new Fail(why));
      };
      const t = setTimeout(() => bad('absent', 'slow'), 7000); l.onClose = why => bad(why === 'gone' ? 'absent' : why);
      const hi = () => { const w = this.who(); asked = now(); l.send({ t: 'hi', v: PROTO, rules: this.game.rules, name: w.name, s: w.s, w: w.w, k: w.k, tok: w.tok, back: this.seat, rid: this.rid }); };
      const seated = q => {
        if (q.t === 'bye') { bad('absent', 'gone'); return; } this.hear(q); if (run !== this.run) { bad('left'); return; }
        if (this.st === 'dial' || this.st === 'moving') return; clearTimeout(t); l.onSafe = m => this.hear(m); l.onClose = why => { if (this.link === l) this.hostLost(why); }; ok();
      };
      l.onSafe = m => {
        if (m.t === 'no') { if (m.why === 'kick') keepOut(at); bad(['full', 'version', 'kick', 'old'].includes(m.why) ? m.why : 'full', 'no'); return; }
        if (m.t === 'is' && table && !asked) { at = cleanCode(m.code); if (outOf().includes(at)) bad('kick', 'no'); else hi(); return; }   // only a claim: never a reason to show a token that belongs to another room
        if (m.t !== 'yes' || !int(m.seat, 0, 3) || !cleanCode(m.code) || !int(m.epoch, 0, 1e6)) return;
        if (run !== this.run) { bad('left'); return; } if (code && m.code !== code) { bad('absent'); return; }   // another room than the one we knocked at: its host has no business with the seat we keep there
        const held = this.round && this.round.latest; yes = true; if (!l.rtt) l.rtt = Math.min(1000, now() - asked);   // the first measure of the way there and back: who walks into a running round needs it at once, or is pulled back several times in the first second
        if (held && !(this.handed && this.handed.tick >= held.tick)) this.handed = held;   // should this phone have to run the round after all, it goes on from here
        this.link = l; this.seat = m.seat; this.code = m.code; this.epoch = m.epoch; this.host = false; this.hostId = l.peer; this.lost = []; this.round = null; keepToken(this.code, this.tok);
        l.onSafe = seated; l.onFast = (type, r) => { if (type === T_SNAP && this.round && !this.host && this.link === l) this.round.snap(r); };
        l.onBig = r => { if (this.round && this.link === l && !this.host) { try { this.handed = getSnap(r, this.game.schema, () => null); } catch (e) {} } };
      };
      if (table) this.tok = tokenFor(''); if (table && outOf().length) l.send({ t: 'who' }); else hi();   // each table gets a token of its own. Somebody who was removed from one asks first which one this is
    });
  }

  /* ----- host: people arriving, asking, leaving ----- */
  arrive(l) {
    if (this.pend.length > 6) { l.close('busy'); return; } const p = { l, t: now(), hi: null }; this.pend.push(p); l.onClose = () => { this.pend = this.pend.filter(x => x !== p); };
    l.onSafe = m => { if (m.t === 'who') { l.send({ t: 'is', host: this.host, code: this.code, epoch: this.epoch, n: this.live(), rid: this.rid, tick: this.round && this.round.tick || 0, free: this.seats.some(s => s.bot) || this.seats.some(s => s.away) }); return; } if (m.t === 'hi' && !p.hi) { p.hi = m; if (this.host) this.admit(p); } };
  }
  admit(p) {
    const { l, hi: m } = p, no = why => { l.send({ t: 'no', why }); setTimeout(() => l.close('no'), 400); }; this.pend = this.pend.filter(x => x !== p);
    if (m.v !== PROTO || m.rules !== this.game.rules) return no('version');
    if (typeof m.tok !== 'string' || !/^[0-9a-f]{32}$/.test(m.tok) || !this.game.offers(m.s, m.w)) return no('version');
    const th = hash(m.tok); if (this.bans.has(th)) return no('kick');
    let i = this.seats.findIndex((s, n) => s.th === th && n !== this.seat && (m.back === n || !s.link || !s.link.up || now() - s.link.heard > 1500)), back = i >= 0;   // `back`: the same page returning to its own seat. Without it, two tabs of one browser would throw each other out
    if (i < 0 && int(m.k, 0, SEATS - 1) && this.seats[m.k].bot && !this.seats[m.k].th) i = m.k;   // the nomad they picked, if nobody has it; else the first free one, and they can still tap another in the room
    if (i < 0) i = this.seats.findIndex(s => s.bot && !s.th); if (i < 0) i = this.seats.findIndex(s => s.bot); if (i < 0) return no('full');
    const s = this.seats[i], playing = this.st === 'play'; if (s.link) { s.link.onClose = () => {}; s.link.close('twice'); }
    Object.assign(s, { bot: false, name: cleanName(m.name) || this.game.nomad(i), plain: !cleanName(m.name), th, pid: l.peer, link: l, away: false, ready: false, ping: 0, q: null, awayAt: 0 }); if (!playing) { s.s = m.s; s.w = m.w; } s.next = { s: m.s, w: m.w };
    l.onSafe = q => this.ask(i, l, q); l.onFast = (type, r) => { if (type === T_CMD && s.link === l && this.round && this.host) this.round.cmds(i, r); };
    l.onClose = why => { if (s.link === l) this.gone(i, why); };
    l.send({ t: 'yes', seat: i, code: this.code, epoch: this.epoch }); if (back && this.st === 'end' && this.table && m.rid === this.rid) l.send({ t: 'end', rid: this.rid, rows: this.table });   // the round ended while they were cut off: they still get its table
    if (playing) { this.game.seat(i, 'human', s.name); this.round.seatIn(s); }
    this.tellAll(); if (playing) l.send(this.goMsg(true)); this.say(back ? 'back' : 'came', i); this.slots();
    if (this.quick && this.st === 'lobby') this.cdAt = now() + (this.humans().length >= SEATS ? 4000 : 10000);
  }
  ask(i, l, m) {   // everything a guest may ask of a host. Anything else is ignored
    const s = this.seats[i]; if (s.link !== l) return;
    if (m.t === 'gear' && this.game.offers(m.s, m.w)) { s.next = { s: m.s, w: m.w }; if (this.st !== 'play') { s.s = m.s; s.w = m.w; } this.tellSoon(); }
    else if (m.t === 'ready') { s.ready = !!m.on; this.tellSoon(); }
    else if (m.t === 'name') { s.name = cleanName(m.name) || this.game.nomad(i); s.plain = !cleanName(m.name); this.tellSoon(); }
    else if (m.t === 'seat' && int(m.n, 0, 3) && this.st !== 'play') this.move(i, m.n);
    else if (m.t === 'bye') { s.link = null; l.onClose = () => {}; l.close('bye'); this.gone(i, 'bye'); }
  }
  move(i, n) {   // sit at another free seat: that is how a player picks their nomad
    const a = this.seats[i], b = this.seats[n]; if (!b.bot || b.th) return; this.seats[i] = b; this.seats[n] = a; b.th = ''; if (a.plain) a.name = this.game.nomad(n); if (i === this.seat) this.seat = n;   // plain: gave no name and goes by the nomad's, which changes with the seat
    if (a.link) { const l = a.link; l.onSafe = q => this.ask(n, l, q); l.onFast = (type, r) => { if (type === T_CMD && a.link === l && this.round && this.host) this.round.cmds(n, r); }; l.onClose = why => { if (a.link === l) this.gone(n, why); }; l.send({ t: 'yes', seat: n, code: this.code, epoch: this.epoch }); l.send(this.roomMsg()); }
    if (n === this.seat) this.tellAll(); else this.tellSoon();
  }
  kick(i) { const s = this.seats[i]; if (!this.host || i === this.seat || s.bot) return; this.bans.add(s.th); if (s.link) { const l = s.link; s.link = null; l.onClose = () => {}; l.send({ t: 'no', why: 'kick' }); setTimeout(() => l.close('kick'), 300); } this.gone(i, 'kick'); s.th = ''; }
  gone(i, why) {   // a player left: their nomad plays on as a bot, and keeps its jewels, gear and name. The same phone can take it back
    const s = this.seats[i]; s.link = null; if (s.bot) return; if (why !== 'bye' && why !== 'kick' && why !== 'flood') this.miss(s.pid); s.bot = true; s.ready = false; s.away = false; s.ping = 0;
    if (this.st === 'play') this.game.seat(i, 'bot', s.name); else { if (why === 'bye' || why === 'kick') s.th = ''; }
    this.tellAll(); this.say('left', i, s.name); this.slots();
  }
  slots() {   // a full public table takes its name off the broker, and puts it back when a seat is free
    if (!this.slot || !this.host) return; const full = this.humans().length >= SEATS;
    if (full && !this.slot.resting) { this.slot.resting = true; try { this.slot.disconnect(); } catch (e) {} } else if (!full && this.slot.resting) { this.slot.resting = false; try { this.slot.reconnect(); } catch (e) {} }
  }
  roomMsg() { return { t: 'room', st: this.st, epoch: this.epoch, rid: this.rid, m: this.map, host: this.seat, quick: this.quick, cd: this.cd, seats: this.seats.map(s => ({ n: s.name, b: s.bot, s: s.s, w: s.w, r: s.ready, a: s.away, p: Math.min(999, Math.round(s.ping)), id: s.pid, h: s.th })) }; }
  tellAll() { clearTimeout(this.telling); this.telling = 0; this.toldAt = now(); const m = this.roomMsg(); for (const s of this.seats) if (s.link) s.link.send(m); this.say('change'); }
  tellSoon() {   // what one guest asks for is news for all the others. The first time it goes out at once, then four times a second at most: otherwise two rude guests, each within their own limit, could use the host to flood everybody else off the table
    if (this.telling) return; const wait = 250 - (now() - this.toldAt); if (wait <= 0) { this.tellAll(); return; }
    const run = this.run; this.telling = setTimeout(() => { this.telling = 0; if (run === this.run && this.host) this.tellAll(); }, wait);
  }
  goMsg(late) { return { t: 'go', rid: this.rid, late, m: this.map, o: this.order, seats: this.seats.map(s => ({ n: s.name, b: s.bot, s: s.s, w: s.w })) }; }
  start() {   // host only
    if (!this.host || this.st === 'play') return; this.rid++; this.cd = -1; this.cdAt = 0; this.order = this.game.order(this.map);
    const deal = this.game.deal(this.seats.map(s => s.bot ? null : (s.next ? { s: s.next.s, w: s.next.w } : { s: s.s, w: s.w })));
    this.seats.forEach((s, i) => { s.s = deal[i].s; s.w = deal[i].w; s.ready = false; s.q = null; if (s.bot) { s.name = this.game.nomad(i); s.th = ''; } });
    this.st = 'play'; this.tellAll(); for (const s of this.seats) if (s.link) s.link.send(this.goMsg(false));
    this.game.begin({ role: 'host', map: this.map, order: this.order, seat: this.seat, seats: this.seats.map(s => ({ name: s.name, bot: s.bot, s: s.s, w: s.w })) }); this.round = new HostRound(this, this.game); this.say('go');
  }
  over() {   // the game says time is up. The host's table is the only one that counts: everybody shows exactly this
    if (!this.host || !this.round || this.round.done) return; this.round.done = true; const rows = this.game.results(); this.table = rows;
    for (const s of this.seats) if (s.link) s.link.send({ t: 'end', rid: this.rid, rows }); this.afterRound();
  }
  afterRound() { this.st = 'end'; this.cdAt = this.host ? now() + 20000 : 0; for (const s of this.seats) s.ready = false; if (this.host) { this.seats.forEach((s, i) => { if (s.bot) s.name = this.game.nomad(i); }); this.tellAll(); } this.say('end'); }

  /* ----- guest: what the host may tell us ----- */
  hear(m) {
    if (m.t === 'room') {
      if (!Array.isArray(m.seats) || m.seats.length !== SEATS || !int(m.host, 0, 3) || !int(m.epoch, 0, 1e6) || !int(m.rid, 0, 1e6) || m.epoch < this.epoch) return;
      if (this.st !== 'play' && int(m.m, 0, this.game.maps - 1)) this.map = m.m;   // during a round its map is the one that came with `go`
      this.epoch = m.epoch; this.quick = !!m.quick; const said = this.said && now() - this.said.t < 1000 ? this.said : null; this.cd = int(m.cd, -1, 99) ? m.cd : -1; this.hostSeat = m.host; const was = this.seats;
      this.seats = m.seats.map((s, i) => { s = s || {}; return { bot: !!s.b, name: cleanName(s.n) || this.game.nomad(i), s: int(s.s, 0, this.game.shoes - 1) ? s.s : 0, w: int(s.w, 0, this.game.weapons - 1) ? s.w : 0, ready: !!s.r, away: !!s.a, ping: int(s.p, 0, 999) ? s.p : 0, pid: typeof s.id === 'string' ? s.id.slice(0, 80) : '', th: typeof s.h === 'string' ? s.h.slice(0, 32) : '', link: null }; });
      if (this.st === 'play') this.seats.forEach((s, i) => { this.game.seat(i, s.bot ? 'bot' : 'human', s.name); if (i !== this.seat) { if (s.bot && !was[i].bot) this.say('left', i, s.name); if (!s.bot && was[i].bot && was[i].name) this.say('came', i); } });
      else if (said && this.seats[this.seat]) this.seats[this.seat].ready = said.on;   // an older word from the host must not undo a tap it has not heard of yet
      if (this.st === 'dial' || this.st === 'moving') { this.st = m.st === 'play' ? this.st : 'lobby'; } if (m.st === 'lobby' && this.st === 'end' && this.rid === m.rid) this.st = 'end'; this.say('change'); this.stage();
    } else if (m.t === 'yes' && int(m.seat, 0, 3)) { this.seat = m.seat; this.say('change'); }
    else if (m.t === 'go') {
      if (!int(m.rid, 0, 1e6) || !int(m.m, 0, this.game.maps - 1) || !Array.isArray(m.seats) || m.seats.length !== SEATS) return;   // an arena we do not have: no round
      const seats = m.seats.map((s, i) => { s = s || {}; return { name: cleanName(s.n) || this.game.nomad(i), bot: !!s.b, s: int(s.s, 0, this.game.shoes - 1) ? s.s : 0, w: int(s.w, 0, this.game.weapons - 1) ? s.w : 0 }; });
      const cont = this.keep && this.rid === m.rid; this.rid = m.rid; this.st = 'play'; this.keep = false; this.handed = null; this.map = m.m; this.order = Array.isArray(m.o) && m.o.length === SEATS && m.o.every(v => int(v, 0, SEATS - 1)) && new Set(m.o).size === SEATS ? m.o : null;
      this.game.begin({ role: 'guest', map: this.map, order: this.order, seat: this.seat, seats, late: !!m.late, cont }); this.round = new GuestRound(this, this.game); this.say('go', !!m.late && !cont);
    } else if (m.t === 'end') {
      if (m.rid !== this.rid || !Array.isArray(m.rows) || !(this.st === 'play' || this.st === 'moving' && this.keep)) return; const rows = m.rows.slice(0, SEATS).map(r => Array.isArray(r) && r.length === (this.game.row || 4) && int(r[0], 0, 3) && r.slice(1).every(v => int(v, 0, 99999)) ? r : null); if (rows.length !== SEATS || rows.includes(null)) return;
      if (this.round) this.round.done = true; this.table = rows; this.keep = false; this.game.finish(rows); this.afterRound();
    } else if (m.t === 'bye') { this.clean = true; const l = this.link; this.link = null; if (l) { l.onClose = () => {}; l.close('bye'); } this.hostLost('bye'); }
    else if (m.t === 'no' && m.why === 'kick') { keepOut(this.code); this.leave(true); this.say('fail', 'kick'); }
  }

  /* ----- the host is gone ----- */
  async hostLost(why) {
    if (this.host || this.st === 'off' || this.st === 'dial' || this.st === 'moving') return;
    const run = this.run, was = this.st, old = this.hostSeat, l = this.link; this.link = null; if (l) { l.onClose = () => {}; l.close('lost'); } this.st = 'moving'; this.moveFrom = was; this.keep = was === 'play'; this.say('moving', this.seats[old] ? this.seats[old].name : ''); this.say('change');
    const S = this.seats, order = [0, 1, 2, 3].filter(i => i !== old && !S[i].bot && !S[i].away);
    try {
      if (why !== 'bye') for (const end = now() + (TEST.cut || 9000); ;) {   // was it only us? Then our seat is still there
        try { await this.knock(run, this.doorName(), 2600); this.say('moved'); return; } catch (e) {
          this.alive(run); if (e.why !== 'offline' || now() > end) break;   // 'offline': not even the broker hears us, so it is our own network that is gone. Wait for it a little before playing on alone
          this.say('cut'); if (this.me && this.me.wake) this.me.wake(); await sleep(600);
        }
      }
      for (const i of order) {   // everyone walks the same list from the last seating plan, so everyone ends up at the same phone
        if (i === this.seat) { await this.promote(run, was, old, why); return; }
        for (let k = 0; k < 2; k++) { this.alive(run); try { await this.knock(run, S[i].pid, k ? 4500 : 3000); this.say('moved', i); return; } catch (e) { if (e.why === 'full' || e.why === 'kick' || e.why === 'left') throw e; } }
      }
      await this.promote(run, was, old, why);
    } catch (e) { if (run === this.run) { if (e.why !== 'left') this.fail(run, e); } }
  }
  async promote(run, was, old, why) {   // this phone runs the round now, from the last thing it was told
    this.alive(run); const last = this.round && this.round.latest, snap = this.handed && !(last && last.tick > this.handed.tick) ? this.handed : last; this.handed = null; this.host = true; const gone = [this.doorName(), this.hostId]; this.epoch++; this.link = null; this.lost = []; if (why !== 'bye') gone.forEach(id => this.miss(id));
    this.seats.forEach((s, i) => { s.link = null; if (i === this.seat) return; if (i === old) { s.bot = true; s.away = false; } else if (!s.bot) { s.away = true; s.awayAt = now(); } });
    this.hostSeat = this.seat; const w = this.who(); Object.assign(this.seats[this.seat], { th: hash(w.tok), plain: !w.name });
    if (was === 'play' && snap) { this.st = 'play'; this.game.adopt(snap, this.seat, this.seats.map(s => ({ name: s.name, bot: s.bot, s: s.s, w: s.w }))); this.round = new HostRound(this, this.game, snap.tick); this.seats.forEach(s => { s.q = null; }); }
    else { this.st = was === 'play' ? 'lobby' : was; this.round = null; if (this.st === 'end') this.cdAt = now() + 20000; if (this.st === 'lobby') this.lobbyAt = now(); }
    this.say('hosting', was === 'play'); this.say('change'); const wait = this.pend; this.pend = []; for (const p of wait) if (p.hi) this.admit(p); else this.pend.push(p);
    const id = this.doorName(), mine = this.epoch; for (let i = 0; i < 40 && run === this.run && this.host && this.epoch === mine; i++) { try { const d = await openPeer(id, l => this.arrive(l)); if (run !== this.run || !this.host || this.epoch !== mine) d.destroy(); else this.door = d; break; } catch (e) { await sleep(Math.min(15000, 3000 + i * 1500)); } }
  }
  handOver() {   // the host is leaving, or its phone is about to put the page to sleep: pass the whole round on while there is still time
    if (!this.host || !this.seats.some((s, i) => i !== this.seat && !s.bot && s.link && s.link.up)) return false; if (this.telling) this.tellAll();
    this.seats.forEach((s, i) => { if (s.link) { if (this.round && this.st === 'play') s.link.sendBig(this.round.full(i)); s.link.send({ t: 'bye' }); } }); return true;
  }
  stepDown(to) {   // come back as a guest, to the seat we had: after a hand-over with the page still alive, or (`to`: whose phone) because the round is going on over there
    const next = [0, 1, 2, 3].find(i => i !== this.seat && (to ? this.seats[i].pid === to : !this.seats[i].bot && this.seats[i].link)); if (next === undefined && !to) return; const run = this.run, pid = to || this.seats[next].pid;
    this.host = false; this.lost = []; this.keep = this.st === 'play'; if (next !== undefined) this.hostSeat = next; this.moveFrom = this.st; this.st = 'moving'; const door = this.door, slot = this.slot; this.door = this.slot = null; for (const s of this.seats) { if (s.link) s.link.onClose = () => {}; s.link = null; } this.round = null;
    setTimeout(() => { for (const d of [door, slot]) if (d) { d.resting = true; d.destroy(); } }, 1200); if (to) this.say('found'); else this.say('moving', ''); this.say('change');
    this.back = async () => { if (this.st !== 'moving' || run !== this.run || this.backing) return; this.backing = true; try { await this.ownPeer(run); for (let i = 0; i < 4; i++) { this.alive(run); try { await this.knock(run, pid, 6000); this.say('moved'); return; } catch (e) { if (e.why === 'full' || e.why === 'left') throw e; await sleep(700); } } throw new Fail('gone'); } catch (e) { this.fail(run, e); } finally { this.backing = false; } };
    setTimeout(this.back, to ? 60 : 900);
  }
  /* Two rounds out of one. A phone that loses its network for a few seconds cannot tell that from the others having left: it plays on with bots, and so does the other side.
     Whoever hosts alone after losing somebody without a goodbye therefore keeps asking them: are you running our room too? Then one of the two rounds has to go, and both sides must pick the same one:
     the one with more people; then the later round; then the one that has played further; then the older host. A host with people around it never moves, so nobody can lure a room away. */
  miss(id) { if (typeof id !== 'string' || !id) return; const q = this.lost.find(x => x.id === id); if (q) q.at = now(); else { this.lost.push({ id, at: now() }); if (this.lost.length > 6) this.lost.shift(); } this.looks = 0; this.lookAt = now() + 1500; }
  async look() {
    if (this.looking || !this.host) return; this.looking = true; const run = this.run, epoch = this.epoch, still = () => run === this.run && this.host && this.epoch === epoch && this.live() === 1;
    try {
      const me = await this.ownPeer(run); if (me.disconnected && me.wake) { me.wake(); return; }
      for (const { id } of this.lost.slice()) {
        const l = await dial(me, id, 3000).catch(() => null); if (!l) { if (still()) continue; return; }
        const a = await new Promise(ok => { const t = setTimeout(() => ok(null), 2000); l.onSafe = m => { if (m.t === 'is') { clearTimeout(t); ok(m); } }; l.send({ t: 'who' }); }); l.close('asked'); if (!still()) return;
        if (!a || a.host !== true || a.code !== this.code || a.free === false || !int(a.epoch, 0, 1e6)) continue;
        const n = int(a.n, 1, SEATS) ? a.n : 1, rid = int(a.rid, 0, 1e6) ? a.rid : 0, ahead = (int(a.tick, 0, 1e7) ? a.tick : 0) - (this.round ? this.round.tick : 0);
        if (n > 1 || rid > this.rid || (rid === this.rid && (ahead > 45 || (ahead >= -45 && a.epoch < epoch)))) { this.stepDown(id); return; }
      }
    } catch (e) {} finally { this.looking = false; }
  }
  hidden(h) {   // this page went to the background, or came back
    if (h) { if (this.host && this.st === 'play' && this.handOver()) this.stepDown(); return; }
    for (const p of [this.me, this.door, this.slot]) if (p && p.disconnected && !p.resting && p.wake) p.wake(); if (this.st === 'moving' && this.back) this.back();
  }
  leave(quiet) {
    if (this.st === 'off') return; if (this.host) this.handOver(); else if (this.link) this.link.send({ t: 'bye' });
    const ps = [this.me, this.door, this.slot]; for (const s of this.seats) if (s.link) s.link.onClose = () => {}; if (this.link) this.link.onClose = () => {}; this.run = {}; this.me = this.door = this.slot = null; this.off();
    setTimeout(() => { for (const p of ps) if (p) { p.resting = true; try { p.destroy(); } catch (e) {} } }, 350); if (!quiet) this.say('change');   // a moment for the goodbye to get out
  }

  broken() { this.leave(true); this.say('fail', 'broken'); }   // arena.js: this round cannot be shown any more

  /* ----- what a player may ask, wherever they are ----- */
  setGear(s, w) { if (this.host) { const m = this.seats[this.seat]; m.next = { s, w }; if (this.st !== 'play') { m.s = s; m.w = w; } this.tellAll(); } else if (this.link) this.link.send({ t: 'gear', s, w }); }
  setReady(on) { this.said = { on, t: now() }; if (this.host) { this.seats[this.seat].ready = on; this.tellAll(); } else if (this.link) this.link.send({ t: 'ready', on }); }
  setName(n) { n = cleanName(n); if (this.host) { Object.assign(this.seats[this.seat], { name: n || this.game.nomad(this.seat), plain: !n }); this.tellAll(); } else if (this.link) this.link.send({ t: 'name', name: n }); }
  setMap(k) { if (!this.host || this.st === 'play' || k === this.map || !int(k, 0, this.game.maps - 1)) return; this.map = k; this.tellAll(); this.stage(); }   // the host's choice for the next round
  setSeat(n) { if (this.host) { if (this.st !== 'play') this.move(this.seat, n); } else if (this.link) this.link.send({ t: 'seat', n }); }

  /* ----- four times a second ----- */
  beat() {
    const t = now(), slept = t - (this.beatAt || t); this.beatAt = t; if (this.st === 'off') return; this.stage(); const odd = this.n = (this.n || 0) + 1;
    if (this.host) {
      if (slept > 4500) { for (const s of this.seats) if (s.pid && (!s.bot || s.link)) this.miss(s.pid); this.lookAt = t; }   // this phone slept while it was the host, too suddenly to hand over: the others have probably moved on
      this.lost = this.lost.filter(q => t - q.at < 150000 && !this.seats.some(s => s.pid === q.id && s.link && s.link.up && t - s.link.heard < 2000));
      if (this.lost.length && t > this.lookAt && !this.looking && this.live() === 1) { this.lookAt = t + Math.min(20000, 2500 * 1.4 ** this.looks++); this.look(); }
    }
    this.pend = this.pend.filter(p => { if (t - p.t > 7000) { p.l.close('slow'); return false; } return true; });
    if (this.link) { if (slept > 1500) this.link.heard = t; if (odd % 2 === 0) this.link.ping(); if (this.seats[this.seat]) this.seats[this.seat].ping = this.link.rtt; if (t - this.link.heard > (this.st === 'play' ? 3000 : 25000)) this.hostLost('silence'); return; }
    if (!this.host) return; let dirty = false;
    this.seats.forEach((s, i) => {
      if (s.bot || i === this.seat) return;
      if (s.link) {
        if (odd % 2 === 0) s.link.ping(); s.ping = s.link.rtt; const q = t - s.link.heard;
        if (this.st === 'play') { const idle = t - (s.fed || t) > 3000 || q > 3000; if (idle !== s.away) { s.away = idle; if (idle) this.miss(s.pid); this.game.seat(i, idle ? 'bot' : 'human', s.name); if (!idle) this.round.seatIn(s); dirty = true; } if (q > 20000) { s.link.close('silence'); } }   // silent for 3 s: a bot steers until the thumb is back
        else if (q > 30000) s.link.close('silence'); else if (s.away && q < 2000) { s.away = false; dirty = true; }
      } else if (s.away && t - s.awayAt > 9000) this.gone(i, 'lost');   // did not find its way to the new host
    });
    const hs = this.humans(), rdy = hs.length > 0 && hs.every(s => s.ready); let cd = -1;
    if (this.st === 'lobby' || this.st === 'end') {
      if (rdy && hs.length > 1 && !(this.cdAt && this.cdAt - t < 3000)) this.cdAt = t + 3000;
      if (this.st === 'lobby' && this.quick && !this.cdAt && t - this.lobbyAt > (TEST.alone || 20000)) this.cdAt = t + 5000;   // nobody yet: play with bots, and let people drop in
      if (this.st === 'lobby' && !this.quick && !rdy) this.cdAt = 0; if (this.st === 'end' && rdy && hs.length === 1) this.cdAt = Math.min(this.cdAt || 1e18, t + 400);
      if (this.st === 'lobby' && this.quick && hs.length === 1 && odd % 28 === 0) this.seek();
      if (this.cdAt) { cd = Math.max(0, Math.ceil((this.cdAt - t) / 1000)); if (t >= this.cdAt) { this.start(); return; } }
    }
    if (cd !== this.cd) { this.cd = cd; dirty = true; } if (dirty || odd % 8 === 0) this.tellAll();
  }
}

window.SandglassNet = { PROTO, SEATS, NS, ALPHA, Room, Link, HostRound, GuestRound, Writer, Reader, putSnap, getSnap, putCmds, getCmds, cmdKey, keyCmd, pads, cleanName, cleanCode, newCode, hash, openPeer, dial, loadPeer, TEST };
})();
