# Insel-Kit 6.0 – BAU, Welle 2b: Kontor, Zollturm, Kapelle, Seemauer mit Treppe, Hafenkran
from kitlib import *
from parts import *
from hausbau import *
from bau_haus import _ecken, _fenster, F, GRUEN, BLAU, ROST
import bau_welle1 as w1


# ================================================================ Kontor
def kontor(k):
    k.flush1 = 1.5; W, ZB, ZF = 7.2, -4.9, 2.7; Y0, Y1, Y2 = 0.9, 4.1, 6.6; YR = 10.0; zm = (ZB + ZF) / 2; D = ZF - ZB; L = 2 * W; path = rect(-W, W, ZB, ZF); PU = (0.76, 0.68, 0.52); BR = (0.16, 0.105, 0.07)
    tor = lambda u, w=2.3, t=GRUEN: dict(kind='seg', u=u, v=Y0, w=w, h=2.75, depth=0.4, pane='holz', ptint=t, n=6, bottom=False)
    fr = [tor(W), tor(W - 4.6, 1.9), tor(W + 4.6, 1.9)] + [F(W + x, 2.1, 0.8, 1.15, 'seg', x > 0) for x in (-6.5, -2.55, 2.55, 6.5)]
    bk = [F(L * (i + 0.5) / 6, 2.0, 0.9, 1.25, 'seg', i % 2 == 0) for i in range(6) if i != 2] + [dict(kind='seg', u=L * 2.5 / 6, v=Y0, w=1.4, h=2.35, depth=0.35, pane='holz', ptint=GRUEN, n=5, bottom=False)]; sd = lambda q: [F(D * t, 2.0, 0.9, 1.25, 'seg', (i + q) % 2 == 0) for i, t in enumerate((0.2, 0.5, 0.8))]
    ops = {0: fr, 1: sd(0), 2: bk, 3: sd(1)}
    # Steinsockel (Lagerkeller) mit zwei Quaderlagen
    k.mould('stein', path, [(0.20, -2.5), (0.20, Y0 - 0.16), (0.10, Y0 - 0.04), (0.0, Y0)], True)
    if k.L == 0:
        for i in range(1, 4):
            for lay in (0, 1): course(k, 'stein', path[i], path[(i + 1) % 4], -0.12 + 0.42 * lay, 0.42, 0.30 - 0.05 * lay, 1.35, 0.2, mul(TINT['stein'], 0.95), f'so{i}{lay}', 0)
    Ss = band_walls(k, 'putz', path, Y0, Y1, 0, (2.4,) if k.L == 0 else (), PU, ops)
    for i, S in enumerate(Ss): _fenster(k, S, ops[i], f'w{i}', grille=True) if i != 2 or k.L == 0 else None
    for j, o in enumerate(fr[:3]): door_dec(k, Ss[0], o, tint=GRUEN, bw=0.26, leaves=2, tag=f't{j}', step=False)
    door_dec(k, Ss[2], bk[-1], tint=GRUEN, bw=0.18, leaves=1, tag='h', step=False, plain=True); _ecken(k, path, Y0 + 0.04, Y1 - 0.05, None, 0.53, 0.78, 0.48, 0.06)
    # Fachwerk-Obergeschoss, vorkragend
    e = 0.30; up = rect(-W - e, W + e, ZB - e, ZF + e); LU = L + 2 * e; DU = D + 2 * e; g = Y1 + 0.16; ZW = 2.3      # Zwerchhaus halbe Breite
    luke = lambda u, w=1.35: dict(kind='rect', u=u, v=g + 0.24, w=w, h=1.75, depth=0.14, pane='holz', ptint=BR, bottom=False); c = LU / 2
    uo = {0: [luke(c, 1.7), luke(c - 4.55), luke(c + 4.55)] + [F(c + s * x, 5.0, 0.78, 1.05, lit=(s > 0) == (x > 5)) for s in (-1, 1) for x in (2.95, 6.35)], 1: [F(DU * t, 5.0, 0.78, 1.05, lit=t != 0.5) for t in (0.2, 0.5, 0.8)] + [F(DU / 2, 7.55, 0.9, 1.1)], 2: [F(LU * (i + 0.5) / 7, 5.0, 0.78, 1.05, lit=i % 3 == 0) for i in range(7)], 3: [F(DU * t, 5.0, 0.78, 1.05, lit=t == 0.5) for t in (0.2, 0.5, 0.8)] + [F(DU / 2, 7.55, 0.9, 1.1)]}
    for i in range(4):
        a, b = up[i], up[(i + 1) % 4]; S = wallseg(a[0], a[1], b[0], b[1]); gi = i % 2 == 1; k.wall('putz', S, [(0, g), (S.L, g), (S.L, Y2 + 0.05)] + ([(S.L / 2, YR - 0.2)] if gi else []) + [(0, Y2 + 0.05)], uo[i], (), (), mul(PU, 1.06))
        if i != 2 and k.L == 0: _fenster(k, S, uo[i], f'u{i}', surround=None, sill=False)
        if i == 0: ps = [0.1, 0.75, 1.75, 2.3, 3.85, 4.05, 5.0, 6.5]; ps = ps + [LU - p for p in ps]
        elif gi: ps = [0.1, DU * 0.2 - 0.5, DU * 0.2 + 0.5, DU / 2 - 0.5, DU / 2 + 0.5, DU * 0.8 - 0.5, DU * 0.8 + 0.5, DU - 0.1]
        else: ps = [0.1] + [LU * (j + 0.5) / 7 + s * 0.5 for j in range(7) for s in (-1, 1)] + [LU - 0.1]
        if k.L == 2: ps = ps[::3]
        ps = sorted(ps); br = []
        for j in range(len(ps) - 1):
            w = ps[j + 1] - ps[j]; mid = (ps[j] + ps[j + 1]) / 2
            if 0.85 < w < 1.6 and not any(abs(o['u'] - mid) < 0.6 and o['v'] < 6 for o in uo[i]): br.append((ps[j] + 0.1, g + 0.22, ps[j + 1] - 0.1, Y2 - 0.22) if j % 2 else (ps[j] + 0.1, Y2 - 0.22, ps[j + 1] - 0.1, g + 0.22))
        fachwerk(k, S, g, Y2, ps, [], br if k.L == 0 else [], 0.18, BR)
        if gi and k.L < 2:
            cc = S.L / 2; hg = lambda t: lerp(YR - 0.2, Y2, t / cc)
            for s in (-1, 1): holm(k, S, cc + s * 0.62, Y2, cc + s * 0.62, hg(0.62) - 0.15, 0.17, 0.05, BR); holm(k, S, cc + s * 2.2, Y2, cc + s * 2.2, hg(2.2) - 0.15, 0.17, 0.05, BR); holm(k, S, cc + s * 2.3, 7.45, cc + s * 0.7, 7.45, 0.16, 0.045, BR); holm(k, S, cc + s * 2.1, Y2 + 0.1, cc + s * 0.72, 7.35, 0.15, 0.04, BR) if k.L == 0 else None
            holm(k, S, cc - 0.6, 8.8, cc + 0.6, 8.8, 0.16, 0.05, BR)
    k.f('holz', [(p[0], g, p[1]) for p in up], None, mul(BR, 0.7), (0, -1, 0)); k.mould('koralle', path, [(0, Y1 - 0.2), (0.09, Y1 - 0.12), (0.09, Y1 + 0.02), (0, Y1 + 0.02)]) if k.L < 2 else None
    if k.L < 2:
        n = 21 if k.L == 0 else 7
        for i in range(n):
            x = lerp(-W + 0.1, W - 0.1, i / (n - 1))
            for s, z in ((1, ZF), (-1, ZB)):
                if s < 0 and k.L: continue
                k.box('holz', x, g - 0.08, z + s * 0.12, 0.18, 0.2, 0.62, 0, mul(BR, 1.25), ('-z' if s > 0 else '+z') + ' +y')
    satteldach(k, 'ziegel', -W - e - 0.45, W + e + 0.45, zm, DU / 2 + 0.5, Y2 - 0.42, YR, 10, 1.05, 'kd', eave=0.5, barge=BR, sag=0.05, hh=0.36, capr=0.15)
    # Zwerchhaus mit Kranbalken
    zz = ZF + e + 0.12; S = Plane(0, zz, 0, 1); zh = 8.35; zr = 9.95; zo = dict(kind='arch', u=0, v=7.0, w=1.25, h=1.75, depth=0.2, pane='holz', ptint=BR, n=5, bottom=False)
    k.wall('putz', S, [(-ZW, Y2 - 0.1), (ZW, Y2 - 0.1), (ZW, zh), (0, zr - 0.18), (-ZW, zh)], [zo] + ([F(s * 1.6, 7.2, 0.6, 0.85) for s in (-1, 1)] if k.L == 0 else []), (), (), mul(PU, 1.06))
    for s in (-1, 1):
        k.f('putz', [(s * ZW, Y2 - 0.1, zz), (s * ZW, zh, zz), (s * ZW, zh, zm + 1.0), (s * ZW, Y2 - 0.1, zm + 1.0)], None, PU, (s, 0, 0))
        if k.L < 2: holm(k, S, s * (ZW - 0.09), Y2 + 0.1, s * (ZW - 0.09), zh, 0.18, 0.06, BR); holm(k, S, s * 0.85, Y2 + 0.1, s * 0.85, zh + 0.65, 0.18, 0.055, BR); holm(k, S, s * ZW, zh, s * 0.9, zh, 0.17, 0.06, BR)
    if k.L < 2: holm(k, S, -ZW, Y2 + 0.05, ZW, Y2 + 0.05, 0.24, 0.09, BR, True)
    with k.at(0, 0, 0, ry=-PI / 2): satteldach(k, 'ziegel', zm + 0.3, zz + 0.75, 0, ZW + 0.42, zh - 0.32, zr + 0.05, 5, 0.9, 'zd', barge=BR, sag=0, sides=(0, 1), hh=0.3, eave=0.5)
    k.beam('holz', (0, 9.18, zz - 0.4), (0, 9.18, zz + 2.0), 0.24, 0.28, 0.03 if k.L == 0 else 0, BR); zk = zz + 1.75
    if k.L < 2:
        k.beam('holz', (0, 8.45, zz), (0, 9.05, zz + 1.1), 0.14, 0.16, 0, BR, '-y +y'); seg = (10, 6)[k.L]
        with k.at(-0.09, 8.82, zk, rz=-PI / 2): k.lathe('tuch', [(0.0, 0.0), (0.21, 0.0), (0.16, 0.05), (0.16, 0.13), (0.21, 0.18), (0.0, 0.18)], seg, tint=IRON, hard=30)
        k.beam('tuch', (0, 9.06, zk), (0, 8.8, zk), 0.05, 0.24, 0, IRON); r = 0.022
        k.tube('tuch', [(0, 8.8, zk + 0.17), (0, 5.0, zk + 0.17), (0, 4.55, zk + 0.17)], r, 4, ROPE); k.tube('tuch', [(0, 8.8, zk - 0.17), (0.03, 7.4, zz + 0.2)], r, 4, ROPE)
        with k.at(0.0, 2.95, zk + 0.17, ry=0.35):          # schwebende Kiste mit Stropp
            crate(k, 0, 0, 0, 0.95, tag='last', frei=True)
            for s in (-1, 1): k.tube('tuch', [(s * 0.5, 0.5, 0), (s * 0.5, 0.97, 0), (0, 1.62, 0)], 0.025, 4, ROPE, False); k.tube('tuch', [(0, 0.97, s * 0.5), (0, 1.62, 0)], 0.025, 4, ROPE, False)
    # Laderampe über die ganze Front mit Vordach auf Pfosten
    zr2 = ZF + 2.05; k.mould('stein', [(-W, ZF), (-W, zr2), (W, zr2), (W, ZF)], [(0.10, -2.5), (0.10, Y0 - 0.22), (0.0, Y0 - 0.12)], False, ends=False); k.f('holz', [(-W, Y0 - 0.13, zr2), (W, Y0 - 0.13, zr2), (W, Y0 - 0.13, ZF), (-W, Y0 - 0.13, ZF)], None, mul(TINT['holz'], 0.35), (0, 1, 0))
    n = (24, 1)[min(k.L, 1)]
    for i in range(n): x0, x1 = lerp(-W, W, i / n), lerp(-W, W, (i + 1) / n); k.box('holz', (x0 + x1) / 2, Y0 - 0.06, (ZF + zr2) / 2 + 0.03 + 0.03 * hs('rp', i), x1 - x0 - (0.02 if k.L == 0 else 0), 0.12, zr2 - ZF + 0.06, 0, mul(TINT['holz'], 0.85 + 0.22 * h('rq', i)), '-z' + (' -y' if k.L else ''))
    steps(k, 'stein', -4.6, zr2 + 1.28, 2.2, 5, Y0 / 5, 0.26)
    k.f('holz', [(3.2, 0.02, zr2 + 1.75), (6.0, 0.02, zr2 + 1.75), (6.0, Y0, zr2), (3.2, Y0, zr2)], None, mul(TINT['holz'], 0.9), (0, 1, 0.3)); [k.f('stein', [(x, -0.6, zr2 + 1.75), (x, 0.02, zr2 + 1.75), (x, Y0, zr2), (x, -0.6, zr2)], None, None, (s, 0, 0)) for x, s in ((3.2, -1), (6.0, 1))]; k.f('stein', [(3.2, -0.6, zr2 + 1.75), (6.0, -0.6, zr2 + 1.75), (6.0, 0.02, zr2 + 1.75), (3.2, 0.02, zr2 + 1.75)], None, None, (0, 0, 1))
    if k.L == 0: [k.beam('holz', (3.25, lerp(0.05, Y0, t), zr2 + 1.75 * (1 - t)), (5.95, lerp(0.05, Y0, t), zr2 + 1.75 * (1 - t)), 0.09, 0.05, 0, BR) for t in (0.12, 0.3, 0.48, 0.66, 0.84)]
    yv, yw = 3.62, 4.08; px = (-7.0, -3.3, 3.3, 7.0); wd = mul(TINT['holz'], 0.62)
    for s in (-1, 1):                                        # Vordach links und rechts, Mitte frei für die Winde
        xa, xb = (-7.35, -2.05) if s < 0 else (2.05, 7.35)
        k.slope('ziegel', (xa, yv, zr2 + 0.05), (xb, yv, zr2 + 0.05), (xb, yw + 0.12, ZF + 0.02), (xa, yw + 0.12, ZF + 0.02), 4, 6, 0.05, 0.5, 0.015, key=f'vd{s}', under=('holz', DARK), thick=0.08, ends='lr'); k.eave_tiles('ziegel', (xa, yv, zr2 + 0.05), (xb, yv, zr2 + 0.05), (0, -0.5, 2), 0.5, 0.11, 0.26, key=f've{s}')
        for x in (xa - 0.015, xb + 0.015): k.f('holz', [(x, yv - 0.14, zr2 + 0.05), (x, yv + 0.09, zr2 + 0.05), (x, yw + 0.2, ZF), (x, yw - 0.06, ZF)], None, BR, (-1 if x < xa else 1, 0, 0), True)
        k.box('holz', (xa + xb) / 2, yv - 0.16, zr2 - 0.22, xb - xa - 0.2, 0.2, 0.2, 0, wd)
        for x in [p for p in px if p * s > 0] + [s * 2.25]:
            k.box('holz', x, (Y0 + yv - 0.2) / 2, zr2 - 0.22, 0.22, yv - 0.2 - Y0, 0.22, 0.03 if k.L == 0 else 0, wd, '-y +y'); k.cbox(0.26, 0.26, x, round(zr2 - 0.22, 2), 0, yv)
            if k.L == 0: k.box('koralle', x, Y0 + 0.08, zr2 - 0.22, 0.38, 0.2, 0.38, 0, None, '-y'); [k.beam('holz', (x, yv - 0.85, zr2 - 0.22), (x + q * 0.55, yv - 0.27, zr2 - 0.22), 0.1, 0.12, 0, wd, '-y +y') for q in (-1, 1) if abs(x + q * 0.6) < 7.3 and abs(x + q * 0.6) > 2.1]
    # Winde neben dem Tor, Waren, Schild
    if k.L < 2:
        with k.at(1.95, Y0, ZF + 0.62):
            for s in (-1, 1): k.beam('holz', (s * 0.42, 0, 0.3), (s * 0.36, 0.95, 0), 0.1, 0.12, 0, wd, '-y'); k.beam('holz', (s * 0.42, 0, -0.3), (s * 0.36, 0.95, 0), 0.1, 0.12, 0, wd, '-y')
            with k.at(-0.4, 0.82, 0, rz=-PI / 2): k.lathe('tuch', [(0.13, 0.05), (0.17, 0.1), (0.17, 0.7), (0.13, 0.75)], (9, 6)[k.L], tint=ROPE); k.lathe('holz', [(0.05, -0.1), (0.05, 0.9)], 6, tint=wd, cap0=True, cap1=True)
            k.beam('tuch', (0.52, 0.82, 0), (0.52, 1.15, 0.12), 0.05, 0.05, 0, IRON)
        for x, z, s, a in ((-6.4, 1.35, 0.8, 0.1), (-5.55, 1.55, 0.6, 0.3), (-6.35, 1.4, 0.62, 0.2)): crate(k, x, Y0 + (0.8 if s == 0.62 else 0), ZF + z - 0.75, s, a, tag=f'k{x}')
        for x, z in ((6.55, 0.5), (5.95, 0.45), (6.4, 1.1)): barrel(k, x, Y0, ZF + z, 0.31, 0.92, seg=(10, 6)[k.L])
        if k.L == 0: [k.lathe('tuch', [(0.0, Y0), (0.26, Y0 + 0.04), (0.33, Y0 + 0.22), (0.24, Y0 + 0.46), (0.10, Y0 + 0.54), (0.12, Y0 + 0.62), (0, Y0 + 0.6)], 8, x, ZF + z, tint=(0.50, 0.42, 0.28), hard=70) for x, z in ((-2.5, 0.45), (-3.05, 0.5), (-2.75, 0.95))]
        with k.on(Plane(0, zz, 0, 1), 0, Y2 + 0.06): k.box('holz', 0, 0.0, 0.17, 3.4, 0.52, 0.10, 0.02 if k.L == 0 else 0, (0.06, 0.12, 0.13), '-z'); [k.box('tuch', 0, s * 0.24, 0.22, 3.44, 0.05, 0.05, 0, mul(GOLD, 0.8), '-z') for s in (-1, 1)]; _ankerzier(k) if k.L == 0 else None
    for x in (-1.75, 1.75): lantern_wall(k, Ss[0], W + x * 1.0, 3.3, 0.42, 0.95) if x < 0 or True else None
    schornstein(k, -5.2, zm - 1.4, 8.0, 10.4, 0.9, 0.75, 'ziegel', None, 2); k.cbox(L, D, 0, zm, 0, Y2); k.floor(0, (ZF + zr2) / 2, W, (zr2 - ZF) / 2, 0, Y0); k.floor(-4.6, zr2 + 0.64, 1.1, 0.64, 0, Y0, 0.0); k.floor(4.6, zr2 + 0.875, 1.4, 0.875, 0, Y0, 0.0)
    k.cbox(1.7, 0.9, -6.1, ZF + 0.7, 0, 1.7); k.cbox(1.0, 1.3, 6.4, ZF + 0.8, 0, 1.8); k.anchor('tuer', 0, Y0, ZF); k.anchor('haken', 0, 8.6, round(zk + 0.17, 2))


