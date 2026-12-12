// Offline support: the app keeps working in a cellar with no signal.
const CACHE = "pub-audit-v35";
const SHELL = [
  "./", "index.html", "css/style.css",
  "js/app.js", "js/db.js", "js/scoring.js", "js/questions.js", "js/sample.js", "js/tools.js", "js/toolsui.js", "js/pdf.js", "js/cards.js", "js/cardsui.js", "js/pnl.js", "js/pnlui.js", "js/rota.js", "js/rotaui.js",
  "vendor/jspdf.umd.min.js", "vendor/jspdf.plugin.autotable.min.js",
  "fonts/pdf/WorkSans-Regular.ttf", "fonts/pdf/WorkSans-Bold.ttf", "fonts/pdf/AlfaSlabOne-Regular.ttf",
  "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png", "icon-maskable-512.png",
  "img/wordmark-on-light.svg", "img/wordmark-centred-on-light.svg", "img/wordmark-on-dark.svg", "img/logo-main.svg",
  "fonts/AlfaSlabOne-Regular.woff2", "fonts/WorkSans-Regular.woff2", "fonts/WorkSans-SemiBold.woff2", "fonts/WorkSans-Bold.woff2",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

// Network first, so updates arrive straight away; fall back to the cache offline.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  const init = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
    ? { signal: AbortSignal.timeout(3000) }
    : undefined;
  e.respondWith(
    fetch(e.request, init)
      .then((res) => {
        if (res && res.ok && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match("index.html")))
  );
});
