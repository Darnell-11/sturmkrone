# Insel-Kit 6.0 – BAU, Welle 2c: Bogenreihe, Tempel, Krypta, verfallener Leuchtturm
from kitlib import *
from parts import *
from hausbau import *
import bau_welle1 as w1


def quader(k, role, x, y, z, sx, sy, sz, tag, ch=0.07, j=0.045, tint=None, skip='', rz=0.0, ry=0.0, top=None):
    """verwitterter Block: gefast, Ecken versetzt, leicht verdreht (Stufe 1: glatter Quader)"""
    c = mul(tint or TINT[role], 1 + hs(k.id, tag, 'c') * 0.17); s = 1 if k.L == 0 else 0
    with k.at(x, y, z, ry=ry + s * 0.022 * hs(tag, 'r'), rz=rz + s * 0.012 * hs(tag, 'z')): k.box(role, 0, 0, 0, sx, sy, sz, ch if k.L == 0 else 0, c, skip, j if k.L == 0 else j * 0.5, key=(k.id, tag), top=top)


def schutt(k, pts, tag, role='stein', smin=0.35, smax=0.95, tint=None):
    """Trümmerblöcke, halb eingesunken"""
    for i, (x, z, s) in enumerate(pts):
        if k.L == 2 and s < 0.8: continue
        a, b, c = (lerp(smin, smax, h(tag, i, q)) * s for q in 'abc')
        with k.at(x, b * 0.28, z, ry=h(tag, i, 'y') * 3, rx=0.35 * hs(tag, i, 'x'), rz=0.35 * hs(tag, i, 'z')): k.box(role, 0, 0, 0, a, b, c, 0.06 if k.L == 0 else 0, mul(tint or TINT[role], 1 + 0.2 * hs(tag, i)), '-y' if k.L else '', 0.07, key=(tag, i))


# ================================================================ Bogenreihe: drei Joche, eines eingestürzt
def ruine_bogenreihe(k):
    k.moss = 1.0; k.grime = 1.3; T = mul(TINT['stein'], 0.92); xs = [-9.6, -3.2, 3.2, 9.6]; pw, pd = 2.0, 2.6; sp = 4.1; r0, r1 = 2.2, 3.05; hq = 0.68; r_ = (6.4 - pw) / 2
    tops = [8.6, 8.4, 6.9, 3.6]                             # Resthöhe über den Pfeilern
    for i, x in enumerate(xs):
        k.box('stein', x, -1.13, 0, pw + 0.75, 2.74, pd + 0.75, 0, mul(T, 0.95), '-y'); H = sp if i < 3 else 3.4
        if k.L == 2: k.box('stein', x, H / 2 + 0.1, 0, pw, H, pd, 0, T, '-y'); continue
        quader(k, 'stein', x, 0.42, 0, pw + 0.5, 0.46, pd + 0.5, f's{i}', 0.09, skip='-y')
        n = int(round((H - 0.62) / hq)); q = (H - 0.62) / n
        for l in range(n):
            y = 0.62 + q * (l + 0.5)
            if i == 3 and l == n - 1: quader(k, 'stein', x - 0.42, y - 0.02, 0.35, 1.1, q - 0.02, 1.7, f'p{i}{l}', rz=0.06); continue
            c = lerp(-0.3, 0.3, h('pc', i, l)); a = pw / 2
            if l % 2: quader(k, 'stein', x + (c - a) / 2, y, 0, a + c - 0.02, q - 0.02, pd * (1 + 0.03 * hs('pz', i, l)), f'p{i}{l}a'); quader(k, 'stein', x + (c + a) / 2, y, 0, a - c - 0.02, q - 0.02, pd * (1 + 0.03 * hs('pq', i, l)), f'p{i}{l}b')
            else: quader(k, 'stein', x, y, (pd / 2 + c) / 2 , pw * (1 + 0.03 * hs('pw', i, l)), q - 0.02, pd / 2 - c - 0.02, f'p{i}{l}a'); quader(k, 'stein', x, y, (c - pd / 2) / 2, pw * (1 + 0.03 * hs('pv', i, l)), q - 0.02, pd / 2 + c - 0.02, f'p{i}{l}b')
        if i < 3: quader(k, 'koralle', x, sp + 0.13, 0, pw + 0.42, 0.34, pd + 0.36, f'k{i}', 0.09, tint=mul(TINT['koralle'], 0.85))
    # Bögen aus Keilsteinen (Vollquader); drittes Joch nur Ansätze
    y0 = sp + 0.30; m = 9
    for j in range(3):
        cx = (xs[j] + xs[j + 1]) / 2
        if k.L == 2:
            if j < 2: a = PI; n = 6; po = [(cx + r_ * math.cos(PI * t / n), y0 + r_ * math.sin(PI * t / n)) for t in range(n + 1)] + [(cx - 3.2, y0), (cx - 3.2, 7.7), (cx + 3.2, 7.7 if j == 0 else 6.9), (cx + 3.2, y0)]; scheibe(k, 'stein', po, -pd / 2 + 0.1, pd / 2 - 0.1, T); continue
            continue
        for i in range(m):
            if j == 2 and i < m - 2: continue
            a = PI * (i + 0.5) / m; rm = (r_ + r1) / 2; w = 2 * r_ * math.sin(PI / m / 2); w2 = 2 * r1 * math.sin(PI / m / 2); c = mul(TINT['stein'], 1.02 + hs('ke', j, i) * 0.16); drop = 0.10 if (j, i) == (1, 5) else 0
            with k.at(cx + (rm - drop) * math.cos(a), y0 + (rm - drop) * math.sin(a), 0, rz=a - PI / 2): k.box('stein', 0, 0, 0, w - 0.02, r1 - r_, pd * (1 + 0.04 * hs('kz', j, i)), 0.07 if k.L == 0 else 0, c, '', 0.03, key=('ks', j, i), top=((w2 - 0.02) / (w - 0.02), 1.0))
    # Zwickel und Aufmauerung in Lagen, oben zerklüftet
    if k.L < 2:
        edge = lambda x: (lerp(8.7, 8.2, (x + 10.6) / 7.4) if x < -3.2 else lerp(8.4, 6.9, (x + 3.2) / 5.2) if x < 2.0 else lerp(6.9, 4.9, (x - 2.0) / 2.6)) + 0.35 * math.sin(x * 2.1)
        for l in range(6):
            y = y0 + hq * (l + 0.5); x = -10.6
            while x < 4.6:
                w = 0.95 + 0.65 * h('zb', l, round(x, 1)); a, b = x, min(x + w, 4.6); x = b
                for j in range(2):                           # an den Bogenrücken anschneiden
                    cx = (xs[j] + xs[j + 1]) / 2; dy = y - y0
                    if dy < r1 - 0.12:
                        e = math.sqrt(max(0, (r1 - 0.10) ** 2 - dy * dy)); L_, R_ = cx - e, cx + e
                        if a >= L_ and b <= R_: a = b; break
                        if a < L_ < b and b <= R_: b = L_
                        elif L_ <= a < R_ < b: a = R_
                if b < -3.2 + 6.4 + 2 and b - a < 0.28: continue
                if y + hq * 0.4 > edge((a + b) / 2): continue
                quader(k, 'stein', (a + b) / 2, y, 0, b - a - 0.02, hq - 0.02, (pd - 0.18) * (1 + 0.05 * hs('zz', l, round(a, 1))), f'z{l}{a:.1f}')
        cx = xs[2]; [quader(k, 'stein', cx + 1.15 + 0.05 * l, y0 + hq * (l + 0.5), 0.1 * hs('an', l), 1.0 - 0.18 * l, hq - 0.02, pd - 0.3, f'an{l}') for l in range(0)]
    # Schutt des eingestürzten Jochs: Keilsteine und Blöcke
    pts = [(5.0, 0.9, 1.25), (6.1, -0.7, 1.35), (6.9, 1.1, 1.0), (7.6, -0.2, 1.2), (5.6, 1.9, 0.8), (8.0, 1.7, 0.75), (6.5, 0.2, 1.5), (7.3, -1.7, 0.9), (5.2, -1.6, 0.9), (4.6, 1.9, 0.6), (-0.8, 1.9, 0.65), (0.9, -1.8, 0.7), (-5.6, -1.9, 0.6), (-7.5, 1.8, 0.55), (10.6, 1.7, 0.7), (10.7, -1.4, 0.85)]
    schutt(k, pts, 'sb', smin=0.6, smax=1.1, tint=T)
    if k.L < 2:
        with k.at(6.4, 0.62, 0.0, rz=0.5, ry=0.7, rx=0.2): quader(k, 'stein', 0, 0, 0, 1.7, 0.85, 1.5, 'gr', 0.1)
    for i, x in enumerate(xs): k.cbox(pw + 0.5, pd + 0.5, x, 0, 0, tops[i])
    k.cbox(3.2, 2.6, 6.4, 0.1, 0, 1.05, True)


