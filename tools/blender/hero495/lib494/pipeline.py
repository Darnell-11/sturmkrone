# Patch 4.94B – Stapelverarbeitung der Meshy-Modelle zu Spiel-Assets (Geometrie + Karten A/B je Teil).
#
# Aufruf im verbundenen Blender:
#   exec(open(r'…/tools/blender/hero/pipeline.py').read());  prepare();  run('top_leinenhemd')
# Ergebnis je Teil in qa_tmp/hero494/out/<name>/: <name>.glb (nur Geometrie), <name>_a.png, <name>_b.png, <name>.json (Maße, Kennzahlen).
# Danach packt `node scripts/build-hero-assets.mjs` alles nach public/models/hero/ (WebP-Texturen, Draco).
import bpy, bmesh, math, os, json, time
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

_HERE = r'C:/Users/asuns/Downloads/Stormnights/sturmkrone/tools/blender/hero495/lib494'
exec(open(os.path.join(_HERE, 'herolib.py')).read())
exec(open(os.path.join(_HERE, 'textures.py')).read())
exec(open(os.path.join(_HERE, 'mannequin.py')).read())

OUT = os.path.join(WORK, 'out')

# kind: body = an der Puppe (ganzer Körper im Modell), head = nur Kopf im Modell, weapon = ohne Puppe
# mode: Färbung (textures.pack_maps) · off = Abstand zur Haut (m) · tris = Obergrenze Dreiecke · tex = Kantenlänge Karte A (B: tex_b)
# 4.9.4b: alle Kleidungs-Karten A in 2048 (B 2048, kleine Teile 1024 – build-hero-assets.mjs `B_SIZE`), Frisuren 1024; sym = Spike-Kill
# acc_tris: Akzent-Inseln mit weniger Dreiecken sind Malreste verdeckter Stellen und werden zu färbbarem Stoff (drop_accent_islands)
# fill=False: kleine Löcher bleiben offen (Standard: schließen, außer bei Haut und Haar)
# scraps=(n, a): lose Fetzen (≤ n Dreiecke, mittlere Dreiecksfläche ≥ a m²) nach dem Vereinfachen entfernen (drop_scraps); nur wo geprüft –
# der Bund der Beinschienen ist ein solcher Ring und gehört dazu
# Die Obergrenzen gelten der sichtbaren Außenseite: das Innenfutter fällt vorher weg (herolib.drop_lining). Schwerste Kombination der fünf
# Plätze samt Frisur: 18 700 Dreiecke + Grundfigur (≈ 3 700 sichtbar) – eine Komplettfigur bleibt im Rahmen von 12 000 – 22 000.
RECIPES = {
    'body_male':          dict(kind='body', mode='skin', off=0.0012, tris=5200, tex=1024, tex_b=1024, cut_below=1.075, layer=0),
    'top_leinenhemd':     dict(kind='body', mode='tint', off=0.006, tris=4200, tex=2048, tex_b=2048, layer=2, scraps=(30, 2.5e-4)),
    'top_waffenrock':     dict(kind='body', mode='tint', off=0.006, tris=4400, tex=2048, tex_b=2048, layer=2),
    'top_gehrock':        dict(kind='body', mode='tint', off=0.006, tris=4600, tex=2048, tex_b=2048, layer=2, scraps=(30, 2.5e-4)),
    'top_marine':         dict(kind='body', mode='tint', off=0.006, tris=4200, tex=2048, tex_b=2048, layer=2),
    'top_leder':          dict(kind='body', mode='tint', off=0.006, tris=4200, tex=2048, tex_b=2048, layer=2),
    'top_robe':           dict(kind='body', mode='tint', off=0.006, tris=4600, tex=2048, tex_b=2048, layer=2),
    # 4.9.4b: Rücken-Schulterumhang (Vorderkanten hinter den Armen), ein färbbarer Stoff mit Goldborten (unify)
    'cape_kapitaen':      dict(kind='body', mode='tint', off=0.012, tris=2700, tex=2048, tex_b=2048, layer=4, scraps=(30, 2.5e-4), unify=True),
    'cape_schulterpanzer': dict(kind='body', mode='tint', off=0.010, tris=2700, tex=2048, tex_b=1024, layer=4, prim_sat=0.0),
    'cape_schal':         dict(kind='body', mode='tint', off=0.010, tris=2200, tex=2048, tex_b=1024, layer=4),
    'legs_stoffhose':     dict(kind='body', split=True, mode='tint', off=0.004, tris=2800, tex=2048, tex_b=2048, layer=1, zr=(0.019, 1.16), slim='pants'),
    'legs_schaerpe':      dict(kind='body', split=True, mode='tint', off=0.004, tris=3000, tex=2048, tex_b=2048, layer=1, zr=(0.019, 1.16), slim='pluder', acc_tris=20, acc_z=(0.88, 1.3)),
    'legs_beinschienen':  dict(kind='body', split=True, mode='tint', off=0.004, tris=3000, tex=2048, tex_b=2048, layer=1, zr=(0.019, 1.16), slim='greave'),
    'feet_stulpen':       dict(kind='body', split=True, mode='tint', off=0.004, tris=2100, tex=2048, tex_b=1024, layer=3, zr=(0.019, 0.58), prim_mat='leather', slim='boot'),
    'feet_seestiefel':    dict(kind='body', split=True, mode='tint', off=0.004, tris=2100, tex=2048, tex_b=1024, layer=3, zr=(0.019, 0.58), prim_mat='leather', slim='boot'),
    'hands_bandagen':     dict(kind='body', mode='tint', off=0.003, tris=1200, tex=2048, tex_b=1024, layer=3),
    'hands_stulpen':      dict(kind='body', mode='tint', off=0.004, tris=1400, tex=2048, tex_b=1024, layer=3, prim_mat='leather'),
    'boss_england':       dict(kind='body', mode='fixed', off=0.005, tris=15500, tex=2048, tex_b=2048, layer=2, split_head=True),
    'boss_niederlande':   dict(kind='body', mode='fixed', off=0.005, tris=15500, tex=2048, tex_b=2048, layer=2, split_head=True),
    'boss_deutschland':   dict(kind='body', mode='fixed', off=0.005, tris=15500, tex=2048, tex_b=2048, layer=2, split_head=True),
    'boss_frankreich':    dict(kind='body', mode='fixed', off=0.005, tris=15500, tex=2048, tex_b=2048, layer=2, split_head=True),
    'boss_kurogane':      dict(kind='body', mode='fixed', off=0.005, tris=15500, tex=2048, tex_b=2048, layer=2, split_head=True),
    'boss_marine':        dict(kind='body', mode='fixed', off=0.005, tris=15500, tex=2048, tex_b=2048, layer=2, split_head=True),
    'npc_konrad':         dict(kind='body', mode='fixed', off=0.005, tris=12500, tex=2048, tex_b=2048, layer=2, split_head=True),
    'hair_stachel':       dict(kind='head', mode='hair', off=0.0015, tris=2950, tex=1024, tex_b=512),
    'hair_zopf':          dict(kind='head', mode='hair', off=0.0015, tris=2950, tex=1024, tex_b=512),
    'hair_maehne':        dict(kind='head', mode='hair', off=0.0015, tris=2950, tex=1024, tex_b=512),
    'hair_undercut':      dict(kind='head', mode='hair', off=0.0015, tris=3000, tex=1024, tex_b=512),
    'hair_bandana':       dict(kind='head', mode='hair', off=0.0015, tris=2950, tex=1024, tex_b=512),
    'hair_kurz':          dict(kind='head', mode='hair', off=0.0015, tris=2800, tex=1024, tex_b=512),
    'hair_samurai':       dict(kind='head', mode='hair', off=0.0015, tris=2950, tex=1024, tex_b=512),
    'hair_wellen':        dict(kind='head', mode='hair', off=0.0015, tris=2950, tex=1024, tex_b=512),
    'hat_dreispitz':      dict(kind='head', mode='tint', off=0.002, tris=1900, tex=2048, tex_b=1024),
    'hat_kapitaen':       dict(kind='head', mode='tint', off=0.002, tris=1800, tex=2048, tex_b=1024),
    'hat_bandana':        dict(kind='head', mode='tint', off=0.002, tris=1600, tex=2048, tex_b=1024),
    'hat_kronenreif':     dict(kind='head', mode='tint', off=0.002, tris=1800, tex=2048, tex_b=1024, prim_sat=0.0),
}
# Waffen: Länge in Metern (längste Ausdehnung des Hauptteils), Griffmitte als Anteil der Länge vom unteren Ende, zweites Teil = Scheide
WEAPONS = {
    'w_schlagring':  dict(length=0.125, grip=0.22, flat=True),
    'w_cestus':      dict(length=0.16, grip=0.30, flat=True),
    'w_saebel':      dict(length=0.96, grip=0.085, sheath=True),
    'w_langschwert': dict(length=1.18, grip=0.11, sheath=True),
    'w_grossschwert': dict(length=1.55, grip=0.12),
    'w_doppelklinge': dict(length=0.66, grip=0.12, sheath=True),
    'w_feuer':       dict(length=1.05, grip=0.42),
    'w_eis':         dict(length=0.92, grip=0.30, acc_sat=0.18, acc_hue=0.07),
    'w_wasser':      dict(length=0.30, grip=0.5, flat=True),
    'w_wind':        dict(length=0.98, grip=0.30),
    'w_blitz':       dict(length=0.78, grip=0.22),
    'w_sonne':       dict(length=0.98, grip=0.28),
    'w_mond':        dict(length=1.42, grip=0.40),
    'w_schwarzloch': dict(length=0.56, grip=0.16),
    'w_himmelslicht': dict(length=1.62, grip=0.40),
}
for _k, _v in WEAPONS.items():
    RECIPES[_k] = dict(kind='weapon', mode='weapon', tris=2900, tex=1024, tex_b=512, **_v)

