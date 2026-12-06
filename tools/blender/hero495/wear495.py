# Patch 4.9.5 – Kleidung, Frisuren und Hüte für die Meshy-Körper (public/assets/characters/hero495/body_<sex>.glb).
#
#   blender --background --python tools/blender/hero495/wear495.py -- <name> [<name> …]
#
# Ablauf je Teil (Namen in RECIPES495):
#   Körper-Teile: Meshy-Rohmodell (grüne Puppe + Kleidung) per NICP auf den MÄNNLICHEN Körper, Puppe heraus, Innenfutter weg, vereinfachen,
#   aus der Haut schieben, UV neu packen und die ORIGINALEN Meshy-PBR-Karten (Farbe, Relief, Rauheit, Metall) in die neue Abwicklung
#   umrechnen – keine Färbemasken. Danach zieht die männliche Haut als Stützfeld (NICP) das fertige Teil auf den weiblichen Körper
#   (gleiche Topologie und UV = dieselben Karten für beide).
#   Kopf-Teile (Frisuren, Hüte): Ähnlichkeits-ICP der grünen Kopfpuppe direkt auf den Kopf des jeweiligen Körpers; Frisuren bekommen zusätzlich
#   eine Hut-Haar-Fassung (über dem Hutband auf höchstens 4 mm über den Schädel gestaucht).
#   Haut-Gewichte und die 18 Körper-Shape-Keys (gleiche Reihenfolge wie der Körper: EIN Programm für alle Figurenteile) kommen per
#   baryzentrischer Übertragung vom nächsten Körper-Dreieck, über Lage-Gruppen gemittelt (keine Risse an UV-Nähten) und geglättet.
#   Hautabdeckung: Liste der Körper-Eckpunkte, die das Teil sicher verdeckt (Strahl entlang der Hautnormale, zwei Ringe eingerückt).
# Ausgabe: public/assets/characters/hero495/wear/<name>_<sex>.glb (Geometrie, Skin, Morphs; ohne Material) + <name>_<sex>.json (Abdeckung,
# Maße) und die Karten als PNG in qa_tmp/c495/wear/<name>/ (scripts/hero495-wear-tex.mjs macht daraus WebP neben den GLBs).
import bpy, bmesh, sys, os, json, math, time
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

LIB = r'C:/Users/asuns/Downloads/Stormnights/sturmkrone/tools/blender/hero495/lib494'
# die Startdatei des Nutzers bringt Würfel/Kugel mit – nie mit exportieren
for _o in list(bpy.data.objects):
    bpy.data.objects.remove(_o, do_unlink=True)
exec(open(os.path.join(LIB, 'pipeline.py')).read())

HERO = os.path.join(ROOT, 'public', 'assets', 'characters', 'hero495')
DEST = os.path.join(HERO, 'wear')
TMP = os.path.join(ROOT, 'qa_tmp', 'c495', 'wear')


def _hand_tuned_guard(path):
    """Fit-Studio-Schutz: von Hand nachgestellte Live-Dateien nie automatisch überschreiben (hand_tuned.py)."""
    import importlib.util
    here = os.path.join(ROOT, 'tools', 'blender', 'hero495', 'hand_tuned.py')
    spec = importlib.util.spec_from_file_location('hand_tuned', here)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    mod.guard(path)
RAW494 = os.path.join(WORK, 'raw')
RAW495 = os.path.join(ROOT, 'qa_tmp', 'c495', 'raw')
KEYS = ['weight', 'thin', 'muscle', 'waist', 'bust', 'hips', 'jaw', 'chin', 'cheek', 'eyeSize', 'eyeTilt', 'browHeight', 'browTilt',
        'noseWidth', 'noseProfile', 'ears', 'lips', 'mouthWidth']
SEXES = ('male', 'female')

R = dict
# off = Abstand zur Haut (m) · tris = Obergrenze Dreiecke · tex = Kantenlänge der Karten · zr = sichtbarer Höhenbereich des Rohmodells (Beine)
# slim = Schlank-Regel für Beinkleider (pipeline.SLIM) · split = Hosen-/Stiefelbeine unterhalb des Schritts trennen
RECIPES495 = {
    # Set 1 · Leinen
    'top_leinenhemd':  R(kind='body', off=0.006, tris=4200, tex=2048, scraps=(30, 2.5e-4)),
    'legs_schaerpe':   R(kind='body', split=True, off=0.004, tris=3000, tex=2048, zr=(0.019, 1.16), slim='pluder'),
    'feet_sandale':    R(kind='body', split=True, legs=True, extra=0.012, sole=-0.004, unfold=False, off=0.002, tris=2000, tex=2048, zr=(0.019, 0.58), new=True, fill=False),
    # Set 2 · Leichte Kette
    'top_kette':       R(kind='body', off=0.007, tris=4400, tex=2048, new=True, scraps=(30, 2.5e-4)),
    'legs_kette':      R(kind='body', split=True, off=0.004, tris=3000, tex=2048, zr=(0.019, 1.16), slim='pants', new=True),
    'feet_kettenstiefel': R(kind='body', split=True, legs=True, unfold=False, off=0.003, tris=2100, tex=2048, zr=(0.019, 0.58), new=True),
    # Set 3 · Leder
    'top_leder':       R(kind='body', off=0.006, tris=4200, tex=2048),
    'legs_leder':      R(kind='body', split=True, off=0.004, tris=3000, tex=2048, zr=(0.019, 1.16), slim='pants', new=True),
    'feet_lederschuh': R(kind='body', split=True, legs=True, unfold=False, off=0.003, tris=2000, tex=2048, zr=(0.019, 0.58), new=True),
    # Extras (Archiv 4.9.4: elfenbeinweiß/rot → umgefärbt, nichts Marine-Artiges)
    'top_gehrock':     R(kind='body', off=0.016, tris=4600, tex=2048, scraps=(30, 2.5e-4), recolor={'white': (0.24, 0.16, 0.11), 'red': (0.42, 0.10, 0.09)}),
    'legs_stoffhose':  R(kind='body', split=True, off=0.004, tris=2800, tex=2048, zr=(0.019, 1.16), slim='pants', recolor={'white': (0.42, 0.37, 0.27)}),
    'legs_beinschienen': R(kind='body', split=True, off=0.004, tris=3000, tex=2048, zr=(0.019, 1.16), slim='greave',
                         recolor={'white': (0.26, 0.23, 0.20), 'red': (0.42, 0.10, 0.09)}),
    'feet_seestiefel': R(kind='body', split=True, legs=True, unfold=False, top=0.56, off=0.004, tris=2400, tex=2048, zr=(0.019, 0.58), slim='boot', new=True),
    'hands_bandagen':  R(kind='body', off=0.003, tris=1200, tex=1024, recolor={'red': (0.50, 0.40, 0.30)}),
    'hands_stulpen':   R(kind='body', off=0.004, tris=1400, tex=1024, recolor={'white': (0.45, 0.30, 0.18), 'red': (0.42, 0.10, 0.09)}),
    # NPC: Waffenmeister Konrad (Archiv-Rohmodell 4.9.4, ganzes Gewand in einem Teil)
    'npc_konrad':      R(kind='body', off=0.006, tris=7000, tex=2048, scraps=(30, 2.5e-4)),
    'hat_dreispitz':   R(kind='head', off=0.003, tris=1900, tex=2048, hat=True, recolor={'white': (0.10, 0.09, 0.09), 'red': (0.45, 0.10, 0.09)}),
    'hat_bandana':     R(kind='head', off=0.002, tris=1600, tex=1024, hat=True, recolor={'white': (0.55, 0.10, 0.08), 'red': (0.30, 0.05, 0.05)}),
    # 4.9.5b Piloten: Krone saß 19 – 35 mm über der Kopfhaut (schwebender Hut) – `seat_hat` setzt sie 1,5 – 2,5 cm tiefer und satt an die Schläfen
    'hat_stroh':       R(kind='head', lift=(0.056, 0.054), off=0.003, tris=2200, tex=2048, hat=True, new=True, seat=dict(gap=0.006, drop=0.015, tilt=4.0)),
}
for _h in ('hair_kurz', 'hair_stachel', 'hair_zopf', 'hair_maehne', 'hair_undercut', 'hair_samurai', 'hair_wellen'):
    RECIPES495[_h] = R(kind='head', mode='hair', off=0.0015, tris=3200, tex=1024, hair=True)
