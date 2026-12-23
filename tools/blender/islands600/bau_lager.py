# Insel-Kit 6.0 – BAU, Welle 2d: Wachturm, Palisade, Palisadentor, Zelt, Fahnenmast, Seilbrücke
from kitlib import *
from parts import *
from hausbau import *

ROH = mul(TINT['holz'], 0.72); ALT = mul(TINT['holz'], 0.5); STROH_ = (0.46, 0.34, 0.15)


def stamm(k, a, b, r0, r1, seg, tag, tint=None, spitze=0.0, bog=0.03, kappe=True):
    """krummer Rundstamm von a nach b, verjüngt; spitze > 0: angespitzt (helles Schnittholz)"""
    a, b = Vector(a), Vector(b); d = b - a; L = d.length; d /= L; u = d.cross(Vector((0.3, 0.1, 1.0))).normalized(); v = d.cross(u); n = (4, 2, 1)[k.L]; c = mul(tint or ROH, 1 + 0.16 * hs(tag, 'c')); ph = h(tag, 'p') * 6.28; R = []
    for i in range(n + 1):
        t = i / n; w = bog * L * math.sin(PI * t) if k.L < 2 else 0; m = a + d * (L * t) + u * (w * hs(tag, 'u')) + v * (w * hs(tag, 'v')); r = lerp(r0, r1, t)
        R.append([m + u * (math.cos(ph + 2 * PI * q / seg) * r * (1 + (0.10 * hs(tag, q, i) if k.L == 0 else 0))) + v * (math.sin(ph + 2 * PI * q / seg) * r * (1 + (0.10 * hs(tag, q, i, 'b') if k.L == 0 else 0))) for q in range(seg)])
    nn = [u * math.cos(ph + 2 * PI * q / seg) + v * math.sin(ph + 2 * PI * q / seg) for q in range(seg)]
    for i in range(n):
        for q in range(seg): e = (q + 1) % seg; k.f('holz', [R[i][q], R[i][e], R[i + 1][e], R[i + 1][q]], [nn[q], nn[e], nn[e], nn[q]] if seg > 5 else None, c, nn[q] + nn[e])
    top = R[-1]; m = a + d * L; s = mul((0.52, 0.38, 0.22), 0.85)
    if spitze:
        p = m + d * spitze + u * (r1 * 0.3 * hs(tag, 's'))
        for q in range(seg): e = (q + 1) % seg; k.f('holz', [top[q], top[e], p], None, mul(s, 1 + 0.2 * hs(tag, 'k', q)), nn[q] + nn[e] + d * 0.6)
    elif kappe: k.f('holz', top, None, s, d)
    if kappe and abs(d.y) < 0.5: k.f('holz', R[0], None, s, -d)                 # liegende Stämme: auch das andere Stirnholz
    return R


def seilwicklung(k, p, axis, r, n=3, tag='', tint=None):
    """Seilbund um einen Stamm (kurze Ringe)"""
    if k.L: return
    ax = Vector(axis).normalized(); u = ax.cross(Vector((0.3, 0.2, 1))).normalized(); v = ax.cross(u); p = Vector(p); m = 7
    k.tube('tuch', [p + ax * ((i / m - n / 2) * 0.062) + u * (math.cos(2 * PI * i / m) * r) + v * (math.sin(2 * PI * i / m) * r) for i in range(n * m + 1)], 0.034, 3, tint or ROPE)


