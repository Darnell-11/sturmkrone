# -*- coding: utf-8 -*-
# 4.9.8c-9 „Herzblut“: Kastell-Fassade (Pilaster, Blendbögen mit Sprossenfenstern, Wappen, Gesims), Mittschiffs-Herzstück (erhöhte Hauptluke,
# Barkasse auf Klampen mit Laschings bzw. gelaschte Reservespieren), Ankerklüsen mit aufgeschossenen Kabeln am Vorschiff, Wandlaternen an den
# Kastellwänden und die Deck-Patina (Salzränder, Mastfüße, Laufpfad, Plankenton, Ruß an den Pforten) im Export.
# Wird von build_fregatte.py nach gmship_rig.py eingelesen (gemeinsamer Namensraum: LY, D, HL, QZ0/QZ1/QTOPY, FZ0/FTOPY, Hilfen aus gmlib).

SOUL_AUDIT = {'facadeBays': 0, 'arches': 0, 'crests': 0, 'castleLamps': 0, 'launch': 0, 'spars': 0, 'hawse': 0, 'coils': 0, 'cargo': 0}

# ---------------------------------------------------------------- Hilfen
def _S(z, y, d=0.0):
    """Punkt auf der Außenhaut des Schanzkleids (Steuerbord, +x), d m nach außen"""
    return V(x_surf(z, y) + d, y, z)

def _ring(mb, c, n, r, rt, sides=10, tsides=5, mat='iron', zone=None):
    """Ring (Torus) um die Achse n durch c"""
    zone = Z_IRON if zone is None else zone
    n = Vector(n).normalized()
    a = n.orthogonal().normalized(); b = n.cross(a).normalized()
    pts = [c + (a * math.cos(2 * math.pi * k / sides) + b * math.sin(2 * math.pi * k / sides)) * r for k in range(sides + 1)]
    tube(mb, pts, rt, tsides, mat, zone, 'iron' if mat == 'iron' else 'rope')

def _castle_ranges():
    """Bereiche (z0, z1, y0, y1, kind) der Fassade an den Kastellseiten: über dem Ockerband bis unter das Kastell-Gesims"""
    out = []
    q0 = QZ0 + 0.55
    if QG['n']: q0 = max(q0, QG['zb'] + 0.25)
    q1 = QZ1 - 0.3
    if q1 - q0 > 1.2:
        out.append((q0, q1, 'q'))
    f0 = FZ0 + 0.3
    f1 = min(LY['points']['catheads'][0][2] - 0.75, FZ0 + (LY['fore']['z1'] - FZ0) * 0.55)
    m0 = LY['masts'][0]
    bad = (min(m0['deadeyes']) - 0.45, max(m0['deadeyes']) + 0.45)
    for a, b in free_ranges(f0, f1, [bad]):
        if b - a > 0.9: out.append((a, b, 'f'))
    return out

