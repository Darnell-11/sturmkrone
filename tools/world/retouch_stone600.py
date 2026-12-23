"""Update 6.0: Bruchstein ohne Wiederkehr-Marken.

Der CC0-Satz `castle_wall_slates` (polyhaven.com) enthält einen fast weißen Quader und einige orange-rote Steine. Auf großen Mauern stand dadurch
alle 2,5 m derselbe helle Fleck. Dieses Skript gleicht genau diese Steine an ihre Nachbarn an (Körnung bleibt) und nimmt grobe Helligkeitswolken
heraus; das Mittel des Bildes bleibt gleich, damit `gain` aus `sets.json` weiter stimmt. Das Original bleibt unverändert.
Aufruf: py tools/world/retouch_stone600.py
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'public/assets/world/harbor_496d/tex/stein_c.webp'
OUT = ROOT / 'public/assets/world/islands_600/bruchstein_c.webp'

im = np.asarray(Image.open(SRC).convert('RGB')).astype(np.float32) / 255.0
lin = np.where(im <= 0.04045, im / 12.92, ((im + 0.055) / 1.055) ** 2.4)
lum = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)
mean0 = lin.reshape(-1, 3).mean(0)
W = lum.shape[0]


def stone_mask(x0, y0, x1, y1, test):
    """Ein Stein im Rahmen (Bildpunkte bei 2048): größtes zusammenhängendes Stück, Löcher gefüllt, weicher Rand"""
    box = np.zeros(lum.shape, bool)
    box[y0:y1, x0:x1] = True
    m = nd.binary_closing(nd.gaussian_filter(test.astype(np.float32), 5) > 0.5, iterations=6) & box
    lab, n = nd.label(m)
    if not n:
        raise SystemExit('Stein nicht gefunden')
    m = nd.binary_fill_holes(lab == 1 + np.argmax(nd.sum(m, lab, range(1, n + 1))))
    return np.clip(nd.gaussian_filter(nd.binary_dilation(m, iterations=3).astype(np.float32), 3.0), 0, 1)


def match(mask, target, contrast=1.25, tint=None):
    """Steinfarbe auf `target` (lineare Helligkeit) ziehen, Körnung behalten und leicht verstärken"""
    global lin
    core = mask > 0.8
    y = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    grain = (np.clip(y / y[core].mean(), 0, 1.7) ** contrast)[..., None]
    base = np.array(tint if tint is not None else [1.0, 0.97, 0.9], np.float32)
    base = base / (base @ np.array([0.2126, 0.7152, 0.0722])) * target
    lin = lin * (1 - mask[..., None]) + np.clip(grain * base, 0, 1) * mask[..., None]


# Zielhelligkeit: Mittel der dunkleren Steinflächen (ohne Mörtel)
stones = lum[lum < np.percentile(lum, 62)]
ziel = float(stones.mean())
hell = lum > 0.5
m1 = stone_mask(240, 850, 520, 1130, hell)
match(m1, ziel * 1.75, 1.35, [1.0, 0.92, 0.79])
# orange und rosa Steine: Farbton zum Nachbargrau ziehen, helle Stellen absenken (weiche Maske über Farbabstand, keine harten Ränder)
lum = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)
k = nd.gaussian_filter(lin[..., 0] / np.maximum(lin[..., 2], 1e-3), 7, mode='wrap')
warm = np.clip((k - 1.5) / 0.3, 0, 1) * np.clip((nd.gaussian_filter(lum, 7, mode='wrap') - 0.2) / 0.12, 0, 1)
grau = np.array([1.0, 0.92, 0.79], np.float32)
grau = grau / (grau @ np.array([0.2126, 0.7152, 0.0722]))
lin = lin * (1 - 0.85 * warm[..., None]) + (lum * (1 - 0.5 * warm))[..., None] * grau * 0.85 * warm[..., None]

# grobe Helligkeitswolken (größer als etwa drei Steine) zu 70 % ausgleichen; nahtlos gerechnet
lum = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)
low = nd.gaussian_filter(lum, W * 0.085, mode='wrap')
lin = lin * (1 + 0.7 * (lum.mean() / low - 1))[..., None]
lin *= (mean0 / lin.reshape(-1, 3).mean(0))[None, None]
lin = np.clip(lin, 0, 1)
srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)
OUT.parent.mkdir(parents=True, exist_ok=True)
Image.fromarray((srgb * 255 + 0.5).astype(np.uint8)).save(OUT, quality=86, method=6)
print(OUT.name, OUT.stat().st_size, 'Mittel vorher/nachher', mean0, lin.reshape(-1, 3).mean(0))
