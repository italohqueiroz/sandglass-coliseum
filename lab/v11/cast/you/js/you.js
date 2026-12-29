// You, the courier, in play. Stands on the same skeleton, renderer and atlas format as Zahra (js/zahra.js) and answers to the same calls, so the game swaps one for the other with one switch (js/cast.js).
// What is hers and not his: he leans into things where she stands tall; the staff rides on his shoulder and is swung from there; a scarf, a tied tuft, a poncho and a satchel move where she has a braid, a cape and a sash; his energy is sand.
// Beyond Zahra's moves he climbs (f.onRope) and carries and throws a bomb (f.bomb, f.aimT / f.aimLen). The bomb itself is drawn by whoever owns it, after him, at FIG.bombAt = [x, y, tilt, heat]: on his head, where the game has always shown it and where the other three carry it.
import { DT, TICKS, part, rest, ease, U, KEYS, wheel, on, at, hyp } from '../../lean.js';      // the game: the clock of the figures
import { Chain } from '../../chain.js';
import { Zahra, HOLD, K, TAU, clamp, mix, sst, C, OWN, own, RUN, strikePose, applyHold, grid, PA, PT, ik, round, PITCH, YAW, SHADE, SHADE_A, DROP, DROPS, DROPB, DROPF } from './zahra.js';

