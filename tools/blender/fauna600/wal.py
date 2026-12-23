# Buckelwal nach echten Maßen: flacher Oberkiefer in breiter Unterkieferschale, Tuberkelreihen, Kehlfurchen bis zum Nabel, lange Flipper mit
# Knollenrand, kleine Finne auf dem Buckel, Knöchelreihe auf dem Schwanzstiel, breite Fluke mit gezacktem Rand; Seepocken, Narben, helle Unterseiten.
# Länge = 1; s = 0 Maulspitze … 1 Kerbe der Fluke; Blender: y = s − 0,5 (Maul bei −0,5 = Spiel +Z), z oben, x links.
import numpy as np
import faunalib as L

# s, Oberkante, Unterkante, halbe Breite, Höhe der breitesten Stelle (alles in Längen)
UMRISS = [
    (0.000, 0.0020, -0.0130, 0.0100, -0.0060), (0.008, 0.0100, -0.0270, 0.0250, -0.0085), (0.022, 0.0165, -0.0430, 0.0400, -0.0120), (0.045, 0.0225, -0.0590, 0.0530, -0.0165),
    (0.080, 0.0290, -0.0750, 0.0660, -0.0215), (0.120, 0.0360, -0.0880, 0.0760, -0.0250), (0.165, 0.0450, -0.0980, 0.0840, -0.0260), (0.210, 0.0545, -0.1045, 0.0900, -0.0245),
    (0.260, 0.0665, -0.1090, 0.0960, -0.0200), (0.320, 0.0790, -0.1105, 0.1010, -0.0140), (0.390, 0.0875, -0.1060, 0.1020, -0.0070), (0.460, 0.0900, -0.0960, 0.0965, -0.0010),
    (0.530, 0.0875, -0.0825, 0.0860, 0.0030), (0.600, 0.0825, -0.0670, 0.0715, 0.0060), (0.660, 0.0765, -0.0540, 0.0575, 0.0080), (0.720, 0.0655, -0.0430, 0.0435, 0.0085),
    (0.790, 0.0505, -0.0320, 0.0295, 0.0075), (0.860, 0.0365, -0.0230, 0.0190, 0.0060), (0.920, 0.0250, -0.0160, 0.0130, 0.0040), (0.965, 0.0160, -0.0100, 0.0100, 0.0025), (0.992, 0.0085, -0.0050, 0.0070, 0.0015),
]
AUGE = (0.0905, 0.2480 - 0.5, -0.0385)
FUSS = np.array([0.074, 0.322 - 0.5, -0.050])                              # Ansatz der Flipper
KNOLLEN = [(0.10, 0.7), (0.20, 1.35), (0.31, 0.8), (0.41, 0.9), (0.51, 1.3), (0.61, 0.8), (0.70, 0.85), (0.78, 0.8), (0.86, 0.7), (0.93, 0.6)]


def umriss(s):
    return [L.kurve(UMRISS, k, s) for k in (1, 2, 3, 4)]


def achsen():
    """Flipper: d = zur Spitze (außen, hinten, unten), vor = Vorderkante, nn = Dickenrichtung (oben)"""
    d = np.array([0.80, 0.47, -0.37]); d /= np.linalg.norm(d); vor = np.array([0.40, -0.90, 0.10]); vor -= d * (vor @ d); vor /= np.linalg.norm(vor)
    nn = np.cross(d, vor); nn = nn if nn[2] > 0 else -nn; return d, vor, nn


def rumpf(n=96):
    S = np.concatenate([np.linspace(0, 0.03, 16)[:-1], np.linspace(0.03, 0.26, 56)[:-1], np.linspace(0.26, 0.964, 104)]); R = []
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    for s in S:
        t, b, w, m = [float(v) for v in umriss(np.array([s]))]; q = np.array([s]); zu = np.sqrt(max(0.004, 1 - max(0.0, (s - 0.915) / 0.0492) ** 2)); t = m + (t - m) * zu; b = m + (b - m) * zu; w *= zu
        # Querschnitt: Kopf oben dachförmig (schmaler Oberkiefer), unten voll (Kehlsack); Schwanzstiel hoch und schmal mit Kiel oben und unten
        kopf = float(1 - L.smooth(0.16, 0.30, q)[0]); st = float(L.smooth(0.66, 0.84, q)[0])
        eo = 2.05 * (1 - st) + 1.42 * st - 0.50 * kopf; eu = 2.25 * (1 - st) + 1.5 * st + 0.15 * kopf
        c, si = np.cos(a), np.sin(a); e = np.where(si >= 0, eo, eu)
        x = w * np.sign(c) * np.abs(c) ** (2 / e); z = np.sign(si) * np.abs(si) ** (2 / e); z = m + np.where(z >= 0, z * (t - m), z * (m - b))
        R.append(np.stack([x, np.full(n, s - 0.5), z], 1))
    return L.ringe('rumpf', R)


