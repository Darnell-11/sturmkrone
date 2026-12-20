# 4.9.8c-2: Bauhilfen der Gold-Master-Schiffe (Blender 5.3, headless). Wird von build_fregatte.py per exec geladen.
# Alle Maße im Spielraum: x Steuerbord, y oben (0 = Wasserlinie), z nach vorn; Umrechnung nach Blender erst in MB.build (B = x, −z, y).
# Texturen: ein Trim-Sheet (tools/blender/textures/gm_trim, Streifen in gm_trim_strips.json): u läuft in Faserrichtung (kachelt),
# v bleibt im Streifen. Farbe kommt aus den Eckpunkt-Kanälen (R = AO, G = Schmutz, B = Bleiche, A = Anstrich-Zone / 16).
import bpy, bmesh, math, json, os, random
from mathutils import Vector, Matrix

GM_HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in dir() else os.path.join(os.getcwd(), 'tools', 'blender')
GM_ROOT = os.path.abspath(os.path.join(GM_HERE, '..', '..'))
GM_TRIM = os.path.join(GM_HERE, 'textures', 'gm_trim')
with open(os.path.join(GM_HERE, 'gm_trim_strips.json'), encoding='utf-8') as _f:
    _TS = json.load(_f)
STRIPS = _TS['strips']
TS_SIZE = _TS['size']

def clamp(v, a, b): return a if v < a else b if v > b else v
def clamp01(v): return clamp(v, 0.0, 1.0)
def lerp(a, b, t): return a + (b - a) * t
def smooth(a, b, x):
    t = clamp01((x - a) / (b - a)) if b != a else 0.0
    return t * t * (3 - 2 * t)
def V(x, y=None, z=None):
    return Vector((x, y, z)) if y is not None else Vector(x)

# ---------------------------------------------------------------- Bauplan
class Layout:
    def __init__(s, path):
        with open(path, encoding='utf-8') as f:
            d = json.load(f)
        s.doc = d; s.cls = d['cls']; s.lay = d['layout']; s.hullDoc = d['hull']
        s.L = s.cls['L']; s.W = s.cls['W']; s.D = s.lay['D']; s.draft = d['hull']['draft']
        s.grid = d['grid']; s.g0 = s.grid[0]['z']; s.gs = s.grid[1]['z'] - s.grid[0]['z']
        s.stations = d['hull']['stations']
        s.wales = [(w['a'], w['b'], w['off']) for w in d['hull']['wales']]

    def g(s, key, z):
        i = (z - s.g0) / s.gs
        i0 = int(math.floor(clamp(i, 0, len(s.grid) - 1.0001)))
        t = clamp(i - i0, 0, 1)
        return lerp(s.grid[i0][key], s.grid[i0 + 1][key], t)

    # Rumpf-Funktionen wie hullMath.hullSideX
    def t(s, z): return clamp(z / (s.L / 2), -1, 1)
    def w(s, z): return s.g('w', clamp(z, -s.L / 2, s.L / 2))
    def rise(s, z): return s.g('riseFn', clamp(z, -s.L / 2, s.L / 2))
    def rake(s, z): return s.g('rakeFn', clamp(z, -s.L / 2, s.L / 2))
    # 4.9.8c-9: bauchige Spantform mit Tumblehome (wie HULL_SECTION/hullBase in src/entities/ship/hullMath.ts)
    def base(s, f): return 1.03 - 0.05 * ((0.3 - f) / 0.3) ** 2 if f < 0.3 else 1.03 - 0.125 * min(1.0, (f - 0.3) / 0.7) ** 1.35
    def ktf(s, t, f):
        tuck = 0.035 * smooth(0, -0.95, t) if t < 0 else 0.0
        flare = 0.11 * smooth(0.15, 0.95, t) if t > 0 else 0.0
        return 1 - tuck * f * f + flare * f
    def wale_off(s, f):
        o = 0.0
        for a, b, off in s.wales:
            if a <= f <= b: o = off
        return o
    def side(s, z, y, wales=True):
        """hullSideX bei (z, y) – y mit Deckssprung; wales=False ohne Berghölzer (= Trocken-Maske + 0,18)"""
        t = s.t(z); w = s.w(z); r = s.rise(z)
        f = clamp01((y - (r if y > 0.5 else 0)) / s.D)
        return (s.base(f) + (s.wale_off(f) if wales else 0)) * s.ktf(t, f) * w
    def sidef(s, z, f, wales=True, off_override=None):
        t = s.t(z); w = s.w(z)
        off = s.wale_off(f) if wales else 0.0
        if off_override is not None: off = off_override
        return (s.base(f) + off) * s.ktf(t, f) * w
    def yTop(s, z): return s.D + s.rise(z)
    def outerTop(s, z): return s.g('outer', z)

