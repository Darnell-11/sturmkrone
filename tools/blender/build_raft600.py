# Floß der Schiffbrüchigen 6.0 (Blender 5.3, headless):
#   blender --background --factory-startup --python tools/blender/build_raft600.py -- [--bild] [--schnell]
# Danach: node tools/events600/pack.mjs → public/assets/world/events600/floss.glb + Karten.
# Aus Wrackteilen gezimmert: gebrochene Rundhölzer, Decksplanken, ein Stück Gräting, Taulaschungen, Notmast mit Rah, zerfetztes Segel, roter Fetzen als Signal.
# Oberflächen: CC0-Karten von Poly Haven (tools/blender/textures/ship_pbr, LICENSES.md), auf EIN Kartenblatt gebacken (Farbe, Relief, AO/Rauheit).
# Alle Maße hier in Spielachsen (x links, y oben, z Bug, m; Wasserlinie y = 0, Deck y ≈ 0,27), umgerechnet erst beim Anlegen des Netzes.
import sys, os, math, random, time
import bpy, numpy as np
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__)); TEX = os.path.join(HERE, 'textures', 'ship_pbr'); OUT = os.path.abspath(os.path.join(HERE, '../../qa_tmp/600_aaa_masterwork/c2/raft')); os.makedirs(OUT, exist_ok=True)
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SIZE = 512 if '--schnell' in args else 1024
R = random.Random(77)
HOLZ, TEER, TAU, TUCH, ROT = range(5)
# Bretter im Plankenbild (Anteile der Breite), Maserung läuft in v
STREIFEN = [(0.068, 0.158), (0.178, 0.272), (0.29, 0.385), (0.403, 0.498), (0.514, 0.61), (0.626, 0.722), (0.739, 0.835), (0.852, 0.945)]


class Netz:
    def __init__(s): s.v = []; s.f = []; s.uv = []; s.m = []; s.t = []; s.ton = 1.0
    def punkt(s, p): s.v.append((p[0], p[1], p[2])); return len(s.v) - 1
    def flaeche(s, ix, uv, mat): s.f.append(ix); s.uv.append(uv); s.m.append(mat); s.t.append(s.ton)


def rahmen(d):
    d = d.normalized(); a = Vector((0, 1, 0)) if abs(d.y) < 0.92 else Vector((1, 0, 0)); u = a.cross(d).normalized(); return d, u, d.cross(u)


