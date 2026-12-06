# Patch 4.9.5b – Frisuren als 1:1-Übertragung der Meshy-Rohmodelle (ersetzt den Bake-Weg aus hair495b.py; Pilot: m_pirate_halfup, f_pirate_braidwaves).
#
#   blender --background --python tools/blender/hero495/hair495c.py -- <id> [<id> …] [--preview] [--rawprev]
#
# Ablauf je Frisur (nur für IHR Geschlecht):
#   1. Rohmodell (7–8 Mio. Dreiecke) laden, Farbe und Schlüsselgrün je Punkt aus der ORIGINAL-Karte (strenge Regel: Farbton grün, Sättigung > 0,5),
#      verschweißen, auf 420 000 Dreiecke vereinfachen – die Meshy-UV bleiben (keine neue Abwicklung).
#   2. Ausrichtung VOR dem Entfernen der Puppe (Puppe + Haar als ein Stück): dichte Ähnlichkeits-Anpassung aller sichtbaren grünen Gesichtspunkte
#      an die Spielhaut, verfeinert mit Landmarken (Augenlinie = Nasenwurzel, Nasenspitze, Kinn, Ohren, soweit nicht vom Haar verdeckt).
#   3. Nur eindeutig grüne Puppen-Flächen weg (alle Ecken grün oder Mittel ≥ 0,8), grüne Reststücke weg – nie den hellen Haaransatz.
#   4. Collapse-Decimate auf ~10 000 Dreiecke (Original-UV werden mitgeführt); bleibt Blender an den dünnen Strähnen stehen, kleine Schweiß-Schritte.
#   5. Abstand zur Haut in Ruhelage UND in der Editor-Haltung (Skinning-Matrizen aus dem Spiel, qa_tmp/b5c/editor_pose.json): weiches Versatzfeld
#      (Gauß 8 mm, wie ein Lattice) auf ≥ 3 mm – Schläfen, Schultern und Schlüsselbeine stechen nicht durch, keine Spitze wird abgeschnitten.
#   6. Kopfhaut-Kappe als Sicherheitsnetz gegen Lücken (1 mm über der Haut), UV in einen freien Block der Original-Karte (dunkleres Grau).
#   7. Karten 1:1 in Originalgröße: Farbe → reine Graustufen (Luminanz, 0 % Sättigung), Relief unverändert, ORM = (1, Original-Rauheit ≥ 0,55, 0).
#   8. Gewichte, 18 Shape Keys, Hut-Fassung (nur ÜBER dem Hutband gestaucht: Schläfen bleiben), Export wie hair495b.
#   --rawprev: das Rohmodell mit Puppe in derselben Lage rendern (Vergleichsbilder qa_tmp/b5c/diag/<id>_raw_*.png).
#   Danach: node scripts/hero495-pack.mjs hair_<id>
import sys, os, json, time, math

_ARGS_C = list(sys.argv)
sys.argv = [_ARGS_C[0]]                      # hair495b.py führt ohne „--“ nichts selbst aus
exec(open(r'C:/Users/asuns/Downloads/Stormnights/sturmkrone/tools/blender/hero495/hair495b.py').read())
sys.argv = _ARGS_C

POSE_FILE = os.path.join(B5C, 'editor_pose.json')
HAIR_TRIS = 45000            # Spieler-Frisur: 40 000 – 55 000 Dreiecke (Nutzer-Entscheidung 2026-12-03: bei 24 k zerfiel der Flechtzopf zu Splittern)
# Budget je Frisur (Nutzer 2026-12-03): komplex 42 – 52 k, mittel 32 – 42 k, kurz 25 – 35 k
TRIS_BY_ID = {'f_pirate_braidwaves': 50000, 'm_pirate_halfup': 40000,
              'f_curly_long': 53500,   # F3: 48–52 k gesamt (meshopt liefert ≈ 0,93 × Ziel, plus Kappe) 'f_side_swept_long': 46000, 'f_long_braid': 46000, 'f_corsair_ponytail': 44000,
              'm_wild_mane': 46000, 'm_pirate_braids': 44000,
              'm_corsair_waves': 40000, 'f_layered_mid': 38000, 'f_corsair_bun': 38000, 'm_noble_slickback': 34000,
              'm_curly_medium': 32000, 'm_rogue_crop': 30000}
BAKE_SIZE = 2048             # Normal- und AO-Karte vom 7,6-Mio.-Original (Cycles, Selected to Active) auf die erhaltenen Meshy-UV
BAKE_EXTRUDE = 0.003         # Käfig 3 mm vor dem Spielnetz …
BAKE_RAY = 0.008             # … Strahlen höchstens 8 mm (kurz: keine Treffer auf fremde Strähnen oder die Puppe)
AO_DIST = 0.012              # AO-Reichweite 12 mm = Rillen zwischen Strähnen und Zopfwindungen
AO_SAMPLES = 64
PRE_TRIS = 150000            # Vor-Decimate vor der Sichtprüfung
CAP_TRIS_C = 1600
CLEAR = 0.003                # Strähnen mindestens 3 mm über der Haut (Ruhelage und Editor-Haltung)
MAXP = 0.03
C3 = np.array([[1.0, 0, 0], [0, 0, -1.0], [0, 1.0, 0]])   # three → Blender: (x, y, z)_b = (x, −z, y)_t
REC_C = dict(kind='head', mode='hair', off=0.0015, tris=HAIR_TRIS, hair=True)


def log(*a):
    print('[hair495c]', *a, flush=True)


_export_skinned_b = export_skinned


def export_skinned(ob, g, path):
    """Wie wear495.export_skinned, vorher Formschlüssel-Abweichungen unter 0,05 mm exakt auf die Grundform: dann schreibt der glTF-Export sie
    dünn besetzt (export_try_sparse_sk) – die Datei wird kleiner, sichtbar ändert sich nichts."""
    sk = ob.data.shape_keys
    if sk and len(sk.key_blocks) > 1:
        n = len(ob.data.vertices)
        b = np.empty(n * 3); sk.key_blocks[0].data.foreach_get('co', b); b = b.reshape(-1, 3)
        for kb in sk.key_blocks[1:]:
            a = np.empty(n * 3); kb.data.foreach_get('co', a); a = a.reshape(-1, 3)
            small = np.linalg.norm(a - b, axis=1) < 5e-5
            a[small] = b[small]
            kb.data.foreach_set('co', a.ravel())
    return _export_skinned_b(ob, g, path)


def poly_arrays(me):
    nl = len(me.loops)
    vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi)
    ls = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_start', ls)
    lt = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', lt)
    return vi, ls, lt


def bvh_faces(P, me, fmask=None):
    vi, ls, lt = poly_arrays(me)
    idx = np.where(fmask)[0] if fmask is not None else np.arange(len(ls))
    polys = [vi[ls[i]:ls[i] + lt[i]].tolist() for i in idx]
    return BVHTree.FromPolygons([tuple(p) for p in P], polys)


# ---------------------------------------------------------------- 2. Ausrichtung (Puppe + Haar zusammen, vor dem Entfernen der Puppe)
# Befund 1. Lauf: in beiden Meshy-Modellen ist nur das Gesicht der Puppe grün (Stirn bis Hals, Ohren je nach Frisur) – Schädeldecke, Schläfen und
# Hinterkopf liegen unter dem Haar und existieren als Fläche gar nicht. Reine Landmarken (Scheitel, Hinterkopf, Schädelbreite) zeigten darum bis zu
# 12 cm daneben. Weg jetzt: (a) grobe Lage, (b) dichte Ähnlichkeits-Anpassung ALLER sichtbaren grünen Gesichtspunkte an die Spielhaut (ICP mit
# Maßstab), (c) Verfeinerung mit den messbaren Landmarken (Augenlinie = Nasenwurzel, Nasenspitze, Kinn, Ohren – nur wenn auf der Puppe sichtbar)
# als Zusatz-Paare in derselben gewichteten Umeyama-Lösung. Ergebnis je Landmarke in mm im Bericht.
def face_marks(bvh, X, cx=None):
    """Gesichts-Landmarken über Strahlen (Blick +Y, oben +Z), gleich für Puppe und Spielkopf. Fehlt etwas (vom Haar verdeckt), steht None."""
    lo, hi = X.min(0), X.max(0)

    def ray(o, d, dist=2.0):
        r = bvh.ray_cast(Vector(o), Vector(d), dist)
        return None if r[0] is None else np.array(r[0][:])
    if cx is None:
        # Mittellinie der Puppe = Lage des Nasenrückens (vorderster Punkt je Höhe), nicht die Mitte der grünen Hülle: das Haar verdeckt eine
        # Seite oft mehr als die andere (Frau: linkes Ohr unter dem Zopf) – die Hüllen-Mitte lag 4 mm neben der Nase
        best = (-1e9, 0.5 * (lo[0] + hi[0]))
        for z in np.arange(lo[2] + 0.3 * (hi[2] - lo[2]), hi[2], 0.003):
            for x in np.arange(lo[0] + 0.25 * (hi[0] - lo[0]), hi[0] - 0.25 * (hi[0] - lo[0]), 0.001):
                h = ray((x, hi[1] + 0.3, z), (0, -1, 0))
                if h is not None and h[1] > best[0]:
                    best = (h[1], x)
        cx = best[1]
    zs = np.arange(lo[2] - 0.01, hi[2] + 0.01, 0.001)
    fy = np.full(len(zs), np.nan)
    for i, z in enumerate(zs):
        best = None
        for dx in (-0.002, 0.0, 0.002):
            h = ray((cx + dx, hi[1] + 0.3, z), (0, -1, 0))
            if h is not None and (best is None or h[1] > best):
                best = h[1]
        if best is not None:
            fy[i] = best
    marks = {}

    def pick(fn, z0, z1):
        m = (zs >= z0) & (zs <= z1) & ~np.isnan(fy)
        if m.sum() < 5:
            return None
        j = np.where(m)[0][fn(fy[m])]
        return np.array([cx, fy[j], zs[j]])
    # Nasenspitze = vorderster Punkt des Profils (über dem Kinn-Drittel, damit ein vorstehendes Kinn nie gewinnt)
    ok = ~np.isnan(fy)
    if ok.sum() < 20:
        return marks
    zr = zs[ok]
    nose = pick(np.argmax, zr.min() + 0.35 * (zr.max() - zr.min()), zr.max())
    if nose is None:
        return marks
    marks['nose'] = nose
    sell = pick(np.argmin, nose[2] + 0.012, nose[2] + 0.05)
    if sell is not None and sell[1] < nose[1] - 0.008:
        marks['sell'] = sell
    chin = pick(np.argmax, nose[2] - 0.10, nose[2] - 0.045)
    if chin is not None:
        marks['chin'] = chin
    ref = marks.get('sell', nose + np.array([0, -0.02, 0.03]))

    def lateral(s, z0, z1, y0, y1, step=0.002, keep=0.0015):
        hits = []
        for z in np.arange(z0, z1, step):
            for y in np.arange(y0, y1, step):
                h = ray((cx + s * 0.5, y, z), (-s, 0, 0), 0.6)
                if h is not None:
                    hits.append(h)
        if len(hits) < 10:
            return None
        H = np.array(hits)
        e = s * (H[:, 0] - cx)
        return H[e > e.max() - keep].mean(0)
    for s, k in ((-1.0, 'ear_n'), (1.0, 'ear_p')):
        e = lateral(s, ref[2] - 0.045, ref[2] + 0.0, ref[1] - 0.15, ref[1] - 0.05)
        # Ohr nur, wenn es wirklich ein Ohr ist: ≥ 9 cm hinter der Nasenwurzel und ≥ 6 cm seitlich der Mittellinie. Frau-Pilot: das linke Ohr
        # liegt unter dem Zopf, der Strahl traf die Wange 4 cm weiter vorn – diese Fehlmessung verdrehte die ganze Puppe
        if e is not None and ref[1] - e[1] >= 0.09 and abs(e[0] - cx) >= 0.06:
            marks[k] = e
    return marks


MARK_W = {'sell': 0.22, 'nose': 0.08, 'chin': 0.06, 'ear_n': 0.07, 'ear_p': 0.07}   # Anteil am Gesamtgewicht (Rest: dichte Gesichtspunkte)
MARK_OK = 0.012          # eine Landmarke zählt nur, wenn sie nach der dichten Anpassung höchstens 12 mm danebenliegt (sonst vom Haar verdeckt)


def umeyama(A, Bp, w):
    """Ähnlichkeit (s, R, t) mit Bp ≈ s·R·A + t, gewichtet."""
    w = w / w.sum()
    ma = (w[:, None] * A).sum(0); mb = (w[:, None] * Bp).sum(0)
    A0 = A - ma; B0 = Bp - mb
    Cm = (w[:, None, None] * (B0[:, :, None] * A0[:, None, :])).sum(0)
    U, S, Vt = np.linalg.svd(Cm)
    D = np.eye(A.shape[1])
    if np.linalg.det(U @ Vt) < 0:
        D[-1, -1] = -1
    R = U @ D @ Vt
    var = (w * (A0 ** 2).sum(1)).sum()
    s = float((S * np.diag(D)).sum() / var)
    t = mb - s * R @ ma
    return s, R, t


def base_head(g):
    B = base(g)
    chin_z = B.mk['chin'][2]
    face = bpy.data.objects[f'SK_Face_{g}_skin']
    Pf = coords(face)
    X = Pf[(Pf[:, 2] > chin_z - 0.01) & (Pf[:, 1] > B.mk['earL'][1] - 0.02)]
    bvh = bvh_faces(Pf, face.data)
    return face_marks(bvh, X, cx=0.0)


def apply_T(Q, s, R, t):
    return (s * (R @ Q.T)).T + t


LM_INIT_W = {'sell': 3.0, 'nose': 1.0, 'ear_n': 2.0, 'ear_p': 2.0, 'chin': 0.5}   # Stufe A: nur Landmarken
ALIGN_NC = {'m_wild_mane', 'm_pirate_braids', 'f_curly_long'}   # Ohren der Puppe vom Haar verdeckt: nur Verschieben über Nase + Kinn
# 4. Runde: Volle Frisuren, deren Puppe auch unter dem Haar grün ist – Nase/Kinn passten, aber der Puppen-Schädel lag 30 mm tiefer und kleiner als
# der Anime-Schädel (großer Hirnschädel, kleines Gesicht): die Mähne saß als Band auf der Stirn. Für Haar zählt der Schädel über den Brauen
ALIGN_SKULL = {'m_wild_mane', 'f_curly_long'}


SKULL_GAP = 0.005     # Haar-Innenfläche ruht so weit über der Kopfhaut (Ersatz, wenn der Puppen-Schädel nicht grün ist)


def cavity_mask(Q, M, fG, g):
    """Innenfläche des Haars: Strahlen aus der Spiel-Kopfmitte (obere Halbkugel, ohne Gesichtsfront), erster Treffer am Haar → nächster Punkt."""
    from mathutils.bvhtree import BVHTree
    mk = base(g).mk
    eL, eR = np.array(mk['earL']), np.array(mk['earR'])
    C = np.array([0.0, (eL[1] + eR[1]) / 2 + 0.01, (eL[2] + eR[2]) / 2 + 0.03])
    vi, ls, lt = poly_arrays(M.data)
    polys = [list(vi[ls[i]:ls[i] + lt[i]]) for i in np.where(~fG)[0]]
    tree = BVHTree.FromPolygons([Vector(p) for p in Q], polys)
    pidx = np.where(~fG)[0]
    mask = np.zeros(len(Q), bool)
    for d in fib_dirs(3000):
        if d[2] < -0.05 or (d[1] > 0.45 and d[2] < 0.75):
            continue
        loc, nor, fi, dist = tree.ray_cast(Vector(C), Vector(d), 0.4)
        if loc is None:
            continue
        f = pidx[fi]
        vv = vi[ls[f]:ls[f] + lt[f]]
        k = vv[np.argmin(np.linalg.norm(Q[vv] - np.array(loc), axis=1))]
        mask[k] = True
    return mask, C


