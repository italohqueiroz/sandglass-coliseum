// Zahra in play: painted parts on a bending skeleton. Reads the simulation, never writes to it.
// Made from lab/zahra/js/zahra.js by tools/open-zahra.py, so that the others of the cast can stand on it: the texture has a name of its own (this.tx), the helpers are exported, three measures became arguments. Zahra herself draws pixel for pixel as before (tools/same.mjs).
import { Chain } from './chain.js';
const K = 0.74, TAU = Math.PI * 2;                       // figure units (100 tall) to world units
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

/* ---------- poses. x forward, y down, feet on y = 0; angles in radians, + turns clockwise when she faces right ---------- */
// The staff lives in her far hand and is painted behind her: it can never cross her face or lie over her belt, whatever the pose. Only the strike takes it in the near hand
// channels: pelvis x, y | torso lean, curl | head x, y, roll, pitch | near foot x, y, turn | far foot | near wrist from its shoulder | far wrist | staff angle | squash | shoulder twist | which hand holds the staff, 0 near .. 1 far | how far the staff has slid down through the hand | hip twist, against the shoulders
const N = 24, C = { hip: 23, px: 0, py: 1, lean: 2, curl: 3, hx: 4, hy: 5, hr: 6, hp: 7, nfx: 8, nfy: 9, nfr: 10, ffx: 11, ffy: 12, ffr: 13, nhx: 14, nhy: 15, fhx: 16, fhy: 17, st: 18, sq: 19, tw: 20, hold: 21, slide: 22 };
const POSE = {
  idle:   [-2.4, 3, -0.3, 0.34,      2.6, 0.2, -0.17, 0.17,  -12.6, 0, 0.02,    11.6, 0, -0.05,    1.2, 11.2,    16.4, 10.4,   0.18, 1, -0.34, 1, 19.2, 1.6],   // hips pushed out, chest open, one fist on the belt, the staff planted at arm's length: a slant from crown to heel instead of a post
  antic:  [0.5, 10.5, 0.42, 0.1,     1.5, 1, 0.05, -0.12,   -7, 0, 0.12,       5.5, 0, 0,         -14, 5.5,     13, 10.5,     0.72, 0.9, 0.1, 1, 3],
  rise:   [3.4, -2.4, 0.36, -0.22,   1.0, -0.8, -0.2, 0.3,  12.5, -18, 0.35,   -14.5, 3.4, 1.25,  -13.5, 9.5,   14.5, -7.5,   0.3, 1.06, -0.2, 1, 4],   // one long line from the back foot to the head of the staff, thrust up as high as she can reach
  apex:   [-0.6, -2.2, 0.1, 0.2,      1.0, 0.6, 0.04, 0.06,  9.5, -19, 0.0,     -6.5, -16.5, 0.85,  -16, 2.5,     14.6, 8,      1.42, 0.98, -0.1, 1, 1],   // knees drawn up, everything held close: the moment she weighs nothing
  fall:   [-0.6, 0, -0.14, 0.12,     1.4, 0, 0.08, -0.12,   -8, -7, 0.5,       8.5, -3, -0.3,     -15, -8,      16.4, 1.5,    2.0, 1.05, -0.1, 1, 0],   // opened out: the free arm flung up behind her, the staff low in front to meet the ground
  land:   [0, 13.5, 0.5, 0.12,       2.2, 1.2, 0.02, -0.08, -11.5, 0, 0,       10.5, 0, 0,        -14.5, 5,     14, 9.5,      1.2, 0.88, 0, 1, 1],
  brake:  [-4, 6.5, -0.15, 0.15,     0.6, 0.4, 0.1, -0.02,  -8.5, 0, 0.12,     13, 0, -0.2,       -11, 9.5,     14.5, 9,      0.86, 0.97, 0.1, 1, 3, 0.4],   // the in-between of a hard stop: heels in front, hips sat back, the staff still going
  skid:   [0, 7.5, 0, 0.04,          0.6, 0.6, 0, 0.0,      11.5, 0, -0.1,     -11.5, 0, 0.1,     -9.5, 11.5,   11.5, 10,     1.12, 0.95, 0, 1, 1],   // feet planted wide, hips low: the one stance that is the same on both sides, so the mirror falls where nothing moves. Which way she leans is added while drawing (see bank)
  hurt:   [-3, 0, -0.55, -0.14,      -2, 0.6, -0.26, -0.02, 9, -6, -0.55,      13, -12, -0.7,     14, 9.5,      15.5, -1,     1.42, 1, 0, 1, 1],
};
// the other eleven weapons are held in the near hand: near wrist, far wrist, angle, shoulder twist for each pose
const OWN = { antic: [-7, 13.5, -9, 13, 4.38, 0], rise: [-9.5, 12.5, 17.4, 1.5, 3.95, 0], apex: [13.5, 4.5, 16.5, -1.5, 1.22, 0], fall: [14, 2.5, 17.6, -2.6, 1.84, 0], land: [10, 13, 7, 17, 1.28, 0], brake: [8.5, 12, -11, 8, 0.98, 0.22], skid: [9.5, 13, -10.5, 9, 1.32, 0], hurt: [12, 1, 14, -5, 1.74, 0] };
const own = (o, a) => { o[C.nhx] = a[0]; o[C.nhy] = a[1]; o[C.fhx] = a[2]; o[C.fhy] = a[3]; o[C.st] = a[4]; o[C.tw] = a[5]; };
for (const k in POSE) while (POSE[k].length < N) POSE[k].push(0);
// eight keys a cycle: near foot contact, down, passing, up, then the same for the far foot. On the ground a foot goes back 74 units a cycle, exactly as far as she travels, on both sides; only the part in the air differs
const RUN = { len: 74,
  near: [[16.5, -0.8, -0.36], [7.3, 0, 0], [-2, 0, 0.04], [-11.2, -1.6, 0.5], [-18, -9, 1.2], [-13.5, -16, 1.5], [0.5, -15.5, 0.85], [12.5, -9.5, 0.0]],
  far:  [[16.5, -0.8, -0.36], [7.3, 0, 0], [-2, 0, 0.04], [-11.2, -1.6, 0.5], [-18.5, -11.5, 1.35], [-16, -20.5, 1.85], [-2.5, -18, 1.25], [12, -8, 0.1]],
  //      contact, down, passing, up | far contact, down, passing, up
  py:   [1.4, 4.8, 0.6, -2.8,    1.0, 3.2, -0.8, -2.2],
  px:   [1.0, 0.4, 1.8, 2.6,     1.6, 1.0, 2.0, 2.4],
  lean: [0.25, 0.36, 0.3, 0.2,   0.2, 0.29, 0.26, 0.2],
  curl: [-0.1, 0.02, 0.0, -0.08, -0.04, 0.06, 0.02, -0.06],
  tw:   [-0.4, -0.32, -0.02, 0.26, 0.42, 0.34, 0.04, -0.24],      // shoulders against the hips
  hip:  [1.9, 1.5, 0.1, -1.4,    -1.9, -1.5, -0.1, 1.4],
  hy:   [-0.9, 0.9, 1.1, -0.2,   -0.8, 0.6, 0.8, -0.3],            // the head arrives a beat after the body
  hr:   [0.02, 0.1, 0.05, -0.02,  0.0, 0.07, 0.04, -0.03],
  // the free arm drives the stride in front of her: thrown back high as her near leg reaches, forward under her chin as the far one does. The staff arm gives only a little: it has a weight to carry
  ax:   [-13.2, -12.4, -4.5, 6.5,  13.2, 12.6, 5.5, -6.5],
  ay:   [6.2, 7.8, 13.6, 11,       5.6, 7, 13.2, 11.5],
  bx:   [16.6, 15, 11.5, 8.4,      7, 8, 11.6, 15.4],
  by:   [5.4, 8.2, 10.4, 11,       11, 12.6, 11, 7.6],
  bs:   [0.9, 1.06, 1.2, 1.2,      1.2, 1.34, 1.26, 1.04],
  // any other weapon, in the near hand: low and behind as her near leg reaches, high and forward as the far one does
  nhx:  [-4.5, -3, 3.5, 10,  13.5, 12.5, 7, 0.5],
  nhy:  [13.2, 13.8, 13.6, 10.5,  6.8, 8.2, 11.5, 13],
  st:   [1.68, 1.7, 1.54, 1.28,  1.06, 1.06, 1.24, 1.5],
  fhx:  [15.5, 14, 6, -5,         -13.5, -13, -5, 8],
  fhy:  [1.5, 4.5, 11, 13,        8, 9.5, 13.2, 9] };
