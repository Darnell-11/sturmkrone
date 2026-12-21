# 4.9.8c-4: Meshy-Hero-Assets (Laternen, Kanonen, Achterdeck- und Kajüten-Props) für das Spiel normalisieren.
#   blender --background --factory-startup --python tools/blender/build_meshy_props.py [-- name1 name2 …]
# Eingabe: rohe Meshy-GLBs (image-to-3d, meshy-t2.5 Smart Topology, 2K-PBR) in SK_MESHY_RAW (Standard qa_tmp/498c4_meshy_sheet/raw),
# Ausgabe: normalisierte GLBs mit PNG-Texturen in SK_MESHY_OUT (Standard qa_tmp/498c4_meshy_sheet/norm); danach
#   node tools/ships/build_props.mjs  (Draco + WebP: _ultra = 2K, _high = 1K → public/assets/ships/props/)
#
# Vertrag mit dem Spiel (entities/ship/shipProps.ts):
#  - echte Maße in Metern, Blickrichtung (Vorderseite) +Z im Spiel (Blender −Y), Montagepunkt im Ursprung:
#    Kanonen: Räder auf y = 0, Rohrachse in Pfortenhöhe (Extras `muzzle` = Mündung, `axisY`); Heck-Laterne: Sockelplatte unten bei 0;
#    Wand-Laterne: Rückplatte bei z = 0 (Laterne ragt nach +Z); Hänge-Laterne: Öse oben bei y = 0, hängt nach unten; Bücherregal/Glocke:
#    Rückseite bei z = 0; Wappen: Rückseite bei z = 0, Mitte im Ursprung; übrige Props: Boden bei y = 0, Mitte in x/z.
#  - Materialien je Rolle `pm_wood` / `pm_iron` / `pm_gold` (alle mit demselben Textursatz: Albedo, Normalkarte, ORM mit R = 1, G = Rauheit,
#    B = Metall); `metallicFactor`/`roughnessFactor` tragen die matte Kalibrierung (Holz 0,68 – 0,85, Eisen 0,80 – 0,90 / 0,42 – 0,58,
#    Gold 0,88 – 0,95 / 0,26 – 0,38 im Mittel über die Fläche), das Spiel setzt sie als Uniform (kein neues Programm);
#  - Laternen: offener Eisenkäfig aus Meshy, dazu dünnes Glas (Knoten `glass`, Material `pm_glass`) und der Flammenpunkt (Extras `flame`);
#    Meshys eigene Kerzen-/Flammenkörper (helle Flächen im Käfig) fallen weg – die Flamme zeichnet das GlowSystem;
#  - Steuerrad: Rad als eigener Knoten `wheel` (Ursprung in der Nabe, dreht um z), Ständer im Wurzelknoten;
#  - COLOR_0 = Umgebungsverdeckung je Ecke (Cycles-Bake), 0,42 … 1.
import bpy, bmesh, os, sys, json, math
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
RAW = os.environ.get('SK_MESHY_RAW') or os.path.join(ROOT, 'qa_tmp', '498c4_meshy_sheet', 'raw')
OUT = os.environ.get('SK_MESHY_OUT') or os.path.join(ROOT, 'qa_tmp', '498c4_meshy_sheet', 'norm')
os.makedirs(os.path.join(OUT, 'tex'), exist_ok=True)

def log(*a): print('[meshy]', *a, flush=True)

# Rolle → (Metall, Ziel-Rauheit im Flächenmittel)
ROLE = {'wood': (0.0, 0.76), 'iron': (0.85, 0.5), 'gold': (0.92, 0.32)}

