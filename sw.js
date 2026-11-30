const CACHE = "swim-transfer-v5";
const SHELL = ["./", "index.html", "xlsx.mini.min.js", "js/store.js", "js/forms.js", "js/ssf-parse.js", "js/ssf-worker.js", "js/ssf.js", "js/reports.js", "js/app.js",
  "template.png", "players-template.xlsx", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
/* Only caches are managed here. Saved data (IndexedDB, localStorage) is never touched by an update. */
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, {cache: "reload"})))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then(hit => {
    const same = new URL(e.request.url).origin === self.location.origin;
    /* revalidate our own files past the HTTP cache so an update reaches the device on the next open */
    const net = (same ? fetch(e.request.url, {cache: "no-cache"}) : fetch(e.request)).then(r => { if (r && (r.ok || r.type === "opaque")) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; }).catch(() => hit);
    return hit || net;
  }));
});
