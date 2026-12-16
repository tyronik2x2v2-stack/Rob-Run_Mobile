"use strict";
/* ============================================================================
   BREACH POINT — тактический шутер 5×5 для телефонов (Android + iPhone)
   Налётчики ставят заряд на точке A или B, спецназ защищает и разминирует.
   Закупка перед раундом, деньги за убийства и победы, матч до 8 побед.
   Модели (CC0): Quaternius — люди и оружие; Kenney — ящики, бочки, заводские корпуса.
   Логика матча — js/sim.js (общая с сервером).
   ============================================================================ */
const { WEAPONS, GEAR, BUY_ORDER, W_IDS, RULES } = SIM;
let MAP = SIM.useMap('sand');

/* ---------- Утилиты ---------- */
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const now = () => performance.now() / 1000;
const money = (n) => '$' + Math.round(n).toLocaleString('ru-RU');
const lerp = (a, b, t) => a + (b - a) * t;
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const fmtTime = (sec) => { sec = Math.max(0, Math.ceil(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TEAM_NAME = { t: 'НАЛЁТЧИКИ', ct: 'СПЕЦНАЗ' };
const TEAM_COLOR = { t: '#f59e0b', ct: '#60a5fa' };
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

let toastTimer = 0;
function toast(text, ms) {
  const el = $('toast');
  el.textContent = text; el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms || 2200);
}

/* ---------- Настройки ---------- */
const SET = Object.assign({ sens: 1, vol: 0.8, hq: false, leftFire: true, finish: 'ember', sight: 'dynamic', rotateRadar: false },
  (() => { try { return JSON.parse(localStorage.getItem('bp_settings') || '{}'); } catch (e) { return {}; } })());
function saveSettings() { localStorage.setItem('bp_settings', JSON.stringify(SET)); }

/* ======================= 3D-сцена ======================= */
let scene, camera, renderer, sun;
const MODEL = {}, CLIPS = {};
const MODEL_LIST = {
  // люди (Quaternius «Ultimate Modular Men», CC0)
  swat: 'assets/fps/people/swat.glb', casual: 'assets/fps/people/casual.glb',
  hoodie: 'assets/fps/people/hoodie.glb', punk: 'assets/fps/people/punk.glb',
  // оружие (Quaternius «Ultimate Guns», CC0)
  Pistol_1: 'assets/fps/guns/Pistol_1.glb', Pistol_3: 'assets/fps/guns/Pistol_3.glb', Revolver_1: 'assets/fps/guns/Revolver_1.glb',
  SubmachineGun_2: 'assets/fps/guns/SubmachineGun_2.glb', Shotgun_1: 'assets/fps/guns/Shotgun_1.glb',
  AssaultRifle_1: 'assets/fps/guns/AssaultRifle_1.glb', AssaultRifle2_1: 'assets/fps/guns/AssaultRifle2_1.glb',
  SniperRifle_1: 'assets/fps/guns/SniperRifle_1.glb',
  // укрытия и окружение (Kenney Factory / Survival / Industrial, CC0)
  'box-large': 'assets/fps/props/box-large.glb', 'box-long': 'assets/fps/props/box-long.glb',
  'box-wide': 'assets/fps/props/box-wide.glb', 'box-small': 'assets/fps/props/box-small.glb',
  barrel: 'assets/fps/surv/barrel.glb', crate: 'assets/fps/surv/crate.glb',
  'ind-a': 'assets/fps/ind/building-a.glb', 'ind-c': 'assets/fps/ind/building-c.glb', 'ind-e': 'assets/fps/ind/building-e.glb',
  'ind-g': 'assets/fps/ind/building-g.glb', 'ind-k': 'assets/fps/ind/building-k.glb',
  chimney: 'assets/fps/ind/chimney-large.glb', tank: 'assets/fps/ind/detail-tank.glb'
};
const modelReady = (k) => !!(MODEL[k] && MODEL[k].isObject3D);

function loadAll() {
  return new Promise((resolve) => {
    const keys = Object.keys(MODEL_LIST);
    const total = keys.length + 1;
    let done = 0, finished = false;
    const tick = () => {
      done++;
      $('loadBar').style.width = Math.round(done / total * 100) + '%';
      $('loadText').textContent = 'Загрузка моделей и карты… ' + done + '/' + total;
      if (done >= total && !finished) { finished = true; resolve(); }
    };
    district.load().then(tick);
    if (typeof THREE.GLTFLoader !== 'function') { keys.forEach(tick); return; }
    const loader = new THREE.GLTFLoader();
    keys.forEach((k) => loader.load(MODEL_LIST[k], (g) => {
      MODEL[k] = g.scene; CLIPS[k] = g.animations || [];
      g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.geometry.userData.shared = o.material.userData.shared = true; } });
      tick();
    }, undefined, () => tick()));
    setTimeout(() => { if (!finished) { finished = true; resolve(); } }, 40000);
  });
}

function initThree() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa9c9e6);
  scene.fog = new THREE.Fog(0xd9ccb0, 70, 210);
  camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.03, 450);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  $('game').appendChild(renderer.domElement);
  scene.add(new THREE.HemisphereLight(0xc0dbff, 0xada39b, 1.06));
  sun = new THREE.DirectionalLight(0xfff0d6, 1.05);
  sun.position.set(45, 80, 30);
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera; c.left = -59; c.right = 59; c.top = 50; c.bottom = -50; c.near = 1; c.far = 220;
  sun.shadow.bias = -0.00018;
  sun.shadow.normalBias = 0.038;
  renderer.shadowMap.enabled = sun.castShadow = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.add(sun);
  applyQuality();
  addEventListener('resize', onResize);
}
function onResize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  checkOrientation();
}
function applyQuality() {
  if (!renderer) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio, SET.hq ? 2 : 1.3));
  renderer.shadowMap.autoUpdate = !!SET.hq;
  renderer.shadowMap.needsUpdate = true;
  district.quality();
  for (const actor of actors.values()) actor.body.setDynamicShadow?.(SET.hq);
  showcase.body?.setDynamicShadow?.(SET.hq);
  scene.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; }); });
}
function checkOrientation() {
  const portrait = innerHeight > innerWidth * 1.05;
  $('rotate').classList.toggle('hidden', !(portrait && isTouch));
}

/* ---------- Карты (оригинальные): «Песчаник», «Базар», «Порт» ---------- */
let mapRoot = null;
function fitModel(key, w, h, d) {
  // вписывает модель в коробку w×h×d (низ на земле, центр в 0)
  const m = MODEL[key].clone(true);
  m.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(m);
  const sz = new THREE.Vector3(); bb.getSize(sz);
  const g = new THREE.Group();
  m.scale.set(w / sz.x, h / sz.y, d / sz.z);
  m.position.set(-((bb.min.x + bb.max.x) / 2) * m.scale.x, -bb.min.y * m.scale.y, -((bb.min.z + bb.max.z) / 2) * m.scale.z);
  g.add(m);
  return g;
}
function placeDeco(key, x, z, size, rot, byHeight) {
  if (!modelReady(key)) return;
  const m = MODEL[key].clone(true);
  m.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(m);
  const sz = new THREE.Vector3(); bb.getSize(sz);
  const k = size / (byHeight ? sz.y : Math.max(sz.x, sz.z));
  const g = new THREE.Group();
  m.scale.setScalar(k);
  m.position.set(-((bb.min.x + bb.max.x) / 2) * k, -bb.min.y * k, -((bb.min.z + bb.max.z) / 2) * k);
  g.add(m); g.position.set(x, 0, z); g.rotation.y = rot || 0;
  mapRoot.add(g);
}
function siteDecal(text, x, z, size) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.strokeStyle = '#b91c1c'; g.lineWidth = 12; g.globalAlpha = 0.8;
  g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#b91c1c'; g.font = 'bold 170px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 140);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, 0.02, z);
  mapRoot.add(m);
}
function wallText(text, x, y, z, rotY, size, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = color || 'rgba(30,30,30,.75)'; g.font = 'bold 90px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 70);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size * 2, size), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.position.set(x, y, z); m.rotation.y = rotY;
  mapRoot.add(m);
}
function flatPad(x, z, w, d, tex, tint, y) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), district.surface(tex === 'planks' ? (MAP.id === 'sand' ? 'asphalt' : 'timber') : tex, tint));
  district.tile(m, tex === 'asphalt' ? 5 : 3.6);
  m.rotation.x = -Math.PI / 2; m.position.set(x, y || 0.012, z); m.receiveShadow = true;
  mapRoot.add(m);
}
function boxMesh(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  if (mat.map) district.tile(m, mat.name === 'corrugated' ? 2.6 : mat.name === 'timber' ? 1.65 : 4);
  mapRoot.add(m);
  return m;
}
let curMapId = '';
function buildMap(id) {
  MAP = SIM.useMap(id);
  if (curMapId === MAP.id) return;
  curMapId = MAP.id;
  if (mapRoot) {
    scene.remove(mapRoot);
    mapRoot.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      if (o.material?.map?.image instanceof HTMLCanvasElement) o.material.map.dispose();
      if (o.material && !o.material.userData.shared) o.material.dispose();
    });
  }
  mapRoot = new THREE.Group();
  scene.add(mapRoot);
  mm.bg = null;
  const T = MAP.theme;
  district.light(T);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 200),
    district.surface(T.deco === 'port' ? 'asphalt' : 'paving', T.deco === 'industry' ? 0xe0d1ba : T.ground[1]));
  district.tile(ground, T.deco === 'town' ? 3.2 : 5);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  mapRoot.add(ground);
  (T.pads || []).forEach(([x, z, w, d, tex, tint], i) => flatPad(x, z, w, d, tex, tint, 0.01 + i * 0.002));

  const trimMat = new THREE.MeshLambertMaterial({ color: T.deco === 'town' ? 0x98633e : 0x34414b });
  MAP.walls.forEach(([x0, x1, z0, z1, h, kind, color]) => {
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (kind === 'container') {
      boxMesh(w, h, d, district.surface('corrugated', color), cx, h / 2, cz);
      for (let y = 2.6; y <= h + 0.01; y += 2.6) boxMesh(w + 0.06, 0.12, d + 0.06, trimMat, cx, y - 0.06, cz);
      return;
    }
    const finish = kind === 'metal_wall' ? 'corrugated' : kind === 'wall_lines' ? 'brick' :
      T.deco === 'town' ? 'plaster' : 'stone';
    const tint = kind === 'metal_wall' ? 0x8db5c0 : T.wall;
    boxMesh(w, h, d, district.surface(finish, tint), cx, h / 2, cz);
    boxMesh(w + 0.25, 0.2, d + 0.25, trimMat, cx, h + 0.10, cz);
  });
  district.addDetails(MAP, mapRoot);
  MAP.props.forEach(([key, x, z, w, d, h]) => {
    let g;
    if (key !== 'barrel') {
      boxMesh(w, h, d, district.surface('timber', T.deco === 'port' ? 0xb9c7d5 : 0xd5b587), x, h / 2, z);
      return;
    }
    if (modelReady(key)) g = fitModel(key, w, h, d);
    else { g = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: 0x9a7b4f })); b.position.y = h / 2; g.add(b); }
    g.position.set(x, 0, z);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    mapRoot.add(g);
  });
  for (const k in MAP.sites) siteDecal(k, MAP.sites[k].x, MAP.sites[k].z, 8);
  (T.labels || []).forEach((l) => wallText(...l));
  // арки над проходами (только украшение — коллизии у стен)
  const archMat = new THREE.MeshLambertMaterial({ color: 0xd9b47e });
  (T.arches || []).forEach(([x, z, span, axis]) => {
    const g = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.1, span + 1.2), archMat); top.position.y = 4.6; g.add(top);
    const curve = new THREE.Mesh(new THREE.TorusGeometry(span / 2, 0.35, 6, 18, Math.PI), archMat);
    curve.rotation.y = Math.PI / 2; curve.position.y = 4.05 - span / 2 + 0.2; curve.scale.set(1, 0.55, 1); g.add(curve);
    g.position.set(x, 0, z); if (axis === 'x') g.rotation.y = Math.PI / 2;
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    mapRoot.add(g);
  });
  // навесы над прилавками
  (T.awnings || []).forEach(([x, z, w, d, color]) => {
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), new THREE.MeshLambertMaterial({ color }));
    cloth.position.set(x, 2.7, z); cloth.rotation.z = 0.12; cloth.castShadow = true; mapRoot.add(cloth);
    const poleM = new THREE.MeshLambertMaterial({ color: 0x5b4632 });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.7, 6), poleM);
      pole.position.set(x + sx * (w / 2 - 0.1), 1.35, z + sz * (d / 2 - 0.1)); mapRoot.add(pole);
    });
  });
  buildSkyline(T.deco);
}
// горизонт за стенами карты
function buildSkyline(kind) {
  const W = MAP.w, D = MAP.d;
  if (kind === 'town') {
    // плоские крыши и купола восточного города
    const mat = district.surface('plaster', 0xe8c99a);
    let seed = 7; const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    for (let i = 0; i < 46; i++) {
      const ang = i / 46 * Math.PI * 2;
      const rx = W + 10 + rnd() * 16, rz = D + 10 + rnd() * 16;
      const x = Math.cos(ang) * rx, z = Math.sin(ang) * rz;
      const w = 7 + rnd() * 8, d = 7 + rnd() * 8, h = 8 + rnd() * 10;
      boxMesh(w, h, d, mat, x, h / 2, z);
      if (rnd() < 0.25) {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(Math.min(w, d) * 0.35, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: rnd() < 0.5 ? 0x2a7f8f : 0xd4a84a }));
        dome.position.set(x, h, z); mapRoot.add(dome);
      }
    }
    // минарет
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, 30, 12), new THREE.MeshLambertMaterial({ color: 0xeed8b0 }));
    tower.position.set(-W - 14, 15, -D - 6); mapRoot.add(tower);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.9, 4, 12), new THREE.MeshLambertMaterial({ color: 0x2a7f8f }));
    cap.position.set(-W - 14, 32, -D - 6); mapRoot.add(cap);
    return;
  }
  if (kind === 'port') {
    // вода, причал и краны
    const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 120), new THREE.MeshLambertMaterial({ color: 0x2f5f7f }));
    water.rotation.x = -Math.PI / 2; water.position.set(0, 0.05, -D - 62); mapRoot.add(water);
    const craneMat = new THREE.MeshLambertMaterial({ color: 0xe0a21a });
    [-30, 5, 40].forEach((x) => {
      const g = new THREE.Group();
      [[-3, -3], [3, -3], [-3, 3], [3, 3]].forEach(([a, b]) => { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.8, 22, 0.8), craneMat); leg.position.set(a, 11, b); g.add(leg); });
      const top = new THREE.Mesh(new THREE.BoxGeometry(8, 2, 8), craneMat); top.position.y = 22; g.add(top);
      const boom = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 40), craneMat); boom.position.set(0, 24, -12); g.add(boom);
      g.position.set(x, 0, -D - 6); mapRoot.add(g);
    });
    // штабеля контейнеров за забором
    let seed = 3; const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    const cols = [0xb91c1c, 0x1d4ed8, 0x15803d, 0xc2410c, 0x7c3aed, 0x0f766e, 0xa16207];
    for (let i = 0; i < 30; i++) {
      const side = i % 3;
      const x = side === 0 ? -W - 8 - rnd() * 14 : side === 1 ? W + 8 + rnd() * 14 : -W + rnd() * W * 2;
      const z = side === 2 ? D + 8 + rnd() * 12 : -D + rnd() * D * 2;
      const n = 1 + Math.floor(rnd() * 3);
      for (let k = 0; k < n; k++) boxMesh(6, 2.6, 2.5, district.surface('corrugated', cols[Math.floor(rnd() * cols.length)]), x, 1.3 + k * 2.6, z);
    }
    [[-60, 30], [62, 34]].forEach(([x, z]) => placeDeco('tank', x, z, 12));
    placeDeco('ind-g', 70, -10, 30, Math.PI / 2);
    return;
  }
  // заводские корпуса и трубы
  const ring = [[-72, -52, 'ind-a'], [-30, -56, 'ind-c'], [10, -58, 'ind-g'], [52, -54, 'ind-k'], [78, -15, 'ind-e'], [78, 25, 'ind-a'],
    [46, 57, 'ind-c'], [6, 58, 'ind-g'], [-34, 57, 'ind-k'], [-78, 20, 'ind-e'], [-78, -20, 'ind-c']];
  ring.forEach(([x, z, k], i) => placeDeco(k, x, z, 26 + (i % 3) * 7, (i % 4) * Math.PI / 2));
  [[-56, -50], [62, 47], [72, -42]].forEach(([x, z]) => placeDeco('chimney', x, z, 36, 0, true));
  [[-60, 42], [64, 6]].forEach(([x, z]) => placeDeco('tank', x, z, 12));
}

