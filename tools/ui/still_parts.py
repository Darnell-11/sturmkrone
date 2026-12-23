# Update 6.0 · Bausteine der gerenderten Gegenstandsbilder: Drehkörper, Quader, Rohre, Ketten, Kristalle, Tuch, Flaschen, Münzen … und echte Spielmodelle (`model`, `blade`).
# Gemeinsam genutzt von render_ware_art.py (Handelswaren) und render_wear_art.py (Ausrüstung, Waffen, Talismane). Nur im Blender-Python zu benutzen.
import math, random
import bpy
from mathutils import Matrix, Vector, noise
import still as S

M = S.mat; pi = math.pi

def place(o, loc=(0, 0, 0), rot=(0, 0, 0), s=1.0):
    o.data.transform(Matrix.Translation(loc) @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X') @ (Matrix.Diagonal((*s, 1)) if isinstance(s, tuple) else Matrix.Scale(s, 4))); return o
def lathe(prof, m, n=48, **kw):
    """Drehkörper aus [(Radius, Höhe), …] von unten nach oben"""
    v = [(r * math.cos(a), r * math.sin(a), z) for r, z in prof for a in [2 * pi * i / n for i in range(n)]]
    f = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(prof) - 1) for i in range(n)]
    return place(S.mesh(v, f, m), **kw)
