// The painted nomads, inside the game. index.html knows only this file (its side: search for CAST there; the guide: lab/game/CAST-HOOKS.md).
// Each nomad is one line below: the number is the row in ROSTER (f.look, not the seat f.id: the player may be any of them), the file is what plugs a figure in. A seat without a line, or whose files do not load, keeps the drawing it has always had.
const WHO = {
  0: './you/nomad.js',
  1: './zahra/nomad.js',
  2: './odo/nomad.js',
  3: './kessa/nomad.js',
};
/* A figure answers to the calls of the lab: reset(S), event(e, S), step(S), draw(R, S, x, y, al, alV). S.f is not the game's fighter but a copy of it (see Actor.look), so no figure can ever write into a round.
   A nomad.js exports load(env) -> { make() a new figure, R its own Canvas 2D renderer with the textures in it }. Everything the game asks of any nomad is done here, once for all of them. */
import { DT, pace } from './lean.js';
const mix = (a, b, k) => a + (b - a) * k, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;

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
    const R = this.R, t = ctx.getTransform(), keep = [R.c, R.top, R.view, R.off], alpha = ctx.globalAlpha; ctx.save(); R.c = R.top = ctx; R.view = R.off = { s: t.a, x: t.e - x * t.a, y: t.f - y * t.a }; this.o = o || {}; if (R.coarse) R.coarse(); R.lithe = !!this.o.lithe && t.a < 2.4; if (R.lithe) { ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; } if (this.o.alpha === undefined) this.o.alpha = alpha;
    try { fn(R); } finally { this.o = null; R.lithe = false; [R.c, R.top, R.view, R.off] = keep; ctx.restore(); }
  }
}

