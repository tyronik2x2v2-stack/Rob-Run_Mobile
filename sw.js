// Breach Point — service worker: офлайн-кэш игры
const VERSION = 'bp-v7.1.0';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './vendor/three.min.js',
  './vendor/GLTFLoader.js',
  './vendor/SkeletonUtils.js',
  './js/sim.js',
  './js/hub.js',
  './assets/fps/hub.css',
  './assets/fps/sand-view.jpg',
  './assets/fps/port-view.jpg',
  './assets/fps/bazaar-view.jpg',

  './vendor/peerjs.min.js',
  './js/rooms.js',
  './vendor/profile-kdf.js',
  './js/profiles.js',
  './js/game.js',
  './js/lobby.js',
  './version.json',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './server.json',
  './vendor/RGBELoader.js',
  './js/environment.js',
  './js/sound.js',
  './js/models.js',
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
  './assets/fps/surv/crate.glb',
  './js/sim.core.js',
  './js/sim.match.js',
  './js/hq.js',
  './js/queue.js',
  './js/cases.js',
  './assets/fps/tower-view.jpg',
  './assets/fps/metro-view.jpg',
  './assets/fps/hq/column_1.glb',
  './assets/fps/hq/column_slim.glb',
  './assets/fps/hq/details_arrow.glb',
  './assets/fps/hq/details_hexagon.glb',
  './assets/fps/hq/floor_tile_basic.glb',
  './assets/fps/hq/floor_tile_basic_2.glb',
  './assets/fps/hq/floor_tile_side.glb',
  './assets/fps/hq/long_window_wall_side_a.glb',
  './assets/fps/hq/props_base.glb',
  './assets/fps/hq/props_capsule.glb',
  './assets/fps/hq/props_computer.glb',
  './assets/fps/hq/props_computer_small.glb',
  './assets/fps/hq/props_container_full.glb',
  './assets/fps/hq/props_crate.glb',
  './assets/fps/hq/props_crate_long.glb',
  './assets/fps/hq/props_shelf_tall.glb',
  './assets/fps/hq/props_teleporter_1.glb',
  './assets/fps/hq/props_vessel_tall.glb',
  './assets/fps/hq/roof_tile_light.glb',
  './assets/fps/hq/three_windows_wall_side_a.glb',
  './assets/fps/hq/wall_1.glb',
  './assets/fps/hq/wall_2.glb',
  './assets/fps/hq/wall_5.glb'
];

// Download every file into the new version's cache. An incomplete install
// never becomes active, so a failed update leaves the last version playable.
const version = VERSION.slice(4);
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    const clients = await self.clients.matchAll({ includeUncontrolled:true, type:'window' });
    let count = 0;
    function progress() {
      for (const c of clients) c.postMessage({ type:'UPDATE', version, progress:100 * count / CORE.length });
    }
    progress();
    const queue = CORE.slice();
    async function download() {
      while (queue.length) {
        const path = queue.shift();
        await cache.add(new Request(path, { cache:'reload' }));
        count++;
        progress();
      }
    }
    const results = await Promise.allSettled(Array.from({length:6}, download));
    if (results.some(r => r.status === 'rejected')) throw Error('Incomplete release');
    const manifest = await (await cache.match('./version.json')).json();
    if (manifest.version !== version) throw Error('Inconsistent release');
  })());
});
self.addEventListener('message', e => {
  if (e.data?.type === 'STATUS') e.source.postMessage({type:'UPDATE', version, ready:true});
  if (e.data?.type === 'APPLY') e.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== VERSION && key.startsWith('bp-v')) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname === '/ws' || url.pathname.startsWith('/api/')) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const cached = await cache.match(req.mode === 'navigate' ? './index.html' : req);
    return cached || fetch(req);
  }));
});
