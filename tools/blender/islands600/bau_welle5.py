# Insel-Kit 6.0 – BAU, Welle 5: Pagodenhalle (drei Dächer mit geschwungener Traufe) und Denkmalsockel
from kitlib import *
from parts import *
from hausbau import *

ROT = (0.42, 0.070, 0.045)         # Lack: Säulen, Balken, Geländer
SPAR = (0.30, 0.060, 0.042)        # Sparren unter der Traufe
UNTER = (0.40, 0.29, 0.19)         # Schalung unter der Traufe
PAPIER = (0.86, 0.66, 0.38)        # Papierfenster (Rolle licht)
KALK = (0.80, 0.77, 0.70)
DUNKEL = (0.105, 0.072, 0.052)     # Fensterwerk, Sockelbalken
STIRN = (0.86, 0.80, 0.66)         # weiß gekalkte Sparrenstirn
RY = (0, PI / 2, PI, -PI / 2)      # Drehung je Seite: vorn, rechts, hinten, links


def dreh(s, a, d):
    """Seite s (0 vorn, 1 rechts, 2 hinten, 3 links): a = entlang der Traufe nach rechts, d = nach außen"""
    return ((a, d), (d, -a), (-a, -d), (-d, a))[s]


class Schwung:
    """Schwungdach über rechteckigem Grundriss. E/I = halbe Maße an Traufe/oben (x, z), y0 → y1, hub = Eckanhebung, fl = Ausladung der Ecke.
    giebel = (tg, gx): Fußwalmdach – ab dem Anteil tg läuft das Dach vorn und hinten mit fester Breite gx bis zum First weiter."""
    def __init__(s, E, I, y0, y1, hub, fl, giebel=None): s.E, s.I, s.y0, s.y1, s.hub, s.fl, s.g = E, I, y0, y1, hub, fl, giebel
    def halb(s, ax, t):
        if ax == 0 and s.g: return s.E[0] + (s.g[1] - s.E[0]) * t / s.g[0]
        return s.E[ax] + (s.I[ax] - s.E[ax]) * t
    def breite(s, seite, t):
        """halbe Länge der Dachfläche auf der Höhe t"""
        if s.g and seite % 2 == 0 and t > s.g[0]: return s.g[1] + s.fl * (1 - s.g[0]) ** 2
        return s.halb(seite % 2, t) + s.fl * (1 - t) ** 2
    def p(s, seite, u, t, dy=0.0, dd=0.0):
        """Punkt bei u ∈ −1 … 1 entlang der Traufe, t ∈ 0 … 1 bergauf; dy = Höhe darüber, dd = weiter außen"""
        w = abs(u); d = s.halb(1 - seite % 2, t) + s.fl * (1 - t) ** 2 * w ** 3 + dd; x, z = dreh(seite, u * s.breite(seite, t), d)
        return Vector((x, s.y0 + (s.y1 - s.y0) * (0.55 * t + 0.45 * t * t) + s.hub * w ** 3.2 * (1 - t) ** 2 + dy, z))
    def bei(s, seite, a, t, dy=0.0, dd=0.0): return s.p(seite, clamp(a / s.breite(seite, t), -1.0, 1.0), t, dy, dd)
    def n(s, seite, u, t):
        e = 0.01; n = (s.p(seite, min(1, u + e), t) - s.p(seite, max(-1, u - e), t)).cross(s.p(seite, u, min(1, t + e)) - s.p(seite, u, max(0, t - e))).normalized(); return n if n.y > 0 else -n
    def ende(s, seite, a, tm):
        """wie weit eine Rippe bei a bergauf läuft (bis zum Grat oder tm)"""
        a = abs(a)
        if a <= s.breite(seite, tm): return tm
        lo, hi = 0.0, tm
        for _ in range(24):
            m = (lo + hi) / 2
            if s.breite(seite, m) > a: lo = m
            else: hi = m
        return lo


def leiste(k, role, P, w, hh, tint, breit=None, unten=0):
    """Grat- oder Firstleiste entlang der Punkte P (aufrecht): gerundeter Rücken, breit = Faktor je Punkt, unten = so viele Abschnitte am Anfang bekommen eine Unterseite"""
    n = len(P); Q = []; pr = ((-0.5, -0.30), (-0.34, 0.80), (0.34, 0.80), (0.5, -0.30)) if k.L == 0 else ((-0.5, -0.30), (0.0, 1.0), (0.5, -0.30))
    for i in range(n):
        d = P[min(i + 1, n - 1)] - P[max(i - 1, 0)]; X = Vector((d.z, 0, -d.x)).normalized(); f = breit[i] if breit else 1.0; U = X.cross(d.normalized()); U = U if U.y > 0 else -U
        Q.append([(P[i] + X * (a * w * f) + U * (b * hh * f), (X * a * 1.7 + U * (0.35 + b)).normalized()) for a, b in pr])
    for i in range(n - 1):
        c = mul(tint, 1 + 0.10 * hs(k.id, 'lt', round(P[i].x, 1), round(P[i].z, 1), i))
        for j in range(len(pr) - 1):
            v = (Q[i][j], Q[i + 1][j], Q[i + 1][j + 1], Q[i][j + 1]); k.f(role, [x[0] for x in v], [x[1] for x in v], c)
        if i < unten: v = (Q[i][0], Q[i + 1][0], Q[i + 1][-1], Q[i][-1]); k.f(role, [x[0] for x in v], None, mul(c, 0.7), (0, -1, 0))
    if k.L < 2:
        for i, o in ((0, P[0] - P[1]), (n - 1, P[-1] - P[-2])):
            if not breit or breit[i] > 0.4: k.f(role, [q[0] for q in Q[i]], None, mul(tint, 0.8), o)


def sparr(k, a, b, A, w, hh, tint, stirn=None, seiten=True):
    """Sparren von a (außen) nach b (innen), Oberkante auf a/b, A = Richtung der Traufe"""
    A = A * (w / 2); D = Vector((0, hh, 0)); o = a - b
    k.f('holz', [a - A - D, a + A - D, b + A - D, b - A - D], None, tint, (0, -1, 0))
    for s in (-1, 1) if seiten else (): k.f('holz', [a + A * s, b + A * s, b + A * s - D, a + A * s - D], None, mul(tint, 0.9), A * s)
    k.f('tuch' if stirn == GOLD else 'holz', [a - A, a + A, a + A - D, a - A - D], None, stirn or tint, (o.x, 0, o.z))


