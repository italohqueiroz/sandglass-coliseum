// The Glassback for the arena: the lab's figure (glassback.js, untouched), painted with about half the strokes. It is the most numerous beast of all, so what one of them costs decides the frame rate of a phone.
//   - The sand behind the glass is cut into eleven columns to lie level without a clip, and over them go its top, the cracks and the glass. All of that depends on three things only: how full, how tilted, how cracked. So each such picture is put together once and kept: one stroke instead of fourteen, shared by the whole herd (the same for the ball)
//   - One that walks or stands about with nothing on its mind, which is nearly always, is a film: the same figure is run once in that state, its pictures are kept, and each of the herd shows the picture its own legs or breath have come to. One stroke instead of twelve. Whatever happens to it (somebody close, a blow, a turn, a blink, frost, a crack), it is painted live from that moment on, and goes back to the film once every spring in it has come to rest
//   - Each piece is one setTransform and one drawImage of whole texels from a bitmap (a browser takes a fresh look at a canvas for every stroke copied from it, at a bitmap only once)
import { Glassback } from './glassback.js';
const TEX = 'glassback', WHITE = 'glassback.w', KEEP = 150, I = new Float64Array([1, 0, 0, 1, 0, 0]), half = (s, k) => { const c = document.createElement('canvas'); c.width = Math.max(1, s.width * k | 0); c.height = Math.max(1, s.height * k | 0); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, c.width, c.height); return c; };
const freeze = async c => typeof createImageBitmap === 'function' ? createImageBitmap(c).catch(() => c) : c;

/* ---------- the films ---------- */
const DT = 1 / 60, TAU = Math.PI * 2, WALK = 16, REST = 20, BREATH = 2.3 / (2 * TAU), PACE = 56 * 0.7, BOX = { x: 31, up: 33, down: 4 };      // BREATH: loops a second of the standing film, two breaths and three sways of the tail long. PACE: how fast a calm one walks. BOX: all it fills while calm, world units
const twitches = (t, s) => { const x = Math.sin(t * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x) > 0.93; }, frac = v => v - Math.floor(v);       // glassback.js: when an ear twitches. The films are taken while none does
const HP = [30, 23, 17], crackOf = hurt => hurt <= 0.01 ? 0 : hurt < 0.33 ? 1 : 2;                       // whole, a light blow, a heavy one: how much sand has gone shows in the level behind the glass, to within half a pixel
// kind: 'walk' or 'rest'. eye: 'calm', nobody near; 'wary', somebody behind it; 'look', somebody ahead: its head is up
function film(art, R, kind, eye, crack, scale) {
  const walk = kind === 'walk', n = walk ? WALK : REST, cols = 5, ox = Math.ceil(BOX.x * scale) + 1, oy = Math.ceil(BOX.up * scale) + 1, w = ox * 2, h = oy + Math.ceil(BOX.down * scale) + 1, c = document.createElement('canvas'); c.width = w * cols; c.height = h * Math.ceil(n / cols); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  let seed = 0, t0 = 4; const quiet = () => { for (let t = Math.floor((t0 - 1) * 3.1); t <= (t0 + 8) * 3.1; t++) if (twitches(t, seed + 12)) return false; return true; }; while (!quiet() && seed < 400) { seed++; }
  const foe = { x: 0, y: 0, hidden: false }, m = { x: 0, y: 0, r: 14, dir: 1, hp: HP[crack], maxHp: 30, kx: 0, idle: !walk, flash: 0, atkCd: 0, grow: 1, anim: 0, daze: 0, chill: 0 }, S = { m, foes: eye === 'calm' ? [] : [foe], calm: false }, b = new QuickGlass(art, { seed }), got = new Set(); b.live = false; b.model = true; b.reset(S); b.s.fill.set(0.72 - (1 - m.hp / 30) * 0.24); b.t = 0;
  for (let i = 0; i < 900 && got.size < n; i++) {
    if (walk) m.x += PACE * DT; foe.x = m.x + (eye === 'look' ? 120 : -120); b.blinkT = 9; b.step(S); b.sniff = 0; if (b.t < t0) continue; const at = (walk ? frac(b.phase) : frac(b.t * BREATH)) * n, k = Math.floor(at); if (got.has(k)) continue; got.add(k);
    R.at(g, scale, 0, 0, scale, (k % cols) * w + ox - m.x * scale, (k / cols | 0) * h + oy); b.draw(R, S, m.x, 0, 1, 1, { body: true, set: scale < 3.1 ? 'far' : 'near' });
  }
  const f = { im: c, w, h, ox, oy, cols, n, scale }; freeze(c).then(im => { f.im = im; }); return f;
}

