// The Glassback Armadillo in play: MONSTERS.beetle. Rigid painted parts on springs. Reads the monster it stands for, never writes to it, never asks the game for a random number.
// Same calls as the nomads: upload(R), reset(S), event(e, S), step(S) at a fixed 60 Hz, draw(R, S, x, y, al, alV, UI).
// S: { m: the monster, foes: [{ x, y, hidden }], calm }. Everything it shows is worked out from m: hp, atkCd, flash, grow, daze, chill, idle, dir, kx, x.
import { Chain } from '../../../chain.js'; import { SNARE, snareAt, blow } from './snare.js';
export const K = 0.74, WEAK_AT = 0.4;                        // figure units to world units; the game's own share of health at which it can be snared
const TAU = Math.PI * 2, DT = 1 / 60, TEX = 'glassback', WHITE = 'glassback.w';
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const lifelike = (t, s) => { const x = Math.sin(t * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x); };        // its own dice

/* ---------- art: one atlas for the whole herd ---------- */
let art = null;
export function loadArt(base = '../art/') {
  if (!art) art = (async () => { const u = f => new URL(base + f, import.meta.url), M = await fetch(u('atlas.json')).then(r => r.json()), img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u('atlas.webp'); }); return makeArt(M, img); })();
  art.catch(() => { art = null; });      // asked for again
  return art;
}
export function makeArt(M, img) {                            // the white copy is for the blink of a blow: Canvas 2D cannot tint while it draws
  const w = document.createElement('canvas'); w.width = M.W >> 1; w.height = M.H >> 1; const g = w.getContext('2d'); g.drawImage(img, 0, 0, w.width, w.height); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, w.width, w.height); return { M, img, white: w, on: new WeakSet() };
}
export async function createFigure(o = {}) { return new Glassback(await loadArt(o.base), o); }

/* ---------- small affine helpers. m = [a, b, c, d, e, f] as in canvas ---------- */
const POOL = Array.from({ length: 24 }, () => new Float64Array(6)); let pi = 0; const fresh = () => POOL[pi = (pi + 1) % 24];
const place = (m, x, y, r = 0, sx = 1, sy = 1, sk = 0) => { const o = fresh(), c = Math.cos(r), s = Math.sin(r), a = c * sx, b = s * sx, p = c * sk * sy - s * sy, q = s * sk * sy + c * sy; o[4] = m[0] * x + m[2] * y + m[4]; o[5] = m[1] * x + m[3] * y + m[5]; o[0] = m[0] * a + m[2] * b; o[1] = m[1] * a + m[3] * b; o[2] = m[0] * p + m[2] * q; o[3] = m[1] * p + m[3] * q; return o; };
const QV = new Float32Array(16), QI = new Uint16Array([0, 1, 2, 0, 2, 3]);      // a quad: top left, top right, bottom right, bottom left
const QI2 = new Uint16Array([0, 1, 3, 0, 3, 2]);                                // the same for a grid: the two lower corners swapped, as Canvas 2D wants them

/* ---------- what moves ---------- */
// one spring: value, speed. Everything soft on it hangs on one of these, so nothing starts or stops dead
class Spring { constructor(f, z, v = 0) { this.w = f * TAU; this.z = z; this.x = this.p = v; this.v = 0; } step(to) { this.p = this.x; for (let i = 0; i < 2; i++) { this.v += (this.w * this.w * (to - this.x) - 2 * this.z * this.w * this.v) * DT / 2; this.x += this.v * DT / 2; } return this.x; } set(v) { this.x = this.p = v; this.v = 0; } at(k) { return this.p + (this.x - this.p) * k; } }
const REACH = 8.4, DUTY = 0.61, CYCLE = 2 * REACH / DUTY;    // a stride in figure units. On the ground a foot goes back exactly as far as the body goes forward, so no foot slides. Long on purpose: under two strides a second, so the lighter tiers, which repaint a walker 15 times a second, still show eight pictures of each
const LEGS = [{ n: 'far0', x: -7, y: -0.9, ph: 0.5, k: 0.87 }, { n: 'far1', x: 7.8, y: -0.9, ph: 0.76, k: 0.87 }, { n: 'leg0', x: -11.6, y: 0, ph: 0, k: 1 }, { n: 'leg1', x: 3.4, y: 0, ph: 0.26, k: 1 }];
const FULL = 0.72, NECK = [12.6, -15.0], MAXP = 30, BALLY = -18.6, BIRTH = 0.42;

