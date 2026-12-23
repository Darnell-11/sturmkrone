# Update 6.0 · Gegenstandsbilder für Werft-Zier, Schmiede, Markt, Seekiste und Kompendium (public/ui/items/*.webp, 192 × 192, durchsichtig).
# Ablauf (Arbeitsordner W frei wählbar, außerhalb des Bündels):
#   1. node tools/ui/item_art_jobs.mjs W                       – Aufträge aus den Spieldaten
#   2. node tools/ui/rasterize_glyphs.mjs W/glyph              – Bildzeichen in Flächen und Linien zerlegen
#   3. blender --background --python tools/ui/render_item_models.py -- W/modelle.json W/roh   – echte Modelle (Cycles)
#   4. py tools/ui/build_item_art.py W public/ui/items [name-teil …]   – färben, zusammensetzen
#   5. node tools/ui/emblems.mjs W; blender --background --python tools/ui/render_wear_art.py -- W W/kleid   – Rüstung, Kleidung, Waffen, Talismane, Flaggen,
#      Zier, Munition aus den Kleidungs- und Waffenmodellen der Spielfigur (Cycles); danach py tools/ui/pack_stills.py W/kleid public/ui/items 192 78
# Galionsfiguren sind die echten Modelle des Spiels, die Flammen der Schiffs-Effekte Bilder aus dessen eigenen Flammen-Bögen (assets/vfx).
import json, os, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as blur, map_coordinates
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import relief as RL
from relief import N, X, Y, NOI, lin, sm, finish, add_halo, slide

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
W = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else ''
def tolin(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def raw(f, fit=None):
    """Rohbild als (Farbe linear, Deckkraft) in N × N; `fit` füllt den Rahmen mit dem Inhalt"""
    im = Image.open(f).convert('RGBA')
    if fit:
        a = np.asarray(im)[..., 3] > 24; ys, xs = np.where(a); x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max(); s = max(x1 - x0, y1 - y0) / fit; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        im = im.transform((N, N), Image.EXTENT, (cx - s / 2, cy - s / 2, cx + s / 2, cy + s / 2), Image.BICUBIC)
    else: im = im.resize((N, N), Image.LANCZOS)
    p = np.asarray(im).astype(np.float64) / 255; return tolin(p[..., :3]), p[..., 3]
def lum(c): return c @ np.array([0.21, 0.72, 0.07])
def grade(c, gain=1.5, sat=1.12, mul=(1, 1, 1), punch=0.55):
    """Belichtung, Farbkraft und örtlicher Kontrast: aus dem nüchternen Rohbild wird ein gemaltes Stück"""
    c = c * gain * np.array(mul); l = lum(c); det = l - blur(l, 9); c = c * np.clip(1 + punch * det / (l + 0.05), 0.45, 1.9)[..., None]; l = lum(c)[..., None]; c = np.clip(l + (c - l) * sat, 0, None); return c / (1 + 0.26 * c)
def settle(c, a, halo=None, k=0.55):
    sh = slide(blur(a, 11), 13, 10) * 0.6 * RL.rand(); al = a + (1 - a) * sh; rgb = np.where(al[..., None] > 1e-4, c * a[..., None] / np.maximum(al, 1e-4)[..., None], 0)
    if halo: rgb, al = add_halo(rgb, al, a, halo, k=k)
    return rgb, al
def emit(rgb, al, e, k=1.0):
    """Leuchtendes darüber (vormultipliziert): e = Licht"""
    m = np.clip(e.max(-1) * k, 0, 1); na = al + (1 - al) * m; p = rgb * al[..., None] + e; return p / np.maximum(na, 1e-4)[..., None], na
def fade(a, l=0.0, r=0.0, b=0.0, soft=70):
    """Schnittkanten weich auslaufen lassen (Anteile am Rand)"""
    f = np.ones((N, N))
    if b: f *= sm(N - 1, N - soft * b, Y)
    if l: f *= sm(0, soft * l, X)
    if r: f *= sm(N - 1, N - soft * r, X)
    return a * f

# ---------------------------------------------------------------- Modelle
def modell(j): c, a = raw(f"{W}/roh/{j['raw']}.png", 0.94 if '_mainhand' in j['raw'] or '_offhand' in j['raw'] else 0.90); return settle(grade(c, 1.45), a)
def icon(j): c, a = raw(j['from'], 0.92); return settle(grade(c, 1.12, 1.08, punch=0.3), a)
EYES = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'item_art_eyes.json'))) # Augen im Ausschnitt (0 … 1) und Größe
def figur(j):
    gold = j['raw'].endswith('_gold'); c, a = raw(f"{W}/roh/{j['raw']}.png"); a = fade(a, l=0.6, b=1.0)
    c = grade(c, 1.25 if gold else 2.3, 1.15 if gold else 1.25, (1, 1, 1) if gold else (1.10, 0.98, 0.80), 0.7); rgb, al = settle(c, a, j['eye'], 0.32); e = np.zeros((N, N, 3)); col = lin(j['eye'])
    for x, y, s in EYES[j['id']]:
        d = np.hypot((X - x * N), (Y - y * N)); e += np.exp(-(d / (N * s)) ** 2)[..., None] * (col * 1.3 + 0.55) + np.exp(-(d / (N * s * 3.2)) ** 2)[..., None] * col * 0.75
    return emit(rgb, al, e * np.clip(blur(a, 3) * 1.4, 0, 1)[..., None])

