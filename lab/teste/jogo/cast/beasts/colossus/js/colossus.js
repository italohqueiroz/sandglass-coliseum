// The Nightglass Colossus in play: painted stones on a skeleton of springs. Reads the monster `m` of the simulation, never writes to it, never calls the game's dice.
// Same calls as the nomads: upload(R), reset(S), event(e, S), step(S), draw(R, S, x, y, al, alV, UI).
// S = { m, foes: [nomads], weak: ring is showing for the player, calm: reduced motion, to: {x, y} who snared it }. One atlas serves any number of them.
// Glass does not bend: every stone is one stiff quad, one blit. All the give is in the joints, and every joint is a spring.
export const K = 0.74, TEX = 'obsidian';                       // figure units to world units, as for the nomads
export const TOP = 52, REACH = { x: 61, up: 78, down: 39 };    // standing height, and the box no pose ever leaves, in world units
import { SNARE, snareAt, blow } from './snare.js';
const TAU = Math.PI * 2, DT = 1 / 60, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), sgn = v => v < 0 ? -1 : 1;
class Spring { constructor(x, hz, damp) { this.x = this.p = x; this.v = 0; this.w = hz * TAU; this.d = damp; } to(g) { this.p = this.x; const h = DT / 2; for (let i = 0; i < 2; i++) { this.v += (this.w * this.w * (g - this.x) - 2 * this.d * this.w * this.v) * h; this.x += this.v * h; } return this.x; } at(k) { return this.p + (this.x - this.p) * k; } set(x) { this.x = this.p = x; this.v = 0; } }

/* ---------- the skeleton. x forward, y down, soles on y = 0 ---------- */
// channels: waist x, y | chest turn | rump turn | head push x, y, turn | jaw | near foot x, y, turn | far foot | near fist x, y, turn | far fist | how much lower the near shoulder rides than the far one
const C = { wx: 0, wy: 1, ta: 2, ra: 3, hx: 4, hy: 5, ha: 6, jw: 7, nfx: 8, nfy: 9, nfr: 10, ffx: 11, ffy: 12, ffr: 13, nx: 14, ny: 15, na: 16, fx: 17, fy: 18, fa: 19, roll: 20 }, N = 21, BODY = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const FIST = -14.2, BONE = { up: 19, fore: 24 };
const POSE = {
  idle: [-19, -31, 0.04, 0, 3, 3, 0.04, 0,   -29, 0, 0, -20, 0, 0,   14, FIST, 0, 34, FIST, 0, 0],
  // up on its hind legs, both fists behind its head: the whole height of it, and the light in its chest laid bare
  wind: [-8, -29, -0.7, -0.3, -3, 1, 0.4, 0.5,   -17, 0, 0, 6, 0, 0,   -24, -84, 2.7, 3, -89, 2.9, 0],
  slam: [-13, -24, 0.36, 0.22, 2, 1, -0.32, 0.42,   -28, 0, 0, -15, 0, 0,   19, FIST + 0.8, 0.08, 37, FIST + 0.4, -0.04, 0],
  hurt: [-22, -31.5, -0.3, -0.12, -3, -3, -0.42, 0.34,   -27, 0, 0, -15, 0, 0,   8, -26, 0.5, 28, -24, 0.3, 0],
  weak: [-22, -24.5, 0.1, 0.2, 4.5, 3, 0.18, 0.2,   -31, 0, 0, -19, 0, 0,   1, FIST + 0.6, 0.12, 33, FIST + 0.6, -0.1, 0],
  roar: [-21, -32, -0.24, -0.08, 3, -2, -0.34, 0.62,   -29, 0, 0, -20, 0, 0,   12, FIST, 0, 33, FIST, 0, 0],
};
const SOCK = { sn: [6.5, -18], sf: [20, -18.5], nk: [23.5, -18], hipN: [-4, 4], hipF: [4, 3], plate: [3, -22], jaw: [7, 8.5], core: [22, -13] };       // on the chest, from the waist; the hips on the rump, from its middle; the jaw on the head
const RUMP = [-2.5, 2.4];                                      // the rump's middle from the waist
const MANTLE = [['shard2', -3, -14, -0.8, 0.95], ['shard1', -5, -21, -0.56, 1.05], ['shard0', -2, -28, -0.42, 1.02], ['shard1', 7, -32.5, -0.2, 0.92]];   // piece, root on the chest, turn, size
const FAR = [0.62, 0.6, 0.8], CRACK = { plate_c1: 0.04, fore_c1: 0.24, thigh_c1: 0.38, head_c1: 0.52, plate_c2: 0.66, chest_c1: 0.74, fist_c1: 0.84 };       // which crack opens at what share of the way to weak
/* walking on its knuckles. A cycle covers LEN world units whatever the speed, so what stands on the sand stays there */
const LEN = 42, DUTY = 0.5, SPAN = LEN / K * DUTY, FEET = { n: 7, f: 21, nf: -24, ff: -16 };
const G4 = { x: 0, y: 0, s: 0 }, gait = (ph, amp, lift, o = G4) => { ph -= Math.floor(ph); if (ph < DUTY) { o.x = SPAN * amp * (0.5 - ph / DUTY); o.y = 0; o.s = 0; } else { const s = (ph - DUTY) / (1 - DUTY), e = s * s * (3 - 2 * s); o.x = SPAN * amp * (e - 0.5); o.y = -lift * Math.sin(Math.PI * Math.pow(s, 0.8)); o.s = Math.sin(Math.PI * s); } return o; };
function ik(o, ax, ay, bx, by, l1, l2, s) { let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1e-6; const m = l1 + l2 - 0.1, lo = 9; if (d > m) { bx = ax + dx / d * m; by = ay + dy / d * m; dx = bx - ax; dy = by - ay; d = m; } else if (d < lo) { bx = ax + dx / d * lo; by = ay + dy / d * lo; dx = bx - ax; dy = by - ay; d = lo; } const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)) * s; o.sx = ax; o.sy = ay; o.ex = ax + dx / d * a - dy / d * h; o.ey = ay + dy / d * a + dx / d * h; o.x = bx; o.y = by; return o; }

const V = new Float32Array(16), Q = new Uint16Array([0, 1, 3, 0, 3, 2]);         // corners in rows, as render.js reads them
export async function loadArt(base = '../art/') { const u = f => new URL(base + f, import.meta.url), pic = new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u('atlas.webp'); }), [M, img] = await Promise.all([fetch(u('atlas.json')).then(r => r.json()), pic]); await copies(img); return { M, img }; }
export async function createFigure() { const a = await loadArt(); return new Colossus(a.M, a.img); }
/* render.js knows the nomads by name; this dresses our texture the same way whoever's copy of it is running: a sharper mip in WebGL2; in Canvas 2D the half and quarter copies, both again in shade for the far limbs; and a pale one for the instant of a blow.
   The copies are made once while loading and kept as picture files. Held as canvases or bitmaps they were 10 to 70 times slower whenever the browser had the copy on the graphics card and the canvas in memory, or the other way round, and which it is is not ours to choose:
   tools/trap-page.js, one beast, worst case of three: canvas 7.8 ms in Safari's engine, bitmap 23 in Chromium, picture file 1.75 and 1.25 */
