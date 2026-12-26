// Odo in the game. js/ and art/ are copies of lab/cast/odo (five lines of js/odo.js differ, see lab/integrate/odo/tools/sync-odo.mjs); this file adds what the arena asks for and the lab's sandbox does not:
// the snare, a dash, giving ground, frost, being dug in, a bomb and a throw while a weapon is in his near hand, whatever he carries slung on his back up a rope, and a strike for each of the eleven weapons that are not his mallet.
// Rope, bomb, wind-up and throw with the mallet are the lab's own. The pose is never edited there: the finished channels are bent in pickHead(), the one place the figure passes them on before hair and cloth are hung from them.
import { DT, stunned, wield, turn, glide, GO, alike } from '../lean.js';      // the game: the clock of the figures
import { Odo, HOLD, K, WIDE, RUN, createFigure } from './js/odo.js';      // K: figure units (100 tall) to the arena's
import { C2Renderer } from './js/render.js';
import { quill, still } from '../quill.js'; import { lithe, limbs } from '../lithe.js';
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const px = 0, py = 1, lean = 2, curl = 3, hr = 6, hp = 7, nfx = 8, nfy = 9, nfr = 10, ffx = 11, ffy = 12, ffr = 13, nhx = 14, nhy = 15, fhx = 16, fhy = 17, st = 18, tw = 20;     // the channels of js/odo.js

// how far a hand goes out along the weapon while it swings, the body's part in it, and for the weapons that thrust instead, how far the arm shoots out. He is slower and heavier than Zahra: less arm, more belly
const SWING = {
  staff: { spin: 5, load: 0.9 }, pick: { r: 11, load: 1.2 }, mace: { r: 14, load: 1.05 }, sickle: { r: 14.5, load: 0.8 }, hook: { r: 14.5, load: 0.85 }, fan: { r: 14, load: 0.7 }, rang: { r: 16, load: 1 },
  daggers: { jab: 9, load: 0.6 }, rod: { jab: 9, load: 0.65 }, whip: { jab: 11, load: 0.9 }, bow: { jab: -5, load: -0.35 },
};
const ALOFT = { fan: 0.35, rang: 0.35 };      // how much lower than the others they point at the top of a jump
const END = 1.55;
// in the air a long weapon hangs down past his feet, and light.js cuts a rival off 16 units under them: its angle stops where the tip would go out (hand to its farthest corner, in figure units)
const LONG = { hook: 65, mace: 60, rod: 64, sickle: 54, fan: 60 };
// a two-handed weapon for as long as one hand is enough: while the staff spins, and while the other hand throws something
for (const id of ['staff', 'pick']) HOLD[id + '1'] = { ...HOLD[id], kind: 'one', hand2: 0 };
// where a weapon hangs on his back up a rope, seen from behind: grip, from the shoulder, and its angle (his mallet has the lab's own place). The heads show under the mop, over the coat
const SLUNG = { staff: [1, -8, 2.7], pick: [0, 0, 2.62], daggers: [6, 4, 2.55], whip: [8, 12, 2.3], hook: [0, -2, 2.62], bow: [2, -4, 2.45], rang: [8, 14, 1.2], mace: [1, -2, 2.62], sickle: [6, 4, 2.7], rod: [0, 0, 2.62], fan: [4, 8, 2.75] };

