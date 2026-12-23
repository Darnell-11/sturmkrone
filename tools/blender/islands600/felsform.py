# Insel-Kit 6.0 – NATUR-Formen: Abstandsfelder (numpy) für Kalkfels und Basalt, im Spielraum (x rechts, y oben, z vorn), Meter
# Jede Form liefert (Feld F mit F<0 = Fels, Farbe je Zelle über farbe()). Zufall nur über feste Startwerte.
import math, zlib
import numpy as np
f32 = np.float32


def rng(*k): return np.random.default_rng(zlib.crc32('|'.join(map(str, k)).encode()))
def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def smax(a, b, k): h = np.clip(0.5 + 0.5 * (a - b) / k, 0, 1); return b + (a - b) * h + k * h * (1 - h)
def smin(a, b, k): return -smax(-a, -b, k)


class G:
    """Gitter mit Rauschen: B-Spline-Rauschen achsweise ausmultipliziert (schnell), Streckung je Achse"""
    def __init__(g, id, lo, hi, h):
        g.id = id; g.h = h; g.lo = np.array(lo, f32); g.n = [int(math.ceil((b - a) / h)) + 1 for a, b in zip(lo, hi)]
        ax = [lo[i] + h * np.arange(g.n[i], dtype=f32) for i in range(3)]; g.ax = ax
        g.X, g.Y, g.Z = ax[0][:, None, None], ax[1][None, :, None], ax[2][None, None, :]; g.q = 0

    def nz(g, lam, seed=None, off=0.0):
        """Rauschen, Wellenlänge lam (Zahl oder je Achse), Streuung 1"""
        lam = (lam,) * 3 if not isinstance(lam, tuple) else lam
        if seed is None: g.q += 1; seed = g.q
        R = rng(g.id, 'nz', seed); W = []; var = 1.0
        for a, l in zip(g.ax, lam):
            u = (a - a[0]) / l + R.random() + 1.0; i = np.floor(u).astype(int); t = (u - i).astype(f32); m = int(i.max()) + 3
            w = np.zeros((len(a), m), f32); r = np.arange(len(a))
            for o, c in ((-1, (1 - t) ** 3 / 6), (0, (3 * t ** 3 - 6 * t ** 2 + 4) / 6), (1, (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) / 6), (2, t ** 3 / 6)): w[r, i + o] += c
            var *= float((w ** 2).sum(1).mean()); W.append(w)
        L = R.standard_normal([w.shape[1] for w in W]).astype(f32) / math.sqrt(var)
        return np.einsum('xa,ayz->xyz', W[0], np.einsum('yb,abz->ayz', W[1], np.einsum('zc,abc->abz', W[2], L, optimize=True), optimize=True), optimize=True)

    def fbm(g, lam, o=3, gain=0.5, lac=2.03, seed=None):
        s = 0; a = 1.0; lam = np.array((lam,) * 3 if not isinstance(lam, tuple) else lam, float); tot = 0
        for i in range(o): s = s + a * g.nz(tuple(lam / lac ** i), None if seed is None else f'{seed}.{i}'); tot += a * a; a *= gain
        return s / math.sqrt(tot)

    def ridge(g, lam, w=0.25, seed=None):
        """1 auf den Nulllinien des Rauschens (Risse), 0 daneben"""
        return np.exp(-(g.nz(lam, seed) / w) ** 2)

    def blur(g, F, s):
        r = max(1, int(round(2.2 * s / g.h))); k = np.exp(-0.5 * (np.arange(-r, r + 1) * g.h / s) ** 2); k = (k / k.sum()).astype(f32)
        for ax in range(3):
            P = np.pad(F, [(r, r) if i == ax else (0, 0) for i in range(3)], mode='edge'); O = np.zeros_like(F); n = F.shape[ax]
            for i, w in enumerate(k): O += w * P[tuple(slice(i, i + n) if j == ax else slice(None) for j in range(3))]
            F = O
        return F


def baenke(g, y0=-6.0, y1=32.0, dick=(0.7, 1.7), duenn=(0.16, 0.38), hart=0.32, weich=0.42, seed='b'):
    """Gesteinsbänke: Grenzen, Dicke, Vorsprung (hart steht vor, weich weicht zurück), Farbwert"""
    R = rng(g.id, seed); b = [y0]; p = []; c = []
    while b[-1] < y1:
        hard = R.random() < 0.62 or (p and p[-1] < 0)
        t = R.uniform(*dick) if hard else R.uniform(*duenn) * (2 if R.random() < 0.2 else 1); b.append(b[-1] + t)
        p.append(R.uniform(-0.1, hart) if hard else -R.uniform(0.35, 1) * weich); c.append(R.random())
    return np.array(b, f32), np.array(p, f32), np.array(c, f32)


