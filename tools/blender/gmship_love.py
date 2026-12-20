# -*- coding: utf-8 -*-
# 4.9.8c-10 „Liebe im Detail“: die großen glatten Flächen an Deck aufbrechen, die beim Laufen das Bild füllen.
#   - Kajütenfront (Stirnwand unter dem Achterdeck): Sockelleiste, Pilaster mit Kapitell, Brüstungsfelder und Sohlbänke unter den
#     Fenstern, Konsolen und Schlussstein an der Tür, Kranzgesims unter der Achterdeck-Kante
#   - Stirnwand der Back: Sockel, Türrahmen mit Sturz, Pilaster, Gesims
#   - Innenseite des Schanzkleids in der Kuhl (bisher eine glatte rote Fläche): Auflanger (Spanten-Köpfe) neben jeder Pforte und dazwischen,
#     Wassergang am Fuß, Profilleiste unter dem Handlauf
# Alles im Netz `decks` (nicht gespiegelt, beide Seiten hier gebaut), nur vorhandene Zonen und Materialien (keine neuen Programme), Treppen,
# Laternen, Knie, Nagelleisten, Fallreep und Pforten bleiben frei. Wird von build_fregatte.py nach gmship_soul.py eingelesen.

LOVE_AUDIT = {'pilasters': 0, 'panels': 0, 'stanchions': 0, 'cornices': 0}

def _stair_gaps(st, pad=0.12):
    return [(sx - st['stairW'] / 2 - pad, sx + st['stairW'] / 2 + pad) for sx in st['stairX']]

def _lamp_gaps():
    """x-Bereiche der beiden Türlaternen an der Kajütenfront (gleiche Rechnung wie wall_points)"""
    wins = cabin_windows()
    xw = (wins[0][0] + wins[0][1]) / 2 if wins else LY['quarter']['doorHalf'] + 0.35
    return [(-xw - 0.36, -xw + 0.36), (xw - 0.36, xw + 0.36)], xw

def _pilaster(mb, x, y0, y1, z, sz, w=0.16, d=0.05):
    """Pilaster an einer Querwand (sz = +1: Wand zeigt nach vorn, −1 nach achtern): Basis, Schaft, zwei Lisenen, vergoldetes Kapitell"""
    zf = z + sz * d / 2
    box(mb, V(x, y0 + 0.07, z + sz * (d / 2 + 0.012)), w / 2 + 0.025, 0.07, d / 2 + 0.012, 'wood', Z_BLACK, 'plain', grain=0)
    beam(mb, V(x, y0 + 0.14, zf), V(x, y1 - 0.12, zf), w, d, 'wood', Z_VARNISH, 'panel', up=(0, 0, sz))
    for e in (-1, 1):
        beam(mb, V(x + e * w * 0.27, y0 + 0.2, z + sz * (d + 0.008)), V(x + e * w * 0.27, y1 - 0.18, z + sz * (d + 0.008)), 0.022, 0.016,
             'wood', Z_BLACK, 'plain', up=(0, 0, sz))
    box(mb, V(x, y1 - 0.07, z + sz * (d / 2 + 0.018)), w / 2 + 0.03, 0.06, d / 2 + 0.018, 'gold', Z_GOLD, 'carve', grain=0)
    LOVE_AUDIT['pilasters'] += 1

def _frame(mb, x0, x1, y0, y1, z, sz, r=0.018, zone=None):
    """Erhabener Füllungsrahmen (vier Stäbe) auf einer Querwand"""
    zone = Z_VARNISH if zone is None else zone
    zz = z + sz * 0.02
    pts = [V(x0, y0, zz), V(x1, y0, zz), V(x1, y1, zz), V(x0, y1, zz), V(x0, y0, zz)]
    tube(mb, pts, r, 6, 'wood', zone, 'plain')
    LOVE_AUDIT['panels'] += 1

def _cornice(mb, xs, y, z, sz):
    """Kranzgesims: lackierter Wulst, darunter dunkle Kehle, je Abschnitt in xs"""
    for x0, x1 in xs:
        if x1 - x0 < 0.25: continue
        tube(mb, [V(x0, y, z + sz * 0.04), V(x1, y, z + sz * 0.04)], 0.045, 8, 'wood', Z_VARNISH, 'plain', caps=True)
        tube(mb, [V(x0 + 0.02, y - 0.075, z + sz * 0.025), V(x1 - 0.02, y - 0.075, z + sz * 0.025)], 0.028, 6, 'wood', Z_BLACK, 'plain', caps=True)
        LOVE_AUDIT['cornices'] += 1

