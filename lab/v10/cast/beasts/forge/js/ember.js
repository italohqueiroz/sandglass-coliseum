// The Forge Scorpion in play (MONSTERS.imp; Forgetail in this code). Painted parts on a rig of springs. It reads the monster and never writes to it: health, radius, speed and behaviour stay the game's.
// Every step (always 1/60 s) works out where each part is; drawing only blends the last two steps, so it costs the same at 60 or 120 frames a second and nothing else.
import { Chain } from '../../../chain.js'; import { SNARE, snareAt, blow } from './snare.js';
export const K = 0.74, TEX = 'ember', NAME = 'Forge Scorpion', TOP = 50;     // figure units to world units, the same as the painted nomads. TOP: how tall it stands, in world units, for whatever is written above it
const DT = 1 / 60, TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), sign = v => v < 0 ? -1 : 1;
const OX = -2.2, OY = -2.4;                              // the painting's own origin against the monster's foot point: the shell sits in the middle of the hit circle

/* ---------- the tail in each mood: angles from straight down, minus is behind it and over its back; the last one is the forge itself ---------- */
const TAIL = {
  wind: [-1.9, -2.2, -2.56, -2.98, -3.66, -4.62],       // reared up tall behind it, like a hammer about to fall
  hit:  [-2.95, -3.62, -4.2, -4.62, -4.95, -5.25],       // thrown over the head, the sting ahead of the claws
  limp: [-3.05, -2.86, -2.12, -1.1, -0.35, -0.05],       // a flower without water
  hurt: [-2.0, -2.3, -2.9, -3.7, -4.5, -4.2],
  curl: [-2.7, -3.7, -4.8, -5.9, -6.9, -7.6],
};
const HOME = [-4.5, -1.5, 0, 1], GAIT = { step: 0.14, lift: 6.5 };     // seconds a foot is in the air, how high it is picked up (figure units)

class Sp {                                               // one spring: value, speed, target
  constructor(f, d, x = 0) { this.f = f * TAU; this.d = d; this.x = this.t = x; this.v = 0; }
  step() { for (let i = 0; i < 2; i++) { this.v += ((this.t - this.x) * this.f * this.f - 2 * this.d * this.f * this.v) * DT / 2; this.x += this.v * DT / 2; } return this.x; }
  set(x) { this.x = this.t = x; this.v = 0; }
}
let SEED = 1; const rnd = () => { SEED = (SEED * 16807) % 2147483647; return SEED / 2147483647; };     // its own dice: the game's roll() is never touched

export async function loadEmber(base = new URL('../art/', import.meta.url)) {
  const [M, img] = await Promise.all([fetch(new URL('ember.json', base)).then(r => r.json()), new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = new URL('ember.webp', base); })]);
  return new Art(M, img);
}
/* what every Forgetail shares: the picture and the measurements */
export class Art {
  constructor(M, img) {
    this.M = M; this.img = img; const G = M.rig, o = p => [p[0] + OX, p[1] + OY], T = G.tail.map(o), sub = (a, b) => [b[0] - a[0], b[1] - a[1]], ang = d => { let a = Math.atan2(d[0], d[1]); while (a > -1.2) a -= TAU; while (a < -1.2 - TAU) a += TAU; return a; };
    this.tail = T; this.forge = o(G.forge); this.sting = o(G.sting); const seg = []; for (let i = 0; i < 5; i++) seg.push(sub(T[i], T[i + 1])); seg.push(sub(T[5], this.forge)); this.rest = seg.map(ang); this.len = seg.map(d => Math.hypot(...d)); for (let i = 1; i < 6; i++) while (this.rest[i] > this.rest[i - 1] + 1) this.rest[i] -= TAU;
    this.head = o(G.head); this.eye = o(G.eye); this.plates = G.plates.map(o); this.legs = { n: G.legs.n.map(l => l.map(o)), f: G.legs.f.map(l => l.map(o)) }; this.arm = {}; for (const s of ['n', 'f']) { this.arm[s] = {}; for (const k in G.arm[s]) this.arm[s][k] = o(G.arm[s][k]); }
    this.bone = { n: 1, f: 2 };                          // which leg the two leg paintings were taken from
  }
  upload(R) { R.texture(TEX, this.img); }
}

/* the parts in the order they are painted */
const FL = [3, 2, 1, 0], ORDER = []; const part = (n, o = {}) => ORDER.push({ n, ...o }) - 1, ID = {};
for (const i of FL) { ID['ff' + i] = part('femur_f'); ID['tf' + i] = part('tibia_f'); }
for (const k of ['upper', 'fore', 'thumb', 'palm']) ID[k + 'f'] = part(k + '_f');
for (const i of [0, 1]) ID['tail' + i] = part('tail' + i); ID.trunk = part('trunk'); for (const i of [2, 1, 0]) ID['plate' + i] = part('plate' + i); ID.front = part('front');
for (const i of FL) { ID['fn' + i] = part('femur_n'); ID['tn' + i] = part('tibia_n'); }
ID.head = part('head', { head: 1 }); ID.frost = part('frost', { one: 1 });
for (const i of [2, 3, 4]) ID['tail' + i] = part('tail' + i); ID.flame = part('flame', { fire: 1 }); ID.forge = part('forge');
for (const k of ['upper', 'fore', 'thumb', 'palm']) ID[k + 'n'] = part(k + '_n');
const NP = ORDER.length, F = 7;                          // per part: on, x, y, turn, width, height, mirrored
const Q = new Float32Array(16), QI = new Uint16Array([0, 1, 3, 0, 3, 2]), OPT = {};

