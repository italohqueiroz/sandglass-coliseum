// The Noonday Fox in play: painted parts on a bending skeleton. It reads the game's monster and never writes to it, never uses the game's random numbers.
// Same calls as the nomads' figures: createFigure() -> { upload(R), reset(S), event(e, S), step(S), draw(R, S, x, y, al, alV, UI) }.
// S: { m: the game's monster, prey: signed distance to the nearest nomad on its tier (+ is ahead of it) or null, soft: isWeak(m), calm: reduced motion }
import { SNARE, snareAt, blow } from './snare.js'; import { Chain } from '../../../chain.js';
export const K = 0.74, TOP = 44, CELL = { x: 72, up: 58, down: 30 };      // figure units to world units; how high the ears stand, for the health bar; the box around its feet that holds everything Canvas 2D paints, sand and snare halo included
const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

/* ---------- geometry ---------- */
const V = new Float32Array(4 * 400), I = new Uint16Array(6 * 400);
function grid(nx, ny, put) { let k = 0, n = 0; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { put(i / nx, j / ny, V, k); k += 4; } for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; I[n++] = a; I[n++] = a + 1; I[n++] = a + nx + 2; I[n++] = a; I[n++] = a + nx + 2; I[n++] = a + nx + 1; } return [k, n, nx, ny]; }
class Path {                                                // smooth path through a few points, sampled by share of its length; past the ends it carries straight on
  constructor() { this.x = new Float64Array(41); this.y = new Float64Array(41); this.l = new Float64Array(41); this.n = 0; }
  limb(ax, ay, bx, by, cx, cy, r = 0.42) { const m = 18; this.n = m; for (let i = 0; i <= m; i++) { const t = i / m * 2, e0 = 1 - r, e1 = 1 + r; let x, y; if (t <= e0) { x = mix(ax, bx, t); y = mix(ay, by, t); } else if (t >= e1) { x = mix(bx, cx, t - 1); y = mix(by, cy, t - 1); } else { const q = (t - e0) / (2 * r), px = mix(ax, bx, e0), py = mix(ay, by, e0), sx = mix(bx, cx, r), sy = mix(by, cy, r); x = (1 - q) * (1 - q) * px + 2 * q * (1 - q) * bx + q * q * sx; y = (1 - q) * (1 - q) * py + 2 * q * (1 - q) * by + q * q * sy; } this.x[i] = x; this.y[i] = y; } return this.meas(); }
  pts(P, n) { const m = Math.min(40, (n - 1) * 4); this.n = m; for (let i = 0; i <= m; i++) { const f = i / m * (n - 1), a = Math.min(n - 2, f | 0), k = f - a, q = d => { const p0 = P[Math.max(0, a - 1) * 2 + d], p1 = P[a * 2 + d], p2 = P[(a + 1) * 2 + d], p3 = P[Math.min(n - 1, a + 2) * 2 + d]; return 0.5 * (2 * p1 + (p2 - p0) * k + (2 * p0 - 5 * p1 + 4 * p2 - p3) * k * k + (3 * p1 - p0 - 3 * p2 + p3) * k * k * k); }; this.x[i] = q(0); this.y[i] = q(1); } return this.meas(); }
  meas() { this.l[0] = 0; for (let i = 1; i <= this.n; i++) this.l[i] = this.l[i - 1] + Math.hypot(this.x[i] - this.x[i - 1], this.y[i] - this.y[i - 1]); this.len = this.l[this.n] || 1e-6; return this; }
  at(s, o) { const n = this.n, L = s * this.len; let i = 1; while (i < n && this.l[i] < L) i++; const d = this.l[i] - this.l[i - 1] || 1e-6, k = s < 0 || s > 1 ? (L - this.l[i - 1]) / d : clamp((L - this.l[i - 1]) / d); o.x = mix(this.x[i - 1], this.x[i], k); o.y = mix(this.y[i - 1], this.y[i], k); const a = Math.max(0, i - 2), b = Math.min(n, i + 1), tx = this.x[b] - this.x[a], ty = this.y[b] - this.y[a], l = Math.hypot(tx, ty) || 1; o.tx = tx / l; o.ty = ty / l; return o; }
}
const PA = new Path(), PT = { x: 0, y: 0, tx: 0, ty: 0 };
function ik(ax, ay, bx, by, l1, l2, s, o) {               // joint of two bones reaching from a to b; s picks the side it bends to
  let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1e-6; const m = l1 + l2 - 0.12, lo = Math.abs(l1 - l2) + 0.5; if (d > m) { bx = ax + dx / d * m; by = ay + dy / d * m; dx = bx - ax; dy = by - ay; d = m; } else if (d < lo) { dx *= lo / d; dy *= lo / d; bx = ax + dx; by = ay + dy; d = lo; }
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)) * s; o.jx = ax + dx / d * a - dy / d * h; o.jy = ay + dy / d * a + dx / d * h; o.x = bx; o.y = by; return o;
}

