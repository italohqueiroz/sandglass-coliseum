// Sandglass Coliseum offline cache. Bump VERSION whenever the game files change.
const VERSION = 'sandglass-v9';
const SHELL = ['./', 'index.html', 'manifest.webmanifest',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Lilita+One&family=Nunito:wght@700;800;900&display=swap';

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await c.addAll(SHELL);
    // Fonts are a nicety: never let them block the install.
    try { await c.add(new Request(FONT_CSS, { mode: 'cors' })); } catch (_) {}
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const fonts = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (url.origin !== location.origin && !fonts) return;
  if (url.pathname.includes('/lab/')) return;  // test pages always load fresh

  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const put = (res) => { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res; };
    if (req.mode === 'navigate') {
      // Page: fresh copy when online, saved copy when not.
      try { return put(await fetch(req)); }
      catch (_) { return (await cache.match(req)) || (await cache.match('./')) || Response.error(); }
    }
    const hit = await cache.match(req);
    if (hit) return hit;
    try { return put(await fetch(req)); } catch (_) { return Response.error(); }
  })());
});
