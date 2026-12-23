# Update 6.0 · Werkstoffe und Beschläge des Nautik-Designs („Mahagoni, Schiefer & Altgold“) – vollständig errechnet, keine fremden Bilder.
# Jedes Bauteil ist ein Höhenfeld (Maße in CSS-Pixeln), das mit einer Kerzen-/Himmelslicht-Formel beleuchtet wird: gehämmertes, patiniertes
# Messing, geräuchertes Mahagoni, Seekarten-Schiefer, Leder, Pergament mit Brandkante, Siegelwachs. Rahmen sind neunteilig (border-image),
# die Mittelstücke laufen nahtlos. Ausgabe: src/ui/nautical/art/*.webp|png (zusammen unter 400 KB).
# Aufruf: py tools/ui/build_nautical_art.py [name …]
import os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'ui', 'nautical', 'art')
os.makedirs(OUT, exist_ok=True)
SS = 4      # Rechenauflösung je CSS-Pixel
DPR = 2     # Ausgabeauflösung je CSS-Pixel


def lerp(a, b, t):
    return a + (b - a) * t


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def fnoise(h, w, beta=2.0, ax=1.0, ay=1.0, seed=1, lo=0.0):
    """nahtloses Rauschen aus dem Frequenzraum (Leistung ~ 1/f^beta), ax/ay strecken die Richtungen; Mittel 0, Streuung 1"""
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(h)[:, None] * h * ay
    fx = np.fft.fftfreq(w)[None, :] * w * ax
    f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1
    amp = np.where(f > lo, f ** (-beta / 2), 0)
    amp[0, 0] = 0
    n = np.fft.ifft2(np.fft.fft2(rng.standard_normal((h, w))) * amp).real
    return (n - n.mean()) / (n.std() + 1e-9)


def dimples(h, w, n, seed=2):
    """gehämmerte Dellen: Abstand zum nächsten Schlagpunkt, nahtlos (0 = Mitte der Delle, 1 = Grat)"""
    rng = np.random.default_rng(seed)
    pts = rng.random((n, 2)) * [h, w]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.full((h, w), 1e9, np.float32)
    for py, px in pts:
        dy = np.abs(yy - py); dy = np.minimum(dy, h - dy)
        dx = np.abs(xx - px); dx = np.minimum(dx, w - dx)
        d = np.minimum(d, dy * dy + dx * dx)
    d = np.sqrt(d)
    return np.clip(d / (np.sqrt(h * w / n) * 0.72), 0, 1) ** 2


def normals(H, k=1.0, wrap=False):
    if wrap:
        gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) * 0.5
        gy = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) * 0.5
    else:
        gy, gx = np.gradient(H)
    nx, ny, nz = -gx * k, -gy * k, np.ones_like(H)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    return nx / l, ny / l, nz / l


GOLD = dict(floor=(0.060, 0.034, 0.016), mid=(0.415, 0.262, 0.098), key=(1.0, 0.835, 0.50), spec=(1.0, 0.95, 0.80), dirt=(0.085, 0.062, 0.036))
STEEL = dict(floor=(0.05, 0.055, 0.06), mid=(0.33, 0.36, 0.39), key=(0.80, 0.86, 0.90), spec=(1, 1, 1), dirt=(0.05, 0.05, 0.045))
GREY = dict(floor=(0.10, 0.10, 0.10), mid=(0.50, 0.50, 0.50), key=(0.94, 0.94, 0.94), spec=(1, 1, 1), dirt=(0.10, 0.10, 0.10))


def metal(H, m=GOLD, wrap=False, cav=3.0, dirt=0.75, spec=0.8, rough=None):
    """Metall: Spiegel-Verlauf (Boden – Horizont – Lichtband) nach der Normale, Glanzlicht von links oben, Kerze von unten rechts, Patina in den Tiefen"""
    md = 'wrap' if wrap else 'nearest'
    nx, ny, nz = normals(H, 1.25, wrap)
    t = 0.5 + 0.5 * np.clip(-ny * 0.86 - nx * 0.46, -1, 1)
    c = np.empty(H.shape + (3,), np.float32)
    f, mi, k = (np.array(m[x]) for x in ('floor', 'mid', 'key'))
    # gespiegelte Umgebung: große weiche Flecken lassen ebene Flächen nicht tot wirken
    t = t + 0.075 * fnoise(H.shape[0], H.shape[1], 3.4, 1, 1, 900 + H.shape[0] % 97)
    a = sm(0.06, 0.52, t)[..., None]
    b = sm(0.52, 0.88, t)[..., None]
    c[:] = lerp(lerp(f, mi, a), k, b)
    hx, hy, hz = -0.36, -0.55, 0.75
    s = np.clip(nx * hx + ny * hy + nz * hz, 0, 1)
    c += (np.array(m['spec']) * (spec * s ** 60)[..., None])
    s2 = np.clip(nx * 0.5 + ny * 0.62 + nz * 0.6, 0, 1)
    c += np.array((0.55, 0.22, 0.05)) * (0.45 * s2 ** 14)[..., None]
    depth = gaussian_filter(H, cav * SS, mode=md) - H
    d = np.clip(depth / (np.abs(depth).max() * 0.55 + 1e-6), 0, 1)
    if rough is not None:
        d = np.clip(d * (0.7 + 0.6 * rough) + np.clip(rough - 0.8, 0, 1) * 0.25, 0, 1)
    return lerp(c, np.array(m['dirt']), (d * dirt)[..., None])


