"use strict";
/* ============================================================================
   LOOT DASH — копы и грабители (Android + iPhone)
   Грабители чистят банк и магазины и уносят деньги в фургон.
   Копы догоняют и арестовывают. Раунд 2:30, побеждает банда с большим кушем.
   Всё 3D генерируется кодом (Three.js), сеть — WebSocket (server.js).
   ============================================================================ */

/* ---------- Утилиты ---------- */
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const now = () => performance.now();
const money = (n) => '$' + Math.round(n).toLocaleString('ru-RU');

/* ---------- Константы мира ---------- */
const MAP = 56;                 // граница карты
const ROUND_MS = 150000;        // 2:30
const DEPOSIT = { x: -28, z: -18.5, r: 5.2 };
const ACCENT_COLORS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#06b6d4', '#f8fafc'];

/* ---------- Состояние ---------- */
const S = {
  mode: 'menu',                 // menu | solo | net
  running: false, paused: false, over: false,
  role: 'robber',
  name: 'Игрок', color: '#ef4444',
  money: 0, carried: 0, arrests: 0,
  stamina: 100, sprinting: false,
  jailUntil: 0, roundEnds: 0,
  action: 0, actionTarget: null,
  sound: true, unread: 0,
  myId: null, ws: null, wsOk: false,
  lastPosSent: 0, dead: false,
  skin: { cop: 0, robber: 0 }
};
try { Object.assign(S.skin, JSON.parse(localStorage.getItem('ld_skin') || '{}')); } catch (e) {}

/* ---------- Звук ---------- */
let AC = null;
function beep(f, d, type = 'square', v = 0.1, slide = 0) {
  if (!S.sound) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = f;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, f + slide), AC.currentTime + d);
    g.gain.setValueAtTime(v, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + d);
    o.connect(g); g.connect(AC.destination); o.start(); o.stop(AC.currentTime + d);
  } catch (e) { /* без звука */ }
}
const sfx = {
  tick() { beep(520, 0.06, 'square', 0.06); },
  cash() { beep(720, 0.12, 'sine', 0.12); setTimeout(() => beep(1080, 0.16, 'sine', 0.12), 90); },
  alarm() { beep(880, 0.18, 'square', 0.07); setTimeout(() => beep(660, 0.18, 'square', 0.07), 180); },
  arrest() { beep(700, 0.22, 'sawtooth', 0.11, 400); setTimeout(() => beep(1100, 0.3, 'sawtooth', 0.09), 160); },
  jail() { beep(180, 0.5, 'sawtooth', 0.14, -90); },
  click() { beep(600, 0.06, 'square', 0.07); },
  msg() { beep(760, 0.08, 'sine', 0.06); },
  win() { [660, 880, 1320].forEach((f, i) => setTimeout(() => beep(f, 0.22, 'square', 0.1), i * 130)); }
};

/* ---------- Three.js ---------- */
let scene, camera, renderer, clock;
const solids = [];          // {x,z,w,d} препятствия для коллизий
const lootPoints = [];      // точки ограбления
const decor = [];           // декор для анимации
const bots = [];
const playerParts = {};
let localRig = null;
let player = null;
let playerRing = null;
const peerMap = new Map();  // id -> {obj,parts,label,x,z,tx,tz,role,name,score}

const SKIN = 0xf2c48b;
const ROAD = 0x2c3038;
const WALK = 0x9aa3ad;
const GRASS = 0x3f7d2e;

function mat(color, opts = {}) { return new THREE.MeshLambertMaterial(Object.assign({ color }, opts)); }
function box(w, h, d, color, opts) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts));
  m.castShadow = true; m.receiveShadow = true; return m;
}


/* ---------- 3D-модели (GLB, скачаны из CC0-наборов Kenney) ---------- */
const MODEL_BASE = 'assets/models/';
const MODEL = {};          // key -> THREE.Object3D
const CLIPS = {};          // key -> [AnimationClip]
const MODEL_LIST = {
  'char-a': 'characters/char-a.glb', 'char-b': 'characters/char-b.glb',
  'char-c': 'characters/char-c.glb', 'char-d': 'characters/char-d.glb',
  'char-e': 'characters/char-e.glb',
  // люди: полиция и грабители (Quaternius Ultimate Modular Men, CC0, 24 анимации)
  'p-swat': 'people/swat.glb', 'p-casual': 'people/casual.glb',
  'p-hoodie': 'people/hoodie.glb', 'p-punk': 'people/punk.glb',
  'building-small-a': 'city/building-small-a.glb', 'building-small-b': 'city/building-small-b.glb',
  'building-small-c': 'city/building-small-c.glb', 'building-small-d': 'city/building-small-d.glb',
  'building-garage': 'city/building-garage.glb',
  'grass-trees': 'city/grass-trees.glb', 'grass-trees-tall': 'city/grass-trees-tall.glb',
  'pavement-fountain': 'city/pavement-fountain.glb',
  'police': 'cars/police.glb', 'van': 'cars/van.glb', 'sedan': 'cars/sedan.glb',
  'taxi': 'cars/taxi.glb', 'suv': 'cars/suv.glb',
  'pistol': 'weapons/pistol.glb', 'knife': 'weapons/knife.glb',
  // центр города: офисы и небоскрёбы (Kenney City Kit Commercial, CC0)
  'dt-a': 'downtown/building-a.glb', 'dt-b': 'downtown/building-b.glb', 'dt-c': 'downtown/building-c.glb',
  'dt-d': 'downtown/building-d.glb', 'dt-e': 'downtown/building-e.glb', 'dt-f': 'downtown/building-f.glb',
  'dt-g': 'downtown/building-g.glb', 'dt-h': 'downtown/building-h.glb',
  'sky-a': 'downtown/building-skyscraper-a.glb', 'sky-b': 'downtown/building-skyscraper-b.glb',
  'sky-c': 'downtown/building-skyscraper-c.glb', 'sky-d': 'downtown/building-skyscraper-d.glb',
  'sky-e': 'downtown/building-skyscraper-e.glb',
  'awning': 'downtown/detail-awning.glb', 'parasol': 'downtown/detail-parasol-a.glb',
  // транспорт (Kenney Car Kit, CC0)
  'ambulance': 'cars/ambulance.glb', 'firetruck': 'cars/firetruck.glb', 'truck': 'cars/truck.glb',
  'delivery': 'cars/delivery.glb', 'garbage-truck': 'cars/garbage-truck.glb',
  'sedan-sports': 'cars/sedan-sports.glb', 'hatchback-sports': 'cars/hatchback-sports.glb',
  'cone': 'cars/cone.glb', 'crate': 'cars/box.glb',
  // дороги, фонари, стройка (Kenney City Kit Roads, CC0)
  'r-straight': 'roads/road-straight.glb', 'r-cross': 'roads/road-crossroad-line.glb',
  'r-t': 'roads/road-intersection-line.glb', 'r-bend': 'roads/road-bend.glb', 'r-zebra': 'roads/road-crossing.glb',
  'lamp': 'roads/light-square.glb', 'lamp2': 'roads/light-curved.glb',
  'c-cone': 'roads/construction-cone.glb', 'c-barrier': 'roads/construction-barrier.glb', 'c-light': 'roads/construction-light.glb',
  'plaza': 'roads/tile-low.glb',
  // жилой район (Kenney City Kit Suburban, CC0)
  'house-a': 'suburb/building-type-a.glb', 'house-b': 'suburb/building-type-b.glb', 'house-c': 'suburb/building-type-c.glb',
  'house-d': 'suburb/building-type-d.glb', 'house-e': 'suburb/building-type-e.glb', 'house-f': 'suburb/building-type-f.glb',
  'house-g': 'suburb/building-type-g.glb', 'house-h': 'suburb/building-type-h.glb',
  'fence': 'suburb/fence-low.glb', 'tree-l': 'suburb/tree-large.glb', 'tree-s': 'suburb/tree-small.glb', 'planter': 'suburb/planter.glb',
  // улица (Kenney Retro Urban Kit, CC0)
  'bench': 'urban/detail-bench.glb', 'dumpster': 'urban/detail-dumpster-closed.glb', 'dumpster-o': 'urban/detail-dumpster-open.glb',
  'traffic-light': 'urban/detail-light-traffic.glb', 'barrier': 'urban/detail-barrier-type-a.glb',
  'tree-park': 'urban/tree-park-large.glb', 'tree-pine': 'urban/tree-pine-large.glb', 'shrub': 'urban/tree-shrub.glb',
  'cargo-truck': 'urban/truck-green-cargo.glb', 'pallet': 'urban/pallet.glb'
};
const BUILDING_KEYS = ['building-small-a', 'building-small-b', 'building-small-c', 'building-small-d', 'building-garage',
  'dt-a', 'dt-b', 'dt-c', 'dt-d', 'dt-e', 'dt-f', 'dt-g', 'dt-h'];
const SKY_KEYS = ['sky-a', 'sky-b', 'sky-c', 'sky-d', 'sky-e'];
const CAR_KEYS = ['sedan', 'taxi', 'suv', 'police', 'sedan-sports', 'hatchback-sports'];
const TRAFFIC_KEYS = ['taxi', 'sedan', 'suv', 'sedan-sports', 'hatchback-sports', 'delivery', 'truck',
  'ambulance', 'firetruck', 'garbage-truck', 'van'];

function modelReady(key) { return !!(MODEL[key] && MODEL[key].isObject3D); }

function preloadModels() {
  return new Promise((resolve) => {
    if (typeof THREE.GLTFLoader !== 'function') { resolve(); return; }
    const keys = Object.keys(MODEL_LIST);
    let done = 0, finished = false;
    const finish = () => { if (!finished) { finished = true; resolve(); } };
    const tick = () => {
      done++;
      const bar = $('loadBar'), txt = $('loadText');
      if (bar) bar.style.width = Math.round((done / keys.length) * 100) + '%';
      if (txt) txt.textContent = 'Загрузка моделей… ' + done + '/' + keys.length;
      if (done >= keys.length) finish();
    };
    const loader = new THREE.GLTFLoader();
    keys.forEach((k) => {
      loader.load(MODEL_BASE + MODEL_LIST[k], (gltf) => {
        MODEL[k] = gltf.scene;
        CLIPS[k] = gltf.animations || [];
        MODEL[k].traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        tick();
      }, undefined, () => tick());
    });
    setTimeout(finish, 20000);
  });
}

function fitObject(obj, scale) {
  obj.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3(); bb.getSize(size);
  return { bb, size, scale };
}

/* ---------- Персонаж ---------- */
function makeBoxCharacter(role, accent) {
  const g = new THREE.Group();
  const isCop = role === 'cop';
  const torsoColor = isCop ? 0x1d4ed8 : 0x1f2937;
  const legColor = isCop ? 0x1e3a8a : 0x111827;

  const torso = box(1.0, 0.92, 0.56, torsoColor);
  torso.position.y = 1.28; g.add(torso);

  // акцентная полоса на груди
  const stripe = box(1.02, 0.14, 0.58, accent);
  stripe.position.y = 1.5; g.add(stripe);

  if (isCop) {
    const vest = box(1.04, 0.42, 0.6, 0x1e40af);
    vest.position.y = 1.12; g.add(vest);
    const badge = box(0.18, 0.2, 0.04, 0xffd23f);
    badge.position.set(-0.3, 1.42, 0.3); g.add(badge);
    const radio = box(0.12, 0.3, 0.12, 0x111827);
    radio.position.set(0.42, 1.35, 0.14); g.add(radio);
  } else {
    const pouch = box(0.24, 0.24, 0.16, 0x0b0f19);
    pouch.position.set(0.34, 1.02, 0.3); g.add(pouch);
  }

  const head = box(0.68, 0.66, 0.66, SKIN);
  head.position.y = 2.1; g.add(head);

  // глаза
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
  [-0.15, 0.15].forEach((x) => {
    const e = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.03), eyeMat);
    e.position.set(x, 2.14, 0.34); g.add(e);
  });

  if (isCop) {
    const cap = box(0.76, 0.2, 0.76, 0x172554);
    cap.position.y = 2.5; g.add(cap);
    const visor = box(0.8, 0.08, 0.34, 0x0b1120);
    visor.position.set(0, 2.42, 0.36); g.add(visor);
    const capBadge = box(0.16, 0.1, 0.04, 0xffd23f);
    capBadge.position.set(0, 2.5, 0.4); g.add(capBadge);
  } else {
    // маска грабителя
    const mask = box(0.72, 0.22, 0.06, 0x0b0f19);
    mask.position.set(0, 2.12, 0.34); g.add(mask);
    const beanie = box(0.74, 0.22, 0.74, 0x111827);
    beanie.position.y = 2.5; g.add(beanie);
  }

  const legG = new THREE.BoxGeometry(0.34, 0.86, 0.36);
  const legL = new THREE.Mesh(legG, mat(legColor)); legL.position.set(-0.24, 0.43, 0); legL.castShadow = true; g.add(legL);
  const legR = new THREE.Mesh(legG, mat(legColor)); legR.position.set(0.24, 0.43, 0); legR.castShadow = true; g.add(legR);

  const armG = new THREE.BoxGeometry(0.28, 0.8, 0.3);
  const armL = new THREE.Mesh(armG, mat(torsoColor)); armL.position.set(-0.65, 1.26, 0); armL.castShadow = true; g.add(armL);
  const armR = new THREE.Mesh(armG, mat(torsoColor)); armR.position.set(0.65, 1.26, 0); armR.castShadow = true; g.add(armR);

  // сумка с деньгами (появляется, когда несёшь куш)
  const bag = new THREE.Group();
  const bagBody = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), mat(0xd9a400));
  bagBody.position.y = 1.35; bag.add(bagBody);
  const bagTag = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.03), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  bagTag.position.set(0, 1.4, 0.32); bag.add(bagTag);
  bag.position.set(0, 0.15, -0.52);
  bag.visible = false; g.add(bag);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.62, 0.82, 24),
    new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; g.add(ring);

  return { group: g, parts: { legL, legR, armL, armR, bag, ring, head, torso }, phase: 0, gl: false, update: () => {} };
}

/* ---------- Персонаж ---------- */
// Варианты внешности: модель + перекраска материалов
const PEOPLE = {
  cop: [
    { key: 'p-swat', name: 'Спецназ' },
    { key: 'p-casual', name: 'Патрульный', recolor: { White: 0x1e3a8a, LightBlue: 0x111827, Red_Dark: 0x1e3a8a, LightBrown: 0x0f172a, Hair: 0x1f2937 } }
  ],
  robber: [
    { key: 'p-hoodie', name: 'Худи', recolor: { Purple: 0x1f2937, White: 0x111827, LightBlue: 0x374151 } },
    { key: 'p-punk', name: 'Панк' },
    { key: 'p-hoodie', name: 'Худи-красный', recolor: { Purple: 0x7f1d1d, LightBlue: 0x1f2937 } }
  ]
};
// названия анимаций игры → клипы модели
const CLIP_ALIAS = {
  idle: ['Idle', 'Idle_Neutral', 'idle'],
  walk: ['Walk', 'walk'],
  sprint: ['Run', 'sprint'],
  'pick-up': ['Interact', 'pick-up'],
  'attack-melee-right': ['Punch_Right', 'attack-melee-right'],
  'idle-gun': ['Idle_Gun'],
  death: ['Death', 'die'],
  wave: ['Wave']
};