_base = {}


def prepare(gender='male'):
    """Szene aufräumen und die Grundfigur (nur Haut) laden."""
    sc = scene()
    need = f'SK_Body_{gender}_skin'
    if not bpy.data.objects.get(need):
        load_base(gender)
    for o in list(sc.collection.all_objects):
        if o is not None and o.type == 'MESH':
            show(o, o.name in (need, f'SK_Face_{gender}_skin'))
    bpy.context.view_layer.update()
    _base[gender] = Base(gender)
    return _base[gender]


def base(gender='male'):
    return _base.get(gender) or prepare(gender)


def weld(ob, dist=1e-5):
    """UV-Naht-Zwillinge verschmelzen (UV bleibt je Ecke erhalten): saubere Nachbarschaft für Normalen, Glättung und Teile-Erkennung."""
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    bm.to_mesh(me); bm.free(); me.update()


def similarity_icp(Q, G, B, iters=14, trim=0.8):
    """Starre Ausrichtung mit Maßstab (Umeyama) der grünen Punkte auf die Haut – für Kopf-Modelle (Frisur, Hut)."""
    out = Q.copy()
    Gi = np.where(G)[0]
    for it in range(iters):
        src = out[Gi]
        dst = np.zeros_like(src); dist = np.zeros(len(src))
        for k, p in enumerate(src):
            loc, nor, d = B.nearest(Vector(p))
            dst[k] = np.array(loc); dist[k] = d
        keep = dist <= np.percentile(dist, trim * 100)
        a = src[keep]; b = dst[keep]
        ma = a.mean(0); mb = b.mean(0)
        A = a - ma; Bc = b - mb
        H = A.T @ Bc / len(a)
        U, S, Vt = np.linalg.svd(H)
        d = np.sign(np.linalg.det(Vt.T @ U.T))
        D = np.diag([1, 1, d])
        R = Vt.T @ D @ U.T
        s = (S * np.diag(D)).sum() / (A ** 2).sum() * len(a)
        s = float(np.clip(s, 0.97, 1.03))
        out = (out - ma) @ R.T * s + mb
    return out


def decimate_to(ob, tris):
    me = ob.data
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    if n <= tris:
        return n
    mod = ob.modifiers.new('sk_dec', 'DECIMATE')
    mod.ratio = tris / n
    mod.use_collapse_triangulate = True
    deps = bpy.context.evaluated_depsgraph_get()
    new = bpy.data.meshes.new_from_object(ob.evaluated_get(deps))
    ob.modifiers.remove(mod)
    old = ob.data
    ob.data = new
    bpy.data.meshes.remove(old)
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)


def smooth_normals(ob, sharp_deg=None):
    me = ob.data
    for p in me.polygons:
        p.use_smooth = True
    if sharp_deg is not None:
        bm = bmesh.new(); bm.from_mesh(me)
        lim = math.radians(sharp_deg)
        for e in bm.edges:
            if len(e.link_faces) == 2:
                e.smooth = e.calc_face_angle(0.0) < lim
        bm.to_mesh(me); bm.free()
    me.update()


def delete_where(ob, mask_fn):
    """Punkte löschen, für die mask_fn(Koordinaten n×3) wahr ist."""
    P = coords(ob)
    kill = mask_fn(P)
    if not kill.any():
        return 0
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(kill)[0]], context='VERTS')
    bm.to_mesh(ob.data); bm.free(); ob.data.update()
    return int(kill.sum())


def components(ob):
    """Zusammenhängende Teile (nach `weld`): Kennung je Punkt, Größen."""
    me = ob.data
    n = len(me.vertices)
    parent = np.arange(n)

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]; a = parent[a]
        return a
    ne = len(me.edges)
    ev = np.empty(ne * 2, dtype=np.int32); me.edges.foreach_get('vertices', ev)
    for a, b in ev.reshape(ne, 2):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra
    root = np.array([find(i) for i in range(n)])
    return root


