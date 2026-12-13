const CACHE_NAME = "budgetsmart-cache-v232";
const APP_FILES = ["./", "./index.html", "./manifest.json", "./sample-import.csv", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-512-maskable.png"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => /^(expense-tracker-cache-|budgetsmart-cache-)/.test(key) && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(event.request, { cache: "no-store" });
      if (response.ok) cache.put(event.request, response.clone()).catch(() => {});
      return response;
    } catch (error) {
      return (await cache.match(event.request)) || (event.request.mode === "navigate" ? await cache.match("./index.html") : Response.error());
    }
  })());
});