# size: (Achse, Meter) – Achse 'z' = Höhe, 'x' = Breite, 'axis' = Rohrachse über dem Boden (Kanonen)
# rotz: Drehung um die Hochachse (Grad), damit die Vorderseite nach Blender −Y zeigt; pivot: siehe Kopf
# band: Käfig der Laternen als Anteil der Höhe (unten, oben), aus den Ansichten gemessen
SPEC = {
    'lantern_stern_pedestal':   dict(kind='lantern', rotz=0,   size=('z', 1.25), pivot='bottom', band=(0.52, 0.83), sides=8, metal_only=True),
    'lantern_wall_bracket':     dict(kind='lantern', rotz=0,   size=('z', 0.72), pivot='back',   band=(0.22, 0.68), box=True, metal_only=True),
    'lantern_interior_hanging': dict(kind='lantern', rotz=0,   size=('z', 0.62), pivot='top',    band=(0.08, 0.55), sides=12, metal_only=True),
    'cannon_t1_rusty':          dict(kind='cannon',  rotz=90,  size=('axis', 0.58), pivot='bottom'),
    'cannon_t2_iron':           dict(kind='cannon',  rotz=90,  size=('axis', 0.58), pivot='bottom'),
    'cannon_t3_carronade':      dict(kind='cannon',  rotz=90,  size=('axis', 0.58), pivot='bottom'),
    'cannon_t4_bronze':         dict(kind='cannon',  rotz=90,  size=('axis', 0.58), pivot='bottom', bronze=True),
    'cannon_t5_royal_gold':     dict(kind='cannon',  rotz=90,  size=('axis', 0.58), pivot='bottom', asset='gold'),
    'prop_helm_wheel':          dict(kind='helm',    rotz=0,   size=('z', 1.95), pivot='bottom'),
    'prop_binnacle_compass':    dict(kind='prop',    rotz=0,   size=('z', 1.28), pivot='bottom'),
    'prop_ship_bell':           dict(kind='prop',    rotz=-90, size=('z', 1.05), pivot='back'),
    'prop_captain_chart_table': dict(kind='prop',    rotz=0,   size=('x', 1.55), pivot='bottom'),
    'prop_captain_bookshelf':   dict(kind='prop',    rotz=0,   size=('z', 1.82), pivot='back_bottom'),
    'prop_stern_gold_crest_t5': dict(kind='crest',   rotz=0,   size=('x', 2.3),  pivot='back_center'),
    # 4.9.8c-8: modulare Architektur-Bausteine (InstancedMesh auf allen Klassen). dims = Zielmaße (x, y, z) in Metern (None = proportional),
    # snap = Achsen, deren Enden exakt auf die Halbmaße gezogen werden (fugenlos aneinander), flat = Rückseite (+Y) plan, role = feste Rolle
    'kit_balustrade_ornate':     dict(kind='module', long='x', dims=(1.2, None, 0.95), pivot='bottom', snap='x'),
    'kit_bulwark_knee_carved':   dict(kind='module', dims=(None, None, 0.95), pivot='back_bottom', flat=True),
    'kit_gold_filigree_trim_t5': dict(kind='module', long='x', dims=(1.0, 0.045, None), pivot='back_center', snap='x', flat=True, role='gold', rough=0.26),
    'kit_rope_coil_rigging':     dict(kind='module', dims=(0.8, None, None), pivot='bottom'),
    'kit_deck_grating_ornate':   dict(kind='module', long='x', dims=(1.0, 1.0, 0.08), pivot='bottom', snap='xy'),
    # 4.9.8c-13: Achterdeck-Ausstattung (512-px-WebP, Lage setzt buildShip): Oberlicht 1,9 × 1,15 × 0,95 m, Fernrohr-Standfuß 1,3 m hoch, Fässer mit Truhe 1,35 × 1,0 × 0,95 m
    'kit_skylight_ornate':       dict(kind='module', long='x', dims=(1.9, 1.15, 0.95), pivot='bottom'),
    'kit_spyglass_pedestal':     dict(kind='module', dims=(None, None, 1.3), pivot='bottom'),
    'kit_cargo_barrels_chest':   dict(kind='module', long='x', dims=(1.35, 1.0, 0.95), pivot='bottom'),
}


def clear():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.node_groups):
        for d in list(coll): coll.remove(d)


def img_np(img):
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def meshy_images(ob):
    """Albedo, Metall/Rauheit und Normalkarte aus dem Meshy-Material (Knoten-Verbindungen, nicht Namen)"""
    m = ob.material_slots[0].material
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    def src(sock):
        if not sock.is_linked: return None
        n = sock.links[0].from_node
        while n.type != 'TEX_IMAGE':
            ins = [i for i in n.inputs if i.is_linked]
            if not ins: return None
            n = ins[0].links[0].from_node
        return n.image
    return src(b.inputs['Base Color']), src(b.inputs['Roughness']) or src(b.inputs['Metallic']), src(b.inputs['Normal'])


