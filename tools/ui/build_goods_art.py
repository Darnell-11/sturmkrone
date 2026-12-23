# Update 6.0 · Waren des Marktes als kleine Stillleben – vollständig errechnet, keine fremden Bilder.
# Jeder Gegenstand ist ein räumlicher Körper (Abstandsfelder), abgetastet mit Kerzenlicht von links oben, kühlem Gegenlicht von rechts,
# weichen Schatten und Werkstoffen aus dem Nautik-Design (Messing, Glas, Holz, Tuch, Brot …). Ausgabe: public/ui/goods/*.webp (256 × 256, Freisteller).
# Aufruf: py tools/ui/build_goods_art.py [name …] [--klein]
import os, sys
import numpy as np
from PIL import Image
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'ui', 'goods')
SIZE, SS = 256, 3
A = lambda *v: np.array(v, np.float32)
nrm = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-6)
mix = lambda a, b, t: a + (b - a) * (t[:, None] if np.ndim(t) == 1 else t)


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- Rauschen
def vn(p, s=0.0):
    i = np.floor(p); f = p - i; f = f * f * (3 - 2 * f)
    def h(o):
        q = i + o
        v = np.sin(q[:, 0] * 127.1 + q[:, 1] * 311.7 + q[:, 2] * 74.7 + s * 19.19) * 43758.5453
        return v - np.floor(v)
    r = 0
    for x in (0, 1):
        for y in (0, 1):
            for z in (0, 1):
                w = (f[:, 0] if x else 1 - f[:, 0]) * (f[:, 1] if y else 1 - f[:, 1]) * (f[:, 2] if z else 1 - f[:, 2])
                r = r + w * h(A(x, y, z))
    return r


def fbm(p, o=4, s=0.0):
    r, a = 0, 0.5
    for k in range(o): r = r + a * vn(p, s + k); p = p * 2.03 + 7.1; a *= 0.5
    return r


# ---------------------------------------------------------------- Körper
def sph(p, c, r): return np.linalg.norm(p - A(*c), axis=1) - r
def ell(p, c, r):
    r = A(*r); q = (p - A(*c)) / r; k0 = np.linalg.norm(q, axis=1); k1 = np.linalg.norm(q / r, axis=1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-5)
def cap(p, a, b, r, r2=None):
    a, b = A(*a), A(*b); ba = b - a; pa = p - a
    h = np.clip(pa @ ba / (ba @ ba), 0, 1)
    return np.linalg.norm(pa - h[:, None] * ba, axis=1) - (r if r2 is None else r + (r2 - r) * h)
def box(p, c, b, rd=0.03):
    q = np.abs(p - A(*c)) - A(*b) + rd
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - rd
def cyl(p, c, r, h, rd=0.02):
    q = p - A(*c); dx = np.hypot(q[:, 0], q[:, 2]) - r + rd; dy = np.abs(q[:, 1]) - h + rd
    return np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - rd
def tor(p, c, R, r):
    q = p - A(*c); return np.hypot(np.hypot(q[:, 0], q[:, 2]) - R, q[:, 1]) - r
def roty(p, a): c, s = np.cos(a), np.sin(a); return np.stack([p[:, 0] * c - p[:, 2] * s, p[:, 1], p[:, 0] * s + p[:, 2] * c], 1).astype(np.float32)
def rotz(p, a): c, s = np.cos(a), np.sin(a); return np.stack([p[:, 0] * c + p[:, 1] * s, -p[:, 0] * s + p[:, 1] * c, p[:, 2]], 1).astype(np.float32)
def rotx(p, a): c, s = np.cos(a), np.sin(a); return np.stack([p[:, 0], p[:, 1] * c + p[:, 2] * s, -p[:, 1] * s + p[:, 2] * c], 1).astype(np.float32)
def lathe(pts):
    """Drehkörper aus (Höhe, Radius)-Punkten"""
    y, r = np.array(pts, np.float32).T; f = PchipInterpolator(y, r); lo, hi = y[0], y[-1]
    def d(p, n=0):
        a = np.hypot(p[:, 0], p[:, 2])
        if n: t = np.arctan2(p[:, 2], p[:, 0]); k = 2 * np.pi / n; a = a * np.cos((t + k / 2) % k - k / 2) / np.cos(k / 2) * 0.98   # n-kantiger Querschnitt
        q = np.clip(p[:, 1], lo, hi)
        return np.maximum(a - f(q).astype(np.float32), np.maximum(lo - p[:, 1], p[:, 1] - hi)) * 0.62
    return d
def rope_twist(p, axis, k=26.0):
    q = np.arctan2(p[:, (axis + 1) % 3], p[:, (axis + 2) % 3]); return q


