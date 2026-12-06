# Patch 4.9.5b · Block B – Säbel mit Scheide DIREKT vom 1:1-Meshy-Rohmodell (asset_archive/494b/waffen/w_saebel.glb), unreduziert.
#
#   blender --background --factory-startup --python tools/blender/hero495/sabreraw.py -- [out=<ordner>] [noshots] [scab_len=<faktor>]
#
# Das Rohmodell trägt Säbel und Scheide nebeneinander in EINEM Netz (eine Abwicklung, ein Kartensatz). Ablauf:
#   1  Teile trennen: Klinge (eigener Körper), Gefäß (Muschel-Stichblatt, Bügel, Griff, Knauf), Scheide samt Tragringen.
#   2  Säbel in den Raum der Handhalterung (wie tools/blender/build_waffen2.py): Griffmitte am Ursprung, Griffachse +Z (im Spiel +Y),
#      Bügel nach −X (Knöchel), Klinge krümmt sich nach +X; Maßstab so, dass die Klinge 0,72 m misst (wie der bisherige Säbel).
#   3  Scheide in DENSELBEN Raum um die Klinge legen (ein gesteckter Säbel sitzt genau auf ihrem Ursprung): Mündung am Stichblatt, Mittellinie
#      auf die Klinge gedreht; in der Länge auf Klinge + Spitzen-Luft gebracht (`scab_len`, Standard: passend; 1 = Original-Länge).
#   4  Zwei GLB ohne Karten (Materialnamen = Rollen: steel = Klinge, hilt = Gefäß, scabbard), Marken in w_saebel.json (trailBase, trailTip,
#      mouth, bladeLen im Raum des Spiels), Original-UV. Karten: Original-PBR, Farbe und Relief von 4096² auf 2048² gemittelt, Rauheit/Metall unverändert (2048²).
# Ausgabe: public/assets/characters/hero495/wear/w_saebel.glb, w_saebel_scheide.glb und die Karten als PNG in qa_tmp/c495/wear/w_saebel/
# (danach `node scripts/hero495-pack.mjs w_saebel` und `node scripts/hero495-draco.mjs w_saebel`).
import sys
_SARGV = list(sys.argv)
sys.argv = [_SARGV[0]]
exec(open(r'C:/Users/asuns/Downloads/Stormnights/sturmkrone/tools/blender/hero495/wearraw.py', encoding='utf-8').read())
sys.argv = _SARGV
SARGS = _SARGV[_SARGV.index('--') + 1:] if '--' in _SARGV else []
OUT = next((a[4:] for a in SARGS if a.startswith('out=')), DEST)
SCAB_LEN = next((float(a[9:]) for a in SARGS if a.startswith('scab_len=')), None)
NAME = 'w_saebel'
BLADE_LEN = 0.72          # Klinge ab Stichblatt (m), wie der bisherige Säbel
TIP_AIR = 0.035           # Luft zwischen Klingenspitze und Scheidenende
MOUTH_UP = 0.012          # die Mündung sitzt knapp über dem Klingenansatz (das Stichblatt ist gewölbt)
FERRULE = 0.02            # Zwinge zwischen Griff und Klingenansatz (Rohmaß)


ROLE_COLOR = {'steel': (0.72, 0.74, 0.78, 1), 'hilt': (0.62, 0.48, 0.22, 1), 'scabbard': (0.2, 0.13, 0.09, 1)}


def rot2(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s], [s, c]])


def maps():
    """Original-Karten: Farbe und Relief 4096² → 2048² (Blockmittel), Rauheit und Metall 2048² unverändert; G = Rauheit, B = Metall."""
    raw = raw_tex(NAME)
    size = 2048
    c4 = load_map(os.path.join(raw, 'base_color.png'))[..., :3]
    k = c4.shape[0] // size
    col = c4.reshape(size, k, size, k, 3).mean((1, 3)).astype(np.float32) if k > 1 else c4.copy()
    del c4
    n4 = load_map(os.path.join(raw, 'normal.png'))[..., :3]
    k = n4.shape[0] // size
    nrm = n4.reshape(size, k, size, k, 3).mean((1, 3)).astype(np.float32) if k > 1 else n4.copy()
    del n4
    v = nrm * 2 - 1
    v /= np.maximum(np.linalg.norm(v, axis=2, keepdims=True), 1e-6)
    nrm = v * 0.5 + 0.5
    rough = load_map(os.path.join(raw, 'roughness.png'), size)[..., 0].copy()
    metal = load_map(os.path.join(raw, 'metallic.png'), size)[..., 0].copy()
    orm = np.dstack([np.ones_like(rough), rough, metal])
    out = os.path.join(TMP, NAME)
    os.makedirs(out, exist_ok=True)
    a1 = np.ones(col.shape[:2] + (1,), np.float32)
    save_map(np.dstack([col, a1]), os.path.join(out, f'{NAME}_col.png'))
    save_map(np.dstack([nrm, a1]), os.path.join(out, f'{NAME}_nrm.png'))
    save_map(np.dstack([orm, a1]), os.path.join(out, f'{NAME}_orm.png'))
    met = metal > 0.5
    return {'metall_anteil': round(float(met.mean()), 3), 'rauheit_metall_median': round(float(np.median(rough[met])), 3) if met.any() else None,
            'rauheit_rest_median': round(float(np.median(rough[~met])), 3)}


