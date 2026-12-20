const CACHE = 'frc806-v27';
const FETCH_TIMEOUT_MS = 4000;
const CORE_ASSETS = ['/', '/styles.css', '/js/qr_code.js', '/js/qr_decode.js', '/js/app.js'];
const NON_CORE_ASSETS = [
  '/manifest.json',
  '/assets/frc806_logo.png',
  '/assets/icon-192.png',
  '/assets/icon-512.png',
  '/assets/icon-maskable-512.png',
  '/assets/rebuilt_field.png'
];
const IMAGE_RE = /\.(png|svg|ico|webp)$/i;
const CODE_RE = /\.(html|js|css|json)$/i;
const NON_HTML_EXT_RE = /\.(js|css|json|png|svg|ico|webp|woff2)$/i;

function isCacheableResponse(res, pathname) {
  if (!res || res.status !== 200 || res.type !== 'basic' || res.redirected) return false;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (NON_HTML_EXT_RE.test(pathname) && ct.includes('text/html')) return false;
  return true;
}

function offlineResponse() {
  return new Response('Offline', {
    status: 503,
    statusText: 'Offline',
    headers: { 'Content-Type': 'text/plain; charset=UTF-8' }
  });
}

function fetchWithTimeout(input, init, timeoutMs = FETCH_TIMEOUT_MS) {
  if (typeof AbortController !== 'function') return fetch(input, init);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const opts = init ? { ...init, signal: controller.signal } : { signal: controller.signal };
  return fetch(input, opts).finally(() => clearTimeout(timer));
}

async function fetchAndCacheAsset(cache, asset) {
  const fetchOpts = IMAGE_RE.test(asset) ? { cache: 'no-cache' } : { cache: 'reload' };
  const res = await fetch(asset, fetchOpts);
  if (!isCacheableResponse(res, asset)) {
    throw new Error(`Uncacheable response for ${asset} (status ${res ? res.status : 'none'})`);
  }
  if (asset === '/' || asset === '/index.html') {
    await cache.put('/', res.clone());
    await cache.put('/index.html', res);
    return;
  }
  await cache.put(asset, res);
}

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING' && typeof self.skipWaiting === 'function') {
    const p = self.skipWaiting();
    if (e.waitUntil && p && typeof p.then === 'function') e.waitUntil(p);
  }
});

self.addEventListener('install', e => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const coreResults = await Promise.allSettled(CORE_ASSETS.map(asset => fetchAndCacheAsset(cache, asset)));
      const coreFailure = coreResults.find(r => r.status === 'rejected');
      if (coreFailure) {
        await caches.delete(CACHE).catch(() => {});
        throw coreFailure.reason;
      }
      await Promise.allSettled(NON_CORE_ASSETS.map(asset => fetchAndCacheAsset(cache, asset)));
    })()
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('frc806-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (e.request.cache === 'only-if-cached' && e.request.mode !== 'same-origin') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || url.pathname === '/api' || url.pathname.startsWith('/api/') || url.pathname.startsWith('/cdn-cgi/')) return;
  const isNav = e.request.mode === 'navigate';
  const isCode = isNav || CODE_RE.test(url.pathname) || url.pathname === '/';
  const shouldRevalidate = isCode || IMAGE_RE.test(url.pathname);
  e.respondWith(
    fetchWithTimeout(e.request, shouldRevalidate ? { cache: 'no-cache' } : undefined).then(res => {
      if (isCacheableResponse(res, url.pathname)) {
        const clone = res.clone();
        const isRoot = url.pathname === '/' || url.pathname === '/index.html';
        const putPromise = caches.open(CACHE).then(async c => {
          if (isRoot) {
            await c.put('/', clone.clone());
            await c.put('/index.html', clone);
          } else {
            await c.put(e.request, clone);
          }
        }).catch(() => {});
        if (e.waitUntil) e.waitUntil(putPromise);
      }
      return res;
    }).catch(() => caches.match(e.request).then(cached => {
      if (cached) return cached;
      if (isNav) return caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('/')).then(r => r || caches.match('/index.html')).then(r => r || offlineResponse());
      return offlineResponse();
    }).catch(() => offlineResponse()))
  );
});