RECIPES495['hair_stachel']['neck_front'] = True
for _k, _v in RECIPES495.items():
    _v.setdefault('mode', 'tint')
    if _k.startswith('legs_'):
        _v.setdefault('deep', 0.15)


def raw_dir(name):
    return RAW495 if RECIPES495[name].get('new') else RAW494


def marks_blender(g):
    """Merkmale des Körpers (three-Raum, Blick −Z) in Blender-Lage (Blick +Y): (x, y, z)_b = (x, −z, y)_three."""
    mk = json.load(open(os.path.join(HERO, f'body_{g}_marks.json')))
    tb = lambda v: np.array([v[0], -v[2], v[1]])
    out = {k: (tb(v) if isinstance(v, list) and len(v) == 3 else v) for k, v in mk.items() if k != 'skull'}
    c = tb(mk['skull']['c']); r3 = mk['skull']['r']            # r im three-Raum: (x, y oben, z)
    out['skull'] = (c, np.array([r3[0], r3[2], r3[1]]))       # Blender-Halbachsen (x, y, z oben)
    return out


# ---------------------------------------------------------------- Grundfigur aus dem Spielkörper
def load_base(gender='male'):
    sc = scene()
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(HERO, f'body_{gender}.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == 'ARMATURE')
    src = next(o for o in new if o.type == 'MESH')
    arm.name = f'SK_Arm_{gender}'
    src.name = f'SK_Src_{gender}'
    cp = src.copy(); cp.data = src.data.copy(); cp.name = f'SK_Body_{gender}_skin'
    sc.collection.objects.link(cp)
    cp.parent = None; cp.matrix_world = src.matrix_world.copy()
    cp.modifiers.clear()
    if cp.data.shape_keys:
        cp.shape_key_clear()
    cp.vertex_groups.clear()
    mk = marks_blender(gender)
    chin_z = mk['chin'][2]
    face = cp.copy(); face.data = cp.data.copy(); face.name = f'SK_Face_{gender}_skin'
    sc.collection.objects.link(face)
    bm = bmesh.new(); bm.from_mesh(face.data); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < chin_z - 0.004], context='VERTS')
    bm.to_mesh(face.data); bm.free()
    hull_under(cp)
    show(src, False)
    return arm, cp, face


def hull_under(ob, reach=0.03):
    """Außenhülle statt Haut: Haut-Flächen, über denen (entlang der Normale, bis `reach`) Unterwäsche liegt, fallen aus der Messfigur. Sonst
    landet Kleidung beim Einpassen zwischen Haut und BH/Boxershorts (nächster Punkt = Haut, „außen“) und die Unterwäsche sticht durch."""
    me = ob.data
    under = [i for i, m in enumerate(me.materials) if m and 'Underwear' in m.name]
    if not under:
        return 0
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); bm.normal_update()
    uf = [f for f in bm.faces if f.material_index in under]
    bvh_u = BVHTree.FromPolygons([v.co.copy() for v in bm.verts], [[v.index for v in f.verts] for f in uf])
    kill = []
    for f in bm.faces:
        if f.material_index in under:
            continue
        n = f.normal
        if bvh_u.ray_cast(f.calc_center_median() + n * 0.0002, n, reach)[0] is not None:
            kill.append(f)
    bmesh.ops.delete(bm, geom=kill, context='FACES_ONLY')
    bm.to_mesh(me); bm.free(); me.update()
    print('HUELLE', ob.name, len(kill))
    return len(kill)


def prepare(gender='male'):
    sc = scene()
    if not bpy.data.objects.get(f'SK_Body_{gender}_skin'):
        load_base(gender)
    bpy.context.view_layer.update()
    b = Base(gender)
    b.sh = abs(b.J['J_Bip_L_UpperArm'].x)
    b.mk = marks_blender(gender)
    _base[gender] = b
    return b


def foot_scale(Q, B, extra, sole):
    """Schuhwerk: Grundriss (x, y) über die Fußlänge statt über die Bildhöhe. Die Sohle des Modells (unterste 6 cm, je Seite 1.–99. Perzentil in y)
    wird so lang wie der Fuß der Grundfigur plus `extra` (Stiefel: Leder vor Zehen und Ferse), die Unterkante liegt bei `sole` (knapp unter
    dem Boden: sonst schaut der Zehenballen unter der Spitze heraus). Rückgabe: neue Lagen, Faktor."""
    zb = Q[:, 2].min()
    lo = Q[:, 2] < zb + 0.06
    cb = B.cb[B.cb[:, 2] < 0.06]
    Lm, Lb = [], []
    for s in (-1.0, 1.0):
        m = lo & (Q[:, 0] * s > 0)
        b = cb[cb[:, 0] * s > 0.004]
        Lm.append(np.percentile(Q[m, 1], 99) - np.percentile(Q[m, 1], 1))
        Lb.append(np.percentile(b[:, 1], 99) - np.percentile(b[:, 1], 1))
    k = float(np.clip((np.mean(Lb) + extra) / np.mean(Lm), 0.8, 1.4))
    cy = np.median(Q[lo, 1])
    out = Q.copy()
    out[:, 0] *= k
    out[:, 1] = cy + (Q[:, 1] - cy) * k
    out[:, 2] = sole + (Q[:, 2] - zb)      # Höhe bleibt (Meshy macht die Füße im Verhältnis zum Bein zu klein, der Schaft stimmt)
    return out, k


def drop_above(ob, z_min):
    """Lose Teile, die ganz über `z_min` liegen (Schnittkanten der Puppenbeine am oberen Bildrand), fallen weg."""
    root = components(ob)
    P = coords(ob)
    kill = np.zeros(len(P), bool)
    for r in np.unique(root):
        m = root == r
        if P[m, 2].min() > z_min:
            kill |= m
    if kill.any():
        bm = bmesh.new(); bm.from_mesh(ob.data); bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(kill)[0]], context='VERTS')
        bm.to_mesh(ob.data); bm.free(); ob.data.update()
    return int(kill.sum())


def leg_align(Q, B, z0, z1, step=0.02, win=0.03):
    """Schuhwerk: die Meshy-Puppe steht mit eng geschlossenen Füßen, die Grundfigur breiter – nach der groben Lage stünden die Stiefel zwischen
    den Füßen (NICP holt das nicht auf: nur die Beine sind grün, im Stiefel liegt keine Puppe). Je Bein (Seite der Modellmitte) und Höhenband
    rückt die Mitte des Modells (5.–95. Perzentil in x und in y: Ferse bis Spitze) auf die Mitte desselben Beins der Grundfigur; Verlauf
    über die Höhe geglättet. Rückgabe: neue Lagen und die Verschiebung je Seite und Achse (Mittel, m)."""
    out = Q.copy()
    zs = np.arange(z0, z1 + step, step)
    info = []
    for s in (-1.0, 1.0):
        ms = Q[:, 0] * s > 0
        bs = B.cb[(B.cb[:, 0] * s > 0.004) & (np.abs(B.cb[:, 0]) < 0.3) & (B.cb[:, 2] < z1 + 0.05)]
        for ax in (0, 1):
            d = np.full(len(zs), np.nan)
            for i, z in enumerate(zs):
                mq = ms & (np.abs(Q[:, 2] - z) < win)
                mb = np.abs(bs[:, 2] - z) < win
                if mq.sum() < 12 or mb.sum() < 12:
                    continue
                cq = (np.percentile(Q[mq, ax], 5) + np.percentile(Q[mq, ax], 95)) / 2
                cb = (np.percentile(bs[mb, ax], 5) + np.percentile(bs[mb, ax], 95)) / 2
                d[i] = cb - cq
            ok = ~np.isnan(d)
            if not ok.any():
                info.append(0.0); continue
            d = np.interp(zs, zs[ok], d[ok])
            d = np.convolve(np.pad(d, 2, mode='edge'), np.ones(5) / 5, mode='valid')
            out[ms, ax] += np.interp(Q[ms, 2], zs, d)
            info.append(round(float(d.mean()), 4))
    return out, info


