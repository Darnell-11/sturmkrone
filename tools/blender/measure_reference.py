# Patch 4.9.5: Referenzmaße der Grundfiguren und der gesicherten Leinenhose messen (T-Pose, Meter).
# Aufruf: blender --background --python tools/blender/measure_reference.py -- <ausgabe.json> <datei.glb> [...]
import bpy, sys, json, os
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
out, files = args[0], args[1:]
res = {}

def verts_world(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in objs:
        e = o.evaluated_get(dg)
        m = e.to_mesh()
        mw = o.matrix_world
        pts += [mw @ v.co for v in m.vertices]
        e.to_mesh_clear()
    return pts

def band(pts, y0, y1):
    # Breite (x) und Tiefe (z) aller Punkte in einer Höhenscheibe (Blender: z oben)
    s = [p for p in pts if y0 <= p.z <= y1]
    if not s:
        return None
    xs = [p.x for p in s]; ys = [p.y for p in s]
    return {'w': round(max(xs) - min(xs), 4), 'd': round(max(ys) - min(ys), 4), 'n': len(s)}

for f in files:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    pts = [p for p in verts_world(meshes) if p.z > -0.05]  # VRM-Hilfsnetze liegen bei z = -1
    zs = [p.z for p in pts]
    lo, hi = min(zs), max(zs)
    h = hi - lo
    r = {'height': round(h, 4), 'minZ': round(lo, 4), 'maxZ': round(hi, 4), 'meshes': [m.name for m in meshes][:12]}
    arm = next((o for o in bpy.context.scene.objects if o.type == 'ARMATURE'), None)
    if arm:
        bones = {}
        for b in arm.data.bones:
            if any(k in b.name for k in ('Hips', 'Spine', 'Chest', 'Neck', 'Head', 'UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot', 'Shoulder')) and 'Sec' not in b.name:
                hp = arm.matrix_world @ b.head_local
                bones[b.name] = [round(hp.x, 4), round(hp.y, 4), round(hp.z, 4)]
        r['bones'] = bones
    # Höhenscheiben relativ zur Gesamthöhe
    # Rumpf ohne Arme: nur Punkte innerhalb |x| < 0,22 m
    torso = [p for p in pts if abs(p.x) < 0.22]
    r['slices'] = {f'{z:.2f}': band(torso, z - 0.008, z + 0.008) for z in [i * 0.05 for i in range(0, 36)]}
    r['span'] = round(max(p.x for p in pts) - min(p.x for p in pts), 4)
    res[os.path.basename(f)] = r

with open(out, 'w', encoding='utf-8') as fh:
    json.dump(res, fh, indent=1)
print('OK', out)