def skull_fit(Q, T, G, g, tm, step, cavity=None):
    """Puppen-Schädel (grün, über Brauenhöhe) beidseitig auf den Spiel-Schädel (Haut über Brauenhöhe): Ähnlichkeit je Schritt ±5 %.
    cavity=(Maske, Mitte): stattdessen die Haar-Innenfläche auf die um SKULL_GAP nach außen gesetzte Kopfhaut."""
    from mathutils.kdtree import KDTree
    zc = float(tm['sell'][2]) + 0.02
    pts = []
    for nm in (f'SK_Face_{g}_skin', f'SK_Body_{g}_skin'):
        Pq = coords(bpy.data.objects[nm]); pts.append(Pq[Pq[:, 2] > zc])
    SK = np.vstack(pts)
    if cavity is not None:
        G, C = cavity
        r = SK - C
        SK = SK + r / np.maximum(np.linalg.norm(r, axis=1, keepdims=True), 1e-6) * SKULL_GAP
    ks = KDTree(len(SK))
    for i, p in enumerate(SK):
        ks.insert(Vector(p), i)
    ks.balance()
    rs = np.random.default_rng(11)
    hist = []
    for it in range(14):
        gi = np.where(G & (Q[:, 2] > zc))[0]
        if len(gi) < 200:
            log('schaedel zu wenige punkte', len(gi)); break
        gi = rs.choice(gi, min(len(gi), 8000), replace=False)
        A1 = Q[gi]; B1 = np.zeros_like(A1); d1 = np.zeros(len(A1))
        for k, p in enumerate(A1):
            co, ix, dd = ks.find(Vector(p)); B1[k] = np.array(co); d1[k] = dd
        kp = KDTree(len(A1))
        for i, p in enumerate(A1):
            kp.insert(Vector(p), i)
        kp.balance()
        A2 = np.zeros_like(SK); d2 = np.zeros(len(SK))
        for k, p in enumerate(SK):
            co, ix, dd = kp.find(Vector(p)); A2[k] = np.array(co); d2[k] = dd
        k1 = d1 <= np.percentile(d1, 85); k2 = d2 <= np.percentile(d2, 85)
        A = np.vstack([A1[k1], A2[k2]]); Bm = np.vstack([B1[k1], SK[k2]])
        w = np.concatenate([np.full(int(k1.sum()), 0.5 / max(int(k1.sum()), 1)), np.full(int(k2.sum()), 0.5 / max(int(k2.sum()), 1))])
        Q0 = Q
        # nur Maßstab + Verschiebung (Meshy-Puppe steht aufrecht und frontal; mit Drehung glitt die Kuppel seitlich weg: Nase 17 mm daneben)
        wn_ = w / w.sum()
        ma = (wn_[:, None] * A).sum(0); mb = (wn_[:, None] * Bm).sum(0)
        s = float((wn_ * ((A - ma) * (Bm - mb)).sum(1)).sum() / max(float((wn_ * ((A - ma) ** 2).sum(1)).sum()), 1e-12))
        s = float(np.clip(s, 0.95, 1.05)); R = np.eye(3)
        t = mb - s * ma
        Ti = np.eye(4); Ti[:3, :3] = s * R; Ti[:3, 3] = t
        Q = apply_T(Q, s, R, t); T = Ti @ T
        mv = float(np.abs(Q - Q0).max())
        hist.append((it, round(s, 4), round(float(np.median(d1)) * 1000, 1), round(float(np.median(d2)) * 1000, 1)))
        log('schaedel', it, 'mass', round(s, 4), 'p50 puppe->spiel', hist[-1][2], 'spiel->puppe', hist[-1][3], 'mm', 'bewegt', round(mv * 1000, 1))
        if mv < 0.0008:
            break
    return Q, T, hist
LM_GATE = 0.015         # Stufe B: Landmarke zählt, wenn sie nach Stufe A höchstens 15 mm danebenliegt (sonst vom Haar verdeckt/falsch gemessen)


def align_landmarks(M, g, info):
    """Puppe + Haar zusammen ausrichten. Stufe A: Landmarken (Augenlinie, Nase, Ohren, Kinn) – Mann-Pilot: die reine Flächen-Anpassung (ICP)
    rutschte das Gesicht 3,5 cm nach unten (Flächenabstand trotzdem nur 3 mm) – genau der „tiefe Topfschnitt“. Stufe B: gemeinsame Lösung aus
    dichten Gesichtspunkten (50 %) und gültigen Landmarken (50 %). Gibt die Gesamt-Matrix (Rohmodell → Spiel) zurück."""
    B = base(g)
    P = coords(M)
    gv = vgreen(M); G = head_green(M, gv)
    G, zn, wn = above_neck(P, G)
    info['green_pts'] = int(G.sum())
    Q, s0 = coarse_align(P, G, B, head_only=True)
    sh = (Q - P * s0).mean(0)
    T = np.eye(4); T[:3, :3] *= s0; T[:3, 3] = sh
    Q0, T0 = Q.copy(), T.copy()
    gi = np.where(G)[0]
    rs = np.random.default_rng(7)
    sub = np.zeros(len(P), bool); sub[rs.choice(gi, min(len(gi), 16000), replace=False)] = True
    si = np.where(sub)[0]
    vi, ls, lt = poly_arrays(M.data)
    fG = np.minimum.reduceat(G[vi].astype(np.int8), ls) > 0
    tm = base_head(g)

    def step(Q, T, A, Bm, w, clamp):
        s, R, t = umeyama(A, Bm, w)
        s = float(np.clip(s, 1 - clamp, 1 + clamp))
        Ti = np.eye(4); Ti[:3, :3] = s * R; Ti[:3, 3] = t
        return apply_T(Q, s, R, t), Ti @ T, s

    def marks(Q):
        return face_marks(bvh_faces(Q, M.data, fG), Q[G])
    if info.get('id') in ALIGN_NC or info.get('nc_fallback'):
        # 4. Runde: Frisuren, deren Haar die Puppen-Ohren verdeckt/verformt (Wilde Mähne, Seilzöpfe): die Ohren-Messung traf Haar-Wülste, die
        # Drehung aus Stufe A verdrehte die Puppe (Seilzöpfe: Zöpfe vor dem Gesicht). Meshy liefert die Puppe aufrecht und frontal –
        # darum nur Verschieben über Nase + Kinn der Puppe (keine Drehung, Maßstab aus der Grob-Lage)
        used = []
        for it in range(8):
            sm = marks(Q)
            used = [k for k in ('nose', 'chin') if k in sm and k in tm]
            if not used:
                break
            # Maßstab nur, wenn die Grob-Lage ihn nicht kennt (Lockenmähne: nur die Gesichtsfront der Puppe ist grün, die Breite an den
            # Ohren fehlt): Höhe Nasenwurzel → Kinn, angenommen nur zwischen 0,88 und 1,12
            sc = 1.0
            if it < 3 and 'sell' in sm and 'sell' in tm and 'chin' in sm:
                hs = sm['sell'][2] - sm['chin'][2]
                if hs > 0.02:
                    r = (tm['sell'][2] - tm['chin'][2]) / hs
                    if 0.88 < r < 1.12 and abs(r - 1) > 0.004:
                        sc = float(r)
            piv = sm['chin'] if 'chin' in sm else sm[used[0]]
            if sc != 1.0:
                Q = (Q - piv) * sc + piv
                Ts = np.eye(4); Ts[:3, :3] *= sc; Ts[:3, 3] = piv * (1 - sc); T = Ts @ T
                sm = marks(Q)
            # (Nickwinkel aus der Linie Nase → Kinn verworfen: Seilzöpfe p50 4 → 10 mm – Nase/Kinn der Meshy-Puppe sind anders geformt)
            d = np.mean([tm[k] - sm[k] for k in used if k in sm], 0)
            Q = Q + d
            Ti = np.eye(4); Ti[:3, 3] = d; T = Ti @ T
            if sc != 1.0:
                log('stufe NC massstab', round(sc, 4))
            log('stufe NC', it, 'verschoben mm', [round(float(v) * 1000, 1) for v in d])
            if np.linalg.norm(d) < 0.0005 and sc == 1.0:
                break
        # Verfeinern: dichte Puppen-Punkte (50 %) + Nase/Kinn (50 %), Drehung erlaubt, Maßstab ±2 %. Ein Schritt gilt nur, wenn der mittlere
        # Puppen-Abstand (p50) sinkt und Nase/Kinn höchstens 3 mm weiter weg liegen
        ge = green_error(Q, sub, B)[0]
        sm = marks(Q)
        e0 = max((float(np.linalg.norm(sm[k] - tm[k])) for k in used if k in sm), default=0.0)
        if info.get('id') in ALIGN_SKULL and 'sell' in tm:
            ngs = int((G & (Q[:, 2] > float(tm['sell'][2]) + 0.02)).sum())
            cav = None
            if ngs < 2000 or '--cavity' in sys.argv:
                cav = cavity_mask(Q, M, fG, g)
                log('schaedel aus haar-innenflaeche', int(cav[0].sum()), 'punkte (gruen am schaedel', ngs, ')')
            info['skull_mode'] = 'haar-innen' if cav is not None else 'gruen'
            Q, T, info['skull_fit'] = skull_fit(Q, T, G, g, tm, step, cav)
        for it in range(0 if info.get('id') in ALIGN_SKULL else 6):
            src = Q[si]; dst = np.zeros_like(src); dist = np.zeros(len(src))
            for k, p in enumerate(src):
                loc, nor, dd = B.nearest(Vector(p))
                dst[k] = np.array(loc); dist[k] = dd
            keepd = dist <= np.percentile(dist, 75)
            nk = max(int(keepd.sum()), 1)
            A = [src[keepd]]; Bm = [dst[keepd]]; w = [np.full(nk, 0.5 / nk)]
            for k in used:
                if k in sm:
                    A.append(sm[k][None]); Bm.append(tm[k][None]); w.append(np.array([0.5 / len(used)]))
            Q2, T2, s = step(Q, T, np.vstack(A), np.vstack(Bm), np.concatenate(w), 0.02)
            ge2 = green_error(Q2, sub, B)[0]
            sm2 = marks(Q2)
            e1 = max((float(np.linalg.norm(sm2[k] - tm[k])) for k in used if k in sm2), default=1.0)
            ok = ge2 < ge - 0.0002 and e1 <= e0 + 0.003
            log('stufe NC fein', it, 'p50 mm', round(ge * 1000, 1), '->', round(ge2 * 1000, 1), 'nase/kinn mm', round(e1 * 1000, 1), 'angenommen' if ok else 'verworfen')
            if not ok:
                break
            Q, T, sm, ge = Q2, T2, sm2, ge2
        info['stage_a'] = 'nc'
        sm = marks(Q)
        info['marks_mm'] = {k: [round(float(v) * 1000, 1) for v in (sm[k] - tm[k])] for k in MARK_W if k in sm and k in tm}
        info['marks_used'] = used
        info['marks_missing'] = sorted(k for k in MARK_W if k not in sm)
        info['scale'] = round(float(np.cbrt(np.linalg.det(T[:3, :3]))), 4)
        set_coords(M, Q)
        info['green_fit_mm'] = [round(e * 1000, 1) for e in green_error(Q, sub, B)]
        info['T'] = T.tolist()
        log('ausgerichtet (NC)', info['green_fit_mm'], info['marks_mm'], 'genutzt', used)
        return T
    # Stufe A: Landmarken allein (je Runde neu gemessen; Ohren nur, wenn beide Seiten messbar und gleich breit ± 2 cm)
    hist = []
    for it in range(6):
        sm = marks(Q)
        ks = [k for k in LM_INIT_W if k in sm and k in tm]
        if 'ear_n' in ks and 'ear_p' in ks:
            wp = abs(sm['ear_p'][0] - sm['ear_n'][0]); wt = abs(tm['ear_p'][0] - tm['ear_n'][0])
            if abs(wp - wt) > 0.02:
                ks = [k for k in ks if not k.startswith('ear')]
        res = {k: round(float(np.linalg.norm(sm[k] - tm[k])) * 1000, 1) for k in ks}
        # Ausreißer (Fehlmessung, z. B. Kinn auf Hals/Brust der Puppe – Mann-Pilot Runde 3: 173 mm): weg, wenn > max(20 mm, 3 × Median)
        med = float(np.median(list(res.values()))) if res else 0.0
        ks = [k for k in ks if res[k] <= max(20.0, 3 * med)]
        if len(ks) < 3:
            log('landmarken zu wenige', ks, res); break
        if hist and max(res[k] for k in ks) < 8.0 and it >= 2:
            log('stufe A fertig', res); break
        A = np.array([sm[k] for k in ks]); Bm = np.array([tm[k] for k in ks]); w = np.array([LM_INIT_W[k] for k in ks])
        Q, T, s = step(Q, T, A, Bm, w, 0.08)
        hist.append((it, round(s, 4), res))
        log('stufe A', it, 'mass', round(s, 4), 'vorher mm', res)
    info['stage_a'] = hist
    # Prüfung Stufe A (nur Bericht): Nasenwurzel + mindestens zwei weitere Landmarken ≤ 8 mm
    sm = marks(Q)
    resA = {k: float(np.linalg.norm(sm[k] - tm[k])) for k in LM_INIT_W if k in sm and k in tm}
    info['stage_a_ok'] = bool(resA.get('sell', 1.0) <= 0.008 and sum(1 for r in resA.values() if r <= 0.008) >= 3)
    if not info['stage_a_ok']:
        log('WARNUNG stufe A unsicher', {k: round(r * 1000, 1) for k, r in resA.items()})
    # Stufe B: dichte Gesichtspunkte (25 %) + gültige Landmarken (75 %) – ein Schritt gilt nur, wenn die Landmarken dabei höchstens auf 6 mm
    # (bzw. +1 mm) wachsen. Mann-Pilot: die dichte Anpassung allein zog das Gesicht 5 cm von Augenlinie und Ohren weg (Puppe ≠ Spielgesicht)
    used = []

    def lm_err(sm, ks):
        return max(float(np.linalg.norm(sm[k] - tm[k])) for k in ks) if ks else 0.0
    sm = marks(Q)
    for it in range(4):
        res0 = {k: float(np.linalg.norm(sm[k] - tm[k])) for k in MARK_W if k in sm and k in tm}
        used = [k for k, r in res0.items() if r <= LM_GATE]
        if len(used) < 2:
            log('stufe B übersprungen (zu wenige Landmarken)', used); break
        src = Q[si]; dst = np.zeros_like(src); dist = np.zeros(len(src))
        for k, p in enumerate(src):
            loc, nor, d = B.nearest(Vector(p))
            dst[k] = np.array(loc); dist[k] = d
        keep = dist <= np.percentile(dist, 75)
        nk = max(int(keep.sum()), 1)
        lw = sum(MARK_W[k] for k in used)
        A = [src[keep]]; Bm = [dst[keep]]; w = [np.full(nk, 0.25 / nk)]
        for k in used:
            A.append(sm[k][None]); Bm.append(tm[k][None]); w.append(np.array([0.75 * MARK_W[k] / lw]))
        Q2, T2, s = step(Q, T, np.vstack(A), np.vstack(Bm), np.concatenate(w), 0.02)
        sm2 = marks(Q2)
        e0 = lm_err(sm, used); e1 = lm_err(sm2, [k for k in used if k in sm2])
        ok = e1 <= max(0.006, e0 + 0.001)
        log('stufe B', it, 'mass', round(s, 4), 'landmarken mm', {k: round(r * 1000, 1) for k, r in res0.items()}, 'max vorher/nachher', round(e0 * 1000, 1), round(e1 * 1000, 1), 'angenommen' if ok else 'verworfen')
        if not ok:
            break
        Q, T, sm = Q2, T2, sm2
    sm = marks(Q)
    # Rückfall (4. Runde, Lockerer Dutt / Wilde Mähne / Seilzöpfe): liegt Nase oder Kinn der Puppe danach > 12 mm neben dem Spielgesicht,
    # hat eine Fehlmessung (Ohr auf Haar) die Lage verdreht – neu ausrichten, nur verschoben über Nase + Kinn (M ist noch unverändert)
    nc_err = max((float(np.linalg.norm(sm[k] - tm[k])) for k in ('nose', 'chin') if k in sm and k in tm), default=1.0)
    if nc_err > 0.012:
        log('RUECKFALL NC', round(nc_err * 1000, 1), 'mm')
        info['nc_fallback'] = round(nc_err * 1000, 1)
        return align_landmarks(M, g, info)
    info['marks_mm'] = {k: [round(float(v) * 1000, 1) for v in (sm[k] - tm[k])] for k in MARK_W if k in sm and k in tm}
    info['marks_used'] = used
    info['marks_missing'] = sorted(k for k in MARK_W if k not in sm)
    info['scale'] = round(float(np.cbrt(np.linalg.det(T[:3, :3]))), 4)
    set_coords(M, Q)
    info['green_fit_mm'] = [round(e * 1000, 1) for e in green_error(Q, sub, B)]
    info['T'] = T.tolist()
    log('ausgerichtet', info['green_fit_mm'], 'abweichung je landmarke (x, y, z mm)', info['marks_mm'], 'genutzt', used, 'verdeckt', info['marks_missing'])
    return T


# ---------------------------------------------------------------- 3. Puppe heraus
def strip_green_strict(ob, thr=0.5):
    gv = vgreen(ob)
    me = ob.data
    vi, ls, lt = poly_arrays(me)
    # „grün“ je Ecke = die Mehrheit ihrer Karten-Abtastungen ist kräftiges Schlüsselgrün (Farbton grün UND Sättigung > 0,5) – heller Haaransatz
    # mit Grün-Reflex (Sättigung 0,28 – 0,55) erreicht das nie. Fläche weg bei ≥ 2 solchen Ecken (Saum der Puppe, Mann-Pilot: sonst 4 600
    # grüne Punkte übrig) oder Mittel ≥ 0,6
    ngreen = np.add.reduceat((gv[vi] >= thr).astype(np.int32), ls)
    gmean = np.add.reduceat(gv[vi], ls) / np.maximum(lt, 1)
    kill = (ngreen >= 2) | (gmean >= 0.6)
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.where(kill)[0]], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(me); bm.free(); me.update()
    # grüne Reststücke (Puppen-Splitter ohne Haar): Bauteile mit überwiegend grünen Punkten
    root = components(ob)
    gv = vgreen(ob)
    ids, inv = np.unique(root, return_inverse=True)
    gsum = np.bincount(inv, weights=gv); cnt = np.bincount(inv)
    bad = ((gsum / cnt) > 0.35)[inv] | (cnt < 40)[inv]
    if bad.any():
        bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(bad)[0]], context='VERTS')
        bm.to_mesh(me); bm.free(); me.update()
    left = vgreen(ob)
    return {'faces_green': int(kill.sum()), 'scrap_verts': int(bad.sum()), 'green_verts_left': int((left > 0.5).sum()), 'verts': len(left)}


# ---------------------------------------------------------------- 4. Vereinfachen mit Original-UV
def fib_dirs(n):
    i = np.arange(n) + 0.5
    phi = np.arccos(1 - 2 * i / n); th = np.pi * (1 + 5 ** 0.5) * i
    return np.stack([np.cos(th) * np.sin(phi), np.sin(th) * np.sin(phi), np.cos(phi)], 1)