function makeCharacter(role, accent, variant) {
  const list = (PEOPLE[role === 'cop' ? 'cop' : 'robber']).filter((v) => modelReady(v.key));
  if (list.length && THREE.SkeletonUtils) {
    const v = variant != null ? list[variant % list.length] : pick(list);
    const ch = makePersonCharacter(role, accent, v);
    if (ch) return ch;
  }
  if (!modelReady('char-a') && !modelReady('char-b')) return makeBoxCharacter(role, accent);
  return makeGLCharacter(role, accent) || makeBoxCharacter(role, accent);
}

function addBagAndRing(group, accent, bagY, bagZ) {
  const bag = new THREE.Group();
  const bagBody = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), mat(0xd9a400));
  bagBody.scale.set(1, 0.85, 0.8);
  bagBody.castShadow = true; bag.add(bagBody);
  const knot = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.16, 8), mat(0xb08900));
  knot.position.y = 0.28; bag.add(knot);
  const tag = makeLabel('$', '#14532d');
  tag.scale.set(0.42, 0.42, 1); tag.position.set(0, 0, 0.27); bag.add(tag);
  bag.position.set(0, bagY, bagZ); bag.visible = false; group.add(bag);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.74, 28),
    new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; group.add(ring);
  return { bag, ring };
}

function makePersonCharacter(role, accent, v) {
  const isCop = role === 'cop';
  const group = new THREE.Group();
  const rig = THREE.SkeletonUtils.clone(MODEL[v.key]);
  rig.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    o.castShadow = true; o.frustumCulled = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const cloned = mats.map((m) => {
      const c = m.clone();
      if (v.recolor && v.recolor[m.name] != null && c.color) c.color.setHex(v.recolor[m.name]);
      if (c.metalness != null) { c.metalness = 0; c.roughness = 0.85; }
      return c;
    });
    o.material = Array.isArray(o.material) ? cloned : cloned[0];
  });
  rig.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(rig);
  const size = new THREE.Vector3(); bb.getSize(size);
  const k = 2.15 / Math.max(0.001, size.y);
  rig.scale.setScalar(k);
  rig.position.y = -bb.min.y * k;
  group.add(rig);

  // оружие в правой руке: у копа пистолет, у грабителя нож
  const hand = rig.getObjectByName('WristR') || rig.getObjectByName('Wrist.R');
  const wkey = isCop ? 'pistol' : 'knife';
  if (hand && modelReady(wkey)) {
    const w = MODEL[wkey].clone(true);
    const wb = new THREE.Box3().setFromObject(w);
    const ws = new THREE.Vector3(); wb.getSize(ws);
    const len = Math.max(ws.x, ws.y, ws.z) || 1;
    const handScale = new THREE.Vector3(); hand.getWorldScale(handScale);
    w.scale.setScalar((isCop ? 0.42 : 0.5) / len / Math.max(0.0001, handScale.x));
    w.rotation.set(0, Math.PI / 2, -Math.PI / 2);
    hand.add(w);
  }

  // у копа — фуражка поверх головы патрульного, у грабителя — маска-повязка
  const head = rig.getObjectByName('Head');
  if (head) {
    const hs = new THREE.Vector3(); head.getWorldScale(hs);
    const inv = 1 / Math.max(0.0001, hs.x);
    if (isCop && v.key === 'p-casual') {
      const cap = new THREE.Group();
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.12, 16), mat(0x1e3a8a));
      crown.position.y = 0.06; cap.add(crown);
      const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.02, 16, 1, false, -Math.PI / 2, Math.PI), mat(0x0f172a));
      visor.position.set(0, 0, 0.05); cap.add(visor);
      const badge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.01), mat(0xfacc15, { emissive: 0x5a4300 }));
      badge.position.set(0, 0.07, 0.19); cap.add(badge);
      cap.scale.setScalar(inv * 1.15);
      cap.position.y = 0.28 * inv;
      head.add(cap);
    }
  }

  const { bag, ring } = addBagAndRing(group, accent, 1.25, -0.36);

  const mixer = new THREE.AnimationMixer(rig);
  const raw = {};
  (CLIPS[v.key] || []).forEach((clip) => { raw[clip.name.split('|').pop()] = clip; });
  const actions = {};
  Object.keys(CLIP_ALIAS).forEach((name) => {
    const clipName = CLIP_ALIAS[name].find((n) => raw[n]);
    if (!clipName) return;
    const a = mixer.clipAction(raw[clipName]);
    a.setLoop(THREE.LoopRepeat, Infinity);
    actions[name] = a;
  });
  let cur = null;
  const play = (name) => {
    if (name === 'idle' && isCop && actions['idle-gun']) name = 'idle-gun';
    const a = actions[name];
    if (!a || cur === name) return;
    if (cur && actions[cur]) actions[cur].fadeOut(0.16);
    a.reset().setEffectiveWeight(1).fadeIn(0.16).play();
    cur = name;
  };
  play('idle');
  mixer.update(Math.random());

  return {
    group, parts: { bag, ring }, phase: 0, gl: true, mixer, actions, play, variant: v.name,
    update: (dt) => mixer.update(dt)
  };
}

function makeGLCharacter(role, accent) {
  const isCop = role === 'cop';
  const variants = (isCop ? ['char-a', 'char-c', 'char-e'] : ['char-b', 'char-d']).filter(modelReady);
  const key = variants.length ? pick(variants) : null;
  if (!key) return null;
  const group = new THREE.Group();
  const rig = THREE.SkeletonUtils ? THREE.SkeletonUtils.clone(MODEL[key]) : MODEL[key].clone(true);
  rig.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(rig);
  const size = new THREE.Vector3(); bb.getSize(size);
  const k = 2.05 / Math.max(0.001, size.y);
  rig.scale.setScalar(k);
  rig.position.y = -bb.min.y * k;
  group.add(rig);
  const { bag, ring } = addBagAndRing(group, accent, 1.05, -0.34);
  const mixer = new THREE.AnimationMixer(rig);
  const actions = {};
  (CLIPS[key] || []).forEach((clip) => {
    const a = mixer.clipAction(clip);
    a.setLoop(THREE.LoopRepeat, Infinity);
    actions[clip.name] = a;
  });
  let cur = null;
  const play = (name) => {
    const a = actions[name];
    if (!a || cur === name) return;
    if (cur && actions[cur]) actions[cur].fadeOut(0.14);
    a.reset().setEffectiveWeight(1).fadeIn(0.14).play();
    cur = name;
  };
  play('idle');
  mixer.update(0);
  return { group, parts: { bag, ring }, phase: 0, gl: true, mixer, actions, play, update: (dt) => mixer.update(dt) };
}

/* ---------- Подпись с ником ---------- */
function makeLabel(text, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(5,8,25,0.62)';
  g.beginPath();
  if (g.roundRect) g.roundRect(4, 10, 248, 44, 18); else g.rect(4, 10, 248, 44);
  g.fill();
  g.font = 'bold 30px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = color || '#ffffff';
  g.fillText(text.slice(0, 14), 128, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(2.2, 0.55, 1);
  sp.position.y = 3.05;
  return sp;
}

/* ---------- Мир ---------- */
function addGround() {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(170, 170), mat(GRASS));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.03; ground.receiveShadow = true;
  scene.add(ground);
}

function addRoad(w, d, x, z) {
  const r = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(ROAD));
  r.rotation.x = -Math.PI / 2; r.position.set(x, 0.01, z); r.receiveShadow = true;
  scene.add(r);
}

function addSidewalk(w, d, x, z) {
  const s = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(WALK));
  s.rotation.x = -Math.PI / 2; s.position.set(x, 0.02, z); s.receiveShadow = true;
  scene.add(s);
}

function addBuilding(opts) {
  const { x, z, w, d, h, color, sign, signColor, roofColor } = opts;
  const key = opts.model && modelReady(opts.model) ? opts.model
    : (BUILDING_KEYS.filter(modelReady).length ? BUILDING_KEYS.filter(modelReady)[Math.abs(Math.round(x * 7 + z * 13)) % BUILDING_KEYS.filter(modelReady).length] : null);
  if (key) {
    const clone = MODEL[key].clone(true);
    clone.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(clone);
    const sz = new THREE.Vector3(); bb.getSize(sz);
    const k = Math.min(w / Math.max(0.001, sz.x), d / Math.max(0.001, sz.z), (h * 1.9) / Math.max(0.001, sz.y));
    clone.scale.setScalar(k);
    clone.position.set(x, -bb.min.y * k, z);
    clone.rotation.y = Math.round(rand(0, 3)) * (Math.PI / 2);
    scene.add(clone);
    solids.push({ x, z, w: sz.x * k * 0.9, d: sz.z * k * 0.9 });
    if (sign) {
      const label = makeLabel(sign, '#0b1026');
      label.position.set(x, h * 0.72, z + d / 2 + 0.6);
      label.scale.set(w * 0.62, 1.6, 1);
      scene.add(label);
      const door = box(w * 0.22, h * 0.32, 0.3, signColor || 0xffd23f);
      door.position.set(x, h * 0.16, z + d / 2 + 0.18);
      scene.add(door);
    }
    return clone;
  }
  const b = box(w, h, d, color);
  b.position.set(x, h / 2, z);
  scene.add(b);
  solids.push({ x, z, w, d });

  const roof = box(w + 0.5, 0.5, d + 0.5, roofColor || 0x1f2937);
  roof.position.set(x, h + 0.2, z); scene.add(roof);

  // окна по периметру
  const winMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
  const darkWin = new THREE.MeshBasicMaterial({ color: 0x1f2937 });
  const rows = Math.max(1, Math.floor((h - 2) / 2.4));
  for (let r = 0; r < rows; r++) {
    const y = 2 + r * 2.4;
    for (let i = -1; i <= 1; i++) {
      [-1, 1].forEach((side) => {
        const m = Math.random() < 0.55 ? winMat : darkWin;
        const win = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.1, 0.1), m);
        const off = i * (w * 0.28);
        win.position.set(x + off, y, z + side * (d / 2 + 0.05));
        scene.add(win);
        const win2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 1.0), m);
        win2.position.set(x + side * (w / 2 + 0.05), y, z + off * (d / w));
        scene.add(win2);
      });
    }
  }

  if (sign) {
    const s = box(w * 0.8, 1.5, 0.3, signColor || 0xffd23f);
    s.position.set(x, h * 0.68, z + d / 2 + 0.2);
    scene.add(s);
    const label = makeLabel(sign, '#0b1026');
    label.position.set(x, h * 0.68, z + d / 2 + 0.5);
    label.scale.set(w * 0.7, 1.4, 1);
    scene.add(label);
  }
  return b;
}

function addLootPoint(cfg) {
  const { id, x, z, amount, time, name } = cfg;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 0.14, 20), mat(0xfacc15, { emissive: 0x6b4b00 }));
  base.position.set(x, 0.08, z); scene.add(base);
  const glow = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.1, 24),
    new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
  glow.rotation.x = -Math.PI / 2; glow.position.set(x, 0.06, z); scene.add(glow);

  const iconCanvas = document.createElement('canvas');
  iconCanvas.width = 128; iconCanvas.height = 128;
  const g = iconCanvas.getContext('2d');
  g.font = 'bold 96px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#111827'; g.fillText('$', 66, 70);
  g.fillStyle = '#ffe066'; g.fillText('$', 62, 66);
  const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(iconCanvas), transparent: true, depthTest: false }));
  icon.scale.set(1.6, 1.6, 1); icon.position.set(x, 2.6, z); scene.add(icon);

  const label = makeLabel(name, '#ffe066');
  label.position.set(x, 3.5, z); label.scale.set(3, 0.75, 1); scene.add(label);

  const point = { id, x, z, amount, time, ready: true, cooldown: 0, icon, glow, base, label };
  lootPoints.push(point);
  return point;
}

function addVan(x, z) {
  if (modelReady('van')) {
    const g = new THREE.Group();
    const m = MODEL['van'].clone(true);
    m.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(m);
    const sz = new THREE.Vector3(); bb.getSize(sz);
    const k = 5.8 / Math.max(sz.z, sz.x);
    m.scale.setScalar(k);
    m.position.y = -bb.min.y * k;
    m.rotation.y = Math.PI;
    g.add(m);
    const sign = makeLabel('ФУРГОН · СДАТЬ КУШ', '#eaffea');
    sign.position.set(0, 3.2, 0); sign.scale.set(4.4, 1.1, 1); g.add(sign);
    const glow = new THREE.Mesh(new THREE.RingGeometry(3.6, 4.4, 28),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.4, side: THREE.DoubleSide }));
    glow.rotation.x = -Math.PI / 2; glow.position.y = 0.06; g.add(glow);
    g.position.set(x, 0, z);
    scene.add(g);
    solids.push({ x, z, w: 3.6, d: 6.2 });
    return g;
  }
  const g = new THREE.Group();
  const body = box(3.2, 2.6, 5.6, 0x16a34a);
  body.position.y = 1.6; g.add(body);
  const cab = box(3.0, 1.5, 1.8, 0x15803d);
  cab.position.set(0, 1.1, 3.2); g.add(cab);
  const glass = box(2.6, 0.8, 0.1, 0xbfdbfe);
  glass.position.set(0, 1.5, 4.12); g.add(glass);
  const wheelG = new THREE.CylinderGeometry(0.55, 0.55, 0.4, 12);
  [[-1.5, 1.9], [1.5, 1.9], [-1.5, -1.6], [1.5, -1.6]].forEach(([wx, wz]) => {
    const w = new THREE.Mesh(wheelG, mat(0x0a0a0a));
    w.rotation.z = Math.PI / 2; w.position.set(wx, 0.55, wz); g.add(w);
  });
  const sign = makeLabel('ФУРГОН · СДАТЬ КУШ', '#eaffea');
  sign.position.set(0, 3.4, 0); sign.scale.set(4.4, 1.1, 1); g.add(sign);
  g.position.set(x, 0, z);
  scene.add(g);
  solids.push({ x, z, w: 3.4, d: 5.8 });
  return g;
}

