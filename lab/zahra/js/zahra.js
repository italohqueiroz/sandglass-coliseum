// Zahra in play: painted parts on a bending skeleton. Reads the simulation, never writes to it.
import { Chain } from './chain.js';
const K = 0.74, TAU = Math.PI * 2;                       // figure units (100 tall) to world units
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

// staff angles are written so that every change between them swings through the front or below, never across her face
/* ---------- poses. x forward, y down, feet on y = 0; angles in radians, + turns clockwise when she faces right ---------- */
// channels: pelvis x, y | torso lean, curl | head x, y, roll, pitch | near foot x, y, turn | far foot | near wrist from its shoulder | far wrist | staff angle | squash | shoulder twist | which hand holds the staff, 0 near .. 1 far | how far the staff has slid down through the hand
const N = 23, C = { px: 0, py: 1, lean: 2, curl: 3, hx: 4, hy: 5, hr: 6, hp: 7, nfx: 8, nfy: 9, nfr: 10, ffx: 11, ffy: 12, ffr: 13, nhx: 14, nhy: 15, fhx: 16, fhy: 17, st: 18, sq: 19, tw: 20, hold: 21, slide: 22 };
const POSE = {
  idle:   [-3.4, 1.5, -0.055, 0.13,  0.9, 0, -0.13, 0.15,   -6.6, 0, 0,        9.6, 0, -0.03,     -2.2, 11.4,   14.2, 11.2,   0.15, 1, -0.05, 1, 13.4],   // weight on the back leg, hand on the hip, the staff planted at arm's length: the portrait's stance
  antic:  [0.5, 10.5, 0.42, 0.1,    1.5, 1, 0.05, -0.12,   -7, 0, 0.12,       5.5, 0, 0,         -7, 13.5,     -9, 13,      4.38, 0.9, 0],
  rise:   [1.0, -2.0, 0.1, -0.12,   0.4, -1, -0.06, 0.3,    7.5, -15, 0.55,   -7.5, 4.5, 1.15,   -9, 12.5,     14.5, -9.5,  3.83, 1.06, 0],
  apex:   [0, -1.0, 0.02, 0.06,     0.6, 0, 0.02, 0.06,     8, -12.5, 0.2,    -11, -11, 1.05,    13.5, 4.5,    16.5, -1.5,  1.22, 1, 0, 0, -5],
  fall:   [-0.6, 0, -0.1, 0.12,     1.4, 0, 0.08, -0.12,    7.5, -4.5, -0.3,  -7, -8, 0.55,      14, 1.5,      16, -7,      1.84, 1.04, 0, 0, -10],
  land:   [0, 13.5, 0.5, 0.12,      2.2, 1.2, 0.02, -0.08,  -11.5, 0, 0,      10.5, 0, 0,        10, 13,       7, 17,       1.28, 0.88, 0],
  skid:   [-3, 5, -0.3, 0.1,        -0.5, 0, 0.02, 0.0,     12, 0, -0.18,     -1, 0, 0.1,        11, 10,       -9, 11,      1.0, 0.98, 0],
  hurt:   [-3, 0, -0.55, -0.14,     -2, 0.6, -0.26, -0.02,  9, -6, -0.55,     13, -12, -0.7,     12, 1,        14, -5,      1.74, 1, 0, 0, -10],
};
for (const k in POSE) while (POSE[k].length < N) POSE[k].push(0);
const RUN = { foot: [[16.5, -0.6, -0.34], [3, 0, 0], [-13.5, -2.2, 0.62], [-17, -13.5, 1.5], [-3.5, -14.5, 0.95], [13.5, -8.5, -0.2]], py: [1.2, 3.6, -1.6], lean: [0.25, 0.3, 0.2], len: 74 };
const loop = (L, t) => { const n = L.length, f = (t - Math.floor(t)) * n, i = f | 0, k = f - i, g = j => L[(i + j + n) % n], a = g(-1), b = g(0), c = g(1), d = g(2), q = (p0, p1, p2, p3) => 0.5 * (2 * p1 + (p2 - p0) * k + (2 * p0 - 5 * p1 + 4 * p2 - p3) * k * k + (3 * p1 - p0 - 3 * p2 + p3) * k * k * k); return Array.isArray(b) ? b.map((_, m) => q(a[m], b[m], c[m], d[m])) : q(a, b, c, d); };
function runPose(o, ph) {
  const n = loop(RUN.foot, ph), f = loop(RUN.foot, ph + 0.5), s = Math.sin(ph * TAU + 0.5), c = Math.cos(ph * 2 * TAU);
  const v = [1.5, loop(RUN.py, ph * 2), loop(RUN.lean, ph * 2), -0.04, 2.4, -0.4 + 1.1 * Math.cos(ph * 2 * TAU - 0.9), 0.03 + 0.05 * Math.cos(ph * 2 * TAU - 1.2), 0.02, n[0], Math.min(0, n[1]), n[2], f[0], Math.min(0, f[1]), f[2], 6.0 - 6.5 * s, 12.6 + 1.6 * c - 2.2 * Math.max(0, -s), 2 + 13 * s, 12.5 - 4.5 * Math.abs(s), 1.34 + 0.15 * s, 1, 0.24 * s, 0, 0];     // shoulders turn against the hips
  for (let i = 0; i < N; i++) o[i] = v[i];
}
// the strike: a wind-up that is already moving on the first frame, one whole turn of the staff, a held follow-through. k runs 0..1.45, 1 is when the game's swing ends
function strikePose(o, k, legs) {
  const w = sst(0, 0.16, k) * (1 - sst(0.16, 0.42, k)), g = sst(0.14, 0.62, k), e = sst(1.0, 1.45, k);
  const v = [-2.5 * w + 6 * g, 2 + 4.5 * g, -0.2 * w + 0.42 * g, 0.05, 2.5 * g, 0, 0.06 * g, -0.03, -7 - 5 * g, 0, 0.3 * g, 5.6 + 8.5 * g, 0, 0,
    mix(-10, 15.5, g), mix(-3, 5, g) + 5 * Math.sin(g * Math.PI), 4 - 12 * g, 10, 0.78, 1 + 0.05 * w - 0.03 * g, 0.3 * g - 0.25 * w, 0, 0];
  for (let i = 0; i < N; i++) if (i !== C.st) v[i] = mix(v[i], POSE.idle[i], e);     // the recovery ends in whatever the idle stance is
  for (let i = 0; i < N; i++) if (legs || (i !== C.py && i !== C.px && !(i >= C.nfx && i <= C.ffr))) o[i] = v[i];
}
const spinAt = k => -1.5 * sst(0, 0.15, k) + (1.5 + TAU) * (k < 0.15 ? 0 : 1 - Math.pow(1 - clamp((k - 0.15) / 0.95), 2.4));