export class Pen {
  constructor() { this.c = null; this.k = 1; this.al = -1; this.a = this.d = 1; this.b = this.f = this.x = this.y = 0; this.kept = new Map(); this.times = new Map(); this.films = new Map(); this.shown = 0; this.calls = 0; this.made = 0; this.icy = false; this.cold = null; }
  async ink(art) { this.art = art; const full = half(art.img, 1), a = half(art.img, 0.5); this.lv = await Promise.all([full, a, half(a, 0.5)].map(freeze)); { const c = half(a, 1), g = c.getContext('2d'); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(178,226,255,.55)'; g.fillRect(0, 0, c.width, c.height); this.cold = await freeze(c); } this.white = await freeze(art.white); this.zw = art.white.width / art.img.width; art.img = art.white = null; return this; }      // the shrunk copies stand in for mipmaps
  use(ctx) { const m = ctx.getTransform(); this.at(ctx, m.a, m.b, m.c, m.d, m.e, m.f); ctx.save(); return this; }
  at(ctx, a, b, f, d, x, y) { this.c = ctx; this.a = a; this.b = b; this.f = f; this.d = d; this.x = x; this.y = y; this.k = Math.sqrt(a * a + b * b); this.al = -1; }
  done() { this.c.restore(); }
  // w x h texels of a picture from (u, v), laid with their corner at (x0, y0) of the affine m, kx and ky units to a texel.
  // The rectangle is widened to whole texels and its corner moved to match, so nothing shifts: WebKit cuts a piece with a fraction in it out of the picture anew for every stroke. Measured in WebKit on a Mac: 725 us a painting with fractions, 35 without
  blit(im, m, x0, y0, kx, ky, u, v, w, h, alpha) {
    if (w < 0.1 || h < 0.1 || alpha < 0.004) return; { const a = Math.max(0, Math.floor(u + 0.01)), b = Math.max(0, Math.floor(v + 0.01)), e = Math.min(im.width, Math.ceil(u + w - 0.01)), f = Math.min(im.height, Math.ceil(v + h - 0.01)); x0 -= (u - a) * kx; y0 -= (v - b) * ky; u = a; v = b; w = e - a; h = f - b; if (w < 1 || h < 1) return; } const c = this.c, ux = m[0] * kx, uy = m[1] * kx, vx = m[2] * ky, vy = m[3] * ky, px = m[0] * x0 + m[2] * y0 + m[4], py = m[1] * x0 + m[3] * y0 + m[5]; if (alpha !== this.al) c.globalAlpha = this.al = alpha;
    if (this.b || this.f) c.setTransform(this.a * ux + this.f * uy, this.b * ux + this.d * uy, this.a * vx + this.f * vy, this.b * vx + this.d * vy, this.a * px + this.f * py + this.x, this.b * px + this.d * py + this.y); else c.setTransform(this.a * ux, this.d * uy, this.a * vx, this.d * vy, this.a * px + this.x, this.d * py + this.y);
    c.drawImage(im, u, v, w, h, 0, 0, w, h); this.calls++;
  }
  // the film of a calm one. fine: device pixels to a world unit in the cells of light.js. There the feet always lie on a whole pixel, and so does the origin of each picture: it is copied one to one, as sharp as if it were painted
  film(kind, eye, crack, fine) { const key = kind + eye + crack; let f = this.films.get(key); if (!f || Math.abs(f.scale / fine - 1) > 0.002) { const keep = [this.c, this.a, this.b, this.f, this.d, this.x, this.y]; f = film(this.art, this, kind, eye, crack, fine); this.at(...keep); this.films.set(key, f); } return f; }
  frame(f, i, x, y, dir) { const c = this.c, z = 1 / f.scale; if (this.al !== 1) c.globalAlpha = this.al = 1; const p = this.a * z, q = this.d * z; c.setTransform(p * dir, 0, 0, q, this.a * x + this.x - p * dir * f.ox, this.d * y + this.y - q * f.oy); c.drawImage(f.im, (i % f.cols) * f.w, (i / f.cols | 0) * f.h, f.w, f.h, 0, 0, f.w, f.h); this.calls++; this.shown++; }
  level(m, kx) { const s = Math.sqrt(m[0] * m[0] + m[1] * m[1]) * kx * this.k; return s >= 0.25 ? s >= 0.5 ? 0 : 1 : 2; }      // screen pixels to a texel: which copy
}

export class QuickGlass extends Glassback {
  nap = 0; stride = 0; was = 0; restT = 0; sinceTurn = 0; n = 0; white = 0; fade = 1; nfx = 0; few = undefined; model = undefined; calm = undefined; gait = undefined; leak = undefined; soft = undefined; cold = undefined; flash = undefined; hurt = undefined; kind = undefined; eye = undefined; R = undefined; far = undefined; whole = undefined; shown = undefined; back = undefined; peekT = undefined; drop = undefined; leakN = undefined;      // what is only known later, named here: all of a kind have the same fields in the same order (cast/chain.js)
  // One that is shown as a film, with nothing new about it, only walks on: its springs are all at rest, so three of four steps need no more than the share of its stride (a phone; the fourth looks round for somebody near)
  step(S) {
    const M0 = S.m; if (this.restT > 0.2 && this.few && !this.model && !this.fx.length && this.nap < 3 && M0.hp === this.hp && M0.dir === this.was && M0.flash <= 0 && M0.atkCd <= 0 && M0.daze <= 0 && M0.chill <= 0 && M0.grow >= 1 && Math.abs(M0.kx) < 1 && !S.soft && Math.abs(M0.x - this.x) < 3) {
      this.nap++; this.px = this.x; this.py = this.y; this.phase += (M0.x - this.x) * this.stride; this.x = M0.x; this.y = M0.y; this.t += DT; this.restT += DT; this.sinceTurn += DT; this.hurtT += DT; this.bumpT += DT; this.bornT += DT; this.weakT += DT; if (this.kind === 'rest') this.stayT += DT; return; }
    this.nap = 0; const x0 = this.x, p0 = this.phase; super.step(S); this.was = M0.dir; if (Math.abs(this.x - x0) > 0.2) this.stride = (this.phase - p0) / (this.x - x0); if (this.model) return; const s = this.s, m = S.m, d = s.out.x, look = d > 1.05, moving = this.gait > 0.985, still = this.gait < 0.015 && this.stayT > 0.3; this.sinceTurn = Math.abs(this.face) === 1 ? (this.sinceTurn || 0) + DT : 0;
    const rest = !this.end && !this.soft && !this.cold && m.daze <= 0 && this.flash < 0.01 && (moving || still) && Math.abs(d - (look ? 1.1 : 1)) < 0.014 && s.curl.x < 0.02 && s.wind.x < 0.02 && Math.abs(s.sand.x) < (this.restT > 0 ? 0.11 : 0.085) && this.sinceTurn > 0.45 && this.sniff <= 0 && this.bornT > 1.15 && this.hurtT > 0.9 && this.bumpT > 0.9 && (!moving || Math.abs(Math.abs(this.vx) - PACE) < 3) && (this.mood === 'wary' || this.mood === 'calm' && !look);
    this.kind = moving ? 'walk' : 'rest'; this.eye = look ? 'look' : this.mood; this.restT = rest ? (this.restT || 0) + DT : 0;
  }
  add(k, ...a) { if (k === 'grain' && this.few && (this.drop = !this.drop)) return null; if (k === 'grain' && this.few) a[5] *= 1.25; return super.add(k, ...a); }      // on a phone every second grain of sand, a little bigger
  draw(R, S, x, y, al, alV, UI) {
    if (this.restT > 0.08 && R.fine && !R.b && !R.f && !this.model && R.k <= R.fine * 1.01 && R.k > R.fine * 0.8) { const f = R.film(this.kind, this.eye, crackOf(this.hurt), R.fine), i = Math.floor((this.kind === 'walk' ? frac(this.phase) : frac(this.t * BREATH)) * f.n) % f.n; R.frame(f, i, x, y, this.face < 0 ? -1 : 1); return; }
    super.draw(R, S, x, y, al, alV, UI);
  }
  rect(m, x0, y0, x1, y1, u0, v0, u1, v1, alpha, tex) {
    const R = this.R, w = u1 - u0, h = v1 - v0, kx = (x1 - x0) / w, ky = (y1 - y0) / h, a = alpha * this.fade, l = R.icy ? 1 : R.level(m, kx), g = 1 << l; this.n++;
    if (l) R.blit(R.icy ? R.cold : R.lv[l], m, x0, y0, kx * g, ky * g, u0 / g, v0 / g, w / g, h / g, a); else R.blit(R.lv[0], m, x0, y0, kx, ky, u0, v0, w, h, a);
    if (this.white > 0.02) { const z = R.zw; R.blit(R.white, m, x0, y0, kx / z, ky / z, u0 * z, v0 * z, w * z, h * z, a * this.white); }
  }
  body(...a) { this.whole = true; try { super.body(...a); } finally { this.whole = false; } }
  put(name, m, alpha = 1, tex = TEX) {
    if (this.whole) { if (name === 'glass' || name === 'crack1' || name === 'crack2') { if (this.shown) return; } else if (name === 'ballBack') { this.back = m; return; } }
    super.put(name, m, alpha, tex);
  }
  sand(part, m, level, tilt, alpha) {
    if (!this.whole) { super.sand(part, m, level, tilt, alpha); return; }
    const ball = part === 'ballSand', crack = ball || this.hurt <= 0.01 ? 0 : this.soft ? 2 : 1, far = this.far, ql = far ? 0.8 : 0.25, qt = far ? 0.06 : 0.02, i = Math.round(level / ql), j = Math.round(tilt / qt), key = ((ball ? 1 : 0) + (far ? 2 : 0) + crack * 4 + (this.R.icy ? 16 : 0)) * 65536 + (i + 128) * 256 + j + 128, R = this.R, kept = R.kept; let q = kept.get(key);
    if (!q) { const n = (R.times.get(key) || 0) + 1; if (R.times.size > 900) R.times.clear(); R.times.set(key, n); if (n > 5) { R.times.delete(key); q = this.make(part, i * ql, j * qt, crack); kept.set(key, q); if (kept.size > KEEP) kept.delete(kept.keys().next().value); } }      // seen a few times only: it is just passing by, and making a picture costs more than painting it
    if (q) { if (++q.used % 64 === 0) { kept.delete(key); kept.set(key, q); } R.blit(q.im, m, q.x, q.y, 1 / q.s, 1 / q.s, 0, 0, q.w, q.h, alpha * this.fade); if (this.white > 0.02) { if (!q.pale) this.pale(q); R.blit(q.pale, m, q.x, q.y, 2 / q.s, 2 / q.s, 0, 0, q.pale.width, q.pale.height, alpha * this.fade * this.white); } this.shown = !ball; return; }
    this.shown = false; if (ball) super.put('ballBack', this.back); super.sand(part, m, level, tilt, alpha);
  }
  pale(q) { const c = q.pale = half(q.im, 0.5), g = c.getContext('2d'); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }      // its white copy, for a blow
  // sand, its top, the cracks and the glass (or the back of the ball and its sand) in one picture, at the atlas's own size
  make(part, level, tilt, crack) {
    const R = this.R, P = this.M.parts, ball = part === 'ballSand', names = ball ? ['ballBack', part] : [part, 'glass'], parts = names.map(n => this.far && P['s_' + n] || P[n]), s = parts[0].s || this.M.S; let x = 0, y = 0, r = 0, b = 0; for (const p of parts) { const z = p.s || this.M.S; x = Math.min(x, -p.ox / z); y = Math.min(y, -p.oy / z); r = Math.max(r, (p.W - p.ox) / z); b = Math.max(b, (p.H - p.oy) / z); } x -= 1; y -= 1; r += 1; b += 1;
    const c = document.createElement('canvas'), w = c.width = Math.ceil((r - x) * s), h = c.height = Math.ceil((b - y) * s), keep = [R.c, R.a, R.b, R.f, R.d, R.x, R.y, this.fade, this.white, this.whole]; R.at(c.getContext('2d'), s, 0, 0, s, -x * s, -y * s); this.fade = 1; this.white = 0; this.whole = false;
    try { if (ball) super.put('ballBack', I); super.sand(part, I, level, tilt, 1); if (crack) super.put('crack' + crack, I); if (!ball) super.put('glass', I); } finally { R.at(keep[0], keep[1], keep[2], keep[3], keep[4], keep[5], keep[6]); this.fade = keep[7]; this.white = keep[8]; this.whole = keep[9]; }
    const q = { im: c, x, y, s, w, h, used: 0 }; R.made++; freeze(c).then(im => { q.im = im; }); return q;
  }
}
