// Service worker: cache app shell agar PWA bisa dibuka offline (database lead tersimpan lokal di IndexedDB).
const VERSION = 'upscale-leads-v1.5.0';
const SHELL = [
  '/styles.css', '/js/app.js', '/js/db.js', '/js/regions.js',
  '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/logo.svg', '/icons/favicon-32.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/')) return; // API selalu ke jaringan
  if (url.origin === location.origin) {
    // Network-first untuk shell agar update cepat masuk, fallback ke cache saat offline.
    e.respondWith(
      fetch(e.request).then((res) => {
        // Jangan cache redirect ke /login atau respons gagal (halaman dilindungi login)
        if (res.ok && res.type === 'basic' && !res.redirected && !url.pathname.startsWith('/login')) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(e.request, copy));
        }
        return res;
      }).catch(() => caches.match(e.request).then((r) => r || (e.request.mode === 'navigate' ? caches.match('/') : undefined)))
    );
  } else if (/fonts\.(googleapis|gstatic)\.com/.test(url.host)) {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(e.request, copy));
      return res;
    })));
  }
});