def dach(k, S, key, W, yw, tm=1.0, dicke=0.20, rib=0.51, spar=0.60, tint=None):
    """Dachhaut, Rippen, Traufkante, Schalung, Sparren, Grate, Windglocken. W = halbe Wandmaße, yw = Höhe der Schalung an der Wand"""
    c0 = tint or TINT['schiefer']; nu, nt = ((8, 3), (6, 2), (3, 2))[k.L]; lip, inn = 0.07, -0.09
    us = [-1, -0.62, 0.62, 1] if k.L == 2 else [q * (1.32 - 0.32 * q * q) for q in (2 * i / nu - 1 for i in range(nu + 1))]
    for s in range(4):
        lang = S.g and s % 2 == 0; t1 = 1.0 if lang else tm; ts = [t1 * i / nt for i in range(nt + 1)]          # lang: Dachfläche bis zum First
        if lang: ts = [0.0, 0.25, S.g[0], 0.75, 1.0] if k.L == 0 else [0.0, S.g[0], 0.75, 1.0] if k.L == 1 else [0.0, S.g[0], 1.0]
        for j in range(len(ts) - 1):
            for i in range(nu):
                q = [(us[i], ts[j]), (us[i + 1], ts[j]), (us[i + 1], ts[j + 1]), (us[i], ts[j + 1])]
                k.f('schiefer', [S.p(s, *x) for x in q], [S.n(s, *x) for x in q], mul(c0, (0.80 if k.L == 0 else 0.92) * (1 + 0.08 * hs(key, s, i, j))))
        ax = s % 2; Wa, Wd = W[ax], W[1 - ax]; x, z = dreh(s, 1, 0); A = Vector((x, 0, z)); x, z = dreh(s, 0, 1); O = Vector((x, 0, z))
        def wand(u): x, z = dreh(s, u * Wa, Wd); return Vector((x, yw, z))
        # Traufkante: Ziegellippe und Brett, darunter die Schalung bis zur Wand
        for i in range(nu):
            a, b = us[i], us[i + 1]; e = lambda dy, dd=0.0: (S.p(s, a, 0, dy, dd), S.p(s, b, 0, dy, dd)); band = lambda r, u, v, c, o: k.f(r, [u[0], u[1], v[1], v[0]], None, c, o)
            if k.L == 0: band('schiefer', e(0), e(-lip), mul(c0, 0.55), O); band('holz', e(-lip), e(-dicke, inn), mul(ROT, 0.9), O)
            else: band('holz', e(0), e(-dicke, inn), mul(ROT, 0.7), O)
            band('holz', e(-dicke, inn), (wand(a), wand(b)), UNTER, (0, -1, 0))
        if k.L == 2: continue
        # Rippen aus Mönchziegeln, vorn mit rundem Stirnziegel
        E = S.breite(s, 0) - 0.16; n = max(2, int(round(2 * E / (rib if k.L == 0 else rib * 2)))); r, hr = (0.078, 0.082) if k.L == 0 else (0.13, 0.10)
        for i in range(n + 1):
            a = -E + 2 * E * i / n; te = S.ende(s, a, t1)
            if te < 0.05: continue
            m = max(1, int(round((4 if lang else 3) * te / t1))) if k.L == 0 else (2 if te > 0.7 * t1 else 1); P = []; c = mul(c0, 1 + 0.14 * hs(key, 'r', s, i))
            for j in range(m + 1): t = te * j / m; q = S.bei(s, a, t, 0.0, 0.035 if j == 0 else 0.0); N = S.n(s, clamp(a / S.breite(s, t), -1, 1), t); P.append((q - A * r, q + N * hr, q + A * r, (N * 0.45 - A).normalized(), N, (N * 0.45 + A).normalized()))
            for p, q in zip(P, P[1:]): k.f('schiefer', [p[0], p[1], q[1], q[0]], [p[3], p[4], q[4], q[3]], c); k.f('schiefer', [p[1], p[2], q[2], q[1]], [p[4], p[5], q[5], q[4]], c)
            if k.L == 0: q = S.bei(s, a, 0, 0.0, 0.04); k.f('schiefer', [q + A * (math.cos(v) * 0.095) + Vector((0, 0.005 + math.sin(v) * 0.095, 0)) for v in (0.12, PI * 0.5, PI - 0.12, PI * 1.5)], None, mul(c0, 1.25), O)
        if k.L: continue
        # Sparren mit gekalkter Stirn; vor der Ecke laufen sie auf den Gratsparren zu
        E = S.breite(s, 0) - 0.30; n = int(round(2 * E / spar))
        for i in range(n + 1):
            a = -E + 2 * E * i / n; f = max(0.0, (abs(a) - Wa) / (S.breite(s, 0) - Wa))
            if f > 0.80: continue
            q = S.bei(s, a, 0, -dicke - 0.005, inn - 0.05); x, z = dreh(s, a, lerp(Wd, S.halb(1 - ax, 0), f)); sparr(k, q, Vector((x, lerp(yw, q.y, f), z)), A, 0.095, 0.13, SPAR, STIRN, not S.g)
    if k.L == 2: return
    # Grate mit hochgezogener Spitze, Gratsparren, Windglocke
    for s in (0, 2):
        for u in (-1, 1):
            ng = (5, 3)[k.L]; te = min(tm, S.g[0]) if S.g else tm; e = S.p(s, u, 0); D = Vector((math.copysign(1, e.x), 0, math.copysign(1, e.z))).normalized(); P = [S.p(s, u, te * i / ng, 0.03) for i in range(ng + 1)]
            if k.L: leiste(k, 'schiefer', [e + D * 0.30 + Vector((0, 0.38, 0))] + P, 0.25, 0.21, mul(c0, 0.94), [0.3] + [1.0] * len(P), 1); continue
            leiste(k, 'schiefer', [e + D * 0.34 + Vector((0, 0.44, 0)), e + D * 0.19 + Vector((0, 0.17, 0))] + P, 0.25, 0.21, mul(c0, 0.94), [0.22, 0.66] + [1.0] * len(P), 3)
            b = Vector((math.copysign(W[0], e.x), yw - 0.02, math.copysign(W[1], e.z))); a = e - D * 0.13 + Vector((0, -dicke, 0)); sparr(k, a, b, Vector((D.z, 0, -D.x)), 0.17, 0.20, SPAR, GOLD)
            g = a + D * 0.02 + Vector((0, -0.20, 0)); k.lathe('tuch', [(0.085, g.y - 0.33), (0.06, g.y - 0.22), (0.0, g.y - 0.12)], 6, g.x, g.z, tint=GOLD, hard=80, cap0=True); k.beam('tuch', (g.x, g.y + 0.01, g.z), (g.x, g.y - 0.14, g.z), 0.016, 0.016, 0, IRON, '-y +y')
            k.f('tuch', [(g.x - 0.045, g.y - 0.52, g.z), (g.x + 0.045, g.y - 0.52, g.z), (g.x + 0.02, g.y - 0.33, g.z), (g.x - 0.02, g.y - 0.33, g.z)], None, mul(GOLD, 0.8), (0, 0, 1), True)


