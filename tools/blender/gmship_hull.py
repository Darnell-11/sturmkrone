# 4.9.8c-2: Rumpf eines Gold-Master-Schiffs (Außenhaut, Berghölzer, Kiel, Steven, Spiegel, Schanzkleid mit Pforten, Handlauf, Rüsten).
# Wird nach gmlib.py per exec geladen; alle Maße kommen aus dem Bauplan (Layout-JSON aus tools/ships/export_gm_layout.mjs).
# Steuerbord (+x) wird gebaut und an x = 0 gespiegelt. Umlaufsinn: Normalen zeigen nach außen (bzw. in den Raum, der sie sieht).

UW_PROFILE = [(0, -1.05), (0.12, -1.03), (0.3, -0.96), (0.5, -0.82), (0.7, -0.6), (0.86, -0.33), (0.95, -0.1), (1.0, 0)]

def _catmull(pts, per):
    o = []; n = len(pts)
    for i in range(n - 1):
        p0 = pts[max(0, i - 1)]; p1 = pts[i]; p2 = pts[i + 1]; p3 = pts[min(n - 1, i + 2)]
        for k in range(per):
            t = k / per; t2 = t * t; t3 = t2 * t
            f = lambda a, b, c, d: 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
            o.append((f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])))
    o.append(pts[-1])
    res = []
    for x, fy in o:
        lin = 0.0
        for i in range(n - 1):
            if pts[i][1] - 1e-9 <= fy <= pts[i + 1][1] + 1e-9:
                u = (fy - pts[i][1]) / ((pts[i + 1][1] - pts[i][1]) or 1)
                lin = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u
        res.append((max(x, lin), fy))
    return res

UWC = [p for p in _catmull(UW_PROFILE, 3) if p[1] < 0]

def gm_init(path):
    global H, D, L, HL, DRAFT, LY, PT, QZ0, QZ1, QTOPY, FZ0, FTOPY, CAB_A, CAB_B, FC, PORT_Y0, PORT_Y1, PW, RNG, DET
    H = Layout(path); D = H.D; L = H.L; HL = L / 2; DRAFT = H.hullDoc['draft']; LY = H.lay; PT = LY['points']
    q = LY['quarter']; f = LY['fore']
    QZ0 = q['z0']; QZ1 = q['z1']; QTOPY = D + q['top']; FZ0 = f['z0']; FTOPY = D + f['top']
    CAB_A = q['cabin']['zA']; CAB_B = q['cabin']['zB']
    FC = 0.15 / D                                   # Kupfer bis 15 cm über die Wasserlinie
    PORT_Y0 = D + LY['port']['sill']; PORT_Y1 = PORT_Y0 + LY['port']['h']; PW = LY['port']['w']
    RNG = random.Random(4981)
    # 4.9.8c-5: kleinere Klassen mit weniger Spanten (Dreiecks-Obergrenzen 32k/44k/58k); ab 38 m alle (Fregatte unverändert)
    DET = clamp01((L - 18) / 20)                    # Detailgrad: 0 Schaluppe … 1 ab Fregatte (Fregatte bit-gleich wie bisher)
    if L < 38 and len(H.stations) > 20:
        N = len(H.stations); n = max(20, int(round(N * (0.36 + 0.64 * DET))))
        keep = sorted(set(int(round(i * (N - 1) / (n - 1))) for i in range(n)))
        H.stations = [H.stations[i] for i in keep]
    if 'decks_init' in globals(): decks_init()     # 4.9.8c-5: Galerie-Maße je Klasse (gmship_decks.py)

# ---------------------------------------------------------------- Rumpf-Funktionen (wie hullGeometry2/hullSideX)
def hull_place(t, px, py):
    z = t * HL; rise = H.rise(z); rk = H.rake(z)
    pyy = py * (1 - max(0, t - 0.85) * 1.6) if py < 0 else py
    topK = clamp01((py + 0.3) / (D + 0.3)); hK = clamp01((py + DRAFT) / (D + DRAFT))
    counter = smooth(0, 1, (-0.78 - t) / 0.22) * L * 0.04 * (1 - hK) ** 1.5 if t < -0.78 else 0.0
    y = pyy + (rise if py > 0.5 else rise * max(0, (py + 1.05) / (D + 1.05)))
    return V(px, y, z + counter + rk * topK ** 1.3)

def hull_x(t, f, off=None):
    z = t * HL; w = H.w(z)
    tuck = 0.035 * smooth(0, -0.95, t) if t < 0 else 0.0
    flare = 0.11 * smooth(0.15, 0.95, t) if t > 0 else 0.0
    o = H.wale_off(f) if off is None else off
    return (H.base(f) + o) * (1 - tuck * f * f + flare * f) * w

def hull_pt(t, f, off=None):
    return hull_place(t, hull_x(t, f, off), f * D)

def uw_profile(t):
    """Unterwasser-Profil (px, py) vom Kiel bis 15 cm über die Wasserlinie"""
    w = H.w(t * HL)
    pts = [(x * w, fy * DRAFT) for x, fy in UWC]
    pts.append((hull_x(t, 0.0), 0.0))
    pts.append((hull_x(t, FC), FC * D))
    return pts

