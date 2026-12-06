# 4.9.5: Nachbearbeitung der exportierten Hero-Kleidung (ohne Blender, nur numpy) – läuft nach wear495.py.
#
#  1. Frau-Teile (top_/legs_/feet_/hands_): to_female überträgt das fertige Männer-Teil per NICP und schiebt danach bis zu 10 cm aus der
#     Frauenhaut. An offenen Säumen (Westen-Saum, Stiefelschaft, Stulpen) ergab das einzelne Zacken bis 46 cm. Die Netze von Mann und Frau
#     haben dieselben Eckpunkte in derselben Reihenfolge: das Verschiebungsfeld D = P_frau − P_mann ist glatt, Zacken sind Ausreißer darin.
#     Gruppen mit überdehnter Kante UND Abweichung vom Nachbar-Median bekommen D harmonisch aus den Nachbarn, danach 3 mm aus der Haut.
#  2. Dreispitz und Bandana: der ICP setzte beide auf den Meshy-Puppenkopf 3,3 cm zu tief (Krempe vor den Augen, Bandana auf den Lidern).
#     Dreispitz: starr anheben, bis die Öffnung vorn 1,2 cm über der Braue liegt, und gleichmäßig um die Bandhöhe weiten, bis der Schädel
#     (Ellipsoid aus den Merkmalen) mit 6 mm Luft hineinpasst. Bandana: nur die Stirnpartie stauchen (Saum vorn 8 mm über die Braue),
#     Scheitel und Knoten bleiben, wo sie sind.
#  3. Alle Kleidungsteile beider Geschlechter: Punkte bis 5 cm unter der Haut auf 3 mm heraus, dazu die Saum-Kappen des Lochfüllers
#     entfernen (siehe drop_caps). „Innen“ entscheidet skin_side (Mehrheit der 8 nächsten Hautnormalen, siehe dort).
#  4. Hosen: Futter unter echten Rissen (siehe lining) als Liste in der JSON des Teils; das Spiel baut daraus ein Netz (heroKit liningGeometry).
#
# Teil-Läufe: python tools/blender/hero495/fix495.py female | hats | skin | lining
# Immer von den unveränderten Exporten aus wear495.py starten (das Skript ist nicht idempotent).
#
# python tools/blender/hero495/fix495.py          (schreibt die GLB in public/assets/characters/hero495/wear/)
# python tools/blender/hero495/fix495.py --check  (nur messen)
import json, os, struct, sys
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
HERO = os.path.join(ROOT, 'public', 'assets', 'characters', 'hero495')
WEAR = os.path.join(HERO, 'wear')
CHECK = '--check' in sys.argv



def _hand_tuned_guard(path):
    """Fit-Studio-Schutz: von Hand nachgestellte Live-Dateien nie automatisch überschreiben (hand_tuned.py)."""
    import importlib.util
    here = os.path.join(ROOT, 'tools', 'blender', 'hero495', 'hand_tuned.py')
    spec = importlib.util.spec_from_file_location('hand_tuned', here)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    mod.guard(path)


class Glb:
    def __init__(self, path):
        self.path = path
        b = open(path, 'rb').read()
        jl = struct.unpack('<I', b[12:16])[0]
        self.j = json.loads(b[20:20 + jl])
        o = 20 + jl
        bl = struct.unpack('<I', b[o:o + 4])[0]
        self.bin = bytearray(b[o + 8:o + 8 + bl])
        p = self.j['meshes'][0]['primitives'][0]
        assert len(self.j['meshes']) == 1 and len(self.j['meshes'][0]['primitives']) == 1, path
        self.prim = p

    def _view(self, acc_i, comps):
        a = self.j['accessors'][acc_i]
        bv = self.j['bufferViews'][a['bufferView']]
        assert a['componentType'] == 5126 and bv.get('byteStride', comps * 4) == comps * 4, 'nur dichte Float-Daten'
        o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        return o, a['count']

    def get(self, name):
        o, n = self._view(self.prim['attributes'][name], 3)
        return np.frombuffer(bytes(self.bin[o:o + n * 12]), dtype='<f4').reshape(-1, 3).astype(np.float64)

    def set(self, name, X):
        i = self.prim['attributes'][name]
        o, n = self._view(i, 3)
        assert X.shape == (n, 3)
        self.bin[o:o + n * 12] = X.astype('<f4').tobytes()
        if name == 'POSITION':
            self.j['accessors'][i]['min'] = [float(v) for v in X.min(0)]
            self.j['accessors'][i]['max'] = [float(v) for v in X.max(0)]

    def tris(self):
        a = self.j['accessors'][self.prim['indices']]
        bv = self.j['bufferViews'][a['bufferView']]
        dt, sz = {5121: ('<u1', 1), 5123: ('<u2', 2), 5125: ('<u4', 4)}[a['componentType']]
        o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(bytes(self.bin[o:o + a['count'] * sz]), dtype=dt).reshape(-1, 3).astype(np.int64)

    def save(self):
        _hand_tuned_guard(self.path)
        js = json.dumps(self.j, separators=(',', ':')).encode()
        js += b' ' * (-len(js) % 4)
        bn = bytes(self.bin) + b'\0' * (-len(self.bin) % 4)
        total = 12 + 8 + len(js) + 8 + len(bn)
        out = struct.pack('<4sII', b'glTF', 2, total) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(bn), b'BIN\0') + bn
        open(self.path, 'wb').write(out)


