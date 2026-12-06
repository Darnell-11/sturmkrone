# Block C1 · Umhänge (cape_kapitaen, cape_schal, cape_schulterpanzer) DIREKT vom Meshy-Rohmodell, je Geschlecht eigenständig.
#
#   blender --background --factory-startup --python tools/blender/hero495/capes495.py -- <teil> [sex=male|female] [stage=fit|full] [out=<ordner>]
#
# Gleiche Pipeline wie wearraw.py (Lage auf der Puppe → Zielkörper → Puppe heraus → Gewichte + 18 Shape Keys → Export ohne Material),
# aber mit den Regeln eines Umhangs statt eines Hemds:
#   · der Umhang liegt ÜBER jedem Oberteil: Hüllhöhe aller Oberteile dieser Grundfigur (Abstand zur Haut je Stelle) + Luft – wer darunter
#     liegt, wird entlang der Hautrichtung herausgeschoben, die Verschiebung über das Netz geglättet (kein Punkt wandert nach innen);
#   · er deckt keine Haut ab (`cover` leer): darunter trägt die Figur immer ihr Oberteil bzw. die eigene Haut;
#   · kein Schlank-Ziehen, kein Umschlagen freier Ränder zur Haut hin (der Stoff hängt frei).
# Danach: node scripts/hero495-pack.mjs cape_<id> · node scripts/hero495-draco.mjs cape_<id>
import sys
_AC = list(sys.argv)
sys.argv = [_AC[0]]
exec(open(r'C:/Users/asuns/Downloads/Stormnights/sturmkrone/tools/blender/hero495/wearraw.py', encoding='utf-8').read())
sys.argv = _AC
CARGS = _AC[_AC.index('--') + 1:] if '--' in _AC else []

PILOT = os.path.join(ROOT, 'qa_tmp', 'c1', 'capes')
os.makedirs(PILOT, exist_ok=True)

# off = Mindestabstand zur Haut, air = Luft über der Hülle der Oberteile, tris = Obergrenze,
# arm = Anteil der Oberarm-Gewichte, der bleibt (Rest wandert auf Schlüsselbein + oberen Brustkorb: ein Umhang hängt an den Schultern,
#       nicht an den Armen – sonst klappt er beim Senken der Arme in den Rumpf), hips = Hüft-Anteil der hängenden Bahn unter dem Schritt
_CAPE = dict(kind='body', band=0.035, ref='auto', cape=True, coat=True)
RAWREC.update({
    # Block C1: die lange Bahn des Kapitänsumhangs trägt unter dem Schritt DIESELBEN Gewichte wie die Mantelschöße der Oberteile
    # (wear495 `coat_skirt`: depth 0,22 · hips 0,35 · half 0,07) – mit 0,62 Hüfte blieb sie stehen, während der Schoß des Waffenrocks dem
    # Oberschenkel folgte und in der Hafen-Haltung hinten durch die Bahn stach. `edge` = längste Kante der Bahn (siehe split_long).
    'cape_kapitaen':       R(_CAPE, off=0.010, air=0.005, tris=9000, arm=0.0, hips=0.35, depth=0.22, half=0.07, edge=0.06),
    'cape_schal':          R(_CAPE, off=0.008, air=0.005, tris=8000, arm=0.10, hips=0.62),
    'cape_schulterpanzer': R(_CAPE, off=0.010, air=0.005, tris=9000, arm=0.42, hips=0.62),
})
_CUR = {'rec': None}
_coat_skirt_raw = coat_skirt


