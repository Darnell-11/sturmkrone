# Insel-Kit 6.0 – BAU, Welle 7: Kaiser-Zitadellen. Hochburg mit Ecktürmen und Turmhelmen, Kuppelresidenz, fünfstöckiger Burgturm des Ostens samt Mauer, Eckturm und Torburg
from kitlib import *
from parts import *
from hausbau import *
import bau_welle5 as w5
from bau_welle5 import Schwung, dach, giebel, schiebe, geschoss, gelaender, RY, PAPIER
from bau_ost import farben, gitter, schalung, papierlaterne, firstziegel, HOLZ, NACHT, WEISS, INDIGO

ST, KO = TINT['stein'], TINT['koralle']
SCHIEFER = (0.200, 0.235, 0.300)
LACKSCHWARZ = (0.075, 0.062, 0.058)
BURG = dict(ROT=(0.105, 0.075, 0.058), SPAR=(0.15, 0.10, 0.075), UNTER=(0.42, 0.36, 0.29), KALK=(0.82, 0.79, 0.72), DUNKEL=LACKSCHWARZ, GOLD=(0.80, 0.56, 0.20))
GOLDEN = (0.80, 0.56, 0.20)
BLOCK = (0.46, 0.45, 0.42)          # behauene Blöcke der Ostburgen: glatter Bruch, von Stein zu Stein anders


def knauf(k, x, y, z, s=1.0, tint=GOLDEN):
    """vergoldete Turmspitze"""
    k.lathe('tuch', [(0.05 * s, y - 0.3 * s), (0.10 * s, y), (0.26 * s, y + 0.22 * s), (0.10 * s, y + 0.46 * s), (0.05 * s, y + 0.7 * s), (0.0, y + 1.9 * s)] if k.L == 0 else [(0.18 * s, y), (0.0, y + 1.9 * s)], (8, 5, 3)[k.L], x, z, tint=tint, hard=60)


def helm(k, cx, cz, r, y0, y1, seg, tint=SCHIEFER, gold=1.0, bauch=0.0):
    """Turmhelm: gestaffelte Schieferlagen, leicht geschweift, Traufe mit Untersicht"""
    n = (max(4, int((y1 - y0) / 1.5)), 2, 1)[k.L]; R = lambda t: r * ((1 - t) ** (1.0 + 0.22) if bauch == 0 else (1 - t ** bauch) ** (1 / 1.6)) + 0.02
    prof = [(r - 0.35, y0 + 0.02), (r + 0.02, y0 - 0.10)]
    for i in range(n):
        a, b = i / n, (i + 1) / n; ya, yb = lerp(y0, y1, a), lerp(y0, y1, b)
        if k.L == 0: prof += [(R(a) + 0.06, ya), (max(0.03, R(b) + 0.01), yb)]
        else: prof += [(R(a) + 0.03, ya)] if i == 0 else [(R(a), ya)]
    if k.L: prof.append((0.03, y1))
    k.lathe('schiefer', prof, seg, cx, cz, tint=tint, hard=25, cap0=False); knauf(k, cx, y1 - 0.05, cz, gold)


def rund(k, cx, cz, r, y0, y1, seg, tag, slits=(), konsole=0.0, tint=None, zinnen=False):
    """runder Turmschaft mit Schlitzfenstern, Gurt und Kranzgesims; konsole = Länge der Auskragung unter y0"""
    c = tint or ST; S = Cyl(r, r, cx, cz); H = PI * r
    if konsole: k.lathe('koralle', [(0.06, y0 - konsole), (r * 0.42, y0 - konsole * 0.62), (r * 0.72, y0 - konsole * 0.3), (r * 0.78, y0 - konsole * 0.24), (r + 0.05, y0 - 0.02), (r + 0.05, y0 + 0.16), (r, y0 + 0.2)] if k.L == 0 else [(0.06, y0 - konsole), (r, y0)], seg, cx, cz, hard=30)
    ops = [dict(kind='arch' if k.L == 0 else 'rect', n=4, u=math.remainder(a, 2 * PI) * r, v=v, w=0.5, h=1.5, depth=0.3, pane='licht' if h(tag, 'sl', i) < 0.7 else 'glas') for i, (a, v) in enumerate(slits)] if k.L < 2 else []
    k.wall('stein', S, [(-H, y0), (H, y0), (H, y1), (-H, y1)], ops, (), [H * (2 * i / seg - 1) for i in range(1, seg)], c)
    if k.L == 0:
        for o in ops:
            with k.on(S, o['u'], o['v']): k.ashlar('koralle', 0, o['h'] + 0.12, 0.86, 0.22, 0.09, 0, None, -0.04, sides='tb'); k.ashlar('koralle', 0, -0.09, 0.80, 0.18, 0.12, 0, None, -0.04, sides='tb')
    if k.L < 2: k.lathe('koralle', [(r - 0.02, y1 - 0.55), (r + 0.10, y1 - 0.42), (r + 0.10, y1 - 0.26), (r + 0.26, y1 - 0.05), (r + 0.26, y1 + 0.12), (r - 0.1, y1 + 0.16)] if k.L == 0 else [(r, y1 - 0.5), (r + 0.24, y1 - 0.05), (r - 0.1, y1 + 0.14)], seg, cx, cz, hard=30)


def gurt(k, path, y, w=0.16, hh=0.34, closed=True):
    k.mould('koralle', path, [(0, y - hh * 0.5), (w * 0.5, y - hh * 0.35), (w, y - 0.02), (w, y + hh * 0.3), (0, y + hh * 0.55)] if k.L == 0 else [(0, y - hh * 0.5), (w, y), (0, y + hh * 0.5)], closed)


def lisene(k, S, u, v0, v1, w=1.1, out=0.5, stufen=2):
    """abgetreppter Strebepfeiler vor der Wand"""
    n = stufen if k.L < 2 else 1
    for i in range(n):
        a, b = lerp(v0, v1, i / n), lerp(v0, v1, (i + 1) / n); o = out * (1 - 0.42 * i / max(1, n - 1)) if n > 1 else out * 0.8
        with k.on(S, u, 0):
            k.ashlar('stein', 0, (a + b) / 2, w - 0.12 * i, b - a, o, 0.05, mul(ST, 1.04 + 0.05 * hs('ls', u, i)), -0.05, sides='lr')
            if k.L < 2: k.f('koralle', [(-w / 2 + 0.06 * i - 0.04, b, o + 0.05), (w / 2 - 0.06 * i + 0.04, b, o + 0.05), (w / 2 - 0.06 * i + 0.04, b + 0.42, 0.0), (-w / 2 + 0.06 * i - 0.04, b + 0.42, 0.0)], None, None, (0, 1, 1)); k.f('koralle', [(-w / 2 + 0.06 * i - 0.04, b - 0.14, o + 0.05), (w / 2 - 0.06 * i + 0.04, b - 0.14, o + 0.05), (w / 2 - 0.06 * i + 0.04, b, o + 0.05), (-w / 2 + 0.06 * i - 0.04, b, o + 0.05)], None, None, (0, 0, 1))