def finne():
    # klein und hakig, breiter Sockel auf dem Buckel
    S = []
    for t in np.linspace(0, 1, 22):
        h = 0.058 + 0.0385 * t; le = 0.640 + 0.052 * t ** 1.35; te = 0.722 - 0.030 * np.sin(np.pi * min(1, t * 0.62)) + 0.006 * t ** 2; ch = max(te - le, 0.0075)
        S.append(((0, le - 0.5 - 0.016 * np.exp(-t / 0.2), h), (0, le + ch - 0.5 + 0.012 * np.exp(-t / 0.2), h - 0.004 * t), (1, 0, 0), ch * 0.20 * (1 + 1.1 * np.exp(-t / 0.22)), 0.0050))
    return L.flosse('finne', S)


def flipper(sg):
    S = []; d, vor, nn = achsen(); sp = np.array([sg, 1, 1])
    for t in np.linspace(0, 1, 92):
        ch = (0.066 + 0.022 * np.sin(np.pi * min(1, t * 1.9)) * (t < 0.53) - 0.044 * L.smooth(0.30, 1.0, np.array([t]))[0]) * np.sqrt(max(0.0, 1 - t ** 11)) + 0.006
        kn = sum(k * np.exp(-((t - t0) / 0.024) ** 2) for t0, k in KNOLLEN) * 0.0058; m = FUSS + d * 0.302 * t + vor * (0.018 * np.sin(np.pi * t) - 0.046 * t ** 2.2) + np.array([0, 0, 0.018 * t * t])
        ran = 0.0016 * np.sin(t * 63) * np.sin(t * 27 + 1) * L.smooth(0.15, 0.4, np.array([t]))[0]; le = m + vor * (ch * 0.50 + kn); te = m - vor * (ch * 0.50 + ran)
        S.append((le * sp, te * sp, nn * sp, (ch + kn) * 0.200 * (1 + 0.8 * np.exp(-t / 0.10)), 0.0050))
    return L.flosse('flipper', S)


def fluke_rand(x, zack=1.0):
    """Vorder- und Hinterkante (s) der Fluke je Abstand x von der Mitte"""
    t = np.clip(x / 0.172, 0, 1); le = 0.905 + 0.118 * t ** 1.32 - 0.010 * np.sin(np.pi * t); te = 0.9800 + 0.030 * np.maximum(np.sin(np.pi * np.minimum(1, t * 1.12 + 0.02)), 0.0) ** 1.1 * (1 - 0.35 * t) + 0.050 * t ** 2.7 - 0.012 * np.exp(-t / 0.045)
    za = (0.0034 * np.abs(np.sin(t * 37 + 2.3 * np.sin(t * 8.7 + 0.6))) ** 0.55 * (0.35 + 0.65 * np.sin(t * 19 + 1.1) ** 2) - 0.0052 * np.exp(-((t - 0.47) / 0.012) ** 2) - 0.0040 * np.exp(-((t - 0.715) / 0.009) ** 2) + 0.0007 * np.sin(t * 149 + 0.7)) * L.smooth(0.05, 0.16, t) * (1 - 0.6 * L.smooth(0.85, 1, t)); return le, np.maximum(te + za * zack, le + 0.0085)


def fluke(sg):
    S = []
    for t in np.linspace(0, 1, 110):
        x = 0.176 * t - 0.004; le, te = [float(v[0]) for v in fluke_rand(np.array([max(0.0, x)]))]
        z = 0.0030 + 0.013 * np.sin(np.pi * t * 0.62) - 0.004 * t; S.append(((sg * x, le - 0.5, z), (sg * x, te - 0.5, z - 0.002), (0, 0, 1), (te - le) * 0.128 * (1 + 0.7 * np.exp(-t / 0.10)), 0.0044))
    return L.flosse('fluke', S)


def aussen(P):
    t, b, w, m = umriss(np.clip(P[:, 1] + 0.5, 0, 0.99)); z = P[:, 2]; h = np.where(z >= m, t - m, m - b); return np.hypot(P[:, 0] / np.maximum(w, 1e-4), (z - m) / np.maximum(h, 1e-4))


def teile(C, N):
    """0 Rumpf, 1/2 Flipper oben/unten, 3/4 Fluke oben/unten"""
    d, vor, nn = achsen(); s = C[:, 1] + 0.5; w = umriss(np.clip(s, 0, 0.99))[2]; a = np.zeros(len(C), int); Q = np.stack([np.abs(C[:, 0]), C[:, 1], C[:, 2]], 1); lb = (Q - FUSS) @ d
    M = np.stack([np.abs(N[:, 0]) * np.sign(C[:, 0] * N[:, 0] + 1e-12), N[:, 1], N[:, 2]], 1)
    br = (lb > 0.044) & (aussen(C) > 1.09) & (s < 0.62) & (s > 0.24) & (C[:, 2] < 0.0); a[br] = np.where(M[br] @ nn > 0, 1, 2)
    fl = (s > 0.880) & (Q[:, 0] > w * 0.62 + 0.0025); a[fl] = np.where(N[fl, 2] > 0, 3, 4); return a


def maul(s):
    """Maulspalte: von der Spitze leicht steigend, hinter der Mitte im Bogen hinab zum Mundwinkel unter dem Auge"""
    return -0.0065 + 0.0105 * np.sin(np.pi * np.clip(s / 0.150, 0, 1) * 0.72) - 0.0470 * L.smooth(0.120, 0.238, s)