def drop_small(ob, min_verts=40):
    root = components(ob)
    cnt = np.bincount(root, minlength=len(root))
    small = cnt[root] < min_verts
    if small.any():
        bm = bmesh.new(); bm.from_mesh(ob.data); bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(small)[0]], context='VERTS')
        bm.to_mesh(ob.data); bm.free(); ob.data.update()
    return len(ob.data.vertices)


def drop_scraps(ob, max_tris=30, min_tri_area=2.5e-4):
    """Lose Inseln mit höchstens `max_tris` Dreiecken, deren Dreiecke im Mittel größer als `min_tri_area` (m²) sind, entfernen.
    Kleine feine Teile (Knöpfe, Nieten) haben kleine Dreiecke und bleiben; gemessen nach dem Vereinfachen. Gibt [Inseln, Dreiecke] zurück."""
    weld(ob)
    root = components(ob)
    me = ob.data
    tri_n = {}; tri_a = {}
    for p in me.polygons:
        r = int(root[p.vertices[0]])
        tri_n[r] = tri_n.get(r, 0) + 1; tri_a[r] = tri_a.get(r, 0.0) + p.area
    big = max(tri_n, key=tri_n.get)
    kill = {r for r in tri_n if r != big and tri_n[r] <= max_tris and tri_a[r] / tri_n[r] >= min_tri_area}
    if not kill:
        return [0, 0]
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in range(len(root)) if int(root[i]) in kill], context='VERTS')
    bm.to_mesh(me); bm.free(); me.update()
    return [len(kill), sum(tri_n[r] for r in kill)]


def lift_hem(ob, z0, hem):
    """Langen Saum anheben: alles unter `z0` gleichmäßig zur Höhe `z0` stauchen, bis die Unterkante auf `hem` liegt. Stauchen statt
    Abschneiden: die Borte am Saum (Textur) bleibt ganz. Ein knöchellanger, rundum geschlossener Saum liest sich im Spiel als Kleid –
    Freibeuter-Mäntel enden an der Wade, die Stiefel bleiben sichtbar."""
    P = coords(ob)
    zmin = float(P[:, 2].min())
    if zmin >= hem:
        return 1.0
    k = (z0 - hem) / (z0 - zmin)
    low = P[:, 2] < z0
    P[low, 2] = z0 - (z0 - P[low, 2]) * k
    set_coords(ob, P)
    return round(k, 3)


def taper_hem(ob, z0, hx, hb, step=0.02):
    """Glocke unterhalb von `z0` (Blender-Z, Meter) begradigen: je Höhe höchstens `hx` halbe Breite und `hb` Abstand hinter der Mitte des
    Teils (Mitte = Mitte in Höhe `z0`), nach oben weich bis zur vollen Breite bei `z0`. Meshy macht lange Mäntel und Umhänge glockenförmig
    (Saum fast 3 × Hüftbreite = Ballkleid) – ein Kapitänsmantel der Freibeuter-Zeit fällt gerade von den Schultern, die Beine bleiben in
    Bewegung sichtbar. Skaliert wird je Höhenscheibe gleichmäßig (Falten und Proportionen innerhalb der Scheibe bleiben)."""
    P = coords(ob)
    zmin = float(P[:, 2].min())
    if zmin >= z0:
        return [0, 0.0, 0.0]
    band = np.abs(P[:, 2] - z0) < 0.05
    cy = float((P[band, 1].max() + P[band, 1].min()) / 2) if band.any() else 0.0
    w0 = float(np.abs(P[band, 0]).max()) if band.any() else hx
    b0 = float(cy - P[band, 1].min()) if band.any() else hb
    bins = np.floor((P[:, 2] - zmin) / step).astype(int)
    nb = int(bins.max()) + 1
    wx = np.zeros(nb); wb = np.zeros(nb)
    np.maximum.at(wx, bins, np.abs(P[:, 0]))
    np.maximum.at(wb, bins, np.maximum(cy - P[:, 1], 0.0))
    zc = zmin + (np.arange(nb) + 0.5) * step
    t = np.clip((z0 - zc) / max(z0 - zmin, 1e-6), 0.0, 1.0)
    t = t * t * (3 - 2 * t)
    # Hüllkurve über ±2 Scheiben (Maximum): die Skalierung ändert sich stetig, und keine Scheibe bleibt über der Grenze
    env = lambda w: np.max(np.stack([np.pad(w, 2, mode='edge')[i:i + nb] for i in range(5)]), axis=0)
    sx = np.minimum(1.0, (w0 + (min(hx, w0) - w0) * t) / np.maximum(env(wx), 1e-6))
    sb = np.minimum(1.0, (b0 + (hb - b0) * t) / np.maximum(env(wb), 1e-6))   # hinten darf der Stoff bis `hb` fallen (über Gesäß und Waden)
    sx[zc >= z0] = 1.0; sb[zc >= z0] = 1.0
    before = [round(float(wx.max()), 3), round(float(wb.max()), 3)]
    # je Punkt zwischen den Scheibenmitten interpolieren (keine Stufen in der Silhouette)
    fx = np.interp(P[:, 2], zc, sx); fb = np.interp(P[:, 2], zc, sb)
    P[:, 0] *= fx
    back = P[:, 1] < cy
    P[back, 1] = cy + (P[back, 1] - cy) * fb[back]
    set_coords(ob, P)
    return [int((fx < 0.999).sum()), *before]


SYM = dict(z0=0.05, z1=1.25, tol=0.035, rel=0.10, step=0.02, bins=48, ring=4)


