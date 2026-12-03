# Patch 4.9.5 – Grundfiguren aus Meshy (Image-to-3D + Auto-Rig) für das Spiel aufbereiten.
#   blender --background --python tools/blender/hero495/build_bodies.py -- <rig.glb> <male|female> <out_dir>
# Schritte: Maßstab anwenden, Knochen auf die Spielnamen (J_Bip_*) umbenennen, Teile nach Farbe trennen (Haut/Haar/Unterwäsche),
# Shape Keys (Körper, Gesicht, Hut-Haar) aus Merkmalspunkten, Masken-Textur (Iris, Lidstrich/Make-up, Lippen, Narben),
# Texturfehler ausbessern, Blick nach −Z drehen (wie VRM), GLB + Masken-PNG + Merkmale (JSON) schreiben.
import bpy, bmesh, sys, os, json, math
import numpy as np
from mathutils import Vector, kdtree

args = sys.argv[sys.argv.index('--') + 1:]
SRC, SEX, OUT = args[0], args[1], args[2]
FEMALE = SEX == 'female'
os.makedirs(OUT, exist_ok=True)

# ---------------------------------------------------------------- Merkmalspunkte (abgelesen aus landmarks.py, Blick nach −Y, Meter)
# 4.9.5 Neuaufbau: glatzköpfige Meshy-Körper (concept_*_bald, meshy-7.1), Maße aus qa_tmp/c495/lm/{m7,f7}_front.png
LM = {
    'male': dict(eye=(0.034, 1.6407), brow=1.655, noseTip=1.595, mouth=1.5707, chin=1.5233, jaw=(0.0617, 1.5467), cheek=(0.055, 1.61),
                 ear=(0.0967, 1.63), hairline=1.695, band=1.68, height=1.76),
    'female': dict(eye=(0.035, 1.4862), brow=1.5018, noseTip=1.4489, mouth=1.4255, chin=1.3891, jaw=(0.052, 1.4053), cheek=(0.05, 1.46),
                   ear=(0.086, 1.4784), hairline=1.542, band=1.527, height=1.60),
}[SEX]

BONES = {
    'Hips': 'J_Bip_C_Hips', 'Spine02': 'J_Bip_C_Spine', 'Spine01': 'J_Bip_C_Chest', 'Spine': 'J_Bip_C_UpperChest', 'neck': 'J_Bip_C_Neck', 'Head': 'J_Bip_C_Head',
}
for s, S in (('Left', 'L'), ('Right', 'R')):
    BONES.update({f'{s}Shoulder': f'J_Bip_{S}_Shoulder', f'{s}Arm': f'J_Bip_{S}_UpperArm', f'{s}ForeArm': f'J_Bip_{S}_LowerArm', f'{s}Hand': f'J_Bip_{S}_Hand',
                  f'{s}UpLeg': f'J_Bip_{S}_UpperLeg', f'{s}Leg': f'J_Bip_{S}_LowerLeg', f'{s}Foot': f'J_Bip_{S}_Foot', f'{s}ToeBase': f'J_Bip_{S}_ToeBase'})

# ---------------------------------------------------------------- Laden, Maßstab
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == 'MESH' and len(o.data.vertices) < 100:
        bpy.data.objects.remove(o)
arm = next(o for o in sc.objects if o.type == 'ARMATURE')
body = next(o for o in sc.objects if o.type == 'MESH')
bpy.ops.object.select_all(action='DESELECT')
for o in (arm, body):
    o.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# ---------------------------------------------------------------- Knochen umbenennen, Finger-Hilfsknochen, Hilfsknochen weg
for vg in body.vertex_groups:
    if vg.name in BONES:
        vg.name = BONES[vg.name]
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
HEAD_END_Z = float(eb['head_end'].head.z) if 'head_end' in eb else None
for b in list(eb):
    if b.name in ('head_end', 'headfront'):
        eb.remove(b)
for b in eb:
    if b.name in BONES:
        b.name = BONES[b.name]
# Schultern hängen am oberen Brustkorb (wie VRM)
for S in 'LR':
    hand, low = eb[f'J_Bip_{S}_Hand'], eb[f'J_Bip_{S}_LowerArm']
    d = (hand.head - low.head).normalized()
    hand.tail = hand.head + d * 0.08
    mid = eb.new(f'J_Bip_{S}_Middle1')
    mid.head = hand.head + d * 0.09
    mid.tail = hand.head + d * 0.13
    mid.parent = hand
    mid.use_deform = False
bpy.ops.object.mode_set(mode='OBJECT')
# Knochenlagen merken (Welt = Objekt, alles angewandt)
bone = {b.name: (b.head_local.copy(), b.tail_local.copy()) for b in arm.data.bones}
HEAD_Z = bone['J_Bip_C_Head'][0].z
NECK_Z = bone['J_Bip_C_Neck'][0].z
HIPS = bone['J_Bip_C_Hips'][0]

me = body.data
nV = len(me.vertices)
P = np.array([v.co[:] for v in me.vertices])
N = np.array([v.normal[:] for v in me.vertices])