# ---------------------------------------------------------------- Texturstreifen
def suv(strip, u_m, a, slot=None, slots=1):
    """UV im Trim-Sheet: u in Metern (Faser), a = 0…1 quer; slot k von slots (Planken-Reihe im Streifen)"""
    st = STRIPS[strip]
    if slot is not None:
        a = (slot + clamp01(a)) / slots
    a = clamp01(a)
    u = u_m * st['ppm'] / TS_SIZE
    eps = 0.6 / st['px']
    return (u, st['v0'] + (st['v1'] - st['v0']) * (eps + a * (1 - 2 * eps)))

def strip_m(strip):
    st = STRIPS[strip]
    return st['px'] / st['ppm']

PLANKS = {'deck': 4, 'hull': 3}

# ---------------------------------------------------------------- Netzbau
MATS = ('wood', 'deck', 'iron', 'gold')

class MB:
    """Netz-Sammler im Spielraum. Flächen tragen UV je Ecke, Material und Anstrich-Zone."""
    def __init__(s, name):
        s.name = name; s.Vs = []; s.F = []
    def v(s, p):
        s.Vs.append((float(p[0]), float(p[1]), float(p[2]))); return len(s.Vs) - 1
    def normal(s, idx):
        nx = ny = nz = 0.0
        for k in range(len(idx)):
            a = s.Vs[idx[k]]; b = s.Vs[idx[(k + 1) % len(idx)]]
            nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1])
        return Vector((nx, ny, nz))
    def face(s, idx, uvs, mat, zone, flip=False, hint=None):
        # doppelte Ecken (gleiche Lage) entfernen, entartete Flächen verwerfen
        ii, uu = [], []
        for i, u in zip(idx, uvs):
            if ii and (i == ii[-1] or s.Vs[i] == s.Vs[ii[-1]]): continue
            ii.append(i); uu.append(u)
        while len(ii) > 1 and (ii[0] == ii[-1] or s.Vs[ii[0]] == s.Vs[ii[-1]]): ii.pop(); uu.pop()
        if len(ii) < 3: return
        n = s.normal(ii)
        if n.length < 2e-7: return
        if hint is not None:
            flip = n.dot(Vector(hint)) < 0
        if flip: ii = ii[::-1]; uu = uu[::-1]
        s.F.append((tuple(ii), tuple(uu), mat, zone))
    def poly(s, pts, uvs, mat, zone, flip=False, hint=None):
        s.face([s.v(p) for p in pts], uvs, mat, zone, flip, hint)
    def mirror_x(s, start=0):
        """Spiegelt alle Flächen ab Index start an x = 0 (Backbord aus Steuerbord), Umlaufsinn umgekehrt"""
        vmap = {}
        n = len(s.F)
        for fi in range(start, n):
            idx, uvs, m, z = s.F[fi]
            new = []
            for i in idx:
                if i not in vmap:
                    x, y, zz = s.Vs[i]; vmap[i] = s.v((-x, y, zz))
                new.append(vmap[i])
            s.F.append((tuple(new[::-1]), tuple(uvs[::-1]), m, z))
    def weld(s, eps=1e-5):
        """Gleiche Lagen zu einem Eckpunkt zusammenfassen (glatte Normalen über Reihen-Grenzen)"""
        key = {}; remap = []; nv = []
        for p in s.Vs:
            k = (round(p[0] / eps), round(p[1] / eps), round(p[2] / eps))
            if k not in key: key[k] = len(nv); nv.append(p)
            remap.append(key[k])
        s.Vs = nv
        F = []
        for idx, uvs, m, z in s.F:
            ii = [remap[i] for i in idx]
            if len(set(ii)) < 3: continue
            F.append((tuple(ii), uvs, m, z))
        s.F = F
    def fix_t(s, start=0, end=None, tol=1.5e-4):
        """T-Stöße schließen: Eckpunkte, die mitten auf einer Flächenkante liegen (Nachbarfläche mit feinerer Teilung),
        werden in diese Kante eingefügt (UV linear) – sonst blitzen im Spiel Haarrisse zwischen den Flächen"""
        end = len(s.F) if end is None else end
        CS = 0.08
        used = set()
        for fi in range(start, end): used.update(s.F[fi][0])
        cell = {}; seen = {}
        for vi in used:
            p = s.Vs[vi]
            if p in seen: continue
            seen[p] = vi
            cell.setdefault((int(math.floor(p[0] / CS)), int(math.floor(p[1] / CS)), int(math.floor(p[2] / CS))), []).append(vi)
        added = 0
        for fi in range(start, end):
            idx, uvs, m, z = s.F[fi]
            ni, nu = [], []
            n = len(idx)
            for k in range(n):
                a, b = idx[k], idx[(k + 1) % n]; ua, ub = uvs[k], uvs[(k + 1) % n]
                ni.append(a); nu.append(ua)
                A = s.Vs[a]; Bp = s.Vs[b]
                d = (Bp[0] - A[0], Bp[1] - A[1], Bp[2] - A[2]); L2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2]
                if L2 < 1e-10: continue
                lo = [int(math.floor((min(A[j], Bp[j]) - tol) / CS)) for j in range(3)]
                hi = [int(math.floor((max(A[j], Bp[j]) + tol) / CS)) for j in range(3)]
                if (hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1) > 4000: continue
                hits = []
                for cx in range(lo[0], hi[0] + 1):
                    for cy in range(lo[1], hi[1] + 1):
                        for cz in range(lo[2], hi[2] + 1):
                            for vi in cell.get((cx, cy, cz), ()):
                                P = s.Vs[vi]
                                if P == A or P == Bp: continue
                                w = ((P[0] - A[0]) * d[0] + (P[1] - A[1]) * d[1] + (P[2] - A[2]) * d[2]) / L2
                                if w <= 1e-4 or w >= 1 - 1e-4: continue
                                q = (A[0] + d[0] * w - P[0], A[1] + d[1] * w - P[1], A[2] + d[2] * w - P[2])
                                if q[0] * q[0] + q[1] * q[1] + q[2] * q[2] > tol * tol: continue
                                hits.append((w, vi))
                for w, vi in sorted(hits):
                    ni.append(vi); nu.append((ua[0] + (ub[0] - ua[0]) * w, ua[1] + (ub[1] - ua[1]) * w)); added += 1
            if len(ni) != n: s.F[fi] = (tuple(ni), tuple(nu), m, z)
        return added

    def volume(s):
        """Vorzeichen-Volumen (Divergenzsatz): positiv = Normalen zeigen nach außen"""
        v = 0.0
        for idx, _u, _m, _z in s.F:
            a = Vector(s.Vs[idx[0]])
            for k in range(1, len(idx) - 1):
                b = Vector(s.Vs[idx[k]]); c = Vector(s.Vs[idx[k + 1]])
                v += a.dot(b.cross(c)) / 6
        return v
    def tris(s):
        return sum(len(f[0]) - 2 for f in s.F)
    def extend(s, other):
        o = len(s.Vs); s.Vs.extend(other.Vs)
        for idx, uvs, m, z in other.F: s.F.append((tuple(i + o for i in idx), uvs, m, z))

    def build(s, coll=None, mats=None, smooth_angle=38):
        me = bpy.data.meshes.new(s.name)
        verts = [(x, -z, y) for (x, y, z) in s.Vs]
        faces = [list(f[0]) for f in s.F]
        me.from_pydata(verts, [], faces)
        uvl = me.uv_layers.new(name='UVMap')
        mat_names = []
        for f in s.F:
            if f[2] not in mat_names: mat_names.append(f[2])
        for mn in mat_names:
            me.materials.append(mats[mn] if mats and mn in mats else bpy.data.materials.get('gm_' + mn) or bpy.data.materials.new('gm_' + mn))
        mi = [mat_names.index(f[2]) for f in s.F]
        zone = me.attributes.new('zone', 'INT', 'FACE')
        # from_pydata behält die Reihenfolge der Flächen (validate kann ungültige entfernen: dann Zuordnung über Zähler prüfen)
        if len(me.polygons) != len(s.F):
            raise RuntimeError(f'{s.name}: {len(s.F) - len(me.polygons)} ungültige Flächen entfernt')
        me.polygons.foreach_set('material_index', mi)
        zone.data.foreach_set('value', [f[3] for f in s.F])
        uv = [0.0] * (2 * len(me.loops))
        for p, f in zip(me.polygons, s.F):
            for k, li in enumerate(range(p.loop_start, p.loop_start + p.loop_total)):
                uv[2 * li] = f[1][k][0]; uv[2 * li + 1] = f[1][k][1]
        uvl.data.foreach_set('uv', uv)
        me.shade_smooth()
        try:
            me.set_sharp_from_angle(angle=math.radians(smooth_angle))
        except Exception:
            pass
        ob = bpy.data.objects.new(s.name, me)
        (coll or bpy.context.scene.collection).objects.link(ob)
        return ob