# ================================================================ Wachturm aus krummen Stämmen
def wachturm_holz(k):
    sg = (8, 6, 4)[k.L]; Yp = 5.6; B, T = 1.95, 1.55; P = [(-1, 1), (1, 1), (1, -1), (-1, -1)]; ft = [(sx * B * (1 + 0.05 * hs('wf', i)), sz * B * (1 + 0.05 * hs('wg', i))) for i, (sx, sz) in enumerate(P)]; hd = [(sx * T * (1 + 0.04 * hs('wh', i)) + 0.10, sz * T * (1 + 0.04 * hs('wi', i)) - 0.05) for i, (sx, sz) in enumerate(P)]; at = lambda i, y: (lerp(ft[i][0], hd[i][0], y / 8.1), y, lerp(ft[i][1], hd[i][1], y / 8.1))
    for i in range(4):
        a = at(i, -2.5); stamm(k, a, at(i, 8.1), 0.21, 0.14, sg, f'wp{i}', bog=0.012)
        with k.at(ft[i][0], 0, ft[i][1], ry=h('wr', i) * 3): k.box('stein', 0, 0.10, 0, 0.82, 0.56, 0.82, 0.09 if k.L == 0 else 0, None, '-y', 0.06) if k.L < 2 else None
    # Kreuzstreben in zwei Feldern, Riegel
    for f in range(4):
        g = (f + 1) % 4; o = Vector((P[f][0] + P[g][0], 0, P[f][1] + P[g][1])).normalized() * 0.16
        for j, (y0, y1) in enumerate(((0.55, 2.85), (2.95, 5.2))):
            if k.L == 2 and j: continue
            if f == 0 and j == 0 and False: continue
            q = lambda i, y, s: tuple(Vector(at(i, y)) + o * s); stamm(k, q(f, y0, 1), q(g, y1, 1), 0.085, 0.07, max(4, sg - 2), f'ws{f}{j}a', ALT if (f + j) % 2 else ROH, bog=0.01); stamm(k, q(g, y0, -0.2), q(f, y1, -0.2), 0.085, 0.07, max(4, sg - 2), f'ws{f}{j}b', ROH, bog=0.01) if k.L < 2 else None
            if k.L == 0: seilwicklung(k, q(f, y0, 0.55), (0, 1, 0), 0.25, 3, 'x'); seilwicklung(k, q(g, y1, 0.55), (0, 1, 0), 0.23, 3, 'x')
        for y in ((2.9, 5.35) if k.L < 2 else (5.35,)): a, b = Vector(at(f, y)), Vector(at(g, y)); d = (b - a).normalized(); stamm(k, a - d * 0.35, b + d * 0.35, 0.11, 0.09, max(4, sg - 2), f'wq{f}{y}', bog=0.0)
    # Plattform: Balkenlage, ungleiche Bohlen, Loch für die Leiter hinten
    e = 2.25; n = (13, 6, 1)[k.L]
    for z in ((-1.5, -0.5, 0.5, 1.5) if k.L == 0 else ()): stamm(k, (-2.3, Yp - 0.15, z), (2.3 + 0.1 * hs('wb', z), Yp - 0.15, z), 0.09, 0.08, 5, f'wb{z}', ALT, bog=0)
    for i in range(n):
        x0, x1 = lerp(-e, e, i / n), lerp(-e, e, (i + 1) / n); xm = (x0 + x1) / 2; c = mul(TINT['holz'], 0.72 + 0.32 * h('wc', i)); zf = 2.2 + 0.12 * hs('wd', i); zb = -2.2 + 0.12 * hs('we', i); g = 0.02 if k.L == 0 else 0
        if k.L < 2 and abs(xm) < 0.45: zb = -1.35
        with k.at(xm, Yp - 0.035, (zf + zb) / 2, rx=0.004 * hs('wt', i)): k.box('holz', 0, 0, 0, x1 - x0 - g, 0.07, zf - zb, 0, c)
    # Brustwehr: Stangen und Flechtwerkbretter, vorn mit Schilden aus Holz
    rl = 2.05
    for f in range(4):
        with k.at(0.05, 0, -0.02, ry=PI / 2 * f):
            gap = f == 2
            for y in ((Yp + 1.05, Yp + 0.52) if k.L < 2 else (Yp + 1.05,)):
                if gap: [stamm(k, (s * rl, y, rl), (s * 0.55, y, rl), 0.055, 0.05, 5, f'wl{f}{y}{s}', bog=0) for s in (-1, 1)] if k.L < 2 else None
                else: stamm(k, (-rl - 0.12, y + 0.03 * hs('wl', f, y), rl), (rl + 0.12, y - 0.03 * hs('wl', f, y), rl), 0.06, 0.05, 5 if k.L < 2 else 4, f'wl{f}{y}', bog=0.004)
            m = (11, 4, 0)[k.L]
            for i in range(m):
                x = lerp(-rl + 0.12, rl - 0.12, (i + 0.5) / m); w = 2 * rl / m
                if gap and abs(x) < 0.62: continue
                if k.L == 0 and h('wm', f, i) < 0.1: continue
                k.box('holz', x, Yp + 0.55 + 0.05 * hs('wn', f, i), rl + 0.075, w * (0.86 if k.L == 0 else 1.0), 1.05 + 0.16 * hs('wo', f, i), 0.045, 0, mul(TINT['holz'], 0.6 + 0.4 * h('wv', f, i)), j=0.02 if k.L == 0 else 0, key=('wm', f, i))
    # Strohdach: First, Sparren, drei Lagen je Seite
    cx, cz = 0.10, -0.05; ap = (cx, 10.0, cz); eb = 2.35; ye = 7.85; lay = (4, 2, 1)[k.L]; nu = (7, 3, 1)[k.L]
    for f in range(4):
        with k.at(cx, 0, cz, ry=PI / 2 * f):
            fn = Vector((0, eb, 10.0 - ye)).normalized(); up = Vector((0, 1.0 / fn.y, 0))          # senkrecht versetzt: die vier Seiten treffen sich genau am Grat
            for l in range(lay):
                t0, t1 = l / lay, (l + 1) / lay; b0, b1 = eb * (1 - t0) + (0.10 if l else 0.0), eb * (1 - t1); y0, y1 = lerp(ye, 10.0, t0) - (0.05 if l else 0), lerp(ye, 10.0, t1); th = 0.17 if k.L < 2 else 0.12
                for i in range(nu):
                    s0, s1 = -1 + 2 * i / nu, -1 + 2 * (i + 1) / nu; c = mul(STROH_, (0.82 + 0.10 * l) * (1 + 0.22 * hs('sd', f, l, i))); j0, j1 = [((0.09 if l else -0.13) * h('se', f, l, q) if (0 < q < nu and k.L == 0) else 0.0) for q in (i, i + 1)]; O = up * th
                    A, B_, C, D = Vector((s0 * b0, y0 + j0, b0)), Vector((s1 * b0, y0 + j1, b0)), Vector((s1 * b1, y1, b1)), Vector((s0 * b1, y1, b1)); k.f('tuch', [A + O, B_ + O, C + O * 0.7, D + O * 0.7] if l < lay - 1 else [A + O, B_ + O, C + O * 0.7], None, c, fn); k.f('tuch', [A - up * 0.02, B_ - up * 0.02, B_ + O, A + O], None, mul(c, 0.62), (0, -0.5, 1)); k.f('tuch', [A - up * 0.02, B_ - up * 0.02, Vector((s1 * (eb - 0.3), ye + 0.2, eb - 0.3)), Vector((s0 * (eb - 0.3), ye + 0.2, eb - 0.3))], None, mul(STROH_, 0.4), (0, -1, -0.6)) if l == 0 and k.L == 0 else None
            k.f('tuch', [(-eb, ye, eb), (eb, ye, eb), (0, 9.95, 0)], None, mul(STROH_, 0.35), (0, -1, -0.8))
            if k.L == 0: k.beam('holz', (0.0, ye - 0.05, eb - 0.15), (0, 9.8, 0.05), 0.08, 0.08, 0, ALT, '-y +y'); stamm(k, (-1.75, 7.95, 1.62), (1.75, 7.95, 1.62), 0.08, 0.07, 5, f'wz{f}', bog=0)
    if k.L < 2: k.lathe('tuch', [(0.36, 9.66), (0.42, 9.78), (0.26, 9.95), (0.10, 10.12), (0.17, 10.3), (0, 10.36)], (9, 5)[k.L], cx, cz, tint=mul(STROH_, 1.1), hard=70); k.lathe('tuch', [(0.13, 10.02), (0.16, 10.08), (0.13, 10.14)], 7, cx, cz, tint=ROPE) if k.L == 0 else None
    # Leiter hinten, Laterne vorn, Alarmglocke
    if k.L < 2:
        zl = -2.55
        for s in (-1, 1): stamm(k, (s * 0.27, 0.0, zl - 0.35), (s * 0.24, Yp + 0.95, -1.85), 0.05, 0.045, 5, f'wa{s}', bog=0)
        for i in range(17 if k.L == 0 else 8): t = (i + 0.7) / (19 if k.L == 0 else 9.5); k.beam('holz', (-0.33, lerp(0, Yp + 0.95, t), lerp(zl - 0.35, -1.85, t)), (0.33, lerp(0, Yp + 0.95, t) + 0.02 * hs('wj', i), lerp(zl - 0.35, -1.85, t)), 0.05, 0.05, 0, ALT)
        k.lathe('tuch', [(0.21, 7.02), (0.18, 7.08), (0.13, 7.32), (0.07, 7.40), (0, 7.42)], (10, 6)[k.L], 1.0, 1.55, tint=mul(GOLD, 0.6), hard=50); k.lathe('tuch', [(0, 7.36), (0.11, 7.28), (0.2, 7.03)], (10, 6)[k.L], 1.0, 1.55, tint=(0.08, 0.06, 0.03)); k.tube('tuch', [(1.0, 7.4, 1.55), (1.0, 7.92, 1.6)], 0.018, 3, ROPE)
        if k.L == 0: barrel(k, -1.35, Yp, -1.3, 0.24, 0.65, seg=8); k.tube('tuch', [(1.35 + math.cos(q) * 0.24, Yp + 0.05 + 0.016 * i, -1.3 + math.sin(q) * 0.24) for i, q in enumerate([2 * PI * j / 7 for j in range(15)])], 0.04, 3, ROPE)
    lantern(k, 0.10, 6.95, 1.62, 0.95)
    for i in range(4): k.ccirc(0.42, round(ft[i][0], 2), round(ft[i][1], 2), 5.4)
    k.cbox(0.7, 0.5, 0, -2.65, 0, 2.4); k.floor(0, 0, 2.2, 2.15, 0, Yp); k.anchor('ausguck', 0, Yp, 0.6); k.anchor('leiter', 0, 0, -3.0)


