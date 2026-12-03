# Patch 4.9.5 – Schmuck und Gesichts-Zubehör für die Meshy-Körper: Brille, Augenklappe, Ohrring (links) und Ohrringe (beide).
#
#   blender --background --python tools/blender/hero495/acc495.py
#
# Alles wird je Geschlecht direkt aus den Merkmalen (body_<sex>_marks.json) und Strahltests gegen die Haut gebaut – keine Meshy-Credits:
#   Brille:      zwei runde Drahtfassungen 11 mm vor der Hornhaut, Steg über dem Nasenrücken, Bügel innen an der Kopfseite (Strahl von der
#                Kopfmitte nach außen trifft die Schläfe, nie die Ohrmuschel) bis hinter die Ohrwurzel. Ohne Glas (kein durchsichtiges Programm).
#   Augenklappe: gewölbter Lederfleck über dem linken Auge (−X), Riemen über dem linken Ohr, um den Hinterkopf und quer über die Stirn
#                ÜBER der rechten Braue zurück (nie über das freie Auge).
#   Ohrring:     Goldreif durch das linke Ohrläppchen (gesucht per Strahl: wo die Ohrmuschel außen über der Kopfhaut steht).
# Gewichte und die 18 Keys wie bei Hüten (wear495.skin_and_keys, starr am Kopf), Karten: ein gemeinsamer 256er-Atlas (Gold, Eisen, Leder),
# qa_tmp/c495/wear/acc/acc_{col,nrm,orm}.png → scripts/hero495-pack.mjs → wear/acc_*.webp. Ausgabe wear/acc_<teil>_<sex>.glb.
import bpy, bmesh, os, sys, json, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

_src = open(r'C:/Users/asuns/Downloads/Stormnights/sturmkrone/tools/blender/hero495/wear495.py', encoding='utf8').read()
exec(_src[:_src.index("if __name__ == '__main__' or True:")])

ACC = os.path.join(TMP, 'acc')
os.makedirs(ACC, exist_ok=True)
AT = 256
# Atlas-Felder (u0, v0, u1, v1) in UV (v nach oben)
CELLS = {'gold': (0.0, 0.5, 0.5, 1.0), 'eisen': (0.5, 0.5, 1.0, 1.0), 'leder': (0.0, 0.0, 0.5, 0.5), 'riemen': (0.5, 0.0, 1.0, 0.5)}


