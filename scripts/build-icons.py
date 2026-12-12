# Sturmkrone-Logo und Icons aus der freigestellten Krone: `npm run icons` (bzw. `py scripts/build-icons.py [--crown bild] [--out ordner] [--preview bild]`).
# 4.9.7b:       ersetzte den alten Logo-Generator (scripts/build-logo.mjs + pwa-assets-generator).
# 4.9.7b-Logo:  die Quelle ist jetzt die freigestellte Krone (PNG mit echtem Alpha-Kanal, 2048 × 2048). Aus ihr entstehen
#   sturmkrone_crown.webp          transparentes Logo, auf die Silhouette zugeschnitten, ≤ 65 KB (Hauptmenü, Pause, Trailer-Startbild)
#   favicon_sturmkrone.png         64 × 64, transparent (Browser-Tab)
#   apple_touch_sturmkrone.png     180 × 180, transparent (iOS legt es selbst auf Schwarz)
#   pwa_sturmkrone_192.png / pwa_sturmkrone_512.png   transparent
#   maskable_sturmkrone_512.png    Obsidian-Grund, Krone in der inneren Schutzzone (80 %); maskierbare Symbole müssen deckend sein
# 4.9.7b-Lockup: zusätzlich das breite Titel-Lockup (Krone + Schriftzug, nur Hauptmenü) aus `public/sturmkrone_lockup_raw.png`
#   sturmkrone_lockup.webp         transparent, eng zugeschnitten, ≤ 75 KB (`--lockup bild`)
# Jede Quelle wird nur verarbeitet, wenn ihre Rohdatei existiert (die Rohdateien liegen nach dem Lauf nicht mehr in public/).
# Vorher wird der Rand entsäumt: Staub im Alpha-Kanal (< 14) fällt weg, helle Ränder (Rest des alten Hintergrunds) werden auf die Farbe des
# Inneren gedeckelt, damit auf dunklem Grund nirgends ein weißer Saum steht. Schreibt NUR diese Dateien nach public/ (keine der 655 geschützten
# Alt-Dateien). Die Rohdatei (`public/sturmkrone_crown_raw.png`) gehört nicht ins Paket: nach dem Lauf aus public/ entfernen.
import argparse, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ap = argparse.ArgumentParser()
ap.add_argument('--crown', default=os.path.join(ROOT, 'public', 'sturmkrone_crown_raw.png'))
ap.add_argument('--lockup', default=os.path.join(ROOT, 'public', 'sturmkrone_lockup_raw.png'))
ap.add_argument('--out', default=os.path.join(ROOT, 'public'), help='Zielordner (Standard: public/)')
ap.add_argument('--preview', default='', help='optional: Vorschaubild aller Dateien auf dunklem Grund')
args = ap.parse_args()
PUB = args.out
os.makedirs(PUB, exist_ok=True)

OBSIDIAN = (11, 14, 18)
LIMIT = 65 * 1024
LOCKUP_LIMIT = 75 * 1024
DUST = 14          # Alpha unter diesem Wert ist Staub (Dunst unter der Krone, Rauschen an den Rändern)

def blur(a, r):
    return np.asarray(Image.fromarray(a).filter(ImageFilter.GaussianBlur(r)))

def defringe(rgb, a):
    """Farbe des Inneren in den Rand fortsetzen und helle Ränder darauf deckeln (rgb: float32 H×W×3, a: float32 0..1)."""
    core = (a >= 0.98).astype(np.uint8) * 255
    core = np.asarray(Image.fromarray(core).filter(ImageFilter.MinFilter(5)))
    coref = core.astype(np.float32) / 255.0
    fill = np.zeros_like(rgb); done = np.zeros(a.shape, bool)
    chans = [np.clip(rgb[..., c] * coref, 0, 255).astype(np.uint8) for c in range(3)]
    for r in (2.5, 6, 14, 32, 80):
        den = blur(core, r).astype(np.float32) / 255.0
        ok = (den > 0.02) & ~done
        for c in range(3):
            fill[..., c][ok] = (blur(chans[c], r).astype(np.float32)[ok] / 255.0 / den[ok] * 255.0).clip(0, 255)
        done |= ok
    edge = a < 0.98
    out = rgb.copy()
    # Randpixel: nie heller als die Farbe des Inneren in der Nähe (+ kleiner Spielraum für echte Lichter)
    out[edge] = np.minimum(rgb[edge], fill[edge] + 10.0)
    return out

def load_clean(path):
    im = Image.open(path).convert('RGBA')
    arr = np.asarray(im).astype(np.float32)
    a = arr[..., 3]
    a = np.where(a < DUST, 0.0, a)
    rgb = defringe(arr[..., :3], a / 255.0)
    rgb[a == 0] = 0.0
    # halbdurchsichtige Kantenpixel nie fast weiß (Spitzlichter an Eiskristallen wirken dort auf dunklem Grund wie ein Saum): auf 185 deckeln (Luft für den WebP-Codec)
    soft = (a > 0) & (a < 200)
    rgb[soft] = np.minimum(rgb[soft], 185.0)
    out = np.dstack([rgb, a]).clip(0, 255).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')

def crop_to_silhouette(im, pad=4, thr=24):
    box = Image.fromarray(np.asarray(im.getchannel('A'))).point(lambda v: 255 if v >= thr else 0).getbbox()
    x0, y0, x1, y1 = box
    return im.crop((max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)))

