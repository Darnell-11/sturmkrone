# Patch 4.94B – Bausteine der Meshy → Blender → Sturmkrone-Pipeline.
#
# Ein Meshy-Modell zeigt die schlüsselgrüne Puppe der Grundfigur (tools/blender/hero/mannequin.py) mit EINEM Kleidungsstück, einer Frisur
# oder einem Hut. Diese Bibliothek
#   1. lädt das Rohmodell und dreht es in die Lage der Grundfigur (sie schaut in Blender nach +Y),
#   2. erkennt die Puppe über ihre Farbe (Schlüsselgrün) – je Eckpunkt,
#   3. richtet das Modell über die sichtbaren Puppen-Teile auf die Grundfigur aus (Marken: Fußsohle, Schritt, Achsel, Handgelenk,
#      Fingerspitze, Kinn, Scheitel – abschnittsweise wie `mapper` in entities/character/gear/glbGear.ts),
#   4. löst die Puppe heraus, schiebt das Kleidungsstück garantiert vor die Haut (Abstand je Lage) und
#   5. schreibt die Texturen in das Zwei-Karten-Format des Spiels (A: Farbe + Färbemaske, B: Relief XY + Rauheit + Metall).
#
# Reines bpy/numpy (läuft im verbundenen Blender über den MCP-Server und headless).
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

ROOT = r'C:\Users\asuns\Downloads\Stormnights\sturmkrone'
WORK = os.path.join(ROOT, 'qa_tmp', 'hero494')
SCENE = 'SK_494B'


def scene():
    sc = bpy.data.scenes.get(SCENE)
    win = bpy.context.window
    if sc is None:
        # headless (blender --background) gibt es kein Fenster: die Startszene wird zur Arbeitsszene
        if win is None:
            sc = bpy.context.scene; sc.name = SCENE
        else:
            sc = bpy.data.scenes.new(SCENE)
    if win is not None and win.scene is not sc:
        win.scene = sc
    return sc


def show(ob, on=True):
    """Sichtbarkeit ohne Fehler, auch wenn das Objekt in keiner Ansichtsebene liegt."""
    try:
        ob.hide_set(not on)
    except RuntimeError:
        pass
    ob.hide_render = not on
    ob.hide_viewport = not on


def remove(name):
    o = bpy.data.objects.get(name)
    if o:
        bpy.data.objects.remove(o, do_unlink=True)


# ---------- Rohmodell ----------

def load_raw(path, name):
    """Meshy-GLB laden (ein Netz), um 180° in die Lage der Grundfigur drehen, Drehung anwenden. Gibt das Objekt zurück."""
    sc = scene()
    remove(name)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH' and len(o.data.vertices) > 60]
    ob = max(meshes, key=lambda o: len(o.data.vertices))
    # Weltlage einbacken (gerigte Dateien tragen 0,01 am Skelett), dann drehen
    mw = ob.matrix_world.copy()
    me = ob.data
    for o in new:
        if o is not ob:
            bpy.data.objects.remove(o, do_unlink=True)
    ob.parent = None
    for m in list(ob.modifiers):
        ob.modifiers.remove(m)
    ob.vertex_groups.clear()
    me.transform(Matrix.Rotation(math.pi, 4, 'Z') @ mw)
    ob.matrix_world = Matrix.Identity(4)
    ob.name = name
    me.update()
    return ob


def image_array(img, size=1024):
    """Bild als numpy-Feld (h, w, 4), auf `size` verkleinert (Kopie – das Original bleibt)."""
    cp = img.copy()
    if cp.size[0] != size:
        cp.scale(size, size)
    a = np.empty(size * size * 4, dtype=np.float32)
    cp.pixels.foreach_get(a)
    bpy.data.images.remove(cp)
    return a.reshape(size, size, 4)


def base_color_image(ob):
    mat = ob.data.materials[0]
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    link = bsdf.inputs['Base Color'].links[0]
    node = link.from_node
    while node.type != 'TEX_IMAGE':
        node = next(i.links[0].from_node for i in node.inputs if i.links)
    return node.image


def rgb_to_hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = np.max(rgb, axis=-1); mn = np.min(rgb, axis=-1); d = mx - mn
    h = np.zeros_like(mx)
    m = d > 1e-6
    rc = np.where(m, (mx - r) / np.where(m, d, 1), 0); gc = np.where(m, (mx - g) / np.where(m, d, 1), 0); bc = np.where(m, (mx - b) / np.where(m, d, 1), 0)
    h = np.where(mx == r, bc - gc, np.where(mx == g, 2.0 + rc - bc, 4.0 + gc - rc))
    h = (h / 6.0) % 1.0
    h = np.where(m, h, 0)
    s = np.where(mx > 1e-6, d / np.where(mx > 1e-6, mx, 1), 0)
    return h, s, mx


def green_mask_image(arr):
    """Schlüsselgrün je Bildpunkt (0/1): Farbton um Grün, satt genug. Die Texturen liegen in sRGB vor (Blender liefert linear)."""
    h, s, v = rgb_to_hsv(arr[..., :3])
    return ((h > 0.22) & (h < 0.46) & (s > 0.28) & (v > 0.04)).astype(np.float32)


