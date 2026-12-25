// The painted nomads, inside the game. index.html knows only this file (its side: search for CAST there; the guide: lab/game/CAST-HOOKS.md).
// Each nomad is one line below: the number is the seat in ROSTER, the file is what plugs a figure in. A seat without a line, or whose files do not load, keeps the drawing it has always had.
const WHO = {
  1: './zahra/nomad.js',
};
/* A figure answers to the calls of the lab: reset(S), event(e, S), step(S), draw(R, S, x, y, al, alV). S.f is not the game's fighter but a copy of it (see Actor.look), so no figure can ever write into a round.
   A nomad.js exports load(env) -> { make() a new figure, R its own Canvas 2D renderer with the textures in it }. Everything the game asks of any nomad is done here, once for all of them. */
const DT = 1 / 60, mix = (a, b, k) => a + (b - a) * k, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;

// Lets a figure's own C2Renderer paint on whatever canvas the game is painting on, under the transform it finds there. own: nobody else is on that canvas (a cell of light.js), so the figure needs no layer of its own
class Brush {
  constructor(R) { this.R = R; this.o = null; const begin = R.beginFigure.bind(R), end = R.endFigure.bind(R);
    R.beginFigure = (x, y, w, h) => { const g = this.o && this.o.grow || 0, v = g ? 14 : 0, a = [x - g, y - v, w + 2 * g, h + 2 * v]; if (this.o && this.o.own) { this.at = a; return; } begin(...a); };      // grow: a weapon in full swing reaches farther than the box a figure asks for. Without it a whip was cut off in the 2D arena and in the demos
    R.endFigure = o => { const q = this.o || {}, c = q.own ? R.c : R.lc;
      if (q.wash || q.flat) { c.save(); if (q.own) { const [x, y, w, h] = this.at, v = R.view; c.setTransform(v.s, 0, 0, v.s, v.x, v.y); c.beginPath(); c.rect(x, y, w, h); } else { c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.rect(0, 0, R.pw, R.ph); }
        c.globalAlpha = 1; c.globalCompositeOperation = q.flat ? 'source-in' : 'source-atop'; c.fillStyle = q.flat || q.wash; c.fill(); c.restore(); }      // flat: the whole figure in one colour (an afterimage). wash: a tint over it (frost)
      if (!q.own) end({ ...o, alpha: q.alpha === undefined ? 1 : q.alpha }); }; }
  // (x, y): the point of the world that lies at the origin of the present transform
  on(ctx, x, y, o, fn) {
    const R = this.R, t = ctx.getTransform(), keep = [R.c, R.top, R.view, R.off], alpha = ctx.globalAlpha; ctx.save(); R.c = R.top = ctx; R.view = R.off = { s: t.a, x: t.e - x * t.a, y: t.f - y * t.a }; this.o = o || {}; if (this.o.alpha === undefined) this.o.alpha = alpha;
    try { fn(R); } finally { this.o = null; [R.c, R.top, R.view, R.off] = keep; ctx.restore(); }
  }
}

// One figure and the fighter it stands for. The game's fields say everything that happened; what the figure needs as an event is read off as the difference between two steps
class Actor {
  constructor(kit, f) { this.kit = kit; this.fig = kit.make(); this.me = {}; this.S = { f: this.me, T: { speed: 220 }, calm: false, ev: [] }; this.fd = f.dir; this.wait = 0; this.was = {}; this.look(f); this.note(f); this.fig.weapon = f.weapon.id; this.fig.reset(this.S); }
  look(f) {
    const m = this.me, rope = !!f.onRope; for (const k of ['x', 'y', 'vx', 'vy', 'stun', 'swingT', 'swingDur', 'stabAlt', 'step', 'bomb', 'aimT', 'aimLen', 'dashT', 'burrowT', 'ghostT', 'slam', 'plat', 'onRope', 'rangOut']) m[k] = f[k];
    m.dir = this.fd; m.grounded = f.grounded || rope; m.turning = f.turning && !rope; m.moving = f.moving && !rope; m.inv = 0;       // inv: the game itself blinks whoever cannot be hurt
    if (rope) m.vx = m.vy = 0; m.weapon = f.weapon.id; m.shoe = f.shoe.id;
  }
  // back in view after a while: she stands where she is now, hair and cloth hang, and a few steps along her way here set them going
  wake(f, calm) { this.away = false; this.fd = f.dir; this.wait = 0; this.S.calm = calm; this.look(f); this.fig.weapon = f.weapon.id; this.fig.reset(this.S); const m = this.me; for (let i = 5; i > 0; i--) { m.x = f.x - m.vx * DT * i; if (!f.grounded && !f.onRope) m.y = f.y - m.vy * DT * i; this.fig.step(this.S); } this.note(f); }
  note(f) { const w = this.was; w.g = f.grounded; w.rope = !!f.onRope; w.vy = f.vy; w.alt = f.stabAlt; w.threw = f.threw; w.cuts = f.cuts; w.stun = f.stun; w.net = f.snareCd; }
  step(f, calm) {
    const w = this.was, e = this.S.ev, was = this.fd; e.length = 0; this.S.calm = calm;
    // rivals dither left and right while they line up on a target: the body only turns once they mean it. Whoever turns out of a run, or is already on his way over there, means it: waiting then had her run backwards for a tenth of a second, and threw her over from one lean into the other when the turn did come
    if (f.dir === this.fd) this.wait = 0; else if (!f.isBot || f.turning || f.vx * f.dir > 60 || f.stabAlt !== w.alt || f.threw !== w.threw || f.cuts !== w.cuts || f.stun > 0 || f.dashT > 0 || (this.wait += DT) > 0.1) { this.fd = f.dir; this.wait = 0; }
    this.look(f);
    if (f.cuts !== w.cuts) e.push({ k: 'teleport', dx: f.cutX, dy: f.cutY });
    if (f.stun > 0 && w.stun <= 0) e.push({ k: 'hurt', dir: -f.dir });
    else if (!f.grounded && !f.onRope && f.vy < -120) { if (w.g || w.rope) e.push({ k: 'jump', y: f.y }); else if (f.vy < w.vy - 160) e.push({ k: 'hop' }); }
    if (f.grounded && !w.g && !w.rope && f.cuts === w.cuts) e.push({ k: 'land', v: w.vy });
    if (f.threw !== w.threw) e.push({ k: 'throw' }); else if (f.stabAlt !== w.alt) e.push({ k: 'strike' });
    if (f.snareCd > w.net + 0.2) e.push({ k: 'snare' });
    this.note(f); this.fig.weapon = f.weapon.id; for (const q of e) this.fig.event(q, this.S); this.fig.step(this.S);
  }
}

