# 4.9.8c-12: fünf turbulente VFX-Flipbooks (4 × 4 Bilder, 1024 × 1024 WebP) – echte 3D-Volumetrik statt kleiner Cycles-Formen.
#
#   py tools/blender/build_vfx_flipbooks.py [fire_roar smoke_plume ghost_wisp lightning_arc ember_burst] [--sheet]
#   (läuft auch in Blenders Python: blender --background --python tools/blender/build_vfx_flipbooks.py -- …; bpy wird nicht gebraucht)
#
# Jedes Bild ist ein Raymarching durch ein 3D-Dichtefeld (220 × 220 × 72 Proben; Rauschlagen höchstens ~4 Proben je Welle, sonst
# entstehen Locken-Muster durch Unterabtastung in der Tiefe): periodisches, bandbegrenztes 3D-Rauschen (Perlin-artig, aus
# gefiltertem Weißrauschen), mehrlagiges FBM, Domain-Warping mit höhenabhängiger Stärke, Emission/Absorption (Feuer, Geist, Feuerball) bzw.
# Streuung mit Selbstschatten (Rauch). Nahtlose Schleifen: jede Rauschlage wandert über die Schleife um ganze Kachel-Perioden, Formen laufen auf
# Kreisen (θ = 2π · Bild/16). Blitze sind verästelte Entladungen (Mittelpunkt-Verschiebung, dicker Stamm, Nebenäste, Korona).
#
# Datenkanäle statt Farbe (der Shader `VfxTurbulentFlipbookShader` färbt über eine 3-Stufen-HDR-Rampe je Effekt):
#   R = Hitze/Emission (Feuer, Geist, Blitz) bzw. Licht/Schatten (Rauch), 0 … 1
#   G = Dichte/Deckkraft, 0 … 1
#   B = Erosions-Schwelle (weiches Rauschen + Dichte): am Lebensende zerfällt das Teilchen zuerst an dünnen Stellen in gezackte Glut-Fetzen
# Verlustfrei (WebP lossless), damit kein Farb-Unterabtasten die Kanäle vermischt. Rand 18 px (7 %) je 256-px-Zelle, weich auf 0 gezogen.
import os, sys, json, math
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'vfx')
SHEET_DIR = os.path.join(ROOT, 'qa_tmp', '498c12_aaa_endgame_vfx')

ATLAS = 1024
GRID = 4
CELL = ATLAS // GRID          # 256
PAD = 18                      # 7 % von 256
INNER = CELL - 2 * PAD        # 220
FEATHER = 6
FRAMES = GRID * GRID
STEPS = 72
NV = 64                       # Kantenlänge des periodischen Rauschvolumens

# ------------------------------------------------------------------------------------------------ Rauschen

def make_volume(seed, k0):
    """periodisches, tiefpass-gefiltertes 3D-Rauschen (Std 1): Weißrauschen × Gauß-Tiefpass im Frequenzraum"""
    rng = np.random.default_rng(seed)
    w = rng.standard_normal((NV, NV, NV)).astype(np.float32)
    F = np.fft.fftn(w)
    k = np.fft.fftfreq(NV) * NV
    kx, ky, kz = np.meshgrid(k, k, k, indexing='ij')
    kr = np.sqrt(kx * kx + ky * ky + kz * kz)
    # Tiefpass (Perlin-artige Ballen); ein schmaler Bandpass ergab Labyrinth-/Locken-Muster
    band = np.exp(-(kr / k0) ** 2) * (1 - np.exp(-(kr / 1.2) ** 2))
    band[0, 0, 0] = 0
    v = np.real(np.fft.ifftn(F * band)).astype(np.float32)
    v /= v.std()
    return v


VOLS = {}


def vol(i):
    if i not in VOLS:
        VOLS[i] = make_volume(1234 + i * 77, 4.0)
    return VOLS[i]


