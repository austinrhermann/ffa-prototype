import bpy,bmesh,numpy as np,sys,math,os,time,struct,zlib
sys.path.insert(0,'.'); from vols import *
from mathutils import Vector,Matrix
from mathutils.bvhtree import BVHTree
W='/PATH/TO/BUILD/'; GM="/PATH/TO/FPS/ffa-prototype/models/"
t0=time.time(); log=lambda *a:print('ASM',*a,round(time.time()-t0),'s',flush=True)
dg=bpy.context.evaluated_depsgraph_get(); D=bpy.data; src=bpy.context.scene
def ev(o): m=D.meshes.new_from_object(o.evaluated_get(dg),depsgraph=dg); m.transform(o.matrix_world); return m
for _m in D.objects['Palm Leaf.001'].modifiers: _m.show_viewport=_m.type=='MIRROR'
dg=bpy.context.evaluated_depsgraph_get(); dg.update()
PALM=[i.matrix_world.copy() for i in dg.object_instances if i.is_instance and i.parent and i.parent.original.name=='Palm Ball']; _l=D.objects['Palm Leaf.001']; LEAF=D.meshes.new_from_object(_l.evaluated_get(dg),depsgraph=dg); log('palm leaves',len(PALM),'faces each',len(LEAF.polygons))
draw=D.scenes.new('draw'); col=D.scenes.new('col')
def put(sc,name,me,mw=None):
    old=D.objects.get(name)
    if old: old.name=name+'_src'
    o=D.objects.new(name,me); sc.collection.objects.link(o)
    if mw is not None: o.matrix_world=mw
    return o
# ---- materials: one small JPEG each
def tex(img,size,q=82):
    n=''.join(c if c.isalnum() else '_' for c in img.name)+'_%d'%size; p=W+'tex/'+n+'.jpg'
    if not os.path.exists(p):
        c=img.copy(); 
        if img.packed_file is None: c.filepath=bpy.path.abspath(img.filepath); c.reload()
        _=c.pixels[0]
        if max(c.size)>size: c.scale(size,size)
        src.render.image_settings.file_format='JPEG'; src.render.image_settings.quality=q; src.view_settings.view_transform='Standard'; src.render.image_settings.color_mode='RGB'
        c.filepath_raw=p; c.file_format='JPEG'; c.save(quality=q)
    return D.images.load(p,check_existing=True)
def mat(name,img=None,rgb=None):
    m=D.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=1; b.inputs['Metallic'].default_value=0; m.use_backface_culling=False
    if img: n=m.node_tree.nodes.new('ShaderNodeTexImage'); n.image=img; m.node_tree.links.new(n.outputs[0],b.inputs['Base Color'])
    else: b.inputs['Base Color'].default_value=(*rgb,1)
    return m
cache={}; SRC={}
def game_mat(m,size=1024):
    if m is None: return cache.setdefault('none',mat('Plain',rgb=(.1,.136,.071)))
    if m.name in cache: return cache[m.name]
    img=None; rgb=(.3,.3,.3)
    for n in m.node_tree.nodes:
        if n.type=='TEX_IMAGE' and n.image and n.image.size[0] and any(l.to_socket.name=='Base Color' for o in n.outputs for l in o.links): img=n.image
        if n.type=='BSDF_PRINCIPLED' and not n.inputs['Base Color'].links: rgb=tuple(n.inputs['Base Color'].default_value[:3])
    cache[m.name]=mat('N '+m.name,tex(img,512 if 'gen_green' in img.name else size) if img else None,rgb); SRC[cache[m.name].name]=(img,512 if img and 'gen_green' in img.name else size); return cache[m.name]