# Kopfmitte (Blick nach −Y): Mittel der Hautpunkte zwischen Ohrhöhe-2 cm und Ohrhöhe+2 cm
# Kopfmitte = Kopfknochen (das Haar verzerrt jedes Mittel über Eckpunkte)
HC = Vector((0.0, float(bone['J_Bip_C_Head'][0].y), LM['ear'][1]))
FRONT_Y = float(P[(P[:, 2] > LM['mouth']) & (P[:, 2] < LM['brow']) & (np.abs(P[:, 0]) < 0.01), 1].min())

def surf(x, z, r=0.006):
    """vorderste Hautlage (y) an der Stelle (x, z) – Gesichtsmerkmale liegen auf der Haut, nicht in Nasenspitzen-Ebene"""
    sel = (np.abs(P[:, 0] - x) < r) & (np.abs(P[:, 2] - z) < r) & (P[:, 1] < HC.y)
    return float(P[sel, 1].min()) if sel.any() else FRONT_Y + 0.02

# Normalen: die glatten Meshy-Normalen (Ecken-Normalen) je Lage gemittelt – deckungsgleiche Punkte an UV-Nähten bekommen dieselbe Richtung,
# damit Shape Keys entlang der Normalen keine Risse öffnen. Die Geometrie bleibt unberührt (kein Zusammenführen: das verwarf die Normalen
# und machte jede Kante im Gesicht sichtbar).
_cn = np.array([c.vector[:] for c in me.corner_normals]) if hasattr(me, 'corner_normals') else np.array([l.normal[:] for l in me.loops])
_lv = np.array([l.vertex_index for l in me.loops])
_, _ginv = np.unique(np.round(P / 1e-5).astype(np.int64), axis=0, return_inverse=True)
_ginv = _ginv.ravel()
_G = np.zeros((int(_ginv.max()) + 1, 3)); np.add.at(_G, _ginv[_lv], _cn)
N = _G[_ginv]; N /= np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None]

# ---------------------------------------------------------------- Grundfarbe je Eckpunkt (für die Trennung)
mat0 = me.materials[0]
tex_node = next(n for n in mat0.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and n.image.colorspace_settings.name.lower().startswith('srgb'))
IMG = tex_node.image
W, H = IMG.size
PIX = np.array(IMG.pixels[:], dtype=np.float32).reshape(H, W, 4)
uvl = me.uv_layers.active.data
loop_uv = np.array([l.uv[:] for l in uvl])
loop_v = np.array([l.vertex_index for l in me.loops])
vuv = np.zeros((nV, 2)); vuv[loop_v] = loop_uv

def sample(uv):
    x = np.clip((uv[:, 0] % 1.0) * (W - 1), 0, W - 1).astype(int)
    y = np.clip((uv[:, 1] % 1.0) * (H - 1), 0, H - 1).astype(int)
    return PIX[y, x, :3]

poly_c = np.array([p.center[:] for p in me.polygons])
poly_uv = np.zeros((len(me.polygons), 2))
for p in me.polygons:
    poly_uv[p.index] = loop_uv[p.loop_start:p.loop_start + p.loop_total].mean(0)
col = sample(poly_uv)
lum = col @ np.array([0.2126, 0.7152, 0.0722])
sat = col.max(1) - col.min(1)
rg = col[:, 0] - col[:, 1]

# Glatzen-Körper (4.9.5 Neuaufbau): kein Haar am Grundkörper – Frisuren und Bärte sind eigene Netze. Getrennt wird nur die Unterwäsche.
hz = HIPS.z
def ref_col(x, z):
    d = np.hypot(poly_c[:, 0] - x, poly_c[:, 2] - z) + (poly_c[:, 1] > HIPS.y) * 9
    i = np.argsort(d)[:12]
    return np.median(col[i], 0)
def near_col(c, tol):
    return np.linalg.norm(col - c, axis=1) < tol
cw = min((ref_col(*c_) for c_ in ((0.06, hz - 0.08), (0.0, hz - 0.03), (0.04, hz))), key=lambda c_: float(c_.sum()))   # Stoff ist dunkler als Haut
print('STOFF unten', cw)
bottoms = near_col(cw, 0.12) & (poly_c[:, 2] > hz - 0.26) & (poly_c[:, 2] < hz + 0.16) & (np.abs(poly_c[:, 0]) < 0.25)
tops = np.zeros_like(bottoms)
if FEMALE:
    ch = bone['J_Bip_C_UpperChest'][0].z
    ct = ref_col(0.07, ch - 0.06); print('STOFF oben', ct)
    tops = near_col(ct, 0.12) & (poly_c[:, 2] > ch - 0.16) & (poly_c[:, 2] < ch + 0.04) & (np.abs(poly_c[:, 0]) < 0.17)