def tri(V, x, y, z):
    """trilinear mit Hermite-Glättung, periodisch (Koordinaten in Kachel-Einheiten)"""
    N = V.shape[0]
    x = x * N; y = y * N; z = z * N
    x0 = np.floor(x); y0 = np.floor(y); z0 = np.floor(z)
    fx = (x - x0).astype(np.float32); fy = (y - y0).astype(np.float32); fz = (z - z0).astype(np.float32)
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz)
    x0 = x0.astype(np.int64) % N; y0 = y0.astype(np.int64) % N; z0 = z0.astype(np.int64) % N
    x1 = (x0 + 1) % N; y1 = (y0 + 1) % N; z1 = (z0 + 1) % N
    F = V.ravel()

    def g(a, b, c):
        return F[(a * N + b) * N + c]
    c00 = g(x0, y0, z0) + (g(x1, y0, z0) - g(x0, y0, z0)) * fx
    c10 = g(x0, y1, z0) + (g(x1, y1, z0) - g(x0, y1, z0)) * fx
    c01 = g(x0, y0, z1) + (g(x1, y0, z1) - g(x0, y0, z1)) * fx
    c11 = g(x0, y1, z1) + (g(x1, y1, z1) - g(x0, y1, z1)) * fx
    c0 = c00 + (c10 - c00) * fy
    c1 = c01 + (c11 - c01) * fy
    return c0 + (c1 - c0) * fz


def fbm(V, x, y, z, base, octaves, scroll, t, gain=0.5, lac=2.0, off=0.0):
    """FBM; Lage i wandert über die Schleife um `scroll[i]` ganze Perioden nach oben (y) – nahtlos"""
    s = 0.0; a = 1.0; f = base; norm = 0.0
    for i in range(octaves):
        sc = scroll[min(i, len(scroll) - 1)]
        s = s + a * tri(V, x * f + off + i * 0.37, y * f - sc * t + i * 0.19, z * f + i * 0.53)
        norm += a; a *= gain; f *= lac
    return s / norm


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------------------------------------ Raster

def grid():
    """Bild-Raster (Zeile 0 = oben) × Tiefe: X, Y in [-1, 1] über die Innenfläche, Z in [-1, 1]"""
    lin = np.linspace(-1, 1, INNER, dtype=np.float32)
    zl = np.linspace(-1, 1, STEPS, dtype=np.float32)
    Y, X, Z = np.meshgrid(-lin, lin, zl, indexing='ij')
    return X, Y, Z


def march_emit(dens, temp, sa=2.6, ke=3.4):
    """Emission/Absorption von vorn (Z = +1) nach hinten: Hitze R, Deckkraft G"""
    dz = 2.0 / STEPS
    T = np.ones(dens.shape[:2], np.float32)
    L = np.zeros(dens.shape[:2], np.float32)
    for k in range(STEPS - 1, -1, -1):
        d = dens[..., k]
        L += T * temp[..., k] * d * dz * ke
        T *= np.exp(-sa * d * dz)
    heat = 1 - np.exp(-L * 1.15)
    return heat, 1 - T


def march_scatter(dens, sigma=5.0, amb=0.08):
    """Streuung mit Selbstschatten (Licht oben links vorn): Licht R, Deckkraft G"""
    dz = 2.0 / STEPS
    dy = 2.0 / INNER
    # optische Tiefe zum Licht: von oben (Zeile 0) und von links aufsummiert
    od = np.cumsum(dens, axis=0) * dy * 0.7 + np.cumsum(dens, axis=1) * dy * 0.35
    # und von vorn (der Betrachter steht im Licht-Halbraum)
    od += np.cumsum(dens[..., ::-1], axis=2)[..., ::-1] * dz * 0.25
    lit = amb + (1 - amb) * np.exp(-od * 1.7)
    T = np.ones(dens.shape[:2], np.float32)
    C = np.zeros(dens.shape[:2], np.float32)
    for k in range(STEPS - 1, -1, -1):
        a = 1 - np.exp(-sigma * dens[..., k] * dz)
        C += T * a * lit[..., k]
        T *= 1 - a
    op = 1 - T
    shade = np.where(op > 1e-3, C / np.maximum(op, 1e-3), 0)
    return np.clip(shade, 0, 1), op


def erosion_field(op, f, seed):
    """Erosions-Schwelle: weiches 2D-Rauschen (aus dem Volumen geschnitten) + Dichte"""
    lin = np.linspace(-1, 1, INNER, dtype=np.float32)
    Y, X = np.meshgrid(-lin, lin, indexing='ij')
    th = 2 * math.pi * f / FRAMES
    n = fbm(vol(3), X, Y, np.full_like(X, 0.13 * seed), 1.1, 3, [1, 2, 3], f / FRAMES, off=0.1 * math.cos(th))
    n = 0.5 + 0.5 * np.clip(n / 1.6, -1, 1)
    return np.clip(0.45 * n + 0.55 * np.sqrt(np.clip(op, 0, 1)), 0, 1)