async function copies(img) {
  const cut = (src, k, mode, col) => { const c = document.createElement('canvas'); c.width = src.width * k | 0; c.height = src.height * k | 0; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); if (mode) { x.globalCompositeOperation = mode; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'destination-in'; x.drawImage(src, 0, 0, c.width, c.height); } return c; };
  const file = async c => { try { const b = await new Promise(ok => c.toBlob(ok)), i = new Image(), at = URL.createObjectURL(b); i.src = at; await i.decode(); return i; } catch (e) { return c; } }, dark = `rgb(${FAR.map(v => v * 255 | 0)})`, h = cut(img, 0.5), q = cut(h, 0.5);
  const [half, quarter, halfFar, quarterFar, pale] = await Promise.all([h, q, cut(h, 1, 'multiply', dark), cut(q, 1, 'multiply', dark), cut(h, 1, 'screen', 'rgb(236,228,236)')].map(file)); img.copies = { half, quarter, halfFar, quarterFar, pale };
}
function dress(R, img) {
  const T = R.tex[TEX], C = img.copies; if (!T || !C) return; R.texture(PALE, C.pale); if (R.kind !== 'Canvas 2D') { T.bias = R.tex[PALE].bias = -0.9; return; } T.lv = [img, C.half, C.quarter]; T.sh = [null, C.halfFar, C.quarterFar]; R.tex[PALE].lv = [C.pale];
}
export class Colossus {
  constructor(M, img) {
    this.M = M; this.img = img; this.S = M.S; for (const k of ['P', 'pP', 'dP', 'T']) this[k] = new Float64Array(N); this.t = 0; this.fx = []; this.K = { sn: [0, 0], sf: [0, 0], nk: [0, 0], core: [0, 0], plate: [0, 0], hipN: [0, 0], hipF: [0, 0], rump: [0, 0], n: {}, f: {} }; this.box = REACH;
    this.sp = { sq: new Spring(0, 3.6, 0.3), lean: new Spring(0, 2.7, 0.34), nod: new Spring(0, 3.1, 0.3), jaw: new Spring(0, 4.6, 0.4), lamp: new Spring(0.25, 2.4, 0.5), wind: new Spring(0, 2.6, 1), weak: new Spring(0, 1.7, 0.62), daze: new Spring(0, 2.6, 0.9), ice: new Spring(0, 3, 0.7), rise: new Spring(0, 2.7, 0.55) }; this.sh = MANTLE.map((q, i) => new Spring(0, [5.4, 4.5, 3.7, 4.7][i], 0.13)); this.ch = [0, 1, 2].map(i => new Spring(0, 2.5 - i * 0.3, 0.1));
    this.clear();
  }
  clear() { this.ph = 0; this.w = { walk: 0, hurt: 0 }; this.u = this.q = this.dq = 0; this.slam = -1; this.hurtT = this.roarT = this.landT = 9; this.lastRoar = 9; this.amp = 1; this.blink = 1.7; this.crack = 0; this.crackT = 9; this.close = 0; this.end = null; this.endT = 0; this.busy = false; this.fx.length = 0; this.mood = 'glare'; this.litL = this.hot = this.rage = 0; this.threat = false; }
  upload(R) { R.texture(TEX, this.img); dress(R, this.img); }
  reset(S) {
    const m = S.m; this.clear(); this.P.set(POSE.idle); this.pP.set(this.P); this.x = this.px = m.x; this.y = m.y; this.face = this.pFace = this.hface = this.phFace = this.sF = m.dir; this.cd = m.atkCd; this.hp = m.hp; this.flash = 0; this.d0 = 1e9; for (const k in this.sp) this.sp[k].set(0); this.sp.lamp.set(0.25); for (const s of [...this.sh, ...this.ch]) s.set(0);
    if (m.grow < 0.5) { this.sp.rise.set(1); this.born = 0; } const soft = m.hp <= m.maxHp * 0.4 ? 1 : 0; this.sp.weak.set(soft); this.litL = soft; this.crack = this.need(m); this.solve(this.P);
  }
  need(m) { return clamp((1 - m.hp / m.maxHp) / 0.6); }        // 0 whole, 1 weak
  event(e, S) { if (e.k === 'bite') this.bite(); if (e.k === 'hit') this.struck(S.m, e.dmg || 12); if (e.k === 'captured' || e.k === 'crumble') this.die(e.k, S); if (e.k === 'teleport') { this.x += e.dx; this.y += e.dy; for (const f of this.fx) { f.x += e.dx; f.y += e.dy; } } }
  bite() { this.slam = 0; this.dq = 0; }
  struck(m, dmg) {
    const way = sgn(m.kx || -m.dir), k = clamp(dmg / 14, 0.45, 1.5), at = way * (this.face < 0 ? -1 : 1), s = this.sp; this.hurtT = 0; this.hurtK = k * (this.slam >= 0 || this.u > 0.5 ? 0.35 : 1); s.lean.v += at * 2.6 * k; s.nod.v -= at * 3.4 * k; s.sq.v += 1.5 * k; s.jaw.v += 5 * k; this.rattle(k * 1.1, at); s.lamp.v += 5 * k;
    for (let i = 0, n = 3 + (k * 2 | 0); i < n; i++) this.chip(m.x - way * 14 + this.r(i) * 12, m.y - 22 - this.r(i + 9) * 18, way * (60 + 130 * this.r(i + 3)), -90 - 150 * this.r(i + 5), 0.6 + 0.6 * this.r(i + 7)); this.fx.push({ n: 'spark', x: m.x - way * 15, y: m.y - 27, t: 0, d: 0.16, s0: 1.4, s1: 3.4, add: 1, a: 1, r: this.r(4) });
  }
  r(i) { const s = Math.sin((this.t * 60 | 0) * 12.9898 + i * 78.233 + (this.x || 0) * 0.37) * 43758.5453; return s - Math.floor(s); }     // drawing's own dice: never the game's
  chip(x, y, vx, vy, s) { if (this.fx.length < 44) this.fx.push({ n: 'chip' + (this.r(x) * 3 | 0), x, y, vx, vy, g: 620, floor: this.y - 1.5, r: this.r(y) * 6, vr: (this.r(vx) - 0.5) * 22, t: 0, d: 0.55 + 0.25 * this.r(vy), s0: s, s1: s * 0.5, a: 1 }); }
  dust(x, k, vx = 0, back) { if (this.fx.length < 44) this.fx.push({ amb: k < 0.6, n: 'dust' + (this.r(x + vx) > 0.5 ? 1 : 0), x, y: this.y - 3 * k, vx, vy: -14 * k, drag: 3.2, t: 0, d: 0.34 + 0.2 * k, s0: 0.35 * k, s1: 0.95 * k, a: 0.85, back }); }
  rattle(k, side = 1) { for (let i = 0; i < 4; i++) this.sh[i].v += k * (i % 2 ? -1 : 1) * (2.6 + 2.2 * this.r(i)) * side; for (const c of this.ch) c.v += k * 3 * side; }

