# Meeresschildkröte (Grüne Meeresschildkröte) nach echten Maßen: herzförmiger Panzer mit Wirbel-, Rippen- und Randschilden, Hornschnabel, lange
# Vorderflossen mit Knick am Handgelenk, kurze Ruderflossen hinten. Länge = 1 (s = 0 Schnabel … 1 Spitzen der Hinterflossen);
# Blender: y = s − 0,5 (Schnabel bei −0,5 = Spiel +Z), z oben (Bauchpanzer unten bei −0,075), x links. Bewegt sich über die Flossen (fauna600.ts, gait 2).
import numpy as np
import faunalib as L

S = L.smooth
# s, halbe Breite, Rücken, Bauch
PANZER = [(0.195, 0.075, 0.052, -0.040), (0.215, 0.135, 0.078, -0.056), (0.250, 0.190, 0.105, -0.068), (0.300, 0.236, 0.132, -0.074), (0.370, 0.272, 0.156, -0.076), (0.450, 0.287, 0.168, -0.076), (0.540, 0.281, 0.166, -0.075),
          (0.630, 0.257, 0.150, -0.072), (0.720, 0.216, 0.123, -0.066), (0.800, 0.164, 0.090, -0.058), (0.865, 0.109, 0.058, -0.049), (0.910, 0.062, 0.032, -0.040), (0.938, 0.022, 0.006, -0.028)]
# s, halbe Breite, oben, unten
KOPF = [(0.000, 0.0100, 0.0050, -0.0150), (0.008, 0.0190, 0.0150, -0.0225), (0.025, 0.0330, 0.0290, -0.0310), (0.050, 0.0460, 0.0430, -0.0380), (0.085, 0.0560, 0.0530, -0.0430), (0.120, 0.0590, 0.0560, -0.0450), (0.155, 0.0555, 0.0520, -0.0460),
        (0.190, 0.0580, 0.0480, -0.0480), (0.230, 0.0720, 0.0480, -0.0520), (0.290, 0.0900, 0.0500, -0.0560)]
AUGE = np.array([0.0455, 0.0640 - 0.5, 0.0190])
VB = np.array([(0.150, 0.330, -0.020), (0.250, 0.285, -0.020), (0.345, 0.275, -0.024), (0.430, 0.315, -0.030), (0.505, 0.400, -0.036), (0.560, 0.505, -0.042), (0.592, 0.610, -0.046), (0.600, 0.690, -0.047)])      # Bahn der Vorderflosse (x, s, z)
VC = (0.100, 0.112, 0.120, 0.124, 0.116, 0.092, 0.058, 0.014); VD = (0.052, 0.046, 0.040, 0.034, 0.027, 0.020, 0.014, 0.009)
HB = np.array([(0.105, 0.780, -0.028), (0.165, 0.835, -0.032), (0.212, 0.890, -0.038), (0.238, 0.945, -0.044), (0.244, 0.992, -0.047)]); HC = (0.078, 0.092, 0.108, 0.094, 0.026); HD = (0.042, 0.034, 0.026, 0.018, 0.009)


def breite(s): return L.kurve(PANZER, 1, np.clip(s, 0.195, 0.938))


def panzer(n=96):
    R = []; a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    for s in np.concatenate([np.linspace(0.195, 0.24, 14)[:-1], np.linspace(0.24, 0.90, 70)[:-1], np.linspace(0.90, 0.938, 10)]):
        w, t, b = [float(L.kurve(PANZER, k, np.array([s]))[0]) for k in (1, 2, 3)]; c, q = np.cos(a), np.sin(a); rz = -0.012                     # Rand liegt tief, der Rücken wölbt sich
        x = w * np.sign(c) * np.abs(c) ** 0.86; z = np.where(q >= 0, rz + (t - rz) * np.abs(q) ** 0.92, rz + (b - rz) * np.abs(q) ** 0.62); R.append(np.stack([x, np.full(n, s - 0.5), z], 1))
    return L.ringe('panzer', R)


def kopf(n=48):
    R = []; a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    for s in np.concatenate([np.linspace(0, 0.02, 10)[:-1], np.linspace(0.02, 0.29, 50)]):
        w, t, b = [float(L.kurve(KOPF, k, np.array([s]))[0]) for k in (1, 2, 3)]; c, q = np.cos(a), np.sin(a); R.append(np.stack([w * np.sign(c) * np.abs(c) ** 0.92, np.full(n, s - 0.5), np.where(q >= 0, q * t, -q * b)], 1))
    return L.ringe('kopf', R)


