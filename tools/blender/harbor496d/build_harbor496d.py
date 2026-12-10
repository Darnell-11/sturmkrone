# 4.9.6d – Hafen-Assets aus dem Meshy-Pool (headless, Blender 5.3):
#   blender -b --factory-startup --python tools/blender/harbor496d/build_harbor496d.py -- <pool> <out> <qa> [id ...]
#
# Je Modell:
#   1. Import, alle Netze zusammenfassen, echte Meter-Größe, Drehpunkt unten mittig (Boden auf y = 0 im Spiel)
#   2. Reduktion mit UV-Erhalt: Decimate (Collapse) auf das Dreiecks-Budget, die alten UVs und Karten bleiben
#   3. Prüfung auf zerrissene Texturen: Workbench-Bilder (nur Farbkarte, flaches Licht) hoch gegen reduziert aus drei Richtungen,
#      Abweichung je Bildpunkt; zerrissene Atlanten (Meshy-Atlanten haben tausende kleine Inseln) fallen dabei auf
#   4. Rückfall bei Rissen: neue UVs (Smart UV Project) und Backen vom Original (Farbe, Tangenten-Normale, Rauheit, Metall) in 1K/2K
#   5. Endkontrolle (dieselbe Prüfung gegen das Ergebnis), Export als GLB mit WebP-Karten und Draco-Geometrie
# Bericht: <qa>/report.json (Dreiecke, Maße, Weg, Abweichungen, Dateigröße) und Vergleichsbilder <qa>/<id>_cmp.png
import bpy, bmesh, sys, os, json, math, time
import numpy as np
from mathutils import Vector

sys.stdout.reconfigure(encoding='utf-8')
argv = sys.argv[sys.argv.index('--') + 1:]
POOL, OUT, QA = argv[0], argv[1], argv[2]
ONLY = set(argv[3:])
os.makedirs(OUT, exist_ok=True)
os.makedirs(QA, exist_ok=True)
U = os.path.join(POOL, '_unpacked')

