# 4.9.8c-2: Beschläge, Bug, Pfortendeckel, Fallreep-Pforte und Vorschau-Takelage eines Gold-Master-Schiffs (nach gmship_decks.py).
#
# 4.9.8c-7 Bug-Neuaufbau (alle Klassen, Bauplan `LY['bowsprit']` = `bowRig()` aus src/entities/ship/bowRig.ts): hohles Galionsknie (Schegg)
# mit Schnitzbrettern, Backen und Galionsregeling, Gräting, Knechte, Bugspriet in Teilen (Fuß in der Back hinter der Beting, Fischung,
# Eisenbänder, Eselshaupt, Klüverbaum, Zurring) und – im Knoten `wasserstag`, den das Spiel mit Galionsfigur ausblendet – Wasserstage,
# Stampfstock, Stampfstag und Backstage. Ursache des alten Fehlers: das Rundholz stieg mit 14° aus der Bordwand UNTER der Back.

def BSP(): return LY['bowsprit']
def P2(p, x=0.0): return V(x, p['y'], p['z'])

def spr_axis():
    s = BSP()['sprit']; return V(0, math.sin(s['tilt']), math.cos(s['tilt']))

def spr_up():
    s = BSP()['sprit']; return V(0, math.cos(s['tilt']), -math.sin(s['tilt']))

def spr_at(d):
    """Punkt auf der Bugspriet-Achse d Meter vor dem Austritt über dem Vorsteven (negativ = binnenbords)"""
    return P2(BSP()['sprit']['exit']) + spr_axis() * d

def spr_r(d):
    s = BSP()['sprit']; inl = s['len'] - s['outLen']
    return lerp(s['rHeel'], s['rTip'], clamp01((d + inl) / s['len']))

def stem_z(y):
    """Vorderkante des Vorstevens (Mittelebene) auf Höhe y – über der Deckskante mit der Vorlage des Stevenkopfs"""
    top = hull_place(1.0, 0, D)
    if y >= top.y: return top.z + lean_of(1.0) * (y - top.y)
    prev = hull_place(1.0, 0, -0.6)
    if y <= prev.y: return prev.z
    for k in range(1, 121):
        p = hull_place(1.0, 0, -0.6 + k / 120 * (D + 0.6))
        if p.y >= y:
            t = (y - prev.y) / max(1e-9, p.y - prev.y)
            return prev.z + (p.z - prev.z) * t
        prev = p
    return top.z

def knee_front(y):
    """Vorderkante des Galionsknies (hohl: dicht am Steven an der Wasserlinie, oben weit vorgezogen) – wie `kneeFront` im Spiel"""
    K = BSP()['knee']; u = clamp01((y - K['y0']) / (K['yh'] - K['y0']))
    return stem_z(min(y, K['yh'])) + K['lip'] + (K['reach'] - K['lip']) * u ** 2.2

def bow_knee_pts(n=None):
    """Kontur des Galionsknies: (y, z am Steven, z der Vorderkante) von der Wasserlinie bis zum Kopf (oben dichter)"""
    K = BSP()['knee']; n = n or (10 + int(round(4 * DET)))
    out = []
    for k in range(n + 1):
        y = lerp(K['y0'], K['yh'], (k / n) ** 0.8)
        out.append((y, stem_z(y), knee_front(y)))
    return out

def knee_hb():
    """halbe Breite des Knies am Steven (mindestens die Breite des Vorstevens)"""
    return max(BSP()['knee']['half'], 0.2)

def hull_side(z, y, off=0.03):
    """Außenhaut (Steuerbord) bei z auf Höhe y"""
    t = clamp(z / HL, -1.0, 1.0)
    f = clamp01((y - H.rise(z)) / D) if y > 0.5 else clamp01(y / D)
    q = hull_pt(t, f)
    return V(abs(q.x) + off, y, z)

def volute_path():
    """Voluten-Schnecke am Kopf des Knies (ohne Galionsfigur): von der Vorderkante nach vorn, hinauf, zurück, eingerollt"""
    K = BSP()['knee']; y = K['yh']; z1 = knee_front(y)
    R0 = 0.36 * clamp(K['reach'] / 2.2, 0.75, 1.4); c = V(0, y + R0 * 0.55, z1 - 0.02)
    pts = []
    for k in range(29):
        th = k / 28 * 2.15 * math.pi
        r = R0 * math.exp(-0.2 * th)
        pts.append(c + V(0, -math.cos(th) * r, math.sin(th) * r))
    return pts