def feld(P):
    x = np.abs(P[:, 0]); s = P[:, 1] + 0.5; z = P[:, 2]; t, b, w, m = umriss(np.clip(s, 0, 0.99)); Q = np.stack([x, P[:, 1], z], 1)
    dm = z - maul(s); mk = (1 - L.smooth(0.228, 0.240, s)) * L.smooth(0.0004, 0.003, x); q = Q - np.array(AUGE); r = np.sqrt((q[:, 1] / 1.5) ** 2 + q[:, 2] ** 2); ka = (np.abs(s - 0.248) < 0.05) * (x > 0.05) * 1.0
    wi = np.arctan2(x / np.maximum(w, 1e-4), np.maximum(m - z, 0) / np.maximum(m - b, 1e-4))                                  # 0 = Kehlmitte … π/2 = Flanke
    return Q, x, s, z, t, b, w, m, dm, mk, q, r, ka, wi


# Tuberkel (Lage auf dem Kopf): Mittelreihe und Seitenreihe des Oberkiefers, Reihe am Unterkiefer, Kinntraube
def _tuberkel():
    rg = np.random.default_rng(11); T = []
    for s in (0.030, 0.052, 0.075, 0.100, 0.127, 0.152): T.append(('o', s, 0.0, 1.0))
    for k, s in enumerate(np.linspace(0.026, 0.205, 10)): T.append(('o', s + rg.uniform(-0.004, 0.004), 0.58 + 0.10 * np.sin(k * 1.9), rg.uniform(0.75, 1.15)))
    for k, s in enumerate(np.linspace(0.045, 0.170, 6)): T.append(('o', s + rg.uniform(-0.004, 0.004), 0.30 + 0.05 * np.sin(k * 2.3), rg.uniform(0.6, 0.9)))
    for k, s in enumerate(np.linspace(0.030, 0.215, 11)): T.append(('u', s + rg.uniform(-0.003, 0.003), 0.013 + 0.004 * np.sin(k * 2.1), rg.uniform(0.8, 1.25)))
    for k in range(7): T.append(('k', 0.012 + 0.024 * rg.uniform(0, 1), rg.uniform(0.006, 0.026), rg.uniform(0.7, 1.2)))
    O = []
    for art, s, v, g in T:
        t, b, w, m = [float(a[0]) for a in umriss(np.array([s]))]; e = 1.55 if s < 0.16 else 1.7
        if art == 'o': x = w * v * 0.92; z = m + (t - m) * max(0.0, 1 - (x / w) ** e) ** (1 / e)
        elif art == 'u': z = float(maul(np.array([s]))[0]) - v; h = np.clip((m - z) / (m - b), 0, 0.98); x = w * (1 - h ** 2.4) ** (1 / 2.4)
        else: x = v; h = np.clip(1 - (x / w) ** 2.4, 0, 1) ** (1 / 2.4); z = m - (m - b) * h
        O.append((x, s - 0.5, z, g))
    return np.array(O)


TUB = _tuberkel()


def knoten(P, rad):
    e = np.zeros(len(P))
    nah = P[:, 1] + 0.5 < 0.26
    for x, y, z, g in TUB: e[nah] = np.maximum(e[nah], g * np.exp(-(((P[nah, 0] - x) ** 2 + (P[nah, 1] - y) ** 2 + (P[nah, 2] - z) ** 2) / (rad * g) ** 2)))
    return e


def furchen(s, wi, z, m, dm):
    """Kehlfurchen: 0 … 1 (1 = Grund der Furche); laufen am Kinn zusammen, enden am Nabel, die seitlichen früher"""
    n = 13.0; ph = wi / (np.pi / 2) * n; f = np.abs((ph % 1.0) - 0.5) * 2; g = L.smooth(0.52, 1.0, f); ende = 0.585 - 0.17 * (wi / (np.pi / 2)) ** 2
    return g * L.smooth(0.030, 0.075, s) * (1 - L.smooth(ende - 0.05, ende, s)) * (1 - L.smooth(1.18, 1.36, wi)) * np.where(s < 0.24, L.smooth(-0.004, -0.024, dm), 1.0) * (z < m)


def pocken(P, C0, f, dichte, seed):
    """Seepocken: Zellen mit Zufallsmitte; liefert Kegel (Höhe 0 … 1), Kraterloch, Maske"""
    Q = P * f; i = np.floor(Q).astype(np.int64); best = np.full(len(P), 9.0); rnd = np.zeros(len(P))
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                a, b, c = i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz; mi = np.stack([a + 0.2 + 0.6 * L._h(a, b, c, seed), b + 0.2 + 0.6 * L._h(a, b, c, seed + 1), c + 0.2 + 0.6 * L._h(a, b, c, seed + 2)], 1)
                h = L._h(a, b, c, seed + 3); d = np.linalg.norm(Q - mi, axis=1) / (0.30 + 0.22 * L._h(a, b, c, seed + 4)); k = d < best; best = np.where(k, d, best); rnd = np.where(k, h, rnd)
    an = (rnd < dichte) * (best < 1); kegel = np.clip(1 - best, 0, 1) ** 0.7 * an; loch = np.clip(1 - best / 0.34, 0, 1) * an; return kegel, loch, an * L.smooth(1.0, 0.8, best)