/* ======================= Бойцы (модели людей) ======================= */
// Each outfit uses the matching motion clips from the original rig.
const SKINS = {
  ct: [
    { key: 'swat', name: 'Штурмовик' },
    { key: 'swat', name: 'Штурмовик «Гроза»' },
    { key: 'swat', name: 'Штурмовик «Пустыня»' }
  ],
  t: [
    { key: 'punk', name: 'Налётчик' },
    { key: 'hoodie', name: 'Тень' },
    { key: 'hoodie', name: 'Рыжий' }
  ]
};
const CLIP_ALIAS = { idle: 'Idle_Gun_Pointing', rest: 'Idle_Gun', shoot: 'Idle_Gun_Shoot',
  run: 'Run_Shoot', walk: 'Walk', back: 'Run_Back', left: 'Run_Left', right: 'Run_Right',
  death: 'Death', hit: 'HitRecieve', knife: 'Sword_Slash', idleKnife: 'Idle_Sword' };
const motionClips = new WeakMap();
function combineMotion(legs, arms) {
  if (!legs || !arms) return arms || legs;
  if (!motionClips.has(legs)) {
    const lower = track => /^(Body|Hips|UpperLeg|LowerLeg|Foot|Toe)/.test(track.name);
    const tracks = legs.tracks.filter(lower).concat(arms.tracks.filter(track => !lower(track))
      .map(track => track.clone().scale(legs.duration / arms.duration)));
    motionClips.set(legs, new THREE.AnimationClip(legs.name + '_held', legs.duration, tracks));
  }
  return motionClips.get(legs);
}

function makeGun(wid, len, detailed = false, skin = SET.finish) {
  const w = WEAPONS[wid];
  if (!w || !w.model || !modelReady(w.model)) return null;
  const m = MODEL[w.model].clone(true);
  m.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(m);
  const sz = new THREE.Vector3(); bb.getSize(sz);
  const k = len / Math.max(sz.x, 0.001);
  m.scale.setScalar(k);
  m.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = !!SET.hq;
    o.material = o.material.clone();
    o.material.userData.shared = false;
    o.material.metalness = 0.3;
    o.material.roughness = 0.52;
    if (detailed || ['ak','awp','pulse','viper','marksman'].includes(wid)) equipment.finish(o, bb, wid, skin);
  });
  const g = new THREE.Group();
  m.position.set(-bb.max.x * k, -((bb.min.y + bb.max.y) / 2) * k, -((bb.min.z + bb.max.z) / 2) * k);  // дуло в начале координат
  g.add(m);
  addWeaponDetails(g, wid, len, sz.y * k, sz.z * k, skin);
  g.userData.len = len;
  return g;
}
function addWeaponDetails(root, wid, len, height, depth, skin) {
  // Small, lightweight custom-built attachments give reused base meshes a distinct silhouette.
  const alloy = new THREE.MeshStandardMaterial({ color:0x778795, metalness:0.82, roughness:0.28 });
  const dark = new THREE.MeshStandardMaterial({ color:0x111923, metalness:0.58, roughness:0.42 });
  const accent = new THREE.MeshStandardMaterial({ color:equipment.tone(skin), metalness:0.66, roughness:0.3 });
  const lens = new THREE.MeshStandardMaterial({ color:0x53e4ff, emissive:0x087c9a, emissiveIntensity:0.45, metalness:0.42, roughness:0.17 });
  const put = (geometry, material, x, y, z, rz=0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x,y,z); mesh.rotation.z=rz; mesh.castShadow=false; mesh.receiveShadow=false;
    root.add(mesh); return mesh;
  };
  const box = (x,y,z,sx,sy,sz,material=dark,rz=0) => put(new THREE.BoxGeometry(sx,sy,sz),material,x,y,z,rz);
  const tube = (x,y,z,r,length,material,rz=Math.PI/2) => put(new THREE.CylinderGeometry(r,r,length,12),material,x,y,z,rz);
  const rifle = WEAPONS[wid].slot === 1;
  const top = height * 0.48, side = depth * 0.46;
  if (rifle) {
    // Picatinny rail, cut grooves and a colored receiver pin.
    box(-len*.52,top+height*.09,0,len*.33,Math.max(.009,height*.07),depth*.24,alloy);
    box(-len*.45,0,side,len*.17,height*.12,.008,accent);
    box(-len*.34,-height*.56,0,len*.14,height*.43,depth*.46,dark,.12);
    // A short side rail and a contrasting receiver pin make the silhouette read at game distance.
    box(-len*.56,height*.05,side,len*.22,height*.09,.012,alloy);
  }
  if (wid === 'hawk' || wid === 'awp' || wid === 'marksman') {
    const r=Math.max(.014,Math.min(height,depth)*.21), x=-len*.51, y=top+r*1.62;
    box(x,y-r*1.35,0,len*.25,r*.5,depth*.32,dark);
    tube(x,y,0,r,len*.24,dark);
    tube(x-len*.105,y,0,r*1.24,len*.025,alloy);
    tube(x+len*.105,y,0,r*1.24,len*.025,alloy);
  } else if (rifle) {
    // Compact holographic sight with a glowing reticle window.
    const x=-len*.53, r=Math.max(.012,Math.min(height,depth)*.18), y=top+r*1.5;
    box(x,y-r*.55,0,len*.09,r*.5,depth*.34,alloy);
    box(x,y+r*.35,0,len*.065,r*1.45,depth*.16,dark);
    box(x,y+r*.35,depth*.085,len*.035,r*.9,.006,lens);
  }
  // Threaded muzzle device, barrel collar and three machined cooling ribs.
  const mr=Math.max(.009,Math.min(height,depth)*.14);
  tube(len*.025,0,0,mr,len*.075,alloy);
  tube(len*.065,0,0,mr*1.16,len*.022,dark);
}
const GUN_LEN = { p9: 0.24, grom: 0.25, magnum: 0.3, hornet: 0.52, viper:0.56, pulse: 0.58, ram: 0.85, ak: 0.82, awp: 1.05, marksman:1.0, storm: 0.82, falcon: 0.84, hawk: 1.05 };

function makeBody(team, variant, pose) {
  
  const list = SKINS[team].filter((v) => modelReady(v.key));
  const group = new THREE.Group();
  if (!list.length || !THREE.SkeletonUtils) {
    if (pose === 'menu') {
      // Offline portrait if the animation rig is unavailable.
      const v = variant % 3;
      const head = wardrobe.helmet(team,v,true);
      const torso = wardrobe.jacket(team,v,true);
      torso.position.y = 1.28;
      head.position.y = 1.52;
      group.add(torso,head);
      const point=(...coords)=>new THREE.Vector3(...coords);
      for (const s of [-1,1]) {
        const shoulder=point(s*.215,1.33,0), elbow=point(s*.32,1.05,.1);
        const wrist=point(s*.19,1.01,.245);
        const upper=wardrobe.limb('upper',team,v,true);
        const sleeve=wardrobe.sleeve(team,v,true);
        const glove=wardrobe.glove('right',team,true);
        glove.position.copy(wrist);
        glove.rotation.z=s*1.2;
        wardrobe.span(upper,shoulder,elbow);
        wardrobe.span(sleeve,wrist,elbow);
        const leg=wardrobe.limb('thigh',team,v,true);
        const shin=wardrobe.limb('shin',team,v,true);
        const boot=wardrobe.limb('boot',team,v,true);
        const knee=point(s*.16,.49,.04);
        wardrobe.span(leg,knee,point(s*.11,.91,0),.42);
        wardrobe.span(shin,point(s*.18,.085,0),knee,.405);
        boot.position.x=s*.18;
        group.add(upper,sleeve,glove,leg,shin,boot);
      }
      let time=0;
      return {group,name:['Вектор','Север','Кварц'][v],play(){},setWeapon(){},
        update(dt){time+=dt;head.rotation.y=.25+Math.sin(time*.65)*.08;
          torso.position.y=1.28+Math.sin(time*2)*.004;}};
    }
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.4, 0.35), new THREE.MeshLambertMaterial({ color: team === 't' ? 0xb45309 : 0x1e3a8a }));
    body.position.y = 0.7; group.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshLambertMaterial({ color: 0xe0b48a }));
    head.position.y = 1.62; group.add(head);
    return { group, play: () => {}, update: () => {}, setWeapon: () => {}, hand: null, name: 'Боец' };
  }
  const outfit = (variant | 0) % list.length;
  const v = list[outfit];
  const rig = THREE.SkeletonUtils.clone(MODEL[v.key]);
  rig.traverse(o => { if (o.isMesh) o.visible = false; });
  group.add(rig);

  const hand = rig.getObjectByName('WristR');
  const contact = actorPose.shadow();
  group.add(contact);
  const setDynamicShadow = enabled => group.traverse(o => {
    if (o.isMesh && o !== contact) o.castShadow = !!enabled;
  });
  const held = new THREE.Group();
  group.add(held);
  const menu = pose === 'menu';
  const follow = actorPose.bind(rig, group, held, menu, team, outfit);
  let hands, fired = false;
  let gun = null, gunId = '';
  const setWeapon = (wid) => {
    if (!hand || wid === gunId) return;
    gunId = wid;
    equipment.remove(gun);
    equipment.remove(hands?.root);
    gun = wid === 'knife' ? wardrobe.blade() : makeGun(wid, GUN_LEN[wid] || 0.5, pose === 'menu');
    if (!gun) return;
    held.add(gun);
    gun.rotation.y = wid === 'knife' ? Math.PI : -Math.PI / 2;
    const len = gun.userData.len || 0.3;
    hands = wardrobe.grip(wid, len, team, menu);
    held.add(hands.root);
    hands.root.rotation.y = Math.PI;
    hands.root.updateMatrix();
    gun.position.set(0, -hands.y * len, wid === 'knife' ? 0.055 : len * hands.main);
    setDynamicShadow(SET.hq);
  };
  const mixer = new THREE.AnimationMixer(rig);
  const raw = {};
  (CLIPS[v.key] || []).forEach((clip) => { raw[clip.name.split('|').pop()] = clip; });
  const actions = {};
  Object.keys(CLIP_ALIAS).forEach((n) => {
    const source = raw[CLIP_ALIAS[n]];
    const c = ['walk', 'back', 'left', 'right'].includes(n) ? combineMotion(source, raw.Run_Shoot) : source;
    if (!c) return;
    const a = mixer.clipAction(c);
    if (n === 'death' || n === 'hit' || n === 'shoot' || n === 'knife') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = n === 'death'; }
    else a.setLoop(THREE.LoopRepeat, Infinity);
    actions[n] = a;
  });
  let cur = null;
  const play = (name, fade) => {
    const a = actions[name];
    if (!a) return;
    if (cur === name && name !== 'shoot' && name !== 'knife') return;
    if (cur && actions[cur] && cur !== name) actions[cur].fadeOut(fade == null ? 0.15 : fade);
    if (name === 'shoot') fired = true;
    a.reset().setEffectiveWeight(1).fadeIn(fade == null ? 0.15 : fade).play();
    cur = name;
  };
  play('idle');
  mixer.update(Math.random());
  function update(dt, pitch = 0, speed = 0) {
    if (actions[cur] && ['run', 'back', 'left', 'right', 'walk'].includes(cur)) {
      actions[cur].timeScale = clamp(speed / (cur === 'walk' ? 2 : 5), 0.62, 1.28);
    }
    mixer.update(dt);
    if (gun) follow(gunId, cur, pitch, hands, dt, fired);
    fired = false;
  }
  return { group, rig, play, update, contact, setDynamicShadow, setWeapon, hand, name: v.name, cur: () => cur };
}

/* ---------- Бомба (заряд) ---------- */
function makeBombMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.3), new THREE.MeshLambertMaterial({ color: 0x3f3a2e }));
  body.position.y = 0.1; g.add(body);
  const pipes = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 8), new THREE.MeshLambertMaterial({ color: 0xb45309 }));
  pipes.rotation.z = Math.PI / 2; pipes.position.set(0, 0.23, 0.06); g.add(pipes);
  const pipes2 = pipes.clone(); pipes2.position.z = -0.06; g.add(pipes2);
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.1), new THREE.MeshBasicMaterial({ color: 0x14532d }));
  screen.position.set(0.08, 0.21, 0); g.add(screen);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020 }));
  led.position.set(-0.12, 0.23, 0); g.add(led);
  g.userData.led = led;
  return g;
}

/* ---------- Автообновление ---------- */
const APP_VERSION = '6.8.0';
const GH_REPO = 'tyronik2x2v2-stack/Rob-Run_Mobile';
const RELEASES_API = 'https://api.github.com/repos/' + GH_REPO + '/releases?per_page=15';
const UPD = { busy: false, ready: null, lastCheck: 0, version: '', progress: 0, registration: null };

function cmpVer(a, b) {
  const pa = String(a).split('.'), pb = String(b).split('.');
  for (let i = 0; i < 3; i++) {
    const d = Number(pa[i]) - Number(pb[i]);
    if (d) return d;
  }
  return 0;
}
function isNativeApp() {
  return !!window.Capacitor?.isNativePlatform?.();
}
function updaterPlugin() {
  const C = window.Capacitor;
  return C?.Plugins?.CapacitorUpdater || C?.registerPlugin?.('CapacitorUpdater');
}
function updateBar(action, progress = 0, enabled = false) {
  const bar = $('updateBar');
  bar.classList.toggle('inMatch', G.running);
  bar.disabled = !enabled;
  bar.style.setProperty('--progress', progress + '%');
  $('updateTitle').textContent = 'ДОСТУПНО ОБНОВЛЕНИЕ · v' + UPD.version;
  $('updateStatus').textContent = action;
  bar.setAttribute('aria-label', 'Обновление версии ' + UPD.version + '. ' + action);
  bar.classList.remove('hidden');
}
function downloading(version, percent = 0) {
  UPD.version = version;
  UPD.progress = Math.max(0, Math.min(99, Math.round(percent)));
  updateBar('Скачиваем файлы · ' + UPD.progress + '%', UPD.progress);
}
function readyUpdate(bundle) {
  UPD.ready = bundle;
  updateBar(G.running ? 'Готово · применится после матча' : 'Готово · нажми, чтобы перезапустить', 100, !G.running);
}
function failedUpdate() {
  UPD.ready = null;
  if (UPD.version) updateBar('Не удалось скачать · нажми для повтора', UPD.progress, true);
}

async function nativeCheckUpdate(manual) {
  const plugin = updaterPlugin();
  if (!plugin) throw Error('Updater unavailable');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let releases;
  try {
    const res = await fetch(RELEASES_API, { cache: 'no-store', signal: controller.signal });
    if (!res.ok) throw Error('GitHub ' + res.status);
    releases = await res.json();
  } finally { clearTimeout(timer); }
  let latest = null;
  for (const r of releases) {
    if (r.draft || r.prerelease || !/^v\d+\.\d+\.\d+$/.test(r.tag_name)) continue;
    const version = r.tag_name.slice(1);
    const name = 'loot-dash-update-' + version + '.zip';
    const url = 'https://github.com/' + GH_REPO + '/releases/download/' + r.tag_name + '/' + name;
    if (cmpVer(version, latest?.version || APP_VERSION) > 0 &&
        r.assets?.some(a => a.name === name && a.browser_download_url === url)) latest = { version, url };
  }
  if (!latest) {
    if (manual) toast('У тебя последняя версия v' + APP_VERSION);
    return;
  }
  downloading(latest.version);
  const list = await plugin.list().catch(() => ({ bundles: [] }));
  let bundle = list.bundles.find(b => b.version === latest.version && ['pending','success'].includes(b.status));
  if (!bundle) {
    let listener;
    try {
      listener = await plugin.addListener('download', e => {
        if (e.bundle?.version === latest.version) downloading(latest.version, e.percent);
      });
      bundle = await plugin.download(latest);
    } finally { await listener?.remove(); }
  }
  if (!bundle?.id || bundle.version !== latest.version || !['pending','success'].includes(bundle.status))
    throw Error('Incomplete bundle');
  await plugin.next({ id: bundle.id });
  readyUpdate(bundle);
}