export class Glassback {
  constructor(A, o = {}) {
    this.A = A; this.M = A.M; this.t = 0; this.seed = o.seed || 0; this.fx = []; this.end = null; this.gone = false; this.busy = false; this.live = false;
    this.s = { curl: new Spring(6.5, 0.8), rot: new Spring(3.4, 0.4), sq: new Spring(5.4, 0.26), by: new Spring(4, 0.6), bx: new Spring(4.2, 0.46), head: new Spring(3.6, 0.42), hy: new Spring(3.6, 0.5), out: new Spring(5, 0.62, 1), ear: new Spring(4.4, 0.2), earF: new Spring(3.9, 0.2), sand: new Spring(2.1, 0.15), fur: new Spring(3.4, 0.24), wind: new Spring(6, 0.9), roll: new Spring(2.3, 0.34), fill: new Spring(1.2, 1, 1), weak: new Spring(2.2, 0.8), hop: { x: 0, p: 0, v: 0 } };
    this.tail = new Chain({ n: 4, len: 17 * K, taper: 0.34, freq: [4.2, 3.0], damp: 0.24, drag: 0.7, trail: 0.7, inertia: 0.05, couple: 0.55, rest: [-1.2, -1.42, -1.66, -1.95], limit: [-2.7, 2.7] });
    this.feet = LEGS.map(() => ({ x: 0, y: 0, r: 0, px: 0, py: 0, pr: 0 })); this.face = this.pFace = 1; this.phase = 0; this.mood = 'calm'; this.blinkT = 1.5; this.sniff = 0;
  }
  upload(R) { if (this.A.on.has(R)) return; R.texture(TEX, this.A.img); R.texture(WHITE, this.A.white); this.A.on.add(R); }
  reset(S) {
    const m = S.m; this.x = this.px = m.x; this.y = this.py = m.y; this.vx = 0; this.hp = m.hp; this.cd = m.atkCd; this.hurtT = this.bumpT = this.bornT = 9; this.weakT = 0; this.face = this.pFace = m.dir; this.phase = lifelike(m.anim || 0, 1); this.t = (m.anim || 0) % 60; this.fx.length = 0; this.end = null; this.gone = false; this.live = true; this.stayT = 0;
    const s = this.s, soft = m.hp <= m.maxHp * WEAK_AT, hatch = m.grow < 1; for (const k in s) if (s[k].set) s[k].set(0); s.out.set(1); s.fill.set(soft ? 0 : FULL); s.weak.set(soft ? 1 : 0); s.hop.x = s.hop.p = s.hop.v = 0; if (hatch) { s.curl.set(1); this.bornT = 0; } this.roots(1); this.tail.setRest(m.dir); this.tail.place(this.rx, this.ry); this.walk(m, 0, soft); for (const f of this.feet) { f.px = f.x; f.py = f.y; f.pr = f.r; }
  }
  event(e, S) {
    const s = this.s, m = S && S.m, d = Math.sign(this.face) || 1;
    if (e.k === 'teleport') { this.x += e.dx; this.y += e.dy; this.px += e.dx; this.py += e.dy; this.tail.shift(e.dx, e.dy); for (const p of this.fx) { p.x += e.dx; p.y += e.dy; } }
    if (e.k === 'hit') {                                     // a blow: off the ground, into a ball, sand thrown to the far side
      this.hurtT = 0; const w = e.dir || 1; s.sq.v -= 5; s.rot.v += w * d * 5; s.head.v += w * d * 4; s.ear.v -= 9; s.earF.v -= 7; if (e.soft) { s.bx.v += w * d * 60; } else s.hop.v = -78;
      this.chips(e.x === undefined ? this.x - w * 9 : e.x, e.y === undefined ? this.y - 15 : e.y, w, e.soft ? 2 : 3); this.pour(this.x + w * 4, this.y - 16, w, e.first ? 3 : 5);
    }
    if (e.k === 'weak') { this.weakT = 0; const [lx, ly] = this.hole(); s.sq.v -= 4; this.chips(lx, ly, d, 6); this.pour(lx, ly, -d * 0.4, 9); this.add('glint', lx, ly, 0, 0, 0.26, 1.5); }
    if (e.k === 'bite') { const f = (e.side || d) * d; this.bumpT = 0; s.bx.v += 330 * f; s.rot.v += 5.5 * f; s.head.v -= 6 * f; s.sq.v += 4; s.sand.v += d * f * 5; s.hop.v = -34; this.add('glint', this.x + d * f * 21, this.y - 14, 0, 0, 0.2, 1.7); this.add('puff', this.x - d * f * 8, this.y - 2, -d * 40, -12, 0.4, 0.7); }
    if (e.k === 'crumble' || e.k === 'caught') {
      this.end = { k: e.k, t: 0, x: this.x, y: this.y, to: e.to || null, d: e.k === 'caught' ? SNARE.d : 1.15 }; if (e.k === 'crumble') { this.chips(this.x, this.y - 15, 0, 8); this.pour(this.x, this.y - 14, 0, 12); this.add('glint', this.x, this.y - 16, 0, 0, 0.18, 2.4); } else s.hop.x = s.hop.p = s.hop.v = 0;
    }
  }
  /* particles, in world units: chips of glass, grains, dust, a glint */
  add(k, x, y, vx, vy, d, sc) { if (this.calm && k === 'glint') return null; const o = this.fx.length < MAXP ? {} : this.fx.shift(), n = this.nfx = (this.nfx || 0) + 1; o.k = k; o.x = o.px = x; o.y = o.py = y; o.vx = vx; o.vy = vy; o.t = 0; o.d = d; o.s = sc; o.r = lifelike(n, 3) * TAU; o.vr = (lifelike(n, 4) - 0.5) * 18; o.i = n & 3; o.floor = this.y; this.fx.push(o); return o; }
  chips(x, y, w, n) { for (let i = 0; i < n; i++) { const a = lifelike(this.t + i, 5), b = lifelike(this.t + i, 6); this.add('shard', x + (a - 0.5) * 10, y + (b - 0.5) * 10, (w * 0.7 + (a - 0.5) * 1.8) * 105, -70 - b * 130, 0.5 + a * 0.25, 0.5 + b * 0.55); } }
  pour(x, y, w, n) { for (let i = 0; i < n; i++) { const a = lifelike(this.t + i, 7), b = lifelike(this.t + i, 8); this.add('grain', x + (a - 0.5) * 6, y + (b - 0.5) * 6, (w + (a - 0.5) * 1.4) * 80, -30 - b * 110, 0.45 + a * 0.35, 0.55 + b * 0.5); } }
  hole() { const d = Math.sign(this.face) || 1, L = this.M.leak; return [this.x + (L[0] - 1.5) * K * d, this.y + (L[1] - 2) * K]; }           // where the flank is broken, in the world
  roots() { const s = this.s, d = Math.sign(this.face) || 1; this.rx = this.x + (-18.2 + s.bx.x) * K * d; this.ry = this.y + (-9.6 + s.by.x + s.hop.x - s.rot.x * 16) * K; }

