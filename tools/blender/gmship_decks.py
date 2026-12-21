# 4.9.8c-2: Decks, Treppen, Schotten, Kajüte, Heckgalerie und Unterdeck eines Gold-Master-Schiffs (nach gmship_hull.py geladen).

def interp_x(pairs, z):
    """lineare Interpolation in einer Liste (z, x) aufsteigend nach z"""
    if z <= pairs[0][0]: return pairs[0][1]
    for i in range(len(pairs) - 1):
        if pairs[i][0] <= z <= pairs[i + 1][0]:
            u = (z - pairs[i][0]) / max(1e-9, pairs[i + 1][0] - pairs[i][0])
            return lerp(pairs[i][1], pairs[i + 1][1], u)
    return pairs[-1][1]

def ceil_x(z, y, col=1):
    """Innenkante der Wegerung im Unterdeck bei (z, y) aus dem Bauplan-Raster (col = 2: Halbbreite der Trocken-Maske)"""
    C = H.doc['ceiling']; z0 = C[0]['z']; st = C[1]['z'] - C[0]['z']
    i = clamp((z - z0) / st, 0, len(C) - 1.0001); i0 = int(i); u = i - i0
    def at(row):
        ys = row['ys']
        if y <= ys[0][0]: return ys[0][col]
        for k in range(len(ys) - 1):
            if ys[k][0] <= y <= ys[k + 1][0]:
                return lerp(ys[k][col], ys[k + 1][col], (y - ys[k][0]) / (ys[k + 1][0] - ys[k][0]))
        return ys[-1][col]
    return lerp(at(C[i0]), at(C[i0 + 1]), u)

def back_x(z, y):
    """4.9.8c-2: Hinterschale des Unterdecks – 2 bis 7 cm hinter der Wegerung, mindestens 2,5 cm vor dem Rand der Trocken-Maske"""
    zz = clamp(z, LY['lower']['z0'], LY['lower']['z1'])
    return ceil_x(z, y) + clamp(ceil_x(zz, y, 2) - ceil_x(zz, y) - 0.025, 0.02, 0.07)

# ---------------------------------------------------------------- Decks
def deck_patch(mb, y, zs, xl, holes=(), zone=Z_DECK, mat='deck', band=0.8, hint=(0, 1, 0), xe=(), uoff=None):
    """Planken längs z zwischen ±xl(z); Löcher (x0, x1, z0, z1); Plankenbänder symmetrisch zur Mittellinie"""
    XL = [xl(z) for z in zs]
    xmax = max(XL)
    xs = set(round(k * band, 4) for k in range(int(xmax / band) + 2))
    for h in holes: xs |= {round(abs(h[0]), 4), round(abs(h[1]), 4)}
    xs |= set(round(abs(v), 4) for v in xe)
    xs = sorted(xs); xs = [-v for v in reversed(xs) if v > 0] + xs
    uoff = uoff or [RNG.uniform(0, 3) for _ in range(40)]
    vid = {}
    def v(i, j):
        x = clamp(xs[j], -XL[i], XL[i]); key = (i, round(x, 4))
        if key not in vid: vid[key] = mb.v(V(x, y, zs[i]))
        return vid[key], x
    for i in range(len(zs) - 1):
        for j in range(len(xs) - 1):
            xc = (xs[j] + xs[j + 1]) / 2; zc = (zs[i] + zs[i + 1]) / 2
            if any(min(h[0], h[1]) <= xc <= max(h[0], h[1]) and h[2] <= zc <= h[3] for h in holes): continue
            b = int(abs(xc) / band)
            a0, x0 = v(i, j); a1, x1 = v(i, j + 1); a2, x2 = v(i + 1, j + 1); a3, x3 = v(i + 1, j)
            fr = lambda x: clamp01((abs(x) - b * band) / band)
            uo = uoff[b % len(uoff)] + (0.37 if xc < 0 else 0)
            uv = [suv('deck', zs[i] + uo, fr(x0)), suv('deck', zs[i] + uo, fr(x1)), suv('deck', zs[i + 1] + uo, fr(x2)), suv('deck', zs[i + 1] + uo, fr(x3))]
            mb.face([a0, a1, a2, a3], uv, mat, zone, hint=hint)

def zline(z0, z1, step, extra=()):
    zs = set(round(z, 4) for z in spaced(z0, z1, step)) | set(round(e, 4) for e in extra if z0 <= e <= z1)
    return sorted(zs)

def wall_xy(mb, z, x0, x1, y0, y1, holes=(), hint=(0, 0, 1), zone=Z_VARNISH, strip='hull', vertical=False, xl=None, mat='wood', step=0.25, ystep=None):
    """ebene Wand bei z (Planken quer, vertical = senkrechte Planken); Löcher (x0, x1, y0, y1); xl(y) begrenzt die Breite;
    ystep = Zeilenabstand (Standard 0,6 bei senkrechten Planken) – an gekrümmten Bordwänden so fein wie die Wegerung, sonst klafft die Sehne"""
    xs = set(round(v, 4) for v in spaced(x0, x1, step if vertical else 0.6))
    ys = set(round(v, 4) for v in spaced(y0, y1, ystep or (0.6 if vertical else step)))
    for h in holes: xs |= {round(h[0], 4), round(h[1], 4)}; ys |= {round(h[2], 4), round(h[3], 4)}
    xs = sorted(v for v in xs if x0 - 1e-6 <= v <= x1 + 1e-6); ys = sorted(v for v in ys if y0 - 1e-6 <= v <= y1 + 1e-6)
    vid = {}
    def v(i, j):
        x = xs[i]
        if xl: x = clamp(x, -xl(ys[j]), xl(ys[j]))
        key = (round(x, 4), j)
        if key not in vid: vid[key] = mb.v(V(x, ys[j], z))
        return vid[key], x
    pw = 0.25
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            xc = (xs[i] + xs[i + 1]) / 2; yc = (ys[j] + ys[j + 1]) / 2
            if any(h[0] <= xc <= h[1] and h[2] <= yc <= h[3] for h in holes): continue
            a0, xa = v(i, j); a1, xb = v(i + 1, j); a2, xc2 = v(i + 1, j + 1); a3, xd = v(i, j + 1)
            if vertical:
                k = int((xc - x0) / pw); fr = lambda x: clamp01((x - x0 - k * pw) / pw); sl = k % 3
                uv = [suv(strip, ys[j], fr(xa), sl, 3), suv(strip, ys[j], fr(xb), sl, 3), suv(strip, ys[j + 1], fr(xc2), sl, 3), suv(strip, ys[j + 1], fr(xd), sl, 3)]
            else:
                k = int((yc - y0) / pw); fr = lambda y: clamp01((y - y0 - k * pw) / pw); sl = k % 3
                uv = [suv(strip, xa, fr(ys[j]), sl, 3), suv(strip, xb, fr(ys[j]), sl, 3), suv(strip, xc2, fr(ys[j + 1]), sl, 3), suv(strip, xd, fr(ys[j + 1]), sl, 3)]
            mb.face([a0, a1, a2, a3], uv, mat, zone, hint=hint)

def reveal_xy(mb, z0, z1, h, zone=Z_VARNISH, mat='wood', bottom=True, top=True):
    """Laibung eines rechteckigen Lochs (x0, x1, y0, y1) zwischen zwei Wänden bei z0 und z1"""
    x0, x1, y0, y1 = h[:4]; d = abs(z1 - z0)
    P = lambda x, y, z: V(x, y, z)
    if bottom: mb.poly([P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], [suv('plain', 0, 0), suv('plain', x1 - x0, 0), suv('plain', x1 - x0, d / 0.21), suv('plain', 0, d / 0.21)], mat, zone, hint=(0, 1, 0))
    if top: mb.poly([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], [suv('plain', 0, 0), suv('plain', x1 - x0, 0), suv('plain', x1 - x0, d / 0.21), suv('plain', 0, d / 0.21)], mat, zone, hint=(0, -1, 0))
    mb.poly([P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1)], [suv('plain', 0, 0), suv('plain', y1 - y0, 0), suv('plain', y1 - y0, d / 0.21), suv('plain', 0, d / 0.21)], mat, zone, hint=(1, 0, 0))
    mb.poly([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], [suv('plain', 0, 0), suv('plain', y1 - y0, 0), suv('plain', y1 - y0, d / 0.21), suv('plain', 0, d / 0.21)], mat, zone, hint=(-1, 0, 0))

def bw_main(z): return H.g('bwMain', z)
def bw_top(z): return H.g('bwTop', z)
def cab_x(z): return H.g('cabin', z)

def build_main_deck(mb):
    hatch = LY['lower']['stair']; gr = LY['lower']['grating']
    holes = [(-hatch['w'] / 2, hatch['w'] / 2, hatch['zBot'], hatch['zTop']), (-gr['hx'], gr['hx'], gr['z0'], gr['z1'])]
    zs = zline(-HL, FZ0, 0.5, [QZ1, QZ1 - 0.001, hatch['zBot'], hatch['zTop'], gr['z0'], gr['z1'], CAB_B])
    xl = lambda z: cab_x(z) if z < QZ1 - 1e-4 else bw_main(z)
    deck_patch(mb, D, zs, xl, holes, zone=Z_DECK)
    # Wassergang längs der Bordwand (Kuhl)
    for sd in (1, -1):
        pts = [V(sd * (bw_main(z) - 0.07), D + 0.035, z) for z in zline(QZ1, FZ0, 0.5)]
        tube(mb, pts, 0.075, 4, 'wood', Z_TAR, 'plain')
    return holes

