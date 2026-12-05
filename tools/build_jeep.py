# Builds models/Officer_Jeep.glb, the Officer Jeep (vehicles.js preset 'jeep'), from the asset library's Officer_Jeep_v3.blend.
# Laid out like the Cargo Truck (tools/build_truck.py), so vehicles.js draws it the same way. In game axes (x across with +x
# the jeep's left, which is the driver's side; y up; z forward), origin on the ground halfway between the axles:
#   Body                  the jeep without its wheels and steering wheel, merged by material; its glass is left out (open
#                         windows, as on the truck: whoever sits inside sees and shoots out), and it gets a plain interior
#                         the model doesn't have (a floor, a dash and four seats)
#   Wreck                 the same jeep, wheels and all, sat a little down and over (it has no damaged model; the game darkens it)
#   Wheel_L, Wheel_R      one wheel for each side (the hub faces out), centred on the axle, which runs along x
#   SteeringWheel         an empty on the column (its local z), holding the steering wheel
#   Wheel_FL ... Wheel_RR empties at the wheel centres (their scale is the radius)
#   Seat_0 ... Seat_3     driver (front left), front passenger, and the two in the back, all facing forward (where you sit)
#   Eye_0 ... Eye_3       the eyes of whoever sits in each (vehicles.js: a model with Eye_ empties seats everyone facing forward)
#   Box_Cab, Box_Back, Box_Under   boxes round the cabin's windows, the windowless back and the lower body
# Run (from the game folder):
#   /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/build_jeep.py -- "<path>/Officer_Jeep_v3.blend" models
import bpy, bmesh, sys, os, tempfile, math
import numpy as np
from mathutils import Vector, Matrix

SRC, OUT = sys.argv[-2], sys.argv[-1]
TMP = tempfile.mkdtemp()
TEX = 1024  # its one colour texture (an atlas for the whole jeep)
SEAT_TOP = 1.17  # (Blender z, before the ground shift) the seat cushions' top: a sitter's eyes land in the middle of the windows
EYE_UP = 0.64
SEATS_Y = (-0.1, 0.65)  # front and back row (Blender y: the front is -y)
SEAT_X = 0.42

bpy.ops.wm.open_mainfile(filepath=SRC)
vl = bpy.context.view_layer
keep = [o for o in vl.objects if o.type == 'MESH' and not o.hide_render]
for o in keep: o.hide_viewport = False; o.hide_select = False; o.hide_set(False)
bpy.ops.object.select_all(action='DESELECT')
for o in keep: o.select_set(True)
vl.objects.active = keep[0]
bpy.ops.object.convert(target='MESH')  # modifiers (mirror, solidify, the wheels' geometry nodes) applied
for o in keep:
    if o.parent: mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
for o in [o for o in bpy.data.objects if o not in keep]: bpy.data.objects.remove(o, do_unlink=True)
for o in keep: o.data = o.data.copy()
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# Materials: the colour texture straight into the shader (the exporter can't see through the node group); the lamps named the way
# vehicles.js looks for them (Headlight..., brakes...), unlit until it lights them; the glass dropped
mt = bpy.data.materials['Officer Truck']; nt = mt.node_tree
tex = next(n for n in nt.nodes if n.type == 'TEX_IMAGE'); bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
for name, new, col in (('Headlights', 'Headlights', (0.55, 0.53, 0.46)), ('taillights', 'brakes', (0.25, 0.03, 0.02))):
    m = bpy.data.materials[name]; m.name = new
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Emission Strength'].default_value = 0
for o in keep:
    slots = [s.name for s in o.material_slots]
    if 'Glass' not in slots: continue
    gi = slots.index('Glass')
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == gi], context='FACES')
    bm.to_mesh(o.data); bm.free()

# The four wheels in 'Wheels' (one mesh): split into islands, keyed FL, FR, RL, RR (the front is -y, the left +x)
wobj = bpy.data.objects['Wheels']
bm = bmesh.new(); bm.from_mesh(wobj.data); bm.faces.ensure_lookup_table()
parts, seen = [], set()
for f0 in bm.faces:
    if f0.index in seen: continue
    stack, ids = [f0], []; seen.add(f0.index)
    while stack:
        f = stack.pop(); ids.append(f.index)
        for e in f.edges:
            for g in e.link_faces:
                if g.index not in seen: seen.add(g.index); stack.append(g)
    pts = np.array([v.co[:] for i in ids for v in bm.faces[i].verts])
    parts.append((set(ids), pts.min(0), pts.max(0)))
