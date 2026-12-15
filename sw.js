// Breach Point — service worker: офлайн-кэш игры
const VERSION = 'bp-v6.1.3';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './vendor/three.min.js',
  './vendor/GLTFLoader.js',
  './vendor/SkeletonUtils.js',
  './js/sim.js',
  './js/game.js',
  './version.json',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './assets/fps/people/swat.glb',
  './assets/fps/people/punk.glb',
  './assets/fps/people/hoodie.glb',
  './assets/fps/guns/AssaultRifle_1.glb',
  './assets/fps/guns/AssaultRifle2_1.glb',
  './assets/fps/guns/Pistol_1.glb',
  './assets/fps/guns/Pistol_3.glb'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => Promise.allSettled(CORE.map((u) => c.add(new Request(u, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;      // Three.js с CDN не кэшируем
  if (url.pathname === '/ws' || url.pathname.startsWith('/api/')) return;               // WebSocket не трогаем

  // version.json всегда из сети — для автообновления
  if (url.pathname.endsWith('/version.json') || url.pathname === '/version.json') {
    e.respondWith(fetch(req, { cache: 'no-store' }).catch(() => caches.match(req)));
    return;
  }

  // Навигация: сначала сеть (чтобы игра всегда свежая), офлайн — из кэша
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // Остальное: из кэша, затем сеть (с докэшированием)
  e.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
