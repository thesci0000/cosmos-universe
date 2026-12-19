// Cosmos service worker: keeps the app itself available offline and fast to open.
// Notes and media are never cached here (they come live from the PC or Google Drive).
const CACHE = 'cosmos-v2';
const SHELL = ['./', 'index.html', 'app.js', 'store.js', 'graph.js', 'config.js', 'style.css', 'icon.svg', 'icon-180.png', 'manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.startsWith('/api/') || u.pathname.startsWith('/vault/') || u.hostname.endsWith('googleapis.com') || u.hostname.endsWith('google.com') || u.hostname.endsWith('googleusercontent.com')) return;
  const isLib = /unpkg\.com|esm\.sh|fonts\.(googleapis|gstatic)\.com/.test(u.hostname);
  // libraries: cache-first (versioned URLs). app files: network-first so updates show up.
  e.respondWith(isLib
    ? caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)); return r; }))
    : fetch(e.request).then((r) => { if (r.ok && u.origin === location.origin) { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request)));
});
