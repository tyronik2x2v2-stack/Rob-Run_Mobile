'use strict';
/* ============================================================
   VEXORIUM RP — мобильная GTA-песочница
   Третьеличная криминальная песочница: маска → грабёж → мешок
   → скупщик. Полиция, розыск, аресты, машины, онлайн и чат.
   ============================================================ */

/* ---------------- утилиты ---------------- */
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const now = () => performance.now();
const money = (n) => '$' + Math.round(n).toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
const TAU = Math.PI * 2;

function toast(text, ms = 1800) {
  const t = $('toast');
  if (!t) return;
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

/* ---------------- звук ---------------- */
let AC = null, muted = false;
function beep(freq = 440, dur = 0.09, type = 'square', vol = 0.05) {
  if (muted) return;
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + dur);
    o.connect(g); g.connect(AC.destination);
    o.start(); o.stop(AC.currentTime + dur);
  } catch (e) { /* без звука */ }
}

/* ---------------- настоящие звуки ---------------- */
const AUDIO_FILES = {
  city: 'assets/audio/city.ogg', engine: 'assets/audio/engine.ogg', carstart: 'assets/audio/carstart.ogg',
  coin: 'assets/audio/coin.ogg', door: 'assets/audio/door.ogg', glass: 'assets/audio/glass.ogg',
  gun: 'assets/audio/gunshot.wav', punch: 'assets/audio/punch.wav', grab: 'assets/audio/grab.wav', alert: 'assets/audio/alert.wav'
};
const audioCache = {}, audioLoops = {};
let sirenNodes = null;

function getAC() {
  if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
  if (AC.state === 'suspended') AC.resume().catch(() => {});
  return AC;
}
function snd(name, vol = 0.6, rate = 1) {
  if (muted || !AUDIO_FILES[name]) return;
  try {
    let base = audioCache[name];
    if (!base) { base = new Audio(AUDIO_FILES[name]); base.preload = 'auto'; audioCache[name] = base; }
    const a = base.cloneNode(true);
    a.volume = clamp(vol, 0, 1); a.playbackRate = rate;
    a.play().catch(() => {});
  } catch (e) { /* без звука */ }
}
function loopSnd(name, on, vol = 0.3, rate = 1) {
  if (!AUDIO_FILES[name]) return;
  try {
    if (on) {
      if (!audioLoops[name]) {
        const a = new Audio(AUDIO_FILES[name]);
        a.loop = true; a.volume = vol; a.playbackRate = rate;
        audioLoops[name] = a;
        a.play().catch(() => {});
      }
      audioLoops[name].volume = vol;
    } else if (audioLoops[name]) {
      audioLoops[name].pause(); audioLoops[name].currentTime = 0;
      delete audioLoops[name];
    }
  } catch (e) {}
}
function stopAllLoops() { Object.keys(audioLoops).forEach((k) => loopSnd(k, false)); }

/* сирена — двухтональный синтез */
function siren(on) {
  if (muted) on = false;
  if (on && !sirenNodes) {
    try {
      const ctx = getAC();
      const o = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = 760;
      g.gain.value = 0.028;
      lfo.frequency.value = 1.4; lg.gain.value = 220;
      lfo.connect(lg); lg.connect(o.frequency);
      o.connect(g); g.connect(ctx.destination);
      o.start(); lfo.start();
      sirenNodes = { o, g, lfo };
    } catch (e) {}
  } else if (!on && sirenNodes) {
    try { sirenNodes.o.stop(); sirenNodes.lfo.stop(); } catch (e) {}
    sirenNodes = null;
  }
}

/* ---------------- 3D-модели ---------------- */
const MODEL_BASE = 'assets/models/';
const MODEL = {}, CLIPS = {};
const MODEL_LIST = {
  // люди (реальные риггованные модели с анимациями)
  'human': 'humans/Soldier.glb',
  'human-x': 'humans/Xbot.glb',
  'human-f': 'humans/Michelle.glb',
  // здания Vexorium (набор kit-predios-brasil, CC0)
  'torre': 'city3/torre_alta.glb', 'torre2': 'city3/torre_escritorios.glb',
  'mall': 'city3/shopping.glb', 'apts': 'city3/predio_apartamentos.glb',
  'bank3': 'city3/predio_banco.glb', 'hotel3': 'city3/predio_hotel.glb',
  'fabrica': 'city3/fabrica.glb', 'galpao': 'city3/galpao_carga.glb', 'deposito': 'city3/deposito.glb',
  'padaria': 'city3/padaria_toldo.glb', 'pesquisa': 'city3/centro_pesquisa.glb',
  // море и порт (kit-cidade-lowpoly, CC0)
  'trapiche': 'sea/trapiche.glb', 'porto': 'sea/porto.glb', 'barco': 'sea/barco.glb', 'canoa': 'sea/canoa.glb',
  'coqueiro': 'props3/coqueiro.glb', 'pedras': 'props3/pedras.glb', 'placa': 'props3/placa_rua.glb',
  // природа и мелочь (kit-props-brasil, CC0)
  'buriti': 'props3/buriti.glb', 'ipe': 'props3/ipe_amarelo.glb', 'araucaria': 'props3/araucaria.glb',
  'dog': 'props3/cachorro_caramelo.glb', 'lixeira': 'props3/lixeira_seletiva.glb', 'parada2': 'props3/ponto_onibus.glb',
  // здания Vexorium
  'banco': 'city2/banco.glb', 'hotel': 'city2/hotel.glb', 'mercado': 'city2/mercado.glb',
  'loja': 'city2/loja_esquina.glb', 'restaurante': 'city2/restaurante.glb', 'escritorio': 'city2/escritorio.glb',
  'predio': 'city2/predio_alto.glb', 'predio2': 'city2/predio_apartamentos.glb',
  'sobrado': 'city2/casa_sobrado.glb', 'gem': 'city2/casas_geminadas.glb', 'casa': 'city2/casa_simples.glb',
  'posto': 'city2/posto_recarga.glb',
  // уличная мебель
  'lamp': 'city2/poste_luz.glb', 'semaforo': 'city2/semaforo.glb', 'hidrante': 'city2/hidrante.glb',
  'praca': 'city2/praca.glb', 'parada': 'city2/ponto_onibus.glb', 'quiosque': 'city2/quiosque.glb', 'orelhao': 'city2/orelhao.glb',
  // машины
  'carro': 'city2/carro.glb', 'taxi': 'city2/taxi.glb', 'onibus': 'city2/onibus.glb', 'caminhao': 'city2/caminhao.glb',
  'police': 'cars/police.glb', 'van': 'cars/van.glb',
  // оружие
  'pistol': 'weapons/pistol.glb',
  // новые городские объекты Vexorium (kit-cidade-lowpoly, CC0)
  'policia': 'city4/policia.glb', 'hosp': 'city4/hospital.glb', 'shopping': 'city4/shopping.glb',
  'prefeitura': 'city4/prefeitura.glb', 'escola': 'city4/escola.glb', 'igreja': 'city4/igreja.glb',
  'monumento': 'city4/monumento.glb', 'estadio': 'city4/estadio.glb', 'aeroporto': 'city4/aeroporto.glb',
  'ponte': 'city4/ponte.glb', 'rotatoria': 'city4/rotatoria.glb', 'posto2': 'city4/posto2.glb',
  'estacionamento': 'city4/estacionamento.glb', 'praca2': 'city4/praca2.glb',
  'ambulancia': 'city4/ambulancia.glb', 'bombeiros': 'city4/caminhao_bombeiros.glb',
  'lixo': 'city4/caminhao_lixo.glb', 'pipa': 'city4/caminhao_pipa.glb',
  'eletrico': 'city4/carro_eletrico.glb', 'bicicleta': 'city4/bicicleta.glb',
  'banco_praca': 'city4/banco_praca.glb', 'pare': 'city4/placa_pare.glb',
  'parquinho': 'city4/parquinho.glb', 'sem_pe': 'city4/semaforo_ped.glb',
  'barraca': 'city4/barraca.glb', 'pipoca': 'city4/pipoca.glb', 'mesa': 'city4/mesa.glb', 'carrinho': 'city4/carrinho.glb',
  // районы и улицы (ещё наборы CC0)
  'casa_media': 'city4/casa_media.glb', 'casa_alto': 'city4/casa_alto.glb', 'casa_encosta': 'city4/casa_encosta.glb',
  'casa_b': 'city4/casa_b.glb', 'casa_c': 'city4/casa_c.glb', 'gem_b': 'city4/gem_b.glb',
  'predio_prec': 'city4/predio_prec.glb', 'predio_eco': 'city4/predio_eco.glb', 'conjunto': 'city4/conjunto.glb',
  'palafita': 'city4/palafita.glb', 'loja_simples': 'city4/loja_simples.glb', 'galeria': 'city4/galeria.glb',
  'predio_misto': 'city4/predio_misto.glb', 'feira': 'city4/feira.glb', 'biblioteca': 'city4/biblioteca.glb',
  'museu': 'city4/museu.glb', 'techhub': 'city4/techhub.glb', 'bombeiros_st': 'city4/bombeiros_st.glb',
  'posto_saude': 'city4/posto_saude.glb', 'universidade': 'city4/universidade.glb', 'oficina': 'city4/oficina.glb',
  'serraria': 'city4/serraria.glb', 'galpao': 'city4/galpao.glb', 'pavilhao': 'city4/pavilhao.glb',
  'canteiro': 'city4/canteiro.glb', 'clube': 'city4/clube.glb', 'diversoes': 'city4/diversoes.glb',
  // улица, мусор, природа, животные (kit-props, CC0)
  'carcaca': 'props3/carcaca.glb', 'pneus': 'props3/pneus.glb', 'cacamba': 'props3/cacamba.glb',
  'entulho': 'props3/entulho.glb', 'sacolixo': 'props3/sacolixo.glb', 'sofa': 'props3/sofa.glb',
  'tambor': 'props3/tambor.glb', 'carrinho_merc': 'props3/carrinho_merc.glb', 'cone': 'props3/cone.glb',
  'cavalete': 'props3/cavalete.glb', 'caixadagua': 'props3/caixadagua.glb', 'botijao': 'props3/botijao.glb',
  'varal': 'props3/varal.glb', 'tanque': 'props3/tanque.glb', 'areia': 'props3/areia.glb', 'bueiro': 'props3/bueiro.glb',
  'bananeira': 'props3/bananeira.glb', 'bambu': 'props3/bambu.glb', 'bromelia': 'props3/bromelia.glb',
  'flores': 'props3/flores.glb', 'capim': 'props3/capim.glb', 'mato': 'props3/mato.glb',
  'arbustos': 'props3/arbustos.glb', 'taboa': 'props3/taboa.glb',
  'tucano': 'props3/tucano.glb', 'arara': 'props3/arara.glb', 'capivara': 'props3/capivara.glb',
  'garca': 'props3/garca.glb', 'tartaruga': 'props3/tartaruga.glb', 'vaca': 'props3/vaca.glb',
  'quati': 'props3/quati.glb', 'sapo': 'props3/sapo.glb', 'pescaria': 'props3/pescaria.glb', 'rede': 'props3/rede.glb',
  // живность (kit-fauna, CC0)
  'papagaio': 'fauna/papagaio.glb', 'gaviao': 'fauna/gaviao.glb', 'cardeal': 'fauna/cardeal.glb'
};
const BUILDING_KEYS = ['torre', 'torre2', 'apts', 'predio', 'predio2', 'sobrado', 'gem', 'casa', 'escritorio',
  'casa_media', 'casa_b', 'casa_c', 'gem_b', 'predio_eco', 'loja_simples', 'galeria', 'predio_misto'];
const CAR_KEYS = ['carro', 'taxi', 'onibus', 'police'];const modelReady = (k) => !!(MODEL[k] && MODEL[k].isObject3D);

function preloadModels() {
  return new Promise((resolve) => {
    if (typeof THREE.GLTFLoader !== 'function') return resolve();
    const keys = Object.keys(MODEL_LIST);
    let done = 0, finished = false;
    const finish = () => { if (!finished) { finished = true; resolve(); } };
    const tick = () => {
      done++;
      const bar = $('loadBar'), txt = $('loadText');
      if (bar) bar.style.width = Math.round((done / keys.length) * 100) + '%';
      if (txt) txt.textContent = 'Загрузка Vexorium… ' + done + '/' + keys.length;
      if (done >= keys.length) finish();
    };
    const loader = new THREE.GLTFLoader();
    keys.forEach((k) => {
      loader.load(MODEL_BASE + MODEL_LIST[k], (g) => {
        MODEL[k] = g.scene; CLIPS[k] = g.animations || [];
        MODEL[k].traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        tick();
      }, undefined, () => tick());
    });
    setTimeout(finish, 25000);
  });
}

/* ---------------- материалы / примитивы ---------------- */
function mat(c, opts) { return new THREE.MeshLambertMaterial(Object.assign({ color: c }, opts || {})); }
function box(w, h, d, c, opts) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, opts));
  m.castShadow = true; m.receiveShadow = true; return m;
}

/* ---------------- персонаж ---------------- */
// Box3.setFromObject не учитывает скиннинг: у Xbot он врёт в 100 раз.
// Считаем реальные габариты по скиннингованным вершинам (boneTransform).
function renderedBox(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  let any = false;
  root.traverse((o) => {
    if (o.isSkinnedMesh && o.skeleton && typeof o.boneTransform === 'function') {
      const pos = o.geometry.attributes.position;
      if (!pos) return;
      const step = Math.max(1, Math.floor(pos.count / 600));
      for (let i = 0; i < pos.count; i += step) {
        o.boneTransform(i, v);
        v.applyMatrix4(o.matrixWorld);
        box.expandByPoint(v);
      }
      any = true;
    } else if (o.isMesh && o.geometry) {
      box.union(new THREE.Box3().setFromObject(o));
      any = true;
    }
  });
  return any ? box : null;
}

const SKIN_TONES = ['#f6d3b3', '#e8b894', '#d09a6d', '#b07b52', '#8a5734', '#5f3a22'];
const OUTFIT_COLORS = ['#f5f5f5', '#111827', '#2563eb', '#dc2626', '#16a34a', '#f59e0b', '#7c3aed', '#0ea5e9'];
const LOOK_PRESETS = {
  gangsta: { skin: '#8a5734', top: '#f5f5f5', cap: false, glasses: true },
  casual: { skin: '#e8b894', top: '#2563eb', cap: true, glasses: false },
  dark: { skin: '#b07b52', top: '#111827', cap: false, glasses: true },
  light: { skin: '#f6d3b3', top: '#f59e0b', cap: false, glasses: false }
};
const LOOK = (() => {
  const base = { skin: '#8a5734', top: '#f5f5f5', cap: false, glasses: true };
  try {
    const raw = localStorage.getItem('vxr_look');
    if (raw) return Object.assign(base, JSON.parse(raw));
  } catch (e) {}
  return base;
})();
function saveLook() { try { localStorage.setItem('vxr_look', JSON.stringify(LOOK)); } catch (e) {} }
function applyLook(rig) {
  if (!rig || !rig.traverse) return;
  rig.traverse((o) => {
    if (!o.isMesh) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    list.forEach((m) => {
      if (!m || !m.color) return;
      const tag = (m.name || '') + ' ' + (o.name || '');
      if (/joint|skin/i.test(tag)) m.color.set(LOOK.skin);
      else if (/surface|body|shirt|cloth/i.test(tag)) m.color.set(LOOK.top);
    });
  });
}
function syncLookUi() {
  document.querySelectorAll('#swSkin .sw').forEach((b) => b.classList.toggle('on', b.dataset.skin === LOOK.skin));
  document.querySelectorAll('#swTop .sw').forEach((b) => b.classList.toggle('on', b.dataset.top === LOOK.top));
  const cap = $('tgCap'); if (cap) cap.classList.toggle('on', !!LOOK.cap);
  const gl = $('tgGlasses'); if (gl) gl.classList.toggle('on', !!LOOK.glasses);
}
function lookChanged() {
  saveLook();
  if (player && player.rig && player.rig.model) applyLook(player.rig.model);
  syncLookUi();
}
function openLook() {
  syncLookUi();
  const el = $('lookOv');
  if (el) el.classList.remove('hidden');
}
function closeLook() {
  const el = $('lookOv');
  if (el) el.classList.add('hidden');
}
function buildLookUi() {
  const sk = $('swSkin'), tp = $('swTop');
  if (sk) sk.innerHTML = SKIN_TONES.map((c) => `<button class="sw" data-skin="${c}" style="background:${c}"></button>`).join('');
  if (tp) tp.innerHTML = OUTFIT_COLORS.map((c) => `<button class="sw" data-top="${c}" style="background:${c}"></button>`).join('');
  if (sk) sk.querySelectorAll('.sw').forEach((b) => { b.onclick = () => { LOOK.skin = b.dataset.skin; lookChanged(); }; });
  if (tp) tp.querySelectorAll('.sw').forEach((b) => { b.onclick = () => { LOOK.top = b.dataset.top; lookChanged(); }; });
  if ($('tgCap')) $('tgCap').onclick = () => { LOOK.cap = !LOOK.cap; lookChanged(); };
  if ($('tgGlasses')) $('tgGlasses').onclick = () => { LOOK.glasses = !LOOK.glasses; lookChanged(); };
  document.querySelectorAll('[data-preset]').forEach((b) => {
    b.onclick = () => { Object.assign(LOOK, LOOK_PRESETS[b.dataset.preset] || {}); lookChanged(); };
  });
  if ($('lookClose')) $('lookClose').onclick = () => closeLook();
  if ($('menuLook')) $('menuLook').onclick = () => openLook();
  if ($('pauseLook')) $('pauseLook').onclick = () => openLook();
  syncLookUi();
}

