// You, the courier, in the game. js/ and art/ are copies of lab/cast/you (three lines differ, see lab/integrate/you/tools/sync-you.mjs); this file adds what the lab's sandbox has no need for and the arena does.
// The lab's figure already climbs, slings his staff, carries a bomb and throws it. Added here: a strike of its own for each of the eleven weapons that are not his staff, those weapons on his back while he climbs and in his hand under a bomb,
// a strike with a bomb on his head, the snare, a dash, the step backwards, being dug in. It never edits the lab's pose: it bends the finished channels in pickHead(), the one place the figure passes them on before scarf and cloth are hung from them.
// This is the nomad the player steers: nothing glows on him and nothing circles him. His sand is dust off his boots, and only while he moves.
import { DT, TICKS, stunned, wield, mantle, turn, glide, GO, alike } from '../lean.js';      // the game: the clock of the figures
import { You } from './js/you.js';
import { HOLD, K, RUN, TAU, C, clamp, mix, sst, loadFigure } from './js/zahra.js';      // K: figure units (100 tall) to the arena's
import { C2Renderer } from './js/render.js';
import { quill, still } from '../quill.js'; import { lithe, limbs } from '../lithe.js';
const SL = 24;                                                                // SL: his own channel, the weapon slung on his back (0..1)
const { px, py, lean, curl, hr, hp, nfx, nfy, nfr, ffx, ffy, ffr, nhx, nhy, fhx, fhy, st, sq, tw } = C;
const near = (from, to, k) => mix(from, to + Math.round((from - to) / TAU) * TAU, k);      // the short way round
const ARMS = [nhx, nhy, fhx, fhy, st];
const DASH = [[lean, 0.8], [curl, -0.24], [hp, 0.22], [px, 5], [py, 3.4], [nfx, -7], [nfy, -3], [nfr, 0.7], [ffx, -15], [ffy, -8], [ffr, 1.05]];
// how far a hand goes out along the weapon while it swings, the body's part in it, and for the weapons that thrust instead, how far the arm shoots out
const SWING = {
  hammer: { r: 11, load: 1.35 }, pick: { r: 11, load: 1.15 }, mace: { r: 14.5, load: 1 }, sickle: { r: 14.5, load: 0.8 }, hook: { r: 15, load: 0.8 }, fan: { r: 14, load: 0.7 }, rang: { r: 16.5, load: 1 },
  daggers: { jab: 9.5, load: 0.6 }, rod: { jab: 9, load: 0.6 }, whip: { jab: 11, load: 0.9 }, bow: { jab: -5, load: -0.35 },
};
const BACK = { daggers: -13, whip: -13, rang: -14, sickle: -11, fan: -9, bow: -6, hammer: 0, pick: 0 };      // on a rope: how far out along his back the grip hangs, so that short weapons too show past his hair
const TUFT = 0.88;                                                                         // his tied tuft against the lab's: at this size it stood up into the name tag
const END = 1.55, STAFF_END = 1.66;                                                        // how long a strike is seen, against the game's own swing (1); the staff's is the lab's