# ---------------------------------------------------------------- Grundkörper
def frame_from(d, up=None):
    """Orthonormale Basis (t, n, b) mit t entlang d; n möglichst nahe an up"""
    t = Vector(d).normalized()
    up = Vector(up) if up is not None else Vector((0, 1, 0))
    if abs(t.dot(up)) > 0.98: up = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 0, 1))
    b = t.cross(up).normalized(); n = b.cross(t).normalized()
    return t, n, b

def beam(mb, p0, p1, w, h, mat='wood', zone=0, strip='plain', up=None, u0=0.0, caps=True, ext0=0.0, ext1=0.0):
    """Balken von p0 nach p1, Querschnitt w (quer) × h (in Richtung up); Faser entlang der Länge"""
    p0 = Vector(p0); p1 = Vector(p1)
    t, n, b = frame_from(p1 - p0, up)
    p0 = p0 - t * ext0; p1 = p1 + t * ext1
    ln = (p1 - p0).length
    hw, hh = w / 2, h / 2
    cs = [(-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)]
    ring0 = [p0 + b * a + n * c for a, c in cs]
    ring1 = [p1 + b * a + n * c for a, c in cs]
    sm = strip_m(strip)
    for k in range(4):
        a0, a1 = ring0[k], ring0[(k + 1) % 4]
        c0, c1 = ring1[k], ring1[(k + 1) % 4]
        wd = (a1 - a0).length
        span = max(wd, sm)
        uvs = [suv(strip, u0, 0), suv(strip, u0, wd / span), suv(strip, u0 + ln, wd / span), suv(strip, u0 + ln, 0)]
        mb.poly([a0, a1, c1, c0], uvs, mat, zone, flip=True)   # b × t = n zeigt nach innen: umdrehen
    if caps:
        for ring, fl in ((ring0, False), (ring1, True)):
            uvs = [suv(strip, 0.0 + (0 if k in (0, 3) else w), 0 if k < 2 else min(1, h / sm)) for k in range(4)]
            mb.poly(ring, uvs, mat, zone, flip=fl)

