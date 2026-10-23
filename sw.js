// 온코런 2026 — offline cache (app shell, cache-first)
importScripts("./config.js");
const CACHE = `oncorun-pace-v${self.ONCORUN_CONFIG.version}`;
const ASSETS = ["./", "./index.html", "./privacy.html", "./style.css", "./intensity.js", "./app.js", "./config.js", "./courses.js", "./map.js", "./manifest.json",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png", "./icons/apple-touch-icon.png",
  "./img/course-walk.jpg", "./img/course-run.jpg", "./icons/avatar-walk.svg", "./icons/avatar-run.svg", "./icons/ios-share.svg", "./icons/ios-add.svg"];
// Some hosts (e.g. Cloudflare Pages) redirect /x.html -> /x. A redirected response must not be served to a
// navigation, so store a clean (non-redirected) copy of every asset.
const clean = (res) => (res.redirected ? res.blob().then((b) => new Response(b, { status: res.status, statusText: res.statusText, headers: res.headers })) : Promise.resolve(res));
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(ASSETS.map((u) => fetch(u, { cache: "reload" }).then((res) => {
    if (!res.ok) throw new Error("precache " + u + " " + res.status);
    return clean(res).then((r) => c.put(u, r));
  })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok && !res.redirected) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => (req.mode === "navigate" ? caches.match("./index.html") : Response.error()))));
});
