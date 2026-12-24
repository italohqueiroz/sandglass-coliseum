// Movement sandbox, pure simulation. No drawing, no DOM: runs the same in the browser and in Node.
// The world numbers are copied from the game's index.html (P, GROUND, WW, GRAV, findLanding, the contact tests).

export const WW = 1200, GROUND = 1000;
export const P = [
  { x: 0, y: GROUND, w: WW, tier: 0, ground: true },
  { x: 0, y: 820, w: 460, tier: 1 }, { x: 740, y: 820, w: 460, tier: 1 },
  { x: 0, y: 640, w: 460, tier: 2 }, { x: 740, y: 640, w: 460, tier: 2 },
  { x: 380, y: 460, w: 440, tier: 3, start: true },
];
P.forEach((p, i) => p.i = i);

// The game has no single hit box: a nomad is a foot point plus these tests. They are the same for every nomad.
// Added for the cast: one rope between the ground and the first deck, and bombs that can be picked up and thrown. The names and numbers are the game's (onRope, step, ropeLock, bomb, aimT). Nothing here runs unless he takes the rope or carries a bomb
export const ROPES = [{ x: 330, y1: 820, y2: 1000, top: P[1], bot: P[0] }, { x: 870, y1: 640, y2: 820, top: P[4], bot: P[2] }];
export const BOMB = { vx: 460, vy: -280, fuse: 0.9, wind: 0.26, grav: 1500 };

export const HIT = {
  ledge: 6,                              // findLanding and the walk-off test: how far past the slab edge a foot still counts
  wall: 16,                              // clamp at the arena walls
  bite: { hw: 11 },                      // |dx| < monster.r + 11
  shot: { hw: 18, top: -68, bot: 4 },    // a flying bomb bursts on contact
  pick: { hw: 26, top: -50, bot: 14 },   // loose jewels
  heart: -26,                            // blasts measure from this height
};

export const DEFAULTS = {
  hz: 60,
  speed: 220, tAccel: 0.07, tStop: 0.06, tTurn: 0.05, air: 0.65,
  coyote: 0.09, buffer: 0.15, cut: 0.45,
  grav: 1500, apexV: 120, apexG: 0.62, fallG: 1.35, maxFall: 900,
  hJump: 105, hAir: 93, twin: 0,
  camLook: 74, camHop: 128, zoomIn: 1.35, zoomOut: 1.2,
};
export const PRESETS = {
  normal: { label: 'Normal', hJump: 105, twin: 0 },
  spring: { label: 'Spring 228', hJump: 228, twin: 0 },
  twin:   { label: 'Twin 198', hJump: 105, hAir: 93, twin: 1 },
};

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sign = v => v < 0 ? -1 : 1;

export function gravityAt(T, vy) {                 // lighter around the top of the arc, heavier on the way down
  if (Math.abs(vy) < T.apexV) return T.grav * T.apexG;
  return vy > 0 ? T.grav * T.fallG : T.grav;
}
// launch speed whose discrete apex is exactly h, found on the real stepper so 60 and 120 Hz both hit the number
const vCache = new Map();
export function launchSpeed(T, h) {
  const key = [h, T.hz, T.grav, T.apexV, T.apexG].join();
  if (vCache.has(key)) return vCache.get(key);
  const dt = 1 / T.hz, top = v => { let vy = -v, y = 0; for (let i = 0; i < 2000 && vy < 0; i++) { vy += gravityAt(T, vy) * dt; if (vy < 0) y += vy * dt; } return -y; };
  let a = 0, b = 3000; for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (top(m) < h) a = m; else b = m; }
  const v = (a + b) / 2; if (vCache.size > 200) vCache.clear(); vCache.set(key, v); return v;
}

export function findLanding(x, prevY, y, skip) {
  let best = null;
  for (const p of P) {
    if (p === skip || x < p.x - HIT.ledge || x > p.x + p.w + HIT.ledge) continue;
    if (prevY <= p.y && y >= p.y && (!best || p.y < best.y)) best = p;
  }
  return best;
}