  /* one visual step, always 1/60 s, after the simulation's */
  step(S) {
    this.t += DT; for (const e of this.fx) { e.t += DT; if (e.vx !== undefined) { e.x += e.vx * DT; e.y += e.vy * DT; e.vy += (e.g || 0) * DT; if (e.drag) { e.vx *= 1 - e.drag * DT; e.vy *= 1 - e.drag * DT; } if (e.floor && e.y > e.floor) { e.y = e.floor; e.vy *= -0.38; e.vx *= 0.6; e.vr *= 0.5; } e.r = (e.r || 0) + (e.vr || 0) * DT; } } if (this.fx.length) this.fx = this.fx.filter(e => e.t < e.d);
    const m = S.m; if (this.x === undefined) this.reset(S); if (!this.end && m.dead) this.die(m.hp > 0 ? 'captured' : 'crumble', S); this.pP.set(this.P); this.pFace = this.face; this.phFace = this.hface; this.px = this.x; if (this.end) { this.endStep(S); return; }
    const s = this.sp, w = this.w, P = this.P, dir = m.dir, soft = m.hp <= m.maxHp * 0.4, dazed = m.daze > 0, limp = soft || dazed, cold = m.chill > 0, calm = S.calm ? 0.35 : 1, r = m.r;
    // what it walked by itself: the shove of a blow is not a step
    const dx = m.x - this.x, own = clamp((dx - m.kx / 0.90772 * DT) * dir, 0, 3), v = own / DT; this.x = m.x; this.y = m.y;
    // what happened since the last step
    if (m.flash > this.flash + 0.02) this.struck(m, Math.max(4, this.hp - m.hp)); this.flash = m.flash; this.hp = m.hp; if (m.atkCd > 1.12 && m.atkCd < 1.25 && this.cd < 0.6 && !dazed) this.bite(); this.cd = m.atkCd;
    { const c = this.need(m); if (c > this.crack + 0.001) { this.crack = c; this.crackT = 0; } this.crackT += DT; }
    // who is near, and how soon it will have them. The wind-up is only drawn: it starts early enough to be read, the bite itself is the simulation's
    let d = 1e9, safe = 0; for (const f of S.foes || []) { const dy = f.y - m.y, rope = f.onRope; if (f.burrowT > 0 || f.ghostT > 0 || (rope ? dy < 0 || dy > 85 || Math.abs(f.x - m.x) > r + 41 : dy > 50 && !(f.air && f.vy < 0 && f.vy * f.vy >= 3000 * (dy - 30)) || dy < -150 || dy < -50 && !f.air)) continue; const e = Math.abs(f.x - m.x); if (e < d) { d = e; safe = Math.max(f.inv || 0, rope ? dy / 145 : dy > 50 ? (-f.vy - Math.sqrt(f.vy * f.vy - 3000 * (dy - 30))) / 1500 : dy < -31 ? (-f.vy + Math.sqrt(f.vy * f.vy + 3000 * (-31 - dy))) / 1500 : 0); } } this.close = d < 400 && this.d0 < 400 ? mix(this.close, (this.d0 - d) / DT, 0.18) : 0; this.d0 = d;
    const eta = Math.max(safe, (d - r - 11) / Math.max(46, this.close)),       // a nomad still blinking from the last bite cannot be bitten: no threat it cannot keep
      able = !limp && d < 170 && m.atkCd < 0.34 && this.slam < 0 && (m.grow === undefined || m.grow > 0.6); this.threat = able && eta < (this.threat ? 0.95 : 0.56); const want = this.threat ? 1 : 0;       // all or nothing: half a threat would only hide its face
    s.wind.w = (want > s.wind.x ? 2.9 : 1.5) * TAU; s.wind.to(want);
    if (!limp && d < 170 && this.lastRoar > 4.5 && this.slam < 0) { this.roarT = 0; this.lastRoar = 0; s.jaw.v += 3; } if (d < 200) this.lastRoar = Math.min(this.lastRoar, 4); this.lastRoar += DT; this.roarT += DT; this.hurtT += DT;
    /* the slam: up if it was not up already, down in three ticks, held, and a slow way back */
    if (this.slam >= 0) { const k = this.slam++; if (k === 0) this.hit = -1; if (this.hit < 0) { if (this.u < 0.72 && k < 3) this.u += (1 - this.u) * 0.62; else { this.u = Math.min(1, this.u + 0.25); this.dq += this.dq < 0.05 ? 0.14 : 0.22; this.q = Math.min(1, this.q + this.dq); if (this.q >= 1) { this.hit = 0; this.land(S, calm); } } } else { this.hit++; this.u = 1 - sst(9, 33, this.hit); if (this.hit > 33) { this.slam = -1; this.q = this.u = 0; s.wind.set(0); } } } else { this.u = clamp(s.wind.x); this.q = 0; }
    /* legs */
    const go = v > 3 ? 1 : 0; w.walk += clamp(go - w.walk, -0.075, 0.1); this.amp += (clamp(0.45 + v / 95, 0.5, 1.06) - this.amp) * 0.12; const ph0 = this.ph; if (w.walk > 0.001) this.ph += own / (LEN * this.amp); else this.ph = 0.12; const ph = this.ph, beat = Math.floor(ph * 2) !== Math.floor(ph0 * 2) && go;
    if (beat && this.u < 0.5) { const nearOne = (Math.floor(ph * 2) & 1) === 0, k = clamp(v / 62, 0.35, 1); s.sq.v += 0.62 * k; this.rattle(0.34 * k, nearOne ? 1 : -1); s.nod.v += 0.7 * k; this.dust(m.x + this.face * ((nearOne ? FEET.n : FEET.f) + SPAN * 0.5) * K, 0.5 * k, dir * 18); s.lamp.v += 0.8 * k; }
    const up = this.u, I = POSE.idle, wk = sst(0, 1, w.walk) * (1 - 0.4 * s.weak.x), a = this.t * 1.9, br = Math.sin(a); P.set(I);
    { const A = this.amp, f = gait(ph, A, 8.5), z = 1 - sst(0, 1, w.walk), put = (i, c0, c1, g, turn) => { P[i] = mix(c1 + g.x, c0, z); P[i + 1] += g.y * (1 - z); P[i + 2] += turn * (1 - z); }; let g = gait(ph, A, 8.5); put(C.nx, I[C.nx], FEET.n, g, g.s * 0.5); g = gait(ph + 0.5, A, 8.5); put(C.fx, I[C.fx], FEET.f, g, g.s * 0.5); g = gait(ph + 0.6, A, 5); put(C.nfx, I[C.nfx], FEET.nf, g, g.s * 0.55); g = gait(ph + 0.1, A, 5); put(C.ffx, I[C.ffx], FEET.ff, g, g.s * 0.55);
      const c = Math.cos((ph * 2 - 0.16) * TAU), n = Math.cos((ph - 0.08) * TAU); P[C.wx] += 3.5 * wk; P[C.wy] += (2.3 * c + 0.8) * wk; P[C.ta] += (0.03 + 0.036 * c) * wk; P[C.ra] += 0.07 * n * wk; P[C.ha] += 0.045 * Math.cos((ph * 2 - 0.36) * TAU) * wk; P[C.roll] = 3.6 * n * wk; P[C.hy] += 0.8 * Math.cos((ph * 2 - 0.3) * TAU) * wk; }
    { const z = 1 - wk; P[C.wy] += br * 0.6 * z; P[C.ta] += Math.sin(a - 0.5) * 0.018 * z; P[C.hy] += Math.sin(a - 0.9) * 0.7 * z; P[C.ha] += (Math.sin(this.t * 0.7) * 0.05 + Math.sin(this.t * 0.31 + 2) * 0.05) * z; P[C.wx] += Math.sin(this.t * 0.83) * 1.1 * z; P[C.roll] += Math.sin(this.t * 0.83) * 1.2 * z; }
    const over = (Z, k) => { if (k > 0.001) for (const i of BODY) if (i < C.nfx) P[i] += (Z[i] - I[i]) * k; };
    /* weak: it sags on its knuckles, breathes hard, shakes, and now and then a knee gives */
    s.weak.to(soft ? 1 : 0); this.litL = clamp(this.litL + (soft ? DT / 0.34 : -DT / 0.2)); { const k = clamp(s.weak.x, 0, 1.2); if (k > 0.001) { over(POSE.weak, k); for (const i of [C.nx, C.fx]) P[i] += (POSE.weak[i] - I[i]) * k * (1 - wk); const h = Math.sin(this.t * 3.7), give = Math.pow(Math.max(0, Math.sin(this.t * 1.35 + 1)), 12); P[C.wy] += (h * 1 + give * 2.6 + Math.sin(this.t * 34) * 0.22 * calm) * k; P[C.hy] += (Math.sin(this.t * 3.7 - 0.8) * 1.2 + give * 1.6) * k; P[C.ta] += (Math.sin(this.t * 3.7 - 0.4) * 0.03 + give * 0.05) * k; P[C.jw] += (0.1 + 0.1 * h) * k; P[C.ha] += give * 0.12 * k; } }
    /* after somebody: head low and forward, jaw hanging open on the light */
    { const g = !limp && d < 170 ? 1 : 0; this.rage += clamp(g - this.rage, -0.03, 0.08); const k = sst(0, 1, this.rage) * (1 - up); P[C.hx] += 2.5 * k; P[C.hy] += 1.5 * k; P[C.jw] += (0.2 + 0.05 * Math.sin(this.t * 6)) * k; P[C.ta] += 0.03 * k; }
    s.daze.to(dazed ? 1 : 0); { const k = clamp(s.daze.x); if (k > 0.001) { P[C.ha] += Math.sin(this.t * 7.5) * 0.16 * k; P[C.hx] += Math.cos(this.t * 7.5) * 1.6 * k; P[C.ta] += Math.sin(this.t * 3.75) * 0.05 * k; P[C.wx] += Math.sin(this.t * 3.75 + 0.6) * 1.6 * k; P[C.jw] += 0.2 * k; } } s.ice.to(cold ? 1 : 0); if (cold) P[C.wx] += Math.sin(this.t * 58) * 0.35 * calm;
    { const k = sst(0, 0.13, this.roarT) * sst(0.75, 0.45, this.roarT) * (1 - up); over(POSE.roar, k); if (k > 0.3) { P[C.ha] += Math.sin(this.t * 50) * 0.018 * k * calm; s.lamp.v += 0.9 * k; } }
    { const k = this.hurtT < 0.5 ? sst(0, 0.04, this.hurtT) * sst(0.36, 0.08, this.hurtT) * clamp(this.hurtK, 0, 1) : 0; over(POSE.hurt, k * 0.8); this.hk = k; }
    /* wind-up and slam laid over all that: the body goes straight, the fists go round the shoulder */
    const W = POSE.wind, L = POSE.slam, q = sst(0, 1, this.q) * 0.35 + this.q * 0.65; if (up > 0.001) { for (const i of BODY) { const foot = i >= C.nfx, z = mix(W[i], L[i], q); if (!foot) P[i] = mix(P[i], z, up); else if (wk < 0.4 || q > 0.6) P[i] = mix(P[i], z, up * (1 - wk * (1 - q))); } if (this.slam < 0) { P[C.wy] += Math.sin(this.t * 40) * 0.25 * up * calm; } P[C.roll] *= 1 - up; }
    /* springs: what the body does arrives late, goes past, comes back */
    const lean = s.lean.to(0), nod = s.nod.to(-lean * 0.5), sq = s.sq.to(0); P[C.ta] += lean * 0.55; P[C.wx] += lean * 9; P[C.ha] += nod * 0.6; P[C.jw] += Math.max(0, s.jaw.to(0)) * 0.6; P[C.wy] += Math.max(-2, sq * 14); P[C.hy] += sq * 6; P[C.jw] = clamp(P[C.jw], 0, 0.85);
    this.solve(P); if (up > 0.001) { this.swing('n', W, L, q, up); this.swing('f', W, L, q, up); } if (this.hk > 0.001) for (const [i, j] of [[C.nx, 'n'], [C.fx, 'f']]) { P[i] += (POSE.hurt[i] - I[i]) * this.hk; P[i + 1] += (POSE.hurt[i + 1] - I[i + 1]) * this.hk * (1 - up); } P[C.ny] = Math.max(-84, P[C.ny]); P[C.fy] = Math.max(-84, P[C.fy]);      // never out of the top of its box
    /* a turn is a real one: everything it holds out comes in across its front and goes out on the other side, the head first */
    this.hface += clamp(dir - this.hface, -0.25, 0.25); if (this.hface * dir > -0.4) this.face += clamp(dir - this.face, -0.21, 0.21);
    if (Math.abs(this.face) < 0.98) { const t = 1 - Math.abs(this.face); P[C.ny] -= 5 * t; P[C.fy] -= 5 * t; P[C.wy] -= 2 * t; if (Math.abs(this.pFace) >= 0.98) { s.sq.v -= 0.7; this.turned = 1; } } else if (this.turned) { this.turned = 0; s.sq.v += 0.9; this.rattle(0.5, dir); this.dust(m.x + dir * 16, 0.5, dir * 20); }
    this.springs(P, dir, up); s.lamp.to(limp ? 0.3 : mix(0.26 + 0.07 * br + 0.22 * this.rage, 1, up * (1 - q)));
    s.rise.to(0); if (this.born !== undefined) { if (this.born === 0) { for (let i = 0; i < 6; i++) this.dust(m.x + (i - 2.5) * 9, 0.9 + 0.3 * this.r(i), (i - 2.5) * 34); for (let i = 0; i < 5; i++) this.chip(m.x + (i - 2) * 9, m.y - 4, (i - 2) * 50, -150 - 90 * this.r(i), 0.8); this.rattle(1.4); } this.born += DT; if (this.born > 0.6) this.born = undefined; }
    /* its face */
    this.blink -= DT; if (this.blink < -0.09) this.blink = 1.4 + 2.6 * this.r(2); this.mood = this.hurtT < 0.22 ? 'pain' : this.blink < 0 && up < 0.2 ? 'shut' : this.litL >= 0.5 ? 'weary' : limp ? 'tired' : this.rage > 0.5 || up > 0.25 || this.roarT < 0.6 ? 'wide' : 'glare';
    this.busy = (this.slam >= 0 && this.hit < 22) || (this.slam < 0 && up > 0.02 && up < 0.96) || this.hurtT < 0.28 || this.born !== undefined || (this.roarT > 0.03 && this.roarT < 0.5) || Math.abs(this.face) < 0.98 || (this.litL > 0 && this.litL < 1);     // the body is worth a fresh picture every frame. Walking, breathing and the dust of its steps are not in it
    if (soft && this.t * 60 % 9 < 1 && this.fx.length < 20) this.fx.push({ amb: 1, n: 'mote', x: m.x + (this.r(1) - 0.5) * 44, y: m.y - 14 - this.r(2) * 30, vx: (this.r(3) - 0.5) * 10, vy: -24 - 20 * this.r(4), t: 0, d: 0.8, s0: 0.5, s1: 0.1, add: 1, a: 0.9 });      // light leaks out of it
  }
  // both fists are down: this is the moment the whole wind-up promised
  land(S, calm) { const m = S.m, s = this.sp, x = m.x + this.face * 21; s.sq.v += 2.6 * calm; s.lean.v += 0.9 * calm; s.nod.v += 3.2 * calm; s.jaw.v += 3; s.lamp.v -= 3; this.rattle(2.1); this.fx.push({ n: 'shock', x, y: m.y + 2, t: 0, d: 0.26, s0: 0.45, s1: 1.1, a: 1, back: 1 }, { n: 'glow', x, y: m.y - 5, t: 0, d: 0.22, s0: 1.6, s1: 2.5, add: 1, a: 0.9 }); for (const k of [-1, 1]) { this.dust(x + k * 20, 1.1, k * 95); this.dust(x + k * 9, 0.9, k * 45); for (let i = 0; i < 3; i++) this.chip(x + k * (4 + 8 * i), m.y - 3, k * (50 + 90 * this.r(i + k)), -130 - 130 * this.r(i * 3 + k), 0.55 + 0.4 * this.r(i)); } }
  swing(id, W, L, q, up) {                                    // from wherever the fist is, over the shoulder, and down in front
    const P = this.P, i = id === 'n' ? C.nx : C.fx, s = id === 'n' ? this.K.sn : this.K.sf, up0 = id === 'n' ? [3.72, 34] : [3.36, 35.5], down = [Math.atan2(L[i] - s[0], L[i + 1] - s[1]), Math.hypot(L[i] - s[0], L[i + 1] - s[1])], bx = P[i] - s[0], by = P[i + 1] - s[1];
    const a = mix(up0[0], down[0], q), l = mix(up0[1], down[1], q * q), A = mix(Math.atan2(bx, by), a, up), D = mix(Math.hypot(bx, by), l, up); P[i] = s[0] + Math.sin(A) * D; P[i + 1] = Math.min(FIST + 1.5, s[1] + Math.cos(A) * D); P[i + 2] = mix(P[i + 2], mix(W[i + 2], L[i + 2], q), up);
  }
  // splinters and chain are driven by the joints they hang from
  springs(P, dir, up) {
    const o = this.old || (this.old = { ta: P[C.ta], x: 0, y: 0, vx: 0, va: 0 }), va = (P[C.ta] - o.ta) / DT; let i = 0; for (const q of this.sh) { q.v -= clamp(va - o.va, -9, 9) * (0.1 + 0.035 * i++); q.to(0); if (Math.abs(q.x) > 0.5) { q.x = clamp(q.x, -0.5, 0.5); q.v *= 0.3; } } o.va = va; o.ta = P[C.ta];
    this.solve(P); const c = this.cuff(this.K.n), x = this.x + c[0] * this.face * K, vx = (x - o.x) / DT, ax = clamp((vx - o.vx) / DT, -4000, 4000); o.x = x; o.vx = Math.abs(vx) > 900 ? 0 : vx; let k = 0; for (const q of this.ch) { q.v -= ax * 0.00042 * (1 + 0.5 * k++) / DT * DT * 6; q.to(clamp(-vx * 0.0022, -0.8, 0.8)); q.x = clamp(q.x, -1.5, 1.5); }
  }
  cuff(j) { const a = Math.atan2(j.y - j.ey, j.x - j.ex) - Math.PI / 2, c = Math.cos(a), s = Math.sin(a), u = -7.5, v = 18.5; return [j.ex + u * c - v * s, j.ey + u * s + v * c]; }

