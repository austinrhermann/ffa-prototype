# The new map's set dressing (2026-12-14): the props of the Fortress level (the courtyard's, the tower room's, the roof's, the battery room's, the wrecked
# truck) from James's render set, where they stand on his new terrain, as two files:
#   Newmap_props.glb      drawn: merged by material (as tools/build_fortress.py does for Fortress_v5), textures shrunk, Draco
#   Newmap_props_col.glb  collided with: a box per prop, as Fortress_v5_col has them (small things, LEDs, cables and signs left out; the crates and
#                         batteries on the wall walk walked through, as there)
# and props.blend (the drawn props, for bake_shadows.py: they cast shadows on the set and into the sun grids).
# Not taken: the fort itself (in the terrain now: fort_sculpt_2*, Fort Tower, Stairs), the render-only cannon, the gate's doors (the game's gate is open for
# good) and anything hidden from the render.
# Run: Blender -b RENDER_set_v07_game.blend --factory-startup -P build_props.py -- OUT_DIR
import bpy, os, sys, tempfile, numpy as np
from mathutils import Vector
OUT = sys.argv[sys.argv.index('--') + 1]; os.makedirs(OUT, exist_ok=True)
SRC = bpy.data.filepath; TMP = tempfile.mkdtemp()
LIBRARY = os.path.dirname(os.path.dirname(os.path.dirname(SRC)))
TEXTURE_DIRS = [os.path.join(os.path.dirname(SRC), 'Textures'), os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures'), LIBRARY]
KEEP = {'Courtyard', 'Tower', 'Battery Room', 'Props'}  # the collections the dressing is in (and theirs)
DROP = {'Cannon', 'Control Shapes', 'Laser Blast 1'}
STRUCTURE = {'fort_sculpt_2', 'fort_sculpt_2.001', 'fort_sculpt_2.003', 'Fort Tower', 'Stairs', 'Front Gate Left.001', 'Front Gate Right.001', 'Front Gate Hardware.001', 'Front Gate Brace.001'}
GEOMETRY = {'MESH', 'CURVE', 'SURFACE', 'META', 'FONT'}
DISPLAY_TRIS = {'empty_5': 6000}  # the wreck's broken glass, 160k triangles
BOXED = {'Computer_room_v04': ('MAT BLACK OUT', 0.115)}  # drawn as a plain box of that material, its front (-x) set back that far (m) so the lights show: the tower room's two server racks, 44k triangles each (2026-12-30)
TEX_SIZE = {'ephemera': 1024, 'Screen_Map': 1024, 'theshining': 1024, 'Midas_Battery': 1024}
DEFAULT_TEX = 512
WALK_THROUGH = {'Crate', 'Crate.001', 'Midas Battery', 'Midas Battery.001', 'Midas Battery.002', 'Yellow box', 'Stairs.001'}
COL_SKIP = ('cellar tree', 'Red LED', 'Yellow LED', 'Catenary', 'GPencil', 'Window', 'Mill work', 'Sign', 'theshining', 'Gauge', 'Dails', 'Botton Box',
            'Keyboard', 'Rack spacing', 'A', 'B', 'B.001',
            'Tarp')  # (the cloth lies about on the tower roof: the crate under it is solid, and there's a way past it from the ladder to the front)
COL_BOX = {'Lattice': ((5.88, -0.5, 47.65), (6.5, 0.05, 53.0))}  # a smaller box than the prop's own (Blender's axes): the mast's foot is a triangle, its box stuck out into that way past

def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)
def prefix(name, table):
    for k, v in table.items():
        if name.startswith(k): return v
def to_srgb(c): return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 0), 1 / 2.4) - 0.055)

def find_textures():
    files = {}
    for d in reversed(TEXTURE_DIRS):
        for root, _, names in os.walk(d):
            for f in names: files[os.path.splitext(f)[0].lower()] = os.path.join(root, f)
    for img in bpy.data.images:
        if img.source != 'FILE' or img.packed_file or os.path.exists(bpy.path.abspath(img.filepath)): continue
        path = files.get(os.path.splitext(bpy.path.basename(img.filepath))[0].lower())
        if path: img.filepath = path; img.reload(); print(f'FOUND {img.name}: {path}')

