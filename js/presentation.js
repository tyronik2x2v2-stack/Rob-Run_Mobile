'use strict';

// Local-only cosmetics. Project the pattern once per source mesh, in model
// space, so the markings stay aligned across all the separate GLB materials.
const equipment = (() => {
  const finishes = {
    ember: ['#263144', '#536575', '#f26718', '#ffbc55'],
    ice: ['#14213e', '#32539f', '#11c9ce', '#abffff'],
    graphite: ['#181d23', '#323a44', '#4b5662', '#a8b7c3']
  };
  const maps = new Map(), projections = new WeakMap();
  function pattern(id) {
    if (maps.has(id)) return maps.get(id);
    const colors = finishes[id] || finishes.ember;
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 512;
    const p = c.getContext('2d');
    p.fillStyle = colors[0]; p.fillRect(0, 0, c.width, c.height);
    p.save();
    p.transform(1, 0, -0.56, 1, 160, 0);
    for (const [x, w, tone] of [[-60,225,1],[52,32,2],[97,6,3],[226,98,2],[302,7,3],[330,13,2],
      [490,200,1],[586,45,2],[640,12,3],[690,48,2],[805,7,2],[818,4,3],[948,92,1]]) {
      p.fillStyle = colors[tone]; p.fillRect(x, 0, w, 512);
    }
    for (let x = -100; x < 1280; x += 12) {
      p.fillStyle = '#090f1888'; p.fillRect(x, 62, 5, 28); p.fillRect(x, 319, 5, 12);
    }
    p.restore();
    p.fillStyle = '#070e18'; p.fillRect(0, 236, 1024, 17); p.fillRect(0, 388, 1024, 113);
    p.fillStyle = colors[3]; p.fillRect(0, 234, 1024, 2);
    p.fillStyle = '#e0eaef'; p.font = 'bold italic 30px sans-serif'; p.fillText('BP  //  62', 362, 213);
    p.font = 'bold 12px monospace'; p.fillText('FIELD SERIES', 364, 228);
    for (let i = 0; i < 18000; i++) {
      p.fillStyle = i % 2 ? '#f5ffff22' : '#04060938';
      p.fillRect(Math.random() * 1024, Math.random() * 512, i % 59 ? 1 : 14, 1);
    }
    const texture = new THREE.CanvasTexture(c);
    texture.encoding = THREE.sRGBEncoding;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    maps.set(id, texture);
    return texture;
  }
  function finish(mesh, bounds, wid) {
    const source = mesh.geometry;
    if (!projections.has(source)) {
      const geometry = source.clone();
      geometry.userData.shared = true;
      const pos = source.attributes.position, v = new THREE.Vector3();
      const uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        const u = (v.x - bounds.min.x) / (bounds.max.x - bounds.min.x);
        uv.setXY(i, u, (v.y - bounds.min.y + Math.abs(v.z) * 0.6) / (bounds.max.y - bounds.min.y) * 0.86);
      }
      geometry.setAttribute('uv', uv);
      projections.set(source, geometry);
    }
    mesh.geometry = projections.get(source);
    const mat = mesh.material;
    mat.map = pattern(wid === 'pulse' ? 'ice' : SET.finish);
    const dark = /Dark|Black|Wood/i.test(mat.name);
    mat.color.setScalar(dark ? 0.36 : 1);
    mat.metalness = dark ? 0.35 : 0.17;
    mat.roughness = dark ? 0.44 : 0.32;
    if (wid === 'pulse') {
      mat.emissiveMap = mat.map;
      mat.emissive.setHex(0x00dbff);
      mat.emissiveIntensity = dark ? 0.12 : 0.55;
    }
  }

  // Shared resources are owned by the model/finish caches. Per-instance
  // materials and skeleton textures must be released on a swap or a respawn.
  function remove(root) {
    if (!root) return;
    if (root.parent) root.parent.remove(root);
    const released = new Set();
    function dispose(resource) {
      if (!resource || resource.userData?.shared || released.has(resource)) return;
      released.add(resource);
      resource.dispose();
    }
    root.traverse(o => {
      if (!o.isMesh) return;
      dispose(o.geometry);
      if (o.skeleton) dispose(o.skeleton.boneTexture);
      if (Array.isArray(o.material)) o.material.forEach(dispose);
      else dispose(o.material);
    });
  }

  const ball = new THREE.SphereGeometry(1, 12, 8);
  const band = new THREE.CylinderGeometry(1, 1, 1, 16);
  const sleeve = new THREE.CylinderGeometry(0.7, 1, 1, 16);
  for (const g of [ball, band, sleeve]) g.userData.shared = true;

  let visorMat, weave;
  function visor() {
    if (visorMat) return visorMat;
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const p = c.getContext('2d');
    const horizon = p.createLinearGradient(0, 0, 0, 256);
    for (const [stop, hex] of [[0, '#391002'], [0.35, '#a02f07'], [0.46, '#ffb737'],
      [0.5, '#ff8720'], [0.51, '#431200'], [0.56, '#8a2904'], [1, '#100d18']]) horizon.addColorStop(stop, hex);
    p.fillStyle = horizon; p.fillRect(0, 0, 256, 256);
    p.fillStyle = '#380c00aa';
    for (let i = 0; i < 50; i++) p.fillRect(i * 5, 130, 5, -Math.random() * 14);
    const matcap = new THREE.CanvasTexture(c);
    matcap.encoding = THREE.sRGBEncoding;
    visorMat = new THREE.MeshMatcapMaterial({ matcap, skinning: true });
    visorMat.userData.shared = true;
    return visorMat;
  }

  function textile() {
    if (weave) return weave;
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const p = c.getContext('2d');
    p.fillStyle = '#d1d1d1'; p.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 110; i++) {
      const x = Math.random() * 512, y = Math.random() * 512;
      p.fillStyle = ['#41414188', '#0a0a0a66', '#e3e3e366'][i % 3];
      for (let k = 0; k < 15; k++)
        p.fillRect(Math.floor((x + Math.random() * 62) / 8) * 8, Math.floor((y + Math.random() * 34) / 8) * 8, 24, 16);
    }
    for (let i = 0; i < 512; i += 4) {
      p.fillStyle = '#0000004a'; p.fillRect(0, i, 512, 1);
      p.fillStyle = '#ffffff52'; p.fillRect(i, 0, 1, 512);
    }
    weave = new THREE.CanvasTexture(c);
    weave.encoding = THREE.sRGBEncoding;
    return weave;
  }
  function glove(left, team) {
    const hand = new THREE.Group();
    const dir = left ? -1 : 1;
    const fabric = color => new THREE.MeshStandardMaterial({ color: new THREE.Color(color).convertSRGBToLinear(), roughness: 0.78 });
    const cuff = fabric(0x111722), shell = fabric(0x303840), pad = fabric(0x505c66);
    const cloth = fabric(team === 'ct' ? 0x36465c : 0x755239);
    cloth.map = textile();
    const trim = fabric(team === 'ct' ? 0xf38628 : 0xe7be82);
    function piece(geo, mat, x, y, z, w, h, d) {
      const part = new THREE.Mesh(geo, mat);
      part.position.set(x, y, z); part.scale.set(w, h, d);
      hand.add(part);
      return part;
    }
    const wrist = new THREE.Vector3(dir * 0.013, -0.01, 0.038);
    const axis = new THREE.Vector3(dir * (left ? -0.62 : -0.40), left ? 0.52 : 0.28, -1).normalize();
    const along = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
    function wrap(geo, mat, offset, radius, length) {
      const at = wrist.clone().addScaledVector(axis, -offset);
      piece(geo, mat, at.x, at.y, at.z, radius, length, radius).quaternion.copy(along);
    }
    wrap(sleeve, cloth, 0.304, 0.073, 0.52);
    wrap(band, cuff, 0.032, 0.047, 0.082);
    wrap(band, shell, 0.035, 0.049, 0.039);
    wrap(band, trim, 0.049, 0.050, 0.005);
    for (let i = 0; i < 3; i++) wrap(band, cloth, 0.083 + i * 0.037, 0.057 + 0.003 * i, 0.017);
    piece(ball, shell, 0, 0, 0, 0.044, 0.044, 0.065);
    piece(ball, cuff, dir * 0.028, 0.008, 0.001, 0.02, 0.034, 0.045);
    for (let i = 0; i < 4; i++) {
      const y = 0.024 - i * 0.017;
      const z = -0.041 + i * 0.004;
      piece(ball, shell, -dir * 0.009, y, z, 0.044, 0.012, 0.021);
      piece(ball, pad, dir * 0.032, y, z + 0.018, 0.015, 0.009, 0.018);
    }
    piece(ball, shell, dir * 0.012, 0.037, -0.003, 0.019, 0.014, 0.049).rotation.x = 0.27;
    return hand;
  }

  function pose(model, wid, len) {
    const short = WEAPONS[wid].slot === 2, blade = wid === 'knife';
    const right = glove(false, G.team);
    right.position.set(0.009, blade ? 0 : -0.04, blade ? -0.04 : -len * (short ? 0.11 : 0.23));
    model.add(right);
    if (!blade) {
      const left = glove(true, G.team);
      left.position.set(-0.027, short ? -0.056 : -0.031, -len * (short ? 0.34 : 0.57));
      left.rotation.z = -0.55;
      model.add(left);
      model.userData.support = left;
      model.userData.grip = left.position.clone();
    }
    Object.assign(model.userData, { wid, len, short, blade, aim: 0, yaw: L.yaw, pitch: L.pitch,
      dx: 0, dy: 0, stride: 0, land: 0, ground: L.ground, inspect: 0 });
  }

  function inspect() {
    if (!vm || !L.alive || L.drawT > 0 || L.fireHeld || L.aim || L.reloadT > 0) return;
    vm.userData.inspect = 2.45;
    sfx.click();
  }

  function animate(model, dt, weapon) {
    const m = model.userData;
    const t = now();
    const damp = 1 - Math.exp(-dt * 13);
    m.aim = lerp(m.aim, L.aim && !m.blade ? 1 : 0, damp);
    m.stride = lerp(m.stride, L.ground ? Math.min(1, L.moving / RULES.walk) : 0, damp);
    m.dx = lerp(m.dx, clamp(angDiff(m.yaw, L.yaw) / dt, -4, 4), damp);
    m.dy = lerp(m.dy, clamp((L.pitch - m.pitch) / dt, -4, 4), damp);
    m.pitch = L.pitch; m.yaw = L.yaw;
    if (L.ground && !m.ground) m.land = 1;
    m.ground = L.ground;
    m.land *= Math.exp(-dt * 10);
    if (L.aim || L.fireHeld || L.reloadT > 0 || L.kick > 0) m.inspect = 0;
    m.inspect = Math.max(0, m.inspect - dt);
    const inspect = THREE.MathUtils.smoothstep(Math.min(m.inspect, 2.45 - m.inspect), 0, 0.55);
    const reload = L.reloadT > 0 ? 1 - L.reloadT / weapon.reload : 0;
    const tilt = Math.sin(Math.PI * reload);
    const draw = Math.pow(Math.max(0, L.drawT) / 0.45, 2);
    const bob = m.stride * (1 - m.aim * 0.84);
    const kick = L.kick * (1 - m.aim * 0.62);
    const slash = m.blade ? Math.sin(Math.PI * kick / 1.4) : 0;
    if (m.support) {
      const reach = Math.sin(Math.PI * THREE.MathUtils.smoothstep(reload, 0.12, 0.85));
      m.support.position.copy(m.grip);
      m.support.position.y -= reach * 0.22 + inspect * 0.46;
      m.support.position.z += reach * (m.short ? 0.035 : 0.17);
      m.support.rotation.x = reach * 0.9;
    }
    model.position.set(
      lerp(m.short ? 0.145 : 0.175, 0, m.aim) + Math.sin(L.bob) * 0.011 * bob + m.dx * 0.003 + inspect * (m.short ? -0.035 : 0.045) - slash * 0.23,
      lerp(m.short ? -0.137 : -0.158, m.short ? -0.084 : -0.137, m.aim) - Math.abs(Math.cos(L.bob)) * 0.012 * bob
        + Math.sin(t * 2.5) * 0.0025 - m.dy * 0.004 - m.land * 0.034 - tilt * 0.038 - draw * 0.26 + inspect * 0.108 + slash * 0.07,
      (m.short ? -0.282 : -0.211) + kick * 0.041 - inspect * (m.short ? 0.034 : 0.245) - slash * 0.11
    );
    model.rotation.set(
      kick * (m.short ? 0.155 : 0.081) + tilt * 0.28 - draw * 0.33 + m.land * 0.047 - m.dy * 0.009 + inspect * 0.08,
      (1 - m.aim) * 0.044 - m.dx * 0.011 + inspect * (1.01 + 0.18 * Math.sin(m.inspect * 3)) + slash * 0.6,
      -tilt * 0.83 + Math.sin(L.bob) * 0.025 * bob + draw * 0.43 + inspect * (0.18 + 0.24 * Math.sin(m.inspect * 4)) - slash * 0.96, 'YXZ'
    );
    L.kick = Math.max(0, L.kick - dt * (m.blade ? 4.1 : 8.6));
  }
  return { finish, pose, animate, inspect, remove, visor };
})();

