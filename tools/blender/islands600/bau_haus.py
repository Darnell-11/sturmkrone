# Insel-Kit 6.0 – BAU, Welle 2a: Kolonialhäuser, Nordhäuser
from kitlib import *
from parts import *
from hausbau import *
GRUEN = (0.09, 0.19, 0.17); BLAU = (0.08, 0.15, 0.24); ROST = (0.30, 0.09, 0.05)


def _ecken(k, path, y0, y1, idx=None, hq=0.55, a=0.62, b=0.38, out=0.05, tint=None, role='koralle'):
    n = len(path)
    for i in (idx if idx is not None else range(n)):
        p, q, r = path[i], path[i - 1], path[(i + 1) % n]; u = lambda t: ((t[0] - p[0]) / math.hypot(t[0] - p[0], t[1] - p[1]), (t[1] - p[1]) / math.hypot(t[0] - p[0], t[1] - p[1])); k.quoins(p[0], p[1], u(q), u(r), y0, y1, hq if k.L == 0 else hq * 1.4, a, b, out, role, tint, ch=0)


def F(u, v, w=0.95, hh=1.4, kind='rect', lit=True, n=5, **kw): return dict(kind=kind, u=u, v=v, w=w, h=hh, depth=0.24, pane='licht' if lit else 'glas', n=n, **kw)


def _fenster(k, S, ops, tag, **kw):
    for i, o in enumerate(ops):
        if o['pane'] in ('licht', 'glas'): window_dec(k, S, o, tag=f'{tag}{i}', bars=(1, 2), bw=0.13, plain=True, keyst=False, **kw)


# ================================================================ Balkonhaus
def haus_a(k):
    k.flush1 = 1.3; W, ZB, ZF = 3.95, -3.35, 2.1; Y0, Y1, Y2 = 0.45, 3.55, 6.35; ZP = 3.75; path = rect(-W, W, ZB, ZF); L = 2 * W; D = ZF - ZB
    door = dict(kind='arch', u=1.85, v=Y0, w=1.25, h=2.5, depth=0.3, pane='holz', ptint=GRUEN, n=6, bottom=False); bd = dict(kind='rect', u=4.4, v=Y1 + 0.12, w=1.15, h=2.15, depth=0.22, pane='licht', bottom=False)
    fr = [door, F(4.4, 1.35), F(6.5, 1.35, lit=False), F(1.85, 4.35), bd, F(6.5, 4.35)]
    sd = lambda a: [F(D * 0.27, 1.4, 0.85, 1.3, lit=a), F(D * 0.73, 1.4, 0.85, 1.3, lit=not a), F(D * 0.27, 4.35, 0.85, 1.35, lit=not a), F(D * 0.73, 4.35, 0.85, 1.35)]
    bk = [F(1.5, 1.4, 0.85, 1.3), F(6.4, 1.4, 0.85, 1.3, lit=False), F(1.5, 4.35, 0.85, 1.35, lit=False), F(3.95, 4.35, 0.85, 1.35), F(6.4, 4.35, 0.85, 1.35), dict(kind='rect', u=3.95, v=Y0, w=1.0, h=2.15, depth=0.25, pane='holz', ptint=GRUEN, bottom=False)]
    ops = {0: fr, 1: sd(1), 2: bk, 3: sd(0)}
    k.mould('stein', path, [(0.10, -2.5), (0.10, Y0 - 0.08), (0.0, Y0 + 0.03)], True)
    Ss = band_walls(k, 'putz', path, Y0, Y2 + 0.1, 0, (Y1, Y2 - 0.5) if k.L == 0 else (), PUTZ_W, ops)
    _ecken(k, path, Y0 + 0.05, Y2 - 0.12)
    k.mould('koralle', path, [(0, Y1 - 0.10), (0.07, Y1 - 0.06), (0.07, Y1 + 0.06), (0, Y1 + 0.10)] if k.L == 0 else [(0.05, Y1 - 0.1), (0.05, Y1 + 0.1)]) if k.L < 2 else None
    k.mould('koralle', path, [(0, Y2 - 0.22), (0.12, Y2 - 0.12), (0.12, Y2 + 0.02), (0.22, Y2 + 0.10)] if k.L < 2 else [(0, Y2 - 0.2), (0.2, Y2 + 0.1)])
    for i, S in enumerate(Ss): _fenster(k, S, ops[i], f'w{i}', shutters=GRUEN if i < 2 or i == 3 else None)
    door_dec(k, Ss[0], door, tint=GRUEN, bw=0.2, leaves=2, tag='d', step=False, plain=True); door_dec(k, Ss[2], bk[-1], tint=GRUEN, bw=0.14, leaves=1, tag='h', step=False, plain=True) if k.L == 0 else None
    # Vorbau: gemauerte Schwelle, durchgehende Pfosten, Balkon, Pultdach
    X = 3.8; k.mould('stein', [(-X, ZF), (-X, ZP), (X, ZP), (X, ZF)], [(0.08, -2.5), (0.08, Y0 - 0.07), (0.0, Y0)], False, ends=False); k.f('terrakotta', [(-X, Y0, ZP), (X, Y0, ZP), (X, Y0, ZF), (-X, Y0, ZF)], None, None, (0, 1, 0))
    steps(k, 'stein', -2.1, ZP + 0.72, 1.9, 2, 0.15, 0.34); wd = mul(TINT['holz'], 0.72); px = (-3.6, -0.6, 1.5, 3.6); zp = 3.52; yd = Y1 + 0.08
    for x in px:
        if k.L < 2: k.box('koralle', x, Y0 + 0.13, zp, 0.36, 0.26, 0.36, 0.03 if k.L == 0 else 0, None, '-y'); k.box('holz', x, yd - 0.42, zp, 0.30, 0.14, 0.30, 0, wd)
        k.box('holz', x, (Y0 + 5.62) / 2 + 0.1, zp, 0.19, 5.62 - Y0 - 0.2, 0.19, 0.025 if k.L == 0 else 0, wd, '-y +y'); k.cbox(0.3, 0.3, x, zp, 0, 5.6)
        if k.L == 0:
            for s in (-1, 1):
                if abs(x + s * 0.5) < 3.7:
                    k.beam('holz', (x, yd - 0.75, zp), (x + s * 0.52, yd - 0.22, zp), 0.09, 0.10, 0, wd, '-y +y'); k.beam('holz', (x, 4.98, zp), (x + s * 0.50, 5.48, zp), 0.08, 0.10, 0, wd, '-y +y')
    k.box('holz', 0, yd - 0.20, zp, 7.5, 0.22, 0.16, 0, wd); k.box('holz', 0, 5.58, zp, 7.5, 0.18, 0.18, 0, wd)
    if k.L == 0:
        for i in range(13): x = -3.6 + 7.2 * i / 12; k.box('holz', x, yd - 0.19, (ZF + 3.72) / 2, 0.11, 0.18, 3.72 - ZF, 0, mul(wd, 0.9), '-z')
        for i in range(7): k.box('holz', 0, yd - 0.05, ZF + 0.13 + i * 0.235, 7.56 + 0.05 * hs('bb', i), 0.09, 0.222, 0, mul(wd, 1.15 + 0.2 * hs('bp', i)), '-z' if i == 0 else '')
    else: k.box('holz', 0, yd - 0.06, (ZF + 3.7) / 2, 7.5, 0.12, 3.7 - ZF, 0, wd, '-z')
    rl = [((-3.6, zp), (-0.6, zp)), ((-0.6, zp), (1.5, zp)), ((1.5, zp), (3.6, zp)), ((-3.6, zp), (-3.6, ZF)), ((3.6, zp), (3.6, ZF))]
    for j, (a, b) in enumerate(rl):
        A, B = Vector((a[0], 0, a[1])), Vector((b[0], 0, b[1])); u = Vector((0, 1, 0))
        k.beam('holz', A + u * (yd + 0.96), B + u * (yd + 0.96), 0.12, 0.08, 0, wd, '-y +y') if k.L < 2 else k.f('holz', [A + u * yd, B + u * yd, B + u * (yd + 1), A + u * (yd + 1)], None, mul(wd, 0.7), (0, 0, 1) if j < 3 else (1 if j == 4 else -1, 0, 0))
        if k.L == 0:
            k.beam('holz', A + u * (yd + 0.12), B + u * (yd + 0.12), 0.07, 0.07, 0, wd, '-y +y'); n = int((B - A).length / 0.235)
            for i in range(1, n): p = A.lerp(B, i / n); k.box('holz', p.x, yd + 0.54, p.z, 0.05, 0.80, 0.05, 0, mul(wd, 1.1), '-y +y')
    k.slope('ziegel', (-3.95, 5.62, 3.95), (3.95, 5.62, 3.95), (3.95, 6.16, ZF), (-3.95, 6.16, ZF), 4, 10, 0.05, 0.5, 0.02, key='pd', under=('holz', DARK), thick=0.08, ends='lr')
    for s in (-1, 1): k.f('holz', [(s * 3.96, 5.50, 3.95), (s * 3.96, 5.70, 3.95), (s * 3.96, 6.24, ZF), (s * 3.96, 6.04, ZF)], None, DARK, (s, 0, 0), True)
    k.eave_tiles('ziegel', (-3.95, 5.62, 3.95), (3.95, 5.62, 3.95), (0, -0.54, 1.85), 0.50, 0.10, 0.25, key='pe')
    # Walmdach
    e = 0.45; poly_dach(k, 'ziegel', rect(-W - e, W + e, ZB - e, ZF + e), Y2 + 0.12, (-1.7, 8.45, (ZB + ZF) / 2), (1.7, 8.45, (ZB + ZF) / 2), 7, 1.05, 'wd', eave=0.56)
    schornstein(k, 2.3, -1.9, 6.6, 8.75, 0.72, 0.62, 'putz', PUTZ_W)
    ranke(k, Ss[2], 5.15, 0.1, 5.7, 1.5, 'ra', 150); ranke(k, Ss[1], 0.45, 0.1, 4.6, 1.1, 'rs', 70)
    lantern_wall(k, Ss[0], 2.85, 2.55, 0.38, 0.85); blumenkasten(k, Ss[0], 6.5, 1.22, 1.0, 'b1'); blumenkasten(k, Ss[0], 4.4, 1.22, 1.0, 'b2')
    if k.L < 2: barrel(k, 3.2, Y0, 2.6, 0.29, 0.8, seg=8); crate(k, 2.45, Y0, 2.5, 0.55, 0.15, tag='h')
    k.cbox(L, D, 0, (ZB + ZF) / 2, 0, Y2); k.floor(0, (ZF + ZP) / 2, X, (ZP - ZF) / 2, 0, Y0); k.floor(-2.1, ZP + 0.36, 0.95, 0.36, 0, Y0, 0.0); k.anchor('tuer', -2.1, Y0, ZF)