def schiebe(k, S, u, v, w, hh, n, reihen=4, fuss=0.0, tint=DUNKEL, tief=True):
    """Schiebefelder mit Papier: n Felder nebeneinander, dunkles Stabwerk; fuss = Höhe des Holzfelds unten; tief = Rahmen mit Seitenflächen"""
    with k.on(S, u, v):
        if k.L == 2: k.f('licht', [(-w / 2, fuss, 0.02), (w / 2, fuss, 0.02), (w / 2, hh, 0.02), (-w / 2, hh, 0.02)], None, mul(PAPIER, 0.8), (0, 0, 1)); return
        k.ashlar('holz', 0, hh / 2, w + 0.10, hh + 0.10, 0.02, 0, mul(tint, 0.8), 0.0, sides='')
        for i in range(n):
            b = w / n; x = -w / 2 + b * (i + 0.5); z = 0.035 + (0.03 if i % 2 and k.L == 0 else 0); r = 0.05; f = fuss + r
            k.f('licht', [(x - b / 2 + r, f, z), (x + b / 2 - r, f, z), (x + b / 2 - r, hh - r, z), (x - b / 2 + r, hh - r, z)], None, mul(PAPIER, 1 + 0.10 * hs(k.id, 'pp', round(u, 1), i)), (0, 0, 1))
            if k.L: k.ashlar('holz', x, lerp(f, hh, 0.5), b, 0.05, z + 0.02, 0, tint, z, sides=''); continue
            for t in (-1, 1): k.ashlar('holz', x + t * (b / 2 - r / 2), hh / 2, r, hh, z + (0.04 if tief else 0.022), 0, tint, 0.0, sides='lr' if tief else '')
            for y in (r / 2, hh - r / 2): k.ashlar('holz', x, y, b - 2 * r, r, z + (0.04 if tief else 0.022), 0, tint, z - 0.005, sides='tb' if tief else '')
            if fuss: k.ashlar('holz', x, fuss / 2 + r / 2, b - 2 * r, fuss, z + 0.02, 0, mul(tint, 1.7), 0.0, sides='t')
            for j in range(1, reihen): k.ashlar('holz', x, lerp(f, hh - r, j / reihen), b - 2 * r, 0.022, z + 0.014, 0, tint, z, sides='')
            for j in (1, 2): k.ashlar('holz', x - b / 2 + r + (b - 2 * r) * j / 3, (f + hh - r) / 2, 0.022, hh - r - f, z + 0.017, 0, tint, z, sides='')


def geschoss(k, W, y0, y1, posten, kopf):
    """Wandring: heller Putz, rote Ständer an den Rasterstellen posten[Achse], Schwelle und Rähm; kopf = Unterkante des Rähms"""
    Ss = band_walls(k, 'putz', rect(-W[0], W[0], -W[1], W[1]), y0, y1, tint=KALK)
    if k.L == 2: return Ss
    for s, S in enumerate(Ss):
        with k.on(S, S.L / 2, 0): k.ashlar('holz', 0, y0 + 0.10, S.L, 0.20, 0.09, 0.02, DUNKEL, -0.02, sides='t'); k.ashlar('holz', 0, kopf + 0.10, S.L, 0.20, 0.10, 0.02, ROT, -0.02, sides='tb' if k.L == 0 else 'b')
        for a in posten[s % 2]:
            with k.on(S, S.L / 2 + a, 0): k.ashlar('holz', 0, (y0 + kopf) / 2, 0.20, kopf - y0, 0.125, 0.02, ROT, -0.02, sides='lr')
    for sx in (-1, 1):
        for sz in (-1, 1): k.box('holz', sx * (W[0] - 0.02), (y0 + y1) / 2, sz * (W[1] - 0.02), 0.30, y1 - y0, 0.30, 0.03 if k.L == 0 else 0, ROT, '-y +y')
    return Ss


def konsole(k, x, y, z, seite, gross=1.0):
    """Konsolstapel über einer Säule: Klotz, Arm entlang der Traufe, Arm nach außen, zwei kleine Klötze"""
    with k.at(x, y, z, ry=RY[seite], s=gross):
        k.box('holz', 0, 0.06, 0, 0.34, 0.12, 0.34, 0, mul(ROT, 0.85), '+y', top=(1.25, 1.25))
        if k.L: return
        k.box('holz', 0, 0.175, 0, 0.92, 0.11, 0.13, 0, ROT, '+y'); k.box('holz', 0, 0.170, 0.12, 0.13, 0.11, 0.74, 0, ROT, '+y -z')
        for q in (-0.38, 0.38): k.box('holz', q, 0.265, 0, 0.17, 0.07, 0.17, 0, mul(ROT, 0.85), '+y -y -z')
        k.f('holz', [(-0.055, 0.125, 0.494), (0.055, 0.125, 0.494), (0.055, 0.215, 0.494), (-0.055, 0.215, 0.494)], None, STIRN, (0, 0, 1))


def gelaender(k, X, Z, y, hh=0.58):
    """rotes Umlaufgeländer mit überstehenden Holmen und Knäufen"""
    if k.L == 2: return
    for s in range(4):
        a, d = (X, Z) if s % 2 == 0 else (Z, X)
        with k.at(0, y + 0.016 * (s % 2), 0, ry=RY[s]):
            for yy, h2, w2, ue in ((hh, 0.075, 0.085, 0.20), (hh * 0.62, 0.05, 0.05, 0.0), (hh * 0.24, 0.05, 0.05, 0.0)) if k.L == 0 else ((hh, 0.08, 0.08, 0.18), (hh * 0.4, 0.06, 0.05, 0.0)): k.box('holz', 0, yy, d, 2 * a + 2 * ue, h2, w2, 0, ROT, '' if ue else '-x +x')
            n = max(2, int(round(2 * a / 1.25))) if k.L == 0 else 2
            for i in range(n):                                  # der letzte Pfosten gehört der nächsten Seite
                x = -a + 2 * a * i / n; e = 0.12 if i == 0 else -0.04; k.box('holz', x, (hh + e) / 2, d, 0.10, hh + e, 0.10, 0, ROT, '-y' if i == 0 else '-y +y')
                if i == 0 and k.L == 0: k.lathe('tuch', [(0.045, hh + 0.12), (0.075, hh + 0.18), (0.05, hh + 0.25), (0, hh + 0.31)], 6, x, d, tint=GOLD, hard=80)


