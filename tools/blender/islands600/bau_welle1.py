# Insel-Kit 6.0 – BAU, Welle 1: Leuchtturm, Mühle, Seemauer, Bastion, Seetor, Palast, Eisenfort, Leuchtfeuer
from kitlib import *
from parts import *

PUTZ_W = (0.80, 0.77, 0.68)        # Kalkweiß
OCKER = (0.74, 0.60, 0.36)
SLIT = (0.85, 0.50, 0.20)


def bosses(k, S, u0, u1, v0, v1, n, tag, avoid=(), role='stein', tint=None, sz=(0.62, 0.32), out=0.05):
    """vereinzelt vorstehende Mauersteine (Relief der Silhouette)"""
    if k.L: return
    done = []
    for i in range(n * 3):
        if len(done) >= n: break
        u, v = lerp(u0, u1, h(k.id, tag, i, 'u')), lerp(v0, v1, h(k.id, tag, i, 'v')); v = round(v / 0.36) * 0.36
        w, hh = sz[0] * (0.7 + 0.7 * h(tag, i, 'w')), sz[1] * (0.8 + 0.4 * h(tag, i, 'h'))
        if any(abs(u - a) < b + w / 2 and abs(v - c) < d + hh / 2 for a, b, c, d in avoid): continue
        if any(abs(u - a) < 1.0 and abs(v - b) < 0.4 for a, b in done): continue
        done.append((u, v))
        with k.on(S, u, v): k.ashlar(role, 0, 0, w, hh, out * (0.7 + 0.5 * h(tag, i, 'o')), 0.03, mul(tint or TINT[role], 1 + hs(tag, i, 'c') * 0.12), -0.02, 0.02)


def av(o, m=0.3): return (o['u'], o['w'] / 2 + m, o['v'] + o['h'] / 2, o['h'] / 2 + m)


# ================================================================ Leuchtturm
def leuchtturm(k):
    seg = (28, 14, 8)[k.L]; ph = -PI / 8
    base = ngon(4.0, 8, ph)
    k.mould('stein', scale_path(base, 1.03), [(0, -2.5), (0, 0.42), (-0.12, 0.58)], True)
    # achteckiger Steinsockel mit Tür und Fenstern
    y0, y1 = 0.5, 4.7; L = 2 * 4.0 * math.sin(PI / 8)
    door = dict(kind='arch', u=L / 2, v=0.62, w=1.3, h=2.55, depth=0.45, pane='holz', ptint=DARK)
    win = lambda lit: dict(kind='arch', u=L / 2, v=2.05, w=0.72, h=1.45, depth=0.4, pane='licht' if lit else 'glas')
    ops = {0: [door], 2: [win(1)], 4: [win(0)], 6: [win(1)]}
    Ss = band_walls(k, 'stein', base, y0, y1, 0.045, rows=(1.5, 3.9), ops=ops)
    for i, S in enumerate(Ss):
        o = ops.get(i, [None])[0]
        if i == 0: door_dec(k, S, door, tint=(0.30, 0.10, 0.06), leaves=1, tag='t', step=False)
        elif o: window_dec(k, S, o, tag=f's{i}', bars=(1, 2), sill=True)
        bosses(k, S, 0.8, L - 0.8, 1.0, 4.2, 4, f'b{i}', [av(o, 0.45)] if o else [])
    for i in range(8):
        p, a, b = base[i], base[i - 1], base[(i + 1) % 8]
        e1 = ((a[0] - p[0]) / L, (a[1] - p[1]) / L); e2 = ((b[0] - p[0]) / L, (b[1] - p[1]) / L)
        f = lambda y, p=p: (p[0] * (1 - 0.045 * (y - y0) / 3.7), p[1] * (1 - 0.045 * (y - y0) / 3.7))
        k.quoins(p[0], p[1], e1, e2, y0 + 0.1, y1, 0.52, 0.66, 0.42, wf=f)
    k.mould('koralle', scale_path(base, 0.955), [(0.0, y1 - 0.12), (0.12, y1 - 0.02), (0.12, y1 + 0.10), (0.26, y1 + 0.22), (0.26, y1 + 0.40), (0.05, y1 + 0.52), (-0.75, y1 + 0.70)])
    steps(k, 'stein', 0, 4.52, 2.3, 3, 0.2, 0.32)
    if k.L < 2:
        for s in (-1, 1): k.box('koralle', s * 1.32, 0.34, 4.05, 0.36, 0.9, 0.95, 0.05)
    # Schaft in fünf Farbzonen
    r = lambda v: 1.95 + 1.05 * max(0.0, (22.2 - v) / 17.2) ** 1.3; R = 2.6
    S = Cyl(r, R); H = PI * R
    zones = [(5.2, 9.0, PUTZ_W), (9.0, 12.6, RED), (12.6, 16.0, PUTZ_W), (16.0, 19.2, RED), (19.2, 22.2, PUTZ_W)]
    wins = [(0.0, 6.6, 1), (2.15, 10.2, 1), (-1.9, 13.6, 0), (0.35, 16.8, 1), (-2.6, 19.9, 0), (0.0, 20.0, 1)]
    for a, b, c in zones:
        o = [dict(kind='arch', u=x * R, v=v, w=0.62, h=1.35, depth=0.35, pane='licht' if lit else 'glas', rtint=mul(PUTZ_W, 0.9)) for x, v, lit in wins if a < v < b]
        if k.L == 2: o = [q for q in o if q['pane'] == 'licht']
        k.wall('putz', S, [(-H, a), (H, a), (H, b), (-H, b)], o, [(a + b) / 2] if k.L < 2 else (), [H * (2 * i / seg - 1) for i in range(1, seg)], c)
        for i, q in enumerate(o): window_dec(k, S, q, tag=f'z{a}{i}', bars=(1, 1), bw=0.13)
        if a > 6 and k.L < 2: k.lathe('koralle', [(r(a) - 0.02, a - 0.07), (r(a) + 0.06, a - 0.05), (r(a) + 0.06, a + 0.05), (r(a) - 0.02, a + 0.07)], seg)
    # Galerie auf Konsolen
    k.lathe('koralle', [(1.95, 21.75), (2.08, 21.85), (2.08, 22.02), (2.0, 22.1), (2.0, 22.75)], seg)
    n = 16 if k.L == 0 else 7
    if k.L < 2:
        for i in range(n):
            with k.at(ry=2 * PI * (i + 0.5) / n):
                k.box('koralle', 0, 22.62, 2.55, 0.26, 0.30, 1.3, 0.03, None, '-z +y'); k.box('koralle', 0, 22.32, 2.30, 0.24, 0.32, 0.72, 0.05, None, '-z +y')
                if k.L == 0: k.box('koralle', 0, 22.08, 2.14, 0.22, 0.20, 0.36, 0.05, None, '-z +y')
    k.lathe('koralle', [(1.9, 22.74), (3.20, 22.74), (3.34, 22.80), (3.34, 22.90), (3.26, 23.0), (1.6, 23.02)], seg, hard=20)
    rail_iron(k, [(math.sin(2 * PI * i / 16) * 3.14, 23.0, math.cos(2 * PI * i / 16) * 3.14) for i in range(16)] if k.L < 1 else [(math.sin(2 * PI * i / 8) * 3.14, 23.0, math.cos(2 * PI * i / 8) * 3.14) for i in range(8)], 1.08, 0.42, closed=True, mid=1)
    # Wachstube
    W = Cyl(1.72, 1.72); H = PI * 1.72; sg = (20, 12, 8)[k.L]
    o = [dict(kind='rect', u=0, v=23.06, w=0.8, h=1.75, depth=0.2, pane='holz', ptint=DARK)] + [dict(kind='round', u=x * 1.72, v=23.75, w=0.56, h=0.56, depth=0.18, pane='licht') for x in (1.6, -1.6, 2.9)]
    k.wall('putz', W, [(-H * 1.0, 23.0), (H, 23.0), (H, 25.1), (-H, 25.1)], o if k.L < 2 else (), (), [H * (2 * i / sg - 1) for i in range(1, sg)], PUTZ_W)
    if k.L == 0:
        for q in o[1:]: window_dec(k, W, q, frame=None, sill=False, bw=0.07)
    k.lathe('koralle', [(1.72, 24.95), (1.86, 25.02), (2.2, 25.12), (2.3, 25.2), (2.3, 25.3), (1.3, 25.32)], sg, hard=20)
    if k.L < 2: rail_iron(k, [(math.sin(2 * PI * i / 12) * 2.18, 25.3, math.cos(2 * PI * i / 12) * 2.18) for i in range(12)], 0.85, 1.2, closed=True, mid=1, r=0.022)
    # Laternenhaus: Eisenbrüstung, Sprossen, Linsenkörper, Kupferhaube
    k.lathe('tuch', [(1.42, 25.3), (1.42, 25.86), (1.48, 25.9), (1.48, 25.98), (0.25, 25.985)], sg, tint=mul(RED, 0.8), hard=20)
    A = [(math.sin(2 * PI * i / 10) * 1.40, math.cos(2 * PI * i / 10) * 1.40) for i in range(10)]
    if k.L < 2:
        for i in range(10):
            a, b = A[i], A[(i + 1) % 10]; k.beam('tuch', (a[0], 25.95, a[1]), (a[0], 28.0, a[1]), 0.07, 0.07, 0, IRON, '-y +y')
            if k.L == 0:
                k.beam('tuch', (a[0], 25.98, a[1]), (b[0], 27.45, b[1]), 0.03, 0.03, 0, IRON, '-y +y'); k.beam('tuch', (b[0], 25.98, b[1]), (a[0], 27.45, a[1]), 0.03, 0.03, 0, IRON, '-y +y')
                k.beam('tuch', (a[0], 27.47, a[1]), (b[0], 27.47, b[1]), 0.05, 0.05, 0, IRON, '-y +y')
            k.f('glas', [(a[0], 27.47, a[1]), (b[0], 27.47, b[1]), (b[0], 27.98, b[1]), (a[0], 27.98, a[1])], None, None, (a[0] + b[0], 0, a[1] + b[1]))
        prof = [(0.22, 25.98), (0.30, 26.0)]
        for i in range((9, 3)[k.L]):
            m = (9, 3)[k.L]; t0, t1 = i / m, (i + 1) / m; q = lambda t: 0.45 + 0.42 * math.sin(PI * t) ** 0.8
            prof += [(q(t0) - 0.02, 26.05 + 1.35 * t0), (q((t0 + t1) / 2) + 0.05, 26.05 + 1.35 * (t0 + t1) / 2)]
        k.lathe('licht', prof + [(0.42, 27.42), (0.2, 27.46)], (14, 8)[k.L], hard=12)
        k.lathe('tuch', [(0.16, 27.4), (0.16, 28.0)], 6, tint=IRON)
    else: k.lathe('licht', [(1.36, 25.98), (1.36, 27.98)], sg, flat=True)
    dome = [(1.40, 27.95), (1.74, 27.96), (1.78, 28.06), (1.62, 28.14), (1.50, 28.42), (1.22, 28.80), (0.82, 29.06), (0.42, 29.18), (0.30, 29.22), (0.30, 29.36), (0.38, 29.42)]
    k.lathe('tuch', dome if k.L < 2 else [dome[0], dome[2], dome[5], dome[7], (0, 29.4)], sg, tint=COPPER, hard=34)
    k.lathe('tuch', [(1.40, 27.96), (0.0, 27.99)][::-1], sg, tint=mul(COPPER, 0.6))
    if k.L < 2: k.lathe('tuch', [(0.38, 29.42), (0.12, 29.46), (0.20, 29.56), (0.20, 29.66), (0.08, 29.74), (0.03, 29.78), (0.012, 30.0)], 8, tint=GOLD, hard=50)
    if k.L == 0:
        for i in range(10):
            a = 2 * PI * (i + 0.5) / 10; k.tube('tuch', [(math.sin(a) * x * 1.01, y + 0.015, math.cos(a) * x * 1.01) for x, y in dome[3:8]], 0.028, 4, mul(COPPER, 1.15), False)
    # Laternen an der Tür
    lantern_wall(k, Ss[0], L / 2 - 1.12, 2.7, 0.40, 0.8); lantern_wall(k, Ss[0], L / 2 + 1.12, 2.7, 0.40, 0.8)
    k.lamp(0, 26.7, 0, 'lamp'); k.anchor('licht', 0, 26.7, 0)
    k.ccirc(3.95, 0, 0, 5.2); k.floor(0, 4.2, 1.15, 0.5, 0, 0.55, 0.05)