def balken(n, A, B, w, h, mat=HOLZ, seg=6, bruch=(0.0, 0.0), biege=0.0, dreh=0.0):
    """Brett: Querschnitt mit gebrochenen Kanten, Enden gesägt oder zersplittert"""
    n.ton = R.uniform(.62, 1.28); A = Vector(A); B = Vector(B); d, u, o = rahmen(B - A); L = (B - A).length; c, s = math.cos(dreh), math.sin(dreh); u, o = u * c + o * s, o * c - u * s
    f = min(w, h) * 0.16; X = [-w / 2, -w / 2 + f, -w / 6, w / 6, w / 2 - f, w / 2]
    prof = [(X[0], -h / 2 + f), (X[0], h / 2 - f), (X[1], h / 2), (X[2], h / 2), (X[3], h / 2), (X[4], h / 2), (X[5], h / 2 - f), (X[5], -h / 2 + f), (X[4], -h / 2), (X[3], -h / 2), (X[2], -h / 2), (X[1], -h / 2)]
    zack = {e: {round(x, 4): R.random() for x in X} for e in (0, 1)}
    a0, a1 = STREIFEN[R.randrange(8)]; v0 = R.random(); ringe = []
    for k in range(seg + 1):
        t = k / seg; r = []
        for (x, y) in prof:
            q = 0.0
            if k == 0: q = bruch[0] * zack[0][round(x, 4)]
            if k == seg: q = -bruch[1] * zack[1][round(x, 4)]
            j = 0.0 if k in (0, seg) else (R.random() - 0.5) * h * 0.09
            r.append(n.punkt(A + d * (t * L + q) + u * (x + j) + o * (y + j + biege * 4 * t * (1 - t))))
        ringe.append(r)
    P = len(prof); per = [0.0]
    for i in range(P): a = prof[i]; b = prof[(i + 1) % P]; per.append(per[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    def U(p):                          # um den Querschnitt gefaltet, damit nie über die Fuge des Bildes gelesen wird
        q = (p / 0.26 + 0.1) % 2; q = 2 - q if q > 1 else q; return a0 + (a1 - a0) * (0.04 + 0.92 * q)
    for k in range(seg):
        for i in range(P):
            i2 = (i + 1) % P; t0 = v0 + k / seg * L / 2.1; t1 = v0 + (k + 1) / seg * L / 2.1
            n.flaeche((ringe[k][i], ringe[k][i2], ringe[k + 1][i2], ringe[k + 1][i]), ((U(per[i]), t0), (U(per[i + 1]), t0), (U(per[i + 1]), t1), (U(per[i]), t1)), mat)
    for e, r in ((0, ringe[0]), (1, ringe[-1])):       # Stirnholz: vier Streifen quer
        for a, b, c2, d2 in ((1, 0, 11, 2), (2, 11, 10, 3), (3, 10, 9, 4), (4, 9, 8, 5), (5, 8, 7, 6)):
            q = (r[a], r[b], r[c2], r[d2]); uv = ((a0, v0), (a0, v0 + 0.02), (a0 + 0.03, v0 + 0.02), (a0 + 0.03, v0)); n.flaeche(q if e else q[::-1], uv, mat)


def rundholz(n, A, B, r0, r1, mat=HOLZ, seg=9, s=12, bruch=(0.0, 0.0), biege=0.0, seed=0):
    A = Vector(A); B = Vector(B); d, u, o = rahmen(B - A); L = (B - A).length; q = random.Random(seed + 5); n.ton = q.uniform(.7, 1.15); ph = [q.random() * 6.28 for _ in range(4)]
    za = [[q.random() ** 1.5 for _ in range(s)] for _ in (0, 1)]; a0, a1 = STREIFEN[q.randrange(8)]; v0 = q.random(); ringe = []
    def form(a, t): return 1 + 0.035 * math.sin(3 * a + ph[0] + t * 2) + 0.03 * math.sin(5 * a + ph[1] - t * 5) + 0.03 * math.sin(a + ph[2] + t * 9)
    for k in range(seg + 1):
        t = k / seg; rr = r0 + (r1 - r0) * t; ring = []
        if k == 0 and not bruch[0] or k == seg and not bruch[1]: rr *= 0.94
        for i in range(s):
            a = i / s * 2 * math.pi; x = 0.0
            if k == 0: x = bruch[0] * za[0][i]
            if k == seg: x = -bruch[1] * za[1][i]
            g = rr * form(a, t); ring.append(n.punkt(A + d * (t * L + x) + u * (math.cos(a) * g) + o * (math.sin(a) * g + biege * 4 * t * (1 - t))))
        ringe.append(ring)
    um = 2 * math.pi * (r0 + r1) / 2; falt = max(1, round(um / 0.22 / 2)) * 2
    def U(i): q2 = (i / s * falt) % 2; q2 = 2 - q2 if q2 > 1 else q2; return a0 + (a1 - a0) * (0.04 + 0.92 * q2)
    for k in range(seg):
        for i in range(s):
            i2 = (i + 1) % s; t0 = v0 + k / seg * L / 2.1; t1 = v0 + (k + 1) / seg * L / 2.1
            n.flaeche((ringe[k][i], ringe[k][i2], ringe[k + 1][i2], ringe[k + 1][i]), ((U(i), t0), (U(i + 1), t0), (U(i + 1), t1), (U(i), t1)), mat)
    for e, ring in ((0, ringe[0]), (1, ringe[-1])):
        rr = r1 if e else r0; mm = n.punkt((B if e else A) + d * ((-1 if e else 1) * (bruch[e] * 0.35 - (0.012 if not bruch[e] else 0))))
        for i in range(s):
            i2 = (i + 1) % s; tri = (mm, ring[i2], ring[i]) if not e else (mm, ring[i], ring[i2])
            c = lambda j: (a0 + (a1 - a0) * (0.5 + 0.45 * math.cos(j / s * 6.283)), v0 + 0.06 * math.sin(j / s * 6.283))
            p = ((a0 + a1) / 2, v0); n.flaeche(tri, (p, c(i2), c(i)) if not e else (p, c(i), c(i2)), mat)


def tau(n, P, r=0.016, s=6, zu=False, mat=TAU):
    """Tau entlang einer Punktfolge; die Schlagung macht das Relief der Karte"""
    n.ton = R.uniform(.8, 1.15); P = [Vector(p) for p in P]; N = len(P); ringe = []; lauf = 0.0; laufs = []
    for k, p in enumerate(P):
        a = P[(k - 1) % N] if zu or k else p; b = P[(k + 1) % N] if zu or k < N - 1 else p; d, u, o = rahmen(b - a)
        if k: lauf += (p - P[k - 1]).length
        laufs.append(lauf); ringe.append([n.punkt(p + u * (math.cos(i / s * 6.2832) * r) + o * (math.sin(i / s * 6.2832) * r)) for i in range(s)])
    if zu: ringe.append(ringe[0]); laufs.append(lauf + (P[0] - P[-1]).length)
    for k in range(len(ringe) - 1):
        for i in range(s):
            i2 = (i + 1) % s; n.flaeche((ringe[k][i], ringe[k][i2], ringe[k + 1][i2], ringe[k + 1][i]), ((i / s, laufs[k] * 9), ((i + 1) / s, laufs[k] * 9), ((i + 1) / s, laufs[k + 1] * 9), (i / s, laufs[k + 1] * 9)), mat)


def lasche(n, x, z, ry, rx, y0, runden=3):
    """Laschung um ein Rundholz (Achse z) samt Planke darüber: `runden` Törns nebeneinander, leicht versetzt"""
    for k in range(runden):
        zz = z + (k - (runden - 1) / 2) * 0.034; m = 11; t = R.random() * 0.4
        tau(n, [(x + math.cos(i / m * 6.2832 + t) * rx, y0 + math.sin(i / m * 6.2832 + t) * ry * (1.0 + 0.02 * math.sin(i * 2.1 + k)), zz + 0.014 * math.sin(i / m * 6.28 + k)) for i in range(m)], 0.0155, 5, True)


def seil(A, B, durch, k=9): A = Vector(A); B = Vector(B); return [A + (B - A) * (i / k) + Vector((0, -durch * 4 * (i / k) * (1 - i / k), 0)) for i in range(k + 1)]


def tuch(n, ecke, mat, nu=16, nv=14, zerr=0.5, bauch=0.2, skala=1.15, loecher=(), seed=3):
    """Tuch zwischen vier Ecken (oben links, oben rechts, unten rechts, unten links): Bauch, Falten, ausgefranste Unterkante, Löcher"""
    n.ton = 1.0; q = random.Random(seed); E = [Vector(e) for e in ecke]; nrm = (E[1] - E[0]).cross(E[3] - E[0]).normalized(); G = []
    ende = [1 - zerr * (0.1 + 0.42 * (0.5 + 0.5 * math.sin(i / nu * 9.0 + seed)) + 0.3 * (0.5 + 0.5 * math.sin(i / nu * 23.0 + seed * 2)) ** 2 + 0.16 * q.random() ** 2) for i in range(nu + 1)]
    for j in range(nv + 1):
        z = []
        for i in range(nu + 1):
            a = i / nu; b = j / nv * ende[i]; p = (E[0] * (1 - a) + E[1] * a) * (1 - b) + (E[3] * (1 - a) + E[2] * a) * b
            p = p + nrm * (bauch * math.sin(math.pi * min(1, a * 1.02)) * math.sin(math.pi * min(0.8, b * 0.85)) + 0.035 * math.sin(a * 17 + b * 5) * (0.35 + b) + 0.02 * math.sin(a * 31 - b * 9) * b)
            p = p + Vector((0, -0.045 * abs(math.sin(a * math.pi * 5)) * (1 - b), 0)); z.append((n.punkt(p), a, b))
        G.append(z)
    W = (E[1] - E[0]).length; H = (E[3] - E[0]).length
    for j in range(nv):
        for i in range(nu):
            q4 = [G[j][i], G[j][i + 1], G[j + 1][i + 1], G[j + 1][i]]; a = sum(x[1] for x in q4) / 4; b = sum(x[2] for x in q4) / 4
            if any((a - l[0]) ** 2 / l[2] ** 2 + (b - l[1]) ** 2 / l[3] ** 2 < 1 for l in loecher): continue
            n.flaeche(tuple(x[0] for x in q4), tuple((x[1] * W * skala, -x[2] * H * skala) for x in q4), mat)


def bauen():
    n = Netz(); T = Netz()
    # Rundhölzer längs (Stücke von Rahen und Masten): ungleich lang, eines mit glattem Schnitt
    st = [(-1.52, -2.05, 1.85, .185, .2, (.0, .34)), (-1.05, -2.35, 2.2, .205, .19, (.28, .0)), (-0.55, -1.95, 2.45, .175, .16, (.0, .3)), (-0.06, -2.5, 1.95, .21, .2, (.2, .26)), (0.46, -2.1, 2.35, .19, .18, (.36, .0)), (0.97, -2.3, 2.05, .17, .19, (.0, .3)), (1.47, -1.85, 2.3, .2, .175, (.24, .16))]
    for i, (x, z0, z1, r0, r1, br) in enumerate(st):
        rundholz(n, (x + (i % 3 - 1) * .03, .035 - r0 * .12, z0), (x - (i % 2) * .05, .035 - r1 * .1, z1), r0, r1, TEER if i in (1, 5) else HOLZ, 9, 12, br, 0.02, i)
    # Decksplanken quer: ungleich lang, mit Lücken, manche gebrochen
    z = -1.72; k = 0
    while z < 1.75:
        w = R.uniform(.19, .27)
        if k in (4, 11): z += w * 0.9; k += 1; continue
        a = -1.62 - R.random() * .22; b = 1.6 + R.random() * .26
        if k in (2, 9): a = -.35
        if k == 6: b = .72
        s = R.uniform(-.035, .035); y = .238 + R.uniform(-.008, .012)
        balken(n, (a, y + R.uniform(-.01, .01), z - s), (b, y + R.uniform(-.01, .01), z + s), w, .05, HOLZ if k % 3 else TEER, 7, (.3 if R.random() < .35 else .03, .28 if R.random() < .4 else .03), R.uniform(-.006, .012), R.uniform(-.03, .03)); z += w + R.uniform(.012, .05); k += 1
    # ein Stück Gräting (Lukendeckel) auf dem Heck
    for i in range(7): balken(n, (.18, .292, -1.62 + i * .135), (1.36, .3, -1.66 + i * .135), .055, .036, TEER, 1, (.02, .02))
    for i in range(8): balken(n, (.24 + i * .152, .318, -1.72), (.25 + i * .152, .32, -.72), .055, .03, TEER, 1, (.02, .05 if i % 3 else .16))
    # zwei Leisten längs halten alles zusammen, Laschungen an den Kreuzungen
    balken(n, (-1.42, .285, -1.8), (-1.36, .287, 1.85), .11, .05, HOLZ, 8, (.1, .22)); balken(n, (1.44, .285, -1.7), (1.5, .287, 1.8), .1, .05, HOLZ, 8, (.02, .3))
    for x, r in ((-1.5, .21), (1.47, .21)):
        for zz in (-1.35, -.45, .5, 1.35): lasche(n, x + R.uniform(-.02, .02), zz + R.uniform(-.06, .06), r + .035, r + .035, .075)
    for x in (-.55, .46): lasche(n, x, 1.9, .205, .2, .02, 4)
    for x in (-1.05, -.06, .97): lasche(n, x, -1.95, .215, .21, .02, 3)
    tau(n, [(-1.6 + i * .2, .2 + .055 * math.cos(i * 2.6), 1.9 + .03 * math.sin(i * 1.7)) for i in range(17)], .018, 5)
    # Tauring und loses Ende auf dem Vordeck
    for q in range(4): tau(n, [(1.02 + math.cos(i / 14 * 6.283) * (.17 - q * .012), .285 + q * .028, 1.62 + math.sin(i / 14 * 6.283) * (.165 - q * .01)) for i in range(14)], .017, 5, True)
    tau(n, [(1.19, .29, 1.6), (1.3, .285, 1.42), (1.22, .283, 1.2), (1.36, .282, 1.06), (1.6, .24, .98), (1.7, .02, .95), (1.72, -.3, .97)], .016, 5)
    # Notmast (gebrochene Spiere) mit Rah, Wantentaue, Wuling am Fuß
    fuss, spitze = (.52, .1, .55), (.6, 3.02, .42); rundholz(n, fuss, spitze, .068, .046, HOLZ, 9, 9, (0, .16), .015, 21)
    rundholz(n, (-.42, 2.36, .3), (1.42, 2.66, .74), .036, .026, HOLZ, 6, 7, (0, .1), -.02, 22)
    for q in range(4): tau(n, [(.585 + math.cos(i / 9 * 6.283) * .072, 2.47 + q * .026 + .018 * math.sin(i / 9 * 6.283 + q), .435 + math.sin(i / 9 * 6.283) * .072) for i in range(9)], .013, 5, True)
    for q in range(5): tau(n, [(.525 + math.cos(i / 10 * 6.283) * .09, .3 + q * .03, .545 + math.sin(i / 10 * 6.283) * .09) for i in range(10)], .015, 5, True)
    for B in ((1.5, .3, -1.5), (-1.45, .3, -1.35), (-1.42, .3, 1.75), (1.46, .3, 1.7)): tau(n, seil((.592, 2.82, .428), B, .05), .011, 5)
    for i in range(7): a = i / 6; tau(n, [(-.38 + 1.76 * a + math.cos(j / 7 * 6.283) * .004, 2.365 + .29 * a + math.sin(j / 7 * 6.283) * .05, .31 + .42 * a + math.cos(j / 7 * 6.283) * .05) for j in range(7)], .008, 4, True)
    # Segelfetzen an der Rah, roter Fetzen (Hemd) als Signal an der Mastspitze
    tuch(T, ((-.36, 2.34, .335), (1.38, 2.62, .755), (1.3, 1.12, 1.0), (-.34, 1.0, .62)), TUCH, 32, 16, .55, .3, 1.1, ((.66, .5, .07, .1), (.25, .72, .06, .13), (.83, .22, .035, .05)), 4)
    tuch(T, ((.61, 2.99, .43), (.615, 2.62, .44), (1.16, 2.58, .6), (1.18, 2.9, .57)), ROT, 12, 12, .5, .06, 2.0, (), 9)
    return n, T


def objekt(n, name, mats):
    me = bpy.data.meshes.new(name); me.from_pydata([(p[0], -p[2], p[1]) for p in n.v], [], [tuple(f) for f in n.f]); me.update()
    uv = me.uv_layers.new(name='quelle'); i = 0
    for u in n.uv:
        for a in u: uv.data[i].uv = a; i += 1
    for p, m in zip(me.polygons, n.m): p.material_index = m; p.use_smooth = m >= TAU or len(p.vertices) == 4
    ta = me.attributes.new('ton', 'FLOAT', 'FACE'); ta.data.foreach_set('value', n.t)
    for m in mats: me.materials.append(m)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me)
    if name == 'floss': bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for e in bm.edges: e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0) < 0.75
    bm.to_mesh(me); bm.free(); return o