def pagode600(k):
    Y = 0.72; TX, TZ = 6.5, 5.5; ST = TINT['stein']; KO = TINT['koralle']; k.moss = 0.25; k.aoR = 2.8
    # ---- Terrasse: Quaderreihen, Deckplatte, Belag
    P = rect(-TX, TX, -TZ, TZ); k.mould('stein', P, [(0, -2.5), (0, 0.52)], True, mul(ST, 0.62 if k.L == 0 else 0.95))
    if k.L == 0:
        for s in range(4):
            S = wallseg(*P[s], *P[(s + 1) % 4])
            for lay in range(2):
                n = int(round(S.L / 1.3)); e = [0.0] + [(i + 0.5 * (lay % 2) + hs('te', s, lay, i) * 0.16) * S.L / n for i in range(1 - lay, n)] + [S.L]
                for i in range(len(e) - 1):
                    with k.on(S, (e[i] + e[i + 1]) / 2, 0.30 - 0.43 * lay): k.ashlar('stein', 0, 0, e[i + 1] - e[i] - 0.018, 0.414, 0.05 + 0.012 * hs('to', s, lay, i) if lay == 0 else 0.022, 0.045 * (lay == 0), mul(ST, 1 + 0.15 * hs('tc', s, lay, i)), 0.0, 0.006, sides='')
    k.mould('koralle', P, [(-0.02, 0.50), (0.08, 0.52), (0.10, 0.56), (0.10, 0.68), (0.06, Y), (-0.42, Y)] if k.L == 0 else [(0, 0.5), (0.10, 0.54), (0.08, Y), (-0.42, Y)] if k.L == 1 else [(0, 0.5), (0.08, Y)], True, mul(KO, 0.95))
    bx, bz, yb = (TX + 0.08, TZ + 0.08, Y) if k.L == 2 else (TX - 0.42, TZ - 0.42, Y - 0.02 if k.L == 0 else Y); k.f('stein', [(-bx, yb, bz), (bx, yb, bz), (bx, yb, -bz), (-bx, yb, -bz)], None, mul(ST, 0.55 if k.L == 0 else 1), (0, 1, 0))
    if k.L == 0:
        nx, nz = 10, 8; g = 0.012
        for i in range(nx):
            for j in range(nz):
                x0, x1 = -bx + 2 * bx * i / nx, -bx + 2 * bx * (i + 1) / nx; z0, z1 = -bz + 2 * bz * j / nz, -bz + 2 * bz * (j + 1) / nz
                if max(abs(x0), abs(x1)) < 3.85 and max(abs(z0), abs(z1)) < 2.9: continue
                y = Y + 0.006 * hs('bl', i, j); k.f('stein', [(x0 + g, y, z1 - g), (x1 - g, y, z1 - g), (x1 - g, y, z0 + g), (x0 + g, y, z0 + g)], None, mul(ST, 1.08 + 0.15 * hs('bc', i, j)), (0, 1, 0))
    # Treppe mit Wangen und Steinlaternen
    run = 0.36; zt = TZ + 0.10; ze = zt + 3 * run; steps(k, 'stein', 0, ze, 3.2, 3, 0.18, run, tint=mul(ST, 1.06), sides='-x +x')
    for s in (-1, 1):
        k.box('koralle', s * 1.84, -0.35, (zt + ze) / 2 - 0.03, 0.46, 1.85, ze - zt + 0.10, 0.045 if k.L == 0 else 0, mul(KO, 0.9), '-y -z'); lx, lz, ly = s * 1.84, ze - 0.26, 0.575; sg = 6 if k.L == 0 else 4; c = mul(ST, 1.02); k.ccirc(0.3, lx, lz, 1.95)
        if k.L == 2: k.box('stein', lx, ly + 0.55, lz, 0.32, 1.1, 0.32, 0, c, '-y'); continue
        k.lathe('stein', [(0.21, ly), (0.21, ly + 0.08), (0.11, ly + 0.15), (0.095, ly + 0.55), (0.21, ly + 0.63), (0.21, ly + 0.70)] if k.L == 0 else [(0.18, ly), (0.10, ly + 0.15), (0.10, ly + 0.55), (0.20, ly + 0.7)], sg, lx, lz, tint=c, flat=True, cap1=True)
        k.lathe('licht', [(0.135, ly + 0.70), (0.135, ly + 0.98)], sg, lx, lz, tint=mul(PAPIER, 0.9), flat=True)
        if k.L == 0: [k.box('stein', lx + math.sin(2 * PI * i / 6) * 0.145, ly + 0.84, lz + math.cos(2 * PI * i / 6) * 0.145, 0.045, 0.28, 0.045, 0, c, '-y +y') for i in range(6)]
        k.lathe('stein', [(0.16, ly + 0.96), (0.33, ly + 0.98), (0.33, ly + 1.03), (0.20, ly + 1.12), (0.07, ly + 1.22), (0.08, ly + 1.29), (0.0, ly + 1.38)] if k.L == 0 else [(0.30, ly + 0.97), (0.10, ly + 1.2), (0, ly + 1.35)], sg, lx, lz, tint=c, flat=True, hard=20, cap0=True)
    # ---- Umgang: Säulen auf Steinbasen, Riegel, Konsolen, Pfette
    CX, CZ = 5.05, 4.10; yk = 3.46; col = [(x, s * CZ, 0 if s > 0 else 2) for s in (1, -1) for x in (-CX, -3.25, -1.45, 1.45, 3.25, CX)] + [(s * CX, z, 1 if s > 0 else 3) for s in (1, -1) for z in (-1.37, 1.37)]
    for x, z, s in col:
        k.lathe('holz', [(0.172, Y + 0.10), (0.176, 1.7), (0.152, yk)] if k.L == 0 else [(0.17, Y), (0.155, yk)], (8, 6, 4)[k.L], x, z, tint=ROT, flat=k.L == 2)
        if k.L == 0: k.lathe('koralle', [(0.28, Y - 0.01), (0.28, Y + 0.07), (0.17, Y + 0.14)], 8, x, z, hard=40, tint=mul(KO, 0.9)); k.lathe('tuch', [(0.170, 3.03), (0.168, 3.18)], 8, x, z, tint=GOLD, hard=80)
        k.ccirc(0.2, x, z, 3.9)
        if k.L < 2: konsole(k, x, yk + 0.02, z, s)
    for s in range(4):
        a, d = (CX, CZ) if s % 2 == 0 else (CZ, CX)
        with k.at(0, 0.016 * (s % 2), 0, ry=RY[s]):
            k.box('holz', 0, yk - 0.13, d, 2 * a + (0.5 if k.L < 2 else 0), 0.24, 0.17, 0, ROT, '' if k.L < 2 else '-x +x')
            if k.L == 2: continue
            k.box('holz', 0, 2.90, d, 2 * a + (0.62 if k.L == 0 else 0), 0.15, 0.10, 0, mul(ROT, 0.9), '' if k.L == 0 else '-x +x'); k.box('holz', 0, yk + 0.43, d, 2 * a + 0.7, 0.22, 0.16, 0, mul(ROT, 0.8), '+y')
            if k.L == 0:                                       # Stirnbeschläge der überstehenden Riegel
                for t in (-1, 1): k.box('tuch', t * (a + 0.315), 2.90, d, 0.03, 0.11, 0.07, 0, GOLD, '-x' if t > 0 else '+x')
    # ---- Halle unten: Schiebetür vorn, Papierfenster ringsum
    W1 = (3.90, 2.95); S1 = Schwung((6.25, 5.28), (3.2, 2.4), 4.02, 6.10, 0.62, 0.24); Ss = geschoss(k, W1, Y, 4.60, ((-1.45, 1.45), (0.0,)), 3.36)
    for s, S in enumerate(Ss):
        L = S.L / 2; feld = ((-2.62, 1.90, 2), (2.62, 1.90, 2)) if s % 2 == 0 else ((-1.45, 2.20, 3), (1.45, 2.20, 3))
        if s % 2 == 0: schiebe(k, S, L, Y + 0.20, 2.62, 2.36, 4, 5, 0.62)
        for a, w, n in feld:
            schiebe(k, S, L + a, Y + 0.86, w, 1.62, n, 4)
            if k.L == 0:                                       # Riegel unter den Fenstern
                with k.on(S, L + a, 0): k.ashlar('holz', 0, Y + 0.73, w + 0.42, 0.13, 0.085, 0.015, DUNKEL, -0.02, sides='tb')
    if k.L < 2: k.box('holz', 0, Y + 0.08, W1[1] + 0.16, 3.0, 0.16, 0.34, 0.02 if k.L == 0 else 0, DUNKEL, '-y -z')          # Türschwelle
    dach(k, S1, 'd1', W1, 4.50)
    # Papierlaternen links und rechts der Tür
    for s in (-1, 1):
        x, z, yb = s * 1.45, W1[1] + 0.46, 2.32; k.lamp(x, yb + 0.28, z)
        if k.L == 2: k.box('licht', x, yb + 0.28, z, 0.32, 0.5, 0.32, 0, PAPIER); continue
        k.lathe('licht', [(0.10, yb + 0.03), (0.175, yb + 0.12), (0.20, yb + 0.28), (0.175, yb + 0.44), (0.10, yb + 0.53)] if k.L == 0 else [(0.10, yb + 0.03), (0.2, yb + 0.28), (0.10, yb + 0.53)], (9, 5)[k.L], x, z, tint=(0.95, 0.52, 0.24), hard=60)
        for y0, y1 in ((yb - 0.02, yb + 0.04), (yb + 0.52, yb + 0.58)): k.lathe('tuch', [(0.0, y0), (0.115, y0), (0.115, y1), (0.0, y1)], (9, 5)[k.L], x, z, tint=IRON, hard=40)
        k.beam('holz', (x, yb + 0.80, W1[1] + 0.05), (x, yb + 0.80, z + 0.10), 0.07, 0.09, 0, ROT); k.beam('tuch', (x, yb + 0.57, z), (x, yb + 0.78, z), 0.02, 0.02, 0, IRON, '-y +y')
        if k.L == 0: k.beam('holz', (x, yb + 0.42, W1[1] + 0.10), (x, yb + 0.78, W1[1] + 0.36), 0.05, 0.06, 0, ROT, '-y +y'); [k.f('tuch', [(x + q - 0.012, yb - 0.22, z), (x + q + 0.012, yb - 0.22, z), (x + q + 0.012, yb - 0.02, z), (x + q - 0.012, yb - 0.02, z)], None, (0.5, 0.06, 0.04), (0, 0, 1), True) for q in (-0.03, 0.0, 0.03)]
    # ---- Mittelgeschoss mit Umlauf
    W2 = (3.0, 2.2); Y2 = 6.24; k.box('holz', 0, 5.82, 0, 6.7, 0.62, 5.1, 0, DUNKEL, '-y +y'); k.box('holz', 0, Y2 - 0.06, 0, 7.5, 0.13, 5.9, 0.02 if k.L == 0 else 0, mul(ROT, 0.8)); gelaender(k, 3.66, 2.86, Y2)
    if k.L == 0:
        for s in range(4):
            a, d, n = (3.35, 2.55, 6) if s % 2 == 0 else (2.55, 3.35, 4)
            with k.at(0, 0, 0, ry=RY[s]): [k.box('holz', -a + 2 * a * (i + 0.5) / n, Y2 - 0.22, d + 0.14, 0.14, 0.18, 0.34, 0, ROT, '+y -z') for i in range(n)]
    S2 = Schwung((4.85, 4.05), (2.35, 1.6), 7.70, 9.46, 0.56, 0.22); Ss = geschoss(k, W2, Y2, 8.12, ((-1.05, 1.05), (0.0,)), 7.34)
    for s, S in enumerate(Ss):
        for a in (-2.0, 0, 2.0) if s % 2 == 0 else (-1.06, 1.06): schiebe(k, S, S.L / 2 + a, Y2 + 0.24, 1.60 if s % 2 == 0 else 1.66, 0.82, 2, 3, tief=False)
        if k.L == 0:
            for a in ((-1.05, 1.05) if s % 2 == 0 else (0.0,)): x, z = dreh(s, a, W2[1 - s % 2] + 0.04); konsole(k, x, 7.55, z, s, 0.85)
    dach(k, S2, 'd2', W2, 8.04, rib=0.47)
    # ---- Obergeschoss unter dem Fußwalmdach
    W3 = (2.15, 1.40); Y3 = 9.62; k.box('holz', 0, 9.30, 0, 5.0, 0.50, 3.5, 0, DUNKEL, '-y +y'); k.box('holz', 0, Y3 - 0.05, 0, 5.36, 0.11, 3.86, 0.02 if k.L == 0 else 0, mul(ROT, 0.8))
    tg, gx = 0.5, 2.32; S3 = Schwung((3.92, 3.20), (gx, 0.0), 10.70, 13.02, 0.54, 0.20, (tg, gx)); Ss = geschoss(k, W3, Y3, 11.10, ((-0.72, 0.72), ()), 10.38)
    for s, S in enumerate(Ss):
        for a in (-1.40, 0, 1.40) if s % 2 == 0 else (0,): schiebe(k, S, S.L / 2 + a, Y3 + 0.22, 1.06 if s % 2 == 0 else 1.9, 0.48, 1 if s % 2 == 0 else 2, 2, tief=False)
    tw = tg + 0.10; dach(k, S3, 'd3', W3, 11.02, tm=tw, rib=0.47); giebel(k, S3, tw)
    # ---- Kollision, Laufflächen, Anker
    k.cbox(2 * TX, 2 * TZ, 0, 0, 0, Y); k.cbox(2 * W1[0] + 0.2, 2 * W1[1] + 0.2, 0, 0, 0, 5.6); k.cbox(6.7, 5.1, 0, 0, 0, 9.0); k.cbox(5.0, 3.5, 0, 0, 0, 13.0)
    for s in (-1, 1): k.cbox(0.48, ze - zt + 0.1, s * 1.84, (zt + ze) / 2 - 0.03, 0, 0.58)
    k.floor(0, 0, TX, TZ, 0, Y); k.floor(0, (zt + ze) / 2, 1.58, (ze - zt) / 2, 0, Y, 0.0); k.anchor('tuer', 0, Y, W1[1] + 0.35); k.anchor('first', 0, 13.4, 0)


