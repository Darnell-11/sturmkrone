# 4.9.7b – Sturmkrone-Icons aus dem Key Art (Leviathan-Krone): `npm run icons` (bzw. `py scripts/build-icons.py [--src bild]`).
# Ersetzt den alten Logo-Generator (scripts/build-logo.mjs + pwa-assets-generator). Schreibt NUR diese neuen Dateien nach public/ (keine Alt-Datei):
#   sturmkrone_emblem.webp      256 × 256, rund maskiert, Altgold-Ring, Alpha (Hauptmenü, Pause, Trailer)  ≤ 40 KB
#   favicon_sturmkrone.png       64 × 64, rundes Medaillon (Browser-Tab)
#   apple_touch_sturmkrone.png  180 × 180, vollflächig (iOS rundet selbst)
#   pwa_sturmkrone_192.png / pwa_sturmkrone_512.png  vollflächig;  maskable_sturmkrone_512.png  Krone in der inneren Schutzzone (80 %)
import argparse, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ap = argparse.ArgumentParser()
# Quelle: das Key Art des Boot-Laders (16:9); für die veröffentlichten Icons wurde das unkomprimierte Original verwendet
ap.add_argument('--src', default=os.path.join(ROOT, 'public', 'sturmkrone_boot.webp'))
ap.add_argument('--preview', default='', help='optional: Vorschaubild aller Icons')
args = ap.parse_args()
SRC = args.src
PUB = os.path.join(ROOT, 'public')
im = Image.open(SRC).convert('RGB')
S = im.width / 1920.0

def crop1920(cx, cy, size):
    h = size / 2
    return im.crop((round((cx - h) * S), round((cy - h) * S), round((cx + h) * S), round((cy + h) * S)))

GOLD = (194, 155, 87)
GOLD_HI = (226, 196, 138)

def medallion(px, crop, ring=True):
    # 4-fach überabgetastet zeichnen, dann verkleinern (glatte Kanten)
    k = 4; N = px * k
    art = crop.resize((N, N), Image.LANCZOS)
    a = np.asarray(art).astype(np.float32)
    yy, xx = np.mgrid[0:N, 0:N]
    r = np.hypot(xx - (N - 1) / 2, yy - (N - 1) / 2) / (N / 2)
    vig = np.clip(1.0 - 0.55 * np.clip((r - 0.62) / 0.38, 0, 1) ** 1.6, 0, 1)   # Rand in Obsidian ziehen
    a = a * vig[..., None]
    rgba = np.dstack([np.clip(a, 0, 255), np.where(r <= 1.0, 255, 0)]).astype(np.uint8)
    out = Image.fromarray(rgba, 'RGBA')
    if ring:
        d = ImageDraw.Draw(out)
        w = max(k, round(N * 0.018))
        d.ellipse((w / 2, w / 2, N - 1 - w / 2, N - 1 - w / 2), outline=GOLD + (255,), width=w)
    return out.resize((px, px), Image.LANCZOS)

def save_png(img, path):
    # 256-Farben-Palette mit Streuung: photographische Icons werden 3–4× kleiner, sichtbar gleich
    q = img.quantize(256, method=Image.Quantize.FASTOCTREE if img.mode == 'RGBA' else Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
    q.save(path, optimize=True)

def save_webp_under(img, path, limit):
    for q in (88, 84, 80, 76, 72, 68, 62, 56):
        img.save(path, 'WEBP', quality=q, method=6, alpha_quality=90)
        if os.path.getsize(path) <= limit: return q
    return q

emblem = medallion(256, crop1920(960, 540, 820))
q = save_webp_under(emblem, os.path.join(PUB, 'sturmkrone_emblem.webp'), 40 * 1024)
fav = medallion(64, crop1920(960, 560, 700), ring=True)
save_png(fav, os.path.join(PUB, 'favicon_sturmkrone.png'))
full = crop1920(960, 540, 860)
save_png(full.resize((180, 180), Image.LANCZOS), os.path.join(PUB, 'apple_touch_sturmkrone.png'))
save_png(full.resize((192, 192), Image.LANCZOS), os.path.join(PUB, 'pwa_sturmkrone_192.png'))
save_png(full.resize((512, 512), Image.LANCZOS), os.path.join(PUB, 'pwa_sturmkrone_512.png'))
# maskierbar: Krone auf 78 % verkleinert, Rand mit dem Nachtmeer des Bildes gefüllt (weich gestreckt)
bg = crop1920(960, 540, 1080).resize((512, 512), Image.LANCZOS).filter(ImageFilter.GaussianBlur(18))
inner = crop1920(960, 540, 860).resize((400, 400), Image.LANCZOS)
m = Image.new('L', (400, 400), 0); ImageDraw.Draw(m).ellipse((0, 0, 399, 399), fill=255); m = m.filter(ImageFilter.GaussianBlur(10))
bg.paste(inner, (56, 56), m)
save_png(bg, os.path.join(PUB, 'maskable_sturmkrone_512.png'))
for n in ('sturmkrone_emblem.webp', 'favicon_sturmkrone.png', 'apple_touch_sturmkrone.png', 'pwa_sturmkrone_192.png', 'pwa_sturmkrone_512.png', 'maskable_sturmkrone_512.png'):
    p = os.path.join(PUB, n); print(f'{n:30s} {Image.open(p).size} {os.path.getsize(p) / 1024:6.1f} KB')
print('Emblem-Qualität', q)
if args.preview:
    pv = Image.new('RGB', (900, 300), (11, 14, 18))
    pv.paste(emblem, (20, 22), emblem)
    pv.paste(fav.resize((128, 128), Image.NEAREST), (300, 86), fav.resize((128, 128), Image.NEAREST))
    pv.paste(fav, (450, 118), fav)
    pv.paste(Image.open(os.path.join(PUB, 'apple_touch_sturmkrone.png')), (540, 60))
    mk = Image.open(os.path.join(PUB, 'maskable_sturmkrone_512.png')).resize((180, 180), Image.LANCZOS)
    cm = Image.new('L', (180, 180), 0); ImageDraw.Draw(cm).ellipse((0, 0, 179, 179), fill=255)
    pv.paste(mk, (740, 60), cm)
    pv.save(args.preview)
