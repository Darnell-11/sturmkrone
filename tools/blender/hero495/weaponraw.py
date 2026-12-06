# Patch 4.9.5b · Block B · Schritt 3B – die übrigen 14 Waffen DIREKT vom 1:1-Meshy-Rohmodell (asset_archive/494b/waffen/), unreduziert,
# nach derselben Pipeline wie der Säbel (tools/blender/hero495/sabreraw.py).
#
#   blender --background --factory-startup --python tools/blender/hero495/weaponraw.py -- <w_name> [<w_name> …] [out=<ordner>] [noshots]
#
# Arten (WREC):
#   blade  Klinge mit Griff (Langschwert, Großschwert, Doppelklinge): Stichblatt/Parierstange aus dem Breitenprofil, Klinge = alles über dem
#          Stichblatt (Rolle steel, getönt wie der Säbel), Gefäß = Rolle hilt. Raum der Handhalterung wie beim Säbel: Griffpunkt am Ursprung,
#          Griffachse +Z (im Spiel +Y), gekrümmte Klingen krümmen sich nach +X (Schneide −X, wie der Säbel), gerade Klingen liegen mit der Breite
#          in X. Mit Scheide (Rohmodell liegt daneben): Mündung ans Stichblatt, Achse und Krümmung auf die Klinge, Länge auf Klinge + Luft.
#   staff  Stab, Zepter, Kreisel-Zepter: Achse +Z, Griffpunkt bei `grip` (Anteil der Länge von unten), alles Rolle hilt (ungetönt).
#   prop   Buch, Schlagring, Cestus: nur Maßstab und Mitte (`size` = längste Kante in m); die Lage in der Hand setzt das Spiel (heroWeapons.ts).
# Ausgabe je Waffe: public/assets/characters/hero495/wear/<name>.glb (+ <name>_scheide.glb), <name>.json (Marken im Raum des Spiels) und die
# Original-PBR-Karten (Farbe/Relief gemittelt, Rauheit/Metall) als PNG in qa_tmp/c495/wear/<name>/ (2048² Klingen, 1024² sonst);
# danach `node scripts/hero495-pack.mjs <namen>` und `node scripts/hero495-draco.mjs <namen>`.
import sys
_SARGV = list(sys.argv)
sys.argv = [_SARGV[0]]
exec(open(r'C:/Users/asuns/Downloads/Stormnights/sturmkrone/tools/blender/hero495/wearraw.py', encoding='utf-8').read())
sys.argv = _SARGV
SARGS = _SARGV[_SARGV.index('--') + 1:] if '--' in _SARGV else []
OUT = next((a[4:] for a in SARGS if a.startswith('out=')), DEST)
NAMES = [a for a in SARGS if a.startswith('w_')]

# length = Gesamtlänge (m, Raum der Handhalterung; das Spiel skaliert die Halterung mit 0,8), grip = Griffpunkt (Anteil vom Knauf bis zum
# Stichblatt-Unterrand bzw. vom Stabende), tex = Kantenlänge der Karten
WREC = {
    'w_langschwert':  dict(kind='blade', length=1.30, grip=0.72, tex=2048, scab=True),
    'w_grossschwert': dict(kind='blade', length=1.60, grip=0.74, tex=2048),
    'w_doppelklinge': dict(kind='blade', length=0.80, grip=0.50, tex=2048, scab=True),
    'w_feuer':        dict(kind='staff', length=0.92, grip=0.32, tex=1024),   # Block C2: kompakter, schlanker Fokus (≈ 0,74 m im Spiel) wie Blitz und Wind
    'w_eis':          dict(kind='staff', length=1.55, grip=0.36, tex=1024),
    'w_blitz':        dict(kind='staff', length=0.85, grip=0.30, tex=1024),   # Block B: kompakter Fokus (dicker Wickelgriff)
    'w_wind':         dict(kind='staff', length=0.85, grip=0.32, tex=1024),   # Block B: kompakter Fokus (Traumfänger am Griff)
    'w_sonne':        dict(kind='staff', length=1.55, grip=0.36, tex=1024),
    'w_mond':         dict(kind='staff', length=1.55, grip=0.36, tex=1024),
    'w_himmelslicht': dict(kind='staff', length=1.55, grip=0.36, tex=1024),
    'w_schwarzloch':  dict(kind='staff', length=0.60, grip=0.17, tex=1024),   # Block B: Griff war zu klobig
    'w_wasser':       dict(kind='prop', size=0.36, tex=1024),
    'w_schlagring':   dict(kind='prop', size=0.125, tex=1024),
    'w_cestus':       dict(kind='prop', size=0.17, tex=1024),
}
TIP_AIR = 0.03
MOUTH_UP = 0.008
ROLE_COLOR = {'steel': (0.72, 0.74, 0.78, 1), 'hilt': (0.62, 0.48, 0.22, 1), 'scabbard': (0.2, 0.13, 0.09, 1)}


