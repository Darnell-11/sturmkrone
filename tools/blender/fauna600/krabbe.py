# Strandkrabbe (Felskrabbe) nach echten Maßen: breiter, gekörnter Panzer mit fünf Zähnen am Vorderrand, Scheren mit zwei Fingern und Lücke, vier
# Laufbeinpaare aus je vier abgeflachten Gliedern mit Gelenkwülsten, Stielaugen. Spannweite der Beine = 1; Blender: y = s − 0,5 (vorn −Y = Spiel +Z),
# z oben, Boden bei z = 0, x links. Die Beine trippeln auf der Grafikkarte (fauna600.ts, gait 3).
import numpy as np
import faunalib as L

S = L.smooth; MY = -0.015; HZ = 0.112


def rand_(a):
    """Umriss des Panzers (Winkel ab links, vorn = −y): breit, hinten schmal, vorn-seitlich fünf Zähne"""
    c, q = np.cos(a), np.sin(a); f = np.where(q < 0, 0.142, 0.128); r = 1 / np.sqrt((c / 0.205) ** 2 + (q / f) ** 2); v = np.arctan2(-q, np.abs(c)); z = S(0.02, 0.12, v) * S(1.08, 0.95, v); fr = (v * 5 / 1.02) % 1.0; r = r + z * 0.0165 * (np.where(fr < 0.72, fr / 0.72, (1 - fr) / 0.28)) ** 1.4 - 0.010 * np.exp(-((np.abs(c)) / 0.10) ** 2) * (q > 0); return r


def panzer(n=220, m=34):
    R = []; a = np.linspace(0, 2 * np.pi, n, endpoint=False); r = rand_(a)
    for w in np.linspace(-np.pi / 2 * 0.985, np.pi / 2 * 0.985, m):
        c = np.cos(w) ** 0.78; q = np.sin(w); g = np.minimum(1, r / 0.2) * 0 + 1; glatt = 1 / np.sqrt((np.cos(a) / 0.198) ** 2 + (np.sin(a) / 0.134) ** 2); rr = glatt + (r - glatt) * np.cos(w) ** 3; R.append(np.stack([rr * c * np.cos(a) * g, MY + rr * c * np.sin(a), np.full(n, HZ + (0.050 if q > 0 else 0.052) * q)], 1))
    return L.ringe('panzer', R)


def glied(P, sg, n=16, k=9):
    """Glied entlang einer Bahn: P = Liste (x, y, z, halbe Breite quer, halbe Höhe); runde Enden"""
    P = np.array(P, float); t = np.linspace(0, 1, len(P)); tab = [(t[i], *P[i]) for i in range(len(P))]; T = np.linspace(0, 1, (len(P) - 1) * k + 1); C = np.stack([L.kurve(tab, q, T) for q in range(1, 6)], 1); d = np.gradient(C[:, :3], axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); a = np.linspace(0, 2 * np.pi, n, endpoint=False); R = []
    def ring(i, f, v):
        u = np.cross(d[i], (0, 0, 1.0)); u /= max(np.linalg.norm(u), 1e-6); o = np.cross(u, d[i]); p = C[i, :3] + d[i] * v; return (p[None] + u[None] * (np.cos(a) * C[i, 3] * f)[:, None] + o[None] * (np.sin(a) * C[i, 4] * f)[:, None]) * np.array([sg, 1, 1])
    r0, r1 = min(C[0, 3:]), min(C[-1, 3:])
    for q in range(4, 0, -1): w = q / 4 * 1.5; R.append(ring(0, np.cos(w), -np.sin(w) * r0))
    for i in range(len(C)): R.append(ring(i, 1.0, 0.0))
    for q in range(1, 5): w = q / 4 * 1.5; R.append(ring(len(C) - 1, np.cos(w), np.sin(w) * r1))
    return L.ringe('glied', R)


