# Patch 4.9.5b – Gesichts-Grundbild der Hero-Körper (nur numpy + Pillow, keine Credits).
#
# Aus der Körpertextur (Meshy, 2048 px für den ganzen Körper ≈ 0,6 mm je Texel im Gesicht) entsteht ein Frontalbild des Gesichts
# (orthografisch entlang −z, 1024 × 1280 px ≈ 0,17 mm je Pixel), in dem die gemalten Augen, Brauen, Lidstriche und die Zornesfalten
# durch Haut ersetzt sind. Augen, Brauen, Wimpern und Make-up zeichnet danach der Haut-Shader (render/heroFaceGlsl.ts) scharf darüber.
# Alpha = Lippenmaske (für Lippenfarbe und Glanz). Dazu die vermessenen Maße (Augen, Mund, Brauen) für src/data/heroFaceData.ts.
#
#   python tools/hero/face_bake.py            → public/assets/characters/hero495/face_{male,female}.webp + qa_tmp/h495b/face_*.json/png
import io, json, math, struct, sys
import numpy as np
from PIL import Image, ImageFilter

ROOT = 'public/assets/characters/hero495/'
OUT_QA = 'qa_tmp/h495b/'
W_PX, H_PX = 1024, 1280
SPAN_X = 0.17


def load(sex):
    b = open(f'{ROOT}body_{sex}.glb', 'rb').read()
    l = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + l])
    off = 20 + l
    bl = struct.unpack('<I', b[off:off + 4])[0]
    bin_ = b[off + 8:off + 8 + bl]

    def acc(i):
        a = j['accessors'][i]
        bv = j['bufferViews'][a['bufferView']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}[a['componentType']]
        o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        arr = np.frombuffer(bin_, dt, a['count'] * n, o)
        return arr.reshape(-1, n) if n > 1 else arr

    p = j['meshes'][0]['primitives'][0]
    P = acc(p['attributes']['POSITION']).astype(np.float64)
    N = acc(p['attributes']['NORMAL']).astype(np.float64)
    UV = acc(p['attributes']['TEXCOORD_0']).astype(np.float64)
    I = acc(p['indices']).reshape(-1, 3).astype(np.int64)
    mat = j['materials'][p['material']]

    def img(ti):
        t = j['textures'][ti]
        src = t.get('source', t.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))
        bv = j['bufferViews'][j['images'][src]['bufferView']]
        return Image.open(io.BytesIO(bin_[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']])).convert('RGB')

    col = np.asarray(img(mat['pbrMetallicRoughness']['baseColorTexture']['index'])).astype(np.float64) / 255.0
    return P, N, UV, I, col


def bilinear(tex, u, v):
    H, W = tex.shape[:2]
    x = np.clip(u * W - 0.5, 0, W - 1.001)
    y = np.clip(v * H - 0.5, 0, H - 1.001)
    x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int)
    fx = (x - x0)[..., None]; fy = (y - y0)[..., None]
    a = tex[y0, x0]; b = tex[y0, x0 + 1]; c = tex[y0 + 1, x0]; d = tex[y0 + 1, x0 + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def bake(P, N, UV, I, col, x0, y0, res, W, H):
    zb = np.full((H, W), np.inf)
    uvb = np.zeros((H, W, 2))
    nzb = np.zeros((H, W))
    T = P[I]
    y1 = y0 + H * res
    keep = (T[:, :, 0].max(1) > x0) & (T[:, :, 0].min(1) < x0 + W * res) & (T[:, :, 1].max(1) > y0) & (T[:, :, 1].min(1) < y1) & (T[:, :, 2].min(1) < 0.02)
    for t in np.nonzero(keep)[0]:
        a, b, c = T[t]
        ua, ub, uc = UV[I[t]]
        na, nb, nc = N[I[t]]
        px = (np.array([a[0], b[0], c[0]]) - x0) / res
        py = (y1 - np.array([a[1], b[1], c[1]])) / res
        ix0 = max(0, int(np.floor(px.min()))); ix1 = min(W - 1, int(np.ceil(px.max())))
        iy0 = max(0, int(np.floor(py.min()))); iy1 = min(H - 1, int(np.ceil(py.max())))
        if ix1 < ix0 or iy1 < iy0:
            continue
        gx, gy = np.meshgrid(np.arange(ix0, ix1 + 1) + 0.5, np.arange(iy0, iy1 + 1) + 0.5)
        d = (py[1] - py[2]) * (px[0] - px[2]) + (px[2] - px[1]) * (py[0] - py[2])
        if abs(d) < 1e-12:
            continue
        w0 = ((py[1] - py[2]) * (gx - px[2]) + (px[2] - px[1]) * (gy - py[2])) / d
        w1 = ((py[2] - py[0]) * (gx - px[2]) + (px[0] - px[2]) * (gy - py[2])) / d
        w2 = 1 - w0 - w1
        m = (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6)
        if not m.any():
            continue
        z = w0 * a[2] + w1 * b[2] + w2 * c[2]
        sub = zb[iy0:iy1 + 1, ix0:ix1 + 1]
        m &= z < sub
        if not m.any():
            continue
        sub[m] = z[m]
        uvb[iy0:iy1 + 1, ix0:ix1 + 1, 0][m] = (w0 * ua[0] + w1 * ub[0] + w2 * uc[0])[m]
        uvb[iy0:iy1 + 1, ix0:ix1 + 1, 1][m] = (w0 * ua[1] + w1 * ub[1] + w2 * uc[1])[m]
        nz = w0 * na[2] + w1 * nb[2] + w2 * nc[2]
        nzb[iy0:iy1 + 1, ix0:ix1 + 1][m] = nz[m]
    out = bilinear(col, uvb[:, :, 0], uvb[:, :, 1])
    cov = np.isfinite(zb)
    return out, cov, nzb, zb


def blur(img, r):
    """Kastenunschärfe (dreifach ≈ Gauß), trennbar, für 2D oder 3D Felder"""
    if r < 1:
        return img
    a = img.astype(np.float64)
    for _ in range(3):
        for ax in (0, 1):
            c = np.cumsum(np.pad(a, [(r + 1, r) if k == ax else (0, 0) for k in range(a.ndim)], mode='edge'), axis=ax)
            sl_hi = [slice(None)] * a.ndim; sl_lo = [slice(None)] * a.ndim
            sl_hi[ax] = slice(2 * r + 1, None); sl_lo[ax] = slice(0, -2 * r - 1)
            a = (c[tuple(sl_hi)] - c[tuple(sl_lo)]) / (2 * r + 1)
    return a


def push_pull(img, known):
    """Löcher aus gröberen Stufen füllen (Push-Pull): glatt, ohne Kanten; known = Gewicht 0 … 1"""
    levels = []
    c, w = img * known[..., None], known.astype(np.float64)
    while min(c.shape[:2]) > 4:
        levels.append((c, w))
        H, W = c.shape[:2]
        H2, W2 = H // 2 * 2, W // 2 * 2
        c2 = c[:H2, :W2].reshape(H2 // 2, 2, W2 // 2, 2, 3).sum((1, 3))
        w2 = w[:H2, :W2].reshape(H2 // 2, 2, W2 // 2, 2).sum((1, 3))
        c, w = c2, np.minimum(w2, 1.0) * 0 + w2
        nz = w > 0
        c[nz] /= w[nz][:, None]
        w = np.minimum(w, 1.0)
        c = c * w[..., None]
    col = np.where(w[..., None] > 0, c / np.maximum(w, 1e-9)[..., None], c.mean((0, 1)) / max(w.mean(), 1e-9))
    for c_l, w_l in reversed(levels):
        H, W = c_l.shape[:2]
        up = np.repeat(np.repeat(col, 2, 0), 2, 1)
        up = np.pad(up, ((0, max(0, H - up.shape[0])), (0, max(0, W - up.shape[1])), (0, 0)), mode='edge')[:H, :W]
        up = blur(up, 1)
        mine = np.where(w_l[..., None] > 0, c_l / np.maximum(w_l, 1e-9)[..., None], 0)
        k = np.clip(w_l, 0, 1)[..., None]
        col = mine * k + up * (1 - k)
    return col


def lum(c):
    return c[..., 0] * 0.2126 + c[..., 1] * 0.7152 + c[..., 2] * 0.0722


def run(sex):
    P, N, UV, I, col = load(sex)
    mk = json.load(open(f'{ROOT}body_{sex}_marks.json'))
    ey = mk['eyeL'][1]
    res = SPAN_X / W_PX
    x0 = -SPAN_X / 2
    y0 = ey - 0.135
    img, cov, nz, zb = bake(P, N, UV, I, col, x0, y0, res, W_PX, H_PX)
    H, W = H_PX, W_PX
    ys = y0 + (H - np.arange(H) - 0.5) * res
    xs = x0 + (np.arange(W) + 0.5) * res
    X, Y = np.meshgrid(xs, ys)
    mm = 0.001

    # --- Hautbezug: mittlere Wangenfarbe
    skin_sel = cov & (np.abs(np.abs(X) - 0.04) < 0.012) & (np.abs(Y - (ey - 0.035)) < 0.01)
    skin = np.median(img[skin_sel], 0)
    L = lum(img)
    sL = lum(skin[None, None, :])[0, 0]
    mx = img.max(-1); mn = img.min(-1)
    sat = (mx - mn) / np.maximum(mx, 1e-4)

    meas = {'sex': sex, 'box': [x0, y0, SPAN_X, H * res], 'skin': skin.round(4).tolist()}
    eye_mask = np.zeros((H, W), bool)
    eyes = {}
    # Augen (von Hand an den Zoom-Bildern qa_tmp/h495b/eyezoom_*.png vermessen, mm relativ zur Augenmarke): Mitte x, Mitte y, halbe Breite,
    # Oberlid, Unterlid, Iris-Mitte x, Iris-Radius. Der Shader zeichnet die Augen in genau diese Lidspalte.
    # mx = Verschiebung der Lidspalten-Mitte nach außen (mm), my = nach oben (mm)
    EYE = {'male': dict(mx=0.5, my=-0.6, half=12.0, up=4.4, lo=4.4, ir=5.2),
           'female': dict(mx=-1.5, my=-0.3, half=12.6, up=4.5, lo=4.6, ir=5.5)}[sex]
    for side, key in (('l', 'eyeL'), ('r', 'eyeR')):
        sg = -1.0 if mk[key][0] < 0 else 1.0
        mid = mk[key][0] + sg * EYE['mx'] * mm
        cy0 = mk[key][1] + EYE['my'] * mm
        hw, upv, lov = EYE['half'] * mm, EYE['up'] * mm, EYE['lo'] * mm
        # großzügige Übermal-Maske: Lidspalte, Wimpernkranz, Lidstrich und gemalte Augenwinkel-Schatten
        # außen 2 mm mehr (gemalte Augenwinkel), Frau unten mehr (gemalter unterer Lidstrich)
        ext = np.where((X - mid) * sg > 0, 7.2 if sex == 'male' else 5.4, 3.4) * mm
        ell = (np.abs(X - mid) / (hw + ext)) ** 2 + np.where(Y > cy0, (Y - cy0) / (upv + (3.8 if sex == 'female' else 3.0) * mm), (cy0 - Y) / (lov + (2.9 if sex == 'female' else 2.2) * mm)) ** 2
        eye_mask |= (ell < 1.0) & cov
        eyes[side] = {'c': [float(mid), float(cy0)], 'half': hw, 'up': upv, 'lo': lov, 'ir': EYE['ir'] * mm}
    meas['eyes'] = eyes

    # --- Brauen: dunkle Haare im Brauenband
    browY = mk['brow']
    bandB = cov & (Y > ey + 0.004) & (Y < ey + 0.028) & (np.abs(X) > 0.006) & (np.abs(X) < 0.068)
    brow_px = bandB & (L < sL * 0.86)
    brow_mask = blur(brow_px.astype(float), 9) > 0.05
    # Zornesfalten/Glabella: Detail zwischen den Brauen glätten (weiche Maske)
    glab = np.exp(-((X / 0.011) ** 2 + ((Y - (ey + 0.011)) / 0.011) ** 2))
    # Brauen-Messung (für die Startlage der gezeichneten Brauen)
    bx = np.abs(X[brow_px]); by = Y[brow_px]
    meas['brow'] = {'inner': float(np.percentile(bx, 3)), 'outer': float(np.percentile(bx, 97)), 'y': float(np.median(by) - ey),
                    'yInner': float(np.median(by[bx < np.percentile(bx, 20)]) - ey), 'yOuter': float(np.median(by[bx > np.percentile(bx, 80)]) - ey)}

    # --- Mund: rötliche Pixel um den Mundpunkt
    my = mk['mouth'][1]
    red = (img[..., 0] - img[..., 1]) - (skin[0] - skin[1])
    mwin = cov & (np.abs(X) < 0.03) & (np.abs(Y - my) < 0.014)
    lipmask = mwin & (red > 0.02)
    lm = blur(lipmask.astype(float), 3)
    lips = lm > 0.35
    if lips.any():
        meas['mouth'] = {'c': [0.0, float((Y[lips].max() + Y[lips].min()) / 2)], 'half': float(np.abs(X[lips]).max()),
                         'up': float(Y[lips].max()), 'lo': float(Y[lips].min())}
    else:
        meas['mouth'] = {'c': [0.0, my], 'half': 0.024, 'up': my + 0.007, 'lo': my - 0.008}

    # --- Übermalen: Push-Pull-Füllung + Hautstruktur aus der Stirn
    hole = (eye_mask | brow_mask) & cov
    known = (cov & ~hole).astype(float)
    filled = push_pull(img, known)
    # Haut-Feinstruktur: Hochpass einer sauberen Wangen-/Stirnfläche, zufällig gekachelt
    hp_src = img - blur(img, 6)
    rng = np.random.default_rng(7 if sex == 'male' else 11)
    detail = np.zeros_like(img)
    patch_sel = cov & ~hole & (np.abs(X) < 0.05) & (Y > ey + 0.03) & (Y < ey + 0.055)
    pys, pxs = np.nonzero(patch_sel)
    ph = 48
    for by0 in range(0, H, ph):
        for bx0 in range(0, W, ph):
            k = rng.integers(len(pys))
            sy, sx = min(pys[k], H - ph), min(pxs[k], W - ph)
            detail[by0:by0 + ph, bx0:bx0 + ph] = hp_src[sy:sy + ph, sx:sx + ph][:min(ph, H - by0), :min(ph, W - bx0)]
    detail = detail - blur(detail, 3) * 0.6
    soft_hole = (blur(hole.astype(float), 6) * 1.6).clip(0, 1)
    out = img * (1 - soft_hole[..., None]) + (filled + detail * 0.8) * soft_hole[..., None]
    # Glabella: grobe Falten weg (Tiefpass + Struktur)
    gl = (glab * (1.0 if sex == 'male' else 0.6)).clip(0, 1)[..., None]
    out = out * (1 - gl) + (blur(out, 9) + detail * 0.7) * gl
    # außerhalb des Körpers: mit Push-Pull aufgefüllt (kein Schwarz an Rändern)
    out = np.where(cov[..., None], out, push_pull(out, cov.astype(float)))
    out = np.clip(out, 0, 1)
    # Alpha: Lippenmaske (weich)
    la = blur((lm > 0.12).astype(float) * np.clip(red / 0.07, 0, 1), 3).clip(0, 1)
    rgba = np.dstack([out, la])
    im = Image.fromarray((rgba * 255 + 0.5).astype(np.uint8), 'RGBA')
    im.save(f'{ROOT}face_{sex}.webp', 'WEBP', quality=95, method=6, exact=True, alpha_quality=100)
    Image.fromarray((out * 255 + 0.5).astype(np.uint8)).save(f'{OUT_QA}face_clean_{sex}.png')
    vis = (img * 255).astype(np.uint8).copy()
    vis[hole] = (vis[hole] * 0.4 + np.array([0, 255, 0]) * 0.6).astype(np.uint8)
    Image.fromarray(vis).save(f'{OUT_QA}face_mask_{sex}.png')
    json.dump(meas, open(f'{OUT_QA}face_{sex}.json', 'w'), indent=1)
    print(json.dumps(meas, indent=1))


if __name__ == '__main__':
    for s in (sys.argv[1:] or ['male', 'female']):
        run(s)
