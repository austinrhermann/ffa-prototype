# Gives every texture the game uses all the margin there is: whatever isn't on the model (between the pieces of its UV map) takes the colour of the nearest edge,
# all the way to the next piece. The pictures had a thin margin and then black or grey, which showed as dark or pale seams wherever a texture is drawn small (far off,
# or at the lower Graphics levels). Only the pictures inside the files change; the models are left exactly as they are.
# Run it from the game folder after exporting any of them (a picture that already has its margin is left alone):
#   "/Applications/Blender 5.3.app/Contents/MacOS/Blender" -b --factory-startup -P tools/add_margins.py -- models [Newmap Carbine ...]
import bpy, sys, os, json, struct, tempfile
import numpy as np
args = sys.argv[sys.argv.index('--') + 1:]; DIR = args[0]; TMP = tempfile.mkdtemp()
FILES = args[1:] or ['Newmap', 'Newmap_trees', 'Newmap_props', 'Pirate_Kit', 'Battery_Gun', 'Carbine', 'Cobray_M11', 'Dbattery', 'Fbattery', 'Ftube', 'Izu', 'Midas_Carbine', 'MidasCrab', 'MidasCrab_open', 'Laser_Pistol']
QUALITY = 88

def covered(tris, w, h):  # which pixels the model shows (tris: n x 3 x 2, in pixels from the top left): any it touches, so slivers count too
    m = np.zeros((h, w), bool)
    for q in tris:
        lo, hi = np.floor(q.min(0)).astype(int) - 1, np.ceil(q.max(0)).astype(int) + 1
        if (hi - lo).max() > 4 * max(w, h): continue
        gx, gy = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5); ins = np.ones(gx.shape, bool)
        area = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[1, 1] - q[0, 1]) * (q[2, 0] - q[0, 0])
        if abs(area) < 1e-9: continue
        s = 1 if area > 0 else -1
        for i in range(3):
            a, b = q[i], q[(i + 1) % 3]; e = b - a; n = np.hypot(*e)
            if n > 1e-9: ins &= s * (e[0] * (gy - a[1]) - e[1] * (gx - a[0])) / n > -0.5
        y, x = np.nonzero(ins); m[(y + lo[1]) % h, (x + lo[0]) % w] = True  # (a texture that repeats comes round again)
    return m

def nearest(m):  # for every pixel, the row and column of the nearest covered one (jump flooding)
    h, w = m.shape; Y, X = np.mgrid[0:h, 0:w].astype(np.int32); far = 1 << 14
    sy, sx = np.where(m, Y, -far), np.where(m, X, -far); step = max(h, w) // 2
    best = np.where(m, 0, np.iinfo(np.int64).max)
    steps = []
    while step: steps.append(step); step //= 2
    for st in steps + [1]:
        for dy in (-st, 0, st):
            for dx in (-st, 0, st):
                if not dy and not dx: continue
                a = np.s_[max(0, dy):h + min(0, dy), max(0, dx):w + min(0, dx)]; b = np.s_[max(0, -dy):h + min(0, -dy), max(0, -dx):w + min(0, -dx)]
                cy, cx = sy[b].copy(), sx[b].copy(); d = (cy - Y[a]).astype(np.int64) ** 2 + (cx - X[a]).astype(np.int64) ** 2; d[cy < 0] = np.iinfo(np.int64).max
                k = d < best[a]; best[a][k] = d[k]; sy[a][k] = cy[k]; sx[a][k] = cx[k]
    return sy, sx

def read(path):
    im = bpy.data.images.load(path, check_existing=False); im.colorspace_settings.name = 'Non-Color'; w, h = im.size
    a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(h, w, 4)[::-1, :, :3].copy()  # (top row first)
def write(a, path):
    h, w = a.shape[:2]; im = bpy.data.images.new('out', w, h, alpha=False); im.colorspace_settings.name = 'Non-Color'
    b = np.ones((h, w, 4), np.float32); b[..., :3] = a[::-1]; im.pixels.foreach_set(b.ravel()); im.filepath_raw = path; im.file_format = 'JPEG'; im.save(quality=QUALITY); bpy.data.images.remove(im)