def cull_hidden(S, g, ndir=160, res=170):
    """Innere Strähnen, die von keiner Seite zu sehen sind (verdeckt von äußeren Strähnen und vom Kopf), als ganze Bauteile entfernen.
    Grund: Blenders Collapse-Decimate bleibt bei ~20 000 Dreiecken stehen (jedes Strähnen-Band braucht seine Mindestzahl); das Verschweißen,
    das darunter führte, machte aus den Strähnen zerknitterte Platten. Bauteile mit mindestens einem Treffer bleiben ganz (keine Löcher)."""
    me = S.data
    P = coords(S)
    vi, ls, lt = poly_arrays(me)
    nH = len(ls)
    polys = [vi[ls[i]:ls[i] + lt[i]].tolist() for i in range(nH)]
    # Kopf und Oberkörper verdecken mit (sonst zählte die Innenseite der Haarschale durch den leeren Schädel als sichtbar)
    occ = []
    off = len(P)
    Pall = [tuple(p) for p in P]
    for nm in (f'SK_Body_{g}_skin', f'SK_Face_{g}_skin'):
        ob = bpy.data.objects[nm]
        Po = coords(ob)
        m = Po[:, 2] > P[:, 2].min() - 0.05
        vi2, ls2, lt2 = poly_arrays(ob.data)
        Pall += [tuple(p) for p in Po]
        for i in range(len(ls2)):
            f = vi2[ls2[i]:ls2[i] + lt2[i]]
            if m[f].any():
                occ.append([int(v) + off for v in f])
    bvh = BVHTree.FromPolygons(Pall, polys + occ)
    lo, hi = P.min(0), P.max(0)
    C = (lo + hi) / 2; R = float(np.linalg.norm(hi - lo)) / 2 + 0.01
    hit = np.zeros(nH, bool)
    rng = np.random.default_rng(11)
    grid = np.linspace(-R, R, res)
    gx, gy = np.meshgrid(grid, grid)
    gx = gx.ravel(); gy = gy.ravel()
    dist = 2 * R + 0.1
    for d in fib_dirs(ndir):
        a = np.array([1.0, 0, 0]) if abs(d[0]) < 0.9 else np.array([0, 1.0, 0])
        u = np.cross(d, a); u /= np.linalg.norm(u); v = np.cross(d, u)
        j = rng.uniform(-0.5, 0.5, 2) * (grid[1] - grid[0])
        O = (C - d * (R + 0.05))[None] + u[None] * (gx + j[0])[:, None] + v[None] * (gy + j[1])[:, None]
        dv = Vector(d)
        rc = bvh.ray_cast
        for o in O.tolist():
            r = rc(Vector(o), dv, dist)
            if r[2] is not None and r[2] < nH:
                hit[r[2]] = True
    root = components(S)
    fr = root[vi[ls]]
    ids, inv = np.unique(fr, return_inverse=True)
    seen = np.zeros(len(ids), bool); np.logical_or.at(seen, inv, hit)
    kill_f = ~seen[inv]
    # Flächen-Ebene (Frau-Pilot: nur 8 Bauteile, 60 % der Flächen nie getroffen = innere Schichten). Behalten: getroffene Flächen plus zwei
    # Ringe Nachbarn (gemeinsame Ecke) als Sicherheitsrand gegen Lücken zwischen den Strahlen; alles andere fällt weg, BEVOR auf 24 k
    # vereinfacht wird – so geht das Dreiecks-Budget ganz an die sichtbare Oberfläche (Zopf, Strähnen)
    keep = hit.copy()
    fidx = np.repeat(np.arange(nH), lt)
    for _ in range(2):
        vm = np.zeros(len(P), bool); vm[vi[keep[fidx]]] = True
        keep = np.zeros(nH, bool); np.logical_or.at(keep, fidx, vm[vi])
    kill_f |= ~keep
    info = {'components': int(len(ids)), 'hidden_components': int((~seen).sum()), 'faces_hit': int(hit.sum()), 'faces_kept_ring2': int(keep.sum()), 'faces_removed': int(kill_f.sum()), 'faces': nH}
    if kill_f.any():
        bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.where(kill_f)[0]], context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(me); bm.free(); me.update()
    return info


def decimate_meshopt(S, n, seams=True):
    """UV-erhaltend über meshoptimizer (scripts/hero495-meshopt.mjs): Punkte an UV-Nähten aufteilen (je Paar Punkt+UV ein Punkt),
    vereinfachen, neues Netz aus den übrig gebliebenen Original-Punkten, deckungsgleiche Naht-Punkte wieder zusammenlegen (die UV liegen
    in Blender je Flächen-Ecke und bleiben). Punkt-Attribute (skc, skr) wandern mit.
    seams=False: ohne Naht-Sperre auf den verschweißten Punkten, danach neue UV (Smart UV) und `sk_fresh_uv` – bake_detail backt dann
    auch Farbe und Rauheit vom Original."""
    import subprocess, tempfile
    root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'))
    me = S.data
    me.calc_loop_triangles()
    nl = len(me.loops)
    lvi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', lvi)
    uv = np.empty(nl * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    if seams:
        key = np.stack([lvi.astype(np.int64), np.round(uv[:, 0] * 1e6).astype(np.int64), np.round(uv[:, 1] * 1e6).astype(np.int64)], 1)
    else:
        # nach Lage zusammenfassen (der glTF-Import trennt Punkte an jeder UV-Naht – sonst blieben die Nähte als Ränder gesperrt)
        key = np.round(coords(S)[lvi] * 1e6).astype(np.int64)
    _, first, linv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    linv = linv.ravel()
    P = coords(S).astype(np.float32)
    sv = lvi[first]
    pos = P[sv]; suv = uv[first]
    nt = len(me.loop_triangles)
    tl = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', tl)
    idx = linv[tl].astype(np.uint32)
    nvo = len(me.vertices)
    skc = np.empty(nvo * 4, np.float32); me.color_attributes['skc'].data.foreach_get('color', skc); skc = skc.reshape(-1, 4)
    skr = np.empty(nvo, np.float32); me.attributes['skr'].data.foreach_get('value', skr)
    mats = list(me.materials)
    d = tempfile.mkdtemp(prefix='skmo_')
    fi, fo = os.path.join(d, 'in.bin'), os.path.join(d, 'out.bin')
    with open(fi, 'wb') as f:
        f.write(np.array([len(pos), len(idx)], np.uint32).tobytes()); f.write(pos.tobytes()); f.write(idx.tobytes())
    r = subprocess.run(['node', os.path.join(root, 'scripts', 'hero495-meshopt.mjs'), fi, fo, str(n)], cwd=root, capture_output=True, text=True, shell=os.name == 'nt')
    log(r.stdout.strip(), r.stderr.strip()[:300])
    raw = open(fo, 'rb').read()
    ni = int(np.frombuffer(raw[:4], np.uint32)[0])
    res = np.frombuffer(raw[4:4 + ni * 4], np.uint32).astype(np.int64)
    err = float(np.frombuffer(raw[4 + ni * 4:8 + ni * 4], np.float32)[0])
    used, rinv = np.unique(res, return_inverse=True)
    tri = rinv.reshape(-1, 3)
    nm = bpy.data.meshes.new(me.name + '_mo')
    nm.vertices.add(len(used)); nm.vertices.foreach_set('co', pos[used].ravel())
    nm.loops.add(tri.size); nm.loops.foreach_set('vertex_index', tri.ravel().astype(np.int32))
    nm.polygons.add(len(tri))
    nm.polygons.foreach_set('loop_start', (np.arange(len(tri)) * 3).astype(np.int32))
    nm.polygons.foreach_set('loop_total', np.full(len(tri), 3, np.int32))
    ul = nm.uv_layers.new(name=me.uv_layers[0].name); ul.data.foreach_set('uv', suv[used][tri.ravel()].ravel())
    ca = nm.color_attributes.new('skc', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', skc[sv[used]].ravel())
    ra = nm.attributes.new('skr', 'FLOAT', 'POINT'); ra.data.foreach_set('value', skr[sv[used]])
    nm.update(); nm.validate(clean_customdata=False)
    for m in mats:
        nm.materials.append(m)
    bm = bmesh.new(); bm.from_mesh(nm)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.000001)
    bm.to_mesh(nm); bm.free(); nm.update()
    S.data = nm; bpy.data.meshes.remove(me)
    out = {'meshopt_err_mm': round(err * 1000, 2), 'split_verts': int(len(pos))}
    if not seams:
        sc = scene()
        for o in bpy.context.view_layer.objects:
            o.select_set(False)
        show(S, True); S.select_set(True); bpy.context.view_layer.objects.active = S
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.003, area_weight=0.0, scale_to_bounds=True)
        bpy.ops.object.mode_set(mode='OBJECT')
        # rechter Rand frei (≈ 30 px bei 2048) für den Kappen-Block von maps_1to1
        uvl = S.data.uv_layers[0]
        a = np.empty(len(S.data.loops) * 2, np.float32); uvl.data.foreach_get('uv', a); a = a.reshape(-1, 2)
        a[:, 0] *= FRESH_U_MAX
        uvl.data.foreach_set('uv', a.ravel())
        S['sk_fresh_uv'] = 1
        out['fresh_uv'] = True
    return out


FRESH_UV_IDS = {'m_wild_mane', 'f_curly_long'}   # bekannt: Collapse und meshopt mit Nähten bleiben stehen – gleich neue UV


def decimate_keep_uv(S, n, hid=''):
    """Nur Collapse-Decimate (UV bleiben), STRIKT ohne Verschweißen: Schweißen machte aus den Strähnen zerknitterte Platten (Pilot 12 k)."""
    steps = []
    if hid in FRESH_UV_IDS:
        steps.append('neue-uv')
        steps.append(decimate_meshopt(S, n, seams=False))
        steps.append(tri_count(S))
        drop_small(S, 8)
        steps.append(tri_count(S))
        return steps
    keep = S.data.copy()
    for k in range(3):
        dec_tris(S, n); steps.append(tri_count(S))
        if tri_count(S) <= n * 1.08:
            break
    keep2 = keep.copy()
    if tri_count(S) > n * 1.15:
        # 4. Runde, Wilde Mähne / Lockenmähne: Collapse blieb bei 88 k / 99 k stehen. Ursache (qa_tmp/b5c/diag_dec.py): Meshy liefert
        # verschmolzene Locken als EINE Fläche mit ~9 000 kleinen Henkeln (V − E + F ≈ −18 000), Collapse erhält die Topologie. Rückfall:
        # meshoptimizer vom unvereinfachten Netz – wählt nur vorhandene Punkte (Lage, UV, Attribute exakt), UV-Nähte bleiben, kein Verschweißen
        old = S.data; S.data = keep; bpy.data.meshes.remove(old)
        steps.append('meshopt')
        steps.append(decimate_meshopt(S, n))
        steps.append(tri_count(S))
        if tri_count(S) > n * 1.15:
            # meshoptimizer mit gesperrten UV-Nähten blieb ebenfalls stehen (Wilde Mähne 161 k: der Meshy-Atlas ist so zerstückelt, dass
            # 392 k von 179 k Punkten auf Nähten liegen). Letzter Weg: ohne Nähte vereinfachen, NEUE UV (Smart UV) – Farbe, Rauheit, Relief
            # und AO kommen dann vollständig aus dem Bake vom 7-Mio-Original (bake_detail), also weiter 1:1 zum Meshy-Modell
            old = S.data; S.data = keep2; bpy.data.meshes.remove(old)
            steps.append('neue-uv')
            steps.append(decimate_meshopt(S, n, seams=False))
            steps.append(tri_count(S))
        else:
            bpy.data.meshes.remove(keep2)
    else:
        bpy.data.meshes.remove(keep); bpy.data.meshes.remove(keep2)
    drop_small(S, 8)
    steps.append(tri_count(S))
    return steps


def drop_islands(S, min_faces=40, min_diag=0.015):
    """Kleine lose Inseln (schwebende Mikro-Splitter, z. B. der dunkle Punkt auf Brusthöhe beim Mann): weniger als `min_faces` Flächen ODER
    kleiner als `min_diag` (Raumdiagonale) – echte Strähnen sind länger."""
    me = S.data
    P = coords(S)
    root = components(S)
    uids, vinv = np.unique(root, return_inverse=True)
    lo = np.full((len(uids), 3), 1e9); hi = np.full((len(uids), 3), -1e9)
    np.minimum.at(lo, vinv, P); np.maximum.at(hi, vinv, P)
    diag = np.linalg.norm(hi - lo, axis=1)
    vi, ls, lt = poly_arrays(me)
    fcomp = vinv[vi[ls]]
    nf = np.bincount(fcomp, minlength=len(uids))
    small = (nf < min_faces) | (diag < min_diag)
    kill = small[fcomp]
    info = {'islands': int(len(uids)), 'removed': int(small.sum()), 'faces_removed': int(kill.sum()),
            'removed_at_z': [round(float(z), 3) for z in ((lo + hi) / 2)[small][:8, 2]]}
    if kill.any():
        bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.where(kill)[0]], context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(me); bm.free(); me.update()
    return info


def clean_normals(ob):
    """Kaputte Custom Split Normals (vom glTF-Import, nach dem Vereinfachen sinnlos) und harte Kanten weg, sauberes Smooth Shading."""
    me = ob.data
    had = bool(getattr(me, 'has_custom_normals', False))
    if had:
        try:
            with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob], selected_editable_objects=[ob]):
                bpy.ops.mesh.customdata_custom_splitnormals_clear()
        except Exception:
            a = me.attributes.get('custom_normal')
            if a is not None:
                me.attributes.remove(a)
    for nm in ('sharp_edge', 'sharp_face'):
        a = me.attributes.get(nm)
        if a is not None:
            me.attributes.remove(a)
    for p in me.polygons:
        p.use_smooth = True
    me.update()
    return {'had_custom_normals': had, 'custom_normals_now': bool(getattr(me, 'has_custom_normals', False))}


# ---------------------------------------------------------------- 4b. Bake: Strähnen-Tiefe vom 7,6-Mio.-Original
def _cycles_gpu(sc):
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for t in ('OPTIX', 'CUDA'):
            try:
                prefs.compute_device_type = t
            except TypeError:
                continue
            prefs.get_devices()
            devs = [d for d in prefs.devices if d.type == t]
            if devs:
                for d in prefs.devices:
                    d.use = d.type == t
                sc.cycles.device = 'GPU'
                return t
    except Exception as e:
        log('gpu nicht verfügbar', e)
    sc.cycles.device = 'CPU'
    return 'CPU'


FRESH_U_MAX = 0.984


