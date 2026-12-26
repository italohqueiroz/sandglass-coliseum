// Kessa in the game. js/ and art/ are copies of lab/cast/kessa (three lines of js/kessa.js differ, see lab/integrate/kessa/tools/sync-kessa.mjs); this file adds what the lab's sandbox has no need for and the arena does:
// a strike of its own for each of the eleven weapons that are not her knives, whatever she carries on her back while both hands are busy, the snare, a dash, frost, being dug in, giving ground.
// The rope, the bomb, the throw and the one-two of her own knives are the lab's. It never edits the lab's pose: it bends the finished channels in pickHead(), the one place the figure passes them on before crest and sash are hung from them.
import { DT, stunned, wield, mantle, turn, glide, GO, alike } from '../lean.js';      // the game: the clock of the figures
import { Kessa, HOLD, K, RUN, createFigure } from './js/kessa.js';      // K: figure units (100 tall) to the arena's
import { C2Renderer } from './js/render.js';
import { quill, still } from '../quill.js'; import { lithe, limbs } from '../lithe.js';
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const px = 0, py = 1, lean = 2, curl = 3, hr = 6, hp = 7, nfx = 8, nfy = 9, nfr = 10, ffx = 11, ffy = 12, ffr = 13, nhx = 14, nhy = 15, fhx = 16, fhy = 17, st = 18, tw = 20, sb = 21;     // the channels of js/kessa.js
const near = (from, to, k) => mix(from, to + Math.round((from - to) / TAU) * TAU, k);      // the short way round

// how far a hand goes out along the weapon while it swings, the body's part in it, and for the weapons that thrust instead, how far the arm shoots out
const SWING = {
  staff: { r: 5, cx: 9, cy: 7, load: 0.75 }, hammer: { r: 11, load: 1.35 }, pick: { r: 11, load: 1.15 }, mace: { r: 14.5, load: 1 }, sickle: { r: 14.5, load: 0.8 }, hook: { r: 15, load: 0.8 }, fan: { r: 12.5, load: 0.7 }, rang: { r: 16.5, load: 1 },
  rod: { jab: 6, load: 0.45 }, whip: { jab: 11, load: 0.9 }, bow: { jab: -5, load: -0.35 },
};
const ALOFT = { fan: 0.8, rang: 0.42, sickle: 0.3 };      // how much lower than the others they point at the top of a jump
const END = 1.55, COPY = '#b48cff', DUST = 'rgb(206,186,255)';

