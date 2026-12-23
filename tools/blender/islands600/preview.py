# Insel-Kit 6.0 – Vorschau: Cycles (OptiX), dieselbe Flächen-Projektion und dieselben Oberflächen wie im Spiel (tex/<rolle>_c/_m.webp)
import bpy, math, os, json, time, contextlib, ctypes
import numpy as np
from mathutils import Vector
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'))
TEX = os.path.join(ROOT, 'public', 'assets', 'world', 'harbor_496d', 'tex')
SETS = json.load(open(os.path.join(TEX, 'sets.json'), encoding='utf-8'))
MAP = {'stein': 'stein', 'koralle': 'koralle', 'putz': 'putz', 'ziegel': 'ziegel', 'schiefer': 'schiefer', 'terrakotta': 'terrakotta', 'holz': 'balken', 'marmor': 'marmor'}
DEPTH = {'stein': 0.045, 'putz': 0.006, 'ziegel': 0.03, 'schiefer': 0.014, 'balken': 0.009, 'koralle': 0.018, 'terrakotta': 0.01, 'marmor': 0.0012}


_HAT = [0]                                                    # verschachtelte Aufrufe teilen sich den schon belegten Platz


@contextlib.contextmanager
def gpu_slot():
    """nimmt einen der zwei GPU-Plätze der Prüf-Läufe (qa/gpu1|2.lock), damit Messungen der anderen nicht gestört werden"""
    d = os.path.join(ROOT, 'qa_tmp', '600_aaa_masterwork', 'qa'); mine = None; t0 = time.time()
    if _HAT[0]: yield; return
    def alive(pid):
        k = ctypes.windll.kernel32; q = k.OpenProcess(0x1000, False, int(pid))
        if not q: return False
        c = ctypes.c_ulong(); k.GetExitCodeProcess(q, ctypes.byref(c)); k.CloseHandle(q); return c.value == 259
    while mine is None and os.path.isdir(d):
        if time.time() - t0 > 2700: raise RuntimeError('GPU-Platz nach 45 min nicht frei')
        for i in (2, 1):
            f = os.path.join(d, f'gpu{i}.lock')
            try:
                fd = os.open(f, os.O_CREAT | os.O_EXCL | os.O_WRONLY); os.write(fd, json.dumps({'pid': os.getpid(), 'lane': 'c-kit', 'script': 'blender'}).encode()); os.close(fd); mine = f; break
            except FileExistsError:
                try:
                    if not alive(json.load(open(f))['pid']): os.unlink(f)
                except Exception: pass
        if mine is None: time.sleep(0.2)
    _HAT[0] = 1
    try: yield
    finally:
        _HAT[0] = 0
        if mine:
            try: os.unlink(mine)
            except OSError: pass


def setup(samples=40, ground=True):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.get_devices()
    for d in p.devices: d.use = d.type == 'OPTIX'
    sc.cycles.device = 'GPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPTIX'
    sc.cycles.max_bounces = 4; sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 90
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = 0.1
    sc.render.use_persistent_data = True
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (0.42, 0.58, 0.82, 1); bg.inputs[1].default_value = 0.85
    s = bpy.data.lights.new('sun', 'SUN'); s.energy = 4.2; s.angle = 0.02; s.color = (1, 0.93, 0.82); so = bpy.data.objects.new('sun', s); sc.collection.objects.link(so)
    so.rotation_euler = (math.radians(48), 0, math.radians(38))
    g = bpy.data.meshes.new('g'); S = 400 if ground else 0.01; g.from_pydata([(-S, -S, 0), (S, -S, 0), (S, S, 0), (-S, S, 0)], [], [(0, 1, 2, 3)]); go = bpy.data.objects.new('g', g); sc.collection.objects.link(go)
    m = bpy.data.materials.new('sand'); m.use_nodes = True; b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value = (0.42, 0.36, 0.25, 1); b.inputs['Roughness'].default_value = 0.95; g.materials.append(m)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    return sc