# id: Quelle, Dreiecks-Budget, Maß (Art, Meter), Kartengröße
SPECS = [
    ('brunnen',   os.path.join(U, 'Meshy_AI_Entwined_Well_20260727_texture.glb'),           8000,  ('h', 2.6),  2048),
    ('fels',      os.path.join(U, 'Meshy_AI_苔原岩石_20260612_texture.glb'), 6000,  ('h', 3.0),  2048),
    ('wrack',     os.path.join(U, 'Meshy_AI_Skull_Sails_of_the_Lost_Wreck_20260904_texture.glb'), 18000, ('l', 30.0), 2048),
    ('treibholz', os.path.join(U, 'Meshy_AI_Weathered_Driftwood_20261009_texture.glb'),     4000,  ('l', 3.2),  1024),
    ('baumstamm', os.path.join(U, 'Meshy_AI_Mossy_Hollow_Log_20261009_texture.glb'),        4000,  ('l', 3.8),  1024),
    ('wurzel',    os.path.join(U, 'Meshy_AI_Gnarled_Tree_Root_20261130_texture.glb'),       4000,  ('l', 2.6),  1024),
    ('fass',      os.path.join(POOL, 'Meshy_AI_Ironbound_Oak_Barrel_20261115_texture.glb'), 2500,  ('h', 1.0),  1024),
    ('kiste',     os.path.join(POOL, 'Meshy_AI_Ironbound_Wooden_Crate_20260826_texture.glb'), 1500, ('h', 0.9),  1024),
    ('kanone',    os.path.join(POOL, 'Meshy_AI_Kanone_20261128_texture.glb'),               4000,  ('h', 1.3),  1024),
    ('poller',    os.path.join(POOL, 'Meshy_AI_Weathered_Mooring_Posts_20261118_texture.glb'), 6500, ('h', 1.6),  1024),   # Taurolle zerfällt unter ~6k
    # 4.9.6d-Abschluss: Löwenbrunnen für die Platzmitte, 4,4 m Becken (Flachseite zu Flachseite), 3,84 m hoch; Wasser kommt aus dem Code
    ('fontaene',  os.path.join(POOL, 'Meshy_AI_Fonte_dos_Leoes_Fountain_20260929_image-to-3d-texture.glb'), 16000, ('l', 4.4), 2048),
    # 4.9.6e: Ausstattung für Taverne, Schmiede, Markt, Bastion und Bucht (die alte Meshy-Schmiede N2 entfällt, die Schmiede ist jetzt ein Bau aus dem Code)
    ('krug',      os.path.join(POOL, 'Meshy_AI_wooden_beer_mug_3d_20261208_image-to-3d-texture.glb'), 500, ('h', 0.17), 512),
    ('hocker',    os.path.join(POOL, 'Meshy_AI_Weathered_Wooden_Stool_20261114_texture.glb'), 1000, ('h', 0.76), 512),
    ('amboss',    os.path.join(POOL, 'Meshy_AI_Blacksmith_s_Anvil_20260421_texture.glb'), 1500, ('l', 1.05), 512),
    ('tisch',     os.path.join(POOL, 'Meshy_AI_Rustic_Round_Wooden_Table_20261205_texture.glb'), 2000, ('h', 0.76), 1024),
    ('gewuerzstand', os.path.join(POOL, 'Meshy_AI_Spice_Bazaar_Stall_20261004_texture_remesh_tri.glb'), 3500, ('h', 2.7), 1024),
    ('anker',     os.path.join(POOL, 'Meshy_AI_massive_anchor_boss_3d_20261028_texture.glb'), 2500, ('h', 2.8), 1024),
    ('karren',    os.path.join(POOL, 'Meshy_AI_Rustic_Merchant_Wagon_20261128_texture.glb'), 4500, ('l', 4.2), 1024),
    ('esse',      os.path.join(POOL, 'Meshy_AI_The_Forge_Table_20261018_texture.glb'), 6000, ('l', 2.8), 1024),
    ('ruderboot', os.path.join(POOL, 'Meshy_AI_Netted_Rowboat_20260704_texture_remesh_tri.glb'), 4500, ('l', 4.2), 1024),
    ('tresen',    os.path.join(POOL, 'Meshy_AI_The_Dragon_s_Cellar_20260823_texture.glb'), 10000, ('l', 5.0), 1024),
    ('segelboot', os.path.join(POOL, 'Meshy_AI_Weathered_Sailboat_20260924_texture.glb'), 6000, ('l', 7.0), 1024),
    ('segelboot2', os.path.join(POOL, 'Meshy_AI_Ancient_Sailboat_20261114_texture.glb'), 6000, ('l', 8.0), 1024),
    # 4.9.6e Teil 1b: 28 ausgewählte Modelle (Nummern aus qa_tmp/496e1/inventar_1b.json); 2K nur Gebäude, 1K große Props und Bäume, 512 kompakte Deko
    ('frangipani', os.path.join(POOL, 'Meshy_AI_Blooming_Frangipani_Tree_20260824_texture_remesh_tri.glb'), 8000, ('h', 4.6), 1024),
    ('efeu', os.path.join(POOL, 'Meshy_AI_Climbing_Ivy_Vines_3D_20261007_image-to-3d-texture_remesh_tri.glb'), 4000, ('h', 3.2), 512),
    ('farn', os.path.join(POOL, 'Meshy_AI_Emerald_Fern_Canopy_20261114_texture.glb'), 4000, ('h', 1.15), 1024),
    ('dschungelbaum', os.path.join(POOL, 'Meshy_AI_realistic_jungle_tree_20261006_image-to-3d-texture.glb'), 11000, ('h', 11.0), 1024),
    ('kokospalme', os.path.join(POOL, 'Meshy_AI_tropical_coconut_palm_tree_20261011_image-to-3d-texture.glb'), 11000, ('h', 9.5), 1024),
    ('blockhuette', os.path.join(POOL, 'Meshy_AI_CliffsideCabin3D_20261203_image-to-3d-texture_remesh_tri.glb'), 9870, ('l', 7.2), 2048),
    ('kolonialhaus', os.path.join(POOL, 'Meshy_AI_Colorful_Colonial_Building_20261202_texture.glb'), 16000, ('l', 10.5), 2048),
    ('strohhuette', os.path.join(POOL, 'Meshy_AI_Thatch_and_Wattle_Homestead_20261201_texture.glb'), 15000, ('l', 9.0), 2048),
    ('toskanahaus', os.path.join(POOL, 'Meshy_AI_village_house_tuscany_20260914_texture.glb'), 14000, ('l', 9.0), 2048),
    ('keramikstand', os.path.join(POOL, 'Meshy_AI_Earthenware_Market_Stall_20261114_texture.glb'), 9000, ('l', 3.4), 1024),
    ('galgen', os.path.join(POOL, 'Meshy_AI_Galgen_20261120_texture.glb'), 6000, ('h', 4.4), 1024),
    ('fleischerstand', os.path.join(POOL, 'Meshy_AI_Rustic_Butcher_s_Stall_20261030_texture.glb'), 9000, ('l', 3.4), 1024),
    ('anschlagbrett', os.path.join(POOL, 'Meshy_AI_Rustic_Notice_Board_20261027_texture.glb'), 4000, ('h', 2.5), 1024),
    ('eisentruhe', os.path.join(POOL, 'Meshy_AI_Strict_orthographic_front_view_of_a_20260424_texture.glb'), 9000, ('l', 1.15), 512),
    ('prunktruhe', os.path.join(POOL, 'Meshy_AI_Gilded_Treasure_Chest_20261015_texture.glb'), 3000, ('l', 1.05), 512),
    ('steinkamin', os.path.join(POOL, 'Meshy_AI_Hearth_of_Emberstone_20261124_texture.glb'), 7000, ('h', 2.9), 1024),
    ('kronleuchter', os.path.join(POOL, 'Meshy_AI_Rustic_Candle_Chandelier_20261031_texture_remesh_tri.glb'), 5000, ('l', 1.4), 1024),
    ('wandregal', os.path.join(POOL, 'Meshy_AI_Rustic_Hearth_Shelf_20261116_texture.glb'), 25000, ('l', 2.0), 512),
    ('banner', os.path.join(POOL, 'Meshy_AI_Tattered_Crimson_Banner_20261105_texture.glb'), 2000, ('h', 2.8), 512),
    ('tafel', os.path.join(POOL, 'Meshy_AI_Tavern_Dining_Table_Set_20261208_image-to-3d-texture.glb'), 9000, ('l', 3.2), 1024),
    ('feuerstelle', os.path.join(POOL, 'Meshy_AI_Ember_Ring_20260428_texture.glb'), 3000, ('l', 1.7), 512),
    ('werkbank', os.path.join(POOL, 'Meshy_AI_Ironwood_Forge_Bench_20261104_texture_remesh_tri.glb'), 6000, ('l', 2.1), 1024),
    ('waffenstaender', os.path.join(POOL, 'Meshy_AI_Viking_Weapon_Rack_20261115_texture.glb'), 6000, ('l', 1.9), 1024),
    ('kerzen', os.path.join(POOL, 'Meshy_AI_Melting_Candlelight_Cluster_20261105_texture.glb'), 3000, ('h', 0.5), 512),
    ('kelch', os.path.join(POOL, 'Meshy_AI_Pentacle_Chalice_20261115_texture.glb'), 2000, ('h', 0.34), 512),
    ('engel', os.path.join(POOL, 'Meshy_AI_Silent_Guardian_20261105_texture.glb'), 9000, ('h', 2.5), 1024),
    ('lesepult', os.path.join(POOL, 'Meshy_AI_Stone_Lectern_Reading_Stand_20261202_texture.glb'), 5000, ('h', 1.35), 512),
    ('kirchenbank', os.path.join(POOL, 'Meshy_AI_Wooden_Church_Pew_20261105_texture.glb'), 3500, ('l', 3.4), 1024),
    # 4.9.6e Teil 1d: acht weitere Modelle aus dem Pool (Nummern aus qa_tmp/496e1/inventar_1b.json); Kathedralen-Fenster 1K, Mikro-Deko 512
    ('gotikfenster', os.path.join(POOL, 'Meshy_AI_Gothic_20261119_texture.glb'), 3800, ('h', 4.8), 1024),
    ('rosette', os.path.join(POOL, 'Meshy_AI_Rose_Cathedral_Window_20261023_texture.glb'), 3800, ('h', 4.8), 1024),
    ('backwaren', os.path.join(POOL, 'Meshy_AI_Baking_Supplies_20260408_texture.glb'), 2200, ('l', 0.95), 512),
    ('getreidesaecke', os.path.join(POOL, 'Meshy_AI_Cereales_2_20261119_texture.glb'), 2600, ('l', 1.35), 512),
    ('brotkorb', os.path.join(POOL, 'Meshy_AI_Rustic_Bread_Basket_20261114_texture.glb'), 2200, ('l', 0.62), 512),
    ('holzschrank', os.path.join(POOL, 'Meshy_AI_Helmkeeper_s_Cabinet_20260830_texture.glb'), 3000, ('h', 2.05), 512),
    ('wandfesseln', os.path.join(POOL, 'Meshy_AI_Wall_Mounted_Shackles_20260405_texture.glb'), 2000, ('h', 1.15), 512),
    ('buecherregal', os.path.join(POOL, 'Meshy_AI_Weathered_Tales_20261116_texture.glb'), 3000, ('h', 2.15), 512),
]

