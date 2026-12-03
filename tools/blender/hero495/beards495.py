# Patch 4.9.5 – Bärte als eigene Netze auf der Gesichtshaut des Männerkörpers (Schalen-Technik).
#
#   blender --background --python tools/blender/hero495/beards495.py
#
# Je Stil wird die Gesichtshaut in der Bart-Zone (aus den Merkmalen body_male_marks.json: Nase, Mund, Kinn, Ohren) herausgelöst und in
# mehreren Schalen entlang der Hautnormale aufgebaut (Abstand bis `depth`, am Rand der Zone weich auf 0). Alle Schalen lesen EINE kachelbare
# Strähnen-Textur (R = Helligkeit, G = Strähnen-Länge, B = Auflöse-Rauschen, A = Stoppel-Punkte); die Eckpunktfarbe (linear) trägt
# R = Schalenhöhe h (0 innen … 1 außen), G = Stoppel-Stil, A = weicher Rand. Regel im Shader (Spiel und Prüfbild gleich):
#   Stoppeln: sichtbar, wenn A > 0,5 und B > 1 − a;  Haar: innerste Schale, wenn B > 1 − a, äußere, wenn G > h und B > 1 − a.
# Gewichte und die 18 Shape Keys kommen 1:1 von den Hautpunkten (der Bart folgt Kiefer, Kinn, Lippen, Wangen exakt).
# Ausgabe: public/assets/characters/hero495/wear/beard_<stil>_male.glb und qa_tmp/c495/wear/beard/beard_tex.png (Daten-Textur, Grau × Haarfarbe im Spiel).
import bpy, bmesh, os, json, math
import numpy as np
from mathutils import Vector

for _o in list(bpy.data.objects):
    bpy.data.objects.remove(_o, do_unlink=True)
ROOT = r'C:/Users/asuns/Downloads/Stormnights/sturmkrone'
HERO = os.path.join(ROOT, 'public', 'assets', 'characters', 'hero495')
DEST = os.path.join(HERO, 'wear')
TMP = os.path.join(ROOT, 'qa_tmp', 'c495', 'wear', 'beard')
os.makedirs(DEST, exist_ok=True); os.makedirs(TMP, exist_ok=True)
KEYS = ['weight', 'thin', 'muscle', 'waist', 'bust', 'hips', 'jaw', 'chin', 'cheek', 'eyeSize', 'eyeTilt', 'browHeight', 'browTilt',
        'noseWidth', 'noseProfile', 'ears', 'lips', 'mouthWidth']
TEX = 1024        # Strähnen-Textur, kachelbar
TILE = 0.10       # eine Kachel = 10 cm Haut (≈ 10 Bildpunkte je mm)
COMB = 0.0025     # äußere Schalen rutschen um bis zu 2,5 mm nach unten (gekämmter Bart)

# ---------------------------------------------------------------- Körper laden
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.join(HERO, 'body_male.glb'))
new = [o for o in bpy.data.objects if o not in before]
arm = next(o for o in new if o.type == 'ARMATURE')
src = next(o for o in new if o.type == 'MESH')
me = src.data
nV = len(me.vertices)
P = np.empty(nV * 3); me.vertices.foreach_get('co', P); P = P.reshape(nV, 3)
mk = json.load(open(os.path.join(HERO, 'body_male_marks.json')))
tb = lambda v: np.array([v[0], -v[2], v[1]])
NOSE = tb(mk['noseTip']); MOUTH = tb(mk['mouth']); CHIN = tb(mk['chin']); EAR = tb(mk['earR']); EARL = tb(mk['earL'])
SKC = tb(mk['skull']['c'])
EAR_Y = (EAR[1] + EARL[1]) / 2; EAR_Z = (EAR[2] + EARL[2]) / 2; EAR_X = (abs(EAR[0]) + abs(EARL[0])) / 2
print('MERKMALE nase', NOSE.round(3), 'mund', MOUTH.round(3), 'kinn', CHIN.round(3), 'ohr', round(EAR_X, 3), round(EAR_Y, 3), round(EAR_Z, 3))

# Lage-Gruppen: gemittelte Normalen (UV-Naht-Zwillinge bekommen dieselbe Richtung, sonst reißt die Schale auf)
_, gi, inv = np.unique(np.round(P / 1e-5).astype(np.int64), axis=0, return_index=True, return_inverse=True)
inv = inv.ravel(); nG = int(inv.max()) + 1
me.calc_loop_triangles()
nt = len(me.loop_triangles)
T = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('vertices', T); T = T.reshape(nt, 3)
FN = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
GN = np.zeros((nG, 3))
for k in range(3):
    np.add.at(GN, inv[T[:, k]], FN)
