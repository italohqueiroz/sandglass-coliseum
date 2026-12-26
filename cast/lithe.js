// The four painted nomads on the two light tiers (low and mini): the same pictures as js/<name>.js and quill.js draw there, stroke for stroke, for a fraction of the page's time.
// The lab's figures lay every piece on a small sheet of points, each point worked out by a function of its own, and the pen then looks at that sheet to see which strokes it can be done with. That is right for a figure that fills the screen. Here one is 140 pixels tall and painted thirty or sixty times a second, and that detour was two thirds of what it cost.
// So: a stiff piece is one matrix, written down at once. A bent one is worked out row by row, its two edges only, and cut into bands by the rule of quill.js. Nothing is allocated.
// lithe(Figure, {...}) goes between a figure of the lab and its nomad.js. It only acts while the brush says so (R.lithe, set in cast.js: low or mini, on the arena, under 2.4 device pixels to a world unit). Everything else, computers and the picker's demos among it, runs the lab's own code as before.
import { Path, coarse } from './lean.js';
const K = 0.88, TAU = Math.PI * 2, HALF = Math.PI / 2, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const PITCH = { front: 0.02, quarter: 0.03, up: 0.34, halfup: 0.19, mid: 0.04, halfdown: -0.13, down: -0.3, back: 0.1 }, YAW = { front: -0.52, quarter: -0.26 };
const PA = new Path(), PT = { x: 0, y: 0, tx: 0, ty: 0 }, LX = new Float64Array(40), LY = new Float64Array(40), RX = new Float64Array(40), RY = new Float64Array(40), TV = new Float64Array(40), REST = new Float64Array(24), SEG = new Float64Array(12), MID = new Float64Array(14), WD = new Float64Array(7), TORSO = new Float64Array(8);
const rows = n => n > 4 ? (n + 1) >> 1 : n;                // lean.js grid() at a phone's size: every second row

// where a piece of the atlas lies in the copy of it that is used: whole texels (see quill.js), and which point of the painting its corner is. y0, y1: only that part of its height
function cut(p, A, iw, y0, y1) {
  const g = iw / A, u0 = (p.x + 0.5) * g, u1 = (p.x + p.W - 0.5) * g, a = clamp(y0, 0.5, p.H - 0.5), b = clamp(y1, 0.5, p.H - 0.5), v0 = (p.y + a) * g, v1 = (p.y + b) * g, X = Math.max(0, Math.floor(u0 + 0.01)), Y = Math.max(0, Math.floor(v0 + 0.01)), W = Math.min(iw, Math.ceil(u1 - 0.01)) - X, H = Math.min(iw, Math.ceil(v1 - 0.01)) - Y, kx = p.W / (u1 - u0), ky = (y1 - y0) / (v1 - v0);
  return { iw, X, Y, W, H, u0, u1, a: v0, v: v1, kx, ky, tx: (X - u0) * kx, ty: y0 + (Y - v0) * ky };
}