# Ausreißer glätten: Mehrheit der Nachbarflächen
cls = np.zeros(len(me.polygons), dtype=int); cls[bottoms] = 1; cls[tops] = 2
bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
nbr = [[f2.index for e in f.edges for f2 in e.link_faces if f2.index != f.index] for f in bm.faces]
bm.free()
for _ in range(3):
    new = cls.copy()
    for i, nb in enumerate(nbr):
        if len(nb) >= 2:
            vals, cnt = np.unique(cls[nb], return_counts=True)
            if cnt.max() >= 2 and vals[cnt.argmax()] != cls[i] and cnt.max() > len(nb) / 2:
                new[i] = vals[cnt.argmax()]
    cls = new
for cl_ in (1, 2):
    for _ in range(2):
        src_ = poly_c[cls == cl_]
        if not len(src_):
            continue
        lo_, hi_ = src_.min(0), src_.max(0)
        cand_ = np.nonzero((cls == 0) & np.all(poly_c > lo_ - 0.005, 1) & np.all(poly_c < hi_ + 0.005, 1))[0]
        for i in cand_:
            d_ = np.linalg.norm(poly_c - poly_c[i], axis=1) < 0.025
            if (cls[d_] == cl_).mean() > 0.7:
                cls[i] = cl_
names = ['Body_SKIN', 'Underwear_Bottoms', 'Underwear_Tops']
mats = []
for i, nm in enumerate(names):
    if i == 2 and not FEMALE:
        break
    m = mat0 if i == 0 else mat0.copy()
    m.name = nm
    mats.append(m)
me.materials.clear()
for m in mats:
    me.materials.append(m)
for p in me.polygons:
    p.material_index = int(cls[p.index])
is_hair_v = np.zeros(nV, bool)
print('TEILE', {nm: int((cls == i).sum()) for i, nm in enumerate(names)})

# ---------------------------------------------------------------- Schädel (Ellipsoid) direkt am kahlen Kopf gemessen – Grundlage für Frisuren, Bärte, Hüte
ex, ez = LM['eye']
head_v = P[:, 2] > NECK_Z + 0.02
earx = LM['ear'][0]
tem = head_v & (np.abs(P[:, 2] - (LM['brow'] + 0.02)) < 0.008)
SRX = float(np.percentile(np.abs(P[tem, 0]), 98))
dep = head_v & (np.abs(P[:, 2] - (LM['brow'] + 0.03)) < 0.014) & (np.abs(P[:, 0]) < 0.035)
y_front, y_back = float(P[dep, 1].min()), float(P[dep, 1].max())
SRY = (y_back - y_front) / 2
SCY = (y_back + y_front) / 2
SCZ = ez + 0.012
STOP = float(P[head_v, 2].max())
SRZ = STOP - SCZ
print('SCHAEDEL', dict(rx=round(SRX, 4), ry=round(SRY, 4), rz=round(SRZ, 4), cy=round(SCY, 4), cz=round(SCZ, 4), top=round(STOP, 4)))

# ---------------------------------------------------------------- Knochengewichte an UV-Nähten mitteln (deckungsgleiche Punkte = gleiche Gewichte)
# sonst biegen sich die zwei Kopien eines Nahtpunkts beim Laufen unterschiedlich und die Haut reißt auf
_gc0 = np.bincount(_ginv).astype(float)
_W0 = {}
for v in me.vertices:
    for g in v.groups:
        _W0.setdefault(g.group, np.zeros(nV))[v.index] = g.weight
_dmax = 0.0
_WA = {}
for gidx_, w_ in _W0.items():
    S_ = np.zeros(len(_gc0)); np.add.at(S_, _ginv, w_)
    m_ = (S_ / _gc0)[_ginv]
    _dmax = max(_dmax, float(np.abs(w_ - m_).max()))
    _WA[gidx_] = m_
_tot = sum(_WA.values())
for gidx_ in _WA:
    _WA[gidx_] = _WA[gidx_] / np.maximum(_tot, 1e-9)
_seam = int((_gc0 > 1).sum())
print('NAHT-GEWICHTE: Lage-Gruppen mit Kopien', _seam, 'max Abweichung vorher %.5f' % _dmax)
if _dmax > 1e-5:
    vgs_ = {vg.index: vg for vg in body.vertex_groups}
    for gidx_, w_ in _WA.items():
        vg_ = vgs_[gidx_]
        nz_ = np.nonzero(w_ > 1e-6)[0]
        z_ = np.nonzero((w_ <= 1e-6) & (_W0[gidx_] > 0))[0]
        for i_ in nz_:
            vg_.add([int(i_)], float(w_[i_]), 'REPLACE')
        if len(z_):
            vg_.remove([int(i_) for i_ in z_])
    # Kontrolle
    _chk = 0.0
    _W1 = {}
    for v in me.vertices:
        for g in v.groups:
            _W1.setdefault(g.group, np.zeros(nV))[v.index] = g.weight
    for gidx_, w_ in _W1.items():
        S_ = np.zeros(len(_gc0)); np.add.at(S_, _ginv, w_)
        _chk = max(_chk, float(np.abs(w_ - (S_ / _gc0)[_ginv]).max()))
    print('NAHT-GEWICHTE gemittelt, max Abweichung nachher %.6f' % _chk)

