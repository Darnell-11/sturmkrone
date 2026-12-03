# 4.9.5: Prüfbild Körper + Kleidung/Frisur (vorn und hinten, PBR aus qa_tmp/c495/wear/<teil>/), wahlweise mit Shape Keys.
# blender --background --python tools/blender/hero495/check_wear.py -- <sex> <out.png> [key=wert …] [teil …] [--head] [--side]
# Teil = Dateistamm in public/assets/characters/hero495/wear/ ohne _<sex> (z. B. top_leinenhemd, hair_kurz, hair_kurz_hat)
import bpy, sys, math, os
args = sys.argv[sys.argv.index('--') + 1:]
sex, out = args[0], args[1]
keys = dict(a.split('=') for a in args[2:] if '=' in a)
parts = [a for a in args[2:] if '=' not in a and not a.startswith('--')]
HEAD = '--head' in args
SIDE = '--side' in args
ROOT = r'C:/Users/asuns/Downloads/Stormnights/sturmkrone'
HERO = os.path.join(ROOT, 'public/assets/characters/hero495')
TMP = os.path.join(ROOT, 'qa_tmp/c495/wear')
HAIR = (0.20, 0.12, 0.07)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def imp(path):
    before = set(sc.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    # der Import legt eine Ikosphäre als Knochen-Form an (Sammlung glTF_not_exported): nie mitzählen
    return [o for o in sc.objects if o not in before and not o.name.startswith('Icosphere')]


def beard_mat(stem):
    """Gleiche Regel wie im Spiel: Textur R Helligkeit, G Länge, B Auflösen, A Stoppeln; Eckpunktfarbe R = Schalenhöhe h, G = Stoppel-Stil, A = Rand."""
    m = bpy.data.materials.new('M_' + stem); m.use_nodes = True
    nt = m.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(TMP, 'beard', 'beard_tex.png'))
    t.image.colorspace_settings.name = 'Non-Color'; t.image.alpha_mode = 'CHANNEL_PACKED'
    t.interpolation = 'Linear'; t.extension = 'REPEAT'
    st = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t.outputs['Color'], st.inputs[0])
    va = nt.nodes.new('ShaderNodeVertexColor'); va.layer_name = 'Color'   # glTF COLOR_0 heißt nach dem Import 'Color'
    sv = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(va.outputs['Color'], sv.inputs[0])

    def M(op, a, b=None):
        n = nt.nodes.new('ShaderNodeMath'); n.operation = op
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                nt.links.new(v, n.inputs[i])
        return n.outputs[0]
    R, G, B, A = st.outputs[0], st.outputs[1], st.outputs[2], t.outputs['Alpha']
    h, stub, a = sv.outputs[0], sv.outputs[1], va.outputs['Alpha']
    e = M('SUBTRACT', 1.0, a)
    dis = M('GREATER_THAN', B, e)
    inner = M('LESS_THAN', h, 0.01)
    layer = M('MAXIMUM', inner, M('GREATER_THAN', G, h))
    keep_h = M('MULTIPLY', dis, layer)
    keep_s = M('MULTIPLY', M('GREATER_THAN', A, 0.5), dis)
    isS = M('GREATER_THAN', stub, 0.5)
    keep = M('ADD', M('MULTIPLY', isS, keep_s), M('MULTIPLY', M('SUBTRACT', 1.0, isS), keep_h))
    nt.links.new(keep, bs.inputs['Alpha'])
    strand = M('GREATER_THAN', G, 0.001)
    innerC = M('ADD', 0.28, M('MULTIPLY', strand, M('SUBTRACT', M('MULTIPLY', R, 0.85), 0.28)))
    sh = M('ADD', M('MULTIPLY', inner, innerC), M('MULTIPLY', M('SUBTRACT', 1.0, inner), R))
    sh = M('MULTIPLY', sh, M('ADD', 0.6, M('MULTIPLY', h, 0.4)))
    sh = M('ADD', M('MULTIPLY', isS, 0.3), M('MULTIPLY', M('SUBTRACT', 1.0, isS), sh))
    cm = nt.nodes.new('ShaderNodeCombineColor')
    for i, k in enumerate(HAIR):
        nt.links.new(M('MULTIPLY', sh, k * 2.2), cm.inputs[i])
    nt.links.new(cm.outputs[0], bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = 0.6
    try:
        m.surface_render_method = 'DITHERED'
    except Exception:
        m.blend_method = 'CLIP'
    return m


def pbr(stem, hair):
    if stem.startswith('beard'):
        return beard_mat(stem)
    m = bpy.data.materials.new('M_' + stem); m.use_nodes = True
    nt = m.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    d = os.path.join(TMP, stem)
    tstem = stem
    if stem.startswith('acc_'):            # Zubehör teilt einen Atlas
        d = os.path.join(TMP, 'acc'); tstem = 'acc'
    def tex(suffix, cs):
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(os.path.join(d, f'{tstem}_{suffix}.png')); n.image.colorspace_settings.name = cs
        return n
    c = tex('col', 'sRGB')
    if hair:
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1.0
        nt.links.new(c.outputs['Color'], mix.inputs['A']); mix.inputs['B'].default_value = (HAIR[0] * 2.2, HAIR[1] * 2.2, HAIR[2] * 2.2, 1)
        nt.links.new(mix.outputs['Result'], bs.inputs['Base Color'])
    else:
        nt.links.new(c.outputs['Color'], bs.inputs['Base Color'])
    o = tex('orm', 'Non-Color')
    sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(o.outputs['Color'], sp.inputs[0])
    nt.links.new(sp.outputs[1], bs.inputs['Roughness']); nt.links.new(sp.outputs[2], bs.inputs['Metallic'])
    n = tex('nrm', 'Non-Color')
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(n.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
    return m


meshes = []
body = [o for o in imp(os.path.join(HERO, f'body_{sex}.glb')) if o.type == 'MESH']
meshes += body
for p in parts:
    stem = p.replace('_hat', '')
    new = imp(os.path.join(HERO, 'wear', f'{p}_{sex}.glb'))
    mat = pbr(stem, stem.startswith('hair'))
    for o in new:
        if o.type == 'MESH':
            o.data.materials.clear(); o.data.materials.append(mat)
            for pl in o.data.polygons:
                pl.use_smooth = True
            meshes.append(o)
# wie im Spiel: Körper-Dreiecke, deren drei Ecken ein Teil verdeckt (Abdeckung aus <teil>_<sex>.json), fallen weg
import json, bmesh
cov = set()
for p in parts:
    jp = os.path.join(HERO, 'wear', f'{p.replace("_hat", "")}_{sex}.json')
    if os.path.exists(jp):
        cov |= set(json.load(open(jp)).get('cover', []))
if cov and '--nocull' not in args:
    me = body[0].data
    # wie im Spiel: unter Hose bzw. Oberteil ist die Unterwäsche ganz aus
    hide = [n for n, pre in (('Underwear_Bottoms', 'legs_'), ('Underwear_Tops', 'top_')) if any(p.startswith(pre) or p == 'npc_konrad' for p in parts)]
    hide_mi = {i for i, m in enumerate(me.materials) if m and any(h in m.name for h in hide)}
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    gone = [f for f in bm.faces if all(v.index in cov for v in f.verts) or f.material_index in hide_mi]
    bmesh.ops.delete(bm, geom=gone, context='FACES_ONLY')
    bm.to_mesh(me); bm.free(); me.update()
    print('ABGEDECKT', len(cov), len(gone))
if '--redwear' in args:                   # Prüfhilfe: Unterwäsche knallrot (sticht sie durch oder schaut man durch ein Loch?)
    for m in body[0].data.materials:
        if m and 'Underwear' in m.name:
            bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
            for l in list(bsdf.inputs['Base Color'].links):
                m.node_tree.links.remove(l)
            bsdf.inputs['Base Color'].default_value = (1, 0, 0, 1)
# der glTF-Import legt eine Ikosphäre als Knochen-Form an: nie mitrendern
for o in list(sc.objects):
    if o.type == 'MESH' and o not in meshes:
        o.hide_render = True; o.hide_viewport = True
for o in meshes:
    if o.data.shape_keys:
        for kb in o.data.shape_keys.key_blocks:
            kb.slider_min = -2
            if kb.name in keys:
                kb.value = float(keys[kb.name])
# zweite Ansicht: Kopien der Netze um 180° gedreht (ohne Skelett)
FEET = '--feet' in args
views = [(0, 0)] if HEAD else [(-0.55, 0), (0.55, math.pi)]
if SIDE:
    views = [(-0.25, 0), (0.25, math.pi / 2)] if HEAD else [(-0.55, 0), (0.55, math.pi / 2)]
if FEET:
    views = [(-0.45, 0), (-0.15, math.pi / 2), (0.15, math.pi), (0.45, -math.pi / 2)]
for i, (dx, rz) in enumerate(views):
    for o in meshes:
        tgt = o
        if i > 0:
            tgt = o.copy(); tgt.data = o.data; sc.collection.objects.link(tgt)
        tgt.modifiers.clear(); tgt.parent = None
        tgt.rotation_mode = 'XYZ'          # der glTF-Import setzt Quaternionen: sonst wirkt die Drehung nicht
        tgt.location.x = dx; tgt.rotation_euler.z = rz
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'
if HEAD:
    hz = 1.62 if sex == 'male' else 1.47
    cam.data.ortho_scale = 0.75 if SIDE else 0.42
    cam.location = (0, 5, hz)
elif 'zoom' in keys:                      # zoom=<höhe>,<bildbreite in m>[,<x>]
    zv = [float(v) for v in keys['zoom'].split(',')]
    cam.data.ortho_scale = zv[1]; cam.location = (zv[2] if len(zv) > 2 else 0, 5, zv[0])
elif FEET:
    cam.data.ortho_scale = 1.2; cam.location = (0, 5, 0.28)
else:
    cam.data.ortho_scale = 2.4; cam.location = (0, 5, 0.88)
cam.rotation_euler = (math.radians(90), 0, math.radians(180))
for i, rot in enumerate([(50, 0, 150), (60, 0, -30), (70, 0, 60)]):
    l = bpy.data.objects.new('l%d' % i, bpy.data.lights.new('l%d' % i, 'SUN')); l.data.energy = (3.0, 1.2, 0.8)[i]
    l.rotation_euler = [math.radians(a) for a in rot]; sc.collection.objects.link(l)
sc.world = bpy.data.worlds.new('w'); sc.world.color = (0.35, 0.35, 0.35)
try:
    sc.render.engine = 'BLENDER_EEVEE_NEXT'
except TypeError:
    sc.render.engine = 'BLENDER_EEVEE'
sc.view_settings.view_transform = 'Standard'
sc.render.resolution_x = 1000; sc.render.resolution_y = 1000
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
print('OK', out)