function watchWorker(worker) {
  if (!worker || worker === UPD.worker) return;
  UPD.worker = worker;
  function changed() {
    if (worker.state === 'installed') {
      worker.postMessage({ type: 'STATUS' });
    } else if (worker.state === 'redundant' && worker === UPD.worker && !UPD.ready) {
      failedUpdate();
    }
  }
  worker.addEventListener('statechange', changed);
  changed();
}
async function webCheckUpdate(manual) {
  if (!('serviceWorker' in navigator)) {
    const response = await fetch('version.json', {cache:'no-store'});
    const {version} = await response.json();
    if (cmpVer(version, APP_VERSION) > 0) {
      UPD.version = version;
      updateBar('Нажмите для загрузки новой версии',0,true);
      UPD.ready = {reload:true};
    } else if (manual) toast('У тебя последняя версия v' + APP_VERSION);
    return;
  }
  if (!UPD.registration) {
    const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    UPD.registration = reg;
    reg.addEventListener('updatefound', () => watchWorker(reg.installing));
  } else if (!UPD.registration.installing && !UPD.registration.waiting) {
    await UPD.registration.update();
  }
  const reg = UPD.registration;
  watchWorker(reg.waiting || reg.installing);
  if (manual && !reg.waiting && !reg.installing) toast('У тебя последняя версия v' + APP_VERSION);
}
async function checkUpdate(manual) {
  if (UPD.ready) return readyUpdate(UPD.ready);
  if (UPD.busy) return;
  if (!navigator.onLine) { if (manual) toast('Для проверки нужен интернет'); return; }
  UPD.lastCheck = Date.now();
  UPD.busy = true;
  try {
    if (isNativeApp()) await nativeCheckUpdate(manual);
    else if (/^https?:$/.test(location.protocol)) await webCheckUpdate(manual);
  } catch (e) {
    failedUpdate();
    if (manual) toast('Не удалось получить обновление');
  } finally { UPD.busy = false; }
}

async function applyUpdate() {
  if (!UPD.ready) return checkUpdate(true);
  if (G.running) return readyUpdate(UPD.ready);
  updateBar('Перезапуск…',100);
  if (isNativeApp()) {
    try { await updaterPlugin().set({ id: UPD.ready.id }); }
    catch { readyUpdate(UPD.ready); toast('Не удалось применить обновление'); }
  } else if (UPD.registration?.waiting) {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once:true });
    UPD.registration.waiting.postMessage({ type: 'APPLY' });
  } else location.reload();
}

function setupAutoUpdate() {
  $('verLabel').textContent = 'v' + APP_VERSION;
  $('updateBar').onclick = () => { sfx.click(); applyUpdate(); };
  $('updateCheck').onclick = () => { sfx.click(); checkUpdate(true); };
  if (location.hostname.endsWith('.githack.com')) return;
  if (isNativeApp()) {
    updaterPlugin()?.notifyAppReady().catch(() => {});
  } else if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', e => {
      const msg = e.data;
      if (e.source?.state === 'redundant' || msg?.type !== 'UPDATE' || cmpVer(msg.version, APP_VERSION) <= 0) return;
      UPD.version = msg.version;
      if (msg.ready) readyUpdate({ version: msg.version });
      else if (!UPD.ready) downloading(msg.version, msg.progress);
    });
  }
  checkUpdate(false);
  window.addEventListener('online', () => checkUpdate(false));
  setInterval(() => { if (!document.hidden) checkUpdate(false); }, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - UPD.lastCheck > 60000) checkUpdate(false);
  });
}


/* ---------- Онлайн-сервер ---------- */
const DEFAULT_SERVER = '';
const REMOTE_SERVER_CFG = 'https://raw.githubusercontent.com/tyronik2x2v2-stack/Rob-Run_Mobile/release/breach-point-6.6.0/server.json';
const SERVER_KEY = 'bp_server';
const SERVER_QUERY = new URLSearchParams(location.search).get('server');

function serverOrigin(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  try {
    const url = new URL(text.includes('://') ? text : 'https://' + text);
    const sameOriginHttp = url.protocol === 'http:' && url.origin === location.origin && !isNativeApp();
    const localHost = url.hostname === 'localhost' || url.hostname === '[::1]' ||
      /^(?:127\.\d+|10\.\d+|192\.168|172\.(?:1[6-9]|2[0-9]|3[01]))\.\d+\.\d+$/.test(url.hostname);
    const localBrowserHttp = url.protocol === 'http:' && location.protocol === 'http:' && !isNativeApp() && localHost;
    if ((url.protocol !== 'https:' && !sameOriginHttp && !localBrowserHttp) ||
        url.username || url.password || url.pathname !== '/' || url.search || url.hash) return '';
    return url.origin;
  } catch { return ''; }
}

function sameOriginServer() {
  return !isNativeApp() && /^https?:$/.test(location.protocol) ? location.origin : '';
}

let configuredServer = DEFAULT_SERVER;
let manualServer = localStorage.getItem(SERVER_KEY) || SERVER_QUERY || '';
let serverReady;

function apiBase() {
  return manualServer ? serverOrigin(manualServer) : configuredServer;
}

async function loadServerConfig() {
  const local = sameOriginServer();
  const healthy = async (origin) => {
    if (!origin) return false;
    try {
      const res = await fetch(origin + '/api/health', {
        signal: AbortSignal.timeout(4500), cache: 'no-store', redirect: 'error'
      });
      const data = res.ok && await res.json();
      return data.ok === true && data.app === 'breach-point';
    } catch { return false; }
  };
  if (await healthy(local)) { configuredServer = local; return; }
  const read = async (url) => {
    try {
      const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(3000) });
      return r.ok ? serverOrigin((await r.json()).server) : '';
    } catch { return ''; }
  };
  const [remote, bundled] = await Promise.all([read(REMOTE_SERVER_CFG), read('server.json')]);
  const candidates = [...new Set([remote, bundled, DEFAULT_SERVER].filter(Boolean))];
  const results = await Promise.all(candidates.map(healthy));
  // Keep the preferred endpoint on cold starts. Login verifies it again with a longer timeout.
  configuredServer = candidates[results.indexOf(true)] || candidates[0] || '';
}

