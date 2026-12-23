const CACHE = 'frc806-v39';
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

function isBadNetworkResponse(res, pathname) {
  if (!res) return true;
  if (res.status === 0 || res.type === 'opaque') return true;
  if (res.status >= 500) return true;
  if (res.redirected && res.url && self.location && self.location.origin) {
    try {
      if (new URL(res.url).origin !== self.location.origin) return true;
    } catch (_) {
      return true;
    }
  }
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (NON_HTML_EXT_RE.test(pathname) && ct.includes('text/html')) return true;
  return false;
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

async function matchFromCache(request, isNav) {
  const c = await caches.open(CACHE).catch(() => null);
  let cached = c ? await c.match(request) : null;
  if (!cached) cached = await caches.match(request);
  if (cached) return cached;
  if (isNav) {
    if (c) {
      cached = await c.match(request, { ignoreSearch: true })
        || await c.match('/')
        || await c.match('/index.html');
      if (cached) return cached;
    }
    cached = await caches.match(request, { ignoreSearch: true })
      || await caches.match('/')
      || await caches.match('/index.html');
    if (cached) return cached;
  }
  return null;
}

function putInCache(event, pathname, res) {
  if (!isCacheableResponse(res, pathname)) return;
  const clone = res.clone();
  const isRoot = pathname === '/' || pathname === '/index.html';
  const putPromise = caches.open(CACHE).then(async c => {
    if (isRoot) {
      await c.put('/', clone.clone());
      await c.put('/index.html', clone);
    } else {
      await c.put(event.request, clone);
    }
  }).catch(() => {});
  if (event.waitUntil) event.waitUntil(putPromise);
}

async function fetchAndCacheAsset(cache, asset) {
  const fetchOpts = IMAGE_RE.test(asset) ? { cache: 'no-cache' } : { cache: 'reload' };
  const res = await fetchWithTimeout(asset, fetchOpts, 8000);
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
      const existed = await caches.has(CACHE).catch(() => false);
      const cache = await caches.open(CACHE);
      const coreResults = await Promise.allSettled(CORE_ASSETS.map(asset => fetchAndCacheAsset(cache, asset)));
      const coreFailure = coreResults.find(r => r.status === 'rejected');
      if (coreFailure) {
        if (!existed) await caches.delete(CACHE).catch(() => {});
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
  const isImage = IMAGE_RE.test(url.pathname);
  const isCode = isNav || CODE_RE.test(url.pathname) || url.pathname === '/';

  if (isImage && !isNav) {
    e.respondWith(
      matchFromCache(e.request, false).then(cached => {
        if (cached) return cached;
        return fetchWithTimeout(e.request, { cache: 'no-cache' }).then(res => {
          putInCache(e, url.pathname, res);
          return res;
        }).catch(() => offlineResponse());
      }).catch(() => offlineResponse())
    );
    return;
  }

  e.respondWith(
    fetchWithTimeout(e.request, isCode ? { cache: 'no-cache' } : undefined).then(async res => {
      if (isBadNetworkResponse(res, url.pathname)) {
        const cached = await matchFromCache(e.request, isNav).catch(() => null);
        if (cached) return cached;
        return res;
      }
      putInCache(e, url.pathname, res);
      return res;
    }).catch(() => matchFromCache(e.request, isNav).then(r => r || offlineResponse()).catch(() => offlineResponse()))
  );
});
