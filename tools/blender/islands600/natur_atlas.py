# Insel-Kit 6.0 – NATUR: UV-Karten, gemeinsames Packen, Backen in Cycles, Ausgabe lod0 + Kollision, Vorschau
import bpy, bmesh, os, json, math, time
import numpy as np
from natur import *
from kitlib import write_glb
GR = 4096; AUS = 2048
WERT = {'brocken': 1.35, 'gruppe': 1.0, 'saum': 1.15, 'nadel': 0.85, 'bogen': 0.95, 'hoehle': 0.95, 'wand': 1.0}


def karten(id, p, F):
    """Flächen zu wenigen, zusammenhängenden Karten zusammenfassen (nach geglätteter Richtung)"""
    a, b, c = p[F[:, 0]], p[F[:, 1]], p[F[:, 2]]; n = np.cross(b - a, c - a); ar = np.linalg.norm(n, axis=1) + 1e-9; m = (a + b + c) / 3; nn = n / ar[:, None]; art = FORMEN[id]['art']; nf = len(F)
    E = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); fi = np.tile(np.arange(nf), 3); o = np.lexsort((E[:, 1], E[:, 0])); E, fi = E[o], fi[o]; s = (E[1:] == E[:-1]).all(1); i0, i1 = fi[:-1][s], fi[1:][s]; el = np.linalg.norm(p[E[:-1][s][:, 0]] - p[E[:-1][s][:, 1]], axis=1)
    hinten = (m[:, 2] < -2.93) & (nn[:, 2] < -0.9) if art == 'wand' else np.zeros(nf, bool)
    S = n.copy()
    for _ in range(26):
        T = S * 1.0; ok = hinten[i0] == hinten[i1]; np.add.at(T, i0[ok], S[i1[ok]] * 0.6); np.add.at(T, i1[ok], S[i0[ok]] * 0.6); S = T / 2.2
    S /= np.linalg.norm(S, axis=1, keepdims=True) + 1e-9
    D = {'wand': [(0, 0.15, 1), (-1, 0, 0.1), (1, 0, 0.1), (0, 1, -0.2)]}.get(art, [(0, 0, 1), (0, 0, -1), (1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0)]); D = np.array(D, float); D /= np.linalg.norm(D, axis=1, keepdims=True)
    Q = S @ D.T
    if art == 'wand': Q[:, 3] -= 0.12
    if art in ('nadel', 'gruppe', 'brocken'): Q[:, 4] -= 0.10; Q[:, 5] -= 0.3
    lab = Q.argmax(1); inn = np.zeros(nf, bool)
    if art == 'hoehle': ctr = np.array((0, 1.5, -0.5)); inn = (((ctr - m) * S).sum(1) > 0) & (np.abs(m[:, 0]) < 7.2) & (m[:, 1] < 8.2) & (m[:, 2] < 6.0); lab = lab + 10 * inn
    unten = (m[:, 1] < -0.8) & ~hinten if art not in ('brocken', 'saum') else np.zeros(nf, bool); kl_ = hinten * 1 + unten * 2 + (inn & ~unten) * 4; lab = np.where(hinten, 99, lab + 40 * unten)
    def teile(lab):
        c = np.arange(nf); ok = lab[i0] == lab[i1]; x, y = i0[ok], i1[ok]
        while True:
            q = np.minimum(c[x], c[y]); old = c.copy(); np.minimum.at(c, x, q); np.minimum.at(c, y, q); c = c[c]; c = c[c]
            if np.array_equal(c, old): return np.unique(c, return_inverse=True)[1]
    ok = kl_[i0] == kl_[i1]                                   # Rückseite, Fuß unter dem Boden, Inneres bleiben eigene Karten
    def flecken(lab):                                         # kleine Flecken dem Nachbarn mit der längsten gemeinsamen Kante geben
        fest = set()
        for r in range(400):
            c = teile(lab); fl = np.bincount(c, ar); k = [i for i in np.where(fl < 0.028 * ar.sum())[0] if int(np.where(c == i)[0][0]) not in fest]
            if not k: break
            k = min(k, key=lambda i: fl[i]); q = ((c[i0] == k) != (c[i1] == k)) & ok
            if not q.any(): fest.add(int(np.where(c == k)[0][0])); continue
            e = np.zeros(len(fl)); np.add.at(e, np.where(c[i0[q]] == k, c[i1[q]], c[i0[q]]), el[q]); lab = np.where(c == k, lab[np.where(c == e.argmax())[0][0]], lab)
        return lab
    lab = flecken(lab)
    for _ in range(3):                                        # Ränder glätten
        v = np.zeros((nf, lab.max() + 1), f32); np.add.at(v, (i0[ok], lab[i1[ok]]), el[ok]); np.add.at(v, (i1[ok], lab[i0[ok]]), el[ok]); v[np.arange(nf), lab] += 0.34 * v.sum(1) + 1e-6; lab = v.argmax(1)
    c = teile(flecken(lab)); return c, ar / 2, hinten | unten, inn


