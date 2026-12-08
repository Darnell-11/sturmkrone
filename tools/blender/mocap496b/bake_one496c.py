"""
Patch 4.9.6c Teil 2 – einzelne Mocap-Clips neu übertragen, ohne die übrigen anzufassen (Blender 5.3, ohne Oberfläche).

Aufruf:
  blender --background --factory-startup --python tools/blender/mocap496b/bake_one496c.py -- <ausgabe.json> <clip>=<fbx> [<clip>=<fbx> …]

Baut die Szene von 4.9.6b nach (Arbeitskopien der Grundfiguren aus qa_tmp/496b/work als HERO_M / HERO_F, Mixamo-T-Pose als MX_TPOSE,
je Clip MX_<clip>) und ruft `bake_all(clips)` aus retarget496b.py. Ausgabe: Deltas nur der angegebenen Clips im Format von
mocap_deltas.json – `scripts/mocap496c_merge.py` setzt sie in die Gesamtdatei ein. Zur Kontrolle der Reproduzierbarkeit einen
unveränderten Clip mitbacken (z. B. 02_walk) und gegen die alte Datei vergleichen.
"""
import bpy, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
WORK = os.path.join(ROOT, 'qa_tmp', '496b', 'work')
RAW = os.path.abspath(os.path.join(ROOT, '..', 'qa_tmp', '496b_raw', 'mocap'))

args = sys.argv[sys.argv.index('--') + 1:]
out_path, jobs = args[0], [a.split('=', 1) for a in args[1:]]



def imp_gltf(path, name, x=0.0):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    arm = [o for o in new if o.type == 'ARMATURE'][0]
    arm.name = name
    arm.location.x = x
    return arm


def imp_fbx(path, name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    arm = [o for o in new if o.type == 'ARMATURE'][0]
    arm.name = name
    for o in new:
        if o.type != 'ARMATURE':
            bpy.data.objects.remove(o, do_unlink=True)
    if arm.animation_data and arm.animation_data.action:
        arm.animation_data.action.name = name
    return arm


# Szene wie 4.9.6b: Grundfiguren zuerst, dann T-Pose, dann Clips
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
imp_gltf(os.path.join(WORK, 'body_male_tmp.glb'), 'HERO_M')
imp_gltf(os.path.join(WORK, 'body_female_tmp.glb'), 'HERO_F', 1.6)
imp_fbx(os.path.join(RAW, '00_tpose.fbx'), 'MX_TPOSE')
clips = []
for clip, fbx in jobs:
    p = fbx if os.path.isabs(fbx) else os.path.join(RAW, fbx)
    arm = imp_fbx(p, 'MX_' + clip)
    a = arm.animation_data.action
    print('Clip', clip, os.path.basename(p), 'Bilder', tuple(a.frame_range), 'Knochen', len(arm.data.bones), 'fps', bpy.context.scene.render.fps)
    clips.append(clip)

exec(compile(open(os.path.join(HERE, 'retarget496b.py'), encoding='utf-8').read(), 'retarget496b.py', 'exec'))
bake_all(clips)
export_json(out_path)
print('geschrieben', out_path, {k: (v['fps'], v['n']) for k, v in RESULT.items()})
