// Plugs the Forge Scorpion in as MONSTERS.imp (tier Ember). The contract: lab/integrate/BEAST-HOOKS.md.
// js/ember.js, js/chain.js, js/snare.js and art/ are the lab's (lab/cast/enemy-ember), byte for byte. js/quick.js is the game's: the same figure with less work.
import { turn } from '../../lean.js'; import { loadEmber, hunt } from './js/ember.js'; import { Ink, Brush, QuickEmber } from './js/quick.js';
export async function load(env) {
  const art = await loadEmber(); await turn(); const B = new Brush(await new Ink().load(art));
  class Figure {
    constructor() { this.waited = false; this.c = { eta: Infinity, alert: false, calm: false, soft: false }; this.gone = false; this.lamp = { x: 0, y: 0, k: 1 }; }
    get busy() { return this.f.busy; }
    get loose() { return this.f.fx.length > 0; }           // sparks and smoke in the air: they move on every picture
    reset(S) { const few = env.phone(); if (few) { if (env.slow() && B.ink.full) B.ink.spare(); } B.ink.min = few || !B.ink.whole() ? 1 : 0; this.f = new QuickEmber(art, S.m, few, env.slow(), env.clock); }
    drift() { if (this.f.fx.length) this.f.drift(); }      // the sparks go on by one tick; the body's step for it comes later (waited) and leaves them alone
    step(S) { const f = this.f; f.waited = this.waited; const c = this.c; if (f.gone) { this.gone = !f.stepGone(S.calm); return; } c.calm = S.calm; c.soft = S.soft; hunt(S.m, S.foes, c, S.soft); f.step(S.m, c); }      // it reads blows, bites and turns off S.m by itself; hunt: how soon it could bite somebody, so the tail goes up first
    end(how) { this.f.end(how === 'caught' ? 'caught' : 'dust'); }
    paint(c, S, x, y, a) { B.use(c); try { this.f.paint(B, x, y, a, c.canvas.isConnected); } finally { B.done(); } }      // light.js lights the ground under it: the painted pool is for canvases that are on the page themselves, the arena without WebGL2 and the demos
    air(c, over, a) { if (this.f.fx.length) this.f.air(c, over, a, B.ink); }      // smoke and dust behind the nomads, sparks and grains in front
    light() { const q = this.f.light(), l = this.lamp; l.x = q.x - this.f.x; l.y = q.y - this.f.y; l.k = q.k; return l; }      // it burns higher as the hammer goes up, and goes out with the forge
  }
  return { make: () => new Figure(), brush: B, top: 58, crown: [16, 30], veil: 0.28, cell: { x: 63, up: 75, down: 8 }, farewell: { x: 96, up: 96, down: 35 }, cost: 70, look: { emis: 0.2 } };
}