def coat_skirt(P, Wg, names, g, **kw):
    """Umhang-Gewichte (ersetzt hier die Mantelschoß-Regel): Arme → Schlüsselbein/Brustkorb, Kopf → Hals/Brustkorb, unter dem Schritt
    Hüfte + beide Oberschenkel (weich über die Mitte), nie Unterschenkel oder Fuß."""
    rec = _CUR['rec'] or {}
    if not rec.get('cape'):
        return _coat_skirt_raw(P, Wg, names, g, **kw)
    ix = {nm: i for i, nm in enumerate(names)}
    W = Wg.copy()
    keep = float(rec.get('arm', 0.0))
    uc = ix['J_Bip_C_UpperChest']
    for side in ('L', 'R'):
        sh = ix[f'J_Bip_{side}_Shoulder']
        up = ix.get(f'J_Bip_{side}_UpperArm')
        for nm, i in ix.items():
            if f'_{side}_' not in nm or i == sh:
                continue
            if any(k in nm for k in ('Leg', 'Foot', 'Toe')):
                continue
            k = keep if i == up else 0.0
            mv = W[:, i] * (1 - k)
            # Unterarm, Hand, Finger: ganz auf den Oberarm-Anteil bzw. die Schulter
            W[:, i] -= mv
            W[:, sh] += mv * 0.55; W[:, uc] += mv * 0.45
    hd, nk = ix['J_Bip_C_Head'], ix['J_Bip_C_Neck']
    W[:, uc] += W[:, hd] * 0.6 + W[:, nk] * 0.5
    W[:, nk] = W[:, nk] * 0.5 + W[:, hd] * 0.4
    W[:, hd] = 0
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    return _coat_skirt_raw(P, W, names, g, depth=float(rec.get('depth', 0.30)), hips_share=float(rec.get('hips', 0.6)), half=float(rec.get('half', 0.10)))


_views_raw = views_for


def views_for(name, g):
    if not name.startswith('cape_'):
        return _views_raw(name, g)
    r = rig(g); H = r['top'] - r['sole']
    c = Vector((0, r['J']['J_Bip_C_Chest'][1], 0.60 * H)); s = 0.95 * H
    return [('v', c, 20, 6, s), ('h', c, 160, 6, s), ('s', c, 90, 4, s), ('o', c, 30, 55, s), ('hh', c, 180, 10, s)]


TOPS = ('top_leinenhemd', 'top_kette', 'top_leder', 'top_gehrock', 'top_marine', 'top_waffenrock', 'top_robe')
_env = {}


def tops_points(g):
    """Je Oberteil dieser Grundfigur (Live-Dateien, Grundhaltung): Punkte mit ihrer Höhe über der Haut."""
    if g in _env:
        return _env[g]
    B = base(g)
    out = {}
    for t in TOPS:
        p = os.path.join(DEST, f'{t}_{g}.glb')
        if not os.path.exists(p):
            continue
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=p)
        new = [o for o in bpy.data.objects if o not in before]
        pts = []
        for o in new:
            if o.type != 'MESH':
                continue
            mw = o.matrix_world
            pts.append(np.array([mw @ v.co for v in o.data.vertices]))
        for o in new:
            bpy.data.objects.remove(o, do_unlink=True)
        if not pts:
            continue
        P = np.vstack(pts)
        # ausdünnen (5 mm Raster) – die Hülle braucht nicht jeden Punkt
        key = np.round(P / 0.005).astype(np.int64)
        _, idx = np.unique(key, axis=0, return_index=True)
        P = P[idx]
        H = np.array([B.signed(Vector(q))[0] for q in P])
        # Block C1: bis 200 mm (vorher 90) – der ausgestellte Schoß des Waffenrocks steht hinten bis 170 mm von der Haut ab
        ok = np.isfinite(H) & (H > -0.01) & (H < 0.20)
        out[t] = (P[ok], np.maximum(H[ok], 0))
        print('HUELLE', g, t, int(ok.sum()), 'mm', [round(float(np.percentile(H[ok], q)) * 1000, 1) for q in (50, 90, 99)], flush=True)
    _env[g] = out
    return out


