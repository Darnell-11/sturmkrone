# Update 6.0 · Rendert echte Spielmodelle als freigestellte Rohbilder für die Gegenstandsbilder (Cycles, 512 × 512, durchsichtiger Grund).
# Aufruf (headless): blender --background --python tools/ui/render_item_models.py -- <aufträge.json> <Zielordner>
# Auftrag: { name, glb, az, el, roll?, crop? [u0, v0, u1, v1], mode? 'laengs' (lange Achse auf die Diagonale), head? Anteil vom oberen Ende, only? [Knoten] }
import bpy, json, math, os, sys
from mathutils import Matrix, Vector

jobs_file, out = sys.argv[sys.argv.index('--') + 1:][:2]
jobs = json.load(open(jobs_file, encoding='utf-8')); out = os.path.abspath(out); os.makedirs(out, exist_ok=True)
sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 72; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 5
sc.render.threads_mode = 'FIXED'; sc.render.threads = max(4, (os.cpu_count() or 8) // 2) # andere Läufe auf dem Rechner nicht ausbremsen
sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = 512
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
sc.view_settings.view_transform = 'Filmic' if 'Filmic' in {i.identifier for i in type(sc.view_settings).bl_rna.properties['view_transform'].enum_items} else sc.view_settings.view_transform
sc.view_settings.look = 'None'

# Umgebung: warmes Zimmerlicht oben, kühles Meerlicht unten – dieselbe Stimmung wie die gemalten Vorräte
w = bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True; nt = w.node_tree
bg = next(n for n in nt.nodes if n.type == 'BACKGROUND'); tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); ramp = nt.nodes.new('ShaderNodeValToRGB')
nt.links.new(tc.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], ramp.inputs[0]); nt.links.new(ramp.outputs[0], bg.inputs[0])
e = ramp.color_ramp.elements; e[0].position, e[0].color = 0.0, (0.05, 0.07, 0.10, 1); e[1].position, e[1].color = 1.0, (0.95, 0.78, 0.55, 1); m = ramp.color_ramp.elements.new(0.52); m.color = (0.20, 0.17, 0.15, 1)
bg.inputs[1].default_value = 0.75

