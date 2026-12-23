# Insel-Kit 6.0 – BAU, Welle 6: Häfen des Ostreichs (Stadthaus, Uferhaus mit Veranda, gekalkter Speicher, Seetor) – dunkles Holz, nachtblaue Schwungdächer
from kitlib import *
from parts import *
from hausbau import *
import bau_welle5 as w5
from bau_welle5 import Schwung, dach, giebel, schiebe, geschoss, RY, PAPIER, STIRN

HOLZ = (0.150, 0.092, 0.060)       # dunkel gebeizte Ständer und Balken
BRETT = (0.205, 0.132, 0.086)      # Bretterschalung
NACHT = (0.215, 0.285, 0.415)      # nachtblaue Tonziegel
WAND = (0.80, 0.76, 0.67)          # Lehmputz, hell
LACK = (0.40, 0.062, 0.040)        # roter Lack
INDIGO = (0.040, 0.075, 0.200)
WEISS = (0.82, 0.80, 0.74)


@contextmanager
def farben(**kw):
    """die Bauteile der Pagode in anderen Farben (Modulfarben von Welle 5 vorübergehend tauschen)"""
    alt = {n: getattr(w5, n) for n in kw}
    for n, v in kw.items(): setattr(w5, n, v)
    try: yield
    finally:
        for n, v in alt.items(): setattr(w5, n, v)


HAUS = dict(ROT=HOLZ, SPAR=(0.17, 0.105, 0.070), UNTER=(0.33, 0.235, 0.155), KALK=WAND, DUNKEL=(0.095, 0.062, 0.045), GOLD=(0.16, 0.13, 0.11))


def sockel(k, X, Z, y, tag, zc=0.0):
    """Feldsteinsockel mit Deckplatte, Fundament bis 2,5 m unter den Boden"""
    P = rect(-X, X, zc - Z, zc + Z); ST = TINT['stein']; k.mould('stein', P, [(0.05, -2.5), (0.05, y - 0.10)], True, mul(ST, 0.62 if k.L == 0 else 0.92))
    if k.L == 0:
        for s in range(4):
            S = wallseg(*P[s], *P[(s + 1) % 4], 0.0); n = max(3, int(round(S.L / 0.85)))
            for lay in range(2):
                e = [0.0] + [(i + 0.5 * (lay % 2) + hs('os', tag, s, lay, i) * 0.2) * S.L / n for i in range(1 - lay, n)] + [S.L]
                for i in range(len(e) - 1):
                    with k.on(S, (e[i] + e[i + 1]) / 2, y - 0.30 - 0.37 * lay): k.ashlar('stein', 0, 0, e[i + 1] - e[i] - 0.03, 0.34, 0.10 + 0.03 * hs('oq', tag, s, lay, i), 0.045 * (lay == 0), mul(ST, 1 + 0.18 * hs('oc', tag, s, lay, i)), 0.0, 0.015)
    k.mould('koralle', P, [(0.04, y - 0.13), (0.12, y - 0.10), (0.12, y - 0.02), (0.07, y), (-0.40, y)] if k.L == 0 else [(0.05, y - 0.12), (0.10, y), (-0.40, y)], True, mul(TINT['koralle'], 0.86))
    a, b = X - 0.40, Z - 0.40; k.f('stein', [(-a, y, zc + b), (a, y, zc + b), (a, y, zc - b), (-a, y, zc - b)], None, mul(ST, 0.95), (0, 1, 0))


def gitter(k, S, u, v, w, hh, step=0.135, licht=True, riegel=(0.5,)):
    """Lattenfenster: senkrechte Stäbe vor Papier, kräftiger Rahmen"""
    with k.on(S, u, v):
        k.f('licht' if licht else 'holz', [(-w / 2, 0, 0.012), (w / 2, 0, 0.012), (w / 2, hh, 0.012), (-w / 2, hh, 0.012)], None, mul(PAPIER, 0.72) if licht else mul(HOLZ, 0.45), (0, 0, 1))
        if k.L == 2: return
        for y in (0.0, hh): k.ashlar('holz', 0, y, w + 0.16, 0.10, 0.13, 0.012, HOLZ, -0.01, sides='tb')
        for s in (-1, 1): k.ashlar('holz', s * w / 2, hh / 2, 0.10, hh, 0.12, 0.0, HOLZ, -0.01, sides='lr')
        n = int(round(w / step)) if k.L == 0 else max(2, int(round(w / step / 3)))
        for i in range(1, n): k.ashlar('holz', -w / 2 + w * i / n, hh / 2, 0.042 if k.L == 0 else 0.10, hh, 0.085, 0, mul(HOLZ, 1.15 + 0.12 * hs(k.id, 'gi', round(u, 1), i)), 0.012, sides='lr' if k.L == 0 else '')
        if k.L == 0:
            for t in riegel: k.ashlar('holz', 0, hh * t, w, 0.055, 0.095, 0, HOLZ, 0.012, sides='tb')