# ================================================================ Mühle
def muehle(k):
    seg = (28, 14, 8)[k.L]
    r = lambda v: 3.62 - 0.92 * clamp((v - 1.2) / 8.4) ** 0.85; R = 3.3; H = PI * R
    # Steinsockel aus Quaderlagen
    k.lathe('stein', [(3.98, -2.5), (3.98, 0.9), (3.86, 1.05)], seg, hard=20)
    if k.L == 0:
        for lay in range(2):
            m = 22
            for i in range(m):
                a = 2 * PI * (i + 0.5 * lay) / m
                if abs(math.remainder(a, 2 * PI)) < 0.30: continue
                with k.at(0, 0, 0, ry=a): k.ashlar('stein', 0, 0.26 + 0.5 * lay, 1.04 + hs('ms', lay, i) * 0.04, 0.455, 4.05 - 0.03 * lay + 0.02 * hs('mo', lay, i), 0.045, mul(TINT['stein'], 1 + hs('mc', lay, i) * 0.14), 3.88, 0.012)
    k.lathe('koralle', [(3.90, 1.0), (4.0, 1.04), (4.0, 1.16), (3.62, 1.30)], seg, hard=20)
    S = Cyl(r, R)
    door = dict(kind='arch', u=0, v=0.32, w=1.35, h=2.5, depth=0.42, pane='holz', ptint=(0.10, 0.20, 0.22))
    wins = [(0.95, 2.0, 1), (-0.95, 2.0, 0), (1.9, 5.4, 1), (-1.75, 5.6, 1), (0.0, 7.55, 1), (2.7, 2.4, 0), (3.0 - 0.15, 7.0, 0)]
    o = [dict(kind='seg', u=x * R, v=v, w=0.78, h=1.25, depth=0.34, pane='licht' if l else 'glas') for x, v, l in wins]
    gdoor = dict(kind='seg', u=0, v=4.36, w=0.95, h=1.95, depth=0.34, pane='holz', ptint=(0.10, 0.20, 0.22))
    k.wall('putz', S, [(-H, 1.2), (H, 1.2), (H, 9.6), (-H, 9.6)], [dict(door, v=1.2, h=1.62), gdoor] + (o if k.L < 2 else o[2:5]), (3.6, 4.6, 8.8) if k.L < 2 else (4.6,), [H * (2 * i / seg - 1) for i in range(1, seg)], PUTZ_W)
    # unterer Türteil im Sockel: Nische mit Gewände
    with k.at(0, 0, 0):
        P = Plane(0, 3.72, 0, 1); dd = dict(door)
        if k.L < 2:
            k.box('holz', 0, 1.55, 3.42, 1.3, 2.5, 0.08, 0, (0.10, 0.20, 0.22), '-z')
            door_dec(k, Plane(0, 3.86, 0, 1), dict(kind='arch', u=0, v=0.32, w=1.35, h=2.5, depth=0.36, pane=None), tint=(0.10, 0.20, 0.22), tag='md', step=False, bw=0.24)
        else: k.box('holz', 0, 1.5, 3.95, 1.35, 2.4, 0.12, 0, (0.10, 0.20, 0.22), '-z')
    steps(k, 'stein', 0, 4.48, 2.0, 2, 0.16, 0.3)
    for i, q in enumerate(o): window_dec(k, S, q, tag=f'mw{i}', bars=(1, 1), shutters=(0.09, 0.19, 0.21) if i < 4 else None, bw=0.13)
    door_dec(k, S, gdoor, tint=(0.10, 0.20, 0.22), surround='koralle', bw=0.13, leaves=1, tag='mg', straps=False, step=False)
    # umlaufende Holzgalerie auf Streben
    n = 16 if k.L == 0 else 8; ro = 4.42; yy = 4.22; rw = r(yy) - 0.05
    dk = mul(TINT['holz'], 0.85)
    if k.L == 2: k.lathe('holz', [(rw, yy - 0.05), (ro, yy - 0.05), (ro, yy + 0.1), (rw, yy + 0.1)], 8, tint=dk, flat=True); [k.lathe('holz', q_, 8, tint=dk, flat=True) for q_ in ([(ro, yy + 0.75), (ro, yy + 1.05)], [(ro, yy + 1.05), (ro, yy + 0.75)])]
    else:
        m = 72 if k.L == 0 else 16       # Bohlen, radial
        for i in range(m):
            a = 2 * PI * i / m; b = 2 * PI * (i + 1) / m; g = 0.006 if k.L == 0 else 0; e = ro + (hs('pl', i) * 0.05 if k.L == 0 else 0); c = mul(TINT['holz'], 0.92 + 0.3 * h('pc', i)) if k.L == 0 else dk
            p = lambda q, t, y: (math.sin(t) * q, y, math.cos(t) * q)
            a += g; b -= g
            k.f('holz', [p(rw, a, yy), p(e, a, yy), p(e, b, yy), p(rw, b, yy)], None, c, (0, 1, 0)); k.f('holz', [p(rw, a, yy - 0.06), p(e, a, yy - 0.06), p(e, b, yy - 0.06), p(rw, b, yy - 0.06)], None, mul(c, 0.7), (0, -1, 0))
            k.f('holz', [p(e, a, yy - 0.06), p(e, b, yy - 0.06), p(e, b, yy), p(e, a, yy)], None, c, p(1, (a + b) / 2, 0))
            if k.L == 0:
                for t, sg_ in ((a, -1), (b, 1)): k.f('holz', [p(rw, t, yy - 0.06), p(e, t, yy - 0.06), p(e, t, yy), p(rw, t, yy)], None, mul(c, 0.7), (sg_ * math.cos(t), 0, -sg_ * math.sin(t)))
        for i in range(n):
            a = 2 * PI * (i + 0.5) / n; s, c = math.sin(a), math.cos(a); q = lambda rr, y: (s * rr, y, c * rr)
            k.beam('holz', q(rw - 0.1, yy - 0.16), q(ro + 0.06, yy - 0.16), 0.15, 0.2, 0.02 if k.L == 0 else 0, DARK, roll=0)
            k.beam('holz', q(r(2.9) - 0.05, 2.75), q(ro - 0.28, yy - 0.22), 0.13, 0.13, 0.02 if k.L == 0 else 0, DARK, '-y +y')
            k.beam('holz', q(ro - 0.08, yy - 0.05), q(ro - 0.05, yy + 1.12), 0.10, 0.10, 0.015 if k.L == 0 else 0, DARK, '-y')
            a2 = a + 2 * PI / n; q2 = lambda rr, y: (math.sin(a2) * rr, y, math.cos(a2) * rr)
            k.beam('holz', q(ro - 0.05, yy + 1.06), q2(ro - 0.05, yy + 1.06), 0.09, 0.07, 0, dk, '-y +y')
            if k.L == 0:
                k.beam('holz', q(ro - 0.06, yy + 0.56), q2(ro - 0.06, yy + 0.56), 0.06, 0.05, 0, dk, '-y +y')
                k.beam('holz', q(ro - 0.02, yy - 0.28), q2(ro - 0.02, yy - 0.28), 0.05, 0.05, 0, DARK, '-y +y')
    # Kranz und drehbare Haube (Schieferkegel, leicht geneigt)
    k.lathe('holz', [(2.72, 9.45), (2.86, 9.55), (2.86, 9.72), (2.98, 9.80), (2.98, 9.95), (2.5, 9.98)], seg, tint=DARK, hard=20)
    fc = (16, 12, 8)[k.L]; rb, rt, yb, yt = 3.18, 0.30, 9.78, 13.35
    prof = lambda t: rb + (rt - rb) * (t ** 0.90)
    rowsN = (11, 4, 1)[k.L]
    for i in range(fc):
        a, b = 2 * PI * (i - 0.5) / fc, 2 * PI * (i + 0.5) / fc; m = (a + b) / 2
        for q in range(rowsN):
            t0, t1 = q / rowsN, (q + 1) / rowsN; r0, r1 = prof(t0), prof(t1); ya, yc = lerp(yb, yt, t0), lerp(yb, yt, t1)
            (lf, w), (lf2, w2) = [((0.05 * (1 + 0.5 * hs('mr', x % fc, q)), hs('mw', x % fc, q) * 0.03) if k.L == 0 else ((0.08 if k.L == 1 else 0), 0)) for x in (i, i + 1)]      # je Grat, damit die Felder dicht schließen
            pt = lambda t, rr, y: (math.sin(t) * rr, y, math.cos(t) * rr)
            c = mul(TINT['schiefer'], 1 + hs('mcc', i, q) * 0.16)
            k.f('schiefer', [pt(a, r0 + lf + w, ya + lf * 0.6 - w), pt(b, r0 + lf2 + w2, ya + lf2 * 0.6 - w2), pt(b, r1, yc), pt(a, r1, yc)], None, c, (math.sin(m), 0.6, math.cos(m)))
            if lf: k.f('schiefer', [pt(a, r0 - (0.1 if q == 0 else 0), ya - (0.06 if q == 0 else 0)), pt(b, r0 - (0.1 if q == 0 else 0), ya - (0.06 if q == 0 else 0)), pt(b, r0 + lf2 + w2, ya + lf2 * 0.6 - w2), pt(a, r0 + lf + w, ya + lf * 0.6 - w)], None, mul(c, 0.7), (math.sin(m), -0.6, math.cos(m)))
    if k.L < 2: k.lathe('holz', [(2.6, 9.70), (3.13, 9.72)], fc, tint=DARK, phase=PI / fc); k.lathe('tuch', [(0.36, 13.28), (0.36, 13.42), (0.2, 13.5), (0.1, 13.6), (0.16, 13.7), (0.05, 13.82), (0.02, 14.0)], 8, tint=mul(IRON, 1.5), hard=50)
    # Gaube mit Flügelwelle (+Z)
    ny = 10.55
    k.box('holz', 0, ny - 0.02, 2.35, 1.5, 1.35, 1.5, 0.03, mul(TINT['holz'], 0.8), '-z')
    if k.L < 2:
        for s in (-1, 1):
            k.slope('schiefer', (s * 1.0, ny + 0.45, 3.4) if s < 0 else (1.0, ny + 0.45, 3.4), (s * 1.0, ny + 0.45, 1.4), (0, ny + 1.15, 1.4), (0, ny + 1.15, 3.4), 3, 2, 0.04, 0.4, key=f'g{s}', under=('holz', DARK), thick=0.07, ends='l')
        k.f('holz', [(-0.75, ny + 0.6, 3.1), (0.75, ny + 0.6, 3.1), (0, ny + 1.1, 3.1)], None, DARK, (0, 0, 1)); k.caps('schiefer', (0, ny + 1.16, 3.42), (0, ny + 1.16, 1.5), 0.10, 0.4)
    k.beam('holz', (0, ny, 2.0), (0, ny, 4.55), 0.34, 0.34, 0.06, DARK)
    if k.L == 0:
        for z in (3.25, 4.3): k.box('tuch', 0, ny, z, 0.40, 0.40, 0.08, 0.02, IRON)
    # Steert (Drehbalken hinten) und Mühlstein, Säcke
    if k.L < 2:
        k.beam('holz', (0, 10.1, -2.7), (0, 4.9, -4.25), 0.2, 0.2, 0.03, DARK)
        for s in (-1, 1): k.beam('holz', (s * 1.7, 9.85, -2.3), (0, 5.4, -4.1), 0.12, 0.12, 0, DARK)
    if k.L == 0:
        with k.at(3.05, 0.62, 2.95, ry=PI / 4, rx=PI / 2 - 0.22): k.lathe('stein', [(0.12, -0.11), (0.62, -0.11), (0.66, -0.07), (0.66, 0.07), (0.62, 0.11), (0.12, 0.11), (0.12, -0.11)], 16, hard=40)
        barrel(k, -2.75, 0, 3.05, 0.3, 0.85)
    lantern_wall(k, Plane(0, 3.72, 0, 1), 1.25, 2.55, 0.5, 0.85)
    k.anchor('nabe', 0, ny, 4.62); k.ccirc(3.98, 0, 0, 10.0); k.floor(0, 4.3, 1.0, 0.35, 0, 0.32, 0.05)


def muehle_fluegel(k):
    """vier Gitterflügel mit Segeltuch; Ursprung = Nabe, dreht um Z"""
    k.grime = 0; W = mul(TINT['holz'], 0.95)
    k.box('holz', 0, 0, 0, 0.62, 0.62, 0.42, 0.06, DARK)
    if k.L < 2:
        with k.at(0, 0, 0.21, rx=PI / 2): k.lathe('tuch', [(0.24, 0.0), (0.24, 0.05), (0.12, 0.12), (0.0, 0.14)], 10, tint=IRON, hard=40)
    if k.L == 0:
        for s in (-1, 1):
            k.box('tuch', 0, s * 0.18, 0.0, 0.66, 0.06, 0.46, 0.012, IRON); k.box('tuch', s * 0.18, 0, 0.0, 0.06, 0.66, 0.46, 0.012, IRON)
    for q in range(4):
        zq = 0.09 if q % 2 else -0.09
        with k.at(0, 0, zq, rz=q * PI / 2):
            R0, R1 = 1.55, 8.42; tw = lambda y: math.radians(20 - 13 * (y - R0) / (R1 - R0))      # Verwindung des Flügels
            k.beam('holz', (0, 0.1, 0), (0, 5.0, 0), 0.26, 0.18, 0.03, DARK); k.beam('holz', (0, 4.9, 0.02), (0, 8.5, 0.02), 0.17, 0.13, 0.02, DARK)
            if k.L == 0: [k.box('tuch', 0, y, 0, 0.30, 0.09, 0.22, 0, IRON) for y in (2.2, 4.75)]
            P = lambda x, y, z=0.0: (x * math.cos(tw(y)), y, -x * math.sin(tw(y)) + z)
            n = (15, 6, 0)[k.L]; wl, wr = -0.42, 1.72
            for i in range(n):                         # Sprossen
                y = lerp(R0, R1 - 0.05, i / (n - 1)); k.beam('holz', P(wl, y), P(wr, y), 0.055, 0.05, 0, W, '-y +y' if k.L else '')
            for x in ((wr, wr * 0.5, wl) if k.L == 0 else (wr, wl)) if k.L < 2 else ():
                ys = [lerp(R0, R1, i / 4) for i in range(5)] if k.L == 0 else [R0, R1]
                for a, b in zip(ys, ys[1:]): k.beam('holz', P(x, a), P(x, b), 0.06, 0.05, 0, W, '-y +y')
            # Windbretter (schmale Vorderseite)
            if k.L < 2: k.f('holz', [P(wl, R0), P(-0.1, R0), P(-0.1, R1), P(wl, R1)], None, mul(W, 0.9), (0, 0, 1), two=True)
            # Segeltuch: gebaucht, am unteren Ende gerafft; ein Flügel mit Flicken und Riss
            full = (1.0, 0.86, 1.0, 0.72)[q]; nx, nyy = ((5, 9), (2, 3), (1, 1))[k.L]; y0 = lerp(R1, R0, full) + 0.05
            def c(i, j):
                u, v = i / nx, j / nyy; x = lerp(0.10, wr - 0.03, u); y = lerp(y0, R1 - 0.08, v)
                b = 0.17 * math.sin(PI * u) * (0.35 + 0.65 * math.sin(PI * v)) + 0.02 * math.sin(v * 24 + u * 5);
                if j == 0: y += 0.10 * math.sin(PI * u * 2 + q)
                a = P(x, y, 0.045 + (b if k.L < 2 else 0.05)); return a
            for i in range(nx):
                for j in range(nyy):
                    t = mul(CANVAS, 1 + hs('fl', q, i) * 0.05 - (0.12 if j == 0 and k.L == 0 else 0))
                    if q == 1 and i == 2 and j == 5: t = mul((0.50, 0.33, 0.20), 1)
                    k.f('tuch', [c(i, j), c(i + 1, j), c(i + 1, j + 1), c(i, j + 1)], None, t, (0, 0, 1), two=True)
            if k.L == 0:
                if full < 1:                           # aufgerollter Rest
                    k.tube('tuch', [P(0.08, y0 - 0.05, 0.10), P(0.6, y0 - 0.12, 0.13), P(1.2, y0 - 0.09, 0.13), P(wr, y0 - 0.02, 0.10)], [0.07, 0.10, 0.10, 0.06], 6, mul(CANVAS, 0.9))
                for i in range(5):
                    y = lerp(y0, R1 - 0.2, i / 4); k.tube('tuch', [P(wr - 0.06, y, 0.06), P(wr + 0.03, y, 0.0), P(wr - 0.06, y - 0.03, -0.05)], 0.014, 3, ROPE, False)
    k.anchor('nabe', 0, 0, 0)


# ================================================================ Seemauer
MAUER_Y = 5.8
def mauer_profil(k, x0, x1, ends=True, ty='m', cut=None):
    """Mauerkörper von x0 bis x1: Außenseite +Z geböscht, Wehrgang y = 5,8, Innenseite senkrecht"""
    b = 0.085; zf = 1.96                                   # Außenkante in Bodenhöhe
    L = x1 - x0
    So = wallseg(x0, zf, x1, zf, b, 0.0); So.L = L
    spou = [dict(kind='rect', u=L * t, v=4.62, w=0.34, h=0.34, depth=0.5, pane='stein', ptint=mul(TINT['stein'], 0.25)) for t in (0.25, 0.75)]
    k.wall('stein', So, [(0, -2.5), (L, -2.5), (L, 5.35), (0, 5.35)], spou if k.L == 0 else (), (0.0, 0.7, 2.6, 4.4) if k.L < 2 else (), [L * i / 4 for i in range(1, 4)] if k.L == 0 else ())
    return So


