// moreganize's offline worker. It keeps the app's own files on the device and answers for them when there is no network.
// It touches only this app's own address: requests to Google or the AI provider pass by it untouched.
const VERSION = "__VERSION__";
const FILES = __FILES__;
const CACHE = "moreganize-" + VERSION;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // A missing optional model or a nearly full device must not prevent the base app installing.
    const optional = f => /\/(model-|ort-wasm-|semantic\.worker-)/.test(f);
    const files = FILES.filter(f => !optional(f));
    for (let i = 0; i < files.length; i += 8) {
      await Promise.all(files.slice(i, i + 8).map(async (f) => {
        const r = await fetch(f, { cache: "reload" });
        if (!r.ok) throw new Error("could not keep " + f);
        await cache.put(new URL(f, self.registration.scope).href, r);
      }));
    }
    await Promise.allSettled(FILES.filter(optional).map(f => cache.add(new Request(f, { credentials:'omit', mode:'same-origin', redirect:'error' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith("moreganize-") && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (req.mode === "navigate") {
      // the page itself: the newest when there is a network, the kept one when there is not
      try { const r = await fetch(req); if (r.ok) { await cache.put(self.registration.scope, r.clone()); return r; } } catch { /* offline */ }
      return (await cache.match(self.registration.scope)) ?? Response.error();
    }
    const kept = await cache.match(req, { ignoreSearch: true });
    if (kept) return kept;
    const r = await fetch(req);
    if (r.ok && r.status === 200) await cache.put(req, r.clone());
    return r;
  })());
});
