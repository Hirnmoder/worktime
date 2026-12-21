/**
 * WorkTime service worker: makes the static app installable and usable offline.
 *
 * The build (pwa/plugin.ts) replaces the two placeholders with the list of
 * built files and a version derived from it, so each deployment gets its own
 * cache and the previous one is removed once the new worker takes over.
 *
 * - Page loads: network first, so a reload picks up new deployments; the cached
 *   page is the fallback when offline.
 * - Everything else from this origin: cache first. Built assets carry a content
 *   hash in their name and never change.
 */

const VERSION = "__VERSION__";
const PRECACHE = /** @type {string[]} */ (JSON.parse('"__PRECACHE__"'));
const CACHE = `worktime-${VERSION}`;

/** @type {ServiceWorkerGlobalScope} */
const sw = /** @type {any} */ (self);
const scope = new URL(sw.registration.scope);
const PAGE = new URL("./", scope).href;

sw.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((path) => new URL(path, scope).href))),
  );
});

sw.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("worktime-") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => sw.clients.claim()),
  );
});

/** @param {Request} request */
async function networkFirstPage(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(PAGE, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(PAGE);
    if (cached) return cached;
    throw error;
  }
}

/** @param {Request} request */
async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

sw.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(scope.origin)) return;
  if (!request.url.startsWith(scope.href)) return;
  event.respondWith(request.mode === "navigate" ? networkFirstPage(request) : cacheFirst(request));
});