def seemauer(k, treppe=False):
    X = 6.0; b = 0.085; zf = lambda y: 1.96 - b * y; Y = MAUER_Y; zi = -2.0
    So = mauer_profil(k, -X, X)
    av1 = [(x, 0.5, 4.8, 0.5) for x in (3.0, 9.0)]
    bosses(k, So, 0.7, 11.3, 0.9, 4.6, 26, 'aw', av1)
    if k.L < 2:                                               # Fuß aus schweren Quadern in zwei Lagen
        for lay, (y, hh, pr) in enumerate(((-0.35, 0.62, 0.16), (0.27, 0.55, 0.09))):
            with k.at(0, 0, 0): course(k, 'stein', (-X, zf(y)), (X, zf(y)), y, hh, pr, 1.25 if lay == 0 else 1.05, 0.4, mul(TINT['stein'], 0.92), f'fu{lay}', 0.05)
    # Kordongesims (Wulst) und Brüstung mit zwei trichterförmigen Scharten
    zc = zf(5.35); k.mould('koralle', [(-X, zc), (X, zc)], [(0.0, 5.18), (0.10, 5.2), (0.17, 5.28), (0.19, 5.38), (0.17, 5.48), (0.10, 5.56), (0.0, 5.58)] if k.L < 2 else [(0, 5.2), (0.18, 5.38), (0, 5.58)], False)
    zp = zc - 0.02; pd = 0.78; top = 7.0                       # Brüstung: außen zp, Dicke 0,78
    sc = [(-3.0, 0.62, 1.10), (3.0, 0.62, 1.10)]              # Mitte, halbe Breite innen (Kehle), halbe Breite außen
    segs = [(-X, None, -3.0)] ; xs = [-X, -3.0, 3.0, X]
    for i in range(3):
        a, c = xs[i], xs[i + 1]
        ai, ao = (a, a) if i == 0 else (a + 0.62 * 0.55, a + 1.0); ci, co = (c, c) if i == 2 else (c - 0.62 * 0.55, c - 1.0)
        with k.tinted(1.0 + hs('br', i) * 0.05):
            pl = [(ao, zp), (co, zp), (ci, zp - pd), (ai, zp - pd)]
            for j in range(4):
                p, q = pl[j], pl[(j + 1) % 4]
                if (j == 1 and i == 2) or (j == 3 and i == 0):
                    k.f('stein', [(p[0], Y - 0.3, p[1]), (q[0], Y - 0.3, q[1]), (q[0], top, q[1]), (p[0], top, p[1])], None, None, (1 if j == 1 else -1, 0, 0)); continue
                S = wallseg(p[0], p[1], q[0], q[1]); k.wall('stein', S, [(0, Y - 0.3), (S.L, Y - 0.3), (S.L, top), (0, top)], (), (Y + 0.35,) if k.L < 2 else (), [S.L / 2] if k.L == 0 and S.L > 2 else ())
        # Abdeckung: schwere Decksteine, nach außen geneigt
        n = max(1, int(round((c - a) / 1.0))) if k.L == 0 else 1
        for m in range(n):
            t0, t1 = m / n, (m + 1) / n; g = 0.01 if k.L == 0 else 0
            l = lambda t, u: lerp(lerp(ai, ao, u), lerp(ci, co, u), t)
            gl, gr = (0 if (i == 0 and m == 0) else g), (0 if (i == 2 and m == n - 1) else g); oh = 0.07; dz = hs('dk', i, m) * 0.012 if k.L == 0 else 0
            q = [(l(t0, 1.08) + gl, zp + oh), (l(t1, 1.08) - gr, zp + oh), (l(t1, -0.08) - gr, zp - pd - oh), (l(t0, -0.08) + gl, zp - pd - oh)]; yo, yi = top + 0.06 + dz, top + 0.20 + dz; c0 = mul(TINT['koralle'], 1 + hs('dc', i, m) * 0.13)
            ys = (yo, yo, yi, yi); ctr = ((q[0][0] + q[1][0]) / 2, zp - pd / 2)
            k.f('koralle', [(q[e][0], ys[e], q[e][1]) for e in range(4)], None, c0, (0, 1, 0)); k.f('koralle', [(q[e][0], top - 0.04 + dz, q[e][1]) for e in range(4)], None, mul(c0, 0.8), (0, -1, 0))
            for e in range(4):
                p, r_ = q[e], q[(e + 1) % 4]
                if k.L == 1 and e in (1, 3) and ((e == 1 and i == 2) or (e == 3 and i == 0)): continue
                k.f('koralle', [(p[0], top - 0.04 + dz, p[1]), (r_[0], top - 0.04 + dz, r_[1]), (r_[0], ys[(e + 1) % 4], r_[1]), (p[0], ys[e], p[1])], None, c0, ((p[0] + r_[0]) / 2 - ctr[0], 0, (p[1] + r_[1]) / 2 - ctr[1]))
    for x, wi, wo in sc:                                      # Schartensohle
        z0, z1 = zp + 0.05, zp - pd - 0.03; yy = Y + 0.34
        k.f('koralle', [(x - wo, yy - 0.12, z0), (x + wo, yy - 0.12, z0), (x + wi * 0.6, yy, z1), (x - wi * 0.6, yy, z1)], None, None, (0, 1, 0))
        for z, w_, y_, s in ((z0, wo, yy - 0.12, 1), (z1, wi * 0.6, yy, -1)): k.f('koralle', [(x - w_, Y - 0.25, z), (x + w_, Y - 0.25, z), (x + w_, y_, z), (x - w_, y_, z)], None, None, (0, 0, s))
    # Wehrgang (Platten) und Innenseite
    zb = zp - pd
    if k.L == 0:
        nx, nz = 10, 3
        for i in range(nx):
            for j in range(nz):
                x0, x1 = -X + 12 * i / nx, -X + 12 * (i + 1) / nx; z0, z1 = lerp(zi + 0.30, zb, j / nz), lerp(zi + 0.30, zb, (j + 1) / nz); g = 0.012; off = 0.0
                a0, a1 = x0 + (0 if i == 0 else g), x1 - (0 if i == nx - 1 else g)
                k.box('stein', (a0 + a1) / 2, Y - 0.05 + hs('wp', i, j) * 0.008, (z0 + z1) / 2, a1 - a0, 0.1, z1 - z0 - 2 * g, 0.012, mul(TINT['stein'], 1.08 + hs('wc', i, j) * 0.14), '-y')
        k.f('stein', [(-X, Y - 0.05, zi), (X, Y - 0.05, zi), (X, Y - 0.05, zb), (-X, Y - 0.05, zb)], None, mul(TINT['stein'], 0.45), (0, 1, 0))
    else: k.f('stein', [(-X, Y, zi), (X, Y, zi), (X, Y, zb), (-X, Y, zb)], None, None, (0, 1, 0))
    Si = wallseg(X, zi, -X, zi)
    k.wall('stein', Si, [(0, -2.5), (12, -2.5), (12, Y - 0.3), (0, Y - 0.3)], (), (0.0, 0.8, 4.6) if k.L < 2 else (), [3, 6, 9] if k.L == 0 else ())
    if not treppe:
        for x in (-3.9, 0, 3.9) if k.L < 2 else ():       # Strebepfeiler innen, bündig in 12 m Raster
            k.box('stein', x, 1.9, zi - 0.24, 1.0, 3.9 + 5, 0.55, 0.05, mul(TINT['stein'], 1.03), '+z -y', top=(0.86, 0.35)) if False else None
            with k.at(x, 0, zi):
                k.box('stein', 0, 0.75, -0.26, 1.1, 6.5, 0.56, 0.05, mul(TINT['stein'], 1.04), '+z -y'); k.f('koralle', [(-0.62, 4.0, -0.60), (0.62, 4.0, -0.60), (0.52, 4.62, 0), (-0.52, 4.62, 0)], None, None, (0, 1, -1))
                for s in (-1, 1): k.f('koralle', [(s * 0.62, 4.0, -0.60), (s * 0.52, 4.62, 0), (s * 0.62, 4.0, 0)], None, None, (s, 0.2, 0))
                k.box('koralle', 0, 3.98, -0.3, 1.24, 0.12, 0.62, 0.02, None, '+z')
    course(k, 'koralle', (X, zi), (-X, zi), Y - 0.32, 0.34, 0.09, 0.95, 0.42, None, 'ik', 0.03)
    if k.L < 2: bosses(k, Si, 0.7, 11.3, 0.7, 4.6, 10, 'iw', [(x + 6, 0.8, 2.5, 3) for x in (-3.9, 0, 3.9)])
    if k.L == 0 and not treppe:                             # Eisenring an der Innenseite
        for x in (-1.95, 1.95):
            with k.on(Si, 6 - x, 1.55):
                k.box('tuch', 0, 0.08, 0.02, 0.16, 0.16, 0.05, 0.015, IRON, '-z'); k.tube('tuch', [(math.sin(t) * 0.13, -0.06 - math.cos(t) * 0.13 + 0.02, 0.07) for t in [2 * PI * i / 10 for i in range(11)]], 0.02, 4, IRON, False)
    # Stirnseiten (beim Anreihen verdeckt)
    for s in (-1, 1):
        pts = [(zi, -2.5), (zf(-2.5), -2.5), (zf(5.35), 5.35), (zp, Y - 0.3), (zb, Y), (zi, Y)]
        k.f('stein', [(s * X, y, z) for z, y in pts], None, mul(TINT['stein'], 0.7), (s, 0, 0))
    if not treppe: k.cbox(12, 3.96, 0, 0.0, 0, Y)
    k.cbox(12, 0.86, 0, round(zp - pd / 2, 2), 0, 7.2)
    k.floor(0, round((zi + zb) / 2, 2), 6.0, round((zb - zi) / 2, 2), 0, Y)
    for i, x in enumerate((-3.0, 3.0)): k.anchor(f'kanone_{i + 1}', x, Y, round(zb - 1.0, 2))