_arm_remap0 = arm_remap


def arm_remap(Q, G, B, sh=None):
    return _arm_remap0(Q, G, B, sh=getattr(B, 'sh', 0.147) if sh is None else sh)


# ---------------------------------------------------------------- Karten: Original-PBR in die neue Abwicklung
def degreen(col, cov, metal):
    """Reste der grünen Meshy-Puppe aus der Farbkarte: grüne Bildpunkte aus der Nachbarschaft neu füllen."""
    r, g, b = col[..., 0], col[..., 1], col[..., 2]
    gm = cov & (g > r * 1.2) & (g > b * 1.1) & (g - np.minimum(r, b) > 0.08)
    if not gm.any():
        return col, 0
    out, ok = dilate(col, cov & ~gm, iters=12)
    rest = gm & ~ok
    if rest.any():
        out[rest] = col[cov & ~gm].mean(0)
    return out, int(gm.sum())


def recolor(col, cov, metal, spec):
    """Archiv-Teile aus 4.9.4 (elfenbeinweiß + rot, wirkte wie Marine-Uniform) umfärben: Klassen 'white' (hell, ungesättigt, kein Metall) und
    'red' bekommen eine Zielfarbe (sRGB); die Helligkeits-Struktur (Falten, Nähte, Abrieb) bleibt als Verhältnis zur Klassen-Mitte erhalten."""
    lum = col @ np.array([0.2126, 0.7152, 0.0722])
    mx = col.max(-1); mn = col.min(-1)
    sat = (mx - mn) / np.maximum(mx, 1e-4)
    r, g, b = col[..., 0], col[..., 1], col[..., 2]
    cls = {'white': cov & (sat < 0.2) & (lum > 0.3) & (metal < 0.5),
           'red': cov & (r > 0.3) & (r > g * 2.0) & (r > b * 2.0)}
    out = col.copy(); n = {}
    for k, tgt in spec.items():
        m = cls[k]
        if not m.any():
            continue
        ratio = np.clip(lum[m] / max(float(np.median(lum[m])), 1e-3), 0.55, 1.35)
        out[m] = np.array(tgt)[None, :] * ratio[:, None]
        n[k] = int(m.sum())
    return out, n


def bake495(name, ob, old_uv, new_uv, rec):
    raw = os.path.join(raw_dir(name), f'{name}_textures')
    size = rec['tex']
    src_n = 4096 if size >= 2048 else 2048
    b = load_map(os.path.join(raw, 'base_color.png'), src_n)
    nm = load_map(os.path.join(raw, 'normal.png'), src_n)
    r = load_map(os.path.join(raw, 'roughness.png'), src_n)
    m = load_map(os.path.join(raw, 'metallic.png'), src_n)
    src = np.dstack([b[..., :3], nm[..., :3], r[..., :1], m[..., :1]])
    del b, nm, r, m
    dst, cov, tri = resample(ob, old_uv, new_uv, src, size, skip=fill_mask(ob))
    del src, tri
    dst, filled = dilate(dst, cov, iters=24)
    if (~filled).any():
        dst[~filled] = dst[filled].mean(0)
    col = dst[..., 0:3]; nrm = dst[..., 3:6]; rough = dst[..., 6]; metal = dst[..., 7]
    stats = {'cov': round(float(cov.mean()), 3)}
    col, stats['degreen'] = degreen(col, cov, metal)
    if rec.get('recolor'):
        col, stats['recolor'] = recolor(col, cov, metal, rec['recolor'])
    if rec.get('hair'):
        # färbbares Haar: Helligkeit (Strähnen, Glanz, Schatten) als Grau um 0,5 – die Farbe setzt das Spiel; nie reines Weiß
        lum = col @ np.array([0.2126, 0.7152, 0.0722])
        mean = float(lum[cov].mean()) if cov.any() else 0.5
        g = np.clip(lum * (0.5 / max(mean, 1e-3)), 0.03, 0.92)
        col = np.repeat(g[..., None], 3, axis=2)
        rough = np.clip(rough, 0.35, 0.75)
        metal = np.zeros_like(metal)
        stats['hair_mean'] = round(mean, 3)
    else:
        # gegen Plastik-Glanz: Stoff/Leder nicht glatter als 0,5, Metall 0,22 – 0,6
        met = metal > 0.5
        rough = np.where(met, np.clip(rough, 0.22, 0.6), np.clip(rough, 0.5, 1.0))
    orm = np.dstack([np.ones_like(rough), rough, metal])
    out = os.path.join(TMP, name)
    os.makedirs(out, exist_ok=True)
    a1 = np.ones(col.shape[:2] + (1,), np.float32)
    save_map(np.dstack([col, a1]), os.path.join(out, f'{name}_col.png'))
    save_map(np.dstack([nrm, a1]), os.path.join(out, f'{name}_nrm.png'))
    save_map(np.dstack([orm, a1]), os.path.join(out, f'{name}_orm.png'))
    stats['metal'] = round(float((metal[cov] > 0.5).mean()) if cov.any() else 0, 3)
    return stats


