/**
 * DPCRIS service worker (consumer PWA).
 * Strategy: navigations are network-first with a cached app-shell fallback
 * (so an installed consumer PWA still opens on patchy connections);
 * same-origin static assets are cache-first with runtime caching.
 * API calls (/api/) are NEVER cached — parcel/payment-adjacent data must
 * always come from the network.
 */
const CACHE_NAME = "dpcris-pwa-v1";
const APP_SHELL = ["/", "/consumer/track", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => undefined) // shell caching is best-effort; network-first still works
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("/consumer/track", copy));
          return response;
        })
        .catch(async () => {
          const cached = await caches.match("/consumer/track");
          return cached || caches.match("/");
        })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok && ["script", "style", "image", "font"].includes(request.destination)) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
    )
  );
});
