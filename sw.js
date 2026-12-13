const CACHE = 'juzamma-v3';
const SURAHS = ['001','078','079','080','081','082','083','084','085','086','087','088','089','090',
  '091','092','093','094','095','096','097','098','099','100','101','102','103','104','105','106',
  '107','108','109','110','111','112','113','114'];
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  ...SURAHS.map(s => `./audio/${s}.mp3`),
  ...SURAHS.map(s => `./audio/husary/${s}.mp3`)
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