def giebel(k, S, tw, fisch=True, farbe=None):
    """Giebelfelder, Windbretter, Kehlgrate und First des Fußwalmdachs"""
    tg = S.g[0]; c0 = farbe or TINT['schiefer']; bx = S.breite(0, 1.0); xw = S.halb(0, tw) + 0.02; nt = (5, 3, 1)[k.L]; T = [lerp(tg, 1.0, i / nt) for i in range(nt + 1)]; Tw = [lerp(tw, 1.0, i / nt) for i in range(nt + 1)]; hh = 0.30
    def q(g, t, x, dy=0.0): p = S.bei(0, abs(x), t); return Vector((x, p.y + dy, g * p.z))                # Punkt der Dachfläche vorn (g = 1) oder hinten (−1)
    for sx in (-1, 1):
        k.f('putz', [q(1, t, sx * xw, 0.01 if t > tw else -0.12) for t in Tw] + [q(-1, t, sx * xw, 0.01 if t > tw else -0.12) for t in Tw[::-1][1:]], None, KALK, (sx, 0, 0))
        if k.L < 2:
            yb, yt = q(0, tw, xw).y, S.y1
            with k.at(sx * xw, 0, 0, ry=sx * PI / 2):
                k.ashlar('holz', 0, yb + 0.16, 2 * S.halb(1, tw + 0.07), 0.15, 0.07, 0, ROT, -0.01, sides='tb'); k.ashlar('holz', 0, (yb + yt) / 2 + 0.05, 0.15, yt - yb - 0.35, 0.085, 0, ROT, -0.01, sides='lr')
                if k.L == 0: [k.ashlar('holz', t * 0.50, yb + 0.41, 0.09, 0.36, 0.05, 0, DUNKEL, -0.01, sides='lr') for t in (-1, 1)]; k.ashlar('holz', 0, yb + 0.62, 0.98, 0.10, 0.06, 0, ROT, -0.01, sides='tb')
        for g in (-1, 1):
            x0, x1 = sx * (xw - 0.02), sx * (bx + 0.004); x2 = x1 - sx * 0.07; band = lambda r, u, v, c, o: k.f(r, [u[0], u[1], v[1], v[0]], None, c, o)
            for a, b in zip(T, T[1:]):                         # Untersicht des Überstands und Windbrett
                e = lambda x, dy: (q(g, a, x, dy), q(g, b, x, dy)); band('holz', e(x0, -0.07), e(x1, -0.07), UNTER, (0, -1, -g * 0.4)); band('holz', e(x1, 0.02), e(x1, -hh), mul(ROT, 0.95), (sx, 0, 0))
                if k.L < 2: band('holz', e(x2, -0.05), e(x2, -hh), mul(ROT, 0.6), (-sx, 0, 0)); band('holz', e(x1, -hh), e(x2, -hh), mul(ROT, 0.6), (0, -1, 0))
                if k.L == 0: band('tuch', e(x1 + sx * 0.006, -hh + 0.045), e(x1 + sx * 0.006, -hh + 0.085), GOLD, (sx, 0, 0))
            if k.L < 2:
                m = (4, 2)[k.L]; P = [S.bei(0, sx * (bx - 0.12), lerp(tg + 0.02, 0.98, i / m), 0.02) for i in range(m + 1)]; P = [Vector((p.x, p.y, g * p.z)) for p in P]
                if k.L == 0: leiste(k, 'schiefer', [P[0] + Vector((0, 0.13, g * 0.22))] + P, 0.24, 0.20, mul(c0, 0.94), [0.35] + [1.0] * len(P), 1)
                else: leiste(k, 'schiefer', P, 0.24, 0.20, mul(c0, 0.94))
        if k.L == 0:                                            # Giebelzier: hängende Welle
            with k.at(sx * (bx + 0.012), S.y1 - 0.30, 0, ry=sx * PI / 2): scheibe(k, 'tuch', [(-0.10, 0.06), (-0.26, -0.10), (-0.20, -0.27), (-0.07, -0.24), (0.0, -0.46), (0.07, -0.24), (0.20, -0.27), (0.26, -0.10), (0.10, 0.06)], 0.0, 0.05, GOLD, back=False)
    # First: Schichten, zu den Enden leicht steigend
    m = (8, 2, 1)[k.L]; X = bx + 0.10; hb = lambda x: 0.16 * (abs(x) / X) ** 2.2; xs = [lerp(-X, X, i / m) for i in range(m + 1)]
    pr = [(-0.20, -0.22), (-0.15, 0.26), (-0.21, 0.28), (-0.21, 0.35), (0.0, 0.46), (0.21, 0.35), (0.21, 0.28), (0.15, 0.26), (0.20, -0.22)] if k.L == 0 else [(-0.19, -0.22), (-0.17, 0.34), (0.0, 0.45), (0.17, 0.34), (0.19, -0.22)] if k.L == 1 else [(-0.19, -0.22), (0.0, 0.45), (0.19, -0.22)]
    f = lambda x, z, y: (x, S.y1 + y + hb(x), z)
    for x0, x1 in zip(xs, xs[1:]):
        for (z0, y0), (z1, y1) in zip(pr, pr[1:]): zm = (z0 + z1) / 2; k.f('schiefer', [f(x0, z0, y0), f(x1, z0, y0), f(x1, z1, y1), f(x0, z1, y1)], None, c0, (0, 0.35 if y0 > 0.3 and y1 > 0.3 else 0.0, zm))
    for s in (-1, 1):
        k.f('schiefer', [f(s * X, z, y) for z, y in pr], None, mul(c0, 0.8), (s, 0, 0))
        if k.L == 0:
            with k.at(s * (X + 0.004), S.y1 + 0.24, 0, ry=s * PI / 2): scheibe(k, 'tuch', [(math.cos(2 * PI * i / 10) * 0.15, math.sin(2 * PI * i / 10) * 0.15) for i in range(10)], 0.0, 0.035, GOLD, back=False)
        if not fisch: continue
        # goldener Wellenschweif: Kopf nach innen, Flosse nach außen oben
        w = ([(0.34, 0.0), (0.40, 0.16), (0.30, 0.30), (0.12, 0.36), (0.02, 0.50), (0.04, 0.70), (0.16, 0.86), (0.05, 0.90), (-0.02, 1.06), (-0.12, 0.88), (-0.30, 0.94), (-0.20, 0.76), (-0.26, 0.50), (-0.22, 0.24), (-0.12, 0.0)],
             [(0.36, 0.0), (0.38, 0.26), (0.03, 0.46), (0.10, 0.86), (-0.02, 1.06), (-0.27, 0.92), (-0.24, 0.3), (-0.12, 0.0)], [(0.34, 0.0), (0.0, 0.5), (-0.02, 1.06), (-0.26, 0.6), (-0.12, 0.0)])[k.L]; z = 0.075
        with k.at(s * (X - 0.30), S.y1 + 0.40 + hb(X - 0.3), 0, ry=0 if s < 0 else PI):
            scheibe(k, 'tuch', w, -z, z, GOLD, dark=0.7, rim=k.L < 2)
            if k.L == 0:
                for g in (-1, 1): k.f('tuch', [(0.20, 0.10, g * (z + 0.05)), (0.02, 0.34, g * (z + 0.004)), (-0.16, 0.46, g * (z + 0.05)), (-0.10, 0.20, g * (z + 0.09))], None, mul(GOLD, 1.15), (0, 0.2, g), True); k.box('tuch', 0.27, 0.20, g * (z + 0.012), 0.05, 0.05, 0.03, 0, IRON)


