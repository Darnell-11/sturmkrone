# 4.9.6e Teil 1b: Laub als Blattkarten mit Alpha (headless, Blender 5.3)
# Dichtes Meshy-Laub (Farn 7,9 M, Palme 6,3 M Dreiecke) wird beim Reduzieren zum Klumpen (Collapse bleibt hängen, Voxel verklebt
# die Wedel), und auf Karten gebackene Projektionen ergeben nur Flecken. Darum:
#   * Wedel = gebogene, in der Mitte gefaltete Streifen; ihr Fiederblatt-Bild (Spindel + Fiedern, Alpha) wird hier gezeichnet,
#     die Farben (dunkel / mittel / hell) kommen aus der Farbkarte des Meshy-Modells.
#   * Palme: der Stamm ist eine Röhre entlang der gemessenen Mittellinie des Meshy-Stamms, seine Rinde wird vom Original
#     gebacken (Cycles, ausgewählt → aktiv).
# Die Fiedern sind ECHTE Geometrie (je Fieder drei Dreiecke genau auf der gezeichneten Form, Rückseite als zweite Lage): Alpha-Karten
# brauchten in three zwei neue Programm-Varianten (Farbe + Schattentiefe mit alphaTest) und sprengten das Shader-Budget von Menü und Editor.
# Ausgabe: GLB deckend (Draco, WebP), Vorschau des Atlas als PNG.
#
#   blender -b --factory-startup --python build_foliage_cards.py -- <quelle.glb> <ziel.glb> <qa-ordner (absolut)> <höhe m> <farn|palme> <px>
import bpy, bmesh, sys, os, math, time, random
import numpy as np
from mathutils import Vector

A = sys.argv[sys.argv.index('--') + 1:]
SRC, DST, QA = A[0], A[1], A[2]
HEIGHT, MODE, RES = float(A[3]), A[4], int(A[5])
os.makedirs(QA, exist_ok=True)
rng = random.Random(4961)


