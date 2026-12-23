# Massentruppen 6.0 (Blender 5.3, headless): echte Körper, Uniformen, Hüte und Waffen aus dem Figuren-Bestand als leichte Spielnetze.
#   blender --background --factory-startup -t 6 --python tools/blender/build_troops600.py -- [teil …|alle] [--schnell]
# Danach: py tools/troops600/packe.py (Bilder säubern, Bewegungen) und node tools/troops600/pack.mjs (Entfernungsstufen, public/models/troops/).
# Ablauf je Teil: Vorbild (hochaufgelöst, nur gelesen) -> verdeckte Lagen weg -> reduzieren -> abwickeln in die eigene Kachel des Atlas -> Stück für
# Stück backen (Farbe, zwei Färbe-Masken, Metall, Relief), Verdeckung am ganzen Mann -> Netz mit Knochengewichten und Statur-Richtung als .npz.
# Achsen in Blender: z oben, Blick nach +y, rechte Hand bei x > 0 (Datei-Lage der Hero-Körper, Arme waagrecht).
import bpy, bmesh, math, os, sys, time
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True
ROOT = os.path.abspath(os.path.join(HERE, '../..')).replace('\\', '/') + '/'
HERO = ROOT + 'public/assets/characters/hero495/'; W = HERO + 'wear/'; GEAR = ROOT + 'public/models/gear/'; NEU = ROOT + 'public/assets/gear600/'
OUT = ROOT + 'qa_tmp/600_aaa_masterwork/f/troops/teile/'; os.makedirs(OUT, exist_ok=True)
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SCHNELL = '--schnell' in args; SS = 1 if SCHNELL else 2
ATLAS = (2048, 832)   # Raster der Kacheln; gebacken wird mit PX Bildpunkten je Rastereinheit (fertiges Bild 4096 × 1664)
PX = 2
# Kacheln im Atlas (x, y von oben, Breite, Höhe im Raster); die vier Gesichter liegen nebeneinander (KOPF_DX)
KACHEL = {
    'kopf': (0, 0, 320, 240), 'dreispitz': (1280, 0, 256, 120), 'kapitaen': (1536, 0, 256, 120), 'zweispitz': (1792, 0, 256, 120), 'helm': (1280, 120, 256, 120), 'kabuto': (1536, 120, 256, 120), 'bandana': (1792, 120, 256, 120),
    'schwert': (0, 240, 560, 528), 'musketier': (560, 240, 560, 528), 'schlaeger': (1120, 240, 560, 528), 'ueberlebend': (1680, 240, 368, 352),
    'faust': (1680, 592, 184, 96), 'hand': (1864, 592, 184, 96), 'schild': (1680, 688, 144, 144), 'bart': (1824, 688, 224, 144),
    'muskete': (0, 768, 560, 64), 'saebel': (560, 768, 560, 64), 'pike': (1120, 768, 560, 64),
}
KOPF_DX = 320
# Dreiecke der Nahstufe (Rumpf je Stück: oben, Hose, Schuhe, Haut); die gröberen Stufen rechnet pack.mjs auf denselben Ecken
VOLL = 10 ** 6   # Oberteile in voller Auflösung der Vorbilder: Zusammenfalten fraß Kragen, Manschetten und Säume an
TRIS = {'kopf': 2400, 'schwert': (VOLL, 4200, 2600, 700), 'musketier': (VOLL, 4200, 2200, 700), 'schlaeger': (VOLL, 5200, 2200, 1100), 'ueberlebend': (VOLL, 4600, 0, 3000), 'faust': 1300, 'hand': 1300, 'dreispitz': 950, 'kapitaen': 800, 'zweispitz': 850, 'helm': 950, 'kabuto': 1200, 'bandana': 700, 'muskete': 900, 'saebel': 870, 'pike': 900, 'schild': 0, 'bart': 0}
# Uniform je Truppentyp: Oberteil, Hose, Schuhwerk
RUMPF = {'schwert': ('top_waffenrock', None, 'feet_stulpen'), 'musketier': ('top_gehrock', None, 'feet_seestiefel'), 'schlaeger': ('top_kette', 'legs_beinschienen', 'feet_kettenstiefel'), 'ueberlebend': ('top_leinenhemd', None, None)}   # ohne Hose: Kniehose aus der Körperform (`kniehose`)
# Färbe-Flächen der Kleidungs-Texturen (gleiche Messwerte wie src/data/heroClothTint.ts): Farbrichtung (Wurzel der linearen Farbe) + mittlere Helligkeit
TINT = {
    'top_leinenhemd': dict(a=(.5872, .5761, .5686, .5131), b=(.987, .0779, .1404, .0758), lo=.5, hi=9, tol=.15), 'top_kette': dict(a=(.588, .5836, .5601, .497), b=(.9917, .09, .09, .0756), lo=.66, hi=9, tol=.09),
    'top_gehrock': dict(a=(.7639, .5269, .3725, .0276), b=(.9917, .0886, .0929, .0805), lo=0, hi=9, tol=.11), 'top_waffenrock': dict(a=(.5771, .5788, .5762, .5513), b=(.9917, .0908, .0909, .0727), lo=.5, hi=9, tol=.15),
    'legs_stoffhose': dict(a=(.5937, .5785, .5593, .5955), b=None, lo=.45, hi=9, tol=.12), 'legs_beinschienen': dict(a=(.5804, .5772, .5744, .6284), b=None, lo=.62, hi=9, tol=.12),
    'hat_bandana': dict(a=(.5936, .5635, .5745, .5977), b=(.9945, .0712, .0769, .1578), lo=.5, hi=9, tol=.15), 'hat_dreispitz': dict(a=(.4311, .4896, .7579, .0106), b=(.9945, .073, .0754, .1329), lo=0, hi=9, tol=.2),
    'hat_kapitaen': dict(a=(.5786, .5785, .5749, .6), b=(.9937, .0776, .0805, .0903), lo=.45, hi=9, tol=.14), 'feet_stulpen': dict(a=None, b=(.9878, .0956, .1231, .0992), lo=0, hi=9, tol=.16),
}
# Rollen der Modelle ohne Textur: Farbe (sRGB), Färbung (0 fest, 1 Hauptfarbe, −1 Zierfarbe), Metall
ROLLE = {'steel': ('#9AA0A8', 0, .85), 'edge': ('#C9CED6', 0, .9), 'gold': ('#B98A3A', 0, .8), 'dark': ('#8A8A8A', 1, .15), 'main': ('#9A9A9A', 1, .1), 'trim': ('#A8A8A8', -1, 0), 'cloth': ('#A8A8A8', -1, 0), 'leather': ('#4A3222', 0, 0), 'wood': ('#5A3A20', 0, 0), 'glow': ('#8A3A2A', 0, 0), 'hilt': ('#7A5A2A', 0, .5)}
ROLLE_TEIL = {'muskete': {'dark': ('#3E4146', 0, .7)}, 'pike': {'cloth': ('#A8A8A8', -1, 0), 'glow': ('#B98A3A', 0, .7)}, 'helm': {'steel': ('#A4A8AE', 0, .85)}, 'kabuto': {'dark': ('#8A8A8A', 1, .4), 'main': ('#A0A0A0', -1, .2)}}
GESICHTER = [  # Haut (Faktor), Haar, Bart, Form (Formschlüssel des Hero-Kopfs)
    dict(haut=(1.0, 1.0, 1.0), haar='#3A2718', bart=None, form=dict(jaw=-.45, chin=.2, cheek=.4, noseWidth=-.5, noseProfile=.35, browHeight=.3, lips=.2)),
    dict(haut=(.70, .59, .51), haar='#17120F', bart='schnurrbart', form=dict(jaw=.5, noseProfile=1.1, noseWidth=.9, lips=.6, browHeight=-.55, cheek=-.4, eyeTilt=.4)),
    dict(haut=(1.08, .96, .90), haar='#7A4424', bart='vollbart', form=dict(jaw=1.1, cheek=1.0, noseWidth=1.2, chin=.4, mouthWidth=.5, eyeSize=-.4, ears=.6, noseProfile=-.3)),
    dict(haut=(.90, .80, .72), haar='#77706A', bart='koteletten', form=dict(cheek=-1.2, jaw=-.5, chin=.85, noseProfile=-.8, noseWidth=-.2, ears=1.1, lips=-.9, browTilt=.7, eyeTilt=-.8)),
]
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-9), 1 / 2.4) - .055)
hexl = lambda h: lin(np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]))
sm = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))


def leer():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def lade(pfad):
    vor = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=pfad); neu = [o for o in bpy.data.objects if o not in vor]; bpy.context.view_layer.update()
    aus = []
    for o in neu:
        if o.type != 'MESH' or o.name.startswith('Icosphere'): continue
        aus.append(o)
    return aus


def welt(o):
    """Lage in den Weltraum schreiben, Formschlüssel „weight“ als Statur-Richtung (Attribut) sichern, Rest entfernen"""
    M = np.array(o.matrix_world); me = o.data; n = len(me.vertices); P = np.empty(n * 3); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3)
    D = np.zeros((n, 3))
    if me.shape_keys:
        for k in ('weight', 'muscle'):
            b = me.shape_keys.key_blocks.get(k)
            if b:
                Q = np.empty(n * 3); b.data.foreach_get('co', Q); D += (Q.reshape(-1, 3) - P) * (1.0 if k == 'weight' else .0)
        o.shape_key_clear()
    P = P @ M[:3, :3].T + M[:3, 3]; D = D @ M[:3, :3].T
    for m in list(o.modifiers): o.modifiers.remove(m)
    o.parent = None; o.matrix_world = Matrix.Identity(4); me.vertices.foreach_set('co', P.ravel()); me.update()
    a = me.attributes.new('statur', 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', D.ravel()); return o


def ecken(o):
    P = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', P); return P.reshape(-1, 3)


def setze(o, P): o.data.vertices.foreach_set('co', P.ravel()); o.data.update()


def gewichte(o):
    """Knochen -> Gewicht je Ecke (n × Knochen)"""
    names = [g.name for g in o.vertex_groups]; G = np.zeros((len(o.data.vertices), max(1, len(names))))
    for i, v in enumerate(o.data.vertices):
        for g in v.groups: G[i, g.group] = g.weight
    return names, G


def nur(o, behalten):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not behalten[v.index]], context='VERTS'); bm.to_mesh(o.data); bm.free(); o.data.update()


def schnitt(o, ort, richtung):
    """Netz an einer Ebene glatt abschneiden; die Seite in `richtung` fällt weg (Gewichte an der Kante werden gemittelt)"""
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), dist=1e-5, plane_co=ort, plane_no=richtung, clear_outer=True); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); o.data.update()


def wahl(o):
    for q in bpy.context.scene.objects: q.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active = o


def kopie(o, name):
    h = o.copy(); h.data = o.data.copy(); h.name = name; bpy.context.scene.collection.objects.link(h); return h


def eins(objs, name):
    for q in bpy.context.scene.objects: q.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    objs[0].name = name; return objs[0]


def tris(o): o.data.calc_loop_triangles(); return len(o.data.loop_triangles)