export function createSim(tune) {
  const S = {
    T: Object.assign({}, DEFAULTS, tune), t: 0, tick: 0,
    f: { x: 600, y: 460, vx: 0, vy: 0, kx: 0, dir: 1, grounded: true, plat: P[5], turning: false, coyote: 0, airJumps: 0, cut: true, jumped: false,
         dropPlat: null, dropT: 0, stun: 0, inv: 0, strikeCd: 0, swingT: 0, swingDur: 0.18, buf: 0, held: false, moving: false, onRope: null, step: 0, ropeLock: 0, bomb: false, aimT: 0, aimLen: 0.26 },
    prev: { x: 600, y: 460 }, cam: { x: 600, y: 390, zoom: 1.35, vx: 0, vy: 0, look: 0, anchor: 460 }, prevCam: { x: 600, y: 390, zoom: 1.35 },
    dummies: [{ x: 250, plat: P[0] }, { x: 930, plat: P[0] }, { x: 170, plat: P[1] }, { x: 1010, plat: P[2] }, { x: 760, plat: P[5] }].map(d => ({ ...d, y: d.plat.y, a: 0, va: 0, hit: 0 })),
    ev: [], calm: false, flying: [],
  };
  snapCamera(S);                         // frames it in whatever view is live; only setView may change that, so measure() can build throwaway sims behind the panel
  return S;
}

export function teleport(S, x, y, plat) {            // Blink, Swap, gates: the body and its previous state move at once, so nothing is drawn in between; the camera then glides over
  const f = S.f, dx = x - f.x, dy = y - f.y;
  f.x = x; f.y = y; f.vy = 0; S.prev.x = x; S.prev.y = y;
  f.grounded = !!plat; if (plat) f.plat = plat;
  S.ev.push({ k: 'teleport', dx, dy });
}

export function hurt(S, dir, stun = 0.45) {
  const f = S.f; if (f.inv > 0) return;
  f.stun = stun; f.inv = 1.1; f.kx = dir * 430; f.vy = -240; f.grounded = false; f.jumped = false; f.cut = true;   // same shove shape the game's hurtFighter gives a bite
  S.ev.push({ k: 'hurt', dir });
}

function onRope(S, inp, dt) {                       // the game's own rules for a climber; true while he is on it
  const f = S.f, up = inp.up, down = inp.down; f.ropeLock = Math.max(0, f.ropeLock - dt);
  if (!f.onRope) { if (f.ropeLock > 0 || f.stun > 0) return false; const r = up ? ROPES.find(r => Math.abs(f.x - r.x) < 16 && f.y > r.y1 + 2 && f.y <= r.y2 + 12) : down && f.grounded && !inp.jump ? ROPES.find(r => r.top === f.plat && Math.abs(f.x - r.x) < 16) : null; if (!r) return false; f.onRope = r; f.y = up ? Math.min(f.y, r.y2 - 1) : r.y1 + 3; f.grounded = false; }
  const r = f.onRope; if (f.stun > 0) { f.onRope = null; f.ropeLock = 0.3; return false; }
  const cy = (down ? 1 : 0) - (up ? 1 : 0); f.x = r.x; f.vx = f.vy = f.kx = 0; f.y += cy * 145 * dt; if (cy) f.step += dt * 10; f.coyote = 0; f.jumped = false; f.turning = false; f.moving = false;
  if (f.y <= r.y1) { f.y = r.y1; f.onRope = null; f.grounded = true; f.plat = r.top; f.ropeLock = 0.25; } else if (f.y >= r.y2) { f.y = r.y2; f.onRope = null; f.grounded = true; f.plat = r.bot; f.ropeLock = 0.25; }
  else if (inp.jump) { f.onRope = null; f.vy = -380; f.kx = (inp.mx || 0) * 150; f.ropeLock = 0.3; if (inp.mx) f.dir = sign(inp.mx); S.ev.push({ k: 'jump', y: f.y }); f.buf = 0; }
  return true;
}
export function takeBomb(S) { const f = S.f; if (f.stun <= 0 && !f.onRope) f.bomb = true; }
export function throwBomb(S) { const f = S.f; if (f.bomb && !f.onRope && f.aimT <= 0) { f.aimT = f.aimLen = BOMB.wind; } }
function bombs(S, dt) {
  const f = S.f; if (f.aimT > 0 && (f.aimT -= dt) <= 0) { f.aimT = 0; if (f.bomb) { f.bomb = false; S.flying.push({ x: f.x + f.dir * 16, y: f.y - 40, px: f.x + f.dir * 16, py: f.y - 40, vx: f.dir * BOMB.vx, vy: BOMB.vy, t: 0 }); S.ev.push({ k: 'throw' }); } }
  for (const b of S.flying) { b.px = b.x; b.py = b.y; b.vy += BOMB.grav * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.t += dt; if (b.vy > 0 && findLanding(b.x, b.py, b.y)) b.t = 9; } S.flying = S.flying.filter(b => b.t < BOMB.fuse);
}

