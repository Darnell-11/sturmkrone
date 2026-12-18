# 4.9.8c-6: Effekt-Sockets der Galionsfiguren auflösen (z per Strahl von vorn auf die normierte Figur) → tools/ships/cosmetic_sockets.json
#   blender --background --factory-startup --python tools/blender/resolve_cosmetic_sockets.py
import bpy, os, json
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
NORM = os.environ.get('SK_MESHY_OUT') or os.path.join(ROOT, 'qa_tmp', '498c6_meshy_sheet', 'norm')
src = json.load(open(os.path.join(HERE, 'cosmetic_sockets_src.json'), encoding='utf-8'))
out = {}
for name, spec in src.items():
    if name.startswith('_'): continue
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(NORM, f'figurehead_{name}.glb'))
    ob = [o for o in bpy.data.objects if o.type == 'MESH'][0]
    dg = bpy.context.evaluated_depsgraph_get()
    mw = ob.matrix_world; inv = mw.inverted()
    vs = [mw @ v.co for v in ob.data.vertices]
    res = {}
    for k in ('eyeL', 'eyeR', 'maw'):
        x, y = spec[k]
        if spec.get('tip') == k:
            # höchster Punkt in 25 cm um (x, y) in der Vorderansicht (Blender: x, z = Höhe)
            near = [v for v in vs if abs(v.x - x) < 0.25 and abs(v.z - y) < 0.25]
            p = max(near, key=lambda v: v.z)
            res[k] = [round(p.x, 4), round(p.z, 4), round(-p.y, 4)]
            continue
        d = (inv.to_3x3() @ Vector((0, 1, 0))).normalized()
        hit = False
        # Strahl genau an (x, y); verfehlt er (schmale Gesichter), in Ringen bis 6 cm um den Punkt suchen
        for r in (0.0, 0.01, 0.02, 0.03, 0.045, 0.06):
            for dx, dy in ((0, 0),) if r == 0 else ((r, 0), (-r, 0), (0, r), (0, -r), (r, r), (-r, r), (r, -r), (-r, -r)):
                hit, loc, nrm, _ = ob.ray_cast(inv @ Vector((x + dx, -10.0, y + dy)), d)
                if hit: break
            if hit: break
        assert hit, (name, k)
        w = mw @ loc
        res[k] = [round(x + dx, 4), round(y + dy, 4), round(-w.y + 0.015, 4)]
    # ein Augen-Strahl, der an Kapuze oder Krempe vorbei in die Tiefe fällt: beide Augen auf die vordere Tiefe (Gesichter sind kaum gedreht)
    if abs(res['eyeL'][2] - res['eyeR'][2]) > 0.1:
        z = max(res['eyeL'][2], res['eyeR'][2]); res['eyeL'][2] = z; res['eyeR'][2] = z
    out[name] = res
    print('SOCK', name, res)
json.dump(out, open(os.path.join(ROOT, 'tools', 'ships', 'cosmetic_sockets.json'), 'w', encoding='utf-8'), indent=1)
print('SOCKETS_OK')