// bands between two edges: m rows down the piece, (LX, LY) its left edge, (RX, RY) its right one, in device pixels, TV the texel row of each. The rule and the sums are quill.js's
let tol = 1.37, skew = 4.8;                               // how far a band may stray from the bend before a new one begins, device pixels
function bands(R, im, m, u0, u1) {
  const c = R.c, iw = im.width, ih = im.height, far = tol, wide = skew; let j0 = 0;
  while (j0 < m) {
    const ax = LX[j0], ay = LY[j0], bx = RX[j0], by = RY[j0], wx = bx - ax, wy = by - ay; let j1 = m > 1 ? j0 + 1 : m;
    for (let t = j0 + 2; t <= m; t++) { const cx = LX[t], cy = LY[t], dx = RX[t], dy = RY[t]; if (Math.abs(dx - cx - wx) + Math.abs(dy - cy - wy) > wide) break; let bad = false; const n = 1 / (t - j0), ex = (cx - ax) * n, ey = (cy - ay) * n, fx = (dx - bx) * n, fy = (dy - by) * n;
      for (let i = j0 + 1, q = 1; i < t; i++, q++) if (Math.abs(ax + ex * q - LX[i]) + Math.abs(ay + ey * q - LY[i]) > far || Math.abs(bx + fx * q - RX[i]) + Math.abs(by + fy * q - RY[i]) > far) { bad = true; break; } if (bad) break; j1 = t; }
    const cx = LX[j1], cy = LY[j1], dx = RX[j1], dy = RY[j1], ex = (wx + dx - cx) / 2, ey = (wy + dy - cy) / 2, gx = (cx - ax + dx - bx) / 2, gy = (cy - ay + dy - by) / 2, mx = (ax + bx + cx + dx) / 4, my = (ay + by + cy + dy) / 4, gl = Math.sqrt(gx * gx + gy * gy) || 1e-6, open = m > 1 ? Math.min(4, 0.7 + (Math.abs(dx - cx - wx) + Math.abs(dy - cy - wy)) * 0.3) : 0, va = TV[j0], vd = TV[j1], dv = vd - va, du = u1 - u0;
    let y0 = j0 ? va - dv * open / gl : va, y1 = j1 < m ? vd + dv * open / gl : vd; if (y1 < y0) { const q = y0; y0 = y1; y1 = q; }
    if (y1 - y0 > 0.5) { const X = Math.max(0, Math.floor(u0 + 0.01)), Y = Math.max(0, Math.floor(y0 + 0.01)), W = Math.min(iw, Math.ceil(u1 - 0.01)) - X, H = Math.min(ih, Math.ceil(y1 - 0.01)) - Y; if (W > 0 && H > 0) { const ux = ex / du, uy = ey / du, vx = gx / dv, vy = gy / dv, a = X - (u0 + u1) / 2, b = Y - (va + vd) / 2; c.setTransform(ux, uy, vx, vy, mx + ux * a + vx * b, my + uy * a + vy * b); c.drawImage(im, X, Y, W, H, 0, 0, W, H); } }
    j0 = j1;
  }
}

/* ---------- arms and legs, ready bent ----------
   An arm is two bones of fixed length: how it looks depends on one number, how far the elbow is bent. So each of the four limbs is painted once in twenty-nine bends, five degrees apart, while the title is up, the shaft of the boot with the leg it follows, the hand with the near arm: one stroke where there were four, five and six.
   What is drawn is laid from joint to joint exactly; only the bend between is the nearest of the twenty-nine, a third of a pixel from the true one at a phone's size. Arms foreshortened by a turn, or drawn out of their length, are still bent live */