def reduziere(o, n, wicht=None, klein=24):
    """Ecken verschweißen, kleine Splitter weg, zusammenfalten auf n Dreiecke; wicht = je Ecke 0 … 1 (1 = Einzelheiten behalten)"""
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=4e-4); bmesh.ops.triangulate(bm, faces=bm.faces)
    seen = set(); weg = []
    for v in bm.verts:
        if v.index in seen: continue
        st = [v]; seen.add(v.index); grp = []
        while st:
            q = st.pop(); grp.append(q)
            for e in q.link_edges:
                w = e.other_vert(q)
                if w.index not in seen: seen.add(w.index); st.append(w)
        if len(grp) < klein: weg += grp
    if weg and len(weg) < len(bm.verts) * .3: bmesh.ops.delete(bm, geom=weg, context='VERTS')
    bm.to_mesh(o.data); bm.free(); o.data.update()
    if wicht is not None:
        g = o.vertex_groups.new(name='_w'); w = wicht(ecken(o))
        for i, x in enumerate(w): g.add([i], float(x), 'REPLACE')
    for _ in range(3):
        t = tris(o)
        if t <= n * 1.02: break
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = n / t; m.use_collapse_triangulate = True
        if wicht is not None: m.vertex_group = '_w'; m.vertex_group_factor = 1.0; m.invert_vertex_group = True
        wahl(o); bpy.ops.object.modifier_apply(modifier='d')
    if wicht is not None: o.vertex_groups.remove(o.vertex_groups['_w'])
    for p in o.data.polygons: p.use_smooth = True


def nur_sichtbar(o, grenze=.05, zusatz=None, fleck=0, halten=None):
    """Innenseiten und verdeckte Lagen entfernen: Anteil freier Blicke je Fläche (60 Richtungen), Flächen unter der Grenze fallen weg"""
    me = o.data; me.calc_loop_triangles(); V = [tuple(v.co) for v in me.vertices]; T = [tuple(p.vertices) for p in me.polygons]; off = len(V)
    if zusatz: V += [tuple(v.co) for v in zusatz.data.vertices]; T += [tuple(i + off for i in p.vertices) for p in zusatz.data.polygons]
    bvh = BVHTree.FromPolygons(V, T); g = math.pi * (3 - math.sqrt(5)); R = []
    for i in range(60): z = 1 - (2 * i + 1) / 60; r = math.sqrt(1 - z * z); R.append(Vector((r * math.cos(g * i), r * math.sin(g * i), z)))
    weg = set()
    for p in me.polygons:
        n = p.normal; c = p.center + n * 1e-4; frei = tot = 0.0
        for d in R:
            q = n.dot(d)
            if q <= .05: continue
            tot += q
            if bvh.ray_cast(c, d, 3.0)[0] is None: frei += q * (1.0 if d.z > -.6 else .35)
        if frei < grenze * tot: weg.add(p.index)
    if halten: C = np.array([p.center[:] for p in me.polygons]); weg -= set(np.nonzero(halten(C))[0].tolist())
    if fleck:   # kleine verdeckte Flecken (Achsel, Schritt) bleiben, sonst reißen dort Löcher auf
        ka = {}
        for p in me.polygons:
            for e in p.edge_keys: ka.setdefault(e, []).append(p.index)
        nb = {i: set() for i in weg}
        for f in ka.values():
            for i in f:
                if i in nb: nb[i].update(j for j in f if j != i and j in nb)
        rest = set(weg)
        while rest:
            st = [rest.pop()]; m = list(st)
            while st:
                for j in nb[st.pop()]:
                    if j in rest: rest.discard(j); st.append(j); m.append(j)
            if len(m) < fleck: weg.difference_update(m)
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.faces[i] for i in weg], context='FACES'); bm.to_mesh(me); bm.free(); me.update(); print('  verdeckt', len(weg), 'von', len(T), flush=True)


def huelle(objs, voxel, name='huelle', fuell=None):
    """Geschlossene Außenhaut um alle Vorbilder: Oberflächen abtasten -> Raster -> weiche Fläche (OpenVDB) -> Ecken zurück auf das Vorbild"""
    import openvdb
    Q = []; rng = np.random.default_rng(1); V = []; F = []
    for o in objs + ([fuell] if fuell else []):
        me = o.data; me.calc_loop_triangles(); P = ecken(o); T = np.empty(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get('vertices', T); T = T.reshape(-1, 3); A = P[T]; 
        if o is not fuell: F += [(a + len(V), b + len(V), c + len(V)) for a, b, c in T.tolist()]; V += [tuple(v) for v in P]
       
        ar = np.linalg.norm(np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]), axis=1) / 2; n = np.maximum(1, np.ceil(ar / (voxel * voxel) * 7)).astype(int); ix = np.repeat(np.arange(len(T)), n); r = rng.random((len(ix), 2)); m = r.sum(1) > 1; r[m] = 1 - r[m]; Q.append(A[ix, 0] + r[:, :1] * (A[ix, 1] - A[ix, 0]) + r[:, 1:] * (A[ix, 2] - A[ix, 0]))
    Q = np.concatenate(Q); lo = Q.min(0) - 5 * voxel; dim = np.ceil((Q.max(0) + 5 * voxel - lo) / voxel).astype(int); G = np.zeros(dim, bool); I = ((Q - lo) / voxel).astype(int); G[I[:, 0], I[:, 1], I[:, 2]] = True
    aus = np.zeros(dim, bool); aus[0] = aus[-1] = True; aus[:, 0] = aus[:, -1] = True; aus[:, :, 0] = aus[:, :, -1] = True; frei = ~G; zahl = 0
    while True:   # von außen fluten
        for _ in range(12):
            n = aus.copy(); n[1:] |= aus[:-1]; n[:-1] |= aus[1:]; n[:, 1:] |= aus[:, :-1]; n[:, :-1] |= aus[:, 1:]; n[:, :, 1:] |= aus[:, :, :-1]; n[:, :, :-1] |= aus[:, :, 1:]; aus = n & frei
        z = int(aus.sum())
        if z == zahl: break
        zahl = z
    X = ~aus   # dünne Lagen (Rockschoß, Krempe) halten der weichen Fläche nur mit einer Zelle Zugabe stand
    for ax in range(3): X = X | np.roll(~aus, 1, ax) | np.roll(~aus, -1, ax)
    X = X.astype(np.float32)
    for ax in range(3):   # weich (Binomial 1-2-1, zweimal)
        for _ in range(2): X = .5 * X + .25 * (np.roll(X, 1, ax) + np.roll(X, -1, ax))
    g = openvdb.FloatGrid(); g.copyFromArray(X); pts, quads = g.convertToQuads(isovalue=.5)
    P = pts * voxel + lo + voxel * .5; me = bpy.data.meshes.new(name); me.from_pydata(P.tolist(), [], [tuple(int(i) for i in q) for q in quads]); me.validate(); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    n0 = np.array([v.normal[:] for v in me.vertices]); vol = sum(p.center.dot(p.normal) * p.area for p in me.polygons)
    if vol < 0: me.flip_normals(); me.update()
    bvh = BVHTree.FromPolygons(V, F); P = ecken(o)
    for i, q in enumerate(P):
        h = bvh.find_nearest(Vector(q), voxel * 2.8)
        if h[0] is not None: P[i] = q + (np.array(h[0]) - q) * .92
    setze(o, P); return o


def glatt(o, runden=2, k=.35):
    me = o.data; E = np.array([e.vertices[:] for e in me.edges]); P = ecken(o); c = np.bincount(E.ravel(), minlength=len(P)).astype(float)
    for _ in range(runden):
        for q in (k, -k * 1.04):
            S = np.zeros_like(P); np.add.at(S, E[:, 0], P[E[:, 1]]); np.add.at(S, E[:, 1], P[E[:, 0]]); P = P + q * (S / np.maximum(c, 1)[:, None] - P)
    setze(o, P)


def buegeln(o, w, runden):
    """Einfaches Glätten mit Gewicht je Ecke (nimmt Stufen ganz weg, anders als `glatt`, das Formen hält)"""
    me = o.data; E = np.array([e.vertices[:] for e in me.edges]); P = ecken(o); c = np.maximum(np.bincount(E.ravel(), minlength=len(P)), 1).astype(float)[:, None]; w = .6 * w[:, None]
    for _ in range(runden): S = np.zeros_like(P); np.add.at(S, E[:, 0], P[E[:, 1]]); np.add.at(S, E[:, 1], P[E[:, 0]]); P = P + w * (S / c - P)
    setze(o, P)


def aussen(o, grob, grenze=.05, zusatz=None):
    """Hülle erst grob falten, dann verdeckte Innenseiten abtrennen (Rand geglättet, kleine Reste weg)"""
    reduziere(o, grob); nur_sichtbar(o, grenze, zusatz, 70); bm = bmesh.new(); bm.from_mesh(o.data)
    for _ in range(3): bmesh.ops.delete(bm, geom=[f for f in bm.faces if sum(1 for e in f.edges if len(e.link_faces) < 2) >= 2], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); bm.to_mesh(o.data); bm.free(); o.data.update()


def schrumpfe(o, wo, d):
    """verdeckte Unterlagen (Haut im Ärmel, Hose im Stiefel) ein Stück nach innen, damit sie nicht durchstechen"""
    P = ecken(o); N = np.empty(len(P) * 3); o.data.vertices.foreach_get('normal', N); setze(o, P - N.reshape(-1, 3) * (d * wo(P))[:, None])


def unter(o, ueber, nah, d, bis=9.0):
    """Unterlage `o` dort nach innen, wo `ueber` dicht darüber oder darunter liegt"""
    me = ueber.data; bvh = BVHTree.FromPolygons([tuple(v.co) for v in me.vertices], [tuple(p.vertices) for p in me.polygons]); P = ecken(o); k = np.zeros(len(P))
    for i, p in enumerate(P):
        if p[2] > bis + .02: continue
        h = bvh.find_nearest(Vector(p), nah)
        if h[0] is not None: k[i] = (1 - sm(.35, 1.0, h[3] / nah)) * (1 - sm(bis - .015, bis + .02, p[2]))   # ohne Stufe an der Reichweite: sie riss die Hose rings um den Schenkel auf
    E = np.array([e.vertices[:] for e in o.data.edges]); c = np.maximum(np.bincount(E.ravel(), minlength=len(P)), 1); N = np.empty(len(P) * 3); o.data.vertices.foreach_get('normal', N); N = N.reshape(-1, 3)
    for _ in range(10): k = .5 * k + .5 * (np.bincount(E[:, 0], k[E[:, 1]], len(P)) + np.bincount(E[:, 1], k[E[:, 0]], len(P))) / c
    for _ in range(6): M = np.zeros_like(N); np.add.at(M, E[:, 0], N[E[:, 1]]); np.add.at(M, E[:, 1], N[E[:, 0]]); N = N + M; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    setze(o, P - N * (d * k)[:, None])