def pockenort(P, x, s, z, t, m, w):
    """wo Seepocken sitzen: Kinn, Tuberkel, Knollenrand der Flipper, Flukenspitzen, einzelne Flecken am Bauch"""
    d, vor, nn = achsen(); lb = (P - FUSS) @ d; lv = (P - FUSS) @ vor; o = np.zeros(len(P)); o = np.maximum(o, 0.85 * np.exp(-(((s - 0.022) / 0.026) ** 2 + (x / 0.032) ** 2)) * (z < m)); o = np.maximum(o, 0.55 * np.clip(knoten(P, 0.0062), 0, 1))
    fp = (lb > 0.05) * (aussen(P) > 1.05) * (s > 0.24) * (s < 0.62) * (z < 0)
    for t0, k in KNOLLEN:
        mm = FUSS + d * 0.302 * t0; o = np.maximum(o, 0.75 * k * np.exp(-((lb - 0.302 * t0) / 0.010) ** 2) * L.smooth(0.012, 0.034, lv + 0.046 * np.clip(lb / 0.302, 0, 1) ** 2.2) * fp)
    o = np.maximum(o, 0.6 * L.smooth(0.120, 0.170, x) * (s > 0.9)); o = np.maximum(o, 0.5 * L.smooth(0.42, 0.62, L.fbm(P, 9, 77)) * (z < m) * (s > 0.22) * (s < 0.7)); return np.clip(o, 0, 1)


def falten(P, s, z, m, b):
    """−1 … 1: Querfalten, wo sich der Körper beugt (Nacken, hinter dem Flipper, Schwanzstiel); wellig, reißen ab"""
    Q = np.stack([P[:, 0] * 0.10, P[:, 1] + 0.010 * L.fbm(P, 9, 141) + 0.0035 * L.fbm(P, 31, 143), P[:, 2] * 0.10], 1); f = 1 - np.abs(L.rauschen(Q, 118, 145)) * 2.2; g = 1 - np.abs(L.rauschen(Q, 63, 147)) * 2.4
    ort = np.maximum(0.75 * np.exp(-((s - 0.262) / 0.045) ** 2), 0.95 * L.smooth(0.60, 0.74, s) * (1 - L.smooth(0.88, 0.93, s))) + 0.16; zu = L.smooth(-0.22, 0.28, L.fbm(P, 12, 149))
    return -np.maximum(np.clip(f, 0, 1), np.clip(g, 0, 1) * 0.9) * ort * zu * L.smooth(-0.95, -0.45, (z - m) / np.maximum(m - b, 1e-4))


def ablauf(P, s, z, t, m):
    """0 … 1: Wasserfäden, die von der Rückenmitte über die Flanke laufen (dichte Schleier, dazwischen freie Haut); zweiter Wert = Film"""
    a = bogen(P); ab = L.smooth(0.085, -0.02, np.abs(a)) ; Q = np.stack([P[:, 1] + 0.0085 * L.fbm(P, 11, 151) + 0.0022 * L.rauschen(P, 52, 152), a * 0.085, np.zeros(len(P))], 1)
    n = 0.55 * L.rauschen(Q, 96, 153) + 0.45 * L.rauschen(Q, 231, 155); film = L.smooth(-0.25, 0.30, L.fbm(np.stack([P[:, 1], a * 0.45, P[:, 0] * 0], 1), 8, 157))
    return L.smooth(0.02, 0.62, n) * (0.30 + 0.70 * film), film


def form(o):
    V = L.ecken(o); N = L.normalen(o); P, x, s, z, t, b, w, m, dm, mk, q, r, ka, wi = feld(V); D = np.zeros(len(V)); oben = (z > m - 0.004)
    # Oberkiefer liegt in der Unterkieferschale: Stufe über der Maulspalte, volle Unterlippe
    D -= 0.0085 * L.smooth(0.0, 0.0035, dm) * (1 - L.smooth(0.010, 0.040, dm)) * mk * L.smooth(0.0, 0.03, s); D += 0.0032 * np.exp(-((dm + 0.0085) / 0.0070) ** 2) * mk - 0.0030 * np.exp(-(dm / 0.0020) ** 2) * mk
    D += 0.0045 * np.exp(-(x / 0.0085) ** 2) * L.smooth(0.012, 0.04, s) * (1 - L.smooth(0.150, 0.172, s)) * oben                                # Mittelgrat
    D += 0.0040 * np.clip(knoten(P, 0.0070), 0, 1.10) * (1 + 0.22 * L.rauschen(P, 210, 6))
    # Blaslöcher: Spritzwulst davor, zwei Schlitze
    D += (0.0105 * np.exp(-((s - 0.186) / 0.0105) ** 2 - (x / 0.021) ** 2) + 0.0060 * np.exp(-((s - 0.207) / 0.020) ** 2 - ((x - 0.013) / 0.009) ** 2)) * oben
    D -= 0.0048 * np.exp(-((x - 0.0058 - 0.26 * (s - 0.196)) / 0.0021) ** 2) * np.exp(-((s - 0.206) / 0.0105) ** 4) * oben
    D -= 0.0042 * furchen(s, wi, z, m, dm)
    D += 0.0036 * np.exp(-((r - 0.0100) / 0.0036) ** 2) * ka - 0.0042 * np.exp(-(r / 0.0060) ** 2) * ka
    for k, s0 in enumerate(np.linspace(0.738, 0.900, 9)): D += (0.0034 - 0.00022 * k) * np.exp(-((s - s0) / 0.0062) ** 2 - (x / 0.0085) ** 2) * (z > m)      # Knöchelreihe
    rippe = L.smooth(0.33, 0.42, s) * (1 - L.smooth(0.62, 0.72, s)); D += 0.0010 * L.fbm(P, 13, 3) * rippe + 0.00055 * L.fbm(P, 34, 8) + falten(P, s, z, m, b) * 0.0011
    ke, lo, an = pocken(P, None, 150.0, 0.9, 5); D += 0.0021 * (ke - 0.7 * lo) * (pockenort(P, x, s, z, t, m, w) > 0.36 + 0.28 * L.rauschen(P, 55, 4))
    L.setzen(o, V + N * D[:, None])


