// The Nightglass Colossus for the arena: the lab's figure (colossus.js, untouched: every pose, spring and state is its own) with a pen that lays each stone in one stroke.
//   - Its pictures come ready made (art/atlas.webp, made by lab/integrate/colossus/tools/bake-sheet.mjs): at the size the arena shows them, whole texels, the far limbs already in shade ("name~") and the pale stones of a blow ("name!") beside them. The lab's loadArt() makes those copies while the page loads, writes them out as PNG files and reads them back: one to several seconds on a busy page. Never call it here
//   - One stroke is one setTransform and one drawImage; nothing is allocated, no layer, no canvas
import { Colossus, K } from './colossus.js';
export async function loadSheet() {
  const u = f => new URL('../art/' + f, import.meta.url), pic = async () => { const i = new Image(); i.src = u('atlas.webp'); await i.decode(); return i; }, [A, im] = await Promise.all([fetch(u('atlas.json')).then(r => { if (!r.ok) throw new Error('atlas.json ' + r.status); return r.json(); }), pic()]);
  const at = n => { const q = A.cut[n]; return q ? { x: q[0], y: q[1], w: q[2], h: q[3], ox: q[4], oy: q[5], s: q[6] } : null; }, P = {}; for (const n in A.parts) { const lit = at(n + '_lit'); P[n] = { dark: at(n), lit, far: at(n + '~') || at(n), farLit: at(n + '_lit~') || lit, pale: at(n + '!') }; }
  return { M: { S: A.S, parts: A.parts, A: 1, B: 1 }, P, im };
}
// what the figure takes for its renderer: only the scale is asked for, and the cut at the ground while it climbs out of the sand
export class Ink {
  constructor(im) { this.im = im; this.c = null; this.a = this.d = 1; this.b = this.f = this.x = this.y = 0; this.al = -1; this.add = false; this.view = { s: 1 }; this.cut = false; this.calls = 0; this.icy = false; this.ice = im; }
  on(c) { const m = c.getTransform(); this.c = c; this.a = m.a; this.b = m.b; this.f = m.c; this.d = m.d; this.x = m.e; this.y = m.f; this.view.s = Math.hypot(m.a, m.b); c.save(); this.fresh(); return this; }
  fresh() { this.al = 1; this.c.globalAlpha = 1; this.add = false; this.c.globalCompositeOperation = 'source-over'; }
  off() { this.icy = false; if (this.cut) this.endFigure(); this.c.restore(); this.c = null; }
  beginFigure(x, y, w, h, cut) { if (!cut) return; const c = this.c; c.save(); this.cut = true; c.setTransform(this.a, this.b, this.f, this.d, this.x, this.y); c.beginPath(); c.rect(x, y, w, h); c.clip(); }
  endFigure() { if (!this.cut) return; this.cut = false; this.c.restore(); this.fresh(); }
  // the piece q, its joint at (px, py) of the world, (ux, uy) and (vx, vy) world units to a texel along and down
  lay(q, ux, uy, vx, vy, px, py, alpha, add) {
    const c = this.c; if (alpha !== this.al) c.globalAlpha = this.al = alpha; if (add !== this.add) c.globalCompositeOperation = (this.add = add) ? 'lighter' : 'source-over'; px -= ux * q.ox + vx * q.oy; py -= uy * q.ox + vy * q.oy; const a = this.a, d = this.d;
    if (this.b || this.f) { const b = this.b, f = this.f; c.setTransform(a * ux + f * uy, b * ux + d * uy, a * vx + f * vy, b * vx + d * vy, a * px + f * py + this.x, b * px + d * py + this.y); } else c.setTransform(a * ux, d * uy, a * vx, d * vy, a * px + this.x, d * py + this.y);
    c.drawImage(this.icy ? this.ice : this.im, q.x, q.y, q.w, q.h, 0, 0, q.w, q.h); this.calls++;
  }
}

