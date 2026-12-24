// Kessa in play: painted parts on a bending skeleton. Same atlas format, same skeleton and same calls as Zahra's figure (createFigure, upload, reset, event, step, draw), so the game swaps one for the other with one switch.
// Reads the simulation, never writes to it. Beyond what the lab's simulation has, it understands the game's own fields when they are there: onRope, bomb, aimT, aimLen, and the events 'throw' and 'strike'
import { Chain } from './chain.js';
const K = 0.74, TAU = Math.PI * 2, PI = Math.PI;         // figure units (100 tall) to world units
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

/* ---------- poses. x forward, y down, feet on y = 0; angles in radians, + turns clockwise when she faces right ----------
   She is small because she never stands up: knees bent, chest over the front foot, heel off the ground. Everything is a spring about to go.
   channels: pelvis x, y | torso lean, curl | head x, y, roll, pitch | near foot x, y, turn | far foot | near wrist from its shoulder | far wrist | near knife angle, from straight up | squash | shoulder twist | far knife angle | - | hip twist */
const N = 24, C = { hip: 23, px: 0, py: 1, lean: 2, curl: 3, hx: 4, hy: 5, hr: 6, hp: 7, nfx: 8, nfy: 9, nfr: 10, ffx: 11, ffy: 12, ffr: 13, nhx: 14, nhy: 15, fhx: 16, fhy: 17, st: 18, sq: 19, tw: 20, sb: 21 };
const POSE = {
  idle:   [-1.6, 4.8, 0.3, -0.13,    3.2, 0.2, -0.12, 0.06,  -14, -1.8, 0.32,    10.5, 0, -0.02,    -4, 13.2,     15.6, 6.4,    -2.5, 1, -0.14, 0.86, 0, 1.2],   // a fencer's crouch: one knife held out in front, the other turned back along the forearm, the back heel already up
  antic:  [0.8, 11.5, 0.56, -0.06,   3, 0.8, -0.16, -0.1,    -11, 0, 0.1,        7.5, 0, 0,         -13, 7.5,     10, 12.5,      -1.4, 0.92, 0.1, 1.9],
  rise:   [4, -3, 0.16, -0.24,       0.4, -1, -0.2, 0.3,     10.5, -20.5, 0.25,  -13, 2.8, 1.3,     -6.5, 16.6,   12.5, -11.5,  -2.8, 1.07, -0.26, 0.3],   // one knee drawn up, the front knife thrown at the sky, everything else left behind
  apex:   [0.4, -3, 0.42, 0.4,       1.8, 1.8, 0.06, 0,      10.5, -20.5, 0.1,   -2, -18, 0.7,      9.5, 8.6,     13, 7.2,      -2.35, 0.97, 0.14, 2.0],   // rolled into a ball, knees to her chest, the knives crossed in front
  fall:   [-1, -2, 0.44, -0.3,       2.2, 0.6, -0.26, -0.14,  -20, -16, 1.35,    9.5, -9.5, -0.1,   -15.5, -4,      14.8, -9,      -1.3, 1.04, -0.2, 0.6],   // a cat dropped from a roof: belly down, back arched, one leg thrown out behind, both knives wide
  land:   [0.6, 17.5, 0.84, -0.04,   4.2, 1.4, -0.36, -0.04, -14.5, 0, 0.12,     12, 0, 0,          -14.4, -1,    11, 13.6,     -0.85, 0.86, -0.3, 1.95, 0, 1],   // folded right down over her knees, one knife up behind her like a sting
  brake:  [-5, 8.5, -0.1, 0.08,      1.4, 0.6, -0.02, 0,     -8, 0, 0.1,         14.5, 0, -0.25,    -13, 8.5,     15.4, 4,      -1.5, 0.97, 0.1, 0.9, 0, 0.4],
  skid:   [0, 10, 0, 0.02,           0.6, 0.8, 0, 0,         12.5, 0, -0.1,      -12.5, 0, 0.1,     -10, 11,      10, 11,       -2.1, 0.95, 0, 2.1],   // the one stance that is the same on both sides, so the mirror falls where nothing moves
  hurt:   [-3, 0, -0.6, -0.12,       -2, 0.6, -0.24, -0.02,  8, -7, -0.6,        12.5, -13, -0.75,  13, 8.5,      15.5, -2,     -2.6, 1, 0, 1.5],
};
// one weapon in the near hand: near wrist, far wrist, angle, shoulder twist for each pose
const OWN = { antic: [-7, 13.5, -9, 13, 4.38, 0], rise: [-9.5, 12.5, 17.4, 1.5, 3.95, 0], apex: [13.5, 4.5, 16.5, -1.5, 1.22, 0], fall: [14, 2.5, 17.6, -2.6, 1.84, 0], land: [10, 13, 7, 17, 1.28, 0], brake: [8.5, 12, -11, 8, 0.98, 0.22], skid: [9.5, 13, -10.5, 9, 1.32, 0], hurt: [12, 1, 14, -5, 1.74, 0] };
const own = (o, a) => { o[C.nhx] = a[0]; o[C.nhy] = a[1]; o[C.fhx] = a[2]; o[C.fhy] = a[3]; o[C.st] = a[4]; o[C.tw] = a[5]; };
for (const k in POSE) while (POSE[k].length < N) POSE[k].push(0);
// eight keys a cycle: near foot contact, down, passing, up, then the same for the far foot. Low and quick: a shorter stride than Zahra's, heels kicked high behind, chest thrown ahead of the feet. On the ground a foot goes back 70 units a cycle, exactly as far as she travels
const RUN = { len: 70,
  near: [[15.6, -0.8, -0.36], [6.85, 0, 0], [-1.9, 0, 0.06], [-10.65, -1.7, 0.55], [-18.6, -11, 1.35], [-14.5, -19, 1.8], [0.5, -17.5, 1.0], [12.4, -10, 0.0]],
  far:  [[15.6, -0.8, -0.36], [6.85, 0, 0], [-1.9, 0, 0.06], [-10.65, -1.7, 0.55], [-20, -14.5, 1.6], [-19, -25, 2.2], [-3.5, -23.5, 1.5], [12.4, -11, 0.05]],
  //      contact, down, passing, up | far contact, down, passing, up
  py:   [5.2, 8.6, 5.2, 0.4,     3.2, 4.8, 0.2, -1.8],
  px:   [2.6, 2.0, 3.4, 4.4,     3.2, 2.6, 3.7, 4.2],
  lean: [0.5, 0.62, 0.6, 0.48,   0.4, 0.45, 0.4, 0.38],
  curl: [-0.2, -0.1, -0.13, -0.2, -0.16, -0.08, -0.12, -0.18],
  tw:   [-0.44, -0.35, -0.02, 0.28, 0.46, 0.37, 0.04, -0.26],
  hip:  [1.9, 1.5, 0.1, -1.4,    -1.9, -1.5, -0.1, 1.4],
  hy:   [-0.9, 0.9, 1.1, -0.2,   -0.8, 0.6, 0.8, -0.3],
  hr:   [-0.12, -0.05, -0.09, -0.15, -0.13, -0.07, -0.1, -0.16],
  // both arms drive; the near knife lies back along the forearm and flashes behind her, the far one leads
  ax:   [-13.8, -12.8, -4.8, 6.2,  13.6, 13, 5.5, -6.8],
  ay:   [4.6, 6.4, 13.4, 11.2,     4.6, 6, 13, 11.4],
  bx:   [14.2, 13.4, 6.6, -5,      -12.4, -11.6, -3.6, 7.6],
  by:   [3.6, 5.4, 12.6, 12,       6.4, 8, 13.6, 10.6],
  as:   [-1.0, -1.1, -1.72, -2.25, -2.55, -2.48, -2.0, -1.4],
  bs:   [0.95, 1.05, 1.5, 1.95,    2.25, 2.15, 1.7, 1.2],
  // any other weapon, in the near hand: low and behind as her near leg reaches, high and forward as the far one does
  nhx:  [-4.5, -3, 3.5, 10,  13.5, 12.5, 7, 0.5],
  nhy:  [13.2, 13.8, 13.6, 10.5,  6.8, 8.2, 11.5, 13],
  st:   [1.68, 1.7, 1.54, 1.28,  1.06, 1.06, 1.24, 1.5],
  fhx:  [15.5, 14, 6, -5,         -13.5, -13, -5, 8],
  fhy:  [1.5, 4.5, 11, 13,        8, 9.5, 13.2, 9] };
