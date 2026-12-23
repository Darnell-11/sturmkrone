# Update 6.0 · Malt aus zerlegten Bildzeichen (rasterize_glyphs.mjs) plastische Gegenstandsbilder: jede Fläche wird ein gewölbtes Stück aus echtem
# Werkstoff (Stahl, Gold, Leder, Tuch, Holz, Glas …) mit Höhenbild, Werkstoffkörnung, Licht von links oben, kühlem Streiflicht und Schlagschatten.
# Dieselbe Lichtstimmung wie die Vorräte (build_goods_art.py). Wird von build_item_art.py benutzt.
import json, os
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter as blur, zoom

N = 448
rng = np.random.default_rng(6)
def slide(a, dy, dx):
    """Schatten verschieben, frei gewordener Rand bleibt leer (np.roll ließe ihn am Gegenrand wieder herein)"""
    m = np.zeros_like(a); m[dy:, dx:] = a[:-dy, :-dx]; return m
def lin(h):
    h = h.lstrip('#'); h = ''.join(c * 2 for c in h) if len(h) == 3 else h
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]); return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def srgb(x): x = np.clip(x, 0, 1); return np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)
def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def noise(fx, fy=None, seed=1, oct=4):
    fy = fy or fx; r = np.random.default_rng(seed); out = np.zeros((N, N)); amp = 1.0; tot = 0
    for o in range(oct):
        a, b = max(2, int(fy * 2 ** o)), max(2, int(fx * 2 ** o)); g = r.random((min(a, N) + 1, min(b, N) + 1)); z = zoom(g, (N / (g.shape[0] - 1), N / (g.shape[1] - 1)), order=1)[:N, :N]
        out[:z.shape[0], :z.shape[1]] += z * amp; tot += amp; amp *= 0.52
    return out / tot
Y, X = np.mgrid[0:N, 0:N].astype(np.float64)
NOI = dict(grob=noise(5, seed=2), fein=noise(26, seed=3), fluss=noise(3, 40, seed=4, oct=3), korn=noise(90, seed=5, oct=2), wolke=noise(3, seed=8, oct=5))
WEAVE = 0.5 + 0.25 * (np.sin(X * 2 * np.pi / 5.2) * np.sign(np.sin(Y * np.pi / 5.2)) + np.sin(Y * 2 * np.pi / 5.2))
ROT = lambda a: (X * np.cos(a) + Y * np.sin(a), -X * np.sin(a) + Y * np.cos(a))

# Werkstoff: (metallisch, Glanz, Schärfe, Wölbung in px, Körnungshöhe)
MATS = {
    'stahl': (0.92, 0.95, 38, 15, 0.10), 'dunkelstahl': (0.88, 0.8, 30, 15, 0.14), 'gold': (0.95, 1.05, 34, 11, 0.10), 'leder': (0.0, 0.42, 16, 17, 0.55),
    'stoff': (0.0, 0.10, 7, 20, 0.75), 'seide': (0.0, 0.42, 12, 22, 0.25), 'schuppen': (0.55, 0.7, 26, 16, 0.12), 'holz': (0.0, 0.30, 16, 13, 0.6),
    'glas': (0.0, 1.25, 70, 24, 0.0), 'stein': (0.0, 0.25, 12, 14, 0.9), 'haut': (0.0, 0.22, 14, 16, 0.1), 'bein': (0.0, 0.4, 18, 16, 0.35), 'glut': (0.0, 0.7, 30, 14, 0.0), 'nacht': (0.0, 0.0, 8, 4, 0.0), 'wachs': (0.0, 0.62, 22, 20, 0.12),
}
def grain(mat, c, m):
    """Eigenfarbe und Höhenkörnung eines Werkstoffs"""
    g, f, k, w = NOI['grob'], NOI['fein'], NOI['korn'], NOI['wolke']; one = np.ones((N, N))
    if mat in ('stahl', 'dunkelstahl'):
        u, v = ROT(0.6); br = 0.5 + 0.5 * np.sin(v * 1.9 + NOI['fluss'] * 30); t = 0.44 + 0.62 * f + 0.14 * (br - 0.5); return c * t[..., None], (br * 0.3 + f)
    if mat == 'gold': t = 0.52 + 0.72 * f; return c * t[..., None] * (1 + (np.array([0.10, -0.02, -0.12]) * (g - 0.5)[..., None] * 2)), f
    if mat == 'leder':
        cell = np.abs(np.sin(X * 0.42 + f * 9) * np.sin(Y * 0.42 + g * 11)); t = 0.45 + 0.75 * w + 0.16 * (cell - 0.5); return c * t[..., None], cell * 0.5 + f * 0.8
    if mat in ('stoff', 'seide'):
        fold = 0.5 + 0.5 * np.sin(X * 0.075 + w * 9 + Y * 0.012); t = 0.60 + 0.35 * w + 0.32 * fold + (0.10 if mat == 'stoff' else 0.02) * (WEAVE - 0.5); return c * t[..., None], fold * (2.6 if mat == 'seide' else 2.0) + (WEAVE * 0.5 if mat == 'stoff' else 0)
    if mat == 'schuppen':
        r = 15.0; row = np.floor(Y / (r * 0.62)); sx = (X + (row % 2) * r / 2) % r - r / 2; sy = Y % (r * 0.62); d = np.hypot(sx, sy - 1) / (r * 0.62); e = sm(0.98, 0.72, d); return c * (0.45 + 0.75 * e * (0.6 + 0.5 * f))[..., None], e * 9
    if mat == 'holz':
        u, v = ROT(0.12); ring = 0.5 + 0.5 * np.sin(v * 0.55 + NOI['fluss'] * 16 + g * 7); t = 0.42 + 0.62 * ring * 0.7 + 0.35 * f; return c * t[..., None], ring * 0.8
    if mat == 'stein': return c * (0.5 + 0.8 * w)[..., None], w * 3 + f
    if mat == 'glas': return c * (0.55 + 0.75 * w)[..., None], one * 0
    if mat == 'wachs': return c * (0.72 + 0.5 * w)[..., None], w * 1.6 + f * 0.4
    return c * (0.7 + 0.5 * f)[..., None], f