async function requestApi(base, pathname, options = {}) {
  if (!base) throw new Error('Сервер не настроен. Выбери профиль «На устройстве» или укажи адрес своего сервера.');
  let response;
  try {
    response = await fetch(base + pathname, {
      cache: 'no-store', signal: AbortSignal.timeout(65000), ...options
    });
  } catch (e) {
    throw new Error(e.name === 'TimeoutError'
      ? 'Сервер долго не отвечает. Попробуй снова.'
      : 'Сервер аккаунтов не отвечает. Выбери «На устройстве» для входа без сервера.');
  }
  const json = await response.json().catch(() => null);
  if (!response.ok || !json) {
    const message = response.status === 404 || !json
      ? 'По этому адресу нет сервера Breach Point. Проверь адрес сервера.'
      : json.error || ('Сервер ответил с ошибкой ' + response.status);
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return json;
}

async function verifyServer(base) {
  const info = await requestApi(base, '/api/health');
  if (info.app !== 'breach-point' || info.ok !== true) throw new Error('По этому адресу нет сервера Breach Point.');
}

async function api(pathname, body) {
  if (!manualServer) await serverReady;
  const base = apiBase();
  const options = { method: body ? 'POST' : 'GET', headers: {}, redirect: 'error' };
  if (body) {
    await verifyServer(base);
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  if (ACC.token && ACC.server === base && !['/api/login', '/api/register'].includes(pathname))
    options.headers.Authorization = 'Bearer ' + ACC.token;
  return requestApi(base, pathname, options);
}

function setupServerSettings() {
  function open() {
    $('serverInput').value = manualServer;
    $('serverCurrent').textContent = apiBase() ? 'Сейчас используется ' + apiBase() : 'Выделенный сервер не настроен. Для профиля на устройстве и игры с друзьями он не нужен.';
    $('serverError').textContent = '';
    $('serverDialog').showModal();
  }
  $('authServer').onclick = $('menuServer').onclick = open;
  $('serverCancel').onclick = () => $('serverDialog').close();
  $('serverForm').onsubmit = (e) => {
    e.preventDefault();
    const text = $('serverInput').value.trim();
    const value = serverOrigin(text);
    if (text && !value) {
      $('serverError').textContent = 'Введи адрес https:// без дополнительных путей. В браузере по HTTP можно указать локальный сервер.';
      return;
    }
    const previous = apiBase();
    manualServer = value;
    if (value) localStorage.setItem(SERVER_KEY, value);
    else localStorage.removeItem(SERVER_KEY);
    $('serverDialog').close();
    if (previous !== apiBase()) {
      $('authPass').value=''; $('authPass2').value='';
      if (ACC.token) logout();
    }
    updateAuthScope();
    $('netStatus').textContent = '';
    $('authErr').textContent = '';
  };
}

/* ---------- Аккаунт ---------- */
const OWNER_NICK = 'YT_Tyronik';
const ACC = { local:false, token: '', server: '', nick: '', owner: false, stats: null };
function loadAccount() {
  try {
    const local=deviceProfiles.restore();
    const remote=JSON.parse(localStorage.getItem('ld_account') || '{}');
    if (local) Object.assign(ACC,local);
    else if (remote.token) Object.assign(ACC,remote,{local:false});
  } catch {}
}
function saveAccount(token, account) {
  deviceProfiles.logout();
  ACC.local=false;
  ACC.token = token || ACC.token;
  ACC.server = apiBase();
  ACC.nick = account.nick; ACC.owner = !!account.owner; ACC.stats = account.stats || null;
  localStorage.setItem('ld_account', JSON.stringify(ACC));
  applyAccount();
}
function logout() {
  const local=ACC.local;
  deviceProfiles.logout();
  ACC.local=false;
  ACC.token = ''; ACC.server = ''; ACC.nick = ''; ACC.owner = false; ACC.stats = null;
  localStorage.removeItem('ld_account');
  showAuth(local ? 'local' : 'server');
}
function applyAccount() {
  $('accNick').textContent = (ACC.owner ? '👑 ' : '') + (ACC.nick || 'Гость');
  $('btnSolo').classList.remove('hidden');
  $('btnLogout').textContent = ACC.local || ACC.token ? 'Выйти' : 'Войти';
  $('btnWorkshop').classList.toggle('hidden', !(ACC.owner && ACC.token));
  updateMenuHeader();
}
function updateAuthScope() {
  const local=$('authScope').value==='local';
  $('scopeHint').textContent=local
    ? 'Ник и статистика сохраняются только здесь. Используй отдельный пароль для игры.'
    : apiBase() ? 'Сервер аккаунтов — ' + apiBase() : 'Для серверного профиля укажи адрес через «Игровой сервер».';
  $('authServer').classList.toggle('hidden',local);
}
function showAuth(scope='local') {
  $('authScope').value=scope;
  $('tabLogin').click();
  $('authPass').value=''; $('authPass2').value='';
  updateAuthScope();
  $('menu').classList.add('hidden');
  $('auth').classList.remove('hidden');
  $('auth').querySelector('.panel').scrollTop=0;
  $('authErr').textContent = '';
}
function showMenuAfterAuth() { showMenu(); }
function setupAuth() {
  let reg = false;
  $('authScope').onchange=()=>{
    $('authPass').value=''; $('authPass2').value=''; $('authErr').textContent='';
    updateAuthScope();
  };
  const setTab = (r) => {
    reg = r;
    $('tabLogin').classList.toggle('sel', !r); $('tabReg').classList.toggle('sel', r);
    $('authPass2').classList.toggle('hidden', !r);
    $('authGoTxt').textContent = r ? 'СОЗДАТЬ ПРОФИЛЬ' : 'ВОЙТИ';
    $('authPass').autocomplete = r ? 'new-password' : 'current-password';
    $('authErr').textContent = '';
  };
  $('tabLogin').onclick = () => { sfx.click(); setTab(false); };
  $('tabReg').onclick = () => { sfx.click(); setTab(true); };
  $('authVer').textContent = 'v' + APP_VERSION;
  const go = async () => {
    if ($('authGo').disabled) return;
    const nick = $('authNick').value.trim(), pass = $('authPass').value;
    if (nick.length < 3) { $('authErr').textContent = 'Введи ник (минимум 3 символа)'; return; }
    if (pass.length < (reg ? 6 : 1)) { $('authErr').textContent = reg ? 'Пароль — минимум 6 символов' : 'Введи пароль'; return; }
    if (reg && pass !== $('authPass2').value) { $('authErr').textContent = 'Пароли не совпадают'; return; }
    const local=$('authScope').value==='local';
    $('authErr').textContent = local ? 'Проверяю профиль…' : 'Подключаюсь к серверу…';
    for (const id of ['authScope','tabReg','tabLogin','authNick','authPass','authPass2']) $(id).disabled=true;
    $('authGo').disabled = true;
    $('authServer').disabled = true;
    $('btnOffline').disabled = true;
    try {
      if (local) {
        const profile=await deviceProfiles.authenticate(nick,pass,reg);
        localStorage.removeItem('ld_account');
        Object.assign(ACC,profile);
      } else {
        const r = await api(reg ? '/api/register' : '/api/login', { nick, password: pass });
        saveAccount(r.token, r.account);
      }
      $('authPass').value = ''; $('authPass2').value = '';
      sfx.cash();
      showMenuAfterAuth();
      toast((reg ? 'Добро пожаловать, ' : 'С возвращением, ') + ACC.nick + (ACC.owner ? ' 👑' : '') + '!');
    } catch (e) {
      $('authErr').textContent = e.name==='QuotaExceededError' || e.name==='SecurityError'
        ? 'Хранилище недоступно. Разреши сохранение данных на устройстве.' : e.message;
      $('authErr').scrollIntoView({block:'nearest'});
    } finally {
      for (const id of ['authScope','tabReg','tabLogin','authNick','authPass','authPass2']) $(id).disabled=false;
      $('authGo').disabled = false;
      $('authServer').disabled = false;
      $('btnOffline').disabled = false;
    }
  };
  $('authGo').onclick = () => { sfx.click(); go(); };
  $('authPass2').onkeydown = $('authPass').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  $('btnOffline').onclick = () => {
    sfx.click(); audio();
    $('authPass').value=''; $('authPass2').value='';
    if (ACC.local) {showMenu();return;}
    ACC.token = ''; ACC.nick = 'Гость'; ACC.owner = false; ACC.stats = null;
    showMenu();

  };
  $('btnLogout').onclick = () => { sfx.click(); if (ACC.token || ACC.local) logout(); else showAuth(); };
  loadAccount();
  setupServerSettings();
  serverReady = loadServerConfig().then(updateAuthScope);
  if (ACC.token && ACC.nick) {
    showMenuAfterAuth();
    const token = ACC.token;
    serverReady.then(() => {
      if (ACC.token !== token || G.running || !$('rooms').classList.contains('hidden')) return;
      if (!ACC.server) ACC.server = sameOriginServer() || DEFAULT_SERVER;
      if (!apiBase() || ACC.server !== apiBase()) return;
      return api('/api/me').then((r) => {
        if (ACC.token === token) saveAccount(null, r.account);
      }).catch((e) => { if (!G.running && $('rooms').classList.contains('hidden') && ACC.token === token && e.status === 401) logout(); });
    });
  } else showMenu();
}



/* ======================= Состояние игры ======================= */
const G = {
  mode: '',            // 'solo' | 'net' | ''
  running: false, paused: false,
  myId: 0, team: 'ct',
  snap: null, me: null, board: [],
  phase: 'wait', timer: 0, score: [0, 0], round: 0,
  bomb: { s: 'none', x: 0, z: 0, c: 0, prog: 0, by: 0 },
  match: null,         // SIM.Match (одиночная игра)
  ws: null, sendT: 0, pingT: 0, rtt: 0, queueMode: false,
  spectate: 0, lastRs: -1, prefTeam: 'auto', beepT: 0, matchOver: false
};
const L = {           // локальный игрок
  x: 0, y: 0, z: 0, vy: 0, yaw: 0, pitch: 0, ground: true, crouch: false, use: false, alive: false,
  slot: 2, inv: [null, 'p9'], ammo: {}, reloadT: 0, drawT: 0, nextShot: 0, recoil: 0, kick: 0, aim: false,
  stepT: 0, bob: 0, moving: 0, fireHeld: false, fireLatch: false, lastShotT: 0
};
const actors = new Map();   // id -> актёр (модель другого бойца)
let bombMesh = null;

/* ---------- Актёры ---------- */
function getActor(id, team) {
  let a = actors.get(id);
  if (a && a.team !== team) { removeActor(id); a = null; }
  if (!a) {
    const body = makeBody(team, id);
    scene.add(body.group);
    a = { id, team, body, x: 0, y: 0, z: 0, yaw: 0, fx: 0, fz: 0, fy: 0, tx: 0, ty: 0, tz: 0, tyaw: 0, t: 1, alive: true, dead: false, crouch: false, wid: '', speed: 0, rs: -1, lastSeen: 0, shotT: 0, tag: null };
    actors.set(id, a);
  }
  return a;
}
function removeActor(id) {
  const a = actors.get(id);
  if (!a) return;
  equipment.remove(a.body.group);
  removeTag(a);
  actors.delete(id);
}
function removeTag(a) {
  if (!a.tag) return;
  scene.remove(a.tag);
  a.tag.material.map.dispose();
  a.tag.material.dispose();
  a.tag = null;
}
function makeNameTag(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 48;
  const g = c.getContext('2d');
  g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(text, 128, 24);
  g.fillStyle = color; g.fillText(text, 128, 24);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  s.scale.set(1.5, 0.28, 1); s.renderOrder = 5;
  return s;
}
function nameOf(id) { const b = G.board.find((p) => p.id === id); return b ? b.n : ''; }

/* ---------- Применение снимка матча ---------- */
function applySnapshot(s, me) {
  const prevPhase = G.phase;
  G.snap = s; G.phase = s.ph; G.timer = s.tm; G.score = s.sc; G.round = s.rd;
  G.bomb = { s: s.b[0], x: s.b[1], z: s.b[2], c: s.b[3], prog: s.b[4], by: s.b[5], site: s.b[6] };
  const seen = new Set();
  for (const r of s.pl) {
    const [id, x, y, z, yaw, pitch, fl, hp, wi, rs] = r;
    seen.add(id);
    const team = fl & 16 ? 'ct' : 't';
    if (id === G.myId) { G.team = team; continue; }
    const a = getActor(id, team);
    const alive = !!(fl & 1);
    if (a.rs !== rs) {   // новый раунд: телепорт
      a.rs = rs; a.x = a.tx = a.fx = x; a.y = a.ty = a.fy = y; a.z = a.tz = a.fz = z; a.yaw = a.tyaw = yaw; a.t = 1;
      a.dead = false; a.shotT = 0; a.body.group.rotation.x = 0;
    } else {
      a.fx = a.x; a.fy = a.y; a.fz = a.z; a.tx = x; a.ty = y; a.tz = z; a.tyaw = yaw; a.t = 0;
    }
    a.pitch = pitch; a.crouch = !!(fl & 2); a.bot = !!(fl & 4); a.carrier = !!(fl & 8); a.owner = !!(fl & 32);
    a.hp = hp;
    if (a.alive && !alive && !a.dead) { a.dead = true; a.body.play('death', 0.1); }
    a.alive = alive;
    if (alive) a.dead = false;
    a.wid = W_IDS[wi] || 'knife';
    a.body.setWeapon(a.wid);
  }
  for (const id of [...actors.keys()]) if (!seen.has(id)) removeActor(id);
  if (me) applyMe(me);
  if (prevPhase !== G.phase) onPhase(prevPhase, G.phase);
}
function applyMe(me) {
  const previousMoney = G.me?.m;
  G.me = me;
  G.team = me.team;
  const wasAlive = L.alive;
  const spawn = me.rs !== G.lastRs;
  if (spawn) {
    // (вос)рождение: ставим игрока на точку, заряжаем оружие
    G.lastRs = me.rs;
    L.x = me.x; L.y = me.y; L.z = me.z; L.vy = 0; L.yaw = me.ya; L.pitch = 0; L.crouch = false; L.aim = false;
    L.ammo = {}; L.reloadT = 0; L.recoil = 0; L.kick = 0; L.drawT = 0; L.nextShot = 0;
    G.spectate = 0;
    $('crouchBtn').classList.remove('sel');
    $('deathCam').classList.add('hidden');
  }
  L.alive = me.al;
  if (G.mode === 'net' && !spawn) {
    const error = Math.hypot(me.x - L.x, me.z - L.z);
    if (error > 1.4) { L.x = me.x; L.z = me.z; L.y = me.y; }
    else if (error > 0.12) { L.x = lerp(L.x, me.x, 0.28); L.z = lerp(L.z, me.z, 0.28); L.y = lerp(L.y, me.y, 0.25); }
  }
  const changedSlot = me.inv.findIndex((id, i) => id && id !== L.inv[i]);
  L.inv = me.inv;
  [me.inv[0], me.inv[1], 'knife'].forEach((w) => { if (w && !L.ammo[w]) { const W = WEAPONS[w]; L.ammo[w] = { mag: W.mag || 0, res: W.reserve || 0 }; } });
  // The snapshot is authoritative even when a purchase event and the new
  // inventory arrive in different WebSocket messages, or a slot is reused.
  if (spawn) L.slot = L.inv[0] ? 1 : L.inv[1] ? 2 : 3;
  else if (changedSlot >= 0) {
    L.slot = changedSlot + 1;
    const bought = WEAPONS[L.inv[changedSlot]];
    L.ammo[bought.id] = { mag: bought.mag, res: bought.reserve };
    L.reloadT = 0; L.drawT = 0.45; L.aim = false;
  } else if (L.slot !== 3 && !L.inv[L.slot - 1]) L.slot = L.inv[0] ? 1 : L.inv[1] ? 2 : 3;
  if (G.mode === 'net' && me.ammo) for (const [wid, ammo] of Object.entries(me.ammo)) L.ammo[wid] = { mag: ammo.mag, res: ammo.res };
  if (G.mode === 'net' && me.reload > 0 && me.reloadWeapon === curWeapon()) L.reloadT = me.reload;
  if (G.running && (spawn || vm?.userData.wid !== curWeapon())) {
    buildViewmodel();
    updateSlotsUI();
  }
  if ((changedSlot >= 0 || previousMoney !== me.m) && !$('buyMenu').classList.contains('hidden')) renderBuy();
  if (wasAlive && !L.alive) onMyDeath();
}
function curWeapon() { return L.slot === 3 ? 'knife' : (L.inv[L.slot - 1] || 'knife'); }
function setSlot(sl, silent) {
  if (sl !== 3 && !L.inv[sl - 1]) return;
  if (sl === L.slot) return;
  if (!silent) lobby.previous = L.slot;
  L.slot = sl; L.reloadT = 0; L.drawT = 0.45; L.aim = false;
  if (!silent) sfx.draw();
  buildViewmodel();
  updateSlotsUI();
}

/* ======================= Вид от первого лица ======================= */
// A separate depth buffer keeps the first-person model clear of nearby walls.
const handsScene = new THREE.Scene();
const handsCamera = new THREE.PerspectiveCamera(72, 1, 0.015, 3);
const keyLight = new THREE.DirectionalLight(0xffedd8, 1.58);
keyLight.position.set(-2, 4, 2);
const edgeLight = new THREE.DirectionalLight(0xaccfff, 2.1);
edgeLight.position.set(1, 2, -3);
handsScene.add(new THREE.HemisphereLight(0xd3e6ff, 0xb9a68d, 1.1), keyLight, edgeLight);
let vm = null, flash = null, flashT = 0;
function buildViewmodel() {
  equipment.remove(vm);
  const wid = curWeapon();
  vm = new THREE.Group();
  const len = { p9: 0.21, grom: 0.22, magnum: 0.26, hornet: 0.48, pulse: 0.53, ram: 0.72, ak: 0.7, awp: 0.85, storm: 0.7, falcon: 0.72, hawk: 0.85 }[wid] || 0.3;
  const gun = wid === 'knife' ? wardrobe.blade() : makeGun(wid, len, true);
  if (gun) {
    if (wid === 'knife') gun.position.z = -0.11;
    else { gun.rotation.y = Math.PI / 2; gun.position.set(0, 0, -len * 0.92); }
    gun.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    vm.add(gun);
  }
  equipment.pose(vm, wid, len);
  flash = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.19), new THREE.MeshBasicMaterial({
    map: flashTex(), color: ['pulse','viper'].includes(wid) ? 0x4effff : wid === 'marksman' ? 0xffc56b : 0xffffff,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  flash.position.set(0, 0.041, -len * 0.92 - 0.02);
  flashT = 0; flash.visible = false; vm.add(flash);
  handsScene.add(vm);
  vm.visible = L.alive;
}
function renderHands() {
  if (!G.running || !vm?.visible) return;
  if (handsCamera.aspect !== camera.aspect) {
    handsCamera.aspect = camera.aspect;
    handsCamera.updateProjectionMatrix();
  }
  renderer.autoClear = false;
  renderer.clearDepth();
  renderer.render(handsScene, handsCamera);
  renderer.autoClear = true;
}
let _flashTex = null;
function flashTex() {
  if (_flashTex) return _flashTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  gr.addColorStop(0, 'rgba(255,255,220,1)'); gr.addColorStop(0.3, 'rgba(255,200,80,.9)'); gr.addColorStop(1, 'rgba(255,120,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  g.translate(32, 32);
  g.fillStyle = '#ffffbedd';
  for (let i = 0; i < 10; i++) {
    g.rotate(Math.PI / 5);
    g.beginPath(); g.moveTo(0, -3); g.lineTo(i % 2 ? 17 : 30, 0); g.lineTo(0, 3); g.fill();
  }
  _flashTex = new THREE.CanvasTexture(c);
  return _flashTex;
}

/* ---------- Эффекты: трассеры, попадания, взрыв ---------- */
const fx = [];
const tracerMat = new THREE.LineBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.9 });
function addTracer(x1, y1, z1, x2, y2, z2, wid) {
  const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x1, y1, z1), new THREE.Vector3(x2, y2, z2)]);
  const line = new THREE.Line(geo, tracerMat.clone());
  if (wid === 'pulse' || wid === 'viper') line.material.color.setHex(0x29edff);
  else if (wid === 'marksman') line.material.color.setHex(0xffb54a);
  scene.add(line);
  fx.push({ o: line, t: 0.07, max: 0.07, kind: 'line' });
}
// One shared soft mask for dust and smoke, with a different scale, rotation
// and drift per particle. Sprites use Three's shared quad geometry.
let smokeMap;
function smokeTex() {
  if (smokeMap) return smokeMap;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  for (let i = 0; i < 145; i++) {
    const radius = Math.random() * 40, angle = Math.random() * Math.PI * 2;
    const x = 64 + Math.sin(angle) * radius, y = 64 + Math.cos(angle) * radius;
    const ramp = g.createRadialGradient(x, y, 0, x, y, rand(7, 24));
    ramp.addColorStop(0, '#ffffff58'); ramp.addColorStop(1, '#ffffff00');
    g.fillStyle = ramp; g.fillRect(x - 24, y - 24, 48, 48);
  }
  smokeMap = new THREE.CanvasTexture(c);
  return smokeMap;
}
function puff(x, y, z, color, size, duration, glow = false) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glow ? flashTex() : smokeTex(), color, rotation: rand(0, 6), transparent: true, depthWrite: false,
    blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending
  }));
  sprite.position.set(x, y, z); sprite.scale.setScalar(size);
  scene.add(sprite);
  fx.push({ o: sprite, t: duration, max: duration, kind: 'puff', size, glow, drift: rand(-0.2, 0.2) });
}
function addImpact(x, y, z, blood) {
  puff(x, y, z, blood ? 0x93262b : 0xb39672, blood ? 0.15 : 0.21, blood ? 0.24 : 0.46);
  if (!blood && SET.hq) puff(x, y, z, 0xffc383, 0.22, 0.12, true);
  if (!blood) {
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.05, 6), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    d.position.set(x, y, z); d.lookAt(camera.position);
    scene.add(d);
    fx.push({ o: d, t: 8, max: 8, kind: 'decal' });
  }
}
function addExplosion(x, z) {
  for (let i = 0; i < (SET.hq ? 18 : 10); i++) {
    const a = i * 2.4, r = Math.sqrt(i) * 0.92;
    const px = x + r * Math.cos(a), pz = z + r * Math.sin(a);
    puff(px, rand(1.2, 3.5), pz, 0x413b35, rand(3, 5), rand(1.4, 2.4));
    puff(px, rand(0.7, 2.4), pz, 0xff8622, rand(4, 7), rand(0.35, 0.75), true);
  }
  const light = new THREE.PointLight(0xff8a00, 6, 60);
  light.position.set(x, 4, z); scene.add(light);
  fx.push({ o: light, t: 1, max: 1, kind: 'light' });
  G.shake = 1.2;
}
function removeFx(i) {
  const o = fx[i].o;
  scene.remove(o);
  if (!o.isSprite) o.geometry?.dispose();
  o.material?.dispose();
  fx.splice(i, 1);
}
function updateFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    f.t -= dt;
    const k = Math.max(0, f.t / f.max);
    if (f.kind === 'line') f.o.material.opacity = k;
    else if (f.kind === 'puff') {
      f.o.material.opacity = k * (f.glow ? 1 : 0.78);
      f.o.material.rotation += f.drift * dt;
      f.o.position.x += f.size * f.drift * dt;
      f.o.position.y += f.size * dt * 0.52;
      f.o.scale.setScalar(f.size * (1 + (1 - k) * 2.2));
    }
    else if (f.kind === 'light') f.o.intensity = 6 * k;
    else if (f.kind === 'decal' && f.t < 1) f.o.material.opacity = 0.7 * k;
    if (f.t <= 0) removeFx(i);
  }
  while (fx.filter(f => f.kind === 'decal').length > 60) removeFx(fx.findIndex(f => f.kind === 'decal'));
}

