# Update 6.0: Bilderfolgen der Seeschlacht und der Landgefechte – gleiche Bauart und Kanäle wie `build_vfx_flipbooks.py` (4 × 4 Bilder, R/G/B = Daten).
#
#   py tools/blender/build_vfx_battle.py [water_column earth_burst muzzle_jet water_ring foam_whirl ground_signs smoke_volume particle_atlas ground_decals] [--sheet] [--quick]
#
# Wassersäule und Erdfontäne sind echte Teilchen-Simulationen: mehrere hunderttausend Tropfen bzw. Erdkrumen fliegen ballistisch mit
# Luftwiderstand, werden mit Bewegungsunschärfe in ein 3D-Dichtefeld gestreut und mit Selbstschatten durchstrahlt. Die Zeit der Bilder läuft
# nicht gleichmäßig (`EASE`): der schnelle Aufstieg bekommt mehr Bilder als der langsame Zusammenbruch, der Pool rechnet dieselbe Kurve.
import os, sys, math, json
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_vfx_flipbooks as B  # noqa: E402
from build_vfx_flipbooks import vol, tri, fbm, smooth, march_emit, march_scatter, seg_dist, bolt, INNER, FRAMES, STEPS, CELL, PAD, OUT, ROOT  # noqa: E402

SHEET_DIR = os.path.join(ROOT, 'qa_tmp', '600_aaa_masterwork', 'vfx', 'blaetter')
QUICK = '--quick' in sys.argv
#: Zeitkurve der Einmal-Folgen: Bild f liegt bei Zeit T · (f/15)^EASE; der Pool liest also Bild 15 · k^(1/EASE)
EASE = 1.6
PI2 = 2 * math.pi


def rngs(s):
    return np.random.default_rng(s)


def sim_time(f, T, t0=0.03):
    return t0 + (T - t0) * (f / (FRAMES - 1)) ** EASE


def fly(p0, v0, birth, t, g, k):
    """Bahn mit linearem Luftwiderstand k (je Teilchen) und Schwere g; vor der Geburt am Ort"""
    a = np.maximum(0.0, t - birth)
    h = (1 - np.exp(-k * a)) / k
    p = np.empty_like(p0)
    p[:, 0] = p0[:, 0] + v0[:, 0] * h
    p[:, 2] = p0[:, 2] + v0[:, 2] * h
    p[:, 1] = p0[:, 1] + (v0[:, 1] + g / k) * h - g / k * a
    return p, a


def splat(vols, p, w, W, H, base, subs):
    """Teilchen in das Dichtefeld [Zeile (0 = oben), Spalte, Tiefe] streuen; W = halbe Breite, H = Höhe (m), base = Wasserlinie als Anteil von unten"""
    D = STEPS
    ix = (p[:, 0] / W * 0.5 + 0.5) * (INNER - 1)
    iy = (1 - (base + p[:, 1] / H * (1 - base) * 0.97)) * (INNER - 1)
    iz = (p[:, 2] / W * 0.5 + 0.5) * (D - 1)
    ok = (ix >= 0) & (ix < INNER - 1) & (iy >= 0) & (iy < INNER - 1) & (iz >= 0) & (iz < D - 1)
    ii = (iy[ok].astype(np.int64) * INNER + ix[ok].astype(np.int64)) * D + iz[ok].astype(np.int64)
    vols += np.bincount(ii, weights=w[ok] / subs, minlength=INNER * INNER * D)


def tilt(p, k=0.2):
    """Blick leicht von oben: Vorderes steht tiefer, der Fuß wird eine Ellipse statt einer geraden Schnittkante"""
    q = p.copy(); q[:, 1] -= k * p[:, 2]; return q


def lumps(rng, n, count):
    """n Teilchen auf `count` ungleich große Stränge verteilen"""
    wt = rng.gamma(1.4, 1.0, count)
    return rng.choice(count, size=n, p=wt / wt.sum())


def swirl(p, a, scale, amp, power, lift=0.0):
    q = p / scale
    s = (amp * np.minimum(a, 2.2) ** power)[:, None]
    return p + np.stack([tri(vol(1), q[:, 0], q[:, 1], q[:, 2]), 0.75 * tri(vol(2), q[:, 0] + 0.4, q[:, 1], q[:, 2]) + lift, tri(vol(3), q[:, 0], q[:, 1] + 0.3, q[:, 2])], 1) * s


# ------------------------------------------------------------------------------------------------ Wassersäule

def scatter(d, sigma, light=0.4, amb=0.1):
    """wie `march_scatter`, aber das Licht dringt tiefer ein (`light` < 1): Formen im Inneren bleiben lesbar statt gleichmäßig grau"""
    dz, dy = 2.0 / STEPS, 2.0 / INNER; q = d * light
    od = np.cumsum(q, axis=0) * dy * 0.8 + np.cumsum(q, axis=1) * dy * 0.6 + np.cumsum(q[..., ::-1], axis=2)[..., ::-1] * dz * 0.5
    lit = amb + (1 - amb) * np.exp(-od * 1.7)
    T = np.ones(d.shape[:2], np.float32); C = np.zeros(d.shape[:2], np.float32)
    for k in range(STEPS - 1, -1, -1):
        a = 1 - np.exp(-sigma * d[..., k] * dz); C += T * a * lit[..., k]; T *= 1 - a
    op = 1 - T
    return np.where(op > 1e-3, C / np.maximum(op, 1e-3), 0), op


def ligaments(u, s, seed, freq=5.0):
    """Stränge reißen zu Bändern und Klumpen: Gewicht entlang des Strangs (u) aus Rauschen je Strang"""
    n = tri(vol(seed), u * freq / 16 + 0.137 * s, 0.61 * s, np.full_like(u, 0.29) * s)
    return np.clip(0.25 + 1.5 * smooth(-0.6, 1.1, n), 0, 1.6)


def water_column(f):
    """Einschlag einer Kugel: schlanker Kern aus vielen reißenden Strahlen, niedriger Kranz aus dünnen Fingern, einzelne Tropfen, Sprühnebel"""
    T, G = 2.5, 9.81
    W, H, base = 4.7, 13.0, 0.10            # halbe Breite, Höhe (m); Seitenverhältnis des Vierecks 1 : 1,4
    t = sim_time(f, T, 0.05)
    N = 160000 if QUICK else 420000
    rng = rngs(41)
    P, V, Bt, K, M, S = [], [], [], [], [], []

    def add(p, v, b, k, m, s):
        P.append(p); V.append(v); Bt.append(b); K.append(k); M.append(m); S.append(s)
    # 1. Kern: viele dünne Strahlen, in der Mitte am höchsten, jeder läuft in eine Spitze aus
    n = int(N * 0.40); ns = 210; s = lumps(rng, n, ns)
    ang = np.arange(ns) * 2.39996 + rng.uniform(-0.3, 0.3, ns); lean = np.abs(rng.normal(0, 0.115, ns)); top = np.clip(1.06 - 3.1 * lean, 0.2, 1.0) * rng.uniform(0.3, 1.0, ns)
    u = rng.random(n) ** 0.8; wd = rng.uniform(0.004, 0.017, ns)[s] * (0.5 + u)
    sp = 17.4 * top[s] * (0.2 + 0.8 * u)
    dx = np.sin(lean[s]) * np.cos(ang[s]) + rng.normal(0, 1, n) * wd; dz = np.sin(lean[s]) * np.sin(ang[s]) + rng.normal(0, 1, n) * wd
    r0 = 0.36 * np.sqrt(rng.random(ns))[s]; a0 = ang[s] + rng.normal(0, 0.15, n)
    add(np.stack([r0 * np.cos(a0), np.zeros(n), r0 * np.sin(a0)], 1), np.stack([dx * sp, sp, dz * sp], 1), 0.16 * rng.random(n) * (1 - u), 0.14 + rng.random(n) * 0.12, 0.95 * ligaments(u, s, 1) * (1.15 - 0.55 * u), u * 9 + s * 1.37)
    # 2. Kranz: Wasserlamelle, die in viele ungleich lange, dünne Finger zerreißt (Wurfweite unter dem Bildrand)
    n = int(N * 0.25); nc = 128; s = lumps(rng, n, nc)
    ang = rng.uniform(0, PI2, nc); els = np.clip(rng.normal(1.12, 0.17, nc), 0.72, 1.45); fast = rng.uniform(0.45, 1.0, nc) ** 0.8 * np.sqrt(G * 3.9 / np.maximum(np.sin(2 * els), 0.45))
    u = rng.random(n) ** 0.8; th = ang[s] + rng.normal(0, 1, n) * (0.05 * (1 - u) + 0.012); el = els[s] + rng.normal(0, 0.016, n) - 0.12 * (1 - u); sp = fast[s] * (0.25 + 0.75 * u)
    add(np.stack([0.55 * np.cos(th), np.zeros(n), 0.55 * np.sin(th)], 1), np.stack([np.cos(el) * np.cos(th) * sp, np.sin(el) * sp, np.cos(el) * np.sin(th) * sp], 1), 0.08 * rng.random(n), np.full(n, 0.3), 0.62 * ligaments(u, s, 2, 8.0) * (1.15 - 0.7 * u), u * 11 + s * 2.11)
    # 3. feiner Sprühnebel: stark gebremst, steigt mit und treibt als Schleier
    n = int(N * 0.19); u = rng.random(n); th = rng.uniform(0, PI2, n); sp = 16.0 * u ** 0.7; sd = rng.normal(0, 1.0, n)
    add(np.stack([0.5 * np.cos(th), np.zeros(n), 0.5 * np.sin(th)], 1), np.stack([np.cos(th) * sd, sp, np.sin(th) * sd], 1), 0.25 * rng.random(n), rng.uniform(0.9, 2.2, n), np.full(n, 0.12), u * 0)
    # 4. Fußwulst: Schaum, der am Fuß auseinanderläuft und beim Rückfall neu aufspritzt
    n = N - sum(len(x) for x in M); th = rng.uniform(0, PI2, n); late = rng.random(n) < 0.6
    sp = np.where(late, rng.uniform(0.8, 4.4, n), rng.uniform(1.2, 3.2, n)); el = rng.uniform(0.3, 1.35, n); rr = np.where(late, 1.5, 0.6) * np.sqrt(rng.random(n))
    add(np.stack([rr * np.cos(th), np.zeros(n), rr * np.sin(th)], 1), np.stack([np.cos(el) * np.cos(th) * sp, np.sin(el) * sp * 1.15, np.cos(el) * np.sin(th) * sp], 1),
        np.where(late, rng.uniform(0.8, 2.0, n), 0.12 * rng.random(n)), np.full(n, 0.6), np.full(n, 0.55), th * 5 + rr * 3)
    P = np.concatenate(P); V = np.concatenate(V); Bt = np.concatenate(Bt); K = np.concatenate(K); M = np.concatenate(M); S = np.concatenate(S)
    # Fäden reißen im Flug zu Perlen: feines Muster entlang des Strahls, das erst mit dem Alter durchschlägt
    bead = np.clip(0.1 + 2.1 * smooth(-0.35, 0.75, tri(vol(4), S * 0.41, S * 0.073 + 0.3, np.full_like(S, 0.71))), 0, 2.2)
    grain = rngs(9).gamma(0.42, 1 / 0.42, len(M)); M = np.where(K > 0.8, M, M * grain)   # Tropfen sind ungleich groß: wenige schwere, viele feine
    acc = np.zeros(INNER * INNER * STEPS); mist = np.zeros(INNER * INNER * STEPS)
    subs = 4 if QUICK else 7
    for i in range(subs):
        p, a = fly(P, V, Bt, t - 0.030 * i / subs, G, K)
        p = swirl(p, np.minimum(a, 1.4), 6.5, 0.12, 1.2)              # mit dem Alter wandern die Tropfen in einem Wirbelfeld auseinander
        live = (a > 0) & (p[:, 1] > -0.05); fine = K > 0.8; br = np.clip(a * 1.5, 0, 0.85)
        m = M * np.clip(1.12 - 0.36 * a, 0, 1) * (1 - br + br * bead)  # Tropfen zerreißen und verdunsten im Flug
        p = tilt(p)
        splat(acc, p[live & ~fine], m[live & ~fine], W, H, base, subs)
        splat(mist, p[live & fine], m[live & fine], W, H, base, subs)
    A = acc.reshape(INNER, INNER, STEPS); Mi = mist.reshape(INNER, INNER, STEPS)
    sg = 0.52 + 0.30 * min(1.0, t)
    A = gaussian_filter(A, (sg * 1.25, sg, 0.8)) + 0.18 * gaussian_filter(A, (sg * 3.4, sg * 2.8, 1.6))
    s2 = 3.6 + 3.0 * min(1.5, t); Mi = gaussian_filter(Mi, (s2, s2, 2.2))
    young = 0.30 + 0.70 * float(smooth(0.05, 0.55, np.float32(t)))   # im ersten Augenblick steckt alles auf engstem Raum
    d = (A * 3.1 * young + Mi * 5.0 * young) / (N / 620000)
    d = d * (1 - float(smooth(0.86, 1.0, np.float32(f / (FRAMES - 1)))) * 0.35)
    shade, op = scatter(d.astype(np.float32), 2.7, 0.25, 0.13)
    # Glanz an den lichtzugewandten Kanten der Stränge (nasses Wasser)
    gx = gaussian_filter(op, 0.9, order=(0, 1)); gy = gaussian_filter(op, 0.9, order=(1, 0))
    lum = d.sum(2); lum = lum / (gaussian_filter(lum, 5.0) + 0.6)       # Fäden und Klumpen auch im dichten Inneren: örtlicher Dichteunterschied
    shade = np.clip(0.12 + shade * 0.86 + np.clip((gx * 0.8 + gy * 0.7) * 1.7, -0.16, 0.38) + np.clip((lum - 0.92) * 0.34, -0.14, 0.2) * smooth(0.5, 0.95, op), 0, 1)
    # einzelne Tropfen und Fadenenden, die der Säule vorausfliegen: hell, mit kurzer Bewegungsspur
    X2, Y2 = flat(); px = 2.0 / INNER; r3 = rngs(8); cl = np.zeros(X2.shape, np.float32)
    for i in range(520 if not QUICK else 260):
        core = i % 5 < 2; a = r3.uniform(0, PI2); e = 1.5708 - abs(r3.normal(0, 0.10 if core else 0.30)); v = r3.uniform(7, 17.6) if core else r3.uniform(4.5, 8.6); b0 = r3.uniform(0, 0.14); sz = 0.55 + 0.75 * r3.random() ** 3
        if t < b0 + 0.02: continue
        q = []
        for tt in (t - 0.022, t):
            h = (1 - math.exp(-0.28 * max(0.0, tt - b0))) / 0.28; q.append((math.cos(e) * math.cos(a) * v * h / W, ((v * math.sin(e) + G / 0.28) * h - G / 0.28 * max(0.0, tt - b0)) / H * (1 - base) * 1.94 - 1 + 2 * base - 0.2 * math.cos(e) * math.sin(a) * v * h / H * 2))
        if q[1][1] < -0.80 or abs(q[1][0]) > 0.95 or q[1][1] > 0.96: continue
        cx, cy = (q[1][0] * 0.5 + 0.5) * INNER, (0.5 - q[1][1] * 0.5) * INNER; r = 9; s = (slice(max(0, int(cy) - r), min(INNER, int(cy) + r)), slice(max(0, int(cx) - r), min(INNER, int(cx) + r)))
        cl[s] = np.maximum(cl[s], np.exp(-(seg_dist(X2[s], Y2[s], q) / (sz * px)) ** 2) * (0.5 + 0.5 * r3.random()))
    cl = cl * (1 - float(smooth(0.8, 1.0, np.float32(f / (FRAMES - 1)))))
    cl = cl * (1 - 0.88 * smooth(0.35, 0.9, gaussian_filter(op, 1.5)))   # vor dem weißen Körper sieht man keine Einzeltropfen
    shade = shade * (1 - cl) + 0.94 * cl; op = np.maximum(op, cl * 0.92)
    return shade.astype(np.float32), np.clip(op * 1.08, 0, 1).astype(np.float32)