def body_points(sex):
    """Haut und Unterwäsche des Körpers (Lage + Normale), alle Primitive."""
    path = os.path.join(HERO, f'body_{sex}.glb')
    b = open(path, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl])
    bin0 = 20 + jl + 8
    P, N = [], []
    for m in j['meshes']:
        for p in m['primitives']:
            for name, out in (('POSITION', P), ('NORMAL', N)):
                a = j['accessors'][p['attributes'][name]]
                bv = j['bufferViews'][a['bufferView']]
                o = bin0 + bv.get('byteOffset', 0) + a.get('byteOffset', 0)
                st = bv.get('byteStride', 12)
                raw = np.frombuffer(b[o:o + (a['count'] - 1) * st + 12], dtype=np.uint8)
                rows = np.lib.stride_tricks.as_strided(raw, shape=(a['count'], 12), strides=(st, 1))   # verschränkt seit 4.9.5
                out.append(np.ascontiguousarray(rows).view('<f4').reshape(-1, 3).astype(np.float64))
            if j['materials'][p['material']]['name'] != 'Body_SKIN':
                # Unterwäsche ist eine Doppelschale: die Innenseite (3 mm hinter der Außenseite, rund 40 % der Punkte) zeigt nach innen,
                # und unter ihr hat die Haut ein Loch. Vor dem Schritt der Frau stimmte so die Mehrheit für „innen“. Die Wäschestücke
                # sind kompakt (Slip, Mieder): Normalen zeigen von der Mitte des Stücks weg.
                q, n = P[-1], N[-1].copy()
                flip = (n * (q - q.mean(0))).sum(1) < 0
                n[flip] *= -1
                N[-1] = n
    return np.vstack(P), np.vstack(N)


def knn(Q, P, k=8, chunk=256):
    """k nächste Punkte (Index, Abstand), sortiert."""
    pp = (P * P).sum(1)
    idx = np.empty((len(Q), k), np.int64)
    dist = np.empty((len(Q), k))
    for s in range(0, len(Q), chunk):
        q = Q[s:s + chunk]
        dd = pp[None, :] - 2.0 * q @ P.T + (q * q).sum(1)[:, None]
        part = np.argpartition(dd, k, axis=1)[:, :k]
        pd = np.take_along_axis(dd, part, 1)
        o = np.argsort(pd, 1)
        idx[s:s + chunk] = np.take_along_axis(part, o, 1)
        dist[s:s + chunk] = np.sqrt(np.maximum(np.take_along_axis(pd, o, 1), 0))
    return idx, dist