# ================================================================ Denkmalsockel (die Figur setzt das Spiel obenauf)
def denkmal600(k):
    M = TINT['marmor']; ST = TINT['stein']; k.moss = 0.35; k.aoR = 1.6; Q = lambda a: rect(-a, a, -a, a)
    # Stufen: einzelne Blöcke mit gefaster Kante
    for i, (a, y0, y1) in enumerate(((1.70, -2.5, 0.22), (1.42, 0.10, 0.44))):
        if k.L: k.mould('stein', Q(a), [(0, y0), (0, y1), (-0.40, y1)], True, ST); continue
        k.mould('stein', Q(a), [(-0.03, y0), (-0.03, y1 - 0.02), (-0.5, y1 - 0.02)], True, mul(ST, 0.5)); d = 0.44; yb = max(y0, y1 - 0.62)
        for s in range(4):                                      # drei Blöcke je Seite, reihum versetzt
            e = [-a, -a + 0.95 + 0.1 * hs('de', i, s), 0.35 + 0.2 * hs('df', i, s), a - d]
            with k.at(0, 0, 0, ry=RY[s]): [k.box('stein', (e[j] + e[j + 1]) / 2, (y1 + yb) / 2, a - d / 2, e[j + 1] - e[j] - 0.012, y1 - yb, d, 0.03, mul(ST, 1.03 + 0.14 * hs('dc', i, s, j)), '-y -z', j=0.006) for j in range(3)]
    # Sockelprofil, Schaft, Gesims: eine Linie, oben eben auf 2,20
    a = 0.80; fuss = ([(0.33, 0.43), (0.33, 0.62), (0.31, 0.65), (0.25, 0.66), (0.245, 0.70), (0.20, 0.735), (0.13, 0.755), (0.10, 0.80), (0.055, 0.845), (0.05, 0.88), (0.02, 0.90)], [(0.33, 0.43), (0.33, 0.64), (0.25, 0.66), (0.20, 0.735), (0.10, 0.78), (0.02, 0.89)], [(0.33, 0.43), (0.33, 0.62)])[k.L]
    ge = ([(0.0, 1.74), (0.03, 1.755), (0.045, 1.785), (0.03, 1.815), (0.03, 1.86), (0.05, 1.87), (0.06, 1.92), (0.095, 1.975), (0.135, 2.0), (0.14, 2.03), (0.15, 2.035), (0.15, 2.17), (0.125, 2.20)], [(0.0, 1.75), (0.04, 1.77), (0.03, 1.86), (0.06, 1.91), (0.135, 2.0), (0.15, 2.035), (0.15, 2.17), (0.125, 2.20)], [(0.0, 1.78), (0.15, 2.02), (0.15, 2.20)])[k.L]
    k.mould('marmor', Q(a), fuss + ge, True, M); o = a + ge[-1][0]; k.f('marmor', [(-o, 2.20, o), (o, 2.20, o), (o, 2.20, -o), (-o, 2.20, -o)], None, M, (0, 1, 0))
    if k.L == 2: k.f('tuch', [(-0.26, 1.05, a + 0.10), (0.26, 1.05, a + 0.10), (0.26, 1.58, a + 0.05), (-0.26, 1.58, a + 0.05)], None, (0.10, 0.17, 0.23), (0, 0, 1))
    else:
        for sx in (-1, 1):                                      # Ecklisenen mit Fuß und Kopf
            for sz in (-1, 1):
                c = 0.70; k.box('marmor', sx * c, 1.32, sz * c, 0.27, 0.90, 0.27, 0.025 if k.L == 0 else 0, mul(M, 1.03), '-y +y')
                for y, hh in ((0.93, 0.10), (1.70, 0.09)): k.box('marmor', sx * c, y, sz * c, 0.315, hh, 0.315, 0.02 if k.L == 0 else 0, M)
        for s in range(4):
            with k.at(0, 0, 0, ry=RY[s]), k.at(0, 0, a + 0.014):
                if s == 0: kartusche(k, 1.31); continue
                if k.L: k.ashlar('marmor', 0, 1.31, 0.86, 0.62, 0.02, 0, mul(M, 0.93), 0.0, sides=''); continue
                for t in (-1, 1): k.ashlar('marmor', t * 0.46, 1.31, 0.05, 0.70, 0.035, 0.012, M, -0.01); k.ashlar('marmor', 0, 1.31 + t * 0.325, 0.87, 0.05, 0.033, 0.012, M, -0.01, sides='tb')
                if s == 2: tafel(k, M)
                else: kranz(k, 1.31, M)
    k.cbox(3.4, 3.4, 0, 0, 0, 0.22); k.cbox(2.84, 2.84, 0, 0, 0, 0.44); k.cbox(2.26, 2.26, 0, 0, 0, 0.66); k.cbox(1.9, 1.9, 0, 0, 0, 2.2); k.anchor('figur', 0, 2.20, 0)


