// book-tracker page cache (2026-11-17, user: "可以 做吧 然后把保护都做好").
// Opens the page and Chart.js from this device without waiting for the network, then fetches the page again in the
// background (stale-while-revalidate) so the next open, or the "新版本" bar, has the latest one.
// Only the page itself (./ and ./index.html) and versioned scripts (*.js?v=...) are handled; data files and the S3 feed
// are never touched by this worker.
// Escape hatches: open the page with ?nosw (this browser drops the worker and its cache); or publish sw_kill.js as sw.js
// (every browser drops it on its next visit).
const SHELL = 'shell-v2';
const PAGE = new URL('./', self.location).href;
const bare = u => u.split(/[?#]/)[0];

const PAGE_VERSION_RE = /const PAGE_VERSION = (\d+);/;
const SCRIPT_SRC_RE = /<script\s[^>]*src="([^"]+\.js\?v=[^"]+)"/gi;

async function fetchWithTimeout(req, ms = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(req, { signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('install', e => {
  e.waitUntil(refreshPage().catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('shell-') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Fetch the page from the network; keep it only when it is a normal, complete HTML answer containing PAGE_VERSION.
async function refreshPage() {
  try {
    const c = await caches.open(SHELL);
    let prevVersion = null;
    try {
      const prev = await c.match(PAGE);
      if (prev) {
        const pm = PAGE_VERSION_RE.exec(await prev.text());
        if (pm) prevVersion = +pm[1];
      }
    } catch (e) {}

    const r = await fetch(PAGE, { cache: 'no-cache' });
    if (r.status === 200 && !r.redirected && (r.headers.get('content-type') || '').includes('text/html')) {
      const txt = await r.clone().text();
      const m = PAGE_VERSION_RE.exec(txt);
      if (m) {
        const nextVersion = +m[1];
        await c.put(PAGE, r.clone());

        // Prune stale versioned script entries no longer referenced by the verified HTML.
        const keep = new Set();
        SCRIPT_SRC_RE.lastIndex = 0;
        let sm;
        while ((sm = SCRIPT_SRC_RE.exec(txt)) !== null) {
          try {
            const su = new URL(sm[1], PAGE);
            if (su.origin === self.location.origin) keep.add(su.href);
          } catch (e) {}
        }
        if (keep.size > 0) {
          const keys = await c.keys();
          await Promise.all(keys.map(k => {
            const ku = new URL(k.url);
            if (ku.origin === self.location.origin && ku.pathname.endsWith('.js') && ku.searchParams.has('v') && !keep.has(ku.href)) {
              return c.delete(k);
            }
            return null;
          }));
        }

        if (prevVersion !== null && nextVersion !== prevVersion) {
          const clients = await self.clients.matchAll({ type: 'window' });
          for (const client of clients) {
            client.postMessage({ type: 'SW_PAGE_VERSION', version: nextVersion });
          }
        }
      }
    }
    return r;
  } catch (e) { return null; }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin) return;
  const path = bare(req.url);
  if (req.mode === 'navigate' && (path === PAGE || path === PAGE + 'index.html')) {
    if (u.searchParams.has('nosw')) return;                // escape hatch: straight to the network
    const net = refreshPage();
    e.waitUntil(net);
    e.respondWith(caches.match(PAGE, { cacheName: SHELL })
      .then(hit => hit || net.then(r => r || fetch(req)))
      .catch(() => fetch(req)));
    return;
  }
  if (u.pathname.endsWith('.js') && u.searchParams.has('v') && !u.pathname.endsWith('/sw.js')) {
    // versioned script (chart.umd.min.js?v=4.4.1): the address changes with the version, so the cached copy never goes stale
    e.respondWith((async () => {
      let c = null;
      try {
        c = await caches.open(SHELL);
        const hit = await c.match(req);
        if (hit) return hit;
      } catch (err) {}
      try {
        const r = await fetchWithTimeout(req, 15000);
        if (r.status === 200 && c) c.put(req, r.clone()).catch(() => {});
        return r;
      } catch (err) {
        if (c) {
          const hit = await c.match(req);
          if (hit) return hit;
        }
        throw err;
      }
    })());
  }
});