cam = bpy.data.objects.new('C', bpy.data.cameras.new('C')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'PERSP'; cam.data.lens = 85
def lamp(name, loc, size, power, col):
    d = bpy.data.lights.new(name, 'AREA'); d.size = size; d.energy = power; d.color = col; o = bpy.data.objects.new(name, d); sc.collection.objects.link(o)
    o.location = loc; o.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
# Bild-Raum der Lichter: x rechts, −y zur Kamera, z oben (Modell wird auf Einheitsgröße gebracht)
lamp('key', (-2.6, -2.8, 3.4), 1.6, 330, (1.0, 0.88, 0.70)); lamp('fill', (3.4, -2.6, 0.4), 3.0, 55, (0.62, 0.78, 1.0)); lamp('rim', (2.2, 3.0, 2.6), 1.4, 380, (0.66, 0.84, 1.0)); lamp('kick', (-3.0, 2.4, -0.6), 1.6, 150, (1.0, 0.62, 0.34))

for j in jobs:
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=j['glb']); new = [o for o in bpy.data.objects if o not in before]
    ms = [o for o in new if o.type == 'MESH' and not o.name.startswith('Icosphere')]
    if j.get('only'): ms = [o for o in ms if any(k in o.name for k in j['only'])]
    for o in new:
        if o.type == 'MESH' and o not in ms: o.hide_render = True
    for mat in {s.material for o in ms for s in o.material_slots if s.material}:
        if j.get('maps') and mat.use_nodes: # Waffen: ein Kartensatz neben dem Modell
            p = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); nn = mat.node_tree.nodes; ln = mat.node_tree.links
            def img(f, data):
                t = nn.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f, check_existing=True)
                if data: t.image.colorspace_settings.name = 'Non-Color'
                return t
            c, nr, om = j['maps']; ln.new(img(c, False).outputs[0], p.inputs['Base Color'])
            s = nn.new('ShaderNodeSeparateColor'); ln.new(img(om, True).outputs[0], s.inputs[0]); ln.new(s.outputs[1], p.inputs['Roughness']); ln.new(s.outputs[2], p.inputs['Metallic'])
            nm = nn.new('ShaderNodeNormalMap'); ln.new(img(nr, True).outputs[0], nm.inputs['Color']); ln.new(nm.outputs[0], p.inputs['Normal'])
    if j.get('roles'): # Ausrüstung: Materialname = Rolle, Farbe und Oberfläche aus data/gear.ts
        FIN = { 'stahl': (1.0, 0.30), 'dunkelstahl': (1.0, 0.36), 'gold': (1.0, 0.24), 'leder': (0.0, 0.52), 'stoff': (0.0, 0.86), 'seide': (0.0, 0.42), 'schuppen': (0.55, 0.34), 'glut': (0.0, 0.4), 'holz': (0.0, 0.6), 'fell': (0.0, 0.95), 'knochen': (0.0, 0.5) }
        for mat in {s.material for o in ms for s in o.material_slots if s.material}:
            role = mat.name.split('.')[0]; r = j['roles'].get(role) or { 'finish': 'gold' if role == 'gold' else 'stahl' if role in ('steel', 'edge') else 'leder', 'c': { 'gold': '#D8A83E', 'steel': '#B9C2CC', 'edge': '#E6ECF2', 'leather': '#5A3A22', 'wood': '#6A4426', 'dark': '#2A2420' }.get(role, '#8A7A5A') }
            c = [int(r['c'][i:i + 2], 16) / 255 for i in (1, 3, 5)]; lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
            mt, ro = FIN.get(r['finish'], (0.0, 0.6)); mat.use_nodes = True; nt2 = mat.node_tree; p = next(n for n in nt2.nodes if n.type == 'BSDF_PRINCIPLED')
            for l in list(nt2.links):
                if l.to_node == p and l.to_socket.name in ('Base Color', 'Metallic', 'Roughness', 'Normal'): nt2.links.remove(l)
            # Struktur: feines Rauschen auf Farbe, Rauheit und Höhe, abgenutzte Kanten heller
            no = nt2.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 26 if mt else 60; no.inputs['Detail'].default_value = 8
            geo = nt2.nodes.new('ShaderNodeNewGeometry'); rmp = nt2.nodes.new('ShaderNodeValToRGB'); rmp.color_ramp.elements[0].position = 0.47; rmp.color_ramp.elements[1].position = 0.60; nt2.links.new(geo.outputs['Pointiness'], rmp.inputs[0])
            a = nt2.nodes.new('ShaderNodeMix'); a.data_type = 'RGBA'; ci = [s for s in a.inputs if s.type == 'RGBA']; ci[0].default_value = (*[x * (0.62 if mt else 0.55) for x in lin], 1); ci[1].default_value = (*[min(1, x * 1.25 + 0.01) for x in lin], 1); nt2.links.new(no.outputs[0], a.inputs[0])
            b = nt2.nodes.new('ShaderNodeMix'); b.data_type = 'RGBA'; bi = [s for s in b.inputs if s.type == 'RGBA']; ro2 = [s for s in a.outputs if s.type == 'RGBA'][0]; nt2.links.new(ro2, bi[0]); bi[1].default_value = (*[min(1, x * 1.6 + 0.06) for x in lin], 1); nt2.links.new(rmp.outputs[0], b.inputs[0])
            nt2.links.new([s for s in b.outputs if s.type == 'RGBA'][0], p.inputs['Base Color']); p.inputs['Metallic'].default_value = mt; p.inputs['Roughness'].default_value = ro
            bu = nt2.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = 0.12 if mt else 0.35; bu.inputs['Distance'].default_value = 0.004; nt2.links.new(no.outputs[0], bu.inputs['Height']); nt2.links.new(bu.outputs[0], p.inputs['Normal'])
            if r['finish'] == 'glut': p.inputs['Emission Color'].default_value = (*lin, 1); p.inputs['Emission Strength'].default_value = 2.4
    pts = []
    for o in ms:
        mw = o.matrix_world; vs = o.data.vertices; st = max(1, len(vs) // 6000)
        pts += [mw @ vs[i].co for i in range(0, len(vs), st)]
    def bounds(p): return [min(v[a] for v in p) for a in range(3)], [max(v[a] for v in p) for a in range(3)]
    lo, hi = bounds(pts); mid = Vector([(a + b) / 2 for a, b in zip(lo, hi)])
    R = Matrix.Identity(4)
    if j.get('mode') == 'laengs':
        ax = max(range(3), key=lambda a: hi[a] - lo[a]); v = Vector((0, 0, 0)); v[ax] = 1.0
        R = v.rotation_difference(Vector((0, 0, 1))).to_matrix().to_4x4()
        if j.get('flip'): R = Matrix.Rotation(math.pi, 4, 'X') @ R
    if j.get('breit'): # Klingen zeigen ihre breite Seite
        q0 = [R @ (p - mid) for p in pts]; b0, b1 = bounds(q0)
        if b1[1] - b0[1] > b1[0] - b0[0]: R = Matrix.Rotation(math.pi / 2, 4, 'Z') @ R
    # Drehen vor der Kamera: erst um die Hochachse (az), dann kippen (el), zuletzt in der Bildebene (roll)
    T = Matrix.Rotation(math.radians(j.get('roll', 0)), 4, 'Y') @ Matrix.Rotation(math.radians(j.get('el', 0)), 4, 'X') @ Matrix.Rotation(math.radians(j.get('az', 0)), 4, 'Z') @ R @ Matrix.Translation(-mid)
    q = [T @ p for p in pts]
    if j.get('head'): # nur das obere Ende (Stäbe): Mitte auf den Kopf legen, der Schaft läuft aus dem Bild
        zs = [(R @ Matrix.Translation(-mid) @ p).z for p in pts]; cut = max(zs) - (max(zs) - min(zs)) * j['head']; sel = [b for a, b in zip(zs, q) if a > cut]
    elif j.get('half'): sel = [b for a, b in zip(pts, q) if a.x > mid.x] # Schulterpaar: eine Seite füllt das Bild
    else: sel = q
    if j.get('trim'): # einzelne Ausreißer (Schnüre, Hilfspunkte) bestimmen den Ausschnitt nicht
        ss = [sorted(v[a] for v in sel) for a in range(3)]; n0, n1 = int(len(sel) * 0.004), int(len(sel) * 0.996) - 1; sel = [Vector([ss[a][n0] for a in range(3)]), Vector([ss[a][n1] for a in range(3)])]
    lo, hi = bounds(sel); c = Vector([(a + b) / 2 for a, b in zip(lo, hi)]); size = max(hi[0] - lo[0], hi[2] - lo[2]); k = 2.0 / size
    M = Matrix.Scale(k, 4) @ Matrix.Translation(-c) @ T
    roots = [o for o in new if o.parent is None]
    for o in roots: o.matrix_world = M @ o.matrix_world
    cam.data.lens, cam.data.shift_x, cam.data.shift_y = 85, 0, 0 # vor der Entfernung: der Bildwinkel des vorigen Ausschnitts gilt sonst weiter
    d = 2.0 / (2 * math.tan(cam.data.angle / 2)) * j.get('zoom', 1.12); cam.location = (0, -d - 0.6, 0); cam.rotation_euler = (math.pi / 2, 0, 0)
    if j.get('win'): # Ausschnitt [Mitte x, Mitte y, Seite] in Punkten des 512er-Bilds: gleiche Sicht, volle Auflösung
        cx, cy, side = j['win']; f = 512 / side; cam.data.lens = 85 * f; cam.data.shift_x = (cx / 512 - 0.5) * f; cam.data.shift_y = (0.5 - cy / 512) * f
    sc.render.filepath = os.path.join(out, j['name'] + '.png'); bpy.ops.render.render(write_still=True); print('BILD', j['name'], flush=True)
    for o in new: bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for x in list(coll):
            if x.users == 0: coll.remove(x)
