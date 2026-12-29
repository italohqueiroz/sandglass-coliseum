/* =========================================================
   Sandglass Coliseum, online: the screens. Choosing how to meet, the room with its four seats, and what a round shows of the network.
   Text from other phones only ever reaches the page as textContent.
   ========================================================= */
(function () {
'use strict';
const NET = window.SandglassNet, ARENA = window.SandglassArena, el = menusEl, $ = guideEl;
const css = document.createElement('style'); css.textContent = `
  #net .card { width: min(400px, 100%); padding: 14px 14px 16px; }
  #net h2 { font-family: var(--font-display); font-weight: 400; font-size: 25px; line-height: 1.1; margin: 2px 40px 0; }
  .netSub { margin: 3px 26px 0; font-size: 13px; line-height: 1.35; color: var(--ink-soft); text-wrap: balance; }
  .netWho { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 10px; margin: 13px 0 0; padding: 8px; border: 2.5px solid var(--ink); border-radius: 16px; background: linear-gradient(180deg, #ffe9b8, #ffe2a3); box-shadow: 0 3px 0 var(--ink); text-align: left; }
  .netFace { --cloak: var(--rose); width: 54px; height: 54px; border-radius: 15px; border: 2.5px solid var(--ink); overflow: hidden; display: grid; place-content: end center; place-items: end center; background: radial-gradient(90% 80% at 50% 12%, rgba(255,250,240,.75), rgba(255,250,240,0) 70%), var(--cloak); }
  .netFace canvas { width: 60px; height: 60px; display: block; margin-bottom: -2px; }
  .netName { min-width: 0; } .netName label { display: block; font-size: 11px; font-weight: 900; letter-spacing: .06em; color: var(--ink-soft); margin: 0 0 2px 2px; }
  .netName input { width: 100%; height: 44px; padding: 0 10px; border: 2.5px solid var(--ink); border-radius: 11px; background: #fffdf6; color: var(--ink); font: 900 17px var(--font-text); -webkit-user-select: text; user-select: text; touch-action: manipulation; outline: none; box-shadow: inset 0 2px 0 rgba(58,24,72,.14); }
  .netName input:focus { border-color: var(--teal-lo); box-shadow: 0 0 0 3px rgba(47,208,184,.45); } .netName input::placeholder { color: #b39a86; }
  .netKit { position: relative; display: flex; gap: 3px; padding: 4px 5px; border: 2.5px solid var(--ink); border-radius: 12px; background: var(--paper); box-shadow: 0 2px 0 var(--ink); cursor: pointer; }
  .netKit:active { transform: translateY(2px); box-shadow: none; } .netKit canvas { width: 34px; height: 34px; display: block; } .netKit::after { content: ""; position: absolute; inset: -9px; }
  .netPick { position: relative; padding: 0; border: 0; background: none; cursor: pointer; } .netPick .netFace { box-shadow: 0 2px 0 var(--ink); } .netPick:active { transform: translateY(2px); }
  .netPick i { left: -4px; right: auto !important; } .netKit i, .netPick i { position: absolute; right: -5px; bottom: -7px; padding: 1px 6px 2px; border-radius: 9px; border: 2px solid var(--ink); background: var(--gold); font: 900 9.5px/1.2 var(--font-text); letter-spacing: .04em; }
  #net .go { margin-top: 13px; font-size: 22px; } #net .go small { display: block; font: 800 12px/1.25 var(--font-text); letter-spacing: 0; opacity: .88; margin-top: 2px; text-transform: none; }
  .netTwo { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } #net .netTwo .go { font-size: 17px; margin-top: 12px; }
  .netNote { display: flex; gap: 7px; align-items: flex-start; margin: 13px 3px 0; font-size: 12px; line-height: 1.4; color: var(--ink-soft); text-align: left; } .netNote svg { width: 15px; height: 15px; flex: none; margin-top: 1px; }
  /* the room's name plate: the hourglass's brass, big enough to read out across a table */
  .netCode { position: relative; margin: 10px auto 0; padding: 7px 10px 9px; border: 3px solid var(--ink); border-radius: 16px; background: linear-gradient(180deg, #38224a, var(--night)); box-shadow: inset 0 0 0 2px var(--brass-lo), inset 0 0 0 3px var(--brass-hi), 0 4px 0 var(--ink); display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 8px; text-align: left; }
  .netCode p { margin: 0 0 0 6px; font-size: 10.5px; font-weight: 900; letter-spacing: .12em; color: #d9b9ff; } .netCode b { display: block; font: 400 36px/1 var(--font-display); letter-spacing: .16em; color: var(--brass-hi); text-shadow: 0 3px 0 rgba(0,0,0,.45); }
  #net .netCode .go { margin: 0; width: auto; padding: 9px 13px 10px; font-size: 15px; border-radius: 13px; box-shadow: inset 0 -4px 0 var(--teal-lo), 0 3px 0 #120a1c; }
  .netSeats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; margin-top: 13px; }
  .netSeat { position: relative; display: grid; grid-template-columns: 52px minmax(0, 1fr); column-gap: 7px; align-items: center; padding: 6px 7px 6px 6px; min-height: 68px; border: 2.5px solid var(--ink); border-radius: 15px; background: linear-gradient(180deg, #fffaf0 0 58%, #f7e8c6 58%); box-shadow: 0 3px 0 var(--ink); text-align: left; font: inherit; color: inherit; margin: 0; transition: background .15s; }
  .netSeat .netFace { width: 52px; height: 52px; border-radius: 13px; } .netSeat .netFace canvas { width: 58px; height: 58px; }
  .netSeat b { display: block; font-size: 14.5px; font-weight: 900; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .netText { min-width: 0; } .netLine { display: flex; align-items: center; gap: 4px; margin-top: 3px; font-size: 11px; font-weight: 800; color: var(--ink-soft); min-height: 24px; white-space: nowrap; } .netLine canvas { width: 24px; height: 24px; margin: 0 -2px; }
  .netSeat.me { background: linear-gradient(180deg, #ffecc0 0 58%, #ffdc92 58%); } .netSeat.bot { background: linear-gradient(180deg, #efe3d2 0 58%, #e6d6bf 58%); cursor: pointer; } .netSeat.bot .netFace canvas { filter: grayscale(1) opacity(.45); } .netSeat.bot .netFace { background: repeating-linear-gradient(45deg, #dcc9b0 0 6px, #d3be a3 6px 12px), #dcc9b0; }
  .netSeat.bot:active { transform: translateY(2px); box-shadow: 0 1px 0 var(--ink); } .netSeat.in { animation: menusPop .32s cubic-bezier(.34,1.56,.64,1); }
  .netTag { position: absolute; top: -8px; left: 8px; padding: 1px 7px 2px; border: 2px solid var(--ink); border-radius: 9px; background: var(--gold); font: 900 9.5px/1.25 var(--font-text); letter-spacing: .06em; } .netTag.ok { left: auto; right: 6px; background: var(--teal); } .netTag.in2 { right: 21px; } .netMs { display: inline-flex; align-items: flex-end; gap: 3px; margin-left: auto; line-height: 1; }
  .netKick { position: absolute; right: -7px; top: -9px; width: 25px; height: 25px; padding: 0 0 2px; border-radius: 50%; border: 2px solid var(--ink); background: #ffb3a0; font: 900 13px/1 var(--font-text); color: var(--ink); cursor: pointer; } .netKick::after { content: ""; position: absolute; inset: -9px; }
  .netBars { display: inline-flex; align-items: flex-end; gap: 1.5px; height: 11px; } .netBars i { width: 3px; border-radius: 1px; background: rgba(36,20,38,.22); } .netBars i:nth-child(1) { height: 5px; } .netBars i:nth-child(2) { height: 8px; } .netBars i:nth-child(3) { height: 11px; } .netBars i.on { background: var(--c, #16a085); }
  .netStatus { margin: 12px 4px 0; min-height: 18px; font-size: 13px; line-height: 1.35; color: var(--ink-soft); text-wrap: balance; }
  .netArena { display: flex; align-items: center; gap: 9px; width: 100%; min-height: 50px; margin-top: 11px; padding: 4px 9px 5px 5px; border: 2.5px solid var(--ink); border-radius: 14px; background: linear-gradient(180deg, #fffaf0 0 58%, #f7e8c6 58%); box-shadow: 0 3px 0 var(--ink); text-align: left; color: var(--ink); font: 700 11.5px/1.2 var(--font-text); } button.netArena { cursor: pointer; } button.netArena:active { transform: translateY(2px); box-shadow: 0 1px 0 var(--ink); }
  .netArena .wherePic { width: 72px; height: 42px; border-width: 2px; border-radius: 8px; } .netArena > span:not(.wherePic) { display: grid; gap: 1px; min-width: 0; flex: 1; } .netArena small { font: 900 9.5px/1.2 var(--font-text); letter-spacing: .06em; color: var(--ink-soft); } .netArena b { font: 400 16px/1.1 var(--font-display); } .netArena span span:not(.wherePic) { color: var(--ink-soft); } .netArena i { flex: none; font: 900 10px/1 var(--font-text); letter-spacing: .05em; padding: 6px 8px; border: 2px solid var(--ink); border-radius: 99px; background: var(--gold); }
  .netRow { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px; align-items: end; margin-top: 11px; text-align: left; }
  /* code entry: four wells and the only letters a code can have, so no keyboard slides over the screen */
  .netWells { display: grid; grid-template-columns: repeat(4, 56px); justify-content: center; gap: 9px; margin: 15px 0 13px; } .netWells span { height: 62px; display: grid; place-items: center; border: 3px solid var(--ink); border-radius: 14px; background: linear-gradient(180deg, #38224a, var(--night)); box-shadow: inset 0 0 0 2px var(--brass-lo); font: 400 34px/1 var(--font-display); color: var(--brass-hi); } .netWells span.at { box-shadow: inset 0 0 0 2px var(--brass-hi), 0 0 0 3px rgba(245,185,58,.5); }
  .netKeys { display: grid; grid-template-columns: repeat(6, 1fr); gap: 7px; } .netKeys button { height: 46px; padding: 0; border: 2.5px solid var(--ink); border-radius: 12px; background: linear-gradient(180deg, #fffaf0 0 50%, #f8e9c8 50%); box-shadow: 0 3px 0 var(--ink); font: 400 21px/1 var(--font-display); color: var(--ink); cursor: pointer; touch-action: manipulation; } .netKeys button:active { transform: translateY(3px); box-shadow: none; background: #ffe2a3; } .netKeys .wide { grid-column: span 3; font-size: 16px; }
  .netWait { width: 74px; height: 99px; margin: 20px auto 12px; display: block; overflow: visible; } .netWait g { transform-origin: 12px 16px; animation: netTurn 2.6s cubic-bezier(.7,0,.3,1) infinite; } @keyframes netTurn { 0%, 62% { transform: rotate(0); } 100% { transform: rotate(180deg); } }
  /* in a round */
  #netHud { position: fixed; left: 8px; top: 232px; width: 40px; display: none; flex-direction: column; align-items: center; gap: 2px; font: 900 10px/1 var(--font-text); color: var(--paper); text-shadow: 0 1px 2px rgba(36,20,38,.9); pointer-events: none; } body.playing.online #netHud { display: flex; } #netHud .netBars i { background: rgba(255,244,220,.3); } #netHud .netBars i.on { background: var(--c, #7ff0dc); box-shadow: 0 0 0 .5px rgba(36,20,38,.6); }
  @media (max-height: 479px) { #netHud { top: 170px; } }
  #netStrip { position: fixed; left: 50%; top: 40%; transform: translate(-50%,-50%); width: max-content; max-width: 86%; padding: 12px 20px 13px; display: none; border: 3px solid var(--ink); border-radius: 18px; background: linear-gradient(180deg, #38224a, var(--night)); box-shadow: inset 0 0 0 2px var(--brass-lo), 0 5px 0 rgba(36,20,38,.8); color: var(--paper); text-align: center; font-size: 13.5px; line-height: 1.4; z-index: 5; } #netStrip.show { display: block; } #netStrip b { display: block; font: 400 21px/1.15 var(--font-display); color: var(--brass-hi); margin-bottom: 3px; }
  #netEnd { display: none; margin: 0 0 11px; font-size: 13px; line-height: 1.35; color: var(--ink-soft); } body.online #netEnd { display: block; } #netEnd b { color: var(--teal-deep); }
  @media (max-height: 640px) and (orientation: portrait) { #net .card { padding-top: 10px; } .netSeats { gap: 8px; margin-top: 11px; } .netSeat { min-height: 62px; } .netKeys button { height: 41px; } .netWells span { height: 54px; } .netWells { margin: 11px 0 10px; } .netWait { width: 58px; height: 78px; } }
  @media (max-width: 385px) { .netMs { font-size: 0; } }
  @media (max-width: 345px) { .netCode b { font-size: 30px; } .netSeat { grid-template-columns: 46px minmax(0, 1fr); } .netSeat .netFace { width: 46px; height: 46px; } }
  @media (orientation: landscape) and (max-height: 560px) { #net .card { width: min(700px, 100%); } .netSeats { grid-template-columns: repeat(4, minmax(0, 1fr)); } #net .go { padding: 9px 12px 10px; } .netLobby { display: grid; grid-template-columns: 1fr 1fr; column-gap: 12px; } .netLobby .netSeats, .netLobby .netStatus { grid-column: 1 / -1; order: 1; } .netLobby .netStatus { order: 2; grid-column: 2; align-self: center; margin-top: 10px; } .netLobby .netArena { order: 1; margin-top: 9px; } .netCode { width: 100%; } .netCode b { font-size: 30px; } .netKeys { grid-template-columns: repeat(12, 1fr); } .netKeys .wide { grid-column: span 6; } .netKeys button { height: 38px; } }
  @media (prefers-reduced-motion: reduce) { .netWait g, .netSeat.in { animation: none; } }
`.replace('#d3be a3', '#d3bea3'); document.head.append(css);

/* ---------- pieces ---------- */
const box = el('div', 'overlay'); box.id = 'net'; const card = el('div', 'card'); box.append(card); document.body.insertBefore(box, $('gear'));
const hudEl = el('div'); hudEl.id = 'netHud'; const strip = el('div'); strip.id = 'netStrip'; strip.setAttribute('role', 'status'); document.body.append(hudEl, strip);
const endLine = el('p'); endLine.id = 'netEnd'; endLine.setAttribute('aria-live', 'polite'); $('again').parentNode.before(endLine);
const NS_ = 'http://www.w3.org/2000/svg';
function glass() { const s = document.createElementNS(NS_, 'svg'); s.setAttribute('viewBox', '0 0 24 32'); s.setAttribute('class', 'netWait'); s.setAttribute('aria-hidden', 'true'); const g = document.createElementNS(NS_, 'g'), u = document.createElementNS(NS_, 'use'); u.setAttribute('href', '#menusGlyph'); g.append(u); s.append(g); return s; }
function button(text, cls, fn, small) { const b = el('button', 'go' + (cls ? ' ' + cls : ''), text); b.type = 'button'; if (small) b.append(el('small', '', small)); b.addEventListener('click', () => { initAudio(); fn(b); }); return b; }
function back(label, fn) { const b = $('gearBack').cloneNode(true); b.removeAttribute('id'); b.setAttribute('aria-label', label); b.addEventListener('click', fn); return b; }
const faces = []; function face(i) { if (faces.painted !== CAST.ready) { faces.length = 0; faces.painted = CAST.ready; } const w = el('span', 'netFace'); w.style.setProperty('--cloak', ROSTER[i].color); try { faces[i] = faces[i] || whoPortrait(i); w.append(menusCopy(faces[i])); } catch (e) {} return w; }
function bars(ms, dead) { const b = el('span', 'netBars'), n = dead ? 0 : ms < 90 ? 3 : ms < 180 ? 2 : 1; b.style.setProperty('--c', n === 3 ? '' : n === 2 ? '#e09a1c' : '#ff5a3c'); if (n === 3) b.style.removeProperty('--c'); for (let i = 0; i < 3; i++) b.append(el('i', i < n ? 'on' : '')); return b; }
const pings = []; function pingShow(i) { const q = pings[i], s = room.seats[i], ms = Math.round(s.ping), k = s.away ? 'away' : ms; if (!q || q.dataset.k === String(k)) return; q.dataset.k = k; q.textContent = ''; if (s.away) q.append('away'); else q.append(bars(ms), String(ms)); }
function kit(s, w) { return [shoeIcon(SHOES[s]), weaponIcon(WEAPONS[w])]; }
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, v); } catch (e) { return ''; } };
let name = NET.cleanName(store('sandglass.online.name')), screen = 'hub', typed = '', open = false, failWhy = '', again = null, sentKit = '', seen = [], knocks = 0;
const link = () => (ONLINE.home || location.origin + location.pathname) + '?room=' + room.code;
function address(code) { try { const u = new URL(location.href); if (code) u.searchParams.set('room', code); else u.searchParams.delete('room'); history.replaceState(null, '', u); } catch (e) {} }   // a reload, or the same link later, comes back to this seat
const showOnly = id => { for (const o of ['menu', 'who', 'where', 'gear', 'end', 'guide', 'install', 'pauseBox', 'net']) $(o).classList.toggle('show', o === id); if (id !== 'gear') demoStop(); };
function nameBox(live) {
  const n = el('div', 'netName'), l = el('label', '', 'YOUR NAME'), i = el('input'); l.htmlFor = i.id = 'netNameIn'; i.type = 'text'; i.maxLength = 10; i.value = name; i.placeholder = ROSTER[live ? room.seat : NOMAD.pick].name; i.autocomplete = 'off'; i.spellcheck = false; i.setAttribute('autocapitalize', 'words'); i.enterKeyHint = 'done';
  i.addEventListener('input', () => { name = NET.cleanName(i.value); store('sandglass.online.name', name); }); i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') i.blur(); }); i.addEventListener('blur', () => { i.value = name; if (live) room.setName(name); });
  n.append(l, i); return n;
}
function faceButton() { const b = el('button', 'netPick'); b.type = 'button'; b.setAttribute('aria-label', 'Change your nomad: ' + ROSTER[NOMAD.pick].name); b.append(face(NOMAD.pick), el('i', '', 'NOMAD')); b.addEventListener('click', () => { initAudio(); $('whoGo').textContent = 'DONE'; $('net').classList.remove('show'); openWho(); }); return b; }
function arenaRow(R) { const M = MAPS[R.map], b = el(R.host ? 'button' : 'div', 'netArena'), t = el('span'); t.append(el('small', '', R.host ? 'ARENA · ' + arenaWord().toUpperCase() : 'ARENA · THE HOST PICKS'), el('b', '', M.name), el('span', '', 'Richest: ' + M.rich)); b.append(arenaPic(R.map), t); if (R.host) { b.type = 'button'; b.setAttribute('aria-label', 'Arena: ' + M.name + '. Change it'); b.append(el('i', '', 'CHANGE')); b.addEventListener('click', () => { initAudio(); openWhere('net'); }); } return b; }
function kitButton() { const b = el('button', 'netKit'); b.type = 'button'; b.setAttribute('aria-label', 'Change your gear: ' + SHOES[G.pick.s].name + ', ' + WEAPONS[G.pick.w].name); b.append(...kit(G.pick.s, G.pick.w), el('i', '', 'GEAR')); b.addEventListener('click', () => { initAudio(); $('start').textContent = 'DONE'; $('net').classList.remove('show'); openGear(); }); return b; }