# ---------------------------------------------------------------- Kohlenbecken
def cell(name, i):
    im = np.asarray(Image.open(f'{ROOT}/public/assets/vfx/vfx_flipbook_{name}.webp').convert('RGB')).astype(np.float64) / 255; y, x = (i // 4) * 256, (i % 4) * 256; return im[y:y + 256, x:x + 256]
def place(c, cx, cy, w, h, ch=1, rot=0.0):
    """Kanal eines Bogenbilds an Ort und Größe (Anteile des Bilds; cy = Unterkante)"""
    dx, dy = X / N - cx, Y / N - (cy - h / 2); co, si = np.cos(rot), np.sin(rot); u = (dx * co + dy * si) / w + 0.5; v = (-dx * si + dy * co) / h + 0.5
    return map_coordinates(c[..., ch], [v * 255, u * 255], order=1, mode='constant') * ((u > 0) & (u < 1) & (v > 0) & (v < 1))
def flame(heat, dens, deep, mid, core): t = np.clip(heat * 0.65 + dens * 0.5, 0, 1.2)[..., None]; return (lin(deep) * sm(0.03, 0.35, t) + lin(mid) * sm(0.28, 0.70, t) * 1.1 + lin(core) * sm(0.62, 1.05, t) * 1.2) * np.clip(dens * 1.5, 0, 1)[..., None]
def sparks(seed, n, area, col, size=(1.2, 3.2), drift=(0, 0)):
    r = np.random.default_rng(seed); e = np.zeros((N, N, 3)); c = lin(col)
    for _ in range(n):
        u, v = r.random(2); x, y = (area[0] + (area[2] - area[0]) * u) * N, (area[1] + (area[3] - area[1]) * v) * N; s = r.uniform(*size) * (1.1 - 0.6 * (1 - v)); dx, dy = drift; q = (X - x) * dx + (Y - y) * dy; p = (X - x) * -dy + (Y - y) * dx if (dx or dy) else None
        d = np.sqrt((q / 3.2) ** 2 + p ** 2) if p is not None else np.hypot(X - x, Y - y); e += np.exp(-(d / s) ** 2)[..., None] * (c + 0.35) * 1.5 + np.exp(-(d / (s * 3)) ** 2)[..., None] * c * 0.4
    return e
FX = { # Becken, Flammenfarben, Zutaten
    'hellfire': ('stern', '#c22a04', '#ff7a12', '#ffe07a'), 'ghostfire': ('stern', '#04683a', '#22e08a', '#d8ffe8'), 'storm_lightning': ('bow', '#2a5cff', '#7ab4ff', '#f4faff'), 'royal_embers': ('stern', '#8a4a04', '#ffb428', '#fff0b0'), 'bloodmoon_abyss': ('stern', '#5a0008', '#e01420', '#ff8a70') }
def becken(j):
    i = j['id']; kind = 'bow' if i in ('storm_lightning',) else 'stern'; c, a = raw(f'{W}/roh/braz_{kind}.png', 0.92)
    s, oy = (0.72, 0.30) if kind == 'bow' else (0.62, 0.40) # Becken unten, Platz für das Feuer darüber
    def put(v): return map_coordinates(v, [(Y / N - oy) / s * (N - 1), (X / N - (1 - s) / 2) / s * (N - 1)], order=1, mode='constant')
    a = np.clip(put(a), 0, 1) * (Y / N > oy); c = np.dstack([put(c[..., k]) for k in range(3)])
    if i == 'aus': c = grade(c, 1.7, 0.7, (0.95, 1.0, 1.08)); return settle(c, a)
    _, deep, mid, core = FX[i]; hot = lin(mid); g = np.exp(-(((X / N - 0.5) / 0.26) ** 2 + ((Y / N - 0.60) / 0.20) ** 2)); c = grade(c, 1.75, 1.1) + (c * 6 + 0.02) * hot * g[..., None] * 0.9 # Feuerschein auf dem Eisen
    back = np.zeros((N, N, 3)); front = np.zeros((N, N, 3)); rgb, al = np.zeros((N, N, 3)), np.zeros((N, N)); fr = cell('fire_roar', 6); fr2 = cell('fire_roar', 11)
    if i == 'bloodmoon_abyss':
        d = np.hypot(X / N - 0.5, Y / N - 0.33) / 0.30; m = sm(1.0, 0.97, d); crat = 0.55 + 0.6 * NOI['grob'] * NOI['wolke'] * 2; rgb = lin('#c81e1a') * (crat * (0.75 + 0.35 * np.sqrt(np.clip(1 - d ** 2, 0, 1))))[..., None]; al = m * 0.96; rgb, al = add_halo(rgb, al, m, '#c01018', r=20, k=0.7)
        sm_ = cell('smoke_plume', 5)
        for x, y, w in ((0.40, 0.56, 0.52), (0.64, 0.50, 0.46)): q = np.clip(place(sm_, x, y, w, w), 0, 1) * 0.72; rgb = rgb * (1 - q[..., None]) + lin('#241012') * (0.6 + 0.8 * place(sm_, x, y, w, w, 0))[..., None] * q[..., None]; al = al + (1 - al) * q
    if i in ('hellfire', 'ghostfire', 'bloodmoon_abyss'):
        h = {'hellfire': 0.74, 'ghostfire': 0.70, 'bloodmoon_abyss': 0.52}[i]
        for f, x, w, hh in ((fr2, 0.45, 0.60, h * 0.86), (fr, 0.53, 0.66, h)): back += flame(place(f, x, 0.74, w, hh, 0), place(f, x, 0.74, w, hh, 1), deep, mid, core) * 0.8
        front = flame(place(fr2, 0.5, 0.80, 0.46, 0.34, 0), place(fr2, 0.5, 0.80, 0.46, 0.34, 1), deep, mid, core) * 0.35
    if i == 'ghostfire':
        gw = cell('ghost_wisp', 5); back += (place(gw, 0.5, 0.60, 0.80, 0.62, 0) * 1.2)[..., None] * lin('#9affd0'); back += (blur(place(gw, 0.5, 1.02, 1.05, 0.34, 1), 6) * 0.5)[..., None] * lin('#2fd08a')
    if i == 'royal_embers':
        back += np.exp(-(((X / N - 0.5) / 0.24) ** 2 + ((Y / N - 0.50) / 0.13) ** 2))[..., None] * lin('#ff9a18') * 1.15; back += flame(place(fr, 0.5, 0.74, 0.46, 0.34, 0), place(fr, 0.5, 0.74, 0.46, 0.34, 1), deep, mid, core) * 0.8
        t = X / N; veil = np.exp(-((Y / N - (0.40 - 0.26 * (t - 0.45))) / (0.05 + 0.13 * np.clip(t - 0.35, 0, 1))) ** 2) * sm(0.35, 0.6, t) * sm(1.0, 0.8, t); back += (veil * (0.35 + 0.9 * NOI['fein']))[..., None] * lin('#ffae30') * 0.55; front = sparks(4, 60, (0.40, 0.04, 0.97, 0.50), '#ffcf60', (1.2, 3.4), (0.93, -0.36))
    if i == 'hellfire': front = front + sparks(9, 26, (0.2, 0.02, 0.8, 0.45), '#ffa030')
    if i == 'bloodmoon_abyss': front = front + sparks(12, 16, (0.2, 0.05, 0.8, 0.5), '#ff3a2a')
    if i == 'storm_lightning':
        back += np.exp(-(((X / N - 0.5) / 0.20) ** 2 + ((Y / N - 0.50) / 0.17) ** 2))[..., None] * lin('#5a96ff') * 1.5
        for n, x, y, w, h, r in ((0, 0.30, 0.62, 0.52, 0.66, 0.5), (5, 0.70, 0.60, 0.52, 0.66, -0.55), (2, 0.52, 0.50, 0.44, 0.56, 0.05), (9, 0.5, 0.86, 0.60, 0.40, 1.5)):
            b = place(cell('lightning_arc', n), x, y, w, h, 0, r); front += (blur(b, 5) * 1.6)[..., None] * lin('#4a86ff') + (np.clip(b, 0, 1) ** 1.2 * 1.5)[..., None] * lin('#dcebff')
    rgb, al = emit(rgb, al, back); sh, sa = settle(np.clip(c, 0, 1.2), a); rgb = (sh * sa[..., None] + rgb * al[..., None] * (1 - sa)[..., None]); al = sa + al * (1 - sa); rgb = rgb / np.maximum(al, 1e-4)[..., None]
    return emit(rgb, al, front)

# ---------------------------------------------------------------- Wachssiegel
def siegel(j):
    th = np.arctan2(Y - N / 2, X - N / 2); r = np.hypot(X - N / 2, Y - N / 2) / (N / 2); seed = {'scales': 1, 'swords': 4, 'skull': 7}[j['sign']]; g = np.random.default_rng(seed); edge = 0.80 + sum(g.uniform(0.010, 0.030) * np.cos(k * th + g.uniform(0, 6.3)) for k in (2, 3, 4, 5, 7, 9)); R = RL.Relief()
    R.add(sm(0.012, -0.012, r - edge), 'wachs', j['c1'], round_=34, lift=6); inner = sm(0.612, 0.598, r); R.H -= inner * 13; R.occ *= 1 - 0.42 * np.exp(-((r - 0.605) / 0.035) ** 2) * (r < 0.62) # eingedrückter Spiegel
    ring = np.exp(-((r - 0.555) / 0.012) ** 2); R.H += ring * 5; dots = np.cos(th * 30) * np.exp(-((r - 0.665) / 0.018) ** 2); R.H += np.clip(dots, 0, 1) * 4.5
    a = np.fromfile(f"{W}/sign_{j['sign']}.bin", np.uint8).reshape(768, 768); n = int(N * 0.50); m = np.zeros((N, N)); o = (N - n) // 2; m[o:o + n, o:o + n] = np.asarray(Image.fromarray(a).resize((n, n), Image.LANCZOS)) / 255.0
    R.add(m, 'gold', '#f0cf86', round_=7, lift=7, grain_k=0.3); im = R.render(shadow=False); p = np.asarray(im.resize((N, N), Image.LANCZOS)).astype(np.float64) / 255; return settle(tolin(p[..., :3]), p[..., 3])
def one(a):
    j, out = a; f = os.path.join(out, j['file'] + '.webp')
    im = finish(*globals()[j['how']](j))
    im.save(f, quality=84, method=6, alpha_quality=88); return j['file'], os.path.getsize(f)
if __name__ == '__main__':
    out, *names = sys.argv[2:]; os.makedirs(out, exist_ok=True); jobs = [(j, out) for j in json.load(open(f'{W}/bilder.json')) if j['how'] not in ('kleid', 'klinge') and (not names or any(n in j['file'] for n in names))]
    with ProcessPoolExecutor(6) as ex: r = list(ex.map(one, jobs, chunksize=4))
    print(len(r), 'Bilder', round(sum(s for _, s in r) / 1024), 'KB, größtes', max(r, key=lambda x: x[1]))