def build_quarterdeck(mb):
    zs = zline(-HL, QZ1, 0.5)
    deck_patch(mb, QTOPY, zs, bw_top, zone=Z_DECK)
    # Unterseite = Kajütendecke (cremefarben), Balken mit Knien
    deck_patch(mb, QTOPY - 0.1, zs, lambda z: cab_x(z) + 0.02, zone=Z_CREAM, mat='wood', hint=(0, -1, 0))
    # Stirnseite des Achterdecks über der Kajütenfront
    z = QZ1
    xb = bw_main(z)
    mb.poly([V(-xb, QTOPY - 0.32, z), V(xb, QTOPY - 0.32, z), V(xb, QTOPY, z), V(-xb, QTOPY, z)],
            [suv('plain', -xb, 0), suv('plain', xb, 0), suv('plain', xb, 1), suv('plain', -xb, 1)], 'wood', Z_BLACK, hint=(0, 0, 1))
    beams = []
    zb = CAB_B - 0.45
    while zb > CAB_A - 0.5:
        beams.append(zb); zb -= 1.2
    for zb in beams:
        xw = cab_x(zb)
        beam(mb, V(-xw, QTOPY - 0.2, zb), V(xw, QTOPY - 0.2, zb), 0.22, 0.2, 'wood', Z_VARNISH, 'plain', up=(0, 1, 0))
        for sd in (1, -1):
            knee(mb, V(sd * xw, QTOPY - 0.3, zb), sd, 0.42, 0.55, 0.16, Z_VARNISH)
    # Decksbalken-Längsträger (Unterzug) an der Wand
    for sd in (1, -1):
        pts = [V(sd * (cab_x(z) - 0.06), QTOPY - 0.16, z) for z in zline(-HL + 0.4, CAB_B, 0.6)]
        tube(mb, pts, 0.07, 4, 'wood', Z_VARNISH, 'plain')
    return beams

def knee(mb, corner, sd, arm_v, arm_h, th, zone, mat='wood'):
    """hängendes Knie: Ecke an Wand/Balken-Unterkante, Arm nach unten an der Wand und nach innen unter dem Balken"""
    c = corner; ins = -sd
    pts2 = [(0, 0), (0, -arm_v), (0.09, -arm_v + 0.05)]
    for k in range(1, 8):
        a = k / 8 * math.pi / 2
        pts2.append((0.09 + (arm_h - 0.09 - 0.12) * (1 - math.cos(a)), -arm_v + 0.05 + (arm_v - 0.05 - 0.09) * math.sin(a)))
    pts2 += [(arm_h, -0.09), (arm_h, 0)]
    front = [c + V(ins * px, py, th / 2) for px, py in pts2]
    back = [c + V(ins * px, py, -th / 2) for px, py in pts2]
    mb.poly(front, [suv('plain', px, clamp01(-py)) for px, py in pts2], mat, zone, hint=(0, 0, 1))
    mb.poly(back, [suv('plain', px, clamp01(-py)) for px, py in pts2], mat, zone, hint=(0, 0, -1))
    n = len(pts2)
    for i in range(n):
        a, b = front[i], front[(i + 1) % n]; c2, d = back[(i + 1) % n], back[i]
        m2 = (a + c2) / 2; cen = c + V(ins * arm_h * 0.3, -arm_v * 0.3, 0)
        mb.poly([a, b, c2, d], [suv('plain', 0, 0), suv('plain', (b - a).length, 0), suv('plain', (b - a).length, 0.4), suv('plain', 0, 0.4)], mat, zone, hint=m2 - cen)

def fore_outline():
    """Back-Deck: Innenkante (z, x) der Schanzkleid-Innenhaut in Deckshöhe"""
    pairs = []
    for t in [k / 200 for k in range(int(FZ0 / HL * 200), 201)]:
        b = up_base(t); p = in_pt(t, FTOPY, 'f', b)
        pairs.append((p.z, p.x))
    pairs.sort()
    return pairs

def build_forecastle(mb):
    pairs = fore_outline()
    zmax = pairs[-1][0]
    zs = zline(FZ0, zmax, 0.4, [p[0] for p in pairs if p[0] > zmax - 2.5])
    deck_patch(mb, FTOPY, zs, lambda z: interp_x(pairs, z), zone=Z_DECK)
    # Schott unter der Back (achtern), mit Tür und zwei Speigatten-Fenstern
    xb = bw_main(FZ0)
    # 4.9.8c-5: Türhöhe nach der Back (Schaluppe: 1,22 m Back)
    dhh = min(1.32, FTOPY - D - 0.14)
    door = (-0.45, 0.45, D, D + dhh)
    wall_xy(mb, FZ0, -xb, xb, D, FTOPY, [door], hint=(0, 0, -1), zone=Z_UPPER, strip='hull')
    mb.poly([V(-0.45, D, FZ0 + 0.06), V(0.45, D, FZ0 + 0.06), V(0.45, D + dhh, FZ0 + 0.06), V(-0.45, D + dhh, FZ0 + 0.06)],
            [suv('hull', 0, 0, 0, 3), suv('hull', 0, 1, 2, 3), suv('hull', 1.3, 1, 2, 3), suv('hull', 1.3, 0, 0, 3)], 'wood', Z_VARNISH, hint=(0, 0, -1))
    reveal_xy(mb, FZ0, FZ0 + 0.06, door, Z_BLACK, bottom=False)
    # Stirnkante der Back
    mb.poly([V(-xb, FTOPY - 0.12, FZ0), V(xb, FTOPY - 0.12, FZ0), V(xb, FTOPY + 0.0, FZ0), V(-xb, FTOPY, FZ0)],
            [suv('plain', -xb, 0), suv('plain', xb, 0), suv('plain', xb, 0.6), suv('plain', -xb, 0.6)], 'wood', Z_BLACK, hint=(0, 0, -1))
    return pairs

# ---------------------------------------------------------------- Treppen und Geländer
# 4.9.8c-9: Treppengeländer neu – profilierter Handlauf (Rundstab mit Unterstab), gedrechselte Docken auf der Wange und bündige
# Antrittspfosten oben und unten (Sockel, Schaft, Kappe, Knauf ohne Spalt). Die alte Form (Rundstange r 3,5 cm auf fünfeckigen Stangen
# alle 0,9 m) ist entfernt. Die Prüfdaten (Zahl der Geländer, Docken, Pfosten) gehen in die Befestigungsdaten (`railAudit`).
RAIL_AUDIT = {'stairRails': 0, 'balusters': 0, 'newels': 0, 'legacyPosts': 0}
NEWEL_HW = 0.065
KNOB_PROF = [(0.0, 0.0), (0.05, 0.0), (0.034, 0.03), (0.056, 0.075), (0.03, 0.118), (0.0, 0.13)]

def newel(mb, x, y0, z, h, zone=Z_BLACK):
    """Antrittspfosten auf der Lauffläche y0: Sockel, vierkantiger Schaft, Kappe mit Gesims und gedrechseltem Knauf (sitzt ohne Spalt auf der
    Kappe). Liefert die Oberkante der Kappe (= Fuß des Knaufs)."""
    box(mb, V(x, y0 + 0.07, z), NEWEL_HW + 0.016, 0.07, NEWEL_HW + 0.016, 'wood', zone, 'plain', grain=1)
    box(mb, V(x, y0 + h / 2, z), NEWEL_HW, h / 2, NEWEL_HW, 'wood', zone, 'plain', grain=1)
    box(mb, V(x, y0 + h + 0.014, z), NEWEL_HW + 0.012, 0.014, NEWEL_HW + 0.012, 'wood', Z_VARNISH, 'plain', grain=1)
    box(mb, V(x, y0 + h + 0.028 + 0.012, z), NEWEL_HW + 0.024, 0.012, NEWEL_HW + 0.024, 'wood', zone, 'plain', grain=1)
    top = y0 + h + 0.052
    lathe(mb, KNOB_PROF, 10, M_at(V(x, top, z)), 'wood', Z_VARNISH, 'plain', caps=(False, False))
    RAIL_AUDIT['newels'] += 1
    return top

def castle_newels():
    """Antrittspfosten an den Treppenöffnungen von Achterdeck und Back: (x, Lauffläche, z, Höhe) – auf der Linie der Treppenwangen, an der
    Brustwehr (gleiche Rechnung in Blender-Bau, Stufe-5-Gold und Prüfung)"""
    q = LY['quarter']; f = LY['fore']; out = []
    for sx in q['stairX']:
        for e in (-1, 1): out.append((sx + e * (q['stairW'] / 2 + 0.04), QTOPY, QZ1 - 0.07, 1.0))
    for sx in f['stairX']:
        for e in (-1, 1): out.append((sx + e * (f['stairW'] / 2 + 0.04), FTOPY, FZ0 + 0.07, 0.95))
    return out