def sample_uv(arr, uv):
    """Nächster Bildpunkt je UV (n, 2) → Werte (n, k)."""
    h, w = arr.shape[:2]
    x = np.clip((uv[:, 0] % 1.0) * w, 0, w - 1).astype(np.int32)
    y = np.clip((uv[:, 1] % 1.0) * h, 0, h - 1).astype(np.int32)
    return arr[y, x]


def loop_data(ob):
    me = ob.data
    n = len(me.loops)
    uv = np.empty(n * 2, dtype=np.float32); me.uv_layers[0].data.foreach_get('uv', uv)
    vi = np.empty(n, dtype=np.int32); me.loops.foreach_get('vertex_index', vi)
    return uv.reshape(n, 2), vi


def vertex_green(ob, arr=None):
    """Anteil Schlüsselgrün je Eckpunkt (0 … 1), gemittelt über seine Ecken."""
    if arr is None:
        arr = image_array(base_color_image(ob))
    gm = green_mask_image(arr)
    uv, vi = loop_data(ob)
    g = sample_uv(gm[..., None], uv)[:, 0]
    nv = len(ob.data.vertices)
    acc = np.zeros(nv); cnt = np.zeros(nv)
    np.add.at(acc, vi, g); np.add.at(cnt, vi, 1)
    return acc / np.maximum(cnt, 1)


def coords(ob):
    n = len(ob.data.vertices)
    a = np.empty(n * 3, dtype=np.float64)
    ob.data.vertices.foreach_get('co', a)
    return a.reshape(n, 3)


def set_coords(ob, a):
    ob.data.vertices.foreach_set('co', np.asarray(a, dtype=np.float64).reshape(-1))
    ob.data.update()


# ---------- Grundfigur ----------

class Base:
    """Grundfigur (nur Haut): Netze, Skelett-Gelenke und Hüllen für Abstandsmessungen."""

    def __init__(self, gender='male'):
        self.gender = gender
        self.arm = bpy.data.objects[f'SK_Arm_{gender}']
        self.body = bpy.data.objects[f'SK_Body_{gender}_skin']
        self.face = bpy.data.objects[f'SK_Face_{gender}_skin']
        self.J = {b.name: (self.arm.matrix_world @ b.head_local).copy() for b in self.arm.data.bones}
        deps = bpy.context.evaluated_depsgraph_get()
        self.bvh_body = BVHTree.FromObject(self.body, deps)
        self.bvh_face = BVHTree.FromObject(self.face, deps)
        cb = coords(self.body); cf = coords(self.face)
        self.cb = cb; self.cf = cf
        self.tip_x = float(np.max(np.abs(cb[:, 0])))
        self.top_z = float(max(cb[:, 2].max(), cf[:, 2].max()))
        self.sole_z = float(cb[:, 2].min())

    def nearest(self, p):
        """Nächster Punkt auf Haut oder Kopf: (Ort, Normale, Abstand)."""
        a = self.bvh_body.find_nearest(p)
        b = self.bvh_face.find_nearest(p)
        if b[0] is not None and (a[0] is None or b[3] < a[3]):
            return b[0], b[1], b[3]
        return a[0], a[1], a[3]

    def signed(self, p):
        """Abstand zur Haut mit Vorzeichen (negativ = innen)."""
        loc, nor, d = self.nearest(p)
        if loc is None:
            return 9.0, None, None
        s = (Vector(p) - loc).dot(nor)
        return (d if s >= 0 else -d), loc, nor


# ---------- Registrierung: Puppe im Modell → Grundfigur ----------

def kernel_field(src, disp, query, sigma, eps=0.6, chunk=2000):
    """Geglättetes Verschiebungsfeld (Nadaraya-Watson): gewichtetes Mittel der Verschiebungen `disp` an `src` für die Punkte `query`.
    Fern von allen Stützpunkten klingt das Feld ab (eps = Gewicht der Null-Verschiebung)."""
    out = np.zeros_like(query)
    inv = 1.0 / (2.0 * sigma * sigma)
    for i in range(0, len(query), chunk):
        q = query[i:i + chunk]
        d2 = ((q[:, None, :] - src[None, :, :]) ** 2).sum(-1)
        w = np.exp(-d2 * inv)
        out[i:i + chunk] = (w @ disp) / (w.sum(1, keepdims=True) + eps)
    return out