/* ---------- poses: Zahra's channels, facing right, feet on y = 0; two more at the end: sling 0..1 (staff on the back), both 0..1 (near hand joins the far one on the shaft) ---------- */
const N = 26, SL = 24, NB = 25, HIP = C.hip;
//          px  py   lean  curl    hx   hy   hr     hp     near foot x y turn    far foot x y turn     near wrist   far wrist    staff  sq    tw   hold slide hip
const POSE = {
  idle:   [2.6, 2.7, 0.13, 0.05,   2.2, 0.5, -0.05, 0.08,  11.8, 0, -0.03,       -11.5, -1.6, 0.34,    -6.2, 13.2,   8.8, 4.2,   -1.0, 1,     0.16, 1, -19, -1.7],   // weight on the front foot, back heel already up: he is about to leave
  antic:  [3.6, 10.5, 0.8, 0.06,   2.0, 1.2, -0.15, 0.02,   8, 0, 0,              -7, 0, 0.12,          -17, -4.5,    -2, 12,     -1.95, 0.9,  0.1, 1, -14, 0],      // chest over the knees, both arms and the staff thrown back
  rise:   [2.8, -2.8, 0.4, -0.3,   1.4, -1, -0.24, 0.3,    12.5, -19, 0.2,       -17.5, 1.6, 1.4,      17.4, 1.2,    -3, 9.5,    -1.86, 1.07,  -0.4, 1, -12, 1.4],   // a long slant, one arm ahead, the staff left behind and below him
  apex:   [-1, -1.4, 0.3, 0.24,    1.4, 1.2, 0.0, 0.03,    8, -21, -0.15,        -5.5, -17, 0.95,      10.5, 13,     8.4, 0.5,   -1.2, 0.96, 0.2, 1, -17, 0],     // rolled up small, a hand on the front knee, the staff level across his shoulders
  fall:   [0.6, 0, -0.12, 0.1,     1.0, 0, 0.06, -0.14,    9.5, -5.5, -0.35,     -8.5, -10, 0.75,      -15.6, -8.5,  14, -2.5,   0.02, 1.05, -0.05, 1, -16, 0],   // everything that hangs goes up: the free arm, the staff, the scarf
  land:   [0.4, 15, 0.26, 0.24,    2.4, 1.6, 0.02, -0.08,  14.5, 0, 0,           -14, 0, 0.12,         11, 14.5,     11.5, 0,    -0.86, 0.86, 0.2, 1, -17, 0],     // sat deep between his feet, a hand down in front, the staff still upright on his shoulder
  brake:  [-4.2, 6.8, -0.24, 0.16, 0.8, 0.4, 0.12, 0,      14, 0, -0.24,         -7.5, 0, 0.1,         14.5, 7.5,    7.5, 1.5,   -0.72, 0.97, -0.12, 1, -18, 0],
  skid:   [0, 7.8, 0, 0.05,        0.6, 0.6, 0, 0,         11.5, 0, -0.1,        -11.5, 0, 0.1,        -11, 11,      8.5, 2.5,   -0.9, 0.95,  0, 1, -18, 0],
  hurt:   [-3, 0, -0.58, -0.14,    -2, 0.6, -0.26, -0.02,  13, -12.5, -0.7,      8.5, -5.5, -0.5,      13.5, 9.5,    11.5, -10.5, 0.42, 1,    0, 1, -3, 0],
};
for (const k in POSE) while (POSE[k].length < N) POSE[k].push(0);
// Zahra's feet (they are paid for in ground covered, to the unit), everything above them his: he bounds where she glides, and the free arm swings like a gate
const HIS = {
  py:   [1.8, 5.8, 1.0, -4.0,    1.4, 4.4, -0.6, -3.4],
  px:   [1.4, 0.8, 2.2, 3.2,     2.0, 1.4, 2.4, 3.0],
  lean: [0.34, 0.47, 0.4, 0.28,  0.3, 0.41, 0.36, 0.28],
  curl: [-0.12, 0.03, 0.0, -0.1, -0.06, 0.06, 0.02, -0.08],
  hy:   [-1.0, 1.1, 1.3, -0.3,   -0.9, 0.8, 1.0, -0.4],
  hr:   [-0.07, 0.03, -0.02, -0.12, -0.08, 0.0, -0.03, -0.12],
  ax:   [-15.2, -14.0, -4.5, 8.5, 15.4, 14.6, 5.5, -8.5],
  ay:   [-2.5, 2.5, 13.4, 9.5,    -3.0, 2.0, 13.2, 10.5],
  bx:   [9.4, 9.8, 9.2, 8.2,      8.2, 9.2, 9.8, 9.6],
  by:   [2.2, 5.2, 4.6, 2.0,      1.8, 4.8, 4.4, 2.2],
  bs:   [-1.2, -1.08, -1.06, -1.18, -1.24, -1.1, -1.08, -1.18],        // the staff knocks on his shoulder once a step, a beat late
};
function run(o, ph, plant) {
  wheel(ph + 0.5); o[11] = at(RUN.far, 0); o[12] = Math.min(0, at(RUN.far, 1)); o[13] = at(RUN.far, 2); wheel(ph); o[8] = at(RUN.near, 0); o[9] = Math.min(0, at(RUN.near, 1)); o[10] = at(RUN.near, 2);
  o[0] = on(HIS.px); o[1] = on(HIS.py); o[2] = on(HIS.lean); o[3] = on(HIS.curl); o[4] = 2.6; o[5] = on(HIS.hy); o[6] = on(HIS.hr); o[7] = 0.06;
  if (plant) { o[14] = on(HIS.ax); o[15] = on(HIS.ay); o[16] = on(HIS.bx); o[17] = on(HIS.by); o[18] = on(HIS.bs); } else { o[14] = on(RUN.nhx); o[15] = on(RUN.nhy); o[16] = on(RUN.fhx); o[17] = on(RUN.fhy); o[18] = on(RUN.st); }
  o[19] = 1; o[20] = on(RUN.tw) * 1.15; o[21] = plant ? 1 : 0; o[22] = plant ? -19 : 0; o[23] = on(RUN.hip); o[24] = o[25] = 0;
}
// up a rope: hand over hand, the boots pinch it below. He hangs BESIDE = 17.4 behind it, so it never runs down his face; that step aside is eased on its own (this.off), so getting on and off is a swing and not a jump cut. ph is paid for in height climbed; one cycle is two pulls
const BESIDE = -17.4;
function climb(o, ph, up) {
  const s = Math.sin(ph * TAU), c = Math.cos(ph * TAU), v = [-0.9 * Math.abs(s), 1.6 + 1.8 * c * s, 0.03 + 0.05 * s, 0.0, -2.2, 0.4, -0.2 + 0.03 * s, 0.17 + 0.12 * up, 13, -10 - 5 * s, 0.05 + 0.2 * s, 13.6, -10 + 5 * s, 0.05 - 0.2 * s, 17.4, 3.5 - 4.5 * s, 16.4, -7.5 + 4 * s, -0.5, 1, 0.46 + 0.12 * s, 1, 8, 0.6 * s, 1, 0];     // the far hand reaches past his face, the near one pulls at his chest
  for (let i = 0; i < N; i++) o[i] = v[i];
}
/* the strike: pulled off the shoulder, over his head with both hands, all the way round and back where it lay. k 0..END, 1 is the end of the game's swing */
const END = 1.66, WIND = 0.62, spinAt = k => -WIND * sst(0, 0.12, k) + (WIND + TAU) * (k < 0.1 ? 0 : 1 - Math.pow(1 - clamp((k - 0.1) / 1.0), 2.05));
function strike(o, k, legs) {
  const w = sst(0, 0.12, k) * (1 - sst(0.14, 0.36, k)), g = sst(0.1, 0.5, k), e = sst(0.98, END, k), I = POSE.idle, h = mix(mix(2.02, 0.45, sst(0, 0.13, k)), 2.2, sst(0.13, 0.52, k)), r = 9.6 + 3.4 * w + 6.8 * Math.sin(Math.PI * clamp((k - 0.1) / 0.75));
  const v = [2.6 - 5 * w + 5.5 * g, 2.7 - 0.9 * w + 4.6 * g, 0.13 - 0.36 * w + 0.46 * g, 0.05 - 0.1 * w + 0.1 * g, 2.2 + 1.4 * g, 0.5, -0.05 + 0.1 * w, 0.12 + 0.12 * w - 0.14 * g, 11.8 + 5 * g, -3 * w, -0.03 - 0.2 * w, -11.5 - 3.5 * g, -1.6 * (1 - g), 0.34 + 0.15 * g,
    -3, 10, Math.sin(h) * r, -Math.cos(h) * r, I[C.st], 1 + 0.06 * w - 0.03 * g, 0.16 - 0.4 * w + 0.35 * g, 1, -2, -1.7, 0, 0];
  for (let i = 0; i < N; i++) { v[i] = mix(v[i], I[i], e); if (legs || (i !== C.py && i !== C.px && i !== HIP && !(i >= C.nfx && i <= C.ffr))) o[i] = v[i]; }
}
const GLOW = [1, 0.5, 0.46];

