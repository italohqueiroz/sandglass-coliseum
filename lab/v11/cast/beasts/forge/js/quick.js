// The Forge Scorpion for the arena: the lab's figure (ember.js, untouched), stepped and painted with less work.
//   - Every part is stiff, so each one is one setTransform and one drawImage of whole texels, from tables made once (WebKit cuts a piece with a fraction in it out of the picture anew for every stroke)
//   - Where the parts are is worked out when a picture is painted, not in every step: a phone paints a walker 10 or 15 times a second and steps it 60 times. The state is blended between the last two steps first, so it moves as smoothly as before
//   - At a phone's size the far legs and the far shoulder hide behind the body: left out while it stands side on. Trunk and plates are one picture while the plates lie still
//   - A blow turns it white with copies of the atlas that are already pale, in place of a white stroke over every part
import { Ember, K } from './ember.js'; import { SNARE, snareAt, blow } from './snare.js';
const DT = 1 / 60, TAU = Math.PI * 2, F = 7, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), sign = v => v < 0 ? -1 : 1;

/* the parts in the order ember.js paints them: its list, written again because it keeps it to itself. The length is checked when the art is loaded, the pictures by lab/integrate/forge/tools/same.mjs */
const ORDER = [], FL = [3, 2, 1, 0], part = (n, o) => ORDER.push({ n, far: false, shell: 0, ...o });
for (const i of FL) for (const b of ['femur_f', 'tibia_f']) part(b, { far: true });
for (const k of ['upper', 'fore', 'thumb', 'palm']) part(k + '_f', { far: k === 'upper' });
for (const i of [0, 1]) part('tail' + i); part('trunk', { shell: 1 }); for (const i of [2, 1, 0]) part('plate' + i, { shell: 2 + i }); part('front');
for (const i of FL) for (const b of ['femur_n', 'tibia_n']) part(b);
part('head', { head: true }); part('frost', { frost: true });
for (const i of [2, 3, 4]) part('tail' + i); part('flame', { flame: true }); part('forge', { forge: true });
for (const k of ['upper', 'fore', 'thumb', 'palm']) part(k + '_n');
const ICE = 'rgb(140,205,255)', PALE = [0.78, 0.47, 0.22], OX = -2.2, OY = -2.4;       // how white the pale copies are: the steps of blow() as a phone gets to see them. OX, OY: ember.js

const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; return g; }, freeze = async g => typeof createImageBitmap === 'function' ? createImageBitmap(g.canvas).catch(() => g.canvas) : g.canvas;
const half = im => { const g = sheet(im.width >> 1, im.height >> 1); g.drawImage(im, 0, 0, g.canvas.width, g.canvas.height); return g; };
const over = (g, mode, col, al = 1) => { const c = sheet(g.canvas.width, g.canvas.height); c.drawImage(g.canvas, 0, 0); c.globalCompositeOperation = mode; c.globalAlpha = al; c.fillStyle = col; c.fillRect(0, 0, g.canvas.width, g.canvas.height); if (mode === 'multiply') { c.globalCompositeOperation = 'destination-in'; c.globalAlpha = 1; c.drawImage(g.canvas, 0, 0); } return c; };