def resample(pts, n):
    acc = [0.0]
    for i in range(1, len(pts)):
        acc.append(acc[-1] + math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
    out = []; j = 0
    for k in range(n + 1):
        s = acc[-1] * k / n
        while j < len(pts) - 2 and acc[j + 1] < s: j += 1
        u = (s - acc[j]) / max(1e-9, acc[j + 1] - acc[j])
        out.append((lerp(pts[j][0], pts[j + 1][0], u), lerp(pts[j][1], pts[j + 1][1], u)))
    return out

def t_of(z):
    return clamp(z / HL, -1, 1)

# Zonen (A-Kanal = Anstrich-Zone / 16)
Z_WOOD, Z_HULL, Z_BLACK, Z_OCHRE, Z_UPPER, Z_GOLD, Z_COPPER, Z_IRON, Z_RED, Z_VARNISH, Z_ROPE, Z_TEX, Z_CREAM, Z_TAR, Z_BLUE, Z_DECK = range(16)

# ---------------------------------------------------------------- Außenhaut
WALE_ROWS = None
def skin_levels():
    """Höhenstufen der Haut über Wasser: (f, off, Art) – Art 'p' Planke, 'w' Bergholz; Stufen an Bergholz-Kanten doppelt"""
    lv = [(FC, 0.0, 'p')]
    def band(fa, fb, n):
        for k in range(1, n + 1): lv.append((fa + (fb - fa) * k / n, 0.0, 'p'))
    w = H.wales
    band(FC, w[0][0], 3)
    for i, (a, b, off) in enumerate(w):
        lv.append((a, off, 'w')); lv.append((b, off, 'w'))
        if i == len(w) - 1: break
        lv.append((b, 0.0, 'p'))
        band(b, w[i + 1][0], 4 if i == 0 else 3 if i == 1 else 2)
    return lv

def build_hull_skin(mb):
    """Außenhaut Steuerbord: Kupferplatten unter Wasser (Reihen nach Umfang), darüber Plankengänge zwischen den Berghölzern"""
    ts = [st['t'] for st in H.stations]
    n_uw = 7 + int(round(4 * DET))
    lv = skin_levels()
    cols = []
    for t in ts:
        # 4.9.8c-5: Kiel bis Wasserlinie gleichmäßig, die Wasserlinie selbst als Punkt (vorher schnitt die Sehne über die Wasserlinie bis
        # 12 cm in den Rumpf: Knick an der Wasserlinie, die Trocken-Maske stand dort nur 1,4 cm hinter der Haut)
        uw = uw_profile(t)
        col = [hull_place(t, px, py) for px, py in resample(uw[:-1], n_uw - 1)] + [hull_place(t, uw[-1][0], uw[-1][1])]
        for f, off, kind in lv[1:]:
            col.append(hull_place(t, hull_x(t, f, off if off else 0.0), f * D))
        cols.append(col)
    nrow = len(cols[0]) - 1
    ids = [[mb.v(p) for p in col] for col in cols]
    rowoff = [RNG.uniform(0, 4) for _ in range(nrow)]
    plank_i = 0
    for k in range(nrow):
        if k < n_uw:
            kind = 'copper'
        else:
            la = lv[k - n_uw]; lb = lv[k - n_uw + 1]
            if abs(la[0] - lb[0]) < 1e-9: kind = 'step'
            elif la[2] == 'w' and lb[2] == 'w' and la[1] == lb[1]: kind = 'wale'
            else: kind = 'plank'
        if kind == 'plank': plank_i += 1
        u_acc = rowoff[k]
        for i in range(len(cols) - 1):
            A, B = cols[i][k], cols[i][k + 1]; C, Dd = cols[i + 1][k + 1], cols[i + 1][k]
            du = (Dd - A).length
            if kind == 'copper':
                wA = min(1.0, (B - A).length / 0.5); wD = min(1.0, (C - Dd).length / 0.5)
                uv = [suv('iron', u_acc, 0), suv('iron', u_acc, wA), suv('iron', u_acc + du, wD), suv('iron', u_acc + du, 0)]
                mat, zone = 'iron', Z_COPPER
            elif kind == 'plank':
                sl = plank_i % 3
                uv = [suv('hull', u_acc, 0, sl, 3), suv('hull', u_acc, 1, sl, 3), suv('hull', u_acc + du, 1, sl, 3), suv('hull', u_acc + du, 0, sl, 3)]
                mat, zone = 'wood', Z_HULL
            elif kind == 'wale':
                uv = [suv('hull', u_acc, 0.05, 1, 3), suv('hull', u_acc, 0.95, 1, 3), suv('hull', u_acc + du, 0.95, 1, 3), suv('hull', u_acc + du, 0.05, 1, 3)]
                mat, zone = 'wood', Z_BLACK
            else:
                uv = [suv('plain', u_acc, 0), suv('plain', u_acc, 0.3), suv('plain', u_acc + du, 0.3), suv('plain', u_acc + du, 0)]
                mat, zone = 'wood', Z_BLACK
            mb.face([ids[i][k], ids[i][k + 1], ids[i + 1][k + 1], ids[i + 1][k]], uv, mat, zone)
            u_acc += du
    return cols

def build_transom_low(mb, col):
    """Spiegel unter der Galerie: Fläche zwischen Steuerbord- und Backbord-Rand des letzten Spants (t = −1), Planken quer"""
    for k in range(len(col) - 1):
        A, B = col[k], col[k + 1]
        A2, B2 = V(-A.x, A.y, A.z), V(-B.x, B.y, B.z)
        wA = 2 * A.x; wB = 2 * B.x
        hgt = (B - A).length
        if hgt < 1e-5: continue
        under = A.y < FC * D - 1e-4
        strip = 'iron' if under else 'hull'
        a1 = min(1.0, hgt / (0.5 if under else 0.25))
        sl = k % 3
        if under:
            uv = [suv('iron', -A.x, 0), suv('iron', A.x, 0), suv('iron', B.x, a1), suv('iron', -B.x, a1)]
        else:
            uv = [suv('hull', -A.x, 0, sl, 3), suv('hull', A.x, 0, sl, 3), suv('hull', B.x, a1, sl, 3), suv('hull', -B.x, a1, sl, 3)]
        mb.poly([A2, A, B, B2], uv, 'iron' if under else 'wood', Z_COPPER if under else Z_HULL, hint=(0, 0, -1))

# ---------------------------------------------------------------- Kiel, Steven, Ruder
def chaikin(pts, it=2, keep_ends=True):
    for _ in range(it):
        o = [pts[0]]
        for i in range(len(pts) - 1):
            a, b = pts[i], pts[i + 1]
            o.append(a * 0.75 + b * 0.25); o.append(a * 0.25 + b * 0.75)
        o.append(pts[-1]); pts = o
    return pts

def sweep_x(mb, pts, prof, mat, zone, strip, u0=0.0, caps=(False, False), side=None):
    """Profil quer zur Kurve: Seitenachse x, Normale = Tangente × x; prof = [(s, n)] (s quer in x, n senkrecht zur Kurve)"""
    X = Vector((1, 0, 0)) if side is None else Vector(side)
    rings = []; us = [u0]
    for i, p in enumerate(pts):
        a = pts[max(0, i - 1)]; b = pts[min(len(pts) - 1, i + 1)]
        T = (b - a).normalized(); N = T.cross(X).normalized()
        rings.append([p + X * s + N * n for s, n in prof])
        if i: us.append(us[-1] + (p - pts[i - 1]).length)
    P = len(prof)
    per = [0.0]
    for j in range(1, P): per.append(per[-1] + math.hypot(prof[j][0] - prof[j - 1][0], prof[j][1] - prof[j - 1][1]))
    tot = per[-1] or 1
    sm = strip_m(strip)
    for i in range(len(pts) - 1):
        for j in range(P - 1):
            uv = [suv(strip, us[i], per[j] / max(tot, sm)), suv(strip, us[i + 1], per[j] / max(tot, sm)),
                  suv(strip, us[i + 1], per[j + 1] / max(tot, sm)), suv(strip, us[i], per[j + 1] / max(tot, sm))]
            c = (rings[i][j] + rings[i + 1][j + 1]) / 2
            mid = (pts[i] + pts[i + 1]) / 2
            n = (rings[i][j] - rings[i][j + 1]).cross(rings[i + 1][j] - rings[i][j])
            mb.poly([rings[i][j], rings[i + 1][j], rings[i + 1][j + 1], rings[i][j + 1]], uv, mat, zone, hint=c - mid if (c - mid).length > 1e-6 else None)
    for e, ring in ((0, rings[0]), (1, rings[-1])):
        if caps[e]:
            d = (pts[1] - pts[0]) if e == 0 else (pts[-1] - pts[-2])
            mb.poly(ring, [suv(strip, s, min(1, abs(n) / sm)) for s, n in prof], mat, zone, hint=d * (1 if e else -1))
    return rings

def keel_line():
    """Kiel-Unterkante (Mittellinie) vom Achtersteven bis zum Bug, dann den Vorsteven hinauf bis zur Deckskante"""
    ts = [st['t'] for st in H.stations]
    keel = [hull_place(t, 0, UWC[0][1] * DRAFT) for t in ts]
    stem = []
    for px, py in resample(uw_profile(1.0), 14)[1:]:
        stem.append(hull_place(1.0, 0, py))
    for f in (0.2, 0.4, 0.6, 0.8, 1.0):
        stem.append(hull_place(1.0, 0, f * D))
    return keel, stem

def build_keel_stem(mb):
    keel, stem = keel_line()
    path = chaikin(keel[:-3] + stem, 1)
    # Kiel/Steven: 0,32 breit, 0,26 nach außen; am Bug schmaler (0,42 Steven-Breite oben)
    prof = [(-0.17, 0.06), (-0.17, -0.2), (-0.12, -0.26), (0.12, -0.26), (0.17, -0.2), (0.17, 0.06)]
    sweep_x(mb, path, prof, 'wood', Z_TAR, 'plain')
    # Vorsteven-Kopf über der Deckskante bis zum Handlauf (Fall nach vorn)
    top = stem[-1]
    # 4.9.8c-7: der Stevenkopf endet unter dem Bugspriet (Sattel), die Knechte daneben reichen über die Reling
    _s = LY['bowsprit']['sprit']
    hmax = max(0.12, _s['exit']['y'] - _s['rHeel'] / math.cos(_s['tilt']) - 0.1 - top.y)
    head = [top + V(0, h, lean_of(1.0) * h) for h in (0.0, hmax * 0.5, hmax)]
    sweep_x(mb, head, [(-0.215, 0.02), (-0.215, -0.16), (0.215, -0.16), (0.215, 0.02)], 'wood', Z_BLACK, 'plain', caps=(False, True))
    return path

def build_rudder(mb):
    col = [hull_place(-1.0, 0, py) for px, py in resample(uw_profile(-1.0), 11)]
    col += [hull_place(-1.0, 0, f * D) for f in (0.15, 0.3, 0.5)]
    # Achtersteven
    sweep_x(mb, col, [(-0.17, -0.06), (-0.17, 0.2), (0.17, 0.2), (0.17, -0.06)], 'wood', Z_TAR, 'plain')
    # Ruderblatt hinter dem Steven (hinten = −z): Breite unten 0,95, oben 0,45; Ruderkopf durch die Gillung
    post = [p + V(0, 0, -0.2) for p in col]
    y0, y1 = post[0].y, post[-1].y
    blade_top = 0.9
    pts = [p for p in post if p.y <= blade_top + 0.01]
    outer = []
    for p in pts:
        k = clamp01((p.y - y0) / (blade_top - y0))
        outer.append(p + V(0, 0, -(0.95 - 0.5 * k)))
    for side in (1, -1):
        for i in range(len(pts) - 1):
            a, b, c, d = pts[i], pts[i + 1], outer[i + 1], outer[i]
            mb.poly([a + V(side * 0.11, 0, 0), b + V(side * 0.11, 0, 0), c + V(side * 0.09, 0, 0), d + V(side * 0.09, 0, 0)],
                    [suv('plain', a.y, 0), suv('plain', b.y, 0), suv('plain', b.y, 0.95), suv('plain', a.y, 0.95)], 'wood', Z_COPPER, hint=(side, 0, 0))
    for i in range(len(pts) - 1):
        a, b = outer[i], outer[i + 1]
        mb.poly([a + V(0.09, 0, 0), b + V(0.09, 0, 0), b + V(-0.09, 0, 0), a + V(-0.09, 0, 0)],
                [suv('plain', a.y, 0), suv('plain', b.y, 0), suv('plain', b.y, 0.85), suv('plain', a.y, 0.85)], 'wood', Z_COPPER, hint=(0, 0, -1))
    a, d = pts[0], outer[0]
    mb.poly([a + V(0.11, 0, 0), d + V(0.09, 0, 0), d + V(-0.09, 0, 0), a + V(-0.11, 0, 0)], [suv('plain', 0, 0)] * 2 + [suv('plain', 1, 0.5)] * 2, 'wood', Z_COPPER, hint=(0, -1, 0))
    a, d = pts[-1], outer[-1]
    mb.poly([a + V(0.11, 0, 0), d + V(0.09, 0, 0), d + V(-0.09, 0, 0), a + V(-0.11, 0, 0)], [suv('plain', 0, 0)] * 2 + [suv('plain', 1, 0.5)] * 2, 'wood', Z_TAR, hint=(0, 1, 0))
    # Ruderschaft bis unter die Gillung
    stock = [pts[-1] + V(0, 0, -0.12), post[-1] + V(0, 0, -0.12)]
    beam(mb, stock[0], stock[1], 0.24, 0.26, 'wood', Z_TAR, 'plain', up=(0, 0, 1))
    # Fingerlinge/Ruderbeschläge (Eisenbänder quer über das Blatt)
    for k in range(5):
        p = pts[0] + (pts[-1] - pts[0]) * (0.1 + 0.2 * k)
        y = p.y
        ii = min(range(len(pts)), key=lambda i: abs(pts[i].y - y))
        wd = (outer[ii] - pts[ii]).length
        q0 = pts[ii] + V(0, 0, 0.16); q1 = pts[ii] + V(0, 0, -wd * 0.62)
        beam(mb, q0, q1, 0.25, 0.07, 'iron', Z_IRON, 'iron', up=(0, 1, 0))

# ---------------------------------------------------------------- Schanzkleid (über der Deckskante)
def lean_of(t):
    return 0.3 * smooth(0.74, 1.0, t)

def up_base(t):
    return hull_pt(t, 1.0)

def up_pt(t, h, b=None):
    b = b or up_base(t)
    return V(b.x - H.g('tum', t * HL) * h, b.y + h, b.z + lean_of(t) * h)

def rail_y(t):
    return H.g('rail', t * HL)

def zone_kind(zs):
    if zs < QZ1: return 'q'
    if zs >= FZ0: return 'f'
    return 'w'

def x_in(t, kind):
    zs = t * HL
    return H.g('bwMain', zs) if kind == 'w' else H.g('bwTop', zs)

def y_bot_in(kind):
    return QTOPY if kind == 'q' else FTOPY if kind == 'f' else D

def in_pt(t, y, kind, b=None):
    b = b or up_base(t)
    return V(x_in(t, kind), y, b.z + lean_of(t) * (y - b.y))

class Hole:
    def __init__(s, za, zb, y0, y1, kind):
        s.ta, s.tb, s.y0, s.y1, s.kind = t_of(za), t_of(zb), y0, y1, kind
        s.za, s.zb = za, zb

def upper_columns(extra_z=()):
    ts = set(round(st['t'], 6) for st in H.stations)
    zs = list(extra_z)
    for p in LY['ports']:
        zs += [p['z'] - PW / 2, p['z'] + PW / 2]
    e = LY['entry']; zs += [e['z'] - e['half'], e['z'] + e['half']]
    zs += [QZ1 + 0.09 * k for k in range(11)] + [FZ0 - 0.75 + 0.075 * k for k in range(11)]
    for z in zs: ts.add(round(t_of(z), 6))
    out = []
    for t in sorted(ts):
        if out and t - out[-1] < 0.0012 and not any(abs(t - t_of(z)) < 1e-6 for z in zs): continue
        out.append(t)
    return out

def holes_list():
    hs = []
    for p in LY['ports']:
        y0 = max(PORT_Y0, max(up_base(t_of(p['z'] + e)).y for e in (-PW / 2, PW / 2)) + 0.07)
        hs.append(Hole(p['z'] - PW / 2, p['z'] + PW / 2, y0, y0 + (PORT_Y1 - PORT_Y0), 'port'))
    e = LY['entry']
    hs.append(Hole(e['z'] - e['half'], e['z'] + e['half'], -10, 99, 'gate'))
    return hs

HO_BAND = 0.98   # Ockerband: von der Deckskante bis knapp über die Pforten, folgt dem Sprung
CAP_H = 0.245    # schwarzer Kopf unter dem Handlauf
PR = 0.75        # Plankenreihe = ganzer Hull-Streifen (3 Planken je Fläche)

def castle_line(kind):
    return QTOPY + 0.02 if kind == 'q' else FTOPY + 0.02

def outer_band(kind, hm, top_h, ym):
    """Anstrich des Schanzkleids außen: Ockerband, schwarz darüber, an den Kastellen ein blauer Fries; Kanten folgen dem Sprung"""
    if hm > top_h - CAP_H: return Z_BLACK
    if hm < HO_BAND: return Z_OCHRE
    # 4.9.8c-9: Kastell-Fries in dunklem Mahagoni (Z_UPPER) statt des blauen Streifens; Pilaster, Blendbögen und Gesims setzt gmship_soul
    if kind != 'w' and ym > castle_line(kind): return Z_UPPER
    return Z_BLACK

def build_upper(ext, cols, holes):
    """Außen- und Innenhaut des Schanzkleids, Pforten-Laibungen, Handlauf"""
    B = [up_base(t) for t in cols]
    Hs = [rail_y(t) - b.y for t, b in zip(cols, B)]
    # ---- außen
    vid = {}
    def vo(ci, h):
        h = clamp(h, 0, Hs[ci]); key = (ci, round(h, 4))
        if key not in vid: vid[key] = ext.v(up_pt(cols[ci], h, B[ci]))
        return vid[key], h
    rowoff = [RNG.uniform(0, 4) for _ in range(64)]
    u_at = [0.0]
    for i in range(1, len(cols)): u_at.append(u_at[-1] + (B[i] - B[i - 1]).length)
    def hole_rows(i):
        hs = [ho for ho in holes if ho.ta - 1e-7 <= cols[i] and cols[i + 1] <= ho.tb + 1e-7]
        return hs
    for i in range(len(cols) - 1):
        hs = hole_rows(i)
        kind = zone_kind((cols[i] + cols[i + 1]) / 2 * HL)
        Hm = max(Hs[i], Hs[i + 1])
        rows = [(k * PR, k * PR) for k in range(int(Hm / PR) + 1)] + [(Hs[i], Hs[i + 1])]
        bands = [(HO_BAND, HO_BAND), (Hs[i] - CAP_H, Hs[i + 1] - CAP_H)]
        if kind != 'w':
            yc = castle_line(kind); bands.append((yc - B[i].y, yc - B[i + 1].y))
        rows += bands
        for ho in hs:
            rows += [(ho.y0 - B[i].y, ho.y0 - B[i + 1].y), (ho.y1 - B[i].y, ho.y1 - B[i + 1].y)]
        hrow = [(min(max(a, 0), Hs[i]), min(max(b, 0), Hs[i + 1])) for a, b in rows]
        edge = set(round(ho.y0 - B[i].y, 3) for ho in hs) | set(round(ho.y1 - B[i].y, 3) for ho in hs) | set(round(a, 3) for a, _b in bands)
        keep = []
        for a, b in sorted(set((round(a, 4), round(b, 4)) for a, b in hrow), key=lambda r: r[0] + r[1]):
            if any(abs(a - e) < 0.06 and abs(a - e) > 1e-3 for e in edge): continue
            keep.append((a, b))
        for j in range(len(keep) - 1):
            (a0, a1), (b0, b1) = keep[j], keep[j + 1]
            hm = (a0 + a1 + b0 + b1) / 4
            ym = (B[i].y + B[i + 1].y) / 2 + hm
            if any(ho.y0 - 1e-4 <= ym <= ho.y1 + 1e-4 for ho in hs): continue
            k = int(hm / PR + 1e-6)
            i0, h0 = vo(i, a0); i1, h1 = vo(i, b0); i2, h2 = vo(i + 1, b1); i3, h3 = vo(i + 1, a1)
            ua, ub = u_at[i] + rowoff[k], u_at[i + 1] + rowoff[k]
            fr = lambda h: clamp01((h - k * PR) / PR)
            uv = [suv('hull', ua, fr(h0)), suv('hull', ua, fr(h1)), suv('hull', ub, fr(h2)), suv('hull', ub, fr(h3))]
            ext.face([i0, i1, i2, i3], uv, 'wood', outer_band(kind, hm, (Hs[i] + Hs[i + 1]) / 2, ym))
    # ---- innen
    vin = {}
    def vi(ci, y, kind):
        top = B[ci].y + Hs[ci]
        y = clamp(y, y_bot_in(kind), top); key = (ci, round(y, 4), kind)
        if key not in vin: vin[key] = ext.v(in_pt(cols[ci], y, kind, B[ci]))
        return vin[key], y
    for i in range(len(cols) - 1):
        zm = (cols[i] + cols[i + 1]) / 2 * HL
        kind = zone_kind(zm)
        yb = y_bot_in(kind)
        hs = hole_rows(i)
        top0, top1 = B[i].y + Hs[i], B[i + 1].y + Hs[i + 1]
        rows = [(yb + k * PR, yb + k * PR) for k in range(int((max(top0, top1) - yb) / PR) + 1)] + [(top0, top1)]
        for ho in hs:
            rows += [(ho.y0, ho.y0), (ho.y1, ho.y1)]
        edge = [ho.y0 for ho in hs] + [ho.y1 for ho in hs]
        keep = []
        for a, b in sorted(set((round(min(max(a, yb), top0), 4), round(min(max(b, yb), top1), 4)) for a, b in rows), key=lambda r: r[0] + r[1]):
            if any(abs(a - e) < 0.06 and abs(a - e) > 1e-3 for e in edge): continue
            keep.append((a, b))
        for j in range(len(keep) - 1):
            (a0, a1), (b0, b1) = keep[j], keep[j + 1]
            ym = (a0 + a1 + b0 + b1) / 4
            if any(ho.y0 - 1e-4 <= ym <= ho.y1 + 1e-4 for ho in hs): continue
            k = int((ym - yb) / PR + 1e-6)
            i0, y0 = vi(i, a0, kind); i1, y1 = vi(i, b0, kind); i2, y2 = vi(i + 1, b1, kind); i3, y3 = vi(i + 1, a1, kind)
            fr = lambda y: clamp01((y - yb - k * PR) / PR)
            ua, ub = u_at[i] + rowoff[k + 20], u_at[i + 1] + rowoff[k + 20]
            uv = [suv('hull', ua, fr(y0)), suv('hull', ub, fr(y3)), suv('hull', ub, fr(y2)), suv('hull', ua, fr(y1))]
            ext.face([i0, i3, i2, i1], uv, 'wood', Z_RED)
    # ---- Laibungen der Pforten und der Pforte zum Fallreep
    for ho in holes:
        ia = min(range(len(cols)), key=lambda i: abs(cols[i] - ho.ta)); ib = min(range(len(cols)), key=lambda i: abs(cols[i] - ho.tb))
        kind = 'w' if zone_kind(ho.za + 0.01) == 'w' or ho.kind == 'port' else zone_kind(ho.za)
        if ho.kind == 'port':
            ys, yt = ho.y0, ho.y1
            oa0 = up_pt(cols[ia], ys - B[ia].y, B[ia]); oa1 = up_pt(cols[ia], yt - B[ia].y, B[ia])
            ob0 = up_pt(cols[ib], ys - B[ib].y, B[ib]); ob1 = up_pt(cols[ib], yt - B[ib].y, B[ib])
            ka = zone_kind(cols[ia] * HL + 1e-4); kb = zone_kind(cols[ib] * HL - 1e-4)
            ia0 = in_pt(cols[ia], ys, 'w', B[ia]); ia1 = in_pt(cols[ia], yt, 'w', B[ia])
            ib0 = in_pt(cols[ib], ys, 'w', B[ib]); ib1 = in_pt(cols[ib], yt, 'w', B[ib])
            wd = (ia0 - oa0).length
            u = lambda a: suv('plain', a, 0)
            ext.poly([oa0, ob0, ib0, ia0], [suv('plain', 0, 0), suv('plain', PW, 0), suv('plain', PW, 1), suv('plain', 0, 1)], 'wood', Z_BLACK, hint=(0, 1, 0))
            ext.poly([oa1, ob1, ib1, ia1], [suv('plain', 0, 0), suv('plain', PW, 0), suv('plain', PW, 1), suv('plain', 0, 1)], 'wood', Z_BLACK, hint=(0, -1, 0))
            ext.poly([oa0, oa1, ia1, ia0], [suv('plain', 0, 0), suv('plain', 0.56, 0), suv('plain', 0.56, 1), suv('plain', 0, 1)], 'wood', Z_BLACK, hint=(0, 0, 1))
            ext.poly([ob0, ob1, ib1, ib0], [suv('plain', 0, 0), suv('plain', 0.56, 0), suv('plain', 0.56, 1), suv('plain', 0, 1)], 'wood', Z_BLACK, hint=(0, 0, -1))
        else:
            for ci, hint in ((ia, (0, 0, 1)), (ib, (0, 0, -1))):
                bt = B[ci]; tp = bt.y + Hs[ci]
                o0 = up_pt(cols[ci], 0, bt); o1 = up_pt(cols[ci], Hs[ci], bt)
                i0 = in_pt(cols[ci], D, 'w', bt); i1 = in_pt(cols[ci], tp, 'w', bt)
                ext.poly([o0, o1, i1, i0], [suv('plain', 0, 0), suv('plain', tp - D, 0), suv('plain', tp - D, 1), suv('plain', 0, 1)], 'wood', Z_BLACK, hint=hint)
    # ---- Handlauf (gerundete Kappe über beiden Häuten)
    gate = [ho for ho in holes if ho.kind == 'gate'][0]
    capv = []
    for i, t in enumerate(cols):
        kind = zone_kind(t * HL + (1e-4 if i < len(cols) - 1 else -1e-4))
        top = B[i].y + Hs[i]
        xo = up_pt(t, Hs[i], B[i]).x + 0.045; xi = x_in(t, kind) - 0.045
        z = up_pt(t, Hs[i], B[i]).z
        xm = (xo + xi) / 2
        prof = [(xi, top - 0.04), (xi, top + 0.05), (xi + 0.035, top + 0.088), (xm, top + 0.1), (xo - 0.035, top + 0.088), (xo, top + 0.05), (xo, top - 0.04)]
        capv.append([ext.v(V(x, y, z)) for x, y in prof])
    for i in range(len(cols) - 1):
        if gate.ta - 1e-7 <= cols[i] and cols[i + 1] <= gate.tb + 1e-7: continue
        for j in range(6):
            a, b = capv[i][j], capv[i][j + 1]; c, d = capv[i + 1][j + 1], capv[i + 1][j]
            mid = V(*ext.Vs[capv[i][3]]) - V(0, 0.06, 0)
            cen = (V(*ext.Vs[a]) + V(*ext.Vs[c])) / 2
            ext.face([a, b, c, d], [suv('plain', u_at[i], j / 6), suv('plain', u_at[i], (j + 1) / 6), suv('plain', u_at[i + 1], (j + 1) / 6), suv('plain', u_at[i + 1], j / 6)], 'wood', Z_BLACK, hint=cen - mid)
    for ci, hint in ((min(range(len(cols)), key=lambda i: abs(cols[i] - gate.ta)), (0, 0, 1)), (min(range(len(cols)), key=lambda i: abs(cols[i] - gate.tb)), (0, 0, -1))):
        ext.face(capv[ci], [suv('plain', 0, k / 7) for k in range(7)], 'wood', Z_BLACK, hint=hint)
    return B, Hs, u_at

def moulding(mb, cols, B, Hs, yfun, zone, r=0.034, tmin=-1, tmax=1, mat='gold', gaps=()):
    """Zierleiste entlang des Schanzkleids; an Öffnungen (gaps = [(ta, tb)], etwa die Fallreepspforte) unterbrochen"""
    segs = [[]]
    for i, t in enumerate(cols):
        if t < tmin - 1e-9 or t > tmax + 1e-9: continue
        if any(ta + 1e-6 < t < tb - 1e-6 for ta, tb in gaps):
            if segs[-1]: segs.append([])
            continue
        y = yfun(t, B[i], Hs[i])
        if y is None:
            if segs[-1]: segs.append([])
            continue
        h = y - B[i].y
        if h < 0 or h > Hs[i]:
            if segs[-1]: segs.append([])
            continue
        segs[-1].append(up_pt(t, h, B[i]))
        if any(abs(t - ta) < 1e-6 for ta, _tb in gaps) and len(segs[-1]) > 1:
            segs.append([])
    for pts in segs:
        pts = simplify_line(pts)
        if len(pts) > 1:
            tube(mb, pts, r, 6 if r > 0.028 else 5, mat, zone, 'plain')

def simplify_line(pts, max_len=1.1, max_deg=2.0):
    """Zierleisten ausdünnen: Punkt nur behalten, wenn die Richtung um mehr als max_deg dreht oder die Strecke zu lang wird"""
    if len(pts) < 3: return pts
    out = [pts[0]]
    for i in range(1, len(pts) - 1):
        a, b, c = out[-1], pts[i], pts[i + 1]
        d0 = (b - a); d1 = (c - b)
        if d0.length < 1e-6 or d1.length < 1e-6: continue
        ang = math.degrees(d0.angle(d1))
        if ang > max_deg or (c - a).length > max_len: out.append(b)
    out.append(pts[-1])
    return out

def build_channels(mb, cols, B, Hs):
    """Rüsten mit Rüsteisen, unteren und oberen Jungfern und Taljereeps (statisch)"""
    out = []
    for m in LY['masts']:
        de = m['deadeyes']; cy = m['chanY']; cx = m['chanX']
        za, zb = min(de) - 0.22, max(de) + 0.22
        ta, tb = t_of(za), t_of(zb)
        def hx(z, y):
            t = t_of(z); b = up_base(t)
            return up_pt(t, max(0, y - b.y), b).x if y >= b.y else hull_x(t, clamp01(y / D))
        xa, xb = hx(za, cy), hx(zb, cy)
        # Brett (0,09 dick), außen gerade bei cx + 0,1
        top = cy + 0.045; bot = cy - 0.045
        p = [V(xa - 0.02, top, za), V(cx + 0.12, top, za), V(cx + 0.12, top, zb), V(xb - 0.02, top, zb)]
        q = [V(v.x, bot, v.z) for v in p]
        L_ = zb - za
        mb.poly(p, [suv('plain', 0, 0), suv('plain', 0, 1), suv('plain', L_, 1), suv('plain', L_, 0)], 'wood', Z_BLACK, hint=(0, 1, 0))
        mb.poly(q, [suv('plain', 0, 0), suv('plain', 0, 1), suv('plain', L_, 1), suv('plain', L_, 0)], 'wood', Z_BLACK, hint=(0, -1, 0))
        mb.poly([p[1], p[2], q[2], q[1]], [suv('plain', 0, 0), suv('plain', L_, 0), suv('plain', L_, 0.4), suv('plain', 0, 0.4)], 'wood', Z_BLACK, hint=(1, 0, 0))
        mb.poly([p[0], p[1], q[1], q[0]], [suv('plain', 0, 0), suv('plain', 0.6, 0), suv('plain', 0.6, 0.4), suv('plain', 0, 0.4)], 'wood', Z_BLACK, hint=(0, 0, -1))
        mb.poly([p[3], p[2], q[2], q[3]], [suv('plain', 0, 0), suv('plain', 0.6, 0), suv('plain', 0.6, 0.4), suv('plain', 0, 0.4)], 'wood', Z_BLACK, hint=(0, 0, 1))
        # Stützknie unter dem Brett
        for z in (za + 0.15, (za + zb) / 2, zb - 0.15):
            x0 = hx(z, cy - 0.5)
            beam(mb, V(x0, cy - 0.55, z), V(cx - 0.05, cy - 0.06, z), 0.08, 0.1, 'wood', Z_BLACK, 'plain', up=(1, 1, 0))
        for zd in de:
            dc = V(cx, cy + 0.2, zd)
            # untere Jungfer (Scheibe, Achse quer zur Bordwand), Rüsteisen nach unten
            lathe(mb, [(0.0, -0.055), (0.145, -0.04), (0.145, 0.04), (0.0, 0.055)], 7, M_axis(dc, (1, 0, 0)), 'wood', Z_TAR, 'plain')
            y_low = cy - 1.45
            xl = hx(zd + 0.15, y_low) + 0.025
            beam(mb, dc + V(0, -0.14, 0), V(cx - 0.01, cy + 0.04, zd), 0.08, 0.025, 'iron', Z_IRON, 'iron', up=(1, 0, 0))
            beam(mb, V(cx - 0.01, cy - 0.05, zd), V(xl, y_low, zd + 0.15), 0.07, 0.025, 'iron', Z_IRON, 'iron', up=(1, 0, 0))
            lathe(mb, [(0.0, -0.03), (0.06, -0.03), (0.06, 0.03), (0.0, 0.03)], 6, M_axis(V(xl, y_low, zd + 0.15), (1, 0, 0)), 'iron', Z_IRON, 'iron')
            # obere Jungfer + drei Taljereeps
            du = V(cx, cy + 0.95, zd)
            lathe(mb, [(0.0, -0.055), (0.145, -0.04), (0.145, 0.04), (0.0, 0.055)], 7, M_axis(du, (1, 0, 0)), 'wood', Z_TAR, 'plain')
            for a in (-0.06, 0.0, 0.06):
                tube(mb, [dc + V(0, 0.12, a), du + V(0, -0.12, a)], 0.014, 4, 'wood', Z_ROPE, 'rope')
            out.append({'mast': m['z'], 'upper': (cx, cy + 0.95 + 0.14, zd)})
    return out