function makeCharacter(role, opts) {
  const isCop = role === 'cop';
  const isCiv = role === 'civilian';
  const group = new THREE.Group();
  const key = isCiv ? ((opts && opts.female) ? 'human-f' : 'human-x') : 'human';

  if (!modelReady(key)) {
    const b = box(0.7, 1.7, 0.45, isCop ? 0x1d4ed8 : 0x1f2937);
    b.position.y = 0.9; group.add(b);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.7, 20),
      new THREE.MeshBasicMaterial({ color: 0x39d98a, transparent: true, opacity: 0.7, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; group.add(ring);
    return { group, gl: false, parts: {}, play() {}, update() {}, actions: {}, setMask() {} };
  }

  const rig = (THREE.SkeletonUtils && MODEL[key].isObject3D)
    ? THREE.SkeletonUtils.clone(MODEL[key])
    : MODEL[key].clone(true);

  // окрас по роли
  const tint = new THREE.Color(isCop ? 0x6f8cff : isCiv ? 0xd6dde8 : 0x7b2a1e);
  const strength = isCop ? 0.24 : isCiv ? 0.12 : 0.4;
  rig.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    o.frustumCulled = false;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const cloned = list.map((m) => {
      const c = m.clone();
      if (c.color) c.color.lerp(tint, strength);
      if (c.map) c.map.encoding = THREE.sRGBEncoding;
      return c;
    });
    o.material = Array.isArray(o.material) ? cloned : cloned[0];
  });

  const withLook = !!(opts && opts.look);
  if (withLook) applyLook(rig);
  rig.updateMatrixWorld(true);
  const bb = renderedBox(rig) || new THREE.Box3().setFromObject(rig);
  const size = new THREE.Vector3(); bb.getSize(size);
  const k = 1.85 / Math.max(0.001, size.y);
  rig.scale.setScalar(k);
  rig.position.y = -bb.min.y * k;
  rig.userData.height = size.y * k;
  group.add(rig);

  // анимации (Idle/Walk/Run у Soldier, idle/walk/run у Xbot)
  const mixer = new THREE.AnimationMixer(rig);
  const actions = {};
  (CLIPS[key] || []).forEach((clip) => {
    const a = mixer.clipAction(clip);
    a.setLoop(THREE.LoopRepeat, Infinity);
    actions[clip.name.toLowerCase()] = a;
  });
  let cur = null;
  const alias = (want) => (want === 'sprint' || want === 'run' ? 'run' : want === 'walk' ? 'walk' : 'idle');
  const play = (want) => {
    const a = actions[alias(want)] || actions.idle || Object.values(actions)[0];
    if (!a || a === cur) return;
    if (cur) cur.fadeOut(0.16);
    a.reset().setEffectiveWeight(1).fadeIn(0.16).play();
    cur = a;
  };
  play('idle');
  if (opts && opts.clip) {
    const want = actions[String(opts.clip).toLowerCase()];
    if (want) { if (cur) cur.stop(); want.reset().setEffectiveWeight(1).play(); cur = want; }
  }
  mixer.update(0);

  // мешок с добычей на спине
  const bag = new THREE.Group();
  const bagBody = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.34, 0.32), mat(0x9a8a56));
  bagBody.castShadow = true; bag.add(bagBody);
  const bagStrap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.52, 0.06), mat(0x2b2415));
  bagStrap.position.set(-0.18, 0.06, 0); bag.add(bagStrap);
  const bagTag = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.02), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
  bagTag.position.set(0, 0.02, 0.17); bag.add(bagTag);
  bag.visible = false;
  bag.position.set(0, 1.02, -0.26);
  bag.rotation.x = -0.12;
  group.add(bag);

  // маска
  const mask = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.11, 0.22), mat(0x0b0f19));
  mask.position.set(0, 1.63, 0.1);
  mask.visible = false;
  group.add(mask);

  // аксессуары внешности (кепка и очки) — только у игрока
  let hat = null, glasses = null;
  const headBone = withLook ? rig.getObjectByName('mixamorigHead') : null;
  if (withLook) {
    const capMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
    hat = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 10, 0, TAU, 0, Math.PI / 2), capMat);
    dome.castShadow = true;
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.14), capMat);
    brim.position.set(0, 0.004, 0.135);
    brim.castShadow = true;
    hat.add(dome, brim);
    hat.visible = false;
    group.add(hat);

    glasses = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.05, 0.03), new THREE.MeshBasicMaterial({ color: 0x0b0b10 }));
    glasses.visible = false;
    group.add(glasses);
  }

  // маркер роли под ногами
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.52, 0.68, 24),
    new THREE.MeshBasicMaterial({ color: isCop ? 0x5b8cff : isCiv ? 0xffffff : 0xffd23f, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; group.add(ring);

  const headPos = new THREE.Vector3();
  return {
    group, model: rig, gl: true, mixer, actions, play, parts: { bag, ring, mask },
    setMask(v) { if (mask) mask.visible = !!v; },
    update(dt) {
      mixer.update(dt);
      if (headBone && (hat || glasses)) {
        headBone.getWorldPosition(headPos);
        group.updateMatrixWorld();
        const local = group.worldToLocal(headPos.clone());
        if (hat) {
          hat.visible = !!LOOK.cap;
          hat.position.lerp(new THREE.Vector3(local.x, local.y + 0.03, local.z), 0.45);
        }
        if (glasses) {
          glasses.visible = !!LOOK.glasses;
          glasses.position.lerp(new THREE.Vector3(local.x, local.y - 0.05, local.z + 0.12), 0.45);
        }
      }
    }
  };
}

/* ---------------- состояние ---------------- */
const BAG_MAX = 2000;
const RAID_MS = 7 * 60 * 1000;
const S = {
  mode: 'menu', running: false, paused: false, over: false,
  name: 'Игрок', role: 'civilian', mask: false,
  money: 0, bag: 0, heat: 0, stars: 0, arrests: 0, looted: 0,
  jailUntil: 0, raidEnds: 0, sirenUntil: 0, stamina: 100, vehUntil: 0, startedAt: 0,
  hp: 100, ammo: 12, shootCd: 0, reloading: false, hurtT: 0, job: null,
  level: 1, xp: 0, bank: 0, id: 1, dist: 'ДАУНТАУН',
  inCar: false, car: null, online: false, ws: null, id: 0,
  pausedByChat: false, pausedByRotate: false, ready: false
};

let scene, camera, renderer, clock;
let player = null;
let camYaw = 0, camPitch = 0.18, camDist = 7.2;
let sunLight = null;
const solids = [];
const POIS = [];
const cops = [];
const robbers = [];
const peds = [];
const traffic = [];
const cars = [];
const decor = [];
const peers = new Map();
const birds = [];

/* ---------------- мир ---------------- */
const MAP = 250;                        // половина игрового мира (500×500 м)
const STREET = 20;                      // ширина обычной улицы
const AVENUE = 30;                      // ширина проспекта
const ROAD_C = 0x2f333d, WALK_C = 0xa2a9b4, SAND_C = 0xbfae8c, GRASS_C = 0x6f8f4e;
const ROADS = [-240, -160, -80, 0, 80, 160, 240];
const BLOCK_C = [-200, -120, -40, 40, 120, 200];
const roadW = (v) => (v === 0 ? AVENUE : STREET);

const vcMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.02 });
const BAKE = {};

function paintGeo(g, hex) {
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  const c = new THREE.Color(hex);
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function mergeGeoms(list) {
  let total = 0;
  for (const g of list) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2), col = new Float32Array(total * 3);
  let off = 0;
  for (const g of list) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array.subarray(0, n * 3), off * 3);
    nor.set(g.attributes.normal.array.subarray(0, n * 3), off * 3);
    uv.set(g.attributes.uv.array.subarray(0, n * 2), off * 2);
    col.set(g.attributes.color.array.subarray(0, n * 3), off * 3);
    off += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/* Схлопываем модель в одну геометрию с вершинными цветами: 1 draw call на здание */
function bakedGeo(key) {
  if (Object.prototype.hasOwnProperty.call(BAKE, key)) return BAKE[key];
  const src = MODEL[key];
  if (!src) { BAKE[key] = null; return null; }
  const root = src.clone(true);
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const parts = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    let g = o.geometry.clone();
    if (g.index) g = g.toNonIndexed();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const col = (mats[0] && mats[0].color) ? mats[0].color.getHex() : 0xdddddd;
    paintGeo(g, col);
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'color') g.deleteAttribute(name);
    }
    parts.push(g);
  });
  if (!parts.length) { BAKE[key] = null; return null; }
  const geo = mergeGeoms(parts);
  geo.computeBoundingBox();
  const size = new THREE.Vector3();
  geo.boundingBox.getSize(size);
  BAKE[key] = { geo, size, minY: geo.boundingBox.min.y };
  return BAKE[key];
}

function instanced(geo, material, list) {
  if (!list.length) return null;
  const im = new THREE.InstancedMesh(geo, material, list.length);
  const d = new THREE.Object3D();
  list.forEach((t, i) => {
    d.position.set(t.x, t.y || 0, t.z);
    d.rotation.set(0, t.ry || 0, 0);
    d.scale.set(t.sx || 1, t.sy || 1, t.sz || 1);
    d.updateMatrix();
    im.setMatrixAt(i, d.matrix);
  });
  im.instanceMatrix.needsUpdate = true;
  im.receiveShadow = true;
  scene.add(im);
  return im;
}

function addHills() {
  const parts = [];
  const hill = (x, z, r, h, color) => {
    const g = new THREE.ConeGeometry(r, h, 7, 1).toNonIndexed();
    g.translate(x, h / 2 - 2, z);
    parts.push(paintGeo(g, color));
  };
  for (let a = 0; a < 30; a++) {
    const ang = (a / 30) * TAU;
    if (Math.sin(ang) > 0.55) continue;          // на юге океан — гор нет
    const dist = rand(310, 430);
    hill(Math.cos(ang) * dist, Math.sin(ang) * dist, rand(45, 95), rand(30, 85), pick([0x5f7a45, 0x54703f, 0x6b8452, 0x4d6a3c]));
  }
  const geo = mergeGeoms(parts);
  const mesh = new THREE.Mesh(geo, vcMat);
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function addGround() {
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), mat(GRASS_C));
  grass.rotation.x = -Math.PI / 2; grass.position.y = -0.18; grass.receiveShadow = true; scene.add(grass);

  const sand = new THREE.Mesh(new THREE.PlaneGeometry(640, 640), mat(SAND_C));
  sand.rotation.x = -Math.PI / 2; sand.position.y = -0.11; sand.receiveShadow = true; scene.add(sand);

  const plate = new THREE.Mesh(new THREE.PlaneGeometry(560, 560), mat(0x9aa2ad));
  plate.rotation.x = -Math.PI / 2; plate.position.y = -0.06; plate.receiveShadow = true; scene.add(plate);

  // океан и пляж на юге — как в Лос-Сантосе
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1600, 900), mat(0x2f7fa8));
  sea.rotation.x = -Math.PI / 2; sea.position.set(0, -0.22, 620); sea.receiveShadow = true; scene.add(sea);
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(700, 22), mat(0x8fd0e0));
  foam.rotation.x = -Math.PI / 2; foam.position.set(0, -0.14, 286); scene.add(foam);
  const beach = new THREE.Mesh(new THREE.PlaneGeometry(700, 40), mat(0xdcc79b));
  beach.rotation.x = -Math.PI / 2; beach.position.set(0, -0.13, 266); beach.receiveShadow = true; scene.add(beach);
}

function buildRoads() {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const roadList = [], walkList = [];
  for (const v of ROADS) {
    const w = roadW(v);
    roadList.push({ x: v, z: 0, y: 0.0, sx: w, sy: 0.12, sz: 560 });
    roadList.push({ x: 0, z: v, y: 0.012, sx: 560, sy: 0.12, sz: w });
    const off = w / 2 + 3;
    for (const s of [-1, 1]) {
      walkList.push({ x: v + s * off, z: 0, y: 0.07, sx: 6, sy: 0.22, sz: 560 });
      walkList.push({ x: 0, z: v + s * off, y: 0.07, sx: 560, sy: 0.22, sz: 6 });
    }
  }
  instanced(geo, mat(ROAD_C), roadList);
  instanced(geo, mat(WALK_C), walkList);
}

function buildLaneMarks() {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const list = [];
  for (const v of ROADS) {
    for (let t = -262; t <= 262; t += 12) {
      list.push({ x: v, z: t, y: 0.075, sx: 0.26, sy: 0.02, sz: 3.4 });
      list.push({ x: t, z: v, y: 0.085, sx: 3.4, sy: 0.02, sz: 0.26 });
    }
  }
  instanced(geo, new THREE.MeshBasicMaterial({ color: 0xe8e2c9 }), list);
}

function buildCrossings() {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const list = [];
  for (const vx of ROADS) {
    for (const vz of ROADS) {
      if (Math.abs(vx) > 160 || Math.abs(vz) > 160) continue;
      const hw = roadW(vx) / 2, hd = roadW(vz) / 2;
      for (let i = -2; i <= 2; i++) {
        list.push({ x: vx + i * 1.15, z: vz - hd - 3.6, y: 0.095, sx: 0.62, sy: 0.02, sz: 3.2 });
        list.push({ x: vx + i * 1.15, z: vz + hd + 3.6, y: 0.095, sx: 0.62, sy: 0.02, sz: 3.2 });
        list.push({ x: vx - hw - 3.6, z: vz + i * 1.15, y: 0.095, sx: 3.2, sy: 0.02, sz: 0.62 });
        list.push({ x: vx + hw + 3.6, z: vz + i * 1.15, y: 0.095, sx: 3.2, sy: 0.02, sz: 0.62 });
      }
    }
  }
  instanced(geo, new THREE.MeshBasicMaterial({ color: 0xf0f2f6 }), list);
}

/* пальмы: одна геометрия + InstancedMesh = 1 draw call на весь парк */
let palmCache = null;
function palmGeo() {
  if (palmCache) return palmCache;
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.22, 0.42, 6.4, 7, 1).toNonIndexed();
  trunk.translate(0, 3.2, 0);
  parts.push(paintGeo(trunk, 0x8a6a45));

  for (let i = 0; i < 7; i++) {
    const leaf = new THREE.ConeGeometry(1.35, 0.5, 4, 1).toNonIndexed();
    leaf.rotateX(Math.PI / 2);
    leaf.translate(0, 0, 1.15);
    leaf.rotateZ(0.55);
    leaf.rotateY((i / 7) * TAU);
    leaf.translate(0, 6.2, 0);
    parts.push(paintGeo(leaf, 0x4f8b3b));
  }
  const crown = new THREE.SphereGeometry(1.15, 8, 6).toNonIndexed();
  crown.translate(0, 6.3, 0);
  parts.push(paintGeo(crown, 0x3f7a33));
  palmCache = mergeGeoms(parts);
  return palmCache;
}

/* ---------------- трафик и пешеходы ---------------- */
function spawnTraffic() {
  const defs = [
    ['taxi', 'z', 4, 1, 0], ['carro', 'z', -4, -1, -170], ['onibus', 'z', 4, 1, 150],
    ['carro', 'x', 4, -1, 120], ['taxi', 'x', -4, 1, -110],
    ['carro', 'x', 84, 1, 30], ['carro', 'x', -84, -1, 140],
    ['taxi', 'z', 84, 1, -60], ['carro', 'z', -84, -1, 80]
  ];
  for (const [key, axis, lane, dir, t] of defs) {
    const x = axis === 'z' ? lane : t;
    const z = axis === 'z' ? t : lane;
    const rot = axis === 'z' ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    const car = addCarModel(key, x, z, rot);
    car.auto = { axis, dir, lane };
    car.speed = rand(9, 15);
    traffic.push(car);
  }
}

function updateTraffic(dt) {
  for (const c of traffic) {
    if (c.occupied || !c.auto) continue;
    const a = c.auto;
    if (a.axis === 'z') c.z += a.dir * c.speed * dt;
    else c.x += a.dir * c.speed * dt;
    const coord = a.axis === 'z' ? c.z : c.x;
    if (Math.abs(coord) > 248) {
      if (a.axis === 'z') c.z = -a.dir * 244; else c.x = -a.dir * 244;
    }
    c.group.position.set(c.x, 0, c.z);
    c.group.rotation.y = c.rot;
  }
}

const dogs = [];
function spawnDogs() {
  const spots = [[-20, 40], [60, 140], [-140, 200], [200, -40], [-200, -200]];
  for (const [x, z] of spots) {
    const b = bakedGeo('dog');
    if (!b) return;
    const mesh = new THREE.Mesh(b.geo, vcMat);
    const k = 0.55 / Math.max(0.001, b.size.y);
    mesh.scale.setScalar(k);
    mesh.position.set(x, -b.minY * k, z);
    mesh.castShadow = true;
    scene.add(mesh);
    dogs.push({ mesh, x, z, rot: 0, target: { x: x + rand(-40, 40), z: z + rand(-40, 40) } });
  }
}

function updateDogs(dt) {
  for (const d of dogs) {
    const dx = d.target.x - d.x, dz = d.target.z - d.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 3) { d.target = { x: clamp(d.x + rand(-50, 50), -240, 240), z: clamp(d.z + rand(-50, 50), -240, 240) }; continue; }
    const step = 1.1 * dt;
    d.x += (dx / dist) * step; d.z += (dz / dist) * step;
    d.rot = Math.atan2(dx, dz);
    d.mesh.position.set(d.x, d.mesh.position.y, d.z);
    d.mesh.rotation.y += ((d.rot - d.mesh.rotation.y + Math.PI) % TAU - Math.PI) * Math.min(1, dt * 5);
  }
}

function spawnPeds() {
  const spots = [[-60, 24], [24, -60], [60, 104], [-104, 60], [140, -44], [-164, -140], [84, 184], [-44, 184], [-140, 144], [184, 84]];
  for (const [x, z] of spots) {
    const ch = makeCharacter('civilian');
    ch.group.position.set(x, 0, z);
    scene.add(ch.group);
    peds.push({ group: ch.group, rig: ch, x, z, rot: 0, stuck: 0, last: { x, z }, target: { x: rand(-220, 220), z: rand(-220, 220) } });
  }
}

function updatePeds(dt) {
  for (const p of peds) {
    const d = Math.hypot(p.target.x - p.x, p.target.z - p.z);
    if (d < 4) p.target = { x: clamp(p.x + rand(-140, 140), -235, 235), z: clamp(p.z + rand(-140, 140), -235, 235) };
    moveBot(p, p.target.x - p.x, p.target.z - p.z, 1.9, dt);
    // если упёрся в стену — новая цель
    if (Math.hypot(p.x - p.last.x, p.z - p.last.z) < 0.02) {
      p.stuck += dt;
      if (p.stuck > 1.2) { p.target = { x: clamp(p.x + rand(-120, 120), -235, 235), z: clamp(p.z + rand(-120, 120), -235, 235) }; p.stuck = 0; }
    } else p.stuck = 0;
    p.last.x = p.x; p.last.z = p.z;
    p.rig.play('walk');
    p.rig.update(dt);
  }
}

/* ---------------- знаки и маркеры ---------------- */
function addSign(x, z, d, h, text, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = color || '#ffd23f';
  g.beginPath();
  if (g.roundRect) g.roundRect(6, 6, 500, 116, 28); else g.rect(6, 6, 500, 116);
  g.fill();
  g.font = 'bold 64px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#161006';
  g.fillText(text.slice(0, 16), 256, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sprite.scale.set(11, 2.8, 1);
  sprite.position.set(x, h + 2.2, z + d / 2 + 0.6);
  scene.add(sprite);
}

function addPoiMarker(poi) {
  const color = poi.kind === 'police' ? 0x5b8cff :
    poi.kind === 'fence' ? 0x39d98a :
      poi.kind === 'motel' ? 0xffffff : 0xffd23f;

  const ring = new THREE.Mesh(new THREE.RingGeometry(2.4, 3.1, 32),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(poi.x, 0.06, poi.z); scene.add(ring);

  const icon = document.createElement('canvas'); icon.width = 128; icon.height = 128;
  const ctx = icon.getContext('2d');
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0b1026'; ctx.fillText(poi.icon, 66, 68);
  ctx.fillStyle = poi.kind === 'fence' ? '#a7f3d0' : '#ffe066';
  ctx.fillText(poi.icon, 62, 64);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(icon), transparent: true, depthTest: false }));
  sp.scale.set(3, 3, 1); sp.position.set(poi.x, 5, poi.z); scene.add(sp);
  poi.marker = sp;
  poi.ring = ring;
  POIS.push(poi);
}

/* ---------------- дома / машины / мебель ---------------- */
function addModelMesh(key, x, z, scale, rot) {
  const b = bakedGeo(key);
  if (!b) return null;
  const mesh = new THREE.Mesh(b.geo, vcMat);
  mesh.scale.setScalar(scale);
  mesh.position.set(x, -b.minY * scale, z);
  mesh.rotation.y = rot || 0;
  mesh.castShadow = true; mesh.receiveShadow = true;
  scene.add(mesh);
  return { mesh, w: b.size.x * scale, d: b.size.z * scale, h: b.size.y * scale };
}

