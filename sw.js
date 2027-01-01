const CACHE = 'frc806-v94';
const FETCH_TIMEOUT_MS = 2000;
const CORE_ASSETS = ['/', '/styles.css', '/js/qr_code.js', '/js/qr_decode.js', '/js/app.js', '/js/config.js', '/js/analytics.js', '/js/admin.js'];
const NON_CORE_ASSETS = [
  '/manifest.json',
  '/assets/frc806_logo.png',
  '/assets/icon-192.png',
  '/assets/icon-512.png',
  '/assets/icon-maskable-512.png',
  '/assets/field.png'
];
const IMAGE_RE = /\.(png|svg|ico|webp)$/i;
const CODE_RE = /\.(html|js|css|json)$/i;
const NON_HTML_EXT_RE = /\.(js|css|json|png|svg|ico|webp|woff2)$/i;
let _fieldRevalidateInFlight = null;

function isCacheableResponse(res, pathname) {
  if (!res || res.status !== 200 || res.type !== 'basic' || res.redirected) return false;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (NON_HTML_EXT_RE.test(pathname) && ct.includes('text/html')) return false;
  if (IMAGE_RE.test(pathname) && ct && !ct.startsWith('image/')) return false;
  return true;
}

function isBadNetworkResponse(res, pathname, isNav = false) {
  if (!res) return true;
  if (isNav && res.type === 'opaqueredirect') return false;
  if (res.status === 0 || res.type === 'opaque' || res.type === 'opaqueredirect') return true;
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
  if (!isNav && IMAGE_RE.test(pathname) && ct && !ct.startsWith('image/')) return true;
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
  const matchOpts = { ignoreVary: true };
  let pathname = '';
  try {
    pathname = new URL(typeof request === 'string' ? request : request.url).pathname;
  } catch (_) {}
  let cached = c ? await c.match(request, matchOpts) : null;
  if (!cached) cached = await caches.match(request, matchOpts);
  if (cached) return cached;
  if (pathname) {
    cached = c ? await c.match(pathname, matchOpts) : null;
    if (!cached) cached = await caches.match(pathname, matchOpts);
    if (cached) return cached;
  }
  if (isNav) {
    const navOpts = { ignoreSearch: true, ignoreVary: true };
    if (c) {
      cached = await c.match(request, navOpts)
        || await c.match('/', matchOpts)
        || await c.match('/index.html', matchOpts);
      if (cached) return cached;
    }
    cached = await caches.match(request, navOpts)
      || await caches.match('/', matchOpts)
      || await caches.match('/index.html', matchOpts);
    if (cached) return cached;
  }
  return null;
}

function putInCache(event, pathname, res, attachWaitUntil = true) {
  if (!isCacheableResponse(res, pathname)) return Promise.resolve();
  const clone = res.clone();
  const isRoot = pathname === '/' || pathname === '/index.html';
  let hasSearch = false;
  try {
    hasSearch = Boolean(event?.request?.url && new URL(event.request.url).search);
  } catch (_) {}
  const cacheKey = (pathname === '/assets/field.png' || !hasSearch) ? pathname : event.request;
  const putPromise = caches.open(CACHE).then(async c => {
    if (isRoot) {
      await c.put('/', clone.clone());
      await c.put('/index.html', clone);
    } else {
      await c.put(cacheKey, clone);
    }
  }).catch(() => {});
  if (attachWaitUntil && event && typeof event.waitUntil === 'function') {
    try { event.waitUntil(putPromise); } catch (_) {}
  }
  return putPromise;
}

async function fetchValidAsset(asset) {
  const fetchOpts = IMAGE_RE.test(asset)
    ? { cache: 'no-cache', credentials: 'same-origin' }
    : { cache: 'reload', credentials: 'same-origin' };
  const res = await fetchWithTimeout(asset, fetchOpts, 8000);
  if (!isCacheableResponse(res, asset)) {
    if (res && res.body && typeof res.body.cancel === 'function') {
      res.body.cancel().catch(() => {});
    }
    throw new Error(`Uncacheable response for ${asset} (status ${res ? res.status : 'none'})`);
  }
  const buf = await res.arrayBuffer();
  const headers = new Headers(res.headers);
  headers.delete('content-encoding');
  headers.delete('content-length');
  return new Response(buf, {
    status: res.status,
    statusText: res.statusText,
    headers
  });
}

async function putAssetInCache(cache, asset, res) {
  if (asset === '/' || asset === '/index.html') {
    await cache.put('/', res.clone());
    await cache.put('/index.html', res);
    return;
  }
  await cache.put(asset, res);
}