# ================================================================ Bastion
def bastion(k):
    Y = MAUER_Y; b = 0.085
    bot = [(-7.05, 0.55), (0, 7.45), (7.05, 0.55), (7.05, -5.95), (-7.05, -5.95)]        # Umlauf: linke Stirn, rechte Stirn, rechte Flanke, Kehle, linke Flanke
    ops = {}
    Ss = band_walls(k, 'stein', bot, -2.5, 0.0, 0.0) if False else None
    # Grundriss in Bodenhöhe = bot + Anzug: unten breiter
    def shrink(p, d):
        n = len(p); out = []
        for i in range(n):
            a, c, e = p[i - 1], p[i], p[(i + 1) % n]; d1 = (c[0] - a[0], c[1] - a[1]); d2 = (e[0] - c[0], e[1] - c[1]); l1, l2 = math.hypot(*d1), math.hypot(*d2)
            n1, n2 = (-d1[1] / l1, d1[0] / l1), (-d2[1] / l2, d2[0] / l2); s = 1 + n1[0] * n2[0] + n1[1] * n2[1]; out.append((c[0] - (n1[0] + n2[0]) / s * d, c[1] - (n1[1] + n2[1]) / s * d))
        return out
    foot = shrink(bot, -b * 7.9); at = lambda y: shrink(foot, b * (y + 2.5))
    Ss = band_walls(k, 'stein', foot, -2.5, 5.35, b, rows=(0.0, 0.7, 2.6, 4.4) if k.L < 2 else (), cols={i: [t * 2.4 for t in range(1, 5)] for i in range(5)} if k.L == 0 else None)
    for i, S in enumerate(Ss):
        if i != 3: bosses(k, S, 1.2, S.L - 1.2, 0.9, 4.5, 15 if i < 2 else 9, f'bb{i}')
    P = at(0.0)
    for i in range(5):
        if i == 3: continue
        for lay, (y, hh, pr) in enumerate(((-0.35, 0.62, 0.16), (0.27, 0.55, 0.09))):
            q = at(y); course(k, 'stein', q[i], q[(i + 1) % 5], y, hh, pr, 1.25, 0.4, mul(TINT['stein'], 0.92), f'bf{i}{lay}', 0.05) if k.L < 2 else None
    # Eckquader an Spitze und Schultern
    for i in (0, 1, 2, 3, 4):
        p, a, c = foot[i], foot[i - 1], foot[(i + 1) % 5]; u = lambda q: ((q[0] - p[0]) / math.hypot(q[0] - p[0], q[1] - p[1]), (q[1] - p[1]) / math.hypot(q[0] - p[0], q[1] - p[1]))
        k.quoins(p[0], p[1], u(a), u(c), 0.85, 5.2, 0.54, 1.0, 0.6, 0.06, wf=lambda y, i=i: at(y)[i], ch=0.04)
    T = at(5.35)
    k.mould('koralle', T, [(0.0, 5.18), (0.10, 5.2), (0.17, 5.28), (0.19, 5.38), (0.17, 5.48), (0.10, 5.56), (0.0, 5.58)] if k.L < 2 else [(0, 5.2), (0.18, 5.38), (0, 5.58)])
    # Brüstung mit Scharten (Stirnen je 2, Flanken je 1) – Kehle offen
    top = 7.0; pd = 1.05; IN = shrink(T, pd); can = []
    def parapet(a, c, ai, ci, cuts, tag):
        L = math.hypot(c[0] - a[0], c[1] - a[1]); D = ((c[0] - a[0]) / L, (c[1] - a[1]) / L); N = (-D[1], D[0])
        o = lambda u: (a[0] + D[0] * u, a[1] + D[1] * u); inn = lambda u: (a[0] + D[0] * u - N[0] * pd, a[1] + D[1] * u - N[1] * pd)
        e = [(None, None)] + [((u - 0.36, u - 1.05), (u + 0.36, u + 1.05)) for u in cuts]
        ed = [(a, ai)]
        for u in cuts: ed += [(o(u - 1.05), inn(u - 0.36)), (o(u + 1.05), inn(u + 0.36))]
        ed.append((c, ci))
        for m in range(0, len(ed), 2):
            (A, Ai), (C, Ci) = ed[m], ed[m + 1]; pl = [A, C, Ci, Ai]; cen = (sum(p[0] for p in pl) / 4, sum(p[1] for p in pl) / 4)
            for j in range(4):
                if (j == 3 and m == 0) or (j == 1 and m == len(ed) - 2): continue
                p, q = pl[j], pl[(j + 1) % 4]; S = wallseg(p[0], p[1], q[0], q[1]); k.wall('stein', S, [(0, Y - 0.3), (S.L, Y - 0.3), (S.L, top), (0, top)], (), (Y + 0.4,) if k.L < 2 else (), [S.L / 2] if k.L == 0 and S.L > 1.6 else ())
            n = max(1, int(round(math.hypot(C[0] - A[0], C[1] - A[1]) / 1.05))) if k.L == 0 else 1
            for t in range(n):
                g = 0.006 if k.L == 0 else 0; f = lambda P_, Q_, s: (lerp(P_[0], Q_[0], s), lerp(P_[1], Q_[1], s)); s0, s1 = t / n + g, (t + 1) / n - g
                q = [f(A, C, s0), f(A, C, s1), f(Ai, Ci, s1), f(Ai, Ci, s0)]; oh = 0.07; q = [(q[0][0] + N[0] * oh, q[0][1] + N[1] * oh), (q[1][0] + N[0] * oh, q[1][1] + N[1] * oh), (q[2][0] - N[0] * oh, q[2][1] - N[1] * oh), (q[3][0] - N[0] * oh, q[3][1] - N[1] * oh)]
                dz = hs('bd', tag, m, t) * 0.012 if k.L == 0 else 0; ys = (top + 0.05 + dz, top + 0.05 + dz, top + 0.22 + dz, top + 0.22 + dz); c0 = mul(TINT['koralle'], 1 + hs('bc', tag, m, t) * 0.13); cc = (sum(p[0] for p in q) / 4, sum(p[1] for p in q) / 4)
                k.f('koralle', [(q[e][0], ys[e], q[e][1]) for e in range(4)], None, c0, (0, 1, 0)); k.f('koralle', [(q[e][0], top - 0.05 + dz, q[e][1]) for e in range(4)], None, mul(c0, 0.8), (0, -1, 0))
                for w in range(4):
                    p, r = q[w], q[(w + 1) % 4]; k.f('koralle', [(p[0], top - 0.05 + dz, p[1]), (r[0], top - 0.05 + dz, r[1]), (r[0], ys[(w + 1) % 4], r[1]), (p[0], ys[w], p[1])], None, c0, ((p[0] + r[0]) / 2 - cc[0], 0, (p[1] + r[1]) / 2 - cc[1]))
        for u in cuts:
            A, B, C, E = o(u - 1.05), o(u + 1.05), inn(u + 0.36), inn(u - 0.36); yy = Y + 0.34; e = 0.03
            A, B = (A[0] + N[0] * e, A[1] + N[1] * e), (B[0] + N[0] * e, B[1] + N[1] * e); C, E = (C[0] - N[0] * e, C[1] - N[1] * e), (E[0] - N[0] * e, E[1] - N[1] * e)
            k.f('koralle', [(A[0], yy - 0.13, A[1]), (B[0], yy - 0.13, B[1]), (C[0], yy, C[1]), (E[0], yy, E[1])], None, None, (0, 1, 0))
            k.f('koralle', [(A[0], Y - 0.3, A[1]), (B[0], Y - 0.3, B[1]), (B[0], yy - 0.13, B[1]), (A[0], yy - 0.13, A[1])], None, None, (N[0], 0, N[1])); k.f('koralle', [(C[0], Y - 0.3, C[1]), (E[0], Y - 0.3, E[1]), (E[0], yy, E[1]), (C[0], yy, C[1])], None, None, (-N[0], 0, -N[1]))
            can.append((o(u)[0] - N[0] * (pd + 1.0), o(u)[1] - N[1] * (pd + 1.0), math.degrees(math.atan2(N[0], N[1]))))
        mid = ((a[0] + c[0] + ai[0] + ci[0]) / 4, (a[1] + c[1] + ai[1] + ci[1]) / 4); k.cbox(L, pd + 0.1, mid[0], mid[1], math.degrees(math.atan2(-D[1], D[0])), 7.2)
    LF = math.hypot(T[1][0] - T[0][0], T[1][1] - T[0][1]); LS = math.hypot(T[3][0] - T[2][0], T[3][1] - T[2][1])
    parapet(T[0], T[1], IN[0], IN[1], (2.9, 6.1), 'l'); parapet(T[1], T[2], IN[1], IN[2], (LF - 6.1, LF - 2.9), 'r')
    parapet(T[2], T[3], IN[2], (IN[3][0], T[3][1]), (LS * 0.5,), 'fr'); parapet(T[4], T[0], (IN[4][0], T[4][1]), IN[0], (LS * 0.5,), 'fl')
    for s in (-1, 1):                                       # Abschluss der Flankenbrüstung an der Kehle
        x0, x1 = s * abs(T[3][0]), s * abs(IN[3][0]); z = T[3][1]; k.f('stein', [(x0, Y - 0.3, z), (x1, Y - 0.3, z), (x1, top, z), (x0, top, z)], None, None, (0, 0, -1))
    k.f('stein', [(T[3][0], 5.3, T[3][1]), (T[2][0], 5.3, T[2][1]), (T[2][0], Y, T[2][1]), (T[3][0], Y, T[3][1])][::1], None, None, (0, 0, -1)) if False else None
    course(k, 'koralle', T[3], T[4], Y - 0.34, 0.36, 0.10, 0.95, 0.42, None, 'kk', 0.03)
    # Plattform
    flo = [(T[4][0], T[4][1]), (T[0][0], T[0][1]), (T[1][0], T[1][1]), (T[2][0], T[2][1]), (T[3][0], T[3][1])]
    Sf = lambda u, v, d=0.0: (u, Y - d, -v)
    class Fl: curved = False; __call__ = staticmethod(Sf); nrm = staticmethod(lambda u, v: Vector((0, 1, 0)))
    g = [-6 + 1.5 * i for i in range(9)] if k.L == 0 else []
    k.wall('stein', Fl(), [(p[0], -p[1]) for p in flo][::-1], (), g, g, mul(TINT['stein'], 1.06), tfn=(lambda u, v: mul(TINT['stein'], 1.06 + hs('bp', round(u, 1), round(v, 1)) * 0.10)) if k.L == 0 else None)
    if k.L == 0:                                            # Geschützbettungen aus Bohlen
        for i, (x, z, yaw) in enumerate(can):
            with k.at(x, Y, z, ry=math.radians(yaw)):
                for j in range(7): k.box('holz', (j - 3) * 0.29, 0.035, 0.05 + hs('bo', i, j) * 0.05, 0.27, 0.07, 2.0, 0, mul(TINT['holz'], 0.85 + 0.3 * h('boc', i, j)), '-y')
                for s in (-1, 1): k.box('tuch', s * 0.98, 0.25, 1.06, 0.12, 0.12, 0.05, 0.01, IRON)
        for i, (x, z) in enumerate(((-1.35, 3.3), (-1.0, 3.55), (-1.2, 3.1))):   # Kugelstapel
            pass
    def balls(x, z, n=3):
        if k.L: return
        with k.at(x, Y, z):
            for lay in range(n):
                m = n - lay
                for i in range(m):
                    for j in range(m): k.lathe('tuch', [(0, 0.0), (0.078, 0.035), (0.11, 0.11), (0.078, 0.187), (0, 0.22)], 6, (i - (m - 1) / 2) * 0.225, (j - (m - 1) / 2) * 0.225, tint=mul(IRON, 1.3), hard=80) if False else _ball(k, (i - (m - 1) / 2) * 0.225, 0.11 + lay * 0.16, (j - (m - 1) / 2) * 0.225, 0.112)
    balls(-1.7, 1.9); balls(1.7, 1.9)
    # Treppe an der Kehle: 27 Stufen, Lauf nach +X hinauf
    n = 27; run = 0.31; w = 1.75; zt = T[3][1]; x0 = -4.6
    zc = foot[3][1] - 0.02 - w / 2 + 0.05
    with k.at(x0, 0, zc, ry=PI / 2):
        steps(k, 'stein', 0, 0.0, w, n, Y / n, run, dirz=-1, solid=True)
    xe = x0 + n * run
    k.box('stein', (xe + 5.2) / 2, Y / 2 - 1.25, zc, 5.2 - xe, Y + 2.5, w, 0.03, None, '-y')      # Podest
    # Wange der Treppe (außen) mit Abdeckung
    zw = zc - w / 2 - 0.14; pr = [(x0 - 0.3, -2.5), (5.2, -2.5), (5.2, Y + 0.0), (xe, Y + 0.0), (x0 - 0.3, 0.35)]
    for s in (-1, 1): k.f('stein', [(x, y, zw + s * 0.15) for x, y in pr], None, None, (0, 0, s))
    m = n // 3 if k.L == 0 else 1
    for i in range(m):
        t0, t1 = i / m, (i + 1) / m; A, B = Vector((lerp(x0 - 0.3, xe, t0), lerp(0.35, Y, t0) + 0.07, zw)), Vector((lerp(x0 - 0.3, xe, t1), lerp(0.35, Y, t1) + 0.07, zw)); k.beam('koralle', A + (B - A) * 0.01, B - (B - A) * 0.01, 0.42, 0.16, 0.03, mul(TINT['koralle'], 1 + hs('wa', i) * 0.12))
    k.box('koralle', (xe + 5.2) / 2, Y + 0.07, zw, 5.2 - xe + 0.06, 0.16, 0.42, 0.03); k.box('stein', x0 - 0.3, 0.35, zw, 0.5, 1.5, 0.5, 0.05, None, '-y'); k.box('koralle', x0 - 0.3, 1.16, zw, 0.62, 0.14, 0.62, 0.04)
    k.f('stein', [(5.2, -2.5, zw - 0.15), (5.2, -2.5, zw + 0.15), (5.2, Y, zw + 0.15), (5.2, Y, zw - 0.15)], None, None, (1, 0, 0))
    # Wachhäuschen an der Spitze
    zg = T[1][1] - 0.62; rr = 1.12; sg = (16, 10, 6)[k.L]
    prof = [(0.05, 3.55), (0.30, 3.75), (0.34, 3.95), (0.62, 4.25), (0.66, 4.45), (0.95, 4.80), (1.0, 5.05), (1.22, 5.25), (1.28, 5.42), (1.28, 5.62), (rr, 5.72)] if k.L < 2 else [(0.05, 3.6), (1.25, 5.3), (rr, 5.72)]
    k.lathe('koralle', prof, sg, 0, zg, hard=25)
    G = Cyl(rr, rr, 0, zg); H = PI * rr
    o = [dict(kind='rect', u=x * rr, v=6.55, w=0.18, h=0.85, depth=0.3, pane='stein', ptint=(0.03, 0.03, 0.03)) for x in (0, 0.95, -0.95)] + [dict(kind='arch', u=H * 0.999, v=Y, w=0.01, h=0.2, depth=0)][:0]
    ga = 0.42                                               # Zugang hinten: Öffnungswinkel frei lassen
    k.wall('putz', G, [(-H + ga, 5.7), (H - ga, 5.7), (H - ga, 8.05), (-H + ga, 8.05)], o if k.L < 2 else (), (7.6,) if k.L < 2 else (), [H * (2 * i / sg - 1) for i in range(1, sg)], PUTZ_W)
    if k.L < 2:
        Gi = [(math.sin(PI - s * ga / rr) * rr, zg + math.cos(PI - s * ga / rr) * rr) for s in (-1, 1)]
        for s, (gx, gz) in zip((-1, 1), Gi): k.box('koralle', gx, 6.88, gz + 0.02, 0.2, 2.35, 0.34, 0.03)
        k.box('koralle', 0, 8.0, zg - rr + 0.10, 1.15, 0.22, 0.36, 0.03)
        k.lathe('putz', [(rr - 0.2, 5.8), (rr - 0.2, 8.05)][::-1], sg, 0, zg, a0=PI + 0.42, a1=PI * 3 - 0.42, tint=mul(PUTZ_W, 0.6))
    k.lathe('koralle', [(rr, 7.96), (rr + 0.10, 8.02), (rr + 0.18, 8.12), (rr + 0.18, 8.22), (rr + 0.02, 8.28)], sg, 0, zg, hard=20)
    k.lathe('stein', [(rr + 0.02, 8.27), (rr - 0.10, 8.52), (0.72, 8.80), (0.34, 8.95), (0.14, 9.0)], sg, 0, zg, tint=mul(TINT['koralle'], 0.92), hard=40, cap1=True)
    if k.L < 2: k.lathe('koralle', [(0.14, 8.98), (0.10, 9.04), (0.17, 9.13), (0.17, 9.2), (0.08, 9.3), (0, 9.32)], 8, 0, zg, hard=60)
    for i, (x, z, yaw) in enumerate(can): k.anchor(f'kanone_{i + 1}', x, Y, z)
    # Kollision: Körper aus zwei Kästen und zwei gedrehten Stirnen, begehbar über floors
    k.cbox(14.3, 6.6, 0, -2.65, 0, Y); k.cbox(9.9, 9.9, 0, 0.35, 45, Y)
    k.cbox(5.2 - xe, w, (xe + 5.2) / 2, zc, 0, Y); k.cbox(5.2 - x0 + 0.4, 0.4, (5.2 + x0 - 0.3) / 2, zw, 0, 1.2)
    k.floor(0, -2.7, 6.2, 3.2, 0, Y); k.floor(0, 0.35, 4.1, 4.1, 45, Y); k.floor(round((xe + 5.2) / 2, 2), zc, (5.2 - xe) / 2, w / 2, 0, Y); k.floor((x0 + xe) / 2, zc, w / 2, (xe - x0) / 2, 90, 0, Y)
    k.ccirc(1.2, 0, zg, 8.2) if False else None


def _ball(k, x, y, z, r, tint=None):
    seg = 6; pr = [(r * math.sin(PI * i / 4), y - r * math.cos(PI * i / 4)) for i in range(5)]
    k.lathe('tuch', pr, seg, x, z, tint=tint or mul(IRON, 1.4), hard=80)


