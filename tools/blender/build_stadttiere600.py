# Tiere der Hafenstadt 6.0 (Blender 5.3, headless): Hund, Katze (liegend und laufend), Krabbe – in Teilen, die das Spiel bewegt (Kopf, Beine, Schwanz).
#   blender --background --factory-startup --python tools/blender/build_stadttiere600.py -- [--bild]
# Danach: node tools/fauna600/packstadt.mjs (meshopt-GLB nach public/assets/world/fauna600/stadt.glb).
# Maße in Metern, Achsen beim Bauen: x links, y = −vorn, z oben (Export: Spiel +Z = vorn, +Y = oben). Fell, Zeichnung und Augen werden je Bildpunkt aus der
# Lage auf dem Körper gerechnet und liegen auf EINEM Kartenblatt (Farbe, Relief, Verdeckung/Rauheit) für alle Tiere. Über dem Körper liegen Haarbüschel (`haare`): kleine
# ausgestanzte Karten in Strichrichtung mit der Normale der Haut, je Seite eine Fläche (beide Seiten gleich beleuchtet); ihre Zeichnung steht im obersten Streifen des Blatts. Drehpunkte: Hundebein an der Hüfte, Hundekopf am Halsende, Katzenbein an der Hüfte, Schwanzglied an der Wurzel (zeigt nach hinten).
import sys, os, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, 'fauna600')); sys.dont_write_bytecode = True
import bpy, numpy as np, faunalib as L
from mathutils import Vector
OUT = os.path.abspath(os.path.join(HERE, '../../qa_tmp/600_aaa_masterwork/c2/stadt')); os.makedirs(OUT, exist_ok=True)
S = L.smooth


def rohr(P, n=28, k=8, fein=5):
    """Körper entlang einer Bahn: P = Liste (vorn, hoch, halbe Breite, halbe Höhe oben, halbe Höhe unten[, seitlich]); glatt zwischen den Stützen, runde Enden"""
    P = np.array([(*p, 0.0)[:6] if len(p) < 6 else p for p in P], float); m = len(P); t = np.arange(m, dtype=float); tab = [(t[i], *P[i]) for i in range(m)]; T = np.linspace(0, m - 1, (m - 1) * k + 1)
    C = np.stack([L.kurve(tab, q + 1, T) for q in range(6)], 1); R = []; a = np.linspace(0, 2 * np.pi, n, endpoint=False); d = np.gradient(C[:, :2], axis=0); d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    # quer zur Bahn „oben“: am Anfang nach oben (bei senkrechten Bahnen nach vorn), danach stetig (kein Umklappen, wenn die Bahn durch die Senkrechte geht)
    U = np.stack([-d[:, 1], d[:, 0]], 1); U *= -1 if (U[0, 1] < -0.5 or (abs(U[0, 1]) <= 0.5 and U[0, 0] < 0)) else 1
    for i in range(1, len(U)):
        if U[i] @ U[i - 1] < 0: U[i] = -U[i]
    def ring(c, e, f, v, up):
        # e = Richtung der Bahn (vorn, hoch); f = Größe, v = Vorschub entlang der Bahn
        h = np.where(np.sin(a) >= 0, c[3], c[4]) * np.sin(a) * f; fw = c[0] + e[0] * v + up[0] * h; hi = c[1] + e[1] * v + up[1] * h
        return np.stack([c[5] + c[2] * f * np.cos(a), -fw, hi], 1)
    r0 = min(C[0, 2], C[0, 3]); r1 = min(C[-1, 2], C[-1, 3])
    for q in range(fein, 0, -1): w = q / fein * np.pi / 2 * 0.97; R.append(ring(C[0], d[0], np.cos(w), -np.sin(w) * r0, U[0]))
    for i in range(len(C)): R.append(ring(C[i], d[i], 1.0, 0.0, U[i]))
    for q in range(1, fein + 1): w = q / fein * np.pi / 2 * 0.97; R.append(ring(C[-1], d[-1], np.cos(w), np.sin(w) * r1, U[-1]))
    return L.ringe('rohr', R)


def ball(x, f, h, rx, rf, rh, dreh=0.0, n=20, m=14):
    """Ellipsoid (Mitte links/vorn/hoch, Halbachsen), um die Querachse gedreht"""
    R = []; c, s = np.cos(dreh), np.sin(dreh)
    for w in np.linspace(-np.pi / 2 * 0.985, np.pi / 2 * 0.985, m):
        a = np.linspace(0, 2 * np.pi, n, endpoint=False); X = rx * np.cos(w) * np.cos(a); H = rh * np.cos(w) * np.sin(a); Fv = np.full(n, rf * np.sin(w)); R.append(np.stack([x + X, -(f + Fv * c - H * s), h + Fv * s + H * c], 1))
    return L.ringe('ball', R)


def ohr(sg, wurzel, spitze, breit, dick, kipp, knick=0.0, klapp=0.0, ab=0.42):
    """Ohr als gewölbtes Blatt: Wurzel und Spitze (links, vorn, hoch), Breite, Dicke; kipp = Öffnung nach vorn/außen, knick = Spitze neigt sich nach vorn, klapp = Winkel (rad), um den die obere Hälfte nach vorn überfällt (Kippohr)"""
    W = np.array(wurzel, float); Z = np.array(spitze, float); R = []; ach = Z - W; ln = np.linalg.norm(ach); ach /= ln; quer = np.array([np.cos(kipp), np.sin(kipp), 0.0]); quer -= ach * (quer @ ach); quer /= np.linalg.norm(quer); nn = np.cross(ach, quer)
    if nn[1] < 0: nn = -nn
    tt = np.linspace(0, 1, 121); wk = klapp * S(ab, ab + 0.32, tt); hoch = np.concatenate([[0], np.cumsum(np.cos(wk[1:]) / 120)]); vor = np.concatenate([[0], np.cumsum(np.sin(wk[1:]) / 120)])
    for t in np.linspace(0, 1, 14 if not klapp else 26):
        b = breit * ((1 - t ** 2.3) ** 0.62 * 0.92 + 0.08 if klapp else (1 - t) ** 0.72 * 0.95 + 0.05); dw = float(np.interp(t, tt, wk)); n2 = nn * np.cos(dw) - ach * np.sin(dw); c = W + ach * ln * float(np.interp(t, tt, hoch)) + nn * ln * float(np.interp(t, tt, vor)) + nn * (knick * t * t) - ach * abs(knick) * 0.4 * t * t; a = np.linspace(0, 2 * np.pi, 16, endpoint=False); q = np.cos(a); h = 0.32 * breit * (1 - q * q) * (1 - 0.6 * t)
        R.append(np.array([(c + quer * b * q[j] + n2 * (np.sin(a[j]) * dick * 0.5 * (1 - 0.6 * t) - h[j])) * np.array([sg, -1, 1]) for j in range(16)]))
    return L.ringe('ohr', R)


SIZE = 1536; BAND = 0.125                                 # Kartenblatt; oberster Streifen = Haarbüschel (12 Felder: 6 Töne × 2 Büschel)
HAAR = {}; TOENE = np.array([(0.250, 0.124, 0.054), (0.070, 0.040, 0.026), (0.54, 0.46, 0.35), (0.165, 0.145, 0.122), (0.036, 0.031, 0.026), (0.62, 0.58, 0.51)])


