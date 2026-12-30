# Builds everything the game's pirates are made of, from James's CloudRig file, which is only read (Blender 5.3 or newer). Run from the game folder:
#   "/Applications/Blender 5.3.app/Contents/MacOS/Blender" -b "<Base_Pirate_v4_system1.blend>" --python tools/build_pirate_kit.py -- models
#
# It doesn't matter what is visible or which shape keys are on in the file: all of it is written, and CHARS in index.html says who wears what.
#   - Pirate_Kit.glb: the skeleton, and on it
#     - Body: the body as sculpted (Basis), every shape key a morph target. Its UVs say which part a face is: u is the part's number (PARTS) + half the real u.
#     - Skin_<hat>: each object with Hat or Helmet in its name. One that isn't on the skeleton goes with the head.
#     - Pack_<backpack>: each object with Backpack in its name.
#     - Worn_*: the guns and batteries where James placed them. The game shows what is carried (range.js, gear()).
#   - Pirate_Body_<n>.jpg: the body textures (BODIES), Pirate_Acc_<A, B>.jpg: the hats' and packs' two paint jobs (all on the UV map "Accessories")
#   - Pirate_Bands.png: where the team armbands go, the same on every body
import bpy, sys, os
from mathutils import Matrix, Vector

import numpy as np
DIR = os.path.abspath(sys.argv[sys.argv.index('--') + 1]); OUT = os.path.join(DIR, 'Pirate_Kit.glb')
BODIES = ['Body Base Color.png', 'Pirate 2.png', 'Pirate 3.png', 'pirate 4.png']  # (in Textures beside the .blend; a new one goes at the end)
PARTS = ['head', 'jacket', 'hands', 'pants', 'boots']  # (as in index.html)
REF = os.path.join(os.path.dirname(OUT), 'Soldier_2_heavy.glb')
RIG, BODY, TEX, JPEG_Q = 'RIG-Cloud_Human', 'Body', 1024, 88

# James's bone -> (the game's name, its parent there)
BONES = {'DEF-Hips': ('DEF-Hips', None), 'DEF-Spine': ('DEF-Spine1', None), 'DEF-Chest': ('DEF-Spine2', 'DEF-Spine1'), 'DEF-Neck': ('DEF-Neck', None), 'DEF-Head': ('DEF-Head', None)}
for s in '.L', '.R':
    BONES['DEF-Shoulder' + s] = ('DEF-Shoulder' + s, None)
    for chain in (['UpperArm_1', 'UpperArm_2', 'Forearm_1', 'Forearm_2', 'Hand'], ['Thigh_1', 'Thigh_2', 'Knee_1', 'Knee_2', 'Foot', 'Toes']):
        up = None
        for n in chain:
            name = 'DEF-' + ('Wrist' if n == 'Hand' else n) + s
            BONES['DEF-' + n + s] = (name, up); up = name

# James's object -> (the game's, the bone it rides on). Batteries are numbered in the order they fill up: the belt from the top down
WORN = {'Izu LP': ('uzi', 'Hips'), 'Laser pistol': ('pistol', 'Hips'), 'Midas Carbine LP': ('carbine', 'Spine2'), 'Battery Gun LP': ('shotgun', 'Spine2'),
        'D Battery.002': ('D1', 'Spine2'), 'D Battery.001': ('D2', 'Spine2'), 'D Battery': ('D3', 'Spine2'), 'D Battery.003': ('D4', 'Spine2'),
        'F Battery': ('F1', 'Hips'), 'F Battery.001': ('F2', 'Hips'), 'Backpack': ('backpack', 'Spine2')}
WORN.pop('Backpack')
named = lambda *words: [o.name for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith('WGT') and any(w in o.name for w in words)]
HATS, PACKS = named('Hat', 'Helmet'), named('Backpack')
print('HATS', HATS, 'PACKS', PACKS)
for n in HATS + PACKS:
    if 'Accessories' not in bpy.data.objects[n].data.uv_layers: sys.exit(n + ' has no UV map named Accessories')

