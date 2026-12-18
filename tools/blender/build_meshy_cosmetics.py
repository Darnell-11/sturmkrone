# 4.9.8c-6: Endgame-Kosmetik aus Meshy normalisieren (Galionsfiguren Basis + Gold, Palast-Props, Effekt-Träger).
#   blender --background --factory-startup --python tools/blender/build_meshy_cosmetics.py [-- name1 name2 …]
# Eingabe: rohe Meshy-GLBs (image-to-3d meshy-t2.5 Smart Topology 2K-PBR, Gold = Retexture auf demselben Netz) in SK_MESHY_RAW
# (Standard qa_tmp/498c6_meshy_sheet/raw), Ausgabe: normalisierte GLBs mit PNG-Texturen in SK_MESHY_OUT (Standard qa_tmp/498c6_meshy_sheet/norm);
# danach  node tools/ships/build_cosmetics.mjs  (Draco + WebP → public/assets/ships/cosmetics/ bzw. public/assets/ships/props/).
#
# Vertrag mit dem Spiel (entities/ship/shipCosmetics.ts, Hilfen aus build_meshy_props.py):
#  - echte Maße in Metern (Galionsfiguren in Fregatten-Größe; die Klasse skaliert über `figureheadSocket`), vorwärts +Z im Spiel (Blender −Y);
#  - Galionsfigur: Ursprung = Mitte der Anschraubfläche (Rückplatte, z = 0, Figur ragt nach +Z), Extras `plate` (Breite, Höhe der Platte),
#    dazu schreibt build_cosmetics.mjs `sockets` (Augen L/R, Rachen bzw. Schwinge) aus tools/ships/cosmetic_sockets.json;
#  - Gold-Fassung: Zweiton – geschwärzte Bronze/Obsidian in den Vertiefungen, gehämmertes Königsgold auf Kanten und Graten
#    (Kanten aus der Cycles-Krümmung `Pointiness`, Vertiefungen aus der Umgebungsverdeckung, beides in die Texturen gebacken),
#    ein Material `pm_gold` (Metall 0,92 als Uniform, Rauheit 0,25 – 0,36 auf dem Gold in der ORM-Karte);
#  - Boden-Props: Boden bei y = 0; Kronleuchter: Öse oben bei y = 0 (Extras `flames` = Kerzenspitzen); Waffenständer: Rückplatte bei z = 0;
#    Kohlenbecken/Trophäenhalter: Boden bei y = 0, Extras `flame` (Glutmitte) bzw. `hub` (Krone);
#  - Rollen pm_wood/pm_iron/pm_gold je Dreieck (Metall und Farbe der Textur an der UV-Mitte), Kalibrierung über die Faktoren (Holz R 0,65 – 0,85,
#    Eisen M 0,85 / R 0,42 – 0,58, Gold M 0,92 / R 0,25 – 0,36);
#  - COLOR_0 = Umgebungsverdeckung je Ecke (Cycles-Bake), 0,42 … 1.
import bpy, bmesh, os, sys, json, math
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
os.environ.setdefault('SK_MESHY_RAW', os.path.join(ROOT, 'qa_tmp', '498c6_meshy_sheet', 'raw'))
os.environ.setdefault('SK_MESHY_OUT', os.path.join(ROOT, 'qa_tmp', '498c6_meshy_sheet', 'norm'))
# Hilfen der Props (4.9.8c-4) ohne deren Hauptlauf übernehmen
_src = open(os.path.join(HERE, 'build_meshy_props.py'), encoding='utf-8').read()
exec(compile(_src[:_src.index('\nargs = sys.argv')], 'build_meshy_props.py', 'exec'))
RAW = os.environ['SK_MESHY_RAW']; OUT = os.environ['SK_MESHY_OUT']

