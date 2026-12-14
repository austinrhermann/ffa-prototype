# The new map's sun, baked (2026-12-11): the shadows of the set and James's trees, from the game's one sun (az 69, el 39: LOOK_DEFAULT; or SRC's own sun object, if it has one), onto the set's UV map
# "Bake" as Set_shadow.png (white lit, black shaded), and the sun grid (Newmap_sun.png: what lights characters, pickups and the trees) made again with the trees in it.
# (2026-12-11, later: baked as direct light, lit over unshadowed, in place of Blender's SHADOW bake, which was noisy and wrong in places.)
# Run (Cycles, on the GPU if Blender has one set up: so no --factory-startup):
#   Blender -b -P bake_shadows.py -- SRC.blend OUT_DIR [SIZE]   (SRC: "Set - collision", the set with its UV map "Bake", and the "Game Trees" objects)
# then build_set.py with --shadow OUT_DIR/Set_shadow.png puts it on the set, which the game multiplies its sunlight by.
import bpy,sys,os,math,time,struct,zlib,numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
_a=sys.argv[sys.argv.index('--')+1:]; SRC,OUT=_a[:2]; SIZE=int(_a[2]) if len(_a)>2 else 4096; os.makedirs(OUT,exist_ok=True)
t0=time.time(); log=lambda *a:print('SHADOW',*a,round(time.time()-t0),'s',flush=True)
prefs=bpy.context.preferences
bpy.ops.wm.read_homefile(use_empty=True); D=bpy.data; C=bpy.context; sc=C.scene
with D.libraries.load(SRC) as (a,b): b.objects=list(a.objects)
objs=[o for o in b.objects if o and o.type=='MESH']
for o in objs: sc.collection.objects.link(o)
S_=objs[[o.name for o in objs].index('Set - collision')]; trees=[o for o in objs if o is not S_]
az,el=math.radians(69),math.radians(39); S=Vector((math.cos(el)*math.sin(az),-math.cos(el)*math.cos(az),math.sin(el))) # (toward the sun, Blender's axes)
_sun=[o for o in b.objects if o and o.type=='LIGHT' and o.data.type=='SUN']
if _sun: # (2026-12-14: SRC's own sun, if it has one, sets the angle: put the same az/el in the level's look, index.html)
    S=(_sun[0].matrix_basis.to_3x3()@Vector((0,0,1))).normalized(); log('sun from',_sun[0].name,'az',round(math.degrees(math.atan2(S.x,-S.y)),1),'el',round(math.degrees(math.asin(S.z)),1))
sun=D.objects.new('Sun',D.lights.new('Sun','SUN')); sun.data.energy=1; sun.data.angle=0; sc.collection.objects.link(sun) # a hard sun: no noise, edges smoothed by the samples
sun.rotation_euler=(-S).to_track_quat('-Z','Y').to_euler()
sc.render.engine='CYCLES'; cy=sc.cycles; cy.samples=16; cy.use_denoising=False
try:
    cp=prefs.addons['cycles'].preferences; cp.compute_device_type='METAL'; cp.get_devices(); [setattr(d,'use',True) for d in cp.devices]; cy.device='GPU'; log('GPU',[d.name for d in cp.devices if d.use])