def volute_spec():
    K = BSP()['knee']; y = K['yh']; z1 = knee_front(y); R0 = 0.36 * clamp(K['reach'] / 2.2, 0.75, 1.4)
    return y, z1, R0

def head_rail_path(sd, k):
    """Galionsregeling: Leiste k (0 unten, 1 oben) der Seite sd vom Bug-Schanzkleid hinab und vor zum Kopf des Knies (Bézier)"""
    K = BSP()['knee']; yh = K['yh']; zs = stem_z(yh); zf = knee_front(yh); hb = knee_hb()
    z0 = stem_z(FTOPY) - max(1.1, 0.045 * L)
    y0 = FTOPY - 0.3 + 0.48 * k
    p0 = hull_side(z0, y0, 0.02)
    p3 = V(hb + 0.025, yh + 0.05 + 0.2 * k, lerp(zs, zf, 0.52))
    p1 = p0 + V(0.05, -0.42 - 0.1 * k, (p3.z - p0.z) * 0.38)
    p2 = p3 + V(0.3, -0.18, -(p3.z - p0.z) * 0.32)
    n = 10 + int(round(4 * DET))
    pts = [p0 * (1 - u) ** 3 + p1 * 3 * u * (1 - u) ** 2 + p2 * 3 * u * u * (1 - u) + p3 * u ** 3 for u in (j / n for j in range(n + 1))]
    return [V(sd * p.x, p.y, p.z) for p in pts]

def bitts_z():
    """Beting hinter dem Bugspriet-Fuß: knapp achtern der Stelle, an der die Oberkante des Rundholzes aus der Back tritt"""
    s = BSP()['sprit']; ct, st = math.cos(s['tilt']), math.sin(s['tilt'])
    ya = FTOPY - s['rHeel'] / ct
    return s['exit']['z'] - (s['exit']['y'] - ya) / (st / ct) - 0.28

def knight_z():
    s = BSP()['sprit']; z = s['exit']['z'] - 0.12
    while z > HL - 4 and H.g('bwTop', z) < s['rHeel'] + 0.3: z -= 0.04
    return z

VOLUTE_MB = None
BOBSTAY_MB = None

