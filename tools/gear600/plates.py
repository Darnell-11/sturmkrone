"""Hafenbilder der Editor-Bühne: drei Aufnahmen aus dem Spiel (Abend, Tag, Nacht; 2:1, senkrechter Öffnungswinkel 52°) zurück in lineares Licht
rechnen, mit einer runden Blende unscharf zeichnen (helle Lichter werden zu Scheiben, nicht zu Flecken) und als vierte Wurzel verlustfrei ablegen
(verlustbehaftetes WebP zeigte in den glatten Flächen Blöcke, die gewöhnliche Wurzel im Dunkeln Stufen).
Dieselben Zahlen stehen in `PLATE` (src/world/editorStage.ts). Aufruf: py tools/gear600/plates.py <ordner> <standort>  (hafen_abend_<standort>.jpg, …_tag_…, …_nacht_…)
"""
import sys
import numpy as np
from PIL import Image
from scipy.signal import fftconvolve

SCALE = 6.0
OUT = 'public/assets/gear600/stage/'
# [Quelle, Blenden-Halbmesser bei 2048 Breite, Helligkeit, Anhebung der Lichter]
JOBS = {'sonne': ('abend', 8, 1.0, 5.0), 'tag': ('tag', 7, 1.0, 2.0), 'laterne': ('nacht', 10, 1.35, 7.0)}
IN = np.array([[0.59719, 0.35458, 0.04823], [0.07600, 0.90834, 0.01566], [0.02840, 0.13383, 0.83777]])
ODT = np.array([[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]])


def linear(im):
    """Bild (sRGB, ACES-Kurve) → Licht vor der Kurve"""
    c = im / 255.0
    y = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4) @ np.linalg.inv(ODT).T
    y = np.clip(y, 0, 0.985)
    a, b, k = 1 - 0.983729 * y, 0.0245786 - 0.432951 * y, -0.000090537 - 0.238081 * y
    v = (-b + np.sqrt(np.maximum(b * b - 4 * a * k, 0))) / (2 * a)
    return np.clip(v @ np.linalg.inv(IN).T, 0, None) * 0.6


def lens(x, r):
    n = int(np.ceil(r)) + 1
    g = np.mgrid[-n:n + 1, -n:n + 1]
    d = np.hypot(*g)
    k = np.clip(r + 0.5 - d, 0, 1) * (0.86 + 0.14 * (d / r) ** 2)  # leicht hellerer Rand wie bei echten Linsen
    k /= k.sum()
    p = np.pad(x, ((n, n), (n, n), (0, 0)), 'reflect')
    return np.stack([fftconvolve(p[..., c], k, 'same')[n:-n, n:-n] for c in range(3)], -1)


src = sys.argv[1].rstrip('/\\') + '/'
rng = np.random.default_rng(600)
for name, (shot, r, gain, boost) in JOBS.items():
    im = Image.open(f'{src}hafen_{shot}_{sys.argv[2]}.jpg').convert('RGB')
    w, h = im.size
    if abs(w / h - 2) > 0.02:
        raise SystemExit(f'{shot}: Aufnahme muss 2:1 sein, ist {w}x{h}')
    x = linear(np.asarray(im.resize((2048, 1024), Image.LANCZOS), np.float64)) * gain
    L = x @ np.array([0.2126, 0.7152, 0.0722])
    hot = np.clip((L - 1.1) / 1.6, 0, 1)[..., None]
    x = np.clip(lens(x * (1 + hot * (boost - 1)), r), 0, SCALE)
    q = np.asarray([np.asarray(Image.fromarray(x[..., c].astype(np.float32), 'F').resize((768, 384), Image.LANCZOS)) for c in range(3)]).transpose(1, 2, 0)
    e = np.clip(q / SCALE, 0, 1) ** 0.25 * 255 + rng.random(q.shape) - 0.5
    Image.fromarray(np.clip(np.round(e), 0, 255).astype(np.uint8)).save(f'{OUT}plate_{name}.webp', lossless=True, quality=100, method=6)
    print(name, 'Licht', np.percentile(q, [1, 50, 99, 100]).round(3))
