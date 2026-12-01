/* Leafnote service worker — offline app shell + cached static assets.
 *
 * - Install: precache the "/" shell, the bundles/fonts it links and every lazy route
 *   chunk those bundles reference (re-checked after each online navigation).
 * - Navigations: network first; offline → cached page, else the cached "/" shell.
 * - Same-origin /_expo/static/**, /assets/** (incl. fonts), /icons/**, fonts:
 *   stale-while-revalidate (bundles are content-hashed, so this is safe).
 * - Never cached: /api/** and every cross-origin request (weather, geocoding) —
 *   they go straight to the network and the app handles failures itself.
 * Bump VERSION when this file's caching rules change; old caches are dropped
 * on activate.
 */
const VERSION = 'v2';
const SHELL_CACHE = `leafnote-shell-${VERSION}`;
const RUNTIME_CACHE = `leafnote-runtime-${VERSION}`;
const RUNTIME_MAX_ENTRIES = 120;
const PRECACHE = [
  '/',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

/** Lazily loaded route chunks are referenced from the entry bundle as quoted absolute paths. */
const CHUNK_RE = /["'](\/_expo\/static\/js\/web\/[^"'\s]+\.js)["']/g;

/** Shell files, then everything the "/" page needs (first visit works offline). */
async function precache() {
  const shell = await caches.open(SHELL_CACHE);
  // One failed URL must not abort the install.
  await Promise.all(PRECACHE.map((url) => shell.add(url).catch(() => undefined)));
  const page = await shell.match('/');
  if (page) await warm(await page.text());
}

/**
 * Caches the hashed bundles and fonts a page links to, plus every route chunk
 * those bundles can lazy-load (e.g. `plants-<hash>.js`) — so offline works on
 * every tab, not only the screens already opened. Runs at install and after
 * each online navigation (a new deploy ships new hashes); cached files are skipped.
 */
async function warm(html) {
  const runtime = await caches.open(RUNTIME_CACHE);
  const ensure = async (url) => {
    if (await runtime.match(url)) return;
    await runtime.add(url).catch(() => undefined);
  };
  const linked = new Set();
  for (const m of html.matchAll(/(?:src|href)="(\/(?:_expo\/static|assets)\/[^"]+)"/g)) linked.add(m[1]);
  await Promise.all([...linked].map(ensure));

  // Follow chunk references inside the bundles (breadth-first, each file once).
  let queue = [...linked].filter((u) => u.endsWith('.js'));
  const seen = new Set(queue);
  while (queue.length) {
    const found = [];
    for (const url of queue) {
      const res = await runtime.match(url);
      if (!res) continue;
      for (const m of (await res.text()).matchAll(CHUNK_RE)) {
        if (!seen.has(m[1])) {
          seen.add(m[1]);
          found.push(m[1]);
        }
      }
    }
    await Promise.all(found.map(ensure));
    queue = found;
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('leafnote-') && k !== SHELL_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isStaticAsset(url) {
  return (
    url.pathname.startsWith('/_expo/static/') ||
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    /\.(?:woff2?|ttf|otf)$/.test(url.pathname)
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // weather & other APIs: network only
  if (url.pathname.startsWith('/api/')) return; // AI endpoints: never cached

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(event, request));
    return;
  }
  if (isStaticAsset(url) || url.pathname === '/manifest.json') {
    event.respondWith(staleWhileRevalidate(event, request));
  }
});

async function networkFirstPage(event, request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') {
      const key = new URL(request.url);
      key.search = '';
      cache.put(key.href, response.clone());
      event.waitUntil(
        response
          .clone()
          .text()
          .then(warm)
          .catch(() => undefined),
      );
    }
    return response;
  } catch (err) {
    const url = new URL(request.url);
    url.search = '';
    const cached = (await cache.match(url.href)) || (await cache.match('/'));
    if (cached) return cached;
    throw err;
  }
}

async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok && response.type === 'basic') {
        cache.put(request, response.clone()).then(() => trim(cache));
      }
      return response;
    })
    .catch(() => undefined);
  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const response = await network;
  return response || Response.error();
}

async function trim(cache) {
  const keys = await cache.keys();
  const extra = keys.length - RUNTIME_MAX_ENTRIES;
  for (let i = 0; i < extra; i++) await cache.delete(keys[i]);
}

// Browser notifications shown by the app (web inbox): focus or open Leafnote.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const client = clients.find((c) => new URL(c.url).origin === self.location.origin);
      if (client) return client.focus();
      return self.clients.openWindow('/');
    }),
  );
});
