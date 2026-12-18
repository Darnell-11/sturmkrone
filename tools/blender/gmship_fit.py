# 4.9.8c-2: Beschläge, Bug, Pfortendeckel, Fallreep-Pforte und Vorschau-Takelage eines Gold-Master-Schiffs (nach gmship_decks.py).

def bow_knee_pts():
    """Kontur des Galionsknies: (y, z an der Stevenkante, z der Vorderkante) von der Wasserlinie bis unter den Galions-Socket"""
    fh = V(*PT['figurehead'])
    stem_top = hull_pt(1.0, 1.0)
    out = []
    for k in range(9):
        u = k / 8
        y = lerp(0.35, fh.y - 0.25, u)
        zs = hull_place(1.0, 0, min(y, D)).z if y < D else stem_top.z + lean_of(1.0) * (y - stem_top.y)
        reach = 0.25 + 0.75 * math.sin(u * math.pi * 0.62) ** 1.2
        out.append((y, zs, zs + reach))
    return out

def volute_path():
    """4.9.8c-5: Voluten-Schnecke am Kopf des Galionsknies (ersetzt den weißen Standard-Drachen; der Galions-Socket bleibt frei):
    von der Knie-Vorderkante nach vorn, hinauf, über die Spitze zurück und eingerollt nach unten (logarithmische Spirale, x = 0)"""
    y, z0, z1 = bow_knee_pts()[-1]
    R0 = 0.36; c = V(0, y + R0 * 0.55, z1 - 0.02)
    pts = []
    for k in range(29):
        th = k / 28 * 2.15 * math.pi
        r = R0 * math.exp(-0.2 * th)
        pts.append(c + V(0, -math.cos(th) * r, math.sin(th) * r))
    return pts

def head_rail_path(sd, k):
    """Galionsregeling: Leiste k (0 unten, 1 oben) der Seite sd vom Bug zum Socket (Bézier, 13 Punkte)"""
    fh = V(*PT['figurehead'])
    yo = (0.0, 0.42)[k]
    p0 = up_pt(0.93, 0.35 + yo)
    pts = [p0, V(p0.x * 0.55, p0.y - 0.25 + yo * 0.4, p0.z + 1.2), V(0.4, fh.y - 0.05 + yo * 0.5, fh.z - 0.5), V(0.16, fh.y + 0.05 + yo * 0.4, fh.z - 0.1)]
    a, b, c, d = [V(sd * abs(p.x), p.y, p.z) for p in pts]
    n = 8 + int(round(4 * DET))                     # 4.9.8c-5: Fregatte 12 Abschnitte wie bisher, Schaluppe 8
    return [a * (1 - u) ** 3 + b * 3 * u * (1 - u) ** 2 + c * 3 * u * u * (1 - u) + d * u ** 3 for u in (j / n for j in range(n + 1))]

# 4.9.8c-6: eigener Bauteil für die Voluten-Schnecke (Knoten `volute`; das Spiel blendet ihn aus, sobald eine Galionsfigur am Sockel sitzt)
VOLUTE_MB = None

