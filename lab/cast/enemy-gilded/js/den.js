// Hooks foxes to the game's own list of monsters. The game keeps its monsters as they are; this only watches them.
//   const den = new Den(await createFigure());  den.upload(R);            once, and again after a lost context
//   den.step(G.monsters, G.fighters, { isWeak, calm });                   every visual step of 1/60 s, after the game's own step
//   den.draw(R, al, alV);                                                 where drawMonster(m) painted the body; the game's own markers (ring, glyph, health bar) go on top afterwards
export class Den {
  constructor(fig, type = 'scarab') { this.fig = fig; this.type = type; this.live = new Map(); this.gone = []; this.spare = [fig]; }
  upload(R) { this.fig.upload(R); }
  clear() { for (const v of this.live.values()) this.spare.push(v.fig); for (const v of this.gone) this.spare.push(v.fig); this.live.clear(); this.gone.length = 0; }       // a new round
  step(monsters, fighters, { isWeak = m => m.hp <= m.maxHp * 0.4, calm = false } = {}) {
    for (const m of monsters) {
      if (m.type !== this.type || m.dead) continue; let v = this.live.get(m);
      if (!v) { const fig = this.spare.pop() || this.fig.clone(); v = { fig, S: { m, prey: null, soft: false, calm }, x: m.x, y: m.y, px: m.x, py: m.y }; fig.reset(v.S); if (m.grow < 0.5) fig.event({ k: 'spawn' }, v.S); this.live.set(m, v); }
      let d = 1e9, prey = null; for (const f of fighters) { if (Math.abs(f.y - m.y) > 50 || f.burrowT > 0 || f.ghostT > 0) continue; const q = f.x - m.x; if (Math.abs(q) < d) { d = Math.abs(q); prey = q * m.dir; } }                // whom it can see: the same test the game makes
      v.S.prey = prey; v.S.soft = isWeak(m); v.S.calm = calm; v.px = v.x; v.py = v.y; v.x = m.x; v.y = m.y; if (Math.abs(v.x - v.px) > 60) { v.px = v.x; v.py = v.y; } v.fig.step(v.S);
    }
    for (const [m, v] of this.live) if (m.dead || !monsters.includes(m)) { this.live.delete(m); v.px = v.x; v.py = v.y; if (!m.dead) { this.spare.push(v.fig); continue; } v.fig.event({ k: m.hp > 0 ? 'captured' : 'crumbled' }, v.S); this.gone.push(v); }      // gone but not dead: the round was reset
    for (const v of this.gone) v.fig.step(v.S); if (this.gone.length) this.gone = this.gone.filter(v => { if (!v.fig.done()) return true; this.spare.push(v.fig); return false; });
  }
  draw(R, al, alV = al, UI) { const one = v => v.fig.draw(R, v.S, v.px + (v.x - v.px) * al, v.py + (v.y - v.py) * al, al, alV, UI); for (const v of this.gone) one(v); for (const v of this.live.values()) one(v); }
  // where its light is and how strong: it dies with the falling sand. For a light compositor
  lights(out = []) { for (const v of this.live.values()) out.push({ x: v.x, y: v.y - 18, k: 1 - v.fig.dry }); return out; }
}