# ================================================================ Seetor
def seetor(k):
    TX = 6.75; R0 = 3.16; seg = (26, 12, 7)[k.L]; ST = mul(TINT['stein'], 1.0)
    # Türme: geböschter Fuß, Rundschaft, Maschikulis, Zinnen, Kegeldach
    for s in (-1, 1):
        r = lambda v: R0 - 0.10 * clamp((v - 1.9) / 9.5) + (0.30 * clamp((1.9 - v) / 4.4) if v < 1.9 else 0)
        S = Cyl(r, 3.2, s * TX, 0); H = PI * 3.2; off = 0.0
        o = [dict(kind='rect', u=x * 3.2, v=v, w=0.24, h=1.3, depth=0.5, pane='licht' if l else 'stein', ptint=SLIT if l else (0.02, 0.02, 0.02)) for x, v, l in ((0.35 * s, 3.2, 0), (1.25 * s, 4.4, 1), (0.0, 6.9, 1), (0.9 * s, 8.6, 1), (2.5 * s, 7.4, 0), (-2.75 * s, 3.6, 0), (2.9 * s, 8.9, 1))]
        if k.L == 2: o = [q for q in o if q['pane'] == 'licht'][:3]
        k.wall('stein', S, [(-H, -2.5), (H, -2.5), (H, 11.2), (-H, 11.2)], o, (0.0, 1.9, 6.0, 9.6) if k.L < 2 else (1.9,), [H * (2 * i / seg - 1) for i in range(1, seg)])
        if k.L == 0:
            for q in o:
                with k.on(S, q['u'], q['v'] - 0.0):
                    k.ashlar('koralle', 0, q['h'] + 0.11, 0.72, 0.24, 0.08, 0.03, None, -0.05); k.ashlar('koralle', 0, -0.1, 0.66, 0.2, 0.09, 0.03, None, -0.05)
                    for t in (-1, 1): k.ashlar('koralle', t * 0.22, q['h'] / 2, 0.2, q['h'] - 0.02, 0.06, 0, None, -0.05, sides='lr')
        k.lathe('koralle', [(r(1.9) - 0.02, 1.78), (r(1.9) + 0.13, 1.86), (r(1.9) + 0.16, 1.98), (r(1.9) + 0.10, 2.10), (r(1.9) - 0.03, 2.16)] if k.L < 2 else [(r(1.9) - 0.02, 1.76), (r(1.9) + 0.16, 1.96), (r(1.9) - 0.03, 2.16)], seg, s * TX, 0, hard=40)
        if k.L == 0:                                          # Quaderkranz am Fuß und Mittelgesims
            for lay in range(3):
                m = 18
                for i in range(m):
                    a = 2 * PI * (i + 0.5 * (lay % 2)) / m
                    if math.cos(a - (PI / 2 if s < 0 else -PI / 2)) > 0.86: continue
                    y = 0.30 + 0.56 * lay
                    with k.at(s * TX, y, 0, ry=a): k.ashlar('stein', 0, 0, 1.14 + hs('tq', s, lay, i) * 0.05, 0.51, r(y) + 0.10 + 0.025 * hs('to', s, lay, i), 0.05, mul(ST, 1 + hs('tc', s, lay, i) * 0.14), r(y) - 0.09, 0.012)
        bosses(k, S, -H + 0.4, H - 0.4, 2.6, 10.2, 30, f'tb{s}', [av(q, 0.4) for q in o])
        k.lathe('koralle', [(r(6.3) - 0.01, 6.18), (r(6.3) + 0.08, 6.22), (r(6.3) + 0.08, 6.38), (r(6.3) - 0.01, 6.44)] if k.L < 2 else [(r(6.3) - 0.01, 6.16), (r(6.3) + 0.09, 6.3), (r(6.3) - 0.01, 6.44)], seg, s * TX, 0, hard=20)
        # Maschikulis (Bögen auf Konsolen)
        rt = r(11); ro = 3.56; m = (20, 10)[k.L] if k.L < 2 else 0
        for i in range(m):
            with k.at(s * TX, 0, 0, ry=2 * PI * (i + 0.5) / m):
                k.box('koralle', 0, 11.02, rt + 0.16, 0.34, 0.34, 0.62, 0.05, None, '-z +y');
                if k.L == 0: k.box('koralle', 0, 10.70, rt + 0.04, 0.30, 0.34, 0.36, 0, None, '-z +y')
        k.lathe('stein', [(rt - 0.05, 11.14), (ro, 11.18), (ro, 12.45)] if k.L < 2 else [(rt, 10.7), (ro, 11.18), (ro, 12.45)], seg, s * TX, 0, hard=20)
        k.lathe('koralle', [(ro, 12.40), (ro + 0.09, 12.44), (ro + 0.09, 12.58), (ro - 0.02, 12.62), (ro - 0.6, 12.62)] if k.L < 2 else [(ro, 12.40), (ro + 0.09, 12.60), (ro - 0.6, 12.62)], seg, s * TX, 0, hard=20)
        k.lathe('stein', [(ro - 0.6, 12.6), (ro - 0.6, 11.9), (2.3, 11.9)], seg, s * TX, 0, hard=20)
        mz = (13, 11, 7)[k.L]
        for i in range(mz):
            with k.at(s * TX, 12.6, 0, ry=2 * PI * (i + 0.5) / mz):
                c = mul(ST, 1 + hs('mz', s, i) * 0.12); hq = 0.92 * (1 + hs('mh', s, i) * 0.05)
                k.box('stein', 0, hq / 2, ro - 0.3, 1.08, hq, 0.6, 0, c, '-y', j=0.02)
                if k.L < 2: k.box('koralle', 0, hq + 0.06, ro - 0.3, 1.2, 0.14, 0.74, 0.035)
        # Turmhelm
        k.lathe('putz', [(2.42, 11.9), (2.42, 13.55)], seg if k.L < 2 else 6, s * TX, 0, tint=PUTZ_W)
        k.lathe('koralle', [(2.42, 13.42), (2.56, 13.5), (2.56, 13.62)], seg if k.L < 2 else 6, s * TX, 0, hard=20)
        fc = (12, 10, 7)[k.L]; rn = (7, 3, 1)[k.L]
        for i in range(fc):
            a, b = 2 * PI * (i - 0.5) / fc, 2 * PI * (i + 0.5) / fc; mm = (a + b) / 2
            for q in range(rn):
                t0, t1 = q / rn, (q + 1) / rn; f = lambda t: 2.86 * (1 - t) ** 0.92; r0, r1 = f(t0), max(0.10, f(t1)); ya, yb = lerp(13.52, 15.85, t0), lerp(13.52, 15.85, t1); lf = (0.055, 0.09, 0)[k.L]; pt = lambda t, rr, y: (s * TX + math.sin(t) * rr, y, math.cos(t) * rr); c = mul(TINT['ziegel'], 1 + hs('th', s, i, q) * 0.16)
                k.f('ziegel', [pt(a, r0 + lf, ya + lf), pt(b, r0 + lf, ya + lf), pt(b, r1, yb), pt(a, r1, yb)], None, c, (math.sin(mm), 0.8, math.cos(mm)))
                if lf: k.f('ziegel', [pt(a, r0 - (0.12 if q == 0 else 0), ya - (0.08 if q == 0 else 0)), pt(b, r0 - (0.12 if q == 0 else 0), ya - (0.08 if q == 0 else 0)), pt(b, r0 + lf, ya + lf), pt(a, r0 + lf, ya + lf)], None, mul(c, 0.7), (math.sin(mm), -0.7, math.cos(mm)))
            if k.L == 0: k.caps('ziegel', (s * TX + math.sin(b) * 2.86, 13.62, math.cos(b) * 2.86), (s * TX + math.sin(b) * 0.12, 15.84, math.cos(b) * 0.12), 0.085, 0.72, key=f'{s}{i}', seg=3)
        if k.L < 2: k.lathe('tuch', [(0.16, 15.72), (0.16, 15.86), (0.07, 15.9), (0.13, 15.98), (0.13, 16.05), (0.04, 16.12), (0.015, 16.6)], 8, s * TX, 0, tint=GOLD, hard=50)
        k.ccirc(3.25, s * TX, 0, 12.5)
        # Schießkammer-Licht
        o2 = [(0.55, 12.75), (-0.55, 12.75), (PI + 0.6, 12.75)]
        for a, y in o2 if k.L == 0 else ():
            with k.at(s * TX, y, 0, ry=a * s): k.box('licht', 0, 0.25, 2.40, 0.42, 0.5, 0.08, 0, None, '-z'); k.box('koralle', 0, 0.58, 2.44, 0.62, 0.14, 0.14, 0.02, None, '-z'); k.box('koralle', 0, -0.06, 2.46, 0.62, 0.12, 0.2, 0.02, None, '-z')
    # Torbau zwischen den Türmen: Vorder- und Rückwand mit Bogen (Durchgang 6,3 × 7,2 m)
    ZF = 3.0; W = 3.72; YT = 10.2; aw = 3.15; sp = 4.05
    n = (20, 10, 6)[k.L]
    arch = [(-aw, -2.5), (aw, -2.5)] + [(aw * math.cos(PI * i / n), sp + aw * math.sin(PI * i / n)) for i in range(n + 1)]
    outline = [(-W, -2.5), (-aw, -2.5), (-aw, sp)] + [(aw * math.cos(PI * i / n), sp + aw * math.sin(PI * i / n)) for i in range(n - 1, 0, -1)] + [(aw, sp), (aw, -2.5), (W, -2.5), (W, YT), (-W, YT)]
    for s in (1, -1):
        S = Plane(0, s * ZF, 0, s)
        k.wall('stein', S, outline, (), (0.0, 2.0, 8.2) if k.L < 2 else (), ())
        with k.on(S, 0, 0):
            arch_ring(k, 'koralle', sp, aw, aw + 0.72, -0.1, 0.16, 17, tag=f'g{s}', tint=mul(TINT['koralle'], 0.96))
            if k.L == 2:
                for i in range(6):
                    a, b = PI * i / 6, PI * (i + 1) / 6; p = lambda q, t: (q * math.cos(t), sp + q * math.sin(t), 0.12); k.f('koralle', [p(aw, a), p(aw + 0.7, a), p(aw + 0.7, b), p(aw, b)], None, None, (0, 0, 1))
    # Seitenflächen des Torbaus bis in die Türme
    for sx in (-1, 1):
        for s in (-1, 1): k.wall('stein', Plane(sx * W, 0, sx, 0), [(a, b) for a, b in ((-3.0, -2.5), (-0.6, -2.5), (-0.6, YT), (-3.0, YT))] if s * sx > 0 else [(0.6, -2.5), (3.0, -2.5), (3.0, YT), (0.6, YT)], (), (0.0, 2.0, 8.2) if k.L < 2 else ())
    # Tonne und Seitenwände des Durchgangs
    for s in (-1, 1):
        Sw = wallseg(s * aw, s * ZF, s * aw, -s * ZF) if s < 0 else wallseg(aw, -ZF, aw, ZF)
        Sw = wallseg(-aw, ZF, -aw, -ZF) if s < 0 else wallseg(aw, -ZF, aw, ZF)
        # nach innen zeigen: Richtung der Wand so, dass außen = Durchgang
        Sw = Plane(s * aw, 0, -s, 0); k.wall('stein', Sw, [(-ZF, -2.5), (ZF, -2.5), (ZF, sp), (-ZF, sp)], (), (0.0, 1.6) if k.L < 2 else (), (-1.5, 0, 1.5) if k.L == 0 else ())
        if k.L < 2:
            with k.on(Sw, 0, sp): k.mould('koralle', [(-ZF, 0), (ZF, 0)], [(0, -0.30), (0.08, -0.24), (0.14, -0.10), (0.14, 0.02), (0, 0.10)], False)
    zz = [ZF, 1.95, 1.55, -ZF] if k.L < 2 else [ZF, -ZF]
    for i in range(n):
        a, b = PI * i / n, PI * (i + 1) / n; p = lambda t, z: (aw * math.cos(t), sp + aw * math.sin(t), z); m = (a + b) / 2
        for z0, z1 in zip(zz, zz[1:]):
            slot = k.L < 2 and abs(z0 - 1.95) < 1e-6
            if slot: continue                                  # Schlitz des Fallgitters
            k.f('stein', [p(a, z0), p(b, z0), p(b, z1), p(a, z1)], [(-math.cos(a), -math.sin(a), 0), (-math.cos(b), -math.sin(b), 0), (-math.cos(b), -math.sin(b), 0), (-math.cos(a), -math.sin(a), 0)], mul(ST, 0.9))
    if k.L < 2:
        for z, s in ((1.95, -1), (1.55, 1)): k.f('stein', [(aw * math.cos(PI * i / n), sp + aw * math.sin(PI * i / n), z) for i in range(n + 1)][::-1] + [(-aw, 8.0, z), (aw, 8.0, z)], None, (0.05, 0.05, 0.05), (0, 0, s)) if False else None
        # Schlitzwände
        for i in range(n):
            a, b = PI * i / n, PI * (i + 1) / n
            for z, s in ((1.95, -1), (1.55, 1)): k.f('stein', [(aw * math.cos(a), sp + aw * math.sin(a), z), (aw * math.cos(b), sp + aw * math.sin(b), z), (aw * math.cos(b), 7.9, z), (aw * math.cos(a), 7.9, z)], None, mul(ST, 0.35), (0, 0, s))
        for s in (-1, 1): k.f('stein', [(s * aw, sp - 0.05, 1.95), (s * aw, sp - 0.05, 1.55), (s * aw, 7.9, 1.55), (s * aw, 7.9, 1.95)], None, mul(ST, 0.35), (-s, 0, 0))
        k.f('stein', [(-aw, 7.9, 1.95), (aw, 7.9, 1.95), (aw, 7.9, 1.55), (-aw, 7.9, 1.55)], None, (0.02, 0.02, 0.02), (0, -1, 0))
        # Rippenbögen
        for z in ((0.3, -1.5) if k.L == 0 else ()):
            with k.at(0, 0, z): arch_ring(k, 'koralle', sp, aw - 0.16, aw + 0.07, -0.22, 0.22, 13, tag=f'r{z}', key=False);
        # Fallgitter: hängt 1,5 m in den Bogen
        yb = 6.55; m = 13 if k.L == 0 else 7
        for i in range(m):
            x = -aw + 2 * aw * (i + 0.5) / m; yt = sp + math.sqrt(max(0.05, aw * aw - x * x)) + 0.2; y0 = max(yb, yt - 1.0)
            if yt - y0 < 0.1: continue
            k.box('tuch', x, (y0 + yt) / 2, 1.75, 0.10, yt - y0, 0.09, 0, IRON, '+y'); k.f('tuch', [(x - 0.05, y0, 1.795), (x + 0.05, y0, 1.795), (x, y0 - 0.24, 1.75)], None, IRON, (0, 0, 1)); k.f('tuch', [(x - 0.05, y0, 1.705), (x + 0.05, y0, 1.705), (x, y0 - 0.24, 1.75)], None, IRON, (0, 0, -1))
        for y in (6.72,): w_ = math.sqrt(aw * aw - (y - sp) ** 2); k.box('tuch', 0, y, 1.75, 2 * w_ + 0.1, 0.10, 0.13, 0, IRON, '-x +x')
    # Gesims, Wappen, Wehrgang über dem Tor
    for s in (1, -1):
        S = Plane(0, s * ZF, 0, s)
        with k.on(S, 0, 0):
            k.mould('koralle', [(-W, 0.8 - ZF), (-W, 0), (W, 0), (W, 0.8 - ZF)], [(0, 9.96), (0.12, 10.02), (0.12, 10.14), (0.28, 10.3), (0.28, 10.5), (0.0, 10.62)] if k.L < 2 else [(0, 9.98), (0.28, 10.3), (0, 10.6)], False, ends=False)
            if k.L < 2:
                for i in range(11 if k.L == 0 else 6):
                    mm = 11 if k.L == 0 else 6; k.box('koralle', -W + 2 * W * (i + 0.5) / mm, 9.84, 0.12, 0.26, 0.3, 0.3, 0.04, None, '-z +y')
            if s > 0:
                with k.at(0, 8.02, 0.06): crest(k, 1.5, 1.7)
                if k.L < 2:
                    for x in (-2.35, 2.35):                           # schmale lichte Kammerfenster neben dem Wappen
                        k.box('licht', x, 8.55, 0.02, 0.42, 1.05, 0.05, 0, None, '-z'); k.box('koralle', x, 9.16, 0.06, 0.78, 0.2, 0.18, 0.03, None, '-z'); k.box('koralle', x, 7.95, 0.06, 0.78, 0.16, 0.22, 0.03, None, '-z')
                        for t in (-1, 1): k.box('koralle', x + t * 0.29, 8.55, 0.04, 0.17, 1.04, 0.14, 0.02, None, '-z')
                        k.box('tuch', x, 8.55, 0.06, 0.04, 1.05, 0.04, 0, IRON, '-y +y')
    yw = 10.6; k.f('stein', [(-W, yw - 0.02, ZF - 0.2), (W, yw - 0.02, ZF - 0.2), (W, yw - 0.02, -ZF + 0.2), (-W, yw - 0.02, -ZF + 0.2)], None, mul(ST, 1.05), (0, 1, 0))
    for s in (1, -1):
        zp = s * (ZF - 0.12)
        k.box('stein', 0, yw + 0.28, zp, 2 * W - 0.3, 0.64, 0.56, 0, ST, '-y')
        for sx in (-1, 1): k.box('stein', sx * (W - 0.43), yw + 0.28, s * (ZF - 1.2), 0.56, 0.64, 1.62, 0, ST, '-y -z +z')
        merlons(k, (-W + 0.5, yw + 0.60, zp), (W - 0.5, yw + 0.60, zp), 0.95, 0.62, 0.8, 0.56, tag=f'zw{s}')
    k.box('stein', 0, yw + 0.3, 0, 0.1, 0.1, 0.1) if False else None
    # Laternen am Tor, Eisenketten, Prellsteine
    for x in (-1, 1):
        if k.L < 2:
            for s in (1, -1):
                k.lathe('stein', [(0.28, -0.3), (0.26, 0.55), (0.18, 0.80), (0.0, 0.88)], (9, 6)[k.L], x * (aw + 0.12), s * (ZF + 0.18), hard=60)
        lantern_wall(k, Plane(0, ZF, 0, 1), x * (aw + 0.40), 4.55, 0.85, 1.6)
        with k.on(Plane(0, -ZF, 0, -1), 0, 0): pass
        lantern_wall(k, Plane(0, -ZF, 0, -1), x * (aw + 0.40), 4.55, 0.85, 1.6)
    k.cbox(0.62, 6.1, -aw - 0.3, 0, 0, 10.2); k.cbox(0.62, 6.1, aw + 0.3, 0, 0, 10.2)
    k.anchor('durchgang', 0, 0, 0); k.anchor('flagge_l', -TX, 16.1, 0); k.anchor('flagge_r', TX, 16.1, 0)


