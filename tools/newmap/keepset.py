# Fortress_v5.glb without its landscape (terrain, rock, trees, water, the old courtyard): nodes taken out and what nothing uses any more dropped; everything else byte for byte
import json,struct
S="/PATH/TO/FPS/ffa-prototype/models/Fortress_v5.glb"
DROP={'Water','M Fort_Main','M Fort_Main_split_1','M Ground.001','M Icosahedron','M Icosahedron_1','M Material.001','M Material.002','M Material.004','M Material.005','M Material.006','M Material.007','M Material.008','M Material_0','M Material_13','M Material_2','M Rock','M tree balls.001'}
b=open(S,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); bn=b[20+n+8:]
names={x['name'] for x in j['nodes']}; print('missing names',DROP-names)
keep=[i for i,x in enumerate(j['nodes']) if x['name'] not in DROP]; assert all('children' not in x for x in j['nodes'])
def remap(key,used): m={o:i for i,o in enumerate(sorted(used))}; j[key]=[j[key][o] for o in sorted(used)]; return m
m=remap('nodes',keep); j['scenes'][0]['nodes']=[m[i] for i in j['scenes'][0]['nodes'] if i in m]
mm=remap('meshes',{x['mesh'] for x in j['nodes'] if 'mesh' in x}); [x.__setitem__('mesh',mm[x['mesh']]) for x in j['nodes'] if 'mesh' in x]
P=[p for q in j['meshes'] for p in q['primitives']]; a=remap('materials',{p['material'] for p in P if 'material' in p}); ac=remap('accessors',{v for p in P for v in [*p['attributes'].values(),p['indices']]})
for p in P:
    if 'material' in p: p['material']=a[p['material']]
    p['attributes']={k:ac[v] for k,v in p['attributes'].items()}; p['indices']=ac[p['indices']]
def walk(o,f):
    if isinstance(o,dict):
        for k,v in o.items():
            if k.endswith('Texture') and isinstance(v,dict) and 'index' in v: f(v)
            else: walk(v,f)
    elif isinstance(o,list): [walk(v,f) for v in o]
ut=set(); walk(j['materials'],lambda v:ut.add(v['index'])); t=remap('textures',ut); walk(j['materials'],lambda v:v.__setitem__('index',t[v['index']]))
im=remap('images',{x['source'] for x in j['textures']}); [x.__setitem__('source',im[x['source']]) for x in j['textures']]
D='KHR_draco_mesh_compression'; ref=[x for x in j['images']]+[p['extensions'][D] for p in P if D in p.get('extensions',{})]+[x for x in j['accessors'] if 'bufferView' in x]
bv=remap('bufferViews',{x['bufferView'] for x in ref}); [x.__setitem__('bufferView',bv[x['bufferView']]) for x in ref]
out=b''
for v in j['bufferViews']: d=bn[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]; v['byteOffset']=len(out); out+=d+b'\0'*(-len(d)%4)
j['buffers']=[{'byteLength':len(out)}]; s=json.dumps(j,separators=(',',':')).encode(); s+=b' '*(-len(s)%4)
open('out/Fort_set.glb','wb').write(struct.pack('<4sII',b'glTF',2,12+8+len(s)+8+len(out))+struct.pack('<I4s',len(s),b'JSON')+s+struct.pack('<I4s',len(out),b'BIN\0')+out)
print('Fort_set.glb',round((28+len(s)+len(out))/1e6,2),'MB',len(j['nodes']),'nodes',len(j['images']),'images')