# ---------------------------------------------------------------- Werkstoffe: (Farbe, Glanz, Schärfe, Metall, Leuchten)
def M(col, spec=0.2, sharp=24, metal=0.0, emit=None, glass=0.0): return dict(col=col, spec=spec, sharp=sharp, metal=metal, emit=emit, glass=glass)
def flat(n, c): return np.tile(A(*c), (n, 1))
def brass(p, N): g = fbm(p * 9, 4, 3); return M(mix(A(0.44, 0.26, 0.085), A(0.86, 0.60, 0.24), sm(0.25, 0.75, g)), 1.0, 46, 0.9)
def iron(p, N): g = fbm(p * 11, 4, 5); return M(mix(A(0.14, 0.15, 0.17), A(0.40, 0.44, 0.49), sm(0.2, 0.8, g)), 0.9, 34, 0.85)
def cork(p, N): g = fbm(p * 16, 3, 8); return M(mix(A(0.34, 0.19, 0.09), A(0.72, 0.48, 0.27), g), 0.08, 10)
def leather(p, N): g = fbm(p * 22, 3, 2); return M(mix(A(0.12, 0.05, 0.025), A(0.36, 0.17, 0.08), g), 0.35, 22)
def rope(p, N): g = fbm(p * A(30, 30, 30), 2, 9); s = 0.5 + 0.5 * np.sin((p[:, 0] + p[:, 1] * 1.4 + p[:, 2] * 0.8) * 58); return M(mix(A(0.32, 0.20, 0.09), A(0.86, 0.68, 0.40), 0.25 + 0.55 * s + 0.3 * (g - 0.5)), 0.08, 10)
def wood(tone=0.0, ax=0, seed=0):
    def f(p, N):
        q = p.copy(); q[:, ax] *= 0.16; w = fbm(q * 6 + seed * 3.3, 4, seed)
        o = [k for k in range(3) if k != ax]
        ring = np.hypot(p[:, o[0]] * 3.2 + seed * 1.7 + w * 0.9, p[:, o[1]] * 3.2 - 1.3)
        s = 0.5 + 0.5 * np.sin(ring * 17 + w * 5)
        end = np.abs(N[:, ax]) > 0.7
        c = mix(A(0.27, 0.135, 0.055), A(0.70, 0.43, 0.20), np.clip(0.2 + 0.55 * s + 0.6 * (w - 0.45) + tone, 0, 1))
        c = c * np.where(end, 1.22, 1.0)[:, None] * (0.78 + 0.44 * fbm(q * A(40, 40, 40), 2, 4))[:, None]
        return M(c, 0.14, 16)
    return f
def glass(col, level=9.0, glow=0.0, pale=(0.62, 0.66, 0.62), swirl=0.0):
    def f(p, N):
        c = flat(len(p), col)
        if swirl: c = mix(c * 0.55, np.clip(c * 1.9 + 0.12, 0, 1.6), sm(0.35, 0.72, fbm(p * A(2.4, 1.5, 2.4) + fbm(p * 2.2, 3, 6)[:, None] * 1.8, 4, 11)) * swirl)
        up = sm(level - 0.015, level + 0.015, p[:, 1])
        c = mix(c, A(*pale) * 0.42, up)
        c = c + mix(flat(len(p), (0, 0, 0)), A(*col) * 0.9 + 0.15, np.exp(-((p[:, 1] - level) / 0.028) ** 2))
        return M(c, 1.3, 210, 0.0, None, 1.0 + glow)
    return f


# ---------------------------------------------------------------- Abtastung
KEY = nrm(A(-0.62, 0.78, 0.62)); RIM = nrm(A(0.86, 0.34, -0.42)); FILL = nrm(A(0.55, 0.12, 0.85))


