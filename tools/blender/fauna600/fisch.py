# Schwarmfisch (Stachelmakrele) nach echten Maßen: hoher, flacher Körper, Kiemendeckel, zwei Rückenflossen, Afterflosse, Sichel-Brustflossen,
# schmaler Schwanzstiel mit Kielschuppen, tief gegabelte Schwanzflosse. Länge = 1; s = 0 Maul … 1 Spitzen der Schwanzflosse;
# Blender: y = s − 0,5 (Maul bei −0,5 = Spiel +Z), z oben, x links. Schwimmt mit seitlichem Schlag (fauna600.ts, gait 1).
import numpy as np
import faunalib as L

# s, Oberkante, Unterkante, halbe Breite, Höhe der breitesten Stelle (alles in Längen)
UMRISS = [
    (0.000, -0.0060, -0.0170, 0.0070, -0.0120), (0.012, 0.0130, -0.0290, 0.0165, -0.0100), (0.035, 0.0390, -0.0460, 0.0265, -0.0060), (0.070, 0.0720, -0.0680, 0.0370, -0.0010),
    (0.120, 0.1080, -0.0930, 0.0480, 0.0040), (0.180, 0.1360, -0.1140, 0.0560, 0.0070), (0.250, 0.1530, -0.1290, 0.0600, 0.0090), (0.330, 0.1570, -0.1340, 0.0590, 0.0100),
    (0.410, 0.1470, -0.1280, 0.0545, 0.0100), (0.490, 0.1240, -0.1090, 0.0470, 0.0090), (0.570, 0.0920, -0.0820, 0.0370, 0.0070), (0.640, 0.0610, -0.0550, 0.0265, 0.0045),
    (0.700, 0.0360, -0.0330, 0.0180, 0.0020), (0.750, 0.0235, -0.0215, 0.0135, 0.0010), (0.790, 0.0225, -0.0210, 0.0100, 0.0008), (0.825, 0.0270, -0.0255, 0.0060, 0.0008),
]
AUGE = (0.0360, 0.0860 - 0.5, 0.0180)
FUSS = np.array([0.0520, 0.2360 - 0.5, -0.0180])


def umriss(s):
    return [L.kurve(UMRISS, k, s) for k in (1, 2, 3, 4)]


def rumpf(n=64):
    S = np.concatenate([np.linspace(0, 0.02, 10)[:-1], np.linspace(0.02, 0.825, 90)]); R = []; a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    for s in S:
        t, b, w, m = [float(v) for v in umriss(np.array([s]))]; c, q = np.cos(a), np.sin(a); e = 1.72                 # Rücken und Bauch zugeschärft
        x = w * np.sign(c) * np.abs(c) ** (2 / e); z = np.sign(q) * np.abs(q) ** (2 / e); R.append(np.stack([x, np.full(n, s - 0.5), m + np.where(z >= 0, z * (t - m), z * (m - b))], 1))
    return L.ringe('rumpf', R)


def senkrecht(name, S):
    return L.flosse(name, [((0, le - 0.5, z0), (0, te - 0.5, z1), (1, 0, 0), max(0.0062, (te - le) * 0.05), 0.0056) for le, te, z0, z1 in S], 24)


def flossen():
    # erste Rückenflosse (Stacheln, halb angelegt), zweite Rückenflosse und Afterflosse mit hoher Sichel, Schwanzflosse zwei Lappen
    O = [senkrecht('r1', [(0.250 + 0.055 * t, 0.360 - 0.020 * t, 0.140 + 0.062 * t, 0.142 + 0.030 * t) for t in np.linspace(0, 1, 12)])]
    top = lambda s: float(umriss(np.array([s]))[0][0]); bot = lambda s: float(umriss(np.array([s]))[1][0])
    for sg, s0, name in ((1, 0.405, 'r2'), (-1, 0.425, 'after')):
        S = []
        for t in np.linspace(0, 1, 22):
            le = s0 + 0.150 * t ** 0.92; te = le + 0.275 * (1 - t) ** 2.3 + 0.030 - 0.012 * t; h = 0.082 * t; ka = (top if sg > 0 else bot)
            S.append((le, min(te, 0.735), ka(min(le, 0.70)) * (1 - 0.35 * t) + sg * (h - 0.012), ka(min(te, 0.73)) + sg * (h * 0.75 - 0.008)))
        O.append(senkrecht(name, S))
    for sg in (1, -1):
        S = []
        for t in np.linspace(0, 1, 30): S.append((0.800 + 0.170 * t ** 1.22, 0.878 + 0.128 * t ** 1.05 - 0.018 * np.sin(np.pi * t), sg * (-0.012 + 0.188 * t), sg * (-0.014 + 0.194 * t)))
        O.append(senkrecht('schwanz', S))
    return O