/* ---------- the paint: the atlas at three sizes, its icy, white and pale copies, and where every part lies in each ---------- */
export class Ink {
  // min: the largest size used. 1 on a phone: the full atlas is never opened there (7.7 MB as a picture), half of it is more than a phone can show
  async load(art) {
    if (new Ember(art, { x: 0, y: 0, dir: 1, hp: 1, maxHp: 1, kx: 0, atkCd: 0, grow: 1 }).cur.length !== ORDER.length * F) throw new Error('ember.js has other parts than quick.js');
    const M = art.M, S = M.S, P = M.parts, h = half(art.img), q0 = half(h.canvas); this.art = art; this.S = S; this.min = 1; this.full = art.img; this.url = art.img.src || new URL('../art/ember.webp', import.meta.url).href; this.puffs = 0;
    // trunk and plates at rest, put together at the size a phone uses, under the small atlas
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const T = ['trunk', 'plate2', 'plate1', 'plate0']; for (const n of T) { const p = P[n + '_h']; x0 = Math.min(x0, -p.ox); y0 = Math.min(y0, -p.oy); x1 = Math.max(x1, p.W - p.ox); y1 = Math.max(y1, p.H - p.oy); }
    const W = Math.ceil((x1 - x0) / 4) + 2, H = Math.ceil((y1 - y0) / 4) + 2, top = q0.canvas.height + 2, q = sheet(q0.canvas.width, top + H * 2 + 2); q.drawImage(q0.canvas, 0, 0);
    this.at = {}; for (const [i, w] of [[0, '_h'], [1, '_c']]) { const Y = top + i * (H + 2); for (const n of T) { const p = P[n + w]; q.drawImage(h.canvas, p.x / 2, p.y / 2, p.W / 2, p.H / 2, 1 + (-p.ox - x0) / 4, Y + 1 + (-p.oy - y0) / 4, p.W / 4, p.H / 4); } this.at['shell' + w] = { leg: false, cc: 1, nn: 0, cn: 0, r: [null, null, { a: 0, b: Y, w: W, h: H, x: (x0 - 4) / S + OX, y: (y0 - 4) / S + OY, u: 4 / S }] }; }
    // the small things that are shown large for a moment: at full size, on a sheet of their own
    const own = ['net', 'catch'], e = sheet(own.reduce((s, n) => s + P[n].W + 2, 0), Math.max(...own.map(n => P[n].H))); let ex = 0;
    for (const n in P) { const p = P[n], flat = p.z || !/_[hc]$|^flame|^frost$/.test(n), z = p.z || S * (flat ? K : 1), v = flat ? [0, 0, 0] : Ember.prototype.pivot.call({ art, M }, n), leg = v[2] || 0, c = Math.cos(leg), s = Math.sin(leg), ox = flat ? p.W / 2 : p.ox, oy = flat ? p.H / 2 : p.oy, r = [];
      for (let l = 0; l < 3; l++) { const g = 1 << l, a = Math.floor(p.x / g), b = Math.floor(p.y / g); r.push({ a, b, w: Math.ceil((p.x + p.W) / g) - a, h: Math.ceil((p.y + p.H) / g) - b, x: (a * g - p.x - ox) / z - v[0], y: (b * g - p.y - oy) / z - v[1], u: g / z }); }
      if (own.includes(n)) { e.drawImage(art.img, p.x, p.y, p.W, p.H, ex, 0, p.W, p.H); r[0] = r[1] = r[2] = { a: ex, b: 0, w: p.W, h: p.H, x: -ox / z, y: -oy / z, u: 1 / z }; ex += p.W + 2; }
      this.at[n] = { own: own.includes(n), leg: !!leg, cc: c * c, nn: s * s, cn: c * s, z, r }; }
    [this.half, this.small, this.ice, this.white, this.own, ...this.pale] = await Promise.all([h, q, over(q, 'multiply', ICE), over(q, 'source-in', '#fff'), e, ...PALE.map(k => over(q, 'source-atop', '#fff', k))].map(freeze)); return this;
  }
  // the painting at full size, 7 MB unpacked, is for computers. On the light tiers it is let go, and fetched again should a richer one ever be reached
  spare() { this.full = this.art.img = null; this.asked = false; }
  whole() { if (this.full) return true; if (!this.wait) { this.wait = true; const i = new Image(); i.onload = () => { this.full = i; this.wait = false; }; i.onerror = () => { this.wait = false; }; i.src = this.url; } return false; }
  big() { if (!this.asked) { this.asked = true; if (typeof createImageBitmap === 'function') createImageBitmap(this.full).then(b => { this.full = b; }, () => {}); } return this.full; }
  image(l, icy) { return icy ? l === 2 ? this.ice : this.iceHalf || (this.iceHalf = over({ canvas: this.half }, 'multiply', ICE).canvas) : l === 2 ? this.small : l === 1 ? this.half : this.big(); }
}