# ---------------------------------------------------------------- Knochen-Gewichte je Eckpunkt
gi = {vg.index: vg.name for vg in body.vertex_groups}
BW = {}
for v in me.vertices:
    for g in v.groups:
        BW.setdefault(gi[g.group], np.zeros(nV))[v.index] = g.weight
def bw(*names_):
    out = np.zeros(nV)
    for n in names_:
        for S in ('L', 'R') if '{S}' in n else ('',):
            k = n.replace('{S}', S)
            if k in BW:
                out += BW[k]
    return out

def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

def ball(c, r):
    d = np.linalg.norm(P - np.array(c), axis=1)
    return smooth(-d, -r, 0)  # 1 in der Mitte, 0 bei r

front = smooth(-P[:, 1], -(HC.y - 0.005), -(HC.y - 0.035))  # Gesichtsvorderseite
not_hair = (~is_hair_v).astype(float)

# ---------------------------------------------------------------- Shape Keys
body.shape_key_add(name='Basis', from_mix=False)
_gcnt = np.bincount(_ginv).astype(float)
_GE = np.array([e.vertices[:] for e in me.edges]); _GE = np.unique(np.sort(_ginv[_GE], 1), axis=0); _GE = _GE[_GE[:, 0] != _GE[:, 1]]
_gdeg = np.zeros(len(_gcnt)); np.add.at(_gdeg, _GE[:, 0], 1); np.add.at(_gdeg, _GE[:, 1], 1)
BODY_SMOOTH = 30
def key(name, disp, smooth_it=2):
    # deckungsgleiche Punkte (UV-Nähte) wandern gemeinsam: Verschiebung je Lage mitteln, sonst reißt die Haut an den Nähten auf;
    # danach das Feld über die Oberfläche glätten (Meshy-Normalen sind fein verrauscht: ohne Glätten knittert die Haut beim Schrumpfen)
    D_ = np.zeros((len(_gcnt), 3)); np.add.at(D_, _ginv, disp); D_ /= _gcnt[:, None]
    for _it in range(smooth_it):
        S_ = np.zeros_like(D_); np.add.at(S_, _GE[:, 0], D_[_GE[:, 1]]); np.add.at(S_, _GE[:, 1], D_[_GE[:, 0]])
        D_ += (S_ / np.maximum(_gdeg, 1)[:, None] - D_) * 0.5
    disp = D_[_ginv]
    k = body.shape_key_add(name=name, from_mix=False)
    co = P + disp
    k.data.foreach_set('co', co.astype(np.float32).ravel())
    print('KEY', name, 'max %.4f' % np.abs(disp).max())

Z = np.zeros_like(P)
# Gewicht (dick ↔ dünn): entlang der Normalen, je Körperteil
fat = (bw('J_Bip_C_Hips') * 1.0 + bw('J_Bip_C_Spine') * 1.35 + bw('J_Bip_C_Chest') * 0.95 + bw('J_Bip_C_UpperChest') * 0.6 + bw('J_Bip_C_Neck') * 0.35
       + bw('J_Bip_{S}_Shoulder') * 0.5 + bw('J_Bip_{S}_UpperArm') * 0.7 + bw('J_Bip_{S}_LowerArm') * 0.35 + bw('J_Bip_{S}_UpperLeg') * 0.9 + bw('J_Bip_{S}_LowerLeg') * 0.4)
belly = smooth(-N[:, 1], 0.1, 0.7) * smooth(P[:, 2], hz - 0.05, hz + 0.05) * smooth(-P[:, 2], -(hz + 0.3), -(hz + 0.2))
fat = fat * (1 + 0.8 * belly) * not_hair
key('weight', N * (fat * 0.024)[:, None], BODY_SMOOTH)
# dünn: eigener Key mit 60 % der Amplitude (Arme/Beine bleiben schlank-athletisch, Wäsche steht seitlich nicht ab)
THIN_K = 0.6
key('thin', -N * (fat * 0.024 * THIN_K)[:, None], BODY_SMOOTH)
# Statur (muskulös ↔ schmal)
mus = (bw('J_Bip_C_UpperChest') * 1.0 + bw('J_Bip_C_Chest') * 0.5 + bw('J_Bip_{S}_Shoulder') * 1.0 + bw('J_Bip_{S}_UpperArm') * 0.9 + bw('J_Bip_{S}_LowerArm') * 0.55
       + bw('J_Bip_{S}_UpperLeg') * 0.65 + bw('J_Bip_{S}_LowerLeg') * 0.6 + bw('J_Bip_C_Neck') * 0.6 + bw('J_Bip_C_Hips') * 0.25) * not_hair