def render(parts, name, floor=-1.0, cam=(0.0, 1.55, 6.2), look=(0, 0, 0), fov=25.0, halo=None, steam=False, size=SIZE):
    n = size * SS; o = A(*cam); f = nrm(A(*look) - o); r = nrm(np.cross(f, A(0, 1, 0))); u = np.cross(r, f); k = np.tan(np.radians(fov / 2))
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32); x = ((xx + 0.5) / n * 2 - 1) * k; y = (1 - (yy + 0.5) / n * 2) * k
    D = nrm(f + x.reshape(-1, 1) * r + y.reshape(-1, 1) * u).astype(np.float32)
    def dist(p): return np.min(np.stack([s(p) for s, _ in parts]), 0)
    t = np.full(len(D), 3.6, np.float32); live = np.arange(len(D)); hit = np.zeros(len(D), bool)
    for _ in range(110):
        d = dist(o + D[live] * t[live, None]); h = d < 0.0016; hit[live[h]] = True; t[live] += d * 0.92
        live = live[~h & (t[live] < 9.5)]
        if not len(live): break
    ix = np.nonzero(hit)[0]; P = o + D[ix] * t[ix, None]; e = 0.0022
    N = nrm(sum(A(*q) * dist(P + A(*q) * e)[:, None] for q in ((1, -1, -1), (-1, -1, 1), (-1, 1, -1), (1, 1, 1))))
    def shade_to(P0, L, w=11.0, far=2.6, st=26):
        s = np.ones(len(P0), np.float32); tt = np.full(len(P0), 0.03, np.float32)
        for _ in range(st):
            d = dist(P0 + L * tt[:, None]); s = np.minimum(s, np.clip(w * d / tt, 0, 1)); tt += np.clip(d, 0.03, 0.22)
            if tt.min() > far: break
        return s * s * (3 - 2 * s)
    def occl(P0, N0):
        a = 0
        for q, w in ((0.03, 1.0), (0.09, 0.7), (0.2, 0.45), (0.38, 0.28)): a = a + w * np.clip(q - dist(P0 + N0 * q), 0, None) / q
        return np.clip(1 - a * 0.52, 0, 1)
    ids = np.argmin(np.stack([s(P) for s, _ in parts]), 0)
    col = np.zeros((len(P), 3), np.float32); Pn = P + N * 0.004
    sh = shade_to(Pn, KEY); ao = occl(Pn, N); V = -D[ix]
    for j, (_, mat) in enumerate(parts):
        m = ids == j
        if not m.any(): continue
        p, nn, v = P[m], N[m], V[m]; q = mat(p, nn); a = q['col']
        lk = np.clip(nn @ KEY, 0, 1) * sh[m]; lr = np.clip(nn @ RIM, 0, 1); lf = np.clip(nn @ FILL, 0, 1); sky = 0.5 + 0.5 * nn[:, 1]
        fr = (1 - np.clip((nn * v).sum(1), 0, 1)) ** 4; H = nrm(KEY + v); hs = np.clip((nn * H).sum(1), 0, 1); H2 = nrm(RIM + v); h2 = np.clip((nn * H2).sum(1), 0, 1)
        R = 2 * (nn * v).sum(1)[:, None] * nn - v
        if q['glass']:
            face = np.clip((nn * v).sum(1), 0, 1); back = np.clip(nn @ nrm(A(0.62, -0.62, 0.48)), 0, 1)
            c = a * (0.24 + 0.30 * sky + 0.35 * lk)[:, None] + a * (1.9 * back ** 2.4)[:, None] + np.clip(a * 1.6, 0, 2) * (0.6 * back ** 9)[:, None]
            c *= (0.30 + 0.70 * sm(0.05, 0.55, face))[:, None]
            c += a * ((q['glass'] - 1) * (0.55 + 0.9 * face ** 2))[:, None]
            win = sm(-0.62, -0.54, R[:, 0]) * sm(-0.20, -0.28, R[:, 0]) * sm(0.10, 0.18, R[:, 1]) * sm(0.82, 0.74, R[:, 1])      # Fensterspiegelung
            c += A(1.0, 0.93, 0.80) * (0.62 * win * (0.55 + 0.45 * R[:, 1]))[:, None]
            c += A(0.55, 0.70, 0.90) * (0.85 * fr + 0.35 * sm(0.62, 0.8, R[:, 0]) * sm(0.95, 0.85, R[:, 0]))[:, None]
            c += A(1, 0.95, 0.85) * (q['spec'] * hs ** q['sharp'] * sh[m])[:, None]; c *= (0.55 + 0.45 * ao[m])[:, None]
        else:
            mt = q['metal']; env = mix(mix(A(0.10, 0.07, 0.05), A(0.62, 0.50, 0.36), sm(-0.2, 0.35, R[:, 1])), A(1.25, 1.12, 0.92), sm(0.45, 0.85, R[:, 1] - 0.35 * R[:, 0]))
            dif = A(1.0, 0.85, 0.62) * (1.85 * lk)[:, None] + A(0.42, 0.55, 0.78) * (0.85 * lr)[:, None] + A(1.0, 0.80, 0.55) * (0.26 * lf)[:, None] + A(0.40, 0.42, 0.48) * (0.34 * sky)[:, None]
            c = a * dif * (1 - 0.55 * mt) + a * env * (1.05 * mt)[..., None] if np.ndim(mt) else a * dif * (1 - 0.55 * mt) + a * env * (1.05 * mt)
            sc = mix(flat(len(p), (1, 0.93, 0.80)), a * 1.7, np.full(len(p), mt * 0.7, np.float32))
            c += sc * (q['spec'] * (hs ** q['sharp'] * sh[m] + 0.35 * h2 ** (q['sharp'] * 0.7)))[:, None] + A(0.45, 0.58, 0.80) * (0.30 * fr * (0.4 + q['spec']))[:, None]
            c *= (0.22 + 0.78 * ao[m])[:, None]
        if q['emit'] is not None: c = c + q['emit']
        col[m] = c
    col = (1 - np.exp(-col * 1.12)) ** (1 / 1.72)
    lum = col.mean(1, keepdims=True); col = np.clip(lum + (col - lum) * 1.22, 0, 1)
    rgb = np.zeros((n * n, 3), np.float32); al = np.zeros(n * n, np.float32); rgb[ix] = col; al[ix] = 1
    # Schlagschatten auf der Auslage
    ms = np.nonzero(~hit & (D[:, 1] < -0.02))[0]; tg = (floor - o[1]) / D[ms, 1]; G = o + D[ms] * tg[:, None]; near = (np.abs(G[:, 0]) < 2.4) & (np.abs(G[:, 2]) < 2.4); ms, G = ms[near], G[near]
    if len(ms): so = 1 - shade_to(G + A(0, 0.01, 0), KEY, 5.0) * (0.35 + 0.65 * occl(G, A(0, 1, 0))); al[ms] = np.clip(so, 0, 1) * 0.62 * sm(2.3, 1.2, np.hypot(G[:, 0], G[:, 2])) * sm(1.0, 0.72, np.maximum(np.abs(x.reshape(-1)[ms]), np.abs(y.reshape(-1)[ms])) / k)
    rgb = rgb.reshape(n, n, 3); al = al.reshape(n, n)
    pm = (rgb * al[..., None]).reshape(size, SS, size, SS, 3).mean((1, 3)); aa = al.reshape(size, SS, size, SS).mean((1, 3))
    if halo is not None:
        hc, hx, hy, hr, hs_ = halo; Y, X = np.mgrid[0:size, 0:size] / size; g = np.exp(-(((X - hx) ** 2 + (Y - hy) ** 2) / hr ** 2)) * hs_ * sm(0.5, 0.28, np.hypot(X - 0.5, Y - 0.5))
        solid = hit.reshape(n, n).astype(np.float32).reshape(size, SS, size, SS).mean((1, 3)); g = g * (1 - 0.75 * solid)
        pm = pm + A(*hc) * g[..., None]; aa = np.clip(aa + g * (1 - aa), 0, 1)
    if steam:
        Y, X = np.mgrid[0:size, 0:size] / size; w = np.zeros((size, size), np.float32)
        for cx, ph, a0 in ((0.38, 0.4, 0.9), (0.52, 2.1, 1.0), (0.64, 3.6, 0.75)):
            u_ = np.clip((0.52 - Y) / 0.50, 0, 1); px = cx + 0.045 * np.sin(u_ * 7.2 + ph) * (0.4 + u_); w += a0 * np.exp(-((X - px) / (0.013 + 0.030 * u_)) ** 2) * sm(0.0, 0.18, u_) * sm(1.0, 0.45, u_) * (Y < 0.52)
        w = gaussian_filter(w, size / 200) * 0.42; pm = pm * (1 - w[..., None]) + A(0.98, 0.94, 0.86) * w[..., None]; aa = aa + w * (1 - aa)
    out = np.dstack([np.clip(pm / np.maximum(aa, 1e-4)[..., None], 0, 1), np.clip(aa, 0, 1)])
    os.makedirs(OUT, exist_ok=True); fn = os.path.join(OUT, f'{name}.webp')
    Image.fromarray((out * 255 + 0.5).astype(np.uint8), 'RGBA').save(fn, quality=88, method=6, alpha_quality=90)
    print(f'{name}: {os.path.getsize(fn) / 1024:.1f} KB', flush=True)


