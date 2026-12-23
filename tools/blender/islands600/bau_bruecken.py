# Insel-Kit 6.0 – BAU, Welle 6: Brücken-Module entlang +Z (z = 0 … L), nahtlos aneinanderreihbar, Fahrbahn auf y = 0,115
from kitlib import *
from parts import *
from hausbau import *
from bau_lager import stamm, ROH, ALT

FB = 0.115                         # Oberkante der Fahrbahn
TIEF = -9.0


def stein(k, role, poly, m, out, db, df, g, tint, offen=()):
    """gefaster Stein: konvexes Vieleck poly (u, v) auf der Fläche m(u, v, tiefe); Fuß in Tiefe db, Stirn in Tiefe df um g eingerückt.
    offen = Kanten ohne Fase und ohne Flanke (am Modulende läuft der Stein weiter)"""
    n = len(poly); ar = sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n)); s = 1 if ar > 0 else -1; E = []
    for i in range(n):
        (x0, y0), (x1, y1) = poly[i], poly[(i + 1) % n]; l = math.hypot(x1 - x0, y1 - y0); nx, ny = -(y1 - y0) / l * s, (x1 - x0) / l * s; w = 0.0 if i in offen else g; E.append((nx, ny, nx * x0 + ny * y0 + w))
    ins = []
    for i in range(n):
        a, b = E[i - 1], E[i]; q = a[0] * b[1] - a[1] * b[0]; ins.append(((a[2] * b[1] - a[1] * b[2]) / q, (a[0] * b[2] - a[2] * b[0]) / q) if abs(q) > 1e-3 else (poly[i][0] + b[0] * g, poly[i][1] + b[1] * g))
    k.f(role, [m(u, v, df) for u, v in ins], None, tint, out); O = Vector(out)
    for i in range(n):
        if i in offen or db == df: continue
        j = (i + 1) % n; a, b = Vector(m(*poly[i], db)), Vector(m(*poly[j], db)); d = a - Vector(m(*ins[i], db)) + b - Vector(m(*ins[j], db)); k.f(role, [a, b, m(*ins[j], df), m(*ins[i], df)], None, mul(tint, 0.9), d * 0.5 / max(g, 1e-4) + O)


def zug(k, role, path, prof, tint, seg=None):
    """Profil um den halben Pfeiler: path [(x, z)], erster und letzter Punkt liegen auf dem Modulende – dort wandert der Versatz nur in x, die Stirn bleibt bündig.
    seg(i, s) = Farbfaktor je Wegstück und Profilstück"""
    n = len(path); D = []
    for a, b in zip(path, path[1:]): l = math.hypot(b[0] - a[0], b[1] - a[1]); D.append((-(b[1] - a[1]) / l, (b[0] - a[0]) / l))
    O = [(1 / D[0][0], 0)]
    for a, b in zip(D, D[1:]): x, y = a[0] + b[0], a[1] + b[1]; q = 2 / (x * x + y * y); O.append((x * q, y * q))
    O.append((1 / D[-1][0], 0)); P = lambda i, s: (path[i][0] + O[i][0] * prof[s][0], prof[s][1], path[i][1] + O[i][1] * prof[s][0])
    for i in range(n - 1):
        for s in range(len(prof) - 1): dy, do = prof[s + 1][1] - prof[s][1], prof[s + 1][0] - prof[s][0]; k.f(role, [P(i, s), P(i + 1, s), P(i + 1, s + 1), P(i, s + 1)], None, mul(tint, seg(i, s)) if seg else tint, (D[i][0] * dy, -do, D[i][1] * dy))