# ------------------------------------------------------------------------------------------------ Erdfontäne

def earth_burst(f):
    """Einschlag im Boden: steile Fontäne aus vielen Erd- und Sandstrahlen, die zu Krumen zerfallen; dahinter quillt Staub und bleibt stehen"""
    T, G = 2.4, 9.81
    W, H, base = 6.0, 10.2, 0.11            # Seitenverhältnis 1 : 0,85
    t = sim_time(f, T, 0.05)
    N = 100000 if QUICK else 420000
    rng = rngs(77)
    # Strahlen: in der Mitte steil und hoch, außen flach und kurz (Wurfweite unter dem Bildrand), jeder läuft in eine Spitze aus
    n = int(N * 0.62); k = 190; s = lumps(rng, n, k)
    ang = np.arange(k) * 2.39996 + rng.uniform(-0.4, 0.4, k); el = np.clip(1.52 - np.abs(rng.normal(0, 0.36, k)), 0.62, 1.55)
    fast = np.minimum(13.2 * np.clip(1.06 - 1.35 * (1.52 - el), 0.3, 1), np.sqrt(G * 4.9 / np.maximum(np.sin(2 * el), 0.12))) * (1 - 0.72 * rng.random(k) ** 1.7)
    u = rng.random(n) ** 0.75; wd = rng.uniform(0.006, 0.024, k)[s] * (0.5 + u); th = ang[s] + rng.normal(0, 1, n) * wd * 1.6; e = el[s] + rng.normal(0, 1, n) * wd
    sp = fast[s] * (0.18 + 0.82 * u)
    p1 = np.stack([0.42 * np.cos(th), np.zeros(n), 0.42 * np.sin(th)], 1)
    v1 = np.stack([np.cos(e) * np.cos(th) * sp, np.sin(e) * sp, np.cos(e) * np.sin(th) * sp], 1); w1 = ligaments(u, s, 1, 7.0) * (1.25 - 0.30 * u) * rngs(9).gamma(0.42, 1 / 0.42, n)
    bead = np.clip(0.1 + 2.1 * smooth(-0.35, 0.75, tri(vol(4), u * 3.7 + s * 0.55, s * 0.1 + 0.3, np.full_like(u, 0.71))), 0, 2.2)
    # Staub: stark gebremst, quillt hinter den Krumen auf und sinkt kaum
    m = N - n; u2 = rng.random(m); th2 = rng.uniform(0, PI2, m); skirt = rng.random(m) > 0.62
    el2 = np.where(skirt, rng.uniform(0.05, 0.55, m), rng.normal(1.30, 0.20, m)); sp2 = np.where(skirt, 11.0, 13.0) * u2 ** 0.7; rr = 0.5 * rng.random(m)
    p2 = np.stack([rr * np.cos(th2), np.zeros(m), rr * np.sin(th2)], 1)
    v2 = np.stack([np.cos(el2) * np.cos(th2) * sp2, np.sin(el2) * sp2, np.cos(el2) * np.sin(th2) * sp2], 1)
    k2 = rng.uniform(2.4, 5.0, m)
    acc = np.zeros(INNER * INNER * STEPS); dust = np.zeros(INNER * INNER * STEPS)
    subs = 4 if QUICK else 6
    for i in range(subs):
        ti = t - 0.028 * i / subs
        p, a = fly(p1, v1, np.zeros(n), ti, G, np.full(n, 0.25)); p = swirl(p, np.minimum(a, 1.5), 7.0, 0.10, 1.1); br = np.clip(a * 1.6, 0, 0.85)
        ok = p[:, 1] > -0.05; splat(acc, tilt(p)[ok], (w1 * (1 - br + br * bead) * np.clip(1.1 - 0.28 * a, 0, 1))[ok], W, H, base, subs)
        p, a = fly(p2, v2, np.zeros(m), ti, 0.35, k2); p = swirl(p, a, 4.2, 0.36, 0.8, 0.7)
        ok = p[:, 1] > -0.05; splat(dust, tilt(p)[ok], np.ones(int(ok.sum())), W, H, base, subs)
    A = gaussian_filter(acc.reshape(INNER, INNER, STEPS), (0.62, 0.55, 0.8)); A = A + 0.16 * gaussian_filter(A, (2.4, 2.2, 1.4))
    s2 = 2.6 + 2.6 * min(1.6, t); Du = gaussian_filter(dust.reshape(INNER, INNER, STEPS), (s2, s2, s2 * 0.45))
    norm = N / 480000; kk = f / (FRAMES - 1); young = 0.35 + 0.65 * float(smooth(0.05, 0.5, np.float32(t)))
    # Staub bekommt Ballen: Rauschen über die Dichte
    X, Y, Z = B.grid()
    bil = 1 - np.abs(fbm(vol(0), X, Y - 0.25 * kk, Z, 0.7, 3, [0, 0, 0], 0, off=0.02 * f))
    # Staubfuß: flach über den Boden quellend, verdeckt die Wurzeln der Strahlen und läuft außen aus
    wf = 0.14 + 0.44 * kk ** 0.55; hf = 0.07 + 0.15 * kk ** 0.7
    Du = Du + 0.34 * norm * float(smooth(0.02, 0.2, np.float32(kk))) * np.exp(-(X / wf) ** 2 - ((Y - 2 * base + 1 - 0.03) / hf) ** 2 - (Z / 0.6) ** 2)
    Du = Du * np.clip(0.1 + 2.0 * (bil - 0.38), 0, 2)
    dA, dD = A * 7.0 / norm * young, Du * 13 / norm * young * (1 - 0.62 * kk ** 1.3) * (0.24 + 0.76 * float(smooth(0.15, 1.1, np.float32(t))))
    shade, op = scatter((dA + dD).astype(np.float32), 2.8, 0.2, 0.12)
    # Krumen dunkler (feucht) als der Staub, aber nicht schwarz; Klumpen auch im dichten Inneren lesbar
    ca = 1 - np.exp(-dA.sum(2) * 2.0 / STEPS * 2.8); lum = dA.sum(2); lum = lum / (gaussian_filter(lum, 4.0) + 0.6)
    gx = gaussian_filter(op, 1.0, order=(0, 1)); gy = gaussian_filter(op, 1.0, order=(1, 0))
    shade = np.clip((0.16 + shade * 0.92 + np.clip((gx * 0.7 + gy) * 1.5, -0.12, 0.28)) * (1 - 0.21 * ca) - np.clip((lum - 0.95) * 0.10, -0.06, 0.08) * smooth(0.3, 0.9, op) * ca, 0, 1)
    # feine Krumen und Sandkörner an den Strahlen; die groben Schollen fliegen im Spiel als echte, taumelnde Brocken (`debris.rocks`)
    X2, Y2 = flat(); r3 = rngs(5); g = 9000 if QUICK else 26000
    a3 = r3.uniform(0, PI2, g); e3 = np.clip(1.52 - np.abs(r3.normal(0, 0.34, g)), 0.6, 1.55); v3 = 2.0 + 12.0 * r3.beta(1.7, 2.6, g) * (0.45 + 0.55 * smooth(0.6, 1.5, e3))
    p3 = np.zeros((g, 3)); q3 = np.stack([np.cos(e3) * np.cos(a3) * v3, np.sin(e3) * v3, np.cos(e3) * np.sin(a3) * v3], 1)
    gr = np.zeros(INNER * INNER * STEPS); p, a4 = fly(p3, q3, np.zeros(g), t, G, np.full(g, 0.12)); ok = p[:, 1] > 0.0
    splat(gr, tilt(p)[ok], (r3.gamma(0.6, 1.4, g))[ok], W, H, base, 1)
    gr = 1 - np.exp(-gaussian_filter(gr.reshape(INNER, INNER, STEPS).sum(2), 0.75) * 2.1 * (1 - kk) ** 0.5)
    cv = gr * (1 - 0.55 * op); shade = shade * (1 - cv) + (0.58 + 0.16 * smooth(-0.6, 0.6, Y2)) * cv; op = np.maximum(op, cv * 0.95)
    # am Boden läuft alles weich aus: keine gerade Unterkante, der Staub liegt auf statt abgeschnitten zu stehen
    foot = 2 * base - 1; hem = fbm(vol(2), X2 * 0.5, Y2 * 0.5, 0 * X2, 0.6, 2, [0, 0, 0], 0, off=0.3) * 0.07
    op = op * smooth(foot - 0.12, foot + 0.24 + 0.12 * kk, Y2 + hem) ** 1.2
    return shade.astype(np.float32), np.clip(op * 1.08, 0, 1).astype(np.float32)


