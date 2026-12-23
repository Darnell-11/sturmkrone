# Insel-Kit 6.0 – BAU, Welle 4: Mauerturm, Trockenmauer, Holzzaun, Säulenreihe, Steg-Modul und Stegkopf, Laternenmast, Netzgestell
from kitlib import *
from parts import *
from hausbau import *
from bau_lager import stamm, ROH, ALT
from bau_ruinen import quader, schutt, saeule
from bau_welle1 import bosses, av

SLIT = (1.0, 0.62, 0.28)
NASS = mul(TINT['holz'], 0.34)     # Holz unter der Wasserlinie: dunkel, veralgt


def wickel(k, x, y0, z, r, n, tag, tint=None, p=0.056, rx=0.0, rz=0.0):
    """Tauwicklung um einen senkrechten Stamm: n runde Lagen als Drehkörper (y0 = Unterkante)"""
    if k.L: return
    pr = [(r - 0.03, 0.0)]
    for i in range(n): a = i * p; e = 0.004 * hs(tag, i); pr += [(r + 0.018 + e, a + p * 0.26), (r + 0.018 + e, a + p * 0.74), (r - 0.006, a + p)]
    with k.at(x, y0, z, rx=rx, rz=rz): k.lathe('tuch', pr + [(r - 0.03, n * p + 0.002)], 10, tint=tint or ROPE, hard=75)


def glatt(P, m=3):
    """Catmull-Rom: m Zwischenschritte je Abschnitt"""
    P = [Vector(p) for p in P]; Q = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]; o = []
    for i in range(1, len(Q) - 2):
        a, b, c, d = Q[i - 1:i + 3]
        for j in range(m): t = j / m; o.append((b * 2 + (c - a) * t + (a * 2 - b * 5 + c * 4 - d) * t * t + (b * 3 - a - c * 3 + d) * t ** 3) * 0.5)
    return [tuple(p) for p in o + [P[-1]]]


# ================================================================ Mauerturm: schließt links und rechts an die Seemauer an
def mauerturm(k):
    seg = (28, 14, 8)[k.L]; R = 3.2; H = PI * R; ST = TINT['stein']
    VB = 2.72; r = lambda v: 3.31 - 0.010 * max(0.0, v - VB) + (0.055 * (VB - v) if v < VB else 0)
    S = Cyl(r, R); q90 = PI / 2 * R
    ops = [dict(kind='rect', u=a * R, v=v, w=0.24, h=1.25, depth=0.5, pane='licht' if l else 'stein', ptint=SLIT if l else (0.02, 0.02, 0.02)) for a, v, l in ((0.0, 3.45, 0), (0.62, 6.9, 1), (-0.62, 6.9, 1), (0.0, 8.0, 0), (PI - 0.55, 7.2, 1), (-PI + 0.6, 3.6, 0), (PI - 0.6, 3.6, 1))]
    # Türen auf den Wehrgang (y = 5,8), Achse 0,45 m hinter der Mauermitte; Zugang unten auf der Innenseite
    wd = [dict(kind='arch', u=s * (q90 + 0.14 * R), v=5.82, w=0.98, h=2.05, depth=0.34, pane='holz', ptint=DARK) for s in (-1, 1)]
    td = dict(kind='arch', u=H - 0.001, v=0.06, w=1.2, h=2.2, depth=0.36, pane='holz', ptint=DARK)
    o = (ops + wd) if k.L < 2 else [q for q in ops if q['pane'] == 'licht'][:3]
    # Wand läuft von −π bis π; die Tür unten liegt auf der Naht, darum wird die Abwicklung um 90° versetzt
    off = -q90; T = lambda u: u if u >= off - H else u + 2 * H
    def dreh(q): u = q['u']; u = u - 2 * H if u > H + off else u; return dict(q, u=u)
    o = [dreh(q) for q in (o + ([td] if k.L < 2 else []))]
    k.wall('stein', S, [(off - H, -2.5), (off + H, -2.5), (off + H, 10.12), (off - H, 10.12)], o, (0.0, VB, 5.5, 8.6) if k.L < 2 else (VB,), [off + H * (2 * i / seg - 1) for i in range(1, seg)])
    if k.L == 0:
        for q in o:
            if q['kind'] == 'arch': continue
            with k.on(S, q['u'], q['v']):
                k.ashlar('koralle', 0, q['h'] + 0.11, 0.72, 0.24, 0.08, 0.03, None, -0.05); k.ashlar('koralle', 0, -0.1, 0.66, 0.2, 0.09, 0.03, None, -0.05)
                for t in (-1, 1): k.ashlar('koralle', t * 0.22, q['h'] / 2, 0.2, q['h'] - 0.02, 0.06, 0, None, -0.05, sides='lr')
    for i, q in enumerate(o):
        if q['kind'] == 'arch': door_dec(k, S, q, tint=(0.20, 0.13, 0.085), leaves=1, tag=f'mt{i}', step=False, plain=k.L > 0, bw=0.22)
    # Quaderkranz am Fuß
    if k.L == 0:
        for lay in range(4):
            m = 19
            for i in range(m):
                a = 2 * PI * (i + 0.5 * (lay % 2)) / m; y = 0.29 + 0.585 * lay; w = 1.12 + hs('mq', lay, i) * 0.05
                if abs(math.remainder(a - PI, 2 * PI)) < 0.40: continue
                with k.at(0, y, 0, ry=a): k.ashlar('stein', 0, 0, w, 0.54, r(y) + 0.10 + 0.025 * hs('mo', lay, i), 0.05, mul(ST, 1 + hs('mc', lay, i) * 0.14), r(y) - 0.09, 0.012)
    ring = lambda y0, p, hard=40, role='koralle': k.lathe(role, p, seg, 0, 0, hard=hard)
    q = r(VB); ring(0, [(q - 0.02, VB - 0.13), (q + 0.13, VB - 0.05), (q + 0.16, VB + 0.07), (q + 0.10, VB + 0.19), (q - 0.03, VB + 0.25)] if k.L < 2 else [(q - 0.02, VB - 0.15), (q + 0.16, VB + 0.05), (q - 0.03, VB + 0.25)])
    # Kordon: Wulst wie an der Seemauer (5,18 … 5,58), darüber die Platte in Höhe des Wehrgangs
    q = r(5.5); ring(0, [(q - 0.01, 5.18), (q + 0.10, 5.20), (q + 0.17, 5.28), (q + 0.19, 5.38), (q + 0.17, 5.48), (q + 0.10, 5.57), (q + 0.07, 5.60), (q + 0.07, 5.79), (q - 0.01, 5.80)] if k.L < 2 else [(q - 0.01, 5.18), (q + 0.18, 5.38), (q + 0.05, 5.80)])
    bosses(k, S, off - H + 0.4, off + H - 0.4, 3.2, 9.3, 40, 'mt', [av(x, 0.45) for x in o] + [(s * q90 + (0 if s < 0 else -2 * H), 1.6, 5.5, 0.55) for s in (-1, 1)])
    # Konsolenkranz und Brüstung
    rt = r(9.9); ro = 3.74; m = (22, 11)[k.L] if k.L < 2 else 0
    for i in range(m):
        with k.at(0, 0, 0, ry=2 * PI * (i + 0.5) / m):
            k.box('koralle', 0, 9.94, rt + 0.14, 0.34, 0.32, 0.60, 0.05, None, '-z +y')
            if k.L == 0: k.box('koralle', 0, 9.64, rt + 0.03, 0.30, 0.32, 0.34, 0, None, '-z +y')
    k.lathe('stein', [(rt - 0.05, 10.06), (ro, 10.10), (ro, 11.10)] if k.L < 2 else [(rt, 9.6), (ro, 10.1), (ro, 11.10)], seg, hard=20)
    k.lathe('koralle', [(ro, 11.06), (ro + 0.09, 11.10), (ro + 0.09, 11.22), (ro - 0.02, 11.26), (ro - 0.60, 11.26)] if k.L < 2 else [(ro, 11.06), (ro + 0.09, 11.24), (ro - 0.6, 11.26)], seg, hard=20)
    Y = 10.4; ri = ro - 0.58; k.lathe('stein', [(ri, 11.24), (ri, Y)], seg, hard=20)
    if k.L == 0:                                              # Plattenbelag in zwei Ringen um die Luke
        k.lathe('stein', [(ri, Y - 0.02), (0.0, Y - 0.02)], seg, tint=mul(ST, 0.45))
        for a, (r0, r1, n) in enumerate(((0.72, 1.92, 9), (1.95, ri - 0.01, 16))):
            for i in range(n):
                t0, t1 = 2 * PI * (i + 0.5 * a) / n, 2 * PI * (i + 1 + 0.5 * a) / n; g = 0.012; y = Y + 0.010 * hs('mp', a, i); p = lambda t, q, y=y: (math.sin(t) * q, y, math.cos(t) * q); mid = (t0 + t1) / 2; c = mul(ST, 1.05 + 0.14 * hs('mpc', a, i))
                k.f('stein', [p(t0 + g / r0, r0), p(t1 - g / r0, r0), p(t1 - g / r1, r1), p(mid, r1), p(t0 + g / r1, r1)], None, c, (0, 1, 0))
        k.box('koralle', 0, Y + 0.02, 0, 1.36, 0.14, 1.36, 0.03, None, '-y')
        for i in range(5): k.box('holz', -0.46 + 0.23 * i, Y + 0.10, 0, 0.215, 0.07, 1.10, 0, mul(DARK, 1.2 + 0.4 * hs('lk', i)), '-y')
        for z in (-0.36, 0.36): k.box('tuch', 0, Y + 0.145, z, 1.08, 0.025, 0.09, 0, IRON, '-y')
        k.tube('tuch', [(0.30 + 0.09 * math.cos(2 * PI * i / 8), Y + 0.165, 0.09 * math.sin(2 * PI * i / 8)) for i in range(9)], 0.016, 4, IRON, False)
    else: k.lathe('stein', [(ri, Y), (0.0, Y)], seg)
    mz = (13, 13, 8)[k.L]
    for i in range(mz):
        with k.at(0, 11.24, 0, ry=2 * PI * (i + 0.5) / mz):
            hq = 0.80 * (1 + hs('mh', i) * 0.05); k.box('stein', 0, hq / 2, ro - 0.30, 1.12, hq, 0.60, 0, mul(ST, 1 + hs('mz', i) * 0.12), '-y' + (' +y' if k.L < 2 else ''), j=0.02)
            if k.L < 2: k.box('koralle', 0, hq + 0.06, ro - 0.30, 1.24, 0.14, 0.74, 0.035)
    if k.L < 2:                                               # Laterne neben der unteren Tür, Eisenkorb auf der Plattform
        lantern_wall(k, S, dreh(dict(u=H - 1.15))['u'], 3.35, 0.42, 1.0)
        with k.at(1.9, Y, -1.5):
            k.lathe('tuch', [(0.17, 0.72), (0.30, 0.86), (0.33, 1.08), (0.29, 1.08), (0.26, 0.90), (0, 0.84)], (10, 6)[k.L], tint=mul(IRON, 1.5), hard=30)
            for i in range(3): a = 2 * PI * i / 3; k.beam('tuch', (math.sin(a) * 0.34, 0.0, math.cos(a) * 0.34), (math.sin(a) * 0.12, 0.92, math.cos(a) * 0.12), 0.05, 0.05, 0, mul(IRON, 1.4))
            for i in range(6 if k.L == 0 else 0): k.box('glut' if i % 2 else 'holz', 0.13 * hs('kf', i), 0.98 + 0.02 * i, 0.13 * hs('kg', i), 0.16, 0.13, 0.15, 0.03, None if i % 2 else (0.03, 0.025, 0.02), '-y', 0.02)
            k.lamp(0, 1.15, 0, 'fire')
    k.ccirc(3.5, 0, 0, 11.24); k.anchor('flagge', 0, round(Y + 0.14, 2), 0); k.anchor('mauer_l', -3.3, 5.8, 0); k.anchor('mauer_r', 3.3, 5.8, 0); k.anchor('tuer', 0, 0.1, -3.6)


