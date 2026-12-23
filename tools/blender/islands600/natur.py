# Insel-Kit 6.0 – NATUR-Familie: Sculpt (Abstandsfeld → dichtes Netz) → Low-Poly → UV → Atlas backen (Farbe, Normalen, AO, Rauheit)
#   natur form [ids]        Sculpt + Low-Poly (Zwischenstand in qa_tmp/…/c/kit/natur/<id>.npz), --bild rendert den Sculpt
#   natur atlas [kalk|basalt]   UV, gemeinsames Packen, Backen → natur/<atlas>_{c,n,orm}.png und raw/<id>.glb (lod0) + meta/<id>.json
#   natur bild [ids]        Vorschau der fertigen Stufen mit gebackenem Atlas (nach tools/islands600/lods.mjs)
import bpy, bmesh, os, json, math, time, sys, struct
import numpy as np
from felsform import FORMEN, G, sm, rng
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'))
OUT = os.path.join(ROOT, 'qa_tmp', '600_aaa_masterwork', 'c', 'kit'); WORK = os.path.join(OUT, 'natur'); SRC = os.path.join(OUT, 'src')
ZIEL = 5900; f32 = np.float32
to_b = lambda a: np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1)          # Spiel → Blender
to_g = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)


# ---------------------------------------------------------------- Sculpt
def sample(g, V, P):
    q = (P - g.lo) / g.h; n = np.array(g.n) - 2; i = np.clip(np.floor(q).astype(int), 0, n); t = np.clip(q - i, 0, 1).astype(f32); r = 0
    V = np.broadcast_to(V, g.n)
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): r = r + V[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c] * (t[:, 0] if a else 1 - t[:, 0]) * (t[:, 1] if b else 1 - t[:, 1]) * (t[:, 2] if c else 1 - t[:, 2])
    return r


def polygonize(g, A):
    import openvdb
    v = openvdb.FloatGrid(9.0); v.copyFromArray(np.clip(A, -3, 3).astype(np.float64) if False else np.clip(A, -3, 3)); v.transform = openvdb.createLinearTransform(voxelSize=g.h)
    p, t, q = v.convertToPolygons(isovalue=0.0, adaptivity=0.0); p = np.asarray(p, f32) + g.lo; q = np.asarray(q).reshape(-1, 4); t = np.asarray(t).reshape(-1, 3)
    F = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]], t]).astype(np.int64)
    # Ausrichtung: Normalen müssen zur steigenden Feldseite zeigen
    a, b, c = p[F[:, 0]], p[F[:, 1]], p[F[:, 2]]; n = np.cross(b - a, c - a); m = (a + b + c) / 3; L = np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; n /= L
    if np.median(sample(g, A, m + n * g.h) - sample(g, A, m - n * g.h)) < 0: F = F[:, ::-1]
    return p, F


def groesster(p, F, ab=0.4):
    """nur die großen zusammenhängenden Stücke (lava_rand hat zwei) (Union-Find über Eckpunkte, vektorisiert)"""
    lab = np.arange(len(p)); E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]]])
    for _ in range(400):
        m = np.minimum(lab[E[:, 0]], lab[E[:, 1]]); old = lab.copy(); np.minimum.at(lab, E[:, 0], m); np.minimum.at(lab, E[:, 1], m); lab = lab[lab]; lab = lab[lab]
        if np.array_equal(old, lab): break
    f = lab[F[:, 0]]; u, c = np.unique(f, return_counts=True); keep = np.isin(f, u[c > c.max() * ab]); return F[keep], len(u)


def verdichten(p, F):
    u, inv = np.unique(F.ravel(), return_inverse=True); return p[u], inv.reshape(-1, 3)


def mesh(name, p, F, smooth=True):
    me = bpy.data.meshes.new(name); me.vertices.add(len(p)); me.vertices.foreach_set('co', to_b(p).astype(f32).ravel()); n = len(F) * 3
    me.loops.add(n); me.loops.foreach_set('vertex_index', F.astype(np.int32).ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, n, 3, dtype=np.int32)); me.polygons.foreach_set('loop_total', np.full(len(F), 3, dtype=np.int32))
    me.update(); me.validate(); me.polygons.foreach_set('use_smooth', np.full(len(me.polygons), smooth)); return me