# ================================================================ Eckhaus mit Bogentür
def haus_b(k):
    k.flush1 = 1.3; Y0, Y1, Y2 = 0.42, 3.85, 6.65; path = [(-4.05, 3.45), (1.75, 3.45), (4.05, 1.15), (4.05, -3.45), (-4.05, -3.45)]; ln = lambda i: math.hypot(path[(i + 1) % 5][0] - path[i][0], path[(i + 1) % 5][1] - path[i][1])
    d = ln(1) / 2; door = dict(kind='arch', u=d, v=Y0, w=1.65, h=2.85, depth=0.38, pane='holz', ptint=ROST, n=7, bottom=False); bd = dict(kind='arch', u=d, v=Y1 + 0.14, w=1.1, h=2.2, depth=0.24, pane='licht', n=5, bottom=False)
    A = lambda u, lit=True: F(u, 1.2, 1.25, 1.85, 'arch', lit); O = lambda u, lit=True: F(u, 4.55, 0.92, 1.4, 'seg', lit)
    ops = {0: [A(1.55), A(4.1), O(1.2), O(2.9, False), O(4.6)], 1: [door, bd], 2: [A(1.3, False), A(3.4), O(1.3), O(3.4)], 3: [O(1.4), O(4.05, False), O(6.7), F(1.4, 1.4, 0.85, 1.3), F(6.7, 1.4, 0.85, 1.3, lit=False), dict(kind='rect', u=4.05, v=Y0, w=1.0, h=2.15, depth=0.25, pane='holz', ptint=ROST, bottom=False)], 4: [F(1.7, 1.4, 0.85, 1.3), F(5.2, 1.4, 0.85, 1.3, lit=False), O(1.7), O(5.2)]}
    k.mould('stein', path, [(0.12, -2.5), (0.12, 0.62), (0.02, 0.74)], True)
    Ss = band_walls(k, 'putz', path, Y0, Y2 + 0.1, 0, (Y1, Y2 - 0.5) if k.L == 0 else (), SAND, ops)
    _ecken(k, path, 0.78, Y2 - 0.3, (0, 1, 2, 3), 0.52, 0.55, 0.36)
    k.mould('koralle', path, [(0, Y1 - 0.2), (0.08, Y1 - 0.14), (0.08, Y1), (0.16, Y1 + 0.06), (0.16, Y1 + 0.14), (0, Y1 + 0.2)] if k.L == 0 else [(0.02, Y1 - 0.18), (0.14, Y1), (0, Y1 + 0.18)]) if k.L < 2 else None
    k.mould('koralle', path, [(0, Y2 - 0.35), (0.08, Y2 - 0.3), (0.08, Y2 - 0.12), (0.26, Y2 + 0.02), (0.26, Y2 + 0.12)] if k.L < 2 else [(0, Y2 - 0.3), (0.24, Y2 + 0.1)])
    for i, S in enumerate(Ss): _fenster(k, S, ops[i], f'w{i}', shutters=BLAU if i in (0, 2) else None) if i != 3 or k.L == 0 else None
    door_dec(k, Ss[1], door, tint=ROST, bw=0.27, leaves=2, tag='d', step=False)
    with k.on(Ss[1], d, Y1 + 0.05):                           # Eckbalkon auf Konsolen, Eisengitter
        k.box('koralle', 0, 0.02, 0.50, 2.4, 0.18, 1.0, 0.04 if k.L == 0 else 0, None, '-z')
        if k.L < 2:
            for x in (-0.85, 0.85): k.box('koralle', x, -0.22, 0.32, 0.22, 0.32, 0.64, 0.05 if k.L == 0 else 0, None, '-z +y')
            y = 0.11; rail_iron(k, [(-1.1, y, 0.06), (-1.1, y, 0.90), (1.1, y, 0.90), (1.1, y, 0.06)], 0.98, 0.20, mid=1, r=0.024)
        else: k.f('tuch', [(-1.1, 0.1, 0.95), (1.1, 0.1, 0.95), (1.1, 1.05, 0.95), (-1.1, 1.05, 0.95)], None, mul(SAND, 0.35), (0, 0, 1))
    with k.on(Ss[1], d, 0): steps(k, 'koralle', 0, 0.80, 2.5, 3, Y0 / 3, 0.30)
    # gestreiftes Sonnensegel über den Ladenfenstern
    zf = 3.45; n = 10 if k.L == 0 else 1
    for i in range(n if k.L < 2 else 0):
        x0, x1 = lerp(-3.75, 1.15, i / n), lerp(-3.75, 1.15, (i + 1) / n); c = (0.42, 0.10, 0.07) if i % 2 == 0 and k.L == 0 else (0.72, 0.66, 0.52) if k.L == 0 else (0.56, 0.38, 0.30)
        P = [(x0, 3.42, zf + 0.02), (x1, 3.42, zf + 0.02), (x1, 2.98, zf + 0.72), (x0, 2.98, zf + 0.72)]; Q = [(x0, 2.98, zf + 0.72), (x1, 2.98, zf + 0.72), (x1, 2.72, zf + 1.18), (x0, 2.72, zf + 1.18)]
        k.f('tuch', P, None, c, (0, 1, 0.6), True); k.f('tuch', Q, None, c, (0, 1, 0.6), True); m = (x0 + x1) / 2
        k.f('tuch', [(x0, 2.72, zf + 1.18), (x1, 2.72, zf + 1.18), (x1, 2.56, zf + 1.19), (m, 2.47, zf + 1.19), (x0, 2.56, zf + 1.19)], None, mul(c, 0.9), (0, 0, 1), True)
    if k.L < 2:
        for x in (-3.75, 1.15): k.beam('tuch', (x, 2.2, zf), (x, 2.70, zf + 1.16), 0.035, 0.035, 0, IRON, '-y +y')
        k.beam('tuch', (-3.8, 2.70, zf + 1.16), (1.2, 2.70, zf + 1.16), 0.045, 0.045, 0, IRON)
        for i, x in enumerate((-2.5, 0.05)): k.box('holz', x, 0.86, zf + 0.42, 1.7, 0.08, 0.7, 0, None); [k.box('holz', x + s * 0.72, 0.42, zf + 0.42, 0.09, 0.86, 0.6, 0, DARK, '-y +y') for s in (-1, 1)]
    if k.L == 0:                                              # Auslage: Körbe mit Früchten
        for i in range(8):
            x, z = -3.15 + 0.42 * (i % 4) + (2.55 if i > 3 else 0), zf + 0.42 + 0.12 * hs('ko', i); c = ((0.55, 0.22, 0.05), (0.50, 0.08, 0.05), (0.16, 0.26, 0.06), (0.60, 0.42, 0.08))[i % 4]
            k.lathe('holz', [(0.14, 0.90), (0.19, 1.06)], 7, x, z, tint=mul(TINT['holz'], 1.2)); k.lathe('tuch', [(0.185, 1.03), (0.13, 1.11), (0, 1.15)], 7, x, z, tint=c, hard=80)
    e = 0.48; tr = [(-4.05 - e, 3.45 + e), (1.75 + e * 0.414, 3.45 + e), (4.05 + e, 1.15 + e * 0.414), (4.05 + e, -3.45 - e), (-4.05 - e, -3.45 - e)]
    poly_dach(k, 'ziegel', tr, Y2 + 0.12, (-1.0, 8.95, 0), (1.0, 8.95, 0), 7, 1.05, 'wd', ends={0: 'ab', 1: 'b', 2: 'b', 3: 'ba', 4: 'a'})
    schornstein(k, -2.4, -1.5, 6.9, 9.0, 0.8, 0.62, 'putz', SAND); schornstein(k, 2.6, -2.2, 6.8, 8.6, 0.62, 0.62, 'putz', SAND, 1)
    ranke(k, Ss[3], 2.75, 0.1, 5.9, 1.7, 'rb', 170); lantern_wall(k, Ss[1], d - 1.25, 2.75, 0.42, 0.9); lantern_wall(k, Ss[1], d + 1.25, 2.75, 0.42, 0.9)
    with k.on(Ss[0], 5.25, 3.15): k.box('tuch', 0.15, 0.55, 0.45, 0.05, 0.05, 0.9, 0, IRON, '-z') if k.L < 2 else None; k.box('holz', 0.15, 0.13, 0.50, 0.06, 0.62, 0.72, 0, ROST) if k.L < 2 else None
    k.cbox(8.1, 4.6, 0, -1.15, 0, Y2); k.cbox(5.8, 2.3, -1.15, 2.3, 0, Y2); k.cbox(3.25, 1.6, 2.34, 1.74, 45, Y2) ; k.cbox(5.0, 0.7, -1.25, 3.87, 0, 0.9, True)
    nx = math.sqrt(0.5); k.floor(2.9 + nx * 0.4, 2.3 + nx * 0.4, 1.25, 0.4, 45, Y0, 0.0); k.anchor('tuer', 2.9, Y0, 2.3)