def stair_rail(mb, xs, a, b, nrm, y_bot, z_bot, y_top, z_top, rail_h, top_newel=True):
    """Geländer einer Treppenseite: Docken stehen auf dem Rundstab der Wange (a – b + nrm), Handlauf rail_h über der Stufenlinie"""
    RAIL_AUDIT['stairRails'] += 1
    nh = rail_h + 0.06
    newel(mb, xs, y_bot, z_bot, nh)
    if top_newel: newel(mb, xs, y_top, z_top, nh)
    h0 = V(xs, y_bot + rail_h, z_bot); h1 = V(xs, y_top + rail_h, z_top)
    if not top_newel:
        # bis in den Brustwehr-Pfosten (7 cm hinter der Kante) verlängern: kein Spalt zwischen Handlauf und Pfosten
        dd = (h1 - h0).normalized(); h1 = h1 + dd * (0.085 / max(0.2, abs(dd.z)))
    tube(mb, [h0, h1], 0.042, 10, 'wood', Z_VARNISH, 'plain')
    du = V(0, -0.05, 0)
    tube(mb, [h0 + du, h1 + du], 0.026, 8, 'wood', Z_BLACK, 'plain')
    ln = abs(z_top - z_bot); n = max(2, int(ln / 0.28))
    for i in range(1, n):
        u = i / n
        zz = lerp(z_bot, z_top, u)
        # Fuß: Oberkante des Rundstabs auf der Wange an dieser Stelle (Wange und Handlauf haben verschiedene Endpunkte: über z interpolieren)
        wu = clamp01((zz - a.z) / ((b.z - a.z) or 1e-6))
        foot = a + (b - a) * wu + nrm
        y0 = foot.y - 0.012; y1 = lerp(y_bot, y_top, u) + rail_h - 0.06   # 1,2 cm in Rundstab und Unterstab eingelassen
        hb = y1 - y0
        if hb < 0.2: continue
        # 4.9.8c-13: gedrechselte Vasen-Docke wie die AAA-Balustrade (Fuß, Bauch, Hals, Kapitell; 6 Seiten wie zuvor – Dreiecks-Budget des Leviathan –, dunkler Lack statt Creme –
        # die schlanken hellen 6-Kant-Stäbe lasen sich als Holzstab-Rest)
        lathe(mb, [(0.03, 0.0), (0.046, hb * 0.34), (0.019, hb * 0.74), (0.032, hb)], 6, M_at(V(xs, y0, zz)), 'wood', Z_VARNISH, 'plain', caps=(False, False))
        RAIL_AUDIT['balusters'] += 1

def stair(mb, x, w, z_bot, y_bot, z_top, y_top, n, rails=(True, True), closed=True, zone=Z_WOOD, rail_h=0.9, posts=True, wangen=(True, True)):
    dz = z_top - z_bot; sgn = 1 if dz > 0 else -1
    run = abs(dz) / n; rise = (y_top - y_bot) / n
    for k in range(1, n):
        y = y_bot + k * rise; z = z_bot + dz * k / n
        za, zb = z - sgn * 0.03, z + sgn * (run + 0.0)
        box(mb, V(x, y - 0.025, (za + zb) / 2), w / 2 - 0.02, 0.025, abs(zb - za) / 2, 'wood', zone, 'plain', grain=0)
        # 4.9.8c-8: profilierte Stufe – runde Trittkante (Nase) an der Vorderkante, Lage und Maße der Stufe unverändert
        tube(mb, [V(x - w / 2 + 0.03, y - 0.025, za), V(x + w / 2 - 0.03, y - 0.025, za)], 0.026, 6, 'wood', zone, 'plain')
        if closed:
            mb.poly([V(x - w / 2 + 0.02, y - rise, z + sgn * 0.005), V(x + w / 2 - 0.02, y - rise, z + sgn * 0.005), V(x + w / 2 - 0.02, y - 0.05, z + sgn * 0.005), V(x - w / 2 + 0.02, y - 0.05, z + sgn * 0.005)],
                    [suv('plain', 0, 0), suv('plain', w, 0), suv('plain', w, 0.8), suv('plain', 0, 0.8)], 'wood', Z_BLACK, hint=(0, 0, -sgn))
    # Wangen
    for e in (-1, 1):
        if not wangen[0 if e < 0 else 1]: continue
        xs = x + e * (w / 2 + 0.04)
        a = V(xs, y_bot + 0.12, z_bot - sgn * 0.05); b = V(xs, y_top + 0.06, z_top + sgn * 0.02)
        beam(mb, a, b, 0.09, 0.34, 'wood', Z_BLACK, 'plain', up=(0, 1, 0))
        # 4.9.8c-8: profilierte Wange – Rundstab auf der Oberkante (liegt 1 cm in der Wange, nichts schwebt)
        _d = (b - a).normalized(); _n = (V(0, 1, 0) - _d * _d.y).normalized() * 0.172; tube(mb, [a + _n, b + _n], 0.03, 6, 'wood', Z_VARNISH, 'plain')
        if rails[0 if e < 0 else 1]:
            # 4.9.8c-9: profiliertes Geländer mit Docken und Antrittspfosten (oben steht an Achterdeck und Back der Brustwehr-Pfosten aus
            # castle_newels: top_newel=False, sonst stünden zwei Pfosten ineinander)
            stair_rail(mb, xs, a, b, _n + _n.normalized() * 0.03, y_bot, z_bot, y_top, z_top, rail_h, top_newel=posts)

def balustrade(mb, pts, h, zone=Z_VARNISH, step=0.22, base=True, rail_zone=Z_BLACK, r_top=0.045, bal_zone=None):
    """Geländer mit gedrechselten Docken entlang pts (auf Höhe der Lauffläche); 4.9.8c-9: zählt als alte Form (Prüfung: 0)"""
    RAIL_AUDIT['legacyPosts'] += 1
    bal_zone = zone if bal_zone is None else bal_zone
    tops = [p + V(0, h, 0) for p in pts]
    tube(mb, tops, r_top, 6, 'wood', rail_zone, 'plain')
    if base: tube(mb, [p + V(0, 0.05, 0) for p in pts], 0.04, 4, 'wood', rail_zone, 'plain')
    step = step + 0.1 * (1 - DET)                    # 4.9.8c-5: kleine Klassen mit weiterem Docken-Abstand (Dreiecks-Obergrenze)
    acc = 0.0; nxt = step / 2
    prof = [(0.045, 0.05), (0.028, 0.18), (0.056, h * 0.45), (0.028, h - 0.14), (0.04, h - 0.04)]
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]; ln = (b - a).length
        while nxt <= acc + ln:
            p = a + (b - a) * ((nxt - acc) / ln)
            lathe(mb, prof, 5, M_at(p), 'wood', bal_zone, 'plain', caps=(False, False))
            nxt += step
        acc += ln
    # Pfosten an den Enden
    for p in (pts[0], pts[-1]):
        box(mb, p + V(0, h / 2, 0), 0.06, h / 2 + 0.03, 0.06, 'wood', rail_zone, 'plain', grain=1)

def build_stairs(mb):
    q = LY['quarter']; f = LY['fore']; hs = LY['lower']['stair']
    # 4.9.8c-5: Stufenzahl aus der Höhe (~20 cm je Stufe; Fregatte 15 / 7 / 15 wie bisher)
    steps_of = lambda h: max(5, int(round(abs(h) / 0.2)))
    for sx in q['stairX']:
        stair(mb, sx, q['stairW'], QZ1 + q['stairLen'], D, QZ1, QTOPY, steps_of(QTOPY - D), posts=False)
    for sx in f['stairX']:
        stair(mb, sx, f['stairW'], FZ0 - f['stairLen'], D, FZ0, FTOPY, steps_of(FTOPY - D), posts=False)
    # 4.9.8c-9: Antrittspfosten an den Treppenöffnungen (oberes Ende der Treppengeländer, Ende der Brustwehr)
    for x, y0, z, h in castle_newels():
        newel(mb, x, y0, z, h)
    drop = LY['lower']['drop']
    if (LY.get('style') or {}).get('twinStair'):
        # zwei Läufe nebeneinander, gemeinsame Mittelwange mit Handlauf (gehört zum rechten Lauf)
        wr = (hs['w'] - 0.12) / 2; c = hs['w'] / 4 + 0.015
        stair(mb, hs['x'] - c, wr, hs['zTop'], D, hs['zBot'], D + drop, steps_of(drop), closed=False, rails=(True, False), wangen=(True, False))
        stair(mb, hs['x'] + c, wr, hs['zTop'], D, hs['zBot'], D + drop, steps_of(drop), closed=False)
    else:
        stair(mb, hs['x'], hs['w'], hs['zTop'], D, hs['zBot'], D + drop, steps_of(drop), closed=False)

def build_breast_rails(mb):
    # 4.9.8c-8: die Brustwehren sind Meshy-Bausteine (kit_balustrade_ornate, Befestigung module_mounts in gmship_evo.py); Schaluppe ohne
    return
    q = LY['quarter']; f = LY['fore']
    zq = QZ1 - 0.07
    xb = bw_top(QZ1) - 0.05
    # 4.9.8c-7: Lücken aus der Treppenliste (Schaluppe: nur eine Treppe)
    gaps = sorted((s - q['stairW'] / 2 - 0.08, s + q['stairW'] / 2 + 0.08) for s in q['stairX'])
    for seg in free_ranges(-xb, xb, gaps):
        if seg[1] - seg[0] < 0.2: continue
        pts = [V(x, QTOPY, zq) for x in spaced(seg[0], seg[1], 0.5)]
        balustrade(mb, pts, 0.95, Z_VARNISH, rail_zone=Z_BLACK, bal_zone=Z_CREAM)
    zf = FZ0 + 0.07
    xf = bw_top(FZ0) - 0.05
    fxa = abs(f['stairX'][0]) - f['stairW'] / 2 - 0.08; fxb = fxa + f['stairW'] + 0.16
    for seg in ((-xf, -fxb), (-fxa, fxa), (fxb, xf)):
        pts = [V(x, FTOPY, zf) for x in spaced(seg[0], seg[1], 0.5)]
        balustrade(mb, pts, 0.9, Z_VARNISH, rail_zone=Z_BLACK, bal_zone=Z_CREAM)

