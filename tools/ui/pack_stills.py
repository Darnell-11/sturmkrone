# Update 6.0 · Rohbilder (PNG, 512 × 512, durchsichtig) aus render_ware_art.py und render_wear_art.py zu Gegenstandsbildern: Rand knapp beschneiden, Belichtung und
# örtlicher Kontrast wie build_item_art.py, weicher Bodenschatten, WebP. Aufruf: py tools/ui/pack_stills.py <roh> <ziel> <kantenlänge> [güte] [name …]
import glob, os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as blur

SRC, DST, SIZE = sys.argv[1], sys.argv[2], int(sys.argv[3]); Q = int(sys.argv[4]) if len(sys.argv) > 4 else 82; ONLY = sys.argv[5:]
tolin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
tosrgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, None) ** (1 / 2.4) - 0.055)
os.makedirs(DST, exist_ok=True); total = 0
for f in sorted(glob.glob(os.path.join(SRC, '*.png'))):
    n = os.path.basename(f)[:-4]
    if ONLY and n not in ONLY: continue
    im = Image.open(f).convert('RGBA'); a = np.asarray(im)[..., 3] > 20; ys, xs = np.where(a); x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max(); K = 384
    s = max(x1 - x0, y1 - y0) / 0.9; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2 + s * 0.012
    p = np.asarray(im.transform((K, K), Image.EXTENT, (cx - s / 2, cy - s / 2, cx + s / 2, cy + s / 2), Image.BICUBIC)).astype(np.float64) / 255
    c, al = tolin(p[..., :3]), p[..., 3]; l = c @ np.array([0.21, 0.72, 0.07]); w = blur(al, 10) + 1e-3; det = l - blur(l * al, 10) / w
    c = c * 1.42; c = c * np.clip(1 + 0.5 * det / (l + 0.05), 0.5, 1.8)[..., None]; g = (c @ np.array([0.21, 0.72, 0.07]))[..., None]; c = np.clip(g + (c - g) * 1.1, 0, None); c = c / (1 + 0.24 * c)
    sh = np.roll(blur(al, 7), (9, 2), (0, 1)) * 0.55 * (1 - al); out = al + sh; rgb = np.where(out[..., None] > 1e-4, c * al[..., None] / np.maximum(out, 1e-4)[..., None], 0)
    q = np.dstack([np.clip(tosrgb(np.clip(rgb, 0, 1)), 0, 1), np.clip(out, 0, 1)]); pre = q.copy(); pre[..., :3] *= q[..., 3:]
    r = np.dstack([np.asarray(Image.fromarray(pre[..., i].astype(np.float32), 'F').resize((SIZE, SIZE), Image.LANCZOS)) for i in range(4)]); A = np.clip(r[..., 3:], 0, 1); r = np.dstack([np.where(A > 1e-3, r[..., :3] / np.maximum(A, 1e-3), 0), A])
    t = os.path.join(DST, n + '.webp'); Image.fromarray((np.clip(r, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(t, quality=Q, method=6, alpha_quality=88); total += os.path.getsize(t); print(n, os.path.getsize(t))
print('zusammen', total)