def box(mb, c, hx, hy, hz, mat='wood', zone=0, strip='plain', grain=2, R=None, caps=True):
    """Achsenkiste (optional gedreht um c mit R = 3×3 Matrix); grain: 0 x, 1 y, 2 z"""
    c = Vector(c)
    ax = [Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))]
    if R is not None: ax = [R @ a for a in ax]
    hs = [hx, hy, hz]
    g = grain; o = [i for i in range(3) if i != g]
    p0 = c - ax[g] * hs[g]; p1 = c + ax[g] * hs[g]
    beam(mb, p0, p1, 2 * hs[o[0]], 2 * hs[o[1]], mat, zone, strip, up=ax[o[1]], caps=caps)

def tube(mb, pts, r, sides=6, mat='wood', zone=10, strip='rope', closed=False, caps=False, r_fn=None, u_scale=1.0):
    """Rohr entlang einer Linie (Parallel-Transport-Rahmen); u = Länge, v = Umfang"""
    pts = [Vector(p) for p in pts]
    if len(pts) < 2: return
    tans = []
    for i in range(len(pts)):
        a = pts[max(0, i - 1)]; b = pts[min(len(pts) - 1, i + 1)]
        tans.append((b - a).normalized())
    t0 = tans[0]
    up = Vector((0, 1, 0)) if abs(t0.y) < 0.9 else Vector((1, 0, 0))
    n = t0.cross(up).normalized()
    rings = []; acc = 0.0; us = []
    for i, p in enumerate(pts):
        if i > 0:
            acc += (p - pts[i - 1]).length
            tp, tc = tans[i - 1], tans[i]
            ax = tp.cross(tc)
            if ax.length > 1e-6:
                ang = math.acos(clamp(tp.dot(tc), -1, 1))
                n = Matrix.Rotation(ang, 3, ax.normalized()) @ n
        b = tans[i].cross(n).normalized(); nn = b.cross(tans[i]).normalized()
        rr = r_fn(i / (len(pts) - 1)) if r_fn else r
        rings.append([p + (nn * math.cos(2 * math.pi * k / sides) + b * math.sin(2 * math.pi * k / sides)) * rr for k in range(sides + 1)])
        us.append(acc * u_scale)
    for i in range(len(pts) - 1):
        for k in range(sides):
            uvs = [suv(strip, us[i], k / sides), suv(strip, us[i], (k + 1) / sides), suv(strip, us[i + 1], (k + 1) / sides), suv(strip, us[i + 1], k / sides)]
            mb.poly([rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]], uvs, mat, zone)
    if caps:
        for ring, fl in ((rings[0], True), (rings[-1], False)):
            ring = ring[:-1]
            mb.poly(ring, [suv(strip, 0.5 + 0.5 * math.cos(2 * math.pi * k / sides) * r * 2, 0.5 + 0.5 * math.sin(2 * math.pi * k / sides)) for k in range(sides)], mat, zone, flip=fl)