def build_bow(mb):
    """Galionsknie mit Schegg, Voluten-Schnecke am Kopf (dunkel; Gold auf Stufe 5 in evo_gold), Galionsregeling, Gräting, Kranbalken,
    Klüsen, Beting. 4.9.8c-5: ohne Galionsfigur – der Socket (PT['figurehead']) bleibt für erbeutete Figuren frei"""
    fh = V(*PT['figurehead'])
    stem_top = hull_pt(1.0, 1.0)
    # Knie: Platte vor dem Steven von der Wasserlinie hinauf zum Socket, nach vorn ausladend
    knee_pts = bow_knee_pts()
    for sd in (1, -1):
        for i in range(len(knee_pts) - 1):
            (ya, za0, za1), (yb, zb0, zb1) = knee_pts[i], knee_pts[i + 1]
            mb.poly([V(sd * 0.13, ya, za0), V(sd * 0.11, ya, za1), V(sd * 0.11, yb, zb1), V(sd * 0.13, yb, zb0)],
                    [suv('plain', ya, 0), suv('plain', ya, 1), suv('plain', yb, 1), suv('plain', yb, 0)], 'wood', Z_BLACK, hint=(sd, 0, 0))
        # Schnitzbrett (Trailboard): dunkles Rankenband auf dem oberen Knie (vergoldet nur auf Stufe 5: evo_gold)
        band = [(y, z0 + (z1 - z0) * 0.52) for y, z0, z1 in knee_pts[3:]]
        ul = 0.0
        for i in range(len(band) - 1):
            (ya, za), (yb, zb) = band[i], band[i + 1]
            ln = math.hypot(yb - ya, zb - za)
            ha = 0.12 + 0.06 * (i / (len(band) - 1)); hb = 0.12 + 0.06 * ((i + 1) / (len(band) - 1))
            mb.poly([V(sd * 0.142, ya, za - ha), V(sd * 0.142, ya, za + ha), V(sd * 0.142, yb, zb + hb), V(sd * 0.142, yb, zb - hb)],
                    [suv('carve', ul, 0), suv('carve', ul, 1), suv('carve', ul + ln, 1), suv('carve', ul + ln, 0)], 'wood', Z_BLACK, hint=(sd, 0, 0))
            ul += ln
    for i in range(len(knee_pts) - 1):
        (ya, za0, za1), (yb, zb0, zb1) = knee_pts[i], knee_pts[i + 1]
        mb.poly([V(0.11, ya, za1), V(-0.11, ya, za1), V(-0.11, yb, zb1), V(0.11, yb, zb1)], [suv('plain', ya, 0), suv('plain', ya, 1), suv('plain', yb, 1), suv('plain', yb, 0)], 'wood', Z_BLACK, hint=(0, -0.3, 1))
    # Zierleiste entlang der Knie-Vorderkante (dunkel, Stufe 5 vergoldet)
    tube(mb, [V(0.12, y, z1 - 0.03) for y, z0, z1 in knee_pts] , 0.03, 5, 'wood', Z_BLACK, 'plain')
    tube(mb, [V(-0.12, y, z1 - 0.03) for y, z0, z1 in knee_pts], 0.03, 5, 'wood', Z_BLACK, 'plain')
    # Voluten-Schnecke am Kopf (dunkel) mit seitlichen Wangen
    vp = volute_path()
    vmb = VOLUTE_MB if VOLUTE_MB is not None else mb
    tube(vmb, vp, 0.1, 8, 'wood', Z_BLACK, 'carve', r_fn=lambda u: 0.1 - 0.06 * u)
    for sd in (1, -1):
        tube(vmb, [p + V(sd * 0.085, 0, 0) for p in vp[:20]], 0.035, 5, 'wood', Z_BLACK, 'plain', r_fn=lambda u: 0.035 - 0.015 * u)
    # Galionsregeling: je Seite zwei geschwungene Leisten vom Bug zur Figur
    for sd in (1, -1):
        for k in range(2):
            tube(mb, head_rail_path(sd, k), 0.045, 5 + int(round(DET)), 'wood', Z_BLACK if k == 0 else Z_OCHRE, 'plain')
        # Stützen der Regeling
        for u in (0.35, 0.7):
            p = up_pt(0.93 + 0.06 * u, 0.3)
            tube(mb, [V(sd * abs(p.x) * (1 - u * 0.6), fh.y - 0.511, p.z + u * 1.4), V(sd * abs(p.x) * (1 - u * 0.6), fh.y + 0.039 + u * 0.1, p.z + u * 1.3)], 0.035, 5, 'wood', Z_BLACK, 'plain')
    # Gräting (Galion) zwischen Bug und Figur
    z0, z1 = stem_top.z - 0.4, fh.z - 0.35
    for k in range(9):
        z = lerp(z0, z1, k / 8)
        w = lerp(1.0, 0.18, k / 8)
        box(mb, V(0, fh.y - 0.461, z), w, 0.025, 0.03, 'wood', Z_DECK, 'plain', grain=0)
    for x in (-0.6, -0.3, 0.0, 0.3, 0.6):
        box(mb, V(x * 0.8, fh.y - 0.421, (z0 + z1) / 2 - 0.2), 0.025, 0.02, (z1 - z0) / 2 - 0.2, 'wood', Z_DECK, 'plain')
    # Kranbalken mit Katzenkopf (gold) und Scheibe
    for ch in PT['catheads']:
        p = V(*ch); sd = 1 if p.x > 0 else -1
        root = V(p.x * (2.6 / 4.498), p.y - 0.12, p.z - 0.25)
        beam(mb, root, p + V(sd * 0.05, 0.08, 0.15), 0.3, 0.3, 'wood', Z_BLACK, 'plain', up=(0, 1, 0))
        lathe(mb, [(0.0, -0.05), (0.15, -0.04), (0.17, 0.0), (0.15, 0.04), (0.0, 0.05)], 12, M_axis(p + V(sd * 0.2, 0.08, 0.16), (sd, 0.15, 0.25)), 'gold', Z_GOLD, 'carve')
        beam(mb, p + V(sd * -0.6, -0.2, 0.15), p + V(sd * -0.9, -0.85, 0.05), 0.16, 0.16, 'wood', Z_BLACK, 'plain', up=(sd, 0, 0))
    # Klüsen (Ankerklüsen) im Bug
    for sd in (1, -1):
        t = 0.9; p = hull_pt(t, 0.86, 0.03)
        p = V(sd * p.x, p.y, p.z)
        n = V(sd * 0.8, 0, 0.6).normalized()
        lathe(mb, [(0.12, -0.04), (0.2, -0.02), (0.2, 0.04), (0.12, 0.06)], 10, M_axis(p + n * 0.02, n), 'iron', Z_IRON, 'iron', caps=(False, False))
    # Beting auf der Back
    zb = HL - 2.4; hs = min(0.75, bw_top(zb) * 0.45)
    for sd in (1, -1):
        box(mb, V(sd * 0.55 * hs / 0.75, FTOPY + 0.42, zb), 0.14, 0.42, 0.14, 'wood', Z_BLACK, 'plain', grain=1)
    box(mb, V(0, FTOPY + 0.62, zb), hs, 0.1, 0.12, 'wood', Z_BLACK, 'plain', grain=0)