def kalk(g, F, bank={}, neig=(0.05, 0.03), bw=(1.4, 3.2), pop=0.42, fehl=0.10, amp=1.0, fuge=0.17, weich=0.30, seed='k', glatt=None):
    """Schichtung, Klüfte und Verwitterung auf ein Grundfeld legen → (Feld, Farbhilfen)"""
    R = rng(g.id, seed, 'kluft')
    Yw = g.Y + neig[0] * g.X + neig[1] * g.Z + 0.42 * g.nz((9, 14, 9), seed + 'w1') + 0.10 * g.nz((1.6, 2.4, 1.6), seed + 'w2') + 0.03 * g.nz(0.5, seed + 'w3')
    b, p, c = baenke(g, seed=seed, **bank); i = np.clip(np.searchsorted(b, Yw.ravel()).reshape(Yw.shape) - 1, 0, len(p) - 1); th = (b[1:] - b[:-1])[i]; t = Yw - b[i]; dy = np.minimum(t, th - t)
    n = len(p); wx, wz = R.uniform(*bw, n).astype(f32), R.uniform(*bw, n).astype(f32); ox, oz = R.uniform(0, 9, n).astype(f32), R.uniform(0, 9, n).astype(f32); an = R.uniform(-0.35, 0.35, n).astype(f32)
    # Klüfte: je Bank eigene Teilung, leicht verdreht und verzogen
    qx = g.X + 0.30 * g.nz((1.7, 2.2, 1.7), seed + 'q1'); qz = g.Z + 0.30 * g.nz((1.7, 2.2, 1.7), seed + 'q2')
    u = (qx + an[i] * qz) / wx[i] + ox[i]; v = (qz - an[i] * qx) / wz[i] + oz[i]; cu, cv = np.floor(u), np.floor(v); du = np.minimum(u - cu, 1 - u + cu) * wx[i]; dv = np.minimum(v - cv, 1 - v + cv) * wz[i]
    H = R.random((64, 64, 64)).astype(f32); hb = H[i % 64, cu.astype(int) % 64, cv.astype(int) % 64]
    pb = (hb - 0.5) * 2 * pop; pb = np.where(hb < fehl, -pop * 2.1, pb); pb = np.where(th < 0.45, pb * 0.35, pb)
    d = np.minimum(np.minimum(du, dv), dy * 1.4)
    # Bruchflächen: jeder Block trägt eine eigene schräge Stirn, darin eine zweite, kleinere Teilung
    K1, K2, K3 = H[(i + 11) % 64, cu.astype(int) % 64, cv.astype(int) % 64], H[(i + 23) % 64, cu.astype(int) % 64, cv.astype(int) % 64], H[(i + 37) % 64, cu.astype(int) % 64, cv.astype(int) % 64]
    pb = pb + (K1 - 0.5) * 0.55 * (u - cu - 0.5) * wx[i] + (K2 - 0.5) * 0.55 * (v - cv - 0.5) * wz[i] + (K3 - 0.5) * 0.45 * (t - th * 0.5)
    a2 = 0.62; u2, v2, w2 = (qx * 0.94 + g.Y * 0.24 + 0.22 * g.nz(0.9, seed + 'f1')) / a2, (qz * 0.94 - g.Y * 0.20 + 0.22 * g.nz(0.9, seed + 'f2')) / a2, (Yw + 0.30 * g.X + 0.18 * g.nz(0.9, seed + 'f3')) / (a2 * 0.8)
    c2 = [np.floor(q).astype(int) for q in (u2, v2, w2)]; h2 = H[(c2[0] * 7 + c2[2]) % 64, (c2[1] * 5 + c2[2] * 3) % 64, (c2[0] + c2[1] * 11) % 64]
    dx2 = [(q - np.floor(q) - 0.5) for q in (u2, v2, w2)]; feld = sm(-0.3, 1.0, g.nz(3.2, seed + 'fz')); pb = pb + feld * ((h2 - 0.5) * 0.20 + (((h2 * 7.13) % 1) - 0.5) * 0.24 * dx2[0] + (((h2 * 3.71) % 1) - 0.5) * 0.24 * dx2[2])
    kante = -np.clip(0.13 - d, 0, None) ** 2 / 0.13 * 0.9                    # leicht gerundete Blockkanten
    kl = np.exp(-(np.minimum(du, dv) / 0.055) ** 2) * (0.35 + 0.65 * sm(-0.6, 0.8, g.nz(2.6, seed + 'kl'))); sf = np.exp(-(dy / 0.05) ** 2)
    rel = p[i] + pb + kante - fuge * kl - fuge * 0.8 * sf
    k_ = 0.72 + 0.28 * sm(-1.2, 0.6, g.nz(6, seed + 'zerf'))                 # stellenweise glatter gewaschen
    if glatt is not None: k_ = k_ * (1 - 0.72 * glatt)
    gy = np.gradient(F, g.h, axis=1); gx = np.gradient(F, g.h, axis=0); gz = np.gradient(F, g.h, axis=2); ny = gy / np.sqrt(gx * gx + gy * gy + gz * gz + 1e-6); flach = sm(0.45, 0.92, ny)
    rel = rel * k_ * (1 - 0.72 * flach); F = F / np.clip(np.sqrt(gx * gx + gy * gy + gz * gz), 0.6, 1.6)
    A = F - amp * rel
    A = A * (1 - weich) + weich * g.blur(A, 0.14)
    # Verwitterung: Rinnen, Risse, Körnung
    A = A + amp * (0.10 * g.nz((0.9, 5.0, 0.9), seed + 'ri') + 0.07 * g.fbm(0.75, 3, 0.55, seed=seed + 'ko') + 0.13 * g.ridge((3.0, 4.2, 3.0), 0.05, seed + 'r1') + 0.07 * g.ridge((1.2, 1.6, 1.2), 0.06, seed + 'r2'))
    return A.astype(f32), dict(bank=c[i], block=hb, fuge=np.maximum(kl, sf * 0.8), dick=th)