scene = bpy.context.scene
rig, body = bpy.data.objects[RIG], bpy.data.objects[BODY]
missing = [n for n in WORN if n not in bpy.data.objects]
extra = [o.name for o in bpy.data.collections['Accessories'].objects if o.name not in WORN and not o.name.startswith('Backpack')]
if missing or extra: print('WARNING: accessories missing:', missing, 'not exported (add them to WORN):', extra)
rig.data.pose_position = 'REST'; bpy.context.view_layer.update()

# ---------- the skeleton
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=REF, bone_heuristic='BLENDER')
ref_objs = set(bpy.data.objects) - before
ref = next(o for o in ref_objs if o.type == 'ARMATURE')
refm = {b.name: (ref.matrix_world @ b.matrix_local, b.length, b.parent.name if b.parent else None) for b in ref.data.bones}

arm = bpy.data.armatures.new('RIG-Base'); new = bpy.data.objects.new('RIG-Base', arm); scene.collection.objects.link(new)
bpy.ops.object.select_all(action='DESELECT') if bpy.ops.object.select_all.poll() else None
bpy.context.view_layer.objects.active = new; new.select_set(True); bpy.ops.object.mode_set(mode='EDIT')
def add(name, m, length, parent):
    b = arm.edit_bones.new(name); b.length = max(length, 0.01); b.matrix = m; b.use_deform = True
    if parent: b.parent = arm.edit_bones[parent]
for src, (name, parent) in BONES.items():
    b = rig.data.bones[src]; m = rig.matrix_world @ b.matrix_local
    if 'Wrist' in name: m = Matrix.Translation(m.translation) @ refm[name][0].to_quaternion().to_matrix().to_4x4()  # (the grip code's hand frame)
    add(name, m, b.length, parent)
for name, (m, length, parent) in refm.items():
    if not name.startswith('DEF-Finger'): continue
    w = 'DEF-Wrist' + name[-2:]
    add(name, Matrix.Translation(arm.edit_bones[w].head - refm[w][0].translation) @ m, length, parent)
bpy.ops.object.mode_set(mode='OBJECT')
for o in ref_objs: bpy.data.objects.remove(o)

# ---------- the body, and what bends with it
def skinned(body, name):
    for m in body.modifiers:
        if m.type == 'ARMATURE': m.show_viewport = False
    deps = bpy.context.evaluated_depsgraph_get(); deps.update()
    me = bpy.data.meshes.new_from_object(body.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps); me.name = name
    out = bpy.data.objects.new(name + '_out', me); scene.collection.objects.link(out); me.transform(body.matrix_world)  # (a skinned mesh's own place is ignored in the game)
    names = [g.name for g in body.vertex_groups]
    good = {i for i, n in enumerate(names) if n in BONES}
    def weights(v): return sorted(((g.weight, g.group) for g in v.groups if g.group in good and g.weight > 1e-3), reverse=True)[:4]
    W = {v.index: weights(v) for v in me.vertices}
    if not any(W.values()):  # (a hat that isn't on the skeleton: all of it goes with the head)
        print('NOT WEIGHTED, so it goes with the head:', name)
        if 'DEF-Head' not in names: names.append('DEF-Head')
        W = {i: [(1.0, names.index('DEF-Head'))] for i in W}
    bare = [i for i, w in W.items() if not w]
    for i in bare:  # (a vertex with no weight would stay behind when the body moves: it takes its nearest weighted neighbour's)
        W[i] = W[min((j for j in W if W[j] and j not in bare), key=lambda j: (me.vertices[j].co - me.vertices[i].co).length)]
    print('BARE vertices, weighted from their neighbours:', bare)
    out.vertex_groups.clear()  # (the mesh's weights go with them; they're in W)
    for n in names: out.vertex_groups.new(name=BONES[n][0] if n in BONES else 'unused_' + n)  # (the mesh still has empty DEF-Wrist groups from an older rig)
    for i, w in W.items():
        t = sum(x for x, _ in w)
        for x, g in w: out.vertex_groups[g].add([i], x / t, 'REPLACE')
    while me.color_attributes: me.color_attributes.remove(me.color_attributes[0])
    keep = next(u.name for u in me.uv_layers if u.active_render)
    for n in [u.name for u in me.uv_layers if u.name != keep]: me.uv_layers.remove(me.uv_layers[n])
    out.parent = new; out.modifiers.new('Armature', 'ARMATURE').object = new
    return out