def lathe(mb, prof, sides, M, mat='wood', zone=0, strip='plain', caps=(True, True), grain='axis', a0=0.0, a1=None):
    """Drehkörper: prof = [(r, y)] von unten nach oben (lokal), M = 4×4 Lage; grain 'axis' (Faser längs) oder 'round'"""
    a1 = a1 if a1 is not None else 2 * math.pi
    full = abs(a1 - a0 - 2 * math.pi) < 1e-6
    rings = []
    acc = [0.0]
    for i in range(1, len(prof)):
        acc.append(acc[-1] + math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]))
    rmax = max(p[0] for p in prof) or 0.01
    circ = (a1 - a0) * rmax
    for (r, y) in prof:
        rings.append([M @ Vector((r * math.cos(a0 + (a1 - a0) * k / sides), y, r * math.sin(a0 + (a1 - a0) * k / sides))) for k in range(sides + 1)])
    sm = strip_m(strip)
    for i in range(len(prof) - 1):
        for k in range(sides):
            if grain == 'axis':
                uv = lambda ii, kk: suv(strip, acc[ii], min(1.0, (kk / sides) * circ / max(sm, circ)) if circ > sm else (kk / sides) * circ / sm)
            else:
                uv = lambda ii, kk: suv(strip, (kk / sides) * circ, min(1.0, acc[ii] / max(sm, acc[-1])))
            mb.poly([rings[i][k], rings[i + 1][k], rings[i + 1][k + 1], rings[i][k + 1]], [uv(i, k), uv(i + 1, k), uv(i + 1, k + 1), uv(i, k + 1)], mat, zone)
    if full:
        if caps[0] and prof[0][0] > 1e-4:
            ring = rings[0][:-1]
            mb.poly(ring, [suv(strip, 0.5 + 0.5 * math.cos(2 * math.pi * k / sides) * rmax, 0.5 + 0.5 * math.sin(2 * math.pi * k / sides)) for k in range(sides)], mat, zone)
        if caps[1] and prof[-1][0] > 1e-4:
            ring = rings[-1][:-1]
            mb.poly(ring, [suv(strip, 0.5 + 0.5 * math.cos(2 * math.pi * k / sides) * rmax, 0.5 + 0.5 * math.sin(2 * math.pi * k / sides)) for k in range(sides)], mat, zone, flip=True)

