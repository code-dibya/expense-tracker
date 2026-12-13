const CACHE = "budgetsmart-pwa-identity-v2";

const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icons/budgetsmart-icon-192-v1.png",
  "./icons/budgetsmart-icon-512-v1.png",
  "./icons/budgetsmart-icon-512-maskable-v1.png"
];

// Install the new service worker and cache the app files
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

// Activate the new service worker and remove older app caches
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key =>
            (key.startsWith("expense-pwa-") ||
             key.startsWith("budgetsmart-pwa-")) &&
            key !== CACHE
          )
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

// Handle requests
self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  const isNavigation = request.mode === "navigate";
  const isManifest = url.pathname.endsWith("/manifest.json");

  // Always fetch the latest page and manifest
  if (isNavigation || isManifest) {
    event.respondWith(
      fetch(request, { cache: "no-cache" })
        .then(response => {
          if (response.ok) {
            const copy = response.clone();

            caches.open(CACHE)
              .then(cache => cache.put(request, copy));
          }

          return response;
        })
        .catch(() =>
          caches.match(request)
            .then(cached =>
              cached || caches.match("./index.html")
            )
        )
    );

    return;
  }

  // Serve other files from cache when available
  event.respondWith(
    caches.match(request)
      .then(cached =>
        cached || fetch(request).then(response => {
          if (response.ok) {
            const copy = response.clone();

            caches.open(CACHE)
              .then(cache => cache.put(request, copy));
          }

          return response;
        })
      )
  );
});