def lesen(me):
    p = np.empty(len(me.vertices) * 3, f32); me.vertices.foreach_get('co', p); me.calc_loop_triangles(); t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', t); return to_g(p.reshape(-1, 3)), t.reshape(-1, 3).astype(np.int64)


def vnormal(p, F):
    a, b, c = p[F[:, 0]], p[F[:, 1]], p[F[:, 2]]; n = np.cross(b - a, c - a); N = np.zeros_like(p)
    for i in range(3): np.add.at(N, F[:, i], n)
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)


def lerp3(a, b, t): return a + (b - a) * t[:, None]


def farbe_kalk(g, A, c, p, N):
    """Eckpunktfarbe (linear) + Masken: Moos, Nässe, Rauheit"""
    s = lambda V: sample(g, V, p); y = p[:, 1]; mulde = s(g.blur(A, 0.22) - A); grob = s(g.blur(A, 0.6) - A)           # < 0 = Kante, > 0 = Kehle
    bank, block, fuge = s(c['bank']), s(c['block']), np.clip(s(c['fuge']), 0, 1)
    creme, ocker, grau = np.array((0.56, 0.455, 0.305), f32), np.array((0.50, 0.355, 0.200), f32), np.array((0.40, 0.355, 0.285), f32)
    C = lerp3(np.tile(creme, (len(p), 1)), ocker, sm(0.45, 0.95, bank) * 0.85); C = lerp3(C, grau, sm(0.40, 0.08, bank) * 0.8); C = C * (0.86 + 0.28 * block)[:, None]
    fl = s(g.fbm((3.4, 2.6, 3.4), 3, 0.55, seed='farb')); C = lerp3(C, np.array((0.50, 0.335, 0.185), f32), sm(0.7, 2.0, fl) * 0.6); C = lerp3(C, np.array((0.34, 0.325, 0.30), f32), sm(0.6, 2.0, -fl) * 0.55)
    # dunkle Wasserläufer unter Kanten
    st = s(g.nz((0.55, 7.0, 0.55), 'streif')); C = C * (1 - 0.42 * sm(0.7, 1.9, st) * sm(0.35, -0.3, N[:, 1]))[:, None]
    C = C * np.clip(1.0 - 3.0 * np.clip(mulde, 0, 0.2) - 0.9 * np.clip(grob, 0, 0.35) + 2.2 * np.clip(-mulde, 0, 0.09), 0.34, 1.24)[:, None]; C = C * (1 - 0.52 * fuge * sm(-0.02, 0.05, mulde))[:, None]
    # nasser Fuß mit Algenband
    rn = s(g.fbm((2.2, 1.0, 2.2), 3, 0.6, seed='nass')); nass = sm(1.75, 0.55, y + 0.42 * rn); C = lerp3(C, C * np.array((0.36, 0.40, 0.37), f32), nass); alg = np.exp(-((y - 1.25 + 0.35 * rn) / 0.42) ** 2); C = lerp3(C, np.array((0.115, 0.135, 0.050), f32), alg * 0.62 * sm(-0.8, 0.8, s(g.nz(0.8, 'alg'))))
    # Moos und Gras auf Oberseiten, Flechten
    mo = s(g.fbm(1.9, 3, 0.6, seed='moos')); moos = sm(0.52, 0.86, N[:, 1] + 0.16 * mo) * sm(1.9, 3.2, y + 0.4 * mo) * sm(-1.5, -0.1, mo + 0.5)
    fle = sm(1.15, 1.65, s(g.fbm(0.55, 2, 0.6, seed='flecht'))) * sm(1.5, 2.6, y) * 0.55 * (1 - moos); C = lerp3(C, np.array((0.50, 0.47, 0.30), f32), fle)
    if 'innen' in c: inn = np.clip(s(c['innen']), 0, 1); C = C * (1 - 0.62 * inn)[:, None]; moos = moos * (1 - inn); 
    rauh = 0.88 - 0.42 * nass - 0.10 * alg
    return np.clip(C, 0.012, 0.95), np.clip(moos, 0, 1), np.clip(rauh, 0.3, 1), np.clip(sm(-0.8, 0.8, s(g.nz(4.0, 'mix'))), 0, 1)