function addJailZone(x, z) {
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), mat(0x475569));
  pad.rotation.x = -Math.PI / 2; pad.position.set(x, 0.04, z); scene.add(pad);
  // решётка
  for (let i = 0; i < 7; i++) {
    const bar = box(0.12, 3, 0.12, 0x94a3b8);
    bar.position.set(x - 3 + i, 1.5, z - 3); scene.add(bar);
    const bar2 = box(0.12, 3, 0.12, 0x94a3b8);
    bar2.position.set(x - 3, 1.5, z - 3 + i); scene.add(bar2);
  }
  const sign = makeLabel('ТЮРЬМА', '#bfdbfe');
  sign.position.set(x, 3.6, z - 3); sign.scale.set(3, 0.8, 1); scene.add(sign);
}

function addTree(x, z) {
  const trees = (Math.random() < 0.5 ? ['grass-trees', 'grass-trees-tall'] : ['grass-trees-tall', 'grass-trees']).filter(modelReady);
  if (trees.length) {
    const m = MODEL[pick(trees)].clone(true);
    m.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(m);
    const k = rand(4.5, 7.5) * Math.min(1, 1 / Math.max(0.8, (bb.max.x - bb.min.x)));
    m.scale.setScalar(k);
    m.position.set(x, -bb.min.y * k, z);
    m.rotation.y = rand(0, Math.PI * 2);
    scene.add(m);
    solids.push({ x, z, w: 1.2, d: 1.2 });
    return m;
  }
  const t = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.4, 7), mat(0x7c4a21));
  trunk.position.y = 0.7; t.add(trunk);
  const crown = new THREE.Mesh(new THREE.SphereGeometry(rand(1.1, 1.7), 9, 7), mat(0x2f9e44));
  crown.position.y = 2.1; crown.castShadow = true; t.add(crown);
  t.position.set(x, 0, z); scene.add(t);
  solids.push({ x, z, w: 0.8, d: 0.8 });
  return t;
}

function addLamp(x, z) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 5.2, 6), mat(0x475569));
  pole.position.y = 2.6; g.add(pole);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.5),
    new THREE.MeshBasicMaterial({ color: 0xfff1a8 }));
  head.position.y = 5.2; g.add(head);
  g.position.set(x, 0, z); scene.add(g);
  return g;
}

function addCar(x, z, color, rotY = 0) {
  const keys = CAR_KEYS.filter(modelReady);
  if (keys.length) {
    const m = MODEL[keys[Math.abs(Math.round(x * 3 + z * 5)) % keys.length]].clone(true);
    m.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(m);
    const sz = new THREE.Vector3(); bb.getSize(sz);
    const k = 4.4 / Math.max(sz.z, sz.x);
    m.scale.setScalar(k);
    m.position.y = -bb.min.y * k;
    const holder = new THREE.Group();
    holder.add(m);
    holder.position.set(x, 0, z); holder.rotation.y = rotY;
    scene.add(holder);
    solids.push({ x, z, w: 2.5, d: 4.7 });
    return holder;
  }
  const g = new THREE.Group();
  const body = box(2.0, 0.7, 3.8, color); body.position.y = 0.7; g.add(body);
  const cab = box(1.7, 0.6, 1.9, 0x111827); cab.position.set(0, 1.3, -0.2); g.add(cab);
  const wheelG = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 10);
  [[-1.0, 1.2], [1.0, 1.2], [-1.0, -1.2], [1.0, -1.2]].forEach(([wx, wz]) => {
    const w = new THREE.Mesh(wheelG, mat(0x0a0a0a));
    w.rotation.z = Math.PI / 2; w.position.set(wx, 0.36, wz); g.add(w);
  });
  g.position.set(x, 0, z); g.rotation.y = rotY;
  scene.add(g);
  solids.push({ x, z, w: 2.2, d: 4.0 });
  return g;
}

/* ---------- Готовая модель с заданной длиной ---------- */
function placeModel(key, x, z, size, rotY = 0, byHeight = false) {
  if (!modelReady(key)) return null;
  const m = MODEL[key].clone(true);
  m.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(m);
  const sz = new THREE.Vector3(); bb.getSize(sz);
  const k = size / Math.max(0.001, byHeight ? sz.y : Math.max(sz.x, sz.z));
  m.scale.setScalar(k);
  m.position.set(-((bb.min.x + bb.max.x) / 2) * k, -bb.min.y * k, -((bb.min.z + bb.max.z) / 2) * k);
  const holder = new THREE.Group();
  holder.add(m);
  holder.position.set(x, 0, z); holder.rotation.y = rotY;
  scene.add(holder);
  return holder;
}

/* ---------- Небоскрёбы на горизонте (за забором, не мешают бегать) ---------- */
function addSkyline() {
  const keys = SKY_KEYS.filter(modelReady);
  if (!keys.length) return;
  let i = 0;
  for (let a = -78; a <= 78; a += 13) {
    [[a, -72], [a, 72], [-72, a], [72, a]].forEach(([x, z]) => {
      const h = 26 + ((i * 7) % 5) * 6;
      placeModel(keys[i++ % keys.length], x + rand(-2, 2), z + rand(-2, 2), h, Math.floor(rand(0, 4)) * Math.PI / 2, true);
    });
  }
}

/* ---------- Живой трафик по кольцевой дороге ---------- */
const traffic = [];
const RING = 45;                          // кольцевая дорога ±45
const RING_LEN = RING * 8;
function ringPoint(s, lane) {
  // обход квадрата по часовой: (−R,−R)→(R,−R)→(R,R)→(−R,R)
  s = ((s % RING_LEN) + RING_LEN) % RING_LEN;
  const side = Math.floor(s / (RING * 2)), t = s % (RING * 2) - RING, r = RING - lane;
  if (side === 0) return { x: t, z: -r, h: Math.PI / 2 };
  if (side === 1) return { x: r, z: t, h: 0 };
  if (side === 2) return { x: -t, z: r, h: -Math.PI / 2 };
  return { x: -r, z: -t, h: Math.PI };
}
function addTraffic() {
  const keys = TRAFFIC_KEYS.filter(modelReady);
  if (!keys.length) return;
  const n = 9;
  for (let i = 0; i < n; i++) {
    const key = keys[i % keys.length];
    const big = /truck|firetruck|garbage|delivery|ambulance/.test(key);
    const car = placeModel(key, 0, 0, big ? 5.6 : 4.4);
    if (!car) continue;
    const forward = i % 2 === 0;
    traffic.push({
      group: car, key, s: (RING_LEN / n) * i, forward,
      lane: forward ? 2.1 : -2.1,
      speed: big ? 7.5 : rand(9, 12), honk: 0,
      siren: key === 'ambulance' || key === 'firetruck' || key === 'police'
    });
  }
}
function updateTraffic(dt) {
  for (const c of traffic) {
    // притормаживаем, если впереди игрок или бот
    let slow = 1;
    const p = ringPoint(c.s, c.lane);
    const ahead = ringPoint(c.s + (c.forward ? 4 : -4), c.lane);
    const near = (e) => e && Math.hypot(e.position.x - ahead.x, e.position.z - ahead.z) < 2.6;
    if (player && near(player)) slow = 0.15;
    c.s += (c.forward ? 1 : -1) * c.speed * slow * dt;
    const q = ringPoint(c.s, c.lane);
    c.group.position.x += (q.x - c.group.position.x) * Math.min(1, dt * 10);
    c.group.position.z += (q.z - c.group.position.z) * Math.min(1, dt * 10);
    let target = q.h + (c.forward ? 0 : Math.PI);
    let d = target - c.group.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    c.group.rotation.y += d * Math.min(1, dt * 6);
    // сбивает зазевавшегося игрока
    c.honk = Math.max(0, c.honk - dt);
    if (S.running && !S.paused && player && now() > S.jailUntil) {
      const dx = player.position.x - c.group.position.x, dz = player.position.z - c.group.position.z;
      const dd = Math.hypot(dx, dz);
      if (dd < 2.2 && c.honk <= 0) {
        c.honk = 1.5;
        const k = 3.5 / Math.max(0.3, dd);
        movePlayer(dx * k, dz * k);
        S.stamina = Math.max(0, S.stamina - 40);
        beep(330, 0.25, 'sawtooth', 0.12, -120);
        floatText(player.position.x, player.position.z, 'БИП-БИП! 🚗', '#fbbf24');
        if (S.role === 'robber' && S.carried > 0) {
          const lost = Math.round(S.carried * 0.25);
          S.carried -= lost;
          floatText(player.position.x, player.position.z + 1, '-' + money(lost), '#f87171');
        }
      }
    }
  }
}

/* ---------- Город из готовых плиток ---------- */
const TILE = 9;                         // размер дорожной плитки
const ROAD_LINES = [-45, 0, 45];
// повороты плиток подобраны под модели Kenney (ось дороги вдоль Z при rot=0)
const ROT_V = Math.PI / 2, ROT_H = 0;

function tile(key, x, z, rot) {
  const m = placeModel(key, x, z, TILE, rot);
  if (!m) return null;
  m.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  return m;
}
function prop(key, x, z, h, rot = 0, solid = 0) {
  const m = placeModel(key, x, z, h, rot, true);
  if (m && solid) solids.push({ x, z, w: solid, d: solid });
  return m;
}
function house(key, x, z, size, rot = 0) {
  const m = placeModel(key, x, z, size, rot);
  if (m) solids.push({ x, z, w: size * 0.86, d: size * 0.86 });
  return m;
}

function buildRoads() {
  const onLine = (v) => ROAD_LINES.includes(v);
  const zebra = (v) => Math.abs(v) === TILE;
  for (const c of ROAD_LINES) {
    for (let t = -45; t <= 45; t += TILE) {
      if (onLine(t)) continue;
      tile(zebra(t) && c === 0 ? 'r-zebra' : 'r-straight', c, t, ROT_V);   // вертикальная улица
      tile(zebra(t) && c === 0 ? 'r-zebra' : 'r-straight', t, c, ROT_H);   // горизонтальная улица
    }
  }
  // перекрёстки
  tile('r-cross', 0, 0, 0);
  tile('r-t', 0, -45, 0); tile('r-t', 45, 0, -Math.PI / 2); tile('r-t', 0, 45, Math.PI); tile('r-t', -45, 0, Math.PI / 2);
  tile('r-bend', -45, -45, 0); tile('r-bend', 45, -45, -Math.PI / 2); tile('r-bend', 45, 45, -Math.PI / 2 + 0.0001); tile('r-bend', -45, 45, Math.PI / 2);
}

function buildStreetProps() {
  // фонари вдоль улиц
  for (const c of ROAD_LINES) {
    for (let t = -36; t <= 36; t += 18) {
      if (t === 0) continue;
      prop('lamp', c + 4.9, t, 6.5, -Math.PI / 2, 0.6);
      prop('lamp', t, c - 4.9, 6.5, 0, 0.6);
    }
  }
  // светофоры на центральном перекрёстке
  [[5.4, 5.4, 0], [-5.4, 5.4, Math.PI / 2], [-5.4, -5.4, Math.PI], [5.4, -5.4, -Math.PI / 2]]
    .forEach(([x, z, r]) => prop('traffic-light', x, z, 4.6, r, 0.6));
  // площадь перед банком и полицией
  // скамейки и зонтики у магазина
  [[-21, 22.5], [-31, 22.5]].forEach(([x, z]) => prop('bench', x, z, 1.1, 0, 1.4));
  [[-26, 21]].forEach(([x, z]) => prop('planter', x, z, 1.0, 0, 1.2));
  // задний двор лавки: мусорные баки, поддоны
  [[-38.5, -13], [-36, -13]].forEach(([x, z], i) => prop(i ? 'dumpster-o' : 'dumpster', x, z, 1.7, 0, 1.8));
  prop('pallet', -20, -30, 0.5, 0.3, 1.2);
  // стройка в юго-восточном квартале
  [[8, -9], [10.5, -9], [13, -9], [15.5, -9], [8, -13], [8, -17]].forEach(([x, z]) => prop('c-cone', x, z, 0.9));
  [[11, -14], [15, -16]].forEach(([x, z]) => prop('c-barrier', x, z, 1.1, Math.PI / 2, 1.6));
  prop('c-light', 17, -12, 1.6, 0, 0.8);
  const truck = placeModel('cargo-truck', 12, -21, 6, Math.PI / 2);
  if (truck) solids.push({ x: 12, z: -21, w: 6, d: 2.8 });
  // полицейская парковка
  [[13, -31], [16.5, -31]].forEach(([x, z]) => {
    if (placeModel('police', x, z, 4.4, 0)) solids.push({ x, z, w: 2.4, d: 4.6 });
  });
  // ограждения у банка
  [[19, 13], [33, 13]].forEach(([x, z]) => prop('barrier', x, z, 1.1, 0, 1.4));
  [[21, 13.2], [31, 13.2]].forEach(([x, z]) => prop('c-cone', x, z, 0.9));
}
function tile0(key, x, z) {
  const m = placeModel(key, x, z, 4, 0);
  if (m) { m.scale.y *= 0.2; m.traverse((o) => { if (o.isMesh) o.castShadow = false; }); }
}

function buildNeighborhood() {
  // жилой квартал: дома с садами и заборами
  const H = ['house-a', 'house-b', 'house-c', 'house-d', 'house-e', 'house-f', 'house-g', 'house-h'];
  const homes = [
    [-12, 14, 0], [-12, 37, Math.PI], [-38, 12, Math.PI / 2],      // северо-запад
    [-12, -37, 0], [-38, -37, 0], [-12, -14, Math.PI]                // юго-запад
  ];
  homes.forEach(([x, z, r], i) => {
    house(H[i % H.length], x, z, 8, r);
    prop(i % 2 ? 'tree-l' : 'tree-s', x + 4.8, z + (i % 2 ? 3 : -3), 4.5, 0, 1);
    for (let k = -1; k <= 1; k++) placeModel('fence', x + k * 3, z + (r === 0 ? 4.6 : -4.6), 3, 0);
  });
  // офисы в центре
  [['dt-a', 11, 34, 9, 0], ['dt-f', 11, 14, 8, Math.PI], ['dt-g', 36, -12, 7, -Math.PI / 2], ['dt-e', 36, 37, 6.5, Math.PI]]
    .forEach(([k, x, z, w, r]) => {
      const m = placeModel(k, x, z, w, r);
      if (m) solids.push({ x, z, w: w * 0.9, d: w * 0.9 });
    });
  // деревья за кольцевой дорогой и вдоль забора
  for (let t = -52; t <= 52; t += 6.5) {
    [[t, 53], [t, -53], [53, t], [-53, t]].forEach(([x, z], i) => {
      prop((Math.round(t) + i) % 3 ? 'tree-l' : 'tree-pine', x + rand(-0.8, 0.8), z + rand(-0.8, 0.8), rand(5, 7.5), rand(0, 6), 1.2);
    });
  }
  // кусты и деревья во дворах
  [[-30, 38], [-20, 40], [-38, 26], [-6, 26], [-6, -26], [-30, -40], [-20, -6], [37, 26], [6, 40]].forEach(([x, z]) =>
    prop(Math.random() < 0.5 ? 'tree-l' : 'tree-s', x, z, rand(4.5, 6), rand(0, 6), 1));
  [[-16, 8], [-8, 8], [8, -40], [30, 40], [-40, 6]].forEach(([x, z]) => prop('shrub', x, z, 0.5));
  // забор по краю карты
  for (let t = -MAP + 2; t <= MAP - 2; t += 4) {
    placeModel('fence', t, MAP, 4, 0); placeModel('fence', t, -MAP, 4, 0);
    placeModel('fence', MAP, t, 4, Math.PI / 2); placeModel('fence', -MAP, t, 4, Math.PI / 2);
  }
}

