// What the four painted nomads' skeletons have in common, once: the sheet of points a bent piece is laid on, and the smooth path it is bent along. Each figure of the lab carries its own copy of this; tools/lean-cast.mjs points the game's copies here.
// The same sums as the lab's, minus what nobody in the arena reads (the list of triangles, a fresh view of the arrays for every piece), and at a phone's size half the rows: the pen (quill.js) used to drop every second one after it had been worked out.
// Eight figures make their small copies of a large painting while the title is up. One at a time, with a picture of the page in between: all at once they held it still for a second and more on a slow phone. await turn() right before the heavy part.
let line = Promise.resolve(); export const turn = () => line = line.then(() => new Promise(ok => { const go = () => setTimeout(ok); setTimeout(() => { const late = setTimeout(go, 200); requestAnimationFrame(() => { clearTimeout(late); go(); }); }, 20); }));      // 200: a page nobody looks at gets no frames
// The clock of the figures. On the lighter tiers a rival is painted thirty times a second at most, so its body, hair and cloth are worked out thirty times a second too: a figure then goes on by two ticks of the game at once. Set before each step and each picture (cast.js).
export let DT = 1 / 60, TICKS = 1; export const pace = n => { if (n !== TICKS) { TICKS = n; DT = n / 60; } };
export const part = a => TICKS === 1 ? a : 1 - (1 - a) * (1 - a), rest = a => TICKS === 1 ? a : a * a;      // "goes a of the way each tick", "keeps a of it each tick"
export const V = new Float32Array(4 * 400), I = new Uint16Array(6 * 400);
let half = false; export const coarse = on => { half = on; };                    // set by the pen for each figure it is about to draw: fewer than 3 device pixels to a world unit
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
// only the two outer columns of a piece are ever used by canvas 2D
export function grid(nx, ny, put) {
  if (nx > ny) { ny = 1; if (half && nx > 4) nx = (nx + 1) >> 1; } else { nx = 1; if (half && ny > 4) ny = (ny + 1) >> 1; } let k = 0;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { put(i / nx, j / ny, V, k); k += 4; } return [k, nx * ny * 6, nx, ny];
}
// smooth path through a few points, sampled by share of its length; past the ends it carries straight on
export class Path {
  constructor() { this.x = new Float64Array(33); this.y = new Float64Array(33); this.l = new Float64Array(33); this.n = 0; this.i = 1; this.len = 1; }
  limb(ax, ay, bx, by, cx, cy, r = 0.42) {                // two bones with a rounded joint
    const m = this.n = half ? 14 : 22, X = this.x, Y = this.y, e0 = 1 - r, e1 = 1 + r, p0x = ax + (bx - ax) * e0, p0y = ay + (by - ay) * e0, p2x = bx + (cx - bx) * r, p2y = by + (cy - by) * r;
    for (let i = 0; i <= m; i++) { const t = i / m * 2; if (t <= e0) { X[i] = ax + (bx - ax) * t; Y[i] = ay + (by - ay) * t; } else if (t >= e1) { X[i] = bx + (cx - bx) * (t - 1); Y[i] = by + (cy - by) * (t - 1); } else { const q = (t - e0) / (2 * r), a = (1 - q) * (1 - q), b = 2 * q * (1 - q), c = q * q; X[i] = a * p0x + b * bx + c * p2x; Y[i] = a * p0y + b * by + c * p2y; } } return this.meas(); }
  pts(P, n) {                                             // Catmull-Rom through n points in a flat array
    const m = this.n = Math.min(32, (n - 1) * (half ? 3 : 4)), X = this.x, Y = this.y;
    for (let i = 0; i <= m; i++) { const f = i / m * (n - 1), a = Math.min(n - 2, f | 0), k = f - a, k2 = k * k, k3 = k2 * k, i0 = Math.max(0, a - 1) * 2, i1 = a * 2, i2 = i1 + 2, i3 = Math.min(n - 1, a + 2) * 2, w0 = (2 * k2 - k - k3) / 2, w1 = (2 - 5 * k2 + 3 * k3) / 2, w2 = (k + 4 * k2 - 3 * k3) / 2, w3 = (k3 - k2) / 2;
      X[i] = P[i0] * w0 + P[i1] * w1 + P[i2] * w2 + P[i3] * w3; Y[i] = P[i0 + 1] * w0 + P[i1 + 1] * w1 + P[i2 + 1] * w2 + P[i3 + 1] * w3; } return this.meas(); }
  meas() { const X = this.x, Y = this.y, l = this.l; l[0] = 0; for (let i = 1; i <= this.n; i++) { const dx = X[i] - X[i - 1], dy = Y[i] - Y[i - 1]; l[i] = l[i - 1] + Math.sqrt(dx * dx + dy * dy); } this.len = l[this.n] || 1e-6; this.i = 1; return this; }
  at(s, o) {                                              // s in 0..1 of the length. Rows are asked for in order: the search goes on where it stopped
    const n = this.n, l = this.l, X = this.x, Y = this.y, L = s * this.len; let i = this.i; if (l[i - 1] >= L) i = 1; while (i < n && l[i] < L) i++; this.i = i; const d = l[i] - l[i - 1] || 1e-6, k = s < 0 || s > 1 ? (L - l[i - 1]) / d : clamp((L - l[i - 1]) / d); o.x = X[i - 1] + (X[i] - X[i - 1]) * k; o.y = Y[i - 1] + (Y[i] - Y[i - 1]) * k;
    const a = Math.max(0, i - (half ? 1 : 2)), b = Math.min(n, i + 1), tx = X[b] - X[a], ty = Y[b] - Y[a], q = Math.sqrt(tx * tx + ty * ty) || 1; o.tx = tx / q; o.ty = ty / q; return o; }
}
