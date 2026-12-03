# 4.9.5: Kopf-Prüfbild (vorn + seitlich, Grundfarbe ohne Licht) eines Spielkörpers, wahlweise mit Hair_Tuck und einer aufgesetzten
# Frisur oder einem Hut (Meshy-Rohmodell, über die Schädelmaße aus body_<sex>_marks.json eingepasst, nie in den Schädel).
# blender --background --python tools/blender/hero495/headview.py -- <body.glb> <out_prefix> <z0> <z1> <tuck 0|1> [<asset.glb> hair|hat ...]
# Mit Hut wird eine Frisur über dem Hutband auf 4 mm über dem Schädel gestaucht (Hut-Haar). Frisuren/Hüte bekommen PBR-Materialien.
import bpy, sys, math, json, os
import numpy as np
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]
src, out, z0, z1, tuck = args[0], args[1], float(args[2]), float(args[3]), float(args[4])
ASSETS = [(args[i], args[i + 1]) for i in range(5, len(args) - 1, 2)]
asset = bool(ASSETS)
HAS_HAT = any(k == 'hat' for _a, k in ASSETS)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
body = next(o for o in sc.objects if o.type == 'MESH')
if body.data.shape_keys and 'Hair_Tuck' in body.data.shape_keys.key_blocks:
    body.data.shape_keys.key_blocks['Hair_Tuck'].value = tuck
# Merkmale liegen im Spielraum (three: x, y oben, z vorn = −Blender-y nach der Drehung); hier zurück in Blender-Lage (Blick −Y)
mk = json.load(open(src.replace('.glb', '_marks.json')))
c3, r3 = mk['skull']['c'], mk['skull']['r']          # Spielraum three (x, y oben, z)
# rot(v) = [-x, z, y] der Lage VOR der 180°-Drehung; nach der Drehung (Export) gilt Blender (x, y, z) = (-v0, -v2, v1)
SRX, SRZ, SRY = r3
def pbr(kind):
    m = bpy.data.materials.new('pbr_' + kind); m.use_nodes = True
    nt = m.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    if kind == 'hair':        # gesträhnt: Bänder quer zur Wuchsrichtung, Farbe = einfärbbarer Grundton
        mp.inputs['Scale'].default_value = (160, 160, 12)
        wv = nt.nodes.new('ShaderNodeTexWave'); wv.inputs['Distortion'].default_value = 6; wv.inputs['Detail'].default_value = 3
        nt.links.new(mp.outputs[0], wv.inputs['Vector']); nt.links.new(wv.outputs['Fac'], ramp.inputs['Fac'])
        ramp.color_ramp.elements[0].color = (0.035, 0.022, 0.014, 1); ramp.color_ramp.elements[1].color = (0.16, 0.1, 0.06, 1)
        bs.inputs['Roughness'].default_value = 0.42
        for k_, v_ in (('Anisotropic', 0.7), ('Specular IOR Level', 0.65), ('Coat Weight', 0.15)):
            if k_ in bs.inputs:
                bs.inputs[k_].default_value = v_
    else:                     # verwittertes Leder/Filz: Flecken, Rauheit und Narbung aus Rauschen
        mp.inputs['Scale'].default_value = (40, 40, 40)
        nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Detail'].default_value = 10; nz.inputs['Roughness'].default_value = 0.65
        nt.links.new(mp.outputs[0], nz.inputs['Vector']); nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac'])
        ramp.color_ramp.elements[0].color = (0.025, 0.018, 0.013, 1); ramp.color_ramp.elements[1].color = (0.11, 0.075, 0.05, 1)
        rr = nt.nodes.new('ShaderNodeMapRange'); rr.inputs['To Min'].default_value = 0.55; rr.inputs['To Max'].default_value = 0.9
        nt.links.new(nz.outputs['Fac'], rr.inputs['Value']); nt.links.new(rr.outputs[0], bs.inputs['Roughness'])
        n2 = nt.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 900; n2.inputs['Detail'].default_value = 4
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.35
        nt.links.new(n2.outputs['Fac'], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], bs.inputs['Normal'])
    nt.links.new(ramp.outputs['Color'], bs.inputs['Base Color'])
    return m

