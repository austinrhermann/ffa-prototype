# Writes clips.js, the animations made in Blender that the game plays, from James's CloudRig file. The .blend is only read, never saved.
#   "/Applications/Blender 5.3.app/Contents/MacOS/Blender" -b "<Base_Pirate_v2.blend>" --python tools/export_clips.py -- clips.js
# (or run it from Blender's own text editor with OUT set)
#
# Each clip is an action with held keys every EVERY frames. For every pose it writes how each bone is moved and turned from its rest, in the game's axes (Y up),
# and how far the body travels in one loop, measured from the foot on the ground: the game plays a clip by distance, so feet stay put at any speed.
import bpy, sys, json
from mathutils import Matrix, Vector

CLIPS, EVERY, RIG = ['Walk'], 2, 'RIG-Cloud_Human'
BONES = {'DEF-Hips': 'DEF-Hips', 'DEF-Spine': 'DEF-Spine1'}  # James's bone -> the game's
for s in 'LR':
    for n in ('Thigh_1', 'Thigh_2', 'Knee_1', 'Knee_2', 'Foot', 'Toes'): BONES['DEF-%s.%s' % (n, s)] = 'DEF-' + n + s
C = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))

def export(path):
    scene, rig = bpy.context.scene, bpy.data.objects[RIG]
    ad, was, at = rig.animation_data, rig.animation_data.action, scene.frame_current
    slot, out = ad.action_slot, {}
    try:
        for name in CLIPS:
            act = bpy.data.actions[name]; ad.action = act; ad.action_slot = act.slots[0]
            poses, balls = [], []
            for f in range(round(act.frame_range[0]), round(act.frame_range[1]) + 1, EVERY):
                scene.frame_set(f); pose = {}
                for src, to in BONES.items():
                    b = rig.pose.bones[src]; t, q, _ = b.matrix.decompose()  # (the rig's slight stretch is left out)
                    d = C @ Matrix.LocRotScale(t, q, None) @ b.bone.matrix_local.inverted() @ C.inverted()
                    t, q, _ = d.decompose(); pose[to] = [round(x, 5) for x in (*t, q.x, q.y, q.z, q.w)]
                poses.append(pose); balls.append([rig.pose.bones['DEF-Toes.' + s].head.copy() for s in 'LR'])
            low = min(p.z for b in balls for p in b) + 0.015
            steps = [b[i].y - a[i].y for a, b in zip(balls, balls[1:] + balls[:1]) for i in (0, 1) if a[i].z < low and b[i].z < low]
            out[name] = {'metres': round(sum(steps) / len(steps) * len(poses), 4), 'poses': poses}
    finally:
        ad.action = was
        if was: ad.action_slot = slot
        scene.frame_set(at)
    with open(path, 'w') as fh:
        fh.write('// Made by tools/export_clips.py from the Blender file: change the animation there, not here\nconst CLIPS = ' + json.dumps(out, separators=(',', ':')) + ';\n')
    return {n: [c['metres'], len(c['poses'])] for n, c in out.items()}

if '--' in sys.argv: print('CLIPS', export(sys.argv[sys.argv.index('--') + 1]))
