const STATIC = "scacchi-static-v4";
const RUNTIME = "scacchi-data-v4";

const SHELL = [
  "./index.html",
  "./css/styles.css",
  "./js/app.js",
  "./js/model.js",
  "./config.json",
  "./manifest.webmanifest",
  "./vendor/chart.umd.min.js",
  "./fonts/outfit-400.woff2",
  "./fonts/outfit-500.woff2",
  "./fonts/outfit-700.woff2",
  "./fonts/fraunces-600.woff2",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== STATIC && key !== RUNTIME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

function dataKey(url) {
  const clean = new URL(url);
  clean.search = "";
  return clean.toString();
}

async function networkFirst(request, stripSearch) {
  const cache = await caches.open(RUNTIME);
  const key = stripSearch ? dataKey(request.url) : request;
  try {
    const fresh = await fetch(request);
    if (fresh.ok) await cache.put(key, fresh.clone());
    return fresh;
  } catch (error) {
    const cached = (await cache.match(key)) || (await caches.match(request));
    if (cached) return cached;
    throw error;
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(STATIC);
  const cached = await cache.match(request);
  const refresh = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);
  if (cached) return cached;
  const fresh = await refresh;
  if (fresh) return fresh;
  throw new Error("offline");
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.includes("/data/") && url.pathname.endsWith(".json")) {
    event.respondWith(networkFirst(request, true));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      networkFirst(request, false).catch(() => caches.match("./index.html")),
    );
    return;
  }

  event.respondWith(staleWhileRevalidate(request));
});