def haut(V):
    P, x, s, z, t, b, w, m, dm, mk, q, r, ka, wi = feld(V); H = np.zeros(len(V)); rg = np.random.default_rng(23); d, vor, nn = achsen(); lb = (P - FUSS) @ d
    fp = (lb > 0.044) * (aussen(P) > 1.07) * (s < 0.62) * (s > 0.24) * (z < 0.0); fl = (s > 0.88) * (x > w * 0.62 + 0.0025); hz = 0.0030 + 0.013 * np.sin(np.pi * np.clip(x / 0.176, 0, 1) * 0.62) - 0.004 * np.clip(x / 0.176, 0, 1); leib = (1 - fp) * (1 - fl)
    fr = furchen(s, wi, z, m, dm); H -= 0.0010 * fr + 0.0016 * np.exp(-(dm / 0.0014) ** 2) * mk
    for dz, st in ((0.0150, 0.0010), (-0.0140, 0.0009), (0.0210, 0.0006), (-0.0205, 0.0006), (0.0275, 0.0004)): H -= st * np.exp(-((q[:, 2] - dz + 7 * q[:, 1] ** 2 * np.sign(dz)) / 0.0013) ** 2) * np.exp(-(q[:, 1] / 0.019) ** 2) * ka
    # Haut: Gummi mit feinen Querrunzeln, Poren und Dellen; je Lage eine andere Größe
    fa = falten(P, s, z, m, b); H += 0.00050 * fa + 0.00026 * L.fbm(P, 60, 4, 4) + 0.00015 * L.fbm(P, 170, 14, 3) + 0.000045 * L.rauschen(P, 430, 15)
    QL = np.stack([P[:, 0], P[:, 1] * 0.34, P[:, 2]], 1); H += 0.00013 * L.fbm(QL, 190, 17, 2) * leib
    delle = np.clip(L.rauschen(P, 88, 19) - 0.62, 0, 1) * 2.6; H -= 0.00040 * delle * leib
    # Wasser läuft ab: erhabene Fäden und ein dünner Film, der die Spiegelung in Streifen reißt
    wa, film = ablauf(P, s, z, t, m); wa = wa * leib; H += 0.00030 * wa
    # Narben: feine Kratzer kreuz und quer, wenige alte Kampfspuren (Zahnreihen), helle Bissflecken, blasse Ringe abgefallener Seepocken
    narbe = np.zeros(len(V))
    def auf(s0, h):
        tt, bb, ww, mm = [float(v[0]) for v in umriss(np.array([s0]))]; z0 = mm + h * (tt - mm if h > 0 else mm - bb); return np.array([ww * np.sqrt(max(0.0, 1 - abs(h) ** 2.1)), s0 - 0.5, z0])
    def strich(s0, h0, ds, dh, br, k, bg=0.05):
        e = np.zeros(len(V)); ph = rg.uniform(0, 6); p = [auf(float(np.clip(s0 + ds * f, 0.05, 0.93)), float(np.clip(h0 + dh * f + bg * np.sin(f * 4 + ph), -0.95, 0.97))) for f in np.linspace(-0.5, 0.5, 8)]
        nah = np.abs(s - s0) < abs(ds) * 0.5 + 0.02
        Q = P[nah]
        for i in range(7):
            A, B = p[i], p[i + 1]; dd = B - A; tt = np.clip(((Q - A) @ dd) / max(dd @ dd, 1e-9), 0, 1); g = (i + tt) / 7; e[nah] = np.maximum(e[nah], np.exp(-(np.linalg.norm(Q - (A + tt[:, None] * dd), axis=1) / (br * (0.55 + 0.45 * np.sin(np.pi * g)))) ** 2) * np.clip(np.minimum(g * 9, (1 - g) * 2.2), 0, 1))
        return e * k
    for g in range(64): narbe = np.maximum(narbe, strich(rg.uniform(0.10, 0.90), rg.uniform(-0.75, 0.92), rg.uniform(0.012, 0.085) * rg.choice([-1, 1]), rg.uniform(-0.45, 0.45), rg.uniform(0.00034, 0.00072), rg.uniform(0.10, 0.46)))
    for g in range(5):
        s0 = rg.uniform(0.34, 0.84); h0 = rg.uniform(-0.35, 0.65); ds = rg.uniform(0.02, 0.055) * rg.choice([-1, 1]); dh = rg.uniform(-0.35, 0.35); n = int(rg.integers(3, 6)); st = rg.uniform(0.16, 0.42)
        for k in range(n): narbe = np.maximum(narbe, strich(s0 + k * rg.uniform(0.0050, 0.0068), h0 + k * 0.050 + rg.uniform(-0.01, 0.01), ds * rg.uniform(0.6, 1.1), dh, rg.uniform(0.0004, 0.0008), st * rg.uniform(0.4, 1.1), 0.02))
    ring = np.zeros(len(V)); fleck = np.zeros(len(V))
    for g in range(70):
        kopf = g % 3 == 0; c = auf(rg.uniform(0.05, 0.24) if kopf else rg.uniform(0.24, 0.90), rg.uniform(-0.9, 0.35) if kopf else rg.uniform(-0.95, 0.75) ** 1); ra = rg.uniform(0.0011, 0.0034); nah = np.abs(s - c[1] - 0.5) < 0.02
        e = np.linalg.norm((P[nah] - c) * np.array([1, rg.uniform(0.75, 1.25), 1]), axis=1) + 0.0007 * L.rauschen(P[nah], 330, 160 + g); k = rg.uniform(0.10, 0.50)
        if g % 2: ring[nah] = np.maximum(ring[nah], np.exp(-((e - ra) / 0.0006) ** 2) * k * L.smooth(-0.5, 0.2, L.rauschen(P[nah], 190, 90 + g)))
        fleck[nah] = np.maximum(fleck[nah], L.smooth(ra, ra * 0.35, e) * k * (0.35 if g % 2 else 0.9))
    bruch = np.clip(0.55 + 1.2 * L.fbm(P, 62, 45, 3), 0.0, 1.0); narbe = narbe * bruch; ring = ring * np.clip(bruch + 0.15, 0, 1)
    H -= 0.00038 * narbe + 0.00022 * ring + 0.00022 * fleck
    # Farbe: schieferschwarzer Rücken mit graubraunen Wolken und Schürfstellen, unregelmäßig weißer Kehl- und Bauchfleck, helle Flipper mit dunklen Wolken, Fluke unten weiß mit schwarzem Rand
    g = 0.5 * L.fbm(P, 6, 21) + 0.5 * L.fbm(P, 19, 22, 4); hh = np.where(z > m, (z - m) / np.maximum(t - m, 1e-4), (z - m) / np.maximum(m - b, 1e-4))
    ink = np.array([0.0205, 0.0222, 0.0240]); grau = np.array([0.074, 0.078, 0.080]); braun = np.array([0.062, 0.056, 0.047]); hell = np.array([0.60, 0.595, 0.560]); gelb = np.array([0.30, 0.285, 0.215])
    wo = np.clip(L.fbm(P, 11, 41) * 1.6 + 0.10, 0, 1); C = ink[None] * (1 + 0.9 * g[:, None]) + (grau - ink)[None] * (0.55 * wo + 0.25 * L.smooth(0.2, -0.4, hh))[:, None]; C = C + (braun - C) * (0.34 * L.smooth(0.05, 0.45, L.fbm(P, 7, 171)))[:, None]
    # Schürfstellen: abgeriebene, fein gerissene Haut, längs gezogen
    schu = L.smooth(0.10, 0.42, L.fbm(np.stack([P[:, 0], P[:, 1] * 0.45, P[:, 2]], 1), 17, 173, 3)) * L.smooth(-0.15, 0.45, L.fbm(QL, 120, 175, 3)); C = C + (np.array([0.150, 0.152, 0.148])[None] - C) * (0.42 * schu * leib)[:, None]
    C = C * (1 + 0.16 * L.rauschen(P, 260, 177) + 0.10 * L.rauschen(P, 95, 178))[:, None]
    bauch = -0.62 + 0.22 * np.exp(-((s - 0.20) / 0.14) ** 2) - 0.50 * L.smooth(0.52, 0.66, s) - 0.35 * L.smooth(0.06, 0.0, s); kB = L.smooth(0.12, -0.14, hh - bauch + 0.42 * g) * (1 - fp) * (1 - fl) * np.maximum(L.smooth(0.0, -0.012, dm + 0.012), L.smooth(0.205, 0.262, s))
    kF = np.clip(fp * L.smooth(-0.30, 0.10, L.fbm(P, 12, 51, 4) + 0.55 * ((P - FUSS - d * 0.302 * np.clip(lb / 0.302, 0, 1)[:, None]) @ nn < 0.004) - 0.12 - 0.5 * L.smooth(0.10, 0.05, lb)), 0, 1)
    le, te = fluke_rand(x, 0.0); mitte = np.clip((s - le) / np.maximum(te - le, 1e-4), 0, 1); kU = fl * (z < hz - 0.0008) * L.smooth(-0.12, 0.20, 0.62 * np.maximum(np.sin(np.pi * mitte), 0.0) ** 0.8 - 0.35 + 0.55 * L.fbm(P, 16, 61, 4) - 0.30 * L.smooth(0.03, 0.0, x))
    kW = np.clip(np.maximum(np.maximum(kB, kF), kU), 0, 1)[:, None]; wei = hell[None] * (1 - 0.34 * np.clip(L.fbm(P, 26, 71, 4) + 0.15, 0, 1))[:, None]; al = np.clip(L.fbm(P, 5, 73) * 1.4 + 0.05, 0, 1)[:, None] * 0.35; wei = wei * (1 - al) + gelb[None] * al
    C = C * (1 - kW) + wei * kW; spr = np.clip(L.rauschen(P, 120, 81) - 0.45, 0, 1) * 1.9 * L.smooth(0.10, -0.55, hh) * (1 - kW[:, 0]); C = C + (hell[None] * 0.7 - C) * np.clip(spr, 0, 0.55)[:, None]
    # Fluke unten: dunkle Kratzer und Schlieren von der Wurzel zum Rand (jeder Wal hat sein eigenes Muster)
    sl = fl * (z < hz - 0.0008) * L.smooth(0.18, 0.62, L.rauschen(np.stack([x * 1.0 + 0.10 * (s - 0.95), (s - 0.95) * 0.16, P[:, 2] * 0], 1), 260, 181) + 0.35 * L.fbm(P, 22, 183)); C = C + (np.array([0.035, 0.038, 0.042])[None] - C) * (0.55 * sl)[:, None]
    C = C * (1 - 0.72 * (fr * (1 - 0.25 * kW[:, 0]))[:, None]) + np.array([0.20, 0.13, 0.11])[None] * (0.10 * fr * kW[:, 0])[:, None]; C = C * (1 + 0.26 * np.clip(fa, -1, 0) * leib)[:, None]
    C = C + (np.array([0.33, 0.33, 0.32])[None] - C) * np.clip(0.60 * narbe + 0.26 * ring + 0.42 * fleck, 0, 0.7)[:, None] * (1 - 0.8 * kW)
    kn = np.clip(knoten(P, 0.0064), 0, 1); C = C + (np.array([0.088, 0.090, 0.090])[None] - C) * (0.62 * kn * (0.7 + 0.5 * L.rauschen(P, 240, 185)))[:, None]
    dk = np.clip(np.exp(-(r / 0.0140) ** 2) * ka * 0.9 + 0.9 * np.exp(-(dm / 0.0018) ** 2) * mk + 0.9 * np.exp(-((x - 0.0058 - 0.26 * (s - 0.196)) / 0.0020) ** 2) * np.exp(-((s - 0.206) / 0.0105) ** 4) * (z > m), 0, 1)[:, None]; C = C * (1 - dk) + np.array([0.008, 0.009, 0.011])[None] * dk
    # Seepocken: cremeweiße Kegel mit dunklem Krater, dazwischen kleinere, darum gelblicher Algenrand und Walläuse (rostbraun)
    ort = pockenort(P, x, s, z, t, m, w); sch = 0.36 + 0.28 * L.rauschen(P, 55, 4); ke, lo, an = pocken(P, None, 150.0, 0.9, 5); da = an * (ort > sch); k2, l2, a2 = pocken(P, None, 310.0, 0.62, 8); d2 = a2 * (ort > sch - 0.10) * (1 - da)
    ke = np.where(da > 0.02, ke, k2 * 0.7); lo = np.where(da > 0.02, lo, l2); da = np.maximum(da, d2 * 0.9); hof = L.smooth(0.12, 0.5, ort) * 0.40; C = C + (np.array([0.17, 0.145, 0.10])[None] - C) * (hof * (0.55 + 0.45 * L.rauschen(P, 140, 187)))[:, None]
    ri = 1 - 0.20 * np.abs(np.sin(np.arctan2(P[:, 2] * 150 % 1 - 0.5, P[:, 1] * 150 % 1 - 0.5) * 5)); C = C * (1 - da[:, None]) + (np.array([0.50, 0.465, 0.385])[None] * ((0.50 + 0.50 * ke) * ri)[:, None] * (1 - 0.88 * lo)[:, None]) * da[:, None]; H += 0.0011 * (ke - 0.8 * lo) * da
    # Rauheit: nasse Haut mit Wasserfilm (glatt), dazwischen abperlende Stellen, Narben, Tuberkel und Pocken stumpf
    R = 0.255 + 0.07 * L.fbm(P, 24, 91) + 0.05 * L.rauschen(P, 210, 93) - 0.150 * wa - 0.055 * film * leib + 0.14 * narbe + 0.12 * ring + 0.14 * schu * leib + 0.17 * kn + 0.45 * da + 0.05 * kW[:, 0] + 0.10 * hof
    return np.clip(C, 0.004, 0.9), np.clip(R, 0.085, 0.9), H