def schalung(k, S, u0, u1, v0, v1, tag, hq=0.30):
    """liegende Stülpschalung mit senkrechten Deckleisten"""
    w = u1 - u0; n = max(2, int(round((v1 - v0) / hq))) if k.L == 0 else 1; h1 = (v1 - v0) / n
    with k.on(S, (u0 + u1) / 2, v0):
        for i in range(n):
            y = h1 * i; c = mul(BRETT, 1 + 0.16 * hs(tag, 'sb', i)); k.f('holz', [(-w / 2, y, 0.075), (w / 2, y, 0.075), (w / 2, y + h1, 0.035), (-w / 2, y + h1, 0.035)], None, c, (0, 0, 1)); k.f('holz', [(-w / 2, y, 0.0), (w / 2, y, 0.0), (w / 2, y, 0.075), (-w / 2, y, 0.075)], None, mul(c, 0.6), (0, -1, 0))
        k.f('holz', [(-w / 2, v1 - v0, 0.0), (w / 2, v1 - v0, 0.0), (w / 2, v1 - v0, 0.05), (-w / 2, v1 - v0, 0.05)], None, BRETT, (0, 1, 0))
        if k.L == 0:
            m = max(1, int(round(w / 0.9)))
            for i in range(m + 1): k.ashlar('holz', lerp(-w / 2 + 0.03, w / 2 - 0.03, i / m), (v1 - v0) / 2, 0.055, v1 - v0, 0.10, 0, mul(HOLZ, 1.1), 0.0, sides='lr')


def vorhang(k, z, x, y, w, hh, n, tint=INDIGO):
    """geteilter Ladenvorhang an einer Stange, mit weißem Wellenrad"""
    if k.L == 2: k.f('tuch', [(x - w / 2, y - hh, z), (x + w / 2, y - hh, z), (x + w / 2, y, z), (x - w / 2, y, z)], None, tint, (0, 0, 1), True); return
    k.beam('holz', (x - w / 2 - 0.14, y, z), (x + w / 2 + 0.14, y, z), 0.05, 0.05, 0, HOLZ)
    for i in range(n):
        a, b = x - w / 2 + w * i / n + 0.02, x - w / 2 + w * (i + 1) / n - 0.02; dz = 0.07 * hs('vh', k.id, i); m = 3 if k.L == 0 else 1
        for j in range(m):
            t0, t1 = j / m, (j + 1) / m; b0, b1 = dz * t0 * t0, dz * t1 * t1; k.f('tuch', [(a, y - hh * t1, z + b1), (b, y - hh * t1, z + b1 * 0.4), (b, y - hh * t0, z + b0 * 0.4), (a, y - hh * t0, z + b0)], None, mul(tint, 1 + 0.12 * hs('vf', i, j)), (0, 0, 1), True)
    if k.L == 0:
        with k.at(x, y - hh * 0.46, z + 0.055):
            R = hh * 0.27
            for i in range(14): a, b = 2 * PI * i / 14, 2 * PI * (i + 1) / 14; k.f('tuch', [(math.cos(a) * R, math.sin(a) * R, 0), (math.cos(b) * R, math.sin(b) * R, 0), (math.cos(b) * R * 0.78, math.sin(b) * R * 0.78, 0), (math.cos(a) * R * 0.78, math.sin(a) * R * 0.78, 0)], None, WEISS, (0, 0, 1))
            for q in (-1, 0, 1): k.f('tuch', [(-R * 0.6, R * (0.30 * q - 0.05), 0), (0, R * (0.30 * q + 0.14), 0), (R * 0.6, R * (0.30 * q - 0.05), 0), (0, R * (0.30 * q + 0.02), 0)], None, WEISS, (0, 0, 1))


def papierlaterne(k, x, y, z, r=0.17, hh=0.52, tint=(0.95, 0.60, 0.30), lamp=True):
    """hängende Papierlaterne; y = Aufhängepunkt"""
    b = y - 0.16 - hh
    if lamp: k.lamp(x, b + hh / 2, z)
    if k.L == 2: k.box('licht', x, b + hh / 2, z, r * 1.7, hh, r * 1.7, 0, tint); return
    k.lathe('licht', [(r * 0.55, b), (r * 0.92, b + hh * 0.2), (r, b + hh * 0.5), (r * 0.92, b + hh * 0.8), (r * 0.55, b + hh)] if k.L == 0 else [(r * 0.55, b), (r, b + hh * 0.5), (r * 0.55, b + hh)], (10, 5)[k.L], x, z, tint=tint, hard=60)
    for q in (b, b + hh): k.lathe('tuch', [(0.0, q - 0.03), (r * 0.62, q - 0.03), (r * 0.62, q + 0.03), (0.0, q + 0.03)], (10, 5)[k.L], x, z, tint=IRON, hard=40)
    k.beam('tuch', (x, b + hh, z), (x, y, z), 0.018, 0.018, 0, IRON, '-y +y')


def firstziegel(k, S, gx):
    """Stirnziegel an den Firstenden"""
    if k.L: return
    X = S.breite(0, 1.0) + 0.10
    for s in (-1, 1):
        with k.at(s * (X + 0.02), S.y1 + 0.14, 0, ry=s * PI / 2): scheibe(k, 'schiefer', [(-0.26, -0.30), (0.26, -0.30), (0.33, 0.02), (0.22, 0.26), (0.10, 0.40), (0, 0.62), (-0.10, 0.40), (-0.22, 0.26), (-0.33, 0.02)], -0.05, 0.07, mul(NACHT, 0.9))