# ---------------------------------------------------------------- Kalk
def klippe(id, W, H, buge, nische, seedoff=0):
    g = G(id, (-W / 2 - 0.4, -3.3, -3.3), (W / 2 + 0.4, H + 0.8, 3.7), 0.075); X, Y, Z = g.X, g.Y, g.Z; w2 = W / 2
    b = sum(a * np.exp(-((X - x0) / s) ** 2) for x0, s, a in buge)                                                # Strebepfeiler des Felsens
    zf = 1.05 + b + 0.55 * g.nz((5.5, 9, 60), 'z1') + 0.25 * g.nz((2.6, 4, 60), 'z2') - 0.085 * (Y - 2) + 0.55 * np.exp(-((Y - H * 0.70) / 1.4) ** 2) * sm(-0.6, 0.9, g.nz((6, 60, 60), 'ueb')) - 4.6 * sm(w2 - 2.5, w2 + 0.12, np.abs(X) + 0.35 * g.nz((60, 2.2, 60), 'ende')) ** 1.5
    top = H * 0.925 + 0.85 * g.nz((5.0, 60, 7), 'o1') + 0.45 * g.nz((1.8, 60, 3), 'o2') - 0.10 * (Z + 3) - 2.3 * sm(w2 - 3.0, w2 + 0.2, np.abs(X))
    F = smax(Z - zf, (Y - top) * 0.9, 0.55)
    for x0, y0, rx, ry, tz in nische: F = smax(F, -(np.sqrt(((X - x0) / rx) ** 2 + ((Y - y0) / ry) ** 2 + ((Z - 1.8) / tz) ** 2) - 1) * min(rx, ry, tz), 0.4)
    F = F + 0.50 * np.exp(-((Y - 0.55) / 0.60) ** 2) * (0.6 + 0.4 * sm(-1, 1, g.nz((3, 60, 60), 'ho')))              # Brandungshohlkehle
    A, c = kalk(g, F, neig=(0.055 * (1 if seedoff % 2 else -1), 0.05))
    # abgestürzte Blöcke am Fuß
    R = rng(id, 'sturz')
    for q in range(7):
        x0, r = R.uniform(-w2 + 1.2, w2 - 1.2), R.uniform(0.45, 0.95); z0 = min(3.0 - r * 0.9, float(1.5 + R.uniform(0.2, 1.4))); y0 = R.uniform(-0.25, 0.25); a = R.uniform(0, 3.1); ca, sa = math.cos(a), math.sin(a)
        dx, dy, dz = X - x0, Y - y0, Z - z0; ex, ez = ca * dx + sa * dz, -sa * dx + ca * dz; tl = R.uniform(-0.4, 0.4); ex, ey = ex * math.cos(tl) - dy * math.sin(tl), ex * math.sin(tl) + dy * math.cos(tl)
        B = ((np.abs(ex) / (r * 1.25)) ** 4 + (np.abs(ey) / (r * 0.8)) ** 4 + (np.abs(ez) / r) ** 4 + 1e-6) ** 0.25; A = smin(A, (B - 1) * r * 0.8 + 0.07 * g.nz(0.5, f'st{q}'), 0.12)
    A = np.maximum(np.maximum(A, np.abs(X) - w2), np.maximum(-3.0 - Z, Z - 3.0)); A = np.maximum(A, -3.0 - Y); A = np.maximum(A, Y - H)
    return g, A, c


def felsbogen(id):
    g = G(id, (-12.4, -3.3, -4.4), (12.4, 17.6, 4.4), 0.085); X, Y, Z = g.X, g.Y, g.Z
    # Umriss: zwei ungleiche Beine, linke Schulter höher
    lk = -11.2 + 0.18 * np.clip(Y, 0, 20) + 0.0045 * np.clip(Y - 8, 0, 20) ** 2.4; rk = 11.4 - 0.16 * np.clip(Y, 0, 20) - 0.012 * np.clip(Y - 7, 0, 20) ** 2.2
    top = 14.9 - 0.0135 * (X + 4.2) ** 2 + 0.75 * g.nz((5, 60, 9), 'o') + 0.3 * g.nz((1.8, 60, 4), 'o2')
    aus = smax(smax(lk - X, X - rk, 1.0), (Y - top) * 0.92, 1.4) + 0.35 * g.nz((4, 4, 60), 'au')
    ox = X - 0.55 - 0.035 * Y; oef = (np.sqrt((ox / 5.55) ** 2 + (np.clip(Y + 0.4, 0, None) / 10.5) ** 2) - 1) * 5.5; oef = oef + 0.20 * g.nz((3, 3, 60), 'oe')
    tz = 3.35 - 0.05 * np.clip(Y, 0, 9) - 0.10 * np.clip(Y - 9, 0, 9) + 0.45 * g.nz((5, 6, 60), 'tz') + 0.35 * np.exp(-((Y + 1.5) / 2) ** 2)
    sch = np.abs(Z - 0.25 * g.nz((7, 7, 60), 'mz')) - tz
    F = smax(smax(aus, -oef, 0.9), sch, 1.3)
    F = F + 0.45 * np.exp(-((Y - 0.7) / 0.7) ** 2)
    A, c = kalk(g, F, neig=(0.07, -0.03), bw=(1.6, 3.6), pop=0.40, glatt=sm(1.4, 0.2, oef) * 0.8)
    A = np.maximum(A, -(np.sqrt((ox / 4.95) ** 2 + (np.clip(Y + 0.4, 0, None) / 9.45) ** 2) - 1) * 4.9)                  # lichte Weite bleibt frei
    A = np.maximum(np.maximum(A, np.abs(X) - 12), np.maximum(np.abs(Z) - 4, np.maximum(-3 - Y, Y - 17)))
    return g, A, c


