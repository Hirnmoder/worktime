/**
 * Service worker. The build fills in VERSION and PRECACHE (plugins/serviceWorker.ts).
 * App page: network first, offline the copy that belongs to this version's files.
 * App files: cache first.
 * Everything else (e.g. the hoster's /legal.html) goes to the network.
 */

const VERSION = "__VERSION__";
const PRECACHE = /** @type {string[]} */ (JSON.parse('"__PRECACHE__"'));
const CACHE = `worktime-${VERSION}`;

/** @type {ServiceWorkerGlobalScope} */
const sw = /** @type {any} */ (self);
const scope = new URL(sw.registration.scope);
const PAGE = new URL("./", scope).href;
const APP_PAGES = new Set([PAGE, new URL("index.html", scope).href]);
const APP_FILES = new Set(PRECACHE.map((path) => new URL(path, scope).href));

sw.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // "no-cache": revalidate, so no outdated copy from the HTTP cache is kept.
      cache.addAll(
        PRECACHE.map((path) => new Request(new URL(path, scope), { cache: "no-cache" })),
      ),
    ),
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
  try {
    return await fetch(request);
  } catch (error) {
    const cache = await caches.open(CACHE);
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
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const path = url.origin + url.pathname; // share links and queries open the same page
  if (request.mode === "navigate") {
    if (APP_PAGES.has(path)) event.respondWith(networkFirstPage(request));
  } else if (APP_FILES.has(path)) {
    event.respondWith(cacheFirst(request));
  }
});