def save(name, rgb, a=None, q=86, dpr=DPR, ss=SS, fmt='webp'):
    rgb = np.clip(rgb, 0, 1)
    k = ss // dpr
    if a is None:
        im = Image.fromarray((rgb * 255 + 0.5).astype(np.uint8), 'RGB')
        if k > 1: im = im.resize((im.width // k, im.height // k), Image.LANCZOS)
    else:
        a = np.clip(a, 0, 1)
        h, w = a.shape
        pm = (rgb * a[..., None]).reshape(h // k, k, w // k, k, 3).mean((1, 3))
        aa = a.reshape(h // k, k, w // k, k).mean((1, 3))
        col = pm / np.maximum(aa, 1e-4)[..., None]
        im = Image.fromarray((np.dstack([np.clip(col, 0, 1), aa]) * 255 + 0.5).astype(np.uint8), 'RGBA')
    p = os.path.join(OUT, f'{name}.{fmt}')
    im.save(p, **({'quality': q, 'method': 6, 'alpha_quality': 92} if fmt == 'webp' else {'optimize': True}))
    print(f'{name}.{fmt}: {im.width}×{im.height} {os.path.getsize(p) / 1024:.1f} KB')


def grid(w, h):
    yy, xx = np.mgrid[0:h * SS, 0:w * SS].astype(np.float32)
    return (xx + 0.5) / SS, (yy + 0.5) / SS


def over(dst, da, src, sa):
    """src über dst (nicht vormultipliziert)"""
    a = sa + da * (1 - sa)
    c = (src * sa[..., None] + dst * (da * (1 - sa))[..., None]) / np.maximum(a, 1e-5)[..., None]
    return c, a


# ---------------------------------------------------------------- Flächen (nahtlos)
def oak():
    """Tischplatte: vier Mahagoni-Bohlen, geräuchert und geölt, mit Fugen, Poren und warmem Schimmer"""
    n = 640
    warp = fnoise(n, n, 2.6, 1.0, 5.0, 3) * 7
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    plank = (yy // 160).astype(int)
    off = np.array([0, 211, 97, 388])[plank]
    ring = fnoise(n, n, 2.4, 9.0, 0.9, 7)
    ring = map_coordinates(ring, [(yy + warp) % n, (xx + off) % n], order=1, mode='wrap')
    fine = fnoise(n, n, 0.7, 14.0, 0.6, 11)
    pore = np.clip(fnoise(n, n, 0.2, 22.0, 1.0, 13) - 1.5, 0, 2)
    tone = np.array([0.0, 0.34, -0.28, 0.16])[plank]
    v = 0.46 + 0.18 * np.sin(ring * 3.1) + 0.11 * ring + 0.085 * fine + 0.10 * tone
    c = lerp(np.array((0.055, 0.037, 0.026)), np.array((0.262, 0.158, 0.092)), np.clip(v, 0, 1)[..., None])
    c += np.array((0.030, 0.014, 0.006)) * np.clip(fnoise(n, n, 3.0, 1, 1, 17), 0, 2)[..., None] * 0.45
    c *= (1 - 0.32 * np.clip(pore, 0, 1))[..., None]
    e = (yy % 160)
    seam = np.exp(-((np.minimum(e, 160 - e)) / 1.3) ** 2)
    c *= (1 - 0.82 * seam)[..., None]
    c += np.array((0.055, 0.038, 0.022)) * np.exp(-((e - 4) / 1.7) ** 2)[..., None]
    save('oak', c, q=90, dpr=1, ss=1)


def slate():
    """Seekarten-Schiefer: kühles Blaugrün mit Adern, darauf Rhumbenlinien und Gradnetz"""
    n = 512
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    a = fnoise(n, n, 2.2, 1, 1, 21); b = fnoise(n, n, 1.0, 1, 1, 22)
    v = np.clip(0.45 + 0.16 * a + 0.05 * b, 0, 1)
    c = lerp(np.array((0.030, 0.047, 0.056)), np.array((0.078, 0.118, 0.132)), v[..., None])
    vein = np.exp(-(np.abs(fnoise(n, n, 2.8, 1, 1, 24)) / 0.035) ** 2)
    c += np.array((0.035, 0.05, 0.05)) * vein[..., None] * 0.6
    ln = np.zeros((n, n), np.float32)
    for g in (xx % 128, yy % 128): ln = np.maximum(ln, np.exp(-(np.minimum(g, 128 - g) / 0.7) ** 2) * 0.55)
    for g in ((xx + yy) % 256, (xx - yy) % 256): ln = np.maximum(ln, np.exp(-(np.minimum(g, 256 - g) / 0.8) ** 2) * 0.38)
    c += np.array((0.13, 0.105, 0.06)) * (ln * (0.75 + 0.25 * np.clip(b, -1, 1)))[..., None] * 0.6
    save('slate', c, q=90, dpr=1, ss=1)


def leather():
    """genarbtes Leder (Karten, Tafeln): Narben als Voronoi-Kissen"""
    n = 320
    h = dimples(n, n, 1500, 31)
    H = -(h ** 1.4) * 2.1 + fnoise(n, n, 2, 1, 1, 33) * 0.16
    nx, ny, nz = normals(H, 0.9, True)
    l = np.clip(0.42 - ny * 0.42 - nx * 0.26, 0, 1)
    tone = 1 + 0.10 * fnoise(n, n, 2.8, 1, 1, 35)
    c = lerp(np.array((0.046, 0.031, 0.022)), np.array((0.235, 0.158, 0.105)), (l * tone)[..., None])
    save('leather', c, q=90, dpr=1, ss=1)


def paper(n, seed=41, k=1.0):
    a = fnoise(n, n, 2.6, 1, 1, seed); b = fnoise(n, n, 1.1, 1, 1, seed + 1); f = fnoise(n, n, 0.5, 9, 1, seed + 2) + fnoise(n, n, 0.5, 1, 9, seed + 3)
    v = np.clip(0.62 + 0.13 * k * a + 0.045 * b + 0.022 * f, 0, 1)
    c = lerp(np.array((0.665, 0.520, 0.325)), np.array((0.945, 0.870, 0.700)), v[..., None])
    stain = np.clip(fnoise(n, n, 3.2, 1, 1, seed + 5) - 0.9, 0, 1.4)
    return c - np.array((0.10, 0.14, 0.16)) * stain[..., None] * 0.55 * k


def vellum():
    save('vellum', paper(512), q=76, dpr=1, ss=1)


def sheet():
    """Urkunden-Blatt: Pergament mit ausgefranster, angesengter Kante (neunteilig: 320 × 320 CSS-Pixel, Ecke 44, Mitte 232 läuft nahtlos)"""
    W = 320; n = W * SS
    x, y = grid(W, W)
    d = np.minimum(np.minimum(x, W - x), np.minimum(y, W - y))
    corner = np.minimum(x, W - x) + np.minimum(y, W - y)
    per = 232 * SS
    nz = fnoise(per, per, 3.0, 1, 1, 51, 3); nz2 = fnoise(per, per, 3.0, 1, 1, 52, 5)
    idx = (np.arange(n) - 44 * SS) % per
    tile = lambda t: t[np.ix_(idx, idx)]
    e = d - 5.6 + tile(nz) * 1.9 + tile(nz2) * 0.8 - np.clip(9 - corner, 0, 9) * 0.55
    a = sm(0, 1.0, e)
    p = paper(per, 61, 0.45)[np.ix_(idx, idx)]
    burn = np.exp(-np.clip(e - 0.8, 0, 99) / 4.6); soot = np.exp(-np.clip(e - 0.7, 0, 99) / 1.5); warm = np.exp(-np.clip(e, 0, 99) / 11)
    c = p * (1 - 0.26 * warm[..., None] * np.array((0.55, 0.95, 1.3)))
    c = lerp(c, np.array((0.30, 0.165, 0.065)), (burn * 0.82)[..., None])
    c = lerp(c, np.array((0.050, 0.030, 0.018)), (soot * 0.92)[..., None])
    sh = np.clip(1 - np.clip(-e, 0, 9) / 5.5, 0, 1) ** 2 * 0.55
    col, al = over(np.zeros_like(c), sh * (1 - a), c, a)
    save('sheet', col, al, q=72)


# ---------------------------------------------------------------- Beschläge (Messing)
def star(x, y, r, k=0.34, rot=0.0, n=8):
    """Achtstern als Höhe: Grate vom Zentrum in die Spitzen (0 … 1)"""
    ang = np.arctan2(x, -y) + rot; rr = np.hypot(x, y)
    p = np.abs(((ang / (2 * np.pi) * n) % 1) - 0.5) * 2          # 1 = Spitze, 0 = Kerbe
    long = (np.floor(ang / (2 * np.pi) * n + 0.5) % 2) == 0
    R = r * np.where(long, 1.0, 0.62)
    edge = R * (k + (1 - k) * p ** 2.4)
    return np.clip((edge - rr) / (r * 0.34), 0, 1) * (0.55 + 0.45 * p)


def rivet(x, y, cx, cy, r):
    d = np.hypot(x - cx, y - cy) / r
    return np.sqrt(np.clip(1 - d * d, 0, 1)), d


def frame():
    """großer Fensterrahmen (neunteilig 256 × 256, Ecke 76): doppelte Messingleiste, gehämmert, mit Eckbeschlag, Kompassstern und Nieten"""
    W = 256; C = 76; n = W * SS; per = (W - 2 * C) * SS
    x, y = grid(W, W)
    mx, my = np.minimum(x, W - x), np.minimum(y, W - y)
    d = np.minimum(mx, my)
    idx = (np.arange(n) - C * SS) % per
    ham = dimples(per, per, 520, 71)[np.ix_(idx, idx)]
    grit = fnoise(per, per, 1.6, 1, 1, 72)[np.ix_(idx, idx)]
    # Leiste: Außenwulst, Kehle, Innenwulst
    bead = lambda c, w: np.sqrt(np.clip(1 - ((d - c) / w) ** 2, 0, 1))
    rail = np.maximum.reduce([bead(4.6, 2.7) * 3.0, sm(2, 4, d) * sm(14, 12, d) * 0.9, bead(11.6, 1.5) * 1.9])
    ra = sm(1.7, 2.3, d) * sm(13.6, 13.0, d)
    # Eckbeschlag: Platte mit eingezogener Innenkante und geschweiften Enden
    r1 = np.hypot(mx - 66, my - 66) - 44.5
    plate = np.minimum(np.minimum(r1, 69 - np.maximum(mx, my)), d - 0.9)
    for cx, cy in ((68, 7.4), (7.4, 68)): plate = np.maximum(plate, 6.4 - np.hypot(mx - cx, my - cy))
    pa = sm(-0.25, 0.35, plate)
    ph = 3.4 * sm(0, 2.0, plate) + 1.6
    ph -= 1.15 * np.exp(-((plate - 3.6) / 0.62) ** 2)               # gravierte Randlinie
    ph -= (ham * 0.42 + 0.0) * sm(3.8, 5, plate)
    # Kompass-Scheibe in der Ecke
    ds = np.hypot(mx - 20.5, my - 20.5)
    ph = np.where(ds < 13.2, 5.2 + 1.2 * np.sqrt(np.clip(1 - (np.abs(ds - 12) / 1.25) ** 2, 0, 1)), ph)
    ph = np.where(ds < 10.6, 4.0 + 2.6 * star(mx - 20.5, my - 20.5, 10.4), ph)
    ph -= 0.9 * np.exp(-((ds - 13.7) / 0.5) ** 2) * (ds > 12)
    # Ranke: zwei Bögen vom Stern in die Schenkel
    for sx, sy in ((mx, my), (my, mx)):
        t = (sx - 34) / 30
        cy = 12.2 + 3.4 * np.sin(t * np.pi * 1.15) * (1 - 0.4 * t)
        ph += 1.05 * np.exp(-((sy - cy) / 0.95) ** 2) * sm(0, 0.1, t) * sm(1.0, 0.86, t)
        ph += 0.8 * np.exp(-((sy - cy - 3.6 + 3.5 * t) / 0.7) ** 2) * sm(0.1, 0.25, t) * sm(0.72, 0.5, t)
    H = np.where(pa > 0.5, ph, rail - ham * 0.20)
    al = np.maximum(ra, pa)
    for cx, cy in ((68, 7.4), (7.4, 68)):
        h, dd = rivet(mx, my, cx, cy, 3.7)
        H = np.where(dd < 1, 5.0 + h * 3.1, H - 0.7 * np.exp(-((dd - 1.12) / 0.10) ** 2))
    H = H * SS * 0.92 + grit * 0.10
    c = metal(H, GOLD, cav=2.4, dirt=0.86, rough=0.5 + 0.35 * grit)
    # weicher Schlagschatten der Leiste nach innen und dunkle Holzlippe außen
    sh = np.exp(-np.clip(d - 13.2, 0, 99) / 6.5) * 0.72 * (d > 12)
    sh = np.maximum(sh, gaussian_filter(pa, 3.2 * SS) * 0.85)
    lip = sm(0, 0.8, d) * (d < 14)
    col, a = over(np.zeros_like(c), sh, np.full_like(c, 0.028) * np.array((1.3, 0.9, 0.7)), lip)
    col, a = over(col, a, c, al)
    save('frame', col, a, q=84)


def slim():
    """schmaler Rahmen (Karten, Tafeln, HUD; neunteilig 96 × 96, Ecke 26): eine Messingwulst mit geschnittener Ecke und Niete"""
    W = 96; C = 26; n = W * SS; per = (W - 2 * C) * SS
    x, y = grid(W, W)
    mx, my = np.minimum(x, W - x), np.minimum(y, W - y); d = np.minimum(mx, my)
    idx = (np.arange(n) - C * SS) % per
    ham = dimples(per, per, 90, 81)[np.ix_(idx, idx)]
    rail = np.sqrt(np.clip(1 - ((d - 2.2) / 1.35) ** 2, 0, 1)) * 1.7 - ham * 0.12
    ra = sm(0.75, 1.1, d) * sm(3.7, 3.35, d)
    pl = np.minimum(22.5 - (mx + my), d - 0.7)
    for cx, cy in ((21, 3.2), (3.2, 21)): pl = np.maximum(pl, 2.7 - np.hypot(mx - cx, my - cy))
    pa = sm(-0.15, 0.25, pl)
    ph = 1.0 + 1.9 * sm(0, 1.2, pl) - 0.6 * np.exp(-((pl - 2.1) / 0.4) ** 2) - ham * 0.2 * sm(2.4, 3, pl)
    H = np.where(pa > 0.5, ph, rail)
    h, dd = rivet(mx, my, 6.6, 6.6, 2.5)
    H = np.where(dd < 1, 2.9 + h * 2.2, H - 0.45 * np.exp(-((dd - 1.14) / 0.12) ** 2))
    c = metal(H * SS * 0.95, GOLD, cav=1.4, dirt=0.8)
    sh = np.maximum(np.exp(-np.clip(d - 3.2, 0, 99) / 3.2) * 0.55 * (d > 2.4), gaussian_filter(pa, 1.6 * SS) * 0.7)
    col, a = over(np.zeros_like(c), sh, c, np.maximum(ra, pa))
    save('slim', col, a, q=86)


def plates():
    """Knopfplatten (neunteilig 88 × 44, Ecke 14): poliertes Altgold, dunkles Leder mit Messingkante, Siegelrot"""
    W, Hh = 88, 44; C = 14
    x, y = grid(W, Hh)
    mx, my = np.minimum(x, W - x), np.minimum(y, Hh - y)
    cut = (mx + my) - 6.5                                            # geschnittene Ecken
    d = np.minimum(np.minimum(mx, my), cut * 0.7071) - 1.0
    a = sm(0, 0.5, d)
    per = (W - 2 * C) * SS
    ix = (np.arange(W * SS) - C * SS) % per; iy = np.arange(Hh * SS) % per
    brushed = fnoise(per, per, 1.0, 16, 0.6, 91)[np.ix_(iy, ix)]
    ham = dimples(per, per, 70, 92)[np.ix_(iy, ix)]
    rim = sm(0, 1.1, d) * 1.5 + np.sqrt(np.clip(1 - ((d - 1.7) / 1.25) ** 2, 0, 1)) * 1.3 - 0.9 * np.exp(-((d - 3.7) / 0.45) ** 2)
    pillow = sm(3.6, 9, d) * 0.9
    H = (rim + pillow - ham * 0.10) * SS * 0.8 + brushed * 0.06
    gold = metal(H, GOLD, cav=1.6, dirt=0.55, spec=0.55)
    inner = sm(3.5, 4.3, d)[..., None]
    v = (y / Hh)[..., None]
    face = lerp(np.array((0.955, 0.830, 0.540)), np.array((0.640, 0.450, 0.185)), sm(0.05, 0.95, v)) * (1 + 0.035 * brushed[..., None]) * (1 - 0.05 * ham[..., None])
    face += np.array((0.16, 0.14, 0.10)) * np.exp(-((v - 0.2) / 0.10) ** 2)
    save('plate_gilt', lerp(gold, lerp(gold, face, 0.86), inner), a, q=88)
    grain = fnoise(per, per, 1.8, 10, 1, 93)[np.ix_(iy, ix)]
    dark = lerp(np.array((0.235, 0.160, 0.098)), np.array((0.085, 0.056, 0.036)), sm(0.0, 0.9, v)) * (1 + 0.10 * grain[..., None])
    dark += np.array((0.10, 0.07, 0.04)) * np.exp(-((v - 0.14) / 0.05) ** 2) * 0.7
    save('plate_dark', lerp(gold * 0.92, dark, inner), a, q=88)
    red = lerp(np.array((0.560, 0.090, 0.075)), np.array((0.215, 0.025, 0.028)), sm(0.0, 0.95, v)) * (1 + 0.06 * grain[..., None])
    red += np.array((0.26, 0.10, 0.07)) * np.exp(-((v - 0.14) / 0.05) ** 2) * 0.6
    save('plate_red', lerp(gold * 0.95, red, inner), a, q=88)


def tab():
    """Reiter-Schild (neunteilig 96 × 52, Ecke 18): Messing-Türschild mit gewölbter Oberkante, für aktiv (hell) – inaktiv dunkelt CSS ab"""
    W, Hh = 96, 52
    x, y = grid(W, Hh); mx = np.minimum(x, W - x)
    top = 6.0 - 4.6 * sm(0, 17, mx) + 3.2 * np.exp(-((mx - 11) / 3.2) ** 2)
    d = np.minimum(np.minimum(mx - 1, y - top), Hh + 6 - y)
    a = sm(0, 0.5, d)
    per = (W - 36) * SS; ix = (np.arange(W * SS) - 18 * SS) % per; iy = np.arange(Hh * SS) % per
    grain = fnoise(per, per, 1.8, 10, 1, 95)[np.ix_(iy, ix)]
    ham = dimples(per, per, 80, 96)[np.ix_(iy, ix)]
    H = (sm(0, 1.0, d) * 1.3 + np.sqrt(np.clip(1 - ((d - 1.6) / 1.2) ** 2, 0, 1)) * 1.3 - 0.8 * np.exp(-((d - 3.5) / 0.4) ** 2) - ham * 0.1) * SS * 0.8
    g = metal(H, GOLD, cav=1.6, dirt=0.6, spec=0.5)
    v = (y / Hh)[..., None]
    dark = lerp(np.array((0.330, 0.215, 0.105)), np.array((0.095, 0.062, 0.036)), sm(0.05, 1, v)) * (1 + 0.10 * grain[..., None])
    glow = np.exp(-((y - 10) / 9) ** 2)[..., None] * np.array((0.20, 0.13, 0.05)) * np.clip(1 - np.abs(x - W / 2) / 40, 0, 1)[..., None]
    save('tab', lerp(g, dark + glow, sm(3.4, 4.2, d)[..., None]), a, q=88)


def ring():
    """Medaillon-Ring (112 CSS-Pixel): gedrehter Messingreif mit Perlstab und acht Nieten; Mitte offen"""
    W = 112; x, y = grid(W, W); cx = W / 2; X, Y = x - cx, y - cx
    r = np.hypot(X, Y); ang = np.arctan2(Y, X)
    H = np.maximum.reduce([
        np.sqrt(np.clip(1 - ((r - 52.2) / 2.9) ** 2, 0, 1)) * 2.8,
        np.sqrt(np.clip(1 - ((r - 43.4) / 1.5) ** 2, 0, 1)) * 2.0,
        sm(42.5, 43.5, r) * sm(54, 53, r) * 0.7])
    beads = np.clip(np.cos(ang * 60), 0, 1) ** 0.6 * np.sqrt(np.clip(1 - ((r - 47.4) / 1.9) ** 2, 0, 1)) * 1.5
    H = np.maximum(H, beads + 0.4)
    ham = dimples(W * SS, W * SS, 420, 97)
    H = H - ham * 0.22
    a = sm(41.7, 42.3, r) * sm(55.3, 54.7, r)
    for i in range(4):
        t = i / 4 * 2 * np.pi
        h, dd = rivet(X, Y, np.cos(t) * 49.6, np.sin(t) * 49.6, 4.6)
        H = np.where(dd < 1, 2.6 + h * 3.0, H - 0.6 * np.exp(-((dd - 1.1) / 0.09) ** 2))
        a = np.maximum(a, sm(1.03, 0.97, dd))
    c = metal(H * SS * 0.9, GOLD, cav=1.8, dirt=0.82)
    sh = np.clip(np.exp(-np.clip(42 - r, 0, 99) / 3.2), 0, 1) * (r < 42.4) * 0.75
    col, al = over(np.zeros_like(c), sh, c, a)
    save('ring', col, al, q=86)


def wax_shape(W, seed, R):
    x, y = grid(W, W); X, Y = x - W / 2, y - W / 2
    r = np.hypot(X, Y); ang = np.arctan2(Y, X)
    rng = np.random.default_rng(seed)
    e = sum(rng.uniform(0.35, 1) * np.cos(k * ang + rng.uniform(0, 6.28)) / k ** 1.15 for k in range(2, 10))
    return X, Y, r, R + e * R * 0.052


def seal():
    """Siegelwachs, neutral grau (CSS färbt): unregelmäßiger Klecks, hochgedrückter Rand, eingedrücktes Feld mit Tauring"""
    W = 96
    X, Y, r, R = wax_shape(W, 5, 41)
    e = R - r
    H = 6.5 * sm(0, 7, e) ** 0.8
    H -= 3.6 * sm(30.5, 27.5, r)
    ang = np.arctan2(Y, X)
    H += 0.75 * np.clip(np.sin(ang * 34 + r * 1.2), 0, 1) * np.exp(-((r - 26.4) / 1.0) ** 2)
    H += gaussian_filter(fnoise(W * SS, W * SS, 2.2, 1, 1, 99), 3) * 0.35
    H = gaussian_filter(H * SS, 2.2)
    nx, ny, nz = normals(H, 0.9)
    l = np.clip(0.50 - ny * 0.42 - nx * 0.30, 0, 1)
    s = np.clip(nx * -0.36 + ny * -0.55 + nz * 0.75, 0, 1)
    g = 0.16 + 0.62 * l + 0.55 * s ** 38 + 0.12 * s ** 6
    depth = gaussian_filter(H, 10) - H
    g *= 1 - 0.45 * np.clip(depth / (np.abs(depth).max() * 0.6), 0, 1)
    a = sm(0, 0.8, e)
    save('seal', np.repeat(g[..., None], 3, 2), a, q=86)


def bar():
    """Balken-Fassung (neunteilig 64 × 20, Ecke 12): Messingkapsel mit Kugelenden, Mitte offen"""
    W, Hh = 64, 20
    x, y = grid(W, Hh); mx = np.minimum(x, W - x); my = np.minimum(y, Hh - y)
    cx = np.clip(mx, 10, None); rr = np.hypot(mx - cx, y - Hh / 2)
    d = 8.2 - rr
    H = np.sqrt(np.clip(1 - ((d - 1.35) / 1.35) ** 2, 0, 1)) * 1.7
    a = sm(-0.1, 0.35, d) * sm(2.75, 2.4, d)
    h, dd = rivet(mx, y, 3.4, Hh / 2, 2.6)
    H = np.where(dd < 1, 1.6 + h * 2.2, H); a = np.maximum(a, sm(1.05, 0.95, dd))
    c = metal(H * SS, GOLD, cav=1.2, dirt=0.7)
    sh = np.exp(-np.clip(d - 2.6, 0, 9) / 1.6) * (d > 2.3) * 0.6
    col, al = over(np.zeros_like(c), sh, c, a)
    save('bar', col, al, q=88)


def poly_sdf(x, y, pts):
    """vorzeichenbehafteter Abstand zu einem Vieleck (innen positiv)"""
    d = np.full(x.shape, 1e9, np.float32); inside = np.zeros(x.shape, bool)
    for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):
        ex, ey = x1 - x0, y1 - y0
        t = np.clip(((x - x0) * ex + (y - y0) * ey) / (ex * ex + ey * ey), 0, 1)
        d = np.minimum(d, np.hypot(x - x0 - t * ex, y - y0 - t * ey))
        c = (y0 <= y) != (y1 <= y)
        inside ^= c & (x < (x1 - x0) * (y - y0) / (y1 - y0 + 1e-9) + x0)
    return np.where(inside, d, -d)


def finish_cursor(name, d, H, extra=None):
    a = sm(-0.1, 0.35, d); rim = sm(-1.35, -0.75, d)
    c = metal(H * SS, GOLD, cav=1.0, dirt=0.35, spec=0.9)
    if extra is not None: c = extra(c)
    out = np.full_like(c, 0.02) * np.array((1.4, 1, 0.7))
    m = np.zeros_like(a); dy, dx = int(1.6 * SS), int(1.0 * SS); m[dy:, dx:] = a[:-dy, :-dx]  # nie np.roll: der Schatten käme am Gegenrand wieder herein
    sh = gaussian_filter(m, 1.1 * SS) * 0.6
    col, al = over(np.zeros_like(c), sh, out, rim)
    col, al = over(col, al, c, a)
    save(name, col, al, dpr=1, fmt='png')
    save(name + '@2x', col, al, dpr=2, fmt='png')


def cursors():
    """Mauszeiger: Kompassnadel (Spitze oben links), Zeigehand, Fadenkreuz"""
    W = 32; x, y = grid(W, W)
    # Kompassnadel: lange Raute von links oben, Gegenflügel und Mittelscheibe mit rotem Stein
    needle = [(1.6, 1.6), (13.6, 17.4), (21.4, 27.0), (17.2, 13.8)]
    needle = [(1.6, 1.6), (9.4, 22.6), (13.2, 14.9), (21.2, 11.8)]
    d = poly_sdf(x, y, needle)
    tail = poly_sdf(x, y, [(11.0, 13.2), (13.4, 11.0), (23.6, 21.6), (21.6, 23.6)])
    fold = (x - y) * 0.7071
    H = 1.6 * sm(0, 1.5, d) + np.clip(2.2 - np.abs(fold) * 0.62, 0, 2.2)
    H = np.where(d < 0, 1.4 * sm(0, 1.2, tail), H)
    dd = np.maximum(d, tail)
    q = np.hypot(x - 22.6, y - 22.6)
    dd = np.maximum(dd, 3.4 - q); H = np.where(q < 3.6, np.sqrt(np.clip(1 - (q / 3.6) ** 2, 0, 1)) * 2.6, H)
    def gem(c):
        g = sm(2.3, 1.7, q)[..., None]
        red = lerp(np.array((0.32, 0.02, 0.03)), np.array((0.95, 0.25, 0.18)), np.clip(0.55 - (y - 22.6) * 0.22 - (x - 22.6) * 0.16, 0, 1)[..., None])
        return lerp(c, red, g)
    finish_cursor('cursor_point', dd, H, gem)
    # Zeigehand: Zeigefinger, drei gekrümmte Finger, Daumen, Manschette
    def cap(ax, ay, bx, by, r):
        ex, ey = bx - ax, by - ay
        t = np.clip(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey), 0, 1)
        return r - np.hypot(x - ax - t * ex, y - ay - t * ey)
    parts = [cap(10.6, 4.2, 10.9, 16, 2.4), cap(15.0, 11.6, 15.0, 17, 2.25), cap(19.0, 12.6, 19.0, 18, 2.15), cap(22.6, 14.2, 22.4, 19, 1.95), cap(5.4, 15.6, 9.4, 21.4, 2.1)]
    palm = 6.6 - np.maximum(np.abs(x - 15.4) - 1.9, np.abs(y - 21.2) * 1.05)
    H = np.maximum.reduce([np.sqrt(np.clip(p, 0, None)) * 1.45 for p in parts] + [np.sqrt(np.clip(palm, 0, 4)) * 1.2])
    dd = np.maximum.reduce(parts + [palm])
    cuff = np.minimum(8.0 - np.abs(x - 15.4), 2.3 - np.abs(y - 28.3))
    H = np.where(cuff > 0, 1.2 + 1.5 * sm(0, 1, cuff), H); dd = np.maximum(dd, cuff)
    def cloth(c):
        k = sm(0.3, 0.8, cuff)[..., None]
        v = np.clip(1 - np.abs(y - 28.3) / 3, 0, 1)[..., None]
        return lerp(c, lerp(np.array((0.20, 0.02, 0.035)), np.array((0.62, 0.10, 0.09)), v), k)
    finish_cursor('cursor_hand', dd, H, cloth)
    # Fadenkreuz: Messingring mit vier Nadeln und freiem Zentrum
    X, Y = x - 16, y - 16; r = np.hypot(X, Y)
    rg = 1.25 - np.abs(r - 9.6)
    dd = rg; H = np.sqrt(np.clip(rg, 0, None)) * 1.6
    for ux, uy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        l = X * ux + Y * uy; s = np.abs(X * uy - Y * ux)
        nd = np.minimum(np.minimum(l - 3.4, 14.6 - l), 0.25 + (l - 3.4) * 0.13 - s)
        dd = np.maximum(dd, nd); H = np.where(nd > 0, np.maximum(H, 1.0 + np.clip(1.3 - s, 0, 1.3)), H)
    finish_cursor('cursor_aim', dd, H)


JOBS = {f.__name__: f for f in (oak, slate, leather, vellum, sheet, frame, slim, plates, tab, ring, seal, bar, cursors)}
if __name__ == '__main__':
    for k in (sys.argv[1:] or JOBS): JOBS[k]()
    print('gesamt %.0f KB' % (sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)) / 1024))