def maps(name, size):
    """Original-Karten: Farbe und Relief blockgemittelt auf `size`², Rauheit und Metall auf `size`²; ORM: G = Rauheit, B = Metall."""
    raw = raw_tex(name)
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
    out = os.path.join(TMP, name)
    os.makedirs(out, exist_ok=True)
    a1 = np.ones(col.shape[:2] + (1,), np.float32)
    save_map(np.dstack([col, a1]), os.path.join(out, f'{name}_col.png'))
    save_map(np.dstack([nrm, a1]), os.path.join(out, f'{name}_nrm.png'))
    save_map(np.dstack([orm, a1]), os.path.join(out, f'{name}_orm.png'))
    met = metal > 0.5
    return {'groesse': size, 'metall_anteil': round(float(met.mean()), 3)}


def part_object(src, keep, name, slots):
    """Kopie des Rohnetzes mit nur den Punkten `keep`; slots = [(Rolle, Punkt-Maske)] – die erste passende Maske gewinnt je Fläche."""
    ob = src.copy(); ob.data = src.data.copy(); ob.name = name
    scene().collection.objects.link(ob)
    me = ob.data
    me.materials.clear()
    for nm, _ in slots:
        m = bpy.data.materials.get(nm)
        if m is None:
            m = bpy.data.materials.new(nm)
            m.diffuse_color = ROLE_COLOR[nm]
            m.use_nodes = True
            next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = ROLE_COLOR[nm]
        me.materials.append(m)
    for p in me.polygons:
        vs = list(p.vertices)
        p.material_index = next((i for i, (_, mk) in enumerate(slots) if sum(bool(mk[v]) for v in vs) * 2 > len(vs)), len(slots) - 1)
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


def rot_to_z(ax):
    """Drehung (3×3), die die Richtung `ax` auf +Z legt (kleinster Winkel)"""
    ax = ax / np.linalg.norm(ax)
    z = np.array([0.0, 0.0, 1.0])
    v = np.cross(ax, z); s = np.linalg.norm(v); c = float(ax @ z)
    if s < 1e-8:
        return np.eye(3) if c > 0 else np.diag([1.0, -1.0, -1.0])
    v /= s
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + s * K + (1 - c) * (K @ K)


def rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.0]])


def slices(Q, z0, z1, step):
    """je Höhen-Scheibe: Mitte (x, y), Ausdehnung (x, y)"""
    out = []
    z = z0
    while z < z1:
        m = (Q[:, 2] >= z) & (Q[:, 2] < z + step)
        if m.sum() >= 3:
            q = Q[m]
            out.append((z + step / 2, (q[:, 0].min() + q[:, 0].max()) / 2, (q[:, 1].min() + q[:, 1].max()) / 2,
                        q[:, 0].max() - q[:, 0].min(), q[:, 1].max() - q[:, 1].min()))
        z += step
    return np.array(out)