# ================================================================ Zollturm
def zollturm(k):
    k.flush1 = 1.0; ST = TINT['stein']; b = 0.055; q0 = 3.75; Yf = 6.2; path = rect(-q0, q0, -q0, q0); PU = SAND
    door = dict(kind='arch', u=q0, v=0.5, w=1.7, h=3.1, depth=0.55, pane='holz', ptint=ROST, n=7, bottom=False); sl = lambda u, v: dict(kind='rect', u=u, v=v, w=0.26, h=1.2, depth=0.45, pane='licht', ptint=(0.85, 0.5, 0.2))
    ops = {0: [door], 1: [sl(q0, 2.6)], 2: [sl(q0 - 1.4, 3.4), sl(q0 + 1.4, 3.4)], 3: [sl(q0, 2.6)]}
    k.mould('stein', scale_path(path, 1.045), [(0.06, -2.5), (0.06, 0.38), (-0.10, 0.52)], True)
    Ss = band_walls(k, 'stein', path, -0.2, Yf, b, (1.2, 3.0, 4.8) if k.L == 0 else (), ST, ops); at = lambda y: q0 - b * (y + 0.2)
    for i, S in enumerate(Ss):
        w1.bosses(k, S, 0.9, 2 * q0 - 0.9, 0.9, 5.7, 11, f'z{i}', [w1.av(o, 0.5) for o in ops[i]])
        for j, o in enumerate(ops[i]):
            if o is door: door_dec(k, S, o, tint=ROST, bw=0.32, leaves=2, tag='d', step=False)
            else: window_dec(k, S, o, frame=None, sill=False, bw=0.16, plain=True, tag=f's{i}{j}', keyst=False)
    for i in range(4):
        p = path[i]; s1, s2 = math.copysign(1, p[0]), math.copysign(1, p[1]); e = [(-s1, 0), (0, -s2)]; k.quoins(p[0], p[1], e[0], e[1], 0.55, Yf - 0.1, 0.56, 0.95, 0.58, 0.07, wf=lambda y, s1=s1, s2=s2: (s1 * at(y), s2 * at(y)), ch=0.03)
    steps(k, 'stein', 0, q0 + 1.25, 2.6, 3, 0.5 / 3, 0.32); k.box('stein', 0, 0.25, q0 + 0.2, 2.6, 0.5 + 0.6, 0.5, 0, None, '-y -z') if k.L < 2 else None
    # Gesims, Putzschaft
    a1 = at(Yf); p1 = rect(-a1, a1, -a1, a1); k.mould('koralle', p1, [(0, Yf - 0.15), (0.12, Yf - 0.05), (0.12, Yf + 0.12), (-0.12, Yf + 0.34)] if k.L < 2 else [(0.1, Yf - 0.1), (-0.12, Yf + 0.34)])
    a2 = a1 - 0.12; p2 = rect(-a2, a2, -a2, a2); Yt = 12.6; W = lambda u, v, w=0.85, hh=1.55, lit=True, kd='arch': dict(kind=kd, u=u, v=v, w=w, h=hh, depth=0.3, pane='licht' if lit else 'glas', n=5)
    o2 = {0: [W(a2 - 1.3, 7.0), W(a2 + 1.3, 7.0)], 1: [W(a2, 7.0, lit=False), W(a2, 9.9)], 2: [W(a2 - 1.2, 7.0), W(a2 + 1.2, 9.9, lit=False)], 3: [W(a2, 7.0), W(a2, 9.9, lit=False)]}
    S2 = band_walls(k, 'putz', p2, Yf + 0.3, Yt, 0, (9.2,) if k.L == 0 else (), PU, o2)
    for i, S in enumerate(S2): [window_dec(k, S, o, tag=f'p{i}{j}', bars=(1, 2), bw=0.17, plain=i > 0, shutters=GRUEN if i == 0 else None) for j, o in enumerate(o2[i])]
    _ecken(k, p2, Yf + 0.36, Yt - 0.6, None, 0.56, 0.7, 0.42, 0.06); k.mould('koralle', p2, [(0, 9.12), (0.08, 9.16), (0.08, 9.32), (0, 9.36)]) if k.L == 0 else None
    with k.on(S2[0], a2, 9.55):                               # Uhr über der Tür, darüber Wappen
        sg = (20, 10, 7)[k.L]
        with k.at(0, 1.02, 0, rx=PI / 2):
            if k.L < 2: k.lathe('koralle', [(1.16, 0.0), (1.12, 0.14), (1.0, 0.16), (0.94, 0.06)], sg, hard=30)
            k.lathe('licht', [(0.95, 0.06), (0, 0.06)], sg, tint=(0.95, 0.80, 0.52))
        if k.L == 0:
            for q in range(12): t = 2 * PI * q / 12; c_, s_ = math.cos(t), math.sin(t); wq = 0.045 if q % 3 == 0 else 0.022; k.f('tuch', [(s_ * r_ + c_ * o_, 1.02 + c_ * r_ - s_ * o_, 0.08) for r_, o_ in ((0.66, -wq), (0.66, wq), (0.88, wq), (0.88, -wq))], None, IRON, (0, 0, 1))
            k.beam('tuch', (0, 1.02, 0.10), (0.34, 1.36, 0.10), 0.07, 0.03, 0, IRON); k.beam('tuch', (0, 1.02, 0.10), (-0.16, 1.76, 0.10), 0.05, 0.03, 0, IRON)
    with k.on(Ss[0], q0, 4.25): crest(k, 1.15, 1.35)
    # Wehrplatte auf Kragsteinen, Zinnen
    a3 = 4.25; pw = rect(-a3, a3, -a3, a3); n = (6, 4, 0)[k.L]
    for i in range(4):
        with k.at(0, 0, 0, ry=PI / 2 * i):
            for j in range(n): x = lerp(-a2 + 0.25, a2 - 0.25, j / (n - 1)); k.box('koralle', x, Yt - 0.17, a2 + 0.42, 0.36, 0.34, 0.86, 0.04 if k.L == 0 else 0, None, '-z +y'); k.box('koralle', x, Yt - 0.52, a2 + 0.24, 0.34, 0.36, 0.5, 0.06 if k.L == 0 else 0, None, '-z +y'); k.box('koralle', x, Yt - 0.84, a2 + 0.11, 0.32, 0.28, 0.24, 0.04, None, '-z +y') if k.L == 0 else None
    k.mould('koralle', pw, [(a2 - a3 - 0.04, Yt - 0.02), (0, Yt - 0.02), (0.06, Yt + 0.06), (0.06, Yt + 0.22), (0.0, Yt + 0.30)] if k.L < 2 else [(a2 - a3 - 0.04, Yt - 0.6), (0.05, Yt), (0, Yt + 0.3)])
    yb = Yt + 0.30; yp = Yt + 1.25; t = 0.5; Sw = band_walls(k, 'stein', pw, yb, yp, 0, (), ST); inn = rect(-a3 + t, a3 - t, -a3 + t, a3 - t)
    for i in range(4): a, c = inn[(i + 1) % 4], inn[i]; S = wallseg(a[0], a[1], c[0], c[1]); k.wall('stein', S, [(0, yb), (S.L, yb), (S.L, yp), (0, yp)], (), (), (), mul(ST, 0.9))
    for i in range(4): k.f('stein', [(pw[i][0], yp, pw[i][1]), (pw[(i + 1) % 4][0], yp, pw[(i + 1) % 4][1]), (inn[(i + 1) % 4][0], yp, inn[(i + 1) % 4][1]), (inn[i][0], yp, inn[i][1])], None, None, (0, 1, 0))
    k.f('stein', [(p[0], yb + 0.02, p[1]) for p in inn], None, mul(ST, 1.05), (0, 1, 0)); m = a3 - t / 2
    for i in range(4):
        with k.at(0, 0, 0, ry=PI / 2 * i): merlons(k, (-m - t / 2, yp, m), (m - t / 2, yp, m), 1.15, 0.8, 0.95, t, tag=f'm{i}', last=False)
    # Turmstube mit Zeltdach
    a4 = 2.35; p4 = rect(-a4, a4, -a4, a4); Y4 = 16.0; o4 = {i: [W(a4 - 1.0, 14.35, 0.72, 1.2, True), W(a4 + 1.0, 14.35, 0.72, 1.2, i % 2 == 0)] for i in range(4)}
    S4 = band_walls(k, 'putz', p4, yb, Y4 + 0.1, 0, (), PU, o4); [window_dec(k, S, o, tag=f'q{i}{j}', bars=(1, 1), bw=0.12, plain=True, keyst=False) for i, S in enumerate(S4) for j, o in enumerate(o4[i]) if k.L == 0]
    _ecken(k, p4, yb + 0.05, Y4 - 0.35, None, 0.5, 0.5, 0.32, 0.05); k.mould('koralle', p4, [(0, Y4 - 0.3), (0.10, Y4 - 0.22), (0.10, Y4 - 0.04), (0.24, Y4 + 0.06)] if k.L < 2 else [(0, Y4 - 0.3), (0.24, Y4 + 0.06)])
    e = 0.52; ap = (0, 18.35, 0); poly_dach(k, 'schiefer', rect(-a4 - e, a4 + e, -a4 - e, a4 + e), Y4 + 0.02, ap, ap, 8, 0.95, 'zt', eave=0, capr=0.11, sag=0)
    if k.L < 2: k.lathe('tuch', [(0.20, 18.2), (0.16, 18.34), (0.06, 18.42), (0.15, 18.56), (0.15, 18.64), (0.05, 18.74), (0.022, 18.85), (0.018, 19.3)], (8, 5)[k.L], tint=COPPER, hard=50); k.box('tuch', 0.26, 19.08, 0, 0.56, 0.18, 0.02, 0, GOLD); k.f('tuch', [(-0.10, 18.99, 0.011), (-0.10, 19.17, 0.011), (-0.42, 19.08, 0.011)], None, GOLD, (0, 0, 1), True)
    for s in (-1, 1): lantern_wall(k, Ss[0], q0 + s * 1.55, 3.1, 0.5, 1.05)
    k.cbox(2 * q0, 2 * q0, 0, 0, 0, 13.8); k.floor(0, q0 + 0.75, 1.3, 0.5, 0, 0.5, 0.0); k.anchor('tuer', 0, 0.5, q0); k.anchor('flagge', 0, 19.2, 0)