GN /= np.maximum(np.linalg.norm(GN, axis=1), 1e-12)[:, None]
N = GN[inv]

# Gewichte und Keys
names = [vg.name for vg in src.vertex_groups]
W = np.zeros((nV, len(names)), np.float32)
for v in me.vertices:
    for ge in v.groups:
        W[v.index, ge.group] = ge.weight
K = np.zeros((len(KEYS), nV, 3))
for i, kn in enumerate(KEYS):
    a = np.empty(nV * 3); me.shape_keys.key_blocks[kn].data.foreach_get('co', a)
    K[i] = a.reshape(nV, 3) - P


def soft(v, w=0.004):
    """weicher Schritt: 0 bei v ≤ −w/2, 1 bei v ≥ +w/2"""
    return np.clip(v / w + 0.5, 0, 1)


def masks(Q):
    """Bart-Zonen als Funktion der Lage (nach dem Unterteilen neu ausgewertet). Rückgabe: {stil: Maske}, Kinn-Faktor, Kopf-Bereich."""
    x, y, z = Q[:, 0], Q[:, 1], Q[:, 2]
    ax = np.abs(x)
    no_ear = 1 - soft(ax - (EAR_X - 0.018), 0.004)          # die Ohrmuschel steht seitlich ab: nie Bart darauf
    front = soft(y - (EAR_Y + 0.006), 0.01) * no_ear         # vor der Ohr-Vorderkante
    head = soft(z - (CHIN[2] - 0.024), 0.016)                 # läuft 1,6 – 3,2 cm unter dem Kinn weich aus (nie als Kragen am Hals)
    no_lips = 1.0 - soft(1 - ((ax / 0.027) ** 2 + ((z - MOUTH[2] - 0.0005) / 0.0068) ** 2), 0.5) * (y > MOUTH[1] - 0.025)
    nose_base = NOSE[2] - 0.016
    upper = soft((nose_base - 0.002 + 0.55 * ax) - z, 0.011) * soft((EAR_Z - 0.008) - z, 0.01)
    neck_back = soft((CHIN[2] - 0.012) - z, 0.01) * soft((CHIN[1] - 0.05) - y, 0.02)   # Unterkiefer hinten: nicht in den Nacken
    full = front * head * upper * no_lips * (1 - neck_back)
    mous_band = soft(z - (MOUTH[2] + 0.004), 0.003) * soft((NOSE[2] - 0.0115 + 0.25 * ax) - z, 0.003) * soft(0.034 - ax, 0.006)
    corner = soft(ax - 0.02, 0.006) * soft(0.036 - ax, 0.006) * soft(z - (MOUTH[2] - 0.012), 0.004) * soft((MOUTH[2] + 0.008) - z, 0.004)
    moustache = np.maximum(mous_band, corner) * soft(y - (MOUTH[1] - 0.03), 0.01) * no_lips
    chin = soft(0.026 - ax, 0.008) * soft((MOUTH[2] - 0.011) - z, 0.004) * soft(z - (CHIN[2] - 0.022), 0.008) * soft(y - (CHIN[1] - 0.035), 0.012)
    side = soft(ax - 0.062, 0.008) * no_ear * soft(y - (EAR_Y + 0.008), 0.006) * soft((EAR_Y + 0.036) - y, 0.008) *         soft(z - (EAR_Z - 0.058), 0.008) * soft((EAR_Z + 0.01) - z, 0.006)
    chinK = soft(0.05 - ax, 0.03) * soft((MOUTH[2] - 0.01) - z, 0.02)   # Bart hängt am Kinn und unter dem Kiefer länger
    return {'stoppeln': np.maximum(full, moustache), 'schnurrbart': moustache, 'kinnbart': np.maximum(chin, moustache),
            'koteletten': side, 'vollbart': np.maximum(full, moustache)}, chinK, head


# Stil: (Schalen, Tiefe in m, Kinn-Zuschlag, Stoppel-Spalte, Unterteilungen)
STYLES = {
    'stoppeln':    (1, 0.0, 0.0, True, 1),
    'schnurrbart': (3, 0.004, 0.0, False, 2),
    'kinnbart':    (3, 0.005, 0.8, False, 1),
    'koteletten':  (3, 0.003, 0.0, False, 1),
    'vollbart':    (4, 0.0055, 0.9, False, 1),
}
# grobe Gesichtszone (alle Stile liegen darin): vor dem Hinterkopf, zwischen Hals und Augen
_fx, _fy, _fz = P[:, 0], P[:, 1], P[:, 2]
FACE = (_fy > EAR_Y - 0.01) & (_fz > CHIN[2] - 0.065) & (_fz < EAR_Z + 0.02)