  /* one visual step */
  step(S) {
    if (this.gone) return; const m = S.m, s = this.s; if (!this.live) this.reset(S); this.t += DT; this.moveFx(); if (this.end) { this.finish(); return; }
    const calm = S.calm ? 0 : 1; this.calm = !calm;               // reduced motion: no tremor, no white blink, no glints
    /* what has happened since the last look */
    const dx = m.x - this.x; if (Math.abs(dx) > 60 || Math.abs(m.y - this.y) > 60) this.event({ k: 'teleport', dx, dy: m.y - this.y }, S);
    const mv = m.x - this.x; this.px = this.x; this.py = this.y; this.x = m.x; this.y = m.y; const vx = mv / DT, dv = clamp(vx - this.vx, -240, 240); this.vx = vx;
    const soft = m.hp <= m.maxHp * WEAK_AT, dazed = m.daze > 0, cold = m.chill > 0;
    if (m.hp < this.hp - 0.01) { const w = Math.sign(m.kx) || -m.dir, was = this.hp <= m.maxHp * WEAK_AT; this.event({ k: 'hit', dir: w, soft: soft || dazed, first: this.hp >= m.maxHp }, S); if (soft && !was) this.event({ k: 'weak' }, S); } this.hp = m.hp;
    this.hurtT += DT; this.bumpT += DT; this.bornT += DT; this.weakT += DT; if (m.grow < 1) this.bornT = Math.min(this.bornT, m.grow * BIRTH * 0.8);
    /* who is near: it has no plan, only nerves */
    let near = 1e9, side = 0; if (S.foes) for (const f of S.foes) { if (f.hidden || Math.abs(f.y - m.y) > 50) continue; const d = Math.abs(f.x - m.x); if (d < near) { near = d; side = Math.sign(f.x - m.x); } } const ahead = side === m.dir || near < 20, lean = side ? side * m.dir : 1;
    if (this.cd <= 0.05 && m.atkCd > 0.9 && m.atkCd < 1.25 && !dazed && !soft) this.event({ k: 'bite', side }, S); this.cd = m.atkCd;
    const scared = !soft && !dazed && (this.hurtT < 0.46 || (this.bumpT > 0.2 && this.bumpT < 9 && m.atkCd > 0.42) || this.bornT < BIRTH), brace = !soft && !dazed && !scared && m.atkCd <= 0.12 ? sst(78, 34, near) : 0, wary = !soft && !scared && near < 165;
    s.wind.step(brace); const wind = s.wind.x, c0 = s.curl.x;
    /* into the ball fast, out of it slowly, and only the right way up */
    const rolling = scared && Math.abs(vx) >= 26, upright = Math.round((s.roll.x + (rolling ? 0 : Math.sign(vx) * 0.9)) / TAU) * TAU, off = Math.abs(s.roll.x - upright); { const stuck = c0 > 0.86 && off > 0.3 && !soft, peek = !scared && !soft && !dazed && c0 > 0.3 && (this.peekT = c0 > 0.8 ? 0 : (this.peekT || 0) + DT) < 0.3; s.curl.w = (scared ? 7.4 : soft ? 3.2 : 2.3) * TAU; s.curl.z = scared ? 0.86 : 0.7; s.curl.step(scared || stuck ? 1 : peek ? 0.4 : 0); } const curl = s.curl.x; if (scared && c0 < 0.5 && curl >= 0.5) { this.add('puff', this.x, this.y - 2, -30, -8, 0.36, 0.55); }
    if (curl > 0.55) { if (!rolling) s.roll.step(upright); else { s.roll.p = s.roll.x; s.roll.x += mv / (this.M.ball * K); s.roll.v = mv / (this.M.ball * K) / DT; if (Math.abs(vx) > 60 && lifelike(this.t, 9) < 0.3) this.add('puff', this.x, this.y - 2, -vx * 0.2, -16, 0.34, 0.4); } } else { s.roll.p = s.roll.x; s.roll.x = upright + (s.roll.x - upright) * 0.7; s.roll.v = 0; if (curl < 0.3 && Math.abs(s.roll.x - upright) < 0.01) { s.roll.p -= s.roll.x; s.roll.x = 0; } }
    /* up and down: a hop has gravity, a landing has weight */
    { const h = s.hop; h.p = h.x; h.v += 900 * DT; h.x += h.v * DT; if (h.x > 0) { if (h.v > 60) { s.sq.v -= h.v * 0.034; s.sand.v += (lifelike(this.t, 2) - 0.5) * 6; s.ear.v -= h.v * 0.05; if (h.v > 90) this.add('puff', this.x, this.y - 1, 26, -8, 0.32, 0.5); } h.x = 0; h.v = 0; } }
    /* walking: paid for in distance */
    const go = mv * m.dir / K, walk = Math.min(1, Math.abs(vx) / 30) * (1 - clamp(curl * 2)); this.stayT = Math.abs(vx) < 3 ? this.stayT + DT : 0; const shoved = Math.abs(m.kx) > 40; if (!shoved) this.phase += go / (CYCLE * (soft ? 0.72 : 1)); this.gait = (this.gait || 0) + ((shoved ? 0 : walk) - (this.gait || 0)) * 0.24; const g = this.gait; this.walk(m, g, soft);
    const a = this.phase * TAU, breath = Math.sin(this.t * (soft ? 5.2 : 2.3)), limp = s.weak.step(soft ? 1 : 0), step2 = Math.sin(a * 2 + 0.7), drag = soft ? Math.max(0, Math.sin(a + 1.2)) : 0;
    /* targets */
    const dizzy = dazed ? 1 : 0, shake = calm && this.bornT > BIRTH + 0.24 && this.bornT < BIRTH + 0.62 ? Math.sin(this.bornT * 58) * (1 - (this.bornT - BIRTH - 0.24) / 0.38) : 0;     // out of the sand it shakes itself like a wet dog
    s.by.step(g * (step2 * 0.95 - 0.5) + breath * 0.22 * (1 - g) + wind * 2.4 + limp * (2.3 + drag * 1.6 * g) + curl * 2.0); s.bx.step(-3.4 * wind * lean + calm * ((soft ? Math.sin(this.t * 22) * 0.35 : 0) + (cold ? Math.sin(this.t * 41) * 0.45 : 0) + wind * Math.sin(this.t * 74) * 0.55 + shake * 1.1));
    s.rot.v -= dv * m.dir * 0.006 * (1 - curl); s.rot.step(g * (Math.sin(a * 2 - 0.3) * 0.034 + Math.sin(a - 0.4) * 0.02) + wind * 0.11 * lean + limp * (0.07 + 0.03 * Math.sin(this.t * 8)) + dizzy * Math.sin(this.t * 7) * 0.06 + shake * 0.07); s.sq.step(breath * 0.008 * (1 - g) - wind * 0.05 - limp * 0.03);
    const look = wary && ahead ? 1 : 0, idle = m.idle && !wary && !soft && !dazed; if (idle && this.sniff <= 0 && lifelike(Math.floor(this.t * 60), 11) < 0.008) this.sniff = 1.1; this.sniff = Math.max(0, this.sniff - DT); const nose = this.sniff > 0 ? Math.sin(Math.min(1, this.sniff / 0.4) * Math.PI / 2) * Math.min(1, (1.1 - this.sniff) / 0.2) : 0;
    s.head.v += (dv * m.dir * 0.012 + (step2 > 0.92 ? 0.35 : 0) * g) * (1 - curl); s.head.step(-0.02 + g * Math.sin(a * 2 - 1.2) * 0.075 - look * 0.09 + wind * 0.3 + limp * 0.3 + dizzy * Math.sin(this.t * 6) * 0.17 - nose * (0.3 + 0.05 * Math.sin(this.t * 30)) + shake * 0.22 + breath * 0.012); s.hy.step(g * Math.sin(a * 2 - 0.9) * 0.6 - look * 1.6 + wind * 2.4 + limp * 1.5 + dizzy * Math.cos(this.t * 6) * 1.2 - nose * 1.4 + breath * 0.25);
    s.out.step((1 - wind * 0.22) * (1 + look * 0.1 + (this.bumpT < 0.16 ? 0.24 : 0)));
    { const twitch = lifelike(Math.floor(this.t * 3.1), this.seed + 12) > 0.93 && !soft ? 0.5 : 0, e = wind * 0.95 + limp * 1.18 + dizzy * (0.4 + 0.3 * Math.sin(this.t * 6 + 1)) - look * 0.22; s.ear.v += (-dv * m.dir * 0.03 - s.head.v * 0.1); s.earF.v += (-dv * m.dir * 0.026 - s.head.v * 0.09); s.ear.step(e + twitch - g * Math.sin(a * 2) * 0.05); s.earF.step(e * 0.9 + g * Math.sin(a * 2 + 0.6) * 0.05 + limp * 0.1); }
    /* the sand: heavy, always a little late, always wants to lie level */
    s.sand.v -= dv * 0.046; s.sand.step(clamp(-wind * m.dir * 0.2, -0.3, 0.3)); s.sand.x = clamp(s.sand.x, -0.62, 0.62); const hurt = 1 - m.hp / m.maxHp; s.fill.w = (soft ? 0.32 : 1.4) * TAU; s.fill.step(soft ? 0 : FULL - hurt * 0.24);
    s.fur.v -= dv * m.dir * 0.02; s.fur.step(-g * 0.12 + g * Math.sin(a * 2) * 0.07); this.pFace = this.face; { const to = m.dir, d = to - this.face; const was = Math.sign(this.face); this.face += clamp(d, -0.21, 0.21); if (Math.sign(this.face) !== was) { this.roots(); this.tail.setRest(to); this.tail.place(this.rx, this.ry); for (let i = 0; i < 4; i++) this.tail.v[i] = to * -(5 + i * 2); } if (Math.abs(d) > 1.6) { s.hop.v = Math.min(s.hop.v, -22); } }
    /* sand runs out of the broken flank and is left behind as it limps */
    if (soft && s.fill.x > 0.05) { if ((this.leakN = (this.leakN || 0) + 1) % 4 === 0) { const [lx, ly] = this.hole(); this.add('grain', lx + (lifelike(this.t, 1) - 0.5) * 2, this.y - 2, (lifelike(this.t, 2) - 0.5) * 46, -18 - lifelike(this.t, 3) * 30, 0.55, 0.5); } } this.leak = soft ? clamp(this.weakT / 0.12) * sst(0.02, 0.12, s.fill.x) : 0;
    /* face */
    this.blinkT -= DT; if (this.blinkT < -0.11) this.blinkT = 1.3 + lifelike(this.t, 13) * 2.8; let f = 'calm'; if (dazed) f = 'dizzy'; else if (this.hurtT < 0.2 || (this.bumpT > 0.05 && this.bumpT < 0.24) || Math.abs(shake) > 0 && this.bornT < BIRTH + 0.56) f = 'wince'; else if (soft) f = this.blinkT < 0 ? 'blink' : 'limp'; else if (wind > 0.35 || this.bumpT <= 0.05) f = 'brave'; else if (wary) f = 'wary'; else if (nose > 0.3) f = 'blink'; if (f === 'calm' && this.blinkT < 0) f = 'blink'; this.mood = f;
    this.roots(); const T = this.tail; T.setRest(m.dir, i => (soft ? (0.34 - i * 0.02) * m.dir : 0) + Math.sin(this.t * 3.4 - i * 0.8) * 0.05 * (1 - limp) + g * Math.sin(a - i * 0.9) * 0.14 + wind * -0.3 * (i + 1) * 0.5 * m.dir); T.step(this.rx, this.ry, null, null);
    this.soft = soft; this.cold = clamp((m.chill || 0) / 0.35); this.flash = blow(m.flash) * (calm ? 1 : 0.35); this.hurt = hurt; this.busy = scared || curl > 0.03 || wind > 0.06 || this.bumpT < 0.7 || this.bornT < BIRTH + 0.7 || Math.abs(this.face) < 0.99 || this.hurtT < 0.5 || this.weakT < 0.4;
  }
  walk(m, g, soft) { for (let i = 0; i < 4; i++) { const L = LEGS[i], f = this.feet[i], bad = soft && i === 3; f.px = f.x; f.py = f.y; f.pr = f.r; let q = this.phase + L.ph; q -= Math.floor(q); let x, y = 0, r = 0; if (q < DUTY) { x = mix(REACH, -REACH, q / DUTY); r = q > DUTY * 0.8 ? sst(DUTY * 0.8, DUTY, q) * 0.3 : 0; } else { const k = (q - DUTY) / (1 - DUTY); x = mix(-REACH, REACH, k * k * (3 - 2 * k)); y = -Math.sin(k * Math.PI) * (soft ? 1.8 : 4.4); r = Math.sin(k * Math.PI * 1.15 + 0.2) * 0.42; } const a = g * (soft ? (bad ? 0.35 : 0.72) : 1); f.x = x * a; f.y = y * g - (bad ? 1.1 : 0); f.r = r * g + (bad ? 0.3 : 0); } }
  moveFx() { let n = 0; for (const p of this.fx) { p.t += DT; if (p.t >= p.d) continue; p.px = p.x; p.py = p.y; if (p.k === 'puff') { p.vx *= 0.94; p.vy *= 0.94; } else if (p.k !== 'glint') { p.vy += 620 * DT; p.r += p.vr * DT; } p.x += p.vx * DT; p.y += p.vy * DT; if (p.k !== 'puff' && p.k !== 'glint' && p.y > p.floor - 1.2 && p.vy > 0) { p.y = p.floor - 1.2; p.vy *= -0.28; p.vx *= 0.55; p.vr *= 0.4; } this.fx[n++] = p; } this.fx.length = n; }
  /* after the game has let go of it: a short farewell the module owns */
  finish() {
    const e = this.end, s = this.s; e.t += DT; const d = Math.sign(this.face) || 1; if (e.t >= e.d) { if (!this.fx.length || e.t > e.d + 0.3) this.gone = true; }
    if (e.k === 'caught') { s.curl.w = 9 * TAU; s.curl.z = 0.9; s.curl.step(1); s.roll.p = s.roll.x; s.roll.x += (0.05 + e.t * 0.5) * d; s.sq.step(0); s.sand.step(Math.sin(e.t * 20) * 0.3); s.by.step(2); s.bx.step(0); s.rot.step(0); }
    else if (e.t > 0.5 && e.t < 1 && (e.n = (e.n || 0) + 1) % 3 === 0) this.add('grain', e.x + (lifelike(this.t, 1) - 0.5) * 30, e.y - 2, 40 + lifelike(this.t, 2) * 50, -20 - lifelike(this.t, 4) * 26, 0.5, 0.45);
    this.px = this.x; this.py = this.y;
  }

