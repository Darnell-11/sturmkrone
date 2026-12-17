# 4.9.8c-2: Trim-Sheet der Gold-Master-Schiffe (ein Blatt 4096², drei Karten: Albedo, Normal (OpenGL), ORM = AO/Rauheit/Metall).
#   py tools/blender/make_trim_sheet.py            → tools/blender/textures/gm_trim/gm_trim_{albedo,normal,orm}.png + gm_trim_strips.json
# Waagerechte Streifen, die in U nahtlos kacheln (V bleibt im Streifen). Holz/Metall aus den CC0-Sätzen in textures/ship_pbr (Poly Haven,
# siehe LICENSES.md), Schnitzwerk, Füllungen, Teppich, Tau prozedural. Alle Streifen sind helle, fast neutrale Grundtöne: die Farbe kommt
# im Spiel aus der Eckpunktfarbe (Anstrich je Schiffs-Aussehen, AO/Schmutz/Bleiche aus dem Bake).
import json, os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'textures', 'ship_pbr')
OUT = os.path.join(HERE, 'textures', 'gm_trim')
os.makedirs(OUT, exist_ok=True)
S = 4096

def load(name, kind, mode='RGB'):
    return np.asarray(Image.open(os.path.join(SRC, f'{name}_{kind}_2k.jpg')).convert(mode), dtype=np.float32) / 255.0

