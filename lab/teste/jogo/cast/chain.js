// Hair and cloth: chains of points held by springs, stepped at a fixed 60 Hz. Visual only, never read by the simulation.
// Each segment stores its angle from straight down (positive towards +x), so a chain cannot stretch, whatever happens to it.
import { DT } from './lean.js';      // the game: the clock of the figures
const wrapMax = 2.5;

export class Chain {
  // o: { n segments, len total length, freq [root, tip] Hz, damp ratio to the body, drag to the air, inertia, couple, rest: angles for facing right, taper of segment length }
  constructor(o) {
const or = (v, d) => v === undefined ? d : v;            // every chain has the same fields in the same order, whatever it was made with: this is the code that runs most, and it runs best on objects that look alike
    this.n = o.n; this.len = o.len; this.taper = or(o.taper, 0); this.freq = o.freq || [4.6, 3.2]; this.damp = or(o.damp, 0.22); this.drag = or(o.drag, 0.9); this.trail = or(o.trail, 0); this.inertia = or(o.inertia, 0.05); this.couple = or(o.couple, 0.55); this.rest = o.rest; this.limit = o.limit || [-wrapMax, wrapMax]; this.whip = or(o.whip, 0); this.at = o.at; this.b = or(o.b, 0); this.fan = or(o.fan, 0); this.lim0 = undefined;
    const n = this.n = o.n, w = []; let s = 0;
    for (let i = 0; i < n; i++) { const k = 1 - (o.taper || 0) * i / Math.max(1, n - 1); w.push(k); s += k; }
    this.L = w.map(k => k / s * o.len);
    this.a = new Float64Array(n); this.v = new Float64Array(n); this.pa = new Float64Array(n); this.restNow = new Float64Array(n);
    this.sa = new Float64Array(n).fill(NaN); this.sn = new Float64Array(n); this.cs = new Float64Array(n); this.pts = new Float64Array((n + 1) * 2); this.draw = new Float64Array((n + 1) * 2);
    this.root = { x: 0, y: 0 }; this.pr = { x: 0, y: 0 }; this.rv = { x: 0, y: 0 }; this.live = false;
  }
  setRest(dir, extra) { for (let i = 0; i < this.n; i++) this.restNow[i] = this.rest[i] * dir + (extra ? extra(i) : 0); }
  place(x, y) {                                          // appear at a point, at rest
    this.root.x = this.pr.x = x; this.root.y = this.pr.y = y; this.rv.x = this.rv.y = 0;
    for (let i = 0; i < this.n; i++) { this.a[i] = this.pa[i] = this.restNow[i]; this.v[i] = 0; } this.live = true; this.solve();
  }
  shift(dx, dy) {                                        // teleport: the root, its history and so every point move together; the swing it had carries on
    this.root.x += dx; this.root.y += dy; this.pr.x += dx; this.pr.y += dy; for (let i = 0; i <= this.n; i++) { this.pts[i * 2] += dx; this.pts[i * 2 + 1] += dy; }
  }
  // move the root to (x, y). air: { x, y } wind velocity. hit: [{ x, y, r }] circles the points may not enter
  // (perf, Dec 2026: the same sums in the same order; what does not change inside the loop is read once, and the sines the last solve() took are not taken again)
  step(x, y, air, hit) {
    if (!this.live) { this.place(x, y); return; }
    const dt = DT, n = this.n, A = this.a, V = this.v, R = this.restNow, LL = this.L, SA = this.sa, SN = this.sn, CS = this.cs, root = this.root, pr = this.pr, rv = this.rv, couple = this.couple, inertia = this.inertia, drag = this.drag, trail = this.trail, damp2 = 2 * this.damp, f0 = this.freq[0], f1 = this.freq[1] - f0, lo = this.limit[0], hi = this.limit[1], last = n > 1 ? n - 1 : 1;
    pr.x = root.x; pr.y = root.y; const pa = this.pa; for (let i = 0; i < n; i++) pa[i] = A[i];
    const vx = (x - root.x) / dt, vy = (y - root.y) / dt;
    let ax = (vx - rv.x) / dt, ay = (vy - rv.y) / dt; const am = Math.sqrt(ax * ax + ay * ay), cap = 5200; if (am > cap) { ax *= cap / am; ay *= cap / am; }
    rv.x = vx; rv.y = vy; root.x = x; root.y = y;
    const wx = air ? air.x : 0, wy = air ? air.y : 0, h = dt / 2;
    for (let sub = 0; sub < 2; sub++) {
      let jx = vx, jy = vy, lean = 0, pv = 0;            // velocity of the joint above; how far it is from rest, and its turning
      for (let i = 0; i < n; i++) {
        const u = i / last, a = A[i], known = a === SA[i], c = known ? CS[i] : Math.cos(a), s = known ? SN[i] : Math.sin(a), L = LL[i], r = R[i], v0 = V[i], f = (f0 + f1 * u) * 6.2831853;
        let acc = f * f * (r + lean - a);                                               // a joint inherits most of its parent's swing, so the motion runs from root to tip
        acc -= damp2 * f * (v0 - pv);
        acc -= (ax * c - ay * s) * inertia * (0.55 + 0.75 * u);                         // the body jerks away, the weight stays behind
        const px = jx + v0 * L * c, py = jy - v0 * L * s;
        acc -= ((px - wx) * c - (py - wy) * s) * drag * (0.5 + u);                      // air pushes on what moves through it
        acc -= ((vx - wx) * c - (vy - wy) * s) * trail * (0.6 + 0.8 * u);                // the steady push of running. Kept apart from drag, so how far it streams and how fast it settles are tuned separately
        let v = v0 + acc * h; const a1 = a + v * h;
        if (a < lo) { v += (lo - a) * 1500 * h; v *= 0.9; } else if (a > hi) { v += (hi - a) * 1500 * h; v *= 0.9; }   // a firm but soft stop, so a turn never snaps the chain
        A[i] = a1; V[i] = v; lean = (a1 - r) * couple; pv = v * couple; jx += v * L * c; jy -= v * L * s;
      }
      ax *= 0.5; ay *= 0.5;
    }
    if (!(A[n - 1] < 40 && A[n - 1] > -40 && A[0] < 40 && A[0] > -40)) { this.place(x, y); return; }      // six turns round its own root, or no number at all: two ticks at once were too much for it. It hangs still again instead of being lost for the rest of the round
    this.solve(hit);
  }
  solve(hit) {
    const A = this.a, LL = this.L, SA = this.sa, SN = this.sn, CS = this.cs, P = this.pts; let x = this.root.x, y = this.root.y; P[0] = x; P[1] = y;
    for (let i = 0; i < this.n; i++) {
      const L = LL[i]; let a = A[i], sn = Math.sin(a), cs = Math.cos(a), qx = x + sn * L, qy = y + cs * L;
      if (hit) for (const h of hit) {
        const dx = qx - h.x, dy = qy - h.y, d2 = dx * dx + dy * dy; if (d2 >= h.r * h.r || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), ex = h.x + dx / d * h.r, ey = h.y + dy / d * h.r, na = Math.atan2(ex - x, ey - y);   // turn the segment until its end sits on the surface; the length stays
        let da = na - a; da = Math.atan2(Math.sin(da), Math.cos(da)); a += da; A[i] = a; if (this.v[i] * da < 0) this.v[i] *= 0.35;
        sn = Math.sin(a); cs = Math.cos(a); qx = x + sn * L; qy = y + cs * L;
      }
      SA[i] = a; SN[i] = sn; CS[i] = cs; x = qx; y = qy; P[i * 2 + 2] = x; P[i * 2 + 3] = y;
    }
  }
  // points between the last two steps, for drawing. ox, oy: where the drawn root is, so the chain never leaves the head it hangs from
  sample(al, ox, oy) {
    let x = ox !== undefined ? ox : this.pr.x + (this.root.x - this.pr.x) * al, y = oy !== undefined ? oy : this.pr.y + (this.root.y - this.pr.y) * al;
    const D = this.draw; D[0] = x; D[1] = y;
    for (let i = 0; i < this.n; i++) { const a = this.pa[i] + (this.a[i] - this.pa[i]) * al; x += Math.sin(a) * this.L[i]; y += Math.cos(a) * this.L[i]; D[i * 2 + 2] = x; D[i * 2 + 3] = y; }
    return D;
  }
  lean() { const P = this.pts, n = this.n; return Math.atan2(P[n * 2] - P[0], P[n * 2 + 1] - P[1]); }   // angle from the root to the tip, away from straight down
}
