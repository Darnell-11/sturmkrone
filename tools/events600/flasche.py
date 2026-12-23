# Flaschenpost 6.0: Karten der gläsernen Flasche (Farbe, Relief, ORM), gerechnet statt gemalt. Durchsichtiges Glas bräuchte ein eigenes Programm;
# darum steckt der Blick durch das Glas in der Farbkarte: je Bildpunkt läuft ein Strahl von schräg oben in die liegende Flasche und trifft den
# gerollten Brief, die Rückwand mit dem Lichtfleck oder den dicken Boden. Spiegelung und Glanz rechnet das Spiel (Rauheit 0,05).
# Aufruf: py tools/events600/flasche.py   → public/assets/world/events600/flasche_{c,n,orm}.webp (Netz: src/world/bottle600.ts, gleiche Umrisse)
import json, os, numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); Z = os.path.join(HERE, '../../public/assets/world/events600/'); N = 1024; rg = np.random.default_rng(5)
# Umriss (Halbmesser, Höhe) und Lage in der Karte: dieselben Zahlen wie in bottle600.ts
U = json.load(open(os.path.join(HERE, 'flasche.json'), encoding='utf8')); TILT = U['tilt']


def rausch(u, v, fu, fv, seed, okt=4):
    """Wertrauschen, in u nahtlos (fu = ganze Zellen je Umlauf)"""
    s = 0; a = 0.5; n = 0
    for k in range(okt):
        g = np.random.default_rng(seed * 31 + k).random((int(fv) + 3, int(fu))); x = u * fu; y = v * fv; i = np.floor(x).astype(int); j = np.clip(np.floor(y).astype(int), 0, int(fv)); tx = x - i; ty = y - np.floor(y); tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty)
        A = g[j, i % int(fu)] * (1 - tx) + g[j, (i + 1) % int(fu)] * tx; B = g[j + 1, i % int(fu)] * (1 - tx) + g[j + 1, (i + 1) % int(fu)] * tx; s = s + a * ((A * (1 - ty) + B * ty) * 2 - 1); n += a; a *= 0.5; fu *= 2; fv *= 2
    return s / n


def weich(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


u = (np.arange(N) + 0.5) / N; v = (np.arange(N) + 0.5) / N; uu, vv = np.meshgrid(u, v); C = np.zeros((N, N, 3)); H = np.zeros((N, N)); R = np.full((N, N), 0.5); PXU = np.ones((N, N)); PXV = np.ones((N, N))


def teil(name):
    q = U[name]; P = np.array(q['profil']); seg = np.hypot(*np.diff(P, axis=0).T); L = np.concatenate([[0], np.cumsum(seg)]); a, b = q['v']; m = (vv >= a - 0.004) & (vv < b + 0.004); t = np.clip((vv[m] - a) / (b - a), 0, 1) * L[-1]
    r = np.interp(t, L, P[:, 0]); y = np.interp(t, L, P[:, 1]); dr = np.gradient(np.interp(np.linspace(0, L[-1], 400), L, P[:, 0]), L[-1] / 399); dy = np.gradient(np.interp(np.linspace(0, L[-1], 400), L, P[:, 1]), L[-1] / 399)
    f = np.linspace(0, L[-1], 400); nr = np.interp(t, f, dy); ny = -np.interp(t, f, dr); ph = uu[m] * 2 * np.pi; PXU[m] = N / (2 * np.pi * np.maximum(r, 0.02)); PXV[m] = N * (b - a) / L[-1]
    # LatheGeometry: x = r·sin φ, z = r·cos φ
    p = np.stack([r * np.sin(ph), y, r * np.cos(ph)], 1); n = np.stack([nr * np.sin(ph), ny, nr * np.cos(ph)], 1); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6); return m, p, n, ph, y, r, uu[m], (vv[m] - a) / (b - a)