def bake_detail(hid, S, T):
    """Normal- (Tangentenraum) und AO-Karte vom Rohmodell (ohne Puppe) auf das Spielnetz S – VOR dem Hautabstand: dann liegt S noch in der
    Original-Fläche und kurze Strahlen (Käfig 3 mm, Weg 8 mm) treffen sicher. Rückgabe (Normal h×w×3, getroffen h×w, AO h×w), unten zuerst."""
    t0 = time.time()
    sc = scene()
    hi0 = load_raw(os.path.join(RAW495, f'hair_{hid}.glb'), f'HI_{hid}')
    raw_attrs(hi0, hid)
    gv = vgreen(hi0)
    me0 = hi0.data
    vi, ls, lt = poly_arrays(me0)
    gc = np.add.reduceat((gv[vi] > 0.5).astype(np.int32), ls)
    gm = np.add.reduceat(gv[vi], ls) / np.maximum(lt, 1)
    keep = ~((gc >= 2) | (gm >= 0.6))
    # Puppe heraus über einen Neuaufbau nur aus Lage-Daten (bmesh auf 7,6 Mio. Flächen wäre zu langsam)
    P0 = np.empty(len(me0.vertices) * 3, np.float32); me0.vertices.foreach_get('co', P0)
    lk = np.repeat(keep, lt)
    nvi = vi[lk]; nlt = lt[keep].astype(np.int32)
    nls = np.zeros(len(nlt), np.int32); nls[1:] = np.cumsum(nlt)[:-1]
    me = bpy.data.meshes.new(f'HI2_{hid}')
    me.vertices.add(len(me0.vertices)); me.vertices.foreach_set('co', P0)
    me.loops.add(len(nvi)); me.loops.foreach_set('vertex_index', nvi)
    me.polygons.add(len(nlt)); me.polygons.foreach_set('loop_start', nls)
    me.update(calc_edges=True)
    fresh = bool(S.get('sk_fresh_uv'))
    if fresh:
        # neue UV am Spielnetz: Farbe und Rauheit kommen mit den Original-UV vom Hochnetz (Emission-Bake)
        uv0 = np.empty(len(me0.loops) * 2, np.float32); me0.uv_layers[0].data.foreach_get('uv', uv0)
        uv0 = uv0.reshape(-1, 2)[lk]
        ul = me.uv_layers.new(name='UVMap'); ul.data.foreach_set('uv', uv0.ravel())
    me.transform(Matrix([list(r) for r in T]))
    try:
        me.shade_smooth()
    except Exception:
        for p in me.polygons:
            p.use_smooth = True
    hi = bpy.data.objects.new(f'HI2_{hid}', me); sc.collection.objects.link(hi)
    bpy.data.objects.remove(hi0)
    if me0.users == 0:
        bpy.data.meshes.remove(me0)
    info = {'high_faces': int(len(nlt)), 'high_green_removed': int((~keep).sum()), 'prep_s': round(time.time() - t0, 1)}
    log('bake hoch', info)
    # Szene: nur Hoch- und Spielnetz rendern; das Spielnetz wirft keine Schatten/AO auf die Strähnen
    prev_engine = sc.render.engine
    sc.render.engine = 'CYCLES'
    info['device'] = _cycles_gpu(sc)
    sc.cycles.samples = AO_SAMPLES
    w = sc.world or bpy.data.worlds.new('SK_World'); sc.world = w
    w.light_settings.distance = AO_DIST
    hidden = []
    for o in sc.objects:
        if o not in (S, hi) and not o.hide_render:
            o.hide_render = True; hidden.append(o)
    for a in ('visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_shadow', 'visible_volume_scatter'):
        if hasattr(S, a):
            setattr(S, a, False)
    show(S, True); show(hi, True)
    mat = bpy.data.materials.new('SK_bake'); mat.use_nodes = True
    S.data.materials.clear(); S.data.materials.append(mat)
    nt = mat.node_tree
    tex = nt.nodes.new('ShaderNodeTexImage')
    nt.nodes.active = tex
    out = {}
    N = BAKE_SIZE
    for kind, fill in (('NORMAL', (0.5, 0.5, 1.0, 0.0)), ('AO', (1.0, 1.0, 1.0, 0.0))):
        img = bpy.data.images.new(f'bk_{kind}', N, N, alpha=True, float_buffer=True)
        img.colorspace_settings.name = 'Non-Color'
        img.pixels.foreach_set(np.tile(np.array(fill, np.float32), N * N))
        tex.image = img
        for o in bpy.context.view_layer.objects:
            o.select_set(False)
        hi.select_set(True); S.select_set(True)
        bpy.context.view_layer.objects.active = S
        t1 = time.time()
        kw = dict(type=kind, use_selected_to_active=True, cage_extrusion=BAKE_EXTRUDE, max_ray_distance=BAKE_RAY, margin=12, margin_type='ADJACENT_FACES', use_clear=False,
                  target='IMAGE_TEXTURES')
        if kind == 'NORMAL':
            kw['normal_space'] = 'TANGENT'
        bpy.ops.object.bake(**kw)
        a = np.empty(N * N * 4, np.float32); img.pixels.foreach_get(a)
        out[kind] = a.reshape(N, N, 4)
        info[f'{kind.lower()}_s'] = round(time.time() - t1, 1)
        bpy.data.images.remove(img)
    if fresh:
        # Farbe und Rauheit (gespeicherte Werte, Non-Color) als Emission vom Hochnetz in die neue UV; leer = schwarz (gilt in maps_1to1 als Grund)
        src_dir = os.path.join(TMP, f'hair_{hid}_src'); os.makedirs(src_dir, exist_ok=True)
        hm = bpy.data.materials.new('SK_hi_emit'); hm.use_nodes = True
        hn = hm.node_tree; hn.nodes.clear()
        htex = hn.nodes.new('ShaderNodeTexImage'); hem = hn.nodes.new('ShaderNodeEmission'); hout = hn.nodes.new('ShaderNodeOutputMaterial')
        hn.links.new(htex.outputs['Color'], hem.inputs['Color']); hn.links.new(hem.outputs['Emission'], hout.inputs['Surface'])
        hi.data.materials.append(hm)
        sc.cycles.samples = 4
        rawd = os.path.join(RAW495, f'hair_{hid}_textures')
        for fn in ('base_color.png', 'roughness.png'):
            simg = bpy.data.images.load(os.path.join(rawd, fn), check_existing=False); simg.colorspace_settings.name = 'Non-Color'
            htex.image = simg
            img = bpy.data.images.new(f'bk_{fn}', N, N, alpha=True, float_buffer=True)
            img.colorspace_settings.name = 'Non-Color'
            img.pixels.foreach_set(np.tile(np.array((0, 0, 0, 0), np.float32), N * N))
            tex.image = img
            for o in bpy.context.view_layer.objects:
                o.select_set(False)
            hi.select_set(True); S.select_set(True)
            bpy.context.view_layer.objects.active = S
            t1 = time.time()
            bpy.ops.object.bake(type='EMIT', use_selected_to_active=True, cage_extrusion=BAKE_EXTRUDE, max_ray_distance=BAKE_RAY, margin=12,
                                margin_type='ADJACENT_FACES', use_clear=False, target='IMAGE_TEXTURES')
            a = np.empty(N * N * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(N, N, 4)
            a[..., 3] = 1.0
            save_map(a, os.path.join(src_dir, fn))
            info[f'emit_{fn[:-4]}_s'] = round(time.time() - t1, 1)
            bpy.data.images.remove(img); bpy.data.images.remove(simg)
        flat = np.zeros((N, N, 4), np.float32); flat[..., 0] = 0.5; flat[..., 1] = 0.5; flat[..., 2] = 1.0; flat[..., 3] = 1.0
        save_map(flat, os.path.join(src_dir, 'normal.png'))
        hi.data.materials.clear(); bpy.data.materials.remove(hm)
        sc.cycles.samples = AO_SAMPLES
        info['src_dir'] = src_dir
    nb = out['NORMAL']; ao = out['AO']
    # beschrieben = Alpha gesetzt oder Wert ≠ Vorbelegung (je nach Blender-Fassung setzt der Bake das Alpha nicht)
    cov = (nb[..., 3] > 0.5) | (np.abs(nb[..., :3] - np.array([0.5, 0.5, 1.0], np.float32)).max(-1) > 1e-4)
    vec = nb[..., :3] * 2 - 1
    ln = np.linalg.norm(vec, axis=-1)
    hit = cov & (ln > 0.5) & (vec[..., 2] > 0.05)
    info['covered_px'] = int(cov.sum()); info['miss_share'] = round(float(1 - hit.sum() / max(cov.sum(), 1)), 4)
    aoh = ao[..., 0][hit]
    info['ao_p10_p50_p90'] = [round(float(np.percentile(aoh, q)), 3) for q in (10, 50, 90)] if aoh.size else None
    # Aufräumen
    for o in hidden:
        o.hide_render = False
    S.data.materials.clear()
    bpy.data.materials.remove(mat)
    bpy.data.objects.remove(hi); bpy.data.meshes.remove(me)
    sc.render.engine = prev_engine
    log('bake fertig', info)
    # Prüfbilder (512 px): AO, Normal, Fehltreffer rot
    try:
        dg = np.zeros((N, N, 4), np.float32); dg[..., 3] = 1
        dg[..., :3] = ao[..., :1]
        miss = cov & ~hit
        dg[miss] = (1, 0, 0, 1)
        for nm_, arr in (('ao', dg), ('nrm', np.dstack([nb[..., :3], np.ones((N, N, 1), np.float32)]))):
            im = bpy.data.images.new(f'dg_{nm_}', N, N, alpha=True); im.pixels.foreach_set(arr.ravel())
            im.scale(512, 512)
            im.filepath_raw = os.path.join(B5C, 'diag', f'{hid}_bake_{nm_}.png'); im.file_format = 'PNG'; im.save()
            bpy.data.images.remove(im)
    except Exception as e:
        log('pruefbild fehlgeschlagen', e)
    nrm = nb[..., :3].copy()
    nrm[~hit] = (0.5, 0.5, 1.0)
    aom = ao[..., 0].copy()
    aom[~hit] = np.nan
    return (nrm, hit, aom), info


# ---------------------------------------------------------------- 5. Abstand: Ruhelage + Editor-Haltung
def pose_mats(g):
    raw = json.load(open(POSE_FILE))[g]
    out = {}
    for nm, el in raw.items():
        Mt = np.array(el, float).reshape(4, 4).T          # three: Spalten-Reihenfolge
        out[nm] = (C3 @ Mt[:3, :3] @ C3.T, C3 @ Mt[:3, 3])
    return out


def hair_weights(P, g):
    arm = bpy.data.objects[f'SK_Arm_{g}']
    hz = (arm.matrix_world @ arm.data.bones['J_Bip_C_Head'].head_local).z
    t_ = np.clip((hz - P[:, 2]) / 0.14, 0, 1)
    return {'J_Bip_C_Head': 1 - t_, 'J_Bip_C_Neck': t_ * 0.5, 'J_Bip_C_UpperChest': t_ * 0.5}


def lbs(P, W, mats):
    out = np.zeros_like(P); A = np.zeros((len(P), 3, 3))
    for nm, w in W.items():
        R, t = mats[nm]
        out += w[:, None] * (P @ R.T + t)
        A += w[:, None, None] * R
    return out, A


def posed_body(g, mats):
    bd = body_data(g)
    names = bd['names']
    Wb = bd['W'].astype(np.float64).copy()
    # Brust-Knochen (J_Sec_*_Bust*) bewegen sich in der Ruhehaltung mit dem oberen Brustkorb: dorthin umlegen, sonst fehlen sie in der Haltung
    if 'J_Bip_C_UpperChest' in names:
        uc = names.index('J_Bip_C_UpperChest')
        for j, nm in enumerate(names):
            if 'Bust' in nm:
                Wb[:, uc] += Wb[:, j]; Wb[:, j] = 0
    cols = [names.index(n) for n in mats if n in names]
    share = Wb[:, cols].sum(1) / np.maximum(Wb.sum(1), 1e-9)
    ok = share > 0.99
    W = {names[c]: np.where(ok, Wb[:, c] / np.maximum(Wb.sum(1), 1e-9), 0) for c in cols}
    Pp, _ = lbs(bd['P'], W, mats)
    T = bd['T'][ok[bd['T']].all(1)]
    return BVHTree.FromPolygons([tuple(p) for p in Pp], [tuple(t) for t in T]), int(ok.sum())


def clearance_fix(S, g, rounds=16, sigma=0.008):
    """Frau-Pilot: Strähnen stecken in der Ruhelage bis 7 cm in Schulter und Brust. Mit festem σ 8 mm und harter Einzelpunkt-Verschiebung
    entstanden Splitter (harte Spitzen über der Schulter). Jetzt: 10 Runden weiches Feld (σ 24 mm → 8 mm, entlang der Strähnen-Kanten
    geglättet), danach 6 Feinrunden (σ 5 mm); eine harte Einzelpunkt-Verschiebung nur noch bis 4 mm (größere Sprünge = sichtbare Spitze)."""
    B = base(g)
    mats = pose_mats(g)
    bvhp, nposed = posed_body(g, mats)
    hist = []
    for r in range(rounds):
        P = coords(S)
        Wh = hair_weights(P, g)
        Pp, A = lbs(P, Wh, mats)
        need = np.zeros(len(P)); D = np.zeros_like(P)
        Ai = np.linalg.inv(A)
        nb = npz = 0
        for i in range(len(P)):
            sd, loc, nor = B.signed(Vector(P[i]))
            nb_ = CLEAR - sd if loc is not None else 0.0
            loc2, nor2, fi, d2 = bvhp.find_nearest(Vector(Pp[i]))
            np_ = 0.0
            if loc2 is not None:
                s2 = (Vector(Pp[i]) - loc2).dot(nor2)
                sd2 = d2 if s2 >= 0 else -d2
                np_ = CLEAR - sd2
            if nb_ <= 0 and np_ <= 0:
                continue
            if np_ > nb_:
                v = Ai[i] @ (np.array(nor2[:]) * np_); need[i] = np_; npz += 1
            else:
                v = np.array(nor[:]) * nb_; need[i] = nb_; nb += 1
            n = np.linalg.norm(v)
            if n > MAXP:
                v *= MAXP / n
            D[i] = v
        m = need > 0
        hist.append((r, int(m.sum()), nb, npz, round(float(need.max()) * 1000, 2) if m.any() else 0))
        log('abstand runde', hist[-1])
        if not m.any() or need.max() < 0.0003:
            break
        fine = r >= 10
        sig = 0.005 if fine else max(sigma, 0.024 * 0.72 ** r)
        field = kernel_field(P[m], D[m], P, sig, eps=0.002 if fine else 0.01)
        field = group_smooth(S, field, 2 if fine else 4, 0.5)
        if fine:
            # Feinarbeit: der Punkt selbst bekommt mindestens seine eigene Verschiebung – nur bis 4 mm (sonst eine sichtbare Spitze)
            own = np.zeros_like(P); own[m] = D[m]
            no = np.linalg.norm(own, axis=1)
            big = (no > np.linalg.norm(field, axis=1)) & (no <= 0.004)
            field[big] = own[big]
        set_coords(S, P + field)
    return {'rounds': hist, 'posed_body_verts': nposed}


# ---------------------------------------------------------------- 6./7. Karten 1:1 und Kappen-Block
def free_block(green_px, uv_px, size_px=24):
    """Quadrat aus reinem Puppen-Grün (dort liegt kein Haar mehr), in das kein Strähnen-UV fällt: Rückgabe (x0, y0) in Bildpunkten."""
    h, w = green_px.shape
    # Abstand zum Nicht-Grün (Erosion in Runden)
    m = green_px.copy(); depth = np.zeros((h, w), np.int32)
    for k in range(1, 40):
        e = m.copy()
        e[1:, :] &= m[:-1, :]; e[:-1, :] &= m[1:, :]; e[:, 1:] &= m[:, :-1]; e[:, :-1] &= m[:, 1:]
        depth[e] = k
        m = e
        if not m.any():
            break
    occ = np.zeros((h, w), bool)
    xs = np.clip(uv_px[:, 0], 0, w - 1); ys = np.clip(uv_px[:, 1], 0, h - 1)
    occ[ys, xs] = True
    cand = np.argwhere(depth >= size_px // 2 + 2)
    rng = np.random.default_rng(5)
    for j in rng.permutation(len(cand))[:4000]:
        y, x = cand[j]
        y0, x0 = y - size_px // 2, x - size_px // 2
        if y0 < 0 or x0 < 0 or y0 + size_px > h or x0 + size_px > w:
            continue
        if not occ[y0 - 4:y0 + size_px + 4, x0 - 4:x0 + size_px + 4].any():
            return int(x0), int(y0)
    return None


def maps_1to1(hid, L, n_hair_faces, rec, baked=None, raw_dir=None):
    """Original-Karten in Originalgröße: Farbe → Graustufen (Luminanz), Relief 1:1, ORM aus der Original-Rauheit. Kappe → eigener Block.
    raw_dir: neu abgewickelte Frisuren (Frische-UV) bringen ihre vom Original gebackenen Karten mit; der Kappen-Block liegt im freien rechten Rand."""
    raw = raw_dir or os.path.join(RAW495, f'hair_{hid}_textures')
    col = load_map(os.path.join(raw, 'base_color.png'))
    nrm = load_map(os.path.join(raw, 'normal.png'))
    rgh = load_map(os.path.join(raw, 'roughness.png'))
    h, w = col.shape[:2]
    rgb = col[..., :3]
    hh, ss, vv = rgb_to_hsv(rgb)
    green_px = (hh > 0.22) & (hh < 0.46) & (ss > 0.5) & (vv > 0.08)
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722])
    me = L.data
    vi, ls, lt = poly_arrays(me)
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    hair_loops = ls[n_hair_faces - 1] + lt[n_hair_faces - 1] if n_hair_faces else 0
    uvh = uv[:hair_loops]
    px = np.stack([(uvh[:, 0] % 1.0) * w, (uvh[:, 1] % 1.0) * h], 1).astype(np.int32)
    hair_lum = lum[np.clip(px[:, 1], 0, h - 1), np.clip(px[:, 0], 0, w - 1)]
    stats = {'size': w, 'green_px_share': round(float(green_px.mean()), 3), 'hair_lum_median': round(float(np.median(hair_lum)), 3),
             'hair_lum_p10_p90': [round(float(np.percentile(hair_lum, 10)), 3), round(float(np.percentile(hair_lum, 90)), 3)],
             'hair_loops_on_green': round(float(green_px[np.clip(px[:, 1], 0, h - 1), np.clip(px[:, 0], 0, w - 1)].mean()), 3)}
    # Graustufen: Verlauf der Original-Luminanz 1:1, nur der Gesamtpegel auf den Haar-Maßstab des Spiels (Median 0,5 wie alle Frisuren; das
    # Spiel rechnet Karte × Haarfarbe × 2,2) – sonst wäre schwarzes Haar grau und blondes überstrahlt. Puppen-Grün und leerer Atlas-Grund
    # (fast schwarz) bekommen den mittleren Haarton: Dreiecke, deren UV beim Vereinfachen über eine Naht gemittelt wurden, greifen dort hinein
    med = float(np.median(hair_lum))
    k = 0.5 / max(med, 1e-3)
    stats['lum_scale'] = round(k, 3)
    gray = np.clip(lum * k, 0.03, 0.95)
    bg = vv < 0.02
    stats['bg_px_share'] = round(float(bg.mean()), 3)
    gray[green_px | bg] = 0.5
    rough = np.clip(rgh[..., 0], 0.55, 1.0)
    rough[green_px | bg] = float(np.median(rough[~(green_px | bg)])) if (~(green_px | bg)).any() else 0.6
    nrm3_fix = green_px | bg
    # Kappe: freier Block
    blk = free_block(green_px, px, 24) if raw_dir is None else (w - 28, 4)
    stats['cap_block'] = blk
    stats['fresh_uv'] = raw_dir is not None
    nrm3 = nrm[..., :3].copy()
    nrm3[nrm3_fix] = (0.5, 0.5, 1.0)
    if baked is not None:
        # Gebackene Strähnen-Tiefe statt der leeren Meshy-Karten: Normal 1:1, AO in die Graustufen (dunkle Rillen zwischen Strähnen und
        # Zopfwindungen, helle Kämme), danach wieder Median 0,5 auf dem Haar – das Umfärben (Karte × Haarfarbe × 2,2) bleibt gleich
        bn, bhit, bao = baked
        assert bn.shape[:2] == (h, w), (bn.shape, h, w)
        nrm3[bhit] = bn[bhit]
        med_ao = float(np.nanmedian(bao[bhit])) if bhit.any() else 1.0
        f = np.ones_like(gray)
        # Kurve weich: Frau-Pilot mit Exponent 0,85 / Boden 0,2 hatte harte, fast schwarze Flecken an Schläfe und Ohr (AO-p10 0,05)
        f[bhit] = np.clip(bao[bhit] / max(med_ao, 1e-3), 0.45, 1.4) ** 0.6     # 3. Runde: Boden höher, Kurve weicher (keine schwarzen Rillen)
        tw = TEX_TWEAK.get(hid)
        if tw:
            # 5. Runde: Strähnen trennen sich auch in Schwarz – die KÄMME werden heller (AO über dem Mittel gespreizt), die Rillen nur maßvoll tiefer
            x = bao[bhit] / max(med_ao, 1e-3)
            f[bhit] = np.where(x < 1, np.clip(x, tw['lo'], 1.0) ** tw['p_lo'], np.clip(1 + (x - 1) * tw['gain'], 1.0, tw['hi']))
            stats['tex_tweak'] = tw
        g2 = gray * f
        py_, px_ = np.clip(px[:, 1], 0, h - 1), np.clip(px[:, 0], 0, w - 1)
        k2 = 0.5 / max(float(np.median(g2[py_, px_])), 1e-3)
        gray = np.clip(g2 * k2, 0.04, 0.95)
        gh = gray[py_, px_]
        stats['ao_median'] = round(med_ao, 3)
        stats['gray_after_ao_p10_p50_p90'] = [round(float(np.percentile(gh, q)), 3) for q in (10, 50, 90)]
        stats['baked_px'] = int(bhit.sum())
    if blk is not None and n_hair_faces < len(ls):
        x0, y0 = blk
        cap_gray = 0.48                  # 3. Runde: Unterkappe fast so hell wie das Haar (Mittel nach AO 0,50) – sie füllt die Ohr-Mulde
        gray[y0:y0 + 24, x0:x0 + 24] = cap_gray
        nrm3[y0:y0 + 24, x0:x0 + 24] = (0.5, 0.5, 1.0)
        rough[y0:y0 + 24, x0:x0 + 24] = 0.62
        stats['cap_gray'] = round(cap_gray, 3)
        # Kappen-Ecken: ebene Projektion (x, z) in den Block (Rand 4 px), damit die UV-Ableitung nicht 0 ist
        P = coords(L)
        cl0 = int(hair_loops)
        cvi = vi[cl0:]
        cp = P[cvi]
        lo = cp.min(0); span = np.maximum(cp.max(0) - lo, 1e-6)
        u = (x0 + 4 + (cp[:, 0] - lo[0]) / span[0] * 16) / w
        v = (y0 + 4 + (cp[:, 2] - lo[2]) / span[2] * 16) / h
        uv[cl0:] = np.stack([u, v], 1)
        me.uv_layers[0].data.foreach_set('uv', uv.ravel())
    one = np.ones((h, w, 1), np.float32)
    out = os.path.join(TMP, f'hair_{hid}')
    os.makedirs(out, exist_ok=True)
    save_map(np.dstack([np.repeat(gray[..., None], 3, 2), one]), os.path.join(out, f'hair_{hid}_col.png'))
    save_map(np.dstack([nrm3, one]), os.path.join(out, f'hair_{hid}_nrm.png'))
    save_map(np.dstack([one, rough[..., None], np.zeros_like(one), one]), os.path.join(out, f'hair_{hid}_orm.png'))
    stats['rough_mean'] = round(float(rough.mean()), 3)
    stats['col_sat_max'] = 0.0
    return stats