// One figure and the fighter it stands for. The game's fields say everything that happened; what the figure needs as an event is read off as the difference between two steps
class Actor {
  constructor(kit, f) { this.kit = kit; this.fig = kit.make(); this.me = {}; this.S = { f: this.me, T: { speed: 220 }, calm: false, ev: [] }; this.fd = f.dir; this.wait = 0; this.late = !!(f.id & 1); this.beat = 9; this.still = this.led = false; this.was = {}; this.look(f); this.note(f); this.fig.weapon = f.weapon.id; this.fig.reset(this.S); }
  look(f) {
    const m = this.me, rope = !!f.onRope; m.x = f.x; m.y = f.y; m.vx = f.vx; m.vy = f.vy; m.stun = f.stun; m.swingT = f.swingT; m.swingDur = f.swingDur; m.stabAlt = f.stabAlt; m.step = f.step; m.bomb = f.bomb; m.aimT = f.aimT; m.aimLen = f.aimLen; m.dashT = f.dashT; m.burrowT = f.burrowT; m.ghostT = f.ghostT; m.slam = f.slam; m.plat = f.plat; m.onRope = f.onRope; m.rangOut = f.rangOut;
    m.dir = this.fd; m.grounded = f.grounded || rope; m.turning = f.turning && !rope; m.moving = f.moving && !rope; m.inv = 0;       // inv: the game itself blinks whoever cannot be hurt
    if (rope) m.vx = m.vy = 0; m.weapon = f.weapon.id; m.shoe = f.shoe.id;
  }
  // back in view after a while: she stands where she is now, hair and cloth hang, and a few steps along her way here set them going
  wake(f, calm) { this.away = false; this.still = this.led = false; this.beat = 9; this.fd = f.dir; this.wait = 0; this.S.calm = calm; this.look(f); this.fig.weapon = f.weapon.id; this.fig.reset(this.S); const m = this.me; for (let i = 5; i > 0; i--) { m.x = f.x - m.vx * DT * i; if (!f.grounded && !f.onRope) m.y = f.y - m.vy * DT * i; this.fig.step(this.S); } this.note(f); }
  note(f) { const w = this.was; w.g = f.grounded; w.rope = !!f.onRope; w.vy = f.vy; w.alt = f.stabAlt; w.threw = f.threw; w.cuts = f.cuts; w.stun = f.stun; w.net = f.snareCd; w.bur = f.burrowT > 0; }
  // n: how many ticks of the game a step of the figure takes. 2: every second tick is skipped (the nomads take turns at that), unless something has just happened that must show at once. late: one was skipped since the last step
  // hold: this nomad is caught in a blow (impact.js). The rules land a blow on the first tick of a swing, with the weapon still behind the head: the figure snaps to where it touches (up to four steps a tick; touch: how far through the swing that is), then takes none until it is let go. The round knows nothing of it. beat: how far through its swing it is; still: it rests
  step(f, calm, n, hold, touch) {
    const w = this.was, e = this.S.ev, was = this.fd, rush = hold > 0 && (this.beat < touch || hold === 1 && this.beat > 1.2);
    this.still = hold > 0 && !rush && f.stabAlt === w.alt && f.threw === w.threw && f.cuts === w.cuts && !(f.stun > 0 && w.stun <= 0); if (this.still) return;
    if (n > 1 && !this.late && !(f.stabAlt !== w.alt || f.threw !== w.threw || f.cuts !== w.cuts || f.stun > 0 && w.stun <= 0)) { this.late = true; return; } this.late = false; e.length = 0; this.S.calm = calm;
    // rivals dither left and right while they line up on a target: the body only turns once they mean it. Whoever turns out of a run, or is already on his way over there, means it: waiting then had her run backwards for a tenth of a second, and threw her over from one lean into the other when the turn did come
    if (f.dir === this.fd) this.wait = 0; else if (!f.isBot || f.turning || f.vx * f.dir > 60 || f.stabAlt !== w.alt || f.threw !== w.threw || f.cuts !== w.cuts || f.stun > 0 || f.dashT > 0 || (this.wait += DT) > 0.1) { this.fd = f.dir; this.wait = 0; }
    this.look(f);
    if (f.cuts !== w.cuts) e.push({ k: 'teleport', dx: f.cutX, dy: f.cutY });
    if (f.stun > 0 && w.stun <= 0) e.push({ k: 'hurt', dir: -f.dir });
    else if (!f.grounded && !f.onRope && f.vy < -120) { if (w.g || w.rope) e.push({ k: 'jump', y: f.y }); else if (f.vy < w.vy - 160) e.push({ k: 'hop' }); }
    if (f.grounded && !w.g && !w.rope && f.cuts === w.cuts) e.push({ k: 'land', v: w.vy });
    if (f.threw !== w.threw) e.push({ k: 'throw' }); else if (f.stabAlt !== w.alt) e.push({ k: 'strike' });
    if (f.snareCd > w.net + 0.2) e.push({ k: 'snare' }); if (w.bur && !(f.burrowT > 0) && f.grounded) e.push({ k: 'land', v: 420 });      // out of the sand: he comes up from a crouch
    this.note(f); this.fig.weapon = f.weapon.id; for (const q of e) { this.fig.event(q, this.S); if (q.k === 'strike') { this.beat = 0; this.led = false; } } if (rush && this.beat < touch) this.led = true;
    const m = this.me, gone = DT / Math.max(0.1, f.swingDur || 0.18); let k = !rush ? 1 : this.beat < touch ? 4 : 2; do { if (this.beat < 9) { this.beat += gone; if (this.led) m.swingT = Math.max(0, f.swingDur * (1 - this.beat)); } this.fig.step(this.S); } while (--k > 0 && (this.beat < touch || this.beat > 1.2));   // led: its swing runs ahead of the rules', and what the weapon itself shows (a lash, a spark) goes with it
  }
}

// On low and mini a weapon at rest is a picture: the game's own drawing of it (some eighty strokes, the same every time but for a slow sway) painted once at twice the size it is shown at, laid along +x, and turned from there. A swing is drawn as before
function racks(env) {
  const draw = env.weapon, kept = new Map(), tool = { on: false };
  const make = (id, alt) => { const k = 2 * env.scale(), q = { x: -34, y: -34, w: 100, h: 68, k, im: null, g: env.gear() }, c = document.createElement('canvas'); c.width = Math.ceil(q.w * k); c.height = Math.ceil(q.h * k); const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, -q.x * k, -q.y * k); g.rotate(-env.weaponTilt(id, -1)); draw(g, id, -1, alt, 0); q.im = c; q.w = c.width / k; q.h = c.height / k; if (typeof createImageBitmap === 'function') createImageBitmap(c).then(b => { q.im = b; }, () => {}); return q; };
  env.weapon = (c, id, st, alt, t) => {
    if (!tool.on || st >= 0) { draw(c, id, st, alt, t); return; } const one = id !== 'daggers' ? 0 : alt === 2 ? 2 : alt ? 1 : 0, key = id + one; let q = kept.get(key); if (q && Math.abs(q.k - 2 * env.scale()) > 0.01) q = null; if (q && q.g !== env.gear()) q = null; if (!q) kept.set(key, q = make(id, one));
    c.rotate(env.weaponTilt(id, -1) + Math.sin(t * 2.6) * 0.035); c.drawImage(q.im, q.x, q.y, q.w, q.h);
  }; return tool;
}