# ================================================================ Stadthaus: Laden unten, Lattenfenster, Dachkranz, Giebelwalm
def haus_ost_a(k):
    k.moss = 0.2; k.aoR = 2.6; Y = 0.40; TX, TZ = 4.45, 3.65; sockel(k, TX, TZ, Y, 'a')
    with farben(**HAUS):
        W1 = (3.85, 3.0); Ss = geschoss(k, W1, Y, 3.52, ((-1.95, -0.62, 1.30), (0.35,)), 2.92); F, R, B, L = Ss; mx = W1[0]
        # Front: Lattenläden links, Schiebetür mit Vorhang, Ladenfenster rechts
        gitter(k, F, mx - 2.90, Y + 0.62, 1.62, 1.72); gitter(k, F, mx - 1.29, Y + 0.62, 1.06, 1.72); gitter(k, F, mx + 2.58, Y + 0.48, 2.18, 1.86, riegel=(0.36, 0.68))
        schalung(k, F, 0.18, mx - 2.05, Y + 0.20, Y + 0.56, 'fa'); schalung(k, F, mx - 1.85, mx - 0.72, Y + 0.20, Y + 0.56, 'fb')
        schiebe(k, F, mx + 0.34, Y + 0.18, 1.72, 2.20, 2, 5, 0.55)
        # Seiten und Rücken: Schalung bis Brusthöhe, darüber Putz und schmale Fenster
        for S, tag in ((R, 'r'), (L, 'l')):
            schalung(k, S, 0.18, S.L - 0.18, Y + 0.20, Y + 1.55, tag); gitter(k, S, S.L * (0.28 if tag == 'r' else 0.74), Y + 1.72, 1.05, 0.62, riegel=()); k.L < 2 and gitter(k, S, S.L * (0.76 if tag == 'r' else 0.25), Y + 1.72, 0.7, 0.62, licht=False, riegel=())
        schalung(k, B, 0.18, B.L - 0.18, Y + 0.20, Y + 1.55, 'h'); gitter(k, B, B.L * 0.3, Y + 1.72, 1.3, 0.62, riegel=()); schiebe(k, B, B.L * 0.72, Y + 0.18, 1.3, 2.1, 1, 4, 0.7)
        k.box('holz', 0.34, Y + 0.07, W1[1] + 0.14, 2.0, 0.14, 0.30, 0.02 if k.L == 0 else 0, HOLZ, '-y -z')
        # Dachkranz über dem Laden
        S1 = Schwung((4.95, 4.10), (3.50, 2.66), 3.16, 4.06, 0.20, 0.10); dach(k, S1, 'oa1', W1, 3.42, dicke=0.16, rib=0.50, spar=0.72, tint=NACHT)
        # Obergeschoss: Putzfelder mit breiten Lattenfenstern
        W2 = (3.42, 2.58); Y2 = 3.86; k.box('holz', 0, 3.84, 0, 7.04, 0.34, 5.36, 0, HOLZ, '-y +y'); Us = geschoss(k, W2, Y2, 6.02, ((-1.72, 0.0, 1.72), (-0.05,)), 5.42)
        for i, S in enumerate(Us):
            c = S.L / 2
            for a, w, li in {0: ((-2.52, 1.1, False), (-0.86, 1.42, True), (0.86, 1.42, True)), 1: ((-1.28, 1.3, True),), 2: ((1.72, 1.6, True),), 3: ((1.2, 1.2, False),)}[i]: gitter(k, S, c + a, Y2 + 0.62, w, 0.78, 0.12, li, ())
        tg, gx = 0.46, 3.22; S2 = Schwung((4.42, 3.62), (gx, 0.0), 5.72, 8.10, 0.34, 0.14, (tg, gx)); dach(k, S2, 'oa2', W2, 6.02, tm=tg + 0.10, dicke=0.17, rib=0.50, spar=0.72, tint=NACHT)
        with farben(scheibe=lambda *a, **q: None): giebel(k, S2, tg + 0.10, False, NACHT)
        firstziegel(k, S2, gx)
    # Vorhang, Laterne, Aushängeschild, Regentonne, Bank
    vorhang(k, W1[1] + 0.30, 0.34, 2.72, 1.86, 0.78, 3); papierlaterne(k, 1.62, 2.86, W1[1] + 0.55)
    if k.L < 2:
        with k.at(-3.62, 0, W1[1] + 0.58): k.box('holz', 0, 2.05, 0, 0.09, 1.25, 0.46, 0.012 if k.L == 0 else 0, mul(BRETT, 1.5)); k.box('holz', 0, 2.74, 0, 0.14, 0.09, 0.62, 0, HOLZ)
        with k.at(0, Y, 0): barrel(k, 3.62, 0, W1[1] + 0.33, 0.27, 0.74, mul(BRETT, 1.2), seg=9)
        k.box('holz', -2.35, Y + 0.40, W1[1] + 0.36, 1.7, 0.07, 0.36, 0, mul(BRETT, 1.35)); [k.box('holz', -2.35 + s * 0.65, Y + 0.18, W1[1] + 0.36, 0.08, 0.38, 0.30, 0, HOLZ, '-y +y') for s in (-1, 1)]
    steps(k, 'stein', 0.34, TZ + 0.42, 2.0, 1, 0.20, 0.38, tint=TINT['stein'])
    k.cbox(2 * TX + 0.1, 2 * TZ + 0.1, 0, 0, 0, Y); k.cbox(2 * W1[0] + 0.16, 2 * W1[1] + 0.16, 0, 0, 0, 3.7); k.cbox(2 * W2[0] + 0.1, 2 * W2[1] + 0.1, 0, 0, 0, 8.1)
    k.floor(0, 0, TX, TZ, 0, Y); k.floor(0.34, TZ + 0.22, 1.0, 0.20, 0, 0.20); k.anchor('tuer', 0.34, Y, W1[1]); k.anchor('first', 0, 8.4, 0)


