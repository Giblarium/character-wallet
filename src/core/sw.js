const CACHE = "{{APP_ID}}-app-v1";
const ASSETS = [
  "./",
  "./index.html",
  "./sheet.css",
  "./items-data.js",
  "./sheet-data.js",
  "./wallet.js",
  "./sheet.js",
  "./sync.js",
{{#if features.preparedSpells}}
  "./cantrips-data.js",
{{/if}}
  "./portrait.webp",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png"
];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).catch(() => {}));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  try {
    const url = new URL(req.url);
    if (url.origin === self.location.origin && url.pathname.startsWith("/api/")) return;
  } catch (err) {}
  e.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      }).catch(() => caches.match("./index.html"));
    })
  );
});