def skin_side(Q, BP, BN, k=8):
    """Abstand über der Haut (s < 0 = innen) und Richtung nach außen – robust gegen Naht-Zwillinge.
    Am Körper liegen an UV-Nähten zwei Eckpunkte übereinander; bei einigen zeigt die Normale des einen nach innen (am Bauch der Frau
    z. B. (0,12; 0,04; 0,99) neben (0,47; 0,14; −0,87)). Der eine nächste Punkt entschied dann per Zufall der Reihenfolge, und Kleidung
    4,7 cm VOR dem Bauch galt als „innen“ und wurde hineingezogen. Darum: Mittel der k nächsten Normalen, nur die mit der Mehrheit."""
    idx, dist = knn(Q, BP, k)
    Nk = BN[idx]
    m = Nk.sum(1)
    agree = (Nk * m[:, None, :]).sum(-1) > 0
    n = (Nk * agree[..., None]).sum(1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    s = ((Q - BP[idx[:, 0]]) * n).sum(1)
    return s, n, dist[:, 0]


def push_out(X, sel, BP, BN, clear=0.003, reach=0.06):
    """Ausgewählte Punkte, die in der Haut stecken oder zu nah daran liegen, entlang der Hautnormale auf `clear` heraus."""
    if not sel.any():
        return 0
    ids = np.nonzero(sel)[0]
    s, n, d = skin_side(X[ids], BP, BN)
    mv = (s < clear) & (d < reach)
    X[ids[mv]] += n[mv] * (clear - s[mv])[:, None]
    return int(mv.sum())


def marks(sex):
    mk = json.load(open(os.path.join(HERO, f'body_{sex}_marks.json')))
    return mk, np.array(mk['skull']['c']), np.array(mk['skull']['r'])


# ---------------------------------------------------------------- 1. Zacken der Frau-Teile
def stretch(Pm, Pf, E, k):
    lm = np.linalg.norm(Pm[E[:, 0]] - Pm[E[:, 1]], axis=1)
    lf = np.linalg.norm(Pf[E[:, 0]] - Pf[E[:, 1]], axis=1)
    r = lf / np.maximum(lm * k, 1e-4)
    return r, lf


def repair_female(stem, k, BP, BN):
    gm = Glb(os.path.join(WEAR, f'{stem}_male.glb'))
    gf = Glb(os.path.join(WEAR, f'{stem}_female.glb'))
    Pm, Pf, Nf = gm.get('POSITION'), gf.get('POSITION'), gf.get('NORMAL')
    if len(Pm) != len(Pf):
        return {'stem': stem, 'skip': 'Eckpunktzahl verschieden'}
    # Lage-Gruppen (UV-Naht-Zwillinge) aus dem Männer-Netz
    _, gid = np.unique(np.round(Pm / 1e-5).astype(np.int64), axis=0, return_inverse=True)
    gid = gid.ravel()
    nG = int(gid.max()) + 1
    cnt = np.bincount(gid, minlength=nG).astype(float)
    mean = lambda X: np.stack([np.bincount(gid, X[:, c], nG) for c in range(3)], 1) / cnt[:, None]
    Gm, Gf = mean(Pm), mean(Pf)
    T = gf.tris()
    E = np.unique(np.sort(gid[np.vstack([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])], 1), axis=0)
    E = E[E[:, 0] != E[:, 1]]
    nb = [[] for _ in range(nG)]
    for a, b in E:
        nb[a].append(b); nb[b].append(a)
    r0, lf0 = stretch(Gm, Gf, E, k)
    bad0 = (r0 > 2.5) & (lf0 > 0.02)
    D = Gf - Gm
    flag = np.zeros(nG, bool)
    for _ in range(4):
        r, lf = stretch(Gm, Gm + D, E, k)
        bad = (r > 2.5) & (lf > 0.02)
        if not bad.any():
            break
        cand = np.zeros(nG, bool); cand[E[bad].ravel()] = True
        new = np.zeros(nG, bool)
        for g in np.nonzero(cand)[0]:
            if not nb[g]:
                continue
            med = np.median(D[nb[g]], 0)
            if np.linalg.norm(D[g] - med) > 0.015:
                new[g] = True
        if not new.any():
            # nur gestreckt, keine klare Spitze: beide Enden glätten
            new = cand
        # nur die Spitzen selbst – ein mitgeglätteter Nachbar-Ring zog an Falten (Hemd unter der Schärpe) einzelne Punkte 5 cm nach innen
        flag |= new
        fixed = ~flag
        for _ in range(300):
            Dn = D.copy()
            for g in np.nonzero(flag)[0]:
                if nb[g]:
                    Dn[g] = D[nb[g]].mean(0)
            D = np.where(fixed[:, None], D, Dn)
    r1, lf1 = stretch(Gm, Gm + D, E, k)
    bad1 = (r1 > 2.5) & (lf1 > 0.02)
    X = Pf.copy()
    vsel = flag[gid]
    X[vsel] = Pm[vsel] + D[gid[vsel]]
    pushed = push_out(X, vsel, BP, BN)
    # Zwillinge wieder gleich (das Herausschieben trifft beide gleich, aber sicher ist sicher)
    G2 = mean(X)
    X[vsel] = G2[gid[vsel]]
    # Normalen der reparierten Punkte aus den Nachbarn
    if vsel.any():
        Ng = mean(Nf)
        for _ in range(30):
            Nn = Ng.copy()
            for g in np.nonzero(flag)[0]:
                if nb[g]:
                    Nn[g] = Ng[nb[g]].mean(0)
            Ng = np.where(flag[:, None], Nn, Ng)
        Ng /= np.maximum(np.linalg.norm(Ng, axis=1, keepdims=True), 1e-9)
        Nf = Nf.copy(); Nf[vsel] = Ng[gid[vsel]]
    rep = {'stem': stem, 'bad_before': int(bad0.sum()), 'max_before': round(float(lf0[bad0].max()) if bad0.any() else 0, 3),
           'groups_fixed': int(flag.sum()), 'bad_after': int(bad1.sum()), 'max_after': round(float(lf1[bad1].max()) if bad1.any() else 0, 3),
           'pushed': pushed, 'max_move': round(float(np.linalg.norm(X - Pf, axis=1).max()), 3)}
    if not CHECK and flag.any():
        gf.set('POSITION', X)
        gf.set('NORMAL', Nf)
        gf.save()
    return rep


# ---------------------------------------------------------------- 2. Hut-Sitz
def ring_q(P, c, r):
    rel = P - c
    return np.sqrt((rel[:, 0] / r[0]) ** 2 + (rel[:, 2] / r[2]) ** 2)


def front_low(P, c, r):
    """Unterkante der Kopföffnung vorn (Blick −Z): tiefster Punkt nah am Kopf in der vorderen Hälfte."""
    q = ring_q(P, c, r)
    sel = (q < 1.25) & (P[:, 2] < c[2] - 0.5 * r[2])
    return P[sel, 1].min()


def seat_tricorn(stem, sex, above=0.012, air=0.006):
    g = Glb(os.path.join(WEAR, f'{stem}_{sex}.glb'))
    P = g.get('POSITION')
    mk, c, r = marks(sex)
    y0 = front_low(P, c, r)
    lift = mk['brow'] + above - y0
    X = P + np.array([0.0, lift, 0.0])
    y_open = y0 + lift
    # Band: Ring nah am Kopf knapp über der Öffnung; Schädel-Querschnitt in dieser Höhe
    q = ring_q(X, c, r)
    band = (q < 1.3) & (X[:, 1] < y_open + 0.03) & (X[:, 1] > y_open - 0.01)
    f = np.sqrt(np.maximum(1 - ((X[band, 1] - c[1]) / r[1]) ** 2, 0.05))
    qn = q[band] / f
    need = (1 + air / ((r[0] + r[2]) / 2)) / np.percentile(qn, 2)
    s = float(np.clip(need, 1.0, 1.15))
    piv = np.array([c[0], y_open, c[2]])
    X = piv + (X - piv) * s
    rep = {'stem': f'{stem}_{sex}', 'front_before': round(float(y0), 3), 'brow': mk['brow'], 'lift': round(float(lift), 3), 'scale': round(s, 3),
           'front_after': round(float(front_low(X, c, r)), 3), 'top': round(float(X[:, 1].max()), 3), 'skull_top': round(float(c[1] + r[1]), 3)}
    if not CHECK:
        g.set('POSITION', X)
        g.save()
    return rep


def seat_bandana(stem, sex, above=0.008, keep=0.05):
    g = Glb(os.path.join(WEAR, f'{stem}_{sex}.glb'))
    P = g.get('POSITION')
    mk, c, r = marks(sex)
    BP, BN = body_points(sex)
    y0 = front_low(P, c, r)
    target = mk['brow'] + above
    deficit = target - y0
    X = P.copy()
    if deficit > 0:
        top = mk['brow'] + keep
        wf = np.clip(((c[2] - P[:, 2]) / r[2] - 0.1) / 0.4, 0, 1)          # vorn 1, ab der Schläfe 0
        t = np.clip((top - P[:, 1]) / max(top - y0, 1e-3), 0, 1)
        X[:, 1] += wf * deficit * t
        moved = wf * t > 0
        pushed = push_out(X, moved, BP, BN, clear=0.002)
    else:
        pushed = 0
    rep = {'stem': f'{stem}_{sex}', 'front_before': round(float(y0), 3), 'brow': mk['brow'], 'deficit': round(float(deficit), 3),
           'front_after': round(float(front_low(X, c, r)), 3), 'pushed': pushed}
    if not CHECK:
        g.set('POSITION', X)
        g.save()
    return rep


# ---------------------------------------------------------------- 3. Blätter und Haut-Durchstiche (beide Geschlechter)
def half_width(BP, y, arm_y):
    """Halbe Körperbreite je Höhe (ohne die waagrechten Arme der T-Pose)."""
    sel = (np.abs(BP[:, 1] - y) < 0.02) & (BP[:, 1] < arm_y)
    return np.abs(BP[sel, 0]).max() if sel.any() else 0.0


def drop_caps(g):
    """Saum-Kappen: der Lochfüller (finish495 → fill_small_holes) schloss die Öffnungen an Saum, Hosenbein und Hals mit einer flachen
    Kappe. Wo die Öffnung weiter ist als der Körper, steht ihr Rand als waagrechte Klinge heraus (Lederweste, Kettenhemd, Lederhose am
    Knie). Kappen erkennt man an ihren Dreiecken: ein Fächer aus wenigen großen (15 – 65 cm²), das echte Netz hat 1 – 3 cm².
    Kappe = zusammenhängende waagrechte Fläche (|n.y| > 0,85) aus mindestens 4 Dreiecken mit im Mittel mindestens 7 cm² und dem
    Dreifachen des mittleren Dreiecks des Teils (Schulterdecken des Gehrocks haben 6 cm² bei 3,2 cm² Mittel und bleiben).
    Nur für Oberteile und Hosen (Sohlen und Handschuh-Oberseiten sind echte flache Flächen). Ihre Dreiecke werden entartet (nichts
    gezeichnet, Puffer und Eckpunkte unverändert).
    Ein früherer Weg („liegt zu 40 % im Körper“) übersah Kappen, die vor dem Bauch hängen, und hing am Innen-Test (siehe skin_side)."""
    P = g.get('POSITION')
    T = g.tris()
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    area = np.linalg.norm(n, axis=1) / 2
    n /= np.maximum(2 * area[:, None], 1e-12)
    flat = np.abs(n[:, 1]) > 0.85
    if flat.sum() < 4:
        return 0, T, 0
    _, gid = np.unique(np.round(P / 1e-5).astype(np.int64), axis=0, return_inverse=True)
    gid = gid.ravel()
    fi = np.nonzero(flat)[0]
    # Nachbarschaft der flachen Dreiecke über gemeinsame Kanten
    edge_owner = {}
    par = {int(i): int(i) for i in fi}

    def root(a):
        while par[a] != a:
            par[a] = par[par[a]]
            a = par[a]
        return a
    for i in fi:
        t = gid[T[i]]
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            e = (min(a, b), max(a, b))
            j = edge_owner.get(e)
            if j is None:
                edge_owner[e] = int(i)
            else:
                par[root(int(i))] = root(j)
    reg = np.array([root(int(i)) for i in fi])
    big = max(7e-4, 3 * float(np.median(area)))
    kill = np.zeros(len(T), bool)
    caps = 0
    for r in np.unique(reg):
        m = reg == r
        if m.sum() >= 4 and area[fi[m]].mean() >= big:
            kill[fi[m]] = True
            caps += 1
    if not kill.any():
        return 0, T, 0
    T2 = T.copy()
    T2[kill] = T2[kill][:, :1]
    return int(kill.sum()), T2, caps


def set_tris(g, T):
    a = g.j['accessors'][g.prim['indices']]
    bv = g.j['bufferViews'][a['bufferView']]
    dt = {5121: '<u1', 5123: '<u2', 5125: '<u4'}[a['componentType']]
    o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    raw = T.astype(dt).tobytes()
    g.bin[o:o + len(raw)] = raw


CAP_KEYS = {}      # Kappen-Dreiecke des Mannes je Teil (sortierte Eckpunkt-Tripel)


def push_garment(stem, sex, BP, BN, arm_y):
    g = Glb(os.path.join(WEAR, f'{stem}_{sex}.glb'))
    P = g.get('POSITION')
    T0 = g.tris()
    s, n, d = skin_side(P, BP, BN)
    inside = (s < 0.002) & (s > -0.05) & (d < 0.06)
    X = P.copy()
    X[inside] += n[inside] * (0.003 - s[inside])[:, None]
    # UV-Naht-Zwillinge gleich halten
    _, gid = np.unique(np.round(P / 1e-5).astype(np.int64), axis=0, return_inverse=True)
    gid = gid.ravel(); nG = int(gid.max()) + 1
    cnt = np.bincount(gid, minlength=nG).astype(float)
    G = np.stack([np.bincount(gid, X[:, c], nG) for c in range(3)], 1) / cnt[:, None]
    X = G[gid]
    nb, T2, caps = drop_caps(g) if stem.startswith(('top_', 'legs_')) else (0, None, 0)
    # Mann und Frau teilen (bis auf die je Geschlecht verschieden gefüllten kleinen Löcher) dieselben Dreiecke. Die Zacken-Reparatur der
    # Frau bog Kappen-Reste aus der Waagrechten (Lederweste: zwei Dreiecke mit 58 cm² an der Hüfte blieben stehen) – darum gelten die
    # Kappen des Mannes auch für sie.
    if stem.startswith(('top_', 'legs_')):
        keys = [tuple(t) for t in np.sort(T0, 1)]
        if sex == 'male':
            dead = np.nonzero((T2 != T0).any(1))[0] if T2 is not None and nb else []
            CAP_KEYS[stem] = {keys[i] for i in dead}
        elif CAP_KEYS.get(stem):
            T2 = T0.copy() if T2 is None or not nb else T2
            extra = [i for i, k in enumerate(keys) if k in CAP_KEYS[stem] and (T2[i] == T0[i]).all()]
            if extra:
                T2[extra] = T2[extra][:, :1]
                nb += len(extra)
    rep = {'stem': f'{stem}_{sex}', 'inside_1cm': int((s < -0.01).sum()), 'inside_2cm': int((s < -0.02).sum()), 'pushed': int(inside.sum()),
           'cap_tris': nb, 'caps': caps}
    if not CHECK:
        g.set('POSITION', X)
        if T2 is not None and nb:
            set_tris(g, T2)
        g.save()
    return rep


# ---------------------------------------------------------------- 4. Futter unter Rissen der Hosen
def skin_of(sex):
    """Nur die Haut (erstes Primitiv des Körpers = Punkt-Indizes 0 … n−1 der Abdeck-Listen) mit ihren Dreiecken."""
    path = os.path.join(HERO, f'body_{sex}.glb')
    b = open(path, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl])
    bin0 = 20 + jl + 8
    p = j['meshes'][0]['primitives'][0]
    assert j['materials'][p['material']]['name'] == 'Body_SKIN'
    def acc(i, comps, dt):
        a = j['accessors'][i]
        bv = j['bufferViews'][a['bufferView']]
        o = bin0 + bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        n = a['count'] * comps      # Index-Zugriffe zählen Indizes (SCALAR), Lagen zählen Punkte (VEC3)
        sz = np.dtype(dt).itemsize
        st = bv.get('byteStride', 0)
        if st and st != comps * sz:
            # verschränkte Puffer (Lage + Normale in einer bufferView, seit dem Körper-Neuaufbau 4.9.5): je Punkt `st` Byte weiter
            raw = np.frombuffer(b[o:o + (a['count'] - 1) * st + comps * sz], dtype=np.uint8)
            rows = np.lib.stride_tricks.as_strided(raw, shape=(a['count'], comps * sz), strides=(st, 1))
            return np.ascontiguousarray(rows).view(dt).reshape(-1).astype(np.float64 if dt == '<f4' else np.int64)
        return np.frombuffer(b[o:o + n * sz], dtype=dt).astype(np.float64 if dt == '<f4' else np.int64)
    P = acc(p['attributes']['POSITION'], 3, '<f4').reshape(-1, 3)
    N = acc(p['attributes']['NORMAL'], 3, '<f4').reshape(-1, 3)
    a = j['accessors'][p['indices']]
    T = acc(p['indices'], 1, {5123: '<u2', 5125: '<u4'}[a['componentType']]).reshape(-1, 3)
    return P, N, T


