# Patch 4.9.5b – realistische Frisuren aus Meshy-7.1 (feine Strähnen-Geometrie, 7–8 Mio. Dreiecke) für die Hero-Köpfe.
#
#   blender --background --python tools/blender/hero495/hair495b.py -- <id> [--reuse] [--nobake]
#   id: m_pirate_halfup, f_pirate_braidwaves … (m_ = Mann, f_ = Frau; Rohmodell qa_tmp/c495/raw/hair_<id>.glb)
#
# Ablauf (je Frisur nur für IHR Geschlecht – keine Übertragung Mann → Frau):
#   1. Rohmodell verschweißen und in C auf ein Mittelnetz (~420 000 Dreiecke) vereinfachen – die Python-Schritte der Pipeline laufen darauf.
#   2. Grüne Kopfpuppe (Farbe je Eckpunkt) per Ähnlichkeits-ICP auf den Kopf des Spielkörpers, Puppe heraus, Gesicht frei, Pony über die
#      Brauen, Haaransatz an die Haut, aus der Haut schieben (wear495-Bausteine). Ergebnis = Bake-Quelle (Cache qa_tmp/b5c/work/<id>_mid.blend).
#   3. Spielnetz: Kopie des Mittelnetzes auf ~5 600 Dreiecke, neue UV (Smart-Projektion, dichte Packung).
#   4. Cycles-Bake Mittelnetz → Spielnetz in 1024 px: Relief (Tangentenraum), Grundfarbe, Rauheit, Umgebungsverdeckung. Daraus:
#      col = Helligkeit als Grau um 0,5 (die Farbe setzt das Spiel) × Tiefe der Strähnen (AO), nrm = gebackenes Relief,
#      orm = (1, Rauheit 0,60 – 0,80 um 0,68, 0) – dieselbe Material-Signatur wie alle Frisuren (kein neues Shader-Programm).
#   5. Haut-Gewichte (Kopf, lange Strähnen gleiten in Hals/Brust), 18 Shape Keys, Hut-Fassung, Export nach
#      public/assets/characters/hero495/wear/hair_<id>_<sex>.glb (+ _hat_, .json); Karten als PNG nach qa_tmp/c495/wear/hair_<id>/.
#   Danach: node scripts/hero495-pack.mjs hair_<id>
import sys, os, json, time, math

_argv = list(sys.argv)
sys.argv = [_argv[0]]                       # wear495.py führt ohne „--“ nichts selbst aus
exec(open(r'C:/Users/asuns/Downloads/Stormnights/sturmkrone/tools/blender/hero495/wear495.py').read())
sys.argv = _argv

B5C = os.path.join(ROOT, 'qa_tmp', 'b5c')
CACHE = os.path.join(B5C, 'work')
MID_TRIS = 420000
HAIR_REC = dict(kind='head', mode='hair', off=0.0015, tris=5600, tex=1024, hair=True)
# Frisur-Eigenheiten: kurz = Meshy-Reste im Hals weg (soft_nape)
HAIR_EXTRA = {
    'm_rogue_crop': dict(neck_front=True, tris=4200),
    'm_curly_short': dict(neck_front=True, tris=4600),
}


def log(*a):
    print('[hair495b]', *a, flush=True)


