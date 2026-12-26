// The painted beasts, inside the game. index.html and light.js know only this file (their side: search for BEASTS there; the guide: lab/integrate/BEAST-HOOKS.md).
// Each tier is one line below: the key is the one in MONSTERS, the file is what plugs a creature in. A tier without a line, or whose files do not load, keeps the drawing it has always had.
const WHO = {
  beetle: './beasts/glassback/beast.js',      // Sand, worth 1: the Glassback Armadillo
  imp: './beasts/forge/beast.js',             // Ember, worth 2: the Forge Scorpion
  golem: './beasts/colossus/beast.js',        // Obsidian, worth 4: the Nightglass Colossus
  scarab: './beasts/fox/beast.js',            // Gilded, worth 6: the Noonday Fox
};
/* A beast.js exports load(env) -> a kit: { make() a new figure, top, cell, ... }. A figure answers to reset(S), step(S), end(how, S), paint(ctx, S, x, y, a), and, if it has them, air(), busy, light().
   S.m is not the game's monster but a copy of it made each step, so no figure can ever write into a round. Everything the game asks of any creature is done here, once for all of them. */
import { pace } from './lean.js';      // the creatures' tails are chains too (cast/chain.js), and they always go one tick at a time: pace(1) before any of them moves or is drawn
const DT = 1 / 60, NOBODY = {}, LONG = 4;      // LONG: seconds after which a farewell that never says it is over is over

// One figure and the monster it stands for
class Beast {
  constructor(kit, m, w, env) {
    this.kit = kit; this.env = env; this.w = w; this.fig = kit.make(); this.away = false; this.mark = 0; this.ghost = undefined; this.t = 0; this.n = 0; this.q = [0, 1, 2, 3, 4, 5, 6, 7].map(() => ({ x: 0, y: 0, kx: 0, idle: false, atkCd: 0, anim: 0, foes: null })); this.me = { type: m.type, def: m.def, r: m.r, maxHp: m.maxHp, dead: false, x: 0, y: 0, dir: 1, hp: 0, kx: 0, idle: false, flash: 0, atkCd: 0, grow: 0, anim: 0, plat: null, daze: 0, chill: 0, breakT: 0, graceT: 0, foeT: 0 };
    this.S = { m: this.me, foes: w.foes, soft: false, ring: false, calm: w.calm, to: null }; this.look(m); this.fig.reset(this.S);
  }
  look(m) {
    const o = this.me, S = this.S; o.x = m.x; o.y = m.y; o.dir = m.dir; o.hp = m.hp; o.kx = m.kx; o.idle = m.idle; o.flash = m.flash; o.atkCd = m.atkCd; o.grow = m.grow; o.anim = m.anim; o.plat = m.plat;
    o.daze = m.daze || 0; o.chill = m.chill || 0; o.breakT = m.breakT || 0; o.graceT = m.graceT || 0; o.foeT = m.foeT || 0; S.soft = this.env.soft(m); S.ring = this.env.ring(m); S.calm = this.w.calm;
  }
  // back in view after a while: it stands where it is now, and a few steps along its way here set legs and tail going
  wake(m) { this.away = false; this.n = 0; this.S.foes = this.w.foes; this.look(m); const o = this.me, v = m.idle || m.daze > 0 ? 0 : m.dir * m.def.speed * (this.S.soft ? 0.3 : 0.7); o.x = m.x - v * DT * 6; this.fig.reset(this.S); for (let i = 5; i > 0; i--) { o.x = m.x - v * DT * i; this.fig.step(this.S); } o.x = m.x; }
  step(m) {
    if (this.away) this.wake(m); const o = this.me;
    // On a phone a calm one is painted fifteen times a second. Its steps are not lost, they wait: what it did is noted down each tick, and the steps are made in a row just before it is painted (four at most with a nomad near, else seven), the same sums on the same numbers. A step that follows another of its kind costs less than one that comes alone, between everything else a picture needs: light.js paints all of one kind on the same frame for that (beastLane).
    // Whoever is struck, shoved, dazed, frozen, turning, just born, busy or has loose bits in the air is stepped on every tick. A figure whose loose bits can fly on by themselves has drift(): sparks go on every tick, the body waits, but only while nobody is near: a scorpion's tail goes up as a warning, and that may not come late
    if (this.env.slow() && m.hp === o.hp && m.dir === o.dir && !(m.flash > 0) && !(m.daze > 0) && !(m.chill > 0) && m.grow >= 1 && m.kx > -1 && m.kx < 1 && m.atkCd <= o.atkCd && !this.fig.busy && (!this.fig.loose || this.fig.drift && this.alone(m))) {
      if (this.fig.drift) this.fig.drift(); const q = this.q[this.n++]; q.x = m.x; q.y = m.y; q.kx = m.kx; q.idle = m.idle; q.atkCd = o.atkCd = m.atkCd; q.anim = m.anim; q.foes = this.w.foes; if (this.n === 7 || this.n >= 4 && !this.alone(m)) this.catchUp(m); return; }
    if (this.n) this.catchUp(m); this.S.foes = this.w.foes; this.look(m); this.fig.step(this.S);
  }
  // nobody near enough to be hunted before the next picture: 230 is the 170 at which they notice somebody, and what the two can run towards each other in seven ticks
  alone(m) { for (const f of this.w.foes) if (Math.abs(f.x - m.x) < 230 && Math.abs(f.y - m.y) < 90 || f.air && Math.abs(f.x - m.x) < 110 && (f.y < m.y ? f.y > m.y - 160 : f.vy < 0 && f.vy * f.vy >= 3000 * (f.y - m.y - 30))) return false; return true; }
  // the steps that are waiting. m: the monster itself, for the two things that can change with nothing else about it (limp, ringed); left out, they stay
  catchUp(m) { const o = this.me, S = this.S, n = this.n; this.n = 0; if (m) { S.soft = this.env.soft(m); S.ring = this.env.ring(m); } S.calm = this.w.calm; this.fig.waited = true; for (let i = 0; i < n; i++) { const q = this.q[i]; o.x = q.x; o.y = q.y; o.kx = q.kx; o.idle = q.idle; o.atkCd = q.atkCd; o.anim = q.anim; S.foes = q.foes; this.fig.step(S); } this.fig.waited = false; }
  // the game drops the dead in the very step they die. What is left of them for a second is drawn for this stand-in: a thing in the arena like any other, but nobody can hit it, count it or light it by mistake
  end(m) {
    if (this.n) this.catchUp(null); this.S.foes = this.w.foes; this.look(m); this.me.dead = true; const how = m.hp > 0 ? 'caught' : 'crumbled', s = this.w.at(m); if (how === 'caught') this.S.to = s;
    this.ghost = { ghost: this, how, type: m.type, def: m.def, plat: m.plat, x: m.x, y: m.y, r: m.r, dir: m.dir, hp: 1, maxHp: 1, kx: 0, idle: true, flash: how === 'caught' ? 0 : 0.12, atkCd: 0, grow: 1, anim: 0, daze: 0, chill: 0, dead: true }; this.fig.end(how, this.S); return this.ghost;
  }
  over() { this.t += DT; this.ghost.flash = Math.max(0, this.ghost.flash - DT); this.S.calm = this.w.calm; this.fig.step(this.S); return this.fig.gone || this.t > LONG; }
}