def build_hatch_and_grating(mb):
    hs = LY['lower']['stair']; gr = LY['lower']['grating']
    hx = hs['w'] / 2; za, zb = hs['zBot'], hs['zTop']
    # Süll der Niedergangsluke (vorn flach zum Hineingehen); 4.9.8c-8: das Geländer darauf sind Meshy-Bausteine (module_mounts)
    for sd in (1, -1):
        box(mb, V(sd * (hx + 0.06), D + 0.06, (za + zb) / 2), 0.06, 0.06, (zb - za) / 2 + 0.12, 'wood', Z_BLACK, 'plain')
    box(mb, V(0, D + 0.06, za - 0.06), hx + 0.12, 0.06, 0.06, 'wood', Z_BLACK, 'plain', grain=0)
    box(mb, V(0, D + 0.03, zb + 0.06), hx + 0.12, 0.03, 0.06, 'wood', Z_BLACK, 'plain', grain=0)
    # Gräting: Süll + gekreuzte Latten (Licht fällt ins Unterdeck)
    gx = gr['hx']; g0, g1 = gr['z0'], gr['z1']
    if centre_spec(): return                      # 4.9.8c-9: erhöhtes Süll baut build_centre (gmship_soul.py)
    for sd in (1, -1):
        box(mb, V(sd * (gx + 0.06), D + 0.05, (g0 + g1) / 2), 0.06, 0.05, (g1 - g0) / 2 + 0.12, 'wood', Z_BLACK, 'plain')
    for zz in (g0 - 0.06, g1 + 0.06):
        box(mb, V(0, D + 0.05, zz), gx, 0.05, 0.06, 'wood', Z_BLACK, 'plain', grain=0)
    # 4.9.8c-8: Latten-Gitter = Meshy-Gräting (kit_deck_grating_ornate, module_mounts)

# ---------------------------------------------------------------- Kajüte
def cabin_windows():
    """4.9.8c-5: Fenster der Kajütenfront je Seite (x0, x1): inneres neben der Tür (0,55 m), äußere (0,6 m) im Abstand 2,175 m,
    solange 0,4 m Wand bis zur Bordwand bleiben (Fregatte: 1,0 – 1,55 und 3,15 – 3,75 wie bisher)"""
    dh = LY['quarter']['doorHalf']
    lim = min(bw_main(QZ1), cab_x(CAB_B)) - 0.4
    x0 = dh + 0.2; out = []
    if x0 + 0.55 <= lim: out.append((x0, x0 + 0.55))
    c = x0 + 0.275 + 2.175
    while c + 0.3 <= lim:
        out.append((round(c - 0.3, 4), round(c + 0.3, 4))); c += 2.175
    return out

def build_cabin_front(mb):
    """Kajütenschott bei z1 (außen) / zB (innen) mit offener Doppeltür und vier Fenstern"""
    dh = LY['quarter']['doorHalf']
    z_out, z_in = QZ1, CAB_B
    door = (-dh, dh, D, D + 2.25)
    wins = []
    for a, b in cabin_windows():
        wins += [(-b, -a, D + 1.1, D + 2.05), (a, b, D + 1.1, D + 2.05)]
    xo = bw_main(z_out) + 0.02; xi = cab_x(z_in) + 0.02
    wall_xy(mb, z_out, -xo, xo, D, QTOPY - 0.32, [door] + wins, hint=(0, 0, 1), zone=Z_UPPER, strip='hull', vertical=True)
    wall_xy(mb, z_in, -xi, xi, D, QTOPY - 0.1, [door] + wins, hint=(0, 0, -1), zone=Z_VARNISH, strip='panel')
    for h in [door] + wins:
        reveal_xy(mb, z_in, z_out, h, Z_CREAM if h is not door else Z_BLACK, bottom=h is not door)
    # Türflügel offen nach innen gedreht (je 0,8 breit)
    for sd in (-1, 1):
        hinge = V(sd * dh, D, z_in)
        ang = math.radians(100)
        d = V(-sd * math.cos(ang) * 0, 0, 0)
        tip = hinge + V(-sd * dh * math.cos(ang), 0, -dh * math.sin(ang))
        n = (tip - hinge).normalized()
        nn = V(-n.z, 0, n.x)
        for yy in (0.0,):
            p = [hinge, tip, tip + V(0, 2.22, 0), hinge + V(0, 2.22, 0)]
            for off, hint in ((0.025, nn), (-0.025, -nn)):
                mb.poly([q + nn * off for q in p], [suv('panel', 0, 0), suv('panel', dh, 0), suv('panel', dh, 1), suv('panel', 0, 1)], 'wood', Z_VARNISH, hint=hint)
        beam(mb, tip + V(0, 0, 0), tip + V(0, 2.22, 0), 0.05, 0.05, 'wood', Z_GOLD, 'plain', up=(0, 0, 1))
    # Gesims über der Tür und Rahmen (gold)
    box(mb, V(0, min(D + 2.32, QTOPY - 0.4), z_out + 0.05), dh + 0.22, 0.07, 0.06, 'gold', Z_GOLD, 'carve', grain=0)
    for sd in (-1, 1):
        box(mb, V(sd * (dh + 0.1), D + 1.15, z_out + 0.04), 0.08, 1.15, 0.05, 'wood', Z_CREAM, 'plain', grain=1)
    return wins

def build_cabin_panelling(mb):
    """Vertäfelung der Kajüte: Sockel (Füllungen), Stuhlleiste (gold), obere Felder, Pilaster, Gesims"""
    z0, z1 = -HL + 0.05, CAB_B
    zs = zline(z0, z1, 0.4)
    for sd in (1, -1):
        def P(z, y, inset=0.0): return V(sd * (cab_x(z) - inset), y, z)
        rows = [(D, D + 1.0, 'panel', Z_VARNISH), (D + 1.06, D + 2.06, 'panel', Z_VARNISH), (D + 2.06, QTOPY - 0.1, 'panel', Z_CREAM)]
        for ya, yb, strip, zone in rows:
            for i in range(len(zs) - 1):
                za, zb = zs[i], zs[i + 1]
                a = clamp01((yb - ya) / 1.0)
                uv = [suv(strip, za, 0), suv(strip, zb, 0), suv(strip, zb, a), suv(strip, za, a)]
                mb.poly([P(za, ya), P(zb, ya), P(zb, yb), P(za, yb)], uv, 'wood', zone, hint=(-sd, 0, 0))
        # Stuhlleiste und Sockelleiste
        tube(mb, [P(z, D + 1.03, 0.015) for z in zs], 0.035, 5, 'gold', Z_GOLD, 'plain')
        tube(mb, [P(z, D + 0.06, 0.02) for z in zs], 0.05, 4, 'wood', Z_BLACK, 'plain')
        tube(mb, [P(z, QTOPY - 0.15, 0.02) for z in zs], 0.06, 5, 'gold', Z_GOLD, 'plain')
        # Pilaster zwischen den Balken
        zp = CAB_B - 0.45
        while zp > z0 + 0.3:
            c = P(zp, D + 1.6, 0.03)
            box(mb, c, 0.03, 1.55, 0.11, 'wood', Z_CREAM, 'panel', grain=1)
            box(mb, P(zp, QTOPY - 0.42, 0.06), 0.06, 0.08, 0.15, 'gold', Z_GOLD, 'carve', grain=2)
            zp -= 1.2

# ---------------------------------------------------------------- Heckgalerie
def gal_xs(y):
    return up_pt(-1.0, max(0, y - up_base(-1.0).y)).x

def gal_z(x, y, inset=0.0):
    xs = gal_xs(y); s = clamp(x / xs, -1, 1)
    y0 = up_base(-1.0).y
    bulge = max(0.08, 0.42 - 0.07 * (y - y0))
    return -HL - bulge * (1 - s * s) + inset

GAL_T = 0.3

def decks_init():
    """4.9.8c-5: Maße von Heckgalerie und Seitengalerie aus dem Bauplan (gm_init ruft das auf). s = Kajütenhöhe / 3,038 m: die Fregatte
    behält exakt ihre abgenommenen Werte (Fenster 4,98 – 6,36, fünf Fenster 1,22 m auseinander, Seitengalerie mit drei Fenstern)"""
    global GAL_Y, GAL_MID, GAL_WIN, GAL_PIL, GAL_KONS, QG
    s = (QTOPY - D) / 3.038
    GAL_Y = (D + 1.159 * s, D + 2.539 * s)
    GAL_MID = D + 1.779 * s
    xm = gal_xs(GAL_MID)
    k = 0
    while (k + 1) * 1.22 + 0.4 + 0.35 <= xm: k += 1
    GAL_WIN = [(i * 1.22, 0.42 if i == 0 else 0.4) for i in range(-k, k + 1)]
    GAL_PIL = [(i + 0.5) * 1.22 for i in range(-k, k)] + [-(k * 1.22 + 0.62), k * 1.22 + 0.62]
    xk = gal_xs(up_base(-1.0).y) - 0.5
    GAL_KONS = [i * 1.3 for i in range(-int(xk / 1.3), int(xk / 1.3) + 1)]
    # Seitengalerie: Fensterzahl nach Länge, kürzer, bis sie vor Pforten und Besan-Rüsten endet
    nq = 0 if L < 20 else 1 if L < 27 else 2 if L < 34 else 3 if L < 42 else 4 if L < 70 else 5
    pz = [p['z'] if isinstance(p, dict) else p for p in LY['ports']]
    lim = min([z - PW / 2 - 0.3 for z in pz] + [min(LY['masts'][-1]['deadeyes']) - 0.4])
    za = -HL + 0.45; win = []; full = zb = za
    while nq > 0:
        win = [round(za + 0.57 + 0.89 * i, 4) for i in range(nq)]
        full = win[-1] + 0.45; zb = full + 0.75
        if zb <= lim: break
        nq -= 1
    if nq == 0: win = []
    QG = dict(n=nq, za=za, zb=zb, full=full, yb=D + 0.779 * s, yt=QTOPY + 0.141, w=0.62 * min(1.0, LY['W'] / 10), wy=(D + 1.399 * s, D + 2.419 * s), win=tuple(win), ww=0.27)