BEINE = []                                                 # Gelenke je Bein (für die Farbe der Gelenke)
for y0, y1, y2, y3, k in ((-0.062, -0.105, -0.150, -0.172, 0.96), (-0.012, -0.020, -0.030, -0.034, 1.0), (0.036, 0.072, 0.102, 0.118, 0.98), (0.078, 0.150, 0.208, 0.240, 0.86)):
    BEINE.append(np.array([(0.150, y0, 0.095), (0.205, y0 + (y1 - y0) * 0.35, 0.108), (0.345 * k, y1, 0.178), (0.392 * k, (y1 + y2) / 2, 0.146), (0.452 * k, y2, 0.062), (0.500 * k, y3, 0.002)]))


def bein(B, sg):
    a, b, c, d, e, f = B; m = lambda p, q, t: p + (q - p) * t; O = []
    O.append(glied([(*a, 0.020, 0.022), (*b, 0.019, 0.021)], sg)); O.append(glied([(*b, 0.0165, 0.021), (*m(b, c, 0.45), 0.0185, 0.0285), (*c, 0.0155, 0.0205)], sg)); O.append(glied([(*m(c, d, 0.04), 0.0150, 0.0190), (*d, 0.0135, 0.0165)], sg))
    O.append(glied([(*m(d, e, 0.02), 0.0110, 0.0150), (*m(d, e, 0.45), 0.0125, 0.0185), (*e, 0.0095, 0.0120)], sg)); O.append(glied([(*m(e, f, 0.02), 0.0080, 0.0105), (*(m(e, f, 0.5) + np.array([0.006, 0, 0.003])), 0.0062, 0.0082), (*f, 0.0024, 0.0026)], sg)); return O


SCHERE = np.array([(0.145, -0.105, 0.098), (0.232, -0.172, 0.112), (0.268, -0.232, 0.112), (0.205, -0.312, 0.104), (0.150, -0.352, 0.098)])


def schere(sg):
    A = SCHERE; O = [glied([(*A[0], 0.021, 0.023), (*((A[0] + A[1]) / 2), 0.026, 0.030), (*A[1], 0.023, 0.026)], sg), glied([(*A[1], 0.026, 0.028), (*A[2], 0.029, 0.031)], sg, 20)]
    O.append(glied([(0.262, -0.236, 0.110, 0.026, 0.030), (0.236, -0.278, 0.106, 0.036, 0.052), (0.196, -0.318, 0.101, 0.036, 0.056), (0.160, -0.346, 0.096, 0.028, 0.044)], sg, 26))                               # Hand
    O.append(glied([(0.168, -0.340, 0.076, 0.022, 0.024), (0.120, -0.372, 0.070, 0.017, 0.019), (0.074, -0.392, 0.074, 0.0115, 0.0130), (0.040, -0.398, 0.087, 0.0045, 0.0050)], sg, 20))                               # fester Finger
    O.append(glied([(0.172, -0.338, 0.131, 0.020, 0.018), (0.134, -0.370, 0.148, 0.0165, 0.0165), (0.084, -0.394, 0.144, 0.0125, 0.0130), (0.040, -0.402, 0.114, 0.0045, 0.0050)], sg, 20))                               # beweglicher Finger
    for t in (0.25, 0.42, 0.58, 0.74):                     # Höcker an den Schneiden
        x = 0.160 - 0.112 * t; y = -0.345 - 0.052 * t; O.append(glied([(x, y, 0.086 + 0.004 * t, 0.0055, 0.0075), (x - 0.006, y - 0.002, 0.092 + 0.004 * t, 0.0050, 0.0065)], sg, 10))
    return O


AUGE = np.array([0.0480, -0.1600, 0.1600])