def farbe_basalt(g, A, c, p, N):
    s = lambda V: sample(g, V, p); y = p[:, 1]; mulde = s(g.blur(A, 0.14) - A); grob = s(g.blur(A, 0.5) - A); n = len(p)
    asche, dunkel, blau, rost = [np.array(v, f32) for v in ((0.250, 0.238, 0.222), (0.098, 0.092, 0.087), (0.112, 0.114, 0.120), (0.30, 0.135, 0.058))]
    C = np.tile(dunkel, (n, 1)); fl = s(g.fbm((2.6, 3.4, 2.6), 3, 0.55, seed='farb')); C = lerp3(C, blau, sm(-0.3, 1.2, fl)); fuge = np.zeros(n)
    if 'trommel' in c: T = s(c['trommel']); C = C * (0.72 + 0.62 * T)[:, None]; fuge = np.clip(s(c['fuge']), 0, 1); C = lerp3(C, asche, np.clip(s(c['kopf']), 0, 1) * 0.55 * sm(0.4, 0.8, N[:, 1]))
    sl = np.clip(s(c['schlacke']), 0, 1) if 'schlacke' in c else np.zeros(n)
    ro = s(g.fbm((1.3, 1.9, 1.3), 3, 0.6, seed='rost')); C = lerp3(C, rost, sm(0.75, 1.8, ro + 0.9 * sl - 0.3) * (0.50 + 0.25 * sl)); C = lerp3(C, asche * 1.25, sm(0.55, 0.95, N[:, 1] + 0.12 * ro) * (0.42 + 0.1 * sl))
    C = lerp3(C, np.array((0.36, 0.30, 0.13), f32), sm(1.35, 1.9, s(g.fbm(0.6, 2, 0.6, seed='fle'))) * sm(1.2, 2.6, y) * 0.40 * (1 - sl))
    C = C * np.clip(1.0 - 4.2 * np.clip(mulde, 0, 0.14) - 0.8 * np.clip(grob, 0, 0.4) + 4.0 * np.clip(-mulde, 0, 0.09), 0.30, 1.40)[:, None]; C = C * (1 - 0.55 * fuge * sm(-0.02, 0.03, mulde))[:, None]
    rn = s(g.fbm((2.0, 0.9, 2.0), 3, 0.6, seed='nass')); nass = sm(1.45, 0.45, y + 0.35 * rn) * (0 if FORMEN[g.id]['art'] == 'saum' else 1); C = lerp3(C, C * np.array((0.45, 0.48, 0.46), f32), nass)
    if 'glut' in c: C = C * (1 - 0.35 * np.clip(s(c['glut']), 0, 1))[:, None]
    mo = s(g.fbm(1.5, 3, 0.6, seed='moos')); moos = 0.7 * sm(0.62, 0.92, N[:, 1] + 0.14 * mo) * sm(0.2, 1.1, mo) * sm(1.8, 3.0, y) * (0 if FORMEN[g.id]['art'] == 'saum' else 1)
    return np.clip(C, 0.008, 0.9), np.clip(moos, 0, 1), np.clip(0.80 - 0.40 * nass + 0.08 * sl, 0.3, 1), np.clip(np.maximum(sl, sm(0.3, 1.4, ro) * 0.7), 0, 1)


def grundriss(g, A):
    """Belegung im Grundriss (Höhen 0,15 … 2,0 m) und Oberkante je Zelle für die Kollision"""
    y = g.ax[1]; fest = A < 0; band = fest[:, (y > 0.15) & (y < 2.0), :].any(1); top = np.where(fest.any(1), y[len(y) - 1 - fest[:, ::-1, :].argmax(1)], -9.0)
    return dict(band=band, top=top.astype(f32), gx=g.ax[0], gz=g.ax[2])


def _mm(A, r, op):
    """Kasten-Minimum/-Maximum über r Zellen je Achse"""
    for ax in range(3):
        B = A.copy()
        for k in range(1, r + 1):
            a = [slice(None)] * 3; b = [slice(None)] * 3; a[ax] = slice(k, None); b[ax] = slice(None, -k); a, b = tuple(a), tuple(b); op(B[a], A[b], out=B[a]); op(B[b], A[a], out=B[b])
        A = B
    return A