# Farbkorrektur der Farbkarte je Modell (Sättigung, Helligkeit): das Moos der Meshy-Felsen und -Stämme ist neongrün – an der Küste
# gedeckt (Oliv, Moos, Ocker), wie die übrige Vegetation des Hafens
GRADE = {'fels': (0.5, 0.86), 'baumstamm': (0.7, 0.92), 'wurzel': (0.85, 1.0), 'treibholz': (0.85, 1.0), 'kiste': (0.92, 2.0), 'brunnen': (0.9, 1.28)}

# 4.9.6e: Modelle aus vielen losen Schalen (Gewürzstand, Esse) lassen sich nicht sauber auf das Budget reduzieren (Collapse bleibt hängen oder
# reißt Löcher). Für sie erst eine geschlossene Hülle per Voxel-Remesh (Kantenlänge = Anteil der größten Ausdehnung), dann reduzieren und vom
# Original backen
VOXEL = {'esse': 1 / 320, 'gewuerzstand': 1 / 480, 'holzschrank': 1 / 300, 'getreidesaecke': 1 / 260}  # 4.9.6e-1d: Schrank und Säcke zerfallen beim direkten Reduzieren
# offene Flächen (Planen, Bretter) vor der Hülle aufdicken (Anteil der größten Ausdehnung), sonst fallen sie durch das Voxel-Raster
SOLID = {'gewuerzstand': 1 / 220}

