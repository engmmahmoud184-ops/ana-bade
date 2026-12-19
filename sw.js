const cacheName = "ana-badde-offline-v1";
const offline = "/offline.html";
const icons = ["/assets/app-192.png", "/assets/app-512.png", "/assets/app-maskable-512.png"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll([offline, ...icons].map(path => new Request(path, {cache:"reload"})))));
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("ana-badde-offline-") && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== "GET") return;
  // Never cache live pages, customer records, or Firebase responses.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(offline, {cacheName})));
  } else if (icons.includes(url.pathname) && !url.search) {
    event.respondWith(caches.match(request, {cacheName}).then(hit => hit || fetch(request)));
  }
});
