import bpy,numpy as np
from mathutils.bvhtree import BVHTree
from mathutils import Vector
dg=bpy.context.evaluated_depsgraph_get()
o=bpy.data.objects['Terrain - sculpt']; m=bpy.data.meshes.new_from_object(o.evaluated_get(dg),depsgraph=dg)
n=len(m.vertices); V=np.empty(n*3,np.float32); m.vertices.foreach_get('co',V); V=V.reshape(-1,3)
m.calc_loop_triangles(); T=np.empty(len(m.loop_triangles)*3,np.int32); m.loop_triangles.foreach_get('vertices',T); T=T.reshape(-1,3)
a=m.color_attributes['Paint']; C=np.empty(n*4,np.float32); a.data.foreach_get('color',C); C=C.reshape(-1,4)
np.savez('terrain.npz',V=V,T=T,C=C); print('TERR',n,len(T),V.min(0),V.max(0))
B=BVHTree.FromPolygons([tuple(v) for v in V],[tuple(t) for t in T])
S=.5; xs=np.arange(-68,62,S); ys=np.arange(-113,26,S); H=np.full((len(ys),len(xs)),np.nan)
for j,y in enumerate(ys):
    for i,x in enumerate(xs):
        h=B.ray_cast(Vector((x,y,100)),Vector((0,0,-1)))
        if h[0]: H[j,i]=h[0].z
np.savez('hm.npz',H=H,xs=xs,ys=ys)
# fort-space probes: everything walkable in the game: is the terrain solid there? (parity along a fixed ray)
def inside(p):
    d=Vector((.0123,.0091,1)).normalized(); c=0; q=Vector(p)
    while 1:
        h=B.ray_cast(q,d)
        if not h[0]: return c%2==1
        c+=1; q=h[0]+d*1e-4
R=lambda a,b,s: np.arange(a,b,s)
for name,x0,x1,y0,y1,z0,z1 in [('courtyard',-5.4,2.2,-2.6,2.6,33.6,37),('room',-9.5,-5.9,-2.2,2.5,33.6,35.6),('passage',-3.4,-.4,-7,-2.8,33.7,36),('walk upper front',-8,2,-5,-3,37.3,39.5),('hall west',-8.6,-5.6,-4.2,7,37.2,39.8),('back corridor',-5.5,4,4.4,6.8,37.3,39.5),('tower low',3.2,7.4,-6,1,37.3,41),('back door',-4,-.5,4,7.4,33.7,36)]:
    k=t=0; w=[]
    for x in R(x0,x1,.5):
        for y in R(y0,y1,.5):
            for z in R(z0,z1,.6):
                t+=1
                if inside((x,y,z)): k+=1; w.append((x,y,z))
    print('PROBE',name,k,'/',t,(np.min(w,0).round(1).tolist(),np.max(w,0).round(1).tolist()) if w else '')
for x in np.arange(-30,-9,1.0): print('EXIT x',x,[ (round(y,1),None if not (h:=B.ray_cast(Vector((x,y,60)),Vector((0,0,-1))))[0] else round(h[0].z,1)) for y in (-11,-9,-8.2,-7.3,-6.4,-5,-3)])
