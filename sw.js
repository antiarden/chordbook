const CACHE_NAME = 'chordbook-v14';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './css/themes.css',
  './js/app.js',
  './js/music.js',
  './js/chord-svg.js',
  './js/chordpro.js',
  './js/storage.js',
  './js/rhymes.js',
  './js/recorder.js',
  './js/staff.js',
  './js/sketch.js',
  './js/seed.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './fonts/OpenDyslexic-Regular.woff2',
  './fonts/OpenDyslexic-Italic.woff2',
  './fonts/OpenDyslexic-Bold.woff2',
  './fonts/OpenDyslexic-Bold-Italic.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-first for all same-origin files so updates & themes always apply immediately,
// while still falling back to cache cleanly when offline!
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req, { cache: 'no-store' })
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((cached) => cached || caches.match('./index.html')))
  );
});
