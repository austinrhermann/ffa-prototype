import numpy as np,xatlas,time
t=time.time(); d=np.load('low.npz'); V=d['V'].astype(np.float32); T=d['T'].astype(np.uint32)
A=xatlas.Atlas(); fn=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]); vn=np.zeros_like(V); [np.add.at(vn,T[:,k],fn) for k in range(3)]; vn/=np.maximum(np.linalg.norm(vn,axis=1,keepdims=True),1e-9)
A.add_mesh(V,T,vn.astype(np.float32)); c=xatlas.ChartOptions(); c.max_iterations=2; c.max_cost=6.0; c.normal_deviation_weight=1.0; p=xatlas.PackOptions(); p.resolution=2048; p.padding=4; p.bilinear=True; p.blockAlign=False
A.generate(c,p); vm,idx,uv=A[0]; print('charts',A.chart_count,'size',A.width,A.height,'util',A.utilization,'verts',len(V),'->',len(vm),'tex/m',A.texels_per_unit,round(time.time()-t),'s')
np.savez('lowuv.npz',V=V[vm],T=idx,UV=uv,N=vn[vm])
