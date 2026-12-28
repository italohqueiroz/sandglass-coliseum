// What the four painted nomads' skeletons have in common, once: the sheet of points a bent piece is laid on, and the smooth path it is bent along. Each figure of the lab carries its own copy of this; tools/lean-cast.mjs points the game's copies here.
// The same sums as the lab's, minus what nobody in the arena reads (the list of triangles, a fresh view of the arrays for every piece), and at a phone's size half the rows: the pen (quill.js) used to drop every second one after it had been worked out.
// Eight figures make their small copies of a large painting while the title is up. One at a time, with a picture of the page in between: all at once they held it still for a second and more on a slow phone. await turn() right before the heavy part.
async function told(r, u) {   // the file as it comes in, so that the loading screen can show it
  const L = globalThis.LOAD, all = +r.headers.get('content-length') || 0; if (!L || !L.on || !all || !r.body || !r.body.getReader) { const b = await r.blob(); if (L && L.on) L.file(u, 1); return b; }
  const got = [], q = r.body.getReader(); let n = 0; for (;;) { const { done, value } = await q.read(); if (done) break; got.push(value); n += value.length; L.file(u, Math.min(1, n / all)); } L.file(u, 1); return new Blob(got, { type: r.headers.get('content-type') || '' });
}
export async function picture(u) {
  if (typeof createImageBitmap === 'function') try { const r = await fetch(u); if (r.ok) return await createImageBitmap(await told(r, u)); } catch (e) {}
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; });
}
let line = Promise.resolve(); export const turn = () => line = line.then(() => globalThis.LOAD && LOAD.on ? LOAD.breath() : new Promise(ok => { const go = () => setTimeout(ok); setTimeout(() => { const late = setTimeout(go, 200); requestAnimationFrame(() => { clearTimeout(late); go(); }); }, 20); }));      // 200: a page nobody looks at gets no frames
// The clock of the figures. On the lighter tiers a rival is painted thirty times a second at most, so its body, hair and cloth are worked out thirty times a second too: a figure then goes on by two ticks of the game at once. Set before each step and each picture (cast.js).
export let DT = 1 / 60, TICKS = 1; export const pace = n => { if (n !== TICKS) { TICKS = n; DT = n / 60; } };
export const part = a => TICKS === 1 ? a : 1 - (1 - a) * (1 - a), rest = a => TICKS === 1 ? a : a * a;      // "goes a of the way each tick", "keeps a of it each tick"
// The poses of the four, mixed: w is how much of each shows, v how fast that changes, s the one that is wanted now. A critically damped spring each: no pose arrives at full speed in its first tick. One that is at rest where it belongs is passed over.
// Written out name by name: in a loop over the names of an object, V8 (Chrome) throws the fast version of the whole step away again and again. The shares are left in U, in the order of KEYS
export const KEYS = ['idle', 'run', 'antic', 'rise', 'apex', 'fall', 'land', 'brake', 'skid', 'hurt', 'climb'], U = new Float64Array(11);
export function ease(w, v, s, om) {
  const a = om * DT, e = 1 / (1 + a + 0.48 * a * a + 0.235 * a * a * a); let sum = 0, y = 0, u = 0, g = 0, x = 0, q = 0, z = 0;
  y = w.idle; u = v.idle; g = s === 'idle' ? 1 : 0; if (y !== g || u !== 0) { x = y - g; q = (u + om * x) * DT; z = clamp(g + (x + q) * e); v.idle = z === 0 || z === 1 ? 0 : (u - om * q) * e; w.idle = y = z; } sum += U[0] = y;
  y = w.run; u = v.run; g = s === 'run' ? 1 : 0; if (y !== g || u !== 0) { x = y - g; q = (u + om * x) * DT; z = clamp(g + (x + q) * e); v.run = z === 0 || z === 1 ? 0 : (u - om * q) * e; w.run = y = z; } sum += U[1] = y;
  y = w.antic; u = v.antic; g = s === 'antic' ? 1 : 0; if (y !== g || u !== 0) { x = y - g; q = (u + om * x) * DT; z = clamp(g + (x + q) * e); v.antic = z === 0 || z === 1 ? 0 : (u - om * q) * e; w.antic = y = z; } sum += U[2] = y;
  y = w.rise; u = v.rise; g = s === 'rise' ? 1 : 0; if (y !== g || u !== 0) { x = y - g; q = (u + om * x) * DT; z = clamp(g + (x + q) * e); v.rise = z === 0 || z === 1 ? 0 : (u - om * q) * e; w.rise = y = z; } sum += U[3] = y;
  y = w.apex; u = v.apex; g = s === 'apex' ? 1 : 0; if (y !== g || u !== 0) { x = y - g; q = (u + om * x) * DT; z = clamp(g + (x + q) * e); v.apex = z === 0 || z === 1 ? 0 : (u - om * q) * e; w.apex = y = z; } sum += U[4] = y;
  y = w.fall; u = v.fall; g = s === 'fall' ? 1 : 0; if (y !== g || u !== 0) { x = y - g; q = (u + om * x) * DT; z = clamp(g + (x + q) * e); v.fall = z === 0 || z === 1 ? 0 : (u - om * q) * e; w.fall = y = z; } sum += U[5] = y;
  y = w.land; u = v.land; g = s === 'land' ? 1 : 0; if (y !== g || u !== 0) { x = y - g; q = (u + om * x) * DT; z = clamp(g + (x + q) * e); v.land = z === 0 || z === 1 ? 0 : (u - om * q) * e; w.land = y = z; } sum += U[6] = y;
  y = w.brake; u = v.brake; g = s === 'brake' ? 1 : 0; if (y !== g || u !== 0) { x = y - g; q = (u + om * x) * DT; z = clamp(g + (x + q) * e); v.brake = z === 0 || z === 1 ? 0 : (u - om * q) * e; w.brake = y = z; } sum += U[7] = y;
  y = w.skid; u = v.skid; g = s === 'skid' ? 1 : 0; if (y !== g || u !== 0) { x = y - g; q = (u + om * x) * DT; z = clamp(g + (x + q) * e); v.skid = z === 0 || z === 1 ? 0 : (u - om * q) * e; w.skid = y = z; } sum += U[8] = y;
  y = w.hurt; u = v.hurt; g = s === 'hurt' ? 1 : 0; if (y !== g || u !== 0) { x = y - g; q = (u + om * x) * DT; z = clamp(g + (x + q) * e); v.hurt = z === 0 || z === 1 ? 0 : (u - om * q) * e; w.hurt = y = z; } sum += U[9] = y;
  y = w.climb; u = v.climb; g = s === 'climb' ? 1 : 0; if (y !== g || u !== 0) { x = y - g; q = (u + om * x) * DT; z = clamp(g + (x + q) * e); v.climb = z === 0 || z === 1 ? 0 : (u - om * q) * e; w.climb = y = z; } sum += U[10] = y;
  if (sum < 1e-3) { w[s] = sum = 1; U[KEYS.indexOf(s)] = 1; } return sum;
}
// A stride has eight keys and a smooth curve through them. wheel(t) works out once where in the stride t is and what the four keys round it count; on(L) is one channel there, at(L, m) the same for a list of lists
let ia = 0, ib = 0, ic = 0, id = 0, wa = 0, wb = 0, wc = 0, wd = 0;
export function wheel(t) { const f = (t - Math.floor(t)) * 8, i = f | 0, k = f - i, k2 = k * k, k3 = k2 * k; ia = i + 7 & 7; ib = i & 7; ic = i + 1 & 7; id = i + 2 & 7; wa = (2 * k2 - k - k3) / 2; wb = (2 - 5 * k2 + 3 * k3) / 2; wc = (k + 4 * k2 - 3 * k3) / 2; wd = (k3 - k2) / 2; }
export const on = L => L[ia] * wa + L[ib] * wb + L[ic] * wc + L[id] * wd, at = (L, m) => L[ia][m] * wa + L[ib][m] * wb + L[ic][m] * wc + L[id][m] * wd;
// something on its way to goal, critically damped: it arrives without overshooting, whatever its speed. The new place and speed are left in GO
export const GO = { x: 0, v: 0 }; export function glide(x, v, goal, om) { const w = om * DT, e = 1 / (1 + w + 0.48 * w * w + 0.235 * w * w * w), d = x - goal, t = (v + om * d) * DT; GO.v = (v - om * t) * e; GO.x = goal + (d + t) * e; }
export const hyp = (a, b) => Math.sqrt(a * a + b * b);       // Math.hypot guards against numbers no figure has, and takes ten times as long
// The channels all four have in the same place: 0 px, 1 py, 2 lean, 3 curl, 6 and 7 the head, 8 to 10 the near foot (x, y, turn), 11 to 13 the far one, 14 to 17 the hands, 18 the weapon's angle
// stunned: up he is bent back and trails his limbs, down he falls on his seat with hands and feet in the air, and on the floor he sits it out, swaying. w: the shares of the poses
const cl = v => v < 0 ? 0 : v > 1 ? 1 : v;
export function stunned(P, f, w, t) {
  if (!(f.stun > 0)) return; const k = w.hurt;
  if (!f.grounded && k > 0.02) { const up = cl(-f.vy / 300) * k, dn = cl(f.vy / 330) * k; P[2] -= 0.2 * up + 0.12 * dn; P[3] += 0.12 * dn; P[1] += 2.5 * dn; P[6] += 0.1 * up + 0.16 * dn; P[8] += 3 * dn; P[9] += 4 * up - 9 * dn; P[10] -= 0.35 * dn; P[11] += 4 * dn; P[12] += 6 * up - 7 * dn; P[13] -= 0.25 * dn; P[15] += 5 * up - 11 * dn; P[17] += 6 * up - 9 * dn; }
  if (f.grounded) { const g = w.land, a = Math.sin(t * 6.4) * g; P[2] += 0.09 * a + 0.05 * g; P[0] += 1.5 * a; P[6] += 0.12 * Math.sin(t * 6.4 + 0.9) * g + 0.06 * g; P[14] += 1.2 * a; P[16] += 1.2 * a; }
}
// a weapon carried in one hand turns half a radian a tick at most, always by way of the front: at a take-off it used to hang down behind from one picture to the next. g.st0: where it was, 1e9 when nowhere
export function wield(g, P, on) {
  const q = g.st0; if (!on) { g.st0 = 1e9; return; }
  if (q < 1e8) { let d = P[18] - q; d -= Math.round(d / 6.283185307179586) * 6.283185307179586; if (d < -2.4) d += 6.283185307179586; const m = 0.5 * TICKS; if (d > m) P[18] = q + m; else if (d < -m) P[18] = q - m; } g.st0 = P[18];
}
// the end of a climb: the rope ends at the deck, so the hands stay on its edge while the body rises past them, a foot comes up onto it, and he pushes himself over. k: how much of the climbing pose shows. The shoulders hang 56 units over the feet
export function mantle(P, f, k) {
  const r = f.onRope, top = r ? (f.y - r.y1) / 0.88 : f.grounded ? 0 : 99; if (top > 82 || k < 0.02) return;
  const s = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); }, on = k * s(82, 70, top), up = k * s(48, 12, top), foot = k * s(36, 22, top); P[2] += 0.4 * up; P[1] += 8 * up; P[6] -= 0.12 * up; const y = Math.max(-19, Math.min(17.5, 55 - top - P[1]));      // y: the deck's edge, seen from the shoulder
  if (P[15] < y) { P[15] += (y - P[15]) * on; P[14] += (12.5 - P[14]) * on; } if (P[17] < y) { P[17] += (y - P[17]) * on; P[16] += (16.5 - P[16]) * on; }
  P[8] += (9 - P[8]) * foot; P[9] += (-top - P[9]) * foot; P[10] -= P[10] * foot;
}
// The parts of an atlas come out of a file, some with a grid, some with a joint: here they all get the same fields in the same order (see chain.js), with room for what lithe.js notes down about each
export function alike(M) { for (const n in M.parts) { const p = M.parts[n]; M.parts[n] = { x: p.x, y: p.y, W: p.W, H: p.H, ox: p.ox, oy: p.oy, ax: p.ax, ay: p.ay, a0: p.a0, a1: p.a1, grid: p.grid, root: p.root, len: p.len, cut: undefined, foot: undefined, shaft: undefined, ...p }; } return M; }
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