def load():
    sc = bpy.data.scenes['Scene']
    for s in list(bpy.data.scenes):
        if s != sc: bpy.data.scenes.remove(s)
    vl = sc.view_layers[0]; cols = set()
    def walk(lc, on):
        c = lc.collection
        if c.name in DROP: lc.exclude = True; return
        on = on or c.name in KEEP
        if on: lc.exclude = False; lc.hide_viewport = False; c.hide_viewport = False; cols.add(c.name)
        for ch in lc.children: walk(ch, on)
    walk(vl.layer_collection, False); vl.update()
    keep = [o for o in sc.objects if o.type in GEOMETRY and not o.hide_render and o.name not in STRUCTURE and any(c.name in cols for c in o.users_collection)]
    for o in keep:
        o.hide_viewport = False; o.hide_set(False)
        for m in o.modifiers:
            m.show_viewport = m.show_render
            if m.type == 'SUBSURF': m.levels = m.render_levels
    bpy.ops.object.select_all(action='DESELECT')
    for o in keep: o.select_set(True)
    vl.objects.active = keep[0]
    bpy.ops.object.convert(target='MESH')
    keep = [o for o in keep if o.name in bpy.data.objects and o.type == 'MESH']
    names = {o.name for o in keep}
    for o in keep:
        if o.parent: mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    for o in [o for o in bpy.data.objects if o.name not in names]: bpy.data.objects.remove(o, do_unlink=True)
    for o in [o for o in bpy.data.objects if not any(o.data.materials) or not len(o.data.polygons)]: bpy.data.objects.remove(o, do_unlink=True)
    for o in bpy.data.objects:
        o.data = o.data.copy()
        if o.data.shape_keys: o.shape_key_clear()
        uvs = o.data.uv_layers
        if len(uvs):
            use = next((u for u in uvs if u.active_render), uvs[0]).name
            for u in [u for u in uvs if u.name != use]: uvs.remove(u)
            uvs[0].name = 'UVMap'
    bpy.ops.object.select_all(action='SELECT'); vl.objects.active = bpy.data.objects[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    print('PROPS', len(bpy.data.objects), 'objects', sum(tris(o) for o in bpy.data.objects), 'triangles')

def decimate(o, target):
    t = tris(o)
    if t <= target: return
    m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = target / t
    with bpy.context.temp_override(object=o, active_object=o): bpy.ops.object.modifier_apply(modifier=m.name)

def box(o, material, back):  # the prop as a box its own size (it's collided with as that already), and the lights on it brought out to its front
    me = o.data; cs = [Vector(c) for c in o.bound_box]
    lo, hi = (Vector([f(c[i] for c in cs) for i in range(3)]) for f in (min, max)); lo.x += back
    v = [(x, y, z) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
    new = bpy.data.meshes.new(me.name + ' box')
    new.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    new.uv_layers.new(name='UVMap'); new.materials.append(bpy.data.materials[material]); o.data = new
    a, b = o.matrix_world @ lo, o.matrix_world @ hi
    for l in bpy.data.objects:
        if not l.name.startswith(('Red LED', 'Yellow LED')): continue
        c = sum((l.matrix_world @ Vector(k) for k in l.bound_box), Vector()) / 8
        if a.x < c.x < b.x and a.y < c.y < b.y and a.z < c.z < b.z: l.location.x += a.x - c.x; print(f'LIGHT {l.name}: {a.x - c.x:.3f}')

def flatten_materials():  # as tools/build_fortress.py: emission-only materials (the LEDs) a black surface glowing their colour; Mix nodes folded into a texture
    for m in bpy.data.materials:
        nt = m.node_tree
        if not nt: continue
        out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.inputs['Surface'].is_linked), None)
        if out and out.inputs['Surface'].links[0].from_node.type == 'EMISSION':
            em = out.inputs['Surface'].links[0].from_node
            col = em.inputs['Color'].links[0].from_node.outputs[0].default_value if em.inputs['Color'].is_linked else em.inputs['Color'].default_value
            b = nt.nodes.new('ShaderNodeBsdfPrincipled'); b.inputs['Base Color'].default_value = (0, 0, 0, 1)
            b.inputs['Emission Color'].default_value = tuple(col); b.inputs['Emission Strength'].default_value = 1
            nt.links.new(b.outputs['BSDF'], out.inputs['Surface']); print(f'GLOW {m.name}')
        for n in [n for n in nt.nodes if n.type == 'MIX' and n.data_type == 'RGBA' and n.blend_type == 'MIX' and n.outputs[2].is_linked]:
            fac, a, b = n.inputs[0], n.inputs[6], n.inputs[7]
            tex = lambda s: s.links[0].from_node if s.is_linked and s.links[0].from_node.type == 'TEX_IMAGE' else None
            ta, tb = tex(a), tex(b)
            if ta and tb and not fac.is_linked: keep = ta if fac.default_value < 0.5 else tb
            elif tb and not ta and not a.is_linked:
                img = tb.image
                if not img or not img.size[0]:
                    for l in list(n.outputs[2].links): l.to_socket.default_value = a.default_value; nt.links.remove(l)
                    nt.nodes.remove(n); continue
                px = np.empty(img.size[0] * img.size[1] * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(-1, 4)
                if fac.is_linked and fac.links[0].from_node == tb and fac.links[0].from_socket.name == 'Alpha': f = px[:, 3:4]
                elif not fac.is_linked: f = np.full((len(px), 1), fac.default_value, np.float32)
                else: continue
                bg = to_srgb(np.array(a.default_value[:3], np.float32)) if img.colorspace_settings.name == 'sRGB' else np.array(a.default_value[:3], np.float32)
                px[:, :3] = bg * (1 - f) + px[:, :3] * f; px[:, 3] = 1
                new = bpy.data.images.new(img.name + ' flat', img.size[0], img.size[1]); new.pixels.foreach_set(px.ravel())
                path = os.path.join(TMP, new.name.replace('/', '_') + '.png'); new.filepath_raw = path; new.file_format = 'PNG'; new.save()
                keep = nt.nodes.new('ShaderNodeTexImage'); keep.image = bpy.data.images.load(path); keep.image.name = new.name; bpy.data.images.remove(new)
            else: continue
            for l in list(n.outputs[2].links): nt.links.new(keep.outputs['Color'], l.to_socket)
            nt.nodes.remove(n)

def export(path, **kw):
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=False, export_apply=True, export_cameras=False, export_lights=False,
                              export_animations=False, export_skins=False, export_morph=False, export_extras=False, export_vertex_color='NONE', **kw)
    print(f'BUILT {os.path.basename(path)}: {os.path.getsize(path) / 1e6:.2f} MB, {len(bpy.data.objects)} objects, {sum(tris(o) for o in bpy.data.objects)} triangles')

