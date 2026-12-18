'use strict';

// Meshes in metres. Bake the cloth folds, seams, panels and fittings into one
// indexed geometry per moving part. Instances only animate the joint frames.
const wardrobe = (() => {
  const V = THREE.Vector3, up = new V(0, 1, 0), tmp = new V();
  const cache = new Map(), surfaces = new Map();
  const black = 0x121921, rubber = 0x222c36, graphite = 0x36434f, edge = 0x596573;
  const silver = 0xb2c1c7;
  const colors = {
    ct: [
      [0x344863, 0x203046, 0x4a6179, 0x58dcff, 0x175585],
      [0x233349, 0x151f32, 0x394251, 0x95f6ff, 0x456eef],
      [0x8c8672, 0x393e43, 0x6a726c, 0x9fe5ff, 0x297ea0],
      [0xb9c5d2, 0x6b7683, 0x3c4654, 0xaef4ff, 0x2c86b8]
    ],
    t: [
      [0x8d4932, 0x332929, 0x624337, 0xffc56a, 0xda5320],
      [0x42343b, 0x211e26, 0x503839, 0xff8152, 0xb82d22],
      [0xb34b22, 0x302a2b, 0x6e5143, 0xffdc83, 0xef722e],
      [0x2f4a33, 0x1f2d22, 0x55684a, 0xc9ff8a, 0x7d9c3f]
    ]
  };
  function material(type) {
    if (surfaces.has(type)) return surfaces.get(type);
    const cloth = type === 'cloth';
    const options = { vertexColors: true, roughness: cloth ? 0.88 : 0.52, metalness: cloth ? 0.03 : 0.24 };
    if (cloth) {
      const px = new Uint8Array(64 * 64 * 4);
      for (let i = 0; i < px.length / 4; i++) {
        const x = i % 64, y = i >> 6;
        const v = 229 + ((x + y) % 4 < 2 ? 18 : -16) - ((x * 67 ^ y * 103) % 23);
        px.set([v, v, v, 255], i * 4);
      }
      const map = new THREE.DataTexture(px, 64, 64, THREE.RGBAFormat);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.generateMipmaps = map.needsUpdate = true;
      map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter;
      options.map = map;
    }
    const mat = type === 'visor' ? equipment.visor() : new THREE.MeshStandardMaterial(options);
    mat.userData.shared = true;
    surfaces.set(type, mat);
    return mat;
  }
  // Loft rounded cross sections along a local Y axis. Rows are
  // [height, half width, half depth, x offset, z offset, brightness].
  function sculpt(key, type, draw, detail = true) {
    const name = key + '/' + detail;
    if (!cache.has(name)) {
      const xyz = [], rgb = [], uv = [], faces = [];
      const pt = new V(), color = new THREE.Color();
      const curve = (x, e) => Math.sign(x) * Math.pow(Math.abs(x), e);
      function loft(hex, rows, power = 0.88, segments = 16, rotation, origin, arc = Math.PI) {
        const n = detail ? segments : Math.max(6, Math.floor(segments / 4) * 2);
        const closed = arc === Math.PI, step = closed ? n : n + 1;
        const base = xyz.length / 3;
        color.setHex(hex).convertSRGBToLinear();
        for (let i = 0; i < rows.length; i++) {
          const [y, w, d, x = 0, z = 0, shade = 1] = rows[i];
          for (let j = 0; j < step; j++) {
            const a = (2 * j / n - 1) * arc;
            pt.set(x + w * curve(Math.sin(a), power), y, z + d * curve(Math.cos(a), power));
            if (rotation) pt.applyQuaternion(rotation);
            if (origin) pt.add(origin);
            xyz.push(pt.x, pt.y, pt.z);
            rgb.push(color.r * shade, color.g * shade, color.b * shade);
            uv.push(j * 3 / n, y * 8);
            if (i > 0 && j < n) {
              const lo = base + (i - 1) * step + j;
              const next = lo + (j + 1 === step ? 1 - step : 1);
              faces.push(lo, next, lo + step, next, next + step, lo + step);
            }
          }
        }
        if (closed) {
          const top = base + step * (rows.length - 1);
          for (let i = 1; i < n - 1; i++) faces.push(base, base + i + 1, base + i, top, top + i, top + i + 1);
        }
      }
      function pad(hex, x, y, z, width, height, depth, angle = 0, round = 0.38) {
        const h = height / 2, w = width / 2, d = depth / 2;
        const b = Math.min(0.006, h * 0.42, d * 0.36, w * 0.36);
        const q = angle ? new THREE.Quaternion().setFromAxisAngle(new V(0, 0, 1), angle) : null;
        loft(hex, [[-h,w-b,d-b,0,0,0.52], [-h+b,w,d], [h-b,w,d], [h,w-b,d-b,0,0,1.22]],
          round, 12, q, new V(x,y,z));
      }
      function link(hex, from, to, w, d = w) {
        const p = new V(...from), axis = new V(...to).sub(p);
        const h = axis.length(), q = new THREE.Quaternion().setFromUnitVectors(up, axis.normalize());
        loft(hex, [[-w*0.41,w*0.6,d*0.6], [0,w,d], [h,w,d], [h+w*0.41,w*0.6,d*0.6]],
          0.85, 10, q, p);
      }
      draw({ loft, pad, link });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(faces); g.computeVertexNormals();
      g.userData.shared = true;
      cache.set(name, g);
    }
    const mesh = new THREE.Mesh(cache.get(name), material(type));
    mesh.name = key;
    return mesh;
  }

  // Model-space contact points on each original mesh, normalised along X.
  // Both camera rigs use this table, including their different model scales.
  const mounts = {
    p9:     [0.83, -0.105, null, null, 0.31],
    grom:   [0.83, -0.117, null, null, 0.34],
    magnum: [0.90, -0.118, null, null, 0.235],
    hornet: [0.56, -0.045, 0.24, 0.079, 0.211],
    pulse:  [0.56, -0.045, 0.24, 0.079, 0.211],
    ram:    [0.734, -0.009, 0.35, -0.012, 0.080],
    storm:  [0.925, -0.072, 0.48, 0.067, 0.208],
    falcon: [0.69, -0.035, 0.36, 0.063, 0.16],
    hawk:   [0.75, -0.018, 0.47, 0.011, 0.096],
    knife:  [0, 0, null, null, 0]
  };
  function glove(kind, team, detail) {
    const accent = colors[team][0][4];
    const hand = sculpt('glove/' + kind + team, 'cloth', ({loft, pad, link}) => {
      if (kind === 'right') {
        loft(graphite, [[-0.049,0.015,0.033,0.021,0.013],[-0.037,0.026,0.045,0.022,0.012],
          [0.018,0.024,0.052,0.023,0.007],[0.036,0.016,0.04,0.022,0.01]], 0.78);
        pad(rubber, 0.042, -0.006, 0.01, 0.018, 0.069, 0.084);
        for (let i = 0; i < 4; i++) {
          const y = 0.026 - i * 0.021, z = -0.035 + i * 0.004;
          link(graphite,[0.037,y,z+0.016],[0.02,y,z-0.006],0.012);
          link(graphite,[0.02,y,z-0.006],[-0.015,y,z-0.004],0.011);
          link(rubber,[-0.015,y,z-0.004],[-0.027,y,z+0.016],0.0105);
          if (detail) pad(black,0.04,y,z+0.012,0.014,0.016,0.022);
        }
        link(graphite,[0.018,0.012,0.041],[-0.028,0.022,0.027],0.018);
        link(edge,[-0.028,0.022,0.027],[-0.03,0.023,-0.01],0.014);
      } else {
        const close = kind === 'close', width = close ? 0.043 : 0.025;
        const y = close ? -0.019 : -0.009;
        loft(graphite, [[y-0.045,0.016,0.027,-width,0.018],[y-0.031,0.028,0.047,-width,0.008],
          [y+0.007,0.021,0.048,-width-0.008,0],[y+0.024,0.013,0.04,-width-0.009,0]]);
        for (let i = 0; i < 4; i++) {
          const z = -0.039 + i * 0.021, l = y - 0.009 - i * 0.002;
          link(graphite,[-width-0.003,l,z],[0.012,l-0.001,z],0.012);
          link(rubber,[0.012,l,z],[width+0.012,l+0.019,z],0.0114);
          link(graphite,[width+0.012,l+0.019,z],[width+0.013,l+0.044,z],0.0105);
          if (detail) pad(black,-width-0.023,l+0.009,z,0.009,0.029,0.016);
        }
        link(graphite,[-width-0.002,y-0.008,0.041],[-width-0.011,y+0.038,0.013],0.018);
        link(graphite,[-width-0.011,y+0.038,0.013],[-width-0.009,y+0.044,-0.029],0.015);
        link(rubber,[-width-0.009,y+0.044,-0.029],[-width-0.005,y+0.038,-0.048],0.013);
        if (detail) {
          link(black,[-width-0.024,y+0.035,0.013],[-width-0.022,y+0.04,-0.022],0.004);
          pad(accent,-width-0.03,y+0.018,0.021,0.004,0.006,0.018);
        }
      }
    }, detail);
    const wrist = kind === 'right' ? new V(0.025, -0.009, 0.053) :
      kind === 'close' ? new V(-0.049,-0.044,0.038) : new V(-0.045,-0.032,0.043);
    hand.userData.wrist = wrist;
    return hand;
  }
  // Dedicated view poses. The relaxed hand has its own camera-space frame.
  function bladeHand(team, open, detail) {
    const stripe = colors[team][0][4];
    const hand = sculpt('bladeHand/'+team+open,'cloth',({pad,link,loft})=>{
      if(open){
        loft(graphite,[[-.032,.03,.044,0,0],[-.016,.046,.054],[.013,.045,.054],[.026,.03,.044]],.67);
        pad(rubber,0,.019,.004,.076,.019,.074);
        pad(black,0,.029,.012,.055,.006,.029);
        for(let i=0;i<3;i++) pad(stripe,.012*i-.012,.033,.012,.006,.003,.018,.1);
        for(let i=0;i<4;i++){
          const x=.032-i*.021, y=.004-i*.003, z=-.047;
          const depth=[.051,.055,.046,.036][i];
          const a=[x,y,z], b=[x*1.22,y+.008, z-depth*.73], c=[x*1.31,y-.003-i*.003,z-depth*1.23];
          link(graphite,a,b,.012); link(graphite,b,c,.011);
          link(rubber,c,[x*1.31,c[1]-.018,c[2]-.009],.010);
          pad(black,x,.018,z+.008,.017,.014,.026);
        }
        link(graphite,[.024,-.009,.025],[.063,-.021,-.009],.019);
        link(graphite,[.063,-.021,-.009],[.074,-.019,-.041],.015);
        link(rubber,[.074,-.019,-.041],[.072,-.013,-.058],.013);
      }else{
        loft(graphite,[[-.035,.014,.034,.029,.014],[-.017,.027,.052,.028,.009],
          [.017,.032,.057,.024,.004],[.036,.032,.049,.012,.006],[.046,.023,.039,.009,.009]],.74);
        pad(rubber,.04,.019,.009,.034,.043,.081,-.54);
        for(let i=0;i<4;i++){
          const z=-.035+i*.023, y=-.02+.002*i;
          link(graphite,[.039,.003,z],[.025,y-.013,z],.013);
          link(graphite,[.025,y-.013,z],[-.01,y-.019,z],.012);
          link(rubber,[-.01,y-.019,z],[-.026,y-.002,z],.0115);
          link(graphite,[-.026,y-.002,z],[-.026,y+.021,z],.0105);
          pad(black,.049,.002,z,.017,.027,.019,-.25);
        }
        link(graphite,[.017,.012,.046],[-.016,.021,.029],.024);
        link(graphite,[-.016,.021,.029],[-.03,.024,-.008],.018);
        link(rubber,[-.03,.024,-.008],[-.026,.018,-.037],.016);
        link(edge,[-.036,.034,.014],[-.042,.029,-.014],.004);
        pad(black,.011,.044,.008,.035,.008,.054);
        pad(stripe,.011,.049,-.003,.024,.003,.007);
      }
    },detail);
    hand.userData.wrist=open?new V(0,-.006,.044):new V(.034,.009,.047);
    return hand;
  }
  function grip(wid, len, team, detail) {
    const [main, y, second, base, height] = mounts[wid === 'ak' ? 'storm' : wid === 'awp' ? 'hawk' : wid];
    const root = new THREE.Group();
    const right = wid === 'knife' ? bladeHand(team,false,detail) : glove('right',team,detail);
    root.add(right);
    const left = wid === 'knife' ? null : glove(second ? 'cup' : 'close',team,detail);
    if (left) {
      root.add(left);
      left.position.set(0, second ? (base - y) * len - 0.002 : -0.017, second ? (second - main) * len : -0.018);
    }
    return {root, right, left, main, y, height};
  }
  // Segment origin at wrist. Its other end follows the moving elbow.
  function sleeve(team, variant, detail) {
    const [cloth, base, armor, light, tint] = colors[team][variant];
    return sculpt('forearm/' + team + variant,'cloth',({loft, pad}) => {
      loft(cloth, [[0.033,0.039,0.039],[0.065,0.05,0.049],[0.09,0.064,0.061],[0.11,0.056,0.059,0,0,0.49],
        [0.144,0.072,0.065,0.004],[0.17,0.065,0.063,0,0,0.6],[0.205,0.075,0.069,-0.003],
        [0.235,0.069,0.071],[0.257,0.074,0.068],[0.288,0.067,0.065],[0.336,0.047,0.049],[0.35,0.02,0.02]]);
      loft(rubber,[[-0.026,0.032,0.035],[-0.008,0.046,0.044],[0.051,0.049,0.047],[0.08,0.05,0.05]]);
      const bands = [[0.014,0.05,0.033,black],[0.044,0.052,0.021,graphite],[0.063,0.053,0.01,base],[0.123,0.068,0.021,base]];
      if (detail) bands.push([0.03,0.052,0.004,tint],[0.104,0.063,0.005,armor],[0.135,0.07,0.004,black]);
      for (const [y,r,d,c] of bands)
        loft(c, [[y-d/2,r-0.003,r-0.003],[y-d*0.39,r,r],[y+d*0.39,r,r],[y+d/2,r-0.003,r-0.003]],0.94,24);
      if (detail) {
        for (const s of [-1,1]) {
          pad(black,s*0.05,0.026,0,0.016,0.047,0.052);
          pad(armor,s*0.058,0.026,0,0.007,0.037,0.041);
          pad(rubber,s*0.062,0.026,0,0.003,0.028,0.033);
          for (let j=0;j<3;j++) pad(j === 2 ? light : tint,s*0.064,0.026,0.008*(j-1),0.002,0.017,0.004);
          pad(base, s*0.066,0.211,0.004,0.018,0.117,0.082);
          pad(armor, s*0.075,0.211,0.004,0.009,0.092,0.061);
        }
      }
    },detail);
  }
  function span(mesh, a, b, length = 0.3) {
    tmp.copy(b).sub(a);
    mesh.position.copy(a);
    mesh.scale.y = tmp.length() / length;
    mesh.quaternion.setFromUnitVectors(up, tmp.normalize());
  }
  function helmet(team, variant, detail) {
    const [cloth, base, armor, light, tint] = colors[team][variant];
    const hood = team === 't' && variant !== 0;
    const scout = variant === 1;
    const mesh = sculpt('head/' + team + variant, 'shell', ({loft, pad, link}) => {
      // Balaclava, helmet liner, brow, wrapped lens gasket.
      loft(black,[[-0.105,0.068,0.069],[-0.028,0.076,0.076],[0.012,0.092,0.108],
        [0.108,0.104,0.117],[0.181,0.086,0.091],[0.2,0.035,0.055]]);
      if (hood) {
        loft(cloth,[[-0.089,0.161,0.13,0,-0.05],[-0.045,0.137,0.115,0,-0.046],
          [0.124,0.14,0.143,0,-0.033],[0.197,0.139,0.172,0,-0.01],[0.245,0.101,0.139],[0.269,0.037,0.067]]);
      }
      loft(hood ? base : armor, [[0.101,0.118,0.137],[0.117,0.132,0.156],[0.158,0.132,0.15],
        [0.211,0.111,0.131],[0.237,0.081,0.096],[0.25,0.037,0.051],[0.251,0.008,0.01]],0.88,24);
      loft(black,[[0.103,0.125,0.144],[0.11,0.135,0.165],[0.123,0.135,0.164],[0.13,0.13,0.149]],0.75,24);
      loft(rubber,[[0.029,0.099,0.127],[0.05,0.121,0.15],[0.108,0.124,0.155],[0.119,0.111,0.147]],0.78,24);
      loft(hood ? tint : base,[[0.122,0.136,0.159],[0.133,0.136,0.157],[0.139,0.13,0.15]],0.84,24);
      // Cheek guards, respirator grille and protective ear cups.
      loft(base,[[-0.055,0.062,0.08,0,0.042],[-0.033,0.083,0.096,0,0.044],
        [0.025,0.101,0.1,0,0.043],[0.053,0.049,0.068,0,0.077]],0.74);
      pad(black,0,0.001,0.141,0.073,0.081,0.03,0,0.65);
      for (let i=0;i<4;i++) pad(i === 3 ? tint : graphite,0,-0.02+i*0.014,0.157,0.045-i*0.003,0.006,0.006);
      for (const side of [-1,1]) {
        pad(black,side*0.119,0.055,-0.002,0.05,0.134,0.103,0,0.8);
        pad(armor,side*0.138,0.053,0,0.032,0.108,0.092,0,0.7);
        pad(base,side*0.155,0.053,0,0.009,0.066,0.053);
        pad(armor,side*0.066,-0.003,0.109,0.054,0.061,0.052,-side*0.49,0.66);
        pad(black,side*0.066,-0.004,0.134,0.039,0.04,0.016,-side*0.49,0.8);
        if (detail) {
          pad(tint,side*0.16,0.051,0,0.006,0.016,0.037);
          for (let j=-1;j<=1;j++) pad(edge,side*0.066+j*0.008,-0.003,0.142,0.003,0.021,0.006,-side*0.49);
          link(black,[side*0.146,0.086,-0.018],[side*0.116,0.185,0],0.008);
          pad(black,side*0.114,0.154,0.061,0.026,0.035,0.09);
        }
      }
      // Team silhouettes baked into the existing head mesh.
      if (team === 'ct') {
        link(graphite,[-0.149,0.038,0.015],[-0.129,-0.024,0.125],0.006);
        link(graphite,[-0.129,-0.024,0.125],[-0.056,-0.034,0.164],0.006);
        pad(black,-0.044,-0.034,0.165,0.05,0.026,0.027,0.12,0.85);
        pad(light,-0.044,-0.034,0.179,0.022,0.005,0.003);
      } else {
        for (const side of [-1,1]) {
          pad(rubber,side*0.081,-0.024,0.14,0.077,0.078,0.051,0,0.97);
          pad(tint,side*0.081,-0.024,0.166,0.066,0.067,0.009,0,0.97);
          pad(black,side*0.081,-0.024,0.171,0.052,0.053,0.008,0,0.97);
          if (detail) for (let j=-1;j<=1;j++)
            pad(edge,side*0.081,-0.024+j*0.011,0.176,0.042,0.005,0.004);
        }
      }
      if (!hood) {
        pad(base,0,0.168,0.139,0.089,0.077,0.036);
        pad(black,0,0.171,0.16,0.063,0.05,0.016);
        pad(armor,0,0.176,0.17,0.037,0.032,0.012);
        pad(light,0,0.17,0.178,0.018,0.005,0.003);
      }
      if (scout) {
        pad(black,0,0.16,0.16,0.153,0.056,0.049);
        for (const side of [-1,1]) {
          pad(armor,0.043*side,0.166,0.173,0.066,0.069,0.107,0,0.96);
          pad(black,0.043*side,0.166,0.225,0.054,0.055,0.014,0,0.99);
          pad(tint,0.043*side,0.166,0.231,0.034,0.034,0.006,0,0.99);
        }
      } else if (variant === 2) {
        pad(base,0,0.133,0.157,0.232,0.023,0.087);
        pad(tint,0,0.134,0.199,0.144,0.008,0.005);
      }
    },detail);
    mesh.add(sculpt('visor','visor',({loft}) => {
      loft(0xffffff,[[0.039,0.105,0.139],[0.048,0.115,0.151],[0.072,0.123,0.16],
        [0.101,0.125,0.16],[0.112,0.12,0.155]],0.77,32,null,null,1.31);
    },detail));
    return mesh;
  }
  function jacket(team, variant, detail) {
    const [cloth, base, armor, light, tint] = colors[team][variant];
    return sculpt('jacket/' + team + variant, 'cloth', ({loft, pad, link}) => {
      loft(cloth,[[-0.417,0.174,0.13],[-0.357,0.179,0.132],[-0.312,0.159,0.124],[-0.266,0.165,0.121],
        [-0.172,0.169,0.132],[-0.041,0.205,0.145],[0.062,0.224,0.135],[0.115,0.197,0.107],[0.141,0.085,0.084]]);
      loft(base,[[-0.26,0.166,0.14],[-0.24,0.188,0.147],[-0.099,0.192,0.16],[-0.02,0.188,0.165],[0.071,0.153,0.144]],0.5);
      loft(armor,[[-0.329,0.175,0.138],[-0.313,0.189,0.153],[-0.269,0.19,0.153],[-0.259,0.174,0.137]],0.55);
      loft(variant === 2 ? tint : base,[[0.068,0.123,0.128],[0.109,0.16,0.149],[0.151,0.14,0.13],[0.173,0.116,0.121]]);
      pad(black,0,-0.296,0.147,0.091,0.058,0.025);
      pad(edge,0,-0.296,0.157,0.063,0.039,0.013);
      pad(black,0,-0.296,0.165,0.046,0.021,0.006);
      pad(armor,0,-0.051,0.149,0.23,0.172,0.054);
      pad(black,0,-0.011,0.18,0.135,0.051,0.008);
      for (let i = 0; i < 3; i++) pad(i === 0 ? light : tint,-0.035+i*0.03,-0.01,0.184,0.019,0.031,0.005,-0.43);
      for (const s of [-1,1]) {
        pad(base,s*0.133,0.035,0.118,0.07,0.209,0.053,s*0.185);
        pad(armor,s*0.13,0.05,0.145,0.051,0.157,0.021,s*0.185);
        pad(black,s*0.127,0.023,0.157,0.061,0.046,0.018,s*0.185);
        pad(edge,s*0.127,0.023,0.168,0.038,0.017,0.007,s*0.185);
        pad(black,s*0.199,-0.302,0.009,0.1,0.139,0.125);
        pad(base,s*0.208,-0.279,0.009,0.107,0.081,0.138);
        if (detail) {
          pad(tint,s*0.126,0.075,0.161,0.039,0.009,0.007,s*0.185);
          link(black,[s*0.147,0.101,0.08],[s*0.167,-0.145,0.165],0.007);
          for (let i=0;i<3;i++) pad(base,0,-0.052-i*0.021,0.177,0.197,0.013,0.011);
        }
      }
      for (let j=-1;j<=1;j++) {
        const x = j*0.098;
        pad(black,x,-0.184,0.166,0.094,0.149,0.064);
        pad(armor,x,-0.192,0.179,0.09,0.123,0.072);
        pad(base,x,-0.153,0.189,0.095,0.051,0.067);
        pad(black,x,-0.177,0.225,0.024,0.051,0.011);
        if (detail) pad(edge,x,-0.177,0.233,0.018,0.011,0.005);
      }
      pad(base,0,-0.083,-0.155,0.301,0.343,0.121);
      pad(armor,0,-0.063,-0.194,0.269,0.186,0.095);
      pad(tint,0,-0.024,-0.242,0.189,0.018,0.007);
      if (variant !== 2) link(black,[-0.131,0.024,-0.171],[-0.154,0.318,-0.192],0.007);
    },detail);
  }
  function limb(part, team, variant, detail) {
    const [cloth, base, armor, light, tint] = colors[team][variant];
    return sculpt(part + team + variant,'cloth',({loft, pad}) => {
      if (part === 'upper') {
        loft(cloth,[[-0.084,0.025,0.023],[-0.059,0.072,0.073],[0,0.085,0.088],[0.107,0.092,0.096],
          [0.166,0.083,0.085],[0.204,0.073,0.074,0,0,0.55],[0.22,0.079,0.082],[0.279,0.069,0.068],[0.336,0.051,0.048]]);
        loft(armor,[[-0.074,0.068,0.067],[-0.038,0.105,0.102],[0.034,0.112,0.106],[0.091,0.097,0.101],[0.103,0.081,0.091]]);
        loft(tint,[[0.066,0.106,0.106],[0.088,0.102,0.105]]);
        for (const s of [-1,1]) {
          pad(base,s*0.091,0.136,0,0.029,0.093,0.107);
          pad(light,s*0.106,0.14,0,0.005,0.016,0.054);
        }
      } else if (part === 'thigh') {
        loft(cloth,[[-0.045,0.056,0.06],[0,0.077,0.08],[0.08,0.091,0.095],[0.15,0.086,0.092],
          [0.246,0.111,0.106],[0.409,0.12,0.135],[0.483,0.097,0.113],[0.514,0.054,0.072]]);
        loft(base,[[0.148,0.095,0.103],[0.184,0.104,0.108]]);
        pad(armor,0,0.197,0.087,0.151,0.157,0.056);
        pad(base,0,0.248,0.115,0.148,0.052,0.036);
      } else if (part === 'shin') {
        loft(cloth,[[-0.041,0.047,0.052],[0.074,0.068,0.072],[0.127,0.084,0.08],
          [0.166,0.069,0.074,0,0,0.63],[0.19,0.077,0.083],[0.287,0.083,0.089],[0.405,0.075,0.081],[0.461,0.051,0.059]]);
        loft(base,[[0.284,0.086,0.093],[0.331,0.088,0.095],[0.365,0.081,0.091]]);
        pad(black,0,0.391,0.068,0.163,0.199,0.077,0,0.77);
        pad(armor,0,0.391,0.097,0.131,0.153,0.051,0,0.69);
        pad(base,0,0.361,0.122,0.084,0.014,0.006);
      } else {
        pad(black,0,0.003,0.05,0.157,0.055,0.297,0,0.65);
        pad(rubber,0,0.045,0.047,0.145,0.081,0.28,0,0.62);
        pad(base,0,0.098,0,0.142,0.15,0.173,0,0.62);
        for (let i=0;i<3;i++) pad(graphite,0,0.079+i*0.025,0.086,0.104,0.013,0.031);
      }
    },detail);
  }
  function blade() {
    const mesh = sculpt('blade','shell',({loft, pad}) => {
      loft(black,[[-0.113,0.017,0.023],[-0.101,0.018,0.02],[-0.013,0.016,0.021],[0,0.017,0.02]],0.68);
      for (let i=0;i<5;i++) pad(graphite,0,-0.092+i*0.017,0,0.038,0.01,0.048,0,0.81);
      pad(0xe86a29,0,-0.007,0,0.035,0.009,0.069);
      pad(rubber,0,0,0,0.036,0.014,0.079);
      loft(0x82a8ca,[[0,0.008,0.022],[0.033,0.009,0.028],[0.15,0.007,0.023,0,0.002],
        [0.19,0.004,0.014,0,-0.005],[0.24,0.0004,0.001,0,-0.021]],1.3,12);
      for (const s of [-1,1]) {
        pad(0x203141,s*0.008,0.079,-0.008,0.005,0.137,0.016);
        pad(0x3fdbfc,s*0.011,0.08,-0.008,0.002,0.096,0.003);
      }
    });
    mesh.rotation.x = -Math.PI / 2;
    const g = new THREE.Group();
    g.add(mesh);
    return g;
  }
  return { bladeHand, glove, blade, helmet, jacket, limb, sleeve, span, grip };
})();
