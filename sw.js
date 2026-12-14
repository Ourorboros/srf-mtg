// Offline cache. The version comes from version.js, so a new release gets a fresh cache.
importScripts('./version.js');
const VERSION = 'dial-counter-' + self.APP_VERSION;
const FILES = ['./', './index.html', './version.js', './app.js', './app.css', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== VERSION + '-art').map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Network first (so updates show up), falling back to the saved copy when offline.
const ART_HOSTS = ['cards.scryfall.io', 'svgs.scryfall.io'];
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // Card art and mana symbols: keep a copy so they show offline too.
  if (ART_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.open(VERSION + '-art').then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(res => { c.put(e.request, res.clone()).catch(() => {}); return res; }))));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        const copy = res.clone();
        caches.open(VERSION).then(c => c.put(e.request, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});