ROLE.update({'wood': (0.0, 0.74), 'iron': (0.86, 0.5), 'gold': (0.92, 0.31)})
FIG_H = 2.4          # Höhe einer Galionsfigur auf der Fregatte (m)
FIG_TRIS = 10400     # Obergrenze je Figur
FIGS = ['storm_lion', 'bone_kraken', 'iron_valkyrie', 'ghost_siren', 'leviathan_skull', 'obsidian_phoenix', 'crowned_reaper']
# Figuren: Höhe = FIG_H × h (breite Figuren etwas kleiner, damit sie nicht über die Bordwand ragen)
FIG_SPEC = {
    'storm_lion': dict(h=1.0), 'bone_kraken': dict(h=1.0), 'iron_valkyrie': dict(h=1.08), 'ghost_siren': dict(h=1.0),
    'leviathan_skull': dict(h=0.92), 'obsidian_phoenix': dict(h=0.95), 'crowned_reaper': dict(h=1.0),
}
PROP_SPEC = {
    'prop_palace_war_table':         dict(kind='prop',       rotz=0, size=('x', 2.2),  pivot='bottom'),
    'prop_captain_throne_chair':     dict(kind='prop',       rotz=0, size=('z', 1.62), pivot='bottom'),
    'prop_palace_chandelier':        dict(kind='chandelier', rotz=0, size=('x', 1.15), pivot='top'),
    'prop_weapon_rack_trophy':       dict(kind='prop',       rotz=0, size=('z', 1.5),  pivot='back_center'),
    'prop_standing_globe_astrolabe': dict(kind='prop',       rotz=0, size=('z', 1.38), pivot='bottom', colorMetal='gold'),
    'prop_bow_brazier':              dict(kind='brazier',    rotz=0, size=('z', 1.05), pivot='bottom', colorMetal='iron+gold'),
    'prop_stern_brazier_ornate':     dict(kind='brazier',    rotz=0, size=('z', 0.92), pivot='bottom', colorMetal='iron+gold'),
    'prop_deck_trophy_banner_stand': dict(kind='trophy',     rotz=0, size=('z', 2.05), pivot='bottom', colorMetal='iron+gold'),
}


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def decimate(ob, limit):
    t = tri_count(ob)
    if t <= limit: return t
    bpy.context.view_layer.objects.active = ob
    md = ob.modifiers.new('dec', 'DECIMATE'); md.decimate_type = 'COLLAPSE'; md.ratio = (limit - 60) / t
    md.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=md.name)
    return tri_count(ob)


def normalize_fig(ob, sp):
    """Höhe = FIG_H × h; Ursprung = Mitte der Anschraubfläche: die nach hinten (Blender +Y) zeigende Ebene mit der größten Fläche
    (1-cm-Histogramm der Flächenmitten), Figur ragt nach −Y; alles hinter der Platte schneidet `trim_back` ab (dort steht das Galionsknie)"""
    v = verts_np(ob)
    lo, hi = v.min(0), v.max(0)
    k = FIG_H * sp['h'] / (hi[2] - lo[2])
    transform(ob, Matrix.Scale(k, 4))
    v = verts_np(ob)
    me = ob.data
    ys, ar, fi = [], [], []
    for p in me.polygons:
        if p.normal.y > 0.85: ys.append(p.center.y); ar.append(p.area); fi.append(p.index)
    ys = np.array(ys); ar = np.array(ar)
    h, e = np.histogram(ys, bins=np.arange(v[:, 1].min(), v[:, 1].max() + 0.01, 0.01), weights=ar)
    i = int(h.argmax()); yp = float((e[i] + e[i + 1]) / 2)
    pv = np.array(sorted({vi for j, f in enumerate(fi) if abs(ys[j] - yp) < 0.015 for vi in me.polygons[f].vertices}))
    P = v[pv]
    px0, px1 = P[:, 0].min(), P[:, 0].max(); pz0, pz1 = P[:, 2].min(), P[:, 2].max()
    t = Vector((-(px0 + px1) / 2, -float(P[:, 1].max()), -(pz0 + pz1) / 2))
    transform(ob, Matrix.Translation(t))
    trim_back(ob)
    return k, (float(px1 - px0), float(pz1 - pz0))


BACK_CUT = 0.002   # m hinter der Platte (Blender +Y)


def trim_back(ob):
    """Alles hinter der Anschraubebene abschneiden (Haar der Sirene, Umhang des Sensenmanns): dort steht im Spiel das Galionsknie,
    jede Fläche dahinter wäre Clipping. Der Schnitt wird plan geschlossen (liegt auf dem Knie, unsichtbar)."""
    me = ob.data
    if max(v.co.y for v in me.vertices) <= BACK_CUT: return 0
    bm = bmesh.new(); bm.from_mesh(me)
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    res = bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=(0, BACK_CUT, 0), plane_no=(0, 1, 0), clear_outer=True)
    cut = [e for e in res['geom_cut'] if isinstance(e, bmesh.types.BMEdge) and e.is_valid and e.is_boundary]
    n0 = len(bm.faces)
    if cut: bmesh.ops.holes_fill(bm, edges=cut, sides=0)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    bm.to_mesh(me); bm.free(); me.update()
    log('Rückseite abgeschnitten', ob.name, 'neue Flächen', len(me.polygons) - n0)
    return 1


