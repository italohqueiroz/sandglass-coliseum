// Odo in play: painted parts on a bending skeleton. Reads the simulation, never writes to it. Same calls as Zahra's figure: createFigure(Q), HOLD, and on the figure upload, reset, event, step, draw, weapon.
import { Chain, CHAIN_DT } from './chain.js';
const TX = 'odo', ARC = 'odo.arc';                       // the names of his textures: every nomad has its own, so four can be on screen
const K = 0.74, WIDE = 1.07, TAU = Math.PI * 2;          // figure units (100 tall) to world units; he is drawn a little wider than he was painted, stride and all
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const GOLD = [1, 0.72, 0.3];                             // his energy: sound, seen

/* ---------- poses. x forward, y down, feet on y = 0; angles in radians, + turns clockwise when he faces right ----------
   He is broad and low: the pelvis sits five units under Zahra's in every pose, the feet stand wider, the coat hides the bent thighs.
   The mallet lives in his far hand and is painted behind everything he is: it can never cross his face or his coat. It is heavy, so its angle is not posed but pulled (see swingMallet): it leans, drags, floats and drops after him.
   channels: pelvis x, y | torso lean, curl | head x, y, roll, pitch | near foot x, y, turn | far foot | near wrist from its shoulder | far wrist | weapon angle | squash | shoulder twist | which hand holds the weapon, 0 near .. 1 far | how far the weapon has slid through the hand | hip twist */
const N = 24, C = { hip: 23, px: 0, py: 1, lean: 2, curl: 3, hx: 4, hy: 5, hr: 6, hp: 7, nfx: 8, nfy: 9, nfr: 10, ffx: 11, ffy: 12, ffr: 13, nhx: 14, nhy: 15, fhx: 16, fhy: 17, st: 18, sq: 19, tw: 20, hold: 21, slide: 22 };
const POSE = {
  idle:   [-5.4, 5.0, 0.25, 0.08,    2.9, 0.9, 0.09, -0.04,  -12.8, 0, 0.03,   3.2, 0, -0.03,     -5.2, 14.6,   13.4, 7.2,    3.06, 1, 0.22, 1, -6.5, 1.6],     // asleep on his feet: the mallet stands on its head in front of him and he leans on the end of the haft
  antic:  [0.4, 13.5, 0.44, 0.12,    1.8, 1.6, 0.05, -0.14, -8.5, 0, 0.12,     7, 0, 0,           -13.5, 6,     -9, 11.5,     3.85, 0.88, 0.1, 1, -4],
  rise:   [2.6, 0.6, 0.3, -0.18,     1.0, -0.8, -0.16, 0.3, 11.5, -15.5, 0.35, -14, 3.0, 1.2,     17, 3.5,      -10.5, 11,    4.1, 1.05, -0.24, 1, -4],        // he throws himself up, the mallet hangs from his arm underneath like an anchor
  apex:   [-0.6, 0.8, 0.06, 0.2,     1.0, 0.9, 0.03, 0.05,  10.5, -16.5, 0.0,  -5, -14.5, 0.85,   12.5, 9.5,    -13.5, 4,     4.85, 0.98, 0.1, 1, -4],          // a ball: knees up, arm round them, the mallet floating out behind
  fall:   [-0.8, 2.4, -0.12, 0.12,   1.6, -1.2, 0.08, -0.12, -10.5, -6.5, 0.55, 10.5, -3, -0.3,    -15.8, -5,    11, -15.5,    6.62, 1.04, -0.12, 1, -8],         // the mallet is the last to come down: he hangs under it as if it were a parasol
  land:   [0.4, 17, 0.46, 0.14,      2.4, 1.8, 0.02, -0.08, -13, 0, 0,         10.5, 0, 0,        -15, 5,       14.5, 8.5,    8.5, 0.84, 0, 1, -6],             // it arrives after him, in front, head first
  brake:  [-4.4, 9.4, -0.15, 0.16,   0.7, 0.6, 0.1, -0.02,  -10, 0, 0.12,      13, 0, -0.2,       14.5, 5.5,    -9, 12,       3.9, 0.96, 0.12, 1, -4, 0.4],
  skid:   [0, 11, 0, 0.05,           0.7, 0.8, 0, 0.0,      12.8, 0, -0.1,     -12.8, 0, 0.1,     -10, 12,      9, 13.5,      3.2, 0.93, 0, 1, -4],
  hurt:   [-3, 3, -0.52, -0.14,      -2, 0.8, -0.26, -0.02, 10, -6, -0.55,     13.5, -11.5, -0.7, 15, 8.5,      13.5, -8,     6.9, 1, 0, 1, -4],
};
// the other weapons are held in the near hand: near wrist, far wrist, angle, shoulder twist for each pose
const OWN = { antic: [-7, 13.5, -9, 13, 4.38, 0], rise: [-9.5, 12.5, 17.4, 1.5, 3.95, 0], apex: [13.5, 4.5, 16.5, -1.5, 1.22, 0], fall: [14, 2.5, 17.6, -2.6, 1.84, 0], land: [10, 13, 7, 17, 1.28, 0], brake: [8.5, 12, -11, 8, 0.98, 0.22], skid: [9.5, 13, -10.5, 9, 1.32, 0], hurt: [12, 1, 14, -5, 1.74, 0] };
const own = (o, a) => { o[C.nhx] = a[0]; o[C.nhy] = a[1]; o[C.fhx] = a[2]; o[C.fhy] = a[3]; o[C.st] = a[4]; o[C.tw] = a[5]; };
for (const k in POSE) while (POSE[k].length < N) POSE[k].push(0);
// eight keys a cycle: near foot contact, down, passing, up, then the same for the far foot. On the ground a foot goes back 74 units a cycle, exactly as far as he travels. A heavy trot: he sinks into every step, the head comes down after the belly, and the mallet jolts along behind
const RUN = { len: 74,
  near: [[16.5, -0.8, -0.36], [7.3, 0, 0], [-2, 0, 0.04], [-11.2, -1.4, 0.48], [-18, -8, 1.1], [-14, -14, 1.35], [0.5, -13.5, 0.75], [12.5, -8.5, -0.05]],
  far:  [[16.5, -0.8, -0.36], [7.3, 0, 0], [-2, 0, 0.04], [-11.2, -1.4, 0.48], [-19.5, -11.5, 1.35], [-18, -20.5, 1.85], [-3, -18.5, 1.25], [12, -8, 0.1]],
  //      contact, down, passing, up | far contact, down, passing, up
  py:   [5.4, 9.8, 5.0, 1.8,     5.0, 8.4, 3.8, 2.2],
  px:   [0.8, 0.2, 1.4, 2.2,     1.4, 0.8, 1.6, 2.0],
  lean: [0.26, 0.38, 0.32, 0.2,   0.16, 0.27, 0.25, 0.17],
  curl: [-0.06, 0.06, 0.02, -0.06, 0.0, 0.08, 0.04, -0.04],
  tw:   [-0.5, -0.42, -0.02, 0.36, 0.5, 0.42, 0.04, -0.32],
  hip:  [1.9, 1.5, 0.1, -1.4,    -1.9, -1.5, -0.1, 1.4],
  hy:   [-1.0, 0.9, 1.4, 0.0,    -0.9, 0.8, 1.2, -0.1],
  hr:   [0.0, 0.09, 0.07, -0.03, -0.03, 0.05, 0.05, -0.04],
  ax:   [-16.2, -14.6, -5, 8,    16.2, 15, 6, -8],             // the free arm drives the stride, fist closed
  ay:   [4.5, 7.5, 14.6, 11.5,   4, 7.4, 14.2, 12.5],
  bx:   [-9, -9.5, -12, -13.5,   -13.8, -12.5, -10.5, -9],       // the far arm hangs back with the mallet's weight on it
  by:   [13, 13.5, 11.5, 10,     10, 11.5, 13, 13],
  bs:   [4.3, 3.84, 3.92, 4.5,    4.56, 4.02, 3.96, 4.42],
  nhx:  [-4.5, -3, 3.5, 10,  13.5, 12.5, 7, 0.5], nhy: [13.2, 13.8, 13.6, 10.5, 6.8, 8.2, 11.5, 13], st: [1.68, 1.7, 1.54, 1.28, 1.06, 1.06, 1.24, 1.5], fhx: [15.5, 14, 6, -5, -13.5, -13, -5, 8], fhy: [1.5, 4.5, 11, 13, 8, 9.5, 13.2, 9] };        // any other weapon, in the near hand