# ================================================================ Trockenmauer: Lagen greifen über die Modulgrenze, damit keine senkrechte Fuge entsteht
def _stein(k, x0, x1, y0, y1, zf, zi, s, tag, T, frei=False):
    """Bruchstein: unregelmäßiges Fünf- bis Siebeneck mit gewölbter Stirn; s = Seite (±1)"""
    w, hh = x1 - x0, y1 - y0; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2; n = 7 if w > hh * 1.15 else 6; ph = 0.4 * hs(tag, 'ph'); P = []
    for i in range(n):
        a = 2 * PI * (i + 0.5) / n + ph; e = 0.36                      # Superellipse: füllt das Feld, runde Ecken
        c_, s_ = math.cos(a), math.sin(a); u = math.copysign(abs(c_) ** e, c_) * w / 2; v = math.copysign(abs(s_) ** e, s_) * hh / 2; f = 1 - 0.13 * h(tag, i); P.append((cx + u * f, cy + v * f))
    b = 0.028 + 0.03 * h(tag, 'b'); z = zf + 0.030 * hs(tag, 'z'); c = mul(T, 1 + 0.24 * hs(tag, 'c')); warm = 0.05 * hs(tag, 'w'); c = (c[0] * (1 + warm), c[1], c[2] * (1 - warm)); m = (cx + 0.03 * hs(tag, 'mx'), cy + 0.03 * hs(tag, 'my'), s * z)
    A = [(lerp(m[0], p[0], 0.70), lerp(m[1], p[1], 0.70), s * (z - 0.010 - 0.016 * h(tag, 'k', i))) for i, p in enumerate(P)]; B = [(p[0], p[1], s * (z - b - 0.03)) for p in P]; C = [(p[0], p[1], s * zi) for p in P]
    k.f('stein', A, None, c, (0, 0, s))
    if frei: k.f('stein', C, None, mul(c, 0.7), (0, 0, -s))
    for i in range(n):
        j = (i + 1) % n; o = ((P[i][0] + P[j][0]) / 2 - cx, (P[i][1] + P[j][1]) / 2 - cy, 0); na, nb = (o[0] * 1.2, o[1] * 1.2, s * 0.30), (o[0], o[1], s * 0.05)
        k.f('stein', [A[i], A[j], B[j], B[i]], None, c, na); k.f('stein', [B[i], B[j], C[j], C[i]], None, mul(c, 0.8), nb)