L = np.array([-0.52, -0.62, 0.62]); L = L / np.linalg.norm(L); F = np.array([0.75, 0.25, 0.60]); F = F / np.linalg.norm(F); V = np.array([0.0, 0.0, 1.0])
def env(nx, ny, nz):
    """Spiegelwelt: heller Himmel oben, warmer Horizont, dunkle See, zweites Fenster links"""
    ry = 2 * nz * ny; rx = 2 * nz * nx; up = -ry
    c = np.stack([0.05 + 1.10 * sm(-0.05, 0.75, up) + 0.55 * np.exp(-((up + 0.02) / 0.12) ** 2), 0.06 + 1.07 * sm(-0.05, 0.75, up) + 0.38 * np.exp(-((up + 0.02) / 0.12) ** 2), 0.10 + 1.10 * sm(-0.05, 0.75, up) + 0.18 * np.exp(-((up + 0.02) / 0.12) ** 2)], -1)
    return c + (np.exp(-((rx + 0.62) / 0.16) ** 2) * sm(-0.3, 0.4, up))[..., None] * 0.8

class Relief:
    def __init__(s): s.H = np.zeros((N, N)); s.A = np.zeros((N, N)); s.C = np.zeros((N, N, 3)); s.M = np.zeros((N, N)); s.S = np.zeros((N, N)); s.P = np.full((N, N), 20.0); s.G = np.zeros((N, N)); s.E = np.zeros((N, N, 3)); s.occ = np.ones((N, N)); s.glass = np.zeros((N, N))
    def add(s, m, mat, col, round_=None, lift=5.0, k=1.0, grain_k=1.0):
        me, sp, sh, R, gh = MATS[mat]; R = round_ or R; d = edt(m > 0.5); R = min(R, max(2.5, d.max())); t = np.clip(d / R, 0, 1); dome = np.sqrt(np.clip(1 - (1 - t) ** 2, 0, 1)) * R * 0.62 + np.clip(d - R, 0, 60) * 0.10; soft = blur(dome, 6) / np.maximum(blur(m, 6), 0.05); dome = dome * (1 - sm(3, 14, d)) + soft * sm(3, 14, d) # Grate der Abstandskarte glätten
        base = blur(s.H, 5) * 0.8; a = (m * k)[..., None]; c, g = grain(mat, lin(col) if isinstance(col, str) else np.asarray(col), m)
        s.occ *= 1 - 0.55 * np.clip(blur(m, 7) - m, 0, 1) * (s.A > 0.02) # Kontaktschatten auf dem, was darunter liegt
        s.occ = np.where(m > 0.5, 1 - 0.45 * np.exp(-d / 3.0), s.occ)
        s.H = s.H * (1 - m) + (base + lift + dome + g * gh * 1.7 * grain_k) * m; s.C = s.C * (1 - a) + c * a; s.A = np.maximum(s.A, m * k)
        for n, v in (('M', me), ('S', sp), ('P', sh), ('glass', 1.0 if mat == 'glas' else 0.0)): setattr(s, n, getattr(s, n) * (1 - m) + v * m)
        s.E = s.E * (1 - a) + (c * 2.2 * a if mat == 'glut' else 0)
    def groove(s, m, w=1.0, k=1.0): s.H = s.H - blur(m, 1.2) * (3.0 + 1.6 * w) * k; s.occ = s.occ * (1 - 0.5 * blur(m, 1.0) * k)
    def shine(s, m, k): s.C = s.C * (1 + (0.9 * k * blur(m, 5))[..., None])
    def render(s, halo=None, shadow=True):
        H = blur(s.H, 1.1); gy, gx = np.gradient(H); nz = 1 / np.sqrt(1 + gx ** 2 + gy ** 2); nx, ny = -gx * nz, -gy * nz
        ao = np.clip(1 - 0.045 * np.clip(blur(H, 9) - H, 0, 16), 0.35, 1) * s.occ
        dif = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1); fil = np.clip(nx * F[0] + ny * F[1] + nz * F[2], 0, 1); hv = L + V; hv = hv / np.linalg.norm(hv); spc = np.clip(nx * hv[0] + ny * hv[1] + nz * hv[2], 0, 1) ** s.P
        fr = (1 - nz) ** 2.2; e = env(nx, ny, nz); M = s.M[..., None]; ao3 = ao[..., None]
        body = s.C * (dif[..., None] * np.array([1.75, 1.52, 1.22]) + fil[..., None] * np.array([0.22, 0.30, 0.42]) + 0.22) * ao3
        metal = s.C * (e * 1.15 + dif[..., None] * np.array([1.05, 0.92, 0.72]) * 0.7) * ao3
        out = body * (1 - M) + metal * M + (s.S * spc * ao)[..., None] * (np.array([1.0, 0.93, 0.80]) * (1 - M) + (s.C * 1.5 + 0.35) * M) * 0.95
        rim = np.clip(nx * 0.80 + ny * 0.45, 0, 1) ** 2 * fr * 1.7; out += rim[..., None] * np.array([0.42, 0.62, 0.86]) * (0.35 + 0.65 * s.A)[..., None]
        out += s.glass[..., None] * (e * 0.18 + s.C * 0.55 * (1 - dif)[..., None]) + s.E
        out = out * 1.12; out = out * (1 + out * 0.10) / (1 + out * 0.36) # weiche Schulter
        lum = out @ np.array([0.21, 0.72, 0.07]); out = np.clip(lum[..., None] + (out - lum[..., None]) * 1.14, 0, 1)
        a = s.A; rgb = out; al = a
        if shadow:
            sh = slide(blur(a, 11), 14, 11) * 0.62 * rand(); al = a + (1 - a) * sh; rgb = np.where(al[..., None] > 1e-4, out * a[..., None] / np.maximum(al, 1e-4)[..., None], 0)
        if halo is not None: rgb, al = add_halo(rgb, al, a, halo)
        return finish(rgb, al)
