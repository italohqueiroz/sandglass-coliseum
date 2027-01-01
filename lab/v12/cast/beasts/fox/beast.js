// Plugs the Noonday Fox in as MONSTERS.scarab (tier Gilded). The guide: lab/integrate/BEAST-HOOKS.md; its notes and proof: lab/integrate/fox/.
// js/chain.js, js/snare.js and art/ are the lab's (lab/cast/enemy-gilded), byte for byte, and js/fox.js but for its last line. js/quick.js is the game's: the same figure with a pen for the cells of light.js.
import { turn } from '../../lean.js'; import { createFigure, TOP } from './js/fox.js'; import { Pen, QuickFox, REACH } from './js/quick.js';
export async function load(env) {
  const { M, img } = await createFigure(); await turn(); const pen = await new Pen().ink(M, img);
  class Figure {
    constructor() { this.waited = false; this.f = new QuickFox(M, pen); this.T = { m: null, prey: null, soft: false, calm: false }; }
    // whom it can see: the game's own test. Somebody on a rope makes it look, but it cannot bite him, so it does not bare its teeth at him either: he counts as too far for that
    tell(S) {
      const T = this.T, m = S.m, f = this.f; T.m = m; T.soft = S.soft; T.calm = S.calm; T.prey = null; let d = 1e9; for (const o of S.foes) { if (Math.abs(o.y - m.y) > 50 || o.burrowT > 0 || o.ghostT > 0) continue; const q = o.x - m.x, r = o.onRope ? Math.max(131, Math.abs(q)) : Math.abs(q); if (r < d) { d = r; T.prey = (q < 0 ? -r : r) * m.dir; } }
      f.few = env.phone(); f.thin = env.thrift(); f.deep = !f.few && env.cell() > 2.4; return T;
    }
    get gone() { return !!this.f.done(); }                   // no busy: light.js paints the gilded one thirty times a second whatever it does
    get loose() { return true; }                            // painted thirty times a second and always trailing sand: stepped on every tick
    reset(S) { this.f.reset(this.tell(S)); if (S.m.grow < 0.5) this.f.event({ k: 'spawn' }, this.T); }
    step(S) { this.f.step(this.tell(S)); }                   // it reads blows, bites and turns off S.m by itself
    end(how, S) { this.f.event({ k: how === 'caught' ? 'captured' : 'crumbled' }, this.tell(S)); }
    paint(c, S, x, y, a) { this.f.paint(c, this.T, x, y, a); }
    air(c, over, a) { this.f.air(c, over, a); }
    light() { return { x: 0, y: -18, k: 1 - this.f.dry }; }      // it shines with the sand that runs from its tail, and goes out with it
  }
  return { make: () => new Figure(), pen, top: TOP, crown: [16, 34], cell: { x: REACH, up: 58, down: 7 }, farewell: { x: REACH, up: 64, down: 34 }, cost: 85, look: { recv: 0.52, moon: 0.7, sat: 1.1, glow: 0.12, emis: 0.22, rim: 1.1 } };
}