# ------------------------------------------------------------------------------------------------ Mündungsstrahl (oben im Bild = Schussrichtung)

def muzzle_jet(f):
    X, Y, Z = B.grid(); k = f / (FRAMES - 1)
    y = (Y + 0.9) / 1.8                                             # 0 an der Mündung, 1 an der Spitze
    grow = 1 - (1 - min(1, k * 2.4 + 0.16)) ** 2.4
    w = fbm(vol(1), X, Y, Z, 0.7, 3, [0, 0, 0], 0, off=0.21 * f); w2 = fbm(vol(2), X, Y, Z, 0.7, 3, [0, 0, 0], 0, off=0.17 * f + 0.4)
    amp = 0.05 + 0.34 * k
    xw = X + w * amp * (0.35 + y); zw = Z + w2 * amp * (0.35 + y); yw = y + w * 0.10 * (0.4 + k)
    r = np.sqrt(xw * xw + zw * zw)
    # Strahl: schmal an der Mündung, bauchig zur Spitze, vorn abgerundet
    q = np.clip(yw / (0.98 * grow), 0, 1.4)
    width = (0.07 + 0.44 * np.sqrt(np.clip(q, 0, 1)) * (0.65 + 0.5 * k)) * np.sqrt(np.clip(1.06 - q ** 3, 0, 1)) + 0.012
    n = fbm(vol(0), xw * 0.9, y * 0.8 - 0.5 * k, zw * 0.9, 0.85, 3, [0, 0, 0], 0, off=0.09 * f)
    d = (1 - r / width) * 1.5 + n * (0.45 + 0.55 * k) - 0.12 - 1.25 * float(smooth(0.35, 1.0, np.float32(k))) * (1 - 0.35 * y)
    d = d - 2.0 * smooth(1.0, 1.06, yw / (0.98 * grow))
    if k < 0.4:                                                     # Seitenzungen des Mündungsblitzes (nur die ersten Bilder)
        lob = 0.5 + 0.5 * np.cos(np.arctan2(Z, X) * 5 + 0.7); rr = np.sqrt(X * X + Z * Z); up = y - 0.05 - rr * 0.32
        side = np.exp(-(up / (0.035 + 0.02 * lob)) ** 2) * (1 - smooth(0.05, 0.50 * (0.6 + 0.5 * lob) * (0.6 + k), rr)) * (1 - k / 0.4)
        d = np.maximum(d, side * 1.3)
    d = d * smooth(-0.99, -0.9, Y) * smooth(1.0, 0.88, Y) * smooth(1.0, 0.86, np.abs(X))
    dens = np.clip(d, 0, None) * 5.2
    core = np.clip(1.25 - r / (width * 0.62), 0, 1) * (1 - 0.5 * np.clip(q, 0, 1))
    temp = np.clip((core * 1.15 + 0.28 + 0.35 * n) * (1.12 - 0.95 * k) ** 1.5, 0, 1)
    heat, op = march_emit(dens, temp, sa=2.4, ke=3.6)
    # glühende Pulverkörner als Streifen nach vorn
    X2, Y2 = flat(); px = 2.0 / INNER; rg = rngs(33); sp = np.zeros(X2.shape, np.float32)
    for i in range(52):
        a = rg.normal(0, 0.34); v = rg.uniform(0.7, 1.9); L = 0.05 + 0.10 * (1 - k); s0 = rg.uniform(0, 0.12); b = rg.uniform(0.5, 1)
        s = s0 + v * (1 - (1 - k) ** 1.7) * 0.95; x1 = math.sin(a) * s; y1 = -0.9 + math.cos(a) * s - 0.12 * k * k
        if abs(x1) > 0.93 or y1 > 0.93 or s < 0.03:
            continue
        sp = np.maximum(sp, np.exp(-(seg_dist(X2, Y2, [(x1 - math.sin(a) * L, max(-0.92, y1 - math.cos(a) * L)), (x1, y1)]) / (1.35 * px)) ** 2) * (1 - 0.75 * k) * b)
    return np.maximum(heat, sp), np.maximum(op, sp)


# ------------------------------------------------------------------------------------------------ Aufsichten: Schaumring, Strudel

def flat():
    lin = np.linspace(-1, 1, INNER, dtype=np.float32)
    Y, X = np.meshgrid(-lin, lin, indexing='ij')
    return X, Y


def n2d(i, X, Y, z, base, octs=3):
    return fbm(vol(i), X, Y, np.full_like(X, z), base, octs, [0] * octs, 0)


def worley(X, Y, cells, seed, t=0.0):
    """kachelbares Zellmuster (F1, F2) im Quadrat [−1, 1]²; die Punkte kreisen (t in Umläufen) – für Schaumblasen"""
    rng = rngs(seed)
    ax = rng.random((cells, cells)); ay = rng.random((cells, cells)); ph = rng.uniform(0, PI2, (cells, cells)); rs = rng.uniform(0.1, 0.32, (cells, cells))
    gx = (X * 0.5 + 0.5) * cells; gy = (Y * 0.5 + 0.5) * cells; ix = np.floor(gx).astype(int); iy = np.floor(gy).astype(int)
    f1 = np.full(X.shape, 9.0); f2 = np.full(X.shape, 9.0)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            cx = (ix + dx) % cells; cy = (iy + dy) % cells
            qx = ix + dx + ax[cy, cx] + np.cos(PI2 * t + ph[cy, cx]) * rs[cy, cx]; qy = iy + dy + ay[cy, cx] + np.sin(PI2 * t + ph[cy, cx]) * rs[cy, cx]
            d = np.hypot(gx - qx, gy - qy)
            f2 = np.where(d < f1, f1, np.minimum(f2, d)); f1 = np.minimum(f1, d)
    return f1, f2


def lace(X, Y, seed, t=0.0, warp=0.06):
    """Schaumspitze: Stege zwischen Blasen in zwei Größen, verzogen"""
    x = X + n2d(1, X, Y, 0.3, 0.9) * warp; y = Y + n2d(2, X, Y, 0.6, 0.9) * warp
    a1, a2 = worley(x, y, 9, seed, t); b1, b2 = worley(x, y, 21, seed + 1, t)
    return np.clip((1 - smooth(0.03, 0.24, a2 - a1)) * 0.85 + (1 - smooth(0.04, 0.34, b2 - b1)) * 0.55, 0, 1.2)


def relief(op, s=1.6):
    return gaussian_filter(op, s, order=(0, 1)) + gaussian_filter(op, s, order=(1, 0))


def water_ring(f):
    X, Y = flat(); k = f / (FRAMES - 1); R = np.hypot(X, Y); th = np.arctan2(Y, X)
    nr = n2d(0, np.cos(th) * 0.55, np.sin(th) * 0.55, 0.15 + 0.05 * k, 1.0); nr2 = n2d(3, X, Y, 0.4, 1.6)
    r0 = (0.2 + 0.66 * (1 - (1 - k) ** 1.9)) * (1 + 0.055 * nr); wd = 0.10 + 0.05 * k; out = (R - r0) / wd
    crest = np.where(out > 0, np.exp(-(out / 0.55) ** 2), np.exp(-(out / (1.6 + 1.2 * k)) ** 2))
    # Schaum bleibt hinter dem Kamm liegen und zerreißt zu Netzen (Muster steht im Wasser, der Ring läuft darüber)
    L = lace(X, Y, 11)
    wake = (1 - smooth(-0.10, 0.02, R - r0)) * (1 - k) ** 1.1
    churn = (1 - smooth(0.05, 0.42 * (1 - 0.3 * k), R)) * (1 - 0.55 * k)
    lac = np.clip(L * 1.25 - 0.25 - 0.55 * k + 0.35 * nr2, 0, 1)
    sol = np.clip(crest * (1.15 - 0.35 * k + 0.4 * nr2) - 0.12 - 0.35 * k, 0, 1)
    op = np.clip(np.maximum(sol, np.maximum(crest * lac, (wake * 0.85 + churn) * lac)), 0, 1)
    # Finger: kurze Spritzer nach außen am jungen Ring
    fing = 0.5 + 0.5 * np.sin(th * 23 + 5 * nr) * np.sin(th * 13 + 1.3)
    op = np.maximum(op, smooth(0.62, 0.95, fing) * np.exp(-((R - r0 - 0.05) / 0.06) ** 2) * (1 - k) ** 1.6)
    # kein geschlossener Teller: der Kranz ist je Richtung verschieden stark, franst aus und löst sich in Schaumflocken
    part = np.clip(0.66 + 0.75 * n2d(2, np.cos(th) * 0.9, np.sin(th) * 0.9, 0.7, 1.4) + 0.4 * n2d(1, X, Y, 0.2 + 0.1 * k, 3.4), 0.12, 1)
    a1, a2 = worley(X + 0.03 * nr2, Y + 0.03 * nr, 34, 77); fleck = np.clip(0.42 + 0.9 * L + 0.5 * (0.6 - a1), 0, 1)
    op = op * part * (1 - (0.35 + 0.4 * k) * (1 - fleck))
    op = op * (1 - smooth(0.88, 0.98, R)) * (1 - float(smooth(0.7, 1.0, np.float32(k))) * 0.55)
    return np.clip(0.62 + 0.3 * crest + relief(op) * 1.6 + 0.12 * nr2, 0, 1).astype(np.float32), op.astype(np.float32)