/* ======================= Стрельба ======================= */
function canAct() { return G.running && !G.paused && L.alive && G.phase !== 'freeze' && G.phase !== 'wait'; }
function aimDir(spread) {
  const yaw = L.yaw + rand(-1, 1) * spread, pitch = L.pitch + rand(-1, 1) * spread;
  return { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
}
function eyeH() { return L.y + (L.crouch ? RULES.crouchEye : RULES.eye); }
function tryFire() {
  if (!canAct() || L.drawT > 0) return;
  const t = now();
  const wid = curWeapon(), w = WEAPONS[wid];
  if (t < L.nextShot) return;
  if (!w.auto && L.fireLatch) return;
  L.fireLatch = true;
  if (w.melee) { meleeAttack(w); L.nextShot = t + w.rate; return; }
  const am = L.ammo[wid];
  if (L.reloadT > 0) return;
  if (!am || am.mag <= 0) { sfx.empty(); L.nextShot = t + 0.25; startReload(); return; }
  if (!(G.mode === 'solo' && G.match.infinite)) am.mag--;
  L.nextShot = t + w.rate;
  L.lastShotT = t;
  const moving = Math.min(1, L.moving / RULES.walk);
  let spread = w.spread + w.moveSpread * moving + (L.ground ? 0 : 0.08) + L.recoil * 0.6;
  if (w.scope && !L.aim) spread += w.noScopeSpread;
  if (L.crouch) spread *= 0.7;
  const ox = L.x, oy = eyeH(), oz = L.z;
  const pellets = w.pellets || 1;
  const hits = {};
  const rays = [];
  let endP = null;
  for (let i = 0; i < pellets; i++) {
    const d = aimDir(spread);
    rays.push({ x: d.x, y: d.y, z: d.z });
    const wallT = SIM.rayBoxes(ox, oy, oz, d.x, d.y, d.z, w.range + 40);
    let best = null;
    for (const a of actors.values()) {
      if (!a.alive || a.team === G.team) continue;
      const r = SIM.rayActor({ x: a.x, y: a.y, z: a.z, crouch: a.crouch }, ox, oy, oz, d.x, d.y, d.z, Math.min(wallT, w.range));
      if (r && (!best || r.t < best.t)) best = { t: r.t, head: r.head, a };
    }
    const tt = best ? best.t : wallT;
    const px = ox + d.x * tt, py = oy + d.y * tt, pz = oz + d.z * tt;
    if (best) {
      const h = hits[best.a.id] || (hits[best.a.id] = { id: best.a.id, head: false, n: 0 });
      h.n++; if (best.head) h.head = true;
      addImpact(px, py, pz, true);
    } else if (wallT < w.range + 39) addImpact(px - d.x * 0.03, py - d.y * 0.03, pz - d.z * 0.03, false);
    if (!endP || i === 0) endP = { x: px, y: py, z: pz };
  }
  const list = Object.values(hits);
  if (list.length && G.mode !== 'net') {
    const head = list.some((h) => h.head);
    hitMarker(head);
    head ? sfx.head() : sfx.hit();
  }
  sendShot({ w: wid, rays, ya: L.yaw, pi: L.pitch, aim: L.aim, tx: endP.x, ty: endP.y, tz: endP.z });
  // отдача и эффекты
  L.recoil = Math.min(0.09, L.recoil + w.recoil);
  L.pitch = clamp(L.pitch + w.recoil * (L.aim && w.scope ? 0.5 : 1) * rand(0.7, 1.1), -1.45, 1.45);
  L.yaw += w.recoil * rand(-0.45, 0.45);
  L.kick = 1;
  sfx.shot(wid);
  if (flash) { flash.visible = true; flash.rotation.z = rand(0, 6); flashT = 0.05; flash.scale.setScalar(rand(0.68, 1.14)); }
  const mz = muzzleWorld();
  addTracer(mz.x, mz.y, mz.z, endP.x, endP.y, endP.z, wid);
  if (w.scope && L.aim) setTimeout(() => { L.aim = false; }, 120);
  if (am.mag <= 0 && am.res > 0) setTimeout(startReload, 250);
}
function muzzleWorld() {
  const v = new THREE.Vector3();
  if (vm) {
    vm.updateMatrixWorld(true);
    camera.localToWorld(vm.localToWorld(v.copy(flash.position)));
  } else v.copy(camera.position);
  return v;
}
function meleeAttack(w) {
  sfx.knife();
  L.kick = 1.4;
  const ox = L.x, oy = eyeH(), oz = L.z;
  let best = null, bd = 9;
  for (const a of actors.values()) {
    if (!a.alive || a.team === G.team) continue;
    const dx = a.x - ox, dz = a.z - oz, d = Math.hypot(dx, dz);
    if (d > w.range) continue;
    const yawTo = Math.atan2(-dx, -dz);
    if (Math.abs(angDiff(L.yaw, yawTo)) > 0.7) continue;
    if (d < bd) { bd = d; best = a; }
  }
  const hits = best ? [{ id: best.id, head: false, n: 1 }] : [];
  if (best && G.mode !== 'net') { hitMarker(false); sfx.hit(); addImpact(best.x, best.y + 1.2, best.z, true); }
  sendShot({ w: 'knife', ya: L.yaw, pi: L.pitch, tx: ox, ty: oy, tz: oz });
}
function startReload() {
  const wid = curWeapon(), w = WEAPONS[wid], am = L.ammo[wid];
  if (!w || w.melee || !am || L.reloadT > 0 || am.mag >= w.mag || am.res <= 0) return;
  if (G.mode === 'net') { wsSend({ type: 'reload', w: wid }); return; }
  L.reloadT = w.reload; L.aim = false;
  sfx.reload('release', w);
}
function finishReload() {
  if (G.mode === 'net') return; // multiplayer ammunition is committed by the server snapshot
  const wid = curWeapon(), w = WEAPONS[wid], am = L.ammo[wid];
  if (!am) return;
  const need = w.mag - am.mag, take = Math.min(need, am.res);
  am.mag += take; am.res -= take;
}
function sendShot(s) {
  if (G.mode === 'solo' && G.match) G.match.shot(G.myId, s);
  else if (G.mode === 'net') wsSend(Object.assign({ type: 'shot' }, s));
}
let hitT = 0;
function hitMarker(head) {
  const h = $('hitmark');
  h.classList.toggle('head', !!head);
  h.classList.add('on');
  clearTimeout(hitT);
  hitT = setTimeout(() => h.classList.remove('on'), 90);
}

/* ======================= Управление ======================= */
const input = { mx: 0, my: 0, keys: {}, stickId: null, stickCX: 0, stickCY: 0, look: new Map(), jump: false };
function setupControls() {
  const stick = $('stick'), knob = $('knob'), zone = $('stickZone');
  const R = 56;
  const lookTouch = (id, x, y) => input.look.set(id, { x, y });
  const isBtn = (el) => el && el.closest && el.closest('.cbtn,#slots,#topBtns,#buyBtn,.overlay,#chatPanel,#updateBar');
  zone.addEventListener('touchstart', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (input.stickId !== null) { lookTouch(t.identifier, t.clientX, t.clientY); continue; }
      input.stickId = t.identifier;
      const r = stick.getBoundingClientRect();
      input.stickCX = r.left + r.width / 2; input.stickCY = r.top + r.height / 2;
      // джойстик «плавающий»: центр там, где коснулся
      if (Math.hypot(t.clientX - input.stickCX, t.clientY - input.stickCY) > 70) {
        const bounds = zone.getBoundingClientRect();
        stick.style.left = (t.clientX - bounds.left - r.width / 2) + 'px';
        stick.style.top = (t.clientY - bounds.top - r.height / 2) + 'px'; stick.style.bottom = 'auto';
        input.stickCX = t.clientX; input.stickCY = t.clientY;
      }
      moveStick(t.clientX, t.clientY);
    }
  }, { passive: false });
  const moveStick = (x, y) => {
    let dx = x - input.stickCX, dy = y - input.stickCY;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = dx / d * R; dy = dy / d * R; }
    knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    input.mx = dx / R; input.my = dy / R;
  };
  const endStick = () => {
    input.stickId = null; input.mx = 0; input.my = 0; knob.style.transform = '';
    stick.style.left = ''; stick.style.top = ''; stick.style.bottom = '';
  };
  document.addEventListener('touchstart', (e) => {
    if (!G.running) return;
    for (const t of e.changedTouches) {
      if (t.target === zone || zone.contains(t.target)) continue;
      if (isBtn(t.target) && !t.target.closest('#fireBtn,#fireBtnL')) continue;
      lookTouch(t.identifier, t.clientX, t.clientY);
    }
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === input.stickId) { moveStick(t.clientX, t.clientY); continue; }
      const l = input.look.get(t.identifier);
      if (!l) continue;
      lookBy(t.clientX - l.x, t.clientY - l.y);
      l.x = t.clientX; l.y = t.clientY;
    }
    if (G.running && !e.target.closest('.overlay,#chatPanel')) e.preventDefault();
  }, { passive: false });
  const end = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === input.stickId) endStick();
      input.look.delete(t.identifier);
    }
  };
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', end);

  // кнопки
  const hold = (id, on, off) => {
    const el = $(id);
    el.addEventListener('touchstart', (e) => { e.preventDefault(); el.classList.add('on'); on(); }, { passive: false });
    el.addEventListener('touchend', (e) => { e.preventDefault(); el.classList.remove('on'); off && off(); }, { passive: false });
    el.addEventListener('touchcancel', () => { el.classList.remove('on'); off && off(); });
    el.addEventListener('mousedown', (e) => { e.preventDefault(); el.classList.add('on'); on(); });
    el.addEventListener('mouseup', () => { el.classList.remove('on'); off && off(); });
    el.addEventListener('mouseleave', () => { if (el.classList.contains('on')) { el.classList.remove('on'); off && off(); } });
  };
  hold('fireBtn', () => { L.fireHeld = true; }, () => { L.fireHeld = false; L.fireLatch = false; });
  hold('fireBtnL', () => { L.fireHeld = true; }, () => { L.fireHeld = false; L.fireLatch = false; });
  hold('aimBtn', () => toggleAim());
  hold('jumpBtn', () => { input.jump = true; });
  hold('crouchBtn', () => { L.crouch = !L.crouch; $('crouchBtn').classList.toggle('sel', L.crouch); });
  hold('reloadBtn', () => startReload());
  hold('useBtn', () => { L.use = true; }, () => { L.use = false; });
  $('buyBtn').onclick = () => { sfx.click(); openBuy(); };
  $('boardBtn').onclick = () => { sfx.click(); toggleBoard(); };
  $('chatBtn').onclick = () => { sfx.click(); toggleChat(); };
  $('pauseBtn').onclick = () => { sfx.click(); openPause(); };

  // клавиатура и мышь (для компьютера)
  addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') { if (e.key === 'Escape') e.target.blur(); return; }
    const k = e.key.toLowerCase();
    input.keys[k] = true;
    if (!G.running) return;
    if (k === ' ') input.jump = true;
    if (k === 'r') startReload();
    if (k === 'e') L.use = true;
    if (k === 'c' || k === 'control') L.crouch = true;
    if (k === '1') setSlot(1); if (k === '2') setSlot(2); if (k === '3') setSlot(3);
    if (k === 'q' && !e.repeat) lobby.swap();
    if (k === 'b') openBuy();
    if (k === 'f' && !e.repeat) equipment.inspect();
    if (k === 'tab') { e.preventDefault(); showBoard(true); }
    if (k === 'enter') { e.preventDefault(); toggleChat(); }
    if (k === 'escape') openPause();
  });
  addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    input.keys[k] = false;
    if (k === 'e') L.use = false;
    if (k === 'c' || k === 'control') L.crouch = false;
    if (k === 'tab') showBoard(false);
  });
  const cv = renderer.domElement;
  cv.addEventListener('mousedown', (e) => {
    if (!G.running || isTouch) return;
    if (document.pointerLockElement !== cv) { cv.requestPointerLock && cv.requestPointerLock(); return; }
    if (e.button === 0) L.fireHeld = true;
    if (e.button === 2) toggleAim();
  });
  addEventListener('mouseup', (e) => { if (e.button === 0) { L.fireHeld = false; L.fireLatch = false; } });
  addEventListener('mousemove', (e) => { if (document.pointerLockElement === cv) lookBy(e.movementX * 0.6, e.movementY * 0.6); });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('wheel', (e) => { if (G.running && L.alive) setSlot(L.slot === 1 ? 2 : L.slot === 2 ? 3 : (L.inv[0] ? 1 : 2)); });
}
function lookBy(dx, dy) {
  if (lobby.editing) return;
  if (!G.running || G.paused) return;
  if (!L.alive) { if (Math.abs(dx) > 40) {} return; }
  const zoom = L.aim ? (WEAPONS[curWeapon()].scope ? 0.3 : 0.65) : 1;
  const k = 0.0052 * SET.sens * zoom;
  L.yaw -= dx * k;
  L.pitch = clamp(L.pitch - dy * k, -1.45, 1.45);
}
function toggleAim() {
  if (!L.alive) { nextSpectate(); return; }
  const w = WEAPONS[curWeapon()];
  if (w.melee || L.reloadT > 0) return;
  L.aim = !L.aim;
  sfx.click();
}

/* ======================= Движение игрока ======================= */
function updateLocal(dt) {
  if (L.reloadT > 0 && L.alive) {
    const w = WEAPONS[curWeapon()], before = L.reloadT;
    L.reloadT -= dt;
    if (before > w.reload * 0.39 && L.reloadT <= w.reload * 0.39) sfx.reload('seat', w);
    if (before > w.reload * 0.17 && L.reloadT <= w.reload * 0.17) sfx.reload('lock', w);
    if (L.reloadT <= 0) finishReload();
  }
  if (L.drawT > 0) L.drawT -= dt;
  L.recoil = Math.max(0, L.recoil - dt * 0.18);
  if (!L.alive) return;
  let fx = input.mx, fz = input.my;
  if (input.keys.w) fz -= 1; if (input.keys.s) fz += 1; if (input.keys.a) fx -= 1; if (input.keys.d) fx += 1;
  const len = Math.hypot(fx, fz);
  if (len > 1) { fx /= len; fz /= len; }
  const frozen = G.phase === 'freeze' || G.phase === 'wait' || G.paused || $('chatPanel').classList.contains('hidden') === false && isTouch;
  const w = WEAPONS[curWeapon()];
  let speed = RULES.walk * (w.speed || 1) * (L.crouch ? 0.45 : 1) * (L.aim ? (w.scope ? 0.45 : 0.75) : 1);
  if (input.keys.shift) speed *= 0.5;
  const sy = Math.sin(L.yaw), cy = Math.cos(L.yaw);
  let mx = 0, mz = 0;
  if (!frozen && len > 0.05) {
    // вперёд = (-sin, -cos), вправо = (cos, -sin)
    mx = (-sy * -fz + cy * fx) * speed * dt;
    mz = (-cy * -fz - sy * fx) * speed * dt;
  }
  const ox = L.x, oz = L.z;
  if (input.jump && L.ground && !frozen) { L.vy = RULES.jump; L.ground = false; }
  input.jump = false;
  const falling = !L.ground && L.vy < -3;
  SIM.moveActor(L, mx, mz, dt);
  if (falling && L.ground) { sfx.land(); L.stepT = 0.22; }
  L.moving = Math.hypot(L.x - ox, L.z - oz) / Math.max(dt, 0.001);
  // шаги
  if (L.moving > 2.5 && L.ground && !L.crouch && !input.keys.shift) {
    L.stepT -= dt;
    if (L.stepT <= 0) { L.stepT = clamp(1.68 / L.moving, 0.27, 0.46); sfx.step(L, true); }
  }
  L.bob += dt * L.moving * 1.6;
  if (L.fireHeld) tryFire();
}

/* ---------- Отправка состояния ---------- */
function sendInput(dt) {
  const s = { x: +L.x.toFixed(2), y: +L.y.toFixed(2), z: +L.z.toFixed(2), ya: +L.yaw.toFixed(3), pi: +L.pitch.toFixed(3), a: L.aim ? 1 : 0, c: L.crouch ? 1 : 0, u: L.use ? 1 : 0, g: L.ground ? 1 : 0, sl: L.slot, dt };
  if (G.mode === 'solo' && G.match) G.match.setInput(G.myId, s);
  else if (G.mode === 'net') wsSend(Object.assign({ type: 'in' }, s));
}