def ruder(name, B, C, D, sg, n=34):
    t = np.linspace(0, 1, len(B)); tab = [(t[i], *B[i], C[i], D[i]) for i in range(len(B))]; T = np.linspace(0, 1, n); Q = np.stack([L.kurve(tab, k, T) for k in range(1, 6)], 1); d = np.gradient(Q[:, :2], axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); O = []
    for i in range(n):
        v = np.array([d[i, 1], -d[i, 0], 0.0]); p = np.array([Q[i, 0], Q[i, 1] - 0.5, Q[i, 2]]); sp = np.array([sg, 1, 1]); O.append(((p + v * Q[i, 3] * 0.46) * sp, (p - v * Q[i, 3] * 0.54) * sp, (0, 0, 1), Q[i, 4], max(0.0075, Q[i, 4] * 0.22)))
    return L.flosse(name, O, 32)


def schwanz(n=20):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False); return L.ringe('schwanz', [np.stack([r * np.cos(a), np.full(n, s - 0.5), -0.030 + r * 0.8 * np.sin(a)], 1) for s, r in ((0.86, 0.030), (0.90, 0.026), (0.935, 0.018), (0.960, 0.011), (0.972, 0.005))])


def zellen(P, f, seed=3):
    """Zellmuster (3D): Abstand zur nächsten Zelle und Nähe zur Fuge (F2 − F1), beides in Zellen; dazu ein Zufallswert je Zelle"""
    Q = P * f; i = np.floor(Q).astype(np.int64); F1 = np.full(len(P), 9.0); F2 = np.full(len(P), 9.0); W = np.zeros(len(P))
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                a, b, c = i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz; p = np.stack([a + 0.15 + 0.7 * L._h(a, b, c, seed), b + 0.15 + 0.7 * L._h(a, b, c, seed + 7), c + 0.15 + 0.7 * L._h(a, b, c, seed + 13)], 1); d = np.linalg.norm(Q - p, axis=1); n = d < F1
                F2 = np.where(n, F1, np.minimum(F2, d)); W = np.where(n, L._h(a, b, c, seed + 29), W); F1 = np.where(n, d, F1)
    return F1, F2 - F1, W


WS = np.array([0.232, 0.352, 0.490, 0.628, 0.752, 0.862]); RS = np.array([0.285, 0.420, 0.560, 0.692, 0.808])


def schilde(P):
    """Abstand zur nächsten Schildfuge des Rückenpanzers (Längen), Kennung des Schilds, Lage im Schild (−1 vorn … 1 hinten), Randschild ja/nein"""
    x = np.abs(P[:, 0]); s = P[:, 1] + 0.5; w = np.maximum(breite(s), 1e-3); u = x / w; k = np.interp(s, np.sort(np.concatenate([WS, RS])), [0.0, 1.0, 0.0, 1.0, 0.0, 1.0, 0.0, 1.0, 0.0, 1.0, 0.0]); xv = (0.080 + 0.052 * k) * np.interp(s, [0.2, 0.45, 0.75, 0.93], [0.95, 1.0, 0.86, 0.30])
    rand_ = np.maximum(0.80, 1 - 0.052 / w); m = u > rand_; mitte = (x < xv) & ~m; d = np.where(m, 9, np.abs(x - xv)); d = np.minimum(d, np.abs(u - rand_) * w)
    dv = np.abs(s[:, None] - WS[None] + 0.006 * np.cos(x / 0.03)[:, None] * 0.4); d = np.where(mitte, np.minimum(d, dv.min(1)), d); q = (s - 0.20 * (x - xv) * 0.55)[:, None] - RS[None]; seit = ~mitte & ~m; d = np.where(seit, np.minimum(d, np.abs(q).min(1)), d)
    th = np.arctan2(x / 0.287, (s - 0.50) / 0.40) / np.pi * 12.5; ft = np.abs(th - np.round(th)); d = np.where(m, np.minimum(d, ft * 0.078), d)
    kn = np.where(mitte, 10 + np.searchsorted(WS, s), np.where(m, 40 + np.round(th - 0.5), 20 + np.searchsorted(RS, s - 0.11 * (x - xv)))); g = np.where(mitte, WS[np.clip(np.searchsorted(WS, s), 0, 5)], RS[np.clip(np.searchsorted(RS, s - 0.11 * (x - xv)), 0, 4)]); return d, kn, np.clip((g - s) / 0.135, 0, 1), m, u


