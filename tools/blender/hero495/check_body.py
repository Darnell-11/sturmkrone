# 4.9.5: Prüfbild eines Spielkörpers: Teile eingefärbt (vorn/hinten) und Shape Keys bei +1 / −1.
# blender --background --python tools/blender/hero495/check_body.py -- <body.glb> <out.png> [key=wert ...] [--parts]
import bpy, sys, math
args = sys.argv[sys.argv.index('--') + 1:]
src, out = args[0], args[1]
parts = '--parts' in args
keys = dict(a.split('=') for a in args[2:] if '=' in a)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
body = next(o for o in sc.objects if o.type == 'MESH')
if body.data.shape_keys:
    for kb in body.data.shape_keys.key_blocks:
        kb.slider_min = -2
        if kb.name in keys:
            kb.value = float(keys[kb.name])
if parts:
    cols = {'SKIN': (0.85, 0.6, 0.45, 1), 'HAIR': (0.1, 0.2, 0.9, 1), 'Bottoms': (0.9, 0.1, 0.1, 1), 'Tops': (0.1, 0.9, 0.2, 1)}
    for m in body.data.materials:
        c = next(v for k, v in cols.items() if k in m.name)
        nt = m.node_tree; o_ = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = c
        nt.links.new(e.outputs[0], o_.inputs[0])
# zweite Kopie für die Rückansicht
dup = body.copy(); dup.data = body.data; sc.collection.objects.link(dup)
arm = next(o for o in sc.objects if o.type == 'ARMATURE')
dup.modifiers.clear(); body.modifiers.clear()
body.location.x = -0.55; dup.location.x = 0.55; dup.rotation_euler.z = math.pi
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 2.4
cam.location = (0, 5, 0.88); cam.rotation_euler = (math.radians(90), 0, math.radians(180))
for i, rot in enumerate([(50, 0, 150), (60, 0, -30)]):
    l = bpy.data.objects.new('l%d' % i, bpy.data.lights.new('l%d' % i, 'SUN')); l.data.energy = 3.0 if i == 0 else 1.0
    l.rotation_euler = [math.radians(a) for a in rot]; sc.collection.objects.link(l)
sc.world = bpy.data.worlds.new('w'); sc.world.color = (0.3, 0.3, 0.3)
try:
    sc.render.engine = 'BLENDER_EEVEE_NEXT'
except TypeError:
    sc.render.engine = 'BLENDER_EEVEE'
sc.render.resolution_x = 1000; sc.render.resolution_y = 1000
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
print('OK')
