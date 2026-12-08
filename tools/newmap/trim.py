import bpy,bmesh,numpy as np,sys
sys.path.insert(0,'.'); from vols import *
from mathutils.bvhtree import BVHTree
o=bpy.data.objects['Terrain']; bm=bmesh.new(); bm.from_mesh(o.data); n0=len(bm.faces)
def planes(pts):
    b=bmesh.new(); [b.verts.new(p) for p in pts]; bmesh.ops.convex_hull(b,input=b.verts); bmesh.ops.recalc_face_normals(b,faces=b.faces); r=[(f.normal.copy(),f.verts[0].co.copy()) for f in b.faces]; b.free(); return r
vols={n:planes(p) for n,p in carve().items() if n!='hall'}
on=lambda p:any(all((p-c).dot(n)<.004 for n,c in pl) for pl in vols.values())
dead=[]; cnt={'under':0,'pit':0,'cav':0}
for f in bm.faces:
    c=f.calc_center_median(); vs=[v.co for v in f.verts]
    if all(v.z<-3 for v in vs): dead.append(f); cnt['under']+=1
    elif all(-5.4<v.x<2.5 and -5.3<v.y<3 and v.z<33.1 for v in vs): dead.append(f); cnt['pit']+=1
    elif c.x>-19.95 and on(c) and all(on(v) for v in vs): dead.append(f); cnt['cav']+=1
bmesh.ops.delete(bm,geom=dead,context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
bmesh.ops.triangulate(bm,faces=bm.faces); bmesh.ops.dissolve_degenerate(bm,dist=1e-4,edges=bm.edges); bmesh.ops.triangulate(bm,faces=bm.faces)
bm.verts.index_update(); V=np.array([v.co[:] for v in bm.verts]); T=np.array([[v.index for v in f.verts] for f in bm.faces]); print('TRIM',n0,'->',len(T),cnt)
np.savez('low.npz',V=V,T=T)
h=np.load('hi.npz'); B=BVHTree.FromPolygons(V.tolist(),T.tolist()); HV=h['V']; k=(HV[:,0]>-56)&(HV[:,0]<53)&(HV[:,1]>-105)&(HV[:,1]<5)&(HV[:,2]>0); k=np.random.default_rng(0).choice(np.nonzero(k)[0],60000)
D=np.array([B.find_nearest(p)[3] for p in HV[k].tolist()]); print('DEVIATION in bounds cm: median %.1f p95 %.1f p99 %.1f max %.0f'%(*np.percentile(D*100,[50,95,99]),D.max()*100))