def huelle(g, A, art):
    """geschlossene, ruhige Hülle fürs Low-Poly: Spalten zu, dünne Fahnen weg (Schließen, Öffnen, Glätten)"""
    A = np.ascontiguousarray(np.broadcast_to(A, g.n)).astype(f32); r = max(1, int(round({'gruppe': 0.10, 'saum': 0.06, 'brocken': 0.07}.get(art, 0.21) / g.h))); q = max(1, int(round({'gruppe': 0.07, 'saum': 0.05, 'brocken': 0.05}.get(art, 0.13) / g.h)))
    A = _mm(_mm(A, r, np.minimum), r, np.maximum); A = _mm(_mm(A, q, np.maximum), q, np.minimum); return g.blur(A, g.h * (0.55 if art == 'gruppe' else 0.9))


def form(id, bild=False):
    t0 = time.time(); fo = FORMEN[id]; g, A, c = fo['bau'](); t1 = time.time(); p, F = polygonize(g, A); F, teile = groesster(p, F, 0.0015); p, F = verdichten(p, F); t2 = time.time()
    N = vnormal(p, F); C, moos, rauh, mix = (farbe_kalk if fo['atlas'] == 'kalk' else farbe_basalt)(g, A, c, p, N); t3 = time.time()
    # Low-Poly
    bpy.ops.wm.read_factory_settings(use_empty=True); p2, F2 = polygonize(g, huelle(g, A, fo['art'])); F2, _ = groesster(p2, F2); p2, F2 = verdichten(p2, F2); me = mesh('lo', p2, F2); o = bpy.data.objects.new('lo', me); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o
    boden = -3.0 if g.lo[1] < -2 else float(p[:, 1].min()); bm = bmesh.new(); bm.from_mesh(me)
    weg = [f for f in bm.faces if f.normal.z < -0.9 and f.calc_center_median().z < boden + 0.05]; bmesh.ops.delete(bm, geom=weg, context='FACES'); bm.to_mesh(me); bm.free()
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = ZIEL / max(1, len(me.polygons)); m.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d')
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.dissolve_degenerate(bm, dist=1e-4, edges=bm.edges[:]); bmesh.ops.triangulate(bm, faces=bm.faces[:])
    rest = set(bm.faces); insel = []                          # abgetrennte Krümel entfernen
    while rest:
        st = [rest.pop()]; tl = [st[0]]
        while st:
            for e in st.pop().edges:
                for f in e.link_faces:
                    if f in rest: rest.discard(f); st.append(f); tl.append(f)
        insel.append((sum(f.calc_area() for f in tl), tl))
    mx = max(a for a, _ in insel); bmesh.ops.delete(bm, geom=[f for a, tl in insel if a < 0.3 * mx for f in tl], context='FACES'); bm.to_mesh(me); bm.free()
    lp, lF = lesen(me); os.makedirs(WORK, exist_ok=True)
    np.savez(os.path.join(WORK, id + '.npz'), p=p, F=F.astype(np.int32), C=C.astype(f32), moos=moos.astype(f32), rauh=rauh.astype(f32), mix=mix.astype(f32), lp=lp, lF=lF.astype(np.int32), **grundriss(g, A))
    lo, hi = lp.min(0), lp.max(0)
    ed_ = np.sort(np.concatenate([lF[:, [0, 1]], lF[:, [1, 2]], lF[:, [2, 0]]]), 1); eu, ec_ = np.unique(ed_, axis=0, return_counts=True); print('  Topologie', id, 'Euler', len(np.unique(lF)) - len(eu) + len(lF), 'Randkanten', int((ec_ == 1).sum()), 'mehrfach', int((ec_ > 2).sum()))
    print('FORM', id, 'Gitter', g.n, 'Sculpt', len(F), 'Teile', teile, 'Low', len(lF), 'Kasten', np.round(lo, 2).tolist(), np.round(hi, 2).tolist(), 'Zeit', [round(x, 1) for x in (t1 - t0, t2 - t1, t3 - t2, time.time() - t3)], flush=True)
    if bild: sculpt_bild(id)


