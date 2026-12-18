'use strict';

// Local-only cosmetics. Project the pattern once per source mesh, in model
// space, so the markings stay aligned across all the separate GLB materials.
const equipment = (() => {
  const finishes = {
    tide: ['#041537','#185ead','#43dcdb','#e0fffb'],
    ruby: ['#250e1e','#7f102a','#fb2350','#ffd1a1'],
    solar: ['#271345','#69169b','#ff8339','#ffe876'],
    orchid: ['#201138','#6531ad','#f444c9','#62f5ff'],
    toxic: ['#142321','#176950','#a4f522','#efff82'],
    sunset: ['#331437','#88204b','#fb5035','#ffd487'],
    ember: ['#182533', '#384959', '#e25718', '#ffb444'],
    ice: ['#14213e', '#32539f', '#11c9ce', '#abffff'],
    graphite: ['#181d23', '#323a44', '#4b5662', '#a8b7c3'],
    aurora: ['#123028', '#1d3b34', '#4ee6a8', '#b8ffe4'],
    gold: ['#241c0d', '#3b2f16', '#e8b64c', '#ffe9b0']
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
    for (const [x, w, tone] of [[-60,225,1],[52,32,2],[97,6,3],[226,55,2],[274,7,3],[289,9,2],
      [490,200,1],[586,22,2],[615,4,3],[690,48,2],[805,7,2],[818,4,3],[948,92,1]]) {
      p.fillStyle = colors[tone]; p.fillRect(x, 0, w, 512);
    }
    for (let x = -100; x < 1280; x += 12) {
      p.fillStyle = '#090f1888'; p.fillRect(x, 62, 5, 28); p.fillRect(x, 319, 5, 12);
    }
    p.restore();
    if (id === 'tide') {
      for (let i=-80;i<540;i+=16) {
        p.beginPath(); p.strokeStyle=colors[i%64===0 ? 3 : 2]; p.lineWidth=5;
        for (let x=0;x<=1024;x+=4) p.lineTo(x,i+48*Math.sin(x/68+i/95));
        p.stroke();
      }
    } else if (id === 'ruby') {
      for (let i=0;i<45;i++) {
        const x=i*179%1024,y=i*53%435;
        p.fillStyle=colors[i%4]; p.beginPath(); p.moveTo(x,y);
        p.lineTo(x+230,y-135); p.lineTo(x+62,y+20); p.fill();
      }
    } else if (id === 'solar') {
      for(let x=80;x<1100;x+=340) {
        p.fillStyle=colors[3]; p.beginPath(); p.arc(x,195,135,0,2*Math.PI); p.fill();
        p.fillStyle=colors[1];
        for(let y=150;y<323;y+=19) p.fillRect(x-140,y,280,(y-105)/13);
      }
    }
    p.fillStyle = '#070e18'; p.fillRect(0, 236, 1024, 17); p.fillRect(0, 388, 1024, 113);
    p.fillStyle = colors[3]; p.fillRect(0, 234, 1024, 2);
    p.fillStyle = '#e0eaef'; p.font = 'bold italic 30px sans-serif'; p.fillText('BP  //  63', 366, 213);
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
  function finish(mesh, bounds, wid, skin = SET.finish) {
    const source = mesh.geometry;
    if (!projections.has(source)) {
      const geometry = source.clone();
      geometry.userData.shared = true;
      const pos = source.attributes.position, v = new THREE.Vector3();
      const uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        const u = (v.x - bounds.min.x) / (bounds.max.x - bounds.min.x);
        uv.setXY(i, 1 - u, (v.y - bounds.min.y + Math.abs(v.z) * 0.6) / (bounds.max.y - bounds.min.y) * 0.86);
      }
      geometry.setAttribute('uv', uv);
      projections.set(source, geometry);
    }
    mesh.geometry = projections.get(source);
    const mat = mesh.material;
    mat.map = pattern(skin);
    const dark = /Dark|Black|Wood/i.test(mat.name);
    mat.color.setScalar(dark ? 0.48 : 0.86);
    mat.metalness = dark ? 0.35 : 0.17;
    mat.roughness = dark ? 0.54 : 0.42;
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

  let visorMat;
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
    visorMat = new THREE.MeshMatcapMaterial({ matcap });
    visorMat.userData.shared = true;
    return visorMat;
  }

  function pose(model, wid, len) {
    const short = WEAPONS[wid].slot === 2, blade = wid === 'knife';
    const team = G.team === 't' ? 't' : 'ct';
    const fit = wardrobe.grip(wid,len,team,true);
    fit.root.position.set(0,fit.y*len,blade ? -0.055 : (fit.main-0.92)*len);
    model.add(fit.root);
    if (fit.left) {
      model.userData.support = fit.left;
      model.userData.grip = fit.left.position.clone();
    }
    if (blade) {
      fit.left = wardrobe.bladeHand(team,true,true);
      model.add(fit.left);
      model.userData.free = fit.left;
    }
    const connections = [];
    for (const hand of [fit.right, fit.left]) {
      if (!hand) continue;
      const arm = wardrobe.sleeve(team,0,true);
      model.add(arm);
      const elbow = hand === fit.left ? new THREE.Vector3(-0.285,-0.401,-0.076) : new THREE.Vector3(0.39,-0.35,0.061);
      connections.push({arm, hand, elbow});
    }
    const a = new THREE.Vector3(), b = new THREE.Vector3(), inverse = new THREE.Matrix4();
    function follow() {
      model.updateMatrix();
      inverse.copy(model.matrix).invert();
      if (blade) {
        const free = fit.left;
        const m = model.userData;
        const rest = Math.sin(now()*2.2);
        free.position.set(-.217 + .012*Math.sin(L.bob)*m.stride, -.166 + .006*rest
          - .018*Math.cos(L.bob)*m.stride - .14*m.inspectWeight - .055*m.swing - .18*m.drawWeight,
          -.346 + .021*m.stride*Math.cos(L.bob));
        free.position.applyMatrix4(inverse);
        free.rotation.set(.16+.04*rest,-.68-.09*m.stride,.35+.12*m.swing,'YXZ');
        free.quaternion.premultiply(new THREE.Quaternion().copy(model.quaternion).invert());
      }
      for (const {arm,hand,elbow} of connections) {
        hand.updateMatrix();
        a.copy(hand.userData.wrist).applyMatrix4(hand.matrix);
        if (hand.parent === fit.root) a.add(fit.root.position);
        b.copy(elbow).applyMatrix4(inverse);
        wardrobe.span(arm,a,b);
      }
    }
    Object.assign(model.userData, { wid, len, short, blade, follow, top: fit.height*len, aim: 0, yaw: L.yaw, pitch: L.pitch,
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
      m.support.position.y -= reach * 0.21;
      m.support.position.z += reach * (m.short ? 0.035 : 0.17);
      m.support.rotation.x = reach * 0.9;
    }
    model.position.set(
      lerp(m.short ? 0.145 : 0.175, 0, m.aim) + Math.sin(L.bob) * 0.011 * bob + m.dx * 0.003 + inspect * (m.short ? -0.035 : 0.045) - slash * 0.23,
      lerp(m.short ? -0.137 : -0.166, -m.top - 0.016, m.aim) - Math.abs(Math.cos(L.bob)) * 0.012 * bob
        + Math.sin(t * 2.5) * 0.0025 - m.dy * 0.004 - m.land * 0.034 - tilt * 0.038 - draw * 0.26 + inspect * 0.108 + slash * 0.07,
      (m.short ? -0.282 : -0.244) + kick * 0.041 - inspect * (m.short ? 0.034 : 0.245) - slash * 0.11
    );
    model.rotation.set(
      kick * (m.short ? 0.155 : 0.081) + tilt * 0.28 - draw * 0.33 + m.land * 0.047 - m.dy * 0.009 + inspect * 0.08,
      (1 - m.aim) * 0.044 - m.dx * 0.011 + inspect * (1.01 + 0.18 * Math.sin(m.inspect * 3)) + slash * 0.6,
      -tilt * 0.83 + Math.sin(L.bob) * 0.025 * bob + draw * 0.43 + inspect * (0.18 + 0.24 * Math.sin(m.inspect * 4)) - slash * 0.96, 'YXZ'
    );
    if (m.blade) {
      m.swing = slash; m.inspectWeight = inspect; m.drawWeight = draw;
      model.position.set(.202 + .012*Math.sin(L.bob)*bob - .23*slash - .09*inspect + .003*m.dx,
        -.145 - .016*Math.cos(L.bob)*bob + .004*Math.sin(t*2.2) - .025*m.land - .21*draw + .12*slash + .108*inspect,
        -.301 - .02*Math.cos(L.bob)*bob - .085*slash - .064*inspect);
      model.rotation.set(.19 + .025*Math.sin(L.bob)*bob - .38*draw + .11*slash + .04*inspect,
        .97 - .01*m.dx + .042*Math.sin(L.bob)*bob + .75*slash + .41*inspect,
        -.22 + .035*Math.cos(L.bob)*bob + .45*draw - .84*slash + inspect*.84*Math.sin(m.inspect*3),'YXZ');
    }
    m.follow();
    L.kick = Math.max(0, L.kick - dt * (m.blade ? 4.1 : 8.6));
  }
  return { tone: id => finishes[id][2], pattern, finish, pose, animate, inspect, remove, visor };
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
  function bind(rig, group, held, menu, team, variant) {
    const V = THREE.Vector3;
    const head = wardrobe.helmet(team,variant,menu), body = wardrobe.jacket(team,variant,menu);
    group.add(body, head);
    const up = new V(0,1,0), axis = new V(), pole = new V(), elbow = new V(), goal = new V(), origin = new V();
    const inverse = new THREE.Matrix4();
    const joints = {};
    for (const name of ['Chest','Torso','Head','WristL','WristR','UpperLegL','UpperLegR','LowerLegL','LowerLegR','FootL','FootR'])
      joints[name] = { bone: rig.getObjectByName(name), p: new V() };
    function side(s, sign) {
      const thigh = wardrobe.limb('thigh',team,variant,menu), shin = wardrobe.limb('shin',team,variant,menu);
      const boot = wardrobe.limb('boot',team,variant,menu), upper = wardrobe.limb('upper',team,variant,menu);
      const lower = wardrobe.sleeve(team,variant,menu);
      group.add(thigh,shin,boot,upper,lower);
      const hip = joints['UpperLeg'+s].p, knee = joints['LowerLeg'+s].p, foot = joints['Foot'+s].p;
      const ankle = new V();
      return hand => {
        ankle.copy(foot); ankle.y += 0.075;
        wardrobe.span(thigh,knee,hip,0.42);
        wardrobe.span(shin,ankle,knee,0.405);
        boot.position.copy(foot);
        boot.quaternion.copy(body.quaternion);
        boot.rotateY(sign * 0.14);
        if (hand) {
          hand.updateMatrix();
          goal.copy(hand.userData.wrist).applyMatrix4(hand.matrix).applyMatrix4(hand.parent.matrix).applyMatrix4(held.matrix);
        } else goal.copy(joints['Wrist'+s].p);
        origin.set(sign*0.203,0.055,0).applyQuaternion(body.quaternion).add(body.position);
        axis.copy(goal).sub(origin);
        const d = axis.length();
        axis.normalize();
        pole.set(sign*0.74,-1,-0.43).applyQuaternion(body.quaternion);
        pole.addScaledVector(axis,-pole.dot(axis)).normalize();
        elbow.copy(origin).addScaledVector(axis,d/2).addScaledVector(pole,Math.sqrt(Math.max(0,0.30**2-d*d/4)));
        wardrobe.span(upper,origin,elbow);
        wardrobe.span(lower,goal,elbow);
      };
    }
    const left = side('L',1), right = side('R',-1);
    const freeHand = wardrobe.glove('right',team,menu);
    freeHand.scale.x = -1;
    group.add(freeHand);
    let elapsed = 0, recoil = 0;
    return (id, clip, pitch, hands, dt, fired) => {
      // Only the source bones are animated. Extract positions in the character's
      // local frame so world rotation and crouch scaling never affect the solve.
      group.updateWorldMatrix(true,false);
      rig.updateMatrixWorld(true);
      inverse.copy(group.matrixWorld).invert();
      for (const key in joints) {
        const {bone,p} = joints[key];
        p.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(inverse);
      }
      elapsed += dt;
      recoil = fired ? 1 : recoil*Math.exp(-dt*17);
      const tilt = THREE.MathUtils.clamp(pitch || 0,-0.69,0.69);
      const chest = joints.Chest.p;
      body.position.copy(chest);
      body.quaternion.setFromUnitVectors(up,axis.copy(chest).sub(joints.Torso.p).normalize());
      head.position.copy(joints.Head.p);
      head.quaternion.copy(body.quaternion);
      head.rotateX(menu ? -0.07 : -tilt * 0.7 - 0.1);
      if (menu) head.rotateY(-0.15 + 0.095*Math.sin(elapsed*1.35));
      if (id === 'knife' || clip === 'death') {
        held.position.copy(joints.WristR.p);
        if (clip !== 'death') { held.position.x -= 0.057; held.position.z += 0.125; }
        held.rotation.set(clip === 'knife' ? -0.38 : 0.43,0.17,0.19);
      } else {
        const small = WEAPONS[id].slot === 2;
        const breath = Math.sin(elapsed*2.35);
        held.position.copy(chest);
        held.position.x -= menu ? 0.152 : 0.095;
        held.position.y += (menu ? -0.099 : -0.003 + tilt*0.27) + breath*0.005 + recoil*0.015;
        held.position.z += (menu ? 0.277 : small ? 0.47 : 0.305) - recoil*0.042;
        held.rotation.set(menu ? 0.285 + breath*0.023 : -tilt - recoil*0.125,menu ? 1.135 : 0.13,menu ? -0.11 : 0,'YXZ');
      }
      held.updateMatrix();
      right(hands.right);
      freeHand.visible = !hands.left;
      if (freeHand.visible) {
        freeHand.position.copy(joints.WristL.p);
        freeHand.position.y -= 0.036;
        freeHand.rotation.set(-1.04,Math.PI,0);
      }
      left(hands.left);
    };
  }
  return { bind, shadow };
})();
