# Patch 4.9.5b · Block B – Hüte DIREKT vom 1:1-Meshy-Rohmodell, je Geschlecht eigenständig, unreduziert.
#
#   blender --background --factory-startup --python tools/blender/hero495/hatraw.py -- hat_dreispitz [sex=male|female] [out=<ordner>] [noshots]
#
# Ablauf je Geschlecht:
#   1  Rohmodell (grüne Meshy-Puppe + Hut) starr mit Maßstab auf den Zielkopf legen (ICP der grünen Punkte), ERST DANACH fällt die Puppe heraus
#      (samt ihrer losen Zackenkränze rund um die Kopföffnung).
#   2  Sitz: die Kopföffnung des Huts (größte Randschleife) auf den Soll-Ring legen – vorn auf Stirnhöhe des Strohhuts, seitlich und hinten so
#      hoch, dass alle eingefrorenen Hut-Frisuren des Geschlechts dort dünn genug sind; Weite = Kopfhaut + Haardicke + Luft.
#   3  Prüfung gegen ALLE Hut-Frisuren des Geschlechts (hair_*_hat_<sex>.glb, nur lesen): Haar außerhalb der Krone → nur der HUT weicht aus.
#   4  Öffnungsrand 2,5 mm nach innen umschlagen, Gewichte starr am Kopf, 18 benannte Shape Keys, Export (danach Karten + Draco per node).
# Die Farbkarte wird in der vollen 4K-Auflösung umgefärbt (Weiß → Nachtblau, Goldborte und Feder bleiben) und erst dann auf 2048² verkleinert.
import sys
_HARGV = list(sys.argv)
sys.argv = [_HARGV[0]]
exec(open(r'C:/Users/asuns/Downloads/Stormnights/sturmkrone/tools/blender/hero495/wearraw.py', encoding='utf-8').read())
sys.argv = _HARGV
HARGS = _HARGV[_HARGV.index('--') + 1:] if '--' in _HARGV else []
import glob

NAVY = (0.085, 0.100, 0.170)      # sRGB, „dunkelblau/schwarz“
HATREC = {
    'hat_dreispitz': R(kind='head', gap=0.006, off=0.004, tint=NAVY, like='hat_stroh'),
    # 4.9.5b Block B 3A: Originalfarben (kein Umfärben), gleiche Stirnhöhe wie der Strohhut (alte Spiel-Datei aus der Sicherung als Maß)
    'hat_stroh':      R(kind='head', gap=0.006, off=0.004, like='hat_stroh'),
    'hat_bandana':    R(kind='head', gap=0.004, off=0.003, like='hat_stroh', total=0.045),   # Knoten darf sich über einem Zopf-Ansatz wölben
    # Schirmmütze: der Schirm hängt unter dem Band nach vorn – Band höher als beim Strohhut, sonst deckt der Schirm die Augen (Frau stärker)
    'hat_kapitaen':   R(kind='head', gap=0.006, off=0.004, like='hat_stroh', lift={'male': 0.012, 'female': 0.020}),
    # oben offen: sitzt auf der VOLLEN Frisur (keine Hut-Frisur), Unterkante = untere Randschleife, ringsum waagrecht
    'hat_kronenreif': R(kind='head', gap=0.005, off=0.004, like='hat_stroh', keep=True, low=True, tmax=1.0, lift=0.012),
}
RAWSUB.update({'hat_bandana': 'huete', 'hat_kapitaen': 'huete', 'hat_kronenreif': 'huete'})
BACKUP = os.path.join(ROOT, 'qa_tmp', 'b6', 'backup_pilot', 'wear')
BACKUP_3A = os.path.join(ROOT, 'qa_tmp', 'b6', 'backup_3a')


def like_path(stem, g):
    """Maß-Hut für die Stirnhöhe: die alte Spiel-Datei aus der 3A-Sicherung (der Strohhut wird selbst neu gebaut)."""
    for d in (BACKUP_3A, os.path.join(BACKUP_3A, 'wear'), DEST):
        p = os.path.join(d, f'{stem}_{g}.glb')
        if os.path.exists(p):
            return p
    raise FileNotFoundError(stem)


from mathutils.kdtree import KDTree


def tint_dark(tgt):
    def f(col, metal):
        lum = col @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        mx = col.max(-1); mn = col.min(-1)
        sat = (mx - mn) / np.maximum(mx, 1e-4)
        w = np.clip((0.34 - sat) / 0.16, 0, 1) * np.clip((lum - 0.16) / 0.14, 0, 1) * (metal < 0.5)
        core = w > 0.9
        med = float(np.median(lum[core][::7])) if core.any() else 0.8
        ratio = np.clip(lum / max(med, 1e-3), 0.35, 1.6)
        out = col * (1 - w[..., None]) + (np.array(tgt, np.float32)[None, None, :] * ratio[..., None]) * w[..., None]
        return out.astype(np.float32), {'px': int(core.sum()), 'median_lum': round(med, 3), 'ziel': list(tgt)}
    return f