  /* ---------- drawing ---------- */
  put(name, m, alpha = 1, tex = TEX) {                       // one painted part, its origin at m
    const p = this.far && this.M.parts['s_' + name] || this.M.parts[name], S = p.s || this.M.S; this.rect(m, -p.ox / S, -p.oy / S, (p.W - p.ox) / S, (p.H - p.oy) / S, p.x, p.y, p.x + p.W, p.y + p.H, alpha, tex);
  }
  rect(m, x0, y0, x1, y1, u0, v0, u1, v1, alpha, tex) {      // a rectangle of the atlas under an affine: two triangles in WebGL2, one drawImage in Canvas 2D
    const A = this.M, V = QV, a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5]; u0 /= A.W; u1 /= A.W; v0 /= A.H; v1 /= A.H;
    V[0] = a * x0 + c * y0 + e; V[1] = b * x0 + d * y0 + f; V[2] = u0; V[3] = v0; V[4] = a * x1 + c * y0 + e; V[5] = b * x1 + d * y0 + f; V[6] = u1; V[7] = v0; V[8] = a * x0 + c * y1 + e; V[9] = b * x0 + d * y1 + f; V[10] = u0; V[11] = v1; V[12] = a * x1 + c * y1 + e; V[13] = b * x1 + d * y1 + f; V[14] = u1; V[15] = v1;
    OPT.alpha = alpha * this.fade; this.R.mesh(tex, V, QI2, 6, OPT, 1, 1); this.n++; if (this.white > 0.02) { OPT.alpha *= this.white; this.R.mesh(WHITE, V, QI2, 6, OPT, 1, 1); }
  }
  // the sand between two glass walls: columns cut off at the level, then its flat top. No clipping, so it costs the same everywhere
  sand(part, m, level, tilt, alpha) {
    const p = this.far && this.M.parts['s_' + part] || this.M.parts[part], S = p.s || this.M.S, C = p.cols, n = C.length, w = p.W / n, x0 = -p.ox / S; let xa = null, xb = 0, prev = 0;
    for (let i = 0; i < n; i++) { const xm = x0 + (i + 0.5) * w / S, y = level + tilt * xm, d = Math.min(y - C[i][2], C[i][3] - y); if (d > 0 !== prev > 0 && i) { const k = prev / (prev - d), x = xm - (1 - k) * w / S; if (d > 0) xa = x; else xb = x; } if (d > 0) { if (!i) xa = x0 + 0.4; if (i === n - 1) xb = x0 + p.W / S - 0.4; } prev = d; const t = Math.max(y + Math.abs(tilt) * w / S / 2, C[i][0]), b = C[i][1]; if (b - t < 0.1) continue; const l = Math.max(0, i * w - 0.7), r = Math.min(p.W, (i + 1) * w + 0.7); this.rect(m, x0 + l / S, t, x0 + r / S, b + 0.2, p.x + l, p.y + p.oy + t * S, p.x + r, p.y + Math.min(p.H, p.oy + (b + 0.2) * S), alpha, TEX); }
    if (xa === null || xb - xa < 3) return; const k = (xb - xa) / 36, mid = (xa + xb) / 2, q = fresh(); q[0] = m[0] * k + m[2] * tilt * k; q[1] = m[1] * k + m[3] * tilt * k; const h = clamp(k, 0.5, 1); q[2] = m[2] * h; q[3] = m[3] * h; const yy = level + tilt * mid; q[4] = m[0] * mid + m[2] * yy + m[4]; q[5] = m[1] * mid + m[3] * yy + m[5]; this.put('top', q, alpha);
  }
  effects(back, al) { for (const p of this.fx) { if ((p.k === 'puff') !== back) continue; const k = clamp((p.t + al * DT) / p.d), x = mix(p.px, p.x, al), y = mix(p.py, p.y, al); B0[0] = K; B0[3] = K; B0[1] = B0[2] = 0; B0[4] = x; B0[5] = y; if (p.k === 'puff') this.put('puff', place(B0, 0, 0, p.r, p.s * (0.7 + k * 0.9), p.s * (0.6 + k * 0.7)), 0.8 * (1 - k)); else if (p.k === 'glint') { const q = p.s * (0.5 + 0.8 * Math.sqrt(k)); this.put('glint', place(B0, 0, 0, 0.3 + p.r * 0.1, q, q), 1 - k * k); } else this.put(p.k === 'shard' ? 'shard' + p.i : 'grain', place(B0, 0, 0, p.r, p.s, p.s), k > 0.7 ? (1 - k) / 0.3 : 1); } }
  draw(R, S, x, y, al, alV = al, UI) {
    if (!this.live || this.gone) return; this.R = R; this.n = 0; this.white = 0; this.fade = 1; { const px = R.view ? R.view.s : R.k; this.far = UI && UI.set ? UI.set === 'far' : px < (this.far === false ? FAR_PX[0] : FAR_PX[1]); } const s = this.s, ctx = UI || NONE, fx = !(UI && UI.body); if (fx) this.effects(true, alV);
    if (this.end) { if (this.end.k === 'crumble') this.fall(alV); else this.taken(alV); if (fx) this.effects(false, alV); return; }
    const face = mix(this.pFace, this.face, alV), q = Math.abs(face), dir = face < 0 ? -1 : 1, born = clamp(this.bornT / BIRTH);
    const B = fresh(); B[0] = K * dir * mix(0.86, 1, q); B[1] = B[2] = 0; B[3] = K; B[4] = x; B[5] = y; this.white = ctx.noFlash ? 0 : this.flash;
    let up = 1, dy = 0; if (born < 1) { const e = 1 - Math.pow(1 - born, 3); up = mix(0.25, 1, e) + Math.sin(born * Math.PI) * 0.1; dy = mix(16, 0, e) - Math.sin(born * Math.PI) * 9; }
    this.body(B, alV, q, dir, up, dy); this.white = 0;
    if (born < 1 || this.bornT < BIRTH + 0.3) { const k = born < 1 ? Math.sin(Math.min(1, born * 1.5) * Math.PI / 2) : 1 - (this.bornT - BIRTH) / 0.3; this.put('dune', place(B, 0, 1.2, 0, 0.7 + 0.42 * born, 0.95 * k)); }
    if (fx) this.effects(false, alV);
  }
  drawFx(R, alV) { if (!this.fx.length) return; this.R = R; this.n = 0; this.white = 0; this.fade = 1; this.effects(true, alV); this.effects(false, alV); }       // chips, grains and dust alone: they fly further than the sheet a compositor gives the body
  body(B, al, q, dir, up, dy) {
    const s = this.s, curl = s.curl.at(al), c = clamp(curl), limp = s.weak.at(al), sq = s.sq.at(al), rot = s.rot.at(al), bx = s.bx.at(al), by = s.by.at(al) + mix(s.hop.p, s.hop.x, al) + dy, out = clamp(1 - sst(0, 0.62, c) + Math.min(0, curl) * -0.35, 0, 1.4) * s.out.at(al) * sst(0.05, 0.85, q), open = 1 - sst(0.56, 0.68, c), ball = sst(0.42, 0.6, c), fold = sst(0.12, 0.6, c), tilt = s.sand.at(al) * dir, fill = s.fill.at(al);
    const sx = (1 - sq * 0.8) * up, sy = (1 + sq) * up, G = place(B, bx * 0.9, 0, 0, 1, 1), squash = place(B, bx, by, 0, sx * mix(1, 0.92, c), sy), Z = place(squash, -1.5 + rot * 15, -14 + Math.abs(rot) * 0.4, rot, 1, 1), legs = 1 - sst(0.05, 0.5, c), D = place(Z, 3.3 * fold, 14 - 3.2 + 5.2 * (1 - legs), 0, 1 - 0.1 * fold, 1 + 0.11 * fold);     // D: the shell's own axes, feet line at 0
    if (open > 0) {
      for (let i = 0; i < 4; i++) { if (i === 2) this.drawTail(al, out, B, dir, bx, by, up); if (legs <= 0.02) continue; const L = LEGS[i], f = this.feet[i], fx = mix(f.px, f.x, al), fy = mix(f.py, f.y, al), r = mix(f.pr, f.r, al), hip = by - rot * L.x * -1 * 0.6, tall = clamp((13 - hip * 0.8 + fy) / 13, 0.55, 1.2); this.put(L.n, place(G, L.x + fx + bx * 0.1 + limp * (L.x > 0 ? 1.6 : -1.6), L.y + fy + (1 - legs) * -7 + Math.min(0, by) * 0.85, r, L.k * mix(0.7, 1, legs), L.k * tall * mix(0.6, 1, legs), (fx / 13) * 0.75)); }
      if (ball > 0) this.ball(B, al, bx, by, sx, sy, c, dir, tilt, fill, mix(0.76, 1, ball)); const keep = this.fade; this.fade = keep * open;
      this.put('skirt', place(D, 0, 0.6 - c * 4, 0, 1, mix(1, 0.4, c), s.fur.at(al)));
      this.put('back', D); if (out > 0.04) this.head(D, al, out, limp); this.sand('sand', D, mix(-13.2, -28.6, fill), clamp(tilt - rot, -0.6, 0.6), 1);
      if (this.hurt > 0.01) this.put(this.soft ? 'crack2' : 'crack1', D); this.put('glass', D); if (this.cold > 0) this.put('frost', D, this.cold);
      if (out > 0.04) { const e = s.ear.at(al), n = sst(0.5, 0.95, out), [ex, ey, er] = this.crown(al, out, limp); if (n > 0.03) this.put('ear', place(D, ex - 2.8, ey + 1.0, er - 0.42 - e, 0.98 * n, 0.98 * n * (1 - sq * 2))); }
      if (this.leak > 0.02) this.stream(D, B, al); this.fade = keep;
    } else this.ball(B, al, bx, by, sx, sy, c, dir, tilt, fill, 1);
  }
  // the ball. While it opens or shuts it stands whole behind the shell and shrinks away there: two drawings change places without the ground ever showing through either
  ball(B, al, bx, by, sx, sy, c, dir, tilt, fill, k) { const s = this.s, Y = by - 2 * c, W = place(B, bx, Y, 0, sx, sy), O = place(W, 0, BALLY * mix(1.12, 1, clamp((k - 0.76) / 0.24)), 0, k, k), roll = s.roll.at(al) * dir; this.put('ballBack', O); this.sand('ballSand', O, mix(6, -6.5, fill), clamp(tilt, -0.6, 0.6), 1); const T = place(O, 0, 0, roll, 1, 1); this.put('seam', T); if (this.hurt > 0.01) this.put('ballcrack', T); this.put('gloss', O); if (this.cold > 0) this.put('ballfrost', O, this.cold); }
  crown(al, out, limp) { const s = this.s, k = Math.min(1, out), hx = mix(2.5, NECK[0], out), hy = NECK[1] + s.hy.at(al) + limp * 1.4, r = s.head.at(al); const lx = 3.2, ly = -9.6; return [hx + (lx * Math.cos(r) - ly * Math.sin(r)) * k, hy + 2 + (lx * Math.sin(r) + ly * Math.cos(r)) * k, r]; }
  head(D, al, out, limp) {
    const s = this.s, k = mix(0.72, 1, Math.min(1, out)), hx = mix(2.5, NECK[0], out), hy = NECK[1] + s.hy.at(al) + limp * 1.4, r = s.head.at(al), H = place(D, hx, hy + 2, r, k, k), e = s.earF.at(al), n = sst(0.5, 0.95, out);
    if (n > 0.03) this.put('ear', place(H, 7.6, -10.6, 0.24 - e * 0.9, 0.84 * n, 0.84 * n)); this.put('ruff', place(D, hx + 0.8, hy + 1 - limp * 2.6, r * 0.6 + s.fur.at(al) * 0.6, k, k)); this.put('head', H); if (this.mood !== 'calm') this.put('f_' + this.mood, H);
  }
  drawTail(al, out, B, dir, bx, by, up) {
    if (out < 0.05 && this.s.curl.x > 0.5) return; const T = this.tail, P = T.sample(al), x0 = P[0], y0 = P[1], o = Math.min(1, out); for (let i = 3; i >= 0; i--) { const ax = P[i * 2], ay = P[i * 2 + 1], cx = P[i * 2 + 2], cy = P[i * 2 + 3], L = T.L[i], k = L / K / 6.2 * mix(0.5, 1, o), mx = mix(x0, (ax + cx) / 2, o), my = mix(y0, (ay + cy) / 2, o), a = Math.atan2(cy - ay, cx - ax); B1[0] = Math.cos(a) * -K * k; B1[1] = Math.sin(a) * -K * k; B1[2] = Math.sin(a) * K * k * dir * -1; B1[3] = Math.cos(a) * K * k * dir * -1; if (B1[3] < 0) { B1[2] *= -1; B1[3] *= -1; } B1[4] = mx + (this.wx || 0); B1[5] = my; this.put(i === 3 ? 'tip' : 'bead', B1); }
  }
  stream(D, B, al) { const p = this.M.parts.thread, L = this.M.leak, S = this.M.S, px = D[0] * L[0] + D[2] * (L[1] + 1.6) + D[4], py = D[1] * L[0] + D[3] * (L[1] + 1.6) + D[5], len = (B[5] - py) / K; if (len < 2) return; B1[0] = K; B1[1] = B1[2] = 0; B1[3] = K; B1[4] = px; B1[5] = py; const run = ((this.t + al * DT) * 5.5) % 1, h = Math.min(len, 11.9), w = 0.95 * this.leak, half = p.H / 2; this.rect(B1, -w, 0, w, h, p.x, p.y + half * (1 - run), p.x + p.W, p.y + half * (1 - run) + h * S * 0.98, 1, TEX); if (len > h) this.rect(B1, -w, h - 0.1, w, len, p.x, p.y + half * (1 - run), p.x + p.W, p.y + half * (1 - run) + (len - h) * S, 1, TEX); const k = 0.16 + 0.12 * clamp(this.weakT / 2); this.put('dune', place(B1, 0, len + 0.5, 0, k * 1.5, k * 1.5)); }
  fall(al) {                                                 // the glass bursts, what it held drops in a heap, the brass hoop rings down, and the wind takes the rest
    const e = this.end, t = e.t + al * DT, d = Math.sign(this.face) || 1, B = fresh(); B[0] = K * d; B[1] = B[2] = 0; B[3] = K; B[4] = e.x; B[5] = e.y; const sink = sst(0.04, 0.3, t), gone = 1 - sst(0.06, 0.24, t);
    if (t < 0.05) { this.white = blow(0.12); this.body(B, al, 1, d, 1, 0); this.white = 0; return; }
    if (gone > 0.02) { const D = place(B, -1.5, -2.1 * (1 - sink), 0, 1 + sink * 0.25, 1 - sink * 0.86); this.put('skirt', D, gone); const H = 1 - sst(0.03, 0.15, t); if (H > 0.02) { this.mood = 'wince'; this.fade = H; this.head(place(B, -1.5, -2.1 + sink * 5, 0, 1, 1), al, 1, 1); this.fade = 1; } this.sand('sand', D, -28 + sink * 6, 0, 1); }
    const heap = sst(0.05, 0.3, t) * (1 - sst(0.55, 1.1, t)); if (heap > 0.01) this.put('dune', place(B, 0, 1, 0, 0.8 + 0.5 * sst(0.05, 1.1, t), 1.15 * heap), 1 - sst(0.85, 1.1, t));
    const fallT = clamp((t - 0.06) / 0.94), hop = Math.abs(Math.cos(Math.pow(fallT, 0.8) * Math.PI * 2.5)) * Math.pow(1 - fallT, 1.6) * 20, flat = 0.18 + 0.82 * Math.abs(Math.cos(t * 13)) * Math.pow(1 - fallT, 0.7); this.put('hoop', place(B, 14 + fallT * 16, -hop - 11 * flat * 0.74, fallT * 0.4, 0.86, 0.74 * flat), 1 - sst(0.82, 1.05, t));
  }
  taken(al) {                                                // the cast's one snare (snare.js): it rolls up, the net shuts round the ball, and both go out in a star
    const e = this.end, q = snareAt(e.t + al * DT), d = Math.sign(this.face) || 1, cy = e.y + BALLY * K - q.lift; if (e.t >= e.d) return;
    if (q.body > 0.04) { const k = q.body, B = fresh(); B[0] = K * d * k; B[1] = B[2] = 0; B[3] = K * k; B[4] = e.x; B[5] = cy - BALLY * K * k; this.body(B, al, 1, d, 1, 0); }
    B1[0] = B1[3] = K; B1[1] = B1[2] = 0; B1[4] = e.x; B1[5] = cy; const n = SNARE.r.beetle * q.net / (190 / 3 * SNARE.R), turn = q.turn * 0.5; if (n > 0.02) this.put('net', place(B1, 0, 0, turn, n, n), q.alpha); if (q.star > 0.01) { const w = 0.8 + 1.1 * q.star; this.put('catch', place(B1, 0, 0, 0, w, w), q.star * (this.calm ? 0.35 : 1)); }
  }
}
const FAR_PX = [3.1, 4.1];                                   // screen px per world unit. Below the first the cleaner drawing, above the second the full one, and between them whichever is already there: the camera's zoom moves by an eighth, less than this gap, so the drawing never changes during a round. Phones: 1.9 to 2.8
const OPT = { alpha: 1 }, NONE = {}, B0 = new Float64Array(6), B1 = new Float64Array(6);
