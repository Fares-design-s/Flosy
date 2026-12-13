/* Mizan service worker: works offline after the first visit. */
const CACHE = 'mizan-v13';
const CORE = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', ...['happy', 'celebrate', 'worried', 'sleepy', 'thinking', 'wink'].map((m) => `./lucia/${m}.webp`)];

self.addEventListener('install', (e) => {
  // One file that fails to load must not stop the whole worker (notifications need it running).
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(CORE.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  // Pages: try the network first so updates arrive, fall back to the cached app.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./index.html', copy)); return res; })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./'))),
    );
    return;
  }

  // Static files (hashed by Next.js): cache first.
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })),
  );
});

/* Notifications sent by the server while the app is closed. */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* a push without readable content still has to show something */ }
  e.waitUntil(self.registration.showNotification(d.title || 'ميزان', {
    body: d.body || '', tag: d.tag, lang: 'ar', dir: 'rtl', icon: './icons/icon-192.png', data: { url: d.url || './' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (list) => {
      const open = list.find((c) => c.url.startsWith(self.registration.scope));
      if (!open) return self.clients.openWindow(url);
      open.postMessage({ type: 'mizan-open', hash: new URL(url).hash });
      await open.focus().catch(() => {});
    }),
  );
});