def bow_dir(S):
    """Krümmung einer Mittellinie (Scheiben): Abweichung der Mitte von der Sehne Anfang → Ende, als Richtung in XY und Betrag"""
    if len(S) < 5:
        return np.zeros(2), 0.0
    a = S[0, 1:3]; b = S[-1, 1:3]
    t = (S[:, 0] - S[0, 0]) / max(S[-1, 0] - S[0, 0], 1e-6)
    dev = S[:, 1:3] - (a[None, :] + t[:, None] * (b - a)[None, :])
    d = dev[len(S) // 2 - len(S) // 6: len(S) // 2 + len(S) // 6 + 1].mean(0)
    n = float(np.linalg.norm(d))
    return (d / n if n > 1e-9 else np.zeros(2)), n


def width_dir(Q):
    """Hauptrichtung des Querschnitts (XY-Ebene)"""
    d = Q[:, :2] - Q[:, :2].mean(0)
    w, v = np.linalg.eigh(d.T @ d)
    return v[:, -1]


def blade(name, rec, raw, rep):
    P = coords(raw)
    comp = components(raw)
    ids = [int(i) for i in np.unique(comp)]
    ext = {i: P[comp == i].max(0) - P[comp == i].min(0) for i in ids}
    cen = {i: P[comp == i].mean(0) for i in ids}
    longest = max(ids, key=lambda i: ext[i][2])
    if rec.get('scab'):
        sgn = 1.0 if cen[longest][0] > 0 else -1.0
        sword_ids = [i for i in ids if cen[i][0] * sgn > 0]
        scab_ids = [i for i in ids if cen[i][0] * sgn <= 0]
    else:
        sword_ids = ids; scab_ids = []
    is_sw = np.isin(comp, sword_ids); is_sc = np.isin(comp, scab_ids)
    S = P[is_sw]
    zlo, zhi = float(S[:, 2].min()), float(S[:, 2].max())
    L = zhi - zlo
    # Stichblatt: breiteste Scheibe im unteren Teil (bis 55 % der Länge)
    sl = slices(S, zlo, zhi, L / 160)
    wid = np.maximum(sl[:, 3], sl[:, 4])
    low = sl[:, 0] < zlo + 0.55 * L
    gi = int(np.argmax(np.where(low, wid, -1)))
    # zusammenhängender Bereich um das Maximum mit > 60 % der Breite
    a = gi
    while a > 0 and wid[a - 1] > 0.6 * wid[gi]:
        a -= 1
    b = gi
    while b < len(wid) - 1 and wid[b + 1] > 0.6 * wid[gi]:
        b += 1
    z_glo = float(sl[a, 0] - L / 320); z_ghi = float(sl[b, 0] + L / 320)
    # Griffachse: Mittellinie unter dem Stichblatt (ohne Knauf-Ende)
    gm = (S[:, 2] > zlo + 0.15 * (z_glo - zlo)) & (S[:, 2] < z_glo - 0.05 * (z_glo - zlo))
    G = S[gm]
    gs = slices(G, float(G[:, 2].min()), float(G[:, 2].max()), (z_glo - zlo) / 20)
    c0 = np.array([gs[0, 1], gs[0, 2], gs[0, 0]]); c1 = np.array([gs[-1, 1], gs[-1, 2], gs[-1, 0]])
    ax = c1 - c0; ax /= np.linalg.norm(ax)
    p_grip = c0 + ax * ((zlo + rec['grip'] * (z_glo - zlo) - c0[2]) / ax[2])
    s = rec['length'] / L
    R = rot_to_z(ax)
    Q = (P - p_grip) @ R.T * s
    # Klinge: Krümmung nach +X (Schneide −X), sonst Breite in X
    Sq = Q[is_sw]
    zg_hi = float((np.array([0, 0, z_ghi]) - p_grip)[2] * s)
    zg_lo = float((np.array([0, 0, z_glo]) - p_grip)[2] * s)
    Bm = Sq[:, 2] > zg_hi
    bs = slices(Sq[Bm], zg_hi, float(Sq[:, 2].max()), 0.01)
    d, n = bow_dir(bs)
    if n > 0.008:
        ang = math.pi - math.atan2(d[1], d[0]); mode = 'kruemmung'      # Bauch (Schneide) nach −X wie der Säbel
    else:
        wd = width_dir(Sq[Bm]); ang = -math.atan2(wd[1], wd[0]); mode = 'breite'
    Rz = rot_z(ang)
    Q = Q @ Rz.T
    Sq = Q[is_sw]
    is_blade = is_sw & (Q[:, 2] > zg_hi)
    tip = Sq[int(np.argmax(Sq[:, 2]))]
    bs = slices(Q[is_blade], zg_hi, float(tip[2]), 0.01)
    base = np.array([bs[min(2, len(bs) - 1), 1], bs[min(2, len(bs) - 1), 2], bs[min(2, len(bs) - 1), 0]])
    rep['klinge'] = {'massstab': round(s, 4), 'achse_neigung_grad': round(math.degrees(math.acos(min(1, abs(ax[2])))), 2), 'ausrichtung': mode,
                     'kruemmung_mm': round(n * 1000, 1), 'stichblatt_z': [round(zg_lo, 4), round(zg_hi, 4)], 'knauf_z': round(float(Sq[:, 2].min()), 4),
                     'spitze': [round(float(v), 4) for v in tip], 'klingen_laenge': round(float(tip[2] - zg_hi), 4),
                     'bbox': [[round(float(v), 4) for v in Sq.min(0)], [round(float(v), 4) for v in Sq.max(0)]]}
    marks = {'trailBase': game(base), 'trailTip': game(tip), 'bladeLen': round(float(tip[2]), 4), 'guardY': round(zg_hi, 4),
             'pommelY': round(float(Sq[:, 2].min()), 4), 'len': round(float(Sq[:, 2].max() - Sq[:, 2].min()), 4)}
    if scab_ids:
        C = P[is_sc]
        # Mittellinie nur aus dem Scheidenkörper (längster Teil; Kordeln, Clips und Tragringe verschieben sonst die Mitte)
        scab_main = max(scab_ids, key=lambda i: ext[i][2])
        cb = (comp == scab_main)[is_sc]
        Cb = C[cb]
        cz0, cz1 = float(Cb[:, 2].min()), float(Cb[:, 2].max())
        cs = slices(Cb, cz0, cz1, (cz1 - cz0) / 80)
        mouth_r = np.array([cs[-1, 1], cs[-1, 2], cs[-1, 0]])   # Mündung oben (Rohmodell: Scheide steht neben der Klinge, Mündung oben)
        end_r = np.array([cs[0, 1], cs[0, 2], cs[0, 0]])
        cax = end_r - mouth_r; Ls = float(np.linalg.norm(cax)); cax /= Ls
        Cq = (C - mouth_r) @ rot_to_z(cax).T                      # Mündung am Ursprung, Ende bei +Ls (reine Drehung, keine Spiegelung)
        csl = slices(Cq[cb], 0, Ls, Ls / 60)
        dc, nc = bow_dir(csl)
        # gekrümmt: Bauch (Schneidenseite) wie die Klinge nach −X; gerade: Breite in X
        if n > 0.008 and nc > 0.002:
            a_c = math.pi - math.atan2(dc[1], dc[0])
        else:
            wd = width_dir(Cq[cb]); a_c = -math.atan2(wd[1], wd[0])
        Cq = Cq @ rot_z(a_c).T
        L_blade = float(tip[2] - zg_hi)
        k_len = float(np.clip((L_blade - MOUTH_UP + TIP_AIR) / Ls / s, 0.75, 1.3)) * s
        Cq = Cq * np.array([s, s, k_len])
        Cq[:, 2] += zg_hi + MOUTH_UP
        # Mittellinie der Scheide auf die Mittellinie der Klinge legen (die Scheide folgt der Krümmung der Klinge), Querschnitt so weit
        # aufweiten, dass die Klinge überall Luft hat (höchstens × 1,5)
        bz = bs[:, 0]
        sc = slices(Cq[cb], float(Cq[cb][:, 2].min()), float(Cq[cb][:, 2].max()), 0.008)
        zc = Cq[:, 2]
        # glatte Mittellinien (Ausgleichsparabel; Kordel, Beschläge und Zacken stören nicht)
        def fit(z, v, w=None):
            return np.poly1d(np.polyfit(z, v, 2, w=w))
        fbx, fby = fit(bz, bs[:, 1]), fit(bz, bs[:, 2])
        fcx, fcy = fit(sc[:, 0], sc[:, 1]), fit(sc[:, 0], sc[:, 2])
        bx, by, cx, cy = fbx(zc), fby(zc), fcx(zc), fcy(zc)
        inside = (bz > zg_hi + 0.03) & (bz < sc[:, 0].max() - 0.01)
        hx = np.interp(bz, sc[:, 0], sc[:, 3]) / 2; hy = np.interp(bz, sc[:, 0], sc[:, 4]) / 2
        offx = np.abs(bs[:, 1] - fbx(bz)); offy = np.abs(bs[:, 2] - fby(bz))
        need = max(float(((bs[:, 3] / 2 + offx + 0.002) / np.maximum(hx, 1e-4))[inside].max()), float(((bs[:, 4] / 2 + offy + 0.0015) / np.maximum(hy, 1e-4))[inside].max()), 1.0)
        kw = min(need, 1.35)
        Cq[:, 0] = bx + (Cq[:, 0] - cx) * kw
        Cq[:, 1] = by + (Cq[:, 1] - cy) * kw
        # Mündungsbeschlag (auch außerhalb des Körpers) sitzt über dem Stichblatt, nie darum herum
        Cq[:, 2] += zg_hi + MOUTH_UP - float(Cq[:, 2].min())
        sc = slices(Cq[cb], float(Cq[cb][:, 2].min()), float(Cq[cb][:, 2].max()), 0.008)
        inside = (bz > zg_hi + 0.03) & (bz < sc[:, 0].max() - 0.01)
        airx = (np.interp(bz, sc[:, 0], sc[:, 3]) / 2 - bs[:, 3] / 2 - np.abs(np.interp(bz, sc[:, 0], sc[:, 1]) - bs[:, 1]))[inside]
        airy = (np.interp(bz, sc[:, 0], sc[:, 4]) / 2 - bs[:, 4] / 2 - np.abs(np.interp(bz, sc[:, 0], sc[:, 2]) - bs[:, 2]))[inside]
        air_min = float(min(airx.min(), airy.min())) if airx.size else -1.0
        rep['scheide_weite'] = round(kw, 3)
        dx = 0.0; flip = 1.0
        Q[is_sc] = Cq
        rep['scheide'] = {'laenge_roh': round(Ls, 4), 'laenge': round(float(Cq[:, 2].max() - Cq[:, 2].min()), 4), 'luft_mm_min': round(air_min * 1000, 1),
                          'gewendet': flip < 0, 'versatz_mm': round(dx * 1000, 1), 'kruemmung_roh_mm': round(nc * 1000, 1),
                          'bbox': [[round(float(v), 4) for v in Cq.min(0)], [round(float(v), 4) for v in Cq.max(0)]]}
        marks['mouth'] = game([float(np.interp(zg_hi + MOUTH_UP, bs[:, 0], bs[:, 1])), float(np.mean(bs[:, 2])), zg_hi + MOUTH_UP])
    set_coords(raw, Q)
    obs = [part_object(raw, is_sw, name, [('steel', is_blade), ('hilt', is_sw)])]
    if scab_ids:
        obs.append(part_object(raw, is_sc, name + '_scheide', [('scabbard', is_sc)]))
        # Klinge sichtbar? Strahlen ±X/±Y aus jedem Klingenpunkt (über dem Mundblech) müssen die Scheide treffen
        scb = obs[1]; Ps = coords(scb); scb.data.calc_loop_triangles()
        nt = len(scb.data.loop_triangles); Ts = np.empty(nt * 3, np.int32); scb.data.loop_triangles.foreach_get('vertices', Ts)
        bvh = BVHTree.FromPolygons([tuple(p_) for p_ in Ps], [tuple(int(i) for i in t_) for t_ in Ts.reshape(nt, 3)])
        outp = []
        for q in Q[is_blade]:
            if q[2] < zg_hi + 0.02:
                continue
            if not all(bvh.ray_cast(Vector(q), Vector(d_), 0.2)[0] is not None for d_ in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0))):
                outp.append([round(float(v), 3) for v in q])
        rep['scheide']['klinge_sichtbar'] = len(outp); rep['scheide']['klinge_sichtbar_wo'] = outp[:6]
    return obs, marks