LINING_LIFT = 0.004
SPLIT_LEGS = ('legs_stoffhose', 'legs_schaerpe')   # Abschluss Block B: getrennte Oberschenkel, Restlöcher mit Futter


def ray_hits(O, D, V, T, reach):
    """Trifft der Strahl O + t·D (0 < t < reach) ein Dreieck (Möller–Trumbore, alle Dreiecke, in Blöcken)?"""
    hit = np.zeros(len(O), bool)
    A, B_, C = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    e1, e2 = B_ - A, C - A
    for s0 in range(0, len(O), 64):
        o, d = O[s0:s0 + 64, None, :], D[s0:s0 + 64, None, :]
        pv = np.cross(d, e2[None])
        det = (e1[None] * pv).sum(-1)
        ok = np.abs(det) > 1e-12
        inv = np.where(ok, 1.0 / np.where(ok, det, 1), 0)
        tv = o - A[None]
        u = (tv * pv).sum(-1) * inv
        qv = np.cross(tv, e1[None])
        v = (d * qv).sum(-1) * inv
        t = (e2[None] * qv).sum(-1) * inv
        hit[s0:s0 + 64] = (ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 0) & (t < reach)).any(1)
    return hit


def tri_dist(P, V, T, k=24):
    """Abstand jedes Punkts zur nächsten Dreiecksfläche (Kandidaten: k nächste Schwerpunkte; Ericson, nächster Punkt im Dreieck)."""
    C = V[T].mean(1)
    ci, _ = knn(P, C, min(k, len(C)))
    A, B_, Cc = V[T[ci, 0]], V[T[ci, 1]], V[T[ci, 2]]
    p = P[:, None, :]
    ab, ac, ap = B_ - A, Cc - A, p - A
    d1, d2 = (ab * ap).sum(-1), (ac * ap).sum(-1)
    bp = p - B_
    d3, d4 = (ab * bp).sum(-1), (ac * bp).sum(-1)
    cp = p - Cc
    d5, d6 = (ab * cp).sum(-1), (ac * cp).sum(-1)
    va, vb, vc = d3 * d6 - d5 * d4, d5 * d2 - d1 * d6, d1 * d4 - d3 * d2
    den = np.where(np.abs(va + vb + vc) > 1e-18, va + vb + vc, 1e-18)
    v, w = vb / den, vc / den
    Q = A + ab * v[..., None] + ac * w[..., None]                       # innen
    def seg(X, Y):
        e = Y - X
        t = np.clip(((p - X) * e).sum(-1) / np.maximum((e * e).sum(-1), 1e-18), 0, 1)
        return X + e * t[..., None]
    out = (va < 0) | (vb < 0) | (vc < 0)
    if out.any():                                                        # außen: nächster Punkt der drei Kanten
        E = [seg(A, B_), seg(A, Cc), seg(B_, Cc)]
        de = np.stack([np.linalg.norm(p - e, axis=-1) for e in E], -1)
        j = de.argmin(-1)
        Qe = np.stack(E, -2)[np.arange(len(P))[:, None], np.arange(ci.shape[1])[None], j]
        Q = np.where(out[..., None], Qe, Q)
    return np.linalg.norm(p - Q, axis=-1).min(1)