def trockenmauer(k):
    k.moss = 1.0; k.grime = 1.1; T = mul(TINT['stein'], 0.93); X = 2.0; top = 0.88; zf = lambda y: 0.37 - 0.075 * clamp(y / top)
    rows = [0.0, 0.27, 0.49, 0.70, top] if k.L < 2 else [0, top]
    k.box('stein', 0, -1.27, 0, 4.0, 2.46, 0.66, 0, mul(T, 0.85), '-y')
    if k.L == 2:
        k.box('stein', 0, 0.44, 0, 4.0, 0.88, 0.72, 0, T, '-y +y', top=(1, 0.85))
        for i in range(3): k.box('stein', lerp(-X, X, (i + 0.5) / 3), 0.96, 0, 4.0 / 3 - 0.02, 0.17, 0.72, 0, mul(T, 1.05 + 0.2 * hs('tl', i)), '-y')
    else:
        k.box('stein', 0, 0.43, 0, 3.92, 0.98, 0.46, 0, mul(T, 0.34), '-y')           # dunkler Kern hinter den Fugen
        if k.L == 0:                                          # Stirnseiten: Binder, im Verbund verdeckt
            for e in (-1, 1):
                for l in range(4):
                    m = 0.05 * hs('te', e, l); y0, y1 = rows[l] + 0.008, rows[l + 1] - 0.008
                    for a, b in ((-0.22, m - 0.006), (m + 0.006, 0.22)): k.box('stein', e * 1.94, (y0 + y1) / 2, (a + b) / 2, 0.11, y1 - y0, b - a, 0.03, mul(T, 1 + 0.24 * hs('tf', e, l, a)), '-x -y' if e > 0 else '+x -y', 0.012)
        for s in (1, -1):
            for l in range(4):
                y0, y1 = rows[l], rows[l + 1]; ov = (0.13, -0.10, 0.06, -0.15)[l] * s; x = -X + ov; e = X + ov; n = max(3, int(round(4.0 / ((0.46, 0.34, 0.40, 0.31)[l] * (1.0 if k.L == 0 else 1.9))))); xs = [x] + [lerp(x, e, (i + 0.42 * hs('tx', s, l, i)) / n) for i in range(1, n)] + [e]
                for i in range(n):
                    a, b = xs[i] + 0.004, xs[i + 1] - 0.004; rnd = a < -X + 0.01 and ov < 0 or b > X - 0.01 and ov > 0; zi = 0.01 if rnd else 0.21; d0 = 0.028 * hs('ty', s, l, i) if 0 < l else -0.14; d1 = 0.028 * hs('ty', s, l + 1, i); z = zf((y0 + y1) / 2) + 0.02
                    if k.L == 1: k.box('stein', (a + b) / 2, (y0 + y1) / 2, s * (z + 0.2) / 2, b - a, y1 - y0 - 0.01, z - 0.2, 0, mul(T, 1 + 0.24 * hs('tc', s, l, i)), '-z -y' if s > 0 else '+z -y', 0.02); continue
                    if b - a > 0.44 and l in (1, 2) and h('tt', s, l, i) < 0.5:       # breites Feld: großer Stein plus zwei Zwickel übereinander
                        c = lerp(a, b, 0.60 if h('tq', l, i) < 0.5 else 0.40); m = (y0 + y1) / 2; big, kl = ((a, c), (c, b)) if c - a > b - c else ((c, b), (a, c)); _stein(k, *big, y0 + d0, y1 + d1, z, zi, s, f't{s}{l}{i}', T, rnd); _stein(k, *kl, y0, m, z, zi, s, f't{s}{l}{i}u', T, rnd); _stein(k, *kl, m, y1, z, zi, s, f't{s}{l}{i}o', T, rnd)
                    else: _stein(k, a, b, y0 + d0, y1 + d1, z, zi, s, f't{s}{l}{i}', T, rnd)
        # Deckplatten: ungleich breit, überlappend verkantet, einzelne hochkant
        x = -X + 0.09; e = X + 0.09; w = [0.62, 0.50, 0.74, 0.46, 0.66, 0.48, 0.54] if k.L == 0 else [1.0, 1.0, 1.0, 1.0]; q = 4.0 / sum(w)
        for i, b in enumerate(w):
            b *= q; hh = 0.12 + 0.05 * h('dh', i); d = 0.74 + 0.10 * hs('dd', i)
            with k.at(x + b / 2, top + hh / 2 - 0.005 + 0.012 * hs('dy', i), 0.03 * hs('dz', i), rz=0.03 * hs('dr', i), rx=0.045 * hs('dx', i), ry=0.05 * hs('du', i)): k.box('stein', 0, 0, 0, b - 0.015, hh, d, 0.035 if k.L == 0 else 0, mul(T, 1.10 + 0.22 * hs('dc', i)), '', 0.032, key=('dk', i))
            x += b
        if k.L == 0:                                          # Bruchstücke am Fuß
            for i, (a, z) in enumerate(((-1.4, 0.50), (0.35, -0.52), (1.25, 0.47), (-0.45, 0.49), (1.62, -0.48))):
                with k.at(a, 0.03, z, ry=3 * h('bf', i), rx=0.3 * hs('bg', i)): k.box('stein', 0, 0, 0, 0.17 + 0.1 * h('ba', i), 0.13, 0.15, 0.03, mul(T, 1 + 0.2 * hs('bc', i)), '-y', 0.03, key=('bs', i))
    k.cbox(4.0, 0.78, 0, 0, 0, 1.03, True)