def staff(name, rec, raw, rep):
    P = coords(raw)
    zlo, zhi = float(P[:, 2].min()), float(P[:, 2].max())
    L = zhi - zlo
    # Schaftachse: Mittellinie im unteren Drittel (Griff)
    sl = slices(P[(P[:, 2] > zlo + 0.03 * L) & (P[:, 2] < zlo + 0.45 * L)], zlo + 0.03 * L, zlo + 0.45 * L, L / 40)
    sl = sl[np.maximum(sl[:, 3], sl[:, 4]) < 0.12 * L]
    c0 = np.array([sl[0, 1], sl[0, 2], sl[0, 0]]); c1 = np.array([sl[-1, 1], sl[-1, 2], sl[-1, 0]])
    ax = c1 - c0; ax /= np.linalg.norm(ax)
    g = c0 + ax * ((zlo + rec['grip'] * L - c0[2]) / ax[2])
    s = rec['length'] / L
    Q = (P - g) @ rot_to_z(ax).T * s
    set_coords(raw, Q)
    top = Q[int(np.argmax(Q[:, 2]))]
    rep['stab'] = {'massstab': round(s, 4), 'achse_neigung_grad': round(math.degrees(math.acos(min(1, abs(ax[2])))), 2),
                   'schaft_dicke_mm': round(float(np.median(np.maximum(sl[:, 3], sl[:, 4]))) * s * 1000, 1),
                   'bbox': [[round(float(v), 4) for v in Q.min(0)], [round(float(v), 4) for v in Q.max(0)]]}
    allm = np.ones(len(Q), bool)
    marks = {'trailBase': game([0, 0, float(Q[:, 2].max()) * 0.7]), 'trailTip': game(top), 'len': round(float(Q[:, 2].max() - Q[:, 2].min()), 4),
             'topY': round(float(Q[:, 2].max()), 4), 'bottomY': round(float(Q[:, 2].min()), 4)}
    return [part_object(raw, allm, name, [('hilt', allm)])], marks


