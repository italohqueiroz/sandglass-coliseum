// The game's own rules for this monster, copied line for line from index.html (MONSTERS.imp, newMonster, hitMonster, capture and the patrol block of stepWorld) so that the lab shows the real behaviour. Only for the test page: the game keeps its own.
export const IMP = { name: 'Ember Scorpion', hp: 60, r: 17, speed: 104, worth: 2, aggro: true };
export const WEAK_AT = 0.4, GRACE = 0.5, FADE_PREY = 0.9077202433980235, sign = v => v < 0 ? -1 : 1;
let seed = 37; export const reseed = s => { seed = s; }, roll = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, rollIn = (a, b) => a + (b - a) * roll();
export const newMonster = (plat, x, dir) => ({ type: 'imp', def: IMP, plat, x, y: plat.y, kx: 0, r: IMP.r, hp: IMP.hp, maxHp: IMP.hp, dir: dir || (roll() < 0.5 ? -1 : 1), wt: rollIn(0.5, 2), idle: false, flash: 0, atkCd: 0, grow: 0, anim: rollIn(0, 10), foe: null, foeT: 0, dead: false });
export const isWeak = m => m.hp <= m.maxHp * WEAK_AT;
export function hitMonster(G, f, m, dmg, dir, w = 'staff') {
  if (m.dead) return; const was = isWeak(m); m.hp -= dmg; if (!was || G.clock < (m.graceT || 0)) m.hp = Math.max(1, m.hp); if (!was && isWeak(m)) m.graceT = G.clock + GRACE;
  m.flash = 0.12; m.kx += dir * (w === 'hammer' ? 260 : w === 'fan' ? 60 : 150); m.foe = f; m.foeT = 4; if (G.clock > (m.flinchLock || 0)) { m.atkCd = Math.max(m.atkCd, 0.22); m.flinchLock = G.clock + 1.1; }
  if (w === 'hammer') { m.daze = 1.2; m.atkCd = Math.max(m.atkCd, 1.4); } if (w === 'fan') m.chill = 3; if (m.hp <= 0) m.dead = true;
}
export function stepMonsters(G, dt, hurtFighter) {
  G.clock += dt;
  for (const m of G.monsters) {
    m.anim += dt; m.flash = Math.max(0, m.flash - dt); m.atkCd = Math.max(0, m.atkCd - dt); m.grow = Math.min(1, m.grow + dt * 3); m.foeT -= dt; if (m.foeT <= 0) m.foe = null; m.daze = Math.max(0, (m.daze || 0) - dt); m.chill = Math.max(0, (m.chill || 0) - dt); if (m.held) continue;
    const weak = isWeak(m), lo = m.plat.x + m.r + 4, hi = m.plat.x + m.plat.w - m.r - 4; let sp = m.def.speed, chase = null, nd = 1e9;
    for (const f of G.fighters) { if (Math.abs(f.y - m.y) > 50) continue; const d = Math.abs(f.x - m.x); if (d < nd) { nd = d; chase = f; } }
    const wasDir = m.dir; let roam = false;
    if (m.def.aggro && !weak && chase && (nd < 170 || m.foe === chase)) { m.dir = nd > 14 ? sign(chase.x - m.x) : m.dir; m.idle = false; }
    else { roam = true; m.wt -= dt; if (m.wt <= 0) { m.idle = roll() < 0.3; if (roll() < 0.5) m.dir *= -1; m.wt = rollIn(1, 3); } sp *= weak ? 0.3 : 0.7; if (m.idle) sp = 0; }
    if (m.dir !== wasDir) { if (G.clock < (m.turnLock || 0)) m.dir = wasDir; else m.turnLock = G.clock + 0.3; }
    if (m.daze > 0) sp = 0; else if (m.chill > 0) sp *= 0.35;
    m.x += (m.dir * sp + m.kx) * dt; m.kx *= FADE_PREY; if (m.x < lo) { m.x = lo; if (roam) m.dir = 1; } if (m.x > hi) { m.x = hi; if (roam) m.dir = -1; }
    if (!weak && m.atkCd <= 0 && m.daze <= 0) for (const f of G.fighters) if (Math.abs(f.x - m.x) < m.r + 11 && f.y > m.y - m.r * 1.2 - 4 && f.y < m.y + 30) { if (hurtFighter(f, f.x === m.x ? m.dir : sign(f.x - m.x), m.def.aggro ? 0.55 : 0.35)) { m.atkCd = 1.2; break; } }
  }
  G.monsters = G.monsters.filter(m => !m.dead);
}