# ================================================================ schmales Haus mit Außentreppe
def haus_c(k):
    k.flush1 = 1.3; X0, X1, ZB, ZF = -2.75, 2.65, -3.5, 2.9; Y0, Y1, Y2 = 0.35, 3.4, 6.5; cx = (X0 + X1) / 2; YR = 9.0; L = X1 - X0; D = ZF - ZB; path = rect(X0, X1, ZB, ZF)
    door = dict(kind='seg', u=1.5, v=Y0, w=1.15, h=2.3, depth=0.3, pane='holz', ptint=BLAU, n=5, bottom=False); sd = dict(kind='rect', u=ZF + 1.95, v=Y1, w=1.05, h=2.15, depth=0.28, pane='holz', ptint=BLAU, bottom=False)
    fr = [door, F(3.75, 1.3, 1.0, 1.4, 'seg'), F(1.45, 4.35, 0.95, 1.45, 'seg'), F(3.95, 4.35, 0.95, 1.45, 'seg', False), F(L / 2, 7.05, 0.72, 1.05, 'arch')]; bk = [F(1.4, 1.4, 0.85, 1.3), F(3.9, 1.4, 0.85, 1.3, lit=False), F(1.4, 4.4, 0.85, 1.35), F(3.9, 4.4, 0.85, 1.35), F(L / 2, 7.1, 0.7, 0.95, 'arch', False)]
    ops = {0: fr, 1: [sd, F(1.4, 4.45, 0.85, 1.3)], 2: bk, 3: [F(1.5, 4.4, 0.85, 1.35, lit=False), F(4.7, 4.4, 0.85, 1.35)]}
    k.mould('stein', path, [(0.10, -2.5), (0.10, 0.85), (0.0, 0.97)], True)
    Ss = []
    for i in range(4):
        a, b = path[i], path[(i + 1) % 4]; S = wallseg(a[0], a[1], b[0], b[1]); g = i % 2 == 0; out = [(0, Y0), (S.L, Y0), (S.L, Y2 + 0.05)] + ([(S.L / 2, YR - 0.16)] if g else []) + [(0, Y2 + 0.05)]
        k.wall('putz', S, out, ops[i], (Y1, Y2 - 0.3) if k.L == 0 else (), (), PUTZ_W); Ss.append(S); _fenster(k, S, ops[i], f'w{i}', shutters=ROST if i in (0, 3) else None) if i in (0, 1, 3) or k.L == 0 else None
    _ecken(k, path, 1.0, Y2 - 0.1, None, 0.55, 0.52, 0.34)
    k.mould('koralle', path, [(0, Y1 - 0.12), (0.08, Y1 - 0.08), (0.08, Y1 + 0.05), (0, Y1 + 0.09)] if k.L == 0 else [(0.05, Y1 - 0.1), (0.05, Y1 + 0.1)]) if k.L < 2 else None
    door_dec(k, Ss[0], door, tint=BLAU, bw=0.18, leaves=1, tag='d', plain=True, step=False); door_dec(k, Ss[1], sd, tint=BLAU, bw=0.16, leaves=1, tag='s', plain=True, step=False); steps(k, 'stein', X0 + 1.5, ZF + 0.62, 1.7, 2, Y0 / 2, 0.31)
    # Giebeldach (First entlang Z), Kranbalken im Giebel
    with k.at(cx, 0, 0, ry=-PI / 2): satteldach(k, 'ziegel', ZB - 0.42, ZF + 0.5, 0, L / 2 + 0.42, Y2 - 0.32, YR, 8, 0.95, 'gd', eave=0.5, barge=mul(TINT['holz'], 0.6))
    if k.L < 2: k.beam('holz', (cx, 8.42, ZF - 0.3), (cx, 8.42, ZF + 1.15), 0.16, 0.2, 0.02, DARK)
    if k.L == 0:
        k.lathe('tuch', [(0.0, 8.02), (0.09, 8.06), (0.09, 8.22), (0, 8.26)], 8, cx, ZF + 0.95, tint=IRON, hard=40); k.tube('tuch', [(cx + 0.09, 8.12, ZF + 0.95), (cx + 0.10, 7.1, ZF + 0.95), (cx + 0.07, 6.35, ZF + 0.95)], 0.02, 4, ROPE); k.tube('tuch', [(cx + 0.07, 6.38, ZF + 0.95), (cx + 0.07, 6.2, ZF + 0.95), (cx + 0.16, 6.1, ZF + 0.95), (cx + 0.24, 6.2, ZF + 0.95)], 0.025, 4, IRON)
    # Außentreppe an +X: 17 Stufen, Podest, Brüstung
    n, run, w = 17, 0.29, 1.3; zs = 3.95; xt = X1 + w / 2; ze = zs - n * run; zl = -3.2; k.box('stein', xt + 0.04, -1.35, (zs + zl) / 2, w + 0.12, 2.3, zs - zl + 0.1, 0, None, '-y')
    steps(k, 'stein', xt, zs, w, n, Y1 / n, run, sides='-x'); k.box('stein', xt, (Y1 - 0.3) / 2, (ze + zl) / 2, w, Y1 + 0.3, ze - zl, 0, None, '-y -x')
    xo = X1 + w; pr = [(zs + 0.05, 0.05), (zs + 0.05, 0.95), (ze, Y1 + 0.92), (zl, Y1 + 0.92), (zl, 0.05)]
    with k.at(xo + 0.13, 0, 0, ry=PI / 2): scheibe(k, 'putz', [(-z, y - (0.35 if y < 0.1 else 0)) for z, y in pr][::-1], -0.13, 0.13, PUTZ_W)
    if k.L < 2:
        k.beam('koralle', (xo + 0.13, 0.99, zs + 0.09), (xo + 0.13, Y1 + 0.96, ze), 0.36, 0.10, 0.02); k.beam('koralle', (xo + 0.13, Y1 + 0.97, ze + 0.05), (xo + 0.13, Y1 + 0.97, zl - 0.05), 0.36, 0.10, 0.02); k.box('putz', xt + 0.05, Y1 + 0.42, zl + 0.1, w, 1.0, 0.2, 0, PUTZ_W, '-y'); k.box('koralle', xt + 0.05, Y1 + 0.97, zl + 0.1, w + 0.1, 0.1, 0.32, 0.02)
        with k.on(Plane(xo + 0.26, -1.9, 1, 0), 0, 0): k.f('holz', [(-0.55, 0.0, 0.015), (0.55, 0, 0.015), (0.55, 1.75, 0.015), (-0.55, 1.75, 0.015)], None, DARK, (0, 0, 1)); jambs(k, 'koralle', 1.1, 0, 1.75, 0.16, -0.03, 0.07, plain=True); k.ashlar('koralle', 0, 1.85, 1.5, 0.22, 0.08, 0.02, None, -0.03)
    # Treppenwange: große Putzfläche zur Straße – Spalier mit Ranke, vergittertes Kellerfenster, Blumenkasten am Podest
    wa = Plane(xo + 0.26, 0.15, 1, 0); ranke(k, wa, 0, 0.05, 2.95, 2.0, 'rw', 190, 1.7); blumenkasten(k, Plane(xo + 0.26, -1.9, 1, 0), 0, 3.35, 1.7, 'pk')
    if k.L < 2:
        with k.on(Plane(xo + 0.26, 2.15, 1, 0), 0, 0.72):
            k.f('glas', [(-0.33, 0, 0.012), (0.33, 0, 0.012), (0.33, 0.62, 0.012), (-0.33, 0.62, 0.012)], None, None, (0, 0, 1)); [k.ashlar('koralle', s * 0.41, 0.31, 0.16, 0.86, 0.07, 0.015, None, -0.02) for s in (-1, 1)]; k.ashlar('koralle', 0, 0.70, 0.98, 0.16, 0.08, 0.015, None, -0.02); k.ashlar('koralle', 0, -0.07, 0.98, 0.14, 0.10, 0.015, None, -0.02)
            if k.L == 0: [k.box('tuch', x, 0.31, 0.05, 0.03, 0.66, 0.03, 0, IRON, '-y +y') for x in (-0.2, 0, 0.2)]
    ranke(k, Ss[2], 5.0, 0.1, 5.4, 1.5, 'rh', 130)
    # Vordach über der Treppentür
    with k.at(X1, 0, -1.95): k.slope('ziegel', (0.95, Y1 + 2.42, 0.85), (0.95, Y1 + 2.42, -0.85), (0, Y1 + 2.86, -0.85), (0, Y1 + 2.86, 0.85), 3, 4, 0.05, 0.5, key='vd', under=('holz', DARK), thick=0.07, ends='lr'); [k.beam('holz', (0.02, Y1 + 1.85, s * 0.72), (0.8, Y1 + 2.36, s * 0.72), 0.09, 0.1, 0, DARK) for s in ((-1, 1) if k.L < 2 else ())]
    # Holzschuppen an −X mit Pultdach, Brennholz und Fässern
    xa = -4.25; wd = mul(TINT['holz'], 0.7); k.box('stein', (xa + X0) / 2 - 0.05, -1.17, -0.6, X0 - xa + 0.2, 2.66, 4.4, 0, None, '-y +x')
    k.slope('ziegel', (xa - 0.25, 2.35, -2.95), (xa - 0.25, 2.35, 1.75), (X0, 3.12, 1.75), (X0, 3.12, -2.95), 4, 5, 0.05, 0.5, key='sd', under=('holz', DARK), thick=0.08)
    for z in (-2.965, 1.765): k.f('holz', [(xa - 0.25, 2.24, z), (xa - 0.25, 2.44, z), (X0, 3.21, z), (X0, 3.0, z)], None, DARK, (0, 0, z), True)
    for z in (-2.6, -0.6, 1.45): k.box('holz', xa + 0.05, 1.24, z, 0.16, 2.2, 0.16, 0, wd, '-y +y'); k.cbox(0.2, 0.2, xa + 0.05, z, 0, 2.3)
    k.box('holz', xa + 0.05, 2.28, -0.6, 0.16, 0.16, 4.3, 0, wd)
    if k.L == 0:
        for r in range(4):
            for c in range(9 - r % 2):
                y, z = 0.27 + r * 0.17, -2.35 + c * 0.19 + 0.09 * (r % 2); q = h('ho', r, c); k.lathe('holz', [(0.088, 0), (0.088, 0.5)], 5, tint=mul(TINT['holz'], 0.8 + 0.4 * q), cap0=True) if False else None
                with k.at(xa + 0.35 + 0.05 * q, y, z, rz=-PI / 2): k.lathe('holz', [(0.0, 0.0), (0.088, 0.0), (0.088, 0.7)], 5, tint=mul(TINT['holz'], 0.7 + 0.5 * q), hard=20, phase=q * 3)
    elif k.L == 1: k.box('holz', xa + 0.72, 0.5, -1.6, 0.7, 0.66, 1.7, 0, wd, '-y')
    if k.L < 2: barrel(k, xa + 0.75, 0.16, 0.35, 0.3, 0.88, seg=9); barrel(k, xa + 0.65, 0.16, 1.05, 0.26, 0.75, seg=8)
    schornstein(k, X0 + 1.0, -1.9, 7.2, 9.15, 0.7, 0.62, 'putz', PUTZ_W); lantern_wall(k, Ss[0], 2.42, 2.5, 0.38, 0.85); lantern_wall(k, Ss[1], ZF + 1.05, Y1 + 1.95, 0.32, 0.7); blumenkasten(k, Ss[0], 3.75, 1.16, 1.0, 'b'); blumenkasten(k, Ss[0], 1.45, 4.2, 0.95, 'c')
    k.cbox(L, D, cx, (ZB + ZF) / 2, 0, Y2); k.cbox(0.3, zs - zl, xo + 0.13, (zs + zl) / 2, 0, Y1 + 0.95); k.cbox(w, ze - zl, xt, (ze + zl) / 2, 0, Y1); k.cbox(0.9, 1.9, xa + 0.7, -1.6, 0, 0.9, True)
    k.floor(xt, (zs + ze) / 2, w / 2, (zs - ze) / 2, 0, Y1, 0.0); k.floor(xt, (ze + zl) / 2, w / 2, (ze - zl) / 2, 0, Y1); k.floor(X0 + 1.5, ZF + 0.31, 0.85, 0.31, 0, Y0, 0.0); k.anchor('tuer', X0 + 1.5, Y0, ZF)


