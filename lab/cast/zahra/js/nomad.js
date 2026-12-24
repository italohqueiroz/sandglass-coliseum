// Zahra for the game: the approved figure (js/zahra.js, made from lab/zahra by tools/open-zahra.py, never edited by hand) plus the two things the game asks of a nomad and her lab never did: climb a rope and carry a bomb.
// Nothing here runs until f.onRope or f.bomb is set: until then she draws pixel for pixel as approved (judge/tools/same-zahra.mjs). Her paintings are the approved atlas, byte for byte.
// Reads f.onRope, f.bomb, f.aimT / f.aimLen; expects the event { k: 'throw' }. After each draw FIG.bombAt = [x, y, tilt, heat] says where the bomb rides, the same as for the other three (heat 1, or 2 in the wind-up); null when she has none.
import { Zahra, HOLD, loadFigure, K, TAU, clamp, mix, sst, C } from './zahra.js';
export { HOLD } from './zahra.js';
export const createFigure = () => loadFigure(ZahraNomad, '../art/', 'zahra');
const N = 24, DT = 1 / 60, BESIDE = -16.4, STRIKE_END = 1.66;       // BESIDE: she hangs behind the rope, so it never runs down her face (figure units)
const crit = (o, x, v, to, om) => { o[v] += ((to - o[x]) * om * om - 2 * om * o[v]) * DT; o[x] += o[v] * DT; if (Math.abs(o[x] - to) < 1e-4 && Math.abs(o[v]) < 1e-3) { o[x] = to; o[v] = 0; } };
// up a rope, hand over hand with a straight back; the boots pinch it below. ph is paid for in height climbed, one cycle is two pulls
function climb(ph, up) { const s = Math.sin(ph * TAU), c = Math.cos(ph * TAU); return [-0.8 * Math.abs(s), 1.0 + 1.7 * c * s, 0.015 + 0.045 * s, 0.02, -1.4, 0.2, -0.1 + 0.03 * s, 0.13 + 0.12 * up, 12.2, -10 - 5 * s, 0.05 + 0.2 * s, 12.8, -10 + 5 * s, 0.05 - 0.2 * s, 16.6, 3.2 - 4.6 * s, 16.0, -8 + 4.2 * s, -0.6, 1, 0.42 + 0.12 * s, 1, 8, 0.6 * s]; }