def foam_whirl(f):
    X, Y = flat(); t = f / FRAMES; R = np.hypot(X, Y); th = np.arctan2(Y, X); lr = np.log(R + 0.09)
    # Spiralarme (Aufsicht); das Drehen macht das Viereck, hier brodeln nur die Blasen
    nz = n2d(0, X, Y, 0.2, 1.2); sw = th + 2.7 * lr
    arms = 0.5 + 0.5 * np.cos(sw * 3 + 1.1 * nz); arms2 = 0.5 + 0.5 * np.cos(sw * 7 - 1.7 + 1.6 * nz)
    a = 0.95 * lr; L = lace(X * np.cos(a) - Y * np.sin(a), X * np.sin(a) + Y * np.cos(a), 29, t)
    b1, b2 = worley(X, Y, 15, 57, t)
    bubbles = np.exp(-((b1 - 0.27) / 0.07) ** 2) * (0.5 + 0.5 * np.sin(PI2 * (t + b2)))   # Blasenränder, die aufgehen und platzen
    core = 1 - smooth(0.04, 0.30, R)
    op = np.clip((arms ** 1.5 * 0.9 + arms2 * 0.35) * (0.35 + 0.95 * L) + bubbles * 0.7 - 0.22, 0, 1) * (1 - smooth(0.62, 0.97, R))
    op = np.maximum(op * (1 - core * 0.65), core * np.clip(0.35 + 0.8 * L, 0, 1))
    return np.clip(0.58 + relief(op, 1.4) * 1.8 + 0.18 * arms - 0.35 * core, 0, 1).astype(np.float32), op.astype(np.float32)


# ------------------------------------------------------------------------------------------------ Bodenzeichen (16 Standbilder)

BANDS = (0, 1, 2, 3, 11, 13)      # laufen in u um (kachelbar)


def rune(X, Y, cx, cy, s, seed, wd):
    """erfundenes Zeichen aus Strichen (Kompass- und Knotenmotive), Abstandsfeld → weiche Linie"""
    P = [(-0.5, -1), (0.5, -1), (-0.5, 0), (0.5, 0), (-0.5, 1), (0.5, 1), (0, -1), (0, 1), (0, 0)]
    sets = [[(6, 7), (0, 8), (1, 8)], [(4, 8), (5, 8), (8, 6)], [(0, 4), (4, 3), (3, 0)], [(6, 7), (2, 7), (3, 7)], [(0, 5), (1, 4)], [(6, 2), (2, 7), (7, 3), (3, 6)], [(0, 4), (1, 5), (2, 3)], [(6, 7), (4, 5), (2, 3)]]
    d = np.full(X.shape, 9.0, np.float32)
    for a, b in sets[seed % len(sets)]:
        d = np.minimum(d, seg_dist(X, Y, [(cx + P[a][0] * s * 0.72, cy + P[a][1] * s), (cx + P[b][0] * s * 0.72, cy + P[b][1] * s)]))
    return np.exp(-(d / wd) ** 2)


def ground_signs(f):
    """0 Rand mit Zähnen · 1 Runenband · 2 Füllung · 3 Lauffront · 4 Pfeile · 5 Bodenrisse · 6 Brandfleck · 7 Korona · 8 Treffer-Zacken · 9 Schild-Riss · 10 Glutspan
    · 11 Druckfront · 12 Zielkreuz · 13 Heilwelle · 14 Frostblume · 15 Schattenfetzen.  Bänder: u läuft um (kachelt), v = 0 außen (unten) … 1 innen (oben)"""
    X, Y = flat(); u = X * 0.5 + 0.5; v = Y * 0.5 + 0.5; R = np.hypot(X, Y); th = np.arctan2(Y, X)
    ca, sa = np.cos(PI2 * u), np.sin(PI2 * u)

    def nu(base, off):                                              # in u kachelbares Rauschen: auf einem Kreis abgetastet
        return fbm(vol(0), ca * 0.16 * base + off, v * 0.5 * base, sa * 0.16 * base + off, 1.0, 3, [0, 0, 0], 0)
    if f == 0:
        line = np.exp(-((v - 0.09) / 0.028) ** 2); line2 = 0.55 * np.exp(-((v - 0.19) / 0.012) ** 2)
        tr = np.abs(((u * 4) % 1) - 0.5) * 2; h = 0.27 + 0.34 * (1 - tr)      # vier Zähne je Zelle, Spitze nach innen
        tooth = (1 - smooth(-0.012, 0.012, v - h)) * smooth(0.225, 0.25, v) * (1 - smooth(0.9, 0.98, tr))
        inner = (1 - smooth(-0.03, 0.02, v - (h - 0.10))) * tooth
        glow = np.exp(-np.abs(v - 0.12) / 0.16) * 0.35 * smooth(0.0, 0.05, v)
        op = np.maximum(line, np.maximum(line2, tooth * (0.92 - 0.42 * inner))) * (0.94 + 0.12 * nu(5, 0.1)) + glow
        heat = np.maximum(line, np.maximum(line2 * 0.8, tooth * (0.74 - 0.3 * inner))) + glow * 0.5
    elif f == 1:
        op = 0.8 * np.exp(-((v - 0.06) / 0.016) ** 2) + 0.8 * np.exp(-((v - 0.94) / 0.016) ** 2)
        for i in range(4):
            op = np.maximum(op, rune(X, Y, -0.75 + i * 0.5, 0.0, 0.5, i * 2 + 1, 0.045))
        glow = gaussian_filter(op, 9, mode=('nearest', 'wrap')) * 0.9
        heat = op * 0.95 + glow * 0.4; op = op + glow * 0.55
    elif f == 2:
        n = nu(3.5, 0.33); n2 = nu(7, 0.71); fall = 0.62 + 0.38 * (1 - v) ** 1.6
        cr = np.exp(-(n / 0.10) ** 2) * 0.7 + np.exp(-(n2 / 0.10) ** 2) * 0.35
        op = fall * (0.80 + 0.14 * n) + cr * fall * 0.35; heat = 0.24 * fall + cr * 0.62 * fall + 0.08
    elif f == 3:
        n = nu(4, 0.5); e = v + n * 0.035
        lead = np.exp(-((e - 0.16) / 0.035) ** 2); tail = np.where(e > 0.16, np.exp(-(e - 0.16) / 0.27), 0) * (0.75 + 0.35 * n)
        op = (lead + tail * 0.72) * (1 - smooth(0.8, 1.0, v)); heat = lead + tail * 0.55
    elif f == 4:
        c = (v * 2 + np.abs(X) * 0.55) % 1; ax = 1 - smooth(0.78, 0.86, np.abs(X))   # zwei Winkel je Zelle, Spitze nach oben
        ch = smooth(0.0, 0.05, c) * (1 - smooth(0.36, 0.42, c)) * ax; ed = np.exp(-((c - 0.38) / 0.03) ** 2) * ax
        op = ch * 0.62 + ed * 0.5; heat = ch * 0.5 + ed * 0.5
    elif f == 5:
        rg = rngs(505); d = np.full(X.shape, 9.0, np.float32); wm = np.zeros(X.shape, np.float32)
        for i in range(11):
            a = i / 11 * PI2 + rg.uniform(-0.2, 0.2); L = rg.uniform(0.6, 0.93)
            br = bolt((0.03 * math.cos(a), 0.03 * math.sin(a)), (L * math.cos(a), L * math.sin(a)), 5, rg, 0.13)
            dd = seg_dist(X, Y, br); wm = np.maximum(wm, np.exp(-(dd / (0.030 * (1 - np.minimum(R, 1) / 1.05) + 0.005)) ** 2)); d = np.minimum(d, dd)
            for _ in range(2):
                q = br[rg.integers(8, len(br) - 6)]; b = a + rg.uniform(-0.9, 0.9); l2 = rg.uniform(0.12, 0.32)
                dd = seg_dist(X, Y, bolt(q, (float(np.clip(q[0] + l2 * math.cos(b), -0.93, 0.93)), float(np.clip(q[1] + l2 * math.sin(b), -0.93, 0.93))), 4, rg, 0.16))
                wm = np.maximum(wm, 0.8 * np.exp(-(dd / 0.011) ** 2)); d = np.minimum(d, dd)
        glow = np.exp(-d / 0.055) * 0.5
        op = np.clip(wm + glow, 0, 1) * (1 - smooth(0.85, 0.98, R)); heat = wm * 0.95 + glow * 0.55
    elif f == 6:
        n = n2d(1, X, Y, 0.2, 1.3); rays = fbm(vol(2), np.cos(th) * 0.7, np.sin(th) * 0.7, R * 0.1, 1.6, 3, [0, 0, 0], 0); e = R * (1 + 0.16 * n) - 0.16 * rays
        op = (1 - smooth(0.2, 0.88, e)) * np.clip(0.95 + 0.25 * n, 0, 1); heat = 0.18 + 0.22 * n + 0.35 * smooth(0.4, 0.75, e)
    elif f == 7:
        rays = n2d(2, np.cos(th) * 0.9, np.sin(th) * 0.9, 0.5, 1.4)
        g = np.exp(-(R / 0.30) ** 1.25) + 0.42 * np.exp(-(R / (0.52 + 0.14 * np.clip(rays, -1.5, 1.5))) ** 1.6) * (0.75 + 0.3 * rays)
        op = g * (1 - smooth(0.72, 1.0, R)); heat = g * 0.95
    elif f == 8:                                                    # Treffer: Funkenriss aus vielen haarfeinen Strahlen, wenige lange, die zu Funken zerreißen; glühender, ausgefranster Kern
        rg = rngs(88); op = np.zeros(X.shape, np.float32); hot = np.zeros(X.shape, np.float32)
        lean = rg.uniform(0, PI2)
        for i in range(96):
            a = rg.uniform(0, PI2) if i > 13 else i / 14 * PI2 + rg.uniform(-0.2, 0.2); far = rg.random() ** 2.6
            L = (0.24 + 0.66 * far) * (0.80 + 0.24 * math.cos(a - lean)); w0 = rg.uniform(0.006, 0.014) + 0.016 * rg.random() ** 6; b = rg.uniform(0.45, 1.0)
            al = X * math.cos(a) + Y * math.sin(a); bend = rg.normal(0, 0.05); ac = np.abs(-X * math.sin(a) + Y * math.cos(a) - bend * al * al); s = np.clip(al / L, 0, 1)
            ray = np.where(al > 0, np.exp(-(ac / (w0 * (1 - s) ** 0.9 + 0.0016)) ** 2) * (1 - smooth(0.6, 1.0, s)), 0)
            if far > 0.25:                                          # lange Strahlen reißen in Funken auf
                ph = rg.uniform(0, 9); ray *= 1 - smooth(0.35, 0.75, s) * (0.5 + 0.5 * np.sin(al * rg.uniform(34, 60) + ph)) * 0.95
            op = np.maximum(op, ray * b); hot = np.maximum(hot, ray * b * (1 - 0.55 * s))
        for i in range(34):                                         # abgesprungene Funken, kurze Striche in Flugrichtung
            a = rg.uniform(0, PI2); r = rg.uniform(0.26, 0.86); L = rg.uniform(0.012, 0.05); x0, y0 = r * math.cos(a), r * math.sin(a)
            d = seg_dist(X, Y, [(x0, y0), (x0 + L * math.cos(a), y0 + L * math.sin(a))]); sp = np.exp(-(d / rg.uniform(0.004, 0.009)) ** 2) * rg.uniform(0.5, 1.0); op = np.maximum(op, sp); hot = np.maximum(hot, sp * 0.8)
        n = n2d(2, X, Y, 0.35, 2.6); core = np.exp(-(R * (1 + 0.45 * n) / 0.12) ** 1.6); haze = 0.34 * np.exp(-(R * (1 + 0.3 * n) / 0.24) ** 1.3)
        heat = np.maximum(hot * 0.95, core); op = (np.maximum(op, core) + haze) * (1 - smooth(0.86, 0.98, R))
    elif f == 9:
        a1, a2 = worley(X * 0.92 + 0.03, Y * 0.92, 5, 91); e = np.exp(-((a2 - a1) / 0.045) ** 2); rim = np.exp(-((R - 0.86) / 0.03) ** 2)
        op = (e * (0.35 + 0.65 * smooth(0.1, 0.8, R)) + rim + 0.16 * smooth(0.45, 0.9, R)) * (1 - smooth(0.9, 0.97, R)); heat = e * 0.8 + rim * 0.95 + 0.1
    elif f == 10:
        w0 = 0.13 * (1 - np.clip((Y + 0.1) / 1.0, -0.9, 1) ** 2) * (1 + 0.35 * n2d(0, X, Y, 0.8, 1.3, 2))
        body = np.exp(-(X / np.maximum(0.012, w0)) ** 2) * smooth(-0.95, -0.2, Y) * (1 - smooth(0.6, 0.95, Y))
        op = body + 0.2 * np.exp(-(X / 0.25) ** 2) * smooth(-0.9, 0.2, Y) * (1 - smooth(0.3, 0.95, Y)); heat = body * (0.45 + 0.55 * smooth(-0.7, 0.6, Y))
    elif f == 11:
        n2 = nu(8, 0.9); e = 0.18 + 0.07 * nu(4, 0.2)
        front = np.where(v > e, np.exp(-(v - e) / np.maximum(0.05, 0.20 + 0.06 * n2)), np.exp(-((v - e) / 0.03) ** 2))
        op = np.clip(front * (0.55 + 0.55 * n2 * smooth(0.1, 0.4, v)) * 1.25, 0, 1) * (1 - smooth(0.75, 1.0, v)); heat = np.exp(-((v - e) / 0.05) ** 2) * 0.95 + front * 0.4
    elif f == 12:
        op = np.exp(-((R - 0.62) / 0.022) ** 2) * smooth(0.10, 0.16, np.abs(np.sin(2 * th)))
        for i in range(4):
            a = i * math.pi / 2; al = X * math.cos(a) + Y * math.sin(a); ac = np.abs(-X * math.sin(a) + Y * math.cos(a)); w0 = 0.085 * np.clip((al - 0.24) / 0.6, 0, 1)
            op = np.maximum(op, (1 - smooth(-0.012, 0.012, ac - w0)) * smooth(0.25, 0.29, al) * (1 - smooth(0.86, 0.90, al)))
        op = np.maximum(np.maximum(op, np.exp(-((R - 0.13) / 0.02) ** 2)), 1 - smooth(0.035, 0.055, R))
        glow = gaussian_filter(op, 7) * 0.8; heat = op * 0.9 + glow * 0.3; op = op + glow * 0.4
    elif f == 13:
        w = 0.5 + 0.5 * np.cos(PI2 * u * 4 + 5 * v); l0 = np.exp(-((v - 0.10) / 0.035) ** 2)
        op = np.clip(l0 + np.exp(-(v / 0.42) ** 1.3) * (0.35 + 0.5 * w ** 3) * (0.9 + 0.3 * nu(5, 0.4)), 0, 1) * (1 - smooth(0.7, 1.0, v)) * smooth(0.0, 0.05, v); heat = l0 + 0.55 * w ** 3 * (1 - v)
    elif f == 14:                                                   # Frostblume: Eisnadeln schießen ungleich nach außen, verzweigt wie Eisblumen am Fenster, dazwischen Reif
        op = np.zeros(X.shape, np.float32); rg = rngs(14); n = n2d(3, X, Y, 0.4, 1.6)

        def needle(x0, y0, a, L, w0, b):
            al = (X - x0) * math.cos(a) + (Y - y0) * math.sin(a); ac = np.abs(-(X - x0) * math.sin(a) + (Y - y0) * math.cos(a)); s = np.clip(al / L, 0, 1)
            np.maximum(op, np.where((al > 0) & (al < L), np.exp(-(ac / (w0 * (1 - s) ** 0.8 + 0.0016)) ** 2) * b, 0).astype(np.float32), out=op)
        for i in range(19):
            a = i / 19 * PI2 + rg.uniform(-0.16, 0.16); L = rg.uniform(0.42, 0.9); r0 = rg.uniform(0.02, 0.12); needle(r0 * math.cos(a), r0 * math.sin(a), a, min(L, 0.93 - r0), rg.uniform(0.008, 0.017), rg.uniform(0.75, 1))
            q = r0 + 0.12
            while q < L * 0.92:
                for sg in (-1, 1):
                    if rg.random() < 0.62: needle(q * math.cos(a), q * math.sin(a), a + sg * rg.uniform(0.7, 1.05), rg.uniform(0.06, 0.2) * (1.05 - q), 0.0055, rg.uniform(0.45, 0.85))
                q += rg.uniform(0.05, 0.11)
        a1, a2 = worley(X * 0.95 + 0.04 * n, Y * 0.95, 9, 41); plate = np.exp(-((a2 - a1) / 0.03) ** 2)
        body = np.clip(1.05 - R * (1.35 + 0.28 * n), 0, 1); hz = body * (0.24 + 0.16 * n + 0.34 * plate); heat = op * 0.9 + hz * 0.75; op = np.clip(op + hz, 0, 1) * (1 - smooth(0.88, 0.98, R))
    else:
        n = n2d(1, X, Y, 0.7, 1.0); rid = 1 - np.abs(n2d(2, X * 0.8 + n * 0.12, Y * 0.3, 0.1, 0.8, 2)); n = n2d(1, X * 0.6, Y * 0.6, 0.7, 1.0, 2); d = 1.05 - R * 1.15 + n * 0.42 + (rid - 0.6) * 0.8
        op = smooth(0.05, 0.75, d) * (1 - smooth(0.8, 1.0, R)); heat = 0.14 + 0.62 * np.exp(-((d - 0.32) / 0.20) ** 2)
    return np.clip(heat, 0, 1).astype(np.float32), np.clip(op, 0, 1).astype(np.float32)


