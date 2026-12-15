# Builds models/Pirate_Base.glb, the one body every character in the game uses, from James's CloudRig file (Base_Pirate_v1.blend).
# The .blend is only read, never saved. Run from the game folder (Blender 5.3 or newer, the version the file was saved in):
#   "/Applications/Blender 5.3.app/Contents/MacOS/Blender" -b "<Base_Pirate_v1.blend>" --python tools/build_base_character.py -- models/Pirate_Base.glb
#
# What it writes:
#   - Body: one skinned mesh in the T-pose, its mirror and shape key applied.
#   - Only the deform bones, flat under the rig node and under the names the game poses (BONES), until the real animations replace that posing.
#     The Prop bone is left out: nothing uses it yet.
#   - The old characters' finger bones (from Soldier_2_heavy.glb), moved to this wrist. No vertex follows them: the game's grip code measures the hand by them.
#   - Worn_*: everything in the Accessories collection, where James placed it, each on the hips or the spine. The game shows what is carried (range.js, gear()).
import bpy, sys, os
from mathutils import Matrix, Vector

OUT = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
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

scene = bpy.context.scene
rig, body = bpy.data.objects[RIG], bpy.data.objects[BODY]
missing = [n for n in WORN if n not in bpy.data.objects]
extra = [o.name for o in bpy.data.collections['Accessories'].objects if o.name not in WORN]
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

# ---------- the body
for m in body.modifiers:
    if m.type == 'ARMATURE': m.show_viewport = False
deps = bpy.context.evaluated_depsgraph_get(); deps.update()
me = bpy.data.meshes.new_from_object(body.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps); me.name = 'Body'
out = bpy.data.objects.new('Body_out', me); scene.collection.objects.link(out); out.matrix_world = body.matrix_world
names = [g.name for g in body.vertex_groups]
good = {i for i, n in enumerate(names) if n in BONES}
def weights(v): return sorted(((g.weight, g.group) for g in v.groups if g.group in good and g.weight > 1e-3), reverse=True)[:4]
W = {v.index: weights(v) for v in me.vertices}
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

# ---------- what's worn
made = [new, out]
for src, (name, bone) in WORN.items():
    s = bpy.data.objects.get(src)
    if not s: continue
    o = bpy.data.objects.new('Worn_' + name, s.data); scene.collection.objects.link(o)
    while s.data.color_attributes: s.data.color_attributes.remove(s.data.color_attributes[0])
    m = s.matrix_world.copy(); o.parent = new; o.parent_type = 'BONE'; o.parent_bone = 'DEF-' + bone
    bpy.context.view_layer.update(); o.matrix_world = m; made.append(o)

# ---------- pictures down to size (in memory only), then out
for im in {n.image for o in made if o.type == 'MESH' for m in o.data.materials for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image}:
    if max(im.size) > TEX: im.scale(TEX, TEX)
bpy.context.view_layer.update()
for o in bpy.context.view_layer.objects: o.select_set(o in made)
body.name = 'Body_src'; out.name = 'Body'
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=False, export_morph=False, export_skins=True,
    export_image_format='JPEG', export_image_quality=JPEG_Q, export_yup=True, export_apply=False, export_vertex_color='NONE')
print('WROTE', OUT, os.path.getsize(OUT))