# ---------------------------------------------------------------- Einpassen (Mann) bzw. Kopf je Geschlecht
def run_body495(name, rec):
    B = base('male')
    ob = load_raw(os.path.join(raw_dir(name), f'{name}.glb'), 'P_' + name)
    weld(ob)
    P = coords(ob)
    g = vertex_green(ob); G = g > 0.6
    Q, s = coarse_align(P, G, B, zrange=rec.get('zr'))
    if 'zr' not in rec:
        Q = arm_remap(Q, G, B)
    legs = None
    if rec.get('legs'):
        Q, fk = foot_scale(Q, B, rec.get('extra', 0.03), rec.get('sole', -0.008))
        side = Q[:, 0] > 0
        Q, legs = leg_align(Q, B, Q[:, 2].min(), Q[:, 2].max())
        legs.append(round(fk, 3))
    log = []
    Q = nicp(Q, G, B, iters=7, log=log)
    set_coords(ob, Q)
    if legs is not None:
        # Meshy verschweißt die Stulpen, wo sie sich an der geschlossenen Puppe berühren: nach dem Auseinanderrücken wären das Stege zwischen
        # den Beinen – Flächen mit Ecken auf beiden Seiten fallen weg
        bm = bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table()
        cross = [f for f in bm.faces if len({bool(side[v.index]) for v in f.verts}) > 1]
        bmesh.ops.delete(bm, geom=cross, context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(ob.data); bm.free(); ob.data.update()
        legs.append(len(cross))
        g = vertex_green(ob)
    err = green_error(Q, G, B)
    info = {'name': name, 'kind': 'body', 'scale': round(s, 4), 'green': int(G.sum()), 'fit_mm': [round(e * 1000, 1) for e in err]}
    if legs is not None:
        info['legs'] = legs
    strip_mannequin(ob, g, 0.45, grow=0)
    weld(ob)
    drop_small(ob, 50)
    if rec.get('legs'):
        info['above'] = drop_above(ob, rec.get('top', 0.45))
    k, n = drop_lining(ob, B)
    info['lining'] = [k, n]
    weld(ob)
    drop_small(ob, 24)
    info['sym'] = symmetry_clamp(ob, B)
    if rec.get('slim'):
        info['slim'] = slim_legs(ob, B, rec['slim'])
    # Beinkleider: NICP hat nur Bund und Füße als Anker, die Rückseite der Oberschenkel kann tiefer als 5 cm im kräftigeren Körper stecken
    push_outside(ob, B, rec['off'], max_push=rec.get('deep', 0.05))
    return ob, info


def run_head495(name, rec, gender):
    B = base(gender)
    ob = load_raw(os.path.join(raw_dir(name), f'{name}.glb'), f'P_{name}_{gender}')
    weld(ob)
    P = coords(ob)
    g = vertex_green(ob); G = g > 0.6
    Q, s = coarse_align(P, G, B, head_only=True)
    Q = similarity_icp(Q, G, B)
    set_coords(ob, Q)
    err = green_error(Q, G, B)
    info = {'name': name, 'kind': 'head', 'sex': gender, 'scale': round(s, 4), 'green': int(G.sum()), 'fit_mm': [round(e * 1000, 1) for e in err]}
    strip_mannequin(ob, g, 0.45, grow=0)
    weld(ob)
    drop_small(ob, 30)
    if rec.get('hair'):
        info['blobs'] = drop_face_blobs(ob, B)
        # 4.9.5b: kein Zickzack-Schnitt mehr vor dem Gesicht – lose Teile weg, Pony weich über die Brauen gehoben
        info['face_clear'] = clear_face(ob, B, soft=True)
        info['bangs'] = lift_bangs(ob, B)
    if rec.get('neck_front'):
        info['neck_front'] = soft_nape(ob, B)
    if rec.get('hair'):
        info['hug'] = hug_hairline(ob, B)
    if rec.get('lift'):
        # Hut sitzt nach dem ICP zu tief (Krempe vor den Augen): starr anheben
        set_coords(ob, coords(ob) + np.array([0.0, 0.0, rec['lift'][0]]))
    if rec.get('seat'):
        info['seat'] = seat_hat(ob, B, **rec['seat'])
    push_outside(ob, B, rec['off'])
    return ob, info


def crown_gaps(P, B, sectors=((-45, 45), (-120, -45), (45, 120), (120, 240))):
    """Abstand Unterkante der Hutkrone ↔ Kopfhaut je Richtung (mm-genau über B.signed): Rückgabe Liste [min-Abstand] je Sektor (0° = vorn)."""
    C, Rr = B.mk['skull']
    rel = P - C
    rh = np.hypot(rel[:, 0], rel[:, 1])
    az = np.degrees(np.arctan2(rel[:, 0], rel[:, 1]))
    crown = rh < max(Rr[0], Rr[1]) + 0.02
    out = []
    for a0, a1 in sectors:
        a = (az - a0) % 360
        sel = crown & (a <= (a1 - a0))
        if not sel.any():
            out.append(None); continue
        zc = P[sel, 2].min()
        ring = np.where(sel & (P[:, 2] < zc + 0.01))[0][:300]
        ds = [B.signed(Vector(P[i]))[0] for i in ring]
        ds = [d for d in ds if d is not None and abs(d) < 1.0]
        out.append(float(min(ds)) if ds else None)
    return out


def seat_hat(ob, B, gap=0.006, drop=0.02, tilt=0.0, rounds=5, max_shift=0.03, bins=24, fade=0.045):
    """4.9.5b Piloten: Strohhut satt auf Stirn und Schläfen. Die Krone stand nach dem starren Anheben 19 – 35 mm über der Kopfhaut (ein Haarberg
    unter der Krempe). Absenken allein hilft an Stirn und Schläfen kaum (die Haut steht dort senkrecht, der Spalt ist waagrecht): die Krone war
    zu weit. Darum: `drop` tiefer, dann je Richtung (24 Sektoren, ringsum geglättet) die unteren 3 cm der Krone waagrecht an die Kopfhaut
    führen, bis überall `gap` Luft bleibt (Platz für das gestauchte Hut-Haar). Die Krempe macht die Verschiebung innen mit und läuft nach
    `fade` außen auf null aus (die Krempe behält ihre Größe); die Kuppel oben folgt mit (rh / Kronenradius)²."""
    C, Rr = B.mk['skull']
    P = coords(ob)
    g0 = crown_gaps(P, B)
    P = P - np.array([0.0, 0.0, drop])
    if tilt:
        # nach hinten geneigt (vorn hoch, hinten tief): die Krempe bleibt über den Brauen, der Hut sitzt hinten und seitlich tiefer
        t = math.radians(tilt)
        zp = float(np.median(P[:, 2]))
        y0, z0 = P[:, 1] - C[1], P[:, 2] - zp
        P[:, 1] = C[1] + y0 * math.cos(t) - z0 * math.sin(t)
        P[:, 2] = zp + y0 * math.sin(t) + z0 * math.cos(t)
    rel = P - C
    rh = np.hypot(rel[:, 0], rel[:, 1])
    az = np.arctan2(rel[:, 0], rel[:, 1])
    ux, uy = rel[:, 0] / np.maximum(rh, 1e-6), rel[:, 1] / np.maximum(rh, 1e-6)
    crown = rh < max(Rr[0], Rr[1]) + 0.02
    zc = float(P[crown, 2].min())
    band = crown & (P[:, 2] < zc + 0.03)
    cen = -np.pi + (np.arange(bins) + 0.5) * 2 * np.pi / bins
    bi = np.clip(((az + np.pi) / (2 * np.pi) * bins).astype(int), 0, bins - 1)
    rc = np.array([np.median(rh[band & (bi == b)]) if (band & (bi == b)).any() else np.median(rh[band]) for b in range(bins)])

    def circ(x):
        for _ in range(2):
            x = 0.25 * np.roll(x, 1) + 0.5 * x + 0.25 * np.roll(x, -1)
        return x

    def at(v, a):
        return np.interp(a, np.concatenate([cen - 2 * np.pi, cen, cen + 2 * np.pi]), np.concatenate([v, v, v]))
    rcs = circ(rc)
    total = np.zeros(bins)
    hist = []
    for r in range(rounds):
        s = np.zeros(bins)
        for b in range(bins):
            ids = np.where(band & (bi == b))[0]
            ids = ids[::max(1, len(ids) // 60)]
            ds = [B.signed(Vector(P[i]))[0] for i in ids]
            ds = [d for d in ds if abs(d) < 1.0]
            s[b] = (min(ds) - gap) if ds else 0.0
        hist.append(round(float(np.abs(s).max()) * 1000, 1))
        s = np.clip(circ(s) * 0.85, -max_shift - total, max_shift - total)
        total += s
        sv, rcv = at(s, az), at(rcs, az)
        w = np.clip((rcv + fade - rh) / fade, 0, 1) * np.clip(rh / np.maximum(rcv, 1e-6), 0, 1) ** 2
        rh = np.maximum(rh - sv * w, 0.0)
        P[:, 0] = C[0] + ux * rh
        P[:, 1] = C[1] + uy * rh
    set_coords(ob, P)
    g2 = crown_gaps(P, B)
    return {'drop_mm': round(drop * 1000, 1), 'tilt_deg': tilt, 'shift_mm_min_max': [round(float(total.min()) * 1000, 1), round(float(total.max()) * 1000, 1)],
            'rest_mm': hist, 'gap_before_mm': [None if x is None else round(x * 1000, 1) for x in g0],
            'gap_after_mm': [None if x is None else round(x * 1000, 1) for x in g2]}


def clear_neck_front(ob, B):
    """Kurze Frisuren: nichts unter Mundhöhe (Meshy-Tuchreste an Kiefer, Hals und Nacken, z. B. hair_stachel)."""
    mk = B.mk
    zc = mk['mouth'][2] - 0.01
    me = ob.data
    nf = len(me.polygons)
    ctr = np.empty(nf * 3); me.polygons.foreach_get('center', ctr); ctr = ctr.reshape(nf, 3)
    kill = ctr[:, 2] < zc                     # ringsum: auch die Lappen seitlich am Hals und im Nacken
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.where(kill)[0]], context='FACES')
    bm.to_mesh(me); bm.free(); me.update()
    drop_small(ob, 30)
    return int(kill.sum())


def soft_nape(ob, B):
    """4.9.5b – kurze Frisuren ohne Halsring: Meshy-Tuchreste tief am Hals (mehr als 3,5 cm unter Mundhöhe) fallen weg, alles dazwischen wird
    weich über die Linie gehoben (exponentiell gestaucht wie der Pony) statt ringsum waagrecht abgeschnitten; `hug_hairline` legt den Rand danach
    an den Nacken."""
    # 4.9.5b (2): der sichtbare Halsring entstand aus Meshy-Resten IM Hals (bis 4 cm unter der Haut, Analyse qa_tmp/b5b_stachel_an.py):
    # `push_outside` schob sie nach außen, das Stauchen legte sie flach – eine waagrechte Scheibe um den Hals. Jetzt: was unterhalb von
    # 2 cm über der Mundhöhe mehr als 8 mm in der Haut steckt, ist kein Haar und fällt weg; nichts wird mehr flach gestaucht. Der Rand am
    # Nacken legt sich danach über `hug_hairline` an die Haut.
    mk = B.mk
    zc = mk['mouth'][2] - 0.01
    me = ob.data
    nf = len(me.polygons)
    ctr = np.empty(nf * 3); me.polygons.foreach_get('center', ctr); ctr = ctr.reshape(nf, 3)
    kill = ctr[:, 2] < zc - 0.035
    inner = 0
    for i in np.where((ctr[:, 2] < zc + 0.02) & ~kill)[0]:
        sd, loc, nor = B.signed(Vector(ctr[i]))
        if loc is not None and sd < -0.008:
            kill[i] = True
            inner += 1
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.where(kill)[0]], context='FACES')
    bm.to_mesh(me); bm.free(); me.update()
    drop_small(ob, 30)
    return [int(kill.sum()), inner]