class Nomad extends lithe(You, { tex: 'you', torso: 5, stiff: 1 }) {
  constructor(M, img, env) { super(M, img, 'you'); this.env = env; this.split = true; this.st0 = 1e9; this.rs = this.rsV = this.prs = this.up = 0; this.held0 = new Float64Array(5); this.dash = this.dashV = 0; this.back = this.backV = 0; this.wasBack = false; this.sk = this.tossT = this.netT = 9; this.alt = 0; this.hung = false; this.loud = false;
    this.f0 = this.x = this.y = this.px = this.py = this.energy = this.th = this.ox = this.oy = this.HF = this.HY = this.FA = this.X = this.Y = this.F = this.miss = 0; this.hangs = this.names = this.f = this.rt = this.arcOf = this.R = this.s = this.UI = this.L = this.grip = this.tu = this.shown = this.half = this.starAt = this.force = this.ex = this.ab = this.tv = this.dev = this.mid = this.wd = undefined;      // what is only known later, named here: every figure of a kind then has the same fields in the same order (see chain.js)
  }
  reset(S) { this.st0 = 1e9;      // nothing of what went on before, wherever that was
    const f = S.f, rope = !!f.onRope; this.f = f; this.f0 = f.bomb && f.stun <= 0 ? 1 : 0; super.reset(S);
    for (const t of this.trail) { t.p = []; t.h = null; t.old = 0; t.al = 0; } this.fx.length = 0; this.arcOf = null; this.bombAt = null; this.strikeK = this.sk = this.throwK = this.tossT = this.netT = this.landT = this.jumpT = this.brakeT = 9;
    this.spin = this.pSpin = this.bank = this.pBank = this.give = this.giveV = this.dip = this.dipV = this.nod = this.tall = this.th = this.aim = this.pAim = this.cu = this.energy = this.dash = this.dashV = this.back = this.backV = this.rsV = this.airT = 0; this.wasBack = false; this.pvx = f.vx;
    this.bm = this.pBm = f.bomb && f.stun <= 0 && !rope ? 1 : 0; this.rs = this.prs = rope ? 1 : 0; this.sl = rope || this.bm ? 1 : 0; for (const k in this.w) { this.w[k] = k === (rope ? 'climb' : 'idle') ? 1 : 0; this.wv[k] = 0; }
  }
  event(e, S) {
    if (e.k === 'snare') { this.netT = 0; return; } const plant = HOLD[this.weapon].kind === 'plant';
    if (e.k === 'strike') { if (!plant) { this.sk = 0; this.alt = S.f.stabAlt; return; } this.throwK = 9; }      // a strike right after a throw: the staff is in his hands at once, not on his back
    if (e.k === 'throw') this.tossT = 0; super.event(e, S); if (e.k === 'teleport' || e.k === 'hurt') this.fx.pop();      // the arena has flashes of its own for these
  }
  step(S) {
    const f = S.f, rope = !!f.onRope; this.f = f; this.prs = this.rs; glide(this.rs, this.rsV, rope ? 1 : 0, 30); this.rs = GO.x; this.rsV = GO.v; glide(this.dash, this.dashV, f.dashT > 0 ? 1 : 0, 70); this.dash = GO.x; this.dashV = GO.v; this.tossT += DT; this.netT += DT; this.sk += DT / Math.max(0.1, f.swingDur || 0.18);
    this.force = f.stun > 0 ? null : this.sk < 1.2 || this.netT < 0.2 ? 'focus' : null;
    // his eyes may be on prey behind him while he still runs the other way (a strike turns him to it). The lab knows no such thing and would hold the wide stance of a turn while the floor slides by: here the stride runs backwards instead, and he leans away
    const vx = f.vx, back = f.grounded && !rope && f.stun <= 0 && !f.turning && vx * f.dir < -40; glide(this.back, this.backV, back ? 1 : 0, 30); this.back = GO.x; this.backV = GO.v; if (back !== this.wasBack) { this.pvx = -this.pvx; this.wasBack = back; } if (back) { f.vx = -vx; this.phase -= 2 * Math.abs(vx) * DT / (RUN.len * K); if (this.phase < 1) this.phase += 8; }
    super.step(S); f.vx = vx; if (this.state === 'idle' || this.state === 'climb') this.energy = Math.max(0, this.energy - 0.1 * TICKS);      // standing or climbing, no sand flies: nothing may circle him
  }
  blow(t, ...a) { if (!this.env.thrift()) { super.blow(t, ...a); return; } if (t.h) { t.p.length = 0; t.h = null; t.al = t.old = 0; } }      // on the lightest tier nobody sees these ribbons: they are not worked out either
  pickHead(P) { this.bend(P); const f = this.f, k = HOLD[this.weapon].kind; stunned(P, f, this.w, this.t); mantle(P, f, this.w.climb); wield(this, P, (k === 'one' || k === 'dual') && this.sk >= END && !f.onRope && this.w.climb < 0.4); super.pickHead(P); }
  bend(P) {
    const f = this.f, H = HOLD[this.weapon], plant = H.kind === 'plant', climbs = this.rs > 0.35;
    if (this.back > 0.01) { const k = clamp(this.back); P[lean] -= 0.44 * k; P[hr] += 0.16 * k; P[px] -= 2 * k; }
    if (this.dash > 0.02 && !climbs) { const k = clamp(this.dash); for (const [i, v] of DASH) P[i] = mix(P[i], v, k * 0.85); if (plant) { P[nhx] = mix(P[nhx], -15, k); P[nhy] = mix(P[nhy], 1, k); } }
    if (P[sq] > 1) P[sq] = mix(P[sq], 1, 0.5 * clamp(this.w.rise)); P[py] += 1.6 * clamp(this.w.rise);      // on the way up he stretches less than in the lab, or his hair goes under the name tag
    if (plant) { if (this.netT < 0.26 && !climbs) this.fling(P, this.netT / 0.26, nhx, nhy, 0.6); return; }
    P[SL] = 0;      // only a rope takes the weapon out of his hand, and held() sees to that. The lab lets go of its hold on the very tick he grabs the rope: from there the arms ease over
    if (f.onRope) { const u = sst(0, 1, this.rs); if (u < 1) for (let i = 0; i < 5; i++) P[ARMS[i]] = mix(this.held0[i], P[ARMS[i]], u); return; }
    if (climbs) return;
    if (this.sk < END) this.swingArm(P, this.sk, H);
    if (H.kind === 'one') { const b = clamp(this.bm), a = this.aim; if (b > 0.01) { P[fhx] = mix(P[fhx], mix(16.8, 11, a), b); P[fhy] = mix(P[fhy], mix(-2, -15, a) + 1.2 * Math.sin(this.t * 5.3), b); } }      // the free arm goes out for balance under a bomb, and up before the throw
    const free = H.kind === 'one' || H.kind === 'dual'; if (this.tossT < 0.32 && free) this.fling(P, this.tossT / 0.32, fhx, fhy, 0); if (this.netT < 0.26) this.fling(P, this.netT / 0.26, free ? fhx : -1, fhy, 0.6);
    for (let i = 0; i < 5; i++) this.held0[i] = P[ARMS[i]];
  }
  // the end of a throw: the bomb, or the net, has left on the tick the game says; the arm that is free follows it through. body: how much of him goes with it (the lab's own throw already moves him)
  fling(P, k, X, Y, body) {
    const a = sst(0, 0.3, k), out = (1 - sst(0.55, 1, k)) * (0.35 + 0.65 * sst(0, 0.12, k)); if (X >= 0) { const an = mix(-2.5, 1.92, a), r = 18; P[X] = mix(P[X], Math.sin(an) * r, out); P[Y] = mix(P[Y], -Math.cos(an) * r, out); }
    P[lean] += 0.36 * out * a * body; P[px] += 4 * out * a * body; P[py] += 2.4 * out * a * body; P[tw] += 0.6 * out * (1.5 * a - 0.5) * body;
  }
  // a strike with any weapon but the staff. The game says where the weapon points (weaponAngle: pulled back, a fast arc, past the end and home); his arm goes out along it and his weight follows, onto the foot that is in front
  swingArm(P, k, H) {
    const W = SWING[this.weapon] || SWING.mace, e = Math.min(1, k), a = this.env.weaponAngle(this.weapon, Math.min(e, 0.62)), g = sst(-0.05, 0.12, k) * (1 - sst(0.72, 1.44, k)), wind = sst(0, 0.16, k) * (1 - sst(0.2, 0.36, k)), go = sst(0.2, 0.48, k) * (1 - sst(0.9, END, k)), L = W.load;
    P[lean] += (-0.26 * wind + 0.32 * go) * L; P[px] += (-2.8 * wind + 5 * go) * L; P[tw] += (-0.42 * wind + 0.4 * go) * L; P[hr] -= (-0.1 * wind + 0.14 * go) * L; if (this.f.grounded) P[py] += (0.8 * wind + 3.4 * go) * Math.abs(L);
    if (this.w.idle > 0.6) { P[nfx] += 5 * go * L; P[ffx] -= 4 * go * L; P[nfy] -= 2.6 * wind; }
    if (W.jab !== undefined) {      // thrust, shot, crack: out and back
      const th = this.env.weaponThrust(e), arm = th * W.jab, far = this.weapon === 'daggers' && !this.alt, X = far ? fhx : nhx, Y = far ? fhy : nhy;
      if (this.weapon === 'whip') { const u = sst(0.18, 0.4, k), an = mix(-2.35, -4.78, u), r = 15.5; P[X] = mix(P[X], Math.sin(an) * r, g); P[Y] = mix(P[Y], -Math.cos(an) * r, g); } else { P[X] += arm * g; P[Y] = mix(P[Y], this.weapon === 'bow' ? P[Y] : 4.5, g * clamp(Math.abs(th))); }
      P[st] = near(P[st], a + Math.PI / 2, g); return;
    }
    P[nhx] = mix(P[nhx], Math.cos(a) * W.r, g); P[nhy] = mix(P[nhy], Math.sin(a) * W.r + 1.5, g); P[st] = near(P[st], a + Math.PI / 2, g);
    if (H.kind === 'one') { P[fhx] = mix(P[fhx], 8 - 12 * go, g * 0.8); P[fhy] = mix(P[fhy], 10 - 3 * wind, g * 0.8); }      // the other arm swings against it
  }
  /* ---------- drawing ---------- */
  draw(R, S, x, y, al, alV) {
    this.f = S.f; this.ox = x; this.oy = y; this.arcOf = null; this.up = sst(0, 1, mix(this.prs, this.rs, alV)); if (Math.abs(this.pP[st] - this.P[st]) > 2.6) this.pP[st] = this.P[st];      // from one strike straight into the next the angle starts again: never drawn halfway
    // the lab lets a bomb take both his hands. Here a strike with a bomb in hand is allowed, so while one runs his hands are free and the bomb rides alone; and only the staff goes on his back for it
    const keep = [this.bm, this.pBm, this.th], k = this.strikeK, hands = HOLD[this.weapon].kind !== 'plant' ? 0 : k < STAFF_END ? 1 - sst(-0.05, 0.16, k) * (1 - sst(1.1, STAFF_END, k)) : 1; if (hands < 1) { this.bm *= hands; this.pBm *= hands; this.th *= hands; }
    try { super.draw(R, S, x, y, al, alV); } finally { [this.bm, this.pBm, this.th] = keep; }
  }
  cloth(name, ...a) { const H = HOLD[this.weapon]; if (H.kind !== 'plant' && this.w.climb > 0.5) { this.hung = true; const [x, y, a] = this.grip; if (H.kind === 'dual') this.held(H, x, y, a, 1); this.held(H, x, y, a); this.hung = false; } super.cloth(name, ...a); }      // on a rope the weapon hangs across his back: under the poncho's tail and the scarf, and out over the shoulder
  staff(gx, gy, a, w, slide, FA) { const k = sst(0, 1, this.rs); super.staff(gx - 3 * k, gy + 3 * k, a - 0.38 * k, w, slide, FA); }      // and the staff lies flatter there than under a bomb: its head shows behind him
  // the tuft, smaller all over than in the lab, tied at the same place: at rest its tips end below the name tag
  tuft(D) { const q = this.tu || (this.tu = new Float64Array(8)); for (let i = 0; i < 8; i += 2) { q[i] = D[0] + (D[i] - D[0]) * TUFT; q[i + 1] = D[1] + (D[i + 1] - D[1]) * TUFT; } const h = this.HF; this.HF = h * (TUFT + 0.06); super.tuft(q); this.HF = h; }
  hand(side, j, name) { const plant = HOLD[this.weapon].kind === 'plant', busy = this.netT < 0.2 || !plant && (this.tossT < 0.24 || this.bm > 0.5 && this.sk > 1); super.hand(side, j, this.w.climb > 0.5 ? 'hand_grip' : side === 'n' ? plant && this.netT < 0.2 ? 'hand_fan' : this.weapon === 'rang' && this.f.rangOut ? 'hand_open' : name : busy && name === 'hand_open' ? 'hand_fan' : name); }
  // the weapons are the game's own drawings, painted by the game at his hand: their grip at the origin, pointing along +x
  held(H, gx, gy, a, second) {
    const id = this.weapon, f = this.f; if (id === 'rang' && f.rangOut) return; const s = this.s, R = this.R, c = R.c, v = R.off, dir = this.F < 0 ? -1 : 1, hung = this.hung, up = this.up, hit = this.sk < 1.02 && f.swingT > 0 && !hung, dual = H.kind === 'dual', mine = !dual || !!second === !this.alt, e = hit && mine ? clamp(1 - f.swingT / (f.swingDur || 0.14)) : -1;
    if (up > 0) { gx = mix(gx, s.cx + (BACK[id] || -3), up); gy = mix(gy, s.cy + 9, up); a -= TAU * Math.round(a / TAU); a = mix(a, second ? -1.5 : -1.12, up); }
    c.save(); c.setTransform(v.s, 0, 0, v.s, v.x, v.y); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.translate(this.X + gx * this.F * s.kx, this.Y + gy * s.ky); c.scale(dir * mix(this.FA || 1, 1, up), 1); c.rotate(a - Math.PI / 2 - this.env.weaponTilt(id, e)); this.env.weapon(c, id, e, dual ? 2 : f.stabAlt, this.t); c.restore();
  }
  // the sweep of his staff is light, not body: with the dust, it goes on the arena, where no veil of night is laid over it
  arc(R, ...a) { if (this.split) this.arcOf = a; else super.arc(R, ...a); }
  ribbons(R, front) { if (!this.split) this.drift(R, front); }
  effects(R, al) { if (!this.split) this.puffs(R, al); }
  grains(R, al) { if (!this.split) this.dust(R, al); }
  burst(S, n, v) { this.loud = true; super.burst(S, n, v); this.loud = false; }
  grain(x, y, vx, vy, d) { if (this.env.thrift() || !this.loud && (this.state === 'idle' || this.back > 0.5)) return; if (!this.env.slow()) { super.grain(x, y, vx, vy, d); return; } if (this.half = !this.half) return; super.grain(x, y, vx, vy, d); this.sand[this.sand.length - 1].s *= 1.35; }      // on a phone every second grain, a little bigger
  air(R, over, al) {
    this.drift(R, over ? 1 : 0); if (!over) return; this.puffs(R, al); this.dust(R, al);
    if (this.arcOf && this.strikeK < 1.25) { const f = this.f, X = this.X, Y = this.Y; this.R = R; this.X += f.x - this.ox; this.Y += f.y - this.oy; super.arc(R, ...this.arcOf); this.X = X; this.Y = Y; }
  }
  // two low trails of sand, each two filled shapes, wide and ochre, thin and pale: the lab's texture, cut into bands, showed its cuts
  drift(R, front) {
    const E = this.energy || 0; if (E < 0.05) return; const c = R.c, v = R.off; c.setTransform(v.s, 0, 0, v.s, v.x, v.y); c.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 2; i++) { const t = this.trail[i], q = t.p, n = q.length, e = E * (t.al || 0); if (n < 6 || e < 0.05) continue; let a = 0; while (a < n - 1) { const s = q[a][2] >= 0; let b = a; while (b < n - 1 && q[b][2] >= 0 === s) b++; if ((s && !i && this.airT <= 0 && this.landT > 0.42 ? 1 : 0) === front && b - a > 1) { this.wisp2(c, q, a, b, n, i ? 1.7 : 2.2, 'rgb(214,146,120)', 0.5 * e); if (!this.env.slow()) this.wisp2(c, q, a, b, n, i ? 0.7 : 0.9, 'rgb(255,236,206)', 0.75 * e); } a = Math.max(b, a + 1); } }
    c.globalAlpha = 1;
  }
  wisp2(c, q, a, b, n, w, col, al) {
    c.beginPath(); for (let side = 1; side >= -1; side -= 2) for (let k = 0; k <= b - a; k += k + 2 > b - a && k < b - a ? b - a - k : 2) { const i = side > 0 ? a + k : b - k, p = q[Math.max(0, i - 1)], r = q[Math.min(n - 1, i + 1)], dx = r[0] - p[0], dy = r[1] - p[1], d = Math.sqrt(dx * dx + dy * dy) || 1, h = side * w * Math.sin(Math.PI * Math.min(1, i / (n - 1) * 0.94 + 0.03)), x = q[i][0] - dy / d * h, y = q[i][1] + dx / d * h; if (side > 0 && !k) c.moveTo(x, y); else c.lineTo(x, y); }
    c.closePath(); c.globalAlpha = al; c.fillStyle = col; c.fill();
  }
  puffs(R, al) {      // a take-off or a landing throws up two little curls of sand
    if (!this.fx.length) return; const c = R.c, v = R.off; c.setTransform(v.s, 0, 0, v.s, v.x, v.y); c.globalCompositeOperation = 'source-over'; c.fillStyle = 'rgb(240,204,160)';
    for (const e of this.fx) { if (e.k !== 'puff') continue; const k = clamp((e.t + al * DT) / e.d), o = 1 - Math.pow(1 - k, 2.4); c.globalAlpha = (1 - k) * 0.85;
      for (let s = -1; s <= 1; s += 2) { c.beginPath(); for (let side = 1; side >= -1; side -= 2) for (let j = 0; j <= 8; j++) { const u = (side > 0 ? j : 8 - j) / 8, x = e.x + s * (6 + (16 + 26 * o) * u) * e.s, y = e.y - Math.sin(u * 2.6) * 11 * o * e.s - 1.5 + side * 2.4 * (1 - k) * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.1)); if (side > 0 && !j) c.moveTo(x, y); else c.lineTo(x, y); } c.closePath(); c.fill(); } }
    c.globalAlpha = 1;
  }
  dust(R, al) {      // grains his boots kick up: flat specks, no light in them
    if (!this.sand.length) return; const c = R.c, v = R.off; c.setTransform(v.s, 0, 0, v.s, v.x, v.y); c.globalCompositeOperation = 'source-over';
    for (let i = 0; i < this.sand.length; i++) { const p = this.sand[i], k = clamp((p.t + al * DT) / p.d), a = (1 - k) * (1 - k); if (a < 0.05) continue; const w = 0.8 + p.s * 0.42 * (1 - 0.5 * k); c.globalAlpha = a * 0.9; c.fillStyle = i % 3 ? 'rgb(255,232,196)' : 'rgb(236,140,150)'; c.fillRect(mix(p.px, p.x, al) - w / 2, mix(p.py, p.y, al) - w / 2, w, w); } c.globalAlpha = 1;
  }
  // where things are in the picture painted last, from the feet
  spot(what) {      // the bomb sits in his hair, not on top of it, rides with his head, and lifts before a throw. -94 is only a safety: light.js gives a rival 128 units above his feet, spark and all. (The lab's bombAt sat higher: up here that was inside the name tag)
    const s = this.s; if (!s) return null; const bomb = what === 'bomb', aim = this.aim, c = Math.cos(s.ha), q = Math.sin(s.ha), a = bomb ? 0.5 - 6 * aim : 0, b = bomb ? -43 - 6 * aim + Math.sin(this.t * 9) * 0.6 : what === 'crown' ? -49 : -20, y = (s.hy + a * q + b * c) * s.ky;
    return [this.X - this.ox + (s.hx + a * c - b * q) * this.F * s.kx, bomb ? Math.max(-94, y) : y, s.ha * (this.F < 0 ? -1 : 1)];
  }
  // both hands and both feet in the picture painted last, from the feet: the pads of the Gecko Soles are drawn there
  grips() { const s = this.s, J = this.J, L = this.L; if (!s || !L) return null; const at = (h, r) => { const a = Math.atan2(h.y - h.jy, h.x - h.jx); return [this.X - this.ox + (h.x + (r ? Math.cos(a) * r : 1.5)) * this.F * s.kx, (h.y + (r ? Math.sin(a) * r : 2.6)) * s.ky]; }; return [at(J.n, 3.2), at(J.f, 3.2), at(L.n, 0), at(L.f, 0)]; }
  // dug in: his tied tuft is all that sticks out of the sand
  tip(R, t) { const p = this.M.parts.sprout, A = this.M.A, k = K / this.S, a = Math.sin(t * 9) * 0.16 - 0.22, c = Math.cos(a), q = Math.sin(a), V = this.tv || (this.tv = new Float32Array(16)); [[0, 0], [p.W, 0], [0, p.H], [p.W, p.H]].forEach(([u, v], i) => { const x = (u - p.ox) * k, y = (v - p.oy) * k - 2; V[i * 4] = x * c - y * q; V[i * 4 + 1] = x * q + y * c; V[i * 4 + 2] = (p.x + u) / A; V[i * 4 + 3] = (p.y + v) / A; }); R.mesh('you', V, QUAD, 6, undefined, 1, 1); }
}
const QUAD = new Uint16Array([0, 1, 3, 0, 3, 2]);

export async function load(env) {
  const Y = await loadFigure(You, '../art/', 'you', env.scale() < 2.6 ? 'atlas-half.webp' : 'atlas.webp'), R = new (quill(C2Renderer))(document.createElement('canvas')); await env.quiet(); await turn(); alike(Y.M); Y.upload(R);
  // the painting at full size is only for a figure five times as large as the arena ever shows one: let the browser have those 16 MB back. On a phone the half-size copies are never reached either
  const T = R.tex.you; if (T && T.lv && T.lv.length > 2) { limbs(R, 'you', Y.M, env); T.lv[0] = T.lv[1]; if (env.scale() < 2.6) { T.lv[0] = T.lv[1] = T.lv[2]; if (T.sh) T.sh[1] = T.sh[2]; } }
  await still(R);
  Y.img = null;      // the painting itself, 16 MB unpacked: nobody asks for it again
  const face = new Image(); face.src = new URL('./art/face.webp', import.meta.url); face.decode().catch(() => {});      // head and shoulders, painted once from this same atlas (lab/integrate/you/tools/face.mjs), for the podium
  return { R, make: () => new Nomad(Y.M, null, env), get face() { return face.naturalWidth ? face : null; } };
}
