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

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => fetch(PAGE, { cache: 'no-cache' }).then(r => (r.ok && !r.redirected ? c.put(PAGE, r) : null)))
    .catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('shell-') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Fetch the page from the network; keep it only when it is a normal, complete HTML answer.
async function refreshPage() {
  try {
    const r = await fetch(PAGE, { cache: 'no-cache' });
    if (r.status === 200 && !r.redirected && (r.headers.get('content-type') || '').includes('text/html')) {
      await (await caches.open(SHELL)).put(PAGE, r.clone());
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
    e.respondWith(caches.open(SHELL).then(async c => {
      const hit = await c.match(req); if (hit) return hit;
      const r = await fetch(req); if (r.status === 200) c.put(req, r.clone()); return r;
    }).catch(() => fetch(req)));
  }
});
