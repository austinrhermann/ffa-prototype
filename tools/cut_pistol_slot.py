# Cut the D battery's slot into the top of the Laser Pistol (models/Laser_Pistol.glb), like the Carbine's.
# The battery (index.html, RLS.pistol: at [0, 0.052, -0.03], the D battery's mesh 0.069 x 0.06 x 0.12) sits in it. The slot is a
# shallow notch, open at both sides (the battery shows from the side) with a floor, so an empty gun shows no insides.
# Run: /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/cut_pistol_slot.py
# (Run it on the model as it was before the cut: git checkout e54822c -- models/Laser_Pistol.glb)
import bpy, bmesh, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = os.path.join(ROOT, 'models', 'Laser_Pistol.glb')

# The slot in the glTF's frame (+y up, +z the muzzle): from just under the battery's bottom up past the top of the gun
X = 0.045                     # right through the sides (the body is 0.0289 each side)
Y0, Y1 = 0.042, 0.12          # the floor, 2.8 cm under the top (0.07); the battery's bottom (0.0222) is hidden under it
Z0, Z1 = -0.0925, 0.0325      # the battery runs from -0.0903 to 0.0303

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=PATH)
gun = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
bpy.context.view_layer.objects.active = gun # (the import splits the vertices at seams: whole again, it is closed, and the cut gets walls and a floor; the model's own normals are kept)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode='OBJECT')
# The body, barrel and grip were each modelled hollow (an outer skin and an inner one facing in): drop the inner skins (the pieces
# that enclose a negative volume), never seen from outside, so the parts are solid and the slot's floor and ends are closed walls
bm = bmesh.new(); bm.from_mesh(gun.data); seen = set(); drop = []
for f in bm.faces:
    if f in seen: continue
    part, stack = [], [f]; seen.add(f)
    while stack:
        x = stack.pop(); part.append(x)
        for e in x.edges:
            for g in e.link_faces:
                if g not in seen: seen.add(g); stack.append(g)
    if sum(g.calc_area() * g.normal.dot(g.calc_center_median()) for g in part) < 0: drop += part
bmesh.ops.delete(bm, geom=drop, context='FACES'); bm.to_mesh(gun.data); bm.free()
print('inner skins dropped:', len(drop), 'faces')

# Blender is z-up: glTF (x, y, z) is Blender (x, -z, y)
bpy.ops.mesh.primitive_cube_add(size=1)
cut = bpy.context.active_object
cut.scale = (2 * X, Z1 - Z0, Y1 - Y0)
cut.location = (0, -(Z0 + Z1) / 2, (Y0 + Y1) / 2)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

m = gun.modifiers.new('slot', 'BOOLEAN')
m.operation = 'DIFFERENCE'; m.solver = 'EXACT'; m.object = cut
m.use_self = True # (the barrel and grip are pieces of their own, overlapping the body: cut as one solid)
bpy.context.view_layer.objects.active = gun
bpy.ops.object.modifier_apply(modifier=m.name)
bpy.data.objects.remove(cut, do_unlink=True)
bpy.ops.object.shade_auto_smooth(angle=0.35) # (the cut loses the model's normals: flat faces sharp, the barrel round; the grip's 25 degree lean stays a hard edge)

bpy.ops.object.select_all(action='DESELECT')
gun.select_set(True)
bpy.ops.export_scene.gltf(filepath=PATH, export_format='GLB', use_selection=True, export_animations=False, export_apply=True)
print('cut', gun.name, len(gun.data.polygons), 'faces')