def over_tops(ob, g, off, air, tops=None, rad=0.03, rounds=3, smooth=10, probes=(0.03, 0.06, 0.09), hang_z=1.0):
    """Umhang über die Oberteile heben: je Punkt Höhe über der Haut ≥ max(off, höchstes Oberteil im Umkreis + air). `tops`: Liste der
    Oberteile (None = alle, [] = nur der Mindestabstand zur Haut). Die Verschiebung wird über das Netz geglättet, nie nach innen."""
    from mathutils import kdtree
    B = base(g)
    TPs = tops_points(g)
    use = [t for t in (TOPS if tops is None else tops) if t in TPs]
    kd = None
    if use:
        TP = np.vstack([TPs[t][0] for t in use]); TH = np.concatenate([TPs[t][1] for t in use])
        kd = kdtree.KDTree(len(TP))
        for i, p in enumerate(TP):
            kd.insert(p, i)
        kd.balance()
    rep = []
    # Block C1 – hängende Rückenbahn (unter der Hüfte): dort misst „Höhe über der Haut" schlecht (der Schoß eines Rocks steht frei zwischen
    # den Beinen, bis 17 cm von der nächsten Haut) – verglichen wird waagrecht von der Körperachse nach außen: liegt Stoff eines Oberteils
    # weiter außen als die Bahn, rückt sie waagrecht über ihn hinaus. Nur im hinteren Sektor (± 60°): vorn ist der Umhang offen.
    toes = B.cb[B.cb[:, 2] < 0.06]
    back = -1.0 if float(toes[:, 1].mean()) > 0 else 1.0
    for r_ in range(rounds):
        P = coords(ob)
        push = np.zeros(len(P)); dirs = np.zeros((len(P), 3))
        for i, p in enumerate(P):
            hang = 0.0
            if kd is not None and p[2] < hang_z:
                rr = math.hypot(p[0], p[1])
                if rr > 1e-4 and p[1] / rr * back > 0.5:
                    u = np.array([p[0] / rr, p[1] / rr, 0.0])
                    for k in (0.0, 0.03, 0.06, 0.09, 0.12, 0.15, 0.18):
                        for (_co, j, _dist) in kd.find_range(Vector(p + u * k), rad):
                            w = TP[j] - p
                            al = float(w @ u)
                            if al > hang and np.linalg.norm(w - u * al) < 0.03:
                                hang = al
                    if hang > 0:
                        push[i] = hang + max(air, 0.02); dirs[i] = u
            d, loc, nor = B.signed(Vector(p))
            if loc is None or d > 0.16:
                continue
            need = off
            v = p - np.array(loc); ln = np.linalg.norm(v)
            n = v / ln if (ln > 1e-5 and d > 0) else np.array(nor)
            if kd is not None:
                for (_co, j, _dist) in kd.find_range(Vector(p), rad):
                    if TH[j] + air > need:
                        need = TH[j] + air
                # Block C1: weit ausgestellte Schöße (Waffenrock hinten bis 125 mm über der Haut) liegen weiter als `rad` vom Umhang-Punkt
                # entfernt und blieben unentdeckt – darum zusätzlich entlang der Hautrichtung nach außen suchen. Hier zählt nur, was
                # wirklich ÜBER diesem Punkt liegt: seitlich < 22 mm von der Hautrichtung UND die eigene Höhe über der Haut passt zur
                # Höhe über diesem Fußpunkt (± 15 mm) – ein Ärmel neben dem Rumpf oder ein Kragen neben der Schulter zählt so nicht.
                lo = np.array(loc)
                for k in probes:
                    for (_co, j, _dist) in kd.find_range(Vector(p + n * k), rad):
                        w = TP[j] - lo
                        al = float(w @ n)
                        if al <= d or al > 0.14 or abs(al - TH[j]) > 0.015:
                            continue
                        if np.linalg.norm(w - n * al) < 0.022 and al + air > need:
                            need = al + air
            if d < need and need - d > push[i]:
                push[i] = need - d; dirs[i] = n
        n_push = int((push > 1e-4).sum())
        rep.append([n_push, round(float(push.max()) * 1000, 1)])
        if not n_push:
            break
        # Verschiebung über das Netz ausbreiten (weicher Übergang), nie kleiner als der eigene Bedarf
        me = ob.data
        E = np.empty(len(me.edges) * 2, np.int64); me.edges.foreach_get('vertices', E); E = E.reshape(-1, 2)
        D = dirs * push[:, None]
        base_d = D.copy()
        deg = np.bincount(E.ravel(), minlength=len(P)).astype(float)
        for _ in range(smooth if r_ == 0 else 3):
            acc = np.zeros_like(D)
            np.add.at(acc, E[:, 0], D[E[:, 1]]); np.add.at(acc, E[:, 1], D[E[:, 0]])
            avg = acc / np.maximum(deg, 1)[:, None]
            D = 0.5 * D + 0.5 * avg
            # Bedarf halten
            need_len = np.linalg.norm(base_d, axis=1)
            cur = np.einsum('ij,ij->i', D, dirs)
            fix = (need_len > 1e-5) & (cur < need_len)
            D[fix] += dirs[fix] * (need_len[fix] - cur[fix])[:, None]
        set_coords(ob, P + D)
    return rep