function addBuilding(o) {
  const { x, z, w, d, h } = o;
  const keys = (o.model && modelReady(o.model)) ? [o.model] : BUILDING_KEYS.filter(modelReady);
  const key = keys.length ? pick(keys) : null;
  const b = key ? bakedGeo(key) : null;
  let res = null;
  if (b) {
    const k = Math.min(w / b.size.x, d / b.size.z, h / b.size.y);
    res = addModelMesh(key, x, z, k, o.rot || 0);
  }
  if (res) {
    const swap = Math.abs(Math.sin(o.rot || 0)) > 0.7;
    solids.push({ x, z, w: (swap ? res.d : res.w) * 0.88, d: (swap ? res.w : res.d) * 0.88 });
    if (o.sign) addSign(x, z, swap ? res.w : res.d, res.h, o.sign, o.signColor);
  } else {
    const bx = box(w, h, d, 0x3a3f4b);
    bx.position.set(x, h / 2, z); scene.add(bx);
    solids.push({ x, z, w, d });
  }
  return res;
}

function addProp(key, x, z, h = 3, rot = 0) {
  const b = bakedGeo(key);
  if (!b) return null;
  return addModelMesh(key, x, z, h / Math.max(0.001, b.size.y), rot);
}

const CAR_NAMES = {
  carro: 'Vexor Comet', taxi: 'Vexor Cab', onibus: 'City Bus', caminhao: 'Vexor Hauler',
  police: 'Police Cruiser', van: 'Vexor Van', ambulancia: 'Ambulance', bombeiros: 'Fire Truck',
  lixo: 'Garbage Truck', pipa: 'Water Truck', eletrico: 'Volt EV', bicicleta: 'BMX'
};
function addCarModel(key, x, z, rot) {
  const holder = new THREE.Group();
  const b = modelReady(key) ? bakedGeo(key) : null;
  if (b) {
    const k = 4.6 / Math.max(b.size.x, b.size.z);
    const mesh = new THREE.Mesh(b.geo, vcMat);
    mesh.scale.setScalar(k);
    mesh.position.y = -b.minY * k;
    mesh.castShadow = true; mesh.receiveShadow = true;
    holder.add(mesh);
  } else {
    holder.add(box(2, 0.8, 4.2, 0x334155));
  }
  holder.position.set(x, 0, z); holder.rotation.y = rot;
  scene.add(holder);
  const car = { group: holder, x, z, rot, speed: 0, occupied: false, fuel: rand(35, 100), name: CAR_NAMES[key] || 'Vexor' };
  cars.push(car);
  return car;
}

const dancers = [];
function spawnDancer(x, z) {
  if (!modelReady('human-f')) return;
  const ch = makeCharacter('civilian', { female: true, clip: 'SambaDance' });
  ch.group.position.set(x, 0, z);
  ch.group.rotation.y = Math.PI;
  scene.add(ch.group);
  dancers.push(ch);
}
function spawnBirds() {
  const keys = ['papagaio', 'gaviao', 'cardeal'].filter(modelReady);
  if (!keys.length) return;
  for (let i = 0; i < 10; i++) {
    const b = bakedGeo(pick(keys));
    if (!b) continue;
    const k = rand(0.45, 0.85) / Math.max(0.001, b.size.y);
    const mesh = new THREE.Mesh(b.geo, vcMat);
    mesh.scale.setScalar(k);
    mesh.position.y = -b.minY * k;
    const holder = new THREE.Group();
    holder.add(mesh);
    scene.add(holder);
    birds.push({
      group: holder, cx: rand(-210, 210), cz: rand(-210, 250), r: rand(16, 64),
      a: rand(0, TAU), sp: rand(0.12, 0.28) * (Math.random() < 0.5 ? -1 : 1),
      y: rand(16, 40), phase: rand(0, TAU)
    });
  }
}
function updateBirds(dt) {
  for (const b of birds) {
    b.a += dt * b.sp;
    b.group.position.set(b.cx + Math.cos(b.a) * b.r, b.y + Math.sin(now() / 900 + b.phase) * 1.1, b.cz + Math.sin(b.a) * b.r);
    b.group.rotation.y = -b.a - Math.PI / 2;
  }
}

function buildWorld() {
  addGround();
  addHills();
  buildRoads();
  buildLaneMarks();
  buildCrossings();

  // ================= ключевые точки =================
  addBuilding({ x: -40, z: -40, w: 46, d: 36, h: 24, model: 'banco', sign: 'VEXORIUM BANK', signColor: '#ffd23f' });
  addPoiMarker({ id: 'bank', kind: 'rob', x: -40, z: -16, icon: '🏦', name: 'Банк Vexorium', value: 1500, time: 5, radius: 4.2, cooldown: 0, ready: true });

  addBuilding({ x: 120, z: -120, w: 38, d: 32, h: 34, model: 'bank3', sign: 'CITY BANK', signColor: '#ffd23f' });
  addPoiMarker({ id: 'bank2', kind: 'rob', x: 120, z: -98, icon: '🏦', name: 'City Bank', value: 1200, time: 4.6, radius: 4.2, cooldown: 0, ready: true });

  addBuilding({ x: -120, z: -120, w: 36, d: 28, h: 11, model: 'mercado', sign: '24/7 STORE', signColor: '#7dd3fc' });
  addPoiMarker({ id: 'store', kind: 'rob', x: -120, z: -100, icon: '🛒', name: 'Магазин 24/7', value: 420, time: 2.4, radius: 3.4, cooldown: 0, ready: true });

  addBuilding({ x: 120, z: 120, w: 50, d: 42, h: 18, model: 'shopping', sign: 'VEXORIUM MALL', signColor: '#a5b4fc' });
  addPoiMarker({ id: 'mall', kind: 'rob', x: 120, z: 143, icon: '🛍', name: 'ТЦ Vexorium Mall', value: 900, time: 3.8, radius: 4.2, cooldown: 0, ready: true });

  addBuilding({ x: 200, z: 120, w: 46, d: 34, h: 20, model: 'fabrica', sign: 'FACTORY', signColor: '#fbbf24' });
  addPoiMarker({ id: 'factory', kind: 'rob', x: 200, z: 141, icon: '🏭', name: 'Завод', value: 1100, time: 4.2, radius: 4.2, cooldown: 0, ready: true });

  addBuilding({ x: 200, z: -120, w: 42, d: 34, h: 11, model: 'posto2', sign: 'GAS 24/7', signColor: '#fca5a5' });
  addPoiMarker({ id: 'gas', kind: 'rob', x: 200, z: -100, icon: '⛽', name: 'Заправка', value: 320, time: 2.0, radius: 3.4, cooldown: 0, ready: true });

  addBuilding({ x: -200, z: 120, w: 32, d: 26, h: 12, model: 'loja', sign: 'PAWN SHOP', signColor: '#fdba74' });
  addPoiMarker({ id: 'pawn', kind: 'rob', x: -200, z: 139, icon: '💎', name: 'Ломбард', value: 620, time: 3.0, radius: 3.4, cooldown: 0, ready: true });

  addBuilding({ x: 120, z: 40, w: 30, d: 26, h: 10, model: 'restaurante', sign: 'DINER', signColor: '#f9a8d4' });
  addPoiMarker({ id: 'diner', kind: 'rob', x: 120, z: 58, icon: '🍔', name: 'Закусочная', value: 700, time: 3.2, radius: 3.4, cooldown: 0, ready: true });

  addBuilding({ x: -120, z: 40, w: 42, d: 34, h: 15, model: 'policia', sign: 'POLICE DEPT.', signColor: '#93c5fd' });
  addPoiMarker({ id: 'police', kind: 'police', x: -120, z: 60, icon: '🚔', name: 'Полицейский участок', radius: 4.6 });

  addBuilding({ x: 40, z: 200, w: 34, d: 30, h: 24, model: 'hotel3', sign: 'VEXORIUM HOTEL', signColor: '#e2e8f0' });
  addPoiMarker({ id: 'motel', kind: 'motel', x: 40, z: 220, icon: '🏨', name: 'Vexorium Hotel', radius: 4.4 });

  // больница, мэрия, школа, церковь, стадион, памятник
  addBuilding({ x: -200, z: -40, w: 46, d: 36, h: 22, model: 'hosp', sign: 'VEXORIUM HOSPITAL', signColor: '#fca5a5' });
  addPoiMarker({ id: 'hospital', kind: 'hospital', x: -200, z: -16, icon: '🏥', name: 'Больница', radius: 4.6 });
  addBuilding({ x: 40, z: -200, w: 44, d: 34, h: 24, model: 'prefeitura', sign: 'CITY HALL', signColor: '#e2e8f0' });
  addBuilding({ x: -40, z: 200, w: 42, d: 32, h: 15, model: 'escola', sign: 'SCHOOL №12', signColor: '#a7f3d0' });
  addBuilding({ x: 200, z: 40, w: 28, d: 28, h: 19, model: 'igreja' });
  addBuilding({ x: -200, z: 200, w: 54, d: 46, h: 20, model: 'estadio', sign: 'VEXORIUM ARENA', signColor: '#fde68a' });
  addBuilding({ x: 40, z: 40, w: 16, d: 16, h: 18, model: 'monumento' });
  addBuilding({ x: 200, z: -200, w: 46, d: 36, h: 22, model: 'universidade', sign: 'VEXORIUM UNIVERSITY', signColor: '#bfdbfe' });
  addBuilding({ x: 120, z: -200, w: 34, d: 28, h: 14, model: 'bombeiros_st', sign: 'FIRE DEPT. 01', signColor: '#fca5a5' });
  addBuilding({ x: -200, z: -200, w: 34, d: 28, h: 11, model: 'posto_saude', sign: 'CLINIC', signColor: '#bbf7d0' });


  // парк
  addModelMesh('praca2', -40, 120, 10, 0);
  addProp('parquinho', -64, 136, 4.2);
  for (const [bx, bz] of [[-22, 104], [-22, 136], [-58, 104], [-58, 136]]) addProp('banco_praca', bx, bz, 1.1, Math.PI / 2);
  const palms = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    palms.push({ x: -40 + Math.cos(a) * rand(9, 20), z: 120 + Math.sin(a) * rand(9, 20), ry: rand(0, TAU), sx: rand(0.8, 1.25), sy: rand(0.8, 1.3), sz: rand(0.8, 1.25) });
  }

  // ================= жилые кварталы и офисы =================
  const used = new Set(['-40,-40', '120,-120', '-120,-120', '120,120', '200,120', '200,-120', '-200,120', '120,40', '-120,40', '40,200', '-40,120',
    '-200,-40', '40,-200', '200,40', '-200,200', '40,40', '200,-200', '120,-200', '-120,-200']);
  for (const cx of BLOCK_C) {
    for (const cz of BLOCK_C) {
      if (used.has(cx + ',' + cz)) continue;
      const industrial = cx >= 120 && cz >= 120;
      const dist = Math.max(Math.abs(cx), Math.abs(cz));
      const two = Math.random() < 0.5;
      const spots = two ? [[cx - 11.5, cz], [cx + 11.5, cz]] : [[cx, cz]];
      for (const [bx, bz] of spots) {
        let model, w, d, h;
        if (industrial) {
          model = pick(['fabrica', 'galpao', 'deposito', 'pesquisa', 'oficina', 'serraria', 'pavilhao', 'canteiro']);
          w = two ? 19 : 34; d = two ? 19 : 28; h = rand(12, 26);
        } else if (dist <= 40) {
          model = pick(['torre', 'torre2', 'bank3', 'hotel3', 'mall', 'apts', 'predio_misto', 'galeria', 'techhub']);
          w = two ? 19 : 26; d = two ? 19 : 24; h = rand(42, 72);
        } else if (dist <= 120) {
          model = pick(['torre2', 'apts', 'predio', 'predio2', 'escritorio', 'hotel3', 'predio_eco', 'conjunto', 'biblioteca', 'museu']);
          w = two ? 18 : 26; d = two ? 18 : 24; h = rand(24, 46);
        } else if (dist <= 200) {
          model = pick(['mercado', 'loja', 'restaurante', 'padaria', 'sobrado', 'escritorio', 'loja_simples', 'casa_media', 'galeria', 'posto_saude']);
          w = two ? 17 : 26; d = two ? 17 : 22; h = rand(10, 20);
        } else {
          model = pick(['casa', 'gem', 'sobrado', 'padaria', 'casa_b', 'casa_c', 'gem_b', 'casa_media', 'casa_encosta', 'palafita', 'casa_alto']);
          w = two ? 17 : 24; d = two ? 17 : 22; h = rand(6, 12);
        }
        addBuilding({ x: bx, z: bz, w, d, h, model });
      }
      if (Math.random() < 0.35) palms.push({ x: cx + rand(-20, 20), z: cz + 22, ry: rand(0, TAU), sx: rand(0.7, 1.1), sy: rand(0.7, 1.1), sz: rand(0.7, 1.1) });
    }
  }

  // ================= уличная мебель =================
  for (const v of ROADS) {
    const off = roadW(v) / 2 + 8.5;
    for (let t = -220; t <= 220; t += 60) {
      addProp('lamp', v + off, t, 7);
      addProp('lamp', v - off, t, 7);
      addProp('lamp', t, v + off, 7);
      addProp('lamp', t, v - off, 7);
    }
  }
  for (const vx of [-80, 0, 80]) {
    for (const vz of [-80, 0, 80]) {
      if (vx === 0 && vz === 0) continue;
      addProp('semaforo', vx + roadW(vx) / 2 + 8, vz + roadW(vz) / 2 + 8, 5.4);
      addProp('hidrante', vx - roadW(vx) / 2 - 7, vz - roadW(vz) / 2 - 7, 1.1);
    }
  }
  for (const vx of [-160, -80, 0, 80, 160]) {
    for (const vz of [-160, -80, 0, 80, 160]) {
      addProp('pare', vx + roadW(vx) / 2 + 6, vz + roadW(vz) / 2 + 6, 2.6, Math.PI);
      addProp('sem_pe', vx + roadW(vx) / 2 + 6, vz - roadW(vz) / 2 - 6, 3.2);
    }
  }
  addModelMesh('estacionamento', 62, -158, 12, 0);
  addProp('bicicleta', 26, 104, 1.1, Math.PI / 2);
  addProp('bicicleta', -104, 26, 1.1, 0);
  addProp('parada', 16, -96, 3);
  addProp('parada', -96, 16, 3);
  addProp('quiosque', 96, 16, 3);
  addProp('quiosque', -16, 96, 3);
  addProp('orelhao', 96, -96, 2.6);
  addProp('orelhao', -176, 96, 2.6);

  // пальмы по окраинам
  for (let i = -230; i <= 230; i += 46) {
    palms.push({ x: i, z: -252, ry: rand(0, TAU), sx: 1, sy: 1, sz: 1 });
    palms.push({ x: i, z: 252, ry: rand(0, TAU), sx: 1, sy: 1, sz: 1 });
    palms.push({ x: -252, z: i, ry: rand(0, TAU), sx: 1, sy: 1, sz: 1 });
    palms.push({ x: 252, z: i, ry: rand(0, TAU), sx: 1, sy: 1, sz: 1 });
  }
  for (let x = -240; x <= 240; x += 26) {
    palms.push({ x: x + rand(-4, 4), z: 258 + rand(-3, 3), ry: rand(0, TAU), sx: rand(0.9, 1.3), sy: rand(0.9, 1.35), sz: rand(0.9, 1.3) });
  }
  instanced(palmGeo(), vcMat, palms);

  // лиственные деревья и мелочь из набора props3
  for (let i = 0; i < 26; i++) {
    const key = pick(['buriti', 'ipe', 'araucaria']);
    addProp(key, rand(-235, 235), rand(-235, 235), rand(5, 9));
  }
  for (const [lx, lz] of [[-40, 100], [120, 100], [-120, 20], [60, 40], [-60, 200], [200, 40], [-200, -40], [0, -40]]) {
    addProp('lixeira', lx, lz, 1.6);
  }
  spawnDogs();
  spawnBirds();

  // промзона: мусор, разбитые машины, стройматериалы
  const junk = ['carcaca', 'pneus', 'cacamba', 'entulho', 'tambor', 'sacolixo', 'sofa', 'carrinho_merc'];
  for (let i = 0; i < 26; i++) addProp(pick(junk), rand(105, 240), rand(100, 240), rand(1.4, 3.0), rand(0, TAU));
  // улица: конусы, кабели, бочки, брезент
  for (let i = 0; i < 30; i++) addProp(pick(['cone', 'cavalete', 'bueiro', 'caixadagua', 'botijao', 'varal', 'tanque']),
    rand(-230, 230), rand(-230, 232), rand(1.3, 2.6), rand(0, TAU));
  // зелень и цветы
  for (let i = 0; i < 34; i++) addProp(pick(['flores', 'capim', 'arbustos', 'bromelia', 'mato']),
    rand(-235, 235), rand(-235, 238), rand(0.8, 2.2), rand(0, TAU));
  // пляж: банановые пальмы, бамбук, камыш
  for (let i = 0; i < 16; i++) addProp(pick(['bananeira', 'bambu', 'taboa']), rand(-228, 228), rand(248, 300), rand(3, 6), rand(0, TAU));
  addProp('pescaria', -72, 296, 1.6, 0.4);
  addProp('rede', 44, 286, 1.4, 0);
  addProp('areia', 112, 258, 1.6, 0);
  // животные: у воды и на окраинах
  for (let i = 0; i < 8; i++) addProp(pick(['capivara', 'garca', 'tartaruga']), rand(-200, 200), rand(252, 302), rand(0.7, 1.4), rand(0, TAU));
  for (let i = 0; i < 6; i++) addProp(pick(['vaca', 'quati']), rand(-240, 240), rand(-262, -232), rand(1.2, 2), rand(0, TAU));
  addProp('feira', -96, 214, 5.2, Math.PI / 2);
  addProp('barraca', -60, 262, 3.2);
  addProp('barraca', 88, 268, 3.2);
  addProp('pipoca', -96, 250, 1.7);
  addProp('mesa', 132, 66, 1.1);
  addProp('carrinho', -30, 96, 1.4);
  addProp('mesa', -42, 112, 1.1);

  // ================= пляж, пирс, порт =================
  addModelMesh('trapiche', 0, 300, 1.6, Math.PI / 2);
  addModelMesh('barco', -34, 312, 1.4, 0.6);
  addModelMesh('canoa', 26, 296, 1.2, -0.4);
  addModelMesh('porto', 205, 236, 1.3, Math.PI);
  addModelMesh('ponte', 140, 292, 16, Math.PI / 2);
  addModelMesh('clube', -150, 268, 12, Math.PI);
  for (let i = 0; i < 3; i++) spawnDancer(-150 + (i - 1) * 7, 252 + (i % 2) * 3);
  addModelMesh('aeroporto', -290, -290, 14, Math.PI / 4);
  for (let x = -230; x <= 230; x += 28) {
    if (Math.abs(x) < 14) continue;
    addProp('coqueiro', x + rand(-6, 6), 254 + rand(-4, 4), rand(7, 10));
  }
  for (let i = 0; i < 14; i++) addProp('pedras', rand(-240, 240), rand(288, 330), rand(1.5, 3.5));

  // таблички с названиями улиц на перекрёстках
  for (const vx of [-160, -80, 0, 80, 160]) {
    for (const vz of [-160, -80, 0, 80, 160]) {
      if (Math.random() < 0.5) continue;
      addProp('placa', vx + roadW(vx) / 2 + 7, vz - roadW(vz) / 2 - 7, 3.4);
    }
  }

  // ================= машины =================
  const parked = [
    ['carro', 74, -150, 0], ['taxi', -74, 150, Math.PI], ['police', -114, 70, Math.PI],
    ['onibus', 74, 100, 0], ['caminhao', -74, -100, 0], ['carro', 152, 74, -Math.PI / 2],
    ['taxi', -152, -74, Math.PI / 2], ['carro', -6, 120, 0], ['police', 6, -120, Math.PI],
    ['caminhao', 152, -152, 0], ['carro', -152, 152, Math.PI], ['taxi', 234, 74, 0],
    ['onibus', -234, -74, Math.PI], ['carro', -74, 234, 0], ['carro', 74, -234, Math.PI],
    ['ambulancia', -184, -16, 0], ['bombeiros', -112, 22, 0], ['lixo', -168, 98, Math.PI / 2],
    ['pipa', 176, 176, 0], ['eletrico', 40, -158, 0], ['eletrico', -20, 60, Math.PI / 2]
  ];
  parked.forEach(([key, x, z, rot]) => addCarModel(key, x, z, rot));

  spawnTraffic();
  spawnPeds();
  addSign(40, 238, 18, 11, 'VEXORIUM BEACH', '#7dd3fc');
  buildArena();

  const fence = addCarModel('caminhao', 9, 60, 0.35);
  fence.locked = true; fence.occupied = true;
  addPoiMarker({ id: 'fence', kind: 'fence', x: 9, z: 66, icon: '$', name: 'Скупщик — сдать куш', radius: 5.6 });
}