def box(sx, sy, sz, m, bev=0.02, **kw):
    x, y, z = sx / 2, sy / 2, sz / 2; o = S.mesh([(a * x, b * y, c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m, smooth=False)
    if bev: S.mod(o, 'BEVEL', width=bev, segments=3)
    return place(o, **kw)
def bar(l, w, h, m, k=0.72, **kw):
    """Barren mit schrägen Flanken"""
    a, b = l / 2, w / 2; o = S.mesh([(-a, -b, 0), (a, -b, 0), (a, b, 0), (-a, b, 0), (-a * (0.5 + k / 2), -b * k, h), (a * (0.5 + k / 2), -b * k, h), (a * (0.5 + k / 2), b * k, h), (-a * (0.5 + k / 2), b * k, h)], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m, smooth=False)
    S.mod(o, 'BEVEL', width=min(l, w) * 0.09, segments=3); return place(o, **kw)
def lump(r, m, amp=0.35, freq=1.6, seed=0, sub=4, facet=0, flat=1.0, **kw):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r); o = bpy.context.object; o.data.materials.append(m)
    for v in o.data.vertices:
        d = v.co.normalized(); k = 1 + amp * noise.noise(d * freq + Vector((seed * 7.3, seed * 1.7, seed)));
        if facet: k = 1 + amp * noise.cell(d * freq + Vector((seed * 3.1, seed, 0))) * 0.5
        v.co = d * r * k; v.co.z *= flat
    o.data.polygons.foreach_set('use_smooth', [not facet] * len(o.data.polygons)); return place(o, **kw)
def shard(h, r, m, n=6, seed=0, **kw):
    """Kristall: gebrochene Säule mit schiefer Spitze"""
    q = random.Random(seed); ring = [(r * (0.8 + 0.4 * q.random()) * math.cos(2 * pi * i / n + q.random() * 0.3), r * (0.8 + 0.4 * q.random()) * math.sin(2 * pi * i / n + q.random() * 0.3)) for i in range(n)]
    v = [(x * 0.75, y * 0.75, 0) for x, y in ring] + [(x, y, h * (0.55 + 0.25 * q.random())) for x, y in ring] + [(r * (q.random() - 0.5) * 0.5, r * (q.random() - 0.5) * 0.5, h)]
    o = S.mesh(v, [tuple(range(n))[::-1]] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [(n + i, n + (i + 1) % n, 2 * n) for i in range(n)], m, smooth=False)
    S.mod(o, 'BEVEL', width=r * 0.05, segments=2); return place(o, **kw)
def tube(pts, r, m, cyclic=False, res=6, **kw):
    c = bpy.data.curves.new('rohr', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = res; sp = c.splines.new('NURBS'); sp.points.add(len(pts) - 1); sp.use_cyclic_u = cyclic; sp.use_endpoint_u = not cyclic; sp.order_u = 4; c.resolution_u = 8; c.use_fill_caps = True
    for p, q in zip(sp.points, pts): p.co = (*q, 1)
    o = bpy.data.objects.new('rohr', c); S.sc.collection.objects.link(o); o.data.materials.append(m); n = S.bake(o); bpy.data.objects.remove(o); n.data.polygons.foreach_set('use_smooth', [True] * len(n.data.polygons)); return place(n, **kw)
def torus(R, r, m, n=64, k=16, **kw):
    v = [((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)) for a in [2 * pi * i / n for i in range(n)] for b in [2 * pi * j / k for j in range(k)]]
    return place(S.mesh(v, [(i * k + j, ((i + 1) % n) * k + j, ((i + 1) % n) * k + (j + 1) % k, i * k + (j + 1) % k) for i in range(n) for j in range(k)], m), **kw)
def heap(r, h, m, seed=0, grain=0.05, **kw):
    """Schütthaufen: Kegel mit runder Kuppe und körniger Haut"""
    n, k = 72, 26; v, f = [(0, 0, h)], []
    for j in range(1, k):
        t = j / (k - 1)
        for i in range(n):
            a = 2 * pi * i / n; w = 1 + 0.12 * noise.noise(Vector((math.cos(a) * 1.4, math.sin(a) * 1.4, seed))); z = h * (1 - t) ** 1.0 * (1 - 0.18 * math.exp(-((t / 0.2) ** 2))); p = Vector((r * w * t * math.cos(a), r * w * t * math.sin(a), max(z, 0)))
            v.append(p + Vector((0, 0, 1)) * grain * noise.noise(p * 14 / max(r, 0.2) + Vector((seed, 0, 0))))
    f += [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)] + [(1 + j * n + i, 1 + (j + 1) * n + i, 1 + (j + 1) * n + (i + 1) % n, 1 + j * n + (i + 1) % n) for j in range(k - 2) for i in range(n)]
    return place(S.mesh(v, f, m), **kw)
def roll(r, l, m, turns=4, core=None, **kw):
    """Tuchballen: Spirale, Achse entlang x"""
    N = 150; pts = [((r * (0.28 + 0.72 * i / N)) * math.cos(turns * 2 * pi * i / N), (r * (0.28 + 0.72 * i / N)) * math.sin(turns * 2 * pi * i / N)) for i in range(N + 1)]
    pts += [(r * math.cos(t) + 0.0, r * math.sin(t) - 0.0) for t in [0.05 * i for i in range(1, 5)]]; K = 14
    v = [(-l / 2 + l * j / K + 0.012 * noise.noise(Vector((p[0] * 6, p[1] * 6, j))) * (j in (0, K)), p[0] * (1 + 0.012 * noise.noise(Vector((p[1] * 3, j * 0.6, 1)))), p[1]) for j in range(K + 1) for p in pts]; n = len(pts)
    o = S.mesh(v, [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(K) for i in range(n - 1)], m); S.mod(o, 'SOLIDIFY', thickness=r * 0.05); return place(o, **kw)
def fold(w, d, h, m, layers=3, seed=0, **kw):
    """Gefaltetes Tuch: Bahnen, die vorn umschlagen"""
    v, f, nx, prof = [], [], 26, []; t = h / layers
    for L in range(layers):
        y0, y1 = (-d / 2, d / 2) if L % 2 == 0 else (d / 2, -d / 2); z = t * (L + 0.5); prof += [(y0 + (y1 - y0) * i / 10, z) for i in range(11)]; s = 1 if y1 > 0 else -1
        if L < layers - 1: prof += [(y1 + s * t * 0.5 * math.sin(a), z + t * 0.5 * (1 - math.cos(a))) for a in [pi * k / 8 for k in range(1, 8)]]
    for i in range(nx + 1):
        x = -w / 2 + w * i / nx
        for j, (y, z) in enumerate(prof): q = Vector((x * 2.2, y * 2.2, z * 6 + seed)); v.append((x + 0.012 * noise.noise(q), y + 0.02 * noise.noise(q * 1.3), z + 0.018 * noise.noise(q * 1.7)))
    n = len(prof); f = [(i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1) for i in range(nx) for j in range(n - 1)]
    o = S.mesh(v, f, m); S.mod(o, 'SOLIDIFY', thickness=t * 0.62, offset=0); S.mod(o, 'SUBSURF', levels=1, render_levels=1); return place(o, **kw)
def model(glb, size, loc=(0, 0, 0), rot=(0, 0, 0), axis=None, sit=True):
    ms, arm, new = S.load(glb); bpy.context.view_layer.update(); o = S.join([S.bake(x) for x in ms])
    for x in new: bpy.data.objects.remove(x, do_unlink=True)
    c = [v.co for v in o.data.vertices]; lo, hi = [min(p[a] for p in c) for a in range(3)], [max(p[a] for p in c) for a in range(3)]
    o.data.transform(Matrix.Scale(size / (max(hi[a] - lo[a] for a in range(3)) if axis is None else hi[axis] - lo[axis]), 4) @ Matrix.Translation([-(a + b) / 2 for a, b in zip(lo, hi)])); place(o, rot=rot)
    if sit: o.data.transform(Matrix.Translation((0, 0, -min(v.co.z for v in o.data.vertices))))
    return place(o, loc=loc)
def blade(glb, **kw):
    """Waffe mit den Werkstoffen der Gegenstandsbilder (Rollen am Materialnamen)"""
    o = model(glb, **kw); STEEL = dict(steel=('#aab4c0', 1, 0.3), edge=('#e6edf4', 1, 0.16), gold=('#d9a441', 1, 0.28), brass=('#d9a441', 1, 0.3), leather=('#4e2d1a', 0, 0.6), dark=('#2a2622', 0.6, 0.5), cloth=('#7a1f1f', 0, 0.8), wood=('#5a3a22', 0, 0.5), iron=('#50565e', 1, 0.45), glow=('#e8c060', 0, 0.3), gem=('#1e6ab0', 0, 0.1))
    for i, m in enumerate(o.data.materials):
        k = (m.name if m else 'steel').split('.')[0].lower(); c = next((v for n, v in STEEL.items() if n in k), None)
        if c and not (m and m.use_nodes and any(n.type == 'TEX_IMAGE' for n in m.node_tree.nodes)): o.data.materials[i] = M(c[0], c[1], c[2], 60, 0.12, 0.5)
    return o
def bottle(h, glass, label=None, cork='#a77d4e', wax=None, fat=1.0, **kw):
    r = h * 0.17 * fat; prof = [(0, 0), (r * 0.9, 0), (r, h * 0.03), (r, h * 0.52), (r * 0.92, h * 0.6), (r * 0.42, h * 0.72), (r * 0.34, h * 0.9), (r * 0.42, h * 0.91), (r * 0.42, h * 0.95), (r * 0.3, h * 0.96)]; o = [lathe(prof, glass, **kw), lathe([(0, h * 0.94), (r * 0.27, h * 0.94), (r * 0.29, h * 1.02), (0, h * 1.02)], M(cork, 0, 0.9, 90, 0.7), **kw)]
    if wax: o.append(lathe([(r * 0.36, h * 0.86), (r * 0.47, h * 0.88), (r * 0.49, h * 0.96), (r * 0.36, h * 1.035), (0, h * 1.04)], M(wax, 0, 0.3, 20, 0.25, 0.2, coat=0.6), **kw))
    if label: n, w = 20, 1.7; v = [(r * 1.012 * math.sin(a), -r * 1.012 * math.cos(a), z) for z in (h * 0.17, h * 0.45) for a in [-w / 2 + w * i / n for i in range(n + 1)]]; o.append(place(S.mesh(v, [(i, i + 1, n + 2 + i, n + 1 + i) for i in range(n)], M(label, 0, 0.8, 30, 0.35, 0.2)), **kw)); o.append(place(S.mesh([(x, y * 1.006, h * 0.31 + (z - h * 0.31) * 0.16) for x, y, z in v], [(i, i + 1, n + 2 + i, n + 1 + i) for i in range(n)], M('#5a1e18', 0, 0.8)), **kw))
    return o
def coin(m, r=0.09, **kw): return lathe([(0, 0), (r * 0.8, 0), (r * 0.94, r * 0.02), (r, r * 0.06), (r, r * 0.17), (r * 0.94, r * 0.21), (r * 0.8, r * 0.21), (r * 0.76, r * 0.15), (0, r * 0.15)], m, 32, **kw)
def coins(n, R, h, r=0.09, seed=1, at=(0, 0, 0)):
    q = random.Random(seed); o = []; g = [M('#e0a83a', 1, 0.24, 40, 0.1, 0.6), M('#c98f2a', 1, 0.3, 40, 0.1, 0.6)]
    for i in range(n):
        t = math.sqrt(i / n); a = i * 2.39996; z = h * (1 - t) ** 0.9; o.append(coin(g[i % 2], r, loc=(at[0] + R * t * math.cos(a), at[1] + R * t * math.sin(a), at[2] + max(0, z) + q.random() * 0.02), rot=(q.uniform(-0.55, 0.55) * (1 - 0.6 * t), q.uniform(-0.55, 0.55) * (1 - 0.6 * t), q.random() * 6)))
    return o
def gem(r, col, **kw): return lathe([(0, -r * 0.75), (r * 0.9, 0), (r, r * 0.1), (r * 0.62, r * 0.42), (0, r * 0.42)], M(col, 0, 0.06, 4, 0.0, 0.0, 0.25, 1.0, 0.35), 8, **kw)
def chain(pts, m, r=0.032, w=0.009):
    """Gliederkette entlang einer Punktfolge"""
    o = []; d = [Vector(p) for p in pts]; L = [0]
    for a, b in zip(d, d[1:]): L.append(L[-1] + (b - a).length)
    n = max(2, int(L[-1] / (r * 1.55)))
    for i in range(n):
        s = L[-1] * i / (n - 1); j = max(0, min(len(d) - 2, next((k for k in range(len(L) - 1) if L[k + 1] >= s), len(d) - 2))); p = d[j].lerp(d[j + 1], (s - L[j]) / max(1e-6, L[j + 1] - L[j])); t = (d[j + 1] - d[j]).normalized(); o1 = torus(r, w, m, 20, 8); o1.data.transform(Matrix.Diagonal((1.25, 0.8, 1, 1)))
        o1.data.transform(Matrix.Translation(p) @ t.to_track_quat('X', 'Z').to_matrix().to_4x4() @ Matrix.Rotation(pi / 2 * (i % 2) + 0.4, 4, 'X')); o.append(o1)
    return o
def sack(h, m, fill, seed=0, **kw):
    prof = [(0, 0), (0.62, 0.0), (0.74, 0.1), (0.8, 0.35), (0.74, 0.7), (0.62, 0.92), (0.66, 1.0), (0.76, 1.04), (0.74, 1.1), (0.6, 1.06), (0.56, 0.95)]; o = lathe([(r * h * 0.62, z * h) for r, z in prof], m, 64)
    for v in o.data.vertices: q = v.co * (5 / h) + Vector((seed, 0, 0)); k = 1 + 0.10 * noise.noise(q * 0.7) + 0.05 * noise.noise(Vector((math.atan2(v.co.y, v.co.x) * 5, v.co.z * 2 / h, seed))); v.co.x *= k; v.co.y *= k; v.co.z *= 1 + 0.03 * noise.noise(q)
    S.mod(o, 'SUBSURF', levels=1, render_levels=1); place(o, **kw); a = heap(0.36 * h, 0.2 * h, fill, seed, 0.03 * h); a.data.transform(Matrix.Translation((0, 0, 0.93 * h))); return [o, place(a, **kw)]
def plank(l, w, h, m, **kw): return box(l, w, h, m, 0.012, **kw)
def crate(w, d, h, m, iron=None, lid=False):
    """Offene Kiste aus Brettern"""
    o = [plank(w, 0.03, h / 3 * 0.96, m, loc=(0, s * d / 2, h / 6 + h / 3 * i)) for s in (-1, 1) for i in range(3)] + [plank(0.03, d, h / 3 * 0.96, m, loc=(s * w / 2, 0, h / 6 + h / 3 * i)) for s in (-1, 1) for i in range(3)] + [plank(w, d, 0.03, m, loc=(0, 0, 0.015))]
    o += [box(0.07, 0.07, h * 1.03, M('#3c2817', 0, 0.7, 26, 0.6), 0.012, loc=(a * w / 2, b * d / 2, h * 0.515)) for a in (-1, 1) for b in (-1, 1)]
    return o
def scroll(l, r, m, **kw): return roll(r, l, m, 3, **kw)
def wax(r, col, **kw):
    o = [lump(r, M(col, 0, 0.28, 12, 0.2, 0.25, coat=0.7), 0.16, 1.7, 3, 4, flat=0.26), torus(r * 0.62, r * 0.05, M(col, 0, 0.25, 12, 0.2, 0.4, coat=0.7), loc=(0, 0, r * 0.24))]
    return [place(x, **kw) for x in o]