export class Ember {
  constructor(art, m) {
    this.art = art; this.M = art.M; this.cur = new Float64Array(NP * F); this.old = new Float64Array(NP * F); this.t = rnd() * 20; this.x = m.x; this.y = m.y; this.vx = 0; this.face = this.pFace = m.dir; this.dir = m.dir; this.heat = this.pHeat = m.hp <= m.maxHp * 0.4 ? 0 : 1; this.hp = m.hp; this.cd = m.atkCd; this.kx = m.kx; this.idleT = 0;
    this.s = { px: new Sp(4.2, 0.42), py: new Sp(5.2, 0.38), rot: new Sp(4.6, 0.36), sq: new Sp(6.5, 0.3), hx: new Sp(6, 0.45), hy: new Sp(5.6, 0.36), hr: new Sp(5, 0.36), p0: new Sp(8.2, 0.24), p1: new Sp(7, 0.22), p2: new Sp(6, 0.2), an: new Sp(4.8, 0.36), af: new Sp(4.4, 0.34), en: new Sp(5.4, 0.36), ef: new Sp(5, 0.36), on: new Sp(11, 0.5, 0.0), of: new Sp(10, 0.5, 0.0), fl: new Sp(3.2, 0.3), fh: new Sp(6, 0.35, 1), wn: new Sp(4, 0.3), wf: new Sp(3.6, 0.3) };
    this.w = { wind: 0, hit: 0, limp: this.heat ? 0 : 1, hurt: 0, curl: 1 }; this.limp = this.heat ? 0 : 1; this.wind = 0; this.biteT = 9; this.hurtT = 9; this.born = m.grow < 1 ? 0 : 9; this.blink = 1 + rnd() * 3; this.click = 1 + rnd() * 2; this.smokeT = 0; this.sputter = 1.2; this.mood = 'open'; this.fx = []; this.gone = null; this.flash = 0; this.chill = 0; this.grow = m.grow;
    if (m.grow >= 1) this.w.curl = 0;
    this.chain = new Chain({ n: 6, len: 60, freq: [4.4, 3.1], damp: 0.26, drag: 0.32, trail: 0.42, inertia: 0.021, couple: 0.42, rest: art.rest, limit: [-9, 0.8] }); for (let i = 0; i < 6; i++) this.chain.L[i] = art.len[i] * K;
    this.legs = []; for (const s of ['n', 'f']) for (let i = 0; i < 4; i++) this.legs.push({ s, i, k: s + i, grp: (i + (s === 'f' ? 1 : 0)) % 2, wx: 0, t: -1, from: 0, to: 0, lift: 0 }); for (const l of this.legs) l.wx = this.x + this.home(l, this.face) * K;
    this.rests(this.chain.restNow, 0); this.chain.place(this.rootX(), art.tail[0][1] * K); this.sync(m); this.pose(); this.old.set(this.cur);
  }
  sync(m) { this.x = m.x; this.y = m.y; this.dir = m.dir; }
  rootX() { return (this.x * sign(this.face)) + this.art.tail[0][0] * K; }        // the tail is simulated facing right, whatever way it faces, so a turn never drags it through the ground
  home(l, face) { const p = this.art.legs[l.s][l.i][2], q = this.q(face), g = sign(face); return g * ((p[0] + HOME[l.i]) * q + (l.s === 'n' ? -1 : 1) * (20 - l.i * 1.6) * (1 - q)); }
  q(face) { return Math.sin(Math.min(1, Math.abs(face)) * Math.PI / 2); }
  rests(o, wave) { const A = this.art.rest, w = this.w; for (let i = 0; i < 6; i++) { let a = A[i] + wave * Math.sin(this.t * 2.1 - i * 0.62) * 0.05 * (1 + i * 0.35); a = mix(a, TAIL.wind[i], w.wind); a = mix(a, TAIL.hurt[i], w.hurt * 0.7); a = mix(a, TAIL.limp[i] + Math.sin(this.t * 1.5 - i * 0.5) * 0.04, w.limp); a = mix(a, TAIL.curl[i], w.curl); o[i] = mix(a, TAIL.hit[i], w.hit); } }

