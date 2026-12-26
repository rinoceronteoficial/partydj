const VERSION = 'pdj-v30';
const SHELL = ['./', 'index.html', 'motor.js', 'supervisor.js', 'app.js', 'config.js', 'sub.js', 'cuenta.html', 'portal.css', 'manifest.json', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())) });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())) });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || /youtube|ytimg|googlevideo|gstatic\.com\/firebasejs|googleapis\.com\/(identitytoolkit|google\.firestore)|firestore/.test(u.href) || u.pathname.startsWith('/api/')) return;
  if (u.origin === location.origin) {
    // App: primero red (para recibir actualizaciones), si no hay internet usa la copia guardada
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); return r }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
  } else if (/fonts\.(googleapis|gstatic)\.com/.test(u.hostname)) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(n => { const c = n.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); return n })));
  }
});