def nadel(id, H, ax, az, drift, prof, zwei=None):
    bx, bz = (3.5, 3.0) if H < 20 else (5.0, 4.0)
    g = G(id, (-bx - 0.35, -3.3, -bz - 0.35), (bx + 0.35, H + 0.6, bz + 0.35), 0.075 if H < 20 else 0.09); X, Y, Z = g.X, g.Y, g.Z; y = g.ax[1]
    ys, rs = zip(*prof); r = np.interp(y, ys, rs).astype(f32); r = np.convolve(np.pad(r, 9, mode='edge'), np.ones(19) / 19, 'valid')[None, :, None].astype(f32)
    def saeule(cx, cz, r, ax, az, tag, tp):
        ex, ez = X - cx - drift[0] * np.sin(Y * 0.21) - 0.25 * g.nz((60, 5, 60), tag + 'x'), Z - cz - drift[1] * np.sin(Y * 0.17 + 1) - 0.25 * g.nz((60, 5, 60), tag + 'z')
        a = np.arctan2(ez, ex); q = np.sqrt((ex / ax) ** 2 + (ez / az) ** 2); q = q * (1 + 0.05 * np.cos(3 * a + 1.1) + 0.04 * np.cos(5 * a + 2.0))
        return smax((q - r) * min(ax, az), (Y - tp + 0.4 * g.nz((2.5, 60, 2.5), tag + 't')) * 0.85, 0.7)
    F = saeule(0 if not zwei else zwei[4], 0 if not zwei else zwei[5], r, ax, az, 'a', H - 0.9)
    if zwei: F = smin(F, saeule(zwei[0], zwei[1], r * zwei[2] + 0.0, ax, az, 'b', zwei[3]), 0.7)
    F = F + 0.35 * g.nz((3.2, 5, 3.2), 'gr')
    A, c = kalk(g, F, bank=dict(dick=(0.8, 2.6), duenn=(0.14, 0.42), hart=0.22, weich=0.26), neig=(0.13, 0.08), bw=(1.2, 3.0), pop=0.44, fehl=0.12)
    A = np.maximum(np.maximum(A, np.abs(X) - bx), np.maximum(np.abs(Z) - bz, np.maximum(-3 - Y, Y - H)))
    return g, A, c


def brocken(id, B, T, H, seed):
    g = G(id, (-B / 2 - 0.2, -1.1, -T / 2 - 0.2), (B / 2 + 0.2, H + 0.25, T / 2 + 0.2), 0.032 if B < 5 else 0.042); X, Y, Z = g.X, g.Y, g.Z; R = rng(id, seed)
    F = (((np.abs(X) / (B * 0.49)) ** 2.6 + (np.abs(Y - H * 0.22) / (H * 1.02)) ** 2.4 + (np.abs(Z) / (T * 0.49)) ** 2.6 + 1e-6) ** (1 / 2.5) - 1) * T * 0.46
    for i in range(11):                                       # Bruchflächen
        n = R.standard_normal(3); n[1] = abs(n[1]) * 0.75 + (0.05 if i % 3 else 0.6); n /= np.linalg.norm(n); e = math.sqrt((n[0] * B * 0.49) ** 2 + (n[1] * H * 0.96) ** 2 + (n[2] * T * 0.49) ** 2)
        F = smax(F, n[0] * X + n[1] * (Y - H * 0.22) + n[2] * Z - e * R.uniform(0.66, 0.86) + 0.05 * g.nz((1.3, 1.3, 1.3), f'fl{i}'), 0.10)
    A, c = kalk(g, F, neig=(R.uniform(0.15, 0.35), R.uniform(-0.3, 0.3)), bw=(1.1, 2.4), pop=0.17, fehl=0.05, amp=0.85, fuge=0.12, weich=0.25)
    A = np.maximum(A, -0.8 - Y); return g, A, c