# Texturlage (Grundmaß 1024 × 512, Faktor G): Rumpf mit Finne in einer Fläche, darunter Flipper oben/unten und Fluke oben/unten
G = 2.0; _S = np.linspace(0, 1.03, 400); _DI = 0.88 + 0.26 * (1 - L.smooth(0.22, 0.36, _S)); _U = np.concatenate([[0], np.cumsum((_DI[1:] + _DI[:-1]) / 2 * np.diff(_S))]); BREIT, HOCH = int(1024 * G), int(512 * G); PX = 1008 / _U[-1]


def bogen(P):
    x = np.abs(P[:, 0]); s = np.clip(P[:, 1] + 0.5, 0, 0.99); z = P[:, 2]; t, b, w, m = umriss(s); o = z >= m; h = np.where(o, t - m, m - b)
    a = np.arctan2(np.abs(z - m) / np.maximum(h, 1e-5), x / np.maximum(w, 1e-5)); T = np.linspace(0, 1, 13); g = np.zeros(len(P)); px, pz = w, np.zeros(len(P))
    for k in T[1:]:
        qx, qz = w * np.cos(a * k), h * np.sin(a * k); g += np.hypot(qx - px, qz - pz); px, pz = qx, qz
    return np.where(o, g + np.maximum(0, z - t) * (z > t), -g)


