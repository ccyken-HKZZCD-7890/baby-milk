/* Service Worker for BB成長記錄表 (改良隔離架構 v0.9 — Network-First App Shell) */
const CACHE_NAME = 'baby-tracker-shell-v0.9';
const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './growth.html',
  './styles.css',
  './core.js',
  './photo.js',
  './sync.js',
  './app.js',
  './page-record.js',
  './page-timeline.js',
  './page-history.js',
  './page-charts.js',
  './growth-db.js',
  './growth-app.js',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => (key.startsWith('baby-tracker-shell-') || key.startsWith('baby-milk-shell-')) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});