def hoehle(id):
    g = G(id, (-10.4, -3.3, -7.4), (10.4, 11.6, 7.4), 0.095); X, Y, Z = g.X, g.Y, g.Z
    aus = (((np.abs(X) / 9.75) ** 2.7 + (np.clip(Y + 1.0, 0, None) / 10.7) ** 2.3 + (np.abs(Z + 0.15) / 6.75) ** 3.0 + 1e-6) ** (1 / 2.6) - 1) * 6.6 + 0.55 * g.nz((5, 6, 5), 'a1') + 0.28 * g.nz((2.2, 3, 2.2), 'a2')
    inn = ((np.abs(X) / 5.35) ** 4 + (np.clip(Y, 0, None) / 5.95) ** 4 + (np.abs(Z + 0.40) / 4.85) ** 4 + 1e-6) ** 0.25; inn = (inn - 1) * 5.0
    ein = ((np.abs(X - 0.3) / 3.25) ** 2.6 + (np.clip(Y, 0, None) / 4.75) ** 2.6 + 1e-6) ** (1 / 2.6); ein = np.maximum((ein - 1) * 3.2, 2.5 - Z) - 0.35 * sm(5.0, 7.0, Z)
    hohl = smin(inn, ein, 0.7)
    F = aus; A, c = kalk(g, F, neig=(-0.06, 0.05), bw=(1.6, 3.4), pop=0.42)
    I, ci = kalk(g, -hohl, neig=(-0.06, 0.05), bw=(1.3, 2.6), pop=0.20, fehl=0.05, amp=0.7, seed='k', glatt=np.full((1, 1, 1), 0.4, f32))
    hart = -np.maximum(((np.abs(X) / 4.75) ** 5 + (np.clip(Y, 0, None) / 5.0) ** 5 + (np.abs(Z + 0.5) / 4.65) ** 5 + 1e-6) ** 0.2 - 1, -9) * 4.6   # lichter Raum bleibt frei
    A = smax(A, I, 0.35)
    R = rng(id, 'tropf')                                      # Tropfsteine nur am Rand der Decke
    for i in range(13):
        a = R.uniform(0, 6.28); rr = R.uniform(0.82, 0.97); x0, z0 = 5.0 * rr * math.copysign(abs(math.cos(a)) ** 0.6, math.cos(a)), -0.55 + 4.7 * rr * math.copysign(abs(math.sin(a)) ** 0.6, math.sin(a))
        if z0 > 2.6 and abs(x0) < 3.6: continue
        ln, r0 = R.uniform(0.7, 1.7), R.uniform(0.16, 0.32); y1 = 5.2; k = np.clip((Y - (y1 - ln)) / ln, 0, 1.6)
        A = smin(A, np.maximum(np.sqrt((X - x0 - 0.03 * g.nz((60, 0.7, 60), f'tx{i}')) ** 2 + (Z - z0) ** 2) - r0 * k ** 0.8, np.maximum(y1 - ln - Y, Y - 7.0)), 0.16)
    A = np.maximum(A, np.where(g.Y < 4.55, hart, -9)); A = np.maximum(A, -np.maximum(np.maximum(np.abs(X - 0.3) - 2.6, Y - 3.4), 2.0 - Z))
    A = np.maximum(np.maximum(A, np.abs(X) - 10), np.maximum(np.abs(Z) - 7, np.maximum(-3 - Y, Y - 11.4)))
    c['innen'] = np.clip(sm(0.9, -0.2, np.abs(hohl)) * sm(6.6, 1.0, Z), 0, 1) * np.ones_like(A); c['innen'] = np.where(hohl < 0.9, np.maximum(c['innen'], sm(6.6, 1.5, Z)), c['innen'])
    return g, A, c