def split_long(ob, max_len=0.05, rounds=5):
    """Block C1: lange Kanten teilen. Die Rohmodelle tragen auf der glatten Rückenbahn nur wenige, bis 0,6 m lange Dreiecke – dort gab es
    keinen Punkt, den `over_tops` über den Schoß eines Oberteils heben konnte (der Waffenrock stach durch), und die Bahn knickte beim
    Bewegen an wenigen Kanten. Geteilt wird nur, was länger als `max_len` ist; UV und Form bleiben (neue Punkte liegen auf der alten Fläche)."""
    import bmesh
    me = ob.data
    n0 = len(me.polygons)
    for _ in range(rounds):
        bm = bmesh.new()
        bm.from_mesh(me)
        long = [e for e in bm.edges if e.calc_length() > max_len]
        if not long:
            bm.free()
            break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=False)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
        bm.to_mesh(me)
        bm.free()
    me.update()
    return [n0, len(me.polygons)]


def over_table(ob, g, off, air):
    """Anhebung je Oberteil als Tabelle (Block C1): die Datei trägt den Umhang in der Lage ÜBER DER HAUT; je Oberteil steht für jeden
    betroffenen Punkt, wie weit er entlang einer festen Richtung hinaus muss. Das Spiel legt die Lage beim Anziehen je Kombination an
    (heroKit `capeOver`). Format `over`: tops = Namen, pts = je Punkt [x, y, z (Bindungs-Lage, y oben, 1/10 mm), dx, dy, dz (Richtung × 1000),
    Anhebung je Oberteil (1/10 mm)]."""
    P0 = coords(ob).copy()
    TPs = tops_points(g)
    names = [t for t in TOPS if t in TPs]
    over_tops(ob, g, off, air, tops=None)
    Denv = coords(ob) - P0
    ln = np.linalg.norm(Denv, axis=1)
    dirs = Denv / np.maximum(ln, 1e-9)[:, None]
    lifts = np.zeros((len(names), len(P0)))
    rep = {}
    for k, t in enumerate(names):
        set_coords(ob, P0)
        over_tops(ob, g, off, air, tops=[t])
        D = coords(ob) - P0
        # entlang der festen Richtung so weit, dass die Länge der echten Verschiebung erreicht ist (nie zu wenig)
        proj = np.einsum('ij,ij->i', D, dirs)
        lifts[k] = np.where(ln > 1e-5, np.maximum(proj, np.linalg.norm(D, axis=1) * 0.92), 0)
        lifts[k][lifts[k] > 0] += 0.0004
        rep[t] = [int((lifts[k] > 1e-4).sum()), round(float(lifts[k].max()) * 1000, 1)]
    set_coords(ob, P0)
    keep = np.where(lifts.max(0) > 2e-4)[0]
    pts = []
    for i in keep:
        x, y, z = P0[i]
        dx, dy, dz = dirs[i]
        pts.append([int(round(x * 1e4)), int(round(z * 1e4)), int(round(-y * 1e4)), int(round(dx * 1000)), int(round(dz * 1000)), int(round(-dy * 1000))]
                   + [int(round(v * 1e4)) for v in lifts[:, i]])
    return {'tops': [t[4:] for t in names], 'pts': pts}, rep


