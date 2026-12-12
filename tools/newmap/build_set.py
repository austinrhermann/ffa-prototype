# The new map's files from James's joined set: Newmap.glb (drawn: the set, with its vertex paint, and the sea),
# Newmap_col.glb (collided with: the same set with its stairs as ramps, the sea, and the old bounds, shallows floor and edge ledge)
# and Newmap_sun.png (the sun grid). Run: Blender -b --factory-startup -P build_set.py -- SRC.blend OLD_MODELS_DIR OUT_DIR [FORT.blend]
# FORT.blend: James's fort pieces ("fort - courtyard", "Fort- Battery Room", "Fort- Tower", "Stairs"): the set's points on them are marked as fort (the paint's
# alpha), which the game speckles more than the ground
import bpy,bmesh,numpy as np,sys,math,os,time,struct,zlib
from mathutils import Vector
from mathutils.bvhtree import BVHTree
_a=sys.argv[sys.argv.index('--')+1:]
TEX=None
if '--tex' in _a: i_=_a.index('--tex'); TEX=_a[i_+1]; del _a[i_:i_+2] # (--tex IMAGE: the set's painted texture, on its UV map "Bake": drawn with it, 4096 JPEG, instead of the vertex paint)
SHADOW=None
if '--shadow' in _a: i_=_a.index('--shadow'); SHADOW=_a[i_+1]; del _a[i_:i_+2] # (--shadow IMAGE: bake_shadows.py's Set_shadow.png, the sun's shadows on the same UV map: the game multiplies its sunlight by it; and its Newmap_sun.png, with the trees in, is used)
SRC,OLD,OUT=_a[:3]; FORT=_a[3] if len(_a)>3 else None; os.makedirs(OUT,exist_ok=True)
t0=time.time(); log=lambda *a:print('SET',*a,round(time.time()-t0),'s',flush=True)
bpy.ops.wm.read_homefile(use_empty=True); D=bpy.data; C=bpy.context
with D.libraries.load(SRC) as (a,b): b.objects=['Set - collision']
R=b.objects[0].data.copy(); R.name='Set'
_b=bmesh.new(); _b.from_mesh(R)
_closed=not any(e.is_boundary or len(e.link_faces)>2 for e in _b.edges) and all(v.is_manifold for v in _b.verts)
if not _closed: bmesh.ops.remove_doubles(_b,verts=_b.verts[:],dist=.001); bmesh.ops.dissolve_degenerate(_b,edges=_b.edges[:],dist=1e-4) # (only for a set that isn't closed: welding a closed one can pinch it)
for _ in range(3 if not _closed else 0):
    _s=[f for f in _b.faces if all(e.is_boundary for e in f.edges)]
    if _s: bmesh.ops.delete(_b,geom=_s,context='FACES')
bmesh.ops.delete(_b,geom=[v for v in _b.verts if not v.link_faces],context='VERTS')
_e=[e for e in _b.edges if e.is_boundary]
if _e: bmesh.ops.holes_fill(_b,edges=_e,sides=0)
_b.to_mesh(R); _b.free() # (a few slivers, merged: the cleanup in Blender had opened them)
def st(m):
    bm=bmesh.new(); bm.from_mesh(m); s={'faces':len(bm.faces),'tris':sum(len(f.verts)-2 for f in bm.faces),'open':sum(e.is_boundary for e in bm.edges),'multi':sum(len(e.link_faces)>2 for e in bm.edges)}; bm.free(); return s
log('render',st(R))
# ---- ramps over the three flights of steps: x span, the floor at the bottom (y,z), the landing's front edge at the top (y,z), the ramp's underside
FLIGHTS=[((6.385,7.525),(-4.43,37.06),(0.19,40.52),37.0),   # the Stairs, first flight (up towards +y)
         ((3.095,4.245),(-0.17,40.52),(-4.36,43.95),40.47),  # the Stairs, second flight (back towards -y)
         ((-4.965,-3.595),(-0.47,33.5),(4.12,37.08),33.45)]  # the courtyard's steps