/* ======================= События матча ======================= */
function myTeamName() { return TEAM_NAME[G.team]; }
function onPhase(prev, ph) {
  if (ph === 'freeze') {
    lobby.newRound(G.round);
    roundMsg('РАУНД ' + G.round, 'ЗАКУПКА · ' + myTeamName(), 3);
    $('killfeed').innerHTML = '';
    G.matchOver = false;
  }
  if (ph === 'live' && prev === 'freeze') {
    roundMsg(G.team === 't' ? 'ВПЕРЁД! ЗАЛОЖИ ЗАРЯД' : 'ЗАЩИЩАЙ ТОЧКИ A и B', '', 1.6);
    sfx.start();
  }
  if (ph !== 'freeze' && ph !== 'live') closeBuy();
}
function handleEvents(list) {
  for (const e of list) {
    lobby.event(e);
    if (ACC.local && !(G.mode==='solo' && (G.match?.infinite || G.match?.headsOnly))) {
      try { deviceProfiles.record(ACC,e,G.myId,G.team); }
      catch { toast('Не удалось сохранить статистику профиля'); }
    }
    if (e.e === 'shot') {
      if (e.id === G.myId) continue;
      const a = actors.get(e.id);
      let sx = e.x, sy = e.y, sz = e.z;
      if (a) { a.shotT = 0.25; a.body.play('shoot', 0.05); a.lastSeen = now(); }
      addTracer(sx, sy, sz, e.tx, e.ty, e.tz, e.w);
      sfx.shot(e.w, e.x, e.z);
      const d = Math.hypot(e.tx - e.x, e.tz - e.z);
      if (d > 0.5) addImpact(e.tx, e.ty, e.tz, false);
    } else if (e.e === 'slash') {
      const a = actors.get(e.id);
      if (a) { a.shotT = 0.4; a.body.play('knife', 0.05); sfx.knife(a.x, a.z); }
    } else if (e.e === 'hit') {
      if (G.mode === 'net' && e.by === G.myId && e.id !== G.myId) {
        hitMarker(!!e.h);
        e.h ? sfx.head() : sfx.hit();
      }
      if (e.id === G.myId) {
        sfx.hurt();
        const f = $('dmgFlash'); f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 80);
        if (e.by) {
          const yawTo = Math.atan2(-(e.fx - L.x), -(e.fz - L.z));
          const rel = angDiff(L.yaw, yawTo);
          const dd = $('dmgDir'); dd.style.transform = 'rotate(' + (-rel) + 'rad)'; dd.classList.add('on');
          clearTimeout(G.ddT); G.ddT = setTimeout(() => dd.classList.remove('on'), 700);
        }
        G.shake = Math.max(G.shake || 0, 0.25);
      } else {
        const a = actors.get(e.id);
        if (a && a.alive && e.hp > 0) { a.shotT = 0.18; a.body.play('hit', 0.05); }
      }
    } else if (e.e === 'kill') {
      killFeed(e);
      const a = actors.get(e.v);
      if (a && !a.dead) { a.dead = true; a.alive = false; a.body.play('death', 0.08); }
      if (e.k === G.myId && e.v !== G.myId) { sfx.cash(); if (e.h) toast('🎯 В голову! +' + money((WEAPONS[e.w] && WEAPONS[e.w].killReward) || RULES.killReward), 1200); }
      if (e.v === G.myId) {
        const by = e.kn ? (e.kn + ' · ' + ((WEAPONS[e.w] && WEAPONS[e.w].name) || (e.w === 'bomb' ? 'взрыв заряда' : '')) + (e.h ? ' · в голову' : '')) : 'взрыв заряда';
        G.deathBy = by;
        L.alive = false;
        onMyDeath();
      }
    } else if (e.e === 'end') {
      const win = e.win === G.team;
      const why = { elim: 'Все противники уничтожены', bomb: 'Заряд взорван', defuse: 'Заряд обезврежен', time: 'Время вышло' }[e.why] || '';
      roundMsg((e.win === 't' ? 'НАЛЁТЧИКИ' : 'СПЕЦНАЗ') + ' ПОБЕДИЛИ', why + (e.mvp ? ' · ★ MVP ' + e.mvp : '') + ' · +' + collection.reward(win) + ' КР', 4, TEAM_COLOR[e.win]);
      win ? sfx.win() : sfx.lose();
    } else if (e.e === 'match') {
      G.matchOver = true;
      setTimeout(() => showMatchEnd(e), 2500);
    } else if (e.e === 'plant') {
      sfx.plant();
      roundMsg('ЗАРЯД УСТАНОВЛЕН', 'Точка ' + (e.site || '') + ' · ' + RULES.bombTime + ' секунд', 2.5, '#f87171');
      G.beepT = 0;
    } else if (e.e === 'defused') {
      sfx.start();
    } else if (e.e === 'boom') {
      sfx.boom(); addExplosion(e.x, e.z);
    } else if (e.e === 'drop') {
      if (G.team === 't') toast('💣 Заряд выпал — подбери его', 1600);
    } else if (e.e === 'pick') {
      if (e.id === G.myId) toast('💣 У тебя заряд — неси его на точку A или B', 2600);
    } else if (e.e === 'buy') {
      if (e.id === G.myId) sfx.buy();
    } else if (e.e === 'round') {
      if (G.mode === 'solo') G.board = G.match.board();
    } else if (e.e === 'left') {
      removeActor(e.id);
    }
  }
}
function killFeed(e) {
  const box = $('killfeed');
  const d = document.createElement('div');
  if (e.k === G.myId || e.v === G.myId) d.className = 'me';
  const wn = e.w === 'bomb' ? '💥' : (WEAPONS[e.w] ? WEAPONS[e.w].name : '');
  d.innerHTML = (e.kn ? '<span class="' + esc(e.kt) + '">' + esc(e.kn) + '</span> ' : '') + '<span style="opacity:.8">[' + esc(wn) + (e.h ? ' ⦿' : '') + ']</span> <span class="' + esc(e.vt) + '">' + esc(e.vn) + '</span>';
  box.prepend(d);
  while (box.children.length > 5) box.lastChild.remove();
  setTimeout(() => d.remove(), 7000);
}
let rmT = 0;
function roundMsg(title, sub, sec, color) {
  const el = $('roundMsg');
  el.innerHTML = esc(title) + (sub ? '<small>' + esc(sub) + '</small>' : '');
  el.style.color = color || '#fff';
  el.classList.remove('hidden');
  clearTimeout(rmT);
  rmT = setTimeout(() => el.classList.add('hidden'), (sec || 2.5) * 1000);
}
function onMyDeath() {
  L.aim = false; L.fireHeld = false; L.use = false;
  if (vm) vm.visible = false;
  closeBuy();
  G.spectate = 0;
  nextSpectate();
  $('deathCam').classList.remove('hidden');
}
function nextSpectate() {
  const mates = [...actors.values()].filter((a) => a.alive && a.team === G.team);
  if (!mates.length) { G.spectate = 0; updateDeathCam(); return; }
  const i = mates.findIndex((a) => a.id === G.spectate);
  G.spectate = mates[(i + 1) % mates.length].id;
  updateDeathCam();
}
function updateDeathCam() {
  const a = actors.get(G.spectate);
  $('deathCam').innerHTML = (G.deathBy ? '☠ Тебя убил: <b>' + esc(G.deathBy) + '</b><br>' : '☠ Ты выбыл до конца раунда<br>') +
    (a ? '👁 Наблюдаешь: <b>' + esc(nameOf(a.id) || 'союзник') + '</b> · ◎ — следующий' : 'Ждём следующий раунд…');
}

/* ======================= HUD ======================= */
function updateHud() {
  const me = G.me;
  if (!me) return;
  $('scoreT').textContent = G.score[0]; $('scoreCT').textContent = G.score[1];
  const tEl = $('timer');
  tEl.textContent = G.phase === 'planted' ? '💣 ' + fmtTime(G.timer) : fmtTime(G.timer);
  tEl.classList.toggle('bomb', G.phase === 'planted');
  // живые
  const pips = (team, el) => {
    const list = G.snap ? G.snap.pl.filter((r) => ((r[6] & 16) ? 'ct' : 't') === team) : [];
    const html = list.map((r) => '<i class="' + ((r[6] & 1) ? '' : 'dead') + '"></i>').join('');
    if (el.innerHTML !== html) el.innerHTML = html;
  };
  pips('t', $('aliveT')); pips('ct', $('aliveCT'));
  $('moneyBox').textContent = money(me.m);
  $('hpVal').textContent = L.alive ? me.hp : 0;
  $('hpBox').classList.toggle('low', me.hp <= 30);
  $('armorVal').textContent = me.ar + (me.hm ? '⛑' : '');
  const wid = curWeapon(), w = WEAPONS[wid], am = L.ammo[wid];
  $('wName').textContent = w.name + (L.reloadT > 0 ? ' · перезарядка…' : '');
  $('ammoVal').textContent = w.melee ? '—' : G.mode === 'solo' && G.match.infinite ? '∞' : (am ? am.mag : 0);
  $('reserveVal').textContent = w.melee ? '—' : (am ? am.res : 0);
  // заряд / разминирование
  const iCarry = G.bomb.s === 'carried' && G.bomb.c === G.myId;
  $('bombIcon').classList.toggle('hidden', !iCarry);
  const site = L.alive ? SIM.inSite(L.x, L.z) : null;
  const canPlant = iCarry && site && G.phase === 'live';
  const canDefuse = G.team === 'ct' && L.alive && G.bomb.s === 'planted' && Math.hypot(L.x - G.bomb.x, L.z - G.bomb.z) < 1.8;
  const ub = $('useBtn');
  ub.classList.toggle('hidden', !(canPlant || canDefuse));
  ub.textContent = canDefuse ? 'РАЗМИН.' : 'ЗАРЯД';
  const busy = (canPlant && L.use) || (canDefuse && G.bomb.by === G.myId);
  $('actionBar').classList.toggle('hidden', !busy);
  if (busy) {
    $('actionTxt').textContent = canDefuse ? 'РАЗМИНИРОВАНИЕ' + (me.kit ? ' (набор сапёра)' : '') : 'УСТАНОВКА ЗАРЯДА';
    $('actionFill').style.width = Math.round(G.bomb.prog * 100) + '%';
  }
  $('buyBtn').classList.toggle('hidden', !me.buy);
  if (!$('buyMenu').classList.contains('hidden')) {
    if (!me.buy) closeBuy();
    else $('buySeconds').textContent = Math.ceil(RULES.buyTime + (G.phase === 'freeze' ? G.timer : -G.snap.el)) + ' с';
  }
  // прицел
  const spread = (w.spread || 0) + (w.moveSpread || 0) * Math.min(1, L.moving / RULES.walk) + L.recoil * 0.6;
  const gap = SET.sight === 'dynamic' ? 4 + spread * 400 : 4;
  const ch = $('crosshair');
  if (ch.dataset.mode !== SET.sight) ch.dataset.mode = SET.sight;
  ch.style.display = (L.alive && !(L.aim && w.scope)) ? '' : 'none';
  ch.querySelector('.l').style.right = gap + 'px'; ch.querySelector('.r').style.left = gap + 'px';
  ch.querySelector('.u').style.bottom = gap + 'px'; ch.querySelector('.d').style.top = gap + 'px';
  $('scope').style.display = L.aim && w.scope && L.alive ? 'block' : 'none';
}
function updateSlotsUI() {
  const box = $('slots');
  const items = [[1, L.inv[0]], [2, L.inv[1]], [3, 'knife']].filter((x) => x[1]);
  const key = items.map((x) => x[1]).join(',') + ':' + L.slot;
  if (box.dataset.k === key) return;
  box.dataset.k = key;
  box.innerHTML = '';
  items.forEach(([sl, wid]) => {
    const b = document.createElement('button');
    b.textContent = sl + ' · ' + WEAPONS[wid].name;
    if (sl === L.slot) b.className = 'sel';
    b.title = sl === L.slot ? 'Осмотреть' : 'Выбрать';
    b.onclick = () => sl === L.slot ? equipment.inspect() : setSlot(sl);
    box.appendChild(b);
  });
}
// мини-карта
const mm = { cv: null, g: null, bg: null };
function drawMinimap() {
  if (!mm.cv) { mm.cv = $('minimap'); mm.g = mm.cv.getContext('2d'); }
  if (!mm.bg) {
    mm.bg = document.createElement('canvas'); mm.bg.width = mm.cv.width; mm.bg.height = mm.cv.height;
    const g = mm.bg.getContext('2d');
    const W = mm.cv.width, H = mm.cv.height;
    g.fillStyle = 'rgba(214,190,140,.35)'; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(30,26,20,.9)';
    SIM.cur().boxes.forEach((b) => { const p = mmPt(b.x0, b.z0), q = mmPt(b.x1, b.z1); g.fillRect(p.x, p.y, q.x - p.x, q.y - p.y); });
    g.fillStyle = '#ef4444'; g.font = 'bold 16px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const k in MAP.sites) { const p = mmPt(MAP.sites[k].x, MAP.sites[k].z); g.fillText(k, p.x, p.y); }
  }
  const g = mm.g;
  g.clearRect(0, 0, mm.cv.width, mm.cv.height);
  g.save();
  if (SET.rotateRadar && L.alive) {
    const center = mmPt(L.x, L.z);
    g.translate(mm.cv.width / 2, mm.cv.height / 2);
    g.rotate(L.yaw);
    g.translate(-center.x, -center.y);
  }
  g.drawImage(mm.bg, 0, 0);
  const t = now();
  for (const a of actors.values()) {
    if (!a.alive) continue;
    const mate = a.team === G.team;
    if (!mate && t - a.lastSeen > 1.5) continue;
    const p = mmPt(a.x, a.z);
    g.fillStyle = mate ? TEAM_COLOR[a.team] : '#ef4444';
    g.beginPath(); g.arc(p.x, p.y, 4, 0, 7); g.fill();
  }
  const b = G.bomb;
  if ((G.team === 't' && (b.s === 'dropped' || b.s === 'planted')) || b.s === 'planted') {
    const p = mmPt(b.x, b.z);
    g.fillStyle = (Math.floor(t * 4) % 2) ? '#f97316' : '#fde047';
    g.fillRect(p.x - 4, p.y - 4, 8, 8);
  }
  if (L.alive) {
    const p = mmPt(L.x, L.z);
    g.save(); g.translate(p.x, p.y); g.rotate(-L.yaw);
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(-5, 5); g.closePath(); g.fill();
    g.restore();
  }
  g.restore();
}
function mmPt(x, z) { return { x: (x + MAP.w + 1) / (MAP.w * 2 + 2) * mm.cv.width, y: (z + MAP.d + 1) / (MAP.d * 2 + 2) * mm.cv.height }; }

/* ---------- Закупка ---------- */
function openBuy() {
  if (!G.me || !G.me.buy) { toast('Закупка — только в начале раунда на своей базе'); return; }
  renderBuy();
  $('buyMenu').classList.remove('hidden');
}
function closeBuy() { $('buyMenu').classList.add('hidden'); }
function renderBuy() {
  const me = G.me; if (!me) return;
  $('buyMoney').textContent = money(me.m);
  const grid = $('buyGrid'); grid.innerHTML = '';
  BUY_ORDER.forEach(([cat, ids]) => {
    const column = document.createElement('section'); grid.appendChild(column);
    const h = document.createElement('div'); h.className = 'buyCat'; h.textContent = cat; column.appendChild(h);
    ids.forEach((id) => {
      const it = WEAPONS[id] || GEAR[id];
      if (it.team && it.team !== 'any' && it.team !== G.team) return;
      let price = it.price;
      if (id === 'helmet' && me.ar >= 100) price = 350;
      const own = (WEAPONS[id] && (me.inv[0] === id || me.inv[1] === id)) || (id === 'vest' && me.ar >= 100) || (id === 'helmet' && me.hm) || (id === 'kit' && me.kit);
      const b = document.createElement('button');
      b.className = 'buyItem' + (own ? ' own' : me.m < price ? ' no' : '');
      const w = WEAPONS[id];
      const desc = w ? ('урон ' + w.dmg + (w.pellets ? '×' + w.pellets : '') + ' · магазин ' + w.mag + (w.auto ? ' · авто' : '') + (w.scope ? ' · прицел' : '')) : it.desc;
      b.innerHTML = '<span class="p">' + (own ? '✔' : money(price)) + '</span><b>' + esc(it.name) + '</b><span>' + esc(desc) + '</span>';
      b.onclick = () => buyItem(id);
      column.appendChild(b);
    });
  });
}
function buyItem(id) {
  if (G.mode === 'solo' && G.match) {
    const err = G.match.buy(G.myId, id);
    if (err) toast(err);
    applyMe(G.match.meState(G.myId));
    flushSoloEvents();
    renderBuy();
  } else if (G.mode === 'net') wsSend({ type: 'buy', it: id });
}

/* ---------- Таблица счёта ---------- */
function toggleBoard() { showBoard($('board').classList.contains('hidden')); }
function showBoard(on) {
  if (!on) { $('board').classList.add('hidden'); return; }
  $('bScoreT').textContent = G.score[0]; $('bScoreCT').textContent = G.score[1];
  const rows = [...G.board].sort((a, b) => (a.t === b.t ? b.k - a.k : a.t === 't' ? -1 : 1));
  $('boardBody').innerHTML = rows.map((p) => '<tr class="' + (p.id === G.myId ? 'me ' : '') + (p.a ? '' : 'dead') + '"><td class="' + (p.t === 't' ? 'tt' : 'ctt') + '">' +
    (p.o ? '👑 ' : '') + (p.b ? 'BOT ' : '') + esc(p.n) + '</td><td>' + Number(p.k) + '</td><td>' + (p.assists == null ? '–' : Number(p.assists)) + '</td><td>' + Number(p.d) + '</td><td>' + (p.adr == null ? '–' : Number(p.adr)) + '</td><td>' + (p.hs == null ? '–' : Number(p.hs)) + '</td><td>' + (p.stars == null ? '–' : Number(p.stars)) + '</td><td>' + (p.t === G.team ? money(p.m) : '—') + '</td><td>' + (p.b ? '—' : Number(p.pg || 0)) + '</td></tr>').join('');
  $('board').classList.remove('hidden');
}

/* ---------- Конец матча ---------- */
function showMatchEnd(e) {
  if (!G.running) return;
  const win = e.win === G.team;
  $('meTitle').textContent = win ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ';
  $('meTitle').style.color = win ? '#4ade80' : '#f87171';
  const my = e.sc.map(Number);
  $('meScore').innerHTML = '<span style="color:var(--t)">' + my[0] + '</span> : <span style="color:var(--ct)">' + my[1] + '</span>';
  const b = G.board.find((p) => p.id === G.myId);
  $('meStats').textContent = b ? ('Убийства: ' + b.k + ' · Смерти: ' + b.d) : '';
  $('matchEnd').classList.remove('hidden');
}

/* ---------- Пауза и чат ---------- */
function openPause() {
  if (!G.running) return;
  if (document.pointerLockElement) document.exitPointerLock();
  $('pauseOv').classList.remove('hidden');
  if (G.mode === 'solo') G.paused = true;
}
/* ---------- Чат ---------- */
function timeNow() { return new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); }
function addChat(who, text, color, owner, sys) {
  const box = $('chatMsgs');
  const d = document.createElement('div');
  if (sys) { d.className = 'sys'; d.textContent = text; }
  else d.innerHTML = '<b style="color:' + (color || '#7dd3fc') + '">' + (owner ? '👑 ' : '') + esc(who) + ':</b> ' + esc(text) + ' <span style="opacity:.4;font-size:10px">' + timeNow() + '</span>';
  box.appendChild(d);
  box.scrollTop = box.scrollHeight;
  while (box.children.length > 80) box.removeChild(box.firstChild);
  if ($('chatPanel').classList.contains('hidden') && !sys) toast('💬 ' + who + ': ' + text, 2500);
  else sfx.msg();
}
function toggleChat() {
  const opening = $('chatPanel').classList.contains('hidden');
  $('chatPanel').classList.toggle('hidden');
  $('chatModeLbl').textContent = G.mode === 'solo' ? 'одиночная игра' : 'всем в матче';
  if (opening) { if (document.pointerLockElement) document.exitPointerLock(); $('chatInput').focus(); }
  else $('chatInput').blur();
}
function setupChat() {
  $('chatClose').onclick = () => toggleChat();
  $('chatForm').onsubmit = (e) => {
    e.preventDefault();
    const text = $('chatInput').value.trim();
    if (!text) return;
    $('chatInput').value = '';
    addChat(ACC.nick || 'Я', text, TEAM_COLOR[G.team], ACC.owner);
    if (G.mode === 'net') wsSend({ type: 'chat', text });
  };
}