def strand_tex():
    """Kachelbare Daten-Textur (TEX²): R Helligkeit, G Strähnen-Länge (0 = Lücke), B Auflöse-Rauschen, A Stoppel-Punkte.
    Strähnen hängen von der Wurzel (oben) zur Spitze (unten), verjüngen sich und sind leicht gebogen; geringe Helligkeits-Streuung (kein Tarnmuster)."""
    rng = np.random.default_rng(495)
    n = TEX
    R = np.full((n, n), 0.0, np.float32)
    G = np.zeros((n, n), np.float32)
    B = rng.uniform(0.02, 0.42, (n, n)).astype(np.float32)   # Lücken: lösen sich am Rand zuerst auf
    # Strähnen-Büschel (0,6 – 1 mm breit, 8 – 20 mm lang): auf Spiel-Abstand muss die Struktur noch lesbar sein
    for _ in range(5200):
        cx, cy = rng.uniform(0, n), rng.uniform(0, n)
        L = rng.uniform(80, 200)
        ang = rng.normal(0, 0.2); bend = rng.normal(0, 0.3)
        w0 = rng.uniform(6.0, 10.0)
        ln = rng.uniform(0.3, 1.0)
        br = rng.uniform(0.36, 0.68)
        dis = rng.uniform(0.25, 1.0)             # je Strähne ein Wert: am Rand bleiben ganze Strähnen stehen
        steps = int(L)
        for k in range(steps):
            t = k / steps
            a_ = ang + bend * t
            px = cx + math.sin(a_) * L * t; py = cy + math.cos(a_) * L * t
            wd = w0 * (1 - 0.8 * t)
            hv = ln * (1 - 0.45 * t)
            hw = max(wd / 2, 0.6)
            for dx in range(-int(hw), int(hw) + 1):
                q = int(px + dx) % n; r = int(py) % n
                edge = abs(dx) / hw                  # Büschel-Rand dunkler: Rundung
                if hv > G[r, q]:
                    G[r, q] = hv; R[r, q] = br * (0.9 + 0.2 * t) * (1 - 0.35 * edge * edge); B[r, q] = dis
    A = np.zeros((n, n), np.float32)
    for _ in range(30000):                      # Stoppeln: 0,2 × 0,3 – 0,4 mm, dicht (aus Spiel-Abstand ein Schatten mit Körnung)
        px, py = rng.integers(0, n), rng.integers(0, n)
        for k in range(rng.integers(3, 5)):
            A[(py + k) % n, px] = 1; A[(py + k) % n, (px + 1) % n] = 1
    img = np.dstack([R, G, B, A])
    im = bpy.data.images.new('beard_tex', n, n, alpha=True, float_buffer=False)
    im.colorspace_settings.name = 'Non-Color'
    im.alpha_mode = 'CHANNEL_PACKED'
    im.pixels.foreach_set(img[::-1].astype(np.float32).ravel())   # Blender-Bilder beginnen unten
    im.filepath_raw = os.path.join(TMP, 'beard_tex.png'); im.file_format = 'PNG'; im.save()
    print('TEXTUR', n, 'deckung', round(float((G > 0).mean()), 3), 'stoppeln', round(float(A.mean()), 3))


def subdivide(tri, A):
    """Jedes Dreieck in vier (Kantenmitten); alle Felder in A (Liste von Arrays je Punkt) werden linear mitgeteilt."""
    E = np.sort(np.vstack([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), 1)
    Eu, ei = np.unique(E, axis=0, return_inverse=True)
    ei = ei.ravel()
    n0 = len(A[0])
    mid = n0 + np.arange(len(Eu))
    A2 = [np.concatenate([a, (a[Eu[:, 0]] + a[Eu[:, 1]]) / 2], 0) for a in A]
    m = len(tri)
    m01, m12, m20 = mid[ei[:m]], mid[ei[m:2 * m]], mid[ei[2 * m:]]
    a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]
    t2 = np.vstack([np.stack([a, m01, m20], 1), np.stack([m01, b, m12], 1), np.stack([m20, m12, c], 1), np.stack([m01, m12, m20], 1)])
    return t2, A2