def bauen(schnell=False):
    T = [panzer()]
    for sg in (1, -1):
        for B in BEINE: T += bein(B, sg)
        T += schere(sg); T.append(glied([(0.036, -0.128, 0.128, 0.0085, 0.0085), (*(AUGE - np.array([0.002, -0.004, 0.012])), 0.0075, 0.0075)], sg, 14)); T.append(glied([(*(AUGE - np.array([0, 0, 0.005])), 0.0125, 0.0125), (*(AUGE + np.array([0.002, -0.003, 0.005])), 0.0115, 0.0115)], sg, 18))
        T.append(glied([(0.021, -0.132, 0.098, 0.021, 0.027), (0.022, -0.146, 0.080, 0.019, 0.021)], sg, 16)); T.append(glied([(0.018, -0.150, 0.118, 0.0040, 0.0040), (0.026, -0.190, 0.132, 0.0028, 0.0028), (0.038, -0.215, 0.130, 0.0020, 0.0020)], sg, 8))      # Kieferfüße, Fühler
    vx = 0.0036 if schnell else 0.0022; o = L.verschmelzen(T, vx); k = 0.0036 / vx; L.glaetten(o, max(1, int(1.2 * k * k)), None); return o


def lagen(V):
    x = np.abs(V[:, 0]); y = V[:, 1]; z = V[:, 2]; q = np.sqrt((x / 0.205) ** 2 + ((y - MY) / np.where(y < MY, 0.146, 0.130)) ** 2); pa = S(1.06, 0.99, q) * (z > 0.052); fi = S(-0.336, -0.352, y); sc = np.maximum(S(-0.158, -0.176, y) * (x > 0.055), S(-0.19, -0.21, y)); return x, y, z, q, pa, sc, fi


def gelenke(V):
    P = np.stack([np.abs(V[:, 0]), V[:, 1], V[:, 2]], 1); d = np.full(len(V), 9.0)
    for B in BEINE:
        for p in B[1:5]: d = np.minimum(d, np.linalg.norm(P - p[None], axis=1))
    for p in SCHERE[1:3]: d = np.minimum(d, np.linalg.norm(P - p[None], axis=1) - 0.008)
    return d


def form(o):
    V = L.ecken(o); N = L.normalen(o); x, y, z, q, pa, sc, fi = lagen(V); D = np.zeros(len(V)); ob = pa * S(0.0, 0.35, N[:, 2])
    # Panzer: Herzfurche, Kiemenfelder, Körnung zum Rand hin gröber
    y0 = y - MY; fu = np.exp(-((x - 0.050 - 0.30 * np.maximum(y0 - 0.010, 0) + 0.35 * np.maximum(-y0 - 0.02, 0)) / 0.0062) ** 2) * S(-0.085, -0.055, y0) * S(0.105, 0.075, y0); fu = np.maximum(fu, np.exp(-((y0 - 0.012 + 0.6 * x * x / 0.05) / 0.0058) ** 2) * (x < 0.052)); fu = np.maximum(fu, 0.7 * np.exp(-((y0 + 0.030 - 0.45 * (x - 0.05)) / 0.0060) ** 2) * S(0.05, 0.065, x) * S(0.165, 0.12, x)); D -= ob * 0.0056 * fu
    D += ob * (0.0032 * L.fbm(V, 15, 7, 3) + 0.0021 * S(0.15, 0.75, L.fbm(V, 88, 9, 2)) * (0.45 + 0.75 * S(0.45, 0.95, q)))
    D += (1 - pa) * (0.0010 * L.fbm(V, 60, 11, 3) + 0.0016 * sc * S(0.25, 0.8, L.fbm(V, 105, 15, 2)) * (1 - fi)); g = gelenke(V); D += -0.0022 * np.exp(-((g - 0.0165) / 0.0036) ** 2) * (1 - pa); L.setzen(o, V + N * D[:, None])