# ---------------------------------------------------------------- Basalt
def saeulen(g, bereich, hoehe, kipp, d=0.72, seed='s', stumpf=0.12, fuge=0.030, wachs=0.0):
    """Säulenfeld: Mittelpunkte im verschobenen Sechseckraster, Höhe je Säule, Kippung als Ortsfunktion → Feld, Säulennummer"""
    R = rng(g.id, seed); X, Y, Z = g.X, g.Y, g.Z; kx, kz = kipp(X, Y, Z)
    U, V = X - kx + 0.025 * g.nz((60, 1.8, 60), seed + 'u'), Z - kz + 0.025 * g.nz((60, 1.8, 60), seed + 'v')
    x0, x1, z0, z1 = bereich; dy = d * 0.866; nz_ = int((z1 - z0) / dy) + 2; nx_ = int((x1 - x0) / d) + 2; P = []
    for j in range(nz_):
        for i in range(nx_): P.append((x0 + (i + 0.5 * (j % 2)) * d + R.uniform(-1, 1) * d * 0.21, z0 + j * dy + R.uniform(-1, 1) * d * 0.21))
    P = np.array(P, f32); U, V = np.broadcast_arrays(U, V); f1 = np.full(U.shape, 1e9, f32); f2 = f1.copy(); id1 = np.zeros(U.shape, np.int32); id2 = id1.copy(); J = np.floor((V - z0) / dy).astype(np.int32)
    for dj in range(-1, 3):                                   # nur benachbarte Rasterplätze prüfen
        j = np.clip(J + dj, 0, nz_ - 1); I = np.floor((U - x0) / d - 0.5 * (j % 2)).astype(np.int32)
        for di in (-1, 0, 1, 2):
            i = np.clip(I + di, 0, nx_ - 1); k = j * nx_ + i; q = (U - P[k, 0]) ** 2 + (V - P[k, 1]) ** 2; nah = q < f1; zw = (~nah) & (q < f2) & (k != id1)
            f2 = np.where(nah, np.where(k == id1, f2, f1), np.where(zw, q, f2)); id2 = np.where(nah, np.where(k == id1, id2, id1), np.where(zw, k, id2)); f1 = np.where(nah, q, f1); id1 = np.where(nah, k, id1)
    hs_ = np.array([hoehe(p[0], p[1], R) for p in P], f32); hc = hs_[id1]; q1, q2 = R.uniform(-0.16, 0.16, (2, len(P))).astype(f32); schraeg = np.where(R.random(len(P)) < 0.22, 3.0, 1.0).astype(f32)
    hc = hc + (q1[id1] * (U - P[id1, 0]) + q2[id1] * (V - P[id1, 1])) * schraeg[id1] + 0.05 * g.nz(0.35, seed + 'kopf')
    # Quergliederung: Fugen je Säule in eigenem Abstand, einzelne Trommeln leicht versetzt
    ga = R.uniform(0.55, 1.25, len(P)).astype(f32); go = R.uniform(0, 2, len(P)).astype(f32); t = Y / ga[id1] + go[id1]; tr = np.floor(t); dq = np.minimum(t - tr, 1 - t + tr) * ga[id1]
    H = R.random((256, 64)).astype(f32); vs = (H[id1 % 256, tr.astype(int) % 64] - 0.5) * 0.055; vs = np.where(H[id1 % 256, tr.astype(int) % 64] > 0.955, -0.12, vs)
    # echter Abstand: innen zur nächsten Fläche gegen kürzere Nachbarn, außen zur nächsten höheren Säule
    top = (Y - hc) * 0.95; inn = np.full(U.shape, -9.0, f32); aus = np.full(U.shape, 9.0, f32); e = np.full(U.shape, 9.0, f32)
    for dj in range(-1, 3):
        j = np.clip(J + dj, 0, nz_ - 1); I = np.floor((U - x0) / d - 0.5 * (j % 2)).astype(np.int32)
        for di in (-1, 0, 1, 2):
            k = j * nx_ + np.clip(I + di, 0, nx_ - 1); ab = np.sqrt((P[k, 0] - P[id1, 0]) ** 2 + (P[k, 1] - P[id1, 1]) ** 2); ej = ((U - P[k, 0]) ** 2 + (V - P[k, 1]) ** 2 - f1) / (2 * np.maximum(ab, 0.05)); ej = np.where(k == id1, 9.0, ej); hj = hs_[k]
            e = np.minimum(e, ej); inn = np.maximum(inn, -ej - 2.0 * np.clip(hj - Y, 0, 2)); aus = np.minimum(aus, ej + 2.0 * np.clip(Y - hj, 0, 2))
    A = np.where(top < 0, smax(inn, top, 0.04), np.minimum(top, aus)); innen = A < 0
    A = A - vs + 0.060 * np.exp(-(dq / 0.040) ** 2) * sm(0.5, 0.1, np.abs(A)) + 0.10 * np.exp(-(e / 0.060) ** 2) * sm(0.6, 0.1, np.abs(A))
    A = A + 0.018 * g.fbm(0.40, 3, 0.6, seed=seed + 'n') + 0.03 * g.ridge((1.4, 0.8, 1.4), 0.05, seed + 'riss')
    return A.astype(f32), dict(saeule=id1, trommel=H[(id1 + 7) % 256, tr.astype(int) % 64], fuge=np.maximum(np.exp(-(np.clip(e, 0, 9) / 0.05) ** 2), 0.8 * np.exp(-(dq / 0.045) ** 2)), kopf=sm(0.35, 0.0, hc - Y))


def schlacke(g, F, amp=1.0, seed='sl'):
    """blasige, klumpige Schlacke"""
    A = F - amp * (0.34 * np.abs(g.nz(1.1, seed + '1')) + 0.17 * np.abs(g.nz(0.52, seed + '2')) + 0.08 * np.abs(g.nz(0.24, seed + '3')) - 0.30) + amp * 0.16 * g.ridge(1.9, 0.09, seed + 'r'); return A * 0.45 + 0.55 * g.blur(A, 0.09)