def build_stern(mb, glass, lamp_pts):
    y0 = up_base(-1.0).y                    # Unterkante der Galerie = Deckskante am Heck
    yT = rail_y(-1.0)                       # Oberkante (Heckreling, Planken)
    holes = [(cx - hw, cx + hw, GAL_Y[0], GAL_Y[1]) for cx, hw in GAL_WIN]
    xs_all = sorted(set([round(v, 4) for v in spaced(-1, 1, 0.1)] + [round(clamp(e / gal_xs(GAL_MID), -1, 1), 4) for h in holes for e in h[:2]]))
    ys = sorted(set([round(v, 4) for v in spaced(y0, yT, 0.25)] + [GAL_Y[0], GAL_Y[1], round(QTOPY, 4)]))
    def P(s, y, inset): xs = gal_xs(y); x = s * xs; return V(x, y, gal_z(x, y, inset))
    for inset, hint_z in ((0.0, -1), (GAL_T, 1)):
        vid = {}
        def v(i, j):
            key = (i, j)
            if key not in vid: vid[key] = mb.v(P(xs_all[i], ys[j], inset))
            return vid[key]
        for i in range(len(xs_all) - 1):
            for j in range(len(ys) - 1):
                xc = (xs_all[i] + xs_all[i + 1]) / 2 * gal_xs(GAL_MID); yc = (ys[j] + ys[j + 1]) / 2
                if any(h[0] <= xc <= h[1] and h[2] <= yc <= h[3] for h in holes): continue
                if inset > 0 and not (D <= yc <= QTOPY - 0.1 or yc >= QTOPY): continue
                if yc > QTOPY - 0.1 and yc < QTOPY and inset > 0: continue
                # 4.9.8c-9: Heckspiegel in dunklem Mahagoni (Rumpfton) mit lackiertem Fensterband statt Blau/Creme
                zone = Z_UPPER if yc > GAL_Y[1] + 0.05 or yc < GAL_Y[0] - 0.05 else Z_VARNISH
                if inset > 0: zone = Z_VARNISH if yc < QTOPY else Z_RED
                sx0, sx1 = xs_all[i] * gal_xs(ys[j]), xs_all[i + 1] * gal_xs(ys[j])
                uv = [suv('hull', sx0, (ys[j] - y0) % 0.25 / 0.25), suv('hull', sx1, (ys[j] - y0) % 0.25 / 0.25),
                      suv('hull', sx1, min(1, (ys[j + 1] - y0) % 0.25 / 0.25 or 1)), suv('hull', sx0, min(1, (ys[j + 1] - y0) % 0.25 / 0.25 or 1))]
                mb.face([v(i, j), v(i + 1, j), v(i + 1, j + 1), v(i, j + 1)], uv, 'wood', zone, hint=(0, 0, hint_z))
    # Fensterlaibungen (tief), Sprossen, Glas außen
    for cx, hw in GAL_WIN:
        x0, x1 = cx - hw, cx + hw
        y_a, y_b = GAL_Y
        for (xa, ya), (xb, yb), hint in ((((x0, y_a), (x1, y_a), (0, 1, 0))), (((x0, y_b), (x1, y_b), (0, -1, 0))), (((x0, y_a), (x0, y_b), (1, 0, 0))), (((x1, y_a), (x1, y_b), (-1, 0, 0)))):
            a = V(xa, ya, gal_z(xa, ya)); b = V(xb, yb, gal_z(xb, yb))
            mb.poly([a, b, b + V(0, 0, GAL_T), a + V(0, 0, GAL_T)], [suv('plain', 0, 0), suv('plain', (b - a).length, 0), suv('plain', (b - a).length, 1), suv('plain', 0, 1)], 'wood', Z_VARNISH, hint=hint)
        # Rahmen und Sprossen 12 cm hinter der Außenfläche
        zr = lambda x, y: gal_z(x, y, 0.12)
        for k in range(4):
            x = x0 + (x1 - x0) * k / 3
            beam(mb, V(x, y_a, zr(x, y_a)), V(x, y_b, zr(x, y_b)), 0.035 if 0 < k < 3 else 0.06, 0.06, 'gold' if 0 < k < 3 else 'wood', Z_GOLD if 0 < k < 3 else Z_VARNISH, 'plain', up=(0, 0, 1))
        for k in range(5):
            y = y_a + (y_b - y_a) * k / 4
            beam(mb, V(x0, y, zr(x0, y)), V(x1, y, zr(x1, y)), 0.035 if 0 < k < 4 else 0.06, 0.06, 'gold' if 0 < k < 4 else 'wood', Z_GOLD if 0 < k < 4 else Z_VARNISH, 'plain', up=(0, 0, 1))
        # Glasscheibe: nur von außen sichtbar (einseitig, Normale nach achtern)
        gz = lambda x, y: gal_z(x, y, 0.1)
        glass.poly([V(x0, y_a, gz(x0, y_a)), V(x1, y_a, gz(x1, y_a)), V(x1, y_b, gz(x1, y_b)), V(x0, y_b, gz(x0, y_b))],
                   [(0, 0), (1, 0), (1, 1), (0, 1)], 'glass', Z_CREAM, hint=(0, 0, -1))
        # Pilaster zwischen den Fenstern (außen)
    for cx in GAL_PIL:
        if abs(cx) > gal_xs(GAL_MID) - 0.12: cx = math.copysign(gal_xs(GAL_MID) - 0.14, cx)
        pts = [V(cx, y, gal_z(cx, y) - 0.04) for y in (y0 + 0.05, GAL_Y[1] + 0.05)]
        beam(mb, pts[0], pts[1], 0.2, 0.08, 'wood', Z_VARNISH, 'panel', up=(0, 0, -1))
        box(mb, V(cx, GAL_Y[1] + 0.12, gal_z(cx, GAL_Y[1] + 0.12) - 0.07), 0.13, 0.07, 0.07, 'gold', Z_GOLD, 'carve', grain=0)
    # Gesims zwischen Fenstern und Achterdeck, Gürtel unter den Fenstern, Heckreling-Kappe
    for y, r, zone, mat in ((GAL_Y[1] + 0.24, 0.085, Z_GOLD, 'gold'), (GAL_Y[0] - 0.08, 0.06, Z_GOLD, 'gold'), (QTOPY + 0.02, 0.05, Z_GOLD, 'gold')):
        pts = [V(x, y, gal_z(x, y) - r * 0.4) for x in spaced(-gal_xs(y) + 0.02, gal_xs(y) - 0.02, 0.4)]
        tube(mb, pts, r, 10, mat, zone, 'plain')
    xsT = gal_xs(yT)
    cap = []
    for x in spaced(-xsT, xsT, 0.35):
        zo = gal_z(x, yT) - 0.045; zi = gal_z(x, yT, GAL_T) + 0.045
        zm = (zo + zi) / 2
        cap.append([V(x, yT - 0.04, zo), V(x, yT + 0.05, zo), V(x, yT + 0.088, zo + 0.035), V(x, yT + 0.1, zm), V(x, yT + 0.088, zi - 0.035), V(x, yT + 0.05, zi), V(x, yT - 0.04, zi)])
    for i in range(len(cap) - 1):
        for j in range(6):
            cen = (cap[i][j] + cap[i + 1][j + 1]) / 2; mid = (cap[i][3] + cap[i + 1][3]) / 2 - V(0, 0.06, 0)
            mb.poly([cap[i][j], cap[i][j + 1], cap[i + 1][j + 1], cap[i + 1][j]], [suv('plain', i * 0.35, j / 6), suv('plain', i * 0.35, (j + 1) / 6), suv('plain', (i + 1) * 0.35, (j + 1) / 6), suv('plain', (i + 1) * 0.35, j / 6)], 'wood', Z_BLACK, hint=cen - mid)
    # Heckbalkon (Stern-Walk) mit Docken, getragen von geschnitzten Konsolen
    yb = y0
    bal = []
    for x in spaced(-gal_xs(yb) + 0.05, gal_xs(yb) - 0.05, 0.3):
        bal.append(V(x, yb, gal_z(x, yb) - 0.62 * (1 - (x / gal_xs(yb)) ** 6)))
    inner = [V(p.x, yb, gal_z(p.x, yb) + 0.05) for p in bal]
    for i in range(len(bal) - 1):
        for yy, hint in ((yb, (0, 1, 0)), (yb - 0.12, (0, -1, 0))):
            mb.poly([V(inner[i].x, yy, inner[i].z), V(bal[i].x, yy, bal[i].z), V(bal[i + 1].x, yy, bal[i + 1].z), V(inner[i + 1].x, yy, inner[i + 1].z)],
                    [suv('deck', bal[i].x, 0), suv('deck', bal[i].x, 0.75), suv('deck', bal[i + 1].x, 0.75), suv('deck', bal[i + 1].x, 0)], 'deck', Z_DECK if yy == yb else Z_UPPER, hint=hint)
        a, b = bal[i], bal[i + 1]
        mb.poly([a + V(0, -0.12, 0), b + V(0, -0.12, 0), b, a], [suv('plain', a.x, 0), suv('plain', b.x, 0), suv('plain', b.x, 0.6), suv('plain', a.x, 0.6)], 'gold', Z_GOLD, hint=(0, 0, -1))
    # 4.9.8c-8: Docken des Heckbalkons = Meshy-Geländer (module_mounts)
    for x in GAL_KONS:
        z = gal_z(x, yb)
        tube(mb, [V(x, yb - 0.12, z - 0.5), V(x, yb - 0.45, z - 0.25), V(x, yb - 0.7, z - 0.02)], 0.07, 6, 'gold', Z_GOLD, 'carve', r_fn=lambda u: 0.08 - 0.04 * u)
    # 4.9.8c-4: Wappen-Kartusche, Laternenträger und Flaggenstock-Fuß entfernt (Stufe-5-Wappen, Heck-Laternen und Flaggenstock-Schuh
    # setzt gmship_evo.build_mounts / das Spiel); die Lampenpunkte bleiben für die Vorschau-Lichter
    for lp in PT['sternLamps']:
        lamp_pts.append(V(*lp))
    # Spiegel innen (unter der Galerie) und Fensterbank
    zi = -HL + 0.26
    xw = cab_x(-HL + 0.1)
    wall_xy(mb, zi, -xw, xw, D, y0 + 0.02, hint=(0, 0, 1), zone=Z_VARNISH, strip='panel')
    box(mb, V(0, D + 0.24, zi + 0.3), xw - 0.15, 0.24, 0.3, 'wood', Z_VARNISH, 'panel', grain=0)
    # 4.9.8c-8: Polster als dunkler gewebter Teppich (statt heller Platte)
    box(mb, V(0, D + 0.52, zi + 0.31), xw - 0.2, 0.05, 0.27, 'wood', Z_RED, 'carpet', grain=0)