function buildCity() {
  addGround();
  buildRoads();

  // ---------- Здания-локации ----------
  addBuilding({ x: 26, z: 27, w: 18, d: 13, h: 11, color: 0xf5e6c8, sign: 'БАНК', signColor: 0xffd23f, model: 'dt-h' });
  addBuilding({ x: -26, z: 30, w: 13, d: 9, h: 7, color: 0xbfdbfe, sign: 'МАГАЗИН', signColor: 0x60a5fa });
  addBuilding({ x: -31, z: -22, w: 11, d: 9, h: 6.5, color: 0xfecaca, sign: 'ЛАВКА', signColor: 0xf87171 });
  addBuilding({ x: 27, z: -30, w: 18, d: 12, h: 9, color: 0xcbd5e1, sign: 'ПОЛИЦИЯ', signColor: 0x3b82f6, model: 'dt-c' });
  addBuilding({ x: 24, z: -15, w: 3.6, d: 3.6, h: 3.2, color: 0xe2e8f0, sign: 'БАНКОМАТ', signColor: 0xa3e635 });

  addVan(-28, -24);
  addJailZone(26, -20);

  // точки ограбления
  addLootPoint({ id: 'bank', x: 26, z: 17.6, amount: 900, time: 3.0, name: 'ХРАНИЛИЩЕ БАНКА' });
  addLootPoint({ id: 'shop1', x: -26, z: 23.4, amount: 400, time: 2.2, name: 'КАССА МАГАЗИНА' });
  addLootPoint({ id: 'shop2', x: -31, z: -15.4, amount: 450, time: 2.2, name: 'КАССА ЛАВКИ' });
  addLootPoint({ id: 'atm', x: 24, z: -10.6, amount: 200, time: 1.4, name: 'БАНКОМАТ' });

  buildStreetProps();
  buildNeighborhood();
  addSkyline();
  addTraffic();
}

/* ---------- Инициализация ---------- */
function initThree() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8ec9ff);
  scene.fog = new THREE.Fog(0x8ec9ff, 55, 130);

  camera = new THREE.PerspectiveCamera(innerWidth < innerHeight ? 70 : 60, innerWidth / innerHeight, 0.1, 320);
  camera.position.set(0, 26, 22);
  camera.lookAt(0, 0, 0);

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('game').appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x2f6b25, 0.95));
  const sun = new THREE.DirectionalLight(0xfff3d0, 0.9);
  sun.position.set(30, 45, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const c = sun.shadow.camera;
  c.left = -70; c.right = 70; c.top = 70; c.bottom = -70; c.near = 1; c.far = 200;
  scene.add(sun);

  // город строится после загрузки моделей (см. boot внизу)

  // облака
  for (let i = 0; i < 12; i++) {
    const cl = new THREE.Group();
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
    for (let j = 0; j < 3; j++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(rand(2, 4), 8, 6), m);
      s.position.set(j * 3 - 3, rand(-0.4, 0.4), 0); cl.add(s);
    }
    cl.position.set(rand(-80, 80), rand(24, 34), rand(-80, 80));
    scene.add(cl); decor.push(cl);
  }

  clock = new THREE.Clock();
  addEventListener('resize', () => {
    const aspect = innerWidth / innerHeight;
    camera.aspect = aspect;
    camera.fov = aspect < 1 ? 70 : 60;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    const ov = $('rotate');
    if (ov && typeof checkOrientation === 'function') checkOrientation();
  });
}

/* ---------- Коллизии ---------- */
function blocked(x, z, r) {
  if (Math.abs(x) > MAP - r || Math.abs(z) > MAP - r) return true;
  for (let i = 0; i < solids.length; i++) {
    const s = solids[i];
    if (x > s.x - s.w / 2 - r && x < s.x + s.w / 2 + r &&
        z > s.z - s.d / 2 - r && z < s.z + s.d / 2 + r) return true;
  }
  return false;
}
function findFree(x, z, r = 0.9) {
  if (!blocked(x, z, r)) return { x, z };
  for (let i = 0; i < 60; i++) {
    const a = Math.random() * Math.PI * 2, d = rand(1, 12);
    const nx = clamp(x + Math.cos(a) * d, -MAP + 2, MAP - 2);
    const nz = clamp(z + Math.sin(a) * d, -MAP + 2, MAP - 2);
    if (!blocked(nx, nz, r)) return { x: nx, z: nz };
  }
  return { x: 0, z: 0 };
}

function movePlayer(dx, dz, r = 0.8) {
  const p = player.position;
  if (dx && !blocked(p.x + dx, p.z, r)) p.x += dx;
  if (dz && !blocked(p.x, p.z + dz, r)) p.z += dz;
}

function moveEntity(e, dx, dz, r = 0.7) {
  if (dx && !blocked(e.x + dx, e.z, r)) e.x += dx;
  if (dz && !blocked(e.x, e.z + dz, r)) e.z += dz;
}

/* ---------- Игрок ---------- */
function spawnPlayer() {
  const isCop = S.role === 'cop';
  const obj = makeCharacter(S.role, S.color, S.skin[S.role === 'cop' ? 'cop' : 'robber']);
  const spawn = findFree((isCop ? 31 : -23) + rand(-4, 4), (isCop ? -20 : -15) + rand(-3, 3));
  obj.group.position.set(spawn.x, 0, spawn.z);
  scene.add(obj.group);
  const label = makeLabel((ACC.owner ? '👑 ' : '') + S.name, '#ffffff');
  label.position.y = 2.55;
  obj.group.add(label);
  player = obj.group;
  playerParts.legL = obj.parts.legL;
  playerParts.legR = obj.parts.legR;
  playerParts.armL = obj.parts.armL;
  playerParts.armR = obj.parts.armR;
  playerParts.bag = obj.parts.bag;
  playerParts.ring = obj.parts.ring;
  playerParts.phase = 0;
  playerParts.label = label;
  label.visible = false;                         // свой ник не мешает обзору от 3-го лица
  localRig = obj;
  player.position.set(spawn.x, 0, spawn.z);
  player.role = S.role;
}

function charAnim(rig, dt, moving, speed, clipOverride) {
  if (!rig) return;
  if (rig.gl) {
    rig.update(dt);
    let name = clipOverride;
    if (!name) name = !moving ? 'idle' : (speed > 8.6 ? 'sprint' : 'walk');
    if (!rig.actions[name]) name = !moving ? 'idle' : 'walk';
    rig.play(name);
    return;
  }
  const p = rig.parts;
  if (moving) {
    p.phase += dt * (6 + speed * 0.7);
    const a = Math.sin(p.phase) * (0.5 + speed * 0.05);
    p.legL.rotation.x = a; p.legR.rotation.x = -a;
    p.armL.rotation.x = -a * 0.8; p.armR.rotation.x = a * 0.8;
  } else {
    p.phase += dt * 2;
    const idle = Math.sin(p.phase) * 0.05;
    p.legL.rotation.x = idle; p.legR.rotation.x = -idle;
    p.armL.rotation.x = idle; p.armR.rotation.x = -idle;
  }
  rig.update(dt);
}

function updateLocalAnimation(dt, moving, speed) {
  const act = S.action > 0 ? (S.role === 'cop' ? 'attack-melee-right' : 'pick-up') : null;
  charAnim(localRig, dt, moving, speed, act);
  playerParts.bag.visible = S.carried > 0;
}

/* ---------- Ввод ---------- */
const input = { x: 0, y: 0, action: false, sprint: false, keys: {} };
let stickActive = false, stickId = null, stickCenter = { x: 0, y: 0 };

function setupStick() {
  const stick = $('stick'), knob = $('knob');
  const RADIUS = 44;
  function start(ev) {
    const t = ev.changedTouches ? ev.changedTouches[0] : ev;
    stickActive = true; stickId = t.identifier;
    const r = stick.getBoundingClientRect();
    stickCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    move(t);
    ev.preventDefault();
  }
  function move(t) {
    if (!stickActive) return;
    let dx = t.clientX - stickCenter.x, dy = t.clientY - stickCenter.y;
    const len = Math.hypot(dx, dy) || 1;
    const cl = Math.min(len, RADIUS);
    dx = dx / len * cl; dy = dy / len * cl;
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    input.x = dx / RADIUS; input.y = dy / RADIUS;
  }
  function end() {
    stickActive = false; stickId = null;
    input.x = 0; input.y = 0;
    knob.style.transform = 'translate(0,0)';
  }
  stick.addEventListener('touchstart', start, { passive: false });
  stick.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) if (t.identifier === stickId) move(t);
    e.preventDefault();
  }, { passive: false });
  stick.addEventListener('touchend', end);
  stick.addEventListener('touchcancel', end);
  stick.addEventListener('mousedown', start);
  addEventListener('mousemove', (e) => { if (stickActive) move(e); });
  addEventListener('mouseup', end);
}

/* ---------- Камера от третьего лица: свайп по экрану — поворот ---------- */
const CAM = { yaw: 0, pitch: 0.42, dist: 7.2, dragId: null, lx: 0, ly: 0, lastDrag: 0 };
function setupCameraDrag() {
  const el = renderer.domElement;
  el.style.touchAction = 'none';
  const startDrag = (id, x, y) => { CAM.dragId = id; CAM.lx = x; CAM.ly = y; };
  const moveDrag = (x, y) => {
    CAM.yaw -= (x - CAM.lx) * 0.0085;
    CAM.pitch = clamp(CAM.pitch + (y - CAM.ly) * 0.005, 0.12, 1.1);
    CAM.lx = x; CAM.ly = y; CAM.lastDrag = now();
  };
  el.addEventListener('touchstart', (e) => {
    if (CAM.dragId !== null) return;
    const t = e.changedTouches[0];
    startDrag(t.identifier, t.clientX, t.clientY);
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) if (t.identifier === CAM.dragId) moveDrag(t.clientX, t.clientY);
  }, { passive: true });
  const endT = (e) => { for (const t of e.changedTouches) if (t.identifier === CAM.dragId) CAM.dragId = null; };
  el.addEventListener('touchend', endT); el.addEventListener('touchcancel', endT);
  el.addEventListener('mousedown', (e) => startDrag('m', e.clientX, e.clientY));
  addEventListener('mousemove', (e) => { if (CAM.dragId === 'm') moveDrag(e.clientX, e.clientY); });
  addEventListener('mouseup', () => { if (CAM.dragId === 'm') CAM.dragId = null; });
}
// ввод джойстика → мировые координаты относительно камеры
function camRelative(v) {
  const sy = Math.sin(CAM.yaw), cy = Math.cos(CAM.yaw);
  return { x: v.x * cy + v.y * sy, z: -v.x * sy + v.y * cy };
}
// не даём камере уходить внутрь зданий
function cameraClear(px, pz, dx, dz, dist) {
  let d = dist;
  for (let t = 1; t <= dist; t += 0.5) {
    const x = px + dx * t, z = pz + dz * t;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      if (s.w < 3 && s.d < 3) continue;              // мелкие объекты не мешают
      if (x > s.x - s.w / 2 - 0.3 && x < s.x + s.w / 2 + 0.3 && z > s.z - s.d / 2 - 0.3 && z < s.z + s.d / 2 + 0.3) return Math.max(2.2, t - 0.6);
    }
  }
  return d;
}

function setupButtons() {
  const action = $('actionBtn');
  const press = (v) => (e) => { input.action = v; action.classList.toggle('on', v); if (e.cancelable) e.preventDefault(); };
  action.addEventListener('touchstart', press(true), { passive: false });
  action.addEventListener('touchend', press(false));
  action.addEventListener('touchcancel', press(false));
  action.addEventListener('mousedown', press(true));
  addEventListener('mouseup', press(false));

  const sprint = $('sprintBtn');
  const sp = (v) => (e) => { input.sprint = v; sprint.classList.toggle('on', v); if (e.cancelable) e.preventDefault(); };
  sprint.addEventListener('touchstart', sp(true), { passive: false });
  sprint.addEventListener('touchend', sp(false));
  sprint.addEventListener('touchcancel', sp(false));
  sprint.addEventListener('mousedown', sp(true));
  addEventListener('mouseup', sp(false));

  addEventListener('keydown', (e) => {
    if (document.activeElement === $('chatInput')) {
      if (e.key === 'Enter') $('chatForm').requestSubmit();
      return;
    }
    input.keys[e.key.toLowerCase()] = true;
    if (e.key === 'Shift') input.sprint = true;
    if (e.key === ' ' || e.key === 'e' || e.key === 'E' || e.key === 'Enter') input.action = true;
    if (e.key === 'Escape' && S.running) togglePause();
    if (e.key === 't' || e.key === 'T' || e.key === 'Enter') { if (e.key === 'Enter') return; toggleChat(); }
  });
  addEventListener('keyup', (e) => {
    input.keys[e.key.toLowerCase()] = false;
    if (e.key === 'Shift') input.sprint = false;
    if (e.key === ' ' || e.key === 'e' || e.key === 'E' || e.key === 'Enter') input.action = false;
  });
}

function inputVector() {
  let x = input.x, y = input.y;
  const k = input.keys;
  if (k['a'] || k['arrowleft']) x -= 1;
  if (k['d'] || k['arrowright']) x += 1;
  if (k['w'] || k['arrowup']) y -= 1;
  if (k['s'] || k['arrowdown']) y += 1;
  const len = Math.hypot(x, y);
  if (len > 1) { x /= len; y /= len; }
  return { x, y, len: Math.min(len, 1) };
}

/* ---------- Точки ограбления ---------- */
function readyLoot() { return lootPoints.filter((p) => p.ready); }

