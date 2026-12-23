# Delfin (Großer Tümmler) nach echten Maßen: Schnabel mit Stirnwulst, Maulspalte, Auge, Blasloch, Sichel-Rückenflosse, Brustflossen, Fluke.
# Länge = 1; s = 0 Schnabelspitze … 1 Kerbe der Fluke; Blender: y = s − 0,5 (Schnabel bei −0,5 = Spiel +Z), z oben, x links.
import numpy as np
import faunalib as L

# s, Oberkante, Unterkante, halbe Breite, Höhe der breitesten Stelle (alles in Längen)
UMRISS = [
    (0.000, -0.0135, -0.0205, 0.0050, -0.0170), (0.006, -0.0085, -0.0258, 0.0105, -0.0175), (0.016, -0.0060, -0.0290, 0.0142, -0.0180), (0.032, -0.0035, -0.0318, 0.0170, -0.0180),
    (0.048, 0.0000, -0.0348, 0.0202, -0.0175), (0.057, 0.0045, -0.0368, 0.0235, -0.0165), (0.066, 0.0165, -0.0390, 0.0290, -0.0135), (0.078, 0.0305, -0.0420, 0.0360, -0.0085),
    (0.095, 0.0415, -0.0462, 0.0440, -0.0050), (0.120, 0.0500, -0.0530, 0.0525, -0.0030), (0.150, 0.0545, -0.0600, 0.0585, -0.0020), (0.200, 0.0605, -0.0685, 0.0668, -0.0010),
    (0.280, 0.0705, -0.0780, 0.0765, 0.0000), (0.360, 0.0780, -0.0835, 0.0822, 0.0010), (0.440, 0.0810, -0.0840, 0.0826, 0.0020), (0.520, 0.0790, -0.0790, 0.0770, 0.0030),
    (0.600, 0.0715, -0.0680, 0.0655, 0.0040), (0.680, 0.0605, -0.0535, 0.0500, 0.0050), (0.760, 0.0480, -0.0385, 0.0335, 0.0060), (0.840, 0.0355, -0.0255, 0.0200, 0.0055),
    (0.910, 0.0250, -0.0165, 0.0125, 0.0045), (0.960, 0.0170, -0.0110, 0.0095, 0.0030), (0.992, 0.0090, -0.0050, 0.0060, 0.0020),
]
AUGE = (0.0548, 0.1335 - 0.5, -0.0125)


def umriss(s):
    return [L.kurve(UMRISS, k, s) for k in (1, 2, 3, 4)]


def rumpf(n=72):
    S = np.concatenate([np.linspace(0, 0.02, 14)[:-1], np.linspace(0.02, 0.16, 44)[:-1], np.linspace(0.16, 0.992, 90)]); R = []
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    for s in S:
        t, b, w, m = [float(v) for v in umriss(np.array([s]))]
        # Querschnitt: Kopf voll und rund, Schwanzstiel oben und unten zum Kiel zugeschärft
        k = float(L.smooth(0.70, 0.86, np.array([s]))[0]); eo = 2.12 * (1 - k) + 1.45 * k; eu = 2.2 * (1 - k) + 1.5 * k
        c, q = np.cos(a), np.sin(a); e = np.where(q >= 0, eo, eu)
        x = w * np.sign(c) * np.abs(c) ** (2 / e); z = np.sign(q) * np.abs(q) ** (2 / e); z = m + np.where(z >= 0, z * (t - m), z * (m - b))
        R.append(np.stack([x, np.full(n, s - 0.5), z], 1))
    return L.ringe('rumpf', R)


