// All eight figures behind one switch and one renderer (render.js beside this file). The lab's own loader: createSim is only the test page's nomad, the game brings its own.
// Nomads: nomad(id) -> { id, S, FIG }. Enemies: herds() -> one object per type, all with the same four calls: step(G), paint(R, m, a), after(R, a), clear().
import { loadFigure as openFigure } from '../you/js/zahra.js'; import { You } from '../you/js/you.js';
import { createFigure as zahra } from '../zahra/js/nomad.js'; import { createFigure as odo } from '../odo/js/odo.js'; import { createFigure as kessa } from '../kessa/js/kessa.js';
import { Glassback, loadArt as sandArt } from '../enemy-sand/js/glassback.js'; import { loadEmber, Forgetails } from '../enemy-ember/js/ember.js'; import { loadArt as nightArt, Colossus } from '../enemy-obsidian/js/colossus.js'; import { createFigure as fox } from '../enemy-gilded/js/fox.js'; import { Den } from '../enemy-gilded/js/den.js';
import { createSim } from '../you/js/sim.js'; const isWeak = m => m.hp <= m.maxHp * 0.4;
const Q = new URLSearchParams(); export const NOMADS = ['you', 'zahra', 'odo', 'kessa'], BEASTS = ['beetle', 'imp', 'golem', 'scarab'];
const base = d => new URL(`../${d}/art/`, import.meta.url).href;
export const MAKE = { you: () => openFigure(You, base('you'), 'you'), zahra: () => zahra(), odo: () => odo(Q), kessa: () => kessa(Q) };
export async function nomad(id) { const FIG = await MAKE[id](), S = createSim(); S.dummies = []; S.toys = true; FIG.reset(S); return { id, S, FIG }; }
export async function herds() {
  const [sand, ember, night, foxy] = await Promise.all([sandArt(), loadEmber(base('enemy-ember')), nightArt(), fox()]), H = {};
  { const figs = new Map(); let gone = [], n = 0; const S = m => ({ m, foes: H.foes || [], calm: !!H.calm }), get = m => { let f = figs.get(m); if (!f) { f = new Glassback(sand, { seed: n++ }); figs.set(m, f); f.reset(S(m)); } return f; };
    H.beetle = { figs, get, upload(R) { const k = Object.values(R.tex).length; new Glassback(sand, {}).upload(R); }, step(G) { H.foes = G.fighters.map(f => ({ x: f.x, y: f.y, hidden: false })); for (const m of G.monsters) if (m.type === 'beetle') get(m).step(S(m)); for (const [m, f] of figs) if (!G.monsters.includes(m)) { figs.delete(m); if (m.dead) { f.event({ k: m.hp > 0 ? 'caught' : 'crumble', to: null }, S(m)); gone.push(f); } } for (const f of gone) f.step({ m: null }); gone = gone.filter(f => !f.gone); },
      paint(R, m, a = 1) { const f = get(m); f.draw(R, S(m), f.px + (f.x - f.px) * a, f.py + (f.y - f.py) * a, a, a); }, after(R, a = 1) { for (const f of gone) f.draw(R, null, f.x, f.y, a, a); }, clear() { figs.clear(); gone = []; } }; }
  { const pack = new Forgetails(ember), S = { noRing: true, noPool: false, noFx: false }; H.imp = { figs: pack.figs, pack, S, upload: R => ember.upload(R), step: G => pack.step(G, { calm: !!H.calm, soft: isWeak }), paint: (R, m, a = 1) => pack.draw(R, m, S, m.x, m.y, a), after: (R, a = 1) => pack.drawGhosts(R, a), clear: () => pack.clear() }; }
  { const figs = new Map(); let gone = []; const S = { m: null, foes: [], calm: !!H.calm }, look = m => { S.m = m; return S; }, get = m => { let f = figs.get(m); if (!f) { f = new Colossus(night.M, night.img); figs.set(m, f); f.reset(look(m)); } return f; };
    H.golem = { figs, get, upload: R => new Colossus(night.M, night.img).upload(R), step(G) { S.foes = G.fighters; for (const m of G.monsters) if (m.type === 'golem') get(m).step(look(m)); for (const [m, f] of figs) if (!G.monsters.includes(m)) { figs.delete(m); if (m.dead) { f.m = m; f.step(look(m)); gone.push(f); } } for (const f of gone) f.step(look(f.m)); gone = gone.filter(f => !f.done); },
      paint(R, m, a = 1) { const f = get(m); f.draw(R, look(m), f.px + (f.x - f.px) * a, m.y, a, a); }, after(R, a = 1) { for (const f of gone) f.draw(R, look(f.m), f.x, f.y, a, a); }, clear() { figs.clear(); gone = []; } }; }
  { const den = new Den(foxy); H.scarab = { figs: den.live, den, upload: R => den.upload(R), step: G => den.step(G.monsters, G.fighters, { isWeak, calm: !!H.calm }), paint(R, m, a = 1) { const v = den.live.get(m); if (v) v.fig.draw(R, v.S, v.px + (v.x - v.px) * a, v.y, a, a); }, after(R, a = 1) { for (const v of den.gone) v.fig.draw(R, v.S, v.x, v.y, a, a); }, clear: () => den.clear() }; }
  return H;
}