# ================================================================ Kapelle
def kapelle(k):
    k.flush1 = 1.0; W, ZB, ZF = 2.75, -4.4, 2.7; Y0 = 0.35; Y2 = 4.35; YR = 6.9; path = rect(-W, W, ZB, ZF); D = ZF - ZB; PU = PUTZ_W; a = lambda u, lit=True: dict(kind='arch', u=u, v=1.75, w=0.72, h=1.95, depth=0.3, pane='licht' if lit else 'glas', n=5)
    ops = {0: [], 1: [a(D * t) for t in (0.17, 0.5, 0.83)], 2: [], 3: [a(D * t) for t in (0.17, 0.5, 0.83)]}
    k.mould('stein', path, [(0.14, -2.5), (0.14, 0.55), (0.02, 0.70)], True); Ss = []
    for i in range(4):
        p, q = path[i], path[(i + 1) % 4]; S = wallseg(p[0], p[1], q[0], q[1]); gi = i % 2 == 0; k.wall('putz', S, [(0, Y0), (S.L, Y0), (S.L, Y2 + 0.05)] + ([(S.L / 2, YR - 0.15)] if gi else []) + [(0, Y2 + 0.05)], ops[i], (), (), PU); Ss.append(S)
        for j, o in enumerate(ops[i]): window_dec(k, S, o, tag=f'w{i}{j}', bars=(1, 2), bw=0.15, plain=True, keyst=False)
        if k.L < 2 and not gi:                              # Strebepfeiler
            for t in (0.335, 0.665):
                with k.on(S, D * t, 0): k.box('koralle', 0, 0.7, 0.24, 0.52, 4.2, 0.5, 0, None, '-z -y'); k.f('koralle', [(-0.30, 2.78, 0.54), (0.30, 2.78, 0.54), (0.30, 3.45, 0), (-0.30, 3.45, 0)], None, None, (0, 1, 1)); [k.f('koralle', [(s * 0.30, 2.78, 0.54), (s * 0.30, 3.45, 0), (s * 0.30, 2.78, 0)], None, None, (s, 0, 0)) for s in (-1, 1)]; k.f('koralle', [(-0.30, 2.78, 0.54), (0.30, 2.78, 0.54), (0.30, 2.78, 0), (-0.30, 2.78, 0)], None, None, (0, -1, 0))
    _ecken(k, path, 0.75, Y2 - 0.1, (2, 3), 0.55, 0.55, 0.36)
    with k.at(0, 0, 0, ry=-PI / 2): satteldach(k, 'ziegel', ZB - 0.3, ZF + 0.05, 0, W + 0.42, Y2 - 0.34, YR, 8, 0.9, 'kd', eave=0.46, barge=mul(TINT['koralle'], 0.9), sag=0.02, sides=(1, 1))
    # Apsis
    ra = 1.75; m = (6, 6, 4)[k.L]; A = [(ra * math.sin(PI / 2 + PI * i / m), ZB + 0.05 + ra * math.cos(PI / 2 + PI * i / m)) for i in range(m + 1)]; ya = 3.35
    k.mould('stein', A, [(0.12, -2.5), (0.12, 0.55), (0.02, 0.70)], False, ends=False)
    for i in range(m):
        S = wallseg(A[i][0], A[i][1], A[i + 1][0], A[i + 1][1]); o = [dict(kind='arch', u=S.L / 2, v=1.6, w=0.42, h=1.15, depth=0.22, pane='licht', n=4)] if i in (1, m - 2) and k.L < 2 else []; k.wall('putz', S, [(0, Y0), (S.L, Y0), (S.L, ya), (0, ya)], o, (), (), PU); [window_dec(k, S, q, frame=None, bw=0.1, plain=True, sill=False, tag=f'a{i}') for q in o if k.L == 0]
    if k.L < 2: k.mould('koralle', A, [(0, ya - 0.18), (0.14, ya - 0.05), (0.14, ya + 0.05)], False, ends=False)
    for i in range(m):
        p, q = A[i], A[i + 1]; sc = 1.16; g = lambda t: (t[0] * sc, ya, ZB + 0.05 + (t[1] - ZB - 0.05) * sc); k.slope('ziegel', g(p), g(q), (0, 4.75, ZB + 0.1), (0, 4.75, ZB + 0.1), 5, 2, 0.05, 0.4, key=f'ap{i}', under=('holz', DARK), thick=0.07); k.caps('ziegel', g(p), (0, 4.8, ZB + 0.1), 0.09, 0.5, key=f'ag{i}', seg=3) if k.L == 0 else None
    # Glockenturm vorn: Portal, Rundfenster, offene Glockenstube, Zeltdach
    t = 1.62; z0, z1 = ZF - 0.55, ZF + 2 * t - 0.55; tp = rect(-t, t, z0, z1); zc = (z0 + z1) / 2; YT = 8.1; YB = 10.2; door = dict(kind='arch', u=t, v=Y0, w=1.35, h=2.6, depth=0.4, pane='holz', ptint=BLAU, n=7, bottom=False); ros = dict(kind='round', u=t, v=4.45, w=1.3, h=1.3, depth=0.22, pane='licht', n=6)
    to = {0: [door, ros], 1: [dict(kind='rect', u=t + 0.3, v=5.6, w=0.24, h=1.0, depth=0.25, pane='glas')], 3: [dict(kind='rect', u=t - 0.3, v=5.6, w=0.24, h=1.0, depth=0.25, pane='glas')]}
    k.mould('stein', tp, [(0.16, -2.5), (0.16, 0.55), (0.02, 0.70)], True) if k.L == 2 else k.mould('stein', [(-0.75, z1), (-t, z1), (-t, z0), (t, z0), (t, z1), (0.75, z1)][::-1], [(0.16, -2.5), (0.16, 0.55), (0.02, 0.70)], False)
    k.f('stein', [(-0.8, -2.5, z1 + 0.1), (0.8, -2.5, z1 + 0.1), (0.8, Y0, z1 + 0.1), (-0.8, Y0, z1 + 0.1)], None, None, (0, 0, 1)) if k.L < 2 else None
    TS = band_walls(k, 'putz', tp, Y0, YT, 0, (3.9, 6.6) if k.L == 0 else (), PU, to); door_dec(k, TS[0], door, tint=BLAU, bw=0.24, leaves=2, tag='d', step=False)
    window_dec(k, TS[0], ros, frame=None, sill=False, bw=0.16, tag='r')
    if k.L == 0:
        with k.on(TS[0], t, 5.1, 0.16): [k.box('koralle', 0, 0, 0, 0.055, 1.28, 0.08, 0, None, '-z -y +y') if q == 0 else None for q in range(1)]; [k.beam('koralle', (math.cos(PI * q / 3) * 0.62, math.sin(PI * q / 3) * 0.62, 0), (-math.cos(PI * q / 3) * 0.62, -math.sin(PI * q / 3) * 0.62, 0), 0.055, 0.08, 0, None, '-y +y') for q in (1, 2, 0)]; k.lathe('koralle', [(0.16, -0.0), (0.0, 0.0)], 8) if False else None
    _ecken(k, tp, 0.75, YT - 0.5, (0, 1), 0.55, 0.52, 0.34); _ecken(k, tp, 6.3, YT - 0.4, (2, 3), 0.55, 0.52, 0.34)
    k.mould('koralle', tp, [(0, YT - 0.35), (0.08, YT - 0.28), (0.08, YT - 0.1), (0.24, YT + 0.04), (0.24, YT + 0.16), (0.0, YT + 0.22), (-0.4, YT + 0.22)] if k.L < 2 else [(0, YT - 0.3), (0.22, YT + 0.1), (0, YT + 0.22)]); k.f('stein', [(p[0] * 0.8, YT + 0.21, zc + (p[1] - zc) * 0.8) for p in tp], None, mul(TINT['stein'], 0.7), (0, 1, 0))
    yo = YT + 0.2; u = t - 0.06; n = (8, 5, 3)[k.L]; r = 0.72; sp = 9.15; dk = 0.42
    for i in range(4):
        with k.at(0, 0, zc, ry=PI / 2 * i):
            po = [(-u, yo), (-r, yo), (-r, sp)] + [(-r * math.cos(PI * j / n), sp + r * math.sin(PI * j / n)) for j in range(1, n)] + [(r, sp), (r, yo), (u, yo), (u, YB), (-u, YB)]; k.f('putz', [(x, y, u) for x, y in po], None, PU, (0, 0, 1)); k.f('putz', [(x, y, u - dk) for x, y in po], None, mul(PU, 0.8), (0, 0, -1)) if k.L < 2 else None; W_ = po[1:-4 + 0]
            arc = po[1:n + 4 - 0]; arc = [q for q in po if abs(q[0]) <= r + 1e-6 and q[1] < YB - 0.01]
            for p, q in zip(arc, arc[1:]): k.f('koralle', [(p[0], p[1], u), (q[0], q[1], u), (q[0], q[1], u - dk), (p[0], p[1], u - dk)], None, None, (-(p[0] + q[0]), 2 * sp - p[1] - q[1] if p[1] > sp or q[1] > sp else 0, 0))
            with k.at(0, 0, u): arch_ring(k, 'koralle', sp, r - 0.01, r + 0.17, -0.03, 0.06, 7, tag=f'g{i}', lean=True)
            if k.L == 0: k.box('koralle', 0, yo + 0.38, u - 0.2, 2 * r, 0.10, 0.22, 0, None, '-x +x'); [k.box('koralle', x, yo + 0.16, u - 0.2, 0.12, 0.36, 0.14, 0, None, '-y +y') for x in (-0.42, 0, 0.42)]
    tq = rect(-u, u, zc - u, zc + u); k.mould('koralle', tq, [(0, YB - 0.12), (0.10, YB - 0.05), (0.10, YB + 0.08), (0.22, YB + 0.16)] if k.L < 2 else [(0, YB - 0.1), (0.2, YB + 0.16)]); k.f('holz', [(p[0], YB + 0.02, p[1]) for p in tq], None, mul(DARK, 0.6), (0, -1, 0))
    poly_dach(k, 'ziegel', rect(-u - 0.34, u + 0.34, zc - u - 0.34, zc + u + 0.34), YB + 0.14, (0, 11.45, zc), (0, 11.45, zc), 5, 0.95, 'gt', eave=0.45, capr=0.1, sag=0)
    if k.L < 2:                                             # Glocke, Joch, Wetterfahne: Wellensonne (eigene Zier)
        k.lathe('tuch', [(0.40, 8.72), (0.36, 8.80), (0.28, 9.02), (0.24, 9.28), (0.17, 9.42), (0.0, 9.47)], (12, 7)[k.L], 0, zc, tint=mul(GOLD, 0.62), hard=50); k.lathe('tuch', [(0.39, 8.73), (0.20, 9.2), (0, 9.25)][::-1], (12, 7)[k.L], 0, zc, tint=(0.10, 0.07, 0.03)); k.lathe('tuch', [(0.0, 8.62), (0.07, 8.68), (0.05, 8.78), (0.015, 9.1)], 6, 0, zc, tint=IRON); k.beam('holz', (-1.3, 9.55, zc), (1.3, 9.55, zc), 0.18, 0.2, 0, DARK)
        k.lathe('tuch', [(0.13, 11.35), (0.10, 11.5), (0.04, 11.56), (0.10, 11.66), (0.03, 11.74), (0.018, 12.0)], 6, 0, zc, tint=COPPER, hard=50); k.tube('tuch', [(math.cos(q) * 0.17, 12.12 + math.sin(q) * 0.17, zc) for q in [2 * PI * i / 10 for i in range(11)]], 0.024, 4, GOLD, False)
        if k.L == 0: [k.beam('tuch', (math.cos(q) * 0.19, 12.12 + math.sin(q) * 0.19, zc), (math.cos(q) * 0.31, 12.12 + math.sin(q) * 0.31, zc), 0.03, 0.02, 0, GOLD, '-y') for q in [2 * PI * i / 8 for i in range(8)]]
    steps(k, 'koralle', 0, z1 + 1.0, 2.4, 2, Y0 / 2, 0.42); lantern_wall(k, TS[0], t - 1.12, 2.7, 0.36, 0.8); lantern_wall(k, TS[0], t + 1.12, 2.7, 0.36, 0.8)
    k.cbox(2 * W, D, 0, (ZB + ZF) / 2, 0, Y2); k.cbox(2 * t, z1 - z0, 0, zc, 0, YB); k.ccirc(ra, 0, ZB, ya); k.floor(0, round(z1 + 0.5, 2), 1.2, 0.5, 0, Y0, 0.0); k.anchor('tuer', 0, Y0, z1); k.anchor('glocke', 0, 9.1, zc)


