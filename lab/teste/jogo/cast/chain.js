// Hair and cloth: chains of points held by springs, stepped at a fixed 60 Hz. Visual only, never read by the simulation.
// Each segment stores its angle from straight down (positive towards +x), so a chain cannot stretch, whatever happens to it.
import { DT } from './lean.js';      // the game: the clock of the figures
const wrapMax = 2.5;

export class Chain {
  // o: { n segments, len total length, freq [root, tip] Hz, damp ratio to the body, drag to the air, inertia, couple, rest: angles for facing right, taper of segment length }
  constructor(o) {
    Object.assign(this, { freq: [4.6, 3.2], damp: 0.22, drag: 0.9, trail: 0, inertia: 0.05, couple: 0.55, grav: 0, limit: [-wrapMax, wrapMax] }, o);
    const n = this.n = o.n, w = []; let s = 0;
    for (let i = 0; i < n; i++) { const k = 1 - (o.taper || 0) * i / Math.max(1, n - 1); w.push(k); s += k; }
    this.L = w.map(k => k / s * o.len);
    this.a = new Float64Array(n); this.v = new Float64Array(n); this.pa = new Float64Array(n); this.restNow = new Float64Array(n);
    this.pts = new Float64Array((n + 1) * 2); this.draw = new Float64Array((n + 1) * 2);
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
  step(x, y, air, hit) {
    if (!this.live) { this.place(x, y); return; }
    const dt = DT, n = this.n;
    this.pr.x = this.root.x; this.pr.y = this.root.y; this.pa.set(this.a);
    const vx = (x - this.root.x) / dt, vy = (y - this.root.y) / dt;
    let ax = (vx - this.rv.x) / dt, ay = (vy - this.rv.y) / dt; const am = Math.hypot(ax, ay), cap = 5200; if (am > cap) { ax *= cap / am; ay *= cap / am; }
    this.rv.x = vx; this.rv.y = vy; this.root.x = x; this.root.y = y;
    const wx = air ? air.x : 0, wy = air ? air.y : 0;
    for (let sub = 0; sub < 2; sub++) {
      const h = dt / 2; let jx = vx, jy = vy;            // velocity of the joint above
      for (let i = 0; i < n; i++) {
        const u = n > 1 ? i / (n - 1) : 0, a = this.a[i], c = Math.cos(a), s = Math.sin(a), L = this.L[i];
        const f = (this.freq[0] + (this.freq[1] - this.freq[0]) * u) * 6.2831853;
        const lean = i ? (this.a[i - 1] - this.restNow[i - 1]) * this.couple : 0;     // a joint inherits most of its parent's swing, so the motion runs from root to tip
        let acc = f * f * (this.restNow[i] + lean - a);
        acc -= 2 * this.damp * f * (this.v[i] - (i ? this.v[i - 1] * this.couple : 0));
        acc -= (ax * c - ay * s) * this.inertia * (0.55 + 0.75 * u);                   // the body jerks away, the weight stays behind
        const px = jx + this.v[i] * L * c, py = jy - this.v[i] * L * s;
        acc -= ((px - wx) * c - (py - wy) * s) * this.drag * (0.5 + u);                // air pushes on what moves through it
        acc -= ((vx - wx) * c - (vy - wy) * s) * this.trail * (0.6 + 0.8 * u);          // the steady push of running. Kept apart from drag, so how far it streams and how fast it settles are tuned separately
        this.v[i] += acc * h; this.a[i] += this.v[i] * h;
        const lo = this.limit[0], hi = this.limit[1];
        if (a < lo) { this.v[i] += (lo - a) * 1500 * h; this.v[i] *= 0.9; } else if (a > hi) { this.v[i] += (hi - a) * 1500 * h; this.v[i] *= 0.9; }   // a firm but soft stop, so a turn never snaps the chain
        jx += this.v[i] * L * c; jy -= this.v[i] * L * s;
      }
      ax *= 0.5; ay *= 0.5;
    }
    this.solve(hit);
  }
  solve(hit) {
    let x = this.root.x, y = this.root.y; const P = this.pts; P[0] = x; P[1] = y;
    for (let i = 0; i < this.n; i++) {
      const L = this.L[i]; let a = this.a[i], qx = x + Math.sin(a) * L, qy = y + Math.cos(a) * L;
      if (hit) for (const h of hit) {
        const dx = qx - h.x, dy = qy - h.y, d2 = dx * dx + dy * dy; if (d2 >= h.r * h.r || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), ex = h.x + dx / d * h.r, ey = h.y + dy / d * h.r, na = Math.atan2(ex - x, ey - y);   // turn the segment until its end sits on the surface; the length stays
        let da = na - a; da = Math.atan2(Math.sin(da), Math.cos(da)); a += da; this.a[i] = a; if (this.v[i] * da < 0) this.v[i] *= 0.35;
        qx = x + Math.sin(a) * L; qy = y + Math.cos(a) * L;
      }
      x = qx; y = qy; P[i * 2 + 2] = x; P[i * 2 + 3] = y;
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
