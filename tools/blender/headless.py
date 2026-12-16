# Startet ein Modell-Skript ohne Blender-Oberfläche:
#   blender --background --python tools/blender/headless.py -- build_boots.py [weitere_skripte.py ...]
# Leert die Szene, lädt gearlib.py und führt dann jedes angegebene Skript aus tools/blender/ (oder mit absolutem Pfad) aus.
#
# 4.9.8c-1: Die alte VRoid-Grundfigur (public/assets/characters/vroid/base_male.glb) ist seit 4.9.8b-MemOpt gelöscht.
# Sie wird nur noch geladen, wenn die Umgebungsvariable SK_BODY auf eine .glb zeigt (oder die alte Datei wieder da ist).
# Skripte, die den Körper brauchen (gearlib.body()/region() ohne src), melden sonst einen klaren Fehler;
# alle anderen (Welt-Props, Schiffe, Kajüte, Flora, Bauten …) laufen ohne ihn.
import sys, os, bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
LEGACY_BODY = os.path.join(ROOT, 'public', 'assets', 'characters', 'vroid', 'base_male.glb')
BODY_GLB = os.environ.get('SK_BODY') or (LEGACY_BODY if os.path.exists(LEGACY_BODY) else '')

exec(open(os.path.join(HERE, 'gearlib.py'), encoding='utf-8').read())

# Reproduzierbarer Start: leere Szene, keine Waisen-Daten aus der Startdatei
if 'Body' not in bpy.data.objects:
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for d in list(coll):
            if d.users == 0:
                coll.remove(d)
    if BODY_GLB:
        if not os.path.exists(BODY_GLB):
            raise SystemExit('SK_BODY zeigt auf eine fehlende Datei: ' + BODY_GLB)
        bpy.ops.import_scene.gltf(filepath=BODY_GLB)
        if 'Icosphere' in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects['Icosphere'], do_unlink=True)
    else:
        print('== ohne Grundfigur (VRoid seit 4.9.8b-MemOpt gelöscht; SK_BODY=<pfad.glb> lädt eine)')

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if not args:
    raise SystemExit('Aufruf: blender --background --python tools/blender/headless.py -- build_boots.py')
for name in args:
    path = name if os.path.isabs(name) else os.path.join(HERE, name)
    if not os.path.exists(path):
        raise SystemExit('Skript fehlt: ' + path)
    print('==', name)
    exec(compile(open(path, encoding='utf-8').read(), path, 'exec'))
print('== HEADLESS_OK', len(args), 'Skript(e)')
