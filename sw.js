// Sandglass Coliseum offline cache for the polished game (68 files: the 62 of lab/next/game, the painted gear, and four nomad paintings for phones).
// One version is one set of files. The page always comes out of the same set as its scripts, so a new page can never meet old scripts. A new version is fetched while the old one plays, and takes over at the next start.
const VERSION = 'sandglass-v10';      // up by one at every delivery, whatever file changed
// CORE: without one of these it is another game (2D light, old drawings, beeps). All or nothing: if one fails, this version is not installed and the browser tries again at the next visit
const N = ['you', 'zahra', 'odo', 'kessa'], B = { glassback: ['glassback', 'atlas'], colossus: ['colossus', 'atlas'], fox: ['fox', 'atlas'], forge: ['ember', 'ember'] };
const CORE = ['index.html', 'manifest.webmanifest', 'light.js', 'bank.js', 'audio.js', 'watch.js', 'impact.js',
  'cast/gear/gear.js', ...['beasts', 'cast', 'chain', 'lean', 'lithe', 'pen', 'quill'].map(f => `cast/${f}.js`),
  ...N.flatMap(n => [`cast/${n}/nomad.js`, `cast/${n}/js/${n}.js`, `cast/${n}/js/render.js`, `cast/${n}/art/atlas.json`]), 'cast/you/js/zahra.js',
  ...Object.entries(B).flatMap(([d, [j, a]]) => [`cast/beasts/${d}/beast.js`, `cast/beasts/${d}/js/${j}.js`, `cast/beasts/${d}/js/quick.js`, `cast/beasts/${d}/js/snare.js`, `cast/beasts/${d}/art/${a}.json`])];
// ART: paintings, fonts, icons. Of each nomad the painting a phone asks for; a computer's (atlas.webp) is kept when it is first fetched, like any other file. Fetched one after the other once the core is in, never holding the install up; one that failed is asked for again at every start until it is there
const ART = ['cast/gear/gear.webp', ...N.map(n => `cast/${n}/art/atlas-half.webp`), ...Object.entries(B).map(([d, [, a]]) => `cast/beasts/${d}/art/${a}.webp`), ...N.map(n => `cast/${n}/art/face.webp`), 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'
  /* , 'fonts/fonts.css', 'fonts/lilita-one.woff2', 'fonts/nunito.woff2' : once the fonts lie beside the game (see the font finding) */];
// ONLINE: the online build has the same 62 names and three more, asked for as <name>?v=<hash> (ONLINE.v in its page). They belong to the CORE of that build: a server ignores ?v=, so an older page would otherwise be handed the newer arena.js.
// They must lie beside index.html (node build.mjs <game>/index.html <out>/index.html --base ./), or they are outside this worker's folder. Offline they are of no use: PeerJS and the meeting service need a line
const ONLINE = ['net.js', 'arena.js', 'lobby.js'].map(f => f + '?v=c231f99ea6');      // online build: ['net.js', 'arena.js', 'lobby.js'].map(f => f + '?v=6385048032')
const get = async (c, u) => { const r = await fetch(new Request(u, { cache: 'no-cache' })); if (!r.ok) throw new Error(u + ' ' + r.status); await c.put(u, r); };      // no-cache: ask the server whether it changed. An unchanged file costs one short answer, not a download
const fill = async () => { const c = await caches.open(VERSION); for (const u of ART) if (!await c.match(u)) try { await get(c, u); } catch (e) {} };

self.addEventListener('install', e => e.waitUntil((async () => { const c = await caches.open(VERSION); await Promise.all([...CORE, ...ONLINE].map(u => get(c, u))); })()));      // no skipWaiting: the round that is on keeps its own files
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('sandglass-') && k !== VERSION) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('message', e => { if (e.data === 'fill') e.waitUntil(fill()); });      // the page says so when its own figures are in

self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/lab/')) return;
  e.respondWith((async () => {
    const c = await caches.open(VERSION), hit = q.mode === 'navigate' ? await c.match('index.html') : await c.match(q, { ignoreSearch: false }); if (hit) return hit;      // the page out of the cache too: at once, also on a line that is up but dead
    const r = await fetch(q); if (r.ok && r.type === 'basic') e.waitUntil(c.put(q, r.clone())); return r;
  })());
});