def run_cape(name, sexes, do_shots=True, out_dir=None):
    rec = RAWREC[name]
    out_dir = out_dir or DEST
    src = pick_src(name, rec)
    rep = {'name': name, 'src': src}
    rep['tex'], col = bake_raw(name)
    print('KARTEN', name, rep['tex'], flush=True)
    for g in sexes:
        t0 = time.time()
        B = base(g)
        ob, gv, info = stage_a(name, rec, src)
        ob.name = f'R_{name}_{g}'
        info.update(stage_b(ob, src, g))
        gv = vertex_green(ob, image_array(base_color_image(ob), 2048))
        strip_mannequin(ob, gv, 0.45, grow=0)
        weld(ob)
        drop_small(ob, 50)
        info['ears'] = trim_ears(ob)
        info['over'] = over_tops(ob, g, rec['off'], rec['air'], tops=[])
        ob.data.calc_loop_triangles()
        info['tris_raw'] = len(ob.data.loop_triangles)
        edges = boundary_info(ob)
        info['dec'] = decimate_protected(ob, rec['tris'] - 2 * edges if info['tris_raw'] > rec['tris'] - 2 * edges else rec['tris'])
        if info['dec']['cut']:
            weld(ob)
            drop_small(ob, 12)
        if rec.get('edge'):
            info['split'] = split_long(ob, rec['edge'])
        info['over2'] = over_tops(ob, g, rec['off'], rec['air'], tops=[], rounds=2, smooth=3)
        table, info['table'] = over_table(ob, g, rec['off'], rec['air'])
        smooth_normals(ob, None)
        info['final'] = measure(ob, B)[0]
        info['thin'] = thin_pairs(ob)
        info['green_faces'] = green_on_mesh(ob, col)
        _CUR['rec'] = rec
        info[g] = skin_and_keys(ob, g, rec)
        _CUR['rec'] = None
        info['glb'] = export_skinned(ob, g, os.path.join(out_dir, f'{name}_{g}.glb'))
        json.dump({'cover': [], 'tris': len(ob.data.polygons), 'over': table}, open(os.path.join(out_dir, f'{name}_{g}.json'), 'w'), separators=(',', ':'))
        info['sec'] = round(time.time() - t0, 1)
        rep[g] = info
        print('UMHANG', name, g, json.dumps(info, default=str), flush=True)
        if do_shots:
            for kb in ob.data.shape_keys.key_blocks:
                kb.value = 0
            preview_material(ob, name)
            body = culled_body(g, np.zeros(0, np.int64), f'{name}_{g}', ())
            shots2([ob, body], f'voll_{name}_{g}', views_for(name, g))
            bpy.data.objects.remove(body, do_unlink=True)
        show(ob, False)
    json.dump(rep, open(os.path.join(PILOT, f'voll_{name}.json'), 'w'), indent=1, default=str)
    return rep


if CARGS:
    names = [a for a in CARGS if a in RAWREC]
    sexes = [a[4:] for a in CARGS if a.startswith('sex=')] or list(SEXES)
    stage = next((a[6:] for a in CARGS if a.startswith('stage=')), 'fit')
    out_dir = next((a[4:] for a in CARGS if a.startswith('out=')), None)
    for nm in names:
        try:
            if stage == 'fit':
                run_fit(nm, sexes)
            else:
                run_cape(nm, sexes, out_dir=out_dir)
        except Exception as e:
            import traceback
            print('FEHLER', nm, repr(e), traceback.format_exc(), flush=True)
    print('CAPES FERTIG', flush=True)