def teile(P):
    """Anteil Panzer oben, Bauchpanzer, Kopf, Flosse (0 … 1)"""
    x = np.abs(P[:, 0]); s = P[:, 1] + 0.5; z = P[:, 2]; w = breite(s); innen = S(1.035, 0.985, x / np.maximum(w, 1e-3)) * (s > 0.2) * (s < 0.936); oben = innen * S(-0.030, -0.020, z); unten = innen * S(-0.040, -0.050, z) * S(0.99, 0.90, x / np.maximum(w, 1e-3)); kopf_ = S(0.215, 0.195, s) * (x < 0.09); return oben, unten, kopf_


def form(o):
    V = L.ecken(o); N = L.normalen(o); ob, un, ko = teile(V); d, kn, lg, m, u = schilde(V); D = np.zeros(len(V)); ob = ob * (N[:, 2] > -0.25)
    D += ob * (-0.0062 * np.exp(-(d / 0.0042) ** 2) + 0.0034 * S(0.004, 0.030, d) + 0.0013 * L.fbm(V, 26, 5, 3))                                     # Fugen, gewölbte Schilde
    x = np.abs(V[:, 0]); s = V[:, 1] + 0.5; z = V[:, 2]; D -= un * 0.0032 * np.maximum(np.exp(-(x / 0.0035) ** 2), np.exp(-(np.abs((s * 7.2) % 1.0 - 0.5) / 7.2 / 0.0035) ** 2) * (x < 0.17))
    hf = (1 - np.maximum(ob, un)) * 1.0; F1, fu, we = zellen(V * np.array([1.0, 1.0, 1.6]), np.float64(30.0)); D += hf * (0.0026 * S(0.02, 0.30, fu) - 0.0010)       # große Hautschuppen
    q = np.stack([x, V[:, 1], z], 1) - AUGE; r = np.linalg.norm(q * np.array([0.6, 1, 1]), axis=1); D += ko * (0.0042 * np.exp(-((r - 0.0170) / 0.0042) ** 2) + 0.0030 * np.exp(-(r / 0.0105) ** 2))       # Lidring, Auge
    D -= ko * 0.0045 * np.exp(-((z + 0.0085 + 0.17 * s) / 0.0024) ** 2) * (s < 0.080) * (x > 0.004); D -= 0.0030 * np.exp(-(((x - 0.0075) / 0.0030) ** 2 + ((z - 0.0125) / 0.0026) ** 2)) * (s < 0.030); L.setzen(o, V + N * D[:, None])