LIFT=0.08 # (clear of every step edge: one just under the ramp leaves slivers steep enough to count as walls)
def ramp(f): # the hull of the floor at the bottom, every step's front edge and the landing's, all LIFT up: nothing of the steps pokes through its top
    (x0,x1),(ys,zs),(ye,ze),zb=f; d=1 if ye>ys else -1; lo,hi=min(ys,ye),max(ys,ye)
    pts=[(ys,zs),(ye,ze)]
    for p in R.polygons:
        c=p.center
        if p.normal.z>.98 and x0<c.x<x1 and lo<c.y<hi and zs+.05<c.z<ze-.05:
            ys_=[R.vertices[v].co.y for v in p.vertices]; e_=min(ys_) if d>0 else max(ys_)
            if lo<=e_<=hi and p.area<.8: pts.append((e_,c.z)) # (a tread: small, its front edge within the flight)
    bm=bmesh.new()
    for y,z in pts:
        for x in (x0,x1): bm.verts.new((x,y,z+LIFT)); bm.verts.new((x,y,zb))
    bmesh.ops.convex_hull(bm,input=bm.verts[:]); m=D.meshes.new('ramp'); bm.to_mesh(m); bm.free(); log('ramp',f[0],'step edges',len(pts)-2); return m
sc=C.scene; host=D.objects.new('_h',R.copy()); sc.collection.objects.link(host)
for i,f in enumerate(FLIGHTS):
    r=D.objects.new('_r%d'%i,ramp(f)); sc.collection.objects.link(r); md=host.modifiers.new('u%d'%i,'BOOLEAN'); md.solver='MANIFOLD'; md.operation='UNION'; md.object=r
dg=C.evaluated_depsgraph_get(); CM=D.meshes.new_from_object(host.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg); CM.name='Set_col'
if len(CM.polygons)<len(R.polygons)*0.5: # (the manifold solver gives back only the ramps when the set isn't quite closed: the exact one copes)
    log('manifold union failed, using exact'); D.meshes.remove(CM)
    for m_ in host.modifiers: m_.solver='EXACT'
    dg=C.evaluated_depsgraph_get(); CM=D.meshes.new_from_object(host.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg); CM.name='Set_col'
for o in list(D.objects): D.objects.remove(o)
log('collision',st(CM))
# ---- old parts kept: the sea (drawn and collided), bounds, shallows floor, edge ledge
def imp(p):
    s=set(D.objects); bpy.ops.import_scene.gltf(filepath=p); return [o for o in D.objects if o not in s]
old_draw=imp(os.path.join(OLD,'Newmap.glb')); old_col=imp(os.path.join(OLD,'Newmap_col.glb'))
keep_d={o.name:o for o in old_draw if o.type=='MESH' and o.name.startswith('Water')}
keep_c={o.name:o for o in old_col if o.type=='MESH' and o.name.split('.')[0] in ('Water','Bounds','Shallows','Edge_ledge')}
log('kept drawn',list(keep_d),'kept collision',{k:dict(o.items()) for k,o in keep_c.items()})
draw=D.scenes.new('draw'); col=D.scenes.new('col')
for o in keep_d.values():
    for c in list(o.users_collection): c.objects.unlink(o)
    draw.collection.objects.link(o)
for o in keep_c.values():
    for c in list(o.users_collection): c.objects.unlink(o)
    col.collection.objects.link(o)
for o in list(D.objects):
    if o.name not in draw.objects and o.name not in col.objects: D.objects.remove(o)
