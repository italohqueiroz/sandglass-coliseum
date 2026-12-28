// The Noonday Fox for the arena: the lab's figure (fox.js, the lab's but for its last line), with a pen of its own in place of the lab's renderer. Pose, faces, springs, tail and timing are untouched; only how a piece reaches the canvas differs:
//   - Straight into the cell of light.js, without a layer of its own. A blow lays a white copy over each piece, frost takes the piece from an icy copy: WebKit pays dearly for the layer the lab washes white (a struck fox: 900 us a painting against 100)
//   - A bent piece is worked out row by row along its middle, not corner by corner, and cut into as few straight bands as the eye can tell apart at this size
//   - Whole texels only, out of bitmaps: see "The pen" in lab/integrate/BEAST-HOOKS.md
//   - Loose sand, dust, the splash it is born in and the snap of its teeth are painted apart, by air(): they leave the cell
import { Fox, K, PA, PT, ENDS, clamp, mix, sst } from './fox.js'; import { blow } from './snare.js';
const PLAIN = 0, SHADE = 1, ICE = 2, WHITE = 3, DARK = 4, TOL = 1.37, SKEW = 4.8;      // TOL, SKEW: pixels a band may stray from the true bend, and may fan out
const cut = (s, k) => { const c = document.createElement('canvas'); c.width = Math.max(1, s.width * k | 0); c.height = Math.max(1, s.height * k | 0); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, c.width, c.height); return c; };
const DYES = [null, [['multiply', 'rgb(189,186,224)']], [['color', 'rgba(96,160,240,.82)'], ['source-over', 'rgba(206,236,255,.26)']]];      // in shade, icy
const INK = 'rgb(24,12,34)', dye = (s, ...how) => { const c = cut(s, 1), g = c.getContext('2d'); for (const [mode, col] of [['destination-over', INK], ...how]) { g.globalCompositeOperation = mode; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height); } g.globalCompositeOperation = 'destination-in'; g.drawImage(s, 0, 0); return c; };      // ink under the soft edge, the dyes over all of it, then its own outline again: 'multiply' on an empty canvas would leave a pale rim
// the hairline the lab draws round the finished figure needs a layer; here it is in the painting already, a dark edge round every part of the body. LINE: its width in the lab's units, for a part has eight empty texels around it and no more
const LINE = 0.24, BODY = /^(ear|head|torso|fore|shank|thigh|paw|tailroot|ring|collar|ruff|frost)/;
function line(M, s) {
  const c = cut(s, 1), g = c.getContext('2d'), d = dye(s, ['source-over', INK]), w = LINE * M.S * 0.5; g.clearRect(0, 0, c.width, c.height);
  for (const n in M.parts) { const p = M.parts[n]; if (!BODY.test(n)) continue; p.edge = 1.6; const x = p.x / 2, y = p.y / 2, a = p.W / 2, b = p.H / 2; for (const [i, j] of [[-w, -w], [w, -w], [-w, w], [w, w]]) g.drawImage(d, x, y, a, b, x + i, y + j, a, b); } g.drawImage(s, 0, 0); return c;
}
const freeze = c => typeof createImageBitmap === 'function' ? createImageBitmap(c).catch(() => c) : c;