def load(name):
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW, name + '.glb'))
    obs = [o for o in bpy.data.objects if o.type == 'MESH']
    assert len(obs) == 1, (name, len(obs))
    ob = obs[0]
    # Wurzel-Leerobjekte des Imports auflösen, Lage anwenden
    mw = ob.matrix_world.copy()
    ob.parent = None
    ob.matrix_world = mw
    for o in list(bpy.data.objects):
        if o is not ob: bpy.data.objects.remove(o, do_unlink=True)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.name = name
    return ob


def verts_np(ob):
    a = np.empty(len(ob.data.vertices) * 3, dtype=np.float64)
    ob.data.vertices.foreach_get('co', a)
    return a.reshape(-1, 3)


def transform(ob, M):
    ob.data.transform(M)
    ob.data.update()


def barrel_axis(v):
    """Rohrachse einer Kanone (nach dem Drehen liegt das Rohr längs −Y): mittlere Höhe der Eckpunkte an der Mündung"""
    y0, y1 = v[:, 1].min(), v[:, 1].max()
    m = v[v[:, 1] < y0 + (y1 - y0) * 0.035]
    return float((m[:, 2].min() + m[:, 2].max()) / 2), float(y0), m


def normalize_module(ob, sp):
    """4.9.8c-8: Baustein gerade ausrichten, auf Zielmaße bringen, Enden bündig schneiden, Rückseite plan"""
    v = verts_np(ob); lo, hi = v.min(0), v.max(0)
    if sp.get('long') == 'x' and (hi[1] - lo[1]) > (hi[0] - lo[0]):
        transform(ob, Matrix.Rotation(math.radians(90), 4, 'Z'))
    if sp.get('flat'):
        # die planere Seite (mehr Ecken innerhalb 1 % der Tiefe an der Außenebene) wird die Rückseite +Y
        v = verts_np(ob); lo, hi = v.min(0), v.max(0); d = (hi[1] - lo[1]) * 0.012 + 1e-5
        if (v[:, 1] < lo[1] + d).sum() > (v[:, 1] > hi[1] - d).sum():
            transform(ob, Matrix.Rotation(math.pi, 4, 'Z'))
    v = verts_np(ob); lo, hi = v.min(0), v.max(0); ext = hi - lo
    dims = sp['dims']; ref = next((dims[i] / ext[i] for i in (0, 2, 1) if dims[i]), 1.0)
    k = [dims[i] / ext[i] if dims[i] else ref for i in range(3)]
    transform(ob, Matrix.Diagonal((k[0], k[1], k[2], 1.0)))
    v = verts_np(ob); lo, hi = v.min(0), v.max(0); c = (lo + hi) / 2
    p = sp['pivot']
    t = {'bottom': (-c[0], -c[1], -lo[2]), 'back_bottom': (-c[0], -hi[1], -lo[2]), 'back_center': (-c[0], -hi[1], -c[2])}[p]
    transform(ob, Matrix.Translation(Vector(t)))
    me = ob.data
    v = verts_np(ob); lo, hi = v.min(0), v.max(0)
    eps = 0.012
    for ax in sp.get('snap', ''):
        i = 'xyz'.index(ax); half = (hi[i] - lo[i]) / 2; mid = (hi[i] + lo[i]) / 2
        v[:, i] = np.where(v[:, i] > mid + half - eps, mid + half, v[:, i]); v[:, i] = np.where(v[:, i] < mid - half + eps, mid - half, v[:, i])
    if sp.get('flat'):
        v[:, 1] = np.where(v[:, 1] > hi[1] - eps * 0.5, hi[1], v[:, 1])
    me.vertices.foreach_set('co', v.ravel()); me.update()
    return float(k[0])