def coarse_align(P, G, B, head_only=False, zrange=None):
    """Grobe Lage: einheitlicher Maßstab über die Körpergröße der Puppe, Mitte über die Hände bzw. den Kopf.
    `zrange` = (unten, oben) in Metern, wenn das Modell nur einen Ausschnitt der Figur zeigt (Hose: Sohle bis Bildoberkante)."""
    Q = P.copy()
    Gi = np.where(G)[0]
    if zrange is not None:
        z0, z1 = zrange
        s = (z1 - z0) / (Q[:, 2].max() - Q[:, 2].min())
        Q *= s
        Q[:, 2] += z0 - Q[:, 2].min()
        Q[:, 0] -= (Q[:, 0].min() + Q[:, 0].max()) / 2
        # Tiefe: Mitte der Puppe im Modell auf die Mitte der Grundfigur im selben Höhenbereich
        g = Q[Gi] if len(Gi) > 50 else Q
        bb = B.cb[(B.cb[:, 2] > z0) & (B.cb[:, 2] < z1) & (np.abs(B.cb[:, 0]) < 0.3)]
        # über die Füße (unterste 12 cm), wenn sie sichtbar sind – sonst über alles
        lo = g[g[:, 2] < z0 + 0.12]; blo = bb[bb[:, 2] < z0 + 0.12]
        if len(lo) > 30 and len(blo) > 30:
            Q[:, 1] += (blo[:, 1].max() + blo[:, 1].min()) / 2 - (lo[:, 1].max() + lo[:, 1].min()) / 2
        else:
            Q[:, 1] += bb[:, 1].mean() - g[:, 1].mean()
        return Q, s
    if head_only:
        # nur Kopf und Hals im Modell: Maßstab über die Kopfbreite an den Ohren, Lage über die Kopfmitte
        gz = Q[Gi]
        w_src = gz[:, 0].max() - gz[:, 0].min()
        hb = np.vstack([B.cb[B.cb[:, 2] > 1.5], B.cf])
        w_dst = hb[:, 0].max() - hb[:, 0].min()
        s = w_dst / w_src
        Q *= s
        gz = Q[Gi]
        # Kopfmitte: Mitte der Ohren (x), Mitte vorn/hinten (y); Höhe: Kinn (tiefster Punkt der vorderen Gesichtshälfte)
        Q[:, 0] += (hb[:, 0].max() + hb[:, 0].min()) / 2 - (gz[:, 0].max() + gz[:, 0].min()) / 2
        front_s = gz[gz[:, 1] > np.percentile(gz[:, 1], 70)]
        front_d = B.cf[B.cf[:, 1] > np.percentile(B.cf[:, 1], 70)]
        Q[:, 2] += front_d[:, 2].min() - front_s[:, 2].min()
        Q[:, 1] += front_d[:, 1].max() - front_s[:, 1].max()
        return Q, s
    s = (B.top_z - B.sole_z) / (Q[:, 2].max() - Q[:, 2].min())
    Q *= s
    Q[:, 2] += B.sole_z - Q[:, 2].min()
    g = Q[Gi]
    Q[:, 0] -= (g[:, 0].min() + g[:, 0].max()) / 2
    # Tiefe: Mitte des Kopfs (über 1,52 m) bzw. der ganzen Puppe
    hs = g[g[:, 2] > 1.52]
    hb = np.vstack([B.cb[B.cb[:, 2] > 1.52], B.cf])
    if len(hs) > 30:
        Q[:, 1] += (hb[:, 1].max() + hb[:, 1].min()) / 2 - (hs[:, 1].max() + hs[:, 1].min()) / 2
    else:
        Q[:, 1] += B.cb[:, 1].mean() - g[:, 1].mean()
    return Q, s


def arm_remap(Q, G, B, sh=0.147):
    """Armlänge angleichen: Schulter bleibt, die Fingerspitze der Puppe wandert auf die der Grundfigur (linear dazwischen), je Seite."""
    out = Q.copy()
    g = Q[G]
    for sgn in (-1.0, 1.0):
        tip = np.max(g[:, 0] * sgn)
        if tip < 0.5:
            continue
        k = (B.tip_x - sh) / (tip - sh)
        m = (Q[:, 0] * sgn > sh) & (Q[:, 2] > 1.1)
        out[m, 0] = sgn * (sh + (Q[m, 0] * sgn - sh) * k)
    return out


def nicp(Q, G, B, iters=6, sig0=0.10, sig1=0.035, max_step=0.06, log=None):
    """Nichtstarre Registrierung: die grünen Punkte (Puppe) wandern auf die Haut der Grundfigur, das Feld wird geglättet und nimmt alle
    Punkte (auch die Kleidung) mit. Gibt die neuen Lagen zurück."""
    out = Q.copy()
    Gi = np.where(G)[0]
    for it in range(iters):
        t = it / max(1, iters - 1)
        sigma = sig0 + (sig1 - sig0) * t
        src = out[Gi]
        disp = np.zeros_like(src)
        dist = np.zeros(len(src))
        for k, p in enumerate(src):
            loc, nor, d = B.nearest(Vector(p))
            if loc is None:
                continue
            v = np.array(loc) - p
            n = np.linalg.norm(v)
            if n > max_step:
                v *= max_step / n
            disp[k] = v; dist[k] = d
        if log is not None:
            log.append((it, float(np.median(dist)), float(np.percentile(dist, 95))))
        # Ausreißer (falsche Zuordnung quer durch den Körper) dämpfen
        field = kernel_field(src, disp, out, sigma)
        out = out + field
    return out