# ---- the ground (drawn and collided with: the same triangles)
L=np.load('lowuv.npz'); g=D.meshes.new('Terrain_new'); g.from_pydata(L['V'].tolist(),[],L['T'].tolist()); u=g.uv_layers.new(name='UVMap'); u.uv.foreach_set('vector',L['UV'][L['T'].ravel()].astype(np.float32).ravel())
g.shade_smooth(); g.normals_split_custom_set_from_vertices(L['N'].astype(float).tolist()); g.materials.append(mat('Terrain_new',D.images.load(W+'t4096.jpg'))); put(draw,'Terrain_new',g)
l=np.load('low.npz'); c=D.meshes.new('Terrain_c'); c.from_pydata(l['V'].tolist(),[],l['T'].tolist()); cm=mat('Col',rgb=(.5,.5,.5)); c.materials.append(cm); put(col,'Terrain',c)
# ---- the courtyard: James's, its inner doorway opened up to a person's size and the tunnel stopped at its mouth
court=ev(D.objects['fort - courtyard']); bm=bmesh.new(); bm.from_mesh(court)
moved=0
for v in bm.verts:
    p=v.co
    if -10.2<p.x<-9.5 and 1.35<p.y<2.25 and 33.4<p.z<35.2:
        p.y=1.21 if p.y<1.81 else 2.41; moved+=1
        if p.z>34.5: p.z=35.56
gone=[f for f in bm.faces if f.calc_center_median().x<-20.3 and not (abs(f.normal.z)>.9 and f.calc_center_median().z<28)]
gone+=[f for f in bm.faces if f.material_index==2 or f.calc_area()<1e-7]
bmesh.ops.delete(bm,geom=list(set(gone)),context='FACES'); log('courtyard: door verts moved',moved,'faces dropped',len(set(gone)))
bm.to_mesh(court); co_mats=list(court.materials)
for i_,m_ in enumerate(co_mats): court.materials[i_]=game_mat(m_,2048 if 'split_1' in m_.name else 1024)
put(draw,'Courtyard_new',court)
# (the new room and the tunnel have no paint of their own yet: plain stone, the fort's colour)
nm0=len(court.materials); pn=0 # (four tones, by the way a face looks: shade in the game has no direction, so one tone read as a flat grey)
for n_,k_ in(('floor',.8),('side',1.),('end',1.28),('ceiling',.55)): court.materials.append(mat('N Fort stone '+n_,rgb=(.42*k_,.345*k_,.31*k_)))
for p in court.polygons:
    c_=p.center
    if (c_.x<-9.4 and c_.z<36.5 and c_.x>-22 and (c_.x<-9.65 or c_.y<2.7) and not(c_.x>-9.5 and (c_.y>2.7 or c_.y<-2.4))) or (-9.75<c_.x<-5.57 and -2.35<c_.y<2.66 and 33.4<c_.z<35.8) or (-5.58<c_.x<-4.97 and -2.33<c_.y<-.25 and 33.4<c_.z<35.9): n_=p.normal; p.material_index=nm0+(0 if n_.z>.6 else 3 if n_.z<-.6 else 1 if abs(n_.x)>abs(n_.y) else 2); pn+=1
log('plain stone faces',pn)
A=(-9.75,-5.74,-2.62,2.66,33.40,36.9); B=(-3.32,.33,5.24,7.62,33.40,36.42)
inb=lambda p,b,e=0:b[0]-e<p.x<b[1]+e and b[2]-e<p.y<b[3]+e and b[4]-e<p.z<b[5]+e
r=bm.copy() if False else bmesh.new(); r.from_mesh(court)
bmesh.ops.delete(r,geom=[f for f in r.faces if not (f.calc_center_median().x<-9.4 and f.calc_center_median().z<36.5 or inb(f.calc_center_median(),A,.03) or inb(f.calc_center_median(),(-5.83,-5.55,-2.3,-.4,33.4,35.8)) or inb(f.calc_center_median(),B,.06))],context='FACES')
# (the west wall's outside, buried in the hill, isn't part of it)
rm=D.meshes.new('NewRoom_c'); r.to_mesh(rm); rm.materials.clear(); rm.materials.append(cm); put(col,'NewRoom',rm); log('room+tunnel collision faces',len(rm.polygons))
# ---- the tunnel's stone mouth and the bunker
def boxes(name,bs):
    b=bmesh.new()
    for x0,x1,y0,y1,z0,z1 in bs:
        vs=[b.verts.new((x,y,z)) for x in(x0,x1) for y in(y0,y1) for z in(z0,z1)]
        for f in((0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)): b.faces.new([vs[i] for i in f])
    bmesh.ops.recalc_face_normals(b,faces=b.faces); m=D.meshes.new(name); b.to_mesh(m); b.free(); return m