def symmetry_clamp(ob, B, z0=SYM['z0'], z1=SYM['z1'], tol=SYM['tol'], rel=SYM['rel'], step=SYM['step'], nb=SYM['bins'], ring=SYM['ring']):
    """4.9.4b Spike-Kill – X-Symmetrie der Silhouette zwischen Saum und Brust (Blender-Z `z0` … `z1`). Meshy formt Kleidung nie ganz
    symmetrisch: einseitige Klumpen (Niederlande: Hüftbausch bis 49 cm statt 25 cm) und Polygon-Spitzen an der Hüfte (Lederwams, Umhang)
    standen im Spiel ab und folgten dem Bein. Je Höhenscheibe (Mitte = Rumpfmitte der Haut) zählt der Umriss der GESPIEGELTEN Seite
    (Polarprofil in `nb` Winkeln): kein Punkt darf weiter als dessen Radius · (1 + rel) + tol vom Rumpf abstehen. Wie Blenders Symmetrize,
    aber nur für die Form – Muster und Farben (Schärpe, Wappen, einseitige Taschen) bleiben, weil nur Ausreißer zurückgezogen werden.
    Die Rücknahme klingt über `ring` Nachbarringe weich aus (keine Kante). Gibt [verschobene Punkte, größte Rücknahme in m] zurück."""
    P = coords(ob)
    sel = (P[:, 2] >= z0) & (P[:, 2] <= z1)
    if sel.sum() < 50:
        return [0, 0.0]
    cb = B.cb
    zs = np.arange(z0, z1 + step * 0.5, step)
    cy = np.zeros(len(zs))
    for i, z in enumerate(zs):
        m = (np.abs(cb[:, 2] - z) < step) & (np.abs(cb[:, 0]) < 0.3)
        cy[i] = float(cb[m, 1].max() + cb[m, 1].min()) / 2 if m.any() else 0.0
    si = np.clip(np.round((P[:, 2] - z0) / step).astype(int), 0, len(zs) - 1)
    dy = P[:, 1] - cy[si]
    r = np.hypot(P[:, 0], dy)
    th = np.arctan2(dy, P[:, 0])
    tb = lambda a: (np.floor((a + np.pi) / (2 * np.pi) * nb).astype(int)) % nb
    b = tb(th)
    bm = tb(np.arctan2(dy, -P[:, 0]))
    R = np.zeros((len(zs), nb))
    np.maximum.at(R, (si[sel], b[sel]), r[sel])
    # Spiegel-Umriss je Punkt: Maximum über die Nachbarscheiben und -winkel (kein Zacken durch leere Zellen)
    Rd = R.copy()
    for ds in (-1, 0, 1):
        for db in (-1, 0, 1):
            Rd = np.maximum(Rd, np.roll(np.roll(R, ds, axis=0), db, axis=1))
    allowed = Rd[si, bm]
    lim = allowed * (1.0 + rel) + tol
    k0 = np.ones(len(P))
    hit = sel & (allowed > 0.02) & (r > lim)
    k0[hit] = lim[hit] / r[hit]
    if not hit.any():
        return [0, 0.0]
    # weiches Ausklingen über die Nachbarn (Kanten des Netzes)
    me = ob.data
    ne = len(me.edges)
    ev = np.empty(ne * 2, dtype=np.int32); me.edges.foreach_get('vertices', ev); ev = ev.reshape(ne, 2)
    deg = np.bincount(ev.ravel(), minlength=len(P)).astype(np.float64)
    k = k0.copy()
    for _ in range(ring):
        s = np.zeros(len(P)); np.add.at(s, ev[:, 0], k[ev[:, 1]]); np.add.at(s, ev[:, 1], k[ev[:, 0]])
        avg = np.where(deg > 0, s / np.maximum(deg, 1), 1.0)
        k = np.minimum(k0, np.minimum(1.0, (k + avg) * 0.5))
    moved = k < 0.999
    P[moved, 0] *= k[moved]
    P[moved, 1] = cy[si[moved]] + dy[moved] * k[moved]
    set_coords(ob, P)
    return [int(moved.sum()), round(float(((1 - k) * r).max()), 3)]


# 4.9.4b Jump-Force-Regel: höchster Abstand Stoff → Haut (m) über der Höhe (Blender-Z) je Beinkleid-Art. Unter `z` des ersten Eintrags (Fuß,
# Knöchel) bleibt alles, darüber gilt die Kurve linear dazwischen; über dem letzten Eintrag (Hüfte) bleibt alles. Im Stiefelbereich (bis
# 0,40 m) liegt jede Hose mindestens 0,4 cm enger als der Stiefelschaft – sie steckt im Stiefel und sticht nie durch.
SLIM = {
    # Stoffhose: Wade und Knie anliegend, Oberschenkel mit etwas Luft
    'pants':  [(0.12, 0.014), (0.40, 0.014), (0.50, 0.024), (0.62, 0.030), (0.80, 0.040), (0.92, 0.050)],
    # Pluderhose / Hose mit Schärpe: oben bauschig, ab dem Knie schmal in den Stiefel
    'pluder': [(0.12, 0.014), (0.40, 0.015), (0.50, 0.027), (0.62, 0.036), (0.80, 0.052), (0.92, 0.060)],
    # Beinschienen: Platten liegen am Schienbein, Kniekachel etwas weiter
    'greave': [(0.12, 0.016), (0.40, 0.017), (0.50, 0.032), (0.62, 0.034), (0.80, 0.042), (0.92, 0.050)],
    # Stiefelschaft: eng an Wade und Knie, Stulpe oben höchstens 3,2 cm (keine Laschen, keine Zacken)
    'boot':   [(0.13, 0.030), (0.18, 0.019), (0.40, 0.019), (0.46, 0.024), (0.60, 0.032)],
}


def slim_legs(ob, B, kind, ring=3):
    """4.9.4b Jump-Force-Regel – schlanke Beine im Profil: jeder Punkt eines Beinkleids darf höchstens SLIM[kind](z) über der Haut stehen.
    Was weiter absteht (weite Pluderhosen an Wade und Knie, klobige Stiefelschäfte, abstehende Zacken und Laschen), rückt entlang der
    Hautnormale auf diese Grenze zurück – verschoben, nie gelöscht (keine Löcher). Die Rücknahme klingt über `ring` Kantenringe aus
    (wie push_outside: Nachbarn ziehen anteilig mit, ein Treffer nie weniger als nötig). Gibt [verschobene Punkte, größte Rücknahme in m]."""
    prof = SLIM[kind]
    zs = np.array([p[0] for p in prof]); al = np.array([p[1] for p in prof])
    P = coords(ob)
    n = len(P)
    disp = np.zeros((n, 3))
    sel = (P[:, 2] >= zs[0]) & (P[:, 2] <= zs[-1])
    lim = np.interp(P[:, 2], zs, al)
    for i in np.nonzero(sel)[0]:
        sd, loc, nor = B.signed(Vector(P[i]))
        if loc is None or sd <= lim[i] or sd > 0.25:
            continue
        disp[i] = np.array(loc) + np.array(nor) * lim[i] - P[i]
    hit = np.linalg.norm(disp, axis=1) > 1e-5
    if not hit.any():
        return [0, 0.0]
    me = ob.data
    ne = len(me.edges)
    ev = np.empty(ne * 2, dtype=np.int32); me.edges.foreach_get('vertices', ev); ev = ev.reshape(ne, 2)
    w = weld_map(ob)
    for _ in range(ring):
        acc = np.zeros((w.max() + 1, 3)); cnt = np.zeros(w.max() + 1)
        np.add.at(acc, w[ev[:, 0]], disp[ev[:, 1]]); np.add.at(cnt, w[ev[:, 0]], 1)
        np.add.at(acc, w[ev[:, 1]], disp[ev[:, 0]]); np.add.at(cnt, w[ev[:, 1]], 1)
        avg = acc[w] / np.maximum(cnt[w], 1)[:, None]
        need = np.linalg.norm(disp, axis=1)
        mix = 0.5 * disp + 0.5 * avg
        disp = np.where((np.linalg.norm(mix, axis=1) >= need)[:, None], mix, disp)
    mag = np.linalg.norm(disp, axis=1)
    set_coords(ob, P + disp)
    return [int((mag > 1e-5).sum()), round(float(mag.max()), 3)]


