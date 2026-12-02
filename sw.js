// BoxLens service worker — makes the "offline" claim true for the app shell.
// Conservative by design:
//   • navigations: network-first (online users always see the latest deploy;
//     offline users fall back to the cached shell).
//   • hashed /assets/*: stale-while-revalidate (filenames change per deploy,
//     so cache can never serve a stale bundle long-term).
//   • everything else (API, marketing page, third-party): pass through, no cache.
// This never serves stale content to online users, so it cannot break a new
// deploy the way an aggressive cache-first SW can.
const CACHE = 'boxlens-shell-v1';
const SHELL = ['/dashboards'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never touch cross-origin

  // Navigation (HTML): network-first → cached shell on failure.
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('/dashboards')));
    return;
  }

  // Hashed build assets: stale-while-revalidate (safe — names change per build).
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          const network = fetch(req)
            .then((res) => {
              cache.put(req, res.clone());
              return res;
            })
            .catch(() => cached);
          return cached || network;
        }),
      ),
    );
    return;
  }
  // Everything else: default browser fetch (API stays live, never cached).
});
