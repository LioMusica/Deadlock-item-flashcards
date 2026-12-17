/* Deadlock Flashcards - offline worker.
   1) Precaches the app shell so the app opens with no connection.
   2) Caches item icons (any host the app downloads from) the first time they are fetched,
      then serves them from the cache forever. */
const SHELL = 'dlf-shell-v2';
const ASSETS = 'dlf-assets-v1';
const SHELL_FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const ASSET_HOSTS = ['assets.deadlock-api.com', 'assets-bucket.deadlock-api.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keep = [SHELL, ASSETS];
    for (const k of await caches.keys()) if (!keep.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // App pages: cache first, refresh in the background when online.
  if (url.origin === self.location.origin) {
    e.respondWith((async () => {
      const cache = await caches.open(SHELL);
      const hit = await cache.match(req, { ignoreSearch: true }) ||
                  (req.mode === 'navigate' ? await cache.match('./index.html') : null);
      const refresh = fetch(req).then((res) => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => null);
      if (hit) { e.waitUntil(refresh); return hit; }
      return (await refresh) || new Response('Offline', { status: 503 });
    })());
    return;
  }

  // Item icons / images: cache first (opaque responses are fine for <img>).
  if (ASSET_HOSTS.includes(url.hostname) && !url.pathname.startsWith('/v2/')) {
    e.respondWith((async () => {
      const cache = await caches.open(ASSETS);
      const hit = await cache.match(req.url);
      if (hit) return hit;
      const res = await fetch(req);
      if (res && (res.ok || res.type === 'opaque')) cache.put(req.url, res.clone());
      return res;
    })());
  }
});