def ruecken():
    # Sichel: Vorderkante schwingt nach hinten, Spitze steht hinter dem Ansatz, Hinterkante hohl
    S = []
    for t in np.linspace(0, 1, 26):
        h = 0.055 + 0.128 * t - 0.012
        le = 0.452 + 0.150 * t ** 1.55 + 0.004 * np.sin(np.pi * t); te = 0.586 - 0.021 * np.sin(np.pi * t) + 0.023 * t ** 2.2
        ch = max(te - le, 0.008); f = 1 + 0.9 * np.exp(-t / 0.10)
        le2 = le - 0.020 * np.exp(-t / 0.12); te2 = le + ch + 0.022 * np.exp(-t / 0.12)
        S.append(((0, le2 - 0.5, h), (0, te2 - 0.5, h - 0.004 * t), (1, 0, 0), ch * 0.150 * f, 0.0036))
    return L.flosse('ruecken', S)


def brust(sg):
    S = []; d = np.array([0.72, 0.50, -0.48]); d /= np.linalg.norm(d)   # nach außen, hinten, unten
    vor = np.array([0.42, -0.90, -0.10]); vor -= d * (vor @ d); vor /= np.linalg.norm(vor); nn = np.cross(d, vor)
    O = np.array([0.040, 0.262 - 0.5, -0.044])
    for t in np.linspace(0, 1, 24):
        ln = 0.182 * t; ch = 0.070 * (1 - 0.18 * t - 0.62 * t ** 2.6) * np.sqrt(max(0.0, 1 - t ** 9)) + 0.005
        bog = -0.050 * t ** 2.1                                         # die Spitze schwingt nach hinten
        m = O + d * ln + vor * bog; f = 1 + 1.0 * np.exp(-t / 0.12)
        le = m + vor * ch * 0.52; te = m - vor * ch * 0.48
        p = [q * np.array([sg, 1, 1]) for q in (le, te)]
        S.append((p[0], p[1], nn * np.array([sg, 1, 1]), ch * 0.155 * f, 0.0034))
    return L.flosse('brust', S)


def fluke(sg):
    S = []
    for t in np.linspace(0, 1, 28):
        x = 0.128 * t - 0.004
        le = 0.922 + 0.090 * t ** 1.45 + 0.006 * t; te = 0.9985 + 0.020 * np.sin(np.pi * min(1, t * 0.9)) - 0.004 * (1 - t) + 0.034 * t ** 2.4 - 0.006 * np.exp(-t / 0.05)
        ch = max(te - le, 0.007); z = 0.0035 + 0.007 * t * t; f = 1 + 0.55 * np.exp(-t / 0.12)
        S.append(((sg * x, le - 0.5, z), (sg * x, le + ch - 0.5, z - 0.001), (0, 0, 1), ch * 0.150 * f, 0.0034))
    return L.flosse('fluke', S)


def aussen(P):
    """wie weit ein Punkt vor der Rumpfhaut liegt (1 = Haut): trennt Flossen vom Rumpf"""
    t, b, w, m = umriss(np.clip(P[:, 1] + 0.5, 0, 0.99)); z = P[:, 2]; h = np.where(z >= m, t - m, m - b); return np.hypot(P[:, 0] / np.maximum(w, 1e-4), (z - m) / np.maximum(h, 1e-4))


def feld(P):
    """gemeinsame Größen je Punkt (Seite gespiegelt: x ≥ 0)"""
    x = np.abs(P[:, 0]); s = P[:, 1] + 0.5; z = P[:, 2]; t, b, w, m = umriss(np.clip(s, 0, 0.99)); Q = np.stack([x, P[:, 1], z], 1)
    ml = -0.0205 - 0.0035 * L.smooth(0.0, 0.05, s) + 0.0025 * L.smooth(0.05, 0.085, s) + 0.0085 * L.smooth(0.085, 0.118, s); mk = (1 - L.smooth(0.110, 0.122, s)) * L.smooth(0.0002, 0.0016, x)
    q = Q - np.array(AUGE); r = np.sqrt((q[:, 1] / 1.45) ** 2 + q[:, 2] ** 2); ka = (s < 0.17) * (s > 0.1) * 1.0
    bl = np.sqrt(x ** 2 + (s - 0.1435) ** 2); bk = np.exp(-((bl - 0.0072) / 0.0012) ** 2) * (s < 0.1455) * (z > 0.03)
    return Q, x, s, z, t, b, w, m, z - ml, mk, q, r, ka, bl, bk