def normalize(ob, sp):
    if sp['kind'] == 'module': return normalize_module(ob, sp)
    transform(ob, Matrix.Rotation(math.radians(sp['rotz']), 4, 'Z'))
    v = verts_np(ob)
    lo, hi = v.min(0), v.max(0)
    ax, meters = sp['size']
    if ax == 'axis':
        h, _, _ = barrel_axis(v)
        k = meters / (h - lo[2])
    else:
        i = {'x': 0, 'y': 1, 'z': 2}[ax]
        k = meters / (hi[i] - lo[i])
    transform(ob, Matrix.Scale(k, 4))
    v = verts_np(ob)
    lo, hi = v.min(0), v.max(0)
    c = (lo + hi) / 2
    p = sp['pivot']
    if p == 'bottom':
        t = Vector((-c[0], -c[1], -lo[2]))
    elif p == 'top':
        # Öse: Mitte der obersten Eckpunkte
        top = v[v[:, 2] > hi[2] - (hi[2] - lo[2]) * 0.06]
        t = Vector((-top[:, 0].mean(), -top[:, 1].mean(), -hi[2]))
    elif p == 'back':
        # Rückplatte (Blender +Y = hinten): Höhe der Platte selbst
        back = v[v[:, 1] > hi[1] - 0.025]
        t = Vector((-back[:, 0].mean() if sp.get('kind') == 'prop' else -c[0], -hi[1], -lo[2] if sp.get('kind') == 'prop' else -(back[:, 2].min() + back[:, 2].max()) / 2))
    elif p == 'back_bottom':
        t = Vector((-c[0], -hi[1], -lo[2]))
    elif p == 'back_center':
        t = Vector((-c[0], -hi[1], -c[2]))
    else:
        raise ValueError(p)
    transform(ob, Matrix.Translation(t))
    return k


# ---------------------------------------------------------------- Rollen je Fläche aus den Texturen
def rgb_hsv(c):
    mx, mn = c.max(), c.min()
    s = 0 if mx <= 1e-6 else (mx - mn) / mx
    if mx - mn < 1e-6: h = 0
    elif mx == c[0]: h = ((c[1] - c[2]) / (mx - mn)) % 6
    elif mx == c[1]: h = (c[2] - c[0]) / (mx - mn) + 2
    else: h = (c[0] - c[1]) / (mx - mn) + 4
    return h * 60, s, mx


def loose_parts(me):
    """Lose Teile (über Kanten verbundene Flächen) – Meshy liefert Rohre, Ringe, Bolzen als eigene Teile"""
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    seen = np.zeros(len(bm.faces), dtype=bool); parts = []
    for f in bm.faces:
        if seen[f.index]: continue
        st = [f]; comp = []; seen[f.index] = True
        while st:
            g = st.pop(); comp.append(g.index)
            for e in g.edges:
                for h in e.link_faces:
                    if not seen[h.index]: seen[h.index] = True; st.append(h)
        parts.append(comp)
    bm.free()
    return parts