// inp: { mx, up, down, jump: pressed this tick, held: button is down, strike }
export function step(S, inp) {
  const T = S.T, f = S.f, dt = 1 / T.hz;
  S.t += dt; S.tick++; S.prev.x = f.x; S.prev.y = f.y;
  f.stun = Math.max(0, f.stun - dt); f.inv = Math.max(0, f.inv - dt); f.strikeCd = Math.max(0, f.strikeCd - dt); f.swingT = Math.max(0, f.swingT - dt);
  f.dropT = Math.max(0, f.dropT - dt);
  if (inp.jump) f.buf = T.buffer + dt;
  f.buf = Math.max(0, f.buf - dt);
  let mx = f.stun > 0 ? 0 : clamp(inp.mx || 0, -1, 1);
  f.moving = !!mx; f.held = !!inp.held;
  bombs(S, dt); if (onRope(S, inp, dt)) { stepCamera(S, dt); return; }

  // jump: from the ground, within the ledge tolerance, or a spare hop
  if (f.buf > 0 && f.stun <= 0) {
    if (f.grounded && inp.down && !f.plat.ground && !f.plat.start) {
      f.dropPlat = f.plat; f.dropT = 0.3; f.grounded = false; f.coyote = 0; f.buf = 0; f.jumped = true; f.cut = true;
    } else if (f.grounded || f.coyote > 0) {
      f.vy = -launchSpeed(T, T.hJump); f.grounded = false; f.coyote = 0; f.buf = 0; f.jumped = true; f.cut = false; f.airJumps = T.twin ? 1 : 0;
      S.ev.push({ k: 'jump', y: f.y });
    } else if (f.airJumps > 0) {
      f.vy = -launchSpeed(T, T.hAir); f.airJumps--; f.buf = 0; f.cut = false; S.ev.push({ k: 'hop' });
    }
  }
  if (!f.grounded && !f.cut && f.vy < 0 && !inp.held) { f.vy *= T.cut; f.cut = true; }   // once per jump, also for a buffered press already let go

  if (f.swingT <= 0 && mx) f.dir = sign(mx);
  if (inp.strike && f.strikeCd <= 0 && f.stun <= 0) {
    f.strikeCd = 0.3; f.swingDur = 0.18; f.swingT = 0.18; S.ev.push({ k: 'strike' });
    for (const d of S.dummies) if (Math.abs(d.x - f.x) < 68 + 14 && Math.abs(d.y - f.y) < 46) { d.va += sign(d.x - f.x || f.dir) * 9; d.hit = 0.16; S.ev.push({ k: 'hit', x: d.x, y: d.y - 34 }); }
  }

  // ground run with real acceleration; the air keeps 65% of that control
  const want = mx * T.speed, k = f.grounded ? 1 : T.air;
  if (want && f.vx && sign(want) !== sign(f.vx)) f.turning = true;
  let rate = want === 0 ? T.speed / T.tStop : f.turning ? 2 * T.speed / T.tTurn : T.speed / T.tAccel;
  const dv = want - f.vx, lim = rate * k * dt;
  if (Math.abs(dv) <= lim + 1e-9) { f.vx = want; f.turning = false; } else f.vx += sign(dv) * lim;
  f.x += (f.vx + f.kx) * dt;
  if (f.x < HIT.wall || f.x > WW - HIT.wall) { f.x = clamp(f.x, HIT.wall, WW - HIT.wall); f.vx = 0; }
  f.kx *= Math.pow(0.004, dt); if (Math.abs(f.kx) < 4) f.kx = 0;

  if (f.grounded) {
    if (f.x < f.plat.x - HIT.ledge || f.x > f.plat.x + f.plat.w + HIT.ledge) { f.grounded = false; f.jumped = false; f.coyote = T.coyote; f.vy = 0; f.airJumps = T.twin ? 1 : 0; }
  } else {
    f.coyote = Math.max(0, f.coyote - dt);
    f.vy = Math.min(T.maxFall, f.vy + gravityAt(T, f.vy) * dt);
    const was = f.y; f.y += f.vy * dt;
    if (f.vy >= 0) {
      const land = findLanding(f.x, was, f.y, f.dropT > 0 ? f.dropPlat : null);
      if (land) { S.ev.push({ k: 'land', v: f.vy }); f.y = land.y; f.vy = 0; f.grounded = true; f.plat = land; f.jumped = false; f.coyote = 0; }
    }
  }
  for (const d of S.dummies) { d.va += (-d.a * 260 - d.va * 7) * dt; d.a += d.va * dt; d.hit = Math.max(0, d.hit - dt); }
  stepCamera(S, dt);
}