/* ---------------- камера ---------------- */
function clearCameraDist(px, pz, dirX, dirZ, want) {
  const steps = 9;
  for (let i = 1; i <= steps; i++) {
    const d = (want * i) / steps;
    if (blocked(px + dirX * d, pz + dirZ * d, 0.75)) {
      return Math.max(1.8, (want * (i - 1)) / steps - 0.3);
    }
  }
  return want;
}

function updateCamera(dt) {
  if (!player) return;
  const p = S.inCar && S.car ? S.car.group.position : player.group.position;
  const armed = S.role !== 'civilian' && !S.inCar;
  const want = S.inCar ? 10.5 : (armed ? camDist * 0.78 : camDist);
  const dirX = Math.sin(camYaw), dirZ = Math.cos(camYaw);
  const dist = clearCameraDist(p.x, p.z, dirX, dirZ, want);
  const height = (S.inCar ? 5.2 : 3.4) + camPitch * 3;
  const tx = p.x + dirX * dist;
  const tz = p.z + dirZ * dist;
  const ty = Math.max(1.1, p.y + height);
  const k = Math.min(1, dt * 9);
  camera.position.x += (tx - camera.position.x) * k;
  camera.position.z += (tz - camera.position.z) * k;
  camera.position.y += (ty - camera.position.y) * k;
  camera.lookAt(p.x, 1.5, p.z);

  // солнце и тени едут за игроком — тени остаются чёткими на большой карте
  if (sunLight) {
    sunLight.position.set(p.x + 70, 120, p.z + 55);
    sunLight.target.position.set(p.x, 0, p.z);
    sunLight.target.updateMatrixWorld();
  }
}

/* ---------------- игрок ---------------- */
function spawnPlayer() {
  if (player) scene.remove(player.group);
  const ch = makeCharacter(S.role === 'cop' ? 'cop' : S.mask ? 'criminal' : 'civilian', { look: true });
  if (ch.setMask) ch.setMask(S.mask);
  if (S.role === 'civilian') applyLook(ch.model);
  const spawn = S.role === 'cop' ? { x: -120, z: 68 } : { x: 40, z: 226 };
  ch.group.position.set(spawn.x, 0, spawn.z);
  const label = makeLabel(`${S.name} · ${S.id}`);
  label.position.y = 2.6;
  ch.group.add(label);
  scene.add(ch.group);
  player = { group: ch.group, rig: ch, x: spawn.x, z: spawn.z, rot: 0, moving: false, speed: 0 };
  player.group.rotation.y = 0;
  camYaw = Math.PI;
}
function rebuildPlayer() {
  const pos = player ? player.group.position.clone() : null;
  const rot = player ? player.group.rotation.y : 0;
  spawnPlayer();
  if (pos) {
    player.group.position.copy(pos);
    player.group.rotation.y = rot;
  }
}

function makeLabel(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(6,10,20,0.66)';
  g.beginPath();
  if (g.roundRect) g.roundRect(6, 12, 244, 40, 16); else g.rect(6, 12, 244, 40);
  g.fill();
  g.font = 'bold 28px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.fillText(String(text).slice(0, 14), 128, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(3.2, 0.8, 1);
  return sp;
}

function blocked(x, z, r) {
  if (Math.abs(x) > MAP - r || Math.abs(z) > MAP - r) return true;
  for (let i = 0; i < solids.length; i++) {
    const s = solids[i];
    if (x > s.x - s.w / 2 - r && x < s.x + s.w / 2 + r && z > s.z - s.d / 2 - r && z < s.z + s.d / 2 + r) return true;
  }
  return false;
}

/* ---------------- ввод ---------------- */
const input = { x: 0, y: 0, action: false, sprint: false, keys: {} };
let stickId = null, stickActive = false, stickCenter = { x: 0, y: 0 };
let lookId = null, lookLast = { x: 0, y: 0 };

function setupStick() {
  const stick = $('stick'), knob = $('knob');
  const R = 46;
  const start = (ev) => {
    const t = ev.changedTouches ? ev.changedTouches[0] : ev;
    stickActive = true; stickId = t.identifier;
    const r = stick.getBoundingClientRect();
    stickCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    move(t); ev.preventDefault();
  };
  const move = (t) => {
    if (!stickActive) return;
    let dx = t.clientX - stickCenter.x, dy = t.clientY - stickCenter.y;
    const len = Math.hypot(dx, dy) || 1;
    const cl = Math.min(len, R);
    dx = dx / len * cl; dy = dy / len * cl;
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    input.x = dx / R; input.y = dy / R;
  };
  const end = () => {
    stickActive = false; stickId = null; input.x = 0; input.y = 0;
    knob.style.transform = 'translate(0,0)';
  };
  stick.addEventListener('touchstart', start, { passive: false });
  stick.addEventListener('touchmove', (e) => { move(e.changedTouches[0]); e.preventDefault(); }, { passive: false });
  stick.addEventListener('touchend', end);
  stick.addEventListener('touchcancel', end);
  stick.addEventListener('mousedown', start);
  addEventListener('mousemove', (e) => { if (stickActive) move(e); });
  addEventListener('mouseup', end);
}

function setupLook() {
  const el = $('game');
  const start = (ev) => {
    const t = ev.changedTouches ? ev.changedTouches[0] : ev;
    if (t.target && t.target.closest && t.target.closest('#controls,#chat,#hud')) return;
    lookId = t.identifier; lookLast = { x: t.clientX, y: t.clientY };
  };
  const move = (ev) => {
    if (lookId === null) return;
    const list = ev.changedTouches ? Array.from(ev.changedTouches) : [ev];
    const t = list.find((x) => x.identifier === lookId);
    if (!t) return;
    const dx = t.clientX - lookLast.x, dy = t.clientY - lookLast.y;
    lookLast = { x: t.clientX, y: t.clientY };
    camYaw -= dx * 0.006;
    camPitch = clamp(camPitch + dy * 0.004, -0.35, 0.9);
    ev.preventDefault();
  };
  const end = () => { lookId = null; };
  el.addEventListener('touchstart', start, { passive: true });
  el.addEventListener('touchmove', move, { passive: false });
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);
  el.addEventListener('mousedown', start);
  addEventListener('mousemove', move);
  addEventListener('mouseup', end);
}

function setupKeys() {
  const map = { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    if (map[e.code]) { input.keys[map[e.code]] = true; refreshKeyboard(); }
    if (e.code === 'Space') { input.action = true; e.preventDefault(); }
    if (e.code === 'ShiftLeft') input.sprint = true;
    if (e.code === 'KeyE') useAction();
    if (e.code === 'KeyF') toggleCar();
    if (e.code === 'KeyM') toggleMask();
    if (e.code === 'KeyQ') playerShoot();
    if (e.code === 'KeyR') reload();
  });
  addEventListener('keyup', (e) => {
    if (map[e.code]) { input.keys[map[e.code]] = false; refreshKeyboard(); }
    if (e.code === 'Space') input.action = false;
    if (e.code === 'ShiftLeft') input.sprint = false;
  });
}
function refreshKeyboard() {
  if (stickActive) return;
  input.x = (input.keys.right ? 1 : 0) - (input.keys.left ? 1 : 0);
  input.y = (input.keys.down ? 1 : 0) - (input.keys.up ? 1 : 0);
}

/* ---------------- движение игрока ---------------- */
function updatePlayer(dt) {
  if (!player) return;
  const jailed = now() < S.jailUntil;
  if (jailed) { player.speed = 0; player.rig.play('idle'); player.rig.update(dt); return; }

  const ix = input.x, iy = input.y;
  const mag = Math.hypot(ix, iy);
  const maxSpeed = (input.sprint && S.stamina > 1 ? 11.6 : 6.1) * (S.role === 'cop' ? 1.06 : 1);

  if (S.inCar && S.car) { updateCar(dt); return; }

  if (mag > 0.08) {
    const fwd = { x: -Math.sin(camYaw), z: -Math.cos(camYaw) };
    const right = { x: Math.cos(camYaw), z: -Math.sin(camYaw) };
    let mx = fwd.x * (-iy) + right.x * ix;
    let mz = fwd.z * (-iy) + right.z * ix;
    const len = Math.hypot(mx, mz) || 1;
    mx /= len; mz /= len;

    const speed = maxSpeed * Math.min(1, mag * 1.4);
    const step = speed * dt;
    const p = player.group.position;
    if (!blocked(p.x + mx * step, p.z, 0.55)) p.x += mx * step;
    if (!blocked(p.x, p.z + mz * step, 0.55)) p.z += mz * step;

    player.rot = Math.atan2(mx, mz);
    const target = player.rot;
    let diff = ((target - player.group.rotation.y + Math.PI) % TAU + TAU) % TAU - Math.PI;
    player.group.rotation.y += diff * Math.min(1, dt * 12);
    player.rig.play(speed > 7 ? 'sprint' : 'walk');
    player.moving = true;
    // камера потихоньку доворачивается за спину
    if (lookId === null) {
      const want = player.rot + Math.PI;
      let d2 = ((want - camYaw + Math.PI) % TAU + TAU) % TAU - Math.PI;
      camYaw += d2 * Math.min(1, dt * 1.2);
    }
    if (input.sprint && S.stamina > 1) S.stamina = Math.max(0, S.stamina - dt * 22);
  } else {
    player.moving = false;
    player.rig.play('idle');
    S.stamina = Math.min(100, S.stamina + dt * 18);
  }
  player.rig.update(dt);
  if (S.hp < 100 && now() > S.hurtT) S.hp = Math.min(100, S.hp + dt * 2.2);

  if (player.rig.parts.bag) player.rig.parts.bag.visible = S.bag > 0;

  // арест копами
  const criminal = S.role === 'criminal' && !S.inCar;
  if (criminal && S.stars > 0) {
    let near = false;
    for (const c of cops) {
      if (c.jailedUntil > now()) continue;
      const d = Math.hypot(c.x - player.group.position.x, c.z - player.group.position.z);
      if (d < 2.6) { near = true; break; }
    }
    S.caughtT = near ? (S.caughtT || 0) + dt : Math.max(0, (S.caughtT || 0) - dt * 1.5);
    if (S.caughtT > 1.25) arrestPlayer();
  } else {
    S.caughtT = 0;
  }
}

function arrestPlayer() {
  S.caughtT = 0;
  const lost = S.bag;
  S.bag = 0;
  S.heat = 0; S.stars = 0;
  S.jailUntil = now() + 9000;
  S.arrests = S.arrests; // копы не считаются в наш счёт
  player.group.position.set(-120, 0, 68);
  beep(160, 0.25, 'sawtooth', 0.08);
  snd('punch', 0.75);
  toast(lost > 0 ? `Тебя повязали! Груз на ${money(lost)} изъят` : 'Тебя арестовали', 2600);
  addChat('Полиция', 'Подозреваемый задержан 🚔', '#93c5fd');
}

/* ---------------- машина ---------------- */
function nearestCar() {
  if (!player) return null;
  let best = null, bd = 5.5;
  for (const c of cars) {
    if (c.locked) continue;
    const d = Math.hypot(c.x - player.group.position.x, c.z - player.group.position.z);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}
function toggleCar() {
  if (!S.running || S.paused || S.over) return;
  if (S.inCar) {
    const c = S.car;
    S.inCar = false; S.car = null; c.occupied = false;
    loopSnd('engine', false); snd('door', 0.5);
    player.group.visible = true;
    player.group.position.set(c.x + Math.cos(c.rot) * 2.4, 0, c.z - Math.sin(c.rot) * 2.4);
    toast('Вышел из машины');
    return;
  }
  const c = nearestCar();
  if (!c) return toast('Рядом нет машины');
  S.inCar = true; S.car = c; c.occupied = true;
  player.group.visible = false;
  player.group.position.set(c.x, 0, c.z);
  beep(320, 0.08, 'triangle', 0.05);
  snd('carstart', 0.6); loopSnd('engine', true, 0.2);
  S.vehUntil = now() + 3200;
  toast(`За рулём: ${c.name || 'Vexor'} · 🚗 — выйти`);
}
function updateCar(dt) {
  const c = S.car;
  let throttle = -input.y;
  const steer = input.x;
  const fuelEmpty = (c.fuel === undefined ? 100 : c.fuel) <= 0;
  if (fuelEmpty) throttle = 0;
  const brake = (throttle < -0.1 && c.speed > 0.5) || (throttle > 0.1 && c.speed < -0.5);
  if (throttle !== 0) c.speed += throttle * (brake ? 26 : 15) * dt;
  else c.speed *= (1 - dt * 1.1);
  c.speed = clamp(c.speed, -7, 27);
  if (Math.abs(c.speed) < 0.06) c.speed = 0;
  const steerRate = 1.0 * (0.35 + Math.min(1, Math.abs(c.speed) / 13));
  c.rot -= steer * dt * steerRate;
  if (c.fuel === undefined) c.fuel = 100;
  c.fuel = Math.max(0, c.fuel - dt * (0.25 + Math.abs(c.speed) * 0.09));
  if (c.fuel <= 0 && c.speed > 0.2 && !c.emptyWarned) { c.emptyWarned = true; toast('Бензин кончился 🛢'); }
  if (c.fuel > 3) c.emptyWarned = false;
  if (audioLoops.engine) audioLoops.engine.playbackRate = 0.85 + Math.min(0.8, Math.abs(c.speed) / 30);
  const nx = c.x + Math.sin(c.rot) * c.speed * dt;
  const nz = c.z + Math.cos(c.rot) * c.speed * dt;
  if (!blocked(nx, nz, 1.5)) { c.x = nx; c.z = nz; }
  else c.speed *= 0.2;
  c.group.position.set(c.x, 0, c.z);
  c.group.rotation.y = c.rot;
  player.group.position.set(c.x, 0, c.z);
  player.group.rotation.y = c.rot;
  player.rig.play('drive');
  player.rig.update(dt);
  if (lookId === null) {
    const want = c.rot + Math.PI;
    let d = ((want - camYaw + Math.PI) % TAU + TAU) % TAU - Math.PI;
    camYaw += d * Math.min(1, dt * 2.2);
  }
}

/* ---------------- стрельба и здоровье ---------------- */
function targetsForPlayer() { return S.role === 'cop' ? robbers : cops; }

function muzzleFlash(x, y, z) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
  m.position.set(x, y, z); scene.add(m);
  setTimeout(() => scene.remove(m), 70);
}
function bloodPuff(x, z) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.35, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xff4040, transparent: true, opacity: 0.7 }));
  m.position.set(x, 1.2, z); scene.add(m);
  setTimeout(() => scene.remove(m), 220);
}

function reload() {
  if (S.reloading) return;
  S.reloading = true;
  snd('door', 0.25, 1.6);
  toast('Перезарядка…', 900);
  setTimeout(() => { S.ammo = 12; S.reloading = false; updateHud(); }, 1100);
}

function playerShoot() {
  if (S.arena) return arenaShoot();
  if (!S.running || S.paused || S.over || !player) return;
  if (now() < S.jailUntil) return;
  if (S.role === 'civilian') return toast('Сначала надень маску или заступи на службу');
  if (S.inCar) return toast('Из машины не стреляем');
  if (now() < S.shootCd) return;
  if (S.ammo <= 0) return reload();

  S.ammo--; S.shootCd = now() + 300;
  snd('gun', 0.65, rand(0.96, 1.05));

  const fwd = { x: -Math.sin(camYaw), z: -Math.cos(camYaw) };
  const px = player.group.position.x, pz = player.group.position.z;
  player.group.rotation.y = Math.atan2(fwd.x, fwd.z);
  muzzleFlash(px + fwd.x * 0.9, 1.35, pz + fwd.z * 0.9);

  let best = null, bd = 1e9;
  for (const t of targetsForPlayer()) {
    if (t.jailedUntil > now()) continue;
    const dx = t.x - px, dz = t.z - pz;
    const d = Math.hypot(dx, dz);
    if (d > 28 || d < 0.2) continue;
    const dot = (dx / d) * fwd.x + (dz / d) * fwd.z;
    if (dot < 0.84) continue;
    if (d < bd) { bd = d; best = t; }
  }

  if (best) {
    const lvl = $('lvlLbl');
  if (lvl) lvl.textContent = `${S.level} LVL`;
  const xpF = $('xpFill');
  if (xpF) xpF.style.width = Math.min(100, (S.xp / xpNeed()) * 100) + '%';
  const idEl = $('idLbl');
  if (idEl) idEl.textContent = `ID ${S.id}`;
  const zoneEl = $('zoneLbl');
  if (zoneEl && player) {
    const zn = zoneAt(player.group.position.x, player.group.position.z);
    if (zn !== S.dist) { S.dist = zn; }
    zoneEl.textContent = S.dist;
  }

  const cross = $('crosshair');
    if (cross) { cross.classList.add('hit'); setTimeout(() => cross.classList.remove('hit'), 140); }
    best.hp = (best.hp === undefined ? 100 : best.hp) - (S.role === 'cop' ? 50 : 40);
    bloodPuff(best.x, best.z);
    if (best.hp <= 0) {
      best.hp = 100;
      best.jailedUntil = now() + 9000;
      best.group.visible = false;
      beep(220, 0.16, 'square', 0.05);
      if (S.role === 'cop') { S.money += 400; S.arrests += 1; toast('Грабитель обезврежен: +$400'); }
      else { S.heat = Math.min(5, S.heat + 0.9); S.lastCrime = now(); toast('Коп обезврежен — розыск растёт'); }
    }
  }
  updateHud();
  if (S.ammo <= 0) reload();
}

