// Only cache the static reconnect page. Never intercept API, microphone or check-in payloads.
const cacheName = "dhun-shell-1";
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.add("/offline.html"))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(caches.delete("svara-shell-1").then(() => self.clients.claim())),
);
self.addEventListener("fetch", (event) => {
  if (event.request.mode === "navigate" && event.request.method === "GET")
    event.respondWith(
      fetch(event.request).catch(() => caches.match("/offline.html", {cacheName})),
    );
});