def atlas():
    rng = np.random.default_rng(4951)
    n = AT; h = n // 2
    col = np.zeros((n, n, 3), np.float32); rough = np.zeros((n, n), np.float32); metal = np.zeros((n, n), np.float32)
    bump = np.zeros((n, n), np.float32)
    def noise(s, k):
        a = rng.normal(0, 1, (s // k + 2, s // k + 2)).astype(np.float32)
        return np.kron(a, np.ones((k, k), np.float32))[:s, :s]
    # Reihen im Bild laufen von oben: obere Hälfte = v 0,5 … 1
    top, bot = slice(0, h), slice(h, n)
    left, right = slice(0, h), slice(h, n)
    g = noise(h, 8) * 0.04
    col[top, left] = np.array([0.80, 0.60, 0.24]) * (1 + g[..., None]); rough[top, left] = 0.32 + g; metal[top, left] = 1.0
    e = noise(h, 6) * 0.06
    col[top, right] = np.array([0.20, 0.19, 0.18]) * (1 + e[..., None]); rough[top, right] = 0.45 + e; metal[top, right] = 1.0
    l1 = noise(h, 3) * 0.10 + noise(h, 12) * 0.08
    col[bot, left] = np.array([0.16, 0.10, 0.065]) * (1 + l1[..., None]); rough[bot, left] = 0.62 + l1 * 0.3; bump[bot, left] = noise(h, 2) * 0.5
    l2 = noise(h, 3) * 0.10
    col[bot, right] = np.array([0.20, 0.13, 0.08]) * (1 + l2[..., None]); rough[bot, right] = 0.66 + l2 * 0.3; bump[bot, right] = noise(h, 2) * 0.4
    # Steppnaht am Riemenrand (Mitte der Zelle = Bandmitte, Ränder oben und unten)
    for r in (h + 6, n - 7):
        col[r, h::4] *= 1.6
    gy, gx = np.gradient(bump)
    nrm = np.dstack([0.5 - gx * 0.5, 0.5 + gy * 0.5, np.ones_like(gx)])
    nrm[..., :2] = np.clip(nrm[..., :2], 0, 1)
    orm = np.dstack([np.ones_like(rough), np.clip(rough, 0.2, 1), metal])
    a1 = np.ones((n, n, 1), np.float32)
    save_map(np.dstack([np.clip(col, 0, 1), a1])[::-1], os.path.join(ACC, 'acc_col.png'))
    save_map(np.dstack([nrm, a1])[::-1], os.path.join(ACC, 'acc_nrm.png'))
    save_map(np.dstack([orm, a1])[::-1], os.path.join(ACC, 'acc_orm.png'))


def cell_uv(cell, s, t):
    u0, v0, u1, v1 = CELLS[cell]
    pad = 0.03
    return (u0 + pad + (u1 - u0 - 2 * pad) * (s % 1.0), v0 + pad + (v1 - v0 - 2 * pad) * np.clip(t, 0, 1))


class Builder:
    def __init__(self):
        self.V = []; self.F = []; self.UV = []   # UV je Ecke (Fläche)

    def tube(self, pts, r, cell, closed=False, seg=8):
        pts = [np.array(p, float) for p in pts]
        n = len(pts)
        base = len(self.V)
        L = np.concatenate([[0], np.cumsum([np.linalg.norm(pts[i + 1] - pts[i]) for i in range(n - 1)])])
        L = L / max(L[-1], 1e-6) * max(1.0, L[-1] / 0.02)
        prev_side = None
        rings = []
        for i in range(n):
            a = pts[(i - 1) % n] if (closed or i > 0) else pts[i]
            b = pts[(i + 1) % n] if (closed or i < n - 1) else pts[i]
            t = b - a; t /= max(np.linalg.norm(t), 1e-9)
            up = np.array([0, 0, 1.0]) if abs(t[2]) < 0.9 else np.array([1.0, 0, 0])
            side = np.cross(t, up); side /= np.linalg.norm(side)
            if prev_side is not None and np.dot(side, prev_side) < 0:
                side = -side
            prev_side = side
            nrm = np.cross(side, t)
            ring = []
            for k in range(seg):
                ang = 2 * math.pi * k / seg
                ring.append(len(self.V))
                self.V.append(pts[i] + r * (math.cos(ang) * side + math.sin(ang) * nrm))
            rings.append(ring)
        segs = n if closed else n - 1
        for i in range(segs):
            r0, r1 = rings[i], rings[(i + 1) % n]
            for k in range(seg):
                k1 = (k + 1) % seg
                self.F.append([r0[k], r0[k1], r1[k1], r1[k]])
                s0 = L[i]; s1 = L[(i + 1) % n] if (i + 1) < n else L[-1] + 0.05
                self.UV.append([cell_uv(cell, s0, k / seg), cell_uv(cell, s0, (k + 1) / seg), cell_uv(cell, s1, (k + 1) / seg), cell_uv(cell, s1, k / seg)])
        if not closed:
            for ring, rev in ((rings[0], True), (rings[-1], False)):
                c = len(self.V); self.V.append(np.mean([self.V[j] for j in ring], 0))
                for k in range(seg):
                    k1 = (k + 1) % seg
                    f = [ring[k], ring[k1], c] if not rev else [ring[k1], ring[k], c]
                    self.F.append(f); self.UV.append([cell_uv(cell, 0.2, 0.2)] * 3)

    def grid(self, P, cell, quads):
        """Fläche aus Punktfeld P (Liste von Zeilen) mit fortlaufendem UV."""
        R_, C_ = len(P), len(P[0])
        base = len(self.V)
        for row in P:
            for p in row:
                self.V.append(np.array(p, float))
        for i in range(R_ - 1):
            for j in range(C_ - 1 if not quads.get('wrap') else C_):
                j1 = (j + 1) % C_
                a, b, c, d = base + i * C_ + j, base + i * C_ + j1, base + (i + 1) * C_ + j1, base + (i + 1) * C_ + j
                self.F.append([a, b, c, d] if not quads.get('flip') else [d, c, b, a])
                uv = lambda ii, jj: cell_uv(cell, jj / max(C_ - 1, 1) * quads.get('us', 1), ii / max(R_ - 1, 1))
                q = [uv(i, j), uv(i, j + 1), uv(i + 1, j + 1), uv(i + 1, j)]
                self.UV.append(q if not quads.get('flip') else q[::-1])

    def mesh(self, name):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in self.V], [], self.F)
        me.update()
        uvl = me.uv_layers.new(name='UVMap')
        flat = []
        for f, uvs in zip(self.F, self.UV):
            flat.extend(uvs)
        # from_pydata legt Ecken in Flächen-Reihenfolge an
        uvl.data.foreach_set('uv', np.array(flat, np.float32).ravel())
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free(); me.update()
        for p in me.polygons:
            p.use_smooth = True
        ob = bpy.data.objects.new(name, me)
        scene().collection.objects.link(ob)
        return ob