export function loadBeasts(env) {
  const kits = {}, broken = {}, worlds = new WeakMap(), list = [], lamp = { x: 0, y: 0, k: 1 }; let acc = 0;
  const lost = (type, e, when) => { delete kits[type]; broken[type] = when + ': ' + (e && e.message || e); console.warn('painted ' + type + ' failed (' + when + '), the old drawing stands in: ' + (e && e.stack || e)); };
  const ready = Promise.all(Object.entries(WHO).map(async ([type, file]) => { for (let n = 0; ; n++) try { const kit = await (await import(n ? file + '?again=' + n : file)).load(env); kit.type = type; kits[type] = kit; return; } catch (e) { if (n === 2) { lost(type, e, 'loading'); return; } await new Promise(r => setTimeout(r, 1500 * (n + 1))); } }));      // each comes in as soon as it is there
  // a round, the title's scene, one run of a demo: each has its own nomads, so whoever G.player is tells them apart. When a world is forgotten its creatures go with it
  const world = G => { const k = G.player || NOBODY; let w = worlds.get(k); if (!w) worlds.set(k, w = { live: new Map(), ghosts: [], foes: [], past: [[], [], [], [], [], [], [], []], calm: false, n: 0, gems: null, at(m) { for (const p of w.gems) if (p.gem && p.home && Math.abs(p.x - m.x) < 40 && Math.abs(p.y - m.y) < 60) return { x: p.home.x, y: p.home.y }; return null; } }); return w; };
  const get = (w, m) => { const kit = kits[m.type]; if (!kit) return null; let a = w.live.get(m); if (!a) { a = new Beast(kit, m, w, env); a.mark = w.n; w.live.set(m, a); } return a; };
  const lib = {
    kits, broken, ready, slow: env.slow, kit: m => kits[m.type] || null,
    // at the end of every step of a round, of its count and of a demo. Whoever is off the screen rests, and costs nothing
    step(G, calm) {
      pace(1); const w = world(G); w.calm = calm; w.n++; const F = w.foes = w.past[w.n & 7]; w.gems = G.parts; F.length = G.fighters.length; for (let i = 0; i < F.length; i++) { const f = G.fighters[i], o = F[i] || (F[i] = {}); o.x = f.x; o.y = f.y; o.vx = f.vx; o.vy = f.vy; o.air = !f.grounded && !f.onRope; o.dir = f.dir; o.stun = f.stun; o.burrowT = f.burrowT; o.ghostT = f.ghostT; o.onRope = !!f.onRope; o.inv = Math.max(f.inv, f.dashT); o.hidden = f.burrowT > 0 || f.ghostT > 0 || !!f.onRope; }
      for (const m of G.monsters) { if (!kits[m.type]) continue; if (!env.near(m)) { const a = w.live.get(m); if (a) { a.away = true; a.n = 0; a.mark = w.n; } continue; } try { const a = get(w, m); a.mark = w.n; a.step(m); } catch (e) { lost(m.type, e, 'step'); } }
      for (const [m, a] of w.live) if (a.mark !== w.n) { w.live.delete(m); if (m.dead && !a.away && kits[m.type] === a.kit) try { w.ghosts.push(a.end(m)); } catch (e) { lost(m.type, e, 'end'); } }      // gone without dying: a new round
      let n = 0; for (const g of w.ghosts) { if (kits[g.type] !== g.ghost.kit) continue; try { if (!g.ghost.over()) w.ghosts[n++] = g; } catch (e) { lost(g.type, e, 'farewell'); } } w.ghosts.length = n;
    },
    idle(G, dt, calm) { acc = Math.min(acc + dt, 0.1); while (acc >= DT) { acc -= DT; this.step(G, calm); } },                       // the title's scene has no steps of its own
    // who is worth drawing: the monsters near the screen, and the farewells
    cast(G) { const w = world(G); let n = 0; for (const m of G.monsters) if (env.near(m)) list[n++] = m; for (const g of w.ghosts) if (env.near(g)) list[n++] = g; list.length = n; return list; },
    // the body, with the world's own coordinates on ctx: on the arena, or in a cell of light.js
    paint(ctx, m, G) { const a = m.ghost || get(world(G), m); if (!a) return; pace(1); try { if (a.away) a.wake(m); if (a.n) a.catchUp(m); a.fig.paint(ctx, a.S, m.x, m.y, env.alpha()); } catch (e) { lost(m.type, e, 'paint'); } },
    // what flies round them: chips, sand, sparks. Straight on the arena, behind the nomads (over 0) and in front of them (1), on every frame
    air(ctx, G, over) { pace(1); const w = world(G), al = env.alpha(), one = a => { if (a.away || !a.ghost && !a.fig.loose || !a.fig.air || kits[a.kit.type] !== a.kit) return; try { a.fig.air(ctx, over, al); } catch (e) { lost(a.kit.type, e, 'air'); } }; for (const a of w.live.values()) one(a); for (const g of w.ghosts) one(g.ghost); },
    busy(m, G) { const a = m.ghost || world(G).live.get(m); return !!a && !a.away && !!a.fig.busy; },                  // must it be painted at the full rate just now?
    light(m, up, G) { const a = world(G).live.get(m), q = a && !a.away && a.fig.light ? a.fig.light() : null; lamp.x = m.x + (q ? q.x : 0); lamp.y = m.y + (q ? q.y : -up); lamp.k = q ? q.k : 1; return lamp; },      // where its own light hangs and how strong it burns, 1 as always
    shine(m, G) { const a = m.ghost || world(G).live.get(m); return a && a.fig.look && kits[m.type] === a.kit ? a.fig.look() : kits[m.type] ? kits[m.type].look : null; },      // computers: how its paint takes the light just now. A figure that has look() answers for itself, or else its kit does for the whole tier
    look: (m, G) => { const a = m.ghost || world(G).live.get(m); return a ? a.S : null; }, ghosts: G => world(G).ghosts, count: G => world(G).live.size,      // for tests
  };
  return lib;
}
