# Update 6.0 · Bausteine für render_wear_art.py: Kleidung der Spielfigur in den Farben eines Sets (dieselbe Färbung wie clothTintGlsl.ts), dazu Platten, Schuppen,
# Lamellen, Pelz, Schärpen und Wappen, die sich der gemessenen Oberfläche der Kleidung anlegen. Bildraum: Vorderseite = −Y (zur Kamera), Höhe = Z in Metern.
import os, re
import numpy as np
from still_parts import *

W = 'public/assets/characters/hero495/wear/'; ART = ['']; TMP = ['']
_reg = {m[1]: m[2] for m in re.finditer(r'^  (\w+): (\{.*\}),$', open(S.ROOT + 'src/data/heroClothTint.ts', encoding='utf-8').read(), re.M)}
def region(tex):
    if tex not in _reg: return None
    t = _reg[tex]; v = lambda k: None if f'{k}: null' in t else [float(x) for x in re.search(k + r': \[([^\]]+)\]', t)[1].split(',')]
    return dict(a=v('a'), b=v('b'), **{k: float(re.search(rf'\b{k}: ([\d.]+)', t)[1]) for k in ('lo', 'hi', 'tol', 'g')})
tolin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4); tosrgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, None) ** (1 / 2.4) - 0.055)
LUM = np.array([0.2126, 0.7152, 0.0722])
def pixels(path, size=1024):
    im = bpy.data.images.load(path, check_existing=False); im.scale(size, size); a = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(size, size, 4)[..., :3].astype(np.float64)
def save(name, rgb):
    n = rgb.shape[0]; im = bpy.data.images.new(name, n, n, alpha=False); a = np.ones((n, n, 4), np.float32); a[..., :3] = np.clip(rgb, 0, 1); im.pixels.foreach_set(a.ravel()); im.filepath_raw = f'{TMP[0]}/{name}.png'; im.file_format = 'PNG'; im.save(); bpy.data.images.remove(im); return f'{TMP[0]}/{name}.png'
def coarse(l, k=8):
    n = l.shape[0] // k; return np.repeat(np.repeat(l.reshape(n, k, n, k).mean((1, 3)), k, 0), k, 1)
def target(hexc): c = np.array(S.lin(hexc)); return (c + (c @ LUM - c) * 0.24) * 0.8
def tint(tex, main, trim):
    """Farbkarte des Kleidungsstücks in den Farben des Sets – Rechnung wie CLOTH_TINT_FRAG_GLSL"""
    c = tolin(pixels(f'{S.ROOT}{tex}_col.webp')); r = region(os.path.basename(tex)); sm = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))
    if not r: return save(f'{os.path.basename(tex)}_x', tosrgb(c))
    a, b = r['a'], r['b']; da, db = np.array(a[:3] if a else [x * 9 for x in b[:3]]), np.array(b[:3] if b else [x * 9 for x in a[:3]]); on = [float(bool(a and main)), float(bool(b and trim))]
    q = np.sqrt(np.maximum(c, 1e-6)); n = q / np.linalg.norm(q, axis=-1, keepdims=True); cd = n - da; ab = db - da; cm = q.max(-1); ca = np.linalg.norm(cd, axis=-1); cb = np.linalg.norm(n - db, axis=-1); lo, hi, tol, g = r['lo'], r['hi'], r['tol'], r['g']
    t0, t1, t2, t3 = sm((ca - tol * 0.75) / (tol * 0.6)), sm((cm - (lo - 0.16 if lo > 0 else -9)) * 5), sm((cm - hi) * 4 / hi), sm((ca - cb) * 10 + 0.5); st = np.clip((cd @ ab) / (ab @ ab), 0, 1)
    u0, u1, u2 = sm((cb - 0.24) * 5.5556), sm((np.linalg.norm(cd - ab * st[..., None], axis=-1) - 0.045) * 18.182), sm((st - 0.1) * 6.6667); se = (1 - u1) * u2
    wx, wy = np.maximum((1 - t0) * t1 * (1 - t2), se) * (1 - t3) * on[0], np.maximum(1 - u0, se) * t3 * on[1]; l = c @ LUM; f = coarse(l)
    p0 = np.log2(np.clip(l / np.maximum(f, 1e-4), 0.35, 1.25)) * min(0.8, g * 1.6); p1 = np.log2(np.clip(f / max(a[3] if a else 1, 1e-3), 0.05, 1.7)) * g * 0.55; p2 = np.log2(np.clip(l / max(b[3] if b else 1, 1e-3), 0.05, 2.6)) * 0.7
    if on[0]: c = c + (target(main) * 2 ** (p0 + p1)[..., None] - c) * wx[..., None]
    if on[1]: c = c + (target(trim) * 2 ** p2[..., None] - c) * wy[..., None]
    return save(f"{os.path.basename(tex)}_{(main or 'x')[1:]}{(trim or 'x')[1:]}", tosrgb(c))