def bvh_of(g):
    sk = bpy.data.objects[f'SK_Body_{g}_skin']
    dg = bpy.context.evaluated_depsgraph_get()
    return BVHTree.FromObject(sk, dg)


def ray(bvh, o, d):
    loc, nor, _, _ = bvh.ray_cast(Vector(o), Vector(d).normalized(), 1.0)
    return (np.array(loc), np.array(nor)) if loc is not None else (None, None)


def glasses(g, bvh, mk):
    b = Builder()
    rr = 0.0165 if g == 'male' else 0.0155
    eyes = [mk['eyeL'], mk['eyeR']]
    centers = []
    for e in eyes:
        hit, _ = ray(bvh, (e[0], 0.4, e[2]), (0, -1, 0))
        centers.append(np.array([e[0], hit[1] + 0.011, e[2] + 0.001]))
    for c in centers:
        pts = [c + rr * np.array([math.cos(a), 0, math.sin(a)]) for a in np.linspace(0, 2 * math.pi, 28, endpoint=False)]
        b.tube(pts, 0.0011, 'eisen', closed=True, seg=6)
    cL, cR = centers  # L = −X
    hb, _ = ray(bvh, (0, 0.4, cL[2] + 0.004), (0, -1, 0))
    by = max(hb[1] + 0.003, cL[1] - 0.004)
    p0 = cL + np.array([rr, 0, 0.003]); p2 = cR + np.array([-rr, 0, 0.003])
    p1 = np.array([0, by, cL[2] + 0.007])
    bridge = [(1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2 for t in np.linspace(0, 1, 10)]
    b.tube(bridge, 0.0010, 'eisen', seg=6)
    ear_y = (mk['earL'][1] + mk['earR'][1]) / 2; ear_z = (mk['earL'][2] + mk['earR'][2]) / 2
    for sgn, c in ((-1, cL), (1, cR)):
        hinge = c + np.array([sgn * rr, 0, 0.004])
        path = [hinge]
        zt = ear_z + 0.012
        for t in np.linspace(0.08, 1.0, 14):
            y = hinge[1] + (ear_y - 0.010 - hinge[1]) * t
            z = hinge[2] + (zt - hinge[2]) * min(1.0, t * 1.6)
            hit, _ = ray(bvh, (0, y, z), (sgn, 0, 0))
            x = (hit[0] + sgn * 0.0022) if hit is not None else path[-1][0]
            x = sgn * max(abs(x), abs(hinge[0]) * (1 - t) + 0.0)  # nie nach innen hinter die Fassung
            path.append(np.array([x, y, z]))
        # Haken hinter der Ohrwurzel
        for dz, dy in ((-0.006, -0.006), (-0.013, -0.009)):
            q = path[-1] + np.array([0, dy, dz])
            hit, _ = ray(bvh, (0, q[1], q[2]), (sgn, 0, 0))
            if hit is not None:
                q[0] = hit[0] + sgn * 0.0022
            path.append(q)
        b.tube(path, 0.0009, 'eisen', seg=6)
    return b.mesh(f'acc_brille_{g}')


def eyepatch(g, bvh, mk):
    b = Builder()
    e = mk['eyeL']                      # linkes Auge = −X
    ax, az = (0.024, 0.019) if g == 'male' else (0.022, 0.018)
    rings, segs = 6, 28
    front = []; back = []
    rim_y = []
    for k in range(segs):
        a = 2 * math.pi * k / segs
        x = e[0] + ax * math.cos(a) * (1.06 if math.cos(a) < 0 else 1.0); z = e[2] + 0.001 + az * math.sin(a)
        hit, _ = ray(bvh, (x, 0.4, z), (0, -1, 0))
        rim_y.append(hit[1])
    plane = float(np.mean(rim_y))
    for i in range(rings + 1):
        rho = i / rings
        rowf = []; rowb = []
        for k in range(segs):
            a = 2 * math.pi * k / segs
            x = e[0] + ax * rho * math.cos(a) * (1.06 if math.cos(a) < 0 else 1.0); z = e[2] + 0.001 + az * rho * math.sin(a)
            hit, _ = ray(bvh, (x, 0.4, z), (0, -1, 0))
            dome = plane + 0.0065 * (1 - rho * rho)
            y = max(hit[1] + 0.0028, dome)
            rowf.append((x, y, z)); rowb.append((x, y - 0.0016, z))
        front.append(rowf); back.append(rowb)
    # Mitte als enger Ring (Gitter von innen nach außen), Vorderseite nach außen, Rückseite gespiegelt, Rand als Streifen
    b.grid(front, 'leder', {'wrap': True, 'flip': True})
    b.grid(back, 'leder', {'wrap': True})
    b.grid([front[-1], back[-1]], 'leder', {'wrap': True, 'flip': True})
    # Riemen
    C, Rk = mk['skull']
    ear_z = mk['earL'][2]
    th_out = math.atan2(e[0] - ax * 1.06, plane - C[1])
    th_in = math.atan2(e[0] + ax * 0.55, plane - C[1]) - 2 * math.pi
    brow = mk['brow']
    keys = [(th_out, e[2] + 0.009), (-math.radians(100), ear_z + 0.036), (-math.pi, ear_z + 0.03),
            (-math.radians(265), ear_z + 0.042), (-math.radians(330), brow + 0.024), (th_in, e[2] + 0.017)]
    ths = np.linspace(th_out, th_in, 80)
    kz = np.interp(-ths, [-k[0] for k in keys], [k[1] for k in keys])
    mid = []; nrm = []
    for th, z in zip(ths, kz):
        d = np.array([math.sin(th), math.cos(th), 0.0])
        hit, nr = ray(bvh, (C[0], C[1], z), d)
        if hit is None:
            continue
        mid.append(hit + d * 0.0018); nrm.append(d)
    mid = np.array(mid); nrm = np.array(nrm)
    w = 0.0085 if g == 'male' else 0.008
    rows = []
    for off, lift in ((-w / 2, 0.0), (w / 2, 0.0)):
        rows.append([tuple(p + np.array([0, 0, off])) for p in mid])
    outer = [[tuple(np.array(p) + n * 0.0) for p, n in zip(r, nrm)] for r in rows]
    inner = [[tuple(np.array(p) - n * 0.0012) for p, n in zip(r, nrm)] for r in rows]
    b.grid(outer, 'riemen', {'us': 6})
    b.grid(inner, 'riemen', {'us': 6, 'flip': True})
    b.grid([outer[0], inner[0]], 'riemen', {'us': 6, 'flip': True})
    b.grid([outer[1], inner[1]], 'riemen', {'us': 6})
    return b.mesh(f'acc_augenklappe_{g}')


def lobe(bvh, mk, side):
    ear = mk['earL'] if side < 0 else mk['earR']
    best = None
    for z in np.linspace(ear[2] - 0.034, ear[2] - 0.012, 23):
        for y in np.linspace(ear[1] - 0.006, ear[1] + 0.016, 12):
            ho, _ = ray(bvh, (side * 0.3, y, z), (-side, 0, 0))
            hi, _ = ray(bvh, (0, y, z), (side, 0, 0))
            if ho is None or hi is None:
                continue
            if abs(ho[0]) - abs(hi[0]) > 0.004:
                best = (ho, y, z)
                break
        if best:
            break
    return best


def earring(g, bvh, mk, sides):
    b = Builder()
    R_ = 0.0085 if g == 'male' else 0.0075
    for side in sides:
        lb = lobe(bvh, mk, side)
        if lb is None:
            print('KEIN OHRLÄPPCHEN', g, side); continue
        ho, y, z = lb
        c = np.array([ho[0] - side * 0.0028, y, z + 0.004 - R_])
        pts = [c + R_ * np.array([0, math.cos(a), math.sin(a)]) for a in np.linspace(0, 2 * math.pi, 24, endpoint=False)]
        b.tube(pts, 0.0011, 'gold', closed=True, seg=8)
    return b.mesh(f'acc_ohrring{"e" if len(sides) > 1 else ""}_{g}')


atlas()
REC_HEAD = {'kind': 'head'}
out = {}
for g in SEXES:
    B = base(g)
    bvh = bvh_of(g)
    mk = B.mk
    for ob in (glasses(g, bvh, mk), eyepatch(g, bvh, mk), earring(g, bvh, mk, (-1,)), earring(g, bvh, mk, (-1, 1))):
        info = skin_and_keys(ob, g, REC_HEAD)
        stem = ob.name.rsplit('_', 1)[0]
        size = export_skinned(ob, g, os.path.join(DEST, f'{stem}_{g}.glb'))
        json.dump({'tris': len(ob.data.polygons)}, open(os.path.join(DEST, f'{stem}_{g}.json'), 'w'))
        out[ob.name] = {'tris': len(ob.data.polygons), 'glb': size}
        print('ZUBEHÖR', ob.name, out[ob.name])
print('OK')