/* ---------- camera ---------- */
export const VIEW = { w: 390, h: 844, scale: 0.75, top: 170, bottom: GROUND + 250 };
export function setView(w, h) { VIEW.w = w; VIEW.h = h; VIEW.scale = Math.max(0.55, Math.min(1.1, Math.min(w, h) / 520)); }   // same scale rule as the game
function camLimits(z) { const s = VIEW.scale * z; return { hw: VIEW.w / s / 2, hh: VIEW.h / s / 2 }; }
function camClamp(x, y, z) {
  const { hw, hh } = camLimits(z);
  return [2 * hw < WW ? clamp(x, hw - 30, WW - hw + 30) : WW / 2, VIEW.top + hh < VIEW.bottom - hh ? clamp(y, VIEW.top + hh, VIEW.bottom - hh) : (VIEW.top + VIEW.bottom) / 2];
}
export function snapCamera(S, w, h) {
  if (w) setView(w, h); const c = S.cam, f = S.f; c.look = 0; c.anchor = f.y; c.vx = c.vy = 0; c.zoom = S.T.zoomIn;
  [c.x, c.y] = camClamp(f.x, f.y - 70, c.zoom); S.prevCam = { x: c.x, y: c.y, zoom: c.zoom };
}
const damp = (o, k, vk, goal, time, dt) => {            // critically damped spring
  const w = 2 / time, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), d = o[k] - goal, tmp = (o[vk] + w * d) * dt;
  o[vk] = (o[vk] - w * tmp) * e; o[k] = goal + (d + tmp) * e;
};
function stepCamera(S, dt) {
  const c = S.cam, f = S.f, T = S.T; S.prevCam.x = c.x; S.prevCam.y = c.y; S.prevCam.zoom = c.zoom;
  c.look += (f.vx / T.speed * T.camLook + f.dir * 16 - c.look) * Math.min(1, dt * 4.2);                              // leans ahead of the run
  if (f.grounded) c.anchor += (f.y - c.anchor) * Math.min(1, dt * 9);                                                // the frame belongs to the deck you stand on
  else if (f.y > c.anchor + 4) c.anchor = f.y;                                                                       // a fall is followed at once
  else if (f.y < c.anchor - T.camHop) c.anchor = f.y + T.camHop;                                                     // only a leap taller than a hop lifts it
  const falling = !f.grounded && f.y >= c.anchor && f.vy > 260, down = falling ? Math.min(90, (f.vy - 260) * 0.2) : 0;    // only a real drop, below the deck she left: the way down of a hop does not move the frame
  const busy = S.calm ? 0 : clamp(Math.abs(f.vx) / T.speed * 0.6 + (falling ? 0.5 : 0), 0, 1);
  c.zoom += (T.zoomIn + (T.zoomOut - T.zoomIn) * busy - c.zoom) * Math.min(1, dt * 1.7);
  const g = camClamp(f.x + c.look, c.anchor - 70 + down, c.zoom);
  damp(c, 'x', 'vx', g[0], 0.16, dt); damp(c, 'y', 'vy', g[1], falling ? 0.12 : 0.24, dt);
}

