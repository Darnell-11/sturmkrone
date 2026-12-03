# 4.9.5: Vorschau-Bilder (vorn/seitlich) eines oder mehrerer GLB, headless gerendert.
# blender --background --python tools/blender/hero495/preview.py -- <out.png> <a.glb> [b.glb ...]
import bpy, sys, math, os
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
out, files = args[0], args[1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
x = 0.0
for f in files:
    before = set(sc.objects)
    bpy.ops.import_scene.gltf(filepath=f)
    new = [o for o in sc.objects if o not in before]
    roots = [o for o in new if o.parent is None]
    meshes = [o for o in new if o.type == 'MESH']
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    print('BOUNDS', f, [round(v, 3) for v in lo], [round(v, 3) for v in hi], 'tris', sum(len(o.data.polygons) for o in meshes))
    s = 1.0 / max(0.01, hi.z - lo.z)
    for r in roots:
        r.scale = r.scale * s
        r.location = (r.location - Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))) * s + Vector((x, 0, 0))
        dup_side = None
    x += 1.4
# zweite Reihe: seitlich (Kopien gedreht)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
sc.collection.objects.link(cam)
cam.data.type = 'ORTHO'
cam.data.ortho_scale = max(1.3, x)
cam.location = ((x - 1.4) / 2, -6, 0.5)
cam.rotation_euler = (math.radians(90), 0, 0)
if os.environ.get('SK_BACK'):      # Rückansicht
    cam.location.y = 6; cam.rotation_euler = (math.radians(90), 0, math.radians(180))
sc.camera = cam
for i, rot in enumerate([(50, 0, 30), (60, 0, -120)]):
    l = bpy.data.objects.new('l%d' % i, bpy.data.lights.new('l%d' % i, 'SUN'))
    l.data.energy = 3.0 if i == 0 else 1.2
    l.rotation_euler = [math.radians(a) for a in rot]
    sc.collection.objects.link(l)
sc.world = bpy.data.worlds.new('w'); sc.world.color = (0.35, 0.35, 0.35)
try:
    sc.render.engine = 'BLENDER_EEVEE_NEXT'
except TypeError:
    sc.render.engine = 'BLENDER_EEVEE'
sc.render.resolution_x = int(420 * max(1.3, x)); sc.render.resolution_y = 460
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
print('OK', out)
