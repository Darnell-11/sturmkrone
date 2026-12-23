# Update 6.0 · Gemeinsames Studio der gerenderten Gegenstandsbilder (Kleidung: render_wear_art.py, Waren: render_ware_art.py). Cycles auf der CPU,
# 512 × 512 mit durchsichtigem Grund, dasselbe Licht wie render_item_models.py. Nur im Blender-Python (headless) zu benutzen.
import bpy, math, os
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')).replace('\\', '/') + '/'
sc = bpy.context.scene

def studio(samples=72, size=512):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 6
    sc.render.threads_mode = 'FIXED'; sc.render.threads = max(4, (os.cpu_count() or 8) // 2)
    sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = size
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    vt = {i.identifier for i in type(sc.view_settings).bl_rna.properties['view_transform'].enum_items}
    if 'Filmic' in vt: sc.view_settings.view_transform = 'Filmic'
    sc.view_settings.look = 'None'
    w = bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True; nt = w.node_tree
    bg = next(n for n in nt.nodes if n.type == 'BACKGROUND'); tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); ramp = nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], ramp.inputs[0]); nt.links.new(ramp.outputs[0], bg.inputs[0])
    e = ramp.color_ramp.elements; e[0].position, e[0].color = 0.0, (0.05, 0.07, 0.10, 1); e[1].position, e[1].color = 1.0, (0.95, 0.78, 0.55, 1); m = ramp.color_ramp.elements.new(0.52); m.color = (0.20, 0.17, 0.15, 1)
    bg.inputs[1].default_value = 0.8
    cam = bpy.data.objects.new('C', bpy.data.cameras.new('C')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 85
    def lamp(name, loc, sz, power, col):
        d = bpy.data.lights.new(name, 'AREA'); d.size = sz; d.energy = power; d.color = col; o = bpy.data.objects.new(name, d); sc.collection.objects.link(o)
        o.location = loc; o.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    lamp('key', (-2.6, -2.8, 3.4), 1.6, 330, (1.0, 0.88, 0.70)); lamp('fill', (3.4, -2.6, 0.4), 3.0, 60, (0.62, 0.78, 1.0))
    lamp('rim', (2.2, 3.0, 2.6), 1.4, 380, (0.66, 0.84, 1.0)); lamp('kick', (-3.0, 2.4, -0.6), 1.6, 150, (1.0, 0.62, 0.34))

def lin(hexc):
    c = [int(hexc[i:i + 2], 16) / 255 for i in (1, 3, 5)]; return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
def tree(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; return m, nt, next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
def rgba(sockets): return [s for s in sockets if s.type == 'RGBA']
_mats = {}
def mat(c, metal=0.0, rough=0.6, scale=40, bump=0.3, wear=0.45, emit=0.0, coat=0.0, trans=0.0, weave=0.0):
    """Werkstoff ohne Karten: Rauschen auf Farbe und Höhe, blanke Kanten (Pointiness), auf Wunsch Gewebe"""
    k = (c, metal, rough, scale, bump, wear, emit, coat, trans, weave)
    if k in _mats: return _mats[k]
    m, nt, p = tree('stoff'); L = lin(c); N, K = nt.nodes, nt.links
    no = N.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = scale; no.inputs['Detail'].default_value = 8
    geo = N.new('ShaderNodeNewGeometry'); r = N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = 0.50; r.color_ramp.elements[1].position = 0.60; K.new(geo.outputs['Pointiness'], r.inputs[0])
    a = N.new('ShaderNodeMix'); a.data_type = 'RGBA'; ai = rgba(a.inputs); f = 0.66 if metal else 0.6; ai[0].default_value = (*[x * f for x in L], 1); ai[1].default_value = (*[min(1, x * 1.25 + 0.01) for x in L], 1); K.new(no.outputs[0], a.inputs[0])
    b = N.new('ShaderNodeMix'); b.data_type = 'RGBA'; bi = rgba(b.inputs); K.new(rgba(a.outputs)[0], bi[0]); bi[1].default_value = (*[min(1, x * 1.6 + (0.06 if metal else 0.03)) for x in L], 1)
    mu = N.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = wear; K.new(r.outputs[0], mu.inputs[0]); K.new(mu.outputs[0], b.inputs[0]); K.new(rgba(b.outputs)[0], p.inputs['Base Color'])
    p.inputs['Metallic'].default_value = metal; p.inputs['Roughness'].default_value = rough
    h = no.outputs[0]
    if weave:
        tc = N.new('ShaderNodeTexCoord'); wv = N.new('ShaderNodeTexWave'); wv.inputs['Scale'].default_value = weave; wv.inputs['Distortion'].default_value = 0.6; K.new(tc.outputs['Object'], wv.inputs['Vector'])
        ad = N.new('ShaderNodeMath'); ad.operation = 'ADD'; K.new(wv.outputs[1], ad.inputs[0]); K.new(no.outputs[0], ad.inputs[1]); h = ad.outputs[0]
    bu = N.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = bump; bu.inputs['Distance'].default_value = 0.004; K.new(h, bu.inputs['Height']); K.new(bu.outputs[0], p.inputs['Normal'])
    if emit: # Filmic bleicht helle Flächen aus: Leuchten satt in der Farbe und in der Stärke gestaucht
        q = max(L); E = [(x / q) ** 1.5 * q for x in L]; p.inputs['Emission Color'].default_value = (*E, 1); p.inputs['Emission Strength'].default_value = emit if emit < 0.8 else 0.8 + 0.28 * (emit - 0.8) ** 0.75
        if emit > 1: # Eigenfarbe dunkel, sonst legt das Studiolicht Weiß darüber
            for i in range(2): ai[i].default_value = (*[0.35 * x for x in E], 1)
            mu.inputs[1].default_value = 0
            if L[0] > 0.6 and L[1] < 0.4 * L[0] and L[2] < 0.1: # Glut: von dunkelrot bis gelb statt einer flachen Fläche, die Filmic zu Lachsrosa bleicht
                gl = N.new('ShaderNodeTexNoise'); gl.inputs['Scale'].default_value = 7; gl.inputs['Detail'].default_value = 5; gr = N.new('ShaderNodeValToRGB'); K.new(gl.outputs[0], gr.inputs[0]); e = gr.color_ramp.elements
                e[0].position, e[0].color = 0.36, (0.22, 0.006, 0, 1); e[1].position, e[1].color = 0.70, (1.0, 0.42, 0.03, 1); mid = e.new(0.53); mid.color = (0.62, 0.07, 0, 1)
                K.new(gr.outputs[0], p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = 1.15
    if coat: p.inputs['Coat Weight'].default_value = coat; p.inputs['Coat Roughness'].default_value = 0.12
    if trans: p.inputs['Transmission Weight'].default_value = trans; p.inputs['IOR'].default_value = 1.45
    _mats[k] = m; return m
def mapped(col, nrm, orm, metal=None, rough=None, name='karten'):
    """Kartensatz des Spiels (Farbe, Relief, ORM: G = Rauheit, B = Metall); `metal`/`rough` heben die Werte an"""
    m, nt, p = tree(name); N, K = nt.nodes, nt.links
    def img(f, data):
        t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f, check_existing=True)
        if data: t.image.colorspace_settings.name = 'Non-Color'
        return t
    K.new(img(col, False).outputs[0], p.inputs['Base Color']); s = N.new('ShaderNodeSeparateColor'); K.new(img(orm, True).outputs[0], s.inputs[0])
    if rough is None: K.new(s.outputs[1], p.inputs['Roughness'])
    else: q = N.new('ShaderNodeMath'); q.operation = 'MULTIPLY'; q.inputs[1].default_value = rough; K.new(s.outputs[1], q.inputs[0]); K.new(q.outputs[0], p.inputs['Roughness'])
    if metal is None: K.new(s.outputs[2], p.inputs['Metallic'])
    else: q = N.new('ShaderNodeMath'); q.operation = 'MAXIMUM'; q.inputs[1].default_value = metal; K.new(s.outputs[2], q.inputs[0]); K.new(q.outputs[0], p.inputs['Metallic'])
    n = N.new('ShaderNodeNormalMap'); K.new(img(nrm, True).outputs[0], n.inputs['Color']); K.new(n.outputs[0], p.inputs['Normal']); return m

def load(glb):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=glb if ':' in glb[:3] else ROOT + glb); new = [o for o in bpy.data.objects if o not in before]
    for o in new:
        if o.type == 'MESH' and o.name.startswith('Icosphere'): o.hide_render = True
    ms = [o for o in new if o.type == 'MESH' and not o.name.startswith('Icosphere')]; return ms, next((o for o in new if o.type == 'ARMATURE'), None), new
def bake(o):
    """Netz mit Haltung und Weltlage als eigenständiges Objekt"""
    dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg); me = bpy.data.meshes.new_from_object(ev, depsgraph=dg); me.transform(o.matrix_world)
    n = bpy.data.objects.new('b_' + o.name, me); sc.collection.objects.link(n); return n