  /* ---------- ends ---------- */
  die(how, S) { const m = S.m; this.end = how; this.endT = this.pEnd = 0; this.lat = 0; this.busy = true; this.x = this.px = m.x; this.y = m.y; this.pP.set(this.P); this.goal = S.to || null; if (how !== 'crumble') return;
    this.bits = []; this.rec = this.bits; this.k = 1; this.pose(null, this.P, 0, 0, 1); this.rec = null; const n = this.bits.length; this.bits.forEach((b, i) => { const a = Math.atan2(b.y + 30, b.x || 0.1); b.vx = Math.cos(a) * (40 + 60 * this.r(i)) + (this.r(i + 50) - 0.5) * 50; b.vy = -70 - 120 * this.r(i + 20) + b.y * 0.6; b.vr = (this.r(i + 30) - 0.5) * 9; b.at = 0.1 + 0.5 * (i / n) * this.r(i + 40); const p = this.M.parts[b.n], S = this.S / b.k, mx = (p.W / 2 - p.ox) / S, my = (p.H / 2 - p.oy) / S, c = Math.cos(b.r), q = Math.sin(b.r); b.x += mx * c - my * q; b.y += mx * q + my * c; b.h = (p.W + p.H) / 4 / S * 0.8; b.s = 1; b.ps = 1; b.px = b.x; b.py = b.y; b.pr = b.r; });
    for (let i = 0; i < 9; i++) this.chip(m.x + (i - 4) * 6, m.y - 14 - this.r(i) * 28, (i - 4) * 42, -90 - 170 * this.r(i + 2), 0.7 + 0.5 * this.r(i + 6)); this.fx.push({ n: 'glow', x: m.x + this.face * 4, y: m.y - 30, t: 0, d: 0.3, s0: 1.4, s1: 4.4, add: 1, a: 1 }); }
  endStep(S) {
    this.pEnd = this.endT; this.endT += DT; const T = this.endT, tick = Math.round(T * 60); if (this.end === 'captured') { this.done = T > SNARE.d; return; }
    for (const b of this.bits) { b.px = b.x; b.py = b.y; b.pr = b.r; b.ps = b.s; if (b.gone) continue; if (b.down) { b.s = Math.max(0, b.s - 0.2); if (b.ps <= 0) b.gone = 1; continue; } if (T > b.at * 0.35) { b.vy += 640 * DT / K * 0.8; b.x += b.vx * DT; b.y += b.vy * DT; b.r += b.vr * DT; } const P = this.M.parts[b.n], low = 0.94 * Math.hypot(P.W / 2 * Math.sin(b.r), P.H / 2 * Math.cos(b.r)) / (P.s || this.S) * b.k; if (b.y > -low && b.vy > 0) { b.down = 1; b.y = -low; const X = this.x + b.x * this.sF * K; this.dust(X, clamp(b.h / 12, 0.65, 1.5), b.vx * 0.4); for (let j = 0, l = b.h > 9 ? 3 : 1; j < l; j++) this.chip(X + (j - 1) * 5, this.y - 6 - 4 * j, b.vx * 0.5 + (j - 1) * 60, -100 - 60 * this.r(b.y + j), clamp(b.h / 13, 0.45, 1)); } }     // it bursts on the sand: a big stone into three, and dust
    if (tick % 4 === 0 && T < 0.8) { const p = this.soul(T); this.fx.push({ n: 'mote', x: p[0], y: p[1], vx: (this.r(3) - 0.5) * 18, vy: 10, t: 0, d: 0.45, s0: 0.7, s1: 0.1, add: 1, a: 0.8 }); } this.done = T > 1.15;
  }
  soul(T) { const k = clamp(T / 1.1); return [this.x + Math.sin(T * 5.2) * 7 * k, this.y - 30 - 62 * (1 - Math.pow(1 - k, 2.2))]; }     // what was locked in the glass goes up, and out