def brust(sg):
    S = []; d = np.array([0.34, 0.90, -0.28]); d /= np.linalg.norm(d); vor = np.array([0.10, -0.30, 0.95]); vor -= d * (vor @ d); vor /= np.linalg.norm(vor); nn = np.cross(d, vor); sp = np.array([sg, 1, 1])
    for t in np.linspace(0, 1, 26):
        ch = 0.052 * (1 - t ** 1.7) ** 0.8 + 0.007; m = FUSS + d * 0.215 * t + vor * (0.030 * np.sin(np.pi * t * 0.8) - 0.050 * t * t) - np.array([0.016, 0, 0]) * (1 - t) ** 2; S.append(((m + vor * ch * 0.5) * sp, (m - vor * ch * 0.5) * sp, nn * sp, 0.0066, 0.0058))
    return L.flosse('brust', S, 20)


def feld(P):
    x = np.abs(P[:, 0]); s = P[:, 1] + 0.5; z = P[:, 2]; t, b, w, m = umriss(np.clip(s, 0, 0.82)); q = np.stack([x, P[:, 1], z], 1) - np.array(AUGE); r = np.hypot(q[:, 1], q[:, 2]) * np.where(x > 0.012, 1, 9); hh = np.where(z > m, (z - m) / np.maximum(t - m, 1e-4), (z - m) / np.maximum(m - b, 1e-4)); return x, s, z, t, b, w, m, r, hh


def flossig(x, s, z, t, b):
    """0 Rumpf … 1 Flosse (senkrechte Flossen und Schwanz)"""
    return np.maximum.reduce([L.smooth(0.0, 0.006, z - t) * (s > 0.22) * (s < 0.80), L.smooth(0.0, 0.006, b - z) * (s > 0.35) * (s < 0.80), L.smooth(0.815, 0.835, s)])


def form(o):
    V = L.ecken(o); N = L.normalen(o); x, s, z, t, b, w, m, r, hh = feld(V); D = np.zeros(len(V)); ki = s - 0.205 - 0.035 * np.cos(np.clip(hh, -1, 1) * 1.45)
    D += 0.0050 * L.smooth(0.0, -0.012, ki) * L.smooth(-0.075, -0.012, ki) * (x > 0.01) - 0.0030 * np.exp(-(ki / 0.0045) ** 2) * (np.abs(hh) < 0.95)      # Kiemendeckel
    D += 0.0036 * np.exp(-((r - 0.0225) / 0.0050) ** 2) - 0.0018 * np.exp(-(r / 0.013) ** 2)
    D -= 0.0035 * np.exp(-((z + 0.0125 + 0.32 * s) / 0.0035) ** 2) * (s < 0.050)                                                                             # Maulspalte
    D += 0.0042 * np.exp(-((z - m) / 0.0050) ** 2) * L.smooth(0.60, 0.70, s) * (1 - L.smooth(0.79, 0.82, s)) * (0.75 + 0.25 * np.sin(s * 520)); L.setzen(o, V + N * D[:, None])