# ================================================================ Palisade
def _staemme(k, x0, x1, tag, hoch=3.05, n=None, rand=True):
    n = n or max(1, int(round((x1 - x0) / 0.40))); w = (x1 - x0) / n; sg = (8, 6, 4)[k.L]
    for i in range(n):
        x = x0 + w * (i + 0.5); en = rand and i in (0, n - 1); r = w * 0.52 * (1 if en else 1 + 0.10 * hs(tag, i, 'r')); H = hoch + (0.05 if en else 0.26 * hs(tag, i, 'h')); z = 0 if en else 0.05 * hs(tag, i, 'z')
        stamm(k, (x, -2.5, z), (x + (0 if en else 0.05 * hs(tag, i, 'x')), H - 0.42, z + (0 if en else 0.05 * hs(tag, i, 'y'))), r, r * 0.92, sg, f'{tag}{i}', mul(ROH, 0.75 + 0.45 * h(tag, i, 't')), 0.42, 0.006)


def palisade(k):
    _staemme(k, -3.0, 3.0, 'pa', 3.05, 15)
    for y in (0.95, 2.2):                                    # Querhölzer innen, stoßen an der Nachbar-Palisade an
        m = (3, 1, 1)[k.L]
        if k.L == 2 and y > 2: continue
        k.beam('holz', (-3.0, y, -0.29), (3.0, y, -0.29), 0.20, 0.17, 0, ALT)
        if k.L == 0: [seilwicklung(k, (x, y, -0.13), (1, 0, 0), 0.27, 4, 'p') for x in (-2.2, -0.2, 1.8)]
    if k.L < 2:
        for x in (-1.6, 1.6): stamm(k, (x, -0.35, -0.34 - 0.0), (x + 0.02, 2.05, -0.36), 0.09, 0.08, (6, 5)[k.L], f'ps{x}', ALT, bog=0) if False else None
    if k.L == 0:
        for i, (x, z, s) in enumerate(((-2.3, 0.30, 0.34), (-0.9, 0.33, 0.26), (0.7, 0.31, 0.38), (2.2, 0.32, 0.30), (1.5, -0.42, 0.28), (-1.6, -0.40, 0.3))):
            with k.at(x, 0.02, z, ry=h('pk', i) * 3, rz=0.2 * hs('pl', i)): k.box('stein', 0, 0, 0, s * 1.3, s * 0.9, s, s * 0.22, None, '-y', 0.05, key=('pk', i))
    k.cbox(6.0, 0.55, 0, -0.03, 0, 3.0)