def low_obj(id, d, c, ar, hinten, inn):
    p, F = d['lp'], d['lF']; me = mesh('lo_' + id, p, F); o = bpy.data.objects.new('lo_' + id, me); bpy.context.scene.collection.objects.link(o)
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    for e in bm.edges: e.seam = bool(len(e.link_faces) != 2 or c[e.link_faces[0].index] != c[e.link_faces[1].index]); e.smooth = True
    bm.to_mesh(me); bm.free(); me.uv_layers.new(name='UV'); o['karten'] = int(c.max()) + 1
    return o, c, ar, hinten, inn


def modus(objs, m):
    if bpy.context.object and bpy.context.object.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.mode_set(mode=m)


def uv_von(me): a = np.empty(len(me.loops) * 2, f32); me.uv_layers[0].data.foreach_get('uv', a); return a.reshape(-1, 3, 2)
def uv_nach(me, a): me.uv_layers[0].data.foreach_set('uv', a.astype(f32).ravel())


def verzerrt(P3, a, ar):
    """Anteil der Fläche, der umgeklappt oder stark gedehnt/gestaucht ist"""
    e1, e2 = P3[:, 1] - P3[:, 0], P3[:, 2] - P3[:, 0]; n = np.cross(e1, e2); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; t = e1 / (np.linalg.norm(e1, axis=1, keepdims=True) + 1e-12); b = np.cross(n, t); x1, x2, y2 = (e1 * t).sum(1), (e2 * t).sum(1), (e2 * b).sum(1); d1, d2 = a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]
    J1 = d1 / np.maximum(x1, 1e-9)[:, None]; J2 = (d2 - J1 * x2[:, None]) / np.maximum(y2, 1e-9)[:, None]; det = J1[:, 0] * J2[:, 1] - J1[:, 1] * J2[:, 0]; q = (J1 ** 2).sum(1) + (J2 ** 2).sum(1); w = np.sqrt(np.maximum(q * q - 4 * det * det, 0)); s1, s2 = np.sqrt((q + w) / 2), np.sqrt(np.maximum((q - w) / 2, 0)); m = np.median(np.sqrt(np.abs(det)))
    vz = np.sign(np.median(det)) or 1.0; bad = (det * vz <= 0) | (s2 < 0.38 * m) | (s1 > 2.8 * m); return float((ar * bad).sum() / ar.sum()), float((ar * (det * vz <= 0)).sum() / ar.sum())