def M_at(p, yaw=0.0, pitch=0.0, roll=0.0, s=1.0):
    """Lage im Spielraum: erst roll (um z), dann pitch (um x), dann yaw (um y)"""
    R = Matrix.Rotation(yaw, 4, 'Y') @ Matrix.Rotation(pitch, 4, 'X') @ Matrix.Rotation(roll, 4, 'Z')
    return Matrix.Translation(Vector(p)) @ R @ Matrix.Scale(s, 4)

def M_axis(p, axis):
    """Lage mit lokaler y-Achse entlang axis"""
    a = Vector(axis).normalized()
    q = Vector((0, 1, 0)).rotation_difference(a)
    return Matrix.Translation(Vector(p)) @ q.to_matrix().to_4x4()

def grid_patch(mb, P, ss, ts, mat, zone, uvf, holes=(), flip=False):
    """Fläche P(s, t) über Spalten ss × Zeilen ts (aufsteigend); Löcher als (s0, s1, t0, t1) werden ausgespart.
    uvf(s, t) → (u, v). Die Löcher-Ränder müssen in ss/ts enthalten sein."""
    pts = [[P(s, t) for t in ts] for s in ss]
    ids = [[mb.v(p) for p in col] for col in pts]
    for i in range(len(ss) - 1):
        for j in range(len(ts) - 1):
            sm, tm = (ss[i] + ss[i + 1]) / 2, (ts[j] + ts[j + 1]) / 2
            if any(h[0] <= sm <= h[1] and h[2] <= tm <= h[3] for h in holes): continue
            if (pts[i][j] - pts[i + 1][j]).length < 1e-6 and (pts[i][j + 1] - pts[i + 1][j + 1]).length < 1e-6: continue
            if (pts[i][j] - pts[i][j + 1]).length < 1e-6 and (pts[i + 1][j] - pts[i + 1][j + 1]).length < 1e-6: continue
            uvs = [uvf(ss[i], ts[j]), uvf(ss[i + 1], ts[j]), uvf(ss[i + 1], ts[j + 1]), uvf(ss[i], ts[j + 1])]
            mb.face([ids[i][j], ids[i + 1][j], ids[i + 1][j + 1], ids[i][j + 1]], uvs, mat, zone, flip)
    return pts

def merge_sorted(*lists, eps=1e-4):
    out = []
    for v in sorted(x for l in lists for x in l):
        if not out or v - out[-1] > eps: out.append(v)
    return out

def spaced(a, b, step):
    n = max(1, int(math.ceil((b - a) / step - 1e-6)))
    return [a + (b - a) * i / n for i in range(n + 1)]