# ================================================================ Seemauer mit Treppe
def _ankerzier(k, z=0.226):
    """vergoldeter Anker mit Rauten auf dem Kontorschild"""
    F_ = lambda pts: k.f('tuch', [(x, y, z) for x, y in pts], None, GOLD, (0, 0, 1))
    F_([(-0.02, -0.17), (0.02, -0.17), (0.02, 0.10), (-0.02, 0.10)]); F_([(-0.10, 0.045), (0.10, 0.045), (0.10, 0.08), (-0.10, 0.08)])
    q = lambda a, r, cy: (r * math.sin(a), cy + r * math.cos(a))
    for i in range(6): a, b = 2 * PI * i / 6, 2 * PI * (i + 1) / 6; F_([q(a, 0.05, 0.145), q(b, 0.05, 0.145), q(b, 0.027, 0.145), q(a, 0.027, 0.145)])
    for i in range(6): a, b = PI * (0.62 + 0.76 * i / 6), PI * (0.62 + 0.76 * (i + 1) / 6); F_([q(a, 0.19, 0.01), q(b, 0.19, 0.01), q(b, 0.15, 0.01), q(a, 0.15, 0.01)])
    for s in (-1, 1):
        F_([(s * 0.22, -0.10), (s * 0.13, -0.05), (s * 0.20, 0.03)])
        for x, r in ((0.55, 0.05), (0.80, 0.075), (1.05, 0.05), (1.38, 0.10)): F_([(s * x - r, 0), (s * x, -r * 1.4), (s * x + r, 0), (s * x, r * 1.4)])