fr=boxes('Mouth',[(-20.75,-19.85,-8.75,-8.14,26.2,30.05),(-20.75,-19.85,-6.39,-5.78,26.2,30.05),(-20.82,-19.8,-8.85,-5.68,29.58,30.15)])
stone=mat('N Stone',rgb=(.28,.235,.22)); fr.materials.append(stone); put(draw,'Tunnel_mouth',fr); f2=fr.copy(); f2.materials.clear(); f2.materials.append(cm); put(col,'Tunnel_mouth_c',f2); jb=boxes('Jamb',[(-10.35,-9.35,2.50,3.4,33.0,36.2),(-10.14,-9.58,1.21,2.41,35.56,36.4)]); jb.materials.append(cm); put(col,'Jamb_c',jb); th=boxes('Sill',[(-10.18,-9.54,1.18,2.44,33.2,33.512)]); th.materials.append(stone); put(draw,'Door_sill',th); t2=th.copy(); t2.materials.clear(); t2.materials.append(cm); put(col,'Sill_c',t2)
bk=ev(D.objects['bunker']); bk.materials.clear(); bk.materials.append(mat('N Bunker',rgb=(.2,.2,.19))); put(draw,'Bunker_new',bk); b2=bk.copy(); b2.materials.clear(); b2.materials.append(cm); put(col,'Bunker_c',b2)
w=D.meshes.new('Water'); w.from_pydata([(-4000,-4000,0),(4000,-4000,0),(4000,4000,0),(-4000,4000,0)],[],[(0,1,2,3)]); w.materials.append(mat('water.001',rgb=(.01444,.12744,.36626))); put(draw,'Water',w); wc=put(col,'Water_c',w.copy()); 
# ---- the bounds: James's inner faces, let out round the back of the fort, and the shallows' floor
inner=[(-56.59,-104.0),(53.89,-104.0),(53.89,5.19),(9.2,5.19),(9.2,8.4),(-9.9,8.4),(-9.9,5.19),(-56.59,5.19)]
vs=[];fs=[]
for off in(0,.35):
    n=len(inner); cx,cy=-1.35,-50
    P=[(x+math.copysign(off,x-cx),y+math.copysign(off,y-cy)) for x,y in inner]
    for i in range(n):
        (ax,ay),(bx,by)=P[i],P[(i+1)%n]; k=max(1,int(math.hypot(bx-ax,by-ay)/12))
        for j in range(k):
            s,e=j/k,(j+1)/k; b=len(vs); vs+=[(ax+(bx-ax)*s,ay+(by-ay)*s,-6),(ax+(bx-ax)*e,ay+(by-ay)*e,-6),(ax+(bx-ax)*e,ay+(by-ay)*e,91),(ax+(bx-ax)*s,ay+(by-ay)*s,91)]; fs.append((b,b+1,b+2,b+3))
m=D.meshes.new('Bounds'); m.from_pydata(vs,[],fs); m.materials.append(cm); o=put(col,'Bounds',m); o['noShot']=1; o['thru']=1
h=np.load('hm.npz'); H,xs,ys=h['H'],h['xs'],h['ys']; vs=[];fs=[]; q=2.0
for y in np.arange(-105.28,5.19,q):
    for x in np.arange(-56.59,53.89,q):
        s=H[np.ix_((ys>=y-.6)&(ys<=y+q+.6),(xs>=x-.6)&(xs<=x+q+.6))]
        if x>0 and (np.isnan(s).any() or s.min()<.1): b=len(vs); X,Y=min(x+q,53.89),min(y+q,5.19); vs+=[(x,y,-.17),(X,y,-.17),(X,Y,-.17),(x,Y,-.17)]; fs.append((b,b+1,b+2,b+3))
