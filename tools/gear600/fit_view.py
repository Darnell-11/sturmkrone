# Sitzprobe (Werkzeug): Hero-Figur in Bindungs-Lage mit Kleidung, Frisur und Socket-Teilen, je Ansicht ein Bild.
# blender --background --python tools/gear600/fit_view.py -- auftrag.json
import bpy, sys, os, json, math
from mathutils import Vector, Matrix, Euler
job = json.load(open(sys.argv[sys.argv.index('--') + 1], encoding='utf-8'))
ROOT = job['root']; HERO = ROOT + '/public/assets/characters/hero495/'; MID = job.get('mid', ROOT + '/qa_tmp/600_aaa_masterwork/e/zwischen/')
sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
for e in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
    try: sc.render.engine = e; break
    except TypeError: pass
res = job.get('res', 480)
sc.render.resolution_x = sc.render.resolution_y = res
sc.render.image_settings.file_format = 'JPEG'; sc.view_settings.view_transform = 'Standard'
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (0.40, 0.43, 0.48, 1); bg.inputs[1].default_value = 0.8
for d, e in (((-1.2, -1.6, 1.6), 3.2), ((1.8, -0.4, 0.8), 1.3), ((0, 2, 1.5), 1.5)):
    l = bpy.data.lights.new('s', 'SUN'); l.energy = e; l.angle = 0.1; o = bpy.data.objects.new('s', l); sc.collection.objects.link(o)
    o.rotation_euler = (-Vector(d)).to_track_quat('-Z', 'Y').to_euler()
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
imgs = {}
def img(p, srgb):
    k = (p, srgb)
    if k not in imgs:
        i = bpy.data.images.load(p); i.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; imgs[k] = i
    return imgs[k]
def mat(name, col=None, nrm=None, orm=None, tint=(1, 1, 1), rough=0.8):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = rough
    if col:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = img(col, True)
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
        mx.inputs[7].default_value = (*tint, 1); nt.links.new(t.outputs[0], mx.inputs[6]); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
    if orm:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = img(orm, False); s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t.outputs[0], s.inputs[0])
        nt.links.new(s.outputs[1], b.inputs['Roughness']); nt.links.new(s.outputs[2], b.inputs['Metallic'])
    return m
def load(p):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=p); return [o for o in bpy.data.objects if o not in before]
def joint(objs, name):
    for o in objs:
        if o.type == 'ARMATURE' and name in o.data.bones: return o.matrix_world @ o.data.bones[name].head_local
    raise KeyError(name)
SOCK = {'head': 'J_Bip_C_Head', 'shoulder': 'J_Bip_L_UpperArm'}
for v in job['views']:
    objs = []; sex = v['sex']
    body = load(f'{HERO}body_{sex}.glb'); objs += body
    J = lambda n: joint(body, n)
    for wn in v.get('wear', []):
        p = load(f'{HERO}wear/{wn}_{sex}.glb'); objs += p
        tex = wn.replace('_hat', '') if wn.startswith('hair_') else wn
        hair = wn.startswith('hair_')
        m = mat(wn, f'{HERO}wear/{tex}_col.webp', None, None if hair else f'{HERO}wear/{tex}_orm.webp', tuple(v.get('hairCol', (0.35, 0.2, 0.12))) if hair else (1, 1, 1), 0.6)
        for o in p:
            if o.type == 'MESH': o.data.materials.clear(); o.data.materials.append(m)
    if v.get('arms'):
        # Arme haengen lassen (Teile sind fuer die ruhende Haltung gebaut)
        for o in objs:
            if o.type != 'ARMATURE': continue
            for n, sg in (('J_Bip_L_UpperArm', 1), ('J_Bip_R_UpperArm', -1)):
                b = o.pose.bones.get(n)
                if not b: continue
                R = Matrix.Rotation(math.radians(-v['arms']) * sg, 4, 'Y')
                H = Matrix.Translation(b.bone.head_local)
                b.matrix = H @ R @ H.inverted() @ b.bone.matrix_local
        bpy.context.view_layer.update()
    for g in v.get('gear', []):
        # Teil im Figuren-Raum (+Z vorn): Datei steht y-oben; Blender-Import: (x, -z, y). Figur schaut in Blender nach +y, das Teil nach -y -> 180 Grad um z
        for side in ((1, -1) if g.get('pair') else (1,)):
            p = load(f"{MID}{g['id']}.glb"); objs += p
            at = J(g['bone']) if 'bone' in g else Vector((0, 0, 0))
            if side < 0: at = J(g['bone'].replace('_L_', '_R_'))
            off = g.get('p', [0, 0, 0]); r = g.get('r', [0, 0, 0]); s = g.get('s', 1)
            s3 = s if isinstance(s, list) else [s, s, s]
            # Figuren-Raum -> Blender: (x, y, z) -> (-x, z, y)   (links der Figur = -x)
            B = Matrix(((-1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
            M = Matrix.Translation(Vector(off)) @ Euler([math.radians(a) for a in r], 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((*s3, 1))
            if side < 0: M = Matrix.Diagonal((-1, 1, 1, 1)) @ M
            for o in p:
                if o.type != 'MESH': continue
                loc = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))  # Blender-Import rueckgaengig: (x,-z,y) -> (x,y,z)
                o.parent = None; o.matrix_world = Matrix.Translation(at) @ B @ M @ loc
    for k, c in enumerate(v['cams']):
        tgt = J(c.get('bone', 'J_Bip_C_Head')) + Vector((-c.get('o', [0, 0, 0])[0], c.get('o', [0, 0, 0])[2], c.get('o', [0, 0, 0])[1]))
        a = math.radians(c['az']); e = math.radians(c.get('el', 5)); dist = c.get('d', 1.2)
        d = Vector((-math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))
        cam.location = tgt + d * dist; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); cam.data.angle = math.radians(c.get('fov', 28))
        sc.render.filepath = f"{job['out']}/{v['name']}_{k}.jpg"; bpy.ops.render.render(write_still=True)
    for o in objs: bpy.data.objects.remove(o)
print('##fertig')