def build(style):
    layers, depth, chinAdd, stub, subdiv = STYLES[style]
    tri = T[FACE[T].all(1)]
    used = np.unique(tri)
    remap = -np.ones(nV, np.int64); remap[used] = np.arange(len(used))
    tri = remap[tri]
    # Felder je Punkt: Lage, Normale, Gewichte, Keys (flach (n, 18·3)); die Masken werden nach dem Unterteilen an der neuen Lage ausgewertet
    A = [P[used], N[used], W[used], K[:, used].transpose(1, 0, 2).reshape(len(used), -1)]
    m0 = masks(A[0])[0][style]
    keep = m0[tri].max(1) > 0.0
    # Nachbarn der Zone mitnehmen (Dreiecke am Rand werden erst nach dem Unterteilen fein beschnitten)
    vin = np.zeros(len(used), bool); vin[tri[keep].ravel()] = True
    tri = tri[vin[tri].any(1)]
    for _ in range(subdiv):
        tri, A = subdivide(tri, A)
    Pu, Nu, Wu, Ku = A
    ms, ck, hd = masks(Pu)
    wu = ms[style] * hd
    tri = tri[(wu[tri].max(1) > 0.03) & (wu[tri].min(1) > 0.0)]
    u2 = np.unique(tri)
    rm = -np.ones(len(Pu), np.int64); rm[u2] = np.arange(len(u2)); tri = rm[tri]
    Pu, Nu, Wu, Ku, wu, cku = Pu[u2], Nu[u2], Wu[u2], Ku[u2], wu[u2], ck[u2]
    Nu = Nu / np.maximum(np.linalg.norm(Nu, axis=1), 1e-9)[:, None]
    Ku = Ku.reshape(len(Pu), len(KEYS), 3).transpose(1, 0, 2)
    thick = depth * wu * (1 + chinAdd * cku)
    # UV in Metern Haut / TILE: Bogenlänge um die Kopfachse (u), Höhe (v; v wächst nach oben, Strähnen hängen nach unten)
    ang = np.arctan2(Pu[:, 0], Pu[:, 1] - SKC[1])
    rad = np.hypot(Pu[:, 0], Pu[:, 1] - SKC[1])
    uL = ang * np.maximum(rad, 0.03) / TILE
    vL = (Pu[:, 2] - 1.40) / TILE
    verts, faces, uvs, cols, lay = [], [], [], [], []
    nL = layers
    nU = len(Pu)
    for L in range(nL):
        h = L / max(nL - 1, 1) if nL > 1 else 0.0
        f = (L + 1) / nL
        off = Pu + Nu * (thick * f + 0.0003)[:, None]
        base = len(verts)
        verts.extend(off.tolist())
        uvs.extend(np.stack([uL, vL + h * COMB / TILE], 1).tolist())
        a = np.clip(wu * 1.6 - 0.12 * L, 0, 1)
        one = np.ones_like(wu)
        cols.extend(np.stack([one * h, one * (1.0 if stub else 0.0), one * 0.0, a], 1).tolist())
        lay.extend([L] * nU)
        faces.extend((tri + base).tolist())
    mesh = bpy.data.meshes.new(f'beard_{style}')
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    uvl = mesh.uv_layers.new(name='UVMap')
    lv = np.empty(len(mesh.loops), np.int32); mesh.loops.foreach_get('vertex_index', lv)
    uvl.data.foreach_set('uv', np.array(uvs)[lv].ravel())
    ca = mesh.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')   # linear: h und a bleiben exakt
    ca.data.foreach_set('color', np.array(cols).ravel())
    mesh.color_attributes.active_color = ca
    for p in mesh.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(f'beard_{style}_male', mesh)
    bpy.context.scene.collection.objects.link(ob)
    si = np.tile(np.arange(nU), nL)
    vgs = [ob.vertex_groups.new(name=n) for n in names]
    Wn = Wu / np.maximum(Wu.sum(1, keepdims=True), 1e-9)
    for i, s in enumerate(si):
        nz = np.argsort(-Wn[s])[:4]
        for j in nz:
            if Wn[s, j] > 1e-4:
                vgs[j].add([i], float(Wn[s, j]), 'REPLACE')
    Pv = np.array(verts)
    ob.shape_key_add(name='Basis', from_mix=False)
    for k, kn in enumerate(KEYS):
        kb = ob.shape_key_add(name=kn, from_mix=False)
        kb.data.foreach_set('co', (Pv + Ku[k][si]).ravel())
    ob.parent = arm
    md = ob.modifiers.new('Armature', 'ARMATURE'); md.object = arm
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    ob.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active = ob
    path = os.path.join(DEST, f'beard_{style}_male.glb')
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_materials='NONE', export_normals=True, export_texcoords=True,
              export_yup=True, export_apply=False, export_animations=False, export_skins=True, export_morph=True, export_morph_normal=False,
              export_try_sparse_sk=True)
    try:
        bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE', export_active_vertex_color_when_no_material=True)
    except TypeError:
        bpy.ops.export_scene.gltf(**kw, export_colors=True)
    print('BART', style, 'schalen', nL, 'punkte', len(verts), 'dreiecke', len(faces), 'datei', os.path.getsize(path))
    bpy.data.objects.remove(ob, do_unlink=True)


strand_tex()
for s in STYLES:
    build(s)
print('OK')
