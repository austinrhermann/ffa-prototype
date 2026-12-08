import bpy,numpy as np,time
from mathutils.bvhtree import BVHTree
t0=time.time(); R=4096; log=lambda *a:print('BAKE',*a,round(time.time()-t0),'s',flush=True)
q=bpy.data.objects['Terrain']; bpy.context.scene.collection.objects.link(q); q.hide_viewport=False; q.hide_set(False); bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get(); dg.update()
def get(n,uvn):
    o=bpy.data.objects[n]; me=bpy.data.meshes.new_from_object(o.evaluated_get(dg),depsgraph=dg) if n=='Terrain' else o.data.copy(); me.calc_loop_triangles(); k=len(me.loop_triangles)
    co=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('co',co); M=np.eye(4); co=co.reshape(-1,3)@M[:3,:3].T+M[:3,3]
    tv=np.empty(k*3,np.int32); me.loop_triangles.foreach_get('vertices',tv); tl=np.empty(k*3,np.int32); me.loop_triangles.foreach_get('loops',tl)
    uv=np.empty(len(me.loops)*2,np.float32); (me.uv_layers[uvn] if uvn in me.uv_layers else me.uv_layers.active).uv.foreach_get('vector',uv); return co,tv.reshape(-1,3),uv.reshape(-1,2)[tl].reshape(-1,3,2)
def image(im): W,H=im.size; p=np.empty(W*H*4,np.float32); im.pixels.foreach_get(p); return p.reshape(H,W,4)[...,:3].copy()
srcs=[]
for n,uvn,key in (('Terrain','Paint 1','Terrain.001 Base Color'),('WIP_fort_closed','UVMap','Fort_Rocks')):
    im=next(i for i in bpy.data.images if i.name.startswith(key) and i.size[0]); srcs.append((*get(n,uvn),image(im))); log('source',n,im.name,tuple(im.size),srcs[-1][0].min(0).round(1))
def samp(px,u):
    H,W=px.shape[:2]; x=u[:,0]%1*W-.5; y=u[:,1]%1*H-.5; x0=np.floor(x).astype(int); y0=np.floor(y).astype(int); fx=(x-x0)[:,None]; fy=(y-y0)[:,None]; g=lambda i,j:px[j%H,i%W]
    return (g(x0,y0)*(1-fx)+g(x0+1,y0)*fx)*(1-fy)+(g(x0,y0+1)*(1-fx)+g(x0+1,y0+1)*fx)*fy
def bary(co,tr,idx,hit):
    T=co[tr[idx]]; a=T[:,0]; e0=T[:,1]-a; e1=T[:,2]-a; w=hit-a; dt=lambda x,y:(x*y).sum(1); d00,d01,d11,d20,d21=dt(e0,e0),dt(e0,e1),dt(e1,e1),dt(w,e0),dt(w,e1); den=np.maximum(d00*d11-d01*d01,1e-14)
    v=np.clip((d11*d20-d01*d21)/den,0,1); z=np.clip((d00*d21-d01*d20)/den,0,1); return np.stack([np.clip(1-v-z,0,1),v,z],1)
trees=[BVHTree.FromPolygons(s[0].tolist(),s[1].tolist()) for s in srcs]
def near(b,P):
    n=len(P); i=np.zeros(n,np.int32); h=np.zeros((n,3),np.float32); d=np.full(n,9,np.float32); f=b.find_nearest
    for k,q in enumerate(P.tolist()):
        r=f(q,.6)
        if r[0] is not None: h[k]=r[0]; i[k]=r[2]; d[k]=r[3]
    return i,h,d
def orig(P):
    best=np.full(len(P),9,np.float32); col=np.zeros((len(P),3),np.float32)
    for s,b in zip(srcs,trees):
        i,h,d=near(b,P); w=bary(s[0],s[1],i,h); c=samp(s[3],(s[2][i]*w[...,None]).sum(1)); k=d<best; col[k]=c[k]; best=np.minimum(best,d)
    return col,best
hi=np.load('hi.npz'); V,T=hi['V'],hi['T']; l=hi['C'][:,:3]; C=np.where(l<=.0031308,l*12.92,1.055*np.maximum(l,1e-6)**(1/2.4)-.055).astype(np.float32)
oc,od=orig(V); keep=((np.abs(oc-C).max(1)<.10)&(od<.15)).astype(np.float32); log('hi verts matching the original paint',keep.mean())
e=np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]])
for _ in range(6):
    s=keep.copy(); c=np.ones(len(V),np.float32); np.add.at(s,e[:,0],keep[e[:,1]]); np.add.at(s,e[:,1],keep[e[:,0]]); np.add.at(c,e[:,0],1); np.add.at(c,e[:,1],1); keep=s/c
keep[od>.3]=0
HB=BVHTree.FromPolygons(V.tolist(),T.tolist()); log('trees built')
L=np.load('lowuv.npz'); gu=L['UV'][L['T']]; gc=L['V']; gt=L['T']; cov=np.zeros((R,R),bool); PX=[];PY=[];PP=[]
for t,f in zip(gu*R-.5,gt):
    x0,y0=np.maximum(np.ceil(t.min(0)-.5).astype(int),0); x1,y1=np.minimum(np.floor(t.max(0)+.5).astype(int),R-1)
    if x1<x0 or y1<y0: continue
    X,Y=np.meshgrid(np.arange(x0,x1+1),np.arange(y0,y1+1)); a,b,c=t; d=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
    if abs(d)<1e-9: continue
    u=((X-a[0])*(c[1]-a[1])-(Y-a[1])*(c[0]-a[0]))/d; v=((b[0]-a[0])*(Y-a[1])-(b[1]-a[1])*(X-a[0]))/d
    k=(u>=-1e-3)&(v>=-1e-3)&(u+v<=1.001)&~cov[y0:y1+1,x0:x1+1]
    if k.any(): cov[y0:y1+1,x0:x1+1]|=k; u=u[k][:,None]; v=v[k][:,None]; P=gc[f]; PX.append(X[k]);PY.append(Y[k]);PP.append(P[0]*(1-u-v)+P[1]*u+P[2]*v)
PX=np.concatenate(PX);PY=np.concatenate(PY);PP=np.concatenate(PP); log('pixels',len(PX))
i,h,d=near(HB,PP); w=bary(V,T,i,h); hc=(C[T[i]]*w[...,None]).sum(1); k=(keep[T[i]]*w).sum(1); log('sculpt paint looked up, far share',float((d>.5).mean()))
o,_=orig(PP); k=np.clip((k-.45)/.3,0,1)[:,None]; col=o*k+hc*(1-k); log('original paint share',float(k.mean()))
far=d>.55; col[far]=np.median(hc[~far],0)
img=np.zeros((R,R,3),np.float32); img[PY,PX]=col; fill=cov.copy()
for _ in range(16):
    s=np.zeros_like(img); c=np.zeros((R,R),np.float32)
    for dy,dx in ((0,1),(0,-1),(1,0),(-1,0)):
        m=np.roll(fill,(dy,dx),(0,1)); s+=np.roll(img,(dy,dx),(0,1))*m[...,None]; c+=m
    nw=(~fill)&(c>0); img[nw]=s[nw]/c[nw][:,None]; fill|=nw
img[~fill]=np.median(hc,0); np.save('terrain_tex.npy',(np.clip(img,0,1)*255+.5).astype(np.uint8)); log('DONE')