def bogen(k, X, nx, rows):
    """Steinbrücke: Fahrbahn, Brüstungen, Rundbogen mit Keilsteinen, zwei halbe Pfeiler mit Eisbrecher"""
    L, zp, R, zc = 6.0, 0.70, 2.30, 3.0; ys = -2.96; Re = R + 0.42; xw = X - 0.14; yT = -0.18; ST = TINT['stein']; KO = TINT['koralle']; id = 'br'
    k.kachel = L; k.boden = TIEF - 0.02; k.aoR = 2.4; k.grime = 0.5; k.moss = 0.45; A = lambda t, r: (zc - r * math.cos(t), ys + r * math.sin(t))
    ue = lambda a, b, n: [lerp(a, b, i / n) for i in range(n + 1)]
    # ---- Fahrbahn: Pflaster im Verband, Oberkante höchstens 0,115
    xi = X - 0.42; unten = 0.075 if k.L == 0 else FB
    if k.L == 2: k.f('stein', [(-xi, FB, 0), (xi, FB, 0), (xi, FB, L), (-xi, FB, L)], None, ST, (0, 1, 0))
    else:
        k.f('stein', [(-xi, unten, 0), (xi, unten, 0), (xi, unten, L), (-xi, unten, L)], None, mul(ST, 0.42), (0, 1, 0)) if k.L == 0 else None; nr, nn = (rows, nx) if k.L == 0 else (rows // 2, max(2, nx // 3)); zs = ue(0, L, nr)
        for j in range(nr):
            b = 2 * xi / nn; e = [-xi] + [-xi + b * (i + (0.5 if j % 2 else 0) + 0.16 * hs(id, 'p', nx, j, i) * (k.L == 0)) for i in range(0 if j % 2 else 1, nn)] + [xi]
            for i in range(len(e) - 1):
                c = mul(ST, 1.04 + 0.20 * hs(id, 'c', nx, j, i, k.L)); t = [0.013 * h(id, 'y', nx, j, i, q) * (k.L == 0) for q in range(4)]; g = 0.007 if k.L == 0 else 0; z0, z1 = zs[j] + g, zs[j + 1] - g; x0, x1 = e[i] + g, e[i + 1] - g
                if k.L: k.f('stein', [(x0, FB, z0), (x1, FB, z0), (x1, FB, z1), (x0, FB, z1)], None, c, (0, 1, 0)); continue
                hoch = lambda u, v, d: (u, d - (lerp(lerp(t[0], t[1], (u - x0) / (x1 - x0)), lerp(t[3], t[2], (u - x0) / (x1 - x0)), (v - z0) / (z1 - z0)) if d > 0.09 else 0), v); stein(k, 'stein', [(x0, z0), (x1, z0), (x1, z1), (x0, z1)], hoch, (0, 1, 0), unten, FB, 0.022, c)
    # ---- Bogenleibung
    nb = (11, 11, 7)[k.L]; T = ue(0, PI, nb); mx = (3 if X < 3 else 4, 1, 1)[k.L]; xl = xw + (0.0, 0.05, 0.035)[k.L]; xs = ue(-xl, xl, mx)
    for i in range(nb):
        (z0, y0), (z1, y1) = A(T[i], R), A(T[i + 1], R); tm = (T[i] + T[i + 1]) / 2
        for q in range(mx): k.f('stein', [(xs[q], y0, z0), (xs[q + 1], y0, z0), (xs[q + 1], y1, z1), (xs[q], y1, z1)], None, mul(ST, 0.86 + 0.14 * hs(id, 'l', nx, i, q) * (k.L < 2)), (0, -math.sin(tm), math.cos(tm)))
    for sx in (-1, 1):
        o = (sx, 0, 0); F = lambda u, v, d: (sx * (xw + d), v, u); hinten = 0.0 if k.L == 0 else 0.035
        # Wand hinter den Steinen
        k.f('stein', [F(0, ys, hinten), F(0, yT, hinten), F(L, yT, hinten), F(L, ys, hinten)] + [F(*A(t, R), hinten) for t in T[::-1]], None, mul(ST, 0.55 if k.L == 0 else 0.94), o)
        # Zwickel: Quaderlagen bis an die Keilsteine
        if k.L == 0:
            nl = 6; Y = ue(ys, yT, nl); ze = lambda y: zc - math.sqrt(max(0.0, Re * Re - (y - ys) ** 2)); u0 = 0.42
            for j in range(nl):
                y0, y1 = Y[j], Y[j + 1]; a, b = ze(y0), ze(y1); sp = 0.35 + 0.3 * (j % 2)
                for hh in (0, 1):
                    M = (lambda u: u) if hh == 0 else (lambda u: L - u); cu = [u0] + ([lerp(u0, a, sp)] if a - u0 > 0.9 else [])
                    for i, u in enumerate(cu):
                        w = cu[i + 1] if i + 1 < len(cu) else None; p = [(u, y0), (w, y0), (w, y1), (u, y1)] if w else [(u, y0), (a, y0)] + ([(zc, ys + Re)] if y1 > ys + Re else []) + [(b, y1), (u, y1)]
                        if j == nl - 1 and not w: p = [(u, y0), (a, y0), (2.42, ys + Re - 0.10), (2.42, y1), (u, y1)]
                        if j == 0 and a - u0 < 0.12: p = [(u, y0), (a + 0.02, y0), (b, y1), (u, y1)]
                        stein(k, 'stein', [(M(x), y) for x, y in p], F, o, 0.0, 0.035, 0.022, mul(ST, 0.95 + 0.17 * hs(id, 'z', nx, sx, j, hh, i)))
        # Keilsteine
        if k.L < 2:
            for i in range(nb):
                s = i == nb // 2; ro = Re + (0.11 if s else 0.05 if i % 2 else 0.0); e = 0.004 if k.L == 0 else 0; v = 0.105 if s else 0.08; p = [A(T[i] + e, R), A(T[i] + e, ro), A(T[i + 1] - e, ro), A(T[i + 1] - e, R)]
                if k.L == 0: stein(k, 'koralle', p, F, o, 0.0, v, 0.028, mul(KO, 0.98 + 0.13 * hs(id, 'k', nx, sx, i)))
                else: k.f('koralle', [F(*x, 0.05) for x in p], None, mul(KO, 0.96 + 0.1 * hs(id, 'k', nx, sx, i)), o)
        # Gesimsband unter der Brüstung
        P = [(sx * xw, L), (sx * xw, 0)] if sx > 0 else [(sx * xw, 0), (sx * xw, L)]; k.mould('koralle', P, [(0.0, yT), (0.06, -0.125), (0.13, -0.10), (0.14, -0.06), (0.14, 0.05), (0.08, 0.09)] if k.L == 0 else [(0.03, yT), (0.14, -0.09), (0.14, 0.05), (0.08, 0.09)] if k.L == 1 else [(0.03, yT), (0.14, 0.06), (0.0, 0.08)], False, KO, ends=False)
        # Brüstung: Pfosten über dem Pfeiler, Quaderwand, Deckplatten
        xm = X - 0.25; zz = lambda a, b: [(sx * xm, b), (sx * xm, a)] if sx > 0 else [(sx * xm, a), (sx * xm, b)]; zo = 0.32
        if k.L == 2: k.mould('stein', zz(0, L), [(0.20, 0.06), (0.22, 0.95), (-0.22, 0.95), (-0.20, 0.10)], False, mul(ST, 1.0), ends=False)
        else:
            pf = [(0.225, 0.05), (0.225, 0.93), (0.25, 0.95), (0.25, 1.0), (0.17, 1.04), (-0.17, 1.04), (-0.25, 1.0), (-0.25, 0.95), (-0.225, 0.93), (-0.225, 0.07)] if k.L == 0 else [(0.24, 0.05), (0.24, 1.0), (0.17, 1.04), (-0.17, 1.04), (-0.24, 1.0), (-0.24, 0.10)]
            for a, b, r in ((0, zo, 1), (L - zo, L, -1)): k.mould('koralle', zz(a, b), pf, False, mul(KO, 0.96), ends=False); z = zo if r > 0 else L - zo; k.f('koralle', [(sx * xm + sx * q, y, z) for q, y in pf], None, mul(KO, 0.92), (0, 0, r))
            for t in (-1, 1): k.f('stein', [(sx * xm + t * 0.19, y, z) for y, z in ((0.06, zo), (0.06, L - zo), (0.82, L - zo), (0.82, zo))], None, mul(ST, 0.55 if k.L == 0 else 0.98), (t, 0, 0))
            dp = [(0.19, 0.80), (0.25, 0.815), (0.25, 0.905), (0.205, 0.95), (-0.205, 0.95), (-0.25, 0.905), (-0.25, 0.815), (-0.19, 0.80)] if k.L == 0 else [(0.19, 0.80), (0.25, 0.82), (0.24, 0.95), (-0.24, 0.95), (-0.25, 0.82), (-0.19, 0.80)]
            if k.L == 0:
                k.mould('koralle', zz(zo, L - zo), [(0.17, 0.80), (0.232, 0.83), (0.19, 0.932), (-0.19, 0.932), (-0.232, 0.83), (-0.17, 0.80)], False, mul(KO, 0.45), ends=False)
                for t in (-1, 1):
                    G = lambda u, v, d: (sx * xm + t * (0.19 + d), v, u); u0, u1 = zo, L - zo
                    for j, e in enumerate((ue(u0, u1, 3), [u0] + [lerp(u0, u1, q) for q in (0.18, 0.5, 0.82)] + [u1])):
                        y0, y1 = ((0.09, 0.45), (0.45, 0.80))[j]
                        for i in range(len(e) - 1): stein(k, 'stein', [(e[i], y0), (e[i + 1], y0), (e[i + 1], y1), (e[i], y1)], G, (t, 0, 0), 0.0, 0.03, 0.02, mul(ST, 1.0 + 0.17 * hs(id, 'b', nx, sx, t, j, i)))
            e = ue(zo, L - zo, 3 if k.L == 0 else 1)
            for i in range(len(e) - 1): g = 0.007 if k.L == 0 else 0; k.mould('koralle', zz(e[i] + g, e[i + 1] - g), dp, False, mul(KO, 1.02 + 0.10 * hs(id, 'd', nx, sx, i)), ends=False)
        # Lisene über dem Pfeiler
        yl = ys + 0.10
        for a, r in ((0.0, 1), (L, -1)):
            ek = [a, a + r * 0.42]; k.f('stein', [F(ek[0], yl, 0.09), F(ek[1], yl, 0.09), F(ek[1], yT, 0.09), F(ek[0], yT, 0.09)], None, mul(ST, 0.55 if k.L == 0 else 0.95), o); k.f('stein', [F(ek[1], yl, 0.0), F(ek[1], yT, 0.0), F(ek[1], yT, 0.09), F(ek[1], yl, 0.09)], None, mul(ST, 0.8), (0, 0, r))
            if k.L == 0:
                Y = ue(yl, yT, 5)
                for j in range(5): stein(k, 'stein', [(ek[0], Y[j]), (ek[1], Y[j]), (ek[1], Y[j + 1]), (ek[0], Y[j + 1])], F, o, 0.09, 0.125, 0.022, mul(ST, 1.0 + 0.16 * hs(id, 's', nx, sx, j)), (3,))
    # ---- halbe Pfeiler mit Eisbrecher quer zur Fahrbahn
    XS = xw + 0.80; ni = (3 if X < 3 else 4, 1, 1)[k.L]; inn = ue(-xw, xw, ni)
    for r, z0 in ((1, 0.0), (-1, L)):
        Wg = [(-XS, z0)] + [(x, z0 + r * zp) for x in inn] + [(XS, z0)]; Wg = Wg if r > 0 else Wg[::-1]; GW = [(-XS, z0), (-xw, z0 + r * zp), (xw, z0 + r * zp), (XS, z0)]; GW = GW if r > 0 else GW[::-1]
        nr = (7, 4, 1)[k.L]; Y = ue(TIEF, ys - 0.24, nr)
        for j in range(nr):
            t = 1 - 0.30 * smooth(-4.5, -8.0, (Y[j] + Y[j + 1]) / 2); c = mul(mul(ST, (0.96, 1.0, 0.94)), t)
            if k.L: zug(k, 'stein', GW, [(0.02, Y[j]), (0.02, Y[j + 1])], c); continue
            zug(k, 'stein', GW, [(0.0, Y[j]), (0.035, Y[j] + 0.035)], mul(c, 0.8)); zug(k, 'stein', Wg, [(0.035, Y[j] + 0.035), (0.035, Y[j + 1] - 0.035)], c, lambda i, s: 1 + 0.15 * hs(id, 'f', nx, j, min(i, len(Wg) - 2 - i) if i in (0, len(Wg) - 2) else (i, r))); zug(k, 'stein', GW, [(0.035, Y[j + 1] - 0.035), (0.0, Y[j + 1])], c)
        zug(k, 'koralle', GW, [(0.0, ys - 0.24), (0.08, ys - 0.17), (0.10, ys - 0.15), (0.10, ys - 0.04), (0.05, ys), (0.0, ys)] if k.L == 0 else [(0.02, ys - 0.24), (0.10, ys - 0.12), (0.0, ys)] if k.L == 1 else [(0.02, ys - 0.24), (0.0, ys)], mul(KO, 0.95))
        for sx in (-1, 1): k.f('koralle', [(sx * (XS + 0.03), ys, z0), (sx * (xw - 0.02), ys, z0 + r * (zp + 0.02)), (sx * (xw - 0.02), ys + 0.95, z0)], None, mul(KO, 0.88), (sx, 0.8, r))        # schräge Haube, darauf steht die Lisene
    # ---- Kollision und Lauffläche
    for sx in (-1, 1): k.cbox(0.5, L, sx * (X - 0.25), L / 2, 0, 0.95, True)
    k.floor(0, L / 2, X - 0.5, L / 2, 0, FB); k.anchor('ende', 0, FB, L)


def brueckenbogen(k): bogen(k, 2.3, 6, 12)
def brueckenbogen_breit(k): bogen(k, 4.6, 9, 8)


def strebe(k, x, z0, y0, z1, y1, hh, d, tint):
    """Diagonale in der Ebene x = const mit senkrechten Schnitten: endet genau auf z0 und z1"""
    p = lambda a, b, z, y: (x + a * d / 2, y + b * hh / 2, z)
    for a, b, a2, b2, o in ((1, -1, 1, 1, (1, 0, 0)), (-1, -1, -1, 1, (-1, 0, 0)), (-1, 1, 1, 1, (0, 1, 0)), (-1, -1, 1, -1, (0, -1, 0))): k.f('holz', [p(a, b, z0, y0), p(a, b, z1, y1), p(a2, b2, z1, y1), p(a2, b2, z0, y0)], None, tint, o)


def holzbruecke(k):
    """Holzbrücke: Querbohlen auf zwei Längsträgern, Geländer mit Andreaskreuzen, Pfahljoch am Modulanfang"""
    L = 4.5; k.kachel = L; k.boden = TIEF - 0.02; k.aoR = 2.0; k.grime = 0.4; tag = 'hb'; B = mul(ALT, 1.12); T = mul(ALT, 0.92); ch = 0.014 if k.L == 0 else 0
    # ---- Bohlen: höchstens 0,115 hoch, jede etwas anders in Höhe, Länge und Farbe; Fuge auch am Modulende
    n = (16, 5, 1)[k.L]; zs = [0.0] + [L * (i + 0.16 * hs(tag, 'z', i) * (k.L == 0)) / n for i in range(1, n)] + [L]
    for i in range(n):
        g0, g1 = (0.006 + 0.009 * h(tag, 'g', (i + q) % n) if k.L == 0 else 0.0 for q in (0, 1)); a, b = zs[i] + g0, zs[i + 1] - g1; o = 0.016 * h(tag, 'y', i) if k.L == 0 and i % 5 else 0.0; e0, e1 = (0.05 * h(tag, 'e', i, q) if k.L == 0 else 0.02 for q in (0, 1)); c = mixc(mul(TINT['holz'], 0.62 + 0.34 * h(tag, 'c', i)), (0.30, 0.28, 0.25), 0.40 * h(tag, 'gr', i)); d = 0.07
        with k.at(0, FB - o - d / 2, (a + b) / 2, ry=0.004 * hs(tag, 'r', i) * (k.L == 0 and 0 < i < n - 1)): k.box('holz', (e0 - e1) / 2, 0, 0, 4.24 - e0 - e1, d, b - a, 0.012 if k.L == 0 else 0, c, '' if k.L == 0 else '-z +z')
        if k.L == 0:
            for x in (-2.0, 2.0): u, v, q = x + 0.03 * hs(tag, 'nx', i, x), (a + b) / 2 + 0.03 * hs(tag, 'nz', i, x), 0.016; y = FB - o + 0.004; k.f('tuch', [(u - q, y, v - q), (u + q, y, v - q), (u + q, y, v + q), (u - q, y, v + q)], None, mul(IRON, 1.4), (0, 1, 0))
    # ---- Längsträger, laufen am Modulende glatt weiter
    yt = FB - 0.016 - 0.07
    for s in (-1, 1): k.box('holz', s * 2.0, yt - 0.16, L / 2, 0.26, 0.32, L, 0, T, '-z +z')
    # ---- Geländer: Pfosten, Handlauf, Fußholm, Andreaskreuze
    pz = (0.08, 2.33)
    for s in (-1, 1):
        x = s * 2.21
        for i, z in enumerate(pz if k.L < 2 else ()):
            k.box('holz', x, 0.30, z, 0.15, 1.34, 0.16, ch, mul(B, 1 + 0.12 * hs(tag, 'p', s, i)), '+y')
            if k.L == 0:
                for y in (-0.24, -0.04): k.box('tuch', s * 2.2925, y, z, 0.015, 0.06, 0.06, 0, mul(IRON, 1.5), '-x' if s > 0 else '+x')
        w = [(x, 0), (x, L)]; k.mould('holz', w, [(0.07, 0.96), (0.09, 0.975), (0.09, 1.03), (0.068, 1.05), (-0.068, 1.05), (-0.09, 1.03), (-0.09, 0.975), (-0.07, 0.96), (0.07, 0.96)] if k.L == 0 else [(0.09, 0.96), (0.09, 1.05), (-0.09, 1.05), (-0.09, 0.96), (0.09, 0.96)], False, mul(B, 1.2), ends=False)
        if k.L == 2: k.box('holz', x, 0.42, L / 2, 0.06, 0.10, L, 0, B, '-z +z'); k.box('holz', x, 0.44, 0.08, 0.15, 1.05, 0.16, 0, B, '+y -y'); continue
        k.box('holz', x, 0.255, L / 2, 0.07, 0.10, L, 0, mul(B, 0.95), '-z +z')
        for i, (z0, z1) in enumerate(((0.13, 2.28), (2.38, L))):
            for t in (-1, 1): y0, y1 = (0.33, 0.93) if t > 0 else (0.93, 0.33); strebe(k, x + t * 0.034, z0, y0, z1, y1, 0.105, 0.06, mul(B, 0.95 + 0.14 * hs(tag, 'x', s, i, t)))
            if k.L == 0: k.box('tuch', x, 0.63, (z0 + z1) / 2, 0.142, 0.05, 0.05, 0, mul(IRON, 1.5), '-y -z')
    # ---- Pfahljoch
    Z = 0.32; sg = (10, 6, 4)[k.L]; NA = mul(ALT, 0.62); xf = lambda y: 1.72 + 0.042 * (yt - 0.62 - y)
    k.box('holz', 0, yt - 0.32 - 0.15, Z, 4.5, 0.30, 0.30, ch * 1.6, T)
    for s in (-1, 1):
        ys = yt - 0.60; ym = -4.6
        stamm(k, (s * xf(TIEF), TIEF, Z), (s * xf(ym), ym, Z), 0.19, 0.178, sg, f'u{s}', mul(NA, (0.82, 0.92, 0.78)), 0, 0.0, False); stamm(k, (s * xf(ym), ym, Z), (s * xf(ys), ys, Z), 0.178, 0.165, sg, f'o{s}', NA, 0, 0.0, False)
        if k.L == 0:
            for y in (-0.98, -4.42): k.lathe('tuch', [(0.176, y - 0.05), (0.196, y - 0.045), (0.194, y + 0.045), (0.172, y + 0.05)], 10, s * xf(y), Z, tint=mul(IRON, 1.5), hard=50)
    for j, (a, b) in enumerate(((-1.05, -4.25), (-4.75, -8.3))):
        for t in (-1, 1):
            if k.L == 2 and j: continue
            k.beam('holz', (-t * (xf(a) + 0.12), a, Z + t * 0.215), (t * (xf(b) + 0.12), b, Z + t * 0.215), 0.19, 0.08, 0, mul(NA, 1.15 + 0.15 * hs(tag, 'v', j, t)), '')
            if k.L == 0:
                for q in (-1, 1): y = a if q == -t else b; k.box('tuch', q * xf(y), y - 0.03 if y == a else y + 0.03, Z + t * 0.262, 0.07, 0.07, 0.02, 0, mul(IRON, 1.5), '-z' if t > 0 else '+z')
        if k.L < 2: k.box('holz', 0, (-4.5, -8.6)[j], Z, 2 * xf((-4.5, -8.6)[j]) + 0.5, 0.20, 0.09, 0, NA) if j else [k.box('holz', 0, -4.5, Z + t * 0.215, 2 * xf(-4.5) + 0.5, 0.20, 0.08, 0, NA) for t in (-1, 1)]
    for s in (-1, 1): k.cbox(0.18, L, s * 2.21, L / 2, 0, 1.05, True)
    k.floor(0, L / 2, 2.1, L / 2, 0, FB); k.anchor('ende', 0, FB, L)


def brueckenkopf(k):
    """Endpfosten der Steinbrücke: Sockel, Quaderschaft mit wechselnden Fugen, Deckplatte, Kugel; verdeckt den offenen Querschnitt der Brüstung"""
    ST = TINT['stein']; KO = TINT['koralle']; id = 'bk'; k.aoR = 1.6; k.grime = 0.45; k.moss = 0.4; q = 0.425; w = 0.385
    k.box('stein', 0, -1.27, 0, 0.83, 2.46, 0.83, 0, mul(ST, 0.9), '+y -y')
    if k.L: k.box('koralle', 0, 0.07, 0, 0.85, 0.30, 0.85, 0, mul(KO, 0.96), '-y'); k.box('stein', 0, 0.63, 0, 2 * w, 0.84, 2 * w, 0, ST, '-y +y')
    else:
        k.mould('koralle', rect(-q + 0.03, q - 0.03, -q + 0.03, q - 0.03), [(0.0, -0.09), (0.03, -0.06), (0.03, 0.17), (-0.02, 0.215), (-0.05, 0.225)], True, mul(KO, 0.96))
        Y = (0.205, 0.485, 0.765, 1.05)
        for j in range(3):                                     # je Lage zwei Blöcke, die Stoßfuge wechselt Richtung und Seite
            y0, y1 = Y[j], Y[j + 1]; t = 0.11 * (1 if j % 2 else -1)
            for i in (0, 1):
                a, b = (-w, t) if i == 0 else (t, w); c, d = (a + b) / 2, b - a; ty = mul(ST, 1.0 + 0.17 * hs(id, j, i))
                if j % 2: k.box('stein', 0, (y0 + y1) / 2, c, 2 * w, y1 - y0, d, 0.022, ty)
                else: k.box('stein', c, (y0 + y1) / 2, 0, d, y1 - y0, 2 * w, 0.022, ty)
    # Deckplatte mit flacher Pyramide
    P = [(-0.01, 1.02), (0.035, 1.05), (0.035, 1.065), (0.075, 1.09), (0.075, 1.155), (0.05, 1.175), (-0.24, 1.215)] if k.L == 0 else [(-0.01, 1.03), (0.075, 1.085), (0.075, 1.165), (-0.24, 1.215)] if k.L == 1 else [(0.0, 1.05), (0.075, 1.12), (-0.385, 1.45)]
    k.mould('koralle', rect(-w, w, -w, w), P, True, mul(KO, 1.03))
    if k.L == 2: return done_kopf(k)
    h_ = w - 0.24; k.f('koralle', [(-h_, 1.215, -h_), (h_, 1.215, -h_), (h_, 1.215, h_), (-h_, 1.215, h_)], None, KO, (0, 1, 0)); m, R = 1.33, 0.12
    n = 6 if k.L == 0 else 3; bg = [(0.095, 1.205), (0.095, 1.22)] if k.L == 0 else []; A = [-1.15 + (PI / 2 + 1.15) * i / n for i in range(n + 1)]
    k.lathe('koralle', bg + [(max(0.0, R * math.cos(a)) if i < n else 0.0, m + R * math.sin(a)) for i, a in enumerate(A)], 12 if k.L == 0 else 6, tint=mul(KO, 1.05), hard=50)
    done_kopf(k)


def done_kopf(k): k.cbox(0.85, 0.85, 0, 0, 0, 1.2, True)


def brueckenkopf_holz(k):
    """Endpfosten der Holzbrücke: kantig, gebrochene Ecken, Eisenbänder, Halsnut und abgeschrägter Kopf"""
    B = mul(ALT, 1.08); w = 0.18; e = 0.026 if k.L == 0 else 0; k.aoR = 1.2; k.grime = 0.45
    def mantel(role, prof, tint, ec=e):
        """Schaft mit gebrochenen Ecken: prof [(Halbmaß, y)] von unten nach oben"""
        S = [(1, 1, 1, 0), (1, 1, 0, 1), (-1, 1, 0, 1), (-1, 1, 1, 0), (-1, -1, 1, 0), (-1, -1, 0, 1), (1, -1, 0, 1), (1, -1, 1, 0)] if ec else [(1, 1, 0, 0), (-1, 1, 0, 0), (-1, -1, 0, 0), (1, -1, 0, 0)]
        P = lambda i, a, y: (S[i][0] * (a - (ec if S[i][3] else 0)), y, S[i][1] * (a - (ec if S[i][2] else 0)))
        for (a, y0), (b, y1) in zip(prof, prof[1:]):
            for i in range(len(S)):
                j = (i + 1) % len(S); p = [P(i, a, y0), P(j, a, y0), P(j, b, y1), P(i, b, y1)]; ox, oz = p[0][0] + p[1][0], p[0][2] + p[1][2]; l = math.hypot(ox, oz); dy = y1 - y0; k.f(role, p, None, mul(tint, 1 + 0.06 * hs('bkh', role, i // 2, y0)), (ox / l * dy, a - b, oz / l * dy))
        return [P(i, prof[-1][0], prof[-1][1]) for i in range(len(S))]
    if k.L == 2: top = mantel('holz', [(w, -2.5), (w, 1.22), (0.07, 1.35)], B)
    elif k.L == 1: mantel('holz', [(w, -2.5), (w, 0.25), (w, 1.09), (0.15, 1.10)], B); top = mantel('holz', [(0.15, 1.10), (w, 1.14), (w, 1.235), (0.07, 1.35)], mul(B, 1.08))
    else: mantel('holz', [(w, -2.5), (w, -0.3), (w, 0.30), (w, 1.075), (0.15, 1.10), (0.15, 1.13), (w, 1.155), (w, 1.235)], B); top = mantel('holz', [(w, 1.235), (0.07, 1.345)], mul(B, 1.16)); 
    k.f('holz', top, None, mul(B, 1.2), (0, 1, 0))
    for y, hh in ((0.80, 0.075), (0.10, 0.075)):
        if k.L == 2: break
        d = 0.012; mantel('tuch', [(w - 0.03, y), (w + d, y), (w + d, y + hh), (w - 0.03, y + hh)], mul(IRON, 1.45))
        if k.L == 0:
            for (nx, nz) in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                for t in (-0.085, 0.085): k.box('tuch', nx * (w + d + 0.006) + nz * t, y + hh / 2, nz * (w + d + 0.006) + nx * t, 0.028 if nz else 0.014, 0.028, 0.028 if nx else 0.014, 0, mul(IRON, 1.9), '-x' if nx > 0 else '+x' if nx < 0 else '-z' if nz > 0 else '+z')
    k.cbox(0.36, 0.36, 0, 0, 0, 1.35, True)


KOPF = dict(welle=6, bud=(700, 150, 40))
W6 = dict(welle=6, floating=True, bud=(2500, 700, 200))
MODELS = {
    'brueckenkopf': dict(fn=brueckenkopf, shots=[((1.5, 1.7, 2.0), (0, 0.7, 0), 45)], **KOPF),
    'brueckenkopf_holz': dict(fn=brueckenkopf_holz, shots=[((1.0, 1.7, 1.4), (0, 0.8, 0), 45)], **KOPF),
    'brueckenbogen': dict(fn=brueckenbogen, view=(0.95, 0.10), view2=(2.2, -0.12), shots=[((0.5, 1.9, -2.6), (0.1, 0.3, 3.2), 55), ((6.2, -1.2, 7.6), (1.0, -1.9, 2.6), 46)], **W6),
    'brueckenbogen_breit': dict(fn=brueckenbogen_breit, view=(0.95, 0.10), view2=(2.2, -0.12), shots=[((0.9, 1.9, -2.6), (0.2, 0.2, 3.2), 62), ((8.6, -1.2, 7.8), (2.6, -1.9, 2.6), 46)], **W6),
    'holzbruecke': dict(fn=holzbruecke, view=(0.95, 0.10), view2=(2.2, -0.12), shots=[((0.4, 1.8, -2.2), (0.1, 0.3, 2.6), 55), ((5.2, 0.4, 5.6), (1.2, -1.0, 1.4), 46)], **W6),
}
