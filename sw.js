/* GitHub Pages-compatible offline shell. Cache version changes with each release. */
const CACHE = 'committee-food-pages-2-1-1';
const CORE = [
  './', './index.html', './styles.css', './app.js', './manifest.json',
  './assets/icon.svg', './assets/icon-192.png', './assets/icon-512.png',
  './assets/icon-1024.png', './assets/officers.json', './assets/demo-data-v2.json'
];
const NETWORK_FIRST = /\.(?:html|js|css|json|webmanifest|manifest)(?:\?|$)/i;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith('food-committee-') && key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (NETWORK_FIRST.test(new URL(request.url).pathname)) {
    event.respondWith(fetch(request).then(response => {
      if (response && response.ok) caches.open(CACHE).then(cache => cache.put(request, response.clone()));
      return response;
    }).catch(() => caches.match(request).then(cached => cached || caches.match('./index.html'))));
    return;
  }
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response && response.ok) caches.open(CACHE).then(cache => cache.put(request, response.clone()));
    return response;
  }).catch(() => caches.match('./index.html'))));
});