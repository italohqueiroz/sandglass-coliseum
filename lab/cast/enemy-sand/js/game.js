// Ships with js/snare.js beside it: the one net, star and blink of a blow that all four enemies share (the same file in every enemy folder; the original is lab/cast/shared/snare.js).
// The Glassback inside the game: one object for every beetle in play. Draws into whatever 2D context it is given, the plain canvas or a sheet of the light compositor. Ring, clasp, stars and health bar stay the game's.
// Five hooks (names as in index.html):
//   1. while loading:                 createGlassbacks({ calm: () => CALM.on }).then(g => { GLASS = g; });          until then GLASS is null and the old drawing stands in
//   2. last line of stepWorld(dt):    if (GLASS) GLASS.step(G);                                                     rounds and the guide's demos both pass here
//      and in update(), in the count: if (GLASS) GLASS.step(G);                                                     next to `for (const m of G.monsters) m.anim += dt`, or they stand frozen until GO
//   3. in advance(), when no round is on: if (GLASS) GLASS.idle(G, dt);                                             the title screen
//   4. in drawMonster, the body:      if (GLASS && m.type === 'beetle') GLASS.draw(ctx, m, G); else { … }           body only, it stays inside the compositor's sheet
//   5. after the loop that draws the monsters: if (GLASS) GLASS.over(ctx, G);                                       glass chips, sand, dust, and the ones just caught or crumbled. They fly too far for a sheet: draw them straight on the visible canvas
//   And in the light compositor's `quick` test: || GLASS && GLASS.busy(m)                                           a bump, a blow, a curl or a turn is painted at full rate; walking is not
import { Glassback, loadArt } from './glassback.js';
import { CtxRenderer } from './ctx.js';
const DT = 1 / 60, BODY = { body: true };
export async function createGlassbacks(o = {}) {
  const art = await loadArt(o.base), R = new CtxRenderer(), figs = new Map(), type = o.type || 'beetle', keyOf = o.key || (m => m), isCalm = typeof o.calm === 'function' ? o.calm : () => !!o.calm; let gone = [], n = 0, tick = 0, acc = 0; R.texture('glassback', art.img); R.texture('glassback.w', art.white); art.on.add(R);
  const foes = [], S = { m: null, foes, calm: false }, look = m => { S.m = m; S.calm = isCalm(); return S; };
  // world: a round, or one of the guide's demos, which borrow G for a moment. Whoever G.player is tells them apart, so neither sweeps away the other's animals
  const get = (m, G) => { const k = keyOf(m); let f = figs.get(k); if (!f) { f = new Glassback(art, { seed: n++ % 97 }); figs.set(k, f); f.reset(look(m)); } f.now = m; f.world = G.player; f.seen = tick; return f; };
  const alpha = G => G.wclock === undefined ? 1 : Math.max(0, Math.min(1, (G.clock - G.wclock) / DT)), here = (f, G) => f.world === G.player;
  const api = {
    step(G) {
      tick++; foes.length = 0; for (const f of G.fighters) foes.push({ x: f.x, y: f.y, hidden: f.burrowT > 0 || f.ghostT > 0 || !!f.onRope }); const live = new Set();
      for (const m of G.monsters) if (m.type === type) { const f = get(m, G); live.add(f); f.step(look(m)); }
      for (const [k, f] of figs) { if (live.has(f)) continue; if (!here(f, G)) { if (tick - f.seen > 600) figs.delete(k); continue; } figs.delete(k); const m = f.now; if (!m.dead) continue;       // gone without dying: a new round, or an online snapshot
        let to = null; for (const p of G.parts) if (p.gem && p.home && Math.abs(p.x - m.x) < 40 && Math.abs(p.y - m.y) < 60) to = p.home; f.event({ k: m.hp > 0 ? 'caught' : 'crumble', to: to && { x: to.x, y: to.y } }, look(m)); gone.push(f); }       // the game filters the dead out in the step they die in, so nobody else will ever draw them
      S.calm = isCalm(); for (const f of gone) if (here(f, G)) f.step(S); gone = gone.filter(f => !f.gone && (here(f, G) || tick - f.seen < 600));
    },
    idle(G, dt) { acc = Math.min(acc + dt, 0.1); while (acc >= DT) { acc -= DT; api.step(G); } },
    draw(ctx, m, G) { const f = get(m, G); R.use(ctx); try { f.draw(R, look(m), m.x, m.y, 1, alpha(G), BODY); } finally { R.done(); } },
    over(ctx, G) { const a = alpha(G); R.use(ctx); try { for (const f of figs.values()) if (here(f, G)) f.drawFx(R, a); for (const f of gone) if (here(f, G)) f.draw(R, S, f.x, f.y, 1, a); } finally { R.done(); } },
    busy(m) { const f = figs.get(keyOf(m)); return !f || f.busy; }, clear() { figs.clear(); gone = []; }, R, figs, get gone() { return gone; },
  };
  return api;
}