# ---------------------------------------------------------------- Unterdeck
def build_lower_deck(mb):
    lo = LY['lower']; yF = lo['floorY']; z0, z1 = lo['z0'], lo['z1']
    yC = D - 0.1                                    # Unterkante der Hauptdeck-Planken
    yB = yC - 0.22                                   # Unterkante der Balken
    hs = lo['stair']; gr = lo['grating']
    holes = [(-hs['w'] / 2, hs['w'] / 2, hs['zBot'], hs['zTop']), (-gr['hx'], gr['hx'], gr['z0'], gr['z1'])]
    zs = zline(z0, z1, 0.4 + 0.3 * (1 - DET), [h[2] for h in holes] + [h[3] for h in holes])
    deck_patch(mb, yF, zs, lambda z: ceil_x(z, yF) + 0.03, zone=Z_DECK)
    deck_patch(mb, yC, zs, lambda z: ceil_x(z, yC) + 0.03, holes, zone=Z_WOOD, mat='wood', hint=(0, -1, 0))
    # Lukenschacht zwischen Decke und Deck
    for (x0, x1, za, zb) in holes:
        for p0, p1, hint in ((V(x0, 0, za), V(x1, 0, za), (0, 0, 1)), (V(x1, 0, zb), V(x0, 0, zb), (0, 0, -1)), (V(x0, 0, zb), V(x0, 0, za), (1, 0, 0)), (V(x1, 0, za), V(x1, 0, zb), (-1, 0, 0))):
            mb.poly([V(p0.x, yB, p0.z), V(p1.x, yB, p1.z), V(p1.x, D + 0.0, p1.z), V(p0.x, D, p0.z)],
                    [suv('plain', 0, 0), suv('plain', (p1 - p0).length, 0), suv('plain', (p1 - p0).length, 1), suv('plain', 0, 1)], 'wood', Z_BLACK, hint=hint)
    # Wegerung (Innenplanken) an beiden Seiten
    for sd in (1, -1):
        ys = sorted(set([round(v, 4) for v in spaced(yF - 0.05, yC, 0.25 + 0.15 * (1 - DET))]))
        vid = {}
        def v(i, j):
            key = (i, j)
            if key not in vid: vid[key] = mb.v(V(sd * ceil_x(zs[i], ys[j]), ys[j], zs[i]))
            return vid[key]
        for j in range(len(ys) - 1):
            sl = j % 3; uo = RNG.uniform(0, 3)
            for i in range(len(zs) - 1):
                mb.face([v(i, j), v(i + 1, j), v(i + 1, j + 1), v(i, j + 1)], [suv('hull', zs[i] + uo, 0, sl, 3), suv('hull', zs[i + 1] + uo, 0, sl, 3), suv('hull', zs[i + 1] + uo, 1, sl, 3), suv('hull', zs[i] + uo, 1, sl, 3)], 'wood', Z_WOOD, hint=(-sd, 0, 0))
        # Balkweger (Längsbalken unter den Decksbalken)
        tube(mb, [V(sd * (ceil_x(z, yB - 0.12) - 0.08), yB - 0.12, z) for z in zs], 0.11, 4, 'wood', Z_WOOD, 'plain')
        # 4.9.8c-2: Wassergang – schräge Leiste 24 × 24 cm in der Ecke Boden/Wegerung über die ganze Länge. An den Enden liegt die Wegerung in
        # Bodenhöhe bis 16 cm außerhalb der Trocken-Maske (sk-ocean34); dort schnitt die Meeresfläche im Orkan sichtbar durch die Ecke. Die Leiste
        # liegt überall ≥ 4 cm innerhalb der Maske, darüber ist die Wegerung ≥ 7 cm innen (geprüft gegen den CPU-Zwilling der Maske)
        WG = 0.24
        bot = [mb.v(V(sd * (ceil_x(z, yF) - WG), yF, z)) for z in zs]
        # Oberkante 3 cm hinter der Wegerung (deren Zeilen liegen auf yF − 0,05 + k · 0,25: zwischen zwei Zeilen ist sie eine Sehne – eine Kante genau
        # auf der Rumpfkurve stand vor ihr und ließ eine Haarfuge in den Raum hinter der Leiste)
        top = [mb.v(V(sd * (ceil_x(z, yF + WG) + 0.03), yF + WG, z)) for z in zs]
        for i in range(len(zs) - 1):
            mb.face([bot[i], bot[i + 1], top[i + 1], top[i]], [suv('plain', zs[i], 0), suv('plain', zs[i + 1], 0), suv('plain', zs[i + 1], 1), suv('plain', zs[i], 1)], 'wood', Z_WOOD, hint=(-sd, 1, 0))
    # 4.9.8c-2: Hinterschale. Die Außenhaut ist nur von außen sichtbar (einseitig): jede Haarfuge zwischen Wegerung, Boden, Leiste und Schotten
    # zeigte im Orkan das Meer jenseits der Bordwand (bis 80 Pixel). Dunkle geschlossene Schale hinter Wegerung, Boden und Endschotten – an den
    # Seiten zwischen Wegerung und Maskenrand (back_x; geprüft gegen den CPU-Zwilling der Maske), unter dem Boden 8 cm tief, hinter den
    # zurückgesetzten Türblättern der Schotten; reicht 13 cm über die Schotten hinaus, damit die Ecken dicht sind
    yS = yF - 0.08; zb = zline(z0 - 0.13, z1 + 0.13, 0.8 + 0.5 * (1 - DET)); yb = spaced(yS, yC + 0.05, 0.45 + 0.25 * (1 - DET))
    for sd in (1, -1):
        g = [[mb.v(V(sd * back_x(z, y), y, z)) for y in yb] for z in zb]
        for i in range(len(zb) - 1):
            for j in range(len(yb) - 1):
                mb.face([g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]], [suv('plain', zb[i], yb[j]), suv('plain', zb[i + 1], yb[j]), suv('plain', zb[i + 1], yb[j + 1]), suv('plain', zb[i], yb[j + 1])], 'wood', Z_BLACK, hint=(-sd, 0, 0))
    fl = [(mb.v(V(-(back_x(z, yS) + 0.02), yS, z)), mb.v(V(back_x(z, yS) + 0.02, yS, z))) for z in zb]
    for i in range(len(zb) - 1):
        mb.face([fl[i][0], fl[i][1], fl[i + 1][1], fl[i + 1][0]], [suv('plain', zb[i], 0), suv('plain', zb[i], 1), suv('plain', zb[i + 1], 1), suv('plain', zb[i + 1], 0)], 'wood', Z_BLACK, hint=(0, 1, 0))
    for zz, hint in ((z0 - 0.11, (0, 0, 1)), (z1 + 0.11, (0, 0, -1))):
        row = [(mb.v(V(-(back_x(zz, y) + 0.02), y, zz)), mb.v(V(back_x(zz, y) + 0.02, y, zz))) for y in yb]
        for j in range(len(yb) - 1):
            mb.face([row[j][0], row[j][1], row[j + 1][1], row[j + 1][0]], [suv('plain', 0, yb[j]), suv('plain', 1, yb[j]), suv('plain', 1, yb[j + 1]), suv('plain', 0, yb[j + 1])], 'wood', Z_BLACK, hint=hint)
    # Spanten (sichtbar, alle 2,4 m) mit hängenden Knien
    for zf in LY['frames']:
        for sd in (1, -1):
            path = [V(sd * ceil_x(zf, y), y, zf) for y in spaced(yF - 0.04, yB, 0.3)]
            sweep_x(mb, path, [(-0.11, 0.02), (-0.11, -0.13), (0.11, -0.13), (0.11, 0.02)] if sd > 0 else [(-0.11, -0.02), (-0.11, 0.13), (0.11, 0.13), (0.11, -0.02)], 'wood', Z_WOOD, 'plain', side=(0, 0, 1))
            knee(mb, V(sd * (ceil_x(zf, yB) - 0.12), yB, zf), sd, 0.55, 0.6, 0.18, Z_WOOD)
    # Decksbalken alle 1,2 m (an Luken und Masten geteilt) + Schlingen längs der Öffnungen
    mz = [m['z'] for m in LY['masts']]
    for zb in LY['beams']:
        xw = ceil_x(zb, yB) + 0.02
        cut = None
        for (x0, x1, za, zz) in holes:
            if za - 0.12 <= zb <= zz + 0.12: cut = max(abs(x0), abs(x1)) + 0.08
        if any(abs(zb - m) < 0.45 for m in mz): cut = 0.42
        if cut is None:
            beam(mb, V(-xw, yB + 0.11, zb), V(xw, yB + 0.11, zb), 0.24, 0.22, 'wood', Z_WOOD, 'plain', up=(0, 1, 0))
        else:
            for sd in (1, -1):
                beam(mb, V(sd * xw, yB + 0.11, zb), V(sd * cut, yB + 0.11, zb), 0.24, 0.22, 'wood', Z_WOOD, 'plain', up=(0, 1, 0))
    for (x0, x1, za, zz) in holes:
        for x in (x0 - 0.08, x1 + 0.08):
            beam(mb, V(x, yB + 0.11, za - 0.3), V(x, yB + 0.11, zz + 0.3), 0.16, 0.2, 'wood', Z_WOOD, 'plain', up=(0, 1, 0))
    for m in mz:
        if z0 < m < z1:
            for x in (-0.42, 0.42):
                beam(mb, V(x, yB + 0.11, m - 0.7), V(x, yB + 0.11, m + 0.7), 0.16, 0.2, 'wood', Z_WOOD, 'plain', up=(0, 1, 0))
            # Mastfischung: Keilring an Decke und Fuß
            lathe(mb, [(0.3, 0.0), (0.46, 0.02), (0.46, 0.14), (0.3, 0.18)], 12, M_at(V(0, yF, m)), 'wood', Z_TAR, 'plain', caps=(False, False))
            lathe(mb, [(0.3, -0.16), (0.42, -0.12), (0.42, 0.0), (0.3, 0.0)], 12, M_at(V(0, yB, m)), 'wood', Z_TAR, 'plain', caps=(False, False))
    # Endschotten mit Türen. 4.9.8c-2: Zeilen wie die Wegerung (0,25 m, gleicher Bereich) und 8 cm Überstand hinter die Wegerung – mit 0,6-m-Zeilen
    # lag die Sehne der Schottkante an der gewölbten Bordwand innerhalb der Wegerung (Fugen in den Ecken: Meer von innen sichtbar); die Türschwelle
    # schließt den Spalt zwischen Bodenkante und zurückgesetztem Türblatt
    # Breite aus der breitesten Stelle der Wegerung (bei y = 2,0 war die Wand dort, wo der Rumpf darunter weiter ausbaucht, zu schmal – die Kante blieb
    # hinter der Wegerung zurück)
    for zz, hint in ((z0, (0, 0, 1)), (z1, (0, 0, -1))):
        door = (-0.45, 0.45, yF, yF + 1.85)
        xm = max(ceil_x(zz, y) for y in spaced(yF - 0.05, yC, 0.05)) + 0.12
        wall_xy(mb, zz, -xm, xm, yF - 0.05, yC, [door], hint=hint, zone=Z_WOOD, strip='hull', vertical=True, xl=lambda y, zz=zz: ceil_x(zz, y) + 0.08, ystep=0.25)
        dz = -0.05 if hint[2] > 0 else 0.05
        mb.poly([V(-0.45, yF, zz + dz), V(0.45, yF, zz + dz), V(0.45, yF + 1.85, zz + dz), V(-0.45, yF + 1.85, zz + dz)], [suv('hull', 0, 0, 0, 3), suv('hull', 0, 1, 2, 3), suv('hull', 1.85, 1, 2, 3), suv('hull', 1.85, 0, 0, 3)], 'wood', Z_VARNISH, hint=hint)
        reveal_xy(mb, zz, zz + dz, door, Z_BLACK, bottom=True)
        for k in range(3):
            y = yF + 0.3 + k * 0.6
            box(mb, V(0.0, y, zz + dz * 1.6), 0.4, 0.035, 0.012, 'iron', Z_IRON, 'iron', grain=0)
    # 4.9.8c-4: Lampenhaken entfernt (die Hängelaternen hängen mit ihrer Öse direkt am Balken)