except Exception as e: log('CPU',e)
me=S_.data; me.uv_layers.active=me.uv_layers['Bake']
img=D.images.new('Set_shadow',SIZE,SIZE,alpha=False); img.colorspace_settings.name='Non-Color'
m=D.materials.new('bake'); m.use_nodes=True; nt=m.node_tree; tx=nt.nodes.new('ShaderNodeTexImage'); tx.image=img; nt.nodes.active=tx
S_.data.materials.clear(); S_.data.materials.append(m)
for o in objs: o.select_set(False)
S_.select_set(True); C.view_layer.objects.active=S_
sc.render.bake.margin=max(4,SIZE//512); sc.render.bake.target='IMAGE_TEXTURES'
# Blender's own SHADOW bake came out wrong here (2026-12-11: the courtyard floor, in the walls' shadow in any render, baked as lit grain). So: direct sunlight is baked
# twice, once as it is and once with nothing casting shadows, and the first divided by the second leaves only the shadow (the game does its own facing the sun).
def bake():
    bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT'}); px=np.empty(SIZE*SIZE*4,np.float32); img.pixels.foreach_get(px); return px[0::4].copy()
lit=bake(); log('baked lit',SIZE)
for o in objs: o.visible_shadow=False
full=bake(); log('baked unshadowed')
for o in objs: o.visible_shadow=True
sh=np.where(full>full.max()*.02,np.clip(lit/np.maximum(full,1e-6),0,1),0.).astype(np.float32)
px=np.ones(SIZE*SIZE*4,np.float32); px[0::4]=px[1::4]=px[2::4]=sh; img.pixels.foreach_set(px)
img.filepath_raw=os.path.join(OUT,'Set_shadow.png'); img.file_format='PNG'; sc.render.image_settings.color_mode='BW'; img.save(); log('saved Set_shadow.png')
log('lit share of texels',round(float((sh>.5).mean()),2))
# ---- the sun grids: as build_set.py makes them. Newmap_sun.png has the trees (for characters and pickups); Newmap_sun_set.png lights the trees themselves:
# the set's shadows and the other trees', but a tree's own leaves within NEAR of a point don't count (in the full grid the trees shaded themselves in 0.5 m blotches).
# (2026-12-14: the grid made bigger, to hold every tree whole: past its edges everything counts as lit. Keep LO, N and COLS the same as the level's sun in index.html.)
LO=(-68.,-1.,-25.); N=(261,143,287); CELL=.5; COLS=12; NEAR=2.0
def bvh(objs):
    dg=C.evaluated_depsgraph_get(); V=[];F=[]
    for o in objs:
        mm=D.meshes.new_from_object(o.evaluated_get(dg)); mm.transform(o.matrix_world); n=len(V); V+= [v.co[:] for v in mm.vertices]; F+=[[i+n for i in p.vertices] for p in mm.polygons]; D.meshes.remove(mm)
    return BVHTree.FromPolygons(V,F)
def grid(objs,fname,far=None):
    T=bvh(objs); FT=far and bvh(far); lo,n,cell,cols=LO,N,CELL,COLS; lit=np.zeros((n[1],n[2],n[0]),np.uint8); un=np.zeros(lit.shape,bool); rc=T.ray_cast
    def farHit(p): # a tree's leaves past NEAR along the ray (the ones nearer are skipped through)
        q=p
        for _ in range(30):
            h=FT.ray_cast(q,S,400)[0]
            if h is None: return False
            if (h-p).length>NEAR: return True
            q=h+S*.01
        return True
    for j in range(n[1]):
        for k in range(n[2]):
            for i in range(n[0]):
                p=Vector((lo[0]+i*cell,-(lo[2]+k*cell),lo[1]+j*cell))+S*.02; h=rc(p,S,400)[0]
                if h is None: lit[j,k,i]=0 if FT and farHit(p) else 255
                elif (h-p).length<.35: un[j,k,i]=True
    for _ in range(2):
        nb=np.zeros_like(lit)
        for ax in range(3):
            for sh in(1,-1): nb=np.maximum(nb,np.where(np.roll(un,sh,ax),0,np.roll(lit,sh,ax)))
        lit=np.where(un,nb,lit); un[:]=False
    rows=math.ceil(n[1]/cols); at=np.zeros((rows*n[2],cols*n[0]),np.uint8)
    for j in range(n[1]): r_,c_=divmod(j,cols); at[r_*n[2]:(r_+1)*n[2],c_*n[0]:(c_+1)*n[0]]=lit[j]
    hh,ww=at.shape; raw=b''.join(b'\x00'+at[y].tobytes() for y in range(hh)); ch=lambda t,d:struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
    open(os.path.join(OUT,fname),'wb').write(b'\x89PNG\r\n\x1a\n'+ch(b'IHDR',struct.pack('>IIBBBBB',ww,hh,8,0,0,0,0))+ch(b'IDAT',zlib.compress(raw,9))+ch(b'IEND',b'')); log(fname,'lit',round((lit>127).mean(),2))
grid(objs,'Newmap_sun.png'); grid([S_],'Newmap_sun_set.png',trees)