# ================================================================ Weidezaun
def holzzaun(k):
    k.moss = 0.5; G = mul((0.40, 0.35, 0.29), 0.95); sg = (8, 5, 3)[k.L]
    for i, x in enumerate((-2.0, 0.0)):
        stamm(k, (x, -0.5, 0.0), (x + 0.04 * hs('zp', i), 1.12 + 0.05 * h('zh', i), 0.03 * hs('zz', i)), 0.085, 0.068, sg, f'zp{i}', G, 0.06 if k.L < 2 else 0, 0.01)
        if k.L == 0:
            for q in range(3): a = 2.1 * q + i; k.box('stein', x + math.sin(a) * 0.12, 0.02, math.cos(a) * 0.12, 0.16, 0.12, 0.13, 0.04, mul(TINT['stein'], 0.62 + 0.25 * h('zs', i, q)), '-y', 0.035)
    for j, (y, z) in enumerate(((0.44, 0.085), (0.90, 0.075))):
        for i in range(2):                                    # Stangen stoßen über den Pfosten; Höhe an x = −2, 0, 2 gleich, damit Module anschließen
            x0, x1 = -2.0 + 2 * i, 2.0 * i; s = -1 if (i + j) % 2 else 1; ov = 0.10 if k.L < 2 else 0; a, b = ((0.052, 0.040) if (i + j) % 2 else (0.042, 0.054)) if k.L < 2 else (0.05, 0.05)
            stamm(k, (x0 - ov, y + 0.02 * s, z * s), (x1 + ov, y - 0.02 * s, z * s), a, b, max(3, sg - 2), f'zq{j}{i}', mul(G, 1.12), 0, 0.045)
            if k.L == 0:                                      # Kreuzbund um Pfosten und Stange
                for t in (-1, 1): m = 10; W = lambda q: 2 * PI * q / m - s * PI / 2; k.tube('tuch', [(x0 + 0.01 + math.cos(W(q)) * 0.098, y + 0.01 + t * (0.075 * math.cos(W(q)) + 0.026 * (q / m - 1)), 0.040 * s + math.sin(W(q)) * (0.122 + 0.006 * t)) for q in range(2 * m + 1)], 0.0145, 4, mul(ROPE, 0.85 + 0.1 * t))
    if k.L == 0: stamm(k, (-1.52, 0.06, 0.03), (-0.62, 0.98, -0.02), 0.034, 0.026, 5, 'zd', mul(G, 0.9), 0, 0.03)
    k.cbox(4.0, 0.22, 0, 0, 0, 1.1, True)