def lift_bangs(ob, B, K=0.008):
    """4.9.5b – Pony und Strähnen vor den Augen weich über die Brauen heben statt abschneiden. Haaransatz-Linie L(x): über den Augen 6 mm über
    der Braue, zu den Schläfen hin tiefer (bis 4,4 cm unter die Braue). Was darunter hängt und vor den Augenhöhlen liegt, wird exponentiell
    gestaucht (z' = L − K·(1 − e^(−d/K))): die Spitzen behalten Form und Reihenfolge, nichts wird gelöscht, keine Zickzack-Kante."""
    mk = B.mk
    eye_y = (mk['eyeL'][1] + mk['eyeR'][1]) / 2
    brow = mk['brow']
    P = coords(ob)
    ax = np.abs(P[:, 0])
    side = np.clip((ax - 0.045) / 0.03, 0, 1); side = side * side * (3 - 2 * side)
    L = brow + 0.006 - 0.02 * side
    front = np.clip((P[:, 1] - (eye_y - 0.06)) / 0.035, 0, 1); front = front * front * (3 - 2 * front)
    # 4.9.5b (2): nur vor den Augen anheben – Seitensträhnen neben Wange und Schläfe hängen frei (gestaucht wurden sie zu flachen Zacken)
    wx = np.clip((0.078 - ax) / 0.02, 0, 1); wx = wx * wx * (3 - 2 * wx)
    d = np.maximum(L - P[:, 2], 0)
    zt = L - K * (1 - np.exp(-d / K))
    dz = np.where(d > 0, (zt - P[:, 2]) * front * wx, 0.0)
    disp = np.zeros_like(P); disp[:, 2] = dz
    disp = group_smooth(ob, disp, 2, 0.4)
    set_coords(ob, P + disp)
    return int((np.abs(dz) > 1e-4).sum())


def hug_hairline(ob, B, gap=0.004, band=0.045, k=0.75):
    """4.9.5b – kein schwebender Abstand an Stirn, Schläfen und Nacken: im Band über dem Haaransatz (vorn über der Braue, hinten über der
    Mundhöhe) wird der Abstand zur Haut über `gap` um bis zu 75 % verkürzt – am Rand am stärksten, nach oben auslaufend. Das Haar wird am Rand
    dünner (wie echtes Haar am Ansatz), die Form darüber bleibt."""
    mk = B.mk
    brow = mk['brow']
    zn = mk['mouth'][2] - 0.01
    C, Rr = mk['skull']
    P = coords(ob)
    disp = np.zeros_like(P)
    n = 0
    for i, p in enumerate(P):
        frontish = p[1] > C[1] - 0.03
        z0 = brow - 0.05 if frontish else zn
        if p[2] > z0 + band + 0.02 or p[2] < z0 - 0.06:
            continue
        sd, loc, nor = B.signed(Vector(p))
        if loc is None or sd <= gap or sd > 0.04:
            continue
        w = 1.0 - min(max((p[2] - z0) / band, 0.0), 1.0)
        pull = (sd - gap) * k * w
        if pull > 1e-4:
            disp[i] = -np.array(nor) * pull
            n += 1
    disp = group_smooth(ob, disp, 3, 0.45)
    set_coords(ob, P + disp)
    return n


def clear_face(ob, B, soft=False):
    """Frisur: Gesicht frei. Nichts vor Augen, Nase und Mund (|x| < 5,5 cm, unter der Braue bis 1,5 cm unter das Kinn, vor den Augenhöhlen)
    und nichts vorn am Hals unter dem Kinn (Meshy-Kragenstücke). Lose Teile, die zu mehr als 35 % in der Zone liegen, fallen ganz weg
    (keine angeschnittenen Strähnen-Reste), sonst nur die Flächen in der Zone. Läuft am Mann vor der Übertragung auf die Frau.
    4.9.5b `soft`: vor dem Gesicht werden keine Flächen mehr geschnitten (das gab die Zickzack-Kante), nur noch lose Teile und der Kragen;
    den Pony hebt danach `lift_bangs`."""
    mk = B.mk
    eye_y = (mk['eyeL'][1] + mk['eyeR'][1]) / 2
    chin = mk['chin']
    P = coords(ob)

    def zone(Q):
        x, y, z = Q[..., 0], Q[..., 1], Q[..., 2]
        face = (np.abs(x) < 0.055) & (z < mk['brow'] - 0.002) & (z > chin[2] - 0.015) & (y > eye_y - 0.028)
        collar = (np.abs(x) < 0.075) & (z < chin[2] + 0.005) & (y > 0.0)
        return face | collar
    inz = zone(P)
    if soft:
        def collar_only(Q):
            x, y, z = Q[..., 0], Q[..., 1], Q[..., 2]
            return (np.abs(x) < 0.075) & (z < chin[2] + 0.005) & (y > 0.0)
    w = weld_map(ob); me = ob.data
    n = int(w.max()) + 1
    parent = np.arange(n)

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]; a = parent[a]
        return a
    ne = len(me.edges)
    ev = np.empty(ne * 2, dtype=np.int32); me.edges.foreach_get('vertices', ev)
    for a, b in ev.reshape(ne, 2):
        ra, rb = find(w[a]), find(w[b])
        if ra != rb:
            parent[rb] = ra
    root = np.array([find(w[i]) for i in range(len(P))])
    kill_v = np.zeros(len(P), bool)
    parts = 0
    for i in np.unique(root):
        m = root == i
        if inz[m].mean() > 0.35:
            kill_v |= m; parts += 1
    nf = len(me.polygons)
    ctr = np.empty(nf * 3); me.polygons.foreach_get('center', ctr); ctr = ctr.reshape(nf, 3)
    kill_f = collar_only(ctr) if soft else zone(ctr)
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
    faces = [bm.faces[i] for i in np.where(kill_f)[0]]
    bmesh.ops.delete(bm, geom=faces, context='FACES_ONLY')
    bm.verts.ensure_lookup_table()
    gone = [v for v in bm.verts if (v.index < len(kill_v) and kill_v[v.index]) or not v.link_faces]
    bmesh.ops.delete(bm, geom=gone, context='VERTS')
    bm.to_mesh(me); bm.free(); me.update()
    drop_small(ob, 30)
    return [parts, int(kill_f.sum())]