  /* ---------- where every joint is, for a set of channels ---------- */
  solve(P) {
    const J = this.K, c = Math.cos(P[C.ta]), s = Math.sin(P[C.ta]), wx = P[C.wx], wy = P[C.wy], on = (o, q, dy = 0) => { o[0] = wx + q[0] * c - (q[1] + dy) * s; o[1] = wy + q[0] * s + (q[1] + dy) * c; }; on(J.sn, SOCK.sn, P[C.roll]); on(J.sf, SOCK.sf, -P[C.roll]); on(J.nk, SOCK.nk); on(J.core, SOCK.core); on(J.plate, SOCK.plate, P[C.roll]); J.ra = P[C.ra] + P[C.ta] * 0.4; const cr = Math.cos(J.ra), sr = Math.sin(J.ra); J.rump[0] = wx + RUMP[0]; J.rump[1] = wy + RUMP[1];
    for (const k of ['hipN', 'hipF']) { const q = SOCK[k]; J[k][0] = J.rump[0] + q[0] * cr - q[1] * sr; J[k][1] = J.rump[1] + q[0] * sr + q[1] * cr; } this.foot(J.hipN, P, C.nfx); this.foot(J.hipF, P, C.ffx); ik(J.n, J.sn[0], J.sn[1], P[C.nx], P[C.ny], BONE.up, BONE.fore, 1); ik(J.f, J.sf[0], J.sf[1], P[C.fx], P[C.fy], BONE.up, BONE.fore, 1); return J;
  }
  foot(h, P, i) { const ax = P[i] + 4 * Math.sin(P[i + 2]), ay = P[i + 1] - 9, dx = ax - h[0], dy = ay - h[1], d = Math.hypot(dx, dy), m = 19.5; if (d > m) { P[i] -= dx * (1 - m / d); P[i + 1] -= dy * (1 - m / d) * 0.6; } }       // a leg is only so long: past that the foot comes along
  /* ---------- drawing ----------
     draw() is the whole of it, as for the nomads. Where the body goes on a picture of its own (the light compositor's cells), body() stays inside REACH and the loose things, dust, chips, light set free, go on the arena with under() and over() */
  draw(R, S, x, y, al, alV, UI) { this.under(R, alV); this.body(R, S, x, y, al, alV, UI); this.over(R, alV); }
  under(R, al) { this.R = R; this.loose(al, 1); }
  over(R, al) { this.R = R; this.loose(al, 0); if (this.end !== 'crumble') return; const T = mix(this.pEnd, this.endT, al), p = this.soul(T), k = sst(0, 0.12, T) * sst(1.15, 0.85, T); this.light('glow', p[0], p[1], 1.5 * k + 0.25 * Math.sin(T * 26) * k, 0.8 * k); this.sprite('mote', p[0], p[1], 1.9 * k, 0, k); if (T > 0.86 && T < 1.1) this.sprite('spark', p[0], p[1], 2.4 * Math.sin((T - 0.86) / 0.24 * Math.PI), T, 1); }
  body(R, S, x, y, al, alV, UI) {
    const P = this.dP; for (let i = 0; i < N; i++) P[i] = mix(this.pP[i], this.P[i], alV); this.UI = UI; this.R = R; this.X = x; this.Y = y; if (this.end === 'crumble') { this.fall(R, alV); return; }
    const lit = this.litL; this.pale = false; this.pl = this.end ? 0 : blow(S.m && S.m.flash) * (S.calm ? 0.35 : 1); if (lit > 0.02 && !this.end) this.light('glow', x, y - 21, 2.75 * (1 + 0.03 * Math.sin(this.t * 9) + 0.02 * Math.sin(this.t * 23)), 0.42 * lit);
    if (this.slam > 0 && this.hit < 9) { const h = this.hit < 0 ? 0 : this.hit + alV, a = this.hit < 0 ? sst(0.05, 0.5, this.q) : 1 - h / 9; if (a > 0.02) this.sprite('swoosh', x + this.sF * -2, y - 12, 0.86, 0, a, this.sF); }       // the path of the fists, behind it: its face stays clear
    let k = 1, turn = 0, cap = null; if (this.end === 'captured') { cap = snareAt(mix(this.pEnd, this.endT, alV)); k = mix(1, 0.72, cap.fit) * cap.body; turn = cap.turn * this.sF; y -= cap.lift; }
    if (k > 0.02) {
      const rise = this.sp.rise.at(alV), sand = this.born !== undefined && rise > 0.01, s = R.view.s, h = Math.ceil(150 * s / 32) * 32 / s; if (sand) R.beginFigure(x - 88, y + 1 - h, 176, h - 0.001, true); else R.beginFigure(x - 88, y - 108, 176, 150);        // the nomads' own size of layer, so one is kept for all. Climbing out, it ends at the sand
      this.k = k; this.pose(R, P, x, y + rise * 58, alV, turn); R.endFigure({ glow: 0, rim: 0.95 * (1 - 0.7 * lit) }); this.k = 1; if (lit > 0.02 && !this.end) this.light('glow', x + this.sF * 7, y - 25, 1.75, (0.3 + 0.05 * Math.sin(this.t * 7.3)) * lit);
    }
    if (this.sp.daze.x > 0.05 && !this.end) for (let i = 0; i < 3; i++) { const q = this.t * 6 + i * TAU / 3, nk = this.K.nk; this.sprite('star', x + (nk[0] + 11) * K * this.face + Math.cos(q) * 19, y + (nk[1] - 24) * K + Math.sin(q) * 5, (Math.sin(q) < 0 ? 0.85 : 1.2) * clamp(this.sp.daze.x), 0, Math.sin(q) < 0 ? 0.7 : 1); }
    if (cap) { const n = SNARE.r.golem * cap.net / (240 / 3 * SNARE.R * K); if (n > 0.02) this.sprite('net', x, y - 23, n, cap.turn * 0.5, cap.alpha); if (lit > 0.02 && cap.body > 0.05) this.light('glow', x, y - 23, 1.5 * cap.body + 0.6, 0.5 * cap.body); if (cap.star > 0.01) this.light('catch', x, y - 23, 1.1 + 1.5 * cap.star, cap.star * (S && S.calm ? 0.4 : 1)); }
  }
  pose(R, P, x, y, alV, turn = 0) {
    const J = this.solve(P), f = mix(this.pFace, this.face, alV), hf = mix(this.phFace, this.hface, alV), z = this.k === undefined ? 1 : this.k; this.sF = f < 0 ? -1 : 1; this.q1 = Math.abs(f); this.F = this.sF; const sq = 1 - clamp(this.sp.sq.at(alV) * 0.5, -0.05, 0.07); this.ky = K * sq * z; this.kx = K / sq * z; this.X = x; this.Y = y - (1 - z) * 23; this.cy = 23 * z; this.turn = turn;
    this.wide = mix(0.94, 1, this.q1 * this.q1); this.lat = 0; const side = 1 - this.q1;      // half way round it faces us, and a beast like this is as wide as it is long: arms and legs stand out to both sides
    this.hot = clamp(this.u) * (1 - sst(0.9, 1, this.q) * (this.hit > 4 ? 1 : 0)); const ta = P[C.ta], ca = Math.cos(ta), sa = Math.sin(ta);     // the wind-up lights the fists: first the forearm, then the hand
    this.lat = 9 * side; this.leg(J.hipF, P, C.ffx, 1); this.lat = 17 * side; this.arm(J.f, P[C.fa], 1); this.lat = 0;
    for (const i of [0, 1, 3, 2]) { const q = MANTLE[i]; this.stone(q[0], P[C.wx] + q[1] * ca - q[2] * sa, P[C.wy] + q[1] * sa + q[2] * ca, ta + q[3] + this.sh[i].at(alV), 0.22 + 0.07 * i, q[4]); }
    this.stone('rump', J.rump[0], J.rump[1], J.ra, 0.3); this.stone('chest', P[C.wx], P[C.wy], ta, 0, 1, 'chest_c1'); if (!this.rec && !this.pale && this.litL < 0.5) { const l = clamp(this.sp.lamp.at(alV), 0, 1.3); this.put('glow', J.core[0] + 1, J.core[1], 0, 0.42 + 1.1 * l * l, clamp(0.35 + 0.65 * l), true); }
    this.lat = -9 * side; this.leg(J.hipN, P, C.nfx, 0); this.lat = 0;
    // the head turns first, by its own face. Facing us, it is in front of both shoulders
    const F = this.F, wide = this.wide, q1 = this.q1, head = () => { const nx = J.nk[0] * q1 * F, g = hf < 0 ? -1 : 1, a = Math.abs(hf); this.F = g; this.q1 = 1; this.lat = 0; this.wide = mix(0.84, 1, a * a); const hx = nx * g + P[C.hx] * a - 6 * (1 - a), hy = J.nk[1] + P[C.hy], ha = P[C.ha] + ta * 0.35, ch = Math.cos(ha), sh = Math.sin(ha), jp = SOCK.jaw, jaw = P[C.jw], ja = ha + jaw, jx = hx + (jp[0] * ch - jp[1] * sh) * this.wide, jy = hy + jp[0] * sh + jp[1] * ch, cj = Math.cos(ja), sj = Math.sin(ja), gold = this.litL >= 0.5 && !this.pale;
      if (jaw > 0.05) this.put('maw', hx, hy, ha + jaw * 0.5); this.stone('jaw', jx, jy, ja, 0.45); this.stone('head', hx, hy, ha, 0.45, 1, 'head_c1'); this.put('eye_' + this.mood, hx, hy, ha); if (gold) this.put('browsad_lit', hx, hy, ha); else this.stone('brow', hx, hy, ha, 9); this.stone('tusk', jx - 1.4 * cj - 2.6 * sj, jy - 1.4 * sj + 2.6 * cj, ja, 9); this.F = F; this.wide = wide; this.q1 = q1; }; if (side < 0.3) head();
    this.lat = -17 * side; this.arm(J.n, P[C.na], 0); this.chain(J.n, alV);
    const pa = ta * 0.7 + clamp(wrap(Math.atan2(J.n.ey - J.n.sy, J.n.ex - J.n.sx) - 1.5) * 0.25, -0.5, 0.5) + this.sh[2].at(alV) * 0.12; if (side > 0.35) { this.lat = 15 * side; this.put('plate', J.plate[0], J.plate[1], pa, 1, false, sst(0.35, 0.8, side)); } this.lat = -15 * side; this.stone('plate', J.plate[0], J.plate[1], pa, 0.14, 1, 'plate_c1', 'plate_c2'); if (side >= 0.3) { this.lat = 0; head(); }
    const ice = clamp(this.sp.ice.at(alV)); if (ice > 0.02) { this.put('ice', J.plate[0] - 2, J.plate[1] - 7, pa - 0.1, ice); this.put('ice', P[C.nx] - 1, P[C.ny] + 12, 0, ice); this.put('ice', P[C.nfx] - 1, P[C.nfy] - 1, 0, ice * 0.8); } this.lat = 0;
  }
  arm(j, turn, far) { const ua = Math.atan2(j.ey - j.sy, j.ex - j.sx) - Math.PI / 2, fa = Math.atan2(j.y - j.ey, j.x - j.ex) - Math.PI / 2; this.far = far; this.stone('upper', j.sx, j.sy, ua, 0.3); this.stone('fist', j.x, j.y, turn, 0.85, 1, far ? null : 'fist_c1', null, this.hot > 0.6); this.stone('fore', j.ex, j.ey, fa, 0.6, 1, far ? null : 'fore_c1', null, this.hot > 0.35); this.far = 0; }
  leg(h, P, i, far) { const fx = P[i], fy = P[i + 1], fr = P[i + 2], c = Math.cos(fr), s = Math.sin(fr), kx = fx + c + 15 * s, ky = fy + s - 15 * c, a = (Math.atan2(ky - h[1], kx - h[0]) - Math.PI / 2) * 0.8; this.far = far; this.stone('foot', fx, fy, fr, 0.75); this.stone('thigh', h[0], h[1], a, 0.5, 1, far ? null : 'thigh_c1'); this.far = 0; }
  chain(j, alV) { let [x, y] = this.cuff(j), a = 0; for (let i = 0; i < 3; i++) { a = this.ch[i].at(alV) * this.F; const nx = x + Math.sin(a) * 4.9, ny = Math.min(-1.4, y + Math.cos(a) * 4.9); this.put(i & 1 ? 'link1' : 'link0', (x + nx) / 2, (y + ny) / 2, Math.atan2(x - nx, ny - y)); x = nx; y = ny; } }
  /* a stone is dark, or lit, or for three ticks after a blow pale all over; never two of them at once, so nothing is ever drawn twice and nothing turns to mud between. The light spreads from the chest: `when` is each stone's turn, 0 to 1 */
  stone(name, x, y, a, when, k = 1, c1, c2, hot) {
    if (this.rec) { const p = this.M.parts[name]; this.rec.push({ n: name, x, y, r: a, k, far: this.far, when }); return; } const on = this.litL * 1.05 > when + 0.02 || hot, p = on && this.M.parts[name + '_lit'];
    this.quad(p || this.M.parts[name], x, y, a, k); const o = OPT; o.alpha = 1; o.add = false; o.tint = this.far && !this.pale ? FAR : undefined; this.R.mesh(TEX, V, Q, 6, o, 1, 1); if (this.pl > 0.02) { o.tint = undefined; o.alpha = this.pl; this.R.mesh(PALE, V, Q, 6, o, 1, 1); o.alpha = 1; } if (on) return;
    for (const n of [c1, c2]) if (n) { const e = CRACK[n], l = sst(e, e + 0.05, this.crack) * (0.86 + 0.14 * Math.sin(this.t * 5 + e * 9)); if (l > 0.02) this.put(n, x, y, a, k, false, l); }
  }
  put(name, x, y, a, k = 1, add = false, alpha = 1) { const p = this.M.parts[name]; if (!p || this.rec) return; this.quad(p, x, y, a, k); const o = OPT; o.alpha = alpha; o.add = add; o.tint = undefined; this.R.mesh(TEX, V, Q, 6, o, 1, 1); }
  // its joint at (x, y) in figure units, turned by a, k times its size -> four corners in the world
  quad(p, x, y, a, k) {
    const S = (p.s || this.S) / k, c = Math.cos(a), s = Math.sin(a), A = this.M.A, B = this.M.B, F = this.F * this.kx, w = this.wide || 1, q1 = this.q1 === undefined ? 1 : this.q1, lat = this.lat || 0, ct = Math.cos(this.turn || 0), st = Math.sin(this.turn || 0), cy = this.cy || 0;
    for (let i = 0; i < 4; i++) { const tx = i & 1 ? p.W : 0, ty = i > 1 ? p.H : 0, dx = (tx - p.ox) / S, dy = (ty - p.oy) / S, j = i * 4, gx = (x * q1 + lat + (dx * c - dy * s) * w) * F, gy = (y + dx * s + dy * c) * this.ky; if (st) { V[j] = this.X + gx * ct - (gy + cy) * st; V[j + 1] = this.Y - cy + gx * st + (gy + cy) * ct; } else { V[j] = this.X + gx; V[j + 1] = this.Y + gy; } V[j + 2] = (p.x + tx) / A; V[j + 3] = (p.y + ty) / B; }
  }
  // a sprite in world units, k = 1 at figure scale
  sprite(name, x, y, k, r = 0, alpha = 1, flip = 1, add) { const p = this.M.parts[name]; if (!p || alpha <= 0.01) return; const S = p.s || this.S, c = Math.cos(r), s = Math.sin(r); for (let i = 0; i < 4; i++) { const tx = i & 1 ? p.W : 0, ty = i > 1 ? p.H : 0, dx = (tx - p.ox) / S * k * K, dy = (ty - p.oy) / S * k * K, j = i * 4; V[j] = x + (dx * c - dy * s) * flip; V[j + 1] = y + dx * s + dy * c; V[j + 2] = (p.x + tx) / this.M.A; V[j + 3] = (p.y + ty) / this.M.B; } OPT.alpha = Math.min(1, alpha); OPT.add = !!add; OPT.tint = undefined; this.R.mesh(TEX, V, Q, 6, OPT, 1, 1); }
  light(name, x, y, k, alpha) { this.sprite(name, x, y, k, 0, alpha, 1, true); }
  loose(al, back) { for (const e of this.fx) { if (!!e.back !== !!back) continue; const k = clamp((e.t - DT + al * DT) / e.d), o = 1 - Math.pow(1 - k, 2.2), z = al - 1; this.sprite(e.n, e.x + (e.vx || 0) * DT * z, e.y + (e.vy || 0) * DT * z, mix(e.s0, e.s1, o), e.r || 0, e.a * (e.add ? 1 - k : sst(1, 0.45, k)), 1, e.add); } }
  // the stones of a dead one. The light leaves them in the order it came, last lit first, and what falls is only black glass
  fall(R, al) {
    const T = mix(this.pEnd, this.endT, al); this.F = this.sF; this.kx = this.ky = K; this.X = this.x; this.Y = this.y; this.wide = this.q1 = 1; this.turn = this.lat = 0; this.litL = 1.1 * sst(0.4, 0.05, T); this.pale = false;
    for (const b of this.bits) { if (b.gone) continue; const r = mix(b.pr, b.r, al), k = b.k * mix(b.ps, b.s, al), p = this.M.parts[b.n], S = this.S / k, mx = (p.W / 2 - p.ox) / S, my = (p.H / 2 - p.oy) / S, c = Math.cos(r), s = Math.sin(r); if (k < 0.03) continue; this.far = b.far; this.stone(b.n, mix(b.px, b.x, al) - mx * c + my * s, mix(b.py, b.y, al) - mx * s - my * c, r, b.when, k); } this.far = 0;
  }
}
const OPT = { alpha: 1, add: false, tint: undefined }, PALE = TEX + '#w';
export { POSE, C };