# ---------------------------------------------------------------- Seitengalerien (Quarter Galleries) und Spiegel-Füllungen

def x_surf(z, y):
    t = t_of(z); b = up_base(t)
    return up_pt(t, y - b.y, b).x

def build_quarter_gallery(mb, glass):
    """Steuerbord-Seitengalerie am Achterschiff: gewölbter Erker mit drei Fenstern (Laibung, Sprossen, Glas, dunkler Raum dahinter),
    Pilaster, Gesims, Bleidach mit Knauf, hängender Zapfen darunter; Backbord entsteht durch Spiegeln. 4.9.8c-5: Maße aus decks_init (QG)"""
    if not QG['n']: return
    za, zb, zf, yb, yt, W = QG['za'], QG['zb'], QG['full'], QG['yb'], QG['yt'], QG['w']
    wy0, wy1 = QG['wy']
    wins = [(c - QG['ww'], c + QG['ww']) for c in QG['win']]
    zs = sorted(set([round(z, 4) for z in spaced(za, zf, 0.3)] + [round(e, 4) for w in wins for e in w] +
                    [round(zf + (zb - zf) * k / 6, 4) for k in range(1, 7)]))
    def wid(z):
        if z <= zf: return W
        u = (z - zf) / (zb - zf); return W * (1 - u * u) ** 0.8 if u < 1 else 0.0
    def xb(z): return max(x_surf(z, yb), x_surf(z, yt)) + 0.0
    y2, y3 = yb + 0.38, yt - 0.42
    ys_face = sorted(set([y2, y3, wy0, wy1] + [y2 + k * PR for k in range(1, 3) if y2 + k * PR < y3 - 0.06]))
    # 4.9.8c-9: bauchig aus dem Rumpf wachsend – runder Bauch unten (vier Stützpunkte statt zwei) und gewölbter Übergang zum Dach
    def prof(z):
        w = wid(z); x0 = xb(z)
        lo = [(x_surf(z, yb) - 0.03, yb), (x0 + w * 0.34, yb + 0.03), (x0 + w * 0.66, yb + 0.12), (x0 + w * 0.88, yb + 0.25)]
        face = [(x0 + w, y) for y in ys_face]
        hi = [(x0 + w * 0.93, yt - 0.33), (x0 + w * 0.76, yt - 0.17), (x0 + w * 0.46, yt - 0.06), (x_surf(z, yt) - 0.03, yt)]
        return lo + face + hi
    n_lo, n_face = 4, len(ys_face)
    rings = [[mb.v(V(x, y, z)) for x, y in prof(z)] for z in zs]
    ul = [0.0]
    for i in range(1, len(zs)): ul.append(ul[-1] + zs[i] - zs[i - 1])
    npt = len(rings[0])
    for i in range(len(zs) - 1):
        zm = (zs[i] + zs[i + 1]) / 2
        for j in range(npt - 1):
            ya = prof(zs[i])[j][1]; ybb = prof(zs[i])[j + 1][1]; ym = (ya + ybb) / 2
            on_face = n_lo <= j < n_lo + n_face - 1
            if on_face and wy0 - 1e-4 <= ym <= wy1 + 1e-4 and any(a - 1e-4 <= zm <= b + 1e-4 for a, b in wins): continue
            # 4.9.8c-9: dunkles Mahagoni (Rumpfton Z_UPPER) mit lackiertem Fensterband statt blau-cremefarbener Streifen
            if j < n_lo: zone, strip = Z_UPPER, 'hull'
            elif on_face: zone, strip = (Z_VARNISH if wy0 - 1e-4 <= ym <= wy1 + 1e-4 else Z_UPPER), 'hull'
            else: zone, strip = Z_BLACK, 'plain'
            fa = lambda y: clamp01((y - y2) / PR - int(max(0, (ym - y2)) / PR)) if on_face else (j - n_lo + 1) / 4
            uv = [suv(strip, ul[i], 0 if not on_face else fa(ya)), suv(strip, ul[i], 1 if not on_face else fa(ybb)),
                  suv(strip, ul[i + 1], 1 if not on_face else fa(ybb)), suv(strip, ul[i + 1], 0 if not on_face else fa(ya))]
            c = (V(*mb.Vs[rings[i][j]]) + V(*mb.Vs[rings[i + 1][j + 1]])) / 2
            mb.face([rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j]], uv, 'wood', zone, hint=(1, (ym - (yb + yt) / 2) * 0.6, 0))
    # Abschluss achtern (zur Heckgalerie hin)
    pa = [V(x, y, za) for x, y in prof(za)]
    mb.poly(pa, [suv('panel', p.y - yb, 0.5 + (p.x - pa[0].x)) for p in pa], 'wood', Z_UPPER, hint=(0, 0, -1))
    # Fenster: Laibung, dunkler Raum, Glas, Sprossen
    for a, b in wins:
        X = lambda z, d=0.0: xb(z) + wid(z) + d
        P = lambda z, y, d=0.0: V(X(z, d), y, z)
        for (p, q), hint in (((P(a, wy0), P(b, wy0)), (0, 1, 0)), ((P(a, wy1), P(b, wy1)), (0, -1, 0)),
                             ((P(a, wy0), P(a, wy1)), (0, 0, 1)), ((P(b, wy0), P(b, wy1)), (0, 0, -1))):
            d = V(-0.16, 0, 0)
            mb.poly([p, q, q + d, p + d], [suv('plain', 0, 0), suv('plain', (q - p).length, 0), suv('plain', (q - p).length, 1), suv('plain', 0, 1)], 'wood', Z_VARNISH, hint=hint)
        mb.poly([P(a, wy0, -0.16), P(b, wy0, -0.16), P(b, wy1, -0.16), P(a, wy1, -0.16)],
                [suv('panel', 0, 0), suv('panel', b - a, 0), suv('panel', b - a, 1), suv('panel', 0, 1)], 'wood', Z_TAR, hint=(1, 0, 0))
        glass.poly([P(a, wy0, -0.07), P(b, wy0, -0.07), P(b, wy1, -0.07), P(a, wy1, -0.07)], [(0, 0), (1, 0), (1, 1), (0, 1)], 'glass', Z_CREAM, hint=(1, 0, 0))
        # 4.9.8c-9: Goldsprossen im Mahagoni-Rahmen
        for k in range(3):
            z = a + (b - a) * k / 2
            beam(mb, P(z, wy0, -0.09), P(z, wy1, -0.09), 0.03 if k == 1 else 0.05, 0.05, 'gold' if k == 1 else 'wood', Z_GOLD if k == 1 else Z_VARNISH, 'plain', up=(1, 0, 0))
        for k in range(4):
            y = wy0 + (wy1 - wy0) * k / 3
            beam(mb, P(a, y, -0.09), P(b, y, -0.09), 0.03 if 0 < k < 3 else 0.05, 0.05, 'gold' if 0 < k < 3 else 'wood', Z_GOLD if 0 < k < 3 else Z_VARNISH, 'plain', up=(1, 0, 0))
    # Pilaster mit vergoldeten Kapitellen zwischen den Fenstern, Gesims und Gurt
    pz = [za + 0.12] + [(wins[k][1] + wins[k + 1][0]) / 2 for k in range(len(wins) - 1)] + [wins[-1][1] + 0.2]
    for z in pz:
        x0 = xb(z) + wid(z)
        beam(mb, V(x0 + 0.03, y2 + 0.04, z), V(x0 + 0.03, y3 - 0.06, z), 0.16, 0.06, 'wood', Z_VARNISH, 'panel', up=(1, 0, 0))
        box(mb, V(x0 + 0.05, y3 - 0.02, z), 0.05, 0.05, 0.11, 'gold', Z_GOLD, 'carve', grain=0)
    for y, r, zone, mat in ((y3 + 0.02, 0.06, Z_GOLD, 'gold'), (wy0 - 0.08, 0.04, Z_GOLD, 'gold'), (yb + 0.08, 0.035, Z_GOLD, 'gold')):
        pts = []
        for z in zs:
            w = wid(z)
            if w < 0.12: break
            fx = 1.0 if y > y2 else 0.55 + 0.45 * clamp01((y - yb - 0.06) / 0.32)
            pts.append(V(xb(z) + w * fx + r * 0.3, y, z))
        if len(pts) > 1: tube(mb, pts, r, 6, mat, zone, 'plain')
    # Zapfen unter der Galerie und Knauf auf dem Dach
    zc = za + 0.75
    lathe(mb, [(0.0, -0.95), (0.07, -0.86), (0.18, -0.55), (0.27, -0.22), (0.3, 0.0)], 10, M_at(V(xb(zc) + W * 0.42, yb + 0.05, zc)), 'wood', Z_UPPER, 'carve')
    lathe(mb, [(0.0, -0.1), (0.08, -0.06), (0.1, 0.0), (0.0, 0.02)], 8, M_at(V(xb(zc) + W * 0.42, yb - 0.95, zc)), 'gold', Z_GOLD, 'carve')
    lathe(mb, [(0.0, 0.0), (0.12, 0.02), (0.09, 0.16), (0.05, 0.3), (0.0, 0.36)], 8, M_at(V(xb(za + 0.3) + W * 0.45, yt - 0.12, za + 0.3)), 'gold', Z_GOLD, 'carve')

