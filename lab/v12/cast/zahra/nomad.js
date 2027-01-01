// Zahra in the game. js/ and art/ are copies of lab/zahra (three lines of js/zahra.js differ, see lab/game/a2/tools/sync-zahra.mjs); this file adds what the lab's sandbox has no need for and the arena does:
// the rope, a bomb on her head, the throw, the snare, a dash, frost, being dug in, and a strike of its own for each of the eleven weapons that are not her staff.
// It never edits the lab's pose: it bends the finished channels in pickHead(), the one place the figure passes them on before hair and cloth are hung from them.
import { DT, part, rest, stunned, wield, mantle, turn, glide, GO, alike } from '../lean.js';      // the game: the clock of the figures
import { Zahra, HOLD, K, RUN, createFigure } from './js/zahra.js';      // K: figure units (100 tall) to the arena's
import { C2Renderer } from './js/render.js';
import { quill, still } from '../quill.js'; import { lithe, limbs } from '../lithe.js';
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const px = 0, py = 1, lean = 2, curl = 3, hx = 4, hy = 5, hr = 6, hp = 7, nfx = 8, nfy = 9, nfr = 10, ffx = 11, ffy = 12, ffr = 13, nhx = 14, nhy = 15, fhx = 16, fhy = 17, st = 18, sq = 19, tw = 20, hold = 21, slide = 22, hip = 23;     // the channels of js/zahra.js

// up a rope: she hangs beside it, at arm's length, so it never runs down her face. The far hand is always the high one; hands and feet change over with the distance climbed
const ASIDE = 16.6;
function climbPose(o, ph, up) {
  const s = Math.sin(ph * TAU), c = Math.cos(ph * TAU);
  o[px] = -0.8 - 0.6 * Math.abs(s); o[py] = 0.8 + 1.5 * c * s; o[lean] = -0.05 + 0.05 * s; o[curl] = 0.06; o[hx] = -1.6; o[hy] = 0.2; o[hr] = -0.1 + 0.03 * s; o[hp] = 0.14 + 0.2 * up;
  o[nfx] = 13.4; o[nfy] = -5 - 5.4 * s; o[nfr] = 0.2 + 0.24 * s; o[ffx] = 13.8; o[ffy] = -13 + 5.4 * s; o[ffr] = 0.1 - 0.2 * s;
  o[nhx] = 16.2; o[nhy] = 2.6 - 4.4 * s; o[fhx] = 15.2; o[fhy] = -9 + 4 * s; o[sq] = 1; o[tw] = 0.44 + 0.12 * s; o[hip] = 0.6 * s; o[hold] = 1; o[slide] = 3;
}
// how far a hand goes out along the weapon while it swings, the body's part in it, and for the weapons that thrust instead, how far the arm shoots out
const SWING = {
  hammer: { r: 11, load: 1.35 }, pick: { r: 11, load: 1.15 }, mace: { r: 14.5, load: 1 }, sickle: { r: 14.5, load: 0.8 }, hook: { r: 15, load: 0.8 }, fan: { r: 14, load: 0.7 }, rang: { r: 16.5, load: 1 },
  daggers: { jab: 9.5, load: 0.6 }, rod: { jab: 9, load: 0.6 }, whip: { jab: 11, load: 0.9 }, bow: { jab: -5, load: -0.35 },
};
const END = 1.55;