def haare(dichte, laenge, strich, abstand, hub=0.30, breite=0.55, toene=(0, 1, 2), hoechstens=700, seed=5):
    """Haarbüschel auf das zuletzt gebaute Teil: Wurzeln mit Mindestabstand auf der Haut (Dichte 0 … 1), Länge in m, Strichrichtung; zwei Knicke, zur Spitze hin fallend.
    `hub` = Aufstellung (Zahl oder Funktion): unter 0,17 liegt das Büschel flach an (eine Fläche), darüber steht es ab (gedreht, zwei Flächen)"""
    name, h, o, farbe, aug, karte = TEILE[-1]; V = L.ecken(h); N = L.normalen(h); rg = np.random.default_rng(seed); a = h.data.attributes.get('auge'); e = np.zeros(len(V), dtype=np.float32)
    if a is not None: a.data.foreach_get('value', e)
    x, f, z = V[:, 0], -V[:, 1], V[:, 2]; D_ = np.clip(dichte(x, f, z, N), 0, 1) * (e < 0.5); K = {}; W = []
    if aug is not None: D_ *= np.min([np.linalg.norm(V - np.array([q[0], -q[1], q[2]])[None], axis=1) for q in aug[0]], axis=0) > aug[1] * 2.2
    for i in rg.permutation(np.flatnonzero(rg.random(len(V)) < D_)):
        if len(W) >= hoechstens: break
        c = tuple(np.floor(V[i] / abstand).astype(int)); nah = False
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    for j in K.get((c[0] + dx, c[1] + dy, c[2] + dz), ()): nah = nah or ((V[i] - V[j]) ** 2).sum() < abstand * abstand
        if not nah: K.setdefault(c, []).append(i); W.append(i)
    W = np.array(W); P, n = V[W], N[W]; ln = laenge(x[W], f[W], z[W], n) * rg.uniform(0.75, 1.2, len(W)); s = np.array(strich(x[W], f[W], z[W], n), float).T; nrm = lambda q: q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9)
    s += rg.normal(0, 0.16, s.shape); T = nrm(s - n * (s * n).sum(1, keepdims=True)); hb = (hub(x[W], f[W], z[W], n) if callable(hub) else np.full(len(W), hub))[:, None]; ab_ = hb[:, 0] > 0.17; hb = hb * rg.uniform(0.7, 1.35, hb.shape); d0 = nrm(T + n * hb); d1 = nrm(T + n * hb * np.where(ab_, 0.3, -0.2)[:, None] + np.array([0, 0, -0.16])); w = nrm(np.cross(d0, n)); t = rg.uniform(-1, 1, (len(W), 1)) * np.where(ab_, 1.10, 0.28)[:, None]; w = w * np.cos(t) + np.cross(d0, w) * np.sin(t)
    C = farbe(x[W], f[W], z[W], n, P); k = np.array(toene)[(np.linalg.norm(np.log(np.maximum(C, 0.004))[:, None] - np.log(TOENE[list(toene)])[None], axis=2) * np.array([1.0, 1.45, 1.0])[None]).argmin(1)]; zelle = k * 2 + rg.integers(0, 2, len(W)); B = (ln * breite * 0.5)[:, None]; Lh = (ln * 0.5)[:, None]
    p0 = P - n * 0.0018; p1 = P + d0 * Lh; p2 = p1 + d1 * Lh; Vv, Ff, Uu, Nn = [], [], [], []; u0 = (zelle + 0.03) / 12; u1 = (zelle + 0.97) / 12; vv = (1 - BAND * 0.985, 1 - BAND * 0.5, 1 - BAND * 0.02)
    for sg in (1, -1):
        # flache Büschel nur mit der Außenseite (dort, wo die Fläche zur Haut-Normale zeigt)
        J = np.flatnonzero(ab_ | (((np.cross(w, d0) * n).sum(1) > 0) == (sg > 0))); g = np.cross(w, d0)[J] * sg * 0.0004; b0 = sum(len(q) for q in Vv); m = len(J); q = np.arange(m) + b0
        for p, v in zip((p0, p1, p2), vv):
            for sd, u in ((-1, u0), (1, u1)): Vv.append(p[J] + w[J] * B[J] * sd + g); Uu.append(np.stack([u[J], np.full(m, v)], 1)); Nn.append(nrm(n[J] + T[J] * 0.10 + w[J] * sd * 0.12))
        for r in (0, 1):
            a_, b_, c_, d_ = q + r * 2 * m, q + (r * 2 + 1) * m, q + (r * 2 + 3) * m, q + (r * 2 + 2) * m; Ff.append(np.stack([a_, b_, c_, d_] if sg > 0 else [a_, d_, c_, b_], 1))
    HAAR[name] = tuple(np.concatenate(q) for q in (Vv, Ff, Uu, Nn)); print(name, 'Büschel', len(W), flush=True)


def buescheln(o):
    """Haarkarten an das Spielnetz hängen; der Körper behält seine Normalen, die Karten tragen die der Haut"""
    if o.name not in HAAR: return
    V, F_, U, N = HAAR[o.name]; n0 = L.normalen(o); k = L.netz('haar', V, [tuple(dict.fromkeys(int(q) for q in r)) for r in F_]); u = k.data.uv_layers.new(name='UVMap'); vi = np.empty(len(k.data.loops), dtype=np.int64); k.data.loops.foreach_get('vertex_index', vi); u.data.foreach_set('uv', U[vi].astype(np.float32).ravel())
    if len(k.data.vertices) != len(V): raise SystemExit('Haarnetz verändert')
    L.aktiv(o); k.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.join()
    for p in o.data.polygons: p.use_smooth = True
    o.data.normals_split_custom_set_from_vertices([tuple(map(float, q)) for q in np.concatenate([n0, N])])