function damagePlayer(dmg) {
  if (S.hp <= 0) return;
  S.hp = Math.max(0, S.hp - dmg);
  S.hurtT = now() + 250;
  document.body.style.boxShadow = 'inset 0 0 90px rgba(255,0,0,.55)';
  setTimeout(() => { document.body.style.boxShadow = 'none'; }, 180);
  if (S.hp <= 0) downPlayer();
}

function downPlayer() {
  const lost = S.bag;
  S.bag = 0; S.hp = 100; S.heat = 0; S.stars = 0;
  S.jailUntil = now() + 4000;
  if (player) player.group.position.set(76, 0, 26);
  snd('punch', 0.7);
  toast(lost > 0 ? `Ты ранен и очнулся у мотеля. Груз на ${money(lost)} потерян` : 'Ты ранен и очнулся у мотеля', 2600);
}

/* ---------------- районы ---------------- */
function zoneAt(x, z) {
  if (z > 246) return 'ПЛЯЖ';
  if (x > 150 && z > 95) return 'ПРОМЗОНА';
  if (x < -150) return 'ЗАПАДНЫЙ РАЙОН';
  if (Math.abs(x) < 95 && Math.abs(z) < 95) return 'ДАУНТАУН';
  if (z > 120) return 'СПАЛЬНЫЙ РАЙОН';
  if (z < -150) return 'СЕВЕРНЫЙ РАЙОН';
  return 'ЦЕНТР';
}

/* ---------------- уровень и опыт ---------------- */
function xpNeed() { return 100 + (S.level - 1) * 60; }
function addXp(n) {
  S.xp += n;
  let leveled = false;
  while (S.xp >= xpNeed()) { S.xp -= xpNeed(); S.level += 1; leveled = true; }
  if (leveled) {
    snd('coin', 0.6, 1.3);
    toast(`Новый уровень: ${S.level} LVL`, 2400);
    S.hp = 100;
  }
  updateHud();
}

/* ---------------- телефон, работа, RP ---------- */
let jobMarker = null;

function makeIconSprite(emoji, color) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.font = 'bold 90px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(emoji, 64, 68);
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(3, 3, 1);
  return sp;
}

function initJobMarker() {
  if (jobMarker || !scene) return;
  jobMarker = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.4, 3.1, 30),
    new THREE.MeshBasicMaterial({ color: 0x39d98a, transparent: true, opacity: 0.65, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; jobMarker.add(ring);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 30, 8, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x39d98a, transparent: true, opacity: 0.18, side: THREE.DoubleSide }));
  beam.position.y = 15; jobMarker.add(beam);
  const icon = makeIconSprite('📦');
  icon.position.y = 4.2; jobMarker.add(icon);
  jobMarker.userData.icon = icon;
  jobMarker.visible = false;
  scene.add(jobMarker);
}

function setJobMarker(x, z, emoji) {
  initJobMarker();
  if (!jobMarker) return;
  jobMarker.position.set(x, 0, z);
  jobMarker.visible = true;
  if (emoji && jobMarker.userData.icon) {
    const old = jobMarker.userData.icon;
    jobMarker.remove(old);
    const sp = makeIconSprite(emoji);
    sp.position.y = 4.2;
    jobMarker.add(sp);
    jobMarker.userData.icon = sp;
  }
}

function hideJobMarker() { if (jobMarker) jobMarker.visible = false; }
function closePhone() { const el = $('phoneOv'); if (el) el.classList.add('hidden'); }
const STAR_STR = (n) => '★'.repeat(Math.max(0, Math.min(5, n))) + '☆'.repeat(5 - Math.max(0, Math.min(5, n)));
function fillPassport() {
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set('ppName', S.name || 'Игрок');
  set('ppId', '#' + (S.id || 1));
  set('ppLvl', (S.level || 1) + ' LVL');
  set('ppXp', Math.round(S.xp || 0) + ' / ' + xpNeed());
  set('ppCash', money(S.money));
  set('ppBank', money(S.bank || 0));
  set('ppZone', player ? zoneAt(player.x, player.z) : '—');
  set('ppJob', S.job ? (S.job.type === 'taxi' ? 'такси' : 'курьер') : 'нет');
  set('ppStars', STAR_STR(S.stars || 0));
  set('ppArrests', String(S.arrests || 0));
  set('ppLoot', money(S.looted || 0));
  const ms = Math.max(0, now() - (S.startedAt || now()));
  set('ppTime', Math.floor(ms / 60000) + ':' + String(Math.floor((ms % 60000) / 1000)).padStart(2, '0'));
}
function openPassport() {
  if (!S.running) return;
  fillPassport();
  const el = $('passportOv');
  if (el) el.classList.remove('hidden');
  toast('Паспорт персонажа', 1200);
}
function closePassport() {
  const el = $('passportOv');
  if (el) el.classList.add('hidden');
}
function openPhone() {
  const el = $('phoneOv'); if (!el) return;
  $('phoneMoney').textContent = `Наличные: ${money(S.money)} · HP ${Math.round(S.hp)}`;
  const pb = $('phoneBank');
  if (pb) pb.textContent = `В банке: ${money(S.bank)} · ${S.level} LVL · ${Math.round(S.xp)}/${xpNeed()} XP`;
  el.classList.remove('hidden');
}

function bankMove(toBank, amount) {
  const sum = Math.max(1, Math.round(amount || 500));
  if (toBank) {
    if (S.money < sum) return toast('Нужно $500 наличными');
    S.money -= sum; S.bank += sum;
    toast(`В банк положено ${money(sum)}`);
  } else {
    if (S.bank < sum) return toast('В банке недостаточно');
    S.bank -= sum; S.money += sum;
    toast(`Снято ${money(sum)}`);
  }
  snd('coin', 0.45);
  openPhone(); updateHud();
}

function buyAmmo() {
  if (S.money < 120) return toast('Нужно $120');
  S.money -= 120; S.ammo = 12;
  snd('coin', 0.5); toast('Патроны куплены (+12)');
  openPhone(); updateHud();
}

function goHospital() {
  if (S.money < 250) return toast('Нужно $250');
  S.money -= 250; S.hp = 100;
  snd('punch', 0.4); toast('Подлечили — HP 100');
  openPhone(); updateHud();
}

function startJob(type) {
  if (!S.running || S.over) return;
  if (S.job) return toast('Сначала закончи текущее задание');
  const targets = POIS.filter((p) => p.kind === 'rob');
  if (targets.length < 2) return;
  const from = pick(targets);
  const to = pick(targets.filter((p) => p !== from));
  S.job = {
    type, stage: 0, reward: type === 'taxi' ? 420 : 350,
    from: { x: from.x, z: from.z, name: from.name },
    to: { x: to.x, z: to.z, name: to.name }
  };
  setJobMarker(from.x, from.z, type === 'taxi' ? '🧍' : '📦');
  closePhone();
  snd('alert', 0.35);
  toast(type === 'taxi'
    ? 'Вызов такси: забери пассажира (нужна машина)'
    : 'Заказ курьера: забери посылку', 2400);
  updateHud();
}

function jobTarget() {
  const j = S.job;
  if (!j) return null;
  return j.stage === 0 ? j.from : j.to;
}

function updateJob() {
  const j = S.job;
  if (!j || !player) return;
  const t = jobTarget();
  const d = Math.hypot(player.x - t.x, player.z - t.z);
  if (d > 5) return;
  if (j.type === 'taxi' && j.stage === 0 && !S.inCar) {
    if (!j.warned || now() - j.warned > 3000) { j.warned = now(); toast('Сначала вызови/возьми машину 🚗'); }
    return;
  }
  j.stage += 1;
  if (j.stage === 1) {
    setJobMarker(j.to.x, j.to.z, j.type === 'taxi' ? '🏁' : '🏠');
    snd('door', 0.45);
    toast(`Точка доставки: ${j.to.name}`, 2400);
  } else {
    S.money += j.reward;
    addXp(35);
    snd('coin', 0.7, 1.05);
    toast(`Задание выполнено: +${money(j.reward)}`, 2200);
    S.job = null;
    hideJobMarker();
  }
  updateHud();
}

function eatFood() {
  if (S.money < 150) return toast('Нужно $150 на еду');
  S.money -= 150; S.hp = 100;
  snd('coin', 0.5); toast('Поел — HP восстановлено');
  openPhone(); updateHud();
}

/* ---------------- роли и маска ---------------- */
function toggleMask() {
  if (!S.running || S.paused || S.over) return;
  if (S.role === 'cop') return toast('Сначала сдай смену в участке');
  S.mask = !S.mask;
  S.role = S.mask ? 'criminal' : 'civilian';
  if (!S.mask && S.stars > 0) { S.mask = true; S.role = 'criminal'; return toast('Тебя ищут — маску не снять!'); }
  rebuildPlayer();
  beep(S.mask ? 520 : 240, 0.12, 'square', 0.05);
  toast(S.mask ? 'Маска надета — теперь ты грабитель 🎭' : 'Маска снята — ты обычный прохожий');
  setRoleHud();
}

function setRoleHud() {
  const el = $('roleLbl');
  if (!el) return;
  el.textContent = S.role === 'cop' ? 'ПОЛИЦИЯ' : S.role === 'criminal' ? 'БАНДИТ' : 'ГРАЖДАНИН';
  el.style.color = S.role === 'cop' ? '#93c5fd' : S.role === 'criminal' ? '#ffd23f' : '#93a1b5';
  const siren = $('btnSiren');
  if (siren) siren.style.display = S.role === 'cop' ? 'flex' : 'none';
  const maskBtn = $('btnMask');
  if (maskBtn) maskBtn.classList.toggle('on', !!S.mask);
}

/* ---------------- взаимодействие ---------------- */
function poiDistance(p) {
  const pos = player.group.position;
  return Math.hypot(p.x - pos.x, p.z - pos.z);
}

function nearestRobber() {
  let best = null, bd = 3.2;
  for (const r of robbers) {
    if (r.jailedUntil > now()) continue;
    const d = Math.hypot(r.x - player.group.position.x, r.z - player.group.position.z);
    if (d < bd) { bd = d; best = r; }
  }
  return best;
}

function refuelCost() {
  const c = S.car;
  return Math.max(20, Math.ceil((100 - (c && c.fuel !== undefined ? c.fuel : 0)) * 2));
}

function doRefuel() {
  const c = S.car;
  if (!c) return;
  const cost = refuelCost();
  if (S.money < cost) return toast(`Нужно ${money(cost)} на бензин`);
  S.money -= cost;
  c.fuel = 100;
  snd('carstart', 0.4);
  toast(`Бак полный · −${money(cost)}`);
  updateHud();
}

function currentInteraction() {
  if (!player || !S.running) return null;
  if (S.inCar) {
    const gas = POIS.find((p) => p.id === 'gas');
    if (gas && gas.radius + 16 > poiDistance(gas) && S.car && S.car.fuel < 99) {
      return { type: 'refuel', label: `Заправить · ${money(refuelCost())}`, hold: 0, poi: gas };
    }
    return null;
  }
  if (now() < S.jailUntil) return null;

  for (const p of POIS) {
    const d = poiDistance(p);
    if (p.kind === 'fence' && d < p.radius && S.bag > 0) {
      return { type: 'sell', label: 'Сдать куш скупщику', hold: 0.9, poi: p };
    }
    if (p.kind === 'police' && d < p.radius) {
      if (S.role === 'cop') return { type: 'dutyOff', label: 'Сдать смену', hold: 0, poi: p };
      if (S.role === 'criminal') return { type: 'surrender', label: 'Сдаться полиции (отдать груз)', hold: 0, poi: p };
      return { type: 'dutyOn', label: 'Заступить на службу', hold: 0, poi: p };
    }
    if (p.kind === 'rob' && d < p.radius && S.role === 'criminal') {
      if (S.bag >= BAG_MAX) return { type: 'bagFull', label: 'Мешок полон — сдай куш', hold: 0, poi: p };
      if (p.cooldown > 0) return { type: 'cool', label: `Остывает ${Math.ceil(p.cooldown)} с`, hold: 0, poi: p };
      return { type: 'rob', label: p.name, hold: p.time, poi: p, value: p.value };
    }
  }
  if (S.role === 'cop') {
    const r = nearestRobber();
    if (r) return { type: 'arrest', label: 'Арестовать грабителя', hold: 1.1, robber: r };
  }
  return null;
}

let holdT = 0, holdType = null;
function updateInteraction(dt) {
  const it = currentInteraction();
  const prompt = $('prompt'), txt = $('promptTxt'), prog = $('promptProg'), key = $('promptKey');
  if (!it) {
    prompt.classList.add('hidden');
    holdT = 0; holdType = null;
    return;
  }
  prompt.classList.remove('hidden');
  txt.textContent = it.label;
  key.textContent = it.hold > 0 ? '✊' : '✊';
  if (it.hold > 0) {
    if (input.action) {
      if (holdType !== it.type) { holdType = it.type; holdT = 0; }
      holdT += dt;
      if (holdT >= it.hold) { holdT = 0; executeInteraction(it); }
    } else {
      holdT = Math.max(0, holdT - dt * 2); holdType = null;
    }
    prog.style.width = Math.min(100, (holdT / it.hold) * 100) + '%';
  } else {
    prog.style.width = '0%';
    if (input.action) { input.action = false; executeInteraction(it); }
  }
  for (const p of POIS) if (p.cooldown > 0) p.cooldown = Math.max(0, p.cooldown - dt);
}

function executeInteraction(it) {
  if (it.type === 'refuel') { doRefuel(); return; }
  if (it.type === 'rob') {
    const take = Math.min(it.value, BAG_MAX - S.bag);
    S.bag += take; S.looted += take;
    it.poi.cooldown = 22;
    S.heat = Math.min(5, S.heat + (it.poi.id === 'bank' ? 2.4 : 1.0));
    S.lastCrime = now();
    beep(660, 0.12, 'square', 0.05);
    snd('glass', 0.55); snd('grab', 0.6); snd('alert', 0.45);
    addXp(15 + Math.round(take / 100));
    toast(`${it.poi.name}: +${money(take)} в мешок`);
    addChat('Сигнализация', `${it.poi.name} — сработала тревога! 🚨`, '#fca5a5');
    return;
  }
  if (it.type === 'sell') {
    const sum = Math.round(S.bag);
    S.money += sum; S.bag = 0;
    beep(880, 0.1, 'triangle', 0.06);
    snd('coin', 0.75);
    addXp(20);
    toast(`Куш сдан: +${money(sum)}`);
    addChat('Скупщик', `Принял товар на ${money(sum)}`, '#86efac');
    return;
  }
  if (it.type === 'dutyOn') {
    S.role = 'cop'; S.mask = false; S.heat = 0; S.stars = 0;
    rebuildPlayer();
    setRoleHud();
    toast('Ты на смене. Лови грабителей 👮');
    return;
  }
  if (it.type === 'dutyOff') {
    S.role = 'civilian'; S.mask = false;
    rebuildPlayer();
    setRoleHud();
    toast('Смена окончена');
    return;
  }
  if (it.type === 'surrender') {
    const lost = S.bag; S.bag = 0; S.heat = 0; S.stars = 0;
    S.jailUntil = now() + 5000;
    player.group.position.set(-120, 0, 68);
    toast(`Сдался: груз на ${money(lost)} изъят, но тебя не обыскали`);
    return;
  }
  if (it.type === 'arrest') {
    const r = it.robber;
    if (!r) return;
    const reward = 350 + Math.round(r.bag || 0) * 0.6;
    S.money += reward; S.arrests += 1;
    r.bag = 0; r.jailedUntil = now() + 8000;
    r.group.visible = false;
    r.x = -70; r.z = 12;
    beep(720, 0.14, 'square', 0.06);
    snd('punch', 0.6); snd('coin', 0.4, 1.3);
    toast(`Арест! +${money(reward)} премия`);
    addChat('Рация', 'Есть задержание, молодец 👮', '#93c5fd');
    if (S.sirenUntil > now()) S.money += 100;
  }
}

function useAction() {
  input.action = true;
  if (!input.holdPointer) setTimeout(() => { if (!input.holdPointer) input.action = false; }, 220);
}
function releaseAction() { input.action = false; }

/* ---------------- боты ---------------- */
const FIRST_NAMES = ['Тень', 'Кэш', 'Лиса', 'Сержант', 'Барс', 'Молния', 'Дым', 'Сокол', 'Пёс', 'Джо'];
const BOT_CHAT = ['Банк открыт, пошли 🤑', 'Копы на хвосте!', 'Я у скупщика, сдал 💰', 'Кто на магазин?',
  'Меня повязали 🚔', 'Не догонишь!', 'Полный мешок, ухожу', 'Слышал сирену?'];

function spawnCop(x, z) {
  const ch = makeCharacter('cop');
  const name = pick(FIRST_NAMES);
  const label = makeLabel(name); label.position.y = 2.6; ch.group.add(label);
  ch.group.position.set(x, 0, z);
  scene.add(ch.group);
  cops.push({ group: ch.group, rig: ch, x, z, rot: 0, name, jailedUntil: 0, state: 'patrol', target: { x: rand(-60, 60), z: rand(-60, 60) }, timer: 0 });
}
function spawnRobber(x, z) {
  const ch = makeCharacter('criminal');
  const name = pick(FIRST_NAMES);
  const label = makeLabel(name); label.position.y = 2.6; ch.group.add(label);
  ch.group.position.set(x, 0, z);
  scene.add(ch.group);
  robbers.push({ group: ch.group, rig: ch, x, z, rot: 0, name, bag: 0, jailedUntil: 0, state: 'toRob', poi: null, timer: 0 });
}

function moveBot(b, dx, dz, speed, dt) {
  const len = Math.hypot(dx, dz) || 1;
  const step = speed * dt;
  const nx = b.x + (dx / len) * step;
  const nz = b.z + (dz / len) * step;
  if (!blocked(nx, b.z, 0.6)) b.x = nx;
  if (!blocked(b.x, nz, 0.6)) b.z = nz;
  b.rot = Math.atan2(dx, dz);
  let diff = ((b.rot - b.group.rotation.y + Math.PI) % TAU + TAU) % TAU - Math.PI;
  b.group.rotation.y += diff * Math.min(1, dt * 8);
  b.group.position.set(b.x, 0, b.z);
}

function updateCops(dt) {
  for (const c of cops) {
    if (c.jailedUntil > now()) { c.group.visible = false; continue; }
    c.group.visible = true;
    const px = player.group.position.x, pz = player.group.position.z;
    const distP = Math.hypot(px - c.x, pz - c.z);
    const chase = S.role === 'criminal' && S.stars > 0 && !S.inCar && now() > S.jailUntil;
    if (chase) {
      moveBot(c, px - c.x, pz - c.z, 7.4, dt);
      c.rig.play('sprint');
      if (distP > 4 && distP < 17) {
        c.nextShot = c.nextShot || 0;
        if (now() > c.nextShot) {
          c.nextShot = now() + rand(1200, 2100);
          snd('gun', 0.32, rand(0.9, 1.0));
          muzzleFlash(c.x, 1.4, c.z);
          if (Math.random() < 0.45) damagePlayer(9 + Math.random() * 5);
        }
      }
    } else {
      if (Math.hypot(c.target.x - c.x, c.target.z - c.z) < 3) {
        c.target = { x: rand(-225, 225), z: rand(-225, 225) };
      }
      moveBot(c, c.target.x - c.x, c.target.z - c.z, 3.4, dt);
      c.rig.play('walk');
    }
    c.rig.update(dt);
    c.x = c.group.position.x; c.z = c.group.position.z;
  }
}