def seemauer_treppe(k):
    w1.seemauer(k, True); Y = w1.MAUER_Y; zi = -2.0; n = int(math.ceil(Y / 0.215)); run = 0.31; w = 1.75; x0 = -5.1; xe = x0 + n * run; zc = zi - w / 2; X1 = 5.3; zw = zc - w / 2 - 0.16
    k.box('stein', (x0 + X1) / 2, -1.3, zc, X1 - x0, 2.4, w, 0, mul(TINT['stein'], 0.9), '-y +z')
    with k.at(x0, 0, zc, ry=PI / 2): steps(k, 'stein', 0, 0.0, w, n, Y / n, run, dirz=-1, solid=True, sides='-x')
    k.box('stein', (xe + X1) / 2, Y / 2 - 0.05, zc, X1 - xe, Y + 0.1 - 0.0, w, 0, None, '-y +z')
    # Wange mit Bogennische (Lagerraum unter dem Podest), Abdeckung, Endpfosten
    o = dict(kind='arch', u=xe + 1.0, v=0.06, w=1.35, h=2.45, depth=0.26, pane='holz', ptint=DARK, n=6); S = Plane(0, zw - 0.15, 0, -1); pr = [(x0 - 0.3, -2.5), (X1, -2.5), (X1, Y), (xe, Y), (x0 - 0.3, 0.35)]
    o['u'] = -(xe + 0.95); k.wall('stein', S, [(-x, y) for x, y in pr][::-1], [o], (), [-x for x in (-2.6, 0.0)] if k.L == 0 else ()); door_dec(k, S, o, tint=DARK, bw=0.24, leaves=1, tag='tt', step=False)
    k.f('stein', [(x, y, zw + 0.15) for x, y in pr], None, None, (0, 0, 1)); k.f('stein', [(X1, -2.5, zw - 0.15), (X1, -2.5, zw + 0.15), (X1, Y, zw + 0.15), (X1, Y, zw - 0.15)], None, None, (1, 0, 0)); k.f('stein', [(X1, -2.5, zw + 0.15), (X1, -2.5, zi), (X1, Y, zi), (X1, Y, zw + 0.15)], None, None, (1, 0, 0)) if k.L == 2 else None
    w1.bosses(k, S, -5.0, 4.4, 0.4, 5.0, 34, 'tw', [w1.av(o, 0.6)] + [(-lerp(x0, xe, t), 0.6, lerp(0.35, Y, t) + 5.5, 6.0) for t in (0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95)])
    [w1.course(k, 'koralle', (X1, zw - 0.15), (xe + 0.02, zw - 0.15), Y - 0.30, 0.26, 0.09, 0.75, 0.2, mul(TINT['koralle'], 0.95), 'tk')] if hasattr(w1, 'course') and k.L < 2 else None
    m = n // 3 if k.L == 0 else 1
    for i in range(m):
        t0, t1 = i / m, (i + 1) / m; A, B = Vector((lerp(x0 - 0.3, xe, t0), lerp(0.35, Y, t0) + 0.07, zw)), Vector((lerp(x0 - 0.3, xe, t1), lerp(0.35, Y, t1) + 0.07, zw)); k.beam('koralle', A + (B - A) * 0.01, B - (B - A) * 0.01, 0.42, 0.16, 0.03, mul(TINT['koralle'], 1 + hs('wa', i) * 0.12))
    nb = 3 if k.L == 0 else 1
    for i in range(nb): xa, xb = lerp(xe - 0.02, X1, i / nb), lerp(xe - 0.02, X1, (i + 1) / nb); k.box('stein', (xa + xb) / 2, Y + 0.42, zw, xb - xa - 0.01, 0.84, 0.32, 0, None, '-y'); k.box('koralle', (xa + xb) / 2, Y + 0.90, zw, xb - xa - 0.01, 0.15, 0.46, 0.03, mul(TINT['koralle'], 1 + hs('wb', i) * 0.12))
    k.box('stein', X1 - 0.16, Y + 0.42, (zw + zi) / 2 - 0.05, 0.32, 0.84, zi - zw - 0.45, 0, None, '-y'); k.box('koralle', X1 - 0.16, Y + 0.90, (zw + zi) / 2 - 0.05, 0.46, 0.15, zi - zw - 0.42, 0.03)
    k.box('stein', x0 - 0.3, 0.35, zw, 0.55, 1.6, 0.55, 0.05, None, '-y'); k.box('koralle', x0 - 0.3, 1.21, zw, 0.68, 0.14, 0.68, 0.04); k.lathe('koralle', [(0.14, 1.27), (0.24, 1.42), (0.26, 1.56), (0.18, 1.74), (0, 1.80)], (10, 6, 4)[k.L], x0 - 0.3, zw, hard=70)
    if k.L < 2: k.box('stein', -5.75, 1.9, zi - 0.22, 0.5, 8.8, 0.44, 0, mul(TINT['stein'], 1.03), '+z -y') if False else None
    lantern_wall(k, S, -(xe + 0.95) + 1.15, 2.35, 0.42, 0.9)
    k.cbox(X1 - xe, w, (xe + X1) / 2, zc, 0, Y); k.cbox(X1 - x0 + 0.4, 0.4, (X1 + x0 - 0.3) / 2, zw, 0, 1.1); k.cbox(X1 - xe, 0.4, (xe + X1) / 2, zw, 0, Y + 0.95); k.cbox(0.4, zi - zw - 0.4, X1 - 0.16, (zw + zi) / 2, 0, Y + 0.95)
    k.floor((xe + X1) / 2, zc, (X1 - xe) / 2, w / 2, 0, Y); k.floor((x0 + xe) / 2, zc, w / 2, (xe - x0) / 2, 90, 0, Y); k.anchor('treppe', x0, 0, round(zc, 2))