/* ---------- one brush for all of them: it knows the canvas of the moment and the matrix it found there ---------- */
export class Brush {
  constructor(ink) { this.ink = ink; this.al = -1; this.mode = ''; this.calls = 0; this.m = new Float64Array(6); this.w = new Float64Array(6); }
  use(c) { const t = c.getTransform(), w = this.w; this.c = c; w[0] = t.a; w[1] = t.b; w[2] = t.c; w[3] = t.d; w[4] = t.e; w[5] = t.f; this.k = Math.sqrt(t.a * t.a + t.b * t.b); this.al = -1; this.mode = ''; c.save(); }
  done() { this.c.restore(); this.c = null; }
  // the figure's own paper: its foot at (x, y), k its size, turned by (cs, sn) about the middle of the hit circle and lifted
  paper(x, y, k, cs, sn, lift) { const w = this.w, m = this.m, q = K * k, a = q * cs, b = q * sn, px = x - b * 17 / K, py = y - 17 + lift + a * 17 / K; m[0] = w[0] * a + w[2] * b; m[1] = w[1] * a + w[3] * b; m[2] = w[2] * a - w[0] * b; m[3] = w[3] * a - w[1] * b; m[4] = w[0] * px + w[2] * py + w[4]; m[5] = w[1] * px + w[3] * py + w[5]; const s = this.ink.S / (q * this.k); this.lv = Math.max(this.ink.min, s > 3.36 ? 2 : s > 1.68 ? 1 : 0); }
  ink_(al, add) { const c = this.c, m = add ? 'lighter' : 'source-over'; if (al !== this.al) c.globalAlpha = this.al = al; if (m !== this.mode) c.globalCompositeOperation = this.mode = m; }
  // one stiff part: X, Y where its pivot goes, r its turn, w and h its stretch (of a leg: h along the bone), g which way it faces
  stamp(T, im, l, X, Y, r, w, h, g, al) {
    const q = T.r[l], m = this.m, c = Math.cos(r), s = Math.sin(r); let ax, ay, bx, by; if (T.leg) { const p = (h * T.cc + T.nn) * w, o = (h - 1) * T.cn * w, d = (h * T.nn + T.cc) * w; ax = g * (p * c - o * s); ay = p * s + o * c; bx = g * (o * c - d * s); by = o * s + d * c; } else { ax = g * w * c; ay = w * s; bx = -g * h * s; by = h * c; }
    const ox = X + ax * q.x + bx * q.y, oy = Y + ay * q.x + by * q.y, u = q.u; if (al !== this.al) this.c.globalAlpha = this.al = al; this.c.setTransform((m[0] * ax + m[2] * ay) * u, (m[1] * ax + m[3] * ay) * u, (m[0] * bx + m[2] * by) * u, (m[1] * bx + m[3] * by) * u, m[0] * ox + m[2] * oy + m[4], m[1] * ox + m[3] * oy + m[5]); this.c.drawImage(im, q.a, q.b, q.w, q.h, 0, 0, q.w, q.h); this.calls++;
  }
  // a flat picture in the world, centred, turned and scaled
  spr(name, x, y, r, k, al, add, g = 1) {
    if (al <= 0.01) return; const T = this.ink.at[name], w = this.w, s = T.z / (k * this.k), l = Math.max(this.ink.min, s > 3.36 ? 2 : s > 1.68 ? 1 : 0), q = T.r[l], c = Math.cos(r) * k, n = Math.sin(r) * k, ax = g * c, ay = n, bx = -g * n, by = c, ox = x + ax * q.x + bx * q.y, oy = y + ay * q.x + by * q.y, u = q.u;
    this.ink_(al, add); this.c.setTransform((w[0] * ax + w[2] * ay) * u, (w[1] * ax + w[3] * ay) * u, (w[0] * bx + w[2] * by) * u, (w[1] * bx + w[3] * by) * u, w[0] * ox + w[2] * oy + w[4], w[1] * ox + w[3] * oy + w[5]); this.c.drawImage(T.own ? this.ink.own : this.ink.image(l, false), q.a, q.b, q.w, q.h, 0, 0, q.w, q.h); this.calls++;
  }
}

