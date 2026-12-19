// Service worker de PayCoach (demo). Subí CACHE_VERSION para invalidar cachés viejas.
const CACHE_VERSION = "v4";
const CACHE = `paycoach-${CACHE_VERSION}`;
// Ruta donde se publica el sitio ("" o "/PayCoach"): sale de la ubicación del propio sw.js.
const SCOPE = new URL(self.registration.scope).pathname.replace(/\/$/, "");

const PRECACHE = [`${SCOPE}/`, `${SCOPE}/manifest.webmanifest`];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("paycoach-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
  return response;
}

async function networkFirst(request, fallbackToShell) {
  try {
    const response = await fetch(request);
    if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
    return response;
  } catch (err) {
    const cached = (await caches.match(request)) || (fallbackToShell ? await caches.match(`${SCOPE}/`) : undefined);
    if (cached) return cached;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith(`${SCOPE}/_next/static/`) || url.pathname.startsWith(`${SCOPE}/icons/`) || url.pathname.includes("apple-touch-icon")) {
    event.respondWith(cacheFirst(request));
  } else if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, true));
  } else if (url.pathname.startsWith(`${SCOPE}/`)) {
    // RSC y otros recursos del sitio: red primero, caché de respaldo.
    event.respondWith(networkFirst(request, false));
  }
});