def uv_seiten(o, spreiz=.0045):
    """Wenige große Inseln: jede Fläche bekommt eine von sechs Blickrichtungen (geglättet über die Nachbarn), kleine Inseln gehen im Nachbarn auf"""
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name='uv'); me = o.data; n = len(me.polygons); N = np.array([p.normal[:] for p in me.polygons]); A = np.array([p.area for p in me.polygons]); D = np.array([(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], float)
    kante = {}; nb = [[] for _ in range(n)]
    for p in me.polygons:
        for e in p.edge_keys: kante.setdefault(e, []).append(p.index)
    for e, f in kante.items():
        L = (me.vertices[e[0]].co - me.vertices[e[1]].co).length
        for i in range(len(f)):
            for j in range(i): nb[f[i]].append((f[j], L)); nb[f[j]].append((f[i], L))
    S = N @ D.T; lab = S.argmax(1)
    for _ in range(12):
        for i in range(n):
            c = S[i] * 1.0
            tot = sum(l for _, l in nb[i]) or 1
            for j, l in nb[i]: c[lab[j]] += 1.7 * l / tot
            c[S[i] < .06] -= 5; lab[i] = c.argmax()
    for _ in range(6):   # kleine Inseln auflösen
        ins = -np.ones(n, int); k = 0; gr = []
        for i in range(n):
            if ins[i] >= 0: continue
            st = [i]; ins[i] = k; m = []
            while st:
                q = st.pop(); m.append(q)
                for j, _ in nb[q]:
                    if ins[j] < 0 and lab[j] == lab[i]: ins[j] = k; st.append(j)
            gr.append(m); k += 1
        ch = 0
        for m in gr:
            if len(m) >= 14 and A[m].sum() > .006 * A.sum(): continue
            b = {}
            for q in m:
                for j, l in nb[q]:
                    if lab[j] != lab[m[0]]: b[lab[j]] = b.get(lab[j], 0) + l
            ok = [(l, x) for x, l in b.items() if S[m, x].min() > -.02]
            if ok: lab[m] = max(ok)[1]; ch += 1
        if not ch: break
    U = np.zeros((len(me.loops), 2)); VI = np.array([l.vertex_index for l in me.loops]); P = ecken(o); ax = {0: ((0, 1, 0), (0, 0, 1)), 1: ((0, -1, 0), (0, 0, 1)), 2: ((-1, 0, 0), (0, 0, 1)), 3: ((1, 0, 0), (0, 0, 1)), 4: ((1, 0, 0), (0, 1, 0)), 5: ((1, 0, 0), (0, -1, 0))}
    for p in me.polygons:
        a, b = ax[int(lab[p.index])]; li = list(p.loop_indices); X = P[VI[li]]; off = ins[p.index] * 7.0
        U[li] = np.stack([X @ np.array(a) + off, X @ np.array(b)], 1)
    uv_setzen(o, U); wahl(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', margin_method='FRACTION', margin=spreiz, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT'); print('  Inseln', len(set(ins)), flush=True)


def uv_schlau(o, winkel=66, rand=.012):
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name='uv'); wahl(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(winkel), island_margin=rand, area_weight=.6, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')


def uv_lesen(o): U = np.empty(len(o.data.loops) * 2); o.data.uv_layers[0].data.foreach_get('uv', U); return U.reshape(-1, 2)
def uv_setzen(o, U): o.data.uv_layers[0].data.foreach_set('uv', U.ravel())


def uv_zylinder(o, mitte, vorn=.70):
    """Kopf: eine Bahn rund um die Senkrechte, Naht hinten; die vordere Hälfte bekommt `vorn` der Breite"""
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name='uv'); P = ecken(o); me = o.data; U = np.zeros((len(me.loops), 2)); z0, z1 = P[:, 2].min(), P[:, 2].max()
    a = np.arctan2(P[:, 0] - mitte[0], P[:, 1] - mitte[1]); r = np.hypot(P[:, 0] - mitte[0], P[:, 1] - mitte[1])
    f = lambda x: np.where(np.abs(x) < math.pi / 2, x / (math.pi / 2) * vorn / 2, np.sign(x) * (vorn / 2 + (np.abs(x) - math.pi / 2) / (math.pi / 2) * (1 - vorn) / 2)) + .5
    # Höhe mit Anteil des Abstands zur Achse: waagrechte Flächen (Kinnboden, Scheitel) behalten Breite im Bild
    zc = mitte[2]; v = (P[:, 2] - z0) / (z1 - z0)
    for p in me.polygons:
        ang = [a[me.loops[l].vertex_index] for l in p.loop_indices]
        um = max(ang) - min(ang) > math.pi
        for l, x in zip(p.loop_indices, ang):
            i = me.loops[l].vertex_index; q = f(np.array(x)); q = float(q)
            if um and x < 0: q += 1.0
            U[l] = (q, v[i])
    U[:, 0] = U[:, 0] * .94 + .02; U[:, 1] = U[:, 1] * .97 + .015; uv_setzen(o, np.clip(U, .003, .997))


def in_kachel(o, k, dreh=False):
    x, y, w, h = k; U = uv_lesen(o)
    if dreh: U = U[:, ::-1].copy()
    lo, hi = U.min(0), U.max(0); U = (U - lo) / np.maximum(hi - lo, 1e-6); r = 2.0
    U[:, 0] = (x + r + U[:, 0] * (w - 2 * r)) / ATLAS[0]; U[:, 1] = 1 - (y + h - r - U[:, 1] * (h - 2 * r)) / ATLAS[1]; uv_setzen(o, U)


def bild(name, A):
    h, w = A.shape[:2]; im = bpy.data.images.new(name, w, h, alpha=False, float_buffer=True); im.colorspace_settings.name = 'Non-Color'
    D = np.ones((h, w, 4), np.float32); D[..., :A.shape[2]] = A; im.pixels.foreach_set(D[::-1].ravel()); im.update(); return im


def lies(pfad):
    im = bpy.data.images.load(pfad); im.colorspace_settings.name = 'Non-Color'; w, h = im.size; a = np.empty(w * h * im.channels, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, -1)[::-1].copy(); bpy.data.images.remove(im); return a


def weich_viel(a, sig):
    # Kasten-Weichzeichner, dreimal (≈ Gauß), über laufende Summen
    r = max(1, int(round(sig)))
    for ax in (0, 1):
        for _ in range(3):
            q = np.concatenate([np.repeat(np.take(a, [0], ax), r + 1, ax), a, np.repeat(np.take(a, [-1], ax), r, ax)], ax); s = np.cumsum(q, axis=ax); n = a.shape[ax]
            a = (np.take(s, np.arange(2 * r + 1, 2 * r + 1 + n), ax) - np.take(s, np.arange(0, n), ax)) / (2 * r + 1)
    return a


def saubere(A, B):
    """Farbflecken der Vorlage (Zierfarbe mitten im Tuch und umgekehrt) der umgebenden Fläche zuschlagen; feste Teile (Borte, Knöpfe, Riemen) bleiben"""
    T = np.clip(A + B, 0, 1); k = weich_viel(B.astype(np.float64), 5) / np.maximum(weich_viel(T.astype(np.float64), 5), 1e-3); b = sm(.42, .58, k) * T; return T - b, b


def masken(C, t):
    """Färbe-Masken einer Kleidungs-Textur (C linear): (Haupt, Zier), Helligkeit je Fläche auf ihr Mittel bezogen"""
    q = np.sqrt(np.maximum(C, 1e-6)); n = q / np.linalg.norm(q, axis=2, keepdims=True); mx = q.max(2); L = C @ np.array([.2126, .7152, .0722])
    A = np.zeros(L.shape); B = np.zeros(L.shape); far = 9.0
    da = np.linalg.norm(n - np.array(t['a'][:3]), axis=2) if t['a'] else np.full(L.shape, far); db = np.linalg.norm(n - np.array(t['b'][:3]), axis=2) if t['b'] else np.full(L.shape, far)
    if t['a']: A = (1 - sm(t['tol'] * .75, t['tol'] * 1.35, da)) * (sm(t['lo'] - .16, t['lo'] + .04, mx) if t['lo'] > 0 else 1.0)
    if t['b']: B = 1 - sm(.24, .42, db)
    if t['a'] and t['b']:   # Mischtöne an der Naht gehören zu beiden Flächen
        ab = np.array(t['b'][:3]) - np.array(t['a'][:3]); s = np.clip(((n - np.array(t['a'][:3])) @ ab) / (ab @ ab), 0, 1); d = np.linalg.norm((n - np.array(t['a'][:3])) - s[..., None] * ab, axis=2); m = (1 - sm(.045, .1, d)) * sm(.1, .25, s); A = np.maximum(A, m); B = np.maximum(B, m)
        nah = da < db; A = np.where(nah, A, 0); B = np.where(nah, 0, B)
    return A, B, L


def stoff(name, C, M, metall, nrm=None):
    """Material mit drei Emissions-Quellen: Farbe, Masken (Haupt, Zier, Metall); `nrm` = Relief der Vorlage (Nähte, Falten, Kettenringe)"""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); out = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(em.outputs[0], out.inputs[0])
    if isinstance(C, np.ndarray) and C.ndim == 3:
        t1 = nt.nodes.new('ShaderNodeTexImage'); t1.image = bild(name + '_c', C); t2 = nt.nodes.new('ShaderNodeTexImage'); t2.image = bild(name + '_m', M)
        for t in (t1, t2): t.interpolation = 'Linear'; t.extension = 'REPEAT'
        q1, q2 = t1.outputs[0], t2.outputs[0]
    else:
        r1 = nt.nodes.new('ShaderNodeRGB'); r1.outputs[0].default_value = (*C, 1); r2 = nt.nodes.new('ShaderNodeRGB'); r2.outputs[0].default_value = (*M, 1); q1, q2 = r1.outputs[0], r2.outputs[0]
    if nrm is not None:
        t3 = nt.nodes.new('ShaderNodeTexImage'); t3.image = bild(name + '_n', nrm); t3.extension = 'REPEAT'; nm = nt.nodes.new('ShaderNodeNormalMap'); nm.name = 'nrm'; nm.inputs['Strength'].default_value = 1.0; nt.links.new(t3.outputs[0], nm.inputs['Color'])
    m['c'] = q1.node.name; m['m'] = q2.node.name; m['e'] = em.name; m['o'] = out.name; return m


def quelle(o, was):
    for s in o.material_slots:
        m = s.material; nt = m.node_tree; em = nt.nodes[m['e']]; out = nt.nodes[m['o']]
        if was == 'relief':
            d = nt.nodes.get('dif') or nt.nodes.new('ShaderNodeBsdfDiffuse'); d.name = 'dif'; nt.links.new(d.outputs[0], out.inputs[0]); nm = nt.nodes.get('nrm')
            if nm: nt.links.new(nm.outputs[0], d.inputs['Normal'])
        else: nt.links.new(em.outputs[0], out.inputs[0]); nt.links.new(nt.nodes[m[was]].outputs[0], em.inputs[0])


def ziel_mat(spiel):
    ml = bpy.data.materials.new('spiel'); ml.use_nodes = True; tn = ml.node_tree.nodes.new('ShaderNodeTexImage'); ml.node_tree.nodes.active = tn; spiel.data.materials.clear(); spiel.data.materials.append(ml); return tn