key('muscle', N * (mus * (0.008 if FEMALE else 0.012))[:, None], BODY_SMOOTH)
if FEMALE:
    # Taille, Brust, Hüfte/Po
    wz = bone['J_Bip_C_Chest'][0].z - 0.02
    band = smooth(-np.abs(P[:, 2] - wz), -0.11, 0) * (np.abs(P[:, 0]) < 0.2) * not_hair
    rad = np.stack([P[:, 0], P[:, 1] - HIPS.y, np.zeros(nV)], 1)
    key('waist', rad * (band * 0.13 * 0.6)[:, None], BODY_SMOOTH)   # Taille: 60 % der früheren Amplitude
    chz = bone['J_Bip_C_UpperChest'][0].z - 0.06
    bust = np.zeros(nV)
    for sx in (1, -1):
        sel = (np.abs(P[:, 2] - chz) < 0.08) & (P[:, 0] * sx > 0.02) & (P[:, 0] * sx < 0.16)
        i = np.argmin(np.where(sel, P[:, 1], 9))
        c = P[i] + np.array([0, 0.045, 0])
        bust = np.maximum(bust, ball(c, 0.085) * smooth(-N[:, 1], -0.2, 0.5))
    key('bust', (np.array([0, -1.0, -0.25]) * 0.024)[None, :] * bust[:, None] + N * (bust * 0.006)[:, None], 12)
    hb = smooth(-np.abs(P[:, 2] - (hz - 0.06)), -0.16, 0) * (np.abs(P[:, 0]) < 0.26) * not_hair
    glute = smooth(N[:, 1], 0.0, 0.6)
    key('hips', rad * (hb * 0.11)[:, None] + np.array([0, 1.0, 0])[None, :] * (hb * glute * 0.012)[:, None], BODY_SMOOTH)
else:
    # gleiche Morph-Ziele in gleicher Reihenfolge für beide Geschlechter (ein Shader-Programm für alle Körper): leere Keys
    for nm_ in ('waist', 'bust', 'hips'):
        key(nm_, np.zeros_like(P), 0)

# Gesicht (nur Vorderseite, Haar zählt mit, damit Strähnen am Gesicht mitgehen)
ex, ez = LM['eye']; jx, jz = LM['jaw']; cx, cz = LM['cheek']; ax, az = LM['ear']
fy = FRONT_Y
def face_key(name, disp):
    key(name, disp)
# Kieferbreite
w = (ball((jx, surf(jx, jz), jz), 0.04) + ball((-jx, surf(-jx, jz), jz), 0.04)).clip(0, 1) * front
key('jaw', np.stack([np.sign(P[:, 0]) * w * 0.009, Z[:, 1], Z[:, 2]], 1))
# Kinnform (länger und vorgeschoben)
w = ball((0, surf(0, LM['chin'] + 0.012), LM['chin'] + 0.012), 0.03) * front
key('chin', np.stack([Z[:, 0], -w * 0.006, -w * 0.007], 1))
# Wangenknochen
w = (ball((cx, surf(cx, cz), cz), 0.028) + ball((-cx, surf(-cx, cz), cz), 0.028)).clip(0, 1) * front
key('cheek', N * (w * 0.005)[:, None] + np.stack([np.sign(P[:, 0]) * w * 0.003, Z[:, 1], w * 0.002], 1))
# Augen: Größe und Neigung
dEye = np.zeros_like(P); dTilt = np.zeros_like(P)
for sx in (1, -1):
    c = np.array([sx * ex, surf(sx * ex, ez) + 0.004, ez])
    w = ball(c, 0.017) * front
    rel = P - c
    dEye += np.stack([rel[:, 0], Z[:, 1], rel[:, 2]], 1) * (w * 0.2)[:, None]
    a = math.radians(9) * sx
    rx = rel[:, 0] * math.cos(a) - rel[:, 2] * math.sin(a)
    rz = rel[:, 0] * math.sin(a) + rel[:, 2] * math.cos(a)
    dTilt += np.stack([rx - rel[:, 0], Z[:, 1], rz - rel[:, 2]], 1) * w[:, None]
key('eyeSize', dEye)
key('eyeTilt', dTilt)
# Brauen: Höhe und Neigung (außen hoch)
dB = np.zeros_like(P); dBt = np.zeros_like(P)
for sx in (1, -1):
    w = ball((sx * ex, surf(sx * ex, LM['brow']), LM['brow']), 0.02) * front * smooth(P[:, 2], ez + 0.004, ez + 0.009)
    dB[:, 2] += w * 0.005
    dBt[:, 2] += w * np.clip((np.abs(P[:, 0]) - ex) / 0.02, -1, 1) * 0.004
key('browHeight', dB)
key('browTilt', dBt)
# Nase: Breite und Profil (Spitze vor und leicht hoch)
w = ball((0, surf(0, LM['noseTip'] + 0.004), LM['noseTip'] + 0.004), 0.022) * front
key('noseWidth', np.stack([P[:, 0] * w * 0.28, Z[:, 1], Z[:, 2]], 1))
w = ball((0, surf(0, LM['noseTip']), LM['noseTip']), 0.016) * front
key('noseProfile', np.stack([Z[:, 0], -w * 0.006, w * 0.002], 1))
# Ohren: größer und oben spitzer
dE = np.zeros_like(P)
EAR_Y = {}
for sx in (1, -1):
    # Ohrmitte gemessen (die Ohren liegen 2 – 5 cm hinter dem Kopfknochen – mit der Knochenlage traf die Kugel kein Ohr)
    sel_ = (P[:, 0] * sx > ax - 0.012) & (np.abs(P[:, 2] - az) < 0.03)
    EAR_Y[sx] = float(np.median(P[sel_, 1])) if sel_.any() else float(HC.y)
    c = np.array([sx * ax, EAR_Y[sx], az])
    w = ball(c, 0.03) * (np.abs(P[:, 0]) > ax - 0.012)
    rel = P - c
    dE += rel * (w * 0.18)[:, None] + np.array([sx * 0.004, 0.002, 0.006])[None, :] * (w * smooth(rel[:, 2], 0, 0.02))[:, None]