// black glass under rime: multiplying shows nothing on it, so the pale blue lies over the stones
export function rime(im, k) { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = `rgba(172,220,255,${k})`; g.fillRect(0, 0, c.width, c.height); return c; }
export class QuickColossus extends Colossus {
  constructor(sheet) { super(sheet.M, null); this.Z = sheet.P; this.few = false; this.hk = this.X = this.Y = this.pl = this.F = this.ky = this.kx = this.cy = this.turn = this.lat = this.sF = 0; this.UI = this.R = this.pale = this.k = this.q1 = this.wide = this.far = this.hurtK = this.hit = this.pEnd = this.goal = this.rec = this.bits = this.done = undefined; }
  // clear() leaves these three from the life before: the chain would be jerked over from there, and a turn or a birth finished that never began
  reset(S) { this.old = null; this.born = undefined; this.turned = 0; super.reset(S); }
  dust(x, k, vx, back) { if (!this.few || k > 0.6) super.dust(x, k, vx, back); }      // few: the lightest tier does without the puffs under its knuckles
  die(how, S) { super.die(how, S); this.pl = 0; }            // or a blow in the very step before leaves the falling stones white all the way down
  /* ---------- the strokes: the sums of colossus.js quad() and sprite(), without the detour over four corners ---------- */
  ink(q, x, y, a, k, alpha, add) {
    const z = k / q.s, c = Math.cos(a) * z, s = Math.sin(a) * z, F = this.F * this.kx, w = (this.wide || 1) * F, ky = this.ky, lat = this.lat || 0, gx = (x * (this.q1 === undefined ? 1 : this.q1) + lat) * F, gy = y * ky, ux = c * w, uy = s * ky, vx = -s * w, vy = c * ky;
    if (this.turn) { const ct = Math.cos(this.turn), st = Math.sin(this.turn), cy = this.cy || 0; this.R.lay(q, ux * ct - uy * st, ux * st + uy * ct, vx * ct - vy * st, vx * st + vy * ct, this.X + gx * ct - (gy + cy) * st, this.Y - cy + gx * st + (gy + cy) * ct, alpha, add); } else this.R.lay(q, ux, uy, vx, vy, this.X + gx, this.Y + gy, alpha, add);
  }
  stone(name, x, y, a, when, k = 1, c1, c2, hot) {
    if (this.rec) { super.stone(name, x, y, a, when, k); return; } const p = this.Z[name], on = this.litL * 1.05 > when + 0.02 || hot;
    this.ink(on && p.lit ? this.far ? p.farLit : p.lit : this.far ? p.far : p.dark, x, y, a, k, 1, false); if (this.pl > 0.02 && p.pale) this.ink(p.pale, x, y, a, k, this.pl, false); if (on) return;
    if (c1 && this.crack > CRACK[c1]) this.split(c1, x, y, a, k); if (c2 && this.crack > CRACK[c2]) this.split(c2, x, y, a, k);
  }
  split(n, x, y, a, k) { const e = CRACK[n], q = Math.min(1, (this.crack - e) / 0.05), l = q * q * (3 - 2 * q) * (0.86 + 0.14 * Math.sin(this.t * 5 + e * 9)); if (l > 0.02) this.ink(this.Z[n].dark, x, y, a, k, l, false); }
  // 'star': the stars of a dazed one are the game's own, on every frame and out of the night's shade (crown in beast.js)
  put(name, x, y, a, k = 1, add = false, alpha = 1) { if (this.rec) return; const p = this.Z[name]; if (p && alpha > 0.01) this.ink(p.dark, x, y, a, k, alpha, add); }
  sprite(name, x, y, k, r = 0, alpha = 1, flip = 1, add) { const p = this.Z[name]; if (!p || alpha <= 0.01 || k < 0.01 || name === 'star') return; const q = p.dark, z = k * K / q.s, c = Math.cos(r) * z, s = Math.sin(r) * z; this.R.lay(q, c * flip, s, -s * flip, c, x, y, Math.min(1, alpha), !!add); }
}
const CRACK = { plate_c1: 0.04, fore_c1: 0.24, thigh_c1: 0.38, head_c1: 0.52, plate_c2: 0.66, chest_c1: 0.74, fist_c1: 0.84 };      // colossus.js: which crack opens at what share of the way to weak