/* ---------- poses: x forward, y down, feet on y = 0; + angles turn clockwise when it faces right ---------- */
// pelvis x y | chest x y | arch of the back | head from chest x y, turn | near fore paw x y turn | far fore | near hind | far hind | ear lean, near and far | ear spread | tail lift | squash
const C = { px: 0, py: 1, cx: 2, cy: 3, ar: 4, hx: 5, hy: 6, hr: 7, nfx: 8, nfy: 9, nfr: 10, ffx: 11, ffy: 12, ffr: 13, nhx: 14, nhy: 15, nhr: 16, fhx: 17, fhy: 18, fhr: 19, en: 20, ef: 21, es: 22, tl: 23, sq: 24 }, N = 25;
const POSE = {
  idle:   [-12, -20.6, 5.0, -22.2, 0.8,     7.6, -13.3, 0,      6.0, 0, 0,    9.8, 0, 0,     -14.2, 0, 0,   -10, 0, 0,     0, 0, 0, 0, 1],
  wind:   [-11.5, -21.4, 4.2, -14.6, 2.4,   11.6, -7.2, 0.1,    8.6, 0, 0,    12.8, 0, 0,    -15.6, 0, 0,   -11.4, 0, 0,    -1.15, -1.0, -0.5, 0.35, 0.98],   // chest to the floor, rump high, ears flat, eyes on you
  bite:   [-9.0, -20.6, 9.2, -19.0, -1.0,   12.8, -9.8, 0.02,   15.5, -4, -0.3, 18, -7, -0.5, -17.6, 0, 0.35, -14, 0, 0.3, -1.3, -1.15, -0.5, -0.2, 1.03],
  hurt:   [-11.6, -17.6, 3.6, -23.0, 3.0,   3.8, -13.4, -0.42,  10.5, -6, -0.6, 13.6, -3, -0.5, -10, 0, 0,  -6, 0, 0,      -0.95, -0.6, 0.35, 0.5, 1],
  weary:  [-12, -18.0, 4.4, -16.8, 1.8,     10.4, -7.0, 0.24,   11.8, -5.4, 0.85, 8.2, 0, 0,  -14, 0, 0,     -9.2, 0, 0,     -1.08, -1.55, 0.3, -0.9, 0.99],     // head hung, ears down, the near forepaw held off the ground
  dizzy:  [-11, -13.6, 4.0, -19.0, 1.0,     6.6, -13.0, 0.12,   9.0, 0, 0,    12.2, 0, 0,    -7.4, 0, 0,    -4, 0, 0,       -0.7, 0.35, 0.5, -0.5, 1],
  tuck:   [-6.0, -15, 3.6, -15, 6.0,        4.2, -7.6, 0.5,     5.4, -8, 0.9, 7.6, -7, 0.9,  -4, -6, -0.3,  -1.5, -7, -0.3,   -1.35, -1.2, -0.2, 0.7, 1],
};
const LEN = { limp: 28, trot: 45, gallop: 80 };             // world units covered in one whole stride
// one paw through a stride. On the ground it goes back exactly as far as the fox goes forward, so it cannot slide
function paw(ph, duty, len, mid, lift, reach, o) {
  ph -= Math.floor(ph); const A = duty * len / K;
  if (ph < duty) { o.x = mid + A * (0.5 - ph / duty); o.y = 0; o.r = ph / duty > 0.72 ? (ph / duty - 0.72) * 1.9 : 0; o.y = o.r * -1.2; return o; }
  const q = (ph - duty) / (1 - duty), e = q * q * (3 - 2 * q), v = -A * (1 - duty) / duty; // leaves and meets the ground at the ground's own speed
  const h = q, h2 = q * q, h3 = q * q * q; o.x = mid - A / 2 * (2 * h3 - 3 * h2 + 1) + v * 0.55 * (h3 - 2 * h2 + h) + A / 2 * (-2 * h3 + 3 * h2) + v * 0.55 * (h3 - h2) + reach * Math.sin(Math.PI * q) * q;
  o.y = -lift * Math.pow(Math.sin(Math.PI * Math.pow(q, 0.8)), 1.15) - 0.55 * (1 - q); o.r = 0.55 * (1 - q) + 0.75 * Math.sin(Math.PI * clamp(q * 1.35)) * (1 - e) - 0.32 * sst(0.55, 0.85, q) * sst(1.02, 0.9, q); return o;
}
const F0 = { x: 0, y: 0, r: 0 };
const foot = (o, i, f) => { o[i] = f.x; o[i + 1] = Math.min(0, f.y); o[i + 2] = f.r; };
function gait(o, ph, kind, v) {
  const c = a => Math.cos(TAU * (ph - a));
  if (kind === 'gallop') {                                  // two flights a stride: stretched out after the hind legs drive, folded up after the fore legs vault
    const L = LEN.gallop, ext = c(0.37), fly = Math.cos(TAU * 2 * (ph - 0.37)), pit = c(0.2);
    foot(o, C.nhx, paw(ph, 0.21, L, -11.6, 8, 3, F0)); foot(o, C.fhx, paw(ph - 0.075, 0.21, L, -9, 9.5, 3, F0)); foot(o, C.ffx, paw(ph - 0.45, 0.2, L, 8.2, 11, 5, F0)); foot(o, C.nfx, paw(ph - 0.54, 0.2, L, 7.4, 9.5, 5, F0));
    o[C.px] = -11.8 - 2.8 * ext; o[C.cx] = 5.6 + 3.2 * ext; o[C.ar] = 1.4 - 4.6 * ext; const y = -19.6 - 2.3 * fly; o[C.py] = y + 3.0 * pit; o[C.cy] = y - 1.2 - 3.0 * pit;
    o[C.hx] = 10.6 + 1.2 * ext; o[C.hy] = -9.6 + 1.9 * c(0.28); o[C.hr] = 0.05 - 0.07 * c(0.3); o[C.en] = -1.02 - 0.12 * c(0.5); o[C.ef] = -0.86 - 0.12 * c(0.46); o[C.es] = -0.35; o[C.tl] = 0.12 * c(0.75) + 0.05; o[C.sq] = 1 + 0.025 * fly;
  } else if (kind === 'trot') {                             // diagonal pairs, light, up on its toes
    const L = LEN.trot, b = Math.cos(TAU * 2 * (ph - 0.44));
    foot(o, C.nfx, paw(ph, 0.34, L, 6.8, 6.5, 2, F0)); foot(o, C.fhx, paw(ph - 0.03, 0.34, L, -8.6, 5, 1, F0)); foot(o, C.ffx, paw(ph - 0.5, 0.34, L, 9.0, 6.5, 2, F0)); foot(o, C.nhx, paw(ph - 0.53, 0.34, L, -11.8, 5, 1, F0));
    o[C.px] = -12; o[C.cx] = 5.6; o[C.ar] = 0.8 + 0.5 * b; o[C.py] = -20.2 - 1.25 * b + 0.5 * c(0.1); o[C.cy] = -20.9 - 1.25 * b - 0.5 * c(0.1); o[C.hx] = 8.6; o[C.hy] = -12.8 + 0.9 * Math.cos(TAU * 2 * (ph - 0.54)); o[C.hr] = 0.03 * c(0.1); o[C.en] = -0.22 + 0.07 * b; o[C.ef] = -0.1 + 0.07 * b; o[C.es] = 0; o[C.tl] = 0.05 * b; o[C.sq] = 1 + 0.012 * b;
  } else {                                                  // three legs: it drops onto the good forepaw and heaves itself off it again. The near one never touches the ground
    const f = clamp((v - 60) / 135), L = mix(LEN.limp, 66, f), d = mix(0.54, 0.24, f), dip = Math.cos(TAU * (ph - d * 0.5)), hop = Math.max(0, Math.sin(TAU * (ph - d) / (1 - d) / 2));
    foot(o, C.ffx, paw(ph, d, L, 7.6, mix(4, 8, f), 2, F0)); foot(o, C.nhx, paw(ph - mix(0.38, 0.5, f), d, L, -12, mix(3, 6, f), 1, F0)); foot(o, C.fhx, paw(ph - mix(0.72, 0.6, f), d, L, -8.6, mix(3, 7, f), 1, F0));
    o[C.nfx] = 12.4 + 1.2 * dip; o[C.nfy] = -5.8 - 1.2 * dip; o[C.nfr] = 0.95 + 0.12 * dip; o[C.px] = -11.5; o[C.cx] = 4.9 + 0.7 * dip; o[C.ar] = 1.8 - dip * 0.8; o[C.py] = -18.4 - 0.9 * dip - 1.5 * hop * f; o[C.cy] = -17.4 + 2.3 * dip - 2 * hop * f; o[C.hx] = 10.2 + 0.6 * dip; o[C.hy] = -7.4 + 1.5 * Math.cos(TAU * (ph - d * 0.5 - 0.1)); o[C.hr] = 0.2 + 0.13 * Math.cos(TAU * (ph - d * 0.5 - 0.08)); o[C.en] = -1.08; o[C.ef] = -1.5; o[C.es] = 0.3; o[C.tl] = -0.9; o[C.sq] = 1 - 0.02 * dip;
  }
}