# ---------------------------------------------------------------- 5b. Haaransatz (Piloten, 3. Runde)
def weld_edges(ob):
    """Lage-Gruppen (UV-Naht-Zwillinge zusammen) und die Kanten im Gruppenraum samt Anzahl angrenzender Flächen."""
    w = weld_map(ob)
    me = ob.data
    vi, ls, lt = poly_arrays(me)
    E = []
    for f in range(len(ls)):
        r = vi[ls[f]:ls[f] + lt[f]]
        for k in range(len(r)):
            E.append((w[r[k]], w[r[(k + 1) % len(r)]]))
    E = np.sort(np.array(E, np.int64), 1)
    E = E[E[:, 0] != E[:, 1]]
    ue, cnt = np.unique(E, axis=0, return_counts=True)
    return w, ue, cnt


# Ruhige Stirnlinie je Frisur (4. Runde): Soll-Höhe über der Schädelmitte in mm als Bogen  mitte − k · Azimut²  (Azimut in Grad, 0 = vorn).
# Die gemessene Kante (tiefster Haarpunkt nahe der Haut je 2,5°-Fach) wird nur nach UNTEN gezogen, nie angehoben; die Verschiebung klingt über
# `reach` nach oben ab und bleibt auf der Haut (Abstand zur Haut erhalten).
HAIRLINE_PROFILE = {
    # 5. Runde: Delle in der Mitte 4,5 mm tiefer ausgeglichen (Bogen flacher: bei ±40° dieselbe Höhe wie vorher 52 − 0,0085 · Az²)
    'f_pirate_braidwaves': dict(mid=45.0, k=0.005, az_max=80.0, reach=0.075, sigma=12.0),
    # 5. Runde: KEIN Bogen für den Geflochtenen Zopf – er zog die Kante am Scheitel bis 30 mm herunter und zerknitterte die Strähnen (verworfen)
    # 5. Runde: nach dem Vorziehen (FIT_TWEAK pull) bleiben die Geheimratsecken über der Mitte – der Bogen holt sie herunter
    'm_corsair_waves': dict(mid=58.5, k=0.003, az_max=60.0, reach=0.06, sigma=9.0),
    'm_noble_slickback': dict(mid=55.0, k=0.002, az_max=55.0, reach=0.06, sigma=9.0),
}


def hairline_profile(P, B, C, prof):
    rel = P - C
    az = np.degrees(np.arctan2(rel[:, 0], rel[:, 1]))
    amax = prof['az_max']
    front = (np.abs(az) < amax + 12) & (rel[:, 2] > -0.04) & (rel[:, 2] < 0.13)
    idx = np.where(front)[0]
    d = np.full(len(P), 1.0)
    for i in idx:
        d[i] = B.signed(Vector(P[i]))[0]
    near = front & (d < 0.008)
    bins = np.arange(-amax - 10, amax + 10.01, 2.5)
    edge = np.full(len(bins), np.nan)
    for j, a in enumerate(bins):
        m = near & (np.abs(az - a) < 1.25)
        if m.any():
            edge[j] = rel[m, 2].min() * 1000
    ok = ~np.isnan(edge)
    edge = np.interp(bins, bins[ok], edge[ok])
    curve = prof['mid'] - prof['k'] * bins ** 2
    tgt = np.minimum(curve, edge)
    # weicher Verlauf längs der Stirn, aber nie über dem Bogen und nie über der heutigen Kante
    kern = np.exp(-0.5 * ((bins[:, None] - bins[None, :]) / prof['sigma']) ** 2)
    sm = (kern @ tgt) / kern.sum(1)
    tgt = np.minimum(np.minimum(sm, curve), edge)
    delta = np.clip(edge - tgt, 0, None)                          # mm nach unten
    delta *= np.clip((amax - np.abs(bins)) / 12.0, 0, 1)
    dv = np.interp(az, bins, delta) / 1000
    ev = np.interp(az, bins, edge) / 1000
    s = np.clip((rel[:, 2] - ev) / prof['reach'], 0, 1)
    w = 1 - s * s * (3 - 2 * s)
    w = np.where(front, w, 0.0)
    mv = dv * w
    out = P.copy()
    n = 0
    for i in np.where(mv > 1e-4)[0]:
        q = P[i].copy(); q[2] -= mv[i]
        sd, loc, nr = B.signed(Vector(q))
        if loc is None:
            continue
        keep = max(d[i], CLEAR) if d[i] < 0.5 else CLEAR
        out[i] = np.array(loc[:]) + np.array(nr[:]) * keep if sd < keep else q
        n += 1
    return out, {'hl_moved_verts': n, 'hl_shift_mm_max': round(float(delta.max()), 1),
                 'hl_edge_mm': [round(float(x), 1) for x in edge[::4]], 'hl_target_mm': [round(float(x), 1) for x in tgt[::4]]}


def hairline_c(S, g, hid='', prof_override=None):
    """Stirnansatz: (1) Frau – der vordere Haaransatz rückt über ein weiches Gitter 5 mm tiefer und 1,5 mm nach vorn (die Stirn wirkte zu hoch);
    (2) die Zacken am Rand (offene Strähnen-Enden, wo die grüne Puppe ausgeschnitten wurde) werden längs des Rands geglättet – nur die
    Randpunkte vorn zwischen den Schläfen, im Gruppenraum (UV-Nähte reißen nicht auf)."""
    B = base(g)
    mk = B.mk
    C = mk['skull'][0]
    HL = mk['hairline']
    ear_y = mk['earL'][1]
    P = coords(S)
    info = {}
    rel = P - C
    az = np.degrees(np.arctan2(rel[:, 0], rel[:, 1]))
    prof = prof_override if prof_override is not None else HAIRLINE_PROFILE.get(hid)
    if prof is not None and prof.get('mid') is not None:
        P, pinf = hairline_profile(P, B, C, prof)
        info.update(pinf)
        rel = P - C
        az = np.degrees(np.arctan2(rel[:, 0], rel[:, 1]))
    wm, ue, cnt = weld_edges(S)
    nG = int(wm.max()) + 1
    G = np.zeros((nG, 3)); c = np.bincount(wm, minlength=nG).astype(float)
    np.add.at(G, wm, P); G /= np.maximum(c, 1)[:, None]
    bE = ue[cnt == 1]
    relG = G - C
    azG = np.degrees(np.arctan2(relG[:, 0], relG[:, 1]))
    front = (G[:, 1] > ear_y + 0.01) & (np.abs(azG) < 80) & (G[:, 2] > HL - 0.05) & (G[:, 2] < HL + 0.06)
    nb = [[] for _ in range(nG)]
    for x, y in bE:
        nb[x].append(y); nb[y].append(x)
    ids = [i for i in np.where(front)[0] if len(nb[i]) == 2]
    moved = 0.0
    for _ in range(8):
        G2 = G.copy()
        for i in ids:
            m = (G[nb[i][0]] + G[nb[i][1]]) * 0.5
            G2[i] = G[i] + (m - G[i]) * 0.5
        moved = max(moved, float(np.abs(G2 - G).max()))
        G = G2
    P2 = G[wm]
    sel = np.zeros(len(P), bool)
    sel[np.isin(wm, ids)] = True
    P[sel] = P2[sel]
    set_coords(S, P)
    info['edge_verts'] = len(ids)
    return info


# ---------------------------------------------------------------- 5c. Passform-Feinschliff je Frisur (5. Runde, 0 Credits)
# Weiche Raum-Verformungen NACH dem Bake (die Karten bleiben gültig) und VOR Stirnlinie, Hautabstand, Unterkappe, Formschlüsseln und Hut-Fassung –
# die leiten sich danach alle neu ab. Bausteine:
#   tilt   Grad um die Ohr-Achse durch die Schädelmitte (+ = Stirnpartie hebt sich, Hinterkopf senkt sich)
#   shell  Haar-DICKE über der Kopfhaut je Zone (all/side/top/front/back/corner/brow): (Faktor, Abzug in m). Der Schädel selbst bleibt, nur das
#          Volumen darüber schrumpft – ein gleichmäßiges Verkleinern um die Kopfmitte würde das Haar in den Schädel schieben
#   low    hängendes Haar unter dem Kopf: waagrechter Maßstab (x, y) um die Kopfachse
#   pull   Haaransatz und Schläfen gleiten auf der Haut nach vorn/unten (mm, weicher Kegel um die Stirn-Richtung; mid_mm = Zuschlag in der Mitte)
FIT_TWEAK = {
    # Mann (Seilzöpfe und Halb gebunden sind abgenommen: kein Eintrag)
    'm_corsair_waves': dict(pull=dict(mm=7.0), shell={'side': (1.0, 0.0025)}),
    'm_noble_slickback': dict(pull=dict(mm=6.5), shell={'side': (1.0, 0.0025)}),
    'm_rogue_crop': dict(shell={'top': (0.62, 0.0), 'brow': (0.62, 0.0), 'front': (0.72, 0.0)}),
    'm_curly_medium': dict(shell={'corner': (0.70, 0.0), 'top': (0.92, 0.0), 'side': (0.93, 0.0)}),
    'm_wild_mane': dict(shell={'side': (0.85, 0.0)}, low=(0.93, 1.0)),
    # Frau (Pferdeschwanz ist abgenommen: kein Eintrag; Zopfkranz nur über HAIRLINE_PROFILE)
    'f_side_swept_long': dict(shell={'all': (0.82, 0.0)}, low=(0.94, 0.97), pull=dict(mm=7.5, mid_mm=2.0)),
    'f_layered_mid': dict(pull=dict(mm=7.0, mid_mm=2.5, mid_sig=12.0)),
    'f_long_braid': dict(pull=dict(mm=7.0)),
    'f_curly_long': dict(shell={'all': (0.80, 0.0)}, low=(0.91, 0.95), pull=dict(mm=6.0)),
    'f_corsair_bun': dict(tilt=4.5, shell={'all': (0.72, 0.0)}, low=(0.90, 0.93)),
}
HAT_UNDER = {'m_wild_mane': (0.09, 0.25)}   # Hut-Fassung: (Tiefe m unter der Kronenkante, Dicken-Faktor an der Kante) – Haar unter der Krempe liegt flacher an
# Graustufen aus der AO je Frisur: lo/p_lo = Boden und Kurve der Rillen, gain/hi = Kämme heller
TEX_TWEAK = {'m_wild_mane': dict(lo=0.45, p_lo=0.6, gain=2.2, hi=1.6), 'f_curly_long': dict(lo=0.36, p_lo=0.8, gain=2.4, hi=1.65)}


def _ss(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


_RMAP = {}


def skull_rmap(g, na=96, ne=49):
    """Schädelradius je Richtung aus der Schädelmitte (Strahl von innen an die Kopfhaut; die Ohrmuschel zählt so nicht mit). Wo innere Teile
    (Mund, Augen) zuerst getroffen würden oder nichts liegt, gilt das Mess-Ellipsoid. Raster Azimut × Höhe, geglättet."""
    if g in _RMAP:
        return _RMAP[g]
    B = base(g)
    C, R = (np.array(x, float) for x in B.mk['skull'])
    az = -np.pi + np.arange(na) * 2 * np.pi / na
    el = np.linspace(-np.pi / 2, np.pi / 2, ne)
    Mr = np.zeros((ne, na)); miss = 0
    for j, e in enumerate(el):
        for i, a in enumerate(az):
            u = np.array([math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)])
            re = 1.0 / float(np.linalg.norm(u / R))
            t0 = 0.0; r = None
            for _ in range(8):
                hit = B.bvh_face.ray_cast(Vector(C + u * t0), Vector(u), 0.3)
                if hit[0] is None:
                    break
                t = t0 + hit[3]
                if t >= 0.6 * re:
                    r = t
                    break
                t0 = t + 1e-4
            if r is None or r > 1.35 * re or e < -0.9:
                r = re; miss += 1
            Mr[j, i] = r
    for _ in range(2):
        Mr = 0.25 * np.roll(Mr, 1, 1) + 0.5 * Mr + 0.25 * np.roll(Mr, -1, 1)
        Mv = Mr.copy(); Mv[1:-1] = 0.25 * Mr[:-2] + 0.5 * Mr[1:-1] + 0.25 * Mr[2:]
        Mr = Mv
    log('schaedelradius', g, 'ersatz', miss, 'von', na * ne)
    _RMAP[g] = (na, ne, Mr)
    return _RMAP[g]


def skull_r(g, rel):
    na, ne, Mr = skull_rmap(g)
    r = np.maximum(np.linalg.norm(rel, axis=1), 1e-9)
    fa = (np.arctan2(rel[:, 0], rel[:, 1]) + np.pi) / (2 * np.pi) * na
    i0 = np.floor(fa).astype(int); ta = fa - i0; i0 %= na; i1 = (i0 + 1) % na
    fe = (np.arcsin(np.clip(rel[:, 2] / r, -1, 1)) + np.pi / 2) / np.pi * (ne - 1)
    j0 = np.clip(np.floor(fe).astype(int), 0, ne - 2); te = fe - j0
    return (Mr[j0, i0] * (1 - ta) + Mr[j0, i1] * ta) * (1 - te) + (Mr[j0 + 1, i0] * (1 - ta) + Mr[j0 + 1, i1] * ta) * te


def zone_w(U):
    ux, uy, uz = U[:, 0], U[:, 1], U[:, 2]
    up = np.clip(uz, 0, 1); fr = np.clip(uy, 0, 1)
    return {'all': np.ones(len(U)), 'side': ux ** 2, 'top': up ** 2, 'front': fr ** 2, 'back': np.clip(-uy, 0, 1) ** 2,
            'corner': (2 * np.abs(ux) * up) ** 2, 'brow': (2 * fr * up) ** 2}


def shell_stats(P, g):
    """Haar-Dicke über der Kopfhaut je Zone in mm (p50, p90) – nur Punkte im Kopfbereich mit Zonen-Gewicht > 0,6."""
    C = np.array(base(g).mk['skull'][0], float)
    rel = P - C
    r = np.maximum(np.linalg.norm(rel, axis=1), 1e-9)
    t = r - skull_r(g, rel)
    W = zone_w(rel / r[:, None])
    head = rel[:, 2] > -0.04
    out = {}
    for zn in ('top', 'side', 'front', 'back', 'corner', 'brow'):
        m = head & (W[zn] > 0.6)
        out[zn] = [round(float(np.percentile(t[m], q)) * 1000, 1) for q in (50, 90)] if m.sum() > 20 else None
    low = (rel[:, 2] < -0.08)
    out['low_halfwidth_p95'] = round(float(np.percentile(np.abs(rel[low, 0]), 95)) * 1000, 1) if low.sum() > 20 else None
    out['width_p99'] = round(float(np.percentile(np.abs(rel[:, 0]), 99)) * 2000, 1)
    out['top_z_max'] = round(float(rel[:, 2].max()) * 1000, 1)
    return out