def haut(V):
    x, s, z, t, b, w, m, r, hh = feld(V); H = np.zeros(len(V)); fl = flossig(x, s, z, t, b); g = 0.5 * L.fbm(V, 9, 3) + 0.5 * L.fbm(V, 34, 4)
    # Schuppen: versetztes Bogenmuster, am Kopf keine
    f = 92.0; u = s * f; v = z * f * 1.15; k = np.floor(v); uu = (u + 0.5 * (k % 2)) % 1.0 - 0.5; vv = v - k - 0.5; sch = np.hypot(uu * 1.1, vv); mask = L.smooth(0.215, 0.25, s) * (1 - fl) * (1 - L.smooth(0.72, 0.80, s)); H += 0.0011 * L.smooth(0.62, 0.30, sch) * mask
    ki = s - 0.205 - 0.035 * np.cos(np.clip(hh, -1, 1) * 1.45)
    ruecken = np.array([0.018, 0.062, 0.082]); flanke = np.array([0.42, 0.47, 0.48]); bauch = np.array([0.62, 0.63, 0.60]); gelb = np.array([0.42, 0.30, 0.055])
    a = L.smooth(0.10, 0.62, hh + 0.10 * g)[:, None]; C = flanke[None] * (1 - a) + ruecken[None] * a; a = L.smooth(-0.35, -0.85, hh)[:, None]; C = C * (1 - a) + bauch[None] * a
    C = C * (1 + 0.20 * g[:, None] - 0.16 * (L.smooth(0.30, 0.62, sch) * mask)[:, None]); band = np.sin(s * 46 + 1.2) * 0.5 + 0.5; C = C * (1 - 0.22 * (band ** 3 * L.smooth(0.0, 0.5, hh) * mask)[:, None])
    st = np.exp(-((z - m - 0.045 * L.smooth(0.55, 0.2, s) * (hh > -1)) / 0.0050) ** 2) * mask; C = C * (1 - 0.35 * st[:, None]) + gelb[None] * (0.35 * st[:, None])
    strahl = 0.5 + 0.5 * np.sin(np.where(s > 0.8, np.arctan2(z, s - 0.70) * 95, (s + 0.55 * np.abs(z)) * 330)); F = gelb[None] * (0.62 + 0.38 * strahl)[:, None] * np.where(s > 0.80, 1.0, 0.75)[:, None] + np.array([0.03, 0.05, 0.05])[None] * (0.55 * L.smooth(0.95, 1.0, s))[:, None]
    br = ((np.linalg.norm(V - FUSS, axis=1) < 0.24) & (x > w * np.sqrt(np.clip(1 - np.abs(hh) ** 1.72, 0, 1)) + 0.010) & (s > 0.24) & (z < 0.01)) * 1.0; fa = np.maximum(fl, br * 0.8)[:, None]; C = C * (1 - fa) + F * fa; H += 0.0008 * strahl * np.maximum(fl, br)
    iris = L.smooth(0.0205, 0.0185, r)[:, None]; C = C * (1 - iris) + np.array([0.55, 0.47, 0.22])[None] * iris; pu = L.smooth(0.0112, 0.0098, r)[:, None]; C = C * (1 - pu) + 0.006 * pu; C = C * (1 - 0.55 * np.exp(-((r - 0.0215) / 0.0020) ** 2))[:, None]
    dk = np.clip(0.55 * np.exp(-(ki / 0.0040) ** 2) * (np.abs(hh) < 0.95) + 0.7 * np.exp(-((z + 0.0125 + 0.32 * s) / 0.0028) ** 2) * (s < 0.050) + 0.7 * np.exp(-(((s - 0.236) / 0.012) ** 2 + ((z - 0.050) / 0.014) ** 2)) * (x > 0.01), 0, 1)[:, None]; C = C * (1 - dk) + np.array([0.012, 0.018, 0.02])[None] * dk
    R = 0.24 + 0.10 * g + 0.20 * fa[:, 0] + 0.05 * np.clip(hh, 0, 1); R = R * (1 - 0.65 * pu[:, 0]); return np.clip(C, 0.004, 0.9), np.clip(R, 0.08, 0.9), H


BREIT, HOCH = 512, 256


def lage(P, fi, C, N):
    # reine Seitenansicht: der flache Körper verzerrt kaum; Brustflosse als eigenes Feld unten rechts
    x, s, z = P[:, 0], P[:, 1] + 0.5, P[:, 2]; u = 6 + s * 490; v = 126 + z * 560; t, b, w, m = umriss(np.clip(C[:, 1] + 0.5, 0, 0.82)); zz = C[:, 2]; hh = np.where(zz > m, (zz - m) / np.maximum(t - m, 1e-4), (m - zz) / np.maximum(m - b, 1e-4))
    br = (C[:, 0] > w * np.sqrt(np.clip(1 - np.clip(hh, 0, 1) ** 1.72, 0, 1)) + 0.007) & (C[:, 1] + 0.5 > 0.25) & (C[:, 1] + 0.5 < 0.50) & (zz < 0.03) & (C[:, 0] > 0.03)
    k = br[fi]; u[k] = 300 + (s[k] - 0.24) * 430; v[k] = 238 + (z[k] - 0.01) * 330; return np.stack([u / BREIT, v / HOCH], 1)


def massstab(s):
    return np.full_like(s, 500.0)


def dichte(V):
    s = V[:, 1] + 0.5; t, b, w, m = umriss(np.clip(s, 0, 0.82)); return np.maximum(0.35 * (s < 0.12), 0.45 * ((V[:, 2] > t) | (V[:, 2] < b) | (s > 0.82)))


STUFEN = (1500, 460, 130); ABSTAND = 0.0075
BLICKE = [((2.6, -0.02, 0.10), (0, 0.0, 0), 80), ((0.95, -1.05, 0.30), (0, -0.20, 0.0), 80), ((-1.0, 1.45, 0.95), (0, 0.06, 0), 62), ((1.2, -1.1, -0.9), (0, 0.0, 0), 62), ((0.0, -0.02, 2.6), (0, 0.0, 0), 80), ((1.2, 1.35, 0.35), (0, 0.25, 0), 80)]


def bauen(schnell=False):
    vx = 0.0032 if schnell else 0.0023; o = L.verschmelzen([rumpf()] + flossen() + [brust(1), brust(-1)], vx); k = 0.0032 / vx; L.glaetten(o, max(2, int(3 * k * k)), None); return o
