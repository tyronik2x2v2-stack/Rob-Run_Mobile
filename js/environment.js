'use strict';

// Shared maps stay on the GPU across level changes. UVs, not cloned textures,
// set the physical size of each surface.
const district = (() => {
  const finishes = ['plaster', 'stone', 'brick', 'paving', 'asphalt', 'concrete', 'corrugated', 'timber', 'shutter'];
  const relief = ['stone', 'plaster', 'paving', 'concrete', 'corrugated'];
  const textures = new Map();
  const materials = new Map();
  const directory = 'assets/fps/surfaces/';
  let dome, normalLoad;

  async function loadTextures(names) {
    const loader = new THREE.TextureLoader();
    await Promise.all(names.map(async (name) => {
      try {
        const texture = await loader.loadAsync(directory + name + '.jpg');
        if (!name.endsWith('-normal')) texture.encoding = THREE.sRGBEncoding;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
        textures.set(name, texture);
      } catch {
        // A missing surface uses the material tint until the next launch.
      }
    }));
  }

  async function quality() {
    if (SET.hq) {
      normalLoad = normalLoad || loadTextures(relief.map(name => name + '-normal'));
      await normalLoad;
    }
    for (const material of materials.values()) {
      material.normalMap = SET.hq ? textures.get(material.name + '-normal') || null : null;
      material.needsUpdate = true;
    }
  }

  async function loadSky() {
    if (!THREE.RGBELoader) return;
    try {
      const sky = await new THREE.RGBELoader().loadAsync(directory + 'daylight.hdr');
      // Filter decoded samples to avoid interpolating the RGBE exponent.
      const shader = new THREE.ShaderMaterial({
        uniforms: {
          sky: { value: sky }, tint: { value: new THREE.Color() },
          resolution: { value: new THREE.Vector2(sky.image.width, sky.image.height) }
        },
        side: THREE.BackSide, depthWrite: false,
        vertexShader: `
          varying vec3 direction;
          void main(){
            direction = position;
            vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
            gl_Position = p.xyww;
          }`,
        fragmentShader: `
          uniform sampler2D sky;
          uniform vec3 tint;
          uniform vec2 resolution;
          vec3 decodeSky(vec2 st) {
            vec4 rgbe = texture2D(sky, st / resolution);
            return rgbe.rgb * exp2(rgbe.a * 255. - 128.);
          }
          varying vec3 direction;
          void main(){
            vec3 dir = normalize(direction);
            vec2 uv = vec2(atan(dir.z, dir.x) / 6.2831853 + .5, asin(dir.y) / 3.141593 + .5);
            vec2 st = uv * resolution - .5;
            vec2 base = floor(st) + .5;
            vec2 f = fract(st);
            vec3 light = mix(mix(decodeSky(base), decodeSky(base + vec2(1.,0.)), f.x),
              mix(decodeSky(base + vec2(0.,1.)), decodeSky(base + vec2(1.)), f.x), f.y);
            vec3 color = pow(light / (.8 + light), vec3(.55)) * tint;
            gl_FragColor = vec4(mix(vec3(.92,.9,.83), color, smoothstep(-.05,.23,dir.y)), 1.);
          }`
      });
      dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), shader);
      dome.frustumCulled = false;
      dome.renderOrder = -10;
      scene.add(dome);
    } catch { /* The map also has a flat sky fallback. */ }
  }

  function surface(name, tint = 0xffffff) {
    const key = name + ':' + tint;
    if (materials.has(key)) return materials.get(key);
    const material = new THREE.MeshStandardMaterial({
      name, color: new THREE.Color(tint).convertSRGBToLinear(),
      map: textures.get(name) || null,
      roughness: name === 'corrugated' ? 0.62 : 0.93,
      normalScale: new THREE.Vector2(0.52, 0.52),
      normalMap: SET.hq ? textures.get(name + '-normal') || null : null
    });
    if (name === 'corrugated' && material.map) {
      // The reference sheet is painted red. Use its strongest channel for
      // surface variation so each container keeps the map designer's tint.
      material.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
          'diffuseColor.rgb *= vec3(0.13 + texture2D(map, vUv).r * 1.08);');
      };
    }
    material.userData.shared = true;
    materials.set(key, material);
    return material;
  }

  function tile(mesh, metres) {
    const { uv, position, normal } = mesh.geometry.attributes;
    for (let i = 0; i < uv.count; i++) {
      const nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i);
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const u = nx ? -nx * z : (nz || 1) * x;
      uv.setXY(i, u / metres, (ny ? -ny * z : y) / metres);
    }
    return mesh;
  }

  function light(theme) {
    const port = theme.deco === 'port';
    const town = theme.deco === 'town';
    const tower = theme.deco === 'tower';
    const metro = theme.deco === 'metro';
    scene.background = new THREE.Color(theme.sky).convertSRGBToLinear();
    scene.fog = new THREE.FogExp2(new THREE.Color(theme.fog).convertSRGBToLinear(),
      port ? 0.0095 : metro ? 0.013 : 0.008);
    if (dome) dome.material.uniforms.tint.value.setHex(port ? 0xe9f3ff : metro ? 0x2a3242 : 0xfffaff);
    if (metro) {
      sun.position.set(24, 40, -20);
      sun.color.setHex(0xdfe8ff);
      sun.intensity = 1.25;
    } else {
      sun.position.set(town ? -47 : 40, tower ? 46 : port ? 44 : 52, town ? -26 : -38);
      sun.color.setHex(port ? 0xfff1de : metro ? 0xdfe8ff : 0xffe6c6);
      sun.intensity = port ? 2.45 : 2.8;
    }
    renderer.shadowMap.needsUpdate = true;
  }

  function contactShadows(map, root) {
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    const ctx = c.getContext('2d');
    const extent = Math.max(map.w, map.d) * 2 + 8;
    const unit = c.width / extent;
    const blocks = map.walls.map(([a, b, d, e]) => [a, d, b - a, e - d]);
    for (const [, x, z, w, d] of map.props) blocks.push([x - w / 2, z - d / 2, w, d]);
    ctx.translate(512, 512);
    ctx.scale(unit, unit);
    ctx.fillStyle = '#141627';
    for (const [radius, opacity] of [[1.1, 0.36], [0.26, 0.65]]) {
      ctx.shadowBlur = unit * radius;
      ctx.shadowColor = 'rgba(10,14,24,' + opacity + ')';
      for (const block of blocks) ctx.fillRect(...block);
    }
    const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(extent, extent), mat);
    plane.position.y = 0.019;
    plane.rotation.x = -Math.PI / 2;
    plane.renderOrder = -1;
    root.add(plane);
  }

  function addDetails(map, root) {
    const town = map.theme.deco === 'town';
    const port = map.theme.deco === 'port';
    const tower = map.theme.deco === 'tower';
    const metro = map.theme.deco === 'metro';
    const steel = 0x36434c, dark = 0x18202a, trim = town ? 0xeee0ba : 0x9aa3a3;
    const unit = new THREE.BoxGeometry();
    const cubes = [];
    function piece(x, y, z, w, h, d, color) {
      cubes.push({ x, y, z, w, h, d, color });
    }
    const faces = (x0, x1, z0, z1) => [
      [x0, z1, 1, 0, x1 - x0], [x1, z0, -1, 0, x1 - x0],
      [x1, z1, 0, -1, z1 - z0], [x0, z0, 0, 1, z1 - z0]
    ];
    for (const [index, wall] of map.walls.entries()) {
      const [x0, x1, z0, z1, height, kind] = wall;
      for (const [x, z, dx, dz, span] of faces(x0, x1, z0, z1)) {
        const nx = -dz, nz = dx;
        function detail(u, y, width, h, depth, color, offset = 0) {
          const dist = offset + depth / 2;
          piece(x + dx * u + nx * dist, y, z + dz * u + nz * dist,
            dx ? width : depth, h, dx ? depth : width, color);
        }
        if (kind === 'container') {
          for (let i = 0; i < height; i += 2.6) {
            for (const at of [0.08, span - 0.08]) detail(at, i + 1.3, 0.16, 2.58, 0.035, steel);
            if (span < 3) {
              for (const p of [0.24, 0.76]) detail(span * p, i + 1.3, 0.055, 2.34, 0.075, 0xa2adb2);
              detail(span / 2, i + 1.3, 0.05, 2.56, 0.045, dark);
            } else {
              detail(0.64, i + 2.08, 0.68, 0.25, 0.036, 0xf0dec0);
              detail(0.64, i + 1.85, 0.68, 0.68, 0.036, 0xe19535);
            }
          }
          continue;
        }
        if (span < 3) continue;
        const mid = span / 2;
        const baseColor = town ? 0x956650 : port ? 0x365466 : 0x9e5737;
        detail(mid, 0.16, span, 0.32, 0.09, steel);
        detail(mid, 0.40, span, 0.12, 0.04, baseColor);
        if (height < 3.4) continue;
        if (!town && kind === 'metal_wall') {
          for (let u = 0.15; u < span; u += 3) detail(u, height / 2, 0.14, height, 0.11, steel);
          detail(mid, height - 0.22, span, 0.18, 0.09, 0xce762e);
          continue;
        }
        const bays = Math.max(1, Math.floor(span / (town ? 4 : 5.2)));
        const interval = span / bays;
        const door = Math.floor(bays / 2);
        for (let i = 0; i < bays; i++) {
          const u = interval * (i + 0.5);
          const isGate = i === door && span > 8 && height > 4;
          if (!town) {
            detail(i * interval + 0.11, height / 2, 0.22, height, 0.14, 0x726958);
            detail(i * interval + 0.11, 0.65, 0.27, 1.3, 0.18, baseColor);
          }
          if (height >= 5.3) {
            const wy = height - 1.65;
            const ww = town ? 1.05 : interval * 0.74;
            detail(u, wy, ww + 0.2, 1.43, 0.055, dark);
            const count = town ? 2 : 5;
            for (let j = 0; j < count; j++) {
              const glass = [0x345360, 0x426576, 0x64818b, 0x304350][(i + j + index) % 4];
              detail(u + ((j + 0.5) / count - 0.5) * ww, wy, ww / count - 0.065, 1.19, 0.02, glass, 0.055);
            }
            detail(u, wy + 0.22, ww, 0.055, 0.10, steel);
            detail(u, wy - 0.74, ww + 0.34, 0.12, 0.24, trim);
            detail(u, wy + 0.75, ww + 0.32, 0.10, 0.22, trim);
            if (town) {
              for (const side of [-1, 1]) {
                const shutter = [0x39716f, 0x3a5875, 0x925842][index % 3];
                detail(u + side * 0.86, wy, 0.48, 1.38, 0.12, shutter);
                for (const dy of [-0.45, 0.45]) detail(u + side * 0.86, wy + dy, 0.48, 0.06, 0.15, steel);
              }
            }
          }
          // Recessed vents, conduit, lamps and awnings break up repeating bays.
          if (!isGate && !town && height > 4 && (index + i) % 3 === 0) {
            detail(u,2.4,1.42,0.91,0.11,trim);
            detail(u,2.4,1.28,0.77,0.14,dark);
            for (let n=0;n<6;n++) detail(u,2.1+n*0.12,1.27,0.062,0.19,steel);
            detail(u-0.42,1.1,0.054,2.2,0.087,steel);
            detail(u-0.42,1.21,0.37,0.5,0.15,trim);
            detail(u-0.42,1.29,0.19,0.089,0.16,0xd18d34);
          }
          if (town && isGate) {
            for (let n=-3;n<=3;n++) {
              const cloth = n % 2 ? 0xf0cd91 : index % 2 ? 0x206b77 : 0xb54e38;
              detail(u+n*0.35,2.98,0.351,0.09,0.88,cloth);
              detail(u+n*0.35,2.87,0.351,0.19,0.06,cloth,0.82);
            }
          }
          if (!town && height > 5.3 && (index+i)%4 === 1) {
            detail(u,height+0.5,2.61,0.7,1.04,steel,-1.23);
            detail(u,height+0.88,2.77,0.1,1.14,trim,-1.27);
            for (let j=-3;j<=3;j++) detail(u+j*0.31,height+0.5,0.18,0.45,0.07,dark,-0.22);
          }
          if (isGate) {
            const width = town ? 1.6 : 3.45;
            const h = town ? 2.55 : 3.2;
            detail(u, h / 2, width + 0.25, h + 0.14, 0.12, dark);
            const doorMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, h),
              surface(town ? 'timber' : 'shutter', town ? 0x9c7658 : 0xd5e1e0));
            doorMesh.position.set(x + dx * u + nx * 0.135, h / 2, z + dz * u + nz * 0.135);
            doorMesh.rotation.y = Math.atan2(nx, nz);
            doorMesh.receiveShadow = true;
            root.add(doorMesh);
            detail(u, h + 0.12, width + 0.5, 0.16, 0.34, steel);
            detail(u, h + 0.29, 0.94, 0.14, 0.18, 0xffebba);
          }
        }
        if (span > 5) {
          detail(0.49, height / 2, 0.11, height, 0.13, steel);
          for (let y = 0.6; y < height; y += 1.6) detail(0.49, y, 0.16, 0.08, 0.16, trim);
        }
      }
    }
    // Reinforced cargo in the playable lanes. All edge pieces share the
    // building instance buffer, regardless of how many boxes are on the map.
    for (const [key, x, z, w, d, h] of map.props) {
      if (key === 'barrel') continue;
      const frame = town ? 0x594734 : 0x394751;
      const edge = Math.min(0.095, w * 0.06, d * 0.06);
      for (const sign of [-1, 1]) {
        for (const other of [-1, 1]) {
          piece(x + sign * (w - edge) / 2, h / 2, z + other * (d - edge) / 2,
            edge + 0.035, h + 0.02, edge + 0.035, frame);
        }
        const y = sign < 0 ? 0.06 : h - 0.045;
        piece(x, y, z, w + 0.024, 0.105, d + 0.024, frame);
        for (const band of [-0.29, 0.29]) {
          piece(x + w * band, h / 2, z + sign * d / 2, 0.045, h, 0.026, trim);
          piece(x + sign * w / 2, h / 2, z + d * band, 0.026, h, 0.045, trim);
        }
        piece(x, h * 0.65, z + sign * (d / 2 + 0.012), w * 0.29, h * 0.19, 0.02, 0xe9dfbd);
        piece(x, h * 0.62, z + sign * (d / 2 + 0.026), w * 0.19, h * 0.055, 0.012, dark);
        piece(x + sign * (w / 2 + 0.012), h * 0.73, z, 0.02, 0.15, d * 0.32, 0xf3a029);
      }
    }
    // Painted lane markers and overhead utility lines never change collision bounds.
    if (!town && !metro && !tower) {
      for (const side of [-1, 1]) {
        for (const z of [-1, 1]) {
          const x = side * (port ? 33 : 31);
          piece(x, 0.016, z * 10, 0.12, 0.003, 14, 0xe5a44b);
          piece(x + side * 2, 0.016, z * 3, 4, 0.003, 0.12, 0xe5a44b);
        }
      }
    }
    if (tower) {
      // Красные маячки на углах технического блока и мачты антенны
      const beacon = new THREE.MeshBasicMaterial({ color: 0xff5a3c });
      for (const [bx, bz] of [[-6, -4.5], [6, -4.5], [-6, 4.5], [6, 4.5]]) {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 3.2, 6), new THREE.MeshLambertMaterial({ color: 0x2b3138 }));
        mast.position.set(bx, 10.6, bz);
        root.add(mast);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), beacon);
        lamp.position.set(bx, 12.3, bz);
        root.add(lamp);
      }
    }
    if (metro) {
      // Потолочные светильники над платформой
      const lampMat = new THREE.MeshBasicMaterial({ color: 0xf2f6ff });
      const caseMat = new THREE.MeshLambertMaterial({ color: 0x2c333b });
      for (const lx of [-15.5, -4, 4, 15.5]) for (const lz of [-10.5, 10.5]) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.14, 0.5), lampMat);
        lamp.position.set(lx, 5.6, lz);
        const housing = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.22, 0.8), caseMat);
        housing.position.set(lx, 5.78, lz);
        root.add(lamp, housing);
      }
      const cable = new THREE.MeshBasicMaterial({ color: 0x171c23 });
      for (const cx of [-15, 15]) {
        const path = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(cx, 5.4, -map.d / 2), new THREE.Vector3(cx + 0.6, 4.2, 0),
          new THREE.Vector3(cx, 5.4, map.d / 2));
        root.add(new THREE.Mesh(new THREE.TubeGeometry(path, 20, 0.03, 4), cable));
      }
    } else if (!town) {
      const cable = new THREE.MeshBasicMaterial({ color: 0x171c23 });
      for (const x of [-23, 12]) {
        for (const shift of [0, 0.4]) {
          const path = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(x, 7.8, -map.d), new THREE.Vector3(x + shift, 2.3 + shift * 3, 0),
            new THREE.Vector3(x + 0.5, 7.8, map.d));
          root.add(new THREE.Mesh(new THREE.TubeGeometry(path, 24, 0.031, 4), cable));
        }
      }
    }
    const mesh = new THREE.InstancedMesh(unit, new THREE.MeshLambertMaterial(), cubes.length);
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    cubes.forEach((p, i) => {
      mesh.setMatrixAt(i, matrix.makeScale(p.w, p.h, p.d).setPosition(p.x, p.y, p.z));
      mesh.setColorAt(i, color.setHex(p.color).convertSRGBToLinear());
    });
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    contactShadows(map, root);
  }

  return { load: () => Promise.all([loadTextures(finishes), loadSky()]), surface, tile, light, quality, addDetails };
})();