# ---------- Glas ----------
m, p, n, ph, y, r, tu, tv = teil('glas'); oben = np.array([np.sin(TILT), np.cos(TILT), 0.0]); seit = np.array([1.0, 0, 0])
V = 0.60 * n + 0.52 * oben; V /= np.linalg.norm(V, axis=1, keepdims=True); d = -V; o = p + d * 0.004
wel = rausch(tu, tv, 5, 7, 3); d = d + 0.10 * np.stack([rausch(tu, tv, 6, 9, 4), rausch(tu, tv, 6, 9, 5), rausch(tu, tv, 6, 9, 6)], 1); d /= np.linalg.norm(d, axis=1, keepdims=True)
# Brief: gerollt, liegt unten in der Flasche
cx, cz, br, y0, y1 = -0.050, 0.0, 0.083, -0.335, 0.150; ax, az = o[:, 0] - cx, o[:, 2] - cz; A = d[:, 0] ** 2 + d[:, 2] ** 2; B = ax * d[:, 0] + az * d[:, 2]; D = B * B - A * (ax * ax + az * az - br * br); tt = np.where(D > 0, (-B - np.sqrt(np.maximum(D, 0))) / np.maximum(A, 1e-6), 9)
hy = o[:, 1] + d[:, 1] * tt; rand = 0.010 * rausch(tu, tv, 9, 3, 8); trifft = (D > 0) & (tt > 0) & (hy > y0 + rand) & (hy < y1 + rand * 1.6)
hx, hz = o[:, 0] + d[:, 0] * tt - cx, o[:, 2] + d[:, 2] * tt - cz; ln = np.stack([hx, np.zeros_like(hx), hz], 1) / br; lw = np.clip(ln @ oben, -1, 1); la = np.arctan2(hz, hx)
papier = np.array([0.66, 0.53, 0.33])[None] * (0.72 + 0.28 * rausch(la / (2 * np.pi) % 1, np.clip(hy + 0.5, 0, 1), 8, 14, 9))[:, None]; fleck = weich(0.15, 0.5, rausch(la / (2 * np.pi) % 1, np.clip(hy + 0.5, 0, 1), 4, 6, 11)); papier = papier * (1 - 0.35 * fleck)[:, None]
schrift = weich(0.35, 0.65, np.sin(hy * 2 * np.pi / 0.026)) * weich(-0.05, 0.25, rausch(la / (2 * np.pi) % 1, np.clip(hy + 0.5, 0, 1), 40, 38, 13, 2)) * (np.abs(((la + 0.7) % (2 * np.pi)) - np.pi) < 1.35); papier = papier * (1 - 0.50 * schrift)[:, None]
kante = np.exp(-((((la - 0.9 + np.pi) % (2 * np.pi)) - np.pi) / 0.035) ** 2); papier = papier * (1 - 0.6 * kante)[:, None]; band = weich(0.016, 0.010, np.abs(hy + 0.085)); papier = papier * (1 - band)[:, None] + np.array([0.34, 0.025, 0.022]) * band[:, None]
rande = np.minimum(np.abs(hy - y0 - rand), np.abs(hy - y1 - rand * 1.6)); papier = papier * (1 - 0.45 * np.exp(-(rande / 0.008) ** 2))[:, None]; brief = papier * (0.26 + 0.86 * np.clip(lw, 0, 1) ** 0.8)[:, None]
# Rückwand: unten sammelt die Flasche das Licht zu einem hellen Fleck, zu den Seiten wird das Glas dick und dunkel
R0 = 0.150; ax, az = o[:, 0], o[:, 2]; B = ax * d[:, 0] + az * d[:, 2]; D = np.maximum(B * B - A * (ax * ax + az * az - R0 * R0), 0); t2 = (-B + np.sqrt(D)) / np.maximum(A, 1e-6); qx, qz = ax + d[:, 0] * t2, az + d[:, 2] * t2; tief = np.clip(-qx / R0, -1, 1); licht = weich(0.62, 0.99, tief) * (0.55 + 0.45 * rausch(tu, tv, 7, 11, 15)) + 0.25 * weich(0.2, 0.9, tief)
wand = np.array([0.006, 0.030, 0.026])[None] * (1 - licht)[:, None] + np.array([0.105, 0.300, 0.150])[None] * licht[:, None]; schatten = np.exp(-((qx - cx) ** 2 + (qz - cz) ** 2) / 0.012) * (np.abs(o[:, 1] + d[:, 1] * t2 + 0.09) < 0.26); wand = wand * (1 - 0.45 * schatten)[:, None]
T = np.array([0.40, 0.66, 0.47]); innen = np.where(trifft[:, None], brief, wand); farbe = innen * T + np.array([0.004, 0.016, 0.009])
hals = weich(0.26, 0.36, y); boden = weich(-0.355, -0.415, y); dick = np.maximum(hals * 0.75, boden); farbe = farbe * (1 - dick)[:, None] + (np.array([0.014, 0.060, 0.034]) * (0.7 + 0.6 * np.clip(n @ oben, 0, 1))[:, None] + np.array([0.02, 0.07, 0.035]) * (weich(0.4, 0.9, np.abs(np.sin(ph * 1.0 + 0.6))) * 0.5)[:, None]) * dick[:, None]
rau = np.full(len(y), 0.050); ho = 0.0016 * wel + 0.0005 * rausch(tu, tv, 17, 23, 21)
# Bläschen und Schlieren im Glas
for k in range(150):
    bu, bv, bs, st = rg.random(), rg.random(), rg.uniform(0.0016, 0.0052), rg.uniform(1.0, 3.2); du = ((tu - bu + 0.5) % 1 - 0.5) * 2 * np.pi * np.maximum(r, 0.05); dv = (tv - bv) * 1.25 / st; e = np.hypot(du, dv) / bs; g = np.exp(-((e - 0.85) / 0.22) ** 2); farbe = farbe + (g * 0.10 * (0.5 + 0.5 * np.sign(du)))[:, None] * np.array([0.5, 0.9, 0.6]); farbe *= (1 - 0.30 * weich(1.0, 0.6, e))[:, None]; ho += 0.00035 * weich(1.0, 0.2, e)
