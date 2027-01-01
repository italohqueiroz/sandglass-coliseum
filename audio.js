/* Sandglass Coliseum: the mixer, the events, the ambience, the music, and the phone rules. Needs bank.js. Draws nothing, changes nothing in the game, never uses Math.random.

   One voice at run time is a buffer source, played through one of the gains that hang on a dozen fixed lanes (7 near positions, 5 far ones). A gain is used again as soon as it has fallen silent: after the first minute hardly any is made.
   No filter and no oscillator is ever built during a round.

     steps, blows, beasts ─ near lanes ─┐
                            far lanes ─ far low-pass ─ SFX ─┐
     wind, stands, torches, sand ───────────────── AMBIENCE ─┼─ world low-pass (a blast closes it) ─┐
     lyre, gut, drums, reed, glass, pad ───────────── MUSIC ─┘                                      ├─ volume ─ limiter ─ ceiling ─ out
     blasts, stings, menu ───────────────────────────── FRONT ──────────────────────────────────────┘
*/
(function (root) {
  'use strict';
  const BAND_DB = 8;   // the band against everything else: about 9 dB under the whole mix
  const LIFT = 2;   // dB on everything, ahead of the limiter
  const FAINT = -47;   // on a phone nothing is made that would reach the ear fainter than this (LU, before LIFT): the footfall of a rival half a screen away, twenty below the music. A third of all voices were that
  const db = v => Math.pow(10, v / 20), clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const MODE = [0, 2, 3, 6, 7, 9, 10], semis = n => MODE[((n % 7) + 7) % 7] + 12 * Math.floor(n / 7), deg = n => Math.pow(2, semis(n) / 12);   // D E F G# A B C: the arena's own mode. Everything that has a pitch is in it, so a streak of jewels sits inside the music

  /* ---------- the events ----------
     lu: how loud it should be at your own feet (the measuring tool turns this into TRIM). pri: who survives when voices run out. gap: seconds before the same event may sound again. cap: how many at once.
     bus: s world, f front (never muffled). L: layers [atom, dB, rate, delay s, pitch spread in semitones, chance] */
  const E = {}, ev = (n, lu, pri, gap, cap, L, o) => { E[n] = Object.assign({ n, lu, pri, gap, cap, L, bus: 's' }, o); };
  // feet
  ev('step.sand', -35, 1, 0.09, 3, [['sand', 0, 1, 0, 2.2], ['cloth', -15, 1.2, 0.01, 2, 0.35]]);
  ev('step.stone', -35, 1, 0.09, 3, [['stone', 0, 1, 0, 2], ['sand', -11, 1.3, 0.005, 2, 0.6]]);
  ev('step.deck', -34, 1, 0.09, 3, [['plank', 0, 1.12, 0, 1.6], ['stone', -8, 0.8, 0.002, 1.6], ['chain', -17, 0.7, 0.04, 2, 0.3]]);
  ev('step.anchor', -30, 2, 0.09, 2, [['clank', 0, 1, 0, 1.2], ['thud', -4, 1, 0, 1]]);
  ev('step.cleat', -36, 1, 0.06, 2, [['studs', 0, 1, 0, 1.6]]);
  ev('jump', -29, 3, 0.05, 2, [['puff', 0, 0.85, 0, 1.4], ['cloth', -4, 1, 0.01, 1.6]]);
  ev('jump.spring', -23, 4, 0.05, 2, [['boing', 0, 1, 0, 0.8], ['puff', -6, 0.7, 0, 1]]);
  ev('jump.twin', -25, 4, 0.05, 2, [['puff', 0, 1.18, 0, 1], ['jewel', -13, 0.75, 0.02, 0.1], ['cloth', -6, 1.3, 0.02, 1]]);
  ev('jump.rope', -29, 3, 0.05, 2, [['cloth', 0, 1, 0, 1.4], ['creak', -3, 0.9, 0, 1.5]]);
  ev('jump.down', -31, 2, 0.1, 2, [['cloth', 0, 0.9, 0, 1.4], ['plank', -6, 0.7, 0, 1.2]]);   // through a tier, or letting go of a rope
  ev('land.sand', -29, 3, 0.05, 2, [['sand', 0, 0.82, 0, 1.4], ['thud', -7, 1.2, 0, 1]]);
  ev('land.stone', -28, 3, 0.05, 2, [['stone', 0, 0.88, 0, 1.4], ['thud', -5, 1.35, 0, 1]]);
  ev('land.deck', -27, 3, 0.05, 2, [['plank', 0, 0.95, 0, 1.2], ['stone', 0, 0.9, 0, 1.4], ['thud', -6, 1.2, 0, 1], ['chain', -9, 0.6, 0.03, 1.5]]);
  ev('land.heavy', -22, 5, 0.08, 2, [['thud', 0, 0.88, 0, 0.8], ['body', -5, 0.72, 0, 1], ['spray', -6, 0.9, 0.02, 1]]);
  ev('rope.grab', -28, 3, 0.1, 2, [['flop', 0, 1.6, 0, 1.4], ['creak', -2, 1, 0.02, 1.5]]);
  ev('rope.climb', -34, 1, 0.08, 2, [['sand', 0, 0.8, 0, 2], ['creak', -1, 1.1, 0, 2, 0.55]]);
  ev('rope.gecko', -30, 2, 0.05, 3, [['sucker', 0, 1, 0, 2.4]]);
  // the twelve weapons, in the air and on the shell
  ev('swing.staff', -28, 3, 0.05, 3, [['air.m', 0, 1, 0, 1.2], ['air.m', -2, 1.18, 0.085, 1.2], ['knock', -19, 0.6, 0, 1]]);   // two passes: it goes full circle
  ev('swing.daggers', -31, 2, 0.05, 3, [['air.s', 0, 0.9, 0, 1.8], ['tink', -17, 1.45, 0, 1.5, 0.5]]);
  ev('swing.hammer', -25, 4, 0.05, 2, [['air.l', 0, 1, 0, 1], ['cloth', -7, 0.7, 0, 1], ['chain', -16, 0.6, 0.06, 1]]);
  ev('swing.whip', -23, 4, 0.05, 2, [['crack', 0, 1, 0.01, 0.9], ['air.m', -8, 0.9, 0, 1]]);
  ev('swing.hook', -28, 3, 0.05, 2, [['air.m', 0, 1.1, 0, 1.2], ['chain', -3, 1, 0.03, 1.2]]);
  ev('swing.bow', -25, 3, 0.05, 2, [['twang', 0, 1, 0, 0.8], ['air.s', -5, 1.25, 0.02, 1.2]]);
  ev('swing.rang', -27, 3, 0.05, 2, [['air.m', 0, 1.25, 0, 1], ['air.s', -3, 0.8, 0.07, 1]]);
  ev('swing.mace', -28, 3, 0.05, 3, [['air.l', 0, 1.3, 0, 1], ['mercy', -15, 1, 0, 0.3]]);
  ev('swing.sickle', -28, 3, 0.05, 3, [['air.s', 0, 0.62, 0, 1.2], ['slice', -7, 0.6, 0.06, 1], ['tink', -13, 1.1, 0.07, 1]]);
  ev('swing.pick', -28, 3, 0.05, 3, [['air.m', 0, 0.9, 0, 1.2], ['tink', -13, 0.8, 0.02, 1]]);
  ev('swing.rod', -28, 3, 0.05, 3, [['spark', 0, 1.15, 0.02, 1.4], ['air.m', -2, 1.1, 0, 1]]);
  ev('swing.fan', -27, 3, 0.05, 3, [['flutter', 0, 1, 0, 1.2], ['frost', -12, 1.1, 0.05, 1]]);
  ev('hit.staff', -21, 6, 0.04, 3, [['knock', 0, 1, 0, 1.5], ['body', -2, 1, 0, 1.5], ['spray', -12, 1.1, 0.01, 1]]);
  ev('hit.daggers', -23, 5, 0.04, 3, [['slice', -1, 0.84, 0, 1.6], ['slice', -3, 1.02, 0.045, 1.6], ['body', -2, 1.75, 0, 2], ['shell', -4, 1.4, 0.045, 2]]);   // two points, two bites
  ev('hit.hammer', -17, 8, 0.04, 2, [['maul', 0, 1, 0, 1], ['body', -3, 0.7, 0, 1], ['spray', -6, 0.9, 0.015, 1]], { duck: [-4, 0.06, 0.2] });
  ev('hit.whip', -21, 6, 0.04, 3, [['body', 0, 1.3, 0, 1.4], ['cloth', -1, 1.7, 0, 1.4], ['crack', -7, 1.5, 0, 1]]);
  ev('hit.hook', -21, 6, 0.04, 3, [['chain', 0, 0.9, 0, 1.2], ['body', -1, 1.05, 0, 1.2], ['clank', -6, 1.25, 0, 1]]);
  ev('hit.bow', -21, 6, 0.04, 3, [['knock', 0, 1.4, 0, 1.4], ['body', -1, 1.35, 0, 1.4], ['twang', -14, 2.2, 0.01, 1]]);
  ev('hit.rang', -21, 6, 0.04, 3, [['knock', 0, 1.55, 0, 1.2], ['tink', -5, 0.72, 0.004, 1], ['body', -5, 1.15, 0, 1.2]]);
  ev('hit.mace', -20, 6, 0.04, 3, [['mercy', 0, 1, 0, 0.5], ['body', -2, 0.85, 0, 1.2]]);
  ev('hit.sickle', -21, 6, 0.04, 3, [['slice', 0, 0.62, 0, 1], ['tink', -7, 1.5, 0.03, 1], ['body', -6, 0.95, 0, 1.2]]);
  ev('hit.pick', -20, 6, 0.04, 3, [['tink', 0, 1, 0, 0.8], ['stone', -2, 0.9, 0, 1], ['body', -5, 1, 0, 1]]);
  ev('hit.rod', -20, 6, 0.04, 3, [['spark', 0, 1, 0, 1.6], ['body', -3, 1, 0, 1.2]]);
  ev('hit.fan', -21, 6, 0.04, 3, [['frost', 0, 1, 0, 1], ['body', -3, 1.1, 0, 1.4], ['flutter', -11, 1.4, 0, 1]]);
  ev('hit.stomp', -22, 6, 0.04, 2, [['body', 0, 0.7, 0, 1], ['shell', -5, 0.8, 0, 1]]);
  ev('hit.extra', -26, 3, 0.02, 3, [['body', 0, 1.1, 0, 2], ['shell', -4, 1, 0, 2]]);
  ev('chain', -25, 5, 0.03, 3, [['spark', 0, 1.3, 0, 2.2]]);
  ev('rang.catch', -27, 3, 0.05, 2, [['knock', 0, 1.3, 0, 1], ['cloth', -5, 1.2, 0, 1]]);
  ev('bat', -15, 9, 0.05, 2, [['clank', 0, 1.5, 0, 0.8], ['maul', -2, 1.4, 0, 0.8], ['air.m', -5, 1.2, 0.03, 1]], { duck: [-5, 0.08, 0.25] });
  // the beasts
  ev('shell', -29, 2, 0.03, 3, [['shell', 0, 1, 0, 1.6]]);
  for (const [t, a, lu, r] of [['beetle', 'glassy', -26, 1], ['imp', 'ember', -24, 1], ['golem', 'obsid', -22, 1], ['scarab', 'gilt', -22, 1]]) {
    ev('hurt.' + t, lu, 4, 0.07, 2, [[a + '.hurt', 0, r, 0.012, 1.2]]);
    ev('bite.' + t, lu + 4, 8, 0.08, 2, [[a + '.bite', 0, r, 0, 0.8], ['shell', -7, 0.9, 0.06, 1.2]]);
  }
  ev('weak', -22, 8, 0.1, 2, [['glass', 0, deg(3), 0, 0.04], ['glass', -1, deg(8), 0.11, 0.04], ['jewel', -9, deg(8) / 2, 0.115, 0.05], ['frost', -13, 1, 0.1, 3]]);   // the white ring: two notes that ask for the snare. The arena's raised fourth, then a wide leap to the ninth. Never a quick fourth upwards: that belongs to somebody else's coin
  ev('crumble', -19, 7, 0.06, 2, [['crumble', 0, 1, 0, 1], ['shell', -6, 0.75, 0, 1.4], ['spray', -10, 0.8, 0.1, 1]]);
  // snare, capture, jewels
  ev('snare', -25, 5, 0.06, 2, [['lasso', 0, 1, 0, 0.5], ['air.s', -6, 0.8, 0, 1]]);
  ev('snare.miss', -27, 4, 0.06, 2, [['flop', 0, 1, 0, 1.2], ['sand', -8, 0.8, 0.02, 1]]);
  ev('snare.strong', -23, 6, 0.1, 1, [['nope', 0, 1, 0, 0.3], ['cinch', -10, 0.8, 0, 0.5]]);
  const arp = (l, t0, dt, g) => l.map((d, i) => ['glass', (g || 0) - (i ? 1.5 : 0), deg(d), t0 + i * dt, 0.03]);
  const caps = (lo, tail, dt, ...ways) => ({ alts: ways.map(w => [['cinch', lo, 1.02, 0, 0.8], ...arp(w, 0.15, dt), ...tail]) });   // the same event may climb by another road next time
  const cap3 = [caps(-5, [['jewel', -7, 1, 0.24, 0.05]], 0.085, [0, 4], [2, 4], [2, 6], [1, 5]), caps(-5, [['jewel', -7, 1.5, 0.31, 0.05]], 0.075, [0, 4, 8], [2, 4, 8], [2, 4, 6], [0, 2, 4]), caps(-4, [['thud', -6, 1, 0.15, 0.5], ['spill', -12, 1, 0.3, 0.05]], 0.066, [0, 2, 4, 7, 8], [-3, 0, 4, 7, 9], [1, 3, 4, 7, 11])];
  ev('capture.1', -17, 9, 0.05, 2, cap3[0].alts[0], { duck: [-3, 0.3, 0.4], ...cap3[0] });
  ev('capture.2', -16, 9, 0.05, 2, cap3[1].alts[0], { duck: [-4, 0.35, 0.45], ...cap3[1] });
  ev('capture.4', -15, 10, 0.05, 2, cap3[2].alts[0], { duck: [-5, 0.45, 0.5], ...cap3[2] });
  ev('capture.6', -13.5, 11, 0.05, 1, [['cinch', -4, 1, 0, 0.5], ['horn', -7, 1.5, 0.14, 0.05], ...arp([0, 3, 4, 7, 10, 11, 14], 0.15, 0.06), ['spill', -8, 1.5, 0.4, 0.05]], { duck: [-8, 0.8, 0.6], bus: 'f' });
  ev('capture.rival', -26, 5, 0.05, 2, [['cinch', 0, 0.85, 0, 0.6], ['jewel', -5, 0.5, 0.16, 0.05], ['jewel', -6, deg(2) / 2, 0.24, 0.05]]);
  ev('bonus', -24, 7, 0.1, 1, [['tink', 0, 1.3, 0.42, 0.4], ['jewel', -2, 2, 0.45, 0.05]]);
  ev('streak', -20, 9, 0.1, 1, [['glass', 0, 1, 0.42, 0.02], ['jewel', -8, 0.5, 0.42, 0.02]]);   // the second creature in a row and every one after it: one note on top of the capture's own, a step higher each time
  ev('jewel', -22, 7, 0.028, 5, [['jewel', 0, 1, 0, 0.06], ['tap', -7, 1.2, 0, 3]]);
  ev('jewel.rival', -32, 2, 0.05, 2, [['jewel', 0, 0.5, 0, 0.1]]);
  ev('reel', -31, 2, 0.12, 2, [['chain', 0, 1.2, 0, 1.4]]);
  ev('spill', -16, 11, 0.1, 2, [['spill', 0, 1, 0.3, 0.05], ['spill', -4, 0.75, 0.37, 0.05]], { bus: 'f' });   // a third of a second after the boom and in front of the low-pass the boom closes: everything you owned, and you must hear it go
  ev('spill.few', -21, 9, 0.1, 2, [['spill', 0, 1.5, 0.3, 0.05]], { bus: 'f' });
  // bombs
  ev('bomb.tele', -27, 3, 0.2, 2, [['dive', 0, 0.8, 0.45, 0.6]]);
  ev('bomb.down', -24, 5, 0.1, 2, [['plop', -3, 1, 0, 0.7], ['clunk', 0, 1.35, 0.17, 0.6], ['knock', -2, 1.25, 0.172, 0.6]]);
  ev('bomb.get', -20, 9, 0.1, 1, [['clunk', 0, 1, 0, 0.4], ['spray', -6, 1.5, 0.07, 1]]);
  ev('bomb.get.rival', -28, 4, 0.1, 1, [['clunk', 0, 1.1, 0, 0.6]]);
  ev('bomb.wind', -19, 10, 0.12, 2, [['fuse.up', 0, 1, 0, 0.6]]);   // a rival's arm goes back, and it is meant for you or close to you. Louder than a blow: nothing costs more
  ev('bomb.throw', -22, 7, 0.05, 2, [['air.m', 0, 0.8, 0, 0.8], ['puff', -5, 0.8, 0, 1], ['clunk', -9, 1.25, 0, 0.8]]);
  ev('blast', -9.5, 12, 0.05, 2, [['boom', 0, 1, 0, 0.8], ['stones', -6, 1, 0.16, 1.2], ['spray', -10, 0.7, 0.05, 1]], { bus: 'f' });
  ev('blast.big', -8.5, 12, 0.05, 2, [['boom', 0, 0.7, 0, 0.6], ['boom', -4, 1.3, 0.07, 0.6], ['stones', -5, 0.75, 0.2, 1.2]], { bus: 'f' });
  ev('blast.far', -21, 8, 0.05, 2, [['boom.far', 0, 1, 0, 1], ['boom', -9, 0.8, 0.01, 1], ['stones', -4, 0.8, 0.25, 1.2]], { bus: 'f' });
  ev('blast.ears', -34, 6, 0.5, 1, [['ring', 0, 1, 0.03, 0.2]], { bus: 'f' });
  // being hit
  ev('hurt', -16, 11, 0.1, 1, [['body', 0, 0.78, 0, 1], ['thud', -2, 1.1, 0, 1], ['oof', -3, 1, 0.015, 0.8]], { duck: [-6, 0.1, 0.35] });
  ev('hurt.rival', -27, 4, 0.1, 2, [['body', 0, 0.9, 0, 1.4], ['oof', -2, 1, 0.015, 0.8]]);
  ev('held', -18, 9, 0.1, 1, [['clank', 0, 1.1, 0, 0.8], ['thud', -3, 0.9, 0, 0.8], ['gong', -11, 4, 0, 0.3]]);
  // gates and shoes
  ev('gate.out', -20, 8, 0.1, 2, [['gate.out', 0, 1, 0, 0.05], ['spray', -11, 1.2, 0, 2]]);
  ev('gate.in', -19, 8, 0.1, 2, [['gate.in', 0, 1, 0, 0.05], ['spray', -10, 0.9, 0, 2]]);
  ev('shoe.blink', -20, 8, 0.05, 2, [['blink', 0, 1, 0, 0.1], ['air.s', -9, 1.2, 0.02, 2]]);
  ev('shoe.ghost', -20, 8, 0.05, 1, [['veil', 0, 1, 0, 0.1], ['glass', -12, 0.5, 0.02, 0.05]]);
  ev('off.ghost', -25, 6, 0.05, 1, [['veil', 0, 1.6, 0, 0.1], ['puff', -4, 0.7, 0.1, 1]]);
  ev('shoe.dash', -19, 8, 0.05, 2, [['surge', 0, 1, 0, 1], ['cloth', -6, 0.9, 0, 1]]);
  ev('shoe.burrow', -20, 8, 0.05, 2, [['dig', 0, 1, 0, 1], ['thud', -5, 1, 0, 1]]);
  ev('off.burrow', -21, 7, 0.05, 2, [['spray', 0, 0.9, 0, 1], ['puff', -4, 0.8, 0, 1], ['dig', -7, 1.35, 0, 1]]);
  ev('shoe.swap', -19, 8, 0.05, 1, [['cross', 0, 1, 0, 0.05], ['cloth', -8, 1.2, 0.2, 2]]);
  ev('dive', -25, 6, 0.1, 1, [['dive', 0, 1.15, 0, 0.5]]);
  ev('stomp', -14, 10, 0.1, 2, [['maul', 0, 0.8, 0, 0.8], ['thud', 0, 0.8, 0, 0.8], ['spray', -1, 0.8, 0.01, 1], ['stones', -5, 1.2, 0.07, 1]], { duck: [-6, 0.08, 0.3] });
  // the clock, the ceremony
  ev('count', -21, 10, 0.2, 1, [['tick', 0, 1, 0, 0], ['glass', -7, 0.5, 0, 0]], { bus: 'f' });
  ev('go', -14, 11, 0.5, 1, [['horn', 0, 1, 0, 0], ['horn', -4, 1.5, 0.02, 0], ['doum', -3, 1, 0, 0.1], ['cheer', -12, 1, 0.1, 0.3]], { bus: 'f' });
  ev('gilded', -15, 10, 1, 1, [['horn', -3, 1.5, 0, 0], ...arp([4, 7, 10, 11, 14], 0.12, 0.09, -2), ['gilt.bite', -8, 1, 0.55, 0.1]], { bus: 'f', duck: [-7, 0.9, 0.6] });
  ev('lead.up', -19, 8, 1, 1, [['horn', -3, 1, 0.1, 0], ['horn', -2, 1.5, 0.24, 0], ['glass', -4, deg(4), 0.24, 0], ['glass', -7, deg(7), 0.33, 0]], { bus: 'f' });
  ev('lead.down', -23, 7, 1, 1, [['lyre', 0, deg(4), 0.12, 0], ['lyre', 0, deg(1), 0.3, 0], ['gut', -5, 1, 0.3, 0]], { bus: 'f' });
  ev('last', -18, 11, 0.4, 1, [['tick', 0, 1, 0, 0], ['pulse', -8, 1, 0, 0]], { bus: 'f' });
  ev('last.crack', -22, 10, 0.4, 1, [['glasscrack', 0, 1, 0.02, 1.4]], { bus: 'f' });
  ev('timeup', -12, 12, 1, 1, [['gong', 0, 1, 0, 0], ['horn', -5, 1, 0, 0], ['glasscrack', -5, 0.8, 0.02, 0], ['doum', -4, 0.9, 0, 0]], { bus: 'f' });
  const T0 = 0.95;      // the first chord lands with the results: index.html, END.still
  ev('win', -14, 12, 1, 1, [['doum', -3, 1, T0, 0], ['horn', -1, 1, T0, 0], ['horn', -4, 1.5, T0 + 0.24, 0], ['horn', -4, 2, T0 + 0.48, 0], ...arp([0, 4, 7, 9, 11, 14], T0, 0.12, -1), ['lyre', -5, 1, T0, 0], ['lyre', -6, deg(4), T0 + 0.24, 0], ['lyre', -6, 2, T0 + 0.48, 0], ['doum', -3, 1.1, T0 + 0.48, 0], ['cheer', -3, 1, T0 + 0.3, 0.2], ['cheer', -5, 0.84, T0 + 0.8, 0.2]], { bus: 'f' });
  ev('place', -17, 12, 1, 1, [['horn', -4, 1, T0, 0], ['lyre', -1, 1, T0, 0], ['lyre', -2, deg(2), T0 + 0.18, 0], ['lyre', -2, deg(4), T0 + 0.36, 0], ['glass', -7, deg(1), T0 + 0.54, 0], ['doum', -5, 1, T0, 0], ['cheer', -9, 0.95, T0 + 0.3, 0.2]], { bus: 'f' });
  ev('lose', -19, 12, 1, 1, [['lyre', 0, deg(4), T0, 0], ['lyre', -1, deg(3), T0 + 0.26, 0], ['lyre', -1, deg(1), T0 + 0.52, 0], ['lyre', 0, 1, T0 + 0.84, 0], ['gut', -2, 1, T0 + 0.84, 0], ['reed', -9, 0.5, T0 + 0.84, 0], ['ooh', -14, 0.8, T0 + 0.2, 0.2]], { bus: 'f' });
  // menu
  ev('ui.tap', -27, 6, 0.03, 2, [['tap', 0, 1, 0, 0.6]], { bus: 'f' });
  ev('ui.pick', -26, 6, 0.03, 2, [['tap', 0, 1.19, 0, 0.3], ['jewel', -11, 0.75, 0.01, 0.05]], { bus: 'f' });
  ev('ui.back', -27, 6, 0.03, 2, [['tap', 0, 0.75, 0, 0.6]], { bus: 'f' });
  ev('ui.start', -19, 9, 0.3, 1, [['tap', -2, 1, 0, 0], ['lyre', 0, 0.75, 0.02, 0], ['lyre', -1, 1, 0.055, 0], ['lyre', -1, deg(4), 0.09, 0], ['doum', -4, 1, 0.02, 0]], { bus: 'f' });
  ev('ui.pause', -24, 8, 0.1, 1, [['tick', 0, 0.75, 0, 0], ['glass', -5, 0.5, 0, 0]], { bus: 'f' });
  ev('deny', -23, 7, 0.12, 1, [['nope', 0, 1, 0, 0.3]], { bus: 'f' });
  // the stands and the night
  ev('crowd.ooh', -25, 4, 2.2, 1, [['ooh', 0, 1, 0, 0.8]], { bus: 'a' });
  ev('crowd.cheer', -24, 5, 2, 1, [['cheer', 0, 1, 0, 0.8]], { bus: 'a' });
  ev('night.bird', -39, 0, 1, 1, [['bird', 0, 1, 0, 1.5]], { bus: 'a' });
  ev('night.cricket', -44, 0, 1, 1, [['cricket', 0, 1, 0, 1]], { bus: 'a' });
  ev('night.flag', -40, 0, 1, 1, [['flag', 0, 1, 0, 2]], { bus: 'a' });
  ev('night.rope', -42, 0, 1, 1, [['creak', 0, 0.7, 0, 2]], { bus: 'a' });

  /* TRIM: dB added so that each event measures its lu. Written by tools/measure.mjs --trim, never by hand. */
  const TRIM = /*TRIM*/{"step.sand":-15.4,"step.stone":-14.9,"step.deck":-14.2,"step.anchor":-11.5,"step.cleat":-15.6,"jump":-10.8,"jump.spring":-4.5,"jump.twin":-6.8,"jump.rope":-10.7,"land.sand":-10.4,"land.stone":-9.1,"land.deck":-11,"land.heavy":-5,"rope.grab":-7.8,"rope.climb":-15.9,"rope.gecko":-8.7,"swing.staff":-9.6,"swing.daggers":-11.3,"swing.hammer":-6.9,"swing.whip":-2.9,"swing.hook":-10.1,"swing.bow":-5.1,"swing.rang":-8.4,"swing.mace":-9.6,"swing.sickle":-9.9,"swing.pick":-8.8,"swing.rod":-9.4,"swing.fan":-8.9,"hit.staff":-2.3,"hit.daggers":-5.1,"hit.hammer":-0.7,"hit.whip":-2.7,"hit.hook":-4.3,"hit.bow":-1.8,"hit.rang":-1.7,"hit.mace":-2.4,"hit.sickle":-2.9,"hit.pick":-3.2,"hit.rod":-1.6,"hit.fan":-3.3,"hit.stomp":-3.6,"hit.extra":-6.5,"chain":-4.2,"rang.catch":-6.8,"bat":3.4,"shell":-7.9,"hurt.beetle":-6.8,"bite.beetle":-4.1,"hurt.imp":-5,"bite.imp":-1.3,"hurt.golem":-3.6,"bite.golem":0.1,"hurt.scarab":-2.6,"bite.scarab":2,"weak":-4.9,"crumble":0,"snare":-7.1,"snare.miss":-7.6,"snare.strong":-3.1,"capture.1":-1.1,"capture.2":-0.7,"capture.4":-1,"capture.6":-0.9,"capture.rival":-7.7,"bonus":-7.3,"streak":-3,"jewel":-3.4,"jewel.rival":-12.7,"reel":-11.7,"spill":1.4,"spill.few":-3.1,"bomb.tele":-8.4,"bomb.down":-6.9,"bomb.get":-0.7,"bomb.get.rival":-7.9,"bomb.wind":0.1,"bomb.throw":-3.4,"blast":8,"blast.big":9.4,"blast.far":-4.5,"blast.ears":-15.4,"hurt":0,"hurt.rival":-9.1,"held":0,"gate.out":-0.6,"gate.in":-1.6,"shoe.blink":-0.2,"shoe.ghost":-1.8,"off.ghost":-8,"shoe.dash":-1.3,"shoe.burrow":-1.3,"off.burrow":-3.3,"shoe.swap":0.2,"dive":-6.3,"stomp":0.9,"count":-1.4,"go":2.8,"gilded":1,"last":1.6,"lead.up":-2.8,"lead.down":-5.4,"last.crack":-3.8,"timeup":3.1,"win":-1.6,"place":1.1,"lose":-2.7,"ui.tap":-6.7,"ui.pick":-5.7,"ui.back":-7.1,"ui.start":-4.3,"ui.pause":-5.5,"deny":-3.4,"crowd.ooh":-6.8,"crowd.cheer":-5.6,"night.bird":-19.4,"night.cricket":-25.9,"night.flag":-19.4,"night.rope":-23.5,"jump.down":-12.2}/*END*/;
  // loops: the ambience and the things that last. dB on top of the bank's common loudness
  const LOOPS = { wind: -19, wind2: -22, crowd: -24, torch: -20, sandfall: -16, fuse: -12, whirr: -13, silk: -15, under: -11 };

  /* ---------- the engine. Give it any context (a live one or an OfflineAudioContext) and it behaves the same ---------- */
  function Engine(ctx, opt) {
    opt = opt || {}; const low = opt.tier !== 'high', bufs = new Map(), X = { ctx, low, bufs, view: { x: 0, y: 0 }, key: 0, clock: null, stats: { plays: 0, voices: 0, gains: 0, faint: 0, stolen: 0, culled: 0, peak: 0 }, trace: null };
    const now = () => X.clock === null ? ctx.currentTime : X.clock;
    let sd = (opt.seed || 20777) | 0; const rnd = () => { sd ^= sd << 13; sd ^= sd >>> 17; sd ^= sd << 5; return (sd >>> 0) * 2.3283064365386963e-10; }; X.rnd = rnd;
    const G = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const LP = f => { const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = 0.5; return b; };
    const PAN = v => { if (!ctx.createStereoPanner) return G(1); const p = ctx.createStereoPanner(); p.pan.value = v; return p; };
    // ---- the desk
    const out = G(1), drive = G(db(LIFT)), vol = G(opt.volume === undefined ? 1 : opt.volume), lim = ctx.createDynamicsCompressor(), makeup = G(1), cap = ctx.createWaveShaper(), top = Math.min(18500, ctx.sampleRate * 0.45);
    lim.threshold.value = -4; lim.knee.value = 4; lim.ratio.value = 14; lim.attack.value = 0.002; lim.release.value = 0.14;
    makeup.gain.value = db(-1.5) * 0.5;                                                 // the browser's compressor adds gain of its own; taken off again here (measured). The other half is the shaper's input scale
    { const n = 2049, c = new Float32Array(n), K = 0.78, C = 0.965; for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * 2, a = Math.abs(x); c[i] = Math.sign(x) * (a < K ? a : K + (C - K) * Math.tanh((a - K) / (C - K))); } cap.curve = c; }   // straight up to 0.78, then bends, and nothing passes 0.965
    vol.connect(drive); drive.connect(lim); lim.connect(makeup); makeup.connect(cap); cap.connect(out); out.connect(opt.out || ctx.destination);
    const world = LP(top), sfx = G(1), sfxDuck = G(1), front = G(1), amb = G(1), ambDuck = G(1), mus = G(1), musDuck = G(1), musTone = LP(top), farLP = LP(1500);
    sfx.connect(sfxDuck); sfxDuck.connect(world); farLP.connect(sfx); amb.connect(ambDuck); ambDuck.connect(world); musTone.connect(musDuck); musDuck.connect(mus); { const lift = G(db(BAND_DB)); mus.connect(lift); lift.connect(world); } world.connect(vol); front.connect(vol);
    const lane = (v, to) => { const p = PAN(v); p.connect(to); return { to: p, slots: [] }; }, NEAR = [-0.8, -0.52, -0.25, 0, 0.25, 0.52, 0.8].map(v => lane(v, sfx)), FAR = [-0.85, -0.45, 0, 0.45, 0.85].map(v => lane(v, farLP));
    const FRONT = [-0.6, 0, 0.6].map(v => lane(v, front)), SEATS = [-0.7, 0, 0.7].map(v => lane(v, amb)), BAND = [-0.34, 0, 0.34].map(v => lane(v, musTone));
    // ---- stone around it all
    if (!opt.dry) {
      const send = G(low ? 0.2 : 0.3), back = G(1); sfxDuck.connect(send); front.connect(send); back.connect(world);
      if (low) {   // three single echoes off the far walls, darker than the sound. No feedback loop: a loop never falls silent, and kept the whole desk awake for a third of its cost
        const l = LP(1900); send.connect(l); for (const [t, p, k] of [[0.041, 0.6, 0.9], [0.067, -0.6, 0.75], [0.113, 0.1, 0.42]]) { const d = ctx.createDelay(0.15), g = G(k), pn = PAN(p); d.delayTime.value = t; l.connect(d); d.connect(g); g.connect(pn); pn.connect(back); }
      } else {
        const n = ctx.sampleRate * 0.85 | 0, ir = ctx.createBuffer(2, n, ctx.sampleRate), cv = ctx.createConvolver();
        for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let y = 0; for (let i = 0; i < n; i++) { const t = i / ctx.sampleRate, k = 0.55 * Math.exp(-t * 2.6) + 0.05; y += ((rnd() * 2 - 1) - y) * k; d[i] = t < 0.011 ? 0 : y * Math.exp(-t / 0.15); } for (const t of [0.017, 0.029, 0.043, 0.061]) d[(t + c * 0.0031) * ctx.sampleRate | 0] += (c ? 0.5 : 0.6) * Math.exp(-t * 14); }
        cv.buffer = ir; send.connect(cv); cv.connect(back); back.gain.value = 0.85;
      }
    }
    // ---- voices
    const V = [], state = new Map(), MAXV = opt.voices || (low ? 22 : 34);
    const st = n => { let s = state.get(n); if (!s) state.set(n, s = { last: -9, mine: -9, live: [], bag: new Map(), rate: new Map() }); return s; };
    const pick = (s, a, n) => { let b = s.bag.get(a); if (!b || !b.q.length) { const q = []; for (let i = 0; i < n; i++) q.splice(rnd() * (q.length + 1) | 0, 0, i); if (b && n > 1 && q[q.length - 1] === b.was) q.unshift(q.pop()); s.bag.set(a, b = { q, was: b ? b.was : -1 }); } return b.was = b.q.pop(); };   // every variant once before any comes back, and never the same one twice running
    const spread = (s, a, j) => { if (!j) return 1; const p = s.rate.get(a); let r = 0; for (let i = 0; i < 4; i++) { r = (rnd() * 2 - 1) * j; if (p === undefined || Math.abs(r - p) > j * 0.3) break; } s.rate.set(a, r); return Math.pow(2, r / 12); };
    // slot: a gain on a lane, the source that played through it last, until when it is taken, and whether its level was ever moved by a schedule (which must then be wiped)
    function slotOn(L) { const n = now(), a = L.slots; for (let i = 0; i < a.length; i++) { const q = a[i]; if (q.until < n) { q.s.disconnect(); if (q.auto) { q.g.gain.cancelScheduledValues(0); q.auto = false; } return q; } } const q = { g: ctx.createGain(), s: null, until: 0, auto: false }; q.g.connect(L.to); a.push(q); X.stats.gains++; return q; }
    function voice(buf, L, t, gain, rate, pri, loop) {
      const s = ctx.createBufferSource(), q = slotOn(L); s.buffer = buf; if (rate !== 1) s.playbackRate.value = rate; q.g.gain.value = gain; s.connect(q.g); if (loop) s.loop = true;
      s.start(t); q.s = s; const end = q.until = loop ? Infinity : t + buf.duration / rate; return { s, g: q.g, slot: q, end, born: t, pri, gain, shot: 0 };
    }
    function lasting(buf, dest, t, rate) { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf; s.playbackRate.value = rate; g.gain.value = 0; s.connect(g); g.connect(dest); s.loop = true; s.start(t); return { s, g }; }   // a loop has a gain and a place of its own, and lets go of both when it ends
    const fall = (v, t, r) => { v.slot.auto = true; v.g.gain.setTargetAtTime(0, t, r); const end = t + r * 6; v.s.stop(end); v.slot.until = end; };
    const kill = (v, t, r) => { v.g.gain.cancelScheduledValues(t); v.g.gain.setValueAtTime(v.gain, t); fall(v, t, r || 0.008); v.end = t; };
    const prune = (L, t) => { let k = 0; for (let i = 0; i < L.length; i++) if (L[i].end > t) L[k++] = L[i]; L.length = k; };
    const place = (x, y) => { const dx = x - X.view.x, dy = y - X.view.y, d = Math.hypot(dx, dy * 1.15); return { d, dx, g: 1 / (1 + Math.pow(d / 235, 1.7)), p: clamp(dx / 430, -1, 1) }; };
    X.place = place;
    /* o: x, y (world; leave out for "here"), g dB, rate, n (scale degree for streaks), late (seconds), notme (someone else's: a little behind yours) */
    X.play = (name, o) => {
      const e = E[name]; if (!e) return false; o = o || {}; const t = now() + (o.late || 0), s = st(name); X.stats.plays++;
      if (X.trace) X.trace.push([+t.toFixed(4), name, o]);
      const since = o.notme ? s.last : s.mine; if (t - since < e.gap && t >= since) return false;   // a rival who does the same a moment earlier does not take your own sound away
      let gain = db((TRIM[name] || 0) + (o.g || 0)), p = 0, far = false;
      if (o.x !== undefined) { const q = place(o.x, o.y); if (q.d > (e.far || 860)) { X.stats.culled++; return false; } gain *= q.g; p = q.p; far = q.d > 400; if (gain < 0.0004) { X.stats.culled++; return false; } }
      if (o.notme) gain *= 0.7; const lu = low ? e.lu + 20 * Math.log10(gain / db(TRIM[name] || 0)) : 0; if (lu < FAINT) { X.stats.faint++; return false; }
      prune(s.live, t); prune(V, t);
      const pri = e.pri - (o.notme ? 3 : 0) - (far ? 2 : 0);
      if (s.live.length && s.shots >= e.cap) { const old = s.live[0].shot; for (const v of s.live) if (v.shot === old) kill(v, t); prune(s.live, t); prune(V, t); s.shots--; }
      const key = Math.pow(2, X.key / 12), dest = e.bus === 'f' ? FRONT[p < -0.35 ? 0 : p > 0.35 ? 2 : 1] : e.bus === 'a' ? SEATS[(o.seat === undefined ? 1 : o.seat)] : far ? FAR[Math.round((p + 1) * 2)] : NEAR[Math.round((p + 1) * 3)];
      s.last = t; if (!o.notme) s.mine = t; s.shot = (s.shot || 0) + 1; let any = false; const flat = db((rnd() * 2 - 1) * (e.bus === 'f' ? 0 : 1.1));
      const L = e.alts ? e.alts[pick(s, 'way', e.alts.length)] : e.L;
      for (let i = 0; i < L.length; i++) {
        const l = L[i]; if (l[5] !== undefined && rnd() > l[5]) continue; if (low && (i > 1 && l[1] <= -13 || i > 0 && lu + l[1] < FAINT)) continue; if (far && i > 0 && l[1] <= -6) continue;
        const bs = bufs.get(l[0]); if (!bs || !bs.length) continue;
        while (V.length >= MAXV) { let w = null; for (const v of V) if (!w || v.pri < w.pri || (v.pri === w.pri && v.born < w.born)) w = v; if (!w || w.pri > pri) break; kill(w, t); prune(V, t); X.stats.stolen++; }
        if (V.length >= MAXV) { X.stats.stolen++; break; }
        const tonal = l[4] <= 0.1 && l[0] !== 'doum', v = voice(bs[pick(s, l[0], bs.length)], dest, t + l[3] + (i && l[4] > 0.2 ? rnd() * 0.005 : 0), gain * db(l[1]) * flat * (i ? db((rnd() * 2 - 1) * 1.4) : 1), l[2] * spread(s, l[0], l[4]) * (o.rate || 1) * (tonal && e.pri > 5 ? key : 1) * (o.n !== undefined && i === 0 ? deg(o.n) : 1), pri);
        v.shot = s.shot; V.push(v); s.live.push(v); any = true; X.stats.voices++;
      }
      s.shots = new Set(s.live.map(v => v.shot)).size; X.stats.peak = Math.max(X.stats.peak, V.length);
      if (any && e.duck && !o.notme) X.duck(e.duck[0], e.duck[1], e.duck[2], t);
      return any;
    };
    X.hush = names => { const t = now(); for (const n of names) { const s = state.get(n); if (!s) continue; for (const v of s.live) if (v.end > t) kill(v, t, 0.05); s.live.length = 0; } };      // what is already written down for the next seconds is let go
    X.active = () => { prune(V, now()); return V.length; };
    let dk = { to: 0, v: 0 };
    X.duck = (d, hold, rel, t) => { t = t === undefined ? now() : t; if (t < dk.to && d > dk.v) return; dk = { to: t + hold, v: d }; for (const [g, k] of [[musDuck.gain, 1], [ambDuck.gain, 0.6]]) { g.cancelScheduledValues(t); g.setTargetAtTime(db(d * k), t, 0.012); g.setTargetAtTime(1, t + hold, rel); } };
    X.blast = near => {   // near 1 at your feet, 0 at the edge of hearing: the world goes dull and comes back
      const t = now(); if (near <= 0.05) return; const w = world.frequency; w.cancelScheduledValues(t); w.setTargetAtTime(9000 * Math.pow(0.05, near), t + 0.012, 0.012); w.setTargetAtTime(top, t + 0.1 + 0.42 * near, 0.16 + 0.3 * near); X.duck(-3 - 9 * near, 0.18 + 0.35 * near, 0.3 + 0.35 * near, t); const d = sfxDuck.gain; d.cancelScheduledValues(t); d.setTargetAtTime(db(-6 * near), t, 0.01); d.setTargetAtTime(1, t + 0.16 + 0.1 * near, 0.12);   // the other blows step back for a quarter of a second: the limiter has no room for both
    };
    // ---- things that last
    const loops = new Map(); X.loops = loops;
    X.loop = (id, atom, g, rate, p, bus, tau) => {   // asked for every frame; g 0 or less lets it go
      let v = loops.get(id); const t = now(); if (!(g > 0.0002)) { if (v) { v.gain = v.gain || 0; v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, tau || 0.05); v.s.stop(t + (tau || 0.05) * 7); loops.delete(id); } return; }
      if (!v) { const bs = bufs.get(atom); if (!bs || !bs.length) return; const pn = PAN(p || 0); pn.connect(bus === 'a' ? amb : sfx); v = lasting(bs[id.charCodeAt(id.length - 1) % bs.length], pn, t, rate || 1); v.pn = pn; { const { s, g } = v; s.onended = () => { g.disconnect(); s.disconnect(); pn.disconnect(); }; } v.gain = 0; v.rate = rate || 1; v.p = p || 0; loops.set(id, v); }
      if (Math.abs(v.gain - g) > g * 0.04) { v.g.gain.setTargetAtTime(g, t, tau || 0.05); v.gain = g; } if (rate && Math.abs(rate - v.rate) > 0.01) { v.s.playbackRate.setTargetAtTime(rate, t, 0.05); v.rate = rate; }
      if (p !== undefined && v.pn.pan && Math.abs(p - v.p) > 0.03) { v.pn.pan.setTargetAtTime(p, t, 0.05); v.p = p; }
    };
    X.loopDb = LOOPS;
    X.quiet = tau => { for (const id of [...loops.keys()]) X.loop(id, '', 0, 1, 0, '', tau || 0.08); };
    // ---- levels
    X.volume = v => vol.gain.setTargetAtTime(v * v, now(), 0.02);
    X.levels = (s, m, a) => { const t = now(); sfx.gain.setTargetAtTime(s, t, 0.02); front.gain.setTargetAtTime(s, t, 0.02); mus.gain.setTargetAtTime(m, t, 0.02); amb.gain.setTargetAtTime(a, t, 0.02); };
    X.muffle = (f, tau) => { const t = now(); musTone.frequency.cancelScheduledValues(t); musTone.frequency.setTargetAtTime(Math.min(top, f), t, tau || 0.1); };
    X.tap = () => cap; X.nodes = { sfx, front, amb, mus, world, vol, lim, cap, out };
    X.add = a => { const b = a.buf || (ctx.createBuffer ? ctx.createBuffer(1, a.data.length, a.sr) : new AudioBuffer({ length: a.data.length, sampleRate: a.sr, numberOfChannels: 1 })); if (!a.buf) { if (b.copyToChannel) b.copyToChannel(a.data, 0); else b.getChannelData(0).set(a.data); } let l = bufs.get(a.name); if (!l) bufs.set(a.name, l = []); l.push(b); return b; };
    X.band = Band(X, { note, now, mus, BAND, low, rnd });
    function note(atom, ratio, t, dur, g, seat, rel, attack) {   // one note of the band
      const bs = bufs.get(atom); if (!bs || !bs.length) return; const s = st('band'), b = bs[pick(s, atom, bs.length)], loop = atom === 'pad', v = voice(b, BAND[seat], t, attack ? 0.0001 : g, ratio, 0, loop); X.stats.voices++;
      if (attack) { v.slot.auto = true; v.g.gain.setTargetAtTime(g, t, attack); } if (dur && (loop || dur < b.duration / ratio)) fall(v, t + dur, rel || 0.06);
    }
    return X;
  }

  /* ---------- the band: written for this game, played note by note so it can speed up, thin out and change key ----------
     Ten quavers to the bar, felt 3 + 2 + 2 + 3 (the old samai count; 3 + 3 + 2 + 2 over a minor bass is a famous spy's), on D with a minor third and a raised fourth. Eight bars, four families of instruments, five moods.
     The mood follows the round's clock (the briefing's table): gold, dusk, night, then tight for the last half minute, then only a heart and falling sand. */
  function Band(X, U) {
    const { note, now, rnd, low } = U;
    const CH = [[-3, 0, 2, 4, 7], [-3, 0, 2, 4, 6], [-2, 1, 3, 5, 8], [-3, 0, 2, 4, 7], [-3, -1, 1, 4, 6], [-2, 1, 3, 5, 8], [-1, 1, 3, 6, 8], [-3, 0, 1, 4, 8]], BASS = [0, 0, 0, 0, 6 - 7, 5 - 7, 6 - 7, 4 - 7];
    const PAT = [[0, -1, 2, 3, -1, 2, -1, 4, -1, 3], [0, 2, 1, 3, 2, 1, 4, 2, 3, 1], [4, 2, 3, 1, 2, 0, 3, 1, 2, 1]];
    const TUNE = [[[0, 4, -3], [4, 1, -4], [5, 5, -3]], [[0, 3, -5], [3, 2, -6], [5, 5, -7]], [[0, 3, -6], [3, 2, -4], [5, 5, -2]], [[0, 8, -3]], [[0, 3, -1], [3, 2, -2], [5, 2, -3], [7, 3, -4]], [[0, 4, -2], [4, 1, -4], [5, 5, -6]], [[0, 3, -4], [3, 2, -3], [5, 5, -1]], [[0, 5, -3], [5, 5, -6]]];
    const DR = { dusk: { d: [1, 0, 0, 0, 0, 0.8, 0.6, 0, 0, 0], t: [0, 0, 0, 0.65, 0, 0, 0, 0.7, 0, 0], k: [0, 0.25, 0, 0, 0.25, 0, 0, 0, 0.3, 0.25] }, night: { d: [1, 0, 0, 0, 0.35, 1, 0.75, 0, 0, 0.4], t: [0, 0.3, 0.45, 0.8, 0, 0, 0.35, 0.85, 0.4, 0.3], k: [0, 0.3, 0.2, 0.2, 0.3, 0, 0.2, 0.2, 0.3, 0.4] }, tight: { d: [1, 0, 0.4, 0.3, 0.4, 1, 0.85, 0.3, 0, 0.5], t: [0.3, 0.6, 0.4, 0.9, 0.6, 0.3, 0.5, 0.95, 0.6, 0.7], k: [0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.5, 0.5] } };
    const M = { on: false, mood: 'off', step: 0, next: 0, q: 0.29, want: 0.29, bar: 0, notes: 0, level: 1 }, AHEAD = 0.28;
    const ACC = [1, 0.5, 0.62, 0.85, 0.5, 0.95, 0.6, 0.88, 0.55, 0.62], BEAT = [1, 0, 0, 1, 0, 1, 0, 1, 0, 0], RUN = [0, -1, 7, 0, -1, 0, 7, 0, -1, 7];   // where the four beats fall; the last half minute's bass, in steps above the root
    M.start = (mood, late) => { M.mood = mood; M.step = 0; M.on = true; M.next = now() + (late || 0.05); M.q = M.want = mood === 'menu' ? 0.31 : 0.29; };
    M.stop = () => { M.on = false; M.mood = 'off'; };
    M.follow = left => {   // seconds left on the clock
      if (!M.on || M.mood === 'menu') return; let m = left > 120 ? 'gold' : left > 60 ? 'dusk' : left > 30 ? 'night' : left > 10 ? 'tight' : 'last';
      M.want = m === 'gold' ? 0.29 : m === 'dusk' ? 0.275 : m === 'night' ? 0.255 : 0.238 - 0.052 * clamp((30 - left) / 20, 0, 1);
      if (m === M.mood) return; if (m === 'last') { const k = Math.pow(2, X.key / 12), L = M.level; note('gut', k, M.next, 1.4, db(-14) * L, 1, 0.3); note('doum', 1, M.next, 0, db(-14) * L, 1); note('lyre', k, M.next, 0, db(-19) * L, 2); M.mood = m; X.key = 0; return; }      // one closing blow on the root: the tune ends on a beat, under the first crack of the glass
      if (M.step % 10 === 0 || M.mood === 'gold' && left > 170) { M.mood = m; X.key = m === 'tight' ? 2 : 0; }   // moods change on the bar line
    };
    M.tick = () => {
      if (!M.on || M.mood === 'last' || M.mood === 'off') return; const t = now(); if (M.next < t - 0.08) { const lost = Math.ceil((t - M.next) / M.q); M.step += lost; M.next += lost * M.q; }   // the page was busy: skip, never pile up
      while (M.next < t + AHEAD) { play(M.next); M.q += (M.want - M.q) * 0.08; M.next += M.q; M.step++; }
    };
    const hum = v => v * db((rnd() * 2 - 1) * 1.3);
    function play(t) {
      const s = M.step % 10, bar = (M.step / 10 | 0) % 8, pass = M.step / 80 | 0, m = M.mood, ky = Math.pow(2, X.key / 12), c = CH[bar], q = M.q, L = M.level, j = () => t + rnd() * 0.007, menu = m === 'menu', tight = m === 'tight', night = m === 'night', full = night || tight; M.bar = bar;
      const n = (a, d, w, g, dur, seat, rel, at) => { M.notes++; note(a, (typeof d === 'number' ? deg(d) : 1) * (a === 'doum' || a === 'tek' || a === 'ka' || a === 'shake' ? 1 : ky), w, dur, hum(db(g + (tight ? 2.5 : 0)) * L), seat, rel, at); };
      if (s === 0 && !tight) for (const d of low ? [c[1], c[3]] : [c[1], c[2], c[3]]) n('pad', d, t, menu ? -25 : full ? -27 : -24, q * 9.4, d === c[1] ? 0 : 2, 0.34, 0.3);
      if (tight ? RUN[s] >= 0 : night ? BEAT[s] : s === 0 || (m === 'dusk' && s === 5)) n('gut', BASS[bar] + (tight ? RUN[s] : 0), t, (s ? -21 : -17) + (menu ? -4 : 0), q * (s ? 1.8 : 5), 1, 0.1);
      const pt = PAT[full || m === 'dusk' ? 1 + (pass & 1) : 0], i = pt[s]; if (i >= 0 && !(menu && (s === 2 || s === 9))) n('lyre', c[i] + (tight && pass & 1 ? 7 : 0), j(), -20 + 20 * Math.log10(ACC[s]) + (menu ? -2 : 0) + (full ? -1.5 : 0), 0, i > 2 ? 2 : 0);
      if (tight && !low && s % 2) n('lyre', c[(s * 3) % 5] + 7, t + q / 2, -27, q, 2, 0.05);
      const sing = m === 'dusk' ? pass % 2 === 1 : night ? true : m === 'gold' ? pass % 3 === 1 : false;
      if (sing) for (const [a, len, d] of TUNE[bar]) if (a === s) { n('reed', d, j(), night ? -21 : -23, q * len * 0.92, 1, 0.07); if (night) n('glass', d + 7, t, -29, 0, 2); }
      if ((menu || m === 'gold') && s === 5 && bar % 2 === (pass & 1)) n('glass', [4, 1, 3, 7][bar >> 1], t, -27, 0, 2);
      if (tight && (s === 0 || s === 5)) n('glass', c[s ? 3 : 4], t, -25, 0, 2);
      const D = DR[m]; if (D) { if (D.d[s]) n('doum', null, t, -17 + 20 * Math.log10(D.d[s]), 0, 1); if (D.t[s]) n('tek', null, j(), -24 + 20 * Math.log10(D.t[s]), 0, 2); if (D.k[s] && !(low && m === 'night' && s & 1)) n('ka', null, j(), -27 + 20 * Math.log10(D.k[s]), 0, 0); if (tight) n('ka', null, t + q / 2, -30 + (s % 5 ? 0 : 3), 0, 2); }
      if (m === 'gold' ? pass > 0 && s % 2 === 0 : D) n('shake', null, j(), (BEAT[s] ? -30 : -34) + (full ? 2 : 0), 0, 0);
    }
    return M;
  }

  /* ---------- what each thing that happened sounds like: the watcher's list in, voices out ---------- */
  const CEREMONY = ['timeup', 'win', 'place', 'lose'], THROAT = [1, 1.2, 0.8, 1.38];   // You, Zahra, Odo, Kessa
  const climb = s => s < 8 ? s : [5, 7, 6, 7][(s - 8) % 4];   // an octave up the scale, then it dances on the top step. Fourteen steps ended on a bare 4.2 kHz whistle
  const TORCH = [[11, 380], [11, 680], [1189, 380], [1189, 680]];
  function Scene(X) {
    const B = X.band, P = X.play, S = { on: false, sand: 0, heat: 0, bird: 4, seen: 0 }; let mode = '';
    S.hear = (e, G) => {
      const o = { x: e.x, y: e.y === undefined ? undefined : e.y - 26 }, me = e.me; if (e.f && !me) o.notme = true; if (me) { o.x = undefined; if (e.x !== undefined && Math.abs(e.x - X.view.x) > 40) { o.x = e.x; o.y = e.y; } }
      switch (e.k) {
        case 'step': if (e.far) o.g = -9; P('step.' + e.surf, o); if (e.kind === 'anchor') P('step.anchor', o); else if (e.kind === 'run' && !e.far) P('step.cleat', o); break;
        case 'jump': P(e.kind ? 'jump.' + e.kind : 'jump', o); break;
        case 'land': { const k = clamp((e.h - 20) / 230, 0, 1); P('land.' + e.surf, Object.assign({ g: -5 + 7 * k }, o)); if (e.h > 135 || e.heavy) P('land.heavy', Object.assign({ g: -4 + 6 * k, rate: 1.12 - 0.22 * k }, o)); break; }
        case 'rope': P('rope.grab', o); break;
        case 'climb': P(e.kind === 'gecko' ? 'rope.gecko' : 'rope.climb', o); break;
        case 'swing': P('swing.' + e.w, o); break;
        case 'hit': if (e.extra) P('hit.extra', o); else { P('hit.' + e.w, o); P('shell', Object.assign({ g: -3 }, o)); } if (X.rnd() < 0.8) P('hurt.' + e.type, Object.assign({ g: -2.5 }, o)); break;   // swing, contact, shell and animal add up: together a light blow stays under a capture
        case 'chain': P('chain', o); break;
        case 'weak': if (me) P('weak', o); break;
        case 'crumble': P('crumble', o); if (!e.extra && E['hit.' + e.w]) P('hit.' + e.w, Object.assign({ g: -3 }, o)); break;
        case 'bite': P('bite.' + e.type, o); break;
        case 'hurt': if (me) P('hurt', { rate: 1 }); else P('hurt.rival', Object.assign({ rate: THROAT[e.f.look] || 1 }, o)); break;
        case 'held': P('held', o); break;
        case 'snare': P('snare', o); break;
        case 'miss': if (me) P('snare.miss', { x: e.x, y: e.y }); break;
        case 'strong': if (me) P('snare.strong', {}); break;
        case 'capture': if (me) { P('capture.' + (e.gilt ? 6 : e.n >= 4 ? 4 : e.n >= 2 ? 2 : 1), {}); if (e.bonus) P('bonus', {}); if (e.row > 1) P('streak', { rate: deg(4 + climb(e.row - 2)) }); if (e.n >= 4) { S.heat = 1; P('crowd.cheer', { g: e.gilt ? 4 : -2, late: 0.25 }); } } else { P('capture.rival', o); if (e.gilt) P('crowd.cheer', { g: -2, late: 0.2 }); } break;
        case 'jewel': if (me) { const n = climb(e.streak); P('jewel', { n }); for (let i = 1, k = e.n > 7 ? 3 : e.n > 3 ? 2 : e.n > 1 ? 1 : 0; i <= k; i++) P('jewel', { n: n + i * 2, late: 0.055 * i, g: -4 - i }); if (e.reel) P('reel', {}); } else P('jewel.rival', o); break;
        case 'spill': P(e.n > 3 ? 'spill' : 'spill.few', Object.assign({}, o, { notme: false })); break;
        case 'drop': P('bomb.tele', { x: e.x, y: e.y }); break;
        case 'bombdown': P('bomb.down', { x: e.x, y: e.y }); break;
        case 'bombget': P(me ? 'bomb.get' : 'bomb.get.rival', o); break;
        case 'wind': P('bomb.wind', { x: o.x, y: o.y }); break;
        case 'throw': P('bomb.throw', o); break;
        case 'bat': P('bat', { x: e.x, y: e.y }); break;
        case 'blast': { const q = X.place(e.x, e.y), near = clamp(1 - (q.d - 70) / 620, 0, 1); P(q.d < 520 ? e.big ? 'blast.big' : 'blast' : 'blast.far', { x: e.x, y: e.y, g: q.d < 520 ? 20 * Math.log10((1 / (1 + Math.pow(q.d / 420, 1.5))) / q.g) : 6 }); X.blast(e.hitme ? 1 : near * near * 0.8); if (e.hitme) P('blast.ears', {}); S.heat = 1; P('crowd.ooh', { g: -5 + 5 * near, late: 0.2 }); break; }   // a blast carries further than anything else
        case 'gate': if (me) { P('gate.out', {}); P('gate.in', { late: 0.11 }); } else { P('gate.out', { x: e.x0, y: e.y0, notme: true }); P('gate.in', { x: e.x, y: e.y, late: 0.11, notme: true }); } break;
        case 'shoe': P('shoe.' + e.id, o); break;
        case 'shoeoff': P('off.' + e.id, o); break;
        case 'dive': P('dive', o); break;
        case 'stomp': P('stomp', o); break;
        case 'rang': P('rang.catch', o); break;
        case 'count': P('count', { rate: 1 + (3 - e.n) * 0.0595 }); break;
        case 'go': P('go', {}); X.muffle(20000, 0.2); B.level = 1; if ((B.mood === 'menu' || !B.on) && G.time > 170) B.start('gold', 0.55); break;
        case 'last': P('last', { rate: 1 + (10 - e.n) * 0.045 }); if (e.n <= 5) P('last', { g: -5, late: 0.5, rate: 1 + (10 - e.n) * 0.045 }); if (e.n === 10 || e.n === 6 || e.n <= 3) P('last.crack', { g: (3 - Math.min(3, e.n)) * 2 }); break;
        case 'gilded': P('gilded', {}); break;
        case 'lead': P(e.up ? 'lead.up' : 'lead.down', {}); break;
        case 'round': X.hush(CEREMONY); B.stop(); X.key = 0; B.level = 1; X.muffle(20000, 0.05); S.sand = 0; break;
        case 'pause': P('ui.pause', {}); X.quiet(0.1); X.muffle(500, 0.08); B.level = 0.5; break;
        case 'resume': X.muffle(1400, 0.2); B.level = 0.6; break;
        case 'over': B.stop(); X.key = 0; X.quiet(0.25); P('timeup', {}); P(e.place === 1 ? 'win' : e.place < 4 ? 'place' : 'lose', {}); S.after = (X.clock === null ? X.ctx.currentTime : X.clock) + (e.place === 4 ? 4.9 : e.place === 1 ? 3.2 : 2.5); break;
        case 'left': X.hush(CEREMONY); B.stop(); X.quiet(0.2); break;
      }
    };
    const near2 = (list, f) => { let b = null, bd = 1e9; for (const q of list) { if (f && !f(q)) continue; const d = Math.hypot(q.x - X.view.x, q.y - X.view.y); if (d < bd) { bd = d; b = q; } } return b; };
    const hold = (id, atom, q, on, rate, extra) => { if (!on || !q) { X.loop(id, atom, 0); return; } const w = q.x === undefined ? { g: 1, p: 0 } : X.place(q.x, q.y); X.loop(id, atom, db(X.loopDb[id] + (extra || 0)) * w.g, rate || 1, w.p * 0.8, 's'); };
    /* The sound has been away (another app, a call, a locked phone, the switch) and is back. Whatever happened meanwhile was heard by nobody and is not made up for, but the band must play what the round is doing now:
       a page that is hidden gets no frames, so "paused" is first seen after coming back, while the audio is still waking up */
    S.settle = G => {
      if (G.mode !== 'play') { if (B.on && B.mood !== 'menu') { B.stop(); X.quiet(0.2); } X.key = 0; B.level = 1; X.muffle(20000, 0.1); return; }
      if (G.intro > 0 && !G.recount) { B.stop(); X.key = 0; } const hush = G.paused, count = G.intro > 0 && G.recount; if (hush) X.quiet(0.1); X.muffle(hush ? 500 : count ? 1400 : 20000, 0.1); B.level = hush ? 0.5 : count ? 0.6 : 1;
    };
    let beat = 0;
    S.frame = (G, list, dt) => {   // once per drawn frame, after the watcher
      const pl = G.player, play = G.mode === 'play', t = X.clock === null ? X.ctx.currentTime : X.clock; if (pl) { X.view.x = pl.x; X.view.y = pl.y - 26; }
      for (const e of list) S.hear(e, G);
      if (play && !G.paused) B.follow(G.intro > 0 && !G.recount ? 180 : G.time); else if (!play && !B.on && t > (S.after || 0)) { B.level = 1; X.muffle(20000, 0.1); B.start('menu'); }
      if (play && !G.paused && !(G.intro > 0) && G.time > 11 && (!B.on || B.mood === 'menu')) { B.stop(); B.start(G.time > 120 ? 'gold' : G.time > 60 ? 'dusk' : G.time > 30 ? 'night' : 'tight'); }   // sound switched on, or allowed at last, in the middle of a round
      B.tick(); if ((beat += dt) < 0.05) return; const q = beat; beat = 0; S.heat = Math.max(0, S.heat - q * 0.22);   // the slow things 15 times a second
      const live = play && !G.paused;
      hold('fuse', 'fuse', !live ? null : G.flying.length ? near2(G.flying) : pl.bomb ? {} : null, true, G.flying.length ? 1.15 : 1, G.flying.length ? 0 : -11);
      hold('whirr', 'whirr', live && G.shots.length ? near2(G.shots, s => s.kind === 'rang') : null, true, 1.1);
      hold('silk', 'silk', live && pl.shoe.id === 'glide' && !pl.grounded && !pl.onRope && pl.vy > 50 && pl.vy < 140 ? {} : null, true, 1);
      hold('under', 'under', live && pl.burrowT > 0 ? {} : null, true, 1);
      const left = play && !(G.intro > 0) ? G.time : 180, hush = G.paused ? 0.5 : 1, sw = 0.5 + 0.5 * Math.sin(t * 0.21) * Math.sin(t * 0.083 + 1), W = db(X.loopDb.wind) * hush * (play ? 1 : 0.8) * (0.65 + 0.7 * sw + (left < 60 ? 0.5 : 0));
      X.loop('wind', 'wind', W, 1, -0.3, 'a', 0.6); if (!X.low) X.loop('wind2', 'wind', db(X.loopDb.wind2) * hush * (1.3 - 0.8 * sw), 0.84, 0.45, 'a', 0.6);
      X.loop('crowd', 'crowd', play ? db(X.loopDb.crowd + 5 * S.heat + (left < 30 ? 3 : 0)) * hush : 0, 1 + 0.03 * S.heat, 0, 'a', 0.35);
      if (play && pl) { let bd = 1e9, bx = 0; for (const [x, y] of TORCH) { const d = Math.hypot(x - pl.x, (y - pl.y) * 1.1); if (d < bd) { bd = d; bx = x; } } X.loop('torch', 'torch', bd < 420 && live ? db(X.loopDb.torch) / (1 + Math.pow(bd / 110, 2)) : 0, 1, clamp((bx - pl.x) / 300, -0.8, 0.8), 'a', 0.15); } else X.loop('torch', 'torch', 0);
      X.loop('sandfall', 'sandfall', live && left < 30 && !(G.intro > 0) ? db(X.loopDb.sandfall - (left > 10 ? 14 * (left - 10) / 20 + 5 : 0)) : 0, left < 10 ? 1.06 : 0.92, 0, 'a', 0.3);
      if ((S.bird -= q) < 0) { S.bird = 5 + X.rnd() * 9; const r = X.rnd(); if (!G.paused) P(r < 0.4 ? 'night.bird' : r < 0.62 ? 'night.cricket' : r < 0.84 ? 'night.flag' : 'night.rope', { seat: X.rnd() * 3 | 0 }); }
    };
    return S;
  }

  /* ---------- the phone: one object the game talks to. It never throws, and it does nothing at all while sound is off ---------- */
  const OFTEN = /^(sand|stone|jewel|glass|body|air\.s|air\.m)$/, phoneKeeps = (n, v) => v < (OFTEN.test(n) ? 6 : 3);   // a phone keeps three variants of each atom, and all of those that come by the dozen
  function Device(opt) {
    opt = opt || {}; const D = { ctx: null, eng: null, scene: null, off: false, volume: 0.9, music: 1, state: 'waiting', log: [], bank: null, ready: 0, total: 0, bootMs: 0, fails: 0, err: null }, store = opt.store === undefined ? 'sandglass.' : opt.store, atoms = [];
    const get = (k, d) => { try { const v = localStorage.getItem(store + k); return v === null ? d : v; } catch (e) { return d; } }, put = (k, v) => { try { localStorage.setItem(store + k, v); } catch (e) {} };
    if (store) { D.off = get('quiet', '0') === '1'; D.volume = clamp(+get('volume', 0.9), 0, 1); D.music = clamp(+get('music', 1), 0, 1); }
    const phone = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches, tier = opt.tier || (phone ? 'low' : 'high'); D.tier = tier;
    const say = s => { D.state = s; D.log.push([Math.round(performance.now()), s]); if (D.log.length > 60) D.log.shift(); };
    let worker = null, t0 = 0, seenT = -1, seenAt = 0, stuck = false, wantUp = true, asleep = false;   // asleep: opened, and nobody has touched anything yet
    // the menu's sounds first, then the round's, the music and the ceremony last
    const order = n => /^(tap|tick|lyre|glass$|jewel|doum|pad|gut|nope)/.test(n) ? 0 : /^(sand$|stone$|plank|cloth|thud|puff|air|knock|body|shell|lasso|cinch|horn|wind)/.test(n) ? 1 : /^(cheer|ooh|crowd|gong|reed|glasscrack|ring|bird|cricket|flag|sandfall|gilt)/.test(n) ? 3 : 2;
    const early = a => { if (typeof AudioBuffer !== 'function') return; try { const b = new AudioBuffer({ length: a.data.length, sampleRate: a.sr, numberOfChannels: 1 }); b.copyToChannel(a.data, 0); a.buf = b; a.data = null; } catch (e) {} };   // the browser's copy is made as each atom comes in, one at a time: with all of them made at the first tap, that tap held the page up for the whole bank
    const hand = a => { a.buf = D.eng.add(a); a.data = null; };   // the raw numbers are let go as soon as the browser has its copy: one bank in memory, not two. A buffer belongs to no context, so a reopened one takes the same buffers
    function got(a) { early(a); atoms.push(a); D.ready++; if (D.eng) hand(a); if (D.ready === D.total) { D.bootMs = performance.now() - t0; say('bank ready'); if (worker) { worker.terminate(); worker = null; } } }
    function boot() {   // the bank is computed in a Worker, so the menu never stutters
      if (D.off || t0 || !root.SandBank) return; t0 = performance.now(); say('bank started'); const src = root.SandBank.code.toString(), B0 = root.SandBank.code(), list = B0.list().filter(l => tier !== 'low' || phoneKeeps(l[0], l[1])).sort((a, b) => order(a[0]) - order(b[0]) || a[1] - b[1]); D.total = list.length;
      const slow = () => { const go = () => { if (D.off) return; const t = performance.now(); while (list.length && performance.now() - t < 6) { const [n, v] = list.shift(); got(B0.render(n, v)); } if (list.length) setTimeout(go, 24); }; setTimeout(go, 400); };   // no Worker allowed here: a few milliseconds at a time
      try {
        const url = URL.createObjectURL(new Blob(['const B=(' + src + ')();onmessage=e=>{for(const [n,v] of e.data){const a=B.render(n,v);postMessage(a,[a.data.buffer]);}}'], { type: 'text/javascript' })); worker = new Worker(url);
        worker.onmessage = e => got(e.data); worker.onerror = () => { try { worker.terminate(); } catch (e) {} worker = null; if (!D.ready) slow(); }; worker.postMessage(list); setTimeout(() => URL.revokeObjectURL(url), 4000);
      } catch (e) { worker = null; slow(); }
    }
    function open() {
      const C = root.AudioContext || root.webkitAudioContext; if (!C) { say('no audio here'); return; }
      try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch (e) {}   // iPhone: obey the silent switch and leave the owner's own music playing
      try { D.ctx = new C({ latencyHint: 'interactive' }); } catch (e) { try { D.ctx = new C(); } catch (e2) { D.err = e2; say('no audio here'); return; } }
      const c = D.ctx; c.onstatechange = () => {   // suspend() and resume() take time, and a phone can be locked and unlocked in between: whatever state arrives is held against what is wanted now
        if (c !== D.ctx) return; say(c.state); if (c.state === 'running') { D.kicked = true; if (!wantUp) D.sleep(); } else if (c.state === 'suspended' && wantUp && D.woken) revive();
      };
      D.eng = Engine(c, { tier, volume: D.volume * D.volume, seed: (Date.now() & 0xffffff) | 1 }); D.eng.levels(1, D.music, 1); D.scene = Scene(D.eng); for (const a of atoms) hand(a); seenT = -1; stuck = false; D.kicked = D.woken = false; away = true; say('opened');
    }
    /* Call from any tap or key. Browsers only let sound start inside one, and an iPhone only on the lift of a finger; after a call, Siri or a locked screen the context says "interrupted", and now and then "running" while its clock stands still. */
    D.unlock = () => {
      if (D.off) return; try {
        boot(); wantUp = true; asleep = false; if (stuck && D.ctx) { say('clock stuck: reopening'); const old = D.ctx; D.ctx = null; try { old.close().catch(() => {}); } catch (e) {} } if (!D.ctx) open(); const c = D.ctx; if (!c) return;
        if (c.state !== 'running' && c.state !== 'closed') { const p = c.resume(); if (p && p.catch) p.catch(() => {}); if (!D.kicked) { const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0); } }
      } catch (e) { D.err = e; }
    };
    const revive = () => { try { const p = D.ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) {} };
    D.sleep = () => { wantUp = false; if (D.ctx && D.ctx.state === 'running') { try { D.ctx.suspend().catch(() => {}); } catch (e) {} } };
    D.wake = () => { if (D.off || !D.ctx || asleep) return; wantUp = true; D.woken = true; seenT = -1; revive(); };   // allowed without a tap on most browsers; where it is not, the next tap does it
    D.listen = target => {   // the engine's own ears: the game needs no call for any of this
      const o = { capture: true, passive: true }; for (const n of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) target.addEventListener(n, D.unlock, o);
      document.addEventListener('visibilitychange', () => document.hidden ? D.sleep() : D.wake()); root.addEventListener('pagehide', D.sleep); root.addEventListener('pageshow', D.wake);
      target.addEventListener('click', e => { const b = e.target && e.target.closest && e.target.closest('button, .tile, [role=button]'); if (!b || b.disabled || b.closest('#pad')) return; D.play(b.id === 'start' || b.id === 'again' ? 'ui.start' : /Back|leave|toMenu|Skip|Close/.test(b.id) ? 'ui.back' : b.closest('.grid') ? 'ui.pick' : 'ui.tap'); }, o);
    };
    D.live = () => !!(D.eng && D.ctx.state === 'running' && !D.off);
    D.play = (n, o) => { if (!D.live()) return false; try { return D.eng.play(n, o); } catch (e) { D.err = e; D.fails++; return false; } };
    /* Making a voice is the browser's work and takes a while on a phone, so none of it is done while the picture waits. frame() only takes down what happened; the sounds are made in a task of their own right after the picture has been handed over, one to three thousandths of a second later.
       Beats on which nothing happened do not even ask for that, but for one in four: the music is written a quarter of a second ahead, and wind, fuse and torches are led fifteen times a second */
    const heard = [], EVERY = 62; let was = 0, asked = false, round = null, beat = 0, line = null, away = true;
    D.now = !!opt.now;   // true: at once, inside frame(). For tests that run faster than the clock
    const work = () => {
      asked = false; const nowMs = beat, list = heard.splice(0), c = D.ctx; if (!D.eng || D.off || D.fails > 40 || !round) return; const dt = was ? Math.min(0.1, (nowMs - was) / 1000) : 0.016; was = nowMs;
      if (c.state !== 'running') { seenAt = nowMs; away = true; return; } const at = c.currentTime;
      if (at !== seenT) { seenT = at; seenAt = nowMs; stuck = false; } else if (nowMs - seenAt > 900 && wantUp && !document.hidden) stuck = true; if (stuck) { away = true; return; }
      D.eng.clock = at; try { if (away) { away = false; D.scene.settle(round); } D.scene.frame(round, list, dt); } catch (e) { D.err = e; D.fails++; } finally { D.eng.clock = null; }   // one look at the audio clock is enough
    };
    D.frame = (G, list, nowMs) => {
      if (!D.eng || D.off) { if (heard.length) heard.length = 0; return; } for (let i = 0; i < list.length; i++) heard.push(list[i]); if (asked || !list.length && nowMs - beat < EVERY && nowMs >= beat) return;
      round = G; beat = nowMs; if (D.now) { work(); return; } asked = true; if (!line && typeof MessageChannel === 'function') { line = new MessageChannel(); line.port1.onmessage = work; } if (line) line.port2.postMessage(0); else setTimeout(work, 0);
    };
    D.setVolume = v => { D.volume = clamp(v, 0, 1); put('volume', D.volume); if (D.eng) D.eng.volume(D.volume); };
    D.setMusic = v => { D.music = clamp(v, 0, 1); put('music', D.music); if (D.eng) D.eng.levels(1, D.music, 1); };
    D.setOff = off => {   // off means off: no context, no worker, no buffers
      D.off = !!off; put('quiet', off ? '1' : '0'); if (!off) { if (D.ready < D.total) t0 = 0; boot(); return; }
      if (worker) { worker.terminate(); worker = null; } if (D.ctx) { try { D.ctx.close().catch(() => {}); } catch (e) {} } D.ctx = D.eng = D.scene = null; atoms.length = 0; D.ready = D.total = 0; t0 = 0; D.kicked = false; say('off');
    };
    D.stop = () => { D.off = true; if (worker) { worker.terminate(); worker = null; } if (D.ctx) { try { D.ctx.close().catch(() => {}); } catch (e) {} } D.ctx = D.eng = D.scene = null; atoms.length = 0; D.ready = D.total = 0; say('stopped'); };   // for good, without touching what the player has chosen: something went wrong and the old beeps take over
    D.memory = () => atoms.reduce((n, a) => n + (a.buf ? a.buf.length : a.data.length) * 4 + (a.buf && a.data ? a.data.length * 4 : 0), 0);
    D.prepare = () => { if (!D.off && !D.ctx && !document.hidden) { asleep = true; wantUp = false; open(); } };   // opened before any tap it only sleeps; the tap wakes it
    D.boot = boot; if (opt.listen !== false && typeof document !== 'undefined') D.listen(root); if (opt.boot !== false) setTimeout(boot, opt.delay === undefined ? 300 : opt.delay);
    return D;
  }
  root.SandSound = { create: Device, Engine, Scene, EVENTS: E, TRIM, LIFT, phoneKeeps, deg, db };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SandSound;
})(typeof window !== 'undefined' ? window : globalThis);
