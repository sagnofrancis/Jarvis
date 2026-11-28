// Réseau d'abord ; la copie en cache ne sert que hors connexion. Les fonctions ne sont jamais mises en cache.
const CACHE = 'sasuke-v3';
const FICHIERS = ['/', '/app.js', '/style.css', '/mic-worklet.js', '/manifest.webmanifest', '/logo.svg'];
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)));
});
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((noms) => Promise.all(noms.filter((n) => n !== CACHE).map((n) => caches.delete(n))))));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !FICHIERS.includes(url.pathname)) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copie = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copie)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
