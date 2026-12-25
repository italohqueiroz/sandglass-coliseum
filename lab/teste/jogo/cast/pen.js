// Points a figure's own Canvas 2D renderer (any class with c, top, view, off, as every render.js of the lab has) at whatever canvas the game is painting on, under the transform it finds there, and puts it back afterwards.
//   const pen = new Pen(R);   pen.on(ctx, R => fig.draw(R, ...));        world coordinates, as on the arena
// The figures set the context's transform for every stroke, so ctx comes back exactly as it was.
//
// And it cuts whole texels. The labs' renderers ask for pieces of the atlas with fractions in their corners, and WebKit (every browser on an iPhone) copies such a piece out of the picture anew for each stroke: twenty times the cost, in the graphics process, where no JavaScript profile shows it.
// So while a pen is on a canvas, drawImage widens the piece to whole texels and widens where it goes to match: nothing shifts.
const D = CanvasRenderingContext2D.prototype.drawImage;
export function whole(im, sx, sy, sw, sh, dx, dy, dw, dh) {
  if (dh === undefined) { D.apply(this, arguments); return; } const a = Math.max(0, Math.floor(sx + 0.01)), b = Math.max(0, Math.floor(sy + 0.01)), w = Math.min(im.width, Math.ceil(sx + sw - 0.01)) - a, h = Math.min(im.height, Math.ceil(sy + sh - 0.01)) - b; if (w < 1 || h < 1) return;
  const kx = dw / sw, ky = dh / sh; D.call(this, im, a, b, w, h, dx + (a - sx) * kx, dy + (b - sy) * ky, w * kx, h * ky);
}
export class Pen {
  constructor(R) { this.R = R; this.v = { s: 1, x: 0, y: 0 }; if (R.lc) R.lc.drawImage = whole; }
  on(ctx, fn) {
    const R = this.R, t = ctx.getTransform(), v = this.v, keep = [R.c, R.top, R.view, R.off], had = ctx.drawImage !== D; ctx.save(); v.s = t.a; v.x = t.e; v.y = t.f; R.c = R.top = ctx; R.view = R.off = v; if (!had) ctx.drawImage = whole;
    try { fn(R); } finally { if (!had) delete ctx.drawImage; [R.c, R.top, R.view, R.off] = keep; ctx.restore(); }
  }
}