def build_transom_panels(mb):
    """Vergoldete Füllungsrahmen im oberen Spiegel links und rechts der Wappen-Kartusche"""
    yT = rail_y(-1.0)
    ya, yb_ = GAL_Y[1] + 0.42, yT - 0.32
    for sd in (-1, 1):
        xa, xb_ = sd * 0.85, sd * (gal_xs(ya) - 0.38)
        lo, hi = min(xa, xb_), max(xa, xb_)
        loop = [(lo, ya), (hi, ya), (hi, yb_), (lo, yb_), (lo, ya)]
        pts = []
        for (x0, y0), (x1, y1) in zip(loop, loop[1:]):
            for k in range(4):
                x = x0 + (x1 - x0) * k / 4; y = y0 + (y1 - y0) * k / 4
                pts.append(V(x, y, gal_z(x, y) - 0.03))
        pts.append(pts[0])
        tube(mb, pts, 0.03, 5, 'gold', Z_GOLD, 'plain')

# ---------------------------------------------------------------- 4.9.8c-5: untere Heckgalerie und Kronen-Heck
def transom_at(col, y):
    """Halbbreite und z des unteren Spiegels (build_transom_low: quer flach, z je Zeile) in Höhe y"""
    for i in range(len(col) - 1):
        a, b = col[i], col[i + 1]
        if a.y - 1e-6 <= y <= b.y + 1e-6 and b.y - a.y > 1e-6:
            u = (y - a.y) / (b.y - a.y)
            return lerp(a.x, b.x, u), lerp(a.z, b.z, u)
    return col[-1].x, col[-1].z

def lower_gallery_spec(col):
    """Fensterband der unteren Galerie: (ya, yb, Fenster-Mitten, Halbbreite des Bandes) oder None"""
    if (LY.get('style') or {}).get('galleries', 1) < 2: return None
    yb = col[-1].y - 0.55; ya = yb - 1.0
    xl = transom_at(col, ya - 0.12)[0]
    k = 0
    while (k + 1.5) * 1.22 + 0.38 + 0.45 <= xl: k += 1
    return ya, yb, [(i + 0.5) * 1.22 for i in range(-k - 1, k + 1)], xl

def build_lower_gallery(mb, glass, col):
    """Blindfenster als Relief auf dem Spiegel unter der Deckskante (Linienschiff, Leviathan): dunkle Hinterplatte (+1 cm), Glas (+2,5 cm,
    leuchtet nachts wie die obere Galerie), Rahmen und Sprossen, Pilaster mit Kapitell, Gesims und Gurt. Der Ruderkopf endet bei 0,5 · D."""
    sp = lower_gallery_spec(col)
    if not sp: return
    ya, yb, cxs, xl = sp
    zs = lambda y: transom_at(col, y)[1]
    P = lambda x, y, d: V(x, y, zs(y) - d)
    for cx in cxs:
        x0, x1 = cx - 0.38, cx + 0.38
        mb.poly([P(x0, ya, 0.01), P(x1, ya, 0.01), P(x1, yb, 0.01), P(x0, yb, 0.01)],
                [suv('panel', 0, 0), suv('panel', 0.76, 0), suv('panel', 0.76, 1), suv('panel', 0, 1)], 'wood', Z_TAR, hint=(0, 0, -1))
        glass.poly([P(x0, ya, 0.025), P(x1, ya, 0.025), P(x1, yb, 0.025), P(x0, yb, 0.025)], [(0, 0), (1, 0), (1, 1), (0, 1)], 'glass', Z_CREAM, hint=(0, 0, -1))
        for k in range(4):
            x = x0 + (x1 - x0) * k / 3
            beam(mb, P(x, ya, 0.045), P(x, yb, 0.045), 0.03 if 0 < k < 3 else 0.06, 0.05, 'gold' if 0 < k < 3 else 'wood', Z_GOLD if 0 < k < 3 else Z_VARNISH, 'plain', up=(0, 0, -1))
        for k in range(4):
            y = ya + (yb - ya) * k / 3
            beam(mb, P(x0, y, 0.045), P(x1, y, 0.045), 0.03 if 0 < k < 3 else 0.06, 0.05, 'gold' if 0 < k < 3 else 'wood', Z_GOLD if 0 < k < 3 else Z_VARNISH, 'plain', up=(0, 0, -1))
    pil = [(cxs[i] + cxs[i + 1]) / 2 for i in range(len(cxs) - 1)] + [cxs[0] - 0.62, cxs[-1] + 0.62]
    for x in pil:
        beam(mb, P(x, ya - 0.1, 0.05), P(x, yb + 0.1, 0.05), 0.16, 0.06, 'wood', Z_VARNISH, 'panel', up=(0, 0, -1))
        box(mb, P(x, yb + 0.16, 0.08), 0.12, 0.06, 0.05, 'gold', Z_GOLD, 'carve', grain=0)
    for y, r, zone, mat in ((yb + 0.26, 0.06, Z_GOLD, 'gold'), (ya - 0.14, 0.045, Z_GOLD, 'gold')):
        xr = transom_at(col, y)[0] - 0.06
        tube(mb, [P(x, y, r * 0.6) for x in spaced(-xr, xr, 0.4)], r, 6, mat, zone, 'plain')

def crown_xs():
    """Kronen-Heck (Leviathan): Zierspitzen auf der Heckreling-Kappe zwischen den Heck-Laternen"""
    if not (LY.get('style') or {}).get('crown'): return []
    yT = rail_y(-1.0); xsT = gal_xs(yT) - 0.45
    lx = sorted(abs(p[0]) for p in PT['sternLamps'])
    out = []
    x = 1.1
    while x <= xsT:
        if all(abs(x - l) > 0.65 for l in lx): out += [-x, x]
        x += 1.1
    return sorted(out)

def build_crown(mb):
    yT = rail_y(-1.0)
    prof = [(0.13, 0.0), (0.15, 0.06), (0.09, 0.14), (0.11, 0.24), (0.06, 0.34), (0.075, 0.42), (0.035, 0.62), (0.012, 0.86), (0.0, 0.9)]
    for x in crown_xs():
        zo = gal_z(x, yT) - 0.045; zi = gal_z(x, yT, GAL_T) + 0.045
        lathe(mb, prof, 8, M_at(V(x, yT + 0.095, (zo + zi) / 2)), 'wood', Z_BLACK, 'carve')
