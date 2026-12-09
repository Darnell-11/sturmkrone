# 4.9.6e – Bestandsaufnahme neuer Meshy-Dateien (headless, Blender 5.3, 0 Credits):
#   blender -b --factory-startup --python tools/blender/harbor496d/inventory496e.py -- <out_dir> <glb> [<glb> ...]
# Je Datei: Dreiecke, Rohmaße (glTF: x breit, y hoch, z tief), Kartengrößen, zwei Vorschaubilder (3/4 vorn und von oben, Workbench mit Farbkarte).
import bpy, sys, os, json, math
from mathutils import Vector

sys.stdout.reconfigure(encoding='utf-8')
argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]
FILES = argv[1:]
os.makedirs(OUT, exist_ok=True)
res = {}


def shoot(name, center, size, d, el, az):
    sc = bpy.context.scene
    cam = bpy.data.objects.get('cam') or bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    if cam.name not in sc.collection.objects:
        sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = size * 1.25
    dirv = Vector((math.cos(el) * math.sin(az), -math.cos(el) * math.cos(az), math.sin(el)))
    cam.location = center + dirv * d
    cam.rotation_euler = (-dirv).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)


for i, path in enumerate(FILES):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'FLAT'
    sc.display.shading.color_type = 'TEXTURE'
    sc.render.resolution_x = sc.render.resolution_y = 384
    sc.render.image_settings.file_format = 'PNG'
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in sc.objects if o.type == 'MESH']
    tris = 0
    mn = Vector((1e9, 1e9, 1e9)); mx = Vector((-1e9, -1e9, -1e9))
    for o in meshes:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
        for c in o.bound_box:
            v = o.matrix_world @ Vector(c)
            mn = Vector(map(min, mn, v)); mx = Vector(map(max, mx, v))
    imgs = sorted({(im.name, im.size[0], im.size[1]) for im in bpy.data.images if im.size[0]})
    size = (mx - mn)
    center = (mn + mx) / 2
    big = max(size)
    key = os.path.basename(path)
    shoot(f'{i:02d}_a.png', center, big, big * 3, 0.45, 0.6)
    shoot(f'{i:02d}_top.png', center, big, big * 3, 1.5, 0.0)
    # Blender: z oben, -y vorn (glTF +z vorn)
    res[key] = dict(idx=i, tris=tris, mb=round(os.path.getsize(path) / 1048576, 1),
                    dims_blender_xyz=[round(size.x, 3), round(size.y, 3), round(size.z, 3)], maps=[f'{n} {w}x{h}' for n, w, h in imgs])
    print('[inv]', i, key, tris, res[key]['dims_blender_xyz'], flush=True)
json.dump(res, open(os.path.join(OUT, 'inventar.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