const loop = (L, t) => { const n = L.length, f = (t - Math.floor(t)) * n, i = f | 0, k = f - i, g = j => L[(i + j + n) % n], a = g(-1), b = g(0), c = g(1), d = g(2), q = (p0, p1, p2, p3) => 0.5 * (2 * p1 + (p2 - p0) * k + (2 * p0 - 5 * p1 + 4 * p2 - p3) * k * k + (3 * p1 - p0 - 3 * p2 + p3) * k * k * k); return Array.isArray(b) ? b.map((_, m) => q(a[m], b[m], c[m], d[m])) : q(a, b, c, d); };
function runPose(o, ph, haul) {
  const n = loop(RUN.near, ph), f = loop(RUN.far, ph + 0.5), q = k => loop(RUN[k], ph);
  const v = [q('px'), q('py'), q('lean'), q('curl'), 2.4, q('hy'), q('hr'), 0.02, n[0], Math.min(0, n[1]), n[2], f[0], Math.min(0, f[1]), f[2], ...(haul ? [q('ax'), q('ay'), q('bx'), q('by'), q('bs')] : [q('nhx'), q('nhy'), q('fhx'), q('fhy'), q('st')]), 1, q('tw'), haul ? 1 : 0, haul ? -4 : 0, q('hip')];
  for (let i = 0; i < N; i++) o[i] = v[i];
}
/* the strike. With his mallet it is a slam: up behind him, over the top, down in front, a held moment while the ground rings both ways, and he hauls it back the way it was already going. k runs 0..END, 1 is when the game's swing ends. END stays under 1.67, where the next strike may begin */
const END = 1.66, UP = -0.75, DOWN = 2.3, HITK = 0.56;
const spinAt = k => -1.5 * sst(0, 0.15, k) + (1.5 + TAU) * (k < 0.15 ? 0 : 1 - Math.pow(1 - clamp((k - 0.15) / 0.95), 2.4));       // for the other weapons: one whole turn
const slamAt = (k, from) => { while (from > -0.2) from -= TAU; while (from < -TAU - 0.2) from += TAU; const a = sst(-0.03, 0.17, k), b = clamp((k - 0.13) / (HITK - 0.13)), c = sst(0.86, END, k), jolt = k > HITK ? 0.1 * Math.sin((k - HITK) * 22) * Math.exp(-(k - HITK) * 7) : 0; return mix(mix(mix(from, UP, a), DOWN, b * b * (1.7 - 0.7 * b)) - jolt, from + TAU, c); };      // speeds up all the way to the ground: weight, not wrist
function strikePose(o, k, legs, haul) {
  const w = sst(0, 0.16, k) * (1 - sst(0.16, 0.36, k)), g = sst(0.14, haul ? HITK : 0.62, k), e = sst(1.0, END, k), hit = haul ? sst(HITK - 0.05, HITK + 0.06, k) * (1 - sst(0.75, 1.25, k)) : 0;
  const v = [-3 * w + 5.5 * g, 4.6 - 2.5 * w + 6.5 * g + 2.5 * hit, -0.26 * w + 0.44 * g + 0.05 * hit, 0.05 + 0.1 * g, 2.6 * g + 1, 0.4 + 1.2 * hit, 0.05 * g, 0.1 * w - 0.06 * g, -8.5 - 4.5 * g, 0, 0.3 * g, 6.5 + 7.5 * g, 0, 0,
    mix(-10, 15.5, g), mix(-3, 5, g) + 5 * Math.sin(g * Math.PI), 4 - 12 * g, 10, 0.78 + 0.42 * g, 1 + 0.06 * w - 0.03 * g - 0.05 * hit, 0.3 * g - 0.3 * w, 0, 0, 0];
  if (haul) { const u = sst(0, 0.17, k) * (1 - g); v[C.fhx] = mix(mix(9, 15.5, g), 4, u); v[C.fhy] = mix(mix(4, 8.5, g), -15.5, u); v[C.nhx] = mix(4, 17, g); v[C.nhy] = mix(3, 9.2, g) - 5 * u; v[C.hold] = 1; v[C.slide] = -8; }      // the near hand comes in for the last of it: both on the haft when it lands
  for (let i = 0; i < N; i++) if (i !== C.st) v[i] = mix(v[i], POSE.idle[i], e);
  for (let i = 0; i < N; i++) if (legs || (i !== C.py && i !== C.px && !(i >= C.nfx && i <= C.ffr))) o[i] = v[i];
}
/* ---------- how each of the 12 weapons is held ----------
   Only the mallet is painted in his atlas; the others are the game's own drawings, held as every nomad holds them.
   kind: haul (his own: far hand, behind him), one (near hand, far hand free), two (both hands on the shaft), bow (near hand on the string, far hand on the bow), dual (one in each hand) */
