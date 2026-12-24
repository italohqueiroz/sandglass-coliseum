// The part of the game's rules that touches this one creature, copied from index.html (MONSTERS.scarab, newMonster, stepWorld, hitMonster, capture) for the lab page only. The game keeps its own.
export const SCARAB = { name: 'Noonday Fox', hp: 72, r: 14, speed: 195, worth: 6, aggro: false }, WEAK_AT = 0.4, GRACE = 0.5, PREY = 0.9077202433980235;
const sign = v => v < 0 ? -1 : 1; export const isWeak = m => m.hp <= m.maxHp * WEAK_AT;
export function world(seed = 11) { let s = seed; const roll = () => (s = (s * 16807) % 2147483647) / 2147483647; return { clock: 0, monsters: [], snares: [], roll, rollIn: (a, b) => a + roll() * (b - a), ev: [] }; }
export function spawn(G, plat, x) { const d = SCARAB; const m = { type: 'scarab', def: d, plat, x, y: plat.y, kx: 0, r: d.r, hp: d.hp, maxHp: d.hp, dir: G.roll() < 0.5 ? -1 : 1, wt: G.rollIn(0.5, 2), idle: false, flash: 0, atkCd: 0, grow: 0, anim: G.rollIn(0, 10), foe: null, foeT: 0, dead: false }; G.monsters.push(m); return m; }
export function hit(G, f, m, dmg, dir) {
  if (m.dead) return; const was = isWeak(m); m.hp -= dmg; if (!was || G.clock < (m.graceT || 0)) m.hp = Math.max(1, m.hp); if (!was && isWeak(m)) m.graceT = G.clock + GRACE;
  m.flash = 0.12; m.kx += dir * 150; m.foe = f; m.foeT = 4; if (G.clock > (m.flinchLock || 0)) { m.atkCd = Math.max(m.atkCd, 0.22); m.flinchLock = G.clock + 1.1; } if (m.hp <= 0) m.dead = true;
}
export function step(G, fighters, dt, bite) {
  G.clock += dt;
  for (const m of G.monsters) {
    m.anim += dt; m.flash = Math.max(0, m.flash - dt); m.atkCd = Math.max(0, m.atkCd - dt); m.grow = Math.min(1, m.grow + dt * 3); m.foeT -= dt; if (m.foeT <= 0) m.foe = null; m.daze = Math.max(0, (m.daze || 0) - dt); m.chill = Math.max(0, (m.chill || 0) - dt);
    const weak = isWeak(m), lo = m.plat.x + m.r + 4, hi = m.plat.x + m.plat.w - m.r - 4; let sp = m.def.speed, chase = null, nd = 1e9;
    for (const f of fighters) { if (Math.abs(f.y - m.y) > 50) continue; const d = Math.abs(f.x - m.x); if (d < nd) { nd = d; chase = f; } }
    const wasDir = m.dir; let roam = false;
    if (m.breakT > 0 || (chase && nd < 240)) { m.idle = false; if (m.breakT > 0) m.breakT -= dt; else { m.dir = sign(m.x - chase.x); if ((m.x <= lo + 2 && m.dir < 0) || (m.x >= hi - 2 && m.dir > 0)) { m.dir *= -1; m.breakT = 0.9; } } }
    else { roam = true; m.wt -= dt; if (m.wt <= 0) { m.idle = G.roll() < 0.3; if (G.roll() < 0.5) m.dir *= -1; m.wt = G.rollIn(1, 3); } sp *= weak ? 0.3 : 0.7; if (m.idle) sp = 0; }
    if (m.dir !== wasDir) { if (G.clock < (m.turnLock || 0)) m.dir = wasDir; else m.turnLock = G.clock + 0.3; }
    if (m.daze > 0) sp = 0; else if (m.chill > 0) sp *= 0.35; m.x += (m.dir * sp + m.kx) * dt; m.kx *= PREY; if (m.x < lo) { m.x = lo; if (roam) m.dir = 1; } if (m.x > hi) { m.x = hi; if (roam) m.dir = -1; }
    if (!weak && m.atkCd <= 0 && m.daze <= 0) for (const f of fighters) if (Math.abs(f.x - m.x) < m.r + 11 && f.y > m.y - m.r * 1.2 - 4 && f.y < m.y + 30) { if (bite(f, f.x === m.x ? m.dir : sign(f.x - m.x))) { m.atkCd = 1.2; break; } }
  }
  for (const s of G.snares) { s.px = s.x; s.x += s.vx * dt; s.life -= dt; s.spin += dt * 14; for (const m of G.monsters) { if (s.life <= 0 || m.dead) continue; if (Math.abs(s.x - m.x) < m.r + 10 && s.y > m.y - m.r * 2 - 10 && s.y < m.y + 6) { s.life = 0; if (isWeak(m)) m.dead = true; } } }
  G.snares = G.snares.filter(s => s.life > 0);
}
