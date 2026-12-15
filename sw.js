const CACHE = "budgetsmart-pwa-v243";

const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./sample-import.csv",
  "./card-management.js",
  "./budgetsmart-v243-enhancements.js",
  "./icons/budgetsmart-icon-192-v1.png",
  "./icons/budgetsmart-icon-512-v1.png",
  "./icons/budgetsmart-icon-512-maskable-v1.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key =>
          (key.startsWith("expense-pwa-") || key.startsWith("budgetsmart-pwa-")) &&
          key !== CACHE
        ).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isNavigation = request.mode === "navigate";
  const isManifest = url.pathname.endsWith("/manifest.json");

  if (isNavigation || isManifest) {
    event.respondWith(
      fetch(request, { cache: "no-cache" })
        .then(response => {
          if (response.ok) {
            caches.open(CACHE).then(cache => cache.put(request, response.clone()));
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then(cached => cached || caches.match("./index.html"))
        )
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached =>
      cached || fetch(request).then(response => {
        if (response.ok) {
          caches.open(CACHE).then(cache => cache.put(request, response.clone()));
        }
        return response;
      })
    )
  );
});