def dye(tex, main, trim=None, k=0.75, keep=0.5):
    """Stücke ohne eigene Hauptfläche (Stiefel, Schulterstücke): Grundton umfärben, Helligkeit und Metallteile (Gold) behalten; `trim` färbt das Metall"""
    c = tolin(pixels(f'{S.ROOT}{tex}_col.webp')); o = pixels(f'{S.ROOT}{tex}_orm.webp'); l = c @ LUM; mt = np.clip((o[..., 2] - keep) * 6, 0, 1); q = np.sqrt(c); warm = np.clip((q[..., 0] - q[..., 2] - 0.16) * 9, 0, 1) if trim else 0 * l
    sel = (1 - mt); ml = max(1e-3, float((l * sel).sum() / max(1, sel.sum()))); f = np.clip(l / ml, 0.08, 3.2) ** k; out = c * mt[..., None] + (np.array(S.lin(main)) * 0.85 * f[..., None]) * sel[..., None]
    if trim: mg = mt * warm; mlg = max(1e-3, float((l * mg).sum() / max(1, mg.sum()))); out = out * (1 - mg[..., None]) + np.array(S.lin(trim)) * (np.clip(l / mlg, 0.1, 2.4) ** 0.8)[..., None] * mg[..., None]
    if trim is not None and keep < 0.5: ds = mt * (1 - warm); out = out * (1 - ds[..., None]) + np.array(S.lin(main)) * (np.clip(l / max(1e-3, float((l * ds).sum() / max(1, ds.sum()))), 0.1, 2.6) ** k)[..., None] * ds[..., None]
    return save(f"{os.path.basename(tex)}_d{main[1:]}{(trim or '')[1:]}", tosrgb(np.clip(out, 0, 1)))

def pose(arm, deg):
    if not arm or not deg: return
    for n in ('J_Bip_L_UpperArm', 'J_Bip_R_UpperArm'):
        b = arm.pose.bones.get(n)
        if not b: continue
        side = 1 if (arm.matrix_world @ b.head).x > 0 else -1; A = arm.matrix_world.to_3x3().normalized(); m = b.matrix.copy(); loc = m.to_translation(); nm = ((A.inverted() @ Matrix.Rotation(math.radians(deg) * side, 3, 'Y') @ A) @ m.to_3x3()).to_4x4(); nm.translation = loc; b.matrix = nm; bpy.context.view_layer.update()
