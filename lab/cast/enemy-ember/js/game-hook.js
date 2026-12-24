// Ships with js/snare.js beside it: the one net, star and blink of a blow that all four enemies share (the same file in every enemy folder; the original is lab/cast/shared/snare.js).
// The one file the game talks to. It turns the figure into what drawMonster() needs: something painted on whatever Canvas 2D context is current, in world units.
//   const FORGE = await forgetails();                      once, at load (until then the old drawing carries on)
//   FORGE.step(G, { calm, soft: isWeak });                 at the end of every update(STEP). Only looks, never touches G
//   if (FORGE.has(m)) FORGE.paint(ctx, m, a);              in drawMonster(m), in place of the body. a: how far between the last two steps this picture is (the value tween() was given)
//   FORGE.ghosts(ctx, a);                                  after the monsters: the ones just snared or beaten to dust
//   FORGE.busy(m)                                          true while it winds up, strikes, turns or goes out: the compositor should paint it 30 times a second then, on every tier
//   FORGE.light(m)                                         { x, y, k } of the forge, for the compositor's light on MONSTERS.imp
import { C2Renderer } from './render.js'; import { loadEmber, Forgetails, onContext, TOP } from './ember.js';
export async function forgetails(base) {
  const art = await loadEmber(base), R = new C2Renderer(document.createElement('canvas')), pack = new Forgetails(art), S = { noRing: true, noPool: false, noFx: false }; art.upload(R);
  return { R, pack, art, top: TOP, has: m => pack.figs.has(m), step: (G, o) => pack.step(G, o), clear: () => pack.clear(), busy: m => pack.busy(m),
    paint(ctx, m, a = 1, o) { onContext(R, ctx, () => pack.draw(R, m, Object.assign(S, o), m.x, m.y, a)); },
    ghosts(ctx, a = 1) { if (pack.ghosts.length) onContext(R, ctx, () => pack.drawGhosts(R, a)); },
    light: m => { const f = pack.figs.get(m); return f ? f.light() : null; } };
}
