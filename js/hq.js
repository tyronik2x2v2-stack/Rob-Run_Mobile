'use strict';

// Main-menu lobby: an operations hangar built from the CC0 Quaternius sci-fi
// pack. The squad stands on lit platforms, rises in on entry and idles while
// the camera drifts. The match map floats as a hologram behind them.
const HQ_MODELS = ['floor_tile_basic','floor_tile_basic_2','floor_tile_side','wall_1','wall_2','wall_5',
  'three_windows_wall_side_a','long_window_wall_side_a','column_1','column_slim','props_base',
  'props_teleporter_1','props_computer','props_computer_small','props_crate','props_crate_long',
  'props_container_full','props_shelf_tall','props_vessel_tall','props_capsule','roof_tile_light',
  'details_arrow','details_hexagon'];

const hq = (() => {
  // Leader in front, the rest of the squad staggered back in a shallow V.
  const PADS = [[0, 0.3], [-1.25, -0.8], [1.25, -0.8], [-2.4, -1.9], [2.4, -1.9]];
  const PAD_TOP = 0.19, HOLO_Y = 3.05;
  const TINT = {
    main_material: [0x3a4553, 0.35, 0.5], dark_grey_material: [0x1c232c, 0.3, 0.6],
    black_material: [0x0b0e12, 0.2, 0.7], pipes_material: [0x14181d, 0.4, 0.5],
    dark_accent_material: [0x5d4320, 0.3, 0.5]
  };
  let scene, cam, built = false, t = 0, intro = 0, hidden = true;
  let holo = null, holoSpin = 0, holoMap = '', dust, tags, lastKey = '', env;
  const slots = PADS.map(() => ({ key: '', body: null, group: null, ring: null, beam: null, plus: null, born: -1, kind: 'empty', tag: null }));
  const glow = (() => {
    let tex;
    return () => {
      if (tex) return tex;
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const p = c.getContext('2d'), g = p.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, '#ffffffff'); g.addColorStop(0.35, '#ffffff66'); g.addColorStop(1, '#ffffff00');
      p.fillStyle = g; p.fillRect(0, 0, 64, 64);
      return (tex = new THREE.CanvasTexture(c));
    };
  })();
  function fade(top, bottom) {
    const c = document.createElement('canvas'); c.width = 4; c.height = 128;
    const p = c.getContext('2d'), g = p.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, top); g.addColorStop(1, bottom);
    p.fillStyle = g; p.fillRect(0, 0, 4, 128);
    return new THREE.CanvasTexture(c);
  }
  const additive = (opts) => new THREE.MeshBasicMaterial(Object.assign({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }, opts));

  function piece(name, x, y, z, ry = 0, s = 1) {
    const src = MODEL['hq:' + name];
    let m;
    if (src && src.isObject3D) {
      m = src.clone(true);
    } else {
      m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x2a323d }));
      m.position.y = 0.5;
      const w = new THREE.Group(); w.add(m); m = w;
    }
    m.position.set(x, y, z); m.rotation.y = ry; m.scale.setScalar(s);
    env.add(m);
    return m;
  }
  // Recolour the pack's flat palette into a dark hangar with gold accent strips.
  const styled = {};
  function restyle(root) {
    root.traverse(o => {
      if (!o.isMesh || o.material.userData.hq) return;
      const name = o.material.name;
      if (!styled[name]) {
        const m = o.material.clone();
        m.userData.hq = true;
        if (TINT[name]) {
          const [color, metal, rough] = TINT[name];
          m.color.setHex(color); m.metalness = metal; m.roughness = rough;
        } else if (name === 'accent_material') {
          m.color.setHex(0xffb637); m.emissive = new THREE.Color(0xff9a1f); m.emissiveIntensity = 0.85;
        } else if (/light/.test(name)) {
          m.color.setHex(0x111111); m.emissive = new THREE.Color(0xdff6ff); m.emissiveIntensity = 1.4;
        } else if (/glass|tank/.test(name)) {
          m.color.setHex(0x5fd6ff); m.opacity = 0.18; m.transparent = true; m.depthWrite = false;
          m.emissive = new THREE.Color(0x0b4b66);
        }
        styled[name] = m;
      }
      o.material = styled[name];
    });
  }
  function hqReady() { return HQ_MODELS.some(n => MODEL['hq:' + n]?.isObject3D); }

  // Static set dressing is merged per material: a few draw calls instead of hundreds.
  function bake(root) {
    root.updateMatrixWorld(true);
    const buckets = new Map();
    root.traverse(o => {
      if (!o.isMesh) return;
      const g = o.geometry.index ? o.geometry : null;
      if (!g || !g.attributes.normal) return;
      if (!buckets.has(o.material)) buckets.set(o.material, []);
      buckets.get(o.material).push([g, o.matrixWorld.clone()]);
    });
    const out = new THREE.Group();
    const normalMatrix = new THREE.Matrix3(), v = new THREE.Vector3();
    for (const [material, list] of buckets) {
      let verts = 0, count = 0;
      for (const [g] of list) { verts += g.attributes.position.count; count += g.index.count; }
      const pos = new Float32Array(verts * 3), nor = new Float32Array(verts * 3);
      const index = verts > 65535 ? new Uint32Array(count) : new Uint16Array(count);
      let vo = 0, io = 0;
      for (const [g, m] of list) {
        normalMatrix.getNormalMatrix(m);
        const P = g.attributes.position, N = g.attributes.normal;
        for (let i = 0; i < P.count; i++) {
          v.fromBufferAttribute(P, i).applyMatrix4(m); pos.set([v.x, v.y, v.z], (vo + i) * 3);
          v.fromBufferAttribute(N, i).applyMatrix3(normalMatrix).normalize(); nor.set([v.x, v.y, v.z], (vo + i) * 3);
        }
        const I = g.index.array;
        for (let i = 0; i < I.length; i++) index[io + i] = I[i] + vo;
        vo += P.count; io += I.length;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setIndex(new THREE.BufferAttribute(index, 1));
      geo.computeBoundingSphere();
      out.add(new THREE.Mesh(geo, material));
    }
    return out;
  }
  function build() {
    built = true;
    HQ_MODELS.forEach(n => { if (MODEL['hq:' + n]?.isObject3D) restyle(MODEL['hq:' + n]); });
    env = new THREE.Group();
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070b12);
    scene.fog = new THREE.Fog(0x070b12, 9, 24);
    cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 80);
    scene.add(new THREE.HemisphereLight(0x4a6688, 0x0c1015, 0.42));
    const key = new THREE.SpotLight(0xffe2c0, 1.5, 13, 0.5, 0.6, 1.4);
    key.position.set(1.6, 5.2, 4.4); key.target.position.set(0, 1.0, -0.9);
    scene.add(key, key.target);
    const rim = new THREE.SpotLight(0x58b8ff, 3.2, 14, 0.9, 0.6, 1.2);
    rim.position.set(-1.5, 4.2, -4.4); rim.target.position.set(0, 1.2, -0.6);
    scene.add(rim, rim.target);
    const warm = new THREE.PointLight(0xff9a3c, 1.4, 7, 1.6);
    warm.position.set(-4.6, 1.6, -2.4); scene.add(warm);
    const cool = new THREE.PointLight(0x3fc6ff, 1.2, 7, 1.6);
    cool.position.set(4.8, 1.8, -2.6); scene.add(cool);

    // floor
    for (let x = -10; x <= 10; x += 2) for (let z = -6; z <= 6; z += 2)
      piece(Math.abs(x + z) % 4 === 0 ? 'floor_tile_basic_2' : 'floor_tile_basic', x, 0, z);
    // back wall with windows, columns on the joints
    const wall = ['wall_2', 'three_windows_wall_side_a', 'wall_1', 'long_window_wall_side_a', 'wall_1', 'three_windows_wall_side_a', 'wall_5'];
    wall.forEach((n, i) => piece(n, -12 + i * 4, 0, -5.2));
    for (let x = -14; x <= 14; x += 4) piece(x % 8 === 2 || x % 8 === -6 ? 'column_slim' : 'column_1', x, 0, -4.95);
    // side walls fade into the dark
    for (const s of [-1, 1]) for (let z = -3; z <= 5; z += 4) piece('wall_1', s * 13.6, 0, z, -s * Math.PI / 2);
    // skyline behind the windows
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(40, 9), new THREE.MeshBasicMaterial({ map: skyline(), fog: false }));
    sky.position.set(0, 3.2, -8); scene.add(sky);
    // hanging light panels
    for (let x = -6; x <= 6; x += 4) piece('roof_tile_light', x, 4.4, -1.5, 0, 1).rotation.x = Math.PI;
    // props around the edges
    piece('props_shelf_tall', -6.6, 0, -4.1, 0, 0.95);
    piece('props_container_full', -5.0, 0, -3.6, 0.3);
    piece('props_crate', -7.4, 0, -2.4, 0.5); piece('props_crate', -7.2, 0.8, -2.5, 0.1);
    piece('props_crate_long', -5.6, 0, -1.6, -0.4);
    piece('props_computer', -3.9, 0, -4.2, 0.2);
    piece('props_computer_small', 3.6, 0, -4.25, -0.25);
    piece('props_vessel_tall', 6.1, 0, -4.1); piece('props_vessel_tall', 6.6, 0, -3.8); piece('props_capsule', 7.4, 0, -3.6, -0.5, 1.1);
    piece('props_crate_long', 6.2, 0, -1.8, 0.35); piece('props_crate', 7.6, 0, -0.9, -0.2);
    piece('details_arrow', -1.1, 0.03, 1.6, Math.PI, 0.6);
    piece('details_hexagon', 1.1, 0.03, 1.6, 0, 0.6);
    // hologram table on the right
    // map hologram floating above the squad, fed by a projector behind them
    piece('props_teleporter_1', 0, 0, -3.7, 0, 1.1);
    holo = new THREE.Group(); holo.position.set(0, HOLO_Y, -3.7); holo.rotation.x = 0.32; scene.add(holo);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.32, HOLO_Y - 0.9, 32, 1, true), additive({ map: fade('#3fd8ff30', '#3fd8ff00') }));
    cone.position.set(0, (HOLO_Y + 0.9) / 2, -3.7); scene.add(cone);

    // squad platforms
    PADS.forEach(([x, z], i) => {
      const s = slots[i];
      piece('props_base', x, 0, z, 0, 0.6);
      s.ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.64, 48), additive({ color: 0xffb637, opacity: 0.0 }));
      s.ring.rotation.x = -Math.PI / 2; s.ring.position.set(x, PAD_TOP + 0.012, z); scene.add(s.ring);
      s.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 4.4, 32, 1, true), additive({ map: fade('#ffffff00', '#ffffffcc'), opacity: 0 }));
      s.beam.position.set(x, 2.2, z); scene.add(s.beam);
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 1.05, 4.2, 28, 1, true), additive({ map: fade('#ffe6c055', '#ffe6c000'), opacity: 0.55 }));
      cone.position.set(x, 2.35, z); scene.add(cone);
      s.plus = plusSign(); s.plus.position.set(x, 1.25, z); s.plus.visible = false; scene.add(s.plus);
    });
    // floating dust
    const N = 260, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { pos[i * 3] = rand(-7, 7); pos[i * 3 + 1] = rand(0, 4.2); pos[i * 3 + 2] = rand(-4.6, 3.5); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    dust = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.045, map: glow(), color: 0xffe9c9, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(dust);
    const lead = new THREE.SpotLight(0xfff0dc, 1.5, 8, 0.36, 0.7, 1.3);
    lead.position.set(0, 4.6, 0.6); lead.target.position.set(0, 0.7, 0);
    scene.add(lead, lead.target);
    scene.add(bake(env));
    tags = $('hqTags');
  }
  function skyline() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
    const p = c.getContext('2d'), g = p.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#04070f'); g.addColorStop(0.55, '#0d2340'); g.addColorStop(1, '#2c5a7c');
    p.fillStyle = g; p.fillRect(0, 0, 1024, 256);
    let seed = 7; const r = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    for (let x = 0; x < 1024;) {
      const w = 18 + r() * 46, h = 50 + r() * 150;
      p.fillStyle = '#060b14'; p.fillRect(x, 256 - h, w, h);
      for (let k = 0; k < h / 7; k++) if (r() < 0.32) { p.fillStyle = r() < 0.8 ? '#ffcf7a' : '#7fd8ff'; p.fillRect(x + 3 + r() * (w - 6), 256 - h + 4 + r() * (h - 8), 2, 2); }
      x += w + 2;
    }
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
    return t;
  }
  function plusSign() {
    const g = new THREE.Group();
    const mat = additive({ color: 0x9fd8ff, opacity: 0.55 });
    const a = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.09), mat), b = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.42), mat);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.33, 0.36, 40), mat);
    g.add(a, b, ring);
    return g;
  }
  // Wireframe hologram of the selected map: walls, cover and both sites.
  function hologram(id) {
    if (!holo || holoMap === id) return;
    holoMap = id;
    while (holo.children.length) { const c = holo.children.pop(); c.geometry?.dispose(); }
    const M = SIM.MAPS[id] || SIM.MAPS.sand;
    const k = 1.35 / Math.max(M.w, M.d);
    const fill = additive({ color: 0x2fc9ff, opacity: 0.16 }), edge = new THREE.LineBasicMaterial({ color: 0x8be6ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
    const add = (x0, x1, z0, z1, h) => {
      const geo = new THREE.BoxGeometry(Math.max(0.004, (x1 - x0) * k), Math.max(0.004, h * k), Math.max(0.004, (z1 - z0) * k));
      const box = new THREE.Mesh(geo, fill); box.position.set((x0 + x1) / 2 * k, h * k / 2, (z0 + z1) / 2 * k);
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edge); lines.position.copy(box.position);
      holo.add(box, lines);
    };
    M.walls.forEach(([x0, x1, z0, z1, h]) => add(x0, x1, z0, z1, h));
    M.props.forEach(([, x, z, w, d, h]) => add(x - w / 2, x + w / 2, z - d / 2, z + d / 2, h));
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(M.w * 2 * k, M.d * 2 * k), additive({ color: 0x1680b8, opacity: 0.2 }));
    floor.rotation.x = -Math.PI / 2; holo.add(floor);
    for (const [name, site] of Object.entries(M.sites)) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(site.r * k, 28), additive({ color: name === 'A' ? 0xff7a45 : 0xffc23d, opacity: 0.5 }));
      disc.rotation.x = -Math.PI / 2; disc.position.set(site.x * k, 0.004, site.z * k); holo.add(disc);
    }
  }

  const NAMES = (typeof SIM_CORE !== 'undefined' && SIM_CORE.BOT_NAMES) || ['Барс', 'Вектор', 'Гром', 'Кобра', 'Тень', 'Рысь', 'Шмель', 'Буран'];
  function wanted() {
    const [team, v] = SHOW_LIST[showcase.idx % SHOW_LIST.length];
    const solo = $('menu').dataset.mode === 'solo';
    const size = solo ? clamp(Number($('teamSize')?.value || SET.teamSize || 5), 1, 5) : 5;
    const list = [{ kind: 'me', team, v, key: 'me/' + team + v + SET.finish }];
    const guns = team === 't' ? ['ak', 'storm', 'ram', 'awp'] : ['falcon', 'hawk', 'hornet', 'falcon'];
    for (let i = 1; i < 5; i++) {
      if (solo && i < size) {
        const bv = (v + i) % 3;
        list.push({ kind: 'bot', team, v: bv, gun: guns[i - 1], name: NAMES[(i * 7 + showcase.idx * 3) % NAMES.length], key: 'bot/' + team + bv + i });
      } else list.push({ kind: solo ? 'none' : 'invite', key: solo ? 'none' : 'invite' });
    }
    return list;
  }
  function place(i, want, delay) {
    const s = slots[i], [x, z] = PADS[i];
    if (s.key === want.key) return;
    if (s.group) { equipment.remove(s.group); s.group = s.body = null; }
    s.key = want.key; s.kind = want.kind; s.want = want;
    s.plus.visible = want.kind === 'invite';
    if (want.kind === 'me' || want.kind === 'bot') {
      const body = makeBody(want.team, want.v, 'menu');
      body.setWeapon(want.kind === 'me' ? (want.team === 't' ? 'storm' : 'falcon') : want.gun);
      body.play(want.kind === 'me' || i % 2 ? 'rest' : 'idle', 0);
      body.update(Math.random() * 2);
      const g = new THREE.Group(); g.add(body.group);
      g.position.set(x, PAD_TOP, z);
      g.rotation.y = -0.5 - x * 0.07;
      scene.add(g);
      s.group = g; s.body = body;
      if (want.kind === 'me') { $('opName').textContent = body.name; $('opTeam').textContent = TEAM_NAME[want.team]; $('opTeam').style.color = TEAM_COLOR[want.team]; }
    }
    s.ring.material.color.set(want.team === 't' ? 0xffa13a : want.team === 'ct' ? 0x63b2ff : 0x9fd8ff);
    s.born = t + delay;
    if (want.kind !== 'none' && delay < 0.5) sfx.spawn?.();
  }
  function sync(stagger) {
    if (!built) return;
    const list = wanted();
    const key = list.map(w => w.key).join('|');
    if (key === lastKey) return;
    lastKey = key;
    list.forEach((w, i) => place(i, w, stagger ? 0.35 + i * 0.32 : 0));
  }
  function enter() {
    if (!built) build();
    hidden = false;
    intro = 0;
    lastKey = '';
    slots.forEach(s => { s.key = ''; });
    sync(true);
    hologram(G.prefMap);
  }
  const ease = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const easeIO = x => { x = clamp(x, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  function frame(dt) {
    if (!built) enter();
    t += dt; intro += dt;
    sync(false);
    hologram(G.prefMap);
    // camera: dolly in from a high wide shot, then breathe
    const k = easeIO(intro / 2.4);
    const wide = innerWidth / innerHeight;
    const dist = clamp(11.4 - (wide - 1.3) * 1.3, 8.9, 11.8);
    cam.position.set(lerp(-2.4, Math.sin(t * 0.13) * 0.22, k), lerp(3.9, 1.32 + Math.sin(t * 0.21) * 0.05, k), lerp(dist + 5, dist, k));
    cam.lookAt(lerp(0, Math.sin(t * 0.13) * 0.1, k), lerp(0.7, 1.38, k), -1.0);
    if (cam.aspect !== wide) { cam.aspect = wide; }
    const portrait = innerWidth < innerHeight;
    const shift = portrait ? 0 : clamp((Math.min(510, Math.max(308, innerWidth * 0.39)) + innerWidth * 0.04) / innerWidth, 0, 0.5) * 0.5;
    cam.setViewOffset(innerWidth, innerHeight, -innerWidth * shift, 0, innerWidth, innerHeight);
    cam.updateProjectionMatrix();
    // squad
    slots.forEach((s, i) => {
      const age = t - s.born;
      const rise = ease(age / 0.95);
      const flash = age > 0 ? Math.exp(-age * 2.4) * (age < 0.08 ? age / 0.08 : 1) : 0;
      s.beam.material.opacity = s.kind === 'none' ? 0 : flash * 0.9;
      s.beam.scale.set(1 - rise * 0.5, 1, 1 - rise * 0.5);
      const pulse = s.kind === 'invite' ? 0.32 + Math.sin(t * 2.6 + i) * 0.14 : s.kind === 'none' ? 0.05 : 0.55 + flash * 0.45;
      s.ring.material.opacity = age > 0 ? pulse : 0;
      s.ring.scale.setScalar(1 + flash * 0.35);
      if (s.plus.visible) {
        s.plus.lookAt(cam.position);
        s.plus.position.y = 1.15 + Math.sin(t * 1.7 + i) * 0.05;
        s.plus.scale.setScalar(rise * 0.72);
      }
      if (s.group) {
        s.group.visible = age > 0;
        s.group.position.y = PAD_TOP - (1 - rise) * 2.0;
        const yaw = s.kind === 'me' ? showcase.yaw : 0;
        s.group.rotation.y = -0.42 - PADS[i][0] * 0.08 + yaw + Math.sin(t * 0.3 + i * 1.7) * 0.07;
        s.body.update(dt);
      }
    });
    if (holo) { holoSpin += dt * 0.3; holo.rotation.set(0.32, holoSpin, 0, 'XYZ'); holo.position.y = HOLO_Y + Math.sin(t * 1.1) * 0.04; }
    const p = dust.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) + dt * (0.05 + (i % 7) * 0.012);
      if (y > 4.3) y = 0;
      p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(t * 0.4 + i) * dt * 0.03);
    }
    p.needsUpdate = true;
    renderer.render(scene, cam);
    labels();
    return true;
  }
  let v3;
  function labels() {
    if (!tags) return;
    v3 = v3 || new THREE.Vector3();
    if (tags.children.length !== slots.length) {
      tags.replaceChildren(...slots.map((s, i) => {
        const el = document.createElement('button');
        el.className = 'hqTag';
        el.dataset.outer = i >= 3;
        el.onclick = () => { if (slots[i].kind === 'invite') { sfx.click(); $('btnNet').click(); } };
        return el;
      }));
    }
    const W = tags.clientWidth || innerWidth, H = tags.clientHeight || innerHeight, rect = tags.getBoundingClientRect();
    slots.forEach((s, i) => {
      const el = tags.children[i];
      const age = t - s.born;
      const show = s.kind !== 'none' && age > 0.6 && intro > 1.2;
      el.style.opacity = show ? Math.min(1, (age - 0.6) * 3) : 0;
      el.style.pointerEvents = show && s.kind === 'invite' ? 'auto' : 'none';
      const label = s.kind === 'me' ? '<i class="lv">' + esc($('lvlNum').textContent) + '</i>' + esc(ACC.nick || 'Гость') :
        s.kind === 'bot' ? '<i class="bot">BOT</i>' + esc(s.want.name) : s.kind === 'invite' ? '<span>Пригласить</span>' : '';
      if (el.dataset.label !== label) { el.dataset.label = label; el.innerHTML = label; el.dataset.kind = s.kind; }
      const invite = s.kind === 'invite';
      v3.set(PADS[i][0], invite ? 1.15 : 2.12, PADS[i][1]).project(cam);
      const x = (v3.x * 0.5 + 0.5) * innerWidth - rect.left, y = (-v3.y * 0.5 + 0.5) * innerHeight - rect.top;
      el.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px) translate(-50%,' + (invite ? '-50%' : '-100%') + ')';
      if (x < 0 || x > W || y < 0 || y > H) el.style.opacity = 0;
    });
  }
  function leave() { hidden = true; if (tags) for (const el of tags.children) el.style.opacity = 0; }
  return { enter, frame, leave, sync, ready: hqReady, get hidden() { return hidden; } };
})();