def prop(name, rec, raw, rep):
    P = coords(raw)
    c = (P.min(0) + P.max(0)) / 2
    s = rec['size'] / float((P.max(0) - P.min(0)).max())
    Q = (P - c) * s
    set_coords(raw, Q)
    rep['teil'] = {'massstab': round(s, 4), 'mass_mm': [round(float(v) * 1000, 1) for v in (Q.max(0) - Q.min(0))]}
    allm = np.ones(len(Q), bool)
    marks = {'size': [round(float(v), 4) for v in game(Q.max(0) - Q.min(0))]}
    marks['size'] = [abs(v) for v in marks['size']]
    return [part_object(raw, allm, name, [('hilt', allm)])], marks


def run_one(name, do_shots):
    rec = WREC[name]
    RAWSUB[name] = 'waffen'
    rep = {'name': name, 'karten': maps(name, rec['tex'])}
    raw = load_raw(raw_glb(name), 'W_raw_' + name)
    raw.data.calc_loop_triangles()
    rep['roh'] = {'verts': len(raw.data.vertices), 'tris': len(raw.data.loop_triangles)}
    weld(raw)
    obs, marks = {'blade': blade, 'staff': staff, 'prop': prop}[rec['kind']](name, rec, raw, rep)
    for o in obs:
        smooth_normals(o, None)
        o.data.calc_loop_triangles()
    os.makedirs(OUT, exist_ok=True)
    rep['glb'] = {}
    for o in obs:
        rep['glb'][o.name] = {'tris': len(o.data.loop_triangles), 'bytes': export_static([o], os.path.join(OUT, f'{o.name}.glb'))}
    marks['kind'] = rec['kind']
    json.dump(marks, open(os.path.join(OUT, f'{name}.json'), 'w'))
    rep['spiel'] = marks
    print('WAFFE', json.dumps(rep, default=str), flush=True)
    if do_shots:
        show(raw, False)
        for o in obs:
            preview_material(o, name)
        Pm = np.vstack([coords(o) for o in obs])
        c = Vector(((Pm.min(0) + Pm.max(0)) / 2).tolist()); e = float((Pm.max(0) - Pm.min(0)).max()) * 1.12
        shots2(obs, 'waffe_' + name, [('v', c, 0, 0, e), ('s', c, 90, 0, e), ('o', c, 35, 35, e)], res=560)
        if len(obs) > 1:
            shots2(obs[:1], 'waffe_' + name + '_klinge', [('v', c, 0, 0, e), ('s', c, 90, 0, e)], res=560)
            shots2(obs[1:], 'waffe_' + name + '_scheide', [('v', c, 0, 0, e), ('s', c, 90, 0, e)], res=560)
    for o in obs + [raw]:
        bpy.data.objects.remove(o, do_unlink=True)
    for im in list(bpy.data.images):
        if im.users == 0:
            bpy.data.images.remove(im)
    return rep


for _n in NAMES:
    run_one(_n, 'noshots' not in SARGS)
print('WEAPONRAW FERTIG', flush=True)