# 4.9.6e Teil 1b: sRGB-Helligkeit der Farbkarte (Median der belegten Bildpunkte, Luminanz Rec. 709 im sRGB-Raum). Liegt sie unter LIFT_MIN, hebt
# der Bau die Karte auf LIFT_TO an (höchstens LIFT_MAX-fach) – sonst säuft das Modell im PBR-Licht schwarz ab; schwarze Atlas-Füllflächen zählen nicht
LIFT_MIN, LIFT_TO, LIFT_MAX = 0.2, 0.26, 1.6

RECALC_NORMALS = set()
# 4.9.6e-1b: Eisen-Truhe (5 000 nicht-mannigfaltige Kanten): verschweißt räumt Collapse den Korpus ab – ohne Verschweißen bleibt er
NO_WELD = {'eisentruhe'}
TEAR_MEAN, TEAR_FRAC = 0.025, 0.003   # mittlere Abweichung (0 … 1) bzw. Anteil stark abweichender Bildpunkte (> 0,2), ab dem eine Textur als zerrissen gilt (geeicht am Fass: sichtbare Atlas-Flecken bei 0,7 %)


def log(*a):
    print('[h496d]', *a, flush=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def tri_count(o):
    me = o.data
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def import_joined(path, weld=True):
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    if len(meshes) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    for e in [x for x in bpy.context.scene.objects if x.type != 'MESH']:
        bpy.data.objects.remove(e, do_unlink=True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # Meshy trennt das Netz an jeder UV-Naht (glTF: doppelte Eckpunkte). Ohne Verschweißen reduziert Decimate jede Insel für sich und
    # reißt an den Rändern Löcher (dunkle Flecken). Die UVs bleiben je Ecke erhalten.
    if weld:
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.remove_doubles(threshold=0.00001)
        bpy.ops.object.mode_set(mode='OBJECT')
    o.name = 'high'
    return o


def normalize(o, spec):
    """Echte Größe (Höhe oder größte waagrechte Länge) und Drehpunkt unten mittig"""
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    mn = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
    mx = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
    kind, m = spec
    k = m / (mx.z - mn.z) if kind == 'h' else m / max(mx.x - mn.x, mx.y - mn.y)
    o.location = (-(mn.x + mx.x) / 2 * k, -(mn.y + mx.y) / 2 * k, -mn.z * k)
    o.scale = (k, k, k)
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    size = (mx - mn) * k
    return [round(size.x, 3), round(size.y, 3), round(size.z, 3)]


def duplicate(o, name):
    c = o.copy()
    c.data = o.data.copy()
    c.name = name
    bpy.context.scene.collection.objects.link(c)
    return c


def decimate(o, target):
    n = tri_count(o)
    if n <= target:
        return n
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('dec', 'DECIMATE')
    m.decimate_type = 'COLLAPSE'
    m.ratio = target / n
    m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='dec')
    # 4.9.6e: bleibt das Netz deutlich über dem Budget (Kanten an Normalen-Grenzen gesperrt, z. B. Gewürzstand, Esse), ohne Grenzen nachreduzieren –
    # diese Modelle gehen ohnehin den Back-Weg (neue UVs)
    for _ in range(3):
        n2 = tri_count(o)
        if n2 <= target * 1.08:
            break
        m = o.modifiers.new('dec2', 'DECIMATE')
        m.decimate_type = 'COLLAPSE'
        m.ratio = target / n2
        m.use_collapse_triangulate = True
        if hasattr(m, 'delimit'):
            m.delimit = set()
        bpy.ops.object.modifier_apply(modifier='dec2')
    # 4.9.6e-1b: dichtes Laub (Farn, Dschungelbaum, Efeu, Palme) bleibt mit Collapse weit über dem Budget – das Netz ist fast geschlossen,
    # Collapse bleibt bei ~600 k stehen. Stufe 1: Punkte verschweißen und weiter reduzieren; Stufe 2: Voxel-Neuaufbau (0,65 % der größten
    # Kante, ~1,2 cm beim Farn) und dann reduzieren. Diese Modelle gehen ohnehin den Back-Weg (neue UVs, Karten vom Original gebacken).
    def collapse(rounds):
        for _ in range(rounds):
            n2 = tri_count(o)
            if n2 <= target * 1.08:
                return
            m = o.modifiers.new('dec3', 'DECIMATE')
            m.decimate_type = 'COLLAPSE'
            m.ratio = target / n2
            m.use_collapse_triangulate = True
            if hasattr(m, 'delimit'):
                m.delimit = set()
            bpy.ops.object.modifier_apply(modifier='dec3')
    if tri_count(o) > target * 1.25:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=(max(o.dimensions) or 1.0) * 0.0015)
        bm.to_mesh(o.data)
        bm.free()
        collapse(6)
        print('[h496d]   Stufe 1 (verschweißt):', tri_count(o))
    if tri_count(o) > target * 1.25:
        m = o.modifiers.new('vox', 'REMESH')
        m.mode = 'VOXEL'
        m.voxel_size = max(o.dimensions) * 0.0065
        m.use_smooth_shade = True
        bpy.ops.object.modifier_apply(modifier='vox')
        print('[h496d]   Stufe 2 (Voxel', round(m.voxel_size if False else max(o.dimensions) * 0.0065, 4), 'm):', tri_count(o))
        collapse(10)
    return tri_count(o)


