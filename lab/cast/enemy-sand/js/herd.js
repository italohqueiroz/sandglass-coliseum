// The game's own rules for MONSTERS.beetle, copied word for word from index.html (newMonster, hitMonster, stepWorld), so the page can prove the new body on the old numbers. Test material: the game does not need this file.
export const MONSTERS = { beetle: { name: 'Sand Scorpion', hp: 30, r: 14, speed: 56, worth: 1, aggro: false } };
export const WEAK_AT = 0.4, GRACE = 0.5, FADE = 0.9077202433980235, GRAV = 1500, STEP = 1 / 60;
const sign = v => v < 0 ? -1 : 1;
export const isWeak = m => m.hp <= m.maxHp * WEAK_AT;
export function createHerd(seed = 7) { const H = { list: [], clock: 0, rs: seed, snares: [], ev: [] }; H.roll = () => { let a = H.rs = (H.rs + 0x6D2B79F5) | 0, t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; H.rollIn = (a, b) => a + H.roll() * (b - a); return H; }
export function newMonster(H, type, plat, x) {
  const def = MONSTERS[type], m = { type, def, plat, x, y: plat.y, kx: 0, r: def.r, hp: def.hp, maxHp: def.hp, dir: H.roll() < 0.5 ? -1 : 1, wt: H.rollIn(0.5, 2), idle: false, flash: 0, atkCd: 0, grow: 0, anim: H.rollIn(0, 10), foe: null, foeT: 0, dead: false }; H.list.push(m); return m;
}
// w: { dmg, id } the weapon that lands the blow
export function hitMonster(H, f, m, dmg, dir, w = { id: 'staff' }) {
  if (m.dead) return; const was = isWeak(m); m.hp -= dmg; if (w.id === 'mace') m.hp = Math.max(1, m.hp); if (!was || H.clock < (m.graceT || 0)) m.hp = Math.max(1, m.hp); if (!was && isWeak(m)) m.graceT = H.clock + GRACE;
  m.flash = 0.12; m.kx += dir * (w.id === 'hammer' ? 260 : w.id === 'fan' ? 60 : 150); m.foe = f; m.foeT = 4; if (H.clock > (m.flinchLock || 0)) { m.atkCd = Math.max(m.atkCd, 0.22); m.flinchLock = H.clock + 1.1; }
  if (w.id === 'hammer') { m.daze = 1.2; m.atkCd = Math.max(m.atkCd, 1.4); } if (w.id === 'fan') m.chill = 3; H.ev.push({ k: 'num', x: m.x, y: m.y - m.r * 2 - 8, t: String(dmg) }); if (m.hp <= 0) m.dead = true;
}
export function stepHerd(H, fighters, bite) {
  const dt = STEP; H.clock += dt;
  for (const m of H.list) {
    m.anim += dt; m.flash = Math.max(0, m.flash - dt); m.atkCd = Math.max(0, m.atkCd - dt); m.grow = Math.min(1, m.grow + dt * 3); m.foeT -= dt; if (m.foeT <= 0) m.foe = null; m.daze = Math.max(0, (m.daze || 0) - dt); m.chill = Math.max(0, (m.chill || 0) - dt);
    const weak = isWeak(m), lo = m.plat.x + m.r + 4, hi = m.plat.x + m.plat.w - m.r - 4; let sp = m.def.speed; const wasDir = m.dir; m.wt -= dt; if (m.wt <= 0) { m.idle = H.roll() < 0.3; if (H.roll() < 0.5) m.dir *= -1; m.wt = H.rollIn(1, 3); } sp *= weak ? 0.3 : 0.7; if (m.idle) sp = 0;
    if (m.dir !== wasDir) { if (H.clock < (m.turnLock || 0)) m.dir = wasDir; else m.turnLock = H.clock + 0.3; } if (m.daze > 0) sp = 0; else if (m.chill > 0) sp *= 0.35;
    m.x += (m.dir * sp + m.kx) * dt; m.kx *= FADE; if (m.x < lo) { m.x = lo; m.dir = 1; } if (m.x > hi) { m.x = hi; m.dir = -1; }
    if (!weak && m.atkCd <= 0 && m.daze <= 0) for (const f of fighters) if (Math.abs(f.x - m.x) < m.r + 11 && f.y > m.y - m.r * 1.2 - 4 && f.y < m.y + 30) { if (bite(f, f.x === m.x ? m.dir : sign(f.x - m.x), 0.35)) { m.atkCd = 1.2; break; } }
  }
  for (const s of H.snares) { s.x += s.vx * dt; s.life -= dt; s.spin += dt * 14; for (const m of H.list) { if (s.life <= 0 || m.dead) continue; if (Math.abs(s.x - m.x) < m.r + 10 && s.y > m.y - m.r * 2 - 10 && s.y < m.y + 6) { s.life = 0; if (isWeak(m)) { m.dead = true; m.catcher = s.owner; } } } } H.snares = H.snares.filter(s => s.life > 0);
  const gone = H.list.filter(m => m.dead); H.list = H.list.filter(m => !m.dead); return gone;
}