def finish495(name, ob, rec, info, B, bake=True):
    weld(ob)
    if rec.get('fill', not rec.get('hair')):
        info['holes'] = list(fill_small_holes(ob))
    info['tris_in'] = len(ob.data.polygons)
    info['tris'] = decimate_to(ob, rec['tris'])
    if rec.get('scraps'):
        info['scraps'] = drop_scraps(ob, *rec['scraps'])
        info['tris'] = len(ob.data.polygons)
    push_outside(ob, B, rec['off'], smooth=1)
    info['face_push'] = push_faces_outside(ob, B, clear=min(rec['off'], 0.0025))
    smooth_normals(ob, None)
    if bake:
        old_uv, new_uv = repack_uv(ob)
        info['tex'] = bake495(name, ob, old_uv, new_uv, rec)
    info['fill_tris'] = settle_fill(ob)
    if rec.get('slim'):
        info['slim_final'] = slim_legs(ob, B, rec['slim'])
    if rec['kind'] == 'body' and rec.get('unfold', True):      # festes Leder (Schuhwerk) nicht entfalten: zerknittert Sohlen und Riemen
        info['unfold'] = unfold(ob)
        push_outside(ob, B, rec['off'], smooth=1)
    if rec.get('split'):
        info['split_legs'] = list(split_legs(ob))
        info['split_legs'].append(smooth_cut(ob))
    info['inside_final'] = inside_count(ob, B, 0.0)[0]
    return info


