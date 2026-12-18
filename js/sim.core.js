/* ============================================================================ *
 * BREACH POINT — модуль симуляции, часть 1: данные (оружие, карты, правила)
 * и геометрия (коллизии, лучи, навигация). Часть 2 (класс матча) — js/sim.match.js
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SIM_CORE = factory();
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
    kit:    { id: 'kit', name: 'Набор сапёра', price: 400, desc: 'Разминирование вдвое быстрее', team: 'ct' },
    nade:   { id: 'nade', name: 'Граната F-1', price: 300, desc: 'Осколочная · до 118 урона' }
  };
  // Сезонные скины новых стволов: те же характеристики, другие цена/звук
  WEAPONS.ak = { ...WEAPONS.storm, id: 'ak', name: 'АК · Феникс', team: 'any', price: 3150, rate: 0.095, reload: 2.35, snd: [0.18, 2050, 175] };
  WEAPONS.awp = { ...WEAPONS.hawk, id: 'awp', name: 'AWP · Полюс', price: 5000, rate: 1.32, mag: 6, reserve: 24, snd: [0.42, 1550, 118] };
  WEAPONS.wasp = { ...WEAPONS.hornet, id: 'wasp', name: 'Оса', team: 'any', price: 1050, dmg: 20, head: 3.1, rate: 0.062, mag: 34, reserve: 136, reload: 2.15, spread: 0.013, moveSpread: 0.016, recoil: 0.006, range: 44, speed: 1.05, killReward: 600, snd: [0.06, 3400, 310] };
  WEAPONS.skif = { ...WEAPONS.falcon, id: 'skif', name: 'Скиф', team: 'any', price: 2450, dmg: 61, head: 2.7, rate: 0.5, mag: 10, reserve: 40, reload: 2.3, spread: 0.0035, moveSpread: 0.085, recoil: 0.03, range: 110, speed: 0.95, snd: [0.2, 1750, 182] };
  WEAPONS.vulcan = { ...WEAPONS.storm, id: 'vulcan', name: 'Вулкан', team: 'any', price: 4250, dmg: 29, head: 2.9, rate: 0.075, mag: 60, reserve: 180, reload: 4.6, spread: 0.019, moveSpread: 0.085, recoil: 0.02, range: 78, speed: 0.83, snd: [0.19, 1500, 148] };
  const W_IDS = Object.keys(WEAPONS);
  const defaultPistol = (team) => team === 't' ? 'grom' : 'p9';

  /* ---------- Правила ---------- */
  const RULES = {
    freeze: 6, buyTime: 25, roundTime: 115, bombTime: 40,
    plantTime: 3.2, defuseTime: 8, defuseKit: 4, post: 5, over: 12,
    winRounds: 8, teamSize: 5, startMoney: 800, maxMoney: 16000,
    killReward: 300, winElim: 3250, winBomb: 3500, winDefuse: 3500, winTime: 3250,
    lossBase: 1400, lossStep: 500, lossMax: 3400, plantBonus: 300,
    walk: 5.3, eye: 1.62, crouchEye: 1.15, radius: 0.35,
    gravity: 20, jump: 6.9, boomRadius: 14
  };

  function stepNade(nade, dt) {
    let spent = 0;
    while (spent < dt) {
      const step = Math.min(0.016, dt - spent);
      spent += step;
      if (blockedAt(nade.x + nade.vx * step, nade.z, 0.12, nade.y)) nade.vx = -0.45 * nade.vx;
      if (blockedAt(nade.x, nade.z + nade.vz * step, 0.12, nade.y)) nade.vz = -0.45 * nade.vz;
      nade.x += nade.vx * step;
      nade.z += nade.vz * step;
      nade.y += nade.vy * step;
      nade.vy -= 14 * step;
      if (nade.y <= 0.12 && nade.vy < 0) {
        nade.y = 0.12;
        nade.vy = -0.42 * nade.vy;
        nade.vx *= 0.72;
        nade.vz *= 0.72;
      }
      if (nade.y > 4) { nade.y = 4; nade.vy = Math.min(0, nade.vy); }
    }
    return nade;
  }

  /* ---------- Карты ---------- */
  // walls: [x0,x1,z0,z1,h,тип]  props: [модель,x,z,sx,sy,sz]  spawn: точки респауна
  const MAPS = {};
  MAPS.sand = {
    id: 'sand', name: 'Песчаник', desc: 'Склады в пустыне · три линии',
    w: 44, d: 32,
    spawnYaw: { t: -Math.PI / 2, ct: Math.PI / 2 },
    showcase: { x: 36, z: -1.5, a: 0 },
    theme: {
      sky: 0xAA9999, fog: 0xDA9BAA,
      ground: ['tiles', 0xEA7677],
      wall: 0xF08989,
      deco: 'industry',
      labels: [
        ['A →', 14.05, 3.2, -8.5, Math.PI / 2, 1.6],
        ['← B', 14.05, 3.2, 8.5, Math.PI / 2, 1.6],
        ['A ↑', -4.05, 3.2, -8.5, -Math.PI / 2, 1.4],
        ['B ↓', 1.95, 3.2, 8.5, -Math.PI / 2, 1.4]
      ],
      pads: [
        [37.5, 0, 13, 40, 'asphalt', 0xD5C774],
        [-37, 0, 12, 30, 'concrete', 0xD8C3C4],
        [-6, 0, 44, 8, 'planks', 0xCB7F8D]
      ]
    },
    walls: [
      [-45, 45, -33, -32, 8, 'wall'],
      [-45, 45, 32, 33, 8, 'wall'],
      [-45, -44, -32, 32, 8, 'wall'],
      [44, 45, -32, 32, 8, 'wall'],
      [-28, -4, -12, -5, 6.5, 'wall'],
      [-1, 14, -12, -5, 6.5, 'wall'],
      [-28, 2, 5, 12, 6.5, 'wall'],
      [5, 14, 5, 12, 6.5, 'wall'],
      [-20, 8, -32, -21, 7.5, 'wall_lines'],
      [-20, 8, 21, 32, 7.5, 'wall_lines'],
      [18, 30, -14.5, -12, 4.2, 'metal_wall'],
      [18, 30, 12, 14.5, 4.2, 'metal_wall'],
      [18, 20.5, -12, -5, 4.2, 'metal_wall'],
      [18, 20.5, 5, 12, 4.2, 'metal_wall'],
      [-44, -38, -32, -24, 5, 'wall_lines'],
      [-44, -38, 24, 32, 5, 'wall_lines']
    ],
    props: [
      ['box-large', 25, -25.8, 2.4, 2.4, 2.4],
      ['crate', 25, -23.1, 1.3, 1.3, 1.2],
      ['box-wide', 33, -24, 1.6, 3, 1.6],
      ['crate', 35, -28, 1.4, 1.4, 1.4],
      ['barrel', 23, -16.5, 1, 1, 1.2],
      ['box-long', 30, -29.6, 3.2, 1.2, 1.2],
      ['box-large', 25, 25.8, 2.4, 2.4, 2.4],
      ['crate', 25, 23.1, 1.3, 1.3, 1.2],
      ['box-wide', 33, 24, 1.6, 3, 1.6],
      ['crate', 35, 28, 1.4, 1.4, 1.4],
      ['barrel', 23, 16.5, 1, 1, 1.2],
      ['box-long', 30, 29.6, 3.2, 1.2, 1.2],
      ['crate', -10, 1.8, 1.4, 1.4, 1.4],
      ['box-large', 8, -2.2, 2.2, 2.2, 2.2],
      ['barrel', -18, -2.5, 1, 1, 1.2],
      ['box-large', -10, -19.2, 2.2, 2.2, 2.2],
      ['barrel', 3, -19, 1, 1, 1.2],
      ['crate', 13, -15, 1.4, 1.4, 1.4],
      ['box-large', -10, 19.2, 2.2, 2.2, 2.2],
      ['barrel', -1, 19, 1, 1, 1.2],
      ['crate', 13, 15, 1.4, 1.4, 1.4],
      ['box-wide', -40, -11, 3, 1.6, 1.6],
      ['box-wide', -40, 11, 3, 1.6, 1.6],
      ['crate', -30, 8, 1.4, 1.4, 1.4],
      ['box-long', 41, -9, 1.2, 3.2, 1.2],
      ['box-long', 41, 9, 1.2, 3.2, 1.2],
      ['barrel', 30, 3, 1, 1, 1.2],
      ['crate', -24, -14, 1.4, 1.4, 1.4],
      ['crate', -24, 14, 1.4, 1.4, 1.4]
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
      AN: [16, -16], BS: [16, 16], A0: [28, -22], A1: [37, -16], A2: [20, -21],
      B0: [28, 22], B1: [37, 16], B2: [20, 21], C0: [37, 0], C1: [33, -9], C2: [33, 9], CN: [16, -9], CS: [16, 9]
    },
    edges: [
      ['T0', 'T1'], ['T0', 'T2'], ['T0', 'M0'], ['T1', 'M0'], ['T2', 'M0'],
      ['T1', 'N1'], ['N1', 'N2'], ['N2', 'AN'], ['AN', 'A2'], ['AN', 'A0'], ['A2', 'A0'],
      ['A0', 'A1'], ['A1', 'C1'], ['C1', 'C0'], ['C0', 'C2'], ['C2', 'B1'], ['B1', 'B0'],
      ['B0', 'B2'], ['BS', 'B2'], ['BS', 'B0'], ['S2', 'BS'], ['S2', 'S1'], ['S1', 'T2'],
      ['M0', 'M1'], ['M1', 'M3'], ['M3', 'M2'], ['M2', 'C1'], ['M2', 'C2'], ['M2', 'C0'],
      ['M1', 'DN'], ['DN', 'N1'], ['M3', 'DS'], ['DS', 'S1'],
      ['M2', 'CN'], ['M2', 'CS'], ['CN', 'AN'], ['CS', 'BS']
    ]
  };
  MAPS.bazaar = {
    id: 'bazaar', name: 'Базар', desc: 'Восточный городок · арки и рынок',
    w: 40, d: 34,
    spawnYaw: { t: 0, ct: Math.PI },
    showcase: { x: 0, z: -29.5, a: Math.PI / 2 },
    theme: {
      sky: 0xA08E88, fog: 0xE3D6DA,
      ground: ['tiles', 0xE89888],
      wall: 0xF0E9E8, wallTex: 'concrete',
      deco: 'town',
      labels: [
        ['A ←', -10.05, 3, -4, Math.PI / 2, 1.4],
        ['B →', 9.95, 3, -2, -Math.PI / 2, 1.4]
      ],
      pads: [
        [0, -29, 22, 10, 'concrete', 0xD6C777],
        [0, 29, 26, 10, 'asphalt', 0xC91199],
        [0, 6, 18, 30, 'planks', 0x7CFA1C]
      ]
    },
    arches: [
      [-32, 3.5, 5, 'z'], [-10, 3.5, 5, 'z'],
      [10, 5.5, 5, 'z'], [30, 5.5, 5, 'z'],
      [-14, -14, 4, 'x'], [14, -13, 4, 'x']
    ],
    awnings: [
      [-7.5, 12, 3, 4, 0x93349C], [7.5, 10, 3, 4, 0x1D3AD8],
      [-7.5, -2, 3, 4, 0x1581FD], [7.5, -4, 3, 4, 0xCA7AB4]
    ],
    walls: [
      [-41, 41, -35, -34, 8, 'wall'],
      [-41, 41, 34, 35, 8, 'wall'],
      [-41, -40, -34, 34, 8, 'wall'],
      [40, 41, -34, 34, 8, 'wall'],
      [-32, -10, -8, 1, 7, 'wall'],
      [-32, -10, 6, 20, 7, 'wall'],
      [10, 30, -6, 3, 7, 'wall_lines'],
      [10, 30, 8, 20, 7, 'wall_lines'],
      [-16, -12, -34, -20, 6, 'wall'],
      [12, 16, -34, -18, 6, 'wall'],
      [-28, -18, 23, 34, 6, 'wall_lines'],
      [18, 28, 23, 34, 6, 'wall_lines'],
      [-40, -36, 8, 12, 2.2, 'wall'],
      [36, 40, 6, 10, 2.2, 'wall'],
      [-40, -34, -34, -29, 5, 'wall_lines'],
      [34, 40, -34, -29, 5, 'wall_lines'],
      [-30, -16, -14, -8, 6.5, 'wall'],
      [16, 30, -12, -6, 6.5, 'wall_lines'],
      [-6, 2, -14, -12, 2.4, 'wall'],
      [-3.5, 3.5, -3, 4, 6.5, 'wall_lines'],
      [-5, 5, 21, 22.5, 4.5, 'wall'],
      [-5, 5, -23, -21.5, 4.5, 'wall']
    ],
    props: [
      ['box-large', -30, -26, 2.4, 2.4, 2.4],
      ['crate', -27.6, -26.4, 1.3, 1.3, 1.2],
      ['box-wide', -21, -25, 1.6, 3, 1.6],
      ['barrel', -35, -18, 1, 1, 1.2],
      ['box-long', -26, -31, 3.2, 1.2, 1.2],
      ['box-large', 30, -26, 2.4, 2.4, 2.4],
      ['crate', 27.6, -26.4, 1.3, 1.3, 1.2],
      ['box-wide', 21, -25, 1.6, 3, 1.6],
      ['barrel', 35, -18, 1, 1, 1.2],
      ['box-long', 26, -31, 3.2, 1.2, 1.2],
      ['crate', -7.5, 12, 1.4, 1.4, 1.4],
      ['crate', 7.5, 10, 1.4, 1.4, 1.4],
      ['box-wide', -7.5, -2, 1.6, 3, 1.6],
      ['barrel', 7.5, -4, 1, 1, 1.2],
      ['box-large', 4, -17, 2.2, 2.2, 2.2],
      ['box-long', -8, -24, 1.2, 3.2, 1.2],
      ['box-long', 8, -24, 1.2, 3.2, 1.2],
      ['crate', -11, 28, 1.4, 1.4, 1.4],
      ['crate', 11, 28, 1.4, 1.4, 1.4],
      ['barrel', -37, 25, 1, 1, 1.2],
      ['barrel', 37, 25, 1, 1, 1.2],
      ['crate', -24, 3.5, 1.2, 1.2, 1.2],
      ['crate', 24, 5.5, 1.2, 1.2, 1.2]
    ],
    spawn: {
      t: [[-6, 30], [0, 30], [6, 30], [-3, 27], [3, 27]],
      ct: [[-6, -30], [0, -30], [6, -30], [-3, -27], [3, -27]]
    },
    spawnCenter: { t: [0, 29], ct: [0, -29] },
    sites: { A: { x: -28, z: -22, r: 7 }, B: { x: 28, z: -22, r: 7 } }
  };
  MAPS.port = {
    id: 'port', name: 'Порт', desc: 'Контейнерный терминал · много укрытий',
    w: 44, d: 30,
    spawnYaw: { t: -Math.PI / 2, ct: Math.PI / 2 },
    showcase: { x: 37, z: 2, a: 0 },
    theme: {
      sky: 0x93D2EF, fog: 0xB8A0CC,
      ground: ['concrete', 0xB8CFC7],
      wall: 0xCA66D9,
      deco: 'port',
      labels: [],
      pads: [
        [38.5, 0, 11, 30, 'asphalt', 0xAEA8B0],
        [-38.5, 0, 11, 30, 'asphalt', 0xAEA8B0]
      ]
    },
    walls: [
      [-45, 45, -31, -30, 6, 'metal_wall'],
      [-45, 45, 30, 31, 6, 'metal_wall'],
      [-45, -44, -30, 30, 6, 'metal_wall'],
      [44, 45, -30, 30, 6, 'metal_wall'],
      [-30, -8, -30, -22, 7, 'wall_lines'],
      [-8, 12, 22, 30, 7, 'wall_lines'],
      [-30, -24, -12, -9.5, 2.6, 'container', 0x93349C],
      [-30, -24, 9.5, 12, 2.6, 'container', 0x1D3AD8],
      [-18, -12, -16, -13.5, 5.2, 'container', 0x1581FD],
      [-18, -12, 13.5, 16, 5.2, 'container', 0xC67026],
      [-6, -3.5, -12, -4, 5.2, 'container', 0x7C870D],
      [-6, -3.5, 4, 12, 5.2, 'container', 0xF6F8EE],
      [4, 10, -1.2, 1.3, 2.6, 'container', 0xB492C9],
      [14, 16.5, -14, -8, 5.2, 'container', 0x1E2E6F],
      [14, 16.5, 4, 10, 5.2, 'container', 0xA153E7],
      [22, 28, -8, -5.5, 2.6, 'container', 0x992F3B],
      [24, 30, 4, 6.5, 5.2, 'container', 0x165494],
      [0, 6, -30, -27.5, 5.2, 'container', 0x3365F5],
      [18, 20.5, -30, -24, 2.6, 'container', 0x9A4692],
      [33, 35.5, 12, 18, 2.6, 'container', 0x1D3AD8],
      [28, 34, 26, 28.5, 5.2, 'container', 0x6D4819],
      [-40, -34, -30, -27.5, 5.2, 'container', 0xE65F14],
      [-40, -34, 27.5, 30, 5.2, 'container', 0xBE32BC],
      [-34, -28, -20, -17.5, 5.2, 'container', 0x36891],
      [-34, -28, 17.5, 20, 5.2, 'container', 0xB492C9],
      [-14, -8, -6, -3.5, 2.6, 'container', 0x4D7B4F],
      [20, 26, -20, -17.5, 5.2, 'container', 0x7F0F1D],
      [10, 16, 16, 18.5, 5.2, 'container', 0x1E22DA],
      [36, 42, 14, 16.5, 2.6, 'container', 0xA24BAF],
      [29, 31.5, -4, 0, 2.6, 'container', 0x8584CE],
      [-2, 4, 16, 18.5, 5.2, 'container', 0x65F26],
      [-2, 4, -20, -17.5, 2.6, 'container', 0x9F2783],
      [-22, -16, 24, 26.5, 5.2, 'container', 0x155FA5]
    ],
    props: [
      ['crate', 4, -24, 1.4, 1.4, 1.4],
      ['box-large', 11, -17, 2.4, 2.4, 2.4],
      ['barrel', 2, -17, 1, 1, 1.2],
      ['box-wide', 7, -21, 3, 1.6, 1.6],
      ['crate', 21, 22, 1.4, 1.4, 1.4],
      ['box-large', 29, 20, 2.4, 2.4, 2.4],
      ['barrel', 20, 14, 1, 1, 1.2],
      ['box-wide', 25, 14, 1.6, 3, 1.6],
      ['crate', -20, 0, 1.4, 1.4, 1.4],
      ['crate', -10, 1, 1.2, 1.2, 1.2],
      ['barrel', 18, -1, 1, 1, 1.2],
      ['box-long', 40, -8, 1.2, 3.2, 1.2],
      ['box-long', 40, 8, 1.2, 3.2, 1.2],
      ['box-wide', -40, -9, 3, 1.6, 1.6],
      ['box-wide', -40, 9, 3, 1.6, 1.6],
      ['barrel', -22, -20, 1, 1, 1.2],
      ['barrel', -22, 21, 1, 1, 1.2]
    ],
    spawn: {
      t: [[-38, -4], [-38, 0], [-38, 4], [-35, -2], [-35, 2]],
      ct: [[38, -4], [38, 0], [38, 4], [35, -2], [35, 2]]
    },
    spawnCenter: { t: [-37, 0], ct: [37, 0] },
    sites: { A: { x: 7, z: -20, r: 7 }, B: { x: 26, z: 18, r: 7 } }
  };
  MAPS.tower = {
    id: 'tower', name: 'Вышка', desc: 'Крыша небоскрёба · открытые линии',
    w: 36, d: 30,
    spawnYaw: { t: Math.PI, ct: 0 },
    showcase: { x: 0, z: -13.4, a: 0 },
    theme: {
      sky: 0x2A2AD0, fog: 0x5B62EE,
      ground: ['concrete', 0x7D8F8C],
      wall: 0x9ACCAE,
      deco: 'tower',
      labels: [
        ['A ↙', -8.05, 3, -10, Math.PI / 2, 1.5],
        ['↘ B', 8.05, 3, 10, -Math.PI / 2, 1.5]
      ],
      pads: [
        [-11.5, 9.5, 13, 11, 'concrete', 0x8BAED9],
        [11.5, -9.5, 13, 11, 'concrete', 0x8BAED9]
      ]
    },
    walls: [
      [-19, 19, -16, -15, 5, 'metal_wall'],
      [-19, 19, 15, 16, 5, 'metal_wall'],
      [-19, -18, -15, 15, 5, 'metal_wall'],
      [18, 19, -15, 15, 5, 'metal_wall'],
      [-6, 6, -4.5, 4.5, 9, 'wall_lines'],
      [-17, -10, -6, -4.5, 3, 'wall'],
      [-17, -10, 4.5, 6, 3, 'wall'],
      [10, 17, -6, -4.5, 3, 'wall'],
      [10, 17, 4.5, 6, 3, 'wall'],
      [-2.5, 2.5, -11, -9, 2.2, 'metal_wall'],
      [-2.5, 2.5, 9, 11, 2.2, 'metal_wall'],
      [-13, -9, -2, 2, 2.4, 'metal_wall'],
      [9, 13, -2, 2, 2.4, 'metal_wall']
    ],
    props: [
      ['box-large', -4.5, -7.5, 2.2, 2.2, 2.2],
      ['crate', -4.5, -5.6, 1.3, 1.3, 1.2],
      ['barrel', -6.5, -8, 1, 1, 1.2],
      ['box-large', 4.5, 7.5, 2.2, 2.2, 2.2],
      ['crate', 4.5, 5.6, 1.3, 1.3, 1.2],
      ['barrel', 6.5, 8, 1, 1, 1.2],
      ['crate', -15, 0, 1.4, 1.4, 1.4],
      ['crate', 15, 0, 1.4, 1.4, 1.4],
      ['barrel', -14.5, -11, 1, 1, 1.2],
      ['barrel', 14.5, 11, 1, 1, 1.2],
      ['box-long', -1.5, -14.4, 3.2, 1.2, 1.2],
      ['box-long', 1.5, 14.4, 3.2, 1.2, 1.2],
      ['crate', -8.5, 3.5, 1.2, 1.2, 1.2],
      ['crate', 8.5, -3.5, 1.2, 1.2, 1.2]
    ],
    spawn: {
      t: [[-16.5, -11.5], [-14.5, -12.5], [-16.5, -8.5], [-12.5, -12], [-13.5, -9]],
      ct: [[16.5, 11.5], [14.5, 12.5], [16.5, 8.5], [12.5, 12], [13.5, 9]]
    },
    spawnCenter: { t: [-16, -10], ct: [16, 10] },
    sites: { A: { x: -11.5, z: 9.5, r: 6.5 }, B: { x: 11.5, z: -9.5, r: 6.5 } }
  };
  MAPS.metro = {
    id: 'metro', name: 'Метро', desc: 'Подземная станция · узкие линии',
    w: 40, d: 34,
    spawnYaw: { t: 0, ct: Math.PI },
    showcase: { x: 0, z: 15.4, a: Math.PI },
    theme: {
      sky: 0x05060C, fog: 0x1113FC,
      ground: ['tiles', 0x565455],
      wall: 0x6B7D74, wallTex: 'concrete',
      deco: 'metro',
      labels: [
        ['A →', 21.05, 2.8, -12, -Math.PI / 2, 1.4],
        ['← B', -21.05, 2.8, 12, Math.PI / 2, 1.4]
      ],
      pads: [
        [-14.5, 12.5, 11, 9, 'asphalt', 0x615A76],
        [14.5, -12.5, 11, 9, 'asphalt', 0x615A76]
      ]
    },
    walls: [
      [-21, 21, -18, -17, 6, 'wall_lines'],
      [-21, 21, 17, 18, 6, 'wall_lines'],
      [-21, -20, -17, 17, 6, 'wall_lines'],
      [20, 21, -17, 17, 6, 'wall_lines'],
      [-8.5, -6.5, -17, -8, 6.5, 'wall'],
      [-8.5, -6.5, -4, 4, 6.5, 'wall'],
      [-8.5, -6.5, 8, 17, 6.5, 'wall'],
      [6.5, 8.5, -17, -8, 6.5, 'wall'],
      [6.5, 8.5, -4, 4, 6.5, 'wall'],
      [6.5, 8.5, 8, 17, 6.5, 'wall'],
      [-14, -9, -4, -1, 3, 'wall'],
      [-14, -9, 1, 4, 3, 'wall'],
      [9, 14, -4, -1, 3, 'wall'],
      [9, 14, 1, 4, 3, 'wall'],
      [-2, 2, -12, -9.5, 3.4, 'wall_lines'],
      [-2, 2, 9.5, 12, 3.4, 'wall_lines'],
      [-18.5, -16, 5, 8, 3, 'metal_wall'],
      [16, 18.5, -8, -5, 3, 'metal_wall'],
      [-6.5, -3.5, 13, 14.5, 2.6, 'metal_wall'],
      [3.5, 6.5, -14.5, -13, 2.6, 'metal_wall']
    ],
    props: [
      ['barrel', -12, 8.5, 1, 1, 1.2],
      ['barrel', 12, -8.5, 1, 1, 1.2],
      ['crate', -11.5, -8, 1.3, 1.3, 1.2],
      ['crate', 11.5, 8, 1.3, 1.3, 1.2],
      ['box-large', -16, -11, 2.2, 2.2, 2.2],
      ['box-large', 16, 11, 2.2, 2.2, 2.2],
      ['crate', -4.5, -6.5, 1.4, 1.4, 1.4],
      ['crate', 4.5, 6.5, 1.4, 1.4, 1.4],
      ['box-long', 0, -15.9, 3.2, 1.2, 1.2],
      ['box-long', 0, 15.9, 3.2, 1.2, 1.2],
      ['barrel', -19, 0, 1, 1, 1.2],
      ['barrel', 19, 0, 1, 1, 1.2],
      ['crate', -17.5, -15, 1.3, 1.3, 1.2],
      ['crate', 17.5, 15, 1.3, 1.3, 1.2]
    ],
    spawn: {
      t: [[-4, 15], [0, 15.5], [4, 15], [-2, 12.5], [2, 12.5]],
      ct: [[-4, -15], [0, -15.5], [4, -15], [-2, -12.5], [2, -12.5]]
    },
    spawnCenter: { t: [0, 14.5], ct: [0, -14.5] },
    sites: { A: { x: -14.5, z: 12.5, r: 6.5 }, B: { x: 14.5, z: -12.5, r: 6.5 } }
  };
  const MAP_IDS = Object.keys(MAPS);

  let MAP = null, BOXES = [], NAV = {};
  function useMap(id) {
    const map = MAPS[id] || MAPS.sand;
    if (MAP === map) return map;
    // Собрать коллайдеры
    if (!map._boxes) {
      map._boxes = [];
      map.walls.forEach(([x0, x1, z0, z1, h]) => map._boxes.push({ x0, x1, z0, z1, h }));
      map.props.forEach(([, x, z, sx, sy, sz]) => map._boxes.push({ x0: x - sx / 2, x1: x + sx / 2, z0: z - sz / 2, z1: z + sz / 2, h: sy }));
      const savedBoxes = BOXES;
      BOXES = map._boxes;
      // Сетка навигации, если её нет (для ботов)
      if (!map.nodes) {
        map.nodes = {};
        map.edges = [];
        const step = 3.5, cell = {};
        for (let x = 2 - map.w; x <= map.w - 2; x += step) {
          for (let z = 2 - map.d; z <= map.d - 2; z += step) {
            const key = Math.round(10 * x) / 10 + ':' + Math.round(10 * z) / 10;
            if (blockedAt(x, z, 0.9, 0)) continue;
            map.nodes[key] = [x, z];
            cell[key] = true;
          }
        }
        const keys = Object.keys(map.nodes);
        for (const a of keys) {
          for (const b of keys) {
            if (a >= b) continue;
            const [x0, z0] = map.nodes[a], [x1, z1] = map.nodes[b];
            if (Math.hypot(x0 - x1, z0 - z1) > 1.5 * step) continue;
            if (wallPathClear(x0, z0, x1, z1)) map.edges.push([a, b]);
          }
        }
      }
      map._nav = {};
      Object.keys(map.nodes).forEach((k) => { map._nav[k] = []; });
      map.edges.forEach(([a, b]) => {
        const d = Math.hypot(map.nodes[a][0] - map.nodes[b][0], map.nodes[a][1] - map.nodes[b][1]);
        map._nav[a].push([b, d]);
        map._nav[b].push([a, d]);
      });
      BOXES = savedBoxes;
    }
    MAP = map;
    BOXES = map._boxes;
    NAV = map._nav;
    return map;
  }
  function wallPathClear(x0, y0, x1, y1) {
    const dx = x1 - x0, dz = y1 - y0, len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len * 0.45, nz = dx / len * 0.45;
    return lineOfSight(x0, 0.9, y0, x1, 0.9, y1) &&
      lineOfSight(x0 + nx, 0.9, y0 + nz, x1 + nx, 0.9, y1 + nz) &&
      lineOfSight(x0 - nx, 0.9, y0 - nz, x1 - nx, 0.9, y1 - nz);
  }
  function groundAt(x, z, radius, y) {
    let h = 0;
    for (const box of BOXES) {
      if (x + radius > box.x0 && x - radius < box.x1 && z + radius > box.z0 && z - radius < box.z1 && box.h <= y + 0.55) {
        h = Math.max(h, box.h);
      }
    }
    return h;
  }
  function blockedAt(x, z, radius, y) {
    for (const box of BOXES) {
      if (x + radius > box.x0 && x - radius < box.x1 && z + radius > box.z0 && z - radius < box.z1 && box.h > y + 0.55) return true;
    }
    return false;
  }
  // Скольжение вдоль стен: пробуем оси отдельно, не откатываясь целиком
  function moveActor(actor, dx, dz, dt) {
    const R = RULES.radius;
    const nx = actor.x + dx, nz = actor.z + dz;
    if (!blockedAt(nx, actor.z, R, actor.y)) actor.x = nx;
    if (!blockedAt(actor.x, nz, R, actor.y)) actor.z = nz;
    actor.x = clamp(actor.x, -MAP.w + R, MAP.w - R);
    actor.z = clamp(actor.z, -MAP.d + R, MAP.d - R);
    // Гравитация
    actor.vy = (actor.vy || 0) - RULES.gravity * dt;
    actor.y += actor.vy * dt;
    const floor = groundAt(actor.x, actor.z, R - 0.05, actor.y);
    if (actor.y <= floor) {
      actor.y = floor;
      actor.vy = 0;
      actor.ground = true;
    } else {
      actor.ground = actor.y - floor < 0.02;
    }
  }
  function rayBoxes(ox, oy, oz, dx, dy, dz, maxDist) {
    let best = maxDist;
    for (const box of BOXES) {
      let t = 0, hi = best, hit = true;
      const axis = (o, d, lo, hiB) => {
        if (Math.abs(d) < 1e-9) return o >= lo && o <= hiB;
        let t1 = (lo - o) / d, t2 = (hiB - o) / d;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > t) t = t1;
        if (t2 < hi) hi = t2;
        return t <= hi;
      };
      hit = axis(ox, dx, box.x0, box.x1) && axis(oy, dy, -1, box.h) && axis(oz, dz, box.z0, box.z1);
      if (hit && t < best) best = t;
    }
    // Пол (y = 0)
    if (dy < -1e-6) {
      const t = -oy / dy;
      if (t >= 0 && t < best) best = t;
    }
    return best;
  }
  function lineOfSight(x0, y0, z0, x1, y1, z1) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz) || 1e-6;
    return rayBoxes(x0, y0, z0, dx / len, dy / len, dz / len, len) >= len - 0.05;
  }
  const eyeY = (p) => p.y + (p.crouch ? RULES.crouchEye : RULES.eye);
  // Луч до игрока: сначала голова (сфера), затем капсула тела; возвращает t и head
  function rayActor(player, ox, oy, oz, dx, dy, dz, maxDist) {
    const crouchOff = player.crouch ? 0.47 : 0;
    const eye = player.y + RULES.eye - crouchOff;
    const px = player.x, pz = player.z;
    const cx = ox - px, cy = oy - eye, cz = oz - pz;
    const b = cx * dx + cy * dy + cz * dz;
    const c = cx * cx + cy * cy + cz * cz - 0.2 * 0.2;
    let head = null;
    const disc = b * b - c;
    if (disc >= 0) {
      const t = -b - Math.sqrt(disc);
      if (t > 0 && t < maxDist) head = { t, head: true };
    }
    // Капсула тела: цилиндр с ограничением по высоте
    let t = 0, hi = maxDist;
    const axis = (o, d, lo, hiB) => {
      if (Math.abs(d) < 1e-9) return o >= lo && o <= hiB;
      let t1 = (lo - o) / d, t2 = (hiB - o) / d;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > t) t = t1;
      if (t2 < hi) hi = t2;
      return t <= hi;
    };
    const bodyY0 = player.y, bodyY1 = player.y + RULES.eye - 0.19 - crouchOff;
    if (axis(ox, dx, px - 0.3, px + 0.3) && axis(oy, dy, bodyY0, bodyY1) && axis(oz, dz, pz - 0.3, pz + 0.3) && (!head || t < head.t)) {
      head = { t, head: false };
    }
    return head;
  }
  function inSite(x, z) {
    for (const name in MAP.sites) {
      const site = MAP.sites[name];
      if (Math.hypot(x - site.x, z - site.z) < site.r) return name;
    }
    return null;
  }
  function nearestNode(x, z) {
    let best = null, bestD = Infinity;
    for (const id in MAP.nodes) {
      const [nx, nz] = MAP.nodes[id];
      const d = Math.hypot(nx - x, nz - z);
      if (d < bestD && lineOfSight(x, 0.9, z, nx, 0.9, nz)) { bestD = d; best = id; }
    }
    if (!best) {
      for (const id in MAP.nodes) {
        const [nx, nz] = MAP.nodes[id];
        const d = Math.hypot(nx - x, nz - z);
        if (d < bestD) { bestD = d; best = id; }
      }
    }
    return best;
  }
  // Дейкстра по навигационной сетке
  function findPath(fromNode, toNode) {
    const dist = {}, prev = {}, open = new Set(Object.keys(MAP.nodes));
    for (const id of open) dist[id] = Infinity;
    dist[fromNode] = 0;
    while (open.size) {
      let node = null;
      for (const id of open) if (node === null || dist[id] < dist[node]) node = id;
      if (open.delete(node), node === toNode) break;
      for (const [next, len] of NAV[node]) {
        const nd = dist[node] + len * rand(1, 1.25);
        if (nd < dist[next]) { dist[next] = nd; prev[next] = node; }
      }
    }
    const path = [];
    let cur = toNode;
    while (cur && cur !== fromNode) { path.unshift(cur); cur = prev[cur]; }
    path.unshift(fromNode);
    const jitter = MAP.edges.length > 120 ? 0.5 : 1;
    return path.map((id) => ({ x: MAP.nodes[id][0] + rand(-jitter, jitter), z: MAP.nodes[id][1] + rand(-jitter, jitter) }));
  }
  useMap('sand');
  const BOT_NAMES = ['Барс', 'Вектор', 'Гром', 'Кобра', 'Тень', 'Рысь', 'Шмель', 'Буран', 'Клык', 'Дизель', 'Феникс', 'Призрак',
    'Гранит', 'Кедр', 'Ураган', 'Скиф', 'Норд', 'Сапсан', 'Ворон', 'Мангуст', 'Кречет', 'Беркут', 'Тайфун', 'Корсар'];
  return {
    WEAPONS, GEAR, BUY_ORDER, W_IDS, RULES, MAPS, MAP_IDS, useMap,
    clamp, rand, pick, angDiff, r2, BOT_NAMES,
    cur: () => ({ map: MAP, boxes: BOXES }),
    getMap: () => MAP,
    groundAt, blockedAt, moveActor, rayBoxes, lineOfSight, rayActor, eyeY, inSite, nearestNode, findPath, defaultPistol, stepNade
  };
});