def build_deck_fittings(mb, iron):
    """Gangspill, Nagelbank, Mastkragen, Nagelleisten, Klampen, Glockengalgen, Kompasshaus, Steuerstand, Ringbolzen"""
    cp = V(*PT['capstan']) if PT.get('capstan') else None
    # Gangspill: Fuß, Trommel mit Klappen, Kopf mit Spakenlöchern (4.9.8c-5: die Schaluppe hat keins)
    if cp: build_capstan(mb, cp)
    build_fiferail(mb)
    build_rails_and_cleats(mb, iron)

def build_capstan(mb, cp):
    lathe(mb, [(0.5, 0.0), (0.55, 0.04), (0.5, 0.12), (0.33, 0.16)], 16, M_at(cp), 'wood', Z_BLACK, 'plain', caps=(False, True))
    lathe(mb, [(0.33, 0.16), (0.29, 0.5), (0.3, 0.86)], 16, M_at(cp), 'wood', Z_WOOD, 'plain', caps=(False, False))
    for k in range(8):
        a = k / 8 * 2 * math.pi
        d = V(math.cos(a), 0, math.sin(a))
        beam(mb, cp + d * 0.33 + V(0, 0.2, 0), cp + d * 0.31 + V(0, 0.84, 0), 0.08, 0.1, 'wood', Z_WOOD, 'plain', up=d)
    lathe(mb, [(0.3, 0.86), (0.56, 0.9), (0.56, 1.06), (0.45, 1.12), (0.0, 1.14)], 16, M_at(cp), 'wood', Z_VARNISH, 'plain', caps=(False, False))
    for k in range(8):
        a = (k + 0.5) / 8 * 2 * math.pi
        lathe(mb, [(0.035, 0.0), (0.035, 0.02)], 6, M_axis(cp + V(math.cos(a) * 0.565, 0.98, math.sin(a) * 0.565), (math.cos(a), 0, math.sin(a))), 'iron', Z_IRON, 'iron', caps=(False, True))