function nearestLoot(x, z, maxDist) {
  let best = null, bd = maxDist;
  for (const p of lootPoints) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (p.ready && d < bd) { bd = d; best = p; }
  }
  return best;
}
function nearestRobber(x, z, maxDist, exclude) {
  let best = null, bd = maxDist;
  const candidates = [];
  if (S.role === 'robber' && !S.dead && now() > S.jailUntil) candidates.push({ x: player.position.x, z: player.position.z, me: true, name: S.name });
  bots.filter((b) => b.role === 'robber' && !b.jailed).forEach((b) => candidates.push({ bot: b, x: b.x, z: b.z, name: b.name }));
  peerMap.forEach((p) => { if (p.role === 'robber' && !p.jailed) candidates.push({ peer: p, x: p.x, z: p.z, name: p.name, id: p.id }); });
  for (const c of candidates) {
    if (exclude && c.me) continue;
    const d = Math.hypot(c.x - x, c.z - z);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

/* ---------- Ограбление/арест ---------- */
function doRob(loot) {
  S.carried += loot.amount;
  loot.ready = false; loot.cooldown = 14;
  loot.icon.visible = false; loot.glow.visible = false;
  sfx.cash();
  floatText(player.position.x, player.position.z, '+' + money(loot.amount));
  toast(`🦹 Ты взял ${money(loot.amount)}! Неси в фургон!`);
  if (S.mode === 'net' && S.wsOk) wsSend({ type: 'act', kind: 'rob', loot: loot.id, amount: loot.amount });
}

function doDeposit() {
  if (S.carried <= 0) return;
  const sum = S.carried;
  S.money += sum; S.carried = 0;
  sfx.cash();
  floatText(player.position.x, player.position.z, '+' + money(sum));
  toast(`💰 Куш сдан: ${money(sum)}`);
  if (S.mode === 'net' && S.wsOk) wsSend({ type: 'act', kind: 'deposit', amount: sum });
}

function arrestTarget(target) {
  if (!target) return;
  S.arrests++;
  const bounty = 300 + (target.peer || target.bot ? 0 : (S.carried * 0));
  S.money += bounty;
  sfx.arrest();
  toast(`🚔 Задержание! +${money(bounty)}`);
  if (target.bot) jailBot(target.bot);
  else if (target.peer) {
    if (S.mode === 'net' && S.wsOk) wsSend({ type: 'arrest', targetId: target.peer.id });
  } else if (target.me) { /* себя не арестовать */ }
  if (S.mode === 'net' && S.wsOk) wsSend({ type: 'act', kind: 'arrest', amount: bounty });
}

function jailPlayer(seconds) {
  S.carried = 0;
  S.jailUntil = now() + seconds * 1000;
  playerParts.bag.visible = false;
  $('jailBar').classList.remove('hidden');
  sfx.jail();
  hideHint();
}
function updateJail() {
  if (now() < S.jailUntil) {
    const left = Math.ceil((S.jailUntil - now()) / 1000);
    $('jailSub').textContent = left + '…';
    return true;
  }
  if (!$('jailBar').classList.contains('hidden')) {
    $('jailBar').classList.add('hidden');
    // выходим из тюрьмы
    const free = findFree(34, -18); player.position.set(free.x, 0, free.z);
    toast('Ты вышел из тюрьмы. Больше не попадайся!');
  }
  return false;
}

/* ---------- UI помощники ---------- */
function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.classList.remove('hidden');
  el.style.opacity = 1;
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.style.opacity = 0; setTimeout(() => el.classList.add('hidden'), 300); }, 1800);
}
function floatText(x, z, text, color) {
  const v = new THREE.Vector3(x, 2.5, z).project(camera);
  const el = document.createElement('div');
  el.className = 'floaty';
  el.textContent = text;
  if (color) el.style.color = color;
  el.style.left = ((v.x * 0.5 + 0.5) * innerWidth - 30) + 'px';
  el.style.top = ((-v.y * 0.5 + 0.5) * innerHeight) + 'px';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1100);
}
function showHint(label, p) {
  const el = $('actionHint');
  el.classList.remove('hidden');
  $('actionHintText').textContent = label;
  $('actionProgress').querySelector('i').style.width = clamp(p * 100, 0, 100) + '%';
}
function hideHint() { $('actionHint').classList.add('hidden'); }

function updateHUD() {
  $('moneyVal').textContent = Math.round(S.money).toLocaleString('ru-RU');
  $('carryVal').textContent = Math.round(S.carried).toLocaleString('ru-RU');
  const left = Math.max(0, S.roundEnds - now());
  const m = Math.floor(left / 60000), sec = Math.floor((left % 60000) / 1000);
  $('timerVal').textContent = m + ':' + String(sec).padStart(2, '0');
  $('staminaBar').style.width = S.stamina + '%';
  $('roleChip').className = 'roleChip ' + (S.role === 'cop' ? 'cop' : 'robber');
  $('roleChip').innerHTML = (S.role === 'cop' ? '👮 ПОЛИЦЕЙСКИЙ' : '🦹 ГРАБИТЕЛЬ') + '<small>ТВОЯ РОЛЬ</small>';
  $('objective').textContent = S.role === 'cop'
    ? 'Арестуй грабителей с деньгами — $ за каждое задержание'
    : (S.carried > 0 ? 'Неси деньги в зелёный фургон!' : 'Ограбь банк, магазин или банкомат');
  $('onlineVal').textContent = 1 + bots.length + peerMap.size;
}

/* ---------- Боты ---------- */
const BOT_NAMES = ['Тень', 'Крутой_Джо', 'Лиса', 'Сержант', 'Барс', 'Молния', 'Кэш', 'Дым', 'Сокол', 'Пёс'];
const BOT_CHATS = [
  'Банк мой! 🤑', 'Копы близко, бегим!', 'Я в фургоне, деньги сдал 💰', 'Кто со мной на банк?',
  'Арестовали меня 🚔', 'Не догонишь!', 'Сплит 50/50?', 'Тихо, я в магазине 🤫', 'Слышал сирену?', 'По машинам!'
];

function spawnBots() {
  bots.forEach((b) => scene.remove(b.group));
  bots.length = 0;
  const mk = (role, x, z, name) => {
    const ch = makeCharacter(role, role === 'cop' ? '#3b82f6' : pick(ACCENT_COLORS));
    ch.group.position.set(x, 0, z);
    const label = makeLabel(name, role === 'cop' ? '#bfdbfe' : '#fecaca');
    label.position.y = 2.55;
    ch.group.add(label);
    scene.add(ch.group);
    const b = {
      role, name, x, z, group: ch.group, parts: ch.parts, rig: ch, phase: rand(0, 5),
      state: role === 'cop' ? 'hunt' : 'loot', target: null, carried: 0, money: 0,
      jailUntil: 0, jailed: false, progress: 0, chatT: rand(10, 30), stuck: 0,
      lastX: x, lastZ: z, avoid: 1
    };
    bots.push(b);
    return b;
  };

  const copCount = S.role === 'cop' ? 1 : 2;
  const robberCount = S.role === 'robber' ? 2 : 3;
  for (let i = 0; i < copCount; i++) {
    const p = findFree(rand(28, 34), rand(-22, -12));
    mk('cop', p.x, p.z, BOT_NAMES[i % BOT_NAMES.length]);
  }
  for (let i = 0; i < robberCount; i++) {
    const p = findFree(rand(-30, -18), rand(-16, -6));
    mk('robber', p.x, p.z, BOT_NAMES[(i + 4) % BOT_NAMES.length]);
  }
  renderPlayers();
}

function jailBot(bot) {
  bot.jailed = true;
  bot.jailUntil = now() + 6000;
  bot.carried = 0;
  bot.state = 'jail';
}

function updateBots(dt) {
  const t = now();
  for (const b of bots) {
    if (b.jailed) {
      if (t > b.jailUntil) {
        b.jailed = false;
        b.state = b.role === 'cop' ? 'hunt' : 'loot';
        const rp = findFree(b.role === 'cop' ? 31 : -23, b.role === 'cop' ? -20 : -15);
        b.x = rp.x; b.z = rp.z;
        b.group.position.set(b.x, 0, b.z);
      } else {
        b.group.position.set(26, 0, -20.5); // камера
        continue;
      }
    }

    let tx = b.x, tz = b.z;

    if (b.role === 'robber') {
      // убегаем, если рядом коп
      let danger = null, dd = 9;
      bots.forEach((c) => {
        if (c.role === 'cop' && !c.jailed) {
          const d = Math.hypot(c.x - b.x, c.z - b.z);
          if (d < dd) { dd = d; danger = c; }
        }
      });
      if (S.role === 'cop' && now() < S.jailUntil === false) {
        const d = Math.hypot(player.position.x - b.x, player.position.z - b.z);
        if (d < dd) { dd = d; danger = { x: player.position.x, z: player.position.z }; }
      }
      if (danger && dd < 9) {
        const dx = b.x - danger.x, dz = b.z - danger.z;
        const l = Math.hypot(dx, dz) || 1;
        tx = b.x + dx / l * 8; tz = b.z + dz / l * 8;
        b.state = 'flee';
      } else if (b.carried > 0) {
        tx = DEPOSIT.x; tz = DEPOSIT.z; b.state = 'deposit';
      } else {
        if (!b.target || !b.target.ready) b.target = nearestLoot(b.x, b.z, 200);
        if (b.target) { tx = b.target.x; tz = b.target.z; b.state = 'loot'; }
      }

      const dT = Math.hypot(tx - b.x, tz - b.z);
      if (b.state === 'loot' && b.target && dT < 2.4) {
        b.progress += dt / b.target.time;
        if (Math.random() < dt * 3) sfx.tick();
        if (b.progress >= 1) {
          b.progress = 0;
          b.carried += b.target.amount;
          b.target.ready = false; b.target.cooldown = 14;
          b.target.icon.visible = false; b.target.glow.visible = false;
          floatText(b.x, b.z, '+' + money(b.target.amount), '#fde047');
          b.target = null;
        }
      } else if (b.state === 'deposit' && Math.hypot(DEPOSIT.x - b.x, DEPOSIT.z - b.z) < DEPOSIT.r - 1) {
        b.money += b.carried;
        floatText(b.x, b.z, '+' + money(b.carried), '#86efac');
        b.carried = 0;
      } else {
        b.progress = Math.max(0, b.progress - dt);
      }
    } else {
      // коп-бот: ищем ближайшего грабителя
      let victim = null, vd = 999;
      bots.forEach((r) => {
        if (r.role === 'robber' && !r.jailed) {
          const d = Math.hypot(r.x - b.x, r.z - b.z);
          if (d < vd) { vd = d; victim = { x: r.x, z: r.z, bot: r }; }
        }
      });
      if (S.role === 'robber' && now() > S.jailUntil) {
        const d = Math.hypot(player.position.x - b.x, player.position.z - b.z);
        if (d < vd) { vd = d; victim = { x: player.position.x, z: player.position.z, me: true }; }
      }
      peerMap.forEach((p) => {
        if (p.role !== 'robber' || p.jailed) return;
        const d = Math.hypot(p.x - b.x, p.z - b.z);
        if (d < vd) { vd = d; victim = { x: p.x, z: p.z, peer: p }; }
      });

      if (victim) {
        tx = victim.x; tz = victim.z; b.state = 'hunt';
        if (vd < 2.8) {
          b.progress += dt / 1.2;
          if (b.progress >= 1) {
            b.progress = 0;
            b.money += 300;
            if (victim.bot) jailBot(victim.bot);
            else if (victim.me) jailPlayer(6);
            else if (victim.peer) {
              if (S.mode === 'net' && S.wsOk) wsSend({ type: 'arrest', targetId: victim.peer.id });
              victim.peer.jailed = true; victim.peer.jailUntil = now() + 6000;
            }
            sfx.arrest();
            toast('🚔 Коп кого-то повязал!');
          }
        } else b.progress = Math.max(0, b.progress - dt);
      }
    }

    // движение к цели
    const dx = tx - b.x, dz = tz - b.z;
    const d = Math.hypot(dx, dz);
    if (d > (b.state === 'loot' ? 2.2 : 1.4) && b.progress < 0.25) {
      const speed = b.role === 'cop' ? 7.4 : 7.0;
      moveEntity(b, dx / d * speed * dt, dz / d * speed * dt, 0.65);
      b.group.rotation.y = Math.atan2(dx, dz);
    }

    // антизастревание
    const moved = Math.hypot(b.x - b.lastX, b.z - b.lastZ);
    if (moved < 0.02) {
      b.stuck += dt;
      if (b.stuck > 0.5) {
        b.avoid = Math.random() < 0.5 ? -1 : 1;
        const nx = -dz / (d || 1) * speed(b) * b.avoid, nz = dx / (d || 1) * speed(b) * b.avoid;
        moveEntity(b, nx * dt, nz * dt, 0.65);
        b.stuck = 0;
      }
    } else b.stuck = 0;
    b.lastX = b.x; b.lastZ = b.z;

    // анимация (GLB-клипы или процедурная заглушка)
    const botSpeed = b.state === 'chase' || b.state === 'hunt' ? 9.5 : 6.5;
    const botClip = b.role === 'cop' && b.state === 'arrest' ? 'attack-melee-right' : null;
    charAnim(b.rig, dt, moved > 0.02, botSpeed, botClip);
    b.parts.bag.visible = b.carried > 0;
    b.group.position.set(b.x, 0, b.z);

    // чат ботов
    b.chatT -= dt;
    if (b.chatT <= 0) {
      b.chatT = rand(14, 34);
      addChat(b.name, pick(BOT_CHATS), b.role === 'cop' ? '#93c5fd' : '#fca5a5');
    }
  }
}
function speed(b) { return b.role === 'cop' ? 7.4 : 7; }

/* ---------- Сеть ---------- */
const netPlayers = new Map();