def rand():
    """Fenster für Schatten und Lichthof: läuft zu den Bildkanten hin aus (sonst endet das Leuchten mit einer geraden Kante)"""
    w = N * 0.11; return sm(0, w, X) * sm(0, w, Y) * sm(N - 1, N - 1 - w, X) * sm(N - 1, N - 1 - w, Y)
def add_halo(rgb, al, a, col, r=26, k=0.55):
    g = np.clip(blur(a, r) * 1.5, 0, 1) * k * (1 - a) * rand(); na = al + (1 - al) * g; return (rgb * al[..., None] + lin(col) * (g * (1 - al) + 0.35 * g * al * (1 - a))[..., None]) / np.maximum(na, 1e-4)[..., None], na
def finish(rgb, al, size=192):
    im = Image.fromarray((np.dstack([srgb(rgb) * al[..., None], al]) * 255 + 0.5).clip(0, 255).astype(np.uint8), 'RGBA').resize((size, size), Image.LANCZOS)
    p = np.asarray(im).astype(np.float64) / 255; q = np.where(p[..., 3:] > 0.004, p[..., :3] / np.maximum(p[..., 3:], 0.004), 0); return Image.fromarray((np.dstack([np.clip(q, 0, 1), p[..., 3]]) * 255 + 0.5).astype(np.uint8), 'RGBA')

_idx = {}
def load(folder):
    if folder not in _idx: _idx[folder] = json.load(open(os.path.join(folder, 'index.json')))
    return _idx[folder]
def mask(folder, f, pad=0.94):
    a = np.fromfile(os.path.join(folder, f), np.uint8).reshape(768, 768); n = int(N * pad); im = np.asarray(Image.fromarray(a).resize((n, n), Image.LANCZOS)) / 255.0
    out = np.zeros((N, N)); o = (N - n) // 2; out[o:o + n, o - 4:o - 4 + n] = im; return out

