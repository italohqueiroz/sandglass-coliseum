/* Sandglass Coliseum: the watcher. Looks at the round once per drawn frame, compares it with the frame before and says what happened.
   Sound and impact both live off that list, so neither needs a call inside the simulation, and neither can change it: this file only ever READS G.
   That is also what an online round needs. A rival's blow that arrives as state sounds the same as a local one, and a rolled-back step that is run twice is still heard once. */
(function (root) {
  'use strict';
  const STRIDE = 58;          // world units between two footfalls: the drawn legs pass each other every half turn of f.step (12 rad/s at 220 units/s)
  const RUNG = 45;            // the same on a rope (10 rad/s at 145 units/s)
  const WARP = 70;            // moved further than this in one frame: a teleport, not a fall
  const rankCmp = (a, b) => b.jewels - a.jewels || b.caught - a.caught || a.bombed - b.bombed;   // the game's own order
  const surface = p => !p ? 'stone' : p.ground ? 'sand' : p.start ? 'deck' : 'stone';

  function create(opt) {
    opt = opt || {};
    const weakAt = opt.weakAt || (f => f && f.weapon.id === 'hook' ? (f.isBot ? 0.5 : 0.65) : 0.4);
    let men = new Map(), beasts = new Map(), nets = new Map(), shots = new Map(), bolts = new Set(), lying = new Map(), flying = new Map();
    let mode = '', blasts = 0, introTick = 0, lastTick = 0, intro = 0, gilt = false, player = null, paused = false, list = [], told = [], clock = 0;
    const say = (k, o) => { o.k = k; o.me = !!o.f && o.f === player; list.push(o); };
    const memo = f => ({ x: f.x, y: f.y, g: !!f.grounded, rope: f.onRope, vy: f.vy, top: f.y, walk: 0, climb: 0, stk: f.strikeCd, shoe: f.shoeCd, stun: f.stun, inv: f.inv, binv: f.bombInv, jw: f.jewels, ct: f.caught, bm: f.bombed, bomb: !!f.bomb, gt: f.gated, rang: !!f.rangOut, aj: f.airJumps, slam: !!f.slam, ghost: f.ghostT > 0, bur: f.burrowT > 0, run: 0, runT: -9, plat: f.plat });
    function reset(G) {   // a new round, or a scene that was swapped whole: take stock and say nothing
      men = new Map(); beasts = new Map(); nets = new Map(); shots = new Map(); bolts = new Set(); lying = new Map(); flying = new Map(); player = G.player; blasts = G.stat ? G.stat.blasts : 0; lastTick = G.lastTick; gilt = G.scarabDone; clock = G.clock;
      for (const f of G.fighters) men.set(f, memo(f)); for (const m of G.monsters) beasts.set(m, { hp: m.hp, cd: m.atkCd, weak: false });
      for (const s of G.snares) nets.set(s, s.owner); for (const s of G.shots) shots.set(s, 1); for (const b of G.bombs) lying.set(b, b.tele); for (const b of G.flying) flying.set(b, { x: b.x, y: b.y, bat: b.bat });
    }
    function frame(G) {
      list = [];
      for (const e of told) { list.push(e); e.me = !!e.f && e.f === player; } told.length = 0;
      if (G.mode !== mode) {
        const was = mode; mode = G.mode;
        if (mode === 'play') { reset(G); intro = G.intro; introTick = G.intro > 0 ? 4 : G.introTick; paused = false; say('round', {}); }
        else if (mode === 'end' && was === 'play') { const o = [...G.fighters].sort(rankCmp); let place = 1; for (const f of o) { if (f === G.player || !rankCmp(f, G.player)) break; place++; } say('over', { place, n: o.length }); }
        else if (was === 'play') say('left', {});
      }
      if (mode !== 'play' || !G.player) return list;
      if (G.player !== player) { reset(G); intro = G.intro; introTick = G.intro > 0 ? 4 : G.introTick; paused = !!G.paused; say('round', {}); return list; }
      if (!!G.paused !== paused) { paused = !!G.paused; say(paused ? 'pause' : 'resume', {}); }
      if (paused) return list;
      if (G.introTick !== introTick) { introTick = G.introTick; if (G.intro > 0) say('count', { n: introTick }); }
      if (intro > 0 && !(G.intro > 0)) say('go', {});
      intro = G.intro;
      if (G.lastTick !== lastTick) { lastTick = G.lastTick; if (G.time > 0 && lastTick > 0) say('last', { n: lastTick }); }
      if (G.scarabDone && !gilt) say('gilded', {}); gilt = G.scarabDone;
      if (G.clock === clock) return list; clock = G.clock;

      // ---- nomads
      let slammer = null, slamBomb = false, dropped = null; const bitten = [];
      for (const f of G.fighters) {
        let s = men.get(f); if (!s) { men.set(f, s = memo(f)); continue; }
        const dx = f.x - s.x, dy = f.y - s.y, warp = Math.abs(dx) > WARP || Math.abs(dy) > WARP, sid = f.shoe.id, w = f.weapon.id, rope = f.onRope, hurt = f.stun > s.stun + 0.1 || f.inv > s.inv + 0.3, slam = s.slam && !f.slam && f.grounded;
        if (warp) { s.top = f.y; s.walk = s.climb = 0; }
        if (!f.grounded && !rope) s.top = s.g || s.rope ? Math.min(s.y, f.y) : Math.min(s.top, f.y);
        if (f.gated > s.gt) say('gate', { f, x: f.x, y: f.y, x0: s.x, y0: s.y });
        if (hurt) { const blast = f.bombed > s.bm; say(sid === 'anchor' ? 'held' : 'hurt', { f, x: f.x, y: f.y, blast, dir: dx < 0 || f.kx < 0 || f.fling < 0 ? -1 : 1 }); if (!blast) bitten.push(f); }
        else if ((s.g || s.rope) && !f.grounded && !rope && f.vy < -150 && f.stun <= 0) say('jump', { f, x: f.x, y: f.y, kind: s.rope ? 'rope' : sid === 'spring' ? 'spring' : '', surf: surface(s.plat) });
        else if ((s.g && f.dropT > 0 || s.rope) && !f.grounded && !rope && !warp && f.vy >= -150 && f.stun <= 0 && !(f.dashT > 0)) say('jump', { f, x: f.x, y: f.y, kind: 'down', surf: surface(s.plat) });   // down through a tier, or letting go of a rope
        else if (f.airJumps < s.aj && !f.grounded && !s.g && f.vy < -150) say('jump', { f, x: f.x, y: f.y, kind: 'twin' });
        if (slam) { slammer = f; slamBomb = s.bomb && !f.bomb; say('stomp', { f, x: f.x, y: f.y, surf: surface(f.plat) }); }
        else if (f.grounded && !s.g && !s.rope && !warp) { const h = f.y - s.top; if (h > 3) say('land', { f, x: f.x, y: f.y, h, surf: surface(f.plat), heavy: sid === 'anchor' }); s.walk = STRIDE * 0.45; }
        if (f.slam && !s.slam) say('dive', { f, x: f.x, y: f.y });
        if (rope && !s.rope) { say('rope', { f, x: f.x, y: f.y }); s.climb = 0; }
        if (rope && !warp) { s.climb += Math.abs(dy); if (s.climb > RUNG * (sid === 'gecko' ? 1.7 : 1)) { s.climb = 0; say('climb', { f, x: f.x, y: f.y, kind: sid }); } }
        if (f.grounded && s.g && !warp && f.burrowT <= 0 && f.dashT <= 0 && f.stun <= 0) {
          if (f.moving) { s.walk += Math.abs(dx); if (s.walk >= STRIDE) { s.walk %= STRIDE; say('step', { f, x: f.x, y: f.y, surf: surface(f.plat), kind: sid }); } } else s.walk = STRIDE * 0.7;   // the first footfall comes soon after setting off
        }
        if (f.strikeCd > s.stk + 0.05) say('swing', { f, x: f.x + f.dir * 24, y: f.y, w });
        if (f.shoeCd > s.shoe + 0.5) say('shoe', { f, id: sid, x: f.x, y: f.y, x0: s.x, y0: s.y });
        if (s.ghost && !(f.ghostT > 0)) say('shoeoff', { f, id: 'ghost', x: f.x, y: f.y });
        if (s.bur && !(f.burrowT > 0)) say('shoeoff', { f, id: 'burrow', x: f.x, y: f.y });
        if (s.rang && !f.rangOut) say('rang', { f, x: f.x, y: f.y });
        const spent = f.bombed > s.bm; if (s.bomb && !f.bomb && !spent) dropped = f;
        if (f.bomb && !s.bomb) say('bombget', { f, x: f.x, y: f.y });
        if (spent && f.jewels < s.jw) say('spill', { f, x: f.x, y: f.y, n: s.jw - f.jewels });
        if (f.caught > s.ct) say('capture', { f, x: f.x, y: f.y, n: f.jewels - s.jw, bonus: w === 'pick', gilt: false });
        else if (f.jewels > s.jw) { s.run = G.clock - s.runT < 1.1 ? s.run + 1 : 0; s.runT = G.clock; say('jewel', { f, x: f.x, y: f.y, n: f.jewels - s.jw, streak: s.run, reel: w === 'sickle' }); }
        s.x = f.x; s.y = f.y; s.g = !!f.grounded; s.rope = rope; s.vy = f.vy; s.stk = f.strikeCd; s.shoe = f.shoeCd; s.stun = f.stun; s.inv = f.inv; s.jw = f.jewels; s.ct = f.caught; s.bm = f.bombed; s.bomb = !!f.bomb; s.gt = f.gated; s.rang = !!f.rangOut; s.aj = f.airJumps; s.slam = !!f.slam; s.ghost = f.ghostT > 0; s.bur = f.burrowT > 0; if (f.grounded) s.plat = f.plat;
      }
      // ---- beasts
      const alive = new Set(G.monsters), chained = G.bolts.some(b => !bolts.has(b)), many = new Map();
      for (const m of G.monsters) if (!beasts.has(m)) beasts.set(m, { hp: m.hp, cd: m.atkCd, weak: false });
      for (const [m, s] of beasts) {
        const f = m.foe;
        const gone = !alive.has(m), cap = gone && m.hp > 0 ? list.find(e => e.k === 'capture' && !e.m) : null;
        if (m.hp < s.hp || gone && !cap && m.hp > 0) { const n = many.get(f) || 0; many.set(f, n + 1); if (s.mute > G.clock && !gone) s.mute = 0; else say(gone && !cap ? 'crumble' : 'hit', { f, m, type: m.type, x: m.x, y: m.y - m.r, w: f ? (f === slammer ? 'stomp' : f.weapon.id) : 'staff', dmg: s.hp - m.hp, extra: n, dir: f && m.x < f.x ? -1 : 1 }); }
        if (gone) { if (cap) { cap.m = m; cap.type = m.type; cap.gilt = m.type === 'scarab'; cap.x = m.x; cap.y = m.y - m.r; } beasts.delete(m); continue; }   // a beast only ever leaves in a net or as dust
        const weak = !!f && m.hp <= m.maxHp * weakAt(f); if (weak && !s.weak && m.hp < s.hp) say('weak', { f, m, x: m.x, y: m.y - m.r }); s.weak = s.weak || weak;
        if (m.atkCd > s.cd + 0.8) for (const b of bitten) if (Math.abs(b.x - m.x) < 70 && Math.abs(b.y - m.y) < 70) { say('bite', { f: b, m, type: m.type, x: m.x, y: m.y }); break; }
        s.hp = m.hp; s.cd = m.atkCd;
      }
      // ---- things in the air
      for (const s of G.snares) if (!nets.has(s)) { nets.set(s, s.owner); say('snare', { f: s.owner, x: s.x, y: s.y }); }
      if (nets.size > G.snares.length) { const on = new Set(G.snares); for (const [s, f] of nets) if (!on.has(s)) { nets.delete(s); if (!list.some(e => e.k === 'capture' && e.f === f)) say(s.life === 0 && s.x > 5 && s.x < 1195 ? 'strong' : 'miss', { f, x: s.x, y: s.y }); } }
      for (const b of G.bolts) if (!bolts.has(b)) { bolts.add(b); say('chain', { f: null, x: b.x2, y: b.y2 }); } if (bolts.size > 40) bolts = new Set(G.bolts);
      const down = new Set(G.bombs);
      // 'loose': knocked out of somebody's hands and still falling
      for (const b of G.bombs) { const t = lying.get(b); if (t === undefined) { lying.set(b, b.tele > 0 || b.grounded !== false ? b.tele : 'loose'); if (b.tele > 0) say('drop', { x: b.x, y: b.y }); } else if (t === 'loose') { if (b.grounded) { lying.set(b, 0); say('bombdown', { x: b.x, y: b.y }); } } else if (t > 0 && !(b.tele > 0)) { lying.set(b, 0); say('bombdown', { x: b.x, y: b.y }); } }
      for (const b of lying.keys()) if (!down.has(b)) lying.delete(b);
      const up = new Set(G.flying);
      for (const b of G.flying) { const s = flying.get(b); if (!s) { flying.set(b, { x: b.x, y: b.y, bat: b.bat }); say('throw', { f: b.owner, x: b.x, y: b.y }); } else { if (b.bat && b.bat !== s.bat) say('bat', { f: b.bat, x: b.x, y: b.y, dir: b.vx < 0 ? -1 : 1 }); s.bat = b.bat; s.x = b.x; s.y = b.y; } }
      for (const b of flying.keys()) if (!up.has(b)) { flying.delete(b); say('blast', { x: b.x, y: b.y, by: b.owner, f: null, big: false }); }   // a thrown bomb leaves the air in one way only
      const tally = G.stat ? G.stat.blasts : 0, heard = list.reduce((n, e) => n + (e.k === 'blast'), slammer && slamBomb ? 1 : 0);
      if (tally > blasts + heard) { const at = dropped || (list.find(e => e.blast) || {}).f; if (at) say('blast', { x: at.x, y: at.y - 40, by: dropped, f: null, big: false }); } blasts = tally;   // thrown point-blank: it burst within the step it was thrown, and was never seen in the air
      if (slammer && slamBomb) say('blast', { x: slammer.x, y: slammer.y - 8, by: slammer, f: null, big: true });
      for (const e of list) if (e.k === 'blast') e.hitme = list.some(h => h.k === 'hurt' && h.blast && h.me || h.k === 'held' && h.blast && h.me);
      return list;
    }
    /* tell({ k: 'hit', f, m, w, x, y, type, dir }): something that is known before the round shows it, such as an online guest's own blow, heard at once instead of after the trip to the host and back.
       The same beast's next loss of health within 0.4 s is then taken as this one, and is not said twice */
    const tell = e => { told.push(e); if (e.k === 'hit' && e.m) { const s = beasts.get(e.m); if (s) s.mute = clock + 0.4; } };
    return { frame, reset, tell, STRIDE };
  }
  root.SandWatch = { create, surface };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SandWatch;
})(typeof window !== 'undefined' ? window : globalThis);