/* ======================= Камера и отрисовка ======================= */
function updateActors(dt) {
  const t = now();
  for (const a of actors.values()) {
    a.t = Math.min(1, a.t + dt / (G.mode === 'net' ? 0.05 : 0.05));
    const nx = lerp(a.fx, a.tx, a.t), nz = lerp(a.fz, a.tz, a.t), ny = lerp(a.fy, a.ty, a.t);
    const sp = Math.hypot(nx - a.x, nz - a.z) / Math.max(dt, 0.001);
    a.speed = lerp(a.speed, sp, 0.25);
    const mvx = nx - a.x, mvz = nz - a.z;
    a.x = nx; a.y = ny; a.z = nz;
    a.yaw += angDiff(a.yaw, a.tyaw) * Math.min(1, dt * 14);
    const g = a.body.group;
    g.position.set(a.x, a.y, a.z);
    g.rotation.y = a.yaw + Math.PI;
    g.scale.y = lerp(g.scale.y, a.crouch && a.alive ? 0.76 : 1, 1 - Math.exp(-dt * 16));
    if (a.body.contact) a.body.contact.visible = a.y < 0.05;
    if (a.alive) {
      a.shotT -= dt;
      if (a.shotT <= 0) {
        if (a.speed > 0.8) {
          // направление бега относительно взгляда
          const fwd = (-Math.sin(a.yaw) * mvx - Math.cos(a.yaw) * mvz);
          const side = (Math.cos(a.yaw) * mvx - Math.sin(a.yaw) * mvz);
          if (Math.abs(fwd) + Math.abs(side) > 0.0001) {
            a.motion = Math.abs(side) > Math.abs(fwd) ? (side > 0 ? 'right' : 'left')
              : fwd < 0 ? 'back' : a.speed < 2.85 ? 'walk' : 'run';
          }
          a.body.play(a.motion || 'run');
        } else a.body.play(a.wid === 'knife' ? 'idleKnife' : 'idle');
      }
      // видимость врага для мини-карты
      if (a.team !== G.team && L.alive && Math.random() < 0.2) {
        if (SIM.lineOfSight(L.x, eyeH(), L.z, a.x, a.y + 1.5, a.z)) a.lastSeen = t;
      }
      // шаги врагов рядом
      if (a.speed > 3 && !a.crouch && Math.abs(a.y - SIM.groundAt(a.x, a.z, 0.1, a.y + 0.05)) < 0.08) {
        a.stepT = (a.stepT || 0) - dt;
        if (a.stepT <= 0) { a.stepT = clamp(1.68 / a.speed, 0.27, 0.46); sfx.step(a); }
      }
    }
    a.body.update(dt, a.pitch, a.speed);
    // имена союзников
    const mate = a.team === G.team && a.alive;
    if (mate && !a.tag) { a.tag = makeNameTag((a.bot ? 'BOT ' : '') + (nameOf(a.id) || ''), TEAM_COLOR[a.team]); scene.add(a.tag); a.tagName = nameOf(a.id); }
    if (a.tag) {
      a.tag.visible = mate;
      a.tag.position.set(a.x, a.y + 2.15, a.z);
      if (mate && nameOf(a.id) && a.tagName !== nameOf(a.id)) { removeTag(a); }
    }
  }
  // заряд
  const b = G.bomb;
  if (!bombMesh) { bombMesh = makeBombMesh(); scene.add(bombMesh); }
  bombMesh.visible = b.s === 'dropped' || b.s === 'planted' || b.s === 'defused';
  if (bombMesh.visible) bombMesh.position.set(b.x, SIM.groundAt(b.x, b.z, 0.1, 5), b.z);
  if (b.s === 'planted' && G.phase === 'planted') {
    G.beepT -= dt;
    const left = G.timer;
    if (G.beepT <= 0) {
      G.beepT = left > 10 ? 1 : left > 5 ? 0.5 : 0.22;
      sfx.beep(clamp(1 - Math.hypot(b.x - camera.position.x, b.z - camera.position.z) / 60, 0, 1));
      bombMesh.userData.led.visible = true;
      setTimeout(() => { if (bombMesh) bombMesh.userData.led.visible = false; }, 90);
    }
  }
}
function updateCamera(dt) {
  G.shake = Math.max(0, (G.shake || 0) - dt * 2);
  const sh = G.shake * 0.05;
  if (L.alive || G.phase === 'freeze') {
    camera.position.set(L.x, eyeH(), L.z);
    camera.rotation.set(L.pitch + rand(-sh, sh), L.yaw + rand(-sh, sh), 0);
    const w = WEAPONS[curWeapon()];
    const fov = L.aim ? (w.scope ? 20 : 56) : 72;
    if (Math.abs(camera.fov - fov) > 0.1) { camera.fov = lerp(camera.fov, fov, Math.min(1, dt * 18)); camera.updateProjectionMatrix(); }
    if (vm) {
      vm.visible = L.alive && !(L.aim && w.scope);
      equipment.animate(vm, Math.max(0.001, dt), w);
    }
    if (flash) { flash.visible = flashT > 0; flashT -= dt; }
    return;
  }
  // наблюдение за союзником
  if (camera.fov !== 72) { camera.fov = 72; camera.updateProjectionMatrix(); }
  const a = actors.get(G.spectate);
  if (!a || !a.alive) {
    if (G.spectate && (!a || !a.alive)) nextSpectate();
    camera.position.lerp(new THREE.Vector3(0, 60, 36), Math.min(1, dt * 2));
    camera.lookAt(0, 0, 0);
    return;
  }
  const back = 3.2;
  const tx = a.x + Math.sin(a.yaw) * back, tz = a.z + Math.cos(a.yaw) * back;
  const want = new THREE.Vector3(tx, a.y + 2.2, tz);
  const free = SIM.rayBoxes(a.x, a.y + 1.8, a.z, Math.sin(a.yaw), 0.1, Math.cos(a.yaw), back);
  if (free < back) want.set(a.x + Math.sin(a.yaw) * (free - 0.3), a.y + 2.1, a.z + Math.cos(a.yaw) * (free - 0.3));
  camera.position.lerp(want, Math.min(1, dt * 8));
  camera.lookAt(a.x - Math.sin(a.yaw) * 4, a.y + 1.4 + Math.sin(a.pitch || 0) * 4, a.z - Math.cos(a.yaw) * 4);
}

/* ======================= Одиночная игра (с ботами) ======================= */
function flushSoloEvents() {
  if (!G.match) return;
  const evs = G.match.events.splice(0);
  if (evs.length) handleEvents(evs);
}
let soloAcc = 0, boardAcc = 0;
function soloStep(dt) {
  const m = G.match;
  soloAcc += Math.min(dt, 0.1);
  while (soloAcc >= 0.05) {
    soloAcc -= 0.05;
    sendInput(0.05);
    m.tick(0.05);
    flushSoloEvents();
    applySnapshot(m.snapshot(), m.meState(G.myId));
  }
  boardAcc -= dt;
  if (boardAcc <= 0) { boardAcc = 0.5; G.board = m.board(); }
}
function startSolo() {
  lobby.reset();
  G.mode = 'solo';
  if (!ACC.nick) ACC.nick = 'Гость';
  buildMap(G.prefMap);
  G.match = new SIM.Match({ firstId: 100, botSkill: lobby.skill(), map: G.prefMap });
  G.match.infinite = !!SET.infinite;
  G.match.headsOnly = !!SET.headsOnly;
  G.myId = 1;
  G.lastRs = -1;
  G.match.addHuman(1, ACC.nick, G.prefTeam, ACC.owner);
  G.match.tick(0.05);
  flushSoloEvents();
  G.board = G.match.board();
  applySnapshot(G.match.snapshot(), G.match.meState(1));
  enterGame();
}

/* ======================= Онлайн ======================= */
function wsSend(o) { if (G.ws && G.ws.readyState === 1) G.ws.send(JSON.stringify(o)); }
function acceptMatch(m) {
  buildMap(m.map || 'sand');
  lobby.reset(); G.mode = 'net'; G.myId = m.id; G.team = m.team; G.board = m.board || []; G.lastRs = -1;
  if (m.account) saveAccount(null, m.account);
  $('netStatus').textContent = '';
  $('chatMsgs').innerHTML = '';
  enterGame();
  addChat('', 'Ты в комнате #' + m.room + ' · карта «' + MAP.name + '» · команда: ' + TEAM_NAME[m.team], '', false, true);
}
async function startNet(mode = 'casual') {
  if (mode === 'ranked' && G.ws && G.ws.readyState === 1 && G.queueMode) {
    wsSend({ type: 'cancel_queue' });
    return;
  }
  if (G.ws && G.ws.readyState === 1) return;
  if (!ACC.token) { showAuth('server'); return; }
  const button = $('btnNet');
  const rankedButton = $('btnRanked');
  const controls = [button, rankedButton, $('menuServer'), $('btnSolo'), $('btnLogout')];
  const disable = (disabled) => controls.forEach((element) => { element.disabled = disabled; });
  disable(true);
  $('netStatus').textContent = 'Подключение к серверу…';
  let base;
  const token = ACC.token;
  try {
    if (!manualServer) await serverReady;
    base = apiBase();
    if (ACC.server !== base) {
      logout();
      $('authErr').textContent = 'Войди в аккаунт выбранного сервера.';
      return;
    }
    await verifyServer(base);
  } catch (e) {
    $('netStatus').textContent = e.message;
    return;
  } finally {
    disable(false);
  }
  if (ACC.token !== token || G.running) return;
  disable(true);
  const url = base.replace(/^http/, 'ws') + '/ws';
  let ws;
  try { ws = new WebSocket(url); } catch (e) {
    $('netStatus').textContent = 'Не удалось открыть WebSocket игрового сервера.';
    disable(false);
    return;
  }
  G.ws = ws;
  let welcomed = false;
  let failure = 'Не удалось подключиться к матчу. Проверь, что сервер принимает WebSocket.';
  const failT = setTimeout(() => {
    failure = 'Сервер не подтвердил вход в матч. Попробуй снова.';
    ws.close();
  }, 10000);
  G.queueMode = mode === 'ranked';
  if (rankedButton) rankedButton.textContent = G.queueMode ? 'Отменить поиск' : 'Рейтинговый матч';
  ws.onopen = () => ws.send(JSON.stringify({ type: 'join', token, team: G.prefTeam, map: G.prefMap, mode }));
  ws.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (m.type === 'queue' && m.state === 'searching') {
      clearTimeout(failT);
      G.queueMode = true;
      disable(false);
      button.disabled = true;
      $('btnSolo').disabled = true;
      $('menuServer').disabled = true;
      $('btnLogout').disabled = true;
      if (rankedButton) rankedButton.textContent = 'Отменить поиск';
      $('netStatus').textContent = 'Поиск рейтингового матча · ' + m.players + ' / ' + m.required + ' игроков';
    } else if (m.type === 'queue' && (m.state === 'cancelled' || m.state === 'error')) {
      G.queueMode = false;
      if (rankedButton) rankedButton.textContent = 'Рейтинговый матч';
      $('netStatus').textContent = m.state === 'cancelled' ? 'Поиск отменён.' : (m.error || 'Не удалось найти матч.');
      disable(false);
      if (G.ws === ws) { G.ws = null; ws.close(); }
    } else if (m.type === 'welcome') {
      G.queueMode = false;
      if (rankedButton) rankedButton.textContent = 'Рейтинговый матч';
      welcomed = true; clearTimeout(failT);
      disable(false);
      acceptMatch(m);
    } else if (m.type === 's') {
      applySnapshot(m, m.me);
    } else if (m.type === 'ev') handleEvents(m.l);
    else if (m.type === 'board') G.board = m.l;
    else if (m.type === 'chat') { if (m.sys) addChat('', m.text, '', false, true); else addChat(m.from, m.text, TEAM_COLOR[m.team], m.owner); }
    else if (m.type === 'pong') G.rtt = Math.round(performance.now() - m.t);
    else if (m.type === 'reload') {
      const w = WEAPONS[m.w];
      if (w && m.w === curWeapon()) { L.reloadT = Number(m.duration) || w.reload; L.aim = false; sfx.reload('release', w); }
    }
    else if (m.type === 'buyerr') toast(m.msg);
    else if (m.type === 'auth_error') { failure = m.error; logout(); $('authErr').textContent = m.error; ws.close(); }
    else if (m.type === 'kicked') { toast(m.reason); leaveGame(); }
  };
  ws.onclose = () => {
    clearTimeout(failT);
    disable(false);
    if (G.ws !== ws) return;
    G.ws = null;
    G.queueMode = false;
    if (rankedButton) rankedButton.textContent = 'Рейтинговый матч';
    if (G.mode === 'net' && G.running) { toast('Соединение с сервером потеряно'); leaveGame(); }
    else if (!welcomed) $('netStatus').textContent = failure;
  };
}

/* ======================= Вход в игру / выход ======================= */
function enterGame() {
  G.running = true;
  $('updateBar').classList.add('inMatch');
  if (UPD.ready) readyUpdate(UPD.ready);
  G.paused = false; G.matchOver = false;
  ['menu', 'auth', 'matchEnd', 'pauseOv', 'board', 'infoOv', 'settings'].forEach((id) => $(id).classList.add('hidden'));
  $('hud').classList.remove('hidden'); $('controls').classList.remove('hidden');
  requestAnimationFrame(lobby.layout);
  $('fireBtnL').classList.toggle('hidden', !SET.leftFire || !isTouch);
  if (!isTouch) { $('stickZone').classList.add('hidden'); ['fireBtn', 'aimBtn', 'jumpBtn', 'crouchBtn', 'reloadBtn'].forEach((id) => $(id).classList.add('hidden')); }
  showcase.group && (showcase.group.visible = false);
  for (const a of actors.values()) a.body.group.visible = true;
  if (G.mode === 'net') {
    L.slot = 2; L.inv = [null, SIM.defaultPistol(G.team)];
  }
  L.aim = false; L.fireHeld = false; L.use = false;
  buildViewmodel(); updateSlotsUI();
  try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); } catch (e) {}
  try { if (isTouch && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); } catch (e) {}
  audio();
}
function leaveGame() {
  sfx.stop();
  G.running = false; G.paused = false;
  $('updateBar').classList.remove('inMatch');
  if (G.ws) { const w = G.ws; G.ws = null; try { w.close(); } catch (e) {} }
  G.mode = ''; G.match = null; G.me = null; G.snap = null;
  for (const id of [...actors.keys()]) removeActor(id);
  equipment.remove(vm); vm = null; flash = null;
  while (fx.length) removeFx(fx.length - 1);
  if (bombMesh) bombMesh.visible = false;
  if (document.pointerLockElement) document.exitPointerLock();
  ['hud', 'controls', 'matchEnd', 'pauseOv', 'board', 'buyMenu', 'chatPanel', 'roundMsg'].forEach((id) => $(id).classList.add('hidden'));
  camera.fov = 72; camera.updateProjectionMatrix();
  buildMap(G.prefMap); buildShowcase();
  showMenu();
  if (ACC.token) api('/api/me').then((r) => saveAccount(null, r.account)).catch(() => {});
}