# ================================================================ Nordhaus A: Steinsockel, vorkragendes Fachwerk, steiles Schieferdach
def haus_nord_a(k):
    k.flush1 = 1.3; W, ZB, ZF = 3.75, -3.0, 2.75; Y0, Y1, Y2 = 0.3, 2.75, 5.0; YR = 8.55; ST = mul(TINT['stein'], 0.92); path = rect(-W, W, ZB, ZF); D = ZF - ZB; PU = (0.66, 0.60, 0.48)
    door = dict(kind='seg', u=2.45, v=Y0, w=1.15, h=2.1, depth=0.42, pane='holz', ptint=TEER, n=5, bottom=False)
    ops = {0: [door, F(4.6, 1.2, 0.8, 0.95, 'seg'), F(6.2, 1.2, 0.8, 0.95, 'seg')], 1: [F(1.5, 1.2, 0.75, 0.9, 'seg', False), F(4.3, 1.2, 0.75, 0.9, 'seg')], 2: [F(1.5, 1.2, 0.75, 0.9, 'seg'), F(5.8, 1.2, 0.75, 0.9, 'seg', False)], 3: [F(4.4, 1.2, 0.75, 0.9, 'seg')]}
    foot = scale_path(path, 1.03); Ss = band_walls(k, 'stein', path, -2.5, Y1, 0.02, (Y0, 1.6) if k.L == 0 else (), ST, ops)
    for i, S in enumerate(Ss):
        _fenster(k, S, ops[i], f'w{i}') if i != 2 or k.L == 0 else None
        if k.L == 0:
            for lay in (0, 1): course(k, 'stein', path[i], path[(i + 1) % 4], -0.12 + 0.4 * lay, 0.4, 0.13 - 0.05 * lay, 1.0, 0.2, mul(ST, 0.92), f's{i}{lay}', 0) if i != 0 else [course(k, 'stein', a, b, -0.12 + 0.4 * lay, 0.4, 0.13 - 0.05 * lay, 1.0, 0.2, mul(ST, 0.92), f's{i}{lay}{a[0]:.0f}', 0) for a, b in (((-W, ZF), (-W + 1.8, ZF)), ((-W + 3.1, ZF), (W, ZF)))]
    _ecken(k, path, 0.75, Y1 - 0.12, None, 0.5, 0.66, 0.42, 0.05, ST, 'stein')
    door_dec(k, Ss[0], door, tint=mul(TINT['holz'], 0.62), surround='stein', bw=0.24, leaves=1, tag='d', step=False); steps(k, 'stein', -W + 2.45, ZF + 0.62, 1.8, 2, Y0 / 2, 0.31, tint=ST)
    # vorkragendes Obergeschoss
    e = 0.32; up = rect(-W - e, W + e, ZB - e, ZF + e); L = 2 * (W + e); DU = D + 2 * e; g = Y1 + 0.12; uo = {0: [F(1.55, 3.55, 0.85, 1.0), F(2.65, 3.55, 0.85, 1.0), F(5.45, 3.55, 0.85, 1.0, lit=False), F(6.55, 3.55, 0.85, 1.0)], 1: [F(DU / 2 - 0.55, 3.5, 0.8, 1.0), F(DU / 2 + 0.55, 3.5, 0.8, 1.0), F(DU / 2, 5.75, 0.75, 0.95)], 2: [F(2.0, 3.55, 0.8, 1.0, lit=False), F(6.1, 3.55, 0.8, 1.0)], 3: [F(DU / 2 + 1.5, 3.5, 0.8, 1.0)]}
    zm = (ZB + ZF) / 2; Us = []
    for i in range(4):
        a, b = up[i], up[(i + 1) % 4]; S = wallseg(a[0], a[1], b[0], b[1]); gi = i % 2 == 1; k.wall('putz', S, [(0, g), (S.L, g), (S.L, Y2 + 0.05)] + ([(S.L / 2, YR - 0.2)] if gi else []) + [(0, Y2 + 0.05)], uo[i], (), (), PU); Us.append(S)
        if i != 2 or k.L < 2: _fenster(k, S, uo[i], f'u{i}', surround=None, sill=False) if k.L == 0 else None
        ps = {0: [0.1, 1.05, 2.1, 3.15, 4.05, 4.95, 6.0, 7.05, L - 0.1], 2: [0.1, 1.45, 2.55, 4.05, 5.55, 6.65, L - 0.1], 1: [0.1, DU / 2 - 1.08, DU / 2, DU / 2 + 1.08, DU - 0.1], 3: [0.1, 1.3, DU / 2 + 0.95, DU / 2 + 2.05, DU - 0.1]}[i]
        if k.L == 2: ps = ps[::2]
        br = {0: [(3.25, g + 0.2, 3.95, Y2 - 0.2), (4.85, g + 0.2, 4.15, Y2 - 0.2)], 1: [(0.2, g + 0.2, DU / 2 - 1.16, Y2 - 0.2), (DU - 0.2, g + 0.2, DU / 2 + 1.16, Y2 - 0.2)], 2: [(0.2, Y2 - 0.2, 1.37, g + 0.2), (L - 0.2, Y2 - 0.2, L - 1.37, g + 0.2), (2.65, g + 0.2, 3.95, Y2 - 0.2), (5.45, g + 0.2, 4.15, Y2 - 0.2)], 3: [(1.4, g + 0.2, 2.9, Y2 - 0.2)]}[i] if k.L < 2 else []
        rl = [(ps[j], ps[j + 1], 3.45) for j in range(len(ps) - 1)] if k.L == 0 and i in (0, 2) else []
        fachwerk(k, S, g, Y2, ps, rl, br, 0.17, TEER)
        if gi:                                                # Giebelfeld
            c = S.L / 2; hg = lambda t: lerp(YR - 0.2, Y2, t); holm(k, S, c * 0.52, 5.62, S.L - c * 0.52, 5.62, 0.16, 0.055, TEER) if False else None
            for s in (-1, 1):
                if k.L < 2: holm(k, S, c + s * 0.52, Y2, c + s * 0.52, hg(0.52 / c) - 0.1, 0.16, 0.05, TEER); holm(k, S, c + s * 1.9, Y2, c + s * 0.95, hg(0.95 / c) - 0.25, 0.14, 0.045, TEER)
            if k.L < 2: holm(k, S, c - 0.52, 6.85, c + 0.52, 6.85, 0.15, 0.05, TEER); holm(k, S, c, 6.95, c, YR - 0.4, 0.14, 0.05, TEER)
    k.f('holz', [(p[0], g, p[1]) for p in up], None, mul(TEER, 0.8), (0, -1, 0))
    if k.L < 2:                                               # Balkenköpfe unter dem Überstand
        n = 10 if k.L == 0 else 5
        for i in range(n):
            x = lerp(-W + 0.1, W - 0.1, i / (n - 1))
            for s, z in ((1, ZF), (-1, ZB)): k.box('holz', x, g - 0.1, z + s * 0.12, 0.17, 0.2, 0.62, 0, mul(TEER, 1.2), ('-z' if s > 0 else '+z') + ' +y')
    satteldach(k, 'schiefer', -W - e - 0.4, W + e + 0.4, zm, DU / 2 + 0.45, Y2 - 0.42, YR, 11, 0.85, 'nd', barge=TEER, capr=0.12, sag=0.05, hh=0.34)
    for s in (-1, 1):                                         # gekreuzte Giebelhölzer
        if k.L < 2:
            for q in (-1, 1): k.beam('holz', (s * (W + e + 0.5), YR - 0.35, zm - q * 0.25), (s * (W + e + 0.5), YR + 0.75, zm + q * 0.52), 0.07, 0.15, 0, TEER)
    # Zwerchgaube, Schornstein (gemauert, ganze Höhe an −X)
    gaube(k, 0.0, 2.35, 5.35, 1.7, 1.05, 0.95, -0.2, 'schiefer', wall=PU, key='ga', timber=TEER)
    xs = -W - e - 0.32; zc = -1.7; k.box('stein', xs, 1.0, zc, 1.05, 7.0, 1.7, 0.05 if k.L == 0 else 0, ST, '-y'); k.f('stein', [(xs - 0.525, 4.5, zc + 0.85), (xs + 0.525, 4.5, zc + 0.85), (xs + 0.45, 5.4, zc + 0.45), (xs - 0.45, 5.4, zc + 0.45)], None, ST, (0, 1, 1)); k.f('stein', [(xs - 0.525, 4.5, zc - 0.85), (xs + 0.525, 4.5, zc - 0.85), (xs + 0.45, 5.4, zc - 0.45), (xs - 0.45, 5.4, zc - 0.45)], None, ST, (0, 1, -1)); [k.f('stein', [(xs + s * 0.525, 4.5, zc - 0.85), (xs + s * 0.525, 4.5, zc + 0.85), (xs + s * 0.45, 5.4, zc + 0.45), (xs + s * 0.45, 5.4, zc - 0.45)], None, ST, (s, 0.1, 0)) for s in (-1, 1)]
    schornstein(k, xs, zc, 5.3, 8.6, 0.9, 0.9, 'stein', ST, 2, 'stein')
    if k.L == 0:
        for lay in range(9):
            for s in (-1, 1): k.ashlar('stein', 0, 0, 0.1, 0.1, 0.01) if False else None
            with k.on(Plane(xs - 0.525, zc, -1, 0), 0, 0.25 + lay * 0.47): k.ashlar('stein', 0.45 * (1 if lay % 2 else -1), 0, 0.75, 0.40, 0.05, 0.02, mul(ST, 1 + hs('sc', lay) * 0.15), -0.02); k.ashlar('stein', -0.42 * (1 if lay % 2 else -1), 0, 0.78, 0.38, 0.03, 0.02, mul(ST, 1 + hs('sd', lay) * 0.15), -0.02)
    # Vordach über der Tür
    with k.at(-W + 2.45, 0, ZF + 0.02): k.slope('schiefer', (-0.95, 2.42, 1.0), (0.95, 2.42, 1.0), (0.95, 2.86, 0), (-0.95, 2.86, 0), 3, 5, 0.04, 0.5, key='vd', under=('holz', TEER), thick=0.06, ends='lr') if k.L < 2 else None; [k.beam('holz', (s * 0.8, 1.85, 0.02), (s * 0.8, 2.36, 0.85), 0.1, 0.11, 0, TEER) for s in ((-1, 1) if k.L < 2 else ())]
    lantern_wall(k, Ss[0], 3.35, 2.15, 0.36, 0.85)
    if k.L < 2: barrel(k, 3.1, 0, ZF + 0.42, 0.3, 0.88, seg=9); k.box('holz', 0.9, 0.46, ZF + 0.45, 1.6, 0.08, 0.42, 0, mul(TINT['holz'], 0.8)); [k.box('holz', 0.9 + s * 0.6, 0.2, ZF + 0.45, 0.1, 0.46, 0.36, 0, TEER, '-y +y') for s in (-1, 1)]
    k.cbox(2 * W, D, 0, zm, 0, Y2); k.cbox(1.05, 1.7, xs, zc, 0, 8.6); k.floor(-W + 2.45, ZF + 0.31, 0.9, 0.31, 0, Y0, 0.0); k.anchor('tuer', -W + 2.45, Y0, ZF)