# ================================================================ Uferhaus: ein Geschoss auf hohem Dielenboden, Veranda, weit ausladendes Dach
def haus_ost_b(k):
    k.moss = 0.35; k.aoR = 2.6; Y = 0.60; X, ZB, ZF = 3.55, -2.95, 3.25; ST = TINT['stein']
    # Findlinge unter den Pfosten, dahinter dunkler Unterbau, Dielenrand
    k.mould('stein', rect(-X + 0.35, X - 0.35, ZB + 0.3, ZF - 0.95), [(0, -2.5), (0, Y - 0.12)], True, mul(ST, 0.42))
    for i, x in enumerate((-3.35, -1.15, 1.15, 3.35)):
        for z in (ZF - 0.16, ZB + 0.16):
            k.lathe('stein', [(0.30, -0.9), (0.31, 0.05), (0.22, 0.17), (0.0, 0.18)] if k.L == 0 else [(0.28, -0.9), (0.24, 0.16)], (8, 5, 3)[k.L], x, z, tint=mul(ST, 1 + 0.15 * hs('ub', i, z)), hard=50, flat=k.L > 0)
            k.box('holz', x, (0.14 + Y) / 2, z, 0.16, Y - 0.14, 0.16, 0, HOLZ, '-y +y')
    k.box('holz', 0, Y - 0.10, (ZF + ZB) / 2, 2 * X, 0.20, ZF - ZB, 0.02 if k.L == 0 else 0, mul(BRETT, 0.9))
    if k.L == 0:
        for i in range(22): k.f('holz', [(-X + 0.05 + i * 0.32, Y + 0.004, ZF - 0.03), (-X + 0.05 + i * 0.32 + 0.30, Y + 0.004, ZF - 0.03), (-X + 0.05 + i * 0.32 + 0.30, Y + 0.004, ZF - 1.35), (-X + 0.05 + i * 0.32, Y + 0.004, ZF - 1.35)], None, mul(BRETT, 1.25 + 0.2 * hs('dl', i)), (0, 1, 0))
    with farben(**HAUS):
        W = (3.02, 2.30); zc = -0.42
        with k.at(0, 0, zc):
            Ss = geschoss(k, W, Y, 3.42, ((-1.45, 1.45), (0.0,)), 2.86); F, R, B, L = Ss; m = W[0]
            schiebe(k, F, m, Y + 0.12, 2.68, 2.18, 4, 5, 0.40)
            for s in (-1, 1): gitter(k, F, m + s * 2.24, Y + 0.72, 1.22, 1.50, 0.15)
            schalung(k, F, 0.16, m - 1.58, Y + 0.16, Y + 0.66, 'uf'); schalung(k, F, m + 1.58, 2 * m - 0.16, Y + 0.16, Y + 0.66, 'ug')
            for S, t in ((R, 'ur'), (L, 'ul'), (B, 'uh')): schalung(k, S, 0.16, S.L - 0.16, Y + 0.16, Y + 1.20, t)
            gitter(k, B, m * 0.62, Y + 1.36, 1.5, 0.85, riegel=()); gitter(k, L, 1.2, Y + 1.36, 1.1, 0.85, riegel=())
            with k.on(R, 3.35, Y + 1.72):                       # rundes Mondfenster
                n = (16, 8, 6)[k.L]; r = 0.50; P = [(math.cos(2 * PI * i / n), math.sin(2 * PI * i / n)) for i in range(n)]; k.f('licht', [(a * r, b * r, 0.02) for a, b in P], None, mul(PAPIER, 0.8), (0, 0, 1))
                if k.L < 2:
                    for i in range(n): a, b = P[i], P[(i + 1) % n]; k.f('holz', [(a[0] * r, a[1] * r, 0.09), (b[0] * r, b[1] * r, 0.09), (b[0] * (r + 0.10), b[1] * (r + 0.10), 0.09), (a[0] * (r + 0.10), a[1] * (r + 0.10), 0.09)], None, HOLZ, (0, 0, 1)); k.f('holz', [(a[0] * (r + 0.10), a[1] * (r + 0.10), 0.0), (b[0] * (r + 0.10), b[1] * (r + 0.10), 0.0), (b[0] * (r + 0.10), b[1] * (r + 0.10), 0.09), (a[0] * (r + 0.10), a[1] * (r + 0.10), 0.09)], None, mul(HOLZ, 0.8), (a[0] + b[0], a[1] + b[1], 0))
                if k.L == 0: [k.ashlar('holz', q, 0, 0.035, 2 * math.sqrt(r * r - q * q), 0.06, 0, HOLZ, 0.02, sides='lr') for q in (-0.25, 0, 0.25)]; k.ashlar('holz', 0, 0.08, 2 * r * 0.98, 0.035, 0.055, 0, HOLZ, 0.02, sides='tb')
        # Dach über Haus und Veranda
        zd = (ZF + ZB) / 2 - 0.02; tg, gx = 0.50, 2.45
        with k.at(0, 0, zd):
            S1 = Schwung((4.30, 3.92), (gx, 0.0), 3.02, 5.86, 0.36, 0.18, (tg, gx)); dach(k, S1, 'ob1', (W[0] + 0.05, W[1] + 0.36), 3.40, tm=tg + 0.10, dicke=0.17, rib=0.50, spar=0.72, tint=NACHT)
            with farben(scheibe=lambda *a, **q: None): giebel(k, S1, tg + 0.10, False, NACHT)
            firstziegel(k, S1, gx)
            a, b = W[0] + 0.05, W[1] + 0.36; k.f('holz', [(-a, 3.40, b), (a, 3.40, b), (a, 3.40, -b), (-a, 3.40, -b)], None, (0.33, 0.235, 0.155), (0, -1, 0))      # Decke der Veranda
        for x in (-3.35, -1.15, 1.15, 3.35):                    # Verandapfosten mit Pfette
            k.box('holz', x, (Y + 3.05) / 2, ZF - 0.16, 0.15, 3.05 - Y, 0.15, 0, HOLZ, '-y +y')
        k.box('holz', 0, 2.92, ZF - 0.16, 7.1, 0.20, 0.17, 0, HOLZ)
        if k.L < 2:                                              # Geländer an den Seiten der Veranda
            for x0, x1 in ((-3.35, -1.15), (1.15, 3.35)):
                for y in (Y + 0.72, Y + 0.40): k.box('holz', (x0 + x1) / 2, y, ZF - 0.16, x1 - x0, 0.07, 0.07, 0, HOLZ, '-x +x')
    for s in (-1, 1): papierlaterne(k, s * 1.15, 2.84, ZF + 0.02, 0.15, 0.44, (0.95, 0.34, 0.20) if s > 0 else (0.95, 0.62, 0.32), s > 0)
    if k.L < 2:                                                  # Angelruten und Körbe, zum Trocknen gehängter Fisch
        with k.at(0, Y, 0): barrel(k, 2.95, 0, ZF - 0.62, 0.24, 0.58, mul(BRETT, 1.3), seg=9)
        for i in range(3): k.beam('holz', (-3.05 + 0.12 * i, Y, ZF - 0.55), (-3.25 + 0.16 * i, 3.0, ZF - 0.85), 0.035, 0.035, 0, mul(ROPE, 1.1), '-y')
        if k.L == 0:
            k.beam('tuch', (-3.3, 2.62, ZF - 0.02), (-1.2, 2.62, ZF - 0.02), 0.02, 0.02, 0, ROPE)
            for i in range(6): x = -3.0 + 0.32 * i; k.f('tuch', [(x, 2.60, ZF - 0.02), (x + 0.06, 2.42, ZF - 0.02), (x + 0.01, 2.22, ZF - 0.02), (x + 0.05, 2.12, ZF - 0.02), (x - 0.05, 2.12, ZF - 0.02), (x - 0.01, 2.22, ZF - 0.02), (x - 0.06, 2.42, ZF - 0.02)], None, (0.50, 0.44, 0.36), (0, 0, 1), True)
    steps(k, 'holz', 0, ZF + 0.62, 1.9, 3, 0.20, 0.30, tint=mul(BRETT, 1.2), sides='')
    k.cbox(2 * X, ZF - ZB, 0, (ZF + ZB) / 2, 0, Y); k.cbox(2 * W[0] + 0.16, 2 * W[1] + 0.16, 0, zc, 0, 5.4)
    for x in (-3.35, -1.15, 1.15, 3.35): k.ccirc(0.12, x, ZF - 0.16, 3.0)
    k.floor(0, (ZF + ZB) / 2, X, (ZF - ZB) / 2, 0, Y); k.floor(0, ZF + 0.31, 0.95, 0.33, 0, Y, 0.0); k.anchor('tuer', 0, Y, zc + W[1]); k.anchor('first', 0, 6.2, zd)