const HANDS = { hand_grip: 'arm_n', hand_open: 'arm_n_hand_open', hand_fan: 'arm_n_hand_fan' }, BENDS = 29, FIRST = 8 * Math.PI / 180, STEP = 5 * Math.PI / 180, BONES = { arm_f: [9.6, 8.8, -1], arm_n: [9.6, 8.8, -1], leg_f: [17.1, 15.1, 1], leg_n: [17.1, 15.1, 1], arm_n_hand_open: [9.6, 8.8, -1], arm_n_hand_fan: [9.6, 8.8, -1] };
export function limbs(R, tex, M, env) {
  if (!(env.scale() < 2.6)) return; const T = R.tex[tex], S = M.S, d = Math.min(S / 2, 0.98 * K * env.scale()), wide = 512, out = {}, keep = [tol, skew], Q = { c: null }; let cv = null, g = null; tol = 0.45; skew = 1.6; coarse(false);
  try { for (const go of [false, true]) { let px = 1, py = 1, row = 0;                   // once to see how much room it takes, once to paint
    for (const name in BONES) {
      const [l1, l2, way] = BONES[name], fist = name.startsWith('arm_n') ? M.parts[name.slice(6) || 'hand_grip'] : null, p = M.parts[name.slice(0, 5)], im = name.endsWith('_f') ? T.sh[1] : T.lv[1], leg = name[0] === 'l', b = leg ? M.parts[name.replace('leg', 'boot')] : null, G = im.width / M.A, m = 14, H = leg ? p.a1 + p.oy - 0.9 * S : p.H, l = 1 / (p.a1 - p.a0), list = [], ank = b ? b.oy + b.ay : 0, shaft = b ? cut(b, M.A, im.width, 0, ank - 0.6 * S) : null;
      for (let k = 0; k < BENDS; k++) {
        const th = FIRST + k * STEP, D = Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(th)), a = (l1 * l1 - l2 * l2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)) * way; PA.limb(0, 0, h, a, 0, D); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const see = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }, e0 = -(p.ax + p.ox) / S, e1 = (p.W - p.ax - p.ox) / S;
        for (let j = 0; j <= m; j++) { const ty = j / m * H; PA.at((ty - p.a0 - p.oy) * l, PT); LX[j] = PT.x + PT.ty * e0; LY[j] = PT.y - PT.tx * e0; RX[j] = PT.x + PT.ty * e1; RY[j] = PT.y - PT.tx * e1; see(LX[j], LY[j]); see(RX[j], RY[j]); TV[j] = (p.y + clamp(ty, 0.5, p.H - 0.5)) * G; }
        const an = Math.atan2(D - a, -h) - HALF, c = Math.cos(an), s = Math.sin(an); if (b) for (const u of [0, b.W]) for (const v of [0, ank - 0.6 * S]) { const dx = (u - b.ox - b.ax) / S, dy = (v - ank) / S; see(dx * c - dy * s, D + dx * s + dy * c); }
        const hn = Math.atan2(D - a, -h) - (name === 'arm_n' ? 0.33 : HALF), hc = Math.cos(hn), hs = Math.sin(hn), held = fist ? cut(fist, M.A, im.width, 0, fist.H) : null; if (fist) for (const u of [0, fist.W]) for (const v of [0, fist.H]) { const dx = (u - fist.ox) / S, dy = (v - fist.oy) / S; see(dx * hc - dy * hs, D + dx * hs + dy * hc); }      // the hand is stiff on its forearm
        const w = Math.ceil((x1 - x0) * d) + 3, hh = Math.ceil((y1 - y0) * d) + 3; if (px + w + 1 > wide) { px = 1; py += row + 1; row = 0; } const ox = px + 1.5 - x0 * d, oy = py + 1.5 - y0 * d; list.push({ x: px, y: py, w, h: hh, ox: ox - px, oy: oy - py, D, k }); row = Math.max(row, hh);
        if (go) { Q.c = g; for (let j = 0; j <= m; j++) { LX[j] = LX[j] * d + ox; LY[j] = LY[j] * d + oy; RX[j] = RX[j] * d + ox; RY[j] = RY[j] * d + oy; } bands(Q, im, m, (p.x + 0.5) * G, (p.x + p.W - 0.5) * G);
          if (b) { const dx = (shaft.tx - b.ox - b.ax) / S, dy = (shaft.ty - ank) / S, kx = shaft.kx / S * d, ky = shaft.ky / S * d; g.setTransform(c * kx, s * kx, -s * ky, c * ky, ox + (dx * c - dy * s) * d, oy + (D + dx * s + dy * c) * d); g.drawImage(im, shaft.X, shaft.Y, shaft.W, shaft.H, 0, 0, shaft.W, shaft.H); }
          if (fist) { const dx = (held.tx - fist.ox) / S, dy = (held.ty - fist.oy) / S, kx = held.kx / S * d, ky = held.ky / S * d; g.setTransform(hc * kx, hs * kx, -hs * ky, hc * ky, ox + (dx * hc - dy * hs) * d, oy + (D + dx * hs + dy * hc) * d); g.drawImage(im, held.X, held.Y, held.W, held.H, 0, 0, held.W, held.H); } }
        px += w + 1;
      }
      out[name] = { list, d, l1: l1 * l1, l2: l2 * l2, sum: l1 * l1 + l2 * l2, two: 2 * l1 * l2, way };
    }
    if (!go) { cv = document.createElement('canvas'); cv.width = wide; cv.height = py + row + 2; g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; }
  } } finally { [tol, skew] = keep; } out.im = cv; if (typeof createImageBitmap === 'function') createImageBitmap(cv).then(b => { out.im = b; }, () => {}); R.limbs = out;
}

