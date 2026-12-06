# Patch 4.9.5b – grüne Kopf-Vorlage der Hero-Körper für Frisur-Konzepte (Meshy image_to_image → image_to_3d).
#
#   blender --background --python tools/blender/hero495/headref.py -- <male|female> <out.png> [bg]
#
# Kopf und Hals des Spielkörpers (body_<sex>.glb, ohne Haar) in einheitlichem Schlüsselgrün, frontal und orthografisch, mit Platz für lange
# Haare bis zur Schulter. Der Körper unter dem Halsansatz fällt weg (reine Kopf-Vorlage: sonst ergänzt Meshy einen Oberkörper und das Haar
# bekommt kaum Dreiecke). Nach der 3D-Erzeugung löst `wear495.py` die Puppe über dieselbe Farbe wieder heraus.
import bpy, bmesh, sys, os, json
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
gender, out = args[0], args[1]
BG = float(args[2]) if len(args) > 2 else 0.16
ROOT = r'C:/Users/asuns/Downloads/Stormnights/sturmkrone'
HERO = os.path.join(ROOT, 'public', 'assets', 'characters', 'hero495')
KEY_GREEN = (0.0, 0.42, 0.06, 1.0)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(HERO, f'body_{gender}.glb'))
sc = bpy.context.scene
mk = json.load(open(os.path.join(HERO, f'body_{gender}_marks.json')))
chin = mk['chin'][1]
crown = mk['skull']['c'][1] + mk['skull']['r'][1]
head_h = crown - chin

mat = bpy.data.materials.new('SK_KeyGreen')
mat.use_nodes = True
bs = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
bs.inputs['Base Color'].default_value = KEY_GREEN
bs.inputs['Roughness'].default_value = 0.85

cut = chin - 0.20 * head_h          # Mitte des Halses: keine Schultern im Bild
for ob in [o for o in sc.objects if o.type == 'MESH']:
    me = ob.data
    if me.shape_keys:
        ob.shape_key_clear()
    ob.modifiers.clear()
    mw = ob.matrix_world.copy()
    ob.parent = None
    me.transform(mw); ob.matrix_world.identity()
    # glatter, waagrechter Schnitt (Ecken löschen gab eine Zackenkante)
    bm = bmesh.new(); bm.from_mesh(me)
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, cut), plane_no=(0, 0, 1), clear_inner=True)
    bm.to_mesh(me); bm.free()
    me.materials.clear(); me.materials.append(mat)
    for p in me.polygons:
        p.material_index = 0
        p.use_smooth = True
for o in [o for o in sc.objects if o.type == 'ARMATURE']:
    o.hide_render = True

w = bpy.data.worlds.new('SK_World'); sc.world = w; w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs[0].default_value = (BG, BG, BG, 1); bg.inputs[1].default_value = 1.0
zc = chin + 0.37 * head_h
for n, loc, e in (('SK_Key', (1.6, 3.0, zc + 1.4), 3.2), ('SK_Fill', (-2.2, 2.4, zc + 0.3), 1.6), ('SK_Rim', (0.0, -3.0, zc + 1.2), 1.4)):
    d = bpy.data.lights.new(n, 'SUN'); li = bpy.data.objects.new(n, d); sc.collection.objects.link(li)
    d.energy = e
    li.location = loc
    li.rotation_euler = (Vector((0, 0, zc)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
cd = bpy.data.cameras.new('SK_Cam'); cam = bpy.data.objects.new('SK_Cam', cd); sc.collection.objects.link(cam)
cd.type = 'ORTHO'
cd.ortho_scale = 2.1 * head_h
cam.location = Vector((0.0, 3.0, zc))           # die Figur schaut nach +Y
cam.rotation_euler = (Vector((0.0, 0.0, zc)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
sc.camera = cam
sc.render.resolution_x = sc.render.resolution_y = 1024
sc.render.film_transparent = False
sc.view_settings.view_transform = 'Standard'
sc.render.image_settings.file_format = 'PNG'
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
print('VORLAGE', gender, out, round(head_h, 3), round(zc, 3))
