// Rob Run Mobile — service worker: офлайн-кэш игры
const VERSION = 'vxr-v3.5.0';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './vendor/three.min.js',
  './vendor/GLTFLoader.js',
  './vendor/SkeletonUtils.js',
  './js/game.js',
  './version.json',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './assets/splash-1170x2532.png',
  './assets/models/humans/Soldier.glb',
  './assets/models/humans/Xbot.glb',
  './assets/models/city3/torre_alta.glb',
  './assets/models/city3/shopping.glb',
  './assets/models/props3/buriti.glb',
  './assets/models/humans/Xbot.glb',
  './assets/models/city2/banco.glb',
  './assets/models/city2/hotel.glb',
  './assets/models/city2/mercado.glb',
  './assets/models/city2/loja_esquina.glb',
  './assets/models/city2/posto_recarga.glb',
  './assets/models/city2/predio_alto.glb',
  './assets/models/city2/predio_apartamentos.glb',
  './assets/models/city2/carro.glb',
  './assets/models/city2/taxi.glb',
  './assets/models/city2/onibus.glb',
  './assets/models/city2/caminhao.glb',
  './assets/models/cars/police.glb',
  './assets/audio/city.ogg',
  './assets/audio/gunshot.wav',
  './assets/audio/punch.wav',
  './assets/audio/coin.ogg'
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
  if (url.pathname === '/ws') return;               // WebSocket не трогаем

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