# ---------------------------------------------------------------- die Waren
def proviant(s):
    """Seemanns-Brotzeit: Brett, Laib mit Schnitten, Käseecke, Räucherwurst"""
    lo = lambda p: roty(p - A(-0.32, -0.42, -0.18), 0.35)
    def loaf(p):
        q = lo(p); d = ell(q, (0, 0, 0), (0.92, 0.50, 0.50))
        cut = sum(np.exp(-(((q[:, 0] - c + q[:, 2] * 0.45) / 0.055) ** 2)) for c in (-0.45, -0.12, 0.21, 0.54)) * sm(0.0, 0.3, q[:, 1])
        return (np.maximum(d, -0.36 - q[:, 1]) + 0.055 * cut - 0.02 * fbm(q * 5, 3, 1)) * 0.8
    def crust(p, N):
        q = lo(p); cut = np.clip(sum(np.exp(-(((q[:, 0] - c + q[:, 2] * 0.45) / 0.075) ** 2)) for c in (-0.45, -0.12, 0.21, 0.54)), 0, 1) * sm(0.05, 0.3, q[:, 1])
        c = mix(A(0.36, 0.145, 0.04), A(0.80, 0.46, 0.17), np.clip(0.15 + fbm(q * 7, 4, 2) * 0.9 - 0.45 * sm(0.0, 0.5, q[:, 1]) * 0.6, 0, 1)); c = mix(c, A(0.95, 0.80, 0.52), cut * 0.85)
        return M(mix(c, A(0.98, 0.93, 0.84), sm(0.62, 0.8, fbm(q * 13, 3, 5)) * sm(0.1, 0.4, q[:, 1]) * 0.55), 0.16, 14)
    cq = lambda p: roty(p - A(0.72, -0.55, 0.42), -0.5)
    def cheese(p):
        q = cq(p); d = np.maximum(np.maximum(np.hypot(q[:, 0] + 0.45, q[:, 2]) - 0.95, np.abs(q[:, 1]) - 0.25), np.maximum((-q[:, 0] - 0.45) * 0.32 + q[:, 2] * 0.95 - 0.02, (-q[:, 0] - 0.45) * 0.32 - q[:, 2] * 0.95 - 0.02)) - 0.015
        for h in ((0.02, 0.26, 0.05, 0.09), (0.28, 0.02, 0.26, 0.08), (0.05, -0.05, 0.19, 0.075), (0.36, 0.25, -0.08, 0.07), (-0.12, 0.10, 0.11, 0.05)): d = np.maximum(d, h[3] - np.linalg.norm(q - A(*h[:3]), axis=1))
        return d
    def cm(p, N): q = cq(p); rind = sm(0.90, 0.94, np.hypot(q[:, 0] + 0.45, q[:, 2])); return M(mix(mix(A(0.92, 0.62, 0.18), A(1.0, 0.80, 0.36), fbm(q * 5, 3, 3)), A(0.60, 0.16, 0.07), rind), 0.3, 26)
    def saus(p):
        d = 9
        for a, b in (((-0.95, -0.70, 0.62), (-0.45, -0.70, 0.86)), ((-0.40, -0.70, 0.88), (0.12, -0.70, 0.86))): d = np.minimum(d, cap(p, a, b, 0.145))
        return np.minimum(d, cap(p, (-0.45, -0.70, 0.86), (-0.40, -0.70, 0.88), 0.045))
    def sm_(p, N): g = fbm(p * 9, 4, 6); return M(mix(A(0.24, 0.05, 0.03), A(0.60, 0.19, 0.10), g), 0.7, 40)
    render([(lambda p: box(p, (0, -0.92, 0.1), (1.42, 0.075, 0.98), 0.05), wood(0.05, 0, 2)), (loaf, crust), (cheese, cm), (saus, sm_)], 'proviant', -1.0, cam=(0, 2.1, 6.1), look=(0, -0.50, 0), fov=30, size=s)