/* ---------- the pen ---------- */
export class Pen {
  // the painting at half and at a quarter of its size, each as it is, in shade and icy; white and dark only small, nobody looks at those closely. The full one is never needed: even a computer shows the fox at under four pixels to a world unit, and half the atlas has five. 6 MB in all
  async ink(M, img) {
    this.calls = 0; const bare = cut(img, 0.5), half = line(M, bare), small = cut(bare, 0.5), looks = s => [s, dye(s, ...DYES[1]), dye(s, ...DYES[2])];
    this.im = await Promise.all([[half], [...looks(cut(half, 0.5)), dye(small, ['source-over', '#fff']), dye(small, ['source-over', INK])]].map(l => Promise.all(l.map(freeze)))); return this;
  }
  // the half-size copies in shade and icy: 3 MB no phone ever opens, so they are made when somebody first asks
  late(look) { const c = this.im[0][look] = dye(this.im[0][0], ...DYES[look]); freeze(c).then(b => { this.im[0][look] = b; }); return c; }
  use(c) { const m = c.getTransform(); this.c = c; this.a = m.a; this.b = m.b; this.f = m.c; this.d = m.d; this.x = m.e; this.y = m.f; this.s = Math.sqrt(m.a * m.a + m.b * m.b); this.al = -1; this.white = 0; c.save(); }
  done() { this.c.restore(); this.c = null; }
  // the rectangle (u0, v0)-(u1, v1) of a part, in its own full-size texels, laid by the affine a b c d e f (texels to world units). dense: texels to a world unit, which says what size of the painting will do
  lay(p, a, b, c, d, e, f, u0, v0, u1, v1, alpha, look, dense) {
    if (alpha < 0.004) return; const o = p.edge || 0; if (o) { if (u0 <= 0) u0 -= o; if (v0 <= 0) v0 -= o; if (u1 >= p.W) u1 += o; if (v1 >= p.H) v1 += o; } const l = look >= WHITE || dense >= 3.8 * this.s ? 1 : 0; this.blit(this.im[l][look] || this.late(look), 2 << l, p, a, b, c, d, e, f, u0, v0, u1, v1, alpha); if (this.white > 0.02 && look < WHITE) this.blit(this.im[1][WHITE], 4, p, a, b, c, d, e, f, u0, v0, u1, v1, alpha * this.white);
  }
  blit(im, g, p, a, b, c, d, e, f, u0, v0, u1, v1, alpha) {
    const u = Math.max(0, Math.floor((p.x + u0) / g + 0.01)), v = Math.max(0, Math.floor((p.y + v0) / g + 0.01)), w = Math.min(im.width, Math.ceil((p.x + u1) / g - 0.01)) - u, h = Math.min(im.height, Math.ceil((p.y + v1) / g - 0.01)) - v; if (w < 1 || h < 1) return;
    const x = this.c; e -= a * p.x + c * p.y; f -= b * p.x + d * p.y; if (alpha !== this.al) x.globalAlpha = this.al = alpha;
    if (this.b || this.f) x.setTransform((this.a * a + this.f * b) * g, (this.b * a + this.d * b) * g, (this.a * c + this.f * d) * g, (this.b * c + this.d * d) * g, this.a * e + this.f * f + this.x, this.b * e + this.d * f + this.y); else x.setTransform(this.a * a * g, this.d * b * g, this.a * c * g, this.d * d * g, this.a * e + this.x, this.d * f + this.y);
    x.drawImage(im, u, v, w, h, u, v, w, h); this.calls++;
  }
}

/* ---------- a bent piece ---------- */
const SX = new Float64Array(24), SY = new Float64Array(24), NX = new Float64Array(24), NY = new Float64Array(24), T = new Float64Array(24);      // row by row: a point of its middle line in the world, how one texel of its width lies there, and which texel of its length that row is
const row = (i, x, y, nx, ny, t) => { SX[i] = x; SY[i] = y; NX[i] = nx; NY[i] = ny; T[i] = t; };
const cr = (a, b, c, d, q) => 0.5 * (2 * b + (c - a) * q + (2 * a - 5 * b + 4 * c - d) * q * q + (3 * b - a - 3 * c + d) * q * q * q);