// Animation clips provide the gait. A two-bone solve on each arm keeps both
// hands on the same display model as the upper body moves.
const actorPose = (() => {
  let blob;
  function shadow() {
    if (!blob) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const p = c.getContext('2d');
      const gradient = p.createRadialGradient(32, 32, 0, 32, 32, 32);
      gradient.addColorStop(0, '#0c1024a8');
      gradient.addColorStop(1, '#0c102400');
      p.fillStyle = gradient; p.fillRect(0, 0, 64, 64);
      const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
      blob = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 1.06), mat);
      blob.rotation.x = -Math.PI / 2;
      blob.position.y = 0.027;
      mat.userData.shared = blob.geometry.userData.shared = true;
    }
    return blob.clone();
  }
  const v = () => new THREE.Vector3();
  const a = v(), b = v(), goal = v(), bend = v(), target = v(), local = v(), delta = new THREE.Quaternion();
  function arm(rig, group, side) {
    const top = rig.getObjectByName('UpperArm' + side), fore = rig.getObjectByName('LowerArm' + side);
    const wrist = rig.getObjectByName('Wrist' + side);
    if (!top || !fore || !wrist) return () => {};
    const palm = rig.getObjectByName('Index1' + side);
    for (const finger of ['Index', 'Middle', 'Ring', 'Pinky']) {
      for (const joint of [2, 3, 4]) {
        const part = rig.getObjectByName(finger + joint + side);
        if (part) part.rotation.x = 0.92;
      }
    }
    // Rotate in each bone's parent coordinates. The model may be mirrored
    // or scaled by a crouch animation, so avoid world-space rotations.
    function reach(bone, child, to) {
      bone.parent.worldToLocal(a.copy(to)).sub(bone.position).normalize();
      b.copy(child.position).normalize().applyQuaternion(bone.quaternion);
      bone.quaternion.premultiply(delta.setFromUnitVectors(b, a));
      bone.updateMatrixWorld(true);
    }
    return (at) => {
      const root = top.parent;
      root.worldToLocal(goal.copy(at)).sub(top.position);
      const upper = fore.position.length(), lower = wrist.position.length();
      const d = Math.max(0.001, Math.min(upper + lower, goal.length()));
      goal.normalize();
      const along = (upper * upper + d * d - lower * lower) / (2 * d);
      bend.set(side === 'R' ? -0.5 : 0.5, -1, 0).transformDirection(group.matrixWorld);
      root.getWorldQuaternion(delta).invert();
      bend.applyQuaternion(delta);
      bend.addScaledVector(goal, -bend.dot(goal)).normalize().multiplyScalar(Math.sqrt(Math.max(0, upper * upper - along * along)));
      bend.addScaledVector(goal, along).add(top.position);
      root.localToWorld(bend);
      reach(top, fore, bend);
      reach(fore, wrist, at);
      if (palm) {
        bend.set(side === 'R' ? 0.03 : -0.035, 0.08, 0.04).transformDirection(group.matrixWorld);
        bend.multiplyScalar(0.13).add(local.setFromMatrixPosition(wrist.matrixWorld));
        reach(wrist, palm, bend);
      }
    };
  }
  function bind(rig, group, held, menu) {
    const right = arm(rig, group, 'R'), left = arm(rig, group, 'L');
    const hand = rig.getObjectByName('WristR'), chest = rig.getObjectByName('Chest');
    return (id, clip, pitch) => {
      if (!hand || !chest) return;
      const long = WEAPONS[id].slot === 1;
      const relaxed = clip === 'death' || clip === 'hit' || id === 'knife';
      group.updateWorldMatrix(true, true);
      group.worldToLocal(local.setFromMatrixPosition((relaxed ? hand : chest).matrixWorld));
      held.position.copy(local);
      if (relaxed) {
        held.rotation.set(clip === 'knife' ? -0.28 : 0.75, 0.15, 0);
        return;
      }
      const tilt = THREE.MathUtils.clamp(pitch || 0, -0.68, 0.68);
      held.position.x -= 0.13;
      held.position.y += menu ? -0.12 : -0.04 + tilt * 0.26;
      held.position.z += menu ? 0.22 : long ? 0.23 : 0.39;
      held.rotation.set(menu ? 0.31 : -tilt, menu ? 1.07 : 0.16, menu ? -0.12 : 0, 'YXZ');
      held.updateMatrixWorld(true);
      right(target.set(-0.025, -0.082, -0.04).applyMatrix4(held.matrixWorld));
      left(target.set(0.04, -0.065, long ? 0.225 : 0.02).applyMatrix4(held.matrixWorld));
    };
  }
  return { bind, shadow };
})();
