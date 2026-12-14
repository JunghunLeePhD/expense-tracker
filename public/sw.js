const CACHE_NAME = 'expense-tracker-v3.24.2';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/demo',
  '/manifest.json',
  '/css/app.css',
  '/css/app.css?v=3.24.2',
  '/css/base.css',
  '/css/layout.css',
  '/css/forms.css',
  '/css/table.css',
  '/css/stats.css',
  '/css/modals.css',
  '/js/store.js',
  '/js/utils/cancellation.js',
  '/js/utils/format.js',
  '/js/utils/date.js',
  '/js/utils/installment.js',
  '/js/utils/stats.js',
  '/js/utils/spotlight.js',
  '/js/utils/spotlight-suggestions.js',
  '/js/utils/spotlight-calendar.js',
  '/js/utils/options-categories.js',
  '/js/utils/csv.js',
  '/js/utils/form-helpers.js',
  '/js/utils/hotkeys.js',
  '/js/utils/global-drop.js',
  '/js/utils/updates.js',
  '/js/demo-sandbox.js',
  '/js/api.js',
  '/js/components/loading-progress-bar.js',
  '/js/components/expense-app.js',
  '/js/components/expense-app.js?v=3.24.2',
  '/js/components/expense-modal.js',
  '/js/components/expense-options.js',
  '/js/components/expense-search.js',
  '/js/components/expense-add.js',
  '/js/components/expense-list.js',
  '/js/components/expense-stats.js',
  '/js/components/mode-toast.js'
];

// Pre-cache static shell assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS.map((url) => new Request(url, { cache: 'reload' })));
    }).then(() => self.skipWaiting())
  );
});

// Purge old caches on activation
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// Stale-While-Revalidate for static assets, Network-First for API calls
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Bypass SSE and non-GET requests
  if (event.request.method !== 'GET' || url.pathname.startsWith('/api/realtime')) {
    return;
  }

  // API calls: Network-First with graceful error catch
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(event.request).catch(() => {
        return new Response(JSON.stringify({ error: '오프라인 상태입니다.' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' }
        });
      })
    );
    return;
  }

  // Static Assets: Stale-While-Revalidate
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      }).catch(() => cachedResponse);

      return cachedResponse || fetchPromise;
    })
  );
});