# ================================================================ Hafenkran mit zwei Treträdern
def hafenkran(k):
    wd = mul(TINT['holz'], 0.72); d2 = mul(TINT['holz'], 0.5); sg = (20, 12, 8)[k.L]
    k.lathe('stein', [(2.35, -2.5), (2.35, 0.36), (2.22, 0.5)] if k.L < 2 else [(2.35, -2.5), (2.35, 0.4)], sg, hard=20); k.lathe('koralle', [(2.22, 0.5), (2.30, 0.54), (2.30, 0.68), (2.18, 0.76), (0, 0.78)] if k.L < 2 else [(2.35, 0.4), (2.35, 0.74), (0, 0.78)], sg, hard=20)
    if k.L == 0: [k.on(Cyl(2.35, 2.35), 2 * PI * 2.35 * (i + 0.5 * lay) / 14, 0.05 + 0.34 * lay) and None for i in range(0) for lay in (0, 1)]
    if k.L == 0:
        for lay in (0, 1):
            for i in range(14):
                with k.on(Cyl(2.33, 2.33), 2 * PI * 2.33 * (i + 0.5 * lay) / 14, -0.02 + 0.36 * lay): k.ashlar('stein', 0, 0, 1.0, 0.33, 0.07, 0.03, mul(TINT['stein'], 1 + hs('kb', lay, i) * 0.14), -0.05, 0.01)
    k.lathe('holz', [(1.95, 0.76), (1.95, 0.98), (0, 0.98)], sg, tint=d2, hard=20)
    # Schwellen, Königsstock, Böcke
    for s in (-1, 1): k.box('holz', s * 0.62, 1.10, 0, 0.26, 0.26, 3.5, 0.03 if k.L == 0 else 0, wd); k.box('holz', 0, 1.33, s * 1.35, 1.75, 0.22, 0.24, 0, wd) if k.L < 2 else None
    k.box('holz', 0, 3.7, -0.35, 0.42, 5.4, 0.42, 0.05 if k.L == 0 else 0, wd, '-y'); ya = 3.0
    for s in (-1, 1):
        k.beam('holz', (s * 0.62, 1.2, 1.45), (s * 0.24, 5.4, -0.25), 0.22, 0.24, 0, wd); k.beam('holz', (s * 0.62, 1.2, -1.6), (s * 0.24, 6.0, -0.45), 0.22, 0.24, 0, wd)
        k.box('holz', s * 0.62, ya, -0.05, 0.24, 0.28, 2.0, 0, wd) if k.L < 2 else None
    # Ausleger: Doppelbaum, Streben, Kopf mit Rolle
    P0, P1 = Vector((0, 1.7, -1.35)), Vector((0, 8.75, 3.35)); jp = lambda t, x=0.0: (x, lerp(P0.y, P1.y, t), lerp(P0.z, P1.z, t))
    for s in (-1, 1): k.beam('holz', jp(0, s * 0.40), jp(1, s * 0.13), 0.22, 0.30, 0.03 if k.L == 0 else 0, wd)
    for t in ((0.3, 0.45, 0.6, 0.75, 0.9) if k.L == 0 else (0.5, 0.8) if k.L == 1 else ()): k.beam('holz', jp(t, -lerp(0.42, 0.15, t) - 0.12), jp(t, lerp(0.42, 0.15, t) + 0.12), 0.12, 0.12, 0, d2)
    k.beam('holz', (0, 6.25, -0.35), jp(0.80), 0.16, 0.18, 0, wd); k.beam('holz', (0, 4.4, -0.2), jp(0.58), 0.18, 0.2, 0, wd); k.beam('holz', (0, 6.2, -0.35), (0, 1.3, -1.75), 0.14, 0.16, 0, wd) if k.L < 2 else None
    if k.L < 2:
        with k.at(-0.08, 8.62, 3.36, rz=-PI / 2): k.lathe('tuch', [(0, 0), (0.30, 0), (0.24, 0.05), (0.24, 0.11), (0.30, 0.16), (0, 0.16)], (12, 7)[k.L], tint=mul(IRON, 1.3), hard=30)
        k.beam('tuch', (-0.28, 8.62, 3.36), (0.28, 8.62, 3.36), 0.07, 0.07, 0, IRON); [k.box('tuch', *jp(t), lerp(0.95, 0.45, t) + 0.12, 0.10, 0.42, 0, IRON) for t in ((0.12, 0.93) if k.L == 0 else ())]
    # Seil: Trommel → Rolle → Haken mit Kiste
    zs = 3.36 + 0.27; k.tube('tuch', [(0, ya + 0.18, 0.05), (0, 8.85, 3.2)], 0.035, 4 if k.L < 2 else 3, ROPE, False); k.tube('tuch', [(0, 8.62, zs), (0, 3.0, zs), (0, 2.62, zs)] if k.L < 2 else [(0, 8.62, zs), (0, 1.5, zs)], 0.035, 4 if k.L < 2 else 3, ROPE, False)
    if k.L < 2:
        k.lathe('tuch', [(0.0, 2.50), (0.11, 2.54), (0.13, 2.70), (0.05, 2.80), (0, 2.82)], 6, 0, zs, tint=IRON, hard=50); k.tube('tuch', [(0, 2.52, zs), (0, 2.36, zs), (0.10, 2.24, zs), (0.20, 2.30, zs), (0.21, 2.42, zs)], [0.035, 0.04, 0.045, 0.035, 0.015], 5, IRON)
        for sx in (-1, 1):
            for sz in (-1, 1): k.tube('tuch', [(0.1, 2.28, zs), (sx * 0.42, 1.52, zs + sz * 0.42)], 0.02, 3, ROPE, False)
    crate(k, 0, 0.62, zs, 0.88, 0.0, tag='kr', frei=k.L < 2)
    # Treträder: Felgenringe, Speichen, Laufbohlen
    R = 1.82; m = (16, 10, 7)[k.L]
    for s in (-1, 1):
        xi, xo = s * 1.05, s * 2.15
        for x in (xi, xo):
            for i in range(m):
                a, b = 2 * PI * i / m, 2 * PI * (i + 1) / m; q = lambda t, r, X: (X, ya + math.cos(t) * r, -0.05 + math.sin(t) * r); X0, X1 = x - 0.05, x + 0.05; r0, r1 = R - 0.2, R; c = mul(wd, 1 + hs('rf', s, i, x > xi) * 0.15)
                if k.L == 2: k.f('holz', [q(a, r0, x), q(b, r0, x), q(b, r1, x), q(a, r1, x)], None, c, (1, 0, 0), True); continue      # Ferne: Kranz als beidseitiges Blatt
                for X, nx in (((X0, -1), (X1, 1)) if k.L < 2 else ((X0, -1),) if x < 0 and x == min(xi, xo) or x > 0 and x == min(xi, xo) else ((X1, 1),)): k.f('holz', [q(a, r0, X), q(b, r0, X), q(b, r1, X), q(a, r1, X)], None, c, (nx, 0, 0))
                mid = (a + b) / 2; k.f('holz', [q(a, r1, X0), q(b, r1, X0), q(b, r1, X1), q(a, r1, X1)], None, c, (0, math.cos(mid), math.sin(mid)))
                if k.L < 2: k.f('holz', [q(a, r0, X0), q(b, r0, X0), q(b, r0, X1), q(a, r0, X1)], None, c, (0, -math.cos(mid), -math.sin(mid)))
            for i in range(3 if k.L < 2 else 1): a = PI * i / 3 + 0.2; k.beam('holz', (x, ya + math.cos(a) * (R - 0.1), -0.05 + math.sin(a) * (R - 0.1)), (x, ya - math.cos(a) * (R - 0.1), -0.05 - math.sin(a) * (R - 0.1)), 0.09, 0.11, 0, d2, '-y +y')
        for i in range(m * 2 if k.L == 0 else m):
            mm = m * 2 if k.L == 0 else m; a = 2 * PI * (i + 0.5) / mm
            with k.at((xi + xo) / 2, ya + math.cos(a) * (R - 0.13), -0.05 + math.sin(a) * (R - 0.13), rx=a):
                bx, bz = (abs(xo - xi) - 0.1) / 2, PI * (R - 0.13) / mm * 0.95
                if k.L == 2: k.f('holz', [(-bx, 0, -bz), (bx, 0, -bz), (bx, 0, bz), (-bx, 0, bz)], None, mul(TINT['holz'], 0.95), (0, 1, 0), True); continue      # Ferne: Bohle als beidseitiges Blatt
                k.box('holz', 0, 0, 0, abs(xo - xi) - 0.1, 0.045, 2 * PI * (R - 0.13) / mm * 0.86, 0, mul(TINT['holz'], 0.85 + 0.25 * h('tb', s, i)), '-x +x')
        k.box('holz', s * 2.42, 2.0, -0.05, 0.2, 2.0, 0.24, 0, wd, '-y') if k.L < 2 else None; k.box('holz', s * 1.5, 1.06, -0.05, 2.1, 0.2, 0.3, 0, wd) if k.L < 2 else None
    k.beam('holz', (-2.55, ya, -0.05), (2.55, ya, -0.05), 0.24, 0.24, 0, d2)
    with k.at(-0.48, ya, -0.05, rz=-PI / 2): k.lathe('tuch', [(0.20, 0), (0.24, 0.05), (0.24, 0.91), (0.20, 0.96)], (10, 6, 5)[k.L], tint=ROPE, hard=30)
    # Wetterdach aus Schindeln über den Rädern
    SH = (0.27, 0.22, 0.17); satteldach(k, 'schiefer', -2.85, 2.85, -0.95, 1.45, 5.35, 6.45, 5, 0.8, 'wt', tint=SH, barge=d2, capr=0.1, lift=0.05, thick=0.07, sag=0.02, hh=0.22)
    if k.L < 2: [k.beam('holz', (s * 2.42, 2.9, -0.05), (s * 2.42, 5.6, -0.95 + 0.9 * 0.3), 0.14, 0.14, 0, wd) for s in (-1, 1)]; k.beam('holz', (-2.6, 6.2, -0.95), (2.6, 6.2, -0.95), 0.14, 0.16, 0, wd); [k.beam('holz', (s * 2.42, 2.0, -0.1), (s * 2.42, 5.35, -2.2), 0.12, 0.12, 0, wd) for s in (-1, 1)]
    k.tube('tuch', [(0.9 + math.cos(q) * 0.3, 0.86 + 0.02 * i, 1.35 + math.sin(q) * 0.3) for i, q in enumerate([2 * PI * j / 8 for j in range(17)])], 0.045, 4, ROPE) if k.L == 0 else None
    lantern(k, 0.0, 5.9, 1.05, 0.95) if k.L < 2 else None; k.ccirc(2.35, 0, 0, 0.98); k.cbox(5.0, 3.6, 0, -0.05, 0, 5.0); k.cbox(0.95, 0.95, 0, round(zs, 2), 0, 1.55); k.anchor('haken', 0, 2.3, round(zs, 2)); k.anchor('ausleger', 0, 8.7, 3.36)


W2 = dict(welle=2)
MODELS = {
    'kontor': dict(fn=kontor, big=True, view=(0.42, 0.2), view2=(2.7, 0.35), shots=[((4, 2.4, 12), (0, 3.6, 2.5), 52)], **W2),
    'zollturm': dict(fn=zollturm, big=True, view=(0.5, 0.14), view2=(2.6, 0.4), shots=[((4.5, 2.0, 10), (0, 3.2, 3), 50), ((7, 17, 14), (0, 13.5, 0), 36)], **W2),
    'kapelle': dict(fn=kapelle, big=False, view=(0.55, 0.18), view2=(2.7, 0.35), shots=[((3, 1.9, 11), (0, 3.4, 3), 50)], **W2),
    'seemauer_treppe': dict(fn=seemauer_treppe, big=True, view=(2.7, 0.3), view2=(0.5, 0.3), shots=[((-7.5, 3.0, -9), (0, 2.6, -2), 50)], **W2),
    'hafenkran': dict(fn=hafenkran, big=False, view=(0.75, 0.15), view2=(2.5, 0.3), shots=[((5.5, 2.2, 6.5), (0, 3.4, 0), 50)], **W2),
}