# ------------------------------------------------------------------------------------------------ Effekte

def fire_roar(f):
    X, Y, Z = grid()
    t = f / FRAMES
    th = 2 * math.pi * t
    yn = (Y + 1) * 0.5
    # Domain-Warping: wächst mit der Höhe (oben züngelt es, am Becken ist es geschlossen)
    amp = 0.08 + 0.62 * yn ** 1.3
    wx = fbm(vol(1), X, Y, Z, 0.45, 2, [1, 2], t, off=0.0)
    wy = fbm(vol(1), X, Y, Z, 0.45, 2, [1, 2], t, off=0.31)
    wz = fbm(vol(2), X, Y, Z, 0.45, 2, [1, 2], t, off=0.67)
    xw = X + wx * amp
    yw = Y + wy * amp * 0.45
    zw = Z + wz * amp
    # schräge, sich windende Mittellinie (asymmetrisch, läuft auf einem Kreis)
    xc = (0.16 * np.sin(th + 2.4 * yn * math.pi) + 0.10 * np.sin(2 * th - 1.3 * yn * math.pi + 1.1)) * yn ** 1.2 + 0.08 * yn
    zc = 0.12 * np.cos(th + 1.9 * yn * math.pi) * yn
    r = 0.66 * (1 - np.clip(yn, 0, 0.98)) ** 0.9 + 0.05
    r = r * (1 + 0.16 * np.sin(5.0 * yn * math.pi - 2 * th))
    dist = np.sqrt((xw - xc) ** 2 + ((zw - zc) * 1.15) ** 2) / r
    shape = 1 - dist
    n = fbm(vol(0), xw, yw, zw, 0.5, 3, [1, 2, 3], t, gain=0.5)
    # züngelnde Schleier: gestrecktes, rücken-förmiges Rauschen oben
    rid = 1 - np.abs(fbm(vol(2), xw * 1.3, yw * 0.5, zw * 1.3, 0.55, 2, [2, 3], t))
    d = shape * 1.5 + n * 0.85 + (rid - 0.55) * 0.5 * yn - 0.3
    d = d * smooth(-0.97, -0.80, Y) * smooth(1.0, 0.86, Y)
    dens = np.clip(d, 0, None) ** 1.15 * 5.0
    temp = np.clip(shape * 1.3 + n * 0.45 + 0.05, 0, 1) ** 1.6 * (1.1 - 0.75 * yn)
    heat, op = march_emit(dens, temp, sa=2.2, ke=3.0)
    return heat, op


def smoke_plume(f):
    X, Y, Z = grid()
    t = f / FRAMES
    th = 2 * math.pi * t
    rng = np.random.default_rng(21)
    field = np.full(X.shape, -1.0, np.float32)
    # wogende Wolkenballen (rollen auf kleinen Kreisen), unten kleiner, oben breiter
    puffs = [(-0.30, -0.48, 0.0, 0.44), (0.28, -0.42, 0.1, 0.40), (0.02, -0.05, -0.1, 0.50), (-0.42, 0.22, 0.05, 0.42),
             (0.40, 0.18, -0.05, 0.44), (-0.08, 0.48, 0.1, 0.42), (0.30, 0.55, 0.0, 0.34), (-0.50, -0.05, 0.0, 0.32)]
    for j, (cx, cy, cz, rr) in enumerate(puffs):
        ph = rng.uniform(0, 2 * math.pi)
        cx2 = cx + 0.07 * math.cos(th + ph)
        cy2 = cy + 0.06 * math.sin(th + ph * 1.3)
        cz2 = cz + 0.06 * math.sin(th + ph)
        rr2 = rr * (1 + 0.07 * math.sin(th * 1 + ph * 2))
        dd = 1 - np.sqrt((X - cx2) ** 2 + (Y - cy2) ** 2 + (Z - cz2) ** 2) / rr2
        field = np.maximum(field, dd)
    w = fbm(vol(1), X, Y, Z, 0.5, 2, [1, 1], t)
    n = fbm(vol(0), X + w * 0.25, Y + w * 0.12, Z, 0.55, 3, [1, 1, 2], t, gain=0.45)
    billow = 1 - np.abs(fbm(vol(2), X + w * 0.2, Y, Z, 0.7, 2, [1, 2], t, gain=0.45))
    d = field * 1.9 + n * 0.32 + (billow - 0.6) * 0.5 - 0.02
    d = d * smooth(-1.0, -0.86, Y) * smooth(1.0, 0.86, Y) * smooth(1.0, 0.86, np.abs(X))
    dens = np.clip(d, 0, None) * 6.5
    shade, op = march_scatter(dens)
    return shade, op