def support_points(B, n=3600):
    """Gleichmäßige Stichprobe der Haut (eine Probe je Lage-Gruppe, dann jede k-te)."""
    _, gi = np.unique(np.round(B.cb / 1e-5).astype(np.int64), axis=0, return_index=True)
    pts = B.cb[np.sort(gi)]
    step = max(1, len(pts) // n)
    return pts[::step]


def to_female(obm, rec, name):
    """Fertiges Männer-Teil auf den Frauenkörper: männliche Haut als Stützfeld (grün), NICP auf die Frauenhaut nimmt das Teil mit."""
    Bm = base('male'); Bf = base('female')
    obf = obm.copy(); obf.data = obm.data.copy(); obf.name = f'P_{name}_female'
    scene().collection.objects.link(obf)
    P = coords(obf)
    S = support_points(Bm)
    Q = np.vstack([S, P]); G = np.zeros(len(Q), bool); G[:len(S)] = True
    k = (Bf.top_z - Bf.sole_z) / (Bm.top_z - Bm.sole_z)
    Q = Q * k
    Q[:, 2] += Bf.sole_z - Bm.sole_z * k
    Q[:, 1] += (Bf.J['J_Bip_C_Hips'].y - Bm.J['J_Bip_C_Hips'].y * k)
    Q = arm_remap(Q, G, Bf, sh=Bf.sh)
    log = []
    Q = nicp(Q, G, Bf, iters=7, log=log)
    set_coords(obf, Q[len(S):])
    info = {'nicp': [[round(a, 4) for a in l[1:]] for l in log]}
    if rec.get('slim'):
        info['slim'] = slim_legs(obf, Bf, rec['slim'])
    # die Brust der Frau ragt bis 8 cm über die Brust des Mannes: was nach der Übertragung darin steckt, muss heraus (sonst sticht der BH durch)
    deep = max(rec.get('deep', 0.05), 0.10)
    push_outside(obf, Bf, rec['off'], smooth=1, max_push=deep)
    info['face_push'] = push_faces_outside(obf, Bf, clear=min(rec['off'], 0.0025), max_push=deep)
    info['inside_final'] = inside_count(obf, Bf, 0.0)[0]
    return obf, info


# ---------------------------------------------------------------- Haut-Gewichte, Shape Keys, Abdeckung
_bd = {}


def body_data(g):
    if g in _bd:
        return _bd[g]
    src = bpy.data.objects[f'SK_Src_{g}']
    me = src.data
    P = coords(src)
    nV = len(P)
    names = [vg.name for vg in src.vertex_groups]
    W = np.zeros((nV, len(names)), np.float32)
    for v in me.vertices:
        for ge in v.groups:
            W[v.index, ge.group] = ge.weight
    kb = me.shape_keys.key_blocks
    K = np.zeros((len(KEYS), nV, 3), np.float32)
    for i, kn in enumerate(KEYS):
        a = np.empty(nV * 3, np.float64); kb[kn].data.foreach_get('co', a)
        K[i] = a.reshape(nV, 3) - P
    me.calc_loop_triangles()
    nt = len(me.loop_triangles)
    T = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('vertices', T); T = T.reshape(nt, 3)
    bvh = BVHTree.FromPolygons([tuple(p) for p in P], [tuple(t) for t in T])
    N = np.empty(nV * 3, np.float64); me.vertices.foreach_get('normal', N); N = N.reshape(nV, 3)
    _bd[g] = dict(src=src, P=P, N=N, W=W, names=names, K=K, T=T, bvh=bvh)
    return _bd[g]


def bary(p, a, b, c):
    v0 = b - a; v1 = c - a; v2 = p - a
    d00 = v0 @ v0; d01 = v0 @ v1; d11 = v1 @ v1; d20 = v2 @ v0; d21 = v2 @ v1
    den = d00 * d11 - d01 * d01
    if abs(den) < 1e-14:
        return np.array([1.0, 0.0, 0.0])
    v = (d11 * d20 - d01 * d21) / den; w = (d00 * d21 - d01 * d20) / den
    out = np.clip(np.array([1 - v - w, v, w]), 0, 1)
    return out / max(out.sum(), 1e-9)


def edges_of(ob):
    me = ob.data
    ev = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', ev)
    return ev.reshape(-1, 2)


def group_smooth(ob, X, iters, k=0.5, fixed=None):
    """Laplace-Glättung eines Feldes je Eckpunkt über Lage-Gruppen (UV-Naht-Zwillinge bleiben gleich)."""
    w = weld_map(ob)
    nG = int(w.max()) + 1
    E = np.unique(np.sort(w[edges_of(ob)], 1), axis=0); E = E[E[:, 0] != E[:, 1]]
    cnt = np.bincount(w, minlength=nG).astype(float)
    shp = X.shape[1:]
    Xg = np.zeros((nG,) + shp); np.add.at(Xg, w, X); Xg /= np.maximum(cnt, 1).reshape((-1,) + (1,) * len(shp))
    deg = np.zeros(nG); np.add.at(deg, E[:, 0], 1); np.add.at(deg, E[:, 1], 1)
    fx = None
    if fixed is not None:
        fx = np.zeros(nG, bool); np.logical_or.at(fx, w, fixed)
    for _ in range(iters):
        S = np.zeros_like(Xg); np.add.at(S, E[:, 0], Xg[E[:, 1]]); np.add.at(S, E[:, 1], Xg[E[:, 0]])
        M = S / np.maximum(deg, 1).reshape((-1,) + (1,) * len(shp))
        upd = Xg + (M - Xg) * k
        if fx is not None:
            upd[fx] = Xg[fx]
        Xg = np.where((deg > 0).reshape((-1,) + (1,) * len(shp)), upd, Xg)
    return Xg[w]


def coat_skirt(P, Wg, names, g, depth=0.22, hips_share=0.35, half=0.07):
    """Lange Mantelschöße (4.9.5b 3A): unter dem Schritt folgt der Stoff nicht mehr dem nächsten Bein-Dreieck (Knie knickt den Saum, zwischen
    den Beinen reißt er), sondern Hüfte + beiden Oberschenkeln – links/rechts weich über die Körpermitte verteilt. Übergang über `depth`
    unterhalb der Schritthöhe; Unterschenkel- und Fuß-Anteile wandern auf den Oberschenkel derselben Seite."""
    arm = bpy.data.objects[f'SK_Arm_{g}']
    M = arm.matrix_world
    hd = lambda b: np.array(M @ arm.data.bones[b].head_local)
    lL, lR = hd('J_Bip_L_UpperLeg'), hd('J_Bip_R_UpperLeg')
    crotch = float(min(lL[2], lR[2])) - 0.04
    s = np.clip((crotch - P[:, 2]) / depth, 0, 1)
    s = s * s * (3 - 2 * s)
    if not s.any():
        return Wg
    ix = {nm: i for i, nm in enumerate(names)}
    W2 = Wg.copy()
    for side in ('L', 'R'):
        up = ix[f'J_Bip_{side}_UpperLeg']
        for b in (f'J_Bip_{side}_LowerLeg', f'J_Bip_{side}_Foot', f'J_Bip_{side}_ToeBase'):
            if b in ix:
                W2[:, up] += W2[:, ix[b]]; W2[:, ix[b]] = 0
    # Seite aus der Lage zwischen den beiden Hüftgelenken
    ax = lL[:2] - lR[:2]; mid = (lL[:2] + lR[:2]) / 2
    u = ((P[:, :2] - mid) @ ax) / max(float(ax @ ax) ** 0.5, 1e-6)
    sl = np.clip(0.5 + u / (2 * half), 0, 1); sl = sl * sl * (3 - 2 * sl)
    Ws = np.zeros_like(Wg)
    Ws[:, ix['J_Bip_C_Hips']] = hips_share
    Ws[:, ix['J_Bip_L_UpperLeg']] = (1 - hips_share) * sl
    Ws[:, ix['J_Bip_R_UpperLeg']] = (1 - hips_share) * (1 - sl)
    # ganz unten nur noch das Schoß-Muster, oben weich aus den (umverteilten) Körpergewichten
    W2 /= np.maximum(W2.sum(1, keepdims=True), 1e-9)
    return Wg * (1 - s[:, None]) + (W2 * 0.35 + Ws * 0.65) * s[:, None]


def skin_and_keys(ob, g, rec):
    """Gewichte (höchstens 4 Knochen) und 18 Shape Keys vom nächsten Körper-Dreieck."""
    bd = body_data(g)
    P = coords(ob)
    n = len(P)
    nb = len(bd['names'])
    Wg = np.zeros((n, nb), np.float32)
    Kg = np.zeros((len(KEYS), n, 3), np.float32)
    dist = np.zeros(n)
    for i, p in enumerate(P):
        loc, nor, ti, d = bd['bvh'].find_nearest(Vector(p))
        if loc is None:
            continue
        t = bd['T'][ti]
        bw = bary(np.array(loc), bd['P'][t[0]], bd['P'][t[1]], bd['P'][t[2]])
        Wg[i] = bw @ bd['W'][t]
        Kg[:, i] = np.einsum('j,kjc->kc', bw, bd['K'][:, t])
        dist[i] = d
    names = bd['names']
    hi = names.index('J_Bip_C_Head')
    if rec['kind'] == 'head':
        # Frisuren und Hüte: starr am Kopf; lange Strähnen unter dem Kinn gleiten in Hals und oberen Brustkorb über
        arm = bpy.data.objects[f'SK_Arm_{g}']
        hz = (arm.matrix_world @ arm.data.bones['J_Bip_C_Head'].head_local).z
        t_ = np.clip((hz - P[:, 2]) / 0.14, 0, 1)
        Wn = np.zeros_like(Wg)
        Wn[:, hi] = 1 - t_
        ni = names.index('J_Bip_C_Neck'); ui = names.index('J_Bip_C_UpperChest')
        Wn[:, ni] = t_ * 0.5; Wn[:, ui] = t_ * 0.5
        Wg = Wn
    else:
        # weit abstehende Teile (Mantelschöße, Schärpen-Enden): Gewichte stärker glätten, damit nichts einem einzelnen Bein folgt
        Wg = group_smooth(ob, Wg, 3, 0.5)
        far = np.clip((dist - 0.03) / 0.08, 0, 1)
        if far.any():
            Ws = group_smooth(ob, Wg, 12, 0.6)
            Wg = Wg * (1 - far[:, None]) + Ws * far[:, None]
        if rec.get('coat'):
            Wg = coat_skirt(P, Wg, names, g)
    # höchstens 4 Einflüsse, normiert
    idx = np.argsort(-Wg, axis=1)[:, :4]
    top = np.take_along_axis(Wg, idx, 1)
    top = np.maximum(top, 0); top /= np.maximum(top.sum(1, keepdims=True), 1e-9)
    # Shape Keys glätten (Felder sind auf der Haut schon glatt; hier nur Treppen durch Dreiecks-Wechsel)
    Ks = np.stack([group_smooth(ob, Kg[k], 2, 0.5) for k in range(len(KEYS))])
    R = rec.get('keyspread', 0)
    if R:
        # mehrlagige Teile (Hemd unter Leder, Halstuch über Kragen): Lagen, die nah beieinander liegen, bekommen dieselbe Verschiebung – sonst
        # wandern sie an den Enden der Körper-Regler auseinander (Spalt zwischen Halstuch und Ausschnitt, Falten stechen durch die Nachbarlage)
        from mathutils.kdtree import KDTree
        kd = KDTree(n)
        for i, p in enumerate(P):
            kd.insert(Vector(p), i)
        kd.balance()
        Kr = np.empty_like(Ks)
        for i, p in enumerate(P):
            nb = kd.find_range(Vector(p), R)
            jj = np.fromiter((x[1] for x in nb), np.int64, len(nb))
            w = (1.0 - np.fromiter((x[2] for x in nb), np.float64, len(nb)) / R) ** 2 + 1e-4
            Kr[:, i] = np.einsum('j,kjc->kc', w / w.sum(), Ks[:, jj])
        Ks = Kr
    me = ob.data
    ob.vertex_groups.clear()
    vgs = [ob.vertex_groups.new(name=nm) for nm in names]
    for i in range(n):
        for j in range(4):
            if top[i, j] > 1e-4:
                vgs[idx[i, j]].add([i], float(top[i, j]), 'REPLACE')
    if me.shape_keys:
        ob.shape_key_clear()
    ob.shape_key_add(name='Basis', from_mix=False)
    for k, kn in enumerate(KEYS):
        kb = ob.shape_key_add(name=kn, from_mix=False)
        kb.data.foreach_set('co', (P + Ks[k]).astype(np.float64).ravel())
    return {'dist_max': round(float(dist.max()), 3), 'key_max': {kn: round(float(np.linalg.norm(Ks[k], axis=1).max()), 4) for k, kn in enumerate(KEYS) if np.abs(Ks[k]).max() > 1e-5}}


def cover_of(ob, g, reach=0.07, erode=2):
    """Körper-Eckpunkte, die das Teil sicher verdeckt: Strahl entlang der Hautnormale trifft das Teil innerhalb `reach`; danach `erode` Ringe
    eingerückt (Ränder an Ärmeln, Kragen und Säumen bleiben sichtbar). Rückgabe: sortierte Indizes (Reihenfolge der glTF-Eckpunkte)."""
    bd = body_data(g)
    deps = bpy.context.evaluated_depsgraph_get()
    me = ob.data
    me.calc_loop_triangles()
    Pg = coords(ob)
    nt = len(me.loop_triangles)
    T = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('vertices', T); T = T.reshape(nt, 3)
    bvh = BVHTree.FromPolygons([tuple(p) for p in Pg], [tuple(t) for t in T])
    P = bd['P']; N = bd['N']
    hit = np.zeros(len(P), bool)
    # Start 2 cm UNTER der Haut: eng sitzende Teile, die nach dem Anpassen knapp in der Haut stecken (Rückseite der Oberschenkel, Gesäß unter
    # der Unterwäsche), verdecken sie trotzdem – sonst gewinnt die Haut das Tiefen-Duell und die Hose wirkt durchlöchert
    for i in range(len(P)):
        o = Vector(P[i] - N[i] * 0.02)
        loc, nor, ti, d = bvh.ray_cast(o, Vector(N[i]), reach + 0.02)
        if loc is not None:
            hit[i] = True
    # Lage-Gruppen (UV-Naht-Zwillinge gleich), dann einrücken
    _, gi, inv = np.unique(np.round(P / 1e-5).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel(); nG = int(inv.max()) + 1
    hg = np.ones(nG, bool); np.logical_and.at(hg, inv, hit)
    E = np.unique(np.sort(inv[np.vstack([bd['T'][:, [0, 1]], bd['T'][:, [1, 2]], bd['T'][:, [2, 0]]])], 1), axis=0)
    E = E[E[:, 0] != E[:, 1]]
    for _ in range(erode):
        ok = hg.copy()
        bad0 = ~hg[E[:, 0]]; bad1 = ~hg[E[:, 1]]
        ok[E[bad1, 0]] = False; ok[E[bad0, 1]] = False
        hg = ok
    cov = hg[inv]
    return np.nonzero(cov)[0]


# ---------------------------------------------------------------- Hut-Haar
def hat_squeeze(ob, g):
    """Frisur unter einem Hut: über dem Hutband auf höchstens 4 mm über dem Schädel, darunter weich auslaufend (Kopie der Shape Keys bleibt)."""
    mk = base(g).mk
    C, Rr = mk['skull']
    BAND = mk['band']
    P = coords(ob)
    rel = P - C
    q = np.sqrt((rel[:, 0] / Rr[0]) ** 2 + (rel[:, 1] / Rr[1]) ** 2 + (np.maximum(rel[:, 2], 0) / Rr[2]) ** 2)
    w = np.clip((P[:, 2] - (BAND - 0.03)) / 0.025, 0, 1)
    surf = C + rel / np.maximum(q, 1e-6)[:, None]
    d = np.linalg.norm(P - surf, axis=1) * np.where(q >= 1, 1, -1)
    dirn = rel / np.maximum(np.linalg.norm(rel, axis=1), 1e-6)[:, None]
    tgt = surf + dirn * np.minimum(d, 0.004)[:, None]
    disp = (tgt - P) * w[:, None]
    disp = group_smooth(ob, disp, 3, 0.4)
    return P + disp, int((w > 0).sum())


# ---------------------------------------------------------------- Ausgabe
def export_skinned(ob, g, path):
    _hand_tuned_guard(path)
    arm = bpy.data.objects[f'SK_Arm_{g}']
    ob.parent = arm
    ob.matrix_parent_inverse = arm.matrix_world.inverted()
    for md in list(ob.modifiers):
        ob.modifiers.remove(md)
    md = ob.modifiers.new('Armature', 'ARMATURE'); md.object = arm
    for o in list(bpy.context.view_layer.objects):
        if o is not None:
            o.select_set(False)
    show(ob, True); show(arm, True)
    ob.select_set(True); arm.select_set(True)
    bpy.context.view_layer.objects.active = ob
    ob.data.materials.clear()
    for kb in (ob.data.shape_keys.key_blocks if ob.data.shape_keys else []):
        kb.value = 0
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_materials='NONE', export_normals=True,
                              export_texcoords=True, export_yup=True, export_apply=False, export_animations=False, export_skins=True,
                              export_morph=True, export_morph_normal=False, export_try_sparse_sk=True)
    return os.path.getsize(path)


def run_item(name):
    rec = RECIPES495[name]
    t0 = time.time()
    os.makedirs(DEST, exist_ok=True); os.makedirs(os.path.join(TMP, name), exist_ok=True)
    report = {}
    if rec['kind'] == 'body':
        Bm = base('male'); base('female')
        obm, info = run_body495(name, rec)
        info = finish495(name, obm, rec, info, Bm)
        obf, finf = to_female(obm, rec, name)
        info['female'] = finf
        for g, ob in (('male', obm), ('female', obf)):
            info[g] = skin_and_keys(ob, g, rec)
            cov = cover_of(ob, g)
            info[g]['cover'] = int(len(cov))
            info[g]['glb'] = export_skinned(ob, g, os.path.join(DEST, f'{name}_{g}.glb'))
            json.dump({'cover': cov.tolist(), 'tris': len(ob.data.polygons)}, open(os.path.join(DEST, f'{name}_{g}.json'), 'w'))
        report = info
    else:
        # Kopf-Teile: einmal am Mann einpassen; die Frau bekommt dasselbe Netz (gleiche UV = dieselben Karten), je Achse vom Schädel des
        # Mannes auf ihren Schädel skaliert und aus ihrer Haut geschoben
        Bm = base('male'); Bf = base('female')
        obm, info0 = run_head495(name, rec, 'male')
        info0 = finish495(name, obm, rec, info0, Bm)
        obf = obm.copy(); obf.data = obm.data.copy(); obf.name = f'P_{name}_female'
        scene().collection.objects.link(obf)
        (Cm, Rm), (Cf, Rf) = Bm.mk['skull'], Bf.mk['skull']
        set_coords(obf, Cf + (coords(obm) - Cm) * (Rf / Rm))
        if rec.get('lift'):
            lf = rec['lift'][1] - rec['lift'][0] * Rf[2] / Rm[2]
            set_coords(obf, coords(obf) + np.array([0.0, 0.0, lf]))
        if rec.get('seat'):
            info0['seat_female'] = seat_hat(obf, Bf, **rec['seat'])
        push_outside(obf, Bf, rec['off'], smooth=1)
        finf = {'face_push': push_faces_outside(obf, Bf, clear=min(rec['off'], 0.0025)), 'inside_final': inside_count(obf, Bf, 0.0)[0]}
        for g, ob, info in (('male', obm, info0), ('female', obf, finf)):
            info['skin'] = skin_and_keys(ob, g, rec)
            info['glb'] = export_skinned(ob, g, os.path.join(DEST, f'{name}_{g}.glb'))
            meta = {'tris': len(ob.data.polygons)}
            if rec.get('hair'):
                cp = ob.copy(); cp.data = ob.data.copy(); scene().collection.objects.link(cp)
                Ph, nsq = hat_squeeze(cp, g)
                # Basis und alle Keys um dieselbe Verschiebung
                d_ = Ph - coords(cp)
                for kb in cp.data.shape_keys.key_blocks:
                    a = np.empty(len(Ph) * 3); kb.data.foreach_get('co', a)
                    kb.data.foreach_set('co', (a.reshape(-1, 3) + d_).ravel())
                set_coords(cp, Ph)
                info['hat_squeezed'] = nsq
                info['glb_hat'] = export_skinned(cp, g, os.path.join(DEST, f'{name}_hat_{g}.glb'))
            json.dump(meta, open(os.path.join(DEST, f'{name}_{g}.json'), 'w'))
            report[g] = info
    report['sec'] = round(time.time() - t0, 1)
    json.dump(report, open(os.path.join(TMP, name, f'{name}.json'), 'w'), indent=1, default=str)
    return report


if __name__ == '__main__' or True:
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if argv:
        for nm in argv:
            try:
                rep = run_item(nm)
                print('FERTIG', nm, json.dumps({k: v for k, v in rep.items() if k in ('fit_mm', 'tris', 'sec', 'inside_final')}, default=str))
            except Exception as e:
                import traceback
                print('FEHLER', nm, repr(e), traceback.format_exc())