/* ---------- measured, never assumed ---------- */
export function measure(tune) {
  const T = Object.assign({}, DEFAULTS, tune), dt = 1 / T.hz, r = {}, none = { mx: 0 };
  const fresh = (x = 600, plat = P[0], o) => { const S = createSim(Object.assign({}, T, o)); S.f.x = S.prev.x = x; S.f.y = S.prev.y = plat.y; S.f.plat = plat; S.dummies = []; return S; };
  { const S = fresh(200); let n = 0; while (S.f.vx < T.speed * 0.95 && n < 200) { step(S, { mx: 1 }); n++; } r.t95 = n * dt; while (S.f.vx < T.speed && n < 200) { step(S, { mx: 1 }); n++; } r.tTop = n * dt;
    const x = S.f.x; n = 0; while (S.f.vx > 0 && n < 200) { step(S, none); n++; } r.tStop = n * dt; r.stopDist = S.f.x - x; }
  { const S = fresh(400); for (let i = 0; i < 30; i++) step(S, { mx: 1 }); let n = 0; const x = S.f.x; let far = x; while (S.f.vx > -T.speed && n < 200) { step(S, { mx: -1 }); far = Math.max(far, S.f.x); n++; } r.tTurn = n * dt; r.turnOver = far - x; }
  const jump = (hold, o) => { const S = fresh(600, P[0], o), y0 = S.f.y; let top = y0, n = 0, up = 0; step(S, { mx: 0, jump: true, held: hold > 0 }); n++; top = Math.min(top, S.f.y);
    while (!S.f.grounded && n < 600) { const twin = o && o.twin && S.f.vy > -30 && S.f.airJumps > 0; step(S, { mx: 0, jump: twin, held: n < hold }); n++; if (S.f.y < top) { top = S.f.y; up = n; } } return { h: y0 - top, air: n * dt, up: up * dt }; };
  r.tap0 = jump(0); r.tap = jump(Math.round(0.07 * T.hz)); r.full = jump(999, { hJump: T.hJump, twin: 0 });
  const reach = o => { const S = fresh(200, P[0], o); let n = 0; step(S, { jump: true, held: true }); while (!S.f.grounded && n++ < 600) { const tw = o.twin && S.f.vy > -30 && S.f.airJumps > 0; step(S, { jump: tw, held: true }); } return S.f.plat.tier === 1; };
  { const o = { hJump: T.hJump, hAir: T.hAir, twin: T.twin }; r.now = jump(999, o); r.reachNow = reach(o); }            // whatever the sliders say right now, spare hop included
  r.reach = {}; r.preset = {};
  for (const k in PRESETS) { const o = { hJump: PRESETS[k].hJump, hAir: PRESETS[k].hAir || T.hAir, twin: PRESETS[k].twin }; r.reach[k] = reach(o); r.preset[k] = jump(999, o); }
  { let last = -1; for (let n = 0; n < 30; n++) { const S = fresh(470, P[1]); S.f.x = 460; let g = 0; while (S.f.grounded && g++ < 60) step(S, { mx: 1 }); for (let i = 0; i < n; i++) step(S, { mx: 1 }); step(S, { mx: 1, jump: true, held: true }); if (S.f.vy < -200) last = n; else break; } r.coyote = (last + 1) * dt; }
  { let best = -1; for (let n = 0; n < 30; n++) { const S = fresh(600); step(S, { jump: true, held: true }); const log = []; const probe = fresh(600); step(probe, { jump: true, held: true }); let air = 1; while (!probe.f.grounded) { step(probe, { held: true }); air++; } for (let i = 1; i < air - n; i++) step(S, { held: true }); step(S, { jump: true, held: true }); for (let i = 0; i < n + 2; i++) step(S, { held: true }); if (S.f.vy < -200) best = n; else if (n > 1) break; } r.buffer = best * dt; }
  { const S = fresh(400), x0 = S.f.x; for (let i = 0; i < 60; i++) step(S, { mx: 1 }); const x = S.f.x; let n = 0; step(S, { mx: 1, jump: true, held: true }); while (!S.f.grounded && n++ < 300) step(S, { mx: 1, held: true }); r.leap = S.f.x - x; }
  r.v0 = launchSpeed(T, T.hJump);
  return r;
}