def haarblatt(F, A):
    """Zeichnung der Büschel in den obersten Streifen: Strähnen mit spitz zulaufenden Enden, an der Wurzel dunkel, zur Spitze hell"""
    H = int(SIZE * BAND); w = SIZE // 12; rg = np.random.default_rng(31); y = 1 - (np.arange(H) + 0.5) / H; X = np.arange(w) + 0.5
    for z in range(12):
        ton = TOENE[z // 2]; a = np.zeros((H, w)); c = np.tile(ton * 0.92, (H, w, 1))
        for q in range(26):
            x0 = w * rg.uniform(0.14, 0.86); x1 = w * (0.5 + (x0 / w - 0.5) * 0.75 + rg.normal(0, 0.10)); l_ = rg.uniform(0.62, 0.99); b = rg.uniform(2.6, 5.4) * w / 128; hell = rg.uniform(0.80, 1.20); bg = rg.normal(0, 0.06) * w
            t = y / l_; mx = x0 + (x1 - x0) * t + bg * np.sin(np.clip(t, 0, 1) * np.pi); hw = b * np.maximum(1 - t, 0) ** 0.55 * (t < 1); d = np.abs(X[None] - mx[:, None]); k = np.clip(hw[:, None] - d + 0.5, 0, 1) * (hw[:, None] > 0.3); rund = 1 - 0.35 * np.clip(d / np.maximum(hw[:, None], 1), 0, 1) ** 2
            col = ton[None, None] * (hell * (0.80 + 0.32 * np.clip(y / 0.75, 0, 1)))[:, None, None] * rund[..., None]; c = c * (1 - k[..., None]) + col * k[..., None]; a = np.maximum(a, k)
        s0 = slice(z * w, z * w + w); F[:H, s0] = np.clip(c, 0.003, 0.95); A[:H, s0] = np.maximum(a, 0.012)
    r0 = int(H * 0.92); m0 = int(11.5 * w); F[r0 - 5:r0 + 6, m0 - 6:m0 + 7] = (0.80, 0.78, 0.72); A[r0 - 5:r0 + 6, m0 - 6:m0 + 7] = 1.0      # Schnurrhaare


TEILE = []                                                # (Name, dichtes Netz, Spielnetz, Farbrechnung, Augen, Kartendichte)


def fertig(name, teile, voxel, tris, farbe, glatt=4, dicht=None, karte=1.0):
    h = L.verschmelzen(teile, voxel); L.glaetten(h, glatt); h.name = name + '_h'
    o = h.copy(); o.data = h.data.copy(); o.name = name; bpy.context.scene.collection.objects.link(o); L.reduzieren(o, tris, dicht); V = L.ecken(o)
    print(name, L.zahl(h), '->', L.zahl(o), 'Dreiecke', [round(float(v), 3) for v in (*V.min(0), *V.max(0))], flush=True); TEILE.append([name, h, o, farbe, None, karte]); return o


def misch(C, D, k):
    return C * (1 - k[:, None]) + np.array(D)[None] * k[:, None]


# ---------------------------------------------------------------- Hund: mittelgroßer Hafenhund, sandbraun mit dunklem Sattel, weißer Brust und Socken
BRAUN = (0.235, 0.115, 0.048); SATTEL = (0.052, 0.030, 0.020); WEISS = (0.52, 0.45, 0.355); DUNKEL = (0.018, 0.014, 0.012)
KURZ = 0.68; HALS = np.array([0.335, 0.685])     # Drehpunkt des Kopfes (vorn, hoch)


def fell(V, f=(26, 9, 26), s=3):
    q = V * np.array(f)[None]; return 0.6 * L.fbm(q, 1.0, s, 3) + 0.4 * L.fbm(q, 4.2, s + 5, 3)


def hund_rumpf():
    rumpf = rohr([(-0.325, 0.545, 0.040, 0.038, 0.040), (-0.285, 0.535, 0.082, 0.078, 0.080), (-0.205, 0.525, 0.106, 0.098, 0.106), (-0.11, 0.515, 0.098, 0.093, 0.096), (-0.02, 0.505, 0.101, 0.096, 0.108),
                  (0.07, 0.497, 0.115, 0.106, 0.138), (0.15, 0.492, 0.121, 0.122, 0.163), (0.215, 0.505, 0.112, 0.128, 0.160), (0.265, 0.540, 0.090, 0.112, 0.120)], 32)
    hals = rohr([(0.165, 0.545, 0.085, 0.085, 0.110), (0.235, 0.600, 0.079, 0.080, 0.092), (0.268, 0.629, 0.071, 0.073, 0.076), (0.292, 0.650, 0.062, 0.063, 0.065)], 26)
    band = []; ax = np.array([0.80, 0.60]); up = np.array([-0.60, 0.80]); mi = HALS - ax * 0.020
    for w in np.linspace(0, 2 * np.pi, 40, endpoint=False):
        band.append(np.array([[0.0665 * np.cos(w) * q, -(mi[0] + ax[0] * e + up[0] * 0.0665 * np.sin(w) * q), mi[1] + ax[1] * e + up[1] * 0.0665 * np.sin(w) * q] for e, q in ((-0.013, 1.0), (-0.011, 1.075), (0.011, 1.075), (0.013, 1.0), (0.011, 0.86), (-0.011, 0.86))]))
    n = len(band); m = 6; V_ = [p for r_ in band for p in r_]; F_ = [(i * m + j, i * m + (j + 1) % m, ((i + 1) % n) * m + (j + 1) % m, ((i + 1) % n) * m + j) for i in range(n) for j in range(m)]
    T = [rumpf, hals, L.netz('band', V_, F_), ball(0, mi[0] - up[0] * 0.0665 * -1 * -1.18, mi[1] - up[1] * 0.0665 * 1.18, 0.0050, 0.012, 0.012)]
    for sg in (1, -1):
        T.append(ball(sg * 0.075, 0.200, 0.462, 0.049, 0.070, 0.118, 0.26)); T.append(ball(sg * 0.070, 0.150, 0.545, 0.034, 0.050, 0.070, -0.5)); T.append(ball(sg * 0.074, -0.212, 0.472, 0.053, 0.092, 0.120, -0.2))
    T.append(rohr([(-0.300, 0.590, 0.034, 0.030, 0.034), (-0.365, 0.612, 0.028, 0.027, 0.030), (-0.425, 0.665, 0.030, 0.030, 0.036), (-0.462, 0.735, 0.029, 0.029, 0.040), (-0.470, 0.800, 0.021, 0.020, 0.030), (-0.452, 0.845, 0.009, 0.008, 0.010)], 18))
    def farbe(x, f, h, N, V):
        g = fell(V); C = np.tile(np.array(BRAUN), (len(x), 1)) * (1 + 0.42 * g)[:, None]; sat = S(0.555, 0.625, h + 0.022 * g - 0.10 * S(0.10, 0.30, f)) * S(-0.42, -0.30, f) * (1 - S(0.22, 0.33, f)); C = misch(C, SATTEL, np.clip(sat, 0, 1) * 0.92)
        bauch = S(0.10, -0.75, N[:, 2]) * S(0.50, 0.42, h) * 0.75; C = misch(C, (0.40, 0.29, 0.19), np.clip(bauch, 0, 1)); brust = S(0.16, 0.26, f + 0.012 * g) * S(0.060, 0.030, np.abs(x)) * S(0.60, 0.50, h); C = misch(C, WEISS, np.clip(brust, 0, 1) * 0.95); keh = S(0.25, 0.60, N @ np.array([0.0, -0.62, -0.78])) * S(0.19, 0.24, f) * S(0.052, 0.026, np.abs(x) + 0.008 * g) * S(0.52, 0.56, h); C = misch(C, WEISS, np.clip(keh, 0, 1) * 0.95)
        rute = S(-0.33, -0.42, f); C = misch(C, SATTEL, rute * S(-0.2, 0.6, -N[:, 1] * 0 + (h - 0.60) * 3) * 0.55); C = misch(C, WEISS, S(0.800, 0.832, h + 0.008 * g) * (f < -0.3)); e = (f - HALS[0]) * 0.80 + (h - HALS[1]) * 0.60 + 0.020; q = np.hypot(x, (f - HALS[0]) * -0.60 + (h - HALS[1]) * 0.80); lb = S(0.0165, 0.0145, np.abs(e)) * S(0.0640, 0.0660, q) * (f > 0.2); C = misch(C, (0.115, 0.030, 0.018), lb * 1.0); C = misch(C, (0.55, 0.36, 0.11), (np.abs(x) < 0.0075) * lb * (h < HALS[1] - 0.05)); return C * (0.62 + 0.38 * S(-1.0, 0.1, N[:, 2]))[:, None]
    fertig('hund_rumpf', T, 0.0046, 2800, farbe, 14)
    band_ = lambda x, f, h: (np.abs((f - HALS[0]) * 0.80 + (h - HALS[1]) * 0.60 + 0.020) < 0.034) & (f > 0.2) & (h > 0.56)
    hals_ = lambda f, h: S(0.15, 0.24, f) * S(0.44, 0.53, h); rute_ = lambda f, h: S(-0.315, -0.36, f) * S(0.55, 0.60, h)
    ab = lambda x, f, h, N: np.clip(0.10 + 0.20 * hals_(f, h) + 0.24 * rute_(f, h) + 0.16 * S(-0.35, -0.8, N[:, 2]) + 0.16 * S(-0.255, -0.30, f) * S(0.62, 0.55, h), 0, 0.34)
    haare(lambda x, f, h, N: (0.85 + 0.15 * hals_(f, h)) * ~band_(x, f, h),
          lambda x, f, h, N: 0.029 + 0.016 * hals_(f, h) + 0.010 * S(-0.2, -0.8, N[:, 2]) + 0.012 * S(-0.25, -0.30, f) + rute_(f, h) * (0.006 + 0.030 * S(0.5, -0.6, N[:, 2] * 0.5 + N[:, 1] * 0.5)),
          lambda x, f, h, N: (x * 0.8, 1.0 - 0.75 * hals_(f, h) - 0.65 * rute_(f, h), -0.22 - 0.85 * hals_(f, h) + rute_(f, h) * (0.35 + 1.1 * S(0.60, 0.70, h)) - 0.5 * S(-0.24, -0.30, f) * (1 - rute_(f, h))), 0.0148, ab, 0.62, (0, 1, 2), 1900)


def hund_kopf():
    # Raum: Drehpunkt = Halsende (0, 0, 0)
    T = [ball(0, 0.0, 0.0, 0.056, 0.055, 0.058), rohr([(-0.004, 0.000, 0.056, 0.055, 0.057), (0.020, 0.055, 0.064, 0.060, 0.064), (0.050, 0.098, 0.070, 0.060, 0.062)], 24),
         rohr([(-0.022, 0.100, 0.040, 0.036, 0.040), (0.015, 0.108, 0.069, 0.058, 0.060), (0.062, 0.108, 0.073, 0.060, 0.058), (0.105, 0.099, 0.063, 0.052, 0.050), (0.136, 0.083, 0.045, 0.029, 0.041), (0.180, 0.073, 0.037, 0.026, 0.036), (0.222, 0.069, 0.034, 0.025, 0.033), (0.246, 0.068, 0.026, 0.020, 0.025)], 30),
         ball(0, 0.254, 0.084, 0.0165, 0.0125, 0.0120), ball(0, 0.150, 0.046, 0.030, 0.075, 0.017, -0.05)]
    for sg in (1, -1):
        T.append(ball(sg * 0.044, 0.045, 0.082, 0.030, 0.045, 0.034)); T.append(ball(sg * 0.034, 0.108, 0.133, 0.019, 0.022, 0.012))
        T.append(ohr(sg, (0.043, 0.026, 0.124), (0.080, 0.034, 0.232), 0.0455, 0.0140, 0.50, 0.008))  # Stehohr des Schäferhunds, leicht nach außen und vorn (Kippohren wirkten aus der Nähe wie Bärenohren)
    aug = [np.array([0.0425, 0.1185, 0.1020]), np.array([-0.0425, 0.1185, 0.1020])]
    def farbe(x, f, h, N, V):
        g = fell(V, (30, 12, 30), 9); C = np.tile(np.array(BRAUN), (len(x), 1)) * (1 + 0.38 * g)[:, None]; C = misch(C, SATTEL, S(0.112, 0.150, h + 0.010 * g) * S(0.140, 0.070, f) * 0.85); mz = S(0.112, 0.170, f + 0.010 * g - 0.10 * (h - 0.075)); C = misch(C, (0.105, 0.060, 0.038), mz * 0.8)
        C = misch(C, WEISS, S(0.055, 0.030, h) * S(0.235, 0.06, f) * S(0.05, 0.02, np.abs(x)) * (f > -0.02) * 0.9); C = misch(C, WEISS, S(0.0085, 0.0040, np.abs(x)) * S(0.070, 0.100, f) * S(0.200, 0.150, f) * (h > 0.09) * 0.8); br = np.exp(-(((np.abs(x) - 0.034) / 0.012) ** 2 + ((f - 0.118) / 0.016) ** 2 + ((h - 0.130) / 0.010) ** 2)); C = misch(C, (0.42, 0.26, 0.12), br * 0.75)
        C = misch(C, DUNKEL, np.clip(S(0.2435, 0.2485, f) * (h > 0.070), 0, 1)); maul = np.exp(-((h - 0.0515 - 0.05 * (f - 0.20)) / 0.0034) ** 2) * S(0.130, 0.150, f) * S(0.250, 0.238, f); C = misch(C, DUNKEL, maul * 0.85); oh = S(0.160, 0.172, h) * (np.abs(x) > 0.03); C = misch(C, SATTEL, oh * 0.75); C = misch(C, (0.27, 0.155, 0.110), oh * S(0.30, 0.80, -N[:, 1]) * S(0.226, 0.195, h) * 0.6)
        return C * (0.66 + 0.34 * S(-1.0, 0.1, N[:, 2]))[:, None]
    # Fang kürzer und breiter (sonst wirkt der Kopf wie der eines Fuchses); die Zeichnung rechnet mit den ungestauchten Lagen
    for t in T: V = L.ecken(t); vf = -V[:, 1]; V[:, 0] *= 1 + 0.20 * S(0.115, 0.165, vf); V[:, 1] = -np.where(vf > 0.11, 0.11 + (vf - 0.11) * KURZ, vf); L.setzen(t, V)
    o = fertig('hund_kopf', T, 0.0028, 2400, lambda x, f, h, N, V: farbe(x, np.where(f > 0.11, 0.11 + (f - 0.11) / KURZ, f), h, N, V), 9, lambda V: np.maximum(0.45 * S(0.05, 0.12, -V[:, 1]), 0.8 * S(0.150, 0.165, V[:, 2])), 1.5)
    augen(o, aug, 0.0122, (0.135, 0.052, 0.014), False, 0.66)
    haare(lambda x, f, h, N: S(0.108, 0.075, f) * (np.sqrt(x * x + f * f + h * h) > np.where((f > 0.0) & (h < 0.02), 0.050, 0.078)) * (0.62 + 0.38 * S(0.3, -0.4, N[:, 2])) * ((h < 0.150) | (np.abs(x) < 0.036)), lambda x, f, h, N: 0.015 + 0.012 * S(0.07, 0.03, f) + 0.008 * S(0.05, 0.02, h),
          lambda x, f, h, N: (x * 3.0, np.ones(len(x)), np.full(len(x), -0.35)), 0.0098, lambda x, f, h, N: 0.11 + 0.17 * S(0.055, 0.02, f), 0.62, (0, 1, 2), 640, 7)


def augen(o, orte, r, iris, schlitz=False, tief=None):
    """Augen als eigene kleine Kugeln (in beide Netze); Lidrand, Iris, Pupille rechnet `augenfarbe` je Bildpunkt"""
    T = TEILE[-1]
    if tief is not None:                                   # auf die Haut setzen: Strahl von innen nach außen, Mitte um `tief` · r eingesenkt
        from mathutils.bvhtree import BVHTree
        me = T[1].data; bv = BVHTree.FromPolygons([v.co[:] for v in me.vertices], [p.vertices[:] for p in me.polygons]); neu = []
        for a in orte:
            q = np.array([np.sign(a[0]) * 0.60, -0.78, 0.16]); q /= np.linalg.norm(q); M = np.array([a[0], -a[1], a[2]]); o_ = Vector(tuple(M + q * 0.08)); hit = bv.ray_cast(o_, Vector(tuple(-q)))[0]; z = np.array(hit) - q * r * tief; neu.append(np.array([z[0], -z[1], z[2]]))
        orte = neu; print('Augen', [[round(float(v), 4) for v in a] for a in orte], flush=True)
    T[4] = (orte, r, iris, schlitz)
    for k in (1, 2):
        g = T[k]; me = g.data; at = me.attributes.new('auge', 'FLOAT', 'POINT'); at.data.foreach_set('value', np.zeros(len(me.vertices), dtype=np.float32)); K = []
        for a in orte:
            b = ball(a[0], a[1], a[2], r, r, r, 0, 28 if k == 1 else 14, 20 if k == 1 else 10); q = b.data.attributes.new('auge', 'FLOAT', 'POINT'); q.data.foreach_set('value', np.ones(len(b.data.vertices), dtype=np.float32)); K.append(b)
        L.aktiv(g)
        for t in K: t.select_set(True)
        bpy.context.view_layer.objects.active = g; bpy.ops.object.join()
    return o


def augenfarbe(P, A, FELL):
    """Farbe und Rauheit der Augen-Bildpunkte: mandelförmige Öffnung mit Lidern im Fellton (FELL), dunkler Lidrand, Iris, Pupille (Katze: Schlitz)"""
    orte, r, iris, schlitz = A; M = np.array([[a[0], -a[1], a[2]] for a in orte]); d = np.linalg.norm(P[:, None] - M[None], axis=2); m = M[d.argmin(1)]; q = (P - m) / r; s = np.sign(m[:, 0])
    B = np.stack([s * 0.55, np.full(len(P), -0.82), np.full(len(P), 0.10)], 1); B /= np.linalg.norm(B, axis=1)[:, None]; c = (q * B).sum(1); quer = np.stack([-B[:, 1], B[:, 0], np.zeros(len(P))], 1); quer /= np.linalg.norm(quer, axis=1)[:, None]; u = (q * quer).sum(1); w = q[:, 2] - c * B[:, 2]; schraeg = w - (0.24 * u * s if schlitz else 0.08 * u * s)
    C = np.tile(np.array((0.012, 0.009, 0.008)), (len(P), 1)); rr = np.hypot(u, w); i = S(0.80, 0.70, rr); st = 1 + 0.35 * L.fbm(np.stack([np.arctan2(w, u) * 3, rr, rr * 0], 1), 4.0, 77, 2); I = np.array(iris)[None] * (st * (1.15 - 0.75 * S(0.35, 0.78, rr)))[:, None]; C = C * (1 - i[:, None]) + I * i[:, None]
    p = S(1.0, 0.75, np.hypot(u / 0.20, w / 0.62)) if schlitz else S(0.47, 0.41, rr); C = C * (1 - p[:, None]) + 0.003 * p[:, None]
    if FELL is None: return C, np.full(len(P), 0.06)
    a = np.abs(schraeg + 0.04) - np.maximum(1 - (u / (0.80 if schlitz else 0.94)) ** 2, 0) ** (0.70 if schlitz else 0.5) * (0.50 if schlitz else 0.54) - 0.02; lid = S(0.05, 0.16, a); C = misch(C, (0.010, 0.008, 0.007), S(-0.10, 0.03, a)); C = C * (1 - lid[:, None]) + FELL * lid[:, None]; return C, 0.06 + 0.80 * lid


def pfote(f, h, b, l, d):
    """Pfote mit vier Zehen; (vorn, hoch) der Mitte"""
    T = [ball(0, f, h, b * 0.92, l * 0.72, d)]
    for i, x in enumerate((-0.68, -0.24, 0.24, 0.68)): T.append(ball(x * b, f + l * (0.62 if i in (1, 2) else 0.44), h - d * 0.18, b * 0.29, l * 0.40, d * 0.80))
    return T


def hund_bein(hinten):
    if hinten: B = rohr([(-0.004, 0.010, 0.026, 0.044, 0.044), (0.010, -0.060, 0.033, 0.056, 0.050), (0.022, -0.130, 0.030, 0.043, 0.040), (0.002, -0.195, 0.023, 0.029, 0.030), (-0.044, -0.262, 0.0165, 0.020, 0.022), (-0.058, -0.300, 0.0165, 0.021, 0.021), (-0.048, -0.360, 0.0150, 0.0165, 0.0165), (-0.036, -0.415, 0.0170, 0.019, 0.019)], 20)
    else: B = rohr([(0.004, 0.010, 0.026, 0.038, 0.038), (0.000, -0.060, 0.032, 0.043, 0.043), (-0.012, -0.130, 0.028, 0.034, 0.034), (-0.012, -0.200, 0.0225, 0.025, 0.025), (-0.004, -0.280, 0.0180, 0.0195, 0.0195), (0.000, -0.335, 0.0195, 0.0205, 0.0205), (0.010, -0.385, 0.0165, 0.0175, 0.0175), (0.018, -0.418, 0.0190, 0.020, 0.020)], 20)
    p = -0.014 if hinten else 0.036
    def farbe(x, f, h, N, V):
        g = fell(V, (30, 30, 10), 21); C = np.tile(np.array(BRAUN), (len(x), 1)) * (1 + 0.40 * g)[:, None]; C = misch(C, (0.36, 0.23, 0.13), S(0.0, 0.8, (N[:, 1] if not hinten else -N[:, 1]) * -1) * 0.25); C = misch(C, WEISS, S(-0.300, -0.335, h + 0.016 * g) * 0.92); C = misch(C, DUNKEL, S(-0.4425, -0.4485, h) * 0.6); return C * (0.70 + 0.30 * S(-0.45, -0.30, h) * 1.0)[:, None]
    G = [ball(0, -0.066, -0.274, 0.0125, 0.0150, 0.0200, 0.25), ball(0, -0.012, -0.070, 0.040, 0.050, 0.085, -0.15)] if hinten else [ball(0, -0.036, -0.112, 0.0150, 0.0200, 0.0240, 0.2), ball(0, 0.004, -0.300, 0.0200, 0.0205, 0.0230), ball(0, -0.004, -0.150, 0.0290, 0.0320, 0.0600)]
    fertig('hund_bein_h' if hinten else 'hund_bein_v', [B] + G + pfote(p, -0.434, 0.031, 0.037, 0.0175), 0.0030, 800, farbe, 12, lambda V: 0.5 * S(-0.36, -0.42, V[:, 2]))
    haare(lambda x, f, h, N: S(-0.350, -0.29, h), lambda x, f, h, N: 0.018 + (0.022 if hinten else 0.018) * S(0.1, 0.7, N[:, 1]) * S(-0.30, -0.18, h), lambda x, f, h, N: (x * 2, 0.35 * np.ones(len(x)), -np.ones(len(x))), 0.0108, lambda x, f, h, N: 0.09 + 0.20 * S(0.35, 0.8, N[:, 1]) * S(-0.32, -0.22, h), 0.62, (0, 1, 2), 360, 9)


# ---------------------------------------------------------------- Katze: grau getigert, weiße Schnauze, Brust und Pfoten
GRAU = (0.150, 0.132, 0.112); STREIF = (0.030, 0.026, 0.022); KWEISS = (0.66, 0.62, 0.55)


def tiger(C, V, u, quer, k):
    """Tigerstreifen quer zur Längsrichtung u"""
    w = u * 1.0 + 0.045 * L.fbm(V, 12, 41, 2) + 0.014 * L.fbm(V, 46, 43, 2) + 0.16 * V[:, 2]; st = S(0.18, 0.62, np.sin(w * k) + 0.35 * L.fbm(V, 30, 47, 2)) * quer; return misch(C, STREIF, np.clip(st, 0, 1) * 0.85)


def katzenkopf(cf, ch, neig=0.0):
    """Kopf an (vorn, hoch); Augen- und Ohrenlage dazu"""
    T = [ball(0, cf, ch, 0.0480, 0.0480, 0.0425), ball(0, cf + 0.018, ch - 0.013, 0.0265, 0.0310, 0.0200), ball(0, cf + 0.020, ch + 0.001, 0.0110, 0.0300, 0.0150, -0.25)]
    for sg in (1, -1):
        T.append(ball(sg * 0.0105, cf + 0.0420, ch - 0.0165, 0.0125, 0.0105, 0.0088)); T.append(ball(sg * 0.026, cf + 0.010, ch - 0.012, 0.0235, 0.0280, 0.0220)); T.append(ohr(sg, (0.0265, cf - 0.004, ch + 0.0230), (0.0410, cf - 0.004, ch + 0.0690), 0.0255, 0.0125, 0.42))
    T.append(ball(0, cf + 0.0500, ch - 0.0090, 0.0056, 0.0042, 0.0038)); return T, [np.array([0.0195, cf + 0.0325, ch + 0.0045]), np.array([-0.0195, cf + 0.0325, ch + 0.0045])]


def katzenfarbe(cf, ch, laufend):
    def farbe(x, f, h, N, V):
        g = fell(V, (60, 30, 60), 51); C = np.tile(np.array(GRAU), (len(x), 1)) * (1 + 0.36 * g)[:, None]; kopf = S(cf - 0.050, cf - 0.030, f); C = tiger(C, V, f, (1 - kopf) * S(-0.55, 0.25, N[:, 2]), 118 if laufend else 104); ruecken = np.exp(-(x / 0.012) ** 2) * (N[:, 2] > 0.3) * (1 - kopf); C = misch(C, STREIF, ruecken * 0.8)
        st = kopf * S(ch + 0.012, ch + 0.022, h) * S(0.2, 0.8, np.sin(np.abs(x) * 560 + 1.4)) * (np.abs(x) < 0.030) * (h < ch + 0.045); C = misch(C, STREIF, st * 0.8); bk = kopf * S(0.026, 0.036, np.abs(x)) * (h < ch + 0.012) * S(0.25, 0.75, np.sin(h * 430 + 0.6)); C = misch(C, STREIF, bk * 0.6)
        sn = kopf * np.exp(-((x / 0.024) ** 2 + ((h - ch + 0.020) / 0.0165) ** 2)) * S(cf + 0.010, cf + 0.030, f); C = misch(C, KWEISS, np.clip(sn * 1.35, 0, 1)); C = misch(C, (0.42, 0.17, 0.14), S(cf + 0.0505, cf + 0.0520, f) * (h > ch - 0.0135) * (np.abs(x) < 0.0070)); C = misch(C, DUNKEL, np.exp(-((h - ch + 0.0245) / 0.0016) ** 2) * S(cf + 0.034, cf + 0.042, f) * 0.6)
        oh = S(ch + 0.036, ch + 0.044, h) * (np.abs(x) > 0.012); C = misch(C, (0.42, 0.24, 0.20), oh * S(0.35, 0.8, -N[:, 1]) * 0.7); br = S(cf - 0.085, cf - 0.045, f) * S(ch - 0.030, ch - 0.060, h) * S(0.050, 0.025, np.abs(x)); C = misch(C, KWEISS, br * 0.9)
        if not laufend: C = misch(C, KWEISS, S(0.140, 0.160, f) * S(0.040, 0.032, h) * 0.95)
        return C * (0.58 + 0.42 * S(-0.9, 0.2, N[:, 2]))[:, None]
    return farbe


def schnurr(cf, ch):
    """Schnurrhaare: je Seite fünf schmale helle Spitzen an der Schnauze (Farbe: dichte Stelle eines weißen Büschels)"""
    V, F_, U, N = HAAR[TEILE[-1][0]]; Vv, Ff, Uu, Nn = [V], [F_], [U], [N]; b = len(V); uv = np.array([11.5 / 12, 1 - BAND * 0.92])
    for sg in (1, -1):
        for i in range(5):
            A = np.array([sg * 0.0195, -(cf + 0.0440 - 0.0022 * (i % 2)), ch - 0.0125 - 0.0022 * i]); d = np.array([sg * 0.90, -0.10 + 0.16 * abs(i - 1.5), 0.30 - 0.17 * i]); d /= np.linalg.norm(d); l_ = 0.050 - 0.004 * abs(i - 2); q = np.cross(d, (0, -1.0, 0)); q /= np.linalg.norm(q)
            for s2 in (1, -1):
                P = [A - q * 0.00044, A + q * 0.00044, A + d * l_ * 0.55 + q * 0.00032, A + d * l_ * 0.55 - q * 0.00032, A + d * l_ + np.array([0, 0.002, -0.006])]; g = np.cross(q, d) * s2 * 0.0002
                Vv.append(np.array(P) + g); Uu.append(np.tile(uv, (5, 1))); Nn.append(np.tile(np.array([sg * 0.3, -0.7, 0.65]), (5, 1))); Fq = [(0, 1, 2, 3), (3, 2, 4, 4)]
                Ff.append(np.array([[b + k for k in (r if s2 > 0 else r[::-1])] for r in Fq])); b += 5
    HAAR[TEILE[-1][0]] = tuple(np.concatenate(q) for q in (Vv, Ff, Uu, Nn))


def katzenfell(cf, ch, laufend):
    kopf = lambda f: S(cf - 0.055, cf - 0.030, f)
    # Gesicht frei (Augen, Nase, Schnauze), Stirn und Wangen kurz, Brust und Bauch länger
    ges = lambda f, h: kopf(f) * S(ch - 0.052, ch - 0.040, h)
    haare(lambda x, f, h, N: np.where(ges(f, h) > 0.5, (f < cf + 0.014) * ((np.abs(x) > 0.027) | (h > ch + 0.017)) * (h < ch + 0.034), 1.0) * (h > (0.10 if laufend else 0.034)),
          lambda x, f, h, N: np.where(ges(f, h) > 0.5, 0.0095 + 0.007 * (h < ch + 0.012) * (f < cf + 0.004), 0.0175 + 0.0050 * S(0.0, -0.7, N[:, 2]) + 0.009 * S(0.09, 0.15, f) * S(0.25, 0.85, -N[:, 1])),
          lambda x, f, h, N: (x * 6 * ges(f, h), 1.0 - 0.6 * S(0.12, 0.17, f) * (1 - ges(f, h)), -0.15 - 0.75 * S(0.11, 0.16, f) * (1 - ges(f, h)) - 0.3 * ges(f, h) * (h < ch + 0.012)), 0.0080,
          lambda x, f, h, N: np.where(ges(f, h) > 0.5, 0.09 + 0.15 * (h < ch + 0.012) * (f < cf + 0.002), 0.10 + 0.17 * np.maximum(S(-0.35, -0.8, N[:, 2]), S(0.10, 0.15, f) * S(0.2, 0.8, -N[:, 1]))), 0.70, (3, 4, 5), 2300, 11)
    schnurr(cf, ch)


def katze_liegt():
    cf, ch = 0.205, 0.205
    T = [rohr([(-0.175, 0.078, 0.040, 0.046, 0.060), (-0.135, 0.090, 0.082, 0.072, 0.086), (-0.070, 0.095, 0.098, 0.084, 0.093), (0.005, 0.095, 0.093, 0.080, 0.093), (0.075, 0.098, 0.083, 0.076, 0.096), (0.135, 0.108, 0.066, 0.068, 0.100), (0.165, 0.125, 0.048, 0.050, 0.080)], 30),
         rohr([(0.110, 0.130, 0.058, 0.050, 0.060), (0.155, 0.165, 0.045, 0.042, 0.050), (0.195, 0.195, 0.036, 0.034, 0.038)], 22)]
    for sg in (1, -1):
        T.append(ball(sg * 0.075, -0.095, 0.062, 0.040, 0.085, 0.060, 0.15)); T.append(rohr([(0.080, 0.035, 0.024, 0.024, 0.026, sg * 0.060), (0.150, 0.022, 0.019, 0.017, 0.018, sg * 0.046), (0.190, 0.018, 0.018, 0.015, 0.015, sg * 0.030)], 14)); T.append(rohr([(-0.110, 0.020, 0.020, 0.018, 0.018, sg * 0.090), (-0.045, 0.018, 0.018, 0.016, 0.016, sg * 0.096)], 12))
    K, A = katzenkopf(cf, ch); o = fertig('katze_liegt', T + K, 0.0021, 3000, katzenfarbe(cf, ch, False), 16, lambda V: np.maximum(0.35 * S(0.15, 0.19, -V[:, 1]) * (V[:, 2] > 0.13), 0.8 * S(ch + 0.030, ch + 0.042, V[:, 2])), 1.35); augen(o, A, 0.0124, (0.27, 0.27, 0.055), True, 0.66); katzenfell(cf, ch, False)


KH = 0.150       # Hüfthöhe der laufenden Katze


def katze_laeuft():
    cf, ch = 0.205, 0.262
    T = [rohr([(-0.165, 0.188, 0.028, 0.026, 0.030), (-0.135, 0.186, 0.050, 0.042, 0.048), (-0.075, 0.186, 0.056, 0.047, 0.064), (0.000, 0.180, 0.053, 0.042, 0.062), (0.070, 0.177, 0.054, 0.048, 0.063), (0.120, 0.182, 0.047, 0.048, 0.056), (0.150, 0.196, 0.036, 0.040, 0.044)], 28),
         rohr([(0.105, 0.198, 0.042, 0.040, 0.048), (0.150, 0.225, 0.035, 0.034, 0.040), (0.190, 0.250, 0.030, 0.030, 0.032)], 20)]
    for sg in (1, -1): T.append(ball(sg * 0.035, 0.102, 0.170, 0.026, 0.040, 0.060, 0.2)); T.append(ball(sg * 0.020, 0.092, 0.215, 0.015, 0.030, 0.022, -0.3)); T.append(ball(sg * 0.037, -0.105, 0.168, 0.030, 0.056, 0.061, -0.2))
    K, A = katzenkopf(cf, ch); o = fertig('katze_laeuft', T + K, 0.0020, 2600, katzenfarbe(cf, ch, True), 14, lambda V: np.maximum(0.35 * S(0.15, 0.19, -V[:, 1]), 0.8 * S(ch + 0.030, ch + 0.042, V[:, 2])), 1.35); augen(o, A, 0.0124, (0.27, 0.27, 0.055), True, 0.66); katzenfell(cf, ch, True)


def katze_bein(hinten):
    if hinten: B = rohr([(-0.004, 0.010, 0.018, 0.034, 0.034), (0.010, -0.030, 0.017, 0.030, 0.028), (0.010, -0.062, 0.013, 0.018, 0.019), (-0.022, -0.092, 0.0095, 0.011, 0.012), (-0.026, -0.112, 0.0090, 0.010, 0.010), (-0.016, -0.140, 0.0095, 0.010, 0.010)], 16)
    else: B = rohr([(0.000, 0.012, 0.016, 0.026, 0.026), (-0.002, -0.035, 0.015, 0.020, 0.020), (-0.008, -0.070, 0.0115, 0.0130, 0.0130), (0.000, -0.110, 0.0095, 0.0100, 0.0100), (0.006, -0.138, 0.0100, 0.0105, 0.0105)], 16)
    p = -0.006 if hinten else 0.014
    def farbe(x, f, h, N, V):
        g = fell(V, (60, 60, 30), 61); C = np.tile(np.array(GRAU), (len(x), 1)) * (1 + 0.34 * g)[:, None]; C = tiger(C, V, h, S(-0.125, -0.10, h), 150); C = misch(C, KWEISS, S(-0.112, -0.122, h + 0.004 * g) * 0.95); return C * (0.72 + 0.28 * S(-0.15, -0.08, h))[:, None]
    fertig('katze_bein_h' if hinten else 'katze_bein_v', [B] + pfote(p, -0.1425, 0.0130, 0.0160, 0.0076), 0.0015, 420, farbe, 12, None, 1.2)
    haare(lambda x, f, h, N: S(-0.118, -0.100, h), lambda x, f, h, N: 0.0110 + 0.006 * S(-0.09, -0.04, h), lambda x, f, h, N: (x * 3, 0.35 * np.ones(len(x)), -np.ones(len(x))), 0.0066, 0.10, 0.70, (3, 4, 5), 170, 13)


def katze_schwanz():
    # ein kurzes Glied (neun je Katze), Wurzel im Ursprung, zeigt nach hinten; Enden rund, damit die Glieder ineinandergreifen; Haare decken die Fugen
    B = rohr([(0.007, 0.0, 0.0140, 0.0140, 0.0140), (-0.017, 0.0, 0.0145, 0.0145, 0.0145), (-0.041, 0.0, 0.0140, 0.0140, 0.0140)], 16)
    def farbe(x, f, h, N, V):
        g = fell(V, (60, 40, 60), 71); C = np.tile(np.array(GRAU), (len(x), 1)) * (1 + 0.34 * g)[:, None]; return misch(C, STREIF, S(0.2, 0.8, np.sin(f * 181 + 1.2)) * 0.9)
    fertig('katze_schwanz', [B], 0.0018, 180, farbe, 3, None, 1.2)
    haare(lambda x, f, h, N: 0.9 * S(0.004, -0.002, f) * S(-0.040, -0.034, f), lambda x, f, h, N: np.full(len(x), 0.0175), lambda x, f, h, N: (0 * x, np.ones(len(x)), 0 * x), 0.0078, 0.24, 0.72, (3, 4, 5), 52, 17)


# ---------------------------------------------------------------- Krabbe: gewölbter Panzer, zwei ungleiche Scheren, vier Beinpaare, Stielaugen
def krabbe():
    pan = []
    for w in np.linspace(-np.pi / 2 * 0.98, np.pi / 2 * 0.98, 15):
        a = np.linspace(0, 2 * np.pi, 34, endpoint=False); c = np.cos(w); r = np.where(np.sin(a) > 0, 0.052, 0.050) * (1 + 0.03 * np.sin(a * 7)) ; pan.append(np.stack([0.083 * c * np.cos(a) * (1 - 0.10 * np.maximum(-np.sin(a), 0)), -(r * c * np.sin(a)), np.full(34, 0.050 + (0.030 if w > 0 else 0.020) * np.sin(w))], 1))
    T = [L.ringe('panzer', pan)]
    def ast(P, n=12): return rohr(P, n, 5, 4)
    for sg in (1, -1):
        for i, (f0, f1, w) in enumerate(((0.026, 0.050, 0.98), (0.008, 0.016, 1.06), (-0.012, -0.022, 1.04), (-0.030, -0.062, 0.92))):
            P0 = np.array([0.066, f0, 0.047]); P1 = np.array([0.108 * w, (f0 + f1) / 2, 0.074]); P2 = np.array([0.138 * w, f1 * 0.9, 0.040]); P3 = np.array([0.150 * w, f1, 0.002])
            for A, B_, r0, r1 in ((P0, P1, 0.0085, 0.0078), (P1, P2, 0.0074, 0.0056), (P2, P3, 0.0052, 0.0018)): T.append(stab(A, B_, r0, r1, sg))
        g = 1.18 if sg > 0 else 0.92; T.append(stab((0.056, 0.036, 0.046), (0.088, 0.066, 0.056), 0.0110, 0.0110, sg)); T.append(stab((0.088, 0.066, 0.056), (0.080, 0.092, 0.050), 0.0115, 0.0140 * g, sg))
        T.append(ballq(sg, (0.071, 0.108, 0.049), (0.0190 * g, 0.0270 * g, 0.0165 * g), 0.45)); T.append(stab((0.062, 0.122, 0.052), (0.036, 0.142, 0.050), 0.0105 * g, 0.0030, sg)); T.append(stab((0.076, 0.126, 0.044), (0.052, 0.153, 0.044), 0.0080 * g, 0.0026, sg))
        T.append(stab((0.020, 0.044, 0.056), (0.024, 0.055, 0.074), 0.0040, 0.0036, sg))
    def farbe(x, f, h, N, V):
        g = 0.6 * L.fbm(V, 40, 81, 3) + 0.4 * L.fbm(V, 150, 83, 2); C = np.tile(np.array((0.30, 0.062, 0.022)), (len(x), 1)) * (1 + 0.45 * g)[:, None]; r = np.hypot(x / 0.083, f / 0.052); C = misch(C, (0.13, 0.022, 0.012), S(0.75, 0.2, r) * (h > 0.055) * 0.55); C = misch(C, (0.55, 0.30, 0.13), S(0.10, 0.42, L.fbm(V, 95, 85, 2)) * (h > 0.058) * (r < 1.0) * 0.75)
        C = misch(C, (0.55, 0.40, 0.27), S(-0.2, -0.8, N[:, 2]) * 0.8); C = misch(C, (0.045, 0.014, 0.010), S(0.130, 0.146, f) * (h > 0.02) * 0.85); C = misch(C, (0.10, 0.030, 0.018), S(0.012, 0.002, h) * 0.8); return C * (0.62 + 0.38 * S(-0.9, 0.2, N[:, 2]))[:, None]
    o = fertig('krabbe', T, 0.0017, 2300, farbe, 5, lambda V: 0.3 * (np.abs(V[:, 0]) > 0.085), 1.6); return augen(o, [np.array([0.0245, 0.0565, 0.0775]), np.array([-0.0245, 0.0565, 0.0775])], 0.0064, (0.012, 0.010, 0.009))


def stab(A, B, r0, r1, sg, n=10):
    A = np.array(A, float); B = np.array(B, float); d = B - A; ln = np.linalg.norm(d); d /= ln; u = np.cross(d, (0, 0, 1.0)); u /= np.linalg.norm(u); w = np.cross(u, d); R = []; a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    Q = [(-r0 * np.sin(t), r0 * np.cos(t)) for t in np.linspace(1.5, 0, 4)] + [(ln * k, r0 + (r1 - r0) * k) for k in (0.33, 0.66)] + [(ln + r1 * np.sin(t), r1 * np.cos(t)) for t in np.linspace(0, 1.5, 4)]
    for v, r in Q: R.append(np.array([(A + d * v + (u * np.cos(q) + w * np.sin(q)) * r) * np.array([sg, -1, 1]) for q in a]))
    return L.ringe('stab', R)


def ballq(sg, M, R3, dreh):
    o = ball(0, 0, 0, *R3); V = L.ecken(o); c, s = np.cos(dreh), np.sin(dreh); x, f = V[:, 0].copy(), -V[:, 1].copy(); X = x * c - f * s; F_ = x * s + f * c; L.setzen(o, np.stack([(M[0] + X) * sg, -(M[1] + F_), M[2] + V[:, 2]], 1)); return o


L.leeren(); hund_rumpf(); hund_kopf(); hund_bein(False); hund_bein(True); katze_liegt(); katze_laeuft(); katze_bein(False); katze_bein(True); katze_schwanz(); krabbe()
sc = bpy.context.scene; NAMEN = [t[0] for t in TEILE]
# Kartenblatt: jedes Teil nach Größe und Wichtigkeit, Augen dichter
bpy.ops.object.select_all(action='DESELECT')
for t in TEILE:
    o = t[2]; o.select_set(True); bpy.context.view_layer.objects.active = o; u = o.data.uv_layers.new(name='UVMap'); o.data.uv_layers.active = u
    for q in (t[1], o):
        if q.data.attributes.get('auge') is None: q.data.attributes.new('auge', 'FLOAT', 'POINT')
        for p in q.data.polygons: p.use_smooth = True
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.22, island_margin=0.002, area_weight=0.3, scale_to_bounds=False); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
for t in TEILE:
    me = t[2].data; U = me.uv_layers.active.data; a = np.empty(len(me.loops) * 2, dtype=np.float32); U.foreach_get('uv', a); vi = np.empty(len(me.loops), dtype=np.int64); me.loops.foreach_get('vertex_index', vi)
    e = np.empty(len(me.vertices), dtype=np.float32); me.attributes['auge'].data.foreach_get('value', e); k = np.where(e[vi] > 0.5, 2.6, 1.0) * t[5]; U.foreach_set('uv', (a.reshape(-1, 2) * k[:, None]).astype(np.float32).ravel())
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, margin=0.0022, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
for t in TEILE:
    U = t[2].data.uv_layers.active.data; a = np.empty(len(U) * 2, dtype=np.float32); U.foreach_get('uv', a); a[1::2] *= 1 - BAND - 0.004; U.foreach_set('uv', a)
