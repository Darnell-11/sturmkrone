# Insel-Kit 6.0 – Netzbau der BAU-Familie (Blender 5.3, headless). Spielraum: x rechts, y oben, z vorn (Meter), Boden y = 0.
# Rollen als Materialname, Farbe = Tönung × Umgebungsverdeckung je Eckpunkt (COLOR_0, linear). Alles deterministisch: Zufall nur über h(schlüssel).
# Detailstufen baut dasselbe Skript mit k.L = 0/1/2 (keine Dezimierung: Kanten bleiben sauber).
import bpy, math, json, os, struct, zlib
import numpy as np
from contextlib import contextmanager
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

PI = math.pi
TINT = {
    'stein': (0.56, 0.52, 0.45), 'koralle': (0.70, 0.66, 0.57), 'putz': (0.72, 0.66, 0.52), 'ziegel': (0.46, 0.31, 0.25),
    'schiefer': (0.40, 0.42, 0.46), 'terrakotta': (0.50, 0.30, 0.20), 'holz': (0.46, 0.34, 0.24), 'marmor': (0.85, 0.83, 0.78),
    'tuch': (0.62, 0.55, 0.42), 'glas': (0.045, 0.06, 0.075), 'licht': (1.0, 0.66, 0.30), 'glut': (1.0, 0.36, 0.08),
}
DARK = (0.28, 0.20, 0.14)          # dunkles Holz
IRON = (0.05, 0.048, 0.047)
GOLD = (0.75, 0.50, 0.17)
COPPER = (0.17, 0.33, 0.27)        # Kupfergrün
RED = (0.44, 0.075, 0.05)
WHITE = (0.80, 0.77, 0.70)
ROPE = (0.40, 0.30, 0.18)
CANVAS = (0.66, 0.60, 0.47)
PROFIL = int(os.environ.get('KIT_PROFIL', '0'))      # 1 … 3: Dreiecke der Stufe 0 … 2 je Bauzeile zählen
NO_AO = {'licht', 'glut', 'glas'}


def clamp(v, a=0.0, b=1.0): return a if v < a else b if v > b else v
def lerp(a, b, t): return a + (b - a) * t
def smooth(a, b, x):
    t = clamp((x - a) / (b - a)) if b != a else 0.0
    return t * t * (3 - 2 * t)
def mul(c, k): return (c[0] * k, c[1] * k, c[2] * k) if not isinstance(k, tuple) else (c[0] * k[0], c[1] * k[1], c[2] * k[2])
def mixc(a, b, t): return tuple(lerp(a[i], b[i], t) for i in range(3))
def h(*key):
    """fester Zufall 0 … 1 aus beliebigen Schlüsseln"""
    return (zlib.crc32(repr(key).encode()) & 0xffffffff) / 4294967296.0
def hs(*key): return h(*key) * 2 - 1


# ---------------------------------------------------------------- Wandflächen: S(u, v, d) → Punkt (u rechts von außen gesehen, v hoch, d nach innen)
class Plane:
    curved = False
    def __init__(s, ox, oz, nx, nz, batter=0.0, y0=0.0):
        l = math.hypot(nx, nz); s.n = (nx / l, nz / l); s.o = (ox, oz); s.b = batter; s.y0 = y0
        s.x = (s.n[1], -s.n[0])
    def __call__(s, u, v, d=0.0):
        k = d + s.b * (v - s.y0)
        return (s.o[0] + s.x[0] * u - s.n[0] * k, v, s.o[1] + s.x[1] * u - s.n[1] * k)
    def frame(s, u, v):
        X = Vector((s.x[0], 0, s.x[1])); N = Vector((s.n[0], 0, s.n[1]))
        Y = (Vector((0, 1, 0)) - N * s.b).normalized()
        return X, Y, X.cross(Y)
    def nrm(s, u, v): return s.frame(u, v)[2]


def wallseg(ax, az, bx, bz, batter=0.0, y0=0.0):
    """Wand von a nach b, außen liegt rechts vom Weg … u läuft 0 → Länge und von außen gesehen nach rechts"""
    dx, dz = bx - ax, bz - az; L = math.hypot(dx, dz)
    # X = (nz, -nx) = Richtung → n = (-dz, dx)/L
    p = Plane(ax, az, -dz / L, dx / L, batter, y0); p.L = L
    return p


class Cyl:
    """Rundturm: u = Winkel × Rref (0 = +Z, wächst nach +X), Radius r(v)"""
    curved = True
    def __init__(s, r, Rref, cx=0.0, cz=0.0): s.r = r if callable(r) else (lambda v, r=r: r); s.R = Rref; s.c = (cx, cz)
    def __call__(s, u, v, d=0.0):
        a = u / s.R; q = s.r(v) - d
        return (s.c[0] + math.sin(a) * q, v, s.c[1] + math.cos(a) * q)
    def frame(s, u, v):
        a = u / s.R; k = (s.r(v + 0.05) - s.r(v - 0.05)) / 0.1
        X = Vector((math.cos(a), 0, -math.sin(a))); N = Vector((math.sin(a), 0, math.cos(a)))
        Y = (Vector((0, 1, 0)) + N * k).normalized()
        return X, Y, X.cross(Y)
    def nrm(s, u, v): return s.frame(u, v)[2]


# ---------------------------------------------------------------- Öffnungen (Umriss in u, v)
def op_poly(kind, u, v, w, hh, n=8):
    a = w / 2
    if kind == 'rect': return [(u - a, v), (u + a, v), (u + a, v + hh), (u - a, v + hh)]
    if kind == 'arch':       # hh = Gesamthöhe, Rundbogen
        sp = v + hh - a
        return [(u - a, v), (u + a, v)] + [(u + a * math.cos(PI * i / n), sp + a * math.sin(PI * i / n)) for i in range(0, n + 1)]
    if kind == 'seg':        # flacher Stichbogen
        rise = min(a * 0.45, hh * 0.3); R = (a * a + rise * rise) / (2 * rise); cy = v + hh - R; t0 = math.asin(a / R)
        return [(u - a, v), (u + a, v)] + [(u + R * math.sin(t0 * (1 - 2 * i / n)), cy + R * math.cos(t0 * (1 - 2 * i / n))) for i in range(0, n + 1)]
    if kind == 'round':
        m = n * 2
        return [(u + a * math.cos(2 * PI * i / m), v + hh / 2 + hh / 2 * math.sin(2 * PI * i / m)) for i in range(m)]
    raise ValueError(kind)