key('ears', dE)
# Lippen: voller, Mund breiter
c = np.array([0, surf(0, LM['mouth']), LM['mouth']])
w = ball(c, 0.02) * front * (np.abs(P[:, 0]) < 0.03)
key('lips', N * (w * 0.0025)[:, None] + np.stack([Z[:, 0], Z[:, 1], (P[:, 2] - LM['mouth']) * w * 0.3], 1))
w = ball(c, 0.03) * front
key('mouthWidth', np.stack([P[:, 0] * w * 0.15, Z[:, 1], Z[:, 2]], 1))



# ---------------------------------------------------------------- Masken-Textur (R Iris, G Lidstrich-Verlauf, B Lippen, A Narben) über die UV gerastert
MS = 1024
mask = np.zeros((MS, MS, 4), np.float32)
lt = me.loop_triangles if len(me.loop_triangles) else None
me.calc_loop_triangles()
tris = np.array([t.loops[:] for t in me.loop_triangles])
tv = loop_v[tris]; tuv = loop_uv[tris]
tp = P[tv]
SCARS = [  # Linien in Weltlage (Blick −Y): Gesicht (über das linke Auge), Brust, Rücken, Oberarm
    [(ex + 0.004, surf(ex + 0.004, LM['brow'] + 0.018), LM['brow'] + 0.018), (ex - 0.006, surf(ex - 0.006, ez - 0.03), ez - 0.03)],
    [(0.1, None, hz + 0.3), (-0.06, None, hz + 0.16)],
    [(-0.08, 'back', hz + 0.33), (0.07, 'back', hz + 0.12)],
    [(0.24 if not FEMALE else 0.2, None, bone['J_Bip_L_UpperArm'][0].z + 0.02), (0.31 if not FEMALE else 0.26, None, bone['J_Bip_L_UpperArm'][0].z - 0.015)],
]
def seg_dist(X, a, b):
    ab = b - a
    t = np.clip(((X - a) @ ab) / max(1e-9, ab @ ab), 0, 1)
    return np.linalg.norm(X - (a + t[:, None] * ab), axis=1)
def resolve(pt):
    x, y, z = pt
    if y is None or y == 'back':
        sel = (np.abs(P[:, 0] - x) < 0.01) & (np.abs(P[:, 2] - z) < 0.01)
        if not sel.any():
            return np.array([x, 0, z])
        ys = P[sel, 1]
        y = ys.max() if y == 'back' else ys.min()
    return np.array([x, y, z])
scar_lines = [(resolve(a), resolve(b)) for a, b in SCARS]
def mask_at(X):
    out = np.zeros((len(X), 4), np.float32)
    fr = X[:, 1] < HC.y - 0.02
    for sx in (1, -1):
        c = np.array([sx * ex, X[:, 1].min() if len(X) else 0, ez])
        d = np.hypot(X[:, 0] - sx * ex, X[:, 2] - ez)
        out[:, 0] = np.maximum(out[:, 0], smooth(-d, -0.0058, -0.0042) * fr)
        # Lidstrich-Verlauf: Bogen über dem Auge, 1 an der Lidkante bis 0 etwa 8 mm darüber
        lid = ez + 0.0045 - 7.0 * (X[:, 0] - sx * ex) ** 2
        up = X[:, 2] - lid
        inx = smooth(-np.abs(X[:, 0] - sx * ex), -0.016, -0.011)
        out[:, 1] = np.maximum(out[:, 1], smooth(-up, -0.009, 0.0) * smooth(up, -0.0015, 0.0) * inx * fr)
    dl = np.hypot((X[:, 0]) / 1.0, (X[:, 2] - LM['mouth']) * 1.9)
    out[:, 2] = smooth(-dl, -0.0255, -0.017) * fr
    sc_ = np.zeros(len(X))
    for a, b in scar_lines:
        d = seg_dist(X, a, b)
        sc_ = np.maximum(sc_, smooth(-d, -0.0028, -0.0008))
    out[:, 3] = sc_
    return out
