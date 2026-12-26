// The arena's pen for painted figures: the lab's Canvas 2D renderer, asked to do the same picture with about half the strokes. In the lab one figure fills the screen; here she is 140 pixels tall and painted thirty times a second beside eleven scorpions.
// Same calls as any C2Renderer (each figure brings its own: quill(C2Renderer) gives a class). What differs: a bent piece is cut into bands by what the eye can tell at this size, a long piece has half the rows on a phone (lean.js), the shadows that fall from one part on the next are laid coarser, or not at all on a phone, and nothing is allocated while drawing.
import { coarse } from './lean.js';
import { whole } from './pen.js';
export const quill = Base => class extends Base {
  quad(...a) { const c = this.c, had = Object.hasOwn(c, 'drawImage'); if (!had) c.drawImage = whole; try { super.quad(...a); } finally { if (!had) delete c.drawImage; if (this.lithe) this.plain(c); } }      // whole texels here too (see mesh)
  plain(c) { c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }      // the strokes of lithe.js take the canvas as they find it: a faint ribbon laid before them (a ghost carries its own) must not leave them faint as well
  coarse() { coarse(this.off.s < 3); }      // the figures leave every second row of a long piece out themselves then: it is never worked out
  mesh(name, V, I, n, o, nx = 1, ny = 1) {
    const T = this.tex[name], cast = o && o.cast; if (!T || !n || o && o.add && nx * ny > 1 || cast && this.off.s < 2.4) return;      // at a phone's size nobody can tell whether the shadows between parts are there
    const s = this.off.s, ox = this.off.x + (cast ? cast[0] * s : 0), oy = this.off.y + (cast ? cast[1] * s : 0), c = this.c, col = nx > ny, m = col ? nx : ny, wide = (col ? 1 : nx + 1) * 4, b = (col ? ny * (nx + 1) : nx) * 4;
    const f = m * wide, d0 = (Math.abs(V[b] - V[0]) + Math.abs(V[b + 1] - V[1]) + Math.abs(V[f] - V[0]) + Math.abs(V[f + 1] - V[1])) * s, t0 = Math.abs(V[b + 2] - V[2]) * T.w + Math.abs(V[b + 3] - V[3]) * T.h + Math.abs(V[f + 2] - V[2]) * T.w + Math.abs(V[f + 3] - V[3]) * T.h;
    let lv = Math.min(T.lv.length - 1, Math.max(0, Math.round(Math.log2(Math.max(1, t0 / Math.max(0.5, d0))) - 0.1))), im = T.lv[lv]; if (cast) im = T.dk || im; else if (o && o.tint && T.sh) im = T.sh[lv = Math.max(1, lv)];
    const iw = im.width, ih = im.height, tol = cast ? 5.4 : 1.37, skew = cast ? 14 : 4.8;
    c.globalAlpha = !o || o.alpha === undefined ? 1 : o.alpha; c.globalCompositeOperation = cast ? 'source-atop' : o && o.add ? 'lighter' : 'source-over';
    let j0 = 0; while (j0 < m) {
      const A = j0 * wide, B = A + b, ax = V[A] * s + ox, ay = V[A + 1] * s + oy, bx = V[B] * s + ox, by = V[B + 1] * s + oy; let j1 = m > 1 ? j0 + 1 : m;
      if (m > 1) for (let t = j0 + 2; t <= m; t++) { const C = t * wide, D = C + b, cx = V[C] * s + ox, cy = V[C + 1] * s + oy, dx = V[D] * s + ox, dy = V[D + 1] * s + oy; if (Math.abs(dx - cx - bx + ax) + Math.abs(dy - cy - by + ay) > skew) break; let bad = false;
          for (let i = j0 + 1; i < t; i++) { const q = (i - j0) / (t - j0), E = i * wide, F = E + b; if (Math.abs(ax + (cx - ax) * q - V[E] * s - ox) + Math.abs(ay + (cy - ay) * q - V[E + 1] * s - oy) > tol || Math.abs(bx + (dx - bx) * q - V[F] * s - ox) + Math.abs(by + (dy - by) * q - V[F + 1] * s - oy) > tol) { bad = true; break; } }
          if (bad) break; j1 = t; }
      const C = j1 * wide, D = C + b, cx = V[C] * s + ox, cy = V[C + 1] * s + oy, dx = V[D] * s + ox, dy = V[D + 1] * s + oy;
      const ex = (bx - ax + dx - cx) / 2, ey = (by - ay + dy - cy) / 2, gx = (cx - ax + dx - bx) / 2, gy = (cy - ay + dy - by) / 2, mx = (ax + bx + cx + dx) / 4, my = (ay + by + cy + dy) / 4;      // the best parallelogram through the four corners
      const gl = Math.hypot(gx, gy) || 1e-6, open = m > 1 ? Math.min(4, 0.7 + (Math.abs(dx - cx - bx + ax) + Math.abs(dy - cy - by + ay)) * 0.3) : 0, p0 = j0 ? open / gl : 0, p1 = j1 < m ? open / gl : 0;      // bands overlap a little, so no gap opens on the outside of a bend
      const ua = V[A + 2], va = V[A + 3], ud = V[D + 2], vd = V[D + 3], du = ud - ua, dv = vd - va, sx0 = (col ? ua - du * p0 : ua) * iw, sy0 = (col ? va : va - dv * p0) * ih, sx1 = (col ? ud + du * p1 : ud) * iw, sy1 = (col ? vd : vd + dv * p1) * ih, w = Math.abs(sx1 - sx0), h = Math.abs(sy1 - sy0);
      if (w > 0.5 && h > 0.5) {
        const DU = du * iw, DV = dv * ih, ux = (col ? gx : ex) / DU, uy = (col ? gy : ey) / DU, vx = (col ? ex : gx) / DV, vy = (col ? ey : gy) / DV, cu = (ua + ud) / 2 * iw, cv = (va + vd) / 2 * ih, X0 = Math.min(sx0, sx1), Y0 = Math.min(sy0, sy1);
        // whole texels, never a fraction of one: WebKit (every browser on an iPhone) copies a piece with a fraction in its corners out of the picture anew for each stroke, twenty times the cost, in a process where no JavaScript profile shows it. The piece grows by less than a texel on each side and lands where it did: from and to are the same rectangle
        const X = Math.max(0, Math.floor(X0 + 0.01)), Y = Math.max(0, Math.floor(Y0 + 0.01)), WW = Math.min(iw, Math.ceil(X0 + w - 0.01)) - X, HH = Math.min(ih, Math.ceil(Y0 + h - 0.01)) - Y; if (WW < 1 || HH < 1) { j0 = j1; continue; }
        c.setTransform(ux, uy, vx, vy, mx - ux * cu - vx * cv, my - uy * cu - vy * cv); c.drawImage(im, X, Y, WW, HH, X, Y, WW, HH); this.stat.calls++;
      }
      j0 = j1;
    }
    if (this.lithe) this.plain(c);
  }
};
// The textures as finished pictures. A canvas may change at any time, so a browser takes a fresh look at it for every single stroke that copies from it; a bitmap it looks at once
export async function still(R) {
  const done = new Map(), fix = async c => { if (!c || !c.getContext || typeof createImageBitmap !== 'function') return c; if (!done.has(c)) done.set(c, createImageBitmap(c).catch(() => c)); return done.get(c); };
  for (const T of Object.values(R.tex)) { T.lv = await Promise.all(T.lv.map(fix)); if (T.sh) T.sh = await Promise.all(T.sh.map(fix)); if (T.dk) T.dk = await fix(T.dk); }
}
