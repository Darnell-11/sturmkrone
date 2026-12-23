# Insel-Kit 6.0 – Hilfen für Häuser: Dächer, Fachwerk, Schornstein, Gauben, Körper aus Umrissen
from kitlib import *
from parts import *

PUTZ_W = (0.80, 0.77, 0.68)        # Kalkweiß
SAND = (0.78, 0.66, 0.45)
OCKER = (0.74, 0.56, 0.33)
TEER = (0.115, 0.080, 0.058)       # geteertes Holz
STROH = (0.50, 0.37, 0.17)


def rect(x0, x1, z0, z1): return [(x0, z1), (x1, z1), (x1, z0), (x0, z0)]          # Umlauf: vorn, rechts, hinten, links


def _senk(a, b, n1, n2, r, lift, off):
    """wie weit die Schenkel eines First-/Gratziegels nach unten reichen müssen, bis sie in beiden Dachflächen stecken"""
    d = (Vector(b) - Vector(a)).normalized(); X = d.cross(Vector((0, 1, 0))).normalized(); U = X.cross(d).normalized(); m = 0.0
    for n in (n1, n2):
        n = Vector(n).normalized(); q = max(0.15, n.dot(U)); m = max(m, (r * 1.04 * abs(n.dot(X)) - lift * 0.55) / q + off)
    return m + 0.012


def poly_dach(k, role, path, ye, a, b, rows, nu, key, tint=None, under=('holz', DARK), lift=0.06, thick=0.12, capr=0.12, capstep=0.6, eave=0.5, sag=0.02, ends=None):
    """Walm- oder Zeltdach über einem konvexen Grundriss (Traufkante path): First a → b (gleich = Spitze). ends[i] = 'a'|'b'|'ab' je Kante"""
    n = len(path); a, b = tuple(a), tuple(b); fl = lambda p: a if p[0] < (a[0] + b[0]) / 2 else b
    oben = lambda i: {'a': (a, a), 'b': (b, b), 'ab': (a, b), 'ba': (b, a)}.get((ends or {}).get(i), (fl(path[i]), fl(path[(i + 1) % n])))
    def nrm(i):
        p, q = path[i], path[(i + 1) % n]; D, C = oben(i); A, B = Vector((p[0], ye, p[1])), Vector((q[0], ye, q[1])); m = (B - A).cross((Vector(D) + Vector(C)) / 2 - A).normalized(); return m if m.y > 0 else -m
    N = [nrm(i) for i in range(n)]; fr = [i for i in range(n) if oben(i)[0] != oben(i)[1]]
    for i in range(n):
        p, q = path[i], path[(i + 1) % n]; D, C = oben(i)
        L = math.hypot(q[0] - p[0], q[1] - p[1]); m = max(2, int(round(L / nu)))
        A, B = (p[0], ye, p[1]), (q[0], ye, q[1]); k.slope(role, A, B, C, D, rows, m, lift, 0.5, sag, tint, f'{key}{i}', under, thick)
        t = ((C[0] + D[0]) / 2 - (A[0] + B[0]) / 2, (C[1] + D[1]) / 2 - ye, (C[2] + D[2]) / 2 - (A[2] + B[2]) / 2)
        if eave: k.eave_tiles(role, A, B, (-t[0], -t[1], -t[2]), eave, 0.115, 0.28, tint, f'{key}t{i}')
        ga, gb = (p[0], ye + lift, p[1]), (D[0], D[1] + 0.04, D[2]); k.caps(role, ga, gb, capr, capstep, tint, key=f'{key}g{i}', seg=3, drop=_senk(ga, gb, N[i - 1], N[i], capr, lift, 0.05))
    if a != b: k.caps(role, (a[0], a[1] + 0.05, a[2]), (b[0], b[1] + 0.05, b[2]), capr * 1.15, capstep, tint, key=key + 'f', seg=3, sag=sag, drop=_senk(a, b, N[fr[0]], N[fr[-1]], capr * 1.15, lift, 0.05) if fr else None)