# ================================================================ Hochburg: Saalbau mit runden Ecktürmen, darüber der Bergfried mit vier Erkertürmen, Steildach und Laterne (≈ 50 m)
def zitadelle600(k):
    k.flush1 = 1.4; k.aoR = 4.0; k.moss = 0.08; WX, WB, WF = 14.6, -7.0, 5.4; D = 7.0; DZ = -0.6; YW, YD = 12.2, 27.0; lit = lambda *a: h('zi', *a) < 0.66
    base = rect(-WX, WX, WB, WF); dj = rect(-D, D, DZ - D, DZ + D + 1.4); zf = DZ + D + 1.4
    # ---- Fuß: Anzug aus großen Quadern
    k.mould('stein', base, [(0.62, -2.5), (0.42, 0.0), (0.02, 2.6)], True, mul(ST, 0.92)); zb = DZ - D; k.mould('stein', [(2.05, zf), (D, zf), (D, zb), (-D, zb), (-D, zf), (-2.05, zf)], [(0.66, -2.5), (0.46, 0.0), (0.02, 3.0)], False, mul(ST, 0.92))
    k.box('koralle', 0, -0.94, zf + 0.45, 6.6, 3.12, 1.0, 0, mul(KO, 0.95), '-y -z')      # Podest vor dem Tor
    win = lambda u, v, w, hh, kind, *q: dict(n=4, kind=kind, u=u, v=v, w=w, h=hh, depth=0.36, pane='licht' if lit(u, v, *q) else 'glas')
    # ---- Saalbau
    LW = 2 * WX; opsF = [win(u, v, 1.25, hh, 'arch', 0) for u in (3.4, 6.0) for v, hh in ((3.2, 2.7), (7.8, 2.6))] + [win(LW - u, v, 1.25, hh, 'arch', 1) for u in (3.4, 6.0) for v, hh in ((3.2, 2.7), (7.8, 2.6))]
    opsS = [win(u, v, 1.15, 2.5, 'arch', 2) for u in (4.4, 8.0) for v in (3.2, 7.8)]; opsB = [win(u, 7.8, 1.2, 2.5, 'arch', 3) for u in (3.6, 7.0, LW - 7.0, LW - 3.6)] + [win(u, 3.2, 1.2, 2.3, 'arch', 4) for u in (3.6, LW - 3.6)]
    ops = {0: opsF, 1: opsS, 2: opsB, 3: opsS} if k.L < 2 else {0: opsF, 1: opsS, 3: opsS}
    Ss = band_walls(k, 'stein', base, 0.0, YW, 0, (2.62, 6.9) if k.L == 0 else (), None, ops)
    for i, S in enumerate(Ss):
        if k.L == 2: break
        for j, o in enumerate(ops[i]): window_dec(k, S, o, tag=f'zw{i}{j}', plain=True, bw=0.2, keyst=k.L == 0, hood=False, frame=(0.20, 0.20, 0.21))
    gurt(k, base, 6.7); gurt(k, base, YW - 0.25, 0.42, 0.7)
    for i, S in enumerate(Ss):
        if k.L == 0:
            m = int(S.L / 1.5)
            for j in range(m):
                with k.on(S, S.L * (j + 0.5) / m, YW - 0.72): k.box('koralle', 0, 0, 0.17, 0.34, 0.46, 0.38, 0, None, '-z +y')
        for u in ((2.0, 4.7, 7.3, LW - 7.3, LW - 4.7, LW - 2.0) if i in (0, 2) else (2.6, 6.2, S.L - 2.4)):
            if k.L < 2 or i != 2: lisene(k, S, u, 0.0, 6.2, 0.95, 0.75, 2)
    # Dach des Saalbaus: Schieferwalm hinter den Zinnen
    k.f('stein', [(-WX, YW + 0.1, WF), (WX, YW + 0.1, WF), (WX, YW + 0.1, WB), (-WX, YW + 0.1, WB)], None, mul(ST, 0.8), (0, 1, 0))
    y = YW + 0.08
    for i in range(4):
        a, b = base[i], base[(i + 1) % 4]; L = math.hypot(b[0] - a[0], b[1] - a[1])
        inn = lambda p, o: (p[0] + (-math.copysign(o, p[0])), p[1] + (-math.copysign(o, p[1] - (WB + WF) / 2)))
        A, B = inn(a, 0.32), inn(b, 0.32); k.box('stein', (A[0] + B[0]) / 2, y + 0.45, (A[1] + B[1]) / 2, abs(B[0] - A[0]) + 0.6 if i % 2 == 0 else 0.6, 0.9, 0.6 if i % 2 == 0 else abs(B[1] - A[1]) + 0.6, 0, None, '-y')
        g0, g1 = lerp(0, 1, 2.6 / L), 1 - 2.6 / L; P = lambda t: (lerp(A[0], B[0], t), y + 0.9, lerp(A[1], B[1], t)); merlons(k, P(g0), P(g1), 1.25, 0.85, 0.95, 0.6, cap='koralle' if k.L == 0 else None, tag=f'zm{i}')
    ye = YW + 0.7
    for s in (-1, 1): poly_dach(k, 'schiefer', rect(*sorted((s * (D - 0.4), s * (WX - 1.6))), WB + 1.5, WF - 1.5), ye, (s * 9.0, ye + 4.3, (WB + WF) / 2), (s * 11.2, ye + 4.3, (WB + WF) / 2), (5, 2, 1)[k.L], 1.05, f'zd{s}', SCHIEFER, ('holz', DARK), 0.05, 0.10, 0.12, 0.7, 0.5 if k.L == 0 else 0)
    # runde Ecktürme
    seg = (14, 9, 6)[k.L]
    for i, (sx, sz) in enumerate(((-1, 1), (1, 1), (1, -1), (-1, -1))):
        cx, cz = sx * (WX - 0.2), WF - 0.2 if sz > 0 else WB + 0.2; k.lathe('stein', [(3.35, -2.5), (3.15, 0.0), (2.62, 2.8)], seg, cx, cz, tint=mul(ST, 0.92)); a0 = math.atan2(sx, sz)
        rund(k, cx, cz, 2.6, 2.7, 16.6, seg, f'ze{i}', ((a0, 5.0), (a0 - 0.7, 9.4), (a0 + 0.7, 9.4), (a0, 13.2))); k.L < 2 and k.lathe('koralle', [(2.58, 8.0), (2.72, 8.1), (2.72, 8.3), (2.58, 8.4)], seg, cx, cz, hard=30)
        helm(k, cx, cz, 3.1, 16.65, 24.6, seg, SCHIEFER, 1.1); k.ccirc(2.95, cx, cz, 17)
    # ---- Bergfried
    LD = 2 * D; LS = LD + 1.4
    port = dict(kind='arch', u=D, v=0.62, w=3.1, h=4.9, depth=0.8, n=8, pane='holz', ptint=(0.12, 0.075, 0.05)); rose = dict(kind='round', u=D, v=8.3, w=3.6, h=3.6, depth=0.5, n=14, pane='licht')
    dF = [port, rose] + [win(D + s * 4.2, v, 1.3, hh, 'arch', 5) for s in (-1, 1) for v, hh in ((4.0, 2.8), (8.6, 2.8))] + [win(D + s, 14.6, 1.35, 4.6, 'arch', 6) for s in (-3.4, 0, 3.4)] + [win(D + s, 21.6, 1.1, 2.4, 'arch', 7) for s in (-3.6, -1.2, 1.2, 3.6)]
    dS = [win(LS / 2 + s, 14.6, 1.3, 4.6, 'arch', 8) for s in (-3.4, 0, 3.4)] + [win(LS / 2 + s, 21.6, 1.1, 2.4, 'arch', 9) for s in (-3.4, 0, 3.4)]
    dB = [win(D + s, 14.6, 1.3, 4.2, 'arch', 10) for s in (-3.2, 3.2)] + [win(D + s, 21.6, 1.1, 2.4, 'arch', 11) for s in (-3.2, 0, 3.2)]
    dops = {0: dF, 1: dS, 2: dB, 3: dS}
    Ds = band_walls(k, 'stein', dj, 0.0, YD, 0, (3.0, 13.4, 20.6) if k.L == 0 else (), None, dops)
    for i, S in enumerate(Ds):
        for j, o in enumerate(dops[i]):
            if k.L == 2 or o['pane'] == 'holz' or (k.L == 1 and i == 2): continue
            window_dec(k, S, o, tag=f'dw{i}{j}', plain=True, bw=0.24, bars=(1, 3) if o['h'] > 4 else (1, 1), keyst=k.L == 0, frame=(0.20, 0.20, 0.21), sill=o['kind'] != 'round')
    if k.L < 2: door_dec(k, Ds[0], port, tint=(0.17, 0.105, 0.065), bw=0.42, tag='zp', step=False, plain=k.L > 0)
    if k.L == 0:                                                 # Maßwerk der Rose
        with k.on(Ds[0], D, 10.1):
            for i in range(12): a = 2 * PI * i / 12; k.beam('koralle', (math.cos(a) * 0.5, math.sin(a) * 0.5, -0.42), (math.cos(a) * 1.75, math.sin(a) * 1.75, -0.42), 0.09, 0.12, 0, None, '-y +y -z')
            for i in range(12): a, b = 2 * PI * i / 12, 2 * PI * (i + 1) / 12; [k.beam('koralle', (math.cos(a) * q, math.sin(a) * q, -0.42), (math.cos(b) * q, math.sin(b) * q, -0.42), 0.10, 0.12, 0, None, '-y +y -z') for q in (0.5, 1.2)]
    for y in (13.2, 20.4): gurt(k, dj, y, 0.2, 0.4)
    for i, S in enumerate(Ds):
        for u in ((1.55, S.L - 1.55) if i != 0 else (2.55, S.L - 2.55)):
            if k.L < 2: lisene(k, S, u, 0.0 if i == 0 else 12.6, 19.6, 0.9, 0.62, 3 if i == 0 else 2)
    # Wehrkranz auf Konsolen, Zinnen
    out = [(x + math.copysign(0.55, x), z + math.copysign(0.55, z - DZ)) for x, z in dj]
    if k.L < 2:
        for i in range(4):
            a, b = out[i], out[(i + 1) % 4]; S = wallseg(*a, *b); m = int(S.L / (1.05 if k.L == 0 else 2.1))
            for j in range(m):
                with k.on(S, S.L * (j + 0.5) / m, YD - 0.95): k.box('koralle', 0, 0.12, -0.26, 0.40, 0.9, 0.62, 0, None, '-z +y'); k.L == 0 and k.box('koralle', 0, -0.52, -0.42, 0.34, 0.5, 0.32, 0, None, '-z +y')
    k.mould('stein', out, [(-0.6, YD - 0.45), (0, YD - 0.42), (0, YD + 1.2)] if k.L < 2 else [(-0.6, YD - 1.2), (0, YD - 0.4), (0, YD + 1.2)]); k.mould('koralle', out, [(0, YD + 1.12), (0.12, YD + 1.18), (0.12, YD + 1.32), (-0.62, YD + 1.36), (-0.62, YD)] if k.L == 0 else [(0, YD + 1.12), (0.1, YD + 1.3), (-0.62, YD + 1.34), (-0.62, YD)])
    k.f('stein', [(x, YD + 0.02, z) for x, z in out], None, mul(ST, 0.8), (0, 1, 0))
    for i in range(4):
        a, b = out[i], out[(i + 1) % 4]; L = math.hypot(b[0] - a[0], b[1] - a[1]); c = lambda p: (p[0] - math.copysign(0.30, p[0]), YD + 1.32, p[1] - math.copysign(0.30, p[1] - DZ)); A, B = Vector(c(a)), Vector(c(b)); t = 2.5 / L; merlons(k, A.lerp(B, t), A.lerp(B, 1 - t), 1.2, 0.85, 1.0, 0.58, cap='koralle' if k.L == 0 else None, tag=f'dm{i}')
    # Erkertürme an den Ecken, Helme bis 42 m
    for i, (x, z) in enumerate(dj):
        sx, sz = math.copysign(1, x), math.copysign(1, z - DZ); a0 = math.atan2(sx, sz); cx, cz = x + sx * 0.25, z + sz * 0.25
        rund(k, cx, cz, 1.95, 21.4, 32.4, seg, f'de{i}', ((a0, 24.0), (a0 - 0.75, 28.6), (a0 + 0.75, 28.6), (a0 + PI, 29.6)), 4.2); helm(k, cx, cz, 2.4, 32.45, 41.6, seg, SCHIEFER, 1.1)
    # Steildach mit Gauben, achteckige Laterne, Spitzhelm
    e = 0.5; rf = rect(-D + e, D - e, DZ - D + e, zf - e); ys = YD + 0.35; zm = DZ + 0.7; yr = ys + 11.0
    poly_dach(k, 'schiefer', rf, ys, (-1.7, yr, zm), (1.7, yr, zm), (10, 3, 1)[k.L], 1.05, 'zh', SCHIEFER, ('holz', DARK), 0.05, 0.12, 0.15, 0.8, 0)
    if k.L < 2:
        for s in (-1, 1):
            with k.at(0, 0, zm, ry=0 if s > 0 else PI):
                for x in (-2.3, 2.3) if k.L == 0 else (0,): gaube(k, x, 5.35, ys + 1.5, 1.3, 1.7, 1.5, 3.2, 'schiefer', wall=(0.72, 0.68, 0.60), tint=SCHIEFER, key=f'zg{s}{x}', timber=(0.20, 0.19, 0.19))
    k.lathe('koralle', [(2.0, yr - 0.9), (2.0, yr + 0.25), (1.6, yr + 0.45)], 8, 0, zm, hard=20, flat=True)
    if k.L < 2:
        for i in range(8): a = 2 * PI * (i + 0.5) / 8; k.lathe('koralle', [(0.20, yr + 0.4), (0.15, yr + 0.7), (0.15, yr + 3.3), (0.24, yr + 3.6)], (6, 4)[k.L], math.sin(a) * 1.32, zm + math.cos(a) * 1.32, hard=40)
        k.lathe('licht', [(0.85, yr + 0.45), (0.85, yr + 3.6)], 8, 0, zm, tint=(0.95, 0.72, 0.42), flat=True)
    else: k.lathe('licht', [(1.35, yr + 0.4), (1.35, yr + 3.6)], 6, 0, zm, tint=(0.60, 0.48, 0.34))
    k.lathe('koralle', [(1.45, yr + 3.55), (1.80, yr + 3.7), (1.80, yr + 3.95), (1.5, yr + 4.0)], 8, 0, zm, hard=20, flat=True); helm(k, 0, zm, 1.85, yr + 4.0, yr + 11.4, 8, SCHIEFER, 1.5); k.lamp(0, yr + 2.0, zm)
    # Freitreppe, Wappen, Laternen
    steps(k, 'koralle', 0, zf + 2.55, 6.6, 4, 0.155, 0.42, tint=mul(KO, 0.95))
    for s in (-1, 1):
        k.box('koralle', s * 3.75, -0.3, zf + 1.35, 0.9, 2.9, 2.6, 0.05 if k.L == 0 else 0, None, '-y -z'); k.box('koralle', s * 3.75, 1.22, zf + 1.35, 1.06, 0.18, 2.74, 0.04 if k.L == 0 else 0, None, '-z'); k.cbox(1.0, 2.7, s * 3.75, zf + 1.35, 0, 1.3, True)
        with k.at(s * 3.75, 0, zf + 2.1):
            if k.L < 2: k.lathe('tuch', [(0.18, 1.30), (0.18, 1.42), (0.07, 1.5), (0.05, 2.9), (0.09, 3.0)], (7, 4)[k.L], tint=IRON, hard=40)
            lantern(k, 0, 3.55, 0, 1.3)
    if k.L < 2:
        with k.at(0, 6.1, zf + 0.06): crest(k, 1.9, 2.1) if k.L == 0 else k.box('koralle', 0, 1.0, 0, 1.8, 2.0, 0.16, 0, None, '-z')
    k.cbox(2 * WX + 0.6, WF - WB + 0.6, 0, (WF + WB) / 2, 0, YW); k.cbox(2 * D + 1.0, LS + 1.0, 0, (DZ - D + zf) / 2, 0, YD); k.floor(0, zf + 0.45, 3.2, 0.50, 0, 0.62); k.floor(0, zf + 1.75, 3.2, 0.80, 0, 0.62, 0.0)
    k.anchor('flagge', 0, round(yr + 13.6, 2), round(zm, 2)); k.anchor('tuer', 0, 0.62, zf)