def ghost_wisp(f):
    X, Y, Z = grid()
    t = f / FRAMES
    th = 2 * math.pi * t
    wx = fbm(vol(1), X, Y, Z, 0.5, 2, [1, 2], t)
    wz = fbm(vol(2), X, Y, Z, 0.5, 2, [1, 2], t)
    xw = X + wx * 0.12
    zw = Z + wz * 0.12
    dens = np.zeros(X.shape, np.float32)
    # drei sich windende Schleier (Phasen versetzt, unterschiedliche Wellenzahl)
    for i, (A, k, ph, wd) in enumerate([(0.62, 1.35, 0.0, 0.055), (0.48, 1.9, 2.1, 0.04), (0.7, 1.05, 4.0, 0.05), (0.35, 2.6, 1.0, 0.03), (0.55, 2.2, 5.1, 0.035)]):
        xi = A * np.sin(k * Y * math.pi * 0.5 + th + ph) * (0.75 + 0.25 * np.cos(Y * 2.1 + ph))
        zi = 0.35 * np.cos(k * Y * 1.4 + th * 1 + ph)
        dens += np.exp(-((xw - xi) / wd) ** 2) * np.exp(-((zw - zi) / 0.22) ** 2) * (0.6 + 0.4 * math.sin(th + i * 1.7) ** 2)
    rid = 1 - np.abs(fbm(vol(0), xw * 2.2, Y * 0.45, zw * 1.2, 0.55, 2, [2, 3], t))
    fil = rid ** 4
    env = smooth(-0.98, -0.62, Y) * smooth(0.98, 0.55, Y)
    haze = np.clip(fbm(vol(3), X, Y, Z, 0.6, 3, [1, 2, 3], t) * 0.5 + 0.12, 0, None) * smooth(1.0, 0.55, np.sqrt(X * X + Y * Y))
    d = (dens * (0.75 + 1.2 * fil) + haze * 0.1) * env
    temp = np.clip(0.18 + 1.1 * fil * np.clip(dens, 0, 1.2), 0, 1)
    heat, op = march_emit(d * 2.2, temp, sa=1.5, ke=2.6)
    return heat, op


# ---- Blitze (2D)

def bolt(a, b, depth, rng, jag):
    """Mittelpunkt-Verschiebung von a nach b (Liste von Punkten)"""
    pts = [a, b]
    for _ in range(depth):
        nxt = [pts[0]]
        for p, q in zip(pts[:-1], pts[1:]):
            mx, my = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
            dx, dy = q[0] - p[0], q[1] - p[1]
            L = math.hypot(dx, dy)
            o = float(np.clip(rng.normal(), -2, 2)) * jag * L
            nxt += [(float(np.clip(mx - dy / L * o, -0.88, 0.88)), float(np.clip(my + dx / L * o, -0.9, 0.9))), q]
        pts = nxt
    return pts


def seg_dist(X, Y, pts):
    d = np.full(X.shape, 1e9, np.float32)
    for p, q in zip(pts[:-1], pts[1:]):
        px, py = p; qx, qy = q
        vx, vy = qx - px, qy - py
        l2 = vx * vx + vy * vy + 1e-9
        u = np.clip(((X - px) * vx + (Y - py) * vy) / l2, 0, 1)
        d = np.minimum(d, np.hypot(X - px - u * vx, Y - py - u * vy))
    return d