def build_fiferail(mb):
    # Nagelbank um den Großmast
    frs = [b for b in LY['blockers'] if b['id'] == 'fiferail']
    if not frs: return
    fr = frs[0]
    cx, cz, hx, hz = fr['cx'], fr['cz'], fr['hx'], fr['hz']
    for sx in (-hx + 0.06, hx - 0.06):
        for sz in (cz - hz + 0.06, cz + hz - 0.06):
            lathe(mb, [(0.06, 0.0), (0.07, 0.05), (0.05, 0.12), (0.055, 0.7), (0.07, 0.76), (0.06, 0.8)], 8, M_at(V(sx, D, sz)), 'wood', Z_VARNISH, 'plain')
    rail_pts = [V(-hx, D + 0.8, cz + hz - 0.06), V(-hx, D + 0.8, cz - hz), V(hx, D + 0.8, cz - hz), V(hx, D + 0.8, cz + hz - 0.06)]
    for a, b in zip(rail_pts, rail_pts[1:]):
        beam(mb, a, b, 0.14, 0.07, 'wood', Z_VARNISH, 'plain', up=(0, 1, 0), ext0=0.07, ext1=0.07)
        for k in range(1, 6):
            p = a + (b - a) * (k / 6)
            tube(mb, [p + V(0, -0.12, 0), p + V(0, 0.16, 0)], 0.018, 4, 'wood', Z_WOOD, 'plain')

def free_ranges(lo, hi, bad):
    """[lo, hi] ohne die Intervalle in bad"""
    segs = [(lo, hi)]
    for a, b in bad:
        nxt = []
        for s0, s1 in segs:
            if b <= s0 or a >= s1: nxt.append((s0, s1)); continue
            if a > s0: nxt.append((s0, a))
            if b < s1: nxt.append((b, s1))
        segs = nxt
    return segs

def pin_rail_ranges():
    """4.9.8c-5: Nagelleisten je Mast an seinen Rüsten (Jungfern ± 0,1 m), nur in der Kuhl, frei von Pforten (± PW/2 + 0,12) und Fallreep;
    liegen die Rüsten unter einem Kastell, die Leiste direkt davor (wie bisher Fockmast der Fregatte)"""
    w0, w1 = QZ1 + 0.4, FZ0 - 0.4
    e = LY['entry']
    bad = [(p['z'] - PW / 2 - 0.12, p['z'] + PW / 2 + 0.12) for p in LY['ports']] + [(e['z'] - e['half'] - 0.2, e['z'] + e['half'] + 0.2)]
    out = []
    for m in LY['masts']:
        lo, hi = min(m['deadeyes']) - 0.1, max(m['deadeyes']) + 0.1
        if hi > w1 and lo > w1 - 0.8: lo, hi = w1 - 1.2, w1
        elif lo < w0 and hi < w0 + 0.8: lo, hi = w0, w0 + 1.2
        segs = [s for s in free_ranges(max(lo, w0), min(hi, w1), bad) if s[1] - s[0] >= 0.8]
        if segs: out.append(max(segs, key=lambda s: s[1] - s[0]))
    return out

def cleat_spots():
    """Klampen zwischen den Pforten: ≥ 0,85 m von jeder Pforten-Mitte (Ringbolzen bei ± 0,55), frei vom Fallreep, ≥ 1,5 m auseinander"""
    w0, w1 = QZ1 + 0.7, FZ0 - 0.7
    pz = sorted(p['z'] for p in LY['ports']); e = LY['entry']
    cand = [(a + b) / 2 for a, b in zip(pz, pz[1:])] + [w0, w1]
    out = []
    for z in sorted(cand):
        if not (w0 - 1e-6 <= z <= w1 + 1e-6): continue
        if any(abs(z - p) < 0.85 for p in pz) or abs(z - e['z']) < e['half'] + 0.35: continue
        if out and z - out[-1] < 1.5: continue
        out.append(round(z, 3))
    return out