def mesh(verts, faces, m, smooth=True, name='teil'):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update(); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); me.materials.append(m)
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    return o
def join(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); return objs[0]
def mod(o, kind, **kw):
    m = o.modifiers.new(kind.lower(), kind)
    for k, v in kw.items(): setattr(m, k, v)
    return m
def clear():
    for o in list(bpy.data.objects):
        if o.type not in ('CAMERA', 'LIGHT'): bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.curves, bpy.data.armatures, bpy.data.images):
        for x in list(coll):
            if x.users == 0: coll.remove(x)
def shoot(objs, path, az=0.0, el=0.0, roll=0.0, zoom=1.06, trim=True, win=None, ab=None):
    """Objekte drehen (Hochachse, Kippen, Bildebene), auf Einheitsgröße bringen, mittig aufnehmen. win = [x, y, Seite] in Anteilen des Bilds"""
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); pts = []
    for o in objs:
        ev = o.evaluated_get(dg); me = ev.to_mesh(); st = max(1, len(me.vertices) // 5000); pts += [o.matrix_world @ me.vertices[i].co for i in range(0, len(me.vertices), st)]; ev.to_mesh_clear()
    T = Matrix.Rotation(math.radians(roll), 4, 'Y') @ Matrix.Rotation(math.radians(el), 4, 'X') @ Matrix.Rotation(math.radians(az), 4, 'Z'); q = [T @ p for p in pts if ab is None or p.z > ab] # ab: nur was über dieser Höhe liegt, bestimmt den Ausschnitt
    ss = [sorted(v[a] for v in q) for a in range(3)]; n0, n1 = (int(len(q) * 0.002), int(len(q) * 0.998) - 1) if trim else (0, len(q) - 1); lo, hi = [s[n0] for s in ss], [s[n1] for s in ss]
    c = Vector([(a + b) / 2 for a, b in zip(lo, hi)]); k = 2.0 / max(hi[0] - lo[0], hi[2] - lo[2]); M = Matrix.Scale(k, 4) @ Matrix.Translation(-c) @ T
    root = bpy.data.objects.new('Wurzel', None); sc.collection.objects.link(root)
    for o in objs: o.parent = root
    root.matrix_world = M; cam = sc.camera; cam.data.lens, cam.data.shift_x, cam.data.shift_y = 85, 0, 0
    cam.location = (0, -(2.0 / (2 * math.tan(cam.data.angle / 2)) * zoom) - 0.6, 0); cam.rotation_euler = (math.pi / 2, 0, 0)
    if win: x, y, s = win; cam.data.lens = 85 / s; cam.data.shift_x = (x - 0.5) / s; cam.data.shift_y = (0.5 - y) / s
    sc.render.filepath = path; bpy.ops.render.render(write_still=True); print('BILD', os.path.basename(path), flush=True)