def glb_mesh(path):
    """(Punkte, Dreiecke) des größten Netzes einer GLB in Weltlage (Ruhehaltung); räumt alles wieder weg."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    ob = max((o for o in new if o.type == 'MESH' and not o.name.startswith('Icosphere')), key=lambda o: len(o.data.vertices))
    me = ob.data; me.calc_loop_triangles()
    n = len(me.vertices)
    P = np.empty(n * 3); me.vertices.foreach_get('co', P); P = P.reshape(n, 3)
    M = np.array(ob.matrix_world)
    P = P @ M[:3, :3].T + M[:3, 3]
    nt = len(me.loop_triangles)
    T = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('vertices', T); T = T.reshape(nt, 3)
    datas = [o.data for o in new if o.data is not None]
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    for d in datas:
        try:
            if d.users == 0:
                (bpy.data.meshes if isinstance(d, bpy.types.Mesh) else bpy.data.armatures).remove(d)
        except Exception:
            pass
    return P, T


def edge_profile(P, C, nb=12):
    """Unterkante der Öffnung je Richtung (0° = vorn): innerster Ring der unteren Hälfte, tiefster Punkt. Für alle Hüte gleich gemessen."""
    rel = P - C
    rh = np.hypot(rel[:, 0], rel[:, 1])
    az = np.arctan2(rel[:, 0], rel[:, 1])
    bi = np.clip(((az + np.pi) / (2 * np.pi) * nb).astype(int), 0, nb - 1)
    low = P[:, 2] < np.median(P[:, 2])
    zh = np.full(nb, np.nan); rc = np.full(nb, np.nan)
    for b in range(nb):
        m = low & (bi == b)
        if not m.any():
            continue
        rmin = rh[m].min()
        ring = m & (rh < rmin + 0.015)
        zh[b] = P[ring, 2].min(); rc[b] = rmin
    return zh, rc


def front_back(P, C):
    zh, rc = edge_profile(P, C)
    nb = len(zh)
    return float(np.nanmean(zh[[nb // 2 - 1, nb // 2]])), float(np.nanmean(zh[[0, nb - 1]]))


def main_mask(ob):
    root = components(ob)
    cnt = np.bincount(root, minlength=len(root))
    return root == int(np.argmax(cnt)), root, cnt


def drop_crumbs(ob, B, min_verts=30, near=0.006):
    """Kleine lose Teile nur dann entfernen, wenn sie auf der Haut kleben (Reste der Puppe). Federn und Zierteile bleiben, egal wie klein."""
    root = components(ob)
    P = coords(ob)
    kill = np.zeros(len(P), bool); kept = 0
    for r in np.unique(root):
        m = root == r
        if m.sum() >= min_verts:
            continue
        sd = np.array([abs(B.signed(Vector(p))[0]) for p in P[m]])
        if np.median(sd) < near:
            kill |= m
        else:
            kept += 1
    if kill.any():
        bm = bmesh.new(); bm.from_mesh(ob.data); bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(kill)[0]], context='VERTS')
        bm.to_mesh(ob.data); bm.free(); ob.data.update()
    return [int(kill.sum()), kept]


RING_LOW = False


def ring_mask(ob, main, low=None):
    """Die Kopföffnung des Hutkörpers: seine größte Randschleife (Ausdehnung in x/y). Schlitze und kleine Löcher unter dem Zierrat zählen nicht.
    `low` (oben offener Reif): unter den großen Schleifen (≥ 50 % der größten) die tiefste."""
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me)
    be = [e for e in bm.edges if len(e.link_faces) == 1 and main[e.verts[0].index]]
    adj = {}
    for e in be:
        for v in e.verts:
            adj.setdefault(v.index, []).append(e)
    seen = set(); best = (0.0, []); loops = []
    for e in be:
        if e.index in seen:
            continue
        st = [e]; vs = set()
        while st:
            x = st.pop()
            if x.index in seen:
                continue
            seen.add(x.index)
            for v in x.verts:
                vs.add(v.index); st.extend(adj[v.index])
        idx = np.array(sorted(vs))
        bm.verts.ensure_lookup_table()
        pts = np.array([bm.verts[i].co[:] for i in idx])
        ext = pts.max(0) - pts.min(0)
        size = float(ext[0] * ext[1])
        loops.append((size, float(pts[:, 2].mean()), idx))
        if size > best[0]:
            best = (size, idx)
    if low is None:
        low = RING_LOW
    if low and not loops:
        # geschlossener Reif (keine Randschleife): innere Unterkante je Richtung = tiefste 5 mm des Hauptteils in diesem Azimut, davon die
        # innere Hälfte (der Reif darf geneigt sein: ein einziges waagrechtes Band träfe nur eine Seite)
        bm.verts.ensure_lookup_table()
        P = np.array([v.co[:] for v in bm.verts]); m = np.asarray(main, bool)
        c = P[m, :2].mean(0); rel = P[:, :2] - c
        az = np.arctan2(rel[:, 0], rel[:, 1]); rr = np.hypot(rel[:, 0], rel[:, 1])
        nb = 36; bi = np.clip(((az + np.pi) / (2 * np.pi) * nb).astype(int), 0, nb - 1)
        sel = np.zeros(len(P), bool); hit = 0
        for b_ in range(nb):
            mb = m & (bi == b_)
            if mb.sum() < 3:
                continue
            low = mb & (P[:, 2] < P[mb, 2].min() + 0.005)
            sel |= low & (rr <= np.median(rr[low]) + 1e-6)
            hit += 1
        bm.free()
        print('RING geschlossen', hit, int(sel.sum()), flush=True)
        return sel
    if low and loops:
        big = [l for l in loops if l[0] >= 0.5 * best[0]]
        lo = min(big, key=lambda l: l[1])
        best = (lo[0], lo[2])
    bm.free()
    r = np.zeros(len(me.vertices), bool)
    r[best[1]] = True
    return r


def drop_green_parts(ob, thr=0.05):
    """Die Meshy-Puppe ist eine eigene Schale: nach dem Entfernen der grünen Flächen bleiben Dreiecke mit Grün-Anteil als lose Zackenkränze
    stehen (rund um die Kopföffnung). Jedes lose Teil mit Grün an seinen Ecken fällt ganz weg – der Hut selbst hat kein Grün."""
    gv = vertex_green(ob, image_array(base_color_image(ob), 2048))
    root = components(ob)
    kill = np.zeros(len(gv), bool); parts = []
    Pd = coords(ob)
    for r_ in np.unique(root):
        m = root == r_
        gm = float(gv[m].mean())
        if 'debug' in HARGS:
            print('TEIL', int(m.sum()), 'gruen', round(gm, 3), round(float(gv[m].max()), 2), 'mitte', [round(float(v), 3) for v in Pd[m].mean(0)],
                  'groesse', [round(float(v), 3) for v in (Pd[m].max(0) - Pd[m].min(0))], flush=True)
        if gm > thr:
            kill |= m; parts.append([int(m.sum()), round(gm, 2)])
    if kill.any():
        bm = bmesh.new(); bm.from_mesh(ob.data); bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(kill)[0]], context='VERTS')
        bm.to_mesh(ob.data); bm.free(); ob.data.update()
    # angeschweißte Puppen-Dreiecke im Hutkörper: jede Fläche mit grüner Abtastung fällt (der Hut selbst hat keine)
    fg = face_green(ob)
    nfg = int((fg > 0.01).sum())
    if nfg:
        bm = bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.where(fg > 0.01)[0]], context='FACES')
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context='VERTS')
        bm.to_mesh(ob.data); bm.free(); ob.data.update()
    fg = face_green(ob)
    return {'teile': sorted(parts, reverse=True)[:8], 'anzahl': len(parts), 'punkte': int(kill.sum()), 'gruene_flaechen': nfg, 'rest_gruen_flaechen': int((fg > 0.01).sum())}


def skin_radius(B, C, z, az):
    """Waagrechter Abstand der Kopfhaut von der Schädelachse in Höhe z, Richtung az (äußerste Fläche)."""
    d = Vector((math.sin(az), math.cos(az), 0.0)); o = Vector((float(C[0]), float(C[1]), float(z)))
    best = 0.0
    for bvh in (B.bvh_body, B.bvh_face):
        if bvh is None:
            continue
        hit = bvh.ray_cast(o + d * 0.4, -d, 0.4)
        if hit[0] is not None:
            best = max(best, 0.4 - hit[3])
    return best


def target_ring(B, C, z_front, hairs, gap, t_max=0.012, rise=0.03, clear=0.006, n=72):
    """Soll-Öffnungsrand aus der gemeinsamen Hülle ALLER Hut-Frisuren des Geschlechts (nur gelesen): vorn auf Stirnhöhe des Strohhuts; je
    Richtung so hoch (höchstens `rise` darüber), dass das Haar in dieser Höhe höchstens `t_max` dick ist – tiefer quillt es in voller Dicke
    hervor und stäche durch die Krempe. Radius = Kopfhaut + Haardicke dort + `clear` (mindestens `gap`)."""
    az = -np.pi + (np.arange(n) + 0.5) * 2 * np.pi / n
    lv = z_front + np.arange(0, rise + 1e-6, 0.0025)
    skin = np.array([[skin_radius(B, C, z, a) for a in az] for z in lv])
    th = np.zeros_like(skin)
    for nm, P, T in hairs:
        S = np.vstack([P, P[T].mean(1)])
        S = S[(S[:, 2] > lv[0] - 0.002) & (S[:, 2] < lv[-1] + 0.002)]
        rel = S - C
        rh = np.hypot(rel[:, 0], rel[:, 1]); sa = np.arctan2(rel[:, 0], rel[:, 1])
        bi = np.clip(((sa + np.pi) / (2 * np.pi) * n).astype(int), 0, n - 1)
        li = np.clip(np.round((S[:, 2] - lv[0]) / 0.0025).astype(int), 0, len(lv) - 1)
        np.maximum.at(th, (li, bi), rh - skin[li, bi])
    th = np.maximum(th, 0)
    # über Nachbar-Richtungen und -Höhen das Maximum (Abtastlücken schließen)
    th = np.maximum(th, np.maximum(np.roll(th, 1, 1), np.roll(th, -1, 1)))
    k = np.zeros(n, int)
    for b_ in range(n):
        ok = np.where(th[:, b_] <= t_max)[0]
        k[b_] = ok[0] if len(ok) else len(lv) - 1
    zt = lv[k].astype(float)
    front = np.abs(az) < math.radians(22)
    zt[front] = z_front
    for _ in range(3):
        zs = 0.25 * np.roll(zt, 1) + 0.5 * zt + 0.25 * np.roll(zt, -1)
        zt = np.where(front, z_front, np.maximum(zt * 0.5 + zs * 0.5, zs))
    ki = np.clip(np.round((zt - lv[0]) / 0.0025).astype(int), 0, len(lv) - 1)
    tr = th[ki, np.arange(n)]
    rt = skin[ki, np.arange(n)] + np.maximum(tr + clear, gap)
    for _ in range(2):
        rt = np.maximum(rt, 0.25 * np.roll(rt, 1) + 0.5 * rt + 0.25 * np.roll(rt, -1))
    info = {'hoehe_mm': [round(float(v - z_front) * 1000) for v in zt[::9]], 'haardicke_mm': [round(float(v) * 1000) for v in tr[::9]],
            'radius_mm': [round(float(v) * 1000) for v in rt[::9]]}
    return (az, zt, rt), info


def seat_ring(ob, C, ring, tgt, fine=True):
    """Sitz in zwei Schritten. Starr: die Ebene des Öffnungsrands auf die Soll-Ebene drehen, Breite und Tiefe des Rings auf den Soll-Ring
    skalieren (Form des Huts bleibt, Tiefe/Breite höchstens ±20 % zueinander), Mitte auf Mitte. Fein: je Richtung den Rand waagrecht und in
    der Höhe auf den Soll-Ring führen – die Krempe geht starr mit, die Krone läuft über 5 cm Höhe aus."""
    P = coords(ob)
    az_t, zt, rt = tgt
    T = np.stack([C[0] + rt * np.sin(az_t), C[1] + rt * np.cos(az_t), zt], 1)
    R = P[ring]
    slope = lambda X: float(np.polyfit(X[:, 1], X[:, 2], 1)[0])
    th = math.atan(slope(T)) - math.atan(slope(R))
    mid = lambda X: (X.min(0) + X.max(0)) / 2
    c0 = mid(R)
    Q = P - c0
    y = Q[:, 1].copy(); z = Q[:, 2].copy()
    Q[:, 1] = y * math.cos(th) - z * math.sin(th)
    Q[:, 2] = y * math.sin(th) + z * math.cos(th)
    R2 = Q[ring]
    ext = lambda X: (X.max(0) - X.min(0)) / 2
    er, et = ext(R2), ext(T)
    sx, sy = et[0] / er[0], et[1] / er[1]
    sc = math.sqrt(sx * sy); a = min(max(sy / sx, 0.85), 1.2)
    S = np.array([sc / math.sqrt(a), sc * math.sqrt(a), sc])
    Q = Q * S
    R2 = Q[ring]
    ct = mid(T)
    Q = Q + np.array([ct[0] - mid(R2)[0], ct[1] - mid(R2)[1], T[:, 2].mean() - R2[:, 2].mean()])
    info = {'dreh_grad': round(math.degrees(th), 1), 'massstab': round(sc, 3), 'tiefe_zu_breite': round(a, 3)}
    if fine:
        Cx = np.array([C[0], C[1]])
        rel = Q[:, :2] - Cx
        rh = np.hypot(rel[:, 0], rel[:, 1]); az = np.arctan2(rel[:, 0], rel[:, 1])
        u = rel / np.maximum(rh, 1e-6)[:, None]
        nb = len(az_t)
        rr = np.zeros(nb); zr = np.zeros(nb)
        ra, rz_, rrh = az[ring], Q[ring, 2], rh[ring]
        for b_ in range(nb):
            d = np.abs((ra - az_t[b_] + np.pi) % (2 * np.pi) - np.pi)
            m = d < math.radians(14)
            if m.sum() < 2:
                m = d < math.radians(35)
            rr[b_] = np.median(rrh[m]); zr[b_] = np.median(rz_[m])
        for _ in range(2):
            rr = 0.25 * np.roll(rr, 1) + 0.5 * rr + 0.25 * np.roll(rr, -1)
            zr = 0.25 * np.roll(zr, 1) + 0.5 * zr + 0.25 * np.roll(zr, -1)
        dr = curve_at(az_t, rt - rr, az); dz = curve_at(az_t, zt - zr, az)
        rrv = curve_at(az_t, rr, az); zrv = curve_at(az_t, zr, az)
        w = np.maximum(np.clip((rh - (rrv - 0.012)) / 0.012, 0, 1), np.clip(1 - (Q[:, 2] - zrv) / 0.05, 0, 1))
        Q[:, :2] += u * (dr * w)[:, None]
        Q[:, 2] += dz * w
        info['fein_mm'] = [round(float(np.abs(rt - rr).max()) * 1000, 1), round(float(np.abs(zt - zr).max()) * 1000, 1)]
    set_coords(ob, Q)
    return info


def clear_head(ob, B, main, off, smooth=2):
    """Rest-Durchdringung: Punkte des Hutkörpers näher als `off` an der Haut gehen entlang der Hautnormale hinaus; Nachbarn (auch die Feder
    darüber) gehen räumlich geglättet mit."""
    P = coords(ob)
    push = np.zeros_like(P); n = 0; mx = 0.0
    for i in np.where(main)[0]:
        sd, loc, nor = B.signed(Vector(P[i]))
        if loc is None or sd >= off or abs(sd) > 0.05:
            continue
        push[i] = np.array(loc) + np.array(nor) * off - P[i]
        n += 1; mx = max(mx, float(np.linalg.norm(push[i])))
    if n:
        push = spread_space(P, push, 0.03)
        push = spread_push(ob, push, smooth)
        set_coords(ob, P + push)
    return [n, round(mx * 1000, 1)]


def hair_sets(g, flat=True):
    """Alle eingefrorenen Frisuren des Geschlechts (nur gelesen): die Hut-Fassungen, oder bei `flat=False` die vollen, ungestauchten."""
    out = []
    paths = glob.glob(os.path.join(DEST, f'hair_*_hat_{g}.glb')) if flat else \
        [p for p in glob.glob(os.path.join(DEST, f'hair_*_{g}.glb')) if '_hat_' not in os.path.basename(p)]
    for path in sorted(paths):
        P, T = glb_mesh(path)
        out.append((os.path.basename(path)[5:-4], P, T))
    return out


def ring_curve(P, ring, C, nb=72, win=math.radians(22), pct=70):
    """Öffnungsrand als Kurve über dem Azimut: (Mitten, Höhe, Radius), ringsum geglättet. `pct` hoch = Linie durch die Kerben der Zacken."""
    rel = P[ring] - C
    az = np.arctan2(rel[:, 0], rel[:, 1]); rh = np.hypot(rel[:, 0], rel[:, 1]); z = P[ring, 2]
    cen = -np.pi + (np.arange(nb) + 0.5) * 2 * np.pi / nb
    zc = np.zeros(nb); rc = np.zeros(nb)
    for b_ in range(nb):
        d = np.abs((az - cen[b_] + np.pi) % (2 * np.pi) - np.pi)
        m = d < win
        if m.sum() < 3:
            m = d < win * 2.5
        zc[b_] = np.percentile(z[m], pct); rc[b_] = np.median(rh[m])
    for _ in range(3):
        zc = 0.25 * np.roll(zc, 1) + 0.5 * zc + 0.25 * np.roll(zc, -1)
        rc = 0.25 * np.roll(rc, 1) + 0.5 * rc + 0.25 * np.roll(rc, -1)
    return cen, zc, rc


def curve_at(cen, v, az):
    return np.interp(az, np.concatenate([cen - 2 * np.pi, cen, cen + 2 * np.pi]), np.concatenate([v, v, v]))


def hair_prepare(hairs, C):
    """Je Frisur: Kanten (für echte Durchdringungen) und Punkte, beides nur im Umkreis der Krone."""
    out = []
    for nm, P, T in hairs:
        E = np.unique(np.sort(np.vstack([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1), axis=0)
        r = np.linalg.norm(P - C, axis=1)
        E = E[(r[E[:, 0]] < 0.26) & (r[E[:, 1]] < 0.26)]
        out.append((nm, P, E, np.where(r < 0.26)[0]))
    return out


def hair_pokes(ob, C, prep, fix=True, rounds=10, clear=0.0015, cap=0.005, total=0.015):
    """Echte Durchstiche: (a) eine Haar-Kante kreuzt die Hutfläche, (b) ein Haarpunkt liegt ÜBER dem Öffnungsrand außerhalb der Schale (Strahl
    aus der Schädelmitte trifft den Hut vor dem Punkt). Haar, das unter dem Rand hervorkommt, zählt nicht. Nur der Hut weicht aus: getroffene
    Dreiecke gehen entlang des Strahls hinaus (je Runde höchstens `cap`), räumlich geglättet; gesamt höchstens `total`."""
    Cv = Vector(C)
    P0 = coords(ob).copy()
    me = ob.data
    hist = []; first = None; per = {}
    for rd in range(rounds + 1):
        me.calc_loop_triangles()
        P = coords(ob)
        nt = len(me.loop_triangles)
        Tm = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('vertices', Tm); Tm = Tm.reshape(nt, 3)
        bvh = BVHTree.FromPolygons([tuple(p) for p in P], [tuple(int(i) for i in t) for t in Tm])
        main, _, _ = main_mask(ob)
        ring = ring_mask(ob, main)
        cen, zc, rc = ring_curve(P, ring, C, pct=50)
        lo = P.min(0) - 0.02; hi = P.max(0) + 0.02
        push = np.zeros_like(P)

        def outside(q):
            d = Vector(q) - Cv
            L = d.length
            if L < 1e-4:
                return None
            d /= L
            loc, nor, ti, dist = bvh.ray_cast(Cv, d, L - 0.0002)
            if loc is None:
                return None
            return ti, L - dist, d

        def shove(ti, need, d):
            need = min(need + clear, cap)
            v = np.array(d) * need
            for vi in Tm[ti]:
                if need * need > float(push[vi] @ push[vi]):
                    push[vi] = v
        per = {}
        for nm, Ph, E, near in prep:
            cross = 0; above = 0; deep = 0.0
            A = Ph[E[:, 0]]; Bq = Ph[E[:, 1]]
            inb = np.all((np.minimum(A, Bq) < hi) & (np.maximum(A, Bq) > lo), axis=1)
            for k in np.where(inb)[0]:
                a_ = Vector(A[k]); d = Vector(Bq[k]) - a_
                L = d.length
                if L < 1e-6:
                    continue
                loc, nor, ti, dist = bvh.ray_cast(a_, d / L, L)
                if loc is None:
                    continue
                cross += 1
                got = False
                for q in (A[k], Bq[k]):
                    o = outside(q)
                    if o is not None:
                        shove(*o); deep = max(deep, o[1]); got = True
                if not got:
                    dr = Vector(loc) - Cv
                    shove(ti, 0.002, dr.normalized())
            Pn = Ph[near]
            rel = Pn - C
            az = np.arctan2(rel[:, 0], rel[:, 1])
            up = (Pn[:, 2] > curve_at(cen, zc, az) + 0.005) & np.all((Pn > lo) & (Pn < hi), axis=1)
            for q in Pn[up]:
                o = outside(q)
                if o is not None:
                    above += 1; deep = max(deep, o[1]); shove(*o)
            per[nm] = [cross, above, round(deep * 1000, 1)]
        tot = sum(v[0] + v[1] for v in per.values())
        hist.append(tot)
        if rd == 0:
            first = per
        if tot == 0 or not fix or rd == rounds:
            break
        push = spread_space(P, push, 0.03)
        push = spread_push(ob, push, 2)
        d = P + push - P0
        ln = np.linalg.norm(d, axis=1)
        k = np.minimum(1.0, total / np.maximum(ln, 1e-9))
        set_coords(ob, P0 + d * k[:, None])
    moved = np.linalg.norm(coords(ob) - P0, axis=1)
    return {'vorher': first, 'nachher': per, 'runden': hist, 'hut_bewegt_mm_max': round(float(moved.max()) * 1000, 1), 'hut_bewegt_punkte': int((moved > 0.0005).sum())}


def hair_margin(ob, C, prep, need=0.003, rounds=4):
    """Hut-Punkte, die näher als `need` an einer Haarfläche liegen, entlang des Schädelstrahls hinausrücken (nur der Hut bewegt sich)."""
    hist = []
    for _ in range(rounds):
        P = coords(ob)
        main, _, _ = main_mask(ob)
        Rp = P[ring_mask(ob, main)]
        zone = np.linalg.norm(P[:, None, :] - Rp[None, :, :], axis=2).min(1) < 0.03      # nur rund um die Kopföffnung, die Krempe bleibt
        lo = P[zone].min(0) - 0.01; hi = P[zone].max(0) + 0.01
        push = np.zeros_like(P); n = 0
        for nm, Ph, E, near in prep:
            Q = Ph[near]
            Q = Q[np.all((Q > lo) & (Q < hi), axis=1)]
            if not len(Q):
                continue
            kd = KDTree(len(Q))
            for i, q in enumerate(Q):
                kd.insert(q, i)
            kd.balance()
            for vi in np.where(zone)[0]:
                p = P[vi]
                co, idx, dist = kd.find(p)
                if dist < need:
                    d = p - C; L = np.linalg.norm(d)
                    rq = np.linalg.norm(Q[idx] - C)
                    if L >= rq - 1e-4:               # der Hut liegt außen: weiter hinaus
                        v = d / L * (need - dist + 0.0005)
                        if v @ v > push[vi] @ push[vi]:
                            push[vi] = v; n += 1
        hist.append(n)
        if n == 0:
            break
        set_coords(ob, P + spread_push(ob, push, 1))
    return hist


def hair_object(nm, P, T):
    me = bpy.data.meshes.new('PVH_' + nm)
    me.from_pydata([tuple(p) for p in P], [], [tuple(int(i) for i in t) for t in T])
    me.update()
    o = bpy.data.objects.new('PVH_' + nm, me)
    scene().collection.objects.link(o)
    m = bpy.data.materials.get('PVH_mat')
    if m is None:
        m = bpy.data.materials.new('PVH_mat'); m.use_nodes = True
        bs = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        bs.inputs['Base Color'].default_value = (0.42, 0.26, 0.12, 1); bs.inputs['Roughness'].default_value = 0.6
    me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = True
    return o


def run_hat(name, sexes, do_shots=True, out_dir=None):
    rec = HATREC[name]
    out_dir = out_dir or DEST
    rep = {'name': name}
    global RING_LOW
    RING_LOW = bool(rec.get('low'))
    if rec.get('tint'):
        rep['tex'], col = bake_raw(name, tint=tint_dark(rec['tint']), src=4096)
    else:
        rep['tex'], col = bake_raw(name)
    print('KARTEN', name, rep['tex'], flush=True)
    for g in sexes:
        t0 = time.time()
        B = base(g)
        C = np.array(B.mk['skull'][0], dtype=float)
        like = glb_mesh(like_path(rec['like'], g))[0]
        lift = rec.get('lift', 0.0)
        z_front = front_back(like, C)[0] + (lift[g] if isinstance(lift, dict) else lift)
        hairs = hair_sets(g, flat=not rec.get('keep'))
        ob = load_raw(raw_glb(name), f'R_{name}_{g}')
        weld(ob)
        P = coords(ob)
        gv = vertex_green(ob, image_array(base_color_image(ob), 2048)); G = gv > 0.6
        Q, s = coarse_align(P, G, B, head_only=True)
        Q = similarity_icp(Q, G, B)
        set_coords(ob, Q)
        info = {'sex': g, 'scale': round(s, 4), 'green': int(G.sum()), 'fit_mm': [round(e * 1000, 1) for e in green_error(Q, G, B)],
                'soll_stirn': round(z_front, 4)}
        # die Puppe fällt erst NACH der Ausrichtung
        strip_mannequin(ob, gv, 0.45, grow=0)
        weld(ob)
        info['puppe'] = drop_green_parts(ob)
        info['kruemel'] = drop_crumbs(ob, B)
        main, root, cnt = main_mask(ob)
        ring = ring_mask(ob, main)
        allv = np.ones(len(main), bool)
        info['teile'] = int((cnt > 0).sum()); info['ring'] = int(ring.sum())
        tgt, info['soll_ring'] = target_ring(B, C, z_front, hairs, rec['gap'], t_max=rec.get('tmax', 0.012))
        info['sitz'] = seat_ring(ob, C, ring, tgt)
        info['frei'] = clear_head(ob, B, allv, rec['off'])
        prep = hair_prepare(hairs, C)
        info['haar'] = hair_pokes(ob, C, prep, total=rec.get('total', 0.015))
        info['frei2'] = clear_head(ob, B, allv, rec['off'])
        main, root, cnt = main_mask(ob)
        info['falz'] = fold_rims(ob, B, only=ring_mask(ob, main))
        # der Umschlag zeigt zur Kopfhaut und damit ins Haar: erst MIT ihm endgültig freistellen und messen
        info['haar_falz'] = hair_pokes(ob, C, prep, rounds=6, total=0.006)['runden']
        info['haar_luft'] = hair_margin(ob, C, prep)       # 3 mm Reserve: Draco rundet die Lage, die Kreuzungs-Prüfung kennt keinen Abstand
        info['haar2'] = hair_pokes(ob, C, prep, fix=False)['nachher']
        # Rest-Durchstiche (meist vom Umschlag am Rand): nachfassen, bis keiner bleibt (höchstens drei Runden)
        for rr_ in range(3):
            if not sum(v[0] + v[1] for v in info['haar2'].values()):
                break
            hair_pokes(ob, C, prep, rounds=8, total=0.008)
            hair_margin(ob, C, prep)
            info['haar2'] = hair_pokes(ob, C, prep, fix=False)['nachher']
            info[f'nachfass{rr_ + 1}'] = sum(v[0] + v[1] for v in info['haar2'].values())
        smooth_normals(ob, None)
        Pn = coords(ob)
        zf, zb = front_back(Pn[main_mask(ob)[0]], C)
        info['stirn'] = round(zf, 4); info['nacken'] = round(zb, 4); info['braue'] = round(float(B.mk['brow']), 4)
        sd = np.array([B.signed(Vector(p))[0] for p in Pn])
        near = np.abs(sd) < 0.03          # fern vom Kopf (Federspitzen) ist das Vorzeichen des nächsten Punkts nicht belastbar
        info['abstand_mm_min'] = round(float(sd[near].min() if near.any() else sd.min()) * 1000, 1)   # Reif auf vollem Haar: nirgends < 3 cm
        ob.data.calc_loop_triangles()
        info['tris'] = len(ob.data.loop_triangles); info['verts'] = len(Pn)
        info['green_faces'] = green_on_mesh(ob, col)
        info['skin'] = skin_and_keys(ob, g, rec)
        info['glb'] = export_skinned(ob, g, os.path.join(out_dir, f'{name}_{g}.glb'))
        json.dump({'cover': []}, open(os.path.join(out_dir, f'{name}_{g}.json'), 'w'))
        info['sec'] = round(time.time() - t0, 1)
        rep[g] = info
        print('HUT', name, g, json.dumps(info, default=str), flush=True)
        if do_shots:
            for kb in ob.data.shape_keys.key_blocks:
                kb.value = 0
            preview_material(ob, name)
            c = Vector((float(C[0]), float(C[1]), float(C[2]) + 0.04))
            views = [('v', c, 20, 5, 0.46), ('s', c, 90, 5, 0.46), ('h', c, 160, 8, 0.46), ('o', c, 30, 50, 0.46), ('u', c, 20, -45, 0.46)]
            body = bpy.data.objects[f'SK_Src_{g}']
            shots2([ob, body], f'hut_{name}_{g}_kahl', views, res=440)
            for nm, Ph, Th in hairs:
                ho = hair_object(nm, Ph, Th)
                shots2([ob, body, ho], f'hut_{name}_{g}_{nm}', views[:4], res=440)
                bpy.data.objects.remove(ho, do_unlink=True)
        show(ob, False)
    json.dump(rep, open(os.path.join(PILOT, f'hut_{name}.json'), 'w'), indent=1, default=str)
    return rep


if HARGS:
    sexes = [a[4:] for a in HARGS if a.startswith('sex=')] or list(SEXES)
    out_dir = next((a[4:] for a in HARGS if a.startswith('out=')), None)
    for nm in [a for a in HARGS if a in HATREC]:
        try:
            run_hat(nm, sexes, do_shots='noshots' not in HARGS, out_dir=out_dir)
        except Exception as e:
            import traceback
            print('FEHLER', nm, repr(e), traceback.format_exc(), flush=True)
    print('HATRAW FERTIG', flush=True)