def pip(p, poly):
    x, y = p; c = False; j = len(poly) - 1
    for i in range(len(poly)):
        a, b = poly[i], poly[j]
        if (a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]: c = not c
        j = i
    return c


class Kit:
    def __init__(k, id, lod):
        k.id = id; k.L = lod; k.F = []; k.stack = [Matrix.Identity(4)]; k.tk = []
        k.boxes = []; k.circles = []; k.floors = []; k.anchors = {}; k.lamps = []
        k.flush1 = 1.0; k.prof = {}; k.aoR = 3.2; k.grime = 1.0; k.moss = 0.0
        k.boden = -0.02; k.kachel = 0.0      # Verdeckung: Höhe des Bodens; Länge des Moduls in z (Nachbarn vorn und hinten zählen mit)

    # ---- Lage
    @contextmanager
    def at(k, x=0, y=0, z=0, ry=0, rx=0, rz=0, s=1):
        m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Scale(s, 4)
        k.stack.append(k.stack[-1] @ m)
        try: yield k
        finally: k.stack.pop()
    @contextmanager
    def on(k, S, u, v, d=0.0):
        """örtlicher Rahmen auf einer Wandfläche: x rechts, y hoch, z nach außen"""
        X, Y, Z = S.frame(u, v); p = S(u, v, d)
        m = Matrix(((X.x, Y.x, Z.x, p[0]), (X.y, Y.y, Z.y, p[1]), (X.z, Y.z, Z.z, p[2]), (0, 0, 0, 1)))
        k.stack.append(k.stack[-1] @ m)
        try: yield k
        finally: k.stack.pop()
    def P(k, p): return k.stack[-1] @ Vector(p)
    def N(k, n): return (k.stack[-1].to_3x3() @ Vector(n)).normalized()

    @contextmanager
    def tinted(k, f):
        """alle Farben darin mit f malnehmen"""
        k.tk.append(f)
        try: yield k
        finally: k.tk.pop()

    # ---- Fläche
    def f(k, role, pts, nrm=None, tint=None, out=None, two=False):
        """Vieleck (örtlich); nrm = Normalen je Ecke, out = Richtung, in die die Fläche zeigen soll"""
        q = [k.P(p) for p in pts]
        n = Vector((0, 0, 0))
        for i in range(len(q)):
            a, b = q[i], q[(i + 1) % len(q)]
            n += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
        if n.length < 1e-7: return
        n.normalize()
        ns = [k.N(m) for m in nrm] if nrm else None
        flip = False
        if out is not None: flip = n.dot(k.N(out)) < 0
        elif ns: flip = n.dot(sum(ns, Vector())) < 0
        if flip: q.reverse(); n = -n; ns = ns[::-1] if ns else None
        c = tint if tint is not None else TINT[role]
        if not isinstance(c, list): c = [c] * len(q)
        elif flip: c = c[::-1]
        for t in k.tk: c = [mul(x, t) for x in c]
        k.F.append((role, q, ns or [n] * len(q), c, n))
        if PROFIL and k.L == PROFIL - 1:
            import sys; fr = sys._getframe(1)
            while fr and not os.path.basename(fr.f_code.co_filename).startswith('bau_'): fr = fr.f_back
            w = f'{os.path.basename(fr.f_code.co_filename)}:{fr.f_lineno}' if fr else '?'; k.prof[w] = k.prof.get(w, 0) + len(q) - 2
        if two: k.F.append((role, q[::-1], [-(m) for m in (ns or [n] * len(q))][::-1], c[::-1], -n))

    # ---- Quader mit Fasen; skip = weggelassene Seiten ('-y' …), ch = Fase, j = Eckversatz
    def box(k, role, cx, cy, cz, sx, sy, sz, ch=0.0, tint=None, skip='', j=0.0, key=None, top=None):
        """top = (fx, fz): Oberseite verkleinert (Anzug)"""
        X, Y, Z = sx / 2, sy / 2, sz / 2
        if k.L == 2 or (k.L == 1 and ch < 0.045): ch = 0.0
        sk = set(skip.split()) if skip else set()
        c = {}
        for a in (-1, 1):
            for b in (-1, 1):
                for g in (-1, 1):
                    f = top if (top and b > 0) else (1, 1)
                    q = Vector((cx + a * X * f[0], cy + b * Y, cz + g * Z * f[1]))
                    if j and k.L < 2:
                        kk = (key if key is not None else (round(cx, 2), round(cy, 2), round(cz, 2)), a, b, g)
                        q += Vector((hs(kk, 0) * j, hs(kk, 1) * j, hs(kk, 2) * j))
                    c[(a, b, g)] = q
        faces = {'+x': (0, 1), '-x': (0, -1), '+y': (1, 1), '-y': (1, -1), '+z': (2, 1), '-z': (2, -1)}
        have = {f: f not in sk for f in faces}
        nm = lambda ax, s: 'xyz'[ax] and ('+' if s > 0 else '-') + 'xyz'[ax]
        ch = min(ch, X * 0.8, Y * 0.8, Z * 0.8)
        def pt(corner, ax):
            """Punkt der Ecke auf der Seite ax (um die Fase nach innen gerückt)"""
            p = c[corner].copy()
            if ch <= 0: return p
            for o in range(3):
                if o != ax and have[nm(o, corner[o])]:
                    e = list(corner); e[o] = -e[o]
                    d = (c[tuple(e)] - c[corner]); p += d * (ch / max(d.length, 1e-6))
            return p
        fn = {}
        for f, (ax, s) in faces.items():
            o1, o2 = [o for o in range(3) if o != ax]
            cs = []
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                e = [0, 0, 0]; e[ax] = s; e[o1] = a; e[o2] = b; cs.append(tuple(e))
            q = [c[e] for e in cs]
            n = (q[1] - q[0]).cross(q[3] - q[0]) + (q[3] - q[2]).cross(q[1] - q[2]) * 1.0
            hint = Vector((0, 0, 0)); hint[ax] = s
            if n.dot(hint) < 0: n = -n
            fn[f] = n.normalized() if n.length > 1e-9 else hint
            if have[f]: k.f(role, [pt(e, ax) for e in cs], None, tint, hint)
        if ch <= 0: return
        for ax in range(3):            # Kantenfasen entlang ax
            o1, o2 = [o for o in range(3) if o != ax]
            for a in (-1, 1):
                for b in (-1, 1):
                    f1, f2 = nm(o1, a), nm(o2, b)
                    if not (have[f1] and have[f2]): continue
                    e0 = [0, 0, 0]; e0[ax] = -1; e0[o1] = a; e0[o2] = b; e1 = list(e0); e1[ax] = 1
                    e0, e1 = tuple(e0), tuple(e1)
                    k.f(role, [pt(e0, o1), pt(e1, o1), pt(e1, o2), pt(e0, o2)], [fn[f1], fn[f1], fn[f2], fn[f2]], tint)
        for e in c:
            fs = [nm(o, e[o]) for o in range(3)]
            if all(have[f] for f in fs): k.f(role, [pt(e, 0), pt(e, 1), pt(e, 2)], [fn[f] for f in fs], tint)

    def ashlar(k, role, cx, cy, sx, sy, out, ch=0.04, tint=None, back=0.0, j=0.0, sides='lrtb'):
        """Quader auf einer Wandfläche (örtlich x, y; z = nach außen): gefaste Stirn, sparsam (höchstens 18 Dreiecke)"""
        kk = (k.id, 'as', round(cx, 2), round(cy, 2), round(out, 3)); g = min(ch, sx * 0.3, sy * 0.3, max(out - 0.005, 0.005)) if k.L == 0 else 0
        C = [(-1, -1), (1, -1), (1, 1), (-1, 1)]; X, Y = sx / 2, sy / 2
        jt = [(hs(kk, i, 0) * j, hs(kk, i, 1) * j) if j and k.L == 0 else (0, 0) for i in range(4)]
        A = [(cx + a * (X - g) + jt[i][0], cy + b * (Y - g) + jt[i][1], out) for i, (a, b) in enumerate(C)]
        B = [(cx + a * X + jt[i][0], cy + b * Y + jt[i][1], out - g) for i, (a, b) in enumerate(C)]
        W = [(p[0], p[1], back) for p in B]; N = [(0, -1, 0), (1, 0, 0), (0, 1, 0), (-1, 0, 0)]; Z = (0, 0, 1)
        k.f(role, A, None, tint, Z)
        for i in range(4):
            m = (i + 1) % 4; n = N[i]; h2 = (n[0], n[1], 1)
            if g: k.f(role, [B[i], B[m], A[m], A[i]], [n, n, h2, h2], tint, h2)
            if 'brtl'[i] in sides and out - g > back + 1e-4: k.f(role, [W[i], W[m], B[m], B[i]], None, tint, n)

    def beam(k, role, a, b, w, d, ch=0.0, tint=None, skip='', j=0.0, roll=0.0, over=0.0):
        """Balken von a nach b (Mitte), Querschnitt w × d; örtliche y-Achse = Balkenrichtung"""
        a, b = Vector(a), Vector(b); dv = b - a; L = dv.length
        Y = dv / L
        ref = Vector((0, 0, 1)) if abs(Y.z) < 0.95 else Vector((1, 0, 0))
        X = Y.cross(ref).normalized(); Z = X.cross(Y)
        m = Matrix(((X.x, Y.x, Z.x, (a.x + b.x) / 2), (X.y, Y.y, Z.y, (a.y + b.y) / 2), (X.z, Y.z, Z.z, (a.z + b.z) / 2), (0, 0, 0, 1))) @ Matrix.Rotation(roll, 4, 'Y')
        k.stack.append(k.stack[-1] @ m)
        k.box(role, 0, 0, 0, w, L + over * 2, d, ch, tint, skip, j, key=(round(a.x, 2), round(a.y, 2), round(a.z, 2), round(b.x, 2)))
        k.stack.pop()

    # ---- Drehkörper: prof = [(r, y)], hart ab Knick > hard Grad
    def lathe(k, role, prof, seg=16, cx=0.0, cz=0.0, a0=0.0, a1=2 * PI, tint=None, hard=32, flat=False, cap0=False, cap1=False, phase=0.0, ntint=None):
        n = len(prof); full = a1 - a0 > 2 * PI - 1e-4
        sn = []
        for i in range(n - 1):
            dr, dy = prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1]; l = math.hypot(dr, dy) or 1
            sn.append((dy / l, -dr / l))
        def vn(i, s):      # Normale am Punkt i für Abschnitt s
            o = i - 1 if s == i else i
            if 0 <= o < n - 1 and o != s and math.degrees(math.acos(clamp(sn[o][0] * sn[s][0] + sn[o][1] * sn[s][1], -1, 1))) < hard:
                x, y = sn[o][0] + sn[s][0], sn[o][1] + sn[s][1]; l = math.hypot(x, y) or 1; return (x / l, y / l)
            return sn[s]
        A = [a0 + phase + (a1 - a0) * i / seg for i in range(seg + 1)]
        for s in range(n - 1):
            (r0, y0), (r1, y1) = prof[s], prof[s + 1]
            if abs(r0 - r1) + abs(y0 - y1) < 1e-6: continue
            n0, n1 = vn(s, s), vn(s + 1, s)
            tt = ntint(s) if ntint else tint
            for i in range(seg):
                a, b = A[i], A[i + 1]
                pa, pb = (math.sin(a), math.cos(a)), (math.sin(b), math.cos(b))
                pts = []; ns = []
                m = (a + b) / 2; mm = (math.sin(m), math.cos(m))
                for (r, y, nn, d) in ((r0, y0, n0, pa), (r0, y0, n0, pb), (r1, y1, n1, pb), (r1, y1, n1, pa)):
                    if r < 1e-5 and pts and (Vector(pts[-1]) - Vector((cx, y, cz))).length < 1e-5: continue
                    pts.append((cx + d[0] * r, y, cz + d[1] * r)); e = mm if flat else d; ns.append((e[0] * nn[0], nn[1], e[1] * nn[0]))
                if len(pts) >= 3: k.f(role, pts, ns, tt)
        for cap, i, up in ((cap0, 0, -1), (cap1, n - 1, 1)):
            if cap and prof[i][0] > 1e-4:
                r, y = prof[i]; k.f(role, [(cx + math.sin(a) * r, y, cz + math.cos(a) * r) for a in (A[:-1] if full else A)], None, tint, (0, up, 0))

    # ---- Röhre entlang eines Weges
    def tube(k, role, pts, r, seg=6, tint=None, cap=True, flat=False):
        pts = [Vector(p) for p in pts]; n = len(pts); rr = r if isinstance(r, (list, tuple)) else [r] * n
        rings = []; ref = None
        for i in range(n):
            t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
            if ref is None: ref = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
            X = t.cross(ref).normalized(); Y = X.cross(t).normalized(); ref = Y
            rings.append([(X * math.cos(2 * PI * j / seg) + Y * math.sin(2 * PI * j / seg), pts[i], rr[i]) for j in range(seg)])
        for i in range(n - 1):
            for j in range(seg):
                a, b, c, d = rings[i][j], rings[i][(j + 1) % seg], rings[i + 1][(j + 1) % seg], rings[i + 1][j]
                q = [x[1] + x[0] * x[2] for x in (a, b, c, d)]
                k.f(role, q, None if flat else [x[0] for x in (a, b, c, d)], tint, a[0] + b[0])
        if cap and k.L < 2:
            for i, s in ((0, -1), (n - 1, 1)):
                t = (pts[1] - pts[0]) if i == 0 else (pts[-1] - pts[-2])
                k.f(role, [x[1] + x[0] * x[2] for x in rings[i]], None, tint, t * s)

    # ---- Gesims entlang eines Grundriss-Wegs [(x, z)], außen = rechts … prof = [(vorsprung, y)] von unten nach oben
    def mould(k, role, path, prof, closed=True, tint=None, ends=True):
        n = len(path); m = n if closed else n - 1
        dirs = []
        for i in range(m):
            a, b = path[i], path[(i + 1) % n]; l = math.hypot(b[0] - a[0], b[1] - a[1]); dirs.append(((b[0] - a[0]) / l, (b[1] - a[1]) / l))
        nor = [(-d[1], d[0]) for d in dirs]
        def off(i):       # Gehrung am Punkt i
            if closed: a, b = nor[(i - 1) % m], nor[i % m]
            elif i == 0: return nor[0]
            elif i == n - 1: return nor[-1]
            else: a, b = nor[i - 1], nor[i]
            x, y = a[0] + b[0], a[1] + b[1]; q = 2 / max(x * x + y * y, 0.3); return (x * q, y * q)
        O = [off(i) for i in range(n)]
        for i in range(m):
            j = (i + 1) % n
            for s in range(len(prof) - 1):
                (o0, y0), (o1, y1) = prof[s], prof[s + 1]
                q = [(path[i][0] + O[i][0] * o0, y0, path[i][1] + O[i][1] * o0), (path[j][0] + O[j][0] * o0, y0, path[j][1] + O[j][1] * o0),
                     (path[j][0] + O[j][0] * o1, y1, path[j][1] + O[j][1] * o1), (path[i][0] + O[i][0] * o1, y1, path[i][1] + O[i][1] * o1)]
                dy, do = y1 - y0, o1 - o0
                k.f(role, q, None, tint, (nor[i][0] * dy, -do, nor[i][1] * dy))
        if not closed and ends and k.L < 2:
            for i, s in ((0, -1), (n - 1, 1)):
                d = dirs[0] if i == 0 else dirs[-1]
                q = [(path[i][0] + O[i][0] * o, y, path[i][1] + O[i][1] * o) for o, y in prof]
                if len(q) >= 3: k.f(role, q, None, tint, (d[0] * s, 0, d[1] * s))

    # ---- Wand mit Öffnungen (conforming über CDT)
    def wall(k, role, S, outline, ops=(), rows=(), cols=(), tint=None, tfn=None):
        """ops: Liste von dict(kind,u,v,w,h,depth,pane,ptint,reveal,bottom); tint/tfn(u,v) = Farbe"""
        V = []; E = []
        def loop(poly):
            b = len(V); V.extend(Vector(p) for p in poly); E.extend((b + i, b + (i + 1) % len(poly)) for i in range(len(poly)))
        loop(outline)
        us = [p[0] for p in outline]; vs = [p[1] for p in outline]; u0, u1, v0, v1 = min(us), max(us), min(vs), max(vs)
        nseg = (8, 5, 3)[k.L]
        for o in ops:
            flat = k.L == 2 and o['kind'] in ('arch', 'seg') and o['w'] < 2.2       # Ferne: Fenster als Rechteck
            o['poly'] = op_poly('rect' if flat else o['kind'], o['u'], o['v'], o['w'], o['h'] - (o['w'] * 0.15 if flat and o['kind'] == 'arch' else 0), min(o.get('n', nseg), nseg) if o['w'] >= 1.0 or k.L == 0 else 3); loop(o['poly'])
        for v in rows:
            if v0 + 0.02 < v < v1 - 0.02: b = len(V); V.extend((Vector((u0, v)), Vector((u1, v)))); E.append((b, b + 1))
        if k.L == 0 and not S.curved and u1 - u0 > 3.2 and v1 - v0 > 2: cols = [u0 + 1.05, u1 - 1.05] + list(cols)
        for u in cols:
            if u0 + 0.02 < u < u1 - 0.02: b = len(V); V.extend((Vector((u, v0)), Vector((u, v1)))); E.append((b, b + 1))
        vv, _, ff, *_ = delaunay_2d_cdt(V, E, [], 0, 1e-4)
        base = tint if tint is not None else TINT[role]
        for t in ff:
            q = [vv[i] for i in t]; c = (q[0] + q[1] + q[2]) / 3
            if abs((q[1] - q[0]).cross(q[2] - q[0])) < 1e-6: continue
            if not pip(c, outline): continue
            r, col, hole = role, [tfn(p[0], p[1]) if tfn else base for p in q], False
            for o in ops:
                if pip(c, o['poly']):
                    if (k.L == 2 or (k.L == 1 and o['w'] < k.flush1)) and o.get('pane') and not o.get('open'): r = o['pane']; col = [o.get('ptint') or TINT[r]] * 3
                    else: hole = True
                    break
            if hole: continue
            pts = [S(p[0], p[1]) for p in q]; m = S.nrm(c[0], c[1])
            k.f(r, pts, [S.nrm(p[0], p[1]) for p in q] if S.curved else None, col, m)
        if k.L == 2:
            for o in ops:
                if o.get('open') and o.get('pane'): k.f(o['pane'], [S(p[0], p[1], o.get('depth', 0.3)) for p in o['poly']], None, o.get('ptint'), S.nrm(o['u'], o['v']))
            return
        for o in ops:
            if k.L == 1 and o['w'] < k.flush1 and o.get('pane') and not o.get('open'): continue
            d = o.get('depth', 0.28); poly = o['poly']; n = len(poly); cu = o['u']; cv = o['v'] + o['h'] / 2
            rr = o.get('rrole', role); rt = o.get('rtint', None if rr != role else (tint or None))
            if d > 0:
                for i in range(n):
                    a, b = poly[i], poly[(i + 1) % n]
                    if i == 0 and o['kind'] != 'round' and o.get('bottom') is False and (o['v'] < 0.03 or not o.get('pane')): continue      # Schwelle nur bei ebenerdigen Toren weglassen
                    A, B = S(*a), S(*b); C, D = S(b[0], b[1], d), S(a[0], a[1], d)
                    mid = (Vector(A) + Vector(B)) / 2; cen = Vector(S(cu, cv))
                    k.f(rr, [A, B, C, D], None, rt, cen - mid)
            if o.get('pane'):
                nn = S.nrm(cu, cv)
                k.f(o['pane'], [S(p[0], p[1], d) for p in poly], None, o.get('ptint'), nn)

    # ---- Dachfläche in Lagen: A→B Traufe (von außen gesehen links → rechts), D→C oben
    def slope(k, role, A, B, C, D, rows, nu, lift=0.04, j=0.0, sag=0.0, tint=None, key='', under=None, thick=0.12, ends='', fern=False):
        """ends: 'l'/'r' schließt die Ortgangkante links (A–D) bzw. rechts (B–C)"""
        A, B, C, D = (Vector(p) for p in (A, B, C, D))
        n = (B - A).cross(D - A);
        if n.length < 1e-6: n = (B - A).cross(C - A)
        n.normalize()
        if n.y < 0: n = -n
        rows = (rows, max(2, rows // 4), 1)[k.L]; nu = (nu, max(1, nu // 3), 1)[k.L]
        base = tint or TINT[role]
        def pos(u, t):
            p = (A.lerp(B, u)).lerp(D.lerp(C, u), t)
            if sag and k.L < 2: p = p - Vector((0, 1, 0)) * sag * math.sin(PI * clamp(u)) * (0.35 + 0.65 * t)
            return p
        lf = lift if k.L == 0 else (lift * 2.2 if k.L == 1 else 0)
        for r in range(rows):
            t0, t1 = r / rows, (r + 1) / rows
            for i in range(nu):
                u0, u1 = i / nu, (i + 1) / nu
                a, b, c, d = pos(u0, t0), pos(u1, t0), pos(u1, t1), pos(u0, t1)
                l0, l1 = (lf * (1 + hs(key, r, q % nu, 'l') * j) for q in (i, i + 1))       # je Eckpunkt, damit Nachbarn dicht schließen
                sl = ((D + C) / 2 - (A + B) / 2).normalized()
                w, w1 = (abs(hs(key, r, q % nu, 'w')) * j * 0.07 if k.L == 0 else 0 for q in (i, i + 1))      # nur talwärts: bergwärts klaffte die Reihe
                a2, b2 = a + n * l0 - sl * w, b + n * l1 - sl * w1
                col = mul(base, 1 + hs(key, r, i, 'c') * 0.10)
                if (c - d).length < 1e-4: k.f(role, [a2, b2, c], None, col, n)
                else: k.f(role, [a2, b2, c, d], None, col, n)
                if lf > 0: k.f(role, [a - sl * (w if r else 0) - n * (thick if r == 0 else 0), b - sl * (w1 if r else 0) - n * (thick if r == 0 else 0), b2, a2], None, mul(col, 0.8), -sl)
                if k.L < 2 and ends:
                    out = (B - A).normalized()
                    if i == 0 and ('l' in ends or (r == 0 and 'L' in ends)): k.f(role, [a - n * thick, a2, d, d - n * thick], None, mul(col, 0.85), -out)
                    if i == nu - 1 and ('r' in ends or (r == 0 and 'R' in ends)): k.f(role, [b - n * thick, b2, c, c - n * thick], None, mul(col, 0.85), out)
        if under and (k.L < 2 or fern):                        # fern: Unterseite auch in LOD2 (Satteldach: am Giebel sieht man unter den Überstand)
            q = [A - n * thick, B - n * thick, C - n * thick, D - n * thick]
            if (C - D).length < 1e-4: q = q[:3]
            k.f(under[0], q, None, under[1], -n)

    def caps(k, role, a, b, r=0.13, step=0.42, tint=None, up=(0, 1, 0), key='', lift=0.0, seg=4, drop=None, sag=0.0):
        """First- und Gratziegel: Halbrohre, leicht versetzt; drop = Schenkel nach unten bis in die Dachfläche, sag = Durchhang wie die Dachfläche"""
        if k.L == 2: return
        a, b = Vector(a), Vector(b); L = (b - a).length; d = (b - a) / L; U = Vector(up); X = d.cross(U).normalized(); U = X.cross(d).normalized()
        n = max(1, int(round(L / step))) if k.L == 0 else 1; seg = seg if k.L == 0 else 3
        for i in range(n):
            p, q = a + d * (L * i / n), a + d * (L * (i + 1) / n + (0.03 if k.L == 0 else 0))
            if sag: p.y -= sag * math.sin(PI * i / n); q.y -= sag * math.sin(PI * (i + 1) / n)
            jj = hs(key, i, 'x') * 0.02 if k.L == 0 else 0; r0, r1 = r * 1.06, r * 0.92; lu = lift + (hs(key, i) * 0.012 if k.L == 0 else 0)
            A = [(X * math.cos(PI * s / seg) + U * math.sin(PI * s / seg)) for s in range(seg + 1)]; dr = (0.4 * r if drop is None else drop) / r; A[0] = A[0] * 1.04 - U * dr; A[-1] = A[-1] * 1.04 - U * dr
            c = mul(tint or TINT[role], 1 + hs(key, i, 'c') * 0.16)
            for s in range(seg):
                k.f(role, [p + X * jj + U * lu + A[s] * r0, q + X * jj + U * lu + A[s] * r1, q + X * jj + U * lu + A[s + 1] * r1, p + X * jj + U * lu + A[s + 1] * r0], [A[s], A[s], A[s + 1], A[s + 1]], c)
            if k.L == 0: k.f(role, [p + X * jj + U * lu + v * r0 for v in A], None, mul(c, 0.7), -d)
            if i == n - 1: k.f(role, [q + X * jj + U * lu + v * r1 for v in A], None, mul(c, 0.7), d)

    def eave_tiles(k, role, A, B, down, step=0.27, r=0.10, ln=0.34, tint=None, key=''):
        """Rundziegel-Enden an der Traufe: kleine Halbrohre, die über die Kante schauen (nur Stufe 0); down = Falllinie abwärts"""
        if k.L: return
        A, B = Vector(A), Vector(B); L = (B - A).length; X = (B - A) / L; d = Vector(down).normalized(); U = X.cross(-d).normalized()
        if U.y < 0: U = -U
        n = int(L / step); seg = 3
        for i in range(n):
            c = A + X * (L * (i + 0.5) / n) + X * hs(key, i) * 0.015; o = hs(key, i, 'o') * 0.03
            p, q = c + d * (0.07 + o) + U * 0.035, c - d * ln + U * 0.05
            dirs = [X * -math.cos(PI * s / seg) + U * math.sin(PI * s / seg) for s in range(seg + 1)]
            col = mul(tint or TINT[role], 1 + hs(key, i, 'c') * 0.2)
            for s in range(seg):
                k.f(role, [p + dirs[s] * r, q + dirs[s] * r, q + dirs[s + 1] * r, p + dirs[s + 1] * r], [dirs[s], dirs[s], dirs[s + 1], dirs[s + 1]], col)
            k.f(role, [p + v * r for v in dirs], None, mul(col, 0.45), d); k.f(role, [p + dirs[0] * r, p + dirs[-1] * r, q - U * 0.02], None, mul(col, 0.4), -U)      # Unterseite: ein Dreieck schließt das Rohr von unten

    # ---- Eckquader: an der Ecke (x, z), Wände laufen in Richtung e1 und e2 (Einheitsvektoren im Grundriss)
    def quoins(k, x, z, e1, e2, y0, y1, hq=0.5, a=0.78, b=0.46, out=0.06, role='koralle', tint=None, wf=None, ch=0.03):
        """wf(y) → (x, z): Lage der Ecke in der Höhe (Anzug)"""
        if k.L == 2: return
        n = max(1, int(round((y1 - y0) / hq))); hh = (y1 - y0) / n
        # Außenseiten: gegenüber e2 (Fläche entlang e1) und gegenüber e1
        c = e1[0] * e2[0] + e1[1] * e2[1]
        for i in range(n):
            if k.L == 1 and i % 2: continue
            la, lb = (a, b) if i % 2 == 0 else (b, a)
            la *= 1 + hs(k.id, 'q', x, z, i) * 0.10; lb *= 1 + hs(k.id, 'p', x, z, i) * 0.10
            yb, yt = y0 + hh * i + 0.012, y0 + hh * (i + 1) - 0.012
            o = out * (1 + hs(k.id, 'o', x, z, i) * 0.35)
            col = mul(tint or TINT[role], 1 + hs(k.id, 'c', x, z, i) * 0.13)
            g = ch if k.L == 0 else 0
            def ring(y, ins):
                px, pz = wf(y) if wf else (x, z)
                # Außenecke: um o nach außen (−e1 −e2 auf die Wandnormalen verteilt)
                n1 = (-(e2[0] - e1[0] * c), -(e2[1] - e1[1] * c)); l = math.hypot(*n1); n1 = (n1[0] / l, n1[1] / l)     # Normale der Wand entlang e1
                n2 = (-(e1[0] - e2[0] * c), -(e1[1] - e2[1] * c)); l = math.hypot(*n2); n2 = (n2[0] / l, n2[1] / l)
                oo = o - ins; s = 1 + n1[0] * n2[0] + n1[1] * n2[1]; kx, kz = (n1[0] + n2[0]) / s * oo, (n1[1] + n2[1]) / s * oo
                cor = (px + kx, y, pz + kz)
                p1 = (px + e1[0] * (la - ins) + n1[0] * oo, y, pz + e1[1] * (la - ins) + n1[1] * oo); w1 = (px + e1[0] * (la - ins) - n1[0] * 0.05, y, pz + e1[1] * (la - ins) - n1[1] * 0.05)
                p2 = (px + e2[0] * (lb - ins) + n2[0] * oo, y, pz + e2[1] * (lb - ins) + n2[1] * oo); w2 = (px + e2[0] * (lb - ins) - n2[0] * 0.05, y, pz + e2[1] * (lb - ins) - n2[1] * 0.05)
                return [w1, p1, cor, p2, w2], n1, n2
            lo, n1, n2 = ring(yb + g, 0); hi, _, _ = ring(yt - g, 0)
            N = [(e1[0], 0, e1[1]), (n1[0], 0, n1[1]), (n2[0], 0, n2[1]), (e2[0], 0, e2[1])]
            for s in range(4): k.f(role, [lo[s], lo[s + 1], hi[s + 1], hi[s]], None, col, N[s])
            if g:
                bo, _, _ = ring(yb, g); to, _, _ = ring(yt, g)
                for s in range(4):
                    a_, b_ = Vector(N[s]), Vector((0, 1, 0))
                    k.f(role, [hi[s], hi[s + 1], to[s + 1], to[s]], [a_, a_, (a_ + b_).normalized(), (a_ + b_).normalized()], col)
                    k.f(role, [bo[s], bo[s + 1], lo[s + 1], lo[s]], [(a_ - b_).normalized(), (a_ - b_).normalized(), a_, a_], mul(col, 0.8))
                k.f(role, to, None, col, (0, 1, 0))
            else: k.f(role, hi, None, col, (0, 1, 0))

    # ---- Kollision und Marken (nur Stufe 0)
    def cbox(k, w, d, ox, oz, yaw=0, top=3.0, low=False):
        if k.L == 0: k.boxes.append([round(w, 2), round(d, 2), round(ox, 2), round(oz, 2), round(yaw, 2), round(top, 2)] + ([True] if low else []))
    def ccirc(k, r, ox, oz, top):
        if k.L == 0: k.circles.append([round(r, 2), round(ox, 2), round(oz, 2), round(top, 2)])
    def floor(k, ox, oz, hw, hl, yaw, y0, y1=None):
        if k.L == 0: k.floors.append([round(v, 3) for v in (ox, oz, hw, hl, yaw, y0, y0 if y1 is None else y1)])
    def anchor(k, name, x, y, z):
        if k.L == 0: k.anchors[name] = [round(x, 2), round(y, 3), round(z, 2)]
    def lamp(k, x, y, z, kind='lamp'):
        if k.L == 0:
            p = k.P((x, y, z)); k.lamps.append([round(p.x, 2), round(p.y, 2), round(p.z, 2), kind])


# ---------------------------------------------------------------- Abschluss: Dreiecke, Umgebungsverdeckung, Farbe
_RAYS = None
def _rays(n=40):
    global _RAYS
    if _RAYS is None:
        g = PI * (3 - math.sqrt(5)); _RAYS = []
        for i in range(n):
            r = math.sqrt((i + 0.5) / n); a = i * g; _RAYS.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(max(0, 1 - r * r)))))
    return _RAYS