# ================================================================ Säulenreihe
def _trommel(k, a, b, r0, r1, tag, tint, n=10, broken=False):
    """liegende kannelierte Trommel von a nach b"""
    a, b = Vector(a), Vector(b); d = (b - a).normalized(); u = d.cross(Vector((0, 1, 0.01))).normalized(); v = d.cross(u); sg = (2 * n, 8, 6)[k.L]; ph = h(tag) * 6; c = mul(tint, 1 + 0.12 * hs(tag, 'c')); R = []
    for e, (p, r) in enumerate(((a, r0), (b, r1))): R.append([p + (u * math.cos(ph + 2 * PI * i / sg) + v * math.sin(ph + 2 * PI * i / sg)) * r * ((1.0 if i % 2 == 0 else 0.885) if k.L == 0 else 0.97) + (d * (0.30 * h(tag, 'j', i // 2)) if broken and e else Vector((0, 0, 0))) for i in range(sg)])
    for i in range(sg): j = (i + 1) % sg; m = ph + 2 * PI * (i + 0.5) / sg; k.f('marmor', [R[0][i], R[0][j], R[1][j], R[1][i]], None, c, u * math.cos(m) + v * math.sin(m))
    k.f('marmor', R[0], None, mul(c, 0.85), -d)
    for i in range(sg): k.f('marmor', [R[1][i], R[1][(i + 1) % sg], b + d * (0.10 if broken else 0)], None, mul(c, 0.85), d)


def saeulen(k):
    k.moss = 0.85; k.grime = 1.25; M = mul(TINT['marmor'], 0.90); KO = mul(TINT['koralle'], 0.88); z0 = -0.75; p = rect(-5.95, 5.95, z0 - 0.95, z0 + 0.95); q = rect(-5.6, 5.6, z0 - 0.62, z0 + 0.62)
    k.mould('koralle', p, [(-0.05, -2.5), (-0.05, 0.20), (-0.09, 0.235)] if k.L == 0 else [(0, -2.5), (0, 0.24)], True, mul(KO, 0.8 if k.L == 0 else 1))
    if k.L == 0:
        for e in range(4): course(k, 'koralle', p[e], p[(e + 1) % 4], -0.06, 0.30, 0.03, 1.3, 0.35, KO, f'sf{e}', 0.045, 0.6)
    for e in range(4): f = (e + 1) % 4; k.f('koralle', [(p[e][0], 0.235, p[e][1]), (p[f][0], 0.235, p[f][1]), (q[f][0], 0.235, q[f][1]), (q[e][0], 0.235, q[e][1])], None, KO, (0, 1, 0))
    k.mould('koralle', q, [(0, 0.2), (0, 0.42), (-0.03, 0.46)] if k.L < 2 else [(0, 0.2), (0, 0.46)], True, KO); nx = 7 if k.L == 0 else 1
    for i in range(nx): a, b = lerp(-5.57, 5.57, i / nx), lerp(-5.57, 5.57, (i + 1) / nx); g = 0.01 if k.L == 0 else 0; y = 0.46 + (0.008 * hs('sp', i) if k.L == 0 else 0); k.f('koralle', [(a + g, y, z0 + 0.59), (b - g, y, z0 + 0.59), (b - g, y, z0 - 0.59), (a + g, y, z0 - 0.59)], None, mul(KO, 1 + 0.12 * hs('spc', i)), (0, 1, 0))
    if k.L == 0: k.f('koralle', [(-5.57, 0.44, z0 + 0.59), (5.57, 0.44, z0 + 0.59), (5.57, 0.44, z0 - 0.59), (-5.57, 0.44, z0 - 0.59)], None, mul(KO, 0.4), (0, 1, 0))
    H = 5.15; Y = 0.45; xs = (-4.65, -1.55, 1.55, 4.65); hq = (H, H, 2.5, H)
    for i, x in enumerate(xs): saeule(k, x, z0, Y, hq[i], 0.46, tag=f'sr{i}', full=i != 2, jag=0.9 if i == 2 else 0, tint=M); k.ccirc(0.62, x, z0, round(Y + hq[i], 2))
    yt = Y + H - 0.02
    def balken(x0, x1, l0, l1, tag):                           # Architrav mit gebrochenen Enden, Leiste und Muschelfries
        po = [(x0, 0), (x1, 0), (x1 + l1, 0.24), (x1 + l1 * 0.55, 0.45), (x1 + l1 * 0.8, 0.70), (x0 - l0 * 0.9, 0.70), (x0 - l0 * 0.35, 0.40), (x0 - l0, 0.18)] if k.L == 0 else [(x0, 0), (x1, 0), (x1 + l1 * 0.7, 0.70), (x0 - l0 * 0.7, 0.70)]
        with k.at(0, yt, z0):
            scheibe(k, 'marmor', po, -0.44, 0.44, M)
            if k.L == 0:
                for s in (1, -1):
                    with k.at(0, 0, 0, ry=0 if s > 0 else PI):
                        a, b = (x0 + 0.05, x1 - 0.05) if s > 0 else (-x1 + 0.05, -x0 - 0.05); k.ashlar('marmor', (a + b) / 2, 0.36, b - a, 0.09, 0.485, 0, M, 0.42)
                        n = max(1, int((b - a) / 0.62))
                        for i in range(n):
                            with k.at(lerp(a, b, (i + 0.5) / n), 0.545, 0.44, rx=PI / 2): k.lathe('marmor', [(0.115, 0.0), (0.105, 0.035), (0.045, 0.018), (0, 0.04)], 8, tint=M, hard=30)
    balken(-5.35, -0.95, 0.0, 0.55, 'a'); balken(4.05, 5.35, 0.45, 0.0, 'b')
    if k.L < 2: k.box('koralle', -3.9, yt + 0.79, z0, 2.5, 0.20, 1.12, 0.05, KO, '', 0.035); quader(k, 'koralle', -4.2, yt + 1.0, z0 - 0.05, 1.0, 0.26, 0.85, 'gk', tint=KO)
    # umgestürzte Säule davor: Trommeln, Kapitell, Splitter
    r = 0.45; y = r - 0.10; P = [(4.85, 1.35), (3.55, 1.22), (2.30, 1.36), (0.95, 1.20), (-0.55, 1.42)]
    for i in range(4 if k.L < 2 else 3):
        a, b = Vector((P[i][0], y, P[i][1])), Vector((P[i + 1][0], y, P[i + 1][1])); d = (b - a).normalized(); L = (b - a).length - (0.03 if i < 2 else 0.22); yaw = 0.10 * hs('ft', i); d = Vector((d.x, 0.03 * hs('fy', i), d.z + yaw)).normalized(); _trommel(k, a, a + d * L, r * (1 - 0.03 * i), r * (1 - 0.03 * (i + 1)), f'fs{i}', M, broken=i == 3)
    with k.at(5.32, 0.26, 1.55, rz=1.25, ry=0.35):
        k.box('marmor', 0, 0, 0, 1.36, 0.20, 1.36, 0.035 if k.L == 0 else 0, M); k.lathe('marmor', [(r * 1.38, 0.10), (r * 1.3, 0.16), (r * 0.98, 0.36), (r * 0.9, 0.48), (0, 0.48)] if k.L < 2 else [(r * 1.38, 0.1), (r * 0.9, 0.48), (0, 0.48)], (14, 8, 6)[k.L], tint=M, hard=30)
    _trommel(k, (-2.35, 0.32, 1.05), (-2.95, 0.36, 1.78), 0.44, 0.43, 'ft', M); schutt(k, [(-1.3, 1.9, 0.55), (-3.9, 1.3, 0.75), (0.4, 2.0, 0.5), (3.0, 2.1, 0.55), (-4.9, 1.7, 0.5), (1.6, 0.55, 0.45), (1.9, 0.75, 0.5)], 'fu', 'marmor', 0.4, 0.8, M)
    k.cbox(11.9, 1.9, 0, z0, 0, 0.45, True); k.cbox(6.3, 0.95, 2.35, 1.30, 0, 0.8, True); k.cbox(1.1, 1.0, -2.65, 1.42, 0, 0.75, True); k.anchor('mitte', 0, 0.46, z0)


# ================================================================ Steg: Module 3,0 × 4,5 m entlang +Z, Bohlen-Oberkante genau 1,45
SY = 1.45


def _pfahl(k, x, z, top, tag, r=0.145, seil=True, haube=True):
    sg = (10, 6, 4)[k.L]; stamm(k, (x + 0.05 * hs(tag, 'x'), -6.0, z + 0.05 * hs(tag, 'z')), (x, 0.35, z), r * 1.10, r, sg, tag + 'u', NASS, 0, 0.004, False); stamm(k, (x, 0.33, z), (x, top, z), r, r * 0.94, sg, tag + 'o', ALT, 0, 0.0, True)
    if k.L == 0:
        for i in range(13):                                   # Seepocken, nach unten dichter
            a = 2.4 * i + h(tag, 'o', i); y = 0.40 - 0.075 * i - 0.10 * h(tag, 'm', i); e = 0.055 + 0.045 * h(tag, 'l', i)
            with k.at(x + math.sin(a) * r, y, z + math.cos(a) * r, ry=a, rz=0.5 * hs(tag, 'q', i)): k.box('stein', 0, 0, 0, e, e, 0.06, 0, mul((0.115, 0.125, 0.095), 0.7 + 0.8 * h(tag, 'n', i)), '-z', 0.018, key=(tag, 'mu', i), top=(0.8, 0.8))
        if seil: wickel(k, x, top - 0.40, z, r * 0.96, 5, tag, rz=0.03 * hs(tag, 'w'))
    if haube and k.L < 2: k.lathe('tuch', [(r * 1.08, top - 0.07), (r * 1.12, top + 0.01), (r * 0.7, top + 0.05), (0, top + 0.065)], sg, x, z, tint=mul(IRON, 1.6), hard=30)


def _belag(k, W, z0, z1, n, tag, traeger, luecke=()):
    """Bohlen quer zur Laufrichtung; Oberseiten eben auf SY, Kanten gefast, Enden ungleich"""
    m = n if k.L == 0 else max(3, n // 3) if k.L == 1 else 1; zs = [z0] + [lerp(z0, z1, (i + 0.26 * hs(tag, 'z', i) * (k.L == 0)) / m) for i in range(1, m)] + [z1]
    for i in range(m):
        a, b = zs[i], zs[i + 1]; g = 0.009 + 0.010 * h(tag, 'g', i) if k.L == 0 else 0.0; e0, e1 = (0.045 * hs(tag, 'e', i, s) if k.L == 0 else 0 for s in (0, 1)); t = 0.06; ga = g if i else 0.009 * (k.L == 0); gb = g if i < m - 1 else 0.009 * (k.L == 0)
        c = mul(TINT['holz'], 0.62 + 0.34 * h(tag, 'c', i)); grau = 0.35 * h(tag, 'gr', i); c = mixc(c, (0.30, 0.28, 0.25), grau)
        k.box('holz', (e1 - e0) / 2, SY - t / 2, (a + ga + b - gb) / 2, W + e0 + e1, t, b - gb - a - ga, 0.012 if k.L == 0 else 0, c)
        if k.L == 0:
            for x in traeger: u, v, g_ = x + 0.02 * hs(tag, 'nx', i, x), (a + b) / 2 + 0.02 * hs(tag, 'nz', i, x), 0.015; k.f('tuch', [(u - g_, SY + 0.006, v - g_), (u + g_, SY + 0.006, v - g_), (u + g_, SY + 0.006, v + g_), (u - g_, SY + 0.006, v + g_)], None, mul(IRON, 1.4), (0, 1, 0))
    for x in traeger: k.box('holz', x, SY - 0.06 - 0.12, (z0 + z1) / 2, 0.16, 0.24, z1 - z0, 0, mul(ALT, 0.9 + 0.2 * hs(tag, 't', x)))


def _tauring(k, x, z, r=0.24, n=3, tag='r'):
    """aufgeschossenes Tau auf den Bohlen"""
    if k.L: return
    ring = [(x + math.sin(2 * PI * i / 12) * (r - 0.018 * i / 12), SY + 0.030 + 0.046 * (i / 12), z + math.cos(2 * PI * i / 12) * (r - 0.018 * i / 12)) for i in range(12 * n, -1, -1)]
    k.tube('tuch', ring + glatt([(x - 0.10, SY + 0.028, z + r + 0.05), (x - 0.25, SY + 0.026, z + r + 0.16), (x - 0.20, SY + 0.026, z + r + 0.36), (x - 0.42, SY + 0.026, z + r + 0.42)], 3), 0.027, 5, mul(ROPE, 1.05))


def steg_modul600(k):
    k.moss = 0.35; tr = (-1.16, 0.0, 1.16); _belag(k, 3.0, 0.0, 4.5, 17, 'sm', tr); Z = 1.0
    for s in (-1, 1): _pfahl(k, s * 1.55, Z, 1.98 if s > 0 else 1.86, f'sp{s}')
    for dz in (-0.19, 0.19) if k.L < 2 else (0.0,): k.beam('holz', (-1.86, SY - 0.42, Z + dz), (1.86, SY - 0.42, Z + dz), 0.24, 0.12, 0.02 if k.L == 0 else 0, ALT)       # Zangen links und rechts der Pfähle
    if k.L < 2:
        k.beam('holz', (-1.52, -1.7, Z + 0.17), (1.52, 0.72, Z + 0.17), 0.17, 0.07, 0, mul(NASS, 1.25)); k.beam('holz', (1.52, -1.7, Z - 0.17), (-1.52, 0.72, Z - 0.17), 0.17, 0.07, 0, mul(NASS, 1.15))
        for s in (-1, 1):
            for t in (-1, 1):
                if k.L == 0: k.box('tuch', s * 1.55, SY - 0.42, Z + t * 0.262, 0.09, 0.09, 0.03, 0, mul(IRON, 1.5), '+z' if t < 0 else '-z')
    _tauring(k, 1.08, 3.35, 0.25, 3, 'mr')
    k.floor(0, 2.25, 1.5, 2.25, 0, SY); k.anchor('ende', 0, SY, 4.5)


def steg_kopf600(k):
    k.moss = 0.35; tr = (-2.15, -0.75, 0.75, 2.15); _belag(k, 5.0, 0.0, 4.5, 17, 'sk', tr); sg = (12, 8, 5)[k.L]
    for z in (0.75, 3.75):
        for s in (-1, 1): _pfahl(k, s * 2.56, z, 1.34 if z < 1 else 1.96, f'kp{s}{z}', seil=z > 1, haube=z > 1)
        for dz in (-0.19, 0.19) if k.L < 2 else (0.0,): k.beam('holz', (-2.86, SY - 0.42, z + dz), (2.86, SY - 0.42, z + dz), 0.24, 0.12, 0.02 if k.L == 0 else 0, ALT)
        if k.L < 2: k.beam('holz', (-2.5, -1.9, z + 0.17), (2.5, 0.72, z + 0.17), 0.17, 0.07, 0, mul(NASS, 1.25)); k.beam('holz', (2.5, -1.9, z - 0.17), (-2.5, 0.72, z - 0.17), 0.17, 0.07, 0, mul(NASS, 1.15))
    _pfahl(k, 0.0, 4.22, 1.36, 'kpm', seil=False, haube=False) if k.L < 2 else None
    # Randbalken und Reibhölzer an der Anlegeseite
    k.beam('holz', (-2.5, SY - 0.20, 4.56), (2.5, SY - 0.20, 4.56), 0.30, 0.12, 0.025 if k.L == 0 else 0, ALT)
    for i, x in enumerate((-2.2, -1.1, 0.35, 2.2)) if k.L < 2 else (): stamm(k, (x, -0.9, 4.72), (x, SY - 0.02, 4.72), 0.105, 0.10, (8, 5)[k.L], f'rh{i}', mul(ALT, 0.85), 0, 0.0)
    for i, x in enumerate((-2.2, -1.1, 0.35, 2.2)) if k.L == 0 else (): k.box('tuch', x, SY - 0.22, 4.74, 0.25, 0.08, 0.20, 0.01, mul(IRON, 1.5), '-z')
    # zwei Poller: Gusseisen auf Holzsockel, mit Tau belegt
    for s in (-1, 1):
        x, z = s * 1.95, 3.85; k.box('holz', x, SY + 0.035, z, 0.62, 0.07, 0.62, 0.02 if k.L == 0 else 0, mul(ALT, 1.2), '-y')
        k.lathe('tuch', [(0.22, SY + 0.07), (0.22, SY + 0.11), (0.15, SY + 0.16), (0.125, SY + 0.30), (0.125, SY + 0.44), (0.20, SY + 0.53), (0.215, SY + 0.60), (0.17, SY + 0.66), (0, SY + 0.68)] if k.L < 2 else [(0.2, SY + 0.07), (0.13, SY + 0.3), (0.21, SY + 0.58), (0, SY + 0.68)], sg, x, z, tint=mul(IRON, 1.7), hard=35)
        if k.L == 0: wickel(k, x, SY + 0.20, z, 0.128, 4, f'pl{s}', rx=0.03); k.tube('tuch', glatt([(x - 0.10 * s, SY + 0.24, z - 0.10), (x - 0.20 * s, SY + 0.16, z - 0.24), (x - 0.30 * s, SY + 0.05, z - 0.42), (x - 0.10 * s, SY + 0.026, z - 0.75), (x - 0.42 * s, SY + 0.026, z - 1.05), (x - 0.75 * s, SY + 0.026, z - 0.90)], 3), 0.026, 5, ROPE); [k.box('tuch', x + a * 0.22, SY + 0.075, z + b * 0.22, 0.05, 0.03, 0.05, 0, IRON, '-y') for a in (-1, 1) for b in (-1, 1)]
        k.ccirc(0.26, x, z, round(SY + 0.68, 2))
    # Leiter zum Wasser: Holme über die Kante gezogen
    lx = -0.38 + 1.55
    if k.L < 2:
        for s in (-1, 1): k.beam('holz', (lx + s * 0.27, -1.6, 4.80), (lx + s * 0.27, SY + 0.0, 4.72), 0.085, 0.085, 0.012 if k.L == 0 else 0, mul(ALT, 1.3)); k.tube('tuch', [(lx + s * 0.27, SY - 0.16, 4.76), (lx + s * 0.27, SY + 0.012, 4.70), (lx + s * 0.27, SY + 0.022, 4.55), (lx + s * 0.27, SY + 0.012, 4.30)], 0.024, 4, mul(IRON, 1.6)) if k.L == 0 else None
        for i in range(9 if k.L == 0 else 5): t = i / (8 if k.L == 0 else 4); y = lerp(-1.45, 1.12, t); k.beam('holz', (lx - 0.29, y, lerp(4.795, 4.735, t)), (lx + 0.29, y, lerp(4.795, 4.735, t)), 0.05, 0.065, 0, mul(ALT, 1.0 + 0.4 * h('ls', i)))
    _tauring(k, -0.55, 1.15, 0.28, 3, 'kr')
    k.floor(0, 2.25, 2.5, 2.25, 0, SY); k.anchor('leiter', round(lx, 2), 0.0, 4.95); k.anchor('poller_l', -1.95, 1.75, 3.85); k.anchor('poller_r', 1.95, 1.75, 3.85); k.anchor('anlegen', 0, 0.0, 5.0)


# ================================================================ Laternenmast
def laternenmast(k):
    IR = mul(IRON, 1.5); sg = (12, 6, 4)[k.L]; q = lambda a: rect(-a, a, -a, a)
    k.mould('stein', q(0.25), [(0, -2.5), (0, 0.30), (-0.03, 0.36), (-0.07, 0.36), (-0.07, 0.50), (-0.12, 0.56), (-0.25, 0.57)] if k.L < 2 else [(0, -2.5), (0, 0.36), (-0.25, 0.57)], True, mul(TINT['stein'], 1.05))
    k.lathe('tuch', [(0.105, 0.55), (0.105, 0.62), (0.07, 0.68), (0.062, 0.92), (0.085, 0.96), (0.085, 1.00), (0.048, 1.05), (0.040, 2.05), (0.062, 2.09), (0.062, 2.14), (0.036, 2.18), (0.030, 3.16), (0.055, 3.19), (0.055, 3.23), (0.022, 3.27), (0.045, 3.32), (0, 3.44)] if k.L == 0 else [(0.10, 0.55), (0.06, 0.95), (0.042, 1.05), (0.032, 3.2), (0, 3.42)], sg, tint=IR, hard=40)
    # Ausleger mit Schnörkeln: zwei Voluten tragen den Arm
    r = (6, 4, 3)[k.L]; k.tube('tuch', glatt([(0.0, 3.05, 0), (0.30, 3.10, 0), (0.60, 3.075, 0), (0.73, 3.10, 0), (0.78, 3.17, 0), (0.73, 3.225, 0), (0.675, 3.19, 0), (0.70, 3.15, 0)], 3) if k.L == 0 else [(0, 3.06, 0), (0.62, 3.08, 0)], 0.022, r, IR)
    if k.L < 2: k.tube('tuch', glatt([(0.02, 2.30, 0), (0.05, 2.45, 0), (0.12, 2.68, 0), (0.24, 2.90, 0), (0.36, 3.02, 0), (0.45, 3.00, 0), (0.45, 2.92, 0), (0.39, 2.90, 0), (0.37, 2.945, 0)], 3) if k.L == 0 else [(0.03, 2.34, 0), (0.20, 2.70, 0), (0.50, 3.05, 0)], 0.018, r, IR)
    if k.L == 0:
        k.tube('tuch', glatt([(0.02, 2.55, 0), (-0.07, 2.66, 0), (-0.12, 2.80, 0), (-0.09, 2.90, 0), (-0.03, 2.95, 0)], 3), 0.013, 5, IR); k.tube('tuch', glatt([(-0.02, 3.05, 0), (-0.15, 3.09, 0), (-0.25, 3.04, 0), (-0.26, 2.95, 0), (-0.19, 2.91, 0), (-0.145, 2.96, 0), (-0.18, 3.00, 0)], 3), 0.016, 5, IR)
        k.box('tuch', 0.0, 1.30, 0.055, 0.07, 0.10, 0.05, 0.012, IR); k.tube('tuch', [(-0.13, 1.30, 0.085), (0.13, 1.30, 0.085)], 0.013, 5, IR); [k.tube('tuch', [((0.045 + 0.008 * j) * math.sin(2 * PI * i / 10) + 0.012 * (j - 1), 1.21 - 0.04 * j * 0.5 + (0.12 + 0.02 * j) * math.cos(2 * PI * i / 10), 0.085 + 0.014 * j) for i in range(11)], 0.010, 4, mul(ROPE, 0.9 + 0.1 * j), False) for j in range(3)]     # Fallklampe mit aufgeschossener Leine
        for a in range(4): k.box('tuch', *(((0.17 if a % 2 else -0.17), 0.505, (0.17 if a > 1 else -0.17))), 0.045, 0.03, 0.045, 0, IRON, '-y')
        for i in range(3): k.tube('tuch', [(0.60 + 0.02 * math.cos(2 * PI * q / 6) * (i % 2), 3.06 - 0.035 * i + 0.022 * math.sin(2 * PI * q / 6), 0.02 * math.cos(2 * PI * q / 6) * ((i + 1) % 2)) for q in range(7)], 0.007, 3, IR, False)
    lantern(k, 0.60, 2.99, 0, 0.98, mul(IRON, 1.5)); k.ccirc(0.30, 0, 0, 0.57); k.ccirc(0.14, 0, 0, 3.3)


# ================================================================ Netzgestell
def _reuse(k, x, z, ry, s=1.0, rz=0.0, y=0.0, tag='r'):
    """Weidenreuse: halbrunder Korb auf Bodenlatten, Reifen, Leisten, dunkler Einlauf"""
    with k.at(x, y, z, ry=ry, rz=rz, s=s):
        W = mul(TINT['holz'], 0.95); a, L = 0.24, 0.40; n = (7, 5, 3)[k.L]; arc = [(math.cos(PI * i / n) * a, 0.04 + math.sin(PI * i / n) * 0.36) for i in range(n + 1)]
        if k.L == 2: [k.f('holz', [(p[0], p[1], -L), (p[0], p[1], L), (q[0], q[1], L), (q[0], q[1], -L)], None, mul(W, 0.7), (p[0] + q[0], p[1] + q[1], 0)) for p, q in zip(arc, arc[1:])]; [k.f('holz', [(p[0], p[1], t * L) for p in arc], None, mul(W, 0.5), (0, 0, t)) for t in (-1, 1)]; return
        for p, q in zip(arc, arc[1:]): i_ = 0.93; E = L - 0.02; k.f('holz', [(p[0] * i_, p[1] * i_, -E), (p[0] * i_, p[1] * i_, E), (q[0] * i_, q[1] * i_, E), (q[0] * i_, q[1] * i_, -E)], None, mul(W, 0.22), (p[0] + q[0], p[1] + q[1], 0))
        for t in (-1, 1):
            k.f('holz', [(p[0] * 0.93, p[1] * 0.93, t * (L - 0.02)) for p in arc], None, mul(W, 0.20), (0, 0, t))
            if k.L == 0: k.tube('tuch', [(math.cos(2 * PI * i / 8) * 0.10, 0.20 + math.sin(2 * PI * i / 8) * 0.10, t * (L - 0.005)) for i in range(9)], 0.012, 3, ROPE, False)
        for i, p in enumerate(arc):                          # Leisten
            k.beam('holz', (p[0], p[1], -L - 0.02), (p[0], p[1], L + 0.02), 0.035, 0.018, 0, mul(W, 0.85 + 0.4 * h(tag, i)), roll=0) if k.L == 0 or i % 2 == 0 else None
        for zz in (-L, 0, L): k.tube('holz', [(p[0] * 1.05, p[1] * 1.04, zz) for p in arc], 0.018, 4 if k.L == 0 else 3, mul(W, 0.8)); k.box('holz', 0, 0.025, zz, 2 * a + 0.06, 0.05, 0.06, 0, mul(W, 0.75))


def netzgestell(k):
    G = mul((0.40, 0.34, 0.27), 0.9); sg = (8, 5, 3)[k.L]; X = 1.95; Y = 2.12
    for s in (-1, 1):                                        # zwei Scherenböcke
        for t in (-1, 1): stamm(k, (s * X, -0.6, t * 0.62), (s * X + 0.02 * t, 2.30, -t * 0.10), 0.062, 0.05, sg, f'ng{s}{t}', G, 0, 0.012)
        k.box('stein', s * X, -1.50, 0, 0.5, 2.0, 1.0, 0, None, '-y')
        if k.L == 0: wickel(k, s * X + 0.005, 1.92, 0.0, 0.088, 4, f'nw{s}', rz=0.05 * s); stamm(k, (s * X - 0.07 * s, 0.62, 0.40), (s * X - 0.07 * s, 0.62, -0.40), 0.035, 0.032, 6, f'nq{s}', G, 0, 0.01)
    stamm(k, (-2.18, Y + 0.06, 0), (2.18, Y + 0.06, 0), 0.055, 0.046, sg, 'no', mul(G, 1.1), 0, 0.012)
    # Netz: hängt über der Stange, vorn lang, hinten kurz; Maschen als dünne Garnstränge, unten in Falten gerafft
    N = mul((0.36, 0.40, 0.36), 0.9); x0, x1 = -1.78, 1.70
    def fl(u, v):                                            # u 0…1 entlang der Stange, v 0…1 von oben nach unten
        durch = 0.16 * math.sin(PI * clamp((u * 3) % 1.0)) * (0.3 + v) ; y = Y + 0.10 - v * (1.52 + 0.24 * math.sin(u * 7 + 0.8)) - durch * 0.5; falte = 0.10 * v * math.sin(u * 22 + 1.4 * math.sin(v * 3)) + 0.05 * v * math.sin(u * 47)
        return (lerp(x0, x1, u) + 0.05 * v * math.sin(u * 9 + 2), y, 0.075 + 0.30 * v ** 1.5 + falte)
    nu, nv = ((44, 7), (16, 3), (6, 1))[k.L]; w = (0.0075, 0.013, 0.05)[k.L]
    def garn(p, q):
        p, q = Vector(p), Vector(q); d = (q - p).normalized(); a = d.cross(Vector((0, 0.2, 1))).normalized() * w; b = d.cross(a).normalized() * w; c = N
        if k.L: k.f('tuch', [p - a, q - a, q + a, p + a], None, c, None, True); return
        for e0, e1 in ((a, b), (b, -(a + b) * 0.7), (-(a + b) * 0.7, a)): k.f('tuch', [p + e0, q + e0, q + e1, p + e1], None, c, e0 + e1)
    for i in range(nu + 1):
        for j in range(nv):
            for s in (-1, 1):
                if not 0 <= i + s <= nu or (i + j) % 2: continue
                garn(fl(i / nu, j / nv), fl((i + s) / nu, (j + 1) / nv))
    if k.L < 2:                                              # hintere kurze Bahn, gerafft über die Stange
        k.tube('tuch', [(lerp(x0, x1, i / 14), Y + 0.115 + 0.022 * hs('nr', i), -0.03 + 0.03 * hs('ns', i)) for i in range(15)] if k.L == 0 else [(x0, Y + 0.12, -0.03), (x1, Y + 0.12, -0.03)], [0.045 + 0.022 * h('nt', i) for i in range(15)] if k.L == 0 else 0.05, 5 if k.L == 0 else 3, mul(N, 0.8))
    m = (12, 6, 3)[k.L]; P = [fl(i / m, 1.0) for i in range(m + 1)]                 # Simm-Leine mit Korken
    k.tube('tuch', P, 0.018 if k.L < 2 else 0.03, 4 if k.L == 0 else 3, mul(ROPE, 1.1), False)
    for i in range(m if k.L < 2 else 0):
        p, q = Vector(P[i]), Vector(P[i + 1]); c = (p + q) / 2; d = (q - p).normalized() * 0.055; k.tube('holz', [c - d, c + d], 0.048, 7 if k.L == 0 else 4, mul((0.62, 0.42, 0.24), 0.85 + 0.3 * h('nk', i)))
    # Reusen und Schwimmer am Fuß
    _reuse(k, 1.12, 0.05, 1.42, 1.0, tag='r1'); _reuse(k, 0.22, -0.16, 1.75, 0.95, tag='r2'); _reuse(k, 0.70, -0.08, 1.60, 0.9, 0.0, 0.42, 'r3') if k.L < 2 else None
    for i, (x, z, r, c) in enumerate(((-1.12, 0.10, 0.15, (0.50, 0.12, 0.06)), (-0.82, -0.18, 0.13, (0.60, 0.50, 0.30)), (-1.42, -0.16, 0.14, (0.10, 0.26, 0.25)))) if k.L < 2 else ():
        k.lathe('tuch', [(0, 0.0), (r * 0.7, r * 0.28), (r, r), (r * 0.7, r * 1.72), (r * 0.2, r * 1.98), (r * 0.2, r * 2.25), (0, r * 2.3)], (10, 6)[k.L], x, z, tint=c, hard=70)
        if k.L == 0: k.lathe('tuch', [(r * 1.0, r * 0.92), (r * 1.05, r), (r * 1.0, r * 1.08)], 10, x, z, tint=mul(c, 1.8), hard=70)
    k.cbox(4.2, 0.66, 0, 0.12, 0, 2.2); k.anchor('netz', 0, 2.1, 0.1)


W4 = dict(welle=4)
MODELS = {
    'mauerturm': dict(fn=mauerturm, big=True, view=(0.62, 0.14), view2=(3.0, 0.35), shots=[((1.4, 1.8, -8.5), (0, 3.0, 0), 58)], **W4),
    'trockenmauer': dict(fn=trockenmauer, view=(0.45, 0.25), view2=(2.7, 0.3), shots=[((1.2, 1.5, 2.6), (0, 0.45, 0), 50)], **W4),
    'holzzaun': dict(fn=holzzaun, view=(0.5, 0.2), view2=(2.7, 0.25), shots=[((-1.0, 1.4, 2.4), (-1.0, 0.55, 0), 50)], **W4),
    'saeulen': dict(fn=saeulen, view=(0.45, 0.18), view2=(2.7, 0.25), shots=[((1.5, 1.7, 6.5), (0.5, 2.0, 0), 58)], **W4),
    'steg_modul600': dict(fn=steg_modul600, view=(0.7, 0.3), view2=(2.5, 0.1), shots=[((0.4, 3.1, -1.6), (0, 1.3, 2.4), 60)], **W4),
    'steg_kopf600': dict(fn=steg_kopf600, view=(0.6, 0.3), view2=(2.5, 0.2), shots=[((-0.5, 3.1, 0.2), (0.4, 1.4, 4.0), 60)], **W4),
    'laternenmast': dict(fn=laternenmast, view=(0.4, 0.1), view2=(2.7, 0.15), shots=[((0.7, 2.5, 1.7), (0.3, 2.8, 0), 45)], **W4),
    'netzgestell': dict(fn=netzgestell, view=(0.5, 0.18), view2=(2.7, 0.25), shots=[((0.6, 1.5, 2.8), (0.3, 1.0, 0), 50)], **W4),
}