# ================================================================ Nordhaus B: Langgiebel zur See, Seitenflügel, Schindeldach, Laube
def haus_nord_b(k):
    k.flush1 = 1.3; X0, X1, ZB, ZF = -3.9, 0.9, -3.5, 2.4; Y0, Y2 = 0.55, 3.6; YR = 8.2; cx = (X0 + X1) / 2; L = X1 - X0; D = ZF - ZB; ST = mul(TINT['stein'], 0.88); BR = (0.20, 0.135, 0.09); SH = (0.27, 0.22, 0.17); path = rect(X0, X1, ZB, ZF)
    k.mould('stein', path, [(0.16, -2.5), (0.16, 0.42), (0.06, Y0 + 0.05), (-0.1, Y0 + 0.06)], True)
    door = dict(kind='rect', u=L / 2, v=Y0 + 0.05, w=1.15, h=2.05, depth=0.2, pane='holz', ptint=ROST, bottom=False)
    ops = {0: [door, F(0.85, 1.45, 0.7, 0.95), F(L - 0.85, 1.45, 0.7, 0.95), F(L / 2 - 0.62, 4.3, 0.72, 1.05), F(L / 2 + 0.62, 4.3, 0.72, 1.05), F(L / 2, 6.25, 0.5, 0.62, 'round', n=6)], 1: [], 2: [F(1.3, 1.45, 0.75, 1.0), F(3.5, 1.45, 0.75, 1.0, lit=False), F(L / 2, 4.3, 0.75, 1.0)], 3: [F(1.4, 1.45, 0.75, 1.0, lit=False), F(4.4, 1.45, 0.75, 1.0)]}
    Ss = []
    def bohlen(S, y0, y1, gable, tint, os_, tag, hq=0.34):
        """liegende Bohlenwand: Reihen leicht versetzt, mit Fase nach unten"""
        out = [(0, y0), (S.L, y0), (S.L, y1)] + ([(S.L / 2, gable)] if gable else []) + [(0, y1)]
        k.wall('holz', S, out, os_, (), (), tint)
        if k.L == 0:
            n = int((y1 - y0) / hq)
            for i in range(n):
                v = y0 + hq * (i + 0.96); us = [0.0, S.L]; cuts = sorted([(o['u'] - o['w'] / 2 - 0.1, o['u'] + o['w'] / 2 + 0.1) for o in os_ if o['v'] - 0.06 < v < o['v'] + o['h'] + 0.1]); a = 0.0
                for c0, c1 in cuts + [(S.L, S.L)]:
                    if c0 - a > 0.15:
                        with k.on(S, 0, v): k.f('holz', [(a, 0, 0.055), (c0, 0, 0.055), (c0, -hq * 0.86, 0.02), (a, -hq * 0.86, 0.02)], None, mul(tint, 1.05 + 0.16 * hs(tag, i)), (0, 0, 1)); k.f('holz', [(a, 0, 0.055), (c0, 0, 0.055), (c0, 0.02, 0.0), (a, 0.02, 0.0)], None, mul(tint, 0.9), (0, 1, 0.3)); k.f('holz', [(a, -hq * 0.86, 0.02), (c0, -hq * 0.86, 0.02), (c0, -hq * 0.86, 0), (a, -hq * 0.86, 0)], None, mul(tint, 0.35), (0, -1, 0))
                    a = c1
    for i in range(4):
        a, b = path[i], path[(i + 1) % 4]; S = wallseg(a[0], a[1], b[0], b[1]); bohlen(S, Y0, Y2 + 0.05, YR - 0.2 if i % 2 == 0 else None, BR, ops[i], f'bo{i}'); Ss.append(S)
        if k.L < 2: _fenster(k, S, ops[i], f'w{i}', surround=None, sill=False, shutters=ROST if (i, k.L) == (3, 0) else None)
        if k.L == 0:
            for j, o in enumerate(ops[i]):
                if o['kind'] == 'rect': w, hh = o['w'], o['h']; [holm(k, S, o['u'] + s * (w / 2 + 0.06), o['v'] - 0.1, o['u'] + s * (w / 2 + 0.06), o['v'] + hh + 0.12, 0.13, 0.09, TEER) for s in (-1, 1)]; holm(k, S, o['u'] - w / 2 - 0.2, o['v'] + hh + 0.08, o['u'] + w / 2 + 0.2, o['v'] + hh + 0.08, 0.17, 0.11, TEER, True); holm(k, S, o['u'] - w / 2 - 0.15, o['v'] - 0.07, o['u'] + w / 2 + 0.15, o['v'] - 0.07, 0.12, 0.12, TEER, True) if o['pane'] != 'holz' else None
    for x, z in path:                                        # Eckpfosten
        k.box('holz', x, (Y0 + Y2) / 2, z, 0.34, Y2 - Y0, 0.34, 0.03 if k.L == 0 else 0, TEER, '-y +y') if k.L < 2 else None
    holm(k, Ss[0], 0, Y2 + 0.1, L, Y2 + 0.1, 0.26, 0.12, TEER); holm(k, Ss[0], 0.9, 5.75, L - 0.9, 5.75, 0.18, 0.10, TEER) if k.L < 2 else None; holm(k, Ss[2], 0, Y2 + 0.1, L, Y2 + 0.1, 0.26, 0.12, TEER) if k.L < 2 else None
    door_dec(k, Ss[0], door, tint=ROST, surround=None, leaves=1, tag='d', step=False)
    with k.at(cx, 0, 0, ry=-PI / 2): satteldach(k, 'schiefer', ZB - 0.5, ZF + 0.75, 0, L / 2 + 0.55, Y2 - 0.72, YR, 11, 0.8, 'hd', tint=SH, barge=TEER, sag=0.06, hh=0.36)
    for z in (ZF + 0.86, ZB - 0.6):                          # Drachenschweif-Hölzer am First (eigene Zier: gerollte Wellen)
        if k.L == 0: [k.tube('holz', [(cx - s * 0.3, YR - 0.45, z), (cx + s * 0.22, YR + 0.28, z), (cx + s * 0.62, YR + 0.62, z), (cx + s * 0.92, YR + 0.56, z), (cx + s * 0.95, YR + 0.30, z), (cx + s * 0.74, YR + 0.24, z)], [0.10, 0.09, 0.075, 0.06, 0.05, 0.035], 5, TEER) for s in (-1, 1)]
        elif k.L == 1: [k.beam('holz', (cx - s * 0.3, YR - 0.45, z), (cx + s * 0.6, YR + 0.62, z), 0.07, 0.15, 0, TEER) for s in (-1, 1)]
    # Seitenflügel nach +X, First entlang X
    zx0, zx1 = -3.0, 0.6; X2 = 4.0; wp = [(X1, zx1), (X2, zx1), (X2, zx0), (X1, zx0)]; wy = 2.75; wr = 5.6; zm = (zx0 + zx1) / 2; wo = {0: [F(0.95, 1.35, 0.75, 0.95), F(2.2, 1.35, 0.75, 0.95, lit=False)], 1: [F(1.8, 1.35, 0.8, 1.0)], 2: [F(1.6, 1.35, 0.75, 0.95)]}
    k.mould('stein', wp, [(0.16, -2.5), (0.16, 0.42), (0.06, Y0 + 0.05), (-0.1, Y0 + 0.06)], False, ends=False); PU = (0.62, 0.55, 0.42)
    for i in range(3):
        a, b = wp[i], wp[i + 1]; S = wallseg(a[0], a[1], b[0], b[1]); gi = i == 1; k.wall('putz', S, [(0, Y0), (S.L, Y0), (S.L, wy + 0.05)] + ([(S.L / 2, wr - 0.18)] if gi else []) + [(0, wy + 0.05)], wo[i], (), (), PU); ps = {0: [0.4, 1.5, 2.72, S.L - 0.09], 1: [0.09, 1.25, 2.35, S.L - 0.09], 2: [0.09, 1.05, 2.15, S.L - 0.09]}[i]; fachwerk(k, S, Y0, wy, ps, [] if k.L else [(ps[j], ps[j + 1], 1.26) for j in range(3)], [(ps[2] + 0.1, Y0 + 0.2, ps[3] - 0.1, wy - 0.2)] if i != 1 and k.L < 2 else [], 0.17, TEER)
        if k.L == 0: _fenster(k, S, wo[i], f'x{i}', surround=None, sill=False)
        if gi and k.L < 2: holm(k, S, S.L / 2, wy, S.L / 2, wr - 0.35, 0.16, 0.05, TEER); [holm(k, S, S.L / 2 + s * 1.35, wy + 0.1, S.L / 2 + s * 0.1, wr - 1.0, 0.14, 0.045, TEER) for s in (-1, 1)]
    satteldach(k, 'schiefer', X1 - 1.7, X2 + 0.45, zm, (zx1 - zx0) / 2 + 0.42, wy - 0.42, wr, 7, 0.8, 'fd', tint=SH, barge=TEER, sag=0.03, sides=(0, 1), hh=0.3)
    # Laube vor der Tür
    zl = ZF + 1.55; wl = 1.45; k.box('stein', cx, -1.0, ZF + 0.8, 3.1, 3.06, 1.7, 0.04 if k.L == 0 else 0, ST, '-y -z'); steps(k, 'stein', cx, ZF + 2.35, 1.8, 3, 0.53 / 3, 0.24, tint=ST)
    for s in (-1, 1): k.box('holz', cx + s * wl, 1.45, zl - 0.05, 0.2, 1.85, 0.2, 0.025 if k.L == 0 else 0, TEER, '-y +y'); k.cbox(0.24, 0.24, cx + s * wl, zl - 0.05, 0, 2.4); k.beam('holz', (cx + s * wl, 1.75, zl - 0.05), (cx + s * (wl - 0.6), 2.32, zl - 0.05), 0.1, 0.12, 0, TEER, '-y +y') if k.L < 2 else None; k.box('holz', cx + s * wl, 1.05, (ZF + zl) / 2, 0.08, 0.1, zl - ZF, 0, TEER, '-z +z') if k.L < 2 else None
    k.box('holz', cx, 2.42, zl - 0.05, 3.3, 0.2, 0.2, 0, TEER)
    with k.at(cx, 0, 0, ry=-PI / 2): satteldach(k, 'schiefer', ZF, zl + 0.32, 0, wl + 0.35, 2.36, 3.75, 4, 0.6, 'ld', tint=SH, barge=TEER, sag=0.0, sides=(0, 1), hh=0.24)
    k.f('holz', [(cx - wl, 2.5, zl), (cx + wl, 2.5, zl), (cx, 3.55, zl)], None, BR, (0, 0, 1), k.L < 2)
    if k.L < 2: lantern(k, cx, 2.32, zl - 0.05, 0.85)
    if k.L == 0:                                              # Trockengestell mit Fischen am Flügel
        k.beam('holz', (1.5, 2.15, zx1 + 0.75), (3.9, 2.12, zx1 + 0.8), 0.07, 0.07, 0, TEER); [k.beam('holz', (x, 0, zx1 + 0.55 + s * 0.35), (x, 2.3, zx1 + 0.78), 0.07, 0.07, 0, TEER, '-y') for x in (1.65, 3.75) for s in (-0.5, 1)]
        for i in range(7): x = 1.95 + i * 0.27; k.lathe('tuch', [(0.0, 1.45), (0.05, 1.40), (0.012, 1.52), (0.062, 1.75), (0.05, 1.98), (0.0, 2.1)], 4, x, zx1 + 0.77, tint=(0.36, 0.33, 0.28), hard=80)
    schornstein(k, 1.9, zm, 4.2, 6.75, 0.85, 0.75, 'stein', ST, 2, 'stein'); k.cbox(L, D, cx, (ZB + ZF) / 2, 0, Y2); k.cbox(X2 - X1, zx1 - zx0, (X1 + X2) / 2, zm, 0, wy)
    k.floor(cx, ZF + 0.8, 1.55, 0.85, 0, 0.53); k.floor(cx, ZF + 2.0, 0.9, 0.36, 0, 0.53, 0.0); k.anchor('tuer', cx, Y0, ZF)