def centerline(X, Z, z0, z1, step=0.02):
    """Mitte und halbe Breite (x) je Höhen-Scheibe."""
    zs = []; cx = []; hw = []
    z = z0
    while z < z1:
        m = (Z >= z) & (Z < z + step)
        if m.sum() >= 2:
            zs.append(z + step / 2); cx.append((X[m].min() + X[m].max()) / 2); hw.append((X[m].max() - X[m].min()) / 2)
        z += step
    return np.array(zs), np.array(cx), np.array(hw)


def part_object(src, keep, name, slots):
    """Kopie des Rohnetzes mit nur den Punkten `keep`; slots = [(Materialname, Punkt-Maske)] – die erste passende Maske gewinnt je Fläche."""
    ob = src.copy(); ob.data = src.data.copy(); ob.name = name
    scene().collection.objects.link(ob)
    me = ob.data
    me.materials.clear()
    for nm, _ in slots:
        m = bpy.data.materials.get(nm)
        if m is None:
            # je Rolle eine eigene Grundfarbe: gleiche Materialien fasst die Draco-Stufe (dedup) sonst zu einem zusammen – die Rolle ginge verloren
            m = bpy.data.materials.new(nm)
            m.diffuse_color = ROLE_COLOR[nm]
            m.use_nodes = True
            next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = ROLE_COLOR[nm]
        me.materials.append(m)
    for p in me.polygons:
        vi = p.vertices[0]
        p.material_index = next((i for i, (_, mk) in enumerate(slots) if mk[vi]), 0)
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(~keep)[0]], context='VERTS')
    bm.to_mesh(me); bm.free(); me.update()
    return ob



def _hand_tuned_guard(path):
    """Fit-Studio-Schutz: von Hand nachgestellte Live-Dateien nie automatisch überschreiben (hand_tuned.py)."""
    import importlib.util
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hand_tuned.py')
    spec = importlib.util.spec_from_file_location('hand_tuned', here)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    mod.guard(path)


def export_static(obs, path):
    _hand_tuned_guard(path)
    # neu verknüpfte Objekte kennt die Ansichtsebene erst nach `update` (sonst bleibt die Kopie des gewählten Rohnetzes mit gewählt)
    bpy.context.view_layer.update()
    for o in list(bpy.data.objects):
        try:
            o.select_set(False)
        except RuntimeError:
            pass
    for o in obs:
        show(o, True); o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_materials='EXPORT', export_normals=True,
                              export_texcoords=True, export_yup=True, export_apply=False, export_animations=False, export_skins=False,
                              export_morph=False)
    return os.path.getsize(path)


def game(p):
    """Blender (x, y, z) → Spiel/glTF (x, z, −y)"""
    return [round(float(p[0]), 4), round(float(p[2]), 4), round(float(-p[1]), 4)]