def backe(paare, kachel, abstand, verdeckung=None):
    """Paare (Vorbild, Spielnetz) in eine Kachel: Farbe (linear), Masken, Relief, Verdeckung; je h × w × 3 (Zeile 0 oben), dazu 'da' = gebackene Bildpunkte.
    Jedes Stück bekommt nur Strahlen auf sein eigenes Vorbild: keine fremden Lagen im Bild. `verdeckung` = ganzer Mann (Spielnetz) für das Licht in Falten"""
    x, y, w, h = kachel; sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False; sc.render.threads_mode = 'FIXED'; sc.render.threads = 6
    b = sc.render.bake; b.margin = 0; ow, oh = w * SS * PX, h * SS * PX; W2, H2 = w * PX, h * PX; summe = {k: np.zeros((oh, ow, 3), np.float32) for k in ('c', 'm', 'relief', 'ao')}; zahl = {k: np.zeros((oh, ow, 1), np.float32) for k in summe}; orte = {}
    alle = [s for _, s in paare] + ([verdeckung] if verdeckung else [])
    for s in alle:
        U = uv_lesen(s); V = U.copy(); V[:, 0] = (U[:, 0] * ATLAS[0] - x) / w; V[:, 1] = 1 - ((1 - U[:, 1]) * ATLAS[1] - y) / h; uv_setzen(s, V); orte[s.name] = U
    for o in bpy.context.scene.objects: o.hide_render = True
    def lauf(was, hoch, spiel, f):
        im = bpy.data.images.new('ziel', ow, oh, alpha=True, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; im.generated_color = (0, 0, 0, 0); tn = ziel_mat(spiel); tn.image = im; wahl(spiel); spiel.hide_render = False
        if hoch: hoch.hide_render = False; hoch.select_set(True); bpy.context.view_layer.objects.active = spiel
        f(); a = np.empty(ow * oh * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(oh, ow, 4)[::-1]; k = (a[..., 3:] > .5).astype(np.float32); summe[was] += a[..., :3] * k; zahl[was] += k; bpy.data.images.remove(im)
        if hoch: hoch.hide_render = True
        spiel.hide_render = True
    b.cage_extrusion = abstand; b.max_ray_distance = abstand * 3
    for hoch, spiel in paare:
        for was in ('c', 'm', 'relief'):
            quelle(hoch, was); b.use_selected_to_active = True; sc.cycles.samples = 2 if SCHNELL else 5
            lauf(was, hoch, spiel, (lambda: bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT')) if was == 'relief' else (lambda: bpy.ops.object.bake(type='EMIT')))
    b.use_selected_to_active = False; sc.cycles.samples = 16 if SCHNELL else 40; w0 = sc.world or bpy.data.worlds.new('w'); sc.world = w0; w0.light_settings.distance = .22
    if verdeckung: lauf('ao', None, verdeckung, lambda: bpy.ops.object.bake(type='AO'))
    else:
        for _, spiel in paare: lauf('ao', None, spiel, lambda: bpy.ops.object.bake(type='AO'))
    klein = lambda A: A.reshape(H2, SS, W2, SS, -1).sum((1, 3)); aus = {}
    for k in summe: z = klein(zahl[k]); aus[k] = (klein(summe[k]) / np.maximum(z, 1)).astype(np.float32); aus.setdefault('da', z[..., 0] > 0)
    for s in alle: uv_setzen(s, orte[s.name])
    return aus


def uebertrage(spiel, hoch, k=4):
    """Knochengewichte und Statur-Richtung vom Vorbild (nächste Ecken)"""
    names, G = gewichte(hoch); H = ecken(hoch); S = np.empty(len(H) * 3); hoch.data.attributes['statur'].data.foreach_get('vector', S); S = S.reshape(-1, 3); kd = KDTree(len(H))
    for i, p in enumerate(H): kd.insert(p, i)
    kd.balance(); P = ecken(spiel); Q = np.zeros((len(P), len(names))); D = np.zeros((len(P), 3))
    for i, p in enumerate(P):
        nn = kd.find_n(p, k); w = np.array([1 / (d + 1e-4) for _, _, d in nn]); w /= w.sum(); ix = [j for _, j, _ in nn]; Q[i] = w @ G[ix]; D[i] = w @ S[ix]
    return names, Q, D


def sichere(name, o, bilder, names, Q, D, stueck=None, nur_fuer=None, formen=None):
    """`stueck` = Nummer des Stücks je Dreieck (oben, Hose, Schuhe, Haut, Riemen …), `nur_fuer` = Gesicht je Ecke (−1 alle), `formen` = Versatz je Gesicht"""
    me = o.data; me.calc_loop_triangles(); P = ecken(o); n = len(me.loops); N = np.empty(n * 3); me.corner_normals.foreach_get('vector', N); T = np.empty(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get('loops', T); VI = np.empty(n, int); me.loops.foreach_get('vertex_index', VI)
    extra = {}
    if stueck is not None: PI = np.array([t.polygon_index for t in me.loop_triangles]); extra['stueck'] = np.asarray(stueck)[PI].astype(np.uint8)
    if nur_fuer is not None: extra['nur_fuer'] = np.asarray(nur_fuer)[VI].astype(np.int8)
    if formen is not None: extra['formen'] = np.asarray(formen)[:, VI].astype(np.float32)
    np.savez_compressed(OUT + name + '.npz', P=P[VI], N=N.reshape(-1, 3), U=uv_lesen(o), T=T.reshape(-1, 3), knochen=np.array(names), G=Q[VI], D=D[VI], kachel=np.array(KACHEL[name]), **bilder, **extra)
    print('TEIL', name, tris(o), 'Dreiecke', len(P), 'Ecken', flush=True)


# ---------- Vorbilder ----------
def flicken(o, umfang):
    """kleine Löcher der Vorlage schließen (Innenseiten der Stulpen, Schlitze): neue Flächen bekommen Bildort und Gewichte ihrer Nachbarn"""
    bm = bmesh.new(); bm.from_mesh(o.data); uv = bm.loops.layers.uv.active; bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); E = {e for e in bm.edges if len(e.link_faces) == 1}; zahl = 0
    while E:
        e = E.pop(); L = [e]; st = [e]
        while st:
            for v in st.pop().verts:
                for x in v.link_edges:
                    if x in E: E.discard(x); L.append(x); st.append(x)
        if len(L) < 3 or sum(x.calc_length() for x in L) > umfang: continue
        neu = bmesh.ops.holes_fill(bm, edges=L, sides=0)['faces']
        if not neu: continue
        alt = {}; [alt.setdefault(l.vert, []).append(l[uv].uv.copy()) for x in L for f in x.link_faces if f not in neu for l in f.loops]
        ref = next(iter(alt.values()))[0]; ort = {v: min(q, key=lambda a: (a - ref).length) for v, q in alt.items()}; fest = max((q - ref).length for q in ort.values()) > .10
        for f in neu:
            f.smooth = True; f.material_index = L[0].link_faces[0].material_index
            for l in f.loops: l[uv].uv = ref if fest or l.vert not in ort else ort[l.vert]
            for l in f.loops:   # Umlaufsinn wie der Nachbar
                n = [m for m in l.link_loops if m.face not in neu]
                if n: 
                    if n[0].vert == l.vert: f.normal_flip()
                    break
        bmesh.ops.triangulate(bm, faces=neu); zahl += 1
    bm.normal_update(); bm.to_mesh(o.data); bm.free(); o.data.update(); print('  Löcher geschlossen', o.name, zahl, flush=True)


def kleid(stueck, fertig=True):
    o = eins([welt(q) for q in lade(W + stueck + '_male.glb')], stueck); C = lin(lies(W + stueck + '_col.webp')[..., :3]); orm = lies(W + stueck + '_orm.webp')[..., :3]; M = np.zeros(C.shape, np.float32); M[..., 1] = .5
    if orm.shape != C.shape: orm = np.zeros(C.shape)
    if stueck.startswith(('feet_', 'top_')): flicken(o, .25 if stueck.startswith('feet_') else .16)
    M[..., 2] = np.clip(orm[..., 2] * 1.1, 0, 1); t = TINT.get(stueck); nrm = lies(W + stueck + '_nrm.webp')[..., :3] if os.path.exists(W + stueck + '_nrm.webp') else None
    if stueck == 'feet_stulpen': C = C * np.array([.36, .25, .17])   # helles Rohleder -> braunes Stiefelleder
    if t:
        A, B, L = masken(C, t); hose = stueck.startswith('legs_'); M[..., 0] = 0 if hose else A; M[..., 1] = .5 + .5 * B - (.5 * A if hose else 0)
        # gefärbte Flächen: nur die Helligkeit behalten, auf ihr Mittel (≈ 0,5) bezogen – die Farbe kommt aus der Uniform der Macht
        la = np.clip(L / (t['a'][3] if t['a'] else 1), .2, 1.7) ** .7 * .5; lb = np.clip(L / (t['b'][3] if t['b'] else 1), .2, 1.9) ** .7 * .5
        C = C * (1 - A - B)[..., None].clip(0, 1) + (la * A + lb * B)[..., None]
    o.data.materials.clear(); o.data.materials.append(stoff(stueck, C.astype(np.float32), M, 0, nrm)); return o


def modell(teil, pfad, tex=None, grund=None):
    o = lade(pfad); mats = {}
    for q in o:
        welt(q)
        for s in q.material_slots:
            r = s.material.name.split('.')[0]
            if tex: s.material = mats.setdefault('t', None) or mats.setdefault('t2', tex()); continue
            c, f, me = ROLLE_TEIL.get(teil, {}).get(r) or ROLLE.get(r, ROLLE['steel']); s.material = mats.get(r) or mats.setdefault(r, stoff(r, tuple(hexl(c)), (1.0 if f > 0 else 0, 1.0 if f < 0 else .5, me), me))
    return eins(o, teil)


def alles_an(o, knochen):
    o.vertex_groups.clear(); g = o.vertex_groups.new(name=knochen); g.add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')


def koerper(formen=False):
    haut = None
    for q in list(lade(HERO + 'body_male.glb')):
        nm = q.data.materials[0].name if q.data.materials else ''
        if 'SKIN' in nm: haut = q
        else: bpy.data.objects.remove(q)
    nt = haut.data.materials[0].node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); im = b.inputs['Base Color'].links[0].from_node.image if b.inputs['Base Color'].links and b.inputs['Base Color'].links[0].from_node.type == 'TEX_IMAGE' else next(n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image).image
    im.colorspace_settings.name = 'Non-Color'; w, h = im.size; a = np.empty(w * h * im.channels, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, -1)[::-1][..., :3]
    if formen:
        n = len(haut.data.vertices); M = np.array(haut.matrix_world)[:3, :3]; P0 = np.empty(n * 3); haut.data.vertices.foreach_get('co', P0); F = []; Q = np.empty(n * 3)
        for g in GESICHTER:
            d = np.zeros(n * 3)
            for k, v in g['form'].items(): haut.data.shape_keys.key_blocks[k].data.foreach_get('co', Q); d += (Q - P0) * v
            F.append(d.reshape(-1, 3) @ M.T)
        print('  Gesichtsformen, größte Verschiebung (mm)', [round(float(np.linalg.norm(f, axis=1).max()) * 1000, 1) for f in F], flush=True)
    welt(haut)
    if formen:
        for i, f in enumerate(F): haut.data.attributes.new('form%d' % i, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', f.ravel())
    C = lin(a); haut['tex'] = 1; haut.data.materials.clear(); haut.data.materials.append(stoff('haut', C.astype(np.float32), np.zeros(C.shape, np.float32) + np.array([0, .5, 0], np.float32), 0)); return haut


def form_von(o, i): D = np.empty(len(o.data.vertices) * 3); o.data.attributes['form%d' % i].data.foreach_get('vector', D); return D.reshape(-1, 3)


def naechste(P, H, W, k=4):
    """Werte W an den Ecken H auf die Punkte P übertragen (gewichtetes Mittel der k nächsten)"""
    kd = KDTree(len(H))
    for i, p in enumerate(H): kd.insert(p, i)
    kd.balance(); A = np.zeros((len(P),) + W.shape[1:])
    for i, p in enumerate(P):
        nn = kd.find_n(p, k); w = np.array([1 / (d + 1e-4) for _, _, d in nn]); w /= w.sum(); A[i] = np.tensordot(w, W[[j for _, j, _ in nn]], 1)
    return A


# ---------- Eigene Stücke: Kniehose, Riemen, Tasche, Scheide ----------
def netz(name, V, F, farbe, maske):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], F); me.validate(); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    for p in me.polygons: p.use_smooth = True
    me.uv_layers.new(name='uv'); me.materials.append(stoff(name, farbe, maske, 0)); me.attributes.new('statur', 'FLOAT_VECTOR', 'POINT'); return o


def wie(o, vorbild, starr=None):
    """Knochengewichte und Statur vom Vorbild; `starr` = ein Knochen für alles"""
    names, G = gewichte(vorbild); H = ecken(vorbild); S = np.empty(len(H) * 3); vorbild.data.attributes['statur'].data.foreach_get('vector', S); P = ecken(o); D = naechste(P, H, S.reshape(-1, 3))
    if starr: alles_an(o, starr); D[:] = D.mean(0)
    else:
        Q = naechste(P, H, G); o.vertex_groups.clear()
        for j in np.nonzero(Q.max(0) > .01)[0]:
            g = o.vertex_groups.new(name=names[j])
            for i in np.nonzero(Q[:, j] > .01)[0]: g.add([int(i)], float(Q[i, j]), 'REPLACE')
    o.data.attributes['statur'].data.foreach_set('vector', D.ravel()); return o


def kniehose(h, unten, weit=1.0, saum=0.0):
    """Kniehose aus der Körperform: ruhige Fläche mit Zugfalten am Knie, im Schritt und lang über den Schenkel"""
    o = kopie(h, 'bein'); P = ecken(o); nur(o, (P[:, 2] > unten - .05) & (P[:, 2] < 1.09) & (np.abs(P[:, 0]) < .34)); a = o; o = huelle([o], .0042, 'hose'); bpy.data.objects.remove(a); schnitt(o, (0, 0, 1.03), (0, 0, 1)); schnitt(o, (0, 0, unten), (0, 0, -1)); glatt(o, 12, .5); Z_ = ecken(o)[:, 2]; buegeln(o, sm(.655, .70, Z_) * (1 - sm(.80, .86, Z_)), 260); glatt(o, 14, .5); o.data.attributes.new('statur', 'FLOAT_VECTOR', 'POINT') if 'statur' not in o.data.attributes else None; wie(o, h)
    P = ecken(o); N = np.empty(len(P) * 3); o.data.vertices.foreach_get('normal', N); N = N.reshape(-1, 3); z = P[:, 2]; s = np.where(P[:, 0] >= 0, 1.0, -1.0); gl = lambda m, b: np.exp(-((z - m) / b) ** 2)
    A = np.zeros((len(P), 2))
    for S, sx in (('R', 1.0), ('L', -1.0)):
        J = [KN[S + '_UpperLeg'], KN[S + '_LowerLeg'], KN[S + '_Foot']]; zz = np.array([j[2] for j in J]); q = s == sx; A[q, 0] = np.interp(z[q], zz[::-1], [j[0] for j in J][::-1]); A[q, 1] = np.interp(z[q], zz[::-1], [j[1] for j in J][::-1])
    winkel = np.arctan2((P[:, 0] - A[:, 0]) * s, P[:, 1] - A[:, 1]); knie = KN['R_LowerLeg'][2]; kx, kz = np.abs(P[:, 0]) - .015, z - .86; rho = np.hypot(kx, kz); al = np.arctan2(kz, kx)
    rippe = lambda phi, schaerfe=2.4: (.5 + .5 * np.sin(phi)) ** schaerfe - .33
    def falten(th):
        u = th * .075; wn = lambda f, k: np.sin(u * f + 3.1 * k + s) * np.sin(z * f * .8 + 1.7 * k) + .5 * np.sin(u * f * 2.3 + z * f * 1.6 + k)
        f = .0060 * gl(knie + .01, .085) * rippe(2 * math.pi * (z / .030 + .55 * np.sin(th + .6 * s) + .30 * wn(26, 1))) * (.45 + .55 * np.abs(np.sin(th * .5 + .5))); f += .0062 * np.exp(-(rho / .15) ** 2) * sm(.02, .05, rho) * rippe(al * 7.5 + 1.2 * wn(22, 2))
        f += .0056 * sm(knie + .05, knie + .14, z) * (1 - sm(.86, .96, z)) * rippe(2 * math.pi * (u / .062 + z / .22 + .45 * wn(14, 3)), 2.2) + .0040 * sm(knie + .08, knie + .2, z) * rippe(2 * math.pi * (z / .085 - .5 * np.cos(th) + .5 * wn(17, 6)), 3.0) + .0011 * wn(70, 4)
        if saum: f += .006 * (1 - sm(unten, unten + .2, z)) * rippe(2 * math.pi * (u / .05 + .5 * wn(18, 5)))
        return f
    k = 1 - .5 * sm(math.pi - 1.0, math.pi, np.abs(winkel)); f = k * falten(winkel) + (1 - k) * falten(winkel - 2 * math.pi * np.sign(winkel)); u = winkel * .075
    d = (.0098 + .0075 * gl(.80, .12) + .0115 * gl(knie + .055, .06) - .005 * gl(knie - .075, .02)) * weit; d *= .35 + .65 * sm(.0, .045, np.abs(P[:, 0]))
    if saum:   # Schiffbrüchige: weite Hosenbeine mit zerrissenem Saum
        d += .016 * (1 - sm(unten, unten + .22, z))
        nur_ = z > unten + .025 * (.5 + .5 * np.sin(u * 160 + 2 * np.sin(u * 61 + s)) + .6 * np.sin(u * 47 + s))
    setze(o, P + N * (d + f)[:, None])
    buegeln(o, .7 * gl(knie + .01, .10), 4)
    if saum: nur(o, nur_)
    for p in o.data.polygons: p.use_smooth = True
    o.data.materials.clear(); o.data.materials.append(stoff('hose', (.5, .5, .5), (0, 0, 0), 0)); return o


def strahl(ziele):
    V, F = [], []
    for o in ziele: n = len(V); V += [tuple(v.co) for v in o.data.vertices]; F += [tuple(i + n for i in p.vertices) for p in o.data.polygons]
    return BVHTree.FromPolygons(V, F)


def riemen(name, ziele, mitte, e1, breite, farbe, seg=44, dicke=.0032, luft=.0015, vorbild=None):
    """Straff umlaufender Riemen: Schnitt der Außenhaut in der Ebene (e1, y), beide Kanten einzeln angelegt und als Zugband geglättet (konvexe Hülle)"""
    bvh = strahl(ziele); e1 = np.array(e1, float); e1 /= np.linalg.norm(e1); e2 = np.array([0, 1., 0]); n = np.cross(e1, e2); n /= np.linalg.norm(n); th = np.arange(seg) * 2 * math.pi / seg; K = []
    for k in (-1, -.5, 0, .5, 1):   # Kanten und Mitte: wölbt sich der Rücken zwischen den Kanten, hebt sich das ganze Band
        c = np.array(mitte) + n * k * breite / 2; pts = []
        for a in th:
            d = e1 * math.cos(a) + e2 * math.sin(a); h = bvh.ray_cast(Vector(c + d * .6), Vector(-d), .59); pts.append(np.linalg.norm(np.array(h[0]) - c) * np.array([math.cos(a), math.sin(a)]) if h[0] is not None else np.zeros(2))
        Q = np.array(pts); ix = sorted(range(seg), key=lambda i: (Q[i, 0], Q[i, 1])); H = []
        for rnd in (ix, ix[::-1]):
            t = []
            for i in rnd:
                while len(t) > 1 and np.cross(Q[t[-1]] - Q[t[-2]], Q[i] - Q[t[-1]]) <= 0: t.pop()
                t.append(i)
            H += t[:-1]
        R = Q[H]; r = np.zeros(seg)
        for i, a in enumerate(th):   # Strahl gegen die konvexe Hülle
            d = np.array([math.cos(a), math.sin(a)]); best = 0
            for j in range(len(R)):
                p, q = R[j], R[(j + 1) % len(R)]; M = np.array([d, p - q]).T; det = np.linalg.det(M)
                if abs(det) < 1e-9: continue
                t, u = np.linalg.solve(M, p)
                if t > 0 and -1e-6 <= u <= 1 + 1e-6: best = max(best, t)
            r[i] = best + luft
        K.append((c, r))
    a, e = K[0], K[-1]; hub = np.max([m[1] - a[1] * (1 - t) - e[1] * t for m, t in zip(K[1:-1], (.25, .5, .75))] + [np.zeros(seg)], 0); K = [(a[0], a[1] + hub), (e[0], e[1] + hub)]
    V, F = [], []
    for a, i in zip(th, range(seg)):
        d = e1 * math.cos(a) + e2 * math.sin(a); u, o = K[0][0] + d * K[0][1][i], K[1][0] + d * K[1][1][i]; V += [u - d * .004, u + d * dicke, o + d * dicke, o - d * .004]
    for i in range(seg):
        j = (i + 1) % seg
        for q in range(3): F.append((i * 4 + q, i * 4 + q + 1, j * 4 + q + 1, j * 4 + q))
    o = netz(name, V, F, farbe, (0, .5, 0)); m = np.array([p.center.dot(p.normal) - Vector(mitte).dot(p.normal) for p in o.data.polygons]).sum()
    if m < 0: o.data.flip_normals()
    if vorbild: wie(o, vorbild)
    return o, bvh


def kasten(name, mitte, nach, hoch_, masse, farbe, maske, fase=.006, teile=2):
    """gerundeter Kasten: `nach` = Außenrichtung, `hoch_` = oben; Maße (Breite, Tiefe, Höhe)"""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * masse[0], v.co.y * masse[1], v.co.z * masse[2]))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=fase, segments=teile, affect='EDGES', profile=.6); V = np.array([v.co[:] for v in bm.verts]); bm.verts.index_update(); F = [tuple(v.index for v in f.verts) for f in bm.faces]; bm.free()
    y = np.array(nach, float); y /= np.linalg.norm(y); z = np.array(hoch_, float); z -= y * (z @ y); z /= np.linalg.norm(z); x = np.cross(y, z); return netz(name, V @ np.stack([x, y, z]) + np.array(mitte), F, farbe, maske)


