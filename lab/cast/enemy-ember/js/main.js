// The test arena: the game's own monster rules, the painted Zahra to give it a size and somebody to bite, and the Forgetail. ?2d draws with Canvas 2D, ?capture waits for the tools.
import { createSim, step, hurt, setView, snapCamera, VIEW, P, WW, GROUND } from '../../../zahra/js/sim.js';
import { createFigure } from '../../../zahra/js/zahra.js';
import { createRenderer } from './render.js';
import { loadEmber, Forgetails, TOP } from './ember.js';
import { newMonster, hitMonster, stepMonsters, isWeak, reseed, sign } from './monsters.js';
const Q = new URLSearchParams(location.search), CAP = Q.has('capture'), $ = id => document.getElementById(id), lerp = (a, b, k) => a + (b - a) * k;
let cv = $('c'); const R = createRenderer(cv, Q.has('2d')); cv = R.cv; let DPR = 1;
const S = createSim(), G = { monsters: [], fighters: [S.f], clock: 0, snares: [], player: S.f }, UI = { auto: !CAP, box: false, slow: 1, low: false, plain: false }; S.dummies.length = 0; S.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pic = u => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = new URL(u, import.meta.url); });
const COL = []; const swatch = c => { const k = c.map(v => Math.round(v * 255)).join(); let i = COL.indexOf(k); return i < 0 ? COL.push(k) - 1 : i; };
function propsTexture() { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); COL.forEach((k, i) => { g.fillStyle = `rgb(${k})`; g.fillRect(i * 6, 54, 6, 10); }); g.translate(44, 32); g.scale(1, 0.5); const s = g.createRadialGradient(0, 0, 2, 0, 0, 20); s.addColorStop(0, 'rgba(18,8,34,.75)'); s.addColorStop(0.6, 'rgba(18,8,34,.35)'); s.addColorStop(1, 'rgba(18,8,34,0)'); g.fillStyle = s; g.fillRect(-20, -20, 40, 40); return c; }
for (const c of [[0.14, 0.08, 0.15], [0.79, 0.51, 0.16], [0.17, 0.1, 0.2], [0.18, 0.82, 0.72], [1, 0.35, 0.24], [1, 0.91, 0.66], [1, 1, 1], [0.35, 0.95, 0.85], [1, 0.8, 0.25], [0.6, 0.94, 0.88]]) swatch(c);       // flat colours as a strip of swatches: Canvas 2D cannot tint
const box = (x, y, w, h, c, a = 1) => { const i = swatch(c); R.quad('props', x, y, w, h, (i * 6 + 2) / 64, 58 / 64, (i * 6 + 4) / 64, 60 / 64, { alpha: a }); };
function resize() { DPR = Q.has('dpr') ? +Q.get('dpr') : Math.min(devicePixelRatio || 1, 2.5); cv.width = Math.round(innerWidth * DPR); cv.height = Math.round(innerHeight * DPR); setView(innerWidth, innerHeight); snapCamera(S); } addEventListener('resize', resize);
resize(); const [art, FIG, arena] = await Promise.all([loadEmber(), createFigure(Q), pic('../art/test-arena.webp')]); art.upload(R); FIG.upload(R); R.texture('props', propsTexture()); R.texture('arena', arena);
const pack = new Forgetails(art); const at = (x, p) => { const f = S.f; f.x = S.prev.x = x; f.y = S.prev.y = p.y; f.plat = p; f.vx = f.vy = f.kx = 0; f.stun = f.inv = 0; f.grounded = true; FIG.reset(S); snapCamera(S); };
const spawn = (x, p = P[0], dir = 0, grown = 0) => { const m = newMonster(p, x, dir); m.grow = grown; G.monsters.push(m); return m; };
at(430, P[0]);
/* what the nomad does to it */
let caught = 0, dust = 0, snareCd = 0;
function snare() { if (snareCd > 0 || S.f.stun > 0) return; snareCd = 0.9; let best = null; for (const m of G.monsters) { const d = Math.abs(m.x - S.f.x); if (d < 290 && Math.abs(m.y - S.f.y) < 46 && (!best || d + (isWeak(m) ? 0 : 1000) < best.s)) best = { m, s: d + (isWeak(m) ? 0 : 1000) }; } if (best) S.f.dir = sign(best.m.x - S.f.x); G.snares.push({ x: S.f.x + S.f.dir * 12, y: S.f.y - 20, vx: S.f.dir * 500, life: 0.56 }); }
function world(dt) {
  snareCd = Math.max(0, snareCd - dt); stepMonsters(G, dt, (f, d, stun) => { if (f.inv > 0) return false; hurt(S, d, stun); return true; });
  for (const s of G.snares) { s.x += s.vx * dt; s.life -= dt; for (const m of G.monsters) if (s.life > 0 && Math.abs(s.x - m.x) < m.r + 10 && s.y > m.y - m.r * 2 - 10 && s.y < m.y + 6) { s.life = 0; if (isWeak(m)) { m.dead = true; caught++; } } } G.snares = G.snares.filter(s => s.life > 0);
  if (G.monsters.some(m => m.dead)) G.monsters = G.monsters.filter(m => !m.dead);
}
/* one tick of everything, always 1/60 s */
let vis = 0; const prev = new Map();
function tick(inp) {
  for (const m of G.monsters) prev.set(m, [m.x, m.y]); S.T.speed = 220; step(S, inp); for (const e of S.ev) { FIG.event(e, S); if (e.k === 'strike') pending = 3; } S.ev.length = 0;
  if (pending && !--pending) for (const m of G.monsters) if (Math.abs(m.x - S.f.x) < 68 + m.r && Math.abs(m.y - S.f.y) < 46) { hitMonster(G, S.f, m, 14, sign(m.x - S.f.x)); if (m.dead) dust++; }
  world(1 / 60); FIG.step(S); pack.step(G, { calm: S.calm, soft: isWeak }); if (!CAP && !G.monsters.some(m => m.plat === P[0]) && Math.random() < 0.02) spawn(S.f.x > 600 ? 330 : 870);
}
let pending = 0;
/* it plays by itself until a key is pressed */
const keys = {}; let press = {};
addEventListener('keydown', e => { if (e.repeat) return; keys[e.code] = 1; press[e.code] = 1; if (/Arrow|Space|Key[ADJK]/.test(e.code)) { UI.auto = false; buttons(); e.preventDefault(); } }); addEventListener('keyup', e => { keys[e.code] = 0; });
for (const [id, code] of [['bL', 'KeyA'], ['bR', 'KeyD'], ['bJump', 'Space'], ['bStrike', 'KeyJ'], ['bSnare', 'KeyK']]) { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); keys[code] = press[code] = 1; UI.auto = false; b.classList.add('on'); buttons(); }); for (const k of ['pointerup', 'pointercancel']) b.addEventListener(k, () => { keys[code] = 0; b.classList.remove('on'); }); }
let brain = 0; function auto() {
  const f = S.f, m = G.monsters.filter(m => Math.abs(m.y - f.y) < 40).sort((a, b) => Math.abs(a.x - f.x) - Math.abs(b.x - f.x))[0]; brain += 1 / 60; if (!m || m.grow < 1) return { mx: 0 }; const d = m.x - f.x, a = Math.abs(d);
  if (isWeak(m)) { if (brain % 9 < 6.2) { if (a > 150) return { mx: sign(d) }; if (a < 70) return { mx: -sign(d) }; if (f.dir !== sign(d)) return { mx: sign(d) }; if (brain % 1.6 < 0.03) snare(); return { mx: 0 }; } return a > 60 ? { mx: sign(d) } : { mx: 0, strike: brain % 0.5 < 0.1 }; }
  if (a > 190) return { mx: sign(d) * 0.9 }; return a < 66 ? { mx: 0, strike: brain % 1.5 < 0.08 } : { mx: 0 };
}
function input() { if (UI.auto) return auto(); if (press.KeyK) snare(); const i = { mx: (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), jump: !!(press.Space || press.ArrowUp), held: !!(keys.Space || keys.ArrowUp), strike: !!keys.KeyJ, down: !!keys.ArrowDown }; press = {}; return i; }
/* ---------- picture ---------- */
const AK = 2036 / 2800 * 2.2, AX = -80 / 2.2, AY = 1000 - 1860 / 2.2;            // the arena picture's scale and corner in world units
function ring(c, r, col) { for (let i = 0; i < 40; i++) { const a = i / 40 * 6.2832, x = c[0] + Math.cos(a) * r, y = c[1] + Math.sin(a) * r; box(x - 0.5, y - 0.5, 1, 1, col, 0.95); } }
export function hitBoxes(m, x, y) { const f = (x0, y0, x1, y1, c) => { const t = 0.7; box(x0, y0, x1 - x0, t, c); box(x0, y1 - t, x1 - x0, t, c); box(x0, y0, t, y1 - y0, c); box(x1 - t, y0, t, y1 - y0, c); }; ring([x, y - m.r], m.r, [1, 1, 1]); f(x - m.r - 10, y - m.r * 2 - 10, x + m.r + 10, y + 6, [0.35, 0.95, 0.85]); f(x - m.r - 11, y - m.r * 1.2 - 4, x + m.r + 11, y + 0.7, [1, 0.8, 0.25]); }
const T = {}; let lowT = 0;
function draw(al = 1, view) {
  const c = S.cam, pc = S.prevCam, z = lerp(pc.zoom, c.zoom, al), s = view ? view.s : VIEW.scale * z * DPR, x = view ? view.x : lerp(pc.x, c.x, al), y = view ? view.y : lerp(pc.y, c.y, al);
  R.begin({ s, x: cv.width / 2 - x * s, y: cv.height / 2 - y * s }, view && view.flat || [0.1, 0.06, 0.18]); if (!view || !view.flat) R.quad('arena', AX, AY, 2036 / AK, 1890 / AK);
  const f = S.f, px = lerp(S.prev.x, f.x, al), py = lerp(S.prev.y, f.y, al), sh = (x, y, w) => R.quad('props', x - w / 2, y - 5, w, 10, 24 / 64, 22 / 64, 1, 42 / 64);
  for (const m of G.monsters) { const p = prev.get(m) || [m.x, m.y]; T.x = lerp(p[0], m.x, al); T.y = lerp(p[1], m.y, al); if (!UI.plain) sh(T.x, T.y, 52); pack.draw(R, m, { ring: isWeak(m) && !UI.noRing, safe: G.clock < (m.graceT || 0) }, T.x, T.y, al); if (UI.box) hitBoxes(m, T.x, T.y); if (m.hp < m.maxHp && !UI.plain) bar(m, T.x, T.y); }
  pack.drawGhosts(R, al); for (const q of G.snares) { box(q.x - 7, q.y - 7, 14, 14, [0.6, 0.94, 0.88], 0.9); }
  if (!UI.noNomad) { sh(px, f.plat.y, 40); FIG.draw(R, S, px, py, al, al, {}); } R.end();
}
function bar(m, x, y) { const w = 36, h = 5, X = x - w / 2, Y = isWeak(m) ? y - 17 - 27.5 : y - TOP - 9, q = Math.max(0, m.hp / m.maxHp), weak = isWeak(m); box(X - 2.5, Y - 2.5, w + 5, h + 5, [0.14, 0.08, 0.15]); box(X - 1.2, Y - 1.2, w + 2.4, h + 2.4, [0.79, 0.51, 0.16]); box(X, Y, w, h, [0.17, 0.1, 0.2]); box(X, Y, w * q, h, weak ? [0.18, 0.82, 0.72] : [1, 0.35, 0.24]); box(X + w * 0.4 - 0.7, Y - 2, 1.4, h + 4, [1, 0.91, 0.66]); }
/* ---------- controls ---------- */
const BT = [['Joga sozinho', () => UI.auto, () => { UI.auto = !UI.auto; }], ['Mais um', null, () => spawn(S.f.x > 600 ? S.f.x - 200 : S.f.x + 200)], ['Bater', null, () => { const m = G.monsters[0]; if (m) hitMonster(G, S.f, m, 14, sign(m.x - S.f.x)); }], ['Área de acerto', () => UI.box, () => { UI.box = !UI.box; }], ['Câmera lenta', () => UI.slow < 1, () => { UI.slow = UI.slow < 1 ? 1 : 0.2; }], ['15 quadros', () => UI.low, () => { UI.low = !UI.low; }]];
function buttons() { const t = $('top'); while (t.children.length > 1) t.lastChild.remove(); for (const [n, on, fn] of BT) { const b = document.createElement('button'); b.type = 'button'; b.textContent = n; if (on) b.setAttribute('aria-pressed', !!on()); b.onclick = () => { fn(); buttons(); }; t.append(b); } }
let last = 0, acc = 0, rt = 0; const cost = [];
function frame(now) { requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now; acc += dt * UI.slow; let n = 0; const t0 = performance.now(); while (acc >= 1 / 60 && n++ < 8) { tick(input()); acc -= 1 / 60; } if (n >= 8) acc = 0; if (UI.low && (lowT += dt) < 1 / 15 - 0.004) return; lowT = 0; draw(UI.low ? 1 : acc * 60); cost.push(performance.now() - t0); if (cost.length > 120) cost.shift(); if ((rt += dt) > 0.3) { rt = 0; const m = G.monsters.find(m => m.plat === P[0]) || G.monsters[0]; $('read').textContent = `Forge Scorpion · vida ${m ? Math.max(0, m.hp) + ' de 60' : '–'} · laçados ${caught} · virou pó ${dust} · ${(cost.reduce((a, b) => a + b, 0) / cost.length).toFixed(1)} ms por quadro neste aparelho · ${R.kind}`; } }
buttons(); if (!CAP) { spawn(700, P[0], -1); spawn(250, P[1]); spawn(980, P[2]); requestAnimationFrame(t => { last = t; frame(t); }); }
window.LAB = { S, G, R, UI, P, VIEW, art, pack, FIG, tick, draw, spawn, at, snare, hitMonster, isWeak, prev, resize, reseed, cost, get cv() { return cv; }, auto, ready: true };