# ---------------------------------------------------------------- 1. Mittelnetz
def raw_attrs(ob, hid):
    """Farbe, Grün-Anteil und Rauheit je Punkt aus den Meshy-Karten – VOR dem Verschweißen und Vereinfachen: danach sind die UV des Rohmodells
    über die Naht-Grenzen hinweg gemittelt und zeigen in fremde Kartenbereiche (Haar galt sonst als Puppe). Bei 7–8 Mio. Dreiecken liegen die
    Punkte unter 1 mm auseinander; die Punkt-Attribute (`skc` = sRGB-Farbe + Grün, `skr` = Rauheit) überleben Verschweißen und Vereinfachen."""
    tex = os.path.join(RAW495, f'hair_{hid}_textures')
    col = load_map(os.path.join(tex, 'base_color.png'), 2048)
    rgh = load_map(os.path.join(tex, 'roughness.png'), 2048)
    # nur kräftiges Schlüsselgrün (Sättigung > 0,5): helles Haar vor der grünen Puppe hat grünstichige Ränder (Sättigung 0,28 – 0,55) –
    # mit der lockeren Regel galten einzelne Strähnen als Puppe, die Breite der „Puppe“ stimmte nicht mehr und die Frisur steckte im Kopf
    hh, ss, vv = rgb_to_hsv(col[..., :3])
    gimg = ((hh > 0.22) & (hh < 0.46) & (ss > 0.5) & (vv > 0.08)).astype(np.float32)
    me = ob.data
    nl = len(me.loops)
    uv = np.empty(nl * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi)
    h, w = col.shape[:2]
    x = np.clip((uv[:, 0] % 1.0) * w, 0, w - 1).astype(np.int32)
    y = np.clip((uv[:, 1] % 1.0) * h, 0, h - 1).astype(np.int32)
    del uv
    nv = len(me.vertices)
    cnt = np.maximum(np.bincount(vi, minlength=nv), 1).astype(np.float64)
    out = np.zeros((nv, 4), np.float32)
    for k in range(3):
        out[:, k] = np.bincount(vi, weights=col[y, x, k], minlength=nv) / cnt
    out[:, 3] = np.bincount(vi, weights=gimg[y, x], minlength=nv) / cnt
    r = (np.bincount(vi, weights=rgh[y, x, 0], minlength=nv) / cnt).astype(np.float32)
    ca = me.color_attributes.new('skc', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', out.ravel())
    ra = me.attributes.new('skr', 'FLOAT', 'POINT'); ra.data.foreach_set('value', r)
    return float(out[:, 3].mean())


def head_green(ob, gv, thr=0.6):
    """Größtes zusammenhängendes grünes Stück (der Kopf der Puppe) – vereinzelte grüne Punkte im Haar zählen nicht für die Ausrichtung."""
    me = ob.data
    w = weld_map(ob)
    n = int(w.max()) + 1
    gg = np.zeros(n, bool); np.logical_or.at(gg, w, gv > thr)
    ev = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', ev); ev = w[ev.reshape(-1, 2)]
    ev = ev[gg[ev[:, 0]] & gg[ev[:, 1]] & (ev[:, 0] != ev[:, 1])]
    # Vereinigung in Runden (numpy): jeder Knoten übernimmt die kleinste Kennung seiner Nachbarn, bis nichts mehr wechselt
    lab = np.arange(n)
    for _ in range(4000):
        m = lab.copy()
        np.minimum.at(m, ev[:, 0], lab[ev[:, 1]]); np.minimum.at(m, ev[:, 1], lab[ev[:, 0]])
        m = m[m]
        if np.array_equal(m, lab):
            break
        lab = m
    lab = np.where(gg, lab, -1)
    ids, cnt = np.unique(lab[lab >= 0], return_counts=True)
    if not len(ids):
        return gv > thr
    keep = lab == ids[np.argmax(cnt)]
    return keep[w]


def above_neck(P, G, bins=48):
    """Nur der Kopf der Puppe: Meshy ergänzt unter dem Hals manchmal Schultern (Mann-Pilot). Schmalste Stelle der grünen Breite im unteren
    Teil = Hals; gezählt wird nur Grün darüber."""
    gz = P[G]
    z0, z1 = float(gz[:, 2].min()), float(gz[:, 2].max())
    e = np.linspace(z0, z1, bins + 1)
    wid = np.full(bins, np.inf)
    for i in range(bins):
        m = (gz[:, 2] >= e[i]) & (gz[:, 2] < e[i + 1])
        if m.sum() > 20:
            wid[i] = np.ptp(gz[m, 0])
    lo = int(bins * 0.6)
    k = int(np.argmin(wid[1:lo])) + 1
    return G & (P[:, 2] > e[k + 1]), float(e[k + 1]), float(wid[k])


def vgreen(ob):
    a = np.empty(len(ob.data.vertices) * 4, np.float32); ob.data.color_attributes['skc'].data.foreach_get('color', a)
    return a.reshape(-1, 4)[:, 3].astype(np.float64)


def strip_green(ob, thr=0.45, need=2):
    """Puppe heraus (wie herolib.strip_mannequin, aber mit dem Grün je Punkt): Flächen mit `need` grünen Ecken oder überwiegend grün."""
    gv = vgreen(ob)
    me = ob.data
    w = weld_map(ob)
    acc = np.zeros(w.max() + 1); np.maximum.at(acc, w, (gv > thr).astype(np.float64))
    bad = acc[w] > 0.5
    nl = len(me.loops)
    vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi)
    ls = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_start', ls)
    lt = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', lt)
    nbad = np.add.reduceat(bad[vi].astype(np.int32), ls)
    fg = np.add.reduceat(gv[vi], ls) / np.maximum(lt, 1)
    kill = (nbad >= need) | (fg >= 0.5)
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.where(kill)[0]], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(me); bm.free(); me.update()
    return int(kill.sum())


def mid_from_raw(hid):
    t = time.time()
    ob = load_raw(os.path.join(RAW495, f'hair_{hid}.glb'), f'M_{hid}')
    gm = raw_attrs(ob, hid)
    log('punkt-attribute', f'gruen {gm:.3f}', f'{time.time() - t:.0f}s')
    n0 = len(ob.data.polygons)
    w = ob.modifiers.new('sk_weld', 'WELD'); w.merge_threshold = 1e-5
    d = ob.modifiers.new('sk_dec', 'DECIMATE'); d.ratio = min(1.0, MID_TRIS / max(n0, 1)); d.use_collapse_triangulate = True
    deps = bpy.context.evaluated_depsgraph_get()
    new = bpy.data.meshes.new_from_object(ob.evaluated_get(deps))
    ob.modifiers.clear()
    old = ob.data; ob.data = new; bpy.data.meshes.remove(old)
    log('mittelnetz', n0, '->', len(ob.data.polygons), f'{time.time() - t:.0f}s')
    return ob


