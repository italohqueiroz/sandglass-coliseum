/* =========================================================
   Sandglass Coliseum, online: the only file that knows both the game and the network.
   It turns the arena into numbers and back, runs the round in fixed steps on the host, runs this seat ahead on a guest,
   and places everybody else in between two snapshots. A plain script: it sees the game's own G, P, stepFighter and so on.
   ========================================================= */
(function () {
'use strict';
const NET = window.SandglassNet, TEST = NET.TEST;

/* ---------- what goes over the wire ----------
   p: a place, in eighths of a step, blended between snapshots. v: a speed. n: a whole number.
   t: a timer. Sent as the tick at which it runs out, so a timer that is simply running costs nothing. */
const bits = (o, list) => list.reduce((n, k, i) => n | (o[k] ? 1 << i : 0), 0);
const FLAGS = ['grounded', 'moving', 'stabAlt', 'slam', 'rangOut', 'bomb', 'gateHold', 'turning', 'rise'];
const ref = f => f ? f.id + 1 : 0, seatOf = n => G.fighters[n - 1] || null;
const end = (v, T) => v > 0 ? T + Math.max(1, Math.round(v * 60)) : 0, left = (e, t) => e ? Math.max(0, (e - t) / 60) : 0;
const FIGHTER = [['x', 'p'], ['y', 'p'], ['vx', 'v'], ['vy', 'v'], ['fling', 'v'], ['flags', 'n'], ['dir', 'n'], ['plat', 'n'], ['onRope', 'n'], ['jewels', 'n'], ['caught', 'n'], ['bombed', 'n'], ['strikeCd', 't'], ['snareCd', 't'], ['shoeCd', 't'],
  ['stun', 't'], ['inv', 't'], ['swingT', 't'], ['swingDur', 'c'], ['ghostT', 't'], ['burrowT', 't'], ['dashT', 't'], ['chill', 't'], ['airJumps', 'n'], ['bombInv', 't'], ['gateCd', 't'], ['aimT', 't'], ['cuts', 'n'], ['want', 'n'], ['threw', 'n'],
  ['gated', 'n'], ['dropT', 't'], ['aimLen', 'c'], ['combo', 'n'], ['comboT', 't']];   // for the eye and the ear: a gate crossed, a drop through a tier, how long this wind-up lasts
const TYPES = Object.keys(MONSTERS);
const KINDS = [
  { list: 'fighters', id: f => f.id, f: FIGHTER },
  { list: 'monsters', f: [['x', 'p'], ['type', 'n'], ['plat', 'n'], ['hp', 'n'], ['flags', 'n'], ['atkCd', 't'], ['flash', 't'], ['grow', 'c'], ['daze', 't'], ['chill', 't'], ['foe', 'n'], ['kx', 'v'], ['graceT', 'n']] },
  { list: 'pickups', f: [['x', 'p'], ['y', 'p'], ['vx', 'v'], ['vy', 'v'], ['v', 'n'], ['life', 't'], ['flags', 'n'], ['pull', 'n']] },
  { list: 'bombs', f: [['x', 'p'], ['y', 'p'], ['tele', 't'], ['born', 'n'], ['flags', 'n']] },
  { list: 'flying', f: [['x', 'p'], ['y', 'p'], ['vx', 'q'], ['vy', 'q'], ['owner', 'n'], ['bat', 'n'], ['fuse', 't'], ['R', 'n'], ['lx', 'n'], ['ly', 'n'], ['flags', 'n'], ['born', 'n']] },
  { list: 'snares', f: [['x', 'p'], ['y', 'p'], ['vx', 'v'], ['owner', 'n'], ['life', 't']] },
  { list: 'shots', f: [['x', 'p'], ['y', 'p'], ['vx', 'v'], ['owner', 'n'], ['kind', 'n'], ['flags', 'n'], ['born', 'n']] },
];
KINDS.forEach(K => { K.n = K.f.length; K.at = {}; K.f.forEach(([k], i) => K.at[k] = i); });
const [KF, KM, KP, KB, KY, KS, KH] = [0, 1, 2, 3, 4, 5, 6], at = KINDS.map(K => K.at);
const SPECIAL = [
  { flags: f => bits(f, FLAGS), plat: f => f.plat ? f.plat.i : -1, onRope: f => f.onRope ? ROPES.indexOf(f.onRope) + 1 : 0 },
  { type: m => TYPES.indexOf(m.type), plat: m => m.plat.i, flags: m => (m.dir > 0 ? 1 : 0) | (m.idle ? 2 : 0), foe: m => ref(m.foe), graceT: m => m.graceT > G.clock ? Math.round(m.graceT * 60) : 0 },
  { flags: p => p.grounded ? 1 : 0, pull: p => ref(p.pull), vx: p => p.grounded ? 0 : Math.round(p.vx), vy: p => p.grounded ? 0 : Math.round(p.vy) },
  { flags: b => b.grounded ? 1 : 0, born: (b, T) => T - Math.round(b.t * 60) },
  { owner: b => ref(b.owner), bat: b => ref(b.bat), flags: b => b.land ? 1 : 0, born: (b, T) => T - Math.round(b.t * 60) },
  { owner: s => ref(s.owner) },
  { owner: s => ref(s.owner), kind: s => s.kind === 'bow' ? 0 : 1, flags: s => s.back ? 1 : 0, born: (s, T) => T - Math.round(s.t * 60) },
];
const put = (o, k, kind, T) => { const v = o[k] || 0; return kind === 'p' ? Math.round(v * 8) : kind === 't' ? end(v, T) : kind === 'c' ? Math.round(v * 100) : kind === 'q' ? Math.round(v * 4) : Math.round(v); };
const read = (v, kind, t) => kind === 'p' ? v / 8 : kind === 't' ? left(v, t) : kind === 'c' ? v / 100 : kind === 'q' ? v / 4 : v;

// This seat's own nomad goes out whole and unrounded, because the guest carries on from it. The list writes itself from newFighter():
// a movement field added to the game travels without a change here.
const STATIC = ['id', 'look', 'isBot', 'aggr', 'sloppy', 'spd', 'swing', 'reel', 'react', 'greed'];
let SELF = null;
function selfKeys() { const g = G.gear; G.gear = ROSTER.map(() => ({ s: 0, w: 0 })); const f = newFighter(0); G.gear = g; return Object.keys(f).filter(k => (typeof f[k] === 'number' || typeof f[k] === 'boolean') && !STATIC.includes(k)).sort().map(k => [k, typeof f[k] === 'boolean']); }
SELF = selfKeys();
const EVENTS = Object.keys(SAY), EV = {}; EVENTS.forEach((k, i) => EV[k] = i);
const WHOSE = { gate: 1, bolt: -1, bombIn: -1, thud: -1, boom: -1, tick: -1, go: -1, gilded: -1 };   // which argument of an event is the seat it is about
// What each number may be when it comes from another phone. Wide enough for any real round (tests/fields.mjs plays them), narrow enough that no size, place or time can break the drawing.
const LIM = { p: [-4000, 24000], v: [-8000, 8000], q: [-32000, 32000], c: [0, 400], t: [0, 'tick'], n: [-1e7, 1e7] };
const ONLY = { hp: [-500, 2000], dir: [-1, 1], R: [0, 400], jewels: [0, 99999], combo: [0, 9999], v: [0, 9999], type: [0, TYPES.length - 1], plat: [-1, Math.max(...MAPS.map(M => M.tiers.length)) - 1], onRope: [0, Math.max(...MAPS.map(M => M.ropes.length))], foe: [0, 4], owner: [0, 4], bat: [0, 4], pull: [0, 4], graceT: [0, 1e7], airJumps: [-9, 9] };
const SIZE = { hit: 3, caught: 3, boom: 2 };   // which argument of an event is a radius
const schema = { g: 10, gLim: [...Array(10)].flatMap((_, i) => i === 4 || i === 5 ? [0, 1] : [0, 'tick']), kinds: KINDS.map((K, k) => ({ n: K.n, lim: K.f.flatMap(([n, kind]) => kind === 'n' && ONLY[n] ? ONLY[n] : LIM[kind]) })), self: SELF.length + 4, events: EVENTS.map(k => SAY[k].length),
  selfLim: [...SELF.map(([k]) => k === 'x' || k === 'y' ? 4000 : 1e6), 99, 99, 99, 1e9],
  fine: (k, a) => a.every(v => Math.abs(v) < 1e5) && !(EVENTS[k] in SIZE && (a[SIZE[EVENTS[k]]] < 0 || a[SIZE[EVENTS[k]]] > 400)) };
const LOOKS = ['name', 'line', 'rich', 'trickles', 'props', 'theme'];   // of a map: what no rule reads
const rules = NET.hash(JSON.stringify([NET.PROTO, RULES_V, MAPS.map(M => Object.entries(M).filter(([k]) => !LOOKS.includes(k))), MONSTERS, SHOES.map(s => [s.id, s.cd]), WEAPONS.map(w => [w.id, w.cd, w.dmg, w.reach, w.range]), OFFER, BOMB, GATE, MOVE, STEP, ROUND_TIME, GRAV, JEWEL_REST, COMBO, KINDS.map(K => K.f), SELF, EVENTS, schema.events, typeof ONLINE === 'undefined' ? 0 : ONLINE.v]));   // two phones play together only if every rule and every message agrees

/* ---------- host: the arena as numbers ---------- */
let nextId = 1; const seats = [], hx = new WeakMap();
const tierRest = i => { const c = G.tierRest && G.tierRest[i]; return c > G.clock ? Math.round(c * 60) : 0; };
function capture(T) {
  const s = { tick: T, g: [end(G.time, T), end(G.intro, T), end(G.bombT, T), end(G.spawnT, T), G.bombSeen ? 1 : 0, G.scarabDone ? 1 : 0, tierRest(1), tierRest(2), tierRest(3), tierRest(4)], e: [] };
  KINDS.forEach((K, k) => {
    const map = new Map(), sp = SPECIAL[k];
    for (const o of G[K.list]) { const id = K.id ? K.id(o) : o.nid || (o.nid = nextId = nextId % 60000 + 1); map.set(id, K.f.map(([n, kind]) => sp[n] ? sp[n](o, T) : put(o, n, kind, T))); }
    s.e.push(map);
  });
  return s;
}
function self(i) { const f = G.fighters[i], a = new Float64Array(schema.self); SELF.forEach(([k], n) => a[n] = +f[k] || 0); const n = SELF.length; a[n] = f.plat ? f.plat.i : -1; a[n + 1] = f.onRope ? ROPES.indexOf(f.onRope) : -1; a[n + 2] = f.dropPlat ? f.dropPlat.i : -1; return a; }
function tick() {   // host: one step of the whole arena, the same step Training takes
  update(STEP); const T = G.tick;
  for (const e of HEARD) if (e[0] === 'net') { const f = G.fighters[e[1]]; if (f && WATCH && !G.snares.some(s => s.owner === f && s.life > 0.5)) { WATCH.tell({ k: 'snare', f, x: f.x + f.dir * 12, y: f.y - 20 }); if (HEARD.some(q => q[0] === 'strong' && q[1] === e[1])) WATCH.tell({ k: 'strong', f, x: f.x + f.dir * 12, y: f.y - 20 }); } }   // thrown at somebody so near that it closed in the very same step: it never lay in G.snares, where the watcher looks
  for (const m of G.monsters) { let h = hx.get(m); if (!h) hx.set(m, h = { x: new Float32Array(40), from: T }); h.x[T % 40] = m.x; h.to = T; }   // the last two thirds of a second of every scorpion
}
const past = (m, back) => { const h = hx.get(m); if (!h) return m.x; const t = Math.max(h.from, h.to - Math.min(36, Math.round(back))); return h.x[t % 40]; };
function asSeen(back, fn) {   // a remote player aims at what is on their screen, a moment ago: put the scorpions back there while the blow is judged
  if (back < 1 || TEST.norewind) return fn(); const keep = G.monsters.map(m => { const x = m.x; m.x = past(m, back); return x; }), list = G.monsters.slice();
  try { return fn(); } finally { list.forEach((m, i) => { m.x = keep[i]; }); }
}
function results() { const S = storyRows(); return G.fighters.map(f => [f.id, f.jewels, f.caught, f.bombed, ...S[f.id]]); }
function deal(kits) {   // people keep what they picked, even twice; bots draw from what is left
  const mix = n => { const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const ss = mix(SHOES.length).filter(i => OFFER.s.includes(i) && !kits.some(k => k && k.s === i)), ws = mix(WEAPONS.length).filter(i => OFFER.w.includes(i) && !kits.some(k => k && k.w === i));
  return kits.map(k => k || { s: ss.pop(), w: ws.pop() });
}

function order(k) {   // host: who starts from which place, on a map that deals them (Training does it in dealGear). It goes out with `go`, so nobody jumps when the first snapshot comes
  if (!MAPS[k].mix) return null; const a = [0, 1, 2, 3]; for (let i = 3; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a;
}
function scene(k) {   // the arena of the round to come, put up while a menu covers it. Asked four times a second (net.js, stage): after a round it waits until the results are up and their lock is over, because setMap() clears the last picture away
  if (LAND.k === k || G.mode === 'play' || endLocked()) return; const c = G.mode === 'end' && document.getElementById('end').classList; if (c && !c.contains('turning')) { c.add('turning'); return; }   // nearly black behind the card first, and at the next beat the change
  setMap(k); if (c) setTimeout(() => c.remove('turning'), 420);
}

/* ---------- guest: numbers back into the arena ---------- */
const objs = KINDS.map(() => new Map()), stock = () => { if (WATCH) WATCH.reset(G); }; let fates = [], bites = [], booms = [], slam = null, last = null, back = false, gone = false, fresh = true, mineNow = [], sparks = [], prev = { x: 0, y: 0 }, drawn = null, cast = 0, blows = [], heard = null, blind = false;
function make(k, a, id) {
  if (k === KM) { const m = newMonster(TYPES[a[at[KM].type]] || 'beetle', P[a[at[KM].plat]] || P[0], a[0] / 8), q = at[KM]; m.nid = id; m.hp = m.hpL = m.shown = a[q.hp]; m.spark = 0; m.lit = a[q.flash]; m.stood = false; m.kick = 0; m.bit = 0; m.bitAt = 0; m.cdE = a[q.atkCd]; m.hx = a[0] / 8; m.cx = m.x; m.cy = m.y; return m; }   // lit: the flash shown last. bit, bitAt: a bite, and when it was shown. hx: where it is for the host
  const o = { nid: id, x: a[0] / 8, y: a[1] / 8, t: 0, seen: performance.now() };
  if (k === KP) return Object.assign(o, { vx: 0, vy: 0, grounded: false, plat: null, delay: 0, life: 30, bob: rand(0, TAU), v: 1, pull: null });
  if (k === KB) return Object.assign(o, { vy: 0, grounded: true, plat: null, tele: 0, bob: rand(0, TAU) });
  if (k === KY) return Object.assign(o, { vx: 0, vy: 0, spin: 0, R: BOMB.R, bat: null, dead: false, sx: a[0] / 8, sy: a[1] / 8 });
  if (k === KS) return Object.assign(o, { vx: 0, spin: 0, life: 0.5 });
  return Object.assign(o, { vx: 0, spin: 0, back: false, hit: new Set(), out: 0.5, life: 1, kind: a[at[KH].kind] ? 'rang' : 'bow' });
}
const FIX = [   // what cannot be copied field by field
  (f, a, q) => { const n = a[q.flags]; FLAGS.forEach((k, i) => f[k] = !!(n & 1 << i)); f.stabAlt = +f.stabAlt; f.plat = P[a[q.plat]] || f.plat; f.onRope = ROPES[a[q.onRope] - 1] || null; },
  (m, a, q) => { m.plat = P[a[q.plat]] || m.plat; m.y = m.plat.y; m.dir = a[q.flags] & 1 ? 1 : -1; m.idle = !!(a[q.flags] & 2); m.foe = seatOf(a[q.foe]); m.graceT = a[q.graceT] / 60; m.type = TYPES[a[q.type]] || m.type; },
  (p, a, q) => { p.grounded = !!(a[q.flags] & 1); p.pull = seatOf(a[q.pull]); if (p.grounded && !p.plat) p.plat = findLanding(p.x, p.y - 1, p.y + 1, null); },
  (b, a, q, t) => { b.grounded = !!(a[q.flags] & 1); b.t = Math.max(0, (t - a[q.born]) / 60); if (b.grounded && !b.plat) b.plat = findLanding(b.x, b.y - 1, b.y + 1, null); },
  (b, a, q, t) => { b.owner = seatOf(a[q.owner]); b.bat = seatOf(a[q.bat]); b.land = !!(a[q.flags] & 1); b.t = Math.max(0, (t - a[q.born]) / 60); },
  (s, a, q) => { s.owner = seatOf(a[q.owner]); },
  (s, a, q, t) => { s.owner = seatOf(a[q.owner]); s.back = !!(a[q.flags] & 1); s.t = Math.max(0, (t - a[q.born]) / 60); },
];
function load(k, o, a, t) { KINDS[k].f.forEach(([n, kind], i) => { if (!SPECIAL[k][n] || n === 'vx' || n === 'vy') o[n] = read(a[i], kind, t); }); FIX[k](o, a, at[k], t); }
function place(k, o, id, v) {   // between two snapshots; or a little past the last one when the next is late
  const A = v.A.e[k].get(id), B = v.B && v.B.e[k].get(id), pr = !v.B && v.P && v.P.e[k].get(id), cut = k === KF ? at[KF].cuts : -1; load(k, o, A, v.rT);
  const two = k !== KM; if (!two) { const g = at[KM].grow, s = at[KM].kx; if (B) o.grow = (A[g] + (B[g] - A[g]) * v.u) / 100; o.kx = A[s] * Math.pow(FADE.prey, clamp(v.rT - v.A.tick, 0, 12)); }   // and a shove dies down between two rows as it does on the host: the painted legs tell a shove from a walk by it
  const put2 = (C, u) => { o.x = (A[0] + (C[0] - A[0]) * u) / 8; if (two) o.y = (A[1] + (C[1] - A[1]) * u) / 8; };
  if (B && (cut < 0 || A[cut] === B[cut])) put2(B, v.u);
  else if (pr && (cut < 0 || A[cut] === pr[cut])) put2(pr, -Math.min(6, Math.max(0, v.rT - v.A.tick)) / (v.A.tick - v.P.tick));   // a short guess: the same way, for a tenth of a second at most
}
function flight(a, T, to) {   // where a bomb is right now, from where it was at tick T: its path is pure falling, so nobody has to wait to see it
  const q = at[KY], o = { x: a[0] / 8, y: a[1] / 8, vx: a[q.vx] / 4, vy: a[q.vy] / 4 }; return fall(o, Math.min(to - T, a[q.fuse] - T, 60));
}
function fall(o, n) {
  for (; n > 0 && !o.down; n--) { const k = Math.min(1, n) * STEP; o.vy = Math.min(900, o.vy + GRAV * k); const py = o.y; o.x += o.vx * k; o.y += o.vy * k; if (o.x < 10 || o.x > WW - 10) { o.x = clamp(o.x, 10, WW - 10); o.down = true; } if (o.vy >= 0) { const l = findLanding(o.x, py, o.y, null); if (l) { o.y = l.y; o.down = true; } } }
  return o;
}
function begin(o) {
  fates = []; bites = []; booms = []; slam = last = null; back = gone = false; fresh = true;
  const was = ROLE, cont = o.cont && LAND.k === o.map && G.mode === 'play' && G.fighters.length; ROLE = o.role; REPLAY = false; HEARD.length = 0; drawn = null; mineNow = []; sparks = []; blows = []; heard = null;
  if (cont) { if (was === 'host') { objs.forEach(m => m.clear()); seats.length = 0; G.snares = []; G.shots = []; G.flying = []; }   // two rounds became one again: the numbers this phone gave its own scorpions mean others over there
    o.seats.forEach((s, i) => { G.fighters[i].isBot = s.bot; G.fighters[i].name = i === o.seat ? 'You' : s.name; }); G.player = G.fighters[o.seat]; G.recount = true; return; }   // the same round, from another host
  G.gear = o.seats.map(s => ({ s: s.s, w: s.w })); objs.forEach(m => m.clear()); seats.length = 0; nextId = 1;
  useMap(o.map); LAND.seat = o.order || [0, 1, 2, 3];   // the host's arena and, where the starting places are dealt, his deal. If the scenery was not ready it is built in the next picture, in one go
  buildRound(o.seat, undefined, o.seats); if (TEST.roundTime) G.time = TEST.roundTime; if (o.role === 'guest') { G.monsters = []; if (o.late) { G.intro = 0; G.recount = true; } }
  enterRound(); if (o.late) G.recount = true;
}
function restore(a) { const f = G.player; SELF.forEach(([k, b], n) => f[k] = b ? !!a[n] : a[n]); const n = SELF.length; f.plat = P[a[n]] || P[0]; f.onRope = ROPES[a[n + 1]] || null; f.dropPlat = P[a[n + 2]] || null; if (gone && !f.rangOut) back = true; gone = f.rangOut; }   // gone, back: our boomerang, by the host's word and the one before it
const NOBODY = []; let facing = 0;
function predict(pad, t, g, replay) {   // our own nomad, one step, with the game's own code. On a replay nothing is heard, drawn or thrown
  const f = G.player, clock = G.clock, cuts = f.cuts, keep = replay ? [G.parts, G.texts, G.snares, G.shots, G.flying, G.shake, MUTE] : null; G.clock = t / 60;
  if (replay) { REPLAY = true; MUTE = true; G.parts = []; G.texts = []; G.snares = NOBODY; G.shots = NOBODY; G.flying = NOBODY; }
  facing = replay ? pad.face : 0; const wait = G.intro; G.intro = g[1] && t <= g[1] ? Math.max(0.01, (g[1] - t) / 60) : 0;
  try { if (!(G.intro > 0)) stepFighter(f, playerInput(f, pad, STEP), STEP); if (f.cuts !== cuts) prev = { x: f.x, y: f.y }; }   // a blink or a gate: nothing is drawn between the two places
  finally {
    facing = 0; G.intro = wait; G.clock = clock; NOBODY.length = 0; if (replay) { REPLAY = false; [G.parts, G.texts, G.snares, G.shots, G.flying, G.shake, MUTE] = keep; }
    else for (const [k, list] of [[KS, G.snares], [KH, G.shots], [KY, G.flying]]) for (const o of list) if (!o.nid && !o.k) { o.k = k; o.born = t; o.live = t; mineNow.push(o); }   // something left our hand: it flies at once, and is matched with the host's when that arrives
  }
}
// The state of a scorpion as last heard, plus our own blows the host has not judged yet. Only places need blending: a white ring seen late is a scorpion lost.
// A blow is worked out here with the same dice the host will use (dice()), so its number and the white ring come in the same frame as the tap. The host's word replaces it as soon as it covers that step.
// One exception: a rival's blow that changes nothing for us (no ring, no blow of ours) waits for the rival. His arm is drawn a tenth of a second ago; a creature that flinched and cried out before he had swung looked and sounded wrong.
// Everything about a blow comes from the same row: health, who struck, the white flash, the daze. Mixed from two moments, the figure flinched twice and the blow sounded like somebody else's weapon.
function preyNow(m, id, v) {
  const a = v.L.e[KM].get(id), b = v.A.e[KM].get(id), q = at[KM], me = G.player, w = m.maxHp * weakAt(me), had = m.shown; let own = false; for (const x of blows) if (x.id === id) own = true;
  const theirs = a[q.hp] < m.hpL && a[q.foe] !== ref(me);   // the host's last word brings a blow of somebody else's: in this picture it is his, even while one of ours is still on its way
  const late = !own && a[q.foe] !== ref(me) && b[q.hp] !== a[q.hp] && b[q.hp] <= had && b[q.hp] <= w === a[q.hp] <= w, c = late ? b : a, t = late ? v.rT : v.hT;
  m.hx = a[0] / 8; m.hpL = a[q.hp]; m.hp = c[q.hp]; m.foe = own && !theirs ? me : seatOf(c[q.foe]); m.graceT = a[q.graceT] / 60; m.daze = left(c[q.daze], t); m.chill = left(c[q.chill], t);
  if (own) for (const x of blows) if (x.id === id) wound(m, x.d, x.t);
  if ((late ? v.A : v.L).g[1]) { m.stood = true; m.lit = Math.max(m.lit, c[q.flash]); } else if (m.stood) { m.stood = false; m.lit = Math.max(m.lit, c[q.flash]); }   // while the host counts, its creatures' timers stand and the tick goes on: a flash that was burning looks newer in every row. It is noted, not shown or heard again
  if (c[q.flash] > m.lit + 1) { m.lit = c[q.flash]; m.spark = 0.12; if (!own && WATCH && m.foe && m.hp > had - 0.01) WATCH.tell({ k: 'hit', numb: true, f: m.foe, m, w: m.foe.weapon.id, shot: !!m.foe.weapon.shot, type: m.type, x: m.x, y: m.y - m.r, dir: sign(m.x - m.foe.x) || 1, dmg: 0, extra: 0 }); } else if (m.hp < had - 0.01 && v.cT > m.lit) { m.lit = v.cT; m.spark = 0.12; }   // our own blow has flashed already, in blow(): its flash comes back from the host a round trip later and is not shown again
  m.flash = Math.max(0, m.spark); if (m.kick) { m.kx = m.kick; m.kick = 0; } m.shown = m.hp;   // shown: the health in the picture before. m.hp itself has just been overwritten by load()
  // the claws: shown when the bitten one is shown bitten. For us that is now, for a rival when the picture gets there. The painted jaws and the ear both wait for the clock to jump to 1.2, so it starts there, however late the row came
  const eb = b[q.atkCd]; for (const x of bites) if (Math.abs(a[q.atkCd] - x.t - 72) < 3 && Math.abs(m.y - x.y) < 60 && Math.abs(m.hx - x.x) < 90 && m.bit !== a[q.atkCd]) { m.bit = m.cdE = a[q.atkCd]; m.bitAt = v.cT; }
  if (eb > m.cdE + 40 && eb - v.rT > 60 && !b[q.daze]) { m.bit = eb; m.bitAt = v.cT; } m.cdE = Math.max(m.cdE, eb);
  m.atkCd = m.bit && eb < m.bit + 3 ? Math.max(0, 1.2 - (v.cT - m.bitAt) / 60) : left(eb, v.rT);
}
function wound(m, d, t) {   // the part of hitMonster() that decides about the ring. A guest never crumbles anything by itself
  const was = weakFor(G.player, m); m.hp = Math.max(1, m.hp - d); if (!was && weakFor(G.player, m)) { m.graceT = t / 60 + GRACE; return true; } return false;
}
function blow(m, d, t, slack) {   // one of our blows touches: the spark always, and the number and ring if the scorpion is still there for the host too
  spark(m); m.lit = Math.max(m.lit, t + 8 + slack); m.kick = (sign(m.x - G.player.x) || G.player.dir) * 150;
  if (!d || !m.nid || !heard || !heard.e[KM].has(m.nid)) { if (WATCH && d === null) WATCH.tell({ k: 'hit', f: G.player, m, w: G.player.weapon.id, shot: !!G.player.weapon.shot, type: m.type, x: m.x, y: m.y - m.r, dir: sign(m.x - G.player.x) || 1, dmg: 0, extra: 0 }); return; }   // no number yet, but it is felt and heard now; what the host makes of it is then not said twice
  if (!blows.some(b => b.id === m.nid)) m.hp = m.hpL;   // what the picture may still hold back (a rival's blow waiting for his arm) counts here: the ring is judged on the host's last word
  const was = m.hp, ring = wound(m, d, t); if (WATCH && m.hp > was - 0.01) WATCH.tell({ k: 'hit', numb: true, f: G.player, m, w: G.player.weapon.id, shot: !!G.player.weapon.shot, type: m.type, x: m.x, y: m.y - m.r, dir: sign(m.x - G.player.x) || 1, dmg: 0, extra: 0 }); m.shown = m.hp; m.foe = G.player; blows.push({ id: m.nid, d, t, slack, x: m.x, ring }); if (blows.length > 40) blows.shift();
  SAY.hit(G.player.id, m.x, m.y, m.r, d, 8 | (G.player.weapon.id === 'fan' ? 1 : 0) | (ring ? 4 : 0));
}
function dice(f, m, s) {   // 0 to 4, what a blow adds to a weapon's damage. For a player on another phone both phones must throw the same: so it follows from the step, the seat and the scorpion. `s`: an arrow or boomerang counts from the step it was let go
  if (ROLE === 'host' ? f.isBot || f === G.player : ROLE !== 'guest') return (roll() * 5) | 0;
  const t = !s ? Math.round(G.clock * 60) : s.born !== undefined && ROLE === 'guest' ? s.born : G.tick - Math.round(s.t * 60) + 1;
  let h = Math.imul(t, 0x9E3779B1) ^ Math.imul(f.id + 1, 0x85EBCA6B) ^ Math.imul((m.nid || 0) + (s && s.back ? 70001 : 0), 0xC2B2AE35); h = Math.imul(h ^ h >>> 15, 0x2C1B3C6D); h ^= h >>> 13; return (h >>> 0) % 5;
}
function ours(v) {   // things we threw, in our own present
  const me = G.player;
  for (const k of [KS, KH, KY]) for (const [id, a] of v.L.e[k]) if (!objs[k].has(id) && a[at[k].owner] === ref(me) && (k !== KY || !a[at[k].bat])) { const o = mineNow.find(o => o.k === k && !o.nid); if (o) { o.nid = id; objs[k].set(id, o); } }
  for (const o of mineNow) {
    if (o.k !== KY) while (o.live < v.cT - 1 && !o.gone) {
      o.live++; o.t = (o.t || 0) + STEP;
      if (o.held) { if (!v.L.e[KM].has(o.held.nid)) o.gone = true; else o.x = o.held.x; continue; }   // caught: the net goes in the same picture
      if (o.kind === 'rang' && o.back) { const dx = me.x - o.x, dy = me.y - 24 - o.y, d = Math.hypot(dx, dy) || 1; o.x += dx / d * 600 * STEP; o.y += dy / d * 600 * STEP; if (d < 24) o.gone = true; }
      else { o.x += o.vx * STEP; if (o.kind === 'rang') { if (o.t > o.out || o.x < 8 || o.x > WW - 8) { o.back = true; o.hit.clear(); } } else if ((o.life -= STEP) <= 0 || o.x < 4 || o.x > WW - 4) o.gone = true; }
      for (const m of G.monsters) if (Math.abs(o.x - m.x) < m.r + 10 && o.y > m.y - m.r * 2 - 10 && o.y < m.y + 6) {
        if (k3(o)) { if (weakFor(me, m)) o.held = m; else { o.life = 0; o.gone = true; } break; }   // the net closes on weak prey, or drops off a strong one: the host confirms either
        if (!o.hit.has(m)) { o.hit.add(m); const d = me.weapon.dmg - 2 + dice(me, m, o), sure = G.monsters.every(q => q === m || Math.abs(o.x - q.x) > q.r + 26 || Math.abs(m.y - q.y) > 40); blow(m, sure ? o.back ? Math.min(d, m.hp - 1) : d : null, o.live, 20);   // two scorpions in the way of one arrow: which of them it finds is the host's to say, so no number yet
          sfx.hit(); if (o.kind === 'bow') o.gone = true; }
      }
    }
    else if (!o.nid) { while (o.live < v.cT - 1) { o.live++; o.t += STEP; if (!o.down) fall(o, 1); } }
  }
  mineNow = mineNow.filter(o => o.nid ? v.L.e[o.k].has(o.nid) : v.cT - o.born < 45);   // the host never heard of it: it was not thrown after all
}
const k3 = o => o.k === KS;
function spark(m) { m.spark = 0.12; sparks.push([performance.now(), m.x]); if (sparks.length > 12) sparks.shift(); puff(m.x, m.y - m.r, G.player.weapon.id === 'fan' ? '#bfefff' : '#fff4dc', 4, 110); }
// Somebody and we have traded places since the picture the others are drawn from: we stand there at once, so he must be here at once too, or for a tenth of a second both stood on one spot and the other was empty. Until the picture has caught up he is shown as last heard
function traded(f, v) {
  const q = at[KF], a = v.A.e[KF].get(f.id), l = v.L.e[KF].get(f.id), a0 = v.A.e[KF].get(G.player.id), l0 = v.L.e[KF].get(G.player.id); if (!l || !a0 || !l0 || l[q.cuts] === a[q.cuts] || l0[q.cuts] === a0[q.cuts]) return false;
  const near = (m, n) => Math.abs(m[0] - n[0]) < 8 * 90 && Math.abs(m[1] - n[1]) < 8 * 160; return near(l, a0) && near(l0, a);
}
function show(v) {   // the whole picture for this moment
  const L = v.L, dt = v.dt, me = G.player; heard = L; if (blows.length) blows = blows.filter(b => L.tick < b.t + b.slack); G.clock = v.cT / 60; G.time = left(L.g[0], v.hT); G.intro = left(L.g[1], v.cT); if (G.mode !== 'play') return;
  // the counts and the call of the Fox: update() keeps them on the host, and the ear reads them. They only ever count down here, because the host's clock as we guess it can waver by a hair
  { const c = Math.ceil(G.intro), s = Math.ceil(G.time); if (c > 0 && (c < G.introTick || c > G.introTick + 1)) G.introTick = c; if (s > 0 && s <= 10 && (!G.lastTick || s < G.lastTick)) G.lastTick = s; G.scarabDone = !!L.g[5]; }
  const found = blind && (!!v.B || !!last && v.A !== last.A); blind = !v.B && v.rT > v.A.tick; // the network was silent and is back: where the others were guessed or stood waiting is not where they are. That gap is walked off, the wider the slower, and not jumped
  for (const f of G.fighters) if (f !== me && v.A.e[KF].has(f.id)) {
    const x = f.x, y = f.y, n = f.cuts, s = f.slip || (f.slip = { x: 0, y: 0, T: 0.09 }), ahead = traded(f, v), back2 = !ahead && !!f.ahead; f.ahead = ahead; place(KF, f, f.id, ahead ? { A: L, B: null, P: null, rT: L.tick, u: 0 } : v);
    { const q = at[KF], a = v.A.e[KF].get(f.id), l = L.e[KF].get(f.id); if (l && l[q.caught] > a[q.caught]) { f.caught = l[q.caught]; if (l[q.bombed] === a[q.bombed]) f.jewels = l[q.jewels]; } }   // his creature leaves the screen the moment we hear of it, so his catch counts from then too: otherwise it sounded like one that crumbled, and a tenth of a second later like a catch out of thin air
    if (f.cuts !== n || dist(x - f.x, y - f.y) > 260) s.x = s.y = 0; else if (found || back2) { s.x = x - f.x; s.y = y - f.y; s.T = 0.08 + dist(s.x, s.y) / 1100; } else { const ease = Math.exp(-dt / s.T); s.x *= ease; s.y *= ease; } f.x += s.x; f.y += s.y;
    if (f.cuts !== n) { f.cutX = f.x - x; f.cutY = f.y - y; f.vxe = 0; } else if (dt > 0) f.vxe += (clamp((f.x - x) / dt, -900, 900) - f.vxe) * Math.min(1, dt * 10);
    if (f.onRope) { if (Math.abs(f.y - y) > 0.2) f.step += dt * 10; } else if (f.grounded) f.step += dt * 12 * Math.min(1.7, Math.abs(f.vx) / MOVE.speed); if (f.dashT > 0 && Math.random() < 0.7) puff(f.x, f.y - 20, f.color, 1, 30);
  }
  const flew = G.flying; last = v; ours(v); farewells(L);
  for (const k of [KM, KP, KB, KY, KS, KH]) {
    const K = KINDS[k], own = k === KS || k === KH, src = k === KB || k === KY ? L : v.A, list = [];
    for (const id of objs[k].keys()) if (!src.e[k].has(id) && !(own && L.e[k].has(id)) && !mineNow.some(o => o.nid === id)) objs[k].delete(id);
    for (const [id, a] of src.e[k]) {
      let o = objs[k].get(id); if (o && mineNow.includes(o) && k !== KY) continue; if (k === KP && !L.e[k].has(id) && Math.abs(a[0] / 8 - me.x) < 60) continue;   // picked up by us: gone at once
      if (k === KM && !L.e[k].has(id)) continue;   // caught or crumbled already, although the picture is not there yet: off the screen now. Left standing it only drew blows and snares that could not land
      if (!o) { objs[k].set(id, o = make(k, a, id)); }
      if (k === KB) load(k, o, a, v.hT);
      else if (k === KY) { load(k, o, a, v.cT); const p = flight(a, L.tick, v.cT), u = clamp((performance.now() - o.seen) / 180, 0, 1), e = 1 - (1 - u) * (1 - u); if (o.k) { o.x = p.x; o.y = p.y; } else o.x = o.sx + (p.x - o.sx) * e, o.y = o.sy + (p.y - o.sy) * e; if (!o.k && e < 1) { o.sx += (p.x - o.sx) * 0.1; o.sy += (p.y - o.sy) * 0.1; } }
      else { place(k, o, id, v); if (k === KM) preyNow(o, id, v); if (o.out && !L.e[k].has(id)) continue; }
      if (own && o.k && a[at[k].owner] === ref(me)) continue; list.push(o);
    }
    if (own || k === KY) for (const o of mineNow) if (o.k === k && !o.gone && !list.includes(o)) list.push(o);
    G[K.list] = list;
  }
  bites.length = 0; if (booms.length) blasts(flew); if (back) { back = false; if (me.rangOut && WATCH) WATCH.tell({ k: 'rang', f: me, x: me.x, y: me.y }); }   // back in the hand and thrown again within one picture
  // what the host's update() does for looks alone
  G.shake = Math.max(0, G.shake - dt * 30); if (G.banner && (G.banner.t -= dt) <= 0) G.banner = null;
  for (const m of G.monsters) { m.anim += dt; if (m.spark > 0) { m.spark -= dt; m.flash = Math.max(m.flash, m.spark); } }
  for (const p of G.pickups) p.bob += dt * 5; for (const b of G.bombs) b.bob += dt * 4;
  for (const b of G.flying) { b.spin += dt * 10 * sign(b.vx); if (Math.random() < dt * 30) fxPart('disc', b.x - sign(b.vx) * 8, b.y - 6, rand(-20, 20), rand(-50, -20), rand(0.25, 0.4), rand(3, 5), '#8f596c', { still: true }); }
  for (const s of G.snares) s.spin += dt * 14; for (const s of G.shots) s.spin += dt * 22; for (const b of G.bolts) b.life -= dt; G.bolts = G.bolts.filter(b => b.life > 0);
  fxStepParts(dt); fxWatch(); gearWatch();
  drawn = { x: prev.x + (me.x - prev.x) * v.a + v.err.x, y: prev.y + (me.y - prev.y) * v.a + v.err.y };
  const x = me.x, y = me.y, c = Math.floor(v.cT); me.x = drawn.x; me.y = drawn.y; moveCamera(dt);
  steps(clamp(c - cast, 0, 4)); if (fresh) { fresh = false; stock(); }   // the painted ones step sixty times a second here too: hair, cloth and tails live on that beat
  cast = c; me.x = x; me.y = y;
}
// Two or more steps for one picture (a slow phone): each step finds everybody a part of the way further on. All of them on the last place gave a figure twice the speed in one step and none in the next
const way = o => { if (Math.abs(o.x - o.cx) > 60 || Math.abs(o.y - o.cy) > 60 || o.cx === undefined) return false; o.tx = o.x; o.ty = o.y; return true; };
function steps(n) {
  if (n < 1) return; const all = n > 1 ? [...G.fighters, ...G.monsters].filter(way) : null;
  for (let i = 1; i <= n; i++) { if (all) for (const o of all) { o.x = o.cx + (o.tx - o.cx) * i / n; o.y = o.cy + (o.ty - o.cy) * i / n; } castStep(); }
  if (all) for (const o of all) { o.x = o.tx; o.y = o.ty; }
  for (const f of G.fighters) { f.cx = f.x; f.cy = f.y; } for (const m of G.monsters) { m.cx = m.x; m.cy = m.y; }
}
// Whoever has left the host's list since the last picture was caught or beaten to dust: which of the two, and by whom, is in the events that came with it. The painted ones then get their last second (beasts.js asks `dead` and `hp`), the ear the right sound,
// and sparks, gems and words start where the creature stands on this screen, not where the host has it
function farewells(L) {
  for (const [id, o] of objs[KM]) {
    if (o.dead || L.e[KM].has(id)) continue; let f = null, d = 170; for (const x of fates) { if (x.done || Math.abs(x.a[2] - o.y) > 40) continue; const e = Math.abs(x.a[1] - o.hx); if (e < d) { d = e; f = x; } }
    o.dead = true; if (f) { f.done = true; o.foe = G.fighters[f.a[0]] || o.foe; f.a[1] = Math.round(o.x); } o.hp = f && f.k === 'caught' ? Math.max(1, Math.min(o.hp, o.hpL)) : 0;   // hpL: the blow that made it weak may not have been shown yet
  }
  if (fates.length) { const list = fates; fates = []; for (const x of list) SAY[x.k](...x.a); }   // the list is emptied first: whatever goes wrong with one is not tried again on every picture
}
// Every blast the host tells of belongs to a bomb that has just left the air here. One thrown point-blank was never seen in it: that blast is told to the ear apart. A slam with a bomb in hand the ear reads off the boots
function blasts(flew) {
  const list = booms; booms = []; for (const z of list) {
    let b = null, d = 220; for (const o of flew) { if (o.burst || G.flying.includes(o) && (o.nid || !o.k)) continue; const e = dist(o.x - z.x, o.y - z.y); if (e < d) { d = e; b = o; } }
    if (b) { b.burst = true; b.x = z.x; b.y = z.y; if (!b.nid) { mineNow = mineNow.filter(o => o !== b); G.flying = G.flying.filter(o => o !== b); } }
    else if (z.R < BOMB.R * 1.2 && WATCH) WATCH.tell({ k: 'blast', x: z.x, y: z.y, by: null, f: null, big: false, hitme: false });
  }
}
function when(e) {   // now: it is about us, or about a bomb (bombs are shown in the present). then: when the picture gets there. skip: we already played it ourselves
  const k = EVENTS[e.k], w = WHOSE[k], s = w === -1 ? -2 : e.a[w || 0], us = s === G.player.id;
  if (us && ['swing', 'net', 'lob', 'gate', 'slam', 'dig'].includes(k)) return 'skip'; if (us && k === 'shoe') return SHOES[e.a[1]] && SHOES[e.a[1]].id === 'swap' ? 'now' : 'skip';
  if (us || k === 'caught' || (k === 'hit' && e.a[5] & 2) || (k === 'spill' && e.a[1] === G.player.id) || ['boom', 'spill', 'bat', 'lob', 'tick', 'go', 'gilded', 'bombIn', 'thud'].includes(k)) return 'now'; if (k === 'bolt' && G.player.weapon.id === 'rod') return 'now';
  return 'then';
}
function play(e) {
  const k = EVENTS[e.k], a = e.a, w = WHOSE[k]; if (G.mode !== 'play' || ((w === undefined || w >= 0) && !G.fighters[a[w || 0]])) return;
  if (k === 'gate' && !GATES[a[0]] || k === 'shoe' && !SHOES[a[1]] || k === 'caught' && (a[4] > 20 || a[6] < 0 || a[6] > a[4])) return;
  if (k === 'hit' && a[0] === G.player.id) {   // what this phone has shown already is not shown twice
    if (sparks.some(s => performance.now() - s[0] < 700 && Math.abs(s[1] - a[1]) < 90)) a[5] |= 8;
    const i = blows.findIndex(b => Math.abs(b.t - e.tick) <= b.slack && b.d === a[4] && Math.abs(b.x - a[1]) < 120); if (i >= 0) { a[5] |= 16; if (blows[i].ring) a[5] &= ~4; blows.splice(i, 1); }
  }
  if (k === 'caught' || k === 'hit' && a[5] & 2) { if (ROLE === 'guest') { fates.push({ k, a, done: false }); return; } }   // shown in farewells(), in the picture that is about to be made
  if (k === 'strong' && a[0] === G.player.id) { let met = false; for (const o of mineNow) if (o.k === KS && !o.gone) { o.life = 0; o.gone = met = true; break; }   // the host's net met somebody ours had not reached yet, or whom we took for weaker than he is: ours drops off too
    if (!met && WATCH && !mineNow.some(o => o.k === KS && o.life === 0)) WATCH.tell({ k: 'strong', f: G.player, x: a[1], y: a[2] }); }   // ours was gone already: the sound comes with the words
  if (k === 'net' && last && WATCH) { const f = G.fighters[a[0]], q = at[KS]; if (![last.A, last.B, last.L].some(s => s && [...s.e[KS].values()].some(n => n[q.owner] === ref(f) && Math.abs(n[q.life] - e.tick - 33) < 4))) WATCH.tell({ k: 'snare', f, x: f.x + f.dir * 12, y: f.y - 20 }); }   // a rival's net that closed before the next message: it will never be seen in the air, but it was thrown
  if (k === 'bite' && a[0] === G.player.id) bites.push({ t: e.tick, x: a[1], y: a[2] });
  if (k === 'boom') { if (slam && a[2] > BOMB.R * 1.2 && e.tick - slam.t < 60 && Math.abs(slam.x - a[0]) < 240) { slam = null; return; } booms.push({ x: a[0], y: a[1], R: a[2] }); }
  SAY[k](...a);
}
function adopt(s, seat, who) {   // the host is gone: this phone's picture becomes the arena. Anything only the old host knew starts from its default
  const T = s.tick; ROLE = 'host'; REPLAY = false; HEARD.length = 0; seats.length = 0; drawn = null; mineNow = []; blows = []; heard = null; G.clock = T / 60; G.tick = T; G.mode = 'play'; LOOP.last = performance.now(); LOOP.ahead = 0;
  who.forEach((q, i) => { const f = G.fighters[i], a = s.e[KF].get(i); setSeat(f, q.bot ? 'bot' : 'human'); f.name = i === seat ? 'You' : q.name; if (a) load(KF, f, a, T); f.rangOut = false; f.kx = 0; f.dropT = f.ropeLock = 0; f.dropPlat = null; f.coy = f.batT = f.sideT = f.slamCd = 0; f.shoeHit = false; });
  G.player = G.fighters[seat]; objs[KS].clear(); objs[KH].clear();
  for (const k of [KM, KP, KB, KY, KS, KH]) { const list = []; if (k !== KS && k !== KH) for (const [id, a] of s.e[k]) { const o = objs[k].get(id) || make(k, a, id); load(k, o, a, T); if (k === KM) o.dead = false; o.nid = id; nextId = Math.max(nextId, id); delete o.k; if (k === KP) o.delay = 0; list.push(o); } G[KINDS[k].list] = list; }
  for (const m of G.monsters) { m.graceT = G.clock + GRACE; m.maxHp = m.def.hp; }
  const g = s.g; G.time = left(g[0], T); G.bombT = left(g[2], T); G.spawnT = left(g[3], T); G.bombSeen = !!g[4]; G.scarabDone = !!g[5]; G.tierRest = [0, g[6] / 60, g[7] / 60, g[8] / 60, g[9] / 60]; G.lastTick = Math.ceil(G.time);
  G.intro = 3; G.introTick = 4; G.recount = true; noTaps(); held.strike = false; fates = []; bites = []; booms = []; stock();
}
function finish(rows) { if (G.mode !== 'play') return; for (const [i, j, c, b] of rows) { const f = G.fighters[i]; f.jewels = j; f.caught = c; f.bombed = b; } storyTake(rows); endRound(); }
function seat(i, kind, name) { const f = G.fighters[i]; if (!f || G.mode !== 'play') return; const bot = kind === 'bot'; if (ROLE === 'host') { if (bot !== f.isBot) setSeat(f, kind); } else if (f !== G.player) f.isBot = bot; f.name = f === G.player ? 'You' : name; }

const pressed = { jump: 0, strike: 0, net: 0, shoe: 0, bomb: 0 };
function readCmd(after) { LOOP.ahead = -(after + 1) * STEP; const p = readPad(); LOOP.ahead = 0; for (const k in pressed) if (p[k]) pressed[k] = pressed[k] + 1 & 15; return { mx: p.mx, up: p.up, down: p.down, hold: p.hold, swing: p.swing, nj: pressed.jump, ns: pressed.strike, nn: pressed.net, nh: pressed.shoe, nb: pressed.bomb }; }   // this phone's thumbs for one step, with presses as counters. `after`: steps still to come in this frame, so that each one hears only what a finger had done by its own time

/* ---------- what net.js needs to know of the game, and nothing more ---------- */
const game = {
  schema, rules, row: 8, shoes: SHOES.length, weapons: WEAPONS.length, offers: (s, w) => OFFER.s.includes(s) && OFFER.w.includes(w), maps: MAPS.length, scene, order, nomad: i => ROSTER[i].name, begin, tick, capture, self, results, deal, adopt, finish, seat, restore, predict, show, when, play,
  heard: () => HEARD.splice(0).map(([k, ...a]) => [EV[k], a.slice(0, SAY[k].length).map(v => Math.round(+v || 0))]),
  setPad: (i, pad, view) => { seats[i] = { pad, view }; }, readCmd, facing: () => G.player.dir,
  at: () => ({ x: G.player.x, y: G.player.y, cuts: G.player.cuts, stun: G.player.stun, hurt: G.player.stun > 0 || G.player.inv > 0 || !!G.player.fling }), mark: () => { prev = { x: G.player.x, y: G.player.y }; }, cut: () => { prev = { x: G.player.x, y: G.player.y }; moveCamera(1); },
};

/* ---------- what the game asks of the online layer (NETPLAY) ---------- */
let room = null, ui = null, bad = 0;
const held4 = { x: 0, y: 0 }, line = [], turn = f => (f.id + G.tick) % 4;
function nearest(x) {   // the nomads, closest to x first; an exact tie goes to a different seat each step
  line.length = 0; for (const f of G.fighters) { const d = Math.abs(f.x - x); let i = line.length; while (i > 0) { const q = line[i - 1], e = Math.abs(q.x - x); if (e < d || (e === d && turn(q) < turn(f))) break; line[i] = q; i--; } line[i] = f; }
  return line;
}
// The frame loop is the game's own: whatever another phone sent, it must turn again. Two seconds of little but errors, and we say so and leave
function oops(e) { if (!bad) console.error(e); if ((bad += 2) > 240) { bad = 0; room.broken(); } }
const play4 = {
  wind(f, o) { const a = ROLE === 'guest' && last && last.L.e[KF].get(f.id), q = at[KF]; if (!a) return f; o.aimT = a[q.aimT] > last.L.tick ? Math.max(0.01, left(a[q.aimT], last.cT)) : 0; o.x = a[0] / 8; o.y = a[1] / 8; o.dir = a[q.dir] < 0 ? -1 : 1; return o; },
  input: (f, dt) => { if (f === G.player) return playerInput(f, readPad(), dt); const s = seats[f.id]; return s ? asSeen(s.view, () => playerInput(f, s.pad, dt)) : NONE; },   // host: this seat's packet for this step
  fairBite: (f, m) => f.isBot || f === G.player || ROLE !== 'host' || Math.abs(f.x - past(m, (seats[f.id] || { view: 0 }).view)) < m.r + 17,
  met: (s, m) => { const f = s.owner; return ROLE === 'host' && f !== G.player && !f.isBot && !!seats[f.id] && Math.abs(s.x - past(m, seats[f.id].view)) < m.r + 10; },   // did this throw touch the scorpion on its thrower's own screen?
  face: f => ROLE === 'host' ? f !== G.player && seats[f.id] ? seats[f.id].pad.face : 0 : facing,   // which way this blow was turned on the player's own screen, or 0 to look for the nearest scorpion here
  burst(x, y, R) { SAY.boom(x, y, R); slam = { t: Math.round(G.clock * 60), x }; },   // our own boots with a bomb in hand: the blast is seen with the landing, as it is heard. What it did to the others is the host's to say
  felt(on) { if (G.mode !== 'play' || room.host || !drawn || DEMO.busy) return; const f = G.player; if (on) { held4.x = f.x; held4.y = f.y; f.x = drawn.x; f.y = drawn.y; } else { f.x = held4.x; f.y = held4.y; } },   // a guest is held still, pushed and heard where it is seen
  nearest, dice, blow: (m, d) => blow(m, d, Math.round(G.clock * 60), 0), over: () => { if (ROLE === 'host') room.over(); },
  step() { if (room.host && room.round) room.round.step(); },
  frame(t) {   // in place of the steps, on a guest: work out this moment and stand everybody in it
    ui.hud(); if (G.mode !== 'play' || room.host) return false; LOOP.last = t; LOOP.ahead = 0; try { if (room.round) room.round.frame(t); } catch (e) { oops(e); } return true;
  },
  draw(picture) {   // on a guest: our own nomad stands exactly where it is seen while the picture is made, and is put back: drawing is never read by the rules
    if (G.mode !== 'play' || room.host || !drawn || !room.round || DEMO.busy) return false; const f = G.player, x = f.x, y = f.y; f.x = drawn.x; f.y = drawn.y;
    try { picture(); bad = Math.max(0, bad - 1); } catch (e) { for (let i = 0; i < 40; i++) ctx.restore(); oops(e); } finally { f.x = x; f.y = y; } return true;
  },
 arena: (k, from) => ui.arena(k, from), again: () => ui.again(), geared: () => ui.geared(), leave: () => ui.leave(), panel: on => ui.panel(on), hidden: h => { room.hidden(h); },
};
window.SandglassArena = { game, schema, SELF, kinds: KINDS.map(K => ({ list: K.list, f: K.f })), open(r, u) { room = r; ui = u; NETPLAY = play4; }, close() { NETPLAY = null; ROLE = 'solo'; REPLAY = false; HEARD.length = 0; }, capture, get role() { return ROLE; } };
})();
