// 온코런 2026 — offline cache (app shell, cache-first)
importScripts("./config.js");
const CACHE = `oncorun-pace-v${self.ONCORUN_CONFIG.version}`;
const ASSETS = ["./", "./index.html", "./privacy.html", "./style.css", "./i18n.js", "./intensity.js", "./app.js", "./certificate.js", "./config.js", "./courses.js", "./map.js", "./manifest.json",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png", "./icons/apple-touch-icon.png",
  "./img/course-walk.jpg", "./img/course-run.jpg", "./img/qr-oncorun.svg", "./img/qr-donation.svg", "./img/organizer-yonsei-cancer.png", "./img/organizer-yonsei-university.png", "./img/organizer-seodaemun.png", "./icons/avatar-walk.svg", "./icons/avatar-run.svg", "./icons/ios-share.svg", "./icons/ios-add.svg"];
const ALLOWED = new Map(ASSETS.map(u => { const url = new URL(u, self.location.href); return [url.pathname, url.href]; }));
ALLOWED.set(new URL("./privacy", self.location.href).pathname, new URL("./privacy.html", self.location.href).href);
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
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("oncorun-pace-v") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url), key = ALLOWED.get(url.pathname);
  if (req.method !== "GET" || url.origin !== location.origin || !key) return;
  // Only ship/cache known public app files; query strings cannot create unlimited cache entries.
  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(key); if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && new URL(res.url).origin === location.origin) await cache.put(key, await clean(res.clone()));
      return res;
    } catch { return req.mode === "navigate" ? (await cache.match(new URL("./index.html", self.location.href).href)) || Response.error() : Response.error(); }
  }));
});