# nur Dreiecke, die eine Maske berühren können
cen = tp.mean(1)
near = (cen[:, 2] > LM['chin'] - 0.02) & (cen[:, 1] < HC.y) | np.any([seg_dist(cen, a, b) < 0.03 for a, b in scar_lines], 0)
for ti in np.nonzero(near)[0]:
    uv = tuv[ti] * (MS - 1); X3 = tp[ti]
    x0, y0 = np.floor(uv.min(0)).astype(int) - 1; x1, y1 = np.ceil(uv.max(0)).astype(int) + 1
    xs, ys = np.meshgrid(np.arange(max(0, x0), min(MS, x1 + 1)), np.arange(max(0, y0), min(MS, y1 + 1)))
    q = np.stack([xs.ravel(), ys.ravel()], 1).astype(float)
    A_, B_, C_ = uv
    den = (B_[1] - C_[1]) * (A_[0] - C_[0]) + (C_[0] - B_[0]) * (A_[1] - C_[1])
    if abs(den) < 1e-12:
        continue
    l1 = ((B_[1] - C_[1]) * (q[:, 0] - C_[0]) + (C_[0] - B_[0]) * (q[:, 1] - C_[1])) / den
    l2 = ((C_[1] - A_[1]) * (q[:, 0] - C_[0]) + (A_[0] - C_[0]) * (q[:, 1] - C_[1])) / den
    l3 = 1 - l1 - l2
    ins = (l1 > -0.04) & (l2 > -0.04) & (l3 > -0.04)
    if not ins.any():
        continue
    L = np.stack([l1, l2, l3], 1)[ins]
    X = L @ X3
    mv = mask_at(X)
    qi = q[ins].astype(int)
    cur = mask[qi[:, 1], qi[:, 0]]
    mask[qi[:, 1], qi[:, 0]] = np.maximum(cur, mv)
mimg = bpy.data.images.new('mask', MS, MS, alpha=True)
mimg.pixels.foreach_set(mask.ravel())
mimg.filepath_raw = os.path.join(OUT, f'body_{SEX}_mask.png'); mimg.file_format = 'PNG'; mimg.save()
print('MASKE', [float(mask[..., i].max()) for i in range(4)], [int((mask[..., i] > 0.5).sum()) for i in range(4)])

# ---------------------------------------------------------------- Textur-Retusche (Nutzerwunsch 4.9.5)
WH = np.array([W, H]) - 1
def raster(tri_ids):
    """Texel (x, y) und Weltlage je Texel für die gegebenen Dreiecke in der Auflösung der Grundfarbe"""
    TX, TY, XS = [], [], []
    for ti in tri_ids:
        uv = tuv[ti] * WH; X3 = tp[ti]
        x0, y0 = np.floor(uv.min(0)).astype(int); x1, y1 = np.ceil(uv.max(0)).astype(int)
        xs, ys = np.meshgrid(np.arange(max(0, x0), min(W, x1 + 1)), np.arange(max(0, y0), min(H, y1 + 1)))
        q = np.stack([xs.ravel(), ys.ravel()], 1).astype(float)
        A_, B_, C_ = uv
        den = (B_[1] - C_[1]) * (A_[0] - C_[0]) + (C_[0] - B_[0]) * (A_[1] - C_[1])
        if abs(den) < 1e-12:
            continue
        l1 = ((B_[1] - C_[1]) * (q[:, 0] - C_[0]) + (C_[0] - B_[0]) * (q[:, 1] - C_[1])) / den
        l2 = ((C_[1] - A_[1]) * (q[:, 0] - C_[0]) + (A_[0] - C_[0]) * (q[:, 1] - C_[1])) / den
        ins = (l1 > -0.03) & (l2 > -0.03) & (1 - l1 - l2 > -0.03)
        if ins.any():
            L = np.stack([l1, l2, 1 - l1 - l2], 1)[ins]
            TX.append(q[ins, 0].astype(int)); TY.append(q[ins, 1].astype(int)); XS.append(L @ X3)
    if not TX:
        return np.zeros(0, int), np.zeros(0, int), np.zeros((0, 3))
    return np.concatenate(TX), np.concatenate(TY), np.concatenate(XS)

def box_blur(img, r):
    """Kastenfilter (zweimal = annähernd Gauß) über ein Bildstück"""
    out = img.copy()
    for _ in range(2):
        for ax in (0, 1):
            c = np.cumsum(np.pad(out, [(r + 1, r) if a == ax else (0, 0) for a in range(3)], mode='edge'), axis=ax)
            if ax == 0:
                out = (c[2 * r + 1:] - c[:-2 * r - 1]) / (2 * r + 1)
            else:
                out = (c[:, 2 * r + 1:] - c[:, :-2 * r - 1]) / (2 * r + 1)
    return out