const loop = (L, t) => { const n = L.length, f = (t - Math.floor(t)) * n, i = f | 0, k = f - i, g = j => L[(i + j + n) % n], a = g(-1), b = g(0), c = g(1), d = g(2), q = (p0, p1, p2, p3) => 0.5 * (2 * p1 + (p2 - p0) * k + (2 * p0 - 5 * p1 + 4 * p2 - p3) * k * k + (3 * p1 - p0 - 3 * p2 + p3) * k * k * k); return Array.isArray(b) ? b.map((_, m) => q(a[m], b[m], c[m], d[m])) : q(a, b, c, d); };
function runPose(o, ph, plant) {
  const n = loop(RUN.near, ph), f = loop(RUN.far, ph + 0.5), q = k => loop(RUN[k], ph);
  const v = [q('px'), q('py'), q('lean'), q('curl'), 2.4, q('hy'), q('hr'), 0.02, n[0], Math.min(0, n[1]), n[2], f[0], Math.min(0, f[1]), f[2], ...(plant ? [q('ax'), q('ay'), q('bx'), q('by'), q('bs')] : [q('nhx'), q('nhy'), q('fhx'), q('fhy'), q('st')]), 1, q('tw'), plant ? 1 : 0, plant ? 2 : 0, q('hip')];
  for (let i = 0; i < N; i++) o[i] = v[i];
}
// the strike: a wind-up that is already moving on the first frame, one whole turn of the staff, a held follow-through. k runs 0..END, 1 is when the game's swing ends. END stays under 1.67, where the next strike may begin
// The staff winds up in the hand that carries it: she leans away and throws it up tall in front of her, clear of head and body, and the near hand comes to meet it. They trade it as it comes down level, when both are on the shaft
const END = 1.66, liftAt = k => 1 - sst(0.17, 0.27, k), LIFT = { st: 0.24, fx: 15.5, fy: -5.5 };
function strikePose(o, k, legs, plant) {
  const w = sst(0, 0.16, k) * (1 - sst(0.16, 0.42, k)), g = sst(0.14, 0.62, k), e = sst(1.0, END, k);
  const v = [-2.5 * w + 6 * g, 2 + 4.5 * g, -0.2 * w + 0.42 * g, 0.05, 2.5 * g, 0, 0.06 * g, -0.03, -7 - 5 * g, 0, 0.3 * g, 5.6 + 8.5 * g, 0, 0,
    mix(-10, 15.5, g), mix(-3, 5, g) + 5 * Math.sin(g * Math.PI), 4 - 12 * g, 10, 0.78 + 0.42 * g, 1 + 0.05 * w - 0.03 * g, 0.3 * g - 0.25 * w, 0, 0, 0];
  if (plant) {
    const u = liftAt(k), a = Math.sin(g * Math.PI); v[C.nhx] = 12 + 3.5 * g - 5.5 * a; v[C.nhy] = 1 + 4 * g + 3.5 * a; v[C.fhx] = mix(15 - 23 * Math.pow(g, 0.8), LIFT.fx, u); v[C.fhy] = mix(10 - 3.5 * (1 - sst(0.28, 0.42, k)), LIFT.fy, u);
    v[C.st] = mix(v[C.st], LIFT.st, u); v[C.hold] = 1 - sst(0.17, 0.37, k); v[C.lean] -= 0.13 * w; v[C.px] -= 0.4 * w; v[C.tw] -= 0.12 * w;
  }
  for (let i = 0; i < N; i++) if (i !== C.st) v[i] = mix(v[i], POSE.idle[i], e);     // the recovery ends in whatever the idle stance is
  for (let i = 0; i < N; i++) if (legs || (i !== C.py && i !== C.px && !(i >= C.nfx && i <= C.ffr))) o[i] = v[i];
}
const spinAt = k => -1.5 * sst(0, 0.15, k) + (1.5 + TAU) * (k < 0.15 ? 0 : 1 - Math.pow(1 - clamp((k - 0.15) / 0.95), 2.4));

/* ---------- how each of the 12 weapons is held ----------
   The staff is the only one long enough to plant, so the idle above belongs to it alone. Every other weapon says how it is held here, and the poses stay the same.
   kind: one (near hand, far hand free), two (both hands on the shaft), bow (near hand on the string, far hand on the bow), dual (one in each hand)
   st: weapon angle at rest. It starts from the game's own resting angle and is lowered where that would lay the weapon over her face, which is bigger and lower than today's; hand2: how far along the weapon the far hand holds, in world units; n, f: near and far wrist at rest, from the shoulder; run: how much of the staff's pumping the weapon keeps */
const REST_A = a => Math.PI / 2 + a;
export const HOLD = {
  staff:   { kind: 'plant' },
  hammer:  { kind: 'two', st: REST_A(-0.36), hand2: 13,  n: [1.5, 15.6],   run: 0.35 },
  pick:    { kind: 'two', st: REST_A(-0.12), hand2: 13,  n: [1.5, 15.6],   run: 0.25 },
  bow:     { kind: 'bow', st: REST_A(0.12),  hand2: 23,  n: [-3.5, 11.4],  run: 0.1 },
  daggers: { kind: 'dual', st: REST_A(-0.35), st2: 0.5,  n: [6.5, 11.8], f: [11.5, 8.6], run: 0.7 },
  mace:    { kind: 'one', st: REST_A(-0.7),  n: [7.5, 12.2], f: [4.5, 12.8], run: 0.8 },
  sickle:  { kind: 'one', st: REST_A(-0.1),  n: [9, 13.6],   f: [4.5, 12.8], run: 0.5 },
  hook:    { kind: 'one', st: REST_A(-0.75), n: [7.5, 12.4], f: [4.5, 12.8], run: 0.8 },
  rod:     { kind: 'one', st: REST_A(-0.8),  n: [7.5, 12.4], f: [4.5, 12.8], run: 0.8 },
  fan:     { kind: 'one', st: REST_A(0.12),  n: [10, 12.6],  f: [4.5, 12.8], run: 0.4 },
  rang:    { kind: 'one', st: REST_A(-0.1),  n: [9, 13.4],   f: [4.5, 12.8], run: 0.5 },
  whip:    { kind: 'one', st: REST_A(-0.5),  n: [7, 11.2],   f: [4.5, 12.8], run: 0.9 },
};
// a hold only touches arms and weapon: the idle's arms are replaced, the other poses are bent towards the weapon's own angle
function applyHold(P, H, w, sum) {
  if (H.kind === 'plant') return; const idle = (w.idle + w.brake * 0.4) / sum, st = P[C.st], up = Math.round((st - H.st) / TAU) * TAU, two = H.kind === 'two' || H.kind === 'bow', still = clamp(1 - (w.rise + w.antic + w.apex + w.fall + w.hurt) / sum);
  P[C.hold] = 0; P[C.slide] = 0; const k = mix(1 - (H.run || 0), 1, idle) * (two ? 1 : Math.max(idle, still)); P[C.st] = mix(st, H.st + up, two ? Math.max(k, 0.75) : k);
  if (H.n) { const q = two ? Math.max(idle, 0.8) : idle; P[C.nhx] = mix(P[C.nhx], H.n[0], q); P[C.nhy] = mix(P[C.nhy], H.n[1], q); } if (H.f) { P[C.fhx] = mix(P[C.fhx], H.f[0], idle); P[C.fhy] = mix(P[C.fhy], H.f[1], idle); }
}

/* ---------- geometry ---------- */
const V = new Float32Array(4 * 400), I = new Uint16Array(6 * 400);
function grid(nx, ny, put) { let k = 0, n = 0; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { put(i / nx, j / ny, V, k); k += 4; } for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; I[n++] = a; I[n++] = a + 1; I[n++] = a + nx + 2; I[n++] = a; I[n++] = a + nx + 2; I[n++] = a + nx + 1; } return [k, n, nx, ny]; }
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

// a hand going from one place to another swings round its shoulder like a pendulum. Straight across, the wrist passed through the shoulder and the arm folded flat
// the angle counts from straight down, so it always goes by way of the hip; the elbow gives a little on the way, half as much as straight across would ask
const round = (a, r, x, y, o) => { r = (r + Math.hypot(x, y)) / 2; o.x = Math.sin(a) * r; o.y = Math.cos(a) * r; }, swing = (x0, y0, x1, y1, k, o) => round(mix(Math.atan2(x0, y0), Math.atan2(x1, y1), k), mix(Math.hypot(x0, y0), Math.hypot(x1, y1), k), mix(x0, x1, k), mix(y0, y1, k), o);