def lightning_arc(f):
    lin = np.linspace(-1, 1, INNER, dtype=np.float32)
    Y, X = np.meshgrid(-lin, lin, indexing='ij')
    rng = np.random.default_rng(900 + f * 13)
    core = np.zeros(X.shape, np.float32)
    glow = np.zeros(X.shape, np.float32)
    x0 = rng.uniform(-0.25, 0.25)
    x1 = rng.uniform(-0.3, 0.3)
    trunk = bolt((x0, -0.9), (x1, 0.9), 7, rng, 0.2)
    px = 2.0 / INNER
    dt = seg_dist(X, Y, trunk)
    core = np.maximum(core, np.exp(-(dt / (4.6 * px)) ** 2))
    glow += np.exp(-dt / (16 * px))
    # Nebenäste: vom Stamm schräg nach außen, teils weiter verzweigt
    for i in range(rng.integers(4, 7)):
        k = rng.integers(6, len(trunk) - 8)
        sx, sy = trunk[k]
        side = -1 if rng.random() < 0.5 else 1
        ex = np.clip(sx + side * rng.uniform(0.45, 0.85), -0.86, 0.86)
        ey = np.clip(sy + rng.uniform(-0.15, 0.45), -0.88, 0.9)
        br = bolt((sx, sy), (ex, ey), 5, rng, 0.24)
        db = seg_dist(X, Y, br)
        core = np.maximum(core, 0.85 * np.exp(-(db / (2.2 * px)) ** 2))
        glow += 0.55 * np.exp(-db / (11 * px))
        if rng.random() < 0.7:
            k2 = rng.integers(2, len(br) - 3)
            bx, by = br[k2]
            tw = bolt((bx, by), (np.clip(bx + side * rng.uniform(0.15, 0.4), -0.9, 0.9), np.clip(by + rng.uniform(-0.3, 0.3), -0.9, 0.9)), 4, rng, 0.25)
            dtw = seg_dist(X, Y, tw)
            core = np.maximum(core, 0.6 * np.exp(-(dtw / (1.5 * px)) ** 2))
            glow += 0.3 * np.exp(-dtw / (8 * px))
    # Korona: weiter, flackernder Schein ums Ganze
    n = fbm(vol(3), X, Y, np.full_like(X, 0.21 * f), 1.4, 3, [1, 2, 3], 0)
    glow = glow * (0.8 + 0.35 * n)
    heat = np.clip(core * 1.0 + glow * 0.18, 0, 1)
    op = np.clip(core + glow * 0.55, 0, 1)
    return heat, op


def ember_burst(f):
    X, Y, Z = grid()
    k = f / (FRAMES - 1)
    rad = 0.42 + 0.2 * (1 - (1 - k) ** 2.2)
    w = fbm(vol(1), X, Y, Z, 0.55, 2, [0, 0], 0, off=0.17 * f)
    xw = X + w * 0.25; yw = Y + w * 0.2 - 0.06 * k; zw = Z + w * 0.25
    R = np.sqrt(xw * xw + yw * yw + zw * zw)
    n = fbm(vol(0), xw * (1 - 0.3 * k), yw * (1 - 0.3 * k), zw, 0.7, 3, [0, 0, 0], 0, off=0.05 * f)
    bil = 1 - np.abs(fbm(vol(2), xw, yw, zw, 0.9, 2, [0, 0], 0, off=0.03 * f))
    lobe = 1 + 0.22 * fbm(vol(3), xw / (R + 0.05) * 0.3, yw / (R + 0.05) * 0.3, zw / (R + 0.05) * 0.3, 1.0, 2, [0, 0], 0, off=0.11 * f)
    lobe = np.clip(lobe, 0.78, 1.32)
    shell = 1 - R / (rad * lobe)
    # Feuerball: dichte, wogende Kugel; später hohl (der Kern verglüht) und zerrissen
    hollow = smooth(0.25 + 0.5 * k, 0.9, shell) * k * 0.9
    d = shell * 1.4 + n * 0.55 + (bil - 0.6) * 0.5 - hollow
    # Druckwelle: Ring in der Bildebene (leicht geneigt), läuft voraus und verblasst
    rs = 0.52 + 0.3 * k ** 0.7
    ring = np.exp(-((np.sqrt(X * X + (Y * 1.08) ** 2) - rs) / (0.045 + 0.05 * k)) ** 2) * np.exp(-(Z / 0.18) ** 2) * (1 - 0.7 * k)
    d = np.maximum(d, 0) + ring * (0.9 + 0.6 * n)
    d = d * smooth(1.0, 0.9, np.abs(X)) * smooth(1.0, 0.9, np.abs(Y))
    dens = np.clip(d, 0, None) * 4.4
    temp = np.clip((shell * 1.3 + n * 0.4 + 0.2) * (1.2 - 0.95 * k) ** 1.4 + ring * 0.7 * (1 - k), 0, 1)
    heat, op = march_emit(dens, temp, sa=2.4, ke=2.7)
    # Glutfunken: Streifen nach außen
    lin = np.linspace(-1, 1, INNER, dtype=np.float32)
    Y2, X2 = np.meshgrid(-lin, lin, indexing='ij')
    rng = np.random.default_rng(77)
    sp = np.zeros(X2.shape, np.float32)
    px = 2.0 / INNER
    for i in range(46):
        ang = rng.uniform(0, 2 * math.pi)
        r0 = rng.uniform(0.25, 0.5) + (0.38 + rng.uniform(0, 0.12)) * (1 - (1 - k) ** 1.6)
        L = 0.07 + 0.12 * (1 - k)
        r0 = min(r0, 0.9)
        a = (math.cos(ang) * (r0 - L), math.sin(ang) * (r0 - L))
        b = (math.cos(ang) * r0, math.sin(ang) * r0)
        dd = seg_dist(X2, Y2, [a, b])
        sp = np.maximum(sp, np.exp(-(dd / (1.7 * px)) ** 2) * (1 - 0.6 * k) * rng.uniform(0.6, 1))
    heat = np.maximum(heat, sp)
    op = np.maximum(op, sp)
    return heat, op


