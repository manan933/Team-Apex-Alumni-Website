const CACHE_NAME = 'giet-alumni-v2.3.0';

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
  './js/storage-service.js',
  './js/auth.js',
  './giet-logo.webp',
  './icons/icon-192x192.png',
  './favicon.png'
];

const NO_SWR_HTML = ['/admin.html', '/login.html', '/signup.html', '/profile.html', '/chat.html'];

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
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/_vercel/') || url.pathname === '/sw.js') {
    return;
  }

  if (request.mode === 'navigate') {
    const isPrivateOrReload =
      request.cache === 'reload' ||
      NO_SWR_HTML.some((path) => url.pathname.endsWith(path));

    if (isPrivateOrReload) {
      event.respondWith(
        fetch(request)
          .then((networkResponse) => {
            if (
              networkResponse &&
              networkResponse.ok &&
              !NO_SWR_HTML.some((path) => url.pathname.endsWith(path))
            ) {
              const clone = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return networkResponse;
          })
          .catch(async () => {
            return (
              (!NO_SWR_HTML.some((path) => url.pathname.endsWith(path)) &&
                (await caches.match(request, { ignoreSearch: true }))) ||
              (await caches.match('./offline.html'))
            );
          })
      );
      return;
    }

    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request, { ignoreSearch: true });

      const revalidatePromise = fetch(request, { cache: 'no-cache' })
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
            cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(revalidatePromise);
        return cached;
      }

      const fresh = await revalidatePromise;
      if (fresh) return fresh;
      return (await cache.match('./offline.html')) || new Response('Offline - GIET Alumni Network', {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'text/plain' }
      });
    })());
    return;
  }

  const isCodeAsset = /\.(?:css|js|mjs|json)$/i.test(url.pathname);
  if (isCodeAsset) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);

      const revalidatePromise = fetch(request, { cache: 'no-cache' })
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
            cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(revalidatePromise);
        return cached;
      }

      const fresh = await revalidatePromise;
      return fresh || new Response('', { status: 408, statusText: 'Offline' });
    })());
    return;
  }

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
});