def form(o):
    """größere Hautformen auf dem dichten Netz (Lippen, Falte vor der Stirn, Lider, Blasloch, weiche Unebenheit)"""
    V = L.ecken(o); N = L.normalen(o); P, x, s, z, t, b, w, m, dm, mk, q, r, ka, bl, bk = feld(V); D = np.zeros(len(V))
    D -= 0.0012 * np.exp(-(dm / 0.0024) ** 2) * mk; D += 0.0010 * np.exp(-((np.abs(dm) - 0.0046) / 0.0024) ** 2) * mk
    fa = 0.0575 + 0.010 * np.clip(-z / 0.03, 0, 1); D -= 0.0022 * np.exp(-((s - fa) / 0.0036) ** 2) * L.smooth(-0.018, 0.002, z)
    D += 0.0018 * np.exp(-((r - 0.0066) / 0.0023) ** 2) * ka - 0.0026 * np.exp(-(r / 0.0042) ** 2) * ka
    D += 0.0012 * np.exp(-(bl / 0.011) ** 2) * (z > 0.03) - 0.0016 * np.exp(-((bl - 0.0072) / 0.0022) ** 2) * (s < 0.1465) * (z > 0.03)
    D += 0.00040 * L.fbm(P, 22, 3)
    L.setzen(o, V + N * D[:, None])