def unfold(ob, rounds=6, limit=-0.2, iters=3, pull=0.6):
    """4.9.4b Spike-Kill: umgeklappte Dreiecke (Normale gegen das Mittel ihrer Nachbarn, wie `fold_count`) zeigen im Spiel als dunkle Zacken
    und Splitter. Ihre Ecken samt einem Kantenring rücken zum Mittel ihrer Nachbarn (Laplace, `iters` Schritte mit Anteil `pull`), bis keine
    Falte mehr übrig ist oder `rounds` Runden durch sind. Verschoben, nie gelöscht (keine Löcher); offene Säume glätten nur entlang des Saums.
    Gibt [Falten vorher, Falten nachher] zurück."""
    first = None
    for _ in range(rounds):
        bm = bmesh.new(); bm.from_mesh(ob.data); bm.normal_update(); bm.verts.ensure_lookup_table()
        bad = set()
        for f in bm.faces:
            acc = Vector((0.0, 0.0, 0.0))
            for e in f.edges:
                for g in e.link_faces:
                    if g is not f:
                        acc += g.normal * g.calc_area()
            if acc.length > 1e-9 and f.normal.dot(acc.normalized()) < limit:
                bad.update(v.index for v in f.verts)
        if first is None:
            first = len(bad)
        if not bad:
            bm.free()
            break
        ring = set(bad)
        for i in bad:
            ring.update(e.other_vert(bm.verts[i]).index for e in bm.verts[i].link_edges)
        # Nachbarn je Punkt; Saum-Punkte (offene Kante) nur über ihre Saum-Nachbarn, sonst zieht der Saum nach innen
        nbs = {}
        for i in ring:
            v = bm.verts[i]
            if v.is_boundary:
                nbs[i] = [e.other_vert(v).index for e in v.link_edges if e.is_boundary]
            else:
                nbs[i] = [e.other_vert(v).index for e in v.link_edges]
        bm.free()
        P = coords(ob)
        for _ in range(iters):
            Q = P.copy()
            for i, nb in nbs.items():
                if nb:
                    Q[i] = P[i] * (1 - pull) + P[nb].mean(0) * pull
            P = Q
        set_coords(ob, P)
    return [first or 0, fold_count(ob)]


def export_geo(objs, path):
    """4.9.4b: Normalen beim Export gewichtet (Weighted Normal, Flächengröße, scharfe Kanten bleiben): schmale Splitter-Dreiecke des
    Vereinfachens verbiegen die Schattierung nicht mehr (dunkle Kerben an Kragen und Säumen)."""
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    mods = []
    for o in objs:
        show(o, True); o.select_set(True)
        md = o.modifiers.new('sk_wn', 'WEIGHTED_NORMAL')
        md.mode = 'FACE_AREA'; md.weight = 50; md.keep_sharp = True
        mods.append((o, md))
    bpy.context.view_layer.objects.active = objs[0]
    try:
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, use_active_scene=True, export_materials='NONE', export_normals=True,
                                  export_texcoords=True, export_yup=True, export_apply=True, export_animations=False, export_skins=False,
                                  export_morph=False)
    finally:
        for o, md in mods:
            o.modifiers.remove(md)


def bake_maps(name, ob, old_uv, new_uv, rec, suffix=''):
    """Karten in die neue Abwicklung umrechnen, kalibrieren und als PNG schreiben."""
    raw = os.path.join(WORK, 'raw', f'{name}_textures')
    size = rec['tex']
    src_n = 4096 if size >= 2048 else 2048
    b = load_map(os.path.join(raw, 'base_color.png'), src_n)
    nmap = load_map(os.path.join(raw, 'normal.png'), src_n)
    r = load_map(os.path.join(raw, 'roughness.png'), src_n)
    m = load_map(os.path.join(raw, 'metallic.png'), src_n)
    src = np.dstack([b[..., :3], nmap[..., :3], r[..., :1], m[..., :1]])
    del b, nmap, r, m
    dst, cov, tri = resample(ob, old_uv, new_uv, src, size, skip=fill_mask(ob))
    del src
    opts = {k: rec[k] for k in ('prim_sat', 'prim_val', 'detail', 'seam', 'prim_mat', 'acc_sat', 'acc_hue', 'unify', 'acc_z') if k in rec}
    acc_drop = None
    if rec.get('acc_tris') and rec['mode'] == 'tint':
        # Akzent-Reste auf wenigen großen Dreiecken (verdeckte Stellen der Meshy-Karte) verlieren ihr Rot – siehe textures.drop_accent_islands
        acc_drop = list(drop_accent_islands(ob, dst, cov, tri, rec['acc_tris'], opts))
    del tri
    A, B, stats = pack_maps(dst[..., 0:3], dst[..., 3:6], dst[..., 6], dst[..., 7], cov, rec['mode'], opts)
    if acc_drop is not None:
        stats['acc_drop'] = acc_drop
    out = os.path.join(OUT, name)
    os.makedirs(out, exist_ok=True)
    save_map(A, os.path.join(out, f'{name}{suffix}_a.png'))
    save_map(B, os.path.join(out, f'{name}{suffix}_b.png'))
    return stats