def stoffe():
    """Quell-Materialien; Ausgabe wird je Karte umgehängt (`farbe`, `rau` als Emission, Relief über das Normal-Feld)"""
    out = []
    for i, name in enumerate(('wood_deck_planks', 'wood_hull_tarred', 'fabric_sail_rope', 'fabric_sail_rope', 'fabric_sail_rope')):
        m = bpy.data.materials.new(['holz', 'teer', 'tau', 'tuch', 'rot'][i]); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
        uv = N('ShaderNodeUVMap'); uv.uv_map = 'quelle'; co = uv.outputs[0]
        if i == TEER:                           # Bretter liegen im Bild quer: drehen
            mp = N('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, 0, math.pi / 2); L(co, mp.inputs[0]); co = mp.outputs[0]
        if i == TAU: mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.12, .08, 1); L(co, mp.inputs[0]); co = mp.outputs[0]
        def bild(art, srgb):
            t = N('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(TEX, f'{name}_{art}_2k.jpg'), check_existing=True); t.image.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; L(co, t.inputs[0]); return t
        c = bild('albedo', True).outputs[0]; arm = bild('arm', False).outputs[0]; nor = bild('normal_gl', False).outputs[0]
        def mal(a, rgb, k=1.0):
            x = N('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = k; L(a, x.inputs[6]); x.inputs[7].default_value = (*rgb, 1); x.clamp_result = False; return x.outputs[2]
        def misch(a, b, f):
            x = N('ShaderNodeMix'); x.data_type = 'RGBA'; (L(f, x.inputs[0]) if not isinstance(f, float) else setattr(x.inputs[0], 'default_value', f)); L(a, x.inputs[6]); (L(b, x.inputs[7]) if not isinstance(b, tuple) else setattr(x.inputs[7], 'default_value', (*b, 1))); return x.outputs[2]
        def stufe(a, x0, x1):
            r = N('ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHSTEP'; r.inputs[1].default_value = x0; r.inputs[2].default_value = x1; L(a, r.inputs[0]); return r.outputs[0]
        def rech(op, a, b):
            x = N('ShaderNodeMath'); x.operation = op; [L(v, x.inputs[j]) if not isinstance(v, float) else setattr(x.inputs[j], 'default_value', v) for j, v in enumerate((a, b))]; return x.outputs[0]
        at = N('ShaderNodeAttribute'); at.attribute_name = 'ton'; ton = at.outputs['Fac']
        geo = N('ShaderNodeNewGeometry'); xyz = N('ShaderNodeSeparateXYZ'); L(geo.outputs['Position'], xyz.inputs[0]); nz = N('ShaderNodeSeparateXYZ'); L(geo.outputs['Normal'], nz.inputs[0]); hoehe = xyz.outputs[2]
        ra = N('ShaderNodeTexNoise'); ra.inputs['Scale'].default_value = 3.1; ra.inputs['Detail'].default_value = 6; fl = ra.outputs[0]
        rau = N('ShaderNodeSeparateColor'); L(arm, rau.inputs[0]); rauh = rau.outputs[1]
        if i in (HOLZ, TEER):
            ko = N('ShaderNodeGamma'); ko.inputs[1].default_value = 1.3; L(c, ko.inputs[0]); c = mal(ko.outputs[0], (7.4, 6.9, 5.6) if i == HOLZ else (6.3, 5.9, 4.8))                                    # von Salz und Sonne ausgeblichen
            grau = N('ShaderNodeHueSaturation'); grau.inputs['Saturation'].default_value = .72; L(ton, grau.inputs['Value']); L(c, grau.inputs['Color']); c = grau.outputs[0]
            c = misch(c, (.46, .43, .37), rech('MULTIPLY', stufe(nz.outputs[2], .55, 1.0), rech('MULTIPLY', stufe(fl, .5, .72), .3)))      # Salz auf den Oberseiten
            nass = rech('SUBTRACT', 1.0, stufe(rech('ADD', hoehe, rech('MULTIPLY', fl, .16)), .02, .27)); c = misch(c, mal(c, (.3, .31, .28)), nass)
            c = misch(c, (.035, .06, .028), rech('MULTIPLY', rech('SUBTRACT', 1.0, stufe(rech('ADD', hoehe, rech('MULTIPLY', fl, .22)), -.08, .16)), .55))  # Algen
            rauh = rech('SUBTRACT', rauh, rech('MULTIPLY', nass, .42))
        elif i == TAU:
            c = mal(c, (.92, .8, .62)); w = N('ShaderNodeTexWave'); w.wave_type = 'BANDS'; w.bands_direction = 'DIAGONAL'; w.inputs['Scale'].default_value = .95; w.inputs['Distortion'].default_value = .2; L(uv.outputs[0], w.inputs[0])
            c = misch(mal(c, (.3, .25, .2)), c, stufe(w.outputs[1], .05, .55)); schlag = w.outputs[1]
        else:
            c = mal(c, (1.5, 1.72, 2.1) if i == TUCH else (1.45, .23, .16)); grau = N('ShaderNodeHueSaturation'); grau.inputs['Saturation'].default_value = .8 if i == TUCH else 1.0; L(c, grau.inputs['Color']); c = grau.outputs[0]
            c = misch(c, mal(c, (.5, .44, .36)), rech('MULTIPLY', stufe(fl, .48, .68), .75))                       # Wasserränder
        bs = N('ShaderNodeBsdfDiffuse'); nm = N('ShaderNodeNormalMap'); nm.uv_map = 'quelle'; nm.inputs['Strength'].default_value = [1.3, 1.3, .5, .7, .7][i]; L(nor, nm.inputs['Color']); no = nm.outputs[0]
        if i == TAU: bu = N('ShaderNodeBump'); bu.inputs['Strength'].default_value = 1; bu.inputs['Distance'].default_value = .009; L(schlag, bu.inputs['Height']); no = bu.outputs[0]
        L(no, bs.inputs['Normal']); em = N('ShaderNodeEmission'); em.name = 'farbe'; L(c, em.inputs[0]); er = N('ShaderNodeEmission'); er.name = 'rau'; L(rauh, er.inputs[0]); bs.name = 'relief'; ziel = N('ShaderNodeTexImage'); ziel.name = 'ziel'; aus = N('ShaderNodeOutputMaterial'); aus.name = 'aus'; out.append(m)
    return out


def saum(A, breit=10):
    """Ränder der Karteninseln nach außen verlängern (nur in freie Bildpunkte: kein Überlaufen in Nachbarn)"""
    ok = A[..., 0] > -.5
    for _ in range(breit):
        S = np.zeros_like(A); Z = np.zeros(ok.shape)
        for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)): m = np.roll(ok, d, ax); S += np.roll(np.where(ok[..., None], A, 0), d, ax); Z += m
        neu = ~ok & (Z > 0); A[neu] = S[neu] / Z[neu][:, None]; ok |= neu
    A[~ok] = A[ok].mean(0); return A


def backen(o, mats):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False; b = sc.render.bake; b.use_selected_to_active = False; b.margin = 0; b.use_clear = False; out = {}
    for k in ('farbe', 'rau', 'relief', 'ao'):
        im = bpy.data.images.new(k, SIZE, SIZE, alpha=False, float_buffer=True, is_data=True); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.full(SIZE * SIZE * 4, -1.0, dtype=np.float32)); im.update()
        for m in mats:
            nt = m.node_tree; z = nt.nodes['ziel']; z.image = im; nt.nodes.active = z; nt.links.new(nt.nodes['relief' if k == 'ao' else k].outputs[0], nt.nodes['aus'].inputs['Surface'])
        sc.cycles.samples = 48 if k == 'ao' else 4
        if k == 'relief': bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT')
        elif k == 'ao': bpy.ops.object.bake(type='AO')
        else: bpy.ops.object.bake(type='EMIT')
        a = np.empty(SIZE * SIZE * 4, dtype=np.float32); im.pixels.foreach_get(a); out[k] = saum(a.reshape(SIZE, SIZE, 4)[::-1, :, :3].copy()); print('gebacken', k, flush=True)
    return out