# ---------- drawn ----------
find_textures(); MAIN = bpy.data.filepath
load()
for o in sorted(bpy.data.objects, key=tris, reverse=True)[:8]: print(f'HEAVY {o.name}: {tris(o)}')
for o in bpy.data.objects:
    t = prefix(o.name, DISPLAY_TRIS)
    if t: decimate(o, t)
    m = prefix(o.name, BOXED)
    if m: box(o, *m); print(f'BOXED {o.name}: {tris(o)}')
flatten_materials()
bpy.ops.object.select_all(action='SELECT'); bpy.context.view_layer.objects.active = bpy.data.objects[0]; bpy.ops.object.join()
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='MATERIAL'); bpy.ops.object.mode_set(mode='OBJECT')
for o in bpy.data.objects:
    if o.data.materials: o.name = 'M ' + o.data.materials[0].name
print('MATERIALS', sorted(o.name for o in bpy.data.objects))
USED = {n.image for o in bpy.data.objects for m in o.data.materials if m and m.node_tree for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image}
for img in list(USED):
    if img.type not in ('IMAGE', 'UV_TEST'): continue
    if img.size[0] == 0: print(f'MISSING texture {img.name} ({img.filepath})'); continue
    size = prefix(img.name, TEX_SIZE) or DEFAULT_TEX
    if max(img.size) > size: img.scale(min(size, img.size[0]), min(size, img.size[1]))
    alpha = img.name.startswith('theshining')
    path = os.path.join(TMP, img.name.replace('/', '_') + ' small' + ('.png' if alpha else '.jpg'))
    img.file_format = 'PNG' if alpha else 'JPEG'; img.save(filepath=path, quality=85)
    new = bpy.data.images.load(path); new.colorspace_settings.name = img.colorspace_settings.name; new.name = img.name + ' small'; img.user_remap(new)
export(os.path.join(OUT, 'Newmap_props.glb'), export_image_format='AUTO', export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
       export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'props.blend'), copy=True)

# ---------- collision ----------
bpy.ops.wm.open_mainfile(filepath=MAIN); load()
for o in list(bpy.data.objects):
    name = o.name
    skip = name in WALK_THROUGH or any(name == s or name.startswith(s + ' ') or name.startswith(s + '.') or (len(s) > 2 and name.startswith(s)) for s in COL_SKIP)
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    lo = Vector([min(v[i] for v in bb) for i in range(3)]); hi = Vector([max(v[i] for v in bb) for i in range(3)]); size = hi - lo
    if name in COL_BOX: lo, hi = (Vector(c) for c in COL_BOX[name]); size = hi - lo
    bpy.data.objects.remove(o, do_unlink=True)
    if skip or size.z < 0.4 or max(size.x, size.y) < 0.3: continue
    bpy.ops.mesh.primitive_cube_add(location=(lo + hi) / 2); box = bpy.context.object; box.scale = size / 2
    bpy.ops.object.transform_apply(scale=True); box.name = 'Box ' + name
print('BOXES', sorted(o.name[4:] for o in bpy.data.objects))
export(os.path.join(OUT, 'Newmap_props_col.glb'), export_materials='PLACEHOLDER', export_texcoords=False, export_normals=False)
