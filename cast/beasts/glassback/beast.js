// Plugs the Glassback Armadillo in as MONSTERS.beetle (tier Sand). The worked example of lab/integrate/BEAST-HOOKS.md.
// js/glassback.js, js/chain.js, js/snare.js and art/ are the lab's (lab/cast/enemy-sand), byte for byte. js/quick.js is the game's: the same figure with fewer strokes.
import { pace, turn } from '../../lean.js'; import { loadArt } from './js/glassback.js'; import { Pen, QuickGlass } from './js/quick.js';
const BODY = { body: true };                                 // chips, sand and dust are left to air()
export async function load(env) {
  const art = await loadArt(); await turn(); const R = await new Pen().ink(art); let n = 0, wait = 0;
  class Figure {
    constructor() { this.waited = false; this.g = new QuickGlass(art, { seed: n++ % 97 }); this.g.few = env.phone(); }
    get busy() { const g = this.g; if (g.end) return g.end.k === 'caught' || g.end.t < 0.4; return g.bumpT < 0.2 || Math.abs(g.face) < 0.99 || g.hurtT < 0.14; }      // the bump and the turn: a blow, a shove and a birth the game sees by itself. Everything else reads as well fifteen times a second, and this is the most numerous of all
    get gone() { return this.g.gone; }
    get loose() { return this.g.fx.length > 0; }           // glass and sand in the air: they move on every picture
    reset(S) { this.g.reset(S); }
    step(S) { this.g.step(S); }                              // it reads blows, bites and turns off S.m by itself
    end(how, S) { this.g.event({ k: how === 'caught' ? 'caught' : 'crumble', to: S.to }, S); }
    paint(c, S, x, y, a) { R.fine = env.phone() ? env.cell() : 0; R.icy = !this.g.end && this.g.cold > 0.3; R.use(c); try { this.g.draw(R, S, x, y, a, a, BODY); } finally { R.icy = false; R.done(); } }      // icy: under frost every piece comes from the pale blue copy
    air(c, over, a) { const g = this.g; if (!g.fx.length || !g.fx.some(p => (p.k === 'puff') !== !!over && !(p.k === 'grain' && env.slow()))) return; R.use(c); g.R = R; g.white = 0; g.fade = 1; try { g.effects(!over, a); } finally { R.done(); } }      // dust behind the nomads, glass and grains in front
  }
  const now = []; if (env.phone()) for (const crack of [0, 1, 2]) for (const eye of ['wary', 'look', 'calm']) for (const kind of ['walk', 'rest']) (globalThis.LOAD && LOAD.on ? f => now.push(f) : f => setTimeout(f, wait += 90))(() => { const k = env.cell(); pace(1); if (k) R.film(kind, eye, crack, k); }); for (const [i, f] of now.entries()) { f(); if (LOAD.on) { LOAD.done('beetle', 0.5 + i / 36); await LOAD.rest(); } }      // the films are taken one by one while the title is up, not when the first of them is needed
  return { make: () => new Figure(), R, top: 30, crown: [13, 27], cell: { x: 35, up: 38, down: 11 }, farewell: { x: 39, up: 56, down: 24 }, cost: 45 };
}