def festmahl(s):
    """Dampfende Schüssel: glasierter Ton mit Goldrand, Eintopf mit Möhren, Fleisch und Kräutern, Löffel"""
    bc = (0, 0.05, 0)
    def bowl(p): q = p.copy(); q[:, 1] = (q[:, 1] - bc[1]) * 1.12 + bc[1]; return np.maximum(np.abs(sph(q, bc, 1.06)) - 0.05, p[:, 1] - 0.06) * 0.85
    def bm(p, N): b = np.abs(p[:, 1] + 0.30); t = np.arctan2(p[:, 2], p[:, 0]); z = sm(0.10, 0.085, b); w = sm(0.5, 0.62, np.abs(((t * 9 / np.pi + 0.5) % 1) - 0.5) * 2 + b * 6); c = mix(A(0.09, 0.20, 0.27), A(0.16, 0.34, 0.42), fbm(p * 5, 3, 1)); return M(mix(c, mix(A(0.86, 0.76, 0.52), A(0.55, 0.20, 0.09), w), z * 0.95), 0.95, 60)
    stew = lambda p: np.maximum(cyl(p, (0, -0.16, 0), 0.98, 0.10, 0.02), -9) - 0.035 * fbm(p * 5, 3, 4)
    def st(p, N): return M(mix(A(0.40, 0.12, 0.03), A(0.80, 0.36, 0.08), fbm(p * 6, 4, 3)), 0.9, 50)
    rng = np.random.default_rng(4); ch = [(rng.uniform(0, 6.28), rng.uniform(0.12, 0.78) , rng.uniform(0, 3.14), k) for k in (0, 1, 0, 2, 1, 0, 2, 1, 0, 1, 2, 0, 1, 2)]
    def chunk(kind):
        def d(p):
            r = np.full(len(p), 9.0, np.float32)
            for a, q, w, k in ch:
                if k != kind: continue
                c = (np.cos(a) * q, -0.035, np.sin(a) * q * 0.95); v = roty(p - A(*c), w)
                r = np.minimum(r, cyl(rotx(v, 0.5), (0, 0, 0), 0.115, 0.045, 0.02) if k == 0 else box(rotz(v, 0.3), (0, 0, 0), (0.15, 0.10, 0.12), 0.05) if k == 1 else ell(rotz(v, 0.2), (0, 0.03, 0), (0.13, 0.022, 0.06)))
            return r
        return d
    spoon = lambda p: np.minimum(cap(p, (0.28, -0.02, 0.1), (1.18, 0.98, -0.42), 0.042, 0.062), ell(rotz(p - A(1.20, 1.0, -0.43), 0.85), (0, 0, 0), (0.13, 0.07, 0.085)))
    foot = lambda p: cyl(p, (0, -0.93, 0), 0.46, 0.07, 0.03)
    render([(bowl, bm), (stew, st), (lambda p: tor(p, (0, 0.06, 0), 1.055, 0.055), brass), (chunk(0), lambda p, N: M(mix(A(0.90, 0.30, 0.03), A(1.0, 0.52, 0.10), fbm(p * 8, 2, 1)), 0.6, 40)), (chunk(1), lambda p, N: M(mix(A(0.22, 0.08, 0.035), A(0.50, 0.22, 0.10), fbm(p * 12, 3, 2)), 0.5, 30)), (chunk(2), lambda p, N: M(mix(A(0.10, 0.26, 0.05), A(0.34, 0.56, 0.14), fbm(p * 10, 2, 7)), 0.4, 30)), (spoon, iron), (foot, bm)],
           'festmahl', -1.0, cam=(0, 3.0, 5.6), look=(0.03, -0.02, 0), fov=27, steam=True, size=s)


def kraftsaft(s):
    """Rubinrote Kugelflasche mit Lederwickel und zwei gekreuzten Messingklingen"""
    b = lathe([(-1.0, 0.50), (-0.93, 0.62), (-0.55, 0.88), (-0.12, 0.92), (0.30, 0.66), (0.52, 0.30), (0.62, 0.235), (1.0, 0.225), (1.05, 0.30), (1.13, 0.30)])
    ck = lathe([(1.08, 0.18), (1.36, 0.215), (1.40, 0.19)])
    def wrap(p): y = np.clip(np.round((p[:, 1] - 0.62) / 0.085), 0, 4) * 0.085 + 0.62; return np.hypot(np.hypot(p[:, 0], p[:, 2]) - 0.262, p[:, 1] - y) - 0.048
    def blades(p, part=0):
        d = np.full(len(p), 9.0, np.float32)
        for sgn in (1, -1):
            q = p - A(0, -0.30, 0.0); q = np.stack([q[:, 0] * sgn, q[:, 1], q[:, 2]], 1); z = np.sqrt(np.clip(0.955 ** 2 - q[:, 0] ** 2 - (q[:, 1] * 0.9) ** 2, 0.05, 1)); w = rotz(q, -0.80); w[:, 2] = q[:, 2] - z
            cur = 0.10 * (w[:, 0] + 0.1) ** 2; hw = np.clip(0.062 - 0.075 * np.clip(w[:, 0] - 0.18, 0, 1), 0.006, 1)
            bl = np.maximum(np.maximum(np.abs(w[:, 1] - cur) - hw, np.abs(w[:, 0] - 0.13) - 0.45), np.abs(w[:, 2]) - 0.028)
            gr = np.maximum(np.maximum(np.abs(w[:, 1]) - 0.13, np.abs(w[:, 0] + 0.31) - 0.026), np.abs(w[:, 2]) - 0.05); hd = np.maximum(np.maximum(np.abs(w[:, 1]) - 0.036, np.abs(w[:, 0] + 0.43) - 0.11), np.abs(w[:, 2]) - 0.045)
            d = np.minimum(d, (bl if part == 1 else np.minimum(gr, hd)) * 0.7 - 0.006)
        return d
    render([(b, glass((0.62, 0.035, 0.03), 0.36, 0.25, swirl=0.6)), (ck, cork), (wrap, leather), (lambda p: blades(p, 1), lambda p, N: M(mix(A(0.50, 0.53, 0.58), A(0.95, 0.97, 1.0), fbm(p * 9, 3, 2)), 1.1, 50, 0.85)), (lambda p: blades(p, 2), brass), (lambda p: tor(p, (0, -0.90, 0), 0.655, 0.05), brass)], 'kraftsaft', -1.0, look=(0, 0.17, 0), fov=27, halo=((0.95, 0.22, 0.10), 0.5, 0.60, 0.36, 0.20), size=s)


