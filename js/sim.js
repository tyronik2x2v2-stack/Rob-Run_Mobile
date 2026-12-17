/* ============================================================================
   BREACH POINT — общая логика матча (работает и в игре, и на сервере)
   Карта, оружие, экономика, раунды, заряд, боты.
   В одиночной игре матч считается прямо в телефоне, онлайн — на сервере.
   ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SIM = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const r2 = (v) => Math.round(v * 100) / 100;

  /* ---------- Оружие ---------- */
  // dmg — урон в тело, head — множитель в голову, rate — секунд между выстрелами
  const WEAPONS = {
    knife:  { id: 'knife', name: 'Нож', slot: 3, price: 0, dmg: 50, head: 1.4, rate: 0.5, range: 2.4, melee: true, speed: 1.08, team: 'any', killReward: 1500 },
    p9:     { id: 'p9', name: 'П-9', model: 'Pistol_1', slot: 2, price: 200, dmg: 30, head: 3.8, rate: 0.16, mag: 13, reserve: 52, reload: 2.1, spread: 0.007, moveSpread: 0.03, recoil: 0.018, range: 60, speed: 1, team: 'ct', snd: [0.12, 2600, 300] },
    grom:   { id: 'grom', name: 'Гроза-18', model: 'Pistol_3', slot: 2, price: 200, dmg: 28, head: 3.8, rate: 0.15, mag: 20, reserve: 60, reload: 2.2, spread: 0.008, moveSpread: 0.032, recoil: 0.017, range: 60, speed: 1, team: 't', snd: [0.12, 2400, 280] },
    magnum: { id: 'magnum', name: 'Магнум', model: 'Revolver_1', slot: 2, price: 700, dmg: 68, head: 3.2, rate: 0.48, mag: 7, reserve: 35, reload: 2.4, spread: 0.005, moveSpread: 0.05, recoil: 0.06, range: 80, speed: 0.96, team: 'any', snd: [0.25, 1500, 160] },
    hornet: { id: 'hornet', name: 'Шершень', model: 'SubmachineGun_2', slot: 1, price: 1250, dmg: 24, head: 3, rate: 0.075, mag: 30, reserve: 120, reload: 2.4, spread: 0.012, moveSpread: 0.02, recoil: 0.01, range: 50, speed: 0.98, auto: true, team: 'any', killReward: 600, snd: [0.09, 2800, 260] },
    ram:    { id: 'ram', name: 'Таран', model: 'Shotgun_1', slot: 1, price: 1100, dmg: 21, pellets: 8, head: 2, rate: 0.85, mag: 7, reserve: 28, reload: 3, spread: 0.055, moveSpread: 0.02, recoil: 0.05, range: 24, speed: 0.92, team: 'any', killReward: 900, snd: [0.3, 1200, 120] },
    storm:  { id: 'storm', name: 'Буря-47', model: 'AssaultRifle_1', slot: 1, price: 2700, dmg: 36, head: 4, rate: 0.1, mag: 30, reserve: 90, reload: 2.5, spread: 0.005, moveSpread: 0.07, recoil: 0.016, range: 90, speed: 0.9, auto: true, team: 't', snd: [0.16, 1900, 200] },
    falcon: { id: 'falcon', name: 'Сокол-4', model: 'AssaultRifle2_1', slot: 1, price: 3000, dmg: 33, head: 4, rate: 0.092, mag: 30, reserve: 90, reload: 3, spread: 0.004, moveSpread: 0.065, recoil: 0.013, range: 90, speed: 0.92, auto: true, team: 'ct', snd: [0.14, 2100, 220] },
    hawk:   { id: 'hawk', name: 'Ястреб', model: 'SniperRifle_1', slot: 1, price: 4750, dmg: 115, head: 2.5, rate: 1.45, mag: 5, reserve: 30, reload: 3.6, spread: 0.001, moveSpread: 0.12, noScopeSpread: 0.07, recoil: 0.07, range: 160, speed: 0.82, scope: true, team: 'any', killReward: 100, snd: [0.4, 1300, 110] },
    pulse:  { id: 'pulse', name: 'Импульс', model: 'SubmachineGun_2', slot: 1, price: 1800, dmg: 42, head: 2.4, rate: 0.19, mag: 16, reserve: 64, reload: 1.8, spread: 0.006, moveSpread: 0.04, recoil: 0.021, range: 70, speed: 0.97, team: 'any', snd: [0.17, 3200, 560] }
  };
  const GEAR = {
    vest:   { id: 'vest', name: 'Бронежилет', price: 650, desc: 'Броня 100' },
    helmet: { id: 'helmet', name: 'Броня + шлем', price: 1000, desc: 'Броня 100 и защита головы' },
    kit:    { id: 'kit', name: 'Набор сапёра', price: 400, desc: 'Разминирование вдвое быстрее', team: 'ct' }
  };
  WEAPONS.ak = { ...WEAPONS.storm, id:'ak', name:'АК · Феникс', team:'any', price:3150, rate:0.095, reload:2.35, snd:[0.18,2050,175] };
  WEAPONS.awp = { ...WEAPONS.hawk, id:'awp', name:'AWP · Полюс', price:5000, rate:1.32, mag:6, reserve:24, snd:[0.42,1550,118] };
  const BUY_ORDER = [
    ['НОВИНКИ', ['ak','awp']],
    ['ПИСТОЛЕТЫ', ['p9', 'grom', 'magnum']],
    ['ПП И ДРОБОВИКИ', ['hornet', 'pulse', 'ram']],
    ['ВИНТОВКИ', ['storm', 'falcon', 'hawk']],
    ['СНАРЯЖЕНИЕ', ['vest', 'helmet', 'kit']]
  ];
  const W_IDS = Object.keys(WEAPONS);
  const defaultPistol = (team) => (team === 't' ? 'grom' : 'p9');

  /* ---------- Правила ---------- */
  const RULES = {
    freeze: 6, buyTime: 25, roundTime: 115, bombTime: 40, plantTime: 3.2, defuseTime: 8, defuseKit: 4,
    post: 5, over: 12, winRounds: 8, teamSize: 5, startMoney: 800, maxMoney: 16000, killReward: 300,
    winElim: 3250, winBomb: 3500, winDefuse: 3500, winTime: 3250, lossBase: 1400, lossStep: 500, lossMax: 3400, plantBonus: 300,
    walk: 5.3, eye: 1.62, crouchEye: 1.15, radius: 0.35, gravity: 20, jump: 6.9, boomRadius: 14
  };

  const TERMINAL_RULES = Object.freeze({ capture: 3, jam: 12 });

  /* ======================= Карты (все оригинальные) ======================= */
  const MAPS = {};
  /* ---------- «Песчаник»: склады в пустыне ---------- */
  MAPS.sand = {
    id: 'sand', name: 'Песчаник', desc: 'Склады в пустыне · три линии', w: 44, d: 32,
    spawnYaw: { t: -Math.PI / 2, ct: Math.PI / 2 },
    showcase: { x: 36, z: -1.5, a: 0 },
    theme: { sky: 0xa9c9e6, fog: 0xd9ccb0, ground: ['tiles', 0xe9d3a4], wall: 0xf0dcb4, deco: 'industry',
      labels: [['A →', 14.05, 3.2, -8.5, Math.PI / 2, 1.6], ['← B', 14.05, 3.2, 8.5, Math.PI / 2, 1.6], ['A ↑', -4.05, 3.2, -8.5, -Math.PI / 2, 1.4], ['B ↓', 1.95, 3.2, 8.5, -Math.PI / 2, 1.4]],
      pads: [[37.5, 0, 13, 40, 'asphalt', 0xd4d4d4], [-37, 0, 12, 30, 'concrete', 0xd8c8a8], [-6, 0, 44, 8, 'planks', 0xcfae7f]] },
    // стены: [x0, x1, z0, z1, высота, текстура]
    walls: [
      [-45, 45, -33, -32, 8, 'wall'], [-45, 45, 32, 33, 8, 'wall'], [-45, -44, -32, 32, 8, 'wall'], [44, 45, -32, 32, 8, 'wall'],
      [-28, -4, -12, -5, 6.5, 'wall'], [-1, 14, -12, -5, 6.5, 'wall'],
      [-28, 2, 5, 12, 6.5, 'wall'], [5, 14, 5, 12, 6.5, 'wall'],
      [-20, 8, -32, -21, 7.5, 'wall_lines'], [-20, 8, 21, 32, 7.5, 'wall_lines'],
      [18, 30, -14.5, -12, 4.2, 'metal_wall'], [18, 30, 12, 14.5, 4.2, 'metal_wall'],
      [18, 20.5, -12, -5, 4.2, 'metal_wall'], [18, 20.5, 5, 12, 4.2, 'metal_wall'],
      [-44, -38, -32, -24, 5, 'wall_lines'], [-44, -38, 24, 32, 5, 'wall_lines']
    ],
    // укрытия: [модель, x, z, ширина, глубина, высота]
    props: [
      ['box-large', 25, -25.8, 2.4, 2.4, 2.4], ['crate', 25, -23.1, 1.3, 1.3, 1.2], ['box-wide', 33, -24, 1.6, 3, 1.6],
      ['crate', 35, -28, 1.4, 1.4, 1.4], ['barrel', 23, -16.5, 1, 1, 1.2], ['box-long', 30, -29.6, 3.2, 1.2, 1.2],
      ['box-large', 25, 25.8, 2.4, 2.4, 2.4], ['crate', 25, 23.1, 1.3, 1.3, 1.2], ['box-wide', 33, 24, 1.6, 3, 1.6],
      ['crate', 35, 28, 1.4, 1.4, 1.4], ['barrel', 23, 16.5, 1, 1, 1.2], ['box-long', 30, 29.6, 3.2, 1.2, 1.2],
      ['crate', -10, 1.8, 1.4, 1.4, 1.4], ['box-large', 8, -2.2, 2.2, 2.2, 2.2], ['barrel', -18, -2.5, 1, 1, 1.2],
      ['box-large', -10, -19.2, 2.2, 2.2, 2.2], ['barrel', 3, -19, 1, 1, 1.2], ['crate', 13, -15, 1.4, 1.4, 1.4],
      ['box-large', -10, 19.2, 2.2, 2.2, 2.2], ['barrel', -1, 19, 1, 1, 1.2], ['crate', 13, 15, 1.4, 1.4, 1.4],
      ['box-wide', -40, -11, 3, 1.6, 1.6], ['box-wide', -40, 11, 3, 1.6, 1.6], ['crate', -30, 8, 1.4, 1.4, 1.4],
      ['box-long', 41, -9, 1.2, 3.2, 1.2], ['box-long', 41, 9, 1.2, 3.2, 1.2], ['barrel', 30, 3, 1, 1, 1.2],
      ['crate', -24, -14, 1.4, 1.4, 1.4], ['crate', -24, 14, 1.4, 1.4, 1.4]
    ],
    spawn: {
      t: [[-37, -5], [-37, 0], [-37, 5], [-33, -3], [-33, 3]],
      ct: [[38, -4], [38, 0], [38, 4], [35, -2], [35, 2]]
    },
    spawnCenter: { t: [-36, 0], ct: [37, 0] },
    sites: { A: { x: 28, z: -23, r: 7 }, B: { x: 28, z: 23, r: 7 } },
    nodes: {
      T0: [-36, 0], T1: [-34, -17], T2: [-34, 17], M0: [-31, 0], M1: [-2.5, 0], M3: [3.5, 0], M2: [16, 0],
      DN: [-2.5, -8.5], DS: [3.5, 8.5], N1: [-2.5, -17], N2: [11, -17], S1: [3.5, 17], S2: [11, 17],
      AN: [16, -16], BS: [16, 16], A0: [28, -22], A1: [37, -16], A2: [20, -21], B0: [28, 22], B1: [37, 16], B2: [20, 21],
      C0: [37, 0], C1: [33, -9], C2: [33, 9], CN: [16, -9], CS: [16, 9]
    },
    edges: [
      ['T0', 'T1'], ['T0', 'T2'], ['T0', 'M0'], ['T1', 'M0'], ['T2', 'M0'], ['T1', 'N1'], ['N1', 'N2'], ['N2', 'AN'], ['AN', 'A2'], ['AN', 'A0'], ['A2', 'A0'],
      ['A0', 'A1'], ['A1', 'C1'], ['C1', 'C0'], ['C0', 'C2'], ['C2', 'B1'], ['B1', 'B0'], ['B0', 'B2'], ['BS', 'B2'], ['BS', 'B0'], ['S2', 'BS'],
      ['S2', 'S1'], ['S1', 'T2'], ['M0', 'M1'], ['M1', 'M3'], ['M3', 'M2'], ['M2', 'C1'], ['M2', 'C2'], ['M2', 'C0'],
      ['M1', 'DN'], ['DN', 'N1'], ['M3', 'DS'], ['DS', 'S1'], ['M2', 'CN'], ['M2', 'CS'], ['CN', 'AN'], ['CS', 'BS']
    ]
  };


  /* ---------- «Базар»: восточный городок (оригинальная планировка) ---------- */
  MAPS.bazaar = {
    id: 'bazaar', name: 'Базар', desc: 'Восточный городок · арки и рынок', w: 40, d: 34,
    spawnYaw: { t: 0, ct: Math.PI },
    showcase: { x: 0, z: -29.5, a: Math.PI / 2 },
    theme: { sky: 0x9fc4e8, fog: 0xe3c99a, ground: ['tiles', 0xe8c48e], wall: 0xf3d8a8, wallTex: 'concrete', deco: 'town',
      labels: [['A ←', -10.05, 3, -4, Math.PI / 2, 1.4], ['B →', 9.95, 3, -2, -Math.PI / 2, 1.4]],
      pads: [[0, -29, 22, 10, 'concrete', 0xd6c3a0], [0, 29, 26, 10, 'asphalt', 0xc9b48f], [0, 6, 18, 30, 'planks', 0xc79a64]],
      arches: [[-32, 3.5, 5, 'z'], [-10, 3.5, 5, 'z'], [10, 5.5, 5, 'z'], [30, 5.5, 5, 'z'], [-14, -14, 4, 'x'], [14, -13, 4, 'x']],
      awnings: [[-7.5, 12, 3, 4, 0xb91c1c], [7.5, 10, 3, 4, 0x1d4ed8], [-7.5, -2, 3, 4, 0x15803d], [7.5, -4, 3, 4, 0xca8a04]] },
    walls: [
      [-41, 41, -35, -34, 8, 'wall'], [-41, 41, 34, 35, 8, 'wall'], [-41, -40, -34, 34, 8, 'wall'], [40, 41, -34, 34, 8, 'wall'],
      [-32, -10, -8, 1, 7, 'wall'], [-32, -10, 6, 20, 7, 'wall'],
      [10, 30, -6, 3, 7, 'wall_lines'], [10, 30, 8, 20, 7, 'wall_lines'],
      [-16, -12, -34, -20, 6, 'wall'], [12, 16, -34, -18, 6, 'wall'],
      [-28, -18, 23, 34, 6, 'wall_lines'], [18, 28, 23, 34, 6, 'wall_lines'],
      [-40, -36, 8, 12, 2.2, 'wall'], [36, 40, 6, 10, 2.2, 'wall'],
      [-40, -34, -34, -29, 5, 'wall_lines'], [34, 40, -34, -29, 5, 'wall_lines'],
      [-30, -16, -14, -8, 6.5, 'wall'], [16, 30, -12, -6, 6.5, 'wall_lines'], [-6, 2, -14, -12, 2.4, 'wall'],
      [-3.5, 3.5, -3, 4, 6.5, 'wall_lines'], [-5, 5, 21, 22.5, 4.5, 'wall'], [-5, 5, -23, -21.5, 4.5, 'wall']
    ],
    props: [
      ['box-large', -30, -26, 2.4, 2.4, 2.4], ['crate', -27.6, -26.4, 1.3, 1.3, 1.2], ['box-wide', -21, -25, 1.6, 3, 1.6],
      ['barrel', -35, -18, 1, 1, 1.2], ['box-long', -26, -31, 3.2, 1.2, 1.2],
      ['box-large', 30, -26, 2.4, 2.4, 2.4], ['crate', 27.6, -26.4, 1.3, 1.3, 1.2], ['box-wide', 21, -25, 1.6, 3, 1.6],
      ['barrel', 35, -18, 1, 1, 1.2], ['box-long', 26, -31, 3.2, 1.2, 1.2],
      ['crate', -7.5, 12, 1.4, 1.4, 1.4], ['crate', 7.5, 10, 1.4, 1.4, 1.4], ['box-wide', -7.5, -2, 1.6, 3, 1.6], ['barrel', 7.5, -4, 1, 1, 1.2],
      ['box-large', 4, -17, 2.2, 2.2, 2.2], ['box-long', -8, -24, 1.2, 3.2, 1.2], ['box-long', 8, -24, 1.2, 3.2, 1.2],
      ['crate', -11, 28, 1.4, 1.4, 1.4], ['crate', 11, 28, 1.4, 1.4, 1.4], ['barrel', -37, 25, 1, 1, 1.2], ['barrel', 37, 25, 1, 1, 1.2],
      ['crate', -24, 3.5, 1.2, 1.2, 1.2], ['crate', 24, 5.5, 1.2, 1.2, 1.2]
    ],
    spawn: { t: [[-6, 30], [0, 30], [6, 30], [-3, 27], [3, 27]], ct: [[-6, -30], [0, -30], [6, -30], [-3, -27], [3, -27]] },
    spawnCenter: { t: [0, 29], ct: [0, -29] },
    sites: { A: { x: -28, z: -22, r: 7 }, B: { x: 28, z: -22, r: 7 } }
  };

  /* ---------- «Порт»: контейнерный терминал ---------- */
  MAPS.port = {
    id: 'port', name: 'Порт', desc: 'Контейнерный терминал · много укрытий', w: 44, d: 30,
    spawnYaw: { t: -Math.PI / 2, ct: Math.PI / 2 },
    showcase: { x: 37, z: 2, a: 0 },
    theme: { sky: 0x93b4cf, fog: 0xb8c4cc, ground: ['concrete', 0xb8b8b0], wall: 0xc9d1d9, deco: 'port',
      labels: [],
      pads: [[38.5, 0, 11, 30, 'asphalt', 0xb0b0b0], [-38.5, 0, 11, 30, 'asphalt', 0xb0b0b0]] },
    walls: [
      [-45, 45, -31, -30, 6, 'metal_wall'], [-45, 45, 30, 31, 6, 'metal_wall'], [-45, -44, -30, 30, 6, 'metal_wall'], [44, 45, -30, 30, 6, 'metal_wall'],
      [-30, -8, -30, -22, 7, 'wall_lines'], [-8, 12, 22, 30, 7, 'wall_lines'],
      [-30, -24, -12, -9.5, 2.6, 'container', 0xb91c1c], [-30, -24, 9.5, 12, 2.6, 'container', 0x1d4ed8],
      [-18, -12, -16, -13.5, 5.2, 'container', 0x15803d], [-18, -12, 13.5, 16, 5.2, 'container', 0xc2410c],
      [-6, -3.5, -12, -4, 5.2, 'container', 0x7c3aed], [-6, -3.5, 4, 12, 5.2, 'container', 0x0f766e],
      [4, 10, -1.2, 1.3, 2.6, 'container', 0xb45309],
      [14, 16.5, -14, -8, 5.2, 'container', 0x1e40af], [14, 16.5, 4, 10, 5.2, 'container', 0xa16207],
      [22, 28, -8, -5.5, 2.6, 'container', 0x991b1b], [24, 30, 4, 6.5, 5.2, 'container', 0x166534],
      [0, 6, -30, -27.5, 5.2, 'container', 0x334155], [18, 20.5, -30, -24, 2.6, 'container', 0x9a3412],
      [33, 35.5, 12, 18, 2.6, 'container', 0x1d4ed8], [28, 34, 26, 28.5, 5.2, 'container', 0x6d28d9],
      [-40, -34, -30, -27.5, 5.2, 'container', 0x0e7490], [-40, -34, 27.5, 30, 5.2, 'container', 0xbe123c],
      [-34, -28, -20, -17.5, 5.2, 'container', 0x0369a1], [-34, -28, 17.5, 20, 5.2, 'container', 0xb45309],
      [-14, -8, -6, -3.5, 2.6, 'container', 0x4d7c0f], [20, 26, -20, -17.5, 5.2, 'container', 0x7f1d1d],
      [10, 16, 16, 18.5, 5.2, 'container', 0x1e3a8a], [36, 42, 14, 16.5, 2.6, 'container', 0xa21caf],
      [29, 31.5, -4, 0, 2.6, 'container', 0x854d0e], [-2, 4, 16, 18.5, 5.2, 'container', 0x065f46],
      [-2, 4, -20, -17.5, 2.6, 'container', 0x9f1239], [-22, -16, 24, 26.5, 5.2, 'container', 0x155e75]
    ],
    props: [
      ['crate', 4, -24, 1.4, 1.4, 1.4], ['box-large', 11, -17, 2.4, 2.4, 2.4], ['barrel', 2, -17, 1, 1, 1.2], ['box-wide', 7, -21, 3, 1.6, 1.6],
      ['crate', 21, 22, 1.4, 1.4, 1.4], ['box-large', 29, 20, 2.4, 2.4, 2.4], ['barrel', 20, 14, 1, 1, 1.2], ['box-wide', 25, 14, 1.6, 3, 1.6],
      ['crate', -20, 0, 1.4, 1.4, 1.4], ['crate', -10, 1, 1.2, 1.2, 1.2], ['barrel', 18, -1, 1, 1, 1.2],
      ['box-long', 40, -8, 1.2, 3.2, 1.2], ['box-long', 40, 8, 1.2, 3.2, 1.2], ['box-wide', -40, -9, 3, 1.6, 1.6], ['box-wide', -40, 9, 3, 1.6, 1.6],
      ['barrel', -22, -20, 1, 1, 1.2], ['barrel', -22, 21, 1, 1, 1.2]
    ],
    spawn: { t: [[-38, -4], [-38, 0], [-38, 4], [-35, -2], [-35, 2]], ct: [[38, -4], [38, 0], [38, 4], [35, -2], [35, 2]] },
    spawnCenter: { t: [-37, 0], ct: [37, 0] },
    sites: { A: { x: 7, z: -20, r: 7 }, B: { x: 26, z: 18, r: 7 } }
  };
  const MAP_IDS = Object.keys(MAPS);

  // подготовка карты: препятствия и граф для ботов (у новых карт — автоматическая сетка)
  let MAP = null, BOXES = [], NAV = {};
  function prepMap(M) {
    if (M._boxes) return;
    M._boxes = [];
    M.walls.forEach(([x0, x1, z0, z1, h]) => M._boxes.push({ x0, x1, z0, z1, h }));
    M.props.forEach(([, x, z, w, d, h]) => M._boxes.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h }));
    const prevB = BOXES; BOXES = M._boxes;
    if (!M.nodes) {
      M.nodes = {}; M.edges = [];
      const step = 3.5, keys = {};
      for (let x = -M.w + 2; x <= M.w - 2; x += step) for (let z = -M.d + 2; z <= M.d - 2; z += step) {
        const xx = Math.round(x * 10) / 10, zz = Math.round(z * 10) / 10;
        if (!blockedAt(xx, zz, 0.9, 0)) { const k = xx + ':' + zz; M.nodes[k] = [xx, zz]; keys[k] = 1; }
      }
      const list = Object.keys(M.nodes);
      for (const a of list) for (const b of list) {
        if (a >= b) continue;
        const A = M.nodes[a], B = M.nodes[b];
        const d = Math.hypot(A[0] - B[0], A[1] - B[1]);
        if (d > step * 1.5) continue;
        if (clearPath(A[0], A[1], B[0], B[1])) M.edges.push([a, b]);
      }
    }
    M._nav = {};
    Object.keys(M.nodes).forEach((k) => { M._nav[k] = []; });
    M.edges.forEach(([a, b]) => {
      const d = Math.hypot(M.nodes[a][0] - M.nodes[b][0], M.nodes[a][1] - M.nodes[b][1]);
      M._nav[a].push([b, d]); M._nav[b].push([a, d]);
    });
    BOXES = prevB;
  }
  function useMap(id) {
    const M = MAPS[id] || MAPS.sand;
    if (MAP === M) return M;
    prepMap(M);
    MAP = M; BOXES = M._boxes; NAV = M._nav;
    return M;
  }
  // проход шириной с бойца: три параллельных луча
  function clearPath(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, nx = -dz / l * 0.45, nz = dx / l * 0.45;
    return lineOfSight(ax, 0.9, az, bx, 0.9, bz) && lineOfSight(ax + nx, 0.9, az + nz, bx + nx, 0.9, bz + nz) && lineOfSight(ax - nx, 0.9, az - nz, bx - nx, 0.9, bz - nz);
  }

  /* ---------- Геометрия ---------- */
  function groundAt(x, z, r, feetY) {
    let g = 0;
    for (const b of BOXES) if (x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1 && b.h <= feetY + 0.55) g = Math.max(g, b.h);
    return g;
  }
  function blockedAt(x, z, r, feetY) {
    for (const b of BOXES) if (x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1 && b.h > feetY + 0.55) return true;
    return false;
  }
  // перемещение с упором в стены, прыжками и гравитацией
  function moveActor(a, mx, mz, dt) {
    const r = RULES.radius;
    const nx = a.x + mx, nz = a.z + mz;
    if (!blockedAt(nx, a.z, r, a.y)) a.x = nx;
    if (!blockedAt(a.x, nz, r, a.y)) a.z = nz;
    a.x = clamp(a.x, -MAP.w + r, MAP.w - r); a.z = clamp(a.z, -MAP.d + r, MAP.d - r);
    const g = groundAt(a.x, a.z, r - 0.05, a.y);
    a.vy = (a.vy || 0) - RULES.gravity * dt;
    a.y += a.vy * dt;
    if (a.y <= g) { a.y = g; a.vy = 0; a.ground = true; } else a.ground = a.y - g < 0.02;
  }
  // луч против стен: расстояние до первой преграды (или maxD)
  function rayBoxes(ox, oy, oz, dx, dy, dz, maxD) {
    let best = maxD;
    for (const b of BOXES) {
      let t0 = 0, t1 = best, ok = true;
      const sl = (o, d, lo, hi) => {
        if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
        let p = (lo - o) / d, q = (hi - o) / d;
        if (p > q) { const t = p; p = q; q = t; }
        if (p > t0) t0 = p; if (q < t1) t1 = q;
        return t0 <= t1;
      };
      ok = sl(ox, dx, b.x0, b.x1) && sl(oy, dy, -1, b.h) && sl(oz, dz, b.z0, b.z1);
      if (ok && t0 < best) best = t0;
    }
    if (dy < -1e-6) { const tg = -oy / dy; if (tg >= 0 && tg < best) best = tg; }
    return best;
  }
  function lineOfSight(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const d = Math.hypot(dx, dy, dz) || 1e-6;
    return rayBoxes(ax, ay, az, dx / d, dy / d, dz / d, d) >= d - 0.05;
  }
  function eyeY(p) { return p.y + (p.crouch ? RULES.crouchEye : RULES.eye); }
  // луч против бойца: голова — шар, тело — коробка. → {t, head} или null
  function rayActor(p, ox, oy, oz, dx, dy, dz, maxD) {
    const c = p.crouch ? 0.47 : 0;
    const hy = p.y + 1.62 - c, hx = p.x, hz = p.z;
    const lx = ox - hx, ly = oy - hy, lz = oz - hz;
    const bq = lx * dx + ly * dy + lz * dz, cq = lx * lx + ly * ly + lz * lz - 0.2 * 0.2;
    const disc = bq * bq - cq;
    let best = null;
    if (disc >= 0) { const t = -bq - Math.sqrt(disc); if (t > 0 && t < maxD) best = { t, head: true }; }
    let t0 = 0, t1 = maxD;
    const sl = (o, d, lo, hi) => {
      if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
      let a = (lo - o) / d, b = (hi - o) / d; if (a > b) { const t = a; a = b; b = t; }
      if (a > t0) t0 = a; if (b < t1) t1 = b; return t0 <= t1;
    };
    if (sl(ox, dx, hx - 0.3, hx + 0.3) && sl(oy, dy, p.y, p.y + 1.43 - c) && sl(oz, dz, hz - 0.3, hz + 0.3)) {
      if (!best || t0 < best.t) best = { t: t0, head: false };
    }
    return best;
  }
  function inSite(x, z) {
    for (const k in MAP.sites) { const s = MAP.sites[k]; if (Math.hypot(x - s.x, z - s.z) < s.r) return k; }
    return null;
  }

  /* ---------- Навигация ботов ---------- */
  function nearestNode(x, z) {
    let best = null, bd = 1e9;
    for (const k in MAP.nodes) {
      const n = MAP.nodes[k], d = Math.hypot(n[0] - x, n[1] - z);
      if (d < bd && lineOfSight(x, 0.9, z, n[0], 0.9, n[1])) { bd = d; best = k; }
    }
    if (!best) for (const k in MAP.nodes) { const n = MAP.nodes[k], d = Math.hypot(n[0] - x, n[1] - z); if (d < bd) { bd = d; best = k; } }
    return best;
  }
  function findPath(from, to) {
    const dist = {}, prev = {}, open = new Set(Object.keys(MAP.nodes));
    for (const k of open) dist[k] = 1e9;
    dist[from] = 0;
    while (open.size) {
      let u = null; for (const k of open) if (u === null || dist[k] < dist[u]) u = k;
      open.delete(u);
      if (u === to) break;
      for (const [v, w] of NAV[u]) {
        const nd = dist[u] + w * rand(1, 1.25);   // немного случайности — боты ходят разными путями
        if (nd < dist[v]) { dist[v] = nd; prev[v] = u; }
      }
    }
    const path = []; let c = to;
    while (c && c !== from) { path.unshift(c); c = prev[c]; }
    path.unshift(from);
    const j = MAP.edges.length > 120 ? 0.5 : 1;   // на сетке — меньше разброса
    return path.map((k) => ({ x: MAP.nodes[k][0] + rand(-j, j), z: MAP.nodes[k][1] + rand(-j, j) }));
  }

  useMap('sand');

  const BOT_NAMES = ['Барс', 'Вектор', 'Гром', 'Кобра', 'Тень', 'Рысь', 'Шмель', 'Буран', 'Клык', 'Дизель', 'Феникс', 'Призрак',
    'Гранит', 'Кедр', 'Ураган', 'Скиф', 'Норд', 'Сапсан', 'Ворон', 'Мангуст', 'Кречет', 'Беркут', 'Тайфун', 'Корсар'];

  /* ======================= Матч ======================= */
  class Match {
    constructor(opts) {
      opts = opts || {};
      this.players = new Map();
      this.events = [];
      this.score = { t: 0, ct: 0 };
      this.round = 0;
      this.phase = 'wait';
      this.timer = 0;
      this.elapsed = 0;
      this.lossStreak = { t: 0, ct: 0 };
      this.bomb = { s: 'none', x: 0, z: 0, c: 0, site: null, t: 0, prog: 0, by: 0 };
      this.nextId = opts.firstId || 1000;
      this.noBots = !!opts.noBots;
      this.serverShots = !!opts.serverShots;
      this.botSkill = opts.botSkill || [0.55, 0.85];
      this.time = 0;
      this.usedNames = new Set();
      this.mapId = MAPS[opts.map] ? opts.map : 'sand';
      this.terminalTraining = opts.terminalTraining === true;
      this.terminal = null;
      this.teamSize = Math.max(1, Math.min(5, Number(opts.teamSize) || RULES.teamSize));
      useMap(this.mapId);
    }
    u() { return useMap(this.mapId); }
    emit(e) { this.events.push(e); }
    list(team) { const out = []; for (const p of this.players.values()) if (!team || p.team === team) out.push(p); return out; }
    alive(team) { return this.list(team).filter((p) => p.alive); }

    newPlayer(id, name, team, bot) {
      const p = {
        id, name, team, bot: !!bot, owner: false, x: 0, y: 0, z: 0, vy: 0, yaw: 0, pitch: 0, crouch: false, use: false,
        hp: 100, armor: 0, helmet: false, kit: false, alive: false, money: RULES.startMoney,
        inv: { 1: null, 2: defaultPistol(team), 3: 'knife' }, ammo: {}, reloadUntil: 0, reloadWeapon: '', slot: 2, kills: 0, deaths: 0, rs: 0, lastShot: 0, ping: 0,
        assists: 0, heads: 0, stars: 0, damageDone: 0, rounds: 0, roundDamage: 0, roundKills: 0, hits: new Map(), moved: 0, lastHurt: -9, hurtBy: 0
      };
      if (bot) {
        p.skill = rand(this.botSkill[0], this.botSkill[1]);
        p.ai = { path: [], goal: null, target: 0, react: 0, mag: 0, reload: 0, next: 0, hold: 0, stuck: 0, lx: 0, lz: 0, think: 0, post: null, strafe: 1 };
      }
      this.players.set(id, p);
      return p;
    }
    botName() {
      const free = BOT_NAMES.filter((n) => !this.usedNames.has(n));
      const n = free.length ? pick(free) : 'Бот' + Math.floor(rand(10, 99));
      this.usedNames.add(n);
      return n;
    }
    addHuman(id, name, pref, owner) {
      this.u();
      const humans = (t) => this.list(t).filter((p) => !p.bot).length;
      let team = pref === 't' || pref === 'ct' ? pref : (humans('t') <= humans('ct') ? 't' : 'ct');
      if (humans(team) >= this.teamSize) team = team === 't' ? 'ct' : 't';
      if (humans(team) >= this.teamSize) return null;
      // занимаем место бота
      const bot = this.list(team).filter((p) => p.bot).sort((a, b) => a.alive - b.alive)[0];
      if (bot) this.removePlayer(bot.id);
      const p = this.newPlayer(id, name, team, false);
      p.owner = !!owner;
      if (this.phase === 'freeze' || this.phase === 'wait') this.spawn(p, this.list(team).length - 1);
      return p;
    }
    removePlayer(id) {
      const p = this.players.get(id);
      if (!p) return;
      if (this.bomb.s === 'carried' && this.bomb.c === id) this.dropBomb(p);
      if (p.bot) this.usedNames.delete(p.name);
      this.players.delete(id);
      this.emit({ e: 'left', id, n: p.name });
    }
    fillBots() {
      if (this.noBots) return;
      for (const team of ['t', 'ct']) {
        let list = this.list(team);
        while (list.length > this.teamSize && list.some((p) => p.bot)) { this.removePlayer(list.find((p) => p.bot).id); list = this.list(team); }
        while (list.length < this.teamSize) { this.newPlayer(this.nextId++, this.botName(), team, true); list = this.list(team); }
      }
    }
    humansCount() { return this.list().filter((p) => !p.bot).length; }

    spawn(p, idx) {
      const sp = MAP.spawn[p.team][idx % 5];
      p.x = sp[0] + rand(-0.4, 0.4); p.z = sp[1] + rand(-0.4, 0.4); p.y = 0; p.vy = 0; p.ground = true; p.aim = false; p.moved = 0;
      p.yaw = MAP.spawnYaw[p.team]; p.pitch = 0;
      p.hp = 100; p.alive = true; p.crouch = false; p.use = false; p.rs++;
      if (!p.inv[2]) p.inv[2] = defaultPistol(p.team);
      for (const sl of [1,2]) {
        const wid = p.inv[sl], weapon = wid && WEAPONS[wid];
        if (weapon && !p.ammo[wid]) p.ammo[wid] = { mag: weapon.mag, res: weapon.reserve };
      }
      p.slot = p.inv[1] ? 1 : 2;
      if (p.ai) Object.assign(p.ai, { path: [], goal: null, target: 0, mag: WEAPONS[p.inv[p.slot]].mag || 0, reload: 0, hold: 0, post: null, buy: false });
    }

    /* ---------- раунды ---------- */
    startMatch() {
      this.u();
      this.score = { t: 0, ct: 0 }; this.round = 0; this.lossStreak = { t: 0, ct: 0 };
      for (const p of this.players.values()) {
        p.assists = p.heads = p.stars = p.rounds = p.damageDone = 0;
        p.money = RULES.startMoney; p.kills = 0; p.deaths = 0; p.armor = 0; p.helmet = false; p.kit = false;
        p.inv = { 1: null, 2: defaultPistol(p.team), 3: 'knife' };
        p.ammo = {}; p.reloadUntil = 0; p.reloadWeapon = '';
      }
      this.emit({ e: 'matchstart' });
      this.startRound();
    }
    startRound() {
      this.fillBots();
      this.round++;
      for (const p of this.players.values()) {
        p.roundKills = p.roundDamage = 0;
        p.hits.clear();
      }
      this.phase = 'freeze'; this.timer = RULES.freeze; this.elapsed = 0;
      if (this.terminalTraining) {
        this.terminal = { sites: {}, jamUntil: { t: 0, ct: 0 } };
        for (const id of Object.keys(this.u().sites)) {
          this.terminal.sites[id] = { owner: null, team: null, progress: 0, contested: false };
        }
      }
      this.bomb = { s: 'none', x: 0, z: 0, c: 0, site: null, t: 0, prog: 0, by: 0 };
      for (const team of ['t', 'ct']) {
        this.list(team).forEach((p, i) => {
          if (!p.alive) { p.inv = { 1: null, 2: defaultPistol(team), 3: 'knife' }; p.ammo = {}; p.reloadUntil = 0; p.reloadWeapon = ''; p.armor = 0; p.helmet = false; p.kit = false; }
          this.spawn(p, i);
        });
      }
      const ts = this.list('t');
      if (ts.length) {
        const humanT = ts.filter((p) => !p.bot);
        const carrier = pick(humanT.length && Math.random() < 0.5 ? humanT : ts);
        this.bomb.s = 'carried'; this.bomb.c = carrier.id;
      }
      // план ботов на раунд
      this.plan = { site: Math.random() < 0.5 ? 'A' : 'B' };
      const cts = this.list('ct').filter((p) => p.bot);
      const posts = ['A', 'B', 'A', 'B', 'M'];
      cts.forEach((p, i) => { p.ai.post = posts[i % posts.length]; });
      this.emit({ e: 'round', n: this.round, sc: [this.score.t, this.score.ct] });
    }
    endRound(win, why) {
      if (this.phase === 'post' || this.phase === 'over') return;
      this.phase = 'post'; this.timer = RULES.post;
      this.score[win]++;
      const lose = win === 't' ? 'ct' : 't';
      this.lossStreak[win] = 0;
      const lossBonus = Math.min(RULES.lossMax, RULES.lossBase + RULES.lossStep * this.lossStreak[lose]);
      this.lossStreak[lose] = Math.min(4, this.lossStreak[lose] + 1);
      const winCash = { elim: RULES.winElim, bomb: RULES.winBomb, defuse: RULES.winDefuse, time: RULES.winTime }[why] || RULES.winElim;
      for (const p of this.players.values()) {
        const add = p.team === win ? winCash : (why === 'time' && p.team === 't' && p.alive ? 0 : lossBonus);
        p.money = Math.min(RULES.maxMoney, p.money + add);
      }
      if (why === 'defuse' || why === 'bomb') { /* бонус за установку уже выдан */ }
      const over = this.score[win] >= RULES.winRounds;
      const best = this.list(win).sort((a,b) => b.roundKills-a.roundKills || b.roundDamage-a.roundDamage)[0];
      const mvp = best && best.roundDamage ? best : null;
      if (mvp) mvp.stars++;
      for (const p of this.players.values()) {
        if (p.rs > 0) { p.rounds++; p.damageDone += p.roundDamage; }
      }
      this.emit({ e: 'end', win, why, mvp: mvp ? mvp.name : '', sc: [this.score.t, this.score.ct] });
      if (over) {
        this.phase = 'over'; this.timer = RULES.over;
        this.emit({ e: 'match', win, sc: [this.score.t, this.score.ct] });
      }
    }
    checkElim() {
      if (this.phase !== 'live' && this.phase !== 'planted') return;
      const teamT = this.list('t'), teamCT = this.list('ct');
      if (!teamCT.length && teamT.length) { this.endRound('t', 'elim'); return; }
      if (!teamT.length && teamCT.length) { this.endRound('ct', 'elim'); return; }
      const at = this.alive('t').length, act = this.alive('ct').length;
      if (act === 0 && teamCT.length) { this.endRound('t', 'elim'); return; }
      if (at === 0 && teamT.length && this.phase === 'live') this.endRound('ct', 'elim');
    }

    forfeit(winningTeam) {
      if (this.phase === 'wait' || this.phase === 'over') return false;
      if (winningTeam !== 't' && winningTeam !== 'ct') return false;
      this.score[winningTeam] = RULES.winRounds;
      this.phase = 'over';
      this.timer = RULES.over;
      this.emit({ e: 'match', win: winningTeam, sc: [this.score.t, this.score.ct], forfeit: true });
      return true;
    }

    /* ---------- заряд ---------- */
    dropBomb(p) {
      this.bomb.s = 'dropped'; this.bomb.c = 0; this.bomb.x = p.x; this.bomb.z = p.z;
      this.emit({ e: 'drop', x: r2(p.x), z: r2(p.z) });
    }
    plantDone(p) {
      const site = inSite(p.x, p.z);
      Object.assign(this.bomb, { s: 'planted', c: 0, x: p.x, z: p.z, site, t: RULES.bombTime, prog: 0, by: 0 });
      this.phase = 'planted';
      p.money = Math.min(RULES.maxMoney, p.money + RULES.plantBonus);
      this.emit({ e: 'plant', id: p.id, n: p.name, site, x: r2(p.x), z: r2(p.z) });
    }
    updateBomb(dt) {
      const b = this.bomb;
      if (b.s === 'dropped' && (this.phase === 'live' || this.phase === 'freeze')) {
        for (const p of this.alive('t')) if (Math.hypot(p.x - b.x, p.z - b.z) < 1.3) { b.s = 'carried'; b.c = p.id; this.emit({ e: 'pick', id: p.id, n: p.name }); break; }
      }
      if (b.s === 'carried') {
        const p = this.players.get(b.c);
        if (!p || !p.alive) { if (p) this.dropBomb(p); else b.s = 'dropped'; return; }
        const want = this.phase === 'live' && p.use && p.ground !== false && inSite(p.x, p.z) && p.moved < 0.6;
        if (want) {
          b.prog += dt / RULES.plantTime;
          if (b.prog >= 1) this.plantDone(p);
        } else b.prog = 0;
      }
      if (b.s === 'planted' && this.phase === 'planted') {
        b.t -= dt;
        // разминирование
        let d = b.by ? this.players.get(b.by) : null;
        if (d && !(d.alive && d.use && Math.hypot(d.x - b.x, d.z - b.z) < 1.8 && d.moved < 0.6)) { d = null; b.by = 0; b.prog = 0; }
        if (!d) {
          for (const p of this.alive('ct')) if (p.use && Math.hypot(p.x - b.x, p.z - b.z) < 1.8 && p.moved < 0.6) { d = p; b.by = p.id; b.prog = 0; break; }
        }
        if (d) {
          b.prog += dt / (d.kit ? RULES.defuseKit : RULES.defuseTime);
          if (b.prog >= 1) {
            b.s = 'defused';
            this.emit({ e: 'defused', id: d.id, n: d.name });
            this.endRound('ct', 'defuse');
            return;
          }
        }
        if (b.t <= 0) {
          b.s = 'exploded';
          this.emit({ e: 'boom', x: r2(b.x), z: r2(b.z) });
          for (const p of this.players.values()) {
            if (!p.alive) continue;
            const dd = Math.hypot(p.x - b.x, p.z - b.z);
            if (dd < RULES.boomRadius * 2) {
              const dmg = dd < RULES.boomRadius ? 500 : 120 * (1 - (dd - RULES.boomRadius) / RULES.boomRadius);
              this.damage(p, null, dmg, false, 'bomb', true);
            }
          }
          this.endRound('t', 'bomb');
        }
      }
    }

    /* ---------- урон ---------- */
    damage(v, by, dmg, head, wid, noArmor) {
      if (!v.alive) return;
      if (this.headsOnly && by && !head) return;
      let hpd = dmg;
      if (!noArmor && v.armor > 0 && (!head || v.helmet)) {
        hpd = dmg * 0.55;
        v.armor = Math.max(0, Math.round(v.armor - dmg * 0.45));
      }
      hpd = Math.max(1, Math.round(hpd));
      hpd = Math.min(hpd, v.hp);
      if (by && by.team !== v.team) {
        by.roundDamage += hpd;
        v.hits.set(by.id, (v.hits.get(by.id) || 0) + hpd);
      }
      v.hp = Math.max(0, v.hp - hpd);
      v.lastHurt = this.time; v.hurtBy = by ? by.id : 0;
      this.emit({ e: 'hit', id: v.id, by: by ? by.id : 0, d: hpd, h: head ? 1 : 0, hp: v.hp, fx: by ? r2(by.x) : 0, fz: by ? r2(by.z) : 0 });
      if (v.hp <= 0) this.kill(v, by, wid, head);
    }
    kill(v, by, wid, head) {
      v.alive = false; v.hp = 0; v.deaths++; v.use = false;
      if (this.bomb.s === 'carried' && this.bomb.c === v.id) this.dropBomb(v);
      if (this.bomb.by === v.id) { this.bomb.by = 0; this.bomb.prog = 0; }
      // теряем основное оружие при смерти
      v.inv = { 1: null, 2: null, 3: 'knife' }; v.ammo = {}; v.reloadUntil = 0; v.reloadWeapon = ''; v.armor = 0; v.helmet = false; v.kit = false;
      if (by && by !== v && by.team !== v.team) {
        by.kills++;
        by.roundKills++;
        if (head) by.heads++;
        const helper = [...v.hits].filter(([id,d]) => id !== by.id && d >= 40 && this.players.has(id))
          .sort((a,b) => b[1] - a[1])[0];
        if (helper) this.players.get(helper[0]).assists++;
        const w = WEAPONS[wid];
        by.money = Math.min(RULES.maxMoney, by.money + ((w && w.killReward) || RULES.killReward));
      }
      this.emit({ e: 'kill', k: by ? by.id : 0, kn: by ? by.name : '', kt: by ? by.team : '', v: v.id, vn: v.name, vt: v.team, w: wid, h: head ? 1 : 0, x: r2(v.x), y: r2(v.y), z: r2(v.z), ya: r2(v.yaw) });
      this.checkElim();
    }
    canFight() { return this.phase === 'live' || this.phase === 'planted' || this.phase === 'post'; }

    /* ---------- действия игрока-человека ---------- */
    setInput(id, s) {
      this.u();
      const p = this.players.get(id);
      if (!p || p.bot || !s) return;
      const now = Date.now();
      const elapsed = clamp((now - (p.lastInputAt || now - 67)) / 1000, 0.025, 0.2);
      p.lastInputAt = now;
      if (p.alive && this.phase !== 'freeze') {
        const tx = clamp(Number.isFinite(+s.x) ? +s.x : p.x, -MAP.w + RULES.radius, MAP.w - RULES.radius);
        const tz = clamp(Number.isFinite(+s.z) ? +s.z : p.z, -MAP.d + RULES.radius, MAP.d - RULES.radius);
        let dx = tx - p.x, dz = tz - p.z;
        const distance = Math.hypot(dx, dz);
        const maxStep = RULES.walk * 1.2 * elapsed + 0.035;
        if (distance > maxStep) { dx *= maxStep / distance; dz *= maxStep / distance; }
        const oldX = p.x, oldZ = p.z;
        const nx = p.x + dx, nz = p.z + dz;
        if (!blockedAt(nx, p.z, RULES.radius, p.y)) p.x = nx;
        if (!blockedAt(p.x, nz, RULES.radius, p.y)) p.z = nz;
        const floor = groundAt(p.x, p.z, RULES.radius - 0.05, p.y);
        const requestedY = Number.isFinite(+s.y) ? +s.y : p.y;
        // The client may request a jump, but vertical motion is simulated here.
        if (p.ground && requestedY > floor + 0.08) p.vy = RULES.jump;
        p.vy = (p.vy || 0) - RULES.gravity * elapsed;
        const nextY = p.y + p.vy * elapsed;
        if (nextY <= floor) { p.y = floor; p.vy = 0; p.ground = true; }
        else { p.y = Math.min(2.8, nextY); p.ground = false; }
        p.moved = Math.hypot(p.x - oldX, p.z - oldZ) / elapsed;
      } else p.moved = 0;
      if (Number.isFinite(+s.ya)) {
        const delta = angDiff(p.yaw, +s.ya);
        const maxTurn = 14 * elapsed + 0.08;
        p.yaw += clamp(delta, -maxTurn, maxTurn);
      }
      if (Number.isFinite(+s.pi)) p.pitch = clamp(p.pitch + clamp(+s.pi - p.pitch, -10 * elapsed - 0.08, 10 * elapsed + 0.08), -1.5, 1.5);
      p.aim = !!s.a;
      p.crouch = !!s.c; p.use = !!s.u;
      if (s.sl === 1 || s.sl === 2 || s.sl === 3) { if (p.inv[s.sl]) p.slot = s.sl; }
    }
    // выстрел человека: клиент сообщает, в кого попал, матч проверяет
    shot(id, s) {
      this.u();
      const p = this.players.get(id);
      if (!p || !p.alive || !this.canFight() || !s) return;
      if (s.w) { for (const sl of [1, 2, 3]) if (p.inv[sl] === s.w) p.slot = sl; }
      const wid = p.inv[p.slot];
      const w = WEAPONS[wid];
      if (!w || (s.w && s.w !== wid)) return;
      if (this.time - p.lastShot < w.rate * 0.7) return;
      if (!w.melee) {
        const ammo = p.ammo[wid];
        if (!ammo || ammo.mag <= 0 || this.time < p.reloadUntil) return;
      }
      p.lastShot = this.time;
      const ox = p.x, oy = eyeY(p), oz = p.z;

      if (w.melee) {
        this.emit({ e: 'slash', id: p.id });
        const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
        let best = null, bestD = w.range;
        for (const v of this.players.values()) {
          if (!v.alive || v.team === p.team) continue;
          const dx = v.x - p.x, dz = v.z - p.z, d = Math.hypot(dx, dz);
          if (d > bestD) continue;
          const facing = Math.atan2(-dx, -dz);
          if (Math.abs(angDiff(p.yaw, facing)) > 0.7) continue;
          if (!lineOfSight(ox, oy, oz, v.x, eyeY(v), v.z)) continue;
          best = v; bestD = d;
        }
        if (best) this.damage(best, p, w.dmg, false, wid);
        return;
      }

      const pelletCount = w.pellets || 1;
      const moving = clamp((p.moved || 0) / RULES.walk, 0, 1);
      let maxSpread = w.spread + w.moveSpread * moving + (p.ground ? 0 : 0.08) + 0.045;
      if (w.scope && !p.aim) maxSpread += w.noScopeSpread || 0;
      if (p.crouch) maxSpread *= 0.7;
      maxSpread = Math.min(0.32, maxSpread + 0.02);
      const rays = [];
      if (this.serverShots) {
        for (let i = 0; i < pelletCount; i++) {
          const yaw = p.yaw + (Math.random() * 2 - 1) * maxSpread;
          const pitch = p.pitch + (Math.random() * 2 - 1) * maxSpread;
          rays.push({ x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) });
        }
      } else if (Array.isArray(s.rays)) {
        rays.push(...s.rays.slice(0, pelletCount));
      }
      if (rays.length !== pelletCount) return;
      p.ammo[wid].mag--;
      const hits = new Map();
      let firstEnd = null;

      for (const ray of rays) {
        if (!ray || !Number.isFinite(+ray.x) || !Number.isFinite(+ray.y) || !Number.isFinite(+ray.z)) continue;
        const length = Math.hypot(+ray.x, +ray.y, +ray.z);
        if (length < 0.95 || length > 1.05) continue;
        const dx = +ray.x / length, dy = +ray.y / length, dz = +ray.z / length;

        const wallT = rayBoxes(ox, oy, oz, dx, dy, dz, w.range);
        let best = null;
        for (const v of this.players.values()) {
          if (!v.alive || v.team === p.team) continue;
          const hit = rayActor(v, ox, oy, oz, dx, dy, dz, Math.min(wallT, w.range));
          if (hit && (!best || hit.t < best.t)) best = { t: hit.t, head: hit.head, player: v };
        }
        const distance = best ? best.t : wallT;
        if (!firstEnd) firstEnd = { x: r2(ox + dx * distance), y: r2(oy + dy * distance), z: r2(oz + dz * distance) };
        if (best) {
          const current = hits.get(best.player.id) || { player: best.player, count: 0, head: false };
          current.count++;
          current.head = current.head || best.head;
          hits.set(best.player.id, current);
        }
      }

      const end = firstEnd || { x: r2(ox), y: r2(oy), z: r2(oz) };
      this.emit({ e: 'shot', id: p.id, w: wid, x: r2(ox), y: r2(oy - 0.15), z: r2(oz), tx: end.x, ty: end.y, tz: end.z });
      for (const hit of hits.values()) {
        let dmg = w.dmg * hit.count * (hit.head ? w.head : 1);
        if (w.pellets) {
          const d = Math.hypot(hit.player.x - p.x, hit.player.z - p.z);
          dmg *= clamp(1 - d / (w.range * 1.4), 0.25, 1);
        } else {
          const d = Math.hypot(hit.player.x - p.x, hit.player.z - p.z);
          dmg *= clamp(1 - Math.max(0, d - 20) / 400, 0.75, 1);
        }
        this.damage(hit.player, p, dmg, hit.head, wid);
      }
    }
    reload(id, wid) {
      const p = this.players.get(id);
      const w = WEAPONS[wid];
      const ammo = p && p.ammo[wid];
      if (!p || p.bot || !p.alive || !w || w.melee || !ammo || (p.inv[1] !== wid && p.inv[2] !== wid)) return 'Перезарядка недоступна';
      if (this.time < p.reloadUntil || ammo.mag >= w.mag || ammo.res <= 0) return 'Перезарядка недоступна';
      p.reloadUntil = this.time + w.reload;
      p.reloadWeapon = wid;
      return null;
    }
    finishReloads() {
      for (const p of this.players.values()) {
        if (p.bot || !p.reloadUntil || this.time < p.reloadUntil) continue;
        const wid = p.reloadWeapon, w = WEAPONS[wid], ammo = p.ammo[wid];
        if (w && ammo) {
          const take = Math.min(w.mag - ammo.mag, ammo.res);
          ammo.mag += take;
          ammo.res -= take;
        }
        p.reloadUntil = 0;
        p.reloadWeapon = '';
      }
    }
    canBuy(p) {
      this.u();
      if (!p || !p.alive) return false;
      if (!(this.phase === 'freeze' || (this.phase === 'live' && this.elapsed < RULES.buyTime))) return false;
      const c = MAP.spawnCenter[p.team];
      return Math.hypot(p.x - c[0], p.z - c[1]) < 15;
    }
    buy(id, item) {
      const p = this.players.get(id);
      if (!this.canBuy(p)) return 'Закупка недоступна';
      const w = WEAPONS[item], g = GEAR[item];
      const it = w || g;
      if (!it || it.id === 'knife') return 'Нет такого';
      if (it.team && it.team !== 'any' && it.team !== p.team) return 'Не для твоей команды';
      if (w && p.inv[w.slot] === w.id) return 'Уже есть';
      if (item === 'vest' && p.armor >= 100) return 'Уже есть';
      if (item === 'helmet' && p.armor >= 100 && p.helmet) return 'Уже есть';
      if (item === 'kit' && p.kit) return 'Уже есть';
      let price = it.price;
      if (item === 'helmet' && p.armor >= 100) price = 350;
      if (p.money < price) return 'Не хватает денег';
      p.money -= price;
      if (w) { p.inv[w.slot] = w.id; p.slot = w.slot; p.ammo[w.id] = { mag: w.mag, res: w.reserve }; if (p.ai) p.ai.mag = w.mag; }
      else if (item === 'vest') p.armor = 100;
      else if (item === 'helmet') { p.armor = 100; p.helmet = true; }
      else if (item === 'kit') p.kit = true;
      this.emit({ e: 'buy', id: p.id, it: item });
      return null;
    }

    /* ---------- Терминалы (только локальная тренировка) ---------- */
    radarJamRemaining(team) {
      return this.terminal ? Math.max(0, (this.terminal.jamUntil[team] || 0) - this.time) : 0;
    }
    updateTerminals(dt) {
      if (!this.terminal || !['live', 'planted'].includes(this.phase)) return;
      const occupied = {};
      for (const p of this.players.values()) {
        if (!p.alive) continue;
        const id = inSite(p.x, p.z);
        if (id) (occupied[id] ||= new Set()).add(p.team);
      }
      for (const [id, site] of Object.entries(this.terminal.sites)) {
        const teams = occupied[id];
        site.contested = (teams?.size || 0) > 1;
        const team = teams?.size === 1 ? teams.values().next().value : null;
        if (!team || team === site.owner) {
          site.team = null;
          site.progress = 0;
          continue;
        }
        if (team !== site.team) { site.team = team; site.progress = 0; }
        site.progress += dt;
        if (site.progress + 1e-8 >= TERMINAL_RULES.capture) {
          site.owner = team;
          site.team = null;
          site.progress = 0;
          const opponent = team === 't' ? 'ct' : 't';
          this.terminal.jamUntil[opponent] = this.time + TERMINAL_RULES.jam;
          this.emit({ e: 'terminalCapture', site: id, team });
        }
      }
    }

    /* ---------- главный шаг ---------- */
    tick(dt) {
      this.u();
      this.time += dt;
      this.finishReloads();
      if (this.phase === 'wait') {
        if (this.players.size && (!this.noBots || this.humansCount() >= RULES.teamSize * 2)) this.startMatch();
        return;
      }
      this.timer -= dt;
      if (this.phase === 'freeze') {
        if (this.timer <= 0) { this.phase = 'live'; this.timer = RULES.roundTime; this.elapsed = 0; this.emit({ e: 'live' }); }
      } else if (this.phase === 'live') {
        this.elapsed += dt;
        if (this.timer <= 0) { this.endRound('ct', 'time'); }
      } else if (this.phase === 'planted') {
        this.elapsed += dt;
        this.timer = this.bomb.t;
      } else if (this.phase === 'post') {
        if (this.timer <= 0) this.startRound();
      } else if (this.phase === 'over') {
        if (this.timer <= 0 && !this.noBots) this.startMatch();
      }
      this.updateBomb(dt);
      for (const p of this.players.values()) if (p.bot && p.alive) this.botThink(p, dt);
      this.checkElim();
      this.updateTerminals(dt);
    }

    /* ======================= Боты ======================= */
    botBuy(p) {
      const ai = p.ai; ai.buy = true;
      const m = p.money;
      const rifle = p.team === 't' ? 'storm' : 'falcon';
      if (!p.inv[1]) {
        if (m >= 5700 && Math.random() < 0.18) this.buy(p.id, 'hawk');
        else if (m >= WEAPONS[rifle].price + 1000) this.buy(p.id, rifle);
        else if (m >= 2200 && this.round > 1) this.buy(p.id, Math.random() < 0.6 ? 'hornet' : 'ram');
      }
      if (p.money >= 1000) this.buy(p.id, 'helmet'); else if (p.money >= 650 && this.round > 1) this.buy(p.id, 'vest');
      if (p.team === 'ct' && p.money >= 400 && Math.random() < 0.5) this.buy(p.id, 'kit');
      if (!p.inv[1] && p.money >= 900 && this.round > 1 && Math.random() < 0.5) this.buy(p.id, 'magnum');
      p.slot = p.inv[1] ? 1 : 2;
      ai.mag = WEAPONS[p.inv[p.slot]].mag;
    }
    botGoal(p) {
      const ai = p.ai, b = this.bomb;
      const T = p.team === 't';
      const siteC = (k) => MAP.sites[k];
      if (T) {
        if (b.s === 'carried' && b.c === p.id) { const s = siteC(this.plan.site); return { x: s.x + rand(-2, 2), z: s.z + rand(-2, 2), plant: true }; }
        if (b.s === 'dropped') {
          // ближайший налётчик идёт за зарядом
          let best = null, bd = 1e9;
          for (const q of this.alive('t')) { const d = Math.hypot(q.x - b.x, q.z - b.z); if (d < bd) { bd = d; best = q; } }
          if (best === p) return { x: b.x, z: b.z };
        }
        if (b.s === 'planted') return { x: b.x + rand(-7, 7), z: b.z + rand(-7, 7), hold: rand(4, 9) };
        const s = siteC(this.plan.site);
        return { x: s.x + rand(-5, 5), z: s.z + rand(-5, 5), hold: rand(2, 6) };
      }
      if (b.s === 'planted') return { x: b.x, z: b.z, defuse: true };
      if (b.s === 'dropped' && this.elapsed > 25 && Math.random() < 0.3) return { x: b.x + rand(-4, 4), z: b.z + rand(-4, 4), hold: 4 };
      const post = ai.post === 'M' ? { x: 33, z: 0 } : siteC(ai.post || 'A');
      return { x: post.x + rand(-5, 5), z: post.z + rand(-5, 5), hold: rand(5, 12) };
    }
    botPathTo(p, g) {
      const a = nearestNode(p.x, p.z), z = nearestNode(g.x, g.z);
      const path = a === z ? [] : findPath(a, z);
      path.push({ x: g.x, z: g.z });
      // пропускаем первую точку, если она позади
      if (path.length > 1 && lineOfSight(p.x, 0.9, p.z, path[1].x, 0.9, path[1].z)) path.shift();
      p.ai.path = path;
    }
    botFindTarget(p) {
      const ey = eyeY(p);
      let best = null, bd = 1e9;
      for (const q of this.players.values()) {
        if (!q.alive || q.team === p.team) continue;
        const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
        if (d > 75 || d >= bd) continue;
        const yawTo = Math.atan2(-dx, -dz);
        const aware = Math.abs(angDiff(p.yaw, yawTo)) < 1.15 || d < 5 || (q.id === p.hurtBy && this.time - p.lastHurt < 2.5);
        if (!aware) continue;
        if (!lineOfSight(p.x, ey, p.z, q.x, eyeY(q) - 0.1, q.z) && !lineOfSight(p.x, ey, p.z, q.x, q.y + 0.9, q.z)) continue;
        best = q; bd = d;
      }
      return best;
    }
    botThink(p, dt) {
      const ai = p.ai;
      if (this.phase === 'freeze') { if (!ai.buy) this.botBuy(p); p.moved = 0; return; }
      if (this.phase === 'over') return;
      if (ai.reload > 0) { ai.reload -= dt; if (ai.reload <= 0) ai.mag = WEAPONS[p.inv[p.slot]].mag; }
      // восприятие (чуть реже, чем каждый тик)
      ai.think -= dt;
      if (ai.think <= 0) {
        ai.think = 0.12;
        const t = this.botFindTarget(p);
        if (t) {
          if (ai.target !== t.id) { ai.target = t.id; ai.react = this.time + rand(0.3, 0.65) / p.skill; ai.strafe = Math.random() < 0.5 ? -1 : 1; }
          ai.seen = this.time;
        } else if (ai.target && this.time - (ai.seen || 0) > 0.5) ai.target = 0;
      }
      const tgt = ai.target ? this.players.get(ai.target) : null;
      let mx = 0, mz = 0, speedK = 1;
      const w = WEAPONS[p.inv[p.slot]] || WEAPONS.knife;
      p.use = false;
      if (tgt && tgt.alive) {
        // бой
        const dx = tgt.x - p.x, dz = tgt.z - p.z, d = Math.hypot(dx, dz);
        const yawTo = Math.atan2(-dx, -dz);
        const turn = 7 * p.skill * dt;
        p.yaw += clamp(angDiff(p.yaw, yawTo), -turn, turn);
        p.pitch = Math.atan2(eyeY(tgt) - 0.25 - eyeY(p), d) * 0.9;
        const err = Math.abs(angDiff(p.yaw, yawTo));
        // стрейф на месте
        if (!w.melee && d > 4) {
          const sx = Math.cos(p.yaw) * ai.strafe, sz = -Math.sin(p.yaw) * ai.strafe;
          mx = sx; mz = sz; speedK = 0.35;
          if (Math.random() < dt * 0.8) ai.strafe *= -1;
        } else if (w.melee || d > w.range * 0.9) { mx = dx / d; mz = dz / d; }
        if (ai.mag <= 0 && ai.reload <= 0 && !w.melee) {
          if (p.inv[2] && p.slot === 1 && Math.random() < 0.35) { p.slot = 2; ai.mag = WEAPONS[p.inv[2]].mag; }
          else ai.reload = w.reload;
        }
        if (this.time >= ai.react && err < 0.12 && this.time >= ai.next && (w.melee ? d < 2.2 : ai.mag > 0 && ai.reload <= 0) && this.canFight()) {
          this.botFire(p, tgt, w, d, speedK);
        }
      } else {
        // перемещение по маршруту
        if (ai.hold > 0) {
          ai.hold -= dt;
          // осматриваемся
          if (Math.random() < dt * 0.6) ai.look = p.yaw + rand(-1.4, 1.4);
          if (ai.look != null) p.yaw += clamp(angDiff(p.yaw, ai.look), -2 * dt, 2 * dt);
          if (ai.goal && ai.goal.plant && inSite(p.x, p.z)) p.use = true;
          if (ai.goal && ai.goal.defuse && Math.hypot(p.x - this.bomb.x, p.z - this.bomb.z) < 1.5) p.use = true;
          if (ai.hold <= 0) { ai.goal = null; }
          if (ai.mag < (w.mag || 0) * 0.5 && ai.reload <= 0 && !w.melee) ai.reload = w.reload;
        } else {
          if (!ai.goal || !ai.path.length) {
            ai.goal = this.botGoal(p);
            this.botPathTo(p, ai.goal);
          }
          const wp = ai.path[0];
          if (wp) {
            const dx = wp.x - p.x, dz = wp.z - p.z, d = Math.hypot(dx, dz);
            if (d < 0.8) {
              ai.path.shift();
              if (!ai.path.length) {
                ai.hold = ai.goal.plant ? RULES.plantTime + 0.6 : ai.goal.defuse ? RULES.defuseTime + 0.6 : (ai.goal.hold || 0.5);
                if (ai.goal.plant || ai.goal.defuse) p.use = true;
              }
            } else {
              mx = dx / d; mz = dz / d;
              const yawTo = Math.atan2(-dx, -dz);
              p.yaw += clamp(angDiff(p.yaw, yawTo), -5 * dt, 5 * dt);
              p.pitch *= 0.9;
            }
          }
          // защита от застревания
          ai.stuck += dt;
          if (ai.stuck > 1) {
            const mv = Math.hypot(p.x - ai.lx, p.z - ai.lz);
            if (mv < 0.5 && ai.path.length) { ai.goal = null; ai.path = []; p.vy = RULES.jump; }
            ai.lx = p.x; ai.lz = p.z; ai.stuck = 0;
          }
        }
        // планируем снова, если заряд поменял состояние
        if (ai.bombState !== this.bomb.s) { ai.bombState = this.bomb.s; ai.goal = null; ai.path = []; ai.hold = 0; }
      }
      const sp = RULES.walk * 0.86 * (w.speed || 1) * speedK;
      const len = Math.hypot(mx, mz);
      if (len > 0.01) { mx = mx / len * sp * dt; mz = mz / len * sp * dt; }
      const ox = p.x, oz = p.z;
      moveActor(p, mx, mz, dt);
      p.moved = Math.hypot(p.x - ox, p.z - oz) / dt;
    }
    botFire(p, tgt, w, d, speedK) {
      const ai = p.ai;
      ai.next = this.time + w.rate * (w.auto ? rand(1, 1.6) : rand(1.4, 2.6));
      if (w.melee) {
        this.emit({ e: 'slash', id: p.id });
        this.damage(tgt, p, w.dmg, false, w.id);
        return;
      }
      ai.mag--;
      let chance = p.skill * 0.62 * clamp(1.15 - d / (w.range * 1.1), 0.15, 1);
      if (w.scope) chance = p.skill * 0.8;
      if (tgt.moved > 2) chance *= 0.75;
      if (tgt.crouch) chance *= 0.85;
      if (speedK < 1) chance *= 0.9;
      const ey = eyeY(p);
      const pellets = w.pellets || 1;
      let hitN = 0, head = false;
      for (let i = 0; i < pellets; i++) if (Math.random() < chance) hitN++;
      if (hitN) head = Math.random() < 0.18 * p.skill + (w.scope ? 0.1 : 0);
      let tx, ty, tz;
      if (hitN) { tx = tgt.x; ty = head ? eyeY(tgt) : tgt.y + 1.1; tz = tgt.z; }
      else {
        const off = rand(0.5, 1.4) * (Math.random() < 0.5 ? -1 : 1);
        const ax = tgt.x + Math.cos(p.yaw) * off, az = tgt.z - Math.sin(p.yaw) * off, ay = tgt.y + rand(0.4, 2.1);
        const dx = ax - p.x, dy = ay - ey, dz = az - p.z, l = Math.hypot(dx, dy, dz);
        const t = rayBoxes(p.x, ey, p.z, dx / l, dy / l, dz / l, l + 30);
        tx = p.x + dx / l * t; ty = ey + dy / l * t; tz = p.z + dz / l * t;
      }
      this.emit({ e: 'shot', id: p.id, w: w.id, x: r2(p.x), y: r2(ey - 0.15), z: r2(p.z), tx: r2(tx), ty: r2(ty), tz: r2(tz) });
      if (hitN) {
        let dmg = w.dmg * hitN * (head ? w.head : 1);
        if (w.pellets) dmg *= clamp(1 - d / (w.range * 1.4), 0.25, 1);
        this.damage(tgt, p, dmg, head, w.id);
      }
    }

    /* ---------- снимок для клиентов ---------- */
    snapshot() {
      const pl = [];
      for (const p of this.players.values()) {
        const flags = (p.alive ? 1 : 0) | (p.crouch ? 2 : 0) | (p.bot ? 4 : 0) | (this.bomb.s === 'carried' && this.bomb.c === p.id ? 8 : 0) | (p.team === 'ct' ? 16 : 0) | (p.owner ? 32 : 0);
        pl.push([p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.yaw), r2(p.pitch), flags, p.hp, W_IDS.indexOf(p.inv[p.slot] || 'knife'), p.rs]);
      }
      const b = this.bomb;
      return {
        ph: this.phase, tm: Math.max(0, Math.round(this.timer * 10) / 10), el: Math.round(this.elapsed * 10) / 10, rd: this.round, sc: [this.score.t, this.score.ct],
        b: [b.s, r2(b.x), r2(b.z), b.c, Math.round(b.prog * 100) / 100, b.by, b.site || ''], pl
      };
    }
    meState(id) {
      const p = this.players.get(id);
      if (!p) return null;
      const ammo = {};
      for (const wid of [p.inv[1], p.inv[2]]) if (wid && p.ammo[wid]) ammo[wid] = { mag: p.ammo[wid].mag, res: p.ammo[wid].res };
      return { id, team: p.team, hp: p.hp, ar: p.armor, hm: p.helmet, kit: p.kit, m: p.money, inv: [p.inv[1], p.inv[2]], ammo, reload: Math.max(0, p.reloadUntil - this.time), reloadWeapon: p.reloadWeapon, sl: p.slot, al: p.alive, rs: p.rs, buy: this.canBuy(p), x: r2(p.x), z: r2(p.z), y: r2(p.y), ya: r2(p.yaw) };
    }
    board() {
      return this.list().map((p) => ({ id: p.id, n: p.name, t: p.team, k: p.kills, assists:p.assists, stars:p.stars, adr:Math.round(p.damageDone/Math.max(1,p.rounds)), hs:Math.round(100*p.heads/Math.max(1,p.kills)), d: p.deaths, m: p.money, b: p.bot ? 1 : 0, o: p.owner ? 1 : 0, pg: p.ping, a: p.alive ? 1 : 0 }));
    }
  }

  return {
    WEAPONS, GEAR, BUY_ORDER, W_IDS, RULES, TERMINAL_RULES, MAPS, MAP_IDS, useMap, Match, cur: () => ({ map: MAP, boxes: BOXES }),
    groundAt, blockedAt, moveActor, rayBoxes, lineOfSight, rayActor, eyeY, inSite, nearestNode, findPath, defaultPistol
  };
});
