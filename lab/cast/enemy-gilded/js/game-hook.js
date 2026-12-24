// Ships with js/snare.js beside it: the one net, star and blink of a blow that all four enemies share (the same file in every enemy folder; the original is lab/cast/shared/snare.js).
// For a game that paints its monsters on a Canvas 2D context in world units (drawMonster, or a cell of the light compositor). With a WebGL2 figure renderer use den.js directly.
//   const NOON = await noonday();                            once, while loading; until it is there the old drawing carries on
//   NOON.step(G, { isWeak, calm: CALM.on });                 at the end of every update of 1/60 s. It only looks: never writes to G, never calls the game's dice
//   if (NOON.has(m)) NOON.paint(ctx, m, a);                  in drawMonster(m), in place of the body. a: 0..1 between the last two steps
//   NOON.ghosts(ctx, a);                                     after the monsters: the one just snared, or running down into sand
//   NOON.light(m) -> { x, y, k }                             its light; k falls to 0 as the sand stops. NOON.top: where the health bar goes. NOON.cell: the box it needs in a painted cell. NOON.clear(): a new round
import { C2Renderer } from './render.js'; import { createFigure, TOP, CELL } from './fox.js'; import { Den } from './den.js';
export async function noonday() {
  const den = new Den(await createFigure()), R = new C2Renderer(document.createElement('canvas')); den.upload(R);
  const one = (v, a) => v.fig.draw(R, v.S, v.px + (v.x - v.px) * a, v.py + (v.y - v.py) * a, a, a);
  return { R, den, top: TOP, cell: CELL, step: (G, o) => den.step(G.monsters, G.fighters, o), has: m => den.live.has(m), clear: () => den.clear(),
    paint(ctx, m, a = 1) { const v = den.live.get(m); if (v) R.on(ctx, () => one(v, a)); },
    ghosts(ctx, a = 1) { if (den.gone.length) R.on(ctx, () => { for (const v of den.gone) one(v, a); }); },
    light(m) { const v = den.live.get(m); return v ? { x: v.x, y: v.y - 18, k: 1 - v.fig.dry } : null; } };
}