function updateRobbers(dt) {
  for (const r of robbers) {
    if (r.jailedUntil > now()) { r.group.visible = false; continue; }
    r.group.visible = true;
    const px = player.group.position.x, pz = player.group.position.z;
    const copNear = S.role === 'cop' && Math.hypot(px - r.x, pz - r.z) < 9;

    if (copNear) { r.state = 'flee'; }
    else if (r.state === 'flee' && Math.hypot(px - r.x, pz - r.z) > 16) { r.state = 'toRob'; r.poi = null; }

    if (r.state === 'toRob') {
      if (!r.poi) r.poi = pick(POIS.filter((p) => p.kind === 'rob'));
      const d = Math.hypot(r.poi.x - r.x, r.poi.z - r.z);
      if (d < 3) {
        r.timer += dt;
        r.robT = r.robT || r.poi.time;
        r.rig.play('pick-up');
        if (r.timer > r.robT) {
          r.bag = Math.min(1800, r.bag + r.poi.value);
          r.timer = 0; r.robT = 0; r.poi = null; r.state = 'toFence';
        }
      } else {
        moveBot(r, r.poi.x - r.x, r.poi.z - r.z, 3.9, dt);
        r.rig.play('walk');
      }
    } else if (r.state === 'toFence') {
      const d = Math.hypot(0 - r.x, 40 - r.z);
      if (d < 4.5) { r.bag = 0; r.state = 'toRob'; r.poi = null; }
      else { moveBot(r, 0 - r.x, 40 - r.z, 4.1, dt); r.rig.play('walk'); }
    } else if (r.state === 'flee') {
      moveBot(r, r.x - px, r.z - pz, 6.4, dt);
      r.rig.play('sprint');
    }
    r.rig.update(dt);
    if (r.rig.parts.bag) r.rig.parts.bag.visible = r.bag > 0;
    r.x = r.group.position.x; r.z = r.group.position.z;
  }
}

/* ---------------- розыск ---------------- */
function updatePursuit(dt) {
  if (!S.pursuit && S.running && S.role === 'criminal' && S.stars >= 3 && !S.inCar) {
    const startX = clamp(player.x + rand(-25, 25), -235, 235);
    S.pursuit = addCarModel('police', startX, clamp(player.z + 80, -245, 245), Math.PI);
    siren(true); S.sirenUntil = now() + 18000;
    toast('Погоня! Полицейский автомобиль едет за тобой', 2200);
  }
  const c = S.pursuit;
  if (!c) return;
  if (S.stars <= 0 || S.role !== 'criminal') {
    scene.remove(c.group);
    const i = cars.indexOf(c); if (i >= 0) cars.splice(i, 1);
    S.pursuit = null; siren(false);
    return;
  }
  const dx = player.x - c.x, dz = player.z - c.z;
  const d = Math.hypot(dx, dz);
  const want = Math.atan2(dx, dz);
  let diff = ((want - c.rot + Math.PI * 3) % TAU) - Math.PI;
  c.rot += diff * Math.min(1, dt * 2.2);
  const sp = d > 6 ? 16 : 4;
  const nx = c.x + Math.sin(c.rot) * sp * dt, nz = c.z + Math.cos(c.rot) * sp * dt;
  if (!blocked(nx, nz, 1.7)) { c.x = nx; c.z = nz; }
  else { c.rot += dt * 1.6; }
  c.group.position.set(c.x, 0, c.z);
  c.group.rotation.y = c.rot;
  if (d < 3.0 && now() > S.jailUntil) arrestPlayer();
}

function updateHeat(dt) {
  if (S.role !== 'criminal') { S.heat = Math.max(0, S.heat - dt * 0.6); S.stars = 0; return; }
  if (S.lastCrime && now() - S.lastCrime > 8000) S.heat = Math.max(0, S.heat - dt * 0.22);
  const prev = S.stars;
  S.stars = Math.min(5, Math.floor(S.heat));
  if (S.stars > prev && S.stars > 0) beep(300 + S.stars * 80, 0.12, 'square', 0.05);
}

/* ---------------- рейд ---------------- */
function startGame(mode) {
  S.mode = mode;
  S.running = true; S.paused = false; S.over = false;
  S.money = 0; S.bag = 0; S.heat = 0; S.stars = 0; S.arrests = 0; S.looted = 0;
  S.role = 'civilian'; S.mask = false; S.inCar = false; S.car = null;
  S.jailUntil = 0; S.stamina = 100; S.sirenUntil = 0; S.lastCrime = 0;
  S.job = null; hideJobMarker(); closePhone(); closePassport();
  S.startedAt = now(); S.vehUntil = 0;
  const jcEl = $('jobCard'); if (jcEl) jcEl.classList.add('hidden');
  if (S.pursuit) {
    scene.remove(S.pursuit.group);
    const pi = cars.indexOf(S.pursuit);
    if (pi >= 0) cars.splice(pi, 1);
    S.pursuit = null;
  }
  siren(false);
  S.raidEnds = now() + RAID_MS;

  POIS.forEach((p) => { p.cooldown = 0; });
  cars.forEach((c) => { if (!c.locked) { c.occupied = false; } });

  if (S.online) connectWs();
  else disconnectWs();

  spawnPlayer();
  S.role = 'civilian';

  cops.forEach((c) => scene.remove(c.group));
  cops.length = 0;
  robbers.forEach((r) => scene.remove(r.group));
  robbers.length = 0;
  spawnCop(-110, 60);
  spawnCop(-40, -60);
  spawnCop(90, 60);
  spawnRobber(-30, 40);
  spawnRobber(100, 110);
  spawnRobber(-160, -70);
  spawnRobber(170, 30);

  $('menu').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('controls').classList.remove('hidden');
  $('endOv').classList.add('hidden');
  $('pauseOv').classList.add('hidden');
  setRoleHud();
  updateHud();
  loopSnd('city', true, 0.14);
  addChat('Город', 'Смена началась. Маска 🎭 — режим бандита, 📱 — телефон и работа.', '#ffd23f');
  toast('Vexorium · 7 минут смены');
  beep(520, 0.1, 'triangle', 0.05);
  try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('portrait').catch(() => {}); } catch (e) {}
}

function endGame() {
  if (S.over) return;
  S.over = true; S.running = false;
  const days = Math.max(0, Math.round(S.money / 500));
  $('endMoney').textContent = money(S.money);
  $('endLoot').textContent = money(S.looted);
  $('endArrests').textContent = String(S.arrests);
  $('endDays').textContent = String(days);
  $('endTitle').textContent = 'Облава: город закрыт';
  $('endSub').textContent = days > 0
    ? `Твой срок — ${days} дн. за ${money(S.money)} на руках. Новый рейд — новая история.`
    : 'Ты ушёл чистым. В следующий раз бери больше.';
  $('endOv').classList.remove('hidden');
  closePassport();
  $('hud').classList.add('hidden');
  $('controls').classList.add('hidden');
  beep(300, 0.2, 'triangle', 0.05);
  stopAllLoops(); siren(false);
}

function toMenu() {
  S.running = false; S.over = false; S.paused = false;
  disconnectWs();
  $('menu').classList.remove('hidden');
  $('hud').classList.add('hidden');
  $('controls').classList.add('hidden');
  $('endOv').classList.add('hidden');
  $('pauseOv').classList.add('hidden');
  $('chat').classList.add('hidden');
  stopAllLoops(); siren(false);
  spawnPlayer();
}

function togglePause(force) {
  if (!S.running || S.over) return;
  S.paused = force !== undefined ? force : !S.paused;
  $('pauseOv').classList.toggle('hidden', !S.paused);
  if (S.paused) drawBigMap();
}


/* ================= АРЕНА: режим перестрелки ================= */
const ARENA_C = { x: 0, z: -390 };
const ARENA_WEAPONS = {
  pistol: { name: 'Пистолет', dmg: 34, cd: 320, mag: 12, price: 0 },
  smg: { name: 'ПП «Вектор»', dmg: 22, cd: 105, mag: 30, price: 1250 },
  shotgun: { name: 'Дробовик', dmg: 95, cd: 780, mag: 6, price: 2000 },
  rifle: { name: 'Автомат «Векс»', dmg: 40, cd: 135, mag: 30, price: 2700 }
};
const BUY_ITEMS = [
  { id: 'pistol', label: 'Пистолет', note: 'базовый', price: 0, kind: 'weapon' },
  { id: 'smg', label: 'ПП «Вектор»', note: 'скорострельный', price: 1250, kind: 'weapon' },
  { id: 'shotgun', label: 'Дробовик', note: 'вблизи', price: 2000, kind: 'weapon' },
  { id: 'rifle', label: 'Автомат «Векс»', note: 'урон 40', price: 2700, kind: 'weapon' },
  { id: 'armor', label: 'Броня', note: 'гасит половину урона', price: 650, kind: 'armor' },
  { id: 'ammo', label: 'Патроны', note: 'полный магазин', price: 100, kind: 'ammo' }
];
const ARENA = {
  on: false, phase: 'idle', round: 0, you: 0, bots: 0, money: 800,
  kills: 0, deaths: 0, weapon: 'pistol', armor: 0, tEnd: 0
};
const arenaBots = [];

function buildArena() {
  const cx = ARENA_C.x, cz = ARENA_C.z;
  const floor = new THREE.Mesh(new THREE.BoxGeometry(84, 0.4, 64), mat(0x7d848e));
  floor.position.set(cx, -0.12, cz); floor.receiveShadow = true; scene.add(floor);
  const wall = (x, z, w, d, h, c) => {
    const m = box(w, h, d, c || 0x6b7280);
    m.position.set(x, h / 2, z); scene.add(m);
    solids.push({ x, z, w, d });
  };
  wall(cx, cz - 32, 84, 2, 7, 0x59616d);
  wall(cx, cz + 32, 84, 2, 7, 0x59616d);
  wall(cx - 42, cz, 2, 64, 7, 0x59616d);
  wall(cx + 42, cz, 2, 64, 7, 0x59616d);
  const crates = [[-26, -14, 4, 4], [-18, -14, 4, 4], [-26, -20, 4, 4], [22, -12, 6, 3], [26, 2, 3, 8],
    [-8, 6, 6, 2], [-2, 6, 6, 2], [10, -26, 8, 3], [-30, 10, 3, 10], [16, 18, 10, 3], [0, -6, 8, 2]];
  for (const [dx, dz, w, d] of crates) wall(cx + dx, cz + dz, w, d, 2.6, 0x8a6a45);
  wall(cx - 14, cz + 20, 10, 4, 3.2, 0x2f6f6a);
  wall(cx + 24, cz + 22, 4, 10, 3.2, 0x8a3f3f);
  wall(cx - 34, cz - 24, 3, 3, 4.2, 0x3f4a58);

  const site = new THREE.Mesh(new THREE.RingGeometry(4.6, 5.6, 32),
    new THREE.MeshBasicMaterial({ color: 0xff5c5c, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
  site.rotation.x = -Math.PI / 2; site.position.set(cx, 0.12, cz - 18); scene.add(site);

  for (const [lx, lz] of [[-30, -26], [30, -26], [-30, 26], [30, 26]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 8, 6), mat(0x3a4250));
    pole.position.set(cx + lx, 4, cz + lz); scene.add(pole);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff3c4 }));
    lamp.position.set(cx + lx, 8.1, cz + lz); scene.add(lamp);
  }
}

function arenaClearBots() {
  for (const b of arenaBots) { if (b.group) scene.remove(b.group); }
  arenaBots.length = 0;
}
function spawnArenaBot(x, z) {
  const ch = makeCharacter('criminal');
  ch.group.position.set(x, 0, z);
  scene.add(ch.group);
  ch.play('idle');
  const b = { group: ch.group, rig: ch, x, z, hp: 100, dead: false, cd: now() + rand(600, 1600), strafe: Math.random() < 0.5 ? -1 : 1, strafeT: 0 };
  arenaBots.push(b);
  return b;
}
function arenaSetup() {
  S.arena = true;
  document.body.classList.add('arena');
  ARENA.on = true; ARENA.phase = 'buy'; ARENA.round = 0;
  ARENA.you = 0; ARENA.bots = 0; ARENA.money = 800;
  ARENA.kills = 0; ARENA.deaths = 0; ARENA.weapon = 'pistol'; ARENA.armor = 0;
  S.role = 'criminal'; S.mask = false; S.stars = 0; S.heat = 0;
  arenaClearBots();
  const ov = $('arenaOv'); if (ov) ov.classList.add('hidden');
  const ah = $('arenaHud'); if (ah) ah.classList.remove('hidden');
  arenaNewRound();
}
function arenaNewRound() {
  ARENA.round += 1;
  ARENA.phase = 'buy';
  ARENA.tEnd = now() + 12000;
  arenaClearBots();
  if (player) {
    player.group.position.set(ARENA_C.x, 0, ARENA_C.z + 26);
    player.x = ARENA_C.x; player.z = ARENA_C.z + 26;
    camYaw = 0;
  }
  S.hp = 100; S.reloading = false; S.ammo = ARENA_WEAPONS[ARENA.weapon].mag;
  showBuy();
  updateArenaHud();
}
function arenaBeginLive() {
  if (ARENA.phase !== 'buy') return;
  ARENA.phase = 'live';
  ARENA.tEnd = now() + 100000;
  hideBuy();
  for (let i = 0; i < 4; i++) spawnArenaBot(ARENA_C.x + rand(-24, 24), ARENA_C.z - rand(14, 28));
  beep(700, 0.1, 'triangle', 0.05);
  toast('Раунд ' + ARENA.round + ' — в бой!', 1500);
  updateArenaHud();
}
function updateArenaBots(dt) {
  const p = player.group.position;
  for (const b of arenaBots) {
    if (b.dead) continue;
    const dx = p.x - b.x, dz = p.z - b.z;
    const d = Math.hypot(dx, dz) || 1;
    b.strafeT -= dt;
    if (b.strafeT <= 0) { b.strafeT = rand(0.8, 2.0); b.strafe = Math.random() < 0.5 ? -1 : 1; }
    let mx, mz;
    if (d > 13) { mx = dx / d; mz = dz / d; }
    else { mx = (-dz / d) * b.strafe; mz = (dx / d) * b.strafe; }
    moveBot(b, mx, mz, d > 13 ? 5.2 : 3.0, dt);
    b.rig.play(d > 13 ? 'walk' : 'idle');
    if (d < 42 && now() > b.cd) {
      b.cd = now() + rand(700, 1500);
      muzzleFlash(b.x + Math.sin(b.rot) * 0.7, 1.3, b.z + Math.cos(b.rot) * 0.7);
      beep(170 + rand(-15, 15), 0.05, 'square', 0.03);
      if (Math.random() < 0.7) arenaDamagePlayer(rand(5, 13) * (d < 12 ? 1.3 : 1));
    }
  }
}
function arenaDamagePlayer(dmg) {
  let left = dmg;
  if (ARENA.armor > 0) { const abs = Math.min(ARENA.armor, left * 0.5); ARENA.armor -= abs; left -= abs; }
  S.hp = Math.max(0, S.hp - left);
  S.hurtT = now() + 700;
  updateArenaHud();
  if (S.hp <= 0) arenaLoseRound('тебя убили');
}
function arenaKill(b) {
  b.dead = true;
  b.group.visible = false;
  ARENA.kills += 1;
  ARENA.money += 300;
  beep(320, 0.1, 'square', 0.05);
  toast('+$300 · фраг (' + ARENA.kills + ')', 900);
  updateArenaHud();
  if (arenaBots.every((x) => x.dead)) arenaWinRound();
}
function arenaWinRound() {
  if (ARENA.phase !== 'live') return;
  ARENA.phase = 'roundEnd';
  ARENA.you += 1; ARENA.money += 3250;
  toast('Раунд выигран · +$3250', 1600);
  beep(880, 0.16, 'triangle', 0.06);
  updateArenaHud();
  setTimeout(arenaNextRound, 2200);
}
function arenaLoseRound(reason) {
  if (ARENA.phase !== 'live') return;
  ARENA.phase = 'roundEnd';
  ARENA.bots += 1; ARENA.deaths += 1; ARENA.money += 1400;
  toast('Раунд проигран: ' + reason + ' · +$1400', 1800);
  beep(240, 0.2, 'sawtooth', 0.05);
  updateArenaHud();
  setTimeout(arenaNextRound, 2200);
}
function arenaNextRound() {
  if (!ARENA.on) return;
  if (ARENA.you >= 5 || ARENA.bots >= 5) return arenaFinish();
  arenaNewRound();
}
function arenaFinish() {
  ARENA.phase = 'over';
  arenaClearBots();
  hideBuy();
  const win = ARENA.you > ARENA.bots;
  const t = $('arenaTitle'), sub = $('arenaSub');
  if (t) t.textContent = win ? '🏆 Победа!' : '💀 Поражение';
  if (sub) sub.textContent = 'Счёт ' + ARENA.you + ' : ' + ARENA.bots + ' · раундов ' + ARENA.round;
  const k = $('arenaKills'), dd = $('arenaDeaths'), sc = $('arenaScore');
  if (k) k.textContent = String(ARENA.kills);
  if (dd) dd.textContent = String(ARENA.deaths);
  if (sc) sc.textContent = String(ARENA.you);
  const ov = $('arenaOv'); if (ov) ov.classList.remove('hidden');
  stopAllLoops(); siren(false);
}
function exitArena() {
  ARENA.on = false; ARENA.phase = 'idle';
  S.arena = false;
  document.body.classList.remove('arena');
  const ah = $('arenaHud'); if (ah) ah.classList.add('hidden');
  const ov = $('arenaOv'); if (ov) ov.classList.add('hidden');
  hideBuy();
  arenaClearBots();
  ARENA.you = 0; ARENA.bots = 0; ARENA.round = 0;
}
function renderBuy() {
  const grid = $('buyGrid');
  const bm = $('buyMoney');
  if (bm) bm.textContent = money(ARENA.money);
  if (!grid) return;
  grid.innerHTML = BUY_ITEMS.map((it) => {
    const on = it.kind === 'weapon' && ARENA.weapon === it.id ? ' on' : '';
    return '<button class="buyItem' + on + '" data-buy="' + it.id + '"><b>' + it.label + '</b><span>' + it.note +
      '</span><i>' + (it.price ? money(it.price) : 'бесплатно') + '</i></button>';
  }).join('');
  grid.querySelectorAll('[data-buy]').forEach((btn) => { btn.onclick = () => buyItem(btn.dataset.buy); });
}
function buyItem(id) {
  if (ARENA.phase !== 'buy') return;
  const it = BUY_ITEMS.find((x) => x.id === id);
  if (!it) return;
  if (it.price > ARENA.money) return toast('Не хватает денег');
  ARENA.money -= it.price;
  if (it.kind === 'weapon') { ARENA.weapon = id; S.ammo = ARENA_WEAPONS[id].mag; }
  else if (it.kind === 'armor') ARENA.armor = 100;
  else if (it.kind === 'ammo') S.ammo = ARENA_WEAPONS[ARENA.weapon].mag;
  beep(720, 0.06, 'triangle', 0.04);
  renderBuy();
  updateArenaHud();
}
function showBuy() {
  renderBuy();
  const el = $('buyOv'); if (el) el.classList.remove('hidden');
}
function hideBuy() {
  const el = $('buyOv'); if (el) el.classList.add('hidden');
}
function updateArenaHud() {
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set('ahScore', ARENA.you + ' : ' + ARENA.bots);
  set('ahRound', 'РАУНД ' + Math.max(1, ARENA.round));
  set('ahMoney', money(ARENA.money));
  set('ahWeapon', ARENA_WEAPONS[ARENA.weapon].name + (ARENA.armor > 0 ? ' · 🛡' : ''));
  const alive = arenaBots.filter((b) => !b.dead).length;
  set('ahAlive', 'враги: ' + alive);
  const t = Math.max(0, ARENA.tEnd - now());
  set('ahTimer', Math.floor(t / 60000) + ':' + String(Math.floor((t % 60000) / 1000)).padStart(2, '0'));
}
function updateArena(dt) {
  if (!ARENA.on) return;
  if (ARENA.phase === 'buy') {
    if (now() >= ARENA.tEnd) arenaBeginLive();
  } else if (ARENA.phase === 'live') {
    updateArenaBots(dt);
    if (now() >= ARENA.tEnd) arenaLoseRound('время вышло');
  }
  updateArenaHud();
}
function arenaShoot() {
  if (!S.running || S.paused || !player) return;
  const W = ARENA_WEAPONS[ARENA.weapon];
  if (now() < S.shootCd) return;
  if (S.ammo <= 0) return arenaReload();
  S.ammo -= 1;
  S.shootCd = now() + W.cd;
  snd('gun', 0.6, rand(0.95, 1.08));
  const fwd = { x: -Math.sin(camYaw), z: -Math.cos(camYaw) };
  const px = player.group.position.x, pz = player.group.position.z;
  player.group.rotation.y = Math.atan2(fwd.x, fwd.z);
  muzzleFlash(px + fwd.x * 0.9, 1.35, pz + fwd.z * 0.9);
  let best = null, bd = 1e9;
  for (const b of arenaBots) {
    if (b.dead) continue;
    const dx = b.x - px, dz = b.z - pz;
    const d = Math.hypot(dx, dz);
    if (d > 48 || d < 0.2) continue;
    const dot = (dx / d) * fwd.x + (dz / d) * fwd.z;
    if (dot < (ARENA.weapon === 'shotgun' ? 0.7 : 0.86)) continue;
    if (d < bd) { bd = d; best = b; }
  }
  if (best) {
    const cross = $('crosshair');
    if (cross) { cross.classList.add('hit'); setTimeout(() => cross.classList.remove('hit'), 120); }
    best.hp -= W.dmg;
    bloodPuff(best.x, best.z);
    if (best.hp <= 0) arenaKill(best);
  }
  updateArenaHud();
  if (S.ammo <= 0) arenaReload();
}
function arenaReload() {
  if (S.reloading) return;
  S.reloading = true;
  toast('Перезарядка…', 900);
  snd('door', 0.25, 1.6);
  const ms = ARENA.weapon === 'shotgun' ? 1600 : 1000;
  setTimeout(() => { S.ammo = ARENA_WEAPONS[ARENA.weapon].mag; S.reloading = false; updateArenaHud(); }, ms);
}

