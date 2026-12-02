# Shrinks the textures inside a .glb for the game: each picture becomes a JPEG no bigger than SIZE px (opaque materials only),
# everything else is copied as is. macOS only (uses sips).
#   python3 tools/shrink_glb.py in.glb out.glb [SIZE=1024] [QUALITY=80]
import json, struct, subprocess, sys, tempfile, os
src, dst = sys.argv[1], sys.argv[2]
size = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
quality = sys.argv[4] if len(sys.argv) > 4 else '80'
b = open(src, 'rb').read()
jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + jl])
bin_ = b[20 + jl + 8:]
see_through = any(m.get('alphaMode') in ('BLEND', 'MASK') for m in j.get('materials', []))
new_views = {}
with tempfile.TemporaryDirectory() as tmp:
    for i, im in enumerate(j.get('images', [])):
        bv = j['bufferViews'][im['bufferView']]; o = bv.get('byteOffset', 0)
        p = os.path.join(tmp, 'in%d' % i); q = os.path.join(tmp, 'out%d.%s' % (i, 'png' if see_through else 'jpg'))
        open(p, 'wb').write(bin_[o:o + bv['byteLength']])
        args = ['sips', '-Z', str(size), p, '--out', q] if see_through else ['sips', '-Z', str(size), '-s', 'format', 'jpeg', '-s', 'formatOptions', quality, p, '--out', q]
        subprocess.run(args, check=True, capture_output=True)
        new_views[im['bufferView']] = open(q, 'rb').read(); im['mimeType'] = 'image/png' if see_through else 'image/jpeg'
# Rebuild the binary chunk, every view 4-byte aligned
out = bytearray()
for k, bv in enumerate(j['bufferViews']):
    o = bv.get('byteOffset', 0); data = new_views.get(k, bin_[o:o + bv['byteLength']])
    while len(out) % 4: out.append(0)
    bv['byteOffset'] = len(out); bv['byteLength'] = len(data); out += data
while len(out) % 4: out.append(0)
j['buffers'] = [{'byteLength': len(out)}]
js = json.dumps(j, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(out)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + bytes(out)
open(dst, 'wb').write(glb)
print('%s: %d KB -> %d KB' % (os.path.basename(dst), len(b) // 1024, len(glb) // 1024))