def fit_mid(hid, ob, g, rec):
    """Ausrichten, Puppe heraus, Haar-Korrekturen (wie run_head495, aber nur für ein Geschlecht und mit Stichprobe im ICP)."""
    B = base(g)
    t = time.time()
    P = coords(ob)
    gv = vgreen(ob); G = head_green(ob, gv)
    G, zn, wn = above_neck(P, G)
    log('gruen', int((gv > 0.6).sum()), 'kopf', int(G.sum()), 'hals', round(zn, 3), round(wn, 3), 'breite', np.round(P[G].min(0), 3).tolist(), np.round(P[G].max(0), 3).tolist())
    Q, s = coarse_align(P, G, B, head_only=True)
    gi = np.where(G)[0]
    rs = np.random.default_rng(7)
    sub = np.zeros(len(P), bool); sub[rs.choice(gi, min(len(gi), 16000), replace=False)] = True
    Q = similarity_icp(Q, sub, B)
    set_coords(ob, Q)
    err = green_error(Q, sub, B)
    info = {'id': hid, 'sex': g, 'scale': round(s, 4), 'green': int(G.sum()), 'fit_mm': [round(e * 1000, 1) for e in err]}
    log('ausgerichtet', info['fit_mm'], f'{time.time() - t:.0f}s')
    info['tris_mid0'] = len(ob.data.polygons)
    info['stripped'] = strip_green(ob, 0.45)
    weld(ob)
    drop_small(ob, 30)
    info['tris_stripped'] = len(ob.data.polygons)
    info['blobs'] = drop_face_blobs(ob, B)
    info['face_clear'] = clear_face(ob, B, soft=True)
    info['bangs'] = lift_bangs(ob, B)
    if rec.get('neck_front'):
        info['neck_front'] = soft_nape(ob, B)
    info['hug'] = hug_hairline(ob, B)
    push_outside(ob, B, rec['off'])
    # Grünreste auf dem Haar (Saum zur Puppe): Flächen mit überwiegend grüner Farbe fallen weg
    # (nach dem Herauslösen: jede Fläche mit einer grünen Ecke – der Saum am Haaransatz)
    info['green_faces_left'] = strip_green(ob, 0.5, need=1)
    drop_small(ob, 30)
    for p in ob.data.polygons:
        p.use_smooth = True
    ob.data.update()
    info['tris_mid'] = len(ob.data.polygons)
    log('mittelnetz fertig', info['tris_mid'], f'{time.time() - t:.0f}s')
    return info


def cache_path(hid):
    return os.path.join(CACHE, f'{hid}_mid.blend')


def save_mid(hid, ob, info):
    os.makedirs(CACHE, exist_ok=True)
    ob['sk_info'] = json.dumps(info)
    bpy.data.libraries.write(cache_path(hid), {ob}, fake_user=True, compress=False)


def load_mid(hid):
    with bpy.data.libraries.load(cache_path(hid), link=False) as (src, dst):
        dst.objects = [f'M_{hid}']
    ob = dst.objects[0]
    scene().collection.objects.link(ob)
    return ob, json.loads(ob['sk_info'])


# ---------------------------------------------------------------- 3. Spielnetz
CAP_TRIS = 1100          # Kopfhaut-Kappe (aus der Haut des Spielkopfs, 1 mm darüber)
CAP_NEAR = 0.007         # Haut gilt als bedeckt, wenn das Mittelnetz näher als 7 mm liegt
CAP_OFF = 0.001
STRAND_OFF = 0.0022      # Strähnen mindestens 2,2 mm über der Haut (1,2 mm über der Kappe: kein Flimmern)


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def apply_mod(ob, kind, **kw):
    md = ob.modifiers.new('sk_m', kind)
    for k, v in kw.items():
        setattr(md, k, v)
    deps = bpy.context.evaluated_depsgraph_get()
    new = bpy.data.meshes.new_from_object(ob.evaluated_get(deps))
    ob.modifiers.clear()
    old = ob.data; ob.data = new; bpy.data.meshes.remove(old)


def dec_tris(ob, n):
    apply_mod(ob, 'DECIMATE', ratio=min(1.0, n / max(tri_count(ob), 1)), use_collapse_triangulate=True)


def hair_cap(M, g, rec):
    """Kopfhaut-Kappe: die Flächen der Kopfhaut, über denen das Mittelnetz liegt, 1 mm über der Haut. Sie deckt Lücken zwischen den
    vereinfachten Strähnen (sonst schimmert Haut durch) und bekommt im Bake die Farbe der darüberliegenden Strähnen."""
    from mathutils.kdtree import KDTree
    B = base(g)
    mk = B.mk
    P = coords(M)
    kd = KDTree(len(P))
    for i, p in enumerate(P):
        kd.insert(p, i)
    kd.balance()
    C0 = mk['skull'][0]
    ear_y = mk['earL'][1]
    bm = bmesh.new()
    seen = set()
    for nm in (f'SK_Body_{g}_skin', f'SK_Face_{g}_skin'):
        src = bpy.data.objects[nm]
        if src.data.name in seen:
            continue
        seen.add(src.data.name)
        tmp = src.data.copy()                    # Grundform; die Kappe bekommt ihre Shape Keys später wie jede Frisur
        tmp.transform(src.matrix_world)
        Q = np.array([v.co[:] for v in tmp.vertices])
        near = np.array([kd.find(Vector(q))[2] for q in Q])
        # nur die Kopfhaut: über dem Nacken-Haaransatz (5 cm unter der Ohrmitte) und nah an der Kopfachse – auf den Schultern liegende
        # Haarspitzen machten sonst Kappen-Fetzen auf dem Trapez (Frau-Pilot: Flossen über den Schultern)
        keep = (near < rec.get('cap_near', CAP_NEAR)) & (Q[:, 2] > mk['earL'][2] - 0.05)
        keep &= np.hypot(Q[:, 0] - C0[0], Q[:, 1] - C0[1]) < 0.13
        # nie auf Wange oder Schläfe vor dem Ohr unter dem Haaransatz (Strähnen davor wären sonst auf die Haut gemalt)
        keep &= ~((Q[:, 2] < mk['hairline'] - 0.01) & (Q[:, 1] > ear_y + 0.02))
        b2 = bmesh.new(); b2.from_mesh(tmp); b2.verts.ensure_lookup_table()
        bmesh.ops.delete(b2, geom=[f for f in b2.faces if not all(keep[v.index] for v in f.verts)], context='FACES')
        bmesh.ops.delete(b2, geom=[v for v in b2.verts if not v.link_faces], context='VERTS')
        me2 = bpy.data.meshes.new('sk_tmp'); b2.to_mesh(me2); b2.free()
        bm.from_mesh(me2)
        bpy.data.meshes.remove(me2); bpy.data.meshes.remove(tmp)
    me = bpy.data.meshes.new('sk_cap'); bm.to_mesh(me); bm.free()
    cap = bpy.data.objects.new('SK_cap', me); scene().collection.objects.link(cap); show(cap, True)
    weld(cap, 1e-4)
    drop_small(cap, 40)
    n0 = tri_count(cap)
    push_outside(cap, B, CAP_OFF, smooth=1)
    dec_tris(cap, rec.get('cap_tris', CAP_TRIS))
    push_faces_outside(cap, B, clear=CAP_OFF * 0.8)
    return cap, {'cap_raw': n0, 'cap': tri_count(cap)}