// art: the folder of this figure's atlas, seen from this file
export async function loadFigure(Fig, art, tx) {
  const pic = f => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = new URL(f, import.meta.url); }), js = f => fetch(new URL(f, import.meta.url)).then(r => r.json());
  const [M, img] = await Promise.all([js(art + 'atlas.json'), pic(art + 'atlas.webp')]), Z = new Fig(M, img, tx);
  Z.loadWeapons = async R => { if (!Z.WM) { [Z.WM, Z.wimg] = await Promise.all([js('../art/weapons-test.json'), pic('../art/weapons-test.webp')]); } R.texture('weapons', Z.wimg); }; return Z;     // the game's present weapon drawings: only for checking the holds, only when asked for
}
export class Zahra {
  constructor(M, img, tx = 'zahra') {
    this.tx = tx;
    this.M = M; this.img = img; this.S = M.S; this.t = 0; this.P = new Float64Array(N); this.pP = new Float64Array(N); this.tmp = new Float64Array(N); this.state = 'idle';
    this.w = { idle: 1, run: 0, antic: 0, rise: 0, apex: 0, fall: 0, land: 0, brake: 0, skid: 0, hurt: 0 }; this.wv = {}; this.brakeT = 9; this.bank = this.pBank = 0; this.landRun = false; this.dip = this.dipV = this.nod = this.tall = 0; this.hv = { n: 'head_mid_smile', v: 'mid', g: 1, from: null, k: 1, d: 0.25 }; this.phase = 0; this.face = 1; this.pFace = 1; this.spin = 0; this.pSpin = 0; this.strikeK = 9; this.landT = 9; this.jumpT = 9; this.airT = 0; this.landV = 0; this.calm = false; this.wind = 1;
    this.weapon = 'staff'; this.blink = 2.2; this.mood = 0; this.idleT = 0; this.gl = 0; this.parts = [];
    // hair and cloth. Lengths in world units; rest angles for facing right, from straight down, minus is behind her
    const k = K; this.ch = {
      braid: new Chain({ n: 7, len: 57 * k, taper: 0.1, freq: [4.5, 3.5], damp: 0.28, drag: 0.48, trail: 1.42, inertia: 0.047, couple: 0.62, rest: [-1.12, -0.62, -0.22, 0.03, 0.04, -0.08, -0.28], limit: [-2.1, 0.62] }),
      capeB: new Chain({ n: 6, len: 45 * k, freq: [3.4, 2.4], damp: 0.34, drag: 1.0, trail: 1.5, inertia: 0.026, couple: 0.6, rest: [-0.78, -0.76, -0.7, -0.62, -0.58, -0.7], limit: [-1.9, 0.02] }),
      capeF: new Chain({ n: 6, len: 40 * k, freq: [3.8, 2.7], damp: 0.34, drag: 1.0, trail: 1.3, inertia: 0.024, couple: 0.6, rest: [-0.12, -0.22, -0.28, -0.3, -0.3, -0.34], limit: [-1.75, 0.16] }),
      sash0: new Chain({ n: 5, len: 27 * k, freq: [4.6, 3.0], damp: 0.24, drag: 0.8, trail: 1.8, inertia: 0.034, couple: 0.55, rest: [-0.42, -0.66, -0.7, -0.52, -0.26], limit: [-2.3, 1.2] }),
      sash1: new Chain({ n: 5, len: 21 * k, freq: [5.4, 3.6], damp: 0.24, drag: 0.8, trail: 1.6, inertia: 0.032, couple: 0.55, rest: [-0.06, -0.34, -0.66, -0.86, -0.7], limit: [-2.3, 1.2] }),
      tail: new Chain({ n: 4, len: 32 * k, freq: [4.6, 3.4], damp: 0.34, drag: 1.5, inertia: 0.022, couple: 0.5, rest: [0, 0, 0, 0], limit: [-1.7, 0.5] }),
      flap: new Chain({ n: 3, len: 24 * k, freq: [6, 4.4], damp: 0.34, drag: 1.1, inertia: 0.02, couple: 0.5, rest: [0, 0, 0], limit: [-0.9, 0.9] }),
      lock: new Chain({ n: 4, len: 40 * k, freq: [7, 5], damp: 0.28, drag: 0.8, inertia: 0.02, couple: 0.45, rest: [0, 0, 0, 0], limit: [-1.3, 0.8] }),
    };
    this.trail = [0, 1].map(i => ({ th: i * 2.4, p: [], h: null })); this.give = 0; this.giveV = 0; this.pvx = 0; this.fx = []; this.J = { n: {}, f: {} };
  }
  upload(R) {
    R.texture(this.tx, this.img); if (this.wimg) R.texture('weapons', this.wimg); if (R.kind !== 'Canvas 2D') return;
    // Canvas 2D has no bent quads to spare: the arc of the strike is wrapped round once, here, and only turned while playing
    const p = this.M.parts.arc, W = 288, src = document.createElement('canvas'); src.width = p.W; src.height = p.H; const g = src.getContext('2d', { willReadFrequently: true }); g.drawImage(this.img, p.x, p.y, p.W, p.H, 0, 0, p.W, p.H); const a = g.getImageData(0, 0, p.W, p.H).data, c = document.createElement('canvas'); c.width = c.height = W; const q = c.getContext('2d'), o = q.createImageData(W, W), D = o.data;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const dx = (x + 0.5 - W / 2) * 108 / W, dy = (y + 0.5 - W / 2) * 108 / W, r = Math.hypot(dx, dy), v = (53 - r) / 35; if (v < 0 || v >= 1) continue; let t = Math.atan2(dx, -dy); if (t > 0) t -= TAU; const u = 1 + t / 2.3; if (u < 0) continue; const i = ((v * p.H | 0) * p.W + Math.min(p.W - 1, u * p.W | 0)) * 4, k = (y * W + x) * 4; for (let j = 0; j < 4; j++) D[k + j] = a[i + j]; }     // it ends at the staff: straight up
    q.putImageData(o, 0, 0); R.texture(this.tx + '.arc', c);
  }
  reset(S) { this.P.set(POSE.idle); this.pP.set(this.P); const f = S.f; this.x = f.x; this.y = f.y; this.roots(this.P, f.x, f.y, f.dir, this.face = this.pFace = f.dir); for (const k in this.ch) { const c = this.ch[k]; c.setRest(f.dir); c.place(this.rt[k][0], this.rt[k][1]); } }
  event(e, S) {
    const f = S.f;
    if (e.k === 'teleport') { for (const k in this.ch) this.ch[k].shift(e.dx, e.dy); for (const t of this.trail) { for (const p of t.p) { p[0] += e.dx; p[1] += e.dy; } if (t.h) { t.h.x += e.dx; t.h.y += e.dy; } } this.x += e.dx; this.y += e.dy; this.fx.push({ k: 'ring', x: f.x, y: f.y - 26, t: 0, d: 0.35 }); }
    if (e.k === 'jump' || e.k === 'hop') { this.jumpT = 0; this.w.antic = Math.max(this.w.antic, 0.5); this.wv.antic = 9; this.fx.push({ k: 'puff', x: f.x, y: f.y, t: 0, d: 0.34, s: 1 }); }
    // a landing is judged once, at touchdown: running she takes the weight in her stride, standing she sinks into it
    if (e.k === 'land') { this.landT = 0; this.landV = clamp(e.v / 640, 0.35, 1.15); this.landRun = Math.abs(f.vx) > 0.6 * S.T.speed; if (this.landRun) this.dipV += 150 * this.landV; this.fx.push({ k: 'puff', x: f.x, y: f.y, t: 0, d: 0.36, s: 0.7 + this.landV * 0.6 }); }
    if (e.k === 'strike') { this.strikeK = 0; this.spin = this.pSpin = 0; }
    if (e.k === 'hit') this.fx.push({ k: 'glint', x: e.x, y: e.y, t: 0, d: 0.2 });
    if (e.k === 'hurt') this.fx.push({ k: 'glint', x: f.x, y: f.y - 34, t: 0, d: 0.22 });
  }
  /* one visual step, always 1/60 s */
  step(S) {
    const dt = 1 / 60, f = S.f, dir = f.dir, w = this.w, sp = f.vx / S.T.speed, v = Math.abs(sp); this.t += dt; this.calm = S.calm;
    this.pP.set(this.P); this.pFace = this.face; this.pSpin = this.spin; this.px = this.x; this.py = this.y; this.x = f.x; this.y = f.y;
    this.landT += dt; this.jumpT += dt; this.airT = f.grounded ? 0 : this.airT + dt;
    this.phase += Math.abs(f.vx) * dt / (RUN.len * K); if (v < 0.02 && w.run < 0.04) this.phase = 0.86;                                   // steps are paid for in distance, so feet do not slide
    // which pose wants to be shown
    let s = 'idle'; if (f.stun > 0) s = 'hurt'; else if (!f.grounded) s = this.jumpT < 0.05 ? 'antic' : f.vy < -170 ? 'rise' : f.vy < 190 ? 'apex' : 'fall'; else if (!this.landRun && this.landT < 0.05 + 0.07 * this.landV && v < 0.7) s = 'land'; else if (f.turning || (v > 0.3 && (Math.sign(f.vx) !== dir || this.face * dir < 0.75 && w.skid > 0.2))) s = 'skid'; else if (!f.moving && (v > 0.08 || this.brakeT < 0.075) && w.run + w.brake > 0.3) s = 'brake'; else if (v > 0.08) s = 'run';
    if (s === 'skid') this.phase = Math.floor(this.phase) + 0.02;                        // she pushes off out of the wide stance: the first step of the new run is a contact, legs already apart
    this.brakeT = s === 'brake' && v > 0.08 ? 0 : this.brakeT + dt;
    this.state = s; const om = { antic: 105, land: 46, hurt: 84, skid: 60, brake: 34, run: 46, rise: 44, apex: 27, fall: 27, idle: 25 }[s]; let sum = 0;
    // weights ease in and out on a critically damped spring: no pose ever arrives at full speed in its first tick
    for (const k in w) { const g = k === s ? 1 : 0, x = w[k] - g, q = ((this.wv[k] || 0) + om * x) * dt, e = 1 / (1 + om * dt + 0.48 * (om * dt) ** 2 + 0.235 * (om * dt) ** 3); this.wv[k] = ((this.wv[k] || 0) - om * q) * e; w[k] = clamp(g + (x + q) * e); if (w[k] === 0 || w[k] === 1) this.wv[k] = 0; sum += w[k]; }
    if (sum < 1e-3) { w[s] = sum = 1; }
    const P = this.P, T = this.tmp, plant = HOLD[this.weapon].kind === 'plant'; P.fill(0);
    let na = 0, nr = 0; for (const k in w) { if (w[k] < 0.002) continue; if (k === 'run') { runPose(T, this.phase, plant); const g = mix(0.45, 1, clamp(v)); for (const i of [C.nfx, C.ffx]) T[i] *= g; } else { const Z = POSE[k]; for (let i = 0; i < N; i++) T[i] = Z[i]; if (!plant && OWN[k]) own(T, OWN[k]); } for (let i = 0; i < N; i++) P[i] += T[i] * w[k] / sum; na += Math.atan2(T[C.nhx], T[C.nhy]) * w[k]; nr += Math.hypot(T[C.nhx], T[C.nhy]) * w[k]; }
    if (plant) { round(na / sum, nr / sum, P[C.nhx], P[C.nhy], PT); P[C.nhx] = PT.x; P[C.nhy] = PT.y; }      // the free arm goes round too
    // into the planted stance the hand goes out first and the staff stands up after it, out of it the other way round: its head never sweeps across her face
    { const k = w.idle / sum; if (plant && k > 0.002 && k < 0.998) { const Z = POSE.idle, out = 1 - Math.pow(1 - k, 2.6), up = Math.pow(k, 3.2); for (const [c, q] of [[C.hold, out], [C.slide, up], [C.fhx, out], [C.fhy, out], [C.st, up]]) { const from = (P[c] - Z[c] * k) / (1 - k); P[c] = mix(from, Z[c], q); } } }
    applyHold(P, HOLD[this.weapon], w, sum);
    { const a = this.t * 2.3, i = w.idle / sum; P[C.py] += Math.sin(a) * 0.55 * i; P[C.hy] += Math.sin(a - 0.6) * 0.35 * i; P[C.nhy] += Math.sin(a - 0.4) * 0.5 * i; P[C.lean] += Math.sin(a * 0.5) * 0.012 * i; P[C.st] += Math.sin(a - 0.8) * 0.02 * i; P[C.hr] += Math.sin(a * 0.5 + 1) * 0.012 * i; }
    { const g = f.grounded; this.nod += ((g ? 0 : clamp(-f.vy / 2600, -0.2, 0.16)) - this.nod) * 0.4; this.tall += ((g ? 0 : clamp(Math.abs(f.vy) / 9000, 0, 0.05)) - this.tall) * 0.3; P[C.hp] += this.nod; P[C.sq] += this.tall; }     // speed stretches her and tips her head, and both take a few ticks to come and go: gone in one tick at touch-down, they were a jolt
    // the body has weight of its own: a hard stop throws it forward, it comes back, passes and settles, a beat ahead of the braid
    { const dv = clamp((f.vx - this.pvx) * dir, -120, 120); this.pvx = f.vx; if (f.grounded && !f.turning) this.giveV -= dv * (dv < 0 ? 0.017 : 0.006); this.giveV += (-this.give * 210 - this.giveV * 11.5) * dt; this.give = clamp(this.give + this.giveV * dt, -0.2, 0.26); const g = this.give * (1 - w.hurt / sum); P[C.lean] += g; P[C.px] += g * 9; P[C.py] += Math.abs(g) * 7; P[C.hr] += g * 0.45 + this.giveV * 0.02; }
    { this.dipV += (-this.dip * 420 - this.dipV * 30) * dt; this.dip = clamp(this.dip + this.dipV * dt, -2, 8); if (f.grounded) { P[C.py] += this.dip; P[C.hy] += this.dip * 0.22; P[C.lean] += this.dip * 0.012; } }
    // strike over whatever the legs are doing
    if (this.strikeK < END) { this.strikeK += dt / Math.max(0.1, f.swingDur || 0.18); const k = this.strikeK, g0 = sst(-0.04, 0.3, k), g = g0 * (1 - sst(1.1, END, k)), hand = g0 * (1 - sst(0.96, 1.34, k)), rise = g0 * (1 - sst(1.24, END, k)); T.set(P); strikePose(T, k, f.grounded && v < 0.3, plant); if (plant) { swing(P[C.nhx], P[C.nhy], T[C.nhx], T[C.nhy], g, PT); T[C.nhx] = P[C.nhx] = PT.x; T[C.nhy] = P[C.nhy] = PT.y; } for (let i = 0; i < N; i++) P[i] += (T[i] - P[i]) * (i === C.st || i === C.slide ? rise : i === C.hold || i === C.fhx || i === C.fhy ? hand : g);     // coming back, the far hand reaches out and takes the staff first; only then does it stand up, so its head never sweeps her mouth
       this.spin = spinAt(Math.min(k, 1.15)); if (plant) this.spin = mix(this.spin * (1 - liftAt(k)), TAU, 0.45 * sst(0.42, 0.72, k)); /* no spin while it is held up, and it hurries through the last quarter, where her head hides it */ if (k >= END) this.spin = this.pSpin = 0; else if (k > 1.15) { this.spin = this.pSpin = TAU; } } else this.spin = 0;
    // turning: the head leads through the front view, the body follows
    this.face += clamp(dir - this.face, -0.36, 0.36);
    // face: acted by what is happening
    this.idleT = s === 'idle' ? this.idleT + dt : 0; this.blink -= dt; if (this.blink < -0.1) this.blink = 1.6 + ((Math.sin(this.t * 91.7) + 1) * 1.5);
    let ex = 'smile'; if (s === 'hurt') ex = 'pain'; else if (this.strikeK < 1.2) ex = 'focus'; else if (s === 'land' && this.landV > 0.9) ex = 'blink'; else if (s === 'apex' || s === 'rise') ex = 'joy'; else if (s === 'fall' && f.vy > 700) ex = 'startle'; else if (this.idleT > 5 && this.idleT % 9 < 2.4) ex = 'scorn'; if (ex === 'smile' && this.blink < 0) ex = 'blink'; if (this.force) ex = this.force; this.ex = ex; this.pickHead(P);
    /* chains */
    const d = Math.sign(this.face) || dir, gust = this.wind * (this.calm ? 0.35 : 1), g1 = Math.sin(this.t * 1.7) * 0.6 + Math.sin(this.t * 2.9 + 1) * 0.4; this.pBank = this.bank; this.bank = 0.3 * w.skid / sum; const ln = P[C.lean]; P[C.lean] += this.bank * dir * (this.face < 0 ? -1 : 1); this.roots(P, f.x, f.y, dir, this.face); P[C.lean] = ln;
    const air = { x: -d * 7 * gust * (0.6 + 0.6 * g1), y: 0 }, drop = f.grounded ? 0 : Math.max(0, f.vy), sail = { x: air.x - d * drop * 0.62, y: drop * 0.62 }, H = this.hitters(f, d), q = this.ch, br = i => gust * 0.03 * Math.sin(this.t * 2.3 - i * 0.7) * d, wave = i => gust * 0.085 * Math.sin(this.t * 3.1 - i * 1.05) * d;
    for (const k in q) { const c = q[k], lim = c.lim0 || (c.lim0 = c.limit); c.limit = d > 0 ? lim0(lim) : [-lim[1], -lim[0]]; c.setRest(d, k === 'braid' || k === 'lock' ? br : wave); c.step(this.rt[k][0], this.rt[k][1], k === 'braid' || k === 'lock' ? air : sail, k === 'braid' ? H : null); }     // straight up is a knife edge for hanging cloth: half of it goes back and half forward, and it balls up. In a fall the air she drags along leans the wind backwards, so all of it opens the same way
    /* her wind: two ribbons that orbit her and are pulled out by her movement. A take-off lets go of them: they thin out and new ones grow once there is enough air to make a line */
    if (this.jumpT < dt * 1.5 || f.stun > 0) for (const t of this.trail) t.old = 1;
    for (const [i, t] of this.trail.entries()) { t.th += dt * (4.2 + v * 6.5 + (f.grounded ? 0 : 3)) * (i ? -1 : 1); const r = 25 - i * 5, y = i ? -38 : -10; this.blow(t, f.x + Math.cos(t.th) * r, f.y + y + Math.sin(t.th) * (5 + v * 5) + Math.sin(t.th * 0.5 + i) * 5, Math.sin(t.th), f.grounded ? f.y - 3 : 1e9, this.landT < 0.3 ? 20 : 66, f.vx * (f.grounded ? 0.45 : 0.85), f.grounded ? 0 : f.vy, f); }
    this.energy = (this.energy || 0) + ((s === 'idle' ? 0.42 : 1) - (this.energy || 0)) * 0.12;
    for (const e of this.fx) e.t += dt; this.fx = this.fx.filter(e => e.t < e.d);
  }
  // wind has inertia: its head is a weight on a spring, so a turn of hers is a wide bend of the ribbon and never a corner. It is also short: a long fall must not draw a wire
  blow(t, x, y, z, floor, cap, bx, by, f) {              // bx, by: how much of her own speed the air already carries, so the ribbon stays with her in a jump
    const h = t.h || (t.h = { x, y, vx: 0, vy: 0, bx: 0, by: 0 }), dt = 1 / 60, k = 260, c = 27; bx = h.bx += (bx - h.bx) * 0.16; by = h.by += (by - h.by) * 0.2; h.vx += ((x - h.x) * k - (h.vx - bx) * c) * dt; h.vy += ((y - h.y) * k - (h.vy - by) * c) * dt; h.x += h.vx * dt; h.y = Math.min(floor, h.y + h.vy * dt);
    const q = t.p; q.push([h.x, h.y, z]); let len = 0, i = q.length - 1; for (; i > 0; i--) { len += Math.hypot(q[i][0] - q[i - 1][0], (q[i][1] - q[i - 1][1]) * 1.9); if (len > cap) break; } if (i > 0) q.splice(0, Math.min(i, cap < 60 ? 3 : i)); if (q.length > 24) q.shift();
    // how much of it is seen: a take-off fades the ribbon she leaves and drops it; a short piece is not a ribbon yet, wind that has come off her in the air is not hers, and on the way up it would only be a dash under her feet, so it comes back as she slows
    let L = 0; for (let j = 1; j < q.length; j++) L += Math.hypot(q[j][0] - q[j - 1][0], q[j][1] - q[j - 1][1]); const e = q[q.length - 1], gap = Math.hypot(Math.max(0, Math.abs(e[0] - f.x) - 17), Math.max(0, e[1] - f.y, f.y - 58 - e[1])), want = t.old ? 0 : sst(22, 46, L) * (f.grounded ? 1 : sst(24, 13, gap) * sst(-170, -40, f.vy)); t.al = (t.al || 0) + clamp(want - (t.al || 0), t.old ? -0.3 : -0.09, 0.1); if (t.old && t.al <= 0) { t.old = 0; q.length = 0; q.push([x, y, z]); t.h = null; return; }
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
  /* which painting of the head is shown. Between the main views there are painted in-betweens, never more than 0.17 rad apart, and each is warped towards its neighbour, so the change is one drawing to the next and not a jump. Decided at the fixed step */
  pickHead(P) {
    const h = this.hv, hp = P[C.hp], q = Math.abs(this.face), g = Math.sign(this.face) || h.g, E = this.ex, has = n => this.M.parts[n], alt = { front: { default: 'smile', focus: 'focus', pain: 'focus' }, quarter: { default: 'smile', focus: 'focus', pain: 'focus' }, up: { default: 'smile', joy: 'joy', focus: 'focus', pain: 'focus' }, down: { default: 'smile', focus: 'focus', startle: 'startle', blink: 'blink', joy: 'startle' }, mid: { default: 'smile' } }; let v = 'mid', n;
    const name = v => has(`head_${v}_${E}`) ? `head_${v}_${E}` : alt[v] ? `head_${v}_${alt[v][E] || alt[v].default}` : null;
    if (q < 0.4) v = 'front'; else if (q < 0.82) v = 'quarter'; else if (E !== 'pain') { let bd = 9; for (const k of ['mid', 'halfup', 'halfdown', 'up', 'down']) { if (!name(k)) continue; const d = Math.abs(hp - PITCH[k]) - (k === h.v ? 0.025 : 0); if (d < bd) { bd = d; v = k; } } }     // the view she already has is a little stubborn, so a bob of the head never makes it flicker
    n = name(v); h.pk = h.k; h.k = Math.min(1, h.k + 0.5); if (n !== h.n || g !== h.g) { h.from = v === h.v && g === h.g && !/blink|pain/.test(n + h.n) ? { n: h.n, v, g } : null; h.pk = h.from ? 0 : 1; h.k = h.from ? 0.5 : 1; h.n = n; h.v = v; h.g = g; } if (h.pk >= 1) h.from = null;     // only a change of expression is mixed: there the two drawings differ in the eyes and mouth alone. Shut eyes just shut
  }
  draw(R, S, x, y, al, alV, UI) {
    const P = this.dP || (this.dP = new Float64Array(N)); for (let i = 0; i < N; i++) P[i] = mix(this.pP[i], this.P[i], alV); const f = S.f;
    let face = mix(this.pFace, this.face, alV); const fr = this.hv.v === 'front' || this.hv.v === 'quarter'; { const q = Math.abs(face), g = Math.sign(face) || f.dir; this.HF = mix(0.86, 1, q); this.HY = -0.56 * (1 - q); face = g * mix(0.82, 1, q * q); this.FA = q > 0.999 ? 1 : clamp(Math.sin(q * 1.5708), 0.32, Math.abs(face)) / Math.abs(face); P[C.lean] += mix(this.pBank, this.bank, alV) * f.dir * g; } const spin = mix(this.pSpin, this.spin, alV);
    this.R = R; this.X = x; this.Y = y; this.F = face; const s = this.s = this.skel(P), rt = this.roots(P, x, y, f.dir, mix(this.pFace, this.face, alV)); this.UI = UI;     // seen from the front a body is as wide as from the side: only what points forward, the arms and the staff, gets shorter. Hair and cloth hang from the true turn, so they slide round behind her instead of jumping across
    this.ribbons(R, 0);
    const box = [x - 88, y - 122, 176, 150]; R.beginFigure(...box);
    const ch = {}; for (const k in this.ch) { const c = this.ch[k]; ch[k] = c.sample(alV, rt[k][0], rt[k][1]); }
    // the staff through a turn. She is painted almost as wide seen from the front as from the side, so in the middle of a turn anything held out jumps from one side to the other in one tick. The hand with the staff comes in along the true turn instead: carried low it goes level across her belly, carried high it goes over her head. The angle is read within one turn: a strike ends with the staff a whole turn round, and she often turns right after it
    const plant = HOLD[this.weapon].kind === 'plant', hk = sst(0, 1, P[C.hold]), qt = Math.abs(mix(this.pFace, this.face, alV)), across = plant ? hk * (1 - qt) : 0, wind = plant && this.strikeK < 1 ? liftAt(this.strikeK) : 0; let tilt = 0, wide = this.FA;
    if (across > 0) { const full = P[C.st] + spin, a = full - TAU * Math.round(full / TAU), low = sst(0.5, 1, a) * (1 - wind), high = (1 - low) * sst(0, -6, P[C.fhy]) * (1 - wind), o = across * high; P[C.fhx] = mix(P[C.fhx], 1, o); P[C.fhy] = mix(P[C.fhy], -19, o); P[C.slide] = mix(P[C.slide], TURN.up, o); tilt = across * (low * (1.5 - a) * TURN.level + (1 - low) * (1 - high) * TURN.tilt); wide = mix(this.FA, 1, clamp(across * 1.6 * (1 - low))); }
    // joints
    const J = this.J, sh = (o, a) => { const c = Math.cos(s.ta), q = Math.sin(s.ta); o.sx = s.cx + a * c + 3.4 * q; o.sy = s.cy + a * q - 3.4 * c; };
    sh(J.n, -5.4 + P[C.tw] * 11); sh(J.f, 5.6 - P[C.tw] * 11); ik(J.n.sx, J.n.sy, J.n.sx + P[C.nhx], J.n.sy + P[C.nhy], 9.6, 8.8, 1, J.n); ik(J.f.sx, J.f.sy, J.f.sx + P[C.fhx], J.f.sy + P[C.fhy], 9.6, 8.8, 1, J.f);     // elbows point back and down, as elbows do
    if (across > 0) { const c = mix(1, qt / Math.abs(face), TURN.in * hk * sst(0, 0.6, 1 - qt)); for (const k of ['sx', 'jx', 'x']) J.f[k] *= c; }
    if (this.FA < 1) for (const j of [J.n, J.f]) for (const k of ['x', 'jx']) j[k] = j.sx + (j[k] - j.sx) * this.FA;
    const H = HOLD[this.weapon]; this.miss = 0;
    if (H.hand2 && (this.strikeK >= END || H.kind === 'bow')) {   // the far hand goes to its place on the weapon; a two-handed weapon is brought to where both hands reach it
      const a = P[C.st] + spin, dx = Math.sin(a) * H.hand2 / K * this.FA, dy = -Math.cos(a) * H.hand2 / K, fa = Math.atan2(J.n.y - J.n.jy, J.n.x - J.n.jx); let gx = J.n.x + Math.cos(fa) * 3.2, gy = J.n.y + Math.sin(fa) * 3.2, tx = gx + dx, ty = gy + dy; const rx = tx - J.f.sx, ry = ty - J.f.sy, d = Math.hypot(rx, ry), m = 20.4; if (d > m) { const px = rx / d * (d - m), py = ry / d * (d - m); ik(J.n.sx, J.n.sy, J.n.x - px, J.n.y - py, 9.6, 8.8, 1, J.n); const f2 = Math.atan2(J.n.y - J.n.jy, J.n.x - J.n.jx); gx = J.n.x + Math.cos(f2) * 3.2; gy = J.n.y + Math.sin(f2) * 3.2; tx = gx + dx; ty = gy + dy; }
      for (let i = 0, wx = tx, wy = ty; i < 3; i++) { ik(J.f.sx, J.f.sy, wx, wy, 9.6, 8.8, 1, J.f); const f2 = Math.atan2(J.f.y - J.f.jy, J.f.x - J.f.jx), hx = J.f.x + Math.cos(f2) * 3.2, hy = J.f.y + Math.sin(f2) * 3.2; this.miss = Math.hypot(tx - hx, ty - hy) * K; wx += tx - hx; wy += ty - hy; }
    }
    const L = this.L || (this.L = { n: {}, f: {} }); L.n.sx = s.px - 2.7 + P[C.hip]; L.f.sx = s.px + 2.7 - P[C.hip]; L.n.sy = L.f.sy = s.py + 0.4; ik(L.n.sx, L.n.sy, P[C.nfx], -5.4 + P[C.nfy], 17.1, 15.1, -1, L.n); ik(L.f.sx, L.f.sy, P[C.ffx], -5.4 + P[C.ffy], 17.1, 15.1, -1, L.f);
    const staffA = P[C.st] + spin + tilt, behind = this.strikeK < 1.15 && spin < 5.95;      // from the wind-up until it comes round, the staff passes behind her head: it never crosses her face
    const far = H.kind === 'plant' ? P[C.hold] > 0.5 : H.kind === 'two' || H.kind === 'bow', carry = far && H.kind === 'plant', fore = carry && (this.strikeK < 0.4 || across > 0.3), air = this.w.rise + this.w.fall + this.w.hurt + this.w.apex > 0.5;
    const at = h => { const fa = Math.atan2(h.y - h.jy, h.x - h.jx); return [h.x + Math.cos(fa) * 3.2, h.y + Math.sin(fa) * 3.2]; }, gn = at(J.n), gf = at(J.f), gx = mix(gn[0], gf[0], hk), gy = mix(gn[1], gf[1], hk), staff = () => H.kind === 'plant' ? this.staff(gx, gy, staffA, (this.spin - this.pSpin), P[C.slide], wide) : this.held(H, gx, gy, staffA); this.grip = [gx, gy, staffA];
    this.cloth('cape', ch.capeB, ch.capeF);
    this.strip('braid', ch.braid, 8, 0, 57, 14);
    this.sway('tail', ch.tail, this.ch.tail, s.wx, s.wy, 0, -44.5, s.wa, 3, 6);
    if (H.kind === 'dual') { const fa = Math.atan2(J.f.y - J.f.jy, J.f.x - J.f.jx); this.held(H, J.f.x + Math.cos(fa) * 3.2, J.f.y + Math.sin(fa) * 3.2, staffA + H.st2, 1); } this.limb('arm_f', J.f, SHADE_A); if (!far) this.hand('f', J.f, H.kind === 'dual' ? 'hand_grip' : air ? 'hand_fan' : 'hand_open');
    this.limb('leg_f', L.f, SHADE); this.boot('boot_f', L.f, P[C.ffr], SHADE); this.rigid('knee', L.f.jx, L.f.jy, kneeAt(L.f), 0, 0, SHADE); if (carry && !fore) { staff(); this.hand('f', J.f, 'hand_grip'); }      // the staff stands beyond her far leg's foot, before her near one: between the two layers
    this.limb('leg_n', L.n, DROP); this.boot('boot_n', L.n, P[C.nfr]);
    this.torso(s); this.rigid('knee', L.n.jx, L.n.jy, kneeAt(L.n), 0, 0); this.sway('flap', ch.flap, this.ch.flap, s.wx, s.wy, 0, -44.5, s.wa, 3, 5, Math.max(L.n.jx, L.f.jx) - s.px);
    this.rigid('belt', s.wx, s.wy, s.wa, 0, -44.5, DROPB);
    this.strip('sash1', ch.sash1, 6, 0, 21, 6, DROPS); this.strip('sash0', ch.sash0, 6, 0, 27, 7, DROPS);
    const under = !carry && (behind || H.kind === 'bow'); if (under) staff(); if (fore) { staff(); this.hand('f', J.f, 'hand_grip'); }      // winding up, it is in front of her body and still behind her head. A bow is too tall to pass in front of her face
    this.head(P, s, alV); if (!fr) this.sway('lock', ch.lock, this.ch.lock, s.hx, s.hy, 0, -60, s.ha, 2, 6);
    // the weapon hangs on a hand slot: anything painted with its grip at (0, 2) fits
    if (!under && !carry) staff(); if (far && !carry) this.hand('f', J.f, 'hand_grip');
    this.limb('arm_n', J.n, DROP); this.hand('n', J.n, carry && air ? 'hand_open' : 'hand_grip'); this.rigid('pauldron', J.n.sx, J.n.sy, s.ta + clamp((Math.atan2(J.n.jy - J.n.sy, J.n.jx - J.n.sx) - Math.PI / 2) * 0.3, -0.4, 0.4), -5.6, -57, DROPS);
    const blinkInv = f.inv > 0 && f.stun <= 0 && Math.sin(this.t * 50) > 0 ? 0.55 : 1;
    R.endFigure({ glow: 0.25 + 0.5 * (this.energy || 0), alpha: blinkInv });
    if (this.strikeK < 1.25 && !this.plain && H.kind === 'plant') this.arc(R, gx, gy, staffA, spin);
    this.ribbons(R, 1); this.effects(R, alV);
    { const g = this.starAt; if (g && !this.plain) { const k = 0.32 + 0.12 * Math.sin(this.t * 3); this.spr('dot', g[0], g[1], 15, { add: 1, alpha: k }); } }
    if (UI && UI.mesh) this.mesh(R);
  }
  W(a, b, V, k) { V[k] = this.X + a * this.F * this.s.kx; V[k + 1] = this.Y + b * this.s.ky; }
  uv(p, tx, ty, V, k) { const A = this.M.A; V[k + 2] = (p.x + clamp(tx, 0.5, p.W - 0.5)) / A; V[k + 3] = (p.y + clamp(ty, 0.5, p.H - 0.5)) / A; }
  put(n, o) { const v = V.subarray(0, n[0]), i = I.subarray(0, n[1]); if (o && o.drop) this.R.mesh(this.tx, v, i, n[1], { cast: o.drop, alpha: 0.34 }, n[2], n[3]); this.R.mesh(this.tx, v, i, n[1], o, n[2], n[3]); if (this.UI && this.UI.mesh) this.parts.push([V.slice(0, n[0]), I.slice(0, n[1])]); }
  limb(name, j, o) { const p = this.M.parts[name]; PA.limb(j.sx, j.sy, j.jx, j.jy, j.x, j.y); this.put(grid(3, 12, (u, v, V, k) => { const ty = v * p.H, tx = u * p.W, s = (ty - p.a0 - p.oy) / (p.a1 - p.a0); PA.at(s, PT); const q = (tx - p.ax - p.ox) / this.S; this.W(PT.x + PT.ty * q, PT.y - PT.tx * q, V, k); this.uv(p, tx, ty, V, k); }), o); }
  boot(name, j, turn, o) {                                   // the shaft follows the shin, the foot follows the ground, and the ankle bends between them
    const p = this.M.parts[name], S = this.S, d = Math.atan2(j.y - j.jy, j.x - j.jx) - Math.PI / 2 - turn, sa = turn + Math.atan2(Math.sin(d), Math.cos(d)), ank = p.oy + p.ay;      // the short way round: kicked back past the horizontal the shin's angle jumps a whole turn, and the ankle was wound up through all of it
    const sheet = (nx, ny, y0, y1, at) => this.put(grid(nx, ny, (u, v, V, k) => { const tx = u * p.W, ty = mix(y0, y1, v), dx = (tx - p.ox - p.ax) / S, dy = (ty - ank) / S, a = at(dx, dy), c = Math.cos(a), q = Math.sin(a); this.W(j.x + dx * c - dy * q, j.y + dx * q + dy * c, V, k); this.uv(p, tx, ty, V, k); }), o);
    if (this.R.kind === 'Canvas 2D') { sheet(1, 1, ank - 2.4 * S, p.H, () => turn); sheet(1, 1, 0, ank - 0.6 * S, () => sa); return; }      // it would cut the bend into bands that fray at the heel: two stiff pieces that overlap are cleaner, and cheaper
    const toe = turn > 0.15 ? Math.min(0.5, turn - 0.15) : 0; sheet(4, 6, 0, p.H, (dx, dy) => { const w = sst(-4.5, 1.2, dy); return mix(sa, turn, w) - sst(3, 9, dx) * toe * w; });
  }
  hand(side, j, name) { const p = this.M.parts[name], fa = Math.atan2(j.y - j.jy, j.x - j.jx), a = name === 'hand_grip' ? fa - 0.33 : fa - Math.PI / 2, c = Math.cos(a), q = Math.sin(a); this.put(grid(1, 1, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, dx = (tx - p.ox) / this.S, dy = (ty - p.oy) / this.S; this.W(j.x + dx * c - dy * q, j.y + dx * q + dy * c, V, k); this.uv(p, tx, ty, V, k); }), side === 'f' ? SHADE_A : undefined); }
  torso(s) { const p = this.M.parts.torso, b = [s.nx, s.ny, s.cx, s.cy, s.wx, s.wy, s.px, s.py]; PA.pts(b, 4); const y0 = -60.4, y1 = -38; this.put(grid(4, 10, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, Y = (ty - p.oy) / this.S, t = (Y - y0) / (y1 - y0); PA.at(t, PT); const q = (tx - p.ox) / this.S; this.W(PT.x + PT.ty * q, PT.y - PT.tx * q, V, k); this.uv(p, tx, ty, V, k); })); }
  head(P, s, alV) {                                       // two paintings warped to the same turn and nod, the new one fading in over the old
    const h = this.hv, k = mix(Math.min(h.pk, h.k), h.k, alV); this.shown = h.n; if (h.from && k < 1) { this.headAt(P, s, h.from, 1); this.headAt(P, s, h, k); } else this.headAt(P, s, h, 1);
    const c = Math.cos(s.ha), q = Math.sin(s.ha), a = -8.5, b = -32; this.starAt = h.v === 'front' ? null : [this.X + (s.hx + a * c - b * q) * this.F * s.kx, this.Y + (s.hy + a * q + b * c) * s.ky];
  }
  headAt(P, s, h, alpha) {
    const sm = this.R.view.s * K < 0.9 && this.M.parts['s_' + h.n], p = sm || this.M.parts[h.n], S = sm ? this.M.Ss : this.S, g = p.grid, dp = clamp(P[C.hp] - PITCH[h.v], -0.2, 0.2), dy = P[C.tw] * 0.35 + clamp(this.HY - (YAW[h.v] || 0), -0.2, 0.2), c = Math.cos(s.ha), q = Math.sin(s.ha), sy = Math.sin(dy), spi = Math.sin(dp), HF = this.HF * h.g;
    this.put(grid(g.nx - 1, g.ny - 1, (u, w, V, k) => { const tx = u * p.W, ty = w * p.H, z = g.z[Math.round(w * (g.ny - 1)) * g.nx + Math.round(u * (g.nx - 1))]; const a = (tx - p.ox) / S + z * sy, b = (ty - p.oy) / S + 60 - z * spi, hx = a * c - b * q; V[k] = this.X + (s.hx * this.F + hx * HF) * s.kx; V[k + 1] = this.Y + (s.hy + a * q + b * c) * s.ky; this.uv(p, tx, ty, V, k); }), alpha < 1 ? { alpha } : undefined);
  }
  // a stiff piece turned about one of its points (x0, y0 in the painting's own figure units)
  rigid(name, x, y, a, x0, y0, o) { const p = this.M.parts[name], c = Math.cos(a), q = Math.sin(a); this.put(grid(1, 1, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, dx = (tx - p.ox) / this.S - x0, dy = (ty - p.oy) / this.S - y0; this.W(x + dx * c - dy * q, y + dx * q + dy * c, V, k); this.uv(p, tx, ty, V, k); }), o); }
  // a texture bent along a chain; y0..y1 of the painting run the length of the chain
  strip(name, D, n, y0, y1, rows, o) { const p = this.M.parts[name], m = this.F < 0 ? -1 : 1, kx = this.s.kx; PA.pts(D, n); this.put(grid(2, rows, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, t = ((ty - p.oy) / this.S - y0) / (y1 - y0); PA.at(t, PT); const q = (tx - p.ox) / this.S * K * m; V[k] = PT.x + PT.ty * q; V[k + 1] = PT.y - PT.tx * q; this.uv(p, tx, ty, V, k); }), o); }
  // a painting that keeps its own shape and is only pushed by how far its chain is from rest
  sway(name, D, c, ox, oy, x0, y0, ang, nx, ny, knee) {
    const p = this.M.parts[name], n = c.n, co = Math.cos(ang), si = Math.sin(ang), d = this.F < 0 ? -1 : 1, r = this.dev || (this.dev = new Float64Array(24)); let rx = r[0] = D[0], ry = r[1] = D[1]; for (let i = 0; i < n; i++) { const a = c.rest[i] * d; rx += Math.sin(a) * c.L[i]; ry += Math.cos(a) * c.L[i]; r[i * 2 + 2] = rx; r[i * 2 + 3] = ry; }
    const full = c.L.reduce((a, b) => a + b, 0) / K, top = name === 'lock' ? -86 : y0, push = knee > 0 ? clamp((knee - 5) / 9) : 0, seg = i => { const a = Math.atan2(D[i * 2 + 2] - D[i * 2], D[i * 2 + 3] - D[i * 2 + 1]) - c.rest[i] * d; return Math.atan2(Math.sin(a), Math.cos(a)); };
    this.put(grid(nx, ny, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, a = (tx - p.ox) / this.S - x0, Y = (ty - p.oy) / this.S, b = Y - y0; this.W(ox + a * co - b * si, oy + a * si + b * co, V, k); const t = clamp((Y - top) / full) * n, i = Math.min(n - 1, t | 0), q = t - i;
      const px = mix(r[i * 2], r[i * 2 + 2], q), py = mix(r[i * 2 + 1], r[i * 2 + 3], q), g0 = seg(Math.max(0, i - (q < 0.5 ? 1 : 0))), g1 = seg(Math.min(n - 1, i + (q < 0.5 ? 0 : 1))), g = -mix(g0, g1, q < 0.5 ? q + 0.5 : q - 0.5) * sst(0, 0.8, t), cg = Math.cos(g), sg = Math.sin(g), ex = V[k] - px, ey = V[k + 1] - py;     // rows turn with the chain, so cloth swings instead of shearing flat
      V[k] = mix(D[i * 2], D[i * 2 + 2], q) + ex * cg - ey * sg; V[k + 1] = mix(D[i * 2 + 1], D[i * 2 + 3], q) + ex * sg + ey * cg;
      if (push) { const e = push * clamp(b / 22) * clamp(b / 22); V[k] += e * 7 * d * K * (0.4 + 0.6 * u); V[k + 1] -= e * 6 * K; } this.uv(p, tx, ty, V, k); }), name === 'flap' ? DROPF : name === 'lock' ? DROPS : undefined);
  }
  cloth(name, B, F, len = 47, w0 = 10.5, w1 = 18, lo = 4.5, hi = 7) {                                     // a sheet hung from the shoulders between two chains; it keeps a real width, so it can fold but never collapse
    const p = this.M.parts[name], m = this.mid || (this.mid = new Float64Array(14)), wd = this.wd || (this.wd = new Float64Array(7)), d = this.F < 0 ? -1 : 1;
    for (let i = 0; i < 7; i++) { m[i * 2] = (B[i * 2] + F[i * 2]) / 2; m[i * 2 + 1] = (B[i * 2 + 1] + F[i * 2 + 1]) / 2; wd[i] = clamp(Math.hypot(F[i * 2] - B[i * 2], F[i * 2 + 1] - B[i * 2 + 1]) / 2, (lo + i * 0.75) * K, (hi + i * 1.7) * K); } PA.pts(m, 7);
    const tx0 = F[0] - B[0], ty0 = F[1] - B[1], l0 = Math.hypot(tx0, ty0) || 1;
    this.put(grid(6, 10, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, t = (ty - p.oy) / this.S / len; PA.at(t, PT); const e = (tx - p.ox) / this.S / mix(w0, w1, clamp(t)), f = clamp(t) * 6, i = Math.min(5, f | 0), w = mix(wd[i], wd[i + 1], f - i), h = sst(0, 0.3, t), nx = mix(tx0 / l0, PT.ty * d, h), ny = mix(ty0 / l0, -PT.tx * d, h), nl = Math.hypot(nx, ny) || 1; V[k] = PT.x + nx / nl * e * w; V[k + 1] = PT.y + ny / nl * e * w; this.uv(p, tx, ty, V, k); }));
  }
  staff(gx, gy, a, w, slide = 0, FA = this.FA) { const p = this.M.parts.staff, c = Math.cos(a), q = Math.sin(a), sc = 0.96, bend = clamp(w * 0.0016, -0.004, 0.004) * -1; this.put(grid(1, 10, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, Y = ((ty - p.oy) / this.S - 6) * sc + slide, X = (tx - p.ox) / this.S * sc + Y * Math.abs(Y) * bend; this.W(gx + X * c - Y * q * FA, gy + X * q + Y * c, V, k); this.uv(p, tx, ty, V, k); }), DROPS); }
  // any other weapon: its drawing lies along +x with the hand at the origin
  held(H, gx, gy, a, second) {
    const M = this.WM, p = M && M.parts[this.weapon]; if (!p) return; const c = Math.cos(a - Math.PI / 2), q = Math.sin(a - Math.PI / 2), dual = H.kind === 'dual', y0 = dual ? (second ? 3.75 : -10) : -p.oy / M.S, y1 = dual ? (second ? 16 : 3.75) : (p.H - p.oy) / M.S, off = second ? 7.5 : 0, x0 = -p.ox / M.S, x1 = (p.W - p.ox) / M.S;
    const n = grid(1, 1, (u, v, V, k) => { const X = mix(x0, x1, u) / K, yy = mix(y0, y1, v), Y = (yy - off) / K; this.W(gx + X * c * this.FA - Y * q, gy + X * q + Y * c, V, k); V[k + 2] = (p.x + p.ox + mix(x0, x1, u) * M.S) / M.A[0]; V[k + 3] = (p.y + p.oy + yy * M.S) / M.A[1]; }); this.R.mesh('weapons', V.subarray(0, n[0]), I.subarray(0, n[1]), n[1], second ? SHADE : undefined, 1, 1);
  }
  spr(name, x, y, w, o) { const p = this.M.parts[name], A = this.M.A; this.R.quad(this.tx, x - w / 2, y - w / 2, w, w, (p.x + 1) / A, (p.y + 1) / A, (p.x + p.W - 1) / A, (p.y + p.H - 1) / A, o); }
  arc(R, gx, gy, a, spin) {                               // the staff's path, painted in her wind
    const p = this.M.parts.arc, k = clamp(this.strikeK / 1.25), from = Math.max(0.0, spin - 2.3), to = Math.min(spin, TAU); if (to - from < 0.08) return; const base = a - spin, fade = 1 - sst(0.62, 1, k);
    if (R.kind === 'Canvas 2D') { const t = base + to, c = Math.cos(t) * 54, q = Math.sin(t) * 54, B = this.ab || (this.ab = new Float32Array(16)), at = (i, a, b, u, v) => { this.W(gx + a * c - b * q, gy + a * q + b * c, B, i); B[i + 2] = u; B[i + 3] = v; }; at(0, -1, -1, 0, 0); at(4, 1, -1, 1, 0); at(8, -1, 1, 0, 1); at(12, 1, 1, 1, 1); R.mesh(this.tx + '.arc', B, I, 6, { alpha: fade * sst(0, 1.4, to - from) }, 1, 1); return; }
    const n = grid(16, 2, (u, v, V, kk) => { const t = base + mix(from, to, u), r = mix(53, 18, v); this.W(gx + Math.sin(t) * r, gy - Math.cos(t) * r, V, kk); this.uv(p, u * p.W, v * p.H, V, kk); }), vv = V.subarray(0, n[0]), ii = I.subarray(0, n[1]); R.mesh(this.tx, vv, ii, n[1], { alpha: fade }, 16, 2); R.mesh(this.tx, vv, ii, n[1], { add: 1, alpha: 0.6 * fade }, 16, 2);
  }
  ribbons(R, front) {                                     // only the low ribbon passes in front of her, and only on the ground: her face stays clear
    for (const [i, t] of this.trail.entries()) { const p = this.M.parts['wind' + i], n = t.p.length, e = (this.energy || 0) * (t.al || 0); if (n < 6 || e < 0.05) continue; let a = 0; while (a < n - 1) { const s = t.p[a][2] >= 0 ? 1 : 0; let b = a; while (b < n - 1 && (t.p[b][2] >= 0 ? 1 : 0) === s) b++; if ((s && !i && this.airT <= 0 && this.landT > 0.42 ? 1 : 0) === front && b - a > 1) this.wisp(R, t.p, a, b, n, p, (i ? 3.0 : 3.9), 0.85 * e); a = Math.max(b, a + 1); } }
  }
  wisp(R, T, a, b, n, p, w, al) { let len = 0; for (let i = 1; i < n; i++) len += Math.hypot(T[i][0] - T[i - 1][0], T[i][1] - T[i - 1][1]); w *= clamp(len / 40); const m = Math.min(24, b - a), g = grid(m, 1, (u, v, V, k) => { const f = a + u * (b - a), i = Math.min(n - 2, f | 0), q = f - i, x = mix(T[i][0], T[i + 1][0], q), y = mix(T[i][1], T[i + 1][1], q), j = Math.max(0, i - 1), l = Math.min(n - 1, i + 2); let dx = T[l][0] - T[j][0], dy = T[l][1] - T[j][1]; const d = Math.hypot(dx, dy) || 1, r = f / (n - 1), h = w * Math.sin(Math.PI * clamp(r * 0.94 + 0.03)) * (v * 2 - 1); V[k] = x - dy / d * h; V[k + 1] = y + dx / d * h; this.uv(p, r * p.W, v * p.H, V, k); }); const vv = V.subarray(0, g[0]), ii = I.subarray(0, g[1]); R.mesh(this.tx, vv, ii, g[1], { alpha: al }, m, 1); R.mesh(this.tx, vv, ii, g[1], { alpha: al * 0.5, add: 1 }, m, 1); }
  effects(R, al) {
    for (const e of this.fx) {
      const k = clamp((e.t + al / 60) / e.d), o = 1 - Math.pow(1 - k, 2.4), p = this.M.parts.wind0;
      if (e.k === 'glint') { this.spr('glint', e.x, e.y, 40 * (0.5 + o * 0.7), { add: 1, alpha: 1 - k }); this.spr('dot', e.x, e.y, 60 * o + 10, { add: 1, alpha: (1 - k) * 0.7 }); }
      else for (const s of [-1, 1]) { const ring = e.k === 'ring', n = grid(10, 1, (u, v, V, kk) => { const a = ring ? (s > 0 ? 0 : Math.PI) + u * Math.PI : 0, r = ring ? 12 + 30 * o : 0; if (ring) { const q = r + (v * 2 - 1) * 4 * (1 - k); V[kk] = e.x + Math.cos(a) * q; V[kk + 1] = e.y + Math.sin(a) * q; } else { const x = s * (6 + (16 + 26 * o) * u) * e.s, y = -Math.sin(u * 2.6) * 11 * o * e.s - 1.5; V[kk] = e.x + x; V[kk + 1] = e.y + y + (v * 2 - 1) * 4.2 * (1 - k) * Math.sin(Math.PI * clamp(u * 0.9 + 0.1)); } this.uv(p, u * p.W, v * p.H, V, kk); }); R.mesh(this.tx, V.subarray(0, n[0]), I.subarray(0, n[1]), n[1], { alpha: (1 - k) * 0.95 }, 10, 1); }
    }
  }
  mesh(R) { const s = 0.35; for (const [v, ix] of this.parts) for (let i = 0; i < ix.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const A = ix[i + a] * 4, B = ix[i + b] * 4, dx = v[B] - v[A], dy = v[B + 1] - v[A + 1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * s, ny = dx / l * s; R.mesh('props', new Float32Array([v[A] + nx, v[A + 1] + ny, 0.07, 0.82, v[B] + nx, v[B + 1] + ny, 0.08, 0.82, v[A] - nx, v[A + 1] - ny, 0.07, 0.83, v[B] - nx, v[B + 1] - ny, 0.08, 0.83]), new Uint16Array([0, 1, 3, 0, 3, 2]), 6, { tint: [1, 0.4, 0.3], alpha: 0.7 }); } this.parts.length = 0; }
}
const TURN = { in: 0.75, tilt: 0.5, level: 0.8, up: -14 };      // the staff in a turn: how far in its hand comes; how far it leans out when upright, goes level when low, and is slid up through the hand when it goes over her head
const PITCH = { front: 0.02, quarter: 0.03, up: 0.34, halfup: 0.19, mid: 0.04, halfdown: -0.13, down: -0.3 }, YAW = { front: -0.52, quarter: -0.26 };
const kneeAt = l => { const a = Math.atan2(l.jy - l.sy, l.jx - l.sx), b = Math.atan2(l.y - l.jy, l.x - l.jx); return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) / 2 - Math.PI / 2; };
const DROPB = { drop: [-0.2, 1.3] }, DROPF = { drop: [-0.3, 2.6] }, lim0 = l => l, SHADE = { tint: [0.74, 0.73, 0.88] }, SHADE_A = { tint: [0.88, 0.87, 0.96] }, DROP = { drop: [-0.9, 1.7] }, DROPS = { drop: [-0.6, 1.5] };   // the far leg sits in shade, so the two sides never merge; the far arm reaches out into the light
export { K, TAU, clamp, mix, sst, C, OWN, own, RUN, loop, strikePose, applyHold, grid, V, I, PA, PT, ik, round, swing, PITCH, YAW, SHADE, SHADE_A, DROP, DROPS, DROPB, DROPF };