def srgb_to_lin(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def lin_to_srgb(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)

def neutral(rgb, target, keep=0.3, warm=(1.04, 1.0, 0.94)):
    """Helligkeit auf `target` (sRGB-Mittel), Sättigung auf `keep` reduziert, leicht warm"""
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    g = lum[..., None] * np.array(warm, np.float32)
    o = g + (rgb - lum[..., None]) * keep
    o = o * (target / max(1e-4, o.mean()))
    return np.clip(o, 0, 1)

def tile_u(a, width=S):
    reps = int(np.ceil(width / a.shape[1]))
    return np.concatenate([a] * reps, axis=1)[:, :width]

def blur(h, r):
    """Kastenfilter (zweimal) mit Umlauf in U, Rand in V"""
    if r < 1: return h
    k = 2 * r + 1
    for _ in range(2):
        c = np.cumsum(np.concatenate([h[:, -r - 1:], h, h[:, :r]], axis=1), axis=1)
        h = (c[:, k:] - c[:, :-k]) / k
        p = np.pad(h, ((r + 1, r), (0, 0)), mode='edge')
        c = np.cumsum(p, axis=0)
        h = (c[k:, :] - c[:-k, :]) / k
    return h

def normal_from_height(h, s):
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5
    gy = (np.pad(h, ((0, 1), (0, 0)), mode='edge')[1:] - np.pad(h, ((1, 0), (0, 0)), mode='edge')[:-1]) * 0.5
    n = np.stack([-gx * s, gy * s, np.ones_like(h)], axis=-1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)

def blend_normals(a, b):
    """Reoriented-Normal-Blending light: Detail b auf Grundnormale a"""
    n = np.stack([a[..., 0] + b[..., 0], a[..., 1] + b[..., 1], a[..., 2] * b[..., 2]], axis=-1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)

def dec_normal(img): n = img * 2 - 1; return n / np.linalg.norm(n, axis=-1, keepdims=True)

alb = np.zeros((S, S, 3), np.float32); nor = np.zeros((S, S, 3), np.float32); nor[..., 2] = 1
orm = np.zeros((S, S, 3), np.float32); orm[..., 0] = 1; orm[..., 1] = 0.8
strips = {}
y = 0
PAD = 26

def put(name, a, n, o, meta):
    """Streifen ab Zeile y einsetzen, Rand (PAD) mit den Randzeilen füllen (Mipmaps bluten in gleiche Farbe)"""
    global y
    h = a.shape[0]
    alb[y:y + h] = a; nor[y:y + h] = n; orm[y:y + h] = o
    top, bot = max(0, y - PAD // 2), min(S, y + h + PAD // 2)
    alb[top:y] = a[0]; nor[top:y] = n[0]; orm[top:y] = o[0]
    alb[y + h:bot] = a[-1]; nor[y + h:bot] = n[-1]; orm[y + h:bot] = o[-1]
    # Blender-UV: v = 1 − Zeile / S (v0 unten, v1 oben)
    strips[name] = dict(v0=round(1 - (y + h) / S, 6), v1=round(1 - y / S, 6), px=h, **meta)
    y += h + PAD

# ---------------- DECK: verwitterte Planken (weathered_planks), Bretter quer gedreht, 4 Planken ----------------
d_a, d_n, d_r = load('wood_deck_planks', 'albedo'), load('wood_deck_planks', 'normal_gl'), load('wood_deck_planks', 'arm')
P = 2048 / 9.0                                   # Plankenbreite der Quelle (9 Planken je Kachel)
x0 = int(round(124 + 0 * P)); x1 = int(round(124 + 4 * P))
def deck_rot(img): return np.rot90(img[:, x0:x1], k=1)       # Spalten (senkrechte Planken) → Zeilen (waagerecht)
a = tile_u(neutral(deck_rot(d_a), 0.47, keep=0.55, warm=(1.05, 1.0, 0.93)))
n0 = dec_normal(deck_rot(d_n)); n0 = np.stack([-n0[..., 1], n0[..., 0], n0[..., 2]], axis=-1)   # Drehung der Vektoren (90° gegen den Uhrzeigersinn)
n = tile_u(n0)
r = deck_rot(d_r); o = tile_u(np.stack([0.35 + 0.65 * r[..., 0], np.clip(0.72 + 0.32 * r[..., 1], 0, 1), np.zeros_like(r[..., 0])], axis=-1))
put('deck', a, n, o, dict(planks=4, plankW=0.2, ppm=round(P / 0.2, 2), uLen=round(S / (P / 0.2), 4)))

# ---------------- HULL: Außenhaut (dark_wooden_planks), hell neutralisiert, 3 Planken ----------------
h_a, h_n, h_r = load('wood_hull_tarred', 'albedo'), load('wood_hull_tarred', 'normal_gl'), load('wood_hull_tarred', 'arm')
r0 = int(round(329)); r1 = int(round(329 + 3 * P))
a = tile_u(neutral(h_a[r0:r1], 0.5, keep=0.25))
n = tile_u(dec_normal(h_n[r0:r1]))
rr = h_r[r0:r1]; o = tile_u(np.stack([0.4 + 0.6 * rr[..., 0], np.clip(0.7 + 0.3 * rr[..., 1], 0, 1), np.zeros_like(rr[..., 0])], axis=-1))
put('hull', a, n, o, dict(planks=3, plankW=0.25, ppm=round(P / 0.25, 2), uLen=round(S / (P / 0.25), 4)))

# ---------------- IRON: Bleche (metal_plate_02): Beschläge, Kupferhaut, Gold ----------------
m_a, m_n, m_r = load('metal_iron_brass', 'albedo'), load('metal_iron_brass', 'normal_gl'), load('metal_iron_brass', 'arm')
band = slice(512, 1024)
a = tile_u(neutral(m_a[band], 0.52, keep=0.15, warm=(1.0, 1.0, 1.0)))
n = tile_u(dec_normal(m_n[band]))
rr = m_r[band]; o = tile_u(np.stack([0.5 + 0.5 * rr[..., 0], np.clip(0.38 + 0.5 * rr[..., 1], 0, 1), np.ones_like(rr[..., 0])], axis=-1))
put('iron', a, n, o, dict(ppm=1024, uLen=4.0))

# ---------------- ROPE: Tauwerk, drei Kardeele (prozedural über hessian) ----------------
f_a = load('fabric_sail_rope', 'albedo')
H = 192
u = np.arange(S)[None, :].astype(np.float32); v = np.arange(H)[:, None].astype(np.float32)
ph = (u / 64.0 + v / H * 3.0) % 1.0
hgt = np.sin(np.pi * ph) ** 0.6
fib = neutral(tile_u(f_a[0:H]), 0.6, keep=0.4)
a = fib * (0.55 + 0.45 * hgt[..., None])
a = a * (0.62 / a.mean())
n = normal_from_height(hgt * 6.0, 1.0)
o = np.stack([0.55 + 0.45 * hgt, np.full_like(hgt, 0.92), np.zeros_like(hgt)], axis=-1)
put('rope', np.clip(a, 0, 1), n, o, dict(ppm=1280, uLen=3.2))

# ---------------- CARVE: Schnitzwerk (Akanthus-Ranken, Perlstäbe oben und unten) ----------------
H = 512
uu = (np.arange(S)[None, :] % 256).astype(np.float32); vv = np.arange(H)[:, None].astype(np.float32) * np.ones((1, S), np.float32)
uu = uu * np.ones((H, 1), np.float32)
hgt = np.zeros((H, S), np.float32)
# Perlstäbe
for yc in (40.0, H - 40.0):
    d = np.abs(vv - yc)
    bead = np.clip(1 - (d / 22.0) ** 2, 0, 1) ** 0.5 * (0.75 + 0.25 * np.cos(2 * np.pi * uu / 32.0))
    hgt = np.maximum(hgt, bead * 0.8)
# Ranken: zwei Spiralen je Zelle, durch einen S-Stiel verbunden
for (cx, cy, sgn) in ((70.0, 200.0, 1.0), (186.0, 312.0, -1.0)):
    dx, dy = uu - cx, vv - cy
    rad = np.sqrt(dx * dx + dy * dy); th = np.arctan2(dy, dx) * sgn
    groove = 0.5 + 0.5 * np.cos(2 * np.pi * (rad / 26.0 - th / (2 * np.pi)))
    env = np.clip(1 - rad / 96.0, 0, 1) ** 0.4
    hgt = np.maximum(hgt, groove * env * 0.95)
stem = np.abs(vv - (256.0 + 56.0 * np.sin(2 * np.pi * uu / 256.0 + 1.2)))
hgt = np.maximum(hgt, np.clip(1 - stem / 18.0, 0, 1) ** 0.6 * 0.7)
hgt = np.where((vv > 70) & (vv < H - 70), hgt, np.maximum(hgt, 0.15))
hgt = blur(hgt, 2)
grain = neutral(tile_u(h_a[1100:1100 + H]), 0.5, keep=0.2)
cav = np.clip(1 - 2.6 * np.maximum(0, blur(hgt, 14) - hgt), 0.35, 1)
a = grain * (0.6 + 0.4 * hgt[..., None]) * cav[..., None]
a = a * (0.5 / a.mean())
n = normal_from_height(hgt * 9.0, 1.0)
o = np.stack([cav, np.clip(0.62 - 0.12 * hgt, 0, 1), np.zeros_like(hgt)], axis=-1)
put('carve', np.clip(a, 0, 1), n, o, dict(ppm=1024, uLen=4.0))

# ---------------- PANEL: Wandfüllungen der Kajüte (Rahmen, Fase, erhabenes Feld) ----------------
H = 512
uu = (np.arange(S)[None, :] % 512).astype(np.float32) * np.ones((H, 1), np.float32)
vv = np.arange(H)[:, None].astype(np.float32) * np.ones((1, S), np.float32)
ex = np.minimum(uu - 52, 460 - uu); ey = np.minimum(vv - 52, 460 - vv)
e = np.minimum(ex, ey)
hgt = np.where(e < 0, 0.55, np.where(e < 10, 0.25, np.where(e < 46, 0.25 + 0.75 * (e - 10) / 36.0, 1.0)))
hgt = blur(hgt.astype(np.float32), 2)
grain = neutral(tile_u(h_a[300:300 + H]), 0.52, keep=0.3)
cav = np.clip(1 - 3.0 * np.maximum(0, blur(hgt, 10) - hgt), 0.45, 1)
a = grain * cav[..., None] * (0.9 + 0.1 * hgt[..., None])
a = a * (0.55 / a.mean())
n = normal_from_height(hgt * 7.0, 1.0)
o = np.stack([cav, np.full_like(hgt, 0.5), np.zeros_like(hgt)], axis=-1)
put('panel', np.clip(a, 0, 1), n, o, dict(ppm=512, uLen=8.0))

# ---------------- CARPET: Orientteppich (Bordüren, Medaillons), eigene Farben ----------------
H = 320
uu = np.arange(S)[None, :].astype(np.float32) * np.ones((H, 1), np.float32)
vv = np.arange(H)[:, None].astype(np.float32) * np.ones((1, S), np.float32)
red, blue, gold, cream = np.array([0.45, 0.07, 0.06]), np.array([0.07, 0.11, 0.25]), np.array([0.72, 0.52, 0.2]), np.array([0.78, 0.7, 0.55])
cu = (uu % 256) - 128; cvv = vv - H / 2
med = np.abs(cu) / 110 + np.abs(cvv) / 100
a = np.zeros((H, S, 3), np.float32) + red
a = np.where((med < 1.0)[..., None], blue, a)
a = np.where((np.abs(med - 0.62) < 0.07)[..., None], gold, a)
a = np.where((med < 0.28)[..., None], red * 1.2, a)
border = (vv < 46) | (vv > H - 46)
a = np.where(border[..., None], blue, a)
stripe = (np.abs(vv - 46) < 6) | (np.abs(vv - (H - 46)) < 6)
a = np.where(stripe[..., None], gold, a)
zig = border & (np.abs(((uu + vv * 1.0) % 40) - 20) < 4)
a = np.where(zig[..., None], cream, a)
fib = tile_u(f_a[400:400 + H]).mean(axis=-1, keepdims=True)
a = a * (0.75 + 0.5 * (fib - fib.mean()))
hgt = blur(fib[..., 0], 1)
n = normal_from_height(hgt * 3.0, 1.0)
o = np.stack([np.full_like(hgt, 0.95), np.full_like(hgt, 0.97), np.zeros_like(hgt)], axis=-1)
put('carpet', np.clip(a, 0, 1), n, o, dict(ppm=640, uLen=6.4))

# ---------------- PLAIN: glattes Holz (Balken, Spanten, Handläufe), Maserung ohne Fugen ----------------
H = 192
band = h_a[329 + 18: 329 + 18 + H]
a = tile_u(neutral(band, 0.5, keep=0.25))
n = tile_u(dec_normal(h_n[329 + 18: 329 + 18 + H]))
rr = h_r[329 + 18: 329 + 18 + H]; o = tile_u(np.stack([0.6 + 0.4 * rr[..., 0], np.clip(0.66 + 0.3 * rr[..., 1], 0, 1), np.zeros_like(rr[..., 0])], axis=-1))
put('plain', a, n, o, dict(ppm=910, uLen=4.5))

assert y - PAD <= S, f'Streifen passen nicht: {y}'
# Rest unten (bis 4096) mit der letzten Zeile füllen: Mipmaps und der V-Umlauf bluten nie in Schwarz
last = y - PAD
alb[last:] = alb[last - 1]; nor[last:] = nor[last - 1]; orm[last:] = orm[last - 1]
Image.fromarray((lin_to_srgb(srgb_to_lin(alb)) * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, 'gm_trim_albedo.png'))
Image.fromarray(((nor * 0.5 + 0.5) * 255 + 0.5).clip(0, 255).astype(np.uint8)).save(os.path.join(OUT, 'gm_trim_normal.png'))
Image.fromarray((orm * 255 + 0.5).clip(0, 255).astype(np.uint8)).save(os.path.join(OUT, 'gm_trim_orm.png'))
with open(os.path.join(HERE, 'gm_trim_strips.json'), 'w', encoding='utf-8') as f:
    json.dump(dict(size=S, pad=PAD, strips=strips), f, indent=1)
# Vorschau (1024) für die QA
prev = Image.open(os.path.join(OUT, 'gm_trim_albedo.png')).resize((1024, 1024))
os.makedirs(os.path.join(HERE, '..', '..', 'qa_tmp', '498c2_fregatte'), exist_ok=True)
prev.save(os.path.join(HERE, '..', '..', 'qa_tmp', '498c2_fregatte', 'trim_preview.jpg'), quality=88)
print('== Trim-Sheet', S, 'px, Streifen:', {k: (v['v0'], v['v1']) for k, v in strips.items()}, 'belegt bis Zeile', y - PAD)
