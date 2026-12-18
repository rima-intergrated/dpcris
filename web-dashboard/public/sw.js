/**
 * DPCRIS service worker (consumer PWA).
 * Strategy: navigations are network-first with a cached app-shell fallback
 * (so an installed consumer PWA still opens on patchy connections);
 * same-origin static assets are cache-first with runtime caching.
 * API calls (/api/) are NEVER cached — parcel/payment-adjacent data must
 * always come from the network.
 */
// Bump on every deployment that changes hashed assets: activate deletes all
// other caches, so a stale v1 cache (which must never serve HTML as CSS/JS)
// is evicted as soon as this file changes.
const CACHE_NAME = "dpcris-pwa-v3";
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
          if (response.ok && response.type === "basic") {
            const copy = response.clone();
            const shellKey = url.pathname.startsWith("/consumer") ? "/consumer/track" : "/";
            caches.open(CACHE_NAME).then((cache) => cache.put(shellKey, copy));
          }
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
          // Only cache genuine same-origin basic responses — never an HTML
          // fallback body mis-served for a CSS/JS URL.
          if (response.ok && response.type === "basic" && ["script", "style", "image", "font"].includes(request.destination)) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
    )
  );
});