# ================================================================ Speicher: weiß gekalkt, schwarzer Rautensockel, schwere Tür mit Vordach
def speicher_ost(k):
    k.moss = 0.2; k.aoR = 2.8; Y = 0.35; X, Z = 4.55, 3.10; ST = TINT['stein']; YT = 5.42; YR = 7.78; DZ = 4.0; YE = 4.86; sockel(k, X + 0.14, Z + 0.14, Y, 's')
    P = rect(-X, X, -Z, Z); Ss = [wallseg(*P[i], *P[(i + 1) % 4]) for i in range(4)]; FN = [dict(kind='rect', u=u, v=3.72, w=0.86, h=0.92, depth=0.30, pane='licht' if li else 'holz', ptint=None if li else mul(HOLZ, 0.6)) for u, li in ((1.55, True), (X * 2 - 1.55, False))]
    gf = [dict(kind='rect', u=Z, v=4.55, w=0.80, h=0.95, depth=0.30, pane='licht')]; hy = lambda z: YE + (YR - YE) * (DZ - abs(z)) / DZ - 0.16
    ops = {0: FN if k.L < 2 else [], 1: gf if k.L < 2 else [], 2: [dict(FN[0])] if k.L < 2 else [], 3: gf if k.L < 2 else []}
    for i, S in enumerate(Ss): k.wall('putz', S, [(0, Y), (S.L, Y), (S.L, hy(Z))] + ([(Z, hy(0))] if i % 2 else []) + [(0, hy(Z))], ops[i], (), (), WEISS)
    # Rautensockel: dunkle Tonplatten, erhabene weiße Fugen
    H0, H1 = Y, 2.35; hb = H1 - H0; step = (0.62, 1.24, 9)[k.L]
    for i, S in enumerate(Ss):
        for u0, u1 in ((0.0, 3.35), (5.75, S.L)) if i == 0 else ((0.0, S.L),):
            with k.on(S, u0, H0):
                w = u1 - u0; k.ashlar('schiefer', w / 2, hb / 2, w, hb, 0.05, 0.0, mul(TINT['schiefer'], 0.34), 0.0, sides='tlr'); k.ashlar('putz', w / 2, hb + 0.03, w, 0.10, 0.09, 0.0, WEISS, 0.0, sides='tb')
                if k.L < 2:
                    b = 0.045
                    for g in (-1, 1):
                        c = -hb if g > 0 else 0.0
                        while c < w + (0 if g > 0 else hb):
                            # Gerade x = c + y (g > 0) bzw. x = c − y, auf die Fläche beschnitten
                            t0 = max(0.0, -c if g > 0 else c - w); t1 = min(hb, w - c if g > 0 else c)
                            if t1 - t0 > 0.12:
                                a, d = c + g * t0, c + g * t1; k.f('putz', [(max(0, a - b), t0, 0.068), (min(w, a + b), t0, 0.068), (min(w, d + b), t1, 0.068), (max(0, d - b), t1, 0.068)], None, mul(WEISS, 0.96), (0, 0, 1))
                            c += step
    # Gurtgesims, abgetrepptes Traufgesims aus Putz
    for i, S in enumerate(Ss):
        if k.L == 2: break
        with k.on(S, S.L / 2, 0): k.ashlar('putz', 0, 3.30, S.L + 0.12, 0.13, 0.06, 0.0, WEISS, -0.02, sides='tb')
        if i % 2 == 0:
            with k.on(S, S.L / 2, 0):
                for j in range(3 if k.L == 0 else 1): k.ashlar('putz', 0, 4.90 + 0.17 * j, S.L + 0.10, 0.18, 0.12 + 0.13 * j, 0.0, mul(WEISS, 0.97), -0.02, sides='b')
    # Fensterläden: dicke, gestufte Klappen
    for i, S in enumerate(Ss):
        if k.L == 2: break
        for o in ops[i]:
            for s in (-1, 1):
                with k.on(S, o['u'] + s * (o['w'] / 2 + 0.24), o['v'] + o['h'] / 2):
                    k.ashlar('putz', 0, 0, 0.46, o['h'] + 0.16, 0.14, 0.02, mul(WEISS, 0.93), 0.0); k.L == 0 and k.ashlar('schiefer', 0, 0, 0.32, o['h'] - 0.04, 0.175, 0.02, mul(TINT['schiefer'], 0.30), 0.1)
            with k.on(S, o['u'], o['v']): k.ashlar('putz', 0, -0.10, o['w'] + 1.1, 0.12, 0.17, 0.0, WEISS, 0.0); k.L == 0 and [k.ashlar('tuch', q, o['h'] / 2, 0.035, o['h'], -0.10, 0, IRON, -0.2, sides='lr') for q in (-0.22, 0, 0.22)]
    # Tür: dreifach gestufter Rahmen, schwarzer Lack, Beschläge
    with k.on(Ss[0], X, Y):
        for j, (w, hh, o) in enumerate(((2.40, 2.86, 0.10), (2.06, 2.69, 0.19), (1.72, 2.52, 0.28))[: 3 if k.L == 0 else 1]):
            for s in (-1, 1): k.ashlar('putz', s * (w / 2 - 0.08), hh / 2, 0.17, hh, o, 0.012, WEISS, 0.0)
            k.ashlar('putz', 0, hh - 0.08, w, 0.17, o, 0.012, WEISS, 0.0)
        k.f('holz', [(-1.04, 0, 0.03), (1.04, 0, 0.03), (1.04, 2.6, 0.03), (-1.04, 2.6, 0.03)], None, mul(HOLZ, 0.42), (0, 0, 1))
        if k.L < 2:
            for s in (-1, 1):
                k.ashlar('holz', s * 0.38, 1.17, 0.74, 2.30, 0.09, 0.0, mul(HOLZ, 0.55), 0.03)
                for y in ((0.32, 0.86, 1.44, 2.02) if k.L == 0 else (0.5, 1.8)): k.ashlar('tuch', s * 0.38, y, 0.70, 0.085, 0.115, 0.0, IRON, 0.05)
            if k.L == 0: [k.ashlar('tuch', s * 0.10, 1.12, 0.09, 0.20, 0.15, 0.02, (0.42, 0.30, 0.12), 0.08) for s in (-1, 1)]
    if k.L < 2:                                                  # Vordach auf Streben
        with k.at(0, 0, Z):
            k.slope('schiefer', (-1.75, 3.10, 1.45), (1.75, 3.10, 1.45), (1.75, 3.72, 0), (-1.75, 3.72, 0), 4, 6 if k.L == 0 else 3, 0.05, 0.4, 0.0, NACHT, 'sv', ('holz', HOLZ), 0.10, 'lr'); k.box('holz', 0, 3.00, 1.28, 3.4, 0.13, 0.12, 0, HOLZ)
            for s in (-1, 1): k.beam('holz', (s * 1.55, 2.30, 0.04), (s * 1.55, 2.98, 1.26), 0.10, 0.12, 0, HOLZ); k.box('holz', s * 1.55, 3.02, 0.66, 0.11, 0.12, 1.28, 0, HOLZ)
            if k.L == 0: k.caps('schiefer', (-1.75, 3.20, 1.42), (-1.75, 3.80, 0.02), 0.09, 0.40, NACHT, key='ka', seg=3); k.caps('schiefer', (1.75, 3.20, 1.42), (1.75, 3.80, 0.02), 0.09, 0.40, NACHT, key='kb', seg=3)
    satteldach(k, 'schiefer', -X - 0.55, X + 0.55, 0, DZ, YE, YR, (15, 5, 1)[k.L], 0.55, 'sd', NACHT, ('putz', mul(WEISS, 0.7)), 0.07, 0.14, mul(WEISS, 0.98), 0.16, 0.45, 0.42 if k.L == 0 else 0, 0.02, hh=0.36)
    if k.L == 0:
        for s in (-1, 1):                                        # Firstziegel und Wellenrad am Giebel
            with k.at(s * (X + 0.62), YR + 0.10, 0, ry=s * PI / 2): scheibe(k, 'schiefer', [(-0.30, -0.36), (0.30, -0.36), (0.38, 0.0), (0.24, 0.28), (0.10, 0.44), (0, 0.70), (-0.10, 0.44), (-0.24, 0.28), (-0.38, 0.0)], -0.12, 0.05, mul(NACHT, 0.9))
            with k.at(s * (X + 0.02), 6.45, 0, ry=s * PI / 2):
                for i in range(16): a, b = 2 * PI * i / 16, 2 * PI * (i + 1) / 16; k.f('holz', [(math.cos(a) * 0.44, math.sin(a) * 0.44, 0.02), (math.cos(b) * 0.44, math.sin(b) * 0.44, 0.02), (math.cos(b) * 0.35, math.sin(b) * 0.35, 0.02), (math.cos(a) * 0.35, math.sin(a) * 0.35, 0.02)], None, mul(HOLZ, 0.6), (0, 0, 1))
                for q in (-1, 0, 1): k.f('holz', [(-0.27, 0.13 * q - 0.02, 0.02), (0, 0.13 * q + 0.07, 0.02), (0.27, 0.13 * q - 0.02, 0.02), (0, 0.13 * q + 0.01, 0.02)], None, mul(HOLZ, 0.6), (0, 0, 1))
    papierlaterne(k, 1.35, 2.96, Z + 1.05, 0.16, 0.46)
    steps(k, 'stein', 0, Z + 0.72, 2.4, 1, 0.18, 0.46, tint=ST)
    k.cbox(2 * X + 0.4, 2 * Z + 0.4, 0, 0, 0, Y); k.cbox(2 * X + 0.1, 2 * Z + 0.1, 0, 0, 0, 7.2); k.floor(0, 0, X + 0.14, Z + 0.14, 0, Y); k.floor(0, Z + 0.45, 1.2, 0.24, 0, 0.18); k.anchor('tuer', 0, Y, Z); k.anchor('first', 0, 8.2, 0)