const NS = 20, NL = 8, NC = 14, PS = new Float64Array(NS + NL * 2 + NC + 6 + 2), NOW = new Float64Array(PS.length), BEHIND = { dust: 1, smoke0: 1, smoke1: 1 };
let LAST = -9;                                           // when the last spark or puff rose, by the game's own clock
export class QuickEmber extends Ember {
  // few: on a phone; thin: on its lightest tier. Both only thin out what flies about
  constructor(art, m, few, thin, clock) { super(art, m); this.clock = clock; this.few = few; this.thin = thin; this.springs = Object.values(this.s); this.nearLegs = this.legs.slice(0, 4); if (this.springs.length !== NS || this.legs.length !== NL || this.chain.pts.length !== NC) throw new Error('ember.js has another rig than quick.js'); this.was = new Float64Array(PS.length); this.fresh = false; this.windWas = 0; this.waited = false; this.calm = this.limpNow = this.soft = this.shapeAt = this.shapeSide = this.gt = this.heat0 = this.body = this.end0 = this.byPart = this.keep = this.px = this.drop = undefined; this.snap(); }
  // the state of its rig, everything pose() reads that moves from step to step, into o
  read(o) { let i = 0; for (const s of this.springs) o[i++] = s.x; for (const l of this.legs) { o[i++] = l.wx - this.x; o[i++] = l.lift; } const p = this.chain.pts, a = this.chain.a; for (let j = 0; j < NC; j++) o[i++] = p[j] - (j & 1 ? 0 : p[0]); for (let j = 0; j < 6; j++) o[i++] = a[j]; o[i++] = this.grow; o[i] = this.face; }
  write(o) { let i = 0; for (const s of this.springs) s.x = o[i++]; for (const l of this.legs) { l.wx = o[i++] + this.x; l.lift = o[i++]; } const p = this.chain.pts, a = this.chain.a; const x = p[0]; for (let j = 0; j < NC; j++) p[j] = o[i++] + (j & 1 ? 0 : x); for (let j = 0; j < 6; j++) a[j] = o[i++]; this.grow = o[i++]; this.face = o[i]; }
  snap() { this.read(this.was); this.fresh = false; }
  step(m, c) {
    this.snap(); this.windWas = this.wind; if (c.calm) { this.blink = 1; if (m.daze > 0) this.t = -DT; }      // reduced motion: it neither blinks nor rolls its head while dazed
    super.step(m, c);
  }
  stepGone(calm) {
    this.snap(); if (this.gone === 'caught' && calm) this.t = -DT; const on = super.stepGone(calm); if (this.gone === 'dust') for (const b of this.body) { const k = b.i * F + 1, x = this.cur[k]; if (Math.abs(x) > 92 && x * b.vx > 0) { b.vx *= 0.84; this.cur[k] = clamp(x, -120, 120); } } return on;      // the forge may roll a long way: it comes to rest inside the cell it is painted into
  }
  end(how) { super.pose(); return super.end(how); }
  // in every step only the forge is looked for: sparks and smoke start there, its light hangs there, and it may not sink into the floor
  pose() { if (!this.springs) { super.pose(); return; } const p = this.chain.pts, f = this.forgeAt; f[0] = (sign(this.face) * p[12] - this.x) / K; f[1] = p[13] / K; this.fresh = false; }
  shape(al, side) {                                      // where every part is at this moment between the last two steps, into cur. side: seen from the side and small, the far legs are not even worked out
    const flip = sign(this.was[PS.length - 1]) !== sign(this.face), a = flip || al > 0.999 ? 1 : al; if (this.fresh && this.shapeAt === a && this.shapeSide === side) return; const all = this.legs; if (a === 1) { if (side) this.legs = this.nearLegs; super.pose(); this.legs = all; } else { this.read(NOW); const w = this.was; for (let i = 0; i < PS.length; i++) PS[i] = w[i] + (NOW[i] - w[i]) * a; const legs = all, keep = this.keep || (this.keep = new Float64Array(NL)); for (let i = 0; i < NL; i++) keep[i] = legs[i].wx; const x0 = this.chain.pts[0], px = this.px || (this.px = new Float64Array(NC)); px.set(this.chain.pts); this.write(PS); if (side) this.legs = this.nearLegs; super.pose(); this.legs = all; this.write(NOW); this.chain.pts.set(px); for (let i = 0; i < NL; i++) legs[i].wx = keep[i]; }
    this.fresh = true; this.shapeAt = a; this.shapeSide = side;
  }
  // it has to be painted at the full rate: the tail starting to go up, the strike, a turn, the net, the flying apart. Hunting with the tail held high is not one of them, nor is letting it down; a blow taken the game sees by itself
  get busy() { if (this.gone) return this.gone === 'caught' || this.gt < 0.45; return this.biteT < 0.17 || this.wind < 0.6 && this.wind - this.windWas > 0.07 || Math.abs(this.face) < 1; }