def basalt(id, W, T, H, hf, kf, d, stein=5):
    g = G(id, (-W / 2 - 0.3, -3.2, -T / 2 - 0.3), (W / 2 + 0.3, H + 0.5, T / 2 + 0.3), 0.055 if W < 12 else 0.065)
    A, c = saeulen(g, (-W / 2 - 2.5, W / 2 + 2.5, -T / 2 - 2.5, T / 2 + 2.5), hf, kf, d)
    R = rng(id, 'st'); X, Y, Z = g.X, g.Y, g.Z
    for q in range(stein):                                    # abgebrochene Trommeln am Fuß
        a = R.uniform(0, 6.28); x0, z0 = math.cos(a) * W * 0.41, math.sin(a) * T * 0.40; r = d * R.uniform(0.42, 0.54); ln = R.uniform(0.5, 1.0); b = R.uniform(0, 3.14); dx, dz = X - x0, Z - z0
        l = math.cos(b) * dx + math.sin(b) * dz; m = -math.sin(b) * dx + math.cos(b) * dz; yy = Y - r * 0.55; hx = np.maximum(np.maximum(np.abs(yy) , np.abs(yy * 0.5 + m * 0.866)), np.abs(yy * 0.5 - m * 0.866)) - r
        A = np.minimum(A, smax(hx, np.abs(l) - ln, 0.05) + 0.015 * g.nz(0.4, f'tr{q}'))
    A = np.maximum(np.maximum(A, np.abs(X) - W / 2), np.maximum(np.abs(Z) - T / 2, np.maximum(-3 - Y, Y - H))); return g, A, c


def basalt_klippe(id):
    W, H = 16, 13; g = G(id, (-8.4, -3.3, -3.4), (8.4, H + 0.6, 3.5), 0.07); X, Y, Z = g.X, g.Y, g.Z
    def hf(x, z, R):
        v = 1.55 + 0.5 * math.sin(x * 0.8 + 1) + 0.35 * math.sin(x * 1.9) - 5.2 * float(sm(5.3, 8.1, abs(x) + R.uniform(-0.35, 0.35))) ** 1.4; r = z - v; h0 = 8.2 + 1.0 * math.sin(x * 0.45 + 0.6)
        return h0 + 1.5 if r < -0.9 else h0 + R.uniform(-0.6, 0.6) if r < 0 else R.choice([5.9, 4.4, 3.2]) + R.uniform(-0.5, 0.5) if r < 0.55 else R.uniform(0.3, 2.2) if r < 1.25 else R.uniform(-1.2, 0.5)
    A, c = saeulen(g, (-11, 11, -5, 5.5), hf, lambda X, Y, Z: (0.10 * Y * np.sin(X * 0.22 + 0.5), -0.05 * Y), 0.80)
    top = 12.1 + 0.8 * g.nz((4.5, 60, 6), 't1') + 0.35 * g.nz((1.5, 60, 2), 't2') - 2.2 * sm(5.0, 8.2, np.abs(X)); zf = 1.15 + 0.45 * g.nz((3.5, 3, 60), 'zf') - 0.10 * (Y - 9) - 4.6 * sm(5.2, 8.1, np.abs(X)) ** 1.5
    S = smax(smax(Z - zf, Y - top, 0.6), 7.6 + 0.6 * g.nz((3, 60, 3), 'u') - Y, 0.4); S = schlacke(g, S)
    c['schlacke'] = (S < A).astype(f32); A = smin(A, S, 0.10)
    A = np.maximum(np.maximum(A, np.abs(X) - W / 2), np.maximum(np.maximum(-3 - Z, Z - 3), np.maximum(-3 - Y, Y - H))); return g, A, c


def lava_rand(id):
    g = G(id, (-4.3, -0.9, -1.8), (4.3, 1.25, 1.8), 0.030); X, Y, Z = g.X, g.Y, g.Z; R = rng(id, 'pl'); A = np.full((g.n[0], g.n[1], g.n[2]), 9.0, f32); fr = np.zeros_like(A)
    for s in (-1, 1):                                         # Krustenplatten: aufgeworfene Schollen zu beiden Seiten des Spalts
        x = -4.3
        while x < 4.3:
            w = R.uniform(0.75, 1.5); x0 = x + w / 2; x += w * 0.86; z0 = s * (1.06 + R.uniform(-0.03, 0.08)); hz = R.uniform(0.25, 0.34); hh = R.uniform(0.16, 0.30); y0 = R.uniform(0.18, 0.52); a = R.uniform(-0.35, 0.35); kp = -s * R.uniform(0.15, 0.55); kx = R.uniform(-0.22, 0.22)
            dx, dy, dz = X - x0, Y - y0, Z - z0; ex, ez = math.cos(a) * dx + math.sin(a) * dz, -math.sin(a) * dx + math.cos(a) * dz; ey = dy + kp * ez + kx * ex; q = ((np.abs(ex) / (w * 0.56)) ** 5 + (np.abs(ez) / hz) ** 4 + 1e-6) ** (1 / 4.5)
            B = smax((q - 1) * hz, np.abs(ey) - hh, 0.09); A = smin(A, B, 0.07)
        U = smax(np.abs(Z - s * 1.06) - 0.30 - 0.10 * g.nz((1.2, 60, 60), f'u{s}'), Y - 0.22 - 0.14 * g.nz((0.9, 60, 0.9), f'v{s}'), 0.15); A = smin(A, U, 0.10)
    A = schlacke(g, A, 0.26) + 0.02 * g.fbm(0.18, 2, 0.6, seed='f'); A = A + 0.5 * sm(3.7, 4.2, np.abs(X)) * 0
    A = np.maximum(np.maximum(A, np.abs(X) - 4), np.maximum(np.abs(Z) - 1.5, np.maximum(-0.6 - Y, Y - 0.98))); A = np.maximum(A, 0.72 - np.abs(Z)); c = dict(schlacke=np.ones_like(A), glut=sm(0.95, 0.72, np.abs(Z)) * sm(0.55, 0.0, Y) * np.ones_like(A)); return g, A, c