/* ---------------- HUD ---------------- */
let hudT = 0;
function updateHud() {
  $('money').textContent = money(S.money);
  const bk = $('bankLbl');
  if (bk) bk.textContent = '🏦 ' + money(S.bank || 0);
  $('bagTxt').textContent = `${Math.round(S.bag)} / ${BAG_MAX}`;
  $('bagFill').style.width = (S.bag / BAG_MAX) * 100 + '%';
  const stars = Math.max(0, Math.min(5, S.stars));
  $('stars').textContent = '★'.repeat(stars) + '☆'.repeat(5 - stars);
  $('stars').style.color = stars >= 4 ? '#ff3b3b' : stars > 0 ? '#ffb020' : 'rgba(255,255,255,.18)';

  const hp = $('hpFill');
  if (hp) { hp.style.width = Math.max(0, S.hp) + '%'; hp.classList.toggle('low', S.hp < 45); }
  const ammoEl = $('ammo');
  if (ammoEl) ammoEl.textContent = S.reloading ? '…' : S.ammo;
  const shootBtn = $('btnShoot');
  if (shootBtn) shootBtn.classList.toggle('on', S.running && S.role !== 'civilian');

  if (S.sirenUntil && now() > S.sirenUntil) { S.sirenUntil = 0; siren(false); }
  if (!S.sirenUntil && sirenNodes) siren(false);

  const cross = $('crosshair');
  if (cross) {
    const armed = S.running && S.role !== 'civilian' && !S.inCar && !S.over && now() > S.jailUntil;
    cross.classList.toggle('hidden', !armed);
  }
  const sp = $('speedo');
  if (sp) {
    const on = S.running && S.inCar && S.car;
    sp.classList.toggle('hidden', !on);
    if (on) {
      const sv = $('speedVal');
      if (sv) sv.textContent = Math.round(Math.abs(S.car.speed) * 3.6);
      const ff = $('fuelFill');
      if (ff) {
        const f = Math.max(0, Math.min(100, S.car.fuel === undefined ? 100 : S.car.fuel));
        ff.style.width = f + '%';
        ff.classList.toggle('low', f < 25);
      }
    }
  }

  const jc = $('jobCard'), jl = $('jobLbl');
  if (jc && jl) {
    if (S.job && player) {
      const t = jobTarget();
      const d = Math.round(Math.hypot(player.x - t.x, player.z - t.z));
      const word = S.job.stage === 0 ? (S.job.type === 'taxi' ? 'Забрать пассажира' : 'Забрать посылку') : 'Доставить';
      jc.classList.remove('hidden');
      const ji = $('jobIcon'), jt = $('jobTitle');
      if (ji) ji.textContent = S.job.type === 'taxi' ? '🚕' : '📦';
      if (jt) jt.textContent = S.job.type === 'taxi' ? 'Такси' : 'Курьер';
      jl.textContent = `${word} · ${d} м · $${S.job.reward}`;
      const jf = $('jobFill');
      if (jf) {
        const total = Math.max(1, Math.hypot(S.job.from.x - S.job.to.x, S.job.from.z - S.job.to.z));
        const p = S.job.stage === 0 ? 0.2 + 0.2 * clamp(1 - d / total, 0, 1)
          : 0.6 + 0.4 * clamp(1 - d / total, 0, 1);
        jf.style.width = Math.round(p * 100) + '%';
      }
    } else {
      jc.classList.add('hidden');
      jl.textContent = '';
    }
  }

  const vn = $('vehName');
  if (vn) {
    const show = S.running && S.inCar && S.car && now() < (S.vehUntil || 0);
    vn.classList.toggle('hidden', !show);
    if (show) {
      const vt = $('vehNameTxt');
      if (vt) vt.textContent = (S.car.name || 'Vexor') + ' · ' + (S.car.fuel === undefined ? 100 : Math.round(S.car.fuel)) + '%';
    }
  }
  if (!$('passportOv') || !$('passportOv').classList.contains('hidden')) fillPassport();

  const left = Math.max(0, S.raidEnds - now());
  const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
  $('timer').textContent = `${m}:${String(s).padStart(2, '0')}`;

  const jail = S.jailUntil - now();
  const jb = $('jailBar');
  if (jail > 0) {
    jb.classList.remove('hidden');
    jb.textContent = `ТЫ АРЕСТОВАН · ${Math.ceil(jail / 1000)} с`;
  } else jb.classList.add('hidden');

  const siren = $('btnSiren');
  if (siren) siren.classList.toggle('on', S.sirenUntil > now());
}

/* ---- мини-карта ---- */
let mmCtx = null;
function drawMinimap() {
  const cv = $('minimap');
  if (!cv) return;
  if (!mmCtx) mmCtx = cv.getContext('2d');
  if (!mmCtx) return;
  const g = mmCtx, W = cv.width, H = cv.height, cx = W / 2, cy = H / 2, R = W / 2;
  const px = player ? player.group.position.x : 0;
  const pz = player ? player.group.position.z : 0;
  const VIEW = 105;                       // метров от игрока до края радара
  const k = R / VIEW;
  const c = Math.cos(camYaw), sn = Math.sin(camYaw);
  const scr = (x, z) => {                 // мир → пиксели радара (с поворотом)
    const dx = (x - px) * k, dz = (z - pz) * k;
    return { x: cx + dx * c - dz * sn, y: cy + dx * sn + dz * c };
  };

  g.clearRect(0, 0, W, H);
  g.save();
  g.beginPath(); g.arc(cx, cy, R - 1, 0, TAU); g.clip();
  g.fillStyle = '#161d29'; g.fillRect(0, 0, W, H);

  // земля, пляж, кварталы, дороги — в системе координат, повёрнутой за камерой
  g.save();
  g.translate(cx, cy); g.rotate(camYaw);
  const lx = (v) => (v - px) * k, lz = (v) => (v - pz) * k;
  g.fillStyle = '#2a3444'; g.fillRect(lx(-MAP), lz(-MAP), MAP * 2 * k, MAP * 2 * k);
  g.fillStyle = '#4a4031'; g.fillRect(lx(-MAP), lz(246), MAP * 2 * k, (MAP - 246) * k);
  g.fillStyle = '#3f7fbf'; g.fillRect(lx(-MAP), lz(MAP + 34), MAP * 2 * k, 120 * k);
  g.fillStyle = '#333d4d';
  for (const v of ROADS) {
    const w = roadW(v) * k;
    g.fillRect(lx(v - roadW(v) / 2), lz(-MAP), w, MAP * 2 * k);
    g.fillRect(lx(-MAP), lz(v - roadW(v) / 2), MAP * 2 * k, w);
  }
  g.fillStyle = '#242e3d';
  for (const b of solids) {
    if (Math.abs(b.x - px) * k > R + 80 || Math.abs(b.z - pz) * k > R + 80) continue;
    g.fillRect(lx(b.x - b.w / 2), lz(b.z - b.d / 2), b.w * k, b.d * k);
  }
  g.restore();

  // метки точек
  const blip = (x, z, color) => {
    const q = scr(x, z);
    if (Math.hypot(q.x - cx, q.y - cy) > R - 6) return;
    g.fillStyle = color; g.beginPath(); g.arc(q.x, q.y, 3.4, 0, TAU); g.fill();
  };
  for (const p of POIS) {
    const q = scr(p.x, p.z);
    if (Math.hypot(q.x - cx, q.y - cy) > R - 13) continue;
    g.fillStyle = 'rgba(8,13,24,.82)';
    g.beginPath(); g.arc(q.x, q.y, 10, 0, TAU); g.fill();
    g.strokeStyle = p.kind === 'police' ? '#7fa4ff' : p.kind === 'hospital' ? '#ff8b8b' : '#ffd23f';
    g.lineWidth = 1.6; g.stroke();
    g.font = '12px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(p.icon || '•', q.x, q.y + 0.5);
  }
  for (const cop of cops) {
    if (cop.jailedUntil > now()) continue;
    blip(cop.x, cop.z, cop.pursuit ? '#ff5c5c' : '#5b8cff');
  }
  for (const r of robbers) {
    if (r.jailedUntil > now()) continue;
    blip(r.x, r.z, '#ff8b6b');
  }
  if (S.online) for (const peer of peers.values()) blip(peer.x, peer.z, '#a7f3d0');

  // метка задания — пульсирующее кольцо
  if (S.job) {
    const t = jobTarget();
    const q = scr(t.x, t.z);
    if (Math.hypot(q.x - cx, q.y - cy) < R - 8) {
      const pulse = 8 + Math.sin(now() / 220) * 2.5;
      g.strokeStyle = '#ffd23f'; g.lineWidth = 2.4;
      g.beginPath(); g.arc(q.x, q.y, pulse, 0, TAU); g.stroke();
      g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(q.x, q.y, 3.2, 0, TAU); g.fill();
    }
  }

  // стрелка игрока — всегда в центре, «вверх» = куда смотрит камера
  if (player) {
    const yaw = S.inCar && S.car ? S.car.rot : (player.group.rotation.y || 0);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const ang = Math.atan2(fx * c - fz * sn, -(fx * sn + fz * c));
    g.save(); g.translate(cx, cy); g.rotate(ang);
    g.fillStyle = S.role === 'cop' ? '#bfdbfe' : '#ffd23f';
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 4); g.lineTo(-6, 7); g.closePath(); g.fill();
    g.restore();
  }

  // север на кольце
  const nx = cx + sn * (R - 13), ny = cy - c * (R - 13);
  g.fillStyle = '#ffd23f'; g.font = 'bold 12px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('С', nx, ny);
  g.restore();
}

function drawCompass() {
  const deg = ((-camYaw * 180 / Math.PI) % 360 + 360) % 360;
  const dirs = ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'];
  const idx = Math.round(deg / 45) % 8;
  const el = $('compassTxt');
  if (el) el.textContent = `${dirs[idx]} ${Math.round(deg)}°`;
}

/* ---------------- чат ---------------- */
function addChat(who, text, color) {
  const box = $('chatMsgs');
  if (!box) return;
  const row = document.createElement('div');
  row.innerHTML = `<b style="color:${color || '#fff'}">${who}:</b> ${String(text).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))}`;
  box.appendChild(row);
  while (box.children.length > 60) box.removeChild(box.firstChild);
  box.scrollTop = box.scrollHeight;
}

/* ---------------- RP-команды и эмоции ---------------- */
function roleName() {
  return S.role === 'cop' ? 'полиция' : S.role === 'criminal' ? 'бандит' : 'гражданин';
}

let emoteSprite = null, emoteTimer = 0;
function showEmote(emoji) {
  if (!player || !scene) return;
  if (emoteSprite) { player.group.remove(emoteSprite); emoteSprite = null; }
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.font = 'bold 92px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(emoji, 64, 70);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
  sp.scale.set(1.7, 1.7, 1);
  sp.position.set(0, 2.45, 0);
  player.group.add(sp);
  emoteSprite = sp;
  clearTimeout(emoteTimer);
  emoteTimer = setTimeout(() => {
    if (emoteSprite) { player.group.remove(emoteSprite); emoteSprite = null; }
  }, 2600);
}

const EMOTES = {
  wave: ['👋', 'машет рукой'],
  hi: ['✋', 'здоровается'],
  salute: ['🫡', 'отдаёт честь'],
  dance: ['💃', 'танцует'],
  sit: ['🪑', 'садится на бордюр'],
  point: ['👉', 'показывает пальцем'],
  facepalm: ['🤦', 'бьёт себя по лбу'],
  kiss: ['😘', 'посылает воздушный поцелуй'],
  laugh: ['😂', 'смеётся'],
  cry: ['😢', 'плачет'],
  smoke: ['🚬', 'закуривает'],
  think: ['🤔', 'задумывается']
};

const RP_HELP = [
  '/me <действие> — действие от себя',
  '/do <описание> — описание обстановки',
  '/try <действие> — попытка с броском удачи',
  '/ooc <текст> или /b — вне роли',
  '/w <текст> — шёпотом, /s <текст> — крик',
  '/pm <имя> <текст> — личное сообщение',
  '/roll [N] — кубик, /coin — монетка, /dice — d6',
  '/pay <имя> <сумма> — передать деньги рядом',
  '/id — кто ты, /stats — статистика, /job — задание',
  '/phone — телефон, /mask — маска, /car — машина',
  '/siren — сирена (полиция), /911 — вызвать копов',
  '/wave /hi /salute /dance /sit /point /facepalm /kiss /laugh /cry /smoke /think',
  '/clear — очистить чат, /help — эта справка'
];

function rpHelp() {
  RP_HELP.forEach((line) => addChat('📖', line, '#93c5fd'));
}

function nearPeer(name) {
  for (const [, p] of peers) {
    if (p && p.name && p.name.toLowerCase() === String(name || '').toLowerCase()) return p;
  }
  return null;
}

