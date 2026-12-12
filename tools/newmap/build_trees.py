# The new map's trees from James's "Game Trees" collection: Newmap_trees.glb (drawn: every tree where he put it, each model's mesh stored once,
# the game draws all copies of a model as one instanced mesh) and Newmap_trees_col.glb (collided with: every tree's own mesh, where it stands,
# merged into one; the palms have none for now). Trees block walking, bullets and sight alike.
# Run: Blender -b --factory-startup -P build_trees.py -- SRC.blend OUT_DIR   (SRC: a .blend holding the collection's objects, linked duplicates kept)
import bpy,bmesh,sys,os,time
_a=sys.argv[sys.argv.index('--')+1:]; SRC,OUT=_a[:2]; os.makedirs(OUT,exist_ok=True)
t0=time.time(); log=lambda *a:print('TREES',*a,round(time.time()-t0),'s',flush=True)
bpy.ops.wm.read_homefile(use_empty=True); D=bpy.data; C=bpy.context
with D.libraries.load(SRC) as (a,b): b.objects=[n for n in a.objects if n!='Set - collision']
trees=[o for o in b.objects if o and o.type=='MESH']
draw=C.scene
for o in trees: draw.collection.objects.link(o)
# each model's modifiers (Smooth by Angle) applied once, onto the mesh every copy shares
done={}
for o in trees:
    if o.data.name not in done:
        dg=C.evaluated_depsgraph_get(); m=D.meshes.new_from_object(o.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg); m.name=o.data.name; done[o.data.name]=(o.data,m)
for o in trees:
    o.data=done[o.data.name][1]; o.modifiers.clear()
palm=lambda o: o.name.startswith('Palm') or any(s.material and s.material.name.startswith('Pineapple') for s in o.material_slots)
# colours: kept only where a material draws with them (the palm's LeafColor, the flame tree's Color), and then marked for the game
used={}
for m in D.materials:
    if not m.node_tree: continue
    for n in m.node_tree.nodes:
        if n.type=='VERTEX_COLOR' and n.outputs[0].is_linked: used[m.name]=n.layer_name or None
        if n.type=='ATTRIBUTE' and n.outputs['Color'].is_linked: used[m.name]=n.attribute_name
for me in {o.data for o in trees}:
    want=[used[m.name] for m in me.materials if m and m.name in used]
    if want:
        nm=want[0] if want[0] and want[0] in me.color_attributes else me.color_attributes[0].name
        for x in [c.name for c in me.color_attributes if c.name!=nm]: me.color_attributes.remove(me.color_attributes[x])
        me.color_attributes.active_color=me.color_attributes[nm]
    else:
        for x in [c.name for c in me.color_attributes]: me.color_attributes.remove(me.color_attributes[x])
for o in trees:
    o['tree']=o.data.name
    if o.data.color_attributes: o['vertexColor']=1
for im in D.images:
    if im.size[0]>512: k=512/max(im.size); im.scale(max(1,round(im.size[0]*k)),max(1,round(im.size[1]*k)))
log('trees',len(trees),'models',len(done),'with colours',[o.name for o in trees if 'vertexColor' in o.keys()])
# collision: every tree's own mesh where it stands, merged into one (palms: none)
bm=bmesh.new(); n=0
for o in trees:
    if palm(o): continue
    t=o.data.copy(); t.transform(o.matrix_world)
    if o.matrix_world.determinant()<0: t.flip_normals()
    bm.from_mesh(t); D.meshes.remove(t); n+=1
bmesh.ops.triangulate(bm,faces=bm.faces[:])
CM=D.meshes.new('Trees'); bm.to_mesh(CM); bm.free()
for a in [a.name for a in CM.color_attributes]: CM.color_attributes.remove(CM.color_attributes[a])
for u in [u.name for u in CM.uv_layers]: CM.uv_layers.remove(CM.uv_layers[u])
CM.materials.clear(); CM.materials.append(D.materials.new('Col'))
col=D.scenes.new('col'); col.collection.objects.link(D.objects.new('Trees',CM))
log('collision trees',n,'tris',len(CM.polygons))
def exp(sc,path,**k):
    C.window.scene=sc
    bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_active_scene=True,export_apply=False,export_cameras=False,export_lights=False,export_animations=False,export_skins=False,export_morph=False,export_extras=True,**k)
    log('wrote',os.path.basename(path),round(os.path.getsize(path)/1e6,2),'MB')
exp(draw,os.path.join(OUT,'Newmap_trees.glb'),export_texcoords=True,export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_image_format='JPEG',export_jpeg_quality=88)
exp(col,os.path.join(OUT,'Newmap_trees_col.glb'),export_texcoords=False,export_normals=False,export_vertex_color='NONE',export_materials='EXPORT')