class Nomad extends lithe(Odo, { tex: 'odo', torso: 4, stiff: 0.45, mop: true }) {
  constructor(M, img, env) { super(M, img); this.env = env; this.split = true; this.st0 = 1e9; this.dash = this.dashV = this.back = this.backV = 0; this.wasBack = false; this.sk = this.tossT = this.netT = 9; this.alt = 0; this.side = null; this.free = false; this.real = this.weapon; this.slung = false;
    this.x = this.y = this.px = this.py = this.deck = this.ox = this.oy = this.HF = this.HY = this.FA = this.X = this.Y = this.F = this.miss = this.floor = 0; this.hangs = this.names = this.f = this.ropeY = this.ang0 = this.rung = this.rt = this.R = this.s = this.UI = this.L = this.grip = this.shown = this.bombAt = this.force = this.ex = this.beat = this.dP = this.cP = this.done = this.hid = this.tipV = this.dev = this.ab = undefined;      // what is only known later, named here: every figure of a kind then has the same fields in the same order (see chain.js)
  }
  // nothing of what went on before, wherever that was
  reset(S) { this.st0 = 1e9;
    const f = S.f; this.f = f; this.fx.length = 0; this.strikeK = this.throwT = this.landT = this.jumpT = this.brakeT = this.sk = this.tossT = this.netT = 9; this.spin = this.pSpin = this.bank = this.pBank = this.give = this.giveV = this.dip = this.dipV = this.nod = this.tall = this.dash = this.dashV = this.back = this.backV = 0;
    this.yawn = this.doze = this.idleT = this.airT = this.aim = 0; this.ang0 = this.ropeY = undefined; this.wasBack = this.free = this.landRun = this.rung = false; this.climbK = this.pClimb = f.onRope ? 1 : 0; this.carry = this.pCarry = f.bomb ? 1 : 0; this.pvx = f.vx; this.deck = f.y; for (const k in this.w) { this.w[k] = k === 'idle' ? 1 : 0; this.wv[k] = 0; } super.reset(S);
  }
  event(e, S) {
    const haul = HOLD[this.weapon].kind === 'haul'; if (e.k === 'throw' || e.k === 'snare' || e.k === 'strike') this.idleT = 0;
    if (e.k === 'snare') { this.netT = 0; return; } if (e.k === 'throw' && !haul) { this.tossT = 0; return; }      // his near hand is full: the far one throws
    if (e.k === 'strike' && !haul) { this.sk = 0; this.side = null; this.alt = S.f.stabAlt; return; }
    super.event(e, S); if (e.k === 'hurt') this.fx.pop(); if (e.k === 'teleport') this.waves.pop();      // the arena has flashes of its own for these
  }
  step(S) {
    const f = S.f, rope = !!f.onRope; this.f = f; this.real = this.weapon; glide(this.dash, this.dashV, f.dashT > 0 ? 1 : 0, 70); this.dash = GO.x; this.dashV = GO.v; this.tossT += DT; this.netT += DT; this.sk += DT / Math.max(0.1, f.swingDur || 0.18); if (this.sk < END || f.dashT > 0) this.idleT = 0;
    this.force = f.stun > 0 ? null : this.sk < 1.2 || this.tossT < 0.25 || this.netT < 0.2 || this.dash > 0.4 ? 'focus' : null;
    // rivals often give ground with their eyes on whoever they back away from. The lab would hold the wide stance of a turn while the floor slides by: here his stride runs backwards instead, and he leans away
    const vx = f.vx, back = f.grounded && !rope && f.stun <= 0 && !f.turning && vx * f.dir < -40; glide(this.back, this.backV, back ? 1 : 0, 30); this.back = GO.x; this.backV = GO.v; if (back !== this.wasBack) { this.pvx = -this.pvx; this.wasBack = back; } if (back) { f.vx = -vx; this.phase -= 2 * Math.abs(vx) * DT / (RUN.len * K * WIDE); if (this.phase < 1) this.phase += 8; }
    super.step(S); f.vx = vx;
  }
  swingMallet(goal, slam, s, ...a) { super.swingMallet(this.dash > 0.05 ? 4.5 : this.back > 0.3 ? 2.15 : s === 'fall' ? 7.3 : goal, slam, s, ...a); }      // falling he hangs under it, but aslant: straight up its head was behind his name tag. In a dash it streams out behind him; giving ground he holds it out between himself and whoever is coming
  pickHead(P) { this.bend(P); const f = this.f, k = HOLD[this.real].kind; stunned(P, f, this.w, this.t); wield(this, P, (k === 'one' || k === 'dual') && this.sk >= END && !f.onRope); super.pickHead(P); }
  bend(P) {
    P[st] += (ALOFT[this.real] || 0) * (this.w.apex || 0);
    const f = this.f, H = HOLD[this.weapon], haul = H.kind === 'haul', two = H.kind === 'two'; this.free = false; if (f.onRope) return;
    if (this.back > 0.01) { const k = clamp(this.back); P[lean] -= 0.4 * k; P[hr] += 0.14 * k; P[px] -= 1.4 * k; if (haul) { P[fhx] = mix(P[fhx], 11, k); P[fhy] = mix(P[fhy], 9, k); } }
    // a dash: head down, belly first, both feet off behind him
    if (this.dash > 0.02) { const k = clamp(this.dash) * 0.85, q = [[lean, 0.66], [curl, -0.16], [hp, 0.2], [px, 4], [py, 6], [nfx, -15], [nfy, -7], [nfr, 1.05], [ffx, -7], [ffy, -2.5], [ffr, 0.7]]; for (const [i, v] of q) P[i] = mix(P[i], v, k); if (haul) { P[nhx] = mix(P[nhx], 13.5, k); P[nhy] = mix(P[nhy], 5, k); P[fhx] = mix(P[fhx], -12, k); P[fhy] = mix(P[fhy], 6, k); } }
    if (two) this.onShaft(P, H); if (this.sk < END && !haul) this.swingArm(P, this.sk, H);
    this.fling(P, this.netT / 0.26, 0.6, haul, H); if (!haul) this.fling(P, this.tossT / 0.32, 1, haul, H);
    if (LONG[this.real] && this.sk >= END && !f.grounded) { const y = -56 + P[py] + P[nhy], c = -(17 - y) / LONG[this.real]; if (Math.cos(P[st]) < c) { const a = Math.acos(Math.max(-1, c)), t = Math.round(P[st] / TAU) * TAU; P[st] = P[st] - t > 0 ? t + a : t - a; } }
  }
  // where the far wrist is while that hand holds the shaft: what it does on its own starts and ends there
  onShaft(P, H) { const a = P[st], sx = (-15.8 + 20 * P[tw]) * Math.cos(P[lean]); P[fhx] = sx + P[nhx] + Math.sin(a) * H.hand2 / K; P[fhy] = (-15.8 + 20 * P[tw]) * Math.sin(P[lean]) + P[nhy] - Math.cos(a) * H.hand2 / K; }
  // with a bomb on his head the arm that holds nothing goes out for balance; both hands on a weapon, only the body gives
  bombArm(P, dt) {
    const H = HOLD[this.weapon]; if (H.kind === 'haul') { super.bombArm(P, dt); return; } const c = this.carry, a = this.aim, wob = Math.sin(this.t * 4.3) * 0.7;
    if (H.kind === 'one') { P[fhx] = mix(P[fhx], mix(15.5, 16.5, a), c); P[fhy] = mix(P[fhy], mix(3.5, -4, a) + wob, c); } P[lean] += (-0.06 - 0.16 * a) * c; P[hr] += (Math.sin(this.t * 4.1) * 0.025 - 0.05 * a) * c; P[py] += 1.5 * a * c; P[hp] += 0.06 * a;
  }
  // the end of a throw: the bomb, or the net, has left on the tick the game says; the arm that is free follows it through
  fling(P, k, size, haul, H) {
    if (k >= 1) return; const a = sst(0, 0.3, k), out = (1 - sst(0.55, 1, k)) * (0.35 + 0.65 * sst(0, 0.12, k)), an = mix(-2.5, 1.92, a), r = 17.5, x = Math.sin(an) * r, y = -Math.cos(an) * r;
    if (haul) { P[nhx] = mix(P[nhx], x, out); P[nhy] = mix(P[nhy], y, out); } else if (H.kind !== 'bow') { P[fhx] = mix(P[fhx], x, out); P[fhy] = mix(P[fhy], y, out); if (H.kind === 'two' && out > 0.03) this.free = true; }
    P[lean] += 0.32 * out * a * size; P[px] += 3.6 * out * a * size; P[py] += 2.4 * out * a * size; P[tw] += 0.5 * out * (1.5 * a - 0.5) * size * (haul ? 1 : -1);
  }
  // a strike with any weapon but the mallet. The game says where the weapon points (weaponAngle: pulled back, a fast arc, past the end and home); his arm goes out along it and his weight follows
  swingArm(P, k, H) {
    const W = SWING[this.real] || SWING.mace, e = Math.min(1, k), a = this.env.weaponAngle(this.real, Math.min(e, 0.62)), g = sst(-0.05, 0.12, k) * (1 - sst(0.72, 1.44, k)), wind = sst(0, 0.16, k) * (1 - sst(0.2, 0.36, k)), go = sst(0.2, 0.48, k) * (1 - sst(0.9, END, k)), L = W.load, still = this.w.idle > 0.6;
    P[lean] += (-0.3 * wind + 0.3 * go) * L; P[px] += (-2.4 * wind + 5.4 * go) * L; P[tw] += (-0.4 * wind + 0.38 * go) * L; P[hr] -= (-0.1 * wind + 0.12 * go) * L; if (this.f.grounded) P[py] += (0.8 * wind + 4.2 * go) * Math.abs(L);
    if (still) { P[nfx] -= 3 * go * L; P[ffx] += 8 * go * L; P[ffy] -= 2.6 * wind; }
    if (W.jab !== undefined) {      // thrust, shot, crack: out and back
      const th = this.env.weaponThrust(e), arm = th * W.jab, far = this.real === 'daggers' && !this.alt, X = far ? fhx : nhx, Y = far ? fhy : nhy;
      if (this.real === 'whip') { const u = sst(0.18, 0.4, k), an = mix(-2.35, -4.78, u), r = 15.5; P[X] = mix(P[X], Math.sin(an) * r, g); P[Y] = mix(P[Y], -Math.cos(an) * r, g); } else { P[X] += arm * g; P[Y] = mix(P[Y], this.real === 'bow' ? P[Y] : 4.5, g * clamp(Math.abs(th))); }
      this.turn(P, a + Math.PI / 2, g); return;
    }
    if (W.spin) { P[nhx] = mix(P[nhx], 11.5 + Math.cos(a) * W.spin, g); P[nhy] = mix(P[nhy], 6 + Math.sin(a) * W.spin, g); if (g > 0.03) this.free = true; }      // the staff goes round in front of him, turned out of one hand
    else { const h = g * (1 - sst(0.62, 0.95, k)); P[nhx] = mix(P[nhx], Math.cos(a) * W.r, h); P[nhy] = mix(P[nhy], Math.sin(a) * W.r + 1.5, h); }      // h: once the blow is through, his hand leaves the line of the weapon first, or it crossed his face
    this.turn(P, a + Math.PI / 2, g); if (H.kind === 'one' || W.spin) { P[fhx] = mix(P[fhx], 8 - 12 * go, g * (W.spin ? 1 : 0.8)); P[fhy] = mix(P[fhy], 10 - 3 * wind, g * (W.spin ? 1 : 0.8)); }      // the other arm swings against it
  }
  // from the angle of the pose to the angle of the swing by the short way round. Which way that is gets settled as the swing begins and again only while the pose does not show: when a jump turned the pose under a swing that was ending, the short way changed sides and the weapon leapt across
  turn(P, to, k) { if (this.side === null || k > 0.98) this.side = Math.round((P[st] - to) / TAU); P[st] = mix(P[st], to + this.side * TAU, k); }
  /* ---------- drawing ---------- */
  draw(R, S, x, y, al, alV) {
    this.f = S.f; this.ox = x; this.oy = y; const id = this.real = this.weapon; let d = this.P[st] - this.pP[st];      // from one strike straight into the next the angle starts again: never drawn halfway
    if (id === 'staff' && this.sk < END) { while (d < -1) d += TAU; while (d > TAU - 1) d -= TAU; this.pP[st] = this.P[st] - d; } else if (Math.abs(d) > 2.6) this.pP[st] = this.P[st];      // the staff only ever turns forwards, nearly half a turn from one step to the next
    if (this.free && HOLD[id + '1']) this.weapon = id + '1'; try { super.draw(R, S, x, y, al, alV); } finally { this.weapon = id; this.slung = false; }
  }
  climb(...a) { this.slung = true; super.climb(...a); this.slung = false; }
  mallet(gx, gy, a, ...r) { if (this.slung && this.real !== 'hammer') { const o = SLUNG[this.real]; this.held(HOLD[this.real], gx + o[0], gy + o[1], o[2] + (a - 2.62)); } else super.mallet(gx, gy, a, ...r); }
  hand(side, j, name) { if (side === 'f' && this.hid) { this.hid = false; return; } const open = side === 'n' ? HOLD[this.real].kind === 'haul' && (this.throwT < 0.24 || this.netT < 0.2) : name === 'hand_open' && (this.tossT < 0.24 || this.netT < 0.2 || this.carry > 0.5); super.hand(side, j, open ? 'hand_fan' : name); }
  // the weapons are the game's own drawings, painted by the game at his hand: their grip at the origin, pointing along +x
  head(P, s, alV) { const H = HOLD[this.weapon]; if (this.sk < END && (H.kind === 'one' || H.kind === 'two') && (Math.cos(this.grip[2]) > 0.2 || this.grip[1] < s.ny - 4 || this.sk < 0.5 && Math.sin(this.grip[2]) < -0.3)) { this.held(H, ...this.grip); if (H.kind === 'two') super.hand('f', this.J.f, 'hand_grip'); this.done = true; this.hid = H.kind === 'two'; } super.head(P, s, alV); }      // swung up high, a weapon goes behind his head and not across his face, and so does the far hand on it
  held(H, gx, gy, a, second) {
    if (this.done) { this.done = false; return; } const id = this.real, f = this.f; if (id === 'rang' && f.rangOut) return; const s = this.s, c = this.R.c, v = this.R.off, dir = this.F < 0 ? -1 : 1, dual = H.kind === 'dual', mine = !dual || (!!second === !this.alt), e = this.sk < 1.02 && f.swingT > 0 && !this.slung && mine ? clamp(1 - f.swingT / (f.swingDur || 0.14)) : -1;
    c.save(); c.setTransform(v.s, 0, 0, v.s, v.x, v.y); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.translate(this.X + gx * this.F * s.kx, this.Y + gy * s.ky); c.scale(dir * (this.slung ? 1 : this.FA || 1), 1); c.rotate(a - Math.PI / 2 - this.env.weaponTilt(id, e));
    this.env.weapon(c, id, e, dual ? 2 : f.stabAlt, this.t); c.restore();
  }
  // sound and the arc of the mallet are light, not body: they go on the arena, where no veil of night is laid over them
  arc(R, ...a) { if (!this.split) super.arc(R, ...a); }
  sounds(R, al) { if (!this.split) this.rings(R, al, 82); }
  effects() {}
  air(R, over, al) {
    if (over) return; this.rings(R, al, 0);
    if (this.strikeK < 1 && this.real === 'hammer' && this.grip && !this.f.onRope) { const X = this.X, Y = this.Y; this.R = R; this.X += this.f.x - this.ox; this.Y += this.f.y - this.oy; super.arc(R, this.grip[0], this.grip[1], mix(this.pAng, this.ang, al), 0, true); this.X = X; this.Y = Y; }      // on the 2D arena this is painted before he is: the angle is this picture's, not the last one's
  }
  /* sound, seen. A wave on the ground runs out both ways and stands up a little as it goes; one in the air opens as a ring. The lab's texture, cut into three bands, showed its cuts: here each is one filled sliver, thick at the floor and gone at its tip, and a thin pale one inside it. lim: nothing may show farther than that from his feet (a cell of light.js ends there) */
  rings(R, al, lim) {
    if (!this.waves.length) return; const c = R.c, v = R.off, light = this.env.thrift(); c.setTransform(v.s, 0, 0, v.s, v.x, v.y); c.globalCompositeOperation = 'source-over';
    for (const e of this.waves) {
      const t = e.t + (al - 1) * DT; if (t < 0 || light && e.r < 26) continue; const k = clamp(t / e.d), o = 1 - Math.pow(1 - k, 2.2), r = 10 + e.r * o; let a = Math.pow(1 - k, 1.4) * (this.calm ? 0.45 : 0.8); if (lim) a *= clamp((lim - Math.abs(e.x - this.ox) - r) / 12); if (a < 0.03) continue;
      for (let i = light ? 1 : 0; i < 2; i++) {
        const w = (i ? 2.7 : 1.1) * (e.flat ? 1 : 0.8) * (1 - 0.4 * k), q = i ? r : r - 4.2 * (1 - 0.5 * k); c.beginPath();
        if (e.flat) { const th = mix(1.15, 0.8, o), h = q * 0.8; for (let d = -1; d <= 1; d += 2) { for (let m = 0; m <= 12; m++) { const j = m < 7 ? m : 12 - m, u = j / 6, z = (m < 7 ? 0.5 : -0.5) * w * (1 - u), p = u * th, X = e.x + d * Math.cos(p) * (q + z), Y = e.y - 0.8 - Math.sin(p) * (h + z); if (m) c.lineTo(X, Y); else c.moveTo(X, Y); } c.closePath(); } }
        else { c.arc(e.x, e.y, q + w / 2, 0, TAU); c.arc(e.x, e.y, Math.max(0.1, q - w / 2), TAU, 0, true); }
        c.globalAlpha = a * (i ? 0.75 : 0.6); c.fillStyle = i ? 'rgb(255,190,84)' : 'rgb(255,243,212)'; c.fill();
      }
    }
    c.globalAlpha = 1;
  }
  // where things are in the picture painted last, from the feet
  spot(what) {
    const s = this.s; if (!s || !this.bombAt) return null; if (what === 'bomb') { const [x, y, a] = this.bombAt; return [x - this.ox, Math.max(-91, y - this.oy), a]; }      // it sits in his curls and never rises past -91: light.js cuts a rival off 124 units above his feet, spark and all
    const c = Math.cos(s.ha), q = Math.sin(s.ha), a = -4, b = what === 'crown' ? -46 : -20; return [this.X - this.ox + (s.hx + a * c - b * q) * this.F * s.kx, (s.hy + a * q + b * c) * s.ky, s.ha * (this.F < 0 ? -1 : 1)];
  }
  // dug in: the crown of his curls with the goggles on it is all that sticks out of the sand
  tip(R, t) {
    const p = this.M.parts.head_mid_smile, A = this.M.A, k = K * 0.85 / this.S, d = this.f && this.f.dir < 0 ? -1 : 1, y1 = p.H * 0.5, a = Math.sin(t * 7) * 0.07 - 0.06, c = Math.cos(a), q = Math.sin(a), w = p.W * k / 2, h = y1 * k, V = this.tipV || (this.tipV = new Float32Array(16)), dy = -1;
    [[-w, dy - h, 0, 0], [w, dy - h, p.W, 0], [-w, dy, 0, y1], [w, dy, p.W, y1]].forEach(([x, y, u, v], i) => { V[i * 4] = (x * c - y * q) * d; V[i * 4 + 1] = x * q + y * c; V[i * 4 + 2] = (p.x + u) / A; V[i * 4 + 3] = (p.y + v) / A; }); R.mesh('odo', V, TIP, 6, undefined, 1, 1);
  }
}
const TIP = new Uint16Array([0, 1, 3, 0, 3, 2]);

export async function load(env) {
  const Z = await createFigure(undefined, env.scale() < 2.6 ? 'atlas-half.webp' : 'atlas.webp'), R = new (quill(C2Renderer))(document.createElement('canvas')); await env.quiet(); await turn(); alike(Z.M); Z.upload(R);
  // the painting at full size is only for a figure five times as large as the arena ever shows one: let the browser have those 16 MB back. On a phone the half-size copies are never reached either
  const T = R.tex.odo; if (T && T.lv && T.lv.length > 2) { limbs(R, 'odo', Z.M, env); T.lv[0] = T.lv[1]; if (env.scale() < 2.6) { T.lv[0] = T.lv[1] = T.lv[2]; if (T.sh) T.sh[1] = T.sh[2]; } }
  await still(R);
  Z.img = null;      // the painting itself, 16 MB unpacked: nobody asks for it again
  const face = new Image(); face.src = new URL('./art/face.webp', import.meta.url); face.decode().catch(() => {});      // his head and shoulders, painted large by the figure itself (lab/integrate/odo/tools/face.mjs), for the podium
  return { R, make: () => new Nomad(Z.M, null, env), get face() { return face.naturalWidth ? face : null; } };
}