FIXED = { '#4a2c1a': 'leder', '#5a3622': 'holz', '#5a371d': 'leder', '#6a4426': 'holz', '#8a6a3a': 'holz', '#6b4428': 'holz', '#c9a27a': 'haut', '#e4d6b8': 'stoff', '#efe4cc': 'stoff', '#f2ead8': 'bein', '#2b1f18': 'stoff', '#17100b': 'leder',
    '#cfe6ee': 'glas', '#24424f': 'glas', '#bfe6f2': 'glas', '#dff6ff': 'glut', '#c33d3d': 'glas', '#4f9bd8': 'glas', '#b23a2a': 'stoff', '#e0ad4e': 'gold', '#ffcf5a': 'glut', '#ff8a3a': 'glut', '#120a05': 'nacht', '#010102': 'nacht', '#4a2d18': 'leder', '#d7ae52': 'gold', '#e8c67c': 'gold', '#ecca9f': 'haut', '#5a5b5b': 'dunkelstahl', '#2f3030': 'nacht', '#e8d8b0': 'stoff', '#6b4a22': 'stoff', '#5a3622l': 'holz' }
# Werkstoff von Haupt- und Zierfarbe je Zeichen (überschreibbar: `fin` aus data/gear.ts)
OF = { 'shield': ('holz', 'stahl'), 'helm': ('stahl', 'gold'), 'shoulder': ('stahl', 'gold'), 'armor_0': ('stoff', 'gold'), 'armor_1': ('leder', 'gold'), 'armor_2': ('schuppen', 'gold'), 'armor_3': ('stahl', 'gold'), 'armor_4': ('stahl', 'gold'),
    'hat_tuch': ('seide', 'gold'), 'hat_muetze': ('stoff', 'stoff'), 'hat_dreispitz': ('stoff', 'gold'), 'hat_krone': ('gold', 'gold'), 'hat_brille': ('leder', 'gold'), 'pistol': ('stahl', 'gold'), 'halberd': ('stahl', 'gold'), 'chest': ('stoff', 'gold'),
    'cloak': ('stoff', 'gold'), 'glove': ('leder', 'gold'), 'greave': ('stahl', 'gold'), 'boot': ('leder', 'gold'), 'amulet': ('glas', 'gold'), 'flask': ('glas', 'gold'), 'ship': ('holz', 'stoff'), 'hull': ('holz', 'gold'), 'figurehead': ('holz', 'gold'),
    'beinschiene': ('stahl', 'gold'), 'armschiene': ('stahl', 'gold'), 'fig_dragon': ('gold', 'holz'), 'fig_valkyrie': ('gold', 'holz'), 'fig_skull': ('bein', 'holz'), 'fig_griffin': ('gold', 'holz'), 'sail': ('stoff', 'stoff'), 'cannonball': ('dunkelstahl', 'gold'), 'cannon': ('dunkelstahl', 'gold'), 'sword': ('stahl', 'gold'), 'dagger': ('stahl', 'gold'), 'fist': ('stahl', 'gold'), 'focus': ('glas', 'gold') }
def paint(folder, kind, c1, c2='#d7ae52', fin=None, fin2=None, halo=None):
    R = Relief(); m1, m2 = OF.get(kind, ('stoff', 'gold')) if not kind.startswith('flag_') else ('stoff', 'stoff'); m1 = fin or m1; m2 = fin2 or m2
    for p in load(folder)[kind]:
        m = mask(folder, p['file']); t, c = p['type'], p['color']
        if m.max() < 0.05: continue
        if t == 'glanz': R.shine(m, p['k']); continue
        if t == 'kerbe' or c == '#000': R.groove(m, p.get('w', 1), p.get('k', 0.6)); continue
        mat = m1 if c == 'c1' else m2 if c == 'c2' else FIXED.get(c.lower(), 'stoff'); col = c1 if c == 'c1' else c2 if c == 'c2' else c
        if 'm' in p: mat = p['m']
        if c.lower() == '#fff' and 'm' not in p: mat = 'stahl' if kind.startswith('armor') else 'bein'
        if c.lower() in ('#010102', '#2f3030'): mat = m1; col = '#%02x%02x%02x' % tuple(int(int(c1[i:i + 2], 16) * (0.45 if c.lower() == '#010102' else 0.6)) for i in (1, 3, 5))
        if c.lower() == '#5a5b5b': mat = 'schuppen'; col = c1
        if mat == 'nacht': R.C *= 1 - 0.86 * m[..., None]; R.H -= m * 7; R.S *= 1 - m; R.M *= 1 - m; R.A = np.maximum(R.A, m); continue
        R.add(m, mat, col, round_=6 if t == 'linie' else p['r'] / 64 * 0.94 * N if 'r' in p else None, lift=3.5 if t == 'linie' else 5.0)
    return R.render(halo=halo)
if __name__ == '__main__':
    import sys; f, out, *ks = sys.argv[1:]
    for k in ks: kind, c1, c2, *r = k.split(','); paint(f, kind, c1, c2, *(r or [None])).save(os.path.join(out, f'r_{kind}_{c1[1:]}.png')); print(kind, flush=True)
