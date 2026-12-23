# Massentruppen 6.0: gröbere Entfernungsstufen, die auch aus der Nähe heil aussehen. Aufruf (nach packe.py, vor pack.mjs):
#   blender --background --factory-startup -t 6 --python tools/troops600/stufen.py
# Uniformen bestehen aus vielen Lagen mit freien Rändern. Stufe 1 faltet diese Fläche zusammen; Stufe 2 und 3 entstehen aus einer geschlossenen Außenhaut
# (Raster, weiche Fläche, zurück auf das Vorbild gelegt). Danach bekommt jede Fläche das Bild EINER Insel des feinen Netzes: Ecken, die es dort gibt, werden
# wiederverwendet, sonst entsteht eine neue Ecke mit dem nächsten Bildpunkt der Insel – so verzieht sich nie ein Bild über einen Schnitt hinweg.
import bpy, sys, os, json, time, numpy as np
from mathutils.kdtree import KDTree
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')).replace('\\', '/') + '/'
q = open(ROOT + 'tools/blender/build_troops600.py', encoding='utf8').read(); q = q[:q.index('todo = [a for a in args')]; __file__ = ROOT + 'tools/blender/build_troops600.py'; exec(compile(q, __file__, 'exec'))
WERK = ROOT + 'qa_tmp/600_aaa_masterwork/f/troops/'; J = json.load(open(WERK + 'roh.json')); B = open(WERK + 'roh.bin', 'rb').read()
arr = lambda a, d, w: np.frombuffer(B, d, a[1] // np.dtype(d).itemsize, a[0]).reshape(-1, w)
# Zielzahlen je Teil: Anteil (< 1) oder Dreiecke
ZIEL = {'rumpf': (.36, 2500, 730), 'hut': (.5, 260, 110), 'bart': (.4, 90, 36), 'hand': (.4, 200, 72)}


def netz_aus(P, T, name='x'):
    me = bpy.data.meshes.new(name); me.from_pydata(P.tolist(), [], T.tolist()); me.validate(); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def dreiecke(o):
    me = o.data; me.calc_loop_triangles(); T = np.empty(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get('vertices', T); return ecken(o), T.reshape(-1, 3)


def falten(o, n):
    for _ in range(4):
        t = tris(o)
        if t <= n * 1.03: break
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = n / t; m.use_collapse_triangulate = True; wahl(o); bpy.ops.object.modifier_apply(modifier='d')
    return o


def inseln(T, n):
    par = np.arange(n)
    while True:
        m = par[T].min(1); neu = par.copy(); np.minimum.at(neu, T.ravel(), np.repeat(m, 3)); neu = neu[neu]
        if (neu == par).all(): return par
        par = neu


def setze_an(V, D, Q, W, weit):
    """Ecken der groben Fläche auf die nächste feine Ecke gleicher Blickrichtung setzen: dort gibt es Bild, Knochen und Relief schon (keine neue Ecke nötig)"""
    norm = lambda P, T: (lambda n: n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12))((lambda n, g: (np.add.at(n, T.ravel(), np.repeat(g, 3, 0)), n)[1])(np.zeros_like(P), np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])))
    kd = KDTree(len(Q)); [kd.insert(p, i) for i, p in enumerate(Q.tolist())]; kd.balance(); NQ, NV = norm(Q, W), norm(V, D); V = V.copy(); benutzt = {}
    for v in np.unique(D):
        best = min(((d + .012 * (1 - float(NQ[i] @ NV[v])), d, i) for _, i, d in kd.find_n(V[v].tolist(), 12)), default=None)
        if best and best[1] < weit and benutzt.setdefault(best[2], v) == v: V[v] = Q[best[2]]
    return V, D