def build_cabin_front_love(mb):
    """Kajütenfront bei QZ1 (Wand zeigt nach vorn, +z)"""
    q = LY['quarter']; dh = q['doorHalf']
    z = QZ1
    xo = bw_main(z) - 0.12
    bad = _stair_gaps(q)
    lamps, xw = _lamp_gaps()
    wins = cabin_windows()
    top = QTOPY - 0.32
    # Sockelleiste (frei von Tür und Treppen)
    for x0, x1 in free_ranges(-xo, xo, bad + [(-dh - 0.2, dh + 0.2)]):
        if x1 - x0 >= 0.25:
            beam(mb, V(x0, D + 0.07, z + 0.03), V(x1, D + 0.07, z + 0.03), 0.14, 0.06, 'wood', Z_BLACK, 'plain', up=(0, 0, 1))
    # Pilaster: neben den Fensterachsen außen und am Wandende; nie in Treppen, Laternen, Fenstern
    cand = []
    for a, b in wins: cand += [b + 0.2]
    cand.append(xo - 0.12)
    keep = []
    for x in sorted(set(round(c, 3) for c in cand)):
        if x > xo - 0.05: continue
        hits = lambda xx: any(lo - 0.1 < xx < hi + 0.1 for lo, hi in bad + lamps) or any(a - 0.12 < xx < b + 0.12 for a, b in wins)
        if hits(x) or hits(-x): continue
        if keep and x - keep[-1] < 0.6: continue
        keep.append(x)
    for x in keep:
        for sd in (1, -1):
            _pilaster(mb, sd * x, D, top, z, 1)
    # Brüstungsfelder und Sohlbänke unter den Fenstern
    for a, b in wins:
        for sd in (1, -1):
            x0, x1 = sorted((sd * a, sd * b))
            if any(lo < x1 and x0 < hi for lo, hi in bad): continue
            _frame(mb, x0 + 0.03, x1 - 0.03, D + 0.32, D + 0.92, z, 1)
            box(mb, V((x0 + x1) / 2, D + 1.07, z + 0.055), (x1 - x0) / 2 + 0.07, 0.03, 0.055, 'wood', Z_VARNISH, 'plain', grain=0)
    # Tür: Konsolen unter dem Gesims, Schlussstein
    yg = min(D + 2.32, QTOPY - 0.4)
    for sd in (1, -1):
        box(mb, V(sd * (dh + 0.1), yg - 0.13, z + 0.07), 0.05, 0.08, 0.06, 'gold', Z_GOLD, 'carve', grain=1)
    box(mb, V(0, D + 2.27 if D + 2.27 < yg - 0.08 else yg - 0.11, z + 0.065), 0.07, 0.07, 0.05, 'gold', Z_GOLD, 'carve', grain=1)
    # Kranzgesims unter der Achterdeck-Kante (um Treppen herum, über den Laternen nur, wenn Platz ist)
    yc = top - 0.05
    lamp_top = (D + 2.05 + QTOPY - 0.32) / 2 + 0.02
    if lamp_top - WALL['hy1'] < D + 2.06: lamp_top = D + 2.06 + WALL['hy1']
    lamp_top += WALL['top']
    gaps = bad + ([] if yc - 0.12 > lamp_top else lamps)
    _cornice(mb, free_ranges(-xo - 0.05, xo + 0.05, gaps), yc, z, 1)