export async function loadCast(env) {
  const tool = racks(env);
  const kits = new Map(), actors = new WeakMap(); let acc = 0;
  const once = async (seat, file) => { const m = await import(file), kit = await m.load(env); kit.brush = new Brush(kit.R); kits.set(+seat, kit); };
  const ready = Promise.all(Object.entries(WHO).map(async ([seat, file]) => { for (let n = 0; ; n++) try { await once(seat, n ? file + '?again=' + n : file); return; } catch (e) { if (n === 2) { console.warn('painted nomad ' + seat + ' did not load, the old drawing stays: ' + (e && e.message)); return; } await new Promise(r => setTimeout(r, 1500 * (n + 1))); } }));      // again: a browser hands a module that failed back as failed, unless it is asked for by another name
  const lost = (f, e, when) => { kits.delete(f.look); actors.set(f, null); console.warn('painted nomad ' + f.id + ' failed (' + when + '), the old drawing stands in: ' + (e && e.stack || e)); };
  const of = f => { let a = actors.get(f); if (a || a === null && env.live()) return a; const kit = kits.get(f.look); if (!kit) { if (a === undefined && env.live()) actors.set(f, null); return null; } a = new Actor(kit, f); actors.set(f, a); return a; };      // null: he began this stretch of the round in the old drawing and keeps it until the next count
  const ticks = f => env.slow && env.slow(f) ? 2 : 1, set = f => { const n = ticks(f); pace(n); return n; }, part = (a, n) => a.still ? 1 : n > 1 ? ((a.late ? 1 : 0) + env.alpha()) / 2 : env.alpha();      // part: how far the picture lies between the figure's own last two steps
  const seen = f => f.burrowT <= 0 && f.ghostT <= 0;
  // on low and mini that flat shape is a picture too, taken anew fifteen times a second: it is seen for a third of a second, fading. One for each of the four, in the colour asked for last
  const shapes = new Map(), BOX = { x: 96, up: 128, down: 34 };
  function ghost(ctx, a, f, x, y, col) {
    const s = Math.min(2.3, env.scale()), now = env.clock(), w = Math.ceil(BOX.x * 2 * s), h = Math.ceil((BOX.up + BOX.down) * s); let q = shapes.get(f.id); if (!q) { q = { c: document.createElement('canvas').getContext('2d'), a: null, col: '', at: -9, s: 0 }; shapes.set(f.id, q); }
    if (q.a !== a || q.col !== col || q.s !== s || now < q.at || now - q.at > 0.063) {
      if (q.s !== s) { q.c.canvas.width = w; q.c.canvas.height = h; } q.a = a; q.col = col; q.at = now; q.s = s; const c = q.c, k = part(a, set(f)); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h); c.setTransform(s, 0, 0, s, BOX.x * s, BOX.up * s);
      a.kit.brush.on(c, 0, 0, { own: true, lithe: true, alpha: 1 }, R => { a.fig.split = true; a.fig.draw(R, a.S, 0, 0, k, k); }); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-in'; c.fillStyle = col; c.fillRect(0, 0, w, h);
    }
    ctx.drawImage(q.c.canvas, x - BOX.x, y - BOX.up, w / s, h / s); return true;
  }
  // is anything in the air round this one? Most of the time there is not, and asking its painter costs more than looking
  const blows = g => !!g.trail && (g.energy || 0) > 0.05 && (g.trail[0].al > 0.05 || g.trail[1].al > 0.05), stirs = (g, over) => g.strikeK < 1.3 || blows(g) || (over ? g.fx.length > 0 || !!g.sand && g.sand.length > 0 : !!g.waves && g.waves.length > 0 || !!g.left && g.left.length > 0);
  // what flies round them, straight on the arena, on every frame: the canvas is set up once for all of them
  const view = { s: 1, x: 0, y: 0 }, air = (ctx, G, over, half) => { const bare = env.thrift(), light = env.slow(); let on = false;      // bare: on the lightest tier only the sweep of a strike is left of it
    try { for (const f of G.fighters) { const a = of(f); if (!a || !a.fig.air || a.away || !seen(f) || Math.abs(f.x - G.cam.x) > half || bare && !(a.fig.strikeK < 1.3) || light && !stirs(a.fig, over)) continue; if (!on) { on = true; const t = ctx.getTransform(); view.s = t.a; view.x = t.e; view.y = t.f; ctx.save(); } const R = a.kit.R, c = R.c, top = R.top, v = R.view, o = R.off; R.c = R.top = ctx; R.view = R.off = view; const n = set(f); R.coarse(); try { a.fig.air(R, over, part(a, n)); } finally { R.c = c; R.top = top; R.view = v; R.off = o; } } } finally { if (on) ctx.restore(); } };
  return {
    kits, of, ready,
    // at the end of every step of a round, of its count and of a demo. Whoever is well off the screen rests: nobody sees that hair move, and on a phone held upright that is about half of the time
    step(G, calm) { for (const f of G.fighters) { const a = of(f); if (!a) continue; if (!env.near(f)) { a.away = true; continue; } try { const n = set(f); if (a.away) a.wake(f, calm); const h = env.hold ? env.hold(f) : 0; a.step(f, calm, n, h, h ? env.contact(f.weapon.id) : 0); } catch (e) { lost(f, e, 'step'); } } },
    idle(G, dt, calm) { acc = Math.min(acc + dt, 0.1); while (acc >= 1 / 60) { acc -= 1 / 60; this.step(G, calm); } },                    // the title's scene has no steps of its own
    // the body, with the feet at the origin of the present transform. o: { own, wash }
    paint(ctx, f, o) { const a = of(f), k = part(a, set(f)); if ((o.lithe = env.slow()) && !o.own && !o.wash) o.own = ctx.getTransform().a < 2.4;      // low and mini: laid straight down, wherever it is. Only a tint over the whole of it needs a layer, and the shadows between the parts, which there are none of under 2.4 pixels to a unit
      o.grow = f.swingT > 0 ? Math.max(24, (f.weapon.reach || 0) - 76) : 0; if (a.away) { if (!env.near(f)) return; a.wake(f, a.S.calm); } tool.on = o.lithe; try { a.kit.brush.on(ctx, f.x, f.y, o, R => { a.fig.split = !(o && o.whole) && !(f.ghostT > 0); a.fig.draw(R, a.S, f.x, f.y, k, k); }); } catch (e) { lost(f, e, 'draw'); } finally { tool.on = false; } },
    // the same body as one flat colour, its feet at (x, y): what a gate or a fast shoe leaves behind
    shade(ctx, f, x, y, col) { const a = of(f); if (!a) return false; if (env.slow() && ghost(ctx, a, f, x, y, col)) return true; const k = part(a, set(f)); a.kit.brush.on(ctx, 0, 0, { flat: col, lithe: env.slow() }, R => { a.fig.split = true; a.fig.draw(R, a.S, x, y, k, k); }); return true; },
    under: (ctx, G, half) => air(ctx, G, 0, half), over: (ctx, G, half) => air(ctx, G, 1, half),                                   // what flies round a figure: on the arena, never in a cell
    spot(f, what) { const a = of(f); return a && a.fig.spot ? a.fig.spot(what) : null; },                                          // 'bomb', 'head': where that is, from the feet, in the picture painted last
    grips(f) { const a = of(f); return a && !a.away && a.fig.grips ? a.fig.grips() : null; },                                       // hands and feet, from the feet, in the picture painted last (the pads of the Gecko Soles). null: where the old body had them, which is where Odo has his
    face(f) { const a = of(f); return a ? a.kit.face || null : null; },                                                            // the head and shoulders of the painted portrait, for the podium
    tip(ctx, f, t) { const a = of(f); if (!a || !a.fig.tip) return false; a.kit.brush.on(ctx, 0, 0, null, R => a.fig.tip(R, t)); return true; },      // what shows of a nomad dug into the sand
  };
}