/* ---------- geometry ---------- */
const V = new Float32Array(4 * 400), I = new Uint16Array(6 * 400);
function grid(nx, ny, put) { let k = 0, n = 0; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { put(i / nx, j / ny, V, k); k += 4; } for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; I[n++] = a; I[n++] = a + 1; I[n++] = a + nx + 2; I[n++] = a; I[n++] = a + nx + 2; I[n++] = a + nx + 1; } return [k, n]; }
// smooth path through a few points, sampled by share of its length; past the ends it carries straight on
class Path {
  constructor() { this.x = new Float64Array(33); this.y = new Float64Array(33); this.l = new Float64Array(33); this.n = 0; }
  limb(ax, ay, bx, by, cx, cy, r = 0.42) {                // two bones with a rounded joint
    const m = 22; this.n = m; for (let i = 0; i <= m; i++) { const t = i / m * 2; let x, y; const e0 = 1 - r, e1 = 1 + r; if (t <= e0) { x = mix(ax, bx, t); y = mix(ay, by, t); } else if (t >= e1) { x = mix(bx, cx, t - 1); y = mix(by, cy, t - 1); } else { const q = (t - e0) / (2 * r), p0x = mix(ax, bx, e0), p0y = mix(ay, by, e0), p2x = mix(bx, cx, r), p2y = mix(by, cy, r); x = (1 - q) * (1 - q) * p0x + 2 * q * (1 - q) * bx + q * q * p2x; y = (1 - q) * (1 - q) * p0y + 2 * q * (1 - q) * by + q * q * p2y; } this.x[i] = x; this.y[i] = y; } return this.meas(); }
  pts(P, n) {                                             // Catmull-Rom through n points in a flat array
    const m = Math.min(32, (n - 1) * 4); this.n = m; for (let i = 0; i <= m; i++) { const f = i / m * (n - 1), a = Math.min(n - 2, f | 0), k = f - a, g = (j, d) => P[clamp(a + j, 0, n - 1) * 2 + d], q = d => { const p0 = g(-1, d), p1 = g(0, d), p2 = g(1, d), p3 = g(2, d); return 0.5 * (2 * p1 + (p2 - p0) * k + (2 * p0 - 5 * p1 + 4 * p2 - p3) * k * k + (3 * p1 - p0 - 3 * p2 + p3) * k * k * k); }; this.x[i] = q(0); this.y[i] = q(1); } return this.meas(); }
  meas() { this.l[0] = 0; for (let i = 1; i <= this.n; i++) this.l[i] = this.l[i - 1] + Math.hypot(this.x[i] - this.x[i - 1], this.y[i] - this.y[i - 1]); this.len = this.l[this.n] || 1e-6; return this; }
  at(s, o) {                                              // s in 0..1 of the length
    const n = this.n, L = s * this.len; let i = 1; while (i < n && this.l[i] < L) i++; const d = this.l[i] - this.l[i - 1] || 1e-6, k = s < 0 || s > 1 ? (L - this.l[i - 1]) / d : clamp((L - this.l[i - 1]) / d); o.x = mix(this.x[i - 1], this.x[i], k); o.y = mix(this.y[i - 1], this.y[i], k);
    const a = Math.max(0, i - 2), b = Math.min(n, i + 1); let tx = this.x[b] - this.x[a], ty = this.y[b] - this.y[a]; const l = Math.hypot(tx, ty) || 1; o.tx = tx / l; o.ty = ty / l; return o; }
}
const PA = new Path(), PT = { x: 0, y: 0, tx: 0, ty: 0 };
function ik(ax, ay, bx, by, l1, l2, s, o) {               // joint of two bones reaching from a to b; s picks the side it bends to
  let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1e-6; const m = l1 + l2 - 0.15, lo = Math.abs(l1 - l2) + 0.5; if (d > m) { bx = ax + dx / d * m; by = ay + dy / d * m; dx = bx - ax; dy = by - ay; d = m; } else if (d < lo) { dx *= lo / d; dy *= lo / d; bx = ax + dx; by = ay + dy; d = lo; }
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)) * s; o.jx = ax + dx / d * a - dy / d * h; o.jy = ay + dy / d * a + dx / d * h; o.x = bx; o.y = by; return o;
}