bm.free()
assert len(parts) == 4, f'expected four wheels, found {len(parts)}'
wh = {}
for ids, lo, hi in parts:
    c = (lo + hi) / 2
    wh[('F' if c[1] < 0 else 'R') + ('L' if c[0] > 0 else 'R')] = {'c': c, 'r': (hi[2] - lo[2]) / 2, 'faces': ids}
front, rear = np.mean([wh['FL']['c'][1], wh['FR']['c'][1]]), np.mean([wh['RL']['c'][1], wh['RR']['c'][1]])
ground = min(w['c'][2] - w['r'] for w in wh.values())
shift = Vector((0, -(front + rear) / 2, -ground))  # origin on the ground between the axles
for o in bpy.data.objects: o.data.transform(Matrix.Translation(shift))
for w in wh.values(): w['c'] = Vector(w['c']) + shift


def empty(name, at, scale=(1, 1, 1), rot=None):
    o = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(o)
    o.empty_display_type = 'CUBE'
    M = (rot or Matrix.Identity(3)).to_4x4(); M.translation = at; o.matrix_world = M; o.scale = scale
    return o


# The wreck: everything as it stands (wheels on), copied before the wheels come apart; settled down and over on a flat front tyre
wreck_parts = []
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    c = o.copy(); c.data = o.data.copy(); bpy.context.scene.collection.objects.link(c); wreck_parts.append(c)

# Wheels: one left and one right, each centred on its axle; empties where all four go
for side in ('L', 'R'):
    w = wh['F' + side]
    bm = bmesh.new(); bm.from_mesh(wobj.data); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index not in w['faces']], context='FACES')
    me = bpy.data.meshes.new('Wheel_' + side); bm.to_mesh(me); bm.free()
    me.transform(Matrix.Translation(-w['c']))
    for m in wobj.data.materials: me.materials.append(m)
    o = bpy.data.objects.new('Wheel_' + side, me); bpy.context.scene.collection.objects.link(o)
for k, w in wh.items(): empty('Wheel_' + k, w['c'], (w['r'],) * 3)
bpy.data.objects.remove(wobj, do_unlink=True)

# The interior the model leaves out: a floor, a dash under the windshield, four seats, the steering wheel
inner = bpy.data.materials.new('Jeep Interior'); inner.use_nodes = True
ib = next(n for n in inner.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); ib.inputs['Base Color'].default_value = (0.05, 0.055, 0.06, 1); ib.inputs['Roughness'].default_value = 1
seat_mat = bpy.data.materials.new('Jeep Seats'); seat_mat.use_nodes = True
sb = next(n for n in seat_mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); sb.inputs['Base Color'].default_value = (0.11, 0.09, 0.07, 1); sb.inputs['Roughness'].default_value = 1
bm = bmesh.new()
mats = [inner, seat_mat]
def cube(x0, x1, y0, y1, z0, z1, mi):
    r = bmesh.ops.create_cube(bm, size=1)
    vs = r['verts']
    for v in vs: v.co = Vector(((x0 + x1) / 2 + v.co.x * (x1 - x0), (y0 + y1) / 2 + v.co.y * (y1 - y0), (z0 + z1) / 2 + v.co.z * (z1 - z0)))
    for f in {f for v in vs for f in v.link_faces}: f.material_index = mi
st = SEAT_TOP + shift.z
cube(-0.86, 0.86, -0.78, 1.95, 0.82 + shift.z, 0.9 + shift.z, 0)  # floor
cube(-0.86, 0.86, -0.8, -0.6, 1.25 + shift.z, 1.6 + shift.z, 0)  # dash
for y in SEATS_Y:
    for s in (1, -1):
        cube(s * SEAT_X - 0.24, s * SEAT_X + 0.24, y - 0.22, y + 0.22, 0.9 + shift.z, st, 1)  # cushion
        cube(s * SEAT_X - 0.24, s * SEAT_X + 0.24, y + 0.22, y + 0.3, st - 0.05, st + 0.55, 1)  # back
me = bpy.data.meshes.new('Interior'); bm.to_mesh(me); bm.free()
for m in mats: me.materials.append(m)
o = bpy.data.objects.new('Interior', me); bpy.context.scene.collection.objects.link(o)
wreck_int = o.copy(); wreck_int.data = me.copy(); bpy.context.scene.collection.objects.link(wreck_int); wreck_parts.append(wreck_int)

