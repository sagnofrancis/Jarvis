// Réseau d'abord ; la copie en cache ne sert que hors connexion. Les fonctions ne sont jamais mises en cache.
const CACHE = 'jarvis-v1.1';
const FICHIERS = ['/', '/app.js', '/style.css', '/mic-worklet.js', '/manifest.webmanifest',
  '/img/web.svg', '/img/reseaux.svg', '/img/messages.svg', '/img/taches.svg'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS))));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !FICHIERS.includes(url.pathname)) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copie = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copie)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