export async function createFigure(Q) {
  const [M, img] = await Promise.all([fetch(new URL('../art/atlas.json', import.meta.url)).then(r => r.json()), new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = new URL('../art/atlas.webp', import.meta.url); })]);
  return new Zahra(M, img);
}
export class Zahra {
  constructor(M, img) {
    this.M = M; this.img = img; this.S = M.S; this.t = 0; this.P = new Float64Array(N); this.pP = new Float64Array(N); this.tmp = new Float64Array(N); this.state = 'idle';
    this.w = { idle: 1, run: 0, antic: 0, rise: 0, apex: 0, fall: 0, land: 0, skid: 0, hurt: 0 }; this.phase = 0; this.face = 1; this.pFace = 1; this.spin = 0; this.pSpin = 0; this.strikeK = 9; this.landT = 9; this.jumpT = 9; this.airT = 0; this.landV = 0; this.calm = false; this.wind = 1;
    this.blink = 2.2; this.mood = 0; this.idleT = 0; this.gl = 0; this.parts = [];
    // hair and cloth. Lengths in world units; rest angles for facing right, from straight down, minus is behind her
    const k = K; this.ch = {
      braid: new Chain({ n: 7, len: 57 * k, taper: 0.1, freq: [4.5, 3.5], damp: 0.255, drag: 0.48, trail: 1.42, inertia: 0.047, couple: 0.62, rest: [-1.12, -0.66, -0.34, -0.14, 0.0, 0.1, 0.16], limit: [-2.1, 0.62] }),
      capeB: new Chain({ n: 6, len: 45 * k, freq: [3.4, 2.4], damp: 0.34, drag: 1.0, trail: 1.5, inertia: 0.026, couple: 0.6, rest: [-0.5, -0.36, -0.28, -0.24, -0.2, -0.2], limit: [-2.2, 0.35] }),
      capeF: new Chain({ n: 6, len: 40 * k, freq: [3.8, 2.7], damp: 0.34, drag: 1.0, trail: 1.3, inertia: 0.024, couple: 0.6, rest: [-0.06, -0.04, -0.03, -0.02, 0, 0], limit: [-2.0, 0.5] }),
      sash0: new Chain({ n: 5, len: 27 * k, freq: [4.6, 3.0], damp: 0.24, drag: 0.8, trail: 1.8, inertia: 0.034, couple: 0.55, rest: [-0.18, -0.12, -0.05, 0.02, 0.08], limit: [-2.3, 1.2] }),
      sash1: new Chain({ n: 5, len: 21 * k, freq: [5.4, 3.6], damp: 0.24, drag: 0.8, trail: 1.6, inertia: 0.032, couple: 0.55, rest: [0.12, 0.08, 0.04, 0, -0.04], limit: [-2.3, 1.2] }),
      tail: new Chain({ n: 4, len: 32 * k, freq: [4.6, 3.4], damp: 0.34, drag: 1.5, inertia: 0.022, couple: 0.5, rest: [0, 0, 0, 0], limit: [-1.7, 0.5] }),
      flap: new Chain({ n: 3, len: 24 * k, freq: [6, 4.4], damp: 0.34, drag: 1.1, inertia: 0.02, couple: 0.5, rest: [0, 0, 0], limit: [-0.9, 0.9] }),
      lock: new Chain({ n: 4, len: 40 * k, freq: [7, 5], damp: 0.28, drag: 0.8, inertia: 0.02, couple: 0.45, rest: [0, 0, 0, 0], limit: [-1.3, 0.8] }),
    };
    this.trail = [0, 1].map(i => ({ th: i * 2.4, p: [], h: null })); this.give = 0; this.giveV = 0; this.pvx = 0; this.fx = []; this.J = { n: {}, f: {} };
  }
  upload(R) { R.texture('zahra', this.img); }
  reset(S) { this.P.set(POSE.idle); this.pP.set(this.P); const f = S.f; this.x = f.x; this.y = f.y; this.roots(this.P, f.x, f.y, f.dir, this.face = this.pFace = f.dir); for (const k in this.ch) { const c = this.ch[k]; c.setRest(f.dir); c.place(this.rt[k][0], this.rt[k][1]); } }
  event(e, S) {
    const f = S.f;
    if (e.k === 'teleport') { for (const k in this.ch) this.ch[k].shift(e.dx, e.dy); for (const t of this.trail) { for (const p of t.p) { p[0] += e.dx; p[1] += e.dy; } if (t.h) { t.h.x += e.dx; t.h.y += e.dy; } } this.x += e.dx; this.y += e.dy; this.fx.push({ k: 'ring', x: f.x, y: f.y - 26, t: 0, d: 0.35 }); }
    if (e.k === 'jump' || e.k === 'hop') { this.jumpT = 0; this.w.antic = Math.max(this.w.antic, 0.85); this.fx.push({ k: 'puff', x: f.x, y: f.y, t: 0, d: 0.34, s: 1 }); }
    if (e.k === 'land') { this.landT = 0; this.landV = clamp(e.v / 640, 0.35, 1.15); this.fx.push({ k: 'puff', x: f.x, y: f.y, t: 0, d: 0.36, s: 0.7 + this.landV * 0.6 }); }
    if (e.k === 'strike') { this.strikeK = 0; this.spin = this.pSpin = 0; }
    if (e.k === 'hit') this.fx.push({ k: 'glint', x: e.x, y: e.y, t: 0, d: 0.2 });
    if (e.k === 'hurt') this.fx.push({ k: 'glint', x: f.x, y: f.y - 34, t: 0, d: 0.22 });
  }
  /* one visual step, always 1/60 s */
  step(S) {
    const dt = 1 / 60, f = S.f, dir = f.dir, w = this.w, sp = f.vx / S.T.speed, v = Math.abs(sp); this.t += dt; this.calm = S.calm;
    this.pP.set(this.P); this.pFace = this.face; this.pSpin = this.spin; this.px = this.x; this.py = this.y; this.x = f.x; this.y = f.y;
    this.landT += dt; this.jumpT += dt; this.airT = f.grounded ? 0 : this.airT + dt;
    this.phase += Math.abs(f.vx) * dt / (RUN.len * K); if (v < 0.02) this.phase = 0.9;                                   // steps are paid for in distance, so feet do not slide
    // which pose wants to be shown
    let s = 'idle'; if (f.stun > 0) s = 'hurt'; else if (!f.grounded) s = this.jumpT < 0.05 ? 'antic' : f.vy < -170 ? 'rise' : f.vy < 190 ? 'apex' : 'fall'; else if (this.landT < 0.05 + 0.07 * this.landV && v < 0.7) s = 'land'; else if (f.turning || (v > 0.3 && Math.sign(f.vx) !== dir)) s = 'skid'; else if (v > 0.08) s = 'run';
    this.state = s; const quick = { antic: 0.012, land: 0.016, hurt: 0.018, skid: 0.03, run: 0.04, rise: 0.045, apex: 0.075, fall: 0.075, idle: 0.062 }[s]; let sum = 0;
    for (const k in w) { w[k] += ((k === s ? 1 : 0) - w[k]) * (1 - Math.exp(-dt / quick)); sum += w[k]; }
    const P = this.P, T = this.tmp; P.fill(0);
    for (const k in w) { if (w[k] < 0.002) continue; if (k === 'run') { runPose(T, this.phase); const g = mix(0.45, 1, clamp(v)); for (const i of [C.nfx, C.ffx]) T[i] *= g; } else { const Z = POSE[k]; for (let i = 0; i < N; i++) T[i] = Z[i]; } for (let i = 0; i < N; i++) P[i] += T[i] * w[k] / sum; }
    { const a = this.t * 2.3, i = w.idle / sum; P[C.py] += Math.sin(a) * 0.55 * i; P[C.hy] += Math.sin(a - 0.6) * 0.35 * i; P[C.nhy] += Math.sin(a - 0.4) * 0.5 * i; P[C.lean] += Math.sin(a * 0.5) * 0.012 * i; P[C.st] += Math.sin(a - 0.8) * 0.02 * i; P[C.hr] += Math.sin(a * 0.5 + 1) * 0.012 * i; }
    if (!f.grounded) { P[C.hp] += clamp(-f.vy / 2600, -0.2, 0.16); P[C.sq] += clamp(Math.abs(f.vy) / 9000, 0, 0.05); }
    // the body has weight of its own: a hard stop throws it forward, it comes back, passes and settles, a beat ahead of the braid
    { const dv = clamp((f.vx - this.pvx) * dir, -120, 120); this.pvx = f.vx; if (f.grounded && !f.turning) this.giveV -= dv * (dv < 0 ? 0.017 : 0.006); this.giveV += (-this.give * 210 - this.giveV * 11.5) * dt; this.give = clamp(this.give + this.giveV * dt, -0.2, 0.26); const g = this.give * (1 - w.hurt / sum); P[C.lean] += g; P[C.px] += g * 9; P[C.py] += Math.abs(g) * 7; P[C.hr] += g * 0.45 + this.giveV * 0.02; }
    // strike over whatever the legs are doing
    if (this.strikeK < 1.45) { this.strikeK += dt / Math.max(0.1, f.swingDur || 0.18); const k = this.strikeK, g = sst(0, 0.06, k) * (1 - sst(1.1, 1.45, k)); T.set(P); strikePose(T, k, f.grounded && v < 0.3); for (let i = 0; i < N; i++) P[i] += (T[i] - P[i]) * g; this.spin = spinAt(Math.min(k, 1.15)); if (k >= 1.45) this.spin = this.pSpin = 0; else if (k > 1.15) { this.spin = this.pSpin = TAU; } } else this.spin = 0;
    // turning: the head leads through the front view, the body follows
    this.face += clamp(dir - this.face, -0.36, 0.36);
    // face: acted by what is happening
    this.idleT = s === 'idle' ? this.idleT + dt : 0; this.blink -= dt; if (this.blink < -0.1) this.blink = 1.6 + ((Math.sin(this.t * 91.7) + 1) * 1.5);
    let ex = 'smile'; if (s === 'hurt') ex = 'pain'; else if (this.strikeK < 1.2) ex = 'focus'; else if (s === 'land' && this.landV > 0.9) ex = 'blink'; else if (s === 'apex' || s === 'rise') ex = 'joy'; else if (s === 'fall' && f.vy > 700) ex = 'startle'; else if (this.idleT > 5 && this.idleT % 9 < 2.4) ex = 'scorn'; if (ex === 'smile' && this.blink < 0) ex = 'blink'; if (this.force) ex = this.force; this.ex = ex;
    /* chains */
    const d = Math.sign(this.face) || dir, gust = this.wind * (this.calm ? 0.35 : 1), g1 = Math.sin(this.t * 1.7) * 0.6 + Math.sin(this.t * 2.9 + 1) * 0.4; this.roots(P, f.x, f.y, dir, this.face);
    const air = { x: -d * 7 * gust * (0.6 + 0.6 * g1), y: 0 }, H = this.hitters(f, d), q = this.ch, br = i => gust * 0.03 * Math.sin(this.t * 2.3 - i * 0.7) * d;
    for (const k in q) { const c = q[k], lim = c.lim0 || (c.lim0 = c.limit); c.limit = d > 0 ? lim0(lim) : [-lim[1], -lim[0]]; c.setRest(d, br); c.step(this.rt[k][0], this.rt[k][1], air, k === 'braid' ? H : null); }
    /* her wind: two ribbons that orbit her and are pulled out by her movement */
    for (const [i, t] of this.trail.entries()) { t.th += dt * (4.2 + v * 6.5 + (f.grounded ? 0 : 3)) * (i ? -1 : 1); const r = 25 - i * 5, y = i ? -38 : -10; this.blow(t, f.x + Math.cos(t.th) * r, f.y + y + Math.sin(t.th) * (5 + v * 5) + Math.sin(t.th * 0.5 + i) * 5, Math.sin(t.th), f.grounded ? f.y - 3 : 1e9, this.landT < 0.3 ? 20 : 66, f.vx * 0.45, f.grounded ? 0 : f.vy * 0.7); }
    this.energy = (this.energy || 0) + ((s === 'idle' ? 0.42 : 1) - (this.energy || 0)) * 0.12;
    for (const e of this.fx) e.t += dt; this.fx = this.fx.filter(e => e.t < e.d);
  }
  // wind has inertia: its head is a weight on a spring, so a turn of hers is a wide bend of the ribbon and never a corner. It is also short: a long fall must not draw a wire
  blow(t, x, y, z, floor, cap, bx, by) {              // bx, by: how much of her own speed the air already carries, so the ribbon stays with her in a jump
    const h = t.h || (t.h = { x, y, vx: 0, vy: 0, bx: 0, by: 0 }), dt = 1 / 60, k = 260, c = 27; bx = h.bx += (bx - h.bx) * 0.16; by = h.by += (by - h.by) * 0.2; h.vx += ((x - h.x) * k - (h.vx - bx) * c) * dt; h.vy += ((y - h.y) * k - (h.vy - by) * c) * dt; h.x += h.vx * dt; h.y = Math.min(floor, h.y + h.vy * dt);
    const q = t.p; q.push([h.x, h.y, z]); let len = 0, i = q.length - 1; for (; i > 0; i--) { len += Math.hypot(q[i][0] - q[i - 1][0], (q[i][1] - q[i - 1][1]) * 1.9); if (len > cap) break; } if (i > 0) q.splice(0, Math.min(i, cap < 60 ? 3 : i)); if (q.length > 24) q.shift();
    const m = q.length; for (let r = 0; r < 5; r++) for (let j = 1; j < m - 1; j++) { q[j][0] += (q[j - 1][0] + q[j + 1][0] - 2 * q[j][0]) * 0.3; q[j][1] = Math.min(floor, q[j][1] + (q[j - 1][1] + q[j + 1][1] - 2 * q[j][1]) * 0.3); }
  }
  hitters(f, d) { return [{ x: f.x + d * 1.5 * K, y: f.y - 47 * K, r: 8.5 * K }, { x: f.x + d * 0.5 * K, y: f.y - 34 * K, r: 9 * K }]; }   // her back and hip; the braid is painted behind the head, so it can never cross the face
  /* where everything hangs from, for a set of channels */
  roots(P, x, y, dir, face) {
    const s = this.skel(P), W = (a, b) => [x + a * face * s.kx, y + b * s.ky], h = (a, b) => { const c = Math.cos(s.ha), q = Math.sin(s.ha); return W(s.hx + a * c - b * q, s.hy + a * q + b * c); }, c = (a, b) => { const q = Math.cos(s.ta), r = Math.sin(s.ta); return W(s.cx + a * q - b * r, s.cy + a * r + b * q); }, w = (a, b) => { const q = Math.cos(s.wa), r = Math.sin(s.wa); return W(s.wx + a * q - b * r, s.wy + a * r + b * q); };
    return this.rt = { braid: h(-14.4, -11.2), capeB: c(-6.8, -4.2), capeF: c(3.6, -5.2), sash0: w(-5.2, 0.8), sash1: w(-3.8, 0.4), tail: w(-0.5, 0), flap: w(1, 0), lock: h(-13.6, -26) };
  }
  skel(P) {                                               // figure units, facing right
    const sq = P[C.sq], ky = K * sq, kx = K / Math.sqrt(sq), px = P[C.px], py = -38 + P[C.py], ta = P[C.lean], wa = ta * 0.55, ca = ta + P[C.curl];
    const wx = px + Math.sin(wa) * 6.5, wy = py - Math.cos(wa) * 6.5, cx = wx + Math.sin(ta) * 8.6, cy = wy - Math.cos(ta) * 8.6, nx = cx + Math.sin(ca) * 7.4, ny = cy - Math.cos(ca) * 7.4;
    return { kx, ky, px, py, wx, wy, wa, cx, cy, ta: ta * 0.8 + ca * 0.2, nx, ny, hx: nx + P[C.hx], hy: ny + 0.4 + P[C.hy], ha: P[C.hr] + ta * 0.32 };
  }
  /* ---------- drawing ---------- */
  draw(R, S, x, y, al, alV, UI) {
    const P = this.dP || (this.dP = new Float64Array(N)); for (let i = 0; i < N; i++) P[i] = mix(this.pP[i], this.P[i], alV); const f = S.f;
    let face = mix(this.pFace, this.face, alV); const fr = Math.abs(face) < 0.62; { const q = Math.abs(face), g = Math.sign(face) || f.dir; this.HF = g * mix(0.86, 1, q); face = g * Math.max(0.5, q); } const spin = mix(this.pSpin, this.spin, alV);
    this.R = R; this.X = x; this.Y = y; this.F = face; const s = this.s = this.skel(P), rt = this.roots(P, x, y, f.dir, face); this.UI = UI;
    this.ribbons(R, 0);
    const box = [x - 88, y - 122, 176, 150]; R.beginFigure(...box);
    const ch = {}; for (const k in this.ch) { const c = this.ch[k]; ch[k] = c.sample(alV, rt[k][0], rt[k][1]); }
    // joints
    const J = this.J, sh = (o, a) => { const c = Math.cos(s.ta), q = Math.sin(s.ta); o.sx = s.cx + a * c + 3.4 * q; o.sy = s.cy + a * q - 3.4 * c; };
    sh(J.n, -5.4 + P[C.tw] * 11); sh(J.f, 5.6 - P[C.tw] * 11); ik(J.n.sx, J.n.sy, J.n.sx + P[C.nhx], J.n.sy + P[C.nhy], 9.6, 8.8, 1, J.n); ik(J.f.sx, J.f.sy, J.f.sx + P[C.fhx], J.f.sy + P[C.fhy], 9.6, 8.8, 1, J.f);     // elbows point back and down, as elbows do
    const L = this.L || (this.L = { n: {}, f: {} }); L.n.sx = s.px - 2.7; L.f.sx = s.px + 2.7; L.n.sy = L.f.sy = s.py + 0.4; ik(L.n.sx, L.n.sy, P[C.nfx], -5.4 + P[C.nfy], 17.1, 15.1, -1, L.n); ik(L.f.sx, L.f.sy, P[C.ffx], -5.4 + P[C.ffy], 17.1, 15.1, -1, L.f);
    const staffA = P[C.st] + spin, behind = this.strikeK < 1.15 && spin > 0.9 && spin < 5.95;      // while it whirls, the staff passes behind her head: it never crosses her face
    this.cloth('cape', ch.capeB, ch.capeF);
    this.strip('braid', ch.braid, 8, 0, 57, 14);
    this.sway('tail', ch.tail, this.ch.tail, s.wx, s.wy, 0, -44.5, s.wa, 3, 6);
    const far = P[C.hold] > 0.5; this.limb('arm_f', J.f, SHADE); if (!far) this.hand('f', J.f, this.w.rise + this.w.fall + this.w.hurt + this.w.apex > 0.5 ? 'hand_fan' : 'hand_open');
    this.limb('leg_f', L.f, SHADE); this.boot('boot_f', L.f, P[C.ffr], SHADE); this.limb('leg_n', L.n); this.boot('boot_n', L.n, P[C.nfr]);
    this.torso(s); this.sway('flap', ch.flap, this.ch.flap, s.wx, s.wy, 0, -44.5, s.wa, 3, 5, Math.max(L.n.jx, L.f.jx) - s.px);
    this.strip('sash1', ch.sash1, 6, 0, 21, 6); this.strip('sash0', ch.sash0, 6, 0, 27, 7);
    const at = h => { const fa = Math.atan2(h.y - h.jy, h.x - h.jx); return [h.x + Math.cos(fa) * 3.2, h.y + Math.sin(fa) * 3.2]; }, gn = at(J.n), gf = at(J.f), hk = sst(0, 1, P[C.hold]), gx = mix(gn[0], gf[0], hk), gy = mix(gn[1], gf[1], hk), staff = () => this.staff(gx, gy, staffA, (this.spin - this.pSpin), P[C.slide]); this.grip = [gx, gy, staffA]; if (behind) staff();
    this.head(P, s, fr); if (!fr) this.sway('lock', ch.lock, this.ch.lock, s.hx, s.hy, 0, -60, s.ha, 2, 6);
    // the weapon hangs on a hand slot: anything painted with its grip at (0, 2) fits
    if (!behind) staff(); if (far) this.hand('f', J.f, 'hand_grip');
    this.limb('arm_n', J.n); this.hand('n', J.n, 'hand_grip');
    const blinkInv = f.inv > 0 && f.stun <= 0 && Math.sin(this.t * 50) > 0 ? 0.55 : 1;
    R.endFigure({ glow: 0.25 + 0.5 * (this.energy || 0), alpha: blinkInv });
    if (this.strikeK < 1.25 && !this.plain) this.arc(R, gx, gy, staffA, spin);
    this.ribbons(R, 1); this.effects(R, alV);
    { const g = this.starAt; if (g && !this.plain) { const k = 0.32 + 0.12 * Math.sin(this.t * 3); this.spr('dot', g[0], g[1], 15, { add: 1, alpha: k }); } }
    if (UI && UI.mesh) this.mesh(R);
  }
  W(a, b, V, k) { V[k] = this.X + a * this.F * this.s.kx; V[k + 1] = this.Y + b * this.s.ky; }
  uv(p, tx, ty, V, k) { const A = this.M.A; V[k + 2] = (p.x + clamp(tx, 0.5, p.W - 0.5)) / A; V[k + 3] = (p.y + clamp(ty, 0.5, p.H - 0.5)) / A; }
  put(n, o) { this.R.mesh('zahra', V.subarray(0, n[0]), I.subarray(0, n[1]), n[1], o); if (this.UI && this.UI.mesh) this.parts.push([V.slice(0, n[0]), I.slice(0, n[1])]); }
  limb(name, j, o) { const p = this.M.parts[name]; PA.limb(j.sx, j.sy, j.jx, j.jy, j.x, j.y); this.put(grid(3, 12, (u, v, V, k) => { const ty = v * p.H, tx = u * p.W, s = (ty - p.a0 - p.oy) / (p.a1 - p.a0); PA.at(s, PT); const q = (tx - p.ax - p.ox) / this.S; this.W(PT.x + PT.ty * q, PT.y - PT.tx * q, V, k); this.uv(p, tx, ty, V, k); }), o); }
  boot(name, j, turn, o) {                                   // the shaft follows the shin, the foot follows the ground, and the ankle bends between them
    const p = this.M.parts[name], sa = Math.atan2(j.y - j.jy, j.x - j.jx) - Math.PI / 2; this.put(grid(4, 6, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, dx = (tx - p.ox - p.ax) / this.S, dy = (ty - p.oy - p.ay) / this.S, w = sst(-4.5, 1.2, dy), toe = sst(3, 9, dx) * (turn > 0.15 ? Math.min(0.5, turn - 0.15) : 0), a = mix(sa, turn, w) - toe * w, c = Math.cos(a), q = Math.sin(a); this.W(j.x + dx * c - dy * q, j.y + dx * q + dy * c, V, k); this.uv(p, tx, ty, V, k); }), o); }
  hand(side, j, name) { const p = this.M.parts[name], fa = Math.atan2(j.y - j.jy, j.x - j.jx), a = name === 'hand_grip' ? fa - 0.33 : fa - Math.PI / 2, c = Math.cos(a), q = Math.sin(a); this.put(grid(1, 1, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, dx = (tx - p.ox) / this.S, dy = (ty - p.oy) / this.S; this.W(j.x + dx * c - dy * q, j.y + dx * q + dy * c, V, k); this.uv(p, tx, ty, V, k); }), side === 'f' ? SHADE : undefined); }
  torso(s) { const p = this.M.parts.torso, b = [s.nx, s.ny, s.cx, s.cy, s.wx, s.wy, s.px, s.py]; PA.pts(b, 4); const y0 = -60.4, y1 = -38; this.put(grid(4, 10, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, Y = (ty - p.oy) / this.S, t = (Y - y0) / (y1 - y0); PA.at(t, PT); const q = (tx - p.ox) / this.S; this.W(PT.x + PT.ty * q, PT.y - PT.tx * q, V, k); this.uv(p, tx, ty, V, k); })); }
  head(P, s, front) {
    const hp = P[C.hp], E = this.ex, has = n => this.M.parts[n]; let v = front ? 'front' : hp > 0.19 ? 'up' : hp < -0.15 ? 'down' : 'mid', n = `head_${v}_${E}`;
    if (!has(n)) { const alt = { front: { default: 'smile', focus: 'focus', pain: 'focus' }, up: { default: 'smile', joy: 'joy', focus: 'focus', pain: 'focus' }, down: { default: 'smile', focus: 'focus', startle: 'startle', blink: 'blink', joy: 'startle' } }[v]; n = v === 'mid' ? 'head_mid_smile' : `head_${v}_${alt[E] || alt.default}`; if (v !== 'front' && E === 'pain') { n = 'head_mid_pain'; v = 'mid'; } }
    this.shown = n; const p = has(n), g = p.grid, dp = clamp(hp - { front: 0.02, up: 0.32, down: -0.3, mid: 0.04 }[v], -0.22, 0.22), dy = P[C.tw] * 0.6, c = Math.cos(s.ha), q = Math.sin(s.ha), sy = Math.sin(dy), spi = Math.sin(dp);
    this.put(grid(g.nx - 1, g.ny - 1, (u, w, V, k) => { const tx = u * p.W, ty = w * p.H, z = g.z[Math.round(w * (g.ny - 1)) * g.nx + Math.round(u * (g.nx - 1))]; let a = (tx - p.ox) / this.S + z * sy, b = (ty - p.oy) / this.S + 60 - z * spi; const hx = a * c - b * q; V[k] = this.X + (s.hx * this.F + hx * this.HF) * s.kx; V[k + 1] = this.Y + (s.hy + a * q + b * c) * s.ky; this.uv(p, tx, ty, V, k); }));
    const o = [0, 0]; const a = -8.5, b = -32; o[0] = this.X + (s.hx + a * c - b * q) * this.F * s.kx; o[1] = this.Y + (s.hy + a * q + b * c) * s.ky; this.starAt = front ? null : o;
  }
  // a texture bent along a chain; y0..y1 of the painting run the length of the chain
  strip(name, D, n, y0, y1, rows) { const p = this.M.parts[name], m = this.F < 0 ? -1 : 1, kx = this.s.kx; PA.pts(D, n); this.put(grid(2, rows, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, t = ((ty - p.oy) / this.S - y0) / (y1 - y0); PA.at(t, PT); const q = (tx - p.ox) / this.S * K * m; V[k] = PT.x + PT.ty * q; V[k + 1] = PT.y - PT.tx * q; this.uv(p, tx, ty, V, k); })); }
  // a painting that keeps its own shape and is only pushed by how far its chain is from rest
  sway(name, D, c, ox, oy, x0, y0, ang, nx, ny, knee) {
    const p = this.M.parts[name], n = c.n, co = Math.cos(ang), si = Math.sin(ang), d = this.F < 0 ? -1 : 1, r = this.dev || (this.dev = new Float64Array(24)); let rx = r[0] = D[0], ry = r[1] = D[1]; for (let i = 0; i < n; i++) { const a = c.rest[i] * d; rx += Math.sin(a) * c.L[i]; ry += Math.cos(a) * c.L[i]; r[i * 2 + 2] = rx; r[i * 2 + 3] = ry; }
    const full = c.L.reduce((a, b) => a + b, 0) / K, top = name === 'lock' ? -86 : y0, push = knee > 0 ? clamp((knee - 5) / 9) : 0, seg = i => { const a = Math.atan2(D[i * 2 + 2] - D[i * 2], D[i * 2 + 3] - D[i * 2 + 1]) - c.rest[i] * d; return Math.atan2(Math.sin(a), Math.cos(a)); };
    this.put(grid(nx, ny, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, a = (tx - p.ox) / this.S - x0, Y = (ty - p.oy) / this.S, b = Y - y0; this.W(ox + a * co - b * si, oy + a * si + b * co, V, k); const t = clamp((Y - top) / full) * n, i = Math.min(n - 1, t | 0), q = t - i;
      const px = mix(r[i * 2], r[i * 2 + 2], q), py = mix(r[i * 2 + 1], r[i * 2 + 3], q), g0 = seg(Math.max(0, i - (q < 0.5 ? 1 : 0))), g1 = seg(Math.min(n - 1, i + (q < 0.5 ? 0 : 1))), g = -mix(g0, g1, q < 0.5 ? q + 0.5 : q - 0.5) * sst(0, 0.8, t), cg = Math.cos(g), sg = Math.sin(g), ex = V[k] - px, ey = V[k + 1] - py;     // rows turn with the chain, so cloth swings instead of shearing flat
      V[k] = mix(D[i * 2], D[i * 2 + 2], q) + ex * cg - ey * sg; V[k + 1] = mix(D[i * 2 + 1], D[i * 2 + 3], q) + ex * sg + ey * cg;
      if (push) { const e = push * clamp(b / 22) * clamp(b / 22); V[k] += e * 7 * d * K * (0.4 + 0.6 * u); V[k + 1] -= e * 6 * K; } this.uv(p, tx, ty, V, k); }));
  }
  cloth(name, B, F) {                                     // a sheet hung from the shoulders between two chains; it keeps a real width, so it can fold but never collapse
    const p = this.M.parts[name], m = this.mid || (this.mid = new Float64Array(14)), wd = this.wd || (this.wd = new Float64Array(7)), d = this.F < 0 ? -1 : 1;
    for (let i = 0; i < 7; i++) { m[i * 2] = (B[i * 2] + F[i * 2]) / 2; m[i * 2 + 1] = (B[i * 2 + 1] + F[i * 2 + 1]) / 2; wd[i] = clamp(Math.hypot(F[i * 2] - B[i * 2], F[i * 2 + 1] - B[i * 2 + 1]) / 2, (4.5 + i * 0.75) * K, (7 + i * 1.7) * K); } PA.pts(m, 7);
    const tx0 = F[0] - B[0], ty0 = F[1] - B[1], l0 = Math.hypot(tx0, ty0) || 1;
    this.put(grid(6, 10, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, t = (ty - p.oy) / this.S / 47; PA.at(t, PT); const e = (tx - p.ox) / this.S / mix(10.5, 18, clamp(t)), f = clamp(t) * 6, i = Math.min(5, f | 0), w = mix(wd[i], wd[i + 1], f - i), h = sst(0, 0.3, t), nx = mix(tx0 / l0, PT.ty * d, h), ny = mix(ty0 / l0, -PT.tx * d, h), nl = Math.hypot(nx, ny) || 1; V[k] = PT.x + nx / nl * e * w; V[k + 1] = PT.y + ny / nl * e * w; this.uv(p, tx, ty, V, k); }));
  }
  staff(gx, gy, a, w, slide = 0) { const p = this.M.parts.staff, c = Math.cos(a), q = Math.sin(a), sc = 0.96, bend = clamp(w * 0.0016, -0.004, 0.004) * -1; this.put(grid(1, 10, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, Y = ((ty - p.oy) / this.S - 6) * sc + slide, X = (tx - p.ox) / this.S * sc + Y * Math.abs(Y) * bend; this.W(gx + X * c - Y * q, gy + X * q + Y * c, V, k); this.uv(p, tx, ty, V, k); })); }
  spr(name, x, y, w, o) { const p = this.M.parts[name], A = this.M.A; this.R.quad('zahra', x - w / 2, y - w / 2, w, w, (p.x + 1) / A, (p.y + 1) / A, (p.x + p.W - 1) / A, (p.y + p.H - 1) / A, o); }
  arc(R, gx, gy, a, spin) {                               // the staff's path, painted in her wind
    const p = this.M.parts.arc, k = clamp(this.strikeK / 1.25), from = Math.max(0.0, spin - 2.3), to = Math.min(spin, TAU); if (to - from < 0.08) return; const base = a - spin, fade = 1 - sst(0.62, 1, k);
    const n = grid(16, 2, (u, v, V, kk) => { const t = base + mix(from, to, u), r = mix(53, 18, v); this.W(gx + Math.sin(t) * r, gy - Math.cos(t) * r, V, kk); this.uv(p, u * p.W, v * p.H, V, kk); }); this.R.mesh('zahra', V.subarray(0, n[0]), I.subarray(0, n[1]), n[1], { alpha: fade }); this.R.mesh('zahra', V.subarray(0, n[0]), I.subarray(0, n[1]), n[1], { add: 1, alpha: 0.6 * fade });
  }
  ribbons(R, front) {                                     // only the low ribbon passes in front of her, and only on the ground: her face stays clear
    const e = this.energy || 0; if (e < 0.05) return;
    for (const [i, t] of this.trail.entries()) { const p = this.M.parts['wind' + i], n = t.p.length; if (n < 6) continue; let a = 0; while (a < n - 1) { const s = t.p[a][2] >= 0 ? 1 : 0; let b = a; while (b < n - 1 && (t.p[b][2] >= 0 ? 1 : 0) === s) b++; if ((s && !i && this.airT <= 0 && this.landT > 0.42 ? 1 : 0) === front && b - a > 1) this.wisp(R, t.p, a, b, n, p, (i ? 3.0 : 3.9), 0.85 * e); a = Math.max(b, a + 1); } }
  }
  wisp(R, T, a, b, n, p, w, al) { let len = 0; for (let i = 1; i < n; i++) len += Math.hypot(T[i][0] - T[i - 1][0], T[i][1] - T[i - 1][1]); w *= clamp(len / 40); const m = Math.min(24, b - a), g = grid(m, 1, (u, v, V, k) => { const f = a + u * (b - a), i = Math.min(n - 2, f | 0), q = f - i, x = mix(T[i][0], T[i + 1][0], q), y = mix(T[i][1], T[i + 1][1], q), j = Math.max(0, i - 1), l = Math.min(n - 1, i + 2); let dx = T[l][0] - T[j][0], dy = T[l][1] - T[j][1]; const d = Math.hypot(dx, dy) || 1, r = f / (n - 1), h = w * Math.sin(Math.PI * clamp(r * 0.94 + 0.03)) * (v * 2 - 1); V[k] = x - dy / d * h; V[k + 1] = y + dx / d * h; this.uv(p, r * p.W, v * p.H, V, k); }); R.mesh('zahra', V.subarray(0, g[0]), I.subarray(0, g[1]), g[1], { alpha: al, add: 0 }); R.mesh('zahra', V.subarray(0, g[0]), I.subarray(0, g[1]), g[1], { alpha: al * 0.5, add: 1 }); }
  effects(R, al) {
    for (const e of this.fx) {
      const k = clamp((e.t + al / 60) / e.d), o = 1 - Math.pow(1 - k, 2.4), p = this.M.parts.wind0;
      if (e.k === 'glint') { this.spr('glint', e.x, e.y, 40 * (0.5 + o * 0.7), { add: 1, alpha: 1 - k }); this.spr('dot', e.x, e.y, 60 * o + 10, { add: 1, alpha: (1 - k) * 0.7 }); }
      else for (const s of [-1, 1]) { const ring = e.k === 'ring', n = grid(10, 1, (u, v, V, kk) => { const a = ring ? (s > 0 ? 0 : Math.PI) + u * Math.PI : 0, r = ring ? 12 + 30 * o : 0; if (ring) { const q = r + (v * 2 - 1) * 4 * (1 - k); V[kk] = e.x + Math.cos(a) * q; V[kk + 1] = e.y + Math.sin(a) * q; } else { const x = s * (6 + (16 + 26 * o) * u) * e.s, y = -Math.sin(u * 2.6) * 11 * o * e.s - 1.5; V[kk] = e.x + x; V[kk + 1] = e.y + y + (v * 2 - 1) * 4.2 * (1 - k) * Math.sin(Math.PI * clamp(u * 0.9 + 0.1)); } this.uv(p, u * p.W, v * p.H, V, kk); }); R.mesh('zahra', V.subarray(0, n[0]), I.subarray(0, n[1]), n[1], { alpha: (1 - k) * 0.95 }); }
    }
  }
  mesh(R) { const s = 0.35; for (const [v, ix] of this.parts) for (let i = 0; i < ix.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const A = ix[i + a] * 4, B = ix[i + b] * 4, dx = v[B] - v[A], dy = v[B + 1] - v[A + 1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * s, ny = dx / l * s; R.mesh('props', new Float32Array([v[A] + nx, v[A + 1] + ny, 0.07, 0.82, v[B] + nx, v[B + 1] + ny, 0.07, 0.82, v[B] - nx, v[B + 1] - ny, 0.07, 0.82, v[A] - nx, v[A + 1] - ny, 0.07, 0.82]), new Uint16Array([0, 1, 2, 0, 2, 3]), 6, { tint: [1, 0.4, 0.3], alpha: 0.7 }); } this.parts.length = 0; }
}
const lim0 = l => l, SHADE = { tint: [0.74, 0.73, 0.88] };   // the far arm and leg sit in shade, so the two sides never merge