  /* one step. c: { soft: it has gone limp, eta: seconds until something it can bite is in reach (Infinity: nothing), alert: it is hunting, calm: reduced motion } */
  step(m, c) {
    this.t += DT; const s = this.s, w = this.w, wasFace = this.face; this.pHeat = this.heat; this.pFace = this.face; this.old.set(this.cur);
    const dx = m.x - this.x, jump = Math.abs(dx) > 40; if (jump) for (const l of this.legs) { l.wx += dx; l.from += dx; l.to += dx; } const v = jump ? 0 : dx / DT, acc = clamp(v - this.vx, -260, 260); this.vx = v; this.x = m.x; this.y = m.y; this.dir = m.dir; this.grow = m.grow; this.calm = c.calm; this.chill = m.chill > 0 ? 1 : 0;
    const dazed = m.daze > 0, limp = c.soft || dazed, d = m.dir, f = sign(this.face); this.limpNow = limp; this.soft = c.soft;
    /* what just happened to it */
    if (m.atkCd > this.cd + 0.3 && Math.abs(m.atkCd - 1.2) < 0.06 && !dazed && m.hp >= this.hp) { this.biteT = 0; s.px.v += 190; s.rot.v += 5; for (let i = 0; i < 6; i++) this.chain.v[i] -= 5 + i * 1.6; this.burst('spark', this.x + d * 30, this.y - 20, 6, 120); }
    if (m.hp < this.hp) { this.hurtT = 0; const k = sign(m.kx || -d) * f; s.px.v += k * 90; s.rot.v -= k * 3.4; s.sq.v -= 5.5; s.hr.v -= k * 5; s.hy.v -= 40; s.p0.v -= 50; s.p1.v -= 70; s.p2.v -= 90; for (let i = 0; i < 6; i++) this.chain.v[i] += k * (3 + i * 1.5); if (this.heat > 0.2) this.burst('spark', this.x - k * f * 8, this.y - 18, 7, 170); }
    this.hp = m.hp; this.cd = m.atkCd; this.biteT += DT; this.hurtT += DT; this.flash = m.flash; if (this.born < 9) { this.born += DT; if (this.born < 0.2) this.sand(2); }
    /* moods */
    const eta = !limp && this.biteT > 0.34 ? c.eta : Infinity, windTo = eta < 9 ? sst(0.46, 0.1, eta) : 0; this.wind += clamp(windTo - this.wind, -0.12, 0.16);
    const hit = this.biteT < 0.15 ? 1 : 0, ease = (k, to, up, dn) => { w[k] += (to - w[k]) * (to > w[k] ? up : dn); if (Math.abs(w[k] - to) < 0.002) w[k] = to; };
    ease('wind', hit ? 0 : this.wind, 0.3, 0.3); ease('hit', hit, 0.72, 0.15); ease('limp', limp ? 1 : 0, 0.085, 0.12); ease('hurt', this.hurtT < 0.16 ? 1 : 0, 0.5, 0.14); ease('curl', m.grow < 0.55 ? 1 : 0, 0.4, 0.2);
    { const to = c.soft ? 0 : 1; let k = to > this.heat ? 0.05 : 0.075; if (c.soft && !c.calm) { this.sputter -= DT; if (this.sputter < 0) this.sputter = 1.1 + rnd() * 0.9; } this.heat += (to - this.heat) * k; if (Math.abs(this.heat - to) < 0.02) this.heat = to; }
    /* turning: the front view passes in the middle, the tail whips after it */
    if (d !== f || Math.abs(this.face) < 1) { this.face = clamp(this.face + d * 0.26, -1, 1); if (Math.abs(this.face) < 0.06) this.face = 0.06 * d; }
    const g = sign(this.face); if (g !== sign(wasFace)) { const ch = this.chain, old = this.x * sign(wasFace), now = this.x * g; ch.shift(now - old, 0); ch.rv.x *= -1; for (let i = 0; i < 6; i++) ch.v[i] += (2.6 + i * 1.3) * (limp ? 0.3 : 1); s.rot.v *= -1; s.px.x *= -1; s.px.v *= -1; for (let i = 0; i < 4; i++) { const a = this.legs[i], b = this.legs[i + 4]; for (const k of ['wx', 'from', 'to', 't', 'T', 'lift']) { const q = a[k]; a[k] = b[k]; b[k] = q; } } }
    /* body: weight that lags, dips and settles */
    const run = clamp(Math.abs(v) / 104), lv = v * g, la = acc * g, br = Math.sin(this.t * (limp ? 1.6 : 2.4)), L = w.limp, W = w.wind, H = w.hit; let steps = 0; for (const l of this.legs) if (l.t >= 0) steps++;
    s.px.t = -4.5 * W + 7 * H; s.px.v -= la * 0.16; s.py.t = 0.5 * br * (1 - run) + 2.4 * L + 2.4 * W - 0.6 * H + 1.2 * run * (steps > 3 ? 1 : steps ? -0.2 : 0.6); s.py.v += Math.abs(la) * 0.05; s.rot.t = 0.035 * run - 0.07 * W + 0.09 * H - 0.015 * L; s.rot.v += la * 0.012; s.sq.t = 0;
    s.hx.t = -1.6 * W + 3.4 * H + 0.8 * run; s.hy.t = 1.0 * L + 1.2 * W + 0.35 * Math.sin(this.t * 2.4 - 0.7) * (1 - run); s.hr.t = 0.16 * L - 0.1 * W + 0.12 * H; s.hx.v -= la * 0.09; s.hr.v += s.py.v * 0.004;
    s.p0.t = s.p1.t = s.p2.t = 0; s.p0.v -= s.py.v * 0.05 + la * 0.03; s.p1.v -= s.py.v * 0.08 + la * 0.05; s.p2.v -= s.py.v * 0.11 + la * 0.07;
    /* claws: carried low, lifted when it hunts, thrown open before the bite and shut on it */
    this.click -= DT; if (this.click < -0.18) this.click = (c.alert ? 0.5 : 1.6) + rnd() * 1.6; const tick = this.click < 0 && !limp ? Math.sin(clamp(-this.click / 0.18) * Math.PI) : 0, al = c.alert && !limp ? 1 : 0, sw = Math.sin(this.t * 2.4 - 1.1);
    s.an.t = -0.1 * al - 0.02 * W + 0.1 * H + 0.17 * L + 0.02 * sw; s.af.t = 0.1 * (1 - al) - 0.3 * W + 0.5 * H + 0.46 * L + 0.03 * Math.sin(this.t * 2.4 - 1.6); s.en.t = -0.1 * al + 0.1 * W - 0.16 * H - 0.24 * L; s.ef.t = -0.1 * al - 0.2 * W - 0.1 * H + 0.2 * L; s.wn.t = -0.2 * W - 0.05 * H + 0.05 * L; s.wf.t = 0.1 * W + 0.1 * H + 0.4 * L;
    s.on.t = 0.62 * W - 0.42 * H - 0.24 * L - 0.3 * tick + 0.06 * al; s.of.t = 0.55 * W - 0.5 * H - 0.36 * L - 0.36 * Math.max(0, tick - 0.2) + 0.08 * al; for (const k of ['an', 'af', 'en', 'ef']) s[k].v -= (la * 0.012 + s.py.v * 0.006) * (k[1] === 'f' ? 1.2 : 1);
    if (dazed) { s.hr.t += Math.sin(this.t * 9) * 0.09; s.px.t += Math.sin(this.t * 7) * 1.2; } if (c.soft && !c.calm) s.px.t += Math.sin(this.t * 19) * 0.35;
    s.fl.t = clamp(-lv * 0.0042, -0.6, 0.6); s.fl.v -= la * 0.03; s.fh.t = 0.86 + 0.16 * W + 0.35 * H + 0.1 * run; for (const k in s) s[k].step(); s.sq.x = clamp(s.sq.x, -0.22, 0.2);
    /* tail */
    const ch = this.chain, fz = limp ? 0.62 : 1, z = Math.max(W, H); this.rests(ch.restNow, 1 - z); ch.freq[0] = (4.4 + 5 * z + 7 * H) * fz; ch.freq[1] = (3.1 + 4 * z + 9 * H) * fz; ch.damp = 0.26 + 0.2 * z + 0.12 * L; ch.trail = 0.42 * (1 - L); ch.step(this.rootX() + s.px.x * K, (this.art.tail[0][1] + s.py.x) * K, null);
    if (w.limp > 0.3) for (let i = 0; i < 6; i++) { const lo = (this.forgeAt ? this.forgeAt[1] : -30) + this.M.rig.bulbR; if (lo > 0) { ch.a[i] -= lo * 0.0022 * (6 - i); ch.v[i] *= 0.9; } }     // the forge may not sink into the floor
    this.walk(v, m); this.pose(); this.faces(limp); this.weather(c);
  }
  // feet stay where they are put. One lets go when its place has moved away from it, swings ahead of where the body will be, and the two sets of four take turns
  walk(v, m) {
    const busy = [0, 0]; for (const l of this.legs) if (l.t >= 0) busy[l.grp]++; const sp = Math.abs(v), T = GAIT.step * (this.limpNow ? 1.5 : 1), turning = Math.abs(this.face) < 0.999;
    let far = [0, 0], n = [0, 0]; for (const l of this.legs) { l.hx = this.x + this.home(l, this.face) * K; const e = Math.abs(l.wx - l.hx); if (l.t < 0) { far[l.grp] = Math.max(far[l.grp], e); n[l.grp]++; } }
    const lim = 2.4, go = busy[0] || busy[1] ? -1 : far[0] >= far[1] ? 0 : 1;
    for (const l of this.legs) {
      if (l.t < 0) { const off = Math.abs(l.wx - l.hx); if ((l.grp === go && far[go] > lim && off > 1.2) || off > 10.5) { l.t = -0.012 * (l.i % 2 ? 1 : 0) - 1e-6; l.t = 0; l.from = l.wx; l.T = (turning ? 0.085 : T) * (1 + 0.03 * (l.i - 1.5)); } else { l.lift = 0; continue; } }
      l.t += DT; const k = clamp(l.t / l.T), e = k * k * (3 - 2 * k); l.to = l.hx + clamp(v * l.T * (1.5 - k), -24, 24); l.wx = mix(l.from, l.to, e); l.lift = Math.sin(Math.pow(k, 0.85) * Math.PI) * GAIT.lift * (this.limpNow ? 0.35 : 0.55 + 0.45 * clamp(sp / 90));
      if (k >= 1) { l.t = -1; l.lift = 0; this.s.py.v += 7; if (sp > 85 && l.s === 'n' && l.i === 3 && !this.calm) this.puff(l.wx, this.y - 1, 5, 0.26); }
      if (Math.abs(l.wx - this.x) > 60) { l.wx = l.hx; l.t = -1; }
    }
  }
  faces(limp) {
    this.blink -= DT; if (this.blink < -0.11) this.blink = 1.8 + rnd() * 3; const q = this.hurtT < 0.2 || (limp && !this.soft) ? 'hurt' : this.biteT < 0.24 || this.w.wind > 0.45 ? 'bite' : this.blink < 0 ? 'shut' : 'open'; this.mood = q;
  }
  /* where every part is, in figure units from the foot point, already facing the right way */
  pose() {
    const A = this.art, s = this.s, o = this.cur, g = sign(this.face), q = this.q(this.face), front = Math.abs(this.face) < 0.5, grow = this.grow < 1 ? this.grow : 1, gb = grow < 1 ? 1 + 2.7 * Math.pow(grow - 1, 3) + 1.7 * Math.pow(grow - 1, 2) : 1, G = this.G = (0.25 + 0.75 * gb), sqx = (1 - s.sq.x * 0.55), sqy = 1 + s.sq.x; this.front = front; o.fill(0);
    const set = (id, x, y, r, w, h) => { const k = ID[id] * F; o[k] = 1; o[k + 1] = x * G; o[k + 2] = y * G; o[k + 3] = r; o[k + 4] = w * G; o[k + 5] = h * G; o[k + 6] = g; };
    // from the resting painting to the paper: the body leans about its middle, squashes on the ground and, in a turn, comes round through the front view
    const cr = Math.cos(s.rot.x), sr = Math.sin(s.rot.x), B = (p, lat = 0) => { const x = p[0], y = p[1] + 12; const X = (x * cr - y * sr + s.px.x) * sqx, Y = (x * sr + y * cr - 12 + s.py.x) * sqy; return [g * (X * q + lat * (1 - q)), Y]; }, bw = mix(0.72, 1, q);
    const zero = B([0, 0]); set(front ? 'front' : 'trunk', zero[0], zero[1], s.rot.x, front ? mix(1, 0.8, q) * sqx : bw * sqx, sqy);
    if (!front) { for (const i of [0, 1, 2]) { const p = A.plates[i], c = B(p), z = s['p' + i].x; set('plate' + i, c[0], c[1] - clamp(z * 0.35, -2.2, 2.2), s.rot.x + clamp(z * 0.02, -0.12, 0.12), bw * sqx, sqy); } const h = B([A.head[0] + s.hx.x, A.head[1] + s.hy.x]); set('head', h[0], h[1], s.rot.x + s.hr.x, bw * sqx, sqy); this.headAt = h; } else this.headAt = B([0, A.head[1]]);
    if (this.chill && !front) { const c = B([0, -20]); set('frost', c[0], c[1], s.rot.x, bw, 1); }
    /* tail */
    const D = this.chain.pts, R = [], r0 = B(A.tail[0]); let x = r0[0], y = r0[1]; const sz = mix(0.35, 1, q); this.J = [[x, y]]; for (let i = 0; i < 6; i++) { const dx = (D[i * 2 + 2] - D[i * 2]) / K, dy = (D[i * 2 + 3] - D[i * 2 + 1]) / K, a = this.chain.a[i], a2 = q > 0.999 ? a : a + wrap(Math.atan2(dx * sz, dy) - a); R.push(a2); if (i < 5) set('tail' + i, x, y, -(a2 - A.rest[i]), 1, 1); else set('forge', x, y, -(a2 - A.rest[5]), 1, 1); x += g * dx * q; y += dy; this.J.push([x, y]); }
    this.forgeAt = this.J[6]; { const f = this.forgeAt, tip = -(R[5] - A.rest[5]), v = [A.sting[0] - A.forge[0], A.sting[1] - A.forge[1]], c = Math.cos(tip), n = Math.sin(tip); this.stingAt = [f[0] + g * (v[0] * c - v[1] * n), f[1] + v[0] * n + v[1] * c]; set('flame', f[0], f[1] - 5.2, s.fl.x, 1.06 + 0.62 * this.w.wind, clamp(s.fh.x, 0.4, 1.6) * 1.16); }
    /* arms */
    for (const [S, sg] of [['n', -1], ['f', 1]]) { const a = A.arm[S], up = s['a' + S].x + s.rot.x, fo = up + s['e' + S].x, ha = fo + s['w' + S].x, sh = B(a.sh, sg * 9), rt = (p, u, v, r) => { const c = Math.cos(r), n = Math.sin(r), dx = v[0] - u[0], dy = v[1] - u[1]; return [p[0] + g * (dx * c - dy * n) * aw, p[1] + dx * n + dy * c]; }, aw = mix(0.5, 1, q); const el = rt(sh, a.sh, a.el, up), wr = rt(el, a.el, a.wr, fo); const out = sg * g * 7 * (1 - q); el[0] += out * 0.6; wr[0] += out; { const over = wr[1] + 7.2 + 9 * Math.max(0, Math.sin(ha)) - 1; if (over > 0) { wr[1] -= over; el[1] -= over * 0.6; } } const hi = rt(wr, a.wr, a.hinge, ha); set('upper' + S, sh[0], sh[1], up, aw, 1); set('fore' + S, el[0], el[1], fo, aw, 1); set('thumb' + S, hi[0], hi[1], ha - s['o' + S].x, aw, 1); set('palm' + S, wr[0], wr[1], ha, aw, 1); }
    /* legs: the foot is where it was planted. The knee rides above the hip and gives a third of the way after the foot; both bones reach, because a leg that swings also comes towards you or goes away */
    for (const l of this.legs) {
      const J = A.legs[l.s][l.i], b = A.legs[l.s][A.bone[l.s]], far = l.s === 'f', sg = far ? 1 : -1, hip = B(far ? [J[0][0], J[0][1] + 2.2] : J[0], sg * 10), fx = (l.wx - this.x) / K / G, fy = J[2][1] - l.lift, off = fx - this.home(l, this.face), kk = far ? 0.8 : 1;
      const kx = hip[0] + g * (J[1][0] - J[0][0]) * q * kk + sg * g * 5 * (1 - q) + off * 0.34, ky = hip[1] + (J[1][1] - J[0][1]) * kk - l.lift * 0.42 + Math.min(2.5, Math.abs(off) * 0.12) - s.py.x * 0.35, a1 = Math.atan2(ky - hip[1], g * (kx - hip[0])), a2 = Math.atan2(fy - ky, g * (fx - kx)), b1 = Math.atan2(b[1][1] - b[0][1], b[1][0] - b[0][0]), b2 = Math.atan2(b[2][1] - b[1][1], b[2][0] - b[1][0]);
      set('f' + l.k, kx, ky, wrap(a1 - b1), 1, Math.hypot(kx - hip[0], ky - hip[1]) / Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1])); set('t' + l.k, kx, ky, wrap(a2 - b2), 1, Math.hypot(fx - kx, fy - ky) / Math.hypot(b[2][0] - b[1][0], b[2][1] - b[1][1]));
    }
  }
  /* ---------- sparks, smoke, sand ---------- */
  add(p) { if (this.fx.length < (this.gone ? 60 : 30)) this.fx.push(p); }
  burst(k, x, y, n, v) { for (let i = 0; i < (this.calm ? n >> 1 : n); i++) { const a = -Math.PI * rnd(), q = v * (0.4 + rnd() * 0.8); this.add({ k, x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q - 30, g: 520, t: 0, d: 0.28 + rnd() * 0.3, r: 4 + rnd() * 5, r1: 1 }); } }
  puff(x, y, r, d) { this.add({ k: 'dust', x, y, vx: -this.vx * 0.08, vy: -14, g: 0, t: 0, d, r: r * 0.7, r1: r * 2.1, a: 0.6, rot: rnd() * TAU }); }
  sand(n) { for (let i = 0; i < n; i++) { const a = (rnd() - 0.5) * 2; this.add({ k: 'grain', x: this.x + a * 20, y: this.y - 3, vx: a * 80, vy: -70 - rnd() * 150, g: 620, t: 0, d: 0.42, r: 1.2 + rnd() * 1.5, r1: 0.6 }); } }
  weather(c) {
    const f = this.forgeAt, X = this.x + f[0] * K, Y = this.y + f[1] * K; this.smokeT -= DT;
    if (this.heat > 0.6 && this.smokeT < 0) { this.smokeT = (c.calm ? 0.5 : 0.17) * (1 - 0.5 * this.w.wind); this.add({ k: 'spark', x: X + (rnd() - 0.5) * 10, y: Y - 11, vx: this.vx * 0.25 + (rnd() - 0.5) * 16, vy: -34 - rnd() * 26, g: -20, t: 0, d: 0.5 + rnd() * 0.35, r: 3.4 + rnd() * 2.4, r1: 0.6, wave: rnd() * 6 }); }
    if (this.heat < 0.5 && this.smokeT < 0) { this.smokeT = c.calm ? 0.42 : 0.2; this.add({ k: rnd() < 0.5 ? 'smoke0' : 'smoke1', x: X + (rnd() - 0.5) * 5, y: Y - 5, vx: this.vx * 0.2 - 5 + rnd() * 10, vy: -25 - rnd() * 8, g: -4, t: 0, d: 1.0 + rnd() * 0.35, r: 6, r1: 19, a: 0.72, rot: rnd() * TAU, vr: (rnd() - 0.5) * 1.6, wave: rnd() * 6 }); }
    this.drift();
  }
  drift() { let n = 0; for (const p of this.fx) { p.t += DT; if (p.t >= p.d) continue; p.vy += p.g * DT; p.x += (p.vx + (p.wave !== undefined ? Math.sin(p.t * 7 + p.wave) * 9 : 0)) * DT; p.y += p.vy * DT; if (p.g > 0 && p.y > this.y - 1) { p.y = this.y - 1; p.vy *= -0.3; p.vx *= 0.6; } if (p.vr) p.rot += p.vr * DT; this.fx[n++] = p; } this.fx.length = n; }

  /* ---------- the end: caught in a snare, or beaten to dust ---------- */
  end(how) {
    this.gone = how; this.gt = 0; this.heat0 = this.heat; this.body = []; this.end0 = this.cur.slice(); this.old.set(this.cur);
    if (how === 'dust') { let n = 0; for (let i = 0; i < NP; i++) { const k = i * F; if (!this.cur[k]) continue; const nm = ORDER[i].n, x = this.cur[k + 1], y = this.cur[k + 2], out = Math.hypot(x, y + 16) || 1, roll = nm === 'forge', leg = /femur|tibia/.test(nm);
      this.body.push({ i, wait: clamp(out / 60) * 0.05, vx: x / out * (60 + rnd() * 50) + (rnd() - 0.5) * 30, vy: -(roll ? 190 : leg ? 70 : 120) - rnd() * 90 + (y + 16) * 1.2, vr: (rnd() - 0.5) * (roll ? 4 : 11), die: roll ? 0.4 : 0.07 + rnd() * 0.16, land: -1, fade: 1, roll, big: /trunk|head|plate|palm|forge/.test(nm) }); n++; } this.burst('spark', this.x, this.y - 18, 8, 190); this.sand(6); }     // the blow that ends it throws it apart, from the middle outwards
    return this;
  }
  stepGone(calm) {                                       // true while there is still something to see
    this.gt += DT; this.pHeat = this.heat; this.old.set(this.cur); const o = this.cur, t = this.gt; this.flash = Math.max(0, this.flash - DT);
    if (this.gone === 'caught') { this.drift(); this.t += DT; this.huddle(t); return t < SNARE.d; }
    this.heat = Math.max(0, this.heat - 0.06);
    for (const b of this.body) {
      const k = b.i * F; b.pf = b.fade; if (t < b.wait) continue; const flo = -this.low(b.i);
      if (b.land < 0) { b.vy += 980 * DT; o[k + 1] += b.vx * DT; o[k + 2] += b.vy * DT; o[k + 3] += b.vr * DT; if (o[k + 2] > flo && b.vy > 0) { o[k + 2] = flo; if (b.vy > 110) { b.vy *= -0.34; b.vx *= 0.62; b.vr *= -0.45; if (!b.hitOnce) { b.hitOnce = 1; if (b.big) this.puff(this.x + o[k + 1] * K, this.y - 2, b.roll ? 6 : 4, 0.3); } } else { b.land = t; b.vy = 0; } } }
      else { if (b.roll) { b.vx *= 0.955; o[k + 1] += b.vx * DT; o[k + 3] += b.vx * DT / this.M.rig.bulbR * o[k + 6]; } const a = (t - b.land) / b.die; b.fade = clamp(1.7 - a); if (a > 0.5) { o[k + 4] *= 0.93; o[k + 5] *= 0.9; } o[k + 2] = -this.low(b.i); if (a > 0.6 && !b.dust) { b.dust = 1; if (b.big) this.puff(this.x + o[k + 1] * K, this.y - 2, 4, 0.34); if (!calm) for (let i = 0; i < (b.big ? 3 : 1); i++) this.add({ k: 'grain', x: this.x + (o[k + 1] + (rnd() - 0.5) * 8) * K, y: this.y - 2, vx: (rnd() - 0.4) * 50, vy: -20 - rnd() * 60, g: 240, t: 0, d: 0.42, r: 1.5, r1: 0.5 }); if (b.roll) this.add({ k: 'spark', x: this.x + o[k + 1] * K, y: this.y - 9, vx: 0, vy: -26, g: -10, t: 0, d: 0.85, r: 6, r1: 1, wave: 2 }); } }
    }
    this.drift(); return t < 0.55 || this.body.some(b => b.fade > 0.02) || this.fx.length > 0;
  }
  // how far a loose piece reaches below its own pivot as it lies now (figure units): it may touch the sand, never sink in it
  low(i) {
    const k = i * F, o = this.cur, D = ORDER[i], nm = D.head ? 'head_open_c' : D.fire ? 'flame0' : D.one ? D.n : D.n + '_c', p = this.M.parts[nm]; if (!p) return 3; const S = this.M.S, v = this.pivot(nm, i), x0 = -p.ox / S - v[0], y0 = -p.oy / S - v[1], x1 = x0 + p.W / S, y1 = y0 + p.H / S, r = o[k + 3], c = Math.cos(r), n = Math.sin(r), w = o[k + 4], h = v[2] ? w : o[k + 5], mx = (x0 + x1) / 2, my = (y0 + y1) / 2;      // the corners of a painting are mostly air: the ellipse inside it is what lands
    return (mx * w) * n + (my * h) * c + Math.hypot((x1 - x0) / 2 * w * n, (y1 - y0) / 2 * h * c) * 0.92;
  }
  // in the net it rolls itself up: tail over its back, claws and feet drawn in
  huddle(t) {
    const w = this.w, s = this.s, ch = this.chain; w.curl += (1 - w.curl) * 0.3; w.limp *= 0.78; w.hurt = w.wind = w.hit = 0; s.an.t = -0.75; s.en.t = -0.9; s.af.t = -0.35; s.ef.t = -0.9; s.wn.t = -0.3; s.on.t = s.of.t = -0.4; s.py.t = -1.5; s.px.t = 0; s.rot.t = 0; for (const k in s) s[k].step(); for (const l of this.legs) { l.wx += (this.x + (l.wx - this.x) * 0.55 - l.wx) * 0.24; l.lift += (5.5 - l.lift) * 0.24; l.t = -1; }
    this.rests(ch.restNow, 0); ch.freq[0] = 9; ch.freq[1] = 8; ch.damp = 0.6; ch.step(this.rootX() + s.px.x * K, (this.art.tail[0][1] + s.py.x) * K, null); this.pose(); this.mood = t < 0.14 ? 'hurt' : 'open';
  }

  /* ---------- drawing: the same calls as a nomad. S: { ring: it can be snared by the player, safe: the half second in which it cannot crumble; noRing, noPool, noFx: left for somebody else to draw } ---------- */
  draw(R, S, x, y, al = 1, alV = 1) {
    S = S || OPT; this.X = x; this.Y = y; this.R = R; const h = mix(this.pHeat, this.heat, alV), t = this.t + alV * DT, glow = this.calm ? 1 : 0.88 + 0.12 * Math.sin(t * 9) * Math.sin(t * 5.3), wd = this.w.wind, sput = this.soft && !this.gone && this.sputter > 0 && this.sputter < 0.16 ? Math.sin(this.sputter / 0.16 * Math.PI) * 0.5 : 0, H = h, Hf = Math.max(h, sput * 0.55);        // out is out: when it tries to light again only the forge glows, never the shell
    let k = 1, lift = 0, spin = 0; if (this.gone === 'caught') { const q = this.q0 = snareAt(Math.max(0, this.gt - DT + alV * DT)); k = mix(1, 0.74, q.fit) * q.body; lift = -q.lift; spin = q.turn * sign(this.face); }
    this.k = k; this.lift = lift; this.sc = Math.cos(spin); this.ss = Math.sin(spin); const f = this.forgeAt, Fx = this.at(f[0], f[1]);
    if (S.ring && !this.gone && !S.noRing) this.spr('halo', x, y - 17, 0, this.ringK(t), 1);
    if (!S.noPool && Hf > 0.02 && !this.gone) this.spr('pool', mix(x, Fx[0], 0.6), y + 1, 0, 0.88 + 0.34 * wd, (0.42 + 0.5 * wd) * Hf * glow, 1);
    if (this.grow < 1 && !this.gone) this.spr('mound', x, y - 5, 0, 1.0 + 0.5 * this.grow, sst(1, 0.7, this.grow));
    const o = this.cur, p = this.old, fl = blow(this.flash) * (this.calm ? 0.35 : 1), bl = this.body, nowMood = this.mood;
    for (let i = 0; i < NP; i++) {
      const a = i * F; if (!o[a]) continue; const D = ORDER[i], same = p[a] && p[a + 6] === o[a + 6], u = same ? alV : 1; let X = mix(p[a + 1], o[a + 1], u), Y = mix(p[a + 2], o[a + 2], u), r = o[a + 3] + (same ? wrap(p[a + 3] - o[a + 3]) * (1 - u) : 0), w = mix(p[a + 4], o[a + 4], u), v = mix(p[a + 5], o[a + 5], u), A = al;
      if (this.gone === 'dust') { const b = bl.find(q => q.i === i); if (!b) continue; A *= clamp(b.fade); if (A <= 0.01) continue; }
      const nm = D.head ? 'head_' + nowMood : D.n;
      if (D.fire) { if (H > 0.05) { const j = (t * 13 | 0), n = 'flame' + j % 3, q = (0.55 + 0.45 * H) * (0.94 + 0.12 * Math.sin(t * 23)); this.piece(n, X, Y, r * o[a + 6], (j & 2 ? -1 : 1) * w * q, v * q, 1, A * sst(0.05, 0.5, H), 0, 3); } continue; }
      if (D.one) { this.piece(nm, X, Y, r, w, v, o[a + 6], A, 0, 2); continue; }
      const HH = D.n === 'forge' ? Hf : H, hot = D.head && nowMood === 'bite' && H < 0.99 ? 'head_open' : nm; if (HH < 0.99) this.piece(nm === 'head_bite' ? 'head_hurt_c' : nm + '_c', X, Y, r, w, v, o[a + 6], A, fl, i); if (HH > 0.01) this.piece((HH < 0.99 ? hot : nm) + '_h', X, Y, r, w, v, o[a + 6], A * (HH < 0.99 ? HH : 1), fl, i);
    }
    if (Hf > 0.02 && !(this.gone && this.gt > 0.3)) { this.spr('glow', Fx[0], Fx[1], 0, 0.6 * (0.95 + 2.7 * wd + 0.9 * this.w.hit), (0.34 + 0.5 * wd + 0.3 * this.w.hit) * Hf * glow * al, 1); if (wd > 0.2) { const q = this.stingAt, g = this.at(q[0], q[1]); this.spr('glint', g[0], g[1], t * 2, 0.5 + 0.75 * wd * (0.85 + 0.15 * Math.sin(t * 30)), sst(0.2, 0.7, wd), 1); } }
    if (this.biteT < 0.2 && !this.gone) { const q = clamp((this.biteT + alV * DT) / 0.2), d = sign(this.face); this.spr('slash', x + d * 1, y - 16, -0.5 + 0.6 * sst(0, 0.5, q), 1.34 + 0.1 * q, sst(0, 0.12, q) * (1 - q * q) * 0.9, 0, d); }
    if (this.grow < 1 && !this.gone) this.spr('mound', x, y - 1, 0, 1.15 + 0.5 * this.grow, sst(1, 0.6, this.grow));
    if (!S.noFx) this.effects(R, alV, al);
    if (this.gone === 'caught') { const q = this.q0, n = SNARE.r.imp * q.net / (204 / 3 * SNARE.R); if (n > 0.02) this.spr('net', x, y - 17 - q.lift - 1.7 * n, q.turn * 0.5, n, q.alpha); if (q.star > 0.01) this.spr('catch', x, y - 17 - q.lift, 0, 0.7 + 1.1 * q.star, q.star * (this.calm ? 0.4 : 1), 1); }
    if (S.ring && !this.gone && !S.noRing) this.sign(S, t);
  }
  // sparks, smoke, sand: world coordinates, so they may also be drawn apart from the figure
  effects(R, alV = 1, al = 1) { this.R = R; for (const q of this.fx) { const e = clamp((q.t - DT + alV * DT) / q.d), fade = q.k === 'spark' ? 1 - e * e : sst(1, 0.45, e) * sst(-0.05, 0.12, e), P = this.M.parts[q.k], r = mix(q.r, q.r1, q.k.startsWith('s') && q.k !== 'spark' ? Math.sqrt(e) : e); this.spr(q.k, q.x - q.vx * DT * (1 - alV), q.y - q.vy * DT * (1 - alV), q.rot || 0, r * 2 * this.M.S * K / P.W, (q.a || 1) * fade * al, q.k === 'spark' ? 1 : 0); } }
  ringK(t) { return 1 + Math.sin(t * 7) * 2 / 37.5; }
  sign(S, t = this.t) {                                  // the game's white ring and its clasp: they mean "throw the snare now". Drawn last, over everything of its own
    const x = this.X, y = this.Y - 17, k = this.ringK(t); this.spr(S.safe ? 'ringBold' : 'ring', x, y, (t * 2.4) % TAU, k, 1); this.spr('clasp', x, y - 37.5 - 5 + Math.sin(t * 5) * 2.5, 0, 1, 1);
  }
  at(a, b) { b = b + 17 / K; const k = this.k; return [this.X + (a * this.sc - b * this.ss) * K * k, this.Y - 17 + this.lift + (a * this.ss + b * this.sc) * K * k]; }
  // one stiff painting: X, Y where its pivot goes, r its turn, w and h its stretch, g which way it faces
  piece(name, X, Y, r, w, h, g, alpha, flash, i) {
    const p = this.M.parts[name]; if (!p) return; const [AW, AH] = this.M.A, S = this.M.S, v = this.pivot(name, i), c = Math.cos(r), n = Math.sin(r), x0 = -p.ox / S - v[0], y0 = -p.oy / S - v[1], x1 = x0 + p.W / S, y1 = y0 + p.H / S, leg = v[2] || 0;
    for (let j = 0; j < 4; j++) { let a = (j & 1 ? x1 : x0), b = (j & 2 ? y1 : y0); if (leg) { const cc = Math.cos(leg), nn = Math.sin(leg), u = a * cc + b * nn, z = -a * nn + b * cc; const U = u * h; a = U * cc - z * nn; b = U * nn + z * cc; a *= w; b *= w; } else { a *= w; b *= h; } const e = this.at(X + g * (a * c - b * n), Y + a * n + b * c); Q[j * 4] = e[0]; Q[j * 4 + 1] = e[1]; Q[j * 4 + 2] = (p.x + (j & 1 ? p.W : 0)) / AW; Q[j * 4 + 3] = (p.y + (j & 2 ? p.H : 0)) / AH; }
    const o = OPT; o.alpha = alpha; o.flash = flash; o.add = 0; if (this.chill && !name.startsWith('fl') && name !== 'frost') { o.tint = ICE; o.ice = 1; } else { o.tint = undefined; o.ice = 0; } this.R.mesh(TEX, Q, QI, 6, o, 1, 1);
  }
  pivot(name) {                                          // the point of the painting that the rig holds, on the paper it was painted on
    const C = this.art.piv || (this.art.piv = {}); if (C[name]) return C[name]; const A = this.art, b = name.replace(/_[hc]$/, ''), u = p => [p[0] - OX, p[1] - OY]; let v;
    if (/^tail/.test(b)) v = u(A.tail[+b[4]]); else if (b === 'forge') v = u(A.tail[5]); else if (/^plate/.test(b)) v = u(A.plates[+b[5]]); else if (/^head/.test(b)) v = u(A.head); else if (b === 'trunk' || b === 'front') v = [-OX * (b === 'trunk' ? 1 : 0), -OY]; else if (b === 'frost') v = [-OX, -20 - OY]; else if (/^flame/.test(b)) { const p = this.M.parts[name]; v = [0, p.H * 0.42 / this.M.S]; }
    else if (/^(femur|tibia)/.test(b)) { const l = A.legs[b[6]][A.bone[b[6]]], q = u(l[1]); v = [...q, b[0] === 't' ? Math.atan2(l[2][1] - l[1][1], l[2][0] - l[1][0]) : Math.atan2(l[1][1] - l[0][1], l[1][0] - l[0][0])]; } else { const s = b.slice(-1), a = A.arm[s]; v = u(/^upper/.test(b) ? a.sh : /^fore/.test(b) ? a.el : /^thumb/.test(b) ? a.hinge : a.wr); }
    return C[name] = v;
  }
  // a flat picture in the world, centred, turned and scaled. z: its own pixels to a world unit, else the painting's scale
  spr(name, x, y, r, k, alpha, add, g = 1) {
    if (alpha <= 0.01) return; const p = this.M.parts[name], [AW, AH] = this.M.A, z = p.z || this.M.S * K, hw = p.W / 2 / z * k, hh = p.H / 2 / z * k, c = Math.cos(r), n = Math.sin(r); for (let j = 0; j < 4; j++) { const a = j & 1 ? hw : -hw, b = j & 2 ? hh : -hh; Q[j * 4] = x + g * (a * c - b * n); Q[j * 4 + 1] = y + a * n + b * c; Q[j * 4 + 2] = (p.x + (j & 1 ? p.W : 0)) / AW; Q[j * 4 + 3] = (p.y + (j & 2 ? p.H : 0)) / AH; }
    const o = OPT; o.alpha = alpha; o.flash = 0; o.add = add || 0; o.tint = undefined; o.ice = 0; this.R.mesh(TEX, Q, QI, 6, o, 1, 1);
  }
  light() { const f = this.forgeAt; return { x: this.x + f[0] * K, y: this.y + f[1] * K, k: this.gone ? 0 : this.heat * (0.8 + 0.5 * this.w.wind + 0.6 * this.w.hit) }; }     // for the light compositor: where the forge hangs and how hard it burns
}
const ICE = [0.6, 0.84, 1.12];