STRICH = {'hund_rumpf': (330, 46, 330), 'hund_kopf': (380, 80, 380), 'hund_bein_v': (330, 330, 50), 'hund_bein_h': (330, 330, 50), 'katze_liegt': (520, 90, 520), 'katze_laeuft': (520, 90, 520), 'katze_bein_v': (560, 560, 110), 'katze_bein_h': (560, 560, 110), 'katze_schwanz': (560, 110, 560)}
# Backen: je Teil Lage, Normale und Auge vom dichten Netz; Farbe, Rauheit und Fellhöhe rechnet Python je Bildpunkt
F = np.zeros((SIZE * SIZE, 3)); belegt = np.zeros(SIZE * SIZE, bool); RAU = np.full(SIZE * SIZE, 0.85); AO = np.ones(SIZE * SIZE); N_ = np.tile(np.array([0.5, 0.5, 1.0]), (SIZE, SIZE, 1))


def tief_lid(name): return name != 'krabbe'


def ao_backen(h, o, ab):
    b = sc.render.bake; mh = bpy.data.materials.new('ao'); h.data.materials.clear(); h.data.materials.append(mh); im = L._bild('ao', (SIZE, SIZE)); ml = o.data.materials[0]; tn = ml.node_tree.nodes.active; tn.image = im; L.aktiv(o); h.select_set(True); bpy.context.view_layer.objects.active = o; sc.cycles.samples = 24; bpy.ops.object.bake(type='AO'); a = np.empty(SIZE * SIZE * 4, dtype=np.float32); im.pixels.foreach_get(a); return a.reshape(SIZE, SIZE, 4)[::-1, :, 0].ravel()