# ================================================================ Gouverneurspalast
def palast(k):
    k.flush1 = 1.3; WALL = (0.80, 0.70, 0.50); KOR = TINT['koralle']; HW, ZB, ZF = 12.4, -7.2, 2.6     # Hauptbau: ±12,4 × −7,2 … 2,6
    Y0, Y1, Y2 = 0.9, 5.7, 10.2
    path = [(-HW, ZF), (HW, ZF), (HW, ZB), (-HW, ZB)]; L = 2 * HW; D = ZF - ZB
    k.mould('stein', path, [(0.14, -2.5), (0.14, 0.72), (0.02, Y0)], True)
    nx = 9; bay = L / nx; ux = [bay * (i + 0.5) for i in range(nx)]; dz = D / 3; uz = [dz * (i + 0.5) for i in range(3)]
    lit = lambda *a: h('pl', *a) < 0.62
    def win(u, v, w, hh, kind='rect', key=0): l = lit(u, v, key); return dict(n=4 if kind == 'seg' else 7, kind=kind, u=u, v=v, w=w, h=hh, depth=0.3, pane='licht' if l else 'glas')
    front_g = [dict(kind='arch', u=ux[i], v=Y0 + 0.02, w=1.5, h=3.3, depth=0.35, n=6, pane='holz' if i in (3, 5) else ('licht' if i != 4 else 'holz'), ptint=(0.13, 0.22, 0.20) if i in (3, 4, 5) else None) for i in range(nx)]
    front_u = [win(ux[i], Y1 + 0.62, 1.2, 2.55, 'rect', 1) for i in range(nx) if i not in (3, 4, 5)]          # hinter dem Mittelrisalit keine Fenster
    side = lambda q: [win(u, Y0 + 1.05, 1.15, 2.3, 'seg', q) for u in uz] + [win(u, Y1 + 0.75, 1.15, 2.4, 'rect', q + 5) for u in uz]
    back = [win(u, Y0 + 1.05, 1.15, 2.3, 'seg', 7) for i, u in enumerate(ux) if i % 2 == 0 and i != 4] + [win(u, Y1 + 0.75, 1.15, 2.4, 'rect', 8) for u in ux[::2]] + [dict(kind='arch', u=ux[4], v=Y0, w=1.6, h=3.1, depth=0.35, pane='holz', ptint=(0.13, 0.22, 0.20))]
    ops = {0: front_g + front_u, 1: side(1), 2: back, 3: side(2)}
    rows = ((Y1 - 0.35, Y1 + 0.35, Y2 - 0.6), (Y1 + 0.35,), ())[k.L]
    Ss = band_walls(k, 'putz', path, Y0, Y2, 0, rows, WALL, ops)
    k.moss = 0
    for i, S in enumerate(Ss):
        for j, o in enumerate(ops[i]):
            up = o['v'] > Y1
            if o['pane'] == 'holz': door_dec(k, S, o, tint=(0.13, 0.22, 0.20), bw=0.2, tag=f'pd{i}{j}', straps=False, step=False, plain=True); continue
            if k.L == 0 or up or i != 0: window_dec(k, S, o, tag=f'pw{i}{j}', bars=(1, 2) if i == 0 else (1, 1), bw=0.17, plain=True, keyst=i == 0, hood=up and i == 0, sill=up or i > 0, shutters=(0.10, 0.20, 0.17) if up and i in (1, 3) else None) if (k.L == 0 or i in (0, 1, 3)) else None
    for i in range(4):
        p, a, b = path[i], path[i - 1], path[(i + 1) % 4]; u = lambda q: ((q[0] - p[0]) / math.hypot(q[0] - p[0], q[1] - p[1]), (q[1] - p[1]) / math.hypot(q[0] - p[0], q[1] - p[1]))
        k.quoins(p[0], p[1], u(a), u(b), Y0, Y2 - 0.35, 0.72 if k.L == 0 else 1.0, 0.95, 0.55, 0.07, ch=0)
    # Gurtgesims an drei Seiten, Kranzgesims mit Konsolen
    k.mould('koralle', [(HW, ZF), (HW, ZB), (-HW, ZB), (-HW, ZF)], [(0, Y1 - 0.18), (0.08, Y1 - 0.12), (0.16, Y1), (0.16, Y1 + 0.12), (0, Y1 + 0.2)], False)
    k.mould('koralle', path, [(0, Y2 - 0.42), (0.10, Y2 - 0.36), (0.10, Y2 - 0.12), (0.34, Y2 + 0.04), (0.48, Y2 + 0.10), (0.48, Y2 + 0.26), (0.58, Y2 + 0.36)] if k.L < 2 else [(0, Y2 - 0.4), (0.55, Y2 + 0.1), (0.58, Y2 + 0.36)])
    if k.L == 0:
        for i, S in enumerate(Ss):
            m = int(S.L / 1.65)
            for j in range(m):
                if i == 0 and abs(S.L * (j + 0.5) / m - HW) < 4.4: continue
                with k.on(S, S.L * (j + 0.5) / m, Y2 - 0.14): k.box('koralle', 0, 0, 0.19, 0.22, 0.22, 0.26, 0, None, '-z +y')
    # Arkadengang: 9 Bögen, darüber Terrasse mit Brüstung
    ZA = 5.35; ya = Y1 - 0.02; pw = 0.62; aw = bay - pw; sp = 2.95 + 0.0
    P = Plane(0, ZA, 0, 1); n = (10, 5, 3)[k.L]; X = HW + 0.05
    def arcade(S, uc, half, wd):
        o = [(-half, Y0)];
        out = []
        for c in uc:
            r = wd / 2; s0 = 4.55 - r; out += [(c - r, Y0), (c - r, s0)] + [(c - r * math.cos(PI * i / n), s0 + r * math.sin(PI * i / n)) for i in range(1, n)] + [(c + r, s0), (c + r, Y0)]
        return [(-half, Y0)] + out + [(half, Y0), (half, ya), (-half, ya)]
    uc = [u - HW for u in ux]
    fr = arcade(P, uc, X, aw); s0 = 4.55 - aw / 2
    k.wall('putz', P, fr, (), (), (), WALL)
    Pi = Plane(0, ZA - 0.55, 0, -1); k.wall('putz', Pi, fr, (), (), (), mul(WALL, 0.85)) if k.L < 2 else None
    for c in uc:                                              # Leibungen
        r = aw / 2; pts = [(c - r, Y0), (c - r, s0)] + [(c - r * math.cos(PI * i / n), s0 + r * math.sin(PI * i / n)) for i in range(1, n)] + [(c + r, s0), (c + r, Y0)]
        for a, b in zip(pts, pts[1:]): k.f('koralle', [(a[0], a[1], ZA), (b[0], b[1], ZA), (b[0], b[1], ZA - 0.55), (a[0], a[1], ZA - 0.55)], None, None, (c - (a[0] + b[0]) / 2, 3.2 - (a[1] + b[1]) / 2, 0))
        with k.on(P, 0, 0): arch_ring(k, 'koralle', s0, r - 0.01, r + 0.24, -0.02, 0.07, 7, cx=c, tag=f'ar{c:.1f}', lean=True)
    for i in range(nx + 1):                                   # Pfeiler: Sockel, Kämpfer, Halbsäule
        x = -HW + bay * i
        if k.L == 2: continue
        x = clamp(x, -X + pw / 2, X - pw / 2);
        k.box('koralle', x, Y0 + 0.22, ZA - 0.26, pw + 0.16, 0.44, 0.76, 0, None, '-y'); k.box('koralle', x, s0, ZA - 0.26, pw + 0.14, 0.18, 0.74, 0)
        if k.L == 0: k.lathe('koralle', [(0.21, Y0 + 0.44), (0.17, Y0 + 0.54), (0.15, 4.64), (0.24, 4.84)], 4, x, ZA + 0.05, a0=-PI / 2, a1=PI / 2, hard=40); k.box('koralle', x, 4.92, ZA + 0.08, 0.52, 0.16, 0.44, 0, None, '-z')
    for s in (-1, 1):                                         # Seiten des Gangs: je ein Bogen
        S = Plane(s * X, (ZF + ZA) / 2, s, 0); hl = (ZA - ZF) / 2; ow = 1.7; o = dict(kind='arch', u=0, v=Y0, w=ow, h=3.5, depth=0.55, bottom=False, rrole='koralle')
        k.wall('putz', S, [(-hl, Y0), (hl, Y0), (hl, ya), (-hl, ya)], [o], (), (), WALL); window_dec(k, S, dict(o, pane=None), frame=None, sill=False, bw=0.2, tag=f'as{s}', plain=True) if k.L < 2 else None
        if k.L < 2: k.wall('putz', Plane(s * (X - 0.55), (ZF + ZA) / 2, -s, 0), [(-hl, Y0), (hl, Y0), (hl, ya), (-hl, ya)], [dict(o, depth=0)], (), (), mul(WALL, 0.85))      # Innenseite
    k.mould('stein', [(-X, ZF), (-X, ZA), (X, ZA), (X, ZF)], [(0.16, -2.5), (0.16, 0.74), (0.02, Y0)], False, ends=False)
    k.f('terrakotta', [(-X, Y0, ZA), (X, Y0, ZA), (X, Y0, ZF), (-X, Y0, ZF)], None, None, (0, 1, 0)); k.f('holz', [(-X, ya - 0.2, ZA - 0.4), (X, ya - 0.2, ZA - 0.4), (X, ya - 0.2, ZF), (-X, ya - 0.2, ZF)], None, DARK, (0, -1, 0))
    k.mould('koralle', [(-X, ZF), (-X, ZA), (X, ZA), (X, ZF)], [(0, ya - 0.34), (0.08, ya - 0.28), (0.08, ya - 0.1), (0.26, ya + 0.02), (0.26, ya + 0.16), (0.0, ya + 0.2)] if k.L < 2 else [(0, ya - 0.3), (0.26, ya), (0, ya + 0.2)], False, ends=False)
    yt = ya + 0.18; k.f('terrakotta', [(-X, yt, ZA), (X, yt, ZA), (X, yt, ZF), (-X, yt, ZF)], None, None, (0, 1, 0))
    zb = ZA - 0.16
    for a, b in ((-X + 0.05, -4.2), (4.2, X - 0.05)): balustrade(k, (a, yt, zb), (b, yt, zb), 0.92, step=0.76 if k.L == 0 else 1.5)
    for s in (-1, 1): balustrade(k, (s * (X - 0.16), yt, ZF + 0.1), (s * (X - 0.16), yt, ZA - 0.4), 0.92, step=0.6, piers=False)
    # Mittelrisalit mit Riesenpilastern, Balkon und Giebel
    RW, ZR = 4.15, ZA + 0.0
    pr = [(-RW, ZF), (-RW, ZR - 1.3), (RW, ZR - 1.3), (RW, ZF)]; zr = ZR - 1.3
    ro = [win(u, Y1 + 0.55, 1.35, 3.1, 'arch', 3) for u in (1.35, RW, 2 * RW - 1.35)]
    for q in ro: q['pane'] = 'licht'
    Sr = wallseg(-RW, zr, RW, zr); k.wall('putz', Sr, [(0, yt), (2 * RW, yt), (2 * RW, 10.6), (0, 10.6)], ro, (9.4,) if k.L < 2 else (), (), (0.84, 0.76, 0.58))
    for s in (-1, 1): k.f('putz', [(s * RW, yt, ZF), (s * RW, yt, zr), (s * RW, 10.6, zr), (s * RW, 10.6, ZF - 1.0)], None, (0.84, 0.76, 0.58), (s, 0, 0))
    for j, q in enumerate(ro): window_dec(k, Sr, q, tag=f'rw{j}', bars=(1, 2), bw=0.18, sill=False, plain=True)
    for x in (-RW + 0.12, -1.36, 1.36, RW - 0.12):
        if k.L == 2: continue
        k.ashlar('koralle', x, yt + 0.25, 0.62, 0.5, zr + 0.28, 0.03, None, zr - 0.05); k.ashlar('koralle', x, (yt + 9.9) / 2 + 0.2, 0.46, 9.7 - yt - 0.3, zr + 0.18, 0.03, None, zr - 0.05, sides='lr'); k.ashlar('koralle', x, 9.82, 0.64, 0.34, zr + 0.32, 0.05, None, zr - 0.05)
    k.mould('koralle', [(-RW, ZF), (-RW, zr), (RW, zr), (RW, ZF)], [(0, 10.0), (0.12, 10.06), (0.12, 10.34), (0.36, 10.52), (0.36, 10.72), (0.0, 10.78)] if k.L < 2 else [(0, 10.0), (0.36, 10.5), (0, 10.78)], False, ends=False)
    gy = 12.75; ge = RW + 0.34
    k.f('putz', [(-RW, 10.7, zr + 0.02), (RW, 10.7, zr + 0.02), (0, gy - 0.1, zr + 0.02)], None, (0.84, 0.76, 0.58), (0, 0, 1))
    for s in (-1, 1):
        a, b = Vector((s * ge, 10.78, zr + 0.17)), Vector((0, gy + 0.08, zr + 0.17)); k.beam('koralle', a, b, 0.34 if abs(s) else 0, 0.40, 0.05, None, roll=0)
        # Dach hinter dem Giebel
        A, B, C, E = (s * (ge + 0.05), 10.86, zr + 0.42), (s * (ge + 0.05), 10.86, -1.6), (0, gy + 0.30, -1.6), (0, gy + 0.30, zr + 0.42)
        k.slope('ziegel', A if s > 0 else B, B if s > 0 else A, C if s > 0 else E, E if s > 0 else C, 6, 5, 0.05, 0.4, key=f'pg{s}', thick=0.1, ends='l' if s > 0 else 'r')
    k.caps('ziegel', (0, gy + 0.33, zr + 0.44), (0, gy + 0.33, -1.6), 0.14, 0.42, key='gf')
    if k.L < 2:
        with k.at(0, 10.92, zr + 0.06): crest(k, 1.15, 1.3) if k.L == 0 else k.box('koralle', 0, 0.6, 0, 1.1, 1.2, 0.12, 0, None, '-z')
        for x, y in ((-ge, 10.9), (ge, 10.9), (0, gy + 0.28)): k.lathe('koralle', [(0.16, y - 0.1), (0.16, y + 0.1), (0.09, y + 0.16), (0.23, y + 0.40), (0.10, y + 0.66), (0, y + 0.86)], (7, 4)[k.L], x, zr + 0.16, hard=50)
    # Balkon vor dem Risalit
    zbk = ZA + 0.55; k.box('koralle', 0, yt - 0.10, ZA + 0.18, 8.2, 0.24, 1.0, 0.04)
    if k.L < 2:
        for i in range(6 if k.L == 0 else 4): m = 6 if k.L == 0 else 4; k.box('koralle', -3.8 + 7.6 * i / (m - 1), yt - 0.42, ZA + 0.28, 0.24, 0.42, 0.6, 0.06, None, '-z +y')
    balustrade(k, (-4.1, yt, zbk - 0.05), (4.1, yt, zbk - 0.05), 0.92, step=0.64 if k.L == 0 else 1.5);
    # Walmdach
    e = 0.62; hx, zf, zbk2 = HW + e, ZF + e, ZB - e; ye = Y2 + 0.30; yr = 13.5; zm = (zf + zbk2) / 2; rx = hx - (zf - zbk2) / 2 * 0.95
    k.slope('ziegel', (-hx, ye, zf), (hx, ye, zf), (rx, yr, zm), (-rx, yr, zm), 9, 6, 0.065, 0.5, 0.03, key='wf', under=('holz', DARK)); k.slope('ziegel', (hx, ye, zbk2), (-hx, ye, zbk2), (-rx, yr, zm), (rx, yr, zm), 9, 7, 0.065, 0.5, 0.03, key='wb', under=('holz', DARK))
    for s in (-1, 1):
        A, B = ((hx, ye, zf), (hx, ye, zbk2)) if s > 0 else ((-hx, ye, zbk2), (-hx, ye, zf)); k.slope('ziegel', A, B, (s * rx, yr, zm), (s * rx, yr, zm), 9, 3, 0.065, 0.5, key=f'ws{s}', under=('holz', DARK))
        for z in (zf, zbk2): k.caps('ziegel', (s * hx, ye + 0.08, z), (s * rx, yr + 0.05, zm), 0.13, 0.8, key=f'wg{s}{z:.0f}', seg=3)
    k.caps('ziegel', (-rx, yr + 0.06, zm), (rx, yr + 0.06, zm), 0.15, 0.62, key='wfi', seg=3)
    sl = Vector((0, -(yr - ye), zf - zm)); st = 0.7
    k.eave_tiles('ziegel', (-hx, ye, zf), (-RW - 0.6, ye, zf), (0, -(yr - ye), zf - zm), st, 0.13, 0.3, key='e1'); k.eave_tiles('ziegel', (RW + 0.6, ye, zf), (hx, ye, zf), (0, -(yr - ye), zf - zm), st, 0.13, 0.3, key='e2')
    k.eave_tiles('ziegel', (hx, ye, zf), (hx, ye, zbk2), (hx - rx, -(yr - ye), 0), st, 0.13, 0.3, key='e3'); k.eave_tiles('ziegel', (-hx, ye, zbk2), (-hx, ye, zf), (rx - hx, -(yr - ye), 0), st, 0.13, 0.3, key='e4')
    # Uhrturm mit Laterne
    tz = zm; tw = 1.75; tp = [(-tw, tz + tw), (tw, tz + tw), (tw, tz - tw), (-tw, tz - tw)]
    TS = band_walls(k, 'putz', tp, 11.4, 14.55, 0, (), (0.84, 0.76, 0.58), {i: [dict(kind='arch', u=tw, v=14.0 - 1.1, w=0.01, h=0.02, depth=0)][:0] for i in range(4)})
    k.mould('koralle', tp, [(0, 12.0), (0.1, 12.05), (0.1, 12.2), (0, 12.25)], True) if k.L < 2 else None
    k.mould('koralle', tp, [(0, 14.35), (0.10, 14.4), (0.30, 14.6), (0.30, 14.78), (0.0, 14.85), (-0.9, 14.9)]); k.f('koralle', [(x * 0.52, 14.9, tz + (z - tz) * 0.52) for x, z in tp], None, mul(KOR, 0.8), (0, 1, 0))
    if k.L < 2:
        for i in range(4): p, a, b = tp[i], tp[i - 1], tp[(i + 1) % 4]; u = lambda q: ((q[0] - p[0]) / (2 * tw), (q[1] - p[1]) / (2 * tw)); k.quoins(p[0], p[1], u(a), u(b), 12.3, 14.35, 0.5, 0.5, 0.32, 0.05, ch=0)
    for i, S in enumerate(TS):
        with k.on(S, tw, 13.35):                              # Zifferblatt
            sg = (16, 8, 6)[k.L]
            with k.at(0, 0, 0, rx=PI / 2):
                if k.L == 0: k.lathe('koralle', [(0.98, 0.0), (0.92, 0.14), (0.80, 0.06)], sg, hard=30)
                k.lathe('licht' if k.L < 3 else 'tuch', [(0.80, 0.055), (0.0, 0.055)], sg, tint=(0.95, 0.80, 0.52))
            if k.L == 0:
                for q in range(12):
                    a = 2 * PI * q / 12; c_, s_ = math.cos(a), math.sin(a); k.f('tuch', [(s_ * r_ + c_ * o_, c_ * r_ - s_ * o_, 0.075) for r_, o_ in ((0.58, -0.03), (0.58, 0.03), (0.74, 0.03), (0.74, -0.03))], None, IRON, (0, 0, 1))
                k.beam('tuch', (0, 0, 0.09), (0.30, 0.34, 0.09), 0.06, 0.03, 0, IRON); k.beam('tuch', (0, 0, 0.09), (-0.12, 0.66, 0.09), 0.045, 0.03, 0, IRON)
    sg = (12, 8, 6)[k.L]                                     # Glockenlaterne
    for i in range(6):
        a = 2 * PI * i / 6 + PI / 6
        if k.L < 2: k.lathe('koralle', [(0.12, 14.88), (0.10, 15.75), (0.15, 15.84)], (6, 4)[k.L], math.sin(a) * 0.95, tz + math.cos(a) * 0.95, hard=40)
    if k.L == 2: k.lathe('koralle', [(0.95, 14.85), (0.95, 15.85)], 6, 0, tz, tint=mul(KOR, 0.6))
    k.lathe('koralle', [(1.02, 15.80), (1.20, 15.86), (1.20, 15.98), (1.05, 16.02)], sg, 0, tz, hard=20)
    k.lathe('tuch', [(1.10, 16.0), (1.02, 16.20), (0.80, 16.45), (0.45, 16.64), (0.12, 16.72), (0.12, 16.88), (0.03, 16.96), (0.012, 17.4)] if k.L < 2 else [(1.1, 16.0), (0.84, 16.42), (0, 16.8)], sg, 0, tz, tint=COPPER, hard=40)
    if k.L == 0: k.lathe('tuch', [(0.02, 15.78), (0.18, 15.64), (0.22, 15.36), (0.35, 15.14), (0.0, 15.2)][::-1], 8, 0, tz, tint=mul(GOLD, 0.7), hard=60); k.lathe('koralle', [(1.02, 15.82), (0, 15.84)][::-1], sg, 0, tz, tint=mul(KOR, 0.5))
    # Freitreppe mit Wangen, Laternenpfosten, Kübel
    ns = 6; steps(k, 'koralle', 0, ZA + 2.42, 7.4, ns, Y0 / ns, 0.38, tint=mul(KOR, 0.95))
    for s in (-1, 1):
        k.box('koralle', s * 4.05, -0.6, ZA + 1.15, 0.72, 3.2, 2.5, 0.05, None, '-y -z'); k.box('koralle', s * 4.05, 1.06, ZA + 1.15, 0.86, 0.16, 2.62, 0.04, None, '-z')
        if k.L < 2:
            x, z = s * 4.05, ZA + 2.0; k.lathe('tuch', [(0.16, 1.14), (0.16, 1.24), (0.07, 1.32), (0.05, 2.7), (0.09, 2.78), (0.03, 2.86)], (7, 4)[k.L], x, z, tint=IRON, hard=40)
            with k.at(x, 0, z): lantern(k, 0, 3.36, 0, 1.15)
        k.cbox(0.86, 2.6, s * 4.05, ZA + 1.15, 0, 1.09, True)
    for i in (2, 7): lantern_wall(k, P, -HW + bay * i, 3.45, 0.5, 0.95) if k.L == 0 else None
    k.cbox(2 * HW, D, 0, (ZF + ZB) / 2, 0, 11.0)
    for i in range(nx + 1): k.cbox(0.66, 0.6, clamp(-HW + bay * i, -X + pw / 2, X - pw / 2), ZA - 0.27, 0, 5.7)
    k.floor(0, (ZA + ZF) / 2, X, (ZA - ZF) / 2, 0, Y0); k.floor(0, ZA + 1.22, 3.7, 1.22, 0, Y0, 0.0)
    k.anchor('flagge', 0, 17.3, round(tz, 2)); k.anchor('tuer', 0, Y0, ZF)