/* ---------- Онлайн-сервер ---------- */
// Адрес сервера: ?server=… → настройка в меню → server.json в репозитории → встроенный
const DEFAULT_SERVER = '';
const REMOTE_SERVER_CFG = 'https://raw.githubusercontent.com/' + 'tyronik2x2v2-stack/Rob-Run_Mobile' + '/main/server.json';
function cleanHost(v) { return String(v || '').trim().replace(/^[a-z]+:\/\//i, '').replace(/\/+$/, ''); }
function netHost() {
  try {
    const q = new URLSearchParams(location.search).get('server');
    if (q) return cleanHost(q);
  } catch (e) {}
  const saved = localStorage.getItem('rrm_server');
  if (saved) return saved;
  const remote = localStorage.getItem('ld_remote_server');
  if (remote) return remote;
  if (DEFAULT_SERVER) return DEFAULT_SERVER;
  if (/^https?:$/.test(location.protocol) && !/app\.robrun\.mobile/.test(location.host) && location.host) return location.host;
  return '';
}
function isLocalHost(h) { return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h); }
function apiBase() {
  const h = netHost();
  if (!h) return '';
  const secure = !(isLocalHost(h) && location.protocol === 'http:') && !(location.protocol === 'http:' && h === location.host);
  return (secure ? 'https://' : 'http://') + h;
}
async function loadRemoteServer() {
  try {
    const r = await fetch(REMOTE_SERVER_CFG + '?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const j = await r.json();
    const h = cleanHost(j.server);
    if (h) localStorage.setItem('ld_remote_server', h); else localStorage.removeItem('ld_remote_server');
  } catch (e) {}
}
async function api(pathname, body) {
  const base = apiBase();
  if (!base) throw new Error('Сервер ещё не настроен');
  const opt = { method: body ? 'POST' : 'GET', headers: {}, cache: 'no-store' };
  if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  if (ACC.token) opt.headers.Authorization = 'Bearer ' + ACC.token;
  let r;
  try { r = await fetch(base + pathname, opt); }
  catch (e) { throw new Error('Сервер недоступен — проверь интернет'); }
  let j = {};
  try { j = await r.json(); } catch (e) {}
  if (!r.ok) { const err = new Error(j.error || ('Ошибка ' + r.status)); err.status = r.status; throw err; }
  return j;
}

/* ---------- Аккаунт ---------- */
const OWNER_NICK = 'Qweeky';
const ACC = { token: '', nick: '', owner: false, stats: null };
function loadAccount() {
  try { Object.assign(ACC, JSON.parse(localStorage.getItem('ld_account') || '{}')); } catch (e) {}
}
function saveAccount(token, account) {
  ACC.token = token || ACC.token;
  ACC.nick = account.nick; ACC.owner = !!account.owner; ACC.stats = account.stats || null;
  localStorage.setItem('ld_account', JSON.stringify(ACC));
  applyAccount();
}
function logout() {
  ACC.token = ''; ACC.nick = ''; ACC.owner = false; ACC.stats = null;
  localStorage.removeItem('ld_account');
  showAuth();
}
function applyAccount() {
  S.name = ACC.nick || 'Игрок';
  $('accNick').textContent = (ACC.owner ? '👑 ' : '') + S.name;
  const st = ACC.stats;
  $('accStats').textContent = st ? ('💰 ' + money(st.cash) + ' · 🚔 ' + st.arrests + ' · 🏆 ' + st.wins + ' побед') : 'онлайн-аккаунт';
  $('btnSolo').classList.toggle('hidden', !ACC.owner);
  updateMenuHeader();
}
function showAuth() {
  $('menu').classList.add('hidden');
  $('auth').classList.remove('hidden');
  $('authErr').textContent = netHost() ? '' : '⚙️ Сервер ещё не настроен — нажми «адрес сервера»';
}
function showMenuAfterAuth() {
  $('auth').classList.add('hidden');
  $('menu').classList.remove('hidden');
  applyAccount();
}
function setupAuth() {
  let reg = false;
  const setTab = (r) => {
    reg = r;
    $('tabLogin').classList.toggle('sel', !r); $('tabReg').classList.toggle('sel', r);
    $('authPass2').classList.toggle('hidden', !r);
    $('authGoTxt').textContent = r ? 'СОЗДАТЬ АККАУНТ' : 'ВОЙТИ';
    $('authPass').autocomplete = r ? 'new-password' : 'current-password';
    $('authErr').textContent = '';
  };
  $('tabLogin').onclick = () => { sfx.click(); setTab(false); };
  $('tabReg').onclick = () => { sfx.click(); setTab(true); };
  $('authVer').textContent = 'LOOT DASH v' + APP_VERSION;
  $('authSrv').onclick = () => {
    const v = prompt('Адрес онлайн-сервера (например loot-dash.onrender.com):', netHost());
    if (v === null) return;
    const h = cleanHost(v);
    if (h) localStorage.setItem('rrm_server', h); else localStorage.removeItem('rrm_server');
    $('authErr').textContent = h ? '✅ Сервер: ' + h : '';
  };
  const go = async () => {
    const nick = $('authNick').value.trim(), pass = $('authPass').value;
    if (nick.length < 3) { $('authErr').textContent = 'Введи ник (минимум 3 символа)'; return; }
    if (pass.length < (reg ? 6 : 1)) { $('authErr').textContent = reg ? 'Пароль — минимум 6 символов' : 'Введи пароль'; return; }
    if (reg && pass !== $('authPass2').value) { $('authErr').textContent = 'Пароли не совпадают'; return; }
    $('authErr').textContent = '⏳ ' + (reg ? 'Создаю аккаунт…' : 'Вхожу…') + ' (сервер может просыпаться до 1 минуты)';
    $('authGo').disabled = true;
    try {
      const r = await api(reg ? '/api/register' : '/api/login', { nick, password: pass });
      $('authPass').value = ''; $('authPass2').value = '';
      saveAccount(r.token, r.account);
      sfx.cash();
      showMenuAfterAuth();
      toast((reg ? 'Добро пожаловать, ' : 'С возвращением, ') + ACC.nick + (ACC.owner ? ' 👑' : '') + '!');
    } catch (e) {
      $('authErr').textContent = '❌ ' + e.message;
    } finally { $('authGo').disabled = false; }
  };
  $('authGo').onclick = () => { sfx.click(); go(); };
  $('authPass2').onkeydown = $('authPass').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  $('btnLogout').onclick = () => { sfx.click(); logout(); };
  $('btnTop').onclick = async () => {
    const box = $('topList');
    if (!box.classList.contains('hidden')) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden'); box.textContent = '⏳ загрузка…';
    try {
      const r = await api('/api/top');
      box.innerHTML = '';
      r.top.slice(0, 10).forEach((t, i) => {
        const el = document.createElement('div');
        el.className = 'row' + (t.nick === ACC.nick ? ' me' : '');
        el.innerHTML = '<span class="pos">' + (i + 1) + '</span><span class="nm"></span><span class="sc"></span>';
        el.querySelector('.nm').textContent = (t.owner ? '👑 ' : '') + t.nick + ' · 🚔' + t.arrests;
        el.querySelector('.sc').textContent = money(t.cash);
        box.appendChild(el);
      });
      if (!r.top.length) box.textContent = 'Пока пусто — будь первым!';
    } catch (e) { box.textContent = '❌ ' + e.message; }
  };

  loadAccount();
  if (ACC.token && ACC.nick) {
    showMenuAfterAuth();
    // проверяем токен и обновляем статистику в фоне
    api('/api/me').then((r) => saveAccount(null, r.account)).catch((e) => { if (e.status === 401) logout(); });
  } else {
    showAuth();
  }
  loadRemoteServer().then(() => { if (!$('auth').classList.contains('hidden') && netHost()) $('authErr').textContent = ''; });
}

function wsSend(o) { if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(o)); }

function showNetResults(m) {
  const rows = (m.players || []).map((p) => ({
    name: p.name, role: p.role, owner: p.owner, me: p.id === S.myId,
    score: p.role === 'cop' ? (p.arrests || 0) * 300 : (p.money || 0)
  }));
  rows.sort((a, b) => b.score - a.score);
  S.over = true;
  $('controls').classList.add('hidden');
  $('gameover').classList.remove('hidden');
  hideHint();
  const board = $('board'); board.innerHTML = '';
  rows.slice(0, 10).forEach((r, i) => {
    const el = document.createElement('div');
    el.className = 'row' + (r.me ? ' me' : '');
    el.innerHTML = '<span class="pos">' + (i + 1) + '</span><span>' + (r.role === 'cop' ? '👮' : '🦹') +
      '</span><span class="nm"></span><span class="sc">' + money(r.score) + '</span>';
    el.querySelector('.nm').textContent = (r.owner ? '👑 ' : '') + r.name;
    board.appendChild(el);
  });
  const mine = rows.find((r) => r.me);
  $('finalScore').textContent = money(mine ? mine.score : 0);
  const won = m.winner === S.role;
  $('resultIcon').textContent = m.winner === 'cop' ? '🚔' : '💰';
  $('finalCaption').textContent = (m.winner === 'cop' ? 'ПОБЕДИЛА ПОЛИЦИЯ' : 'ПОБЕДИЛИ ГРАБИТЕЛИ') + (won ? ' — ТВОЯ КОМАНДА! 🏆' : '');
  $('btnRestart').textContent = '⏳ следующий раунд…';
  $('btnRestart').disabled = true;
  sfx.win();
}

function connectNet() {
  return new Promise((resolve) => {
    const base = apiBase();
    if (!base || !ACC.token) {
      $('netStatus').textContent = !base ? '⚙️ Сервер не настроен' : '🔑 Войди в аккаунт';
      resolve(false);
      return;
    }
    const url = base.replace(/^http/, 'ws') + '/ws';
    $('netStatus').textContent = '🔌 Подключение к серверу… (до 1 минуты, если сервер спал)';
    let done = false;
    try {
      S.ws = new WebSocket(url);
      S.ws.onopen = () => {
        S.wsOk = true;
        wsSend({ type: 'join', token: ACC.token, color: S.color, role: S.role, skin: S.skin[S.role === 'cop' ? 'cop' : 'robber'] || 0 });
      };
      S.ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.type === 'welcome') {
          done = true;
          S.myId = m.id;
          if (m.role) S.role = m.role;
          if (m.account) saveAccount(null, m.account);
          resolve(true);
          setTimeout(() => {
            m.players.filter((p) => p.id !== S.myId).forEach((p) => addPeer(p));
            (m.loot || []).forEach((id) => {
              const lp = lootPoints.find((l) => l.id === id);
              if (lp) { lp.ready = false; lp.cooldown = 14; lp.icon.visible = false; lp.glow.visible = false; }
            });
            if (m.roundEndsAt) S.roundEnds = now() + (m.roundEndsAt - m.serverNow);
            renderPlayers();
            addChat('__sys__', '🌐 Комната #' + m.room + ' · игроков: ' + m.players.length + ' · ты ' + (S.role === 'cop' ? '👮 коп' : '🦹 грабитель'));
          }, 50);
        } else if (m.type === 'auth_error') {
          done = true; $('netStatus').textContent = '🔑 ' + m.error; resolve(false); logout();
        } else if (m.type === 'kicked') {
          addChat('__sys__', '⚠️ ' + m.reason); toast('⚠️ ' + m.reason);
        } else if (m.type === 'player_join') {
          addPeer(m.player);
          addChat('__sys__', '🟢 ' + (m.player.owner ? '👑 ' : '') + m.player.name + ' зашёл в игру');
          renderPlayers();
        } else if (m.type === 'player_leave') {
          removePeer(m.id);
          addChat('__sys__', '🔴 ' + m.name + ' вышел');
          renderPlayers();
        } else if (m.type === 'players') {
          m.players.forEach((p) => {
            if (p.id === S.myId) { S.arrests = p.arrests || 0; if (S.role === 'robber') S.money = p.money || 0; return; }
            const rec = addPeer(p); rec.money = p.money || 0; rec.arrests = p.arrests || 0;
          });
          renderPlayers();
        } else if (m.type === 'chat') {
          addChat(m.from, m.text, m.color, m.owner);
        } else if (m.type === 'pos') {
          const p = addPeer({ id: m.id, name: m.name, color: m.color, role: m.role, owner: m.owner, skin: m.skin });
          p.tx = m.x; p.tz = m.z; p.money = m.money || 0; p.arrests = m.arrests || 0;
          p.jailed = !!m.jail;
          if (p.parts && p.parts.bag) p.parts.bag.visible = !!m.carry;
        } else if (m.type === 'act') {
          if (m.kind === 'rob') {
            const lp = lootPoints.find((l) => l.id === m.loot);
            if (lp) { lp.ready = false; lp.cooldown = 14; lp.icon.visible = false; lp.glow.visible = false; }
            floatText(m.x || 0, m.z || 0, '+' + money(m.amount || 0), '#fde047');
          }
        } else if (m.type === 'rob_denied') {
          const lp = lootPoints.find((l) => l.id === m.loot);
          if (lp) S.carried = Math.max(0, S.carried - lp.amount);
          toast('Кто-то успел раньше тебя!');
        } else if (m.type === 'jailed') {
          if (m.id === S.myId) { jailPlayer(6); addChat('__sys__', '🚔 Тебя арестовал ' + m.by); }
          else {
            const p = peerMap.get(m.id);
            if (p) { p.jailed = true; p.jailUntil = now() + 6000; addChat('__sys__', '🚔 ' + m.by + ' арестовал ' + p.name); }
          }
        } else if (m.type === 'round_end') {
          showNetResults(m);
        } else if (m.type === 'round_start') {
          $('gameover').classList.add('hidden');
          $('controls').classList.remove('hidden');
          $('btnRestart').textContent = '↻ ЕЩЁ РАУНД'; $('btnRestart').disabled = false;
          S.over = false; S.money = 0; S.carried = 0; S.arrests = 0; S.jailUntil = 0;
          S.roundEnds = now() + (m.roundEndsAt - m.serverNow);
          lootPoints.forEach((p) => { p.ready = true; p.cooldown = 0; p.icon.visible = true; p.glow.visible = true; });
          addChat('__sys__', '🔔 Новый раунд!');
        }
      };
      S.ws.onerror = () => {
        if (!done) { done = true; $('netStatus').textContent = '❌ Сервер недоступен. Попробуй ещё раз через минуту.'; resolve(false); }
      };
      S.ws.onclose = () => {
        S.wsOk = false;
        if (!done) { done = true; resolve(false); }
        if (S.running && S.mode === 'net') { addChat('__sys__', '⚠️ Соединение потеряно'); toast('⚠️ Соединение с сервером потеряно'); }
      };
      setTimeout(() => {
        if (!done) { done = true; try { S.ws.close(); } catch (e) {} $('netStatus').textContent = '⏱ Сервер не отвечает — попробуй ещё раз.'; resolve(false); }
      }, 60000);
    } catch (e) { resolve(false); }
  });
}

function addPeer(p) {
  let rec = peerMap.get(p.id);
  if (rec) {
    if (p.name) rec.name = p.name;
    if (p.role && rec.role !== p.role) { rec.role = p.role; rec.parts.ring.material.color.set(p.role === 'cop' ? 0x3b82f6 : 0xf87171); }
    return rec;
  }
  const role = p.role || 'robber';
  const ch = makeCharacter(role, role === 'cop' ? '#60a5fa' : '#f87171', p.skin);
  ch.group.position.set(0, 0, 0);
  const label = makeLabel((p.owner ? '👑 ' : '') + (p.name || 'Игрок'), role === 'cop' ? '#bfdbfe' : '#fecaca');
  label.position.y = 2.55;
  ch.group.add(label);
  scene.add(ch.group);
  rec = { id: p.id, name: p.name || 'Игрок', color: p.color || '#fff', role, x: 0, z: 0, tx: 0, tz: 0, group: ch.group, parts: ch.parts, rig: ch, phase: 0, jailed: false, money: 0, arrests: 0 };
  peerMap.set(p.id, rec);
  return rec;
}
function removePeer(id) {
  const p = peerMap.get(id);
  if (p) scene.remove(p.group);
  peerMap.delete(id);
}
function updatePeers(dt) {
  peerMap.forEach((p) => {
    const dx = p.tx - p.x, dz = p.tz - p.z;
    const moved = Math.hypot(dx, dz);
    p.x += dx * Math.min(1, dt * 10);
    p.z += dz * Math.min(1, dt * 10);
    p.group.position.set(p.x, p.jailed ? 0 : 0, p.z);
    if (moved > 0.02) p.group.rotation.y = Math.atan2(dx, dz);
    charAnim(p.rig, dt, moved > 0.05, 8.8);
  });
}