def lage(P, fi, C, N):
    a = teile(C, N)[fi]; d, vor, nn = achsen(); s = P[:, 1] + 0.5; x = P[:, 0]; di = np.interp(s, _S, _DI) * PX; u = 8 + np.interp(s, _S, _U) * PX; v = 328 + bogen(P) * di * 0.96; lb = (P - FUSS) @ d; lv = (P - FUSS) @ vor
    for k, ux in {1: 4, 2: 306}.items(): i = a == k; u[i] = ux + (lb[i] - 0.036) * 1070; v[i] = 72 + lv[i] * 900
    for k, ux in {3: 610, 4: 800}.items(): i = a == k; u[i] = ux + x[i] * 1000; v[i] = 14 + (s[i] - 0.880) * 700
    return np.stack([u * G / BREIT, v * G / HOCH], 1)


def massstab(s):
    return np.interp(s, _S, _DI) * PX * G


def dichte(V):
    d, vor, nn = achsen(); s = V[:, 1] + 0.5; t, b, w, m = umriss(np.clip(s, 0, 0.99)); lb = (V - FUSS) @ d
    fl = ((V[:, 2] > t + 0.004) & (s > 0.6) & (s < 0.75)) | ((V[:, 0] > w + 0.003) & (s > 0.88)) | ((lb > 0.044) & (aussen(V) > 1.09) & (s > 0.24) & (s < 0.62) & (V[:, 2] < 0.0))
    ruecken = (V[:, 2] > m + (t - m) * 0.86) & (s > 0.2) & (s < 0.95)          # Rückenlinie: die Silhouette über dem Wasser darf keine Ecken haben
    return np.maximum(np.maximum(0.40 * (1 - L.smooth(0.22, 0.32, s)), 0.50 * fl), 0.45 * ruecken)