def strand_low(M, target):
    """Strähnen auf `target` Dreiecke: Blenders Vereinfacher bleibt an den vielen dünnen Strähnen-Bändern bei ~20 000 stehen (jedes Band
    braucht seine Mindestzahl). In Runden: vereinfachen, nahe Punkte zusammenziehen (3 → 9 mm, Bänder werden zu Bündeln), wieder
    vereinfachen. Die Silhouette (Knoten, Zöpfe, Spitzen) bleibt; die feine Struktur kommt aus den gebackenen Karten."""
    S = M.copy(); S.data = M.data.copy(); S.name = 'SK_strands'
    scene().collection.objects.link(S); show(S, True)
    me = S.data
    while len(me.uv_layers):
        me.uv_layers.remove(me.uv_layers[0])
    for nm in ('skc', 'skr'):
        a = me.attributes.get(nm)
        if a is not None:
            me.attributes.remove(a)
    steps = []
    dec_tris(S, 30000); steps.append(tri_count(S))
    for th, tgt in ((0.003, max(target, 12000)), (0.0045, max(target, 7000)), (0.006, target), (0.0075, target), (0.009, target)):
        if tri_count(S) <= target * 1.04:
            break
        apply_mod(S, 'WELD', merge_threshold=th)
        dec_tris(S, tgt); steps.append(tri_count(S))
    drop_small(S, 8)
    return S, steps


def strip_inner(L, B, near=0.006):
    """Flächen der Hülle, die zur Haut zeigen und dicht über ihr liegen (Innenseite der Haarmasse) – nie sichtbar, nur Budget."""
    me = L.data
    kill = []
    for p in me.polygons:
        sd, loc, nor = B.signed(Vector(p.center))
        if loc is not None and sd < near and p.normal.dot(Vector(nor)) < -0.2:
            kill.append(p.index)
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in kill], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(me); bm.free(); me.update()
    return len(kill)


def strand_voxel(M, B, target, vs=0.0045):
    """Hüllen-Weg für dichte, lange Frisuren (Wellen, Zöpfe): Voxel verschmilzt die eng liegenden Strähnen zur Haarmasse (Wellen, Scheitel,
    Zopfband bleiben), Reste weg, vereinfachen, Innenseite weg. Dünne, einzeln liegende Strähnen-Bänder (Mann-Pilot) überlebt das nicht –
    darum entscheidet die Abdeckung (`cover`)."""
    V = M.copy(); V.data = M.data.copy(); V.name = 'SK_voxel'
    scene().collection.objects.link(V); show(V, True)
    me = V.data
    while len(me.uv_layers):
        me.uv_layers.remove(me.uv_layers[0])
    apply_mod(V, 'REMESH', mode='VOXEL', voxel_size=vs, adaptivity=0.0)
    root = components(V); cnt = np.bincount(root)
    small = cnt[root] < max(200, int(0.002 * len(root)))
    if small.any():
        bm = bmesh.new(); bm.from_mesh(V.data); bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(small)[0]], context='VERTS')
        bm.to_mesh(V.data); bm.free(); V.data.update()
    dec_tris(V, 16000)
    inner = strip_inner(V, B)
    dec_tris(V, target)
    drop_small(V, 8)
    return V, {'voxel_mm': vs * 1000, 'inner': inner}


def cover(M, L, tol=0.006, n=20000):
    """Anteil der Mittelnetz-Punkte, die höchstens `tol` vom Spielnetz entfernt liegen (bleibt die Form erhalten?)."""
    from mathutils.bvhtree import BVHTree
    P = coords(M)
    rs = np.random.default_rng(3)
    idx = rs.choice(len(P), min(n, len(P)), replace=False)
    bm = bmesh.new(); bm.from_mesh(L.data); bm.transform(L.matrix_world)
    tree = BVHTree.FromBMesh(bm); bm.free()
    ok = 0
    for i in idx:
        r = tree.find_nearest(Vector(P[i]))
        if r[0] is not None and r[3] < tol:
            ok += 1
    return ok / len(idx)


def drop_inside(S, B, depth):
    """Flächen, deren Ecken alle tiefer als `depth` in der Haut stecken, entfernen."""
    P = coords(S)
    ins = np.array([(lambda r: r[1] is not None and r[0] < -depth)(B.signed(Vector(p))) for p in P])
    me = S.data
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    kill = [f for f in bm.faces if all(ins[v.index] for v in f.verts)]
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(me); bm.free(); me.update()
    return len(kill)