def lining(stem, sex, rad=0.06, span=0.15, near=0.08, holes=False):
    """Die Meshy-Hosen haben echte Risse (Lederhose und Beinschienen am Knie, Schärpenhose an der Kniekehle – schon in den Originalen).
    Durch sie sah man die Haut. Futter = Hautpunkte, die das Teil nicht verdeckt, über und unter denen aber Stoff liegt (gleiches Bein,
    waagrecht höchstens `rad`, senkrecht höchstens `span`) und die höchstens `near` vom Stoff entfernt sind. Das Spiel zeichnet diese Haut
    4 mm angehoben mit dem Material der Hose (gleiches Programm) und blendet die Haut darunter aus (heroKit `liningGeometry`).
    Ausgabe in der JSON des Teils: `lining` = [[Hautpunkt, nächster Stoffpunkt, dx, dy, dz], …] – der Stoffpunkt liefert die
    Texturkoordinate, d = Anhebung in 1/10 mm. Die Richtung ist die robuste Hautnormale (skin_side), je Lage gemittelt: an UV-Nähten
    zeigt bei manchen Zwillingen eine Normale nach innen, das Futter risse dort sonst 8 mm weit auf."""
    jp = os.path.join(WEAR, f'{stem}_{sex}.json')
    J = json.load(open(jp))
    cov = np.zeros(0, np.int64) if not J.get('cover') else np.array(J['cover'], np.int64)
    SP, SN, ST = skin_of(sex)
    G = Glb(os.path.join(WEAR, f'{stem}_{sex}.glb')).get('POSITION')
    free = np.ones(len(SP), bool)
    free[cov[cov < len(SP)]] = False
    arm_y = marks(sex)[0]['height'] * 0.79
    cand = np.nonzero(free & (SP[:, 1] > G[:, 1].min()) & (SP[:, 1] < min(G[:, 1].max(), arm_y)))[0]
    keep = np.zeros(len(SP), bool)
    for s in range(0, len(cand), 1024):
        c = cand[s:s + 1024]
        dxz = np.sqrt((SP[c, None, 0] - G[None, :, 0]) ** 2 + (SP[c, None, 2] - G[None, :, 2]) ** 2)
        dy = G[None, :, 1] - SP[c, None, 1]
        near_xz = dxz < rad
        above = (near_xz & (dy > 0.005) & (dy < span)).any(1)
        below = (near_xz & (dy < -0.005) & (dy > -span)).any(1)
        d3 = np.sqrt(dxz ** 2 + dy ** 2).min(1)
        keep[c] = above & below & (d3 < near)
    if holes:
        # Abschluss Block B (getrennte Hosenbeine): Haut unter einem Loch im Stoff – verdeckt ODER frei (verdeckte Haut blendet das Spiel aus,
        # das Loch wäre sonst durchsichtig). Loch = Strahl entlang der Hautnormale trifft binnen 4 cm keinen Stoff, der Stoff liegt aber
        # höchstens 2,5 cm entfernt UND ober- wie unterhalb (also mitten im Teil, nicht an Bund oder Saum).
        T = Glb(os.path.join(WEAR, f'{stem}_{sex}.glb')).tris()
        foot_y = marks(sex)[0]['height'] * 0.065       # Fußrücken/Knöchel (Mann 11 cm): dort ist es der offene Saum, kein Loch
        ca = np.nonzero((SP[:, 1] > max(G[:, 1].min(), foot_y)) & (SP[:, 1] < min(G[:, 1].max(), arm_y)))[0]
        gi, gd = knn(SP[ca], G, 1)
        ca = ca[gd[:, 0] < 0.025]
        ok = np.zeros(len(ca), bool)
        for s0 in range(0, len(ca), 1024):
            c = ca[s0:s0 + 1024]
            dxz = np.sqrt((SP[c, None, 0] - G[None, :, 0]) ** 2 + (SP[c, None, 2] - G[None, :, 2]) ** 2)
            dy = G[None, :, 1] - SP[c, None, 1]
            nx = dxz < rad
            d3 = np.sqrt(dxz ** 2 + dy ** 2)
            # unterhalb muss Stoff NAH sein (4 cm): unter einem Saum (kurze Hose, Schienbein) liegt der Stoff nur oben und seitlich
            ok[s0:s0 + 1024] = (nx & (dy > 0.005) & (dy < span)).any(1) & ((dy < -0.005) & (d3 < 0.04)).any(1)
        c2 = ca[ok]
        keep[:] = False      # seit 3B deckt die Abdeckung nur noch sicher Verdecktes ab: „frei mit Stoff drüber“ ist kein Riss mehr
        free = np.ones(len(SP), bool)   # Dreieck-Regel unten: jede Ecke muss Futter sein (verdeckt zählt nicht mehr als Ersatz)
        if len(c2):
            _, n2, _ = skin_side(SP[c2], SP, SN)
            ray = ~ray_hits(SP[c2] + n2 * 0.001, n2, G, T, 0.04)
            hole = np.zeros(len(SP), bool)
            hole[c2[ray]] = True
            # Nachbarn dazu (Haut unter dem Lochrand), sonst fehlt das Dreieck über dem Loch; Naht-Zwillinge mitnehmen
            _, gq = np.unique(np.round(SP / 1e-5).astype(np.int64), axis=0, return_inverse=True)
            gq = gq.ravel()
            ring = hole
            for _ in range(2):          # zwei Ringe: an Schlitz-Rändern streift der Strahl die Gegenkante und meldet „Stoff“
                r2 = np.zeros(len(SP), bool)
                r2[ST[ring[ST].any(1)].ravel()] = True
                twin = np.zeros(gq.max() + 1, bool); twin[gq[r2]] = True
                ring = twin[gq]
            keep |= ring
    # Futter-Dreiecke: alle Ecken frei-im-Riss oder verdeckt, mindestens eine im Riss. Das Spiel blendet jedes Haut-Dreieck aus, dessen
    # Ecken alle in Abdeckung ∪ Futter liegen – mit den Übergangs-Dreiecken bleibt zwischen Futter und verdeckter Haut kein Schlitz.
    tri = (keep | ~free)[ST].all(1) & keep[ST].any(1)
    used = np.zeros(len(SP), bool)
    used[ST[tri].ravel()] = True
    ids = np.nonzero(used)[0]
    pairs = []
    if len(ids):
        gi, _ = knn(SP[ids], G, 1)
        _, n, _ = skin_side(SP[ids], SP, SN)
        _, grp = np.unique(np.round(SP[ids] / 1e-5).astype(np.int64), axis=0, return_inverse=True)
        grp = grp.ravel()
        m = np.stack([np.bincount(grp, n[:, c]) for c in range(3)], 1)
        m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9)
        lift = np.full(len(ids), LINING_LIFT)
        if holes:
            # Abschluss Block B: liegt der Stoff näher als die Anhebung, stach das Futter als dunkle Punkte durch (Gesäß, Hüfte) –
            # dort 1,5 mm unter dem Stoff bleiben (mindestens 0,5 mm über der Haut, die darunter ohnehin ausgeblendet ist)
            T = Glb(os.path.join(WEAR, f'{stem}_{sex}.glb')).tris()
            lift = np.clip(tri_dist(SP[ids], G, T) - 0.0015, 0.0005, LINING_LIFT)
            lift = np.minimum.reduceat(lift[np.argsort(grp)], np.r_[0, np.nonzero(np.diff(np.sort(grp)))[0] + 1])[grp]
        off = np.round(m[grp] * lift[:, None] * 1e4).astype(int)
        pairs = [[int(a), int(b), int(o[0]), int(o[1]), int(o[2])] for a, b, o in zip(ids, gi[:, 0], off)]
    J['lining'] = pairs
    if not CHECK:
        _hand_tuned_guard(jp)
        json.dump(J, open(jp, 'w'), separators=(',', ':'))
    return {'stem': f'{stem}_{sex}', 'lining_verts': len(pairs), 'lining_tris': int(tri.sum())}


