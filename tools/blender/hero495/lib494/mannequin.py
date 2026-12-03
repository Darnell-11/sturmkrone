# Patch 4.94B – Referenz-Puppe der Sturmkrone-Grundfigur für die Meshy-Pipeline.
#
# Lädt die Grundfigur (männlich/weiblich) in eine eigene Szene, färbt Haut und Kopf einheitlich in Schlüsselgrün (die Puppe wird nach der
# 3D-Erzeugung über diese Farbe wieder herausgelöst) und rendert Ausschnitte (ganz, Büste, Oberkörper, Beine, Stiefel, Unterarm) als
# Vorlage für die Konzeptbilder. So tragen alle erzeugten Kleidungsstücke von Anfang an Pose und Proportionen des Spiel-Skeletts.
#
# Aufruf in Blender (MCP oder headless):  exec(open(r'…/tools/blender/hero/mannequin.py').read());  setup('male');  render_all(out_dir)
import bpy, bmesh, math, os
from mathutils import Vector

ROOT = r'C:\Users\asuns\Downloads\Stormnights\sturmkrone'
SCENE = 'SK_494B'
KEY_GREEN = (0.0, 0.42, 0.06, 1.0)   # sattes Schlüsselgrün (linear), matt

# Ausschnitte in Metern (x-Mitte, z-Mitte, Breite, Höhe) der männlichen Grundfigur; die weibliche skaliert über ihre Körpergröße
CROPS = {
    'ganz':   (0.0, 0.87, 1.84, 1.84),
    'bueste': (0.0, 1.56, 0.62, 0.62),
    'ober':   (0.0, 1.30, 1.70, 1.00),
    'beine':  (0.0, 0.56, 1.20, 1.20),
    'stiefel': (0.0, 0.27, 0.62, 0.62),
    'arm':    (-0.56, 1.39, 0.52, 0.52),
}


def scene():
    sc = bpy.data.scenes.get(SCENE)
    win = bpy.context.window
    if sc is None:
        # headless (blender --background) gibt es kein Fenster: die Startszene wird zur Arbeitsszene
        if win is None:
            sc = bpy.context.scene; sc.name = SCENE
        else:
            sc = bpy.data.scenes.new(SCENE)
    if win is not None and win.scene is not sc:
        win.scene = sc
    return sc


def clear_scene():
    sc = scene()
    for o in list(sc.collection.all_objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in list(sc.collection.children):
        sc.collection.children.unlink(coll)


def key_material():
    m = bpy.data.materials.get('SK_KeyGreen')
    if m:
        return m
    m = bpy.data.materials.new('SK_KeyGreen')
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = KEY_GREEN
    b.inputs['Roughness'].default_value = 0.85
    return m


def load_base(gender='male'):
    """Grundfigur laden: liefert (Armature, Körper nur Haut, Kopf nur Haut)."""
    sc = scene()
    src = os.path.join(ROOT, 'public', 'assets', 'characters', 'vroid', f'base_{gender}.glb')
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=src)
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == 'ARMATURE')
    body = next(o for o in new if o.type == 'MESH' and o.name.startswith('Body'))
    face = next(o for o in new if o.type == 'MESH' and o.name.startswith('Face'))
    for o in new:
        if o.type == 'MESH' and o not in (body, face):
            bpy.data.objects.remove(o, do_unlink=True)
    arm.name = f'SK_Arm_{gender}'
    body.name = f'SK_Body_{gender}'
    face.name = f'SK_Face_{gender}'
    for ob, keep in ((body, 'Body_00_SKIN'), (face, 'Face_00_SKIN')):
        me = ob.data
        idx = [i for i, m in enumerate(me.materials) if keep in m.name]
        cp = ob.copy(); cp.data = me.copy(); cp.name = ob.name + '_skin'
        if cp.data.shape_keys:
            cp.shape_key_clear()
        sc.collection.objects.link(cp)
        bm = bmesh.new(); bm.from_mesh(cp.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index not in idx], context='FACES')
        bm.to_mesh(cp.data); bm.free()
        ob.hide_set(True); ob.hide_render = True
    return arm, bpy.data.objects[body.name + '_skin'], bpy.data.objects[face.name + '_skin']


def make_mannequin(gender='male'):
    """Schlüsselgrüne Puppe (Haut + Kopf, ohne Augen, Mund und Brauen)."""
    arm, body, face = load_base(gender)
    mat = key_material()
    for ob in (body, face):
        ob.data.materials.clear()
        ob.data.materials.append(mat)
        for p in ob.data.polygons:
            p.material_index = 0
            p.use_smooth = True
    return arm, body, face


def studio(gender='male'):
    sc = scene()
    sc.render.engine = sc.render.engine  # bleibt, wie der Nutzer es eingestellt hat (EEVEE)
    w = sc.world or bpy.data.worlds.new('SK_World')
    sc.world = w
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (0.78, 0.78, 0.78, 1)
    bg.inputs[1].default_value = 1.0
    for n, loc, e in (('SK_Key', (1.6, 3.0, 2.6), 3.2), ('SK_Fill', (-2.2, 2.4, 1.4), 1.6), ('SK_Rim', (0.0, -3.0, 2.4), 1.2)):
        li = bpy.data.objects.get(n)
        if not li:
            d = bpy.data.lights.new(n, 'SUN'); li = bpy.data.objects.new(n, d); sc.collection.objects.link(li)
        li.data.energy = e
        li.location = loc
        li.rotation_euler = (Vector((0, 0, 1.1)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.objects.get('SK_Cam')
    if not cam:
        cd = bpy.data.cameras.new('SK_Cam'); cam = bpy.data.objects.new('SK_Cam', cd); sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    sc.camera = cam
    return cam


def shoot(path, crop='ganz', k=1.0, res=1024, side=False):
    """Ausschnitt von vorn (die Figur schaut nach +Y) als PNG; `side` = Dreiviertelansicht."""
    sc = scene()
    cam = studio()
    cx, cz, w, h = CROPS[crop]
    cx *= k; cz *= k; w *= k; h *= k
    cam.data.ortho_scale = max(w, h)
    if side:
        d = Vector((2.6, 3.4, 0.0))
    else:
        d = Vector((0.0, 4.0, 0.0))
    cam.location = Vector((cx, 0, cz)) + d
    cam.rotation_euler = (Vector((cx, 0, cz)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.resolution_x = res
    sc.render.resolution_y = int(res * h / w) if abs(w - h) > 1e-6 else res
    sc.render.film_transparent = False
    sc.render.filepath = path
    sc.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)
    return path