# ================================================================ Palisadentor
def _maske(k, s=1.0):
    """Torzier: gehörnte Sturmmaske aus Holz und Eisen (eigene Schöpfung), nach +Z"""
    BO = (0.55, 0.47, 0.34); D = (0.03, 0.02, 0.015)
    with k.at(0, 0, 0, s=s):
        L = [(0.0, 0.62), (0.34, 0.56), (0.50, 0.30), (0.46, 0.02), (0.32, -0.14), (0.28, -0.46), (0.0, -0.58)]; pts = L + [(-x, y) for x, y in L[-2:0:-1]]; n = len(pts); c = (0, 0.05, 0.34)
        if k.L == 2: k.box('holz', 0, 0, 0.1, 0.9, 1.1, 0.25, 0, BO); return
        zf = lambda p: 0.30 - 0.20 * ((p[0] / 0.5) ** 2) - 0.10 * (p[1] / 0.6) ** 2; inn = [(p[0] * 0.62, p[1] * 0.62) for p in pts]
        k.f('holz', [(p[0], p[1], 0) for p in pts], None, mul(BO, 0.6), (0, 0, -1))
        for i in range(n):
            a, b, a2, b2 = pts[i], pts[(i + 1) % n], inn[i], inn[(i + 1) % n]; m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); Z = lambda p: (p[0], p[1], zf(p) + 0.04)
            k.f('holz', [(a[0], a[1], 0), (b[0], b[1], 0), Z(b), Z(a)], None, mul(BO, 0.8), (m[0], m[1], 0)); k.f('holz', [Z(a), Z(b), Z(b2), Z(a2)], None, BO, (m[0], m[1], 1.2)); k.f('holz', [Z(a2), Z(b2), (0, 0.05, 0.40)], None, mul(BO, 1.08), (0, 0, 1))
        for g in (-1, 1):
            k.f('tuch', [(g * 0.07, 0.16, 0.43), (g * 0.31, 0.27, 0.36), (g * 0.34, 0.12, 0.34), (g * 0.20, 0.04, 0.38)], None, D, (0, 0, 1)); k.f('glut', [(g * 0.15, 0.145, 0.437), (g * 0.25, 0.185, 0.41), (g * 0.24, 0.115, 0.41)], None, (0.9, 0.4, 0.12), (0, 0, 1))
            k.beam('holz', (g * 0.02, 0.20, 0.42), (g * 0.40, 0.38, 0.30), 0.11, 0.10, 0.02 if k.L == 0 else 0, mul(BO, 0.9))                       # zornige Brauen
            k.tube('holz', [(g * 0.36, 0.46, 0.10), (g * 0.66, 0.62, 0.12), (g * 0.92, 0.90, 0.10), (g * 0.98, 1.28, 0.02)] if k.L == 0 else [(g * 0.36, 0.46, 0.1), (g * 0.8, 0.74, 0.1), (g * 0.98, 1.28, 0.02)], [0.17, 0.14, 0.10, 0.02] if k.L == 0 else [0.17, 0.13, 0.02], (7, 4)[k.L], mul((0.62, 0.55, 0.42), 0.9))
        if k.L == 0:
            k.f('tuch', [(-0.05, -0.02, 0.44), (0.05, -0.02, 0.44), (0.0, 0.10, 0.45)], None, D, (0, 0, 1)); [k.box('holz', x, -0.27, 0.35 - abs(x) * 0.25, 0.075, 0.17 - abs(x) * 0.2, 0.05, 0, mul(BO, 1.25), '-z') for x in (-0.20, -0.10, 0, 0.10, 0.20)]; k.f('tuch', [(-0.24, -0.20, 0.32), (0.24, -0.20, 0.32), (0.20, -0.36, 0.30), (-0.20, -0.36, 0.30)], None, D, (0, 0, 1))


def palisadentor(k):
    sg = (10, 7, 5)[k.L]; X = 2.34
    for s in (-1, 1):
        stamm(k, (s * X, -2.5, 0), (s * (X - 0.03), 5.55, 0), 0.34, 0.29, sg, f'to{s}', mul(ROH, 0.95), 0.45, 0.004); _staemme(k, min(s * 2.68, s * 4.0), max(s * 2.68, s * 4.0), f'tp{s}', 3.05, 3)
        k.beam('holz', (s * 2.3, 0.95, -0.29), (s * 4.0, 0.95, -0.29), 0.2, 0.17, 0, ALT); k.beam('holz', (s * 2.3, 2.2, -0.29), (s * 4.0, 2.2, -0.29), 0.2, 0.17, 0, ALT) if k.L < 2 else None
        if k.L == 0:
            seilwicklung(k, (s * X, 4.35, 0), (0, 1, 0), 0.37, 5); seilwicklung(k, (s * X, 2.75, 0), (0, 1, 0), 0.38, 4); [seilwicklung(k, (s * 3.3, y, -0.13), (1, 0, 0), 0.27, 4) for y in (0.95, 2.2)]
            with k.at(s * X, 0.05, 0.0): [k.box('stein', math.sin(q) * (0.30 if s * math.sin(q) < 0 else 0.46), 0.02, math.cos(q) * 0.50, 0.32, 0.40, 0.34, 0.08, None, '-y', 0.06, key=('tq', s, i)) for i, q in enumerate((0.4, 1.7, 2.9, 4.1, 5.3))]
        stamm(k, (s * (X - 0.12), 3.55, 0.05), (s * 1.15, 4.55, 0.05), 0.11, 0.10, max(4, sg - 3), f'tk{s}', ALT, bog=0) if k.L < 2 else None
    stamm(k, (-3.35, 4.72, 0.0), (3.4, 4.80, 0.0), 0.27, 0.24, sg, 'tb', mul(ROH, 1.05), bog=0.004); stamm(k, (-2.9, 5.28, -0.02), (2.95, 5.24, -0.02), 0.13, 0.12, max(4, sg - 3), 'tc', ALT, bog=0) if k.L < 2 else None
    if k.L < 2: [k.beam('holz', (x, 4.95, 0.0), (x + 0.02, 5.22, 0), 0.12, 0.12, 0, ALT, '-y +y') for x in (-1.5, 1.5)]
    with k.at(0, 4.78, 0.24): _maske(k, 0.95)
    if k.L == 0:                                             # Spitzen auf dem Querbalken, Ketten
        for x in (-2.9, -1.9, 1.25, 1.75, 2.9): stamm(k, (x, 4.9, 0.05), (x + 0.1 * hs('tz', x), 5.45, 0.18), 0.06, 0.05, 5, f'tz{x}', ALT, 0.22, 0)
    # offene Flügel, nach innen (−Z) geschlagen
    for s in (-1, 1):
        with k.at(s * (X - 0.36), 0, -0.10, ry=-s * 1.72):
            W = 1.85; sx = -s; n = (6, 3, 1)[k.L]
            for i in range(n):
                x = sx * W * (i + 0.5) / n; w = W / n; H = 3.35 + 0.18 * hs('tf', s, i); c = mul(TINT['holz'], 0.55 + 0.35 * h('tg', s, i)); k.box('holz', x, 0.14 + H / 2 - 0.1, 0, w - (0.02 if k.L == 0 else 0), H - 0.2, 0.09, 0, c, '+y' if k.L < 2 else '')
                if k.L < 2: y = 0.14 + H - 0.2; q = (w - (0.02 if k.L == 0 else 0)) / 2; [k.f('holz', [(x - q, y, z), (x + q, y, z), (x, y + 0.28, z)], None, c, (0, 0, z)) for z in (-0.045, 0.045)]; [k.f('holz', [(x + g * q, y, -0.045), (x + g * q, y, 0.045), (x, y + 0.28, 0.045), (x, y + 0.28, -0.045)], None, c, (g, 1, 0)) for g in (-1, 1)]
            if k.L < 2:
                for z in ((0.085, -0.085) if k.L == 0 else (0.085,)):
                    for y in (0.65, 2.75): k.box('holz', sx * W / 2, y, z, W - 0.05, 0.2, 0.08, 0, ALT); 
                    k.beam('holz', (sx * 0.12, 0.75, z), (sx * (W - 0.12), 2.65, z), 0.18, 0.07, 0, ALT)
                if k.L == 0: [k.box('tuch', sx * 0.28, y, z * 1.6, 0.66, 0.11, 0.03, 0, IRON) for y in (0.65, 2.75) for z in (0.085, -0.085)]
        k.cbox(0.35, 1.9, round(s * 2.25, 2), -1.05, 0, 3.4)
        lx = s * 1.62; k.tube('tuch', [(lx, 4.5, 0.12), (lx, 4.12, 0.14)], 0.02, 3, IRON) if k.L < 2 else None; lantern(k, lx, 4.12, 0.14, 0.85)
        k.ccirc(0.42, s * X, 0, 5.5); k.cbox(1.4, 0.55, s * 3.3, -0.03, 0, 3.0)
    k.anchor('tor', 0, 0, 0)


