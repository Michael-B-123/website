const CACHE = 'frc806-v9';
const ASSETS = ['/', '/index.html', '/styles.css', '/js/app.js', '/manifest.json', '/assets/frc806_logo.png', '/assets/rebuilt_field.png'];

function isCacheableResponse(res, pathname) {
  if (!res || !res.ok || res.type !== 'basic' || res.redirected) return false;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (/\.(js|css|json|png)$/i.test(pathname) && ct.includes('text/html')) return false;
  return true;
}

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(async c => {
      await Promise.allSettled(ASSETS.map(async asset => {
        const res = await fetch(asset, { cache: 'reload' });
        if (isCacheableResponse(res, asset)) {
          await c.put(asset, res);
        }
      }));
    })
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/cdn-cgi/')) return;
  const isNav = e.request.mode === 'navigate';
  const isCode = isNav || /\.(html|js|css|json)$/i.test(url.pathname) || url.pathname === '/';
  e.respondWith(
    fetch(e.request, isCode ? { cache: 'no-cache' } : undefined).then(res => {
      if (isCacheableResponse(res, url.pathname)) {
        const clone = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, clone)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(e.request).then(cached => {
      if (cached) return cached;
      if (isNav) return caches.match('/index.html').then(r => r || caches.match('/'));
      return undefined;
    }))
  );
});