/* ---------- all of them at once: this is what the game talks to ---------- */
export class Forgetails {
  constructor(art, type = 'imp') { this.art = art; this.type = type; this.figs = new Map(); this.ghosts = []; this.S = {}; }
  // G: the game's state, read only. o: { calm, weakAt: (nomad, monster) => can he snare it, soft: monster => has it gone limp }
  step(G, o = {}) {
    const seen = this.seen || (this.seen = new Set()); seen.clear(); const soft = o.soft || (m => m.hp <= m.maxHp * 0.4), c = this.c || (this.c = {}); c.calm = !!o.calm;
    for (const m of G.monsters) { if (m.type !== this.type) continue; seen.add(m); let f = this.figs.get(m); if (!f) this.figs.set(m, f = new Ember(this.art, m)); c.soft = soft(m); hunt(m, G.fighters, c, c.soft); f.step(m, c); f.foe = m.foe; }
    for (const [m, f] of this.figs) if (!seen.has(m)) { this.figs.delete(m); if (m.dead && !o.quiet) this.ghosts.push(f.end(m.hp <= 0 ? 'dust' : 'caught')); }        // a new round empties the arena without a death: nothing is left behind
    let n = 0; for (const g of this.ghosts) if (g.stepGone(c.calm)) this.ghosts[n++] = g; this.ghosts.length = n;
  }
  // it must be painted every frame it is asked for: about to strike, striking, turning, just hit, just born
  busy(m) { const f = this.figs.get(m); return !!f && (f.wind > 0.25 || f.biteT < 0.4 || f.hurtT < 0.25 || Math.abs(f.face) < 1 || m.grow < 1 || (f.heat > 0 && f.heat < 1)); }
  draw(R, m, S, x = m.x, y = m.y, alV = 1) { const f = this.figs.get(m); if (f) f.draw(R, S, x, y, 1, alV); }
  drawGhosts(R, alV = 1) { for (const g of this.ghosts) g.draw(R, this.S, g.x, g.y, 1, alV); }
  clear() { this.figs.clear(); this.ghosts.length = 0; }
}
// how soon it can bite somebody: the same tests the game makes, looked at a moment earlier
export function hunt(m, men, c, soft) {
  c.eta = Infinity; c.alert = false; if (soft || m.daze > 0 || !m.def.aggro) return; const reach = m.r + 11;
  for (const f of men) { if (f.burrowT > 0 || f.ghostT > 0) continue; const dy = f.y - m.y, d = Math.abs(f.x - m.x), lo = -m.r * 1.2 - 4; let ty = 0;      // ty: seconds until he is at the height at which it can sting. A climber comes up at 145 a second; whoever falls, or jumps up through the deck fast enough to get there, is counted out on the way
      if (f.onRope) { if (dy < 0 || dy > 72 || d > reach + 30) continue; ty = dy / 145; } else if (dy < lo - 10) { if (!f.air || dy < -150) continue; ty = (-f.vy + Math.sqrt(f.vy * f.vy + 2 * 1500 * (lo - dy))) / 1500; } else if (dy > 34) { const q = f.vy * f.vy - 3000 * (dy - 30); if (!f.air || !(f.vy < 0) || q < 0) continue; ty = (-f.vy - Math.sqrt(q)) / 1500; } if (Math.abs(dy) < 50 && d < 170 && !f.onRope) c.alert = true; const near = Math.max(0, d - reach) / (m.def.speed + clamp(-(f.vx || 0) * sign(f.x - m.x), -60, 220)); c.eta = Math.min(c.eta, Math.max(near, ty, m.atkCd)); }
}
// draw on any Canvas 2D context as it stands, world units already set: this is how the light compositor paints its cast. R: a C2Renderer that already holds the picture
export function onContext(R, ctx, fn) { const t = ctx.getTransform(), a = ctx.globalAlpha, b = ctx.globalCompositeOperation, keep = [R.c, R.top, R.view, R.off]; R.c = R.top = ctx; R.view = R.off = { s: t.a, x: t.e, y: t.f }; try { fn(R); } finally { [R.c, R.top, R.view, R.off] = keep; ctx.setTransform(t); ctx.globalAlpha = a; ctx.globalCompositeOperation = b; } }
