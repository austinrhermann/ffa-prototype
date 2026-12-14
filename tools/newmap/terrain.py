import bpy,bmesh,numpy as np,sys,time
sys.path.insert(0,'.'); from vols import *
t0=time.time(); TARGET=int(sys.argv[-1]) if sys.argv[-1].isdigit() else 46000
d=np.load('terrain.npz'); V=d['V'].astype(np.float64).copy(); T=d['T']
x,y,z=V.T; r=(x>-21.2)&(x<-11.5)&(y>-12.5)&(y<-5.2)&(z>24)
fn=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]); vn=np.zeros_like(V); [np.add.at(vn,T[:,k],fn) for k in range(3)]
r&=vn[:,2]>0; b=berm(x[r],y[r]); nz=smax(b,z[r]); nz=np.where(b<z[r]-.3,z[r],nz); print('BERM verts',int(r.sum()),'raised',int((nz>z[r]+.05).sum()),'max',float((nz-z[r]).max()))
V[r,2]=np.maximum(nz,z[r])
np.savez('hi.npz',V=V.astype(np.float32),T=T,C=d['C'])
me=bpy.data.meshes.new('Terrain'); me.from_pydata(V.tolist(),[],T.tolist()); o=bpy.data.objects.new('Terrain',me)
bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active=o; o.select_set(True)
def chk(tag):
    bm=bmesh.new(); bm.from_mesh(o.data); e=sum(1 for e in bm.edges if not e.is_manifold); print(tag,'faces',len(bm.faces),'nonmanifold edges',e,'vol',round(bm.calc_volume()),round(time.time()-t0),'s',flush=True); bm.free(); return e
chk('SRC')
def repair():
    bm=bmesh.new(); bm.from_mesh(o.data)
    for k in range(12):
        bad=[e for e in bm.edges if not e.is_manifold]
        vb=[v for v in bm.verts if not v.is_manifold]
        if not bad and not vb: break
        if k==0: print('BAD at',[tuple(round(c,2) for c in e.verts[0].co) for e in bad][:12],[len(e.link_faces) for e in bad], 'verts',len(vb))
        vs={v for e in bad if len(e.link_faces)!=1 for v in e.verts}|set(vb if not bad else [])
        fs={f for v in vs for f in v.link_faces}
        if fs: bmesh.ops.delete(bm,geom=list(fs),context='FACES')
        bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
        be=[e for e in bm.edges if e.is_boundary]
        if be: r=bmesh.ops.holes_fill(bm,edges=be,sides=0); bmesh.ops.triangulate(bm,faces=r['faces'])
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    # keep the one big piece
    bm.faces.ensure_lookup_table(); seen=set(); best=[]; parts=0
    for f in bm.faces:
        if f.index in seen: continue
        st=[f]; seen.add(f.index); isl=[]; parts+=1
        while st:
            q=st.pop(); isl.append(q)
            for e in q.edges:
                for h in e.link_faces:
                    if h.index not in seen: seen.add(h.index); st.append(h)
        if len(isl)>len(best): best=isl
    ks=set(best); dead=[f for f in bm.faces if f not in ks]; print('pieces',parts,'loose faces dropped',len(dead))
    if dead: bmesh.ops.delete(bm,geom=dead,context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
    if bm.calc_volume()<0: bmesh.ops.reverse_faces(bm,faces=bm.faces)
    bm.to_mesh(o.data); bm.free()
repair(); chk('REPAIRED')
m=o.modifiers.new('d','DECIMATE'); m.ratio=TARGET/len(o.data.polygons); m.use_collapse_triangulate=True
bpy.ops.object.modifier_apply(modifier='d'); chk('DEC'); repair(); chk('DEC2')
c=np.array([p.center[:] for p in o.data.polygons]); i=(c[:,0]>-58)&(c[:,0]<55.5)&(c[:,1]>-107)&(c[:,1]<9)&(c[:,2]>-2); print('inside bounds faces',int(i.sum()),'outside',int((~i).sum()))
for n,pts in carve().items():
    bm=bmesh.new(); [bm.verts.new(p) for p in pts]; bmesh.ops.convex_hull(bm,input=bm.verts); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); q=bpy.data.meshes.new(n); bm.to_mesh(q); bm.free()
    c=bpy.data.objects.new(n,q); bpy.context.scene.collection.objects.link(c)
    m=o.modifiers.new('b','BOOLEAN'); m.operation='DIFFERENCE'; m.solver='MANIFOLD'; m.object=c; n0=len(o.data.polygons); bpy.ops.object.modifier_apply(modifier='b'); print('CUT',n,n0,'->',len(o.data.polygons))
    bpy.data.objects.remove(c)
chk('CUTDONE')
bpy.ops.wm.save_as_mainfile(filepath=bpy.path.abspath('//') + 'low_closed.blend' if bpy.data.filepath else '/PATH/TO/BUILD/low_closed.blend')