def green_error(Q, G, B):
    src = Q[G]
    d = np.array([B.nearest(Vector(p))[2] for p in src])
    return float(np.median(d)), float(np.percentile(d, 95)), float(d.max())


# ---------- Herauslösen und Passform ----------

def weld_map(ob, tol=1e-5):
    """Punkte gleicher Lage (UV-Nähte) zusammenfassen: Kennung je Eckpunkt."""
    P = coords(ob)
    key = np.round(P / tol).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    return inv.reshape(-1)


def face_green(ob, arr=None, size=2048):
    """Schlüsselgrün je Fläche: Anteil grüner Proben (Mitte und drei Punkte zwischen Mitte und Ecken) in der Grundfarbe."""
    if arr is None:
        arr = image_array(base_color_image(ob), size)
    gm = green_mask_image(arr)[..., None]
    me = ob.data
    uv, vi = loop_data(ob)
    nf = len(me.polygons)
    ls = np.empty(nf, dtype=np.int32); me.polygons.foreach_get('loop_start', ls)
    lt = np.empty(nf, dtype=np.int32); me.polygons.foreach_get('loop_total', lt)
    out = np.zeros(nf)
    tri = lt == 3
    a = uv[ls[tri]]; b = uv[ls[tri] + 1]; c = uv[ls[tri] + 2]
    cen = (a + b + c) / 3.0
    acc = sample_uv(gm, cen)[:, 0]
    for q in (a, b, c):
        acc = acc + sample_uv(gm, cen * 0.5 + q * 0.5)[:, 0]
    out[tri] = acc / 4.0
    return out


def strip_mannequin(ob, g, thr=0.5, grow=0):
    """Flächen der Puppe löschen (Schlüsselgrün). `grow` = so viele Punktringe zusätzlich wegnehmen (grüne Säume)."""
    fg = face_green(ob)
    me = ob.data
    nv = len(me.vertices)
    bad = g > thr
    w = weld_map(ob)
    # Naht-Zwillinge gemeinsam behandeln
    acc = np.zeros(w.max() + 1); np.maximum.at(acc, w, bad.astype(np.float64))
    bad = acc[w] > 0.5
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    for _ in range(grow):
        nb = bad.copy()
        for e in bm.edges:
            a, b = e.verts[0].index, e.verts[1].index
            if bad[a] or bad[b]:
                nb[a] = True; nb[b] = True
        acc = np.zeros(w.max() + 1); np.maximum.at(acc, w, nb.astype(np.float64))
        bad = acc[w] > 0.5
    bm.faces.ensure_lookup_table()
    # eine Fläche gehört zur Puppe, wenn zwei ihrer Ecken grün sind ODER ihr Inneres überwiegend grün ist (grüne Flächen zwischen
    # Kleidungs-Ecken blieben sonst als grüne Flecken am Stück hängen)
    kill = [f for f in bm.faces if sum(1 for v in f.verts if bad[v.index]) >= 2 or fg[f.index] >= 0.5]
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(me); bm.free(); me.update()
    return len(me.polygons)


def drop_small_parts(ob, min_verts=40):
    """Kleine lose Fetzen entfernen (Reste an den Rändern der Puppe)."""
    me = ob.data
    w = weld_map(ob)
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    n = w.max() + 1
    parent = np.arange(n)

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]; a = parent[a]
        return a
    for e in bm.edges:
        a, b = find(w[e.verts[0].index]), find(w[e.verts[1].index])
        if a != b:
            parent[b] = a
    root = np.array([find(w[v.index]) for v in bm.verts])
    cnt = np.bincount(root, minlength=n)
    kill = [v for v in bm.verts if cnt[root[v.index]] < min_verts]
    bmesh.ops.delete(bm, geom=kill, context='VERTS')
    bm.to_mesh(me); bm.free(); me.update()
    return len(me.vertices)


def _hemi_dirs(n=14):
    """Richtungen auf der Halbkugel z ≥ 0, gleichmäßig verteilt (Fibonacci)."""
    out = []
    ga = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        z = (i + 0.5) / n
        r = math.sqrt(max(0.0, 1.0 - z * z))
        out.append((r * math.cos(i * ga), r * math.sin(i * ga), z))
    return out