def ortgang(k, x, s, zc, dz, ye, yr, up=0.09, hh=0.30, t=0.08, tint=DARK, role='holz'):
    """Windbretter am Giebel (Ebene x, nach s zeigend), oben auf Gehrung"""
    for g in (1, -1):
        a, b = (zc + g * dz, ye), (zc, yr); xo, xi = x + s * t, x
        P = lambda X, p, o: (X, p[1] + o, p[0])
        k.f(role, [P(xo, a, up), P(xo, b, up), P(xo, b, up - hh), P(xo, a, up - hh)], None, tint, (s, 0, 0), k.L == 2)
        if k.L == 2: continue
        k.f(role, [P(xi, a, up), P(xi, b, up), P(xi, b, up - hh), P(xi, a, up - hh)], None, mul(tint, 0.7), (-s, 0, 0))
        k.f(role, [P(xo, a, up - hh), P(xo, b, up - hh), P(xi, b, up - hh), P(xi, a, up - hh)], None, mul(tint, 0.7), (0, -1, 0))
        k.f(role, [P(xo, a, up), P(xo, b, up), P(xi, b, up), P(xi, a, up)], None, tint, (0, 1, 0))
        k.f(role, [P(xo, a, up), P(xi, a, up), P(xi, a, up - hh), P(xo, a, up - hh)], None, tint, (0, 0, g))


def satteldach(k, role, x0, x1, zc, dz, ye, yr, rows, nu, key, tint=None, under=('holz', DARK), lift=0.06, thick=0.12, barge=DARK, capr=0.13, capstep=0.5, eave=0.0, sag=0.04, sides=(1, 1), hh=0.30, back=None):
    """Satteldach, First entlang X; back = andere Traufe hinten (z-Abstand, Höhe)"""
    db, yb = back or (dz, ye); m = max(2, int(round((x1 - x0) / nu)))
    A, B, C, D = (x0, ye, zc + dz), (x1, ye, zc + dz), (x1, yr, zc), (x0, yr, zc); E, F = (x1, yb, zc - db), (x0, yb, zc - db)
    ol, or_ = ('L', 'R') if barge else ('l', 'r')      # mit Windbrett nur die Traufecke schließen
    k.slope(role, A, B, C, D, rows, m, lift, 0.5, sag, tint, key + 'v', under, thick, ol + or_, True); k.slope(role, E, F, D, C, rows, m, lift, 0.5, sag, tint, key + 'h', under, thick, ('L' if barge else 'l') + ('R' if barge else 'r'), True)
    if eave: k.eave_tiles(role, A, B, (0, ye - yr, dz), eave, 0.115, 0.28, tint, key + 'e'); k.eave_tiles(role, E, F, (0, yb - yr, -db), eave, 0.115, 0.28, tint, key + 'f')
    k.caps(role, (x0 - 0.02, yr + 0.05, zc), (x1 + 0.02, yr + 0.05, zc), capr, capstep, tint, key=key + 'k', seg=3, sag=sag, drop=_senk((x0, yr, zc), (x1, yr, zc), (0, dz, yr - ye), (0, db, yr - yb), capr, lift, 0.05))
    for i, (x, s) in enumerate(((x0, -1), (x1, 1))):
        if barge and sides[i]:
            if back: _ort(k, x, s, zc, dz, ye, yr, 1, hh, barge); _ort(k, x, s, zc, db, yb, yr, -1, hh, barge)
            else: ortgang(k, x, s, zc, dz, ye, yr, hh=hh, tint=barge)