def eisenhaut(s):
    """Vierkantflasche aus stahlblauem Glas in Eisenbändern, davor ein kleiner genieteter Schild"""
    R = lambda p: roty(p, 0.42)
    def body(p): q = R(p); return np.minimum(box(q, (0, -0.30, 0), (0.64, 0.70, 0.64), 0.07), cyl(p, (0, 0.62, 0), 0.24, 0.36, 0.04))
    def bands(p):
        q = R(p); a = box(q, (0, -0.80, 0), (0.685, 0.075, 0.685), 0.07); b = box(q, (0, 0.22, 0), (0.685, 0.075, 0.685), 0.07); d = np.minimum(np.maximum(a, np.abs(p[:, 1] + 0.80) - 0.075), np.maximum(b, np.abs(p[:, 1] - 0.22) - 0.075))
        w = np.abs(q); up = np.maximum(np.maximum(w[:, 0], w[:, 2]) - 0.68, np.maximum(np.minimum(w[:, 0], w[:, 2]) - 9, np.abs(p[:, 1] + 0.3) - 0.52)); up = np.maximum(up, 0.555 - np.minimum(w[:, 0], w[:, 2])); up = np.maximum(up, -(np.maximum(w[:, 0], w[:, 2]) - 0.60))
        return np.minimum(np.minimum(d, up), tor(p, (0, 0.98, 0), 0.255, 0.05))
    def shield(p):
        q = rotx(p - A(0.0, -0.32, 0.93), -0.06); x, y = q[:, 0], q[:, 1]; w = 0.44 - 0.46 * np.clip(-y - 0.02, 0, 1) ** 1.6 * 1.25
        d2 = np.maximum(np.abs(x) - w, np.abs(y + 0.03) - 0.50 + 0.10 * np.abs(x)); dome = 0.10 - 0.22 * x ** 2 - 0.08 * y ** 2
        rim = sm(-0.09, -0.055, d2) * 0.035; cross = np.maximum(sm(0.05, 0.03, np.abs(x)), sm(0.05, 0.03, np.abs(y - 0.06))) * 0.03
        return np.maximum(d2, np.abs(q[:, 2] - dome) - 0.028 - rim - cross) * 0.6
    def shm(p, N): q = p - A(0.0, -0.32, 0.93); x, y = q[:, 0], q[:, 1]; w = 0.44 - 0.46 * np.clip(-y - 0.02, 0, 1) ** 1.6 * 1.25; d2 = np.maximum(np.abs(x) - w, np.abs(y + 0.03) - 0.50 + 0.10 * np.abs(x)); g = np.maximum(sm(-0.09, -0.06, d2), np.maximum(sm(0.055, 0.04, np.abs(x)), sm(0.055, 0.04, np.abs(y - 0.06)))); a, b = iron(p, N), brass(p, N); return M(mix(a['col'] * 1.25, b['col'], g), 1.0, 40, 0.85)
    riv = lambda p: np.min(np.stack([np.linalg.norm(R(p) - A(x, y, z), axis=1) - 0.045 for x, z in ((0.0, 0.69), (0.45, 0.69), (-0.45, 0.69), (-0.69, 0.0), (-0.69, 0.45), (-0.69, -0.45), (0.69, 0.45), (0.69, 0)) for y in (-0.80, 0.22)]), 0)
    render([(body, glass((0.06, 0.19, 0.40), 0.10, 0.12, (0.50, 0.62, 0.72), 0.5)), (bands, iron), (riv, brass), (lathe([(0.92, 0.18), (1.20, 0.21), (1.25, 0.185)]), cork), (shield, shm)], 'eisenhaut', -1.0, look=(0, 0.07, 0), fov=27, size=s)


def falkenauge(s):
    """Flache Bernsteinflasche, in der ein Falkenauge zu schwimmen scheint, Goldreif, zwei Federn am Hals"""
    def body(p): return np.minimum(ell(p, (0, -0.22, 0), (0.74, 0.74, 0.40)), cyl(p, (0, 0.62, 0), 0.165, 0.26, 0.03))
    def eye(p, N):
        x, y = p[:, 0], p[:, 1] + 0.22; r = np.hypot(x, y); t = np.arctan2(y, x); fr = p[:, 2] > 0; rays = fbm(np.stack([np.cos(t) * 5, np.sin(t) * 5, r * 1.6], 1), 3, 4)
        ir = mix(A(1.0, 0.70, 0.10), A(0.66, 0.20, 0.01), np.clip(sm(0.16, 0.58, r) * 0.8 + (rays - 0.5) * 1.1, 0, 1)); pu = sm(0.03, 0.0, r - 0.235); ring = np.exp(-((r - 0.60) / 0.05) ** 2)
        c = ir * (1 - 0.985 * pu)[:, None] * (1 - 0.7 * ring)[:, None]; c = np.where(fr[:, None], c, A(0.75, 0.38, 0.05)); return M(c, 1.4, 210, 0, None, 1.42)
    def ringd(p): q = p - A(0, -0.22, 0); return np.hypot(np.hypot(q[:, 0], q[:, 1]) - 0.755, q[:, 2]) - 0.062
    def beads(p): q = p - A(0, -0.22, 0); t = np.arctan2(q[:, 1], q[:, 0]); k = np.pi / 9; t = np.round(t / k) * k; return np.linalg.norm(q - np.stack([np.cos(t) * 0.83, np.sin(t) * 0.83, np.zeros(len(t))], 1), axis=1) - 0.042
    def feather(p, sg):
        q = rotz(p - A(sg * 0.17, 0.50, 0.10), sg * 1.12) * A(sg, 1, 1); y = np.clip((0.06 - q[:, 1]) / 1.02, 0, 1); w = 0.17 * np.sin(np.clip(y * 1.02, 0, 1) ** 0.72 * np.pi) + 0.012
        return np.maximum(np.maximum(np.abs(q[:, 0]) - w, np.abs(q[:, 1] + 0.45) - 0.52), np.abs(q[:, 2] - 0.12 * q[:, 0] ** 2 - 0.16 * y) - 0.018) * 0.55
    def fm(sg):
        def f(p, N): q = rotz(p - A(sg * 0.17, 0.50, 0.10), sg * 1.12) * A(sg, 1, 1); b = 0.5 + 0.5 * np.sin((q[:, 1] * 1.0 + np.abs(q[:, 0]) * 1.3) * 26); c = mix(A(0.20, 0.10, 0.05), A(0.86, 0.72, 0.50), sm(0.35, 0.65, b)); c = mix(c, A(0.12, 0.06, 0.03), sm(-0.62, -0.80, q[:, 1])); return M(mix(c, A(0.95, 0.85, 0.65), sm(0.022, 0.010, np.abs(q[:, 0]))) * (0.72 + 0.5 * fbm(q * A(60, 8, 8), 2, 3))[:, None], 0.15, 12)
        return f
    base = lathe([(-1.0, 0.44), (-0.94, 0.46), (-0.86, 0.26), (-0.78, 0.30)])
    render([(body, eye), (ringd, brass), (beads, brass), (lambda p: tor(p, (0, 0.55, 0), 0.19, 0.05), brass), (lambda p: tor(p, (0, 0.88, 0), 0.185, 0.045), brass), (lathe([(0.84, 0.13), (1.10, 0.17), (1.14, 0.15)]), cork), (base, brass), (lambda p: feather(p, 1), fm(1)), (lambda p: feather(p, -1), fm(-1))],
           'falkenauge', -1.0, cam=(0, 0.9, 6.2), look=(0, 0.04, 0), fov=26.5, halo=((1.0, 0.62, 0.16), 0.5, 0.58, 0.34, 0.20), size=s)