# ---------------------------------------------------------------- Oberfläche des Sculpts (Texturen dreiseitig, Eckpunktfarbe)
SATZ = {'kalk': (('rock_boulder_dry', 2.6), ('marble_cliff_03', 4.2), ('mossy_rock', 2.2)), 'basalt': (('dark_rock_02', 2.4), ('tiger_rock', 3.0), ('mossy_rock', 2.2))}
MITTEL = {}


def tex(name, sfx, cs):
    im = bpy.data.images.load(os.path.join(SRC, f'{name}_{sfx}_2k.jpg'), check_existing=True); im.colorspace_settings.name = cs
    if (name, sfx) not in MITTEL:
        a = np.empty(len(im.pixels), f32); im.pixels.foreach_get(a); a = a.reshape(-1, 4)[::7, :3]
        MITTEL[name, sfx] = a.mean(0) if cs == 'Non-Color' else (np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)).mean(0)
    return im


def fels_mat(atlas, tiefe=0.075):
    m = bpy.data.materials.new('fels_' + atlas); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); Nn, L = nt.nodes, nt.links
    def n(t, **k):
        x = Nn.new(t)
        for a, v in k.items(): setattr(x, a, v)
        return x
    geo = n('ShaderNodeNewGeometry'); at = {}
    for a in ('Col', 'moos', 'rauh', 'mix'): at[a] = n('ShaderNodeAttribute', attribute_name=a)
    def box(name, sfx, gr, cs, dreh=0.0):
        mp = n('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / gr,) * 3; mp.inputs['Rotation'].default_value = (0, 0, dreh); L.new(geo.outputs['Position'], mp.inputs[0])
        i = n('ShaderNodeTexImage', projection='BOX', projection_blend=0.28); i.image = tex(name, sfx, cs); L.new(mp.outputs[0], i.inputs[0]); return i
    def mixn(a, b, f, typ='RGBA'):
        x = n('ShaderNodeMix', data_type=typ); s = {'RGBA': (6, 7, 2), 'FLOAT': (2, 3, 0)}[typ]; L.new(f, x.inputs[0]); L.new(a, x.inputs[s[0]]); L.new(b, x.inputs[s[1]]); return x.outputs[s[2]]
    def vmul(a, b):
        x = n('ShaderNodeVectorMath', operation='MULTIPLY'); L.new(a, x.inputs[0])
        if isinstance(b, tuple): x.inputs[1].default_value = b
        else: L.new(b, x.inputs[1])
        return x.outputs[0]
    def mth(op, a, b=None, c=None):
        x = n('ShaderNodeMath', operation=op)
        for i, v in enumerate((a, b, c)):
            if v is None: continue
            if isinstance(v, (int, float)): x.inputs[i].default_value = v
            else: L.new(v, x.inputs[i])
        return x.outputs[0]
    A, B, M = SATZ[atlas]; col = []; hh = []; ro = []
    for q, (nm, gr) in enumerate((A, B, M)):
        d = box(nm, 'diff', gr, 'sRGB', 0.6 * q); mi = MITTEL[nm, 'diff']; col.append(vmul(d.outputs[0], tuple(float(1 / x) for x in mi)))
        e = box(nm, 'disp', gr, 'Non-Color', 0.6 * q); hh.append(mth('SUBTRACT', e.outputs[0], float(MITTEL[nm, 'disp'][0]))); r = box(nm, 'rough', gr, 'Non-Color', 0.6 * q); ro.append(mth('MULTIPLY', r.outputs[0], float(1 / MITTEL[nm, 'rough'][0])))
    f = at['mix'].outputs['Fac']; rock = mixn(col[0], col[1], f); h_ = mixn(hh[0], hh[1], f, 'FLOAT'); r_ = mixn(ro[0], ro[1], f, 'FLOAT')
    # Textur etwas entsättigen, damit die Lagenfarbe führt
    bw = n('ShaderNodeRGBToBW'); L.new(rock, bw.inputs[0]); cmb = n('ShaderNodeCombineColor'); [L.new(bw.outputs[0], cmb.inputs[i]) for i in range(3)]; half = n('ShaderNodeMix', data_type='RGBA'); half.inputs[0].default_value = 0.55; L.new(rock, half.inputs[6]); L.new(cmb.outputs[0], half.inputs[7])
    fels = vmul(half.outputs[2], at['Col'].outputs['Color']); mg = vmul(col[2], (0.112, 0.124, 0.046))
    mm = mth('MULTIPLY', at['moos'].outputs['Fac'], 1.6); mm = mth('ADD', mm, mth('MULTIPLY', h_, -0.9)); ss = n('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP'); L.new(mm, ss.inputs[0]); ss.inputs[1].default_value = 0.42; ss.inputs[2].default_value = 0.80; mk = ss.outputs[0]
    aus = mixn(fels, mg, mk); hoehe = mixn(h_, hh[2], mk, 'FLOAT'); rr = mth('MULTIPLY', r_, at['rauh'].outputs['Fac']); rrn = n('ShaderNodeMix', data_type='FLOAT'); L.new(mk, rrn.inputs[0]); L.new(rr, rrn.inputs[2]); rrn.inputs[3].default_value = 0.94
    bu = n('ShaderNodeBump'); bu.inputs['Distance'].default_value = tiefe; bu.inputs['Strength'].default_value = 1.0; L.new(hoehe, bu.inputs['Height'])
    pr = n('ShaderNodeBsdfPrincipled'); L.new(aus, pr.inputs['Base Color']); L.new(rrn.outputs[0], pr.inputs['Roughness']); L.new(bu.outputs[0], pr.inputs['Normal'])
    ec, er = n('ShaderNodeEmission'), n('ShaderNodeEmission'); L.new(aus, ec.inputs[0]); L.new(rrn.outputs[0], er.inputs[0]); o = n('ShaderNodeOutputMaterial'); L.new(pr.outputs[0], o.inputs[0])
    def waehle(was): L.new({'bsdf': pr, 'farbe': ec, 'rauh': er}[was].outputs[0], o.inputs[0])
    return m, waehle


def sculpt_obj(id, d, mat):
    me = mesh('hi_' + id, d['p'], d['F']); ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.concatenate([d['C'], np.ones((len(d['C']), 1), f32)], 1).ravel())
    for a in ('moos', 'rauh', 'mix'): x = me.attributes.new(a, 'FLOAT', 'POINT'); x.data.foreach_set('value', d[a])
    me.materials.append(mat); o = bpy.data.objects.new('hi_' + id, me); bpy.context.scene.collection.objects.link(o); return o


