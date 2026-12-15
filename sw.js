// Service worker: lets the installed app open and work offline.
//
// Strategy (kept simple on purpose so updates are never "stuck"):
//   * app code & pages  → NETWORK FIRST: always try to get the newest version;
//                         use the saved copy only when offline.
//   * audio, font, icons → CACHE FIRST: they never change, so save data.
//   * other websites (Firebase, Google sign-in) → not touched at all.
// Bump VERSION to throw away old saved copies.
const VERSION = "sona-v1";
const CORE = [
  "./", "index.html", "css/style.css", "manifest.webmanifest",
  "data/words.js", "data/course.js", "data/glosses.js",
  "js/srs.js", "js/answers.js", "js/storage.js", "js/exercises.js",
  "js/firebase-config.js", "js/sync.js", "js/app.js",
  "fonts/nasin-nanpa-UCSUR.otf", "icons/icon-192.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return; // leave Firebase etc. alone

  const forever = /\/(audio|fonts|icons)\//.test(url.pathname);
  if (forever) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      }))
    );
    return;
  }
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match("index.html")))
  );
});