def base_color_node(mat):
    p = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not p:
        return None
    s = p.inputs['Base Color']
    if s.links and s.links[0].from_node.type == 'TEX_IMAGE':
        return s.links[0].from_node
    # durch Farbmischer hindurch suchen
    stack = [l.from_node for l in s.links]
    while stack:
        n = stack.pop()
        if n.type == 'TEX_IMAGE':
            return n
        for i in n.inputs:
            stack += [l.from_node for l in i.links]
    return None


def set_active_tex(o):
    for ms in o.material_slots:
        if ms.material and ms.material.use_nodes:
            n = base_color_node(ms.material)
            if n:
                ms.material.node_tree.nodes.active = n


# ---------------------------------------------------------------- Prüfbilder (Workbench, nur Farbkarte, flaches Licht)
def setup_workbench():
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'FLAT'
    sc.display.shading.color_type = 'TEXTURE'
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = 384
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    try:
        sc.view_settings.view_transform = 'Standard'
    except Exception:
        pass
    cam = bpy.data.objects.get('qa_cam')
    if not cam:
        cam = bpy.data.objects.new('qa_cam', bpy.data.cameras.new('qa_cam'))
        sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    return cam


def views(o):
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    mn = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
    mx = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
    c = (mn + mx) / 2
    r = (mx - mn).length / 2
    return c, r


def shoot(objs_visible, cam, c, r, tag):
    sc = bpy.context.scene
    for ob in sc.objects:
        if ob.type == 'MESH':
            ob.hide_render = ob not in objs_visible
    imgs = []
    for i, (az, el) in enumerate([(35, 25), (215, 20), (125, 55)]):
        a, e = math.radians(az), math.radians(el)
        d = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
        cam.location = c + d * r * 3
        cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        cam.data.ortho_scale = r * 2.1
        p = os.path.join(QA, f'_{tag}_{i}.png')
        sc.render.filepath = p
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(p)
        a_ = np.empty(len(im.pixels), dtype=np.float32)
        im.pixels.foreach_get(a_)
        imgs.append(a_.reshape(im.size[1], im.size[0], 4))
        bpy.data.images.remove(im)
        os.remove(p)
    return imgs