def cap_cover(cap, L, reach=0.04):
    """Anteil der Kappen-Punkte, über denen (entlang der Normale nach außen, bis 4 cm) das Spielnetz liegt. Der Hüllen-Weg verliert dünne
    Strähnen-Bänder auf dem Oberkopf – dann liegt die Kappe frei und der Wert fällt."""
    from mathutils.bvhtree import BVHTree
    bm = bmesh.new(); bm.from_mesh(L.data); bm.transform(L.matrix_world)
    tree = BVHTree.FromBMesh(bm); bm.free()
    me = cap.data
    hit = 0
    for v in me.vertices:
        r = tree.ray_cast(v.co + v.normal * 0.0005, v.normal, reach)
        if r[0] is not None:
            hit += 1
    return hit / max(len(me.vertices), 1)


def low_from_mid(hid, M, g, rec):
    B = base(g)
    info = {}
    cap, cinf = hair_cap(M, g, rec)
    info.update(cinf)
    target = rec['tris'] - cinf['cap']
    mode = rec.get('low', 'auto')
    # beide Wege rechnen; die Hülle gewinnt, wenn sie den Oberkopf fast so gut deckt wie die zusammengezogenen Strähnen
    # (gemessen: Frau-Pilot 0,48 zu 0,69 → Hülle; Mann-Pilot 0,14 zu 0,42 → Strähnen)
    W, steps = strand_low(M, target)
    info['strand_steps'] = steps
    info['cap_cover_weld'] = round(cap_cover(cap, W), 3)
    S, info['low_mode'] = W, 'weld'
    if mode in ('auto', 'voxel'):
        V, vinf = strand_voxel(M, B, target, rec.get('voxel', 0.0045))
        info.update(vinf)
        info['cap_cover_voxel'] = round(cap_cover(cap, V), 3)
        if mode == 'voxel' or info['cap_cover_voxel'] >= 0.55 * info['cap_cover_weld']:
            S, info['low_mode'] = V, 'voxel'
            bpy.data.objects.remove(W)
        else:
            bpy.data.objects.remove(V)
    # Haarspitzen, die in Schulter oder Hals stecken (Meshy-Puppe hat keine Schultern): tief drinnen weg statt 5 cm herausschieben
    # (das ergab Flossen über den Schultern); nur knapp Steckendes wird herausgeschoben
    info['inside_drop'] = drop_inside(S, B, 0.004)
    push_outside(S, B, STRAND_OFF, smooth=1, max_push=0.015)
    info['face_push'] = push_faces_outside(S, B, clear=STRAND_OFF * 0.8, max_push=0.015)
    # Verbund aus Kappe und Strähnen
    bm = bmesh.new(); bm.from_mesh(S.data); bm.from_mesh(cap.data)
    me = bpy.data.meshes.new(f'L_{hid}'); bm.to_mesh(me); bm.free()
    L = bpy.data.objects.new(f'L_{hid}', me); scene().collection.objects.link(L)
    bpy.data.objects.remove(S); bpy.data.objects.remove(cap)
    smooth_normals(L, None)
    # neue Abwicklung als einzige UV-Lage. Die zusammengezogenen Strähnen sind zerknittert (Falten über 80°): direkt abgewickelt zerfällt
    # das Netz in Tausende Mini-Inseln (Rauschen in den Karten). Darum auf einer stark geglätteten Kopie (gleiche Topologie) abwickeln
    # und die UV je Ecke übernehmen.
    U = L.copy(); U.data = L.data.copy(); U.name = 'SK_uvsrc'; scene().collection.objects.link(U)
    apply_mod(U, 'SMOOTH', factor=0.8, iterations=rec.get('uv_smooth', 40))
    U.data.uv_layers.new(name='UVMap')
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    show(U, True)
    U.select_set(True)
    bpy.context.view_layer.objects.active = U
    L0, L = L, U  # Abwicklung auf der Kopie, danach zurück
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(80), island_margin=0.002, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    info['uv_fill0'] = round(uv_fill(L), 3)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    try:
        bpy.ops.uv.select_all(action='SELECT')
    except Exception:
        pass
    try:
        bpy.ops.uv.pack_islands(margin=0.002, rotate=True, scale=True, shape_method='CONCAVE')
    except TypeError:
        bpy.ops.uv.pack_islands(margin=0.002, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    info['uv_fill'] = round(uv_fill(L), 3)
    uv = np.empty(len(U.data.loops) * 2, np.float32); U.data.uv_layers[0].data.foreach_get('uv', uv)
    L = L0
    L.data.uv_layers.new(name='UVMap'); L.data.uv_layers[0].data.foreach_set('uv', uv)
    bpy.data.objects.remove(U)
    info['islands'] = uv_islands(L)
    info['tris'] = tri_count(L)
    info['inside_final'] = inside_count(L, B, 0.0)[0]
    return L, info


def uv_islands(L):
    """Zahl der UV-Inseln (Ecken mit gleicher UV an gemeinsamen Punkten verbunden)."""
    bm = bmesh.new(); bm.from_mesh(L.data)
    uvl = bm.loops.layers.uv.active
    bm.faces.ensure_lookup_table()
    parent = list(range(len(bm.faces)))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]; a = parent[a]
        return a
    for e in bm.edges:
        if len(e.link_faces) != 2:
            continue
        f1, f2 = e.link_faces
        l1 = [l for l in f1.loops if l.edge is e][0]
        l2 = [l for l in f2.loops if l.edge is e][0]
        # gleiche UV an beiden Enden der Kante = keine Naht
        a1, b1 = l1[uvl].uv, l1.link_loop_next[uvl].uv
        a2, b2 = l2.link_loop_next[uvl].uv, l2[uvl].uv
        if (a1 - a2).length < 1e-5 and (b1 - b2).length < 1e-5:
            ra, rb = find(f1.index), find(f2.index)
            if ra != rb:
                parent[ra] = rb
    n = len({find(i) for i in range(len(parent))})
    bm.free()
    return n


