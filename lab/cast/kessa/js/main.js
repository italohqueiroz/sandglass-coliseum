import { createSim, step, teleport, hurt, measure, setView, snapCamera, VIEW, P, WW, GROUND, HIT, DEFAULTS, PRESETS } from './sim.js';
import { createRenderer, C2Renderer } from './render.js';
import { createFigure, HOLD } from './kessa.js';

const Q = new URLSearchParams(location.search), CAP = Q.has('capture'), $ = id => document.getElementById(id);
const KEY = 'kessa.lab.v1';
let cv = $('c'), R = createRenderer(cv, Q.has('2d')); cv = R.cv;
const FEEL = {
  briefing: { label: 'Briefing', tAccel: .07, tStop: .06, tTurn: .05, air: .65, apexG: .62, fallG: 1.35, cut: .45 },
  solto: { label: 'Mais solto', tAccel: .11, tStop: .12, tTurn: .09, air: .55, apexG: .5, fallG: 1.2, cut: .5 },
  seco: { label: 'Mais seco', tAccel: .04, tStop: .034, tTurn: .034, air: .85, apexG: .8, fallG: 1.55, cut: .38 },
};
const saved = CAP ? {} : (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const S = createSim(saved.T), UI = { jump: 'normal', feel: 'briefing', slow: 1, box: false, mesh: false, night: false, wind: true, ...saved.UI };
S.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const save = () => { if (!CAP) try { localStorage.setItem(KEY, JSON.stringify({ T: S.T, UI })); } catch {} };

/* ---------- ropes and a bomb ----------
   The approved movement (sim.js) is left exactly as it is. This small layer only borrows the body while it hangs on a rope, and carries the game's own field names (onRope, bomb, aimT, aimLen) so the figure is driven here as it will be there */
const ROPES = [{ x: 420, y1: 820, y2: 986, top: P[1] }, { x: 780, y1: 640, y2: 806, top: P[4] }], CLIMB = 150, BOMB = { r: 11, wind: 0.42 }, BM = { on: null, x: 0, y: 0, vx: 0, vy: 0, a: 0 };
function gear(inp) {
  const f = S.f, dt = 1 / S.T.hz; f.ropeLock = Math.max(0, (f.ropeLock || 0) - dt); if (f.stun > 0) { if (f.bomb) f.bomb = false; f.onRope = null; }
  if (!f.onRope && f.ropeLock <= 0 && f.stun <= 0 && !f.bomb) for (const r of ROPES) if (Math.abs(f.x - r.x) < 13) { if (inp.up && f.y > r.y1 + 4 && f.y <= r.y2 + 30) { f.onRope = r; f.y = Math.min(f.y, r.y2 - 1); } else if (inp.down && !inp.jump && f.grounded && f.plat === r.top) { f.onRope = r; f.y = r.y1 + 3; } }
  if (inp.bomb) { if (f.bomb) { if (!(f.aimT > 0)) { f.aimLen = BOMB.wind; f.aimT = BOMB.wind; } } else if (f.stun <= 0 && !f.onRope) { f.bomb = true; BM.on = null; } }
  if (f.aimT > 0 && (f.aimT -= dt) <= 0) { f.aimT = 0; if (f.bomb) { f.bomb = false; const b = FIG.bombAt || [f.x, f.y - 77]; Object.assign(BM, { on: 1, x: b[0], y: b[1], vx: f.dir * 330 + f.vx * 0.4, vy: -190, a: 0 }); S.ev.push({ k: 'throw' }); } }
  if (BM.on) { BM.vy += 900 * dt; BM.x += BM.vx * dt; BM.y += BM.vy * dt; BM.a += BM.vx * dt * 0.05; const top = P.find(p => BM.x > p.x && BM.x < p.x + p.w && BM.y + BOMB.r > p.y && BM.y + BOMB.r < p.y + 26 && BM.vy > 0); if (top || BM.x < 10 || BM.x > WW - 10) { BM.on = null; FIG.fx.push({ k: 'glint', x: BM.x, y: BM.y, t: 0, d: 0.25 }); } }
}
function climb(inp) {                                  // instead of step(): the body follows the rope
  const f = S.f, r = f.onRope, dt = 1 / S.T.hz, jump = inp.jump; step(S, { mx: 0 }); f.x = r.x; f.vx = 0; f.vy = 0; f.grounded = false; f.jumped = false; f.y = S.prev.y + ((inp.down ? 1 : 0) - (inp.up ? 1 : 0)) * CLIMB * dt; S.prev.x = f.x; for (let i = S.ev.length - 1; i >= 0; i--) if (S.ev[i].k === 'land') S.ev.splice(i, 1);
  if (inp.mx) f.dir = Math.sign(inp.mx); if (f.y <= r.y1) { f.y = r.y1; f.onRope = null; f.grounded = true; f.plat = r.top; } else if (f.y >= r.y2 + 12) { f.onRope = null; f.ropeLock = 0.25; } else if (jump) { f.onRope = null; f.vy = -380; f.cut = true; f.ropeLock = 0.3; f.vx = (inp.mx || 0) * 150; S.ev.push({ k: 'jump', y: f.y }); }
}

/* ---------- the grey arena, painted once ---------- */
const AR = { x: -120, y: 150, w: WW + 240, h: 1110, k: 1.6 };
function arenaTexture() {
  const c = document.createElement('canvas'); c.width = AR.w * AR.k; c.height = AR.h * AR.k; const g = c.getContext('2d'); g.scale(AR.k, AR.k); g.translate(-AR.x, -AR.y);
  const bg = g.createLinearGradient(0, AR.y, 0, AR.y + AR.h); if (UI.night) { bg.addColorStop(0, '#1d1236'); bg.addColorStop(0.45, '#43246c'); bg.addColorStop(0.75, '#6d3a86'); bg.addColorStop(1, '#4a2560'); } else { bg.addColorStop(0, '#a9a9ae'); bg.addColorStop(1, '#96969b'); } g.fillStyle = bg; g.fillRect(AR.x, AR.y, AR.w, AR.h);
  g.fillStyle = 'rgba(255,255,255,.07)'; for (let x = 0; x < WW; x += 120) g.fillRect(x, AR.y, 60, GROUND - AR.y);
  g.font = '600 9px "Avenir Next",system-ui,sans-serif';
  for (const p of P) for (const [h, t] of [[105, '105'], [180, '180'], [228, '228']]) {               // how high each jump gets from this deck
    if (p.y - h < AR.y) continue; const x0 = Math.max(0, p.x) + 8, x1 = p.ground ? WW - 8 : p.x + p.w - 8;
    g.strokeStyle = h === 180 ? 'rgba(30,31,38,.0)' : 'rgba(30,31,38,.16)'; g.setLineDash([2, 6]); g.lineWidth = 1; g.beginPath(); g.moveTo(x0, p.y - h); g.lineTo(x1, p.y - h); g.stroke(); g.setLineDash([]);
    if (h !== 180) { g.fillStyle = 'rgba(30,31,38,.42)'; for (let x = x0 + 60; x < x1 - 40; x += 230) g.fillText(h === 105 ? 'pulo 105' : 'Spring 228', x, p.y - h - 3); }
  }
  for (const p of P) {
    const x = p.ground ? AR.x : p.x - 6, w = p.ground ? AR.w : p.w + 12, h = p.ground ? 260 : 24;
    if (!p.ground) { g.fillStyle = 'rgba(30,31,38,.12)'; g.fillRect(x + 8, p.y + h, w - 16, 9); }
    g.fillStyle = UI.night ? '#241530' : p.ground ? '#77777d' : '#7f7f86'; g.fillRect(x, p.y, w, h); g.fillStyle = UI.night ? '#c9a6c8' : '#c9c9cd'; g.fillRect(x, p.y, w, 3); g.fillStyle = UI.night ? '#120a1c' : '#5e5e65'; g.fillRect(x, p.y + h - 3, w, 3);
    g.fillStyle = 'rgba(30,31,38,.13)'; for (let i = x + 40; i < x + w; i += 40) g.fillRect(i, p.y + 3, 1, h - 6);
  }
  for (const r of ROPES) { g.fillStyle = 'rgba(30,22,40,.35)'; g.fillRect(r.x - 1, r.y1, 5, r.y2 - r.y1); for (let y = r.y1; y < r.y2; y += 5) { g.fillStyle = (y / 5 | 0) % 2 ? '#8a6a48' : '#b08c60'; g.beginPath(); g.ellipse(r.x, y + 2.5, 2.6, 3.4, 0.5, 0, 7); g.fill(); } }
  g.fillStyle = UI.night ? '#160c22' : '#6a6a71'; g.fillRect(AR.x, AR.y, -AR.x - HIT.wall + 6, AR.h); g.fillRect(WW + HIT.wall - 6, AR.y, 200, AR.h);
  return c;
}
function propsTexture() {                              // 256 square: dummy, soft shadow, white texel, box line
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#6d6d74'; g.beginPath(); g.roundRect(24, 6, 44, 78, 20); g.fill(); g.fillRect(40, 80, 12, 44); g.fillStyle = '#8c8c93'; g.beginPath(); g.roundRect(30, 10, 14, 66, 8); g.fill(); g.strokeStyle = '#d9d9dc'; g.lineWidth = 4; g.beginPath(); g.arc(48, 44, 12, 0, 7); g.stroke();
  g.save(); g.translate(176, 32); g.scale(1, 30 / 46); g.translate(-176, -32); const s = g.createRadialGradient(176, 32, 2, 176, 32, 46); s.addColorStop(0, 'rgba(26,20,40,.62)'); s.addColorStop(0.55, 'rgba(26,20,40,.36)'); s.addColorStop(1, 'rgba(26,20,40,0)'); g.fillStyle = s; g.fillRect(128, -16, 96, 96); g.restore();
  g.fillStyle = '#fff'; g.fillRect(8, 200, 24, 24);
  { const x = 200, y = 200, b = g.createRadialGradient(x - 10, y - 12, 2, x, y, 34); b.addColorStop(0, '#8b6a86'); b.addColorStop(0.4, '#4a3148'); b.addColorStop(1, '#1d1122'); g.fillStyle = b; g.beginPath(); g.arc(x, y, 32, 0, 7); g.fill(); g.strokeStyle = '#120a18'; g.lineWidth = 4; g.stroke(); g.strokeStyle = '#d99a2c'; g.lineWidth = 7; g.beginPath(); g.ellipse(x, y, 31, 8, 0, 0, 3.14); g.stroke(); g.fillStyle = '#d99a2c'; g.fillRect(x - 9, y - 41, 18, 11); g.strokeStyle = '#e8cf9a'; g.lineWidth = 4; g.beginPath(); g.moveTo(x, y - 40); g.quadraticCurveTo(x + 6, y - 50, x + 16, y - 48); g.stroke(); g.fillStyle = '#ffdf7a'; g.beginPath(); g.arc(x + 17, y - 48, 6, 0, 7); g.fill(); }
  const d = g.createRadialGradient(96, 208, 0, 96, 208, 30); d.addColorStop(0, 'rgba(255,255,255,.9)'); d.addColorStop(0.4, 'rgba(255,255,255,.35)'); d.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = d; g.fillRect(64, 176, 64, 64);
  return c;
}
let FIG = null;
async function setWeapon(k) { if (!HOLD[k]) return; if (k !== 'daggers') await FIG.loadWeapons(R); FIG.weapon = k; if (openB.getAttribute('aria-expanded') === 'true') buildPanel(); }
function upload() { R.texture('arena', arenaTexture()); R.texture('props', propsTexture()); if (FIG) FIG.upload(R); }

/* ---------- size, lost context ---------- */
let DPR = 1;
function resize() {
  DPR = Q.has('dpr') ? +Q.get('dpr') : Math.min(devicePixelRatio || 1, R.kind === 'Canvas 2D' ? 2 : 3); const w = innerWidth, h = innerHeight; cv.width = Math.round(w * DPR); cv.height = Math.round(h * DPR); setView(w, h); snapCamera(S);
}
addEventListener('resize', resize);
function watch() {
  cv.addEventListener('webglcontextlost', e => {        // do not wait for the driver: carry on in Canvas 2D
    e.preventDefault(); const n = cv.cloneNode(); cv.replaceWith(n); cv = n; R = new C2Renderer(cv); resize(); upload(); buildPanel();
  });
}
watch();

/* ---------- input ---------- */
const keys = {}, joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 }, hold = { jump: 0, strike: 0 }; let press = false, bombPress = false;
const jumpDown = () => { hold.jump++; press = true; live.press = performance.now(); }, jumpUp = () => { hold.jump = Math.max(0, hold.jump - 1); };
addEventListener('keydown', e => {
  if (e.repeat || e.target.tagName === 'INPUT') { if (e.code === 'Space') e.preventDefault(); return; } keys[e.code] = 1;
  if (e.code === 'Space') { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); jumpDown(); e.preventDefault(); } if (e.code === 'KeyJ') hold.strike++; if (e.code === 'KeyK') bombPress = true; if (e.code === 'KeyH') hurt(S, -S.f.dir); if (e.code === 'KeyB') blink();
  if (e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', e => { if (!keys[e.code]) return; keys[e.code] = 0; if (e.code === 'Space') jumpUp(); if (e.code === 'KeyJ') hold.strike = Math.max(0, hold.strike - 1); });
addEventListener('blur', () => { for (const k in keys) keys[k] = 0; hold.jump = hold.strike = 0; joyEnd(); });
const zone = $('zone'), stick = $('stick'), nub = stick.firstChild, REACH = 44;
zone.addEventListener('pointerdown', e => { if (joy.id !== null) return; joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; joy.x = joy.y = 0; zone.setPointerCapture(e.pointerId); stick.style.display = 'block'; stick.style.left = joy.ox + 'px'; stick.style.top = joy.oy + 'px'; nub.style.transform = ''; closePanel(); });
zone.addEventListener('pointermove', e => {
  if (e.pointerId !== joy.id) return; let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy; const d = Math.hypot(dx, dy);
  if (d > REACH) { joy.ox += dx * (1 - REACH / d); joy.oy += dy * (1 - REACH / d); dx *= REACH / d; dy *= REACH / d; stick.style.left = joy.ox + 'px'; stick.style.top = joy.oy + 'px'; }     // the base follows the thumb, so turning back answers at once
  joy.x = dx / REACH; joy.y = dy / REACH; nub.style.transform = `translate(${dx}px,${dy}px)`;
});
function joyEnd(e) { if (e && e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; stick.style.display = 'none'; }
for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(k, joyEnd);
function bind(id, on, off) {
  const el = $(id), ids = new Set();
  el.addEventListener('pointerdown', e => { e.preventDefault(); ids.add(e.pointerId); el.setPointerCapture(e.pointerId); el.classList.add('down'); on(); });
  const up = e => { if (!ids.delete(e.pointerId)) return; if (!ids.size) el.classList.remove('down'); off(); };
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(k, up);
}
bind('bBomb', () => { bombPress = true; }, () => {}); bind('bJump', jumpDown, jumpUp); bind('bStrike', () => hold.strike++, () => { hold.strike = Math.max(0, hold.strike - 1); });
document.addEventListener('contextmenu', e => e.preventDefault()); document.addEventListener('gesturestart', e => e.preventDefault());

function readInput() {
  let mx = Math.abs(joy.x) > 0.28 ? Math.max(-1, Math.min(1, joy.x * 1.5)) : 0;                                       // same dead zone and gain as the game
  if (keys.KeyA || keys.ArrowLeft) mx = -1; if (keys.KeyD || keys.ArrowRight) mx = 1;
  const v = Math.abs(joy.y) > 0.55 && Math.abs(joy.y) > Math.abs(joy.x), i = { mx, up: (v && joy.y < 0) || !!(keys.KeyW || keys.ArrowUp), down: (v && joy.y > 0) || !!(keys.KeyS || keys.ArrowDown), jump: press, held: hold.jump > 0, strike: hold.strike > 0, bomb: bombPress };
  press = bombPress = false; return i;
}
function blink() { const f = S.f, up = f.plat.tier < 3, to = up ? P.find(p => p.tier === f.plat.tier + 1 && f.x >= p.x && f.x <= p.x + p.w) || P[5] : P[0]; const x = Math.max(to.x + 20, Math.min(to.x + to.w - 20, f.x)); teleport(S, x, to.y, to); }

/* ---------- what the player just did, in numbers ---------- */
const live = { press: 0, jumpY: 0, top: 0, t: 0, air: false, held: 0, last: null, runT: 0, runX: 0, run: null, stopX: null, stop: null, wasV: 0 };
function watchLive(dt) {
  const f = S.f;
  for (const e of S.ev) {
    if (e.k === 'jump') { live.air = true; live.jumpY = live.top = S.prev.y; live.t = 0; live.held = 0; live.lift = true; }
    if (e.k === 'land' && live.air) { live.air = false; live.last = { h: live.jumpY - live.top, air: live.t, held: live.held }; }
  }
  if (live.air) { live.t += dt; live.top = Math.min(live.top, f.y); if (f.held && live.lift) live.held += dt; else live.lift = false; }
  const v = Math.abs(f.vx), top = S.T.speed;
  if (f.grounded && v > 0 && live.wasV === 0) live.runT = 0; if (v > 0) { live.runT += dt; if (v >= top - 0.01 && live.wasV < top - 0.01 && f.grounded) live.run = live.runT; }
  if (v < live.wasV && live.stopX === null && f.grounded) live.stopX = S.prev.x; if (v === 0 && live.stopX !== null) { live.stop = Math.abs(f.x - live.stopX); live.stopX = null; } if (v > live.wasV) live.stopX = null;
  live.wasV = v;
}
let readT = 0;
function drawRead() {
  const l = live.last; $('read').innerHTML = `<div>Último pulo <b>${l ? l.h.toFixed(0) : '–'}</b> de altura, <b>${l ? l.air.toFixed(2) : '–'} s</b> no ar</div><div>Botão <b>${l ? (l.held * 1000).toFixed(0) : '–'}</b> ms · a 220 em <b>${live.run ? (live.run * 1000).toFixed(0) : '–'}</b> ms</div>`;
}

/* ---------- panel ---------- */
const SL = [
  ['Chão', [['tAccel', 'Tempo de 0 a 220', .02, .25, .005, v => (v * 1000).toFixed(0) + ' ms'], ['tStop', 'Tempo para parar', .02, .25, .005, v => (v * 1000).toFixed(0) + ' ms'], ['tTurn', 'Tempo para virar', .02, .25, .005, v => (v * 1000).toFixed(0) + ' ms'], ['coyote', 'Tolerância na borda', 0, .2, .01, v => (v * 1000).toFixed(0) + ' ms']]],
  ['Ar', [['hJump', 'Altura do pulo cheio', 60, 240, 1, v => v.toFixed(0)], ['hAir', 'Altura do segundo pulo (Twin)', 40, 140, 1, v => v.toFixed(0)], ['cut', 'Soltar corta para', .2, 1, .01, v => (v * 100).toFixed(0) + '%'], ['apexG', 'Gravidade no topo', .3, 1, .01, v => v.toFixed(2) + 'x'], ['fallG', 'Gravidade na descida', 1, 2, .01, v => v.toFixed(2) + 'x'], ['air', 'Controle no ar', .2, 1, .01, v => (v * 100).toFixed(0) + '%'], ['buffer', 'Pulo guardado', 0, .25, .01, v => (v * 1000).toFixed(0) + ' ms']]],
  ['Câmera', [['camLook', 'Antecipa a corrida', 0, 140, 2, v => v.toFixed(0)], ['camHop', 'Ignora pulinhos até', 0, 200, 4, v => v.toFixed(0)], ['zoomIn', 'Zoom parada', 1, 1.6, .01, v => v.toFixed(2) + 'x'], ['zoomOut', 'Zoom correndo', 1, 1.6, .01, v => v.toFixed(2) + 'x']]],
];
const panel = $('panel'), openB = $('open');
const closePanel = () => { panel.classList.remove('on'); openB.setAttribute('aria-expanded', 'false'); };
openB.onclick = () => { panel.classList.add('on'); openB.setAttribute('aria-expanded', 'true'); buildPanel(); };
function chip(label, on, fn) { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (on ? ' on' : ''); b.textContent = label; b.setAttribute('aria-pressed', !!on); b.onclick = () => { fn(); save(); buildPanel(); }; return b; }
function buildPanel() {
  const at = panel.scrollTop; panel.textContent = ''; const add = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; panel.append(e); return e; };
  const hd = add('div', 'head', '<strong>Ajustes do movimento</strong>'); const x = document.createElement('button'); x.type = 'button'; x.className = 'chip'; x.textContent = 'Fechar'; x.onclick = closePanel; hd.append(x);
  add('h2', '', 'Pulo'); let c = add('div', 'chips');
  for (const k in PRESETS) c.append(chip(PRESETS[k].label, UI.jump === k, () => { UI.jump = k; Object.assign(S.T, { twin: 0 }, PRESETS[k]); delete S.T.label; }));
  add('h2', '', 'Sensação'); c = add('div', 'chips');
  for (const k in FEEL) c.append(chip(FEEL[k].label, UI.feel === k, () => { UI.feel = k; Object.assign(S.T, FEEL[k]); delete S.T.label; }));
  add('h2', '', 'Medido com estes valores'); const tb = add('table'); fillTable(tb);
  for (const [name, list] of SL) {
    add('h2', '', name);
    for (const [k, label, a, b, st, fmt] of list) {
      const r = add('div', 'row', `<label for="s_${k}">${label}</label><output>${fmt(S.T[k])}</output><input id="s_${k}" type="range" min="${a}" max="${b}" step="${st}" value="${S.T[k]}">`);
      r.lastChild.oninput = e => { S.T[k] = +e.target.value; r.children[1].textContent = fmt(S.T[k]); UI.feel = ''; clearTimeout(buildPanel.t); buildPanel.t = setTimeout(() => { fillTable(tb); save(); }, 120); };
    }
  }
  add('h2', '', 'Arma na mão'); c = add('div', 'chips');
  for (const [k, l] of [['daggers', 'Adagas dela'], ['staff', 'Cajado'], ['hammer', 'Martelo'], ['whip', 'Chicote'], ['hook', 'Gancho'], ['bow', 'Arco'], ['rang', 'Bumerangue'], ['mace', 'Maça'], ['sickle', 'Foice'], ['pick', 'Picareta'], ['rod', 'Vara'], ['fan', 'Leque']]) c.append(chip(l, FIG.weapon === k, () => setWeapon(k)));
  add('p', 'note', 'Só para conferir a pegada: menos as adagas, as armas são o desenho atual do jogo e ainda não têm golpe próprio.');
  add('h2', '', 'Teste'); c = add('div', 'chips');
  c.append(chip('Teleporte', 0, blink), chip('Levar dano', 0, () => hurt(S, -S.f.dir)));
  for (const [v, l] of [[1, 'Velocidade normal'], [.5, 'Metade'], [.2, 'Câmera lenta']]) c.append(chip(l, UI.slow === v, () => { UI.slow = v; }));
  c.append(chip('Cenário noturno', UI.night, () => { UI.night = !UI.night; R.texture('arena', arenaTexture()); })); c.append(chip('Mostrar contato', UI.box, () => { UI.box = !UI.box; }), chip('Mostrar malha', UI.mesh, () => { UI.mesh = !UI.mesh; }), chip('Simular a 120 Hz', S.T.hz === 120, () => { S.T.hz = S.T.hz === 120 ? 60 : 120; }));
  c.append(chip('Voltar ao início', 0, () => { Object.assign(S.T, DEFAULTS); UI.jump = 'normal'; UI.feel = 'briefing'; UI.slow = 1; UI.box = UI.mesh = UI.night = false; R.texture('arena', arenaTexture()); }));
  c.append(chip('Copiar valores', 0, () => { const t = JSON.stringify(S.T); if (navigator.clipboard) navigator.clipboard.writeText(t).catch(() => {}); }));
  add('p', 'note', `Desenho: ${R.info()}. Teclado: setas ou A e D, espaço, J golpe, K bomba (uma vez pega, outra joga), H dano, B teleporte. Para cima na corda sobe; baixo + pulo desce um andar.`);
  panel.scrollTop = at;
}
function fillTable(t) {
  const m = measure(S.T), ms = v => (v * 1000).toFixed(0) + ' ms', rows = [
    ['Até 95% / até 220', `<b>${ms(m.t95)}</b> / <b>${ms(m.tTop)}</b>`], ['Para parar', `<b>${ms(m.tStop)}</b> em <b>${m.stopDist.toFixed(1)}</b>`], ['Virar de um lado ao outro', `<b>${ms(m.tTurn)}</b>`],
    ['Toque curto (70 ms)', `<b>${m.tap.h.toFixed(0)}</b> de altura, <b>${m.tap.air.toFixed(2)} s</b>`], [S.T.twin ? 'Segurado, com o segundo pulo' : 'Botão segurado', `<b>${m.now.h.toFixed(0)}</b> de altura, <b>${m.now.air.toFixed(2)} s</b>`],
    ['Alcança o andar de cima (180)?', (() => { const y = m.reachNow, want = UI.jump !== 'normal'; return `<b class="${y === want ? '' : 'bad'}">${y ? 'Sim' : 'Não'}</b>`; })()],
    ['Salto correndo', `<b>${m.leap.toFixed(0)}</b> de distância`]];
  t.innerHTML = rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('');
}

/* ---------- frame ---------- */
let visAcc = 0; const VDT = 1 / 60;
function tick(inp) {
  const dt = 1 / S.T.hz, I = inp || readInput(); if (S.f.onRope) climb(I); else step(S, I.up && ROPES.some(r => Math.abs(S.f.x - r.x) < 13) ? { ...I, jump: false } : I); gear(I); watchLive(dt);
  for (const e of S.ev) FIG.event(e, S); S.ev.length = 0;
  visAcc += dt; while (visAcc >= VDT - 1e-9) { visAcc -= VDT; FIG.step(S); }
}
const lerp = (a, b, k) => a + (b - a) * k;
function draw(al) {
  const c = S.cam, pc = S.prevCam, x = lerp(pc.x, c.x, al), y = lerp(pc.y, c.y, al), z = lerp(pc.zoom, c.zoom, al), s = VIEW.scale * z * DPR;
  R.begin({ s, x: cv.width / 2 - x * s, y: cv.height / 2 - y * s });
  R.quad('arena', AR.x, AR.y, AR.w, AR.h);
  for (const d of S.dummies) {
    const h = 58, w = 40, a = d.a * 0.06, k = Math.sin(a), q = Math.cos(a), pt = (px, py) => [d.x + px * q + py * k * -1, d.y + px * k * 0.2 + py * q];
    const A = pt(-w / 2, -h), B = pt(w / 2, -h), C = [d.x + w / 2, d.y], D = [d.x - w / 2, d.y]; R.quad('props', d.x - 20, d.y - 4, 40, 9, .5, 0, .875, .25, { alpha: .8 });
    R.mesh('props', new Float32Array([...A, 12 / 256, 0, ...B, 84 / 256, 0, ...D, 12 / 256, 124 / 256, ...C, 84 / 256, 124 / 256]), QI, 6, { flash: d.hit > 0 ? .6 : 0 });
  }
  const f = S.f, px = lerp(S.prev.x, f.x, al), py = lerp(S.prev.y, f.y, al);
  const under = P.reduce((b, p) => px > p.x - 8 && px < p.x + p.w + 8 && p.y >= py - 2 && (!b || p.y < b.y) ? p : b, null);
  if (under) { const g = Math.max(0, 1 - (under.y - py) / 240), w = 46 * (0.55 + 0.45 * g); R.quad('props', px - w / 2, under.y - 4.5, w, 10, .5, 0, .875, .25, { alpha: .85 * g }); }
  FIG.draw(R, S, px, py, al, Math.min(1, (visAcc + al / S.T.hz) / VDT), UI);
  { const b = f.bomb && FIG.bombAt ? FIG.bombAt : BM.on ? [BM.x, BM.y] : null, w = BOMB.r * 2 * 108 / 68; if (b) R.quad('props', b[0] - w / 2, b[1] - w / 2 - w * 0.037, w, w, 146 / 256, 142 / 256, 254 / 256, 250 / 256); }
  if (UI.box) boxes(px, py);
  R.end();
}
const QI = new Uint16Array([0, 1, 3, 0, 3, 2]);                     // corners row by row, as every grid is: Canvas 2D reads them in that order
function boxes(x, y) {
  const b = (x0, y0, w, h, c) => { const t = 1.2, u = [16 / 256, 208 / 256, 18 / 256, 210 / 256], o = { tint: c, alpha: .9 }; R.quad('props', x0, y0, w, t, ...u, o); R.quad('props', x0, y0 + h - t, w, t, ...u, o); R.quad('props', x0, y0, t, h, ...u, o); R.quad('props', x0 + w - t, y0, t, h, ...u, o); };
  b(x - HIT.shot.hw, y + HIT.shot.top, HIT.shot.hw * 2, HIT.shot.bot - HIT.shot.top, [1, .45, .3]); b(x - HIT.pick.hw, y + HIT.pick.top, HIT.pick.hw * 2, HIT.pick.bot - HIT.pick.top, [.4, .85, 1]); b(x - HIT.bite.hw, y - 3, HIT.bite.hw * 2, 4, [1, .85, .3]); b(x - 2, y + HIT.heart - 2, 4, 4, [1, .3, .3]);
}
let last = 0, acc = 0; const perf = { n: 0, cpu: 0, worst: 0, list: [] };
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now; const t0 = performance.now(), h = 1 / S.T.hz;
  acc += dt * UI.slow; let n = 0; while (acc >= h && n++ < 12) { tick(); acc -= h; } if (n >= 12) acc = 0;
  draw(acc / h); if ((readT += dt) > 0.12) { readT = 0; drawRead(); }
  const c = performance.now() - t0; perf.list.push([dt * 1000, c]); if (perf.list.length > 600) perf.list.shift();
}
document.addEventListener('visibilitychange', () => { last = performance.now(); acc = 0; });

resize(); upload();
FIG = await createFigure(Q); FIG.maxGhosts = Q.has('low') ? 1 : 3; FIG.upload(R); FIG.reset(S); drawRead(); if (Q.has('w')) await setWeapon(Q.get('w')); if (Q.has('night') && !UI.night) { UI.night = true; R.texture('arena', arenaTexture()); }
window.LAB = { S, UI, HOLD, ROPES, BM, setWeapon, tick, draw, measure, FIG, perf, get R() { return R; }, teleport: (x, y, p) => teleport(S, x, y, p), hurt: d => hurt(S, d), P, ready: true, VIEW, // the assembled figure alone, H pixels tall, with real transparency (drawn on black and on white, then solved for alpha)
  cutout(H, plain = true, box = [-62, -92, 124, 100]) { const s = H / 74, W = Math.ceil(box[2] * s), Hh = Math.ceil(box[3] * s), keep = [cv.width, cv.height], shot = c => { R.begin({ s, x: -box[0] * s, y: -box[1] * s }, c); FIG.plain = plain; const e = FIG.energy, fx = FIG.fx; if (plain) { FIG.energy = 0; FIG.fx = []; } const ox = S.f.x, oy = S.f.y; R.view.x -= ox * s; R.view.y -= oy * s; R.begin(R.view, c); FIG.draw(R, S, ox, oy, 1, 1, {}); R.end(); FIG.energy = e; FIG.fx = fx; FIG.plain = false; const k = document.createElement('canvas'); k.width = W; k.height = Hh; k.getContext('2d', { willReadFrequently: true }).drawImage(cv, 0, 0); return k.getContext('2d').getImageData(0, 0, W, Hh); };
    cv.width = W; cv.height = Hh; const a = shot([0, 0, 0]), b = shot([1, 1, 1]); [cv.width, cv.height] = keep; for (let i = 0; i < a.data.length; i += 4) { const al = 255 - (b.data[i] - a.data[i] + b.data[i + 1] - a.data[i + 1] + b.data[i + 2] - a.data[i + 2]) / 3; a.data[i + 3] = al; if (al > 0) for (let c = 0; c < 3; c++) a.data[i + c] = Math.min(255, a.data[i + c] * 255 / al); } const k = document.createElement('canvas'); k.width = W; k.height = Hh; k.getContext('2d').putImageData(a, 0, 0); return k; },
  setZoom(z) { S.T.zoomIn = S.T.zoomOut = z; S.cam.zoom = S.prevCam.zoom = z; snapCamera(S); }, snap: () => snapCamera(S) };
if (!CAP) requestAnimationFrame(t => { last = t; frame(t); }); else draw(1);