wl = bpy.data.worlds.new('ao'); sc.world = wl; wl.light_settings.distance = 0.12
for name, h, o, farbe, aug, karte in TEILE:
    t0 = time.time()
    for q in sc.objects: q.hide_render = q not in (h, o)
    V = L.ecken(h); L.attribut(h, 'ort', V + 1.0); L.attribut(h, 'nrm', L.normalen(h) * 0.5 + 0.5); e = np.empty(len(V), dtype=np.float32); h.data.attributes['auge'].data.foreach_get('value', e); L.attribut(h, 'aug', np.stack([e] * 3, 1))
    ab = 0.004 if name.startswith('hund_r') else 0.0025; B = L.backen(h, o, (SIZE, SIZE), ['ort', 'nrm', 'aug'], ab, 0); P = B['ort'][..., :3].reshape(-1, 3); ok = (P.sum(1) > 0.6) & ~belegt; P = P[ok] - 1.0; Nn = B['nrm'][..., :3].reshape(-1, 3)[ok] * 2 - 1; Nn /= np.maximum(np.linalg.norm(Nn, axis=1, keepdims=True), 1e-6); au = B['aug'][..., 0].ravel()[ok] > 0.5
    C = np.clip(farbe(P[:, 0], -P[:, 1], P[:, 2], Nn, P), 0.003, 0.95); fein = name != 'krabbe'; st_ = np.array(STRICH.get(name, (210, 60, 210)), float)[None]; kl = L.fbm(P * st_ * 0.26, 1.0, 95, 2); g = L.fbm(P * st_, 1.0, 91, 2) if fein else L.fbm(P, 420, 93, 3); C *= (1 + (0.42 * g + 0.26 * kl if fein else 0.22 * g))[:, None]
    R = np.full(len(P), 0.86) if fein else 0.40 + 0.25 * np.clip(g + 0.4, 0, 1)
    if aug is not None and tief_lid(name): q = np.min([np.linalg.norm(P - np.array([a[0], -a[1], a[2]])[None], axis=1) for a in aug[0]], axis=0); C = misch(C, DUNKEL, S(1.16, 1.02, q / aug[1]) * ~au * 0.45)
    if aug is not None and au.any(): C[au], R[au] = augenfarbe(P[au], aug, C[au] if tief_lid(name) else None)
    if name == 'hund_kopf': R[(-P[:, 1] > 0.11 + 0.134 * KURZ) & (P[:, 2] > 0.072)] = 0.30
    me = o.data; me.calc_loop_triangles(); uv = np.empty(len(me.loops) * 2, dtype=np.float32); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); tr = np.array([t.loops[:] for t in me.loop_triangles]); tv = np.array([t.vertices[:] for t in me.loop_triangles]); W = L.ecken(o)
    fu = np.abs(np.cross(np.pad(uv[tr[:, 1]] - uv[tr[:, 0]], ((0, 0), (0, 1))), np.pad(uv[tr[:, 2]] - uv[tr[:, 0]], ((0, 0), (0, 1))))[:, 2]).sum(); fl = np.linalg.norm(np.cross(W[tv[:, 1]] - W[tv[:, 0]], W[tv[:, 2]] - W[tv[:, 0]]), axis=1).sum(); kpx = np.sqrt(fu * SIZE * SIZE / fl)
    H = np.zeros(SIZE * SIZE); hh = g * 0.00042 + kl * 0.0010 if fein else g * 0.0006; hh[au] = 0; H[ok] = hh; O_ = ok.reshape(SIZE, SIZE); rel = B['relief'][..., :3].copy(); rel[rel[..., 2] < 0.56] = (0.5, 0.5, 1)
    n = L.feinrelief(rel, H.reshape(SIZE, SIZE), np.full((SIZE, SIZE), kpx), O_); N_[O_] = n[O_]; F[ok] = C; RAU[ok] = R; a = ao_backen(h, o, ab); a[~np.isfinite(a)] = 1; aa = np.clip(a[ok] * 1.12, 0.25, 1); aa[au] = 1; AO[ok] = aa; belegt |= ok; print(name, 'Karte', int(kpx), 'Bildpunkte je Meter', round(time.time() - t0, 1), 's', flush=True)