def classify(ob, sp, alb, mr):
    """Rolle je Fläche: Farbe und Metallwert der Textur an der UV-Mitte, zusammengefasst je losem Teil (Mehrheit nach Fläche);
    Kanonen: Rohr-Teile (eng um die Rohrachse, lang in y) sind immer Metall"""
    me = ob.data
    A = img_np(alb); M = img_np(mr)
    H, W = A.shape[:2]
    uv = me.uv_layers.active.data
    nf = len(me.polygons)
    hue = np.zeros(nf); sat = np.zeros(nf); val = np.zeros(nf); metal = np.zeros(nf); rough = np.zeros(nf); area = np.zeros(nf)
    cen = np.zeros((nf, 3))
    for f in me.polygons:
        u = sum(uv[i].uv[0] for i in f.loop_indices) / f.loop_total
        w = sum(uv[i].uv[1] for i in f.loop_indices) / f.loop_total
        x = min(W - 1, max(0, int(u % 1.0 * W))); y = min(H - 1, max(0, int(w % 1.0 * H)))
        c = A[y, x, :3]                         # Blender-Pixel: Zeile 0 unten, sRGB-Werte
        hue[f.index], sat[f.index], val[f.index] = rgb_hsv(c)
        metal[f.index] = M[y, x, 2]; rough[f.index] = M[y, x, 1]; area[f.index] = f.area; cen[f.index] = f.center[:]
    yellow = (hue >= 20) & (hue <= 62) & (sat > 0.24) & (val > 0.26)
    flame = (val > 0.78) & (sat < 0.3) if sp['kind'] == 'lantern' else np.zeros(nf, dtype=bool)
    axis = None
    if sp['kind'] == 'cannon':
        v = verts_np(ob); axis, ytip, _ = barrel_axis(v); ylen = v[:, 1].max() - v[:, 1].min()
    roles = ['wood'] * nf
    for part in loose_parts(me):
        P = np.array(part)
        ar = area[P]; aw = ar.sum() or 1.0
        yk = (ar * yellow[P]).sum() / aw
        if sp['kind'] in ('lantern', 'crest'):
            r = 'gold' if yk > 0.5 else 'iron'
        elif sp['kind'] == 'cannon':
            pc = cen[P]
            barrel = (np.abs(pc[:, 0]).max() < 0.2 and pc[:, 2].min() > axis - 0.2 and pc[:, 2].max() < axis + 0.2
                      and (pc[:, 1].max() - pc[:, 1].min() > 0.12 * ylen or np.hypot(pc[:, 0], pc[:, 2] - axis).max() < 0.2))
            msat = (ar * sat[P]).sum() / aw; mval = (ar * val[P]).sum() / aw
            if barrel: r = 'gold' if yk > 0.45 else 'iron'
            elif yk > 0.5 and (sp.get('bronze') or 'gold' in sp.get('asset', '')): r = 'gold'
            elif msat < 0.14 and mval < 0.34: r = 'iron'
            else: r = 'wood'
        else:
            mk = (ar * (metal[P] >= 0.5)).sum() / aw
            msat = (ar * sat[P]).sum() / aw; mval = (ar * val[P]).sum() / aw
            r = ('gold' if yk > 0.5 else 'iron') if mk > 0.5 else ('iron' if msat < 0.12 and mval < 0.3 else 'wood')
        if sp.get('role'): r = sp['role']
        for i in part: roles[i] = r
    for i in np.nonzero(flame)[0]: roles[int(i)] = 'flame'
    return roles, rough, area


def build_orm(name, mr):
    M = img_np(mr)
    O = np.empty_like(M)
    O[..., 0] = 1.0; O[..., 1] = M[..., 1]; O[..., 2] = M[..., 2]; O[..., 3] = 1.0
    img = bpy.data.images.new(name + '_orm', M.shape[1], M.shape[0], alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(O.ravel())
    img.filepath_raw = os.path.join(OUT, 'tex', name + '_orm.png'); img.file_format = 'PNG'; img.save()
    return img


def pbr_material(mname, alb, orm, nrm, metal, rough):
    m = bpy.data.materials.new(mname)
    m.use_nodes = True; nt = m.node_tree; N = nt.nodes; Lk = nt.links
    for n in list(N):
        if n.type not in ('OUTPUT_MATERIAL', 'BSDF_PRINCIPLED'): N.remove(n)
    b = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
    ta = N.new('ShaderNodeTexImage'); ta.image = alb
    to = N.new('ShaderNodeTexImage'); to.image = orm
    tn = N.new('ShaderNodeTexImage'); tn.image = nrm
    Lk.new(ta.outputs['Color'], b.inputs['Base Color'])
    sep = N.new('ShaderNodeSeparateColor'); Lk.new(to.outputs['Color'], sep.inputs[0])
    # glTF: Faktor × Textur – über Math-Knoten, damit der Exporter metallicFactor/roughnessFactor schreibt
    mr_ = N.new('ShaderNodeMath'); mr_.operation = 'MULTIPLY'; mr_.inputs[1].default_value = rough
    Lk.new(sep.outputs[1], mr_.inputs[0]); Lk.new(mr_.outputs[0], b.inputs['Roughness'])
    mm = N.new('ShaderNodeMath'); mm.operation = 'MULTIPLY'; mm.inputs[1].default_value = metal
    Lk.new(sep.outputs[2], mm.inputs[0]); Lk.new(mm.outputs[0], b.inputs['Metallic'])
    nm = N.new('ShaderNodeNormalMap'); Lk.new(tn.outputs['Color'], nm.inputs['Color']); Lk.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m


def glass_material():
    m = bpy.data.materials.get('pm_glass') or bpy.data.materials.new('pm_glass')
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (1.0, 0.78, 0.5, 1)
    b.inputs['Roughness'].default_value = 0.08
    b.inputs['Alpha'].default_value = 0.35
    return m


def assign_roles(ob, name, roles, rough, area, alb, orm, nrm, sp):
    me = ob.data
    # Rauheits-Faktor je Rolle: Ziel / Mittel der Textur über die Flächen der Rolle (matte Kalibrierung)
    mats = {}
    for r in ('wood', 'iron', 'gold'):
        sel = np.array([x == r for x in roles])
        if not sel.any(): continue
        mean = float((rough[sel] * area[sel]).sum() / max(1e-9, area[sel].sum()))
        metal, target = ROLE[r]
        if sp.get('rough') and r == sp.get('role'): target = sp['rough']
        k = max(0.35, min(2.5, target / max(0.05, mean)))
        if r == 'gold' and sp.get('bronze'): k = max(0.35, min(2.5, 0.37 / max(0.05, mean)))
        mats[r] = (pbr_material('pm_' + r, alb, orm, nrm, metal, k), mean, k)
    me.materials.clear()
    order = [r for r in ('wood', 'iron', 'gold') if r in mats]
    for r in order: me.materials.append(mats[r][0])
    idx = {r: i for i, r in enumerate(order)}
    for f, r in zip(me.polygons, roles):
        f.material_index = idx.get(r, 0)
    # Flammen-/Kerzenkörper Meshys entfernen
    fl = [i for i, r in enumerate(roles) if r == 'flame']
    if fl:
        bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in fl], context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(me); bm.free()
    cnt = {r: roles.count(r) for r in set(roles)}
    return {r: dict(faces=cnt.get(r, 0), roughMean=round(mats[r][1], 3), roughK=round(mats[r][2], 3), metal=ROLE[r][0]) for r in order}, cnt.get('flame', 0)