def _ha(x, z, R):   # basalt_a: steile Spitze
    q = math.hypot((x + 0.6) / 4.2, z / 2.75); return -2.5 if q > 1.02 else max(-0.3, 11.0 * (1 - q ** 1.35) * (1.0 + 0.0) + R.uniform(-0.75, 0.75) * (1.3 - q)) if q < 0.96 else R.uniform(-0.2, 0.7)
def _hb(x, z, R):   # basalt_b: gestufter Rücken
    q = math.hypot(x / 6.8, z / 2.75); s = 7.4 * (1 - abs((x - 2.2) / 7.5) ** 1.5) if x > -4 else 3.6 + 0.3 * x * 0; return -2.5 if q > 1.03 else round(max(0.1, s * (1 - q ** 2.6)) / 0.55) * 0.55 + R.uniform(-0.22, 0.22)
def _hc(x, z, R):   # basalt_c: kleine Gruppe
    q = math.hypot((x - 0.3) / 2.35, (z + 0.2) / 2.3); return -2.5 if q > 1.04 else max(0.15, 4.9 * (1 - q ** 1.6) + R.uniform(-0.5, 0.5))


FORMEN = {
    'klippe_a': dict(atlas='kalk', welle=1, art='wand', bau=lambda: klippe('klippe_a', 16, 13, ((-4.6, 2.0, 1.25), (3.4, 2.6, 1.05), (6.4, 1.2, 0.5)), ((-0.6, 5.4, 1.5, 2.3, 1.7), (5.6, 8.6, 1.1, 1.2, 1.2)), 0)),
    'felsbogen': dict(atlas='kalk', welle=1, art='bogen', bau=lambda: felsbogen('felsbogen')),
    'hoehle': dict(atlas='kalk', welle=1, art='hoehle', bau=lambda: hoehle('hoehle')),
    'klippe_b': dict(atlas='kalk', welle=2, art='wand', bau=lambda: klippe('klippe_b', 18, 14, ((-6.5, 1.8, 0.8), (-0.5, 2.2, 1.35), (5.6, 1.9, 0.9)), ((-3.6, 3.4, 1.3, 1.9, 1.6), (2.9, 7.6, 1.2, 2.0, 1.4)), 1)),
    'klippe_c': dict(atlas='kalk', welle=2, art='wand', bau=lambda: klippe('klippe_c', 14, 10.5, ((-3.2, 2.4, 1.1), (4.2, 1.7, 1.2)), ((0.9, 3.0, 1.5, 1.6, 1.8),), 2)),
    'felsnadel_a': dict(atlas='kalk', welle=2, art='nadel', bau=lambda: nadel('felsnadel_a', 17, 1.0, 0.82, (0.35, 0.2), ((-3, 3.5), (-0.8, 3.3), (0.8, 2.75), (2.4, 2.85), (5.0, 3.15), (8, 2.75), (11, 2.3), (14, 1.75), (17, 0.95)))),
    'felsnadel_b': dict(atlas='kalk', welle=2, art='nadel', bau=lambda: nadel('felsnadel_b', 24, 1.0, 0.95, (0.45, 0.3), ((-3, 4.1), (-0.8, 3.8), (0.9, 3.15), (3, 3.3), (7, 3.45), (12, 2.85), (17, 2.25), (21, 1.6), (24, 0.8)), (2.35, 0.55, 0.80, 13.5, -1.25, -0.35))),
    'brocken_a': dict(atlas='kalk', welle=2, art='brocken', bau=lambda: brocken('brocken_a', 4.0, 3.5, 2.6, 3)),
    'brocken_b': dict(atlas='kalk', welle=2, art='brocken', bau=lambda: brocken('brocken_b', 6.0, 4.0, 3.5, 8)),
    'basalt_a': dict(atlas='basalt', welle=1, art='gruppe', bau=lambda: basalt('basalt_a', 9, 6, 11, _ha, lambda X, Y, Z: (0.13 * Y * np.tanh((X + 0.6) / 3), 0.10 * Y * np.tanh(Z / 2.5)), 0.86)),
    'basalt_b': dict(atlas='basalt', welle=2, art='gruppe', bau=lambda: basalt('basalt_b', 14, 6, 8, _hb, lambda X, Y, Z: (0.16 * Y + 0.04 * Y * np.tanh(X / 5), 0.04 * Y), 0.92)),
    'basalt_c': dict(atlas='basalt', welle=2, art='gruppe', bau=lambda: basalt('basalt_c', 5, 5, 5, _hc, lambda X, Y, Z: (-0.10 * Y, 0.08 * Y), 0.74, 3)),
    'basalt_klippe': dict(atlas='basalt', welle=2, art='wand', bau=lambda: basalt_klippe('basalt_klippe')),
    'lava_rand': dict(atlas='basalt', welle=2, art='saum', bau=lambda: lava_rand('lava_rand')),
}