def haut(V):
    x, y, z, q, pa, sc, fi = lagen(V); g = 0.6 * L.fbm(V, 17, 3) + 0.4 * L.fbm(V, 60, 4); f = L.fbm(V, 210, 6, 3); ge = gelenke(V); H = 0.0011 * S(0.1, 0.7, L.fbm(V, 175, 19, 2)) + 0.0005 * f
    C = np.array([0.235, 0.046, 0.018])[None] * (1 + 0.55 * g)[:, None]; a = (pa * S(0.95, 0.25, q) * 0.62)[:, None]; C = C * (1 - a) + np.array([0.086, 0.022, 0.014])[None] * a                                                         # Rücken dunkel, zum Rand rot
    fl = S(0.18, 0.50, L.fbm(V, 38, 23, 3)) * S(0.02, 0.08, z); a = (fl * (0.32 + 0.25 * pa))[:, None]; C = C * (1 - a) + np.array([0.40, 0.165, 0.050])[None] * a; pu = S(0.42, 0.62, L.fbm(V, 120, 29, 2)) * pa; a = (pu * 0.55)[:, None]; C = C * (1 - a) + np.array([0.46, 0.30, 0.16])[None] * a
    a = (np.exp(-(ge / 0.0135) ** 2) * 0.80 * (1 - pa))[:, None]; C = C * (1 - a) + np.array([0.46, 0.175, 0.060])[None] * a; ri = np.exp(-((ge - 0.0165) / 0.0036) ** 2) * (1 - pa) * 0.6; C = C * (1 - ri)[:, None]
    ba = (S(0.085, 0.062, z) * (x < 0.19) * (y > -0.20) * 0.80)[:, None]; C = C * (1 - ba) + np.array([0.56, 0.42, 0.25])[None] * ba; un = S(0.088, 0.066, z) * S(-0.20, -0.24, y) * (1 - fi) * 0.55; C = C * (1 - un[:, None]) + np.array([0.52, 0.34, 0.18])[None] * un[:, None]
    sp = (S(0.125, 0.082, x) * fi * 0.92)[:, None]; C = C * (1 - sp) + np.array([0.022, 0.011, 0.008])[None] * sp; kr = (S(0.030, 0.012, z) * (x > 0.3) * 0.85)[:, None]; C = C * (1 - kr) + np.array([0.030, 0.014, 0.009])[None] * kr
    zz = (sc * fi * S(0.012, 0.004, np.abs(z - 0.096 - 0.004)) * S(0.16, 0.05, x) * 0.5)[:, None]; C = C * (1 - zz) + np.array([0.60, 0.50, 0.36])[None] * zz
    r = np.linalg.norm(np.stack([x, y, z], 1) - AUGE, axis=1); au = S(0.0185, 0.0165, r)[:, None]; C = C * (1 - au) + np.array([0.010, 0.008, 0.007])[None] * au; H *= 1 - au[:, 0]
    R = 0.42 + 0.16 * f + 0.12 * (1 - pa) - 0.10 * sc; R = R * (1 - 0.80 * au[:, 0]); return np.clip(C, 0.004, 0.85), np.clip(R, 0.07, 0.9), H


BREIT = HOCH = 512; AUTO_UV = True
def dichte(V):
    y = V[:, 1]; x = np.abs(V[:, 0]); r = np.linalg.norm(np.stack([x, y, V[:, 2]], 1) - AUGE, axis=1); return np.maximum(np.maximum(0.45 * (y < -0.21), 0.30 * (x > 0.2)), 1.0 * (r < 0.022))
STUFEN = (6400, 1900, 420); ABSTAND = 0.0065
BLICKE = [((1.1, -1.5, 1.0), (0, -0.05, 0.08), 58), ((0.35, -1.05, 0.42), (0.03, -0.22, 0.10), 66), ((0.02, 0.01, 2.0), (0, 0, 0), 60), ((1.6, 0.8, 0.45), (0, 0.0, 0.08), 60), ((0.7, -0.75, 0.55), (0.16, -0.30, 0.10), 95), ((0.9, -0.7, -0.9), (0, 0, 0.1), 60)]