def fit(im, w, h, pad=0, sharpen=True):
    """Krone verhältnistreu in eine Fläche w × h (transparent) setzen, mit Rand pad."""
    k = min((w - 2 * pad) / im.width, (h - 2 * pad) / im.height)
    nw, nh = max(1, round(im.width * k)), max(1, round(im.height * k))
    t = im.resize((nw, nh), Image.LANCZOS)
    if sharpen and w <= 256:
        rgb = t.convert('RGB').filter(ImageFilter.UnsharpMask(radius=max(0.6, w / 200), percent=60, threshold=1))
        t = Image.merge('RGBA', (*rgb.split(), t.getchannel('A')))
    canvas = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    canvas.alpha_composite(t, ((w - nw) // 2, (h - nh) // 2))
    return canvas

def save_png(img, path):
    img.save(path, optimize=True)
    # Paletten-Fassung nur, wenn sie deutlich kleiner bleibt (transparente Fotosymbole sind groß)
    q = img.quantize(256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG) if img.mode == 'RGBA' else img.quantize(256, dither=Image.Dither.FLOYDSTEINBERG)
    tmp = path + '.q.png'; q.save(tmp, optimize=True)
    if os.path.getsize(tmp) < 0.55 * os.path.getsize(path): os.replace(tmp, path)
    else: os.remove(tmp)

def save_webp_under(img, path, limit, widths=(704, 640, 576, 512), soft_cap=0):
    """Größte Breite und beste Güte, die unter die Grenze passen. Das feine Korn der Vorlage frisst sonst die Bits: ein hauchfeines Weichzeichnen
    der Farbe (0,45 px, nur RGB – die Silhouette bleibt scharf) spart rund 12 KB bei gleichem Eindruck; der Alpha-Kanal läuft mit Güte 60."""
    for w in widths:
        t = img.resize((w, round(img.height * w / img.width)), Image.LANCZOS)
        rgb = t.convert('RGB').filter(ImageFilter.GaussianBlur(0.45))
        if soft_cap:  # Weichzeichnen und Verkleinern tragen helle Nachbarn in den Rand: halbdurchsichtige Pixel danach erneut deckeln
            ra = np.asarray(rgb).astype(np.float32); aa = np.asarray(t.getchannel('A'))
            m = (aa > 0) & (aa < 210); ra[m] = np.minimum(ra[m], soft_cap)
            rgb = Image.fromarray(ra.clip(0, 255).astype(np.uint8), 'RGB')
        t = Image.merge('RGBA', (*rgb.split(), t.getchannel('A')))
        for q in (76, 72, 68, 64):
            t.save(path, 'WEBP', quality=q, method=6, alpha_quality=60)
            if os.path.getsize(path) <= limit: return t, q
    return t, q

if os.path.exists(args.lockup):
    lock = crop_to_silhouette(load_clean(args.lockup))
    lk, lq = save_webp_under(lock, os.path.join(PUB, 'sturmkrone_lockup.webp'), LOCKUP_LIMIT, widths=(960, 900, 840, 800, 760, 720), soft_cap=170.0)
    print(f"{'sturmkrone_lockup.webp':30s} {lk.size} {os.path.getsize(os.path.join(PUB, 'sturmkrone_lockup.webp')) / 1024:6.1f} KB  Qualität {lq}")

logo = None
if os.path.exists(args.crown):
    crown = crop_to_silhouette(load_clean(args.crown))
    logo, q = save_webp_under(crown, os.path.join(PUB, 'sturmkrone_crown.webp'), LIMIT)
    save_png(fit(crown, 64, 64, pad=1), os.path.join(PUB, 'favicon_sturmkrone.png'))
    save_png(fit(crown, 180, 180, pad=10), os.path.join(PUB, 'apple_touch_sturmkrone.png'))
    save_png(fit(crown, 192, 192, pad=10), os.path.join(PUB, 'pwa_sturmkrone_192.png'))
    save_png(fit(crown, 512, 512, pad=26), os.path.join(PUB, 'pwa_sturmkrone_512.png'))
    # maskierbar: deckender Obsidian-Grund, die Krone so klein, dass ihre Ecken im Kreis der Schutzzone (80 %) bleiben
    mk = Image.new('RGBA', (512, 512), OBSIDIAN + (255,))
    mk.alpha_composite(fit(crown, 512, 512, pad=96), (0, 0))
    save_png(mk.convert('RGB'), os.path.join(PUB, 'maskable_sturmkrone_512.png'))
    for n in ('sturmkrone_crown.webp', 'favicon_sturmkrone.png', 'apple_touch_sturmkrone.png', 'pwa_sturmkrone_192.png', 'pwa_sturmkrone_512.png', 'maskable_sturmkrone_512.png'):
        p = os.path.join(PUB, n); print(f'{n:30s} {Image.open(p).size} {os.path.getsize(p) / 1024:6.1f} KB')
    print('Logo', logo.size, 'Qualität', q)

if args.preview and logo is not None:
    pv = Image.new('RGBA', (1180, 560), OBSIDIAN + (255,))
    big = logo.resize((480, round(480 * logo.height / logo.width)), Image.LANCZOS); pv.alpha_composite(big, (20, 20))
    x = 520
    for s_ in (240, 160, 96):
        t = logo.resize((s_, round(s_ * logo.height / logo.width)), Image.LANCZOS); pv.alpha_composite(t, (x, 20)); x += s_ + 24
    x = 520
    for fn in ('favicon_sturmkrone.png', 'apple_touch_sturmkrone.png', 'pwa_sturmkrone_192.png'):
        t = Image.open(os.path.join(PUB, fn)).convert('RGBA'); pv.alpha_composite(t, (x, 330)); x += t.width + 20
    mkp = Image.open(os.path.join(PUB, 'maskable_sturmkrone_512.png')).convert('RGBA').resize((200, 200), Image.LANCZOS)
    cm = Image.new('L', (200, 200), 0); ImageDraw.Draw(cm).ellipse((0, 0, 199, 199), fill=255)
    pv.paste(mkp, (940, 330), cm)
    pv.convert('RGB').save(args.preview)