def haut(V):
    """Haut je Texturpunkt: Farbe (linear), Rauheit, feine Höhe (in Längen)"""
    P, x, s, z, t, b, w, m, dm, mk, q, r, ka, bl, bk = feld(V); H = np.zeros(len(V)); rg = np.random.default_rng(6)
    # Maulspalte, Lidspalten, Blasloch, Halsfalten, Riefen quer zum Körper
    H -= 0.0016 * np.exp(-(dm / 0.0009) ** 2) * mk
    for dz, st in ((0.0098, 0.0008), (-0.0092, 0.0007), (0.0140, 0.0005), (-0.0134, 0.0004)): H -= st * np.exp(-((q[:, 2] - dz + 11 * q[:, 1] ** 2 * np.sign(dz)) / 0.0010) ** 2) * np.exp(-(q[:, 1] / 0.011) ** 2) * ka
    H -= 0.0016 * bk
    for s0 in (0.174, 0.187, 0.201, 0.216): H -= 0.00042 * np.exp(-((s - s0 - 0.35 * (z + 0.04) ** 2 - 0.0016 * L.rauschen(P, 38, 5)) / 0.0011) ** 2) * L.smooth(0.03, -0.03, z) * L.smooth(0.004, 0.02, x)
    koerper = L.smooth(0.20, 0.30, s) * (1 - L.smooth(0.84, 0.92, s))
    H += 0.000020 * np.sin((s + 0.004 * L.rauschen(P, 20, 9)) * 2 * np.pi * 96) * koerper + 0.00010 * L.fbm(P, 95, 4, 3)
    # Rakespuren: Gruppen heller, paralleler Striche (Bissspuren von Artgenossen), dazu einzelne lange Kratzer
    narbe = np.zeros(len(V))
    def auf(s0, z0):
        tt, bb, ww, mm = [float(v) for v in umriss(np.array([s0]))]; hh = np.clip((z0 - mm) / (tt - mm if z0 > mm else mm - bb), -0.97, 0.97); return np.array([ww * np.sqrt(1 - hh * hh), s0 - 0.5, z0])
    def strich(s0, z0, ri, ln, br, k):
        d = np.array([np.cos(ri), np.sin(ri)]) * ln / 2; p = [auf(float(np.clip(s0 + d[0] * f, 0.17, 0.9)), z0 + d[1] * f) for f in (-1, -0.33, 0.33, 1)]; e = 0
        for i in range(3):
            A, B = p[i], p[i + 1]; dd = B - A; tt = np.clip(((P - A) @ dd) / (dd @ dd), 0, 1); g = (i + tt) / 3; e = np.maximum(e, np.exp(-(np.linalg.norm(P - (A + tt[:, None] * dd), axis=1) / br) ** 2) * np.clip(np.minimum(g, 1 - g) * 5, 0, 1))
        return e * k
    for g in range(13):
        s0 = rg.uniform(0.24, 0.82); tt, bb, ww, mm = [float(v) for v in umriss(np.array([s0]))]; h0 = rg.uniform(-0.2, 0.8); z0 = mm + h0 * (tt - mm if h0 > 0 else mm - bb); ri = rg.uniform(-0.8, 0.8); ln = rg.uniform(0.020, 0.060)
        for k in range(rg.integers(2, 6)): narbe = np.maximum(narbe, strich(s0 - np.sin(ri) * k * 0.0052, z0 + np.cos(ri) * k * 0.0052, ri + rg.uniform(-0.05, 0.05), ln * rg.uniform(0.7, 1.1), 0.00085, rg.uniform(0.35, 0.9)))
    for g in range(5): narbe = np.maximum(narbe, strich(rg.uniform(0.3, 0.75), rg.uniform(-0.02, 0.05), rg.uniform(-0.5, 0.5), rg.uniform(0.06, 0.12), 0.0010, 0.55))
    H -= 0.00030 * narbe
    # Farbe: dunkler Rückenmantel mit Bogen unter der Flosse, graue Flanke, heller Bauch, lichter Zügel vom Auge zur Brustflosse
    hh = np.where(z > m, (z - m) / np.maximum(t - m, 1e-4), (z - m) / np.maximum(m - b, 1e-4)); g = 0.045 * L.fbm(P, 7, 21) + 0.03 * L.fbm(P, 24, 22)
    mantel = 0.30 + 0.24 * L.smooth(0.10, 0.02, s) - 0.40 * np.exp(-((s - 0.50) / 0.12) ** 2) - 0.10 * L.smooth(0.62, 0.9, s) + 0.10 * np.exp(-((s - 0.27) / 0.07) ** 2)
    bauch = -0.34 - 0.10 * np.exp(-((s - 0.42) / 0.16) ** 2) - 0.55 * L.smooth(0.66, 0.80, s) + 0.18 * L.smooth(0.13, 0.06, s)
    ink = np.array([0.030, 0.042, 0.058]); grau = np.array([0.122, 0.152, 0.186]); hell = np.array([0.66, 0.655, 0.635]); rosa = np.array([0.70, 0.60, 0.565])
    kM = L.smooth(-0.11, 0.13, hh - mantel + g)[:, None]; kB = L.smooth(0.07, -0.18, hh - bauch + g * 1.2)[:, None]
    C = grau[None] * (1 + 1.1 * g[:, None]) * (1 - kM) + ink[None] * (1 + 1.2 * g[:, None]) * kM
    C = C * (1 - kB) + (hell[None] * (1 - 0.30 * np.clip(L.fbm(P, 9, 31), 0, 1))[:, None] + (rosa - hell)[None] * (0.35 * np.clip(L.fbm(P, 5, 33) + 0.2, 0, 1))[:, None]) * kB
    zu = L.streifen(P, (0.055, 0.150 - 0.5, -0.014), (0.062, 0.240 - 0.5, -0.040), 0.011)[:, None] * 0.35; C = C * (1 - zu) + np.array([0.30, 0.32, 0.34])[None] * zu
    # Flossen dunkel mit hellerer Hinterkante, Unterseite der Fluke grau
    d, vor, nn, O = brustachsen(); lb = (P - O) @ d
    fl = np.maximum(np.maximum(L.smooth(0.004, 0.018, z - t) * (s > 0.4) * (s < 0.7), L.smooth(0.002, 0.012, x - w) * (s > 0.88)), L.smooth(0.010, 0.030, lb) * L.smooth(1.03, 1.12, aussen(P)) * (s > 0.2) * (s < 0.52) * (z < 0.02))[:, None]
    C = C * (1 - fl) + np.array([0.036, 0.048, 0.064])[None] * (1 + 1.8 * g[:, None]) * fl
    dk = np.clip(np.exp(-(r / 0.0092) ** 2) * ka * 0.85 + 0.85 * np.exp(-(dm / 0.0011) ** 2) * mk + 0.85 * bk, 0, 1)[:, None]; C = C * (1 - dk) + np.array([0.012, 0.014, 0.018])[None] * dk
    zl = L.streifen(P, (0.050, 0.075 - 0.5, -0.006), (0.0525, 0.128 - 0.5, -0.0115), 0.0036)[:, None] * 0.5; C = C * (1 - zl) + ink[None] * 0.7 * zl
    li = (np.exp(-((dm + 0.0052) / 0.0030) ** 2) * mk * 0.35)[:, None]; C = C * (1 - li) + np.array([0.42, 0.42, 0.42])[None] * li
    C = C + (np.array([0.42, 0.44, 0.46])[None] - C) * (0.40 * narbe[:, None])
    pt = np.clip(L.rauschen(P, 150, 41) - 0.74, 0, 1) * 2.2 * (hh > -0.2) * (s > 0.18); C = C + (np.array([0.30, 0.32, 0.34])[None] - C) * np.clip(pt * 0.45, 0, 0.3)[:, None]
    R = 0.29 + 0.05 * L.fbm(P, 30, 51) + 0.14 * narbe + 0.05 * kB[:, 0] - 0.05 * kM[:, 0]
    return np.clip(C, 0.004, 0.9), np.clip(R, 0.14, 0.8), H