# ================================================================ Zelt
def zelt(k):
    k.flush1 = 0; TU = (0.62, 0.50, 0.33); ST = (0.30, 0.075, 0.06); nu, nv = ((12, 7), (6, 3), (2, 1))[k.L]; Z0, Z1 = -2.05, 1.75; YR, YE, W = 2.95, 1.05, 2.05; sag = lambda t, u: -0.13 * math.sin(PI * t) * (0.6 + 0.4 * abs(math.sin(PI * 3 * u))) if k.L < 2 else 0; rid = lambda u: YR - (0.13 * math.sin(PI * u) if k.L < 2 else 0)
    both = lambda q, nn, c, o: k.f('tuch', q, nn, c, o, True)
    for s in (-1, 1):                                        # Dachbahnen: durchhängend, Randstreifen, Zackensaum
        P = lambda i, j: (s * W * (j / nv) ** 1.0, lerp(rid(i / nu), YE, j / nv) + sag(j / nv, i / nu), lerp(Z0 - 0.18, Z1 + 0.30, i / nu)); G = [[Vector(P(i, j)) for j in range(nv + 1)] for i in range(nu + 1)]
        def N(i, j): a = G[min(i + 1, nu)][j] - G[max(i - 1, 0)][j]; b = G[i][min(j + 1, nv)] - G[i][max(j - 1, 0)]; m = a.cross(b); return m if m.y > 0 else -m
        for i in range(nu):
            for j in range(nv): c = ST if (i in (0, nu - 1) and k.L < 2) or (nu > 6 and i % 4 == 2 and False) else mul(TU, 0.92 + 0.14 * h('zc', i // 2, s)); both([G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]], [N(i, j), N(i + 1, j), N(i + 1, j + 1), N(i, j + 1)], c, N(i, j))
            if k.L < 2: a, b = G[i][nv], G[i + 1][nv]; m = (a + b) / 2; both([a, b, b + Vector((s * 0.02, -0.12, 0)), m + Vector((s * 0.03, -0.27, 0)), a + Vector((s * 0.02, -0.12, 0))], None, ST if i % 2 == 0 else mul(TU, 1.05), (s, 0.1, 0))
        # Seitenwand, unten beschwert
        for i in range(nu): a, b = G[i][nv], G[i + 1][nv]; k.f('tuch', [Vector((s * (W - 0.10), a.y + 0.03, max(Z0, min(Z1, a.z)))), Vector((s * (W - 0.10), b.y + 0.03, max(Z0, min(Z1, b.z)))), Vector((s * (W + 0.10 + 0.05 * math.sin(i * 2.4 + 2.4)), -0.05, max(Z0, min(Z1, b.z)))), Vector((s * (W + 0.10 + 0.05 * math.sin(i * 2.4)), -0.05, max(Z0, min(Z1, a.z))))], None, mul(TU, 0.86 + 0.1 * h('zs', i, s)), (s, 0.1, 0), True)
    gy = lambda t, u: lerp(rid(u), YE + 0.03, t) + sag(t, u) - 0.012      # Giebelkante folgt dem durchhängenden Dach
    for s in (-1, 1):
        for j in range(nv):
            t0, t1 = j / nv, (j + 1) / nv; k.f('tuch', [(s * lerp(0, W + 0.10, t0), -0.05, Z0), (s * lerp(0, W + 0.10, t1), -0.05, Z0), (s * lerp(0, W - 0.10, t1), gy(t1, 0.05), Z0), (s * lerp(0, W - 0.10, t0), gy(t0, 0.05), Z0)], None, mul(TU, 0.8 + 0.05 * (j % 2)), (0, 0, -1), True)
    for s in (-1, 1):                                        # zurückgeschlagene Eingangsbahnen mit Falten
        n = (7, 3, 1)[k.L]; yb = 1.25
        for i in range(n):
            t0, t1 = i / n, (i + 1) / n; f = lambda t, y: (s * lerp(lerp(0.0, 1.18, smooth(YR, yb, y)) if y > yb else lerp(1.35, 1.18, y / yb), W - 0.10 + (0.22 * (1 - y / yb) if y < yb else 0), t), 0, Z1 + 0.09 * math.sin(t * 13 + s) * (1 - t) * (1 if k.L == 0 else 0))
            top = lambda t: gy(t, 0.95); a, b = f(t0, yb), f(t1, yb); c, d = f(t0, 0), f(t1, 0); q0, q1 = (s * lerp(0.02, W - 0.1, t0), top(t0), Z1), (s * lerp(0.02, W - 0.1, t1), top(t1), Z1); ya = min(yb, top(t0) - 0.05), min(yb, top(t1) - 0.05); cc = mul(TU, 0.9 + 0.14 * (i % 2)); both([(a[0], ya[0], a[2]), (b[0], ya[1], b[2]), q1, q0], None, cc, (0, 0, 1)); both([(c[0], -0.04, c[2]), (d[0], -0.04, d[2]), (b[0], ya[1], b[2]), (a[0], ya[0], a[2])], None, mul(cc, 0.95), (0, 0, 1))
        if k.L == 0: k.tube('tuch', [(s * 1.12, 1.27, Z1 + 0.08), (s * 1.35, 1.22, Z1 + 0.14), (s * 1.62, 1.24, Z1 + 0.08)], 0.03, 4, GOLD)
    # Stangen, Abspannung mit Heringen
    stamm(k, (0, -0.3, Z0 + 0.02), (0, YR + 0.22, Z0 + 0.02), 0.055, 0.045, (7, 5, 4)[k.L], 'zmh', ROH, bog=0)
    for s in (-1, 1): stamm(k, (s * 1.70, -0.25, Z1 + 0.16), (-s * 0.13, YR + 0.26, Z1 + 0.10 + 0.05 * s), 0.055, 0.042, (7, 5, 4)[k.L], f'zmv{s}', ROH, bog=0)      # Scherenmast vorn: der Eingang bleibt frei
    if k.L == 0: seilwicklung(k, (0, YR - 0.06, Z1 + 0.10), (0, 0, 1), 0.10, 4)
    k.beam('holz', (0, YR - 0.10, Z0 - 0.25), (0, YR - 0.10, Z1 + 0.35), 0.07, 0.07, 0, ROH) if k.L < 2 else None
    if k.L < 2:
        [k.lathe('tuch', [(0.03, YR + 0.18), (0.085, YR + 0.26), (0.03, YR + 0.34), (0, YR + 0.36)], (7, 5)[k.L], 0, z, tint=GOLD, hard=60) for z in (Z0 + 0.02,)]
        for s in (-1, 1):
            for z in ((Z0 - 0.1, -0.15, Z1 + 0.22) if k.L == 0 else (Z0 - 0.1, Z1 + 0.22)):
                e = (s * 2.42, 0.02, z * 1.06); k.tube('tuch', [(s * (W - 0.02), YE + 0.02, z), e], 0.016, 3, ROPE, False); stamm(k, (s * 2.36, -0.18, z * 1.06), (s * 2.50, 0.20, z * 1.06), 0.035, 0.03, 5, f'zh{s}{z}', ALT, bog=0) if k.L == 0 else None
        for z, d in ((Z0, -1), (Z1 + 0.05, 1)):
            for s in (-1, 1): k.tube('tuch', [(0, YR + 0.14, z), (s * 1.25, 0.02, z + d * 0.55)], 0.016, 3, ROPE, False) if d < 0 else None
        # Teppich, Kiste, Kissen, Feldbett
        k.box('tuch', 0, 0.012, 0.35, 1.5, 0.03, 2.5, 0, (0.26, 0.05, 0.045), '-y'); k.box('tuch', 0, 0.026, 0.35, 1.22, 0.012, 2.2, 0, mul(GOLD, 0.55), '-y'); k.box('tuch', 0, 0.034, 0.35, 1.08, 0.012, 2.04, 0, (0.05, 0.12, 0.14), '-y')
        crate(k, 1.35, 0, -1.35, 0.75, 0.25, tag='zk'); barrel(k, -1.45, 0, 1.15, 0.26, 0.72, seg=(9, 6)[k.L])
        k.box('holz', -1.2, 0.30, -0.75, 0.86, 0.08, 1.9, 0, ROH); [k.box('holz', -1.2 + a * 0.38, 0.13, -0.75 + b * 0.85, 0.08, 0.27, 0.08, 0, ALT, '-y') for a in (-1, 1) for b in (-1, 1)]; k.box('tuch', -1.2, 0.41, -0.62, 0.84, 0.15, 1.62, 0.05 if k.L == 0 else 0, (0.16, 0.22, 0.24)); k.box('tuch', -1.2, 0.45, -1.52, 0.66, 0.17, 0.32, 0.05 if k.L == 0 else 0, (0.60, 0.55, 0.45))
        k.tube('tuch', [(0, YR - 0.12, -0.2), (0, 2.45, -0.2)], 0.012, 3, IRON) if k.L == 0 else None; lantern(k, 0, 2.45, -0.2, 0.7) if k.L == 0 else None
    k.cbox(0.35, 3.8, -W, -0.15, 0, 1.3); k.cbox(0.35, 3.8, W, -0.15, 0, 1.3); k.cbox(4.1, 0.35, 0, Z0, 0, 2.0); k.cbox(0.75, 0.2, 1.68, Z1, 0, 1.5); k.cbox(0.75, 0.2, -1.68, Z1, 0, 1.5); k.anchor('eingang', 0, 0, 2.2)


# ================================================================ Fahnenmast
def fahnenmast(k):
    sg = (14, 8, 5)[k.L]; q = lambda a: rect(-a, a, -a, a)
    k.mould('stein', q(1.0), [(0, -2.5), (0, 0.20), (-0.05, 0.26), (-0.22, 0.26), (-0.22, 0.48), (-0.27, 0.54), (-0.42, 0.54)] if k.L < 2 else [(0, -2.5), (0, 0.26), (-0.42, 0.54)]); k.mould('koralle', q(0.58), [(0, 0.54), (0, 0.66), (-0.08, 0.74), (-0.08, 1.18), (0.0, 1.26), (0.0, 1.38), (-0.10, 1.46), (-0.46, 1.51)] if k.L < 2 else [(0, 0.54), (0, 1.4), (-0.34, 1.5)])
    if k.L == 0:
        for f in range(4):
            with k.at(0, 0.96, 0.50, ry=0) if f == 0 else k.at(math.sin(PI / 2 * f) * 0.50, 0.96, math.cos(PI / 2 * f) * 0.50, ry=PI / 2 * f): k.lathe('tuch', [(0.13, 0.0), (0.11, 0.0)], 3) if False else None; crest(k, 0.36, 0.38) if f == 0 else k.box('koralle', 0, 0, 0.012, 0.5, 0.26, 0.03, 0, mul(TINT['koralle'], 1.12), '-z')
    k.lathe('holz', [(0.17, 1.42), (0.165, 4.0), (0.145, 8.8), (0.13, 10.4), (0, 10.43)] if k.L < 2 else [(0.17, 1.42), (0.13, 10.4)], sg, tint=ROH); k.lathe('holz', [(0.095, 9.3), (0.085, 12.5), (0.055, 15.5)] if k.L < 2 else [(0.095, 9.3), (0.055, 15.5)], sg, 0, 0.21, tint=mul(ROH, 1.15))
    IR = mul(IRON, 1.6)
    if k.L < 2:
        for y, r in ((1.46, 0.22), (2.6, 0.185), (5.2, 0.175), (8.0, 0.165)): k.lathe('tuch', [(r - 0.03, y), (r, y + 0.02), (r, y + 0.14), (r - 0.03, y + 0.16)], sg, tint=IR, hard=30)
        for y in (9.42, 10.25): k.box('tuch', 0, y, 0.10, 0.36, 0.13, 0.52, 0.03 if k.L == 0 else 0, IR)
        k.beam('holz', (-1.0, 10.05, -0.02), (1.0, 10.05, -0.02), 0.10, 0.12, 0.02 if k.L == 0 else 0, ALT) if False else k.beam('holz', (-0.98, 9.85, -0.17), (0.98, 9.85, -0.17), 0.10, 0.12, 0.02 if k.L == 0 else 0, ALT)
        for s in (-1, 1):
            k.tube('tuch', [(s * 0.70, 0.30, -0.70), (s * 0.94, 9.85, -0.17), (s * 0.05, 14.4, 0.17)], 0.018, 3, ROPE, False); k.tube('tuch', [(s * 0.70, 0.30, 0.70), (s * 0.11, 9.3, 0.02)], 0.018, 3, ROPE, False)
            for z in (-0.70, 0.70): k.lathe('tuch', [(0.06, 0.24), (0.06, 0.40), (0.02, 0.44)], 5, s * 0.70, z, tint=IR)
        if k.L == 0:                                        # Webeleinen am hinteren Wantenpaar
            for i in range(1, 9): t = i / 18.0; y = lerp(0.3, 9.85, t); x = lerp(0.70, 0.94, t); z = lerp(-0.70, -0.17, t); k.tube('tuch', [(-x, y, z), (0, y - 0.05, z), (x, y, z)], 0.012, 3, ROPE, False)
        k.tube('tuch', [(0.13, 1.95, 0.16), (0.10, 9.0, 0.36), (0.07, 15.35, 0.30)], 0.013, 3, ROPE, False); k.tube('tuch', [(0.17, 1.95, 0.12), (0.17, 9.0, 0.32), (0.10, 15.35, 0.24)], 0.013, 3, ROPE, False); k.box('holz', 0.20, 1.98, 0.08, 0.07, 0.30, 0.07, 0, ALT); k.box('holz', 0.24, 1.98, 0.08, 0.05, 0.05, 0.05, 0, ALT) if False else None
    k.lathe('tuch', [(0.05, 15.46), (0.11, 15.52), (0.11, 15.58), (0.05, 15.62), (0.13, 15.74), (0.13, 15.82), (0.05, 15.94), (0, 15.97)] if k.L < 2 else [(0.05, 15.4), (0.13, 15.75), (0, 15.97)], (10, 6, 4)[k.L], 0, 0.21, tint=GOLD, hard=60)
    k.cbox(2.0, 2.0, 0, 0, 0, 0.55, True); k.cbox(1.2, 1.2, 0, 0, 0, 1.5); k.anchor('flagge', 0, 15.2, 0.21); k.anchor('flagge_unten', 0, 12.4, 0.21)


# ================================================================ Seilbrücke: Bohlenstück entlang X und Pfostenpaar
def bruecke_seil(k):
    H = 2.0; hy = lambda x: 1.12 - 0.07 * math.sin(PI * (x + H) / (2 * H)); n = (14, 7, 1)[k.L]
    for i in range(n):
        w = 2 * H / n; x = -H + w * (i + 0.5); en = i in (0, n - 1); ln = 1.56 + (0 if en else 0.13 * hs('sb', i)); g = (0.045 + 0.02 * h('sg', i)) if k.L == 0 else 0
        if k.L == 0 and i == 9: ln = 1.02                     # eine Bohle gebrochen
        with k.at(x, -0.035 + (0 if en else 0.010 * hs('sy', i)), 0.24 if (k.L == 0 and i == 9) else (0 if en else 0.03 * hs('sz', i)), ry=0 if en else 0.035 * hs('sr', i) * (k.L == 0), rx=0 if en else 0.02 * hs('st', i) * (k.L == 0)): k.box('holz', 0, 0, 0, w - g, 0.06, ln, 0, mul(TINT['holz'], 0.62 + 0.42 * h('sc', i)), '', 0.022 if k.L == 0 and not en else 0, key=('sb', i))
    rp = 5 if k.L == 0 else 4 if k.L == 1 else 3; m = (8, 4, 1)[k.L]; cc = mul(ROPE, 0.9)
    for s in (-1, 1):
        k.tube('tuch', [(-H, -0.095, s * 0.60), (H, -0.095, s * 0.60)], 0.034, rp, cc) if k.L < 2 else None; k.tube('tuch', [(-H + 2 * H * i / m, hy(-H + 2 * H * i / m), s * 0.83) for i in range(m + 1)], 0.036, rp, ROPE)
        if k.L < 2:
            k.tube('tuch', [(-H + 2 * H * i / (m // 2), 0.56 - 0.03 * math.sin(PI * i / (m // 2)), s * 0.81) for i in range(m // 2 + 1)], 0.022, 3, cc); q = 5 if k.L == 0 else 3
            for i in range(q):
                x = -H + 2 * H * (i + 0.5) / q; k.tube('tuch', [(x, hy(x), s * 0.83), (x + 0.02 * hs('sv', i, s), 0.5, s * 0.815), (x, -0.04, s * 0.78), (x, -0.095, s * 0.60)] if k.L == 0 else [(x, hy(x), s * 0.83), (x, -0.095, s * 0.70)], 0.018, 3, cc, False)
                if k.L == 0: k.lathe('tuch', [(0.02, hy(x) - 0.07), (0.056, hy(x) - 0.04), (0.056, hy(x) + 0.03), (0, hy(x) + 0.055)], 6, x, s * 0.83, tint=mul(ROPE, 1.1))
    k.floor(0, 0, 0.78, 2.0, 90, 0.0); k.anchor('ende_a', -2, 0, 0); k.anchor('ende_b', 2, 0, 0)


def bruecke_mast(k):
    sg = (9, 6, 4)[k.L]; Z = 0.98
    for s in (-1, 1):
        stamm(k, (0.10, -2.5, s * (Z + 0.04)), (0.0, 3.22, s * Z), 0.19, 0.145, sg, f'bm{s}', ROH, 0.34 if k.L < 2 else 0.3, bog=0.004); k.lathe('stein', [(0.42, -2.5), (0.42, 0.02), (0.33, 0.16), (0.12, 0.2)], (9, 6, 4)[k.L], 0.05, s * (Z + 0.02), hard=30)
        if k.L == 0: seilwicklung(k, (0.0, 1.14, s * Z), (0, 1, 0), 0.20, 6); seilwicklung(k, (0.02, 0.10, s * Z), (0, 1, 0), 0.21, 3); seilwicklung(k, (0.0, 2.84, s * Z), (0, 1, 0), 0.20, 4, 'q'); k.lathe('tuch', [(0.13, 2.42), (0.180, 2.44), (0.180, 2.52), (0.13, 2.54)], 9, 0.005, s * Z, tint=mul(IRON, 1.5), hard=30)
        if k.L == 0:
            with k.at(0.05, 0.05, s * (Z + 0.02)): [k.box('stein', math.sin(q) * 0.42, 0, math.cos(q) * 0.42, 0.30, 0.32, 0.26, 0.06, None, '-y', 0.05, key=('bs', s, i)) for i, q in enumerate((0.2, 1.6, 3.0, 4.4))]
        if k.L < 2: k.tube('tuch', [(-0.10, 2.62, s * Z), (-0.75, 0.12, s * (Z + 0.05))], 0.03, (4, 3)[k.L], ROPE, False); k.tube('tuch', [(0.06, 2.66, s * Z), (0.62, 1.42, s * 0.90), (0.80, 1.12, s * 0.83)], 0.026, (4, 3)[k.L], ROPE); stamm(k, (-0.70, -0.5, s * (Z + 0.05)), (-0.80, 0.24, s * (Z + 0.05)), 0.055, 0.05, 5, f'bh{s}', ALT, bog=0)
    k.beam('holz', (0.05, -0.12, -1.25), (0.05, -0.12, 1.25), 0.26, 0.20, 0.03 if k.L == 0 else 0, ALT); n = (3, 1, 1)[k.L]
    for i in range(n): x = lerp(-0.62, 0.62, (i + 0.5) / n); k.box('holz', x, -0.035, 0, 1.24 / n - (0.03 if k.L == 0 else 0), 0.065, 1.58, 0, mul(TINT['holz'], 0.7 + 0.3 * h('bp', i)))
    k.box('stein', -0.30, -1.31, 0, 0.75, 2.4, 1.5, 0, None, '-y')
    stamm(k, (0.0, 2.80, -1.32), (0.02, 2.86, 1.32), 0.105, 0.09, max(4, sg - 2), 'bq', ALT, bog=0.0); lantern(k, 0.0, 2.74, 1.22, 0.62) if k.L < 2 else None
    k.ccirc(0.34, 0.0, Z, 3.4); k.ccirc(0.34, 0.0, -Z, 3.4); k.floor(0, 0, 0.78, 0.62, 90, 0.0); k.anchor('seil_r', 0.0, 1.12, 0.83); k.anchor('seil_l', 0.0, 1.12, -0.83)


W2 = dict(welle=2, big=False)
MODELS = {
    'wachturm_holz': dict(fn=wachturm_holz, view=(0.5, 0.1), view2=(2.7, 0.3), shots=[((4, 1.8, 8), (0, 5.0, 0), 58)], **W2),
    'palisade': dict(fn=palisade, view=(0.5, 0.2), view2=(2.7, 0.25), shots=[((2.5, 1.7, 5), (0, 1.6, 0), 50)], **W2),
    'palisadentor': dict(fn=palisadentor, view=(0.4, 0.15), view2=(2.7, 0.25), shots=[((1.5, 1.8, 8.5), (0, 3.0, 0), 52)], **W2),
    'zelt': dict(fn=zelt, view=(0.5, 0.25), view2=(2.7, 0.35), shots=[((0.8, 1.7, 5.5), (0, 1.2, 0), 50)], **W2),
    'fahnenmast': dict(fn=fahnenmast, view=(0.6, 0.12), view2=(2.6, 0.2), shots=[((2.0, 1.8, 4.2), (0, 1.5, 0), 50)], **W2),
    'bruecke_seil': dict(fn=bruecke_seil, view=(0.6, 0.35), view2=(2.7, 0.2), shots=[((-3.2, 1.7, 0.3), (0, 0.3, 0), 55)], **W2),
    'bruecke_mast': dict(fn=bruecke_mast, view=(0.9, 0.25), view2=(4.0, 0.25), shots=[((3.0, 1.7, 2.4), (0, 0.7, 0), 50)], **W2),
}