def uv_fill(L):
    """Anteil der Karte, den die UV-Inseln bedecken (Summe der Dreiecksflächen im UV-Raum)."""
    me = L.data
    me.calc_loop_triangles()
    nt = len(me.loop_triangles)
    tl = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', tl); tl = tl.reshape(nt, 3)
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    a, b, c = uv[tl[:, 0]], uv[tl[:, 1]], uv[tl[:, 2]]
    return float(np.abs((b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])).sum() / 2)


# ---------------------------------------------------------------- 4. Bake
def cycles_setup(samples):
    sc = scene()
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA'):
            try:
                prefs.compute_device_type = kind
            except TypeError:
                continue
            prefs.get_devices()
            devs = [dv for dv in prefs.devices if dv.type == kind]
            if devs:
                for dv in prefs.devices:
                    dv.use = dv.type == kind
                sc.cycles.device = 'GPU'
                break
    except Exception as e:
        log('gpu', repr(e))
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    return sc.cycles.device


def bake_pass(M, L, img, kind, samples, **kw):
    cycles_setup(samples)
    mat = L.data.materials[0]
    node = next(n for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE')
    node.image = img
    mat.node_tree.nodes.active = node
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    show(M, True); show(L, True)
    M.select_set(True); L.select_set(True)
    bpy.context.view_layer.objects.active = L
    t = time.time()
    bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=0.010, max_ray_distance=0.03, margin=16,
                        margin_type='EXTEND', use_clear=True, target='IMAGE_TEXTURES', **kw)
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32); img.pixels.foreach_get(a)
    log('bake', kind, f'{time.time() - t:.0f}s')
    return a.reshape(img.size[1], img.size[0], 4)


def uv_cover(L, size):
    """Bildpunkte, die ein Dreieck des Spielnetzes abdeckt (für Mittelwerte; der Bake-Rand liegt außerhalb)."""
    me = L.data
    me.calc_loop_triangles()
    nt = len(me.loop_triangles)
    tl = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', tl); tl = tl.reshape(nt, 3)
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    cov = np.zeros((size, size), bool)
    A = uv[tl] * size
    for t in range(nt):
        a = A[t]
        x0 = max(int(np.floor(a[:, 0].min())), 0); x1 = min(int(np.ceil(a[:, 0].max())), size - 1)
        y0 = max(int(np.floor(a[:, 1].min())), 0); y1 = min(int(np.ceil(a[:, 1].max())), size - 1)
        if x1 < x0 or y1 < y0:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        d = (a[1, 1] - a[2, 1]) * (a[0, 0] - a[2, 0]) + (a[2, 0] - a[1, 0]) * (a[0, 1] - a[2, 1])
        if abs(d) < 1e-9:
            continue
        w0 = ((a[1, 1] - a[2, 1]) * (gx - a[2, 0]) + (a[2, 0] - a[1, 0]) * (gy - a[2, 1])) / d
        w1 = ((a[2, 1] - a[0, 1]) * (gx - a[2, 0]) + (a[0, 0] - a[2, 0]) * (gy - a[2, 1])) / d
        m = (w0 >= 0) & (w1 >= 0) & (1 - w0 - w1 >= 0)
        cov[(gy[m] - 0.5).astype(int), (gx[m] - 0.5).astype(int)] = True
    return cov


def emit_source(M):
    """Quell-Material des Mittelnetzes: Emission aus einem Punkt-Attribut (Bake-Art EMIT gibt den Wert unverändert weiter)."""
    mat = bpy.data.materials.new('SK_BakeSource'); mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    at = nt.nodes.new('ShaderNodeAttribute')
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    M.data.materials.clear(); M.data.materials.append(mat)
    for p in M.data.polygons:
        p.material_index = 0

    def use(attr, fac=False):
        for l in list(em.inputs['Color'].links):
            nt.links.remove(l)
        if attr is None:                          # Treffer-Maske: überall Weiß
            em.inputs['Color'].default_value = (1, 1, 1, 1)
            return
        at.attribute_name = attr
        nt.links.new(at.outputs['Fac' if fac else 'Color'], em.inputs['Color'])
    return use