def compare(A, B):
    """Abweichung zweier Bildreihen: Mittel über die Fläche, in der eines der beiden etwas zeigt, und Anteil der Punkte > 0,2"""
    tot, big, cnt = 0.0, 0, 0
    for a, b in zip(A, B):
        m = (a[..., 3] > 0.5) | (b[..., 3] > 0.5)
        d = np.abs(a[..., :3] - b[..., :3]).mean(axis=2)
        tot += float(d[m].sum()); big += int((d[m] > 0.2).sum()); cnt += int(m.sum())
    return tot / max(cnt, 1), big / max(cnt, 1)


def save_cmp(A, B, path):
    rows = []
    for a, b in zip(A, B):
        rows.append(np.concatenate([a, b], axis=1))
    g = np.concatenate(rows, axis=0)
    bg = np.array([0.16, 0.17, 0.2, 1.0], dtype=np.float32)
    g = g * g[..., 3:4] + bg * (1 - g[..., 3:4])
    g[..., 3] = 1
    h, w = g.shape[:2]
    im = bpy.data.images.new('cmp', w, h, alpha=True)
    im.pixels.foreach_set(g.ravel())
    im.filepath_raw = path
    im.file_format = 'PNG'
    im.save()
    bpy.data.images.remove(im)


# ---------------------------------------------------------------- Backen (Cycles)
def setup_cycles():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 1
    sc.cycles.use_denoising = False
    dev = 'CPU'
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences
        for t in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
            try:
                pr.compute_device_type = t
                pr.get_devices()
                if any(d.type == t for d in pr.devices):
                    for d in pr.devices:
                        d.use = d.type == t
                    dev = t
                    break
            except TypeError:
                continue
    except Exception as e:
        log('kein GPU-Backen', e)
    sc.cycles.device = 'GPU' if dev != 'CPU' else 'CPU'
    return dev


def new_img(name, size, data):
    im = bpy.data.images.new(name, size, size, alpha=False, float_buffer=False)
    im.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    return im


def smart_uv(o):
    me = o.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='UVMap')
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    try:
        bpy.ops.uv.pack_islands(rotate=True, margin=0.004)
    except Exception as e:
        log('pack', e)
    bpy.ops.object.mode_set(mode='OBJECT')


def input_to_emit(mat, name):
    """Eingang `name` der Quelle (Farbe oder Metall) auf die Emission legen und über EMIT backen; gibt eine Rücknahme zurück.
    Farbe nie über den Diffus-Pass backen: der lässt metallische Teile (Fassreifen, Beschläge) schwarz."""
    nt = mat.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output) if any(n.type == 'OUTPUT_MATERIAL' and n.is_active_output for n in nt.nodes) else next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Strength'].default_value = 1.0
    src = p.inputs[name]
    if src.links:
        nt.links.new(src.links[0].from_socket, em.inputs['Color'])
    else:
        v = src.default_value
        em.inputs['Color'].default_value = (v[0], v[1], v[2], 1) if hasattr(v, '__len__') else (v, v, v, 1)
    old = out.inputs['Surface'].links[0].from_socket if out.inputs['Surface'].links else None
    nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    def undo():
        if old:
            nt.links.new(old, out.inputs['Surface'])
        nt.nodes.remove(em)
    return undo