def kartusche(k, m):
    """Wappenkartusche: Rollwerkrahmen, Schild, Krone über Wellen"""
    M = TINT['marmor']; fld = (0.05, 0.11, 0.17); schild = [(-0.27, 0.27), (0.0, 0.31), (0.27, 0.27)] + [(0.285 * math.cos(v), -0.02 + 0.33 * math.sin(v)) for v in (0.0, -0.45, -0.95, -PI / 2, -PI + 0.95, -PI + 0.45, -PI)]
    with k.at(0, m, 0):
        if k.L: k.f('marmor', [(p[0] * 1.3, p[1] * 1.15, 0.05) for p in schild], None, M, (0, 0, 1)); k.f('tuch', [(p[0], p[1], 0.07) for p in schild], None, fld, (0, 0, 1)); return
        scheibe(k, 'marmor', [(p[0] * 1.27, p[1] * 1.16) for p in schild], -0.01, 0.045, M, back=False); scheibe(k, 'tuch', [(p[0] * 1.08, p[1] * 1.05) for p in schild], 0.04, 0.066, GOLD, back=False); k.f('tuch', [(p[0] * 0.98, p[1] * 0.96, 0.071) for p in schild], None, fld, (0, 0, 1))
        for sx in (-1, 1):                                      # Voluten
            for vx, vy, r in ((0.37, 0.27, 0.075), (0.33, -0.20, 0.06)):
                with k.at(sx * vx, vy, 0.02, rx=PI / 2): k.lathe('marmor', [(r, -0.03), (r, 0.028), (r * 0.72, 0.045), (r * 0.62, 0.03), (r * 0.30, 0.03), (0.0, 0.055)], 9, tint=mul(M, 1.03), hard=40)
            k.tube('marmor', [(sx * 0.415, 0.22, 0.02), (sx * 0.40, 0.08, 0.03), (sx * 0.355, -0.06, 0.03), (sx * 0.365, -0.15, 0.02)], [0.02, 0.032, 0.03, 0.02], 5, M, False)
        for i in range(5):                                      # Krone
            x = (i - 2) * 0.078; H = 0.15 if i % 2 == 0 else 0.10; k.f('tuch', [(x - 0.036, 0.045, 0.082), (x + 0.036, 0.045, 0.082), (x, 0.045 + H, 0.088)], None, GOLD, (0, 0, 1))
        k.ashlar('tuch', 0, 0.03, 0.40, 0.045, 0.088, 0, GOLD, 0.07, sides='tb')
        for r in (0, 1):
            for i in range(4): k.ashlar('tuch', (i - 1.5) * 0.09, -0.07 - 0.075 * r + (0.011 if i % 2 else -0.011), 0.092, 0.026, 0.082 + 0.002 * (i % 2), 0, WHITE, 0.07, sides='')
        with k.at(0, 0.33, 0.02): scheibe(k, 'marmor', [(-0.13, -0.03), (-0.10, 0.06), (0.0, 0.10), (0.10, 0.06), (0.13, -0.03)], 0.0, 0.05, mul(M, 1.03), back=False)