def hairline_edge(P, B, C, amax=80.0, near=0.008):
    """Vordere Haarkante: tiefster hautnaher Haarpunkt je 2,5°-Fach, in mm über der Schädelmitte. Rückgabe (Fächer, Kante, Azimut, Abstand, vorn)."""
    rel = P - C
    az = np.degrees(np.arctan2(rel[:, 0], rel[:, 1]))
    front = (np.abs(az) < amax + 12) & (rel[:, 2] > -0.04) & (rel[:, 2] < 0.13)
    d = np.full(len(P), 1.0)
    for i in np.where(front)[0]:
        d[i] = B.signed(Vector(P[i]))[0]
    nearm = front & (d < near)
    bins = np.arange(-amax - 10, amax + 10.01, 2.5)
    edge = np.full(len(bins), np.nan)
    for j, a in enumerate(bins):
        m = nearm & (np.abs(az - a) < 1.25)
        if m.any():
            edge[j] = rel[m, 2].min() * 1000
    ok = ~np.isnan(edge)
    if ok.sum() >= 2:
        edge = np.interp(bins, bins[ok], edge[ok])
    return bins, edge, az, d, front


def edge_brief(P, g):
    B = base(g)
    bins, edge, _, _, _ = hairline_edge(P, B, np.array(B.mk['skull'][0], float))
    return {int(a): round(float(np.interp(a, bins, edge)), 1) for a in (-60, -40, -20, -10, 0, 10, 20, 40, 60)}


def front_pull(P, B, C, pl):
    rel = P - C
    r = np.maximum(np.linalg.norm(rel, axis=1), 1e-9)
    az = np.degrees(np.arctan2(rel[:, 0], rel[:, 1]))
    el = np.degrees(np.arcsin(np.clip(rel[:, 2] / r, -1, 1)))
    a = np.hypot(az / pl.get('az_w', 95.0), (el - pl.get('el0', 30.0)) / pl.get('el_w', 50.0))
    w = 1 - _ss(pl.get('core', 0.45), 1.0, a)
    mm = pl.get('mm', 0.0) + pl.get('mid_mm', 0.0) * np.exp(-0.5 * (az / pl.get('mid_sig', 14.0)) ** 2)
    v = np.array(pl.get('dir', (0.0, 0.5, -0.87)), float); v /= np.linalg.norm(v)
    D = v[None, :] * (mm / 1000 * w)[:, None]
    Q = P + D
    for i in np.where(w > 0.02)[0]:
        sd, loc, nr = B.signed(Vector(P[i]))
        if loc is None or sd > 0.03:
            continue
        nk = float(1 - _ss(0.012, 0.03, sd))
        n = np.array(nr[:])
        d = D[i] - n * float(D[i] @ n) * nk                 # hautnah: entlang der Haut gleiten …
        L = float(np.linalg.norm(d)); L0 = float(np.linalg.norm(D[i]))
        if L > 1e-9:
            d *= (L0 / L) ** nk
        q = P[i] + d
        sd1, loc1, nr1 = B.signed(Vector(q))
        if loc1 is not None:
            q = q + np.array(nr1[:]) * (sd - sd1) * nk      # … und den Abstand zur Haut behalten
        Q[i] = q
    return Q


def fit_warp(P, g, spec):
    B = base(g)
    C = np.array(B.mk['skull'][0], float)
    Q = P.copy()
    tl = spec.get('tilt')
    if tl:
        c, s = math.cos(math.radians(tl)), math.sin(math.radians(tl))
        rel = Q - C
        Q = C + np.stack([rel[:, 0], rel[:, 1] * c - rel[:, 2] * s, rel[:, 1] * s + rel[:, 2] * c], 1)
    if spec.get('shift'):
        Q = Q + np.array(spec['shift'], float)
    shell = spec.get('shell'); low = spec.get('low')
    if shell or low:
        rel = Q - C
        r = np.maximum(np.linalg.norm(rel, axis=1), 1e-9)
        U = rel / r[:, None]
        rs = skull_r(g, rel)
        t = r - rs
        W = zone_w(U)
        # Zonen überlappen (oben/vorn/Braue): ab Gewichtssumme 1 zählt das gewichtete Mittel, sonst würden sich die Faktoren aufaddieren
        ws = np.maximum(sum(W[zn] for zn in (shell or {'all': 0})), 1.0)
        k = np.ones(len(Q)); off = np.zeros(len(Q))
        for zn, (kz, oz) in (shell or {}).items():
            k += (kz - 1) * W[zn] / ws; off += oz * W[zn] / ws
        k = np.clip(k, 0.2, 1.5)
        t2 = np.where(t > 0, np.maximum(k * t - off, np.minimum(t, 0.002)), t)
        Qh = C + U * (rs + t2)[:, None]
        sx, sy = low or (1.0, 1.0)
        Ql = Q.copy(); Ql[:, 0] = C[0] + rel[:, 0] * sx; Ql[:, 1] = C[1] + rel[:, 1] * sy
        z0, z1 = spec.get('zblend', (-0.10, -0.04))
        Q = Ql + (Qh - Ql) * _ss(z0, z1, rel[:, 2])[:, None]
    if spec.get('pull'):
        Q = front_pull(Q, B, C, spec['pull'])
    return Q


def fit_tweak(S, M, g, hid):
    spec = FIT_TWEAK.get(hid)
    if not spec:
        return None
    P = coords(S)
    info = {'spec': spec, 'shell_before': shell_stats(P, g), 'edge_before': edge_brief(P, g)}
    Q = fit_warp(P, g, spec)
    Q = P + group_smooth(S, Q - P, 2, 0.5)
    set_coords(S, Q)
    set_coords(M, fit_warp(coords(M), g, spec))            # Mittelnetz mitnehmen: die Unterkappe misst daran, wo Haut bedeckt ist
    d = np.linalg.norm(Q - P, axis=1)
    info['moved_mm_p50_p99_max'] = [round(float(np.percentile(d, q)) * 1000, 1) for q in (50, 99, 100)]
    info['shell_after'] = shell_stats(Q, g)
    log('passform', hid, info)
    return info


_EAR_KD = {}
EAR_GUARD = 0.0025     # Kopf-Sicherung: ein Haarpunkt gehört zur Ohrzone, wenn sein nächster Hautpunkt höchstens 2,5 mm neben der Ohrmuschel-Maske liegt


def ear_kd(g):
    """KD-Baum der Ohrmuschel-Hautpunkte (dieselbe Maske wie die Unterkappe)."""
    if g in _EAR_KD:
        return _EAR_KD[g]
    from mathutils.kdtree import KDTree
    B = base(g); mk = B.mk
    ears = [np.array(mk['earL']), np.array(mk['earR'])]
    pts = []; seen = set()
    for nm in (f'SK_Body_{g}_skin', f'SK_Face_{g}_skin'):
        src = bpy.data.objects[nm]
        if src.data.name in seen:
            continue
        seen.add(src.data.name)
        Q = np.array([(src.matrix_world @ v.co)[:] for v in src.data.vertices])
        pts.append(Q[ear_mask(Q, B, ears, mk['skull'][0])])
    pts = np.concatenate(pts)
    kd = KDTree(len(pts))
    for i, q in enumerate(pts):
        kd.insert(q, i)
    kd.balance()
    _EAR_KD[g] = kd
    return kd


# 5. Runde: Frisuren, bei denen der Hautabstand nach dem Feinschliff das Haar am Ohr anders legt als in der abgenommenen 4. Runde (Haar als
# Klumpen über der Ohrmuschel). Ihre Ohrzone wird aus einem Lauf OHNE Feinschliff übernommen und läuft weich in den neuen Stand aus.
# Wert = Stirnbogen, den die Frisur in der 4. Runde hatte (None = keiner).
EAR_KEEP = {'m_rogue_crop': None, 'f_long_braid': None,
            'f_pirate_braidwaves': dict(mid=52.0, k=0.0085, az_max=80.0, reach=0.075, sigma=12.0)}


def ear_keep(S, g, PA, r0=0.014, r1=0.034):
    kd = ear_kd(g)
    PB = coords(S)
    ed = np.array([min(kd.find(Vector(a))[2], kd.find(Vector(b))[2]) for a, b in zip(PA, PB)])
    w = 1.0 - _ss(r0, r1, ed)
    D = (PA - PB) * w[:, None]
    set_coords(S, PB + D)
    d = np.linalg.norm(D, axis=1)
    info = {'verts': int((w > 0.01).sum()), 'moved_mm_p50_max': [round(float(np.percentile(d[w > 0.01], 50)) * 1000, 2), round(float(d.max()) * 1000, 2)]}
    log('ohr-vorlage', info)
    return info


def head_guard(S, g, rounds=8, zmin=-0.06):
    """5. Runde, Pflicht-Absicherung: nach dem Passform-Feinschliff pendelt `clearance_fix` an Stirn und Schläfe zwischen Ruhelage und
    Editor-Haltung und hört nach 16 Runden mit Resten auf (Seitenwellen 23 Punkte bis 4,7 mm in der Stirnhaut). Hier die harte Garantie für den
    Kopf in der Ruhelage: jeder Punkt über dem Kinn liegt mindestens CLEAR über der Haut; Nachbarn gehen weich mit (keine Einzelspitzen).
    AUSNAHME Ohrmuschel (EAR_GUARD): dort zeigen die Hautnormalen in alle Richtungen – das harte Hinausschieben drückte Haar als Klumpen mit
    Zacken über das Ohr (Söldnerschnitt, Geflochtener Zopf). Die Ohrzone bleibt deshalb so, wie `clearance_fix` sie hinterlässt (wie in der
    4. Runde), und das Mitnehm-Feld klingt zur Ohrzone hin auf null aus."""
    B = base(g)
    C = np.array(B.mk['skull'][0], float)
    kd = ear_kd(g)
    P = coords(S)
    head = P[:, 2] - C[2] > zmin
    # Ohrzone: Punkte, deren nächster Hautpunkt auf der Ohrmuschel liegt (nicht „nahe am Ohr“: Kopfhaut direkt hinter dem Ohr wird abgesichert –
    # Geflochtener Zopf: 2 Punkte lagen dort 4 mm in der Haut)
    ear = np.zeros(len(P), bool)
    for i in np.where(head)[0]:
        sd, loc, nor = B.signed(Vector(P[i]))
        if loc is not None and abs(sd) < 0.03 and kd.find(loc)[2] < EAR_GUARD:
            ear[i] = True
    fade = (~ear).astype(float)
    work = np.where(head & ~ear)[0]
    hist = []
    for r in range(rounds):
        P = coords(S)
        D = np.zeros_like(P)
        for i in work:
            sd, loc, nor = B.signed(Vector(P[i]))
            if loc is None or sd >= CLEAR or abs(sd) > 0.03 or kd.find(loc)[2] < EAR_GUARD:
                continue
            D[i] = np.array(nor[:]) * (CLEAR - sd + 0.0003)
        need = np.linalg.norm(D, axis=1)
        m = need > 0.0004
        hist.append((int(m.sum()), round(float(need.max()) * 1000, 2)))
        if not m.any():
            break
        field = group_smooth(S, D, 3, 0.5) * fade[:, None]
        # der Punkt selbst bekommt entlang SEINER Hautnormale mindestens den vollen Betrag
        nrm = D[m] / need[m][:, None]
        along = (field[m] * nrm).sum(1)
        field[m] += nrm * np.maximum(need[m] - along, 0.0)[:, None]
        set_coords(S, P + field)
    # zum Schluss jede Ecke außerhalb der Ohrzone einzeln auf 1 mm über die Haut (ohne Glätten, nur noch Zehntelmillimeter bis wenige mm)
    left = 0
    for _ in range(4):
        P = coords(S)
        left = 0
        for i in work:
            sd, loc, nor = B.signed(Vector(P[i]))
            if loc is not None and sd < 0.0005 and abs(sd) < 0.03 and kd.find(loc)[2] >= EAR_GUARD:
                P[i] = np.array(loc[:]) + np.array(nor[:]) * 0.001
                left += 1
        if not left:
            break
        set_coords(S, P)
    # Flächen-Schnitte ohne Ecke in der Haut (Sehnen über gewölbter Stirn): die Ecken der schneidenden Dreiecke rücken je Runde 1 mm entlang
    # ihrer Hautnormale nach außen – nur Dreiecke, die ganz außerhalb der Ohrzone liegen
    F = [tuple(p.vertices) for p in S.data.polygons]
    cross = []
    last = []
    for _ in range(10):
        P = coords(S)
        hb = BVHTree.FromPolygons([tuple(p) for p in P], F)
        hf = [f for f in sorted({a for a, b in hb.overlap(B.bvh_face)})
              if P[list(F[f]), 2].mean() - C[2] > zmin and not ear[list(F[f])].any()]
        cross.append(len(hf))
        if not hf:
            # Reserve: die zuletzt bewegten Ecken noch 0,6 mm weiter (Seitenwellen: nach Export und Draco schnitten 2 Dreiecke der Ponysträhne
            # wieder eine Wimpernspitze)
            for i in last:
                sd, loc, nor = B.signed(Vector(P[i]))
                if loc is not None and abs(sd) < 0.03:
                    P[i] = P[i] + np.array(nor[:]) * 0.0006
            if last:
                set_coords(S, P)
            break
        last = sorted({v for f in hf for v in F[f]})
        for i in last:
            sd, loc, nor = B.signed(Vector(P[i]))
            if loc is not None and abs(sd) < 0.03:
                P[i] = P[i] + np.array(nor[:]) * 0.001
        set_coords(S, P)
    info = {'rounds': hist, 'ear_zone_verts': int(ear.sum()), 'head_verts_in_skin': left, 'faces_crossing_skin_rounds': cross}
    log('kopf-sicherung', info)
    return info


def save_stage(hid, M, S, baked, info, T):
    """Zwischenstand nach dem Bake (teuerster Teil): Passform-Runden starten danach mit --refit in Sekunden statt Minuten."""
    d = os.path.join(B5C, 'stage'); os.makedirs(d, exist_ok=True)
    M['sk_stage'] = 'M'; S['sk_stage'] = 'S'
    bpy.data.libraries.write(os.path.join(d, f'{hid}.blend'), {M, S})
    if baked is not None:
        np.savez_compressed(os.path.join(d, f'{hid}.npz'), nrm=baked[0], hit=baked[1], aom=baked[2], T=np.array(T, float))
    json.dump(info, open(os.path.join(d, f'{hid}.json'), 'w'), default=str)


def load_stage(hid):
    d = os.path.join(B5C, 'stage')
    with bpy.data.libraries.load(os.path.join(d, f'{hid}.blend')) as (src, dst):
        dst.objects = list(src.objects)
    M = S = None
    for o in dst.objects:
        scene().collection.objects.link(o)
        if o.get('sk_stage') == 'M':
            M = o
        elif o.get('sk_stage') == 'S':
            S = o
    z = np.load(os.path.join(d, f'{hid}.npz'))
    info = json.load(open(os.path.join(d, f'{hid}.json')))
    return M, S, (z['nrm'], z['hit'], z['aom']), info, z['T']


# ---------------------------------------------------------------- 6b. Innere Unterkappe (Piloten, 3. Runde)
CAP_UNDER = 0.0018     # Kappe 1,8 mm unter der innersten Strähne
CAP_LIFT_MAX = 0.035    # höchstens 3,5 cm über die Haut gehoben (Ohr-Mulde der Frau: die Strähnen über dem Ohr stehen bis 4 cm ab)
CAP_REACH = 0.045       # Haut gilt als bedeckt, wenn eine Strähne höchstens 4,5 cm über ihr liegt
EAR_MARGIN = 0.003      # Ohrmuschel + 3 mm bleiben immer frei (Nutzer-Regel, 4. Runde)
CAP_FRONT_BACK = 0.005  # vorderer Kappenrand 5 mm hinter die Haarlinie zurück
CAP_EDGE_TAPER = 0.012  # am Kappenrand klingt das Anheben über 12 mm auf die Haut aus (keine schwebende Kante an der Schläfe)


# 4. Runde: Strähnen-Schnitte je Frisur (Nutzer-Regeln „Ohr ganz frei oder ganz bedeckt“, „vorn kein Brust-Clipping“)
#   front_below: Haar seitlich (|x| > xmin) und vor y = Ohr + dy unterhalb von Kinn + dz fällt weg. F4: die lange Seitensträhne läuft von
#                der Schläfe hinter dem Kiefer bis z 1,26 auf die Schulter (gemessen mit qa_tmp/b5c/diag_trim.py: |x| 8–13 cm, 4–8 cm hinter
#                dem Ohr) – auf Kinnhöhe gekürzt; der Pferdeschwanz hängt weiter hinten (≥ 10 cm hinter dem Ohr) und in der Mitte
#   ear_front:   Strähnenspitzen direkt vor und auf der Ohrmuschel (Koteletten-Spitzen, die durchs Ohr stechen) fallen weg
HAIR_TRIM = {
    'f_corsair_ponytail': dict(front_below=True, dz=0.0, dy=-0.085, xmin=0.07),
    'm_corsair_waves': dict(ear_front=True),
}