Cb = np.array([c3[0], -c3[2], c3[1]])
top = Cb[2] + SRZ
# bereinigte 4.9.4b-Modelle sitzen auf dem VRM-Schädel (MALE_SKULL in glbGear.ts; Blender-Lage, Gesicht +Y): je Achse aufs neue Maß
SH, SF, SB, STOP_ = 0.0908, 0.1058, 0.1029, 0.2042
hb = np.array([0.0005, 0.0063, 1.5454])
src_c = np.array([hb[0], hb[1] + (SF - SB) / 2, 0.0]); src_top = hb[2] + STOP_
sx_, sy_ = SRX / SH, SRY / ((SF + SB) / 2)
s = np.array([sx_, sy_, (sx_ + sy_) / 2])
BAND = mk['band']
def skull_q(rel, pad):
    return math.sqrt((rel[0] / (SRX + pad)) ** 2 + (rel[1] / (SRY + pad)) ** 2 + (max(rel[2], 0) / (SRZ + pad)) ** 2)
for path, kind in ASSETS:
    before = set(sc.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    ms = [o for o in sc.objects if o not in before and o.type == 'MESH']
    bpy.context.view_layer.update()
    mat = pbr(kind)
    pushed = squeezed = 0
    for o in ms:
        o.data.transform(o.matrix_world); o.matrix_world.identity(); o.parent = None
        o.data.materials.clear(); o.data.materials.append(mat)
        for v in o.data.vertices:
            q0 = np.array(v.co[:])
            p = np.array([Cb[0] + (q0[0] - src_c[0]) * s[0], Cb[1] + (q0[1] - src_c[1]) * s[1], top + (q0[2] - src_top) * s[2]])
            rel = p - Cb
            if kind == 'hair' and HAS_HAT and p[2] > BAND - 0.03:
                # Hut-Haar: über dem Band auf höchstens 4 mm über dem Schädel stauchen, darunter weich auslaufen
                q = skull_q(rel, 0.0)
                w = min(1.0, max(0.0, (p[2] - (BAND - 0.03)) / 0.025))
                surf_ = Cb + rel / max(q, 1e-6)
                d_ = np.linalg.norm(p - surf_) * (1 if q >= 1 else -1)
                tgt = surf_ + (rel / max(np.linalg.norm(rel), 1e-6)) * min(d_, 0.004)
                p = p + (tgt - p) * w; rel = p - Cb; squeezed += 1
            if rel[2] > -0.03:                 # nie in den Schädel (Ellipsoid + 3 mm)
                q = skull_q(rel, 0.003)
                if q < 1:
                    p = Cb + rel / max(q, 1e-6); pushed += 1
            v.co = Vector(p)
        o.data.update()
    print('ASSET', os.path.basename(path), kind, 'Massstab', np.round(s, 3), 'herausgeschoben', pushed, 'gestaucht', squeezed)
# Emission-Material: nur die Grundfarbe
for m in bpy.data.materials:
    if not m.use_nodes:
        continue
    nt = m.node_tree
    tex = next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image and 'base' in n.image.name.lower()), None) or next((n for n in nt.nodes if n.type == 'TEX_IMAGE'), None)
    outn = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None)
    if m.name.startswith('pbr_'):
        continue
    if not tex or not outn:
        continue
    em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(tex.outputs['Color'], em.inputs['Color'])
    nt.links.new(em.outputs['Emission'], outn.inputs['Surface'])
sc.world = bpy.data.worlds.new('w'); sc.world.color = (0.2, 0.2, 0.2)
for i_, rot_ in enumerate([(55, 0, 200), (65, 0, 60)]):
    l_ = bpy.data.objects.new('l%d' % i_, bpy.data.lights.new('l%d' % i_, 'SUN')); l_.data.energy = 4.0 if i_ == 0 else 1.5
    l_.rotation_euler = [math.radians(a_) for a_ in rot_]; sc.collection.objects.link(l_)
try:
    sc.render.engine = 'BLENDER_EEVEE_NEXT'
except TypeError:
    sc.render.engine = 'BLENDER_EEVEE'
sc.view_settings.view_transform = 'Standard'
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = (z1 - z0)
sc.render.resolution_x = sc.render.resolution_y = 700
zc = (z0 + z1) / 2
# der exportierte Körper schaut nach +Y
for name, loc, rot in (('front', (0, 2, zc), (90, 0, 180)), ('side', (2, 0, zc), (90, 0, 90))):
    cam.location = loc; cam.rotation_euler = [math.radians(a) for a in rot]
    sc.render.filepath = f'{out}_{name}.png'
    bpy.ops.render.render(write_still=True)
print('OK')
