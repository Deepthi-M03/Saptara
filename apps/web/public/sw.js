// Saptara service worker: offline app shell + web push. API calls are never cached.
const CACHE = "saptara-shell-v2";
const SHELL = ["/", "/manifest.webmanifest", "/icons/saptara-symbol.svg", "/icons/app-icon-192.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  if (e.request.mode === "navigate") { e.respondWith(fetch(e.request).catch(() => caches.match("/"))); return; }
  if (u.pathname.startsWith("/assets/") || u.pathname.startsWith("/icons/") || u.pathname.startsWith("/fonts/"))
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; })));
});
self.addEventListener("push", (e) => {
  let d = {}; try { d = e.data.json(); } catch { d = { title: "Saptara", body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "Saptara", { body: d.body, icon: "/icons/app-icon-192.png", badge: "/icons/app-icon-192.png", data: { url: d.url || "/app" } }));
});
self.addEventListener("notificationclick", (e) => { e.notification.close(); e.waitUntil(clients.openWindow(e.notification.data.url)); });