# Salzfilm oben, Algensaum an der Wasserlinie, Tropfen
up = n @ oben; salz = weich(0.05, 0.55, rausch(tu, tv, 11, 17, 25, 5) + 0.35 * up - 0.10) * weich(-0.1, 0.5, up); farbe = farbe + (np.array([0.42, 0.46, 0.44]) - farbe) * (0.17 * salz)[:, None]; rau += 0.26 * salz
alge = np.exp(-((up + 0.16) / 0.10) ** 2) * weich(-0.1, 0.4, rausch(tu, tv, 15, 19, 27)); farbe = farbe + (np.array([0.050, 0.062, 0.018]) - farbe) * (0.55 * alge)[:, None]; rau += 0.45 * alge
for k in range(260):
    bu, bv, bs = rg.random(), rg.random(), rg.uniform(0.0030, 0.0088); e = np.hypot(((tu - bu + 0.5) % 1 - 0.5) * 2 * np.pi * np.maximum(r, 0.05), (tv - bv) * 1.25) / bs; q = np.sqrt(np.clip(1 - e * e, 0, 1)) * (up > 0.05); ho += 0.0016 * q * bs / 0.006; rau = np.where(q > 0.1, 0.045, rau); farbe *= (1 + 0.22 * (q > 0) - 0.30 * np.exp(-((e - 1) / 0.12) ** 2) * (up > 0.05))[:, None]
# Siegelwachs läuft vom Korken über den Hals
naht = 0.555 - 0.075 * np.clip(rausch(tu, tv * 0, 9, 2, 31, 2) + 0.25, 0, 1) - 0.050 * np.exp(-((((ph - 2.2 + np.pi) % (2 * np.pi)) - np.pi) / 0.22) ** 2) - 0.030 * np.exp(-((((ph - 4.9 + np.pi) % (2 * np.pi)) - np.pi) / 0.16) ** 2); w = weich(-0.0015, 0.0015, y - naht)
WACHS = np.array([0.300, 0.018, 0.014]); wa = WACHS[None] * (0.75 + 0.35 * rausch(tu, tv, 13, 40, 33))[:, None]; farbe = farbe * (1 - w)[:, None] + wa * w[:, None]; rau = rau * (1 - w) + 0.30 * w; ho = ho * (1 - w) + (0.0060 * weich(0, 0.010, y - naht) + 0.0012 * rausch(tu, tv, 11, 60, 35)) * w
C[m] = farbe; H[m] = ho; R[m] = rau
# ---------- Korken unter Wachs ----------
m, p, n, ph, y, r, tu, tv = teil('kork'); wn = rausch(tu, tv, 9, 7, 41); C[m] = WACHS[None] * (0.80 + 0.45 * wn)[:, None]; siegel = weich(0.030, 0.028, r) * (y > 0.66); stern = np.cos(ph * 5) * 0.5 + 0.5; H[m] = 0.0022 * wn - 0.0020 * siegel + 0.0016 * siegel * (r < 0.012 + 0.012 * stern); R[m] = 0.30 + 0.10 * wn
# ---------- Kordel ----------
m, p, n, ph, y, r, tu, tv = teil('kordel'); f = np.sin(ph * 26 + tv * 2 * np.pi * 5 * 1.0); g = np.sin(ph * 104 + tv * 120); C[m] = np.array([0.30, 0.215, 0.115])[None] * (0.62 + 0.34 * f + 0.10 * g)[:, None] * (0.75 + 0.35 * rausch(tu, tv, 13, 9, 51))[:, None]; H[m] = 0.0014 * f + 0.0004 * g; R[m] = 0.92
gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / 2 * PXU; gy = np.zeros_like(H); gy[1:-1] = (H[:-2] - H[2:]) / 2 * PXV[1:-1]; q = np.stack([-gx, -gy, np.ones_like(H)], 2); q /= np.linalg.norm(q, axis=2, keepdims=True)
C = np.clip(C, 0.002, 0.95); S = np.where(C <= 0.0031308, C * 12.92, 1.055 * C ** (1 / 2.4) - 0.055); O = np.stack([np.ones_like(R), np.clip(R, 0.045, 1), np.zeros_like(R)], 2)
for k, a, g, s in (('c', S, 90, 512), ('n', q * 0.5 + 0.5, 92, 512), ('orm', O, 85, 512)):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)); im = im.resize((s, s), Image.LANCZOS) if s != N else im; f = f'{Z}flasche_{k}.webp'; im.save(f, quality=g, method=6); print(os.path.basename(f), round(os.path.getsize(f) / 1024, 1), 'KB')
Image.fromarray((np.clip(S, 0, 1) * 255).astype(np.uint8)).save(os.path.join(HERE, '../../qa_tmp/600_aaa_masterwork/c2/flasche_c.png'))