class Nomad extends lithe(Kessa, { tex: 'kessa', torso: 5, stiff: 1 }) {
  constructor(M, img, env, SH) {
    super(M, img); this.env = env; this.SH = SH; this.split = true; this.st0 = 1e9; this.maxGhosts = 0;      // the lab's copies are pictures of the layer she is put together on, and in a cell of light.js there is none: see copy()
    this.real = 'daggers'; this.sk = 9; this.netT = 9; this.dash = this.dashV = this.back = this.backV = 0; this.wasBack = false; this.busy = this.hung = this.done = false; this.kn = 0; this.cutOf = null; this.left = [];
    this.x = this.y = this.px = this.py = this.fy = this.pk = this.ox = this.oy = this.HF = this.HY = this.FA = this.X = this.Y = this.F = 0; this.hangs = this.names = this.f = this.rt = this.chain = this.force = this.ex = this.floor = this.dP = this.R = this.s = this.UI = this.L = this.grip = this.shown = this.bombAt = this.mute = this.dev = this.ab = undefined;      // what is only known later, named here: every figure of a kind then has the same fields in the same order (see chain.js)
  }
  reset(S) { this.st0 = 1e9;
    const f = S.f, w0 = f.onRope ? 'climb' : 'idle'; this.real = this.weapon; super.reset(S);      // nothing of what went on before, wherever that was
    this.fx.length = 0; this.left.length = 0; this.cutOf = null; this.sk = this.netT = this.landT = this.jumpT = this.brakeT = 9; this.landRun = this.chain = false; this.spin = this.pSpin = this.bank = this.pBank = this.give = this.giveV = this.dip = this.dipV = this.nod = this.tall = this.airT = this.runT = this.pk = this.aim = this.pAim = this.ears = 0; this.dash = this.dashV = this.back = this.backV = 0; this.wasBack = false; this.pvx = f.vx; this.hv.from = null;
    for (const k in this.w) { this.w[k] = k === w0 ? 1 : 0; this.wv[k] = 0; } this.state = w0;
  }
  event(e, S) {
    if (e.k === 'snare') { this.netT = 0; return; }
    if (e.k === 'strike' && HOLD[this.weapon].kind !== 'twin') { this.sk = 0; this.copy(0.45, 0.26); return; }
    const n = this.fx.length, own = e.k === 'teleport' || e.k === 'hurt'; this.mute = own; super.event(e, S); this.mute = false; if (own) this.fx.length = n;      // the arena has flashes of its own for these
  }
  step(S) {
    const f = S.f, rope = !!f.onRope; this.real = this.weapon; this.f = f; for (const q of this.left) q.t += DT; while (this.left.length && this.left[0].t >= this.left[0].d) this.left.shift();
    glide(this.dash, this.dashV, f.dashT > 0 ? 1 : 0, 70); this.dash = GO.x; this.dashV = GO.v; this.netT += DT; this.sk += DT / Math.max(0.1, f.swingDur || 0.18);
    if (HOLD[this.real].kind !== 'twin' && (rope || this.w.climb > 0.3)) this.weapon = 'mace';      // both hands are busy: a two-handed hold would keep them on the shaft of a weapon that hangs on her back
    const hit = f.stun <= 0 && this.sk < 1.2; this.force = hit || f.stun <= 0 && this.netT < 0.2 ? 'focus' : null;
    // rivals often give ground with their eyes on whoever they back away from. The lab knows no such thing and would hold the wide stance of a turn while the floor slides by: here her stride runs backwards instead, and she leans away
    const vx = f.vx, back = f.grounded && !rope && f.stun <= 0 && !f.turning && vx * f.dir < -40; glide(this.back, this.backV, back ? 1 : 0, 30); this.back = GO.x; this.backV = GO.v; if (back !== this.wasBack) { this.pvx = -this.pvx; this.wasBack = back; } if (back) { f.vx = -vx; this.phase -= 2 * Math.abs(vx) * DT / (RUN.len * K); if (this.phase < 1) this.phase += 8; }
    super.step(S); f.vx = vx; this.weapon = this.real; if (this.force) this.ears += 0.068;      // a face that is told what to do leaves the crest standing: striking, it lies flat as with her knives
  }
  pickHead(P) { this.bend(P); const f = this.f; stunned(P, f, this.w, this.t); mantle(P, f, this.w.climb); wield(this, P, HOLD[this.real].kind === 'one' && this.sk >= END && !f.onRope && this.w.climb < 0.35); super.pickHead(P); }
  bend(P) {
    const f = this.f, H = HOLD[this.real], twin = H.kind === 'twin', rope = this.w.climb > 0.35; P[st] += (ALOFT[this.real] || 0) * (this.w.apex || 0); if (this.back > 0.01) { const k = clamp(this.back); P[lean] -= 0.42 * k; P[hr] += 0.16 * k; P[px] -= 1.6 * k; }
    if (this.dash > 0.02 && !rope) { const k = clamp(this.dash), q = [[lean, 0.94], [curl, -0.3], [hp, 0.26], [px, 5], [py, 6], [nfx, -17], [nfy, -9], [nfr, 1.1], [ffx, -8], [ffy, -3], [ffr, 0.7]]; for (const [i, v] of q) P[i] = mix(P[i], v, k * 0.85); if (twin && this.carry < 0.3) { for (const [i, v] of [[nhx, -15.5], [nhy, 1], [fhx, -13], [fhy, 5]]) P[i] = mix(P[i], v, k); P[st] = near(P[st], -1.75, k); P[sb] = near(P[sb], -1.45, k); } }      // a thrown knife: flat out, both blades trailing
    if (this.sk < END && !twin && !rope) this.swingArm(P, this.sk, H);
    if (this.netT < 0.26 && !rope) this.net(P, this.netT / 0.26, H);
  }
  // the end of a throw: the net has left on the tick the game says; the far hand, which lets go of whatever it held, follows it through
  net(P, k, H) {
    const a = sst(0, 0.3, k), out = (1 - sst(0.55, 1, k)) * (0.35 + 0.65 * sst(0, 0.12, k)), an = mix(-2.5, 1.92, a), r = 17.6; if (H.kind !== 'bow') { P[fhx] = mix(P[fhx], Math.sin(an) * r, out); P[fhy] = mix(P[fhy], -Math.cos(an) * r, out); }
    P[lean] += 0.24 * out * a; P[px] += 2.6 * out * a; if (this.f.grounded) P[py] += 1.6 * out * a; P[tw] -= 0.08 * out * (1.5 * a - 0.5);
  }
  // a strike with any weapon but her knives. The game says where the weapon points (weaponAngle: pulled back, a fast arc, past the end and home); her arm goes out along it and her weight follows
  swingArm(P, k, H) {
    const W = SWING[this.real] || SWING.mace, e = Math.min(1, k), a = this.env.weaponAngle(this.real, Math.min(e, 0.62)), g = sst(-0.05, 0.12, k) * (1 - sst(0.72, 1.44, k)), wind = sst(0, 0.16, k) * (1 - sst(0.2, 0.36, k)), go = sst(0.2, 0.48, k) * (1 - sst(0.9, END, k)), L = W.load;
    P[lean] += (-0.3 * wind + 0.28 * go) * L; P[px] += (-2.6 * wind + 5 * go) * L; P[tw] += (-0.42 * wind + 0.4 * go) * L; P[hr] -= (-0.12 * wind + 0.12 * go) * L; if (this.f.grounded) P[py] += (0.4 * wind + 3.2 * go) * Math.abs(L);
    if (this.carry > 0.01 && H.n) { P[nhx] = mix(P[nhx], H.n[0], g); P[nhy] = mix(P[nhy], H.n[1], g); }      // from the bomb down to the weapon; the far hand steadies it meanwhile
    if (this.w.idle > 0.6) { P[nfx] -= 3 * go * L; P[ffx] += 5 * go * L; P[ffy] -= 2.4 * wind; }
    if (W.jab !== undefined) {      // thrust, shot, crack: out and back
      const th = this.env.weaponThrust(e);
      if (this.real === 'whip') { const u = sst(0.18, 0.4, k), an = mix(-2.35, -4.78, u), r = 15.5; P[nhx] = mix(P[nhx], Math.sin(an) * r, g); P[nhy] = mix(P[nhy], -Math.cos(an) * r, g); } else { P[nhx] += th * W.jab * g; if (this.real !== 'bow') P[nhy] = mix(P[nhy], 4.5, g * clamp(Math.abs(th))); }
      P[st] = near(P[st], a + Math.PI / 2, g); return;
    }
    const x = Math.cos(a) * W.r + (W.cx || 0), y = Math.sin(a) * W.r + (W.cy || 1.5); P[nhx] = mix(P[nhx], x, g); P[nhy] = mix(P[nhy], y, g); P[st] = near(P[st], a + Math.PI / 2, g);
    if (H.kind === 'one') { P[fhx] = mix(P[fhx], 8 - 12 * go, g * 0.8); P[fhy] = mix(P[fhy], 10 - 3 * wind, g * 0.8); }      // the other arm swings against it
  }
  /* ---------- drawing ---------- */
  draw(R, S, x, y, al, alV) {
    const f = S.f, H = HOLD[this.real], keep = [this.carry, this.pCarry, H.hand2]; this.f = f; this.ox = x; this.oy = y; this.cutOf = null; this.kn = 0; this.done = false; for (const i of [st, sb]) this.pP[i] += Math.round((this.P[i] - this.pP[i]) / TAU) * TAU;      // between two steps a weapon always turns the short way
    this.weapon = this.real; if (this.sk < 1.25) this.carry = this.pCarry = 0;      // a strike with a bomb on her head: the weapon comes out for it, as the knives do in the lab
    this.busy = Math.max(this.strikeK < 1.25 ? 0 : mix(this.pCarry, this.carry, alV), this.w.climb) > 0.45;      // the lab's own rule for putting the knives away
    if (H.kind === 'two') { if (this.netT < 0.24) this.weapon = 'mace'; else if (this.real === 'staff') H.hand2 = mix(H.hand2, 1.5, sst(0, 0.2, this.sk) * (1 - sst(0.9, 1.4, this.sk))); }      // the far hand lets go for the net; while the staff goes round, both hands meet at its middle
    if (!this.split && !(f.ghostT > 0) && this.left.length) this.copies(R, alV, x, y);
    try { super.draw(R, S, x, y, al, alV); } finally { [this.carry, this.pCarry, H.hand2] = keep; this.weapon = this.real; }
  }
  limb(name, j, o) { if (name === 'leg_n' && this.busy && HOLD[this.real].kind !== 'twin') { const s = this.s; this.hung = true; const u = sst(0.45, 0.95, Math.max(this.w.climb, this.carry)), a0 = this.grip[2]; this.held(null, mix(this.grip[0], s.cx - 5, u), mix(this.grip[1], s.cy + 6, u), mix(a0 - TAU * Math.round((a0 + 0.95) / TAU), -0.95, u)); this.hung = false; } super.limb(name, j, o); }      // whatever she carries hangs across her back, over the far side and under coat and head
  hand(side, j, name) { super.hand(side, j, this.w.climb > 0.45 ? 'hand_grip' : side === 'f' && this.netT < 0.2 && HOLD[this.real].kind !== 'bow' ? 'hand_fan' : name); }
  knife(gx, gy, a, o, sc) { if (!this.busy && !this.kn++ && this.netT < 0.2) return; super.knife(gx, gy, a, o, sc); }      // the first one drawn is the far hand's: out of the way while that hand throws the net
  // the other weapons are the game's own drawings, painted by the game at her hand: their grip at the origin, pointing along +x
  head(P, s, alV) { const H = HOLD[this.real]; if (!this.busy && this.sk < END && (H.kind === 'one' || H.kind === 'two') && (Math.cos(this.grip[2]) > 0.2 || this.grip[1] < s.ny - 4 || this.sk < 0.5 && Math.sin(this.grip[2]) < -0.3)) { this.held(H, ...this.grip); this.done = true; } super.head(P, s, alV); }      // swung up high, held over the shoulder or pulled back, a weapon goes behind her head and not across her face
  held(H, gx, gy, a) {
    if (this.done) { this.done = false; return; } const id = this.real, f = this.f; if (id === 'rang' && f.rangOut) return; const s = this.s, R = this.R, c = R.c, v = R.off, e = this.sk < 1.02 && f.swingT > 0 && !this.hung ? clamp(1 - f.swingT / (f.swingDur || 0.14)) : -1;
    c.save(); c.setTransform(v.s, 0, 0, v.s, v.x, v.y); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.translate(this.X + gx * this.F * s.kx, this.Y + gy * s.ky); c.scale((this.F < 0 ? -1 : 1) * (this.hung ? 1 : this.FA || 1), 1); c.rotate(a - Math.PI / 2); if (id === 'rang') c.translate(-9, 5); c.rotate(-this.env.weaponTilt(id, e));      // the crescent is drawn a hand's breadth away from its grip
    this.env.weapon(c, id, e, f.stabAlt, this.t); c.restore();
  }
  // the light of her blades, the dust of a landing and her copies are not body: they go on the arena, where no veil of night is laid over them
  slash(R, ...a) { if (this.split) this.cutOf = a; else super.slash(R, ...a); }
  effects(R, al) { if (!this.split) this.puffs(R, al); }
  puffs(R, al) {      // a take-off or a landing throws up two little curls
    const c = R.c, v = R.off; c.setTransform(v.s, 0, 0, v.s, v.x, v.y); c.globalCompositeOperation = 'source-over'; c.fillStyle = DUST;
    for (const e of this.fx) if (e.k === 'puff') { const k = clamp((e.t + al * DT) / e.d), o = 1 - Math.pow(1 - k, 2.4); c.globalAlpha = (1 - k) * 0.85;
      for (let s = -1; s <= 1; s += 2) { c.beginPath(); for (let side = 1; side >= -1; side -= 2) for (let j = 0; j <= 8; j++) { const u = (side > 0 ? j : 8 - j) / 8, x = e.x + s * (6 + (16 + 26 * o) * u) * e.s, y = e.y - Math.sin(u * 2.6) * 11 * o * e.s - 1.5 + side * 2.4 * (1 - k) * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.1)); if (side > 0 && !j) c.moveTo(x, y); else c.lineTo(x, y); } c.closePath(); c.fill(); } }
    c.globalAlpha = 1;
  }
  /* the lab leaves copies of her behind, each a picture of the figure just drawn. Here a copy is one of six lilac shadows painted once, while loading (shadows() below): one small picture put down a frame, two at most, none on the lightest tier or with reduced motion */
  copy(a, d) { if (this.calm || this.mute || !this.SH || this.env.thrift()) return; const p = this.phase - Math.floor(this.phase); this.left.push({ x: this.x, y: this.y, g: this.face < 0 ? -1 : 1, i: this.sk < 1 || this.strikeK < 1 || this.throwK < 1 ? 5 : this.airT > 0 || this.jumpT < 0.05 ? 4 : this.state === 'run' ? Math.round(p * 4) % 4 : 5, a, d, t: 0 }); if (this.left.length > 2) this.left.shift(); }
  copies(R, al, x, y) {      // (x, y): her feet, when the copies are painted into her own cell. There one must be gone before it reaches the edge: 84 to the side, 124 up, only 16 down
    const c = R.c, v = R.off, H = this.SH; for (const q of this.left) { const k = (q.t + al * DT) / q.d, e = q.a * (1 - k * k) * (0.8 + 0.2 * Math.sin(q.t * 52)) * (y === undefined ? 1 : (1 - sst(12, 40, Math.abs(q.x - x))) * (1 - sst(3, 14, q.y - y)) * (1 - sst(8, 28, y - q.y))); if (k >= 1 || e < 0.02) continue; c.setTransform(v.s * q.g, 0, 0, v.s, v.x + q.x * v.s, v.y + q.y * v.s); c.globalAlpha = e; c.globalCompositeOperation = 'source-over'; c.drawImage(H.im, q.i * H.w, 0, H.w, H.h, -H.ox, -H.oy, H.uw, H.uh); } c.globalAlpha = 1;
  }
  air(R, over, al) {
    if (!over) { if (this.left.length) this.copies(R, al); return; } const f = this.f; this.puffs(R, al);
    if (this.cutOf && this.strikeK < 1) { const X = this.X, Y = this.Y; this.R = R; this.X += f.x - this.ox; this.Y += f.y - this.oy; super.slash(R, ...this.cutOf); this.X = X; this.Y = Y; R.c.globalAlpha = 1; }
  }
  // where things are in the picture painted last, from the feet
  spot(what) {
    const s = this.s; if (!s) return null; const c = Math.cos(s.ha), q = Math.sin(s.ha), aim = this.aim, a = what === 'bomb' ? -1.5 - 4 * aim : 0, b = what === 'bomb' ? -45 - 7 * aim : what === 'crown' ? -50 : -22, y = (s.hy + a * q + b * c) * s.ky;
    return [this.X - this.ox + (s.hx + a * c - b * q) * this.F * s.kx, what === 'bomb' ? Math.max(-94, y) : y, s.ha * (this.F < 0 ? -1 : 1)];      // between her hands, down in the crest, and never past -94: light.js gives a rival 128 units above his feet, spark and all
  }
  // both hands and both feet in the picture painted last, from the feet: the pads of the Gecko Soles are drawn there
  grips() { const s = this.s, J = this.J, L = this.L; if (!s || !L) return null; const at = (h, r) => { const a = Math.atan2(h.y - h.jy, h.x - h.jx); return [this.X - this.ox + (h.x + (r ? Math.cos(a) * r : 1.5)) * this.F * s.kx, (h.y + (r ? Math.sin(a) * r : 2.6)) * s.ky]; }; return [at(J.n, 3.2), at(J.f, 3.2), at(L.n, 0), at(L.f, 0)]; }
  // dug in: three blades of her crest are all that sticks out of the sand
  tip(R, t) { const V = new Float32Array(16), I = new Uint16Array([0, 1, 3, 0, 3, 2]), A = this.M.A, d = this.face < 0 ? -1 : 1; for (const [n, x0, a0, l] of [[3, -6, -0.8, 0.8], [2, -2, -0.35, 0.74], [1, 3, 0.1, 0.66]]) { const p = this.M.parts['crest' + n], y0 = p.H * (1 - l), w = p.W / this.S * K / 2, h = p.H * l / this.S * K, a = d * a0 + Math.sin(t * 9 - n) * 0.1, c = Math.cos(a), q = Math.sin(a); [[-w, 0, 0, y0], [w, 0, p.W, y0], [-w, -h, 0, p.H], [w, -h, p.W, p.H]].forEach(([x, y, u, v], i) => V.set([d * x0 + x * c - y * q, 5 + x * q + y * c, (p.x + u) / A, (p.y + v) / A], i * 4)); R.mesh('kessa', V, I, 6, undefined, 1, 1); } }
}