def drop_lining(ob, B, thick=0.03, rays=14, margin=0.06, reach=1.5):
    """Innenfutter entfernen. Meshy liefert Stoff als dünnen geschlossenen Körper: Außenseite und Futter liegen Rücken an Rücken. Im Spiel
    zeichnet das Material ohnehin beide Seiten – das Futter kostet also nur Dreiecke und schlägt nach dem Vereinfachen als dunkler Fleck durch
    die Außenseite (Gehrock-Schöße). Von jedem Flächenpaar Rücken an Rücken (Gegenfläche innerhalb `thick` HINTER der Fläche) fällt die
    verdecktere Seite weg: Offenheit = Anteil freier Strahlen in der Halbkugel um die Normale (gegen Kleidung und Haut); bei Gleichstand
    (frei hängender Umhang) verliert die Seite, die zur Haut schaut. Rückgabe: (entfernte Flächen, Flächen vorher)."""
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); bm.normal_update()
    tree = BVHTree.FromBMesh(bm)
    nf = len(bm.faces)
    C = [f.calc_center_median() for f in bm.faces]
    N = [f.normal.copy() for f in bm.faces]
    dirs = _hemi_dirs(rays)
    cache = {}

    def score(i):
        s = cache.get(i)
        if s is not None:
            return s
        n = N[i]
        t = n.orthogonal().normalized(); b = n.cross(t)
        o = C[i] + n * 0.0012
        free = 0
        for (x, y, z) in dirs:
            v = t * x + b * y + n * z
            if tree.ray_cast(o, v, reach)[0] is not None:
                continue
            if B.bvh_body.ray_cast(o, v, reach)[0] is not None:
                continue
            if B.bvh_face.ray_cast(o, v, reach)[0] is not None:
                continue
            free += 1
        s = free / len(dirs)
        sd, loc, nor = B.signed(C[i])
        if loc is not None:
            d = C[i] - loc
            d = d.normalized() * (1.0 if sd >= 0 else -1.0) if d.length > 1e-5 else nor
            s += 0.1 * n.dot(d)
        cache[i] = s
        return s

    kill = []
    for i in range(nf):
        n = N[i]
        if n.length < 0.5:
            continue
        loc, nor, j, dist = tree.ray_cast(C[i] - n * 0.0006, -n, thick)
        if loc is None or j == i or nor.dot(n) > -0.35:
            continue
        if score(i) + margin < score(j):
            kill.append(bm.faces[i])
    n_kill = len(kill)
    if kill:
        bmesh.ops.delete(bm, geom=kill, context='FACES')
        loose = [v for v in bm.verts if not v.link_faces]
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
        bm.to_mesh(me)
    bm.free(); me.update()
    return n_kill, nf


FILL_ATTR = 'sk_fill'


def _inside_uv(src, uvl, k=0.3):
    """UV-Punkt knapp IN der Fläche der Ecke `src` (zur Flächenmitte gerückt): dort liegt sicher ein gemalter Bildpunkt."""
    g = src.face
    cu = sum(l[uvl].uv.x for l in g.loops) / len(g.loops)
    cv = sum(l[uvl].uv.y for l in g.loops) / len(g.loops)
    u = src[uvl].uv
    return (u.x * (1.0 - k) + cu * k, u.y * (1.0 - k) + cv * k)


def fill_small_holes(ob, sides=12, max_len=0.14):
    """Kleine Löcher schließen. Nach dem Herauslösen der Puppe und dem Entfernen des Innenfutters bleiben in der Außenseite kleine Löcher
    stehen (einzelne Flächen, die als Futter galten) – im Spiel sieht man dort durch den Stoff (helle oder dunkle Punkte auf Umhang, Mantel,
    Stiefel). Gefüllt werden nur einfache geschlossene Randschleifen mit höchstens `sides` Kanten und `max_len` m Umfang: Ärmel, Kragen,
    Stiefelschäfte und Säume bleiben offen. Die neuen Dreiecke tragen das Flächen-Merkmal `sk_fill` und einen einzigen UV-Punkt aus der
    Nachbarfläche (sie nehmen deren Farbe an und belegen keine Kartenfläche; `settle_fill` setzt den Punkt nach dem Neupacken endgültig).
    Rückgabe: (gefüllte Löcher, neue Dreiecke)."""
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me)
    uvl = bm.loops.layers.uv.active
    fl = bm.faces.layers.int.get(FILL_ATTR) or bm.faces.layers.int.new(FILL_ATTR)
    bnd = [e for e in bm.edges if e.is_boundary]
    left = set(bnd)
    good = []; holes = 0
    while left:
        e0 = left.pop()
        chain = [e0]; start = e0.verts[0]; v = e0.verts[1]; cur = e0; closed = False
        while True:
            nxt = [e for e in v.link_edges if e.is_boundary and e is not cur]
            if len(nxt) != 1:
                break                       # Verzweigung oder offenes Ende: keine einfache Schleife
            cur = nxt[0]
            if cur is e0:
                closed = True; break
            if cur not in left:
                break
            left.discard(cur); chain.append(cur)
            v = cur.other_vert(v)
            if len(chain) > sides:
                break
        if not closed or len(chain) < 3 or len(chain) > sides:
            continue
        # auch der Startpunkt darf nur zwei Randkanten haben
        if sum(1 for e in start.link_edges if e.is_boundary) != 2:
            continue
        if sum(e.calc_length() for e in chain) > max_len:
            continue
        good.extend(chain); holes += 1
    made = 0
    if good:
        res = bmesh.ops.holes_fill(bm, edges=good, sides=sides)
        for f in res['faces']:
            f[fl] = 1; f.smooth = True
        ngon = [f for f in bm.faces if f[fl] == 1 and len(f.verts) > 3]
        if ngon:
            bmesh.ops.triangulate(bm, faces=ngon)
        bm.normal_update()
        for f in bm.faces:
            if f[fl] != 1:
                continue
            made += 1
            # Drehsinn wie die Nachbarn (Mittel ihrer Normalen)
            acc = Vector((0.0, 0.0, 0.0)); src = None
            for l in f.loops:
                for ll in l.vert.link_loops:
                    g = ll.face
                    if g[fl] == 0:
                        acc += g.normal * g.calc_area()
                        if src is None:
                            src = ll
            if acc.length > 1e-12 and f.normal.dot(acc) < 0:
                f.normal_flip()
            if src is not None and uvl is not None:
                p = _inside_uv(src, uvl)
                for l in f.loops:
                    l[uvl].uv = p
        bm.to_mesh(me)
    bm.free(); me.update()
    return holes, made