const NONE = { kind: 'Canvas 2D', beginFigure() {}, endFigure() {}, mesh() {}, quad() {} };      // what fox.js takes for a renderer
export class QuickFox extends Fox {
  constructor(M, pen) { super(M, null); this.pen = pen; this.few = false; this.deep = false; }      // few: a phone, every other row and grain. deep: the shadows that fall from one part on the next
  step(S) { if (S.calm) { this.blink = 1; this.nextFlick = 1; } super.step(S); }      // reduced motion: nothing winks or twitches
  // the body with its feet at (x, y); al: how far between the last two steps
  paint(c, S, x, y, al) { const pen = this.pen; pen.use(c); pen.white = this.end ? 0 : blow(this.flash) * (this.calm ? 0.35 : 1); this.look = this.cold > 0.35 ? ICE : -1; this.dim = this.dry > 0.4; try { this.draw(NONE, S, x, y, al, al); } finally { pen.done(); } }
  how(o) { return this.look === ICE ? ICE : this.dim || o && o.tint ? SHADE : PLAIN; }
  piece(p, a, b, c, d, e, f, u0, v0, u1, v1, o, dense = 10) {
    if (o && o.drop && this.deep) { const x = this.pen.c, w = this.pen.white; this.pen.white = 0; x.globalCompositeOperation = 'source-atop'; this.pen.lay(p, a, b, c, d, e + o.drop[0], f + o.drop[1], u0, v0, u1, v1, 0.32, DARK, dense); x.globalCompositeOperation = 'source-over'; this.pen.white = w; }
    this.pen.lay(p, a, b, c, d, e, f, u0, v0, u1, v1, o && o.alpha !== undefined ? o.alpha : 1, this.how(o), dense);
  }
  // m rows make a ribbon. across: the texel of its width that lies on the middle line. flat: its length runs along the picture's x, not down it
  ribbon(p, m, across, flat, o, dense) {
    const s = this.pen.s, wide = flat ? p.H : p.W, tol = TOL / s, skew = SKEW / s; let j = 0;
    while (j < m) {
      let k = j + 1; for (let t = j + 2; t <= m; t++) {
        if ((Math.abs(NX[t] - NX[j]) + Math.abs(NY[t] - NY[j])) * wide > skew) break; let ok = true;
        for (let i = j + 1; i < t; i++) { const q = (T[i] - T[j]) / (T[t] - T[j]), dx = SX[j] + (SX[t] - SX[j]) * q - SX[i], dy = SY[j] + (SY[t] - SY[j]) * q - SY[i], nx = NX[j] + (NX[t] - NX[j]) * q - NX[i], ny = NY[j] + (NY[t] - NY[j]) * q - NY[i], r = wide - across; if (Math.abs(dx - nx * across) + Math.abs(dy - ny * across) > tol || Math.abs(dx + nx * r) + Math.abs(dy + ny * r) > tol) { ok = false; break; } }
        if (!ok) break; k = t; }
      const dt = T[k] - T[j], vx = (SX[k] - SX[j]) / dt, vy = (SY[k] - SY[j]) / dt, ux = (NX[j] + NX[k]) / 2, uy = (NY[j] + NY[k]) / 2, mt = (T[j] + T[k]) / 2, mx = (SX[j] + SX[k]) / 2, my = (SY[j] + SY[k]) / 2;
      const open = m > 1 ? Math.min(4, 0.7 + (Math.abs(NX[k] - NX[j]) + Math.abs(NY[k] - NY[j])) * wide * s * 0.3) / (Math.sqrt(vx * vx + vy * vy) * s || 1) * (dt < 0 ? -1 : 1) : 0, t0 = T[j] - (j ? open : 0), t1 = T[k] + (k < m ? open : 0), a0 = Math.min(t0, t1), a1 = Math.max(t0, t1);      // the bands overlap a little, so no gap opens on the outside of a bend
      if (flat) this.piece(p, vx, vy, ux, uy, mx - vx * mt - ux * across, my - vy * mt - uy * across, a0, 0, a1, p.H, o, dense); else this.piece(p, ux, uy, vx, vy, mx - ux * across - vx * mt, my - uy * across - vy * mt, 0, a0, p.W, a1, o, dense); j = k;
    }
  }
  /* ---------- the pieces, as fox.js asks for them ---------- */
  rigid(name, x, y, a, sx = 1, sy = 1, o) {
    const p = this.M.parts[name], c = Math.cos(a) / this.S, q = Math.sin(a) / this.S, fx = this.F * this.kx, ky = this.ky, was = this.look; if (name === 'frost') this.look = -1;
    const A = c * sx * fx, B = q * sx * ky, G = -q * sy * fx, D = c * sy * ky; this.piece(p, A, B, G, D, this.X + x * fx - p.ox * A - p.oy * G, this.Y + y * ky - p.ox * B - p.oy * D, 0, 0, p.W, p.H, o); this.look = was;
  }
  along(name, y0, y1, nx, ny, wide, o, world) {
    const p = this.M.parts[name], S = this.S, m = Math.ceil(ny * (this.few ? 0.3 : 0.55)), k = world ? (this.F < 0 ? -K : K) * this.zm : 1, fx = world ? 1 : this.F * this.kx, fy = world ? 1 : this.ky, ox = world ? 0 : this.X, oy = world ? 0 : this.Y;
    for (let i = 0; i <= m; i++) { const ty = i / m * p.H, t = ((ty - p.oy) / S - y0) / (y1 - y0); PA.at(t, PT); const w = (typeof wide === 'function' ? wide(t) : wide) * k / S; row(i, ox + PT.x * fx, oy + PT.y * fy, PT.ty * w * fx, -PT.tx * w * fy, ty); } this.ribbon(p, m, p.ox, false, o);
  }
  torso(s) {
    const p = this.M.parts.torso, S = this.S, b = this.sp || (this.sp = new Float64Array(10)), m = this.few ? 5 : 8, fx = this.F * this.kx, ky = this.ky; b[0] = s.rx; b[1] = s.ry; b[2] = s.px; b[3] = s.py; b[4] = s.mx; b[5] = s.my; b[6] = s.cx; b[7] = s.cy; b[8] = s.nx; b[9] = s.ny; PA.pts(b, 5);
    for (let i = 0; i <= m; i++) { const tx = i / m * p.W; PA.at(((tx - p.ox) / S + 15.4) / 29, PT); row(i, this.X + PT.x * fx, this.Y + PT.y * ky, -PT.ty / S * fx, PT.tx / S * ky, tx); } this.ribbon(p, m, p.oy - 21 * S, true);
  }
  ear(i, s) {                                                 // the same bend as in fox.js, a point at a time
    const e = this.ears[i], al = this.alV, a = mix(e.pa, e.a, al), b = mix(e.pb, e.b, al), front = this.front, p = this.M.parts[front || !i ? 'ear_n' : 'ear_f'], bx = front ? (i ? 6 : -6) : i ? 5 : -4.6, by = front ? -6.4 : i ? -6.6 : -6, a0 = (front ? (i ? 0.42 : -0.42) + a * (i ? -0.78 : 0.78) : (i ? 0.26 : -0.26) + a) + this.es * (i ? 0.5 : -0.5) + s.ha, c = Math.cos(s.ha), q = Math.sin(s.ha), D = this.eb || (this.eb = new Float64Array(8));
    let px = D[0] = bx * c - by * q, py = D[1] = bx * q + by * c; for (let j = 0; j < 3; j++) { const t = a0 + b * (j * 0.55) - (front ? 0 : 0.05 * j); px += Math.sin(t) * 25 / 3; py -= Math.cos(t) * 25 / 3; D[j * 2 + 2] = px; D[j * 2 + 3] = py; } PA.pts(D, 4);
    const w = mix(1, 0.74, clamp(Math.abs(a) - 0.3)) * (front && i ? -1 : 1) / this.S, m = this.few ? 3 : 4, hx = this.HF * this.kx, ky = this.ky, X = this.X + s.hx * this.F * this.kx, Y = this.Y + s.hy * ky;
    for (let j = 0; j <= m; j++) { const ty = j / m * p.H; PA.at((p.oy - ty) / this.S / 26, PT); row(j, X + PT.x * hx, Y + PT.y * ky, -PT.ty * w * hx, PT.tx * w * ky, ty); } this.ribbon(p, m, p.ox, false, i && !front ? FAREAR : undefined);
  }
  headAt(name, s, o) { const p = this.M.parts[name], c = Math.cos(s.ha) / this.S, q = Math.sin(s.ha) / this.S, hx = this.HF * this.kx, ky = this.ky, A = c * hx, B = q * ky, G = -q * hx, D = c * ky; this.piece(p, A, B, G, D, this.X + s.hx * this.F * this.kx - p.ox * A - p.oy * G, this.Y + s.hy * ky - p.ox * B - p.oy * D, 0, 0, p.W, p.H, o); }
  drawTail(D) {
    const B = this.tb; for (let i = 0; i < 8; i++) B[i] = D[i]; PA.pts(B, 4); this.along('tailroot', 0, 15, 2, 7, 1, undefined, true); PA.at(1, PT); const p = this.M.parts.ring, m = (this.F < 0 ? -K : K) * this.zm / this.S, k = K * this.zm / this.S, a = PT.ty * m, b = -PT.tx * m, c = PT.tx * k, d = PT.ty * k; this.piece(p, a, b, c, d, PT.x - p.ox * a - p.oy * c, PT.y - p.ox * b - p.oy * d, 0, 0, p.W, p.H);
  }
  // the falling sand: each strand is where the tail was, let go
  streams(R, alV, dry) {
    const dim = this.dim, white = this.pen.white; this.dim = false; this.pen.white = 0;
    const p = this.M.parts.stream, full = 1 - dry, roll = ((this.t + (alV - 1) / 60) * 0.9) % 0.5; if (full >= 0.04) for (let n = this.thin ? 2 : 1; n < 3; n++) {
      const h = this.hist[n]; if (!h) continue; const m = Math.min(h.length >> 1, n === 2 ? 11 : 10); if (m < 4) continue; const g = this.Y - 0.5; let e = 1; while (e < m - 1 && h[e * 2 + 1] < g - 0.4 && Math.abs(h[e * 2] - this.X) < REACH - 8) e++; if (e < 2) continue; const w0 = (n === 2 ? 2.1 : 1.5) * full, loose = h[e * 2 + 1] < g - 2, rows = Math.min(e, this.few ? 4 : 6);
      const at = j => { const f = Math.min(m - 1.001, j), i = f | 0, q = f - i, a = Math.max(0, i - 1) * 2, b = i * 2, c = b + 2, d = Math.min(m - 1, i + 2) * 2; PT.x = cr(h[a], h[b], h[c], h[d], q); PT.y = Math.min(g, cr(h[a + 1], h[b + 1], h[c + 1], h[d + 1], q)); };
      for (let i = 0; i <= rows; i++) { const v = i / rows, j = v * e + (v < 1 ? (1 - alV) * 0.9 : 0); at(Math.max(0, j - 0.6)); const ax = PT.x, ay = PT.y; at(j + 0.6); let tx = PT.x - ax, ty = PT.y - ay; const l = Math.sqrt(tx * tx + ty * ty) || 1; tx /= l; ty /= l; at(j); const sway = Math.sin(j * 0.55 - this.t * 13 + n * 2.1) * 1.3 * v * (1 - 0.4 * v), w = 2 / p.W * w0 * clamp(9 / l, 0.35, 1) * sst(-0.02, 0.26, v) * (n === 2 ? (1 - 0.55 * v) * (loose ? 1 - 0.5 * v * v : 1) : Math.pow(1 - v, 0.75)); row(i, PT.x + ty * sway, Math.min(g, PT.y - tx * sway), ty * w, -tx * w, 1 + (roll + 0.49 * (1 - v * e / 17)) * (p.H - 2)); }
      this.ribbon(p, rows, p.W / 2, false, { alpha: clamp(full * 1.5) }, 7); } this.dim = dim; this.pen.white = white;
  }
  // running down into a heap: the three dusts of the lab, cut into columns that each sink in their own time
  crumble(R, S, x, y, t, P, lean, face) {
    const M = this.M.parts, g = Math.sign(face) || 1, up = sst(0.16, 0.5, t) * (1 - sst(0.7, ENDS.crumbled, t) * 0.75), al = 1 - sst(0.74, ENDS.crumbled, t), heap = M.mound, pen = this.pen; this.dim = false; this.look = -1;
    const lay = (n, alpha) => { if (alpha <= 0.01) return; const p = M[n], N = this.few ? 9 : 14, at = i => { const a = (i / N * p.W - p.ox) / p.s, c = Math.sin(a * 0.55 + 1) * 0.5 + Math.sin(a * 0.23) * 0.5; return [a, sst(0.2 + c * 0.07, 0.62 + c * 0.1, t)]; }; let q = at(0); for (let i = 0; i < N; i++) { const r = at(i + 1), u0 = i / N * p.W, u1 = (i + 1) / N * p.W, x0 = q[0] * (1 + q[1] * 0.16) * g, x1 = r[0] * (1 + r[1] * 0.16) * g, a = (x1 - x0) / (u1 - u0), d = (1 - (q[1] + r[1]) * 0.43) / p.s; this.piece(p, a, 0, 0, d, x + x0 - a * u0, y - p.oy * d, u0, 0, u1, p.H, { alpha }, p.s); q = r; } };
    if (up > 0.02) { const w = heap.W / this.S * K * mix(0.75, 1.12, up), h = heap.H / this.S * K * up; this.spr('mound', x, y + 1.6 - h * 0.5, w, h, { alpha: al }); }
    pen.white = Math.max(0, 1 - t / 0.1) * (this.calm ? 0.3 : 0.9); if (t < 0.4) lay('dust0', 1 - sst(0.26, 0.4, t)); pen.white = 0; if (t > 0.22) lay('dust1', sst(0.22, 0.32, t) * (1 - sst(0.42, 0.56, t))); if (t > 0.38) lay('dust2', sst(0.38, 0.5, t) * (1 - sst(0.54, 0.7, t)));
  }
  turned(name, x, y, w, a, o) { const p = this.M.parts[name], c = Math.cos(a) * w / p.W, s = Math.sin(a) * w / p.H, h = this.pen; this.look = -1; h.lay(p, c, s, -s, c, x - (c * p.W - s * p.H) / 2, y - (s * p.W + c * p.H) / 2, 0, 0, p.W, p.H, o.alpha, PLAIN, p.W / w); }
  spr(name, x, y, w, h, o) { const p = this.M.parts[name], c = this.pen.c, a = w / p.W, d = h / p.H; if (!(w > 0.05 && h > 0.05)) return; if (o && o.add) c.globalCompositeOperation = 'lighter'; this.pen.lay(p, a, 0, 0, d, x - w / 2, y - h / 2, 0, 0, p.W, p.H, o && o.alpha !== undefined ? o.alpha : 1, this.look === ICE ? ICE : PLAIN, p.W / w); if (o && o.add) c.globalCompositeOperation = 'source-over'; }
  loose() {}                                                // not here: air()
  /* ---------- what leaves the cell ---------- */
  // over 0: behind everybody, the dust it kicks up and the little heap its sand has made, which stays where it is when the fox runs. over 1: in front of them, grains, teeth, the sand it is born from. The lab's star of a blow is left out: the game has its own
  air(c, over, al) {
    const F = this.fx, G = this.grains, d = (al - 1) / 60, H = this.heap, heap = !over && !!H && H.s > 0.04; let any = heap; for (const e of F) if (e.t >= 0 && e.k !== 'glint' && (e.k !== 'puff') === !!over) { any = true; break; } if (!any && over) for (const g of G) if (g.t < g.d) { any = true; break; } if (!any) return;
    const pen = this.pen; pen.use(c); this.look = -1; try {
      if (over) for (let i = 0; i < G.length; i++) { const g = G[i]; if (g.t >= g.d || (this.few ? i % 3 : i & 1)) continue; const k = clamp((g.t + d) / g.d), w = (this.few ? 1.45 : 1.25) * g.s * (1 - k * k * 0.75); this.spr('grain', mix(g.px, g.x, al), mix(g.py, g.y, al), w, w); }
      if (heap) { const q = mix(H.ps, H.s, al); this.spr('mound', H.x, this.y + 0.6 - 2.1 * q, 6 + 11 * q, 5.4 * q, { alpha: clamp(q * 5) * (this.end ? clamp(1 - this.endT * 2) : 1) }); }
      for (const e of F) { if (e.t < 0 || e.k === 'glint' || (e.k !== 'puff') !== !!over) continue; const k = clamp((e.t + d) / e.d), o = 1 - Math.pow(1 - k, 2.6);
        if (e.k === 'puff') { const w = 24 * e.s * (0.5 + 0.7 * o), h = w * 0.58 * (1 - k * 0.35); this.spr('puff', e.x + (e.dir || 0) * 10 * o, e.y - h * 0.42, w, h, { alpha: (1 - k) * 0.85 }); }
        else if (e.k === 'snap') { const gap = 9 * (1 - sst(0, 0.42, k)) + 0.6, p = this.M.parts.fang; for (const s of [-1, 1]) pen.lay(p, e.dir * 20 / p.W, 0, 0, -s * 7 / p.H, e.x - e.dir * 10, e.y + s * (gap + 7), 0, 0, p.W, p.H, 1 - sst(0.45, 1, k), PLAIN, p.W / 20); }
        else if (e.k === 'burst') { const h = 30 * Math.sin(Math.PI * Math.pow(clamp(k * 0.94 + 0.06), 0.62)); for (const [w, q, a] of BURST) this.spr('splash', e.x, e.y + 1.5 - h * q * 0.5, w * (0.62 + 0.5 * o), h * q, { alpha: a * (1 - sst(0.6, 1, k)) }); for (const s of [-15, 16]) this.spr('puff', e.x + s * o, e.y - 4, 26 * o + 6, 13 * (1 - k * 0.4), { alpha: (1 - k) * 0.7 }); } }
    } finally { pen.done(); }
  }
}
export const REACH = 76;                                     // how far the sand trails: light.js cuts off whatever leaves the cell
const FAREAR = { tint: true }, BURST = [[50, 1, 0.75], [34, 0.8, 1]];
