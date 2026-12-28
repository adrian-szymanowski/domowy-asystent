// Najpierw sieć (żeby aktualizacje docierały), a bez sieci ostatnia zapisana wersja.
const CACHE = 'domowy-asystent';
const FILES = ['./', 'style.css', 'logic.js', 'local.js', 'app.js', 'manifest.webmanifest', 'icon.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