m=D.meshes.new('Shallows'); m.from_pydata(vs,[],fs); m.materials.append(cm); o=put(col,'Shallows',m); o['noShot']=1; o['thru']=1; log('shallows floor squares',len(fs))
# a ledge along the wall where the ground falls steeply towards it (a body wedged between the two was squeezed through the ground)
LT=BVHTree.FromPolygons(l['V'].tolist(),l['T'].tolist()); top=lambda x,y:(lambda h:h.z if h else -9.)(LT.ray_cast(Vector((x,y,90)),Vector((0,0,-1)))[0])
vs=[];fs=[]; WD=1.3
for i in range(len(inner)):
    (ax,ay),(bx,by)=inner[i],inner[(i+1)%len(inner)]; ln=math.hypot(bx-ax,by-ay); tx,ty=(bx-ax)/ln,(by-ay)/ln; nx,ny=-ty,tx; n=max(2,int(ln/.5)+1)
    if i in(3,4,5): continue # (round the back of the fort: its own walls are there)
    S=np.linspace(0,ln,n); P=np.array([[ax+tx*q_,ay+ty*q_] for q_ in S]); g_=np.array([[top(x+nx*d_,y+ny*d_) for d_ in(.02,.35,.7,1.0,WD)] for x,y in P])
    need=(g_[:,4]-g_[:,:4].min(1)>.6)|(np.abs(np.gradient(g_[:,:],.5,axis=0)).max(1)>.95); lv=np.where(need,g_[:,4],-99.); sh=np.array([(lv-.8*abs(S-q_)).max() for q_ in S]); show=sh>g_[:,:4].min(1)-.05
    for k in range(n-1):
        if P[k][0]<-50 and P[k][1]>-33: continue # (the sea cliff on the west coast: you fall in the sea)
        if (show[k] or show[k+1]) and min(sh[k],sh[k+1])>-1:
            b=len(vs); vs+=[(P[k][0]-nx*.1,P[k][1]-ny*.1,sh[k]),(P[k+1][0]-nx*.1,P[k+1][1]-ny*.1,sh[k+1]),(P[k+1][0]+nx*WD,P[k+1][1]+ny*WD,sh[k+1]),(P[k][0]+nx*WD,P[k][1]+ny*WD,sh[k])]; fs.append((b,b+1,b+2,b+3))
m=D.meshes.new('Edge'); m.from_pydata(vs,[],fs); m.materials.append(cm); o=put(col,'Edge_ledge',m); o['noShot']=1; o['thru']=1; log('edge ledge pieces',len(fs))
# ---- the game's own fort collision, with the old room cut out where the new one goes
s=set(D.objects); bpy.ops.import_scene.gltf(filepath=GM+'Fortress_v5_col.glb'); imp=[o for o in D.objects if o not in s]
def cut(bm,b):
    for ax in range(3):
        for k in(0,1):
            n=Vector((0,0,0)); n[ax]=1; p=Vector((0,0,0)); p[ax]=b[ax*2+k]
            fs=[f for f in bm.faces if all(max(v.co[a] for v in f.verts)>b[a*2]-1e-4 and min(v.co[a] for v in f.verts)<b[a*2+1]+1e-4 for a in range(3))]
            if fs: bmesh.ops.bisect_plane(bm,geom=list({*fs,*[e for f in fs for e in f.edges],*[v for f in fs for v in f.verts]}),plane_co=p,plane_no=n,dist=1e-5)
    dd=[f for f in bm.faces if inb(f.calc_center_median(),b,-1e-4)]; bmesh.ops.delete(bm,geom=dd,context='FACES'); return len(dd)