/* ---------- Чат ---------- */
function timeNow() { return new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); }
function addChat(who, text, color, owner) {
  const box = $('chatMsgs');
  const d = document.createElement('div');
  if (who === '__sys__') { d.className = 'msg sys'; d.textContent = text; }
  else {
    d.className = 'msg';
    const crown = (owner || (who === S.name && ACC.owner)) ? '👑 ' : '';
    d.innerHTML = '<span class="who" style="color:' + (color || '#7dd3fc') + '"></span><span class="txt"></span><span class="time">' + timeNow() + '</span>';
    d.querySelector('.who').textContent = crown + who;
    d.querySelector('.txt').textContent = text;
  }
  box.appendChild(d);
  box.scrollTop = box.scrollHeight;
  while (box.children.length > 80) box.removeChild(box.firstChild);
  if ($('chatPanel').classList.contains('hidden')) {
    S.unread++; $('chatBadge').textContent = S.unread; $('chatBadge').classList.remove('hidden');
  } else sfx.msg();
}
function renderPlayers() {
  const bar = $('playersBar'); bar.innerHTML = '';
  const list = [{ name: S.name, color: S.color, me: true, role: S.role }];
  bots.forEach((b) => list.push({ name: b.name, color: b.role === 'cop' ? '#3b82f6' : '#f87171', role: b.role }));
  peerMap.forEach((p) => list.push({ name: p.name, color: p.color, role: p.role }));
  list.forEach((p) => {
    const c = document.createElement('span');
    c.className = 'chip';
    c.style.borderColor = p.color;
    c.textContent = (p.role === 'cop' ? '👮 ' : '🦹 ') + (p.me ? '⭐ ' : '') + p.name;
    bar.appendChild(c);
  });
  $('onlineVal').textContent = list.length;
}
function toggleChat() {
  const opening = $('chatPanel').classList.contains('hidden');
  $('chatPanel').classList.toggle('hidden');
  if (opening) {
    S.unread = 0; $('chatBadge').classList.add('hidden'); $('chatInput').focus();
    if (S.running && !S.paused) { S.paused = true; S.pausedByChat = true; }
  } else {
    if (S.pausedByChat) { S.paused = false; S.pausedByChat = false; }
    $('chatInput').blur();
  }
}

/* ---------- Основной цикл ---------- */
function updateLocalPlayer(dt) {
  const t = now();
  if (t < S.jailUntil) { updateJail(); hideHint(); return; }
  updateJail();

  const v = inputVector();
  let speed = 7.2;
  const wantSprint = (input.sprint || input.keys['shift']) && v.len > 0.1 && S.stamina > 1;
  if (wantSprint) { speed = 11.2; S.stamina = Math.max(0, S.stamina - 26 * dt); }
  else S.stamina = Math.min(100, S.stamina + 16 * dt);

  if (v.len > 0.05) {
    const w = camRelative(v);
    const dx = w.x * speed * dt, dz = w.z * speed * dt;
    movePlayer(dx, dz);
    player.position.y = 0;
    const want = Math.atan2(w.x, w.z);
    let dr = want - player.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
    player.rotation.y += dr * Math.min(1, dt * 14);
    // камера плавно заходит за спину, когда бежишь вперёд и не крутишь экран
    if (now() - CAM.lastDrag > 1200 && v.y < -0.3) {
      let dy = (want + Math.PI) - CAM.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      CAM.yaw += dy * Math.min(1, dt * 1.6) * Math.abs(v.y);
    }
    updateLocalAnimation(dt, true, speed);
  } else {
    updateLocalAnimation(dt, false, 0);
  }

  // активное действие
  let hintLabel = '', hintProgress = 0, canAct = false, target = null;

  if (S.role === 'robber') {
    const loot = nearestLoot(player.position.x, player.position.z, 3.4);
    const inVan = Math.hypot(player.position.x - DEPOSIT.x, player.position.z - DEPOSIT.z) < DEPOSIT.r;
    if (loot) {
      canAct = true; target = loot;
      hintLabel = 'ОГРАБИТЬ · ' + money(loot.amount);
      if (input.action) S.action += dt / loot.time;
      else S.action = Math.max(0, S.action - dt * 1.5);
      hintProgress = S.action;
      if (Math.random() < dt * 4 && input.action) sfx.tick();
      if (S.action >= 1) { S.action = 0; doRob(loot); }
    } else if (inVan && S.carried > 0) {
      hintLabel = 'СДАЁШЬ КУШ В ФУРГОН';
      S.action += dt / 1.3;
      hintProgress = S.action;
      if (S.action >= 1) { S.action = 0; doDeposit(); }
    } else {
      S.action = Math.max(0, S.action - dt * 2);
      if (S.carried > 0) hintLabel = 'НЕСИ ДЕНЬГИ В ФУРГОН';
    }
  } else {
    const victim = nearestRobber(player.position.x, player.position.z, 3.2);
    if (victim) {
      canAct = true; target = victim;
      hintLabel = 'АРЕСТОВАТЬ';
      if (input.action) S.action += dt / 1.2;
      else S.action = Math.max(0, S.action - dt * 1.5);
      hintProgress = S.action;
      if (S.action >= 1) {
        S.action = 0;
        arrestTarget(victim);
      }
    } else {
      S.action = Math.max(0, S.action - dt * 2);
      hintLabel = 'ИЩИ ГРАБИТЕЛЯ';
    }
  }

  const btn = $('actionBtn');
  btn.classList.toggle('ready', canAct && S.role === 'robber');
  btn.classList.toggle('copReady', canAct && S.role === 'cop');
  btn.textContent = S.role === 'cop' ? '🚔' : '✊';

  if (hintLabel) showHint(hintLabel, hintProgress); else hideHint();

  // сеть
  if (S.mode === 'net' && S.wsOk && now() - S.lastPosSent > 90) {
    S.lastPosSent = now();
    wsSend({
      type: 'pos', x: +player.position.x.toFixed(2), z: +player.position.z.toFixed(2),
      role: S.role, money: Math.round(S.money), arrests: S.arrests,
      carry: S.carried > 0, jail: now() < S.jailUntil
    });
  }
}

function updateRound(dt) {
  if (S.mode === 'net') return;               // в онлайне раунд завершает сервер
  if (now() >= S.roundEnds && !S.over) endRound();
}

function endRound() {
  S.over = true; S.running = false;
  $('controls').classList.add('hidden');
  $('gameover').classList.remove('hidden');
  hideHint();
  $('jailBar').classList.add('hidden');
  sfx.win();

  const rows = [{ name: S.name, role: S.role, score: S.money + S.arrests * 300, me: true }];
  bots.forEach((b) => rows.push({ name: b.name, role: b.role, score: b.money + (b.role === 'cop' ? 300 * 0 : 0) }));
  peerMap.forEach((p) => rows.push({ name: p.name, role: p.role, score: (p.money || 0) + (p.arrests || 0) * 300 }));
  rows.sort((a, b) => b.score - a.score);

  const board = $('board'); board.innerHTML = '';
  rows.slice(0, 8).forEach((r, i) => {
    const el = document.createElement('div');
    el.className = 'row' + (r.me ? ' me' : '');
    el.innerHTML = '<span class="pos">' + (i + 1) + '</span><span>' + (r.role === 'cop' ? '👮' : '🦹') +
      '</span><span class="nm"></span><span class="sc">' + money(r.score) + '</span>';
    el.querySelector('.nm').textContent = r.name;
    board.appendChild(el);
  });

  const myScore = S.money + S.arrests * 300;
  $('finalScore').textContent = money(myScore);
  const best = Math.max(0, ...rows.filter((r) => r.role === S.role).map((r) => r.score));
  $('finalCaption').textContent = best === myScore && rows.length > 1
    ? 'ЛУЧШИЙ В СВОЕЙ БАНДЕ! 🏆'
    : (S.role === 'cop' ? 'ЗАДЕРЖАНИЙ: ' + S.arrests : 'ЗАРАБОТАНО ГРАБЕЖАМИ');
  $('resultIcon').textContent = S.role === 'cop' ? '🚔' : '💰';
}

function updateCamera(dt) {
  const px = player.position.x, pz = player.position.z;
  const dx = Math.sin(CAM.yaw) * Math.cos(CAM.pitch), dz = Math.cos(CAM.yaw) * Math.cos(CAM.pitch);
  const hor = Math.hypot(dx, dz) || 1;
  const want = cameraClear(px, pz, dx / hor, dz / hor, CAM.dist * Math.cos(CAM.pitch));
  const k = want / (CAM.dist * Math.cos(CAM.pitch));
  const tx = px + dx * CAM.dist * k, tz = pz + dz * CAM.dist * k;
  const ty = 1.7 + Math.sin(CAM.pitch) * CAM.dist * Math.max(0.6, k);
  const f = dt >= 1 ? 1 : Math.min(1, dt * 10);
  camera.position.x += (tx - camera.position.x) * f;
  camera.position.y += (ty - camera.position.y) * f;
  camera.position.z += (tz - camera.position.z) * f;
  camera.lookAt(px, 1.7, pz);
}

function updateLoot(dt) {
  for (const p of lootPoints) {
    if (!p.ready) {
      p.cooldown -= dt;
      p.glow.visible = false; p.icon.visible = false;
      if (p.cooldown <= 0) { p.ready = true; p.glow.visible = true; p.icon.visible = true; }
    } else {
      p.icon.position.y = 2.6 + Math.sin(now() / 400) * 0.16;
      p.icon.material.rotation = Math.sin(now() / 700) * 0.2;
      p.glow.material.opacity = 0.35 + Math.sin(now() / 500) * 0.2;
    }
  }
}

/* ---------- Витрина персонажа в меню ---------- */
const SHOW = { rig: null, role: '', skin: -1, t: 0, waveAt: 3 };
function showcaseRole() { return S.role === 'cop' ? 'cop' : 'robber'; }
function refreshShowcase() {
  if (!scene || !PEOPLE) return;
  const role = S.role === 'random' ? (SHOW.role || 'robber') : showcaseRole();
  const skin = S.skin[role] || 0;
  if (SHOW.rig && SHOW.role === role && SHOW.skin === skin) return;
  if (SHOW.rig) scene.remove(SHOW.rig.group);
  SHOW.rig = makeCharacter(role, role === 'cop' ? '#3b82f6' : '#ef4444', skin);
  SHOW.role = role; SHOW.skin = skin;
  SHOW.rig.group.position.set(0, 0, 0);
  scene.add(SHOW.rig.group);
  const list = PEOPLE[role].filter((v) => modelReady(v.key));
  const v = list.length ? list[skin % list.length] : null;
  $('heroRole').firstChild.textContent = (role === 'cop' ? '👮 ПОЛИЦЕЙСКИЙ · ' : '🦹 ГРАБИТЕЛЬ · ');
  $('heroSkin').textContent = v ? v.name : '';
  if (SHOW.rig.play) SHOW.rig.play('wave');
  SHOW.waveAt = 2.5;
}
function updateShowcase(dt) {
  const inMenu = S.mode === 'menu' && !$('menu').classList.contains('hidden');
  if (!SHOW.rig) return;
  SHOW.rig.group.visible = inMenu;
  if (!inMenu) return;
  SHOW.t += dt;
  SHOW.rig.group.rotation.y = Math.sin(SHOW.t * 0.5) * 0.5;
  SHOW.waveAt -= dt;
  if (SHOW.waveAt <= 0 && SHOW.rig.play) { SHOW.rig.play('idle'); SHOW.waveAt = 9999; }
  SHOW.rig.update(dt);
  const portrait = innerHeight > innerWidth;
  camera.position.set(Math.sin(SHOW.t * 0.15) * 0.8, 1.3, portrait ? 8.2 : 5.5);
  camera.lookAt(0, portrait ? -0.95 : 0.9, 0);
}
function levelInfo(st) {
  const xp = st ? (st.cash || 0) + (st.arrests || 0) * 300 + (st.wins || 0) * 500 : 0;
  let lvl = 1, need = 1000, left = xp;
  while (left >= need && lvl < 99) { left -= need; lvl++; need = Math.round(need * 1.25); }
  return { lvl, frac: left / need };
}
function updateMenuHeader() {
  const li = levelInfo(ACC.stats);
  $('lvlNum').textContent = li.lvl;
  $('xpBar').style.width = Math.round(li.frac * 100) + '%';
  $('heroNick').textContent = (ACC.owner ? '👑 ' : '') + (ACC.nick || 'Игрок');
  $('cashVal').textContent = money(ACC.stats ? ACC.stats.cash : 0);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (S.running && !S.paused && !S.over) {
    updateLocalPlayer(dt);
    if (S.mode === 'solo') updateBots(dt);
    updatePeers(dt);
    updateRound(dt);
    updateLoot(dt);
    updateHUD();
    updateCamera(dt);
  } else if (S.mode !== 'menu') {
    updatePeers(dt);
  }

  if (!S.paused) updateTraffic(dt);
  updateShowcase(dt);
  // лёгкая анимация декора
  decor.forEach((c) => { c.position.x += dt * 0.3; if (c.position.x > 90) c.position.x = -90; });

  renderer.render(scene, camera);
}

/* ---------- Старт/финиш ---------- */
function resetGame() {
  S.money = 0; S.carried = 0; S.arrests = 0;
  S.action = 0; S.stamina = 100; S.over = false; S.jailUntil = 0;
  $('jailBar').classList.add('hidden');
  lootPoints.forEach((p) => { p.ready = true; p.cooldown = 0; p.icon.visible = true; p.glow.visible = true; });
  S.roundEnds = now() + ROUND_MS;

  if (player) { scene.remove(player); player = null; }
  spawnPlayer();

  if (S.mode === 'solo') spawnBots();
  else { bots.forEach((b) => scene.remove(b.group)); bots.length = 0; }

  // точки спавна камеры/игрока
  CAM.yaw = 0; CAM.pitch = 0.42;
  camera.position.set(player.position.x, 5, player.position.z + 7);

  updateHUD();
  renderPlayers();
}