const loop = (L, t) => { const n = L.length, f = (t - Math.floor(t)) * n, i = f | 0, k = f - i, g = j => L[(i + j + n) % n], a = g(-1), b = g(0), c = g(1), d = g(2), q = (p0, p1, p2, p3) => 0.5 * (2 * p1 + (p2 - p0) * k + (2 * p0 - 5 * p1 + 4 * p2 - p3) * k * k + (3 * p1 - p0 - 3 * p2 + p3) * k * k * k); return Array.isArray(b) ? b.map((_, m) => q(a[m], b[m], c[m], d[m])) : q(a, b, c, d); };
function runPose(o, ph, twin) {
  const n = loop(RUN.near, ph), f = loop(RUN.far, ph + 0.5), q = k => loop(RUN[k], ph);
  const v = [q('px'), q('py'), q('lean'), q('curl'), 3.6, q('hy'), q('hr'), 0.03, n[0], Math.min(0, n[1]), n[2], f[0], Math.min(0, f[1]), f[2], ...(twin ? [q('ax'), q('ay'), q('bx'), q('by'), q('as')] : [q('nhx'), q('nhy'), q('fhx'), q('fhy'), q('st')]), 1, q('tw'), twin ? q('bs') : 0, 0, q('hip')];
  for (let i = 0; i < N; i++) o[i] = v[i];
}
// on a rope, which hangs at x = 0: she hugs it from behind, far hand high, near hand by her chin, hands and feet changing over with the distance climbed
function climbPose(o, ph) {
  const s = Math.sin(ph * TAU), c = Math.sin(ph * TAU + 0.9), v = [-12.5, 1 + 1.2 * Math.sin(ph * 2 * TAU), 0.1 + 0.06 * s, -0.12, 1.6, 0.5 * s, -0.1 + 0.05 * s, 0.22, 0.4, -10 + 6.5 * c, -0.5, 2.4, -13.5 - 6.5 * c, -0.35, 16.2, 1 - 5.6 * s, 7, -11.5 + 6 * s, -2.2, 1, 0.2 * s, 0.9, 0, 1.4 * c];
  for (let i = 0; i < N; i++) o[i] = v[i];
}
// the strike. With her own knives it is one-two: first the near one, cut up from below; then the far one, chopped down. k runs 0..END, 1 is when the game's swing ends; the next strike may break in at any time (see from)
const END = 1.66;
function strikePose(o, k, legs, twin, alt) {
  const w = sst(0, 0.13, k) * (1 - sst(0.13, 0.36, k)), g = 1 - Math.pow(1 - clamp((k - 0.1) / 0.5), 2.6), a = sst(0.5, 1.1, k), e = sst(1.0, END, k); let v;
  const base = (nx, ny, fx, fy, st, tw, sb) => [-3.2 * w + 7.5 * g, 4.8 + 4.4 * g, 0.3 - 0.22 * w + 0.3 * g, -0.13, 3.2, 0.5, -0.12 - 0.1 * g, 0, -14 - 2.5 * g, -1.8 + 1 * g, 0.3 + 0.15 * g, 10.5 + 5.5 * g, 0, 0, nx, ny, fx, fy, st, 1 + 0.03 * w - 0.02 * g, tw, sb, 0, 1.2 * (1 - g)];
  if (twin && !alt) { const t = mix(-1.5, 1.62, g), r = mix(12.5, 17.8, g); v = base(Math.sin(t) * r, Math.cos(t) * r + 0.6, mix(15.6, -6, g), mix(7.2, 11, g), -1.2 - 0.25 * w - 3.75 * g - 0.4 * a, 0.5 * g - 0.42 * w, 0.92 + 1.7 * g); }
  else if (twin) { const t = mix(2.7, 1.28, g), r = mix(9, 18, g); v = base(mix(-5, -13.5, g), mix(12.4, 5.5, g), Math.sin(t) * r, Math.cos(t) * r, mix(-2.0, -1.05, g), -0.5 * g + 0.4 * w, mix(-0.35, 2.05, g) + 0.35 * a); }
  else v = base(mix(-10, 15.5, g), mix(-3, 5, g) + 5 * Math.sin(g * PI), 4 - 12 * g, 10, 0.78 + 0.42 * g, 0.3 * g - 0.25 * w, 0);
  for (let i = 0; i < N; i++) v[i] = mix(v[i], POSE.idle[i], e);
  for (let i = 0; i < N; i++) if (legs || (i !== C.py && i !== C.px && !(i >= C.nfx && i <= C.ffr))) o[i] = v[i];
}
const spinAt = (k, full) => full ? -1.5 * sst(0, 0.15, k) + (1.5 + TAU) * (k < 0.15 ? 0 : 1 - Math.pow(1 - clamp((k - 0.15) / 0.95), 2.4)) : -1.3 * sst(0, 0.15, k) + 2.5 * sst(0.13, 0.5, k) - 1.2 * sst(0.8, 1.5, k);       // the staff goes all the way round, as its description promises; anything else swings and comes back

/* ---------- how each of the 12 weapons is held ----------
   Her own knives are painted in her atlas. Every other weapon says how it is held here, and the poses stay the same.
   kind: twin (her knives, one in each hand), one (near hand, far hand free), two (both hands on the shaft), bow (near hand on the string, far hand on the bow)
   st: weapon angle at rest; hand2: how far along the weapon the far hand holds, in world units; n, f: near and far wrist at rest, from the shoulder; run: how much of the arm's pumping the weapon keeps */