# ---- the set's look: one plain material, its colour from the vertex paint
m=D.materials.new('Set'); m.use_backface_culling=True; m.use_nodes=True; nt=m.node_tree; bs=nt.nodes['Principled BSDF']; bs.inputs['Roughness'].default_value=1; bs.inputs['Metallic'].default_value=0
ca=nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name='Paint'; nt.links.new(ca.outputs['Color'],bs.inputs['Base Color'])
if TEX and 'Bake' in R.uv_layers:
    im=D.images.load(TEX); im.scale(4096,4096); im.file_format='JPEG'; im.name='Set_baked'
    tx=nt.nodes.new('ShaderNodeTexImage'); tx.image=im; nt.links.new(tx.outputs['Color'],bs.inputs['Base Color'])
    for u in [u.name for u in R.uv_layers if u.name!='Bake']: R.uv_layers.remove(R.uv_layers[u])
    log('texture',TEX,'at 4096')
    if SHADOW: # (the glTF exporter's occlusion: a node group of this name, its Occlusion input)
        g=D.node_groups.new('glTF Material Output','ShaderNodeTree'); g.interface.new_socket('Occlusion',in_out='INPUT',socket_type='NodeSocketFloat')
        gn=nt.nodes.new('ShaderNodeGroup'); gn.node_tree=g; si=D.images.load(SHADOW); si.colorspace_settings.name='Non-Color'; si.file_format='JPEG'; si.name='Set_shadow'
        st_=nt.nodes.new('ShaderNodeTexImage'); st_.image=si; sp_=nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(st_.outputs['Color'],sp_.inputs[0]); nt.links.new(sp_.outputs[0],gn.inputs['Occlusion'])
        log('shadow',SHADOW,list(si.size))
else: TEX=None
R.materials.clear(); R.materials.append(m); R.color_attributes.active_color=R.color_attributes['Paint']
# points the join left unpainted (all zero, see-through): the average of their painted neighbours
_c=np.empty(len(R.vertices)*4,np.float32); R.color_attributes['Paint'].data.foreach_get('color',_c); _c=_c.reshape(-1,4)
_E=np.empty(len(R.edges)*2,np.int64); R.edges.foreach_get('vertices',_E); _E=_E.reshape(-1,2); _ok=_c[:,3]>.5; log('unpainted points',int((~_ok).sum()))
for _ in range(200):
    if _ok.all(): break
    s_=np.zeros((len(_c),3)); n_=np.zeros(len(_c))
    for a_,b_ in ((0,1),(1,0)):
        k_=_ok[_E[:,a_]]; np.add.at(s_,_E[k_,b_],_c[_E[k_,a_],:3]); np.add.at(n_,_E[k_,b_],1)
    nw=(~_ok)&(n_>0); _c[nw,:3]=s_[nw]/n_[nw,None]; _c[nw,3]=1; _ok|=nw
_c[~_ok]=(.5,.5,.5,1)
# the fort's points: alpha 1 (on one of the fort pieces, within 5 cm), the ground's 0
_c[:,3]=0
if FORT:
    with D.libraries.load(FORT) as (a_,b_): b_.objects=[n for n in a_.objects if n in ('fort - courtyard','Fort- Battery Room','Fort- Tower','Stairs')]
    _dg=C.evaluated_depsgraph_get(); _V=np.empty(len(R.vertices)*3); R.vertices.foreach_get('co',_V); _V=_V.reshape(-1,3); _f=np.zeros(len(_V),bool)
    for _o in b_.objects:
        C.scene.collection.objects.link(_o); _dg=C.evaluated_depsgraph_get(); _m=D.meshes.new_from_object(_o.evaluated_get(_dg)); _m.transform(_o.matrix_world)
        _B=BVHTree.FromPolygons([v.co[:] for v in _m.vertices],[p.vertices[:] for p in _m.polygons]); lo_,hi_=np.min([v.co[:] for v in _m.vertices],0)-.1,np.max([v.co[:] for v in _m.vertices],0)+.1
        for i in np.where(np.all((_V>lo_)&(_V<hi_),1))[0]:
            h=_B.find_nearest(Vector(_V[i]),.05)
            if h[0] is not None: _f[i]=True
        C.scene.collection.objects.unlink(_o)
    _c[_f,3]=1; log('fort points',int(_f.sum()),'of',len(_f))