for o in imp:
    if o.type!='MESH' or o.name.startswith(('Terrain','Water','Fort Rock')): continue
    me=o.data.copy(); me.transform(o.matrix_world); nm=o.name
    if nm=='Fort':
        bm=bmesh.new(); bm.from_mesh(me); n0=len(bm.faces); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-4); a=cut(bm,A); b=cut(bm,B); bmesh.ops.triangulate(bm,faces=bm.faces); bm.to_mesh(me); log('Fort collision',n0,'->',len(bm.faces),'cut',a,b)
    me.materials.clear(); me.materials.append(cm); o.name=nm+'_i'; put(col,nm,me)
# ---- trees: a library of base trees, and where each one stands
BUD={'Unique':4000,'Palm leaf 2':2600,'Palm leaf':1500,'Tree 1':1400,'Tree 4':1800,'Tree 8':2200,'Tree 3':500,'Trubks':500}
SKIP={'Hill for shadow','Palm Leaf.001'}; lib=[]; ntri=nuniq=0; rep={}
def lowpoly(me,key):
    me=me.copy(); me.name='T '+me.name; t=next((v for k,v in sorted(BUD.items(),key=lambda a:-len(a[0])) if key.startswith(k)),None); me.calc_loop_triangles(); n=len(me.loop_triangles)
    if t and n>t:
        o=D.objects.new('x',me); src.collection.objects.link(o); src.view_layers[0].objects.active=o
        mo=o.modifiers.new('d','DECIMATE'); mo.ratio=t/n; d2=bpy.context.evaluated_depsgraph_get(); d2.update(); me=D.meshes.new_from_object(o.evaluated_get(d2),depsgraph=d2); D.objects.remove(o)
    ms=list(me.materials)
    for i_,m_ in enumerate(ms): me.materials[i_]=game_mat(m_)
    if not ms: me.materials.append(game_mat(None))
    me.shade_smooth(); me.calc_loop_triangles(); return me,len(me.loop_triangles)
def fit(Vb,Vc): # turn, size and move of the base tree that gives this one, if there is one
    a,b=Vb-Vb.mean(0),Vc-Vc.mean(0); M,_,_,_=np.linalg.lstsq(a,b,rcond=None); M=M.T; res=np.abs(a@M.T-b).max()/np.ptp(Vc,axis=0).max()
    mw=Matrix(M.tolist()).to_4x4(); mw.translation=Vector(Vc.mean(0)-M@Vb.mean(0)); lo,ro,sc=mw.decompose(); back=Matrix.LocRotScale(lo,ro,sc); e=np.abs((np.c_[Vb,np.ones(len(Vb))]@np.array(back).T)[:,:3]-Vc).max()/np.ptp(Vc,axis=0).max(); return back,max(res,e)
for o in sorted(D.collections['Trees'].all_objects,key=lambda o:o.name):
    if o.type!='MESH' or o.name in SKIP or o.hide_render: continue
    if o.name=='Palm Ball': # made of leaves placed by nodes: 94 of them
        src_me=PALM; b=bmesh.new(); pm=LEAF
        for i in src_me:
            t=bmesh.new(); t.from_mesh(pm); t.transform(i); q=D.meshes.new('q'); t.to_mesh(q); b.from_mesh(q); t.free()
        me=D.meshes.new('T Palm Ball'); b.to_mesh(me); me.materials.clear(); me.materials.append(game_mat(o.material_slots[0].material)); me.calc_loop_triangles(); put(draw,'Tree_Palm_Ball',me); ntri+=len(me.loop_triangles); nuniq+=len(me.loop_triangles); continue
    me=o.data; V=np.array([v.co[:] for v in me.vertices]); Vw=(np.c_[V,np.ones(len(V))]@np.array(o.matrix_world).T)[:,:3]
    ms=tuple(s.material.name if s.material else '' for s in o.material_slots); hit=None
    for e in lib:
        if e['n']==len(V) and e['m']==ms and e['f']==len(me.polygons):
            mw,er=fit(e['V'],Vw)
            if er<.025: hit=(e,mw); break
    if not hit:
        low,n=lowpoly(me,me.name); e=dict(n=len(V),m=ms,f=len(me.polygons),V=V,me=low,t=n,name=o.name); lib.append(e); mw,er=fit(V,Vw); hit=(e,mw); nuniq+=n
        if er>.025: log('sheared tree',o.name,round(er,3))
    put(draw,'Tree_'+o.name.replace(' ','_'),hit[0]['me'],hit[1]); ntri+=hit[0]['t']; rep[hit[0]['name']]=rep.get(hit[0]['name'],0)+1