def trim_hair_c(S, g, hid):
    rule = HAIR_TRIM.get(hid)
    if not rule:
        return None
    mk = base(g).mk
    P = coords(S)
    kill = np.zeros(len(P), bool)
    if rule.get('front_below'):
        kill |= (P[:, 2] < mk['chin'][2] + rule.get('dz', 0.0)) & (P[:, 1] > mk['earL'][1] + rule.get('dy', 0.0)) \
            & (np.abs(P[:, 0]) > rule.get('xmin', 0.0))
    if rule.get('ear_front'):
        for e in (np.array(mk['earL']), np.array(mk['earR'])):
            d = P - e
            kill |= (np.sign(P[:, 0]) == np.sign(e[0])) & (np.abs(P[:, 0]) > abs(e[0]) - 0.03) & (d[:, 1] > -0.006) & (d[:, 1] < 0.04) \
                & (d[:, 2] < rule.get('ear_top', 0.014)) & (d[:, 2] > -0.06)
    bm = bmesh.new(); bm.from_mesh(S.data); bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
    dead = [f for f in bm.faces if any(kill[v.index] for v in f.verts)]
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(S.data); bm.free(); S.data.update()
    isl = drop_islands(S)
    return {'faces_cut': len(dead), 'verts_marked': int(kill.sum()), 'islands': isl}


def ear_mask(Q, B, ears, C0):
    """Ohrmuschel der Spielhaut (Punkte Q): Kasten um die Ohr-Marke (Höhe ±32 mm, vor/zurück ±20 mm, außerhalb 25 mm innerhalb der Marke)
    oder seitlich abstehende Haut (Strahl waagrecht zur Kopfachse trifft nach 1–35 mm wieder Haut); danach um EAR_MARGIN geweitet."""
    from mathutils.kdtree import KDTree
    ear = np.zeros(len(Q), bool)
    for e in ears:
        box = (np.abs(Q[:, 2] - e[2]) < 0.032) & (np.abs(Q[:, 1] - e[1]) < 0.020) & (np.abs(Q[:, 0]) > abs(e[0]) - 0.025)
        win = (np.abs(Q[:, 2] - e[2]) < 0.045) & (np.abs(Q[:, 1] - e[1]) < 0.035) & (np.sign(Q[:, 0]) == np.sign(e[0]))
        ear |= box
        for i in np.where(win & ~box)[0]:
            d = Vector((C0[0] - Q[i][0], C0[1] - Q[i][1], 0.0))
            if d.length < 1e-6:
                continue
            d.normalize()
            o = Vector(Q[i]) + d * 0.001
            for bvh in (B.bvh_face, B.bvh_body):
                hit = bvh.ray_cast(o, d, 0.035)
                if hit[0] is not None and hit[3] > 0.001:
                    ear[i] = True
                    break
    idx = np.where(ear)[0]
    if len(idx):
        kd = KDTree(len(idx))
        for k, i in enumerate(idx):
            kd.insert(Q[i], k)
        kd.balance()
        cand = np.where(~ear & (np.min([np.linalg.norm(Q - e, axis=1) for e in ears], axis=0) < 0.08))[0]
        grow = [i for i in cand if kd.find(Vector(Q[i]))[2] < EAR_MARGIN]
        ear[grow] = True
    return ear


def cap_boundary_dist(ob, only=None):
    """Abstand jedes Kappenpunkts zum nächsten offenen Rand (optional nur Randpunkte, für die `only(p)` gilt)."""
    from mathutils.kdtree import KDTree
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.verts.ensure_lookup_table()
    bnd = [v.index for v in bm.verts if any(e.is_boundary for e in v.link_edges)]
    bm.free()
    P = coords(ob)
    if only is not None:
        bnd = [i for i in bnd if only(P[i])]
    if not bnd:
        return np.full(len(P), 1.0)
    kd = KDTree(len(bnd))
    for k, i in enumerate(bnd):
        kd.insert(P[i], k)
    kd.balance()
    return np.array([kd.find(Vector(p))[2] for p in P])


def erode_cap_front(cap, C0, dist):
    """Vorderer Kappenrand (Stirn, Schläfen; Azimut |a| < 110°, über der Nackenzone) wandert um `dist` zurück: Flächen mit einem Punkt näher
    als `dist` an diesem Rand fallen weg. Die Kappe endet damit sicher unter den Strähnen, nie als sichtbare Fläche vor der Haarlinie."""
    def front(p):
        a = math.degrees(math.atan2(p[0] - C0[0], p[1] - C0[1]))
        return abs(a) < 110 and p[2] > C0[2] - 0.06
    D = cap_boundary_dist(cap, front)
    bm = bmesh.new(); bm.from_mesh(cap.data); bm.verts.ensure_lookup_table()
    kill = [f for f in bm.faces if any(D[v.index] < dist for v in f.verts)]
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(cap.data); bm.free(); cap.data.update()
    return len(kill)


def hair_cap_c(M, S, g, rec):
    """Unterkappe aus der Kopfhaut des Spielkopfs: wie `hair_cap` (Haut unter dem Mittelnetz) und zusätzlich jede Kopfhaut, über der eine Strähne
    höchstens 3 cm entfernt liegt (Mulde hinter dem Ohr, Scheitel) – das Ohr selbst bleibt frei. Danach wird die Kappe je Punkt bis 1,8 mm unter
    die innerste Strähne gehoben (höchstens 2,5 cm; Punkte ohne Strähne darüber übernehmen den Wert der Nachbarn): die dunkle Mulde, in der bei
    Meshy das Puppenohr steckte, bekommt einen Boden in Haarfarbe. Gleiches Material wie das Haar, nichts wird auf die Gesichtstextur gemalt."""
    from mathutils.kdtree import KDTree
    B = base(g)
    mk = B.mk
    PM = coords(M)
    kd = KDTree(len(PM))
    for i, p in enumerate(PM):
        kd.insert(p, i)
    kd.balance()
    PS = coords(S)
    bvh = bvh_faces(PS, S.data)
    C0 = mk['skull'][0]
    ear_y = mk['earL'][1]
    ears = [np.array(mk['earL']), np.array(mk['earR'])]
    bm = bmesh.new()
    seen = set()
    n_ray = 0
    n_ear = 0
    for nm in (f'SK_Body_{g}_skin', f'SK_Face_{g}_skin'):
        src = bpy.data.objects[nm]
        if src.data.name in seen:
            continue
        seen.add(src.data.name)
        tmp = src.data.copy()
        tmp.transform(src.matrix_world)
        tmp.update()
        Q = np.array([v.co[:] for v in tmp.vertices])
        N = np.array([v.normal[:] for v in tmp.vertices])
        near = np.array([kd.find(Vector(q))[2] for q in Q])
        head = (Q[:, 2] > mk['earL'][2] - 0.05) & (np.hypot(Q[:, 0] - C0[0], Q[:, 1] - C0[1]) < 0.13)
        head &= ~((Q[:, 2] < mk['hairline'] - 0.01) & (Q[:, 1] > ear_y + 0.02))
        on_ear = np.zeros(len(Q), bool)
        for e in ears:
            on_ear |= (np.abs(Q[:, 2] - e[2]) < 0.032) & (np.abs(Q[:, 1] - e[1]) < 0.018) & (np.abs(Q[:, 0]) > abs(e[0]) - 0.012)
        ray = np.zeros(len(Q), bool)
        for i in np.where(head & ~on_ear & (near >= rec.get('cap_near', CAP_NEAR)))[0]:
            hit = bvh.ray_cast(Vector(Q[i] + N[i] * 0.0005), Vector(N[i]), CAP_REACH)
            if hit[0] is not None:
                ray[i] = True
        n_ray += int(ray.sum())
        # Feste Regel (4. Runde, Nutzer): die ganze Ohrmuschel plus Sicherheitsabstand bleibt frei – die Kappe liegt nur hinter und über dem Ohr.
        # Ohr = Kasten um die Ohr-Marke ODER Haut, die seitlich vom Kopf absteht (ein Strahl zur Kopfachse trifft nach höchstens 3,5 cm wieder Haut).
        ear_cut = ear_mask(Q, B, ears, C0)
        n_ear += int(ear_cut.sum())
        keep = head & ((near < rec.get('cap_near', CAP_NEAR)) | ray) & ~ear_cut
        b2 = bmesh.new(); b2.from_mesh(tmp); b2.verts.ensure_lookup_table()
        bmesh.ops.delete(b2, geom=[f for f in b2.faces if not all(keep[v.index] for v in f.verts)], context='FACES')
        bmesh.ops.delete(b2, geom=[v for v in b2.verts if not v.link_faces], context='VERTS')
        me2 = bpy.data.meshes.new('sk_tmp'); b2.to_mesh(me2); b2.free()
        bm.from_mesh(me2)
        bpy.data.meshes.remove(me2); bpy.data.meshes.remove(tmp)
    me = bpy.data.meshes.new('sk_cap'); bm.to_mesh(me); bm.free()
    cap = bpy.data.objects.new('SK_cap', me); scene().collection.objects.link(cap); show(cap, True)
    weld(cap, 1e-4)
    drop_small(cap, 40)
    n_erode = erode_cap_front(cap, C0, CAP_FRONT_BACK)
    drop_small(cap, 40)
    n0 = tri_count(cap)
    push_outside(cap, B, CAP_OFF, smooth=1)
    dec_tris(cap, rec.get('cap_tris', CAP_TRIS))
    push_faces_outside(cap, B, clear=CAP_OFF * 0.8)
    # heben: bis 1,8 mm unter die innerste Strähne
    P = coords(cap)
    nor = np.zeros_like(P)
    lift = np.full(len(P), np.nan)
    for i in range(len(P)):
        sd, loc, nr = B.signed(Vector(P[i]))
        n = np.array(nr[:]) if nr is not None else np.array([0.0, 0.0, 1.0])
        nor[i] = n
        hit = bvh.ray_cast(Vector(P[i] + n * 0.0003), Vector(n), CAP_REACH)
        if hit[0] is not None:
            lift[i] = max(0.0, hit[3] + 0.0003 - CAP_UNDER)
    known = ~np.isnan(lift)
    L0 = np.where(known, lift, 0.0)
    # fehlende Werte aus den Nachbarn (über die Kanten), dann weich glätten, nie über die eigene Strähnen-Grenze
    F = L0.copy()
    for _ in range(24):
        F2 = group_smooth(cap, F[:, None], 1, 1.0, fixed=known)[:, 0]
        F = np.where(known, L0, F2)
    F = group_smooth(cap, F[:, None], 3, 0.5)[:, 0]
    F = np.where(known, np.minimum(F, L0), F)
    F = np.clip(F, 0.0, CAP_LIFT_MAX)
    # am offenen Rand liegt die Kappe auf der Haut (keine schwebende, rechteckige Kante an Schläfe und Ohr)
    s = np.clip(cap_boundary_dist(cap) / CAP_EDGE_TAPER, 0, 1)
    F *= s * s * (3 - 2 * s)
    set_coords(cap, P + nor * F[:, None])
    return cap, {'cap_raw': n0, 'cap': tri_count(cap), 'cap_ray_verts': n_ray, 'cap_ear_cut_verts': n_ear, 'cap_front_eroded_faces': n_erode,
                 'cap_lift_mm_p50_p90_max':
                 [round(float(np.percentile(F, q)) * 1000, 1) for q in (50, 90)] + [round(float(F.max()) * 1000, 1)],
                 'cap_known': round(float(known.mean()), 3)}


# ---------------------------------------------------------------- 8. Hut-Fassung: am echten Hut ausgerichtet
HAT_SHELLS = ('hat_stroh', 'hat_dreispitz')    # das Hut-Haar sitzt unter beiden Kronen (das Kopftuch liegt auf der Haut)
_HAT = {}