function handleChatInput(raw) {
  const text = String(raw || '').trim();
  if (!text) return true;

  if (text[0] !== '/') {
    addChat(S.name, text, '#ffd23f');
    send({ type: 'chat', text, name: S.name });
    return true;
  }

  const m = text.match(/^\/([a-zA-Zа-яА-Я0-9]+)\s*([\s\S]*)$/);
  if (!m) return true;
  const cmd = m[1].toLowerCase();
  const arg = (m[2] || '').trim();

  if (EMOTES[cmd]) {
    const [emoji, what] = EMOTES[cmd];
    showEmote(emoji);
    addChat(emoji, `${S.name} ${what}`, '#c4b5fd');
    send({ type: 'chat', text: `* ${S.name} ${what}`, name: S.name });
    return true;
  }

  switch (cmd) {
    case 'help':
      rpHelp();
      return true;
    case 'me':
      if (!arg) return toast('Напиши действие: /me курит');
      addChat('•', `${S.name} ${arg}`, '#c4b5fd');
      send({ type: 'chat', text: `* ${S.name} ${arg}`, name: S.name });
      return true;
    case 'do':
      if (!arg) return toast('Опиши обстановку: /do На улице дождь');
      addChat('•', `[${S.name}] ${arg}`, '#a5b4fc');
      send({ type: 'chat', text: `[${S.name}] ${arg}`, name: S.name });
      return true;
    case 'try': {
      if (!arg) return toast('Напиши попытку: /try взламывает дверь');
      const ok = Math.random() < 0.5;
      addChat('•', `${S.name} ${arg} — ${ok ? 'удачно' : 'неудачно'}`, ok ? '#86efac' : '#fca5a5');
      send({ type: 'chat', text: `* ${S.name} ${arg} — ${ok ? 'удачно' : 'неудачно'}`, name: S.name });
      return true;
    }
    case 'ooc':
    case 'b':
      if (!arg) return true;
      addChat(`${S.name} [OOC]`, arg, '#93c5fd');
      send({ type: 'chat', text: `(( ${arg} ))`, name: `${S.name} [OOC]` });
      return true;
    case 'w':
    case 'whisper':
      if (!arg) return toast('Напиши текст: /w привет');
      addChat('🤫', `${S.name} шёпотом: ${arg}`, '#cbd5e1');
      return true;
    case 's':
    case 'shout':
      if (!arg) return toast('Напиши текст: /s помогите!');
      addChat('📣', `${S.name} кричит: ${arg.toUpperCase()}`, '#fca5a5');
      send({ type: 'chat', text: `!! ${S.name}: ${arg.toUpperCase()}`, name: S.name });
      return true;
    case 'pm': {
      const parts = arg.split(/\s+/);
      const who = parts.shift();
      const msg = parts.join(' ');
      if (!who || !msg) return toast('Формат: /pm Имя текст');
      addChat('✉', `ЛС для ${who}: ${msg}`, '#f9a8d4');
      send({ type: 'pm', to: who, text: msg, name: S.name });
      return true;
    }
    case 'roll': {
      const max = clamp(parseInt(arg, 10) || 100, 2, 1000);
      const n = 1 + Math.floor(Math.random() * max);
      addChat('🎲', `${S.name} бросает кубик d${max}: ${n}`, '#fde68a');
      return true;
    }
    case 'coin':
      addChat('🪙', `${S.name} подбрасывает монету: ${Math.random() < 0.5 ? 'орёл' : 'решка'}`, '#fde68a');
      return true;
    case 'dice': {
      const n = 1 + Math.floor(Math.random() * 6);
      addChat('🎲', `${S.name} кидает d6: ${n}`, '#fde68a');
      return true;
    }
    case 'pay': {
      const parts = arg.split(/\s+/);
      const who = parts[0];
      const sum = parseInt(parts[1], 10);
      if (!who || !sum || sum <= 0) return toast('Формат: /pay Имя 100');
      if (S.money < sum) return toast('Недостаточно денег');
      if (!S.online) return toast('Переводы работают в онлайн-режиме');
      if (!nearPeer(who)) return toast(`Игрок ${who} не рядом`);
      send({ type: 'pay', to: who, amount: sum });
      addChat('💸', `${S.name} передаёт ${money(sum)} игроку ${who}…`, '#86efac');
      return true;
    }
    case 'id':
      addChat('🪪', `Ты: ${S.name} · ${roleName()}${S.mask ? ' (в маске)' : ''} · HP ${Math.round(S.hp)}`, '#93c5fd');
      return true;
    case 'stats':
      addChat('📊', `Баланс ${money(S.money)} · рюкзак ${money(S.bag)} · HP ${Math.round(S.hp)}`, '#93c5fd');
      addChat('📊', `Розыск: ${S.stars}★ · арестов: ${S.arrests} · задание: ${S.job ? (S.job.type === 'taxi' ? 'такси' : 'курьер') : 'нет'}`, '#93c5fd');
      return true;
    case 'job': {
      if (!S.job) return toast('Задания нет — открой телефон 📱');
      const t = jobTarget();
      const d = Math.round(Math.hypot(player.x - t.x, player.z - t.z));
      addChat('📦', `${S.job.type === 'taxi' ? 'Такси' : 'Курьер'}: ${S.job.stage === 0 ? 'забрать' : 'доставить'} у «${t.name}» · ${d} м`, '#86efac');
      return true;
    }
    case 'phone':
      openPhone();
      return true;
    case 'mask':
      toggleMask();
      return true;
    case 'car':
      toggleCar();
      return true;
    case 'siren':
      if (S.role !== 'cop') return toast('Сирена только у полиции');
      S.sirenUntil = now() + 20000;
      siren(true);
      toast('Сирена включена 🚨');
      return true;
    case '911':
      if (!S.running) return true;
      S.heat = Math.min(5, S.heat + 1.2);
      S.lastCrime = now();
      siren(true); S.sirenUntil = now() + 9000;
      addChat('🚨', `${S.name} вызвал полицию`, '#fca5a5');
      toast('Полиция вызвана 🚨', 2000);
      return true;
    case 'passport':
    case 'паспорт':
      openPassport();
      return true;
    case 'bank':
      addChat('🏦', `Наличные ${money(S.money)} · в банке ${money(S.bank)} · ${S.level} LVL (${Math.round(S.xp)}/${xpNeed()} XP)`, '#86efac');
      return true;
    case 'deposit': {
      const sum = parseInt(arg, 10);
      if (!sum || sum <= 0) return toast('Формат: /deposit 500');
      if (S.money < sum) return toast('Недостаточно наличных');
      S.money -= sum; S.bank += sum; snd('coin', 0.4);
      addChat('🏦', `В банк: ${money(sum)}`, '#86efac');
      updateHud();
      return true;
    }
    case 'withdraw': {
      const sum = parseInt(arg, 10);
      if (!sum || sum <= 0) return toast('Формат: /withdraw 500');
      if (S.bank < sum) return toast('В банке недостаточно');
      S.bank -= sum; S.money += sum; snd('coin', 0.4);
      addChat('🏦', `Из банка: ${money(sum)}`, '#86efac');
      updateHud();
      return true;
    }
    case 'heal':
      goHospital();
      return true;
    case 'shop':
      buyAmmo();
      return true;
    case 'refuel':
      if (!S.inCar) return toast('Сначала сядь в машину');
      doRefuel();
      return true;
    case 'level':
      addChat('⭐', `${S.level} LVL · опыт ${Math.round(S.xp)}/${xpNeed()} · HP ${Math.round(S.hp)}`, '#ffd23f');
      return true;
    case 'players': {
      if (!S.online) return toast('Ты в одиночном режиме');
      const names = [...peers.values()].map((p) => `${p.name} (${p.role === 'cop' ? 'полиция' : p.role === 'robber' ? 'бандит' : 'гражданин'})`);
      addChat('👥', `Онлайн: ${names.length + 1} — ${S.name} (ты)${names.length ? ', ' + names.join(', ') : ''}`, '#93c5fd');
      return true;
    }
    case 'clear':
      { const box = $('chatMsgs'); if (box) box.innerHTML = ''; }
      return true;
    default:
      addChat('❓', `Неизвестная команда /${cmd} · /help`, '#fca5a5');
      return true;
  }
}

/* ---------------- онлайн ---------------- */
function wsUrl() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return proto + '//' + location.host + '/ws';
}
function connectWs() {
  disconnectWs();
  try {
    S.ws = new WebSocket(wsUrl());
    S.ws.onopen = () => {
      send({ type: 'join', name: S.name, role: S.role });
      addChat('Сеть', 'Подключено к серверу Vexorium', '#86efac');
      updateOnlineLabel();
    };
    S.ws.onmessage = (ev) => {
      let d; try { d = JSON.parse(ev.data); } catch (e) { return; }
      handleWs(d);
    };
    S.ws.onclose = () => { $('chatModeLbl').textContent = 'офлайн'; };
    S.ws.onerror = () => { addChat('Сеть', 'Сервер недоступен — играешь локально', '#fca5a5'); };
  } catch (e) { /* офлайн */ }
}
function disconnectWs() {
  if (S.ws) { try { S.ws.close(); } catch (e) {} S.ws = null; }
  peers.forEach((p) => scene.remove(p.group));
  peers.clear();
}
function send(obj) {
  if (S.ws && S.ws.readyState === 1) { try { S.ws.send(JSON.stringify(obj)); } catch (e) {} }
}
function handleWs(d) {
  if (!d || !d.type) return;
  if (d.type === 'welcome' || d.type === 'players') {
    const list = d.players || d.list || [];
    list.forEach((p) => { if (p.id !== d.id) addPeer(p); });
    if (d.id) S.id = d.id;
    return;
  }
  if (d.type === 'join') { if (d.id !== S.id) addPeer(d); return; }
  if (d.type === 'leave') { removePeer(d.id); return; }
  if (d.type === 'pos') { const p = peers.get(d.id); if (p) { p.tx = d.x; p.tz = d.z; p.rot = d.rot || p.rot; } return; }
  if (d.type === 'chat') { addChat(d.name || d.from || 'Игрок', d.text || '', d.color); return; }
  if (d.type === 'paid') { S.money += d.amount || 0; toast(`Перевод от ${d.from || 'игрока'}: +${money(d.amount || 0)}`); updateHud(); return; }
  if (d.type === 'pay_ok') { S.money = Math.max(0, S.money - (d.amount || 0)); toast(`Переведено ${money(d.amount || 0)} игроку ${d.to || ''}`); updateHud(); return; }
  if (d.type === 'pay_fail') { toast(`Перевод не прошёл: ${d.reason || 'ошибка'}`); return; }
}
function addPeer(p) {
  if (!p || !p.id || peers.has(p.id)) return;
  const ch = makeCharacter(p.role === 'cop' ? 'cop' : 'criminal');
  const label = makeLabel(p.name || 'Игрок'); label.position.y = 2.6; ch.group.add(label);
  ch.group.position.set(0, 0, 0);
  scene.add(ch.group);
  peers.set(p.id, { id: p.id, name: p.name || 'Игрок', role: p.role || 'robber', group: ch.group, rig: ch, x: 0, z: 0, tx: 0, tz: 0, rot: 0 });
  updateOnlineLabel();
}
function updateOnlineLabel() {
  const el = $('chatModeLbl');
  if (!el) return;
  el.textContent = S.online ? `онлайн · ${peers.size + 1}` : 'одиночный режим';
}

function removePeer(id) {
  const p = peers.get(id);
  if (!p) return;
  scene.remove(p.group); peers.delete(id);
  updateOnlineLabel();
}
function updatePeers(dt) {
  peers.forEach((p) => {
    const dx = p.tx - p.x, dz = p.tz - p.z;
    const moved = Math.hypot(dx, dz);
    p.x += dx * Math.min(1, dt * 10);
    p.z += dz * Math.min(1, dt * 10);
    p.group.position.set(p.x, 0, p.z);
    if (moved > 0.05) {
      let diff = ((p.rot - p.group.rotation.y + Math.PI) % TAU + TAU) % TAU - Math.PI;
      p.group.rotation.y += diff * Math.min(1, dt * 8);
    }
    p.rig.play(moved > 0.06 ? 'walk' : 'idle');
    p.rig.update(dt);
  });
}
setInterval(() => {
  if (!S.running || S.paused || !player) return;
  send({ type: 'pos', x: +player.group.position.x.toFixed(2), z: +player.group.position.z.toFixed(2), rot: +player.group.rotation.y.toFixed(2), role: S.role });
}, 120);

/* ---------------- камера-инициализация ---------------- */
function initThree() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd0ff);
  scene.fog = new THREE.Fog(0x9fd0ff, 200, 560);

  camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.15, 1000);
  camera.position.set(0, 8, 12);

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('game').appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xdff0ff, 0x6b5a3a, 0.95));
  const sun = new THREE.DirectionalLight(0xfff2d0, 1.0);
  sun.position.set(70, 120, 55);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera;
  c.left = -85; c.right = 85; c.top = 85; c.bottom = -85; c.near = 1; c.far = 360;
  scene.add(sun);
  scene.add(sun.target);
  sunLight = sun;

  clock = new THREE.Clock();
  addEventListener('resize', () => {
    const aspect = innerWidth / innerHeight;
    camera.aspect = aspect;
    camera.fov = aspect < 1 ? 70 : 62;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    if (typeof checkOrientation === 'function') checkOrientation();
  });
}

/* ---------------- игровой цикл ---------------- */
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (S.running && !S.paused && !S.over) {
    updatePlayer(dt);
    if (player) { player.x = player.group.position.x; player.z = player.group.position.z; }
    if (S.arena) { updateArena(dt); }
    else {
    updateCops(dt);
    updateRobbers(dt);
    updatePeds(dt);
    updateTraffic(dt);
    updateDogs(dt);
    updateBirds(dt);
    for (const d of dancers) d.update(dt);
    updatePeers(dt);
    updateHeat(dt);
    updatePursuit(dt);
    updateInteraction(dt);
    updateJob();
    }
    updateCamera(dt);
    hudT += dt;
    if (hudT > 0.1) { hudT = 0; updateHud(); }
    drawMinimap();
    drawCompass();
    if (!S.arena && now() > S.raidEnds) endGame();
  } else if (S.mode === 'menu' && player) {
    // медленный облёт города в меню
    camYaw += dt * 0.12;
    updateCamera(dt);
    player.rig.update(dt);
  }

  renderer.render(scene, camera);
}

/* ---------------- ориентация ---------------- */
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
  checkOrientation();
}

/* ---------------- UI ---------------- */
function setupUi() {
  $('nameIn').value = localStorage.getItem('rrm_name') || '';
  $('nameIn').addEventListener('change', () => {
    S.name = ($('nameIn').value || 'Игрок').slice(0, 14);
    localStorage.setItem('rrm_name', S.name);
  });

  $('btnSolo').onclick = () => {
    S.name = ($('nameIn').value || 'Игрок').slice(0, 14);
    S.online = false;
    startGame('solo');
  };
  $('btnOnline').onclick = () => {
    S.name = ($('nameIn').value || 'Игрок').slice(0, 14);
    S.online = true;
    startGame('online');
  };

  $('btnMask').onclick = () => toggleMask();
  $('btnShoot').addEventListener('click', playerShoot);
  $('btnCar').onclick = () => toggleCar();
  $('btnSiren').onclick = () => {
    if (S.role !== 'cop') return;
    S.sirenUntil = now() + 20000;
    siren(true);
    beep(880, 0.2, 'sawtooth', 0.05);
    toast('Сирена включена: премия +20%');
  };

  const action = $('btnAction');
  action.addEventListener('touchstart', (e) => { e.preventDefault(); input.holdPointer = true; useAction(); }, { passive: false });
  action.addEventListener('touchend', (e) => { e.preventDefault(); input.holdPointer = false; releaseAction(); }, { passive: false });
  action.addEventListener('touchcancel', () => { input.holdPointer = false; releaseAction(); });
  action.addEventListener('mousedown', () => { input.holdPointer = true; useAction(); });
  action.addEventListener('mouseup', () => { input.holdPointer = false; releaseAction(); });
  action.addEventListener('mouseleave', () => { input.holdPointer = false; releaseAction(); });

  $('btnSprint').addEventListener('touchstart', (e) => { e.preventDefault(); input.sprint = true; }, { passive: false });
  $('btnSprint').addEventListener('touchend', (e) => { e.preventDefault(); input.sprint = false; }, { passive: false });
  $('btnSprint').addEventListener('mousedown', () => { input.sprint = true; });
  $('btnSprint').addEventListener('mouseup', () => { input.sprint = false; });

  $('chatBtn').onclick = () => {
    const c = $('chat');
    c.classList.toggle('hidden');
    S.pausedByChat = !c.classList.contains('hidden');
    togglePause(S.pausedByChat || undefined);
  };
  $('chatClose').onclick = () => {
    $('chat').classList.add('hidden');
    S.pausedByChat = false;
    togglePause(false);
  };
  const phoneBtn = $('phoneBtn');
  if (phoneBtn) phoneBtn.onclick = () => openPhone();
  if ($('phoneClose')) $('phoneClose').onclick = () => closePhone();
  if ($('jobCourier')) $('jobCourier').onclick = () => startJob('courier');
  if ($('jobTaxi')) $('jobTaxi').onclick = () => startJob('taxi');
  if ($('phoneHeal')) $('phoneHeal').onclick = () => eatFood();
  if ($('shopAmmo')) $('shopAmmo').onclick = () => buyAmmo();
  if ($('hospital')) $('hospital').onclick = () => goHospital();
  if ($('bankDeposit')) $('bankDeposit').onclick = () => bankMove(true);
  if ($('bankWithdraw')) $('bankWithdraw').onclick = () => bankMove(false);
  if ($('phoneCancel')) $('phoneCancel').onclick = () => { S.job = null; hideJobMarker(); closePhone(); toast('Задание отменено'); };

  $('chatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = $('chatIn').value;
    $('chatIn').value = '';
    if (!raw.trim()) return;
    handleChatInput(raw);
  });

  document.querySelectorAll('#chatChips button').forEach((b) => {
    b.addEventListener('click', () => handleChatInput(b.dataset.cmd || ''));
  });

  if ($('phone911')) $('phone911').onclick = () => { handleChatInput('/911'); closePhone(); };
  if ($('phonePassport')) $('phonePassport').onclick = () => { closePhone(); openPassport(); };
  if ($('ppClose')) $('ppClose').onclick = () => closePassport();

  $('pauseBtn').onclick = () => togglePause();
  $('btnResume').onclick = () => togglePause(false);
  $('btnQuit').onclick = () => toMenu();
  if ($('btnArena')) $('btnArena').onclick = () => {
    S.name = ($('nameIn').value || 'Игрок').slice(0, 14);
    S.online = false;
    startGame('solo');
    arenaSetup();
  };
  if ($('buyReady')) $('buyReady').onclick = () => arenaBeginLive();
  if ($('arenaAgain')) $('arenaAgain').onclick = () => {
    exitArena();
    startGame('solo');
    arenaSetup();
  };
  if ($('arenaCity')) $('arenaCity').onclick = () => { exitArena(); startGame('solo'); };
  if ($('arenaMenu')) $('arenaMenu').onclick = () => { exitArena(); toMenu(); };
  $('btnAgain').onclick = () => startGame(S.online ? 'online' : 'solo');
  $('btnMenu').onclick = () => toMenu();

  $('muteBtn').onclick = () => {
    muted = !muted;
    $('muteBtn').textContent = muted ? '🔇' : '🔊';
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && S.running && !S.paused) togglePause(true);
  });
  addEventListener('pointerdown', () => {
    try { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (e) {}
  }, { once: true });
}

/* ---------------- автообновление ---------------- */
const APP_VERSION = '4.0.0';
function cmpVer(a, b) {
  const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}
function versionUrl() { return location.protocol.startsWith('http') ? 'version.json' : ''; }
async function checkUpdate(manual) {
  const src = versionUrl();
  if (!src) { if (manual) toast('Обновления проверяются в веб-версии'); return; }
  try {
    const res = await fetch(src + '?t=' + Date.now(), { cache: 'no-store' });
    const info = await res.json();
    if (cmpVer(info.version, APP_VERSION) > 0) {
      const bar = $('updateBar');
      bar.textContent = '🔥 Обновление v' + info.version + ' — нажми, чтобы обновить';
      bar.href = 'https://github.com/tyronik2x2v2-stack/Rob-Run_Mobile/releases/latest';
      bar.classList.remove('hidden');
      if (manual) toast('Доступно обновление v' + info.version);
    } else if (manual) toast('У тебя последняя версия v' + APP_VERSION);
  } catch (e) { if (manual) toast('Не удалось проверить обновления'); }
}
const MENU_TIPS = [
  'Совет: сдай куш скупщику — он платит больше',
  'Совет: на заправке машину можно заправить',
  'Совет: /help в чате — все RP-команды',
  'Совет: банк защищает деньги от потери',
  'Совет: уровень растёт за работу и ограбления',
  'Совет: больница за $250 возвращает HP'
];
function rotateTips() {
  const el = $('menuTip');
  if (el) { let i = 0; setInterval(() => { i = (i + 1) % MENU_TIPS.length; el.textContent = MENU_TIPS[i]; }, 5200); }
  const lt = $('loadTip');
  if (lt) { let j = 0; setInterval(() => { j = (j + 1) % MENU_TIPS.length; lt.textContent = MENU_TIPS[j]; }, 2400); }
}
function setupAutoUpdate() {
  const lbl = $('verLbl');
  if (lbl) lbl.textContent = APP_VERSION;
  setTimeout(() => checkUpdate(false), 4000);
  setInterval(() => checkUpdate(false), 5 * 60 * 1000);
  addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(() => checkUpdate(false), 1500); });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            const bar = $('updateBar');
            bar.textContent = '🔥 Новая версия — нажми, чтобы обновить';
            bar.href = '#';
            bar.onclick = (e) => { e.preventDefault(); location.reload(); };
            bar.classList.remove('hidden');
          }
        });
      });
    }).catch(() => {});
  }
}

/* ---------------- загрузка ---------------- */
initThree();
setupStick();
setupLook();
setupKeys();
setupUi();
buildLookUi();
rotateTips();
setupOrientation();
setupAutoUpdate();

const bootLoader = $('loader');
if (bootLoader) bootLoader.classList.remove('hidden');

preloadModels().then(() => {
  buildWorld();
  S.ready = true;
  spawnPlayer();
  S.mode = 'menu';
  if (bootLoader) bootLoader.classList.add('hidden');
  animate();
  addChat('Город', 'Добро пожаловать в Vexorium. Телефон 📱 — работа и еда.', '#ffd23f');
});
