// Ships with js/snare.js beside it: the one net, star and blink of a blow that all four enemies share (the same file in every enemy folder; the original is lab/cast/shared/snare.js).
// The one file the game talks to: something painted on whatever Canvas 2D context is current, in world units, whether that is the arena or a cell of the light compositor.
//   const NIGHT = await nightglass();                     once, while loading (until then the old drawing carries on)
//   NIGHT.step(G, { isWeak, calm });                      at the end of every update(STEP), and also before its early return while the count runs (G.intro > 0), or they stand frozen until GO. It only looks: never writes to G, never calls the game's dice
//   if (NIGHT.has(m)) NIGHT.paint(ctx, m);                in drawMonster(m), in place of the body, inside tween(): it draws at m.x as it stands and works out for itself how far between two steps the picture is.
//                                                         The game keeps its shadow, halo, ring, clasp, and health bar (NIGHT.top is where the bar goes); the stars of a dazed one are drawn here
//   NIGHT.loose(ctx, true) before the monsters, NIGHT.loose(ctx) after them: dust, chips, light set free. On the arena, never in a cell: they fly further than a cell is wide
//   NIGHT.ghosts(ctx);                                    after the monsters: the ones just snared, or falling to dust. The game drops the dead in the step they die, so nobody else will draw them
//   NIGHT.busy(m)                                         true while it winds up, slams, flinches, turns, roars or lights up: the compositor should then paint it at its full rate
//   NIGHT.light(m) -> { x, y, k, warm }                   for the compositor's light; NIGHT.clear() for a new round
import { C2Renderer } from './render.js'; import { loadArt, Colossus, TOP } from './colossus.js';
// a renderer that paints straight onto a given context, under the transform it already has. No layer between: the stones go down one by one. Climbing out of the sand it is cut off at the ground
export function pen(art) {
  const R = new C2Renderer(document.createElement('canvas')); new Colossus(art.M, art.img).upload(R);
  R.beginFigure = (x, y, w, h, cut) => { if (!cut) return; const c = R.c, v = R.view; c.save(); R.cut = 1; c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.rect(x * v.s + v.x, y * v.s + v.y, w * v.s, h * v.s); c.clip(); }; R.endFigure = () => { if (R.cut) { R.cut = 0; R.c.restore(); } };
  return { R, on(ctx, f) { const t = ctx.getTransform(); ctx.save(); R.c = R.top = ctx; R.view = R.off = { s: t.a, x: t.e, y: t.f }; try { f(R); } finally { ctx.restore(); } } };
}
export async function nightglass(o = {}) {
  const art = await loadArt(o.base), { R, on } = pen(art), type = o.type || 'golem', figs = new Map(), foes = [], S = { m: null, foes, calm: false }, look = m => { S.m = m; return S; }; let gone = [], n = 0, GG = null;
  const get = m => { let f = figs.get(m); if (!f) { f = new Colossus(art.M, art.img); figs.set(m, f); f.reset(look(m)); f.mark = n; } return f; };          // the first picture may come before the first step
  const mid = () => !GG || GG.wclock === undefined ? 1 : Math.max(0, Math.min(1, (GG.clock - GG.wclock) * 60));                                              // tween() moves G.clock too: that is how far along the picture is
  return { R, art, figs, top: TOP, has: m => m.type === type && !m.dead, clear() { figs.clear(); gone = []; }, get gone() { return gone; },
    step(G, q = {}) {
      GG = G; S.calm = !!q.calm; foes.length = 0; for (const f of G.fighters) foes.push(f); n++; for (const f of gone) f.step(look(f.m)); gone = gone.filter(f => !f.done);
      for (const m of G.monsters) if (m.type === type) { const f = get(m); f.step(look(m)); f.mark = n; }
      for (const [m, f] of figs) if (f.mark !== n) { figs.delete(m); if (m.dead) { f.m = m; f.step(look(m)); gone.push(f); } }
    },
    paint(ctx, m, a = mid()) { const f = get(m); on(ctx, () => f.body(R, look(m), m.x, m.y, a, a)); },
    loose(ctx, back, a = mid()) { on(ctx, () => { for (const f of figs.values()) if (f.fx.length) back ? f.under(R, a) : f.over(R, a); }); },
    ghosts(ctx, a = mid()) { if (gone.length) on(ctx, () => { for (const f of gone) f.draw(R, look(f.m), f.x, f.y, a, a); }); },
    busy(m) { const f = figs.get(m); return !f || f.busy; }, light(m) { const f = figs.get(m); if (!f) return null; const w = Math.max(f.litL, 0.7 * Math.max(0, Math.min(1, f.u))); return { x: m.x + f.face * 5, y: m.y - 24, k: 0.22 + 0.78 * w, warm: w }; } };
}