EFFECTS = {
    'fire_roar': {'fn': fire_roar, 'fps': 24, 'loop': True, 'mode': 'add', 'palette': 'hellfire'},
    'smoke_plume': {'fn': smoke_plume, 'fps': 14, 'loop': True, 'mode': 'smoke', 'palette': 'smoke'},
    'ghost_wisp': {'fn': ghost_wisp, 'fps': 14, 'loop': True, 'mode': 'add', 'palette': 'ghostfire'},
    'lightning_arc': {'fn': lightning_arc, 'fps': 20, 'loop': True, 'mode': 'add', 'palette': 'storm'},
    'ember_burst': {'fn': ember_burst, 'fps': 24, 'loop': False, 'mode': 'add', 'palette': 'hellfire'},
}


# ------------------------------------------------------------------------------------------------ Atlas

def feather_mask():
    yy, xx = np.mgrid[0:INNER, 0:INNER].astype(np.float32)
    d = np.minimum(np.minimum(xx, INNER - 1 - xx), np.minimum(yy, INNER - 1 - yy))
    m = np.clip(d / FEATHER, 0, 1)
    return m * m * (3 - 2 * m)


def frame_stats(op_cell):
    m = op_cell > 0.05
    cover = float(m.mean())
    if not m.any():
        return {'cover': 0, 'extent': 0, 'w': 0, 'h': 0, 'edge': 0, 'peak': 0}
    ys, xs = np.nonzero(m)
    w = (xs.max() - xs.min() + 1) / CELL
    h = (ys.max() - ys.min() + 1) / CELL
    e = op_cell
    edge = max(float(e[:3].max()), float(e[-3:].max()), float(e[:, :3].max()), float(e[:, -3:].max()))
    return {'cover': round(cover, 3), 'extent': round(float(max(w, h)), 3), 'w': round(float(w), 3), 'h': round(float(h), 3),
            'edge': round(edge, 4), 'peak': round(float(e.max()), 3)}


def render_frame(args):
    name, f = args
    E = EFFECTS[name]
    R, G = E['fn'](f)
    mask = feather_mask()
    G = np.clip(G, 0, 1) * mask
    R = np.clip(R, 0, 1) * mask
    B = erosion_field(G, f, len(name)) * np.where(G > 0.004, 1, 0)
    return f, R.astype(np.float32), G.astype(np.float32), B.astype(np.float32)