TURN = Matrix.Rotation(pi, 4, 'Z')
class Wear: pass
def garment(key, c1=None, c2=None, arms=0, metal=None, rough=None, dyed=False, sex='male', keep=0.5):
    """Kleidungsstück der Spielfigur: gefärbt, Arme gesenkt; .o Netz, .bvh Oberfläche, .bone(Name) Gelenk im Bildraum"""
    ms, arm, new = S.load(f'{W}{key}_{sex}.glb'); pose(arm, arms); w = Wear(); w.o = S.join([S.bake(x) for x in ms]); w.o.data.transform(TURN)
    w.b = {b.name: (TURN @ arm.matrix_world @ b.head, TURN @ arm.matrix_world @ b.tail) for b in arm.pose.bones} if arm else {}
    for x in new: bpy.data.objects.remove(x, do_unlink=True)
    col = dye(W + key, c1, c2, keep=keep) if dyed else tint(W + key, c1, c2); w.o.data.materials.clear(); w.o.data.materials.append(S.mapped(col, f'{S.ROOT}{W}{key}_nrm.webp', f'{S.ROOT}{W}{key}_orm.webp', metal, rough)); w.bvh = tree(w.o); return w
def tree(*objs):
    v, f = [], []
    for o in objs: n = len(v); v += [x.co.copy() for x in o.data.vertices]; f += [[n + i for i in p.vertices] for p in o.data.polygons]
    return BVHTree.FromPolygons(v, f)
from mathutils.bvhtree import BVHTree

class Skin:
    """Abstand der Oberfläche rund um eine Achse A→B (Winkel 0 = vorn), geglättet: darauf liegen Platten, Schuppen, Riemen"""
    def __init__(s, bvh, A, B, R=0.24, front=(0, -1, 0), nt=44, nh=96, it=4, cap=None, floor=0.02):
        s.A, s.B = Vector(A), Vector(B); s.ax = (s.B - s.A).normalized(); f = Vector(front); s.f = (f - s.ax * f.dot(s.ax)).normalized(); s.s = s.f.cross(s.ax).normalized(); s.nt, s.nh = nt, nh; g = np.full((nt + 1, nh), np.nan)
        for i in range(nt + 1):
            p = s.A.lerp(s.B, i / nt)
            for j in range(nh):
                d = s.dir(2 * pi * j / nh); h = bvh.ray_cast(p + d * R, -d, R)
                if h[0] is not None: g[i, j] = min((h[0] - p).dot(d), cap or 9)
        for _ in range(60): # Lücken aus den Nachbarn füllen
            bad = np.isnan(g)
            if not bad.any(): break
            q = np.stack([np.roll(g, 1, 1), np.roll(g, -1, 1), np.vstack([g[1:], g[-1:]]), np.vstack([g[:1], g[:-1]])]); m = np.where((~np.isnan(q)).any(0), np.nansum(q, 0) / np.maximum(1, (~np.isnan(q)).sum(0)), np.nan); g = np.where(bad, m, g)
        g = np.maximum(np.nan_to_num(g, nan=floor), floor)
        for _ in range(it): g = np.maximum(g, (np.roll(g, 1, 1) + np.roll(g, -1, 1) + 2 * g) / 4) * 0.5 + 0.5 * (np.roll(g, 1, 1) + np.roll(g, -1, 1) + 2 * g) / 4; q = np.vstack([g[:1], g, g[-1:]]); g = (q[:-2] + 2 * q[1:-1] + q[2:]) / 4
        s.g = g
    def dir(s, a): return s.f * math.cos(a) + s.s * math.sin(a)
    def r(s, t, a):
        i = max(0.0, min(1.0, t)) * s.nt; j = (a / (2 * pi) % 1) * s.nh; i0 = min(int(i), s.nt - 1); j0 = int(j) % s.nh; j1 = (j0 + 1) % s.nh; u, v = i - i0, j - int(j); g = s.g; return (g[i0, j0] * (1 - v) + g[i0, j1] * v) * (1 - u) + (g[i0 + 1, j0] * (1 - v) + g[i0 + 1, j1] * v) * u
    def at(s, t, a, off=0.0): d = s.dir(a); return s.A + (s.B - s.A) * t + d * (s.r(t, a) + off)
    def nrm(s, t, a): e = 0.02; return (s.at(t, a + e) - s.at(t, a - e)).cross(s.at(t + e, a) - s.at(t - e, a)).normalized()

