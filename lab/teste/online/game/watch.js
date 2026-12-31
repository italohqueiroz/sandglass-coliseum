/* Sandglass Coliseum: the watcher. Looks at the round once per beat of the screen, compares it with the beat before and says what happened.
   Sound and impact both live off that list, so neither needs a call inside the simulation, and neither can change it: this file only ever READS G.
   That is also what an online round needs. A rival's blow that arrives as state sounds the same as a local one, and a rolled-back step that is run twice is still heard once.

   It runs in every frame of every round on a phone, so on a beat on which nothing happens it makes nothing: the same list, no sets, no maps, no closures. Whatever it remembers of a thing has all its fields from birth, in the same order.
   The list is the same array each time: read it at once, or copy it. */
(function (root) {
  'use strict';
  const STRIDE = 58;          // world units between two footfalls, for whoever has no painted legs to ask (opt.phase)
  const RUNG = 45;            // the same on a rope (10 rad/s at 145 units/s)
  const WARP = 70;            // moved further than this in one frame: a teleport, not a fall
  const rankCmp = (a, b) => b.jewels - a.jewels || b.caught - a.caught || a.bombed - b.bombed;   // the game's own order
  const surface = p => !p ? 'stone' : p.ground ? 'sand' : p.start ? 'deck' : 'stone';

  /* opt.weakAt(f): the share of health at which this nomad's net holds.
     opt.rules(): true when this phone runs the rules itself. Then two more things can be read off the round: a net thrown at somebody so near that it closed within the beat it was thrown, and a blow that took no health. An online guest is told of its own blows and nets before they show, so there it is false
     opt.winds(f): the seconds left of a rival's wind-up for a throw, 0 when there is none. opt.dread(f): is that throw worth a warning to you
     opt.streak(f): how many captures in a row his last one made it, 0 when nobody counts. opt.extra(f): the jewels that one paid on top of the creature's own
     opt.phase(f): how many turns of the run the painted legs have made, or -1 when nobody paints them just now. A whole turn is two footfalls, the near foot's on the whole number and the far foot's on the half */
  function create(opt) {
    opt = opt || {};
    const weakAt = opt.weakAt || (f => f && f.weapon.id === 'hook' ? (f.isBot ? 0.5 : 0.65) : 0.4), phase = opt.phase || (() => -1), streak = opt.streak || (() => 0), extra = opt.extra || (() => 0), rules = opt.rules || (() => true), winds = opt.winds || (f => f.aimT || 0), dread = opt.dread || (() => true);
    const men = new Map(), nets = new Map(), bolts = new Set(), lying = new Map(), flying = new Map(), list = [], told = [], bitten = [], threw = []; let beasts = [];
    let lead = false, leadAt = -9, moved = false, mode = '', blasts = 0, introTick = 0, lastTick = 0, intro = 0, gilt = false, player = null, paused = false, clock = 0;
    const say = (k, o) => { o.k = k; o.me = !!o.f && o.f === player; list.push(o); };
    const half = f => { const p = phase(f); return p < 0 ? -1 : Math.floor(p * 2); };
    const memo = f => ({ x: f.x, y: f.y, g: !!f.grounded, rope: f.onRope, vy: f.vy, top: f.y, walk: 0, climb: 0, stk: f.strikeCd, shoe: f.shoeCd, net: f.snareCd, stun: f.stun, inv: f.inv, jw: f.jewels, ct: f.caught, bm: f.bombed, bomb: !!f.bomb, gt: f.gated, rang: !!f.rangOut, aj: f.airJumps, slam: !!f.slam, sc: f.slamCd || 0, ghost: f.ghostT > 0, bur: f.burrowT > 0, run: 0, runT: -9, plat: f.plat, foot: half(f), wind: winds(f) });
    const beast = m => ({ m, hp: m.hp, cd: m.atkCd, fl: m.flash, weak: false, mute: 0 });
    function reset(G) {   // a new round, or a scene that was swapped whole: take stock and say nothing
      men.clear(); nets.clear(); bolts.clear(); lying.clear(); flying.clear(); beasts = []; player = G.player; blasts = G.stat ? G.stat.blasts : 0; lastTick = G.lastTick; gilt = G.scarabDone; clock = G.clock; lead = leads(G); leadAt = -9; moved = false;
      for (const f of G.fighters) men.set(f, memo(f)); for (const m of G.monsters) beasts.push(beast(m));
      for (const s of G.snares) nets.set(s, s.owner); for (const b of G.bombs) lying.set(b, b.tele); for (const b of G.flying) flying.set(b, { x: b.x, y: b.y, bat: b.bat });
    }
    const leads = G => { const p = G.player; if (!p || !(p.jewels > 0)) return false; for (let i = 0; i < G.fighters.length; i++) if (G.fighters[i] !== p && rankCmp(G.fighters[i], p) <= 0) return false; return true; };      // alone at the top, with something in the bag
    const captureLeft = () => { for (let i = 0; i < list.length; i++) if (list[i].k === 'capture' && !list[i].m) return list[i]; return null; }, didCapture = f => { for (let i = 0; i < list.length; i++) if (list[i].k === 'capture' && list[i].f === f) return true; return false; }, blasted = () => { for (let i = 0; i < list.length; i++) if (list[i].blast) return list[i].f; return null; };
    let slammer = null, slamBomb = false, dropped = null, many = null;

    function nomad(G, f, s) {
      const dx = f.x - s.x, dy = f.y - s.y, warp = dx > WARP || dx < -WARP || dy > WARP || dy < -WARP, sid = f.shoe.id, w = f.weapon.id, rope = f.onRope, up = !f.grounded, hurt = f.stun > s.stun + 0.1 || f.inv > s.inv + 0.3, slam = s.slam && !f.slam && f.grounded || f.slamCd > s.sc + 0.3;   // slamCd: a dive so close to the ground that it began and ended within one beat
      if (warp) { s.top = f.y; s.walk = s.climb = 0; }
      if (up && !rope) s.top = s.g || s.rope ? Math.min(s.y, f.y) : Math.min(s.top, f.y);
      if (f.gated > s.gt) say('gate', { f, x: f.x, y: f.y, x0: s.x, y0: s.y });
      if (hurt) { const blast = f.bombed > s.bm; say(sid === 'anchor' ? 'held' : 'hurt', { f, x: f.x, y: f.y, blast, dir: dx < 0 || f.kx < 0 || f.fling < 0 ? -1 : 1 }); if (!blast) bitten.push(f); }
      else if (up && !rope && f.stun <= 0) {
        if ((s.g || s.rope) && f.vy < -150) say('jump', { f, x: f.x, y: f.y, kind: s.rope ? 'rope' : sid === 'spring' ? 'spring' : '', surf: surface(s.plat) });
        else if ((s.g && f.dropT > 0 || s.rope) && !warp && f.vy >= -150 && !(f.dashT > 0)) say('jump', { f, x: f.x, y: f.y, kind: 'down', surf: surface(s.plat) });   // down through a tier, or letting go of a rope
        else if (f.airJumps < s.aj && !s.g && f.vy < -150) say('jump', { f, x: f.x, y: f.y, kind: 'twin' });
        else if (!s.g && !s.rope && !warp && s.vy >= 0 && f.vy < -150) say('jump', { f, x: f.x, y: f.y, kind: sid === 'spring' ? 'spring' : '', surf: surface(s.plat) });   // just off a ledge: the game still lets you jump for a moment, with the feet already in the air
      } else if (f.airJumps < s.aj && up && !s.g && f.vy < -150) say('jump', { f, x: f.x, y: f.y, kind: 'twin' });
      if (slam) { slammer = f; slamBomb = s.bomb && !f.bomb; say('stomp', { f, x: f.x, y: f.y, surf: surface(f.plat) }); }
      else if (f.grounded && !s.g && !s.rope && !warp) { const h = f.y - s.top; if (h > 3) say('land', { f, x: f.x, y: f.y, h, surf: surface(f.plat), heavy: sid === 'anchor' }); s.walk = STRIDE * 0.45; }
      if (f.slam && !s.slam) say('dive', { f, x: f.x, y: f.y });
      if (rope) {
        if (!s.rope) { say('rope', { f, x: f.x, y: f.y }); s.climb = 0; }
        if (!warp) { s.climb += Math.abs(dy); if (s.climb > RUNG * (sid === 'gecko' ? 1.7 : 1)) { s.climb = 0; say('climb', { f, x: f.x, y: f.y, kind: sid }); } }
      }
      if (f.grounded) {   // footfalls: when a painted foot comes down. Yours both, a rival's near one. Whoever is off the screen, or has no painted legs, by the ground covered
        const foot = half(f), on = s.g && !warp && f.burrowT <= 0 && f.dashT <= 0 && f.stun <= 0;
        if (foot >= 0 && s.foot >= 0) { if (foot !== s.foot && on && f.moving && (f === player || !(foot & 1))) say('step', { f, x: f.x, y: f.y, surf: surface(f.plat), kind: sid, far: !!(foot & 1) }); s.walk = STRIDE * 0.5; }
        else if (on) { if (f.moving) { s.walk += Math.abs(dx); if (s.walk >= STRIDE) { s.walk %= STRIDE; say('step', { f, x: f.x, y: f.y, surf: surface(f.plat), kind: sid, far: false }); } } else s.walk = STRIDE * 0.7; }   // the first footfall comes soon after setting off
        s.foot = foot;
      } else s.foot = -1;
      if (f.strikeCd > s.stk + 0.05 && !(s.rang && !f.rangOut)) say('swing', { f, x: f.x + f.dir * 24, y: f.y, w });   // a boomerang that comes home may set the same clock, and then nothing was swung
      if (f.snareCd > s.net + 0.05) threw.push(f);
      if (f.shoeCd > s.shoe + 0.5) say('shoe', { f, id: sid, x: f.x, y: f.y, x0: s.x, y0: s.y });
      if (s.ghost && !(f.ghostT > 0)) say('shoeoff', { f, id: 'ghost', x: f.x, y: f.y });
      if (s.bur && !(f.burrowT > 0)) say('shoeoff', { f, id: 'burrow', x: f.x, y: f.y });
      if (s.rang && !f.rangOut) say('rang', { f, x: f.x, y: f.y });
      if (f.jewels !== s.jw || f.caught !== s.ct || f.bombed !== s.bm) moved = true;
      const spent = f.bombed > s.bm; if (s.bomb && !f.bomb && !spent) dropped = f;
      if (f.bomb && !s.bomb) say('bombget', { f, x: f.x, y: f.y });
      { const w = winds(f); if (w > 0 && (!s.wind || w > s.wind + 0.05) && f !== player && dread(f)) say('wind', { f, x: f.x, y: f.y }); s.wind = w > 0 ? w : 0; }   // an arm goes back. A guest hears of it before he is shown the bomb
      if (spent && f.jewels < s.jw) say('spill', { f, x: f.x, y: f.y, n: s.jw - f.jewels });
      if (f.caught > s.ct) say('capture', { f, x: f.x, y: f.y, n: f.jewels - s.jw - extra(f), row: streak(f), bonus: w === 'pick', gilt: false, m: null });
      else if (f.jewels > s.jw) { s.run = G.clock - s.runT < 1.1 ? s.run + 1 : 0; s.runT = G.clock; say('jewel', { f, x: f.x, y: f.y, n: f.jewels - s.jw, streak: s.run, reel: w === 'sickle' }); }
      s.x = f.x; s.y = f.y; s.g = !!f.grounded; s.rope = rope; s.vy = f.vy; s.stk = f.strikeCd; s.shoe = f.shoeCd; s.net = f.snareCd; s.stun = f.stun; s.inv = f.inv; s.jw = f.jewels; s.ct = f.caught; s.bm = f.bombed; s.bomb = !!f.bomb; s.gt = f.gated; s.rang = !!f.rangOut; s.aj = f.airJumps; s.slam = !!f.slam; s.sc = f.slamCd || 0; s.ghost = f.ghostT > 0; s.bur = f.burrowT > 0; if (f.grounded) s.plat = f.plat;
    }
    function prey(G, s, gone) {   // one beast; true when it is no more. It only ever leaves in a net or as dust
      const m = s.m, f = m.foe, cap = gone && m.hp > 0 ? captureLeft() : null;
      const numb = !gone && m.hp === s.hp && m.flash > s.fl + 0.03 && !!f && rules();   // struck, but not below its last health: the Mercy Mace, and everybody in the half second after the white ring shows
      if (m.hp < s.hp || numb || gone && !cap && m.hp > 0) {
        if (!many) many = new Map(); const n = many.get(f) || 0; many.set(f, n + 1);
        if (s.mute > G.clock && !gone) s.mute = 0; else say(gone && !cap ? 'crumble' : 'hit', { f, m, type: m.type, x: m.x, y: m.y - m.r, w: f ? (f === slammer ? 'stomp' : f.weapon.id) : 'staff', shot: !!(f && f.weapon.shot), dmg: s.hp - m.hp, extra: n, dir: f && m.x < f.x ? -1 : 1 });
      }
      if (gone) { if (cap) { cap.m = m; cap.type = m.type; cap.gilt = m.type === 'scarab'; cap.x = m.x; cap.y = m.y - m.r; } return true; }
      if (f && !s.weak && m.hp <= m.maxHp * weakAt(f)) { if (m.hp < s.hp) say('weak', { f, m, x: m.x, y: m.y - m.r }); s.weak = true; }
      if (m.atkCd > s.cd + 0.8) for (let i = 0; i < bitten.length; i++) { const b = bitten[i]; if (Math.abs(b.x - m.x) < 70 && Math.abs(b.y - m.y) < 70) { say('bite', { f: b, m, type: m.type, x: m.x, y: m.y }); break; } }
      s.hp = m.hp; s.cd = m.atkCd; s.fl = m.flash; return false;
    }
    function frame(G) {
      list.length = 0; if (told.length) { for (const e of told) { list.push(e); e.me = !!e.f && e.f === player; } told.length = 0; }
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
      slammer = dropped = many = null; slamBomb = false; bitten.length = threw.length = 0;
      const F = G.fighters, M = G.monsters; for (let i = 0; i < F.length; i++) { const f = F[i], s = men.get(f); if (s) nomad(G, f, s); else men.set(f, memo(f)); }
      // ---- beasts. Nearly always they are the ones of the beat before, in the same order
      let same = beasts.length === M.length; for (let i = 0; same && i < M.length; i++) if (beasts[i].m !== M[i]) same = false;
      if (same) for (let i = 0; i < beasts.length; i++) prey(G, beasts[i], false);
      else { const alive = new Set(M), known = new Set(beasts.map(s => s.m)); for (const m of M) if (!known.has(m)) beasts.push(beast(m)); beasts = beasts.filter(s => !prey(G, s, !alive.has(s.m))); }
      // ---- things in the air
      const S = G.snares, B = G.bolts, L = G.bombs, U = G.flying;
      for (let i = 0; i < S.length; i++) { const s = S[i]; if (!nets.has(s)) { nets.set(s, s.owner); say('snare', { f: s.owner, x: s.x, y: s.y }); } }
      if (threw.length && rules()) for (const f of threw) { let known = false; for (const e of list) if (e.k === 'snare' && e.f === f) known = true; if (known) continue; const x = f.x + f.dir * 20, y = f.y - 20; say('snare', { f, x, y }); if (didCapture(f)) continue; let met = false; for (const m of M) if (Math.abs(m.x - f.x) < 60 && Math.abs(m.y - f.y) < 50) met = true; say(met && !(f.x > 1171 && f.dir > 0 || f.x < 29 && f.dir < 0) ? 'strong' : 'miss', { f, x, y }); }   // it closed within the beat it was thrown and never lay in G.snares: on somebody too strong, or on the arena's wall
      if (nets.size > S.length) for (const [s, f] of nets) if (!S.includes(s)) { nets.delete(s); if (!didCapture(f)) say(s.life === 0 && s.x > 5 && s.x < 1195 ? 'strong' : 'miss', { f, x: s.x, y: s.y }); }
      if (B.length) { for (const b of B) if (!bolts.has(b)) { bolts.add(b); say('chain', { f: null, x: b.x2, y: b.y2 }); } } else if (bolts.size) bolts.clear();
      // 'loose': knocked out of somebody's hands and still falling
      for (let i = 0; i < L.length; i++) { const b = L[i], t = lying.get(b); if (t === undefined) { lying.set(b, b.tele > 0 || b.grounded !== false ? b.tele : 'loose'); if (b.tele > 0) say('drop', { x: b.x, y: b.y }); } else if (t === 'loose') { if (b.grounded) { lying.set(b, 0); say('bombdown', { x: b.x, y: b.y }); } } else if (t > 0 && !(b.tele > 0)) { lying.set(b, 0); say('bombdown', { x: b.x, y: b.y }); } }
      if (lying.size > L.length) for (const b of lying.keys()) if (!L.includes(b)) lying.delete(b);
      for (let i = 0; i < U.length; i++) { const b = U[i], s = flying.get(b); if (!s) { flying.set(b, { x: b.x, y: b.y, bat: b.bat }); say('throw', { f: b.owner, x: b.x, y: b.y }); } else { if (b.bat && b.bat !== s.bat) say('bat', { f: b.bat, x: b.x, y: b.y, dir: b.vx < 0 ? -1 : 1 }); s.bat = b.bat; s.x = b.x; s.y = b.y; } }
      if (flying.size > U.length) for (const b of flying.keys()) if (!U.includes(b)) { flying.delete(b); say('blast', { x: b.x, y: b.y, by: b.owner, f: null, big: false, hitme: false }); }   // a thrown bomb leaves the air in one way only
      const tally = G.stat ? G.stat.blasts : 0; if (tally > blasts) { let heard = slammer && slamBomb ? 1 : 0; for (const e of list) if (e.k === 'blast') heard++; if (tally > blasts + heard) { const at = dropped || blasted(); if (at) say('blast', { x: at.x, y: at.y - 40, by: dropped, f: null, big: false, hitme: false }); } } blasts = tally;   // thrown point-blank: it burst within the step it was thrown, and was never seen in the air
      if (moved && G.clock - leadAt > 4) { moved = false; const now = leads(G); if (now !== lead) { lead = now; leadAt = G.clock; say('lead', { f: player, x: player.x, y: player.y, up: now }); } }      // at most once in four seconds: a race of two is not a siren
      if (slammer && slamBomb) say('blast', { x: slammer.x, y: slammer.y - 8, by: slammer, f: null, big: true, hitme: false });
      if (list.length > 1) { let me = false; for (const h of list) if ((h.k === 'hurt' || h.k === 'held') && h.blast && h.me) me = true; if (me) for (const e of list) if (e.k === 'blast') e.hitme = true; }
      return list;
    }
    /* tell({ k: 'hit', f, m, w, x, y, type, dir }): something that is known before the round shows it, such as an online guest's own blow, heard at once instead of after the trip to the host and back.
       The same beast's next loss of health within 0.4 s is then taken as this one, and is not said twice */
    const tell = e => { told.push(e); if (e.k === 'hit' && e.m && !e.numb) for (const s of beasts) if (s.m === e.m) s.mute = clock + 0.4; };
    return { frame, reset, tell, STRIDE };
  }
  root.SandWatch = { create, surface };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SandWatch;
})(typeof window !== 'undefined' ? window : globalThis);