keys = body.data.shape_keys.key_blocks
SHAPES = [k.name for k in keys[1:]]
def only(name):
    for k in keys[1:]: k.mute = k.name != name; k.value = 1.0
    bpy.context.view_layer.update()
def coords(o):  # (as the file has it, mirrored, in the T-pose)
    deps = bpy.context.evaluated_depsgraph_get(); deps.update(); e = o.evaluated_get(deps); m = e.to_mesh()
    a = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', a); e.to_mesh_clear(); return a
only(None); out = skinned(body, 'Body'); base = coords(body)
out.shape_key_add(name='Basis', from_mix=False)
for n in SHAPES:
    only(n); c = coords(body)
    if len(c) != len(base): sys.exit('The shape key %s changes how many points the mirror makes' % n)
    out.shape_key_add(name=n, from_mix=False).data.foreach_set('co', c); print('SHAPE', n, round(float(np.abs(c - base).max()), 3))
only(None)

# ---------- which part each face is: the pieces of the UV map, by the bones they're on
me = out.data; uv = me.uv_layers.active.data; up = list(range(len(me.polygons)))
def top(x):
    while up[x] != x: up[x] = up[up[x]]; x = up[x]
    return x
edge = {}
for p in me.polygons:
    for i, l in enumerate(p.loop_indices):
        k = frozenset((round(uv[q].uv.x, 4), round(uv[q].uv.y, 4)) for q in (l, p.loop_indices[(i + 1) % p.loop_total]))
        if k in edge: up[top(p.index)] = top(edge[k])
        else: edge[k] = p.index
PART = {'Head': 'head', 'Finger': 'hands', 'Wrist': 'hands', 'Hand': 'hands', 'Foot': 'boots', 'Toes': 'boots', 'Hips': 'pants', 'Thigh': 'pants', 'Knee': 'pants'}
score = {}
for p in me.polygons:
    s = score.setdefault(top(p.index), dict.fromkeys(PARTS, 0))
    for v in p.vertices:
        g = max(me.vertices[v].groups, key=lambda g: g.weight); n = out.vertex_groups[g.group].name
        s[next((w for k, w in PART.items() if k in n), 'jacket')] += 1
part = {i: max(s, key=s.get) for i, s in score.items()}
print('PARTS', {q: sum(part[top(p.index)] == q for p in me.polygons) for q in PARTS})

# ---------- the team armbands: a band round each upper arm, where the arm's faces are in the texture
W = 1024; ends = [rig.data.bones[n].head_local.x for n in ('DEF-UpperArm_1.L', 'DEF-Forearm_1.L')]
x0, x1 = (ends[0] + (ends[1] - ends[0]) * k for k in (0.36, 0.72))
band, other = np.zeros((W, W), bool), np.zeros((W, W), bool); me.calc_loop_triangles()
arms = {g.index for g in out.vertex_groups if g.name.startswith('DEF-UpperArm')}
for t in me.loop_triangles:
    q = np.array([uv[l].uv for l in t.loops]) * W; X = [abs(me.vertices[v].co.x) for v in t.vertices]
    isarm = all(any(g.group in arms for g in me.vertices[v].groups) for v in t.vertices)
    lo, hi = np.maximum(np.floor(q.min(0)).astype(int) - 2, 0), np.minimum(np.ceil(q.max(0)).astype(int) + 2, W)
    gx, gy = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5)
    d = (q[1, 1] - q[2, 1]) * (q[0, 0] - q[2, 0]) + (q[2, 0] - q[1, 0]) * (q[0, 1] - q[2, 1])
    if abs(d) < 1e-6: continue
    u = ((q[1, 1] - q[2, 1]) * (gx - q[2, 0]) + (q[2, 0] - q[1, 0]) * (gy - q[2, 1])) / d
    v = ((q[2, 1] - q[0, 1]) * (gx - q[2, 0]) + (q[0, 0] - q[2, 0]) * (gy - q[2, 1])) / d
    pad = 1.5 / max(1.0, abs(d) ** 0.5) if isarm else 0  # (a little over the seams)
    ins = (u >= -pad) & (v >= -pad) & (1 - u - v >= -pad); s = np.s_[lo[1]:hi[1], lo[0]:hi[0]]
    if isarm: x = u * X[0] + v * X[1] + (1 - u - v) * X[2]; band[s] |= ins & (x > x0) & (x < x1)
    else: other[s] |= ins