def build_rails_and_cleats(mb, iron):
    # Mastkragen (Fischung) auf den Decks
    for m in LY['masts']:
        y = FTOPY if m['z'] > FZ0 else QTOPY if m['z'] < QZ1 else D
        lathe(mb, [(0.33, 0.0), (0.5, 0.02), (0.48, 0.12), (0.36, 0.2), (0.33, 0.22)], 14, M_at(V(0, y, m['z'])), 'wood', Z_TAR, 'plain', caps=(False, False))
    # Nagelleisten an der Innenseite des Schanzkleids (Kuhl) + Klampen
    for sd in (1, -1):
        for za, zb in pin_rail_ranges():
            pts = [V(sd * (bw_main(z) - 0.08), D + 0.82, z) for z in (za, zb)]
            beam(mb, pts[0], pts[1], 0.12, 0.07, 'wood', Z_VARNISH, 'plain', up=(0, 1, 0))
            n = int((zb - za) / 0.22)
            for k in range(1, n):
                p = pts[0] + (pts[1] - pts[0]) * (k / n) + V(-sd * 0.0, 0, 0)
                tube(mb, [p + V(0, -0.13, 0), p + V(0, 0.15, 0)], 0.016, 4, 'wood', Z_WOOD, 'plain')
        for z in cleat_spots():
            p = V(sd * (bw_main(z) - 0.05), D + 0.45, z)
            box(mb, p, 0.04, 0.03, 0.16, 'wood', Z_BLACK, 'plain')
            box(mb, p + V(-sd * 0.03, 0, 0), 0.03, 0.06, 0.04, 'wood', Z_BLACK, 'plain')
    # Ringbolzen und aufgeschossene Taljen neben den Stückpforten
    for p in LY['ports']:
        if zone_kind(p['z']) != 'w': continue
        for sd in (1, -1):
            for dz in (-0.55, 0.55):
                c = V(sd * (bw_main(p['z'] + dz) - 0.015), D + 0.42, p['z'] + dz)
                lathe(iron, [(0.055, -0.012), (0.065, 0.0), (0.055, 0.012)], 8, M_axis(c, (sd, 0, 0)), 'iron', Z_IRON, 'iron', caps=(False, False))
    # 4.9.8c-4: Glockengalgen, Kompasshaus und Podest entfernt (Glocke, Kompasshaus und Steuerstand kommen aus dem Prop-Pool, das Podest
    # baut gmship_evo.build_mounts passend zum Steuerstand)

def build_lids_and_gates(nodes, holes, cols, B, Hs):
    """Pfortendeckel (Scharnier oben, eigene Knoten lidL_i/lidR_i, Ursprung im Scharnier) und Fallreep-Pforten (gate_L/gate_R)"""
    out = []
    for k, ho in enumerate([h for h in holes if h.kind == 'port']):
        zc = (ho.za + ho.zb) / 2; t = t_of(zc)
        b = up_base(t)
        hinge = up_pt(t, ho.y1 - b.y + 0.02, b) + V(0.04, 0, 0)
        mb = MB('lid_%d' % k)
        w = PW + 0.08; h = (ho.y1 - ho.y0) + 0.08
        # Deckel lokal: Scharnier im Ursprung, Fläche hängt nach unten (−y), Außenseite +x
        box(mb, V(0.035, -h / 2, 0), 0.035, h / 2, w / 2, 'wood', Z_BLACK, 'hull', grain=2)
        for dy in (-0.12, -h + 0.14):
            box(mb, V(0.078, dy, 0), 0.008, 0.035, w / 2 + 0.02, 'iron', Z_IRON, 'iron', grain=2)
        for dz in (-w / 2 + 0.1, w / 2 - 0.1):
            lathe(mb, [(0.0, -0.03), (0.03, -0.03), (0.03, 0.03), (0.0, 0.03)], 6, M_axis(V(0.02, 0.02, dz), (0, 0, 1)), 'iron', Z_IRON, 'iron')
        # Ring und Tauende zum Hochziehen
        lathe(mb, [(0.035, -0.008), (0.045, 0.0), (0.035, 0.008)], 8, M_axis(V(0.085, -h * 0.55, 0), (1, 0, 0)), 'iron', Z_IRON, 'iron', caps=(False, False))
        nodes.append(('lidR_%d' % k, mb, hinge))
        out.append({'i': k, 'z': zc, 'hinge': hinge})
    e = LY['entry']; z0, z1 = e['z'] - e['half'], e['z'] + e['half']
    t = t_of(e['z']); b = up_base(t)
    top = rail_y(t)
    mb = MB('gate')
    xo = up_pt(t, top - b.y - 0.1, b).x; xi = bw_main(e['z'])
    xm = (xo + xi) / 2; th = (xo - xi) / 2 - 0.02
    box(mb, V(0, (D + 0.12 + top) / 2, 0), th, (top - D - 0.12) / 2, (z1 - z0) / 2 - 0.02, 'wood', Z_OCHRE, 'hull', grain=2)
    box(mb, V(0, top + 0.05, 0), th + 0.05, 0.05, (z1 - z0) / 2, 'wood', Z_BLACK, 'plain', grain=2)
    nodes.append(('gate_R', mb, V(xm, 0, e['z'])))
    # Trittleisten am Rumpf unter der Pforte (Fallreep-Stufen)
    steps = MB('steps')
    for k in range(9):
        y = D - 0.08 - k * 0.42
        if y < 0.5: break
        tt = t_of(e['z']); f = clamp01((y - H.rise(e['z'])) / D)
        x = hull_x(tt, f) + 0.05
        box(steps, V(x, y, e['z']), 0.05, 0.04, 0.32, 'wood', Z_BLACK, 'plain', grain=2)
    return out, steps