/* ---------- loading ---------- */
export async function createFigure() {
  const u = f => new URL(f, import.meta.url), [M, img] = await Promise.all([fetch(u('../art/atlas.json')).then(r => r.json()), new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u('../art/atlas.webp'); })]); return new Fox(M, img);
}
const FAR = [0.72, 0.68, 0.86], ONE = [1, 1, 1];
let SEED = 7;
export class Fox {
  constructor(M, img) {
    this.M = M; this.img = img; this.S = M.S; this.P = new Float64Array(N); this.pP = new Float64Array(N); this.tmp = new Float64Array(N); this.dP = new Float64Array(N); this.s0 = SEED = (SEED * 16807) % 2147483647; this.parts = [];
    // the tail: three joints of fur up to the ring, then sand. Angles from straight down; minus is behind it
    this.tail = new Chain({ n: 8, len: 50 * K, taper: 0.0, freq: [4.4, 2.6], damp: 0.3, drag: 0.55, trail: 0.95, inertia: 0.03, couple: 0.55, rest: TAIL.up.slice(), limit: LIMU });
    this.grains = Array.from({ length: 40 }, () => ({ t: 9, d: 1 })); this.gi = 0; this.fx = []; this.clear();
  }
  clone() { return new Fox(this.M, this.img); }             // a second one shares the painting
  rnd() { this.s0 = (this.s0 * 16807) % 2147483647; return this.s0 / 2147483647; }     // its own dice
  clear() {
    this.t = this.rnd() * 9; this.w = { idle: 1, trot: 0, gallop: 0, limp: 0, wind: 0, hurt: 0, weary: 0, dizzy: 0, tuck: 0 }; this.wv = {}; this.v = 0; this.ph = 0; this.face = this.pFace = this.faceH = this.pFaceH = 1; this.dry = this.pDry = 0; this.biteT = 9; this.hurtT = 9; this.hurtS = 1; this.end = null; this.endT = 0; this.ux = 0;
    this.ears = [0, 1].map(() => ({ a: 0, v: 0, b: 0, bv: 0, pa: 0, pb: 0 })); this.lean = this.leanV = 0; this.pLean = 0; this.dip = this.dipV = 0; this.flick = [0, 0]; this.nextFlick = 1; this.blink = 2; this.look = 0; this.lookTo = 0; this.nextLook = 1.4; this.ex = 'sly'; this.hv = { n: 'sly', from: null, k: 1, pk: 1 }; this.hist = []; this.flow = 0; this.wk = 0; this.calm = false; this.pop = this.pPop = 1; this.popV = 0; this.pAtk = 0; this.pFlash = 0; this.flash = 0; this.cold = 0; this.lit = 0; this.fl0 = 0; this.heap = null; if (this.tail) this.tail.limit = LIMU; this.zm = 1; this.born = undefined; for (const g of this.grains || []) g.t = 9; if (this.fx) this.fx.length = 0;
  }
  upload(R) { R.texture('fox', this.img, true, true); }
  reset(S) {
    const m = S.m; this.clear(); this.x = this.px = m.x; this.y = this.py = m.y; this.face = this.pFace = this.faceH = this.pFaceH = m.dir; this.dir = m.dir; this.P.set(POSE.idle); this.pP.set(this.P); this.pAtk = m.atkCd; this.pFlash = m.flash; if (S.soft) { this.dry = this.pDry = 1; this.w.idle = 0; this.w.weary = 1; this.P.set(POSE.weary); this.pP.set(this.P); }
    this.setTail(); const r = this.tailRoot(this.P); this.tail.place(r[0], r[1]); for (let i = 0; i < 50; i++) this.tail.step(r[0], r[1], { x: 0, y: 0 }); this.hist.length = 0; for (const e of this.ears) { e.a = e.pa = 0; } this.live = true;
  }
  /* things the game may tell it: { k: 'teleport', dx, dy } | { k: 'captured' } | { k: 'crumbled' } | { k: 'spawn' } */
  event(e, S) {
    if (e.k === 'teleport') { this.x += e.dx; this.y += e.dy; this.px += e.dx; this.py += e.dy; for (const h of this.hist) for (let i = 0; i < h.length; i += 2) { h[i] += e.dx; h[i + 1] += e.dy; } }
    if (e.k === 'captured' || e.k === 'crumbled') { this.end = e.k; this.endT = 0; if (S && S.m) { this.x = this.px = S.m.x; } if (e.k === 'crumbled') this.fx.push({ k: 'glint', x: this.x + this.dir * 4, y: this.y - 18, t: 0, d: 0.24, s: 1.3 }); }
    if (e.k === 'spawn') { this.pop = this.pPop = 0.12; this.popV = 0; this.born = 0; this.fx.push({ k: 'burst', x: this.x, y: this.y, t: 0, d: 0.5 }); for (let i = 0; i < 16; i++) { const a = this.rnd() * 2 - 1; this.grain(this.x + a * 12, this.y - 2, a * 90, -120 - this.rnd() * 160, 0.5 + this.rnd() * 0.3, 1.5); } }
  }
  done() { return this.end && this.endT > ENDS[this.end]; }
  grain(x, y, vx, vy, d, s) { const g = this.grains[this.gi = (this.gi + 1) % this.grains.length]; g.x = g.px = x; g.y = g.py = y; g.vx = vx; g.vy = vy; g.t = 0; g.d = d; g.s = s; }
  /* one visual step, always 1/60 s */
  step(S) {
    const dt = 1 / 60, m = S.m, w = this.w; this.calm = !!S.calm; this.t += dt; if (!this.live) this.reset(S);
    this.pP.set(this.P); this.pFace = this.face; this.pFaceH = this.faceH; this.pDry = this.dry; this.pLean = this.lean; this.pPop = this.pop; this.px = this.x; this.py = this.y; for (const e of this.ears) { e.pa = e.a; e.pb = e.b; } this.stepLoose(dt);
    if (this.end) { this.endT += dt; this.stepEnd(dt); return; }
    const dir = m.dir, dx = m.x - this.x; if (Math.abs(dx) > 60 || Math.abs(m.y - this.y) > 30) this.event({ k: 'teleport', dx, dy: m.y - this.y }); this.x = m.x; this.y = m.y;
    const soft = !!S.soft, daze = m.daze > 0, cold = m.chill > 0, self = Math.abs(dx) > 60 ? 0 : dx - m.kx / 0.9077 * dt, along = self * dir, raw = Math.max(0, along) / dt;       // its own legs only: a shove moves it without a step
    const pv = this.v; this.v += (raw - this.v) * 0.3; const v = this.v;
    if (dir !== this.dir) { this.dir = dir; this.turnT = 0; for (let i = 0; i < this.tail.n; i++) this.tail.v[i] += (i < 3 ? 5 : 9) * (0.4 + v / 200); this.leanV -= 1.2; } this.turnT = (this.turnT || 0) + dt;
    this.faceH += clamp(dir - this.faceH, -0.4, 0.4); if (this.turnT > 0.03) this.face += clamp(dir - this.face, -0.3, 0.3);                                                       // the head goes first, the body comes after
    // what just happened to it, read off the monster
    if (m.flash > this.pFlash + 0.02) { this.hurtT = 0; this.hurtS = Math.sign(m.kx || -dir) * dir; this.popV -= 2.6; this.fx.push({ k: 'glint', x: this.x - Math.sign(m.kx || dir) * 9, y: this.y - 15, t: 0, d: 0.2, s: 0.7 }); if (this.dry < 0.6) for (let i = 0; i < 7; i++) this.grain(this.x - dir * 12, this.y - 20 - this.rnd() * 10, Math.sign(m.kx || dir) * (30 + this.rnd() * 110), -40 - this.rnd() * 90, 0.45, 1.3); } this.pFlash = m.flash; this.flash = m.flash;
    if (m.atkCd > 1.05 && this.pAtk < m.atkCd - 0.5 && !daze) { this.biteT = 0; this.fx.push({ k: 'snap', x: this.x + dir * 27, y: this.y - 17, t: 0, d: 0.17, dir }); } this.pAtk = m.atkCd;
    this.biteT += dt; this.hurtT += dt; this.dry += ((soft ? 1 : 0) - this.dry) * (soft ? 0.09 : 0.12); this.cold += ((cold ? 1 : 0) - this.cold) * 0.2;
    // what it means to do. It never hunts; it snaps at whoever stands in the way, and it says so with the whole body first
    let near = 0; if (!soft && !daze && m.atkCd <= 0.1 && S.prey !== null && S.prey !== undefined) near = m.breakT > 0 ? sst(130, 40, Math.abs(S.prey)) * (S.prey > -14 ? 1 : 0) : S.prey > -16 && S.prey < 90 ? sst(74, 30, S.prey) : 0;
    this.wk += (near - this.wk) * (near > this.wk ? 0.34 : 0.14);
    let s = daze ? 'dizzy' : soft ? (v > 12 ? 'limp' : 'weary') : v > 165 ? 'gallop' : v > 14 ? (v > 150 && w.gallop > 0.5 ? 'gallop' : 'trot') : 'idle'; const hurt = this.hurtT < 0.17 && !daze;
    this.state = this.biteT < 0.3 ? 'bite' : hurt ? 'hurt' : this.wk > 0.5 ? 'wind' : s;
    const stride = s === 'limp' ? mix(LEN.limp, 66, clamp((v - 60) / 135)) : mix(LEN.trot, LEN.gallop, w.gallop / Math.max(0.01, w.gallop + w.trot)); this.ph += Math.max(0, along) / stride;
    let sum = 0; for (const k in w) { if (k === 'wind' || k === 'hurt') continue; const g = k === s ? 1 : 0, om = s === 'dizzy' ? 18 : 26, x = w[k] - g, q = ((this.wv[k] || 0) + om * x) * dt, e = 1 / (1 + om * dt + 0.48 * (om * dt) ** 2 + 0.235 * (om * dt) ** 3); this.wv[k] = ((this.wv[k] || 0) - om * q) * e; w[k] = clamp(g + (x + q) * e); sum += w[k]; } if (sum < 1e-3) { w[s] = sum = 1; }
    const P = this.P, T = this.tmp; P.fill(0); for (const k in w) { if (k === 'wind' || k === 'hurt' || w[k] < 0.002) continue; if (k === 'trot' || k === 'gallop' || k === 'limp') gait(T, this.ph, k, v); else T.set(POSE[k]); for (let i = 0; i < N; i++) P[i] += T[i] * w[k] / sum; }
    // over the legs: the threat, the bite, the blow
    const over = (Z, g, legs) => { if (g <= 0.001) return; for (let i = 0; i < N; i++) P[i] += (Z[i] - P[i]) * g * (i >= C.nfx && i <= C.fhr ? legs : 1); };
    const still = (w.idle + w.weary) / sum; over(POSE.wind, this.wk * 0.92 * (1 - sst(0.0, 0.03, 0.3 - this.biteT)), still * 0.9);
    if (this.biteT < 0.42) { const b = this.biteT, g = sst(-0.02, 0.035, b) * (1 - sst(0.13, 0.4, b)); over(POSE.bite, g, still * 0.8 + 0.1); P[C.hr] += 0.28 * sst(0.06, 0.1, b) * (1 - sst(0.1, 0.3, b)) + Math.sin(b * 62) * 0.13 * sst(0.09, 0.13, b) * (1 - sst(0.13, 0.38, b)); }
    if (this.hurtT < 0.34) { const g = sst(-0.012, 0.055, this.hurtT) * (1 - sst(0.1, 0.34, this.hurtT)); over(POSE.hurt, g * 0.85, 0.35 * still + 0.12); P[C.px] += this.hurtS * 3.2 * g; P[C.cx] += this.hurtS * 4.6 * g; P[C.hr] += this.hurtS * 0.2 * g; }
    // breath, a glance, a shiver when it is spent
    const a = this.t * 2.6, id = w.idle / sum; P[C.cy] += Math.sin(a) * 0.45 * (id + w.weary * 1.7 / sum); P[C.hy] += Math.sin(a - 0.7) * 0.4 * id + Math.sin(this.t * 5.2) * 0.7 * w.weary / sum; P[C.ar] += Math.sin(a - 0.4) * 0.3 * id; if (soft && !S.calm) { P[C.px] += Math.sin(this.t * 44) * 0.2; P[C.cx] += Math.sin(this.t * 44 + 1) * 0.22; }
    if (daze) { const q = this.t * 6.5; P[C.hx] += Math.cos(q) * 2.2; P[C.hy] += Math.sin(q) * 1.1; P[C.hr] += Math.cos(q + 0.6) * 0.2; P[C.cx] += Math.cos(q - 0.7) * 1.1; }
    if ((this.nextLook -= dt) < 0) { this.lookTo = [0, -0.16, 0.13, 0.05][this.rnd() * 4 | 0]; this.nextLook = 0.7 + this.rnd() * 1.6; } this.look += ((id > 0.6 ? this.lookTo : 0) - this.look) * 0.16; P[C.hr] += this.look * id; P[C.hx] += this.look * -5 * id; P[C.hy] += Math.abs(this.look) * 3 * id;
    // its weight: speeding up it sinks back, stopping it tips forward
    this.leanV += clamp((v - pv) / 60, -2, 2) * -0.42; this.leanV += (-this.lean * 230 - this.leanV * 17) * dt; this.lean = clamp(this.lean + this.leanV * dt, -0.26, 0.26); this.popV += ((1 - this.pop) * 420 - this.popV * 19) * dt; this.pop = clamp(this.pop + this.popV * dt, 0.1, 1.3); if (this.born !== undefined) this.born += dt;
    this.face3(S, soft, daze); this.stepEars(P, dt, v, pv, soft, daze, id); this.stepTail(S, P, along, dt, v, daze);
  }
  face3(S, soft, daze) {                                    // which face it wears
    this.blink -= 1 / 60; if (this.blink < -0.09) this.blink = 1.2 + this.rnd() * 2.6; let e = 'sly';
    if (daze) e = 'dizzy'; else if (this.hurtT < 0.2) e = 'pain'; else if (this.biteT < 0.085) e = 'bite'; else if (this.biteT < 0.34) e = 'snarl'; else if (soft) e = 'weary'; else if (this.wk > 0.86) e = 'bite'; else if (this.wk > 0.3) e = 'snarl'; else if (this.w.gallop > 0.5) e = 'dash'; else if (S.prey !== null && S.prey !== undefined && Math.abs(S.prey) < 280) e = 'wide';
    if ((e === 'sly' || e === 'wide' || e === 'weary') && this.blink < 0) e = 'blink'; if (this.force) e = this.force; const h = this.hv; h.pk = h.k; h.k = Math.min(1, h.k + 0.5); if (e !== h.n) { h.from = SHUT.has(e) && SHUT.has(h.n) ? h.n : null; h.pk = h.from ? 0 : 1; h.k = h.from ? 0.5 : 1; h.n = e; }     this.ex = e;     // two faces are mixed only when the muzzle is the same in both; an opening mouth just opens
  }
  stepEars(P, dt, v, pv, soft, daze, id) {                 // two springs each: the root leans, the tip follows late. They feel every step, start and stop
    const ay = clamp((P[C.cy] + P[C.hy] - this.pP[C.cy] - this.pP[C.hy]) * 60, -160, 160), ax = clamp((v - pv) * 0.25 + (P[C.cx] + P[C.hx] - this.pP[C.cx] - this.pP[C.hx]) * 40, -120, 120), hr = P[C.hr] - this.pP[C.hr];
    if ((this.nextFlick -= dt) < 0) { const i = this.rnd() * 2 | 0; this.flick[i] = 1; this.nextFlick = 0.5 + this.rnd() * 1.9; }
    for (const i of [0, 1]) {
      const e = this.ears[i], fl = this.flick[i]; this.flick[i] = Math.max(0, fl - dt * 6.5); const rest = P[i ? C.ef : C.en] + (id > 0.5 && fl > 0 ? -0.42 * Math.sin(fl * Math.PI) : 0), k = 520, c = 24;
      e.v += ((rest - e.a) * k - e.v * c) * dt - ax * 0.011 - hr * 9 + ay * 0.004; e.a += e.v * dt; e.a = clamp(e.a, -1.75, 0.9); e.bv += ((e.a - rest) * -260 - e.b * 330 - e.bv * 13) * dt - (ax * 0.02 + ay * 0.012 * (i ? 1 : -1)) - e.v * 0.12; e.b += e.bv * dt; e.b = clamp(e.b, -0.9, 0.9);
    }
  }
  setTail() { const r = this.tail.rest, d = this.dry, g = clamp(this.w.gallop + this.w.trot * 0.35), l = this.P[C.tl]; for (let i = 0; i < 8; i++) r[i] = mix(mix(TAIL.up[i], TAIL.run[i], g), TAIL.dry[i], sst(0, 1, d)) - (i < 3 ? l * 0.7 : l * 0.25) * (1 - d); this.tail.setRest(1); }
  tailRoot(P) { const wa = Math.atan2(P[C.cy] - P[C.py], P[C.cx] - P[C.px]) * 0.5; return [this.ux + (P[C.px] - 5.6 * Math.cos(wa)) * K, (P[C.py] - 2.6 - 5.6 * Math.sin(wa)) * K]; }
  stepTail(S, P, along, dt, v, daze) {                     // lives in a straight line of its own, where the fox always runs forwards: a turn cannot tear it
    this.ux += along; this.setTail(); const r = this.tailRoot(P), wave = Math.sin(this.t * 3.1) * 10 * (S.calm ? 0.3 : 1); this.tail.step(r[0], r[1], { x: wave - 6, y: 0 });
    // sand leaves the tail along its length and keeps the way it had: the older the strand, the further it has dropped
    const D = this.tailAt(this.x, this.y, this.face, this.P, this.tail.pts, this.ux, this.uy = r[1]); this.TW = D; this.flow += dt * (1.6 + v / 160);
    const hs = this.hist; if (!hs.length) for (let i = 0; i < 3; i++) hs.push([]); [5.0, 6.2, 7.1].forEach((q, i) => { const j = Math.min(7, q | 0), f = q - j, h = hs[i]; h.unshift(mix(D[j * 2], D[j * 2 + 2], f), mix(D[j * 2 + 1], D[j * 2 + 3], f)); if (h.length > 34) h.length = 34; });
    const run = 1 - this.dry; this.acc = (this.acc || 0) + run * (0.22 + v / 420); while (this.acc > 1) { this.acc--; const q = 4.5 + this.rnd() * 3.5, j = Math.min(7, q | 0), f = q - j; this.grain(mix(D[j * 2], D[j * 2 + 2], f) + this.rnd() * 5 - 2.5, mix(D[j * 2 + 1], D[j * 2 + 3], f) + this.rnd() * 5 - 2, along / dt * this.dir * 0.12 + this.rnd() * 24 - 12, this.rnd() * -26, 0.5 + this.rnd() * 0.4, 0.7 + this.rnd() * 0.7); }
    { const h = this.heap || (this.heap = { x: 0, s: 0, ps: 0 }), lx = this.hist[2][Math.min(this.hist[2].length - 2, 28)]; h.ps = h.s; if (run > 0.5 && v < 12) { if (Math.abs(h.x - lx) > 9) { if (h.s < 0.05) h.x = lx; else h.s -= dt * 4; } else h.s += (1 - h.s) * 0.022; } else h.s = Math.max(0, h.s - dt * 0.9); h.s = Math.max(0, h.s); }
    if (this.dry > 0.5 && (this.drip = (this.drip || 0) + dt) > 0.42) { this.drip = 0; this.grain(D[6], D[7], 0, 10, 0.5, 0.8); }                 // the last of it, a grain at a time
    if (this.w.gallop > 0.5 && Math.floor(this.ph + 0.8) !== this.stepN) { this.stepN = Math.floor(this.ph + 0.8); this.fx.push({ k: 'puff', x: this.x - this.dir * 8, y: this.y, t: 0, d: 0.34, s: 0.8, dir: -this.dir }); }
  }
  tailAt(x, y, face, P, pts, ux, uy) { const D = this.TD || (this.TD = new Float64Array(18)), f = face; for (let i = 0; i <= 8; i++) { D[i * 2] = x + (pts[i * 2] - ux) * f; D[i * 2 + 1] = Math.min(y - 1.2, y + pts[i * 2 + 1]); } return D; }
  stepLoose(dt) {
    for (const g of this.grains) { if (g.t >= g.d) continue; g.t += dt; g.px = g.x; g.py = g.y; g.vy += 620 * dt; g.vx *= 0.985; g.x += g.vx * dt; g.y += g.vy * dt; if (g.y > this.y - 0.6 && g.vy > 0) { g.y = this.y - 0.6; g.vy *= -0.2; g.vx *= 0.5; g.d = Math.min(g.d, g.t + 0.12); } }
    for (const e of this.fx) e.t += dt; if (this.fx.length) this.fx = this.fx.filter(e => e.t < e.d);
    for (const h of this.hist) { const n = h.length; for (let i = 1; i < n; i += 2) h[i] = Math.min(this.y - 0.4, h[i] + 1.1 + (i >> 1) * 0.16); for (let r = 0; r < 2; r++) for (let i = 2; i < n - 2; i++) h[i] += (h[i - 2] + h[i + 2] - 2 * h[i]) * 0.24; }     // falling, and rounding off: a whip of the tail leaves a curve in the air, not a corner
  }
  /* the two ways out. The game has already taken the monster away: from here on nothing is read but the clock */
  stepEnd(dt) {
    const t = this.endT, P = this.P; this.fl0 = Math.max(0, 1 - t / 0.09);
    if (this.end === 'captured') {                          // the net snaps shut on it, it balls up, and the ball is pulled in to a point of light
      const g = 1 - Math.pow(0.68, 1); for (let i = 0; i < N; i++) P[i] += (POSE.tuck[i] - P[i]) * g; this.hv.from = null; this.hv.n = t < 0.3 ? 'pain' : 'blink'; for (const e of this.ears) { e.a += (-1.4 - e.a) * 0.3; e.b *= 0.8; } this.dry += (1 - this.dry) * 0.1; this.tail.limit = LIMC; for (let i = 0; i < 8; i++) this.tail.rest[i] += (TAIL.curl[i] - this.tail.rest[i]) * 0.4; this.tail.setRest(1); const r = this.tailRoot(P); this.tail.step(r[0], r[1], { x: 40, y: 0 });
      if (t > 0.42 && !this.lit) { this.lit = 1; for (let i = 0; i < 12; i++) { const a = this.rnd() * TAU, r = 50 + this.rnd() * 110; this.grain(this.x, this.y - 39, Math.cos(a) * r, Math.sin(a) * r - 50, 0.25 + this.rnd() * 0.25, 0.8 + this.rnd() * 0.8); } }
    } else {                                                // it stands as sand for a breath, then runs down like the glass it carried
      if (t > 0.1 && t < 0.66) for (let i = 0; i < 2; i++) { const q = this.rnd() * 2 - 1; this.grain(this.x + q * 20, this.y - 6 - this.rnd() * 26 * (1 - sst(0.2, 0.7, t)), q * 26 + this.rnd() * 20 - 10, -30 * this.rnd(), 0.4 + this.rnd() * 0.3, 0.9 + this.rnd() * 0.7); }
      if (!this.lit) { this.lit = 1; this.fx.push({ k: 'puff', x: this.x - 10, y: this.y, t: -0.24, d: 0.5, s: 1.1, dir: -1 }, { k: 'puff', x: this.x + 10, y: this.y, t: -0.3, d: 0.5, s: 1.1, dir: 1 }); }
    }
  }
  /* ---------- drawing ---------- */
  W(a, b, V, k) { V[k] = this.X + a * this.F * this.kx; V[k + 1] = this.Y + b * this.ky; }
  uv(p, tx, ty, V, k) { V[k + 2] = (p.x + clamp(tx, 0.5, p.W - 0.5)) / this.M.A[0]; V[k + 3] = (p.y + clamp(ty, 0.5, p.H - 0.5)) / this.M.A[1]; }
  put(n, o) { const v = V.subarray(0, n[0]), i = I.subarray(0, n[1]), q = this.o; q.tint = undefined; q.alpha = o && o.alpha !== undefined ? o.alpha : 1; q.flash = this.fl; q.cast = undefined; const a = this.tone, b = o && o.tint; if (a || b) { const t = this.tq; for (let c = 0; c < 3; c++) t[c] = (a ? a[c] : 1) * (b ? b[c] : 1); q.tint = t; } if (o && o.drop && !this.c2) { DROP.cast = o.drop; this.R.mesh('fox', v, i, n[1], DROP, n[2], n[3]); } this.R.mesh('fox', v, i, n[1], q, n[2], n[3]); if (this.UI && this.UI.mesh) this.parts.push([V.slice(0, n[0]), I.slice(0, n[1]), this.pn]); }
  // a stiff piece turned about its own origin
  rigid(name, x, y, a, sx = 1, sy = 1, o) { this.pn = name; const p = this.M.parts[name], c = Math.cos(a), q = Math.sin(a), S = this.S; this.put(grid(1, 1, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, dx = (tx - p.ox) / S * sx, dy = (ty - p.oy) / S * sy; this.W(x + dx * c - dy * q, y + dx * q + dy * c, V, k); this.uv(p, tx, ty, V, k); }), o); }
  // a painting that hangs straight down, laid along the path in PA; y0..y1 of it run the length of the path
  along(name, y0, y1, nx, ny, wide, o, world) { this.pn = name; const p = this.M.parts[name], S = this.S, m = world ? (this.F < 0 ? -K : K) * this.zm : 1; if (this.c2) { nx = 1; ny = Math.ceil(ny * 0.55); } this.put(grid(nx, ny, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, t = ((ty - p.oy) / S - y0) / (y1 - y0); PA.at(t, PT); const q = (tx - p.ox) / S * (typeof wide === 'function' ? wide(t) : wide) * m; if (world) { V[k] = PT.x + PT.ty * q; V[k + 1] = PT.y - PT.tx * q; } else this.W(PT.x + PT.ty * q, PT.y - PT.tx * q, V, k); this.uv(p, tx, ty, V, k); }), o); }
  torso(s) { this.pn = 'torso'; const p = this.M.parts.torso, S = this.S, b = this.sp || (this.sp = new Float64Array(10)); b.set([s.rx, s.ry, s.px, s.py, s.mx, s.my, s.cx, s.cy, s.nx, s.ny]); PA.pts(b, 5); const x0 = -15.4, x1 = 13.6; this.put(grid(this.c2 ? 8 : 12, this.c2 ? 1 : 2, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, t = ((tx - p.ox) / S - x0) / (x1 - x0), q = (ty - p.oy) / S + 21; PA.at(t, PT); this.W(PT.x - PT.ty * q, PT.y + PT.tx * q, V, k); this.uv(p, tx, ty, V, k); })); }
  skel(P, lean) {
    const o = this.s || (this.s = {}), sq = P[C.sq]; this.ky = K * sq; this.kx = K / Math.sqrt(sq); const c = Math.cos(lean), q = Math.sin(lean), turn = (x, y) => [x * c - (y + 17) * q, (y + 17) * c + x * q - 17];
    [o.px, o.py] = turn(P[C.px], P[C.py]); [o.cx, o.cy] = turn(P[C.cx], P[C.cy]); o.a = Math.atan2(o.cy - o.py, o.cx - o.px); const ux = Math.cos(o.a), uy = Math.sin(o.a); o.mx = (o.px + o.cx) / 2 + uy * P[C.ar]; o.my = (o.py + o.cy) / 2 - ux * P[C.ar]; const up = clamp(P[C.ar] * 0.04, -0.25, 0.25);
    o.rx = o.px - 5.6 * Math.cos(o.a - up); o.ry = o.py - 5.6 * Math.sin(o.a - up) + 0.6; o.hx = o.cx + P[C.hx]; o.hy = o.cy + P[C.hy]; o.nx = mix(o.cx, o.hx, 0.66) - 1; o.ny = mix(o.cy, o.hy, 0.66) + 0.8; o.ha = P[C.hr] + lean * 0.4; return o;
  }
  hind(P, s, i, far) {
    const o = far ? { tint: FAR } : undefined, r = P[i + 2], ax = P[i], ay = P[i + 1] - 3, c = Math.cos(r), q = Math.sin(r), hx = ax - 2.6 * c + 6.4 * q, hy = ay - 2.6 * q - 6.4 * c, J = this.J, sx = s.px + (far ? 1.2 : -0.8), sy = s.py + (far ? -1.0 : -0.6); ik(sx, sy, hx, hy, 8.2, 7.8, -1, J);
    const kx = J.jx, ky = J.jy, qx = J.x, qy = J.y, da = Math.atan2(ky - sy, kx - sx) - Math.PI / 2; PA.limb(kx, ky, qx, qy, ax + (qx - hx), ay + (qy - hy) + 0.4, 0.3); this.along('shank', 0, 16.6, 2, 9, 0.95, o); this.rigid('paw', ax + (qx - hx), ay + (qy - hy), r, 1, 1, o); this.rigid('thigh', sx, sy, da, far ? 0.62 : 1, Math.hypot(kx - sx, ky - sy) / (far ? 11 : 9.6), far ? o : HAUNCH);
  }
  fore(P, s, i, far) { const o = far ? { tint: FAR } : undefined, r = P[i + 2], ax = P[i], ay = P[i + 1] - 3, J = this.J, sx = s.cx + (far ? 3.2 : 0.4), sy = s.cy + 2.4; ik(sx, sy, ax, ay, 9.2, 9.4, 1, J); PA.limb(sx, sy, J.jx, J.jy, J.x, J.y + 0.3, 0.36); this.along('fore', 0, 17, 2, 9, 0.95, o || CHESTL); this.rigid('paw', J.x, J.y, r, 1, 1, o); }
  ear(i, s, H) {                                            // bent along its length: the root follows its spring, the tip arrives later
    const e = this.ears[i], al = this.alV, a = mix(e.pa, e.a, al), b = mix(e.pb, e.b, al), name = this.front ? 'ear_n' : i ? 'ear_f' : 'ear_n', mir = this.front && i ? -1 : 1, bx = this.front ? (i ? 6 : -6) : i ? 5.0 : -4.6, by = this.front ? -6.4 : i ? -6.6 : -6.0, sp = this.es * (i ? 1 : -1), a0 = (this.front ? (i ? 0.42 : -0.42) + a * (i ? -0.78 : 0.78) : (i ? 0.26 : -0.26) + a) + sp * 0.5 + s.ha, c = Math.cos(s.ha), q = Math.sin(s.ha), x = bx * c - by * q, y = bx * q + by * c, L = 25, D = this.eb || (this.eb = new Float64Array(8));
    let X = s.hx * 1, Y = s.hy; D[0] = x; D[1] = y; let px = x, py = y; for (let j = 0; j < 3; j++) { const t = a0 + b * (j * 0.55) - (this.front ? 0 : 0.05 * j); px += Math.sin(t) * L / 3; py -= Math.cos(t) * L / 3; D[j * 2 + 2] = px; D[j * 2 + 3] = py; } PA.pts(D, 4); this.pn = 'ear' + i; const p = this.M.parts[name], S = this.S, thin = mix(1, 0.74, clamp(Math.abs(a) - 0.3)), HF = this.HF;
    this.put(grid(this.c2 ? 1 : 2, this.c2 ? 4 : 7, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, t = -((ty - p.oy) / S) / 26; PA.at(t, PT); const w = (tx - p.ox) / S * thin * mir, ex = PT.x - PT.ty * w, ey = PT.y + PT.tx * w; V[k] = this.X + (X * this.F + ex * HF) * this.kx; V[k + 1] = this.Y + (Y + ey) * this.ky; this.uv(p, tx, ty, V, k); }), i && !this.front ? EARF : undefined);
  }
  headAt(name, s, o) { this.pn = name === 'crest' ? name : 'head'; const p = this.M.parts[name], c = Math.cos(s.ha), q = Math.sin(s.ha), S = this.S, HF = this.HF; this.put(grid(1, 1, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, a = (tx - p.ox) / S, b = (ty - p.oy) / S; V[k] = this.X + (s.hx * this.F + (a * c - b * q) * HF) * this.kx; V[k + 1] = this.Y + (s.hy + a * q + b * c) * this.ky; this.uv(p, tx, ty, V, k); }), o); }
  draw(R, S, x, y, al, alV, UI) {
    const P = this.dP; for (let i = 0; i < N; i++) P[i] = mix(this.pP[i], this.P[i], alV); this.o = this.o || {}; this.tq = this.tq || [1, 1, 1]; this.J = this.J || {}; this.R = R; this.c2 = R.kind === 'Canvas 2D'; this.UI = UI; this.X = x; this.Y = y; this.alV = alV; this.parts.length = 0;
    const face = mix(this.pFace, this.face, alV), fh = mix(this.pFaceH, this.faceH, alV), qb = Math.abs(face), qh = Math.abs(fh), dry = mix(this.pDry, this.dry, alV), lean = mix(this.pLean, this.lean, alV); this.F = (Math.sign(face) || this.dir) * mix(0.2, 1, Math.pow(qb, 1.25)); this.front = qh < 0.5 && !!this.M.parts.head_front; this.HF = (Math.sign(fh) || this.dir) * (this.front ? 1 : mix(0.72, 1, qh)); this.es = P[C.es];
    const pop = mix(this.pPop, this.pop, alV); const bl = blow(this.flash) * (this.calm ? 0.35 : 1); this.fl = bl > 0.02 ? bl : 0.34 * this.cold; const wd = dry * 0.9; this.tone = this.cold > 0.02 ? [mix(1, 0.6, this.cold), mix(1, 0.84, this.cold), mix(1, 1.22, this.cold)] : wd > 0.02 ? [mix(1, 0.8, wd), mix(1, 0.77, wd), mix(1, 0.93, wd)] : null;
    let z = 1; const et = this.end ? this.endT + (alV - 1) / 60 : 0; if (this.end) { this.fl = this.end === 'captured' ? 0 : Math.max(0, this.fl0) * (this.calm ? 0.3 : 0.8); if (this.end === 'crumbled') { this.streams(R, alV, 1); this.crumble(R, S, x, y, et, P, lean, face, alV); this.loose(R, alV); return; } const q = this.cap = snareAt(Math.max(0, et)); z = mix(1, 0.86, q.fit) * q.body; this.Y = y - (1 - z) * 17 - q.lift; }
    this.zm = z; const s = this.skel(P, lean); this.ky *= pop * z; this.kx *= mix(0.45, 1, clamp(pop, 0, 1.15)) * z; const D = this.tailAt(x, y, face, P, this.tail.sample(alV, this.ux + (s.rx + 0.4) * this.kx, (s.ry - 2.0) * this.ky), this.ux); const zt = z * clamp(pop, 0, 1.1); this.zm = zt; if (zt !== 1 || this.Y !== y) for (let i = 0, a = D[0], b = D[1] + this.Y - y; i <= 8; i++) { D[i * 2] = a + (D[i * 2] - a) * zt; D[i * 2 + 1] = b + (D[i * 2 + 1] - (b - this.Y + y)) * zt; }
    if (this.end === 'captured' && z < 0.06) { this.net(R, x, y); this.loose(R, alV); return; }
    this.streams(R, alV, dry); this.plume(D, dry); R.beginFigure(x - 58, y - 60, 116, 66);
    this.drawTail(D); this.ear(1, s); if (qb > 0.35 || true) { this.hind(P, s, C.fhx, true); this.fore(P, s, C.ffx, true); } this.torso(s); this.hind(P, s, C.nhx, false); this.fore(P, s, C.nfx, false);
    const na = Math.atan2(s.hx - s.cx, s.cy - s.hy) - 0.5, ra = na * 0.6; this.rigid('ruff', mix(s.cx, s.hx, 0.22) + 1.6, mix(s.cy, s.hy, 0.22) + 1.0, ra, 1, 1, RUFF); this.rigid('collar', mix(s.cx, s.hx, 0.4) + 0.6, mix(s.cy, s.hy, 0.4), na * 0.9 + 0.16, 0.9, 0.9, RUFF);
    this.ear(0, s); const h = this.hv, k = mix(Math.min(h.pk, h.k), h.k, alV), nm = this.front ? 'head_front' : 'head_' + h.n; if (!this.front && h.from && k < 1) this.headAt('head_' + h.from, s); this.headAt(nm, s, !this.front && k < 1 ? { alpha: k } : HDROP); if (!this.front) this.headAt('crest', s);
    // the wash is for Canvas 2D, which cannot whiten a piece while it draws it
    if (this.cold > 0.3) this.rigid('frost', s.mx - 1, s.my - 4.6, s.a, 1, this.cold);
    R.endFigure({ glow: 0, alpha: 1, ink: 0.32, wash: this.fl <= 0.02 ? undefined : this.cold > 0.02 && bl <= 0.02 ? ['#a8e4ff', this.fl * 1.4] : ['#fff', this.fl] }); if (this.end) this.net(R, x, y); this.loose(R, alV);
  }
  plume(D, dry) {                                           // outside the figure's layer, so loose grain is not given a line round it
    const B = this.tb || (this.tb = new Float64Array(18)), full = 1 - dry; if (full > 0.03 && this.M.parts.plume) { for (let i = 0; i < 6; i++) { B[i * 2] = D[(i + 3) * 2]; B[i * 2 + 1] = D[(i + 3) * 2 + 1]; } PA.pts(B, 6); this.along('plume', 0, 44, 3, 14, t => full * (1 + 0.07 * Math.sin(this.t * 7 - t * 9)), full < 0.5 ? { alpha: full * 2 } : undefined, true); }
  }
  drawTail(D) {
    const B = this.tb; for (let i = 0; i < 4; i++) { B[i * 2] = D[i * 2]; B[i * 2 + 1] = D[i * 2 + 1]; } PA.pts(B, 4); this.along('tailroot', 0, 15, 2, 7, 1, undefined, true); PA.at(1, PT); const p = this.M.parts.ring, S = this.S, m = (this.F < 0 ? -K : K) * this.zm, mk = K * this.zm, X = PT.x, Y = PT.y, tx = PT.tx, ty = PT.ty; this.put(grid(1, 1, (u, v, V, k) => { const a = (u * p.W - p.ox) / S * m, b = (v * p.H - p.oy) / S * mk; V[k] = X + ty * a + tx * b; V[k + 1] = Y - tx * a + ty * b; this.uv(p, u * p.W, v * p.H, V, k); }));
  }
  // the falling sand. Each strand is where the tail was, let go: it hangs behind a run like a banner and pours straight down when the fox stands
  streams(R, alV, dry) {
    if (this.heap && this.heap.s > 0.04 && this.M.parts.mound) { const h = this.heap, q = mix(h.ps, h.s, alV); this.spr('mound', h.x, this.y + 0.6 - 2.1 * q, 6 + 11 * q, 5.4 * q, { alpha: clamp(q * 5) }); }
    const p = this.M.parts.stream, full = 1 - dry; if (!p || full < 0.04) return; const A = this.M.A, c2 = R.kind === 'Canvas 2D', T = this.flowT = ((this.t + (alV - 1) / 60) * 0.9) % 0.5;
    this.hist.forEach((h, n) => { if (c2 && n < 1) return; const m = Math.min(h.length >> 1, n === 2 ? (c2 ? 11 : 17) : 9 + n); if (m < 4) return; const g = this.Y - 0.5; let e = 1; while (e < m - 1 && h[e * 2 + 1] < g - 0.4) e++; const w0 = (n === 2 ? (c2 ? 2.1 : 2.7) : 1.5) * full, rows = c2 ? Math.min(e, 5) : Math.min(18, e + 4); if (e < 2) return;
      this.o.tint = this.cold > 0.02 ? COLD : undefined; this.o.alpha = clamp(full * 1.5); this.o.flash = 0; this.o.cast = undefined; const cr = (a, b, c, d, q) => 0.5 * (2 * b + (c - a) * q + (2 * a - 5 * b + 4 * c - d) * q * q + (3 * b - a - 3 * c + d) * q * q * q), at = j => { const f = Math.min(m - 1.001, j), i = f | 0, q = f - i, A = Math.max(0, i - 1) * 2, B = i * 2, C = (i + 1) * 2, D = Math.min(m - 1, i + 2) * 2; PT.x = cr(h[A], h[B], h[C], h[D], q); PT.y = Math.min(g, cr(h[A + 1], h[B + 1], h[C + 1], h[D + 1], q)); };
      const q = grid(1, rows, (u, v, V, k) => { const j = v * e + (1 - alV) * (v < 1 ? 1 : 0) * 0.9; at(Math.max(0, j - 0.6)); const ax = PT.x, ay = PT.y; at(j + 0.6); let tx = PT.x - ax, ty = PT.y - ay; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; at(j); const sway = Math.sin(j * 0.55 - this.t * 13 + n * 2.1) * 1.3 * v * (1 - 0.4 * v); PT.x += ty * sway; PT.y = Math.min(g, PT.y - tx * sway); const w = w0 * clamp(9 / l, 0.35, 1) * sst(-0.02, 0.26, v) * (n === 2 ? 1 - 0.55 * v : Math.pow(1 - v, 0.75)) * (u * 2 - 1); V[k] = PT.x + ty * w; V[k + 1] = PT.y - tx * w; V[k + 2] = (p.x + 0.5 + u * (p.W - 1)) / A[0]; V[k + 3] = (p.y + 1 + (T + 0.49 * (1 - v * e / 17)) * (p.H - 2)) / A[1]; }); R.mesh('fox', V.subarray(0, q[0]), I.subarray(0, q[1]), q[1], this.o, q[2], q[3]); });
  }
  crumble(R, S, x, y, t, P, lean, face, alV) {
    const M = this.M.parts; if (!M.dust0) return; const g = Math.sign(face) || 1, e = sst(0.2, 0.68, t), A = this.M.A, heap = M.mound, up = sst(0.16, 0.5, t) * (1 - sst(0.7, ENDS.crumbled, t) * 0.75), al = 1 - sst(0.74, ENDS.crumbled, t);
    const lay = (n, alpha, fl) => { if (alpha <= 0.01) return; const p = M[n]; this.o.tint = undefined; this.o.alpha = alpha; this.o.flash = fl; this.o.cast = undefined; const q = grid(8, 8, (u, v, V, k) => { const a = (u * p.W - p.ox) / p.s, h = -(v * p.H - p.oy) / p.s, c = Math.sin(a * 0.55 + 1) * 0.5 + Math.sin(a * 0.23) * 0.5, z = sst(0.2 + c * 0.07, 0.62 + c * 0.1, t), h2 = Math.max(0, h) * (1 - z * 0.86) + Math.min(0, h); V[k] = x + (a * (1 + z * 0.16) + Math.sin(h * 0.5 + t * 30) * 0.5 * z * (1 - z) * 2) * g; V[k + 1] = y - h2; V[k + 2] = (p.x + clamp(u * p.W, 0.5, p.W - 0.5)) / A[0]; V[k + 3] = (p.y + clamp(v * p.H, 0.5, p.H - 0.5)) / A[1]; }); R.mesh('fox', V.subarray(0, q[0]), I.subarray(0, q[1]), q[1], this.o, q[2], q[3]); };
    if (up > 0.02) { const w = heap.W / this.S * K * mix(0.75, 1.12, up), h = heap.H / this.S * K * up; this.spr('mound', x, y + 1.6 - h * 0.5, w, h, { alpha: al }); }
    const fl = Math.max(0, 1 - t / 0.1) * (this.calm ? 0.3 : 0.9); if (t < 0.4) lay('dust0', 1 - sst(0.26, 0.4, t), fl); if (t > 0.22) lay('dust1', sst(0.22, 0.32, t) * (1 - sst(0.42, 0.56, t)), 0); if (t > 0.38) lay('dust2', sst(0.38, 0.5, t) * (1 - sst(0.54, 0.7, t)), 0);
  }
  net(R, x, y) { const q = this.cap, w = 2 * SNARE.r.scarab * q.net / (2 * SNARE.R); if (w > 1) this.turned('net', x, y - 17 - q.lift, w, q.turn * 0.5, { alpha: q.alpha }); if (q.star > 0.01) { const k = 24 + 34 * q.star; this.spr('catch', x, y - 17 - q.lift, k, k, { add: 1, alpha: q.star * (this.calm ? 0.35 : 1) }); } }
  turned(name, x, y, w, a, o) { const p = this.M.parts[name], A = this.M.A, V = this.tv || (this.tv = new Float32Array(16)), c = Math.cos(a) * w / 2, s = Math.sin(a) * w / 2; for (let i = 0; i < 4; i++) { const u = i & 1 ? 1 : -1, v = i > 1 ? 1 : -1; V[i * 4] = x + u * c - v * s; V[i * 4 + 1] = y + u * s + v * c; V[i * 4 + 2] = (p.x + (u > 0 ? p.W - 0.5 : 0.5)) / A[0]; V[i * 4 + 3] = (p.y + (v > 0 ? p.H - 0.5 : 0.5)) / A[1]; } this.R.mesh('fox', V, TQ, 6, o, 1, 1); }
  spr(name, x, y, w, h, o) { const p = this.M.parts[name], A = this.M.A; this.R.quad('fox', x - w / 2, y - h / 2, w, h, (p.x + 0.5) / A[0], (p.y + 0.5) / A[1], (p.x + p.W - 0.5) / A[0], (p.y + p.H - 0.5) / A[1], o); }
  loose(R, alV) {
    if (!this.M.parts.grain) return; const c2 = R.kind === 'Canvas 2D', d = (alV - 1) / 60;
    this.grains.forEach((g, i) => { if (g.t >= g.d || (c2 && i & 1)) return; const k = clamp((g.t + d) / g.d), w = 1.25 * g.s * (1 - k * k * 0.75); this.spr('grain', mix(g.px, g.x, alV), mix(g.py, g.y, alV), w, w, GR); });
    for (const e of this.fx) {
      if (e.t < 0) continue; const k = clamp((e.t + d) / e.d), o = 1 - Math.pow(1 - k, 2.6);
      if (e.k === 'glint') { const q = this.calm ? 0.3 : 1, w = 38 * e.s * (0.45 + o * 0.6) * (this.calm ? 0.7 : 1); this.spr('dot', e.x, e.y, w * 1.1, w * 1.1, { add: 1, alpha: (1 - k) * 0.8 * q }); this.spr('glint', e.x, e.y, w, w, { alpha: (1 - k * k) * q }); }     // reduced motion: a soft mark, not a flash
      else if (e.k === 'snap') { const gap = 9 * (1 - sst(0, 0.42, k)) + 0.6, al = 1 - sst(0.45, 1, k), p = this.M.parts.fang; for (const s of [-1, 1]) { const n = grid(1, 1, (u, v, V, k) => { V[k] = e.x + e.dir * 20 * (u - 0.5); V[k + 1] = e.y + s * (gap + 7 * (1 - v)); this.uv(p, u * p.W, v * p.H, V, k); }); this.o.tint = this.o.cast = undefined; this.o.flash = 0; this.o.alpha = al; R.mesh('fox', V.subarray(0, n[0]), I.subarray(0, n[1]), n[1], this.o, 1, 1); } }
      else if (e.k === 'puff') { const w = 24 * e.s * (0.5 + 0.7 * o), h = w * 0.58 * (1 - k * 0.35); this.spr('puff', e.x + (e.dir || 0) * 10 * o, e.y - h * 0.42, w, h, { alpha: (1 - k) * 0.85 }); }
      else if (e.k === 'burst') { const h = 30 * Math.sin(Math.PI * Math.pow(clamp(k * 0.94 + 0.06), 0.62)); for (const [w, q, al] of [[50, 1, 0.75], [34, 0.8, 1]]) this.spr('splash', e.x, e.y + 1.5 - h * q * 0.5, w * (0.62 + 0.5 * o), h * q, { alpha: al * (1 - sst(0.6, 1, k)) }); this.spr('puff', e.x - 15 * o, e.y - 4, 26 * o + 6, 13 * (1 - k * 0.4), { alpha: (1 - k) * 0.7 }); this.spr('puff', e.x + 16 * o, e.y - 4, 26 * o + 6, 13 * (1 - k * 0.4), { alpha: (1 - k) * 0.7 }); }
    }
  }
}
const SHUT = new Set(['sly', 'blink', 'wide']);
const TAIL = { up: [-2.35, -2.3, -2.1, -1.75, -1.3, -0.85, -0.5, -0.3], run: [-1.95, -1.85, -1.72, -1.62, -1.55, -1.5, -1.42, -1.3], dry: [-1.15, -0.8, -0.62, -0.9, -1.1, -1.2, -1.3, -1.35], curl: [-0.5, 0.35, 1.0, 1.5, 1.6, 1.6, 1.6, 1.6] }, LIMU = [-3.0, 0.35], LIMC = [-3.0, 1.9];
const TQ = new Uint16Array([0, 1, 3, 0, 3, 2]), ENDS = { captured: SNARE.d, crumbled: 0.95 }, DROP = { alpha: 0.32 }, GR = { alpha: 1 }, COLD = [0.62, 0.86, 1.6], HAUNCH = { drop: [-0.4, 0.8] }, CHESTL = { drop: [-0.5, 0.5] }, RUFF = { drop: [-0.5, 0.9] }, HDROP = { drop: [-0.7, 1.4] }, EARF = { tint: [0.86, 0.8, 0.92] };
export { PA, PT, ENDS, clamp, mix, sst };      // the only line that is not the lab's (lab/integrate/fox/tools/sync-fox.mjs): js/quick.js builds on these