def schnalle(name, bvh, wo, farbe=(.42, .27, .085)):
    """Messingrahmen mit Dorn vorn auf dem Riemen"""
    h = bvh.ray_cast(Vector((wo[0], .6, wo[2])), Vector((0, -1, 0)), 1.0); m = np.array(h[0]) + np.array([0, .0065, 0]); n = np.array(h[1]); teile = [kasten(name, m + np.array([dx, 0, dz]), n, (0, 0, 1), g, farbe, (0, .5, 1), .0015, 1) for dx, dz, g in ((-.027, 0, (.007, .006, .058)), (.027, 0, (.007, .006, .058)), (0, .0255, (.055, .006, .007)), (0, -.0255, (.055, .006, .007)), (-.004, 0, (.050, .005, .005)))]
    return eins(teile, name)


def scheide(bvh, vorbild):
    """Säbelscheide an der linken Hüfte: dunkles Leder, Mundblech und Ortband aus Messing"""
    h = bvh.ray_cast(Vector((-.8, .015, .985)), Vector((1, 0, 0)), 1.0); a = np.array(h[0]) + np.array([-.022, 0, 0]); h2 = bvh.ray_cast(Vector((-.9, -.20, .56)), Vector((1, 0, 0)), 1.0); b = np.array([min((h2[0].x if h2[0] else -.2) - .026, a[0] - .02), -.34, .46]); ax = (b - a) / np.linalg.norm(b - a); q = np.cross(ax, [1., 0, 0]); q /= np.linalg.norm(q); d = np.cross(ax, q); RING = 10; n = 12; V, F = [], []
    for i in range(n + 1):
        t = i / n; c = a + (b - a) * t + q * .030 * math.sin(math.pi * t); w = .0195 - .007 * t; k = .0085 - .002 * t; blech = t < .09 or t > .88
        if blech: w += .002; k += .002
        if i == n: w *= .45; k *= .5
        V += [c + q * w * math.cos(2 * math.pi * j / RING) + d * k * math.sin(2 * math.pi * j / RING) for j in range(RING)]
    for i in range(n): F += [(i * RING + j, i * RING + (j + 1) % RING, (i + 1) * RING + (j + 1) % RING, (i + 1) * RING + j) for j in range(RING)]
    F += [tuple(range(RING))[::-1], tuple(n * RING + j for j in range(RING))]; o = netz('scheide', V, F, (.030, .020, .014), (0, .5, 0)); o.data.materials.append(stoff('blech', (.42, .27, .085), (0, .5, 1), 0))
    m = np.array([(p.center - Vector((a + b) / 2)).dot(p.normal) for p in o.data.polygons]).sum()
    if m < 0: o.data.flip_normals()
    for p in o.data.polygons:
        t = ((np.array(p.center) - a) @ ax) / np.linalg.norm(b - a)
        if t < .09 or t > .88: p.material_index = 1
    return wie(o, vorbild, 'J_Bip_C_Hips')