def segeltuch(s):
    """Tuchrolle mit Tauwerk, aufgeschlagener Bahn, Segelnadel und Garn"""
    a = 0.42; R = lambda p: roty(p - A(0, -0.35, -0.22), a)
    def roll(p): q = R(p); r = np.hypot(q[:, 1], q[:, 2]); t = np.arctan2(q[:, 1], q[:, 2]); sp = ((r - 0.035 * t / np.pi) % 0.07) - 0.035; e = np.clip(np.abs(q[:, 0]) - 1.02, 0, 1); return np.maximum(r - 0.56 - 0.018 * fbm(q * A(3, 5, 5), 3, 2) - 0.03 * np.exp(-((np.abs(q[:, 0]) - 0.75) / 0.2) ** 2), np.abs(q[:, 0]) - 1.12 + 0.05 * sm(0.022, 0.008, np.abs(sp))) * 0.7
    def flap(p): q = R(p); z = q[:, 2]; y = -0.615 + 0.03 * np.sin(z * 7 + 1) * sm(0.3, 0.9, z) + 0.012 * np.sin(q[:, 0] * 9 + z * 3); return np.maximum(np.maximum(np.abs(q[:, 1] - y) - 0.022, np.abs(q[:, 0]) - 1.10), np.maximum(z - 1.12 - 0.02 * np.sin(q[:, 0] * 6), -0.05 - z)) * 0.6
    def cloth(p, N):
        q = R(p); u = np.where(np.abs(N[:, 1]) + 0 * q[:, 0] > -1, q[:, 0], q[:, 0]); r = np.hypot(q[:, 1], q[:, 2]); t = np.arctan2(q[:, 1], q[:, 2]); v = np.where(r > 0.60, q[:, 2], t * 0.56)
        w = 0.90 + 0.10 * np.sin(u * 150) * np.sin(v * 150); c = mix(A(0.62, 0.50, 0.34), A(0.97, 0.88, 0.70), np.clip(0.25 + fbm(q * 3.2, 4, 7), 0, 1)) * w[:, None]
        seam = np.minimum(np.abs(np.abs(u) - 0.37), 9); c *= (1 - 0.40 * sm(0.022, 0.008, np.abs(seam - 0.02)))[:, None]; st = sm(0.012, 0.004, np.abs(np.abs(seam) - 0.045)) * (np.sin(v * 70) > 0); c = mix(c, A(0.45, 0.27, 0.12), st * 0.75)
        end = np.abs(q[:, 0]) > 1.04; sp = ((r - 0.035 * t / np.pi) % 0.07) / 0.07; c = np.where((end & (r < 0.6))[:, None], c * (0.45 + 0.65 * np.sin(sp * np.pi))[:, None], c); return M(c, 0.05, 8)
    def ties(p): q = R(p); r = np.hypot(q[:, 1], q[:, 2]); d = np.full(len(p), 9.0, np.float32); return np.min(np.stack([np.hypot(r - 0.60, q[:, 0] - x) - 0.052 for x in (-0.62, -0.53, 0.53, 0.62)]), 0)
    knot = lambda p: np.min(np.stack([np.linalg.norm(R(p) - A(x, 0.52, 0.36), axis=1) - 0.095 for x in (-0.575, 0.575)]), 0)
    tail = lambda p: np.minimum(cap(R(p), (0.575, 0.50, 0.40), (0.78, 0.18, 0.66), 0.04), cap(R(p), (0.575, 0.50, 0.40), (0.42, 0.14, 0.68), 0.04))
    spc = (-0.78, -0.74, 0.98); sp = lambda p: np.minimum(cyl(p, (spc[0], -0.93, spc[2]), 0.24, 0.045, 0.02), cyl(p, (spc[0], -0.47, spc[2]), 0.24, 0.045, 0.02))
    yarn = lambda p: cyl(p, (spc[0], -0.70, spc[2]), 0.19, 0.20, 0.02) + 0.012 * np.sin(p[:, 1] * 90)
    ned = lambda p: cap(p, (-0.30, -0.89, 1.22), (0.66, -0.80, 1.06), 0.012, 0.034)
    render([(roll, cloth), (flap, cloth), (ties, rope), (knot, rope), (tail, rope), (sp, wood(0, 1, 3)), (yarn, lambda p, N: M(mix(A(0.42, 0.10, 0.07), A(0.78, 0.26, 0.16), 0.5 + 0.5 * np.sin(p[:, 1] * 90)), 0.1, 10)), (ned, iron)], 'segeltuch', -1.0, cam=(0, 2.4, 6.0), look=(0.02, -0.42, 0.15), fov=27, size=s)


