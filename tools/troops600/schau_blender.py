# Vorschau der fertigen Truppen (Cycles, CPU): blender --background --factory-startup -t 6 --python schau_blender.py -- figuren.npz bild.jpg breite höhe [abstand höhe neigung ortho]
import bpy, sys, math
import numpy as np
a = sys.argv[sys.argv.index('--') + 1:]; Z = np.load(a[0], allow_pickle=True); W, H = int(a[2]), int(a[3]); f = [float(x) for x in a[4:]]
bpy.ops.wm.read_factory_settings(use_empty=True)
def bild(n, A):
    h, w = A.shape[:2]; im = bpy.data.images.new(n, w, h, alpha=False, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; D = np.ones((h, w, 4), np.float32); D[..., :3] = A[..., :3]; im.pixels.foreach_set(D[::-1].ravel()); im.update(); return im
f8 = lambda n: Z[n].astype(np.float32) / 255
A, M, R = f8('A'), f8('M'), f8('R'); lin = np.where(A <= .04045, A / 12.92, ((A + .055) / 1.055) ** 2.4); st = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1)); gx = lambda A, n, ax: (lambda f, q: np.take(A, np.floor(f).clip(0, A.shape[ax] - 1).astype(int), ax) * (1 - q) + np.take(A, (np.floor(f) + 1).clip(0, A.shape[ax] - 1).astype(int), ax) * q)(*(lambda f: (f, (f - np.floor(f)).reshape([-1 if i == ax else 1 for i in range(3)])))((np.arange(n) + .5) / 2 - .5)); gr = gx(gx(M, A.shape[0], 0), A.shape[1], 1).astype(np.float32)   # weich vergrößern wie die Grafikkarte
for i in range(int(Z['n'])):
    P, N, U, T = Z[f'P{i}'], Z[f'N{i}'], Z[f'U{i}'], Z[f'T{i}']; C = Z[f'C{i}']  # Farben je Ecke: Haupt; Hose, Zier je Figur
    me = bpy.data.meshes.new('m'); me.from_pydata(np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1).tolist(), [], T.tolist()); me.update(); L = T.ravel(); uv = me.uv_layers.new(name='uv'); uu = U[L].copy(); uu[:, 1] = 1 - uu[:, 1]; uv.data.foreach_set('uv', uu.ravel().astype(np.float32))
    nn = np.stack([N[:, 0], -N[:, 2], N[:, 1]], 1); me.normals_split_custom_set(nn[L].tolist()); at = me.attributes.new('haupt', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.concatenate([C, np.ones((len(C), 1))], 1).ravel().astype(np.float32))
    o = bpy.data.objects.new('o', me); bpy.context.scene.collection.objects.link(o)
    k2 = me.attributes.new('ton', 'FLOAT_COLOR', 'POINT'); k2.data.foreach_set('color', np.concatenate([Z[f'K{i}'], np.ones((len(C), 1))], 1).ravel().astype(np.float32)); hz = Z[f'H{i}']; key = str(tuple(hz.ravel().round(3))); m = bpy.data.materials.get(key)
    if not m:
        m = bpy.data.materials.new(key); m.use_nodes = True; nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); neu = nt.nodes.new; ver = nt.links.new
        tr = st(.36, .64, gr[..., :1]); tp = st(.36, .64, 1 - 2 * gr[..., 1:2]); tz = st(.36, .64, 2 * gr[..., 1:2] - 1); me_ = st(.55, .85, gr[..., 2:]); ha = st(.12, .28, gr[..., 2:]) * (1 - me_); F = lin * (1 - tr) * (1 + tp * (2 * hz[0] - 1)) * (1 - tz + tz * 2 * hz[1]); G = lin * 2 * tr
        def tex(n, X): t = neu('ShaderNodeTexImage'); t.image = bild(n + key, X); return t
        def mal(a, c): q = neu('ShaderNodeMixRGB'); q.blend_type = 'MULTIPLY'; q.inputs[0].default_value = 1; ver(a, q.inputs[1]); ver(c, q.inputs[2]); return q.outputs[0]
        def att(n): q = neu('ShaderNodeAttribute'); q.attribute_name = n; return q.outputs['Color']
        t3 = tex('M', np.concatenate([me_, ha, .55 + 0 * ha], 2)); se = neu('ShaderNodeSeparateColor'); ver(t3.outputs[0], se.inputs[0]); ton = neu('ShaderNodeMixRGB'); ton.inputs[1].default_value = (1, 1, 1, 1); ver(se.outputs[1], ton.inputs[0]); ver(att('ton'), ton.inputs[2]); ad = neu('ShaderNodeMixRGB'); ad.blend_type = 'ADD'; ad.inputs[0].default_value = 1; ver(mal(tex('F', F).outputs[0], ton.outputs[0]), ad.inputs[1]); ver(mal(tex('G', G).outputs[0], att('haupt')), ad.inputs[2]); ver(ad.outputs[0], b.inputs['Base Color']); ver(se.outputs[0], b.inputs['Metallic']); b.inputs['Roughness'].default_value = .6
        nz = np.sqrt(np.clip(1 - (R[..., :1] * 2 - 1) ** 2 - (1 - R[..., 1:2] * 2) ** 2, .05, 1)) * .5 + .5; nm = neu('ShaderNodeNormalMap'); nm.uv_map = 'uv'; ver(tex('N', np.concatenate([R[..., :1], 1 - R[..., 1:2], nz], 2)).outputs[0], nm.inputs['Color']); ver(nm.outputs[0], b.inputs['Normal'])
    me.materials.append(m)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 20; sc.cycles.use_denoising = True; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.62, .7, .85, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .8
s = bpy.data.lights.new('s', 'SUN'); s.energy = 3.2; s.angle = .03; so = bpy.data.objects.new('s', s); so.rotation_euler = (math.radians(-50), math.radians(22), 0); sc.collection.objects.link(so)
bm = bpy.data.meshes.new('b'); bm.from_pydata([(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [], [(0, 1, 2, 3)]); bo = bpy.data.objects.new('b', bm); mb = bpy.data.materials.new('b'); mb.use_nodes = True; next(n for n in mb.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (.3, .27, .22, 1); bm.materials.append(mb); sc.collection.objects.link(bo)
ab, ho, ne, orth, mx = (f + [6, 1.0, 0, 4, 0][len(f):])[:5]; c = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', c); sc.collection.objects.link(co); sc.camera = co; c.type = 'ORTHO'; c.ortho_scale = orth; co.location = (mx, ab * math.cos(math.radians(ne)), ho + ab * math.sin(math.radians(ne))); co.rotation_euler = (math.radians(90 - ne), 0, math.pi)
sc.view_settings.view_transform = 'Standard'; sc.render.resolution_x, sc.render.resolution_y = W, H; sc.render.filepath = a[1]; sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 90; bpy.ops.render.render(write_still=True)
