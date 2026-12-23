// De build vult VERSION en FILES in (zie vite.config.ts).
const VERSION = "__VERSION__";
const FILES = ["__FILES__"];
const CACHE = `etiketje-${VERSION}`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(["./", ...FILES].map((f) => new Request(f, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith("etiketje-") && k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  // Pagina: eerst het netwerk, zodat updates meteen zichtbaar zijn. De rest: eerst de cache.
  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).catch(() => caches.match("./", { ignoreVary: true })));
    return;
  }
  // ignoreVary: servers die "Vary: Origin" sturen, zouden anders elke treffer uit de cache blokkeren.
  event.respondWith(caches.match(event.request, { ignoreVary: true }).then((hit) => hit ?? fetch(event.request)));
});