def planken(s):
    """Bündel Schiffsplanken mit Tau, davor geschmiedete Nägel"""
    a = 0.50; R = lambda p: roty(p - A(0.0, 0, -0.12), a); parts = []
    for i, (x, y, z, rr, hw, l) in enumerate(((0.02, -0.86, 0.30, 0.02, 0.27, 1.40), (-0.04, -0.86, -0.27, -0.02, 0.26, 1.34), (0.05, -0.61, 0.27, -0.03, 0.26, 1.33), (-0.03, -0.61, -0.28, 0.02, 0.27, 1.41), (0.0, -0.36, 0.01, 0.05, 0.27, 1.37))):
        def d(p, x=x, y=y, z=z, rr=rr, hw=hw, l=l, i=i): q = roty(R(p) - A(x, y, z), rr); return box(q, (0, 0, 0), (l, 0.112, hw), 0.022) + 0.010 * fbm(q * A(1.6, 14, 14), 3, i)
        def m(p, N, x=x, y=y, z=z, rr=rr, i=i): return wood((-0.06, 0.10, 0.04, -0.10, 0.16)[i], 0, i * 2 + 1)(roty(R(p) - A(x, y, z), rr), roty(N, a + rr))
        parts.append((d, m))
    def loop(x0):
        def d(p): q = R(p); y, z = q[:, 1] + 0.62, q[:, 2]; w = np.where(q[:, 1] > -0.48, 0.30, 0.565); b = np.maximum(np.abs(y) - 0.385, np.abs(z) - 0.575); hull = np.maximum(b, (np.abs(z) * 0.72 + y * 0.70) - 0.505); return np.min(np.stack([np.hypot(np.abs(hull) * 0.9, q[:, 0] - x0 - o) - 0.048 for o in (-0.05, 0.05)]), 0) * 0.8
        return d
    parts += [(loop(-0.74), rope), (loop(0.70), rope), (lambda p: np.min(np.stack([np.linalg.norm(R(p) - A(x, -0.215, 0.10), axis=1) - 0.10 for x in (-0.74, 0.70)]), 0), rope)]
    def nails(p):
        d = np.full(len(p), 9.0, np.float32)
        for (x, z, w) in ((-0.55, 1.22, 0.3), (-0.12, 1.36, -0.5), (0.30, 1.16, 1.2)):
            q = roty(p - A(x, -0.95, z), w); d = np.minimum(d, np.minimum(cap(q, (-0.20, 0.0, 0), (0.17, 0.035, 0), 0.010, 0.030), ell(q, (0.19, 0.04, 0), (0.026, 0.075, 0.075))))
        return d
    parts.append((nails, iron)); render(parts, 'planken', -1.0, cam=(0, 2.7, 6.0), look=(0, -0.55, 0.1), fov=28, size=s)


def fajiessenz(s):
    """Sechskantiger Kristallflakon mit wirbelndem violettem Licht in silbernem Käfig, Sternstopfen"""
    pr = [(-0.86, 0.22), (-0.74, 0.46), (-0.20, 0.66), (0.22, 0.58), (0.50, 0.26), (0.60, 0.20), (0.82, 0.20), (0.86, 0.26), (0.92, 0.26)]; f = lathe(pr); body = lambda p: f(p, 6)
    silver = lambda p, N: M(mix(A(0.42, 0.42, 0.50), A(0.90, 0.88, 0.96), fbm(p * 9, 3, 2)), 1.1, 50, 0.85); R6 = PchipInterpolator(*np.array(pr).T)
    def cage(p):
        t = np.arctan2(p[:, 2], p[:, 0]); k = np.pi / 3; t2 = (np.round((t - k / 2) / k) * k + k / 2); y = np.clip(p[:, 1], -0.86, 0.60); r = R6(y).astype(np.float32) / np.cos(np.pi / 6) * 1.0
        d = np.linalg.norm(p - np.stack([np.cos(t2) * r, y, np.sin(t2) * r], 1), axis=1) - 0.036
        return np.minimum(d * 0.75, np.minimum(tor(p, (0, 0.62, 0), 0.235, 0.05), tor(p, (0, 0.89, 0), 0.265, 0.035)))
    def star(p):
        q = p - A(0, 1.22, 0); d = np.full(len(p), 9.0, np.float32)
        for v, l in (((0, 1, 0), 0.30), ((1, 0, 0), 0.21), ((0, 0, 1), 0.21), ((0.7, 0.7, 0), 0.13), ((0.7, -0.7, 0), 0.13)):
            v = A(*v); h = np.clip(q @ v, -l, l); d = np.minimum(d, (np.linalg.norm(q - h[:, None] * v, axis=1) - 0.085 * (1 - np.abs(h) / l) - 0.004) * 0.6)
        return d
    base = lathe([(-1.0, 0.50), (-0.95, 0.52), (-0.88, 0.40), (-0.82, 0.30), (-0.76, 0.34)])
    def gl(p, N): g = glass((0.36, 0.10, 0.82), 0.40, 0.55, (0.7, 0.6, 0.95), 1.0)(p, N); sp = sm(0.80, 0.90, vn(p * 13, 5)) * sm(0.42, 0.30, p[:, 1]); g['emit'] = A(1.0, 0.85, 1.0) * (1.3 * sp)[:, None] + A(0.62, 0.35, 1.0) * (0.5 * np.exp(-((p[:, 1] + 0.18) / 0.34) ** 2 - (p[:, 0] / 0.32) ** 2))[:, None]; return g
    render([(body, gl), (cage, silver), (base, silver), (star, lambda p, N: M(flat(len(p), (0.78, 0.62, 1.0)), 1.4, 80, 0.2, A(0.36, 0.20, 0.62)))], 'fajiessenz', -1.0, look=(0, 0.22, 0), fov=27, halo=((0.58, 0.30, 1.0), 0.5, 0.55, 0.36, 0.34), size=s)


JOBS = {f.__name__: f for f in (proviant, festmahl, kraftsaft, eisenhaut, falkenauge, segeltuch, planken, fajiessenz)}
if __name__ == '__main__':
    arg = [a for a in sys.argv[1:] if not a.startswith('--')]
    for k in (arg or JOBS): JOBS[k](128 if '--klein' in sys.argv else SIZE)