# Hände: Fingerrichtung f (nach außen), Handfläche p (nach unten), Daumenseite t (nach vorn), alles in der Ruhelage mit waagrechten Armen
KN = {}


def faust(o, winkel, daumen):
    """Finger um einen Griff schließen (Bogen gleicher Krümmung), Daumen um den Sattel davor drehen; links gespiegelt gerechnet"""
    names, G = gewichte(o); P = ecken(o)
    for S, sx in (('R', 1.0), ('L', -1.0)):
        m = np.array([sx, 1, 1]); kn, hd = KN[f'{S}_Middle1'] * m, KN[f'{S}_Hand'] * m; f = kn - hd; f /= np.linalg.norm(f); wH = G[:, [i for i, q in enumerate(names) if f'_{S}_' in q and not any(k in q for k in ('Arm', 'Shoulder', 'Leg', 'Foot', 'Toe', 'Bust'))]].sum(1)
        t = np.array([0., 1., 0.]); t -= f * (t @ f); t /= np.linalg.norm(t); p = np.cross(t, f); X = P * m; R = X - hd; u, w, h = R @ f, R @ t, R @ p   # f Finger, t Daumenseite, p Handfläche (unten)
        gr = .040 + .013 * sm(.070, .105, u); kd = sm(gr, gr + .008, w) * sm(.02, .04, u) * (u < .146); da = kd > 0; ax = .449 * t + .788 * p - .42 * f; ax /= np.linalg.norm(ax); piv = hd + f * .025 + t * .0297 + p * .000
        a = -daumen * kd; Rk = X - piv; c, s = np.cos(a)[:, None], np.sin(a)[:, None]; D = piv + Rk * c + np.cross(ax, Rk) * s + ax * (Rk @ ax)[:, None] * (1 - c)
        R = X - kn; u, w, h = R @ f, R @ t, R @ p; fi = (u > -.006) & ~da & (wH > .5); Lg = u[fi].max(); K = winkel / Lg; th = np.clip(u + .004, 0, Lg * 1.05) * K
        cu, cp = np.sin(th) / K, (1 - np.cos(th)) / K; du, dp = -np.sin(th), np.cos(th); Z = kn + (np.minimum(u, 0) + cu + h * du)[:, None] * f + w[:, None] * t + (cp + h * dp)[:, None] * p
        k = (sm(-.006, .006, u) * (1 - kd) * (wH > .5))[:, None]; N = X * (1 - k) + Z * k; N[da] = D[da]; an = (wH > .5)[:, None]; P = np.where(an, N * m, P)
    setze(o, P)


def gelenke():
    """Gelenklagen der Datei (Armatur in Ruhelage)"""
    for q in bpy.data.objects:
        if q.type == 'ARMATURE':
            for b in q.data.bones: KN[b.name.replace('J_Bip_', '')] = np.array(q.matrix_world @ b.head_local)
            return


# ---------- Teile ----------
def rumpf(name, k, ziel):
    """Ein Mann in Uniform: jedes Stück aus seinem Vorbild, verdeckte Lagen entfernt, dazu Riemen, Tasche oder Scheide"""
    oben, hose, schuh = RUMPF[name]; h = koerper(); gelenke(); hx = abs(KN['R_Hand'][0]); o = kleid(oben); f = kleid(schuh) if schuh else None; zs = ecken(f)[:, 2].max() if f else 0; P = ecken(h); ax = np.abs(P[:, 0]); aermel = np.abs(ecken(o)[:, 0]).max(); print('  Schuh bis', round(float(zs), 3), 'Ärmel bis', round(float(aermel), 3), flush=True)
    if name == 'musketier': schnitt(o, (0, 0, .468), (0, 0, -1))   # ausgefranster Saum der Vorlage: gerade abgesteppt
    u = kleid(hose) if hose else kniehose(h, zs - .075 if schuh else .17, 1.0 if schuh else 1.5, 0 if schuh else 1.0)
    unter(u, o, .034, .020 if hose else .012); 
    if f:
        if hose: unter(u, f, .035, .012, zs - .015); schnitt(u, (0, 0, max(.105, zs - .07)), (0, 0, -1))
        else: unter(u, f, .04, .014, zs + .01)
    barfuss = not schuh; nur(h, ((P[:, 2] > 1.12) | (barfuss & (P[:, 2] < .30)))); schnitt(h, (0, 0, 1.476), (0, 0, 1)); schnitt(h, (hx - .040, 0, 0), (1, 0, 0)); schnitt(h, (.040 - hx, 0, 0), (-1, 0, 0)); schrumpfe(h, lambda P: 1.2 * ((np.abs(P[:, 0]) > .2) & (np.abs(P[:, 0]) < aermel - .015)), .003)
    hoch = [('oben', o), ('hose', u), ('schuh', f), ('haut', h)]; hoch = [(n, x) for n, x in hoch if x]
    if name == 'schwert':
        g, _ = riemen('koppel', [o], (0, -.02, 1.045), (1, 0, 0), .046, (.105, .058, .030), vorbild=o); bv = strahl([o, g]); hoch += [('koppel', g), ('schnalle', wie(schnalle('schnalle', bv, (0, 0, 1.045)), o)), ('scheide', scheide(bv, o))]
    if name == 'musketier':
        a, b = np.array([-.108, 0, 1.52]), np.array([.19, 0, .985]); g, _ = riemen('bandelier', [o], (a + b) / 2 + np.array([0, -.02, 0]), a - b, .052, (.50, .46, .38), luft=.0045, vorbild=o); bv = strahl([o, g]); d = np.array([.86, -.51, 0]); t = bv.ray_cast(Vector(np.array([0, -.02, .955]) + d * .7), Vector(-d), .7); p = np.array(t[0]); nn = np.array([d[0], d[1], .10])
        hoch += [('bandelier', g), ('tasche', wie(eins([kasten('tasche', p + d * .026, nn, (0, 0, 1), (.165, .052, .115), (.030, .019, .013), (0, .5, 0), .012, 2), kasten('klappe', p + d * .053 + np.array([0, 0, .018]), nn, (0, 0, 1), (.172, .008, .092), (.045, .028, .018), (0, .5, 0), .003, 1), kasten('schild', p + d * .059 + np.array([0, 0, .012]), nn, (0, 0, 1), (.034, .005, .034), (.42, .27, .085), (0, .5, 1), .002, 1)], 'tasche'), o, 'J_Bip_C_Hips')),
                 ('platte', wie(schnalle('platte', bv, (.0, 0, 1.30)), o))]
    alle = eins([kopie(x, 'a') for _, x in hoch], 'alles'); paare = []; nr = []
    for i, (n, x) in enumerate(hoch):
        s = kopie(x, 's_' + n); t = dict(zip(('oben', 'hose', 'schuh', 'haut'), ziel)).get(n); nur_sichtbar(s, .004 if n in ('oben', 'hose') else .02, alle, 160 if n in ('oben', 'hose') else 60, {'haut': lambda C: (C[:, 2] > 1.38) & (np.hypot(C[:, 0], C[:, 1] + .03) < .16), 'oben': lambda C: (np.abs(C[:, 0]) > .19) | (C[:, 2] > 1.36) | (C[:, 2] < 1.0), 'hose': lambda C: C[:, 2] < .93, 'schuh': lambda C: np.ones(len(C), bool)}.get(n))
        if t:
            w = {'oben': lambda P: .25 + .3 * sm(.42, .60, np.abs(P[:, 0])) + .35 * sm(1.36, 1.44, P[:, 2]) * (np.abs(P[:, 0]) < .22) + .25 * (P[:, 1] > .05), 'hose': lambda P: .3 + .5 * np.exp(-((P[:, 2] - .53) / .10) ** 2), 'schuh': lambda P: np.full(len(P), .5), 'haut': lambda P: np.full(len(P), .5)}[n]; reduziere(s, t, w, 8 if n == 'oben' else 24)
        else: bm = bmesh.new(); bm.from_mesh(s.data); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(s.data); bm.free()
        if not tris(s): bpy.data.objects.remove(s); print('  ganz verdeckt', n); continue
        for p in s.data.polygons: p.use_smooth = True
        print('  ', n, tris(x), '->', tris(s), flush=True); paare.append((x, s)); nr.append(i)
    bpy.data.objects.remove(alle); return paare, nr


def zerlege(ganz, zahlen):
    """verbundenes Netz (Reihenfolge der Flächen erhalten) wieder in Stücke teilen: für das Backen Stück für Stück"""
    aus = []; a = 0
    for z in zahlen:
        s = kopie(ganz, 't%d' % a); bm = bmesh.new(); bm.from_mesh(s.data); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[f for f in bm.faces if not a <= f.index < a + z], context='FACES'); bm.to_mesh(s.data); bm.free(); aus.append(s); a += z
    return aus


def teil(name):
    leer(); t0 = time.time(); k = KACHEL[name]; n = TRIS[name]; ab = .008; KLEID = {'dreispitz': 'hat_dreispitz', 'kapitaen': 'hat_kapitaen', 'bandana': 'hat_bandana'}
    if name == 'kopf': kopf(k, n); print(name, round(time.time() - t0, 1), 's', flush=True); return
    if name == 'bart': bart(k); print(name, round(time.time() - t0, 1), 's', flush=True); return
    if name in RUMPF:
        paare, nr = rumpf(name, k, n); zahlen = [len(s.data.polygons) for _, s in paare]; hoch = eins([kopie(x, 'h') for x, _ in paare], 'hoch_alles'); s = eins([y for _, y in paare], 'spiel')
        uv_seiten(s, .004); in_kachel(s, k); names, Q, D = uebertrage(s, hoch); einzeln = zerlege(s, zahlen); hoch.hide_render = True; B = backe(list(zip([x for x, _ in paare], einzeln)), k, .007, s)
        sichere(name, s, B, names, Q, D, stueck=np.repeat(nr, zahlen)); print(name, round(time.time() - t0, 1), 's', flush=True); return
    if name in KLEID: hoch = kleid(KLEID[name]); s = hut(hoch, n)
    elif name in ('faust', 'hand'):
        h = koerper(); gelenke(); P = ecken(h); faust(h, *((3.5, .95) if name == 'faust' else (1.1, .3))); hx = abs(KN['R_Hand'][0]); nm, G = gewichte(h); arm = G[:, [i for i, q in enumerate(nm) if 'LowerArm' in q or 'Hand' in q]].sum(1) > .5
        hoch = h; s = kopie(h, 'spiel'); nur(s, arm & (np.abs(P[:, 0]) > hx - .09)); schnitt(s, (0, 0, 0), (0, 0, -1)); s = haelften(s, hx - .045); reduziere(s, n, lambda P: .3 + .6 * sm(hx + .02, hx + .09, np.abs(P[:, 0]))); uv_seiten(s); ab = .004
    elif name in ('helm', 'kabuto', 'zweispitz'):
        if name == 'zweispitz': hoch = modell(name, NEU + 'gear_hat_admiral_bicorne.glb', lambda: stoff('zw', *zweispitz_karte(), 0))
        else: hoch = modell(name, GEAR + ('helm_ritter2.glb' if name == 'helm' else 'helm_kabuto2.glb')); P = ecken(hoch); nur(hoch, P[:, 2] > 1.35)
        hut_sitz(name, hoch, ecken(hoch)); alles_an(hoch, 'J_Bip_C_Head'); s = hut(hoch, n)
    elif name in ('saebel', 'muskete', 'pike'):
        if name == 'saebel':
            def tx():
                C = lin(lies(W + 'w_saebel_col.webp')[..., :3]); orm = lies(W + 'w_saebel_orm.webp')[..., :3]; M = np.zeros(C.shape, np.float32); M[..., 1] = .5; M[..., 2] = orm[..., 2]; return stoff('sb', C.astype(np.float32), M, 0, lies(W + 'w_saebel_nrm.webp')[..., :3] if os.path.exists(W + 'w_saebel_nrm.webp') else None)
            hoch = modell(name, W + 'w_saebel.glb', tx); nur(hoch, ecken(hoch)[:, 2] < .135); fein, grob = klinge(); s = kopie(hoch, 'spiel'); reduziere(s, n - 170); alles_an(s, 'J_Bip_R_Hand'); alles_an(grob, 'J_Bip_R_Hand'); s = eins([s, grob], 'spiel'); hoch = eins([hoch, fein], 'saebel')
        else: hoch = modell(name, GEAR + 'w_muskete.glb' if name == 'muskete' else ROOT + 'public/models/bosses/vanderberg_hellebarde.glb')
        alles_an(hoch, 'J_Bip_R_Hand')
        if name != 'saebel': s = kopie(hoch, 'spiel'); reduziere(s, n)
        uv_seiten(s); ab = .003 if name == 'saebel' else .005
    elif name == 'schild': hoch, s = schild(); ab = .01
    in_kachel(s, k); names, Q, D = uebertrage(s, hoch); B = backe([(hoch, s)], k, ab)
    sichere(name, s, B, names, Q, D); print(name, round(time.time() - t0, 1), 's', flush=True)