def _ort(k, x, s, zc, dz, ye, yr, g, hh, tint, up=0.09, t=0.08):
    a, b = (zc + g * dz, ye), (zc, yr); xo, xi = x + s * t, x; P = lambda X, p, o: (X, p[1] + o, p[0])
    k.f('holz', [P(xo, a, up), P(xo, b, up), P(xo, b, up - hh), P(xo, a, up - hh)], None, tint, (s, 0, 0), k.L == 2)
    if k.L == 2: return
    k.f('holz', [P(xi, a, up), P(xi, b, up), P(xi, b, up - hh), P(xi, a, up - hh)], None, mul(tint, 0.7), (-s, 0, 0)); k.f('holz', [P(xo, a, up - hh), P(xo, b, up - hh), P(xi, b, up - hh), P(xi, a, up - hh)], None, mul(tint, 0.7), (0, -1, 0))
    k.f('holz', [P(xo, a, up), P(xo, b, up), P(xi, b, up), P(xi, a, up)], None, tint, (0, 1, 0)); k.f('holz', [P(xo, a, up), P(xi, a, up), P(xi, a, up - hh), P(xo, a, up - hh)], None, tint, (0, 0, g))


def sparren(k, x0, x1, z, y, s, step=0.62, ln=0.5, w=0.11, hh=0.14, tint=DARK, slope=0.5):
    """Sparrenköpfe unter der Traufe (Traufe entlang X bei z, nach s = ±1 zeigend)"""
    if k.L: return
    n = max(2, int((x1 - x0) / step))
    for i in range(n + 1):
        x = lerp(x0, x1, i / n); k.beam('holz', (x, y, z - s * 0.06), (x, y + slope * ln, z - s * (ln + 0.06)), w, hh, 0, mul(tint, 1 + hs('sp', i) * 0.15), '+y')


def holm(k, S, u0, v0, u1, v1, b=0.17, out=0.055, tint=DARK, ends=False):
    """Fachwerkbalken auf der Wand S"""
    l = math.hypot(u1 - u0, v1 - v0)
    with k.on(S, (u0 + u1) / 2, (v0 + v1) / 2):
        with k.at(rz=math.atan2(v1 - v0, u1 - u0)): k.ashlar('holz', 0, 0, l, b, out * (1 + 0.25 * hs(k.id, round(u0, 2), round(v0, 2), round(u1, 2))), 0, mul(tint, 1 + 0.16 * hs(k.id, 'ho', round(u0, 2), round(v0, 2))), -0.02, sides='' if k.L == 2 else 'lrtb' if ends else 'tb')


def fachwerk(k, S, v0, v1, posts, rails=(), braces=(), b=0.17, tint=DARK, sill=True, L=None):
    L = L or S.L; e = 0.02
    if sill: holm(k, S, 0, v0 + b / 2, L, v0 + b / 2, b * 1.15, 0.075, tint); holm(k, S, 0, v1 - b / 2, L, v1 - b / 2, b * 1.1, 0.07, tint)
    for u in posts: holm(k, S, u, v0 + b, u, v1 - b, b, 0.06, tint)
    for u0, u1, v in rails: holm(k, S, u0, v, u1, v, b * 0.9, 0.05, tint)
    for u0, a, u1, c in braces: holm(k, S, u0, a, u1, c, b * 0.85, 0.045, tint)


def schornstein(k, x, z, y0, y1, w=0.8, d=0.7, role='stein', tint=None, pots=2, cap='koralle'):
    k.box(role, x, (y0 + y1) / 2, z, w, y1 - y0, d, 0.03 if k.L == 0 else 0, tint, '-y')
    if k.L == 2: return
    k.box(cap, x, y1 - 0.42, z, w + 0.10, 0.10, d + 0.10, 0); k.box(cap, x, y1 + 0.05, z, w + 0.18, 0.13, d + 0.18, 0.03 if k.L == 0 else 0)
    for i in range(pots if k.L == 0 else 0):
        o = (i - (pots - 1) / 2) * 0.36; k.lathe('terrakotta', [(0.13, y1 + 0.10), (0.10, y1 + 0.40), (0.135, y1 + 0.44), (0.135, y1 + 0.50), (0.09, y1 + 0.50), (0.09, y1 + 0.42)], 7, x + o, z, hard=40); k.lathe('tuch', [(0.09, y1 + 0.43), (0, y1 + 0.43)], 7, x + o, z, tint=(0.02, 0.02, 0.02))