function startGame() {
  $('menu').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('controls').classList.remove('hidden');
  $('chatBtn').classList.remove('hidden');
  $('chatModeLbl').textContent = S.mode === 'net' ? '🌐 по сети' : '👑 одиночный (владелец)';

  resetGame();
  S.running = true; S.paused = false;

  const cd = $('countdown'); cd.classList.remove('hidden');
  let n = 3; cd.textContent = n; beep(440, 0.12, 'square', 0.1);
  const iv = setInterval(() => {
    n--;
    if (n <= 0) { clearInterval(iv); cd.classList.add('hidden'); beep(880, 0.25, 'square', 0.12); }
    else { cd.textContent = n; beep(440, 0.12, 'square', 0.1); }
  }, 650);

  addChat('__sys__', S.role === 'cop'
    ? '👮 Ты коп. Лови грабителей и жми ✊ рядом.'
    : '🦹 Ты грабитель. Чисти банк и неси куш в фургон.');
}

function toMenu() {
  S.running = false; S.over = false; S.paused = false;
  $('gameover').classList.add('hidden');
  $('pauseOv').classList.add('hidden');
  $('hud').classList.add('hidden');
  $('controls').classList.add('hidden');
  $('chatBtn').classList.add('hidden');
  $('chatPanel').classList.add('hidden');
  $('menu').classList.remove('hidden');
  $('netStatus').textContent = '';
  hideHint();
  if (S.ws) { try { S.ws.close(); } catch (e) {} S.ws = null; S.wsOk = false; }
  peerMap.forEach((p) => scene.remove(p.group)); peerMap.clear();
  bots.forEach((b) => scene.remove(b.group)); bots.length = 0;
  if (player) { scene.remove(player); player = null; }
  S.mode = 'menu';
}

function togglePause() {
  if (!S.running) return;
  S.paused = !S.paused;
  $('pauseOv').classList.toggle('hidden', !S.paused);
  $('pauseBtn').textContent = S.paused ? '▶' : '⏸';
}

/* ---------- Автообновление ---------- */
// Источник обновлений — GitHub Releases этого репозитория.
// В каждом релизе лежат: loot-dash-update-X.Y.Z.zip (игра для обновления «по воздуху»),
// LootDash-X.Y.Z.apk (Android), LootDash-unsigned-X.Y.Z.ipa (iPhone) и version.json.
//  • Android / iPhone (нативное приложение): новая версия игры скачивается в фоне
//    плагином @capgo/capacitor-updater и включается при следующем запуске
//    (или сразу — по кнопке «🔥 Обновление»). Переустанавливать APK/IPA не нужно.
//  • Браузер / PWA: service worker + version.json.
const APP_VERSION = '5.2.0';
const GH_REPO = 'tyronik2x2v2-stack/Rob-Run_Mobile';
const RELEASES_URL = 'https://github.com/' + GH_REPO + '/releases/latest';
const RELEASES_API = 'https://api.github.com/repos/' + GH_REPO + '/releases?per_page=15';
const UPD = { busy: false, ready: null, lastCheck: 0, nativeUrl: '' };

function cmpVer(a, b) {
  const pa = String(a || '0').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

function isNativeApp() {
  return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
}
function nativePlatform() {
  return window.Capacitor && window.Capacitor.getPlatform ? window.Capacitor.getPlatform() : 'web';
}
function updaterPlugin() {
  const C = window.Capacitor;
  if (!C) return null;
  if (C.Plugins && C.Plugins.CapacitorUpdater) return C.Plugins.CapacitorUpdater;
  try { return C.registerPlugin ? C.registerPlugin('CapacitorUpdater') : null; } catch (e) { return null; }
}

function showUpdateBar(text) {
  const bar = $('updateBar');
  bar.textContent = text;
  bar.classList.remove('hidden');
}

// Самый свежий релиз этой игры (в репозитории могут быть и чужие релизы — ищем наш zip)
async function fetchLatestRelease() {
  const res = await fetch(RELEASES_API, { cache: 'no-store', headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error('github ' + res.status);
  const list = await res.json();
  let best = null;
  for (const r of list) {
    if (r.draft || r.prerelease) continue;
    const zip = (r.assets || []).find((a) => /^loot-dash-update-.*\.zip$/.test(a.name));
    if (!zip) continue;
    const ver = String(r.tag_name || '').replace(/^v/, '');
    if (!best || cmpVer(ver, best.version) > 0) {
      const apk = (r.assets || []).find((a) => /\.apk$/.test(a.name));
      const ipa = (r.assets || []).find((a) => /\.ipa$/.test(a.name));
      const manifest = (r.assets || []).find((a) => a.name === 'version.json');
      best = {
        version: ver, zip: zip.browser_download_url, page: r.html_url,
        apk: apk && apk.browser_download_url, ipa: ipa && ipa.browser_download_url,
        manifest: manifest && manifest.browser_download_url, notes: r.name || ''
      };
    }
  }
  return best;
}

// Нативное приложение: скачать новую версию игры и поставить её на следующий запуск
async function nativeCheckUpdate(manual) {
  const U = updaterPlugin();
  if (!U) { if (manual) toast('Модуль обновлений недоступен'); return; }
  if (UPD.busy) { if (manual) toast('Обновление уже скачивается…'); return; }
  if (UPD.ready) { showUpdateBar('🔥 Обновление v' + UPD.ready.version + ' готово — нажми, чтобы перезапустить'); return; }
  UPD.busy = true;
  try {
    const rel = await fetchLatestRelease();
    if (!rel || cmpVer(rel.version, APP_VERSION) <= 0) {
      if (manual) toast('У тебя последняя версия v' + APP_VERSION);
      return;
    }
    UPD.nativeUrl = (nativePlatform() === 'android' && rel.apk) ? rel.apk : rel.page;
    // уже скачан ранее?
    let bundle = null;
    try {
      const list = await U.list();
      bundle = (list.bundles || []).find((b) => b.version === rel.version && b.status !== 'error');
    } catch (e) {}
    if (!bundle) {
      if (manual) toast('⬇️ Скачиваю v' + rel.version + '…');
      bundle = await U.download({ url: rel.zip, version: rel.version });
    }
    await U.next({ id: bundle.id });                     // включится при следующем запуске
    UPD.ready = { id: bundle.id, version: rel.version };
    showUpdateBar('🔥 Обновление v' + rel.version + ' готово — нажми, чтобы перезапустить');
    toast('Обновление v' + rel.version + ' скачано');
  } catch (e) {
    console.warn('update', e);
    if (manual) toast('Не удалось обновиться: ' + (e && e.message ? e.message : 'нет сети'));
  } finally {
    UPD.busy = false;
  }
}

// Браузер / PWA: сравниваем с version.json рядом с игрой
async function webCheckUpdate(manual) {
  try {
    const res = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('bad status');
    const info = await res.json();
    if (cmpVer(info.version, APP_VERSION) > 0) {
      showUpdateBar('🔥 Обновление v' + info.version + ' — нажми, чтобы обновить');
      toast('Доступно обновление v' + info.version);
    } else if (manual) {
      toast('У тебя последняя версия v' + APP_VERSION);
    }
  } catch (e) {
    if (manual) toast('Не удалось проверить обновления');
  }
}

function checkUpdate(manual) {
  UPD.lastCheck = Date.now();
  if (isNativeApp()) return nativeCheckUpdate(manual);
  if (/^https?:$/.test(location.protocol)) return webCheckUpdate(manual);
  if (manual) toast('Открой игру через приложение или сайт, чтобы обновляться');
}

async function applyUpdate() {
  if (isNativeApp()) {
    const U = updaterPlugin();
    if (U && UPD.ready) {
      toast('Перезапуск…');
      try { await U.set({ id: UPD.ready.id }); return; } catch (e) { toast('Ошибка обновления'); }
    }
    if (UPD.nativeUrl) location.href = UPD.nativeUrl;
    return;
  }
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch (e) { /* игнорируем */ }
  location.reload();
}

function setupAutoUpdate() {
  const verLabel = $('verLabel');
  if (verLabel) verLabel.textContent = 'v' + APP_VERSION + (isNativeApp() ? ' · ' + nativePlatform() : '');
  $('updateBar').onclick = () => { sfx.click(); applyUpdate(); };
  $('updateCheck').onclick = () => { sfx.click(); checkUpdate(true); };

  // нативное приложение: сообщаем, что текущая версия запустилась нормально
  // (иначе плагин откатит неудачное обновление на предыдущую версию)
  if (isNativeApp()) {
    const U = updaterPlugin();
    if (U) U.notifyAppReady().catch(() => {});
  }

  setTimeout(() => checkUpdate(false), 4000);
  setInterval(() => checkUpdate(false), 20 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - UPD.lastCheck > 2 * 60 * 1000) checkUpdate(false);
  });

  // service worker: замечаем новую версию и предлагаем обновиться
  if (!isNativeApp() && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    addEventListener('load', async () => {
      try {
        const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
        const notify = () => showUpdateBar('🔥 Новая версия скачана — нажми, чтобы обновить');
        if (reg.waiting && navigator.serviceWorker.controller) notify();
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) notify();
          });
        });
        setInterval(() => reg.update().catch(() => {}), 10 * 60 * 1000);
      } catch (e) { /* офлайн */ }
    });
  }
}

/* ---------- Меню / настройки ---------- */
function setupMenu() {
  const colorsBox = $('colors');
  ACCENT_COLORS.forEach((c, i) => {
    const s = document.createElement('button');
    s.className = 'swatch' + (i === 0 ? ' sel' : '');
    s.style.background = c;
    s.onclick = () => {
      document.querySelectorAll('.swatch').forEach((x) => x.classList.remove('sel'));
      s.classList.add('sel'); S.color = c; sfx.click();
      if (playerParts.ring) playerParts.ring.material.color.set(c);
    };
    colorsBox.appendChild(s);
  });

  document.querySelectorAll('.roleCard').forEach((card) => {
    card.onclick = () => {
      document.querySelectorAll('.roleCard').forEach((c) => c.classList.remove('sel'));
      card.classList.add('sel');
      S.role = card.dataset.role;
      sfx.click();
      refreshShowcase();
    };
  });

  const readNick = () => { S.name = ACC.nick || 'Игрок'; };

  $('btnSolo').onclick = () => {
    if (!ACC.owner) { toast('Одиночный режим — только для владельца'); return; }
    readNick();
    S.mode = 'solo';
    S.role = S.role === 'random' ? pick(['robber', 'cop']) : S.role;
    sfx.click();
    startGame();
  };

  $('btnNet').onclick = async () => {
    readNick();
    S.mode = 'net';
    S.role = S.role === 'random' ? pick(['robber', 'cop']) : S.role;
    sfx.click();
    $('btnNet').disabled = true;
    const ok = await connectNet();
    $('btnNet').disabled = false;
    if (!ok) { S.mode = 'menu'; return; }
    $('netStatus').textContent = '';
    startGame();
  };

  $('skinNext').onclick = () => {
    sfx.click();
    const role = S.role === 'random' ? SHOW.role || 'robber' : showcaseRole();
    const n = PEOPLE[role].filter((v) => modelReady(v.key)).length || 1;
    S.skin[role] = ((S.skin[role] || 0) + 1) % n;
    localStorage.setItem('ld_skin', JSON.stringify(S.skin));
    refreshShowcase();
  };
  $('howBtn').onclick = () => { sfx.click(); $('howto').classList.toggle('hidden'); };

  $('srvToggle').onclick = () => {
    const row = $('srvRow');
    row.classList.toggle('hidden');
    if (!row.classList.contains('hidden')) $('srvInput').value = localStorage.getItem('rrm_server') || '';
  };
  $('srvSave').onclick = () => {
    const v = $('srvInput').value.trim().replace(/^[a-z]+:\/\//i, '').replace(/\/$/, '');
    if (v) localStorage.setItem('rrm_server', v); else localStorage.removeItem('rrm_server');
    $('srvRow').classList.add('hidden');
    $('netStatus').textContent = v ? '✅ Сервер: ' + v : 'ℹ️ Адрес не задан';
  };

  $('btnRestart').onclick = () => {
    if (S.mode === 'net') return;               // в онлайне новый раунд запускает сервер
    $('gameover').classList.add('hidden');
    S.role = S.role === 'random' ? pick(['robber', 'cop']) : S.role;
    startGame();
  };
  $('btnMenu2').onclick = toMenu;
  $('btnResume').onclick = () => togglePause();
  $('btnQuit').onclick = () => { S.paused = false; $('pauseOv').classList.add('hidden'); toMenu(); };
  $('pauseBtn').onclick = togglePause;
  $('soundBtn').onclick = () => { S.sound = !S.sound; $('soundBtn').textContent = S.sound ? '🔊' : '🔇'; };
  $('chatBtn').onclick = () => { sfx.click(); toggleChat(); };
  $('chatClose').onclick = () => { sfx.click(); toggleChat(); };
  $('chatForm').onsubmit = (e) => {
    e.preventDefault();
    const text = $('chatInput').value.trim();
    if (!text) return;
    $('chatInput').value = '';
    if (S.mode === 'net' && S.wsOk) wsSend({ type: 'chat', text });
    addChat(S.name, text, S.color);
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && S.running && !S.paused) togglePause();
  });

  // установка PWA
  const ua = navigator.userAgent || '';
  const isiOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true || !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  if (isiOS && !standalone) $('installTip').style.display = 'block';

  let deferred = null;
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); deferred = e; $('btnInstall').style.display = 'flex';
  });
  $('btnInstall').onclick = async () => {
    if (!deferred) return;
    deferred.prompt();
    await deferred.userChoice;
    deferred = null; $('btnInstall').style.display = 'none';
  };

}

/* ---------- Портретная ориентация ---------- */
function isTouchDevice() { return ('ontouchstart' in window) || navigator.maxTouchPoints > 0; }
function checkOrientation() {
  const portrait = innerHeight >= innerWidth;
  const ov = $('rotate');
  if (!ov) return;
  const show = !portrait && isTouchDevice();
  ov.classList.toggle('hidden', !show);
  if (show && S.running && !S.paused) { S.paused = true; S.pausedByRotate = true; }
  if (!show && S.pausedByRotate) { S.paused = false; S.pausedByRotate = false; }
}
function setupOrientation() {
  addEventListener('resize', checkOrientation);
  addEventListener('orientationchange', () => setTimeout(checkOrientation, 120));
  try {
    if (screen.orientation && screen.orientation.lock) screen.orientation.lock('portrait').catch(() => {});
  } catch (e) {}
  checkOrientation();
}

/* ---------- Запуск ---------- */
initThree();
setupCameraDrag();
setupStick();
setupButtons();
setupMenu();
setupAuth();
setupAutoUpdate();
setupOrientation();

const bootLoader = $('loader');
if (bootLoader) bootLoader.classList.remove('hidden');
preloadModels().then(() => {
  buildCity();
  spawnPlayer();
  S.role = 'robber';
  player.position.set(0, 0, 0);
  updateCamera(1);
  if (player) { scene.remove(player); player = null; }
  refreshShowcase();
  if (bootLoader) bootLoader.classList.add('hidden');
  animate();
});