// her six shadows, side by side in one small picture: four steps of the run, a leap, her stance. Empty-handed: whatever she carries, no copy may hold up another weapon
async function shadows(make, R) {
  const k = 1.5, uw = 124, uh = 104, ox = 66, oy = 98, w = uw * k, h = uh * k, cv = document.createElement('canvas'), c = cv.getContext('2d'); cv.width = w * 6; cv.height = h; const keep = [R.c, R.top, R.view, R.off], fig = make(), f = { x: 0, y: 0, vx: 220, vy: 0, dir: 1, grounded: true, moving: true, turning: false, stun: 0, swingDur: 0.18, swingT: 0, dashT: 0, bomb: false, onRope: null, inv: 0, rangOut: true }, S = { f, T: { speed: 220 }, calm: true }; fig.weapon = 'rang'; fig.split = true; fig.reset(S);
  const shot = i => { R.c = R.top = c; R.view = R.off = { s: k, x: (i * uw + ox) * k, y: oy * k }; c.save(); c.beginPath(); c.setTransform(1, 0, 0, 1, 0, 0); c.rect(i * w, 0, w, h); c.clip(); fig.draw(R, S, 0, 0, 1, 1); c.restore(); }, run = n => { for (let i = 0; i < n; i++) fig.step(S); };
  try { run(40); for (let i = 0; i < 4; i++) { for (let j = 0; j < 30 && (Math.round((fig.phase % 1) * 16) + 16 - i * 4) % 16 > 1; j++) run(1); shot(i); } f.grounded = false; f.vy = -500; run(8); shot(4); fig.reset(S); f.grounded = true; f.vy = f.vx = 0; f.moving = false; run(20); shot(5); } finally { [R.c, R.top, R.view, R.off] = keep; }
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-atop'; c.globalAlpha = 0.8; c.fillStyle = COPY; c.fillRect(0, 0, cv.width, h); return { im: typeof createImageBitmap === 'function' ? await createImageBitmap(cv).catch(() => cv) : cv, w, h, uw, uh, ox, oy };
}
export async function load(env) {
  const Z = await createFigure(undefined, env.scale() < 2.6 ? 'atlas-half.webp' : 'atlas.webp'), R = new (quill(C2Renderer))(document.createElement('canvas')); await env.quiet(); await turn(); alike(Z.M); Z.upload(R);
  // the painting at full size is only for a figure five times as large as the arena ever shows one: let the browser have those 16 MB back. On a phone the half-size copies are never reached either
  const T = R.tex.kessa; if (T && T.lv && T.lv.length > 2) { limbs(R, 'kessa', Z.M, env); T.lv[0] = T.lv[1]; if (env.scale() < 2.6) { T.lv[0] = T.lv[1] = T.lv[2]; if (T.sh) T.sh[1] = T.sh[2]; } }
  await still(R); const SH = await shadows(() => new Nomad(Z.M, Z.img, env), R).catch(() => null);
  Z.img = null;      // the painting itself, 16 MB unpacked: nobody asks for it again
  const face = new Image(); face.src = new URL('./art/face.webp', import.meta.url); face.decode().catch(() => {});      // head and shoulders of the portrait (lab/cast/kessa/art/kessa-portrait.webp), for the podium
  return { R, make: () => new Nomad(Z.M, null, env, SH), get face() { return face.naturalWidth ? face : null; } };
}