def _noise(p, s):      # weiches Wertrauschen (für Schmutz)
    from mathutils import noise
    return noise.noise(Vector((p[0] * s, p[1] * s, p[2] * s)))

def finish(k, ao=True):
    """→ dict rolle → (pos Nx3, nrm Nx3, col Nx3) als Dreiecksliste"""
    tris = {}; polyV = []; polyF = []
    T = []
    for role, q, ns, c, n in k.F:
        m = len(q)
        if m == 3: ids = [(0, 1, 2)]
        elif m == 4:
            ids = [(0, 1, 2), (0, 2, 3)] if (q[0] - q[2]).length <= (q[1] - q[3]).length else [(0, 1, 3), (1, 2, 3)]
        else:
            # nicht konvexe Vielecke über die CDT in der Flächenebene
            ref = Vector((0, 1, 0)) if abs(n.y) < 0.9 else Vector((1, 0, 0)); X = ref.cross(n).normalized(); Y = n.cross(X)
            pp = [Vector((v.dot(X), v.dot(Y))) for v in q]
            vv, _, ff, orig, *_ = delaunay_2d_cdt(pp, [(i, (i + 1) % m) for i in range(m)], [], 0, 1e-6)
            mp = [o[0] if o else None for o in orig]; pl = [tuple(p) for p in pp]
            ids = []
            for t in ff:
                if any(mp[i] is None for i in t): continue
                ce = (vv[t[0]] + vv[t[1]] + vv[t[2]]) / 3
                if pip(ce, pl): ids.append(tuple(mp[i] for i in t))
        ctr = sum(q, Vector()) / m
        for t in ids:
            a, b, c3 = (q[i] for i in t)
            if (b - a).cross(c3 - a).length < 1e-7: continue
            nn = (b - a).cross(c3 - a)
            if nn.dot(n) < 0: t = (t[0], t[2], t[1])
            T.append((role, [q[i] for i in t], [ns[i] for i in t], [c[i] for i in t], n, ctr))
            b0 = len(polyV); polyV.extend(q[i] for i in t); polyF.append((b0, b0 + 1, b0 + 2))
    if ao:
        n0, m0 = len(polyV), len(polyF)
        for dz in (-k.kachel, k.kachel) if k.kachel else ():
            b0 = len(polyV); polyV.extend(p + Vector((0, 0, dz)) for p in polyV[:n0]); polyF.extend(tuple(i + b0 for i in t) for t in polyF[:m0])
        yb = k.boden; b0 = len(polyV); polyV.extend(Vector(p) for p in ((-60, yb, -60), (60, yb, -60), (60, yb, 60), (-60, yb, 60))); polyF.append((b0, b0 + 1, b0 + 2, b0 + 3))
        bvh = BVHTree.FromPolygons(polyV, polyF, all_triangles=False)
    R = k.aoR; rays = _rays(); cache = {}
    def occl(p, n, ctr):
        key = (round(p.x, 2), round(p.y, 2), round(p.z, 2), round(n.x, 1), round(n.y, 1), round(n.z, 1), round(ctr.x, 1), round(ctr.y, 1), round(ctr.z, 1))
        v = cache.get(key)
        if v is not None: return v
        d = ctr - p; l = d.length
        ref = Vector((0, 1, 0)) if abs(n.y) < 0.9 else Vector((1, 0, 0)); X = ref.cross(n).normalized(); Y = n.cross(X)
        # Liegt der Punkt unter einem aufgesetzten Teil (Eckquader, Gewände), wandert die Probe zur Flächenmitte, bis sie im Freien liegt:
        # sonst zieht eine verdeckte Ecke die ganze große Wandfläche ins Dunkle.
        for w in (min(0.10, l * 0.35), min(0.35, l * 0.5), min(0.8, l * 0.65), min(1.4, l * 0.8)):
            o = p + n * 0.02 + (d * (w / l) if l > 1e-6 else Vector()); s = 0.0; near = 0
            for r in rays:
                hit = bvh.ray_cast(o, X * r.x + Y * r.y + n * r.z, R)
                if hit[0] is not None:
                    s += (1 - hit[3] / R) ** 0.8
                    if hit[3] < 0.16: near += 1
            if near < len(rays) * 0.3 or l < 0.5: break
        v = 1 - s / len(rays); cache[key] = v
        return v
    # Nachbardreiecke derselben Fläche teilen sich je Eckpunkt einen Wert (nach Fläche gewichtet), sonst stehen auf glattem Putz harte Dreieckskanten
    ecke = lambda p, m: (round(p.x, 2), round(p.y, 2), round(p.z, 2), round(m.x, 1), round(m.y, 1), round(m.z, 1)); summe = {}
    if ao:
        for role, q, ns, c, n, ctr in T:
            if role in NO_AO: continue
            w = math.sqrt((q[1] - q[0]).cross(q[2] - q[0]).length) + 1e-4
            for p, m in zip(q, ns): e = summe.setdefault(ecke(p, m), [0.0, 0.0]); e[0] += occl(p, m, ctr) * w; e[1] += w
    out = {}
    for role, q, ns, c, n, ctr in T:
        P, N, C = out.setdefault(role, ([], [], []))
        for p, m, col in zip(q, ns, c):
            P.append((p.x, p.y, p.z)); N.append((m.x, m.y, m.z))
            if role in NO_AO or not ao: C.append(col); continue
            e = summe[ecke(p, m)]; a = 0.22 + 0.78 * clamp(e[0] / e[1]) ** 1.15
            # Schmutz: Spritzwasser am Fuß, Wolken, ausgeblichene Oberseiten
            g = 1 - 0.22 * k.grime * smooth(1.3, 0.0, p.y) * (1 if m.y < 0.7 else 0.5) + 0.07 * _noise(p, 0.45) + 0.05 * _noise(p, 1.9)
            col = mul(col, a * g)
            if k.moss and role in ('stein', 'koralle', 'marmor'):
                t = clamp(k.moss * (smooth(0.35, 0.9, m.y) * 0.9 + smooth(2.2, 0.0, p.y) * 0.5) * (0.55 + 0.9 * _noise(p, 0.8) + 0.4 * _noise(p, 2.7)))
                col = mixc(col, mul((0.23, 0.30, 0.12), a * 1.15), t * 0.8)
            C.append(tuple(clamp(x) for x in col))
    return {r: (np.array(a, np.float32), np.array(b, np.float32), np.array(c, np.float32)) for r, (a, b, c) in out.items()}