def margin(path, uv, what):  # the picture at path with its margins (as a file), or None when it has them already or is covered all over
    a = read(path); h, w = a.shape[:2]; m = covered(uv * (w, h), w, h)
    if m.mean() > 0.97 or not m.any(): print(f'  {what}: {m.mean():.0%} covered, left alone'); return None
    y, x = nearest(m); b = a[y, x]; off = np.abs(a - b).max(-1); off = float((off > 0.06)[~m].mean())
    if off < 0.02: print(f'  {what}: has its margins'); return None
    out = os.path.join(TMP, 'm.jpg'); write(b, out)
    print(f'  {what}: {w}x{h}, {m.mean():.0%} covered, {off:.0%} of the rest changed, {os.path.getsize(path) // 1024} -> {os.path.getsize(out) // 1024} KB, shown pixels off by {np.abs(read(out) - a)[m].mean() * 255:.2f} of 255')
    return open(out, 'rb').read()

def load(path):  # the file's triangles in UV space, by picture and by object
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=path); pics, objs = {}, {}
    for o in bpy.data.objects:
        if o.type != 'MESH' or not o.data.uv_layers: continue
        me = o.data; me.calc_loop_triangles(); n = len(me.loop_triangles)
        a = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', a); a = a.reshape(-1, 2).astype(np.float64)
        t = np.empty(n * 3, np.int32); me.loop_triangles.foreach_get('loops', t); q = a[t.reshape(-1, 3)]; q[..., 1] = 1 - q[..., 1]; objs[o.name] = q
        s = np.empty(n, np.int32); me.loop_triangles.foreach_get('material_index', s)
        for k, mat in enumerate(me.materials):
            for name in {x.image.name for x in mat.node_tree.nodes if x.type == 'TEX_IMAGE' and x.image} if mat and mat.node_tree else (): pics.setdefault(name, []).append(q[s == k])
    return {k: np.concatenate(v) for k, v in pics.items()}, objs

for f in FILES:
    path = os.path.join(DIR, f + '.glb')
    if not os.path.exists(path): continue
    print(f); pics, objs = load(path); raw = open(path, 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; j = json.loads(raw[20:20 + n]); body = raw[28 + n:]
    views = [body[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in j['bufferViews']]; new = False
    for im in j.get('images', []):
        if im['mimeType'] != 'image/jpeg' or im['name'] not in pics: continue
        src = os.path.join(TMP, 'src.jpg'); open(src, 'wb').write(views[im['bufferView']]); b = margin(src, pics[im['name']], im['name'])
        if b: views[im['bufferView']] = b; new = True
    if new:
        out = bytearray()
        for v, b in zip(j['bufferViews'], views): out += b'\0' * (-len(out) % 4); v['byteOffset'] = len(out); v['byteLength'] = len(b); out += b
        out += b'\0' * (-len(out) % 4); j['buffers'][0]['byteLength'] = len(out); js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
        open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(out)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(out), b'BIN\0') + out)
    if f == 'Pirate_Kit':  # the bodies' and accessories' pictures are files of their own; the body's u is its part's number + half the real u (build_pirate_kit.py)
        body_uv = objs['Body'].copy(); u = body_uv[..., 0]; body_uv[..., 0] = (u - np.floor(u.mean(1, keepdims=True))) * 2
        acc = np.concatenate([q for k, q in objs.items() if k.startswith(('Skin_', 'Pack_'))])
        for name in sorted(os.listdir(DIR)):
            if name.endswith('.jpg') and name.startswith(('Pirate_Body_', 'Pirate_Acc_')):
                b = margin(os.path.join(DIR, name), body_uv if 'Body' in name else acc, name)
                if b: open(os.path.join(DIR, name), 'wb').write(b)