# ================================================================ Seetor: roter Lack, geschwungener Querbalken, Strohseil mit Papierstreifen
def tor_ost(k):
    k.aoR = 2.4; CX = 3.15; ST = TINT['stein']; R = lerp; seg = (16, 8, 5)[k.L]; SW = (0.055, 0.048, 0.045)
    def quer(role, y, hub, xe, hh, d, tint, n, schraeg=0.0):
        """geschwungener Balken: y Mitte unten, hub = Anhebung der Enden"""
        c = lambda x: y + hub * (abs(x) / xe) ** 2.4; xs = [-xe + 2 * xe * i / n for i in range(n + 1)]; f = lambda x, t: x + math.copysign(schraeg * t, x) * (abs(x) > xe - 1e-6)
        for a, b in zip(xs, xs[1:]):
            for s in (-1, 1): k.f(role, [(f(a, 0), c(a), s * d), (f(b, 0), c(b), s * d), (f(b, 1), c(b) + hh, s * d), (f(a, 1), c(a) + hh, s * d)], None, tint, (0, 0, s))
            k.f(role, [(f(a, 1), c(a) + hh, -d), (f(b, 1), c(b) + hh, -d), (f(b, 1), c(b) + hh, d), (f(a, 1), c(a) + hh, d)], None, mul(tint, 1.1), (0, 1, 0)); k.f(role, [(a, c(a), -d), (b, c(b), -d), (b, c(b), d), (a, c(a), d)], None, mul(tint, 0.7), (0, -1, 0))
        for s in (-1, 1): k.f(role, [(s * xe, c(xe), -d), (s * xe, c(xe), d), (f(s * xe, 1), c(xe) + hh, d), (f(s * xe, 1), c(xe) + hh, -d)], None, mul(tint, 0.9), (s, 0, 0))
    for s in (-1, 1):
        x = s * CX; k.lathe('stein', [(0.62, -2.5), (0.62, 0.16), (0.56, 0.26), (0.42, 0.30), (0.0, 0.31)] if k.L == 0 else [(0.60, -2.5), (0.58, 0.28), (0, 0.29)], seg, x, 0, tint=ST, hard=40)
        # Säule mit leichter Neigung nach innen, schwarzer Schuh
        n = (4, 2, 1)[k.L]; k.tube('holz', [(x - s * 0.22 * i / n, 0.28 + 5.95 * i / n, 0) for i in range(n + 1)], [0.335 - 0.05 * i / n for i in range(n + 1)], seg, LACK, False)
        k.lathe('holz', [(0.375, 0.28), (0.375, 0.95), (0.345, 1.02)], seg, x - s * 0.02, 0, tint=SW, hard=40)
        for zz in (-1, 1):                                       # Stützpfosten vorn und hinten
            if k.L == 2: k.beam('holz', (x, -0.8, zz * 1.15), (x - s * 0.06, 2.45, zz * 1.0), 0.30, 0.30, 0, LACK, '-y'); continue
            k.lathe('stein', [(0.36, -1.8), (0.36, 0.14), (0.0, 0.17)], (8, 5)[k.L], x, zz * 1.15, tint=mul(ST, 0.95), hard=40); k.tube('holz', [(x, 0.15, zz * 1.15), (x - s * 0.06, 2.35, zz * 1.0)], 0.15, (10, 6)[k.L], LACK, True); k.box('holz', x - s * 0.06, 2.42, zz * 1.0, 0.46, 0.10, 0.46, 0, SW)
            k.box('holz', x - s * 0.05, 1.75, zz * 0.62, 0.14, 0.24, 1.02, 0, LACK)
            k.ccirc(0.2, x, zz * 1.15, 2.4)
        k.ccirc(0.42, x, 0, 6.8)
    k.box('holz', 0, 4.98, 0, 7.7, 0.44, 0.22, 0.02 if k.L == 0 else 0, LACK)                                                      # Zugbalken
    if k.L < 2:
        for s in (-1, 1): k.box('holz', s * (CX - 0.18) + s * 0.36, 5.27, 0, 0.18, 0.14, 0.34, 0, SW); k.box('holz', s * (CX - 0.18) - s * 0.36, 5.27, 0, 0.18, 0.14, 0.34, 0, SW)
    quer('holz', 6.12, 0.20, 4.35, 0.36, 0.25, LACK, (10, 4, 2)[k.L], 0.06); quer('holz', 6.48, 0.30, 4.72, 0.24, 0.34, mul(LACK, 0.85), (10, 4, 2)[k.L], 0.10); quer('schiefer', 6.72, 0.34, 4.92, 0.13, 0.46, mul(NACHT, 0.8), (10, 4, 2)[k.L], 0.05)
    # Tafel mit Goldrahmen und Wellenrad
    if k.L < 2:
        k.box('holz', 0, 5.66, 0, 0.92, 0.92, 0.20, 0, SW)
        for g in (-1, 1):
            for q in (-1, 1): k.box('tuch', q * 0.43, 5.66, g * 0.115, 0.07, 0.92, 0.03, 0, GOLD); k.box('tuch', 0, 5.66 + q * 0.43, g * 0.115, 0.80, 0.07, 0.03, 0, GOLD)
            if k.L == 0:
                with k.at(0, 5.66, g * 0.104, ry=0 if g > 0 else PI):
                    for i in range(14): a, b = 2 * PI * i / 14, 2 * PI * (i + 1) / 14; k.f('tuch', [(math.cos(a) * 0.30, math.sin(a) * 0.30, 0), (math.cos(b) * 0.30, math.sin(b) * 0.30, 0), (math.cos(b) * 0.23, math.sin(b) * 0.23, 0), (math.cos(a) * 0.23, math.sin(a) * 0.23, 0)], None, GOLD, (0, 0, 1))
                    for q in (-1, 0, 1): k.f('tuch', [(-0.18, 0.09 * q - 0.02, 0), (0, 0.09 * q + 0.05, 0), (0.18, 0.09 * q - 0.02, 0), (0, 0.09 * q + 0.005, 0)], None, GOLD, (0, 0, 1))
        # Strohseil, in der Mitte dicker, mit gefalteten Papierstreifen und Quasten
        n = (12, 6)[k.L]; xs = [lerp(-CX + 0.12, CX - 0.12, i / n) for i in range(n + 1)]; sag = lambda x: 4.62 - 0.42 * (1 - (x / CX) ** 2); k.tube('tuch', [(x, sag(x), 0.0) for x in xs], [0.055 + 0.085 * (1 - (x / CX) ** 2) for x in xs], (8, 5)[k.L], ROPE, True)
        for x in (-1.9, -0.65, 0.65, 1.9):
            y = sag(x) - 0.08; q = [(0, 0), (0.13, -0.05), (0.02, -0.20), (0.15, -0.26), (0.04, -0.42), (0.17, -0.50)] if k.L == 0 else [(0, 0), (0.10, -0.50)]
            for (a, b), (c, d) in zip(q, q[1:]): k.f('tuch', [(x + a - 0.07, y + b, 0.04), (x + a + 0.07, y + b, 0.04), (x + c + 0.07, y + d, 0.05), (x + c - 0.07, y + d, 0.05)], None, WEISS, (0, 0, 1), True)
        for x in (-1.28, 0, 1.28) if k.L == 0 else (): y = sag(x) - 0.06; k.lathe('tuch', [(0.12, y - 0.50), (0.07, y - 0.18), (0.05, y)], 7, x, 0, tint=mul(ROPE, 1.15), hard=60, cap0=True)
    for s in (-1, 1): papierlaterne(k, s * 3.55, 4.80, 0, 0.23, 0.70, (0.95, 0.36, 0.18))
    k.anchor('mitte', 0, 0, 0); k.anchor('first', 0, 7.2, 0)


W6 = dict(welle=6)
MODELS = {
    'haus_ost_a': dict(fn=haus_ost_a, bud=(11000, 3000, 700), view=(0.50, 0.16), view2=(2.7, 0.36), shots=[((3.6, 1.9, 10.2), (-0.2, 2.9, 2), 50)], **W6),
    'haus_ost_b': dict(fn=haus_ost_b, bud=(9000, 2600, 600), view=(0.62, 0.18), view2=(2.2, 0.34), shots=[((3.4, 1.9, 9.0), (0, 2.3, 1.5), 50)], **W6),
    'speicher_ost': dict(fn=speicher_ost, bud=(8000, 2300, 500), view=(0.50, 0.18), view2=(2.6, 0.36), shots=[((3.2, 2.0, 9.6), (0, 2.8, 2.5), 50)], **W6),
    'tor_ost': dict(fn=tor_ost, bud=(5000, 1500, 400), view=(0.40, 0.10), view2=(2.6, 0.30), shots=[((2.4, 1.7, 8.0), (0, 4.2, 0), 54)], **W6),
}