def bebildern(V, D, src, M, neu, nr, aussen):
    """Flächen (V, D) mit den Inseln des feinen Netzes `src` bebildern; Rückgabe: Ecken-Nummern"""
    P, N, U, JW, St = M; lab = inseln(src, len(P)); li = lab[src[:, 0]]; bvh = BVHTree.FromPolygons(P.tolist(), src.tolist()); SN = np.cross(P[src[:, 1]] - P[src[:, 0]], P[src[:, 2]] - P[src[:, 0]]); GR = np.linalg.norm(SN, axis=1); SN /= np.maximum(GR, 1e-12)[:, None]; gross = {}; [gross.__setitem__(i, gross.get(i, 0) + g / 2) for i, g in zip(li, GR)]; FL = np.array([gross[i] for i in li]); klein = np.clip(1 - FL / (GR.sum() / 2 * .004), 0, 1) * .02 * (len(D) < 4000)   # Splitter-Inseln nur, wenn sonst nichts passt
    da = {}
    for i in np.unique(src): da.setdefault((P[i].tobytes(), lab[i]), []).append(i)
    dort = {}; [dort.setdefault(p, set()).add(l) for p, l in da]; zahl = [0, 0, 0]
    unter = {}; teil_ = {}
    def insel(i):
        if i not in unter: f = src[li == i]; unter[i] = BVHTree.FromPolygons(P.tolist(), f.tolist()); teil_[i] = f
        return unter[i], teil_[i]
    A = V[D]; C = A.mean(1); FN = np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]); FN /= np.maximum(np.linalg.norm(FN, axis=1, keepdims=True), 1e-12); VN = np.zeros_like(V); np.add.at(VN, D.ravel(), np.repeat(np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]), 3, 0)); VN /= np.maximum(np.linalg.norm(VN, axis=1, keepdims=True), 1e-12)
    haut = {}   # Knochen und Statur je Ort: gleich für alle Ecken an diesem Ort, sonst reißt die Naht beim Beugen
    def ort(v):
        if v not in haut: h = bvh.find_nearest(Vector(V[v])); f = src[h[2]]; w = f[np.argmin(np.linalg.norm(P[f] - V[v], axis=1))]; haut[v] = w
        return haut[v]
    aus = np.zeros_like(D); key = {}
    for k in range(len(D)):
        st = {}
        for a in (C[k], .6 * A[k, 0] + .4 * C[k], .6 * A[k, 1] + .4 * C[k], .6 * A[k, 2] + .4 * C[k]):
            best = None; p = Vector(a) + Vector(FN[k]) * aussen; rest = 2.2 * aussen
            while aussen:   # Außenhaut: was man an dieser Stelle von außen sieht (Splitter-Inseln übergehen)
                h = bvh.ray_cast(p, Vector(-FN[k]), rest)
                if h[0] is None: break
                if SN[h[2]] @ FN[k] > .15 and klein[h[2]] < .012: best = (.0005, li[h[2]]); break
                p = h[0] - Vector(FN[k]) * 2e-4; rest -= h[3] + 2e-4
            for r in () if best else (.012, .03, .08):
                for _, _, i, d in bvh.find_nearest_range(Vector(a), r):
                    c = float(SN[i] @ FN[k]); e = d + .02 * (1 - c) + (.2 if c < .1 else 0) + klein[i]
                    if best is None or e < best[0]: best = (e, li[i])
                if best and best[0] < .1: break
            if best is None: best = (1, li[bvh.find_nearest(Vector(a))[2]])
            st[best[1]] = st.get(best[1], 0) + 1.0 / (.004 + best[0])
        ins = max(st, key=st.get)
        # Inseln, die schon Ecken an diesen Orten haben, zuerst (keine doppelten Ecken); sie müssen aber auch wirklich unter der Fläche liegen
        nah = [dort.get(V[v].astype(np.float32).tobytes(), ()) for v in D[k]]; wahl_ = {i: sum(i in m for m in nah) for i in set().union(*nah)}; best = max((( z + (.5 if i == ins else 0) + min(st.get(i, 0) / st[ins], 1) * .4, i) for i, z in wahl_.items() if i in st or z == 3), default=None)
        if best and (best[1] in st or insel(best[1])[0].find_nearest(Vector(C[k]))[3] < .006): ins = best[1]
        t, f = insel(ins)
        for e in range(3):
            v = D[k, e]; g = da.get((V[v].astype(np.float32).tobytes(), ins))
            zahl[0 if g else 1] += 1
            if g and max(float(N[i, :3].astype(float) @ VN[v]) for i in g) < 90: g = None
            if g: aus[k, e] = max(g, key=lambda i: float(N[i, :3].astype(float) @ FN[k])); continue
            z = key.get((v, ins))
            if z is None:
                h = t.find_nearest(Vector(V[v])); w = f[h[2]]; a, b, c = P[w]; m = np.stack([b - a, c - a], 1); x = np.linalg.lstsq(m, np.array(h[0]) - a, rcond=None)[0]; x = np.clip(x, 0, 1); x /= max(1, x.sum()); u = (1 - x.sum()) * U[w[0]].astype(float) + x[0] * U[w[1]].astype(float) + x[1] * U[w[2]].astype(float); o = ort(v); n = VN[v] if VN[v] @ FN[k] > .2 else FN[k]
                z = key[(v, ins)] = nr + len(neu); neu.append((V[v], n, u, np.array([*JW[o, :3], JW[w[0], 3]]), St[o]))
            aus[k, e] = z
    print('   vorhandene Ecken', zahl[0], 'andere', zahl[1], 'Inseln', len(np.unique(li)), flush=True)
    return aus