if __name__ == '__main__':
    mkm, _, _ = marks('male'); mkf, _, _ = marks('female')
    k = mkf['height'] / mkm['height']
    BP, BN = body_points('female')
    only = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not only or 'female' in only:
        for f in sorted(os.listdir(WEAR)):
            if not f.endswith('_female.glb') or not f.startswith(('top_', 'legs_', 'feet_', 'hands_')):
                continue
            stem = f[:-len('_female.glb')]
            if not os.path.exists(os.path.join(WEAR, f'{stem}_male.glb')):
                continue
            print(json.dumps(repair_female(stem, k, BP, BN)))
    if not only or 'hats' in only:
        for sex in ('male', 'female'):
            print(json.dumps(seat_tricorn('hat_dreispitz', sex)))
            print(json.dumps(seat_bandana('hat_bandana', sex)))
    if not only or 'skin' in only:
        for sex in ('male', 'female'):
            bp, bn = body_points(sex)
            arm_y = marks(sex)[0]['height'] * 0.79          # Achsel-Höhe der T-Pose (Mann 1,39 m, Frau 1,26 m)
            for f in sorted(os.listdir(WEAR)):
                if f.endswith(f'_{sex}.glb') and f.startswith(('top_', 'legs_', 'feet_', 'hands_')):
                    print(json.dumps(push_garment(f[:-len(f'_{sex}.glb')], sex, bp, bn, arm_y)))
    if not only or 'lining' in only:
        for sex in ('male', 'female'):
            for f in sorted(os.listdir(WEAR)):
                if f.endswith(f'_{sex}.glb') and f.startswith('legs_'):
                    st = f[:-len(f'_{sex}.glb')]
                    print(json.dumps(lining(st, sex, holes=st in SPLIT_LEGS)))
