// The proving ground: the old rules, the new body, the approved Zahra, the owner's night backdrop.
import { createRenderer } from './render.js';
import { createFigure, loadArt, Glassback, K } from './glassback.js';
import { CtxRenderer } from './ctx.js';
import { createHerd, newMonster, hitMonster, stepHerd, isWeak, STEP } from './herd.js';
import { marks, halo } from './marks.js';
import { createSim, step as stepNomad, hurt, P } from '../test/zahra/js/sim.js';
import { createFigure as createZahra } from '../test/zahra/js/zahra.js';

const Q = new URLSearchParams(location.search), CAP = Q.has('capture'), $ = id => document.getElementById(id), lerp = (a, b, k) => a + (b - a) * k;
let cv = $('c'), R = createRenderer(cv, Q.has('2d')); cv = R.cv; const ov = $('o'), oc = ov.getContext('2d');
const UI = { box: false, slow: 1, auto: true, marks: true, calm: matchMedia('(prefers-reduced-motion: reduce)').matches }, FLOOR = P[0], MAP = { x: -36.4, y: 499.5, w: 1272.7, h: 772.7 };
let S, H, figs, ghosts, nums, bot, ART, ZF, DPR = 1, view = { x: 600, y: 905, s: 1 }, tickN = 0; const cam = { x: 600, p: 600 };
const pic = f => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = new URL(f, import.meta.url); });