def build_fore_wall_love(mb):
    """Stirnwand der Back bei FZ0 (Wand zeigt nach achtern, −z)"""
    f = LY['fore']
    z = FZ0
    xb = bw_main(z) - 0.12
    dhh = min(1.32, FTOPY - D - 0.14)
    bad = _stair_gaps(f)
    # Sockel
    for x0, x1 in free_ranges(-xb, xb, bad + [(-0.6, 0.6)]):
        if x1 - x0 >= 0.25:
            beam(mb, V(x0, D + 0.07, z - 0.03), V(x1, D + 0.07, z - 0.03), 0.14, 0.06, 'wood', Z_BLACK, 'plain', up=(0, 0, -1))
    # Türrahmen (Pfosten und Sturz, Sturz mit Goldkante)
    for sd in (1, -1):
        beam(mb, V(sd * 0.52, D, z - 0.035), V(sd * 0.52, D + dhh + 0.05, z - 0.035), 0.12, 0.07, 'wood', Z_VARNISH, 'plain', up=(0, 0, -1))
    box(mb, V(0, D + dhh + 0.1, z - 0.04), 0.66, 0.06, 0.04, 'wood', Z_VARNISH, 'plain', grain=0)
    box(mb, V(0, D + dhh + 0.17, z - 0.05), 0.6, 0.018, 0.05, 'gold', Z_GOLD, 'carve', grain=0)
    # Pilaster zwischen Tür und Treppen bzw. Bordwand, Füllungen dazwischen
    top = FTOPY - 0.13
    cand = [0.95, xb - 0.12]
    keep = []
    for x in cand:
        if x > xb - 0.05 or x < 0.75: continue
        if any(lo - 0.1 < x < hi + 0.1 for lo, hi in bad) or any(lo - 0.1 < -x < hi + 0.1 for lo, hi in bad): continue
        if keep and x - keep[-1] < 0.6: continue
        keep.append(x)
    for x in keep:
        for sd in (1, -1):
            _pilaster(mb, sd * x, D, top, z, -1, w=0.14)
    if top - D > 1.0:
        for x0, x1 in free_ranges(0.7, xb - 0.05, bad + [(x - 0.12, x + 0.12) for x in keep] + [(-x - 0.12, -x + 0.12) for x in keep]):
            if x1 - x0 < 0.45: continue
            for sd in (1, -1):
                a, b = sorted((sd * (x0 + 0.08), sd * (x1 - 0.08)))
                _frame(mb, a, b, D + 0.3, min(top - 0.2, D + 1.05), z, -1)
    _cornice(mb, free_ranges(-xb - 0.05, xb + 0.05, bad), top - 0.03, z, -1)

def build_bulwark_love(mb):
    """Innenseite des Schanzkleids in der Kuhl: Auflanger, Wassergang, Profilleiste"""
    w0, w1 = QZ1 + 0.25, FZ0 - 0.25
    e = LY['entry']
    gate = (e['z'] - e['half'] - 0.18, e['z'] + e['half'] + 0.18)
    ports = [p['z'] for p in LY['ports'] if w0 < p['z'] < w1]
    knees = cleat_spots()
    pins = pin_rail_ranges()
    def ok(z):
        if not (w0 + 0.1 <= z <= w1 - 0.1): return False
        if gate[0] < z < gate[1]: return False
        if any(abs(z - k) < 0.3 for k in knees): return False
        if any(a - 0.12 < z < b + 0.12 for a, b in pins): return False
        if any(abs(z - p) < PW / 2 + 0.06 for p in ports): return False
        return True
    zs = []
    for p in ports:
        zs += [p - PW / 2 - 0.1, p + PW / 2 + 0.1]
    zs = sorted(z for z in zs if ok(z))
    # Lücken über 1,4 m füllen
    fill = []
    edges = [w0] + zs + [w1]
    for a, b in zip(edges, edges[1:]):
        n = int((b - a) / 1.2)
        for k in range(1, n + 1):
            z = a + (b - a) * k / (n + 1)
            if ok(z): fill.append(z)
    stn = sorted(zs + fill)
    for z in stn:
        t = t_of(z)
        y1 = rail_y(t) - 0.05
        for sd in (1, -1):
            p0 = in_pt(t, D + 0.08, 'w'); p1 = in_pt(t, y1, 'w')
            a = V(sd * (p0.x - 0.035), p0.y, p0.z); b = V(sd * (p1.x - 0.035), p1.y, p1.z)
            beam(mb, a, b, 0.11, 0.07, 'wood', Z_VARNISH, 'plain', up=(sd, 0, 0))
            box(mb, V(sd * (p1.x - 0.04), y1 + 0.005, p1.z), 0.045, 0.02, 0.07, 'wood', Z_BLACK, 'plain', grain=2)
            LOVE_AUDIT['stanchions'] += 1
    # Wassergang (Fuß) und Profilleiste unter dem Handlauf, in Abschnitten um das Fallreep
    for r0, r1 in free_ranges(w0, w1, [gate]):
        if r1 - r0 < 0.4: continue
        zz = spaced(r0, r1, 0.8)
        for sd in (1, -1):
            foot = []; cap = []
            for z in zz:
                t = t_of(z); p = in_pt(t, D + 0.05, 'w'); c = in_pt(t, rail_y(t) - 0.11, 'w')
                foot.append(V(sd * (p.x - 0.05), p.y, p.z)); cap.append(V(sd * (c.x - 0.015), c.y, c.z))
            tube(mb, foot, 0.055, 6, 'wood', Z_TAR, 'plain', caps=True)
            tube(mb, cap, 0.022, 6, 'wood', Z_BLACK, 'plain', caps=True)