def fill_mask(ob):
    """Je Dreieck (loop_triangles): gehört es zu einem geschlossenen Loch (`fill_small_holes`)?"""
    me = ob.data
    me.calc_loop_triangles()
    nt = len(me.loop_triangles)
    a = me.attributes.get(FILL_ATTR)
    if a is None or a.domain != 'FACE' or nt == 0:
        return np.zeros(nt, dtype=bool)
    pv = np.zeros(len(me.polygons), dtype=np.int32); a.data.foreach_get('value', pv)
    pi = np.empty(nt, dtype=np.int32); me.loop_triangles.foreach_get('polygon_index', pi)
    return pv[pi] > 0


def settle_fill(ob):
    """Nach dem Neupacken der UV-Inseln: jedes Füll-Dreieck bekommt EINEN UV-Punkt knapp in der nächsten gemalten Nachbarfläche (die Packung
    legt Inseln ohne Fläche irgendwohin). Danach fällt das Merkmal weg. Rückgabe: Zahl der Füll-Dreiecke."""
    me = ob.data
    if me.attributes.get(FILL_ATTR) is None:
        return 0
    bm = bmesh.new(); bm.from_mesh(me)
    uvl = bm.loops.layers.uv.active
    fl = bm.faces.layers.int.get(FILL_ATTR)
    n = 0
    if fl is not None and uvl is not None:
        todo = [f for f in bm.faces if f[fl] == 1]
        n = len(todo)
        done = {}
        # zuerst alle mit gemalter Nachbarfläche an einer Ecke, dann von dort nach innen
        for _ in range(8):
            rest = []
            for f in todo:
                src = None
                for l in f.loops:
                    for ll in l.vert.link_loops:
                        if ll.face[fl] == 0:
                            src = ll; break
                    if src is not None:
                        break
                if src is not None:
                    done[f] = _inside_uv(src, uvl)
                    continue
                p = None
                for l in f.loops:
                    for ll in l.vert.link_loops:
                        if ll.face in done:
                            p = done[ll.face]; break
                    if p is not None:
                        break
                if p is not None:
                    done[f] = p
                else:
                    rest.append(f)
            todo = rest
            if not todo:
                break
        for f, p in done.items():
            for l in f.loops:
                l[uvl].uv = p
        bm.faces.layers.int.remove(fl)
        bm.to_mesh(me)
    bm.free(); me.update()
    a = me.attributes.get(FILL_ATTR)
    if a is not None:
        me.attributes.remove(a)
    return n


def split_legs(ob, z_cut=0.79, gap=0.0015):
    """Beine trennen (4.94B-Prüfstand): Meshy legt die Hosen- und Stiefelbeine aneinander und verschweißt sie an Knie, Wade und Sohle – im Spiel
    reißt bei breitem Stand oder im Sprint eine Haut zwischen den Beinen auf (heller Fleck im Schritt, Steg zwischen den Stiefeln).
    Unter `z_cut` (m, knapp unter dem Schritt) gehört jede Fläche zur Seite ihrer Mitte; die Kanten zwischen einer linken und einer rechten
    Fläche werden aufgetrennt (kein Loch: jede Fläche behält alle Ecken, die Ecken an der Naht gibt es danach zweimal) und jeder Punkt rückt
    auf die Seite seiner Flächen (mindestens `gap` m von der Mitte) – dort, wo sich die Beine berührten, liegt danach je Bein eine flache
    Innenwand. Im Spiel nimmt jeder Punkt unter dem Schritt nur Gewichte seiner Seite (glbGear.fitToBody mit `split`).
    Rückgabe: (aufgetrennte Kanten, verschobene Punkte, verbleibende Brücken)."""
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me)
    below = lambda f: f.calc_center_median().z < z_cut
    fside = {f: (1 if f.calc_center_median().x >= 0 else -1) for f in bm.faces if below(f)}
    cut = [e for e in bm.edges if len(e.link_faces) == 2 and all(g in fside for g in e.link_faces)
           and fside[e.link_faces[0]] != fside[e.link_faces[1]]]
    if cut:
        bmesh.ops.split_edges(bm, edges=cut)
    # Punkte, an denen linke und rechte Flächen nur über die Ecke hängen (Fächer ohne gemeinsame Kante): je Seite eine eigene Ecke
    for v in list(bm.verts):
        fs = [f for f in v.link_faces if f in fside]
        if len(fs) != len(v.link_faces) or len({fside[f] for f in fs}) < 2:
            continue
        pos = sum(1 for f in fs if fside[f] > 0)
        minor = -1 if pos * 2 >= len(fs) else 1
        nv = None
        for f in fs:
            if fside[f] != minor:
                continue
            c = bmesh.utils.face_vert_separate(f, v)
            if nv is None:
                nv = c
            elif c is not nv and c is not v:
                # gleiche Seite: wieder zu einer Ecke zusammenführen
                bmesh.utils.vert_splice(c, nv)
    # Punkte, deren Flächen alle unter dem Schnitt und auf einer Seite liegen, rücken auf diese Seite
    moved = 0
    for v in bm.verts:
        fs = v.link_faces
        if not fs or not all(below(f) for f in fs):
            continue
        s = {1 if f.calc_center_median().x >= 0 else -1 for f in fs}
        if len(s) != 1:
            continue
        s = s.pop()
        if v.co.x * s < gap:
            v.co.x = s * gap; moved += 1
    bm.normal_update()
    side = lambda v: 1 if v.co.x > 0 else -1
    left = sum(1 for f in bm.faces if below(f) and len({side(v) for v in f.verts}) > 1)
    bm.to_mesh(me); bm.free(); me.update()
    return len(cut), moved, left


