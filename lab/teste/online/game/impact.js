/* Sandglass Coliseum: weight. Takes the watcher's list and answers, for whoever is drawing: where is the camera pushed, which figures hold still for a blink, how are they squashed, how bright is the flash.
   It runs on the wall clock and lives entirely on the drawing side. The simulation, G.clock and the round's timer never stop: online play stays in step. Nothing here is written into G,
   except between begin() and end(), which lend a held figure its frozen place for the length of one drawing and always hand the true one back.
   On a beat on which nothing is held, squashed or thrown it does nothing at all. */
(function (root) {
  'use strict';
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, TAU = Math.PI * 2;
  /* ms: the pause (the briefing's numbers; daggers strike eight times a second, so theirs is shorter). kick: how far the camera is thrown, in world units. rough: how much it rattles, 0 to 1. sq: squash of the one who is hit. buzz: the phone's motor, in ms */
  const POWER = {
    tap: { ms: 24, kick: 0.9, rough: 0, sq: 0.08, buzz: 7, soft: true }, light: { ms: 40, kick: 1.9, rough: 0.05, sq: 0.12, buzz: 10, soft: true }, heavy: { ms: 80, kick: 5.5, rough: 0.3, sq: 0.2, buzz: 24 },
    mace: { ms: 56, kick: 4, rough: 0.1, sq: 0.16, buzz: 15, soft: true }, pick: { ms: 50, kick: 3.6, rough: 0.08, sq: 0.15, buzz: 13, soft: true }, staff: { ms: 44, kick: 3, rough: 0.05, sq: 0.13, buzz: 11, soft: true }, hook: { ms: 44, kick: -3.2, rough: 0.05, sq: 0.13, buzz: 11, soft: true }, whip: { ms: 32, kick: 3.4, rough: 0.1, sq: 0.11, buzz: 9, soft: true }, sickle: { ms: 32, kick: 2.8, rough: 0.05, sq: 0.11, buzz: 9, soft: true }, rod: { ms: 36, kick: 2.6, rough: 0.35, sq: 0.12, buzz: 10, soft: true }, fan: { ms: 24, kick: 1.8, rough: 0, sq: 0.08, buzz: 7, soft: true }, bow: { ms: 44, kick: 2.2, rough: 0.05, sq: 0.13, buzz: 10, soft: true }, rang: { ms: 36, kick: 2.4, rough: 0.05, sq: 0.12, buzz: 10, soft: true },      // one row a weapon. A hook pulls the view towards you. soft: struck on the run it rests the pose only, the body travels on
    capture: { ms: 100, kick: 2.6, rough: 0, sq: 0.14, buzz: [14, 34, 26] }, hurt: { ms: 80, kick: 7, rough: 0.35, sq: 0.18, buzz: [30, 24, 16] }, blast: { ms: 120, kick: 13, rough: 1, sq: 0.24, buzz: [46, 30, 34, 26, 18] }, stomp: { ms: 80, kick: 8, rough: 0.45, sq: 0.2, buzz: 32 },
  };
  const WEAPON = { daggers: 'tap', hammer: 'heavy', stomp: 'heavy', mace: 'mace', pick: 'pick', staff: 'staff', hook: 'hook', whip: 'whip', sickle: 'sickle', rod: 'rod', fan: 'fan', bow: 'bow', rang: 'rang' };   // whatever else there may be is light
  const CONTACT = { staff: 0.35, daggers: 0.3, hammer: 0.46, whip: 0.4, hook: 0.42, mace: 0.42, sickle: 0.3, pick: 0.46, rod: 0.3, fan: 0.4, any: 0.42 };   // how far through its swing each weapon is when it looks like it touches, read off the painted figure (proof/strip-*.png). Belongs to the drawing: change it with the poses
  const RUSH = 0.03;         // the first seconds of a hold: the picture hurries to the moment of contact, then rests there
  const LEASH = 34;          // a held figure is never drawn further than this from where it really is
  const FLASH_GAP = 0.4;     // seconds between two full-screen lights: at most 2.5 a second, under the 3 that can trouble photosensitive players

  /* opt.beat(o): how far through its swing the painted figure of this nomad is, 0 to 1, or -1 when it has none: the light of a blow then stays with the weapon that is painted */
  function create(opt) {
    opt = opt || {}; const I = { on: true, calm: false, haptics: true, strength: 1, held: false, live: false, punch: null, camera: { x: 0, y: 0, zoom: 1 }, light: { a: 0, x: 0, y: 0 }, stats: { holds: 0, kicks: 0, flashes: 0, buzzes: 0, cancelled: 0 }, POWER, CONTACT };   // held: somebody is being held. live: somebody is squashed or white
    let t = 0, was = 0, flashAt = -9, lightA = 0, lightAt = -9, buzzAt = -9, sd = 48271, still = false; const holds = new Map(), bodies = new Map(), kicks = [], lent = [], beat = opt.beat || (() => -1);
    const rnd = () => (sd = Math.imul(sd, 48271) >>> 0) / 4294967296, canBuzz = opt.vibrate !== undefined ? opt.vibrate : typeof navigator !== 'undefined' && navigator.vibrate ? p => navigator.vibrate(p) : null;
    I.canBuzz = !!canBuzz;
    try { const mq = matchMedia('(prefers-reduced-motion: reduce)'); I.calm = mq.matches; if (mq.addEventListener) mq.addEventListener('change', e => { I.calm = e.matches; }); } catch (e) {}   // reduced motion: no kick, no rattle, no zoom, no flash, no squash. The short holds stay: they are stillness, not motion
    const buzz = p => { if (!canBuzz || !I.haptics || t - buzzAt < 0.07) return; buzzAt = t; I.stats.buzzes++; try { canBuzz(p); } catch (e) {} };
    const kick = (x, y, a, rough) => { if (I.calm || a < 0.2 || !x && !y) return; I.stats.kicks++; const d = Math.hypot(x, y); if (kicks.length > 5) kicks.shift(); kicks.push({ x: x / d * a, y: y / d * a, r: rough, t, p: rnd() * 9 }); };
    const hold = (o, ms, soft) => { if (!o || ms <= 0) return; const h = holds.get(o), until = t + ms / 1000; if (h && h.until > t) { h.until = Math.max(h.until, until); return; } I.stats.holds++; holds.set(o, { x: o.x + (h ? h.ox : 0), y: o.y + (h ? h.oy : 0), sw: o.swingT > 0 ? o.swingDur || 0.14 : 0, from: t, rel: -1, dir: o.dir, until, ox: 0, oy: 0, lx: o.x, ly: o.y, at: t, go: !!soft && Math.abs(o.vx || 0) > 100 }); };      // go: only the pose rests, the body goes on. One frozen picture in eight at a run looked like a dropped one
    const squash = (o, k, flash) => { if (o) bodies.set(o, { t, k: I.calm ? 0 : k, f: flash ? 1 : 0 }); };
    const lamp = (x, y, a) => { if (I.calm || t - flashAt < FLASH_GAP) return; flashAt = t; I.stats.flashes++; lightA = a; lightAt = t; I.light.x = x; I.light.y = y; };
    const drop = () => { holds.clear(); bodies.clear(); kicks.length = 0; lightA = 0; I.punch = null; }, rest = () => { I.camera.x = I.camera.y = 0; I.camera.zoom = 1; I.light.a = 0; I.held = I.live = false; still = true; };
    // the public verbs, for a caller that would rather say it than have it watched
    I.hit = (power, dx, dy, actors, share) => { const p = POWER[power] || POWER.light, k = share === undefined ? 1 : share; for (const a of actors || []) hold(a, p.ms * (k < 1 ? 0 : 1)); kick(dx, dy, p.kick * k, p.rough * k); if (k >= 1) buzz(p.buzz); };

    function feel(e, list, pl) {
      const me = e.me;
      if (e.k === 'hit' || e.k === 'crumble') {
        if (me && !e.extra) { const P = POWER[WEAPON[e.w] || 'light']; if (!e.shot) { hold(pl, P.ms, P.soft); squash(pl, -0.45 * P.sq); } hold(e.m, P.ms); kick(P.kick < 0 ? -e.dir : e.dir, e.w === 'stomp' ? 1 : e.w === 'hammer' ? 0.5 : 0, Math.abs(P.kick), P.rough); buzz(P.buzz); }   // shot: an arrow or the boomerang struck far from the hand. What it struck holds, whoever let it go runs on
        if (e.k === 'hit') squash(e.m, me ? POWER[WEAPON[e.w] || 'light'].sq : 0.08);
      }
      else if (e.k === 'capture' && me) { const P = POWER.capture, n = e.n - (e.bonus ? 1 : 0), big = e.gilt ? 3 : n >= 4 ? 2 : n >= 2 ? 1 : 0; if (Math.abs(pl.x - e.x) < 90) hold(pl, P.ms, true); kick(pl.x - e.x, -20, [2, P.kick, 4, P.kick * 2][big], 0); squash(pl, P.sq); I.punch = { t, z: [0.01, 0.014, 0.022, 0.03][big] }; buzz(P.buzz); }
      else if (e.k === 'hurt') { if (me && !e.blast) { const P = POWER.hurt; hold(pl, P.ms); kick(e.dir, -0.3, P.kick, P.rough); buzz(P.buzz); } bodies.set(e.f, { t, k: 0, f: 1 }); }   // the drawing squashes a hurt nomad already: only the white flash is added
      else if (e.k === 'held' && me) { kick(e.dir, 0, 3, 0.2); squash(pl, 0.1, true); buzz(18); }
      else if (e.k === 'bite' && me) hold(e.m, POWER.hurt.ms);
      else if (e.k === 'stomp') { const d = Math.hypot(e.x - pl.x, e.y - pl.y), P = POWER.stomp; if (me) { hold(pl, P.ms); squash(pl, P.sq); buzz(P.buzz); } if (me || d < 300) kick(0, 1, P.kick * (me ? 1 : 0.4), P.rough * (me ? 1 : 0.4)); }
      else if (e.k === 'bat') { if (me) { hold(pl, POWER.heavy.ms); buzz(POWER.heavy.buzz); kick(e.dir, 0, POWER.heavy.kick, 0.2); } }
      else if (e.k === 'blast') {
        const dx = pl.x - e.x, dy = pl.y - 26 - e.y, d = Math.hypot(dx, dy), near = clamp(1 - (d - 60) / 460, 0, 1), P = POWER.blast;
        if (near > 0) { kick(dx || 1, dy * 0.6, P.kick * (e.hitme ? 1 : near * near * 0.9), P.rough * near); lamp(e.x, e.y, 0.30 * near); if (e.hitme || near > 0.5) buzz(e.hitme ? P.buzz : [20, 30, 14]); }
        for (const h of list) if ((h.k === 'hurt' || h.k === 'held') && h.blast && (h.me || e.by === pl)) hold(h.f, P.ms); if (e.hitme || e.by === pl && e.big) hold(pl, P.ms);
      }
      else if (e.k === 'go') kick(0, 1, 2, 0); else if (e.k === 'jewel' && me) { if (e.streak === 0 || e.streak % 3 === 2) buzz(5); } else if (e.k === 'weak' && me) buzz(6); else if (e.k === 'gate' && me) { holds.delete(pl); buzz([8, 60, 14]); } else if (e.k === 'lead') { if (e.up) { if (!I.punch) I.punch = { t, z: 0.02 }; buzz([10, 50, 18]); } } else if (e.k === 'last') buzz(e.n <= 3 ? 16 : 8);
      else if (e.k === 'round' || e.k === 'left' || e.k === 'over' || e.k === 'pause') { drop(); if (e.k === 'over') { kick(0, 1, POWER.blast.kick, 0.6); lamp(pl.x, pl.y - 40, 0.26); buzz([40, 60, 80]); } }   // pause: the picture stops with the round, and may not stop in the middle of a blow
    }
    // ---- figures: hold, then ease back to where they really are
    const settle = (h, o) => {
      const far = Math.abs(o.x - h.lx) > 60 || Math.abs(o.y - h.ly) > 60; if (far || o === I.pl && h.until > t && (o.dir !== h.dir && o.swingT <= 0 || o.vy < -350 && !(o.stun > 0))) { if (h.until > t) I.stats.cancelled++; if (far) { holds.delete(o); return; } h.until = t; }   // a teleport ends it outright; your own turn or jump ends it early, so the pad never feels late
      const dt = Math.min(0.05, t - h.at); h.at = t; h.lx = o.x; h.ly = o.y; if (h.until > t && !h.go && (Math.abs(h.x - o.x) >= LEASH || Math.abs(h.y - o.y) >= LEASH)) h.until = t;
      if (h.go) { h.ox = h.oy = 0; if (h.until <= t && !(h.sw && o.swingT > 0)) holds.delete(o); } else if (h.until > t) { h.ox = clamp(h.x - o.x, -LEASH, LEASH); h.oy = clamp(h.y - o.y, -LEASH, LEASH); } else { const k = Math.exp(-dt / 0.04); h.ox *= k; h.oy *= k; if (Math.abs(h.ox) + Math.abs(h.oy) < 0.3) { h.ox = h.oy = 0; if (!(h.sw && o.swingT > 0)) holds.delete(o); } }
    }, fade = (b, o) => { if (t - b.t > 0.5) bodies.delete(o); };
    I.pl = null;
    I.frame = (G, list, nowMs) => {
      const s = nowMs / 1000, pl = I.pl = G.player; if (!was || s - was > 0.5) { drop(); } was = t = s; if (!I.on || !pl) { drop(); rest(); return; }
      if (list.length) for (let i = 0; i < list.length; i++) feel(list[i], list, pl);
      if (!holds.size && !bodies.size && !kicks.length && !I.punch && !lightA) { if (!still) rest(); return; } still = false;
      if (holds.size) holds.forEach(settle); if (bodies.size) bodies.forEach(fade); I.held = holds.size > 0; I.live = bodies.size > 0;
      // ---- camera: thrown at once in the direction of the blow, back past the middle, still. The rattle rides on top and dies first
      let x = 0, y = 0; for (let i = kicks.length - 1; i >= 0; i--) { const k = kicks[i], a = t - k.t; if (a > 0.6) { kicks.splice(i, 1); continue; } const push = (1 - Math.exp(-(a + 0.012) / 0.012)) * Math.exp(-a / 0.085) * Math.cos(a * TAU / 0.3), shake = k.r * 6.5 * Math.exp(-a / 0.13); x += k.x * push + shake * (Math.sin(a * 151 + k.p) * 0.7 + Math.sin(a * 97 + k.p * 3) * 0.3); y += k.y * push + shake * 0.8 * (Math.sin(a * 131 + k.p * 2) * 0.7 + Math.sin(a * 89 + k.p) * 0.3); }
      const m = Math.hypot(x, y), M = 17; if (m > M) { x *= M / m; y *= M / m; } I.camera.x = I.calm ? 0 : x; I.camera.y = I.calm ? 0 : y;
      const z = I.punch ? t - I.punch.t : 9; if (z > 0.25) I.punch = null; I.camera.zoom = I.calm || !I.punch ? 1 : 1 + I.punch.z * Math.exp(-z / 0.07);
      const l = t - lightAt; if (l > 0.3) lightA = 0; I.light.a = I.calm ? 0 : lightA * Math.exp(-l / 0.07);
      if (I.strength !== 1) { const s = I.strength; I.camera.x *= s; I.camera.y *= s; I.camera.zoom = 1 + (I.camera.zoom - 1) * s; I.light.a *= s; }   // the player's own measure: 1, 0.4 or 0. The short holds stay: they are stillness
    };
    /* squash and stretch about the feet, on top of whatever the drawing does by itself: { sx, sy, k }, k 0 when there is none. The same object each time */
    const REST = { sx: 1, sy: 1, k: 0 }, OUT = { sx: 1, sy: 1, k: 1 };
    I.body = o => { const b = bodies.get(o); if (!b || !b.k) return REST; const a = t - b.t; if (a > 0.32) return REST; const q = b.k * Math.exp(-a / 0.075) * Math.cos(a * TAU / 0.19); OUT.sx = 1 - q; OUT.sy = 1 + q * 0.8; return OUT; };
    /* 1 for the first two or three frames after being hurt, then nothing: paint the figure white by this much */
    I.flash = o => { const b = bodies.get(o); return b && b.f && !I.calm && I.strength ? clamp(1 - (t - b.t - 0.034) / 0.034, 0, 1) : 0; };
    I.holding = o => { const h = holds.get(o); return h ? h.until > t ? 1 : 2 : 0; };
    /* for a figure with bones of its own: 0 go on as always, 1 hurry (the first 30 ms), 2 rest. It is asked once a step */
    I.stage = o => { const h = holds.get(o); return !h || h.until <= t ? 0 : t - h.from < RUSH - 0.004 ? 1 : 2; };
    I.contact = id => CONTACT[id] || CONTACT.any;
    /* wrap the drawing of the world: begin(); try { draw } finally { end(); } */
    const lend = (h, o) => { lent.push(o, o.x, o.y, o.swingT); if (h.go) {} else if (h.until > t) { o.x = clamp(h.x, o.x - LEASH, o.x + LEASH); o.y = clamp(h.y, o.y - LEASH, o.y + LEASH); } else { o.x += h.ox; o.y += h.oy; } if (h.sw && o.swingT > 0) o.swingT = swing(o, h); };
    I.begin = () => { if (lent.length) I.end(); if (holds.size) holds.forEach(lend); };
    /* The rules land a blow on the first frame of its swing, so a pose frozen there would be the wind-up, with the weapon still behind the head. The picture hurries to the moment of contact
       (half-way through), rests there, and spends what is left of the swing on the follow-through. The swing begins and ends when the rules say */
    const swing = (o, h) => { const D = h.sw, C = I.contact(o.weapon && o.weapon.id), p = clamp(1 - o.swingT / D, 0, 1), own = beat(o); let q; if (own >= 0) q = Math.min(1, own); else if (h.until > t) q = C * Math.min(1, 0.45 + (t - h.from) / RUSH); else { if (h.rel < 0) h.rel = p; q = C + (1 - C) * clamp((p - h.rel) / Math.max(0.05, 1 - h.rel), 0, 1); } return Math.max(0.0001, D * (1 - q)); };
    I.end = () => { for (let i = 0; i < lent.length; i += 4) { const o = lent[i]; o.x = lent[i + 1]; o.y = lent[i + 2]; if (lent[i + 3] !== undefined) o.swingT = lent[i + 3]; } lent.length = 0; };
    I.offset = o => { const h = holds.get(o); return h ? [h.ox, h.oy] : [0, 0]; };
    return I;
  }
  root.SandImpact = { create, POWER };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SandImpact;
})(typeof window !== 'undefined' ? window : globalThis);