// o: tex, the name of its texture; torso, its rows; stiff, how far a painting that hangs turns with its chain; mop, the head has a spring of its own (Odo)
export const lithe = (Fig, o) => class extends Fig {
  armOf = null; armBent = null; legOf = null; legBent = null;                            // a leg waits for its boot: the foot goes under the shaft that is painted with the leg
  paper(tint) { const T = this.R.tex[o.tex]; return tint ? T.sh[2] : T.lv[2]; }      // under 2.4 pixels to a unit the pen always takes the small copy
  // a stiff piece: the point (x0, y0) of the painting, in figure units, comes to lie on (x, y), turned by the angle whose cosine and sine are c and s
  stiff(q, im, x, y, c, s, x0, y0) {
    const v = this.R.off, z = v.s, S = this.S, Fx = this.F * this.s.kx * z, Fy = this.s.ky * z, dx = q.tx / S - x0, dy = q.ty / S - y0, kx = q.kx / S, ky = q.ky / S, g = this.R.c; g.setTransform(c * kx * Fx, s * kx * Fy, -s * ky * Fx, c * ky * Fy, v.x + this.X * z + (x + dx * c - dy * s) * Fx, v.y + this.Y * z + (y + dx * s + dy * c) * Fy); g.drawImage(im, q.X, q.Y, q.W, q.H, 0, 0, q.W, q.H);
  }
  whole(p, im) { const q = p.cut; return q && q.iw === im.width ? q : p.cut = cut(p, this.M.A, im.width, 0, p.H); }
  rigid(name, x, y, a, x0, y0, t) { if (!this.R.lithe) return super.rigid(name, x, y, a, x0, y0, t); const p = this.M.parts[name], im = this.paper(t && t.tint), S = this.S; this.stiff(this.whole(p, im), im, x, y, Math.cos(a), Math.sin(a), p.ox / S + x0, p.oy / S + y0); }
  hand(side, j, name) {
    if (!this.R.lithe) return super.hand(side, j, name); if (this.armOf === j) { this.armOf = null; const B = this.R.limbs, q = B[HANDS[name]]; this.laid((q || B.arm_n).list[this.armBent.k], j); return; }      // the near arm waited for its hand: the two are one picture
    const p = this.M.parts[name], im = this.paper(side === 'f'), fa = Math.atan2(j.y - j.jy, j.x - j.jx), a = name === 'hand_grip' ? fa - 0.33 : fa - HALF, S = this.S; this.stiff(this.whole(p, im), im, j.x, j.y, Math.cos(a), Math.sin(a), p.ox / S, p.oy / S); }
  boot(name, j, turn, t) {
    if (!this.R.lithe) return super.boot(name, j, turn, t); const p = this.M.parts[name], im = this.paper(t && t.tint), S = this.S, d = Math.atan2(j.y - j.jy, j.x - j.jx) - HALF, ank = p.oy + p.ay; let q = p.foot, r = p.shaft; if (!q || q.iw !== im.width) { q = p.foot = cut(p, this.M.A, im.width, ank - 2.4 * S, p.H); r = p.shaft = cut(p, this.M.A, im.width, 0, ank - 0.6 * S); }
    const x0 = (p.ox + p.ax) / S, y0 = ank / S; if (!this.shod(j, turn, !!(t && t.tint))) this.stiff(q, im, j.x, j.y, Math.cos(turn), Math.sin(turn), x0, y0); if (this.legOf === j) { this.legOf = null; this.laid(this.legBent, j); return; } this.stiff(r, im, j.x, j.y, Math.cos(d), Math.sin(d), x0, y0);
  }
  // the shoe he was dealt, on this foot: one stroke, where his own painted foot would be another. far: the leg in shade. false: there is none, and he wears his own
  shod(j, turn, far) {
    const W = this.env && this.env.shoes ? this.env.shoes() : null, q = W && this.f ? W.cut[this.f.shoe] : null; if (!q) return false; const S = this.S, o = SHOE, g = this.R.c; o.X = q.X; o.Y = q.Y + (far ? W.down : 0); o.W = q.W; o.H = q.H; o.kx = o.ky = q.k * S; o.tx = q.x * S; o.ty = q.y * S; g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; this.stiff(o, W.im, j.x, j.y, Math.cos(turn), Math.sin(turn), 0, 0); return true;
  }
  // a piece along the path in PA, in figure units: row by row, t0 + t1 * ty of its length, e0 and e1 the two edges beside it
  along(p, im, m, t0, t1, e0, e1) {
    const v = this.R.off, z = v.s, Fx = this.F * this.s.kx * z, Fy = this.s.ky * z, X = v.x + this.X * z, Y = v.y + this.Y * z, g = im.width / this.M.A, H = p.H;
    for (let j = 0; j <= m; j++) { const ty = j / m * H; PA.at(t0 + t1 * ty, PT); LX[j] = X + (PT.x + PT.ty * e0) * Fx; LY[j] = Y + (PT.y - PT.tx * e0) * Fy; RX[j] = X + (PT.x + PT.ty * e1) * Fx; RY[j] = Y + (PT.y - PT.tx * e1) * Fy; TV[j] = (p.y + (ty < 0.5 ? 0.5 : ty > H - 0.5 ? H - 0.5 : ty)) * g; } bands(this.R, im, m, (p.x + 0.5) * g, (p.x + p.W - 0.5) * g);
  }
  // which of the ready bends is this limb? null: none, bend it here
  bent(name, j) {
    const B = this.R.limbs; if (!B) return null; const q = B[name], ux = j.jx - j.sx, uy = j.jy - j.sy, vx = j.x - j.jx, vy = j.y - j.jy, a = ux * ux + uy * uy, b = vx * vx + vy * vy; if (!(Math.abs(a - q.l1) < 0.05 * q.l1 && Math.abs(b - q.l2) < 0.05 * q.l2)) return null; const dx = j.x - j.sx, dy = j.y - j.sy; if ((ux * dy - uy * dx) * q.way < 0) return null;
    const i = Math.round((Math.acos(clamp((dx * dx + dy * dy - q.sum) / q.two, -1, 1)) - FIRST) / STEP); return i >= 0 && i < BENDS ? q.list[i] : null;
  }
  laid(q, j) {
    const B = this.R.limbs, v = this.R.off, z = v.s, Fx = this.F * this.s.kx * z, Fy = this.s.ky * z, dx = j.x - j.sx, dy = j.y - j.sy, D = Math.sqrt(dx * dx + dy * dy) || 1, k = 1 / B.leg_n.d, l = D / q.D * k, cx = dy / D * k, cy = -dx / D * k, sx = dx / D * l, sy = dy / D * l, g = this.R.c;
    g.setTransform(cx * Fx, cy * Fy, sx * Fx, sy * Fy, v.x + this.X * z + (j.sx - q.ox * cx - q.oy * sx) * Fx, v.y + this.Y * z + (j.sy - q.ox * cy - q.oy * sy) * Fy); g.drawImage(B.im, q.x, q.y, q.w, q.h, 0, 0, q.w, q.h);
  }
  limb(name, j, t) { if (!this.R.lithe) return super.limb(name, j, t); if (t) { const q = this.bent(name, j); if (q) { if (name[0] === 'l') { this.legOf = j; this.legBent = q; } else if (name === 'arm_n') { this.armOf = j; this.armBent = q; } else this.laid(q, j); return; } } const p = this.M.parts[name], S = this.S, l = 1 / (p.a1 - p.a0); PA.limb(j.sx, j.sy, j.jx, j.jy, j.x, j.y); this.along(p, this.paper(t && t.tint), 6, -(p.a0 + p.oy) * l, l, -(p.ax + p.ox) / S, (p.W - p.ax - p.ox) / S); }
  torso(s) { if (!this.R.lithe) return super.torso(s); const p = this.M.parts.torso, b = TORSO, S = this.S; b[0] = s.nx; b[1] = s.ny; b[2] = s.cx; b[3] = s.cy; b[4] = s.wx; b[5] = s.wy; b[6] = s.px; b[7] = s.py; PA.pts(b, 4); this.along(p, this.paper(), o.torso, (60.4 - p.oy / S) / 22.4, 1 / S / 22.4, -p.ox / S, (p.W - p.ox) / S); }
  // the same along a chain, in world units
  trailing(p, m, t0, t1, e0, e1, up) {
    const im = this.paper(), v = this.R.off, z = v.s, g = im.width / this.M.A, H = p.H; for (let j = 0; j <= m; j++) { const ty = j / m * H; PA.at(t0 + t1 * ty, PT); const x = v.x + PT.x * z, y = v.y + PT.y * z, nx = PT.ty * z * up, ny = -PT.tx * z * up; LX[j] = x + nx * e0; LY[j] = y + ny * e0; RX[j] = x + nx * e1; RY[j] = y + ny * e1; TV[j] = (p.y + (ty < 0.5 ? 0.5 : ty > H - 0.5 ? H - 0.5 : ty)) * g; } bands(this.R, im, m, (p.x + 0.5) * g, (p.x + p.W - 0.5) * g);
  }
  strip(name, D, n, y0, y1, r, t) { if (!this.R.lithe) return super.strip(name, D, n, y0, y1, r, t); const p = this.M.parts[name], S = this.S, k = (this.F < 0 ? -K : K) / S, l = 1 / (y1 - y0); PA.pts(D, n); this.trailing(p, rows(r), (-p.oy / S - y0) * l, l / S, -p.ox * k, (p.W - p.ox) * k, 1); }
  // You: the tied tuft, a strip that stands up
  tuft(D) { if (!this.R.lithe) return super.tuft(D); const p = this.M.parts.sprout, S = this.S, k = this.s.kx * this.hv.g * this.HF / S; PA.pts(D, 4); this.trailing(p, 3, p.oy / S / 19.5, -1 / S / 19.5, -p.ox * k, (p.W - p.ox) * k, -1); }
  // a painting that keeps its own shape and is only pushed by how far its chain is from rest: Zahra's tail, flap and lock, Kessa's, Odo's skirt, You's poncho
  swung(name, D, c, ox, oy, x0, y0, ang, m, top, give, knee) {
    const p = this.M.parts[name], n = c.n, S = this.S, im = this.paper(), co = Math.cos(ang), si = Math.sin(ang), d = this.F < 0 ? -1 : 1, v = this.R.off, z = v.s, Fx = this.F * this.s.kx, Fy = this.s.ky, g = im.width / this.M.A, H = p.H, r = REST, push = knee > 0 ? clamp((knee - 5) / 9) : 0, a0 = -p.ox / S - x0, a1 = (p.W - p.ox) / S - x0, soft = o.mop; let rx = r[0] = D[0], ry = r[1] = D[1], full = 0;
    for (let i = 0; i < n; i++) { const L = c.L[i], a = c.rest[i] * d, e = Math.atan2(D[i * 2 + 2] - D[i * 2], D[i * 2 + 3] - D[i * 2 + 1]) - a; rx += Math.sin(a) * L; ry += Math.cos(a) * L; r[i * 2 + 2] = rx; r[i * 2 + 3] = ry; full += L; SEG[i] = e > Math.PI ? e - TAU : e < -Math.PI ? e + TAU : e; } full /= K;
    for (let j = 0; j <= m; j++) {
      const ty = j / m * H, Y = (ty - p.oy) / S, b = Y - y0, t = clamp((Y - top) / full) * n, i = Math.min(n - 1, t | 0), q = t - i, i2 = i * 2, px = mix(r[i2], r[i2 + 2], q), py = mix(r[i2 + 1], r[i2 + 3], q), f = -(q < 0.5 ? mix(SEG[Math.max(0, i - 1)], SEG[i], q + 0.5) : mix(SEG[i], SEG[Math.min(n - 1, i + 1)], q - 0.5)) * sst(0, 0.8, t) * give, cg = Math.cos(f), sg = Math.sin(f), qx = mix(D[i2], D[i2 + 2], q), qy = mix(D[i2 + 1], D[i2 + 3], q), e = push ? push * clamp(b / 22) * clamp(b / 22) : 0;
      for (let u = 0; u < 2; u++) { const a = u ? a1 : a0, ex = this.X + (ox + a * co - b * si) * Fx - px, ey = this.Y + (oy + a * si + b * co) * Fy - py; let x = qx + ex * cg - ey * sg, y = qy + ex * sg + ey * cg; if (e) { x += e * 7 * d * K * (0.4 + 0.6 * u); y -= e * 6 * K * (soft ? 0.35 + 0.65 * u : 1); } if (soft && !this.floor && y > this.Y - 6 * K) y = this.Y - 6 * K + (y - this.Y + 6 * K) * 0.3; if (u) { RX[j] = v.x + x * z; RY[j] = v.y + y * z; } else { LX[j] = v.x + x * z; LY[j] = v.y + y * z; } }
      TV[j] = (p.y + (ty < 0.5 ? 0.5 : ty > H - 0.5 ? H - 0.5 : ty)) * g;
    }
    bands(this.R, im, m, (p.x + 0.5) * g, (p.x + p.W - 0.5) * g);
  }
  sway(name, D, c, ox, oy, x0, y0, ang, nx, ny, knee) { if (!this.R.lithe) return super.sway(name, D, c, ox, oy, x0, y0, ang, nx, ny, knee); this.swung(name, D, c, ox, oy, x0, y0, ang, rows(ny), name === 'lock' ? -86 : y0, o.stiff, knee); }
  hang(name, D, c, ox, oy, x0, y0, ang, nx, ny, top) {
    if (!this.R.lithe) return super.hang(name, D, c, ox, oy, x0, y0, ang, nx, ny, top); if (c) { this.swung(name, D, c, ox, oy, x0, y0, ang, rows(ny), top, 0.6, 0); return; }
    const p = this.M.parts[name], im = this.paper(), q = this.whole(p, im), n = D.length - 2, a = Math.atan2(D[n] - D[0], D[n + 1] - D[1]), v = this.R.off, z = v.s, k = K / this.S, m = this.F < 0 ? -1 : 1, cs = Math.cos(a) * z, sn = Math.sin(a) * z, dx = (q.tx - p.ox) * k * m, dy = (q.ty - p.oy) * k, kx = q.kx * k * m, ky = q.ky * k, g = this.R.c; g.setTransform(cs * kx, -sn * kx, sn * ky, cs * ky, v.x + D[0] * z + dx * cs + dy * sn, v.y + D[1] * z - dx * sn + dy * cs); g.drawImage(im, q.X, q.Y, q.W, q.H, 0, 0, q.W, q.H);      // Odo's bell
  }
  // a sheet hung from the shoulders between two chains
  cloth(name, B, F, len = 47, w0 = 10.5, w1 = 18, lo = 4.5, hi = 7) {
    if (!this.R.lithe) return super.cloth(name, B, F, len, w0, w1, lo, hi); const p = this.M.parts[name], S = this.S, im = this.paper(), d = this.F < 0 ? -1 : 1, v = this.R.off, z = v.s, g = im.width / this.M.A, H = p.H;
    for (let i = 0; i < 7; i++) { const a = i * 2, x = F[a] - B[a], y = F[a + 1] - B[a + 1]; MID[a] = B[a] + x / 2; MID[a + 1] = B[a + 1] + y / 2; WD[i] = clamp(Math.sqrt(x * x + y * y) / 2, (lo + i * 0.75) * K, (hi + i * 1.7) * K); } PA.pts(MID, 7); let tx0 = F[0] - B[0], ty0 = F[1] - B[1]; const l0 = Math.sqrt(tx0 * tx0 + ty0 * ty0) || 1; tx0 /= l0; ty0 /= l0;
    for (let j = 0; j <= 5; j++) { const ty = j / 5 * H, t = (ty - p.oy) / S / len; PA.at(t, PT); const q = clamp(t), f = q * 6, i = Math.min(5, f | 0), h = sst(0, 0.3, t); let nx = mix(tx0, PT.ty * d, h), ny = mix(ty0, -PT.tx * d, h); const w = mix(WD[i], WD[i + 1], f - i) / S / mix(w0, w1, q) / (Math.sqrt(nx * nx + ny * ny) || 1) * z; nx *= w; ny *= w; const x = v.x + PT.x * z, y = v.y + PT.y * z; LX[j] = x - nx * p.ox; LY[j] = y - ny * p.ox; RX[j] = x + nx * (p.W - p.ox); RY[j] = y + ny * (p.W - p.ox); TV[j] = (p.y + (ty < 0.5 ? 0.5 : ty > H - 0.5 ? H - 0.5 : ty)) * g; }
    bands(this.R, im, 5, (p.x + 0.5) * g, (p.x + p.W - 0.5) * g);
  }
  headAt(P, s, h, alpha, lift, alV = 1) {
    if (!this.R.lithe || this.R.view.s * K < 0.9 && this.M.parts['s_' + h.n]) return super.headAt(P, s, h, alpha, lift, alV);
    const p = this.M.parts[h.n], S = this.S, g = p.grid, im = this.paper(), dp = clamp(P[7] - PITCH[h.v], -0.2, 0.2), dy = P[20] * 0.35 + clamp(this.HY - (YAW[h.v] || 0), -0.2, 0.2), c = Math.cos(s.ha), q = Math.sin(s.ha), sy = Math.sin(dy), sp = Math.sin(dp), HF = this.HF * h.g, v = this.R.off, z = v.s, G = im.width / this.M.A, m = rows(g.ny - 1), mop = o.mop, H = p.H, back = h.v === 'back', M = this.mop, bx = mop ? mix(M.px, M.x, alV) * 0.55 : 0, by = mop ? mix(M.py, M.y, alV) * 0.55 : 0, cx = back ? 0 : h.v === 'front' ? 1 : 5.5;
    for (let j = 0; j <= m; j++) {
      const w = j / m, ty = w * H, Z = Math.round(w * (g.ny - 1)) * g.nx, Yy = (ty - p.oy) / S + 60;
      for (let u = 0; u < 2; u++) { const zz = g.z[u ? Z + g.nx - 1 : Z], X = ((u ? p.W : 0) - p.ox) / S, a = X + zz * sy, b = Yy - zz * sp; let x = this.X + (s.hx * this.F + (a * c - b * q) * HF) * s.kx, y = this.Y + (s.hy + a * q + b * c) * s.ky; if (mop) { const e = back ? sst(-4, -34, Yy) : sst(10.5, 27, Math.hypot(X - cx, (Yy + 13) * 1.02)); x += bx * e; y += by * e * (1 + 0.25 * sst(0, -34, Yy)); } if (u) { RX[j] = v.x + x * z; RY[j] = v.y + y * z; } else { LX[j] = v.x + x * z; LY[j] = v.y + y * z; } }
      TV[j] = (p.y + (ty < 0.5 ? 0.5 : ty > H - 0.5 ? H - 0.5 : ty)) * G;
    }
    if (alpha < 1) this.R.c.globalAlpha = alpha; bands(this.R, im, m, (p.x + 0.5) * G, (p.x + p.W - 0.5) * G); if (alpha < 1) this.R.c.globalAlpha = 1;
  }
  /* what they carry of their own */
  long(p, gx, gy, a, sc, dy, wide, tint) {      // grip at (gx, gy), turned by a, sc its size, wide: how much of its width a turn leaves
    const im = this.paper(tint), q = this.whole(p, im), v = this.R.off, z = v.s, S = this.S, Fx = this.F * this.s.kx * z, Fy = this.s.ky * z, c = Math.cos(a), s = Math.sin(a), x = (q.tx - p.ox) / S * sc, y = ((q.ty - p.oy) / S) * sc + dy, kx = q.kx / S * sc, ky = q.ky / S * sc, g = this.R.c;
    g.setTransform(c * kx * Fx * wide[0], s * kx * Fy, -s * ky * Fx * wide[1], c * ky * Fy, v.x + this.X * z + (gx + x * c * wide[0] - y * s * wide[1]) * Fx, v.y + this.Y * z + (gy + x * s + y * c) * Fy); g.drawImage(im, q.X, q.Y, q.W, q.H, 0, 0, q.W, q.H);
  }
  staff(gx, gy, a, w, slide = 0, FA = this.FA) { if (!this.R.lithe || Math.abs(w) > 1e-6) return super.staff(gx, gy, a, w, slide, FA); WIDE[0] = 1; WIDE[1] = FA; this.long(this.M.parts.staff, gx, gy, a, 0.96, slide - 6 * 0.96, WIDE); }      // while it swings it bends: the lab's own way
  knife(gx, gy, a, t, sc = 1) { if (!this.R.lithe) return super.knife(gx, gy, a, t, sc); WIDE[0] = WIDE[1] = mix(1, this.FA, Math.abs(Math.sin(a))); this.long(this.M.parts.knife, gx, gy, a, sc, 0, WIDE, t && t.tint); }
  mallet(gx, gy, a, slide = 0, FA = this.FA) { if (!this.R.lithe) return super.mallet(gx, gy, a, slide, FA); gy -= Math.max(0, this.under(gy, a, slide) - this.floor); WIDE[0] = WIDE[1] = FA; this.long(this.M.parts.hammer, gx, gy, a, 1, slide - 2, WIDE); }
};
const WIDE = [1, 1], SHOE = { X: 0, Y: 0, W: 0, H: 0, kx: 0, ky: 0, tx: 0, ty: 0 };