# ---------------------------------------------------------------- Kastell-Fassade
def build_castle_facade(mb, glass):
    """Steuerbord-Seite (das Spiel spiegelt mit): Pilaster mit Basis und vergoldetem Kapitell, Blendbögen mit Schlussstein, dahinter tiefe
    Sprossenfenster (Glas leuchtet nachts wie die Galerien), Wappen-Kartusche in der Mitte des Achterkastells, Gesims unter dem Fries"""
    for z0, z1, kind in _castle_ranges():
        tmid = t_of((z0 + z1) / 2)
        ylo = up_base(tmid).y + HO_BAND + 0.07
        ytop = castle_line(kind) - 0.05
        band = ytop - ylo
        if band < 0.28: continue
        nb = max(1, int(round((z1 - z0) / (1.55 if kind == 'q' else 1.2))))
        pz = [z0 + (z1 - z0) * i / nb for i in range(nb + 1)]
        # Gesims: profiliertes Kranzgesims knapp unter der Goldleiste am Kastell (zwei Stäbe, unten dunkel, oben lackiert)
        for dy, r, zone in ((-0.06, 0.04, Z_VARNISH), (-0.13, 0.028, Z_BLACK)):
            tube(mb, [_S(z, ytop + 0.05 + dy, r * 0.55) for z in spaced(z0 - 0.15, z1 + 0.15, 0.4)], r, 8, 'wood', zone, 'plain')
        # Sockelband über dem Ockerband
        tube(mb, [_S(z, ylo - 0.02, 0.02) for z in spaced(z0 - 0.15, z1 + 0.15, 0.4)], 0.03, 8, 'wood', Z_VARNISH, 'plain')
        lamp_bay = 0 if kind == 'q' else -1
        for i, z in enumerate(pz):
            # Pilaster: Basis, kannelierter Schaft (zwei Lisenen), Kapitell (Gold ab Kapitellband)
            box(mb, _S(z, ylo + 0.06, 0.04), 0.04, 0.06, 0.11, 'wood', Z_VARNISH, 'plain', grain=1)
            beam(mb, _S(z, ylo + 0.1, 0.03), _S(z, ytop - 0.14, 0.03), 0.17, 0.06, 'wood', Z_VARNISH, 'panel', up=(1, 0, 0))
            for e in (-1, 1):
                beam(mb, _S(z + e * 0.045, ylo + 0.16, 0.065), _S(z + e * 0.045, ytop - 0.2, 0.065), 0.025, 0.018, 'wood', Z_BLACK, 'plain', up=(1, 0, 0))
            box(mb, _S(z, ytop - 0.1, 0.05), 0.05, 0.04, 0.115, 'gold', Z_GOLD, 'carve', grain=0)
        for i in range(nb):
            za, zb = pz[i] + 0.12, pz[i + 1] - 0.12
            w = zb - za
            if w < 0.45: continue
            SOUL_AUDIT['facadeBays'] += 1
            zc = (za + zb) / 2
            if i == lamp_bay: continue                      # Feld der Wandlaterne bleibt glatt
            r = min(w / 2, band * 0.42)
            ys = ytop - 0.18 - r                             # Kämpferlinie
            yb = max(ylo + 0.14, ys - max(0.2, band - r - 0.42))
            if ys - yb < 0.12 or r < 0.18: continue
            # Bogen (Archivolte) und Laibung
            arc = [_S(zc + math.cos(a) * r, ys + math.sin(a) * r, 0.04) for a in [math.pi * k / 12 for k in range(13)]]
            legs0 = [_S(za + (w / 2 - r), yb, 0.04), _S(za + (w / 2 - r), ys, 0.04)]
            legs1 = [_S(zb - (w / 2 - r), ys, 0.04), _S(zb - (w / 2 - r), yb, 0.04)]
            tube(mb, legs1 + arc[1:-1] + legs0, 0.03, 8, 'wood', Z_VARNISH, 'plain')
            tube(mb, [_S(za + (w / 2 - r) - 0.02, yb - 0.03, 0.04), _S(zb - (w / 2 - r) + 0.02, yb - 0.03, 0.04)], 0.032, 8, 'wood', Z_VARNISH, 'plain')
            box(mb, _S(zc, ys + r + 0.02, 0.06), 0.035, 0.06, 0.05, 'gold', Z_GOLD, 'carve', grain=1)
            SOUL_AUDIT['arches'] += 1
            # Tiefes Sprossenfenster im Bogen (Rückwand 6 cm hinter dem Bogen, Glas 2 cm davor, Goldsprossen)
            wz = r - 0.07
            wy0, wy1 = yb + 0.04, ys + r * 0.55
            if wz < 0.12 or wy1 - wy0 < 0.2: continue
            back = [_S(zc - wz, wy0, 0.005), _S(zc + wz, wy0, 0.005), _S(zc + wz, wy1, 0.005), _S(zc - wz, wy1, 0.005)]
            mb.poly(back, [suv('panel', 0, 0), suv('panel', 2 * wz, 0), suv('panel', 2 * wz, 1), suv('panel', 0, 1)], 'wood', Z_TAR, hint=(1, 0, 0))
            glass.poly([_S(zc - wz, wy0, 0.022), _S(zc + wz, wy0, 0.022), _S(zc + wz, wy1, 0.022), _S(zc - wz, wy1, 0.022)], [(0, 0), (1, 0), (1, 1), (0, 1)], 'glass', Z_CREAM, hint=(1, 0, 0))
            for k in range(3):
                zz = zc - wz + 2 * wz * k / 2
                beam(mb, _S(zz, wy0, 0.03), _S(zz, wy1, 0.03), 0.022 if k == 1 else 0.04, 0.03, 'gold' if k == 1 else 'wood', Z_GOLD if k == 1 else Z_VARNISH, 'plain', up=(1, 0, 0))
            for k in range(4):
                yy = wy0 + (wy1 - wy0) * k / 3
                beam(mb, _S(zc - wz, yy, 0.03), _S(zc + wz, yy, 0.03), 0.022 if 0 < k < 3 else 0.04, 0.03, 'gold' if 0 < k < 3 else 'wood', Z_GOLD if 0 < k < 3 else Z_VARNISH, 'plain', up=(1, 0, 0))
        # Wappen-Kartusche (Achterkastell, mittleres Feld über dem Bogen-Scheitel: Schild in Mahagoni mit Goldrand und Krone)
        if kind == 'q' and nb >= 2:
            zc = (pz[nb // 2] + pz[nb // 2 + (1 if nb % 2 else 0)]) / 2 if nb % 2 else pz[nb // 2]
            yc = ytop - 0.33
            sh = [(-0.2, 0.16), (0.2, 0.16), (0.2, -0.05), (0.1, -0.18), (0.0, -0.23), (-0.1, -0.18), (-0.2, -0.05)]
            mb.poly([_S(zc + a, yc + b, 0.09) for a, b in sh], [suv('carve', 0.5 + a, 0.5 + b) for a, b in sh], 'wood', Z_RED, hint=(1, 0, 0))
            tube(mb, [_S(zc + a, yc + b, 0.095) for a, b in sh + sh[:1]], 0.022, 6, 'gold', Z_GOLD, 'plain')
            for e in (-0.12, 0.0, 0.12):
                box(mb, _S(zc + e, yc + 0.22 + (0.03 if e == 0 else 0), 0.09), 0.02, 0.05 + (0.03 if e == 0 else 0), 0.02, 'gold', Z_GOLD, 'carve', grain=1)
            box(mb, _S(zc, yc + 0.18, 0.09), 0.02, 0.02, 0.16, 'gold', Z_GOLD, 'carve', grain=0)
            SOUL_AUDIT['crests'] += 1

def castle_lamps():
    """4.9.8c-9: Wandlaternen an den Kastellwänden (je Seite eine im vordersten Feld des Achterkastells, Rückplatte auf der Außenhaut)"""
    out = []
    for z0, z1, kind in _castle_ranges():
        if kind != 'q': continue
        tmid = t_of((z0 + z1) / 2)
        ylo = up_base(tmid).y + HO_BAND + 0.07; ytop = castle_line(kind) - 0.05
        if ytop - ylo < WALL['hy1'] - WALL['hy0'] + 0.12: continue
        nb = max(1, int(round((z1 - z0) / 1.55)))
        zc = z0 + (z1 - z0) * 0.5 / nb
        yc = ytop - 0.16 - WALL['hy1']
        for sd, sid in ((1, 's'), (-1, 'b')):
            out.append({'id': 'kastell_' + sid, 'p': [round(sd * (x_surf(zc, yc) + 0.002), 4), round(yc, 4), round(zc, 4)], 'n': [sd, 0, 0]})
        SOUL_AUDIT['castleLamps'] += 2
    return out

if 'wall_points' in globals() and not globals().get('_SOUL_WP'):
    _SOUL_WP = wall_points
    def wall_points():
        return _SOUL_WP() + castle_lamps()

# ---------------------------------------------------------------- Mittschiffs-Herzstück
def centre_spec():
    return (LY.get('deckLife') or {}).get('centre')

def build_centre(mb):
    """Erhöhte Hauptluke (Süll 20 cm, Eckbeschläge) über der Gräting; darauf Barkasse auf Klampen mit Laschings oder gelaschte Reservespieren"""
    C = centre_spec()
    if not C: return
    h = C['hatch']; hy = h['h']
    z0, z1, hx = h['z0'], h['z1'], h['hx']
    for sd in (1, -1):
        box(mb, V(sd * (hx - 0.06), D + hy / 2, (z0 + z1) / 2), 0.06, hy / 2, (z1 - z0) / 2, 'wood', Z_BLACK, 'plain')
    for zz in (z0 + 0.06, z1 - 0.06):
        box(mb, V(0, D + hy / 2, zz), hx - 0.12, hy / 2, 0.06, 'wood', Z_BLACK, 'plain', grain=0)
    # Kopfleiste und eiserne Eckwinkel
    for sd in (1, -1):
        tube(mb, [V(sd * (hx - 0.06), D + hy + 0.01, z0), V(sd * (hx - 0.06), D + hy + 0.01, z1)], 0.04, 8, 'wood', Z_VARNISH, 'plain')
        for zz in (z0 + 0.02, z1 - 0.02):
            box(mb, V(sd * (hx - 0.005), D + hy * 0.5, zz), 0.008, hy * 0.45, 0.07, 'iron', Z_IRON, 'iron', grain=1)
    if C['kind'] == 'launch':
        build_launch(mb, C)
    else:
        build_spars(mb, C, D + hy + 0.03, (z0 + z1) / 2, z1 - z0 - 0.1, hx - 0.2)

def build_spars(mb, C, y, zc, ln, hw):
    """Reservespieren: drei Rundhölzer gelascht auf dem Süll (zwei unten, eine oben), Laschings mit Eisenring"""
    r = 0.085 if LY['L'] < 32 else 0.1
    xs = [-min(hw, 0.3), min(hw, 0.3)]
    for x in xs:
        tube(mb, [V(x, y + r, zc - ln / 2), V(x, y + r, zc + ln / 2)], r, 12, 'wood', Z_WOOD, 'plain', caps=True)
    tube(mb, [V(0, y + r * 2.7, zc - ln / 2 + 0.15), V(0, y + r * 2.7, zc + ln / 2 - 0.15)], r * 0.85, 12, 'wood', Z_WOOD, 'plain', caps=True)
    for zz in (zc - ln * 0.3, zc + ln * 0.3):
        tube(mb, [V(xs[0] - r * 1.05, y + 0.01, zz), V(xs[0] - r * 1.05, y + r, zz), V(-r * 0.9, y + r * 3.4, zz), V(r * 0.9, y + r * 3.4, zz),
                  V(xs[1] + r * 1.05, y + r, zz), V(xs[1] + r * 1.05, y + 0.01, zz)], 0.018, 5, 'wood', Z_ROPE, 'rope')
    SOUL_AUDIT['spars'] += 1

def build_launch(mb, C):
    """Barkasse (geklinkert angedeutet über die Plankenstreifen): Außenhaut im Rumpfton, Innen Holz, Dollbord schwarz, drei Duchten, zwei Riemen,
    Bug-Steven; steht auf drei geschnitzten Klampen (Querbalken auf Böcken) und ist mit zwei Laschings zu Ringbolzen an Deck gezurrt"""
    zc, ln, hw = C['z'], C['len'], C['hw']
    hy = C['hatch']['h']
    dep = min(0.62, 0.78 * hw)
    yk = D + hy + 0.18                                    # Kiel-Unterkante über der Klampe
    N, K = 14, 7
    def half(u):                                          # u: −1 Heck … +1 Bug
        return hw * (0.62 + 0.38 * (1 - u * u) ** 0.5) * (1 - max(0.0, u) ** 2.2) ** 0.55 if u > -0.999 else hw * 0.6
    def sheer(u): return 0.06 * u * u + (0.08 * max(0.0, u) ** 3)
    def sec(u, k, off=0.0):
        a = (math.pi / 2) * k / K
        w = half(u)
        x = (w - off) * math.sin(a); yy = yk + (dep + sheer(u)) * (1 - math.cos(a)) * 1.0 + off * 0.5 * (1 - math.sin(a))
        return x, yy
    us = [-1 + 2 * i / N for i in range(N + 1)]
    us[-1] = 0.999
    for side in (1, -1):
        for off, zone, flip in ((0.0, Z_HULL, False), (0.035, Z_WOOD, True)):
            rings = []
            for u in us:
                rings.append([V(side * sec(u, k, off)[0], sec(u, k, off)[1], zc + u * ln / 2) for k in range(K + 1)])
            for i in range(N):
                for k in range(K):
                    q = [rings[i][k], rings[i + 1][k], rings[i + 1][k + 1], rings[i][k + 1]]
                    a = (math.pi / 2) * (k + 0.5) / K
                    nh = (side * math.sin(a), -math.cos(a), 0.0)
                    if flip: nh = (-nh[0], -nh[1], 0.0)
                    mb.poly(q, [suv('hull', us[i] * ln / 2, k / K), suv('hull', us[i + 1] * ln / 2, k / K), suv('hull', us[i + 1] * ln / 2, (k + 1) / K), suv('hull', us[i] * ln / 2, (k + 1) / K)], 'wood', zone, hint=nh)
    # Spiegel (Heck) und Dollbord
    tr = [V(sec(-1, k)[0], sec(-1, k)[1], zc - ln / 2) for k in range(K + 1)]
    tr = [V(-p.x, p.y, p.z) for p in reversed(tr)] + tr[1:]
    mb.poly(tr, [suv('panel', p.x + 1, (p.y - yk) / max(0.1, dep)) for p in tr], 'wood', Z_HULL, hint=(0, 0, -1))
    for side in (1, -1):
        tube(mb, [V(side * sec(u, K, 0.017)[0], sec(u, K)[1] + 0.012, zc + u * ln / 2) for u in us], 0.03, 6, 'wood', Z_BLACK, 'plain')
    # Steven und Kiel
    tube(mb, [V(0, yk + 0.01, zc - ln / 2 + 0.05), V(0, yk + 0.01, zc + ln / 2 - 0.3), V(0, yk + dep * 0.55, zc + ln / 2 + 0.02), V(0, yk + dep + sheer(1) + 0.08, zc + ln / 2 + 0.04)], 0.04, 6, 'wood', Z_BLACK, 'plain')
    # Duchten
    for u in (-0.45, 0.0, 0.4):
        x, yy = sec(u, K, 0.04)
        box(mb, V(0, yy - 0.1, zc + u * ln / 2), x, 0.022, 0.11, 'wood', Z_VARNISH, 'plain', grain=0)
    # Riemen auf den Duchten
    for e in (-0.22, 0.22):
        x, yy = sec(0.0, K, 0.04)
        tube(mb, [V(e, yy - 0.06, zc - ln * 0.42), V(e, yy - 0.06, zc + ln * 0.36)], 0.025, 6, 'wood', Z_WOOD, 'plain', caps=True)
        box(mb, V(e, yy - 0.06, zc - ln * 0.42 - 0.2), 0.055, 0.012, 0.22, 'wood', Z_WOOD, 'plain', grain=2)
    # Klampen: Querbalken mit Sattel auf zwei Böcken
    for u in (-0.55, 0.0, 0.55):
        z = zc + u * ln / 2
        on_hatch = C['hatch']['z0'] < z < C['hatch']['z1']
        yb = D + (hy if on_hatch else 0.0)
        top = yk - 0.02
        box(mb, V(0, top - 0.06, z), hw * 0.9, 0.06, 0.08, 'wood', Z_BLACK, 'carve', grain=0)
        for sd in (1, -1):
            box(mb, V(sd * hw * 0.72, (yb + top - 0.12) / 2, z), 0.06, max(0.01, (top - 0.12 - yb) / 2), 0.07, 'wood', Z_BLACK, 'plain', grain=1)
            box(mb, V(sd * hw * 0.38, top + 0.02, z), 0.05, 0.06, 0.08, 'wood', Z_VARNISH, 'carve', grain=1)
    # Laschings: Ringbolzen an Deck → über das Dollbord → zur anderen Seite
    for u in (-0.3, 0.3):
        z = zc + u * ln / 2
        x, yy = sec(u, K)
        xr = hw + 0.18
        for sd in (1, -1):
            _ring(mb, V(sd * xr, D + 0.03, z), (0, 0, 1), 0.04, 0.008, 8, 4)
        tube(mb, [V(-xr, D + 0.05, z), V(-x - 0.03, yy + 0.04, z), V(-x * 0.4, yy + 0.09, z), V(x * 0.4, yy + 0.09, z), V(x + 0.03, yy + 0.04, z), V(xr, D + 0.05, z)], 0.017, 5, 'wood', Z_ROPE, 'rope')
    SOUL_AUDIT['launch'] += 1

# ---------------------------------------------------------------- Vorschiff: Klüsen und aufgeschossene Kabel
def build_hawse(mb):
    """Zwei Ankerklüsen außen am Bug (Eisenring um ein dunkles Loch), Deckklüsen auf der Back und je ein aufgeschossenes Ankertau daneben"""
    f = LY['fore']
    zh = min(LY['points']['catheads'][0][2] + 0.9, f['z1'] - 1.6)
    yh = FTOPY - 0.35
    for sd in (1, -1):
        x = x_surf(zh, yh)
        c = V(sd * (x + 0.02), yh, zh)
        n = (sd, 0, 0.35)
        _ring(mb, c, n, 0.13 if LY['L'] > 30 else 0.1, 0.035, 12, 6)
        a = Vector(n).normalized().orthogonal().normalized(); b = Vector(n).normalized().cross(a).normalized()
        hole = [c + (a * math.cos(2 * math.pi * k / 10) + b * math.sin(2 * math.pi * k / 10)) * (0.1 if LY['L'] > 30 else 0.075) - Vector(n).normalized() * 0.01 for k in range(10)]
        mb.poly(hole if sd > 0 else hole[::-1], [suv('plain', 0.5 + 0.5 * math.cos(2 * math.pi * k / 10), 0.5 + 0.5 * math.sin(2 * math.pi * k / 10)) for k in range(10)], 'wood', Z_TAR, hint=n)
        SOUL_AUDIT['hawse'] += 1
    # Deckklüsen und Taurollen auf der Back (flach, begehbar)
    m0 = LY['masts'][0]['z']
    zc = max(FZ0 + 1.2, min(zh - 0.9, (m0 + 1.2 + zh) / 2 if m0 > FZ0 else zh - 1.1))
    for sd in (1, -1):
        xd = sd * min(1.1, max(0.6, x_surf(zh, FTOPY) * 0.45))
        _ring(mb, V(xd, FTOPY + 0.012, zh - 0.25), (0, 1, 0), 0.11, 0.03, 12, 6)
        # aufgeschossenes Kabel: Spirale aus drei Lagen
        xc = sd * min(1.25, max(0.75, x_surf(zc, FTOPY) * 0.5))
        rr = 0.28 if LY['L'] > 30 else 0.22
        pts = []
        turns = 3.2
        for k in range(int(turns * 14) + 1):
            a = 2 * math.pi * k / 14
            r_ = 0.06 + (rr - 0.06) * k / (turns * 14)
            pts.append(V(xc + math.cos(a) * r_ * sd, FTOPY + 0.035 + 0.025 * (k // 14), zc + math.sin(a) * r_))
        tube(mb, pts, 0.032, 6, 'wood', Z_ROPE, 'rope')
        # Tau von der Rolle zur Deckklüse
        tube(mb, [pts[-1], V((pts[-1].x + xd) / 2, FTOPY + 0.04, (pts[-1].z + zh - 0.25) / 2), V(xd, FTOPY + 0.04, zh - 0.25)], 0.032, 6, 'wood', Z_ROPE, 'rope')
        SOUL_AUDIT['coils'] += 1

# ---------------------------------------------------------------- Deck-Patina (Export)
def _hash2(a, b):
    h = (a * 73856093) ^ (b * 19349663)
    h = (h ^ (h >> 13)) * 1274126177
    return ((h ^ (h >> 16)) & 0xffff) / 65535.0

if 'weather_k' in globals() and not globals().get('_SOUL_WK'):
    _SOUL_WK = weather_k
    def weather_k(zone, p, n, inside, ao):
        r, g, b = _SOUL_WK(zone, p, n, inside, ao)
        x, y, z = p
        if inside: return r, g, b
        # offene Decks: Salzrand an den Bordwänden, dunkle Mastfüße, heller abgelaufener Mittelpfad, Plankentöne
        if zone == Z_DECK and n[1] > 0.6:
            try:
                xb = bw_main(z) if (QZ1 <= z <= FZ0 and y < D + 0.2) else bw_top(z)
            except Exception:
                xb = None
            k = 1.0
            if xb:
                e = smooth(0.9, 0.0, xb - abs(x))
                k *= 1 - 0.2 * e
                r += 0.03 * e; g += 0.03 * e; b += 0.035 * e          # Salzschleier im Dunkel
            for m in LY['masts']:
                dm = math.hypot(x, z - m['z'])
                if dm < 1.1: k *= 1 - 0.22 * smooth(1.1, 0.35, dm)
            if y < D + 0.2 and QZ1 < z < FZ0:
                k *= 1 + 0.09 * smooth(1.1, 0.0, abs(x))               # Laufpfad
            v = _hash2(int(math.floor((x + 50) / 0.8)), int(math.floor((z + 200) / 0.4)))
            k *= 0.94 + 0.12 * v
            # Pulverruß vor den Pforten auf dem Deck
            if xb and y < D + 0.2:
                for pz, _py in _ports():
                    dz = z - pz; dx = xb - abs(x)
                    if abs(dz) < 0.9 and dx < 1.6:
                        k *= 1 - 0.3 * smooth(0.9, 0.2, math.hypot(dz, dx * 0.7))
            r *= k; g *= k; b *= k
        # Ruß an der Innenseite des Schanzkleids rings um die Pforten
        if zone in (Z_BLACK, Z_RED, Z_VARNISH, Z_WOOD) and abs(n[1]) < 0.5 and x * n[0] < -0.2 * abs(x) and abs(x) > 1.5:
            for pz, py in _ports():
                dz = z - pz; dy = y - py
                d = math.hypot(dz * 0.85, dy * (0.75 if dy > 0 else 1.4))
                if d < 0.85:
                    kk = smooth(0.85, 0.3, d)
                    r *= 1 - 0.38 * kk; g *= 1 - 0.4 * kk; b *= 1 - 0.42 * kk
        return r, g, b

# ---------------------------------------------------------------- Fass- und Kistenbündel unter Netzen
# schlank gehalten (Leviathan-Budget): 10 Seiten, 7 Profilpunkte, 2 Reifen – aus Spielabstand gleich bauchig
BARREL_PROF = [(0.0, 0.0), (0.17, 0.0), (0.205, 0.12), (0.225, 0.29), (0.205, 0.46), (0.17, 0.58), (0.0, 0.58)]

def _barrel(mb, x, z, s=1.0, tops=None):
    prof = [(r * s, y * s) for r, y in BARREL_PROF]
    lathe(mb, prof, 10, M_at(V(x, D, z)), 'wood', Z_WOOD, 'plain')
    for y, rr in ((0.12, 0.205), (0.46, 0.205)):
        _ring(mb, V(x, D + y * s, z), (0, 1, 0), rr * s + 0.006, 0.01, 10, 3)
    if tops is not None: tops.append((x, z, 0.21 * s, D + 0.58 * s))

def _crate(mb, x, z, hx, hy, hz, tops=None):
    box(mb, V(x, D + hy, z), hx, hy, hz, 'wood', Z_WOOD, 'panel', grain=0)
    for e in (-1, 1):
        for a in (-1, 1):
            box(mb, V(x + e * (hx + 0.006), D + hy, z + a * (hz - 0.03)), 0.008, hy, 0.03, 'wood', Z_BLACK, 'plain', grain=1)
        box(mb, V(x, D + hy * (1 + e * 0.8), z - hz - 0.006), hx, 0.025, 0.008, 'wood', Z_BLACK, 'plain', grain=0)
    if tops is not None: tops.append(('box', x, z, hx, hz, D + 2 * hy))

def build_cargo(mb):
    """Bündel aus Fässern und einer Kiste an der Bordwand, darüber ein Netz (Taue über die Oberseiten bis zu Ringbolzen an Deck)"""
    for cb in ((LY.get('deckLife') or {}).get('cargo') or []):
        x0, z0, hx, hz = cb['cx'], cb['cz'], cb['hx'], cb['hz']
        sd = 1 if x0 > 0 else -1
        tops = []
        if cb['kind'] == 'fass':
            for dx, dz in ((-0.24, -0.2), (0.24, -0.2), (-0.24, 0.22), (0.24, 0.22)):
                _barrel(mb, x0 + dx, z0 + dz, 0.92, tops)
        else:
            _crate(mb, x0 + sd * 0.2, z0, 0.26, 0.22, 0.38, tops)
            for dz in (-0.21, 0.21):
                _barrel(mb, x0 - sd * 0.25, z0 + dz, 0.86, tops)
        def top_at(x, z):
            y = D + 0.03
            for t in tops:
                if t[0] == 'box':
                    _, bx, bz, bhx, bhz, by = t
                    if abs(x - bx) <= bhx + 0.03 and abs(z - bz) <= bhz + 0.03: y = max(y, by + 0.015)
                else:
                    bx, bz, br, by = t
                    d = math.hypot(x - bx, z - bz)
                    if d < br + 0.05: y = max(y, by + 0.015 - max(0.0, d - br + 0.05) * 0.6)
            return y
        # Netz: je vier Taue längs und quer über die Oberseiten, an den Enden zu Ringbolzen an Deck
        for axis in (0, 1):
            n = 4
            for i in range(n):
                f = -1 + 2 * (i + 0.5) / n
                pts = []
                steps = 8
                for k in range(steps + 1):
                    u = -1 + 2 * k / steps
                    x = x0 + (u * (hx - 0.02) if axis == 0 else f * (hx - 0.08))
                    z = z0 + (f * (hz - 0.08) if axis == 0 else u * (hz - 0.02))
                    pts.append(V(x, top_at(x, z), z))
                ea = pts[0] + (pts[0] - pts[1]).normalized() * 0.04; eb = pts[-1] + (pts[-1] - pts[-2]).normalized() * 0.04
                pa = V(ea.x, D + 0.03, ea.z); pb = V(eb.x, D + 0.03, eb.z)
                tube(mb, [pa] + pts + [pb], 0.011, 4, 'wood', Z_ROPE, 'rope')
        for x, z in ((x0 - hx, z0 - hz), (x0 + hx, z0 - hz), (x0 - hx, z0 + hz), (x0 + hx, z0 + hz)):
            _ring(mb, V(x, D + 0.025, z), (0, 0, 1), 0.035, 0.008, 8, 4)
        SOUL_AUDIT['cargo'] = SOUL_AUDIT.get('cargo', 0) + 1
