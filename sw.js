/**
 * ==========================================================================
 * GIET UNIVERSITY ALUMNI NETWORK — SERVICE WORKER
 * Cache-First / Stale-While-Revalidate + Network-First Navigation Strategy
 * Full Offline Support & Progressive Web App Experience
 * ==========================================================================
 */

const CACHE_NAME = 'giet-alumni-v2.2.1';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './directory.html',
  './events.html',
  './videos.html',
  './news.html',
  './donate.html',
  './offline.html',
  './manifest.json',
  './css/tokens.css',
  './css/base.css',
  './css/components.css',
  './js/nav.js',
  './js/pwa.js',
  './giet-logo.webp',
  './icons/icon-192x192.png',
  './favicon.png'
];

const NO_SWR_HTML = ['/admin.html', '/login.html', '/signup.html', '/profile.html', '/chat.html'];

/**
 * Service Worker Installation — batched precache to avoid saturating HTTP/1.1 sockets
 */
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const chunkSize = 4;
    for (let i = 0; i < PRECACHE_ASSETS.length; i += chunkSize) {
      const chunk = PRECACHE_ASSETS.slice(i, i + chunkSize);
      await Promise.allSettled(
        chunk.map((url) =>
          cache.add(url).catch((err) => {
            console.warn(`[PWA SW] Precache warning for ${url}:`, err);
          })
        )
      );
    }
    await self.skipWaiting();
  })());
});

/**
 * Service Worker Activation & Old Cache Pruning
 */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    }).then(() => self.clients.claim())
  );
});

/**
 * Service Worker Fetch Interception
 */
self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET' || !request.url.startsWith('http')) {
    return;
  }
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/_vercel/')) {
    return;
  }

  // 1. Navigation Requests (HTML Pages)
  if (request.mode === 'navigate') {
    const isPrivateOrReload =
      request.cache === 'reload' ||
      NO_SWR_HTML.some((path) => url.pathname.endsWith(path));

    if (isPrivateOrReload) {
      event.respondWith(
        fetch(request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.ok) {
              const clone = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return networkResponse;
          })
          .catch(async () => {
            return (await caches.match(request)) || (await caches.match('./offline.html'));
          })
      );
      return;
    }

    // Network-First for HTML navigations so UI updates appear immediately, falling back to cache offline
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const networkResponse = await fetch(request.url, { cache: 'no-cache' });
        if (networkResponse && networkResponse.ok) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch {
        const cached = await cache.match(request, { ignoreSearch: true });
        return cached || (await cache.match('./offline.html')) || new Response('Offline - GIET Alumni Network', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/plain' }
        });
      }
    })());
    return;
  }

  // 2a. Same-Origin Stylesheets, Scripts & Data JSON: Network-First (revalidates against HTTP cache)
  const isCodeAsset = /\.(?:css|js|mjs|json)$/i.test(url.pathname);
  if (isCodeAsset) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const networkResponse = await fetch(request.url, { cache: 'no-cache' });
        if (networkResponse && networkResponse.ok) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch {
        return (await cache.match(request)) || new Response('', { status: 408, statusText: 'Offline' });
      }
    })());
    return;
  }

  // 2b. Same-Origin Media & Font Assets: Cache-First for instant rendering
  const isStaticAsset =
    /\.(?:woff2?|ttf|png|webp|jpe?g|svg|ico)$/i.test(url.pathname);

  if (isStaticAsset) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;

      try {
        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.ok) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch {
        return new Response('', { status: 408, statusText: 'Offline' });
      }
    })());
    return;
  }

  // 3. Document prefetches (<link rel="prefetch" as="document">)
  if (url.pathname.endsWith('.html') || url.pathname.endsWith('/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.ok) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch {
        return (await cache.match(request)) || new Response('', { status: 408, statusText: 'Offline' });
      }
    })());
    return;
  }
});