/* ---------- screens ---------- */
const SCREENS = {
  hub() {
    const who = el('div', 'netWho'); who.append(faceButton(), nameBox(false), kitButton()); const two = el('div', 'netTwo');
    two.append(button('CREATE ROOM', 'alt', () => { again = () => room.create(); room.create(); }, 'Get a code to share'), button('JOIN A ROOM', 'alt', () => { typed = ''; go('code'); }, 'With a friend\u2019s code'));
    card.append(back('Back to the title', close), el('h2', '', 'Play online'), el('p', 'netSub', 'Four nomads, one arena, real rivals.'), who, button('QUICK MATCH', 'teal', () => { again = () => room.quickMatch(); room.quickMatch(); }, 'Meet whoever is playing right now'), two,
      note('Empty seats are played by bots, so a round always starts. Phones connect directly to each other: players in your room could see your internet address.'));
  },
  code() {
    const wells = el('div', 'netWells'), keys = el('div', 'netKeys'); wells.setAttribute('aria-label', 'Room code'); const cells = [0, 1, 2, 3].map(() => el('span')); wells.append(...cells);
    const draw = () => cells.forEach((c, i) => { c.textContent = typed[i] || ''; c.classList.toggle('at', i === typed.length); });
    SCREENS.code.key = k => { if (k === '<') typed = typed.slice(0, -1); else if (typed.length < 4 && NET.ALPHA.includes(k)) { typed += k; beep(520 + typed.length * 90, 0.05, 'triangle', 0.04); } draw(); if (typed.length === 4) { const c = typed; setTimeout(() => { if (screen === 'code' && typed === c) joinRoom(c); }, 180); } };
    for (const k of NET.ALPHA) { const b = el('button', '', k); b.type = 'button'; b.addEventListener('click', () => { initAudio(); SCREENS.code.key(k); }); keys.append(b); }
    const del = el('button', 'wide', 'DELETE'); del.type = 'button'; del.addEventListener('click', () => SCREENS.code.key('<')); const paste = el('button', 'wide', 'PASTE'); paste.type = 'button';
    paste.addEventListener('click', async () => { try { const t = await navigator.clipboard.readText(), m = /[?&]room=([A-Za-z0-9]{4})/.exec(t), c = NET.cleanCode(m ? m[1] : t.trim()); if (c) { typed = c; draw(); joinRoom(c); } else paste.textContent = 'NO CODE THERE'; } catch (e) { paste.textContent = 'NOT ALLOWED'; } }); keys.append(del, paste);
    card.append(back('Back', () => go('hub')), el('h2', '', 'Enter the code'), el('p', 'netSub', 'Four signs, from the friend who made the room.'), wells, keys); draw();
  },
  dial() {
    card.append(el('h2', '', room.quick ? 'Finding players' : room.code ? 'Knocking on ' + room.code : 'Opening a room'), glass(), el('p', 'netStatus', knocks > 1 ? 'Nobody is answering yet. If your friend is in another app, ask them to come back to the game.' : room.quick ? 'Looking for a table with a free seat.' : room.code ? 'Asking the host for a seat.' : 'Getting you a code to share.'), button('CANCEL', 'alt', () => { room.leave(); address(''); go('hub'); }));
  },
  fail() {
    const T = { offline: ['No connection', 'The service that introduces players could not be reached. Check your internet and try again.'], absent: ['No answer', 'Room ' + (room.failCode || '') + ' is not answering. Check the code, or ask its host to open the game.'], blocked: ['The network is in the way', 'Your phones found each other, but one of the networks does not allow a direct connection. This happens on some mobile data plans and guest Wi-Fi. Joining the same Wi-Fi usually fixes it.'],
      full: ['The room is full', 'All four seats are taken by players.'], version: ['Different versions', 'That room runs another version of the game. Close the game on both phones and open it again.'], kick: ['Removed', 'The host took you out of that room.'], crowded: ['Every table is busy', 'Create a room and share the code instead.'], code: ['Not a room code', 'A code has four signs, like K7RM.'], gone: ['The round went on', 'It ended, or its players left, while you were away.'], browser: ['This browser cannot play online', 'Try Safari or Chrome.'], broken: ['That round fell apart', 'The game received something it could not show, so it left the room.'] }[failWhy] || ['Something went wrong', 'Please try again.'];
    card.append(el('h2', '', T[0]), el('p', 'netStatus', T[1])); if (again && !['kick', 'browser', 'code'].includes(failWhy)) card.append(button('TRY AGAIN', 'teal', () => again())); card.append(button('BACK', 'alt', () => go('hub')));
  },
  lobby() {
    const R = room, me = R.seats[R.seat], others = R.humans().length - 1, wrap = el('div', 'netLobby'); card.append(back('Leave the room', () => { room.leave(); address(''); go('hub'); }), el('h2', '', R.quick ? 'Public table' : 'Your room'));
    const plate = el('div', 'netCode'), t = el('div'); t.append(el('p', '', 'ROOM CODE'), el('b', '', R.code)); const share = button('INVITE', 'teal', async b => {
      const url = link(), text = 'Join my round in Sandglass Coliseum. Room ' + room.code;
      try { if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: 'Sandglass Coliseum', text, url }); return; } await navigator.clipboard.writeText(url); b.textContent = 'LINK COPIED'; } catch (e) { if (e && e.name === 'AbortError') return; b.textContent = 'CODE: ' + room.code; } setTimeout(() => { if (b.isConnected) b.textContent = 'INVITE'; }, 1800);
    }); plate.append(t, share); wrap.append(plate);
    const seats = el('div', 'netSeats'); R.seats.forEach((s, i) => {
      const mine = i === R.seat, p = el(s.bot ? 'button' : 'div', 'netSeat' + (mine ? ' me' : '') + (s.bot ? ' bot' : '')), tx = el('span', 'netText'), line = el('span', 'netLine'); if (s.bot) { p.type = 'button'; p.setAttribute('aria-label', 'Play as ' + ARENA.game.nomad(i)); p.addEventListener('click', () => { initAudio(); whoPick(i); room.setSeat(i); }); }
      tx.append(el('b', '', s.bot ? ARENA.game.nomad(i) : mine ? (name || s.name) : s.name)); if (s.bot) line.append('Bot. Tap to play as ' + ARENA.game.nomad(i)); else { line.append(...kit(mine ? G.pick.s : s.s, mine ? G.pick.w : s.w)); if (i !== (R.host ? R.seat : R.hostSeat)) { const q = pings[i] = el('span', 'netMs'); pingShow(i); q.title = 'Delay to the host, in thousandths of a second'; line.append(q); } }
      if (s.bot) line.style.whiteSpace = 'normal', line.style.lineHeight = '1.15'; tx.append(line); p.append(face(i), tx); if (i === (R.host ? R.seat : R.hostSeat)) p.append(el('span', 'netTag', 'HOST')); else if (mine) p.append(el('span', 'netTag', 'YOU')); if (s.ready && !s.bot) p.append(el('span', 'netTag ok' + (R.host && !mine ? ' in2' : ''), 'READY'));
      if (R.host && !mine && !s.bot) { const k = el('button', 'netKick', '\u00d7'); k.type = 'button'; k.setAttribute('aria-label', 'Remove ' + s.name); k.addEventListener('click', () => room.kick(i)); p.append(k); }
      const key = s.bot ? '' : s.name; if (seen[i] !== undefined && !seen[i] && key && !mine) { p.classList.add('in'); if (SOUND) SOUND.play('bomb.get'); else sfx.bombGet(); } seen[i] = key; seats.append(p);
    }); wrap.append(seats); wrap.append(arenaRow(R));
    const row = el('div', 'netRow'); row.append(nameBox(true), kitButton()); wrap.append(row);
    const waiting = R.humans().filter((s, i) => !s.ready).length, cd = R.cd; let msg, main; const say = c => c ? 'The round starts in ' + c + '.' : 'Here we go.';
    if (cd >= 0) msg = say(cd); else if (!others) msg = R.quick ? 'Nobody else yet. Start now, and players can still drop in during the round.' : 'Send the code to your friends. Empty seats are played by bots.'; else msg = R.host ? (waiting > 1 || !me.ready ? (R.quick ? others + (others > 1 ? ' other players are' : ' other player is') : others + (others > 1 ? ' friends are' : ' friend is')) + ' here. Start whenever you like.' : 'Everyone is ready.') : 'Waiting for the host to start.';
    if (R.host) main = button(cd >= 0 ? 'START NOW' : others ? 'START ROUND' : 'START WITH BOTS', '', () => room.start()); else main = button(me.ready ? 'READY! TAP TO UNDO' : 'I\u2019M READY', me.ready ? 'alt' : 'teal', () => { me.ready = !me.ready; room.setReady(me.ready); render(); });
    wrap.append(el('p', 'netStatus', msg)); card.append(wrap, main); SCREENS.lobby.words = say;
  },
};
function note(text) { const p = el('p', 'netNote'), s = document.createElementNS(NS_, 'svg'); s.setAttribute('viewBox', '0 0 24 32'); s.setAttribute('aria-hidden', 'true'); const u = document.createElementNS(NS_, 'use'); u.setAttribute('href', '#menusGlyph'); s.append(u); p.append(s, el('span', '', text)); return p; }
// The room hears from the others several times a second. A button that is torn down and built again between a thumb's down and up never gets its click, so: nothing is rebuilt unless something on it changed,
// the delay bars and the countdown are written in place, and while a thumb is on the card everything waits for it.
let thumb = 0, late = false, shown = '';
box.addEventListener('pointerdown', () => { thumb = performance.now(); }, true);
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (!thumb) return; setTimeout(() => { thumb = 0; if (late) render(); }, 60); }, true);
let endWait = 0;
const looks = () => { const R = room; return screen !== 'lobby' ? screen + failWhy + knocks + R.code + R.quick : JSON.stringify([CAST.ready, R.code, R.quick, R.seat, R.host, R.hostSeat, R.cd >= 0, R.map, name, G.pick, R.seats.map((s, i) => [s.name, s.bot, s.ready, s.away, s.bot || s.s, s.bot || s.w])]); };
function render() {
  if (!open || $('gear').classList.contains('show') || $('who').classList.contains('show') || $('where').classList.contains('show') || G.mode === 'play') return;
  if (card.dataset.on === screen && box.classList.contains('show')) {
    if (thumb && performance.now() - thumb < 4000) { late = true; return; }
    if (looks() === shown) { late = false; if (screen === 'lobby') { room.seats.forEach((s, i) => pingShow(i)); if (room.cd >= 0) card.querySelector('.netStatus').textContent = SCREENS.lobby.words(room.cd); } return; }
  } if (document.activeElement && document.activeElement.id === 'netNameIn' && screen === 'lobby') return;   // never pull the field from under someone typing
  if (G.mode === 'end' && room.st !== 'lobby' && screen !== 'fail') { const wait = END.still - (performance.now() - G.endAt); if (wait > 0) { clearTimeout(endWait); endWait = setTimeout(render, wait + 20); return; } showOnly('end'); endText(); return; }
  if (G.mode === 'end') { G.mode = 'menu'; idleScene(); }
  const first = card.dataset.on !== screen, y = box.scrollTop; card.dataset.on = screen; card.textContent = ''; pings.length = 0; late = false; shown = looks(); card.style.animation = first ? '' : 'none'; SCREENS[screen](); showOnly('net'); box.scrollTop = first ? 0 : y;
}
function go(s) { screen = s; seen = []; render(); }
function joinRoom(c) { again = () => { knocks = 0; room.join(c); }; again(); }
function endText() { const R = room; if (R.st === 'moving') { endLine.textContent = 'The host left. Finding the room again.'; return; } const hs = R.humans(), rd = hs.filter(s => s.ready).length, me = R.seats[R.seat]; endLine.textContent = ''; const b = el('b', '', R.cd >= 0 ? 'Next round in ' + R.cd : 'Waiting for the host'); endLine.append(b, hs.length > 1 ? '. ' + rd + ' of ' + hs.length + ' ready.' : '. You are alone here: bots will fill in.'); $('again').textContent = me && me.ready ? 'READY!' : 'PLAY AGAIN'; $('regear').textContent = 'CHANGE GEAR'; whereSay(R.map, R.host); }