def smooth_cut(ob, z_cut=0.79, iters=8, pull=0.5, gap=0.0015):
    """4.9.4b: die Schnittkante zwischen den Beinen (split_legs) folgt den Dreieckskanten und steht im Spiel als Sägezahn-Umriss innen am
    Oberschenkel (weite Pluderhosen). Jede offene Kante unter `z_cut` wird entlang ihres Saums geglättet (Laplace über die beiden Saum-Nachbarn,
    `iters` Schritte mit Anteil `pull`): die Zacken werden eine ruhige Linie, die Punkte bleiben auf ihrer Seite (mindestens `gap` von der Mitte).
    Rückgabe: geglättete Saum-Punkte."""
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me)
    # nur die Naht an der Mitte (Säume an Knöchel und Stulpe liegen weiter außen und bleiben, wie sie sind)
    rim = [v for v in bm.verts if v.is_boundary and v.co.z < z_cut and abs(v.co.x) < 0.02]
    nbs = {}
    for v in rim:
        nb = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
        if len(nb) == 2:
            nbs[v] = nb
    for _ in range(iters):
        new = {v: v.co * (1 - pull) + (nb[0].co + nb[1].co) * (0.5 * pull) for v, nb in nbs.items()}
        for v, co in new.items():
            s = 1 if v.co.x >= 0 else -1
            v.co = co
            if v.co.x * s < gap:
                v.co.x = s * gap
    bm.normal_update()
    bm.to_mesh(me); bm.free(); me.update()
    return len(nbs)


def fold_count(ob, limit=-0.2):
    """Kennzahl nach dem Vereinfachen: Flächen, deren Normale gegen das Mittel ihrer Nachbarn steht (umgeklappte Dreiecke zeigen im Spiel als
    dunkle Zacken)."""
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.normal_update()
    c = 0
    for f in bm.faces:
        acc = Vector((0.0, 0.0, 0.0))
        for e in f.edges:
            for g in e.link_faces:
                if g is not f:
                    acc += g.normal * g.calc_area()
        if acc.length > 1e-9 and f.normal.dot(acc.normalized()) < limit:
            c += 1
    bm.free()
    return c


def drop_face_blobs(ob, B):
    """Frisur: lose Teile vor dem Untergesicht entfernen. Meshy modelliert dort gelegentlich einen Bart-Klotz mit, der im Spiel wie eine Maske
    vor Mund und Kinn sitzt (Kapitäns-Zopf). Betroffen sind nur zusammenhängende Teile, die ganz zwischen Kinn und Nasenspitze liegen, vorn
    und mittig – Strähnen, die von der Stirn herabhängen, bleiben."""
    cf = B.cf
    tip = cf[np.argmax(cf[:, 1])]
    mid = cf[(np.abs(cf[:, 0]) < 0.02) & (cf[:, 1] > tip[1] - 0.07)]
    chin = float(mid[:, 2].min()) if len(mid) else float(tip[2]) - 0.07
    P = coords(ob)
    w = weld_map(ob)
    me = ob.data
    n = int(w.max()) + 1
    parent = np.arange(n)

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]; a = parent[a]
        return a
    ne = len(me.edges)
    ev = np.empty(ne * 2, dtype=np.int32); me.edges.foreach_get('vertices', ev)
    for a, b in ev.reshape(ne, 2):
        ra, rb = find(w[a]), find(w[b])
        if ra != rb:
            parent[rb] = ra
    root = np.array([find(w[i]) for i in range(len(P))])
    kill = np.zeros(len(P), dtype=bool)
    for i in np.unique(root):
        m = root == i
        q = P[m]
        if q[:, 2].max() < tip[2] + 0.02 and q[:, 2].min() > chin - 0.04 and q[:, 1].mean() > tip[1] - 0.07 and abs(q[:, 0].mean()) < 0.04 and np.abs(q[:, 0]).max() < 0.07:
            kill |= m
    if kill.any():
        bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(kill)[0]], context='VERTS')
        bm.to_mesh(me); bm.free(); me.update()
    return int(kill.sum())