# ================================================================ Kuppelresidenz: Palastblock mit Säulenportikus, Tambour und Kuppel, vier Glockentürme (≈ 43 m)
def kuppel(k, cx, cz, r, y0, hh, seg, rippen, tint, stufen=(9, 4, 2)):
    n = stufen[k.L]; P = [(math.cos(PI / 2 * i / n) ** 0.92 * r if i < n else 0.02, y0 + math.sin(PI / 2 * i / n) * hh) for i in range(n + 1)]
    k.lathe('schiefer', P, seg, cx, cz, tint=tint, hard=60)
    if k.L < 2 and rippen:
        for j in range(rippen):
            a = 2 * PI * (j + 0.5) / rippen; k.tube('tuch', [(cx + math.sin(a) * (q[0] + 0.03), q[1], cz + math.cos(a) * (q[0] + 0.03)) for q in P[:-1]] + [(cx + math.sin(a) * 0.3, P[-1][1] - 0.02, cz + math.cos(a) * 0.3)], 0.09 * r / 6 + 0.03, (5, 3)[k.L], GOLDEN, False)


def saeule(k, x, z, y0, y1, r=0.42):
    k.box('koralle', x, y0 + 0.16, z, r * 2.7, 0.32, r * 2.7, 0, None, '-y'); s = (12, 7, 4)[k.L]
    k.lathe('koralle', [(r * 1.25, y0 + 0.32), (r * 1.25, y0 + 0.5), (r, y0 + 0.62), (r * 1.02, lerp(y0, y1, 0.35)), (r * 0.86, y1 - 0.75), (r * 1.0, y1 - 0.66), (r * 0.9, y1 - 0.58), (r * 1.3, y1 - 0.26)] if k.L == 0 else [(r, y0 + 0.3), (r * 0.88, y1 - 0.3)], s, x, z, hard=35)
    k.box('koralle', x, y1 - 0.13, z, r * 2.8, 0.26, r * 2.8, 0, None, '+y'); k.ccirc(r * 1.2, x, z, y1)