def bake_set(high, low, size, span):
    sc = bpy.context.scene
    mat = bpy.data.materials.new('baked')
    mat.use_nodes = True
    nt = mat.node_tree
    low.data.materials.clear()
    low.data.materials.append(mat)
    tex = nt.nodes.new('ShaderNodeTexImage')
    nt.nodes.active = tex
    bk = sc.render.bake
    bk.use_selected_to_active = True
    bk.cage_extrusion = span * 0.03
    bk.max_ray_distance = span * 0.07
    bk.margin = max(4, size // 128)
    bk.margin_type = 'EXTEND'
    bpy.ops.object.select_all(action='DESELECT')
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    res = {}
    for key, btype, data, extra in (('albedo', 'EMIT', False, {}), ('normal', 'NORMAL', True, {'normal_space': 'TANGENT'}),
                                    ('rough', 'ROUGHNESS', True, {}), ('metal', 'EMIT', True, {})):
        im = new_img('bk_' + key, size, data)
        tex.image = im
        undos = []
        if btype == 'EMIT':
            for ms in high.material_slots:
                if ms.material:
                    undos.append(input_to_emit(ms.material, 'Base Color' if key == 'albedo' else 'Metallic'))
        t0 = time.time()
        bpy.ops.object.bake(type=btype, use_selected_to_active=True, cage_extrusion=bk.cage_extrusion, max_ray_distance=bk.max_ray_distance, margin=bk.margin, **extra)
        for u in undos:
            u()
        log('  backen', key, f'{time.time() - t0:.1f}s')
        res[key] = im
    # ORM (glTF: G = Rauheit, B = Metall; R = Verdeckung 1)
    n = size * size * 4
    r = np.empty(n, dtype=np.float32); res['rough'].pixels.foreach_get(r)
    m = np.empty(n, dtype=np.float32); res['metal'].pixels.foreach_get(m)
    orm = np.ones(n, dtype=np.float32)
    orm[1::4] = r[0::4]
    orm[2::4] = np.clip(m[0::4], 0, 1)
    om = new_img('bk_orm', size, True)
    om.pixels.foreach_set(orm)
    # Endmaterial: Farbe, Normale, ORM über Separate Color (glTF-Exporter erkennt das Muster)
    for nd in list(nt.nodes):
        nt.nodes.remove(nd)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    p = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(p.outputs['BSDF'], out.inputs['Surface'])
    ta = nt.nodes.new('ShaderNodeTexImage'); ta.image = res['albedo']
    nt.links.new(ta.outputs['Color'], p.inputs['Base Color'])
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = res['normal']
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], p.inputs['Normal'])
    to = nt.nodes.new('ShaderNodeTexImage'); to.image = om
    sp = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(to.outputs['Color'], sp.inputs['Color'])
    nt.links.new(sp.outputs['Green'], p.inputs['Roughness'])
    nt.links.new(sp.outputs['Blue'], p.inputs['Metallic'])
    nt.nodes.active = ta
    for k in ('rough', 'metal'):
        bpy.data.images.remove(res[k])
    return {'albedo': res['albedo'], 'normal': res['normal'], 'orm': om}