def run(do_shots=True):
    rep = {'karten': maps()}
    print('KARTEN', rep['karten'], flush=True)
    raw = load_raw(raw_glb(NAME), 'S_raw')
    raw.data.calc_loop_triangles()
    rep['roh'] = {'verts': len(raw.data.vertices), 'tris': len(raw.data.loop_triangles)}
    weld(raw)
    P = coords(raw)
    comp = components(raw)
    ids = [int(i) for i in np.unique(comp)]
    cen = {i: P[comp == i].mean(0) for i in ids}
    ext = {i: P[comp == i].max(0) - P[comp == i].min(0) for i in ids}
    sab_ids = [i for i in ids if cen[i][0] > 0]
    scab_ids = [i for i in ids if cen[i][0] <= 0]
    blade_id = max(sab_ids, key=lambda i: ext[i][2])
    scab_main = max(scab_ids, key=lambda i: ext[i][2])
    is_blade = comp == blade_id
    is_sab = np.isin(comp, sab_ids)
    is_hilt = is_sab & ~is_blade
    is_scab = np.isin(comp, scab_ids)
    is_body = comp == scab_main
    rep['teile'] = {'klinge': int(is_blade.sum()), 'gefaess': int(is_hilt.sum()), 'scheide': int(is_body.sum()), 'ringe': int((is_scab & ~is_body).sum()),
                    'anzahl': len(ids)}

    # ---- 2  Säbel: Griffachse aus Knauf und Klingenansatz, Griffmitte zwischen Knauf-Oberkante und Stichblatt-Unterkante
    B = P[is_blade]; H = P[is_hilt]
    b0 = B[B[:, 2] < B[:, 2].min() + 0.015].mean(0)
    pm = H[H[:, 2] < H[:, 2].min() + 0.03]
    p0 = np.array([(pm[:, 0].min() + pm[:, 0].max()) / 2, (pm[:, 1].min() + pm[:, 1].max()) / 2, pm[:, 2].min()])
    ax = b0 - p0; axl = np.linalg.norm(ax); ax /= axl
    rel = H - p0
    t = rel @ ax
    rad = np.linalg.norm(rel - np.outer(t, ax), axis=1)
    # Profil nahe der Achse: größter Radius je 5-mm-Scheibe (Knauf-Kugel, Griff, dann das Stichblatt)
    prof = []
    for k in range(int(axl / 0.005) + 2):
        m = (t >= k * 0.005) & (t < (k + 1) * 0.005) & (rad < 0.034)
        prof.append(round(float(rad[m].max()) * 1000, 1) if m.any() else 0.0)
    rep['achs_profil_mm'] = prof
    # Das Muschel-Stichblatt wölbt sich weit über die Hand herab – der Griff reicht bis zur Zwinge unter dem Klingenansatz
    t_guard = axl - FERRULE
    t_blade = axl
    # Knauf-Oberkante: dort, wo der Radius nach der Kugel auf den Griff zurückfällt
    pr = np.array(prof)
    kmax = int(np.argmax(pr[:10])); t_pommel = (kmax + 1) * 0.005
    for k in range(kmax, min(len(pr), 16)):
        if pr[k] < pr[kmax] * 0.86:
            t_pommel = k * 0.005; break
    t_mid = (t_pommel + t_guard) / 2
    origin = p0 + ax * t_mid
    L_raw = float(B[:, 2].max() - (p0 + ax * t_blade)[2])
    s = BLADE_LEN / L_raw
    # Griffachse nach +Z drehen (kleinster Drehwinkel)
    zax = np.array([0.0, 0.0, 1.0])
    vx = np.cross(ax, zax); sn = np.linalg.norm(vx); cs = float(ax @ zax)
    if sn > 1e-6:
        vx /= sn
        K = np.array([[0, -vx[2], vx[1]], [vx[2], 0, -vx[0]], [-vx[1], vx[0], 0]])
        R = np.eye(3) + math.sin(math.acos(cs)) * K + (1 - cs) * (K @ K)
    else:
        R = np.eye(3)
    Q = (P - origin) @ R.T * s
    rep['saebel'] = {'achse_roh': [round(float(v), 3) for v in ax], 'neigung_grad': round(math.degrees(math.acos(cs)), 2), 'massstab': round(s, 4),
                     'griff_mm': [round(t_pommel * s * 1000), round(t_guard * s * 1000)], 'griff_laenge_mm': round((t_guard - t_pommel) * s * 1000),
                     'griff_dicke_mm': round(float(np.median(pr[int(t_pommel / 0.005) + 1:int(t_guard / 0.005) - 1])) * 2 * s, 1)}
    Bq = Q[is_blade]; Hq = Q[is_hilt]
    z_guard = float((t_blade - t_mid) * s)
    tipi = int(np.argmax(Bq[:, 2]))
    tip = Bq[tipi]
    zs, cxb, hwb = centerline(Bq[:, 0], Bq[:, 2], z_guard, float(Bq[:, 2].max()))
    cyb = float(Bq[:, 1].mean())
    base = np.array([cxb[min(2, len(cxb) - 1)], cyb, zs[min(2, len(zs) - 1)]])
    rep['saebel'].update({'spitze': [round(float(v), 4) for v in tip], 'ansatz': [round(float(v), 4) for v in base], 'stichblatt_z': round(z_guard, 4),
                          'knauf_z': round(float(Hq[:, 2].min()), 4), 'klingen_breite_mm': [round(float(hwb[1]) * 2000, 1), round(float(hwb[len(hwb) // 2]) * 2000, 1)],
                          'klingen_dicke_mm': round(float(Bq[:, 1].max() - Bq[:, 1].min()) * 1000, 1), 'buegel_x': round(float(Hq[:, 0].min()), 4),
                          'bbox': [[round(float(v), 4) for v in Q[is_sab].min(0)], [round(float(v), 4) for v in Q[is_sab].max(0)]]})

    # ---- 3  Scheide: eigener Rahmen (Hauptachse in XZ), Mündung = Ende bei den Tragringen, dann auf die Klinge legen
    S = Q[is_scab]; Sb = Q[is_body]
    c2 = Sb[:, [0, 2]].mean(0)
    w_, v_ = np.linalg.eigh(np.cov((Sb[:, [0, 2]] - c2).T))
    u = v_[:, -1]
    rings = Q[is_scab & ~is_body]
    tt = (Sb[:, [0, 2]] - c2) @ u
    side = float(((rings[:, [0, 2]] - c2) @ u).mean()) if len(rings) else float(tt.min())
    if side > 0:
        u = -u                                   # u zeigt von der Mündung zur Spitze
    perp = np.array([u[1], -u[0]])               # in XZ, rechtshändig zu (u, y)
    tt = (Sb[:, [0, 2]] - c2) @ u
    t0 = float(tt.min())
    L_s = float(tt.max() - t0)

    def frame(X):
        d = X[:, [0, 2]] - c2
        return d @ u - t0, d @ perp, X[:, 1] - float(Sb[:, 1].mean())
    tb, wb, yb = frame(Sb)
    L_b = float(tip[2] - z_guard)
    k_len = SCAB_LEN if SCAB_LEN is not None else (L_b - MOUTH_UP + TIP_AIR) / L_s
    # Mittellinie der Scheide (im eigenen Rahmen, Länge schon angepasst)
    tsc, csc, hsc = centerline(wb, tb * k_len, 0.0, L_s * k_len)
    mouth = np.array([float(np.interp(z_guard + MOUTH_UP, zs, cxb)), z_guard + MOUTH_UP])
    # Lage suchen, in der die Klinge überall Luft zur Scheidenwand hat: Drehung, Seitenversatz und Wendung; Maß = kleinste Luft je Scheibe
    best = None
    zmask = zs > mouth[1] + 0.01
    for flip in (1.0, -1.0):
        for deg in np.arange(-8, 8.01, 0.2):
            a = math.radians(deg)
            d = np.array([math.sin(a), math.cos(a)])           # Richtung Mündung → Spitze in (x, z)
            pr2 = np.array([d[1], -d[0]])
            for off in np.arange(-0.02, 0.0201, 0.001):
                pts = mouth + np.outer(tsc, d) + np.outer(csc * flip - off, pr2)
                order = np.argsort(pts[:, 1])
                cs_ = np.interp(zs[zmask], pts[order, 1], pts[order, 0]); hs_ = np.interp(zs[zmask], pts[order, 1], hsc[order])
                air = hs_ - hwb[zmask] - np.abs(cs_ - cxb[zmask])
                # über dem Scheidenende zählt die Klinge nicht mehr als „drin“
                air[zs[zmask] > pts[order, 1].max()] = -0.05
                sc_ = float(air.min())
                if best is None or sc_ > best[0]:
                    best = (sc_, flip, a, off)
    air_min, flip, a, w0 = best
    d = np.array([math.sin(a), math.cos(a)]); pr2 = np.array([d[1], -d[0]])

    def place(X):
        t_, w__, y_ = frame(X)
        xz = mouth + np.outer(t_ * k_len, d) + np.outer(w__ * flip - w0, pr2)
        return np.column_stack([xz[:, 0], y_ * flip + cyb, xz[:, 1]])
    Q[is_scab] = place(S)
    Sn = Q[is_body]
    thick = float(Sn[:, 1].max() - Sn[:, 1].min())
    rep['scheide'] = {'laenge_roh_mm': round(L_s * 1000), 'laengen_faktor': round(k_len, 3), 'laenge_mm': round(L_s * k_len * 1000), 'klinge_mm': round(L_b * 1000),
                      'dreh_grad': round(math.degrees(a), 1), 'versatz_mm': round(w0 * 1000, 1), 'gewendet': flip < 0, 'luft_mm_min': round(air_min * 1000, 1),
                      'dicke_mm': round(thick * 1000, 1), 'muendung': [round(float(mouth[0]), 4), round(cyb, 4), round(float(mouth[1]), 4)],
                      'bbox': [[round(float(v), 4) for v in Q[is_scab].min(0)], [round(float(v), 4) for v in Q[is_scab].max(0)]]}
    set_coords(raw, Q)

    # ---- 4  zwei Objekte, Marken, Export
    sab = part_object(raw, is_sab, 'saebel', [('steel', is_blade), ('hilt', is_hilt)])
    scb = part_object(raw, is_scab, 'scheide', [('scabbard', is_scab)])
    for o in (sab, scb):
        smooth_normals(o, None)
        o.data.calc_loop_triangles()
    Ps = coords(scb); scb.data.calc_loop_triangles()
    nt = len(scb.data.loop_triangles); Ts = np.empty(nt * 3, np.int32); scb.data.loop_triangles.foreach_get('vertices', Ts)
    bvh = BVHTree.FromPolygons([tuple(p_) for p_ in Ps], [tuple(int(i) for i in t_) for t_ in Ts.reshape(nt, 3)])
    out_pts = []
    for q in coords(sab)[:]:
        if q[2] < mouth[1] + 0.012 or abs(q[0]) > 0.2:
            continue
        hit = [bvh.ray_cast(Vector(q), Vector((0, sgn, 0)), 0.2)[0] is not None for sgn in (1, -1)]
        if not all(hit):
            out_pts.append([round(float(v), 3) for v in q])
    # nur Klingenpunkte: das Gefäß liegt unter der Mündung
    rep['scheide']['klinge_sichtbar'] = len(out_pts); rep['scheide']['klinge_sichtbar_wo'] = out_pts[:8]
    rep['saebel']['tris'] = len(sab.data.loop_triangles); rep['saebel']['verts'] = len(sab.data.vertices)
    rep['scheide']['tris'] = len(scb.data.loop_triangles); rep['scheide']['verts'] = len(scb.data.vertices)
    os.makedirs(OUT, exist_ok=True)
    rep['saebel']['glb'] = export_static([sab], os.path.join(OUT, f'{NAME}.glb'))
    rep['scheide']['glb'] = export_static([scb], os.path.join(OUT, f'{NAME}_scheide.glb'))
    # Marken im Raum des Spiels (Griff am Ursprung, Klinge +Y): Lichtschweif, Klingenlänge, Scheidenmündung, Griff-Maße
    rep['spiel'] = {'trailBase': game(base), 'trailTip': game(tip), 'mouth': game([mouth[0], cyb, mouth[1]]), 'bladeLen': round(float(tip[2]), 4),
                    'guardY': round(z_guard, 4), 'pommelY': round(float(Hq[:, 2].min()), 4)}
    json.dump(rep['spiel'], open(os.path.join(OUT, f'{NAME}.json'), 'w'))
    print('SAEBEL', json.dumps(rep, default=str), flush=True)
    json.dump(rep, open(os.path.join(PILOT, 'saebel.json'), 'w'), indent=1, default=str)
    if do_shots:
        show(raw, False)
        for o in (sab, scb):
            preview_material(o, NAME)
        c = Vector((0.03, 0, 0.36)); h = Vector((0, 0, 0.02))
        shots2([sab], 'saebel_teil', [('v', c, 0, 0, 1.1), ('s', c, 90, 0, 1.1), ('gv', h, 0, 0, 0.34), ('gs', h, 90, 0, 0.34), ('gh', h, 180, 0, 0.34), ('go', h, 20, 55, 0.34)], res=640)
        shots2([scb], 'saebel_scheide', [('v', c, 0, 0, 1.1), ('s', c, 90, 0, 1.1), ('m', Vector((float(mouth[0]), 0, float(mouth[1]) + 0.05)), 25, 30, 0.3)], res=640)
        shots2([sab, scb], 'saebel_gesteckt', [('v', c, 0, 0, 1.1), ('s', c, 90, 0, 1.1), ('h', c, 180, 0, 1.1), ('m', Vector((float(mouth[0]), 0, float(mouth[1]))), 25, 25, 0.36)], res=640)
    return rep


run(do_shots='noshots' not in SARGS)
print('SABRERAW FERTIG', flush=True)