def domfeste(k):
    k.flush1 = 1.4; k.aoR = 4.0; WALL = (0.80, 0.73, 0.60); X, ZB, ZF = 14.2, -7.4, 4.6; Y0, Y1, Y2 = 1.0, 6.9, 12.0; lit = lambda *a: h('df', *a) < 0.66; DOM = (0.30, 0.40, 0.42)
    path = rect(-X, X, ZB, ZF); L = 2 * X; k.mould('stein', path, [(0.24, -2.5), (0.24, 0.8), (0.03, Y0)], True, mul(ST, 0.95))
    win = lambda u, v, w, hh, kind, *q: dict(n=4, kind=kind, u=u, v=v, w=w, h=hh, depth=0.3, pane='licht' if lit(u, v, *q) else 'glas')
    ux = [2.55, 5.15, 7.75, L - 7.75, L - 5.15, L - 2.55]; uz = [3.0, 6.0, 9.0]
    F = [win(u, Y0 + 0.9, 1.3, 3.5, 'arch', 0) for u in ux] + [win(u, Y1 + 0.8, 1.25, 2.6, 'rect', 1) for u in ux + [L / 2 - 2.6, L / 2, L / 2 + 2.6]] + [dict(kind='arch', n=6, u=L / 2, v=Y0, w=2.4, h=4.4, depth=0.5, pane='holz', ptint=(0.10, 0.16, 0.16))] + [win(L / 2 + s * 3.4, Y0 + 0.6, 1.2, 3.2, 'arch', 2) for s in (-1, 1)]
    Sd = [win(u, Y0 + 0.9, 1.25, 3.4, 'arch', 3) for u in uz] + [win(u, Y1 + 0.8, 1.2, 2.6, 'rect', 4) for u in uz]; B = [win(L * (i + 0.5) / 7, v, 1.2, hh, kd, 5) for i in range(7) for v, hh, kd in ((Y0 + 0.9, 3.2, 'arch'), (Y1 + 0.8, 2.6, 'rect'))]
    ops = {0: F, 1: Sd, 2: B, 3: Sd}; Ss = band_walls(k, 'putz', path, Y0, Y2, 0, (), WALL, ops)
    for i, S in enumerate(Ss):
        if k.L == 2: break
        for j, o in enumerate(ops[i]):
            if o['pane'] == 'holz': door_dec(k, S, o, tint=(0.12, 0.20, 0.20), bw=0.32, straps=False, step=False, plain=True, tag='dd'); continue
            if k.L == 0 or i != 2: window_dec(k, S, o, tag=f'dw{i}{j}', plain=True, bw=0.2, hood=o['v'] > Y1 and k.L == 0, keyst=k.L == 0 and i == 0, sill=o['v'] > Y1)
        cs = [1.0, 3.85, 6.45, L - 6.45, L - 3.85, L - 1.0] if i == 0 else [S.L * j / (4 if i % 2 else 7) for j in range(1, 4 if i % 2 else 7)] + [0.75, S.L - 0.75]
        for u in cs:                                             # Kolossalpilaster
            with k.on(S, u, 0): k.ashlar('koralle', 0, (Y0 + Y2) / 2 - 0.2, 0.86, Y2 - Y0 - 0.5, 0.20, 0.0, None, -0.03, sides='lr'); k.L == 0 and [k.ashlar('koralle', 0, y, 1.12, hh, 0.32, 0.03, None, -0.03) for y, hh in ((Y0 + 0.35, 0.7), (Y2 - 0.75, 0.55))]
    gurt(k, path, Y1, 0.18, 0.36)
    KR = [(0, Y2 - 0.45), (0.14, Y2 - 0.36), (0.14, Y2 - 0.10), (0.50, Y2 + 0.10), (0.66, Y2 + 0.18), (0.66, Y2 + 0.40), (0.78, Y2 + 0.52), (-0.6, Y2 + 0.56)]; k.mould('koralle', path, KR if k.L == 0 else [KR[0], KR[5], KR[7]])
    k.f('koralle', [(x - math.copysign(0.4, x), Y2 + 0.55, z - math.copysign(0.4, z - (ZB + ZF) / 2)) for x, z in path], None, mul(KO, 0.8), (0, 1, 0))
    for a, b in (((-X + 2.6, ZF), (-5.6, ZF)), ((5.6, ZF), (X - 2.6, ZF)), ((X, ZF - 2.6), (X, ZB + 2.6)), ((X - 2.6, ZB), (-X + 2.6, ZB)), ((-X, ZB + 2.6), (-X, ZF - 2.6))): balustrade(k, (a[0], Y2 + 0.55, a[1]), (b[0], Y2 + 0.55, b[1]), 1.05, step=(0.8, 1.8, 9)[k.L]) if k.L < 2 else None
    # ---- Portikus: sechs Säulen, Gebälk, Dreiecksgiebel mit Wappen
    ZP = ZF + 3.3; HW = 5.5; k.box('koralle', 0, -0.75, (ZF + ZP + 0.7) / 2, 2 * HW + 1.2, 3.5, ZP + 0.7 - ZF, 0.04 if k.L == 0 else 0, None, '-y -z')
    for i in range(6): saeule(k, lerp(-HW + 0.5, HW - 0.5, i / 5), ZP, Y0, Y2 - 1.3, 0.46)
    for s in (-1, 1): k.L < 2 and saeule(k, s * (HW - 0.5), ZF + 0.9, Y0, Y2 - 1.3, 0.42)
    ye = Y2 - 1.3; k.box('koralle', 0, ye + 0.55, (ZF + ZP + 0.6) / 2, 2 * HW + 0.5, 1.1, ZP + 0.6 - ZF, 0, None, '-z'); zv = ZP + 0.6; yt = ye + 1.1
    G = [(-HW - 0.55, yt), (HW + 0.55, yt), (0, yt + 3.1)]; k.f('putz', [(x, y, zv - 0.25) for x, y in G], None, WALL, (0, 0, 1))
    for s in (-1, 1): k.beam('koralle', (s * (HW + 0.95), yt + 0.06, zv - 0.02), (0, yt + 3.35, zv - 0.02), 0.42, 0.55, 0, None); k.f('schiefer', [(s * (HW + 0.95), yt + 0.1, zv), (0, yt + 3.45, zv), (0, yt + 3.45, ZF - 1.5), (s * (HW + 0.95), yt + 0.1, ZF - 1.5)], None, DOM, (s, 2, 0))
    k.box('koralle', 0, yt + 0.06, zv - 0.02, 2 * HW + 2.0, 0.42, 0.6, 0, None)
    if k.L < 2:
        with k.at(0, yt + 0.55, zv - 0.2): crest(k, 1.7, 1.9) if k.L == 0 else k.box('tuch', 0, 0.9, 0, 1.4, 1.6, 0.2, 0, GOLDEN, '-z')
    if k.L < 2: [k.box('koralle', x, yt + yy, zv - 0.1, 0.8, 0.5, 0.8, 0, None, '-y') for x, yy in ((-HW - 0.8, 0.55), (HW + 0.8, 0.55), (0, 3.75))]; [knauf(k, x, yt + yy, zv - 0.1, 1.0) for x, yy in ((-HW - 0.8, 0.8), (HW + 0.8, 0.8), (0, 4.0))]
    # ---- zweites Geschoss und Tambour
    ZC = -1.5; t2 = ngon(8.6, 8, PI / 8, 0, ZC); YT = 16.4; Ts = band_walls(k, 'putz', t2, Y2 + 0.4, YT, 0, (), WALL, {i: [win(S8 / 2, Y2 + 1.35, 1.3, 1.9, 'rect', 'o', i)] for i, S8 in ((j, 2 * 8.6 * math.sin(PI / 8)) for j in range(8))} if k.L < 2 else None)
    k.mould('koralle', t2, [(0, YT - 0.4), (0.12, YT - 0.32), (0.45, YT + 0.02), (0.45, YT + 0.26), (-1.8, YT + 0.36)] if k.L < 2 else [(0, YT - 0.4), (0.4, YT + 0.2), (-1.8, YT + 0.3)])
    R = 6.6; seg = (32, 16, 10)[k.L]; YK = 25.0; S = Cyl(R, R, 0, ZC); H = PI * R; n = 16
    to = [dict(kind='arch', n=5, u=(2 * i / n - 1 + 1 / n) * H, v=YT + 1.5, w=1.15, h=4.6, depth=0.4, pane='licht' if lit('t', i) else 'glas') for i in range(n)] if k.L < 2 else [dict(kind='rect', u=(2 * i / 5 - 1 + 1 / 5) * H, v=YT + 1.5, w=1.6, h=4.6, depth=0.4, pane='licht') for i in range(5)]
    k.wall('putz', S, [(-H, YT), (H, YT), (H, YK), (-H, YK)], to, (), [H * (2 * i / seg - 1) for i in range(1, seg)], WALL)
    k.lathe('koralle', [(R + 0.32, YT + 0.2), (R + 0.32, YT + 0.95), (R + 0.02, YT + 1.15)], seg, 0, ZC, hard=30)
    for i in range(n if k.L == 0 else 8 if k.L == 1 else 0):     # Säulenkranz des Tambours
        a = 2 * PI * i / (n if k.L == 0 else 8); x, z = math.sin(a) * (R + 0.28), ZC + math.cos(a) * (R + 0.28); k.lathe('koralle', [(0.40, YT + 0.95), (0.32, YT + 1.35), (0.27, YK - 1.25), (0.42, YK - 0.85)] if k.L == 0 else [(0.34, YT + 0.95), (0.3, YK - 0.85)], (8, 5)[min(k.L, 1)], x, z, hard=35)
        if k.L == 0: o = to[i]; W8 = window_dec(k, S, o, tag=f'tw{i}', plain=True, bw=0.14, frame=(0.2, 0.2, 0.2), sill=False, keyst=False, bars=(1, 3))
    k.lathe('koralle', [(R, YK - 0.95), (R + 0.72, YK - 0.80), (R + 0.72, YK - 0.35), (R + 1.0, YK - 0.05), (R + 1.0, YK + 0.18), (R - 0.1, YK + 0.35), (R - 0.1, YK + 1.1), (R - 0.5, YK + 1.15)] if k.L < 2 else [(R, YK - 0.95), (R + 0.95, YK), (R - 0.2, YK + 1.0)], seg, 0, ZC, hard=25)
    kuppel(k, 0, ZC, R - 0.1, YK + 1.0, 8.6, seg, 16 if k.L == 0 else 8, DOM)
    yl = YK + 9.3; k.lathe('koralle', [(1.75, yl - 0.35), (1.75, yl + 0.35), (1.45, yl + 0.45)], (14, 8, 6)[k.L], 0, ZC, hard=25); k.lathe('licht', [(0.85, yl + 0.4), (0.85, yl + 3.0)], 8, 0, ZC, tint=(0.95, 0.74, 0.42), flat=True)
    for i in range(8 if k.L < 2 else 0): a = 2 * PI * i / 8; k.lathe('koralle', [(0.17, yl + 0.4), (0.13, yl + 2.7), (0.2, yl + 2.95)], (6, 4)[k.L], math.sin(a) * 1.2, ZC + math.cos(a) * 1.2, hard=40)
    k.lathe('koralle', [(1.25, yl + 2.9), (1.6, yl + 3.05), (1.6, yl + 3.25), (1.3, yl + 3.3)], (14, 8, 6)[k.L], 0, ZC, hard=25); kuppel(k, 0, ZC, 1.4, yl + 3.25, 1.7, (14, 8, 6)[k.L], 0, GOLDEN, (5, 3, 2)); knauf(k, 0, yl + 4.9, ZC, 1.9); k.lamp(0, yl + 1.7, ZC)
    # ---- vier Glockentürme
    for i, (sx, z) in enumerate(((-1, ZF - 1.5), (1, ZF - 1.5), (1, ZB + 1.5), (-1, ZB + 1.5))):
        x = sx * (X - 1.5); tw = 1.75; tp = [(x - tw, z + tw), (x + tw, z + tw), (x + tw, z - tw), (x - tw, z - tw)]; yb = 18.6
        band_walls(k, 'putz', tp, Y2 + 0.4, yb, 0, (), WALL, {q: [dict(kind='arch', n=5, u=tw, v=Y2 + 2.4, w=1.35, h=3.0, depth=0.5, pane='holz', ptint=(0.03, 0.03, 0.035))] for q in range(4)} if k.L < 2 else None)
        if k.L == 0: [k.quoins(tp[q][0], tp[q][1], *[((lambda a, b: ((b[0] - a[0]) / (2 * tw), (b[1] - a[1]) / (2 * tw)))(tp[q], tp[(q + d) % 4])) for d in (-1, 1)], Y2 + 0.7, yb - 0.6, 0.8, 0.55, 0.36, 0.06, ch=0) for q in range(4)]
        k.mould('koralle', tp, [(0, yb - 0.5), (0.12, yb - 0.42), (0.42, yb - 0.08), (0.42, yb + 0.16), (-1.0, yb + 0.25)] if k.L < 2 else [(0, yb - 0.4), (0.4, yb + 0.1), (-1.0, yb + 0.25)]); s8 = (12, 8, 6)[k.L]
        k.lathe('koralle', [(1.55, yb + 0.1), (1.55, yb + 0.9), (1.7, yb + 1.0), (1.7, yb + 1.15), (1.5, yb + 1.2)] if k.L < 2 else [(1.55, yb), (1.6, yb + 1.15)], s8, x, z, hard=25); kuppel(k, x, z, 1.55, yb + 1.15, 2.5, s8, 0, DOM, (6, 3, 2)); knauf(k, x, yb + 3.5, z, 1.2)
    # Freitreppe, Laternen
    zs = ZP + 0.7; steps(k, 'koralle', 0, zs + 2.45, 2 * HW - 0.6, 6, Y0 / 6, 0.40, tint=mul(KO, 0.95))
    for s in (-1, 1):
        k.box('koralle', s * (HW + 0.25), -0.7, zs + 1.2, 0.8, 3.3, 2.5, 0.05 if k.L == 0 else 0, None, '-y -z'); k.cbox(0.9, 2.5, s * (HW + 0.25), zs + 1.2, 0, 1.0, True)
        with k.at(s * (HW + 0.25), 0, zs + 1.9):
            if k.L < 2: k.lathe('tuch', [(0.18, 0.95), (0.18, 1.1), (0.07, 1.2), (0.05, 2.6), (0.09, 2.7)], (7, 4)[k.L], tint=IRON, hard=40)
            lantern(k, 0, 3.25, 0, 1.3)
    k.cbox(2 * X + 0.4, ZF - ZB + 0.4, 0, (ZF + ZB) / 2, 0, Y2 + 0.5); k.ccirc(7.4, 0, ZC, 26); k.floor(0, (ZF + zs) / 2, HW + 0.6, (zs - ZF) / 2, 0, Y0); k.floor(0, zs + 1.25, HW - 0.3, 1.25, 0, Y0, 0.0)
    k.anchor('flagge', 0, round(yl + 8.2, 2), ZC); k.anchor('tuer', 0, Y0, ZF)