# ---------------------------------------------------------------- Laternen: Glas und Flammenpunkt
def lantern_glass(ob, sp):
    v = verts_np(ob)
    lo, hi = v.min(0), v.max(0)
    Hh = hi[2] - lo[2]
    z0 = lo[2] + sp['band'][0] * Hh; z1 = lo[2] + sp['band'][1] * Hh
    band = v[(v[:, 2] > z0) & (v[:, 2] < z1)]
    if sp.get('box'):
        # Wand-Laterne: nur der vordere Teil (vor der Rückplatte)
        band = band[band[:, 1] < hi[1] - (hi[1] - lo[1]) * 0.3]
        x0, x1 = np.percentile(band[:, 0], [6, 94]); y0, y1 = np.percentile(band[:, 1], [6, 94])
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        hx, hy = (x1 - x0) / 2 * 0.86, (y1 - y0) / 2 * 0.86
        bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, cy, (z0 + z1) / 2))
        g = bpy.context.active_object
        g.scale = (hx * 2, hy * 2, (z1 - z0) * 0.9)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        # Boden und Deckel weg (offen nach oben und unten: die Flamme steht im Glas)
        bm = bmesh.new(); bm.from_mesh(g.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if abs(f.normal.z) > 0.9], context='FACES')
        bm.to_mesh(g.data); bm.free()
        r = min(hx, hy)
    else:
        cx, cy = float(np.median(band[:, 0])), float(np.median(band[:, 1]))
        # Glaszylinder (Lampenglas) im Käfig: Halbmesser = 0,6 × weiteste Stelle der Gitterstäbe im mittleren Teil des Käfigs,
        # Höhe 20 – 82 % des Käfigs (bauchige Käfige laufen oben und unten zusammen; ein Drehkörper ragte dort heraus)
        nring = 2; radii = []
        for k in range(9):
            zk = z0 + (z1 - z0) * (0.2 + 0.62 * k / 8)
            sl = v[np.abs(v[:, 2] - zk) < (z1 - z0) * 0.05]
            rr = np.hypot(sl[:, 0] - cx, sl[:, 1] - cy)
            if len(rr): radii.append(float(np.median(rr[rr > rr.max() * 0.55])))
        rg = max(radii) * 0.6
        rings = [(z0 + (z1 - z0) * 0.2, rg), (z0 + (z1 - z0) * 0.82, rg)]
        n = sp['sides']
        bm = bmesh.new(); vs = []
        for zk, rk in rings:
            vs.append([bm.verts.new((cx + rk * math.cos(2 * math.pi * (j + 0.5) / n), cy + rk * math.sin(2 * math.pi * (j + 0.5) / n), zk)) for j in range(n)])
        for k in range(nring - 1):
            for j in range(n):
                bm.faces.new((vs[k][j], vs[k][(j + 1) % n], vs[k + 1][(j + 1) % n], vs[k + 1][j]))
        me = bpy.data.meshes.new('glass'); bm.to_mesh(me); bm.free()
        g = bpy.data.objects.new('glass', me); bpy.context.scene.collection.objects.link(g)
        bpy.ops.object.select_all(action='DESELECT'); g.select_set(True); bpy.context.view_layer.objects.active = g
        r = min(rk for _, rk in rings)
    g.name = 'glass'
    g.data.materials.append(glass_material())
    # UV für den Export (Glas braucht keine Textur, der Exporter will aber eine Spur)
    bpy.context.view_layer.objects.active = g
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(); bpy.ops.object.mode_set(mode='OBJECT')
    flame = Vector((cx, cy, z0 + (z1 - z0) * 0.4))
    return g, flame, r, (z1 - z0)


