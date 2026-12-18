# Convert Godot 3 ArrayMesh text scenes (.tscn) into binary glTF (.glb).
# Usage: python3 -I scripts/tools/tscn2glb.py <pack-dir> <out-dir> <mesh.tscn> ...  (materials are read from <pack-dir>/materials)
import sys, re, json, struct, math, os

def parse_colors(matdir):
    mats = {}
    for f in os.listdir(matdir):
        if not f.endswith('.tres'): continue
        t = open(os.path.join(matdir, f)).read()
        def col(key):
            m = re.search(key + r' = Color\(\s*([^)]*)\)', t)
            return [float(x) for x in m.group(1).split(',')] if m else None
        mats[f[:-5]] = dict(albedo=col('albedo_color') or [1,1,1,1], emission=col(r'\nemission') if 'emission_enabled = true' in t else None,
                            energy=float(re.search(r'emission_energy = ([\d.]+)', t).group(1)) if 'emission_energy' in t else 1,
                            transparent='flags_transparent = true' in t)
    return mats

def half(h):
    return struct.unpack('<e', struct.pack('<H', h))[0]

def octa(x, y):
    fx, fy = max(-1, x / 32767), max(-1, y / 32767)
    nz = 1 - abs(fx) - abs(fy)
    t = min(max(-nz, 0), 1)
    fx += -t if fx >= 0 else t
    fy += -t if fy >= 0 else t
    l = math.sqrt(fx*fx + fy*fy + nz*nz) or 1
    return fx/l, fy/l, nz/l

def surfaces(text):
    res = {m.group(1): m.group(2) for m in re.finditer(r'\[ext_resource path="[^"]*/([a-z_]+)\.tres" type="Material" id=(\d+)\]', text)}
    ids = {v: k for k, v in res.items()}
    out = []
    for m in re.finditer(r'surfaces/\d+ = \{(.*?)\n\}', text, re.S):
        body = m.group(1)
        fmt = int(re.search(r'"format": (\d+)', body).group(1))
        vc = int(re.search(r'"vertex_count": (\d+)', body).group(1))
        data = bytes(int(x) for x in re.search(r'"array_data": PoolByteArray\(([^)]*)\)', body).group(1).split(',') if x.strip())
        idx = re.search(r'"array_index_data": PoolByteArray\(([^)]*)\)', body)
        idata = bytes(int(x) for x in idx.group(1).split(',') if x.strip()) if idx else b''
        mm = re.search(r'"material": ExtResource\( (\d+) \)', body)
        mat = ids.get(mm.group(1)) if mm else 'main_material'
        assert fmt & (1 << 21), 'expected octahedral normals'
        assert not fmt & 512, 'compressed vertex unsupported'
        stride = 12
        if fmt & 2: stride += 4  # with tangents, normal+tangent share these 4 bytes (int8 octahedral pairs)
        if fmt & 8: stride += 4
        if fmt & 16: stride += 4
        if fmt & 32: stride += 4
        assert stride * vc == len(data), (stride, vc, len(data))
        pos, nor = [], []
        for i in range(vc):
            o = i * stride
            pos.append(struct.unpack_from('<3f', data, o))
            if fmt & 4:
                nx, ny = struct.unpack_from('<2b', data, o + 12)
                nor.append(octa(nx * 32767 / 127, ny * 32767 / 127))
            else:
                nx, ny = struct.unpack_from('<2h', data, o + 12)
                nor.append(octa(nx, ny))
        ind = list(struct.unpack('<%dH' % (len(idata) // 2), idata)) if idata else list(range(vc))
        for k in range(0, len(ind) - 2, 3):  # Godot front faces are clockwise
            ind[k+1], ind[k+2] = ind[k+2], ind[k+1]
        out.append((mat, pos, nor, ind))
    return out

def write_glb(path, surfs, mats):
    buf = bytearray(); views = []; accs = []; prims = []; materials = []; matindex = {}
    def add(blob, target):
        while len(buf) % 4: buf.append(0)
        views.append(dict(buffer=0, byteOffset=len(buf), byteLength=len(blob), target=target)); buf.extend(blob)
        return len(views) - 1
    for mat, pos, nor, ind in surfs:
        if mat not in matindex:
            d = mats.get(mat, dict(albedo=[.7,.7,.7,1], emission=None, energy=1, transparent=False))
            m = dict(name=mat, pbrMetallicRoughness=dict(baseColorFactor=[min(1,c) for c in d['albedo']], metallicFactor=0.2, roughnessFactor=0.7))
            if d['emission']: m['emissiveFactor'] = [min(1, c) for c in d['emission'][:3]]
            if d['transparent']: m['alphaMode'] = 'BLEND'
            matindex[mat] = len(materials); materials.append(m)
        pv = add(b''.join(struct.pack('<3f', *p) for p in pos), 34962)
        nv = add(b''.join(struct.pack('<3f', *n) for n in nor), 34962)
        big = len(pos) > 65535
        iv = add(struct.pack('<%d%s' % (len(ind), 'I' if big else 'H'), *ind), 34963)
        mn = [min(p[i] for p in pos) for i in range(3)]; mx = [max(p[i] for p in pos) for i in range(3)]
        accs.append(dict(bufferView=pv, componentType=5126, count=len(pos), type='VEC3', min=mn, max=mx))
        accs.append(dict(bufferView=nv, componentType=5126, count=len(nor), type='VEC3'))
        accs.append(dict(bufferView=iv, componentType=5125 if big else 5123, count=len(ind), type='SCALAR'))
        n = len(accs)
        prims.append(dict(attributes=dict(POSITION=n-3, NORMAL=n-2), indices=n-1, material=matindex[mat]))
    while len(buf) % 4: buf.append(0)
    name = os.path.basename(path)[:-4]
    gltf = dict(asset=dict(version='2.0', generator='tscn2glb'), scene=0, scenes=[dict(nodes=[0])], nodes=[dict(name=name, mesh=0)],
                meshes=[dict(name=name, primitives=prims)], materials=materials, accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(buf))])
    js = json.dumps(gltf, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(buf)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack('<II', len(buf), 0x004E4942)); f.write(buf)

if __name__ == '__main__':
    pack, out = sys.argv[1], sys.argv[2]
    mats = parse_colors(os.path.join(pack, 'materials'))
    os.makedirs(out, exist_ok=True)
    for src in sys.argv[3:]:
        text = open(os.path.join(pack, src)).read()
        name = os.path.basename(src).replace('_mesh.tscn', '')
        dst = os.path.join(out, name + '.glb')
        write_glb(dst, surfaces(text), mats)
        print(name, os.path.getsize(dst))
