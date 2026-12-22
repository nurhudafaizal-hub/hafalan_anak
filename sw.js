const CACHE = 'quran-v7';        // app shell + text; bump on every release
const AUDIO = 'audio-lokal-v1';  // bundled recitation (Al-Fatihah + Juz 'Amma); survives releases
const VAULT = 'murattal-v1';     // recitation the user saved from the surah page; never deleted here
const KEEP = [CACHE, AUDIO, VAULT];
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i).padStart(3, '0'));
const SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './fonts/amiri-quran.woff2',
  ...range(1, 114).map((s) => `./data/${s}.json`)];
const SOUND = ['001', ...range(78, 114)].flatMap((s) => [`./audio/${s}.mp3`, `./audio/husary/${s}.mp3`]);

async function addAll(cache, urls, reuse) {
  const q = urls.slice();
  const work = async () => {
    while (q.length) {
      const url = q.shift();
      try {
        if (reuse) {
          if (await cache.match(url)) continue;
          const old = await caches.match(url);   // already downloaded by an earlier version
          if (old) { await cache.put(url, old); continue; }
        }
        await cache.add(reuse ? url : new Request(url, { cache: 'no-cache' }));
      } catch (err) { if (!reuse) throw err; /* sound: fetched on demand later */ }
    }
  };
  await Promise.all([work(), work(), work(), work()]);
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil((async () => {
    await addAll(await caches.open(CACHE), SHELL, false);
    await addAll(await caches.open(AUDIO), SOUND, true);
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Safari only plays media answered with 206 when it asked for a byte range.
async function ranged(req, resp) {
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') || '');
  if (!m || req.method === 'HEAD') return resp;
  const blob = await resp.blob(), start = +m[1], end = Math.min(m[2] ? +m[2] : blob.size - 1, blob.size - 1);
  if (start >= blob.size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${blob.size}` } });
  return new Response(blob.slice(start, end + 1), { status: 206, headers: {
    'Content-Type': resp.headers.get('Content-Type') || 'audio/mpeg', 'Accept-Ranges': 'bytes',
    'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${blob.size}` } });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' && req.method !== 'HEAD') return;
  e.respondWith((async () => {
    const hit = await caches.match(req, { ignoreVary: true, ignoreMethod: true });
    if (hit) return ranged(req, hit);
    try {
      const resp = await fetch(req);
      const url = new URL(req.url), own = url.origin === location.origin;
      const font = /(^|\.)(googleapis|gstatic)\.com$/.test(url.hostname);
      if (req.method === 'GET' && (own || font) && (resp.status === 200 || resp.type === 'opaque')) {
        const copy = resp.clone();
        e.waitUntil(caches.open(url.pathname.includes('/audio/') ? AUDIO : CACHE).then((c) => c.put(req, copy)).catch(() => {}));
      }
      return resp;
    } catch (err) {
      if (req.mode === 'navigate') return (await caches.match('./index.html')) || Response.error();
      return Response.error();
    }
  })());
});