band &= ~other; print('BAND', int(band.sum()), 'pixels')
im = bpy.data.images.new('bands', W, W, alpha=True); a = np.ones((W, W, 4), np.float32); a[..., 3] = band
im.pixels.foreach_set(a.ravel()); im.filepath_raw = os.path.join(DIR, 'Pirate_Bands.png'); im.file_format = 'PNG'; im.save()

for p in me.polygons:
    k = PARTS.index(part[top(p.index)])
    for l in p.loop_indices: uv[l].uv.x = k + min(max(uv[l].uv.x, 0.0), 1.0) / 2
plain = lambda n: bpy.data.materials.new(n)  # (no picture in the file: the game gives them theirs)
out.data.materials.clear(); out.data.materials.append(plain('Pirate_Body')); acc = plain('Pirate_Acc')
skins = {'Body': out}
for n in HATS:
    bpy.data.objects[n].data.uv_layers['Accessories'].active_render = True
    skins['Skin_' + n.replace(' ', '_')] = skinned(bpy.data.objects[n], 'Skin_' + n.replace(' ', '_'))

# ---------- what's worn
made = [new, *skins.values()]
for src, (name, bone) in {**{n: ('Worn_' + w, b) for n, (w, b) in WORN.items()}, **{n: ('Pack_' + n.replace(' ', '_'), 'Spine2') for n in PACKS}}.items():
    s = bpy.data.objects.get(src)
    if not s: continue
    o = bpy.data.objects.new(name, s.data); scene.collection.objects.link(o)
    if src in PACKS: s.data.uv_layers['Accessories'].active_render = True
    keep = next((u.name for u in s.data.uv_layers if u.active_render), None)  # (only the layout it's painted on: the game reads one)
    for n in [u.name for u in s.data.uv_layers if u.name != keep]: s.data.uv_layers.remove(s.data.uv_layers[n])
    while s.data.color_attributes: s.data.color_attributes.remove(s.data.color_attributes[0])
    m = s.matrix_world.copy(); o.parent = new; o.parent_type = 'BONE'; o.parent_bone = 'DEF-' + bone
    bpy.context.view_layer.update(); o.matrix_world = m; made.append(o)

for o in made[1:]:
    if o.name.startswith('Pack_') or o in [skins[n] for n in skins if n != 'Body']: o.data.materials.clear(); o.data.materials.append(acc)

# ---------- pictures down to size (in memory only), then out
def jpg(src, dst):
    im = bpy.data.images.load(bpy.path.abspath('//Textures/' + src), check_existing=False); im.scale(TEX, TEX)
    a = np.empty(TEX * TEX * 4, np.float32); im.pixels.foreach_get(a); o = bpy.data.images.new(dst, TEX, TEX, alpha=False); a[3::4] = 1; o.pixels.foreach_set(a)
    o.filepath_raw = os.path.join(DIR, dst); o.file_format = 'JPEG'; o.save(quality=JPEG_Q); print('PICTURE', dst, os.path.getsize(o.filepath_raw))
for i, n in enumerate(BODIES, 1): jpg(n, 'Pirate_Body_%d.jpg' % i)
for v in 'AB': jpg('Accessories %s.png' % v, 'Pirate_Acc_%s.jpg' % v)
for im in {n.image for o in made if o.type == 'MESH' for m in o.data.materials if m.node_tree for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image}:
    if max(im.size) > TEX: im.scale(TEX, TEX)
bpy.context.view_layer.update()
for o in bpy.context.view_layer.objects: o.select_set(o in made)
body.name = 'Body_src'
for n, o in skins.items(): o.name = n
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=False, export_morph=True, export_morph_normal=True, export_try_sparse_sk=True, export_skins=True,
    export_image_format='JPEG', export_image_quality=JPEG_Q, export_yup=True, export_apply=False, export_vertex_color='NONE')
print('WROTE', OUT, os.path.getsize(OUT))
