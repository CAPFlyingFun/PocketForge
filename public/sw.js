// sw.js — PocketForge service worker
// ------------------------------------------------------------
// This is what makes PocketForge open with NO signal.
//
// Strategy: "network first, but don't wait forever".
//   - With signal: grab the newest files from GitHub Pages (and save a copy).
//   - Weak/no signal: after a short wait, use the saved copy instead.
// So you always get updates when online, and never a timeout screen offline.
// ------------------------------------------------------------

// The build replaces this with the build date, so each deploy gets a fresh cache.
const VERSION = '__BUILD_VERSION__';
const CACHE = 'pocketforge-' + VERSION;

// Everything the app needs. The editor is ONE html file, so this list is tiny.
const FILES = [
  './',
  './index.html',
  './PocketForge.html',
  './manifest.webmanifest',
  './icon.svg',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
];
// 🎮 The game players an export is made from (export/exportSheet.ts), kept so Windows and Android exports work
// offline. Kept as well as they can be: one that won't download doesn't stop the app from installing.
const PLAYERS = ['./players/pf-player-windows.exe', './players/pf-player-android.apk'];

// How long to wait for the network before falling back to the saved copy.
const NETWORK_TIMEOUT_MS = 2500;

// Install: download and save all files right away.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES).then(() => Promise.all(PLAYERS.map((f) => cache.add(f).catch(() => {}))))).then(() => self.skipWaiting()),
  );
});

// Activate: delete old caches from previous builds.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('pocketforge-') && k !== CACHE && k !== CCBS_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// THE CHARACTER BUILDER'S FILES (its bodies, hair, skins, painted-garment pictures), asked for by a live
// Character Builder character from the builder's own site (same website). Kept in a cache of their own that a new
// PocketForge build does NOT clear: answered from the device at once, and fetched again in the background so a
// newer file replaces the kept one next time ("stale while revalidate").
const CCBS_CACHE = 'pocketforge-ccbs-files';
const CCBS_PATH = '/Custom-Character-Builder-System/';

// Fetch: network first with a timeout, then the cache.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // only handle our own files
  // 📦 official packs: the list and the packs always come from the network (the pack manager checks their hash,
  // and keeps what it installs in My Library); never a kept copy, never the 2.5 s fallback
  if (url.pathname.startsWith(new URL('./packs/', self.registration.scope).pathname)) return;
  if (url.pathname.startsWith(CCBS_PATH)) {
    event.respondWith((async () => {
      const cache = await caches.open(CCBS_CACHE);
      const kept = await cache.match(req);
      const network = fetch(req).then((res) => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
      // (the background fetch just runs: event.waitUntil can't be called this late, and Safari refuses the whole
      // answer if it is — the kept file never reached the page)
      if (kept) { network.catch(() => {}); return kept; }
      return (await network) || new Response('Not kept on this device yet: open it once with signal.', { status: 503 });
    })());
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);

      // Try the network, but give up after NETWORK_TIMEOUT_MS.
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => null);
      const timeout = new Promise((resolve) => setTimeout(() => resolve(null), NETWORK_TIMEOUT_MS));
      const fresh = await Promise.race([network, timeout]);
      if (fresh) return fresh;

      // Offline (or slow): use the saved copy. Page loads fall back to index.html.
      const cached = (await cache.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? await cache.match('./index.html') : null);
      if (cached) return cached;

      // Nothing saved yet — wait for the network after all.
      const late = await network;
      return late || new Response('Offline and not cached yet. Open PocketForge once with signal.', { status: 503 });
    })(),
  );
});