def rad(x): return math.radians(x)
def shell(k, m, t0, t1, th, off=0.008, rim=None, rr=0.0045, nt=30, nh=36, relief=None, thick=0.005, split=False, edges='trbl', flare=0.0, sides=(1, -1)):
    """Platte auf der Haut `k`: th(t) → (innen, außen) in Grad; split = zwei Spiegelhälften, die vorn zusammenlaufen. rim = Rand als Wulst (edges: t oben, b unten, r außen, l innen)"""
    out = []; thf = th if callable(th) else lambda t: th
    P = lambda t, a, sg: k.at(t, sg * rad(a), off + flare * (t1 - t) / max(1e-6, t1 - t0) + (relief(t, sg * a) if relief else 0))
    for sg in (sides if split else (1,)):
        g = [[P(t0 + (t1 - t0) * i / nt, (lambda q: q[0] + (q[1] - q[0]) * j / nh)(thf(t0 + (t1 - t0) * i / nt)), sg) for j in range(nh + 1)] for i in range(nt + 1)]
        o = S.mesh([p for r in g for p in r], [(i * (nh + 1) + j, i * (nh + 1) + j + 1, (i + 1) * (nh + 1) + j + 1, (i + 1) * (nh + 1) + j) for i in range(nt) for j in range(nh)], m); S.mod(o, 'SOLIDIFY', thickness=thick, offset=0); out.append(o)
        if rim:
            for e, pts in (('t', g[-1]), ('b', g[0]), ('l', [r[0] for r in g]), ('r', [r[-1] for r in g])):
                if e in edges and (pts[0] - pts[-1]).length > 0.004: out.append(tube([tuple(p) for p in pts[::3] + ([pts[-1]] if (len(pts) - 1) % 3 else [])], rr, rim, res=3))
    return out
def lames(k, m, t0, t1, n, th, off=0.008, rim=None, over=0.35, flare=0.006, up=False, **kw):
    """Schienen übereinander; jede deckt die nächste (up = die obere liegt innen)"""
    out = []; h = (t1 - t0) / n
    for i in range(n): a = t0 + h * i; out += shell(k, m, a - h * over * 0.5, a + h * (1 + over * 0.5), th, off + (0.0016 * (i if up else n - i)), rim, flare=flare, nt=6, edges='b', **kw)
    return out
def cords(k, m, t0, t1, ths, off=0.012, r=0.003): return [tube([tuple(k.at(t0 + (t1 - t0) * i / 14, rad(a), off)) for i in range(15)], r, m, res=2) for a in ths]
def strap(k, m, t, th=(-180, 180), w=0.022, off=0.006, thick=0.004, slope=0.0, n=60):
    """Riemen quer zur Achse; slope = Höhenunterschied (Anteil) je 90°"""
    L = (k.B - k.A).length; g = [[k.at(t + slope * a / 90 + s * w / 2 / L, rad(a), off) for s in (-1, 0, 1)] for a in [th[0] + (th[1] - th[0]) * i / n for i in range(n + 1)]]
    o = S.mesh([p for r in g for p in r], [(i * 3 + j, (i + 1) * 3 + j, (i + 1) * 3 + j + 1, i * 3 + j + 1) for i in range(n) for j in range(2)], m); S.mod(o, 'SOLIDIFY', thickness=thick, offset=0); return [o]