def saeule(k, x, z, y0, H, r=0.46, role='marmor', full=False, tag='', jag=0.0, n=10, tint=None):
    """kannelierte Säule aus Trommeln; full = mit Kapitell; jag = Bruchhöhe"""
    with k.at(x, y0, z):
        k.box(role, 0, 0.10, 0, r * 2.9, 0.20, r * 2.9, 0.04 if k.L == 0 else 0, tint, '-y'); sg = (2 * n, 8, 5)[k.L]
        if k.L < 2: k.lathe(role, [(r * 1.35, 0.20), (r * 1.42, 0.28), (r * 1.32, 0.36), (r * 1.12, 0.38), (r * 1.2, 0.46), (r * 1.02, 0.50), (r * 0.8, 0.51)] if k.L == 0 else [(r * 1.4, 0.2), (r * 0.9, 0.5)], (12, 8)[k.L], tint=tint, hard=50)
        ya, yb = 0.48, H - (0.62 if full else 0); m = max(1, int(round((yb - ya) / 1.25))) if k.L == 0 else 1; rr = lambda y: r * (1 - 0.16 * smooth(0, 6.0, y))
        for d in range(m):
            a, b = lerp(ya, yb, d / m), lerp(ya, yb, (d + 1) / m); ox, oz, t = (hs(tag, d, 'x') * 0.03, hs(tag, d, 'z') * 0.03, h(tag, d) * 0.5) if k.L == 0 else (0, 0, 0); c = mul(tint or TINT[role], 1 + 0.12 * hs(tag, d, 'c')); br = jag and d == m - 1
            P = []
            for i in range(sg):
                q = 2 * PI * i / sg + t; f = (1.0 if i % 2 == 0 else 0.885) if k.L == 0 else 0.96; tp = b - (jag * h(tag, 'j', i // 2) if br else 0.0); P.append((q, f, tp))
            for i in range(sg):
                (q0, f0, t0), (q1, f1, t1) = P[i], P[(i + 1) % sg]; p = lambda q, f, y, s=1.0: (ox + math.sin(q) * rr(y) * f * s, y, oz + math.cos(q) * rr(y) * f * s); g = 0; qm = (q0 + q1) / 2 if q1 > q0 else (q0 + q1 + 2 * PI) / 2
                k.f(role, [p(q0, f0, a + g), p(q1, f1, a + g), p(q1, f1, t1 - g), p(q0, f0, t0 - g)], None, c, (math.sin(qm), 0, math.cos(qm)))
                if br or (d == m - 1 and not full): k.f(role, [p(q0, f0, t0 - g), p(q1, f1, t1 - g), (ox, b - jag * 0.55, oz)], None, mul(c, 0.9), (0, 1, 0))
            if k.L == 0:                                     # Stirnflächen der Trommeln: die Stöße sind leicht versetzt
                if d: k.f(role, [(ox + math.sin(q) * rr(a) * f, a, oz + math.cos(q) * rr(a) * f) for q, f, _ in P[::2]], None, mul(c, 0.7), (0, -1, 0))
                if d < m - 1: k.f(role, [(ox + math.sin(q) * rr(b) * f, b, oz + math.cos(q) * rr(b) * f) for q, f, _ in P[::2]], None, mul(c, 0.8), (0, 1, 0))
        if full:
            if k.L < 2: k.lathe(role, [(r * 0.55, H - 0.66), (r * 0.86, H - 0.64), (r * 0.98, H - 0.58), (r * 0.88, H - 0.52), (r * 0.95, H - 0.42), (r * 1.35, H - 0.22), (r * 1.4, H - 0.18)] if k.L == 0 else [(r * 0.86, H - 0.62), (r * 1.4, H - 0.18)], (12, 8)[k.L], tint=tint, hard=50)
            k.box(role, 0, H - 0.09, 0, r * 3.0, 0.18, r * 3.0, 0.03 if k.L == 0 else 0, tint)
            if k.L == 0:                                     # vier eingerollte Wellen am Kapitell
                for i in range(4):
                    with k.at(0, 0, 0, ry=PI / 4 + PI / 2 * i): k.tube(role, [(0, H - 0.50, r * 0.80), (0, H - 0.30, r * 1.35), (0, H - 0.24, r * 1.72), (0, H - 0.37, r * 1.88)], [0.09, 0.09, 0.08, 0.05], 6, tint)


# ================================================================ Tempelruine
def ruine_tempel(k):
    k.moss = 0.75; k.grime = 1.2; M = mul(TINT['marmor'], 0.92); KO = mul(TINT['koralle'], 0.9); s = [(8.0, 7.0), (7.45, 6.45), (6.9, 5.9)]; hh = 0.34
    for i, (a, b) in enumerate(s):
        p = rect(-a, a, -b, b); y0, y1 = hh * i - (2.5 if i == 0 else 0.05), hh * (i + 1); a2, b2 = s[i + 1] if i < 2 else (0, 0)
        k.mould('koralle', p, [(-0.05, y0), (-0.05, y1 - 0.06), (-0.09, y1 - 0.015)] if k.L == 0 else [(0, y0), (0, y1)], True, mul(KO, 0.75 if k.L == 0 else 1))
        if k.L == 0:
            for e in range(4): course(k, 'koralle', p[e], p[(e + 1) % 4], hh * i + 0.0, hh, 0.03, 1.55, 0.35, KO, f'st{i}{e}', 0.04, 0.5)
        if i < 2:
            q = rect(-a2, a2, -b2, b2)
            for e in range(4): f = (e + 1) % 4; k.f('koralle', [(p[e][0], y1 - 0.012, p[e][1]), (p[f][0], y1 - 0.012, p[f][1]), (q[f][0], y1 - 0.012, q[f][1]), (q[e][0], y1 - 0.012, q[e][1])], None, KO, (0, 1, 0))
    Y = 3 * hh; nx, nz = (7, 6) if k.L == 0 else (1, 1); a, b = 6.87, 5.87                # Bodenplatten, einzelne gekippt oder verloren
    if k.L == 0: k.f('koralle', [(-a, Y - 0.09, b), (a, Y - 0.09, b), (a, Y - 0.09, -b), (-a, Y - 0.09, -b)], None, mul((0.30, 0.31, 0.20), 0.8), (0, 1, 0))
    for i in range(nx):
        for j in range(nz):
            if k.L == 0 and h('bl', i, j) < 0.06: continue
            x0, x1, z0, z1 = lerp(-a, a, i / nx), lerp(-a, a, (i + 1) / nx), lerp(-b, b, j / nz), lerp(-b, b, (j + 1) / nz); g = 0.012 if k.L == 0 else 0; t = 0.012 if k.L == 0 else 0
            with k.at((x0 + x1) / 2, Y - 0.06 + t * hs('bh', i, j), (z0 + z1) / 2, rx=t * hs('bx', i, j), rz=t * hs('bz', i, j)): k.box('marmor', 0, 0, 0, x1 - x0 - 2 * g, 0.12, z1 - z0 - 2 * g, 0.018 if k.L == 0 else 0, mul(M, 0.92 + 0.16 * h('bc', i, j)), '-y')
    # Säulen: vorn vier, seitlich je zwei
    H = 5.7; S = [(-5.4, 4.7, H, 1), (-1.9, 4.7, H, 1), (1.9, 4.7, 3.3, 0), (5.4, 4.7, H, 1), (-5.4, 1.1, H, 1), (-5.4, -2.5, 2.2, 0), (5.4, 1.1, H, 1), (5.4, -2.5, 4.3, 0)]
    for i, (x, z, hq, fu) in enumerate(S): saeule(k, x, z, Y - 0.02, hq, 0.50, tag=f'sa{i}', full=bool(fu), jag=0 if fu else 0.9, tint=M); k.ccirc(0.68, x, z, round(Y + hq, 2))
    # Architrav: vorn links heil, darüber Gesimsrest; rechts über Eck ein Balken, abgebrochen
    yt = Y + H - 0.02
    def balken(ax, az, bx, bz, tag, r0=0.0, r1=0.0):
        L = math.hypot(bx - ax, bz - az); cx, cz = (ax + bx) / 2, (az + bz) / 2; ry = math.atan2(-(bz - az), bx - ax)
        with k.at(cx, yt, cz, ry=ry):
            po = [(-L / 2, 0), (L / 2, 0), (L / 2 + r1, 0.42), (L / 2 + r1 * 0.5, 0.78), (-L / 2 - r0 * 0.5, 0.78), (-L / 2 - r0, 0.42)]
            if k.L == 0: po = [(-L / 2, 0), (L / 2, 0), (L / 2 + r1, 0.26), (L / 2 + r1 * 0.6, 0.5), (L / 2 + r1 * 0.8, 0.78), (-L / 2 - r0 * 0.9, 0.78), (-L / 2 - r0 * 0.4, 0.44), (-L / 2 - r0, 0.2)]
            scheibe(k, 'marmor', po, -0.48, 0.48, M)
            if k.L < 2: [k.ashlar('marmor', 0, 0.40, L - 0.1, 0.10, 0.535, 0, M, 0.45, sides='tb') if q > 0 else None for q in (1, -1)]
            if k.L == 0:
                n = int(L / 0.75)
                for i in range(n):                           # Wellenfries: kleine Muschelscheiben
                    with k.at(-L / 2 + L * (i + 0.5) / n, 0.61, 0.48, rx=PI / 2): k.lathe('marmor', [(0.13, 0.0), (0.12, 0.04), (0.05, 0.02), (0, 0.045)], 8, tint=M, hard=30)
    e = 0.7; balken(-5.4 - e, 4.7, -1.9 + e, 4.7, 'a', 0.0, 0.45); balken(-5.4, 4.22, -5.4, 1.1 - e, 'b', 0, 0.5); balken(5.4, 4.7 + e, 5.4, 1.1 - e, 'c', 0.0, 0.6); k.box('marmor', 4.95, yt + 0.39, 4.7, 0.9 - 0.96 + 0.9, 0.78, 0.94, 0.05 if k.L == 0 else 0, M, '+x')
    yg = yt + 0.78
    with k.at(0, 0, 4.7):                                     # Gesims und Giebelrest links
        po = [(-6.35, yg), (-1.35, yg), (-1.6, yg + 0.24), (-6.35, yg + 0.24)]; scheibe(k, 'marmor', po, -0.62, 0.66, M); g = [(-6.2, yg + 0.24), (-2.4, yg + 0.24), (-2.7, yg + 0.75), (-3.1, yg + 0.9), (-3.0, yg + 1.32)] + [(-6.3, yg + 0.42)]; scheibe(k, 'marmor', g, -0.3, 0.3, mul(M, 0.95))
        if k.L < 2:
            with k.at(-4.66, yg + 0.96, 0.08, rz=math.atan2(0.9, 3.3)): k.box('marmor', 0, 0, 0, 3.5, 0.24, 0.95, 0.04 if k.L == 0 else 0, M, j=0.02)
    # Rückwand der Cella mit Nische, abgebrochen
    zw = -4.6; wa = [(-4.2, 0), (4.2, 0), (4.2, 1.1), (3.6, 1.5), (3.3, 2.5), (2.5, 2.9), (2.2, 3.9), (1.2, 4.3), (0.6, 4.1), (-0.6, 4.9), (-1.9, 5.1), (-2.4, 4.6), (-3.2, 4.8), (-3.5, 3.4), (-4.2, 3.1)]
    with k.at(0, Y - 0.03, 0):
        S_ = Plane(0, zw + 0.42, 0, 1); o = dict(kind='arch', u=0, v=0.75, w=1.7, h=2.75, depth=0.5, pane='stein', ptint=mul(TINT['stein'], 0.8), n=7); k.wall('stein', S_, wa, [o], (), (), None); Sb = Plane(0, zw - 0.42, 0, -1); k.wall('stein', Sb, [(-x, y) for x, y in wa][::-1], (), (), ())
        for i in range(1, len(wa)):
            a, b = wa[i], wa[(i + 1) % len(wa)]
            if i < len(wa): k.f('stein', [(a[0], a[1], zw - 0.42), (b[0], b[1], zw - 0.42), (b[0], b[1], zw + 0.42), (a[0], a[1], zw + 0.42)], None, mul(TINT['stein'], 1.05), (b[1] - a[1], a[0] - b[0], 0))
        if k.L < 2: window_dec(k, S_, o, frame=None, surround='marmor', stint=M, bw=0.24, tag='ni', sill=True)
        if k.L == 0:
            w1.bosses(k, S_, -4.0, 4.0, 0.3, 4.4, 34, 'cw', [(0, 1.4, 2.1, 1.9), (3.6, 1.0, 3.6, 2.2), (2.4, 0.9, 4.2, 0.9)], sz=(0.8, 0.42)); w1.bosses(k, Sb, -3.2, 4.0, 0.3, 2.8, 24, 'cb', [(-3.6, 0.8, 2.6, 1.4)], sz=(0.8, 0.42))
        # Kultbild in der Nische: Wellenmaske (eigene Schöpfung)
        with k.at(0, 0.75, zw + 0.12):
            if k.L < 2: k.lathe('marmor', [(0.44, 0.0), (0.44, 0.18), (0.34, 0.26), (0.40, 0.62), (0.52, 1.15), (0.44, 1.38), (0.17, 1.48), (0.16, 1.60), (0.28, 1.78), (0.30, 1.98), (0.18, 2.2), (0.0, 2.26)], (12, 6)[k.L], tint=mul(M, 0.95), hard=60)
            if k.L == 0: [k.beam('marmor', (math.sin(q) * 0.24, 2.05 + math.cos(q) * 0.10, 0), (math.sin(q) * 0.46, 2.14 + math.cos(q) * 0.30, 0), 0.07, 0.09, 0, M, '-y') for q in (-1.3, -0.65, 0, 0.65, 1.3)]; [k.box('licht', x, 1.9, 0.27, 0.07, 0.03, 0.05, 0, (0.25, 0.85, 0.75), '-z') for x in (-0.1, 0.1)]
    # Altar mit Schale und Glutrest
    k.box('marmor', 0, Y + 0.12, -0.6, 2.5, 0.26, 1.6, 0.05 if k.L == 0 else 0, M, '-y'); k.box('marmor', 0, Y + 0.62, -0.6, 1.9, 0.78, 1.05, 0.04 if k.L == 0 else 0, mul(M, 0.95), '-y'); k.box('marmor', 0, Y + 1.08, -0.6, 2.25, 0.18, 1.35, 0.05 if k.L == 0 else 0, M)
    if k.L < 2: k.lathe('tuch', [(0.12, Y + 1.17), (0.20, Y + 1.24), (0.44, Y + 1.36), (0.52, Y + 1.50), (0.46, Y + 1.50), (0.34, Y + 1.40)], (12, 7)[k.L], 0, -0.6, tint=mul(GOLD, 0.45), hard=50); k.lathe('glut', [(0.40, Y + 1.44), (0.2, Y + 1.50), (0, Y + 1.52)], (10, 6)[k.L], 0, -0.6)
    k.lamp(0, round(Y + 1.75, 2), -0.6, 'fire'); k.anchor('altar', 0, round(Y + 1.17, 2), -0.6); k.cbox(2.5, 1.6, 0, -0.6, 0, round(Y + 1.2, 2)); k.cbox(8.4, 0.84, 0, zw, 0, round(Y + 3.0, 2))
    # umgestürzte Trommeln, Gebälkstücke, Schutt
    if k.L < 2:
        n = (16, 8)[k.L]
        for i, (x, y, z, ry, tilt) in enumerate(((2.9, Y + 0.44, 3.0, 0.5, 0), (3.6, Y + 0.44, 1.5, 0.9, 0), (6.9, 0.72, 7.55 - 1.2, 0.25, 0.05), (4.1, Y + 0.44, -1.0, 1.4, 0), (-3.9, Y + 0.44, -2.0, -0.6, 0), (-7.1, 0.62, -5.0, 0.2, 0.06))):
            ln = 0.75 + 0.4 * h('tl', i); r = 0.45; c = mul(M, 0.95 + 0.1 * hs('tc', i)); k.ccirc(0.6, x, z, round(y + 0.45, 2)) if y > 1 else None
            with k.at(x, y, z, ry=ry, rz=-PI / 2 + tilt):
                P = [(math.sin(2 * PI * q / n) * r * (1 if q % 2 == 0 or k.L else 0.885), math.cos(2 * PI * q / n) * r * (1 if q % 2 == 0 or k.L else 0.885)) for q in range(n)]
                for q in range(n): a, b = P[q], P[(q + 1) % n]; k.f('marmor', [(a[0], -ln / 2, a[1]), (b[0], -ln / 2, b[1]), (b[0], ln / 2, b[1]), (a[0], ln / 2, a[1])], None, c, (a[0] + b[0], 0, a[1] + b[1]))
                for s_ in (-1, 1): k.f('marmor', [(p[0], s_ * ln / 2, p[1]) for p in P], None, mul(c, 0.9), (0, s_, 0))
        with k.at(1.6, Y + 0.30, 2.0, ry=0.35, rz=0.08): k.box('marmor', 0, 0, 0, 2.4, 0.7, 0.9, 0.05 if k.L == 0 else 0, M, '-y', 0.05)
        k.cbox(2.4, 0.9, 1.6, 2.0, 20, round(Y + 0.65, 2))
    with k.at(0, Y - 0.05, 0): schutt(k, [(2.4, 3.9, 0.6), (3.4, 3.9, 0.45), (3.4, -3.7, 0.7), (2.7, -3.5, 0.5), (4.3, -3.4, 0.6), (-4.6, -3.4, 0.55), (-5.9, -3.4, 0.5), (0.9, 3.3, 0.4)], 'ts', 'marmor', tint=M)
    schutt(k, [(7.6, 3.6, 0.7), (6.0, -6.9, 0.8), (-3.2, 7.2, 0.6), (3.1, 7.3, 0.75), (-7.9, 2.6, 0.6)], 'tu', 'marmor', tint=mul(M, 0.9))
    k.floor(0, 0, 6.9, 5.9, 0, round(Y, 2)); k.floor(0, 6.45, 6.9, 0.55, 0, round(Y, 2), 0.0); k.floor(0, -6.45, 6.9, 0.55, 0, 0.0, round(Y, 2)); k.floor(7.45, 0, 5.9, 0.55, 90, round(Y, 2), 0.0); k.floor(-7.45, 0, 5.9, 0.55, -90, round(Y, 2), 0.0)


def waechter(k, x, y, z, s=1.0, ry=0.0, tint=None, eye=(0.25, 0.85, 0.75), role='stein'):
    """Wächter mit Kapuze, Hände auf der Klinge (eigene Schöpfung); Höhe 2,1 · s"""
    c = tint or mul(TINT['stein'], 1.05); sg = (14, 7, 5)[k.L]
    with k.at(x, y, z, ry=ry, s=s):
        if k.L == 2: k.box(role, 0, 0.95, 0, 0.8, 1.9, 0.6, 0, c, '-y', top=(0.45, 0.5)); return
        prof = [(0.52, 0.0), (0.50, 0.10), (0.40, 0.50), (0.36, 0.95), (0.42, 1.25), (0.44, 1.42), (0.30, 1.56), (0.17, 1.62)] if k.L == 0 else [(0.52, 0.0), (0.37, 0.8), (0.44, 1.38), (0.17, 1.62)]
        m = len(prof)
        P = lambda i, r, yy: (math.sin(2 * PI * i / sg) * r * 1.12 * (1 + (0.06 if i % 2 and yy < 1.0 and k.L == 0 else 0)), yy, math.cos(2 * PI * i / sg) * r * 0.80 * (1 + (0.06 if i % 2 and yy < 1.0 and k.L == 0 else 0)))
        for a, b in zip(prof, prof[1:]):
            for i in range(sg): am = 2 * PI * (i + 0.5) / sg; k.f(role, [P(i, *a), P(i + 1, *a), P(i + 1, *b), P(i, *b)], None, c, (math.sin(am), 0.1, math.cos(am)))
        # Kapuze: Spitzbogen mit dunkler Öffnung und glimmenden Augen
        hood = [(0.16, 1.55), (0.27, 1.62), (0.29, 1.80), (0.24, 2.00), (0.12, 2.14), (0.0, 2.18)]; hs_ = (12, 7)[k.L]; k.lathe(role, hood, hs_, 0, -0.03, a0=0.62, a1=2 * PI - 0.62, tint=mul(c, 1.04), hard=60)
        op = [(math.sin(t_) * r_, y_, -0.03 + math.cos(t_) * r_) for r_, y_ in hood[:5] for t_ in (0.62,)]; L_ = [(-p[0], p[1], p[2]) for p in op]; k.f(role, op + [(0, 2.18, -0.03)] + L_[::-1], None, (0.02, 0.022, 0.02), (0, 0, 1))
        for q in range(4):
            for g, A in ((1, op), (-1, L_)): a, b = A[q], A[q + 1]; o = 0.10; k.f(role, [a, b, (b[0] * 0.82, b[1], b[2] + o), (a[0] * 0.82, a[1], a[2] + o)], None, c, (g, 0, 0.2)); k.f(role, [a, b, (b[0] * 0.82, b[1], b[2] + o), (a[0] * 0.82, a[1], a[2] + o)], None, mul(c, 0.5), (-g, 0, -0.2))
        for g in (-1, 1): k.box('licht', g * 0.075, 1.84, 0.225, 0.055, 0.028, 0.02, 0, eye, '-z')
        # Schultern, Arme, Schwert
        for g in (-1, 1): k.tube(role, [(g * 0.44, 1.36, 0.0), (g * 0.50, 1.10, 0.14), (g * 0.30, 0.98, 0.38), (g * 0.05, 1.02, 0.45)] if k.L == 0 else [(g * 0.44, 1.36, 0.0), (g * 0.48, 1.05, 0.2), (g * 0.05, 1.02, 0.45)], [0.17, 0.14, 0.12, 0.09] if k.L == 0 else [0.16, 0.13, 0.09], (7, 4)[k.L], c)
        k.box(role, 0, 0.50, 0.47, 0.15, 0.98, 0.05, 0.02 if k.L == 0 else 0, mul(c, 0.92)); k.box(role, 0, 1.08, 0.47, 0.46, 0.08, 0.09, 0.02 if k.L == 0 else 0, c); k.beam(role, (0, 1.10, 0.47), (0, 1.36, 0.47), 0.07, 0.07, 0, c)


# ================================================================ Krypta
def krypta(k):
    k.moss = 0.9; k.grime = 1.3; ST = mul(TINT['stein'], 0.88); KO = mul(TINT['koralle'], 0.78); RU = (0.22, 0.85, 0.74); X = 4.4; ZB, ZF = -5.0, 0.4
    # Bau: schwere, geböschte Quaderwände; Dach aus Stufenplatten
    p = rect(-3.9, 3.9, ZB, ZF); H = 3.1; b = 0.10; door = dict(kind='rect', u=3.9, v=0.08, w=2.1, h=2.35, depth=0.6, pane='koralle', ptint=mul(KO, 0.8), bottom=False)
    Ss = band_walls(k, 'stein', p, -2.5, H, b, (1.2,) if k.L == 0 else (), ST, {0: [door]}); off = b * 2.5
    if k.L == 0:
        for i in range(4):
            for lay in range(5):
                y = 0.02 + 0.6 * lay; q = scale_path(p, 1.0); d = b * (y + 2.5); a, c = p[i], p[(i + 1) % 4]; S = Ss[i]; L = S.L; segs = [(0.05 + d, L - d - 0.05)]
                if i == 0 and y < 2.6: segs = [(0.05 + d, L / 2 - 1.75), (L / 2 + 1.75, L - d - 0.05)]
                for u0, u1 in segs:
                    n = max(1, int(round((u1 - u0) / 1.25)))
                    for m in range(n):
                        if h('kq', i, lay, m, u0) < 0.10: continue
                        w = (u1 - u0) / n; o = 0.5 * w * (lay % 2) * 0; ua, ub = u0 + w * m, u0 + w * (m + 1)
                        with k.on(S, (ua + ub) / 2, y + 0.3): k.ashlar('stein', 0, 0, ub - ua - 0.05, 0.55, 0.09 * (1 + 0.5 * hs('ko', i, lay, m)), 0.045, mul(ST, 1 + 0.17 * hs('kc', i, lay, m)), -0.05, 0.018)
    ins = lambda y: b * (y + 2.5); T = rect(-3.9 + ins(H), 3.9 - ins(H), ZB + ins(H), ZF - ins(H)); zc = (ZB + ZF) / 2
    k.mould('koralle', T, [(0.0, H - 0.02), (0.34, H + 0.02), (0.38, H + 0.10), (0.38, H + 0.38), (0.30, H + 0.46), (-0.25, H + 0.50)], True, KO) if k.L < 2 else k.mould('koralle', T, [(0.0, H), (0.36, H + 0.05), (0.36, H + 0.46), (-0.25, H + 0.5)], True, KO)
    for i, (d, y0, y1) in enumerate(((0.20, 3.55, 3.98), (0.85, 3.98, 4.42), (1.5, 4.42, 4.82))):
        q = rect(-3.9 + ins(H) + d, 3.9 - ins(H) - d, ZB + ins(H) + d, ZF - ins(H) - d); m2 = (rect(0, 0, 0, 0))
        k.mould('stein', q, [(0, y0 - 0.1), (0, y1 - 0.07), (-0.07, y1), (-0.75 if i < 2 else -0.8, y1 + 0.02)], True, mul(ST, 1.02)); k.f('stein', [(v[0] * (abs(q[0][0]) - 0.7) / abs(q[0][0]), y1 + 0.018, zc + (v[1] - zc) * (abs(q[0][1] - zc) - 0.7) / abs(q[0][1] - zc)) for v in q], None, ST, (0, 1, 0)) if i == 2 else None
    # Türsturz mit Runen, Türplatten mit Glimmspalt und Siegelkreis
    zd = ZF - ins(1.2); Sd = Ss[0]
    with k.on(Sd, 3.9, 0):
        for s in (-1, 1): k.box('koralle', s * 1.38, 1.25, 0.10, 0.66, 2.62, 0.55, 0.05 if k.L == 0 else 0, KO, '-z -y'); k.box('koralle', s * 1.38, 2.44, 0.14, 0.80, 0.2, 0.66, 0.04 if k.L == 0 else 0, KO, '-z') if k.L < 2 else None
        k.box('koralle', 0, 2.86, 0.16, 4.1, 0.72, 0.66, 0.07 if k.L == 0 else 0, mul(KO, 1.05), '-z')
        z = 0.495
        if k.L < 2: [_rune(k, x, 2.86, z + 0.004, 0.34, i, RU) for i, x in enumerate((-1.55, -0.95, 0.95, 1.55))]; [[_rune(k, s * 1.38, 0.55 + 0.56 * i, 0.379, 0.27, 5 + i + (3 if s > 0 else 0), RU) for i in range(3)] for s in (-1, 1)]
        _siegel(k, 0, 2.88, z + 0.004, 0.30, RU)
        zz = -0.6
        for s in (-1, 1):                                    # Türflügel mit Kassetten
            if k.L < 2: k.box('koralle', s * 0.53, 1.24, zz + 0.05, 0.98, 2.30, 0.12, 0.03 if k.L == 0 else 0, mul(KO, 0.9), '-z'); [k.box('koralle', s * 0.53, y, zz + 0.12, 0.66, 0.78, 0.06, 0.025, mul(KO, 1.0), '-z') for y in ((0.62, 1.86) if k.L == 0 else ())]
        k.box('licht', 0, 1.24, zz + 0.09, 0.05 if k.L < 2 else 0.12, 2.3, 0.06, 0, RU, '-z'); k.box('licht', 0, 0.075, zz + 0.10, 2.0, 0.045, 0.1, 0, mul(RU, 0.8), '-z -y')
        if k.L < 2: _siegel(k, 0, 1.24, zz + 0.165, 0.52, RU, True)
    # Vorhof: Wangenmauern, innere Treppe hinab, äußere Stufen hinauf zur Schwelle
    ys = 1.10; zo, zi, zv = 5.0, 3.5, 2.0; wi = 2.35; n = 5
    k.f('stein', [(-wi, 0.06, zv), (wi, 0.06, zv), (wi, 0.06, ZF - 0.9), (-wi, 0.06, ZF - 0.9)], None, mul(ST, 1.05), (0, 1, 0))
    if k.L == 0: [k.box('stein', lerp(-wi, wi, (i + 0.5) / 4), 0.07 + 0.008 * hs('vp', i, j), lerp(0.62, zv, (j + 0.5) / 2), 2 * wi / 4 - 0.03, 0.06, (zv - 0.62) / 2 - 0.03, 0.012, mul(ST, 1.1 + 0.15 * hs('vq', i, j)), '-y') for i in range(4) for j in range(2)]
    steps(k, 'stein', 0, zv, 2 * wi, n, (ys - 0.06) / n, (zi - zv) / n, 0.06, tint=mul(ST, 1.08), dirz=-1, sides='-x +x'); k.box('stein', 0, (ys - 2.5) / 2, (zi + zo - 0.6) / 2 + 0.05, 2 * wi, ys + 2.5, zo - 0.6 - zi - 0.1 + 0.2, 0, mul(ST, 1.08), '-y -x +x')
    steps(k, 'stein', 0, zo + 0.95, 2 * wi, n, ys / n, 0.31, tint=mul(ST, 1.08), sides='-x +x'); k.box('stein', 0, -1.35, zo + 0.18, 2 * wi, 2.4, 1.5, 0, ST, '-y -z -x +x')
    for s in (-1, 1):
        xw = s * (wi + 0.42); po = [(ZF - 0.55, -2.5), (zo + 0.95, -2.5), (zo + 0.95, 0.62), (zo - 0.35, 1.72), (ZF - 0.55, 1.72)]
        with k.at(xw, 0, 0, ry=-PI / 2): scheibe(k, 'stein', [(z_, y_) for z_, y_ in po], -0.42, 0.42, ST)
        cps = [((ZF - 0.55, 1.80), (zo - 0.38, 1.80)), ((zo - 0.35, 1.78), (zo + 0.98, 0.68))]
        for ci, (a, c) in enumerate(cps):
            m = (4, 1)[min(k.L, 1)] if ci == 0 else (2, 1)[min(k.L, 1)]
            for i in range(m): f = lambda t: (xw, lerp(a[1], c[1], t), lerp(a[0], c[0], t)); k.beam('koralle', f(i / m + 0.004), f((i + 1) / m - 0.004), 1.02, 0.18, 0.04 if k.L == 0 else 0, mul(KO, 1 + 0.14 * hs('ca', s, ci, i)))
        if k.L == 0:
            w1.bosses(k, Plane(s * (wi + 0.84), 2.4, s, 0), -2.2, 2.2, 0.3, 1.4, 6, f'wm{s}'); w1.bosses(k, Plane(s * wi, 1.6, -s, 0), -0.6, 0.9, 0.5, 1.4, 3, f'wn{s}')
        zs = 2.55; k.box('koralle', xw, 2.05, zs, 1.40, 0.36, 1.16, 0.05 if k.L == 0 else 0, KO); waechter(k, xw, 2.23, zs, 1.14, -s * 0.0, mul(ST, 1.15), RU)
        x2 = xw; k.lathe('tuch', [(0.10, 1.89), (0.16, 1.95), (0.09, 2.05), (0.14, 2.15), (0.36, 2.32), (0.40, 2.45), (0.34, 2.45), (0.22, 2.36)], (10, 6)[k.L], x2, zo - 0.62, tint=mul(IRON, 1.5), hard=40) if k.L < 2 else None; k.lathe('licht', [(0.31, 2.40), (0.17, 2.52), (0, 2.56)], (8, 5)[k.L], x2, zo - 0.62, tint=RU) if k.L < 2 else None; k.lamp(x2, 2.75, zo - 0.62, 'lamp')
        k.cbox(0.84, round(zo - 0.35 - ZF + 0.55, 2), xw, round((zo - 0.35 + ZF - 0.55) / 2, 2), 0, 1.9); k.cbox(0.84, 1.3, xw, zo + 0.3, 0, 1.05, True)
    schutt(k, [(3.9, 3.0, 0.55), (-4.0, 1.4, 0.6), (4.15, -1.2, 0.5), (-4.2, -3.6, 0.6), (3.2, 5.6, 0.45)], 'ky')
    k.cbox(7.4, ZF - ZB - 0.6, 0, zc - 0.3 + 0.0, 0, 3.6); [k.cbox(2.55, 0.7, s * 2.45, ZF - 0.35, 0, 3.6) for s in (-1, 1)]
    k.floor(0, (ZF - 0.7 + zv) / 2, wi, (zv - ZF + 0.7) / 2, 0, 0.06); k.floor(0, (zv + zi) / 2, wi, (zi - zv) / 2, 0, 0.06, ys); k.floor(0, (zi + zo - 0.6) / 2, wi, (zo - 0.6 - zi) / 2, 0, ys); k.floor(0, zo + 0.175, wi, 0.775, 0, ys, 0.0); k.anchor('tuer', 0, 0.06, round(ZF - 0.7, 2)); k.lamp(0, 1.3, round(ZF - 0.3, 2), 'lamp')


def _rune(k, x, y, z, s, i, c):
    """Runenzeichen aus Strichen (eigene Zeichen)"""
    G = [[((0, -1), (0, 1)), ((0, 0.9), (0.6, 0.3)), ((0, 0.2), (-0.6, -0.4))], [((-0.5, -1), (-0.5, 1)), ((0.5, -1), (0.5, 1)), ((-0.5, 0.4), (0.5, -0.4))], [((0, -1), (0, 1)), ((-0.6, 0.6), (0, 1)), ((0.6, 0.6), (0, 1)), ((-0.6, -0.5), (0.6, -0.5))], [((-0.6, -1), (0, 1)), ((0.6, -1), (0, 1)), ((-0.3, -0.1), (0.3, -0.1))], [((-0.4, -1), (-0.4, 1)), ((-0.4, 1), (0.5, 0.4)), ((0.5, 0.4), (-0.4, -0.1)), ((-0.4, -0.1), (0.6, -1))]][i % 5]
    for (x0, y0), (x1, y1) in G:
        dx, dy = (x1 - x0) * s / 2, (y1 - y0) * s / 2; l = math.hypot(dx, dy); nx, ny = -dy / l * 0.026, dx / l * 0.026; ax, ay = x + x0 * s / 2, y + y0 * s / 2
        k.f('licht', [(ax - nx, ay - ny, z), (ax + dx - nx, ay + dy - ny, z), (ax + dx + nx, ay + dy + ny, z), (ax + nx, ay + ny, z)], None, c, (0, 0, 1))


def _siegel(k, x, y, z, r, c, big=False):
    if k.L == 2: k.f('licht', [(x + math.cos(q) * r * 0.6, y + math.sin(q) * r * 0.6, z) for q in [2 * PI * i / 5 for i in range(5)]], None, mul(c, 0.7), (0, 0, 1)); return
    n = (16, 8)[k.L]
    for r0, r1 in ((r * 0.90, r), (r * 0.52, r * 0.58)) if big else ((r * 0.86, r),):
        for i in range(n): a, b = 2 * PI * i / n, 2 * PI * (i + 1) / n; k.f('licht', [(x + math.cos(a) * r0, y + math.sin(a) * r0, z), (x + math.cos(b) * r0, y + math.sin(b) * r0, z), (x + math.cos(b) * r1, y + math.sin(b) * r1, z), (x + math.cos(a) * r1, y + math.sin(a) * r1, z)], None, c, (0, 0, 1))
    g = lambda pts: k.f('licht', [(x + u * r, y + v * r, z) for u, v in pts], None, c, (0, 0, 1))
    g([(-0.34, -0.34), (0.34, -0.34), (0.34, -0.22), (-0.34, -0.22)])                                      # Sturmkrone: Reif und drei Zacken
    for a, b, t, v in ((-0.34, -0.14, -0.40, 0.18), (-0.11, 0.11, 0.0, 0.36), (0.14, 0.34, 0.40, 0.18)): g([(a, -0.17), (b, -0.17), (t, v)])


# ================================================================ Leuchtturm, verfallen
def leuchtturm_ruine(k):
    k.moss = 0.8; k.grime = 1.3; seg = (32, 16, 10)[k.L]; base = ngon(4.0, 8, -PI / 8); PW = (0.62, 0.59, 0.50); RD = (0.27, 0.085, 0.06); ST = mul(TINT['stein'], 0.9)
    k.mould('stein', scale_path(base, 1.03), [(0, -2.5), (0, 0.42), (-0.12, 0.58)], True, ST); y0, y1 = 0.5, 4.7; L = 2 * 4.0 * math.sin(PI / 8)
    door = dict(kind='arch', u=L / 2, v=0.62, w=1.3, h=2.55, depth=0.45, pane='holz', ptint=(0.05, 0.04, 0.035)); win = lambda: dict(kind='arch', u=L / 2, v=2.05, w=0.72, h=1.45, depth=0.4, pane='glas', ptint=(0.012, 0.014, 0.016)); ops = {0: [door], 2: [win()], 4: [win()], 6: [win()]}
    Ss = band_walls(k, 'stein', base, y0, y1, 0.045, (1.5, 3.9) if k.L == 0 else (), ST, ops)
    for i, S in enumerate(Ss):
        o = ops.get(i, [None])[0]
        if i == 0: door_dec(k, S, dict(door), tint=(0.10, 0.075, 0.055), leaves=1, tag='t', step=False, surround='koralle', stint=mul(TINT['koralle'], 0.8), straps=True)
        elif o: window_dec(k, S, o, tag=f's{i}', frame=None, stint=mul(TINT['koralle'], 0.8), plain=True, keyst=False)
        w1.bosses(k, S, 0.8, L - 0.8, 1.0, 4.2, 5, f'b{i}', [w1.av(o, 0.45)] if o else [])
        if k.L == 0 and i in (2, 6): [k.on(S, L / 2, 2.1 + 0.55 * q) and None for q in range(0)]
        if k.L == 0 and i in (0, 2, 6):                    # vernagelte Bretter
            with k.on(S, L / 2, 2.05 if i else 1.2): [k.beam('holz', (-0.72 if i else -0.95, 0.25 + 0.6 * q + 0.12 * hs('br', i, q), 0.10), (0.72 if i else 0.95, 0.35 + 0.6 * q - 0.18 * hs('bs', i, q), 0.10), 0.2, 0.05, 0, mul(TINT['holz'], 0.55 + 0.2 * h('bt', i, q))) for q in range(2 if i else 2)]
    for i in range(8):
        p, a, b = base[i], base[i - 1], base[(i + 1) % 8]; e1 = ((a[0] - p[0]) / L, (a[1] - p[1]) / L); e2 = ((b[0] - p[0]) / L, (b[1] - p[1]) / L); k.quoins(p[0], p[1], e1, e2, y0 + 0.1, y1, 0.52, 0.66, 0.42, tint=mul(TINT['koralle'], 0.8), wf=lambda y, p=p: (p[0] * (1 - 0.045 * (y - y0) / 3.7), p[1] * (1 - 0.045 * (y - y0) / 3.7)), ch=0)
    k.mould('koralle', scale_path(base, 0.955), [(0.0, y1 - 0.12), (0.12, y1 - 0.02), (0.12, y1 + 0.10), (0.26, y1 + 0.22), (0.26, y1 + 0.40), (0.05, y1 + 0.52), (-0.75, y1 + 0.70), (-1.4, y1 + 0.70)], True, mul(TINT['koralle'], 0.82)); k.f('stein', [(p[0] * 0.63, y1 + 0.66, p[1] * 0.63) for p in base], None, mul(ST, 0.5), (0, 1, 0)); steps(k, 'stein', 0, 4.52, 2.3, 3, 0.2, 0.32, tint=ST)
    if k.L < 2: [k.box('koralle', s * 1.32, 0.34, 4.05, 0.36, 0.9, 0.95, 0.05, mul(TINT['koralle'], 0.8), rz) if False else k.box('koralle', s * 1.32, 0.34, 4.05, 0.36, 0.9, 0.95, 0.05, mul(TINT['koralle'], 0.8)) for s, rz in ((-1, ''), (1, ''))]
    # Schaft als Schale aus Feldern: Feld fehlt, wo der Turm aufgebrochen ist
    r = lambda v: 1.95 + 1.05 * max(0.0, (22.2 - v) / 17.2) ** 1.3; th = 0.55; ys0, yT = 5.35, 20.6; nr = (25, 12, 7)[k.L]; A0 = 0.85        # Bruchseite: vorn rechts
    def krone(a):
        t = abs(math.remainder(a - A0, 2 * PI)); return 8.0 + 11.4 * smooth(0.45, 1.75, t) + 0.9 * math.sin(a * 3 + 1) + 0.5 * math.sin(a * 7)
    ymid = lambda j: ys0 + (yT - ys0) * (j + 0.5) / nr; da = [[ymid(j) < krone(2 * PI * (i + 0.5) / seg) for i in range(seg)] for j in range(nr)]
    if k.L == 0:
        for j, i in ((13, 20), (14, 20), (14, 21), (5, 13), (5, 14), (6, 14)): da[j][i % seg] = False            # Fensterlöcher und Ausbruch
    dd = lambda i, j: 0 <= j < nr and da[j][i % seg]
    def V(i, j, d):
        i %= seg; a = 2 * PI * i / seg; y = ys0 + (yT - ys0) * j / nr; z = [dd(i - 1, j - 1), dd(i, j - 1), dd(i - 1, j), dd(i, j)]
        if j > 0 and not all(z) and any(z): a += hs('va', i, j) * 0.30 * 2 * PI / seg; y += hs('vy', i, j) * 0.30 * (yT - ys0) / nr; d = d * (1 + 0.25 * hs('vd', i, j)) if d else 0.03 * h('ve', i, j)
        q = r(y) - d; return (math.sin(a) * q, y, math.cos(a) * q)
    zone = lambda y: PW if y < 9.0 else RD if y < 12.6 else PW if y < 16.0 else RD if y < 19.2 else PW
    INN = mul(ST, 0.8)
    for j in range(nr):
        for i in range(seg):
            if not dd(i, j): continue
            am = 2 * PI * (i + 0.5) / seg; n = (math.sin(am), 0, math.cos(am)); q = [V(i, j, 0), V(i + 1, j, 0), V(i + 1, j + 1, 0), V(i, j + 1, 0)]; w = [V(i, j, th), V(i + 1, j, th), V(i + 1, j + 1, th), V(i, j + 1, th)]; ym = ymid(j); c = zone(ym); weg = 0.5 + 0.5 * math.sin(i * 1.9 + j * 0.7) * math.sin(j * 1.3 + i * 0.4); edge = not all(dd(i + x, j + y) for x in (-1, 0, 1) for y in (-1, 0, 1) if j + y >= 0)
            role = 'stein' if (edge and h('pz', i, j) < 0.65) or (k.L == 0 and weg > 0.90) else 'putz'; c = mul(ST, 1.05) if role == 'stein' else mixc(c, PW, 0.55 * h('pv', i, j)) if c is RD else mul(c, 0.94 + 0.12 * h('pu', i, j)); nn = [(math.sin(2 * PI * (i + x) / seg), 0, math.cos(2 * PI * (i + x) / seg)) for x in (0, 1, 1, 0)]
            k.f(role, q, nn if not edge else None, c, n); k.f('stein', w, None, INN, (-n[0], 0, -n[2])) if k.L < 2 or j > 0 else None
            for (x, y), (a, b), o in (((-1, 0), (0, 3), (-n[2], 0, n[0])), ((1, 0), (1, 2), (n[2], 0, -n[0])), ((0, 1), (3, 2), (0, 1, 0)), ((0, -1), (0, 1), (0, -1, 0))):
                if not dd(i + x, j + y) and not (y < 0 and j == 0): k.f('stein', [q[a], q[b], w[b], w[a]], None, mul(ST, 1.1), o)
    if k.L < 2:                                             # Ringenden an der Bruchkante schließen
        for yy, da_ in ((9, 1.0), (12.6, 1.25)):
            if yy > 9 and k.L: continue
            for s in (-1, 1): a = A0 + s * da_ if s > 0 else A0 + 2 * PI - da_; k.f('koralle', [(math.sin(a) * (r(yy) + o_), yy + y_, math.cos(a) * (r(yy) + o_)) for o_, y_ in ((-0.08, -0.07), (0.06, -0.05), (0.06, 0.05), (-0.08, 0.07))], None, mul(TINT['koralle'], 0.8), (-s * math.cos(a), 0, s * math.sin(a)))
    if k.L < 2: k.lathe('koralle', [(r(9) - 0.02, 8.93), (r(9) + 0.06, 8.95), (r(9) + 0.06, 9.05), (r(9) - 0.02, 9.07)], seg, a0=A0 + 1.0, a1=A0 + 2 * PI - 1.0, tint=mul(TINT['koralle'], 0.8)); k.lathe('koralle', [(r(12.6) - 0.02, 12.53), (r(12.6) + 0.06, 12.55), (r(12.6) + 0.06, 12.65), (r(12.6) - 0.02, 12.67)], seg, a0=A0 + 1.25, a1=A0 + 2 * PI - 1.25, tint=mul(TINT['koralle'], 0.8)) if k.L == 0 else None
    if k.L == 0:
        for q in range(16):                                 # lose Mauersteine auf der Bruchkante
            i = int(h('ls', q) * seg); j = max((jj for jj in range(nr) if dd(i, jj)), default=0)
            if not dd(i, j): continue
            a = 2 * PI * (i + 0.5) / seg; y = ys0 + (yT - ys0) * (j + 1) / nr
            with k.at(math.sin(a) * (r(y) - th / 2), y + 0.02, math.cos(a) * (r(y) - th / 2), ry=a + 0.2 * hs('lt', q), rz=0.12 * hs('lz', q)): k.box('stein', 0, 0, 0, 0.55, 0.30, 0.42, 0.04, mul(ST, 1 + 0.2 * hs('lc', q)), '', 0.04, key=('ls', q))
        for q in range(30):                                 # Wendeltreppe innen: Kragstufen
            a = A0 + 2.2 + q * 0.30; y = 5.5 + q * 0.36
            if y > krone(a) - 0.8 or h('wt', q) < 0.15: continue
            ri = r(y) - th; k.beam('koralle', (math.sin(a) * (ri + 0.06), y, math.cos(a) * (ri + 0.06)), (math.sin(a) * (ri - 0.95), y, math.cos(a) * (ri - 0.95)), 0.42, 0.13, 0, mul(TINT['koralle'], 0.75), '-y', roll=PI / 2 if False else 0)
        for y, a in ((9.2, 2.9), (9.2, 3.5), (12.8, 3.2), (12.8, 3.8), (12.8, 4.4), (16.2, 3.6), (16.2, 4.2)): ri = r(y) - th; k.beam('holz', (math.sin(a) * (ri + 0.1), y, math.cos(a) * (ri + 0.1)), (math.sin(a) * (ri - 1.1 - 0.8 * h('bs', y, a)), y - 0.15, math.cos(a) * (ri - 1.1 - 0.8 * h('bs', y, a))), 0.17, 0.2, 0, mul(TINT['holz'], 0.4), j=0.03)
    # gekippter Rest der Galerie auf der heilen Seite, mit verbogenem Geländer
    ag = A0 + PI; yg = 18.9; sg = (10, 6, 4)[k.L]; g0, g1 = ag - 1.15, ag + 0.95; ri, ro = r(yg) - 0.1, 3.3
    ax = (math.cos(ag), 0, -math.sin(ag))
    with k.at(math.sin(ag) * 1.9, yg, math.cos(ag) * 1.9, ry=ag):
        with k.at(0, 0, 0, rx=0.17, rz=0.05):
            q = lambda t, rr, y: (math.sin(t) * rr, y, math.cos(t) * rr - 1.9); KO = mul(TINT['koralle'], 0.78)
            for i in range(sg):
                a, b = lerp(-1.15, 0.95, i / sg), lerp(-1.15, 0.95, (i + 1) / sg); oa, ob = ro - 0.45 * h('go', i) * (1 if 0 < i else 1.6), ro - 0.45 * h('go', i + 1); m = (a + b) / 2; N = (math.sin(m), 0, math.cos(m)); R0 = 1.72
                k.f('koralle', [q(a, R0, 0.14), q(b, R0, 0.14), q(b, ob, 0.12), q(a, oa, 0.12)], None, KO, (0, 1, 0)); k.f('koralle', [q(a, R0, -0.14), q(b, R0, -0.14), q(b, ob, -0.12), q(a, oa, -0.12)], None, mul(KO, 0.7), (0, -1, 0)); k.f('koralle', [q(a, oa, -0.12), q(b, ob, -0.12), q(b, ob, 0.12), q(a, oa, 0.12)], None, KO, N); k.f('koralle', [q(a, R0, -0.14), q(b, R0, -0.14), q(b, R0, 0.14), q(a, R0, 0.14)], None, KO, (-N[0], 0, -N[2])) if k.L < 2 else None
            for t, s in ((-1.15, -1), (0.95, 1)): o_ = ro - 0.45 * h('go', 0 if s < 0 else sg) * (1.6 if s < 0 else 1) if s < 0 else ro - 0.45 * h('go', sg); k.f('koralle', [q(t, 1.72, -0.14), q(t, o_, -0.12), q(t, o_, 0.12), q(t, 1.72, 0.14)], None, KO, (s * math.cos(t), 0, -s * math.sin(t)))
            if k.L < 2:
                for t in ((-0.95, -0.5, -0.05, 0.4, 0.78) if k.L == 0 else (-0.6, 0.3)): k.box('koralle', *(lambda c_: (c_[0], c_[1], c_[2]))(q(t, 2.25, -0.32)), 0.26, 0.36, 0.5, 0.0, KO, '+y') if False else None
                pt = [q(t, 2.72 + 0.12 * h('gl', t), 0.12) for t in ((-0.9, -0.62, -0.34, -0.06, 0.2, 0.42) if k.L == 0 else (-0.9, -0.3, 0.3))]
                for i, p in enumerate(pt): tp = (p[0] + 0.12 * hs('gx', i), p[1] + 1.02, p[2] + 0.22 * h('gz', i)); k.beam('tuch', p, tp, 0.05, 0.05, 0, IRON, '-y'); (k.beam('tuch', tp, (pt[i + 1][0] + 0.12 * hs('gx', i + 1), pt[i + 1][1] + 1.02, pt[i + 1][2] + 0.22 * h('gz', i + 1)), 0.06, 0.045, 0, IRON, '-y +y') if i < len(pt) - 1 else k.beam('tuch', tp, (tp[0] + 0.6, tp[1] - 0.55, tp[2] + 0.05), 0.05, 0.04, 0, IRON))
    for i in range((5, 3, 0)[k.L]):
        a = ag - 0.95 + 1.75 * i / ((4, 2, 1)[k.L]); y = 18.35; k.beam('koralle', (math.sin(a) * (r(y) - 0.15), y - 0.35, math.cos(a) * (r(y) - 0.15)), (math.sin(a) * 2.85, y + 0.08, math.cos(a) * 2.85), 0.26, 0.34, 0, mul(TINT['koralle'], 0.78))
    # Schutt am Fuß der Bruchseite, abgestürzte Kupferhaube, Galeriestück
    c, s_ = math.sin(A0), math.cos(A0); pts = []
    for i in range(26 if k.L == 0 else 12): a = A0 + 0.75 * hs('sa', i); d = 3.9 + 1.7 * h('sd', i); pts.append((math.sin(a) * d, math.cos(a) * d, lerp(1.35, 0.55, (d - 3.9) / 1.7) * (0.75 + 0.5 * h('se', i))))
    schutt(k, [p for p in pts if not (abs(p[0]) < 1.4 and p[1] > 3.5)], 'lr', 'stein', 0.45, 1.05, ST)
    m = (9, 6, 0)[k.L]
    for i in range(m):                                      # Haufen direkt an der Wand
        a = A0 + 0.5 * hs('ha', i); d = 3.7 + 0.35 * h('hd', i)
        with k.at(math.sin(a) * d, 0.55 + 0.75 * h('hh', i), math.cos(a) * d, ry=h('hr', i) * 3, rx=0.5 * hs('hx', i), rz=0.4 * hs('hz', i)): k.box('stein', 0, 0, 0, 1.0, 0.7, 0.8, 0.06, mul(ST, 1 + 0.18 * hs('hc', i)), '', 0.08, key=('hb', i))
    with k.at(4.05, 0.42, 4.35, rx=0.55, rz=-0.75, ry=0.4):
        dome = [(1.40, -0.25), (1.62, -0.24), (1.66, -0.12), (1.50, -0.02), (1.38, 0.28), (1.12, 0.64), (0.76, 0.88), (0.40, 1.0), (0.28, 1.04), (0.28, 1.18), (0.34, 1.24), (0.12, 1.32), (0.18, 1.42), (0.05, 1.56), (0, 1.75)]; dg = (14, 8, 6)[k.L]; k.lathe('tuch', dome if k.L < 2 else [dome[0], dome[2], dome[5], dome[7], (0, 1.2)], dg, tint=mul(COPPER, 0.8), hard=34); k.lathe('tuch', [(1.40, -0.25), (1.25, 0.25), (0.9, 0.6), (0, 0.8)][::-1], dg, tint=mul(COPPER, 0.25)) if k.L < 2 else None
        if k.L == 0: [k.beam('tuch', (math.sin(q) * 1.36, -0.2, math.cos(q) * 1.36), (math.sin(q) * 1.40 + 0.2 * hs('kx', i), -0.9 - 0.5 * h('ky', i), math.cos(q) * 1.40), 0.06, 0.06, 0, mul(IRON, 1.6)) for i, q in enumerate((0.4, 1.3, 2.2, 3.4, 4.6, 5.5))]
    k.ccirc(3.95, 0, 0, 5.2); k.ccirc(1.35, 3.95, 4.25, 1.3); k.ccirc(1.0, 5.0, 2.6, 0.8); k.floor(0, 4.2, 1.15, 0.5, 0, 0.55, 0.05); k.anchor('spitze', round(math.sin(ag) * 2.0, 2), 20.0, round(math.cos(ag) * 2.0, 2))


W2 = dict(welle=2)
MODELS = {
    'ruine_bogenreihe': dict(fn=ruine_bogenreihe, big=False, view=(0.5, 0.18), view2=(2.7, 0.3), shots=[((3, 1.9, 9), (-2, 3.8, 0), 60)], **W2),
    'ruine_tempel': dict(fn=ruine_tempel, big=True, view=(0.5, 0.28), view2=(2.7, 0.4), shots=[((4, 2.4, 12), (0, 3.2, 0), 52)], **W2),
    'krypta': dict(fn=krypta, big=False, view=(0.45, 0.32), view2=(2.6, 0.4), shots=[((0.8, 3.0, 8.8), (0, 1.6, 0), 52)], **W2),
    'leuchtturm_ruine': dict(fn=leuchtturm_ruine, big=True, view=(0.95, 0.14), view2=(3.6, 0.4), shots=[((8, 2.2, 11), (1, 3.2, 1), 52), ((9, 17, 12), (0, 12, 0), 42)], **W2),
}