def tafel(k, M):
    """Rückseite: Schrifttafel mit eingehauenen Zeilen"""
    k.ashlar('marmor', 0, 1.31, 0.74, 0.48, 0.022, 0.012, mul(M, 1.02), 0.0)
    for i, w in enumerate((0.34, 0.56, 0.50, 0.58, 0.30)):
        x = -w / 2; y = 1.462 - 0.078 * i; j = 0
        while x < w / 2 - 0.02:                                 # Buchstaben als schmale Kerben, dazwischen Wortabstände
            b = (0.008, 0.026, 0.018)[int(h('zb', i, j) * 3)]; k.f('marmor', [(x, y, 0.0275), (x + b, y, 0.0275), (x + b, y + 0.036, 0.0275), (x, y + 0.036, 0.0275)], None, mul(M, 0.36 if b < 0.02 else 0.55), (0, 0, 1)); x += b + (0.034 if h('zw', i, j) < 0.21 else 0.011); j += 1


def kranz(k, y, M):
    """Seiten: Lorbeerkranz mit Schleife"""
    for i in range(18):
        t = 1 if i % 2 else -1; a = -PI / 2 + (i // 2 + 0.6) / 9.6 * PI * t
        for r, da in ((0.20, 0.35), (0.245, -0.30)):
            with k.at(math.cos(a) * r, y + math.sin(a) * r, 0.006, rz=a + (PI / 2 + da) * t): k.f('marmor', [(-0.055, 0, 0.012), (0, -0.024, 0.02), (0, 0.024, 0.02)], None, M, (0, 0, 1)); k.f('marmor', [(0, -0.024, 0.02), (0.06, 0, 0.034), (0, 0.024, 0.02)], None, mul(M, 1.05), (0, 0, 1))
    k.ashlar('marmor', 0, y - 0.225, 0.07, 0.07, 0.05, 0.012, M, 0.0)
    for s in (-1, 1): k.f('marmor', [(s * 0.02, y - 0.235, 0.03), (s * 0.13, y - 0.305, 0.022), (s * 0.17, y - 0.27, 0.022), (s * 0.03, y - 0.205, 0.03)], None, mul(M, 0.97), (0, 0, 1))


W5 = dict(welle=5)
MODELS = {
    'pagode600': dict(fn=pagode600, big=True, bud=(14000, 3500, 700), view=(0.52, 0.12), view2=(2.75, 0.42), shots=[((4.6, 2.3, 12.4), (0.2, 3.6, 2.5), 52), ((9.5, 14.2, 11.5), (0, 9.6, 0), 44)], **W5),
    'denkmal600': dict(fn=denkmal600, bud=(3000, 800, 200), view=(0.45, 0.16), view2=(2.5, 0.35), shots=[((0.9, 1.7, 2.9), (0, 1.35, 0), 42), ((-2.6, 1.7, -1.9), (0, 1.3, 0), 42)], **W5),
}