const REST_A = a => PI / 2 + a;
export const HOLD = {
  daggers: { kind: 'twin' },
  staff:   { kind: 'two', st: REST_A(-0.5), hand2: 13,   n: [1.5, 15.6],   run: 0.35, full: 1 },
  hammer:  { kind: 'two', st: REST_A(-0.36), hand2: 13,  n: [1.5, 15.6],   run: 0.35 },
  pick:    { kind: 'two', st: REST_A(-0.12), hand2: 13,  n: [1.5, 15.6],   run: 0.25 },
  bow:     { kind: 'bow', st: REST_A(0.12),  hand2: 23,  n: [-3.5, 11.4],  run: 0.1 },
  mace:    { kind: 'one', st: REST_A(-0.5),  n: [7.5, 13.2], f: [4.5, 12.8], run: 0.8 },
  sickle:  { kind: 'one', st: REST_A(-0.1),  n: [9, 13.6],   f: [4.5, 12.8], run: 0.5 },
  hook:    { kind: 'one', st: REST_A(-0.5), n: [7.5, 13.2], f: [4.5, 12.8], run: 0.8 },
  rod:     { kind: 'one', st: REST_A(-0.5),  n: [7.5, 13.2], f: [4.5, 12.8], run: 0.8 },
  fan:     { kind: 'one', st: REST_A(0.12),  n: [10, 12.6],  f: [4.5, 12.8], run: 0.4 },
  rang:    { kind: 'one', st: REST_A(-0.1),  n: [9, 13.4],   f: [4.5, 12.8], run: 0.5 },
  whip:    { kind: 'one', st: REST_A(-0.4),  n: [7, 12.2],   f: [4.5, 12.8], run: 0.9 },
};
// a hold only touches arms and weapon: the idle's arms are replaced, the other poses are bent towards the weapon's own angle
function applyHold(P, H, w, sum) {
  if (H.kind === 'twin') return; const idle = (w.idle + w.brake * 0.4) / sum, st = P[C.st], up = Math.round((st - H.st) / TAU) * TAU, two = H.kind === 'two' || H.kind === 'bow', still = clamp(1 - (w.rise + w.antic + w.apex + w.fall + w.hurt) / sum);
  const k = mix(1 - (H.run || 0), 1, idle) * (two ? 1 : Math.max(idle, still)); P[C.st] = mix(st, H.st + up, two ? Math.max(k, 0.75) : k);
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

// the crest at rest, from straight up and backwards: { b, fan: where each blade goes when she faces us, freq, trail }. Stiff: it lies down in the wind of a run and snaps back
const CREST_N = 5, FANS = [0.1, -0.62, 0.72, -1.2, 1.3];
export async function createFigure(Q) {
  const pic = f => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = new URL(f, import.meta.url); }), js = f => fetch(new URL(f, import.meta.url)).then(r => r.json());
  const [M, img] = await Promise.all([js('../art/atlas.json'), pic('../art/atlas.webp')]), Z = new Kessa(M, img);
  Z.loadWeapons = async R => { if (!Z.WM) { [Z.WM, Z.wimg] = await Promise.all([js('../art/weapons-test.json'), pic('../art/weapons-test.webp')]); } R.texture('weapons', Z.wimg); }; return Z;     // the game's present weapon drawings: only for checking the holds, only when asked for
}
export class Kessa {
  constructor(M, img) {
    this.tex = 'kessa'; this.M = M; this.img = img; this.S = M.S; this.t = 0; this.P = new Float64Array(N); this.pP = new Float64Array(N); this.tmp = new Float64Array(N); this.from = new Float64Array(N); this.state = 'idle';
    this.w = { idle: 1, run: 0, antic: 0, rise: 0, apex: 0, fall: 0, land: 0, brake: 0, skid: 0, hurt: 0, climb: 0 }; this.wv = {}; this.brakeT = 9; this.bank = this.pBank = 0; this.landRun = false; this.dip = this.dipV = this.nod = this.tall = 0; this.hv = { n: 'head_mid_smile', v: 'mid', g: 1, from: null, k: 1, d: 0.25 }; this.phase = 0; this.climbed = 0; this.face = 1; this.pFace = 1; this.spin = 0; this.pSpin = 0; this.strikeK = 9; this.alt = 1; this.cut = null; this.landT = 9; this.jumpT = 9; this.airT = 0; this.landV = 0; this.calm = false; this.wind = 1;
    this.om = { antic: 105, land: 48, hurt: 74, skid: 64, brake: 34, run: 46, rise: 44, apex: 30, fall: 28, idle: 26, climb: 46 };      // how fast each pose is reached
    this.weapon = 'daggers'; this.blink = 2.2; this.idleT = 0; this.parts = []; this.carry = this.pCarry = 0; this.aim = this.pAim = 0; this.throwK = 9; this.ears = 0;
    // copies of her: how many may be seen at once. One unless told otherwise: the game raises it to 3 on its high tier only. Reduced motion shows none
    this.maxGhosts = 1; this.ghosts = []; this.slot = 0; this.want = null; this.runT = 0;
    // hair and cloth. Lengths in world units; rest angles for facing right, from straight down, minus is behind her
    const k = K, c = this.ch = {
      sash0: new Chain({ n: 6, len: 46 * k, taper: 0.15, freq: [4.0, 3.1], damp: 0.33, drag: 0.5, trail: 1.25, inertia: 0.045, couple: 0.6, rest: [-1.2, -1.25, -1.4, -1.85, -2.4, -2.75], limit: [-3.3, 0.7] }),
      sash1: new Chain({ n: 4, len: 25 * k, freq: [5.2, 3.8], damp: 0.26, drag: 0.8, trail: 1.5, inertia: 0.032, couple: 0.55, rest: [-0.5, -0.36, -0.34, -0.6], limit: [-2.4, 1.0] }),
      tail: new Chain({ n: 3, len: 24 * k, freq: [5, 3.8], damp: 0.34, drag: 1.5, inertia: 0.022, couple: 0.5, rest: [0, 0, 0], limit: [-1.6, 0.5] }),
      flap: new Chain({ n: 3, len: 25 * k, freq: [6, 4.4], damp: 0.34, drag: 1.1, inertia: 0.02, couple: 0.5, rest: [0, 0, 0], limit: [-0.9, 0.9] }),
    };
    this.crest = []; for (let i = 0; i < CREST_N; i++) { const p = M.parts['crest' + i], q = i / (CREST_N - 1); this.crest.push(c['crest' + i] = new Chain({ n: 3, len: p.len * k, freq: [7.6 - q * 0.8, 6.2 - q * 0.6], damp: 0.4, drag: 0.7, trail: 4.4 - q * 1.6, inertia: 0.05, couple: 0.5, rest: [0, 0, 0], limit: [0, 0] })); this.crest[i].b = p.b; this.crest[i].at = p.root; this.crest[i].fan = FANS[i]; }
    this.give = 0; this.giveV = 0; this.pvx = 0; this.fx = []; this.J = { n: {}, f: {} };
  }
  upload(R) {
    R.texture(this.tex, this.img, true, true); if (this.wimg) R.texture('weapons', this.wimg); if (R.kind !== 'Canvas 2D') return;
    // Canvas 2D has no bent quads to spare: the arc of the strike is wrapped round once, here, and only turned while playing
    const p = this.M.parts.arc, W = 288, src = document.createElement('canvas'); src.width = p.W; src.height = p.H; const g = src.getContext('2d', { willReadFrequently: true }); g.drawImage(this.img, p.x, p.y, p.W, p.H, 0, 0, p.W, p.H); const a = g.getImageData(0, 0, p.W, p.H).data, c = document.createElement('canvas'); c.width = c.height = W; const q = c.getContext('2d'), o = q.createImageData(W, W), D = o.data;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const dx = (x + 0.5 - W / 2) * 108 / W, dy = (y + 0.5 - W / 2) * 108 / W, r = Math.hypot(dx, dy), v = (53 - r) / 30; if (v < 0 || v >= 1) continue; let t = Math.atan2(dx, -dy); if (t > 0) t -= TAU; const u = 1 + t / 2.1; if (u < 0) continue; const i = ((v * p.H | 0) * p.W + Math.min(p.W - 1, u * p.W | 0)) * 4, k = (y * W + x) * 4; for (let j = 0; j < 4; j++) D[k + j] = a[i + j]; }
    q.putImageData(o, 0, 0); R.texture(this.tex + 'Arc', c);
  }
  reset(S) { this.P.set(POSE.idle); this.pP.set(this.P); const f = S.f; this.x = f.x; this.y = f.y; this.fy = f.y; this.ghosts.length = 0; this.want = null; this.strikeK = this.throwK = 9; this.idleT = 0; this.carry = this.pCarry = f.bomb ? 1 : 0; this.roots(this.P, f.x, f.y, f.dir, this.face = this.pFace = f.dir); this.bristle(this.P, f.dir); for (const k in this.ch) { const c = this.ch[k]; if (!c.at) c.setRest(f.dir); c.place(this.rt[k][0], this.rt[k][1]); } }
  event(e, S) {
    const f = S.f;
    if (e.k === 'teleport') { this.copy(0.6, 0.42); for (const k in this.ch) this.ch[k].shift(e.dx, e.dy); this.x += e.dx; this.y += e.dy; this.fy += e.dy; this.fx.push({ k: 'ring', x: f.x, y: f.y - 26, t: 0, d: 0.35 }); }
    if (e.k === 'jump' || e.k === 'hop') { this.jumpT = 0; this.w.antic = Math.max(this.w.antic, 0.5); this.wv.antic = 9; this.copy(0.5, 0.3); this.fx.push({ k: 'puff', x: f.x, y: f.y, t: 0, d: 0.34, s: 1 }); }
    // a landing is judged once, at touchdown: running she takes the weight in her stride, standing she folds up under it
    if (e.k === 'land') { this.landT = 0; this.landV = clamp(e.v / 640, 0.35, 1.15); this.landRun = Math.abs(f.vx) > 0.6 * S.T.speed; if (this.landRun) this.dipV += 150 * this.landV; this.fx.push({ k: 'puff', x: f.x, y: f.y, t: 0, d: 0.36, s: 0.7 + this.landV * 0.6 }); }
    if (e.k === 'strike') { this.chain = this.strikeK < 1.5; this.from.set(this.P); this.fromSpin = this.strikeK < END ? this.spin : 0; this.alt = e.alt !== undefined ? e.alt : this.strikeK < 4 ? this.alt ^ 1 : 0; this.strikeK = 0; this.spin = this.pSpin = 0; }
    if (e.k === 'throw') { this.throwK = 0; this.copy(0.45, 0.28); }
    if (e.k === 'hit') this.fx.push({ k: 'glint', x: e.x, y: e.y, t: 0, d: 0.2 });
    if (e.k === 'hurt') this.fx.push({ k: 'glint', x: f.x, y: f.y - 34, t: 0, d: 0.22 });
  }
  copy(a, d) { if (!this.calm && this.maxGhosts > 0) this.want = { a, d }; }      // the next frame drawn is kept as a copy of her, and left behind
  /* one visual step, always 1/60 s */
  step(S) {
    const dt = 1 / 60, f = S.f, dir = f.dir, w = this.w, sp = f.vx / S.T.speed, v = Math.abs(sp), rope = !!f.onRope; this.t += dt; this.calm = S.calm;
    this.pP.set(this.P); this.pFace = this.face; this.pSpin = this.spin; this.pCarry = this.carry; this.pAim = this.aim; this.px = this.x; this.py = this.y; this.x = f.x; this.y = f.y;
    this.landT += dt; this.jumpT += dt; this.airT = f.grounded ? 0 : this.airT + dt;
    this.phase += Math.abs(f.vx) * dt / (RUN.len * K); if (v < 0.02 && w.run < 0.04) this.phase = 0.86;                                   // steps are paid for in distance, so feet do not slide
    if (rope) this.climbed += (this.fy - f.y) / (30 * K); this.fy = f.y;
    // which pose wants to be shown
    let s = 'idle'; if (f.stun > 0) s = 'hurt'; else if (rope) s = 'climb'; else if (!f.grounded) s = this.jumpT < 0.05 ? 'antic' : f.vy < -170 ? 'rise' : f.vy < 190 ? 'apex' : 'fall'; else if (!this.landRun && this.landT < 0.06 + 0.08 * this.landV && v < 0.7) s = 'land'; else if (f.turning || (v > 0.3 && (Math.sign(f.vx) !== dir || this.face * dir < 0.75 && w.skid > 0.2))) s = 'skid'; else if (!f.moving && (v > 0.08 || this.brakeT < 0.075) && w.run + w.brake > 0.3) s = 'brake'; else if (v > 0.08) s = 'run';
    if (s === 'skid') { if (this.state !== 'skid') this.copy(0.5, 0.3); if (w.run < 0.45) this.phase = Math.floor(this.phase) + 0.02; }                        // she pushes off out of the wide stance: the first step of the new run is a contact, legs already apart. The clock is set while the run is hardly seen, or her legs would jump
    this.brakeT = s === 'brake' && v > 0.08 ? 0 : this.brakeT + dt;
    this.runT = s === 'run' && v > 0.85 ? this.runT + dt : 0; if (this.runT > 0.13) { this.runT = 0; this.copy(0.34, 0.3); }       // running flat out she sheds a copy every other stride
    this.state = s; const om = this.om[s]; let sum = 0;
    // weights ease in and out on a critically damped spring: no pose ever arrives at full speed in its first tick
    for (const k in w) { const g = k === s ? 1 : 0, x = w[k] - g, q = ((this.wv[k] || 0) + om * x) * dt, e = 1 / (1 + om * dt + 0.48 * (om * dt) ** 2 + 0.235 * (om * dt) ** 3); this.wv[k] = ((this.wv[k] || 0) - om * q) * e; w[k] = clamp(g + (x + q) * e); if (w[k] === 0 || w[k] === 1) this.wv[k] = 0; sum += w[k]; }
    if (sum < 1e-3) { w[s] = sum = 1; }
    const P = this.P, T = this.tmp, H = HOLD[this.weapon], twin = H.kind === 'twin'; P.fill(0);
    let na = 0, nr = 0, fa = 0, fr = 0; for (const k in w) { if (w[k] < 0.002) continue; if (k === 'run') { runPose(T, this.phase, twin); const g = mix(0.45, 1, clamp(v)); for (const i of [C.nfx, C.ffx]) T[i] *= g; } else if (k === 'climb') climbPose(T, this.climbed); else { const Z = POSE[k]; for (let i = 0; i < N; i++) T[i] = Z[i]; if (!twin && OWN[k]) own(T, OWN[k]); } for (let i = 0; i < N; i++) P[i] += T[i] * w[k] / sum; let a = Math.atan2(T[C.nhx], T[C.nhy]); if (a > 2.2) a -= TAU; na += a * w[k]; nr += Math.hypot(T[C.nhx], T[C.nhy]) * w[k]; a = Math.atan2(T[C.fhx], T[C.fhy]); fa += a * w[k]; fr += Math.hypot(T[C.fhx], T[C.fhy]) * w[k]; }
    if (twin) { round(na / sum, nr / sum, P[C.nhx], P[C.nhy], PT); P[C.nhx] = PT.x; P[C.nhy] = PT.y; round(fa / sum, fr / sum, P[C.fhx], P[C.fhy], PT); P[C.fhx] = PT.x; P[C.fhy] = PT.y; }      // hands go round the shoulder, never through it
    applyHold(P, H, w, sum);
    // waiting, she is never still: she bounces on her toes, the front knife draws small circles
    { const a = this.t * 4.6, i = w.idle / sum * (this.calm ? 0.5 : 1); P[C.py] += Math.sin(a) * 0.8 * i; P[C.hy] += Math.sin(a - 0.7) * 0.5 * i; P[C.nhy] += Math.sin(a - 0.4) * 0.6 * i; P[C.lean] += Math.sin(a * 0.5) * 0.016 * i; P[C.fhx] += Math.sin(a * 0.5 + 0.6) * 0.7 * i; P[C.fhy] += Math.cos(a * 0.5 + 0.6) * 0.7 * i; if (twin) { P[C.sb] += Math.sin(a * 0.5) * 0.09 * i; P[C.st] += Math.sin(a - 0.8) * 0.04 * i; } P[C.hr] += Math.sin(a * 0.5 + 1) * 0.02 * i; P[C.nfy] += Math.min(0, Math.sin(a)) * 0.7 * i; }
    { const g = f.grounded || rope; this.nod += ((g ? 0 : clamp(-f.vy / 2600, -0.2, 0.16)) - this.nod) * 0.4; this.tall += ((g ? 0 : clamp(Math.abs(f.vy) / 9000, 0, 0.05)) - this.tall) * 0.3; P[C.hp] += this.nod; P[C.sq] += this.tall; }     // speed stretches her and tips her head, and both take a few ticks to come and go
    // the body has weight of its own: a hard stop throws it forward, it comes back, passes and settles, a beat ahead of the sash
    { const dv = clamp((f.vx - this.pvx) * dir, -120, 120); this.pvx = f.vx; if (f.grounded && !f.turning) this.giveV -= dv * (dv < 0 ? 0.017 : 0.006); this.giveV += (-this.give * 260 - this.giveV * 12.5) * dt; this.give = clamp(this.give + this.giveV * dt, -0.2, 0.24); const g = this.give * (1 - w.hurt / sum); P[C.lean] += g; P[C.px] += g * 9; P[C.py] += Math.abs(g) * 7; P[C.hr] += g * 0.45 + this.giveV * 0.02; }
    { this.dipV += (-this.dip * 420 - this.dipV * 30) * dt; this.dip = clamp(this.dip + this.dipV * dt, -2, 8); if (f.grounded) { P[C.py] += this.dip; P[C.hy] += this.dip * 0.22; P[C.lean] += this.dip * 0.012; } }
    // a bomb rides on her head: both hands go up to steady it, the knives go away. Winding up she leans back under it; the throw is a whole-body flick
    this.carry += clamp((f.bomb || this.throwK < 0.25 ? 1 : 0) - this.carry, -0.2, 0.25); const aimed = f.bomb && f.aimT > 0 ? 1 - f.aimT / (f.aimLen || 0.5) : 0; this.aim += clamp(aimed - this.aim, -0.3, 0.3);
    if (this.throwK < 1) this.throwK += dt / 0.3;
    if (this.carry > 0.001 || this.throwK < 1) {
      const k = this.throwK, c = rope ? 0 : this.carry, u = this.aim, h = k < 1 ? sst(0, 0.32, k) : 0, back = k < 1 ? 1 - sst(0.5, 1, k) : 0, q = Math.max(c, k < 1 ? back : 0), nx = mix(-10.5 - 1.5 * u, 14, h), ny = mix(-13.6 - 2.6 * u, 9.5, h), fx = mix(12 - 3 * u, 17.4, h), fy = mix(-12.6 - 3 * u, 4, h);
      const set = (i, t) => { P[i] = mix(P[i], t, q); }; swing(P[C.nhx], P[C.nhy], nx, ny, q, PT); P[C.nhx] = PT.x; P[C.nhy] = PT.y; set(C.fhx, fx); set(C.fhy, fy); P[C.lean] += q * (-0.16 - 0.24 * u + 0.62 * h); P[C.px] += q * (-3 * u + 6 * h); P[C.py] += q * (1.5 + 3 * u); set(C.hr, -0.02 - 0.05 * u + 0.12 * h); set(C.tw, 0.3 * h - 0.1 * u);
    }
    // strike over whatever the legs are doing
    if (this.strikeK < END) {
      this.strikeK += dt / Math.max(0.09, f.swingDur || 0.18); const k = this.strikeK, chained = this.chain && k < 0.4; T.set(P); strikePose(T, k, f.grounded && v < 0.3, twin, this.alt); const g = (this.chain ? 1 : sst(-0.04, 0.26, k)) * (1 - sst(1.1, END, k));
      const an = (i, j) => { swing(P[i], P[j], T[i], T[j], g, PT); T[i] = P[i] = PT.x; T[j] = P[j] = PT.y; }; if (twin) { an(C.nhx, C.nhy); if (T[C.fhy] > -4) an(C.fhx, C.fhy); }
      for (let i = 0; i < N; i++) P[i] += (T[i] - P[i]) * g; if (chained) { const q = 1 - sst(0, 0.4, k); for (let i = 0; i < N; i++) if (i < C.nfx || i > C.ffr) P[i] = mix(P[i], this.from[i], q); }     // a second strike that breaks in on the first starts from where the arms are
      if (this.pk < 0.14 && k >= 0.14) this.copy(0.5, 0.26); this.pk = k; this.spin = twin || H.kind === 'bow' ? 0 : spinAt(Math.min(k, H.full ? 1.15 : END), H.full); if (k >= END) this.spin = this.pSpin = 0; else if (H.full && k > 1.15) this.spin = this.pSpin = TAU;
    } else { this.spin = 0; this.pk = 0; }
    // turning: the head leads through the front view, the body follows
    this.face += clamp(dir - this.face, -0.36, 0.36);
    // face: acted by what is happening
    this.idleT = s === 'idle' && this.strikeK >= END && !f.bomb ? this.idleT + dt : 0; this.blink -= dt; if (this.blink < -0.1) this.blink = 1.3 + ((Math.sin(this.t * 91.7) + 1) * 1.2);
    let ex = 'smile'; if (s === 'hurt') ex = 'pain'; else if (this.strikeK < 1.2 || this.throwK < 0.7) ex = 'focus'; else if (f.bomb) ex = 'startle'; else if (s === 'land' && this.landV > 0.9) ex = 'blink'; else if (s === 'apex' || s === 'rise') ex = 'joy'; else if (s === 'fall' && f.vy > 700) ex = 'startle'; else if (this.idleT > 3 && (this.idleT - 3) % 7 < 1.6) ex = 'scorn'; if (ex === 'smile' && this.blink < 0) ex = 'blink'; if (this.force) ex = this.force; this.ex = ex; this.pickHead(P);
    /* chains */
    const d = Math.sign(this.face) || dir, gust = this.wind * (this.calm ? 0.35 : 1), g1 = Math.sin(this.t * 1.7) * 0.6 + Math.sin(this.t * 2.9 + 1) * 0.4; this.pBank = this.bank; this.bank = 0.3 * w.skid / sum; const ln = P[C.lean]; P[C.lean] += this.bank * dir * (this.face < 0 ? -1 : 1); this.roots(P, f.x, f.y, dir, this.face);
    // the crest speaks for her: flat like the ears of an angry cat when she strikes or carries a bomb, up when she is startled or delighted
    const ears = this.force ? 0 : ex === 'focus' ? 0.34 : ex === 'pain' ? 0.5 : f.bomb ? 0.55 : ex === 'startle' ? -0.22 : ex === 'joy' ? -0.1 : ex === 'scorn' ? 0.12 : 0; this.ears += (ears - this.ears) * 0.2; this.bristle(P, d, gust); P[C.lean] = ln;
    const air = { x: -d * 7 * gust * (0.6 + 0.6 * g1), y: 0 }, drop = f.grounded || rope ? 0 : Math.max(0, f.vy), sail = { x: air.x - d * drop * 0.62, y: drop * 0.62 }, q = this.ch, floor = this.floor || (this.floor = [{ x: 0, y: 0, r: 600 }]), flick = i => gust * 0.05 * i * Math.sin(this.t * 2.6 - i * 0.75) * d, wave = i => gust * 0.085 * Math.sin(this.t * 3.1 - i * 1.05) * d;
    floor[0].x = f.x; floor[0].y = f.y + 598.5;
    for (const k in q) { const c = q[k]; if (!c.at) { const lim = c.lim0 || (c.lim0 = c.limit); c.limit = d > 0 ? lim : [-lim[1], -lim[0]]; c.setRest(d, k === 'sash0' ? flick : wave); } c.step(this.rt[k][0], this.rt[k][1], c.at || k === 'sash0' ? air : sail, k.startsWith('sash') && f.grounded ? floor : null); }     // the floor is the top of a very large ball: a sash that swings low in a turn is swept along it
    for (const e of this.fx) e.t += dt; this.fx = this.fx.filter(e => e.t < e.d); for (const g of this.ghosts) g.t += dt; this.ghosts = this.ghosts.filter(g => g.t < g.d);
  }
  // where the five blades want to point. They are measured over the top of the head, never under it, so a turn throws the crest across the crown and it cannot pass through her face
  bristle(P, d, gust = 0) {
    const F = this.face, s = this.skel(P), q = Math.abs(F), e = this.ears || 0; for (const [i, c] of this.crest.entries()) { const b = c.b * F + c.fan * (1 - q) + (P[C.hp] * 0.55 - s.ha + e * (1 - 0.12 * i)) * F, w = gust * 0.035 * Math.sin(this.t * 3.4 - i * 0.8); for (let j = 0; j < 3; j++) c.restNow[j] = PI + b + (w + e * 0.1) * F * j; c.limit = F > 0 ? [PI - 0.75, PI + 2.75] : [PI - 2.75, PI + 0.75]; }
  }
  /* where everything hangs from, for a set of channels */
  roots(P, x, y, dir, face) {
    const s = this.skel(P), W = (a, b) => [x + a * face * s.kx, y + b * s.ky], h = (a, b) => { const c = Math.cos(s.ha), q = Math.sin(s.ha); return W(s.hx + a * c - b * q, s.hy + a * q + b * c); }, w = (a, b) => { const q = Math.cos(s.wa), r = Math.sin(s.wa); return W(s.wx + a * q - b * r, s.wy + a * r + b * q); };
    const o = this.rt = { sash0: w(-5.6, 0.9), sash1: w(-4.4, 1.4), tail: w(-0.5, 0), flap: w(1, 0) }; for (const [i, c] of this.crest.entries()) { const q = Math.abs(face), b = c.b * q + c.fan * (1 - q) + (this.ears || 0) * 0.5; o['crest' + i] = h(-Math.sin(b) * c.at - 1.2 * q, -19.8 - Math.cos(b) * c.at); } return o;
  }
  skel(P) {                                               // figure units, facing right
    const sq = P[C.sq], ky = K * sq, kx = K / Math.sqrt(sq), px = P[C.px], py = -38 + P[C.py], ta = P[C.lean], wa = ta * 0.55, ca = ta + P[C.curl];
    const wx = px + Math.sin(wa) * 6.5, wy = py - Math.cos(wa) * 6.5, cx = wx + Math.sin(ta) * 8.6, cy = wy - Math.cos(ta) * 8.6, nx = cx + Math.sin(ca) * 7.4, ny = cy - Math.cos(ca) * 7.4;
    return { kx, ky, px, py, wx, wy, wa, cx, cy, ta: ta * 0.8 + ca * 0.2, nx, ny, hx: nx + P[C.hx], hy: ny + 0.4 + P[C.hy], ha: P[C.hr] + ta * 0.32 };
  }
  /* ---------- drawing ---------- */
  /* which painting of the head is shown: as in Zahra's figure */
  pickHead(P) {
    const h = this.hv, hp = P[C.hp], q = Math.abs(this.face), g = Math.sign(this.face) || h.g, E = this.ex, has = n => this.M.parts[n], alt = { front: { default: 'smile', focus: 'focus', pain: 'focus' }, quarter: { default: 'smile', focus: 'focus', pain: 'focus' }, up: { default: 'smile', joy: 'joy', focus: 'focus', pain: 'focus' }, down: { default: 'smile', focus: 'focus', startle: 'startle', blink: 'blink', joy: 'startle' }, mid: { default: 'smile' } }; let v = 'mid', n;
    const name = v => has(`head_${v}_${E}`) ? `head_${v}_${E}` : alt[v] ? `head_${v}_${alt[v][E] || alt[v].default}` : null;
    if (q < 0.4) v = 'front'; else if (q < 0.82) v = 'quarter'; else if (E !== 'pain') { let bd = 9; for (const k of ['mid', 'halfup', 'halfdown', 'up', 'down']) { if (!name(k)) continue; const d = Math.abs(hp - PITCH[k]) - (k === h.v ? 0.025 : 0); if (d < bd) { bd = d; v = k; } } }     // the view she already has is a little stubborn, so a bob of the head never makes it flicker
    n = name(v); h.pk = h.k; h.k = Math.min(1, h.k + 0.5); if (n !== h.n || g !== h.g) { h.from = v === h.v && g === h.g && !/blink|pain/.test(n + h.n) ? { n: h.n, v, g } : null; h.pk = h.from ? 0 : 1; h.k = h.from ? 0.5 : 1; h.n = n; h.v = v; h.g = g; } if (h.pk >= 1) h.from = null;     // only a change of expression is mixed: there the two drawings differ in the eyes and mouth alone. Shut eyes just shut
  }
  draw(R, S, x, y, al, alV, UI) {
    const P = this.dP || (this.dP = new Float64Array(N)); for (let i = 0; i < N; i++) P[i] = mix(this.pP[i], this.P[i], alV); const f = S.f;
    let face = mix(this.pFace, this.face, alV); { const q = Math.abs(face), g = Math.sign(face) || f.dir; this.HF = mix(0.86, 1, q); this.HY = -0.56 * (1 - q); face = g * mix(0.82, 1, q * q); this.FA = q > 0.999 ? 1 : clamp(Math.sin(q * 1.5708), 0.32, Math.abs(face)) / Math.abs(face); P[C.lean] += mix(this.pBank, this.bank, alV) * f.dir * g; } const spin = mix(this.pSpin, this.spin, alV);
    this.R = R; this.X = x; this.Y = y; this.F = face; const s = this.s = this.skel(P), rt = this.roots(P, x, y, f.dir, mix(this.pFace, this.face, alV)); this.UI = UI;     // seen from the front a body is as wide as from the side: only what points forward gets shorter. Hair and cloth hang from the true turn
    if (!this.plain && R.ghostFigure) for (const g of this.ghosts) { const k = (g.t + alV / 60) / g.d; if (k < 1) R.ghostFigure(g.slot, g.a * (1 - k * k) * (0.72 + 0.28 * Math.sin(g.t * 52 + g.ph)), k); }        // her copies, flickering out
    R.beginFigure(x - 88, y - 122, 176, 150);      // the same box as every other nomad: one size, one layer
    const ch = {}; for (const k in this.ch) { const c = this.ch[k]; ch[k] = c.sample(alV, rt[k][0], rt[k][1]); }
    const J = this.J, sh = (o, a) => { const c = Math.cos(s.ta), q = Math.sin(s.ta); o.sx = s.cx + a * c + 3.4 * q; o.sy = s.cy + a * q - 3.4 * c; };
    sh(J.n, -5.4 + P[C.tw] * 11); sh(J.f, 5.6 - P[C.tw] * 11); ik(J.n.sx, J.n.sy, J.n.sx + P[C.nhx], J.n.sy + P[C.nhy], 9.6, 8.8, 1, J.n); ik(J.f.sx, J.f.sy, J.f.sx + P[C.fhx], J.f.sy + P[C.fhy], 9.6, 8.8, 1, J.f);     // elbows point back and down, as elbows do
    if (this.FA < 1) for (const j of [J.n, J.f]) for (const k of ['x', 'jx']) j[k] = j.sx + (j[k] - j.sx) * this.FA;
    const H = HOLD[this.weapon], twin = H.kind === 'twin', cw = this.strikeK < 1.25 ? 0 : mix(this.pCarry, this.carry, alV), stow = Math.max(cw, this.w.climb) > 0.45;      // the game lets her strike with a bomb on her head: the knives come out for it this.miss = 0;
    if (H.hand2 && !stow && (this.strikeK >= END || H.kind === 'bow')) {   // the far hand goes to its place on the weapon; a two-handed weapon is brought to where both hands reach it
      const a = P[C.st] + spin, dx = Math.sin(a) * H.hand2 / K * this.FA, dy = -Math.cos(a) * H.hand2 / K, fa = Math.atan2(J.n.y - J.n.jy, J.n.x - J.n.jx); let gx = J.n.x + Math.cos(fa) * 3.2, gy = J.n.y + Math.sin(fa) * 3.2, tx = gx + dx, ty = gy + dy; const rx = tx - J.f.sx, ry = ty - J.f.sy, d = Math.hypot(rx, ry), m = 20.4; if (d > m) { const px = rx / d * (d - m), py = ry / d * (d - m); ik(J.n.sx, J.n.sy, J.n.x - px, J.n.y - py, 9.6, 8.8, 1, J.n); const f2 = Math.atan2(J.n.y - J.n.jy, J.n.x - J.n.jx); gx = J.n.x + Math.cos(f2) * 3.2; gy = J.n.y + Math.sin(f2) * 3.2; tx = gx + dx; ty = gy + dy; }
      for (let i = 0, wx = tx, wy = ty; i < 3; i++) { ik(J.f.sx, J.f.sy, wx, wy, 9.6, 8.8, 1, J.f); const f2 = Math.atan2(J.f.y - J.f.jy, J.f.x - J.f.jx), hx = J.f.x + Math.cos(f2) * 3.2, hy = J.f.y + Math.sin(f2) * 3.2; this.miss = Math.hypot(tx - hx, ty - hy) * K; wx += tx - hx; wy += ty - hy; }
    }
    const L = this.L || (this.L = { n: {}, f: {} }); L.n.sx = s.px - 2.7 + P[C.hip]; L.f.sx = s.px + 2.7 - P[C.hip]; L.n.sy = L.f.sy = s.py + 0.4; ik(L.n.sx, L.n.sy, P[C.nfx], -5.4 + P[C.nfy], 17.1, 15.1, -1, L.n); ik(L.f.sx, L.f.sy, P[C.ffx], -5.4 + P[C.ffy], 17.1, 15.1, -1, L.f);
    const at = h => { const fa = Math.atan2(h.y - h.jy, h.x - h.jx); return [h.x + Math.cos(fa) * 3.2, h.y + Math.sin(fa) * 3.2]; }, gn = at(J.n), gf = at(J.f), wa = P[C.st] + spin; this.grip = [gn[0], gn[1], wa]; const air = this.w.rise + this.w.fall + this.w.hurt + this.w.apex > 0.5, up = cw > 0.45;
    for (const i of [4, 0, 3, 1, 2]) this.strip('crest' + i, ch['crest' + i], 4, 0, this.M.parts['crest' + i].len, 4);
    this.sway('tail', ch.tail, this.ch.tail, s.wx, s.wy, 0, -44.5, s.wa, 3, 4);
    this.strip('sash1', ch.sash1, 5, 0, 24, 5); this.strip('sash0', ch.sash0, 7, 0, 45, 12);
    if (twin && !stow) this.knife(gf[0], gf[1], P[C.sb], SHADE_A); this.limb('arm_f', J.f, SHADE_A); this.hand('f', J.f, up ? 'hand_fan' : twin || this.w.climb > 0.4 ? 'hand_grip' : H.hand2 ? 'hand_grip' : air ? 'hand_fan' : 'hand_open');
    this.limb('leg_f', L.f, SHADE); this.boot('boot_f', L.f, P[C.ffr], SHADE);
    if (stow && twin) { const c = Math.cos(s.wa), q = Math.sin(s.wa), g = (a, b) => [s.wx + a * c - b * q, s.wy + a * q + b * c]; this.knife(...g(-7.6, -3.2), s.wa - 2.5, null, 0.9); this.knife(...g(-8.6, 1.4), s.wa - 1.95, null, 0.9); }      // put away: crossed at the small of her back
    this.limb('leg_n', L.n, DROP); this.boot('boot_n', L.n, P[C.nfr]);
    this.torso(s); this.sway('flap', ch.flap, this.ch.flap, s.wx, s.wy, 0, -44.5, s.wa, 3, 5, Math.max(L.n.jx, L.f.jx) - s.px);
    this.rigid('belt', s.wx, s.wy, s.wa, 0, -44.5, DROPB);
    const under = !twin && !stow && ((this.strikeK < 1.15 && spin < 5.95) || H.kind === 'bow'); if (under) this.held(H, gn[0], gn[1], wa);
    this.head(P, s, alV); { const c = Math.cos(s.ha), q = Math.sin(s.ha), l = -52.5 - 9 * this.aim, a = -1.5 - 4 * this.aim; this.bombAt = [x + (s.hx + a * c - l * q) * face * s.kx, y + (s.hy + a * q + l * c) * s.ky, (face < 0 ? -1 : 1) * (s.ha + 0.06 - 0.5 * this.aim), this.aim > 0 ? 2 : 1]; }      // where the bomb sits while she carries it, in the world: middle of the ball, its tilt, how hard the fuse burns
    if (!twin && !stow && !under) this.held(H, gn[0], gn[1], wa); if (H.hand2 && !stow) this.hand('f', J.f, 'hand_grip');
    if (twin && !stow) this.knife(gn[0], gn[1], P[C.st]);
    this.limb('arm_n', J.n, DROP); this.hand('n', J.n, up ? 'hand_open' : 'hand_grip'); this.rigid('pauldron', J.n.sx, J.n.sy, s.ta + clamp((Math.atan2(J.n.jy - J.n.sy, J.n.jx - J.n.sx) - PI / 2) * 0.3, -0.4, 0.4), -5.6, -57, DROPS);
    const blinkInv = f.inv > 0 && f.stun <= 0 && Math.sin(this.t * 50) > 0 ? 0.55 : 1;
    R.endFigure({ glow: 0.3, glowCol: GLOW, alpha: blinkInv });
    if (this.want && R.keepFigure && !this.plain) { const g = this.want; this.want = null; this.slot = (this.slot + 1) % Math.max(1, this.maxGhosts); const id = this.tex + this.slot; R.keepFigure(id); this.ghosts = this.ghosts.filter(q => q.slot !== id); this.ghosts.push({ slot: id, a: g.a, d: g.d, t: 0, ph: this.slot * 2 }); }
    if (this.strikeK < 1.0 && !this.plain) this.slash(R, twin, P, spin);
    this.effects(R, alV); if (UI && UI.mesh) this.mesh(R);
  }
  W(a, b, V, k) { V[k] = this.X + a * this.F * this.s.kx; V[k + 1] = this.Y + b * this.s.ky; }
  uv(p, tx, ty, V, k) { const A = this.M.A; V[k + 2] = (p.x + clamp(tx, 0.5, p.W - 0.5)) / A; V[k + 3] = (p.y + clamp(ty, 0.5, p.H - 0.5)) / A; }
  put(n, o) { const v = V.subarray(0, n[0]), i = I.subarray(0, n[1]); if (o && o.drop) this.R.mesh(this.tex, v, i, n[1], { cast: o.drop, alpha: 0.34 }, n[2], n[3]); this.R.mesh(this.tex, v, i, n[1], o, n[2], n[3]); if (this.UI && this.UI.mesh) this.parts.push([V.slice(0, n[0]), I.slice(0, n[1])]); }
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
    const full = c.L.reduce((a, b) => a + b, 0) / K, top = y0, push = knee > 0 ? clamp((knee - 5) / 9) : 0, seg = i => { const a = Math.atan2(D[i * 2 + 2] - D[i * 2], D[i * 2 + 3] - D[i * 2 + 1]) - c.rest[i] * d; return Math.atan2(Math.sin(a), Math.cos(a)); };
    this.put(grid(nx, ny, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, a = (tx - p.ox) / this.S - x0, Y = (ty - p.oy) / this.S, b = Y - y0; this.W(ox + a * co - b * si, oy + a * si + b * co, V, k); const t = clamp((Y - top) / full) * n, i = Math.min(n - 1, t | 0), q = t - i;
      const px = mix(r[i * 2], r[i * 2 + 2], q), py = mix(r[i * 2 + 1], r[i * 2 + 3], q), g0 = seg(Math.max(0, i - (q < 0.5 ? 1 : 0))), g1 = seg(Math.min(n - 1, i + (q < 0.5 ? 0 : 1))), g = -mix(g0, g1, q < 0.5 ? q + 0.5 : q - 0.5) * sst(0, 0.8, t), cg = Math.cos(g), sg = Math.sin(g), ex = V[k] - px, ey = V[k + 1] - py;     // rows turn with the chain, so cloth swings instead of shearing flat
      V[k] = mix(D[i * 2], D[i * 2 + 2], q) + ex * cg - ey * sg; V[k + 1] = mix(D[i * 2 + 1], D[i * 2 + 3], q) + ex * sg + ey * cg;
      if (push) { const e = push * clamp(b / 22) * clamp(b / 22); V[k] += e * 7 * d * K * (0.4 + 0.6 * u); V[k + 1] -= e * 6 * K; } this.uv(p, tx, ty, V, k); }), name === 'flap' ? DROPF : undefined);
  }
  // one of her knives: grip in the hand, blade out at angle a, from straight up
  knife(gx, gy, a, o = DROPS, sc = 1) { const p = this.M.parts.knife, c = Math.cos(a), q = Math.sin(a), FA = this.FA; this.put(grid(1, 1, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, X = (tx - p.ox) / this.S * sc, Y = (ty - p.oy) / this.S * sc; this.W(gx + (X * c - Y * q) * mix(1, FA, Math.abs(q)), gy + X * q + Y * c, V, k); this.uv(p, tx, ty, V, k); }), o || undefined); }
  held(H, gx, gy, a, second) {
    const M = this.WM, p = M && M.parts[this.weapon]; if (!p) return; const c = Math.cos(a - Math.PI / 2), q = Math.sin(a - Math.PI / 2), dual = H.kind === 'dual', y0 = dual ? (second ? 3.75 : -10) : -p.oy / M.S, y1 = dual ? (second ? 16 : 3.75) : (p.H - p.oy) / M.S, off = second ? 7.5 : 0, x0 = -p.ox / M.S, x1 = (p.W - p.ox) / M.S;
    const n = grid(1, 1, (u, v, V, k) => { const X = mix(x0, x1, u) / K, yy = mix(y0, y1, v), Y = (yy - off) / K; this.W(gx + X * c * this.FA - Y * q, gy + X * q + Y * c, V, k); V[k + 2] = (p.x + p.ox + mix(x0, x1, u) * M.S) / M.A[0]; V[k + 3] = (p.y + p.oy + yy * M.S) / M.A[1]; }); this.R.mesh('weapons', V.subarray(0, n[0]), I.subarray(0, n[1]), n[1], second ? SHADE : undefined, 1, 1);
  }
  spr(name, x, y, w, o) { const p = this.M.parts[name], A = this.M.A; this.R.quad(this.tex, x - w / 2, y - w / 2, w, w, (p.x + 1) / A, (p.y + 1) / A, (p.x + p.W - 1) / A, (p.y + p.H - 1) / A, o); }
  // the light her blades leave in the air. from, to: angles from straight up; r: how far out it reaches, all round the shoulder that moved
  slash(R, twin, P, spin) {
    const k = this.strikeK, J = this.J, s = this.s, a = this.alt, fade = 1 - sst(0.5, 1, k); if (k < 0.12) return; let x, y, r, A, B;
    if (twin) { const g = 1 - Math.pow(1 - clamp((k - 0.1) / 0.5), 2.6), j = a ? J.f : J.n; x = j.sx + 2; y = j.sy; r = a ? 40 : 41; const h = Math.atan2(j.x - j.sx, -(j.y - j.sy)); if (a) { A = 0.42; B = mix(0.4, 2.0, g); } else { A = PI + 1.35; B = mix(PI + 1.25, 1.15, g); } }
    else { const g = this.grip; x = g[0]; y = g[1]; r = HOLD[this.weapon].kind === 'two' ? 46 : 34; const full = HOLD[this.weapon].full; B = g[2]; A = B - Math.min(full ? 2.3 : 1.8, Math.max(0, spin + 1.3)); if (HOLD[this.weapon].kind === 'bow') return; }
    const span = clamp(B - A, -2.1, 2.1), from = B - span; if (Math.abs(span) < 0.1) return; const p = this.M.parts.arc, m = Math.sign(span);
    if (R.kind === 'Canvas 2D') { const c = Math.cos(B), q = Math.sin(B), Q = r * 54 / 53, W = this.ab || (this.ab = new Float32Array(16)), at = (i, a, b, u, v) => { a *= Q * m; b *= Q; this.W(x + a * c - b * q, y + a * q + b * c, W, i); W[i + 2] = u; W[i + 3] = v; }; at(0, -1, -1, 0, 0); at(4, 1, -1, 1, 0); at(8, -1, 1, 0, 1); at(12, 1, 1, 1, 1); R.mesh(this.tex + 'Arc', W, I, 6, { alpha: fade * sst(0, 1.2, Math.abs(span)) }, 1, 1); return; }
    const n = grid(14, 2, (u, v, V, i) => { const t = mix(from, B, u), q = mix(r, r * 0.43, v); this.W(x + Math.sin(t) * q, y - Math.cos(t) * q, V, i); this.uv(p, u * p.W, v * p.H, V, i); }), vv = V.subarray(0, n[0]), ii = I.subarray(0, n[1]); R.mesh(this.tex, vv, ii, n[1], { alpha: fade }, 14, 2); R.mesh(this.tex, vv, ii, n[1], { add: 1, alpha: 0.5 * fade }, 14, 2);
  }
  effects(R, al) {
    for (const e of this.fx) {
      const k = clamp((e.t + al / 60) / e.d), o = 1 - Math.pow(1 - k, 2.4), p = this.M.parts.wisp;
      if (e.k === 'glint') { this.spr('glint', e.x, e.y, 40 * (0.5 + o * 0.7), { add: 1, alpha: 1 - k }); this.spr('dot', e.x, e.y, 60 * o + 10, { add: 1, alpha: (1 - k) * 0.7 }); }
      else for (const s of [-1, 1]) { const ring = e.k === 'ring', n = grid(10, 1, (u, v, V, kk) => { const a = ring ? (s > 0 ? 0 : PI) + u * PI : 0, r = ring ? 12 + 30 * o : 0; if (ring) { const q = r + (v * 2 - 1) * 4 * (1 - k); V[kk] = e.x + Math.cos(a) * q; V[kk + 1] = e.y + Math.sin(a) * q; } else { const x = s * (6 + (16 + 26 * o) * u) * e.s, y = -Math.sin(u * 2.6) * 11 * o * e.s - 1.5; V[kk] = e.x + x; V[kk + 1] = e.y + y + (v * 2 - 1) * 4.2 * (1 - k) * Math.sin(PI * clamp(u * 0.9 + 0.1)); } this.uv(p, u * p.W, v * p.H, V, kk); }); R.mesh(this.tex, V.subarray(0, n[0]), I.subarray(0, n[1]), n[1], { alpha: (1 - k) * 0.95 }, 10, 1); }
    }
  }
  mesh(R) { const s = 0.35; for (const [v, ix] of this.parts) for (let i = 0; i < ix.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const A = ix[i + a] * 4, B = ix[i + b] * 4, dx = v[B] - v[A], dy = v[B + 1] - v[A + 1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * s, ny = dx / l * s; R.mesh('props', new Float32Array([v[A] + nx, v[A + 1] + ny, 0.07, 0.82, v[B] + nx, v[B + 1] + ny, 0.08, 0.82, v[A] - nx, v[A + 1] - ny, 0.07, 0.83, v[B] - nx, v[B + 1] - ny, 0.08, 0.83]), new Uint16Array([0, 1, 3, 0, 3, 2]), 6, { tint: [1, 0.4, 0.3], alpha: 0.7 }); } this.parts.length = 0; }
}
const GLOW = [0.72, 0.5, 1.0];
const PITCH = { front: 0.02, quarter: 0.03, up: 0.34, halfup: 0.19, mid: 0.04, halfdown: -0.13, down: -0.3 }, YAW = { front: -0.52, quarter: -0.26 };
const DROPB = { drop: [-0.2, 1.3] }, DROPF = { drop: [-0.3, 2.6] }, SHADE = { tint: [0.74, 0.7, 0.88] }, SHADE_A = { tint: [0.88, 0.85, 0.96] }, DROP = { drop: [-0.9, 1.7] }, DROPS = { drop: [-0.6, 1.5] };   // the far leg sits in shade, so the two sides never merge; the far arm reaches out into the light