R.color_attributes['Paint'].data.foreach_set('color',_c.ravel())
_pa=R.color_attributes['Paint']; R.color_attributes.active_color=_pa; R.color_attributes.render_color_index=[x.name for x in R.color_attributes].index('Paint') # (the export takes the active layer: make it Paint, whatever the source had)
for a in [a.name for a in R.color_attributes if a.name!='Paint']: R.color_attributes.remove(R.color_attributes[a])
_so=D.objects.new('Set',R); _so['vertexPaint']=1; draw.collection.objects.link(_so) # (the game keeps the colours of a mesh marked so)
cm=D.materials.new('Col'); CM.materials.clear(); CM.materials.append(cm)
for a in [a.name for a in CM.color_attributes]: CM.color_attributes.remove(CM.color_attributes[a])
col.collection.objects.link(D.objects.new('Set',CM))
# ---- the sun grid (as tools/newmap/assemble.py made it, from what's drawn now: the set); with --shadow, bake_shadows.py's (the set and the trees) instead
import shutil
if SHADOW: shutil.copy(os.path.join(os.path.dirname(SHADOW),'Newmap_sun.png'),os.path.join(OUT,'Newmap_sun.png')); log('sun grid from',os.path.dirname(SHADOW))
V=np.empty(len(R.vertices)*3); R.vertices.foreach_get('co',V); T=BVHTree.FromPolygons(V.reshape(-1,3).tolist(),[p.vertices[:] for p in R.polygons])
az,el=math.radians(69),math.radians(39); S=Vector((math.cos(el)*math.sin(az),-math.cos(el)*math.cos(az),math.sin(el)))
lo=(-58.,-1.,-10.); n=(227,117,233); cell=.5; cols=11; lit=np.zeros((n[1],n[2],n[0]),np.uint8); un=np.zeros(lit.shape,bool); rc=T.ray_cast
for j in range(n[1] if not SHADOW else 0):
    for k in range(n[2]):
        for i in range(n[0]):
            p=Vector((lo[0]+i*cell,-(lo[2]+k*cell),lo[1]+j*cell))+S*.02; h=rc(p,S,400)[0]
            if h is None: lit[j,k,i]=255
            elif (h-p).length<.35: un[j,k,i]=True
    if j%20==0: log('sun row',j)
for _ in range(2):
    nb=np.zeros_like(lit)
    for ax in range(3):
        for sh in(1,-1): nb=np.maximum(nb,np.where(np.roll(un,sh,ax),0,np.roll(lit,sh,ax)))
    lit=np.where(un,nb,lit); un[:]=False
if not SHADOW:
  rows=math.ceil(n[1]/cols); at=np.zeros((rows*n[2],cols*n[0]),np.uint8)
  for j in range(n[1]): r_,c_=divmod(j,cols); at[r_*n[2]:(r_+1)*n[2],c_*n[0]:(c_+1)*n[0]]=lit[j]
  hh,ww=at.shape; raw=b''.join(b'\x00'+at[y].tobytes() for y in range(hh)); ch=lambda t,d:struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
  open(os.path.join(OUT,'Newmap_sun.png'),'wb').write(b'\x89PNG\r\n\x1a\n'+ch(b'IHDR',struct.pack('>IIBBBBB',ww,hh,8,0,0,0,0))+ch(b'IDAT',zlib.compress(raw,9))+ch(b'IEND',b'')); log('sun grid',at.shape,'lit',round((lit>127).mean(),2))
# ---- export
def exp(sc,path,**k):
    C.window.scene=sc
    bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_active_scene=True,export_apply=False,export_cameras=False,export_lights=False,export_animations=False,export_skins=False,export_morph=False,**k)
    log('wrote',os.path.basename(path),round(os.path.getsize(path)/1e6,2),'MB',[o.name for o in sc.objects])
exp(draw,os.path.join(OUT,'Newmap.glb'),export_extras=True,export_texcoords=bool(TEX),export_image_format='JPEG',export_jpeg_quality=88,export_vertex_color='ACTIVE',export_all_vertex_colors=False) # (no Draco: it spoilt the colours)
for o in list(draw.objects): o.name='_d_'+o.name
for o in list(col.objects): o.name=o.name.split('.')[0]
exp(col,os.path.join(OUT,'Newmap_col.glb'),export_extras=True,export_texcoords=False,export_normals=False,export_vertex_color='NONE',export_materials='EXPORT')
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,'parts.blend'))