# ================================================================ Burgen des Ostens
def quadermauer(k, P, prof, tag, reihe=0.86, breite=1.35, tint=None, seiten=None):
    """Trockenmauer aus unregelmäßigen Blöcken auf geschweiftem Anzug; prof = [(Ausladung, Höhe)] von unten nach oben über dem Grundriss P"""
    c = tint or mul(ST, 0.80); k.mould('stein', P, prof, True, mul(c, 0.52 if k.L == 0 else 0.92), False)
    if k.L: return
    y0, y1 = 0.0, prof[-1][1]; n = max(2, int(round((y1 - y0) / reihe)))
    def aus(y):
        for (o0, a), (o1, b) in zip(prof, prof[1:]):
            if a <= y <= b: return lerp(o0, o1, (y - a) / (b - a))
        return prof[-1][0]
    m = len(P)
    for s in range(m) if seiten is None else seiten:
        a, b = P[s], P[(s + 1) % m]; L = math.hypot(b[0] - a[0], b[1] - a[1]); d = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); nx, nz = -d[1], d[0]
        for j in range(n):
            ya, yb = lerp(y0, y1, j / n), lerp(y0, y1, (j + 1) / n); oa, ob = aus(ya), aus(yb); la, lb = L + 2 * oa, L + 2 * ob; q = max(2, int(round(la / breite))); e = [0.0] + [(i + 0.5 * (j % 2) + 0.30 * hs(tag, s, j, i)) / q for i in range(1 - j % 2, q)] + [1.0]
            for i in range(len(e) - 1):
                if e[i + 1] - e[i] < 0.02: continue
                g = 0.022; r = 0.05 + 0.055 * h(tag, 'r', s, j, i); w = lambda t, o, y, ll: (a[0] + d[0] * (t * ll - o) + nx * (o + r), y, a[1] + d[1] * (t * ll - o) + nz * (o + r)); u0, u1 = e[i] + (g if i > 0 else -r) / la, e[i + 1] - (g if i < len(e) - 2 else -r) / la; f = 0.05 * hs(tag, 'k', s, j, i)
                k.f('koralle', [w(u0, oa, ya + g, la), w(u1, oa, ya + g + f * 0.5, la), w(u1 - 0.11 / lb * h(tag, i, j), ob, yb - g, lb), w(u0 + 0.11 / lb * h(tag, j, i), ob, yb - g + f * 0.5, lb)], None, mul(BLOCK, 1.0 + 0.30 * hs(tag, 'c', s, j, i)), (nx, 0.25, nz))


