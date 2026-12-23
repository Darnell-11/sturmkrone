# Inseln 6.0 – Grundfarbe der vier Hafen-Häuser von fünf Seiten (vorn, rechts, hinten, links, oben) als Bild ohne Licht: daraus baut
# tools/islands600/haus_stufen.mjs den Fern-Atlas. Aufruf: blender --background --factory-startup --python tools/blender/islands600/haus_ansichten.py
import bpy, os, math
from mathutils import Vector, Matrix
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..')); OUT = os.path.join(ROOT, 'qa_tmp', '600_aaa_masterwork', 'c', 'kit', 'ansicht'); os.makedirs(OUT, exist_ok=True)
PX = 90; sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 16; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 0; sc.cycles.transparent_max_bounces = 8
sc.render.film_transparent = True; sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.resolution_percentage = 100
for id in ('blockhuette', 'kolonialhaus', 'strohhuette', 'toskanahaus'):
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(); bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'public', 'assets', 'world', 'harbor_496d', id + '.glb'))
    lo, hi = [1e9] * 3, [-1e9] * 3
    for o in list(bpy.data.objects):
        if o.type != 'MESH': continue
        for v in o.data.vertices:
            w = o.matrix_world @ v.co; g = (w.x, w.z, -w.y)                       # Spiel: x, y oben, z vorn
            for c in range(3): lo[c] = min(lo[c], g[c]); hi[c] = max(hi[c], g[c])
        for sl in o.material_slots:
            nt = sl.material.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); src = b.inputs['Base Color'].links[0].from_socket if b.inputs['Base Color'].links else None
            em = nt.nodes.new('ShaderNodeEmission'); out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
            if src: nt.links.new(src, em.inputs[0])
            nt.links.new(em.outputs[0], out.inputs[0])
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'; cam.data.clip_end = 100
    mid = [(a + b) / 2 for a, b in zip(lo, hi)]; B = lambda x, y, z: Vector((x, -z, y))
    # (Name, Blickrichtung der Kamera, Bild-rechts, Bild-oben) in Spielachsen
    for n, d, r, u in (('vorn', (0, 0, -1), (1, 0, 0), (0, 1, 0)), ('rechts', (-1, 0, 0), (0, 0, -1), (0, 1, 0)), ('hinten', (0, 0, 1), (-1, 0, 0), (0, 1, 0)), ('links', (1, 0, 0), (0, 0, 1), (0, 1, 0)), ('oben', (0, -1, 0), (1, 0, 0), (0, 0, -1))):
        size = [hi[c] - lo[c] for c in range(3)]; w = sum(abs(r[c]) * size[c] for c in range(3)); hh = sum(abs(u[c]) * size[c] for c in range(3))
        X, Y, Z = B(*r), B(*u), -B(*d); M = Matrix((X, Y, Z)).transposed().to_4x4(); M.translation = B(*mid) + Z * 40; cam.matrix_world = M
        sc.render.resolution_x = round(w * PX); sc.render.resolution_y = round(hh * PX); cam.data.ortho_scale = max(w, hh)
        sc.render.filepath = os.path.join(OUT, f'{id}_{n}.png'); bpy.ops.render.render(write_still=True)
    print('ANSICHT', id, [round(v, 3) for v in lo], [round(v, 3) for v in hi])