def teilen(P3, F, ar):
    """Karte in zwei zusammenhängende Hälften: Wachstum von zwei weit entfernten Keimen (Lage + Richtung)"""
    m = P3.mean(1); n = np.cross(P3[:, 1] - P3[:, 0], P3[:, 2] - P3[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; X = np.concatenate([m / max(1e-6, np.ptp(m, 0).max()), n * 0.35], 1); s = X[(ar * np.linalg.norm(X - np.average(X, 0, ar), axis=1)).argmax()]
    k0 = np.linalg.norm(X - s, axis=1).argmax(); k1 = np.linalg.norm(X - X[k0], axis=1).argmax(); C = X[[k0, k1]].copy()
    for _ in range(12):
        l = np.linalg.norm(X[:, None] - C[None], axis=2).argmin(1)
        for i in (0, 1):
            if (l == i).any(): C[i] = np.average(X[l == i], 0, ar[l == i])
    E = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); fi = np.tile(np.arange(len(F)), 3); o = np.lexsort((E[:, 1], E[:, 0])); E, fi = E[o], fi[o]; q = (E[1:] == E[:-1]).all(1); i0, i1 = fi[:-1][q], fi[1:][q]
    for _ in range(4): v = np.zeros(len(F)); np.add.at(v, i0, l[i1] * 2 - 1); np.add.at(v, i1, l[i0] * 2 - 1); v += (l * 2 - 1) * 0.9; l = (v > 0).astype(int)
    for _ in range(30):                                       # kleine Inseln der anderen Hälfte zuschlagen
        c = np.arange(len(F)); ok = l[i0] == l[i1]
        while True:
            alt = c.copy(); z = np.minimum(c[i0[ok]], c[i1[ok]]); np.minimum.at(c, i0[ok], z); np.minimum.at(c, i1[ok], z); c = c[c]
            if np.array_equal(alt, c): break
        ids, inv = np.unique(c, return_inverse=True); fl = np.bincount(inv, ar); gr = [np.where((np.array([l[i] for i in ids]) == h_))[0] for h_ in (0, 1)]; weg = [i for G_ in gr for i in G_ if len(G_) and i != G_[fl[G_].argmax()]]
        if not weg: break
        for i in weg: l = np.where(inv == i, 1 - l, l)
    return l


def packen(atlas, ids, D):
    L = {}
    for id in ids:
        c, ar, hinten, inn = karten(id, D[id]['lp'], D[id]['lF']); P_ = D[id]['lp'][D[id]['lF']]; fest = set()
        for runde in range(9):
            for o_ in [x for x in bpy.data.objects if x.name.startswith('lo_' + id)]: bpy.data.objects.remove(o_)
            o, c, ar, hinten, inn = low_obj(id, D[id], c, ar, hinten, inn); modus([o], 'EDIT'); bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.uv.unwrap(method='MINIMUM_STRETCH', fill_holes=True, margin=0.0, iterations=60, no_flip=True); bpy.ops.object.mode_set(mode='OBJECT'); u = uv_von(o.data); neu = c.max() + 1; schlecht = 0
            for k in range(c.max() + 1):
                q = np.where(c == k)[0]; b, kl = verzerrt(P_[q], u[q], ar[q])
                if len(q) < 24 or hinten[q].any() and kl < 0.02 or (b < 0.10 and kl < 0.012): continue
                l = teilen(P_[q], D[id]['lF'][q], ar[q]); schlecht += 1
                if l.min() == l.max(): continue
                c = c.copy(); c[q[l == 1]] = neu; neu += 1
            if not schlecht or neu > 46: break
        print('  Karten', id, neu, 'Runden', runde + 1, 'noch verzerrt', schlecht, flush=True)
        for k in range(c.max() + 1):                          # gleiche Texeldichte je Karte (Rückseiten und Höhleninneres sparsam)
            q = c == k; a = u[q]; fl_ = lambda a: ((a[:, 1, 0] - a[:, 0, 0]) * (a[:, 2, 1] - a[:, 0, 1]) - (a[:, 1, 1] - a[:, 0, 1]) * (a[:, 2, 0] - a[:, 0, 0])) / 2; sa = fl_(a); r_ = np.sqrt(np.abs(sa) / ar[q]); md = np.median(r_)
            if md < 1e-6 or min((sa < 0).mean(), (sa > 0).mean()) > 0.2 or r_.max() > 60 * md:                 # Abwicklung misslungen: eben projizieren
                P3 = D[id]['lp'][D[id]['lF'][q]]; nn = np.cross(P3[:, 1] - P3[:, 0], P3[:, 2] - P3[:, 0]).sum(0); nn /= np.linalg.norm(nn) + 1e-9; t_ = np.cross((0, 1, 0) if abs(nn[1]) < 0.9 else (0, 0, 1), nn); t_ /= np.linalg.norm(t_); b_ = np.cross(nn, t_); a = np.stack([P3 @ t_, P3 @ b_], -1).astype(f32); sa = fl_(a); print('   eben', id, k, int(q.sum()))
            fl = np.abs(sa).sum() + 1e-12; w = WERT[FORMEN[id]['art']] * (0.16 if hinten[q].any() else 0.62 if inn[q].mean() > 0.5 else 1.0)
            u[q] = (a - a.mean((0, 1))) * (w * math.sqrt(ar[q].sum() / fl)) * 0.01 + np.array((k * 0.7, len(L) * 0.7))
            um = min((sa < 0).mean(), (sa > 0).mean())
            if um > 0.01: print('   Karte', id, k, 'umgeklappt', round(float(um), 3), 'Flächen', int(q.sum()))
        uv_nach(o.data, u); L[id] = (o, c, ar)
    obs = [L[i][0] for i in ids]; modus(obs, 'EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='ANY', scale=True, merge_overlap=False, margin_method='FRACTION', margin=0.0030, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
    ges = sum(L[i][2].sum() for i in ids)
    for id in ids:
        o, c, ar = L[id]; u = uv_von(o.data); e1, e2 = u[:, 1] - u[:, 0], u[:, 2] - u[:, 0]; sa = (e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2
        if np.median(sa) < 0: print('gespiegelt', id)
        print('  UV', id, 'Karten', o['karten'], 'Fläche m²', round(float(ar.sum())), 'Texel/m', round(float(np.median(np.sqrt(np.abs(sa) / ar)) * AUS), 1), 'Bereich', np.round(u.min((0, 1)), 3), np.round(u.max((0, 1)), 3), 'Anteil', round(float(np.abs(sa).sum()), 3), flush=True)
    return L


def fuellen(a, m):
    """leere Texel aus gröberen Stufen auffüllen (Push-Pull)"""
    st = [(a * m[..., None], m.astype(f32))]
    while st[-1][1].shape[0] > 2:
        x, w = st[-1]; f = lambda q: q.reshape((q.shape[0] // 2, 2, q.shape[1] // 2, 2) + q.shape[2:]).sum((1, 3)); X, W = f(x), f(w); k = np.minimum(1, 1 / np.maximum(W, 1e-6)); st.append((X * k[..., None], np.minimum(W, 1)))
    up = st[-1][0] / np.maximum(st[-1][1], 1e-6)[..., None]
    for x, w in reversed(st[:-1]): up = np.repeat(np.repeat(up, 2, 0), 2, 1); up = x + up * (1 - np.minimum(w, 1))[..., None]
    return up


def halb(a, m):
    k = GR // AUS; f = lambda q: q.reshape((AUS, k, AUS, k) + q.shape[2:]).sum((1, 3)); w = f(m.astype(f32)); return f(a * m[..., None]) / np.maximum(w, 1e-6)[..., None], w > 0


def speichern(pfad, a, srgb=False):
    if srgb: a = np.where(a <= 0.0031308, a * 12.92, 1.055 * np.maximum(a, 0.0031308) ** (1 / 2.4) - 0.055)
    im = bpy.data.images.new('aus', AUS, AUS, alpha=False, float_buffer=False); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.concatenate([np.clip(a, 0, 1), np.ones(a.shape[:2] + (1,))], 2).astype(f32).ravel()); im.filepath_raw = pfad; im.file_format = 'PNG'; im.save(); bpy.data.images.remove(im)


def atlas(rest):
    import preview as pv
    namen = [x for x in rest if x in ('kalk', 'basalt')] or ['kalk', 'basalt']
    for at in namen:
        t0 = time.time(); ids = [i for i in FORMEN if FORMEN[i]['atlas'] == at and os.path.exists(os.path.join(WORK, i + '.npz'))]; D = {i: dict(np.load(os.path.join(WORK, i + '.npz'))) for i in ids}
        bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; L = packen(at, ids, D); print('ATLAS', at, 'gepackt', round(time.time() - t0, 1), 's', flush=True)
        sc.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
        for d in pr.devices: d.use = d.type == 'OPTIX'
        sc.cycles.device = 'GPU'; w = bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = 3.2; sc.cycles.use_denoising = False
        mat, waehle = fels_mat(at); lm = bpy.data.materials.new('low'); lm.use_nodes = True; tn = lm.node_tree.nodes.new('ShaderNodeTexImage'); lm.node_tree.nodes.active = tn; B = {}
        for k in ('farbe', 'normal', 'ao', 'rauh'):
            im = bpy.data.images.new(k, GR, GR, alpha=True, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; im.generated_color = (0, 0, 0, 0); B[k] = im
        with pv.gpu_slot():
            for id in ids:
                hi = sculpt_obj(id, D[id], mat); lo = L[id][0]; lo.data.materials.clear(); lo.data.materials.append(lm); t1 = time.time()
                for x in bpy.data.objects: x.hide_render = x not in (hi, lo)
                bpy.ops.object.select_all(action='DESELECT'); hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active = lo; ex = 0.10 if FORMEN[id]['art'] in ('saum', 'brocken') else 0.28
                for k, typ, sm_, was in (('farbe', 'EMIT', 4, 'farbe'), ('normal', 'NORMAL', 8, 'bsdf'), ('rauh', 'EMIT', 2, 'rauh'), ('ao', 'AO', 48, 'bsdf')):
                    waehle(was); tn.image = B[k]; sc.cycles.samples = sm_; bpy.ops.object.bake(type=typ, use_selected_to_active=True, cage_extrusion=ex, max_ray_distance=ex * 2.4, margin=6, margin_type='EXTEND', use_clear=False, normal_space='TANGENT')
                print('  gebacken', id, round(time.time() - t1, 1), 's', flush=True); me = hi.data; bpy.data.objects.remove(hi); bpy.data.meshes.remove(me)
        R = {}
        for k, im in B.items(): a = np.empty(GR * GR * 4, f32); im.pixels.foreach_get(a); R[k] = a.reshape(GR, GR, 4)
        ma = R['farbe'][..., 3] > 0.5; ma &= (np.abs(R['normal'][..., :3]).sum(-1) > 0.3) & (R['farbe'][..., :3].sum(-1) > 0.012); R['rauh'][..., :1] = np.maximum(R['rauh'][..., :1], 0.46); print('  belegt', round(float(ma.mean()), 3))
        # Hinweis: danach tools/islands600/atlas_glatt.mjs laufen lassen (AO-Untergrenze, Normalen-Kippgrenze)
        c, m2 = halb(R['farbe'][..., :3], ma); c = fuellen(c, m2); n, _ = halb(R['normal'][..., :3] * 2 - 1, ma); n = fuellen(n, m2); n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9
        ao = fuellen(halb(R['ao'][..., :1], ma)[0], m2); ro = fuellen(halb(R['rauh'][..., :1], ma)[0], m2)
        speichern(os.path.join(WORK, at + '_c.png'), c, True); speichern(os.path.join(WORK, at + '_n.png'), n * 0.5 + 0.5); speichern(os.path.join(WORK, at + '_orm.png'), np.concatenate([ao, ro, np.zeros_like(ao)], 2))
        for id in ids: ausgeben(id, L[id][0], D[id], at)
        print('ATLAS', at, 'fertig', round(time.time() - t0, 1), 's', flush=True)


def ausgeben(id, o, d, at):
    me = o.data; n = len(me.loops); vi = np.empty(n, np.int32); me.loops.foreach_get('vertex_index', vi); p = np.empty(len(me.vertices) * 3, f32); me.vertices.foreach_get('co', p); p = to_g(p.reshape(-1, 3)); cn = np.empty(n * 3, f32); me.corner_normals.foreach_get('vector', cn); cn = to_g(cn.reshape(-1, 3))
    u = uv_von(me).reshape(-1, 2).copy(); u[:, 1] = 1 - u[:, 1]; key = np.concatenate([vi[:, None].astype(np.int64), np.round(u * 65536).astype(np.int64)], 1); _, fst, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    write_glb(os.path.join(OUT, 'raw', id + '.glb'), [{at: (p[vi[fst]], cn[fst], u[fst], inv.astype(np.uint32))}], uv=True)
    lo, hi = p.min(0), p.max(0); bx, ci, an = kollision(id, d)
    meta = {'id': id, 'family': 'natur', 'atlas': at, 'size': [round(float(hi[0] - lo[0]), 2), round(float(hi[2] - lo[2]), 2), round(float(hi[1]), 2)], 'min': [round(float(v), 2) for v in lo], 'max': [round(float(v), 2) for v in hi], 'tris': [n // 3], 'welle': FORMEN[id]['welle'], 'boxes': bx, 'circles': ci, 'floors': [], 'anchors': an, 'lamps': []}
    os.makedirs(os.path.join(OUT, 'meta'), exist_ok=True); json.dump(meta, open(os.path.join(OUT, 'meta', id + '.json'), 'w'), ensure_ascii=False); print('  RAW', id, n // 3, 'Kästen', len(bx), 'Kreise', len(ci))


# ---------------------------------------------------------------- Kollision aus dem Grundriss
def rechteck(M):
    """größtes volles Rechteck (Histogramm-Verfahren)"""
    h = np.zeros(M.shape[1], int); best = (0, 0, 0, 0, 0)
    for i in range(M.shape[0]):
        h = np.where(M[i], h + 1, 0); st = []
        for j in range(len(h) + 1):
            x = h[j] if j < len(h) else 0; s = j
            while st and st[-1][1] >= x:
                s, hh = st.pop(); a = hh * (j - s)
                if a > best[0]: best = (a, i - hh + 1, i + 1, s, j)
            st.append((s, x))
    return best


def kollision(id, d):
    band, top, gx, gz = d['band'], d['top'], d['gx'], d['gz']; art = FORMEN[id]['art']; h = float(gx[1] - gx[0]); r2 = lambda v: round(float(v), 2); bx, ci = [], []
    if art == 'wand':
        n = int(round((gx[-1] - gx[0]) / 2.0)); lo, hi = max(gx[0], d['lp'][:, 0].min()), min(gx[-1], d['lp'][:, 0].max())
        for i in range(n):
            a, b = lo + (hi - lo) * i / n, lo + (hi - lo) * (i + 1) / n; q = (gx >= a) & (gx < b); B = band[q]; zm = np.array([gz[np.where(r)[0].max()] if r.any() else -3 for r in B]); z1 = float(np.percentile(zm, 60)); t = top[q][:, gz < z1 - 0.4]; bx.append([r2(b - a), r2(z1 + 3), r2((a + b) / 2), r2((z1 - 3) / 2), 0, r2(np.percentile(t[t > -5], 60))])
        return bx, ci, {}
    if art == 'nadel':
        x, z = np.where(band); X, Z = gx[x], gz[z]
        if id == 'felsnadel_b': pass
        cx, cz = (X.min() + X.max()) / 2, (Z.min() + Z.max()) / 2; ci.append([r2(min(X.max() - X.min(), Z.max() - Z.min()) / 2 - 0.15), r2(cx), r2(cz), r2(d['lp'][:, 1].max())]); w, t = X.max() - X.min(), Z.max() - Z.min()
        if w > t * 1.12:
            for s in (-1, 1): ci.append([r2(t / 2 * 0.86), r2(cx + s * (w - t * 0.90) / 2), r2(cz), r2(d['lp'][:, 1].max() * 0.55)])
        return bx, ci, {}
    k = max(1, int(round(0.2 / h))); M = band[:band.shape[0] // k * k, :band.shape[1] // k * k].reshape(band.shape[0] // k, k, band.shape[1] // k, k).mean((1, 3)) > 0.5; x0, z0, c = gx[0], gz[0], h * k; ges = M.sum()
    if art == 'saum': M[:, np.abs(z0 + (np.arange(M.shape[1]) + 0.5) * c) < 0.7] = False
    mx = {'brocken': 5, 'gruppe': 9, 'saum': 8, 'bogen': 10, 'hoehle': 18}[art]
    while len(bx) < mx and M.sum() > 0.05 * ges:
        a, i0, i1, j0, j1 = rechteck(M)
        if a * c * c < 0.45: break
        M[i0:i1, j0:j1] = False; w, t = (i1 - i0) * c, (j1 - j0) * c; ox, oz = x0 + (i0 + i1) / 2 * c, z0 + (j0 + j1) / 2 * c; T = top[i0 * k:i1 * k, j0 * k:j1 * k]; T = T[T > -5]; tp = float(np.percentile(T, 70)) if len(T) else 1.0
        bx.append([r2(w), r2(t), r2(ox), r2(oz), 0, r2(tp)] + ([True] if tp < 1.1 else []))
    return bx, ci, ({'innen': [0, 0, -1.5]} if art == 'hoehle' else {})


# ---------------------------------------------------------------- Vorschau mit gebackenem Atlas
def glb_lesen(pfad):
    b = open(pfad, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; js = json.loads(b[20:20 + n]); bi = b[28 + n:]; out = []
    def acc(i): a = js['accessors'][i]; v = js['bufferViews'][a['bufferView']]; t = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a['componentType']]; k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); z = np.dtype(t).itemsize * k; return np.ndarray((a['count'], k), t, bi, o, (v.get('byteStride') or z, np.dtype(t).itemsize)).copy()
    for nd in js['nodes']:
        for pr in js['meshes'][nd['mesh']]['primitives']: at = pr['attributes']; out.append((nd['name'], js['materials'][pr['material']]['name'], acc(at['POSITION']), acc(at['NORMAL']), acc(at['TEXCOORD_0']), acc(pr['indices']).reshape(-1, 3).astype(np.int64)))
    return out


def atlas_mat(at):
    m = bpy.data.materials.new('A_' + at); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; b = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
    def img(s, cs): n = N.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(os.path.join(WORK, f'{at}_{s}.png')); n.image.colorspace_settings.name = cs; return n
    c, n, o = img('c', 'sRGB'), img('n', 'Non-Color'), img('orm', 'Non-Color'); nm = N.new('ShaderNodeNormalMap'); L.new(n.outputs[0], nm.inputs['Color']); L.new(nm.outputs[0], b.inputs['Normal']); s = N.new('ShaderNodeSeparateColor'); L.new(o.outputs[0], s.inputs[0]); L.new(s.outputs[1], b.inputs['Roughness'])
    mx = N.new('ShaderNodeVectorMath'); mx.operation = 'SCALE'; L.new(c.outputs[0], mx.inputs[0]); mr = N.new('ShaderNodeMapRange'); L.new(s.outputs[0], mr.inputs[0]); mr.inputs[3].default_value = 0.45; L.new(mr.outputs[0], mx.inputs['Scale']); L.new(mx.outputs[0], b.inputs['Base Color']); return m


def bild(rest):
    import preview as pv
    for id in ids_von(rest):
        pf = os.path.join(OUT, 'raw', id + '.glb')
        if not os.path.exists(pf): continue
        P = glb_lesen(pf); sc = pv.setup(40); mat = atlas_mat(P[0][1]); off = {'lod0': 0, 'lod1': 400, 'lod2': 800}
        for nm, _, p, n, u, F in P:
            vi = F.ravel(); me = mesh(id + nm, p[vi], np.arange(len(vi)).reshape(-1, 3)); me.uv_layers.new(name='UV'); q = u[vi].copy(); q[:, 1] = 1 - q[:, 1]; me.uv_layers[0].data.foreach_set('uv', q.astype(f32).ravel()); me.normals_split_custom_set(to_b(n[vi]).tolist()); me.materials.append(mat); o = bpy.data.objects.new(id + nm, me); sc.collection.objects.link(o); o.location.x = off[nm]
        p = P[0][2]; lo, hi = [float(x) for x in p.min(0)], [float(x) for x in p.max(0)]; lo[1] = 0.0; pv.man(hi[0] + 0.9, hi[2] * 0.6); az, el = ANSICHT[FORMEN[id]['art']]; pr = lambda s: os.path.join(OUT, 'prev', f'{id}_{s}.jpg')
        with pv.gpu_slot():
            e, t = pv.fit_view(lo, hi, az, el, 36, 1100 / 900); pv.shot(pr('a'), e, t, 1100, 900, 36)
            for i in (1, 2): pv.shot(pr(f'l{i}'), (e[0] + 400 * i, e[1], e[2]), (t[0] + 400 * i, t[1], t[2]), 450, 368, 36)
            e, t = pv.fit_view(lo, hi, az + (-1.0 if FORMEN[id]['art'] == 'wand' else 2.6), 0.32, 36, 900 / 532); pv.shot(pr('b'), e, t, 900, 532, 36)
            c = [(a + b) / 2 for a, b in zip(lo, hi)]; pv.shot(pr('c0'), (c[0] + 2.2, 1.7, hi[2] + 5.0), (c[0] - 0.4, min(2.6, hi[1] * 0.5), 0), 1100, 900, 50)
            if id == 'hoehle': pv.shot(pr('c1'), (0.5, 1.7, 4.5), (-0.6, 2.4, -4), 1100, 900, 75)
        print('BILD', id, flush=True)