def build(name, pool):
    from PIL import Image
    E = EFFECTS[name]
    atlas = np.zeros((ATLAS, ATLAS, 3), np.float32)
    stats = [None] * FRAMES
    res = pool.map(render_frame, [(name, f) for f in range(FRAMES)]) if pool else [render_frame((name, f)) for f in range(FRAMES)]
    for f, R, G, B in res:
        r, c = divmod(f, GRID)
        y0, x0 = r * CELL + PAD, c * CELL + PAD
        atlas[y0:y0 + INNER, x0:x0 + INNER, 0] = R
        atlas[y0:y0 + INNER, x0:x0 + INNER, 1] = G
        atlas[y0:y0 + INNER, x0:x0 + INNER, 2] = B
        stats[f] = frame_stats(atlas[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL, 1])
    img = Image.fromarray(np.clip(atlas * 255 + 0.5, 0, 255).astype(np.uint8), 'RGB')
    path = os.path.join(OUT, 'vfx_flipbook_%s.webp' % name)
    img.save(path, 'WEBP', lossless=True, quality=100, method=6)
    print('== %s: %d KB, Deckung %s, Ausdehnung %s, Rand max %s' % (name, os.path.getsize(path) // 1024, [s['cover'] for s in stats],
          [s['extent'] for s in stats], max(s['edge'] for s in stats)))
    return {'file': 'vfx_flipbook_%s.webp' % name, 'cols': GRID, 'rows': GRID, 'frames': FRAMES, 'fps': E['fps'], 'loop': E['loop'],
            'blendMode': 'additive' if E['mode'] == 'add' else 'premultiplied', 'channels': 'R=heat|light G=density B=erosion',
            'mode': E['mode'], 'palette': E['palette'], 'tintable': True, 'cell': CELL, 'padding': PAD,
            'order': 'row-major-top-left', 'stats': stats}


# ------------------------------------------------------------------------------------------------ Kontaktblatt (Selbst-Abnahme)

PAL = {
    'hellfire': [(2.6, 2.1, 1.3), (1.6, 0.55, 0.08), (0.32, 0.035, 0.01)],
    'ghostfire': [(1.5, 2.6, 2.2), (0.1, 1.25, 0.8), (0.14, 0.02, 0.28)],
    'storm': [(2.5, 2.7, 3.2), (0.35, 0.85, 2.1), (0.28, 0.06, 0.55)],
    'smoke': [(0.62, 0.6, 0.57), (0.3, 0.29, 0.28), (0.07, 0.07, 0.075)],
}


def ramp(pal, h):
    c, m, e = [np.array(x, np.float32) for x in PAL[pal]]
    h = h[..., None]
    lo = e + (m - e) * np.clip(h * 2, 0, 1)
    hi = m + (c - m) * np.clip(h * 2 - 1, 0, 1)
    return np.where(h < 0.5, lo, hi)


def contact_sheet():
    from PIL import Image
    os.makedirs(SHEET_DIR, exist_ok=True)
    rows = []
    for name, E in EFFECTS.items():
        a = np.asarray(Image.open(os.path.join(OUT, 'vfx_flipbook_%s.webp' % name)).convert('RGB'), np.float32) / 255
        R, G = a[..., 0], a[..., 1]
        bg = np.zeros(a.shape, np.float32) + np.array([0.05, 0.055, 0.07], np.float32)
        if E['mode'] == 'smoke':
            bg = bg + np.array([0.28, 0.33, 0.4], np.float32)  # Himmel hinter dem Rauch
            col = ramp('smoke', R) * 1.25
            out = bg * (1 - G[..., None]) + col * G[..., None]
        else:
            out = bg + ramp(E['palette'], R) * G[..., None]
        out = out / (1 + out)  # Reinhard, damit HDR-Kerne nicht platt weiß werden
        out = np.clip(out * 1.6, 0, 1) ** (1 / 2.2)
        img = Image.fromarray((out * 255).astype(np.uint8)).resize((640, 640), Image.LANCZOS)
        rows.append(img)
    sheet = Image.new('RGB', (640 * 5 + 40, 640 + 20), (12, 12, 16))
    for i, im in enumerate(rows):
        sheet.paste(im, (10 + i * 648, 10))
    p = os.path.join(SHEET_DIR, 'contact.jpg')
    sheet.save(p, quality=88)
    print('== Kontaktblatt:', p)


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    names = [a for a in args if a in EFFECTS] or list(EFFECTS)
    if args == ['--sheet']:
        contact_sheet()
        return
    man_path = os.path.join(OUT, 'manifest.json')
    man = json.load(open(man_path, encoding='utf-8')) if os.path.exists(man_path) else {}
    man['version'] = 2
    man.setdefault('atlases', {})
    pool = None
    try:
        import multiprocessing as mp
        pool = mp.Pool(min(8, os.cpu_count() or 2))
    except Exception:
        pool = None
    try:
        for n in names:
            man['atlases'][n] = build(n, pool)
    finally:
        if pool:
            pool.close()
    with open(man_path, 'w', encoding='utf-8') as fh:
        json.dump(man, fh, indent=1, ensure_ascii=False)
    print('== manifest:', man_path)
    contact_sheet()


if __name__ == '__main__':
    main()