  // the body: ember.js's draw() without the game's own signs. pool: the light on the ground under it, where nobody else lays any
  paint(B, x, y, alV, pool) {
    const ink = B.ink, at = ink.at, h = mix(this.pHeat, this.heat, alV), t = this.t + alV * DT, calm = this.calm, glow = calm ? 1 : 0.88 + 0.12 * Math.sin(t * 9) * Math.sin(t * 5.3), wd = this.w.wind, sput = this.soft && !this.gone && this.sputter > 0 && this.sputter < 0.16 ? Math.sin(this.sputter / 0.16 * Math.PI) * 0.5 : 0, Hf = Math.max(h, sput * 0.55), dust = this.gone === 'dust', caught = this.gone === 'caught';
    let k = 1, lift = 0, spin = 0, q0 = null; if (caught) { q0 = snareAt(Math.max(0, this.gt - DT + alV * DT)); k = mix(1, 0.74, q0.fit) * q0.body; lift = -q0.lift; spin = q0.turn * sign(this.face); }
    const q = K * k, cs = Math.cos(spin), sn = Math.sin(spin); B.paper(x, y, k, cs, sn, lift); const side = !this.gone && B.lv === 2 && Math.abs(this.face) === 1 && this.grow >= 1; if (!dust) this.shape(alV, side); const f = this.forgeAt, wx = (a, b) => x + (a * cs - (b + 17 / K) * sn) * q, wy = (a, b) => y - 17 + lift + (a * sn + (b + 17 / K) * cs) * q;
    if (pool && Hf > 0.02 && !this.gone) B.spr('pool', mix(x, wx(f[0], f[1]), 0.6), y + 1, 0, 0.88 + 0.34 * wd, (0.42 + 0.5 * wd) * Hf * glow, 1);
    if (this.grow < 1 && !this.gone) B.spr('mound', x, y - 5, 0, 1.0 + 0.5 * this.grow, sst(1, 0.7, this.grow));
    if (k > 0.02) this.parts(B, h, Hf, t, alV, dust, calm, side);
    if (Hf > 0.02 && !(this.gone && this.gt > 0.3)) { if (!this.few || wd > 0.08 || this.w.hit > 0.08) B.spr('glow', wx(f[0], f[1]), wy(f[0], f[1]), 0, 0.6 * (0.95 + 2.7 * wd + 0.9 * this.w.hit), (0.34 + 0.5 * wd + 0.3 * this.w.hit) * Hf * glow, 1); if (wd > 0.2) { const s = this.stingAt; B.spr('glint', wx(s[0], s[1]), wy(s[0], s[1]), calm ? 0 : t * 2, 0.5 + 0.75 * wd * (calm ? 0.85 : 0.85 + 0.15 * Math.sin(t * 30)), sst(0.2, 0.7, wd), 1); } }
    if (this.biteT < 0.2 && !this.gone) { const e = clamp((this.biteT + alV * DT) / 0.2), d = sign(this.face); B.spr('slash', x + d, y - 16, -0.5 + 0.6 * sst(0, 0.5, e), 1.34 + 0.1 * e, sst(0, 0.12, e) * (1 - e * e) * 0.9, 0, d); }
    if (this.grow < 1 && !this.gone) B.spr('mound', x, y - 1, 0, 1.15 + 0.5 * this.grow, sst(1, 0.6, this.grow));
    if (caught) { const n = SNARE.r.imp * q0.net / (204 / 3 * SNARE.R); if (n > 0.02) B.spr('net', x, y - 17 - q0.lift - 1.7 * n, q0.turn * 0.5, n, q0.alpha); if (q0.star > 0.01) B.spr('catch', x, y - 17 - q0.lift, 0, 0.7 + 1.1 * q0.star, q0.star * (calm ? 0.4 : 1), 1); }
  }
  parts(B, H, Hf, t, alV, dust, calm, side) {
    const ink = B.ink, at = ink.at, o = this.cur, p = this.old, ice = this.chill, l = ice ? Math.max(1, B.lv) : B.lv, mood = this.mood; let fl = blow(this.flash) * (calm ? 0.35 : 1), im = ink.image(l, ice), white = null; B.ink_(1, 0);
    if (fl < 0.05) fl = 0; else if (l === 2 && !ice) { let n = 0; for (let i = 1; i < PALE.length; i++) if (Math.abs(PALE[i] - fl) < Math.abs(PALE[n] - fl)) n = i; if (fl > PALE[2] * 0.5) im = ink.pale[n]; fl = 0; } else white = ink.white;
    const s = this.s, tight = side && Math.abs(s.sq.x) < 0.09 && this.lies(s.p0) && this.lies(s.p1) && this.lies(s.p2);
    let bodies = null; if (dust) { bodies = this.byPart || (this.byPart = []); if (!bodies.length) for (const b of this.body) bodies[b.i] = b; }
    for (let i = 0; i < ORDER.length; i++) {
      const a = i * F; if (!o[a]) continue; const D = ORDER[i]; if (side && (D.far || tight && D.shell > 1)) continue; let X = o[a + 1], Y = o[a + 2], r = o[a + 3], w = o[a + 4], v = o[a + 5], A = 1; const g = o[a + 6];
      if (dust) { const b = bodies[i]; if (!b || !(A = clamp(b.fade)) || A <= 0.01) continue; if (p[a]) { X = mix(p[a + 1], X, alV); Y = mix(p[a + 2], Y, alV); r += wrap(p[a + 3] - r) * (1 - alV); w = mix(p[a + 4], w, alV); v = mix(p[a + 5], v, alV); } }
      if (D.flame) { if (H > 0.05) { const j = calm ? 0 : t * 13 | 0, e = (0.55 + 0.45 * H) * (calm ? 0.94 : 0.94 + 0.12 * Math.sin(t * 23)); B.stamp(at[FLAME[j % 3]], ink.image(l, false), l, X, Y, r * g, (j & 2 ? -1 : 1) * w * e, v * e, 1, A * sst(0.05, 0.5, H)); } continue; }
      if (D.frost) { B.stamp(at.frost, ink.image(l, false), l, X, Y, r, w, v, g, A); continue; }
      const hh = D.forge ? Hf : H, N = D.head ? HEAD[mood] : tight && D.shell ? SHELL : D.t || (D.t = [D.n + '_c', D.n + '_h']);
      if (hh < 0.99) this.one(B, at[N[0]], im, l, X, Y, r, w, v, g, A, fl, white); if (hh > 0.01) this.one(B, at[hh < 0.99 && D.head && mood === 'bite' ? 'head_open_h' : N[1]], im, l, X, Y, r, w, v, g, hh < 0.99 ? A * hh : A, fl, white);
    }
  }
  one(B, T, im, l, X, Y, r, w, v, g, A, fl, white) { B.stamp(T, im, l, X, Y, r, w, v, g, A); if (white && fl) B.stamp(T, white, 2, X, Y, r, w, v, g, A * fl); }
  lies(p) { return Math.abs(p.x) < 1.3; }                 // a plate so close to its place that the difference is under half a pixel