F *= (0.45 + 0.55 * AO)[:, None]


def saum(A, ok, breit=8):
    A = A.copy(); ok = ok.copy()
    for _ in range(breit):
        Z = np.zeros(ok.shape); Q = np.zeros_like(A)
        for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)): m = np.roll(ok, d, ax); Q += np.roll(np.where(ok[..., None], A, 0), d, ax); Z += m
        neu = ~ok & (Z > 0); A[neu] = Q[neu] / Z[neu][:, None]; ok |= neu
    A[~ok] = A[ok].mean(0); return A


ok = belegt.reshape(SIZE, SIZE); H_ = int(SIZE * BAND); tex = [os.path.join(OUT, f'stadt_{q}.png') for q in ('c', 'n', 'orm')]
bl = saum(F.reshape(SIZE, SIZE, 3), ok); nb = saum(N_, ok); ob = saum(np.stack([AO, RAU, np.zeros_like(AO)], 1).reshape(SIZE, SIZE, 3), ok); durch = np.ones((SIZE, SIZE)); haarblatt(bl, durch); nb[:H_] = (0.5, 0.5, 1.0); ob[:H_] = (1.0, 0.80, 0.0)
L.png(tex[0], bl, True); L.png(tex[1], nb); L.png(tex[2], ob); L.png(os.path.join(OUT, 'stadt_a.png'), np.stack([durch] * 3, 2)); print('belegt', round(float(ok.mean()), 3), flush=True)
for t in TEILE: bpy.data.objects.remove(t[1])
alle = [t[2] for t in TEILE]
for o in alle: buescheln(o); print(o.name, 'im Spiel', L.zahl(o), flush=True)
if '--bild' in sys.argv:
    sc.cycles.samples = 24; sc.render.resolution_x = 1500; sc.render.resolution_y = 860; sc.render.threads_mode = 'FIXED'; sc.render.threads = 6
    wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; bg = next(n for n in wd.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (0.55, 0.62, 0.70, 1); bg.inputs[1].default_value = 0.7
    li = bpy.data.lights.new('s', 'SUN'); li.energy = 3.4; li.angle = 0.05; lo = bpy.data.objects.new('s', li); sc.collection.objects.link(lo); lo.rotation_euler = (0.75, 0.35, 0.5)
    m = bpy.data.materials.new('fell'); m.use_nodes = True; nt = m.node_tree; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    def Tx(f, srgb): t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f); t.image.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; return t
    nt.links.new(Tx(tex[0], True).outputs[0], p.inputs['Base Color']); nt.links.new(Tx(os.path.join(OUT, 'stadt_a.png'), False).outputs[0], p.inputs['Alpha']); nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(Tx(tex[1], False).outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], p.inputs['Normal']); sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(Tx(tex[2], False).outputs[0], sp.inputs[0]); nt.links.new(sp.outputs[1], p.inputs['Roughness'])
    bod = L.netz('boden', [(-3, -3, 0), (6, -3, 0), (6, 3, 0), (-3, 3, 0)], [(0, 1, 2, 3)]); mb = bpy.data.materials.new('b'); mb.use_nodes = True; next(n for n in mb.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (0.35, 0.30, 0.24, 1); bod.data.materials.append(mb)
    D = {o.name: o for o in alle}
    for o in alle: o.data.materials.clear(); o.data.materials.append(m); o.hide_render = True
    def stelle(n, x, f, h, rx=0.0, rz=0.0, grp=(0, 0)):
        c = bpy.data.objects.new(n, D[n].data); sc.collection.objects.link(c); c.location = (x + grp[0], -f + grp[1], h); c.rotation_euler = (rx, 0, rz); return c
    stelle('hund_rumpf', 0, 0, 0); stelle('hund_kopf', 0, 0.335, 0.685, 0, 0.25)
    for x, f, h, a in ((0.085, 0.2, 'v', 0.25), (-0.085, 0.2, 'v', -0.25), (0.085, -0.22, 'h', -0.25), (-0.085, -0.22, 'h', 0.25)): stelle('hund_bein_' + h, x, f, 0.45, a)
    G = (1.6, 0); stelle('katze_laeuft', 0, 0, 0, 0, 0, G)
    for x, f, h, a in ((0.036, 0.1, 'v', 0.25), (-0.036, 0.1, 'v', -0.25), (0.038, -0.105, 'h', -0.25), (-0.038, -0.105, 'h', 0.25)): stelle('katze_bein_' + h, x, f, KH, a, 0, G)
    stelle('katze_liegt', 0, 0, 0, 0, 0, (3.0, 0)); stelle('krabbe', 0, 0, 0, 0, 0, (4.2, 0))
    for k, g in ((0, (1.6, 0)), (1, (3.0, 0))):
        x, pf, ph = 0, -0.165, 0.195 if k == 0 else 0.075
        for i in range(9):
            j = (i - 1) / 3; q = lambda a: float(np.interp(j, (0, 1, 2), a)); w = q((0.55, 0.85, 0.5) if k == 0 else (0.1, 0, 0)); y = 0 if k == 0 else q((0.5, 1.1, 1.5)); dk = 1.08 - 0.05 * i; c = stelle('katze_schwanz', x, pf, ph, -w, y, g); c.rotation_euler = (w, 0, y); c.scale = (dk, 1, dk); s_ = 0.104 / 3; x += -s_ * np.sin(y) * np.cos(w); pf -= s_ * np.cos(w) * np.cos(y); ph += s_ * np.sin(w) * (1 if k == 0 else 0)
    ca = bpy.data.cameras.new('k'); co = bpy.data.objects.new('k', ca); sc.collection.objects.link(co); sc.camera = co; ca.clip_start = 0.01
    for i, (eye, look, mm) in enumerate((((1.7, -1.5, 0.85), (0, -0.03, 0.44), 52), ((0.62, -1.02, 0.86), (0.02, -0.40, 0.74), 52), ((-1.3, 1.6, 0.9), (0, 0, 0.42), 55), ((2.25, -0.85, 0.45), (1.6, 0.02, 0.19), 60), ((3.6, -0.78, 0.45), (3.0, 0.02, 0.13), 58), ((3.14, -0.62, 0.30), (3.0, -0.22, 0.21), 60), ((4.50, -0.46, 0.34), (4.2, -0.02, 0.04), 52))):
        ca.lens = mm; co.location = eye; co.rotation_euler = (Vector(look) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = os.path.join(OUT, f'bild_{i}.png'); bpy.ops.render.render(write_still=True)
    for o in list(sc.objects):
        if o not in alle: bpy.data.objects.remove(o)
mt = bpy.data.materials.new('fell_export')
for q in sc.objects: q.select_set(False)
for o in alle:
    o.hide_render = False; o.data.materials.clear(); o.data.materials.append(mt); o.vertex_groups.clear(); o.select_set(True)
    for a in [a.name for a in o.data.attributes if a.name in ('auge', 'ort', 'nrm', 'aug')]: o.data.attributes.remove(o.data.attributes[a])
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'stadt.glb'), export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_texcoords=True, export_normals=True, export_materials='EXPORT', export_vertex_color='NONE', export_animations=False, export_skins=False, export_morph=False)
print('fertig', flush=True)