def sash(k, m, a0, t0, a1, t1, w=0.055, off=0.007, trim=None):
    """Schärpe schräg über den Körper von (a0, t0) nach (a1, t1)"""
    n = 40; L = (k.B - k.A).length; P = [(a0 + (a1 - a0) * i / n, t0 + (t1 - t0) * i / n) for i in range(n + 1)]; da, dt = rad(a1 - a0) * 0.15, (t1 - t0) * L; q = math.hypot(da, dt); ea, et = -dt / q / 0.15, da / q / L; K = 6
    g = [[k.at(t + et * w * (s / K - 0.5), rad(a) + ea * w * (s / K - 0.5), off + 0.002 * math.sin(s / K * pi * 3 + i * 0.12)) for s in range(K + 1)] for i, (a, t) in enumerate(P)]
    o = S.mesh([p for r in g for p in r], [(i * (K + 1) + j, (i + 1) * (K + 1) + j, (i + 1) * (K + 1) + j + 1, i * (K + 1) + j + 1) for i in range(n) for j in range(K)], m); S.mod(o, 'SOLIDIFY', thickness=0.004, offset=0)
    return [o] + ([tube([tuple(r[e]) for r in g[::3]], 0.0028, trim, res=2) for e in (0, K)] if trim else [])
def rivets(k, m, pts, r=0.006, off=0.011):
    o = []
    for t, a in pts:
        n = k.nrm(t, rad(a)); d = k.dir(rad(a)); n = n if n.dot(d) > 0 else -n; e = lathe([(r, 0), (r * 0.9, r * 0.45), (r * 0.5, r * 0.8), (0, r * 0.9)], m, 14); e.data.transform(Matrix.Translation(k.at(t, rad(a), off)) @ n.to_track_quat('Z', 'Y').to_matrix().to_4x4()); o.append(e)
    return o
def scales(k, m, t0, t1, th, w=0.034, h=0.04, off=0.004, point=0.35, m2=None, alt=0, flare=0.0):
    """Schuppen in versetzten Reihen auf der Haut, unten beginnend"""
    L = (k.B - k.A).length; thf = th if callable(th) else lambda t: th; rows = max(2, int((t1 - t0) * L / (h * 0.56))); V, F, V2, F2 = [], [], [], []; nu, nv = 6, 5
    for i in range(rows + 1):
        t = t0 + (t1 - t0) * i / rows; lo, hi = thf(t); R = k.r(t, 0) + off; n = max(2, round(rad(hi - lo) * R / w)); 
        for j in range(n + 1 - i % 2):
            a = lo + (hi - lo) * (j + (0.5 if i % 2 else 0)) / n; p = k.at(t, rad(a), off + flare * (t1 - t) / (t1 - t0)); d = k.nrm(t, rad(a)); d = d if d.dot(k.dir(rad(a))) > 0 else -d; sd = d.cross(k.ax).normalized(); up = sd.cross(d).normalized(); up = up if up.dot(k.ax) > 0 else -up; VV, FF = (V2, F2) if alt and (i + j) % alt == 0 else (V, F); b = len(VV)
            for v in range(nv + 1):
                y = v / nv; ww = w * 0.54 * (1 if y > 0.55 else math.sqrt(max(0, 1 - ((0.55 - y) / 0.55) ** (2 - point))) )
                for u in range(nu + 1): x = 2 * u / nu - 1; VV.append(tuple(p + sd * x * ww + up * (y - 0.42) * h + d * (0.0085 * (1 - y) + 0.0045 * (1 - x * x) * (0.4 + 0.6 * (1 - y)))))
            FF += [(b + v * (nu + 1) + u, b + v * (nu + 1) + u + 1, b + (v + 1) * (nu + 1) + u + 1, b + (v + 1) * (nu + 1) + u) for v in range(nv) for u in range(nu)]
    out = []
    for VV, FF, mm in ((V, F, m), (V2, F2, m2 or m)):
        if VV: o = S.mesh(VV, FF, mm); S.mod(o, 'SOLIDIFY', thickness=0.0022, offset=0); out.append(o)
    return out