const QUICK = { antic: 105, land: 46, hurt: 84, skid: 60, brake: 34, run: 46, rise: 40, apex: 27, fall: 26, idle: 24, climb: 38 };      // how quickly each pose comes in
export class You extends Zahra {
  constructor(M, img, tx = 'you') {
    super(M, img, tx); this.P = new Float64Array(N); this.pP = new Float64Array(N); this.tmp = new Float64Array(N); this.dP = new Float64Array(N);
    this.w = { idle: 1, run: 0, antic: 0, rise: 0, apex: 0, fall: 0, land: 0, brake: 0, skid: 0, hurt: 0, climb: 0 };
    this.cp = 0.12; this.cu = 0; this.off = this.offV = this.pOff = 0; this.sl = this.slV = 0; this.bm = this.bmV = this.pBm = 0; this.aim = this.pAim = 0; this.throwK = 9; this.sand = []; this.seed = 7; this.foot = 0; this.bombAt = null; this.nb = this.pNb = 0;
    const k = K; this.ch = {
      // whip: hung from the shoulders it misses the throw a head gives a braid, so a dead stop hands it that much more swing
      // the scarf is the braid's place in him: the same length of story (it passes him when he stops, comes back, settles), but wool, so it is lighter, slower to fall and livelier at the tip
      scarf0: new Chain({ whip: 0.085, n: 7, len: 53 * k, taper: 0.12, freq: [4.0, 3.3], damp: 0.37, drag: 0.52, trail: 1.5, inertia: 0.046, couple: 0.62, rest: [-1.05, -0.62, -0.34, -0.12, -0.02, -0.06, -0.2], limit: [-2.1, 0.62] }),
      scarf1: new Chain({ n: 5, len: 28 * k, freq: [5.0, 3.6], damp: 0.24, drag: 0.8, trail: 1.7, inertia: 0.034, couple: 0.55, rest: [-1.3, -1.06, -0.84, -0.66, -0.86], limit: [-2.3, 0.6] }),
      drapeB: new Chain({ n: 6, len: 33 * k, freq: [4.0, 2.9], damp: 0.3, drag: 1.0, trail: 1.45, inertia: 0.026, couple: 0.6, rest: [-0.72, -0.62, -0.54, -0.48, -0.46, -0.56], limit: [-1.95, 0.05] }),
      drapeF: new Chain({ n: 6, len: 30 * k, freq: [4.4, 3.2], damp: 0.3, drag: 1.0, trail: 1.25, inertia: 0.024, couple: 0.6, rest: [-0.1, -0.16, -0.2, -0.22, -0.24, -0.28], limit: [-1.8, 0.18] }),
      poncho: new Chain({ n: 3, len: 22 * k, freq: [6.2, 4.6], damp: 0.26, drag: 1.0, trail: 0.5, inertia: 0.026, couple: 0.5, rest: [0, 0, 0], limit: [-0.8, 0.8] }),
      bag: new Chain({ n: 2, len: 13 * k, freq: [4.6, 5.2], damp: 0.2, drag: 0.35, trail: 0.5, inertia: 0.036, couple: 0.7, rest: [-0.04, 0], limit: [-1.1, 0.8] }),
      tuft: new Chain({ n: 3, len: 19.5 * k, freq: [7.2, 5.8], damp: 0.16, drag: 0.55, trail: 0.55, inertia: 0.052, couple: 0.5, rest: [0, 0, 0], limit: [-1.2, 1.2] }),
    };
    this.trail = [0, 1].map(i => ({ th: i * 2.6, p: [], h: null, al: 0, old: 0 }));
  }
  reset(S) {
    this.P.set(POSE.idle); this.pP.set(this.P); const f = S.f; this.x = f.x; this.y = f.y; this.py = f.y; this.sand.length = 0; this.bm = this.pBm = this.sl = this.bmV = this.slV = 0; this.nb = this.pNb = 0; this.throwK = 9; this.off = this.pOff = f.onRope ? BESIDE : 0; this.offV = 0;
    this.face = this.pFace = f.dir; this.roots(this.P, f.x + this.off * f.dir * K, f.y, f.dir, f.dir); for (const k in this.ch) { const c = this.ch[k]; this.restOf(k, c, f.dir, null); c.place(this.rt[k][0], this.rt[k][1]); }
  }
  restOf(k, c, d, extra) { if (k === 'tuft') { const a = this.rt.tuftA; for (let i = 0; i < c.n; i++) c.restNow[i] = Math.PI - a * (1 + 0.06 * i) + (extra ? extra(i) : 0) + d * (this.f0 || 0) * (1.05 + 0.12 * i); } else c.setRest(d, extra); }
  event(e, S) {
    if (e.k === 'teleport') for (const p of this.sand) { p.x += e.dx; p.y += e.dy; }
    if (e.k === 'throw') { this.throwK = 0; return; } if (e.k === 'blast') return;
    super.event(e, S); if (e.k === 'jump' || e.k === 'hop') this.burst(S, 9, 60); if (e.k === 'land') this.burst(S, 5 + 6 * this.landV | 0, 40 + 60 * this.landV); if (e.k === 'strike') this.nb = this.pNb = 0;
  }
  rnd() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }
  burst(S, n, v) { if (this.calm) n >>= 1; for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; this.grain(S.f.x + s * (3 + this.rnd() * 9), S.f.y - 1, s * v * (0.4 + this.rnd()), -20 - this.rnd() * v * 0.9, 0.35 + this.rnd() * 0.3); } }
  grain(x, y, vx, vy, d) { if (this.sand.length > 22) this.sand.shift(); this.sand.push({ x, y, px: x, py: y, vx, vy, t: 0, d, s: 1.3 + this.rnd() * this.rnd() * 2.6, w: this.rnd() * 6 }); }
  /* one visual step, always 1/60 s */
  step(S) {
    const dt = DT, f = S.f, dir = f.dir, w = this.w, sp = f.vx / S.T.speed, v = Math.abs(sp), rope = !!f.onRope, bomb = !!f.bomb && f.stun <= 0; this.t += dt; this.calm = S.calm;
    this.pP.set(this.P); this.pFace = this.face; this.pSpin = this.spin; this.px = this.x; const wasY = this.y; this.py = this.y; this.x = f.x; this.y = f.y; this.pBm = this.bm; this.pAim = this.aim; this.pNb = this.nb; this.pOff = this.off;
    this.landT += dt; this.jumpT += dt; this.throwK += dt / 0.34; this.airT = f.grounded || rope ? 0 : this.airT + dt;
    this.phase += Math.abs(f.vx) * dt / (RUN.len * K); if (v < 0.02 && w.run < 0.04) this.phase = 0.86;
    if (rope) { const dy = f.y - wasY, m = Math.abs(dy) < 30 ? Math.abs(dy) : 0; this.cp += m / (62.16 * K); this.cu += (clamp(-dy / 2.4, -1, 1) - this.cu) * part(0.2); } else this.cu = 0;
    let s = 'idle'; if (f.stun > 0) s = f.grounded && !f.onRope ? 'land' : 'hurt'; else if (rope) s = 'climb'; else if (!f.grounded) s = this.jumpT < 0.05 ? 'antic' : f.vy < -170 ? 'rise' : f.vy < 190 ? 'apex' : 'fall'; else if (!this.landRun && this.landT < 0.05 + 0.08 * this.landV && v < 0.7) s = 'land'; else if (f.turning || (v > 0.3 && (Math.sign(f.vx) !== dir || this.face * dir < 0.75 && w.skid > 0.2))) s = 'skid'; else if (!f.moving && (v > 0.08 || this.brakeT < 0.075) && w.run + w.brake > 0.3) s = 'brake'; else if (v > 0.08) s = 'run';
    if (s === 'skid') this.phase = Math.floor(this.phase) + 0.02;
    this.brakeT = s === 'brake' && v > 0.08 ? 0 : this.brakeT + dt;
    this.state = s; const om = QUICK[s]; let sum = 0;
    sum = ease(w, this.wv, s, om);
    if (sum < 1e-3) { w[s] = sum = 1; }
    const P = this.P, T = this.tmp, H = HOLD[this.weapon], plant = H.kind === 'plant'; P.fill(0); let na = 0, nr = 0, fa = 0, fr = 0;
    for (let j = 0; j < 11; j++) { const u = U[j]; if (u < 0.002) continue; const k = KEYS[j]; if (k === 'run') { run(T, this.phase, plant); const g = mix(0.45, 1, clamp(v)); T[C.nfx] *= g; T[C.ffx] *= g; } else if (k === 'climb') climb(T, this.cp, this.cu); else { const Z = POSE[k]; for (let i = 0; i < N; i++) T[i] = Z[i]; if (!plant && OWN[k]) own(T, OWN[k]); }
      for (let i = 0; i < N; i++) P[i] += T[i] * u / sum; na += Math.atan2(T[C.nhx], T[C.nhy]) * u; nr += hyp(T[C.nhx], T[C.nhy]) * u; fa += Math.atan2(T[C.fhx], T[C.fhy]) * u; fr += hyp(T[C.fhx], T[C.fhy]) * u; }
    if (plant) { round(na / sum, nr / sum, P[C.nhx], P[C.nhy], PT); P[C.nhx] = PT.x; P[C.nhy] = PT.y; round(fa / sum, fr / sum, P[C.fhx], P[C.fhy], PT); P[C.fhx] = PT.x; P[C.fhy] = PT.y; }     // both hands go round their shoulders, by way of the hip
    if (!rope) applyHold(P, H, w, sum);
    { const a = this.t * 2.5, i = w.idle / sum; P[C.py] += Math.sin(a) * 0.6 * i; P[C.hy] += Math.sin(a - 0.6) * 0.4 * i; P[C.nhy] += Math.sin(a - 0.4) * 0.5 * i; P[C.lean] += Math.sin(a * 0.5) * 0.014 * i; P[C.st] += Math.sin(a - 0.8) * 0.025 * i; P[C.hr] += Math.sin(a * 0.5 + 1) * 0.02 * i; P[C.ffy] -= Math.max(0, Math.sin(a * 0.5 - 0.7)) * 0.8 * i; }     // he cannot quite stand still: the back foot taps
    { const g = f.grounded || rope; this.nod += ((g ? 0 : clamp(-f.vy / 2600, -0.2, 0.16)) - this.nod) * part(0.4); this.tall += ((g ? 0 : clamp(Math.abs(f.vy) / 9000, 0, 0.05)) - this.tall) * part(0.3); P[C.hp] += this.nod; P[C.sq] += this.tall; }
    { const dv = clamp((f.vx - this.pvx) * dir, -120, 120); this.pvx = f.vx; if (f.grounded && !f.turning) this.giveV -= dv * (dv < 0 ? 0.017 : 0.006); if (dv < -8 && f.grounded && !f.turning && !f.moving) { const c = this.ch.scarf0, d = Math.sign(this.face) || dir; for (let i = 0; i < c.n; i++) c.v[i] -= d * dv * c.whip * (0.5 + i / c.n); } this.giveV += (-this.give * 210 - this.giveV * 11.5) * dt; this.give = clamp(this.give + this.giveV * dt, -0.2, 0.26); const g = this.give * (1 - w.hurt / sum); P[C.lean] += g; P[C.px] += g * 9; P[C.py] += Math.abs(g) * 7; P[C.hr] += g * 0.45 + this.giveV * 0.02; }
    { this.dipV += (-this.dip * 420 - this.dipV * 30) * dt; this.dip = clamp(this.dip + this.dipV * dt, -2, 8); if (f.grounded) { P[C.py] += this.dip; P[C.hy] += this.dip * 0.22; P[C.lean] += this.dip * 0.012; } }
    // what is in his arms: a bomb takes both, and the staff goes on his back
    { const spring = (x, v, g, om) => { for (let i = 0; i < TICKS; i++) { v += ((g - x) * om * om - 2 * om * v) / 60; x += v / 60; } return [x, v]; }; [this.bm, this.bmV] = spring(this.bm, this.bmV, bomb && !rope ? 1 : 0, bomb ? 26 : 40); [this.sl, this.slV] = spring(this.sl, this.slV, rope || bomb || this.throwK < 0.8 ? 1 : 0, 24); [this.off, this.offV] = spring(this.off, this.offV, rope ? BESIDE : 0, 24); this.bm = clamp(this.bm); this.sl = clamp(this.sl);
      this.aim = bomb && f.aimT > 0 ? 1 - f.aimT / (f.aimLen || 0.26) : 0; const b = this.bm, th = this.throwK < 1 ? sst(0, 0.1, this.throwK) * (1 - sst(0.4, 1, this.throwK)) : 0; P[C.lean] += -0.13 * b - 0.3 * this.aim + 0.46 * th; P[C.py] += 1.4 * b + 3.5 * th; P[C.px] += -1.6 * b + 6 * th; P[C.curl] -= 0.06 * b; P[C.hr] = mix(P[C.hr], 0.04 - 0.1 * this.aim, 0.7 * b) - 0.05 * th; P[C.hp] *= 1 - 0.7 * b; P[C.hy] *= 1 - 0.5 * b; P[C.tw] *= 1 - 0.7 * b; this.th = th; P[SL] = this.sl; }
    if (this.strikeK < END) { this.strikeK += dt / Math.max(0.1, f.swingDur || 0.18); const k = this.strikeK, g = sst(-0.05, 0.16, k) * (1 - sst(1.1, END, k)), legs = f.grounded && v < 0.3; T.set(P); if (plant) strike(T, k, legs); else strikePose(T, k, legs, false); for (let i = 0; i < N; i++) P[i] += (T[i] - P[i]) * g;
      this.spin = plant ? spinAt(Math.min(k, 1.1)) : spinOf(k); this.nb = plant ? sst(0.02, 0.16, k) * (1 - sst(0.62, 0.95, k)) : 0; if (k >= END) this.spin = this.pSpin = 0; else if (k > 1.1) this.spin = this.pSpin = TAU; } else { this.spin = 0; this.nb = 0; }
    this.face += clamp(dir - this.face, -0.36 * TICKS, 0.36 * TICKS);
    this.idleT = s === 'idle' ? this.idleT + dt : 0; this.blink -= dt; if (this.blink < -0.1) this.blink = 1.5 + ((Math.sin(this.t * 91.7) + 1) * 1.4);
    let ex = 'smile'; if (f.stun > 0) ex = 'pain'; else if (this.strikeK < 1.2 || this.aim > 0) ex = 'focus'; else if (this.throwK < 0.9) ex = 'joy'; else if (s === 'land' && this.landV > 0.9) ex = 'blink'; else if (s === 'apex' || s === 'rise') ex = 'joy'; else if (s === 'fall' && f.vy > 700) ex = 'startle'; else if (this.idleT > 3.5 && (this.idleT - 3.5) % 7 < 1.1) ex = 'wink'; if (ex === 'smile' && this.blink < 0) ex = 'blink'; if (this.force) ex = this.force; this.ex = ex; this.pickHead(P);
    this.f0 = f.bomb && f.stun <= 0 ? Math.min(1, (this.f0 || 0) + 0.2 * TICKS) : Math.max(0, (this.f0 || 0) - 0.12 * TICKS);      // the bomb presses the tuft down behind it
    /* chains */
    const d = Math.sign(this.face) || dir, gust = this.wind * (this.calm ? 0.35 : 1), g1 = Math.sin(this.t * 1.7) * 0.6 + Math.sin(this.t * 2.9 + 1) * 0.4; this.pBank = this.bank; this.bank = 0.3 * w.skid / sum; const ln = P[C.lean]; P[C.lean] += this.bank * dir * (this.face < 0 ? -1 : 1); this.roots(P, f.x + this.off * this.face * K, f.y, dir, this.face); P[C.lean] = ln;
    const air = { x: -d * 8 * gust * (0.6 + 0.6 * g1), y: 0 }, drop = f.grounded || rope ? 0 : Math.max(0, f.vy), sail = { x: air.x - d * drop * 0.62, y: drop * 0.62 }, br = i => gust * 0.045 * Math.sin(this.t * 2.5 - i * 0.8) * d, wave = i => gust * 0.085 * Math.sin(this.t * 3.1 - i * 1.05) * d, tw = i => gust * 0.05 * Math.sin(this.t * 4.1 - i * 0.9);
    for (let i = 0, names = this.names || (this.names = Object.keys(this.ch)); i < names.length; i++) { const k = names[i], c = this.ch[k], lim = c.lim0 || (c.lim0 = c.limit), t = k === 'tuft'; this.restOf(k, c, d, k === 'scarf0' ? br : t ? tw : k === 'bag' ? null : wave); c.limit = t ? [c.restNow[0] + lim[0], c.restNow[0] + lim[1]] : d > 0 ? lim : [-lim[1], -lim[0]]; c.step(this.rt[k][0], this.rt[k][1], k === 'scarf0' || t || k === 'bag' ? air : sail, null); }     // no body to bump into: the scarf is painted behind him, so when it overshoots it goes past behind his legs and shows on the other side
    /* his sand: two low ribbons that rise from the feet and are pulled out by the run, and grains that lift and go out */
    if (this.jumpT < dt * 1.5 || f.stun > 0) for (const t of this.trail) t.old = 1;
    for (const [i, t] of this.trail.entries()) { t.th += dt * (3.6 + v * 6) * (i ? -1 : 1); const r = 19 - i * 4, y = i ? -19 : -7; this.blow(t, f.x + Math.cos(t.th) * r, f.y + y + Math.sin(t.th) * (4 + v * 4) + Math.sin(t.th * 0.5 + i) * 4, Math.sin(t.th), f.grounded ? f.y - 2 : 1e9, this.landT < 0.3 ? 20 : 58, f.vx * (f.grounded ? 0.45 : 0.85), f.grounded ? 0 : f.vy, f); }
    this.energy = (this.energy || 0) + ((s === 'idle' || s === 'climb' ? 0.3 : 1) - (this.energy || 0)) * part(0.12);
    if (f.grounded && !rope) { this.foot += (v > 0.3 ? 0.42 * v : 0.05) * TICKS; while (this.foot > 1) { this.foot -= 1; if (!this.calm || this.rnd() < 0.4) this.grain(f.x - dir * v * 6 + (this.rnd() - 0.5) * (v > 0.3 ? 14 : 30), f.y - 1 - this.rnd() * 3, -dir * v * 26 + (this.rnd() - 0.5) * 14, -16 - this.rnd() * 26 - v * 20, 0.6 + this.rnd() * 0.5); } }
    for (const p of this.sand) { p.t += dt; p.px = p.x; p.py = p.y; p.vx += Math.sin(p.w + p.t * 7) * 60 * dt; p.vx *= rest(0.965); p.vy = p.vy * rest(0.965) - 14 * dt; p.x += p.vx * dt; p.y += p.vy * dt; } if (this.sand.length && this.sand[0].t > this.sand[0].d) this.sand = this.sand.filter(p => p.t < p.d);
    if (this.fx.length) { for (const e of this.fx) e.t += dt; this.fx = this.fx.filter(e => e.t < e.d); }
  }
  /* where the tuft is tied, in the painting of the head that is showing, moved the same way the painting is moved */
  tied(P, s, face, x, y) {
    const h = this.hv, p = this.M.parts[h.n], r = p.root, q = Math.abs(face), HF = mix(0.86, 1, q) * h.g, F = (Math.sign(face) || h.g) * mix(0.82, 1, q * q), dp = clamp(P[C.hp] - PITCH[h.v], -0.2, 0.2), dy = P[C.tw] * 0.35 + clamp(-0.56 * (1 - q) - (YAW[h.v] || 0), -0.2, 0.2), a = r[0] + r[2] * Math.sin(dy), b = r[1] - r[2] * Math.sin(dp), c = Math.cos(s.ha), k = Math.sin(s.ha);
    return [x + (s.hx * F + (a * c - b * k) * HF) * s.kx, y + (s.hy + a * k + b * c) * s.ky, (r[3] + s.ha) * HF];
  }
  roots(P, x, y, dir, face) {
    const s = this.skel(P), W = (a, b) => [x + a * face * s.kx, y + b * s.ky], c = (a, b) => { const q = Math.cos(s.ta), r = Math.sin(s.ta); return W(s.cx + a * q - b * r, s.cy + a * r + b * q); }, w = (a, b) => { const q = Math.cos(s.wa), r = Math.sin(s.wa); return W(s.wx + a * q - b * r, s.wy + a * r + b * q); }, t = this.tied(P, s, face, x, y);
    return this.rt = { scarf0: c(-6.6, -7.2), scarf1: c(-5.0, -6.6), drapeB: c(-8.2, -5.2), drapeF: c(3.4, -6.0), poncho: c(0, -6), bag: w(-7.4, 1.6), tuft: [t[0], t[1]], tuftA: t[2] };
  }
  draw(R, S, x, y, al, alV, UI) {
    const P = this.dP, pw = (a, b) => mix(a, b, alV); for (let i = 0; i < N; i++) P[i] = pw(this.pP[i], this.P[i]); const f = S.f, qf = pw(this.pFace, this.face), qt = Math.abs(qf), gF = Math.sign(qf) || f.dir;
    const x0 = x; x += pw(this.pOff, this.off) * qf * K; this.HF = mix(0.86, 1, qt); this.HY = -0.56 * (1 - qt); const face = gF * mix(0.82, 1, qt * qt); this.FA = qt > 0.999 ? 1 : clamp(Math.sin(qt * 1.5708), 0.32, Math.abs(face)) / Math.abs(face); P[C.lean] += pw(this.pBank, this.bank) * f.dir * gF; const spin = pw(this.pSpin, this.spin), H = HOLD[this.weapon], plant = H.kind === 'plant', rope = this.w.climb > 0.5;
    this.R = R; this.X = x; this.Y = y; this.F = face; const s = this.s = this.skel(P), rt = this.roots(P, x, y, f.dir, qf); this.UI = UI; this.ribbons(R, 0);
    R.beginFigure(x0 - 88, y - 122, 176, 150); const ch = this.hangs || (this.hangs = Object.fromEntries(Object.entries(this.ch).map(([k, c]) => [k, c.draw]))), names = this.names || (this.names = Object.keys(this.ch)); for (let i = 0; i < names.length; i++) { const k = names[i], r = rt[k]; this.ch[k].sample(alV, r[0], r[1]); }
    // arms
    const J = this.J, sh = (o, a) => { const c = Math.cos(s.ta), q = Math.sin(s.ta); o.sx = s.cx + a * c + 3.4 * q; o.sy = s.cy + a * q - 3.4 * c; }, sl = sst(0, 1, P[SL]), bm = sst(0, 1, pw(this.pBm, this.bm)), aim = pw(this.pAim, this.aim), th = this.th || 0;
    sh(J.n, -5.4 + P[C.tw] * 11); sh(J.f, 5.6 - P[C.tw] * 11); let nx = J.n.sx + P[C.nhx], ny = J.n.sy + P[C.nhy], fx = J.f.sx + P[C.fhx], fy = J.f.sy + P[C.fhy];
    if (th > 0) { nx = mix(nx, J.n.sx + 17.6, th); ny = mix(ny, J.n.sy - 3.5, th); fx = mix(fx, J.f.sx + 15.5, th); fy = mix(fy, J.f.sy - 6, th); }
    const holds = !!f.bomb; if (bm > 0.01) { nx = mix(nx, J.n.sx - 12.5 - 1.5 * aim, bm); ny = mix(ny, J.n.sy - 13.5 - 2 * aim, bm); fx = mix(fx, J.f.sx + mix(16.8, 10, aim), bm); fy = mix(fy, J.f.sy + mix(-3 + 1.4 * Math.sin(this.t * 5.3), -15, aim), bm); }      // one hand up at the bomb, the other out for balance; both go up before the throw
    ik(J.n.sx, J.n.sy, nx, ny, 9.6, 8.8, 1, J.n); ik(J.f.sx, J.f.sy, fx, fy, 9.6, 8.8, 1, J.f);
    if (qt < 1 && plant) { const c = mix(1, qt / Math.abs(face), 0.92 * sst(0, 0.6, 1 - qt)); for (const k of ['sx', 'jx', 'x']) J.f[k] *= c; }      // through a turn the hand on the staff comes in to the middle and out on the other side
    if (this.FA < 1) for (const j of plant ? [J.n] : [J.n, J.f]) for (const k of ['x', 'jx']) j[k] = j.sx + (j[k] - j.sx) * this.FA;
    this.miss = 0; if (H.hand2 && (this.strikeK >= END || H.kind === 'bow') && !rope && bm < 0.5) this.second(H, P[C.st] + spin, J);
    const at = h => { const a = Math.atan2(h.y - h.jy, h.x - h.jx); return [h.x + Math.cos(a) * 3.2, h.y + Math.sin(a) * 3.2]; }, gf = at(J.f), hk = plant ? 1 : 0;
    // the staff: on the shoulder, or slung across the back; through a turn it stands up behind his head and comes down on the other side
    let a0 = P[C.st]; a0 -= TAU * Math.round(a0 / TAU); const sa = mix(a0, -0.76, sl) * (plant ? mix(1, sst(0, 1, qt), 0.96) : 1) + spin; let gx, gy;
    if (plant) { const cx = s.cx - 3, cy = s.cy + 2; gx = mix(gf[0], cx, sl); gy = mix(gf[1], cy, sl); const nb = pw(this.pNb, this.nb) * (1 - sl); if (nb > 0.01) { const tx = gx - Math.sin(sa) * 8.5, ty = gy + Math.cos(sa) * 8.5; ik(J.n.sx, J.n.sy, mix(J.n.x, tx, nb), mix(J.n.y, ty, nb), 9.6, 8.8, 1, J.n); } } else [gx, gy] = at(J.n);
    const L = this.L || (this.L = { n: {}, f: {} }); L.n.sx = s.px - 2.7 + P[HIP]; L.f.sx = s.px + 2.7 - P[HIP]; L.n.sy = L.f.sy = s.py + 0.4; ik(L.n.sx, L.n.sy, P[C.nfx], -5.4 + P[C.nfy], 17.1, 15.1, -1, L.n); ik(L.f.sx, L.f.sy, P[C.ffx], -5.4 + P[C.ffy], 17.1, 15.1, -1, L.f);
    const farGrip = plant || H.kind === 'two' || H.kind === 'bow', air = this.w.rise + this.w.fall + this.w.hurt + this.w.apex > 0.5, hide = !plant && (rope || bm > 0.5), slide = mix(P[C.slide], -2, sl), weapon = () => { if (plant) this.staff(gx, gy, sa, this.spin - this.pSpin, slide, 1); else if (!hide) this.held(H, gx, gy, sa); }; this.grip = [gx, gy, sa];
    // far side: arm, staff over the shoulder, hand on it
    if (H.kind === 'dual' && !hide) { const a = Math.atan2(J.f.y - J.f.jy, J.f.x - J.f.jx); this.held(H, J.f.x + Math.cos(a) * 3.2, J.f.y + Math.sin(a) * 3.2, sa + H.st2, 1); }
    if (plant && sl > 0.5) weapon(); this.limb('arm_f', J.f, SHADE_A); if (plant && sl <= 0.5) weapon();
    if (plant || H.kind === 'dual' || !farGrip) this.hand('f', J.f, (plant && !(bm > 0.5) && !(th > 0.2)) || rope || H.kind === 'dual' ? 'hand_grip' : air || bm > 0.5 || th > 0.2 ? 'hand_fan' : 'hand_open');
    // what hangs behind him
    this.cloth('drape', ch.drapeB, ch.drapeF, 33, 9.4, 17.2, 4.2, 7.4); this.strip('scarf1', ch.scarf1, 6, 0, 28, 7, DROPS); this.strip('scarf0', ch.scarf0, 8, 0, 53, 14, DROPS);
    this.limb('leg_f', L.f, SHADE); this.boot('boot_f', L.f, P[C.ffr], SHADE); this.limb('leg_n', L.n, DROP); this.boot('boot_n', L.n, P[C.nfr]);
    this.torso(s); this.rigid('belt', s.wx, s.wy, s.wa, 0, -44.5, DROPB); this.hang('poncho', ch.poncho, this.ch.poncho, s.cx, s.cy, 0, -53, s.ta, 4, 5, -59);
    { const b = ch.bag, a = Math.atan2(b[4] - b[0], b[5] - b[1]) * gF; this.rigid('satchel', (b[0] - x) / (face * s.kx), (b[1] - y) / s.ky, -a, 0, -7, DROPS); }
    // everything he holds passes under his chin: the head and the scarf are painted last, so no arm, weapon or bomb ever crosses his face
    { const a = 0.5 - 6 * aim, b = -54 - 8 * aim + Math.sin(this.t * 9) * 0.4, c = Math.cos(s.ha), q = Math.sin(s.ha); this.bombAt = holds ? [x + (s.hx + a * c - b * q) * face * s.kx, y + (s.hy + a * q + b * c) * s.ky, gF * (s.ha + 0.1 - 0.55 * aim), aim > 0 ? 2 : 1] : null; }
    if (!plant) { weapon(); if (farGrip && !hide) this.hand('f', J.f, 'hand_grip'); }
    this.limb('arm_n', J.n, DROP); this.hand('n', J.n, bm > 0.5 || th > 0.2 ? 'hand_fan' : plant && !rope && !(bm > 0.5) && pw(this.pNb, this.nb) < 0.4 && air ? 'hand_fan' : 'hand_grip');
    { const a = Math.atan2(J.n.jy - J.n.sy, J.n.jx - J.n.sx) - Math.PI / 2, u = Math.atan2(Math.sin(a), Math.cos(a)); this.rigid('ponchoN', J.n.sx, J.n.sy, s.ta * 0.5 + clamp(u * 0.6, -1.3, 1.1), 0, 0, DROPS); }
    this.tuft(ch.tuft); this.head(P, s, alV); this.rigid('cowl', s.nx, s.ny, s.ta * 0.7 + s.ha * 0.3, 0, -60.5, DROPS);
    const blinkInv = f.inv > 0 && f.stun <= 0 && Math.sin(this.t * 50) > 0 ? 0.55 : 1; R.endFigure({ glow: 0.12 + 0.22 * (this.energy || 0), glowCol: GLOW, alpha: blinkInv });
    if (this.strikeK < 1.25 && !this.plain && plant && spin > 0.7) this.arc(R, gx, gy, sa, spin);
    this.ribbons(R, 1); this.effects(R, alV); if (!this.plain) this.grains(R, alV); if (UI && UI.mesh) this.mesh(R);
  }
  // the far hand of a two-handed weapon goes to its place on it; the weapon is brought to where both hands reach
  second(H, a, J) {
    const dx = Math.sin(a) * H.hand2 / K * this.FA, dy = -Math.cos(a) * H.hand2 / K, tip = h => { const q = Math.atan2(h.y - h.jy, h.x - h.jx); return [h.x + Math.cos(q) * 3.2, h.y + Math.sin(q) * 3.2]; }; let [gx, gy] = tip(J.n), tx = gx + dx, ty = gy + dy; const rx = tx - J.f.sx, ry = ty - J.f.sy, d = hyp(rx, ry), m = 20.4;
    if (d > m) { ik(J.n.sx, J.n.sy, J.n.x - rx / d * (d - m), J.n.y - ry / d * (d - m), 9.6, 8.8, 1, J.n); [gx, gy] = tip(J.n); tx = gx + dx; ty = gy + dy; }
    for (let i = 0, wx = tx, wy = ty; i < 3; i++) { ik(J.f.sx, J.f.sy, wx, wy, 9.6, 8.8, 1, J.f); const [hx, hy] = tip(J.f); this.miss = hyp(tx - hx, ty - hy) * K; wx += tx - hx; wy += ty - hy; }
  }
  // the tied tuft: a painting that stands up, bent along its chain
  tuft(D) { const p = this.M.parts.sprout, m = this.hv.g * this.HF, kx = this.s.kx; PA.pts(D, 4); this.put(grid(2, 5, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, t = -((ty - p.oy) / this.S) / 19.5; PA.at(t, PT); const q = (tx - p.ox) / this.S * kx * m; V[k] = PT.x - PT.ty * q; V[k + 1] = PT.y + PT.tx * q; this.uv(p, tx, ty, V, k); })); }
  // a painting that keeps its shape and is only pushed by how far its chain is from rest. top: the height in the painting where the chain begins
  hang(name, D, c, ox, oy, x0, y0, ang, nx, ny, top) {
    const p = this.M.parts[name], n = c.n, co = Math.cos(ang), si = Math.sin(ang), d = this.F < 0 ? -1 : 1, r = this.dev || (this.dev = new Float64Array(24)); let rx = r[0] = D[0], ry = r[1] = D[1]; for (let i = 0; i < n; i++) { const a = c.rest[i] * d; rx += Math.sin(a) * c.L[i]; ry += Math.cos(a) * c.L[i]; r[i * 2 + 2] = rx; r[i * 2 + 3] = ry; }
    const full = c.L.reduce((a, b) => a + b, 0) / K, seg = i => { const a = Math.atan2(D[i * 2 + 2] - D[i * 2], D[i * 2 + 3] - D[i * 2 + 1]) - c.rest[i] * d; return Math.atan2(Math.sin(a), Math.cos(a)); };
    this.put(grid(nx, ny, (u, v, V, k) => { const tx = u * p.W, ty = v * p.H, a = (tx - p.ox) / this.S - x0, Y = (ty - p.oy) / this.S, b = Y - y0; this.W(ox + a * co - b * si, oy + a * si + b * co, V, k); const t = clamp((Y - top) / full) * n, i = Math.min(n - 1, t | 0), q = t - i, px = mix(r[i * 2], r[i * 2 + 2], q), py = mix(r[i * 2 + 1], r[i * 2 + 3], q), g = -mix(seg(Math.max(0, i - (q < 0.5 ? 1 : 0))), seg(Math.min(n - 1, i + (q < 0.5 ? 0 : 1))), q < 0.5 ? q + 0.5 : q - 0.5) * sst(0, 0.8, t) * 0.6, cg = Math.cos(g), sg = Math.sin(g), ex = V[k] - px, ey = V[k + 1] - py;
      V[k] = mix(D[i * 2], D[i * 2 + 2], q) + ex * cg - ey * sg; V[k + 1] = mix(D[i * 2 + 1], D[i * 2 + 3], q) + ex * sg + ey * cg; this.uv(p, tx, ty, V, k); }), DROPF);
  }
  grains(R, al) { const few = R.kind === 'Canvas 2D'; for (let i = 0; i < this.sand.length; i++) { if (few && i % 2) continue; const p = this.sand[i], k = clamp((p.t + al / 60) / p.d), a = sst(0, 0.12, k) * (1 - k) * (1 - k); if (a < 0.03) continue; this.spr('grain', mix(p.px, p.x, al), mix(p.py, p.y, al), p.s * (1.15 - 0.5 * k), { alpha: a * 0.95 }); } }
}
const spinOf = k => k >= END ? 0 : k > 1.15 ? TAU : -1.5 * sst(0, 0.15, k) + (1.5 + TAU) * (k < 0.15 ? 0 : 1 - Math.pow(1 - clamp((k - 0.15) / 0.95), 2.4));