export class ZahraNomad extends Zahra {
  constructor(M, img, tx = 'zahra') { super(M, img, tx); this.still(false); }
  still(rope) { this.cl = rope ? 1 : 0; this.off = this.pOff = rope ? BESIDE : 0; this.clV = this.offV = this.bm = this.bmV = 0; this.cp = 0.12; this.cu = 0; this.aim = this.pAim = 0; this.throwK = 9; this.wasY = undefined; this.bombAt = null; this.sl = this.hb = 0; this.drawing = this.away = false; }
  reset(S) { this.still(!!S.f.onRope); super.reset(S); }
  event(e, S) { if (e.k === 'throw') { this.throwK = 0; return; } if (e.k === 'blast') return; super.event(e, S); }
  step(S) {
    const f = S.f, rope = !!f.onRope, bomb = !!f.bomb && f.stun <= 0; this.pOff = this.off; this.pAim = this.aim; this.throwK += DT / 0.36;
    if (rope) { const d = this.wasY === undefined ? 0 : f.y - this.wasY, m = Math.abs(d) < 30 ? Math.abs(d) : 0; this.cp += m / 46; this.cu += (clamp(-d / 2.4, -1, 1) - this.cu) * 0.2; } else this.cu = 0; this.wasY = f.y;
    if (rope || this.cl || this.clV) { crit(this, 'cl', 'clV', rope ? 1 : 0, 26); crit(this, 'off', 'offV', rope ? BESIDE : 0, 24); } if (bomb && !rope || this.bm || this.bmV) crit(this, 'bm', 'bmV', bomb && !rope ? 1 : 0, bomb ? 22 : 34);
    this.aim = bomb && f.aimT > 0 ? 1 - f.aimT / (f.aimLen || 0.26) : 0; const keep = this.force; if (!keep) this.force = f.stun > 0 ? null : rope ? 'smile' : this.aim > 0 || this.throwK < 0.7 ? 'focus' : bomb && f.grounded && Math.abs(f.vx) < 10 ? 'scorn' : null;       // a bomb on her head, and she looks down on you
    super.step(S); this.force = keep;
  }
  // her step asks for the head once the pose is settled and before hair and cloth are solved: the moment to lay the climb and the bomb over it
  pickHead(P) {
    const c = sst(0, 1, this.cl); if (c > 0.001) { const v = climb(this.cp, this.cu); for (let i = 0; i < N; i++) P[i] = mix(P[i], v[i], c); }
    const k = this.strikeK, free = k < STRIKE_END ? 1 - sst(-0.04, 0.16, k) * (1 - sst(1.1, STRIKE_END, k)) : 1, b = clamp(this.bm) * (1 - c) * free, u = this.aim, t = this.throwK, h = t < 1 ? sst(0, 0.2, t) * (1 - sst(0.42, 1, t)) : 0; this.hb = Math.max(b, h);
    if (b > 0.001) { P[C.nhx] = mix(P[C.nhx], -11.8 - 1.2 * u, b); P[C.nhy] = mix(P[C.nhy], -14.2 - 1.8 * u, b); P[C.tw] = mix(P[C.tw], 0.12, 0.6 * b); P[C.lean] += (-0.05 - 0.2 * u) * b; P[C.px] += -2.4 * u * b; P[C.py] += (0.8 + 3.4 * u) * b; P[C.hr] = mix(P[C.hr], 0.03 - 0.1 * u, 0.75 * b); P[C.hp] = mix(P[C.hp], 0, 0.7 * b); P[C.hy] *= 1 - 0.6 * b; }        // one hand steadies it, the other keeps the staff; her head is carried level, like a jar
    if (h > 0.001) { P[C.nhx] = mix(P[C.nhx], 17.4, h); P[C.nhy] = mix(P[C.nhy], -1.5, h); P[C.lean] += 0.34 * h; P[C.px] += 5 * h; P[C.py] += 3 * h; P[C.tw] = mix(P[C.tw], 0.6, h); }
    super.pickHead(P);
  }
  roots(P, x, y, dir, face) { return super.roots(P, this.drawing || !this.off ? x : x + this.off * face * K, y, dir, face); }
  hitters(f, d) { return super.hitters(this.off ? { x: f.x + this.off * d * K, y: f.y } : f, d); }
  draw(R, S, x, y, al, alV, UI) {
    const f = S.f, off = mix(this.pOff, this.off, alV); this.sl = sst(0, 1, this.cl); const w = this.weapon; this.away = HOLD[w].kind !== 'plant' && (this.sl > 0.12 || this.hb > 0.12); if (this.away) this.weapon = 'mace';       // a two-handed weapon calls the far hand to its shaft: put away, it must not. A one-handed hold leaves both arms to the rope and the bomb, and held() draws nothing
    this.drawing = true; super.draw(R, S, off ? x + off * mix(this.pFace, this.face, alV) * K : x, y, al, alV, UI); this.drawing = false; this.weapon = w;
    if (!f.bomb) { this.bombAt = null; return; } const s = this.s, u = mix(this.pAim, this.aim, alV), g = this.F < 0 ? -1 : 1, a = 0.6 - 4.5 * u, b = -54.8 - 3.5 * u + Math.sin(this.t * 9) * 0.35, c = Math.cos(s.ha), q = Math.sin(s.ha); this.bombAt = [this.X + (s.hx + a * c - b * q) * this.F * s.kx, this.Y + (s.hy + a * q + b * c) * s.ky, g * (s.ha + 0.08 - 0.5 * u), u > 0 ? 2 : 1];
  }
  // on a rope the staff goes on her back, its head over the shoulder, and both hands close on the rope
  staff(gx, gy, a, w, slide = 0, FA = this.FA) { const l = this.sl; if (l > 0.001) { const s = this.s; a -= TAU * Math.round(a / TAU); gx = mix(gx, s.cx - 4.5, l); gy = mix(gy, s.cy + 4, l); a = mix(a, -0.58, l); slide = mix(slide, -3, l); w *= 1 - l; FA = mix(FA, 1, l); } super.staff(gx, gy, a, w, slide, FA); }
  hand(side, j, name) { if (this.sl > 0.5) name = 'hand_grip'; else if (side === 'n' && this.hb > 0.4) name = 'hand_fan'; super.hand(side, j, name); }
  held(H, gx, gy, a, second) { if (!this.away) super.held(H, gx, gy, a, second); }      // any other weapon is put away while both hands are busy
}