# Steering wheel: in front of the driver (left, +x), its column tilted up toward them; the empty's local -y along the column
ctr = Vector((SEAT_X, -0.45, 1.5 + shift.z)); axis = Vector((0, 0.85, 0.53)).normalized()
x = axis.cross(Vector((0, 0, 1))).normalized(); y = -axis; z = x.cross(y)
rot = Matrix((x, y, z)).transposed()
col = empty('SteeringWheel', ctr, rot=rot)
R, r, n, m_ = 0.17, 0.022, 24, 8  # a ring and a spoke, in the plane of the empty's local x and z (normal along its -y)
bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=n, minor_segments=m_)
tor = bpy.context.active_object; tor.data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))  # its normal from +z to -y
bpy.ops.mesh.primitive_cube_add(size=1); sp = bpy.context.active_object
sp.data.transform(Matrix.Diagonal((2 * R, 0.03, 0.03, 1)))
bpy.ops.object.select_all(action='DESELECT'); tor.select_set(True); sp.select_set(True); vl.objects.active = tor; bpy.ops.object.join()
tor.name = 'Steering'; tor.data.materials.clear(); tor.data.materials.append(inner)
tor.parent = col; tor.matrix_parent_inverse = Matrix.Identity(4); tor.matrix_basis = Matrix.Identity(4)

# Seats and eyes: driver front left (+x), passenger front right, then the back row, left and right
k = 0
for y in SEATS_Y:
    for s in (1, -1):
        empty(f'Seat_{k}', (s * SEAT_X, y, st)); empty(f'Eye_{k}', (s * SEAT_X, y - 0.02, st + EYE_UP)); k += 1

# Boxes: the window band (front of the back), the windowless back above the sills, the body below the sills
bv = np.array([v.co[:] for v in bpy.data.objects['Body'].data.vertices])
x1, y0, y1 = float(np.abs(bv[:, 0]).max()), float(bv[:, 1].min()), float(bv[:, 1].max())
sill, roof, under = 1.644 + shift.z, 2.2 + shift.z, 0.55 + shift.z
win0, win1 = -0.74, 0.9  # the windshield and the back of the rear side windows (Blender y)
def box(name, a, b): a, b = Vector(a), Vector(b); empty(name, (a + b) / 2, (b - a) / 2)
box('Box_Cab', (-x1, win0, sill), (x1, win1, roof))
box('Box_Back', (-x1, win1, sill), (x1, y1, roof))
box('Box_Under', (-x1, y0, under), (x1, y1, sill))


def merge(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    vl.objects.active = objs[0]
    bpy.ops.object.join()
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='MATERIAL'); bpy.ops.object.mode_set(mode='OBJECT')
    root = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(root)
    for o in list(bpy.context.selected_objects):
        o.parent = root; o.name = f'{name} {o.data.materials[0].name}'
    return root


merge([o for o in bpy.data.objects if o.type == 'MESH' and o not in wreck_parts and not o.name.startswith(('Wheel_', 'Steering'))], 'Body')
wreck = merge(wreck_parts, 'Wreck')
fl = wh['FL']['c']  # down on its front left tyre, and a little lower all round
wreck.matrix_world = Matrix.Translation((0, 0, -0.06)) @ Matrix.Translation(fl) @ Matrix.Rotation(-0.05, 4, 'Y') @ Matrix.Rotation(-0.03, 4, 'X') @ Matrix.Translation(-fl)

# The colour texture, smaller, as JPEG
for img in [tex.image]:
    if max(img.size) > TEX: img.scale(min(TEX, img.size[0]), min(TEX, img.size[1]))
    path = os.path.join(TMP, img.name.replace('/', '_') + ' small.jpg')
    img.file_format = 'JPEG'; img.save(filepath=path, quality=85)
    new = bpy.data.images.load(path); new.colorspace_settings.name = img.colorspace_settings.name; new.name = img.name + ' small'
    img.user_remap(new)

out = os.path.join(OUT, 'Officer_Jeep.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=False, export_apply=True, export_cameras=False, export_lights=False,
                          export_animations=False, export_skins=False, export_morph=False, export_extras=False, export_vertex_color='NONE',
                          export_image_format='JPEG', export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                          export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
print(f'JEEP wheelbase {rear - front:.3f}  track {wh["FL"]["c"].x - wh["FR"]["c"].x:.3f}  wheel radius {wh["FL"]["r"]:.3f}  seat top {st:.3f}  ground shift {shift.z:.3f}')
print(f'BUILT {out}: {os.path.getsize(out) / 1e6:.2f} MB, {sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH")} triangles')
