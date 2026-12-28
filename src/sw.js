// This service worker keeps the whole app on the device, so it opens without a connection. The
// build fills in the two constants (see vite.config.ts), so every new version of the app also
// changes this file. That is how the browser notices the new version.
const VERSION = '__VERSION__';
// Maps each file of the app to its hash. The page itself is './'.
const FILES = __FILES__;

// Other sites on the same origin share the cache storage, so the names need a prefix.
const PREFIX = 'chordreps-';
const CACHE = PREFIX + VERSION;

// Installing only succeeds when every file arrived and has the right content. Until then the
// previous version stays in use.
self.addEventListener('install', (e) => {
  const requests = Object.entries(FILES).map(
    ([url, integrity]) => new Request(url, { cache: 'reload', integrity }),
  );
  const install = async () => {
    try {
      await (await caches.open(CACHE)).addAll(requests);
    } catch (error) {
      await caches.delete(CACHE);
      throw error;
    }
    await self.skipWaiting();
  };
  e.waitUntil(install());
});

// The version before this one is kept, because an open page may still need its files.
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((names) => {
      const old = names.filter((n) => n.startsWith(PREFIX) && n !== CACHE);
      return Promise.all(old.slice(0, -1).map((n) => caches.delete(n)));
    }),
  );
});

async function respond(request, url) {
  const cache = await caches.open(CACHE);
  return (await cache.match(url)) ?? (await caches.match(url)) ?? fetch(request);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  const scope = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || url.origin !== scope.origin) return;
  if (!url.pathname.startsWith(scope.pathname)) return;
  const path = url.pathname === `${scope.pathname}index.html` ? scope.pathname : url.pathname;
  e.respondWith(respond(e.request, scope.origin + path));
});
