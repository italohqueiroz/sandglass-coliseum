// Plugs the Nightglass Colossus in as MONSTERS.golem (tier Obsidian, worth 4). See lab/integrate/BEAST-HOOKS.md.
// js/colossus.js and js/snare.js are the lab's (lab/cast/enemy-obsidian), byte for byte. js/quick.js is the game's: the same figure, one stroke a stone, from the ready-made sheet in art/.
import { turn } from '../../lean.js'; import { TOP } from './js/colossus.js'; import { loadSheet, Ink, QuickColossus, rime } from './js/quick.js';
const unit = v => v < 0 ? 0 : v > 1 ? 1 : v;
export async function load(env) {
  const sheet = await loadSheet(); await turn(); const ink = new Ink(sheet.im); { const c = rime(sheet.im, 0.42); ink.ice = c; if (typeof createImageBitmap === 'function') createImageBitmap(c).then(b => { ink.ice = b; }, () => {}); } let veil = 0.3;
  class Figure {
    constructor() { this.waited = false; this.f = new QuickColossus(sheet); }
    // painted at the full rate only while something would be missed: the fists going up at somebody, the slam and the third of a second after it, a turn, the start of the roar, the light spreading through it. A blow, a shove and a birth the game sees by itself; walking, breathing, fists held high and lowered again read as well at half of it
    get busy() { const f = this.f; if (f.end) return f.end === 'captured' || f.endT < 0.8; return f.slam >= 0 ? f.hit < 12 : f.threat && f.u < 0.96 || Math.abs(f.face) < 0.98 || f.roarT > 0.03 && f.roarT < 0.2 || f.litL > 0 && f.litL < 1; }
    get gone() { return !!this.f.done; }
    get loose() { return this.f.fx.length > 0; }           // chips and dust in the air: they move on every picture
    reset(S) { this.f.done = false; this.f.reset(S); }
    step(S) { this.f.few = env.slow(); this.f.step(S); }                              // it reads blows, bites and turns off S.m by itself
    end(how, S) { this.f.event({ k: how === 'caught' ? 'captured' : 'crumble' }, S); }
    paint(c, S, x, y, a) {
      const f = this.f; ink.on(c); ink.icy = !f.end && f.sp.ice.at(a) > 0.35; try { f.body(ink, S, x, y, a, a); } finally { ink.off(); }
      veil = 0.3 - 0.25 * this.shine();
    }
    shine() { const f = this.f; return unit(Math.max(f.litL, 0.6 * f.hot)); }
    look() { const f = this.f, L = this.L || (this.L = { recv: 1.2, moon: 0.9, emis: 0.3, r: 1, b: 1, sat: 1.05, glow: 0.14, rim: 1.4 }); L.emis = f.end === 'captured' ? 0.6 : 0.3 + 0.4 * this.shine() + (f.pl > 0.3 ? 0.6 : 0); return L; }      // computers: a lantern of its own shines through the glass, and a blow is pale
    air(c, over, a) { const f = this.f; if (over ? !(f.end === 'crumble' || f.fx.some(e => !e.back)) : !f.fx.some(e => e.back)) return; ink.on(c); try { over ? f.over(ink, a) : f.under(ink, a); } finally { ink.off(); } }      // the ring of the slam behind the nomads; chips, dust and the light that leaves a dead one in front
    light() { const f = this.f, w = Math.max(f.litL, 0.7 * unit(f.u)); return { x: f.face * 5, y: -24, k: 0.22 + 0.78 * w }; }      // faint in the dark glass, up with the fists, and full while it is a lantern
  }
  return {
    make: () => new Figure(), ink, top: TOP, crown: [11, 54], cell: { x: 51, up: 81, down: 6 }, farewell: { x: 75, up: 101, down: 42 }, cost: 65,
    // the more it shines by itself, the less the night dims it. Phones: light.js asks for the veil right after painting a body, so it is always the veil of that body
    get veil() { return veil; },
  };
}