# ---------------------------------------------------------------- Zweiton-Gold: Kanten und Vertiefungen in die Texturen backen
def bake_image(ob, name, size, setup):
    """Emission eines Hilfs-Materials in ein Bild backen (UV des Netzes); setup(nt, emission_input) verdrahtet die Quelle"""
    img = bpy.data.images.new(name, size, size, alpha=False, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    me = ob.data
    keep = list(me.materials)
    m = bpy.data.materials.new('bake_' + name); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes):
        if n.type != 'OUTPUT_MATERIAL': nt.nodes.remove(n)
    em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(em.outputs[0], next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface'])
    setup(nt, em.inputs['Color'])
    ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = img; nt.nodes.active = ti
    me.materials.clear(); me.materials.append(m)
    for f in me.polygons: f.material_index = 0
    sc = bpy.context.scene
    sc.render.bake.target = 'IMAGE_TEXTURES'; sc.render.bake.margin = 6
    sc.cycles.samples = 32
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type='EMIT')
    me.materials.clear()
    for mm in keep: me.materials.append(mm)
    sc.render.bake.target = 'VERTEX_COLORS'
    return img_np(img)


def smooth01(a, e0, e1):
    t = np.clip((a - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def two_tone_gold(ob, name, alb, mr):
    A = img_np(alb); M = img_np(mr)
    S = A.shape[0]
    def pointy(nt, out):
        g = nt.nodes.new('ShaderNodeNewGeometry'); nt.links.new(g.outputs['Pointiness'], out)
    def ao(nt, out):
        a = nt.nodes.new('ShaderNodeAmbientOcclusion'); a.inputs['Distance'].default_value = 0.07; a.samples = 16
        nt.links.new(a.outputs['AO'], out)
    P = bake_image(ob, name + '_pt', S, pointy)[..., 0]
    O = bake_image(ob, name + '_ao', S, ao)[..., 0]
    rgb = A[..., :3]
    mx = rgb.max(-1); mn = rgb.min(-1)
    sat = np.where(mx > 1e-4, (mx - mn) / np.maximum(mx, 1e-4), 0)
    hue = np.zeros_like(mx)
    d = np.maximum(mx - mn, 1e-5)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    hue = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    goldish = smooth01(sat, 0.2, 0.42) * smooth01(mx, 0.22, 0.5) * ((hue > 18) & (hue < 64))
    edge = smooth01(P, 0.515, 0.58)
    cav = smooth01(O, 0.45, 0.92)
    lum = (0.3 * r + 0.59 * g + 0.11 * b)
    # Gehämmertes Gold: feine Helligkeits-Streuung aus der Original-Albedo (Meshy malt Schläge und Fugen) und aus der Kante
    mask = np.clip(np.maximum(goldish * 0.95, edge * 0.9) * (0.35 + 0.65 * cav), 0, 1)
    mask = smooth01(mask, 0.18, 0.62)
    GOLD = np.array([0.98, 0.74, 0.30]); GOLD_HI = np.array([1.0, 0.86, 0.52])
    BRONZE = np.array([0.075, 0.062, 0.05]); OBSID = np.array([0.03, 0.03, 0.035])
    hammer = np.clip(0.78 + 0.5 * (lum - lum.mean()) / max(1e-4, lum.std()) * 0.25, 0.6, 1.05)[..., None]
    gold = (GOLD * (1 - edge[..., None] * 0.35) + GOLD_HI * edge[..., None] * 0.35) * hammer
    dark = BRONZE * (0.55 + 0.45 * cav[..., None]) + OBSID * (1 - cav[..., None]) + rgb * 0.08
    out = dark * (1 - mask[..., None]) + gold * mask[..., None]
    An = A.copy(); An[..., :3] = np.clip(out, 0, 1); An[..., 3] = 1
    # ORM: R = 1, G = Rauheit (Gold 0,25 – 0,34, Bronze 0,44 – 0,52), B = Metall (Gold 0,94, Bronze 0,88)
    Mn = np.empty_like(M)
    Mn[..., 0] = 1
    Mn[..., 1] = (0.48 - 0.04 * cav) * (1 - mask) + (0.34 - 0.08 * edge - 0.02 * (hammer[..., 0] - 0.78)) * mask
    Mn[..., 2] = 0.88 * (1 - mask) + 0.94 * mask
    Mn[..., 3] = 1
    alb.pixels.foreach_set(An.ravel())
    o = bpy.data.images.new(name + '_orm', S, S, alpha=False); o.colorspace_settings.name = 'Non-Color'
    o.pixels.foreach_set(Mn.ravel())
    o.filepath_raw = os.path.join(OUT, 'tex', name + '_orm.png'); o.file_format = 'PNG'; o.save()
    return o, float(mask.mean()), float(Mn[..., 1][mask > 0.5].mean()) if (mask > 0.5).any() else 0.0


def roles_per_tri(ob, alb, mr, color_metal=''):
    """Rolle je Dreieck aus Metall und Farbe der Textur an der UV-Mitte (Figuren und Props bestehen aus einem Netz).
    `color_metal`: Meshy lieferte keine Metallkarte (Kohlenbecken, Trophäenständer, Globus) – Messing/Gold nach Farbton ('gold'),
    dunkles ungesättigtes Schmiedeeisen nach Helligkeit ('iron')"""
    me = ob.data
    A = img_np(alb); M = img_np(mr)
    H, W = A.shape[:2]
    uv = me.uv_layers.active.data
    nf = len(me.polygons)
    roles = []; rough = np.zeros(nf); area = np.zeros(nf)
    for f in me.polygons:
        u = sum(uv[i].uv[0] for i in f.loop_indices) / f.loop_total
        w = sum(uv[i].uv[1] for i in f.loop_indices) / f.loop_total
        x = min(W - 1, max(0, int(u % 1.0 * W))); y = min(H - 1, max(0, int(w % 1.0 * H)))
        h, s, v = rgb_hsv(A[y, x, :3])
        met = M[y, x, 2]
        rough[f.index] = M[y, x, 1]; area[f.index] = f.area
        if met >= 0.5:
            roles.append('gold' if (18 <= h <= 64 and s > 0.24 and v > 0.26) else 'iron')
        elif 'gold' in color_metal and 22 <= h <= 58 and s > 0.3 and v > 0.34:
            roles.append('gold')
        elif 'iron' in color_metal and s < 0.28 and v < 0.36:
            roles.append('iron')
        else:
            roles.append('iron' if (s < 0.12 and v < 0.3 and met > 0.25) else 'wood')
    return roles, rough, area


def candle_tips(ob, alb):
    """Kerzen des Kronleuchters: helle, ungesättigte Flächen unterhalb der Ketten; je Kerze die Spitze (Blender-Raum)"""
    me = ob.data
    A = img_np(alb); H, W = A.shape[:2]
    uv = me.uv_layers.active.data
    v = verts_np(ob); lo, hi = v.min(0), v.max(0)
    sel = []
    for f in me.polygons:
        if f.center.z > lo[2] + (hi[2] - lo[2]) * 0.45: continue
        u = sum(uv[i].uv[0] for i in f.loop_indices) / f.loop_total
        w = sum(uv[i].uv[1] for i in f.loop_indices) / f.loop_total
        x = min(W - 1, max(0, int(u % 1.0 * W))); y = min(H - 1, max(0, int(w % 1.0 * H)))
        h, s, val = rgb_hsv(A[y, x, :3])
        if val > 0.55 and s < 0.35: sel.append(f.index)
    if not sel: return []
    pts = np.array([me.polygons[i].center[:] for i in sel])
    # Ballung in der Ebene: Kerzen stehen auf einem Ring
    tips = []
    used = np.zeros(len(pts), dtype=bool)
    for i in range(len(pts)):
        if used[i]: continue
        d = np.hypot(pts[:, 0] - pts[i, 0], pts[:, 1] - pts[i, 1])
        grp = (d < 0.06) & ~used
        used |= grp
        g = pts[grp]
        if len(g) < 3: continue
        tips.append((float(g[:, 0].mean()), float(g[:, 1].mean()), float(g[:, 2].max()) + 0.025))
    return tips


def basket_flame(ob, frac=0.42):
    """Glutmitte eines Kohlenbeckens: Mitte des oberen Teils (Korb), knapp über dem Boden des Korbs"""
    v = verts_np(ob); lo, hi = v.min(0), v.max(0)
    Hh = hi[2] - lo[2]
    top = v[v[:, 2] > lo[2] + Hh * (1 - frac)]
    return Vector(((top[:, 0].min() + top[:, 0].max()) / 2, (top[:, 1].min() + top[:, 1].max()) / 2, lo[2] + Hh * (1 - frac * 0.62)))


def build_fig(base, gold):
    name = 'figurehead_' + base + ('_gold' if gold else '')
    clear()
    ob = load(name)
    alb, mr, nrm = meshy_images(ob)
    assert alb and mr and nrm, name
    tris0 = tri_count(ob)
    k, plate = normalize_fig(ob, FIG_SPEC[base])
    tris = decimate(ob, FIG_TRIS)
    alb.colorspace_settings.name = 'sRGB'; nrm.colorspace_settings.name = 'Non-Color'
    info = {}
    if gold:
        orm, cover, gr = two_tone_gold(ob, name, alb, mr)
        mat = pbr_material('pm_gold', alb, orm, nrm, 1.0, 1.0)
        ob.data.materials.clear(); ob.data.materials.append(mat)
        info = dict(goldCover=round(cover, 3), goldRough=round(gr, 3))
    else:
        roles, rough, area = roles_per_tri(ob, alb, mr)
        orm = build_orm(name, mr)
        info, _ = assign_roles(ob, name, roles, rough, area, alb, orm, nrm, {'kind': 'prop'})
    for img, suf in ((alb, 'albedo'), (nrm, 'normal')):
        img.filepath_raw = os.path.join(OUT, 'tex', f'{name}_{suf}.png'); img.file_format = 'PNG'; img.save()
    v = verts_np(ob); lo, hi = v.min(0), v.max(0)
    ex = {'asset': name, 'kind': 'figurehead', 'bbox': [gl(lo), gl(hi)], 'plate': [round(plate[0], 4), round(plate[1], 4)]}
    for kk, vv in ex.items(): ob[kk] = vv
    bake_ao([ob], max(0.08, float(max(hi - lo)) * 0.16))
    export(name, [ob], ob)
    rep = dict(name=name, trisRaw=tris0, tris=tri_count(ob), scale=round(k, 4), size=[round(float(x), 3) for x in (hi - lo)], roles=info, extras=ex)
    log(json.dumps(rep))
    return rep


def build_prop(name):
    sp = PROP_SPEC[name]
    clear()
    ob = load(name)
    alb, mr, nrm = meshy_images(ob)
    assert alb and mr and nrm, name
    tris0 = tri_count(ob)
    k = normalize(ob, sp)
    tris = decimate(ob, 5000)
    roles, rough, area = roles_per_tri(ob, alb, mr, sp.get('colorMetal', ''))
    orm = build_orm(name, mr)
    alb.colorspace_settings.name = 'sRGB'; nrm.colorspace_settings.name = 'Non-Color'
    for img, suf in ((alb, 'albedo'), (nrm, 'normal')):
        img.filepath_raw = os.path.join(OUT, 'tex', f'{name}_{suf}.png'); img.file_format = 'PNG'; img.save()
    ex = {'asset': name, 'kind': sp['kind']}
    if sp['kind'] == 'chandelier':
        ex['flames'] = [gl(t) for t in candle_tips(ob, alb)]
    if sp['kind'] == 'brazier':
        ex['flame'] = gl(basket_flame(ob))
    if sp['kind'] == 'trophy':
        v = verts_np(ob); lo, hi = v.min(0), v.max(0)
        top = v[v[:, 2] > hi[2] - (hi[2] - lo[2]) * 0.1]
        ex['hub'] = gl(Vector((float(top[:, 0].mean()), float(top[:, 1].mean()), float(hi[2]) - 0.08)))
    stats, _ = assign_roles(ob, name, roles, rough, area, alb, orm, nrm, sp)
    v = verts_np(ob); lo, hi = v.min(0), v.max(0)
    ex['bbox'] = [gl(lo), gl(hi)]
    for kk, vv in ex.items(): ob[kk] = vv
    bake_ao([ob], max(0.08, float(max(hi - lo)) * 0.18))
    export(name, [ob], ob)
    rep = dict(name=name, trisRaw=tris0, tris=tri_count(ob), scale=round(k, 4), size=[round(float(x), 3) for x in (hi - lo)], roles=stats, extras=ex)
    log(json.dumps(rep))
    return rep


ALL = [('fig', b, g) for b in FIGS for g in (False, True)] + [('prop', n, None) for n in PROP_SPEC]
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
jobs = [j for j in ALL if not args or (('figurehead_' + j[1] + ('_gold' if j[2] else '')) if j[0] == 'fig' else j[1]) in args]
dev = bake_setup()
log('Bake-Gerät', dev, 'Aufträge', len(jobs))
rp = os.path.join(OUT, 'report.json')
report = {r['name']: r for r in json.load(open(rp, encoding='utf-8'))} if os.path.exists(rp) else {}
for kind, n, g in jobs:
    r = build_fig(n, g) if kind == 'fig' else build_prop(n)
    report[r['name']] = r
    dev = bake_setup()
with open(rp, 'w', encoding='utf-8') as f:
    json.dump(list(report.values()), f, indent=1)
log('FERTIG', len(jobs))
