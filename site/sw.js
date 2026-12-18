// CodeForge service worker
//  • Offline support: the app shell and course content are precached; language runtimes are cached
//    the first time they are downloaded (or via Settings → "Download runtimes for offline use").
//  • Cross-origin isolation: GitHub Pages cannot set custom headers, so this worker adds
//    COOP/COEP headers to same-origin responses. That enables SharedArrayBuffer, which CodeForge uses
//    to pause a running program while the learner types console input, and to interrupt Python loops.
const VERSION = '__BUILD_ID__';
const SHELL = `codeforge-shell-${VERSION}`;
const RUNTIME = `codeforge-runtime-${VERSION}`;
const RUNTIME_ROOT = new URL('runtime/', self.registration.scope).href;

async function precacheShell() {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch('precache-manifest.json', { cache: 'no-store' });
    const files = await res.json();
    // Cache in small batches so a single failure doesn't abort the install.
    for (let i = 0; i < files.length; i += 20) {
      await Promise.all(files.slice(i, i + 20).map((f) => cache.add(new Request(f, { cache: 'reload' })).catch(() => {})));
    }
  } catch { await cache.addAll(['./', 'index.html']).catch(() => {}); }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    // First visit: take control straight away so the page's one-time reload (which turns on cross-origin
    // isolation) happens within about a second, then cache the app in the background after activation.
    // Updates: cache the new version fully first, so an installed copy always works offline.
    const hasOlderVersion = (await caches.keys()).some((k) => k.startsWith('codeforge-shell-') && k !== SHELL);
    if (hasOlderVersion) await precacheShell();
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('codeforge-') && !key.endsWith(VERSION)) await caches.delete(key);
    await self.clients.claim();
    // Shell requests are network-first, so the app works normally while this runs.
    if ((await (await caches.open(SHELL)).keys()).length === 0) await precacheShell();
  })());
});

function isolate(response) {
  if (!response || response.status === 0 || response.type === 'opaque') return response;
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

async function networkFirst(request) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch {
    const hit = await cache.match(request, { ignoreSearch: true }) || (request.mode === 'navigate' ? await cache.match('index.html') : null);
    if (hit) return hit;
    throw new Error('offline');
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // Language runtimes live in <site>/runtime/ (Pyodide, .NET). The app's own js/runtime/ code is part of the shell.
  const isRuntime = url.href.startsWith(RUNTIME_ROOT);
  event.respondWith((async () => {
    try {
      const res = isRuntime ? await cacheFirst(req, RUNTIME) : await networkFirst(req);
      return isolate(res);
    } catch {
      return new Response('Offline and not cached yet.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
    }
  })());
});

// The app can ask the worker to prefetch the runtimes for offline use.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'precache-runtimes') {
    event.waitUntil((async () => {
      const cache = await caches.open(RUNTIME);
      const list = event.data.files || [];
      let done = 0;
      for (const f of list) {
        try { if (!(await cache.match(f))) await cache.add(f); } catch { /* skip */ }
        done++;
        if (done % 10 === 0 || done === list.length) event.source?.postMessage({ type: 'precache-progress', done, total: list.length });
      }
    })());
  }
});