def push_outside(ob, B, offset=0.004, smooth=2, max_push=0.05):
    """Alles, was näher als `offset` an der Haut liegt (oder darin steckt), entlang der Hautnormale nach außen schieben – 0 % Durchstoßen in
    der Ruhehaltung. Die Verschiebung wird über die Nachbarn geglättet (keine Dellen)."""
    P = coords(ob)
    n = len(P)
    push = np.zeros((n, 3))
    for i, p in enumerate(P):
        sd, loc, nor = B.signed(Vector(p))
        if loc is None or sd >= offset or abs(sd) > max_push:
            continue
        push[i] = np.array(loc) + np.array(nor) * offset - p
    if smooth:
        me = ob.data
        ne = len(me.edges)
        ev = np.empty(ne * 2, dtype=np.int32); me.edges.foreach_get('vertices', ev); ev = ev.reshape(ne, 2)
        w = weld_map(ob)
        for _ in range(smooth):
            acc = np.zeros((w.max() + 1, 3)); cnt = np.zeros(w.max() + 1)
            np.add.at(acc, w[ev[:, 0]], push[ev[:, 1]]); np.add.at(cnt, w[ev[:, 0]], 1)
            np.add.at(acc, w[ev[:, 1]], push[ev[:, 0]]); np.add.at(cnt, w[ev[:, 1]], 1)
            avg = acc[w] / np.maximum(cnt[w], 1)[:, None]
            # nie weniger als nötig: geglättet nur dort übernehmen, wo es mehr schiebt
            need = np.linalg.norm(push, axis=1)
            mix = 0.5 * push + 0.5 * avg
            keep = np.linalg.norm(mix, axis=1) >= need
            push = np.where(keep[:, None], mix, push)
    set_coords(ob, P + push)
    return int((np.linalg.norm(push, axis=1) > 1e-5).sum())


def push_faces_outside(ob, B, clear=0.002, iters=3, max_push=0.05):
    """Nach dem Vereinfachen: Dreiecke, deren Mitte oder Kantenmitten näher als `clear` an der Haut liegen (oder darin stecken), an ihren Ecken
    entlang der Hautnormale nach außen schieben. Große Dreiecke schneiden sonst zwischen ihren Ecken durch gewölbte Haut (Sehnen-Effekt)."""
    me = ob.data
    total = 0
    samples = ((1 / 3, 1 / 3, 1 / 3), (0.5, 0.5, 0.0), (0.0, 0.5, 0.5), (0.5, 0.0, 0.5))
    for it in range(iters):
        P = coords(ob)
        me.calc_loop_triangles()
        nt = len(me.loop_triangles)
        tv = np.empty(nt * 3, dtype=np.int32); me.loop_triangles.foreach_get('vertices', tv); tv = tv.reshape(nt, 3)
        push = np.zeros_like(P); moved = 0
        for t in range(nt):
            a, b, c = P[tv[t, 0]], P[tv[t, 1]], P[tv[t, 2]]
            worst = 0.0; wn = None
            for (u, v, w) in samples:
                q = a * u + b * v + c * w
                sd, loc, nor = B.signed(Vector(q))
                if loc is None or abs(sd) > max_push:
                    continue
                need = clear - sd
                if need > worst:
                    worst = need; wn = np.array(nor)
            if wn is not None:
                d = wn * (worst + 0.0005)
                dd = float(np.dot(d, d))
                for k in range(3):
                    i = tv[t, k]
                    if dd > float(np.dot(push[i], push[i])):
                        push[i] = d
                moved += 1
        if not moved:
            break
        total += moved
        w = weld_map(ob)
        # Naht-Zwillinge gemeinsam bewegen (größte Verschiebung gewinnt)
        ln = np.linalg.norm(push, axis=1)
        best = np.zeros(w.max() + 1); np.maximum.at(best, w, ln)
        pick = np.full(w.max() + 1, -1, dtype=np.int64)
        for i in np.where(ln > 0)[0]:
            if ln[i] >= best[w[i]] - 1e-12:
                pick[w[i]] = i
        has = pick[w] >= 0
        push[has] = push[pick[w[has]]]
        set_coords(ob, P + push)
    return total


def inside_count(ob, B, offset=0.0):
    P = coords(ob)
    c = 0
    for p in P:
        sd, loc, nor = B.signed(Vector(p))
        if loc is not None and sd < offset and abs(sd) < 0.05:
            c += 1
    return c, len(P)