def finish(name, ob, rec, info, extra_objs=()):
    """Vereinfachen, UV neu packen, Karten backen, Geometrie schreiben."""
    weld(ob)
    if rec.get('fill', rec['mode'] not in ('hair', 'skin')):
        # kleine Löcher der Außenseite schließen (herolib.fill_small_holes) – VOR dem Vereinfachen: Lochränder kosten dort sonst Dreiecke
        info['holes'] = list(fill_small_holes(ob))
    info['tris_in'] = len(ob.data.polygons)
    info['tris'] = decimate_to(ob, rec['tris'])
    if rec.get('scraps'):
        # lose Stoff-Fetzen (wenige, große Dreiecke knapp über der Fläche): folgen im Spiel einem falschen Knochen und stehen als Scherben ab
        info['scraps'] = drop_scraps(ob, *rec['scraps'])
        info['tris'] = len(ob.data.polygons)
    if rec['kind'] in ('body', 'head') and rec['mode'] != 'skin':
        # das Vereinfachen verschiebt Punkte und vergrößert Dreiecke: noch einmal aus der Haut schieben (Ecken, dann Flächenmitten)
        Bq = base('male')
        push_outside(ob, Bq, rec['off'], smooth=1)
        info['face_push'] = push_faces_outside(ob, Bq, clear=min(rec['off'], 0.0025))
        info['inside_final'] = inside_count(ob, Bq, 0.0)[0]
    info['folds'] = fold_count(ob)
    smooth_normals(ob, 42 if rec['kind'] == 'weapon' else None)
    old_uv, new_uv = repack_uv(ob)
    info['tex'] = bake_maps(name, ob, old_uv, new_uv, rec)
    info['fill_tris'] = settle_fill(ob)
    if rec.get('slim'):
        # 4.9.4b: die Schlank-Regel noch einmal NACH dem Füllen – `fill_small_holes` schloss die offene Unterkante der Stulpe als waagerechte
        # Scheibe (im Spiel eine rote Krempe 5 – 7 cm um das Knie); hier rückt alles, was danach noch zu weit absteht, an die Grenze zurück
        info['slim_final'] = slim_legs(ob, base('male'), rec['slim'])
    if rec['kind'] == 'body' and rec['mode'] not in ('skin', 'hair'):
        # 4.9.4b Spike-Kill zuletzt: umgeklappte Dreiecke aus Vereinfachen, Füllen und Schlank-Regel glätten, dann wieder aus der Haut
        info['unfold'] = unfold(ob)
        push_outside(ob, base('male'), rec['off'], smooth=1)
        info['folds_final'] = fold_count(ob)
    if rec.get('split'):
        # 4.94B: Meshy verschmilzt die Innenseiten der Hosen-/Stiefelbeine – unterhalb des Schritts trennen, sonst zieht der Sprint ein Bein ins andere
        info['split_legs'] = list(split_legs(ob))
        # 4.9.4b: Sägezahn der Schnittkante innen am Oberschenkel glätten (herolib.smooth_cut)
        info['split_legs'].append(smooth_cut(ob))
    P = coords(ob)
    info['bbox'] = [P.min(0).round(4).tolist(), P.max(0).round(4).tolist()]
    out = os.path.join(OUT, name)
    os.makedirs(out, exist_ok=True)
    ob.name = 'hero'
    ob.data.validate(clean_customdata=False)
    objs = [ob] + list(extra_objs)
    head = split_head(ob) if rec.get('split_head') else None
    if head is not None:
        head.name = 'hero_head'
        objs.append(head)
        info['head_tris'] = len(head.data.polygons)
    export_geo(objs, os.path.join(out, f'{name}.glb'))
    ob.name = 'P_' + name
    if head is not None:
        head.name = 'P_' + name + '_head'
    with open(os.path.join(out, f'{name}.json'), 'w', encoding='utf8') as f:
        json.dump(info, f, indent=1)
    return info


def split_head(ob, z_min=1.565):
    """Teile, die ganz am Kopf sitzen (Hut, Helm, Kopftuch), als eigenes Objekt abtrennen – sie hängen im Spiel starr am Kopfknochen."""
    root = components(ob)
    P = coords(ob)
    n = len(root)
    sums = np.zeros(n); cnt = np.zeros(n); mn = np.full(n, 9.0)
    np.add.at(sums, root, P[:, 2]); np.add.at(cnt, root, 1); np.minimum.at(mn, root, P[:, 2])
    cz = sums / np.maximum(cnt, 1)
    is_head = (cz[root] > z_min) & (mn[root] > 1.40)
    if not is_head.any() or is_head.all():
        return None
    cp = ob.copy(); cp.data = ob.data.copy()
    scene().collection.objects.link(cp)
    for o, keep in ((ob, ~is_head), (cp, is_head)):
        bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(~keep)[0]], context='VERTS')
        bm.to_mesh(o.data); bm.free(); o.data.update()
    return cp


def batch(names, keep=False):
    """Mehrere Teile nacheinander; kompakte Zusammenfassung je Teil."""
    B = base('male')
    out = []
    for name in names:
        t0 = time.time()
        try:
            remove('P_' + name); remove('P_' + name + '_head')
            ob, info = run(name)
            info = finish(name, ob, RECIPES[name], info)
            preview(ob, name)
            hd = bpy.data.objects.get('P_' + name + '_head')
            if hd is not None:
                hd.data.materials.clear(); hd.data.materials.append(ob.data.materials[0])
            if not keep:
                show(ob, False)
                if hd is not None: show(hd, False)
            tx = info['tex']
            out.append(f"{name}: fit {info['fit_mm']} futter {info.get('lining', '-')} falten {info.get('folds', '-')}>{info.get('unfold', '-')}>{info.get('folds_final', '-')} tris {info['tris_in']}->{info['tris']}" + (f"+{info['head_tris']}" if 'head_tris' in info else '') +
                       f" prim {tx['primary']:.2f} acc {tx['accent']:.2f} metal {tx['metal']:.2f} leder {tx['leather']:.2f} fill {tx['fill']:.2f}"
                       f" loecher {info.get('holes', '-')} fuell {info.get('fill_tris', '-')} fetzen {info.get('scraps', '-')} {time.time() - t0:.0f}s")
        except Exception as e:
            import traceback
            out.append(f"{name}: FEHLER {e!r} {traceback.format_exc()[-300:]}")
    return out


def run_body(name, rec, B):
    t0 = time.time()
    ob = load_raw(os.path.join(WORK, 'raw', f'{name}.glb'), 'P_' + name)
    weld(ob)
    P = coords(ob)
    g = vertex_green(ob); G = g > 0.6
    Q, s = coarse_align(P, G, B, zrange=rec.get('zr'))
    if 'zr' not in rec:
        Q = arm_remap(Q, G, B)
    log = []
    Q = nicp(Q, G, B, iters=7, log=log)
    set_coords(ob, Q)
    err = green_error(Q, G, B)
    info = {'name': name, 'kind': 'body', 'scale': round(s, 4), 'green': int(G.sum()), 'fit_mm': [round(e * 1000, 1) for e in err]}
    strip_mannequin(ob, g, 0.45, grow=0)
    weld(ob)
    drop_small(ob, 50)
    if 'cut_below' in rec:
        z = rec['cut_below']; delete_where(ob, lambda C: C[:, 2] < z)
    if 'cut_above' in rec:
        z = rec['cut_above']; delete_where(ob, lambda C: C[:, 2] > z)
    drop_small(ob, 50)
    if rec.get('lining', rec['mode'] != 'skin'):
        # Innenfutter weg (herolib.drop_lining): alle Dreiecke gehören der sichtbaren Außenseite, nichts schlägt mehr durch
        k, n = drop_lining(ob, B)
        info['lining'] = [k, n]
        weld(ob)
        drop_small(ob, 24)
    if rec.get('lift'):
        info['lift'] = lift_hem(ob, *rec['lift'])
    if rec.get('hem'):
        info['hem'] = taper_hem(ob, *rec['hem'])
    if rec.get('sym', rec['mode'] != 'skin'):
        info['sym'] = symmetry_clamp(ob, B)
    if rec.get('slim'):
        info['slim'] = slim_legs(ob, B, rec['slim'])
    info['inside_before'] = inside_count(ob, B, 0.0)[0]
    push_outside(ob, B, rec['off'])
    info['inside_after'] = inside_count(ob, B, 0.0)[0]
    info['sec'] = round(time.time() - t0, 1)
    return ob, info