log('trees: library',len(lib),'stored triangles',nuniq,'placed',sum(rep.values()),'drawn triangles',ntri); print('ASM lib',rep)
# ---- the textures' blank background painted over with the nearest paint, so it doesn't show as lines along the seams
uvs={}
for me in {o.data for o in draw.objects}:
    if not me.uv_layers or not me.materials: continue
    me.calc_loop_triangles(); u=np.empty(len(me.loops)*2,np.float32); me.uv_layers[0].uv.foreach_get('vector',u); u=u.reshape(-1,2)
    li=np.array([t.loops[:] for t in me.loop_triangles]); mi=np.array([t.material_index for t in me.loop_triangles])
    for i,m in enumerate(me.materials):
        if m and m.name in SRC and SRC[m.name][0]: uvs.setdefault(m.name,[]).append(u[li[mi==i]])
done={}
for mn,L_ in uvs.items():
    img,size=SRC[mn]; done.setdefault((img.name,size),[]).extend(L_)
for (iname,size),L_ in done.items():
    t=np.concatenate(L_)
    if not len(t) or t.min()<-.05 or t.max()>1.05: log('tiled, left alone',iname); continue
    img=D.images[iname]; W0,H0=img.size; px=np.empty(W0*H0*4,np.float32); img.pixels.foreach_get(px); px=px.reshape(H0,W0,4)[...,:3]; R_=min(2048,W0); k=W0//R_; px=px.reshape(R_,k,R_,k,3).mean((1,3)) if k>1 else px.copy()
    cov=np.zeros((R_,R_),bool)
    for a_ in t*R_-.5:
        x0,y0=np.maximum(np.ceil(a_.min(0)).astype(int),0); x1,y1=np.minimum(np.floor(a_.max(0)).astype(int),R_-1)
        if x1<x0 or y1<y0: continue
        X,Y=np.meshgrid(np.arange(x0,x1+1),np.arange(y0,y1+1)); a,b,c=a_; d=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
        if abs(d)<1e-9: continue
        u=((X-a[0])*(c[1]-a[1])-(Y-a[1])*(c[0]-a[0]))/d; v=((b[0]-a[0])*(Y-a[1])-(b[1]-a[1])*(X-a[0]))/d; cov[y0:y1+1,x0:x1+1]|=(u>=0)&(v>=0)&(u+v<=1)
    er=cov.copy()
    for _ in range(2): er=er&np.roll(er,1,0)&np.roll(er,-1,0)&np.roll(er,1,1)&np.roll(er,-1,1)
    f=er if er.any() else cov; f0=f.mean()
    for _ in range(40):
        s_=np.zeros_like(px); c_=np.zeros((R_,R_),np.float32)
        for dy,dx in((0,1),(0,-1),(1,0),(-1,0)): m_=np.roll(f,(dy,dx),(0,1)); s_+=np.roll(px,(dy,dx),(0,1))*m_[...,None]; c_+=m_
        nw=(~f)&(c_>0); px[nw]=s_[nw]/c_[nw][:,None]; f=f|nw
    px[~f]=px[f].mean(0); k=R_//size
    if k>1: px=px.reshape(size,k,size,k,3).mean((1,3))
    n_=''.join(c if c.isalnum() else '_' for c in iname)+'_%d'%size; p=W+'tex/'+n_+'.jpg'; q_=D.images.new('fill',px.shape[1],px.shape[0]); z=np.ones((*px.shape[:2],4),np.float32); z[...,:3]=px; q_.pixels.foreach_set(z.ravel()); q_.filepath_raw=p; q_.file_format='JPEG'; q_.save(quality=82)
    for i in D.images:
        if i.filepath==p and i!=q_: i.reload()
    log('seams filled',iname,'painted',round(float(f0),2))