def hat_shell(g):
    """Hüte als Strahl-Ziel (Ruhelage, Weltlage) und die Unterkante der Strohhut-Krone je Richtung (36 Sektoren, ringsum geglättet)."""
    if g in _HAT:
        return _HAT[g]
    B = base(g)
    C = B.mk['skull'][0]
    Vall, Fall, zb, rings = [], [], None, []
    for nm in HAT_SHELLS:
        path = os.path.join(DEST, f'{nm}_{g}.glb')
        if not os.path.exists(path):
            continue
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        new = set(bpy.data.objects) - before
        ob = max((o for o in new if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
        P = np.array([(ob.matrix_world @ v.co)[:] for v in ob.data.vertices])
        off = sum(len(v) for v in Vall)
        Fall += [[off + j for j in p.vertices] for p in ob.data.polygons]
        Vall.append(P)
        # je Hut und Richtung: Unterkante der Krone (z) und ihr innerer Radius dort (für die Krempen-Regel in hat_squeeze)
        rel = P - C
        rh = np.hypot(rel[:, 0], rel[:, 1])
        az = np.arctan2(rel[:, 0], rel[:, 1])
        nb = 36
        bi = np.clip(((az + np.pi) / (2 * np.pi) * nb).astype(int), 0, nb - 1)
        low = P[:, 2] < np.median(P[:, 2])
        zh = np.zeros(nb); rc = np.zeros(nb)
        for b in range(nb):
            m = low & (bi == b)
            if not m.any():
                zh[b] = np.nan; rc[b] = np.nan; continue
            rmin = rh[m].min()
            ring = m & (rh < rmin + 0.015)
            zh[b] = P[ring, 2].min()
            rc[b] = rmin
        zh = np.where(np.isnan(zh), np.nanmedian(zh), zh)
        rc = np.where(np.isnan(rc), np.nanmedian(rc), rc)
        for _ in range(2):
            zh = 0.25 * np.roll(zh, 1) + 0.5 * zh + 0.25 * np.roll(zh, -1)
            rc = np.minimum(rc, 0.25 * np.roll(rc, 1) + 0.5 * rc + 0.25 * np.roll(rc, -1))
        if nm == 'hat_stroh':
            zb = zh
            rings.append((nm, zh, rc))
            stroh = BVHTree.FromPolygons([tuple(p) for p in P], [[j - off for j in f] for f in Fall[-len(ob.data.polygons):]])
        datas = [o.data for o in new if o.data is not None]
        for o in new:
            bpy.data.objects.remove(o, do_unlink=True)
        for d in datas:
            try:
                if d.users == 0:
                    (bpy.data.meshes if isinstance(d, bpy.types.Mesh) else bpy.data.armatures).remove(d)
            except Exception:
                pass
        bpy.context.view_layer.update()
    V = np.concatenate(Vall)
    bvh = BVHTree.FromPolygons([tuple(p) for p in V], Fall)
    _HAT[g] = (bvh, zb, rings, stroh if zb is not None else None)
    return _HAT[g]


def brim_rule(Q, C, rings, is_cap):
    """Wo das Haar die Krempe kreuzt, muss es innerhalb der Kronen-Unterkante liegen (sonst stechen Strähnen-FLÄCHEN hinten zwischen Krone
    und Krempe durch, obwohl jede Ecke unter der Krone liegt). Erlaubter waagrechter Radius je Richtung: innerer Kronenradius minus Abstand,
    ab 8 mm unter der Krone darf das Haar mit Steigung 1,2 wieder nach außen fallen."""
    X = Q.copy()
    moved = 0
    rel = X - C
    rh = np.hypot(rel[:, 0], rel[:, 1])
    az = np.arctan2(rel[:, 0], rel[:, 1])
    for nm, zh, rc in rings:
        nb = len(zh)
        cen = -np.pi + (np.arange(nb) + 0.5) * 2 * np.pi / nb
        ext = lambda a: np.concatenate([a, a, a])
        cc = np.concatenate([cen - 2 * np.pi, cen, cen + 2 * np.pi])
        zb = np.interp(az, cc, ext(zh)) - C[2]
        rb = np.interp(az, cc, ext(rc))
        clr = np.where(is_cap, 0.0035, 0.0025)
        below = np.clip((zb - 0.004) - rel[:, 2], 0, None)
        allow = rb - clr + below * 3.0
        m = (rel[:, 2] > zb - 0.02) & (rel[:, 2] < zb + 0.03) & (rh > allow)
        k = np.where(m, allow / np.maximum(rh, 1e-6), 1.0)
        rel[:, 0] *= k; rel[:, 1] *= k
        rh = np.hypot(rel[:, 0], rel[:, 1])
        moved += int(m.sum())
    return C + rel, moved


def hat_squeeze(ob, g):
    """Frisur unter einem Hut (Piloten, 3. Runde): Stauchen erst AB der echten Unterkante der Strohhut-Krone je Richtung (vorher eine waagrechte
    Ebene `band` – nach dem Tiefersetzen des Huts lag sie vorn über, hinten unter der Krone) mit 2 cm Übergang, auf die ECHTE Kopfhaut
    (Strähnen 2,2 – 4,5 mm, Unterkappe 1,0 – 1,2 mm darüber, damit beide nicht flimmern). Danach die Sicherung: aus der Kopfmitte gesehen liegt
    kein Punkt außerhalb der Innenseite einer Hutkrone (Strohhut, Piratenhut) – sonst wird er 1,5 mm (Kappe 2,5 mm) darunter gelegt."""
    B = base(g)
    C = B.mk['skull'][0]
    bvh, zbins, rings, bvh_s = hat_shell(g)
    P = coords(ob)
    nhv = int(ob.get('n_hair_v', len(P)))
    is_cap = np.arange(len(P)) >= nhv
    rel = P - C
    az = np.arctan2(rel[:, 0], rel[:, 1])
    if zbins is not None:
        nb = len(zbins)
        cen = -np.pi + (np.arange(nb) + 0.5) * 2 * np.pi / nb
        zb = np.interp(az, np.concatenate([cen - 2 * np.pi, cen, cen + 2 * np.pi]), np.concatenate([zbins, zbins, zbins]))
    else:
        zb = np.full(len(P), B.mk['band'])
    w = np.clip((P[:, 2] - (zb - 0.006)) / 0.02, 0, 1)
    idx = np.where(w > 0)[0]
    LO = np.where(is_cap, 0.0010, 0.0022)
    HI = np.where(is_cap, 0.0012, 0.0045)

    def onto_skin(X, only, lo_k=1.0):
        T = X.copy()
        for i in only:
            sd, loc, nor = B.signed(Vector(X[i]))
            if loc is None or abs(sd) > 0.25:
                continue
            T[i] = np.array(loc) + np.array(nor) * min(max(sd, LO[i] * lo_k), HI[i])
        return T
    disp = (onto_skin(P, idx) - P) * w[:, None]
    disp = group_smooth(ob, disp, 3, 0.4)
    Q = P + disp
    low = []
    for i in idx:
        sd, loc, nor = B.signed(Vector(Q[i]))
        if loc is not None and abs(sd) <= 0.09 and sd < LO[i] * 0.75:
            low.append(i)
    if low:
        Q = onto_skin(Q, np.array(low), 0.85)
    # 5. Runde: volle Frisuren quellen direkt unter der Krempe in voller Dicke hervor – der Hut wirkt wie auf einem Haarberg (Wilde Mähne).
    # Unter der Kronenkante klingt die Stauchung erst über `depth` aus: Dicke über der Haut × (kmin an der Kante … 1 in der Tiefe)
    hu = HAT_UNDER.get(ob.get('sk_hid', ''))
    under_n = 0
    if hu:
        depth, kmin = hu
        below = (zb - 0.006) - Q[:, 2]
        T2 = Q.copy()
        for i in np.where((below > -0.02) & (below < depth) & ~is_cap)[0]:
            sd, loc, nor = B.signed(Vector(Q[i]))
            if loc is None or sd <= HI[i] or sd > 0.14:
                continue
            kk = kmin + (1 - kmin) * float(_ss(0.0, depth, below[i]))
            T2[i] = np.array(loc) + np.array(nor) * (HI[i] + (sd - HI[i]) * kk)
            under_n += 1
        Q = Q + group_smooth(ob, T2 - Q, 3, 0.4)
    # Krempen-Regel: erst weich (geglättet), dann hart
    Cv = np.array(C)
    Qb, _ = brim_rule(Q, Cv, rings, is_cap)
    Q = Q + group_smooth(ob, Qb - Q, 3, 0.4)
    Q, brim_moved = brim_rule(Q, Cv, rings, is_cap)
    # Sicherung gegen Durchstechen der Krone
    clamp = 0
    cand = np.where(Q[:, 2] > zb - 0.03)[0]
    for i in cand:
        d = Q[i] - C
        Ld = float(np.linalg.norm(d))
        if Ld < 1e-6:
            continue
        u = d / Ld
        hit = bvh.ray_cast(Vector(C), Vector(u), Ld + 0.003)
        if hit[0] is None:
            continue
        clr = 0.0025 if is_cap[i] else 0.0015
        t = hit[3]
        if Ld > t - clr:
            Q[i] = C + u * max(t - clr, 0.0)
            clamp += 1
    # Nachkontrolle: Punkte außerhalb einer Krone und Punkte in der Haut
    out = 0
    for i in cand:
        d = Q[i] - C
        Ld = float(np.linalg.norm(d))
        hit = bvh.ray_cast(Vector(C), Vector(d / max(Ld, 1e-9)), Ld + 0.0005)
        if hit[0] is not None and hit[3] < Ld:
            out += 1
    # Flächen-Prüfung (nur Strohhut – der Dreispitz sitzt anders, seine Flächen-Runden zogen Haar unter der Krempe in den Kopf):
    # schneidet ein Haar-Dreieck den Hut, rücken seine Ecken je Runde 1,5 mm zur Kopfmitte
    F = [tuple(p.vertices) for p in ob.data.polygons]
    fb = bvh_s if bvh_s is not None else bvh
    cross = []
    touched = set()
    for _ in range(12):
        hb = BVHTree.FromPolygons([tuple(p) for p in Q], F)
        hf = {a for a, b in hb.overlap(fb)}
        cross.append(len(hf))
        if not hf:
            break
        vs = np.array(sorted({v for f in hf for v in F[f]}))
        touched.update(vs.tolist())
        d = Q[vs] - Cv
        Q[vs] = Cv + d * (1 - 0.0015 / np.maximum(np.linalg.norm(d, axis=1), 1e-6))[:, None]
    # 1 mm Reserve für die Draco-Quantisierung (Lockenmähne: 0 Schnitte im Bau, 2 nach dem Packen – die Flächen berührten den Hut nur):
    # Haar um 1 mm von der Kopfmitte weg aufgebläht prüfen, was dann schneidet, rückt 1 mm nach innen (bis zu 3 Runden)
    for _ in range(3):
        d = Q - Cv
        Qo = Cv + d * (1 + 0.001 / np.maximum(np.linalg.norm(d, axis=1), 1e-6))[:, None]
        hb = BVHTree.FromPolygons([tuple(p) for p in Qo], F)
        hf = {a for a, b in hb.overlap(fb)}
        if not hf:
            break
        vs = np.array(sorted({v for f in hf for v in F[f]}))
        touched.update(vs.tolist())
        d = Q[vs] - Cv
        Q[vs] = Cv + d * (1 - 0.001 / np.maximum(np.linalg.norm(d, axis=1), 1e-6))[:, None]
    # Haar in der Haut: unter der Krempe sichtbar (kahle Stelle) – zurück auf die Haut, solange dadurch kein Hut-Durchstich entsteht
    ins = np.array([i for i in cand if B.signed(Vector(Q[i]))[0] < 0], dtype=int)
    if len(ins):
        Q2 = onto_skin(Q, ins, 0.7)
        hb = BVHTree.FromPolygons([tuple(p) for p in Q2], F)
        hf = {a for a, b in hb.overlap(fb)}
        bad = {v for f in hf for v in F[f]}
        keep = np.array([i for i in ins if i not in bad], dtype=int)
        if len(keep):
            Q[keep] = Q2[keep]
    # 5. Runde (Dutt: 0 Schnitte im Bau, 1 in der Datei): die 1-mm-Reserve gilt auch NACH dem Zurücklegen auf die Haut
    for _ in range(4):
        d = Q - Cv
        Qo = Cv + d * (1 + 0.001 / np.maximum(np.linalg.norm(d, axis=1), 1e-6))[:, None]
        hb = BVHTree.FromPolygons([tuple(p) for p in Qo], F)
        hf = {a for a, b in hb.overlap(fb)}
        if not hf:
            break
        vs = np.array(sorted({v for f in hf for v in F[f]}))
        d = Q[vs] - Cv
        Q[vs] = Cv + d * (1 - 0.0012 / np.maximum(np.linalg.norm(d, axis=1), 1e-6))[:, None]
    hb = BVHTree.FromPolygons([tuple(p) for p in Q], F)
    cross.append(len({a for a, b in hb.overlap(fb)}))
    inside = sum(1 for i in cand if B.signed(Vector(Q[i]))[0] < 0)
    return Q, {'squeezed': int(len(idx)), 'clamped_to_crown': clamp, 'outside_crown': out, 'inside_skin': int(inside),
               'cap_verts': int(is_cap.sum()), 'brim_moved': brim_moved, 'faces_crossing_hat_rounds': cross, 'under_brim_verts': under_n}


# ---------------------------------------------------------------- Vergleichsbilder
CAMS = (('front', (0.25, 1, 0.1)), ('side', (1, 0.15, 0.1)), ('back', (-0.35, -1, 0.15)), ('top', (0.2, 0.5, 1.0)))


def render_views(g, tag, only):
    sc = scene()
    for o in sc.objects:
        if o.type == 'MESH':
            show(o, o.name in only)
    for eng in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
        try:
            sc.render.engine = eng
            break
        except TypeError:
            continue
    w = sc.world or bpy.data.worlds.new('SK_World'); sc.world = w; w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs['Color'].default_value = (0.32, 0.34, 0.38, 1); bg.inputs['Strength'].default_value = 0.6
    if not bpy.data.objects.get('SK_PrevSun'):
        sd = bpy.data.lights.new('SK_PrevSun', 'SUN'); sd.energy = 3.2
        sun = bpy.data.objects.new('SK_PrevSun', sd); sc.collection.objects.link(sun)
        sun.rotation_euler = (math.radians(50), 0, math.radians(30))
    Cv = Vector(base(g).mk['skull'][0]); zc = Cv.z - 0.04
    cam = bpy.data.objects.get('SK_PrevCam')
    if cam is None:
        cd = bpy.data.cameras.new('SK_PrevCam'); cam = bpy.data.objects.new('SK_PrevCam', cd); sc.collection.objects.link(cam)
    cam.data.lens = 85
    sc.camera = cam
    sc.render.resolution_x = sc.render.resolution_y = 640
    sc.render.film_transparent = False
    for nm_, dv in CAMS:
        v = Vector(dv).normalized()
        cam.location = Vector((Cv.x, Cv.y, zc)) + v * 1.6
        cam.rotation_euler = (Vector((Cv.x, Cv.y, zc)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(B5C, 'diag', f'{tag}_{nm_}.png')
        bpy.ops.render.render(write_still=True)


def raw_preview(hid, g, T):
    """Rohmodell mit Puppe und Original-Material in derselben Lage wie das Spielnetz (Vergleich „grünes Meshy-Original“)."""
    ob = load_raw(os.path.join(RAW495, f'hair_{hid}.glb'), f'RAWP_{hid}')
    ob.data.transform(Matrix([list(r) for r in T]))
    ob.data.update()
    render_views(g, f'{hid}_raw', {ob.name})
    bpy.data.objects.remove(ob)


# ---------------------------------------------------------------- Ablauf
def export_hair(hid, L, g, rec):
    """Wie hair495b.export_hair, aber die Hut-Fassung geht von der Formschlüssel-BASIS aus (die exportiert wird), nicht von den Netzpunkten:
    Lockenmähne – hat_squeeze sah 0 Hut-Schnitte, die Datei hatte 2 (Basis und Netz wichen an einzelnen Punkten ab)."""
    name = f'hair_{hid}'
    info = {'skin': skin_and_keys(L, g, rec)}
    L.data.materials.clear()
    info['glb'] = export_skinned(L, g, os.path.join(DEST, f'{name}_{g}.glb'))
    cp = L.copy(); cp.data = L.data.copy(); scene().collection.objects.link(cp)
    kbs = cp.data.shape_keys.key_blocks if cp.data.shape_keys else []
    Pm = coords(cp)
    if len(kbs):
        a = np.empty(len(Pm) * 3); kbs[0].data.foreach_get('co', a); Pb = a.reshape(-1, 3)
        info['basis_vs_mesh_mm'] = round(float(np.linalg.norm(Pb - Pm, axis=1).max()) * 1000, 2)
        set_coords(cp, Pb)
    else:
        Pb = Pm
    Ph, nsq = hat_squeeze(cp, g)
    d_ = Ph - Pb
    for kb in kbs:
        a = np.empty(len(Ph) * 3); kb.data.foreach_get('co', a)
        kb.data.foreach_set('co', (a.reshape(-1, 3) + d_).ravel())
    set_coords(cp, Ph)
    info['hat_squeezed'] = nsq
    info['glb_hat'] = export_skinned(cp, g, os.path.join(DEST, f'{name}_hat_{g}.glb'))
    json.dump({'tris': len(L.data.polygons)}, open(os.path.join(DEST, f'{name}_{g}.json'), 'w'))
    log('export basis/netz max mm', info.get('basis_vs_mesh_mm'))
    return info


def run_c(hid):
    g = 'male' if hid.startswith('m_') else 'female'
    t0 = time.time()
    info = {'id': hid, 'sex': g}
    os.makedirs(DEST, exist_ok=True)
    base(g)
    if '--refit' in sys.argv and os.path.exists(os.path.join(B5C, 'stage', f'{hid}.blend')):
        M, S, baked, sinfo, T = load_stage(hid)
        info.update(sinfo); info['refit'] = True
        show(S, True)
        log('zwischenstand geladen', hid, tri_count(S))
        return finish_c(hid, g, M, S, baked, T, info, t0)
    M = mid_from_raw(hid)
    info['tris_mid'] = tri_count(M)
    T = align_landmarks(M, g, info)
    info['strip'] = strip_green_strict(M)
    log('puppe heraus', info['strip'], f'{time.time() - t0:.0f}s')
    lod = [a for a in sys.argv if a.startswith('--lod=')]
    if lod:
        # Prüfung: dieselbe Lage ohne Puppe in mehreren Dichten (Original-Material), für die Entscheidung „wie viele Dreiecke braucht der Zopf“
        for n in [int(x) for x in lod[0][6:].split(',')]:
            Lx = M.copy(); Lx.data = M.data.copy(); Lx.name = f'LOD_{n}'; scene().collection.objects.link(Lx); show(Lx, True)
            if tri_count(Lx) > n:
                dec_tris(Lx, n)
            log('lod', n, tri_count(Lx))
            render_views(g, f'{hid}_lod{n // 1000}k', {Lx.name, f'SK_Face_{g}_skin', f'SK_Body_{g}_skin'})
            bpy.data.objects.remove(Lx)
    S = M.copy(); S.data = M.data.copy(); S.name = 'SK_hair'; scene().collection.objects.link(S); show(S, True)
    if '--cull' in sys.argv:
        dec_tris(S, PRE_TRIS)                    # schnelles UV-erhaltendes Vor-Decimate, dann Sichtprüfung
        info['pre_tris'] = tri_count(S)
        info['cull'] = cull_hidden(S, g)
        log('verdeckte straehnen', info['cull'], f'{time.time() - t0:.0f}s')
    ntri = TRIS_BY_ID.get(hid, HAIR_TRIS)
    info['target_tris'] = ntri
    info['dec_steps'] = decimate_keep_uv(S, ntri, hid)
    info['islands'] = drop_islands(S)
    info['trim'] = trim_hair_c(S, g, hid)
    info['normals'] = clean_normals(S)
    log('vereinfacht', info['dec_steps'], info['islands'], info['normals'], f'{time.time() - t0:.0f}s')
    baked = None
    if '--nobake' not in sys.argv:
        baked, info['bake'] = bake_detail(hid, S, T)
        save_stage(hid, M, S, baked, info, T)
    return finish_c(hid, g, M, S, baked, T, info, t0)


def finish_c(hid, g, M, S, baked, T, info, t0):
    """Alles nach dem Bake: Passform, Stirnlinie, Hautabstand, Unterkappe, Karten, Formschlüssel, Hut-Fassung, Ausgabe."""
    PA = None
    if hid in EAR_KEEP:
        # Lauf A: der Stand der 4. Runde (ohne Feinschliff) – nur als Vorlage für die Ohrzone
        P_stage = coords(S)
        hairline_c(S, g, '', EAR_KEEP[hid])
        clearance_fix(S, g)
        push_faces_outside(S, base(g), clear=CLEAR * 0.7, max_push=0.01)
        PA = coords(S)
        set_coords(S, P_stage)
    info['fit'] = fit_tweak(S, M, g, hid)
    info['hairline'] = hairline_c(S, g, hid)
    info['clear'] = clearance_fix(S, g)
    info['face_push'] = push_faces_outside(S, base(g), clear=CLEAR * 0.7, max_push=0.01)
    if PA is not None:
        info['ear_keep'] = ear_keep(S, g, PA)
    info['head_guard'] = head_guard(S, g)
    cap, cinf = hair_cap_c(M, S, g, dict(REC_C, cap_tris=CAP_TRIS_C))
    info.update(cinf)
    n_hair = len(S.data.polygons)
    bm = bmesh.new(); bm.from_mesh(S.data); bm.from_mesh(cap.data)
    # fest in Dreiecke (Kappen-Vierecke): sonst prüft hat_squeeze das Viereck, der glTF-Export teilt es an der anderen Diagonale
    # (Lockenmähne: 0 Hut-Schnitte im Bau, 2 in der Datei)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3], quad_method='BEAUTY', ngon_method='BEAUTY')
    me = bpy.data.meshes.new(f'L_{hid}'); bm.to_mesh(me); bm.free()
    L = bpy.data.objects.new(f'L_{hid}', me); scene().collection.objects.link(L)
    bpy.data.objects.remove(cap)
    for nm in ('skc', 'skr'):
        a = L.data.attributes.get(nm)
        if a is not None:
            L.data.attributes.remove(a)
    while len(L.data.uv_layers) > 1:
        L.data.uv_layers.remove(L.data.uv_layers[1])
    smooth_normals(L, None)
    clean_normals(L)
    L['sk_sex'] = g
    L['sk_hid'] = hid
    L['n_hair_v'] = len(S.data.vertices)
    info['edge_final'] = edge_brief(coords(S), g)
    info['shell_final'] = shell_stats(coords(S), g)
    info['tris'] = tri_count(L); info['tris_hair'] = tri_count(S)
    info['inside_final'] = inside_count(L, base(g), 0.0)[0]
    info['tex'] = maps_1to1(hid, L, n_hair, REC_C, baked, (info.get('bake') or {}).get('src_dir'))
    log('karten', info['tex'])
    if '--preview' in sys.argv:
        preview(hid, L, g)
    info['out'] = export_hair(hid, L, g, REC_C)
    if '--rawprev' in sys.argv:
        bpy.data.objects.remove(M); bpy.data.objects.remove(S)
        raw_preview(hid, g, T)
    info['sec'] = round(time.time() - t0, 1)
    os.makedirs(os.path.join(TMP, f'hair_{hid}'), exist_ok=True)
    json.dump(info, open(os.path.join(TMP, f'hair_{hid}', f'hair_{hid}_c.json'), 'w'), indent=1, default=str)
    return info


_args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
for _hid in [a for a in _args if not a.startswith('--')]:
    try:
        rep = run_c(_hid)
        print('FERTIG', _hid, json.dumps({k: rep.get(k) for k in ('green_fit_mm', 'dec_steps', 'islands', 'tris', 'tris_hair', 'inside_final', 'bake', 'sec')}, default=str), flush=True)
    except Exception as e:
        import traceback
        print('FEHLER', _hid, repr(e), traceback.format_exc(), flush=True)