# ------------------------------------------------------------------------------------------------ Eintrag in die Bauliste der Folgen

EFFECTS = {
    'water_column': {'fn': water_column, 'fps': 0, 'loop': False, 'mode': 'smoke', 'palette': 'water', 'ease': EASE, 'aspect': 1.4},
    'earth_burst': {'fn': earth_burst, 'fps': 0, 'loop': False, 'mode': 'smoke', 'palette': 'earth', 'ease': EASE, 'aspect': 0.85},
    'muzzle_jet': {'fn': muzzle_jet, 'fps': 0, 'loop': False, 'mode': 'add', 'palette': 'hellfire', 'ease': 1.0, 'aspect': 1.0},
    'water_ring': {'fn': water_ring, 'fps': 0, 'loop': False, 'mode': 'smoke', 'palette': 'water', 'ease': 1.0, 'aspect': 1.0},
    'foam_whirl': {'fn': foam_whirl, 'fps': 12, 'loop': True, 'mode': 'smoke', 'palette': 'water', 'ease': 1.0, 'aspect': 1.0},
    'ground_signs': {'fn': ground_signs, 'fps': 0, 'loop': False, 'mode': 'add', 'palette': 'hellfire', 'ease': 1.0, 'aspect': 1.0, 'still': True},
}
B.PAL['water'] = [(1.05, 1.1, 1.12), (0.62, 0.74, 0.8), (0.2, 0.3, 0.36)]
B.PAL['earth'] = [(0.66, 0.54, 0.4), (0.34, 0.26, 0.18), (0.075, 0.055, 0.04)]


def frame_job(a):
    name, f = a
    R, G = EFFECTS[name]['fn'](f)
    G = np.clip(G, 0, 1); R = np.clip(R, 0, 1)
    if name == 'ground_signs':
        yy, xx = np.mgrid[0:INNER, 0:INNER].astype(np.float32)
        dy = np.minimum(yy, INNER - 1 - yy); d = dy if f in BANDS else np.minimum(dy, np.minimum(xx, INNER - 1 - xx))
        m = np.clip(d / 4, 0, 1); mask = np.ones_like(d) if f in (2, 4) else m * m * (3 - 2 * m)
        E = np.clip(0.35 + 0.65 * np.clip(0.5 + 0.35 * n2d(3, xx / INNER * 2 - 1, yy / INNER * 2 - 1, 0.13 * f, 1.4), 0, 1), 0, 1)
    else:
        mask = B.feather_mask(); E = B.erosion_field(G * mask, f, len(name))
    return f, R.astype(np.float32), (G * mask).astype(np.float32), E.astype(np.float32)


def beyond(a, G, soft):
    """Licht und Erosion über den Rand der Deckkraft hinaus fortsetzen: Überblendung und Mipmaps mischten sonst Schwarz in den Saum (dunkle Linien,
    Körnung an auslaufendem Wasser). Außen weich, damit es sich gut packen lässt."""
    ok = G > 3 / 127
    if not ok.any():
        return a * 0
    i = distance_transform_edt(~ok, return_distances=False, return_indices=True); b = a[i[0], i[1]]
    return np.where(ok, a, np.round(gaussian_filter(b, soft, mode='nearest') * 31) / 31)


def quant(a, bits):
    n = (1 << bits) - 1
    return np.round(np.clip(a, 0, 1) * n) / n


