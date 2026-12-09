const CACHE = 'frc806-v4';
const ASSETS = ['/', '/index.html', '/styles.css', '/js/app.js', '/manifest.json', '/assets/frc806_logo.png', '/assets/rebuilt_field.png'];
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/cdn-cgi/')) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