/* ======================= Главное меню ======================= */
const showcase = { group: null, body: null, yaw: 0, idx: 0, t: 0 };
const SHOW_LIST = [['ct', 0], ['t', 0], ['ct', 1], ['t', 1], ['ct', 2], ['t', 2]];
function scRot(x, z) { const a = MAP.showcase.a; return [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)]; }
function buildShowcase() {
  equipment.remove(showcase.group);
  const [team, v] = SHOW_LIST[showcase.idx % SHOW_LIST.length];
  const body = makeBody(team, v, 'menu');
  body.setWeapon(team === 't' ? 'storm' : 'falcon');
  body.play('rest');
  const g = new THREE.Group();
  g.add(body.group);
  const fill = new THREE.PointLight(0xffebd8, 1.65, 3.2);
  fill.position.set(-0.88, 1.98, 1.2);
  g.add(fill);
  g.position.set(MAP.showcase.x, 0, MAP.showcase.z);
  scene.add(g);
  showcase.group = g; showcase.body = body;
  $('opName').textContent = body.name;
  $('opTeam').textContent = TEAM_NAME[team];
  $('opTeam').style.color = TEAM_COLOR[team];
}
function menuCamera(dt) {
  showcase.t += dt;
  const S0 = MAP.showcase, sx = S0.x, sz = S0.z;
  // камера чуть левее, чтобы боец был справа от меню
  const c = scRot(-1.44, 0.71), l = scRot(-0.22, -1.03);
  camera.position.set(sx + c[0], 1.26 + Math.sin(showcase.t * 0.4) * 0.04, sz + c[1]);
  camera.lookAt(sx + l[0], 1.18, sz + l[1]);
  if (showcase.body) {
    showcase.group.position.set(sx, 0, sz);
    showcase.group.rotation.y = showcase.yaw - Math.PI / 2 + 0.72 + S0.a + Math.sin(showcase.t * 0.35) * 0.16;
    showcase.body.update(dt);
  }
}
// Device-local collection. Match cash and cosmetic credits stay separate.
const collection = (() => {
  const skins = [
    ['ember','Янтарь',0], ['ice','Лёд',0], ['graphite','Графит',0],
    ['orchid','Неон',200], ['toxic','Кислота',350], ['sunset','Закат',500],
    ['tide','Прилив',150], ['ruby','Разлом',400], ['solar','Зенит',600]
  ];
  const data = Object.assign({credits:250, owned:[], training:null}, JSON.parse(localStorage.getItem('bp_collection') || '{}'));
  const save = () => localStorage.setItem('bp_collection',JSON.stringify(data));
  function options() {
    $('setFinish').innerHTML = skins.filter(([id,,price]) => !price || data.owned.includes(id))
      .map(([id,name]) => '<option value="'+id+'">'+name+'</option>').join('');
    $('setFinish').value = SET.finish;
  }
  const owns = id => skins.some(([key,,price]) => key === id && (!price || data.owned.includes(id)));
  function trade(id, action) {
    const item = skins.find(([key])=>key===id);
    if (!item) return;
    const price = item[2];
    if (action === 'sell' && price && owns(id)) {
      data.owned = data.owned.filter(key=>key!==id);
      data.credits += Math.floor(price * .7);
      if (SET.finish === id) SET.finish = 'ember';
    } else if (action === 'buy' && !owns(id) && price <= data.credits) {
      data.credits -= price;
      data.owned.push(id);
      SET.finish = id;
    } else if (action === 'equip' && owns(id)) SET.finish = id;
    else return;
    save(); saveSettings(); options(); buildShowcase(); sfx.buy();
  }
  function reward(win) {
    if (G.mode === 'solo' && (G.match.infinite || G.match.headsOnly)) return 0;
    const amount = win ? 50 : 20;
    data.credits += amount;
    if (G.mode==='solo' && G.match) {
      G.board = G.match.board();
      data.training = G.board.map(p=>({nick:p.n,bot:p.b,kills:p.k,deaths:p.d,me:p.id===G.myId,score:p.k*10-p.d*3}))
        .sort((a,b)=>b.score-a.score || b.kills-a.kills);
    }
    save();
    return amount;
  }
  function rows(list) {
    return list.map((p,i)=>'<div class="rankRow" '+(p.me?'style="color:#ffb044"':'')+'><b>'+(i+1)+'</b><span>'+
      (p.bot?'BOT · ':'')+esc(p.nick)+'</span><span>'+p.kills+' / '+p.deaths+'</span><b>'+(p.rating??p.score)+' ELO</b></div>').join('');
  }
  async function ranking(){
    const local = data.training ? rows(data.training) : 'Заверши раунд с ботами, чтобы увидеть места игроков.';
    info('РЕЙТИНГ', '<b>СЕРВЕР · ТОП 20</b><div id="netRanks">Загрузка…</div><br><b>ПОСЛЕДНЯЯ ТРЕНИРОВКА</b><div>Тренировочная статистика не влияет на соревновательный рейтинг.</div>'+local);
    const target=$('netRanks');
    try {
      const r=await api('/api/top');
      target.innerHTML=r.top.length ? '<div>ELO · старт 1000 · учитываются только рейтинговые матчи 5×5</div>'+rows(r.top.slice(0,20).map(p=>({...p,me:p.nick===ACC.nick,score:p.rating??p.score??1000}))) : 'На сервере пока нет игроков.';
    } catch { target.textContent='Сервер недоступен. Таблица тренировок работает без сети.'; }
  }
  return {options,skins,owns,trade,get credits(){return data.credits;},reward,ranking};
})();

function levelOf(st) {
  const xp = (st.kills || 0) * 10 + (st.wins || 0) * 100 + (st.roundWins || 0) * 20 + (st.plants || 0) * 15 + (st.defuses || 0) * 25;
  const lvl = Math.floor(Math.sqrt(xp / 120)) + 1;
  const a = (lvl - 1) * (lvl - 1) * 120, b = lvl * lvl * 120;
  return { lvl, frac: (xp - a) / (b - a) };
}
function updateMenuHeader() {
  const st = ACC.stats || {};
  const lv = levelOf(st);
  $('lvlNum').textContent = lv.lvl;
  $('xpBar').style.width = Math.round(lv.frac * 100) + '%';
  const kd = st.deaths ? (st.kills / st.deaths).toFixed(2) : (st.kills || 0).toFixed(2);
  $('accStats').textContent = (ACC.local ? 'На устройстве · ' : '') + 'ELO ' + (st.rating || 1000) + '  ·  K/D ' + kd + '  ·  Побед ' + (st.wins || 0) + '  ·  Матчей ' + (st.matches || 0);
}
async function refreshWorkshop() {
  const target = $('workshopItems');
  target.replaceChildren();
  try {
    const response = await api('/api/workshop');
    if (response.serverName) $('workshopTitle').textContent = 'Мастерская сервера ' + response.serverName;
    if (!response.items?.length) { target.textContent = 'Пока ничего не загружено.'; return; }
    for (const item of response.items) {
      const row = document.createElement('div'); row.className = 'workshopItem';
      const details = document.createElement('div');
      const title = document.createElement('b'); title.textContent = (item.type === 'model' ? '3D · ' : 'Плагин · ') + item.name;
      const sub = document.createElement('small');
      sub.textContent = (item.version ? 'v' + item.version + ' · ' : '') + (item.description || Math.ceil(item.size / 1024) + ' КБ');
      details.append(title, sub);
      const link = document.createElement('a'); link.href = apiBase() + item.url; link.target = '_blank'; link.rel = 'noopener'; link.textContent = 'Скачать';
      row.append(details, link); target.appendChild(row);
    }
  } catch (error) { target.textContent = error.message; }
}
function setupWorkshop() {
  const dialog = $('workshopDialog'), type = $('workshopType'), file = $('workshopFile');
  $('btnWorkshop').onclick = () => {
    if (!(ACC.owner && ACC.token)) return toast('Войди на сервер под аккаунтом YT_Tyronik');
    $('workshopError').textContent = '';
    dialog.showModal(); refreshWorkshop();
  };
  $('workshopClose').onclick = () => dialog.close();
  type.onchange = () => { file.accept = type.value === 'model' ? '.glb,model/gltf-binary' : '.json,application/json'; };
  $('workshopForm').onsubmit = async event => {
    event.preventDefault();
    const selected = file.files[0];
    if (!selected) { $('workshopError').textContent = 'Выбери файл для загрузки.'; return; }
    if (selected.size > 12 * 1024 * 1024) { $('workshopError').textContent = 'Файл больше 12 МБ.'; return; }
    if (type.value === 'model' && !selected.name.toLowerCase().endsWith('.glb')) { $('workshopError').textContent = 'Нужна бинарная модель .glb (glTF 2.0).'; return; }
    if (type.value === 'plugin' && !selected.name.toLowerCase().endsWith('.json')) { $('workshopError').textContent = 'Нужен JSON-манифест плагина.'; return; }
    $('workshopUpload').disabled = true; $('workshopError').textContent = 'Загружаю на Public…';
    try {
      const bytes = new Uint8Array(await selected.arrayBuffer());
      let binary = '';
      for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
      const result = await api('/api/workshop/upload', {
        type: type.value, name: $('workshopName').value.trim(), data: btoa(binary)
      });
      $('workshopError').textContent = 'Загружено: ' + result.item.name;
      file.value = ''; $('workshopName').value = '';
      await refreshWorkshop();
    } catch (error) { $('workshopError').textContent = error.message; }
    finally { $('workshopUpload').disabled = false; }
  };
}

function showMenu() {
  if (UPD.ready) readyUpdate(UPD.ready);
  $('auth').classList.add('hidden');
  $('menu').classList.remove('hidden');
  if (showcase.group) showcase.group.visible = true; else buildShowcase();
  applyAccount();
  hub.open("play");
}
function info(title, html) {
  $('infoTitle').textContent = title;
  $('infoBody').innerHTML = html;
  $('infoOv').classList.remove('hidden');
}
const HELP = '<b>Цель.</b> Две команды по 5 бойцов. <span style="color:var(--t)">Налётчики</span> закладывают заряд на точке <b>A</b> или <b>B</b>, ' +
  '<span style="color:var(--ct)">спецназ</span> защищает точки и обезвреживает заряд. Побеждает команда, первой выигравшая 8 раундов.<br>' +
  '<b>Раунд.</b> 6 секунд закупки (на базе можно докупаться ещё 25 секунд), затем 1:55 на бой. Заряд взрывается через 40 секунд.<br>' +
  '<b>Деньги.</b> $800 на старте, $300 за убийство (ПП — $600, дробовик — $900, нож — $1500), $3250+ за победу, $1400–$3400 за поражение.<br>' +
  '<b>Управление.</b> Левый джойстик — ходьба, свайп справа — обзор, кнопка с перекрестием — огонь (можно водить пальцем прямо по кнопке), ◎ — прицел, ⤒ — прыжок, ⤓ — присесть, ↻ — перезарядка, ЗАРЯД — установить/обезвредить (держать).<br>' +
  '<b>Осмотр.</b> Нажми ещё раз на выбранный слот или клавишу F. Оформление оружия меняется в настройках.<br>' +
  '<b>Компьютер.</b> WASD, мышь, ЛКМ — огонь, ПКМ — прицел, R, Q — предыдущий слот, Пробел, C, E, B — закупка, Tab — счёт.';

function selectMap(id, quiet) {
  G.prefMap = id;
  localStorage.setItem('bp_map', id);
  document.querySelectorAll('#mapPick button').forEach((b) => b.classList.toggle('sel', b.dataset.map === id));
  $('mapSub').textContent = '5 × 5   /   ' + SIM.MAPS[id].name.toUpperCase();
  if (!G.running) { buildMap(id); buildShowcase(); }
}
function setupMenu() {
  document.querySelectorAll('#teamPick button').forEach((b) => {
    b.onclick = () => {
      sfx.click();
      document.querySelectorAll('#teamPick button').forEach((x) => x.classList.toggle('sel', x === b));
      G.prefTeam = b.dataset.team;
      localStorage.setItem('bp_team', G.prefTeam);
    };
  });
  G.prefTeam = localStorage.getItem('bp_team') || 'auto';
  document.querySelectorAll('#teamPick button').forEach((x) => x.classList.toggle('sel', x.dataset.team === G.prefTeam));
  G.prefMap = localStorage.getItem('bp_map') || 'sand';
  if (!SIM.MAPS[G.prefMap]) G.prefMap = 'sand';
  const mp = $('mapPick');
  SIM.MAP_IDS.forEach((id) => {
    const b = document.createElement('button');
    b.dataset.map = id;
    b.innerHTML = '<img alt="" src="assets/fps/'+id+'-view.jpg"><b>'+SIM.MAPS[id].name+'</b>';
    b.title = SIM.MAPS[id].desc;
    b.onclick = () => { sfx.click(); selectMap(id); };

    mp.appendChild(b);
  });
  hub.init();
  setupWorkshop();
  selectMap(G.prefMap, true);

  $('btnNet').onclick = () => { sfx.click(); audio(); startNet('casual'); };
  $('btnRanked').onclick = () => { sfx.click(); audio(); startNet('ranked'); };
  $('btnSolo').onclick = () => { sfx.click(); audio(); startSolo(); };

  $('btnHelp').onclick = () => { sfx.click(); info('КАК ИГРАТЬ', HELP); };
  $('infoClose').onclick = () => { sfx.click(); $('infoOv').classList.add('hidden'); };
  collection.options();
  $('btnTop').onclick = () => { sfx.click(); collection.ranking(); };

  const openSettings = () => {
    $('setSight').value = SET.sight;
    $('setRadar').checked = SET.rotateRadar;
    $('setFinish').value = SET.finish; $('setSens').value = SET.sens; $('setVol').value = SET.vol; $('setHQ').checked = SET.hq; $('setLeftFire').checked = SET.leftFire;
    $('settings').classList.remove('hidden');
    lobby.sms();
  };
  $('btnSettings').onclick = () => { sfx.click(); openSettings(); };
  $('btnSettings2').onclick = () => { sfx.click(); openSettings(); };
  $('setSight').onchange = e => { SET.sight = e.target.value; saveSettings(); };
  $('setRadar').onchange = e => { SET.rotateRadar = e.target.checked; saveSettings(); };
  $('setSens').oninput = () => { SET.sens = +$('setSens').value; saveSettings(); };
  $('setVol').oninput = () => { SET.vol = +$('setVol').value; sfx.volume(); saveSettings(); };
  $('setFinish').onchange = () => {
    SET.finish = $('setFinish').value;
    saveSettings();
    if (G.running) buildViewmodel();
    else { buildShowcase(); hub.sync(); }
  };
  $('setHQ').onchange = () => { SET.hq = $('setHQ').checked; saveSettings(); applyQuality(); };
  $('setLeftFire').onchange = () => { SET.leftFire = $('setLeftFire').checked; saveSettings(); if (G.running) $('fireBtnL').classList.toggle('hidden', !SET.leftFire || !isTouch); };
  $('setClose').onclick = () => { sfx.click(); $('settings').classList.add('hidden'); };
  $('btnResume').onclick = () => { sfx.click(); $('pauseOv').classList.add('hidden'); G.paused = false; };
  $('btnQuit').onclick = () => { sfx.click(); leaveGame(); };
  $('buyClose').onclick = () => { sfx.click(); closeBuy(); };
  $('boardClose').onclick = () => { sfx.click(); showBoard(false); };
  $('meAgain').onclick = () => { sfx.click(); $('matchEnd').classList.add('hidden'); };
  $('meMenu').onclick = () => { sfx.click(); leaveGame(); };
  $('deathCam').style.pointerEvents = 'auto';
  $('deathCam').onclick = () => nextSpectate();
}

/* ======================= Главный цикл ======================= */
let lastT = performance.now(), hudT = 0, mmT = 0;
function frame() {
  requestAnimationFrame(frame);
  const t = performance.now();
  const dt = Math.min(0.1, (t - lastT) / 1000);
  lastT = t;
  if (!$('auth').classList.contains('hidden')) return;
  if (!G.running && hub.active()) { hub.frame(dt); return; }
  if (G.running) {
    if (!(G.mode === 'solo' && G.paused)) updateLocal(dt);
    if (G.mode === 'solo' && !G.paused) soloStep(dt);
    if (G.mode === 'net') {
      G.sendT -= dt;
      if (G.sendT <= 0) { G.sendT = 1 / 15; sendInput(1 / 15); }
      G.pingT -= dt;
      if (G.pingT <= 0) { G.pingT = 2; wsSend({ type: 'ping', t: performance.now(), rtt: G.rtt }); }
    }
    updateActors(dt);
    updateCamera(dt);
    updateFx(dt);
    hudT -= dt;
    if (hudT <= 0) { hudT = 0.08; updateHud(); updateSlotsUI(); if (!L.alive) updateDeathCam(); }
    mmT -= dt;
    if (mmT <= 0) { mmT = 0.12; drawMinimap(); }
  } else if (window.DEBUG_CAM) {
    window.DEBUG_CAM(dt);
  } else {
    menuCamera(dt);
    updateFx(dt);
  }
  renderer.render(scene, camera);
  renderHands();
}

/* ======================= Запуск ======================= */
async function boot() {
  initThree();
  checkOrientation();
  await loadAll();
  buildMap(localStorage.getItem('bp_map') || 'sand');
  lobby.init();
  setupControls();
  setupMenu();
  setupChat();
  setupAuth();
  directRooms.init();
  setupAutoUpdate();
  $('loader').classList.add('hidden');
  frame();
}
boot();