class Nomad extends lithe(Zahra, { tex: 'zahra', torso: 5, stiff: 1 }) {
  constructor(M, img, env) {
    super(M, img); this.env = env; this.split = true; this.st0 = 1e9; this.rope = this.ropeV = this.off = this.offV = this.pOff = 0; this.ph = 0; this.up = 0; this.jar = this.jarV = 0; this.aim = 0; this.tossT = 9; this.netT = 9; this.dash = this.dashV = 0; this.sk = 9; this.alt = 0; this.stab = 0; this.real = 'staff'; this.T2 = new Float64Array(24); this.hung = false; this.side = null; this.back = this.backV = 0; this.wasBack = false;
    this.x = this.y = this.px = this.py = this.energy = this.ox = this.oy = this.HF = this.HY = this.FA = this.X = this.Y = this.F = this.miss = 0; this.hangs = this.names = this.f = this.rt = this.arcOf = this.climbing = this.R = this.s = this.UI = this.L = this.grip = this.shown = this.starAt = this.force = this.ex = this.dP = this.dev = this.mid = this.wd = this.ab = undefined;      // what is only known later, named here: every figure of a kind then has the same fields in the same order (see chain.js)
  }
  reset(S) { this.st0 = 1e9; this.real = this.weapon; const f = S.f; this.rope = f.onRope ? 1 : 0; this.off = this.pOff = f.onRope ? ASIDE : 0; this.jar = f.bomb ? 1 : 0; if (this.rope > 0.5) this.weapon = 'staff'; super.reset(S);
    for (const t of this.trail) { t.p = []; t.h = null; t.old = 0; } this.fx.length = 0; this.arcOf = null; this.strikeK = this.sk = this.tossT = this.netT = this.landT = this.jumpT = 9; this.spin = this.pSpin = this.bank = this.pBank = 0; for (const k in this.w) { this.w[k] = k === 'idle' ? 1 : 0; this.wv[k] = 0; } }      // nothing of what went on before, wherever that was
  event(e, S) {
    if (e.k === 'throw') { this.tossT = 0; return; } if (e.k === 'snare') { this.netT = 0; return; }
    if (e.k === 'strike' && HOLD[this.weapon].kind !== 'plant') { this.sk = 0; this.side = null; this.alt = S.f.stabAlt; return; }
    super.event(e, S); if (e.k === 'teleport' || e.k === 'hurt') this.fx.pop();      // the arena has flashes of its own for these
  }
  step(S) {
    const f = S.f, rope = !!f.onRope, x = f.x; this.real = this.weapon; this.f = f;
    glide(this.rope, this.ropeV, rope ? 1 : 0, rope ? 34 : 30); this.rope = GO.x; this.ropeV = GO.v; this.pOff = this.off; glide(this.off, this.offV, rope ? ASIDE : 0, 26); this.off = GO.x; this.offV = GO.v; glide(this.jar, this.jarV, f.bomb && f.stun <= 0 ? 1 : 0, 22); this.jar = GO.x; this.jarV = GO.v; glide(this.dash, this.dashV, f.dashT > 0 ? 1 : 0, 70); this.dash = GO.x; this.dashV = GO.v;
    if (rope) { const dy = f.y - this.y, m = Math.abs(dy) < 30 ? dy : 0; this.ph += Math.abs(m) / (59.5 * K); this.up += (clamp(-m / 2.4, -1, 1) - this.up) * part(0.2); } else this.up *= rest(0.8);
    this.aim = f.bomb && f.aimT > 0 ? 1 - f.aimT / (f.aimLen || 0.26) : 0; this.tossT += DT; this.netT += DT; this.sk += DT / Math.max(0.1, f.swingDur || 0.18);
    this.climbing = this.rope > 0.35; if (this.climbing) this.weapon = 'staff';                                                     // both hands are busy: whatever she carries goes on her back, and the arms are free of any hold
    this.force = f.stun > 0 ? null : this.sk < 1.2 || this.aim > 0 || this.tossT < 0.2 ? 'focus' : null;
    // rivals often give ground with their eyes on whoever they back away from. The lab knows no such thing and would hold the wide stance of a turn while the floor slides by: here her stride runs backwards instead, and she leans away
    const vx = f.vx, back = f.grounded && !rope && f.stun <= 0 && !f.turning && vx * f.dir < -40; glide(this.back, this.backV, back ? 1 : 0, 30); this.back = GO.x; this.backV = GO.v; if (back !== this.wasBack) { this.pvx = -this.pvx; this.wasBack = back; } if (back) { f.vx = -vx; this.phase -= 2 * Math.abs(vx) * DT / (RUN.len * K); if (this.phase < 1) this.phase += 8; }
    f.x = x - this.off * K * this.face; super.step(S); f.x = x; f.vx = vx; this.weapon = this.real;
  }
  blow(t, ...a) { if (!this.env.thrift()) { super.blow(t, ...a); return; } if (t.h) { t.p.length = 0; t.h = null; t.al = t.old = 0; } }      // on the lightest tier nobody sees these ribbons: they are not worked out either
  pickHead(P) { this.bend(P); const f = this.f, k = HOLD[this.real].kind; stunned(P, f, this.w, this.t); wield(this, P, (k === 'one' || k === 'dual') && this.sk >= END && !this.climbing); super.pickHead(P); }
  bend(P) {
    const f = this.f, H = HOLD[this.real], plant = H.kind === 'plant'; if (this.back > 0.01) { const k = clamp(this.back); P[lean] -= 0.36 * k; P[hr] += 0.16 * k; P[px] -= 1.6 * k; }
    if (this.dash > 0.02 && !this.climbing) { const k = clamp(this.dash), q = [[lean, 0.72], [curl, -0.24], [hp, 0.24], [px, 5], [py, 3], [nfx, -15], [nfy, -8], [nfr, 1.05], [ffx, -7], [ffy, -3], [ffr, 0.7]]; for (const [i, v] of q) P[i] = mix(P[i], v, k * 0.85); if (plant) { P[nhx] = mix(P[nhx], -15, k); P[nhy] = mix(P[nhy], 1, k); } }
    if (this.sk < END && !plant && !this.climbing) this.swingArm(P, this.sk, H);
    // a bomb rides on her head like a water jar: she stands straighter under it, sinks a little, and the arm that holds nothing goes out for balance
    const jar = clamp(this.jar), aim = this.aim; if (jar > 0.01) {
      P[py] += 2.6 * jar + 1.5 * aim; P[hr] = mix(P[hr], -P[lean] * 0.32, 0.8 * jar) - 0.1 * aim; P[hp] = mix(P[hp], 0.05, 0.6 * jar); P[lean] = mix(P[lean], P[lean] * 0.6 - 0.05, jar) - 0.24 * aim; P[curl] *= 1 - 0.6 * jar; P[px] -= 2.4 * aim;
      if (!this.climbing) { const wob = Math.sin(this.t * 4.3) * 0.7; if (plant) { P[nhx] = mix(P[nhx], mix(-15.5, -12, aim), jar); P[nhy] = mix(P[nhy], mix(4.2, -9, aim) + wob, jar); } else if (H.kind === 'one') { P[fhx] = mix(P[fhx], mix(16, 17, aim), jar); P[fhy] = mix(P[fhy], mix(4, -3, aim) + wob, jar); } }
    }
    this.fling(P, this.tossT / 0.32, 1, plant, H); this.fling(P, this.netT / 0.26, 0.6, plant, H);
    if (this.rope > 0.002) { const T = this.T2, k = clamp(this.rope); T.set(P); climbPose(T, this.ph, this.up); mantle(T, f, 1); for (let i = 0; i < 24; i++) if (i !== st) P[i] = mix(P[i], T[i], k); }
  }
  // the end of a throw: the bomb, or the net, has left on the tick the game says; the arm that is free follows it through
  fling(P, k, size, plant, H) {
    if (k >= 1 || this.climbing) return; const a = sst(0, 0.3, k), out = (1 - sst(0.55, 1, k)) * (0.35 + 0.65 * sst(0, 0.12, k)), an = mix(-2.5, 1.92, a), r = 18, x = Math.sin(an) * r, y = -Math.cos(an) * r;
    if (plant) { P[nhx] = mix(P[nhx], x, out); P[nhy] = mix(P[nhy], y, out); } else if (H.kind === 'one' || H.kind === 'dual') { P[fhx] = mix(P[fhx], x, out); P[fhy] = mix(P[fhy], y, out); }
    P[lean] += 0.36 * out * a * size; P[px] += 4 * out * a * size; P[py] += 2.4 * out * a * size; P[tw] += 0.6 * out * (1.5 * a - 0.5) * size; if (plant) P[slide] -= 4.5 * out * a * size;
  }
  // a strike with any weapon but the staff. The game says where the weapon points (weaponAngle: pulled back, a fast arc, past the end and home); her arm goes out along it and her weight follows
  swingArm(P, k, H) {
    const W = SWING[this.real] || SWING.mace, e = Math.min(1, k), a = this.env.weaponAngle(this.real, Math.min(e, 0.62)), g = sst(-0.05, 0.12, k) * (1 - sst(0.72, 1.44, k)), wind = sst(0, 0.16, k) * (1 - sst(0.2, 0.36, k)), go = sst(0.2, 0.48, k) * (1 - sst(0.9, END, k)), L = W.load;
    const legs = this.w.idle > 0.6;
    P[lean] += (-0.24 * wind + 0.36 * go) * L; P[px] += (-2.6 * wind + 5 * go) * L; P[tw] += (-0.42 * wind + 0.4 * go) * L; P[hr] -= (-0.1 * wind + 0.14 * go) * L; if (this.f.grounded) P[py] += (0.8 * wind + 3.6 * go) * Math.abs(L);
    if (legs) { P[nfx] -= 4.5 * go * L; P[ffx] += 5 * go * L; P[ffy] -= 2.4 * wind; }
    if (W.jab !== undefined) {      // thrust, shot, crack: out and back
      const th = this.env.weaponThrust(e), arm = th * W.jab, far = this.real === 'daggers' && !this.alt; const X = far ? fhx : nhx, Y = far ? fhy : nhy;
      if (this.real === 'whip') { const u = sst(0.18, 0.4, k), an = mix(-2.35, -4.78, u), r = 15.5; P[X] = mix(P[X], Math.sin(an) * r, g); P[Y] = mix(P[Y], -Math.cos(an) * r, g); } else { P[X] += arm * g; P[Y] = mix(P[Y], this.real === 'bow' ? P[Y] : 4.5, g * clamp(Math.abs(th))); }
      this.turn(P, a + Math.PI / 2, g); return;
    }
    const x = Math.cos(a) * W.r, y = Math.sin(a) * W.r + 1.5; P[nhx] = mix(P[nhx], x, g); P[nhy] = mix(P[nhy], y, g); this.turn(P, a + Math.PI / 2, g);
    if (H.kind === 'one') { P[fhx] = mix(P[fhx], 8 - 12 * go, g * 0.8); P[fhy] = mix(P[fhy], 10 - 3 * wind, g * 0.8); }      // the other arm swings against it
  }
  // which way round is the short one is settled as the swing begins and again only while the pose does not show: when a jump turned the pose under a swing that was ending, the short way changed sides and the hook leapt across (found by Odo's joins.mjs)
  turn(P, to, k) { if (this.side === null || k > 0.98) this.side = Math.round((P[st] - to) / TAU); P[st] = mix(P[st], to + this.side * TAU, k); }
  /* ---------- drawing ---------- */
  draw(R, S, x, y, al, alV) {
    const f = S.f; this.f = f; this.ox = x; this.oy = y; this.arcOf = null; this.weapon = this.climbing ? 'staff' : this.real; const jump = this.pP[st] - this.P[st]; if (Math.abs(jump) > 2.6) this.pP[st] = this.P[st];      // from one strike straight into the next the angle starts again: never drawn halfway
    try { super.draw(R, S, x - mix(this.pOff, this.off, alV) * K * mix(this.pFace, this.face, alV), y, al, alV); } finally { this.weapon = this.real; }
  }
  cloth(name, B, F) { if (this.climbing) { this.hung = true; const s = this.s, u = sst(0.35, 0.96, this.rope), x = mix(this.grip[0], s.cx - 4.5, u), y = mix(this.grip[1], s.cy + 3, u), a0 = this.grip[2], a = mix(a0 - TAU * Math.round((a0 + 0.95) / TAU), -0.95, u); if (HOLD[this.real].kind === 'plant') super.staff(x, y, a, 0, -13 * u, 1); else if (!(this.real === 'rang' && this.f.rangOut)) this.held(HOLD[this.real], x + u, y + 4 * u, a); this.hung = false; } super.cloth(name, B, F); }      // on the rope the weapon hangs across her back: under the cape, and out over the shoulder
  staff(...a) { if (!this.climbing) super.staff(...a); }
  hand(side, j, name) { super.hand(side, j, this.climbing ? 'hand_grip' : (this.tossT < 0.24 || this.netT < 0.2 || this.jar > 0.5) && name === 'hand_open' ? 'hand_fan' : side === 'n' && HOLD[this.weapon].kind === 'plant' && (this.jar > 0.5 || this.tossT < 0.24 || this.netT < 0.2) && this.sk > 1 && this.strikeK > 1.4 ? 'hand_fan' : name); }
  // the weapons are the game's own drawings, painted by the game at her hand: their grip at the origin, pointing along +x
  head(P, s, alV) { const H = HOLD[this.real]; if (!this.climbing && this.sk < END && (H.kind === 'one' || H.kind === 'two') && (Math.cos(this.grip[2]) > 0.2 || this.grip[1] < s.ny - 4 || this.sk < 0.5 && Math.sin(this.grip[2]) < -0.3)) { this.held(H, ...this.grip); this.done = true; } super.head(P, s, alV); }      // swung up high, a weapon goes behind her head and not across her face
  held(H, gx, gy, a, second) {
    if (this.done) { this.done = false; return; } const id = this.real, f = this.f; if (this.climbing && !this.hung) return; if (id === 'rang' && f.rangOut) return; const s = this.s, R = this.R, c = R.c, v = R.off, dir = this.F < 0 ? -1 : 1, hit = this.sk < 1.02 && f.swingT > 0 && !this.hung, dual = H.kind === 'dual', mine = !dual || (!!second === !this.alt), e = hit && mine ? clamp(1 - f.swingT / (f.swingDur || 0.14)) : -1;
    c.save(); c.setTransform(v.s, 0, 0, v.s, v.x, v.y); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.translate(this.X + gx * this.F * s.kx, this.Y + gy * s.ky); c.scale(dir * (this.hung ? 1 : this.FA || 1), 1); c.rotate(a - Math.PI / 2 - this.env.weaponTilt(id, e));
    this.env.weapon(c, id, e, dual ? 2 : f.stabAlt, this.t); c.restore();
  }
  // the arc of her staff is light, not body: with the wind, it goes on the arena, where no veil of night is laid over it
  arc(R, ...a) { if (this.split) this.arcOf = a; else super.arc(R, ...a); }
  ribbons(R, front) { if (!this.split) super.ribbons(R, front); }
  effects(R, al) { if (!this.split) super.effects(R, al); }
  // her wind and the dust of a landing, on the arena itself. The ribbons are two filled shapes each, wide and blue, thin and pale: the lab's texture, cut into bands, showed its cuts
  air(R, over, al) {
    const c = R.c, v = R.off, f = this.f, E = (this.energy || 0) * (this.climbing ? 0.25 : 1); c.setTransform(v.s, 0, 0, v.s, v.x, v.y); c.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 2; i++) { const t = this.trail[i], q = t.p, n = q.length, e = E * (t.al || 0); if (n < 6 || e < 0.05) continue; let a = 0; while (a < n - 1) { const s = q[a][2] >= 0; let b = a; while (b < n - 1 && q[b][2] >= 0 === s) b++; if ((s && !i && this.airT <= 0 && this.landT > 0.42) === !!over && b - a > 1) { this.wisp2(c, q, a, b, n, i ? 2.1 : 2.7, 'rgb(84,170,246)', 0.62 * e); if (!this.env.slow()) this.wisp2(c, q, a, b, n, i ? 0.8 : 1.05, 'rgb(222,243,255)', 0.8 * e); } a = Math.max(b, a + 1); } }
    if (over) for (const e of this.fx) if (e.k === 'puff') {      // a take-off or a landing throws up two little curls of wind
      const k = clamp((e.t + al * DT) / e.d), o = 1 - Math.pow(1 - k, 2.4); c.globalAlpha = (1 - k) * 0.85; c.fillStyle = 'rgb(168,220,252)';
      for (let s = -1; s <= 1; s += 2) { c.beginPath(); for (let side = 1; side >= -1; side -= 2) for (let j = 0; j <= 8; j++) { const u = (side > 0 ? j : 8 - j) / 8, x = e.x + s * (6 + (16 + 26 * o) * u) * e.s, y = e.y - Math.sin(u * 2.6) * 11 * o * e.s - 1.5 + side * 2.4 * (1 - k) * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.1)); if (side > 0 && !j) c.moveTo(x, y); else c.lineTo(x, y); } c.closePath(); c.fill(); } }
    c.globalAlpha = 1;
    if (over && this.arcOf && this.strikeK < 1.25) { const X = this.X, Y = this.Y; this.R = R; this.X += f.x - this.ox; this.Y += f.y - this.oy; super.arc(R, ...this.arcOf); this.X = X; this.Y = Y; }
  }
  wisp2(c, q, a, b, n, w, col, al) {
    c.beginPath(); for (let side = 1; side >= -1; side -= 2) for (let k = 0; k <= b - a; k += k + 2 > b - a && k < b - a ? b - a - k : 2) { const i = side > 0 ? a + k : b - k, p = q[Math.max(0, i - 1)], r = q[Math.min(n - 1, i + 1)], dx = r[0] - p[0], dy = r[1] - p[1], d = Math.sqrt(dx * dx + dy * dy) || 1, h = side * w * Math.sin(Math.PI * Math.min(1, i / (n - 1) * 0.94 + 0.03)); const x = q[i][0] - dy / d * h, y = q[i][1] + dx / d * h; if (side > 0 && !k) c.moveTo(x, y); else c.lineTo(x, y); }
    c.closePath(); c.globalAlpha = al; c.fillStyle = col; c.fill();
  }
  // where things are in the picture painted last, from the feet
  spot(what) {
    const s = this.s; if (!s) return null; const c = Math.cos(s.ha), q = Math.sin(s.ha), aim = this.aim, a = what === 'bomb' ? -1 - 5 * aim : 0, b = what === 'bomb' ? -42.5 - 7 * aim + Math.sin(this.t * 9) * 0.8 : what === 'crown' ? -51 : -22, y = (s.hy + a * q + b * c) * s.ky;
    return [this.X - this.ox + (s.hx + a * c - b * q) * this.F * s.kx, what === 'bomb' ? Math.max(-94, y) : y, s.ha * (this.F < 0 ? -1 : 1)];      // it sits in her hair, not on top of it, and never rises past -94: light.js gives a rival 128 units above his feet, spark and all
  }
  // both hands and both feet in the picture painted last, from the feet: the pads of the Gecko Soles are drawn there
  grips() { const s = this.s, J = this.J, L = this.L; if (!s || !L) return null; const at = (h, r) => { const a = Math.atan2(h.y - h.jy, h.x - h.jx); return [this.X - this.ox + (h.x + (r ? Math.cos(a) * r : 1.5)) * this.F * s.kx, (h.y + (r ? Math.sin(a) * r : 2.6)) * s.ky]; }; return [at(J.n, 3.2), at(J.f, 3.2), at(L.n, 0), at(L.f, 0)]; }
  // dug in: the end of her braid, with its gold band, is all that sticks out of the sand
  tip(R, t) { const p = this.M.parts.braid, A = this.M.A, w = p.W / this.S * K, y0 = p.H * 0.70, h = (p.H - y0) / this.S * K, a = Math.sin(t * 9) * 0.22 - 0.35, c = Math.cos(a), q = Math.sin(a), V = new Float32Array(16), I = new Uint16Array([0, 1, 3, 0, 3, 2]); [[-w / 2, -8, 0, y0], [w / 2, -8, p.W, y0], [-w / 2, -h - 8, 0, p.H], [w / 2, -h - 8, p.W, p.H]].forEach(([x, y, u, v], i) => V.set([x * c - y * q, x * q + y * c, (p.x + u) / A, (p.y + v) / A], i * 4)); R.mesh('zahra', V, I, 6, undefined, 1, 1); }
}

export async function load(env) {
  const Z = await createFigure(undefined, env.scale() < 2.6 ? 'atlas-half.webp' : 'atlas.webp'), R = new (quill(C2Renderer))(document.createElement('canvas')); await env.quiet(); await turn(); alike(Z.M); Z.upload(R);
  // the painting at full size is only for a figure five times as large as the arena ever shows one: let the browser have those 16 MB back. On a phone the half-size copies are never reached either
  const T = R.tex.zahra; if (T && T.lv && T.lv.length > 2) { limbs(R, 'zahra', Z.M, env); T.lv[0] = T.lv[1]; if (env.scale() < 2.6) { T.lv[0] = T.lv[1] = T.lv[2]; if (T.sh) T.sh[1] = T.sh[2]; } }
  await still(R);
  Z.img = null;      // the painting itself, 16 MB unpacked: nobody asks for it again
  const face = new Image(); face.src = new URL('./art/face.webp', import.meta.url); face.decode().catch(() => {});      // head and shoulders of the portrait (lab/zahra/art/zahra-portrait.webp), for the podium
  return { R, make: () => new Nomad(Z.M, null, env), get face() { return face.naturalWidth ? face : null; } };
}