# ================================================================ Eisenfort
def eisenfort(k):
    k.grime = 0.6; ST = (0.150, 0.145, 0.150); KD = (0.20, 0.19, 0.19); seg = (32, 16, 10)[k.L]; RI = mul(IRON, 1.5); ROST = (0.13, 0.065, 0.035)
    r = lambda v: 7.55 + 0.95 * (max(0.0, (9.4 - v)) / 9.4) ** 1.5; R = 8.0; H = PI * R; S = Cyl(r, R)
    gate = dict(kind='seg', u=0, v=0.0, w=3.0, h=3.9, depth=0.8, pane='tuch', ptint=mul(IRON, 1.3), rtint=KD, bottom=False)
    pa = [PI * (i / 3 + 1 / 6) - PI for i in range(6)]
    ports = [dict(kind='rect', u=a * R, v=5.55, w=1.15, h=1.0, depth=0.7, pane='tuch', ptint=(0.012, 0.012, 0.012), rtint=KD) for a in pa]
    k.wall('stein', S, [(-H, -2.5), (H, -2.5), (H, 9.4), (-H, 9.4)], [gate] + ports, (0.0, 2.0, 4.6, 8.2) if k.L < 2 else (3.0,), [H * (2 * i / seg - 1) for i in range(1, seg)], ST)
    bosses(k, S, -H + 0.5, H - 0.5, 0.8, 8.6, 46, 'eb', [av(gate, 0.8)] + [av(p, 0.6) for p in ports], tint=mul(ST, 1.12), sz=(0.8, 0.42), out=0.08)
    # genietete Eisenbänder
    for bi, (y, hb) in enumerate(((1.35, 0.42), (4.75, 0.46), (8.15, 0.46))):
        A0 = 0.24 if bi == 0 else 0
        pr = [(r(y) - 0.02, y - hb / 2), (r(y - hb / 2) + 0.07, y - hb / 2 + 0.02), (r(y + hb / 2) + 0.07, y + hb / 2 - 0.02), (r(y) - 0.06, y + hb / 2)]
        k.lathe('tuch', pr, seg, tint=RI if bi != 1 else mixc(RI, ROST, 0.5), hard=30, a0=A0, a1=2 * PI - A0)
        if k.L == 0:
            m = 54
            for i in range(m):
                a = 2 * PI * (i + 0.5) / m
                if A0 and abs(math.remainder(a, 2 * PI)) < A0 + 0.03: continue
                with k.at(0, y, 0, ry=a):
                    z = r(y) + 0.06; q = 0.06
                    for e in range(4):
                        t0, t1 = PI / 4 + e * PI / 2, PI / 4 + (e + 1) * PI / 2; k.f('tuch', [(math.cos(t0) * q, math.sin(t0) * q, z), (math.cos(t1) * q, math.sin(t1) * q, z), (0, 0, z + 0.06)], None, mul(RI, 1.4), (math.cos((t0 + t1) / 2), math.sin((t0 + t1) / 2), 0.6))
    # senkrechte Eisenrippen zwischen den Pforten, unten Klaue
    nr = 12
    for i in range(nr if k.L < 2 else 6):
        a = 2 * PI * (i + 0.5) / nr if k.L < 2 else 2 * PI * (i + 0.5) / 6
        if any(abs(math.remainder(a - p, 2 * PI)) < 0.12 for p in pa) or abs(math.remainder(a, 2 * PI)) < 0.2: continue
        ys = [-0.3, 2.0, 4.6, 7.0, 9.6] if k.L == 0 else [-0.3, 4.6, 9.6]
        with k.at(ry=a):
            for y0, y1 in zip(ys, ys[1:]): k.beam('tuch', (0, y0, r(y0) + 0.05), (0, y1, r(y1) + 0.05), 0.46, 0.26, 0.05, RI, '-y +y')
            if k.L < 2: k.box('tuch', 0, 0.12, r(0) + 0.22, 0.75, 0.9, 0.55, 0.09, mul(RI, 0.9), '-z -y', top=(0.75, 0.6))
    # Stückpforten: Rahmen, Klappe an Ketten, Rohrmündung
    for i, p in enumerate(ports):
        if k.L == 2: continue
        with k.on(S, p['u'], p['v']):
            for s in (-1, 1): k.box('tuch', s * 0.66, 0.5, 0.05, 0.20, 1.3, 0.22, 0.03, RI, '-z')
            k.box('tuch', 0, 1.08, 0.05, 1.5, 0.2, 0.22, 0.03, RI, '-z'); k.box('tuch', 0, -0.08, 0.07, 1.5, 0.2, 0.28, 0.03, RI, '-z')
            with k.at(0, 1.14, 0.14, rx=-1.15): k.box('tuch', 0, -0.52, 0.0, 1.16, 1.04, 0.08, 0.02, mul(ROST, 0.8)); [k.box('tuch', x, -0.52, 0.05, 0.12, 1.0, 0.04, 0, RI) for x in ((-0.4, 0.4) if k.L == 0 else ())]
            if k.L == 0:
                for s in (-1, 1): k.tube('tuch', [(s * 0.5, 1.75, 0.02), (s * 0.5, 1.50, 0.55), (s * 0.5, 1.54, 1.02)], 0.02, 3, IRON, False)
                with k.at(0, 0.46, -0.6, rx=PI / 2): k.lathe('tuch', [(0.23, 0.0), (0.20, 0.55), (0.18, 0.85), (0.25, 0.95), (0.25, 1.06), (0.11, 1.07), (0.10, 0.7)], 10, tint=mul(IRON, 1.2), hard=40)
        k.anchor(f'kanone_{i + 1}', math.sin(p['u'] / R) * (r(6) + 0.3), 6.0, math.cos(p['u'] / R) * (r(6) + 0.3))
    # Tor +Z: Vorbau aus schweren Quadern, Eisenflügel mit Dornen
    zg = r(1.0)
    if k.L < 2:
        for s in (-1, 1):
            k.box('stein', s * 2.02, 0.9, zg + 0.12, 1.0, 6.8, 1.3, 0.08, KD, '-z -y'); k.box('stein', s * 2.02, 4.42, zg + 0.14, 1.24, 0.36, 1.5, 0.06, mul(KD, 1.15), '-z')
            k.lathe('tuch', [(0.30, 4.58), (0.22, 4.85), (0.10, 5.5), (0.0, 6.3)], (8, 5)[k.L], s * 2.02, zg + 0.25, tint=RI, hard=60)
            lantern_wall(k, Plane(0, zg + 0.77, 0, 1), s * 2.02, 3.05, 0.5, 1.2)
        k.box('stein', 0, 4.35, zg + 0.10, 3.3, 0.95, 1.2, 0.07, KD, '-z -x +x')
        with k.at(0, 4.35, zg + 0.72): _totenkrone(k)
        zd = zg - 0.42
        for s in (-1, 1):
            k.box('tuch', s * 0.76, 1.85, zd, 1.46, 3.7, 0.14, 0.03, mul(IRON, 1.5), '-z')
            for y in (0.35, 1.45, 2.55, 3.45): k.box('tuch', s * 0.76, y, zd + 0.08, 1.46, 0.2, 0.06, 0.015, mixc(RI, ROST, 0.6), '-z')
            if k.L == 0:
                for y in (0.9, 2.0, 3.0):
                    for x in (0.34, 0.76, 1.18):
                        q = 0.09
                        for e in range(4): t0, t1 = PI / 4 + e * PI / 2, PI / 4 + (e + 1) * PI / 2; k.f('tuch', [(s * x + math.cos(t0) * q, y + math.sin(t0) * q, zd + 0.07), (s * x + math.cos(t1) * q, y + math.sin(t1) * q, zd + 0.07), (s * x, y, zd + 0.30)], None, RI, (math.cos((t0 + t1) / 2), math.sin((t0 + t1) / 2), 0.4))
    # Kragkranz, Brüstung mit Dornen
    k.lathe('stein', [(r(9.4), 9.3), (r(9.4) + 0.25, 9.45), (r(9.4) + 0.55, 9.75), (r(9.4) + 0.55, 10.9), (r(9.4) + 0.42, 11.0), (r(9.4) - 0.25, 11.0), (r(9.4) - 0.25, 9.9)], seg, tint=KD, hard=24)
    k.lathe('tuch', [(r(9.4) + 0.54, 10.55), (r(9.4) + 0.64, 10.58), (r(9.4) + 0.64, 10.84), (r(9.4) + 0.54, 10.87)], seg, tint=RI, hard=24) if k.L < 2 else None
    k.lathe('stein', [(r(9.4) - 0.24, 9.9), (0, 9.9)], seg, tint=mul(KD, 1.05))
    nd = (30, 15, 10)[k.L]; ro = r(9.4) + 0.62
    for i in range(nd):                                      # Dornenkranz: gebogene Eisendornen nach außen und oben
        a = 2 * PI * (i + 0.5) / nd; big = i % 2 == 0; ln = 2.1 if big else 1.35
        with k.at(0, 10.5, 0, ry=a):
            n = 5 if k.L == 0 else (3 if k.L == 1 else 2)
            pts = [(0, ln * (t ** 1.25), ro - 0.1 + 0.62 * math.sin(PI * 0.62 * t) * (1 if big else 0.8)) for t in [j / (n - 1) for j in range(n)]]
            k.tube('tuch', pts, [0.17 * (1 - 0.94 * j / (n - 1)) for j in range(n)], (5, 4, 3)[k.L], RI, False)
            if k.L == 0: k.box('tuch', 0, 0, ro - 0.06, 0.5, 0.42, 0.2, 0.05, mul(RI, 0.9), '-z')
    # Bergfried auf der Plattform: gedrungener Turm mit Eisenhelm, Glutschlitzen und Schlot
    rk = 3.5; sg = (20, 12, 7)[k.L]; K = Cyl(lambda v: rk - 0.10 * (v - 9.9), rk); HK = PI * rk
    o = [dict(kind='arch', u=a * rk, v=11.3, w=0.36, h=1.25, depth=0.35, pane='glut') for a in [2 * PI * (i + 0.5) / 7 - PI for i in range(7)] if abs(a) > 0.3] + [dict(kind='arch', u=0, v=9.92, w=1.1, h=2.1, depth=0.4, pane='tuch', ptint=RI)]
    k.wall('stein', K, [(-HK, 9.9), (HK, 9.9), (HK, 12.7), (-HK, 12.7)], o if k.L < 2 else o[1:5:2], (10.6,) if k.L == 0 else (), [HK * (2 * i / sg - 1) for i in range(1, sg)], ST)
    if k.L == 0:
        for q in o[:-1]:
            with k.on(K, q['u'], q['v']): k.box('tuch', 0, 0.55, 0.02, 0.04, 1.15, 0.06, 0, RI, '-y +y'); k.box('stein', 0, -0.10, 0.05, 0.66, 0.2, 0.24, 0.04, KD, '-z')
    k.lathe('tuch', [(3.22, 12.6), (3.42, 12.66), (3.46, 12.9), (3.30, 13.0), (3.05, 13.35), (2.4, 13.85), (1.5, 14.2), (0.9, 14.32)] if k.L < 2 else [(3.4, 12.65), (3.0, 13.4), (0.9, 14.32)], sg, tint=mul(RI, 0.95), hard=30)
    if k.L == 0:
        for i in range(10): a = 2 * PI * i / 10; k.tube('tuch', [(math.sin(a) * x, y + 0.03, math.cos(a) * x) for x, y in ((3.42, 12.95), (3.07, 13.37), (2.42, 13.87), (1.5, 14.22), (0.95, 14.34))], 0.06, 4, mul(RI, 1.2), False)
    k.lathe('stein', [(0.95, 14.2), (0.85, 14.75), (1.05, 14.82), (1.05, 15.0), (0.7, 15.0)], (10, 8, 6)[k.L], tint=KD, hard=30); k.lathe('glut', [(0.7, 14.92), (0, 14.95)], (10, 8, 6)[k.L])
    k.anchor('rauch', 0, 15.0, 0); k.lamp(0, 15.1, 0, 'fire'); k.anchor('tor', 0, 0, zg)
    k.ccirc(8.45, 0, 0, 9.9); k.ccirc(3.5, 0, 0, 13.0); k.floor(0, 0, 5.3, 5.3, 0, 9.9); k.floor(0, 0, 5.3, 5.3, 45, 9.9)


