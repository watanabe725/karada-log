const cacheName = "karada-log-v1";
const assets = ["./", "./index.html", "./style.css", "./app.js", "./app.webmanifest", "./icon-192.png", "./icon-512.png"].map(path => new URL(path, self.location).href);

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith("karada-log-") && key !== cacheName).map(key => caches.delete(key))
  )));
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || !assets.includes(event.request.url)) return;
  event.respondWith(caches.open(cacheName).then(async cache => {
    return (await cache.match(event.request)) || fetch(event.request);
  }));
});