def retouch(center, radius, mode, label):
    """Hautstück glätten: 'streaks' = mittlere Frequenzen raus (Streifen), 'dark' = nur dunkle Ausreißer ersetzen"""
    ids = np.nonzero(np.linalg.norm(cen - np.array(center), axis=1) < radius + 0.01)[0]
    tx, ty, X = raster(ids)
    w = smooth(-np.linalg.norm(X - np.array(center), axis=1), -radius, -radius * 0.7)
    sel = w > 0
    tx, ty, w = tx[sel], ty[sel], w[sel]
    if not len(tx):
        print('RETUSCHE', label, 0); return
    x0, x1, y0, y1 = max(0, tx.min() - 40), min(W, tx.max() + 41), max(0, ty.min() - 40), min(H, ty.max() + 41)
    crop = PIX[y0:y1, x0:x1, :3].copy()
    big = box_blur(crop, 24 if mode == 'dark' else 14); small = box_blur(crop, 1)
    cx_, cy_ = tx - x0, ty - y0
    o = crop[cy_, cx_]
    if mode == 'streaks':
        r_ = big[cy_, cx_] + (o - small[cy_, cx_]) * 0.45
    else:
        lo = o @ np.array([0.2126, 0.7152, 0.0722]); lb = big[cy_, cx_] @ np.array([0.2126, 0.7152, 0.0722])
        bad = np.clip((lb * 0.97 - lo) / np.maximum(lb * 0.15, 1e-3), 0, 1)
        r_ = o * (1 - bad[:, None]) + (big[cy_, cx_] + (o - small[cy_, cx_]) * 0.3) * bad[:, None]
        w = w * (bad > 0)
    PIX[ty, tx, :3] = o * (1 - w[:, None]) + r_ * w[:, None]
    print('RETUSCHE', label, int((w > 0).sum()))

# Glatzen-Körper: keine Gesichts-Retusche nötig (sauber erzeugt); nur Stoff-Flecken und dunkle Einzelflecken auf der Haut
# Glatzen-Körper: Stoff bleibt wie erzeugt (die frühere Füllung malte dunkle Zacken auf die Haut). Nur der dunkle Fleck am linken Schlüsselbein der Frau.
# feine dunkle Texturnähte (meshy-7.1): Stirn und Unterkinn beim Mann, Kinnkante bei der Frau
if FEMALE:
    for x_ in (-0.02, 0.01, 0.035):
        retouch((x_, surf(x_, LM['chin'] + 0.004), LM['chin'] + 0.004), 0.022, 'dark', 'Kinnkante')
else:
    retouch((0.027, surf(0.027, LM['brow'] + 0.03), LM['brow'] + 0.03), 0.018, 'dark', 'Stirn')
    retouch((0.0, surf(0.0, LM['chin'] - 0.02), LM['chin'] - 0.02), 0.025, 'dark', 'Unterkinn')
if FEMALE:
    sz_ = bone['J_Bip_L_Shoulder'][0].z - 0.03
    for sx_ in (0.05, 0.075):
        retouch((sx_, surf(sx_, sz_, 0.01), sz_), 0.03, 'dark', 'Schluesselbein')
IMG.pixels.foreach_set(PIX.ravel())
IMG.save_render(os.path.join(OUT, f'body_{SEX}_basecolor.png'))

# ---------------------------------------------------------------- Merkmale (Kopfraum später im Spiel aus Knochen; hier Welt, Blick −Z nach Drehung)
def rot(v):  # 180° um Z: (x, y, z) -> (-x, -y, z); glTF: x, z(up), -y  ->  three: (x, z, -y)
    return [-v[0], v[2], v[1]]
marks = {
    'eyeL': rot((ex, surf(ex, ez), ez)), 'eyeR': rot((-ex, surf(-ex, ez), ez)), 'brow': LM['brow'], 'noseTip': rot((0, surf(0, LM['noseTip']), LM['noseTip'])),
    'mouth': rot((0, surf(0, LM['mouth']), LM['mouth'])), 'chin': rot((0, surf(0, LM['chin']), LM['chin'])), 'earL': rot((ax, EAR_Y[1], az)), 'earR': rot((-ax, EAR_Y[-1], az)),
    'hairline': LM['hairline'], 'band': LM['band'], 'skull': {'c': rot((0, SCY, SCZ)), 'r': [SRX, SRZ, SRY]}, 'faceFront': rot((0, fy, ez)),
    'height': LM['height'],
}
json.dump(marks, open(os.path.join(OUT, f'body_{SEX}_marks.json'), 'w'), indent=1)

# ---------------------------------------------------------------- Blick nach −Z wie VRM (180° um Z), Material: Metall-Karte weg
# Drehung direkt in den Daten (Objekt-Drehungen hoben sich über die Eltern-Verknüpfung auf: der Körper schaute nach +Z)
from mathutils import Matrix
RZ = Matrix.Rotation(math.pi, 4, 'Z')
body.data.transform(RZ, shape_keys=True)
arm.data.transform(RZ)
body.data.update()
for m in mats:
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type == 'TEX_IMAGE' and n.image and 'metal' in n.image.name.lower():
            nt.nodes.remove(n)
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Metallic'].default_value = 0.0
for kb in body.data.shape_keys.key_blocks:
    kb.value = 0.0
arm.name = 'Armature'; body.name = f'Body_{SEX}'
out = os.path.join(OUT, f'body_{SEX}.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=False, export_skins=True, export_morph=True, export_morph_normal=False,
                          export_animations=False, export_apply=False, export_image_format='WEBP', export_image_quality=88, export_yup=True)
print('OK', out, os.path.getsize(out))