def grade_image(im, sat, gain):
    """Farbkarte entsättigen und abdunkeln (Werte im Bildraum, Luminanz nach Rec. 709)"""
    if not im or (sat == 1.0 and gain == 1.0):
        return
    a = np.empty(len(im.pixels), dtype=np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(-1, 4)
    lum = a[:, :3] @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    a[:, :3] = np.clip((a[:, :3] * sat + lum[:, None] * (1 - sat)) * gain, 0, 1)
    im.pixels.foreach_set(a.ravel())
    im.update()


def srgb_level(im):
    if not im:
        return None
    a = np.empty(len(im.pixels), dtype=np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(-1, 4)[::7]
    lum = a[:, :3] @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    lum = lum[(lum > 0.02) & (a[:, 3] > 0.5)]
    return float(np.median(lum)) if len(lum) else None


def lift_dark(im):
    """Helligkeits-Prüfung: (vorher, nachher, Faktor)"""
    v = srgb_level(im)
    if v is None or v >= LIFT_MIN:
        return v, v, 1.0
    k = min(LIFT_MAX, LIFT_TO / max(v, 1e-3))
    grade_image(im, 1.0, k)
    return v, srgb_level(im), k


def downscale_source_maps(o, size):
    """UV-Weg: Karten des Originals auf die Zielgröße verkleinern (der Exporter schreibt sie als WebP)"""
    seen = set()
    for ms in o.material_slots:
        if not ms.material:
            continue
        for n in ms.material.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image and n.image.name not in seen:
                seen.add(n.image.name)
                if max(n.image.size) > size:
                    n.image.scale(size, size)
        # Leuchtkarten fallen weg (Glut und Laternen leuchten im Spiel über das GlowSystem)
        p = next((n for n in ms.material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if p:
            for nm in ('Emission Color', 'Emission'):
                if nm in p.inputs and p.inputs[nm].links:
                    ms.material.node_tree.links.remove(p.inputs[nm].links[0])
            if 'Emission Strength' in p.inputs:
                p.inputs['Emission Strength'].default_value = 0.0


def export(o, path):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    keys = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
    want = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                export_image_format='WEBP', export_image_quality=86, export_texcoords=True, export_normals=True, export_tangents=False,
                export_materials='EXPORT', export_animations=False, export_skins=False, export_morph=False, export_lights=False, export_cameras=False,
                export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6, export_draco_position_quantization=14,
                export_draco_normal_quantization=10, export_draco_texcoord_quantization=12, export_extras=False)
    bpy.ops.export_scene.gltf(**{k: v for k, v in want.items() if k in keys})


report_path = os.path.join(QA, 'report.json')
report = json.load(open(report_path, encoding='utf-8')) if os.path.exists(report_path) else {}
dev = None
for (aid, src, budget, spec, size) in SPECS:
    if ONLY and aid not in ONLY:
        continue
    t0 = time.time()
    log('==', aid, os.path.basename(src))
    reset()
    high = import_joined(src, aid not in NO_WELD)
    tris0 = tri_count(high)
    dims = normalize(high, spec)
    span = max(dims)
    low = duplicate(high, 'low')
    if aid in VOXEL:
        if aid in SOLID:
            so = low.modifiers.new('sol', 'SOLIDIFY')
            so.thickness = span * SOLID[aid]
            so.offset = 0.0
            bpy.context.view_layer.objects.active = low
            bpy.ops.object.modifier_apply(modifier='sol')
        rm = low.modifiers.new('vox', 'REMESH')
        rm.mode = 'VOXEL'
        rm.voxel_size = span * VOXEL[aid]
        rm.use_smooth_shade = False
        bpy.context.view_layer.objects.active = low
        bpy.ops.object.modifier_apply(modifier='vox')
        log('  Voxel-Hülle', tri_count(low))
    tris1 = decimate(low, budget)
    if aid in RECALC_NORMALS:
        # 4.9.6e-1b: Netze mit vielen nicht-mannigfaltigen Kanten (Eisen-Truhe: 5 000) drehen beim Collapse Flächen um – nach außen ausrichten
        bm = bmesh.new()
        bm.from_mesh(low.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(low.data)
        bm.free()
        log('  Normalen nach außen ausgerichtet')
    log('  reduziert', tris0, '->', tris1, 'Maße', dims)
    # Prüfung: UV-Erhalt (alte UVs, alte Karten) gegen das Original
    cam = setup_workbench()
    set_active_tex(high)
    c, r = views(high)
    A = shoot([high], cam, c, r, 'hi')
    B = shoot([low], cam, c, r, 'uv')
    uv_mean, uv_frac = compare(A, B)
    torn = uv_mean > TEAR_MEAN or uv_frac > TEAR_FRAC or aid in VOXEL
    log(f'  UV-Erhalt: Abweichung {uv_mean:.4f}, stark {uv_frac:.4f} ->', 'zerrissen' if torn else 'sauber')
    save_cmp(A, B, os.path.join(QA, f'{aid}_uv.png'))
    if torn:
        dev = dev or setup_cycles()
        bpy.context.scene.render.engine = 'CYCLES'
        smart_uv(low)
        maps = bake_set(high, low, size, span)
        if aid in GRADE:
            grade_image(maps['albedo'], *GRADE[aid])
        path = 'gebacken'
    else:
        downscale_source_maps(low, size)
        if aid in GRADE:
            for ms in low.material_slots:
                n = base_color_node(ms.material) if ms.material else None
                if n:
                    grade_image(n.image, *GRADE[aid])
        path = 'uv'
    # Helligkeits-Prüfung der Farbkarte (sRGB)
    level = None
    if path == 'gebacken':
        level = lift_dark(maps['albedo'])
    else:
        for ms in low.material_slots:
            n = base_color_node(ms.material) if ms.material else None
            if n and n.image:
                level = lift_dark(n.image)
                break
    log('  Helligkeit sRGB', level)
    # Endkontrolle gegen das Original
    setup_workbench()
    set_active_tex(low)
    Cc = shoot([low], cam, c, r, 'fin')
    fin_mean, fin_frac = compare(A, Cc)
    save_cmp(A, Cc, os.path.join(QA, f'{aid}_cmp.png'))
    log(f'  Ergebnis ({path}): Abweichung {fin_mean:.4f}, stark {fin_frac:.4f}')
    bpy.data.objects.remove(high, do_unlink=True)
    out = os.path.join(OUT, f'{aid}.glb')
    export(low, out)
    report[aid] = dict(src=os.path.basename(src), tris_src=tris0, tris=tri_count(low), dims_m=dims, tex=size, path=path, device=dev,
                       uv_check=[round(uv_mean, 4), round(uv_frac, 4)], final_check=[round(fin_mean, 4), round(fin_frac, 4)],
                       kb=round(os.path.getsize(out) / 1024), sec=round(time.time() - t0), srgb=level)
    json.dump(report, open(report_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    log('  fertig', report[aid]['kb'], 'KB', report[aid]['sec'], 's')
log('ALLES FERTIG')