def brustachsen():
    d = np.array([0.72, 0.50, -0.48]); d /= np.linalg.norm(d); vor = np.array([0.42, -0.90, -0.10]); vor -= d * (vor @ d); vor /= np.linalg.norm(vor)
    return d, vor, np.cross(d, vor), np.array([0.040, 0.262 - 0.5, -0.044])


# Texturlage: Körper und Rückenflosse in einer Fläche (längs × Umfang, Kopf 1,9-fach so dicht), darunter Fluke und Brustflosse (oben/unten)
_S = np.linspace(0, 1.03, 400); _DI = 0.84 + 1.06 * (1 - L.smooth(0.13, 0.30, _S)); _U = np.concatenate([[0], np.cumsum((_DI[1:] + _DI[:-1]) / 2 * np.diff(_S))]); BREIT, HOCH = 1024, 512; PX = 1008 / _U[-1]


def bogen(P):
    """Bogenlänge am Umfang von der breitesten Stelle aus (oben positiv), je Punkt"""
    x = np.abs(P[:, 0]); s = np.clip(P[:, 1] + 0.5, 0, 0.99); z = P[:, 2]; t, b, w, m = umriss(s); o = z >= m; h = np.where(o, t - m, m - b)
    a = np.arctan2(np.abs(z - m) / np.maximum(h, 1e-5), x / np.maximum(w, 1e-5)); a = np.minimum(a, np.pi / 2); T = np.linspace(0, 1, 13); g = np.zeros(len(P)); px, pz = w, np.zeros(len(P))
    for k in T[1:]:
        qx, qz = w * np.cos(a * k), h * np.sin(a * k); g += np.hypot(qx - px, qz - pz); px, pz = qx, qz
    return np.where(o, g + np.maximum(0, z - t) * (z > t), -g)


def teile(C, N):
    d, vor, nn, O = brustachsen(); s = C[:, 1] + 0.5; w = umriss(np.clip(s, 0, 0.99))[2]; a = np.zeros(len(C), int); lb = (C - O) @ d
    br = (lb > 0.026) & (aussen(C) > 1.10) & (s < 0.52) & (s > 0.2) & (C[:, 2] < 0.02); a[br] = np.where(N[br] @ nn > 0, 1, 2)
    fl = (s > 0.905) & (C[:, 0] > w * 0.55 + 0.002); a[fl] = np.where(N[fl, 2] > 0, 3, 4); return a