def haut(V):
    x = np.abs(V[:, 0]); s = V[:, 1] + 0.5; z = V[:, 2]; ob, un, ko = teile(V); d, kn, lg, m, u = schilde(V); g = 0.55 * L.fbm(V, 11, 3) + 0.45 * L.fbm(V, 47, 4); f = L.fbm(V, 190, 6, 3); H = np.zeros(len(V))
    # Panzer: Bernsteinstrahlen, die im Schild nach vorn und außen fächern, dunkle Fugen, Algenhauch, Kratzer
    kz = L._h(kn.astype(np.int64), kn.astype(np.int64) * 3 + 1, np.zeros(len(V), np.int64), 5); w = np.arctan2(x - np.interp(s, [0.2, 0.9], [0.06, 0.03]) * (kn >= 20), 0.10 + lg * 0.16) * 9 + kz * 6.3; st = 0.5 + 0.5 * np.sin(w * 2.6 + 2.6 * L.fbm(V, 13, 21, 3) + 1.2 * f); st = st * (0.55 + 0.45 * L.fbm(V * np.array([3.0, 1.0, 1.0]), 20, 23, 3))
    C = np.array([0.105, 0.066, 0.026])[None] * (1 + 0.40 * g)[:, None]; a = np.clip(1.35 * S(0.30, 0.85, st), 0, 1)[:, None] * 0.70; C = C * (1 - a) + np.array([0.290, 0.165, 0.050])[None] * a; a = S(0.42, 0.10, st)[:, None] * 0.55; C = C * (1 - a) + np.array([0.030, 0.021, 0.012])[None] * a
    a = (np.exp(-(d / 0.0052) ** 2) * 0.80)[:, None]; C = C * (1 - a) + np.array([0.030, 0.026, 0.016])[None] * a; a = (S(0.012, 0.004, np.abs(d - 0.0095)) * 0.22)[:, None]; C = C * (1 - a) + np.array([0.33, 0.25, 0.12])[None] * a
    al = S(0.10, 0.60, L.fbm(V, 7.5, 41, 4) + 0.25 * (s - 0.5))[:, None] * 0.38; C = C * (1 - al) + np.array([0.060, 0.082, 0.030])[None] * al; kr = S(0.62, 0.86, L.fbm(V * np.array([1.0, 0.16, 1.0]), 150, 51, 2)); C = C * (1 + 0.55 * kr)[:, None]; H += ob * (0.0010 * f + 0.0016 * L.fbm(V * np.array([1.0, 0.3, 1.0]), 90, 12, 2) - 0.0012 * kr)
    # Haut: dunkle Platten mit hellen Fugen, unten hell
    F1, fu, we = zellen(V * np.array([1.0, 1.0, 1.6]), np.float64(30.0)); F3, fv, wk = zellen(V, np.float64(85.0), 9); klein = S(0.30, 0.10, np.minimum(fu, 1)) * 0; fg = np.maximum(S(0.17, 0.04, fu), 0.45 * S(0.16, 0.04, fv))
    K = np.array([0.062, 0.050, 0.030])[None] * (1 + 0.65 * (we - 0.5) + 0.30 * g)[:, None]; a = (fg * 0.75)[:, None]; K = K * (1 - a) + np.array([0.330, 0.280, 0.150])[None] * a; hell = S(-0.030, -0.052, z + 0.010 * g) * S(0.30, 0.16, np.abs(s - 0.5) * 0 + 0.2) ; B = np.array([0.52, 0.44, 0.26])[None] * (1 + 0.14 * g - 0.20 * S(0.10, 0.03, fv))[:, None]
    a = (S(0.030, -0.020, -z - 0.028) * 0)[:, None]; H += (1 - np.maximum(ob, un)) * (0.0016 * S(0.02, 0.30, fv) + 0.0004 * f)
    C = K * (1 - ob[:, None]) + C * ob[:, None]; BP = B * (1 - 0.35 * np.exp(-(np.abs((s * 7.2) % 1.0 - 0.5) / 7.2 / 0.004) ** 2) * (x < 0.17))[:, None]; C = C * (1 - un[:, None]) + BP * un[:, None]
    kh = (ko * S(-0.012, -0.030, z) * 0.85)[:, None]; C = C * (1 - kh) + B * kh; sb = (ko * S(0.030, 0.014, s) * 0.75)[:, None]; C = C * (1 - sb) + np.array([0.115, 0.090, 0.045])[None] * sb
    q = np.stack([x, V[:, 1], z], 1) - AUGE; r = np.linalg.norm(q * np.array([0.6, 1, 1]), axis=1); au = (S(0.0118, 0.0108, r) * ko)[:, None]; C = C * (1 - au) + np.array([0.010, 0.008, 0.006])[None] * au; H *= 1 - au[:, 0]; li = (np.exp(-((r - 0.0150) / 0.0028) ** 2) * ko * 0.6)[:, None]; C = C * (1 - li) + np.array([0.030, 0.026, 0.018])[None] * li
    mu = (ko * np.exp(-((z + 0.0085 + 0.17 * s) / 0.0022) ** 2) * (s < 0.080) * 0.8)[:, None]; C = C * (1 - mu) + 0.012 * mu
    R = 0.46 + 0.12 * f + 0.16 * (1 - np.maximum(ob, un)) - 0.10 * ob * S(0.3, 0.7, st); R = R * (1 - 0.82 * au[:, 0]); return np.clip(C, 0.004, 0.85), np.clip(R, 0.07, 0.92), H


BREIT = HOCH = 768; AUTO_UV = True
def dichte(V):
    s = V[:, 1] + 0.5; x = np.abs(V[:, 0]); r = np.linalg.norm(np.stack([x, V[:, 1], V[:, 2]], 1) - AUGE, axis=1); return np.maximum(np.maximum(0.55 * (s < 0.20) * (x < 0.09), 0.30 * (x > breite(s) * 0.93)), 0.95 * (r < 0.021))
STUFEN = (7000, 2000, 420); ABSTAND = 0.0085
BLICKE = [((1.5, -1.5, 0.95), (0, 0, 0), 60), ((0.55, -1.10, 0.28), (0.02, -0.36, 0.01), 70), ((0.02, 0.01, 2.2), (0, 0, 0), 62), ((1.7, 0.9, 0.5), (0, 0.05, 0), 62), ((1.2, -0.9, -1.0), (0, 0, 0), 60), ((0.75, -0.55, 0.62), (0.05, -0.05, 0.12), 80)]


def bauen(schnell=False):
    vx = 0.0052 if schnell else 0.0036; o = L.verschmelzen([panzer(), kopf(), schwanz()] + [ruder('v', VB, VC, VD, sg) for sg in (1, -1)] + [ruder('h', HB, HC, HD, sg, 24) for sg in (1, -1)], vx); k = 0.0052 / vx; L.glaetten(o, max(3, int(5 * k * k)), None); return o