def fill_miss(a, known, iters=96):
    """Bildpunkte ohne Treffer (dort liegt im Mittelnetz keine Fläche über der Kappe) aus den Nachbarn mit Treffer auffüllen."""
    a = a.copy()
    k = known.copy()
    for _ in range(iters):
        if k.all():
            break
        acc = np.zeros_like(a); cnt = np.zeros(k.shape, np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                kk = np.roll(np.roll(k, dy, 0), dx, 1)
                aa = np.roll(np.roll(a, dy, 0), dx, 1)
                acc += aa * kk[..., None] if a.ndim == 3 else aa * kk
                cnt += kk
        new = (~k) & (cnt > 0)
        if not new.any():
            break
        if a.ndim == 3:
            a[new] = acc[new] / cnt[new][:, None]
        else:
            a[new] = acc[new] / cnt[new]
        k |= new
    return a


def neutral_green(M):
    """Grünstichige Punkte (Saum zur Puppe) bekommen die mittlere Haarfarbe, bevor gebacken wird."""
    me = M.data
    a = np.empty(len(me.vertices) * 4, np.float32); me.color_attributes['skc'].data.foreach_get('color', a); a = a.reshape(-1, 4)
    c = a[:, :3]
    gish = (a[:, 3] > 0.15) | ((c[:, 1] > c[:, 0] * 1.15) & (c[:, 1] > c[:, 2] * 1.1) & (c[:, 1] - np.minimum(c[:, 0], c[:, 2]) > 0.05))
    if gish.any() and (~gish).any():
        a[gish, :3] = c[~gish].mean(0)
        me.color_attributes['skc'].data.foreach_set('color', a.ravel())
    return int(gish.sum())


def bake_maps(hid, M, L, rec):
    size = rec['tex']
    name = f'hair_{hid}'
    mat = bpy.data.materials.new('SK_BakeTarget'); mat.use_nodes = True
    mat.node_tree.nodes.new('ShaderNodeTexImage')
    L.data.materials.clear(); L.data.materials.append(mat)
    green_fixed = neutral_green(M)
    src = emit_source(M)
    imgs = {k: bpy.data.images.new(f'sk_{k}', size, size, alpha=True, float_buffer=True) for k in ('nrm', 'dif', 'rgh', 'ao', 'hit')}
    for im in imgs.values():
        im.colorspace_settings.name = 'Non-Color'
    # nur Mittelnetz, Spielnetz und der eigene Körper zählen (Verdeckung am Kopf = echte Tiefe am Haaransatz)
    keep = {M.name, L.name}
    vis = {}
    for o in scene().objects:
        vis[o.name] = o.hide_render
        if o.type == 'MESH' and o.name not in keep and not o.name.startswith(f'SK_Body_{base_g(L)}') and not o.name.startswith(f'SK_Face_{base_g(L)}'):
            o.hide_render = True
    w = scene().world or bpy.data.worlds.new('SK_World')
    scene().world = w
    w.light_settings.distance = 0.045
    nrm = bake_pass(M, L, imgs['nrm'], 'NORMAL', 8, normal_space='TANGENT')
    src('skc')
    dif = bake_pass(M, L, imgs['dif'], 'EMIT', 4)
    src('skr', fac=True)
    rgh = bake_pass(M, L, imgs['rgh'], 'EMIT', 4)
    src(None)
    hit = bake_pass(M, L, imgs['hit'], 'EMIT', 1)[..., 0] > 0.5
    ao = bake_pass(M, L, imgs['ao'], 'AO', 96)
    for o in scene().objects:
        if o.name in vis:
            o.hide_render = vis[o.name]
    cov = uv_cover(L, size)
    miss = cov & ~hit
    if miss.any() and hit.any():
        dif[..., :3] = fill_miss(dif[..., :3], hit)
        rgh[..., 0] = fill_miss(rgh[..., 0], hit)
        nrm[miss, :3] = (0.5, 0.5, 1.0)
        ao[miss, :3] = 0.35                       # Lücke = Tiefe zwischen den Strähnen
    srgb = np.clip(dif[..., :3], 0, 1)             # die Attribute tragen die sRGB-Werte der Meshy-Karte
    lum = srgb @ np.array([0.2126, 0.7152, 0.0722])
    a = np.clip(ao[..., 0], 0, 1)
    deep = 0.42 + 0.58 * a                          # Tiefe zwischen den Strähnen-Bündeln
    gval = lum * deep
    mean = float(gval[cov].mean())
    gray = np.clip(gval * (0.5 / max(mean, 1e-3)), 0.03, 0.92)
    gray = gray * 0.82 + 0.09                      # weicher Boden: tiefe Lücken bleiben dunkel, aber keine schwarzen Flecken auf dem Scheitel
    r = rgh[..., 0]
    rmean = float(r[cov].mean())
    rough = np.clip(0.68 + (r - rmean) * 0.35 + (1 - a) * 0.07, 0.60, 0.80)
    one = np.ones((size, size, 1), np.float32)
    out = os.path.join(TMP, name)
    os.makedirs(out, exist_ok=True)
    save_map(np.dstack([np.repeat(gray[..., None], 3, 2), one]), os.path.join(out, f'{name}_col.png'))
    save_map(np.dstack([nrm[..., :3], one]), os.path.join(out, f'{name}_nrm.png'))
    save_map(np.dstack([one, rough[..., None], np.zeros_like(one), one]), os.path.join(out, f'{name}_orm.png'))
    # Grün-Kontrolle auf der gebackenen Farbe (vor dem Grau): Anteil grünstichiger Bildpunkte
    gm = cov & (srgb[..., 1] > srgb[..., 0] * 1.15) & (srgb[..., 1] > srgb[..., 2] * 1.1) & (srgb[..., 1] - np.minimum(srgb[..., 0], srgb[..., 2]) > 0.06)
    stats = {'cov': round(float(cov.mean()), 3), 'lum_mean': round(float(lum[cov].mean()), 3), 'ao_mean': round(float(a[cov].mean()), 3),
             'gray_sd': round(float(gray[cov].std()), 3), 'rough_mean': round(float(rough[cov].mean()), 3), 'green_px': int(gm.sum()),
             'green_pts_fixed': green_fixed, 'miss': round(float(miss.sum()) / max(int(cov.sum()), 1), 3)}
    for im in imgs.values():
        bpy.data.images.remove(im)
    return stats


def base_g(L):
    return L['sk_sex']


def preview(hid, L, g, tint=(0.23, 0.15, 0.09)):
    """Sichtprüfung in Eevee: Spielnetz mit den gebackenen Karten, Haarfarbe = Grau × Farbton (wie im Spiel), auf dem Spielkopf."""
    name = f'hair_{hid}'
    d = os.path.join(TMP, name)
    sc = scene()
    mat = bpy.data.materials.new('SK_Prev'); mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')

    def tex(fn, nc):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(d, fn))
        if nc:
            t.image.colorspace_settings.name = 'Non-Color'
        return t
    tc = tex(f'{name}_col.png', False); tn = tex(f'{name}_nrm.png', True); to = tex(f'{name}_orm.png', True)
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1.0
    mix.inputs[7].default_value = (tint[0] * 2, tint[1] * 2, tint[2] * 2, 1)
    nt.links.new(tc.outputs['Color'], mix.inputs[6])
    nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(to.outputs['Color'], sep.inputs['Color']); nt.links.new(sep.outputs[1], bsdf.inputs['Roughness'])
    bsdf.inputs['Metallic'].default_value = 0.0
    L.data.materials.clear(); L.data.materials.append(mat)
    for o in sc.objects:
        if o.type == 'MESH':
            show(o, o is L or o.name in (f'SK_Body_{g}_skin', f'SK_Face_{g}_skin'))
    for eng in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
        try:
            sc.render.engine = eng
            break
        except TypeError:
            continue
    w = sc.world or bpy.data.worlds.new('SK_World'); sc.world = w; w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs['Color'].default_value = (0.32, 0.34, 0.38, 1); bg.inputs['Strength'].default_value = 0.6
    if not bpy.data.objects.get('SK_PrevSun'):
        sd = bpy.data.lights.new('SK_PrevSun', 'SUN'); sd.energy = 3.2
        sun = bpy.data.objects.new('SK_PrevSun', sd); sc.collection.objects.link(sun)
        sun.rotation_euler = (math.radians(50), 0, math.radians(30))
    B = base(g)
    Cv = Vector(B.mk['skull'][0]); zc = Cv.z - 0.04
    cd = bpy.data.cameras.new('SK_PrevCam'); cam = bpy.data.objects.new('SK_PrevCam', cd); sc.collection.objects.link(cam)
    cd.lens = 85
    sc.camera = cam
    sc.render.resolution_x = sc.render.resolution_y = 640
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in bpy.types.ColorManagedViewSettings.bl_rna.properties['view_transform'].enum_items] else 'Standard'
    for nm_, dv in (('front', (0.25, 1, 0.1)), ('side', (1, 0.15, 0.1)), ('back', (-0.35, -1, 0.15)), ('top', (0.2, 0.5, 1.0))):
        v = Vector(dv).normalized()
        cam.location = Vector((Cv.x, Cv.y, zc)) + v * 1.6
        cam.rotation_euler = (Vector((Cv.x, Cv.y, zc)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(B5C, 'diag', f'{hid}_prev_{nm_}.png')
        bpy.ops.render.render(write_still=True)
    L.data.materials.clear()


# ---------------------------------------------------------------- 5. Ausgabe
def export_hair(hid, L, g, rec):
    name = f'hair_{hid}'
    info = {'skin': skin_and_keys(L, g, rec)}
    L.data.materials.clear()
    info['glb'] = export_skinned(L, g, os.path.join(DEST, f'{name}_{g}.glb'))
    cp = L.copy(); cp.data = L.data.copy(); scene().collection.objects.link(cp)
    Ph, nsq = hat_squeeze(cp, g)
    d_ = Ph - coords(cp)
    for kb in cp.data.shape_keys.key_blocks:
        a = np.empty(len(Ph) * 3); kb.data.foreach_get('co', a)
        kb.data.foreach_set('co', (a.reshape(-1, 3) + d_).ravel())
    set_coords(cp, Ph)
    info['hat_squeezed'] = nsq
    info['glb_hat'] = export_skinned(cp, g, os.path.join(DEST, f'{name}_hat_{g}.glb'))
    json.dump({'tris': len(L.data.polygons)}, open(os.path.join(DEST, f'{name}_{g}.json'), 'w'))
    return info


def run_hair(hid, reuse=False, bake=True):
    g = 'male' if hid.startswith('m_') else 'female'
    rec = dict(HAIR_REC, **HAIR_EXTRA.get(hid, {}))
    t0 = time.time()
    os.makedirs(DEST, exist_ok=True)
    base(g)
    if reuse and os.path.exists(cache_path(hid)):
        M, info = load_mid(hid)
        log('cache', cache_path(hid))
    else:
        M = mid_from_raw(hid)
        info = fit_mid(hid, M, g, rec)
        save_mid(hid, M, info)
    L, linf = low_from_mid(hid, M, g, rec)
    L['sk_sex'] = g
    info['low'] = linf
    log('spielnetz', linf)
    if bake:
        info['tex'] = bake_maps(hid, M, L, rec)
        log('karten', info['tex'])
        if '--preview' in sys.argv:
            preview(hid, L, g)
    info['out'] = export_hair(hid, L, g, rec)
    info['sec'] = round(time.time() - t0, 1)
    os.makedirs(os.path.join(TMP, f'hair_{hid}'), exist_ok=True)
    json.dump(info, open(os.path.join(TMP, f'hair_{hid}', f'hair_{hid}.json'), 'w'), indent=1, default=str)
    return info


args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ids = [a for a in args if not a.startswith('--')]
for hid in ids:
    try:
        rep = run_hair(hid, reuse='--reuse' in args, bake='--nobake' not in args)
        print('FERTIG', hid, json.dumps({k: rep.get(k) for k in ('fit_mm', 'tris_mid', 'low', 'tex', 'sec')}, default=str), flush=True)
    except Exception as e:
        import traceback
        print('FEHLER', hid, repr(e), traceback.format_exc(), flush=True)