# ---------------------------------------------------------------- Steuerrad: Rad abtrennen
def split_wheel(ob):
    v = verts_np(ob)
    lo, hi = v.min(0), v.max(0)
    me = ob.data
    # Rad liegt vorn (−Y) als dünne Scheibe vor dem Ständer: Flächen, deren Mitte im vorderen Streifen liegt und hoch genug sitzt
    ys = np.array([f.center.y for f in me.polygons]); zs = np.array([f.center.z for f in me.polygons])
    # Dicke des Rads: Histogramm der y-Lage der oberen Hälfte (über dem Ständerkopf)
    up = zs > lo[2] + (hi[2] - lo[2]) * 0.72
    yfront = np.percentile(ys[up], 50)
    cut = yfront + 0.09
    sel = (ys < cut) & (zs > lo[2] + (hi[2] - lo[2]) * 0.12)
    # Rad-Mitte: Mitte der Rad-Eckpunkte in x und z
    vi = sorted({i for f in np.nonzero(sel)[0] for i in me.polygons[int(f)].vertices})
    pts = v[vi]
    hub = Vector(((pts[:, 0].min() + pts[:, 0].max()) / 2, float(np.median(pts[:, 1])), (pts[:, 2].min() + pts[:, 2].max()) / 2))
    # über den Edit-Modus trennen (Flächen-Auswahl)
    for vv in me.vertices: vv.select = False
    for e in me.edges: e.select = False
    for f in me.polygons: f.select = bool(sel[f.index])
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.context.tool_settings.mesh_select_mode = (False, False, True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
    wheel = [o for o in bpy.context.selected_objects if o is not ob][0]
    wheel.name = 'wheel'
    # Ursprung des Rads in die Nabe
    wheel.data.transform(Matrix.Translation(-hub)); wheel.location = hub
    return wheel, hub


# ---------------------------------------------------------------- Umgebungsverdeckung je Ecke
def bake_setup():
    sc = bpy.context.scene
    try: sc.render.engine = 'CYCLES'
    except TypeError as e: log('Engine', e)
    prefs = bpy.context.preferences.addons['cycles'].preferences
    dev = 'CPU'
    for dt in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = dt; prefs.get_devices()
            if any(d.type == dt for d in prefs.devices):
                for d in prefs.devices: d.use = d.type == dt
                dev = dt; break
        except Exception: pass
    sc.cycles.device = 'GPU' if dev != 'CPU' else 'CPU'
    sc.cycles.samples = 64
    if sc.world is None: sc.world = bpy.data.worlds.new('w')
    sc.render.bake.target = 'VERTEX_COLORS'
    return dev


def bake_ao(objs, dist):
    bpy.context.scene.world.light_settings.distance = dist
    for ob in objs:
        me = ob.data
        for a in list(me.color_attributes): me.color_attributes.remove(a)
        ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        me.color_attributes.active_color = ca
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs: ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    for ob in objs:
        me = ob.data
        a = np.empty(len(me.loops) * 4, dtype=np.float32)
        me.color_attributes['Col'].data.foreach_get('color', a)
        a = a.reshape(-1, 4)
        k = 0.42 + 0.58 * np.clip(a[:, 0], 0, 1) ** 0.8
        a[:, 0] = a[:, 1] = a[:, 2] = k; a[:, 3] = 1
        me.color_attributes['Col'].data.foreach_set('color', a.ravel())


def gl(v):
    """Blender → glTF/three (x, z, −y)"""
    return [round(float(v[0]), 4), round(float(v[2]), 4), round(float(-v[1]), 4)]


def export(name, objs, root):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = root
    props = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    kw = dict(filepath=os.path.join(OUT, name + '.glb'), export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
              export_texcoords=True, export_normals=True, export_tangents=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
              export_active_vertex_color_when_no_material=True, export_materials='EXPORT', export_image_format='AUTO',
              export_cameras=False, export_lights=False, export_extras=True, export_draco_mesh_compression_enable=False,
              export_animations=False, export_skins=False, export_morph=False, export_attributes=False)
    bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in props})