def stockwerk(k, W, y0, y1, tag, fenster, schwarz=0.42):
    """Turmgeschoss: unten schwarz gelackte Schalung, oben weißer Putz mit Lattenfenstern"""
    Ss = geschoss(k, W, y0, y1, ((), ()), y1 - 0.55); ym = lerp(y0, y1 - 0.5, schwarz)
    for s, S in enumerate(Ss):
        if k.L == 2: k.f('holz', [S(0, y0, -0.05), S(S.L, y0, -0.05), S(S.L, ym, -0.05), S(0, ym, -0.05)], None, LACKSCHWARZ, S.nrm(0, 0))
        else: schalung(k, S, 0.10, S.L - 0.10, y0 + 0.20, ym, f'{tag}{s}', 0.42)
        for a, w, li in fenster[s % 2]: gitter(k, S, S.L / 2 + a, ym + 0.16, w, max(0.6, (y1 - 0.75) - ym), 0.19 if k.L == 0 else 0.135, li, ())
    return Ss


def zwerchgiebel(k, S, seite, y0, y1, w, tint, a0=0.0, vor=0.55):
    """Ziergiebel auf der Dachfläche: Dreieck mit Ziegeldach, Windbrettern und goldener Rosette"""
    def tiefe(y):
        lo, hi = 0.0, 1.0
        for _ in range(26):
            m = (lo + hi) / 2
            if S.p(seite, 0.0, m).y < y: lo = m
            else: hi = m
        p = S.p(seite, 0.0, lo); return abs(p.z) if seite % 2 == 0 else abs(p.x)
    z0, z1 = tiefe(y0) + 0.0, tiefe(y1); zf = z0 + vor
    with k.at(0, 0, 0, ry=RY[seite]):
        with k.at(a0, 0, 0):
            k.f('putz', [(-w * 0.86, y0 + 0.05, zf - 0.35), (w * 0.86, y0 + 0.05, zf - 0.35), (0, y1 - 0.18, zf - 0.35)], None, BURG['KALK'], (0, 0, 1))
            for s in (-1, 1):
                A, B, C, D = (s * w, y0, zf), (s * w, y0, z0 - 0.7), (0, y1, z1 - 0.5), (0, y1, zf)
                if s < 0: A, B, C, D = B, A, D, C
                k.slope('schiefer', A, B, C, D, (6, 2, 1)[k.L], (4, 2, 1)[k.L], 0.05, 0.4, 0.0, tint, f'zg{seite}{a0}{s}', ('holz', BURG['UNTER']), 0.10)
                k.beam('holz', (s * (w + 0.06), y0 - 0.10, zf + 0.02), (0, y1 - 0.02, zf + 0.02), 0.09, 0.32, 0, BURG['ROT'])
                if k.L == 0: k.beam('tuch', (s * (w + 0.06), y0 - 0.20, zf + 0.075), (0, y1 - 0.12, zf + 0.075), 0.02, 0.05, 0, GOLDEN)
            if k.L < 2: k.caps('schiefer', (0, y1 + 0.05, zf + 0.05), (0, y1 + 0.05, z1 - 0.6), 0.13, 0.5, tint, key=f'zk{seite}{a0}', seg=3)
            if k.L == 0:
                with k.at(0, lerp(y0, y1, 0.40), zf - 0.33): scheibe(k, 'tuch', [(math.cos(2 * PI * i / 8) * 0.34, math.sin(2 * PI * i / 8) * 0.34) for i in range(8)], 0.0, 0.06, GOLDEN, back=False)


def tenshu600(k):
    k.moss = 0.10; k.aoR = 3.6; Y = 8.0; BX, BZ = 9.0, 6.6; P = rect(-BX, BX, -BZ, BZ); prof = [(2.75, -2.5), (2.2, 0.0), (1.35, 2.0), (0.75, 4.2), (0.30, 6.2), (0.05, Y)]
    quadermauer(k, P, prof if k.L < 2 else [prof[0], prof[1], prof[3], prof[5]], 'te', 0.80, 1.55, mul(ST, 0.72)); k.f('stein', [(x * 1.0, Y, z * 1.0) for x, z in P], None, mul(ST, 0.8), (0, 1, 0))
    fl = lambda n, a, w: tuple((lerp(-a, a, i / (n - 1)) if n > 1 else 0.0, w, h('tf', n, i, a) < 0.72) for i in range(n))
    with farben(**BURG):
        E = [((8.4, 6.0), Y, 4.1, (10.35, 7.95), 2.35, fl(5, 6.4, 1.7), fl(3, 3.9, 1.7)), ((7.15, 4.85), 13.3, 3.6, (8.95, 6.65), 2.1, fl(4, 5.2, 1.7), fl(3, 3.1, 1.5)), ((5.95, 3.8), 17.9, 3.3, (7.6, 5.45), 1.95, fl(4, 4.3, 1.5), fl(2, 1.8, 1.5)), ((4.85, 2.95), 22.1, 3.0, (6.4, 4.5), 1.8, fl(3, 3.2, 1.5), fl(2, 1.35, 1.2))]
        N = [x[0] for x in E[1:]] + [(3.9, 2.25)]; DS = []
        for i, (W, y0, hh, EA, dh, fx, fz) in enumerate(E):
            if i: k.box('holz', 0, y0 - 0.25, 0, 2 * W[0] + 0.55, 0.7, 2 * W[1] + 0.55, 0, LACKSCHWARZ, '-y')
            stockwerk(k, W, y0, y0 + hh, f't{i}', (fx, fz)); ya = y0 + hh - 0.62; S = Schwung(EA, (N[i][0] + 0.05, N[i][1] + 0.05), ya, ya + dh, 0.62 - 0.06 * i, 0.26, None); DS.append(S); dach(k, S, f'td{i}', W, y0 + hh - 0.16, dicke=0.22, rib=0.72, spar=1.05, tint=NACHT)
        # Ziergiebel: vorn und hinten breit auf dem ersten Dach, paarweise auf dem zweiten, seitlich auf dem dritten
        for s in (0, 2): zwerchgiebel(k, DS[0], s, DS[0].y0 + 0.55, DS[0].y0 + 3.5, 3.3, NACHT, vor=0.6)
        if k.L < 2: [zwerchgiebel(k, DS[1], s, DS[1].y0 + 0.5, DS[1].y0 + 2.35, 1.75, NACHT, q, 0.4) for s in ((0, 2) if k.L == 0 else (0,)) for q in (-3.6, 3.6)]; [zwerchgiebel(k, DS[1], s, DS[1].y0 + 0.5, DS[1].y0 + 2.9, 2.4, NACHT, vor=0.5) for s in (1, 3)]
        zwerchgiebel(k, DS[2], 0, DS[2].y0 + 0.5, DS[2].y0 + 2.9, 2.5, NACHT, vor=0.5); zwerchgiebel(k, DS[2], 2, DS[2].y0 + 0.5, DS[2].y0 + 2.9, 2.5, NACHT, vor=0.5)
        # Aussichtsgeschoss mit Umlauf, Fußwalmdach mit goldenen Wellenschweifen
        W5 = (3.9, 2.25); y5 = 26.0; k.box('holz', 0, y5 - 0.35, 0, 8.3, 0.75, 5.0, 0, LACKSCHWARZ, '-y'); k.box('holz', 0, y5 - 0.02, 0, 9.5, 0.16, 6.2, 0.02 if k.L == 0 else 0, (0.30, 0.055, 0.04)); gelaender(k, 4.62, 2.97, y5 + 0.06, 0.95)
        Ss = geschoss(k, W5, y5 + 0.06, y5 + 3.1, ((-1.3, 1.3), (0.0,)), y5 + 2.5)
        for s, S in enumerate(Ss):
            for a in (-2.6, 0, 2.6) if s % 2 == 0 else (-1.12, 1.12): schiebe(k, S, S.L / 2 + a, y5 + 0.30, 2.1 if s % 2 == 0 else 1.7, 1.95, 2, 4, 0.5, tief=False)
        tg, gx = 0.46, 4.0; S5 = Schwung((5.9, 4.15), (gx, 0.0), y5 + 2.72, y5 + 7.5, 0.66, 0.26, (tg, gx)); dach(k, S5, 'td5', W5, y5 + 3.05, tm=tg + 0.10, dicke=0.24, rib=0.62, spar=0.9, tint=NACHT); giebel(k, S5, tg + 0.10, False, NACHT)
        for s in (-1, 1):                                        # goldene Firstzier
            X = S5.breite(0, 1.0) - 0.35; z = 0.12; w = ([(0.5, 0.0), (0.62, 0.35), (0.42, 0.62), (0.10, 0.72), (-0.02, 1.1), (0.10, 1.55), (0.36, 1.9), (0.08, 1.92), (-0.12, 2.3), (-0.30, 1.9), (-0.62, 2.0), (-0.42, 1.55), (-0.50, 1.0), (-0.40, 0.4), (-0.25, 0.0)], [(0.5, 0), (0.4, 0.6), (0, 1.1), (0.15, 1.8), (-0.12, 2.3), (-0.55, 1.9), (-0.45, 0.5), (-0.25, 0)], [(0.45, 0), (-0.1, 2.3), (-0.4, 0)])[k.L]
            with k.at(s * X, S5.y1 + 0.42, 0, ry=0 if s < 0 else PI): scheibe(k, 'tuch', w, -z, z, GOLDEN, dark=0.7, rim=k.L < 2)
    # Tor im Mauerfuß: Vorbau mit eigenem Dach, Freitreppe, Laternen
    zt = BZ + 2.05; k.box('holz', 0, 1.6, zt - 1.0, 4.6, 5.2, 3.4, 0, LACKSCHWARZ, '-y -z')
    with k.at(0, 0, zt + 0.70):
        for s in (-1, 1): k.box('holz', s * 2.05, 1.9, 0.12, 0.42, 4.4, 0.42, 0.03 if k.L == 0 else 0, (0.30, 0.055, 0.04), '-y'); k.box('holz', s * 0.86, 2.0, 0.05, 1.66, 3.5, 0.10, 0, (0.16, 0.10, 0.07), '-z'); k.L == 0 and [k.box('tuch', s * 0.86, y, 0.11, 1.6, 0.11, 0.04, 0, (0.42, 0.30, 0.12), '-z') for y in (0.75, 1.7, 2.65, 3.4)]
        k.box('holz', 0, 4.0, 0.12, 4.9, 0.44, 0.5, 0, (0.30, 0.055, 0.04)); k.slope('schiefer', (-3.0, 4.05, 1.6), (3.0, 4.05, 1.6), (3.0, 5.75, -1.6), (-3.0, 5.75, -1.6), (7, 3, 1)[k.L], (8, 4, 2)[k.L], 0.05, 0.4, 0.0, NACHT, 'tv', ('holz', BURG['UNTER']), 0.14, 'lr')
        steps(k, 'stein', 0, 1.9, 4.2, 2, 0.13, 0.42, tint=mul(ST, 0.95))
        for s in (-1, 1): papierlaterne(k, s * 2.05, 3.85, 0.95, 0.26, 0.8, (0.95, 0.36, 0.18)); k.L < 2 and k.f('tuch', [(s * 2.9 - 0.45, 0.9, 0.35), (s * 2.9 + 0.45, 0.9, 0.35), (s * 2.9 + 0.45, 3.7, 0.35), (s * 2.9 - 0.45, 3.7, 0.35)], None, (0.40, 0.045, 0.035), (0, 0, 1), True)
    k.cbox(2 * BX + 3.4, 2 * BZ + 3.4, 0, 0, 0, Y); k.cbox(4.9, 3.0, 0, zt - 0.7, 0, 5.4); k.cbox(17.0, 12.2, 0, 0, 0, 13); k.anchor('flagge', 0, round(S5.y1 + 0.6, 2), 0); k.anchor('tuer', 0, 0.26, zt + 0.8)