def klinge():
    """Säbelklinge: gleichmäßig gekrümmt, gerader Rücken, Hohlkehle, geschliffene Schneide; Rücken bei +x, Schneide bei −x (Seite des Griffbügels)"""
    z0, z1 = .100, .835; fuge = lambda t: .016 + .020 * t - .100 * t * (1 - t); breite = lambda t: .0375 * (1 - .14 * t) * (1.0 if t < .80 else math.sqrt(max(1 - ((t - .80) / .20) ** 2, 0)))
    def baue(prof, n, name):
        V, F = [], []; ring = [(u, d) for u, d in prof] + [(u, -d) for u, d in prof[::-1] if u < 1]; m = len(ring); UV = []
        for i in range(n + 1):
            t = i / n; t = t if t < .8 else .8 + .2 * math.sin((t - .8) / .2 * math.pi / 2); w = max(breite(t), 1e-4); k = (1 - .35 * t) * min(1, w / .012)
            for u, d in ring: V.append((fuge(t) - u * w, d * k, z0 + (z1 - z0) * t)); UV.append((u, t))
        for i in range(n): F += [(i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j) for j in range(m)]
        o = netz(name, V, F, (.4, .4, .42), (0, .5, 1)); me = o.data; VI = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', VI); uv_setzen(o, np.array(UV)[VI]); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); return o
    fein = baue([(0, .0030), (.05, .0037), (.14, .0036), (.19, .0026), (.27, .0018), (.36, .0016), (.45, .0018), (.53, .0026), (.58, .0036), (.66, .0035), (.96, .0008), (1, 0)], 120, 'klinge'); grob = baue([(0, .0032), (.16, .0036), (.62, .0036), (1, 0)], 15, 'klinge_g')
    hh, w = 1024, 128; rng = np.random.default_rng(5); u, t = np.meshgrid((np.arange(w) + .5) / w, 1 - (np.arange(hh) + .5) / hh); st = weich(rng.random((hh, w)), 0) if False else rng.random((hh, w)); laengs = sum(np.roll(st, k, 0) for k in range(-14, 15)) / 29; quer = sum(np.roll(st, k, 1) for k in range(-3, 4)) / 7
    g = .44 + .55 * (laengs - .5) + .10 * (quer - .5); g = np.where((u > .15) & (u < .57), g * .74, g); g = np.where(u > .66, g * 1.22 + .5 * (quer - .5) * .3, g); g *= 1 - .35 * np.exp(-((u - .655) / .012) ** 2)
    for _ in range(26): a, b, r = rng.random(), rng.random(), rng.uniform(.004, .016); g *= 1 - .30 * np.exp(-(((t - b) / r) ** 2 + ((u - a) / (r * 9)) ** 2))   # Anlaufflecken
    g *= 1 - .4 * np.exp(-(t / .03) ** 2); C = np.stack([g, g * .985, g * .97], -1); M = np.zeros((hh, w, 3)); M[..., 1] = .5; M[..., 2] = 1
    for o in (fein, grob): o.data.materials.clear()
    fein.data.materials.append(stoff('kl', C.astype(np.float32), M.astype(np.float32), 0)); return fein, grob


def haelften(s, x):
    """nur die beiden Enden außerhalb |x| behalten, glatt geschnitten (Hände am Handgelenk)"""
    a, b = s, kopie(s, 'l'); schnitt(a, (x, 0, 0), (-1, 0, 0)); schnitt(b, (-x, 0, 0), (1, 0, 0)); return eins([a, b], 'spiel')


def hut(hoch, n):
    """Hut aus dem Vorbild; der Kopf verdeckt die Innenseite"""
    k = koerper(); P = ecken(k); nur(k, P[:, 2] > 1.5); s = kopie(hoch, 'spiel'); nur_sichtbar(s, .05, k, 30); reduziere(s, n); uv_seiten(s); bpy.data.objects.remove(k); return s


def zweispitz_karte():
    C = lin(lies(NEU + 'gear_hat_admiral_bicorne_col.webp')[..., :3]); orm = lies(NEU + 'gear_hat_admiral_bicorne_orm.webp')[..., :3]; M = np.zeros(C.shape, np.float32); L = C @ np.array([.2126, .7152, .0722]); mx, mn = C.max(2), C.min(2); sat = (mx - mn) / np.maximum(mx, 1e-4)
    tuch = (1 - sm(.05, .09, L)); M[..., 0] = tuch; M[..., 1] = .5; M[..., 2] = orm[..., 2] if orm.shape == C.shape else 0; g = np.clip(L / .015, .3, 1.7) ** .6 * .45; return (C * (1 - tuch)[..., None] + (g * tuch)[..., None]).astype(np.float32), M


def hut_sitz(name, o, P):
    """Modell-Hüte (alte Kopfmaße) auf den Hero-Schädel setzen: Mitte x 0, y −0,045; Rand über den Brauen"""
    lo, hi = P.min(0), P.max(0); m = (lo + hi) / 2
    if name == 'zweispitz': s = 1.0; Z = (P - np.array([m[0], m[1], lo[2]])) * s + np.array([0, -.052, 1.688])
    elif name == 'helm': Z = (P - np.array([0, .003, 1.64])) * np.array([1.0, 1.06, 1.0]) + np.array([0, -.035, 1.665])
    else: Z = (P - np.array([0, .003, 1.64])) * np.array([1.0, 1.06, 1.0]) + np.array([0, -.035, 1.668])
    setze(o, Z)


def schild():
    """Rundschild: 32 Segmente, gewölbt, Eisenrand und Buckel; Mitte im Ursprung, Außenseite +z, liegt am linken Unterarm"""
    SEG = 40
    def lathe(prof, n, name):
        V, F = [], []
        for r, z in prof:
            for j in range(n): a = 2 * math.pi * j / n; V.append((r * math.cos(a), r * math.sin(a), z))
        for i in range(len(prof) - 1):
            for j in range(n): F.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
        me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); me.validate(); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
        for p in me.polygons: p.use_smooth = True
        return o
    # Spielnetz: Rückseite, Rand, Wölbung, Buckel
    s = lathe([(.005, -.012), (.302, -.030), (.313, -.022), (.312, -.010), (.300, -.003), (.19, .020), (.092, .033), (.086, .040), (.060, .068), (.032, .081), (.004, .086)], SEG, 'spiel')
    h = lathe([(.02, -.012), (.27, -.030), (.305, -.030), (.314, -.020), (.312, -.010), (.300, -.003), (.281, -.003), (.278, -.007), (.274, -.006), (.23, .010), (.18, .021), (.13, .029), (.092, .033), (.090, .039), (.080, .040), (.072, .052), (.055, .070), (.03, .081), (.004, .085)], 144, 'hoch')
    w, hh = 1024, 1024; yy, xx = np.mgrid[0:hh, 0:w]; X = (xx + .5) / w * .64 - .32; Y = (yy + .5) / hh * .64 - .32; R = np.hypot(X, Y); A = np.arctan2(Y, X); C = np.zeros((hh, w, 3)); M = np.zeros((hh, w, 3))
    # bemaltes Holz: vier Felder im Wechsel der beiden Farben, Bretterfugen, Kratzer, Nägel am Rand
    rng = np.random.default_rng(7); br = np.floor((X + .32) / .053); fu = np.abs(((X + .32) / .053) % 1 - .5) * 2; ma = np.zeros_like(R)
    for q in range(7): ma += np.sin(Y * (23 + 31 * q) + br * 9.1 * (q + 1) + 3 * np.sin(X * 40 + q)) / (q + 2)
    g = .5 * (1 + .10 * ma) * (.93 + .14 * rng.random(8)[np.clip(br, 0, 7).astype(int)]) * (1 - .55 * sm(.93, .99, fu)); fe = np.clip(.5 + np.sign(X * Y) * np.minimum(np.abs(X), np.abs(Y)) / .014, 0, 1); C[:] = g[..., None]
    kr = np.zeros_like(R)   # Kratzer und Hiebkerben: kurze schräge Striche statt Punktrauschen
    for _ in range(15): cx, cy = rng.uniform(-.27, .27, 2); w0 = rng.uniform(0, math.pi); ln, br2 = rng.uniform(.015, .07), rng.uniform(.0012, .0032); dx, dy = X - cx, Y - cy; kr = np.maximum(kr, (1 - sm(br2 * .5, br2, np.abs(-dx * math.sin(w0) + dy * math.cos(w0)))) * (1 - sm(ln * .7, ln, np.abs(dx * math.cos(w0) + dy * math.sin(w0)))))
    ab = kr * .5; C = C * (1 - ab)[..., None] + np.array([.10, .055, .03]) * ab[..., None]; 
    st = np.clip(.5 + np.maximum(R - .2765, .0915 - R) / .012, 0, 1); e = np.array([.17, .18, .20]); q = np.clip(.5 + (st - .5) * 5, 0, 1)[..., None]; C = C * (1 - q) + e * (.8 + .4 * rng.random((hh, w)))[..., None] * q; M[..., 0] = fe * (1 - st); M[..., 1] = .5 + .5 * (1 - fe) * (1 - st); M[..., 2] = st; na = (np.abs(R - .291) < .009) & (np.abs(((A / (2 * math.pi) * 18) % 1) - .5) < .055); C[na] = (.42, .43, .46)
    me = h.data; me.uv_layers.new(name='uv'); VI = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', VI); P = ecken(h)[VI]; U = np.stack([(P[:, 0] + .32) / .64, 1 - (P[:, 1] + .32) / .64], 1); uv_setzen(h, U); h.data.materials.append(stoff('sch', C.astype(np.float32), M.astype(np.float32), 0))
    # Rückseite dunkles Holz
    m2 = stoff('hin', (.075, .045, .026), (0, .5, 0), 0); h.data.materials.append(m2)
    for p in h.data.polygons:
        if p.index < 144: p.material_index = 1
    P = ecken(s); n = SEG; me = s.data; me.uv_layers.new(name='uv'); U = np.zeros((len(me.loops), 2))
    for p in me.polygons:
        ring = p.index // n
        for l in p.loop_indices:
            v = P[me.loops[l].vertex_index]; r = np.hypot(v[0], v[1])
            if ring == 0: U[l] = (.93 + v[0] * .22, .07 + v[1] * .22)      # Rückseite klein in der Ecke
            else: U[l] = (.5 + v[0] * 1.55, .5 + v[1] * 1.55)
    uv_setzen(s, U); names = 'J_Bip_L_LowerArm'
    for o in (h, s): alles_an(o, names); o.data.attributes.new('statur', 'FLOAT_VECTOR', 'POINT')
    return h, s


