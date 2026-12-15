// Breach Point — service worker: офлайн-кэш игры
const VERSION = 'bp-v6.2.0';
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
  './server.json',
  './vendor/RGBELoader.js',
  './js/environment.js',
  './js/presentation.js',
  './assets/fps/interface.css',
  './assets/fps/briefing.png',
  './assets/fps/fonts/oswald-cyrillic-700-normal.woff2',
  './assets/fps/fonts/oswald-latin-700-normal.woff2',
  './assets/fps/guns/AssaultRifle2_1.glb',
  './assets/fps/guns/AssaultRifle_1.glb',
  './assets/fps/guns/Pistol_1.glb',
  './assets/fps/guns/Pistol_3.glb',
  './assets/fps/guns/Revolver_1.glb',
  './assets/fps/guns/Shotgun_1.glb',
  './assets/fps/guns/SniperRifle_1.glb',
  './assets/fps/guns/SubmachineGun_2.glb',
  './assets/fps/ind/Textures/colormap.png',
  './assets/fps/ind/building-a.glb',
  './assets/fps/ind/building-c.glb',
  './assets/fps/ind/building-e.glb',
  './assets/fps/ind/building-g.glb',
  './assets/fps/ind/building-k.glb',
  './assets/fps/ind/chimney-large.glb',
  './assets/fps/ind/detail-tank.glb',
  './assets/fps/people/casual.glb',
  './assets/fps/people/hoodie.glb',
  './assets/fps/people/punk.glb',
  './assets/fps/people/swat.glb',
  './assets/fps/props/Textures/colormap.png',
  './assets/fps/props/box-large.glb',
  './assets/fps/props/box-long.glb',
  './assets/fps/props/box-small.glb',
  './assets/fps/props/box-wide.glb',
  './assets/fps/surfaces/asphalt.jpg',
  './assets/fps/surfaces/brick.jpg',
  './assets/fps/surfaces/concrete-normal.jpg',
  './assets/fps/surfaces/concrete.jpg',
  './assets/fps/surfaces/corrugated-normal.jpg',
  './assets/fps/surfaces/corrugated.jpg',
  './assets/fps/surfaces/daylight.hdr',
  './assets/fps/surfaces/paving-normal.jpg',
  './assets/fps/surfaces/paving.jpg',
  './assets/fps/surfaces/plaster-normal.jpg',
  './assets/fps/surfaces/plaster.jpg',
  './assets/fps/surfaces/shutter.jpg',
  './assets/fps/surfaces/stone-normal.jpg',
  './assets/fps/surfaces/stone.jpg',
  './assets/fps/surfaces/timber.jpg',
  './assets/fps/surv/Textures/colormap.png',
  './assets/fps/surv/barrel.glb',
  './assets/fps/surv/crate.glb'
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
  if (url.pathname.endsWith('/version.json')) {
    e.respondWith(fetch(req, { cache: 'no-store' }).catch(() => caches.match(req, { ignoreSearch: true })));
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

  // The cache name is tied to the release. Do not fetch the entire asset
  // bundle a second time on every launch.
  e.respondWith(caches.open(VERSION).then(async cache => {
    const cached = await cache.match(req);
    if (cached) return cached;
    const res = await fetch(req);
    if (res.ok && res.status !== 206) await cache.put(req, res.clone()).catch(() => {});
    return res;
  }));
});