def augen(o):
    import bmesh
    bm = bmesh.new(); bm.from_mesh(o.data); uv = bm.loops.layers.uv.active
    for sg in (1, -1):
        g = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1.0)
        for v in g['verts']: v.co = (sg * (AUGE[0] - 0.0042) + v.co.x * 0.0058, AUGE[1] + v.co.y * 0.0088, AUGE[2] + v.co.z * 0.0062)
        for f in {f for v in g['verts'] for f in v.link_faces}:
            for lo in f.loops: lo[uv].uv = (0.996, 0.008)
    bm.to_mesh(o.data); bm.free()


STUFEN = (15600, 4200, 900); ABSTAND = 0.0062
BLICKE = [((2.7, -0.02, 0.35), (0, 0.0, -0.01), 80), ((0.85, -1.05, 0.22), (0, -0.27, -0.02), 80), ((-1.05, 1.45, 0.95), (0, 0.06, 0), 62), ((1.5, -0.95, -1.15), (0, -0.05, 0), 62), ((0.0, -0.02, 2.7), (0, 0.0, 0), 80), ((0.35, 1.35, -0.55), (0, 0.40, 0), 70), ((1.15, -0.30, 0.20), (0, -0.06, 0.03), 60), ((0.62, -0.72, 0.24), (0.02, -0.33, 0.0), 80)]


def bauen(schnell=False):
    vx = 0.0024 if schnell else 0.00155; o = L.verschmelzen([rumpf(), finne(), flipper(1), flipper(-1), fluke(1), fluke(-1)], vx); V = L.ecken(o); s = V[:, 1] + 0.5; t, b, w, m = umriss(np.clip(s, 0, 0.99)); x = np.abs(V[:, 0]); k = 0.0021 / vx
    an = np.maximum.reduce([np.exp(-((V[:, 2] - t) / 0.014) ** 2) * (s > 0.60) * (s < 0.76) * (x < 0.03), np.exp(-(np.linalg.norm(np.stack([x, V[:, 1], V[:, 2]], 1) - (FUSS + achsen()[0] * 0.030), axis=1) / 0.050) ** 4), np.exp(-((x - w) / 0.012) ** 2) * (s > 0.88)])
    L.glaetten(o, max(2, int(3 * k * k)), None); L.glaetten(o, int(26 * k * k), an * 0.9, 0.5, -0.12); return o