async function fetchAndCacheAsset(cache, asset) {
  const res = await fetchValidAsset(asset);
  await putAssetInCache(cache, asset, res);
}

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING' && typeof self.skipWaiting === 'function') {
    const p = self.skipWaiting();
    if (e.waitUntil && p && typeof p.then === 'function') e.waitUntil(p);
  } else if (e.data && e.data.type === 'GET_VERSION' && e.ports && e.ports[0] && typeof e.ports[0].postMessage === 'function') {
    e.ports[0].postMessage({ version: CACHE });
  }
});

self.addEventListener('install', e => {
  e.waitUntil(
    (async () => {
      const existed = await caches.has(CACHE).catch(() => false);
      const coreResults = await Promise.allSettled(CORE_ASSETS.map(async asset => ({ asset, res: await fetchValidAsset(asset) })));
      const coreFailure = coreResults.find(r => r.status === 'rejected');
      if (coreFailure) {
        if (!existed) await caches.delete(CACHE).catch(() => {});
        throw coreFailure.reason;
      }
      const cache = await caches.open(CACHE);
      await Promise.all(coreResults.map(r => putAssetInCache(cache, r.value.asset, r.value.res)));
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
  if (
    url.origin !== self.location.origin
    || url.pathname === '/sw.js'
    || url.pathname === '/api'
    || url.pathname.startsWith('/api/')
    || url.pathname.startsWith('/cdn-cgi/')
  ) return;
  const isNav = e.request.mode === 'navigate';
  const isImage = IMAGE_RE.test(url.pathname);
  const isCode = isNav || CODE_RE.test(url.pathname) || url.pathname === '/';

  if (isImage && !isNav) {
    const isFieldImage = url.pathname === '/assets/field.png';
    let bgPromise = null;
    const cacheLookup = matchFromCache(e.request, false);
    if (isFieldImage && !(self.navigator && self.navigator.onLine === false)) {
      bgPromise = cacheLookup.then(cached => {
        if (!cached) return;
        if (_fieldRevalidateInFlight) return _fieldRevalidateInFlight;
        const headers = {};
        const cachedEtag = cached.headers ? (cached.headers.get('ETag') || '').trim() : '';
        if (cachedEtag) headers['If-None-Match'] = cachedEtag;
        const revalidateOpts = {
          cache: 'no-cache',
          credentials: 'same-origin',
          ...(Object.keys(headers).length ? { headers } : {})
        };
        const p = fetchWithTimeout('/assets/field.png', revalidateOpts).then(res => {
          if (!res || res.status !== 200 || isBadNetworkResponse(res, '/assets/field.png', false)) return;
          const nextEtag = res.headers ? (res.headers.get('ETag') || '').trim() : '';
          if (cachedEtag && nextEtag && cachedEtag === nextEtag) return;
          return putInCache(e, '/assets/field.png', res, false);
        }).catch(() => {}).finally(() => {
          if (_fieldRevalidateInFlight === p) _fieldRevalidateInFlight = null;
        });
        _fieldRevalidateInFlight = p;
        return p;
      }).catch(() => {});
      if (typeof e.waitUntil === 'function') e.waitUntil(bgPromise);
    }
    e.respondWith(
      cacheLookup.then(cached => {
        if (cached) return cached;
        const target = isFieldImage ? '/assets/field.png' : e.request;
        return fetchWithTimeout(target, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
          if (res && !isBadNetworkResponse(res, url.pathname, false)) {
            putInCache(e, url.pathname, res, true);
          }
          return res;
        }).catch(() => offlineResponse());
      }).catch(() => offlineResponse())
    );
    return;
  }

  if (isNav) {
    e.respondWith((async () => {
      if (self.navigator && self.navigator.onLine === false) {
        const offlineCached = await matchFromCache(e.request, true).catch(() => null);
        if (offlineCached) return offlineCached;
      }
      try {
        const res = await fetchWithTimeout(e.request.url, {
          credentials: 'same-origin',
          redirect: 'manual',
          cache: 'no-cache'
        });
        if (isBadNetworkResponse(res, url.pathname, true)) {
          const cached = await matchFromCache(e.request, true).catch(() => null);
          if (cached) return cached;
          return res;
        }
        putInCache(e, url.pathname, res);
        return res;
      } catch (_) {
        const cached = await matchFromCache(e.request, true).catch(() => null);
        return cached || offlineResponse();
      }
    })());
    return;
  }

  e.respondWith(
    fetchWithTimeout(e.request, isCode ? { cache: 'no-cache' } : undefined).then(async res => {
      if (isBadNetworkResponse(res, url.pathname, false)) {
        const cached = await matchFromCache(e.request, false).catch(() => null);
        if (cached) return cached;
        return res;
      }
      putInCache(e, url.pathname, res);
      return res;
    }).catch(() => matchFromCache(e.request, false).then(r => r || offlineResponse()).catch(() => offlineResponse()))
  );
});