  /* what flies about */
  drift() { if (!this.waited) super.drift(); }      // steps made up for later: what flies has flown already (beast.js, drift)
  add(p) { if (this.thin && (p.k === 'grain' || p.k === 'dust')) return; if (this.few && p.k === 'grain') { if (this.drop = !this.drop) return; p.r *= 1.25; } super.add(p); }
  burst(k, x, y, n, v) { super.burst(k, x, y, this.few ? Math.ceil(n * 0.6) : n, v); }
  // on a phone half the sparks and smoke of the lab: there one of them fills the screen, here there may be eight. And however many there are, all together they let go of one every tenth of a second at most: what flies is drawn on every single frame
  weather(c) {
    if (!this.few) { super.weather(c); return; } const now = this.clock(); if (now < LAST) LAST = -9; if (this.smokeT <= DT && now - LAST < 0.1) this.smokeT = 0.03; const t = this.smokeT; super.weather(c); if (this.smokeT > t) { this.smokeT *= this.thin ? 4 : this.heat > 0.5 ? 2.4 : 1.7; LAST = now; }
  }
  // on every frame, so it asks the canvas for nothing: plain pictures under the matrix that is there already
  air(c, over, alV, ink) {
    let on = false, mode = 0; const P = this.M.parts, im = ink.half; for (const q of this.fx) {
      if (!BEHIND[q.k] !== !!over) continue; const e = clamp((q.t - DT + alV * DT) / q.d), sp = q.k === 'spark', al = (q.a || 1) * (sp ? 1 - e * e : sst(1, 0.45, e) * sst(-0.05, 0.12, e)); if (al <= 0.01) continue; if (!on) { on = true; c.save(); }
      if (sp !== !!mode) { mode = sp ? 1 : 0; c.globalCompositeOperation = sp ? 'lighter' : 'source-over'; } c.globalAlpha = al; const T = ink.at[q.k], o = T.r[1], k = mix(q.r, q.r1, q.k[0] === 's' && !sp ? Math.sqrt(e) : e) * 2 * T.z / P[q.k].W, u = o.u * k, x = q.x - q.vx * DT * (1 - alV), y = q.y - q.vy * DT * (1 - alV); ink.puffs++;
      if (q.rot) { c.save(); c.translate(x, y); c.rotate(q.rot); c.drawImage(im, o.a, o.b, o.w, o.h, o.x * k, o.y * k, o.w * u, o.h * u); c.restore(); } else c.drawImage(im, o.a, o.b, o.w, o.h, x + o.x * k, y + o.y * k, o.w * u, o.h * u);
    }
    if (on) c.restore();
  }
}
const FLAME = ['flame0', 'flame1', 'flame2'], SHELL = ['shell_c', 'shell_h'], HEAD = { open: ['head_open_c', 'head_open_h'], shut: ['head_shut_c', 'head_shut_h'], hurt: ['head_hurt_c', 'head_hurt_h'], bite: ['head_hurt_c', 'head_bite_h'] };