def role_mat(role):
    m = bpy.data.materials.get('R_' + role)
    if m: return m
    m = bpy.data.materials.new('R_' + role); m.use_nodes = True; nt = m.node_tree; N, L = nt.nodes, nt.links
    b = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
    ca = N.new('ShaderNodeVertexColor'); ca.layer_name = 'Col'
    if role in ('licht', 'glut'):
        b.inputs['Base Color'].default_value = (0, 0, 0, 1); L.new(ca.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.6; return m
    if role not in MAP:
        L.new(ca.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 0.08 if role == 'glas' else 0.62
        if role == 'tuch': b.inputs['Specular IOR Level'].default_value = 0.4
        return m
    t = MAP[role]; st = SETS[t]
    geo = N.new('ShaderNodeNewGeometry')
    def vm(op, a, c=None):
        n = N.new('ShaderNodeVectorMath'); n.operation = op
        for i, x in enumerate((a, c)):
            if x is None: continue
            if isinstance(x, tuple): n.inputs[i].default_value = x
            else: L.new(x, n.inputs[i])
        return n
    tn = geo.outputs['True Normal']; pos = geo.outputs['Position']
    # T = norm(up × n), B = n × T; waagrechte Flächen: T = +x, B = Spiel +z = Blender −y
    T = vm('NORMALIZE', vm('CROSS_PRODUCT', (0, 0, 1), tn).outputs[0]).outputs[0]; B = vm('CROSS_PRODUCT', tn, T).outputs[0]
    sep = N.new('ShaderNodeSeparateXYZ'); L.new(tn, sep.inputs[0]); ab = N.new('ShaderNodeMath'); ab.operation = 'ABSOLUTE'; L.new(sep.outputs[2], ab.inputs[0]); gt = N.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = 0.96; L.new(ab.outputs[0], gt.inputs[0])
    def pick(v, c):
        mx = N.new('ShaderNodeMix'); mx.data_type = 'VECTOR'; L.new(gt.outputs[0], mx.inputs[0]); L.new(v, mx.inputs[4]); mx.inputs[5].default_value = c; return mx.outputs[1]
    T, B = pick(T, (1, 0, 0)), pick(B, (0, -1, 0))
    cb = N.new('ShaderNodeCombineXYZ'); k = 1 / st['size']
    for i, ax in ((0, T), (1, B)):
        d = vm('DOT_PRODUCT', pos, ax); q = N.new('ShaderNodeMath'); q.operation = 'MULTIPLY'; q.inputs[1].default_value = k; L.new(d.outputs['Value'], q.inputs[0]); L.new(q.outputs[0], cb.inputs[i])
    def img(sfx, cs):
        n = N.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(os.path.join(TEX, t + sfx), check_existing=True); n.image.colorspace_settings.name = cs; L.new(cb.outputs[0], n.inputs[0]); return n
    c, mm = img('_c.webp', 'sRGB'), img('_m.webp', 'Non-Color')
    g = vm('SCALE', c.outputs[0]); g.inputs['Scale'].default_value = st['gain']
    L.new(vm('MULTIPLY', g.outputs[0], ca.outputs[0]).outputs[0], b.inputs['Base Color'])
    sp = N.new('ShaderNodeSeparateColor'); L.new(mm.outputs[0], sp.inputs[0]); L.new(sp.outputs[1], b.inputs['Roughness'])
    bu = N.new('ShaderNodeBump'); bu.inputs['Distance'].default_value = DEPTH[t]; bu.inputs['Strength'].default_value = 1.0; L.new(sp.outputs[2], bu.inputs['Height']); L.new(bu.outputs[0], b.inputs['Normal'])
    return m


def add_mesh(name, arrays, mat, x=0.0):
    """arrays = (pos, nrm, col) Dreiecksliste im Spielraum"""
    P, N, C = arrays[:3]; n = len(P); to = lambda a: np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1)
    me = bpy.data.meshes.new(name); me.vertices.add(n); me.vertices.foreach_set('co', to(P).astype(np.float32).ravel()); me.loops.add(n); me.loops.foreach_set('vertex_index', np.arange(n, dtype=np.int32))
    t = n // 3; me.polygons.add(t); me.polygons.foreach_set('loop_start', np.arange(0, n, 3, dtype=np.int32)); me.polygons.foreach_set('loop_total', np.full(t, 3, dtype=np.int32))
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); ca.data.foreach_set('color', np.concatenate([C, np.ones((n, 1), np.float32)], 1).astype(np.float32).ravel())
    me.update(); me.validate(); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), dtype=bool))
    if len(me.loops) == n: me.normals_split_custom_set(to(N).tolist())
    me.materials.append(mat); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); o.location.x = x; return o


def man(x, z, yoff=0.0, ox=0.0):
    """Maßfigur 1,8 m"""
    bpy.ops.mesh.primitive_cylinder_add(radius=0.22, depth=1.45, location=(x + ox, -z, 0.725 + yoff)); a = bpy.context.object
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.16, location=(x + ox, -z, 1.62 + yoff)); b = bpy.context.object
    m = bpy.data.materials.get('man') or bpy.data.materials.new('man'); m.use_nodes = True; next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (0.6, 0.12, 0.05, 1)
    for o in (a, b): o.data.materials.append(m)


def shot(path, eye, look, w=1100, h=900, fov=38):
    sc = bpy.context.scene; c = sc.camera; e = Vector((eye[0], -eye[2], eye[1])); t = Vector((look[0], -look[2], look[1]))
    c.location = e; c.rotation_euler = (t - e).to_track_quat('-Z', 'Y').to_euler(); c.data.angle = math.radians(fov); c.data.clip_end = 2000
    sc.render.resolution_x = w; sc.render.resolution_y = h; sc.render.filepath = path; bpy.ops.render.render(write_still=True)


def fit_view(bmin, bmax, az, el, fov, asp, pad=1.06):
    """Kamerastand, der den Kasten füllt"""
    c = [(a + b) / 2 for a, b in zip(bmin, bmax)]; d = Vector((math.sin(az) * math.cos(el), math.sin(el), math.cos(az) * math.cos(el)))
    r = Vector((math.cos(az), 0, -math.sin(az))); u = d.cross(r); best = 0; tv = math.tan(math.radians(fov) / 2); tv, th = (tv / asp, tv) if asp >= 1 else (tv, tv * asp)
    for x in (bmin[0], bmax[0]):
        for y in (bmin[1], bmax[1]):
            for z in (bmin[2], bmax[2]):
                p = Vector((x - c[0], y - c[1], z - c[2])); best = max(best, abs(p.dot(r)) / th + p.dot(d), abs(p.dot(u)) / tv + p.dot(d))
    e = Vector(c) + d * best * pad; return tuple(e), tuple(c)