def scheibe(k, role, poly, z0, z1, tint=None, back=True, rim=True, skip=(), dark=0.85):
    """Vieleck (örtlich x, y; Umlauf gegen den Uhrzeiger) als Platte von z0 (hinten) bis z1 (vorn)"""
    if sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(poly, poly[1:] + poly[:1])) < 0: poly = poly[::-1]; skip = {(len(poly) - 2 - i) % len(poly) for i in skip}      # andersherum geliefert: sonst zeigt der Rand nach innen
    k.f(role, [(x, y, z1) for x, y in poly], None, tint, (0, 0, 1))
    if back: k.f(role, [(x, y, z0) for x, y in poly], None, tint, (0, 0, -1))
    if rim:
        n = len(poly); c = mul(tint or TINT[role], dark)
        for i in range(n):
            if i in skip: continue
            a, b = poly[i], poly[(i + 1) % n]; k.f(role, [(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], None, c, (b[1] - a[1], a[0] - b[0], 0))


def gaube(k, x, zf, y0, w, hh, rh, zr, role, o_kind='rect', wall=PUTZ_W, tint=None, key='g', shut=None, timber=DARK, lit=True, over=0.22):
    """Dachgaube nach +Z: Stirn bei zf, Unterkante y0, Dach läuft bis zr zurück"""
    S = Plane(x, zf, 0, 1); a = w / 2; o = dict(kind=o_kind, u=0, v=y0 + 0.22, w=w * 0.52, h=hh - 0.38, depth=0.16, pane='licht' if lit else 'glas', n=4)
    k.wall('putz', S, [(-a, y0), (a, y0), (a, y0 + hh), (0, y0 + hh + rh), (-a, y0 + hh)], [o], (), (), wall)
    for s in (-1, 1): k.f('putz', [(x + s * a, y0, zf), (x + s * a, y0 + hh, zf), (x + s * a, y0 + hh, zr), (x + s * a, y0, zr)], None, mul(wall, 0.92), (s, 0, 0))
    if k.L < 2:
        window_dec(k, S, o, surround=None, sill=False, bars=(1, 1), tag=key, plain=True)
        for s in (-1, 1): holm(k, S, s * (a - 0.07), y0, s * (a - 0.07), y0 + hh, 0.15, 0.05, timber)
        holm(k, S, -a, y0 + hh, a, y0 + hh, 0.14, 0.06, timber); holm(k, S, -a, y0 + 0.08, a, y0 + 0.08, 0.16, 0.07, timber)
    with k.at(x, 0, 0, ry=-PI / 2): satteldach(k, role, zr, zf + over, 0, a + 0.2, y0 + hh - 0.2 * rh / a, y0 + hh + rh + 0.06, 4, 0.55, key, tint, ('holz', mul(timber, 0.7)), 0.05, 0.06, timber, 0.10, 0.45, 0, 0, (0, 1), 0.2)


def blumenkasten(k, S, u, v, w, tag=''):
    if k.L: return
    with k.on(S, u, v):
        k.box('holz', 0, 0, 0.16, w, 0.2, 0.22, 0, mul(TINT['holz'], 0.8), '-z')
        for i in range(int(w / 0.13)):
            x = -w / 2 + 0.07 + i * 0.13; t = h(tag, i); c = (0.10, 0.20, 0.05) if t < 0.55 else (0.55, 0.07, 0.10) if t < 0.8 else (0.60, 0.40, 0.08)
            with k.at(x, 0.14 + 0.05 * h(tag, i, 'y'), 0.17 + 0.05 * hs(tag, i, 'z'), ry=t * 6): k.lathe('tuch', [(0.0, -0.05), (0.085, 0.0), (0.05, 0.08), (0, 0.1)], 4, tint=c, hard=80)


def ranke(k, S, u, v0, v1, w, tag='', n=150, gitter=0.0, wurzel=-0.15):
    """Kletterpflanze an einer Wand: verzweigter Stamm, geknickte Blätter in drei Grüntönen; gitter > 0 = Holzspalier dieser Breite darunter"""
    import random
    hh = v1 - v0; m = (n, n // 3, n // 9)[k.L]; gr = (1.15, 1.9, 3.3)[k.L]; R = random.Random(int(h(tag, 'ranke') * 1e9)).random      # crc32 je Buchstabe hängt zusammen: eigene Zufallsfolge
    with k.on(S, u, v0):
        if gitter and k.L < 2:
            for i in range(5 if k.L == 0 else 3): x = -gitter / 2 + gitter * i / (4 if k.L == 0 else 2); u0 = min(0.0, wurzel + 0.15); k.box('holz', x, (hh * 0.94 + u0) / 2, 0.05, 0.045, hh * 0.94 - u0, 0.03, 0, mul(TINT['holz'], 1.1), '-z')
            for i in range(int(hh / 0.45) if k.L == 0 else 3): y = 0.25 + i * (0.45 if k.L == 0 else hh / 3.2); k.box('holz', 0, y, 0.075, gitter + 0.12, 0.04, 0.03, 0, mul(TINT['holz'], 1.2), '-z')
        if k.L == 0:
            k.tube('holz', [(0.02, wurzel, 0.10), (0.05, hh * 0.2, 0.08), (-0.06, hh * 0.45, 0.09), (0.04, hh * 0.72, 0.07)], [0.05, 0.042, 0.03, 0.016], 5, mul(TINT['holz'], 0.75))
            for i, s in enumerate((-1, 1, -1, 1)): y = hh * (0.18 + 0.15 * i); k.tube('holz', [(0.0, y, 0.09), (s * w * 0.2, y + hh * 0.09, 0.08), (s * w * 0.42, y + hh * 0.13, 0.07)], [0.026, 0.018, 0.010], 4, mul(TINT['holz'], 0.75))
        for i in range(m):
            t = R() ** 0.8; b = w / 2 * (0.34 + 0.66 * math.sin(PI * min(1.0, 0.12 + t * 0.86))) * (0.72 + 0.28 * math.sin(t * 17 + n)); q0 = R() * 2 - 1; x = b * q0 * (0.6 + 0.4 * abs(q0)) + 0.12 * math.sin(t * 6); y = hh * t; z = 0.07 + 0.12 * R() * (1.2 - abs(x) / (w / 2 + 0.2)); r = (0.085 + 0.075 * R()) * gr
            a = -PI / 2 + 1.1 * (R() * 2 - 1); ax, ay = math.cos(a), math.sin(a); bx, by = -ay, ax; q = 0.45 * r * (0.4 + R()); g = R(); c = (0.075, 0.150, 0.040) if g < 0.4 else (0.105, 0.200, 0.050) if g < 0.8 else (0.150, 0.215, 0.060); c = mul(c, 0.8 + 0.5 * t)
            A, B, C, D = (x - ax * r * 0.7, y - ay * r * 0.7, z), (x + bx * r * 0.62, y + by * r * 0.62, z + q), (x + ax * r, y + ay * r, z + 0.3 * q), (x - bx * r * 0.62, y - by * r * 0.62, z + q)
            k.f('tuch', [A, C, B], None, c, (bx * -0.5, by * -0.5 + 0.35, 1)); k.f('tuch', [A, D, C], None, mul(c, 0.86), (bx * 0.5, by * 0.5 + 0.35, 1))


def eimer(k, x, y, z, r=0.16):
    if k.L: return
    k.lathe('holz', [(r * 0.75, y), (r, y + 0.3), (r * 0.86, y + 0.3), (r * 0.7, y + 0.06), (0, y + 0.06)], 8, x, z, tint=mul(TINT['holz'], 0.9), hard=30); k.lathe('tuch', [(r * 0.94, y + 0.2), (r * 0.98, y + 0.24)], 8, x, z, tint=IRON)
