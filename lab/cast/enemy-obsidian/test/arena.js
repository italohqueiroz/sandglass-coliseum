// A small copy of the round, for the test page only: the monster's rules word for word from index.html (newMonster, hitMonster, the patrol and bite in stepWorld, capture), one nomad with the staff.
import { createSim, step as stepNomad, P, WW } from './zahra/js/sim.js';
export const MONSTERS = { golem: { name: 'Nightglass Colossus', hp: 120, r: 22, speed: 62, worth: 4, aggro: true } };
export const WEAK_AT = 0.4, GRACE = 0.5, STAFF = { dmg: 12, reach: 68 }, STEP = 1 / 60, FADE = { prey: 0.9077202433980235 };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, sign = v => v < 0 ? -1 : 1, dist = Math.hypot;
export const isWeak = m => m.hp <= m.maxHp * WEAK_AT;
export function createArena(seed = 7, plat = P[0]) {
  let s = seed; const roll = () => (s = (s * 16807) % 2147483647) / 2147483647, rollIn = (a, b) => a + (b - a) * roll();
  const A = { S: createSim(), clock: 0, mons: [], gone: [], snares: [], bites: 0, roll, rollIn, texts: [] }; A.S.dummies = []; A.S.f.x = A.S.prev.x = 380; A.S.f.y = A.S.prev.y = plat.y; A.S.f.plat = plat;
  A.spawn = (x, plat = P[0], grow = 0) => { const def = MONSTERS.golem, m = { type: 'golem', def, plat, x, y: plat.y, kx: 0, r: def.r, hp: def.hp, maxHp: def.hp, dir: roll() < 0.5 ? -1 : 1, wt: rollIn(0.5, 2), idle: false, flash: 0, atkCd: 0, grow, anim: rollIn(0, 10), foe: null, foeT: 0, dead: false }; A.mons.push(m); return m; };
  A.hit = (m, dmg, dir) => {
    if (m.dead) return; const was = isWeak(m), f = A.S.f; m.hp -= dmg; if (!was || A.clock < (m.graceT || 0)) m.hp = Math.max(1, m.hp); if (!was && isWeak(m)) m.graceT = A.clock + GRACE;
    m.flash = 0.12; m.kx += dir * 150; m.foe = f; m.foeT = 4; if (A.clock > (m.flinchLock || 0)) { m.atkCd = Math.max(m.atkCd, 0.22); m.flinchLock = A.clock + 1.1; } if (m.hp <= 0) m.dead = true; else if (!was && isWeak(m)) A.texts.push({ x: m.x, y: m.y - m.r * 2 - 26, s: 'Snare it!', t: 0 });
  };
  A.snare = () => { const f = A.S.f; if (f.stun > 0 || (A.snareCd || 0) > A.clock) return; A.snareCd = A.clock + 1; for (const m of A.mons) if (Math.abs(m.x - f.x) < 290 && Math.abs(m.y - f.y) < 46 && Math.abs(m.x - f.x) > 6) f.dir = sign(m.x - f.x); A.snares.push({ x: f.x + f.dir * 12, y: f.y - 20, vx: f.dir * 500, life: 0.56, spin: 0 }); };
  A.tick = inp => {
    A.clock += STEP; const f = A.S.f; if (inp.snare) A.snare(); A.S.ev.length = 0; stepNomad(A.S, inp);
    if (A.S.ev.some(e => e.k === 'strike')) for (const m of A.mons) if (!m.dead && Math.abs(m.x - f.x) < STAFF.reach + m.r && Math.abs(m.y - f.y) < 46) { A.hit(m, STAFF.dmg - 2 + ((roll() * 5) | 0), sign(m.x - f.x)); A.S.ev.push({ k: 'hit', x: m.x, y: m.y - 30 }); }
    for (const m of A.mons) {
      const dt = STEP; m.anim += dt; m.flash = Math.max(0, m.flash - dt); m.atkCd = Math.max(0, m.atkCd - dt); m.grow = Math.min(1, m.grow + dt * 3); m.foeT -= dt; if (m.foeT <= 0) m.foe = null; m.daze = Math.max(0, (m.daze || 0) - dt); m.chill = Math.max(0, (m.chill || 0) - dt);
      const weak = isWeak(m), lo = m.plat.x + m.r + 4, hi = m.plat.x + m.plat.w - m.r - 4; let sp = m.def.speed, chase = null, nd = 1e9; if (Math.abs(f.y - m.y) <= 50) { chase = f; nd = Math.abs(f.x - m.x); }
      const wasDir = m.dir; let roam = false; if (m.def.aggro && !weak && chase && (nd < 170 || m.foe === chase)) { m.dir = nd > 14 ? sign(chase.x - m.x) : m.dir; m.idle = false; } else { roam = true; m.wt -= dt; if (m.wt <= 0) { m.idle = roll() < 0.3; if (roll() < 0.5) m.dir *= -1; m.wt = rollIn(1, 3); } sp *= weak ? 0.3 : 0.7; if (m.idle) sp = 0; }
      if (A.hold) { m.idle = true; sp = 0; m.dir = wasDir; }     // the test page can keep it standing
      if (m.dir !== wasDir) { if (A.clock < (m.turnLock || 0)) m.dir = wasDir; else m.turnLock = A.clock + 0.3; } if (m.daze > 0) sp = 0; else if (m.chill > 0) sp *= 0.35;
      m.x += (m.dir * sp + m.kx) * dt; m.kx *= FADE.prey; if (m.x < lo) { m.x = lo; if (roam) m.dir = 1; } if (m.x > hi) { m.x = hi; if (roam) m.dir = -1; }
      if (!A.peace && !weak && m.atkCd <= 0 && m.daze <= 0 && Math.abs(f.x - m.x) < m.r + 11 && f.y > m.y - m.r * 1.2 - 4 && f.y < m.y + 30 && !(f.inv > 0) && !(f.stun > 0)) { const d = f.x === m.x ? m.dir : sign(f.x - m.x); f.stun = 0.55; f.grounded = false; f.vy = -290; f.vx = 0; f.jumped = false; f.cut = true; f.kx = d * 300; f.inv = 1.5; m.atkCd = 1.2; A.bites++; A.S.ev.push({ k: 'hurt', dir: d }); }
    }
    for (const s of A.snares) { s.x += s.vx * STEP; s.life -= STEP; s.spin += STEP * 14; for (const m of A.mons) { if (s.life <= 0 || m.dead) continue; if (Math.abs(s.x - m.x) < m.r + 10 && s.y > m.y - m.r * 2 - 10 && s.y < m.y + 6) { s.life = 0; if (isWeak(m)) { m.dead = true; m.to = f; } } } } A.snares = A.snares.filter(s => s.life > 0);
    for (const t of A.texts) t.t += STEP; A.texts = A.texts.filter(t => t.t < 1.1); const out = A.mons.filter(m => m.dead); A.mons = A.mons.filter(m => !m.dead); return out;
  };
  return A;
}