def build(name, dev):
    sp = SPEC[name]
    clear()
    ob = load(name)
    alb, mr, nrm = meshy_images(ob)
    assert alb and mr and nrm, name
    tris0 = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    k = normalize(ob, sp)
    roles, rough, area = classify(ob, sp, alb, mr)
    orm = build_orm(name, mr)
    alb.colorspace_settings.name = 'sRGB'; nrm.colorspace_settings.name = 'Non-Color'
    for img, suf in ((alb, 'albedo'), (nrm, 'normal')):
        img.filepath_raw = os.path.join(OUT, 'tex', f'{name}_{suf}.png'); img.file_format = 'PNG'; img.save()
    stats, flames = assign_roles(ob, name, roles, rough, area, alb, orm, nrm, sp)
    objs = [ob]
    extras = {'asset': name, 'kind': sp['kind']}
    if sp['kind'] == 'lantern':
        g, flame, r, gh = lantern_glass(ob, sp)
        objs.append(g)
        extras.update(flame=gl(flame), glassR=round(r, 4), glassH=round(gh, 4))
    if sp['kind'] == 'cannon':
        v = verts_np(ob)
        h, ytip, _ = barrel_axis(v)
        extras.update(muzzle=gl((0, ytip, h)), axisY=round(h, 4), length=round(float(v[:, 1].max() - v[:, 1].min()), 4))
    if sp['kind'] == 'helm':
        wheel, hub = split_wheel(ob)
        objs.append(wheel)
        extras.update(hub=gl(hub))
    v = np.concatenate([verts_np(o) + np.array(o.location) for o in objs])
    lo, hi = v.min(0), v.max(0)
    extras['bbox'] = [gl(lo), gl(hi)]
    for kk, vv in extras.items(): ob[kk] = vv
    size = float(max(hi - lo))
    bake_ao([o for o in objs if o.name != 'glass'], max(0.08, size * 0.18))
    # Glas ohne AO: weiße Eckfarbe
    for o in objs:
        if o.name == 'glass':
            ca = o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
            a = np.ones(len(o.data.loops) * 4, dtype=np.float32); ca.data.foreach_set('color', a); o.data.color_attributes.active_color = ca
    export(name, objs, ob)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)
    rep = dict(name=name, trisRaw=tris0, tris=tris, scale=round(k, 4), size=[round(float(x), 3) for x in (hi - lo)], roles=stats, flameFaces=flames, extras=extras)
    log(json.dumps(rep))
    return rep


args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
names = args or list(SPEC)
dev = bake_setup()
log('Bake-Gerät', dev)
report = []
for n in names:
    report.append(build(n, dev))
    dev = bake_setup()
with open(os.path.join(OUT, 'report.json'), 'w', encoding='utf-8') as f:
    json.dump(report, f, indent=1)
log('FERTIG', len(report))