t0 = time.time()
sys.path.insert(0, os.path.join(HERE, 'fauna600')); sys.dont_write_bytecode = True
import faunalib as L
L.leeren(); mats = stoffe(); h, t = bauen(); H = objekt(h, 'floss', mats); T = objekt(t, 'tuch', mats)
wl = bpy.data.worlds.new('ao'); bpy.context.scene.world = wl; wl.light_settings.distance = 0.5
# ein gemeinsames Kartenblatt für Holz und Tuch: Tuch etwas gröber (ruhige Fläche)
bpy.ops.object.select_all(action='DESELECT'); H.select_set(True); T.select_set(True); bpy.context.view_layer.objects.active = H
for o in (H, T): u = o.data.uv_layers.new(name='UVMap'); o.data.uv_layers.active = u; u.active_render = True
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.0015, area_weight=0.0, scale_to_bounds=False)
bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
for o in (H, T):                                   # Tauwerk braucht weniger Bildpunkte als Holz
    lay = o.data.uv_layers['UVMap'].data
    for p in o.data.polygons:
        if p.material_index == TAU:
            for i in p.loop_indices: lay[i].uv = lay[i].uv * .45
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, margin=0.0018); bpy.ops.object.mode_set(mode='OBJECT')
B = backen(H, mats)
ao = B['ao'][..., :1]; F = B['farbe'] * (0.35 + 0.65 * np.clip(ao * 1.15, 0, 1)); O = np.concatenate([np.clip(ao * 1.1, 0, 1), np.clip(B['rau'][..., :1], .3, 1), np.zeros_like(ao)], 2)
tex = [os.path.join(OUT, f'floss_{q}.png') for q in ('c', 'n', 'orm')]; L.png(tex[0], F, True); L.png(tex[1], B['relief']); L.png(tex[2], O); print('Karten', round(time.time() - t0, 1), 's', flush=True)
for o in (H, T): o.data.uv_layers.remove(o.data.uv_layers['quelle'])
def stufe(o, name, k):
    q = o.copy(); q.data = o.data.copy(); q.name = name; bpy.context.scene.collection.objects.link(q)
    if k < 1: m = q.modifiers.new('d', 'DECIMATE'); m.ratio = k; L.aktiv(q); bpy.ops.object.modifier_apply(modifier='d')
    return q
S = [stufe(H, 'lod0', 1), stufe(T, 'lod0_tuch', 1), stufe(H, 'lod1', .24), stufe(T, 'lod1_tuch', .4)]; print('Dreiecke', [L.zahl(s) for s in S], flush=True)
m = bpy.data.materials.new('floss'); bpy.ops.object.select_all(action='DESELECT')
for s in S: s.data.materials.clear(); s.data.materials.append(m); s.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'floss.glb'), export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_texcoords=True, export_normals=True, export_materials='EXPORT', export_animations=False, export_vertex_color='NONE')
if '--bild' in args:
    bpy.data.objects.remove(H); g = S[0]; L.aktiv(g); S[1].select_set(True); bpy.ops.object.join(); L.bild(os.path.join(OUT, 'bild'), g, tex, [((5.2, -5.4, 3.2), (0, 0, .75), 42), ((-3.4, -2.2, 2.6), (.1, .1, .3), 40), ((2.6, 3.2, 1.3), (.2, 0, .3), 45)], 1200, 800)
print('fertig', round(time.time() - t0, 1), 's', flush=True)