def lage(P, fi, C, N):
    a = teile(C, N)[fi]; d, vor, nn, O = brustachsen(); s = P[:, 1] + 0.5; x = P[:, 0]
    di = np.interp(s, _S, _DI) * PX; u = 8 + np.interp(s, _S, _U) * PX; v = 326 + bogen(P) * di; q = 1020.0
    lb = (P - O) @ d; lv = (P - O) @ vor
    for k, (ux, vy) in {1: (6, 94), 2: (212, 94)}.items(): i = a == k; u[i] = ux + (lb[i] - 0.02) * q * 1.0; v[i] = vy + lv[i] * q * 1.0
    for k, (ux, vy) in {3: (440, 8), 4: (600, 8)}.items(): i = a == k; u[i] = ux + x[i] * q * 1.08; v[i] = vy + (s[i] - 0.90) * q * 1.0 + 12
    return np.stack([u / BREIT, v / HOCH], 1)


def massstab(s):
    return np.interp(s, _S, _DI) * PX


def dichte(V):
    d, vor, nn, O = brustachsen(); s = V[:, 1] + 0.5; t, b, w, m = umriss(np.clip(s, 0, 0.99)); fl = ((V[:, 2] > t + 0.004) & (s > 0.4)) | ((V[:, 0] > w + 0.003) & (s > 0.9)) | (((V - O) @ d > 0.026) & (aussen(V) > 1.1) & (s > 0.2) & (s < 0.52) & (V[:, 2] < 0.02))
    return np.maximum(0.45 * (1 - L.smooth(0.15, 0.26, s)), 0.55 * fl)


def augen(o):
    """zwei Augäpfel, alle Texturpunkte auf einem dunklen, glänzenden Fleck (rechte untere Ecke)"""
    import bmesh
    bm = bmesh.new(); bm.from_mesh(o.data); uv = bm.loops.layers.uv.active
    for sg in (1, -1):
        g = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1.0)
        for v in g['verts']: v.co = (sg * (AUGE[0] - 0.0030) + v.co.x * 0.0046, AUGE[1] + v.co.y * 0.0066, AUGE[2] + v.co.z * 0.0046)
        for f in {f for v in g['verts'] for f in v.link_faces}:
            for lo in f.loops: lo[uv].uv = (0.994, 0.012)
    bm.to_mesh(o.data); bm.free()


STUFEN = (6800, 2000, 560)
BLICKE = [((2.6, -0.02, 0.35), (0, 0.0, 0.0), 80), ((0.62, -0.95, 0.16), (0, -0.30, 0.0), 95), ((-0.95, 1.35, 0.85), (0, 0.06, 0), 62), ((1.5, -0.75, -1.1), (0, 0.0, 0), 62), ((0.0, -0.02, 2.6), (0, 0.0, 0), 80)]


def bauen(schnell=False):
    o = L.verschmelzen([rumpf(), ruecken(), brust(1), brust(-1), fluke(1), fluke(-1)], 0.0021 if schnell else 0.00135)
    V = L.ecken(o); s = V[:, 1] + 0.5; t, b, w, m = umriss(np.clip(s, 0, 0.99)); x = np.abs(V[:, 0]); k = 0.0021 / (0.0021 if schnell else 0.00135)
    an = np.maximum.reduce([np.exp(-((V[:, 2] - t) / 0.013) ** 2) * (s > 0.42) * (s < 0.64) * (x < 0.03), np.exp(-(np.linalg.norm(np.stack([x, V[:, 1], V[:, 2]], 1) - np.array([0.055, 0.268 - 0.5, -0.052]), axis=1) / 0.036) ** 4), np.exp(-((x - w) / 0.010) ** 2) * (s > 0.9)])
    L.glaetten(o, int(3 * k * k), None); L.glaetten(o, int(26 * k * k), an * 0.9, 0.5, -0.12)
    return o