def _totenkrone(k):
    """Ascheflamme über dem Tor: eiserne Dornenkrone mit Glutauge (eigene Schöpfung)"""
    if k.L: k.box('tuch', 0, 0, 0, 1.4, 0.6, 0.08, 0, mul(IRON, 1.6), '-z'); return
    I = mul(IRON, 2.0)
    for i in range(7):
        a = (i - 3) * 0.36; ln = 0.62 if i % 2 else 0.44
        k.f('tuch', [(math.sin(a) * 0.24 - math.cos(a) * 0.075, math.cos(a) * 0.24 - 0.12 + math.sin(a) * 0.075, 0.05), (math.sin(a) * 0.24 + math.cos(a) * 0.075, math.cos(a) * 0.24 - 0.12 - math.sin(a) * 0.075, 0.05), (math.sin(a) * ln, math.cos(a) * ln - 0.12, 0.10)], None, I, (0, 0, 1))
    with k.at(0, -0.12, 0, rx=PI / 2): k.lathe('tuch', [(0.30, 0.0), (0.30, 0.09), (0.2, 0.12), (0.2, 0.05)], 14, tint=I, hard=30); k.lathe('glut', [(0.2, 0.06), (0.12, 0.10), (0, 0.11)], 14)


# ================================================================ Leuchtfeuer
def leuchtfeuer(k):
    base = ngon(2.42, 8, -PI / 8); ZT = 2.42 * math.cos(PI / 8); y1 = 1.60; nx = 0.68; zn = 0.90
    # Achteck mit Nische vorn: darin steigen acht Stufen zur Feuerstelle
    ring = [(nx, ZT)] + base[1:] + [base[0], (-nx, ZT)]
    k.mould('stein', ring, [(0.05, -2.5), (0.05, 0.28), (-0.03, 0.36)], False)
    for lay in range(3):
        y = 0.36 + 0.41 * lay
        for i in range(9):
            q = [(nx, ZT)] + ngon(2.42, 8, -PI / 8)[1:] + [base[0], (-nx, ZT)]; a, b = q[i], q[i + 1]
            if k.L == 2:
                if lay == 0: S = wallseg(a[0], a[1], b[0], b[1]); k.wall('stein', S, [(0, 0.2), (S.L, 0.2), (S.L, y1), (0, y1)])
                continue
            course(k, 'stein', a, b, y, 0.41, 0.03 - 0.04 * lay, 0.62, 0.35, None, f'lf{lay}{i}', 0.045, 0.6)
    k.mould('koralle', [(nx, ZT - 0.1)] + ngon(2.31, 8, -PI / 8)[1:] + [ngon(2.31, 8, -PI / 8)[0], (-nx, ZT - 0.1)], [(0, y1 - 0.14), (0.10, y1 - 0.08), (0.18, y1 - 0.02), (0.18, y1 + 0.12), (0.10, y1 + 0.17), (-0.16, y1 + 0.17), (-0.18, y1 + 0.10)] if k.L < 2 else [(0.1, y1 - 0.1), (0.18, y1 + 0.13), (-0.16, y1 + 0.17), (-0.18, y1 + 0.10)], False)
    yp = y1 + 0.15; pl = ngon(2.22, 8, -PI / 8); k.f('stein', [(nx, yp, zn), (nx, yp, pl[1][1])] + [(p[0], yp, p[1]) for p in pl[1:]] + [(pl[0][0], yp, pl[0][1]), (-nx, yp, pl[0][1]), (-nx, yp, zn)], None, mul(TINT['stein'], 1.05), (0, 1, 0))
    for s in (-1, 1): k.wall('stein', Plane(s * nx, 0, -s, 0), [(-2.2, -0.4), (-zn + 0.1, -0.4), (-zn + 0.1, yp), (-2.2, yp)] if s < 0 else [(zn - 0.1, -0.4), (2.2, -0.4), (2.2, yp), (zn - 0.1, yp)], (), (0.6,) if k.L < 2 else ())
    n = 8; steps(k, 'stein', 0, 2.5, nx * 2, n, yp / n, 0.2)
    if k.L < 2:
        for s in (-1, 1): k.lathe('koralle', [(0.17, yp), (0.17, yp + 0.06), (0.10, yp + 0.10), (0.20, yp + 0.27), (0.20, yp + 0.35), (0.1, yp + 0.47), (0, yp + 0.51)], (8, 5)[k.L], s * 0.95, 2.0, hard=50)
    # Mittelsäule mit vier Pranken, darauf die Feuerschale
    k.lathe('koralle', [(0.86, yp), (0.86, yp + 0.22), (0.74, yp + 0.32), (0.55, yp + 0.42), (0.46, yp + 0.62), (0.44, yp + 1.35), (0.60, yp + 1.52), (0.66, yp + 1.66), (0.66, yp + 1.76), (0.3, yp + 1.78)] if k.L < 2 else [(0.9, yp), (0.45, yp + 0.5), (0.45, yp + 1.4), (0.66, yp + 1.7), (0, yp + 1.72)], (14, 9, 6)[k.L], hard=35)
    yb = yp + 1.72; RI = mul(IRON, 1.6)
    bowl = [(0.30, yb), (0.62, yb + 0.05), (1.05, yb + 0.26), (1.40, yb + 0.58), (1.60, yb + 0.98), (1.70, yb + 1.02), (1.70, yb + 1.12), (1.60, yb + 1.14), (1.48, yb + 1.0), (1.30, yb + 0.72)]
    k.lathe('tuch', bowl if k.L < 2 else [bowl[0], bowl[2], bowl[5], bowl[9]], (24, 14, 8)[k.L], tint=RI, hard=35)
    if k.L < 2:
        for i in range(8):
            with k.at(0, 0, 0, ry=2 * PI * (i + 0.5) / 8):
                k.tube('tuch', [(0, yb + 0.02, 0.45), (0, yb + 0.30, 1.14), (0, yb + 0.62, 1.48), (0, yb + 1.02, 1.70), (0, yb + 1.42, 1.86), (0, yb + 1.72, 1.80)] if k.L == 0 else [(0, yb, 0.5), (0, yb + 0.62, 1.48), (0, yb + 1.72, 1.80)], [0.055, 0.06, 0.06, 0.06, 0.045, 0.012] if k.L == 0 else [0.06, 0.06, 0.012], 5 if k.L == 0 else 3, mul(IRON, 1.9), False)
                if k.L == 0:
                    with k.at(0, yb + 0.82, 1.58, rx=PI / 2 - 0.35): k.lathe('tuch', [(0.09, 0), (0.05, 0.05), (0, 0.06)], 6, tint=GOLD, hard=60)
        for i in range(4):                                  # Stützen
            with k.at(0, 0, 0, ry=2 * PI * (i + 0.5) / 4): k.tube('tuch', [(0, yp + 0.05, 1.18), (0, yp + 0.42, 1.02), (0, yp + 1.05, 0.98), (0, yb + 0.34, 1.20)], [0.09, 0.055, 0.05, 0.06], 5 if k.L == 0 else 3, RI, False); k.box('tuch', 0, yp + 0.06, 1.2, 0.26, 0.12, 0.34, 0.03, RI, '-y')
    # Kohlen und Scheite
    k.lathe('glut', [(1.36, yb + 0.80), (1.0, yb + 0.92), (0.5, yb + 1.02), (0, yb + 1.05)], (14, 8, 8)[k.L], tint=(0.55, 0.14, 0.03))
    if k.L == 0:
        for i in range(26):
            a, q = h('ko', i) * 2 * PI, 1.2 * math.sqrt(h('kr', i)); s = 0.12 + 0.12 * h('ks', i); hot = h('kh', i)
            with k.at(math.sin(a) * q, yb + 1.0 - 0.10 * q, math.cos(a) * q, ry=a * 3, rx=h('kx', i) * 2): k.box('glut' if hot > 0.45 else 'tuch', 0, 0, 0, s, s * 0.8, s * 1.2, 0.03, (1.0, 0.30 + 0.2 * hot, 0.06) if hot > 0.45 else (0.03, 0.025, 0.022), j=0.03, key=i)
        for i in range(7):
            a = 2 * PI * i / 7 + 0.3; k.beam('holz', (math.sin(a) * 1.15, yb + 0.92, math.cos(a) * 1.15), (math.sin(a + 0.5) * 0.12, yb + 1.62 + 0.1 * hs('sc', i), math.cos(a + 0.5) * 0.12), 0.15, 0.14, 0.03, (0.07, 0.05, 0.04), j=0.02)
        for x, z, a in ((-1.75, -0.6, 0.2), (-1.72, -0.2, 0.05), (-1.74, -0.42, 0.1)): pass
        for i in range(5): k.beam('holz', (1.35 + 0.2 * (i % 3) + (0.1 if i > 2 else 0), yp + 0.10 + (0.17 if i > 2 else 0), -1.25), (1.30 + 0.2 * (i % 3) + (0.1 if i > 2 else 0), yp + 0.10 + (0.17 if i > 2 else 0), -0.45), 0.17, 0.17, 0.04, mul(TINT['holz'], 0.8 + 0.3 * h('hz', i)), roll=i)
    k.anchor('feuer', 0, yb + 1.1, 0); k.lamp(0, yb + 1.5, 0, 'fire')
    k.ccirc(0.9, 0, 0, yb + 1.1)
    for s in (-1, 1): k.cbox(1.56, 1.9, s * 1.46, 0, 0, yp); k.cbox(0.92, 0.7, s * 1.14, 1.3, 0, yp); k.cbox(0.5, 0.3, s * 0.93, 1.8, 0, yp)
    k.cbox(3.3, 1.35, 0, -1.6, 0, yp)
    k.floor(0, -0.55, 2.24, 1.45, 0, yp); k.floor(0, 0, 1.55, 1.55, 45, yp); k.floor(0, 1.7, nx, 0.8, 0, yp, 0.0)


W1 = dict(welle=1)
MODELS = {
    'leuchtturm': dict(fn=leuchtturm, big=True, view=(0.5, 0.10), view2=(2.6, 0.5), shots=[((9, 27, 14), (0, 24.6, 0), 24), ((4.5, 2.2, 11), (0, 2.6, 0), 40)], **W1),
    'muehle': dict(fn=muehle, big=True, view=(0.55, 0.12), view2=(2.6, 0.3), shots=[((5, 3, 11), (0, 4, 0), 44)], **W1),
    'muehle_fluegel': dict(fn=muehle_fluegel, big=False, floating=True, man=False, view=(0.35, 0.1), view2=(2.8, 0.2), shots=[((3, 5, 7), (1, 4.5, 0), 40)], **W1),
    'seemauer': dict(fn=seemauer, big=True, view=(0.55, 0.28), view2=(2.7, 0.35), shots=[((2, 7.8, -1.2), (6, 5.8, 1), 60)], **W1),
    'bastion': dict(fn=bastion, big=True, view=(0.45, 0.42), view2=(2.8, 0.55), shots=[((3, 8, -4), (0, 6.4, 6), 50)], **W1),
    'seetor': dict(fn=seetor, big=True, view=(0.42, 0.16), view2=(2.7, 0.3), shots=[((1.5, 1.8, 12), (0, 5.5, 0), 55)], **W1),
    'palast': dict(fn=palast, big=True, view=(0.42, 0.24), view2=(2.7, 0.4), shots=[((5, 2.2, 17), (0, 5.2, 3), 50), ((9, 13, 20), (2, 9, 0), 36)], **W1),
    'eisenfort': dict(fn=eisenfort, big=True, view=(0.35, 0.3), view2=(2.7, 0.45), shots=[((3, 2.4, 17), (0, 4.2, 7), 48)], **W1),
    'leuchtfeuer': dict(fn=leuchtfeuer, big=False, view=(0.5, 0.3), view2=(2.6, 0.5), **W1),
}