function resize() { DPR = CAP ? +(Q.get('dpr') || devicePixelRatio) : Math.min(3, devicePixelRatio || 1); const w = innerWidth, h = innerHeight; for (const c of [cv, ov]) { c.width = Math.round(w * DPR); c.height = Math.round(h * DPR); } view.s = Math.max(0.55, Math.min(1.1, Math.min(w, h) / 520)) * +(Q.get('zoom') || 1.3); view.w = w; view.h = h; }
function spawn(x, o = {}) { const m = newMonster(H, 'beetle', FLOOR, x); Object.assign(m, o); const f = new Glassback(ART, { seed: H.list.length }); f.upload(R); figs.set(m, f); f.reset(seen(m)); return m; }
const seen = m => ({ m, calm: UI.calm, foes: ZF ? [{ x: S.f.x, y: S.f.y, hidden: S.f.hide }] : [] });
function start(seed = 7, xs = [470, 700, 780]) { S = createSim(); S.f.x = S.prev.x = 545; S.f.y = S.prev.y = FLOOR.y; S.f.plat = FLOOR; S.dummies = []; S.calm = UI.calm; S.f.hide = false; H = createHerd(seed); figs = new Map(); ghosts = []; nums = []; tickN = 0; bot = { t: 0, plan: 'bump', n: 0 }; for (const x of xs) spawn(x, { grow: 1 }); if (ZF) ZF.reset(S); cam.x = cam.p = 600; }
const NEXT = { bump: 'snare', snare: 'crumble', crumble: 'bump' };
/* her part in the play: walk into one and be bumped, weaken one and take it, weaken one and hit it once too often */
function act(b) {
  const f = S.f, inp = { mx: 0 }; b.t += STEP; b.wait = Math.max(0, (b.wait || 0) - STEP); if (f.stun > 0 || b.wait > 0) return inp; if (b.m && b.m.dead) { b.plan = NEXT[b.plan]; b.wait = 0.7; b.m = null; return inp; } if (!b.m || b.m.dead || !H.list.includes(b.m)) { b.m = H.list.filter(m => m.grow >= 1).sort((p, q) => Math.abs(p.x - f.x) - Math.abs(q.x - f.x))[0]; b.t = 0; b.hit = -9; b.look = 0; b.thrown = 0; if (!b.m) return inp; }
  const m = b.m, d = m.x - f.x, a = Math.abs(d), to = Math.sign(d) || 1, next = w => { b.plan = NEXT[b.plan]; b.wait = w; b.m = null; };
  if (b.plan === 'bump') { if (m.atkCd > 0.45 && f.inv > 0) { next(1.5); return inp; } inp.mx = to * (a < 120 ? 0.42 : 1); if (b.t > 6) next(0); return inp; }
  if (isWeak(m)) { b.look += STEP; if (b.plan === 'snare') { if (b.look > 1.5) { if (Math.sign(f.dir) !== to) { inp.mx = to * 0.2; return inp; } if (!H.snares.length && b.t > (b.thrown || -9) + 1) { H.snares.push({ x: f.x + f.dir * 12, y: f.y - 20, vx: f.dir * 500, owner: f, life: 0.56, spin: 0 }); b.thrown = b.t; } } if (m.dead) next(1); return inp; } if (b.look > 1.4 && f.strikeCd <= 0) { if (a > 56) inp.mx = to; else inp.strike = true; } return inp; }
  const far = 62; if (a > far) inp.mx = to; else if (a < 44) inp.mx = -to * 0.8; else if (Math.sign(f.dir) !== to) inp.mx = to * 0.1; else if (f.strikeCd <= 0 && b.t > b.hit + 0.62) { inp.strike = true; b.hit = b.t; } return inp;
}
function strike(o = {}) { const f = S.f; let any = false; for (const m of H.list) if (Math.abs(m.x - f.x) < 68 + m.r && Math.abs(m.y - f.y) < 46) { hitMonster(H, f, m, o.dmg || 12, Math.sign(m.x - f.x) || f.dir, { id: o.id || 'staff' }); any = true; } return any; }
function tick(inp) {
  tickN++; cam.p = cam.x; stepNomad(S, inp || (UI.auto ? act(bot) : { mx: 0 })); for (const e of S.ev) { if (e.k === 'strike') S.f.blow = 5; ZF.event(e, S); } S.ev.length = 0; if (S.f.blow && --S.f.blow === 0) strike(); ZF.step(S);
  const gone = stepHerd(H, S.f.hide ? [] : [S.f], (f, d) => { if (f.inv > 0) return false; hurt(S, d, 0.35); return true; }); for (const m of gone) { const g = figs.get(m); figs.delete(m); if (!g) continue; g.step(seen(m)); g.event({ k: m.hp <= 0 ? 'crumble' : 'caught', to: m.catcher ? { x: m.catcher.x, y: m.catcher.y } : null }, seen(m)); ghosts.push(g); nums.push({ x: m.x, y: m.y - 50, t: m.hp <= 0 ? 'Crumbled!' : '+1', c: m.hp <= 0 ? '#ffd9a0' : '#fff', k: 0 }); bot.back = 1.4; }
  for (const [m, f] of figs) f.step(seen(m)); for (const g of ghosts) g.step({ m: null }); ghosts = ghosts.filter(g => !g.gone); for (const e of H.ev) nums.push({ x: e.x, y: e.y, t: e.t, c: '#ffd77a', k: 0 }); H.ev.length = 0; for (const n of nums) { n.k += STEP; n.y -= 26 * STEP; } nums = nums.filter(n => n.k < 0.9);
  if (UI.auto && H.list.length < 3) { bot.back = (bot.back || 0) - STEP; if (bot.back <= 0) { const spots = [430, 520, 680, 770]; spots.sort((a, b) => Math.min(...H.list.map(m => Math.abs(m.x - b)), Math.abs(S.f.x - b)) - Math.min(...H.list.map(m => Math.abs(m.x - a)), Math.abs(S.f.x - a))); spawn(spots[0]); bot.back = 1.4; } }
  if (!UI.still) { const want = Math.max(430, Math.min(770, S.f.x + S.f.dir * 24)); cam.x += (want - cam.x) * 0.045; }
}
function draw(al) {
  const s = view.s * DPR, x = lerp(cam.p, cam.x, al), y = view.y, ox = cv.width / 2 - x * s, oy = cv.height / 2 - y * s + (view.dy || 0) * DPR; R.begin({ s, x: ox, y: oy }, [0.05, 0.03, 0.09]); R.quad('arena', MAP.x, MAP.y, MAP.w, MAP.h, 0, 0, 1, 1);
  const foot = (x, y, w) => R.quad('shadow', x - w / 2, y - w * 0.11, w, w * 0.24, 0, 0, 1, 1, { alpha: 0.8 }); oc.setTransform(1, 0, 0, 1, 0, 0); oc.clearRect(0, 0, ov.width, ov.height); oc.setTransform(s, 0, 0, s, ox, oy);
  const at = m => { const f = figs.get(m); return [lerp(f.px, f.x, al), lerp(f.py, f.y, al)]; };
  for (const m of H.list) { const [mx, my] = at(m); foot(mx, my - 1, 42 * Math.min(1, m.grow + 0.2)); if (isWeak(m) && UI.marks) R.quad('halo', mx - 45, my - 14 - 45, 90, 90, 0, 0, 1, 1, {}); } if (!S.f.hide) foot(lerp(S.prev.x, S.f.x, al), FLOOR.y + 1, 44);
  for (const m of H.list) { const [mx, my] = at(m); figs.get(m).draw(R, seen(m), mx, my, al, al); } if (!S.f.hide) ZF.draw(R, S, lerp(S.prev.x, S.f.x, al), lerp(S.prev.y, S.f.y, al), al, al, UI); for (const g of ghosts) g.draw(R, null, g.x, g.y, al, al);
  R.end();
  if (UI.marks) for (const m of H.list) { const [mx, my] = at(m); marks(oc, Object.assign(Object.create(m), { x: mx, y: my }), H.clock, isWeak(m)); }
  for (const q of H.snares) { const k = q.x + q.vx * STEP * (al - 1); oc.save(); oc.translate(k, q.y); oc.rotate(q.spin); oc.scale(1, 0.7); for (const [w, c] of [[6, '#241426'], [3.4, '#2fd0b8'], [1.2, '#c9fff2']]) { oc.beginPath(); oc.arc(0, 0, 9, 0, 7); oc.lineWidth = w; oc.strokeStyle = c; oc.stroke(); } oc.restore(); }
  oc.textAlign = 'center'; for (const n of nums) { oc.globalAlpha = Math.min(1, (0.9 - n.k) * 4); oc.font = `800 ${n.t.length > 3 ? 11 : 13}px "Avenir Next",system-ui,sans-serif`; oc.lineWidth = 3.4; oc.strokeStyle = '#241426'; oc.lineJoin = 'round'; oc.strokeText(n.t, n.x, n.y); oc.fillStyle = n.c; oc.fillText(n.t, n.x, n.y); } oc.globalAlpha = 1;
  if (UI.box) for (const m of H.list) { const [mx, my] = at(m); oc.lineWidth = 1; oc.strokeStyle = '#ff6d5a'; oc.beginPath(); oc.arc(mx, my - m.r, m.r, 0, 7); oc.stroke(); oc.strokeStyle = '#9ad8ff'; oc.strokeRect(mx - m.r - 10, my - m.r * 2 - 10, m.r * 2 + 20, m.r * 2 + 16); oc.strokeStyle = '#ffd24a'; oc.beginPath(); oc.moveTo(mx - m.r - 11, my - m.r * 1.2 - 4); oc.lineTo(mx - m.r - 11, my + 4); oc.moveTo(mx + m.r + 11, my - m.r * 1.2 - 4); oc.lineTo(mx + m.r + 11, my + 4); oc.stroke(); }
}
function upload(bg) { R.texture('arena', bg); const c = document.createElement('canvas'); c.width = 128; c.height = 32; let g = c.getContext('2d'); g.scale(1, 0.25); let q = g.createRadialGradient(64, 64, 4, 64, 64, 62); q.addColorStop(0, 'rgba(14,6,28,.85)'); q.addColorStop(0.6, 'rgba(14,6,28,.42)'); q.addColorStop(1, 'rgba(14,6,28,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); R.texture('shadow', c); const h = document.createElement('canvas'); h.width = h.height = 360; g = h.getContext('2d'); g.scale(4, 4); g.translate(45, 45 + 14 - 14); halo(g, { x: 0, y: 14, r: 14, anim: 0 }); R.texture('halo', h); }

/* ---------- page ---------- */
const bar = $('bar'), top = $('top'), near = () => H.list.slice().sort((a, b) => Math.abs(a.x - cam.x) - Math.abs(b.x - cam.x))[0];
function buttons() { bar.replaceChildren(); const add = (t, f, on) => { const b = document.createElement('button'); b.textContent = t; if (on !== undefined) b.setAttribute('aria-pressed', !!on); b.onclick = () => { f(); buttons(); }; bar.append(b); };
  add('Briga sozinha', () => { UI.auto = !UI.auto; }, UI.auto); add('Bater', () => { const m = near(); if (m) hitMonster(H, S.f, m, 12, m.x < cam.x ? -1 : 1); }); add('Atordoar', () => { const m = near(); if (m) hitMonster(H, S.f, m, 1, 1, { id: 'hammer' }); }); add('Gelo', () => { const m = near(); if (m) hitMonster(H, S.f, m, 1, 1, { id: 'fan' }); }); add('Laçar', () => { const m = near(); if (m) { m.hp = Math.min(m.hp, 12); m.dead = true; m.catcher = S.f; } }); add('Nascer', () => { if (H.list.length < 12) spawn(cam.x + (H.roll() - 0.5) * 240); }); add('Caixa de colisão', () => { UI.box = !UI.box; }, UI.box); add('Câmera lenta', () => { UI.slow = UI.slow === 1 ? 0.25 : 1; }, UI.slow !== 1); }
let last = 0, acc = 0, rt = 0, cpu = 0, fr = 0;
function frame(now) { requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now; const t0 = performance.now(); acc += dt * UI.slow; let n = 0; while (acc >= STEP && n++ < 8) { tick(); acc -= STEP; } if (n >= 8) acc = 0; draw(acc / STEP); cpu += performance.now() - t0; fr++; if ((rt += dt) > 0.5) { top.innerHTML = `<b>Glassback Armadillo</b> <span>(Tatu de Vidro, no lugar do beetle)</span><br><span>${R.kind}, ${(fr / rt).toFixed(0)} quadros por segundo, ${(cpu / fr).toFixed(2)} ms de CPU por quadro, ${H.list.length} na tela</span>`; rt = cpu = fr = 0; } }
addEventListener('resize', resize); document.addEventListener('visibilitychange', () => { last = performance.now(); acc = 0; });
const [bg] = await Promise.all([pic('../test/arena.webp'), loadArt().then(a => ART = a), createZahra(Q).then(z => ZF = z)]); resize(); upload(bg); ZF.upload(R); start(); buttons();
window.LAB = { get S() { return S; }, get H() { return H; }, get figs() { return figs; }, get ghosts() { return ghosts; }, UI, view, cam, R, ART, start, spawn, tick, draw, strike, hitMonster, isWeak, Glassback, CtxRenderer, marks, halo, seen, K, resize, cv, ov, ready: true };
if (CAP) { top.style.display = bar.style.display = 'none'; draw(1); } else requestAnimationFrame(t => { last = t; frame(t); });
