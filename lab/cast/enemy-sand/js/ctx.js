// A back end for a 2D context that already has the game's transform on it: that is how the light compositor asks for a scorpion (it hands drawMonster a sheet, already scaled and moved).
// Only what the Glassback needs: rectangles of the atlas under an affine. No clip, no path, no gradient.
export class CtxRenderer {
  constructor() { this.kind = 'Canvas 2D'; this.tex = {}; this.calls = 0; this.c = null; }
  texture(name, img) { const half = (s, k) => { const c = document.createElement('canvas'); c.width = Math.max(1, s.width * k | 0); c.height = Math.max(1, s.height * k | 0); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, c.width, c.height); return c; }; const full = half(img, 1), a = half(img, 0.5), b = half(a, 0.5); this.tex[name] = name.endsWith('.w') ? [full] : [full, a, b]; }     // the shrunk copies stand in for mipmaps; copied to a canvas once, so nothing is decoded during play
  use(ctx) { this.c = ctx; const m = ctx.getTransform(); this.k = Math.hypot(m.a, m.b); this.m = m; ctx.save(); return this; }
  done() { this.c.restore(); }
  mesh(name, V, I, n, o) {
    const L = this.tex[name], c = this.c, w = V[6] - V[2], h = V[11] - V[3], W = L[0].width, H = L[0].height, sw = w * W, sh = h * H; if (sw < 0.1 || sh < 0.1) return; const ux = (V[4] - V[0]) / sw, uy = (V[5] - V[1]) / sw, vx = (V[8] - V[0]) / sh, vy = (V[9] - V[1]) / sh, s = Math.hypot(ux, uy) * this.k;      // screen px per atlas px
    let l = 0; while (l < L.length - 1 && s * (1 << l) < 0.5) l++; const f = 1 / (1 << l), im = L[l], M = this.m; c.setTransform(M.a, M.b, M.c, M.d, M.e, M.f); c.transform(ux / f, uy / f, vx / f, vy / f, V[0], V[1]); c.globalAlpha = o && o.alpha !== undefined ? o.alpha : 1; c.drawImage(im, V[2] * W * f, V[3] * H * f, sw * f, sh * f, 0, 0, sw * f, sh * f); this.calls++;
  }
}