# ---------------------------------------------------------------- Vorschau-Takelage (nicht im Export)
BRACE = math.radians(24)   # Rahen angebrasst (nur Vorschau: Segel von der Seite sichtbar)

def build_rig_preview(mb, sails, upper_deadeyes):
    for m in LY['masts']:
        z = m['z']; rk = m['rake']; h = m['h']
        foot = V(0, m['footY'], z)
        ax = V(0, math.cos(rk), -math.sin(rk))
        def at(y):
            return foot + ax * ((y - foot.y) / ax.y)
        y_top = m['topY']
        seg = [(m['footY'], D + h * 0.52, 0.32, 0.26), (D + h * 0.5, D + h * 0.82, 0.2, 0.16), (D + h * 0.8, y_top, 0.13, 0.08)]
        for y0, y1, r0, r1 in seg:
            p0, p1 = at(y0), at(y1)
            lathe(mb, [(r0, 0), (r1, (p1 - p0).length)], 12, M_axis(p0, ax), 'wood', Z_VARNISH, 'plain')
        for yt, w in ((D + h * 0.5, 1.5), (D + h * 0.8, 0.9)):
            c = at(yt)
            box(mb, c + V(0, 0.05, 0), w, 0.05, w * 0.7, 'wood', Z_BLACK, 'plain', grain=0)
            for sd in (-1, 1):
                tube(mb, [c + V(sd * w, 0.1, -w * 0.7), c + V(sd * w, 0.7, -w * 0.7), c + V(sd * w, 0.7, w * 0.7), c + V(sd * w, 0.1, w * 0.7)], 0.025, 4, 'wood', Z_BLACK, 'plain')
        # Rahen und Segel (gebauscht)
        for k, (yf, span) in enumerate(((0.5, 0.95), (0.74, 0.72), (0.98, 0.5))):
            yy = D + h * yf * (0.9 if k == 2 else 1)
            c = at(yy) + V(0, -0.4, 0.45)
            half = span * 9.5 * min(1.0, LY['W'] / 10) * (0.9 if z < -3 else 1.0)
            cb, sb = math.cos(BRACE), math.sin(BRACE)
            bra = lambda p, c=c: c + V((p.x - c.x) * cb + (p.z - c.z) * sb, p.y - c.y, -(p.x - c.x) * sb + (p.z - c.z) * cb)
            tube(mb, [bra(c + V(-half, 0, 0)), bra(c + V(half, 0, 0))], 0.12 - 0.03 * k, 6, 'wood', Z_BLACK, 'plain', r_fn=lambda u: 0.13 - 0.07 * abs(u - 0.5))
            drop = (D + h * (0.74 if k == 0 else 0.98 if k == 1 else 1.1) - yy) if k < 2 else 0
            sh = [0.0, h * 0.24, h * 0.21, h * 0.17][k + 1] if k < 2 else h * 0.15
            low = c + V(0, -sh, 0)
            grid = []
            for i in range(9):
                u = i / 8
                row = []
                for j in range(7):
                    v = j / 6
                    x = lerp(-half, half, u) * (1 + 0.12 * v)
                    y = lerp(c.y - 0.1, low.y, v)
                    zz = c.z + 0.1 + 1.6 * math.sin(math.pi * u) ** 0.9 * math.sin(math.pi * min(1, v * 0.9 + 0.1)) ** 0.8
                    row.append(sails.v(bra(V(x, y, zz))))
                grid.append(row)
            for i in range(8):
                for j in range(6):
                    sails.face([grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]], [(i / 8, 1 - j / 6), ((i + 1) / 8, 1 - j / 6), ((i + 1) / 8, 1 - (j + 1) / 6), (i / 8, 1 - (j + 1) / 6)], 'sail', Z_ROPE, hint=(0, 0, 1))
        # Wanten mit Webeleinen bis zum Mars
        top = at(D + h * 0.5) + V(0, 0.1, 0)
        for d in [q for q in upper_deadeyes if abs(q['mast'] - z) < 1e-3]:
            for sd in (1, -1):
                u = V(sd * d['upper'][0], d['upper'][1], d['upper'][2])
                tube(mb, [u, top + V(sd * 1.2, 0, (d['upper'][2] - z) * 0.3)], 0.025, 4, 'wood', Z_TAR, 'rope')
        for sd in (1, -1):
            ds = [q for q in upper_deadeyes if abs(q['mast'] - z) < 1e-3]
            if len(ds) < 2: continue
            for k in range(1, 22):
                f = k / 23
                a = ds[0]['upper']; b = ds[-1]['upper']
                pa = V(sd * a[0], a[1], a[2]).lerp(top + V(sd * 1.2, 0, (a[2] - z) * 0.3), f)
                pb = V(sd * b[0], b[1], b[2]).lerp(top + V(sd * 1.2, 0, (b[2] - z) * 0.3), f)
                tube(mb, [pa, pb], 0.012, 3, 'wood', Z_TAR, 'rope')
    # Bugspriet + Klüverbaum, Stage zum Bugspriet
    fh = V(*PT['figurehead'])
    kL = L / 38
    bs0 = V(0, FTOPY + 0.4, FZ0 + 4.5 * kL); bs1 = fh + V(0, 2.6 * kL, 7.5 * kL)
    lathe(mb, [(0.28, 0), (0.18, (bs1 - bs0).length)], 10, M_axis(bs0, bs1 - bs0), 'wood', Z_VARNISH, 'plain')
    jb1 = bs1 + (bs1 - bs0).normalized() * 6.5 * kL + V(0, 0.6, 0)
    lathe(mb, [(0.14, 0), (0.07, (jb1 - bs1).length)], 8, M_axis(bs1 - (bs1 - bs0).normalized() * 1.5, jb1 - bs1), 'wood', Z_VARNISH, 'plain')
    fm = LY['masts'][0]
    tube(mb, [V(0, D + fm['h'] * 0.5, fm['z'] - 0.6), bs1], 0.04, 4, 'wood', Z_TAR, 'rope')
    tube(mb, [V(0, D + fm['h'] * 0.8, fm['z'] - 0.9), jb1], 0.03, 4, 'wood', Z_TAR, 'rope')
    for a, b in zip(LY['masts'][1:], LY['masts'][:-1]):
        pass
    ms = LY['masts']
    if len(ms) > 1:
        mm = ms[1]
        tube(mb, [V(0, D + mm['h'] * 0.5, mm['z'] - 0.5), V(0, FTOPY + 0.3, fm['z'] - 0.8)], 0.04, 4, 'wood', Z_TAR, 'rope')
    if len(ms) > 2:
        mz = ms[2]
        tube(mb, [V(0, D + mz['h'] * 0.5, mz['z'] - 0.7), V(0, D + 0.5, mm['z'] - 0.8)], 0.035, 4, 'wood', Z_TAR, 'rope')