def log(*a):
    print('[cards]', *a, flush=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
try:
    sc.render.engine = 'CYCLES'
except TypeError as e:
    log('Engine', e)
sc.cycles.samples = 1
sc.cycles.device = 'CPU'

# ---------- Original laden, auf echte Höhe, Drehpunkt unten mittig ----------
bpy.ops.import_scene.gltf(filepath=SRC)
ms = [o for o in sc.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in ms:
    o.select_set(True)
bpy.context.view_layer.objects.active = ms[0]
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
if len(ms) > 1:
    bpy.ops.object.join()
high = bpy.context.view_layer.objects.active
for e in [x for x in sc.objects if x.type != 'MESH']:
    bpy.data.objects.remove(e, do_unlink=True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bb = [Vector(c) for c in high.bound_box]
mn = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
mx = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
k = HEIGHT / (mx.z - mn.z)
high.location = (-(mn.x + mx.x) / 2 * k, -(mn.y + mx.y) / 2 * k, -mn.z * k)
high.scale = (k, k, k)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
high.name = 'high'
spanXY = max(mx.x - mn.x, mx.y - mn.y) * k


# ---------- Farben aus der Farbkarte des Originals ----------
def base_image(o):
    for s in o.material_slots:
        if not s.material:
            continue
        p = next((n for n in s.material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if p and p.inputs['Base Color'].links:
            n = p.inputs['Base Color'].links[0].from_node
            if n.type == 'TEX_IMAGE' and n.image:
                return n.image
    return None


im = base_image(high)
px = np.empty(len(im.pixels), dtype=np.float32)
im.pixels.foreach_get(px)
px = px.reshape(-1, 4)[::5, :3]
green = px[(px[:, 1] > px[:, 0] * 1.04) & (px[:, 1] > px[:, 2] * 1.15) & (px.sum(1) > 0.12)]
lum = green @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
order = np.argsort(lum)


def pct(q):
    c = int(len(order) * q)
    lo, hi = max(0, c - 400), min(len(order), c + 400)
    return green[order[lo:hi]].mean(axis=0)


DARK, MID, LIGHT = pct(0.15), pct(0.5), pct(0.88)
log('Farben dunkel', DARK.round(3), 'mittel', MID.round(3), 'hell', LIGHT.round(3), 'Proben', len(green))

# ---------- Stamm (Palme): Mittellinie aus der Punktwolke ----------
trunk = []
if MODE == 'palme':
    n = len(high.data.vertices)
    co = np.empty(n * 3, dtype=np.float32)
    high.data.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)[:: max(1, n // 600000)]
    # Stamm verfolgen: je Scheibe nur Punkte nahe der vorigen Mitte (hängende Wedel liegen weit außen); Ende = Krone,
    # erkannt an sprunghaft mehr Punkten im Fangradius (Wedelansätze, Nüsse)
    NZ = 80
    c = None
    counts = []
    for i in range(NZ):
        za, zb = HEIGHT * i / NZ, HEIGHT * (i + 1) / NZ
        m = (co[:, 2] >= za) & (co[:, 2] < zb)
        P = co[m]
        if len(P) < 20:
            continue
        if c is None:
            c = np.median(P[:, :2], axis=0)
        if len(trunk) >= 2:
            pred = np.array(trunk[-1][:2]) * 2 - np.array(trunk[-2][:2])
        else:
            pred = c
        d = np.hypot(P[:, 0] - pred[0], P[:, 1] - pred[1])
        near = P[d < 0.55]
        if len(near) < 15:
            break
        c = np.median(near[:, :2], axis=0)
        dn = np.hypot(near[:, 0] - c[0], near[:, 1] - c[1])
        counts.append(len(near))
        if za > HEIGHT * 0.45 and len(counts) > 8 and len(near) > 4.0 * float(np.median(counts[:-1])):
            break
        trunk.append([float(c[0]), float(c[1]), (za + zb) / 2, float(np.clip(np.percentile(dn, 75), 0.08, 0.32))])
    T = np.array(trunk)
    for it in range(2):
        for k2 in range(1, len(T) - 1):
            T[k2, :2] = (T[k2 - 1, :2] + 2 * T[k2, :2] + T[k2 + 1, :2]) / 4
            T[k2, 3] = (T[k2 - 1, 3] + 2 * T[k2, 3] + T[k2 + 1, 3]) / 4
    trunk = [list(map(float, t)) for t in T]
    trunk[0][2] = 0.0
    log('Stamm', len(trunk), 'Ringe bis', round(trunk[-1][2], 2), 'm, Fuß-Radius', round(trunk[0][3], 3), 'Kopf', round(trunk[-1][3], 3))

# ---------- Fiederform (gemeinsam für Zeichnung und Geometrie) ----------
if MODE == 'farn':
    PN, PV0, PV1, PSLOPE, PW = 18, 0.05, 0.97, 0.2, 0.5

    def plen(t):
        return 0.92 * np.clip(np.sin(np.pi * np.clip(t * 0.95 + 0.04, 0, 1)) ** 0.75, 0, 1) * (1 - 0.35 * t)
else:
    PN, PV0, PV1, PSLOPE, PW = 34, 0.04, 0.99, 0.42, 0.62

    def plen(t):
        return 0.97 * np.clip(np.minimum(1.0, (t + 0.06) * 3.0) * (1 - 0.55 * t ** 2.2), 0, 1)
PSTEP = (PV1 - PV0) / PN


def phalf(t):
    return PSTEP * PW * np.clip(1 - t, 0, 1) ** 0.55 * (0.4 + 0.6 * np.minimum(1, t * 6 + 0.2))


# ---------- Geometrie ----------
U0 = 0.16 if trunk else 0.0           # linker Streifen des Atlas: Rinde
VARIANTS = 4 if MODE == 'farn' else 3
cw = (1.0 - U0) / VARIANTS
PAD = 4 / RES
bm = bmesh.new()
uvl = bm.loops.layers.uv.new('UVMap')

if MODE == 'farn':
    F, SEG = 20, 6
    R, W = spanXY * 0.5 * 0.95, 0.34
    cx0 = cy0 = 0.0
    z0 = 0.04
else:
    F, SEG = 17, 8
    R, W = spanXY * 0.5 * 0.92, 1.05
    cx0, cy0, z0 = trunk[-1][0], trunk[-1][1], trunk[-1][2] - 0.15

fronds = []
for i in range(F):
    a = i * 2 * math.pi / F + rng.uniform(-0.12, 0.12)
    if MODE == 'farn':
        inner = i % 3 == 0
        L = R * (rng.uniform(0.62, 0.78) if inner else rng.uniform(0.86, 1.04)) / 0.82
        e0 = math.radians(rng.uniform(62, 74) if inner else rng.uniform(42, 58))
        droop = math.radians(rng.uniform(55, 80))
    else:
        L = R * rng.uniform(0.9, 1.06) / 0.8
        up = i % 4 == 0
        e0 = math.radians(rng.uniform(68, 80) if up else rng.uniform(32, 52))
        droop = math.radians(rng.uniform(95, 120) if not up else rng.uniform(60, 80))
    fronds.append((a, L, e0, droop, rng.randrange(VARIANTS), rng.uniform(-0.25, 0.25)))

topz = 0.0
verts_rows = []
for (a, L, e0, droop, var, roll) in fronds:
    ux, uy = math.cos(a), math.sin(a)
    tx, ty = -uy, ux
    p = Vector((cx0, cy0, z0))
    rows = []
    for j in range(SEG + 1):
        s = j / SEG
        th = e0 - droop * s ** 1.6
        if j:
            ds = L / SEG
            p = p + Vector((ux * math.cos(th) * ds, uy * math.cos(th) * ds, math.sin(th) * ds))
        w = W * (0.55 + 0.45 * min(1.0, s * 4)) if MODE == 'palme' else W * (0.7 + 0.3 * min(1.0, s * 3))
        fold = w * (0.22 if MODE == 'palme' else 0.1)
        side = Vector((tx, ty, roll * 0.3)).normalized()
        up = Vector((-ux * math.sin(th), -uy * math.sin(th), math.cos(th)))
        Lv = p - side * w / 2 - up * fold
        Cv = p + up * fold * 0.4
        Rv = p + side * w / 2 - up * fold
        rows.append((Lv, Cv, Rv, s))
        topz = max(topz, Lv.z, Cv.z, Rv.z)
    verts_rows.append((rows, var))

zk = HEIGHT / topz if MODE == 'farn' else 1.0


def card_pt(rows, d, v):
    """Punkt auf der gebogenen Karte: d quer (−1 … 1), v längs (Bild-Koordinate)"""
    u = (d + 1) / 2
    sv = min(1.0, max(0.0, (v - PAD) / (1 - 2 * PAD)))
    j = min(SEG - 1, int(sv * SEG))
    f = sv * SEG - j
    def row(r):
        Lv, Cv, Rv, _ = r
        return Lv.lerp(Cv, u / 0.5) if u < 0.5 else Cv.lerp(Rv, (u - 0.5) / 0.5)
    q = row(rows[j]).lerp(row(rows[j + 1]), f)
    return Vector((q.x, q.y, max(0.0, q.z * zk)))


front = []
for fi, (rows, var) in enumerate(verts_rows):
    ox = U0 + var * cw
    gone = np.random.default_rng(100 + var).random(PN + 2) < (0.04 if MODE == 'farn' else 0.08)
    def face(pts):
        vs = [bm.verts.new(card_pt(rows, d, v)) for (d, v) in pts]
        f = bm.faces.new(vs)
        for lp, (d, v) in zip(f.loops, pts):
            lp[uvl].uv = (ox + PAD + (d + 1) / 2 * (cw - 2 * PAD), v)
        front.append(f)
    # Spindel
    for j in range(SEG):
        va, vb = PAD + j / SEG * (1 - 2 * PAD), PAD + (j + 1) / SEG * (1 - 2 * PAD)
        ha, hb = 0.035 * (1 - 0.7 * va), 0.035 * (1 - 0.7 * vb)
        face([(-ha, va), (ha, va), (hb, vb), (-hb, vb)])
    # Fiedern: Ansatz, breiteste Stelle (t = 0,3), Spitze – je Seite drei Dreiecke
    for i in range(PN):
        if gone[i]:
            continue
        yi = PV0 + (i + 0.5) * PSTEP
        Lp = float(plen(min(1.0, yi)))
        if Lp < 0.05:
            continue
        for sd in (-1, 1):
            h0, h1 = float(phalf(0.02)), float(phalf(0.3))
            d1 = 0.3 * Lp
            P0a, P0b = (sd * 0.03, yi - h0), (sd * 0.03, yi + h0)
            P1a, P1b = (sd * d1, yi + d1 * PSLOPE - h1), (sd * d1, yi + d1 * PSLOPE + h1)
            T = (sd * Lp * 0.98, yi + Lp * 0.98 * PSLOPE)
            if sd > 0:
                face([P0a, P1a, P1b, P0b])
                face([P1a, T, P1b])
            else:
                face([P0b, P1b, P1a, P0a])
                face([P1b, T, P1a])
# Rückseite: gespiegelte Kopie (deckendes Material, einseitig: kein neues Programm)
dup = bmesh.ops.duplicate(bm, geom=front)
back = [g for g in dup['geom'] if isinstance(g, bmesh.types.BMFace)]
bmesh.ops.reverse_faces(bm, faces=back)

if trunk:
    SIDES = 10
    pts = trunk + [[trunk[-1][0], trunk[-1][1], trunk[-1][2] + 0.25, trunk[-1][3] * 0.85]]
    ringv = []
    for j, (x, y, z, rad) in enumerate(pts):
        ringv.append([bm.verts.new((x + math.cos(2 * math.pi * q / SIDES) * rad, y + math.sin(2 * math.pi * q / SIDES) * rad, z))
                      for q in range(SIDES + 1)])
    total = len(ringv) - 1
    for j in range(total):
        for q in range(SIDES):
            f = bm.faces.new((ringv[j][q], ringv[j][q + 1], ringv[j + 1][q + 1], ringv[j + 1][q]))
            for lp, (uu, vv) in zip(f.loops, ((q / SIDES, j / total), ((q + 1) / SIDES, j / total), ((q + 1) / SIDES, (j + 1) / total), (q / SIDES, (j + 1) / total))):
                lp[uvl].uv = (PAD + uu * (U0 - 2 * PAD), PAD + vv * (1 - 2 * PAD))
bmesh.ops.triangulate(bm, faces=bm.faces)
me = bpy.data.meshes.new('cards')
bm.to_mesh(me)
bm.free()
low = bpy.data.objects.new('cards', me)
sc.collection.objects.link(low)
log('Dreiecke', len(me.polygons))

# ---------- Atlas ----------
atlas = np.zeros((RES, RES, 4), dtype=np.float32)
atlas[:, :, :3] = MID
if trunk:
    # Rinde vom Original backen: nur die Röhre (Kopie ohne Wedel)
    tube = low.copy()
    tube.data = low.data.copy()
    sc.collection.objects.link(tube)
    bmt = bmesh.new()
    bmt.from_mesh(tube.data)
    ul = bmt.loops.layers.uv.active
    kill = [f for f in bmt.faces if f.loops[0][ul].uv.x > U0]
    bmesh.ops.delete(bmt, geom=kill, context='FACES')
    bmt.to_mesh(tube.data)
    bmt.free()
    mat = bpy.data.materials.new('rinde')
    mat.use_nodes = True
    tube.data.materials.clear()
    tube.data.materials.append(mat)
    tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
    bk_img = bpy.data.images.new('bk_rinde', RES, RES, alpha=True)
    bk_img.generated_color = (0.35, 0.28, 0.2, 1)
    tex.image = bk_img
    mat.node_tree.nodes.active = tex
    for s in high.material_slots:
        if not s.material:
            continue
        nt = s.material.node_tree
        p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        em = nt.nodes.new('ShaderNodeEmission')
        if p.inputs['Base Color'].links:
            nt.links.new(p.inputs['Base Color'].links[0].from_socket, em.inputs['Color'])
        nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    bpy.ops.object.select_all(action='DESELECT')
    high.select_set(True)
    tube.select_set(True)
    bpy.context.view_layer.objects.active = tube
    t0 = time.time()
    bpy.ops.object.bake(type='EMIT', use_selected_to_active=True, cage_extrusion=0.12, max_ray_distance=0.3, margin=4)
    log('backen Rinde', f'{time.time() - t0:.1f}s')
    b = np.empty(RES * RES * 4, dtype=np.float32)
    bk_img.pixels.foreach_get(b)
    b = b.reshape(RES, RES, 4)
    W0 = int(U0 * RES)
    bark = b[:, :W0, :3].copy()
    # Oben am Stamm trifft das Backen hängende Wedel (grün): diese Zeilen durch saubere Rinde von weiter unten ersetzen
    rowc = bark.mean(axis=1)
    greenish = (rowc[:, 1] > rowc[:, 0] * 1.02) & (rowc[:, 1] > rowc[:, 2] * 1.2)
    ok = np.where(~greenish)[0]
    first = int(np.argmax(greenish[int(RES * 0.1):])) + int(RES * 0.1) if greenish[int(RES * 0.1):].any() else RES
    if first < RES:
        clean = bark[int(RES * 0.08):first]
        for r0 in range(first, RES):
            bark[r0] = clean[(r0 - first) % max(1, len(clean))]
        log('Rinde: grüne Zeilen ab', round(first / RES, 2), 'ersetzt')
    atlas[:, :W0, :3] = bark
    atlas[:, :W0, 3] = 1.0
    bpy.data.objects.remove(tube, do_unlink=True)


def paint_frond(x0, x1, seed):
    """Fiederblatt in die Zelle [x0, x1) (Bildspalten) zeichnen; v = Länge (unten = Ansatz), u = quer"""
    r = np.random.default_rng(seed)
    w = x1 - x0
    yy, xx = np.mgrid[0:RES, 0:w].astype(np.float32)
    v = yy / (RES - 1)
    u = (xx + 0.5) / w * 2 - 1
    d = np.abs(u)
    N, v0, v1, slope, pw, step = PN, PV0, PV1, PSLOPE, PW, PSTEP
    alpha = np.zeros_like(v)
    shade = np.zeros_like(v)
    along = np.zeros_like(v)
    pid = np.full(v.shape, -1, dtype=np.int32)
    base = (v - d * slope - v0) / step
    for off in (-1, 0, 1):
        i = np.floor(base).astype(np.int32) + off
        ok = (i >= 0) & (i < N)
        yi = v0 + (i + 0.5) * step
        Lp = plen(np.clip(yi, 0, 1))
        t = d / np.maximum(Lp, 1e-3)
        yc = yi + d * slope
        half = step * pw * np.clip(1 - t, 0, 1) ** 0.55 * (0.4 + 0.6 * np.minimum(1, t * 6 + 0.2))
        if MODE == 'farn':
            half = half * (0.78 + 0.22 * np.abs(np.sin(t * 9.0 + i)))
        dist = np.abs(v - yc)
        hit = ok & (t < 1) & (dist < half)
        alpha = np.where(hit, 1.0, alpha)
        shade = np.where(hit, dist / np.maximum(half, 1e-4), shade)
        along = np.where(hit, t, along)
        pid = np.where(hit, i, pid)
    rach = (d < 0.035 * (1 - v * 0.7)) & (v < v1)
    alpha = np.where(rach, 1.0, alpha)
    gone = r.random(N + 2) < (0.04 if MODE == 'farn' else 0.08)
    pc = np.clip(pid, 0, N + 1)
    alpha = np.where((pid >= 0) & gone[pc] & (along > 0.25) & ~rach, 0.0, alpha)
    tint = 1 + (r.random(N + 2) - 0.5) * 0.16
    col = DARK[None, None, :] * (1 - along[..., None]) + LIGHT[None, None, :] * along[..., None] ** 1.3
    col = col * 0.55 + MID[None, None, :] * 0.45
    col = col * np.where(pid >= 0, tint[pc], 1.0)[..., None]
    col = col * (1 - 0.18 * (shade < 0.18)[..., None]) * (0.92 + 0.08 * shade[..., None])
    col = col * (0.82 + 0.18 * v[..., None])
    rc = DARK * 0.85 if MODE == 'farn' else DARK * 1.1 + np.array([0.05, 0.035, 0.0], dtype=np.float32)
    col = np.where(rach[..., None], rc[None, None, :], col)
    if MODE == 'palme':
        brown = np.array([0.42, 0.33, 0.16], dtype=np.float32)
        tip = np.clip((along - 0.82) / 0.18, 0, 1) * (r.random(N + 2)[pc] < 0.3)
        col = col * (1 - tip[..., None]) + brown * tip[..., None]
    out = np.empty((RES, w, 4), dtype=np.float32)
    out[..., :3] = np.where(alpha[..., None] > 0, col, MID[None, None, :])
    out[..., 3] = alpha
    return out


for vi in range(VARIANTS):
    x0 = int((U0 + vi * cw) * RES)
    x1 = int((U0 + (vi + 1) * cw) * RES)
    atlas[:, x0:x1] = paint_frond(x0, x1, 100 + vi)
cov = float((atlas[:, :, 3] > 0.5).mean())
atlas[:, :, 3] = 1.0          # deckend: Alpha wird nicht gebraucht (Form steckt in der Geometrie)
img = bpy.data.images.new('blatt_c', RES, RES, alpha=True)
img.pixels.foreach_set(np.clip(atlas, 0, 1).ravel())
img.alpha_mode = 'STRAIGHT'
log('Deckung Atlas', round(cov, 3))

# ---------- Endmaterial (Farbe mit Alpha, MASK), Export ----------
mat = bpy.data.materials.new('blatt')
mat.use_nodes = True
nt = mat.node_tree
for nd in list(nt.nodes):
    nt.nodes.remove(nd)
out = nt.nodes.new('ShaderNodeOutputMaterial')
p = nt.nodes.new('ShaderNodeBsdfPrincipled')
nt.links.new(p.outputs['BSDF'], out.inputs['Surface'])
ta = nt.nodes.new('ShaderNodeTexImage')
ta.image = img
nt.links.new(ta.outputs['Color'], p.inputs['Base Color'])
p.inputs['Roughness'].default_value = 0.82
p.inputs['Metallic'].default_value = 0.0
mat.use_backface_culling = True
low.data.materials.clear()
low.data.materials.append(mat)
for f in low.data.polygons:
    f.use_smooth = True
bpy.data.objects.remove(high, do_unlink=True)
bpy.ops.object.select_all(action='DESELECT')
low.select_set(True)
bpy.context.view_layer.objects.active = low
bb = [low.matrix_world @ Vector(c) for c in low.bound_box]
dims = [round(max(v[i] for v in bb) - min(v[i] for v in bb), 3) for i in range(3)]
log('Maße (x, y, z)', dims, 'Drehpunkt-Höhe', round(min(v.z for v in bb), 3))
keys = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
want = dict(filepath=DST, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
            export_image_format='WEBP', export_image_quality=86, export_texcoords=True, export_normals=True, export_tangents=False,
            export_materials='EXPORT', export_animations=False, export_skins=False, export_morph=False, export_lights=False, export_cameras=False,
            export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6, export_draco_position_quantization=14,
            export_draco_normal_quantization=10, export_draco_texcoord_quantization=12, export_extras=False)
bpy.ops.export_scene.gltf(**{k2: v for k2, v in want.items() if k2 in keys})
img.filepath_raw = os.path.join(QA, os.path.splitext(os.path.basename(DST))[0] + '_karten.png')
img.file_format = 'PNG'
img.save()
log('fertig', DST, os.path.getsize(DST) // 1024, 'KB')