# ---- sun grid: everything drawn, the kept parts of the old set included
bpy.ops.import_scene.gltf(filepath=W+'out/Fort_set.glb'); kept=[o for o in D.objects if o not in s and o.type=='MESH' and o not in imp and o.name not in draw.objects and o.name not in col.objects]
V=[];F=[]; bpy.context.view_layer.update()
def add(o,mw):
    b=len(V); V.extend([mw@v.co for v in o.data.vertices]); F.extend([[b+i for i in p.vertices] for p in o.data.polygons])
draw.view_layers[0].update()
for o in draw.objects:
    if o.name!='Water': add(o,o.matrix_world)
for o in kept: 
    if o.users_collection: add(o,o.matrix_world)
T=BVHTree.FromPolygons(V,F); az,el=math.radians(69),math.radians(39); S=Vector((math.cos(el)*math.sin(az),-math.cos(el)*math.cos(az),math.sin(el)))
R_=2048; gu=L['UV'][L['T']]*R_-.5; GV=L['V'].astype(float); GT=L['T']; mk=np.zeros((R_,R_),np.float32); cv=np.zeros((R_,R_),bool); rc=T.ray_cast
for a_,f_ in zip(gu,GT):
    x0,y0=np.maximum(np.ceil(a_.min(0)-.5).astype(int),0); x1,y1=np.minimum(np.floor(a_.max(0)+.5).astype(int),R_-1)
    if x1<x0 or y1<y0: continue
    X,Y=np.meshgrid(np.arange(x0,x1+1),np.arange(y0,y1+1)); a,b,c=a_; d=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
    if abs(d)<1e-9: continue
    u=((X-a[0])*(c[1]-a[1])-(Y-a[1])*(c[0]-a[0]))/d; v=((b[0]-a[0])*(Y-a[1])-(b[1]-a[1])*(X-a[0]))/d; k_=(u>=-.02)&(v>=-.02)&(u+v<=1.02)&~cv[y0:y1+1,x0:x1+1]
    if not k_.any(): continue
    P_=GV[f_]; N_=np.cross(P_[1]-P_[0],P_[2]-P_[0]); N_/=max(np.linalg.norm(N_),1e-9); cv[y0:y1+1,x0:x1+1]|=k_
    if N_@np.array(S)<=-.05: continue
    for q0,q1,yy,xx in zip(u[k_],v[k_],Y[k_],X[k_]):
        q=P_[0]*(1-q0-q1)+P_[1]*q0+P_[2]*q1+N_*.12
        if rc(Vector(q)+S*.05,S,400)[0] is None: mk[yy,xx]=1
def around(a,op): p=np.pad(a,1,mode='edge'); return op([p[1+dy:p.shape[0]-1+dy,1+dx:p.shape[1]-1+dx] for dy in(-1,0,1) for dx in(-1,0,1)])
f=cv.copy()
for _ in range(10):
    s_=np.zeros_like(mk); c_=np.zeros_like(mk)
    for dy,dx in((0,1),(0,-1),(1,0),(-1,0)): m_=np.roll(f,(dy,dx),(0,1)); s_+=np.roll(mk,(dy,dx),(0,1))*m_; c_+=m_
    nw=(~f)&(c_>0); mk[nw]=s_[nw]/c_[nw]; f|=nw