/* ---------- what happens in the room ---------- */
function stripShow(title, text) { strip.textContent = ''; if (!title) { strip.classList.remove('show'); return; } strip.append(el('b', '', title), text || ''); strip.classList.add('show'); }
const banner = t => { if (G.mode === 'play') setBanner(t, 2.4); };
let settled = ''; const arenaNow = () => { WHERE.last = LAND.k; whereRoll(); room.setMap(WHERE.next); };
const ON = {
  change() { if (room.st === 'lobby' && room.code && settled !== room.code) { settled = room.code; if (room.host) room.setMap(WHERE.next); } else if (room.st === 'off' && settled) { settled = ''; if (G.mode !== 'play') whereHome(); } stayAwake(); document.body.classList.toggle('online', room.st !== 'off'); if (room.st === 'off' && screen === 'lobby') { screen = 'hub'; seen = []; }   // we have just left: there is no room to draw
    if (room.st === 'lobby' && G.mode === 'play') { document.body.classList.remove('playing'); G.mode = 'menu'; stripShow(); idleScene(); }   // back in the room, and the round we were in is over
    if (room.st === 'lobby' || room.st === 'end') { address(room.code); if (screen !== 'lobby') { screen = 'lobby'; seen = []; } } else if (room.st === 'dial' && screen !== 'dial') { screen = 'dial'; knocks = 0; } if (room.code) room.failCode = room.code; if (room.st !== 'moving' && strip.classList.contains('show') && room.round) stripShow(); render(); },
  knock() { knocks++; render(); },
  go(late) { address(room.code); stripShow(); $('net').classList.remove('show'); $('pause').setAttribute('aria-label', 'Menu'); hudAt = 0; const g = G.gear[room.seat]; if (late && g && (g.s !== G.pick.s || g.w !== G.pick.w)) setBanner('The bot\u2019s gear now, yours next round', 4); },
  end() { if (room.host) arenaNow(); stripShow(); panel(false); endText(); },
  came(i) { banner(room.seats[i].name + ' joined the round!'); }, back(i) { banner(room.seats[i].name + ' is back!'); }, left(i, n) { banner(n + ' left. A bot plays on.'); },
  moving(who) { if (G.mode === 'play') { panel(false); stripShow(who ? who + ' left' : 'One moment', who ? 'Another phone takes over the round.' : 'Handing the round over.'); } },
  cut() { if (G.mode === 'play') { panel(false); stripShow('Connection lost', 'Looking for a way back to the round.'); } }, found() { if (G.mode === 'play') { panel(false); stripShow('Found them!', 'Going back to the others\u2019 round.'); } },
  hosting(playing) { stripShow(); if (playing) banner(room.humans().length > 1 ? 'The round goes on!' : 'Bots play on with you!'); }, moved() { stripShow(); banner('The round goes on!'); },
  fail(why) { stripShow(); failWhy = why; address(''); panel(false); if (G.mode === 'play') { document.body.classList.remove('playing'); G.mode = 'menu'; idleScene(); } else if (G.mode === 'end') { G.mode = 'menu'; idleScene(); } $('gear').classList.remove('show'); $('who').classList.remove('show'); $('where').classList.remove('show'); settled = ''; whereHome(); screen = 'fail'; render(); },
};
let hudAt = 0, hudKey = '';
function hud() { const t = performance.now(); if (t - hudAt < 500) return; hudAt = t; const ms = room.link ? Math.round(room.link.rtt) : -1, key = room.host ? 'h' : room.st === 'moving' ? 'm' : 'g' + (ms >> 2); if (key === hudKey) return; hudKey = key; hudEl.textContent = ''; if (room.host) hudEl.append('HOST'); else hudEl.append(bars(ms, ms < 0), ms < 0 ? '...' : ms + ' ms'); }
// A phone left on the table, waiting for friends, dims and locks after half a minute, and a locked host is a closed room. So the screen stays on while we are in one (where the browser knows how)
let awake = null; async function stayAwake() {
  const want = room.st !== 'off' && !document.hidden; try { if (want && !awake) { awake = 1; const w = awake = await navigator.wakeLock.request('screen'); w.addEventListener('release', () => { if (awake === w) awake = null; }); if (room.st === 'off') w.release(); } else if (!want && awake && awake.release) awake.release(); } catch (e) { awake = null; }
}
document.addEventListener('visibilitychange', stayAwake); let paused = false;
function panel(on) {   // online nothing stops: the same panel, with other words
  const b = $('pauseBox'), h = $('pauseTitle'), p = b.querySelector('.tag'); if (!panel.words) panel.words = [h.textContent, p.textContent]; b.classList.toggle('show', on); if (!on) optsShut(); hudEl.style.visibility = on ? 'hidden' : ''; paused = on; if (on) { dropInput(); h.textContent = 'Round in play'; p.textContent = 'Online, the sand does not wait: the round goes on behind this.'; $('resume').textContent = 'BACK TO THE ROUND'; } else { h.textContent = panel.words[0]; p.textContent = panel.words[1]; $('resume').textContent = 'RESUME'; }
}
const ui = {
  profile: () => ({ name, s: G.pick.s, w: G.pick.w, k: NOMAD.pick }), on: (what, ...a) => { try { if (ON[what]) ON[what](...a); } catch (e) { console.error(e); } }, hud, panel,
  again() { const me = room.seats[room.seat]; if (!me) return; me.ready = !me.ready; room.setReady(me.ready); endText(); }, arena(k, from) { if (k >= 0) { room.setMap(k); return; } $('where').classList.remove('show'); if (from === 'end' && room.st === 'end' && G.mode === 'end') { showOnly('end'); endText(); } else render(); },
  geared() { $('gear').classList.remove('show'); $('who').classList.remove('show'); demoStop(); room.setGear(G.pick.s, G.pick.w); if (room.st === 'end') { showOnly('end'); endText(); } else render(); },
  leave() { room.leave(); address(''); close(true); },
};
const room = new NET.Room(ARENA.game, ui);
setInterval(() => { const k = G.pick.s + ',' + G.pick.w; if ((room.st === 'lobby' || room.st === 'end') && k !== sentKit) { sentKit = k; room.setGear(G.pick.s, G.pick.w); } }, 500);
addEventListener('keydown', e => { if (!open || screen !== 'code' || !$('net').classList.contains('show') || e.ctrlKey || e.metaKey) return; if (e.key === 'Backspace') SCREENS.code.key('<'); else if (e.key.length === 1) SCREENS.code.key(e.key.toUpperCase()); });
addEventListener('paste', e => { if (!open || screen !== 'code') return; const t = (e.clipboardData || { getData: () => '' }).getData('text'), m = /[?&]room=([A-Za-z0-9]{4})/.exec(t), c = NET.cleanCode(m ? m[1] : t.trim()); if (c) { typed = c; joinRoom(c); } });
addEventListener('pagehide', () => { if (room.st !== 'off') room.leave(true); });   // the tab is closing: say goodbye, or hand the round over
addEventListener('popstate', () => address(room.st !== 'off' ? room.code : ''));   // a round has a page of its own in the browser's list (index.html, BACK): the one before it may still carry the address of an older room, or of none
addEventListener('pageshow', e => { if (e.persisted && open) location.reload(); });   // brought back from the browser's memory with its links gone: start clean, and ?room= leads to the same seat
function close(quiet) { if (room.st !== 'off') { room.leave(); address(''); } open = false; ARENA.close(); document.body.classList.remove('online'); stripShow(); panel(false); $('net').classList.remove('show'); $('start').textContent = 'START ROUND'; $('whoGo').textContent = 'NEXT: GEAR'; $('again').textContent = 'PLAY AGAIN'; $('pause').setAttribute('aria-label', 'Pause'); if (quiet !== true) openMenu(); }
window.SandglassOnline = { room, open(code) { open = true; ARENA.open(room, ui); NET.loadPeer().catch(() => {}); $('start').textContent = 'DONE'; const c = NET.cleanCode(code); if (c) { screen = 'dial'; joinRoom(c); } else { if (code) { failWhy = 'code'; screen = 'fail'; } else screen = 'hub'; render(); } }, go };
})();