const REST_A = a => Math.PI / 2 + a;
export const OWN_WEAPON = 'hammer';
export const HOLD = {
  hammer:  { kind: 'haul' },
  staff:   { kind: 'two', st: REST_A(-0.7), hand2: 12,  n: [1.5, 15.6],   run: 0.35 },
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
  if (H.kind === 'haul') return; const idle = (w.idle + w.brake * 0.4) / sum, st = P[C.st], up = Math.round((st - H.st) / TAU) * TAU, two = H.kind === 'two' || H.kind === 'bow', still = clamp(1 - (w.rise + w.antic + w.apex + w.fall + w.hurt) / sum);
  P[C.hold] = 0; P[C.slide] = 0; const k = mix(1 - (H.run || 0), 1, idle) * (two ? 1 : Math.max(idle, still)); P[C.st] = mix(st, H.st + up, two ? Math.max(k, 0.75) : k);
  if (H.n) { const q = two ? Math.max(idle, 0.8) : idle; P[C.nhx] = mix(P[C.nhx], H.n[0], q); P[C.nhy] = mix(P[C.nhy], H.n[1], q); } if (H.f) { P[C.fhx] = mix(P[C.fhx], H.f[0], idle); P[C.fhy] = mix(P[C.fhy], H.f[1], idle); }
}
/* a curl is a spring twice over: it swings like any chain, and it also stretches and bunches along its own length. The body stops, the weight goes on, the coils open and close */
class Curl extends Chain {
  constructor(o) { super(o); this.L0 = this.L.slice(); this.e = this.ev = 0; this.hz = o.hz || 5; this.ed = o.ed || 0.2; this.give = o.give || 0.0011; this.emin = o.emin || -0.24; this.emax = o.emax || 0.42; }
  place(x, y) { this.e = this.ev = 0; this.L.set ? this.L.set(this.L0) : this.L = this.L0.slice(); super.place(x, y); }
  step(x, y, air, hit) {
    const vx = this.rv.x, vy = this.rv.y, live = this.live; super.step(x, y, air, hit); if (!live) return; const P = this.pts, n = this.n * 2, dx = P[n] - P[0], dy = P[n + 1] - P[1], l = Math.hypot(dx, dy) || 1, pull = clamp(-((this.rv.x - vx) * dx + (this.rv.y - vy) * dy) / l, -260, 420), w = this.hz * TAU, h = CHAIN_DT / 2;
    this.ev += pull * this.give * w; for (let i = 0; i < 2; i++) { this.ev += (-w * w * this.e - 2 * this.ed * w * this.ev) * h; this.e += this.ev * h; } if (this.e < this.emin) { this.e = this.emin; this.ev *= -0.3; } if (this.e > this.emax) { this.e = this.emax; this.ev *= -0.3; }
    // it may bend a little more at every coil, never all at once: a bunch this wide that turned a corner would fold over itself
    const lo = this.limit[0], hi = this.limit[1]; for (let i = 0; i < this.n; i++) { const k = 0.55 + 0.5 * i / (this.n - 1), a = clamp(this.a[i], lo * k, hi * k); if (a !== this.a[i]) { this.a[i] += (a - this.a[i]) * 0.5; this.v[i] *= 0.6; } this.L[i] = this.L0[i] * (1 + this.e); } this.solve(hit);
  }
}
/* the mop as a whole, and the roll on his back: a weight on a spring in two directions, measured from where it hangs */
class Bob {
  constructor(hz, damp, give, cap) { Object.assign(this, { w: hz * TAU, damp, give, cap, x: 0, y: 0, vx: 0, vy: 0, px: 0, py: 0, rx: 0, ry: 0, live: false, qx: 0, qy: 0 }); }
  place(x, y) { this.x = this.y = this.vx = this.vy = this.px = this.py = this.qx = this.qy = 0; this.rx = x; this.ry = y; this.live = true; }
  shift(dx, dy) { this.rx += dx; this.ry += dy; }
  step(x, y) { if (!this.live) this.place(x, y); const h = 1 / 60, qx = (x - this.rx) / h, qy = (y - this.ry) / h, ax = clamp(qx - this.qx, -260, 260), ay = clamp(qy - this.qy, -460, 460); this.px = this.x; this.py = this.y; this.rx = x; this.ry = y; this.qx = qx; this.qy = qy; this.vx -= ax * this.give; this.vy -= ay * this.give;
    for (let i = 0; i < 2; i++) { this.vx += (-this.w * this.w * this.x - 2 * this.damp * this.w * this.vx) * h / 2; this.vy += (-this.w * this.w * this.y - 2 * this.damp * this.w * this.vy) * h / 2; this.x += this.vx * h / 2; this.y += this.vy * h / 2; } const d = Math.hypot(this.x, this.y); if (d > this.cap) { this.x *= this.cap / d; this.y *= this.cap / d; this.vx *= 0.7; this.vy *= 0.7; } }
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

export async function createFigure(Q) {
  const pic = f => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = new URL(f, import.meta.url); }), js = f => fetch(new URL(f, import.meta.url)).then(r => r.json());
  const [M, img] = await Promise.all([js('../art/atlas.json'), pic('../art/atlas.webp')]), Z = new Odo(M, img);
  Z.loadWeapons = async R => { if (!Z.WM) { [Z.WM, Z.wimg] = await Promise.all([js('../art/weapons-test.json'), pic('../art/weapons-test.webp')]); } R.texture('weapons', Z.wimg); }; return Z;     // the game's present weapon drawings: only for checking the holds, only when asked for
}
export class Odo {
  constructor(M, img) {
    this.M = M; this.img = img; this.S = M.S; this.t = 0; this.P = new Float64Array(N); this.pP = new Float64Array(N); this.tmp = new Float64Array(N); this.state = 'idle';
    this.w = { idle: 1, run: 0, antic: 0, rise: 0, apex: 0, fall: 0, land: 0, brake: 0, skid: 0, hurt: 0 }; this.wv = {}; this.brakeT = 9; this.bank = this.pBank = 0; this.landRun = false; this.dip = this.dipV = this.nod = this.tall = 0; this.hv = { n: 'head_mid_smile', v: 'mid', g: 1, from: null, k: 1, d: 0.25 }; this.phase = 0; this.face = 1; this.pFace = 1; this.spin = 0; this.pSpin = 0; this.strikeK = 9; this.landT = 9; this.jumpT = 9; this.airT = 0; this.landV = 0; this.calm = false; this.wind = 1;
    this.weapon = OWN_WEAPON; this.blink = 2.2; this.idleT = 0; this.parts = []; this.ang = this.pAng = Math.PI; this.angV = 0; this.give = 0; this.giveV = 0; this.pvx = 0; this.fx = []; this.foot = 0; this.J = { n: {}, f: {} }; this.yawn = this.doze = 0; this.climbK = this.pClimb = 0; this.carry = this.pCarry = 0; this.aim = 0; this.throwT = 9; this.ropeP = 0;
    // hair and cloth. Lengths in world units; rest angles for facing right, from straight down, minus is behind him
    const k = K; this.ch = {
      braid: new Curl({ n: 5, len: 17 * k, freq: [3.8, 3.0], damp: 0.32, drag: 0.5, trail: 1.5, inertia: 0.046, couple: 0.4, rest: [-0.42, -0.2, 0.0, 0.14, 0.26], limit: [-2.1, 0.7], hz: 4, ed: 0.28, give: 0.0026 }),
      lock: new Curl({ n: 4, len: 9.4 * k, freq: [6, 4.6], damp: 0.3, drag: 0.7, trail: 0.7, inertia: 0.03, couple: 0.5, rest: [0.1, 0.18, 0.22, 0.24], limit: [-1.3, 0.5], hz: 5, ed: 0.28, give: 0.002 }),
      bell: new Chain({ n: 2, len: 19 * k, freq: [2.1, 2.3], damp: 0.15, drag: 0.35, trail: 0.7, inertia: 0.05, couple: 0.8, rest: [0, 0], limit: [-1.9, 0.9] }),
      tail: new Chain({ n: 4, len: 27 * k, freq: [4.4, 3.2], damp: 0.34, drag: 1.3, trail: 0.5, inertia: 0.024, couple: 0.5, rest: [0, 0, 0, 0], limit: [-1.5, 0.45] }),
      flap: new Chain({ n: 3, len: 25 * k, freq: [5.6, 4.2], damp: 0.34, drag: 1.0, inertia: 0.02, couple: 0.5, rest: [0, 0, 0], limit: [-0.8, 0.8] }),
    };
    this.mop = new Bob(4.5, 0.22, 0.18, 3.6 * K); this.roll = new Bob(3.4, 0.2, 0.05, 2.6 * K); this.waves = [];
  }
  upload(R) {
    R.texture(TX, this.img, true, true); if (this.wimg) R.texture('weapons', this.wimg); if (R.kind !== 'Canvas 2D') return;
    // Canvas 2D has no bent quads to spare: the arc of the strike is wrapped round once, here, and only turned while playing
    const p = this.M.parts.arc, W = 288, src = document.createElement('canvas'); src.width = p.W; src.height = p.H; const g = src.getContext('2d', { willReadFrequently: true }); g.drawImage(this.img, p.x, p.y, p.W, p.H, 0, 0, p.W, p.H); const a = g.getImageData(0, 0, p.W, p.H).data, c = document.createElement('canvas'); c.width = c.height = W; const q = c.getContext('2d'), o = q.createImageData(W, W), D = o.data;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const dx = (x + 0.5 - W / 2) * 108 / W, dy = (y + 0.5 - W / 2) * 108 / W, r = Math.hypot(dx, dy), v = (53 - r) / 35; if (v < 0 || v >= 1) continue; let t = Math.atan2(dx, -dy); if (t > 0) t -= TAU; const u = 1 + t / 2.3; if (u < 0) continue; const i = ((v * p.H | 0) * p.W + Math.min(p.W - 1, u * p.W | 0)) * 4, k = (y * W + x) * 4; for (let j = 0; j < 4; j++) D[k + j] = a[i + j]; }     // it ends at the weapon: straight up
    q.putImageData(o, 0, 0); R.texture(ARC, c);
  }
  reset(S) { this.P.set(POSE.idle); this.pP.set(this.P); const f = S.f; this.x = f.x; this.y = f.y; this.ang = this.pAng = Math.PI; this.angV = 0; this.waves.length = 0; this.roots(this.P, f.x, f.y, f.dir, this.face = this.pFace = f.dir); for (const k in this.ch) { const c = this.ch[k]; c.setRest(f.dir); c.place(this.rt[k][0], this.rt[k][1]); } this.mop.place(...this.rt.mop); this.roll.place(...this.rt.roll); }
  event(e, S) {
    const f = S.f;
    if (e.k === 'teleport') { for (const k in this.ch) this.ch[k].shift(e.dx, e.dy); this.mop.shift(e.dx, e.dy); this.roll.shift(e.dx, e.dy); for (const w of this.waves) { w.x += e.dx; w.y += e.dy; } this.x += e.dx; this.y += e.dy; this.ring(f.x, f.y - 26, 34, 0.35, 0); }
    if (e.k === 'jump' || e.k === 'hop') { this.jumpT = 0; this.w.antic = Math.max(this.w.antic, 0.5); this.wv.antic = 9; this.ring(f.x, f.y, 30, 0.3, 1); }
    // a landing is judged once, at touchdown: running he takes the weight in his stride, standing he sinks into it. Either way the ground answers
    if (e.k === 'land') { this.landT = 0; this.landV = clamp(e.v / 640, 0.35, 1.15); this.landRun = Math.abs(f.vx) > 0.6 * S.T.speed; if (this.landRun) this.dipV += 165 * this.landV; this.ring(f.x, f.y, 34 + 26 * this.landV, 0.42, 1); if (this.landV > 0.8) this.ring(f.x, f.y, 34, 0.5, 1, 0.07); }
    if (e.k === 'strike') { this.strikeK = 0; this.spin = this.pSpin = 0; this.rung = false; }
    if (e.k === 'throw') this.throwT = 0;
    if (e.k === 'hit') this.fx.push({ k: 'glint', x: e.x, y: e.y, t: 0, d: 0.2 });
    if (e.k === 'hurt') this.fx.push({ k: 'glint', x: f.x, y: f.y - 34, t: 0, d: 0.22 });
  }
  ring(x, y, r, d, flat, wait = 0) { if (this.waves.length > 7) this.waves.shift(); this.waves.push({ x, y, r, d, flat, t: -wait }); }         // one wave of sound. flat: along the ground, both ways
  /* one visual step, always 1/60 s */
  step(S) {
    const dt = 1 / 60, f = S.f, dir = f.dir, w = this.w, sp = f.vx / S.T.speed, v = Math.abs(sp); this.t += dt; this.calm = S.calm;
    this.pP.set(this.P); this.pFace = this.face; this.pSpin = this.spin; this.pAng = this.ang; this.px = this.x; this.py = this.y; this.x = f.x; this.y = f.y; if (f.grounded) this.deck = f.y;
    this.landT += dt; this.jumpT += dt; this.throwT += dt; this.airT = f.grounded || f.onRope ? 0 : this.airT + dt;
    this.phase += Math.abs(f.vx) * dt / (RUN.len * K * WIDE); if (v < 0.02 && w.run < 0.04) this.phase = 0.86;                                   // steps are paid for in distance, so feet do not slide
    this.pClimb = this.climbK; this.climbK = clamp(this.climbK + (f.onRope ? 0.2 : -0.25)); { const d = this.ropeY === undefined ? 0 : Math.abs(f.y - this.ropeY); this.ropeY = f.y; if (f.onRope && d < 30) this.ropeP += d * 0.069; } this.pCarry = this.carry; this.carry = clamp(this.carry + (f.bomb ? 0.14 : -0.34)); this.aim = f.aimT > 0 ? 1 - f.aimT / (f.aimLen || 0.26) : 0;
    // which pose wants to be shown
    let s = 'idle'; if (f.stun > 0) s = 'hurt'; else if (f.onRope) s = 'idle'; else if (!f.grounded) s = this.jumpT < 0.05 ? 'antic' : f.vy < -170 ? 'rise' : f.vy < 190 ? 'apex' : 'fall'; else if (!this.landRun && this.landT < 0.05 + 0.07 * this.landV && v < 0.7) s = 'land'; else if (f.turning || (v > 0.3 && (Math.sign(f.vx) !== dir || this.face * dir < 0.75 && w.skid > 0.2))) s = 'skid'; else if (!f.moving && (v > 0.08 || this.brakeT < 0.075) && w.run + w.brake > 0.3) s = 'brake'; else if (v > 0.08) s = 'run';
    if (s === 'skid') this.phase = Math.floor(this.phase) + 0.02;                        // he pushes off out of the wide stance: the first step of the new run is a contact, legs already apart
    this.brakeT = s === 'brake' && v > 0.08 ? 0 : this.brakeT + dt;
    this.state = s; const om = { antic: 105, land: 44, hurt: 84, skid: 58, brake: 32, run: 44, rise: 42, apex: 26, fall: 26, idle: 23 }[s]; let sum = 0;
    // weights ease in and out on a critically damped spring: no pose ever arrives at full speed in its first tick
    for (const k in w) { const g = k === s ? 1 : 0, x = w[k] - g, q = ((this.wv[k] || 0) + om * x) * dt, e = 1 / (1 + om * dt + 0.48 * (om * dt) ** 2 + 0.235 * (om * dt) ** 3); this.wv[k] = ((this.wv[k] || 0) - om * q) * e; w[k] = clamp(g + (x + q) * e); if (w[k] === 0 || w[k] === 1) this.wv[k] = 0; sum += w[k]; }
    if (sum < 1e-3) { w[s] = sum = 1; }
    const P = this.P, T = this.tmp, haul = HOLD[this.weapon].kind === 'haul'; P.fill(0);
    let na = 0, nr = 0, ac = 0, as = 0; for (const k in w) { if (w[k] < 0.002) continue; if (k === 'run') { runPose(T, this.phase, haul); const g = mix(0.45, 1, clamp(v)); for (const i of [C.nfx, C.ffx]) T[i] *= g; } else { const Z = POSE[k]; for (let i = 0; i < N; i++) T[i] = Z[i]; if (!haul && OWN[k]) own(T, OWN[k]); } for (let i = 0; i < N; i++) P[i] += T[i] * w[k] / sum; na += Math.atan2(T[C.nhx], T[C.nhy]) * w[k]; nr += Math.hypot(T[C.nhx], T[C.nhy]) * w[k]; ac += Math.cos(T[C.st]) * w[k]; as += Math.sin(T[C.st]) * w[k]; }
    if (haul) { round(na / sum, nr / sum, P[C.nhx], P[C.nhy], PT); P[C.nhx] = PT.x; P[C.nhy] = PT.y; }      // the free arm goes round by the hip
    applyHold(P, HOLD[this.weapon], w, sum); const idle = w.idle / sum;
    // breathing: slow and deep, from the belly up
    { const a = this.t * 1.75, i = idle; P[C.py] += Math.sin(a) * 0.75 * i; P[C.sq] += Math.sin(a) * 0.008 * i; P[C.hy] += Math.sin(a - 0.7) * 0.5 * i; P[C.nhy] += Math.sin(a - 0.4) * 0.6 * i; P[C.lean] += Math.sin(a - 0.3) * 0.014 * i; P[C.hr] += Math.sin(a * 0.5 + 1) * 0.02 * i; }
    this.sleepy(P, dt, s === 'idle' && !f.onRope && !f.bomb && this.strikeK > END, idle);
    { const g = f.grounded; this.nod += ((g ? 0 : clamp(-f.vy / 2600, -0.2, 0.16)) - this.nod) * 0.4; this.tall += ((g ? 0 : clamp(Math.abs(f.vy) / 9000, 0, 0.05)) - this.tall) * 0.3; P[C.hp] += this.nod; P[C.sq] += this.tall; }     // speed stretches him and tips his head
    // the body has weight of its own: a hard stop throws it forward, it comes back, passes and settles. More of it than Zahra has, and slower
    { const dv = clamp((f.vx - this.pvx) * dir, -120, 120); this.pvx = f.vx; if (f.grounded && !f.turning) this.giveV -= dv * (dv < 0 ? 0.017 : 0.006); this.giveV += (-this.give * 180 - this.giveV * 10) * dt; this.give = clamp(this.give + this.giveV * dt, -0.2, 0.26); const g = this.give * (1 - w.hurt / sum); P[C.lean] += g; P[C.px] += g * 9; P[C.py] += Math.abs(g) * 7; P[C.hr] += g * 0.45 + this.giveV * 0.02; }
    { this.dipV += (-this.dip * 380 - this.dipV * 27) * dt; this.dip = clamp(this.dip + this.dipV * dt, -2, 8); if (f.grounded) { P[C.py] += this.dip; P[C.hy] += this.dip * 0.24; P[C.lean] += this.dip * 0.012; } }
    if (this.carry > 0) this.bombArm(P, dt);
    if (this.throwT < 0.34) { const k = this.throwT / 0.34, a = sst(0, 0.32, k), out = 1 - sst(0.45, 1, k), h = Math.sin(Math.min(1, k * 1.6) * Math.PI / 2) * out; swing(-12, -13, 17, 4, a, PT); P[C.nhx] = mix(P[C.nhx], PT.x, out); P[C.nhy] = mix(P[C.nhy], PT.y - 9 * Math.sin(a * Math.PI), out); P[C.lean] += 0.3 * h; P[C.px] += 3.4 * h; P[C.py] += 2.2 * h; P[C.hr] += 0.1 * h; }      // the bomb leaves on the tick the game says; what he does here is only the end of the throw
    // strike over whatever the legs are doing
    let slam = null; if (this.strikeK < END) { this.strikeK += dt / Math.max(0.1, f.swingDur || 0.18); const k = this.strikeK, g0 = sst(-0.04, 0.3, k), g = g0 * (1 - sst(1.1, END, k)), hand = g0 * (1 - sst(0.96, haul ? END : 1.34, k)); T.set(P); strikePose(T, k, f.grounded && v < 0.3, haul);
       if (haul) { swing(P[C.nhx], P[C.nhy], T[C.nhx], T[C.nhy], g, PT); T[C.nhx] = P[C.nhx] = PT.x; T[C.nhy] = P[C.nhy] = PT.y; } for (let i = 0; i < N; i++) P[i] += (T[i] - P[i]) * (i === C.hold || i === C.fhx || i === C.fhy || i === C.slide ? hand : g);
       if (haul) { if (this.ang0 === undefined || k <= dt / 0.1) this.ang0 = this.ang; slam = slamAt(k, mix(this.ang0, Math.atan2(as, ac), sst(0.5, 1.2, k))); if (k >= HITK && !this.rung) { this.rung = true; const g = this.gripAt(P, f, slam); if (f.grounded) { this.ring(g[0], f.y, 64, 0.4, 1); this.ring(g[0], f.y, 46, 0.46, 1, 0.05); } else this.ring(g[0], g[1], 40, 0.36, 0); } }
       else { this.spin = spinAt(Math.min(k, 1.15)); if (k >= END) this.spin = this.pSpin = 0; else if (k > 1.15) this.spin = this.pSpin = TAU; } } else { this.spin = 0; this.ang0 = undefined; }
    this.swingMallet(Math.atan2(as, ac), slam, s, dt, f);
    // turning: the head leads through the front view, the body follows
    this.face += clamp(dir - this.face, -0.36, 0.36);
    // footfalls: the beat of his run, a small wave from the heel
    if (f.grounded && s === 'run') { const b = Math.floor(this.phase * 2 + 0.94); if (b !== this.beat) { this.beat = b; this.ring(f.x + dir * 8, f.y, 24, 0.34, 1); } }
    // face: acted by what is happening
    this.idleT = s === 'idle' && !f.onRope ? this.idleT + dt : 0; this.blink -= dt; if (this.blink < -0.13) this.blink = 1.8 + ((Math.sin(this.t * 91.7) + 1) * 1.6);
    let ex = 'smile'; if (s === 'hurt') ex = 'pain'; else if (this.strikeK < 1.2 || this.aim > 0 || this.throwT < 0.25) ex = 'focus'; else if (s === 'land' && this.landV > 0.9) ex = 'blink'; else if (s === 'apex' || s === 'rise') ex = 'joy'; else if (s === 'fall' && f.vy > 700) ex = 'startle'; else if (this.yawn > 0.3) ex = 'scorn'; else if (this.doze > 0.45) ex = 'blink'; if (ex === 'smile' && this.blink < 0) ex = 'blink'; if (this.force) ex = this.force; this.ex = ex; this.pickHead(P);
    /* chains */
    const d = Math.sign(this.face) || dir, gust = this.wind * (this.calm ? 0.35 : 1), g1 = Math.sin(this.t * 1.7) * 0.6 + Math.sin(this.t * 2.9 + 1) * 0.4; this.pBank = this.bank; this.bank = 0.28 * w.skid / sum; const ln = P[C.lean]; P[C.lean] += this.bank * dir * (this.face < 0 ? -1 : 1); this.roots(P, f.x, f.y, dir, this.face); P[C.lean] = ln;
    const air = { x: -d * 7 * gust * (0.6 + 0.6 * g1), y: 0 }, drop = f.grounded || f.onRope ? 0 : Math.max(0, f.vy), sail = { x: air.x - d * drop * 0.55, y: drop * 0.55 }, fly = { x: air.x - d * drop * 0.4, y: drop * 0.35 }, q = this.ch, br = i => gust * 0.016 * Math.sin(this.t * 2.0 - i * 0.7) * d, wave = i => gust * 0.05 * Math.sin(this.t * 2.6 - i * 1.05) * d;
    const face = Math.abs(this.face) > 0.8 ? [{ x: this.rt.face[0], y: this.rt.face[1], r: 18 * K }] : null;      // the curls may touch his cheek, never cross it
    for (const k in q) { const c = q[k], lim = c.lim0 || (c.lim0 = c.limit), hair = k === 'braid' || k === 'lock'; c.limit = d > 0 ? lim : [-lim[1], -lim[0]]; c.setRest(d, hair ? br : wave); c.step(this.rt[k][0], this.rt[k][1], hair ? fly : k === 'bell' ? air : sail, k === 'braid' ? face : null); }
    this.mop.step(...this.rt.mop); this.roll.step(...this.rt.roll);
    for (const e of this.fx) e.t += dt; this.fx = this.fx.filter(e => e.t < e.d); for (const e of this.waves) e.t += dt; this.waves = this.waves.filter(e => e.t < e.d);
  }
  // left alone he yawns and stretches, and a while later nods off on the haft and jerks awake. Any order ends it at once
  sleepy(P, dt, still, idle) {
    const t = this.idleT % 11, y = still && !this.calm ? sst(3.2, 3.9, t) * (1 - sst(5.2, 5.8, t)) : 0, z = still ? sst(7.2, 9.4, t) * (1 - sst(9.6, 9.75, t)) : 0; const off = still ? 0.12 : 0.4; this.yawn += clamp(y - this.yawn, -off, 0.08); this.doze += clamp(z - this.doze, -off, 0.05); const a = this.yawn * idle, b = this.doze * idle;
    if (a > 0) { const q = sst(0, 1, a), sh = Math.sin(this.t * 34) * 0.12 * sst(0.8, 1, a); if (HOLD[this.weapon].kind === 'haul') { swing(P[C.nhx], P[C.nhy], -13.5 + sh, -15.5, q, PT); P[C.nhx] = PT.x; P[C.nhy] = PT.y + sh; } P[C.lean] -= 0.24 * q; P[C.curl] -= 0.16 * q; P[C.px] += 1.5 * q; P[C.py] -= 2.4 * q; P[C.hr] -= 0.12 * q; P[C.hp] += 0.1 * q; P[C.fhx] += 2 * q; }        // one fist up over his shoulder, back arched; a hand that holds a weapon stays down
    if (b > 0) { P[C.hr] += 0.2 * b; P[C.hp] -= 0.16 * b; P[C.hy] += 2.6 * b; P[C.hx] += 1.4 * b; P[C.py] += 1.6 * b; P[C.lean] += 0.07 * b; }
  }
  // with a bomb on his head the free arm goes out for balance; winding up it reaches for the bomb, and follows the throw through
  bombArm(P, dt) { const c = this.carry, a = this.aim; let x = mix(-15, -12, a), y = mix(1.5, -12, a); swing(P[C.nhx], P[C.nhy], x, y, c, PT); P[C.nhx] = PT.x; P[C.nhy] = PT.y; P[C.lean] += (-0.06 - 0.16 * a) * c; P[C.hr] += (Math.sin(this.t * 4.1) * 0.025 - 0.05 * a) * c; P[C.py] += 1.5 * a * c; P[C.hp] += 0.06 * a; }
  /* the mallet's angle. A weight at the end of an arm: it is pulled towards the pose's angle by the short way round, arrives late and goes a little past. The strike alone drives it by hand */
  swingMallet(goal, slam, s, dt, f) {
    if (slam !== null) { const a = slam + TAU * Math.round((this.ang - slam) / TAU); this.angV = (a - this.ang) / dt * 0.25; this.ang = a; }
    else { let e = goal - this.ang; e = Math.atan2(Math.sin(e), Math.cos(e)); const st = s === 'idle' ? 130 : s === 'land' ? 340 : f.grounded ? 210 : s === 'fall' ? 270 : 230, c = 2 * Math.sqrt(st) * (s === 'idle' ? 0.95 : s === 'land' ? 0.8 : 0.62); this.angV += (e * st - this.angV * c) * dt; this.ang += this.angV * dt; }
    const t = Math.round(this.ang / TAU) * TAU; if (Math.abs(t) > TAU * 3) { this.ang -= t; this.pAng -= t; }
  }
  /* where everything hangs from, for a set of channels */
  roots(P, x, y, dir, face) {
    const s = this.skel(P), W = (a, b) => [x + a * face * s.kx, y + b * s.ky], h = (a, b) => { const c = Math.cos(s.ha), q = Math.sin(s.ha); return W(s.hx + a * c - b * q, s.hy + a * q + b * c); }, c = (a, b) => { const q = Math.cos(s.ta), r = Math.sin(s.ta); return W(s.cx + a * q - b * r, s.cy + a * r + b * q); }, w = (a, b) => { const q = Math.cos(s.wa), r = Math.sin(s.wa); return W(s.wx + a * q - b * r, s.wy + a * r + b * q); };
    return this.rt = { braid: h(-20.5, -21), lock: h(-7.6, -16.4), bell: c(-22, 3), tail: w(-0.5, 0), flap: w(1, 0), mop: h(-8, -22), face: h(5.6, -13), roll: c(-8, 0) };
  }
  skel(P) {                                               // figure units, facing right
    const sq = P[C.sq], ky = K * sq, kx = K * WIDE / Math.sqrt(sq), px = P[C.px], py = -38 + P[C.py], ta = P[C.lean], wa = ta * 0.55, ca = ta + P[C.curl];
    const wx = px + Math.sin(wa) * 6.5, wy = py - Math.cos(wa) * 6.5, cx = wx + Math.sin(ta) * 8.6, cy = wy - Math.cos(ta) * 8.6, nx = cx + Math.sin(ca) * 7.4, ny = cy - Math.cos(ca) * 7.4;
    return { kx, ky, px, py, wx, wy, wa, cx, cy, ta: ta * 0.8 + ca * 0.2, nx, ny, hx: nx + P[C.hx], hy: ny + 0.4 + P[C.hy], ha: P[C.hr] + ta * 0.3 };
  }
  // where the mallet's head is, in the world, for a pose: the wave starts there
  gripAt(P, f, a) { const s = this.skel(P), sx = s.cx + 7.8 * Math.cos(s.ta), x = sx + P[C.fhx] + Math.sin(a) * 34, y = s.cy - 3.4 + P[C.fhy] - Math.cos(a) * 34; return [f.x + x * f.dir * s.kx, f.y + y * s.ky]; }
  /* ---------- drawing ---------- */
  /* which painting of the head is shown. Between the main views there are painted in-betweens, never more than 0.17 rad apart, and each is warped towards its neighbour, so the change is one drawing to the next and not a jump. Decided at the fixed step */
  pickHead(P) {
    const h = this.hv, hp = P[C.hp], q = Math.abs(this.face), g = Math.sign(this.face) || h.g, E = this.ex, has = n => this.M.parts[n], alt = { front: { default: 'smile', focus: 'focus', pain: 'focus', joy: 'focus' }, quarter: { default: 'smile', focus: 'focus', pain: 'focus', joy: 'focus' }, up: { default: 'smile', joy: 'joy', focus: 'focus' }, down: { default: 'smile', focus: 'focus', startle: 'startle', blink: 'blink', joy: 'startle' }, mid: { default: 'smile' } }; let v = 'mid', n;
    const name = v => has(`head_${v}_${E}`) ? `head_${v}_${E}` : alt[v] ? `head_${v}_${alt[v][E] || alt[v].default}` : null;
    if (q < 0.4) v = 'front'; else if (q < 0.82) v = 'quarter'; else if (E !== 'pain' && E !== 'scorn') { let bd = 9; for (const k of ['mid', 'halfup', 'halfdown', 'up', 'down']) { if (!name(k)) continue; const d = Math.abs(hp - PITCH[k]) - (k === h.v ? 0.025 : 0); if (d < bd) { bd = d; v = k; } } }     // the view he already has is a little stubborn, so a bob of the head never makes it flicker
    n = name(v); h.pk = h.k; h.k = Math.min(1, h.k + 0.5); if (n !== h.n || g !== h.g) { h.from = v === h.v && g === h.g && !/blink|pain|scorn/.test(n + h.n) ? { n: h.n, v, g } : null; h.pk = h.from ? 0 : 1; h.k = h.from ? 0.5 : 1; h.n = n; h.v = v; h.g = g; } if (h.pk >= 1) h.from = null;     // only a change of expression is mixed: there the two drawings differ in the eyes and mouth alone. Shut eyes just shut
  }
  draw(R, S, x, y, al, alV, UI) {
    const P = this.dP || (this.dP = new Float64Array(N)); for (let i = 0; i < N; i++) P[i] = mix(this.pP[i], this.P[i], alV); const f = S.f; this.R = R; this.X = x; this.Y = y; this.UI = UI; this.floor = f.grounded ? 0 : this.airT < 0.3 && !f.onRope && this.deck > y ? (this.deck - y) / K : 1e9;      // how far under his feet the deck is, in figure units: known on it and just after leaving it
     this.sounds(R, alV);
    const box = [x - 88, y - 122, 176, 150], blinkInv = f.inv > 0 && f.stun <= 0 && Math.sin(this.t * 50) > 0 ? 0.55 : 1, look = { glow: 0.22, glowCol: GOLD, alpha: blinkInv }; if (mix(this.pClimb, this.climbK, alV) > 0.5 && f.onRope) { R.beginFigure(...box); this.climb(R, P, alV); this.placeBomb(alV); R.endFigure(look); this.effects(R, alV); return; }
    let face = mix(this.pFace, this.face, alV); const fr = this.hv.v === 'front' || this.hv.v === 'quarter'; { const q = Math.abs(face), g = Math.sign(face) || f.dir; this.HF = mix(0.86, 1, q); this.HY = -0.56 * (1 - q); face = g * mix(0.82, 1, q * q); this.FA = q > 0.999 ? 1 : clamp(Math.sin(q * 1.5708), 0.32, Math.abs(face)) / Math.abs(face); P[C.lean] += mix(this.pBank, this.bank, alV) * f.dir * g; } const spin = mix(this.pSpin, this.spin, alV), ang = mix(this.pAng, this.ang, alV);
    this.F = face; const s = this.s = this.skel(P), rt = this.roots(P, x, y, f.dir, mix(this.pFace, this.face, alV));     // seen from the front a body is as wide as from the side: only what points forward gets shorter. Hair and cloth hang from the true turn, so they slide round behind him instead of jumping across
    const ch = {}; for (const k in this.ch) { const c = this.ch[k]; ch[k] = c.sample(alV, rt[k][0], rt[k][1]); }
    const H = HOLD[this.weapon], haul = H.kind === 'haul', qt = Math.abs(mix(this.pFace, this.face, alV)), turn = haul ? 1 - qt : 0;
    // joints. He is wider across the shoulders than Zahra; his arms are as long as hers, so every weapon fits
    const J = this.J, sh = (o, a) => { const c = Math.cos(s.ta), q = Math.sin(s.ta); o.sx = s.cx + a * c + 3.0 * q; o.sy = s.cy + a * q - 3.0 * c; };
    sh(J.n, -8.0 + P[C.tw] * 10); sh(J.f, 7.8 - P[C.tw] * 10); ik(J.n.sx, J.n.sy, J.n.sx + P[C.nhx], J.n.sy + P[C.nhy], 9.6, 8.8, 1, J.n); const fs = haul && P[C.fhx] < 2 ? -1 : 1; ik(J.f.sx, J.f.sy, J.f.sx + P[C.fhx], J.f.sy + P[C.fhy], 9.6, 8.8, fs, J.f); if (haul && f.grounded) for (let i = 0; i < 2; i++) { const fa = Math.atan2(J.f.y - J.f.jy, J.f.x - J.f.jx), o = this.under(J.f.y + Math.sin(fa) * 3.4, ang, P[C.slide]); if (o <= 0) break; ik(J.f.sx, J.f.sy, J.f.x, J.f.y - o, 9.6, 8.8, fs, J.f); }
    if (this.FA < 1) for (const j of [J.n, J.f]) for (const k of ['x', 'jx']) j[k] = j.sx + (j[k] - j.sx) * this.FA; if (turn > 0) for (const k of ['sx', 'jx', 'x']) J.f[k] *= mix(1, 0.4, sst(0, 0.7, turn));
    this.miss = 0;
    if (H.hand2 && (this.strikeK >= END || H.kind === 'bow')) {   // the far hand goes to its place on the weapon; a two-handed weapon is brought to where both hands reach it
      const a = P[C.st] + spin, dx = Math.sin(a) * H.hand2 / K * this.FA, dy = -Math.cos(a) * H.hand2 / K, fa = Math.atan2(J.n.y - J.n.jy, J.n.x - J.n.jx); let gx = J.n.x + Math.cos(fa) * 3.2, gy = J.n.y + Math.sin(fa) * 3.2, tx = gx + dx, ty = gy + dy; const rx = tx - J.f.sx, ry = ty - J.f.sy, d = Math.hypot(rx, ry), m = 20.4; if (d > m) { const px = rx / d * (d - m), py = ry / d * (d - m); ik(J.n.sx, J.n.sy, J.n.x - px, J.n.y - py, 9.6, 8.8, 1, J.n); const f2 = Math.atan2(J.n.y - J.n.jy, J.n.x - J.n.jx); gx = J.n.x + Math.cos(f2) * 3.2; gy = J.n.y + Math.sin(f2) * 3.2; tx = gx + dx; ty = gy + dy; }
      for (let i = 0, wx = tx, wy = ty; i < 3; i++) { ik(J.f.sx, J.f.sy, wx, wy, 9.6, 8.8, 1, J.f); const f2 = Math.atan2(J.f.y - J.f.jy, J.f.x - J.f.jx), hx = J.f.x + Math.cos(f2) * 3.2, hy = J.f.y + Math.sin(f2) * 3.2; this.miss = Math.hypot(tx - hx, ty - hy) * K; wx += tx - hx; wy += ty - hy; }
    }
    const L = this.L || (this.L = { n: {}, f: {} }); L.n.sx = s.px - 3.3 + P[C.hip]; L.f.sx = s.px + 3.3 - P[C.hip]; L.n.sy = L.f.sy = s.py + 0.4; ik(L.n.sx, L.n.sy, P[C.nfx], -5.4 + P[C.nfy], 17.1, 15.1, -1, L.n); ik(L.f.sx, L.f.sy, P[C.ffx], -5.4 + P[C.ffy], 17.1, 15.1, -1, L.f);
    const at = h => { const fa = Math.atan2(h.y - h.jy, h.x - h.jx); return [h.x + Math.cos(fa) * 3.4, h.y + Math.sin(fa) * 3.4]; }, gn = at(J.n), gf = at(J.f), air = this.w.rise + this.w.fall + this.w.hurt + this.w.apex > 0.5, a = haul ? ang : P[C.st] + spin, gx = haul ? gf[0] : gn[0], gy = haul ? gf[1] : gn[1]; this.grip = [gx, gy, a];
    if (haul && this.strikeK < 1 && !this.plain) this.arc(R, gx, gy, a, spin, true); R.beginFigure(...box);
    // his mallet and the arm that has it are behind all of him. In a turn it hangs straighter, so it goes round him close instead of jumping across
    if (haul) this.mallet(gx, gy, turn > 0 ? a - sst(0, 0.8, turn) * 0.8 * Math.atan2(Math.sin(a - Math.PI), Math.cos(a - Math.PI)) : a, P[C.slide], mix(this.FA, 1, 0.4));
    { const b = this.roll, w = mix(b.px, b.x, alV) / K * Math.sign(this.F), hh = mix(b.py, b.y, alV) / K; this.hang('bell', ch.bell); this.rigid('roll', s.cx + w * 0.5, s.cy + hh, s.ta + w * 0.02 - hh * 0.012, 0, -52.8); }
    if (fr) this.strip('braid', ch.braid, 6, 0, 17, 8);
    this.sway('tail', ch.tail, this.ch.tail, s.wx, s.wy, 0, -44.5, s.wa, 3, 5);
    if (H.kind === 'dual') { const fa = Math.atan2(J.f.y - J.f.jy, J.f.x - J.f.jx); this.held(H, J.f.x + Math.cos(fa) * 3.2, J.f.y + Math.sin(fa) * 3.2, a + H.st2, 1); } const far = haul || H.kind === 'two' || H.kind === 'bow'; this.limb('arm_f', J.f, SHADE_A); if (haul || !far) this.hand('f', J.f, haul || H.kind === 'dual' ? 'hand_grip' : air ? 'hand_fan' : 'hand_open');
    this.limb('leg_f', L.f, SHADE); this.boot('boot_f', L.f, P[C.ffr], SHADE); this.limb('leg_n', L.n, DROP); this.boot('boot_n', L.n, P[C.nfr]);
    this.torso(s); this.sway('flap', ch.flap, this.ch.flap, s.wx, s.wy, 0, -44.5, s.wa, 3, 5, Math.max(L.n.jx, L.f.jx) - s.px - 1);
    this.rigid('belt', s.wx, s.wy, s.wa, 0, -44.5, DROPB);
    const behind = this.strikeK < 1.15 && spin < 5.95, under = !haul && (behind || H.kind === 'bow'); if (under) this.held(H, gx, gy, a);
    this.placeBomb(alV); this.head(P, s, alV); this.rigid('collar', s.nx, s.ny + 1.1 + 9 * clamp(-P[C.hp], 0, 0.3), s.ta * 0.7 + s.ha * 0.3, 0, -60.4); if (!fr) { this.strip('braid', ch.braid, 6, 0, 17, 8, DROPS); this.strip('lock', ch.lock, 5, 0, 9.4, 4, DROPS); }
    if (!haul && !under) this.held(H, gx, gy, a); if (far && !haul) this.hand('f', J.f, 'hand_grip');
    this.limb('arm_n', J.n, DROP); this.hand('n', J.n, haul ? (this.strikeK < 1.1 && this.strikeK > 0.35 || this.yawn > 0.3 || this.state === 'run' ? 'hand_grip' : air || this.carry > 0.5 ? 'hand_fan' : 'hand_open') : 'hand_grip');
    R.endFigure(look);
    if (this.strikeK < 1.25 && !this.plain && !haul && H.kind !== 'bow') this.arc(R, gx, gy, a, spin, false);
    this.effects(R, alV);
    if (UI && UI.mesh) this.mesh(R);
  }
  /* on a rope he is seen from behind: elbows out, hauling hand over hand, the mop between them. Paid for in height climbed, so his hands never slip on it whatever shoes he wears */
  climb(R, P, alV) {
    const q = Math.sin(this.ropeP), Q = Math.cos(this.ropeP), hang = 1 - 0.0; this.F = 1; this.FA = 1; const s = this.s = this.skel(POSE.idle); s.ky = K; s.kx = K * WIDE; const sx = q * 1.4, py = -34 + Math.abs(Q) * 1.2, L = this.L || (this.L = { n: {}, f: {} }), J = this.J, m = this.mop, my = mix(m.py, m.y, alV) / K;
    const Yn = -112 + q * 7, Yf = -112 - q * 7, hx = sx, hy = -56 + Math.abs(Q) * 1.4;
    for (const [j, d, y] of [[J.n, -1, Yn], [J.f, 1, Yf]]) { j.sx = hx + d * 9; j.sy = hy + 3; j.x = d * 1.6; j.y = y + 5; j.jx = hx + d * 21; j.jy = hy - 12 + (y + 112) * 0.5; this.limb(d < 0 ? 'arm_n' : 'arm_f', j); }                  // the arms are longer than arms are, and nobody will know: the head is in front of them
    for (const [j, d] of [[L.n, -1], [L.f, 1]]) { const u = -4.5 + d * q * 5; j.sx = hx + d * 5; j.sy = py; j.x = d * 7; j.y = -5.4 + u; ik(j.sx, j.sy, j.x, j.y, 17.1, 15.1, d, j); this.limb(d < 0 ? 'leg_n' : 'leg_f', j); this.rope('backboot', j.x, j.y, d); }
    const tail = this.M.parts.backskirt; this.rigid('backskirt', hx, py - 6.5, -q * 0.05, 0, -44.5, DROP); this.rigid('back', hx, hy + 7.6, q * 0.03, 0, -52.8, DROPS); this.floor = 1e9; this.mallet(hx - 9, hy + 3, 2.62 + q * 0.05 + mix(m.px, m.x, alV) * 0.02, -2, 1);      // slung across his back while his hands are busy
   
    const P2 = this.cP || (this.cP = new Float64Array(N)); P2.fill(0); s.hx = hx; s.hy = hy - 2.2; s.ha = q * 0.05; P2[C.hp] = PITCH.back; this.HF = 1; this.HY = 0; this.headAt(P2, s, { n: 'head_back_smile', v: 'back', g: 1 }, 1, my);
    for (const [j, d] of [[J.n, -1], [J.f, 1]]) { const p = this.M.parts.hand_grip, a = -Math.PI / 2 - 0.33, c = Math.cos(a), r = Math.sin(a); this.put(grid(1, 1, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, dx = (tx - p.ox) / this.S, dy = (ty - p.oy) / this.S; V[k] = this.X + (j.x + (dx * c - dy * r) * -d) * K * WIDE; V[k + 1] = this.Y + (j.y + dx * r + dy * c) * K; this.uv(p, tx, ty, V, k); })); }
  }
  rope(name, x, y, d) { const p = this.M.parts[name]; this.put(grid(1, 1, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H; this.W(x + (tx - p.ox - p.ax) / this.S * -d, y + (ty - p.oy - p.ay) / this.S, V, k); this.uv(p, tx, ty, V, k); })); }
  // where a bomb rides, for whoever draws it: down in the curls behind the goggles. Set by every draw: bombAt = [x, y] in the world, then its tilt and how lit it is (1, or 2 while he winds up)
  placeBomb(alV) { const s = this.s, rope = this.climbK > 0.5, c = Math.cos(s.ha), q = Math.sin(s.ha), a = rope ? 9 : -5 - 4 * this.aim, b = (rope ? 8 : 0) - 41.6 - 7 * this.aim + mix(this.mop.py, this.mop.y, alV) / K; this.bombAt = [this.X + (s.hx + a * c - b * q) * this.F * s.kx, this.Y + (s.hy + a * q + b * c) * s.ky, s.ha * Math.sign(this.F), this.aim > 0 ? 2 : 1]; }
  W(a, b, V, k) { V[k] = this.X + a * this.F * this.s.kx; V[k + 1] = this.Y + b * this.s.ky; }
  uv(p, tx, ty, V, k) { const A = this.M.A; V[k + 2] = (p.x + clamp(tx, 0.5, p.W - 0.5)) / A; V[k + 3] = (p.y + clamp(ty, 0.5, p.H - 0.5)) / A; }
  put(n, o) { const v = V.subarray(0, n[0]), i = I.subarray(0, n[1]); if (o && o.drop) this.R.mesh(TX, v, i, n[1], { cast: o.drop, alpha: 0.34 }, n[2], n[3]); this.R.mesh(TX, v, i, n[1], o, n[2], n[3]); if (this.UI && this.UI.mesh) this.parts.push([V.slice(0, n[0]), I.slice(0, n[1])]); }
  limb(name, j, o) { const p = this.M.parts[name]; PA.limb(j.sx, j.sy, j.jx, j.jy, j.x, j.y); this.put(grid(3, 12, (u, v, V, k) => { const ty = v * p.H, tx = u * p.W, s = (ty - p.a0 - p.oy) / (p.a1 - p.a0); PA.at(s, PT); const q = (tx - p.ax - p.ox) / this.S; this.W(PT.x + PT.ty * q, PT.y - PT.tx * q, V, k); this.uv(p, tx, ty, V, k); }), o); }
  boot(name, j, turn, o) {                                   // the shaft follows the shin, the foot follows the ground, and the ankle bends between them
    const p = this.M.parts[name], S = this.S, d = Math.atan2(j.y - j.jy, j.x - j.jx) - Math.PI / 2 - turn, sa = turn + Math.atan2(Math.sin(d), Math.cos(d)), ank = p.oy + p.ay;      // the short way round: kicked back past the horizontal the shin's angle jumps a whole turn, and the ankle was wound up through all of it
    const sheet = (nx, ny, y0, y1, at) => this.put(grid(nx, ny, (u, v, V, k) => { const tx = u * p.W, ty = mix(y0, y1, v), dx = (tx - p.ox - p.ax) / S, dy = (ty - ank) / S, a = at(dx, dy), c = Math.cos(a), q = Math.sin(a); this.W(j.x + dx * c - dy * q, j.y + dx * q + dy * c, V, k); this.uv(p, tx, ty, V, k); }), o);
    if (this.R.kind === 'Canvas 2D') { sheet(1, 1, ank - 2.4 * S, p.H, () => turn); sheet(1, 1, 0, ank - 0.6 * S, () => sa); return; }      // it would cut the bend into bands that fray at the heel: two stiff pieces that overlap are cleaner, and cheaper
    const toe = turn > 0.15 ? Math.min(0.5, turn - 0.15) : 0; sheet(4, 6, 0, p.H, (dx, dy) => { const w = sst(-4.5, 1.2, dy); return mix(sa, turn, w) - sst(3, 9, dx) * toe * w; });
  }
  hand(side, j, name) { const p = this.M.parts[name], fa = Math.atan2(j.y - j.jy, j.x - j.jx), a = name === 'hand_grip' ? fa - 0.33 : fa - Math.PI / 2, c = Math.cos(a), q = Math.sin(a); this.put(grid(1, 1, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, dx = (tx - p.ox) / this.S, dy = (ty - p.oy) / this.S; this.W(j.x + dx * c - dy * q, j.y + dx * q + dy * c, V, k); this.uv(p, tx, ty, V, k); }), side === 'f' ? SHADE_A : undefined); }
  torso(s) { const p = this.M.parts.torso, b = [s.nx, s.ny, s.cx, s.cy, s.wx, s.wy, s.px, s.py]; PA.pts(b, 4); const y0 = -60.4, y1 = -38; this.put(grid(4, 8, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, Y = (ty - p.oy) / this.S, t = (Y - y0) / (y1 - y0); PA.at(t, PT); const q = (tx - p.ox) / this.S; this.W(PT.x + PT.ty * q, PT.y - PT.tx * q, V, k); this.uv(p, tx, ty, V, k); })); }
  head(P, s, alV) {                                       // two paintings warped to the same turn and nod, the new one fading in over the old
    const h = this.hv, k = mix(Math.min(h.pk, h.k), h.k, alV); this.shown = h.n; if (h.from && k < 1) { this.headAt(P, s, h.from, 1, undefined, alV); this.headAt(P, s, h, k, undefined, alV); } else this.headAt(P, s, h, 1, undefined, alV);
  }
  // the mop is warped by its own spring: nothing at the face, most of it at the back and the crown. It costs nothing, the head is a grid already
  headAt(P, s, h, alpha, lift, alV = 1) {
    const sm = this.R.view.s * K < 0.9 && this.M.parts['s_' + h.n], p = sm || this.M.parts[h.n], S = sm ? this.M.Ss : this.S, g = p.grid, dp = clamp(P[C.hp] - PITCH[h.v], -0.2, 0.2), dy = P[C.tw] * 0.35 + clamp(this.HY - (YAW[h.v] || 0), -0.2, 0.2), c = Math.cos(s.ha), q = Math.sin(s.ha), sy = Math.sin(dy), spi = Math.sin(dp), HF = this.HF * h.g, m = this.mop, soft = this.R.kind === 'Canvas 2D' ? 0.55 : 1, bx = mix(m.px, m.x, alV) * soft, by = mix(m.py, m.y, alV) * soft, cx = h.v === 'back' ? 0 : h.v === 'front' ? 1 : 5.5;
    this.put(grid(g.nx - 1, g.ny - 1, (u, w, V, k) => { const tx = u * p.W, ty = w * p.H, z = g.z[Math.round(w * (g.ny - 1)) * g.nx + Math.round(u * (g.nx - 1))]; const X = (tx - p.ox) / S, Yy = (ty - p.oy) / S + 60, a = X + z * sy, b = Yy - z * spi, hx = a * c - b * q, wt = h.v === 'back' ? sst(-4, -34, Yy) : sst(10.5, 27, Math.hypot(X - cx, (Yy + 13) * 1.02)); V[k] = this.X + (s.hx * this.F + hx * HF) * s.kx + bx * wt; V[k + 1] = this.Y + (s.hy + a * q + b * c) * s.ky + by * wt * (1 + 0.25 * sst(0, -34, Yy)); this.uv(p, tx, ty, V, k); }), alpha < 1 ? { alpha } : undefined);
  }
  // a stiff piece turned about one of its points (x0, y0 in the painting's own figure units)
  rigid(name, x, y, a, x0, y0, o) { const p = this.M.parts[name], c = Math.cos(a), q = Math.sin(a); this.put(grid(1, 1, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, dx = (tx - p.ox) / this.S - x0, dy = (ty - p.oy) / this.S - y0; this.W(x + dx * c - dy * q, y + dx * q + dy * c, V, k); this.uv(p, tx, ty, V, k); }), o); }
  // a texture bent along a chain; y0..y1 of the painting run the length of the chain
  strip(name, D, n, y0, y1, rows, o) { const p = this.M.parts[name], m = this.F < 0 ? -1 : 1, kx = this.s.kx; PA.pts(D, n); this.put(grid(2, rows, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, t = ((ty - p.oy) / this.S - y0) / (y1 - y0); PA.at(t, PT); const q = (tx - p.ox) / this.S * K * m; V[k] = PT.x + PT.ty * q; V[k + 1] = PT.y - PT.tx * q; this.uv(p, tx, ty, V, k); }), o); }
  // the bell and its cord: stiff, turned by the pendulum it hangs from
  hang(name, D) { const p = this.M.parts[name], n = D.length - 2, a = Math.atan2(D[n] - D[0], D[n + 1] - D[1]), c = Math.cos(a), q = Math.sin(a), m = this.F < 0 ? -1 : 1; this.put(grid(1, 1, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, dx = (tx - p.ox) / this.S * K * m, dy = (ty - p.oy) / this.S * K; V[k] = D[0] + dx * c + dy * q; V[k + 1] = D[1] - dx * q + dy * c; this.uv(p, tx, ty, V, k); })); }
  // a painting that keeps its own shape and is only pushed by how far its chain is from rest
  sway(name, D, c, ox, oy, x0, y0, ang, nx, ny, knee) {
    const p = this.M.parts[name], n = c.n, co = Math.cos(ang), si = Math.sin(ang), d = this.F < 0 ? -1 : 1, r = this.dev || (this.dev = new Float64Array(24)); let rx = r[0] = D[0], ry = r[1] = D[1]; for (let i = 0; i < n; i++) { const a = c.rest[i] * d; rx += Math.sin(a) * c.L[i]; ry += Math.cos(a) * c.L[i]; r[i * 2 + 2] = rx; r[i * 2 + 3] = ry; }
    const full = c.L.reduce((a, b) => a + b, 0) / K, top = y0, push = knee > 0 ? clamp((knee - 5) / 9) : 0, seg = i => { const a = Math.atan2(D[i * 2 + 2] - D[i * 2], D[i * 2 + 3] - D[i * 2 + 1]) - c.rest[i] * d; return Math.atan2(Math.sin(a), Math.cos(a)); };
    this.put(grid(nx, ny, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, a = (tx - p.ox) / this.S - x0, Y = (ty - p.oy) / this.S, b = Y - y0; this.W(ox + a * co - b * si, oy + a * si + b * co, V, k); const t = clamp((Y - top) / full) * n, i = Math.min(n - 1, t | 0), q = t - i;
      const px = mix(r[i * 2], r[i * 2 + 2], q), py = mix(r[i * 2 + 1], r[i * 2 + 3], q), g0 = seg(Math.max(0, i - (q < 0.5 ? 1 : 0))), g1 = seg(Math.min(n - 1, i + (q < 0.5 ? 0 : 1))), g = -mix(g0, g1, q < 0.5 ? q + 0.5 : q - 0.5) * sst(0, 0.8, t) * 0.45, cg = Math.cos(g), sg = Math.sin(g), ex = V[k] - px, ey = V[k + 1] - py;     // rows turn with the chain, but only half as far: a wide skirt that turned with it would dip its front corner to the floor. Near the floor it gathers instead of going through
      V[k] = mix(D[i * 2], D[i * 2 + 2], q) + ex * cg - ey * sg; V[k + 1] = mix(D[i * 2 + 1], D[i * 2 + 3], q) + ex * sg + ey * cg;
      if (push) { const e = push * clamp(b / 22) * clamp(b / 22); V[k] += e * 7 * d * K * (0.4 + 0.6 * u); V[k + 1] -= e * 6 * K * (0.35 + 0.65 * u); } if (!this.floor && V[k + 1] > this.Y - 6 * K) V[k + 1] = this.Y - 6 * K + (V[k + 1] - this.Y + 6 * K) * 0.3; this.uv(p, tx, ty, V, k); }), name === 'flap' ? DROPF : undefined);
  }
  under(gy, a, slide) { const c = -Math.cos(a), q = Math.abs(Math.sin(a)); return gy + Math.max((30.8 - slide) * c + 12.6 * q + 6.6 * Math.abs(c), (39.6 - slide) * c) - 0.3; }     // how far below the floor the lowest corner of its head would be
  mallet(gx, gy, a, slide = 0, FA = this.FA) { gy -= Math.max(0, this.under(gy, a, slide) - this.floor); const p = this.M.parts.hammer, c = Math.cos(a), q = Math.sin(a); this.put(grid(1, 1, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, Y = (ty - p.oy) / this.S - 2 + slide, X = (tx - p.ox) / this.S; this.W(gx + (X * c - Y * q) * FA, gy + X * q + Y * c, V, k); this.uv(p, tx, ty, V, k); })); }
  // any other weapon: its drawing lies along +x with the hand at the origin
  held(H, gx, gy, a, second) {
    const M = this.WM, p = M && M.parts[this.weapon]; if (!p) return; const c = Math.cos(a - Math.PI / 2), q = Math.sin(a - Math.PI / 2), dual = H.kind === 'dual', y0 = dual ? (second ? 3.75 : -10) : -p.oy / M.S, y1 = dual ? (second ? 16 : 3.75) : (p.H - p.oy) / M.S, off = second ? 7.5 : 0, x0 = -p.ox / M.S, x1 = (p.W - p.ox) / M.S;
    const n = grid(1, 1, (u, v, V, k) => { const X = mix(x0, x1, u) / K, yy = mix(y0, y1, v), Y = (yy - off) / K; this.W(gx + X * c * this.FA - Y * q, gy + X * q + Y * c, V, k); V[k + 2] = (p.x + p.ox + mix(x0, x1, u) * M.S) / M.A[0]; V[k + 3] = (p.y + p.oy + yy * M.S) / M.A[1]; }); this.R.mesh('weapons', V.subarray(0, n[0]), I.subarray(0, n[1]), n[1], second ? SHADE : undefined, 1, 1);
  }
  spr(name, x, y, w, o) { const p = this.M.parts[name], A = this.M.A; this.R.quad(TX, x - w / 2, y - w / 2, w, w, (p.x + 1) / A, (p.y + 1) / A, (p.x + p.W - 1) / A, (p.y + p.H - 1) / A, o); }
  arc(R, gx, gy, a, spin, haul) {                         // the weapon's path. The mallet's follows it over the top and stops where it lands
    const p = this.M.parts.arc, k = clamp(this.strikeK / (haul ? 1 : 1.25)); let base, from, to; if (haul) { let t = a; while (t > Math.PI) t -= TAU; while (t < -Math.PI) t += TAU; if (this.strikeK < 0.16) return; to = Math.min(t, DOWN); from = Math.max(UP, to - 2.1); base = 0; } else { from = Math.max(0.0, spin - 2.3); to = Math.min(spin, TAU); base = a - spin; } if (to - from < 0.08) return; const fade = haul ? 1 - sst(0.45, 0.95, k) : 1 - sst(0.62, 1, k), r1 = haul ? 45 : 53, r0 = haul ? 16 : 18;
    if (R.kind === 'Canvas 2D') { const t = base + to, r = r1 / 53 * 54, c = Math.cos(t) * r, q = Math.sin(t) * r, B = this.ab || (this.ab = new Float32Array(16)), at = (i, a, b, u, v) => { this.W(gx + a * c - b * q, gy + a * q + b * c, B, i); B[i + 2] = u; B[i + 3] = v; }; at(0, -1, -1, 0, 0); at(4, 1, -1, 1, 0); at(8, -1, 1, 0, 1); at(12, 1, 1, 1, 1); R.mesh(ARC, B, I, 6, { alpha: fade * sst(0, 1.4, to - from) }, 1, 1); return; }
    const n = grid(14, 1, (u, v, V, kk) => { const t = base + mix(from, to, u), r = mix(r1, r0, v); this.W(gx + Math.sin(t) * r, gy - Math.cos(t) * r, V, kk); this.uv(p, u * p.W, v * p.H, V, kk); }), vv = V.subarray(0, n[0]), ii = I.subarray(0, n[1]); R.mesh(TX, vv, ii, n[1], { alpha: fade * 0.9 }, 14, 1); R.mesh(TX, vv, ii, n[1], { add: 1, alpha: 0.5 * fade }, 14, 1);
  }
  /* sound. A wave on the ground runs out both ways and stands up a little as it goes; one in the air opens as a ring. Behind him first, never over his face, and gone in a third of a second */
  sounds(R, alV) {
    if (this.plain) return; const cv = R.kind === 'Canvas 2D';
    for (const [i, e] of this.waves.entries()) { if (e.t < 0) continue; const k = clamp((e.t + (alV - 1) / 60) / e.d), o = 1 - Math.pow(1 - k, 2.2), al = Math.pow(1 - k, 1.4) * (this.calm ? 0.5 : 0.9), p = this.M.parts['wave' + (i & 1)];
      if (e.flat) for (const d of [-1, 1]) { const r = 10 + e.r * o, w = Math.min(13, r * 0.7), n = grid(cv ? 3 : 7, 1, (u, v, V, kk) => { const th = (1 - u) * mix(0.95, 0.62, o), q = r - v * w; V[kk] = e.x + d * Math.cos(th) * q; V[kk + 1] = e.y - 0.8 - Math.sin(th) * q * 0.78; this.uv(p, mix(0.04, 0.52, u) * p.W, v * p.H, V, kk); }); R.mesh(TX, V.subarray(0, n[0]), I.subarray(0, n[1]), n[1], { alpha: al }, cv ? 3 : 7, 1); }
      else { const r = 9 + e.r * o, n = grid(cv ? 8 : 18, 1, (u, v, V, kk) => { const a = u * TAU, q = r - v * 8; V[kk] = e.x + Math.cos(a) * q; V[kk + 1] = e.y + Math.sin(a) * q; this.uv(p, mix(0.1, 0.9, u) * p.W, v * p.H, V, kk); }); R.mesh(TX, V.subarray(0, n[0]), I.subarray(0, n[1]), n[1], { alpha: al }, cv ? 8 : 18, 1); } }
  }
  effects(R, al) { for (const e of this.fx) { const k = clamp((e.t + al / 60) / e.d), o = 1 - Math.pow(1 - k, 2.4); this.spr('glint', e.x, e.y, 40 * (0.5 + o * 0.7), { add: 1, alpha: 1 - k }); this.spr('dot', e.x, e.y, 50 * o + 10, { add: 1, alpha: (1 - k) * 0.6 }); } }
  mesh(R) { const s = 0.35; for (const [v, ix] of this.parts) for (let i = 0; i < ix.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const A = ix[i + a] * 4, B = ix[i + b] * 4, dx = v[B] - v[A], dy = v[B + 1] - v[A + 1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * s, ny = dx / l * s; R.mesh('props', new Float32Array([v[A] + nx, v[A + 1] + ny, 0.07, 0.82, v[B] + nx, v[B + 1] + ny, 0.08, 0.82, v[A] - nx, v[A + 1] - ny, 0.07, 0.83, v[B] - nx, v[B + 1] - ny, 0.08, 0.83]), new Uint16Array([0, 1, 3, 0, 3, 2]), 6, { tint: [1, 0.4, 0.3], alpha: 0.7 }); } this.parts.length = 0; }
}
const PITCH = { front: 0.02, quarter: 0.03, up: 0.34, halfup: 0.19, mid: 0.04, halfdown: -0.13, down: -0.3, back: 0.1 }, YAW = { front: -0.52, quarter: -0.26 };
const DROPB = { drop: [-0.2, 1.3] }, DROPF = { drop: [-0.3, 2.6] }, SHADE = { tint: [0.74, 0.73, 0.88] }, SHADE_A = { tint: [0.86, 0.85, 0.95] }, DROP = { drop: [-0.9, 1.7] }, DROPS = { drop: [-0.6, 1.5] };   // the far leg sits in shade, so the two sides never merge