def fur(P, m, n=2600, l=0.035, r=0.0035, seed=1, droop=0.6, m2=None):
    """Pelz: Büschel auf Punkten [(Ort, Richtung)], je Büschel eine gebogene Spitze"""
    q = random.Random(seed); A = ([], []), ([], [])
    for i in range(n):
        p, d = P[q.randrange(len(P))]; p = p + Vector([q.uniform(-1, 1) * 0.008 for _ in range(3)]); d = (d + Vector([q.uniform(-0.55, 0.55) for _ in range(3)]) - Vector((0, 0, droop * q.uniform(0.3, 1)))).normalized(); L = l * q.uniform(0.6, 1.25); s = d.orthogonal().normalized(); u = d.cross(s); V, F = A[1 if m2 and q.random() < 0.3 else 0]; b = len(V); rr = r * q.uniform(0.7, 1.3)
        for z, k in ((0, 1), (0.55, 0.7)): V += [tuple(p + d * L * z + Vector((0, 0, -L * 0.25 * z * z)) + (s * math.cos(a) + u * math.sin(a)) * rr * k) for a in (0, 2.1, 4.2)]
        V.append(tuple(p + d * L + Vector((0, 0, -L * 0.45)))); F += [(b + e, b + (e + 1) % 3, b + 3 + (e + 1) % 3, b + 3 + e) for e in range(3)] + [(b + 3 + e, b + 3 + (e + 1) % 3, b + 6) for e in range(3)]
    return [S.mesh(V, F, mm) for (V, F), mm in zip(A, (m, m2)) if V]
def band(k, t0, t1, th=(-180, 180), n=500, off=0.0, seed=3): q = random.Random(seed); return [(k.at(t, a, off), k.dir(a)) for t, a in [(q.uniform(t0, t1), rad(q.uniform(*th))) for _ in range(n)]]

_mask = {}
def mask(name):
    if name not in _mask: a = np.frombuffer(open(f'{ART[0]}/emblem_{name}.bin', 'rb').read(), np.uint8).reshape(256, 256) / 255.0; _mask[name] = a
    return _mask[name]
def emblem(name, m, pos, size, h=0.006, n=150):
    """Wappen als getriebenes Relief: pos(u, v) → (Ort, Normale), u nach rechts, v nach oben, beide −0,5 … 0,5 mal `size`"""
    a = mask(name); b = a.copy()
    for _ in range(9): p = np.pad(b, 1); b = (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:] + 2 * b) / 6
    s = lambda q, i, j: q[min(255, int(i * 255 / n)), min(255, int(j * 255 / n))]; V, F, idx = [], [], {}
    def vid(i, j):
        if (i, j) not in idx: p, d = pos((j / n - 0.5) * size, (0.5 - i / n) * size); idx[(i, j)] = len(V); V.append(tuple(p + d * h * (0.25 + 0.95 * min(1, max(0, s(b, i, j) * 1.9 - 0.85)))))
        return idx[(i, j)]
    for i in range(n):
        for j in range(n):
            if s(a, i + 0.5, j + 0.5) > 0.5: F.append((vid(i, j), vid(i + 1, j), vid(i + 1, j + 1), vid(i, j + 1)))
    o = S.mesh(V, F, m); S.mod(o, 'SMOOTH', factor=0.5, iterations=3); S.mod(o, 'SOLIDIFY', thickness=h * 0.9, offset=-1); return o
def on(k, t, a, off=0.012, tilt=0):
    """Lagefunktion für `emblem` auf einer Haut: u quer (Bogenlänge), v entlang der Achse. Vorn liegt rechts im Bild bei negativem Winkel"""
    L = (k.B - k.A).length; R = k.r(t, rad(a)); sg = 1 if k.s.x > 0 else -1; return lambda u, v: (lambda aa: (k.at(t + v / L, aa, off), k.dir(aa)))(rad(a) + sg * u / R)
def flat(at, rx=pi / 2):
    """Lagefunktion auf einer ebenen Fläche mit Blick nach −Y"""
    return lambda u, v: (Vector((at[0] + u, at[1], at[2] + v)), Vector((0, -1, 0)))
