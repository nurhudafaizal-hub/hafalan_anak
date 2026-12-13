const CACHE = 'juzamma-v2';
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './audio/001.mp3', './audio/078.mp3', './audio/079.mp3', './audio/080.mp3', './audio/081.mp3',
  './audio/082.mp3', './audio/083.mp3', './audio/084.mp3', './audio/085.mp3', './audio/086.mp3',
  './audio/087.mp3', './audio/088.mp3', './audio/089.mp3', './audio/090.mp3', './audio/091.mp3',
  './audio/092.mp3', './audio/093.mp3', './audio/094.mp3', './audio/095.mp3', './audio/096.mp3',
  './audio/097.mp3', './audio/098.mp3', './audio/099.mp3', './audio/100.mp3', './audio/101.mp3',
  './audio/102.mp3', './audio/103.mp3', './audio/104.mp3', './audio/105.mp3', './audio/106.mp3',
  './audio/107.mp3', './audio/108.mp3', './audio/109.mp3', './audio/110.mp3', './audio/111.mp3',
  './audio/112.mp3', './audio/113.mp3', './audio/114.mp3'
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      // Cache one at a time so a single failure doesn't abort the whole install.
      for (const url of CORE) {
        try { await cache.add(url); } catch (err) { /* ignore, will fetch+cache on demand */ }
      }
    })
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

// Cache-first for everything same-origin or a known font host; network fallback,
// and whatever succeeds over the network gets stored for next time offline.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' && e.request.method !== 'HEAD') return;
  e.respondWith(
    caches.match(e.request, { ignoreVary: true, ignoreMethod: true }).then((cached) => {
      if (cached) return cached;
      return fetch(e.request).then((resp) => {
        if (resp && (resp.ok || resp.type === 'opaque')) {
          const copy = resp.clone();
          caches.open(CACHE).then((cache) => cache.put(e.request, copy)).catch(() => {});
        }
        return resp;
      }).catch(() => {
        if (e.request.mode === 'navigate') return caches.match('./index.html');
      });
    })
  );
});