mk=around(around(mk,lambda n:np.max(n,axis=0)),lambda n:np.min(n,axis=0)); mk=around(around(mk,lambda n:np.min(n,axis=0)),lambda n:np.max(n,axis=0)); mk=around(mk,lambda n:sum(n)/9)
q_=D.images.new('LM',R_,R_); z=np.ones((R_,R_,4),np.float32); z[...,:3]=mk[...,None]; q_.pixels.foreach_set(z.ravel()); q_.filepath_raw=W+'terrain_sun.png'; q_.file_format='PNG'; q_.save(); li_=D.images.load(W+'terrain_sun.png'); li_.colorspace_settings.name='Non-Color'
gp=D.node_groups.new('glTF Material Output','ShaderNodeTree'); gp.interface.new_socket('Occlusion',in_out='INPUT',socket_type='NodeSocketFloat'); tm=g.materials[0].node_tree; n1=tm.nodes.new('ShaderNodeTexImage'); n1.image=li_; n2=tm.nodes.new('ShaderNodeSeparateColor'); n3=tm.nodes.new('ShaderNodeGroup'); n3.node_tree=gp; tm.links.new(n1.outputs[0],n2.inputs[0]); tm.links.new(n2.outputs[0],n3.inputs[0]); log('terrain shadow map lit',round(float(mk[cv].mean()),2))
lo=(-58.,-1.,-10.); n=(227,117,233); cell=.5; cols=11; lit=np.zeros((n[1],n[2],n[0]),np.uint8); un=np.zeros(lit.shape,bool); rc=T.ray_cast
for j in range(n[1]):
    for k in range(n[2]):
        for i in range(n[0]):
            p=Vector((lo[0]+i*cell,-(lo[2]+k*cell),lo[1]+j*cell))+S*.02; h=rc(p,S,400)[0]
            if h is None: lit[j,k,i]=255
            elif (h-p).length<.35: un[j,k,i]=True
for _ in range(2):
    nb=np.zeros_like(lit)
    for ax in range(3):
        for sh in(1,-1): nb=np.maximum(nb,np.where(np.roll(un,sh,ax),0,np.roll(lit,sh,ax)))
    lit=np.where(un,nb,lit); un[:]=False
rows=math.ceil(n[1]/cols); at=np.zeros((rows*n[2],cols*n[0]),np.uint8)
for j in range(n[1]): r_,c_=divmod(j,cols); at[r_*n[2]:(r_+1)*n[2],c_*n[0]:(c_+1)*n[0]]=lit[j]
hh,ww=at.shape; raw=b''.join(b'\x00'+at[y].tobytes() for y in range(hh)); ch=lambda t,d:struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
open('out/Newmap_sun.png','wb').write(b'\x89PNG\r\n\x1a\n'+ch(b'IHDR',struct.pack('>IIBBBBB',ww,hh,8,0,0,0,0))+ch(b'IDAT',zlib.compress(raw,9))+ch(b'IEND',b'')); log('sun grid',at.shape,'lit',round((lit>127).mean(),2))
# ---- export
for o in list(D.objects):
    if o.name=='Water_c' : wc=o
bpy.data.objects['Water'].name='Water_d'; 
def exp(sc,path,**k):
    bpy.context.window.scene=sc; bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_active_scene=True,export_apply=False,export_cameras=False,export_lights=False,export_animations=False,export_skins=False,export_morph=False,export_vertex_color='NONE',**k); log('wrote',path.split('/')[-1],round(os.path.getsize(path)/1e6,2),'MB',len(sc.objects),'objects')
D.objects['Water_d'].name='Water'; exp(draw,W+'out/Newmap.glb',export_image_format='AUTO',export_draco_mesh_compression_enable=True,export_draco_mesh_compression_level=6,export_draco_position_quantization=15,export_draco_normal_quantization=10,export_draco_texcoord_quantization=13)
D.objects['Water'].name='Water_d'; wc.name='Water'
for o in col.objects:
    for suf in('_c',): 
        if o.name.endswith(suf): o.name=o.name[:-2]+'_col'
exp(col,W+'out/Newmap_col.glb',export_extras=True,export_texcoords=False,export_normals=False,export_materials='EXPORT')
bpy.data.libraries.write(W+'out/parts.blend',set(draw.objects)|set(col.objects)|{draw,col})