def build_knee(mb):
    """hohles Galionsknie als geschlossener Körper: Flanken, gerundete Nase, Kopf- und Fußfläche"""
    K = BSP()['knee']; hw = K['half']; hb = knee_hb()
    secs = []
    for (y, zs, zf) in bow_knee_pts():
        rr = min(max(0.06, hw * 1.15), (zf - zs) * 0.45)
        sec = [(-hb, zs - 0.12)]
        for f in (0.35, 0.7): sec.append((-lerp(hb, hw, f), lerp(zs, zf - rr, f)))
        for j in range(7):
            ph = j / 6 * math.pi
            sec.append((-hw * math.cos(ph), zf - rr + rr * math.sin(ph)))
        for f in (0.7, 0.35): sec.append((lerp(hb, hw, f), lerp(zs, zf - rr, f)))
        sec.append((hb, zs - 0.12))
        secs.append((y, sec))
    m = len(secs[0][1]); sm = strip_m('plain')
    for i in range(len(secs) - 1):
        (ya, sa), (yb, sb) = secs[i], secs[i + 1]
        acc = 0.0
        for j in range(m - 1):
            ex, ez = sa[j + 1][0] - sa[j][0], sa[j + 1][1] - sa[j][1]
            ln = math.hypot(ex, ez)
            uv = [suv('plain', ya, acc / max(sm, 1.2)), suv('plain', ya, (acc + ln) / max(sm, 1.2)), suv('plain', yb, (acc + ln) / max(sm, 1.2)), suv('plain', yb, acc / max(sm, 1.2))]
            mb.poly([V(sa[j][0], ya, sa[j][1]), V(sa[j + 1][0], ya, sa[j + 1][1]), V(sb[j + 1][0], yb, sb[j + 1][1]), V(sb[j][0], yb, sb[j][1])], uv,
                    'wood', Z_BLACK, hint=(-ez, 0, ex))
            acc += ln
    for (y, sec), hint in ((secs[-1], (0, 1, 0)), (secs[0], (0, -1, 0))):
        for j in range((m - 1) // 2):
            a, b, c, d = sec[j], sec[j + 1], sec[m - 2 - j], sec[m - 1 - j]
            pts = [V(a[0], y, a[1]), V(b[0], y, b[1]), V(c[0], y, c[1]), V(d[0], y, d[1])]
            mb.poly(pts, [suv('plain', p.x, 0.5 + p.z * 0.1) for p in pts], 'wood', Z_BLACK, hint=hint)

def build_trailboards(mb, gold=False, sides=(1, -1)):
    """Schnitzbretter (Trailboards) auf beiden Flanken des oberen Knies, 3 cm erhaben; gold=True: Goldauflage der Stufe 5"""
    hb = knee_hb(); kp = bow_knee_pts()
    i0 = max(1, int(len(kp) * 0.3))
    band = []
    for (y, zs, zf) in kp[i0:]:
        u = (y - kp[0][0]) / (kp[-1][0] - kp[0][0])
        zc = lerp(zs, zf, 0.5); ha = min((zf - zs) * 0.34, 0.16 + 0.22 * u)
        band.append((y, zc - ha, zc + ha))
    x0 = hb + (0.012 if not gold else 0.046)
    x1 = x0 + (0.032 if not gold else 0.012)
    for sd in sides:
        ul = 0.0
        for i in range(len(band) - 1):
            (ya, a0, a1), (yb, b0, b1) = band[i], band[i + 1]
            ln = math.hypot(yb - ya, (b0 + b1 - a0 - a1) / 2)
            zone = Z_GOLD if gold else Z_BLACK; mat = 'gold' if gold else 'wood'
            mb.poly([V(sd * x1, ya, a0), V(sd * x1, ya, a1), V(sd * x1, yb, b1), V(sd * x1, yb, b0)],
                    [suv('carve', ul, 0), suv('carve', ul, 1), suv('carve', ul + ln, 1), suv('carve', ul + ln, 0)], mat, zone, hint=(sd, 0, 0))
            for (pa, pb, h) in (((ya, a0), (yb, b0), (0, 0, -1)), ((ya, a1), (yb, b1), (0, 0, 1))):
                mb.poly([V(sd * x0, pa[0], pa[1]), V(sd * x1, pa[0], pa[1]), V(sd * x1, pb[0], pb[1]), V(sd * x0, pb[0], pb[1])],
                        [suv('plain', ul, 0), suv('plain', ul, 0.1), suv('plain', ul + ln, 0.1), suv('plain', ul + ln, 0)], mat, zone, hint=h)
            ul += ln
        # Leisten oben und unten am Brett (Stufe 5: Goldrahmen)
        zl, ml = (Z_GOLD, 'gold') if gold else (Z_BLACK, 'wood')
        tube(mb, [V(sd * (x1 - 0.008), y, a1 + 0.01) for y, a0, a1 in band], 0.024 + (0.006 if gold else 0), 5, ml, zl, 'plain')
        tube(mb, [V(sd * (x1 - 0.008), y, a0 - 0.01) for y, a0, a1 in band], 0.02 + (0.006 if gold else 0), 5, ml, zl, 'plain')

def cheek_path(sd, k):
    """Backe k (0 oben, 1 unten): von der Bugbeplankung nach vorn auf die Flanke des Knies"""
    K = BSP()['knee']; yh = K['yh']; hb = knee_hb()
    yc = yh - 0.32 - k * max(0.42, 0.13 * (yh - K['y0']))
    zs = stem_z(yc); zf = knee_front(yc)
    za = zs - max(1.1, 0.04 * L)
    pts = [hull_side(za, yc, 0.04), hull_side(lerp(za, zs, 0.55), yc + 0.02, 0.05), hull_side(zs - 0.35, yc + 0.03, 0.05),
           V(hb + 0.05, yc + 0.03, zs + 0.08), V(hb + 0.045, yc + 0.02, lerp(zs, zf, 0.45)), V(hb + 0.02, yc - 0.02, lerp(zs, zf, 0.78))]
    pts = chaikin(pts, 2)
    return [V(sd * p.x, p.y, p.z) for p in pts]

def build_bow(mb):
    """Bug 4.9.8c-7 (siehe Kopf der Datei)"""
    B = BSP(); s = B['sprit']; K = B['knee']
    A = spr_axis(); U = spr_up(); X = V(1, 0, 0)
    sk = clamp((L / 38.0) ** 0.5, 0.7, 1.4)
    build_knee(mb)
    build_trailboards(mb)
    # Zierleiste an der Vorderkante (dunkel; Gold auf Stufe 5 in evo_gold)
    kp = bow_knee_pts()
    for sd in (1, -1):
        tube(mb, [V(sd * K['half'] * 0.55, y, zf - 0.035) for y, zs, zf in kp], 0.028, 5, 'wood', Z_BLACK, 'plain')
    # Backen (zwei je Seite) und Galionsregeling (zwei Leisten, Stützen)
    for sd in (1, -1):
        for k in range(2):
            tube(mb, cheek_path(sd, k), 0.05 * sk, 6, 'wood', Z_BLACK, 'plain', r_fn=lambda u: 0.05 * sk * (1 - 0.35 * u))
        rails = [head_rail_path(sd, k) for k in range(2)]
        for k in range(2):
            tube(mb, rails[k], 0.042 * sk, 5 + int(round(DET)), 'wood', Z_BLACK if k == 0 else Z_OCHRE, 'plain')
        n = len(rails[0]) - 1
        for u in (0.3, 0.55, 0.8, 1.0):
            i = int(round(u * n)); a, b = rails[0][i], rails[1][i]
            foot = a + V(0, -0.32, 0) if u < 1.0 else V(a.x - sd * 0.02, K['yh'] - 0.12, a.z)
            tube(mb, [foot, a, b + V(0, 0.03, 0)], 0.03 * sk, 5, 'wood', Z_BLACK, 'plain')
    # Gräting zwischen den Regelingen auf dem Kopf des Knies (hinter dem Sitz der Figur)
    yh = K['yh']; zs, zf = stem_z(yh), knee_front(yh)
    yg = yh + 0.04; z0, z1 = zs + 0.05, lerp(zs, zf, 0.5)
    w0 = max(0.35, hull_side(zs - 0.1, yg, 0).x - 0.05); w1 = knee_hb() + 0.05
    nb = max(5, int((z1 - z0) / 0.13))
    for k in range(nb + 1):
        z = lerp(z0, z1, k / nb); w = lerp(w0, w1, k / nb)
        box(mb, V(0, yg, z), w, 0.022, 0.028, 'wood', Z_DECK, 'plain', grain=0)
    for x in (-0.66, -0.33, 0.0, 0.33, 0.66):
        box(mb, V(x * w1 / 0.66 * 0.9, yg - 0.04, (z0 + z1) / 2), 0.022, 0.018, (z1 - z0) / 2, 'wood', Z_DECK, 'plain')
    # ---- Bugspriet: Rundholz (Fuß unter der Back) mit Eisenbändern außenbords, Fischung, Sattel auf dem Stevenkopf
    heel, tip = P2(s['heel']), P2(s['tip'])
    n = 6 + int(round(4 * DET))
    tube(mb, [heel + (tip - heel) * (k / n) for k in range(n + 1)], s['rHeel'], 12, 'wood', Z_WOOD, 'plain',
         r_fn=lambda u: lerp(s['rHeel'], s['rTip'], u), caps=True)
    d = 0.55
    while d < s['outLen'] - 0.6:
        r = spr_r(d) + 0.012
        lathe(mb, [(r - 0.012, -0.035), (r, -0.03), (r, 0.03), (r - 0.012, 0.035)], 12, M_axis(spr_at(d), A), 'iron', Z_IRON, 'iron', caps=(False, False))
        d += 1.25 * sk
    ct, st = math.cos(s['tilt']), math.sin(s['tilt'])
    zc = s['exit']['z'] - (s['exit']['y'] - FTOPY) / (st / ct)
    hl = s['rHeel'] / st * 0.55 + 0.12
    for sd in (1, -1):
        box(mb, V(sd * (s['rHeel'] + 0.07), FTOPY + 0.06, zc), 0.07, 0.06, hl, 'wood', Z_BLACK, 'plain', grain=2)
    for e in (-1, 1):
        box(mb, V(0, FTOPY + 0.06, zc + e * hl), s['rHeel'] + 0.14, 0.06, 0.07, 'wood', Z_BLACK, 'plain', grain=0)
    # Sattel auf dem Stevenkopf
    sy = s['exit']['y'] - s['rHeel'] / ct
    box(mb, V(0, sy - 0.05, s['exit']['z'] - 0.05), 0.2, 0.06, 0.2, 'wood', Z_BLACK, 'plain', grain=2)
    # Knechte beiderseits des Rundholzes, über die Reling hinaus, mit gedrechseltem Kopf
    kz = knight_z(); ky1 = max(H.g('rail', kz) + 0.12, s['exit']['y'] + s['rHeel'] / ct * 0.6)
    for sd in (1, -1):
        kx = sd * (s['rHeel'] + 0.1 + 0.075)
        box(mb, V(kx, (FTOPY - 0.1 + ky1) / 2, kz), 0.075, (ky1 - FTOPY + 0.1) / 2, 0.075, 'wood', Z_BLACK, 'plain', grain=1)
        lathe(mb, [(0.0, 0.0), (0.085, 0.0), (0.085, 0.03), (0.06, 0.06), (0.07, 0.1), (0.0, 0.14)], 8, M_at(V(kx, ky1, kz)), 'wood', Z_BLACK, 'plain')
    # Beting hinter dem Fuß
    bz = bitts_z()
    for sd in (1, -1):
        bx = sd * (s['rHeel'] + 0.12 + 0.08)
        box(mb, V(bx, FTOPY + 0.4, bz), 0.08, 0.45, 0.08, 'wood', Z_BLACK, 'plain', grain=1)
        lathe(mb, [(0.0, 0.0), (0.09, 0.0), (0.09, 0.03), (0.07, 0.07), (0.0, 0.09)], 8, M_at(V(bx, FTOPY + 0.85, bz)), 'wood', Z_BLACK, 'plain')
    box(mb, V(0, FTOPY + 0.6, bz + 0.03), s['rHeel'] + 0.3, 0.07, 0.06, 'wood', Z_BLACK, 'plain', grain=0)
    box(mb, V(0, FTOPY + 0.2, bz + 0.085), s['rHeel'] + 0.13, 0.14, 0.03, 'wood', Z_BLACK, 'plain', grain=0)
    # ---- Eselshaupt, Klüverbaum, Zurring
    R = Matrix.Rotation(-s['tilt'], 3, 'X')
    cp = B['cap']; cc = P2(cp['c'])
    box(mb, cc, s['rTip'] * 1.3, cp['hy'], cp['hz'], 'wood', Z_BLACK, 'plain', grain=2, R=R)
    for e in (-1, 1):
        box(mb, cc + A * (e * (cp['hz'] - 0.02)), s['rTip'] * 1.3 + 0.012, cp['hy'] + 0.012, 0.022, 'iron', Z_IRON, 'iron', grain=2, R=R)
    jb = B['jib']; j0, j1 = P2(jb['heel']), P2(jb['tip'])
    nj = 5 + int(round(2 * DET))
    tube(mb, [j0 + (j1 - j0) * (k / nj) for k in range(nj + 1)], jb['r0'], 10, 'wood', Z_WOOD, 'plain', r_fn=lambda u: lerp(jb['r0'], jb['r1'], u), caps=True)
    lathe(mb, [(0.0, 0.0), (jb['r1'] + 0.015, 0.0), (jb['r1'] + 0.015, 0.05), (0.0, 0.07)], 8, M_axis(j1, A), 'iron', Z_IRON, 'iron')
    for e in (0.0, 0.18):
        q = j0 + A * (0.18 + e)
        lathe(mb, [(jb['r0'] + 0.004, -0.03), (jb['r0'] + 0.018, -0.02), (jb['r0'] + 0.018, 0.02), (jb['r0'] + 0.004, 0.03)], 10, M_axis(q, A), 'wood', Z_ROPE, 'rope', caps=(False, False))
    g = B['gammon']; ga, gb = P2(g['a']), P2(g['b'])
    nt = g['turns']; rg = 0.018 * sk
    for k in range(nt):
        off = (k - (nt - 1) / 2) * 0.05
        c = ga + A * off + U * spr_r(0.4)
        rr = spr_r(0.4) + rg + 0.004
        loop = [V(-0.06, gb.y, gb.z + off)]
        for j in range(9):
            ph = math.pi - j / 8 * math.pi
            loop.append(c + X * (rr * math.cos(ph)) + U * (rr * math.sin(ph) * 1.0 - (0.0 if 0 < j < 8 else 0.05)))
        loop.append(V(0.06, gb.y, gb.z + off))
        tube(mb, loop, rg, 5, 'wood', Z_ROPE, 'rope')
    # ---- ohne Galionsfigur (Knoten `wasserstag`): Wasserstage, Stampfstock, Stampfstag, Backstage
    wmb = BOBSTAY_MB if BOBSTAY_MB is not None else mb
    rr = 0.026 * sk
    for bs in B['bobstays']:
        a = V(0, bs['a']['y'], knee_front(bs['a']['y']) - 0.03); b = P2(bs['b'])
        tube(wmb, [a, b], rr, 6, 'wood', Z_ROPE, 'rope')
        box(wmb, a + V(0, 0, -0.02), K['half'] * 0.6 + 0.03, 0.06, 0.05, 'iron', Z_IRON, 'iron', grain=0)
        lathe(wmb, [(rr + 0.02, -0.03), (rr + 0.035, 0.0), (rr + 0.02, 0.03)], 8, M_axis(b, A), 'iron', Z_IRON, 'iron', caps=(False, False))
    sk_ = B['striker']; t0, t1 = P2(sk_['top']), P2(sk_['bottom'])
    tube(wmb, [t0, t1], sk_['r'], 8, 'wood', Z_WOOD, 'plain', r_fn=lambda u: sk_['r'] * (1 - 0.35 * u), caps=True)
    lathe(wmb, [(0.0, -0.04), (sk_['r'] * 0.8, -0.04), (sk_['r'] * 0.8, 0.04), (0.0, 0.06)], 8, M_axis(t1, t1 - t0), 'iron', Z_IRON, 'iron')
    mg = B['martingale']
    tube(wmb, [P2(mg['a']), P2(mg['b'])], rr * 0.8, 5, 'wood', Z_ROPE, 'rope')
    for sd in (1, -1):
        hs = hull_side(stem_z(FTOPY) - 0.9, FTOPY - 0.35, 0.02)
        tube(wmb, [t1 + V(sd * 0.03, 0, 0), V(sd * hs.x, hs.y, hs.z)], rr * 0.75, 5, 'wood', Z_ROPE, 'rope')
    # Voluten-Schnecke am Kopf (dunkel) mit seitlichen Wangen – nur ohne Galionsfigur
    vp = volute_path()
    vmb = VOLUTE_MB if VOLUTE_MB is not None else mb
    vr = 0.1 * clamp(K['reach'] / 2.2, 0.75, 1.4)
    tube(vmb, vp, vr, 8, 'wood', Z_BLACK, 'carve', r_fn=lambda u: vr * (1 - 0.6 * u))
    for sd in (1, -1):
        tube(vmb, [p + V(sd * vr * 0.85, 0, 0) for p in vp[:20]], vr * 0.35, 5, 'wood', Z_BLACK, 'plain', r_fn=lambda u: vr * 0.35 * (1 - 0.45 * u))
    # Kranbalken mit Katzenkopf (gold) und Scheibe – Fuß innen im Schanzkleid (alle Klassen)
    for ch in PT['catheads']:
        p = V(*ch); sd = 1 if p.x > 0 else -1
        root = V(sd * max(0.3, H.g('bwTop', p.z - 0.25) - 0.25), p.y - 0.12, p.z - 0.25)
        beam(mb, root, p + V(sd * 0.05, 0.08, 0.15), 0.3, 0.3, 'wood', Z_BLACK, 'plain', up=(0, 1, 0))
        lathe(mb, [(0.0, -0.05), (0.15, -0.04), (0.17, 0.0), (0.15, 0.04), (0.0, 0.05)], 12, M_axis(p + V(sd * 0.2, 0.08, 0.16), (sd, 0.15, 0.25)), 'gold', Z_GOLD, 'carve')
        beam(mb, p + V(sd * -0.6, -0.2, 0.15), p + V(sd * -0.9, -0.85, 0.05), 0.16, 0.16, 'wood', Z_BLACK, 'plain', up=(sd, 0, 0))
    # Klüsen (Ankerklüsen) im Bug
    for sd in (1, -1):
        t = 0.9; p = hull_pt(t, 0.86, 0.03)
        p = V(sd * p.x, p.y, p.z)
        n = V(sd * 0.8, 0, 0.6).normalized()
        lathe(mb, [(0.12, -0.04), (0.2, -0.02), (0.2, 0.04), (0.12, 0.06)], 10, M_axis(p + n * 0.02, n), 'iron', Z_IRON, 'iron', caps=(False, False))
    # Beting (Ankerbeting) auf der Back – frei vom Bugspriet-Fuß
    zb = min(HL - 2.4, bitts_z() - 1.2); hs = min(0.75, bw_top(zb) * 0.45)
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
    # 5.0a-3: Maße und Öffnung aus `LY['fiferail']` (offen nach achtern, wenn sie sonst vor dem Niedergang stünde: Querholz vorn,
    # Seitenholme enden achtern am Mastkragen)
    fr = LY.get('fiferail')
    if not fr:
        frs = [b for b in LY['blockers'] if b['id'] == 'fiferail']
        if not frs: return
        fr = dict(frs[0], open='fore')
    cx, cz, hx, hz = fr['cx'], fr['cz'], fr['hx'], fr['hz']
    for sx in (-hx + 0.06, hx - 0.06):
        for sz in (cz - hz + 0.06, cz + hz - 0.06):
            lathe(mb, [(0.06, 0.0), (0.07, 0.05), (0.05, 0.12), (0.055, 0.7), (0.07, 0.76), (0.06, 0.8)], 8, M_at(V(sx, D, sz)), 'wood', Z_VARNISH, 'plain')
    if fr.get('open') == 'sides':
        # 5.0a-3 Schaluppe: kein Querholz (vorn beginnt die Antrittsfläche der Back-Treppen), nur zwei Seitenholme neben dem Mast
        segs = [(V(sx, D + 0.8, cz - hz + 0.06), V(sx, D + 0.8, cz + hz - 0.06)) for sx in (-hx + 0.06, hx - 0.06)]
    else:
        if fr.get('open') == 'aft':
            rail_pts = [V(-hx, D + 0.8, cz - hz + 0.06), V(-hx, D + 0.8, cz + hz), V(hx, D + 0.8, cz + hz), V(hx, D + 0.8, cz - hz + 0.06)]
        else:
            rail_pts = [V(-hx, D + 0.8, cz + hz - 0.06), V(-hx, D + 0.8, cz - hz), V(hx, D + 0.8, cz - hz), V(hx, D + 0.8, cz + hz - 0.06)]
        segs = list(zip(rail_pts, rail_pts[1:]))
    for a, b in segs:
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
        # 5.0a-3: Kragen nach der Mastdicke (Außenradius `collar` = Mast an Deck + 0,12 m; vorher fest 0,5 m)
        R = m.get('collar', 0.5); r0 = R - 0.12 if 'collar' in m else 0.33
        lathe(mb, [(r0, 0.0), (R, 0.02), (R - 0.02, 0.12), (r0 + 0.03, 0.2), (r0, 0.22)], 14, M_at(V(0, y, m['z'])), 'wood', Z_TAR, 'plain', caps=(False, False))
    # Nagelleisten an der Innenseite des Schanzkleids (Kuhl) + Klampen
    for sd in (1, -1):
        for za, zb in pin_rail_ranges():
            pts = [V(sd * (bw_main(z) - 0.08), D + 0.82, z) for z in (za, zb)]
            beam(mb, pts[0], pts[1], 0.12, 0.07, 'wood', Z_VARNISH, 'plain', up=(0, 1, 0))
            n = int((zb - za) / 0.22)
            for k in range(1, n):
                p = pts[0] + (pts[1] - pts[0]) * (k / n) + V(-sd * 0.0, 0, 0)
                tube(mb, [p + V(0, -0.13, 0), p + V(0, 0.15, 0)], 0.016, 4, 'wood', Z_WOOD, 'plain')
        # 4.9.8c-8: Klampen-Klötze ersetzt durch geschnitzte Meshy-Knie (kit_bulwark_knee_carved, module_mounts)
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

SAIL_HANG = 0.06; SAIL_DEPTH = 0.42; SAIL_ROACH = 0.16

def sail_bulge_v(v):
    if v <= 0: return 0.0
    if v <= 0.7: return (1 - math.cos(math.pi * v / 0.7)) / 2
    t = min(1.0, (v - 0.7) / 0.3)
    return 1 - 0.35 * t * t

def build_rig_preview(mb, sails, upper_deadeyes):
    """Vorschau wie im Spiel (Masten baut gmship_rig.py): Rahsegel unter den Rahen (Form aus rigClearance.ts), Wanten, Webeleinen, Stage"""
    stage = int(os.environ.get('SK_EVO', '3')); royal = stage >= 4
    billow = [1.3, 1.1, 1.0, 0.88, 0.78][max(1, min(5, stage)) - 1]
    for m, gm in zip(RIG()['masts'], LY['masts']):
        h = m['h']; D0 = m['D']
        def P(x, y, z, m=m):
            c, s_ = math.cos(m['rake']), math.sin(m['rake']); dy, dz = y - m['D'], z - m['z']
            return V(x, m['D'] + dy * c + dz * s_, m['z'] - dy * s_ + dz * c)
        yards = 3 if L > 16 else 2
        specs = []
        for k in range(yards):
            y = D0 + h * (0.3 + k * 0.24); w = LY['W'] * (1.15 - k * 0.22) if 'W' in LY else m['yards'][k]['w']
            w = m['yards'][k]['w']; sh = h * 0.235; top = y + h * 0.2 - SAIL_HANG
            specs.append((k, top, sh, w * 0.95, m['yards'][k]['z'] + m['yards'][k]['r'] * 0.7))
        if royal:
            y3 = m['yards'][3]; top = y3['y'] - SAIL_HANG; foot = m['yards'][2]['y'] + m['yards'][2]['r'] + 0.12
            specs.append((3, top, max(0.5, top - foot), y3['w'] * 0.95, y3['z'] + y3['r'] * 0.7))
        for k, top, sh, sw, z0 in specs:
            grid = []
            for i in range(11):
                u = i / 10; x = lerp(-sw / 2, sw / 2, u); cx = math.cos(math.pi * (u - 0.5))
                row = []
                for j in range(9):
                    v = j / 8
                    hh = sh * (1 - (SAIL_ROACH * cx if k >= 1 else 0))
                    zz = z0 + SAIL_DEPTH * sh * billow * cx * sail_bulge_v(v)
                    row.append(sails.v(P(x, top - v * hh, zz)))
                grid.append(row)
            for i in range(10):
                for j in range(8):
                    sails.face([grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]], [(i / 10, 1 - j / 8), ((i + 1) / 10, 1 - j / 8), ((i + 1) / 10, 1 - (j + 1) / 8), (i / 10, 1 - (j + 1) / 8)], 'sail', Z_ROPE, hint=(0, 0, 1))
        # Wanten (wie shroudPlan in mastPlan.ts)
        for sd in (1, -1):
            low = [(V(sd * gm['chanX'], gm['chanY'] + 1.09, zd), P(sd * m['hounds']['x'], m['hounds']['y'], m['hounds']['z'] + clamp((zd - m['z']) * 0.15, -0.45, 0.45))) for zd in gm['deadeyes']]
            top = [(P(sd * f['x'], f['y'], f['z']), P(sd * (m['tm']['r1'] + 0.06), m['ctY'] - 0.06, m['tm']['z'] + (f['z'] - m['z']) * 0.12)) for f in m['futtock']]
            for a, b in low + top: tube(mb, [a, b], 0.022, 4, 'wood', Z_TAR, 'rope')
            for dz in (-0.25, 0.25):
                tube(mb, [P(sd * m['ctTip']['x'], m['ctTip']['y'], m['ctTip']['z'] + dz), P(sd * (m['tg']['r0'] + 0.04), m['yards'][2]['y'] + 0.3, m['tg']['z'])], 0.015, 3, 'wood', Z_TAR, 'rope')
            for st in (low, top):
                f, l = st[0], st[-1]; span = max(f[1].y - f[0].y, 0.5); y = 0.38 * 0.8
                while y < span - 0.35:
                    t = y / span
                    tube(mb, [f[0].lerp(f[1], t), l[0].lerp(l[1], t)], 0.011, 3, 'wood', Z_TAR, 'rope'); y += 0.38
    for st in RIG()['stays']:
        a, b = V(0, st['a'][0], st['a'][1]), V(0, st['b'][0], st['b'][1])
        tube(mb, [a, a.lerp(b, 0.5) + V(0, -0.04 * (a - b).length / 10, 0), b], st['r'], 5, 'wood', Z_TAR, 'rope')