def weich(a, r):
    for ax in (0, 1):
        for _ in range(r * 2): a = .5 * a + .25 * (np.roll(a, 1, ax) + np.roll(a, -1, ax))
    return a


def kopf(k, n):
    """Kopf und Hals, kurzes Haar als Wulst auf der Kopfhaut; vier verschieden geformte Gesichter in vier Kacheln (gleiche Dreiecke, eigener Versatz je Ecke)"""
    h = koerper(True); gelenke(); P = ecken(h); nur(h, (P[:, 2] > 1.44) & (np.abs(P[:, 0]) < .16)); schnitt(h, (0, 0, 1.468), (0, 0, -1)); haar = welt(lade(W + 'hair_m_rogue_crop_hat_male.glb')[0]); hv = ecken(haar)
    bvh = BVHTree.FromPolygons([tuple(v) for v in hv], [tuple(p.vertices) for p in haar.data.polygons]); mitte = np.array([0, KN['C_Head'][1] + .02, 1.68]); H0 = ecken(h); print('Kopf', H0.min(0), H0.max(0), KN['C_Head'], flush=True); FH = [form_von(h, i) for i in range(4)]
    s = kopie(h, 'spiel'); nur_sichtbar(s, .03, None, 0, lambda C: C[:, 2] < 1.52); reduziere(s, n, lambda P: .18 + .72 * sm(.015, .06, P[:, 1] - mitte[1]) * sm(1.555, 1.59, P[:, 2]) * (1 - sm(1.74, 1.78, P[:, 2]))); P = ecken(s); Q = P.copy(); hn = np.zeros(len(P))
    for i, p in enumerate(P):
        d = p - mitte; L = np.linalg.norm(d); d /= L; hit = bvh.ray_cast(Vector(mitte + d * .5), Vector(-d), .5)
        if hit[0] is not None:
            r = np.linalg.norm(np.array(hit[0]) - mitte)
            if L - .004 < r < L + .035: Q[i] = mitte + d * (r - .001); hn[i] = 1
    setze(s, Q); uv_zylinder(s, mitte); in_kachel(s, k); names, Qg, D = uebertrage(s, h); bilder = {}; FS = [naechste(P, H0, f) for f in FH]; FR = [naechste(hv, H0, f, 2) for f in FH]
    nv = np.empty(len(P) * 3); s.data.vertices.foreach_get('normal', nv); nv = nv.reshape(-1, 3); KT = np.array([e.vertices[:] for e in s.data.edges]); BH = np.zeros((4, len(P)))
    hc = lin(lies(W + 'hair_m_rogue_crop_col.webp')[..., :3]); hl = np.clip(hc @ np.array([.2126, .7152, .0722]) / .2, .25, 2.2)[..., None]
    bt = lies(W + 'beard_tex.webp'); hm = h.data.materials[0]; Cn = hm.node_tree.nodes[hm['c']]; w0, h0 = Cn.image.size; a = np.empty(w0 * h0 * 4, np.float32); Cn.image.pixels.foreach_get(a); basis = a.reshape(h0, w0, 4)[::-1][..., :3].copy()
    for gi, g in enumerate(GESICHTER):
        q = [kopie(h, 'q'), kopie(haar, 'hq')]; setze(q[0], H0 + FH[gi]); setze(q[1], hv + FR[gi]); setze(s, Q + FS[gi]); q[0].data.materials.clear(); C = basis * np.array(g['haut']); q[0].data.materials.append(stoff('haut%d' % gi, C.astype(np.float32), np.zeros(C.shape, np.float32) + np.array([0, .5, 0], np.float32), 0)); hcol = hexl(g['haar']); q[1].data.materials.clear(); q[1].data.materials.append(stoff('haar%d' % gi, (hl * hcol).astype(np.float32), np.zeros(hl.shape[:2] + (3,), np.float32) + np.array([0, .5, 0], np.float32), 0))
        if g['bart']:
            b = welt(lade(W + 'beard_' + g['bart'] + '_male.glb')[0]); bv = ecken(b); setze(b, bv + naechste(bv, H0, FH[gi], 2)); BH[gi] = barthoehe(s, nv, KT, b); FS[gi] = FS[gi] + nv * BH[gi][:, None]; setze(s, Q + FS[gi]); st = (bt[..., 1:2] * .75 + .25) * (bt[..., 2:3] * .5 + .6); b.data.materials.clear(); M = np.zeros(bt.shape[:2] + (3,), np.float32); M[..., 0] = 1; M[..., 1] = bt[..., 1]; b.data.materials.append(stoff('bart%d' % gi, (st * hcol).astype(np.float32), M, 0)); ohne = backe([(eins([kopie(x, 'o') for x in q], 'ohne'), s)], k, .016); bpy.data.objects.remove(bpy.data.objects['ohne']); q.append(b)
        hoch = eins(q, 'hoch'); B = backe([(hoch, s)], k, .016)
        if g['bart']: a = B['m'][..., 0]; a = weich(a, 2) * a; a = (sm(.42, .72, a + (B['m'][..., 1] - .5) * .5) * .93)[..., None]; B['c'] = ohne['c'] * (1 - a) + B['c'] * a; B['m'] = B['m'] * 0 + np.array([0, .5, 0], np.float32); B['bart'] = a[..., 0]
        for w in B: bilder[f'{w}{gi}' if gi else w] = B[w]
        bpy.data.objects.remove(hoch)
    setze(s, Q); bilder['haarig'] = hn; sichere('kopf', s, bilder, names, Qg, D, formen=FS)


def barthoehe(s, nv, K, b):
    """Wie weit der Bart vor der Haut steht (m je Ecke), an den Rändern weich auslaufend"""
    bvh = strahl([b]); P = ecken(s); H = np.zeros(len(P))
    for i, p in enumerate(P):
        if p[1] < -.01 or p[2] > 1.66: continue
        n = Vector(nv[i]); t = bvh.ray_cast(Vector(p) + n * .03, -n, .032)
        if t[0] is not None: H[i] = min(max(.03 - t[3], 0), .014)
    c = np.maximum(np.bincount(K.ravel(), minlength=len(P)), 1)
    for _ in range(2): S = np.zeros(len(P)); np.add.at(S, K[:, 0], H[K[:, 1]]); np.add.at(S, K[:, 1], H[K[:, 0]]); H = .5 * H + .5 * S / c
    print('  Barthöhe (mm)', round(float(H.max()) * 1000, 1), (H > .001).sum(), 'Ecken', flush=True); return H * .8


def bart(k):
    """Zopf mit schwarzem Band im Nacken (Gesichter 0 und 3): sichtbar nur am passenden Kopf"""
    h = koerper(True); gelenke(); P = ecken(h); nur(h, P[:, 2] > 1.38); tops = [kleid(t) for t in ('top_waffenrock', 'top_gehrock')]; bvh = strahl([h] + tops); paare = []; wer = []; Z0, LG = 1.612, .205
    ruck = [bvh.ray_cast(Vector((0, -.7, Z0 - LG * i / 40)), Vector((0, 1, 0)), 1.2)[0] for i in range(41)]; Y0 = np.array([q[1] if q is not None else np.nan for q in ruck]); Y0 = np.where(np.isnan(Y0), np.nanmin(Y0), Y0); Y0 = np.minimum.accumulate(Y0); Y0 = np.convolve(np.pad(Y0, 4, 'edge'), np.ones(9) / 9, 'valid')
    for t in tops: bpy.data.objects.remove(t)
    radius = lambda t: (.0150 - .0045 * t) * (1 - .9 * float(sm(.86, 1.0, t))) * (1 - .25 * math.exp(-((t - .17) / .05) ** 2))
    def strang(t): return np.array([0, float(np.interp(t, np.linspace(0, 1, 41), Y0)) - radius(t) * (.55 + .5 * float(sm(0, .2, t))), Z0 - LG * t])
    for gi in (0, 3):
        def rohr(RING, n, fein):
            V, F = [], []
            for i in range(n + 1):
                t = i / n; c = strang(t); r = radius(t)
                for j in range(RING): a = 2 * math.pi * j / RING; q = r * (1 + (.14 * math.sin(a * 7 + t * 9) + .05 * math.sin(a * 17 - t * 13) if fein else 0)); V.append(c + np.array([q * 1.2 * math.cos(a), q * math.sin(a), 0]))
            for i in range(n): F += [(i * RING + j, (i + 1) * RING + j, (i + 1) * RING + (j + 1) % RING, i * RING + (j + 1) % RING) for j in range(RING)]
            nz = len(F); m = strang(.17) + np.array([0, -.013, 0])   # Schleife: zwei Schlaufen, zwei Enden
            for sx, lx, lz, dreh in ((1, .024, .011, .25), (-1, .024, .011, .25), (1, .0065, .034, -.35), (-1, .0065, .034, -.35)):
                RR, NN = (20, 12) if fein else (8, 5); b = len(V); zz = m + (np.array([sx * .020, 0, .004]) if lx > lz else np.array([sx * .012, 0, -.030]))
                for i in range(NN + 1):
                    for j in range(RR): p1, p2 = math.pi * i / NN, 2 * math.pi * j / RR; q = np.array([lx * math.sin(p1) * math.cos(p2), .0055 * math.sin(p1) * math.sin(p2), lz * math.cos(p1)]); w = dreh * sx; V.append(zz + np.array([q[0] * math.cos(w) - q[2] * math.sin(w), q[1], q[0] * math.sin(w) + q[2] * math.cos(w)]))
                F += [(b + i * RR + j, b + (i + 1) * RR + j, b + (i + 1) * RR + (j + 1) % RR, b + i * RR + (j + 1) % RR) for i in range(NN) for j in range(RR)]
            o = netz('zopf%d' % gi, V, F, tuple(hexl(GESICHTER[gi]['haar']) * .9), (0, .5, 0)); o.data.materials.append(stoff('band', (.012, .011, .013), (0, .5, 0), 0)); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
            for p in o.data.polygons:
                p.use_smooth = True; t = (Z0 - p.center.z) / LG; breit = abs(p.center.x) > .019 or p.center.y < strang(min(max(t, 0), 1))[1] - .0135
                if .12 < t < .22 or (.02 < t < .45 and breit): p.material_index = 1
            return wie(o, h, 'J_Bip_C_Neck')
        paare.append((rohr(48, 48, True), rohr(9, 10, False))); wer.append(gi)
    zahlen = [len(s.data.polygons) for _, s in paare]; ne = [len(s.data.vertices) for _, s in paare]; hoch = eins([kopie(x, 'h') for x, _ in paare], 'hoch_alles'); s = eins([y for _, y in paare], 'spiel'); uv_seiten(s, .006); in_kachel(s, k); names, Q, D = uebertrage(s, hoch); einzeln = zerlege(s, zahlen); hoch.hide_render = True; B = backe(list(zip([x for x, _ in paare], einzeln)), k, .008, s); sichere('bart', s, B, names, Q, D, nur_fuer=np.repeat(wer, ne))


todo = [a for a in args if not a.startswith('--') and a != 'alle'] or list(KACHEL)
for t in todo: teil(t)