def mauer_ost(k):
    """Mauermodul 6 m: geschweifter Steinfuß, gekalkte Brustwehr mit Scharten, Ziegelkappe. Außenseite +Z, Wehrgang innen auf 3,2 m"""
    k.aoR = 2.2; k.moss = 0.18; Y = 3.2; X = 3.03; P = rect(-X, X, -1.25, 1.15); c = mul(ST, 0.72)
    pz = [(0.72, -2.5), (0.52, 0.0), (0.24, 1.5), (0.03, Y)]
    # Fuß: vorn mit Anzug, hinten senkrecht; Stirnseiten eben
    def seite(s, z):
        pts = [(o, y) for o, y in (pz if k.L < 2 else [pz[0], pz[1], pz[3]])]
        for (o0, a), (o1, b) in zip(pts, pts[1:]): q = 1.0 if s > 0 else 0.25; k.f('stein', [(-X, a, z + s * o0 * q), (X, a, z + s * o0 * q), (X, b, z + s * o1 * q), (-X, b, z + s * o1 * q)], None, mul(c, 0.55 if k.L == 0 else 0.95), (0, 0.1, s))
    seite(1, 1.15); seite(-1, -1.25)
    for s in (-1, 1): k.f('stein', [(s * X, y, 1.15 + o) for o, y in pz] + [(s * X, y, -1.25 - o * 0.25) for o, y in pz[::-1]], None, mul(c, 0.8), (s, 0, 0))
    if k.L == 0:
        aus = lambda y: next((lerp(o0, o1, (y - a) / (b - a)) for (o0, a), (o1, b) in zip(pz, pz[1:]) if a <= y <= b), 0.03)
        for s, z, q, br in ((1, 1.15, 1.0, 1.05), (-1, -1.25, 0.25, 1.5)):
            for j in range(4):
                ya, yb = Y * j / 4, Y * (j + 1) / 4; n = int(round(2 * X / br)); e = [0.0] + [(i + 0.5 * (j % 2) + 0.28 * hs('mo', s, j, i)) / n for i in range(1 - j % 2, n)] + [1.0]
                for i in range(len(e) - 1):
                    r = 0.05 + 0.05 * h('mr', s, j, i); x0, x1 = -X + 2 * X * e[i] + 0.02 * (i > 0), -X + 2 * X * e[i + 1] - 0.02 * (i < len(e) - 2); f = lambda x, y: (x, y, z + s * (aus(y) * q + r)); k.f('koralle', [f(x0, ya + 0.02), f(x1, ya + 0.02 + 0.03 * hs('m1', i, j)), f(x1, yb - 0.02), f(x0, yb - 0.02 + 0.02 * hs('m2', i, j))], None, mul(BLOCK, 1.0 + 0.30 * hs('mc', s, j, i)), (0, 0.2, s))
    k.f('stein', [(-X, Y, 1.18), (X, Y, 1.18), (X, Y, -1.28), (-X, Y, -1.28)], None, mul(ST, 0.86), (0, 1, 0))
    # Brustwehr
    z0, z1, yt = 0.42, 0.92, 5.35; op = [dict(kind='rect', u=X + x, v=Y + 0.75, w=w, h=hh, depth=0.3, pane='holz', ptint=(0.03, 0.025, 0.02)) for x, w, hh in ((-1.9, 0.26, 0.85), (0.0, 0.5, 0.5), (1.9, 0.26, 0.85))] if k.L < 2 else []
    k.wall('putz', wallseg(-X, z1, X, z1), [(0, Y), (2 * X, Y), (2 * X, yt), (0, yt)], op, (), (), WEISS); k.wall('putz', wallseg(X, z0, -X, z0), [(0, Y), (2 * X, Y), (2 * X, yt), (0, yt)], (), (), (), mul(WEISS, 0.95))
    for s in (-1, 1): k.f('putz', [(s * X, Y, z1), (s * X, Y, z0), (s * X, yt, z0), (s * X, yt, z1)], None, mul(WEISS, 0.9), (s, 0, 0))
    if k.L < 2:
        with k.on(wallseg(-X, z1, X, z1), X, 0): k.ashlar('holz', 0, Y + 0.12, 2 * X, 0.24, 0.07, 0, LACKSCHWARZ, 0.0, sides='t'); k.ashlar('holz', 0, yt - 0.12, 2 * X, 0.16, 0.08, 0, BURG['ROT'], 0.0, sides='b')
        if k.L == 0: [k.box('holz', x, Y + 0.95, z0 - 0.12, 0.14, 1.9, 0.24, 0, BURG['ROT'], '-y +z') for x in (-2.0, 0.0, 2.0)]
    zm = (z0 + z1) / 2; ye, yr = yt - 0.04, yt + 0.62; n = (3, 2, 1)[k.L]
    k.slope('schiefer', (-X, ye, zm + 0.82), (X, ye, zm + 0.82), (X, yr, zm), (-X, yr, zm), n, (12, 4, 1)[k.L], 0.05, 0.4, 0, NACHT, 'mv', ('holz', BURG['UNTER']), 0.09); k.slope('schiefer', (X, ye, zm - 0.82), (-X, ye, zm - 0.82), (-X, yr, zm), (X, yr, zm), n, (12, 4, 1)[k.L], 0.05, 0.4, 0, NACHT, 'mh', ('holz', BURG['UNTER']), 0.09)
    k.L < 2 and k.caps('schiefer', (-X, yr + 0.05, zm), (X, yr + 0.05, zm), 0.16, 0.45, NACHT, key='mf', seg=(4, 3)[k.L])
    for s in (-1, 1): k.f('putz', [(s * X, ye - 0.05, zm + 0.74), (s * X, ye - 0.05, zm - 0.74), (s * X, yr, zm)], None, mul(WEISS, 0.9), (s, 0, 0))
    k.cbox(2 * X, 3.0, 0, 0.12, 0, 5.9); k.anchor('gang', 0, Y, -0.4)