export async function loadCast(env) {
  const kits = new Map(), actors = new WeakMap(); let acc = 0;
  await Promise.all(Object.entries(WHO).map(async ([seat, file]) => { try { const m = await import(file), kit = await m.load(env); kit.brush = new Brush(kit.R); kits.set(+seat, kit); } catch (e) { console.warn('painted nomad ' + seat + ' did not load, the old drawing stays: ' + e.message); } }));
  const of = f => { let a = actors.get(f); if (a !== undefined) return a; const kit = kits.get(f.id); a = kit ? new Actor(kit, f) : null; actors.set(f, a); return a; };
  const seen = f => f.burrowT <= 0 && f.ghostT <= 0;
  const air = (ctx, G, over, half) => { for (const f of G.fighters) { const a = of(f); if (!a || !a.fig.air || a.away || !seen(f) || Math.abs(f.x - G.cam.x) > half) continue; a.kit.brush.on(ctx, 0, 0, null, R => a.fig.air(R, over, env.alpha())); } };
  return {
    kits, of,
    // at the end of every step of a round, of its count and of a demo. Whoever is well off the screen rests: nobody sees that hair move, and on a phone held upright that is about half of the time
    step(G, calm) { for (const f of G.fighters) { const a = of(f); if (!a) continue; if (!env.near(f)) { a.away = true; continue; } if (a.away) a.wake(f, calm); a.step(f, calm); } },
    idle(G, dt, calm) { acc = Math.min(acc + dt, 0.1); while (acc >= DT) { acc -= DT; this.step(G, calm); } },                    // the title's scene has no steps of its own
    // the body, with the feet at the origin of the present transform. o: { own, wash }
    paint(ctx, f, o) { const a = of(f), k = env.alpha(); o.grow = f.swingT > 0 ? Math.max(24, (f.weapon.reach || 0) - 76) : 0; if (a.away) { if (!env.near(f)) return; a.wake(f, a.S.calm); } a.kit.brush.on(ctx, f.x, f.y, o, R => { a.fig.split = !(o && o.whole) && !(f.ghostT > 0); a.fig.draw(R, a.S, f.x, f.y, k, k); }); },
    // the same body as one flat colour, its feet at (x, y): what a gate or a fast shoe leaves behind
    shade(ctx, f, x, y, col) { const a = of(f), k = env.alpha(); if (!a) return false; a.kit.brush.on(ctx, 0, 0, { flat: col }, R => { a.fig.split = true; a.fig.draw(R, a.S, x, y, k, k); }); return true; },
    under: (ctx, G, half) => air(ctx, G, 0, half), over: (ctx, G, half) => air(ctx, G, 1, half),                                   // what flies round a figure: on the arena, never in a cell
    spot(f, what) { const a = of(f); return a && a.fig.spot ? a.fig.spot(what) : null; },                                          // 'bomb', 'head': where that is, from the feet, in the picture painted last
    face(f) { const a = of(f); return a ? a.kit.face || null : null; },                                                            // the head and shoulders of the painted portrait, for the podium
    tip(ctx, f, t) { const a = of(f); if (!a || !a.fig.tip) return false; a.kit.brush.on(ctx, 0, 0, null, R => a.fig.tip(R, t)); return true; },      // what shows of a nomad dug into the sand
  };
}