W2 = dict(welle=2)
MODELS = {
    'haus_a': dict(fn=haus_a, big=False, bud=(7900, 2200, 500), view=(0.5, 0.2), view2=(2.7, 0.35), shots=[((3.5, 1.9, 9.5), (-0.5, 2.6, 2), 48)], **W2),
    'haus_b': dict(fn=haus_b, big=False, bud=(7900, 2200, 500), view=(0.75, 0.2), view2=(2.7, 0.35), shots=[((7, 1.9, 8), (1.2, 2.4, 2.4), 48)], **W2),
    'haus_c': dict(fn=haus_c, big=False, bud=(7900, 2200, 500), view=(0.7, 0.22), view2=(1.75, 0.25), shots=[((8.5, 3.6, 7), (1.6, 3.4, 0), 48)], **W2),
    'haus_nord_a': dict(fn=haus_nord_a, big=False, view=(0.5, 0.2), view2=(-2.3, 0.35), shots=[((2.5, 1.9, 9), (-0.8, 2.8, 2), 50)], **W2),
    'haus_nord_b': dict(fn=haus_nord_b, big=False, view=(0.5, 0.2), view2=(2.7, 0.35), shots=[((1.5, 1.9, 9), (-0.4, 2.6, 1.5), 50)], **W2),
}
