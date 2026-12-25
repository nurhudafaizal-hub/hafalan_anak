const CACHE = 'quran-v25';        // app shell + text; bump on every release
const AUDIO = 'audio-lokal-v1';  // bundled recitation (Al-Fatihah + Juz 'Amma); survives releases
const VAULT = 'murattal-v1';     // recitation the user saved from the surah page; never deleted here
const TAFSIR = 'tafsir-v1';      // about 2 MB of text; bump only when the tafsir itself changes
const STORY = 'cerita-simpan-v1'; // narration the user downloaded; the page reads and writes it itself, never deleted here
const KEEP = [CACHE, AUDIO, VAULT, TAFSIR, STORY];
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i).padStart(3, '0'));
const SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './fonts/amiri-quran.woff2',
  ...range(1, 114).flatMap((s) => [`./data/${s}.json`, `./tajwid/${s}.json`])];
const SOUND = ['001', ...range(78, 114)].flatMap((s) => [`./audio/${s}.mp3`, `./audio/husary/${s}.mp3`]);
const NOTES = range(1, 114).map((s) => `./tafsir/${s}.json`);

async function each(urls, fn) {
  const q = urls.slice(), work = async () => { while (q.length) await fn(q.shift()); };
  await Promise.all([work(), work(), work(), work()]);
}

// Install only the shell and text (about 3 MB), so an update shows up quickly even on a slow connection.
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil((async () => {
    const shell = await caches.open(CACHE), audio = await caches.open(AUDIO);
    await each(SHELL, async (u) => { if (!await shell.match(u)) await shell.add(new Request(u, { cache: 'no-cache' })); });
    // Keep recitation that an earlier version already downloaded.
    await each(SOUND, async (u) => {
      if (await audio.match(u)) return;
      const old = await caches.match(u);
      if (old) await audio.put(u, old).catch(() => {});
    });
  })());
});

// The page asks for the tafsir and bundled recitation once it is open; an interrupted download resumes next time.
let filling = null;
self.addEventListener('message', (e) => {
  if (e.data !== 'sound') return;
  const fill = (name, urls) => caches.open(name)
    .then((c) => each(urls, async (u) => { if (!await c.match(u)) await c.add(u).catch(() => {}); }));
  filling = filling || fill(TAFSIR, NOTES).then(() => fill(AUDIO, SOUND))
    .finally(() => { filling = null; });
  e.waitUntil(filling);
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
  if (/\/(cerita|hafalan_suara)\//.test(new URL(req.url).pathname)) return;   // narration: from the network; the page keeps what the user downloads
  e.respondWith((async () => {
    const hit = await caches.match(req, { ignoreVary: true, ignoreMethod: true });
    if (hit) return ranged(req, hit);
    try {
      const resp = await fetch(req);
      const url = new URL(req.url), own = url.origin === location.origin;
      const font = /(^|\.)(googleapis|gstatic)\.com$/.test(url.hostname);
      if (req.method === 'GET' && (own || font) && (resp.status === 200 || resp.type === 'opaque')) {
        const copy = resp.clone();
        e.waitUntil(caches.open(url.pathname.includes('/audio/') ? AUDIO : url.pathname.includes('/tafsir/') ? TAFSIR : CACHE).then((c) => c.put(req, copy)).catch(() => {}));
      }
      return resp;
    } catch (err) {
      if (req.mode === 'navigate') return (await caches.match('./index.html')) || Response.error();
      return Response.error();
    }
  })());
});