ANSICHT = {'wand': (0.45, 0.10), 'bogen': (0.42, 0.10), 'hoehle': (0.35, 0.13), 'nadel': (0.6, 0.10), 'brocken': (0.6, 0.22), 'gruppe': (0.5, 0.14), 'saum': (0.45, 0.42)}


def sculpt_bild(id):
    import preview as pv
    d = np.load(os.path.join(WORK, id + '.npz')); sc = pv.setup(40); mat, _ = fels_mat(FORMEN[id]['atlas']); sculpt_obj(id, d, mat); lo, hi = d['lp'].min(0), d['lp'].max(0); pv.man(float(hi[0]) + 0.9, float(hi[2]) * 0.6)
    az, el = ANSICHT[FORMEN[id]['art']]; a, b = [float(lo[0]), 0, float(lo[2])], [float(x) for x in hi]; os.makedirs(os.path.join(OUT, 'prev'), exist_ok=True)
    with pv.gpu_slot():
        e, t = pv.fit_view(a, b, az, el, 36, 1100 / 900); pv.shot(os.path.join(OUT, 'prev', id + '_s.jpg'), e, t, 1100, 900, 36)


def ids_von(a, welle=None):
    ids = [x for x in a if not x.startswith('--')]; ids = list(FORMEN) if not ids or ids == ['alle'] else ids
    if ids in (['welle1'], ['welle2']): ids = [i for i in FORMEN if FORMEN[i]['welle'] == int(ids[0][-1])]
    if ids and ids[0] in ('kalk', 'basalt'): ids = [i for i in FORMEN if FORMEN[i]['atlas'] in ids]
    return ids


def main(a):
    was, rest = (a[0], a[1:]) if a else ('form', [])
    if was == 'form':
        for id in ids_von(rest): form(id, '--bild' in rest)
    else:
        import natur_atlas; getattr(natur_atlas, was)(rest)