# ---------------------------------------------------------------- GLB schreiben (unkomprimiert; Verdichten übernimmt tools/islands600/pack.mjs)
def write_glb(path, lods, uv=False):
    """lods: Liste (je Stufe) von dict material → (pos, nrm, col|uv [, index])"""
    buf = bytearray(); views = []; accs = []; mats = []; meshes = []; nodes = []
    def view(b, target):
        while len(buf) % 4: buf.append(0)
        views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(b), 'target': target}); buf.extend(b); return len(views) - 1
    def acc(a, typ, ct=5126, target=34962, mm=False, norm=False):
        d = {'bufferView': view(a.tobytes(), target), 'componentType': ct, 'count': len(a), 'type': typ}
        if norm: d['normalized'] = True
        if mm: d['min'] = [float(x) for x in a.min(0)]; d['max'] = [float(x) for x in a.max(0)]
        accs.append(d); return len(accs) - 1
    for i, L in enumerate(lods):
        prims = []
        for m in sorted(L):
            t = L[m]
            if m not in mats: mats.append(m)
            at = {'POSITION': acc(t[0].astype(np.float32), 'VEC3', mm=True), 'NORMAL': acc(t[1].astype(np.float32), 'VEC3')}
            if uv: at['TEXCOORD_0'] = acc(t[2].astype(np.float32), 'VEC2')
            else: at['COLOR_0'] = acc(t[2].astype(np.float32), 'VEC3')
            pr = {'attributes': at, 'material': mats.index(m)}
            if len(t) > 3: pr['indices'] = acc(t[3].astype(np.uint32).reshape(-1), 'SCALAR', 5125, 34963)
            prims.append(pr)
        meshes.append({'name': f'lod{i}', 'primitives': prims}); nodes.append({'name': f'lod{i}', 'mesh': i})
    js = {'asset': {'version': '2.0', 'generator': 'Sturmkrone Insel-Kit 6.0'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes,
          'materials': [{'name': m, 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 0.9}} for m in mats], 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}
    j = json.dumps(js, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); buf.extend(b'\0' * (-len(buf) % 4))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(j) + 8 + len(buf))); f.write(struct.pack('<II', len(j), 0x4E4F534A)); f.write(j); f.write(struct.pack('<II', len(buf), 0x004E4942)); f.write(buf)