def turm_ost(k):
    k.moss = 0.15; k.aoR = 2.8; Y = 5.0; B = 2.85; P = rect(-B, B, -B, B); quadermauer(k, P, [(1.35, -2.5), (1.05, 0.0), (0.55, 1.7), (0.20, 3.4), (0.03, Y)] if k.L < 2 else [(1.35, -2.5), (1.05, 0.0), (0.03, Y)], 'to', 0.84, 1.25, mul(ST, 0.72)); k.f('stein', [(x, Y, z) for x, z in P], None, mul(ST, 0.8), (0, 1, 0))
    with farben(**BURG):
        W1 = (2.62, 2.62); stockwerk(k, W1, Y, Y + 3.0, 'o1', (((-1.35, 1.15, True), (1.35, 1.15, False)), ((-1.3, 1.1, False), (1.3, 1.1, True)))); ya = Y + 2.45; S1 = Schwung((3.95, 3.95), (1.98, 1.98), ya, ya + 1.55, 0.42, 0.18); dach(k, S1, 'od1', W1, Y + 2.86, dicke=0.18, rib=0.62, spar=0.9, tint=NACHT)
        W2 = (1.92, 1.92); y2 = 8.95; k.box('holz', 0, y2 - 0.2, 0, 4.1, 0.6, 4.1, 0, LACKSCHWARZ, '-y'); stockwerk(k, W2, y2, y2 + 2.7, 'o2', (((0.0, 1.9, True),), ((0.0, 1.8, True),)), 0.36)
        tg, gx = 0.48, 2.15; S2 = Schwung((3.25, 3.05), (gx, 0.0), y2 + 2.2, y2 + 5.1, 0.42, 0.18, (tg, gx)); dach(k, S2, 'od2', W2, y2 + 2.58, tm=tg + 0.10, dicke=0.19, rib=0.55, spar=0.85, tint=NACHT); giebel(k, S2, tg + 0.10, False, NACHT); firstziegel(k, S2, gx)
        k.L < 2 and zwerchgiebel(k, S1, 0, S1.y0 + 0.42, S1.y0 + 1.95, 1.35, NACHT, vor=0.35)
    for s in (-1, 1): papierlaterne(k, s * 2.9, Y + 2.35, B + 0.75, 0.20, 0.62, (0.95, 0.40, 0.20), s > 0)
    k.cbox(2 * B + 1.5, 2 * B + 1.5, 0, 0, 0, Y); k.cbox(2 * W1[0], 2 * W1[1], 0, 0, 0, 13.0); k.anchor('flagge', 0, round(S2.y1 + 0.5, 2), 0)


def torburg_ost(k):
    k.moss = 0.12; k.aoR = 3.0; Y = 4.9; GX, BX, BZ = 3.35, 7.7, 2.35
    for s in (-1, 1):
        P = rect(*sorted((s * GX, s * BX)), -BZ, BZ); cx = s * (GX + BX) / 2; Q = [(x - cx, z) for x, z in P]
        with k.at(cx, 0, 0):                                     # Steinblöcke beiderseits der Durchfahrt (zur Gasse hin senkrecht)
            quadermauer(k, Q, [(0.95, -2.5), (0.68, 0.0), (0.30, 2.0), (0.03, Y)] if k.L < 2 else [(0.95, -2.5), (0.68, 0.0), (0.03, Y)], f'tb{s}', 0.82, 1.30, mul(ST, 0.72)); k.f('stein', [(x, Y, z) for x, z in Q], None, mul(ST, 0.8), (0, 1, 0))
        k.cbox(BX - GX + 0.9, 2 * BZ + 1.0, cx + s * 0.1, 0, 0, Y); k.box('holz', s * (GX - 0.12), Y / 2, 1.2, 0.5, Y + 0.6, 0.6, 0.03 if k.L == 0 else 0, BURG['ROT'], '-y'); k.box('holz', s * (GX - 0.12), Y / 2, -1.6, 0.44, Y + 0.6, 0.5, 0, BURG['ROT'], '-y')
        k.box('holz', s * (GX - 0.42), 2.25, -0.25, 0.16, 4.2, 2.6, 0, (0.15, 0.095, 0.065), '-y')      # geöffneter Torflügel mit Beschlägen
        if k.L == 0: [k.box('tuch', s * (GX - 0.52), y, -0.25, 0.05, 0.16, 2.55, 0, IRON) for y in (0.6, 1.6, 2.6, 3.6)]
        k.L < 2 and k.f('tuch', [(s * 4.9 - 0.55, 1.3, BZ + 0.62), (s * 4.9 + 0.55, 1.3, BZ + 0.62), (s * 4.9 + 0.55, 4.5, BZ + 0.30), (s * 4.9 - 0.55, 4.5, BZ + 0.30)], None, (0.40, 0.045, 0.035), (0, 0.1, 1), True)
    k.box('holz', 0, Y - 0.15, 0, 2 * BX + 0.5, 0.62, 2 * BZ + 0.5, 0, LACKSCHWARZ); k.box('holz', 0, 4.35, 1.25, 2 * GX + 0.6, 0.5, 0.62, 0.03 if k.L == 0 else 0, BURG['ROT'])
    if k.L == 0: [k.box('holz', lerp(-GX + 0.4, GX - 0.4, i / 6), Y - 0.55, 0, 0.22, 0.24, 2 * BZ, 0, BURG['ROT'], '+y') for i in range(7)]
    with farben(**BURG):
        W = (7.25, 2.1); y0 = Y + 0.15; stockwerk(k, W, y0, y0 + 3.0, 'tg', (tuple((x, 1.5, h('tl', i) < 0.75) for i, x in enumerate((-5.7, -3.4, -1.15, 1.15, 3.4, 5.7))), ((0.0, 1.6, True),)), 0.36)
        tg, gx = 0.48, 6.9; S = Schwung((8.75, 3.75), (gx, 0.0), y0 + 2.45, y0 + 6.1, 0.52, 0.22, (tg, gx)); dach(k, S, 'gd', W, y0 + 2.86, tm=tg + 0.10, dicke=0.20, rib=0.62, spar=0.95, tint=NACHT); giebel(k, S, tg + 0.10, k.L < 2, NACHT)
        zwerchgiebel(k, S, 0, S.y0 + 0.5, S.y0 + 2.7, 2.2, NACHT, vor=0.45)
    for s in (-1, 1): papierlaterne(k, s * 2.1, 4.1, 1.75, 0.28, 0.9, (0.95, 0.36, 0.18))
    k.anchor('flagge', 0, round(S.y1 + 0.6, 2), 0); k.anchor('tor', 0, 0, BZ + 0.8)


W7 = dict(welle=7)
MODELS = {
    'zitadelle600': dict(fn=zitadelle600, big=True, bud=(24000, 6500, 1700), view=(0.45, 0.14), view2=(2.7, 0.36), shots=[((9, 2, 27), (0, 10, 4), 56)], **W7),
    'domfeste': dict(fn=domfeste, big=True, bud=(24000, 6500, 1700), view=(0.45, 0.14), view2=(2.7, 0.36), shots=[((9, 2, 27), (0, 9, 4), 56)], **W7),
    'tenshu600': dict(fn=tenshu600, big=True, bud=(24000, 6500, 1500), view=(0.50, 0.12), view2=(2.7, 0.34), shots=[((8, 2, 23), (0, 11, 4), 58)], **W7),
    'mauer_ost': dict(fn=mauer_ost, bud=(1400, 400, 90), view=(0.45, 0.16), view2=(2.7, 0.30), **W7),
    'turm_ost': dict(fn=turm_ost, bud=(8000, 2300, 520), view=(0.50, 0.14), view2=(2.6, 0.34), **W7),
    'torburg_ost': dict(fn=torburg_ost, bud=(11000, 3300, 700), view=(0.45, 0.12), view2=(2.7, 0.32), shots=[((3.5, 1.9, 13), (0, 4.4, 0), 56)], **W7),
}
