// Lab page: the fox under the game's own rules, hunted by the painted Zahra (read from lab/zahra, never changed).
import { createSim, step as stepNomad, hurt, setView, snapCamera, VIEW, P, WW, GROUND } from '../../../zahra/js/sim.js';
import { createFigure as createZahra } from '../../../zahra/js/zahra.js';
import { createRenderer, C2Renderer } from './render.js'; import { createFigure, TOP } from './fox.js'; import { Den } from './den.js'; import { drawMarks, drawHalo } from './marks.js'; import * as Rules from './rules.js';
const Q = new URLSearchParams(location.search), CAP = Q.has('capture'), $ = id => document.getElementById(id), lerp = (a, b, k) => a + (b - a) * k; let cv = $('c'), R = createRenderer(cv, Q.has('2d')); cv = R.cv; const ov = $('o'), g = ov.getContext('2d');
const UI = { auto: true, slow: 1, box: false, end: 'captured' }, S = createSim(), HOME = P[4]; S.dummies.length = 0; S.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; let G, wait = 0, snareCd = 0, lagHp = 1, DPR = 1; const keys = {};
function restart(seed = 11) { G = Rules.world(seed); const f = S.f; f.x = S.prev.x = 800; f.y = S.prev.y = HOME.y; f.plat = HOME; f.grounded = true; f.vx = f.vy = f.kx = 0; f.stun = f.inv = 0; wait = 0.5; if (den) den.clear(); snapCamera(S); }
/* ---------- the night, painted once ---------- */
const AR = { x: -160, y: 120, w: WW + 320, h: 1160, k: 1.3 };
function night() {
  const c = document.createElement('canvas'); c.width = AR.w * AR.k; c.height = AR.h * AR.k; const q = c.getContext('2d'); q.scale(AR.k, AR.k); q.translate(-AR.x, -AR.y); let b = q.createLinearGradient(0, AR.y, 0, GROUND); b.addColorStop(0, '#100a26'); b.addColorStop(0.55, '#1f1640'); b.addColorStop(1, '#332556'); q.fillStyle = b; q.fillRect(AR.x, AR.y, AR.w, AR.h);
  b = q.createRadialGradient(1010, 420, 10, 1010, 420, 300); b.addColorStop(0, 'rgba(176,164,240,.24)'); b.addColorStop(1, 'rgba(120,96,200,0)'); q.fillStyle = b; q.fillRect(AR.x, AR.y, AR.w, AR.h); q.fillStyle = 'rgba(226,220,255,.62)'; q.beginPath(); q.arc(1010, 420, 44, 0, 7); q.fill();
  let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 90; i++) { q.fillStyle = `rgba(226,220,255,${0.15 + r() * 0.4})`; q.fillRect(AR.x + r() * AR.w, AR.y + r() * 560, 1.5, 1.5); }
  for (const [y, a, col, f] of [[760, 46, '#241a48', 0.0062], [840, 38, '#1d143a', 0.0094], [925, 26, '#170f2e', 0.014]]) { q.fillStyle = col; q.beginPath(); q.moveTo(AR.x, 1300); for (let x = AR.x; x <= AR.x + AR.w; x += 12) q.lineTo(x, y + Math.sin(x * f + y) * a + Math.sin(x * f * 2.7) * a * 0.3); q.lineTo(AR.x + AR.w, 1300); q.fill(); }
  for (const p of P) { const x = p.ground ? AR.x : p.x - 6, w = p.ground ? AR.w : p.w + 12, h = p.ground ? 280 : 26; const e = q.createLinearGradient(0, p.y, 0, p.y + h); e.addColorStop(0, '#2c2148'); e.addColorStop(1, '#120c22'); q.fillStyle = e; q.fillRect(x, p.y, w, h); q.fillStyle = '#8d7cc4'; q.fillRect(x, p.y, w, 2); q.fillStyle = 'rgba(0,0,0,.25)'; for (let i = x + 44; i < x + w; i += 44) q.fillRect(i, p.y + 3, 1.2, h - 5); }
  return c;
}
function shade() { const c = document.createElement('canvas'); c.width = 96; c.height = 32; const q = c.getContext('2d'); q.scale(1, 1 / 3); const s = q.createRadialGradient(48, 48, 2, 48, 48, 46); s.addColorStop(0, 'rgba(12,6,26,.7)'); s.addColorStop(0.55, 'rgba(12,6,26,.4)'); s.addColorStop(1, 'rgba(12,6,26,0)'); q.fillStyle = s; q.fillRect(0, 0, 96, 96); return c; }
let den = null, ZA = null; const upload = () => { R.texture('night', night()); R.texture('shade', shade()); if (den) den.upload(R); if (ZA) ZA.upload(R); };
function resize() { DPR = Q.has('dpr') ? +Q.get('dpr') : Math.min(devicePixelRatio || 1, 3); const w = innerWidth, h = innerHeight; for (const c of [cv, ov]) { c.width = Math.round(w * DPR); c.height = Math.round(h * DPR); } setView(w, h); snapCamera(S); } addEventListener('resize', resize);
cv.addEventListener('webglcontextlost', e => { e.preventDefault(); const n = cv.cloneNode(); cv.replaceWith(n); cv = n; R = new C2Renderer(cv); resize(); upload(); });
/* ---------- input: you, or a simple hunter ---------- */
let press = false, plan = 0; const down = k => { if (k === 'Space' && !keys[k]) press = true; keys[k] = 1; }, up = k => { keys[k] = 0; };
addEventListener('keydown', e => { if (e.repeat) return; if (/^(Arrow|Space|Key[ADJK])/.test(e.code)) { down(e.code); if (e.code !== 'KeyA' && e.code !== 'KeyD') e.preventDefault(); } }); addEventListener('keyup', e => up(e.code)); addEventListener('blur', () => { for (const k in keys) keys[k] = 0; });
for (const b of document.querySelectorAll('#pad button')) { b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); down(b.dataset.k); }); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(k, () => up(b.dataset.k)); }
function input() {
  if (!UI.auto) { const i = { mx: (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0), jump: press, held: !!keys.Space, strike: !!keys.KeyJ, snare: !!keys.KeyK }; press = false; return i; }
  const f = S.f, m = G.monsters[0], i = { mx: 0 }; if (!m || m.grow < 1) return i; const d = m.x - f.x, a = Math.abs(d), weak = Rules.isWeak(m), lo = HOME.x + 30, hi = HOME.x + HOME.w - 30; plan = Math.max(0, plan - 1 / 60);
  if (weak && UI.end === 'captured') { if (a > 150) i.mx = Math.sign(d); else if (a < 60) i.mx = -Math.sign(d); else if (Math.sign(d) !== f.dir) i.mx = Math.sign(d); if (a < 210 && G.clock > (m.graceT || 0) + 0.55 && Math.sign(d) === f.dir) i.snare = true; }
  else { if (a > 52) i.mx = Math.sign(d); if (a < 78 && plan <= 0) { i.strike = true; plan = 0.42; } } if ((f.x < lo && i.mx < 0) || (f.x > hi && i.mx > 0)) i.mx = 0; return i;
}
/* ---------- one step ---------- */
let visAcc = 0; const said = $('say'), SAY = { idle: 'Solta no alto da arena, no último minuto. Vale 6.', flee: 'Foge de quem chega perto', turn: 'Encurralada: vira e passa por cima, mordendo', weak: 'Fraca: a areia parou de cair. Hora da rede', captured: 'Capturada', crumbled: 'Virou areia' }; let line = '';
function say(k) { if (k !== line) { line = k; said.textContent = SAY[k]; } }
function tick() {
  const dt = 1 / 60, f = S.f, i = input(); S.prev.x = f.x; S.prev.y = f.y; stepNomad(S, i);
  if (S.ev.some(e => e.k === 'strike')) for (const m of G.monsters) if (!m.dead && Math.abs(m.x - f.x) < 68 + m.r && Math.abs(m.y - f.y) < 46) { Rules.hit(G, f, m, 10 + (G.roll() * 5 | 0), Math.sign(m.x - f.x) || 1); S.ev.push({ k: 'hit', x: m.x, y: m.y - 14 }); }
  snareCd -= dt; if (i.snare && snareCd <= 0 && f.stun <= 0) { snareCd = 1; G.snares.push({ x: f.x + f.dir * 12, px: f.x + f.dir * 12, y: f.y - 20, vx: f.dir * 500, life: 0.56, spin: 0 }); }
  Rules.step(G, [f], dt, (n, dir) => { if (n.inv > 0) return false; hurt(S, dir, 0.35); n.kx = dir * 300; n.vy = -290; n.inv = 1.5; return true; });
  den.step(G.monsters, [f], { isWeak: Rules.isWeak, calm: S.calm }); const dead = G.monsters.find(m => m.dead); if (dead) { say(dead.hp > 0 ? 'captured' : 'crumbled'); wait = 1.7; } G.monsters = G.monsters.filter(m => !m.dead);
  const m = G.monsters[0]; if (m) { const q = m.hp / m.maxHp; lagHp = Math.max(q, lagHp - 0.012); say(Rules.isWeak(m) ? 'weak' : m.breakT > 0 ? 'turn' : Math.abs(m.x - f.x) < 240 && Math.abs(m.y - f.y) < 50 ? 'flee' : 'idle'); } else if ((wait -= dt) <= 0) { lagHp = 1; Rules.spawn(G, HOME, f.x < HOME.x + HOME.w / 2 ? HOME.x + HOME.w * 0.68 : HOME.x + HOME.w * 0.3); }
  for (const e of S.ev) ZA.event(e, S); S.ev.length = 0; ZA.step(S);
}
function draw(al) {
  const c = S.cam, pc = S.prevCam, x = lerp(pc.x, c.x, al), y = lerp(pc.y, c.y, al), z = lerp(pc.zoom, c.zoom, al), s = VIEW.scale * z * DPR, view = { s, x: cv.width / 2 - x * s, y: cv.height / 2 - y * s }, f = S.f, fx = lerp(S.prev.x, f.x, al), fy = lerp(S.prev.y, f.y, al); R.begin(view, [0.1, 0.07, 0.2]); R.quad('night', AR.x, AR.y, AR.w, AR.h);
  for (const v of den.live.values()) { const q = lerp(v.px, v.x, al); R.quad('shade', q - 25, v.y - 5, 50, 11); } if (f.grounded) R.quad('shade', fx - 23, fy - 5, 46, 10);
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, ov.width, ov.height); g.setTransform(s, 0, 0, s, view.x, view.y);
  ZA.draw(R, S, fx, fy, al, al, {}); den.draw(R, al, al); R.end();
  for (const v of den.live.values()) { const m = Object.assign({}, v.S.m, { x: lerp(v.px, v.x, al), y: v.y }), weak = Rules.isWeak(m); drawMarks(g, m, { weak, safe: G.clock < (m.graceT || 0), top: TOP, lag: lagHp }); if (UI.box) boxes(m); }
  for (const q of G.snares) net(lerp(q.px, q.x, al), q.y, Math.sign(q.vx), q.spin);
}
function net(x, y, d, a) { g.save(); g.translate(x, y); g.lineWidth = 6; g.strokeStyle = '#241426'; g.beginPath(); g.arc(0, 0, 10, 0, 7); g.stroke(); g.fillStyle = 'rgba(47,208,184,.5)'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#f5b93a'; g.stroke(); g.rotate(a * 0.55); g.lineWidth = 1.2; g.strokeStyle = 'rgba(201,255,242,.9)'; g.beginPath(); for (let k = -5; k <= 5; k += 5) { const h = Math.sqrt(90 - k * k); g.moveTo(k, -h); g.lineTo(k, h); g.moveTo(-h, k); g.lineTo(h, k); } g.stroke(); g.restore(); }
function boxes(m) { g.lineWidth = 1; g.setLineDash([]); g.strokeStyle = '#ff5a8a'; g.beginPath(); g.arc(m.x, m.y - m.r, m.r, 0, 7); g.stroke(); g.strokeStyle = '#6ff0dc'; g.strokeRect(m.x - m.r - 10, m.y - m.r * 2 - 10, m.r * 2 + 20, m.r * 2 + 16); g.strokeStyle = '#ffd05a'; g.strokeRect(m.x - m.r - 11, m.y - m.r * 1.2 - 4, m.r * 2 + 22, m.r * 1.2 + 34); }
/* ---------- page ---------- */
$('mode').onclick = () => { UI.auto = !UI.auto; document.body.classList.toggle('play', !UI.auto); $('mode').textContent = UI.auto ? 'Jogar com a Zahra' : 'Voltar à demonstração'; }; $('slow').onclick = () => { UI.slow = UI.slow === 1 ? 0.5 : UI.slow === 0.5 ? 0.2 : 1; $('slow').textContent = 'Velocidade ' + { 1: '1x', 0.5: '1/2', 0.2: '1/5' }[UI.slow]; }; $('box').onclick = () => { UI.box = !UI.box; $('box').setAttribute('aria-pressed', UI.box); }; $('end').onclick = () => { UI.end = UI.end === 'captured' ? 'crumbled' : 'captured'; $('end').textContent = UI.end === 'captured' ? 'Final: rede' : 'Final: areia'; };
let last = 0, acc = 0; function frame(t) { requestAnimationFrame(frame); acc += Math.min(0.1, (t - last) / 1000 || 0) * UI.slow; last = t; let n = 0; while (acc >= 1 / 60 && n++ < 8) { tick(); acc -= 1 / 60; } if (n >= 8) acc = 0; draw(acc * 60); }
resize(); const [fox, za] = await Promise.all([createFigure(), createZahra(Q)]); den = new Den(fox); ZA = za; upload(); restart(+Q.get('seed') || 11); ZA.reset(S);
window.LAB = { S, UI, den, tick, draw, restart, get G() { return G; }, get R() { return R; }, cv: () => cv, ov, VIEW, ready: true }; if (!CAP) requestAnimationFrame(t => { last = t; frame(t); }); else draw(1);