def build(name, pool):
    from PIL import Image
    E = EFFECTS[name]; atlas = np.zeros((B.ATLAS, B.ATLAS, 3), np.float32); stats = [None] * FRAMES
    for f, R, G, Er in pool.map(frame_job, [(name, f) for f in range(FRAMES)], chunksize=1):
        r, c = divmod(f, B.GRID); y0, x0 = r * CELL + PAD, c * CELL + PAD
        # Licht und Deckkraft auf 7 Bit, Erosion auf 5 Bit, unter Unsichtbarem nichts: im Bild nicht zu sehen, spart viel Übertragung
        G = quant(G, 7)
        if E['mode'] == 'smoke':
            if name == 'water_column':                              # Säule vor hellem Himmel: Schattenseite deutlicher, sonst steht Weiß auf Weiß
                R = np.clip(0.56 + (R - 0.7) * 1.5, 0.1, 1)
            R = beyond(quant(R, 7), G, 5); Er = beyond(quant(Er, 6), G, 5)
        else:
            R = np.where(G > 0, quant(R, 7), 0); Er = np.where(G > 0, quant(Er, 5), 0)
        for i, ch in enumerate((R, G, Er)):
            atlas[y0:y0 + INNER, x0:x0 + INNER, i] = ch
        if E.get('still') and f in BANDS:                           # der Rand in u wird fortgesetzt (Mipmaps greifen über die Zelle hinaus)
            a = atlas[y0:y0 + INNER, x0:x0 + INNER].copy()
            atlas[y0:y0 + INNER, x0 - PAD:x0] = a[:, -PAD:]; atlas[y0:y0 + INNER, x0 + INNER:x0 + INNER + PAD] = a[:, :PAD]
        stats[f] = B.frame_stats(atlas[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL, 1])
    path = os.path.join(OUT, 'vfx_flipbook_%s.webp' % name)
    Image.fromarray(np.clip(atlas * 255 + 0.5, 0, 255).astype(np.uint8), 'RGB').save(path, 'WEBP', lossless=True, quality=100, method=6)
    print('== %s: %d KB, Deckung %s' % (name, os.path.getsize(path) // 1024, [s['cover'] for s in stats]), flush=True)
    return {'file': 'vfx_flipbook_%s.webp' % name, 'cols': B.GRID, 'rows': B.GRID, 'frames': FRAMES, 'fps': E['fps'], 'loop': E['loop'],
            'blendMode': 'additive' if E['mode'] == 'add' else 'premultiplied', 'channels': 'R=heat|light G=density B=erosion', 'mode': E['mode'], 'palette': E['palette'],
            'tintable': True, 'cell': CELL, 'padding': PAD, 'order': 'row-major-top-left', 'ease': E['ease'], 'aspect': E['aspect'], 'stats': stats}


# ------------------------------------------------------------------------------------------------ Rauch-Volumen (vier Ballen für `world/smoke.ts`)

SVN = 236


def smoke_volume_cell(i):
    """ein Ballen: Normale (RG), Himmelslicht/Selbstschatten (B), Deckkraft (A)"""
    n, steps = SVN, 96
    lin = np.linspace(-1.06, 1.06, n, dtype=np.float32); zl = np.linspace(-1, 1, steps, dtype=np.float32)
    Y, X, Z = np.meshgrid(-lin, lin, zl, indexing='ij'); rg = rngs(610 + i); field = np.full(X.shape, -1.0, np.float32)
    for j in range(26):                                             # Haufen aus Ballen verschiedener Größe, außen klein (Blumenkohl)
        big = j < 7; a = rg.uniform(0, PI2); e = rg.uniform(-1, 1); d = rg.uniform(0.0, 0.40) if big else rg.uniform(0.40, 0.70)
        rr = rg.uniform(0.32, 0.46) if big else rg.uniform(0.16, 0.30); c = math.sqrt(1 - e * e)
        ell = np.sqrt((X - d * c * math.cos(a)) ** 2 + ((Y - d * c * math.sin(a) * 0.86) * 1.08) ** 2 + (Z - d * e) ** 2)
        v = (1 - ell / rr) * (0.75 if big else 0.5); h = np.clip(0.5 + 0.5 * (v - field) / 0.10, 0, 1); field = field * (1 - h) + v * h + 0.10 * h * (1 - h)
    # nur sanftes Verbiegen: starkes, feines Verbiegen zieht den Rand zu Haaren
    w = fbm(vol(1), X, Y, Z, 0.42, 1, [0], 0, off=0.23 * i); w2 = fbm(vol(3), X, Y, Z, 0.42, 1, [0], 0, off=0.31 * i)
    bil = 1 - np.abs(fbm(vol(2), X + w * 0.05, Y + w2 * 0.05, Z, 0.55, 2, [0, 0], 0, gain=0.38, off=0.17 * i))
    fine = fbm(vol(0), X, Y, Z, 0.95, 3, [0, 0, 0], 0, gain=0.55, off=0.4 * i)
    rad = np.sqrt(X * X + Y * Y + Z * Z)
    d = field * 1.15 + (bil - 0.62) * 0.42 + fine * 0.10 + 0.16 - 0.30 * smooth(0.55, 0.98, rad)
    dens = smooth(0.0, 0.62, d) ** 1.25 * 4.2 * (1 - smooth(0.80, 0.99, rad)); dz = 2.0 / steps
    # Himmelslicht: umgebende Dichte (ohne feste Lichtrichtung, die Wolke dreht sich im Spiel)
    ao = np.exp(-0.62 * np.maximum(0, gaussian_filter(dens, (9, 9, 4)) - 0.35 * dens))
    ds = gaussian_filter(dens, (5.0, 5.0, 2.2))
    gx = -np.gradient(ds, axis=1); gy = np.gradient(ds, axis=0); gz = -np.gradient(ds, axis=2) * (n / steps) * 0.5; gl = np.sqrt(gx * gx + gy * gy + gz * gz) + 1e-3
    T = np.ones((n, n), np.float32); L = np.zeros((n, n), np.float32); NX = L.copy(); NY = L.copy()
    for k in range(steps - 1, -1, -1):
        a = 1 - np.exp(-1.9 * dens[..., k] * dz); ta = T * a
        L += ta * ao[..., k]; NX += ta * (gx / gl)[..., k]; NY += ta * (gy / gl)[..., k]; T *= 1 - a
    A = 1 - T; q = np.maximum(A, 1e-3); A = A * (1 - smooth(0.82, 1.0, np.sqrt(np.add.outer(lin * lin, lin * lin))))
    return i, np.clip(NX / q * 0.5 + 0.5, 0, 1), np.clip(NY / q * 0.5 + 0.5, 0, 1), np.clip(L / q, 0, 1), np.clip(A, 0, 1)


def smoke_volume(pool):
    from PIL import Image
    C = 256; o = (C - SVN) // 2; out = np.zeros((512, 512, 4), np.float32); out[..., 0:2] = 0.5; out[..., 2] = 0.6
    for i, nx, ny, l, a in pool.map(smoke_volume_cell, range(4), chunksize=1):
        r, c = divmod(i, 2)
        for ch, v in enumerate((nx, ny, l, a)):
            out[r * C + o:r * C + o + SVN, c * C + o:c * C + o + SVN, ch] = v
    m = out[..., 3] > 0.02; w = gaussian_filter(m.astype(np.float32), 8)   # Farbkanäle über den Rand fortsetzen, damit Mipmaps keine Säume ziehen
    for ch in range(3):
        s = gaussian_filter(np.where(m, out[..., ch], 0), 8) / np.maximum(w, 1e-3)
        out[..., ch] = np.where(m, out[..., ch], np.where(w > 0.01, s, 0.5 if ch < 2 else 0.6))
    p = os.path.join(OUT, 'smoke_volume.webp'); Image.fromarray(np.clip(out * 255 + 0.5, 0, 255).astype(np.uint8), 'RGBA').save(p, 'WEBP', quality=90, method=6, exact=True)
    print('== smoke_volume: %d KB' % (os.path.getsize(p) // 1024), flush=True)
    os.makedirs(SHEET_DIR, exist_ok=True)
    a = out[..., 3:4]; nx = out[..., 0:1] * 2 - 1; ny = out[..., 1:2] * 2 - 1; nz = np.sqrt(np.clip(1 - nx * nx - ny * ny, 0, 1))
    lit = np.clip((nx * -0.45 + ny * 0.72 + nz * 0.45) * 0.62 + 0.38, 0, 1) * (0.45 + 0.55 * out[..., 2:3])
    col = np.array([0.30, 0.33, 0.40]) * (1 - lit) + np.array([0.95, 0.93, 0.90]) * lit
    big = [np.array([0.35, 0.5, 0.66]) * (1 - a) + col * a, np.array([0.05, 0.06, 0.09]) * (1 - a) + col * 0.4 * a, np.repeat(out[..., 2:3], 3, 2), np.repeat(a, 3, 2)]
    Image.fromarray((np.clip(np.concatenate(big, 1), 0, 1) ** (1 / 1.6) * 255).astype(np.uint8)).save(os.path.join(SHEET_DIR, 'smoke_volume.jpg'), quality=90)


# ------------------------------------------------------------------------------------------------ Kleinteile (2 × 2 Zellen für `world/particles.ts`)

def particle_atlas():
    """oben links Glutstrich, oben rechts Tropfen-Traube, unten links Staubflocke, unten rechts Splitter-Krümel; RGB = Helligkeit, A = Form"""
    from PIL import Image
    C = 128; SS = 3; n = C * SS; lin = (np.arange(n) + 0.5) / n * 2 - 1; X, Yd = np.meshgrid(lin, lin); Y = -Yd
    X = X.astype(np.float32); Y = Y.astype(np.float32); Z = np.zeros_like(X); out = np.zeros((2 * C, 2 * C, 4), np.float32)

    def put(r, c, lum, a):
        a = a * (1 - smooth(0.90, 0.985, np.maximum(np.abs(X), np.abs(Y))))
        d = lambda v: v.reshape(C, SS, C, SS).mean((1, 3))
        A = d(a); L = d(lum * a) / np.maximum(A, 1e-3); L = np.where(A > 1e-3, L, 1.0)
        out[r * C:(r + 1) * C, c * C:(c + 1) * C] = np.stack([L, L, L, A], -1)

    # Glutstrich: heißer Kopf oben, ausgefranster Schweif, zwei abgerissene Glutkrümel
    wob = 0.10 * tri(vol(1), Z + 0.3, Y * 0.35, Z) + 0.05 * tri(vol(2), Z + 0.6, Y * 1.1, Z)
    w = np.interp(Y, [-0.96, -0.5, 0.15, 0.55, 0.80, 0.93], [0.0, 0.07, 0.17, 0.25, 0.17, 0.0]) * (1 + 0.30 * tri(vol(3), X * 0.4, Y * 0.9, Z))
    q = np.abs(X - wob * (0.6 - Y * 0.5)) / np.maximum(w, 1e-3); core = np.exp(-(q * 1.05) ** 2.2) * (w > 0.004)
    halo = np.exp(-((X - wob * 0.4) ** 2 / 0.075 + (Y - 0.42) ** 2 / 0.16)) * 0.30
    for cx, cy, cr in ((0.30, -0.12, 0.07), (-0.27, -0.46, 0.055)):
        core = np.maximum(core, np.exp(-(((X - cx) / cr) ** 2 + ((Y - cy) / (cr * 1.7)) ** 2)) * 0.8)
    put(0, 0, 0.82 + 0.18 * smooth(-0.2, 0.6, Y), np.clip(core + halo * (1 - core), 0, 1))

    # Tropfen-Traube: ein Schwall aus feinen Tropfen – sehr viele kleine, wenige große, zur Mitte hin dicht, kurze Wasserfäden dazwischen, Sprühnebel darum
    rg = rngs(702); a = np.zeros_like(X); lum = np.ones_like(X) * 0.9
    for j in range(300):
        rr = 0.010 + 0.030 * rg.random() ** 5.0; d = min(0.84, abs(rg.normal(0, 0.36))); t = rg.uniform(0, PI2); cx, cy = d * math.cos(t) * 0.86, d * math.sin(t); st = rg.uniform(1.0, 2.6)
        lean = 0.5 * cx + rg.normal(0, 0.12); qy = (Y - cy) / (rr * st); qx = (X - cx - lean * (Y - cy)) / (rr * np.clip(1.0 + 0.35 * qy, 0.4, 1.4)); e = np.sqrt(qx * qx + qy * qy + 1e-6)
        m = np.exp(-(e * 0.95) ** 2.4) * (0.55 + 0.45 * rg.random()) * (1 - 0.55 * max(0, d - 0.35) / 0.5)
        lum = np.where(m > a, 0.80 + 0.2 * smooth(-0.8, 0.9, qy * 0.7 - qx * 0.4), lum); a = np.maximum(a, m)
    for j in range(16):
        t = rg.uniform(0, PI2); d0 = rg.uniform(0.02, 0.2); L = rg.uniform(0.12, 0.34); x0, y0 = d0 * math.cos(t), d0 * math.sin(t); b = t + rg.normal(0, 0.35)
        al = (X - x0) * math.cos(b) + (Y - y0) * math.sin(b); ac = np.abs(-(X - x0) * math.sin(b) + (Y - y0) * math.cos(b) + 0.03 * tri(vol(1), al * 0.9 + 0.2 * j, Z, Z)); s = np.clip(al / L, 0, 1)
        a = np.maximum(a, np.where((al > 0) & (al < L), np.exp(-(ac / (0.014 * (1.1 - s) + 0.003)) ** 2) * 0.7 * (1 - s * 0.6), 0))
    mist = np.clip(fbm(vol(4), X * 0.7, Y * 0.7, Z, 1.0, 4, [0], 0) * 0.40 + 0.74 - 1.05 * np.sqrt(X * X + Y * Y), 0, 1)
    put(0, 1, np.clip(lum, 0, 1), np.clip(a + mist * 0.66 * (1 - a), 0, 1))

    # Staubflocke: dichter Kern, zerzauster Rand, Licht von oben
    f = fbm(vol(5), X * 0.42, Y * 0.42, Z, 1.0, 4, [0], 0, gain=0.55); f2 = fbm(vol(5), X * 0.42 + 0.02, Y * 0.42 + 0.045, Z, 1.0, 4, [0], 0, gain=0.55)
    rad = np.sqrt(X * X + (Y * 1.08) ** 2); dens = np.clip(1.02 - 1.28 * rad + f * 0.36, 0, 1)
    put(1, 0, np.clip(0.80 + (f - f2) * 0.55 + Y * 0.12, 0.45, 1), smooth(0.02, 0.85, dens) * 0.92)

    # Splitter-Krümel: kantige Späne verschiedener Länge
    rg = rngs(733); a = np.zeros_like(X); lum = np.ones_like(X) * 0.8
    for j in range(24):
        L = rg.uniform(0.07, 0.34); W = rg.uniform(0.016, 0.042); d = 0.66 * rg.random() ** 0.7; t = rg.uniform(0, PI2); cx, cy = d * math.cos(t), d * math.sin(t); an = rg.uniform(0, math.pi); ca, sa = math.cos(an), math.sin(an)
        u = (X - cx) * ca + (Y - cy) * sa; v = -(X - cx) * sa + (Y - cy) * ca; ww = W * np.clip(1.15 - np.abs(u) / L, 0, 1) * (1 + 0.45 * tri(vol(2), u * 1.4 + 0.11 * j, Z, Z))
        m = (1 - smooth(-0.006, 0.010, np.abs(v) - ww)) * (np.abs(u) < L); lum = np.where(m > 0.5, rg.uniform(0.62, 1.0) + v / W * 0.10, lum); a = np.maximum(a, m)
    put(1, 1, np.clip(lum, 0, 1), a)
    p = os.path.join(OUT, 'particle_atlas.webp'); Image.fromarray(np.clip(out * 255 + 0.5, 0, 255).astype(np.uint8), 'RGBA').save(p, 'WEBP', lossless=True, quality=100, method=6, exact=True)
    print('== particle_atlas: %d KB' % (os.path.getsize(p) // 1024), flush=True)
    os.makedirs(SHEET_DIR, exist_ok=True); bg = np.zeros((256, 256, 3), np.float32) + np.array([0.12, 0.2, 0.28]); im = bg * (1 - out[..., 3:]) + out[..., :3] * out[..., 3:]
    Image.fromarray((im * 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save(os.path.join(SHEET_DIR, 'particle_atlas.jpg'), quality=90)


# ------------------------------------------------------------------------------------------------ Bodenspuren (2 × 2 Zellen für `render/decals.ts`)

DCN = 512


def dgrid():
    lin = (np.arange(DCN) + 0.5) / DCN * 2 - 1; X, Y = np.meshgrid(lin, -lin)
    X = X.astype(np.float32); Y = Y.astype(np.float32); return X, Y, np.hypot(X, Y), np.arctan2(Y, X)


def nz(i, X, Y, z, base, octs=4):
    return fbm(vol(i), X, Y, np.full_like(X, z), base, octs, [0] * octs, 0)


def over(dst, col, a):
    """Farbe mit Deckkraft `a` über das Bild legen (nicht vormultipliert)"""
    A = a + dst[..., 3] * (1 - a); c = np.asarray(col, np.float32)
    dst[..., :3] = np.where(A[..., None] > 1e-4, (c * a[..., None] + dst[..., :3] * (dst[..., 3] * (1 - a))[..., None]) / np.maximum(A, 1e-4)[..., None], dst[..., :3]); dst[..., 3] = A


def decal_cell(k):
    X, Y, R, th = dgrid(); im = np.zeros((DCN, DCN, 4), np.float32)
    if k == 0:                                                      # aufgebrochener Boden: gekippte Schollen um einen Krater, feine Risse laufen aus
        rg = rngs(41); wx = X + 0.05 * nz(1, X, Y, 0.2, 1.1, 3); wy = Y + 0.05 * nz(2, X, Y, 0.5, 1.1, 3)
        pts = [(0.0, 0.0)]
        for ring, n in ((0.24, 6), (0.47, 10), (0.72, 15), (0.98, 20)):
            for i in range(n):
                a = (i + rg.uniform(-0.32, 0.32)) / n * PI2 + ring; r = ring * rg.uniform(0.86, 1.14); pts.append((r * math.cos(a), r * math.sin(a)))
        pts = np.array(pts, np.float32); d1 = np.full(X.shape, 9.0, np.float32); d2 = d1.copy(); own = np.zeros(X.shape, int)
        for i, (px, py) in enumerate(pts):
            d = np.hypot(wx - px, wy - py); nearer = d < d1; d2 = np.where(nearer, d1, np.minimum(d2, d)); own = np.where(nearer, i, own); d1 = np.where(nearer, d, d1)
        gap = d2 - d1; reach = 0.78 + 0.16 * nz(3, np.cos(th) * 0.8, np.sin(th) * 0.8, 0.3, 1.3, 3); live = 1 - smooth(reach - 0.30, reach, R)
        # Spalt: innen breit, nach außen haarfein; einzelne Kanten brechen gar nicht auf
        lone = 0.5 + 0.5 * np.sin(own * 12.9898 + 1.3); w = 0.075 * np.clip(1 - R / 0.95, 0, 1) ** 1.3 + 0.006
        split = (1 - smooth(w * 0.35, w, gap)) * live * np.where(R > 0.42, smooth(0.15, 0.5, lone + 0.35), 1)
        # Schollen: jede kippt zur Mitte, die äußere Kante steht hoch und wirft Schatten nach innen
        rx = pts[own, 0]; ry = pts[own, 1]; rl = np.maximum(np.hypot(rx, ry), 0.05); out = ((wx - rx) * rx + (wy - ry) * ry) / rl
        lift = np.clip(out / 0.13, -1, 1) * live * (rl > 0.1) * (0.6 + 0.4 * lone); grain = nz(4, X, Y, 0.7, 5.0, 3)
        over(im, (0.33, 0.25, 0.17), 0.42 * live * (0.8 + 0.3 * grain))                                        # aufgewühlte Erde
        over(im, (0.10, 0.07, 0.045), np.clip(-lift, 0, 1) * 0.62 * (1 - smooth(0.0, 0.8, R) * 0.5))           # Schatten der Schollen
        over(im, (0.80, 0.68, 0.50), np.clip(lift, 0, 1) ** 1.6 * 0.46 * (0.75 + 0.5 * grain))                 # Bruchkanten im Licht
        over(im, (0.045, 0.03, 0.02), np.clip(split * 1.1, 0, 0.96))
        lip = np.exp(-((gap - w * 1.25) / (0.010 + 0.2 * w)) ** 2) * live * (R > 0.12); over(im, (0.86, 0.75, 0.57), lip * 0.34)
        cr = 1 - smooth(0.05, 0.25 + 0.06 * nz(1, np.cos(th), np.sin(th), 0.8, 1.6, 3), R); over(im, (0.055, 0.038, 0.026), cr * 0.86)
        for _ in range(170):                                        # Brocken und Krümel
            a = rg.uniform(0, PI2); r = 0.16 + 0.74 * rg.random() ** 1.2; s = 0.006 + 0.022 * rg.random() ** 3; cx, cy = r * math.cos(a), r * math.sin(a); b = rg.uniform(0, math.pi); cb, sb = math.cos(b), math.sin(b); fl = rg.uniform(1.0, 1.7); sk = rg.uniform(-0.5, 0.5)
            def stone(qx, qy): u = qx * cb + qy * sb; v = (qy * cb - qx * sb) * fl + sk * u; return np.maximum(np.maximum(np.abs(u), np.abs(v)), (np.abs(u + 0.3 * v) + np.abs(v)) * 0.74)
            e = stone(X - cx, Y - cy); sh = stone(X - cx - s * 0.35, Y - cy + s * 0.6); over(im, (0.06, 0.045, 0.03), (1 - smooth(s * 0.8, s * 1.7, sh)) * 0.5); g = rg.uniform(0.34, 0.66); top = np.clip(0.8 + 0.35 * ((Y - cy) - (X - cx) * 0.5) / s, 0.55, 1.25)[..., None]; over(im, np.array([g, g * 0.84, g * 0.64], np.float32) * top, (1 - smooth(s * 0.8, s * 1.05, e)) * 0.95)
        im[..., 3] *= 1 - smooth(0.88, 0.99, R)
    elif k == 1:                                                    # Brandfleck: weicher Rußhof mit feinen Strahlen, verkohlte, gesprungene Mitte, Ascheflaum
        c, s = np.cos(th), np.sin(th); n = nz(3, X, Y, 0.2, 1.1, 4); fine = nz(4, X, Y, 0.6, 5.5, 3); blot = nz(1, X, Y, 0.7, 2.2, 3)
        # Strahlen nur über den Winkel (sie laufen gerade vom Zentrum weg), Länge je Strahl verschieden
        r1 = nz(1, c * 1.5, s * 1.5, 0.35, 1.0, 2); r2 = nz(2, c * 3.4, s * 3.4, 0.10 + R * 0.10, 1.0, 3); reach = 0.62 + 0.10 * r1 + 0.045 * r2
        e = R / np.maximum(reach, 0.3) + 0.22 * n + 0.10 * blot
        haze = np.clip(1 - smooth(0.25, 1.42, e), 0, 1) ** 1.5; streak = np.clip(0.75 + 0.34 * r2 + 0.30 * fine + 0.35 * blot, 0.2, 1.25)
        over(im, (0.105, 0.078, 0.056), haze * 0.55 * (0.8 + 0.3 * blot))                                      # brauner Hitzerand
        over(im, (0.030, 0.026, 0.023), np.clip(haze * (0.22 + 0.62 * streak + 0.75 * (1 - smooth(0.10, 0.66, R))), 0, 0.93))
        core = 1 - smooth(0.06, 0.46, R * (1 + 0.30 * n + 0.25 * blot)); a1, a2 = worley(X * 0.98 + 0.05 * n, Y * 0.98 + 0.05 * blot, 11, 57); crust = np.exp(-((a2 - a1) / 0.055) ** 2)
        over(im, (0.016, 0.014, 0.014), core * 0.72); over(im, (0.115, 0.100, 0.092), core * (1 - crust) * np.clip(0.30 + 0.5 * fine + 0.25 * blot, 0, 0.6)); over(im, (0.004, 0.004, 0.004), core * crust * 0.85)
        ash = np.clip(nz(1, X, Y, 0.85, 3.4, 4) * 1.5 - 0.42, 0, 1) * smooth(0.14, 0.32, R) * (1 - smooth(0.42, 0.80, R)); over(im, (0.36, 0.335, 0.31), ash * 0.5)
        im[..., 3] *= 1 - smooth(0.84, 0.985, R)
    elif k == 2:                                                    # Reif: gefrorener Boden aus Eisplatten, am Rand schießen Nadeln und Eisblumen nach außen
        rg = rngs(77); ice = np.zeros_like(X); n = nz(2, X, Y, 0.4, 1.4, 4); fine = nz(4, X, Y, 0.2, 6.0, 3); c, s = np.cos(th), np.sin(th)

        def needle(x0, y0, a, L, w, b):
            x1, y1 = x0 + L * math.cos(a), y0 + L * math.sin(a); pad = 0.03; i0 = max(0, int((min(x0, x1) - pad + 1) / 2 * DCN)); i1 = min(DCN, int((max(x0, x1) + pad + 1) / 2 * DCN) + 1); j0 = max(0, int((1 - max(y0, y1) - pad) / 2 * DCN)); j1 = min(DCN, int((1 - min(y0, y1) + pad) / 2 * DCN) + 1)
            if i1 <= i0 or j1 <= j0: return
            q = (slice(j0, j1), slice(i0, i1)); u = (X[q] - x0) * math.cos(a) + (Y[q] - y0) * math.sin(a); v = -(X[q] - x0) * math.sin(a) + (Y[q] - y0) * math.cos(a); al = np.clip(u / L, 0, 1); ww = w * (1 - al) ** 0.8 + 0.0012
            ice[q] = np.maximum(ice[q], (1 - smooth(ww * 0.7, ww * 1.25, np.abs(v))) * (u > 0) * (u < L) * np.where(v > 0, b, b * 0.55))
        edge = 0.56 + 0.13 * nz(1, c * 0.9, s * 0.9, 0.3, 1.2, 3)
        for i in range(250):
            a = rg.uniform(0, PI2); j = min(DCN - 1, int((0.5 - 0.25 * math.sin(a)) * DCN)); m = min(DCN - 1, int((0.5 + 0.25 * math.cos(a)) * DCN)); r = float(edge[j, m]) * rg.uniform(0.62, 1.02); L = 0.06 + 0.24 * rg.random() ** 2.2
            needle(r * math.cos(a), r * math.sin(a), a + rg.normal(0, 0.42), min(L, 0.95 - r), rg.uniform(0.003, 0.0095), rg.uniform(0.55, 1.0))
            if rg.random() < 0.35:                                  # Seitenäste
                for g in range(3): z = r + L * (0.25 + 0.2 * g); needle(z * math.cos(a), z * math.sin(a), a + rg.choice([-1, 1]) * rg.uniform(0.8, 1.1), L * 0.32, 0.0035, 0.8)
        e = R / edge + 0.10 * n; film = np.clip(1 - smooth(0.72, 1.22, e), 0, 1)
        a1, a2 = worley(X * 0.99 + 0.05 * n, Y * 0.99 + 0.05 * nz(1, X, Y, 0.1, 1.4, 3), 7, 31); b1, b2 = worley(X * 0.99 + 0.03 * fine, Y * 0.99, 17, 32); plate = np.exp(-((a2 - a1) / 0.03) ** 2); plate2 = np.exp(-((b2 - b1) / 0.05) ** 2)
        over(im, (0.50, 0.68, 0.80), film * np.clip(0.60 + 0.22 * n, 0.2, 0.85)); over(im, (0.80, 0.91, 0.97), film * np.clip(0.26 + 0.75 * n + 0.18 * fine + 0.55 * (0.5 - a1), 0, 0.8))
        over(im, (0.26, 0.42, 0.55), film * plate * 0.75); over(im, (0.97, 1.0, 1.0), film * (0.7 * np.exp(-((a2 - a1 - 0.075) / 0.03) ** 2) + 0.16 * plate2))
        glint = np.zeros_like(X)
        for i in range(90):
            a = rg.uniform(0, PI2); r = 0.62 * rg.random() ** 0.6; q = 0.006 + 0.012 * rg.random() ** 2; dx, dy = np.abs(X - r * math.cos(a)), np.abs(Y - r * math.sin(a)); glint = np.maximum(glint, np.exp(-(dx * dy / (q * q * 0.12)) - (dx * dx + dy * dy) / (q * q * 2.2)))
        over(im, (1.0, 1.0, 1.0), film * glint * 0.85)
        glow = gaussian_filter(ice, 4); over(im, (0.62, 0.84, 0.97), np.clip(glow * 0.6, 0, 0.45)); over(im, (0.93, 0.985, 1.0), ice * 0.92)
        im[..., 3] *= 1 - smooth(0.90, 0.99, R)
    else:                                                           # Siegel (leuchtet additiv): graviertes Ringwerk, Runenband, verschlungener Stern
        line = lambda d, w: np.exp(-(d / w) ** 2)
        op = np.maximum.reduce([line(R - 0.93, 0.008), 0.85 * line(R - 0.895, 0.004), line(R - 0.70, 0.006), 0.7 * line(R - 0.675, 0.0035), 0.9 * line(R - 0.30, 0.006), 0.6 * line(R - 0.275, 0.0035)])
        deg = (th / PI2 * 72) % 1; tick = line((np.minimum(deg, 1 - deg)) / 72 * PI2 * R, 0.0045)
        op = np.maximum(op, tick * (smooth(0.857, 0.862, R) * (1 - smooth(0.893, 0.898, R)) * 0.8))
        for i in range(20):                                         # Runen stehen auf dem Band und schauen nach außen
            a = i / 20 * PI2; lx = -X * math.sin(a) + Y * math.cos(a); ly = X * math.cos(a) + Y * math.sin(a); near = (np.abs(lx) < 0.11) & (ly > 0.6); r = rune(np.where(near, lx, 9), np.where(near, ly, 9), 0.0, 0.782, 0.052, i * 3 + 1, 0.0075); op = np.maximum(op, r)
        for q, (rad, m, st, wd) in enumerate(((0.668, 7, 3, 0.0065), (0.668, 7, 2, 0.004))):                  # Siebenstern aus zwei Zügen
            P = [(rad * math.cos(i * st / m * PI2 + math.pi / 2), rad * math.sin(i * st / m * PI2 + math.pi / 2)) for i in range(m + 1)]; op = np.maximum(op, (0.95 if q == 0 else 0.55) * line(seg_dist(X, Y, P), wd))
        for i in range(7):                                          # Knoten an den Spitzen, Halbmonde dazwischen
            a = i / 7 * PI2 + math.pi / 2; cx, cy = 0.668 * math.cos(a), 0.668 * math.sin(a); d = np.hypot(X - cx, Y - cy); op = np.where(d < 0.034, op * 0.25, op); op = np.maximum(op, np.maximum(line(d - 0.036, 0.005), line(d, 0.013)))
            b = a + PI2 / 14; ux, uy = math.cos(b), math.sin(b); d1 = np.hypot(X - 0.50 * ux, Y - 0.50 * uy); d2 = np.hypot(X - 0.522 * ux, Y - 0.522 * uy); op = np.maximum(op, (1 - smooth(0.030, 0.034, d1)) * smooth(0.025, 0.029, d2) * 0.9)
        rose = np.zeros_like(X)                                     # Windrose in der Mitte
        for i in range(8):
            a = i / 8 * PI2; al = X * math.cos(a) + Y * math.sin(a); ac = -X * math.sin(a) + Y * math.cos(a); L = 0.25 if i % 2 == 0 else 0.15; w = 0.034 * np.clip(1 - al / L, 0, 1) * np.minimum(1, al / 0.03); m = (al > 0) * (1 - smooth(-0.004, 0.004, np.abs(ac) - w)); rose = np.maximum(rose, m * np.where(ac > 0, 0.95, 0.35))
        op = np.maximum(op, rose); wear = np.clip(0.80 + 0.32 * nz(3, X, Y, 0.4, 3.0, 4), 0.35, 1); op = op * wear
        glow = gaussian_filter(op, 4) * 0.55 + gaussian_filter(op, 14) * 0.55; fillr = 0.10 * smooth(0.70, 0.93, R) * (1 - smooth(0.93, 0.95, R)) + 0.10 * np.exp(-(R / 0.32) ** 2)
        a = np.clip(np.maximum(op, glow) + fillr * (0.7 + 0.5 * nz(1, X, Y, 0.1, 1.6, 3)), 0, 1) * (1 - smooth(0.95, 0.995, R)); im[..., :3] = 1; im[..., 3] = a
    return k, np.clip(im, 0, 1)


def ground_decals(pool):
    """oben links Bodenbruch, oben rechts Brandfleck, unten links Reif, unten rechts Siegel; sRGB-Farbe + Deckkraft (nicht vormultipliert)"""
    from PIL import Image
    out = np.zeros((2 * DCN, 2 * DCN, 4), np.float32)
    for k, im in pool.imap_unordered(decal_cell, range(4)):
        r, c = divmod(k, 2); ok = im[..., 3] > 2 / 255; i = distance_transform_edt(~ok, return_distances=False, return_indices=True)
        rgb = im[..., :3][i[0], i[1]]; im = np.dstack([np.where(ok[..., None], im[..., :3], gaussian_filter(rgb, (3, 3, 0))), im[..., 3]]); out[r * DCN:(r + 1) * DCN, c * DCN:(c + 1) * DCN] = im
    p = os.path.join(OUT, 'ground_decals.webp'); Image.fromarray(np.clip(out * 255 + 0.5, 0, 255).astype(np.uint8), 'RGBA').save(p, 'WEBP', quality=88, alpha_quality=92, method=6, exact=True)
    print('== ground_decals: %d KB' % (os.path.getsize(p) // 1024), flush=True)
    os.makedirs(SHEET_DIR, exist_ok=True); bg = np.zeros((2 * DCN, 2 * DCN, 3), np.float32) + np.array([0.76, 0.64, 0.44]); bg[DCN:, :] = (0.32, 0.31, 0.30)
    a = out[..., 3:]; im = bg * (1 - a) + out[..., :3] * a; s = (slice(DCN, None), slice(DCN, None)); im[s] = np.clip(bg[s] * 0.5 + out[s][..., :3] * a[s] * np.array([1.0, 0.7, 0.3]), 0, 1)
    Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8)).save(os.path.join(SHEET_DIR, 'ground_decals.jpg'), quality=92)


def sheet(names):
    from PIL import Image
    os.makedirs(SHEET_DIR, exist_ok=True)
    for name in names:
        E = EFFECTS[name]; a = np.asarray(Image.open(os.path.join(OUT, 'vfx_flipbook_%s.webp' % name)).convert('RGB'), np.float32) / 255; R, G = a[..., 0], a[..., 1]
        if E['mode'] == 'smoke':
            bg = np.zeros(a.shape, np.float32) + np.array([0.05, 0.16, 0.22] if E['palette'] == 'water' else [0.3, 0.42, 0.55], np.float32)
            out = np.clip(bg * (1 - G[..., None]) + B.ramp(E['palette'], R) * G[..., None], 0, 1) ** (1 / 1.9)
        else:
            out = np.array([0.05, 0.055, 0.07], np.float32) + B.ramp(E['palette'], R) * G[..., None]; out = np.clip(out / (1 + out) * 1.6, 0, 1) ** (1 / 2.2)
        Image.fromarray((out * 255).astype(np.uint8)).resize((1024, int(1024 * E['aspect'])), Image.LANCZOS).save(os.path.join(SHEET_DIR, name + '.jpg'), quality=88)
    print('== Blätter:', SHEET_DIR)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    names = [a for a in args if a in EFFECTS] or ([] if args else list(EFFECTS))
    if '--sheet' in sys.argv:
        sheet(names or list(EFFECTS)); return
    import multiprocessing as mp
    man_path = os.path.join(OUT, 'manifest.json'); man = json.load(open(man_path, encoding='utf-8'))
    with mp.Pool(min(6, os.cpu_count() or 2)) as pool:
        for n in names:
            man['atlases'][n] = build(n, pool)
        if not args or 'smoke_volume' in args:
            smoke_volume(pool)
        if not args or 'ground_decals' in args:
            ground_decals(pool)
    if not args or 'particle_atlas' in args:
        particle_atlas()
    with open(man_path, 'w', encoding='utf-8') as fh:
        json.dump(man, fh, indent=1, ensure_ascii=False)
    sheet(names)


if __name__ == '__main__':
    main()
