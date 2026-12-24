const APP_VERSION = '2026.12.24.003';
const CACHE_NAME = 'engicore-pwa-' + APP_VERSION;
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './privacy.html',
  './engicore_app_192.png',
  './engicore_app_512.png',
  './engicore_app_maskable_512.png'
];

self.addEventListener('install', (event) => {
  // Do NOT call skipWaiting() automatically — wait until user clicks "Update Now"
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        ASSETS.map((asset) =>
          fetch(asset, { cache: 'reload' })
            .then((res) => (res && res.ok ? cache.put(asset, res) : null))
            .catch(() => null)
        )
      )
    )
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data.type === 'GET_VERSION_INFO' && event.ports && event.ports[0]) {
    event.ports[0].postMessage({ version: APP_VERSION, cacheName: CACHE_NAME });
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/__/')) return;

  // Always check version.json live so user can see new version & changelog without updating
  if (url.pathname.endsWith('/version.json') || url.pathname === '/version.json') {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' }).catch(() =>
        new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } })
      )
    );
    return;
  }

  // STRICT CACHE-FIRST for HTML navigation & pinned app assets:
  // Reloading NEVER pulls a newer version until user clicks "Update Now" and this SW is replaced.
  if (event.request.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('/index.html')) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match('./index.html', { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          return cache.match('./', { ignoreSearch: true }).then((rootCached) => {
            if (rootCached) return rootCached;
            return fetch(event.request).then((res) => {
              if (res && res.ok) cache.put('./index.html', res.clone()).catch(() => {});
              return res;
            });
          });
        })
      )
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(event.request, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((res) => {
          if (res && res.ok) cache.put(event.request, res.clone()).catch(() => {});
          return res;
        });
      })
    )
  );
});