def run_head(name, rec, B):
    t0 = time.time()
    ob = load_raw(os.path.join(WORK, 'raw', f'{name}.glb'), 'P_' + name)
    weld(ob)
    P = coords(ob)
    g = vertex_green(ob); G = g > 0.6
    Q, s = coarse_align(P, G, B, head_only=True)
    Q = similarity_icp(Q, G, B)
    set_coords(ob, Q)
    err = green_error(Q, G, B)
    info = {'name': name, 'kind': 'head', 'scale': round(s, 4), 'green': int(G.sum()), 'fit_mm': [round(e * 1000, 1) for e in err]}
    strip_mannequin(ob, g, 0.45, grow=0)
    weld(ob)
    drop_small(ob, 30)
    if rec['mode'] == 'hair':
        info['blobs'] = drop_face_blobs(ob, B)
    push_outside(ob, B, rec['off'])
    info['sec'] = round(time.time() - t0, 1)
    return ob, info


def run(name):
    rec = RECIPES[name]
    B = base('male')
    if rec['kind'] == 'body':
        ob, info = run_body(name, rec, B)
    elif rec['kind'] == 'head':
        ob, info = run_head(name, rec, B)
    else:
        raise ValueError('Waffen laufen über run_weapon')
    return ob, info


def preview(ob, name, tint=(0.80, 0.74, 0.60), accent=(0.45, 0.05, 0.05), suffix=''):
    """Vorschau-Material in Blender: Karte A mit Primär- und Akzentfarbe eingefärbt, Rauheit und Metall aus Karte B (nur zur Sichtprüfung)."""
    out = os.path.join(OUT, name)
    mat = bpy.data.materials.new('PV_' + name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    ta = nt.nodes.new('ShaderNodeTexImage'); ta.image = bpy.data.images.load(os.path.join(out, f'{name}{suffix}_a.png'), check_existing=False)
    ta.image.alpha_mode = 'CHANNEL_PACKED'
    tb = nt.nodes.new('ShaderNodeTexImage'); tb.image = bpy.data.images.load(os.path.join(out, f'{name}{suffix}_b.png'), check_existing=False)
    tb.image.colorspace_settings.name = 'Non-Color'; tb.image.alpha_mode = 'CHANNEL_PACKED'

    def math(op, a, b, clamp=False):
        n = nt.nodes.new('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                nt.links.new(v, n.inputs[i])
        return n.outputs[0]
    wp = math('MULTIPLY', math('SUBTRACT', 0.6, ta.outputs['Alpha']), 2.5, True)
    wa = math('MULTIPLY', math('SUBTRACT', ta.outputs['Alpha'], 0.6), 2.5, True)

    def mixc(fac, col):
        n = nt.nodes.new('ShaderNodeMix'); n.data_type = 'RGBA'; n.blend_type = 'MIX'
        nt.links.new(fac, n.inputs['Factor'])
        n.inputs['A'].default_value = (1, 1, 1, 1); n.inputs['B'].default_value = (*col, 1)
        return n.outputs['Result']
    mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1
    nt.links.new(ta.outputs['Color'], mul.inputs['A']); nt.links.new(mixc(wp, tint), mul.inputs['B'])
    mul2 = nt.nodes.new('ShaderNodeMix'); mul2.data_type = 'RGBA'; mul2.blend_type = 'MULTIPLY'; mul2.inputs['Factor'].default_value = 1
    nt.links.new(mul.outputs['Result'], mul2.inputs['A']); nt.links.new(mixc(wa, accent), mul2.inputs['B'])
    nt.links.new(mul2.outputs['Result'], bsdf.inputs['Base Color'])
    sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tb.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Blue'], bsdf.inputs['Roughness'])
    nt.links.new(tb.outputs['Alpha'], bsdf.inputs['Metallic'])
    ob.data.materials.clear(); ob.data.materials.append(mat)
    return mat


def skin_preview(B):
    mat = bpy.data.materials.get('SK_Skin') or bpy.data.materials.new('SK_Skin')
    mat.use_nodes = True
    b = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (0.80, 0.52, 0.40, 1)
    b.inputs['Roughness'].default_value = 0.6
    for ob in (B.body, B.face):
        ob.data.materials.clear(); ob.data.materials.append(mat)


# ---------- Waffen ----------

def load_plain(path, name):
    """GLB ohne Drehung laden (Waffen stehen im Modell aufrecht: Spitze oben, Griff unten)."""
    remove(name)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    ob = max((o for o in new if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
    mw = ob.matrix_world.copy()
    for o in new:
        if o is not ob:
            bpy.data.objects.remove(o, do_unlink=True)
    ob.parent = None
    ob.data.transform(mw)
    ob.matrix_world = Matrix.Identity(4)
    ob.name = name
    return ob


def split_by(ob, keep_mask, name):
    """Kopie mit den Punkten, für die keep_mask wahr ist."""
    cp = ob.copy(); cp.data = ob.data.copy(); cp.name = name
    scene().collection.objects.link(cp)
    bm = bmesh.new(); bm.from_mesh(cp.data); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(~keep_mask)[0]], context='VERTS')
    bm.to_mesh(cp.data); bm.free(); cp.data.update()
    return cp


# Anteil der Gesamtlänge, ab dem die Klinge beginnt (Oberkante der Parierstange) – nur Waffen mit Scheide
HILT_TOP = {'w_saebel': 0.195, 'w_langschwert': 0.235, 'w_doppelklinge': 0.215}


def part_materials(ob, n=3):
    me = ob.data
    me.materials.clear()
    for k in range(n):
        m = bpy.data.materials.get(f'SK_Part{k}') or bpy.data.materials.new(f'SK_Part{k}')
        me.materials.append(m)


def split_parts(ob, names):
    """Nach Material-Kennung in Objekte trennen (leere entfallen). Gibt {name: objekt} zurück."""
    me = ob.data
    nf = len(me.polygons)
    mi = np.empty(nf, dtype=np.int32); me.polygons.foreach_get('material_index', mi)
    out = {}
    for k, nm in enumerate(names):
        if not (mi == k).any():
            continue
        cp = ob.copy(); cp.data = me.copy(); cp.name = nm
        scene().collection.objects.link(cp)
        bm = bmesh.new(); bm.from_mesh(cp.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != k], context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(cp.data); bm.free(); cp.data.update()
        out[nm] = cp
    return out


def run_weapon(name, keep=False):
    """Waffe ausrichten: Griffmitte im Ursprung, Klinge/Kopf nach +Z (Blender) = +Y im Spiel. Mit Scheide: das zweite Teil wird so an die
    Klinge gelegt, dass eine gesteckte Waffe genau auf dem Ursprung der Scheide sitzt; Griff, Klinge und Scheide sind getrennte Netze mit
    gemeinsamer Abwicklung (die Klinge wird in der Scheide ausgeblendet – kein Durchstoßen)."""
    rec = RECIPES[name]
    t0 = time.time()
    for n in ('P_' + name, 'P_' + name + '_blade', 'P_' + name + '_sheath'):
        remove(n)
    ob = load_plain(os.path.join(WORK, 'raw', f'{name}.glb'), 'P_' + name)
    weld(ob)
    P = coords(ob)
    info = {'name': name, 'kind': 'weapon'}
    sheath_mask = np.zeros(len(P), dtype=bool)
    if rec.get('sheath'):
        root = components(ob)
        n = len(root)
        sx = np.zeros(n); cnt = np.zeros(n)
        np.add.at(sx, root, P[:, 0]); np.add.at(cnt, root, 1)
        cx = sx / np.maximum(cnt, 1)
        ids = np.where(cnt > 0)[0]
        order = ids[np.argsort(cx[ids])]
        gaps = np.diff(cx[order])
        csum = np.cumsum(cnt[order])
        best = None
        for i, gp in enumerate(gaps):
            if 0.12 * csum[-1] < csum[i] < 0.88 * csum[-1] and (best is None or gp > best[0]):
                best = (gp, (cx[order[i]] + cx[order[i + 1]]) / 2)
        thr = best[1]
        sheath_mask = cx[root] > thr     # die Waffe steht links im Bild = kleineres x (das Modell schaut nach −Y)
        if rec.get('sheath') == 'left':
            sheath_mask = ~sheath_mask
        info['split_x'] = round(float(thr), 4)
    W = P[~sheath_mask]
    zmin, zmax = W[:, 2].min(), W[:, 2].max()
    if rec.get('flat'):
        ext = (W.max(0) - W.min(0)).max()
        s = rec['length'] / ext
        c = (W.max(0) + W.min(0)) / 2
        Q = (P - c) * s
    else:
        s = rec['length'] / (zmax - zmin)
        gz = zmin + rec['grip'] * (zmax - zmin)
        band = W[np.abs(W[:, 2] - gz) < 0.03 * (zmax - zmin)]
        if len(band) < 4:
            band = W
        c = np.array([band[:, 0].mean(), band[:, 1].mean(), gz])
        Q = (P - c) * s
        if rec.get('sheath'):
            L = rec['length']
            Sq = Q[sheath_mask]; Wq = Q[~sheath_mask]
            top = Wq[Wq[:, 2] > Wq[:, 2].max() - 0.3 * L]
            stop = Sq[Sq[:, 2] > Sq[:, 2].max() - 0.3 * L]
            d = np.array([top[:, 0].mean() - stop[:, 0].mean(), top[:, 1].mean() - stop[:, 1].mean(), (Wq[:, 2].max() + 0.02) - Sq[:, 2].max()])
            Q[sheath_mask] += d
    set_coords(ob, Q)
    # Teile über Material-Kennungen mitführen (überstehen das Vereinfachen): 0 Griff bzw. ganze Waffe, 1 Klinge, 2 Scheide
    part_materials(ob, 3)
    me = ob.data
    hilt_z = None
    if name in HILT_TOP:
        zlo = Q[~sheath_mask][:, 2].min()
        hilt_z = zlo + HILT_TOP[name] * rec['length']
    for p in me.polygons:
        vs = p.vertices
        if sheath_mask[vs[0]] and sheath_mask[vs[1]] and sheath_mask[vs[2]]:
            p.material_index = 2
        elif hilt_z is not None and (Q[vs[0], 2] + Q[vs[1], 2] + Q[vs[2], 2]) / 3 > hilt_z:
            p.material_index = 1
        else:
            p.material_index = 0
    info['tris_in'] = len(me.polygons)
    if rec.get('sheath') and sheath_mask.any():
        # Waffe (Griff + Klinge) und Scheide getrennt vereinfachen: jede bleibt für sich unter der Obergrenze (< 3 000 Dreiecke je Waffe bzw.
        # Zubehör) – gemeinsam vereinfacht bekam die Scheide zwei Drittel aller Dreiecke und die Klinge wurde kantig
        wp = split_by(ob, ~sheath_mask, 'P_' + name + '_tmpw')
        sh = split_by(ob, sheath_mask, 'P_' + name + '_tmps')
        nw = decimate_to(wp, rec['tris'])
        ns = decimate_to(sh, rec.get('sheath_tris', 1700))
        bpy.data.objects.remove(ob, do_unlink=True)
        for o in bpy.context.view_layer.objects:
            o.select_set(False)
        show(wp, True); show(sh, True)
        wp.select_set(True); sh.select_set(True)
        bpy.context.view_layer.objects.active = wp
        bpy.ops.object.join()
        ob = wp
        ob.name = 'P_' + name
        me = ob.data
        info['tris'] = nw + ns
    else:
        info['tris'] = decimate_to(ob, rec['tris'])
    smooth_normals(ob, 42)
    ob.data.validate(clean_customdata=False)
    old_uv, new_uv = repack_uv(ob)
    info['tex'] = bake_maps(name, ob, old_uv, new_uv, rec)
    out = os.path.join(OUT, name)
    os.makedirs(out, exist_ok=True)
    parts = split_parts(ob, ['weapon', 'blade', 'sheath'])
    info['parts'] = {k: len(v.data.polygons) for k, v in parts.items()}
    Qf = coords(ob)
    info['bbox'] = [Qf.min(0).round(4).tolist(), Qf.max(0).round(4).tolist()]
    if 'blade' in parts:
        Bq = coords(parts['blade'])
        info['blade'] = [float(Bq[:, 2].min()), float(Bq[:, 2].max())]
    export_geo(list(parts.values()), os.path.join(out, f'{name}.glb'))
    with open(os.path.join(out, f'{name}.json'), 'w', encoding='utf8') as f:
        json.dump(info, f, indent=1)
    # Vorschau: die Teile behalten, das Gesamtnetz entfernen
    mat = None
    for k, o in parts.items():
        o.name = 'P_' + name + ('' if k == 'weapon' else '_' + k)
        if mat is None:
            mat = preview(o, name, tint=(1, 1, 1), accent=(0.1, 0.8, 0.5))
        else:
            o.data.materials.clear(); o.data.materials.append(mat)
        if not keep:
            show(o, False)
    bpy.data.objects.remove(ob, do_unlink=True)
    info['sec'] = round(time.time() - t0, 1)
    tx = info['tex']
    return f"{name}: tris {info['tris_in']}->{info['parts']} acc {tx['accent']:.2f} metal {tx['metal']:.2f} fill {tx['fill']:.2f} bbox {info['bbox']} {info['sec']}s"