aus = {}; blob = b''
def leg(a):
    global blob; a = np.ascontiguousarray(a); o = len(blob); blob += a.tobytes(); blob += b'\0' * (-len(blob) % 4); return [o, a.nbytes]


nurtyp = [x for x in args if x in J['typen']] or list(J['typen'])
for typ in nurtyp:
    t0 = time.time(); leer(); t = J['typen'][typ]; P = arr(t['P'], np.float32, 3); N = arr(t['N'], np.int8, 4); U = arr(t['U'], np.uint16, 2); JW = arr(t['JW'], np.uint16, 4); St = arr(t['St'], np.int8, 4); T = arr(t['T'], np.uint32, 3).astype(int); M = (P, N, U, JW, St); neu = []; teile = {}
    for name, _, _, f0, f1 in t['teile']:
        art = 'hut' if name.startswith('hut_') else name
        if art not in ZIEL: continue
        src = T[f0:f1]; uni, inv = np.unique(src, return_inverse=True); _, erst, w = np.unique(P[uni], axis=0, return_index=True, return_inverse=True); W = w.ravel()[inv.reshape(-1, 3)]; Q = P[uni][erst].astype(float); W = W[(W[:, 0] != W[:, 1]) & (W[:, 1] != W[:, 2]) & (W[:, 0] != W[:, 2])]; st = []
        for s in range(3):
            z = ZIEL[art][s]; z = int(z * len(src)) if z < 1 else z; o = netz_aus(Q, W)
            if s and art in ('rumpf', 'hut'):
                h = huelle([o], (.0085, .013)[s - 1] if art == 'rumpf' else (.006, .009)[s - 1], 'h'); bpy.data.objects.remove(o); o = h; glatt(o, 2, .4)
                bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
                falten(o, 14000 if art == 'rumpf' else 3000); nur_sichtbar(o, .03, None, 12)   # die Haut hat auch eine Innenseite: beim Zusammenfalten stiege sie sonst durch die Hose
            falten(o, z); V, D = dreiecke(o)
            if not s: V, D = setze_an(V, D, Q, W, .009)
            bpy.data.objects.remove(o); ar = np.linalg.norm(np.cross(V[D[:, 1]] - V[D[:, 0]], V[D[:, 2]] - V[D[:, 0]]), axis=1); D = D[ar > 1e-9]; st.append(leg(bebildern(V, D, src, M, neu, t['ecken'], ((.012, .02, .02)[s] if art == 'rumpf' else .012 if s else 0) if art in ('rumpf', 'hut') else 0).astype(np.uint32)))
        teile[name] = st; print('##', typ, name, len(src), '->', [x[1] // 12 for x in st], flush=True)
    cat = lambda i, d: np.array([x[i] for x in neu]).astype(d)
    n8 = np.zeros((len(neu), 4), np.int8); n8[:, :3] = np.round(cat(1, float) * 127); aus[typ] = dict(neu=len(neu), P=leg(cat(0, np.float32)), N=leg(n8), U=leg(np.clip(np.round(cat(2, float)), 0, 65535).astype(np.uint16)), JW=leg(cat(3, np.uint16)), St=leg(cat(4, np.int8)), teile=teile); print('##', typ, 'neue Ecken', len(neu), round(time.time() - t0, 1), 's', flush=True)
open(WERK + 'stufen.bin', 'wb').write(blob); json.dump(aus, open(WERK + 'stufen.json', 'w'))
