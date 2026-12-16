const CACHE_NAME = "mkb-accounting-new-cache-1";

const APP_FILES = [
    "./",
    "./index.html",
    "./style.css",
    "./app.js",
    "./manifest.json"
];

const OPTIONAL_FILES = [
    "./logo.png",
    "./icon-192.png",
    "./icon-512.png"
];

self.addEventListener("install", event => {

    event.waitUntil(
        (async () => {

            const cache = await caches.open(CACHE_NAME);

            await cache.addAll(APP_FILES);

            await Promise.allSettled(
                OPTIONAL_FILES.map(file => cache.add(file))
            );

            await self.skipWaiting();

        })()
    );
});

self.addEventListener("activate", event => {

    event.waitUntil(
        (async () => {

            const keys = await caches.keys();

            await Promise.all(
                keys.filter(key =>
                    key.startsWith("mkb-accounting-new-cache-") &&
                    key !== CACHE_NAME
                ).map(key => caches.delete(key))
            );

            await self.clients.claim();

        })()
    );
});

self.addEventListener("fetch", event => {

    if (event.request.method !== "GET") return;

    const url = new URL(event.request.url);

    if (url.origin !== self.location.origin) return;

    const files = [...APP_FILES, ...OPTIONAL_FILES]
        .map(file => new URL(
            file, self.registration.scope
        ).pathname);

    if (!files.includes(url.pathname)) return;

    event.respondWith(
        (async () => {

            const cache = await caches.open(CACHE_NAME);

            try {

                const response = await fetch(
                    event.request,
                    {cache:"no-cache"}
                );

                if (response.ok) {
                    await cache.put(
                        event.request,
                        response.clone()
                    );
                }

                return response;

            } catch(error) {

                const cached = await cache.match(
                    event.request,
                    {ignoreSearch:true}
                );

                if (cached) return cached;

                if (event.request.mode === "navigate") {

                    const home = await cache.match(
                        "./index.html"
                    );

                    if (home) return home;
                }

                return new Response("Offline", {
                    status:503
                });
            }

        })()
    );
});
